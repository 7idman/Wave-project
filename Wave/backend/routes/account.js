/**
 * routes/account.js
 * GET /api/account/tier — the user's real ranking tier, based on lifetime deposits.
 */

const router = require("express").Router();
const { getUserTier } = require("../services/tier");
const { getLockedBonusTotal } = require("../services/promotions");
const { queryAll, queryOne, execute } = require("../db");
const { uploadAvatar } = require("../services/cloudinaryUpload");
const { checkAndRecord } = require("../services/rateLimit");
const { dollarsFromCents } = require("../utils/money");
const { generateAiMarketBriefing } = require("../services/briefingAi");

router.get("/tier", async (req, res) => {
  try {
    const [tier, lockedBonus, bonusGrants] = await Promise.all([
      getUserTier(req.user.id),
      getLockedBonusTotal(req.user.id),
      queryAll(
        "SELECT amount_cents, unlock_at FROM bonus_grants WHERE user_id = ? AND unlock_at > datetime('now') ORDER BY unlock_at ASC",
        [req.user.id]
      ),
    ]);
    res.json({ ...tier, lockedBonus, bonusGrants: bonusGrants.map(grant => ({ amount: dollarsFromCents(grant.amount_cents), unlock_at: grant.unlock_at })) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Reconstructs a real cash-balance-over-time series by replaying every
// completed transaction chronologically from 0. This is exact for cash —
// there's no separate snapshot table, so this IS the source of truth, not
// an approximation. Portfolio VALUE history (holdings at past prices)
// isn't included here — that would need historical price data, which this
// platform doesn't store (only current price_cache), so it's left out
// rather than faked with today's prices applied to past dates.
router.get("/balance-history", async (req, res) => {
  try {
    const userId = req.user.id;
    const [txs, bonuses] = await Promise.all([
      queryAll(
        "SELECT type, total_cents, created_at FROM transactions WHERE user_id = ? AND status = 'completed' ORDER BY created_at ASC",
        [userId]
      ),
      queryAll(
        "SELECT amount_cents, created_at FROM bonus_grants WHERE user_id = ? ORDER BY created_at ASC",
        [userId]
      ),
    ]);
    const events = [
      ...txs.map(t => ({
        at: t.created_at,
        delta: (t.type === "deposit") ? t.total_cents : (t.type === "withdraw" || t.type === "buy") ? -t.total_cents : t.type === "sell" ? t.total_cents : 0,
      })),
      ...bonuses.map(b => ({ at: b.created_at, delta: b.amount_cents })),
    ].sort((a, b) => (a.at || "").localeCompare(b.at || ""));

    let running = 0;
    const points = events.map(e => {
      running += e.delta;
      return { date: e.at, balance: dollarsFromCents(running) };
    });

    res.json({ points });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Honest aggregates only — every number here is a direct sum/count from
// real completed transactions, nothing inferred or estimated.
router.get("/wallet-analytics", async (req, res) => {
  try {
    const userId = req.user.id;
    const [txAgg, bonusTotal, referralBonusTotal] = await Promise.all([
      queryOne(
        `SELECT
           COALESCE(SUM(CASE WHEN type = 'deposit' AND status = 'completed' THEN 1 ELSE 0 END), 0) AS deposit_count,
           COALESCE(SUM(CASE WHEN type = 'deposit' AND status = 'completed' THEN total_cents ELSE 0 END), 0) AS deposit_total,
           COALESCE(MAX(CASE WHEN type = 'deposit' AND status = 'completed' THEN total_cents ELSE NULL END), 0) AS deposit_largest,
           COALESCE(AVG(CASE WHEN type = 'deposit' AND status = 'completed' THEN total_cents ELSE NULL END), 0) AS deposit_avg,
           COALESCE(SUM(CASE WHEN type = 'withdraw' AND status = 'completed' THEN 1 ELSE 0 END), 0) AS withdraw_count,
           COALESCE(SUM(CASE WHEN type = 'withdraw' AND status = 'completed' THEN total_cents ELSE 0 END), 0) AS withdraw_total,
           COALESCE(SUM(CASE WHEN type = 'withdraw' AND status = 'failed' THEN 1 ELSE 0 END), 0) AS failed_withdraw_count
         FROM transactions
         WHERE user_id = ? AND type IN ('deposit', 'withdraw') AND status IN ('completed', 'failed')`,
        [userId]
      ),
      queryOne("SELECT COALESCE(SUM(amount_cents),0) AS total FROM bonus_grants WHERE user_id = ?", [userId]),
      queryOne("SELECT COALESCE(SUM(amount_cents),0) AS total FROM referral_bonus_grants WHERE user_id = ?", [userId]),
    ]);
    res.json({
      totalDeposited: dollarsFromCents(Number(txAgg.deposit_total)),
      depositCount: Number(txAgg.deposit_count),
      largestDeposit: dollarsFromCents(Number(txAgg.deposit_largest)),
      averageDeposit: dollarsFromCents(Math.round(Number(txAgg.deposit_avg))),
      totalWithdrawn: dollarsFromCents(Number(txAgg.withdraw_total)),
      withdrawalCount: Number(txAgg.withdraw_count),
      failedWithdrawalAttempts: Number(txAgg.failed_withdraw_count),
      totalBonusEarned: dollarsFromCents(Number(bonusTotal.total) + Number(referralBonusTotal.total)),
      netFlow: dollarsFromCents(Number(txAgg.deposit_total) - Number(txAgg.withdraw_total)),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/account/avatar — replaces the old flow that saved raw base64
// image data straight into users.avatar_url. Uploads to Cloudinary,
// stores only the short returned URL. Size/type are validated server-side
// in cloudinaryUpload.js — the client's own 5MB check is a UX nicety, not
// something this endpoint trusts on its own.
router.post("/avatar", async (req, res) => {
  try {
    const limit = await checkAndRecord("avatar_upload", `user:${req.user.id}`, { max: 10, windowMinutes: 60 });
    if (!limit.allowed) return res.status(429).json({ error: "Too many upload attempts. Please try again later." });

    const { image } = req.body;
    const result = await uploadAvatar(image, req.user.id);
    if (!result.success) {
      if (result.reason === "not_configured") {
        console.error("Cloudinary is not configured; avatar upload unavailable.");
        return res.status(503).json({ error: "Photo uploads are temporarily unavailable. Please try again later." });
      }
      const messages = {
        invalid_image:    "That doesn't look like a valid image.",
        unsupported_type: "Please upload a JPEG, PNG, WebP, or GIF image.",
        too_large:        "Image must be under 5MB.",
        upload_failed:    "Upload failed. Please try again.",
      };
      return res.status(400).json({ error: messages[result.reason] || "Upload failed." });
    }

    await execute("UPDATE users SET avatar_url = ?, updated_at = datetime('now') WHERE id = ?", [result.url, req.user.id]);
    res.json({ avatarUrl: result.url });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const parseStringArray = (raw) => {
  try {
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? [...new Set(parsed.map(v => String(v).trim()).filter(Boolean))].slice(0, 40) : [];
  } catch {
    return [];
  }
};

router.get("/preferences", async (req, res) => {
  try {
    const row = await queryOne(
      "SELECT trade_alerts, investment_interests, vip_interests, updated_at FROM user_preferences WHERE user_id = ?",
      [req.user.id]
    );
    res.json({
      tradeAlerts: row ? Boolean(row.trade_alerts) : true,
      investmentInterests: row ? parseStringArray(row.investment_interests) : [],
      vipInterests: row ? parseStringArray(row.vip_interests) : [],
      updatedAt: row?.updated_at || null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch("/preferences", async (req, res) => {
  try {
    const userId = req.user.id;
    const existing = await queryOne(
      "SELECT trade_alerts, investment_interests, vip_interests FROM user_preferences WHERE user_id = ?",
      [userId]
    );
    let tradeAlerts = existing ? Boolean(existing.trade_alerts) : true;
    let investmentInterests = existing ? parseStringArray(existing.investment_interests) : [];
    let vipInterests = existing ? parseStringArray(existing.vip_interests) : [];

    const body = req.body || {};
    if (typeof body.tradeAlerts === "boolean") {
      tradeAlerts = body.tradeAlerts;
    }
    if (Array.isArray(body.investmentInterests)) {
      investmentInterests = parseStringArray(JSON.stringify(body.investmentInterests.map(v => String(v).slice(0, 80))));
    } else if (typeof body.toggleInterest === "string" && body.toggleInterest.trim()) {
      const item = body.toggleInterest.trim().slice(0, 80);
      investmentInterests = investmentInterests.includes(item)
        ? investmentInterests.filter(v => v !== item)
        : [...investmentInterests, item].slice(0, 40);
    }
    if (Array.isArray(body.vipInterests)) {
      vipInterests = parseStringArray(JSON.stringify(body.vipInterests.map(v => String(v).slice(0, 80))));
    } else if (typeof body.vipInterest === "string" && body.vipInterest.trim()) {
      const tier = body.vipInterest.trim().slice(0, 80);
      if (!vipInterests.includes(tier)) vipInterests = [...vipInterests, tier].slice(0, 20);
    }

    await execute(
      `INSERT INTO user_preferences (user_id, trade_alerts, investment_interests, vip_interests, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         trade_alerts = excluded.trade_alerts,
         investment_interests = excluded.investment_interests,
         vip_interests = excluded.vip_interests,
         updated_at = datetime('now')`,
      [userId, tradeAlerts ? 1 : 0, JSON.stringify(investmentInterests), JSON.stringify(vipInterests)]
    );

    res.json({ tradeAlerts, investmentInterests, vipInterests });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/vip", async (req, res) => {
  try {
    const standardWithdrawalFeePct = 1.5;
    const row = await queryOne(
      "SELECT id, user_id, tier, status, withdrawal_fee_pct, approved_by, approved_at, created_at, updated_at FROM vip_memberships WHERE user_id = ?",
      [req.user.id]
    );
    const isActive = Boolean(row && row.status === "active");
    const withdrawalFeePct = isActive ? Number(row.withdrawal_fee_pct) : standardWithdrawalFeePct;

    let digestRows = [];
    if (isActive && row.tier === "lifetime") {
      digestRows = await queryAll(
        "SELECT id, tier_scope, subject, summary, payload_json, sent_count, created_at FROM vip_digests WHERE tier_scope IN ('all','lifetime') ORDER BY created_at DESC, id DESC LIMIT 20"
      );
    } else if (isActive && row.tier === "monthly") {
      digestRows = await queryAll(
        "SELECT id, tier_scope, subject, summary, payload_json, sent_count, created_at FROM vip_digests WHERE tier_scope = 'all' ORDER BY created_at DESC, id DESC LIMIT 20"
      );
    }

    const parsePayload = (raw) => {
      try {
        return JSON.parse(raw || "{}");
      } catch {
        return {};
      }
    };

    res.json({
      membership: row ? {
        id: row.id,
        userId: row.user_id,
        tier: row.tier,
        status: row.status,
        withdrawalFeePct: Number(row.withdrawal_fee_pct),
        approvedBy: row.approved_by || null,
        approvedAt: row.approved_at || null,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      } : null,
      withdrawalFeePct,
      standardWithdrawalFeePct,
      digests: digestRows.map((d) => ({
        id: d.id,
        tierScope: d.tier_scope,
        subject: d.subject,
        summary: d.summary,
        payload: parsePayload(d.payload_json),
        sentCount: Number(d.sent_count || 0),
        createdAt: d.created_at,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/vip/ask", async (req, res) => {
  try {
    const membership = await queryOne(
      "SELECT tier, status FROM vip_memberships WHERE user_id = ?",
      [req.user.id]
    );
    if (!membership || membership.status !== "active") {
      return res.status(403).json({
        error: "Active VIP membership is required to access Market Briefings AI.",
      });
    }

    const question = typeof req.body?.question === "string" ? req.body.question : "";
    const mode = typeof req.body?.mode === "string" ? req.body.mode : "overview";
    const tierScope = membership.tier === "lifetime" ? "lifetime" : "all";
    const briefing = await generateAiMarketBriefing({ tierScope, question, mode });
    res.json({ ...briefing, answer: briefing.eli5Summary });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
