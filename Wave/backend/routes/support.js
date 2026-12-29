/**
 * routes/support.js
 * Customer Service Pop-up Backend (Anonymous/Sign-up + Authenticated):
 *   GET  /api/support/conversation — Load active chat thread & messages
 *   POST /api/support/message      — Send message (AI-first, routes to live agent on escalation)
 *   POST /api/support/escalate     — Escalate an existing AI conversation to human agent + push admins
 */

const router = require("express").Router();
const jwt = require("jsonwebtoken");
const { queryOne, queryAll, execute } = require("../db");
const { JWT_SECRET } = require("../middleware/auth");
const { generateSupportReply } = require("../services/supportAi");
const { notifyAdmins } = require("../services/push");
const { checkAndRecord } = require("../services/rateLimit");
const { logSecurityEvent } = require("../middleware/security");

async function resolveOptionalUser(req) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  try {
    const payload = jwt.verify(header.slice(7), JWT_SECRET);
    if (payload.type !== undefined && payload.type !== "access") return null;
    const user = await queryOne("SELECT * FROM users WHERE id = ?", [payload.sub]);
    if (!user || user.account_status === "banned") return null;
    if (payload.sid != null) {
      const active = await queryOne("SELECT id FROM sessions WHERE id = ? AND user_id = ? AND logout_at IS NULL", [payload.sid, user.id]);
      if (!active) return null;
    }
    return user;
  } catch {
    return null;
  }
}

function cleanVisitorToken(raw) {
  const token = String(raw || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
  return token.length >= 16 ? token : "";
}

async function findConversation({ user, visitorToken }) {
  if (user) {
    const byUser = await queryOne(
      "SELECT * FROM support_conversations WHERE user_id = ? ORDER BY CASE status WHEN 'escalated' THEN 0 WHEN 'ai_active' THEN 1 ELSE 2 END, last_message_at DESC, id DESC LIMIT 1",
      [user.id]
    );
    if (byUser) return byUser;
  }
  if (visitorToken) {
    const byVisitor = await queryOne(
      "SELECT * FROM support_conversations WHERE visitor_token = ? ORDER BY CASE status WHEN 'escalated' THEN 0 WHEN 'ai_active' THEN 1 ELSE 2 END, last_message_at DESC, id DESC LIMIT 1",
      [visitorToken]
    );
    if (byVisitor) {
      // Never expose or reassign a thread owned by a different user account.
      if (byVisitor.user_id && (!user || Number(byVisitor.user_id) !== Number(user.id))) {
        return null;
      }
      if (user && !byVisitor.user_id) {
        await execute(
          "UPDATE support_conversations SET user_id = ?, user_email = ?, user_name = ?, updated_at = datetime('now') WHERE id = ? AND user_id IS NULL",
          [user.id, user.email, user.name, byVisitor.id]
        );
        return queryOne("SELECT * FROM support_conversations WHERE id = ?", [byVisitor.id]);
      }
      return byVisitor;
    }
  }
  return null;
}

async function escalateConversation({ conversation, reason, category, user, ip }) {
  const cleanReason = String(reason || "Customer requested live support agent").trim().slice(0, 240);
  await execute(
    `UPDATE support_conversations
     SET status = 'escalated',
         category = COALESCE(?, category),
         escalation_reason = ?,
         escalated_at = COALESCE(escalated_at, datetime('now')),
         updated_at = datetime('now')
     WHERE id = ?`,
    [category || "general", cleanReason, conversation.id]
  );

  await execute(
    `INSERT INTO support_messages (conversation_id, sender_type, sender_name, body)
     VALUES (?, 'system', 'Wave Routing', ?)`,
    [
      conversation.id,
      "Connected to Wave Priority Support Queue. Our on-duty admins have been alerted and will respond here shortly.",
    ]
  );

  const label = user?.name || conversation.user_name || user?.email || conversation.user_email || `Visitor ${conversation.visitor_token.slice(0, 8)}`;
  await logSecurityEvent("SUPPORT_ESCALATED", {
    userId: user?.id || conversation.user_id || null,
    ip,
    metadata: { conversationId: conversation.id, reason: cleanReason, category: category || "general" },
  });

  try {
    await notifyAdmins({
      type: "support_escalation",
      title: "Customer Support Escalation",
      body: `${label}: ${cleanReason}`,
      url: "/?page=admin",
      conversationId: conversation.id,
    });
  } catch (err) {
    console.error("Support escalation admin push failed:", err.message);
  }
}

router.get("/conversation", async (req, res) => {
  try {
    const user = await resolveOptionalUser(req);
    const visitorToken = cleanVisitorToken(req.query.visitorToken);
    if (!user && !visitorToken) {
      return res.json({ conversation: null, messages: [] });
    }
    const conv = await findConversation({ user, visitorToken });
    if (!conv) return res.json({ conversation: null, messages: [] });

    const messages = await queryAll(
      "SELECT id, sender_type, sender_name, body, created_at FROM support_messages WHERE conversation_id = ? ORDER BY id ASC LIMIT 200",
      [conv.id]
    );
    res.json({
      conversation: {
        id: conv.id,
        status: conv.status,
        category: conv.category,
        escalationReason: conv.escalation_reason,
        escalatedAt: conv.escalated_at,
        assignedAdminEmail: conv.assigned_admin_email || null,
        lastMessageAt: conv.last_message_at,
      },
      messages,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/message", async (req, res) => {
  try {
    const user = await resolveOptionalUser(req);
    const visitorToken = cleanVisitorToken(req.body?.visitorToken);
    const body = String(req.body?.message || "").trim().slice(0, 1500);
    const guestEmail = typeof req.body?.guestEmail === "string" ? req.body.guestEmail.trim().slice(0, 120) : null;
    const guestName = typeof req.body?.guestName === "string" ? req.body.guestName.trim().slice(0, 80) : null;

    if (!visitorToken && !user) {
      return res.status(400).json({ error: "Missing visitor session token." });
    }
    if (!body) return res.status(400).json({ error: "Message cannot be empty." });

    const limitKey = user ? `user:${user.id}` : `ip:${req.ip}`;
    const rate = await checkAndRecord("support_chat", limitKey, { max: 40, windowMinutes: 15 });
    if (!rate.allowed) {
      return res.status(429).json({ error: "Too many messages sent. Please pause briefly before sending another." });
    }

    let conv = await findConversation({ user, visitorToken });
    if (!conv) {
      const tokenToUse = visitorToken || `usr_${user.id}_${Date.now()}`;
      const ins = await execute(
        `INSERT INTO support_conversations (visitor_token, user_id, user_email, user_name, status)
         VALUES (?, ?, ?, ?, 'ai_active')`,
        [
          tokenToUse,
          user?.id || null,
          user?.email || guestEmail || null,
          user?.name || guestName || null,
        ]
      );
      conv = await queryOne("SELECT * FROM support_conversations WHERE id = ?", [ins.lastInsertRowid]);
    } else if (conv.status === "resolved") {
      await execute(
        "UPDATE support_conversations SET status = 'ai_active', escalation_reason = NULL, updated_at = datetime('now') WHERE id = ?",
        [conv.id]
      );
      conv.status = "ai_active";
    }

    if (!conv.user_email && guestEmail) {
      await execute("UPDATE support_conversations SET user_email = ? WHERE id = ?", [guestEmail, conv.id]);
    }
    if (!conv.user_name && guestName) {
      await execute("UPDATE support_conversations SET user_name = ? WHERE id = ?", [guestName, conv.id]);
    }

    const senderName = user?.name || guestName || conv.user_name || "Guest";
    await execute(
      "INSERT INTO support_messages (conversation_id, sender_type, sender_name, body) VALUES (?, 'user', ?, ?)",
      [conv.id, senderName, body]
    );
    await execute(
      "UPDATE support_conversations SET last_message_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
      [conv.id]
    );

    if (conv.status === "escalated") {
      try {
        await notifyAdmins({
          type: "support_message",
          title: "New message in escalated chat",
          body: `${senderName}: ${body.slice(0, 120)}`,
          url: "/?page=admin",
          conversationId: conv.id,
        });
      } catch (err) {
        console.error("Support message admin push failed:", err.message);
      }
    } else {
      const history = await queryAll(
        "SELECT sender_type, body FROM support_messages WHERE conversation_id = ? ORDER BY id ASC LIMIT 24",
        [conv.id]
      );
      const aiResult = await generateSupportReply({
        message: body,
        history,
        userContext: user
          ? {
              userId: user.id,
              name: user.name,
              kycStatus: user.kyc_status,
              phoneVerified: user.phone_verified,
            }
          : {},
      });

      await execute(
        "INSERT INTO support_messages (conversation_id, sender_type, sender_name, body, metadata) VALUES (?, 'ai', 'Wave AI Concierge', ?, ?)",
        [conv.id, aiResult.reply, JSON.stringify({ provider: aiResult.provider, category: aiResult.category })]
      );

      if (aiResult.shouldEscalate) {
        await escalateConversation({
          conversation: conv,
          reason: aiResult.escalationReason,
          category: aiResult.category,
          user,
          ip: req.ip,
        });
      }
    }

    const refreshed = await queryOne("SELECT * FROM support_conversations WHERE id = ?", [conv.id]);
    const messages = await queryAll(
      "SELECT id, sender_type, sender_name, body, created_at FROM support_messages WHERE conversation_id = ? ORDER BY id ASC LIMIT 200",
      [conv.id]
    );

    res.status(201).json({
      conversation: {
        id: refreshed.id,
        status: refreshed.status,
        category: refreshed.category,
        escalationReason: refreshed.escalation_reason,
        escalatedAt: refreshed.escalated_at,
        assignedAdminEmail: refreshed.assigned_admin_email || null,
        lastMessageAt: refreshed.last_message_at,
      },
      messages,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/escalate", async (req, res) => {
  try {
    const user = await resolveOptionalUser(req);
    const visitorToken = cleanVisitorToken(req.body?.visitorToken);
    const conv = await findConversation({ user, visitorToken });
    if (!conv) {
      return res.status(400).json({ error: "Start a chat with Wave AI first before escalating to a specialist." });
    }
    const msgCount = await queryOne(
      "SELECT COUNT(*) AS c FROM support_messages WHERE conversation_id = ? AND sender_type = 'user'",
      [conv.id]
    );
    if (!msgCount || Number(msgCount.c) === 0) {
      return res.status(400).json({ error: "Please send at least one message to Wave AI first." });
    }
    if (conv.status !== "escalated") {
      await escalateConversation({
        conversation: conv,
        reason: req.body?.reason || "User requested direct transfer to a support agent",
        category: conv.category || "general",
        user,
        ip: req.ip,
      });
    }
    const refreshed = await queryOne("SELECT * FROM support_conversations WHERE id = ?", [conv.id]);
    const messages = await queryAll(
      "SELECT id, sender_type, sender_name, body, created_at FROM support_messages WHERE conversation_id = ? ORDER BY id ASC LIMIT 200",
      [conv.id]
    );
    res.json({
      conversation: {
        id: refreshed.id,
        status: refreshed.status,
        category: refreshed.category,
        escalationReason: refreshed.escalation_reason,
        escalatedAt: refreshed.escalated_at,
        assignedAdminEmail: refreshed.assigned_admin_email || null,
        lastMessageAt: refreshed.last_message_at,
      },
      messages,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
