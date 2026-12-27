/**
 * routes/transfers.js
 * POST /api/transfers/to-portfolio   — Move cash from the user's main balance into a portfolio
 * POST /api/transfers/from-portfolio — Move cash from a copier/managed portfolio back to main balance
 * POST /api/transfers/:id/confirm    — Confirm a phone-verified transfer
 */

const router = require("express").Router();
const { queryOne, execute, withTransaction } = require("../db");
const { generateReferenceId } = require("../utils/referenceId");
const { sendVerificationCode, checkVerificationCode } = require("../services/twilio");
const { checkAndRecord } = require("../services/rateLimit");
const { logSecurityEvent } = require("../middleware/security");
const { requireKycVerified } = require("../middleware/kyc");
const { parseMoneyToCents, dollarsFromCents } = require("../utils/money");

// Transfers at or above this amount require a phone OTP confirmation
// before any money moves — configurable rather than hardcoded, per the
// security architecture's own requirement.
const TRANSFER_VERIFICATION_THRESHOLD_CENTS = parseMoneyToCents(process.env.TRANSFER_VERIFICATION_THRESHOLD || "500");

// Real implementation: transfers under the threshold pass straight through
// (same as before). At or above it, the user's phone must already be
// verified (see routes/phone.js) — if it isn't, we fail closed and tell
// them to verify a phone first rather than silently skipping the check.
async function checkTransferVerification(user, amountCents) {
  if (amountCents < TRANSFER_VERIFICATION_THRESHOLD_CENTS) return { required: false, status: "not_required" };
  if (!user.phone_verified || !user.phone) return { required: false, status: "blocked_no_phone" };
  return { required: true, status: "pending" };
}

router.post("/to-portfolio", requireKycVerified, async (req, res) => {
  try {
    const userId = req.user.id;
    const { portfolioId, amount } = req.body;
    if (!portfolioId) return res.status(400).json({ error: "portfolioId and a positive amount are required" });
    const amountCents = parseMoneyToCents(amount);
    const amt = dollarsFromCents(amountCents);

    const portfolio = await queryOne(
      "SELECT id, user_id, type FROM portfolios WHERE id = ?",
      [portfolioId]
    );
    if (!portfolio || portfolio.user_id !== userId)
      return res.status(404).json({ error: "Portfolio not found" });

    const verification = await checkTransferVerification(req.user, amountCents);

    if (verification.status === "blocked_no_phone") {
      return res.status(403).json({ error: `Transfers of $${dollarsFromCents(TRANSFER_VERIFICATION_THRESHOLD_CENTS)}+ require a verified phone number. Add one in Settings first.` });
    }

    if (verification.required) {
      // Don't move any money yet — create a pending transfer row, send the
      // OTP, and let POST /:id/confirm do the actual balance movement only
      // once the code checks out.
      const otpLimit = await checkAndRecord("transfer_otp_send", `user:${userId}`, { max: 5, windowMinutes: 30 });
      if (!otpLimit.allowed) return res.status(429).json({ error: "Too many verification requests. Please try again later." });

      const sendResult = await sendVerificationCode(req.user.phone);
      if (!sendResult.success) return res.status(503).json({ error: "Couldn't send verification code. Please try again." });

      const referenceId = generateReferenceId();
      const pending = await execute(
        `INSERT INTO internal_transfers
           (user_id, direction, portfolio_id, amount, amount_cents, reference_id, verification_status, status)
         VALUES (?, 'to_portfolio', ?, ?, ?, ?, 'pending', 'pending')`,
        [userId, portfolioId, amt, amountCents, referenceId]
      );
      await logSecurityEvent("TRANSFER_VERIFICATION_SENT", { userId, ip: req.ip, metadata: { amount: amt } });

      return res.status(202).json({ message: "Verification required — check your phone for a code.", transferId: pending.lastInsertRowid, referenceId, verification });
    }

    const referenceId = generateReferenceId();

    const outcome = await withTransaction(async tx => {
      const result = await tx.execute(
        "UPDATE users SET cash_balance_cents = cash_balance_cents - ?, updated_at = datetime('now') WHERE id = ? AND cash_balance_cents >= ?",
        [amountCents, userId, amountCents]
      );
      if (result.rowsAffected === 0) return { error: "Insufficient balance" };

      await tx.execute(
        "UPDATE portfolios SET cash_balance_cents = cash_balance_cents + ?, updated_at = datetime('now') WHERE id = ?",
        [amountCents, portfolioId]
      );
      await tx.execute(
        `INSERT INTO internal_transfers
           (user_id, direction, portfolio_id, amount, amount_cents, reference_id, verification_status, status)
         VALUES (?, 'to_portfolio', ?, ?, ?, ?, ?, 'completed')`,
        [userId, portfolioId, amt, amountCents, referenceId, verification.status]
      );
      await tx.execute(
        "INSERT INTO activity_log (user_id, type, label, amount, amount_cents) VALUES (?, 'transfer', ?, ?, ?)",
        [userId, `Transfer to ${portfolio.type} account (${referenceId})`, amt, amountCents]
      );
      return tx.queryOne("SELECT cash_balance_cents FROM users WHERE id = ?", [userId]);
    });
    if (outcome.error) return res.status(400).json(outcome);
    res.status(201).json({
      message: `Transferred $${amt.toLocaleString()}`,
      referenceId,
      cashBalance: dollarsFromCents(outcome.cash_balance_cents),
      portfolioId,
    });
  } catch (err) {
    res.status(err instanceof TypeError || err instanceof RangeError ? 400 : 500).json({ error: err.message });
  }
});

router.post("/from-portfolio", requireKycVerified, async (req, res) => {
  try {
    const userId = req.user.id;
    const { portfolioId, amount } = req.body || {};
    if (!portfolioId) return res.status(400).json({ error: "portfolioId and a positive amount are required" });
    const amountCents = parseMoneyToCents(amount);
    const amt = dollarsFromCents(amountCents);
    const referenceId = generateReferenceId();

    const outcome = await withTransaction(async tx => {
      const portfolio = await tx.queryOne(
        "SELECT id, user_id, type FROM portfolios WHERE id = ?",
        [portfolioId]
      );
      if (!portfolio || portfolio.user_id !== userId) {
        return { error: "Portfolio not found", status: 404 };
      }

      const debited = await tx.execute(
        "UPDATE portfolios SET cash_balance_cents = cash_balance_cents - ?, updated_at = datetime('now') WHERE id = ? AND user_id = ? AND cash_balance_cents >= ?",
        [amountCents, portfolioId, userId, amountCents]
      );
      if (debited.rowsAffected === 0) {
        return { error: "Insufficient portfolio cash balance", status: 400 };
      }

      await tx.execute(
        "UPDATE users SET cash_balance_cents = cash_balance_cents + ?, updated_at = datetime('now') WHERE id = ?",
        [amountCents, userId]
      );
      await tx.execute(
        `INSERT INTO internal_transfers
           (user_id, direction, portfolio_id, amount, amount_cents, reference_id, verification_status, status)
         VALUES (?, 'from_portfolio', ?, ?, ?, ?, 'not_required', 'completed')`,
        [userId, portfolioId, amt, amountCents, referenceId]
      );
      await tx.execute(
        "INSERT INTO activity_log (user_id, type, label, amount, amount_cents) VALUES (?, 'transfer', ?, ?, ?)",
        [userId, `Transfer from ${portfolio.type} account (${referenceId})`, amt, amountCents]
      );

      const user = await tx.queryOne("SELECT cash_balance_cents FROM users WHERE id = ?", [userId]);
      const updatedPortfolio = await tx.queryOne("SELECT cash_balance_cents FROM portfolios WHERE id = ?", [portfolioId]);
      return {
        cashBalance: dollarsFromCents(user.cash_balance_cents),
        portfolioCashBalance: dollarsFromCents(updatedPortfolio.cash_balance_cents),
      };
    });

    if (outcome.error) return res.status(outcome.status).json({ error: outcome.error });
    res.status(201).json({
      message: `Transferred $${amt.toLocaleString()} back to main balance`,
      referenceId,
      portfolioId,
      cashBalance: outcome.cashBalance,
      portfolioCashBalance: outcome.portfolioCashBalance,
    });
  } catch (err) {
    res.status(err instanceof TypeError || err instanceof RangeError ? 400 : 500).json({ error: err.message });
  }
});

router.post("/:id/confirm", requireKycVerified, async (req, res) => {
  try {
    const userId = req.user.id;
    const { code } = req.body;
    const transferId = parseInt(req.params.id, 10);

    const pending = await queryOne(
      "SELECT * FROM internal_transfers WHERE id = ? AND user_id = ? AND status = 'pending'",
      [transferId, userId]
    );
    if (!pending) return res.status(404).json({ error: "No pending transfer found." });

    const verifyLimit = await checkAndRecord("transfer_otp_verify", `user:${userId}`, { max: 5, windowMinutes: 15 });
    if (!verifyLimit.allowed) return res.status(429).json({ error: "Too many attempts. Please try again later." });

    // Same rule as everywhere else: the backend asks Twilio directly,
    // never trusts a client-supplied verification claim.
    const check = await checkVerificationCode(req.user.phone, code);
    if (!check.approved) {
      await logSecurityEvent("TRANSFER_VERIFICATION_FAILED", { userId, ip: req.ip, metadata: { transferId } });
      return res.status(401).json({ error: "Invalid or expired code." });
    }

    const outcome = await withTransaction(async tx => {
      const claim = await tx.execute(
        "UPDATE internal_transfers SET status = 'processing' WHERE id = ? AND user_id = ? AND status = 'pending'",
        [transferId, userId]
      );
      if (claim.rowsAffected === 0) return { error: "This transfer is already being processed.", status: 409 };

      const result = await tx.execute(
        "UPDATE users SET cash_balance_cents = cash_balance_cents - ?, updated_at = datetime('now') WHERE id = ? AND cash_balance_cents >= ?",
        [pending.amount_cents, userId, pending.amount_cents]
      );
      if (result.rowsAffected === 0) {
        await tx.execute("UPDATE internal_transfers SET status = 'failed' WHERE id = ?", [transferId]);
        return { error: "Insufficient balance", status: 400 };
      }

      await tx.execute(
        "UPDATE portfolios SET cash_balance_cents = cash_balance_cents + ?, updated_at = datetime('now') WHERE id = ?",
        [pending.amount_cents, pending.portfolio_id]
      );
      const portfolio = await tx.queryOne("SELECT type FROM portfolios WHERE id = ?", [pending.portfolio_id]);
      if (!portfolio) throw new Error("Transfer destination no longer exists");
      await tx.execute(
        "UPDATE internal_transfers SET status = 'completed', verification_status = 'verified' WHERE id = ?",
        [transferId]
      );
      await tx.execute(
        "INSERT INTO activity_log (user_id, type, label, amount, amount_cents) VALUES (?, 'transfer', ?, ?, ?)",
        [userId, `Transfer to ${portfolio.type} account (${pending.reference_id})`, pending.amount, pending.amount_cents]
      );
      const user = await tx.queryOne("SELECT cash_balance_cents FROM users WHERE id = ?", [userId]);
      return { cashBalance: dollarsFromCents(user.cash_balance_cents) };
    });
    if (outcome.error) return res.status(outcome.status).json({ error: outcome.error });
    await logSecurityEvent("TRANSFER_VERIFIED", { userId, ip: req.ip, metadata: { transferId } });
    res.json({ message: `Transferred $${pending.amount.toLocaleString()}`, referenceId: pending.reference_id, cashBalance: outcome.cashBalance, portfolioId: pending.portfolio_id });
  } catch (err) {
    res.status(err instanceof TypeError || err instanceof RangeError ? 400 : 500).json({ error: err.message });
  }
});

module.exports = router;
