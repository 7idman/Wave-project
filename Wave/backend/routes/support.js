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

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_VIDEO_MIMES = new Set(["video/mp4", "video/webm", "video/quicktime"]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 18 * 1024 * 1024;
const MIN_IMAGE_DIM = 100;
const MAX_IMAGE_DIM = 4096;

function detectMediaByMagic(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", type: "image" };
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { mime: "image/png", type: "image" };
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return { mime: "image/webp", type: "image" };
  }
  if (buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("ascii");
    return { mime: brand === "qt  " ? "video/quicktime" : "video/mp4", type: "video" };
  }
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { mime: "video/webm", type: "video" };
  }
  return null;
}

function readPngDimensions(buf) {
  if (buf.length < 24) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function readJpegDimensions(buf) {
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) { offset++; continue; }
    const marker = buf[offset + 1];
    if (marker === 0xd8 || marker === 0xd9) { offset += 2; continue; }
    if (offset + 4 > buf.length) return null;
    const len = buf.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (offset + 9 <= buf.length) {
        return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
      }
      return null;
    }
    if (len < 2) return null;
    offset += 2 + len;
  }
  return null;
}

function parseValidatedAttachment(raw) {
  if (!raw || typeof raw !== "object") return null;
  const dataUrl = String(raw.dataUrl || "");
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return { error: "Invalid attachment format. Upload an image (JPG/PNG/WebP) or video (MP4/WebM/MOV)." };

  const claimedMime = match[1].toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(claimedMime) && !ALLOWED_VIDEO_MIMES.has(claimedMime)) {
    return { error: "Only JPG, PNG, WebP images and MP4, WebM, or MOV videos are supported." };
  }
  const buffer = Buffer.from(match[2], "base64");
  const detected = detectMediaByMagic(buffer);
  if (!detected) {
    return { error: "Unsupported or corrupted media file. Upload a valid image or video." };
  }
  const maxBytes = detected.type === "image" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  if (buffer.length > maxBytes) {
    return {
      error: detected.type === "image"
        ? "Images must be 5MB or smaller."
        : "Videos must be 18MB or smaller.",
    };
  }

  let width = Number.isFinite(Number(raw.width)) ? Math.round(Number(raw.width)) : null;
  let height = Number.isFinite(Number(raw.height)) ? Math.round(Number(raw.height)) : null;
  if (detected.mime === "image/png") {
    const dims = readPngDimensions(buffer);
    if (dims) { width = dims.width; height = dims.height; }
  } else if (detected.mime === "image/jpeg") {
    const dims = readJpegDimensions(buffer);
    if (dims) { width = dims.width; height = dims.height; }
  }

  if (detected.type === "image") {
    if (!width || !height || width < MIN_IMAGE_DIM || height < MIN_IMAGE_DIM) {
      return { error: `Images must be at least ${MIN_IMAGE_DIM}x${MIN_IMAGE_DIM}px.` };
    }
    if (width > MAX_IMAGE_DIM || height > MAX_IMAGE_DIM) {
      return { error: `Images must be ${MAX_IMAGE_DIM}x${MAX_IMAGE_DIM}px or smaller.` };
    }
  }

  const durationSec = detected.type === "video" && Number.isFinite(Number(raw.durationSec))
    ? Math.max(0, Math.min(300, Number(raw.durationSec)))
    : null;
  const filename = String(raw.filename || (detected.type === "image" ? "image.jpg" : "video.mp4"))
    .replace(/[^\w.\- ]/g, "_")
    .slice(0, 100);

  return {
    filename,
    mimeType: detected.mime,
    mediaType: detected.type,
    width,
    height,
    durationSec,
    byteSize: buffer.length,
    dataBase64: buffer.toString("base64"),
  };
}

async function attachMediaMetadata(conversationId, messages) {
  if (!messages.length) return messages;
  const atts = await queryAll(
    "SELECT id, message_id, filename, mime_type, media_type, width, height, duration_sec, byte_size FROM support_attachments WHERE conversation_id = ? ORDER BY id ASC",
    [conversationId]
  );
  if (!atts.length) return messages;
  const byMsg = new Map();
  for (const a of atts) {
    if (!byMsg.has(a.message_id)) byMsg.set(a.message_id, []);
    byMsg.get(a.message_id).push({
      id: a.id,
      filename: a.filename,
      mimeType: a.mime_type,
      mediaType: a.media_type,
      width: a.width,
      height: a.height,
      durationSec: a.duration_sec,
      byteSize: a.byte_size,
      url: `/api/support/attachments/${a.id}`,
    });
  }
  return messages.map(m => ({ ...m, attachments: byMsg.get(m.id) || [] }));
}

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

    const messagesRaw = await queryAll(
      "SELECT id, sender_type, sender_name, body, created_at FROM support_messages WHERE conversation_id = ? ORDER BY id ASC LIMIT 200",
      [conv.id]
    );
    const messages = await attachMediaMetadata(conv.id, messagesRaw);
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
    const parsedAttachment = req.body?.attachment ? parseValidatedAttachment(req.body.attachment) : null;

    if (parsedAttachment?.error) {
      return res.status(400).json({ error: parsedAttachment.error });
    }
    if (!visitorToken && !user) {
      return res.status(400).json({ error: "Missing visitor session token." });
    }
    if (!body && !parsedAttachment) {
      return res.status(400).json({ error: "Message or media attachment is required." });
    }
    const effectiveBody = body || (parsedAttachment ? `Shared ${parsedAttachment.mediaType}: ${parsedAttachment.filename}` : "");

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
    const msgIns = await execute(
      "INSERT INTO support_messages (conversation_id, sender_type, sender_name, body) VALUES (?, 'user', ?, ?)",
      [conv.id, senderName, effectiveBody]
    );
    if (parsedAttachment) {
      await execute(
        `INSERT INTO support_attachments (message_id, conversation_id, filename, mime_type, media_type, width, height, duration_sec, byte_size, data_base64)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          msgIns.lastInsertRowid,
          conv.id,
          parsedAttachment.filename,
          parsedAttachment.mimeType,
          parsedAttachment.mediaType,
          parsedAttachment.width,
          parsedAttachment.height,
          parsedAttachment.durationSec,
          parsedAttachment.byteSize,
          parsedAttachment.dataBase64,
        ]
      );
    }
    await execute(
      "UPDATE support_conversations SET last_message_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
      [conv.id]
    );

    if (conv.status === "escalated") {
      try {
        await notifyAdmins({
          type: "support_message",
          title: "New message in escalated chat",
          body: `${senderName}: ${effectiveBody.slice(0, 120)}`,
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
        message: effectiveBody,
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
    const messagesRaw = await queryAll(
      "SELECT id, sender_type, sender_name, body, created_at FROM support_messages WHERE conversation_id = ? ORDER BY id ASC LIMIT 200",
      [conv.id]
    );
    const messages = await attachMediaMetadata(conv.id, messagesRaw);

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
    const messagesRaw = await queryAll(
      "SELECT id, sender_type, sender_name, body, created_at FROM support_messages WHERE conversation_id = ? ORDER BY id ASC LIMIT 200",
      [conv.id]
    );
    const messages = await attachMediaMetadata(conv.id, messagesRaw);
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

router.get("/attachments/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid attachment id" });
    const row = await queryOne(
      `SELECT sa.filename, sa.mime_type, sa.data_base64, sc.user_id, sc.visitor_token
       FROM support_attachments sa
       JOIN support_conversations sc ON sc.id = sa.conversation_id
       WHERE sa.id = ?`,
      [id]
    );
    if (!row) return res.status(404).json({ error: "Attachment not found" });

    const user = await resolveOptionalUser(req);
    const visitorToken = cleanVisitorToken(req.query.visitorToken);
    const isAdminUser = user && (user.role === "owner" || user.role === "admin");
    const isOwner = user && row.user_id && Number(row.user_id) === Number(user.id);
    const isVisitor = visitorToken && row.visitor_token === visitorToken;
    if (!isAdminUser && !isOwner && !isVisitor) {
      return res.status(403).json({ error: "Not authorized to view this attachment" });
    }

    const buffer = Buffer.from(row.data_base64, "base64");
    res.setHeader("Content-Type", row.mime_type);
    res.setHeader("Content-Disposition", `inline; filename="${row.filename.replace(/"/g, "")}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, max-age=300");
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
