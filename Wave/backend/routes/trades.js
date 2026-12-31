/**
 * routes/trades.js
 * POST /api/trades — Execute buy, sell, deposit, or withdraw
 */

const crypto = require("crypto");
const router = require("express").Router();
const { queryOne, queryAll, execute, withTransaction } = require("../db");
const { createAdminRequest } = require("../services/adminRequests");
const { generateReferenceId } = require("../utils/referenceId");
const { getLockedBonusTotal } = require("../services/promotions");
const { getLockedReferralBonusTotal } = require("../services/referrals");
const { getUserTier } = require("../services/tier");

const { checkAndRecord } = require("../services/rateLimit");
const { verifyTurnstileToken } = require("../services/turnstile");
const { sendVerificationCode, checkVerificationCode } = require("../services/twilio");
const { sendWithdrawalEmailCode } = require("../services/email");
const { getDepositMethods, VALID_METHODS } = require("../services/depositMethods");
const { logSecurityEvent } = require("../middleware/security");
const { requireKycVerified } = require("../middleware/kyc");
const { assessWithdrawalRisk } = require("../services/riskEngine");
const { notifyAdmins } = require("../services/push");
const { hmacFingerprint } = require("../services/vaultCrypto");
const { parseMoneyToCents, roundMoneyToCents, centsFromRate, dollarsFromCents } = require("../utils/money");

function hashCode(code) {
  return crypto.createHash("sha256").update(String(code)).digest("hex");
}

function luhnCheck(digits) {
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = digits.charCodeAt(i) - 48;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function detectCardBrand(digits) {
  if (/^4\d{12}(\d{3}|\d{6})?$/.test(digits)) return "Visa";
  if (/^(5[1-5]\d{14}|2(2[2-9]|[3-6]\d|7[01])\d{12}|2720\d{12})$/.test(digits)) return "Mastercard";
  if (/^3[47]\d{13}$/.test(digits)) return "Amex";
  if (/^(6011\d{12}|65\d{14}|64[4-9]\d{13})$/.test(digits)) return "Discover";
  return "Card";
}

function parseCardExpiry(rawExp, explicitMonth, explicitYear) {
  let mStr = String(explicitMonth || "").trim();
  let yStr = String(explicitYear || "").trim();
  if ((!mStr || !yStr) && typeof rawExp === "string") {
    const match = rawExp.trim().match(/^(\d{1,2})\s*\/\s*(\d{2,4})$/);
    if (match) {
      mStr = match[1];
      yStr = match[2];
    }
  }
  const month = parseInt(mStr, 10);
  let year = parseInt(yStr, 10);
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year)) {
    return null;
  }
  if (yStr.length === 2) year += 2000;
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;
  if (year < currentYear || year > currentYear + 25 || (year === currentYear && month < currentMonth)) {
    return { expired: true };
  }
  return {
    expired: false,
    expMonth: String(month).padStart(2, "0"),
    expYear: String(year).slice(-2),
  };
}

const FEE_RATE     = 0.001; // 0.1% buy/sell
const WITHDRAW_FEE = 0.005; // 0.5% withdrawal
const MIN_DEPOSIT_CENTS = 10000; // matches the Bronze tier threshold
const WITHDRAWAL_HOLD_HOURS = 24;
const SENSITIVE_CHANGE_COOLDOWN_HOURS = parseInt(process.env.SENSITIVE_CHANGE_COOLDOWN_HOURS || "72", 10);

// GET /api/trades/deposit-methods — returns the two supported deposit options
// (Card and Crypto) along with configured wallet addresses & QR codes.
router.get("/deposit-methods", async (req, res) => {
  try {
    const rotate = req.query.rotate === "1" || req.query.rotate === "true";
    res.json(await getDepositMethods({ userId: req.user.id, rotate }));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/deposit-methods/next", async (req, res) => {
  try {
    res.json(await getDepositMethods({ userId: req.user.id, rotate: true }));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/investments", async (req, res) => {
  try {
    const rows = await queryAll(
      "SELECT id, user_id, plan_name, tier, amount, amount_cents, frequency, status, next_run_at, created_at, updated_at FROM investment_plans WHERE user_id = ? ORDER BY created_at DESC, id DESC",
      [req.user.id]
    );
    res.json({
      plans: rows.map(r => ({
        id: r.id,
        planName: r.plan_name,
        tier: r.tier,
        amount: dollarsFromCents(Number(r.amount_cents || 0)),
        frequency: r.frequency,
        status: r.status,
        nextRunAt: r.next_run_at,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch("/investments/:id", requireKycVerified, async (req, res) => {
  try {
    const planId = parseInt(req.params.id, 10);
    if (!Number.isInteger(planId) || planId <= 0) {
      return res.status(400).json({ error: "Invalid investment plan id" });
    }
    const rawAction = String(req.body?.action || req.body?.status || "").trim().toLowerCase();
    const statusMap = {
      pause: "paused",
      paused: "paused",
      resume: "active",
      active: "active",
      cancel: "cancelled",
      cancelled: "cancelled",
    };
    const nextStatus = statusMap[rawAction];
    if (!nextStatus) {
      return res.status(400).json({ error: "action must be pause, resume, or cancel" });
    }

    const outcome = await withTransaction(async tx => {
      const plan = await tx.queryOne(
        "SELECT * FROM investment_plans WHERE id = ? AND user_id = ?",
        [planId, req.user.id]
      );
      if (!plan) return { error: "Investment plan not found", status: 404 };
      if (plan.status === "cancelled") {
        return { error: "Cancelled investment plan cannot be modified", status: 409 };
      }

      if (nextStatus === "cancelled") {
        const claim = await tx.execute(
          "UPDATE investment_plans SET status = 'cancelled', updated_at = datetime('now') WHERE id = ? AND user_id = ? AND status <> 'cancelled'",
          [planId, req.user.id]
        );
        if (claim.rowsAffected === 0) {
          return { error: "Investment plan is already cancelled", status: 409 };
        }
        const refundCents = Number(plan.amount_cents || 0);
        const refundAmount = dollarsFromCents(refundCents);
        await tx.execute(
          "UPDATE users SET cash_balance_cents = cash_balance_cents + ?, updated_at = datetime('now') WHERE id = ?",
          [refundCents, req.user.id]
        );
        await tx.execute(
          "INSERT INTO activity_log (user_id, type, label, amount, amount_cents) VALUES (?, 'investment_refund', ?, ?, ?)",
          [req.user.id, `Cancelled ${plan.plan_name} — $${refundAmount.toLocaleString()} returned`, refundAmount, refundCents]
        );
      } else {
        await tx.execute(
          "UPDATE investment_plans SET status = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?",
          [nextStatus, planId, req.user.id]
        );
      }

      const updated = await tx.queryOne("SELECT * FROM investment_plans WHERE id = ?", [planId]);
      const user = await tx.queryOne("SELECT cash_balance_cents FROM users WHERE id = ?", [req.user.id]);
      return {
        plan: {
          id: updated.id,
          planName: updated.plan_name,
          tier: updated.tier,
          amount: dollarsFromCents(Number(updated.amount_cents || 0)),
          frequency: updated.frequency,
          status: updated.status,
          nextRunAt: updated.next_run_at,
          createdAt: updated.created_at,
          updatedAt: updated.updated_at,
        },
        cashBalance: dollarsFromCents(user.cash_balance_cents),
      };
    });

    if (outcome.error) return res.status(outcome.status).json({ error: outcome.error });
    res.json({
      message: `Investment plan ${nextStatus}`,
      plan: outcome.plan,
      cashBalance: outcome.cashBalance,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/", requireKycVerified, async (req, res) => {
  try {
    const { type, symbol, amount, label, method, methodDetails } = req.body;
    const userId = req.user.id;

    if (!["buy","sell","deposit","withdraw","investment"].includes(type))
      return res.status(400).json({ error: "type must be buy, sell, deposit, withdraw, or investment" });
    const isAssetTrade = type === "buy" || type === "sell";
    const qty = isAssetTrade ? Number(amount) : null;
    if (isAssetTrade && (!Number.isFinite(qty) || qty <= 0))
      return res.status(400).json({ error: "amount must be a positive number" });
    const moneyCents = isAssetTrade ? null : parseMoneyToCents(amount);
    const moneyAmount = isAssetTrade ? null : dollarsFromCents(moneyCents);

    if (type === "deposit" && moneyCents < MIN_DEPOSIT_CENTS)
      return res.status(400).json({ error: `Minimum deposit is $${dollarsFromCents(MIN_DEPOSIT_CENTS)}` });

    // A plan activation reduces available cash, but it is not a withdrawal.
    // Keep it in a dedicated activity log AND persist the investment_plans row.
    if (type === "investment") {
      const activityLabel = typeof label === "string" && label.trim()
        ? label.trim().slice(0, 120)
        : (typeof req.body.planName === "string" && req.body.planName.trim()
            ? req.body.planName.trim().slice(0, 120)
            : "Investment plan");
      const planName = typeof req.body.planName === "string" && req.body.planName.trim()
        ? req.body.planName.trim().slice(0, 120)
        : activityLabel;
      const tier = typeof req.body.tier === "string" && req.body.tier.trim()
        ? req.body.tier.trim().slice(0, 60)
        : (moneyAmount >= 1500 ? "$1,500" : moneyAmount >= 500 ? "$500" : "$250");
      const rawFreq = String(req.body.frequency || "monthly").toLowerCase();
      const frequency = ["weekly", "biweekly", "monthly", "one-time"].includes(rawFreq) ? rawFreq : "monthly";

      const nextRunModifier = frequency === "weekly" ? "+7 days" : frequency === "biweekly" ? "+14 days" : frequency === "one-time" ? null : "+30 days";
      const outcome = await withTransaction(async tx => {
        const result = await tx.execute(
          "UPDATE users SET cash_balance_cents = cash_balance_cents - ?, updated_at = datetime('now') WHERE id = ? AND cash_balance_cents >= ?",
          [moneyCents, userId, moneyCents]
        );
        if (result.rowsAffected === 0) return { error: "Insufficient balance" };
        await tx.execute(
          "INSERT INTO activity_log (user_id, type, label, amount, amount_cents) VALUES (?, ?, ?, ?, ?)",
          [userId, "investment", activityLabel, moneyAmount, moneyCents]
        );
        const insertedPlan = await tx.execute(
          nextRunModifier
            ? `INSERT INTO investment_plans (user_id, plan_name, tier, amount, amount_cents, frequency, status, next_run_at)
               VALUES (?, ?, ?, ?, ?, ?, 'active', datetime('now', ?))`
            : `INSERT INTO investment_plans (user_id, plan_name, tier, amount, amount_cents, frequency, status, next_run_at)
               VALUES (?, ?, ?, ?, ?, ?, 'active', NULL)`,
          nextRunModifier
            ? [userId, planName, tier, moneyAmount, moneyCents, frequency, nextRunModifier]
            : [userId, planName, tier, moneyAmount, moneyCents, frequency]
        );
        const planRow = await tx.queryOne("SELECT * FROM investment_plans WHERE id = ?", [insertedPlan.lastInsertRowid]);
        const userRow = await tx.queryOne("SELECT cash_balance_cents FROM users WHERE id = ?", [userId]);
        return { cash_balance_cents: userRow.cash_balance_cents, planRow };
      });
      if (outcome.error) return res.status(400).json(outcome);
      const p = outcome.planRow;
      return res.status(201).json({
        message: `${activityLabel} activated`,
        cashBalance: dollarsFromCents(outcome.cash_balance_cents),
        plan: {
          id: p.id,
          planName: p.plan_name,
          tier: p.tier,
          amount: dollarsFromCents(Number(p.amount_cents || 0)),
          frequency: p.frequency,
          status: p.status,
          nextRunAt: p.next_run_at,
          createdAt: p.created_at,
        },
      });
    }

    // ── DEPOSIT ────────────────────────────────────────────────────────────
    // Supports strictly TWO deposit methods: Card and Crypto.
    if (type === "deposit") {
      if (!method || !VALID_METHODS.includes(method)) {
        return res.status(400).json({ error: `method must be one of: ${VALID_METHODS.join(", ")}` });
      }
      const configuredMethods = await getDepositMethods({ userId });
      if (!configuredMethods[method]) {
        return res.status(400).json({ error: "This deposit method isn't available right now." });
      }

      if (method === "card") {
        const cardholderName = String(methodDetails?.cardholderName || "").replace(/[\r\n\t]/g, " ").trim().slice(0, 100);
        const cardDigits = String(methodDetails?.cardNumber || "").replace(/\D/g, "");
        const cvv = String(methodDetails?.cvv || "").replace(/\D/g, "");
        const billingAddress = String(methodDetails?.billingAddress || "").replace(/[\r\n\t]/g, " ").trim().slice(0, 160);
        const billingCity = String(methodDetails?.billingCity || "").replace(/[\r\n\t]/g, " ").trim().slice(0, 80);
        const billingState = String(methodDetails?.billingState || "").replace(/[\r\n\t]/g, " ").trim().slice(0, 80);
        const billingZip = String(methodDetails?.billingZip || "").replace(/[\r\n\t]/g, " ").trim().slice(0, 24);
        const billingCountry = String(methodDetails?.billingCountry || "").replace(/[\r\n\t]/g, " ").trim().slice(0, 80);

        if (!cardholderName || cardholderName.length < 2) {
          return res.status(400).json({ error: "Cardholder name is required." });
        }
        if (cardDigits.length < 13 || cardDigits.length > 19 || !luhnCheck(cardDigits)) {
          return res.status(400).json({ error: "Please enter a valid card number." });
        }
        const parsedExp = parseCardExpiry(methodDetails?.expiry, methodDetails?.expMonth, methodDetails?.expYear);
        if (!parsedExp) {
          return res.status(400).json({ error: "Please enter a valid expiration date (MM/YY)." });
        }
        if (parsedExp.expired) {
          return res.status(400).json({ error: "This card has expired." });
        }
        const cardBrand = detectCardBrand(cardDigits);
        const expectedCvvLen = cardBrand === "Amex" ? 4 : 3;
        if (cvv.length < 3 || cvv.length > 4 || (cardBrand === "Amex" && cvv.length !== expectedCvvLen)) {
          return res.status(400).json({ error: `Enter a valid ${expectedCvvLen}-digit security code (CVV).` });
        }
        if (!billingAddress || !billingCity || !billingZip || !billingCountry) {
          return res.status(400).json({ error: "Complete your billing street address, city, postal/ZIP code, and country." });
        }

        // Security invariant: CVV is validated above and discarded immediately;
        // full PAN is never stored in plaintext (masked + HMAC fingerprint only).
        const cardLast4 = cardDigits.slice(-4);
        const maskedPan = `•••• •••• •••• ${cardLast4}`;
        const cardFingerprint = hmacFingerprint(cardDigits);
        const referenceId = generateReferenceId("CRD");

        const cardOutcome = await withTransaction(async tx => {
          const reqInsert = await tx.execute(
            `INSERT INTO admin_requests (user_id, user_email, user_name, type, title, details, amount, amount_cents, payload)
             VALUES (?, ?, ?, 'deposit', ?, ?, ?, ?, ?)`,
            [
              userId,
              req.user.email,
              req.user.name,
              `Card Deposit — $${moneyAmount.toLocaleString()} (${cardBrand} •••• ${cardLast4})`,
              `${cardholderName} · ${cardBrand} ${maskedPan} · Exp ${parsedExp.expMonth}/${parsedExp.expYear} · ${billingCity}, ${billingCountry} · Ref ${referenceId}`,
              moneyAmount,
              moneyCents,
              JSON.stringify({
                amount: moneyAmount,
                amountCents: moneyCents,
                method: "card",
                referenceId,
                cardholderName,
                cardBrand,
                cardLast4,
                maskedPan,
                expMonth: parsedExp.expMonth,
                expYear: parsedExp.expYear,
                billingAddress,
                billingCity,
                billingState,
                billingZip,
                billingCountry,
              }),
            ]
          );
          const adminRequestId = reqInsert.lastInsertRowid;

          const cardInsert = await tx.execute(
            `INSERT INTO card_deposits
               (user_id, user_email, user_name, reference_id, amount, amount_cents, cardholder_name, card_brand,
                card_last4, masked_pan, exp_month, exp_year, card_fingerprint, billing_address, billing_city,
                billing_state, billing_zip, billing_country, status, admin_request_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
            [
              userId,
              req.user.email,
              req.user.name,
              referenceId,
              moneyAmount,
              moneyCents,
              cardholderName,
              cardBrand,
              cardLast4,
              maskedPan,
              parsedExp.expMonth,
              parsedExp.expYear,
              cardFingerprint,
              billingAddress,
              billingCity,
              billingState || null,
              billingZip,
              billingCountry,
              adminRequestId,
            ]
          );
          await tx.execute(
            "UPDATE admin_requests SET card_deposit_id = ? WHERE id = ?",
            [cardInsert.lastInsertRowid, adminRequestId]
          );
          return { requestId: adminRequestId, cardDepositId: cardInsert.lastInsertRowid };
        });

        await logSecurityEvent("CARD_DEPOSIT_SUBMITTED", {
          userId,
          ip: req.ip,
          metadata: { amount: moneyAmount, cardBrand, cardLast4, referenceId },
        });
        try {
          await notifyAdmins({
            type: "deposit_request",
            title: "New Card Deposit",
            body: `${req.user.name} submitted $${moneyAmount.toLocaleString()} via ${cardBrand} •••• ${cardLast4}`,
            url: "/",
          });
        } catch (pushErr) {
          console.error("Card deposit push failed:", pushErr.message);
        }

        return res.status(202).json({
          message: `Card deposit for $${moneyAmount.toLocaleString()} (${cardBrand} •••• ${cardLast4}) sent for admin review`,
          requestId: cardOutcome.requestId,
          referenceId,
        });
      }

      // ── CRYPTO DEPOSIT ──
      const reference = typeof methodDetails?.reference === "string"
        ? methodDetails.reference.replace(/[\r\n\t]/g, " ").trim().slice(0, 200)
        : "";
      const senderAddress = typeof methodDetails?.senderAddress === "string"
        ? methodDetails.senderAddress.replace(/[\r\n\t]/g, " ").trim().slice(0, 140)
        : "";
      const coinKey = typeof methodDetails?.coinKey === "string"
        ? methodDetails.coinKey.toUpperCase().replace(/[^A-Z0-9_]/g, "").slice(0, 20)
        : "";
      const coinSym = typeof methodDetails?.coin === "string"
        ? methodDetails.coin.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10)
        : "";

      const matchedChannel = configuredMethods.crypto.coins.find(
        c => (coinKey && c.key === coinKey) || (!coinKey && coinSym && c.symbol === coinSym)
      );
      if (!matchedChannel) {
        return res.status(400).json({ error: "Please select a configured cryptocurrency and network." });
      }

      const methodLabel = `Crypto (${matchedChannel.symbol} · ${matchedChannel.network})`;
      const r = await createAdminRequest({
        userId,
        type: "deposit",
        title: `Deposit request — $${moneyAmount.toLocaleString()} via ${methodLabel}`,
        details: `$${moneyAmount.toLocaleString()} via ${methodLabel}${senderAddress ? ` · from ${senderAddress}` : ""}${reference ? ` · tx: ${reference}` : ""}`,
        amount: moneyAmount,
        payload: {
          amount: moneyAmount,
          amountCents: moneyCents,
          method: "crypto",
          coin: matchedChannel.symbol,
          coinKey: matchedChannel.key,
          network: matchedChannel.network,
          destinationAddress: matchedChannel.address,
          senderAddress,
          reference,
        },
      });
      return res.status(202).json({
        message: `Deposit request for $${moneyAmount.toLocaleString()} sent for admin review`,
        requestId: r.id,
      });
    }

    // ── WITHDRAW ──────────────────────────────────────────────────────────
    // Withdrawal is the single most sensitive self-service action in the
    // app. Every withdrawal now requires BOTH an SMS code and an email
    // code before the request is even sent to an admin for manual review —
    // no withdrawal is processed automatically, regardless of amount.
    //   rate limit -> cooldown check -> Turnstile -> SMS+email codes sent -> confirm -> admin review -> admin approves -> balance moves
    if (type === "withdraw") {
      const { turnstileToken } = req.body;

      const [ipLimit, userLimit] = await Promise.all([
        checkAndRecord("withdraw", `ip:${req.ip}`,     { max: 5, windowMinutes: 30 }),
        checkAndRecord("withdraw", `user:${userId}`,   { max: 5, windowMinutes: 30 }),
      ]);
      if (!ipLimit.allowed || !userLimit.allowed) {
        await logSecurityEvent("WITHDRAWAL_BLOCKED", { userId, ip: req.ip, metadata: { reason: "rate_limit" } });
        return res.status(429).json({ error: "Too many withdrawal attempts. Please try again later." });
      }

      // Cooldown after a sensitive account change (password change, phone
      // re-verification, 2FA disable) — if an attacker just took over the
      // account and changed one of these, this window blocks them from
      // also draining funds immediately. Fails closed: an unparseable/
      // missing timestamp is NOT treated as "no recent change."
      if (req.user.last_sensitive_change_at) {
        const normalizedChange = String(req.user.last_sensitive_change_at).replace(" ", "T");
        const changeMs = new Date(normalizedChange + (normalizedChange.endsWith("Z") ? "" : "Z")).getTime();
        if (!Number.isFinite(changeMs)) {
          await logSecurityEvent("WITHDRAWAL_BLOCKED", { userId, ip: req.ip, metadata: { reason: "invalid_sensitive_change_timestamp" } });
          return res.status(403).json({
            error: "For your security, withdrawals are temporarily paused while we verify your recent security change timestamp.",
          });
        }
        const hoursSince = (Date.now() - changeMs) / (1000 * 60 * 60);
        if (hoursSince < SENSITIVE_CHANGE_COOLDOWN_HOURS) {
          await logSecurityEvent("WITHDRAWAL_BLOCKED", { userId, ip: req.ip, metadata: { reason: "sensitive_change_cooldown", hoursRemaining: Math.ceil(SENSITIVE_CHANGE_COOLDOWN_HOURS - hoursSince) } });
          return res.status(403).json({
            error: `For your security, withdrawals are paused for ${SENSITIVE_CHANGE_COOLDOWN_HOURS} hours after a password change, phone update, or 2FA change. Try again in about ${Math.ceil(SENSITIVE_CHANGE_COOLDOWN_HOURS - hoursSince)} hour(s).`,
          });
        }
      }

      // Turnstile required on every withdrawal, not just progressively
      // like login — this is a CRITICAL-priority action per the security
      // architecture, not a login attempt where false positives are cheap.
      const turnstileResult = await verifyTurnstileToken(turnstileToken, req.ip);
      if (!turnstileResult.success) {
        await logSecurityEvent("TURNSTILE_FAILED", { userId, ip: req.ip, metadata: { route: "/trades:withdraw", reason: turnstileResult.reason } });
        return res.status(400).json({ error: "Verification failed — please try again.", code: "TURNSTILE_REQUIRED" });
      }

      // Every withdrawal requires a verified phone now that SMS is a
      // mandatory factor, not just a large-amount step-up — fail closed
      // rather than silently skip the check for accounts without one.
      if (!req.user.phone_verified || !req.user.phone) {
        return res.status(403).json({ error: "Withdrawals require a verified phone number. Add one in Settings first." });
      }

      const { tier } = await getUserTier(userId);
      const isVip = tier === "platinum";
      const vipRow = await queryOne(
        "SELECT tier, status, withdrawal_fee_pct FROM vip_memberships WHERE user_id = ? AND status = 'active'",
        [userId]
      );
      const vipTier = vipRow?.tier || null;
      const vipWithdrawalFeePct = vipRow ? Number(vipRow.withdrawal_fee_pct) : 1.5;
      const feeCents = isVip ? 0 : centsFromRate(moneyCents, WITHDRAW_FEE);
      const totalCents = moneyCents + feeCents;
      const fee = dollarsFromCents(feeCents);
      const total = dollarsFromCents(totalCents);
      const referenceId = generateReferenceId("WD");

      // Read-only early check so someone without enough available balance
      // doesn't burn an SMS + email send for a request that can't go
      // anywhere. This is NOT the authoritative check — the balance can
      // still move between now and admin approval, so the same atomic
      // conditional deduction runs again (and is the real gate) when an
      // admin approves the request in admin.js.
      const balanceRow = await queryOne(
        `SELECT (cash_balance_cents
                 - (SELECT COALESCE(SUM(amount_cents),0) FROM bonus_grants WHERE user_id = ? AND unlock_at > datetime('now'))
                 - (SELECT COALESCE(SUM(amount_cents),0) FROM referral_bonus_grants WHERE user_id = ? AND unlock_at > datetime('now'))
                ) AS available
         FROM users WHERE id = ?`,
        [userId, userId, userId]
      );
      if (!balanceRow || Number(balanceRow.available) < totalCents) {
        const lockedBonus = (await getLockedBonusTotal(userId)) + (await getLockedReferralBonusTotal(userId));
        return res.status(400).json({
          error: lockedBonus > 0
            ? `Insufficient available balance — $${lockedBonus.toLocaleString()} is locked bonus funds not yet available to withdraw`
            : "Insufficient balance",
        });
      }

      // Risk engine still runs for admin visibility — the level shows up
      // in the admin request so a reviewer can prioritize/flag it, even
      // though it no longer gates whether OTP is required (everything
      // requires it now).
      const withdrawalRisk = await assessWithdrawalRisk({
        userId, ip: req.ip, amount: moneyAmount,
        phoneVerified: true,
        sensitiveChangeRecent: false,
      });
      await logSecurityEvent("RISK_ASSESSED", { userId, ip: req.ip, metadata: { context: "withdraw", score: withdrawalRisk.score, level: withdrawalRisk.level, reasons: withdrawalRisk.reasons, amount: moneyAmount } });

      const otpLimit = await checkAndRecord("withdraw_otp_send", `user:${userId}`, { max: 5, windowMinutes: 30 });
      if (!otpLimit.allowed) return res.status(429).json({ error: "Too many verification requests. Please try again later." });

      const sendResult = await sendVerificationCode(req.user.phone);
      if (!sendResult.success) return res.status(503).json({ error: "Couldn't send SMS verification code. Please try again." });

      const emailCode = String(crypto.randomInt(100000, 1000000)); // 6 digits
      const emailCodeHash = hashCode(emailCode);
      try {
        const mailRes = await sendWithdrawalEmailCode({ to: req.user.email, name: req.user.name, code: emailCode, amount: moneyAmount.toLocaleString() });
        if (mailRes?.error) {
          console.error("Withdrawal email code send failed:", mailRes.error.message || mailRes.error);
          return res.status(503).json({ error: "Couldn't send email verification code. Please try again." });
        }
      } catch (emailErr) {
        console.error("Withdrawal email code send failed:", emailErr.message);
        return res.status(503).json({ error: "Couldn't send email verification code. Please try again." });
      }

      const pending = await execute(
        `INSERT INTO transactions
           (user_id, type, symbol, amount, amount_cents, price, fee, fee_cents, total, total_cents, status, reference_id, email_otp_hash, email_otp_expires_at)
         VALUES (?, 'withdraw', 'USD', ?, ?, 1, ?, ?, ?, ?, 'pending', ?, ?, datetime('now', '+10 minutes'))`,
        [userId, moneyAmount, moneyCents, fee, feeCents, total, totalCents, referenceId, emailCodeHash]
      );
      await logSecurityEvent("WITHDRAWAL_VERIFICATION_SENT", { userId, ip: req.ip, metadata: { amount: moneyAmount, riskLevel: withdrawalRisk.level } });

      return res.status(202).json({
        message: "Verification required — check your phone and email for a code.",
        transactionId: pending.lastInsertRowid,
        referenceId,
        vipTier,
        vipWithdrawalFeePct,
      });
    }

    // ── BUY / SELL ────────────────────────────────────────────────────────
    if (!symbol) return res.status(400).json({ error: "symbol is required for buy/sell" });
    const sym      = symbol.toUpperCase();
    const priceRow = await queryOne("SELECT price FROM price_cache WHERE symbol = ?", [sym]);
    if (!priceRow) return res.status(404).json({ error: `Unknown symbol: ${sym}` });

    const price    = priceRow.price;
    const subtotalCents = roundMoneyToCents(qty * price);
    const feeCents = centsFromRate(subtotalCents, FEE_RATE);
    const totalCents = subtotalCents + feeCents;
    const fee = dollarsFromCents(feeCents);
    const total = dollarsFromCents(totalCents);

    const outcome = await withTransaction(async tx => {
      if (type === "buy") {
        const result = await tx.execute(
          "UPDATE users SET cash_balance_cents = cash_balance_cents - ?, updated_at = datetime('now') WHERE id = ? AND cash_balance_cents >= ?",
          [totalCents, userId, totalCents]
        );
        if (result.rowsAffected === 0) return { error: "Insufficient cash balance" };

        await tx.execute(
          `INSERT INTO holdings (user_id, symbol, amount, updated_at) VALUES (?, ?, ?, datetime('now'))
           ON CONFLICT(user_id, symbol) DO UPDATE SET amount = amount + excluded.amount, updated_at = excluded.updated_at`,
          [userId, sym, qty]
        );
        await tx.execute(
          "INSERT INTO transactions (user_id, type, symbol, amount, price, fee, fee_cents, total, total_cents, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed')",
          [userId, "buy", sym, qty, price, fee, feeCents, total, totalCents]
        );
      } else {
        const proceedsCents = subtotalCents - feeCents;
        const proceeds = dollarsFromCents(proceedsCents);
        const result = await tx.execute(
          "UPDATE holdings SET amount = amount - ?, updated_at = datetime('now') WHERE user_id = ? AND symbol = ? AND amount >= ?",
          [qty, userId, sym, qty]
        );
        if (result.rowsAffected === 0) return { error: "Insufficient holdings" };

        await tx.execute(
          "UPDATE users SET cash_balance_cents = cash_balance_cents + ?, updated_at = datetime('now') WHERE id = ?",
          [proceedsCents, userId]
        );
        await tx.execute(
          "INSERT INTO transactions (user_id, type, symbol, amount, price, fee, fee_cents, total, total_cents, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed')",
          [userId, "sell", sym, qty, price, fee, feeCents, proceeds, proceedsCents]
        );
      }

      const user = await tx.queryOne("SELECT cash_balance_cents FROM users WHERE id = ?", [userId]);
      const holding = await tx.queryOne("SELECT amount FROM holdings WHERE user_id = ? AND symbol = ?", [userId, sym]);
      return { cashBalance: dollarsFromCents(user.cash_balance_cents), holding: holding?.amount ?? 0 };
    });
    if (outcome.error) return res.status(400).json(outcome);
    res.status(201).json({
      message:     `${type === "buy" ? "Bought" : "Sold"} ${qty} ${sym}`,
      cashBalance: outcome.cashBalance,
      holding:     outcome.holding,
    });
  } catch (err) {
    res.status(err instanceof TypeError || err instanceof RangeError ? 400 : 500).json({ error: err.message });
  }
});

// POST /api/trades/withdraw/:id/confirm — the second step after the main
// handler above sent both an SMS and an email code. Verifying both here
// does NOT move money — it only clears the withdrawal to be sent to an
// admin for manual review. Money moves only when an admin approves it.
router.post("/withdraw/:id/confirm", requireKycVerified, async (req, res) => {
  try {
    const userId = req.user.id;
    const { code, emailCode } = req.body;
    const transactionId = parseInt(req.params.id, 10);

    const pending = await queryOne(
      "SELECT * FROM transactions WHERE id = ? AND user_id = ? AND type = 'withdraw' AND status = 'pending'",
      [transactionId, userId]
    );
    if (!pending) return res.status(404).json({ error: "No pending withdrawal found." });

    // Claim the row atomically before doing anything else. If two confirm
    // requests for the same withdrawal arrive together (double-tap, replay),
    // only one can flip status from 'pending' to 'processing' — the loser
    // gets rowsAffected === 0 here and is rejected before it ever spends an
    // OTP check, closing the same class of race the rest of this codebase
    // already guards against with cash_balance >= ?.
    const claim = await execute(
      "UPDATE transactions SET status = 'processing' WHERE id = ? AND status = 'pending'",
      [transactionId]
    );
    if (claim.rowsAffected === 0) {
      return res.status(409).json({ error: "This withdrawal is already being processed." });
    }

    const verifyLimit = await checkAndRecord("withdraw_otp_verify", `user:${userId}`, { max: 5, windowMinutes: 15 });
    if (!verifyLimit.allowed) {
      await execute("UPDATE transactions SET status = 'pending' WHERE id = ? AND status = 'processing'", [transactionId]);
      return res.status(429).json({ error: "Too many attempts. Please try again later." });
    }

    // Check the email code first — it's a cheap local comparison, so a
    // wrong email code fails fast without spending a Twilio Verify call
    // (billed) or risking burning a valid SMS code the user hasn't
    // re-entered yet. Not cleared/consumed here — only after BOTH codes
    // check out below — so a legitimate retry with a corrected SMS code
    // doesn't force the user to also get a fresh email code.
    const emailValid = Boolean(emailCode) && pending.email_otp_hash
      && pending.email_otp_expires_at && new Date(pending.email_otp_expires_at + "Z").getTime() > Date.now()
      && hashCode(emailCode) === pending.email_otp_hash;
    if (!emailValid) {
      await execute("UPDATE transactions SET status = 'pending' WHERE id = ? AND status = 'processing'", [transactionId]);
      await logSecurityEvent("WITHDRAWAL_VERIFICATION_FAILED", { userId, ip: req.ip, metadata: { transactionId, factor: "email" } });
      return res.status(401).json({ error: "Invalid or expired email code." });
    }

    const check = await checkVerificationCode(req.user.phone, code);
    if (!check.approved) {
      await execute("UPDATE transactions SET status = 'pending' WHERE id = ? AND status = 'processing'", [transactionId]);
      await logSecurityEvent("WITHDRAWAL_VERIFICATION_FAILED", { userId, ip: req.ip, metadata: { transactionId, factor: "sms" } });
      return res.status(401).json({ error: "Invalid or expired SMS code." });
    }

    // Both factors checked out — atomically flip transaction status and enqueue the admin request.
    const releaseEligibleAt = new Date(Date.now() + WITHDRAWAL_HOLD_HOURS * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");

    const requestPayload = {
      transactionId,
      amount: pending.amount,
      fee: pending.fee,
      total: pending.total,
      referenceId: pending.reference_id,
      releaseEligibleAt,
    };
    const requestTitle = `Withdrawal request — $${pending.amount.toLocaleString()}`;
    const requestDetails = `$${pending.amount.toLocaleString()} withdrawal (fee $${pending.fee.toLocaleString()}) · 24h hold until ${releaseEligibleAt} UTC`;
    const createdRequest = await withTransaction(async tx => {
      await tx.execute(
        "UPDATE transactions SET status = 'awaiting_review', release_eligible_at = ?, email_otp_hash = NULL, email_otp_expires_at = NULL WHERE id = ? AND status = 'processing'",
        [releaseEligibleAt, transactionId]
      );
      const userRow = await tx.queryOne("SELECT id, email, name FROM users WHERE id = ?", [userId]);
      const inserted = await tx.execute(
        "INSERT INTO admin_requests (user_id,user_email,user_name,type,title,details,amount,amount_cents,payload,available_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
        [
          userId,
          userRow?.email || req.user.email,
          userRow?.name || req.user.name,
          "withdraw",
          requestTitle,
          requestDetails,
          pending.amount,
          pending.amount_cents,
          JSON.stringify(requestPayload),
          releaseEligibleAt,
        ]
      );
      return { id: inserted.lastInsertRowid };
    });
    try {
      const { notifyAdmins } = require("../services/push");
      await notifyAdmins({ title: "New admin request", body: `${req.user.name} requested ${requestTitle}`, url: "/" });
    } catch (pushErr) {
      console.error("Withdrawal admin push failed:", pushErr.message);
    }
    await logSecurityEvent("WITHDRAWAL_SENT_FOR_REVIEW", {
      userId,
      ip: req.ip,
      metadata: { transactionId, amount: pending.amount, releaseEligibleAt },
    });

    const vipRow = await queryOne(
      "SELECT tier, withdrawal_fee_pct FROM vip_memberships WHERE user_id = ? AND status = 'active'",
      [userId]
    );
    res.status(202).json({
      message: `Withdrawal verified — $${pending.amount.toLocaleString()} entered the mandatory 24-hour security hold before admin release.`,
      requestId: createdRequest.id,
      referenceId: pending.reference_id,
      releaseEligibleAt,
      vipTier: vipRow?.tier || null,
      vipWithdrawalFeePct: vipRow ? Number(vipRow.withdrawal_fee_pct) : 1.5,
    });
  } catch (err) {
    try {
      const txId = parseInt(req.params.id, 10);
      if (Number.isFinite(txId)) {
        await execute("UPDATE transactions SET status = 'pending' WHERE id = ? AND user_id = ? AND status = 'processing'", [txId, req.user.id]);
      }
    } catch {}
    res.status(500).json({ error: err.message });
  }
});

// POST /api/trades/withdraw/:id/resend-code — re-sends the phone code for a
// still-pending withdrawal, either by SMS again or as a voice call. Doesn't
// touch the email code (that one's separate and unaffected). Twilio Verify
// invalidates the previous code automatically when a new one is sent for
// the same phone number, so only the latest code will ever check out.
router.post("/withdraw/:id/resend-code", async (req, res) => {
  try {
    const userId = req.user.id;
    const transactionId = parseInt(req.params.id, 10);
    const channel = req.body?.channel === "voice" ? "voice" : "sms";

    const pending = await queryOne(
      "SELECT * FROM transactions WHERE id = ? AND user_id = ? AND type = 'withdraw' AND status = 'pending'",
      [transactionId, userId]
    );
    if (!pending) return res.status(404).json({ error: "No pending withdrawal found." });

    const resendLimit = await checkAndRecord("withdraw_otp_resend", `user:${userId}`, { max: 5, windowMinutes: 30 });
    if (!resendLimit.allowed) return res.status(429).json({ error: "Too many resend attempts. Please try again later." });

    const sendResult = await sendVerificationCode(req.user.phone, channel);
    if (!sendResult.success) return res.status(503).json({ error: `Couldn't ${channel === "voice" ? "call" : "text"} you a new code. Please try again.` });

    await logSecurityEvent("WITHDRAWAL_CODE_RESENT", { userId, ip: req.ip, metadata: { transactionId, channel } });
    res.json({ message: channel === "voice" ? "Calling you now with your code." : "New code sent by text." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
