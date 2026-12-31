/**
 * routes/auth.js
 * POST /api/auth/register          — Email sign-up
 * POST /api/auth/login             — Email sign-in
 * POST /api/auth/refresh           — Refresh access token
 * POST /api/auth/logout            — Invalidate refresh token
 * GET  /api/auth/google            — Start Google OAuth
 * GET  /api/auth/google/callback   — Google OAuth callback
 * GET  /api/auth/me                — Get current user
 * GET  /api/auth/sessions          — List login/device history for current user
 * PATCH /api/auth/profile          — Update name (phone goes through /api/phone; avatar through /api/account/avatar — both real-verification/real-upload flows, see routes/phone.js and routes/account.js)
 * PATCH /api/auth/password         — Change password
 */

const router   = require("express").Router();
const bcrypt   = require("bcryptjs");
const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const jwt      = require("jsonwebtoken");
const crypto   = require("crypto");
const { authenticator } = require("otplib");
const QRCode   = require("qrcode");
const { queryOne, queryAll, execute, withTransaction } = require("../db");
const { signAccessToken, signRefreshToken, JWT_SECRET, authenticate, TERMINATED_MESSAGE } = require("../middleware/auth");
const { generateReferralCode, linkReferral } = require("../services/referrals");
const { checkAndRecord: recordRate, peek: peekRate } = require("../services/rateLimit");
const { dollarsFromCents } = require("../utils/money");
const { verifyTurnstileToken } = require("../services/turnstile");
const { logSecurityEvent } = require("../middleware/security");
const { getOrSetDeviceId, isDeviceTrusted, trustDevice } = require("../services/deviceTrust");
const { assessLoginRisk, assessSignupRisk } = require("../services/riskEngine");
const { normalizeToE164, lookupLineType, sendVerificationCode, checkVerificationCode } = require("../services/twilio");
const { sendVerificationEmail, sendNewDeviceLoginAlert, sendPasswordResetEmail, sendLoginEmailCode } = require("../services/email");
const { isDisposableEmail } = require("../services/disposableEmail");

const EMAIL_VERIFY_TTL_MINUTES = parseInt(process.env.EMAIL_VERIFY_TTL_MINUTES || "60", 10);
const SIGNUP_PHONE_TTL_MINUTES = parseInt(process.env.SIGNUP_PHONE_TTL_MINUTES || "15", 10);

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function splitDisplayName(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  return { firstName: parts[0] || "", lastName: parts.slice(1).join(" ") || "" };
}

function cleanNamePart(value) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, 80);
}

function makeDisplayName(firstName, lastName, fallback = "") {
  return `${cleanNamePart(firstName)} ${cleanNamePart(lastName)}`.trim() || String(fallback || "").trim();
}

function apiBaseUrl(req) {
  return (process.env.API_PUBLIC_URL || process.env.BACKEND_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
}

function clientBaseUrl() {
  return (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, "");
}

async function issueEmailVerification(user, req) {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const verifyCode = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashToken(verifyCode);
  await execute("DELETE FROM email_verification_tokens WHERE user_id = ? AND used_at IS NULL", [user.id]);
  await execute(
    "INSERT INTO email_verification_tokens (user_id, token_hash, code_hash, expires_at) VALUES (?, ?, ?, datetime('now', ?))",
    [user.id, tokenHash, codeHash, `+${EMAIL_VERIFY_TTL_MINUTES} minutes`]
  );
  const verifyUrl = `${apiBaseUrl(req)}/api/auth/verify-email?token=${encodeURIComponent(token)}`;
  return sendVerificationEmail({ to: user.email, name: user.name, verifyUrl, verifyCode });
}

async function maybeSendNewDeviceEmail(user, req, wasTrusted) {
  if (wasTrusted || !user.email_verified) return;
  try {
    await sendNewDeviceLoginAlert({
      to: user.email,
      name: user.name,
      device: parseDevice(req.headers["user-agent"]),
      ip: req.ip,
      time: new Date().toISOString(),
    });
  } catch (err) {
    console.error("New-device login email failed:", err.message);
  }
}

// ── Safe user shape returned to frontend ────────────────────────────────────
// async — looks up real permissions from the `roles` table (users.role ->
// roles.role_key) instead of a per-user column. Every caller must `await` it.
const safeUser = async (u) => {
  const roleRow = u.role ? await queryOne("SELECT permissions FROM roles WHERE role_key = ?", [u.role]) : null;
  let permissions = {};
  if (roleRow) {
    try {
      permissions = JSON.parse(roleRow.permissions);
    } catch (err) {
      console.error(`Malformed permissions JSON for role "${u.role}"; defaulting to no permissions:`, err.message);
    }
  }
  return {
    id:            u.id,
    email:         u.email,
    name:          u.name,
    firstName:     u.first_name    || null,
    lastName:      u.last_name     || null,
    emailVerified: Boolean(u.email_verified),
    cashBalance:   dollarsFromCents(Number(u.cash_balance_cents || 0)),
    phone:         u.phone          || null,
    phoneVerified: u.phone_verified || 0,
    avatarUrl:     u.avatar_url     || null,
    dateOfBirth:   u.date_of_birth  || null,
    country:       u.country        || null,
    kycStatus:     u.kyc_status     || (u.kyc_id_status === "verified" && u.kyc_addr_status === "verified" ? "verified" : "unverified"),
    kycIdStatus:   u.kyc_id_status  || "pending",
    kycAddrStatus: u.kyc_addr_status|| "pending",
    kycSubmittedAt: u.kyc_submitted_at || null,
    kycReviewedAt:  u.kyc_reviewed_at  || null,
    kycRejectionReason: u.kyc_rejection_reason || null,
    telegramId:    u.telegram_id || null,
    telegramUsername: u.telegram_username || null,
    createdAt:     u.created_at,
    role:          u.role           || "user",
    totpEnabled:   Boolean(u.totp_enabled),
    permissions,
  };
};

/**
 * Turns a User-Agent header into a clean readable label like "Chrome on Windows"
 * or "Safari on iPhone". Best-effort only — unrecognized UAs fall back to
 * "Unknown device" rather than throwing, since this is display-only.
 */
function parseDevice(ua = "") {
  ua = String(ua || "").trim();
  if (!ua) return "Unknown device";

  let os = "Unknown OS";
  if (/iPhone/i.test(ua))                  os = "iPhone";
  else if (/iPad/i.test(ua))               os = "iPad";
  else if (/Android/i.test(ua))            os = "Android";
  else if (/CrOS/i.test(ua))               os = "ChromeOS";
  else if (/Windows/i.test(ua))            os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua))              os = "Linux";

  let browser = "Unknown browser";
  if (/Edg(?:A|iOS)?\//i.test(ua))                             browser = "Edge";
  else if (/OPR\/|Opera\//i.test(ua))                          browser = "Opera";
  else if (/SamsungBrowser\//i.test(ua))                       browser = "Samsung Internet";
  else if (/CriOS\//i.test(ua))                                browser = "Chrome";
  else if (/FxiOS\//i.test(ua))                                browser = "Firefox";
  else if (/Chrome\//i.test(ua))                               browser = "Chrome";
  else if (/Firefox\//i.test(ua))                              browser = "Firefox";
  else if (/Safari\//i.test(ua))                               browser = "Safari";
  else if (/curl\//i.test(ua))                                 browser = "curl";
  else if (/PostmanRuntime/i.test(ua))                         browser = "Postman";
  else if (/\bnode\b|undici/i.test(ua))                        browser = "Node client";

  if (browser === "Unknown browser" && os === "Unknown OS") return "Unknown device";
  if (browser === "Unknown browser") return os;
  if (os === "Unknown OS") return browser;
  return `${browser} on ${os}`;
}

function formatStoredDevice(raw = "") {
  const value = String(raw || "").trim();
  if (!value) return "Unknown device";
  const looksLikeRawUa = /Mozilla\/|AppleWebKit\/|Gecko\/|Trident\/|Chrome\/|Safari\/|Firefox\/|Edg(?:A|iOS)?\/|CriOS\/|FxiOS\/|OPR\/|curl\/|PostmanRuntime|\(/i.test(value) || value.length > 60;
  return looksLikeRawUa ? parseDevice(value) : value;
}

function sessionDeviceKey(row) {
  if (row?.device_id) return `id:${row.device_id}`;
  return `fp:${formatStoredDevice(row?.device)}|${row?.ip || ""}`;
}

/** Creates a session row for this login, superseding prior active rows for the same device */
async function createSession(userId, req, deviceId, { hasStableDeviceId } = {}) {
  const device = parseDevice(req.headers["user-agent"]);
  const ip     = req.ip || null;
  const stableDeviceId = hasStableDeviceId !== undefined
    ? Boolean(hasStableDeviceId && deviceId)
    : Boolean(deviceId && req.cookies?.wave_device_id === deviceId);

  return withTransaction(async tx => {
    const activeRows = await tx.queryAll(
      "SELECT id, device, ip, device_id FROM sessions WHERE user_id = ? AND logout_at IS NULL",
      [userId]
    );
    const staleIds = activeRows
      .filter(row => {
        if (stableDeviceId) {
          return row.device_id === deviceId
            || (!row.device_id && formatStoredDevice(row.device) === device && (row.ip || "") === (ip || ""));
        }
        return formatStoredDevice(row.device) === device && (row.ip || "") === (ip || "");
      })
      .map(row => row.id);

    if (staleIds.length > 0) {
      const placeholders = staleIds.map(() => "?").join(",");
      await tx.execute(
        `UPDATE sessions SET logout_at = datetime('now') WHERE user_id = ? AND logout_at IS NULL AND id IN (${placeholders})`,
        [userId, ...staleIds]
      );
      await tx.execute(
        `DELETE FROM refresh_tokens WHERE user_id = ? AND session_id IN (${placeholders})`,
        [userId, ...staleIds]
      );
    }

    const r = await tx.execute(
      "INSERT INTO sessions (user_id, device, ip, device_id) VALUES (?, ?, ?, ?)",
      [userId, device, ip, deviceId || null]
    );
    return r.lastInsertRowid;
  });
}

function safeParseJsonArray(raw) {
  try {
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function timingSafeHexEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}

// ── Google OAuth Strategy ────────────────────────────────────────────────────
passport.use(new GoogleStrategy(
  {
    clientID:     process.env.GOOGLE_CLIENT_ID     || "YOUR_GOOGLE_CLIENT_ID",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || "YOUR_GOOGLE_CLIENT_SECRET",
    callbackURL:  process.env.GOOGLE_CALLBACK_URL  || "http://localhost:4000/api/auth/google/callback",
  },
  async (accessToken, refreshToken, profile, done) => {
    try {
      const emailObj = profile.emails?.[0];
      const email = String(emailObj?.value || "").trim().toLowerCase();
      if (!email) return done(new Error("Google account did not provide an email address"));
      if (emailObj?.verified === false) return done(new Error("Google email address is not verified"));
      const name  = cleanNamePart(profile.displayName || email.split("@")[0]) || "Trader";

      let user = await queryOne("SELECT * FROM users WHERE google_id = ?", [profile.id]);
      if (!user) {
        user = await queryOne("SELECT * FROM users WHERE email = ?", [email]);
        if (user) {
          await execute("UPDATE users SET google_id = ?, email_verified = 1, email_verified_at = COALESCE(email_verified_at, datetime('now')) WHERE id = ?", [profile.id, user.id]);
          user = await queryOne("SELECT * FROM users WHERE id = ?", [user.id]);
        } else {
          const { firstName, lastName } = splitDisplayName(name);
          const r = await execute(
            "INSERT INTO users (google_id, email, name, first_name, last_name, email_verified, email_verified_at, kyc_status, cash_balance, cash_balance_cents) VALUES (?, ?, ?, ?, ?, 1, datetime('now'), 'unverified', 0, 0)",
            [profile.id, email, name, firstName || null, lastName || null]
          );
          const ownerEmail = (process.env.OWNER_EMAIL || "").trim().toLowerCase();
          if (ownerEmail && email === ownerEmail) {
            await execute("UPDATE users SET role = 'owner' WHERE id = ?", [r.lastInsertRowid]);
          }
          try { await generateReferralCode(r.lastInsertRowid); } catch (e) { console.error("Referral code generation failed:", e.message); }
          user = await queryOne("SELECT * FROM users WHERE id = ?", [r.lastInsertRowid]);
        }
      }
      return done(null, user);
    } catch (err) {
      return done(err);
    }
  }
));

passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser(async (id, done) => {
  try {
    const user = await queryOne("SELECT * FROM users WHERE id = ?", [id]);
    done(null, user || false);
  } catch (err) {
    done(err);
  }
});

// ── Register ─────────────────────────────────────────────────────────────────
router.post("/signup-phone/send-code", async (req, res) => {
  try {
    const phone = normalizeToE164(req.body?.phone);
    const channel = req.body?.channel === "voice" || req.body?.channel === "call" ? "voice" : "sms";
    if (!phone) return res.status(400).json({ error: "Please enter a valid phone number." });

    const [phoneLimit, ipLimit] = await Promise.all([
      recordRate("signup_phone_send", `phone:${phone}`, { max: 5, windowMinutes: 30 }),
      recordRate("signup_phone_send", `ip:${req.ip}`, { max: 8, windowMinutes: 30 }),
    ]);
    if (!phoneLimit.allowed || !ipLimit.allowed) {
      return res.status(429).json({ error: "Too many verification requests. Please try again later." });
    }

    const lookup = await lookupLineType(phone);
    if (lookup.error === "twilio_not_configured") {
      console.error("Twilio is not configured - failing closed on signup phone verification.");
      return res.status(503).json({ error: "Phone verification is temporarily unavailable. Please try again later." });
    }
    if (!lookup.valid) return res.status(400).json({ error: "That doesn't look like a valid phone number." });
    if (lookup.lineType === "landline" && channel === "sms") {
      return res.status(400).json({ error: "Landline numbers need voice verification. Choose voice call or use a mobile number." });
    }
    if (lookup.lineType === "voip") {
      await logSecurityEvent("SIGNUP_VOIP_PHONE_DETECTED", { ip: req.ip, metadata: { phoneLast4: phone.slice(-4) } });
    }

    const sendResult = await sendVerificationCode(phone, channel);
    if (!sendResult.success) {
      return res.status(503).json({ error: "Couldn't send the verification code. Please try again." });
    }

    await logSecurityEvent("SIGNUP_PHONE_VERIFICATION_SENT", { ip: req.ip, metadata: { lineType: lookup.lineType, channel } });
    res.json({ message: channel === "voice" ? "Verification call started." : "Verification code sent.", phone, channel, lineType: lookup.lineType });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/signup-phone/verify-code", async (req, res) => {
  try {
    const phone = normalizeToE164(req.body?.phone);
    const { code } = req.body;
    if (!phone || !code) return res.status(400).json({ error: "phone and code are required" });

    const verifyLimit = await recordRate("signup_phone_verify", `phone:${phone}`, { max: 6, windowMinutes: 15 });
    if (!verifyLimit.allowed) return res.status(429).json({ error: "Too many attempts. Please request a new code." });

    const check = await checkVerificationCode(phone, code);
    if (!check.approved) {
      await logSecurityEvent("SIGNUP_PHONE_VERIFICATION_FAILED", { ip: req.ip, metadata: { phoneLast4: phone.slice(-4) } });
      return res.status(401).json({ error: "Invalid or expired code." });
    }

    const token = crypto.randomBytes(32).toString("base64url");
    await execute(
      "INSERT INTO signup_phone_tokens (phone, token_hash, channel, expires_at) VALUES (?, ?, ?, datetime('now', ?))",
      [phone, hashToken(token), req.body?.channel === "voice" ? "voice" : "sms", `+${SIGNUP_PHONE_TTL_MINUTES} minutes`]
    );
    await logSecurityEvent("SIGNUP_PHONE_VERIFIED", { ip: req.ip, metadata: { phoneLast4: phone.slice(-4) } });
    res.json({ message: "Phone verified.", phone, phoneVerificationToken: token });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/verify-email", async (req, res) => {
  try {
    const token = String(req.query.token || "");
    if (!token) return res.status(400).send("Verification token is required.");
    const row = await queryOne(
      "SELECT id, user_id FROM email_verification_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now')",
      [hashToken(token)]
    );
    if (!row) return res.status(400).send("This verification link is invalid or expired.");

    const used = await execute(
      "UPDATE email_verification_tokens SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL AND expires_at > datetime('now')",
      [row.id]
    );
    if (used.rowsAffected !== 1) return res.status(400).send("This verification link is invalid or expired.");

    await execute(
      "UPDATE users SET email_verified = 1, email_verified_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND email_verified = 0",
      [row.user_id]
    );
    await logSecurityEvent("EMAIL_VERIFIED", { userId: row.user_id, ip: req.ip });
    res.redirect(`${clientBaseUrl()}/?emailVerified=1`);
  } catch (err) {
    res.status(500).send(err.message);
  }
});

router.post("/verify-email-code", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const code = String(req.body?.code || "").trim();
    if (!email || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: "A valid email and 6-digit verification code are required." });
    }

    const [ipLimit, emailLimit] = await Promise.all([
      recordRate("email_verify_code", `ip:${req.ip}`, { max: 10, windowMinutes: 15 }),
      recordRate("email_verify_code", `email:${email}`, { max: 8, windowMinutes: 15 }),
    ]);
    if (!ipLimit.allowed || !emailLimit.allowed) {
      return res.status(429).json({ error: "Too many verification attempts. Please try again later." });
    }

    const user = await queryOne("SELECT id, email_verified FROM users WHERE email = ?", [email]);
    if (!user) {
      return res.status(400).json({ error: "Invalid or expired verification code." });
    }
    if (user.email_verified) {
      return res.json({ verified: true, message: "Email is already verified. You can now sign in." });
    }

    const codeHash = hashToken(code);
    const row = await queryOne(
      "SELECT id, user_id FROM email_verification_tokens WHERE user_id = ? AND code_hash = ? AND used_at IS NULL AND expires_at > datetime('now') ORDER BY id DESC LIMIT 1",
      [user.id, codeHash]
    );
    if (!row) {
      return res.status(400).json({ error: "Invalid or expired verification code." });
    }

    const used = await execute(
      "UPDATE email_verification_tokens SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL AND expires_at > datetime('now')",
      [row.id]
    );
    if (used.rowsAffected !== 1) {
      return res.status(400).json({ error: "Invalid or expired verification code." });
    }

    await execute(
      "UPDATE users SET email_verified = 1, email_verified_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
      [row.user_id]
    );
    await logSecurityEvent("EMAIL_VERIFIED", { userId: row.user_id, ip: req.ip, metadata: { method: "code" } });
    res.json({ verified: true, message: "Email verified. You can now sign in." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PASSWORD_RESET_TTL_MINUTES = parseInt(process.env.PASSWORD_RESET_TTL_MINUTES || "30", 10);

// ── Forgot password ──────────────────────────────────────────────────────────
// Always responds with the same generic message whether or not the email is
// registered — a differing response here would let someone enumerate which
// emails have Wave accounts.
router.post("/forgot-password", async (req, res) => {
  const GENERIC_MESSAGE = "If an account exists for that email, a reset link has been sent.";
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ error: "Email is required." });

    // Rate limit by both email and IP so this can't be used to spam a
    // specific inbox, or to enumerate emails via response timing at volume.
    const emailLimit = await recordRate("forgot_password_email", email, { max: 3, windowMinutes: 30 });
    const ipLimit = await recordRate("forgot_password_ip", req.ip, { max: 10, windowMinutes: 30 });
    if (!emailLimit.allowed || !ipLimit.allowed) return res.json({ message: GENERIC_MESSAGE });

    const user = await queryOne("SELECT id, name, email, password_hash FROM users WHERE email = ?", [email]);
    // No account, or a Google-only account with no password to reset —
    // either way, say nothing that reveals which case it was.
    if (!user || !user.password_hash) return res.json({ message: GENERIC_MESSAGE });

    const token = crypto.randomBytes(32).toString("base64url");
    const tokenHash = hashToken(token);
    await execute("DELETE FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL", [user.id]);
    await execute(
      "INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, datetime('now', ?))",
      [user.id, tokenHash, `+${PASSWORD_RESET_TTL_MINUTES} minutes`]
    );
    // Points straight at the frontend, not a backend GET route — a GET
    // link can get pre-fetched by email-scanner/link-preview bots and burn
    // the token before the person ever clicks it. The token is only
    // consumed when the frontend POSTs it below.
    const resetUrl = `${clientBaseUrl()}/?resetToken=${encodeURIComponent(token)}`;
    const resetMail = await sendPasswordResetEmail({ to: user.email, name: user.name, resetUrl });
    if (resetMail?.error) {
      console.error("forgot-password email delivery failed:", resetMail.error.message || resetMail.error);
    }
    await logSecurityEvent("PASSWORD_RESET_REQUESTED", { userId: user.id, ip: req.ip });

    res.json({ message: GENERIC_MESSAGE });
  } catch (err) {
    // Even on an internal error, don't leak anything more specific than the
    // generic message to the client — log the real error server-side only.
    console.error("forgot-password error:", err.message);
    res.json({ message: GENERIC_MESSAGE });
  }
});

// ── Reset password ───────────────────────────────────────────────────────────
router.post("/reset-password", async (req, res) => {
  try {
    const token = String(req.body?.token || "");
    const newPassword = String(req.body?.password || "");
    if (!token) return res.status(400).json({ error: "Reset token is required." });
    if (newPassword.length < 8) return res.status(400).json({ error: "New password must be at least 8 characters." });

    const row = await queryOne(
      "SELECT id, user_id FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now')",
      [hashToken(token)]
    );
    if (!row) return res.status(400).json({ error: "This reset link is invalid or expired." });

    // Claim the token atomically first — same double-submit protection
    // pattern used for withdrawal confirmation, so two requests racing on
    // the same token can't both succeed.
    const claimed = await execute(
      "UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL AND expires_at > datetime('now')",
      [row.id]
    );
    if (claimed.rowsAffected !== 1) return res.status(400).json({ error: "This reset link is invalid or expired." });

    const hash = await bcrypt.hash(newPassword, 12);
    await execute(
      "UPDATE users SET password_hash = ?, last_sensitive_change_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
      [hash, row.user_id]
    );

    // A password reset means the old password may have been compromised —
    // sign every existing session out everywhere, not just this device.
    await execute("DELETE FROM refresh_tokens WHERE user_id = ?", [row.user_id]);
    await execute("UPDATE sessions SET logout_at = datetime('now') WHERE user_id = ? AND logout_at IS NULL", [row.user_id]);

    await logSecurityEvent("PASSWORD_RESET_COMPLETED", { userId: row.user_id, ip: req.ip });
    res.json({ message: "Password reset. Please sign in with your new password." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/resend-verification", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ error: "Email is required." });

    const [ipLimit, emailLimit] = await Promise.all([
      recordRate("email_verify_resend", `ip:${req.ip}`, { max: 8, windowMinutes: 30 }),
      recordRate("email_verify_resend", `email:${email}`, { max: 4, windowMinutes: 30 }),
    ]);
    if (!ipLimit.allowed || !emailLimit.allowed) {
      return res.status(429).json({ error: "Too many verification emails. Please try again later." });
    }

    const user = await queryOne("SELECT * FROM users WHERE email = ?", [email]);
    if (user && !user.email_verified) {
      const result = await issueEmailVerification(user, req);
      if (result.error) {
        console.error("Verification email resend failed:", result.error.message || result.error);
        return res.status(503).json({ error: "Couldn't send the verification email. Please try again." });
      }
    }

    res.json({ message: "If that account needs verification, a new link has been sent." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/register", async (req, res) => {
  try {
    let { email, name, firstName, lastName, password, date_of_birth, country, referralCode, turnstileToken, phone, phoneVerificationToken } = req.body;
    firstName = cleanNamePart(firstName);
    lastName = cleanNamePart(lastName);
    if ((!firstName || !lastName) && name) {
      const split = splitDisplayName(name);
      firstName ||= split.firstName;
      lastName ||= split.lastName;
    }
    name = makeDisplayName(firstName, lastName, name);
    if (!email || !firstName || !lastName || !password)
      return res.status(400).json({ error: "email, first name, last name and password are required" });
    if (typeof password !== "string" || password.length < 8)
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    if (!phone || !phoneVerificationToken)
      return res.status(400).json({ error: "Please verify your phone number before creating your account." });

    // Bug fix: emails weren't normalized, so "User@x.com" and "user@x.com"
    // could register as two different accounts (SQLite TEXT comparison is
    // case-sensitive by default), and a returning user typing a different
    // case than they signed up with would fail to log in.
    email = email.trim().toLowerCase();
    const normalizedPhone = normalizeToE164(phone);
    if (!normalizedPhone) return res.status(400).json({ error: "Please enter a valid phone number." });

    // Signup rate limiting + independent local lookups run in parallel BEFORE
    // Turnstile & bcrypt so flooded/disposable requests get rejected fast.
    const phoneTokenHash = hashToken(String(phoneVerificationToken));
    const [ipLimit, emailLimit, disposable, exists, phoneToken] = await Promise.all([
      recordRate("signup", `ip:${req.ip}`, { max: 5, windowMinutes: 30 }),
      recordRate("signup", `email:${email}`, { max: 5, windowMinutes: 30 }),
      isDisposableEmail(email),
      queryOne("SELECT id FROM users WHERE email = ?", [email]),
      queryOne(
        "SELECT id FROM signup_phone_tokens WHERE token_hash = ? AND phone = ? AND used_at IS NULL AND expires_at > datetime('now')",
        [phoneTokenHash, normalizedPhone]
      ),
    ]);
    if (!ipLimit.allowed || !emailLimit.allowed) {
      await logSecurityEvent("SIGNUP_BLOCKED", { ip: req.ip, metadata: { reason: "rate_limit", email } });
      return res.status(429).json({ error: "Too many signup attempts. Please try again later." });
    }

    if (disposable) {
      await logSecurityEvent("SIGNUP_BLOCKED", { ip: req.ip, metadata: { reason: "disposable_email", email } });
      return res.status(400).json({ error: "Please use a permanent email address." });
    }

    // Turnstile & risk check run concurrently after cheap local rate/disposable checks.
    const [turnstileResult, signupRisk] = await Promise.all([
      verifyTurnstileToken(turnstileToken, req.ip),
      assessSignupRisk({ ip: req.ip }),
    ]);
    if (!turnstileResult.success) {
      await logSecurityEvent("TURNSTILE_FAILED", { ip: req.ip, metadata: { route: "/register", reason: turnstileResult.reason } });
      return res.status(400).json({ error: "Verification failed — please try again.", code: "TURNSTILE_REQUIRED" });
    }

    await logSecurityEvent("RISK_ASSESSED", { ip: req.ip, metadata: { context: "signup", score: signupRisk.score, level: signupRisk.level, reasons: signupRisk.reasons, email } });
    if (signupRisk.level === "HIGH") {
      await logSecurityEvent("SIGNUP_BLOCKED", { ip: req.ip, metadata: { reason: "risk_high", email } });
      return res.status(403).json({ error: "We couldn't create your account right now. Please try again later or contact support." });
    }

    // Age check — must be 18+
    if (date_of_birth) {
      const dobMs = new Date(date_of_birth).getTime();
      if (!Number.isFinite(dobMs)) return res.status(400).json({ error: "Please enter a valid date of birth." });
      const age = (Date.now() - dobMs) / (1000 * 60 * 60 * 24 * 365.25);
      if (age < 18) return res.status(400).json({ error: "You must be 18 or older to register" });
    }

    if (exists) return res.status(409).json({ error: "Email already registered, Log in to continue" });

    if (!phoneToken) return res.status(400).json({ error: "Phone verification expired. Please verify your phone again." });
    const consumedPhoneToken = await execute(
      "UPDATE signup_phone_tokens SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL AND expires_at > datetime('now')",
      [phoneToken.id]
    );
    if (consumedPhoneToken.rowsAffected !== 1) {
      return res.status(400).json({ error: "Phone verification expired. Please verify your phone again." });
    }

    const hash = await bcrypt.hash(password, 12);
    const r = await execute(
    "INSERT INTO users (email, name, first_name, last_name, email_verified, password_hash, phone, phone_verified, date_of_birth, country, kyc_status, cash_balance, cash_balance_cents, role) VALUES (?, ?, ?, ?, 0, ?, ?, 1, ?, ?, 'unverified', 0, 0, ?)",
    [email, name, firstName, lastName, hash, normalizedPhone, date_of_birth || null, country || null, "user"]
    );
   const ownerEmail = (process.env.OWNER_EMAIL || "").trim().toLowerCase();
   if (ownerEmail && email === ownerEmail) {
   await execute("UPDATE users SET role=? WHERE id=?", ["owner", r.lastInsertRowid]);
    }

    // Every user gets their own referral code, and — if they signed up with
    // a friend's code — gets linked to that friend. Neither failure should
    // ever block account creation; the account itself already succeeded.
    try { await generateReferralCode(r.lastInsertRowid); } catch (e) { console.error("Referral code generation failed:", e.message); }
    try { await linkReferral(r.lastInsertRowid, referralCode); } catch (e) { console.error("Referral link failed:", e.message); }

    await logSecurityEvent("SIGNUP_SUCCESS", { userId: r.lastInsertRowid, ip: req.ip });

    const user = await queryOne("SELECT * FROM users WHERE id = ?", [r.lastInsertRowid]);
    const emailResult = await issueEmailVerification(user, req);
    if (emailResult.error) {
      console.error("Verification email send failed:", emailResult.error.message || emailResult.error);
      return res.status(202).json({
        message: "Account created, but we couldn't send the verification email. Use resend verification before signing in.",
        emailVerificationRequired: true,
        email,
      });
    }

    res.status(201).json({
      message: "Account created. Check your email to verify your account before signing in.",
      emailVerificationRequired: true,
      email,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Login ─────────────────────────────────────────────────────────────────────
// Progressive login protection thresholds — configurable via env rather
// than hardcoded, per the security architecture's own requirement.
const LOGIN_HARD_LIMIT          = parseInt(process.env.LOGIN_HARD_LIMIT || "10", 10);
const LOGIN_WINDOW_MINUTES      = parseInt(process.env.LOGIN_WINDOW_MINUTES || "15", 10);

router.post("/login", async (req, res) => {
  try {
    let { email, password, turnstileToken } = req.body;
    if (!email || !password)
      return res.status(400).json({ error: "email and password are required" });

    email = email.trim().toLowerCase(); // same normalization as register — see note above

    const { deviceId, isNewCookie } = getOrSetDeviceId(req, res);

    // Progressive protection ladder:
    //   normal attempt -> repeated failures -> Turnstile required -> cooldown
    // Checked against BOTH ip and email (an attacker credential-stuffing
    // rotates IPs; a targeted attacker on one account might not) — either
    // one tripping the threshold is enough to step up requirements.
    const [ipFails, emailFails] = await Promise.all([
      peekRate("login_fail", `ip:${req.ip}`,       { windowMinutes: LOGIN_WINDOW_MINUTES }),
      peekRate("login_fail", `email:${email}`,     { windowMinutes: LOGIN_WINDOW_MINUTES }),
    ]);
    const recentFails = Math.max(ipFails.count, emailFails.count);

    if (recentFails >= LOGIN_HARD_LIMIT) {
      await logSecurityEvent("LOGIN_BLOCKED", { ip: req.ip, metadata: { reason: "cooldown", email } });
      return res.status(429).json({ error: "Too many failed attempts. Please try again in a few minutes." });
    }

    // Look up the user BEFORE assessing risk, so device trust (per-user)
    // factors into the score — but the response never reveals whether this
    // changed anything, so it can't be used to probe whether an email
    // exists. Risk computes the same way (userId: null) either way.
    const user = await queryOne("SELECT * FROM users WHERE email = ?", [email]);
    const deviceTrusted = user ? await isDeviceTrusted(user.id, deviceId) : false;

    const risk = await assessLoginRisk({
      userId: user?.id ?? null,
      ip: req.ip,
      deviceTrusted,
      recentFailedLogins: recentFails,
      accountCreatedAt: user?.created_at,
    });
    await logSecurityEvent("RISK_ASSESSED", { userId: user?.id ?? null, ip: req.ip, metadata: { context: "login", score: risk.score, level: risk.level, reasons: risk.reasons } });

    if (risk.actions.includes("REQUIRE_TURNSTILE")) {
      const turnstileResult = await verifyTurnstileToken(turnstileToken, req.ip);
      if (!turnstileResult.success) {
        await logSecurityEvent("TURNSTILE_FAILED", { ip: req.ip, metadata: { route: "/login", reason: turnstileResult.reason, riskLevel: risk.level } });
        return res.status(428).json({ error: "Additional verification required.", code: "TURNSTILE_REQUIRED" });
      }
    }

    if (!user || !user.password_hash) {
      await recordRate("login_fail", `ip:${req.ip}`,   { max: LOGIN_HARD_LIMIT, windowMinutes: LOGIN_WINDOW_MINUTES });
      await recordRate("login_fail", `email:${email}`, { max: LOGIN_HARD_LIMIT, windowMinutes: LOGIN_WINDOW_MINUTES });
      await logSecurityEvent("LOGIN_FAILED", { ip: req.ip, metadata: { email } });
      return res.status(401).json({ error: "Invalid credentials" }); // never reveal whether the email exists
    }

    if (user.account_status === "banned") return res.status(403).json({ error: user.ban_reason || TERMINATED_MESSAGE, code: "ACCOUNT_TERMINATED" });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      await recordRate("login_fail", `ip:${req.ip}`,   { max: LOGIN_HARD_LIMIT, windowMinutes: LOGIN_WINDOW_MINUTES });
      await recordRate("login_fail", `email:${email}`, { max: LOGIN_HARD_LIMIT, windowMinutes: LOGIN_WINDOW_MINUTES });
      await logSecurityEvent("LOGIN_FAILED", { userId: user.id, ip: req.ip, metadata: { email } });
      return res.status(401).json({ error: "Invalid credentials" });
    }
    if (!user.email_verified) {
      await logSecurityEvent("LOGIN_BLOCKED", { userId: user.id, ip: req.ip, metadata: { reason: "email_unverified" } });
      return res.status(403).json({ error: "Please verify your email before signing in.", code: "EMAIL_VERIFICATION_REQUIRED", email });
    }

    if (!deviceTrusted) await logSecurityEvent("NEW_DEVICE_LOGIN", { userId: user.id, ip: req.ip, metadata: { device: parseDevice(req.headers["user-agent"]) } });
    await logSecurityEvent("LOGIN_SUCCESS", { userId: user.id, ip: req.ip });

    // 2FA gate — password was correct, but don't issue real session tokens
    // yet. A short-lived (5 min) pending token carries just enough to prove
    // "this request already passed the password check" through to
    // POST /api/auth/2fa/verify, without creating a session or refresh
    // token until the TOTP code is confirmed too.
    //
    // Device trust is deferred to the 2FA step for these accounts — a
    // password alone isn't a full authentication when 2FA is enabled, so
    // this device shouldn't be marked trusted until the TOTP code clears too.
    if (user.totp_enabled) {
      const tempToken = jwt.sign({ sub: user.id, type: "2fa_pending", deviceTrusted, deviceId }, JWT_SECRET, { expiresIn: "5m" });
      return res.json({ requires2FA: true, tempToken });
    }

    // HIGH risk with no TOTP 2FA available — step up with a phone OTP
    // instead, if the account has a verified phone to send one to. If it
    // doesn't, there's no second factor to fall back on; Turnstile above
    // already applies, and the event is logged for audit, but the account
    // isn't hard-blocked with no way through (avoids locking out a
    // legitimate user who's simply never added a phone).
    if (risk.level === "HIGH" && user.phone_verified && user.phone) {
      const otpLimit = await recordRate("login_risk_otp_send", `user:${user.id}`, { max: 5, windowMinutes: 30 });
      if (!otpLimit.allowed) return res.status(429).json({ error: "Too many verification requests. Please try again later." });
      const sendResult = await sendVerificationCode(user.phone);
      if (sendResult.success) {
        await logSecurityEvent("HIGH_RISK_LOGIN_OTP_SENT", { userId: user.id, ip: req.ip, metadata: { score: risk.score, reasons: risk.reasons } });
        const tempToken = jwt.sign({ sub: user.id, type: "risk_otp_pending", deviceId, deviceTrusted }, JWT_SECRET, { expiresIn: "5m" });
        return res.json({ requiresOTP: true, tempToken });
      }
      // If Twilio itself is unreachable, fail through to Turnstile-only
      // protection rather than blocking a legitimate login entirely on an
      // external service outage — Turnstile has already been enforced above.
      console.error("High-risk login OTP send failed; proceeding on Turnstile alone:", user.id);
    }

    await trustDevice(user.id, deviceId, parseDevice(req.headers["user-agent"]));
    const sessionId    = await createSession(user.id, req, deviceId, { hasStableDeviceId: !isNewCookie });
    const accessToken  = signAccessToken(user.id, sessionId);
    const refreshToken = await signRefreshToken(user.id, sessionId);
    maybeSendNewDeviceEmail(user, req, deviceTrusted);
    res.json({ accessToken, refreshToken, user: await safeUser(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Refresh token ─────────────────────────────────────────────────────────────
router.post("/refresh", async (req, res) => {
  const { refreshToken } = req.body || {};
  if (!refreshToken) return res.status(400).json({ error: "Refresh token required" });
  try {
    const payload = jwt.verify(refreshToken, JWT_SECRET);
    if (payload.type !== undefined && payload.type !== "refresh") {
      return res.status(401).json({ error: "Invalid refresh token" });
    }
    const stored = await queryOne(
      "SELECT id, user_id, session_id, expires_at FROM refresh_tokens WHERE token = ?",
      [refreshToken]
    );
    if (!stored) return res.status(401).json({ error: "Token revoked" });
    if (Number(stored.user_id) !== Number(payload.sub)) {
      await execute("DELETE FROM refresh_tokens WHERE token = ?", [refreshToken]);
      return res.status(401).json({ error: "Invalid refresh token" });
    }
    const notExpired = await queryOne(
      "SELECT id FROM refresh_tokens WHERE id = ? AND expires_at > datetime('now')",
      [stored.id]
    );
    if (!notExpired) {
      await execute("DELETE FROM refresh_tokens WHERE id = ?", [stored.id]);
      return res.status(401).json({ error: "Refresh token expired" });
    }
    const user = await queryOne("SELECT id, account_status, ban_reason FROM users WHERE id = ?", [stored.user_id]);
    if (!user || user.account_status === "banned") {
      await execute("DELETE FROM refresh_tokens WHERE user_id = ?", [stored.user_id]);
      return res.status(user ? 403 : 401).json({ error: user?.ban_reason || "Invalid refresh token" });
    }
    if (stored.session_id != null) {
      const activeSession = await queryOne(
        "SELECT id FROM sessions WHERE id = ? AND user_id = ? AND logout_at IS NULL",
        [stored.session_id, stored.user_id]
      );
      if (!activeSession) {
        await execute("DELETE FROM refresh_tokens WHERE session_id = ? AND user_id = ?", [stored.session_id, stored.user_id]);
        return res.status(401).json({ error: "Session has ended" });
      }
    }
    const accessToken = signAccessToken(stored.user_id, stored.session_id ?? null);
    res.json({ accessToken });
  } catch {
    res.status(401).json({ error: "Invalid refresh token" });
  }
});

// ── Logout ────────────────────────────────────────────────────────────────────
router.post("/logout", async (req, res) => {
  try {
    const { refreshToken } = req.body || {};
    let bearerSub = null;
    let bearerSid = null;
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      try {
        const decoded = jwt.verify(authHeader.slice(7), JWT_SECRET);
        if (decoded?.type === undefined || decoded?.type === "access") {
          bearerSub = decoded.sub ?? null;
          bearerSid = decoded.sid ?? null;
        }
      } catch {
        // Ignore invalid/expired bearer token on logout; refreshToken path still runs.
      }
    }

    if (refreshToken || (bearerSub != null && bearerSid != null)) {
      await withTransaction(async tx => {
        const endSessionAndDevice = async (uid, sid) => {
          const target = await tx.queryOne(
            "SELECT id, device_id FROM sessions WHERE id = ? AND user_id = ?",
            [sid, uid]
          );
          if (target?.device_id) {
            const matching = await tx.queryAll(
              "SELECT id FROM sessions WHERE user_id = ? AND logout_at IS NULL AND (id = ? OR device_id = ?)",
              [uid, sid, target.device_id]
            );
            const ids = Array.from(new Set([Number(sid), ...matching.map(m => Number(m.id))]));
            const placeholders = ids.map(() => "?").join(",");
            await tx.execute(
              `UPDATE sessions SET logout_at = datetime('now') WHERE user_id = ? AND logout_at IS NULL AND id IN (${placeholders})`,
              [uid, ...ids]
            );
            await tx.execute(
              `DELETE FROM refresh_tokens WHERE user_id = ? AND session_id IN (${placeholders})`,
              [uid, ...ids]
            );
            return;
          }
          await tx.execute(
            "UPDATE sessions SET logout_at = datetime('now') WHERE id = ? AND user_id = ? AND logout_at IS NULL",
            [sid, uid]
          );
          await tx.execute(
            "DELETE FROM refresh_tokens WHERE session_id = ? AND user_id = ?",
            [sid, uid]
          );
        };

        if (refreshToken) {
          const stored = await tx.queryOne(
            "SELECT session_id, user_id FROM refresh_tokens WHERE token = ?",
            [refreshToken]
          );
          if (stored?.session_id != null) {
            await endSessionAndDevice(stored.user_id, stored.session_id);
          }
          await tx.execute("DELETE FROM refresh_tokens WHERE token = ?", [refreshToken]);
        }
        if (bearerSub != null && bearerSid != null) {
          await endSessionAndDevice(bearerSub, bearerSid);
        }
      });
    }
    res.json({ message: "Logged out" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Google OAuth ───────────────────────────────────────────────────────────────
router.get("/google",
  passport.authenticate("google", { scope: ["profile", "email"] })
);
router.get("/google/callback",
  passport.authenticate("google", { failureRedirect: `${(process.env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, "")}/signin?error=oauth_failed` }),
  async (req, res) => {
    const clientURL = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, "");
    try {
      if (req.user.account_status === "banned") {
        return res.redirect(`${clientURL}/signin?error=account_terminated`);
      }
      const { deviceId, isNewCookie } = getOrSetDeviceId(req, res);
      await trustDevice(req.user.id, deviceId, parseDevice(req.headers["user-agent"]));
      const sessionId     = await createSession(req.user.id, req, deviceId, { hasStableDeviceId: !isNewCookie });
      const accessToken   = signAccessToken(req.user.id, sessionId);
      const refreshToken  = await signRefreshToken(req.user.id, sessionId);
      res.redirect(`${clientURL}/auth/callback?access=${encodeURIComponent(accessToken)}&refresh=${encodeURIComponent(refreshToken)}`);
    } catch (err) {
      console.error("Google OAuth callback failed:", err.message);
      res.redirect(`${clientURL}/signin?error=oauth_failed`);
    }
  }
);

// ── Telegram Login ───────────────────────────────────────────────────────────
const TELEGRAM_ALLOWED_AUTH_KEYS = new Set(["id", "first_name", "last_name", "username", "photo_url", "auth_date"]);

function verifyTelegramAuthPayload(payload = {}, botToken = process.env.TELEGRAM_BOT_TOKEN) {
  if (!botToken) return { ok: false, reason: "telegram_not_configured" };
  const hash = String(payload?.hash || "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(hash)) return { ok: false, reason: "invalid_hash" };

  const authDate = Number(payload.auth_date);
  if (!Number.isFinite(authDate) || Math.abs(Math.floor(Date.now() / 1000) - authDate) > 300) {
    return { ok: false, reason: "expired_auth_date" };
  }

  const tgId = String(payload.id || "").trim();
  if (!/^\d{3,24}$/.test(tgId)) return { ok: false, reason: "invalid_id" };

  const dataCheckString = Object.keys(payload)
    .filter((k) => TELEGRAM_ALLOWED_AUTH_KEYS.has(k) && payload[k] !== undefined && payload[k] !== null && payload[k] !== "")
    .sort()
    .map((k) => `${k}=${payload[k]}`)
    .join("\n");

  const secretKey = crypto.createHash("sha256").update(botToken).digest();
  const computed = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  const valid = crypto.timingSafeEqual(Buffer.from(computed, "hex"), Buffer.from(hash, "hex"));
  if (!valid) return { ok: false, reason: "signature_mismatch" };

  return {
    ok: true,
    telegramId: tgId,
    firstName: cleanNamePart(payload.first_name || "Telegram"),
    lastName: cleanNamePart(payload.last_name || ""),
    username: cleanNamePart(payload.username || ""),
    photoUrl: typeof payload.photo_url === "string" && payload.photo_url.startsWith("https://")
      ? payload.photo_url.slice(0, 500)
      : null,
  };
}

router.get("/telegram/config", (req, res) => {
  const botUsername = String(process.env.TELEGRAM_BOT_USERNAME || "").trim().replace(/^@/, "");
  const enabled = Boolean(process.env.TELEGRAM_BOT_TOKEN && botUsername);
  res.json({ enabled, botUsername });
});

router.post("/telegram", async (req, res) => {
  try {
    const ipLimit = await recordRate("telegram_login", `ip:${req.ip}`, { max: 15, windowMinutes: 15 });
    if (!ipLimit.allowed) {
      return res.status(429).json({ error: "Too many Telegram sign-in attempts. Please wait a few minutes." });
    }

    const verified = verifyTelegramAuthPayload(req.body);
    if (!verified.ok) {
      if (verified.reason === "telegram_not_configured") {
        return res.status(503).json({ error: "Telegram login is not configured on the server yet. Set TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_USERNAME." });
      }
      await logSecurityEvent("TELEGRAM_AUTH_FAILED", { ip: req.ip, metadata: { reason: verified.reason } });
      return res.status(401).json({ error: "Telegram verification failed or expired. Please try again." });
    }

    const { deviceId, isNewCookie } = getOrSetDeviceId(req, res);
    let user = await queryOne("SELECT * FROM users WHERE telegram_id = ?", [verified.telegramId]);
    let isNew = false;

    if (!user) {
      isNew = true;
      const fallbackEmail = `tg_${verified.telegramId}@telegram.wave.local`;
      const fullName = makeDisplayName(verified.firstName, verified.lastName, verified.username ? `@${verified.username}` : `Trader ${verified.telegramId.slice(-4)}`);
      const inserted = await execute(
        `INSERT INTO users
           (telegram_id, telegram_username, email, name, first_name, last_name, avatar_url, email_verified, email_verified_at, phone_verified, kyc_status, cash_balance, cash_balance_cents, role)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, datetime('now'), 0, 'unverified', 0, 0, 'user')`,
        [
          verified.telegramId,
          verified.username || null,
          fallbackEmail,
          fullName,
          verified.firstName || null,
          verified.lastName || null,
          verified.photoUrl,
        ]
      );
      try { await generateReferralCode(inserted.lastInsertRowid); } catch (e) { console.error("Referral code generation failed:", e.message); }
      const refCode = typeof req.body?.referralCode === "string" ? req.body.referralCode.trim() : "";
      if (refCode) {
        try { await linkReferral(inserted.lastInsertRowid, refCode); } catch (e) { console.error("Referral link failed:", e.message); }
      }
      user = await queryOne("SELECT * FROM users WHERE id = ?", [inserted.lastInsertRowid]);
      await logSecurityEvent("TELEGRAM_SIGNUP_INITIATED", { userId: user.id, ip: req.ip, metadata: { telegramId: verified.telegramId } });
    } else {
      if (user.account_status === "banned") {
        return res.status(403).json({ error: user.ban_reason || TERMINATED_MESSAGE, code: "ACCOUNT_TERMINATED" });
      }
      await execute(
        "UPDATE users SET telegram_username = COALESCE(?, telegram_username), avatar_url = COALESCE(avatar_url, ?), updated_at = datetime('now') WHERE id = ?",
        [verified.username || null, verified.photoUrl, user.id]
      );
      user = await queryOne("SELECT * FROM users WHERE id = ?", [user.id]);
    }

    // Even when signing in/up via Telegram, Wave enforces a verified phone number.
    if (!user.phone_verified || !user.phone) {
      const telegramToken = jwt.sign(
        { sub: user.id, type: "telegram_phone_pending", deviceId },
        JWT_SECRET,
        { expiresIn: "15m" }
      );
      return res.status(202).json({
        requiresPhoneVerification: true,
        isNewAccount: isNew,
        telegramToken,
        userPreview: {
          name: user.name,
          telegramUsername: user.telegram_username,
          hasCustomEmail: !String(user.email || "").endsWith("@telegram.wave.local"),
          email: String(user.email || "").endsWith("@telegram.wave.local") ? "" : user.email,
        },
      });
    }

    if (user.totp_enabled) {
      const tempToken = jwt.sign({ sub: user.id, type: "2fa_pending", deviceTrusted: true, deviceId }, JWT_SECRET, { expiresIn: "5m" });
      return res.json({ requires2FA: true, tempToken });
    }

    await trustDevice(user.id, deviceId, parseDevice(req.headers["user-agent"]));
    const sessionId = await createSession(user.id, req, deviceId, { hasStableDeviceId: !isNewCookie });
    const accessToken = signAccessToken(user.id, sessionId);
    const refreshToken = await signRefreshToken(user.id, sessionId);
    await logSecurityEvent("TELEGRAM_LOGIN_SUCCESS", { userId: user.id, ip: req.ip });
    res.json({ accessToken, refreshToken, user: await safeUser(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/telegram/complete-phone", async (req, res) => {
  try {
    const { telegramToken, phone, code, phoneVerificationToken, email, country, date_of_birth } = req.body || {};
    if (!telegramToken || !phone) {
      return res.status(400).json({ error: "telegramToken and phone are required." });
    }

    let payload;
    try {
      payload = jwt.verify(telegramToken, JWT_SECRET);
    } catch {
      return res.status(401).json({ error: "Telegram verification session expired — please sign in with Telegram again." });
    }
    if (payload.type !== "telegram_phone_pending") {
      return res.status(401).json({ error: "Invalid Telegram verification token." });
    }

    const user = await queryOne("SELECT * FROM users WHERE id = ?", [payload.sub]);
    if (!user) return res.status(404).json({ error: "User not found." });
    if (user.account_status === "banned") {
      return res.status(403).json({ error: user.ban_reason || TERMINATED_MESSAGE, code: "ACCOUNT_TERMINATED" });
    }

    const normalizedPhone = normalizeToE164(phone);
    if (!normalizedPhone) return res.status(400).json({ error: "Please enter a valid phone number." });

    const verifyLimit = await recordRate("telegram_phone_verify", `user:${user.id}`, { max: 6, windowMinutes: 15 });
    if (!verifyLimit.allowed) {
      return res.status(429).json({ error: "Too many verification attempts. Please request a new code." });
    }

    if (phoneVerificationToken) {
      const tokenRow = await queryOne(
        "SELECT id FROM signup_phone_tokens WHERE token_hash = ? AND phone = ? AND used_at IS NULL AND expires_at > datetime('now')",
        [hashToken(String(phoneVerificationToken)), normalizedPhone]
      );
      if (!tokenRow) return res.status(401).json({ error: "Phone verification expired. Please verify your phone again." });
      const consumed = await execute(
        "UPDATE signup_phone_tokens SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL AND expires_at > datetime('now')",
        [tokenRow.id]
      );
      if (consumed.rowsAffected !== 1) return res.status(401).json({ error: "Phone verification expired. Please verify your phone again." });
    } else {
      if (!code) return res.status(400).json({ error: "Enter your phone verification code." });
      const check = await checkVerificationCode(normalizedPhone, code);
      if (!check.approved) {
        await logSecurityEvent("TELEGRAM_PHONE_VERIFICATION_FAILED", { userId: user.id, ip: req.ip });
        return res.status(401).json({ error: "Invalid or expired verification code." });
      }
    }

    const cleanEmail = typeof email === "string" && email.trim() ? email.trim().toLowerCase() : null;
    if (cleanEmail) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ error: "Please enter a valid email address." });
      }
      if (await isDisposableEmail(cleanEmail)) {
        return res.status(400).json({ error: "Please use a permanent email address." });
      }
      const existingEmail = await queryOne("SELECT id FROM users WHERE email = ? AND id <> ?", [cleanEmail, user.id]);
      if (existingEmail) {
        return res.status(409).json({ error: "That email is already registered to another account." });
      }
    }

    if (date_of_birth) {
      const dobMs = new Date(date_of_birth).getTime();
      if (!Number.isFinite(dobMs)) return res.status(400).json({ error: "Please enter a valid date of birth." });
      const age = (Date.now() - dobMs) / (1000 * 60 * 60 * 24 * 365.25);
      if (age < 18) return res.status(400).json({ error: "You must be 18 or older to register." });
    }

    const emailChanged = Boolean(cleanEmail && cleanEmail !== String(user.email || "").toLowerCase());
    await execute(
      `UPDATE users
       SET phone = ?,
           phone_verified = 1,
           email = COALESCE(?, email),
           email_verified = CASE WHEN ? = 1 THEN 0 ELSE email_verified END,
           email_verified_at = CASE WHEN ? = 1 THEN NULL ELSE email_verified_at END,
           country = COALESCE(?, country),
           date_of_birth = COALESCE(?, date_of_birth),
           updated_at = datetime('now')
       WHERE id = ?`,
      [normalizedPhone, cleanEmail, emailChanged ? 1 : 0, emailChanged ? 1 : 0, country || null, date_of_birth || null, user.id]
    );

    const updated = await queryOne("SELECT * FROM users WHERE id = ?", [user.id]);
    if (emailChanged) {
      try {
        const emailResult = await issueEmailVerification(updated, req);
        if (emailResult?.error) console.error("Telegram email verification send failed:", emailResult.error.message || emailResult.error);
      } catch (e) {
        console.error("Telegram email verification failed:", e.message);
      }
    }
    const deviceId = payload.deviceId || getOrSetDeviceId(req, res).deviceId;
    await trustDevice(updated.id, deviceId, parseDevice(req.headers["user-agent"]));
    const sessionId = await createSession(updated.id, req, deviceId);
    const accessToken = signAccessToken(updated.id, sessionId);
    const refreshToken = await signRefreshToken(updated.id, sessionId);

    await logSecurityEvent("TELEGRAM_PHONE_VERIFIED", { userId: updated.id, ip: req.ip });
    res.json({ accessToken, refreshToken, user: await safeUser(updated) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Me ────────────────────────────────────────────────────────────────────────
router.get("/me", authenticate, async (req, res) => {
  try {
    res.json({ user: await safeUser(req.user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Sessions (login/device history) ─────────────────────────────────────────
router.get("/sessions", authenticate, async (req, res) => {
  try {
    const currentSid =
      req.sessionId !== null && req.sessionId !== undefined && Number.isInteger(Number(req.sessionId))
        ? Number(req.sessionId)
        : null;
    const [rows, trustedRows] = await Promise.all([
      queryAll(
        `SELECT s.id, s.device, s.ip, s.login_at, s.device_id
         FROM sessions s
         WHERE s.user_id = ?
           AND s.logout_at IS NULL
           AND (
             s.id = ?
             OR NOT EXISTS (
               SELECT 1 FROM refresh_tokens rt
               WHERE rt.session_id = s.id AND rt.user_id = s.user_id
             )
             OR EXISTS (
               SELECT 1 FROM refresh_tokens rt
               WHERE rt.session_id = s.id AND rt.user_id = s.user_id AND rt.expires_at > datetime('now')
             )
           )
         ORDER BY CASE WHEN s.id = ? THEN 0 ELSE 1 END, s.login_at DESC, s.id DESC
         LIMIT 100`,
        [req.user.id, currentSid, currentSid]
      ),
      queryAll(
        "SELECT device_id, expires_at FROM trusted_devices WHERE user_id = ? AND expires_at > datetime('now')",
        [req.user.id]
      ),
    ]);
    const trustedSet = new Set(trustedRows.map(t => String(t.device_id)));
    const deduped = new Map();
    for (const s of rows) {
      const key = sessionDeviceKey(s);
      const existing = deduped.get(key);
      if (existing) {
        existing.sessionCount += 1;
        continue;
      }
      deduped.set(key, {
        id:           s.id,
        device:       formatStoredDevice(s.device),
        ip:           s.ip || null,
        login_at:     s.login_at,
        loginAt:      s.login_at,
        current:      currentSid !== null && currentSid === Number(s.id),
        trusted:      Boolean(s.device_id && trustedSet.has(String(s.device_id))),
        sessionCount: 1,
      });
    }
    const sessions = Array.from(deduped.values())
      .slice(0, 20)
      .map(({ sessionCount, ...rest }) => (sessionCount > 1 ? { ...rest, sessionCount } : rest));
    res.json({ sessions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Revoke trust for a device WITHOUT necessarily ending the live session on
// it — the next login from that device will need to earn trust again
// (Turnstile step-up), even if the current session stays active until it
// naturally expires or the user signs it out separately.
router.delete("/trusted-devices/:sessionId", authenticate, async (req, res) => {
  try {
    const session = await queryOne(
      "SELECT device_id FROM sessions WHERE id = ? AND user_id = ?",
      [req.params.sessionId, req.user.id]
    );
    if (!session?.device_id) return res.status(404).json({ error: "Device not found" });

    await execute("DELETE FROM trusted_devices WHERE user_id = ? AND device_id = ?", [req.user.id, session.device_id]);
    await logSecurityEvent("DEVICE_TRUST_REVOKED", { userId: req.user.id, ip: req.ip });
    res.json({ message: "Device trust revoked. It'll need to verify again next time." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function endUserSession(req, res) {
  try {
    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId < 1)
      return res.status(400).json({ error: "Invalid session id" });

    const outcome = await withTransaction(async tx => {
      const target = await tx.queryOne(
        "SELECT id, device, ip, device_id, logout_at FROM sessions WHERE id = ? AND user_id = ?",
        [sessionId, req.user.id]
      );
      if (!target) return { ended: false };
      if (target.logout_at != null) {
        await tx.execute("DELETE FROM refresh_tokens WHERE session_id = ? AND user_id = ?", [sessionId, req.user.id]);
        return { ended: false };
      }

      const activeRows = await tx.queryAll(
        "SELECT id, device, ip, device_id FROM sessions WHERE user_id = ? AND logout_at IS NULL",
        [req.user.id]
      );
      const targetDevice = formatStoredDevice(target.device);
      const targetIp = target.ip || "";
      const idsToEnd = activeRows
        .filter(row => {
          if (Number(row.id) === sessionId) return true;
          if (target.device_id) return row.device_id === target.device_id;
          return !row.device_id
            && formatStoredDevice(row.device) === targetDevice
            && (row.ip || "") === targetIp;
        })
        .map(row => row.id);

      if (!idsToEnd.length) return { ended: false };
      const placeholders = idsToEnd.map(() => "?").join(",");
      const result = await tx.execute(
        `UPDATE sessions SET logout_at = datetime('now') WHERE user_id = ? AND logout_at IS NULL AND id IN (${placeholders})`,
        [req.user.id, ...idsToEnd]
      );
      await tx.execute(
        `DELETE FROM refresh_tokens WHERE user_id = ? AND session_id IN (${placeholders})`,
        [req.user.id, ...idsToEnd]
      );
      return { ended: result.rowsAffected > 0 };
    });
    if (!outcome.ended) return res.status(404).json({ error: "Active device not found" });
    res.json({ message: "Device signed out" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

router.delete("/sessions/:id", authenticate, endUserSession);
router.post("/sessions/:id/logout", authenticate, endUserSession);

// ── Update profile ─────────────────────────────────────────────────────────────
router.patch("/profile", authenticate, async (req, res) => {
  try {
    const { name } = req.body;
    const userId = req.user.id;
    const sets = [], vals = [];

    if (name) {
      const displayName = String(name).trim().replace(/\s+/g, " ");
      const split = splitDisplayName(displayName);
      sets.push("name = ?", "first_name = ?", "last_name = ?");
      vals.push(displayName, split.firstName || null, split.lastName || null);
    }
    if (sets.length === 0) return res.status(400).json({ error: "Nothing to update" });

    sets.push("updated_at = datetime('now')");
    vals.push(userId);
    await execute(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`, vals);
    const updated = await queryOne("SELECT * FROM users WHERE id = ?", [userId]);
    res.json({ user: await safeUser(updated) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Change password ────────────────────────────────────────────────────────────
router.patch("/password", authenticate, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword)
      return res.status(400).json({ error: "Both passwords required" });
    if (newPassword.length < 8)
      return res.status(400).json({ error: "New password must be at least 8 characters" });

    const user = await queryOne("SELECT * FROM users WHERE id = ?", [req.user.id]);
    if (!user.password_hash)
      return res.status(400).json({ error: "Account uses external sign-in — no password set" });

    const valid = await bcrypt.compare(currentPassword, user.password_hash);
    if (!valid) return res.status(401).json({ error: "Current password is incorrect" });

    const hash = await bcrypt.hash(newPassword, 12);
    await execute(
      "UPDATE users SET password_hash = ?, last_sensitive_change_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
      [hash, req.user.id]
    );
    if (req.sessionId != null) {
      await execute("DELETE FROM refresh_tokens WHERE user_id = ? AND (session_id IS NULL OR session_id <> ?)", [req.user.id, req.sessionId]);
      await execute("UPDATE sessions SET logout_at = datetime('now') WHERE user_id = ? AND id <> ? AND logout_at IS NULL", [req.user.id, req.sessionId]);
    } else {
      await execute("DELETE FROM refresh_tokens WHERE user_id = ?", [req.user.id]);
      await execute("UPDATE sessions SET logout_at = datetime('now') WHERE user_id = ? AND logout_at IS NULL", [req.user.id]);
    }
    await logSecurityEvent("PASSWORD_CHANGED", { userId: req.user.id, ip: req.ip });
    res.json({ message: "Password updated successfully" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Two-factor authentication (TOTP) ─────────────────────────────────────────
// Setup is two-step on purpose: /setup generates a secret but doesn't touch
// totp_enabled or the real totp_secret yet, so an abandoned setup (user
// closes the QR modal without entering a code) can never leave the account
// half-configured or accidentally locked. Only /enable, after a valid code
// proves the user actually scanned it, promotes the pending secret to real.

function generateBackupCodes(count = 8) {
  // XXXX-XXXX, easy to read back off a screen or write down.
  return Array.from({ length: count }, () => {
    const raw = crypto.randomBytes(5).toString("hex").toUpperCase().slice(0, 8);
    return `${raw.slice(0, 4)}-${raw.slice(4)}`;
  });
}

router.post("/2fa/setup", authenticate, async (req, res) => {
  try {
    if (req.user.totp_enabled) return res.status(400).json({ error: "2FA is already enabled" });
    // Two-factor on Wave means THREE factors at login — authenticator +
    // SMS + email — so a verified phone has to exist before setup even
    // starts, not discovered as a gap the first time someone tries to log
    // back in.
    if (!req.user.phone_verified || !req.user.phone) {
      return res.status(403).json({ error: "Please verify a phone number in Settings before enabling 2FA.", code: "PHONE_VERIFICATION_REQUIRED" });
    }

    const secret = authenticator.generateSecret();
    await execute("UPDATE users SET totp_secret_pending = ?, updated_at = datetime('now') WHERE id = ?", [secret, req.user.id]);

    const otpauth = authenticator.keyuri(req.user.email, "Wave", secret);
    const qrCodeDataUrl = await QRCode.toDataURL(otpauth);

    res.json({ secret, qrCodeDataUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/2fa/enable", authenticate, async (req, res) => {
  try {
    const { code } = req.body;
    const user = await queryOne("SELECT * FROM users WHERE id = ?", [req.user.id]);
    if (!user.totp_secret_pending) return res.status(400).json({ error: "Start setup first" });
    if (!code || !authenticator.check(String(code).trim(), user.totp_secret_pending))
      return res.status(400).json({ error: "Invalid code — check your authenticator app and try again" });

    const backupCodes = generateBackupCodes();
    const hashedCodes = await Promise.all(backupCodes.map(c => bcrypt.hash(c, 10)));

    await execute(
      "UPDATE users SET totp_secret = ?, totp_secret_pending = NULL, totp_enabled = 1, totp_backup_codes = ?, updated_at = datetime('now') WHERE id = ?",
      [user.totp_secret_pending, JSON.stringify(hashedCodes), req.user.id]
    );

    // Backup codes are shown once, in plaintext, right now — only the
    // bcrypt hashes are ever stored, same as the account password.
    res.json({ message: "Two-factor authentication enabled", backupCodes });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/2fa/disable", authenticate, async (req, res) => {
  try {
    const { password, code } = req.body;
    const user = await queryOne("SELECT * FROM users WHERE id = ?", [req.user.id]);
    if (!user.totp_enabled) return res.status(400).json({ error: "2FA is not enabled" });
    if (!user.password_hash) return res.status(400).json({ error: "Account uses external sign-in — no password set" });

    const validPassword = password && await bcrypt.compare(password, user.password_hash);
    if (!validPassword) return res.status(401).json({ error: "Incorrect password" });

    const validCode = code && authenticator.check(String(code).trim(), user.totp_secret);
    if (!validCode) return res.status(401).json({ error: "Invalid authenticator code" });

    await execute(
      "UPDATE users SET totp_secret = NULL, totp_secret_pending = NULL, totp_enabled = 0, totp_backup_codes = NULL, last_sensitive_change_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
      [req.user.id]
    );
    if (req.sessionId != null) {
      await execute("DELETE FROM refresh_tokens WHERE user_id = ? AND (session_id IS NULL OR session_id <> ?)", [req.user.id, req.sessionId]);
      await execute("UPDATE sessions SET logout_at = datetime('now') WHERE user_id = ? AND id <> ? AND logout_at IS NULL", [req.user.id, req.sessionId]);
    } else {
      await execute("DELETE FROM refresh_tokens WHERE user_id = ?", [req.user.id]);
      await execute("UPDATE sessions SET logout_at = datetime('now') WHERE user_id = ? AND logout_at IS NULL", [req.user.id]);
    }
    await logSecurityEvent("TWOFA_DISABLED", { userId: req.user.id, ip: req.ip });
    res.json({ message: "Two-factor authentication disabled" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Second stage of a TOTP-enabled login: password + TOTP both checked out,
// but the account isn't fully authenticated yet — SMS and email codes go
// out now, and login only finishes once BOTH check out via /mfa/verify.
//
// Accounts that enabled 2FA before the phone-verification requirement
// existed on /2fa/setup are handled gracefully here rather than being
// locked out: if there's no verified phone on file, this falls back to
// email-only and flags phoneRecommended so the frontend can nudge them to
// add one — new 2FA signups always have a phone by the time they reach
// this function, so they always get the full three factors.
async function beginSecondFactorStage(user, req, res, { deviceTrusted, deviceId, usedBackupCode }) {
  const hasPhone = Boolean(user.phone_verified && user.phone);

  const emailCode = String(crypto.randomInt(100000, 1000000));
  const emailCodeHash = hashToken(emailCode);
  try {
    const emailRes = await sendLoginEmailCode({ to: user.email, name: user.name, code: emailCode });
    if (emailRes?.error) {
      console.error("Login email code send failed:", emailRes.error.message || emailRes.error);
      return res.status(503).json({ error: "Couldn't send email verification code. Please try again." });
    }
  } catch (err) {
    console.error("Login email code send failed:", err.message);
    return res.status(503).json({ error: "Couldn't send email verification code. Please try again." });
  }

  let smsSent = false;
  if (hasPhone) {
    const otpLimit = await recordRate("login_mfa_otp_send", `user:${user.id}`, { max: 5, windowMinutes: 30 });
    if (!otpLimit.allowed) return res.status(429).json({ error: "Too many verification requests. Please try again later." });
    const sendResult = await sendVerificationCode(user.phone);
    smsSent = sendResult.success;
    if (!smsSent) console.error("Login SMS code send failed; proceeding on email-only for this login:", user.id);
  }

  const factors = smsSent ? ["sms", "email"] : ["email"];
  const challengeId = crypto.randomUUID();
  await execute(
    "INSERT INTO mfa_challenges (id, user_id, email_otp_hash, factors, expires_at) VALUES (?, ?, ?, ?, datetime('now', '+10 minutes'))",
    [challengeId, user.id, emailCodeHash, JSON.stringify(factors)]
  );
  // Only store an opaque server-side challenge ID inside the JWT — never the OTP hash itself.
  const tempToken = jwt.sign(
    { sub: user.id, type: "mfa_pending", jti: challengeId, factors, deviceTrusted, deviceId, usedBackupCode: Boolean(usedBackupCode) },
    JWT_SECRET,
    { expiresIn: "10m" }
  );

  await logSecurityEvent("MFA_SECOND_FACTOR_SENT", { userId: user.id, ip: req.ip, metadata: { factors } });

  return res.json({
    requiresSecondFactors: true,
    tempToken,
    factors,
    phoneRecommended: !hasPhone,
  });
}

// Step 2 of login when totp_enabled — takes the tempToken from /login and a
// 6-digit code (or a one-time backup code). Passing this does NOT finish
// login by itself anymore: it clears the TOTP factor and moves on to
// /mfa/verify for the SMS + email factors, since 2FA on Wave means all
// three factors, not TOTP alone.
router.post("/2fa/verify", async (req, res) => {
  try {
    const { tempToken, code } = req.body;
    if (!tempToken || !code) return res.status(400).json({ error: "tempToken and code are required" });

    let payload;
    try {
      payload = jwt.verify(tempToken, JWT_SECRET);
    } catch {
      return res.status(401).json({ error: "Login session expired — please sign in again" });
    }
    if (payload.type !== "2fa_pending") return res.status(401).json({ error: "Invalid token" });

    const user = await queryOne("SELECT * FROM users WHERE id = ?", [payload.sub]);
    if (!user || !user.totp_enabled) return res.status(401).json({ error: "Invalid token" });
    if (user.account_status === "banned") return res.status(403).json({ error: user.ban_reason || TERMINATED_MESSAGE, code: "ACCOUNT_TERMINATED" });
    if (!user.email_verified) return res.status(403).json({ error: "Please verify your email before signing in.", code: "EMAIL_VERIFICATION_REQUIRED" });

    const trimmedCode = String(code).trim();
    let usedBackupCode = false;

    let ok = authenticator.check(trimmedCode, user.totp_secret);
    if (!ok) {
      // Fall back to backup codes — each one works exactly once.
      const backupCodes = safeParseJsonArray(user.totp_backup_codes);
      for (let i = 0; i < backupCodes.length; i++) {
        if (await bcrypt.compare(trimmedCode.toUpperCase(), backupCodes[i])) {
          ok = true;
          usedBackupCode = true;
          backupCodes.splice(i, 1);
          await execute("UPDATE users SET totp_backup_codes = ? WHERE id = ?", [JSON.stringify(backupCodes), user.id]);
          break;
        }
      }
    }
    if (!ok) return res.status(401).json({ error: "Invalid code" });

    const { deviceId: cookieDeviceId } = getOrSetDeviceId(req, res);
    const deviceId = payload.deviceId || cookieDeviceId;
    return beginSecondFactorStage(user, req, res, { deviceTrusted: payload.deviceTrusted, deviceId, usedBackupCode });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Step 3 of login when totp_enabled — the SMS + email codes sent by
// beginSecondFactorStage above. Only once both check out (or just email,
// for the graceful-fallback accounts with no verified phone) does login
// actually finish and real session tokens get issued.
router.post("/mfa/verify", async (req, res) => {
  try {
    const { tempToken, code, emailCode } = req.body;
    if (!tempToken || !emailCode) return res.status(400).json({ error: "tempToken and emailCode are required" });

    let payload;
    try {
      payload = jwt.verify(tempToken, JWT_SECRET);
    } catch {
      return res.status(401).json({ error: "Login session expired — please sign in again" });
    }
    if (payload.type !== "mfa_pending") return res.status(401).json({ error: "Invalid token" });

    const user = await queryOne("SELECT * FROM users WHERE id = ?", [payload.sub]);
    if (!user || !user.totp_enabled) return res.status(401).json({ error: "Invalid token" });
    if (user.account_status === "banned") return res.status(403).json({ error: user.ban_reason || TERMINATED_MESSAGE, code: "ACCOUNT_TERMINATED" });

    const verifyLimit = await recordRate("login_mfa_verify", `user:${user.id}`, { max: 5, windowMinutes: 15 });
    if (!verifyLimit.allowed) return res.status(429).json({ error: "Too many attempts. Please try again later." });

    const challenge = payload.jti
      ? await queryOne(
          "SELECT id, email_otp_hash, factors FROM mfa_challenges WHERE id = ? AND user_id = ? AND used_at IS NULL AND expires_at > datetime('now')",
          [payload.jti, user.id]
        )
      : null;
    if (!challenge) {
      return res.status(401).json({ error: "Login verification session expired or already used — please sign in again." });
    }
    const factors = safeParseJsonArray(challenge.factors);

    // Email code checked first with constant-time comparison against server-side hash.
    if (!timingSafeHexEqual(hashToken(String(emailCode).trim()), challenge.email_otp_hash)) {
      await logSecurityEvent("MFA_VERIFICATION_FAILED", { userId: user.id, ip: req.ip, metadata: { factor: "email" } });
      return res.status(401).json({ error: "Invalid or expired email code." });
    }

    if (factors.includes("sms")) {
      if (!code) return res.status(400).json({ error: "SMS code is required." });
      const check = await checkVerificationCode(user.phone, code);
      if (!check.approved) {
        await logSecurityEvent("MFA_VERIFICATION_FAILED", { userId: user.id, ip: req.ip, metadata: { factor: "sms" } });
        return res.status(401).json({ error: "Invalid or expired SMS code." });
      }
    }

    const consumed = await execute(
      "UPDATE mfa_challenges SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL AND expires_at > datetime('now')",
      [challenge.id]
    );
    if (consumed.rowsAffected !== 1) {
      return res.status(401).json({ error: "Login verification session already used — please sign in again." });
    }

    const deviceId = payload.deviceId || getOrSetDeviceId(req, res).deviceId;
    await trustDevice(user.id, deviceId, parseDevice(req.headers["user-agent"]));
    await logSecurityEvent("MFA_VERIFIED", { userId: user.id, ip: req.ip, metadata: { factors, usedBackupCode: payload.usedBackupCode } });

    const sessionId    = await createSession(user.id, req, deviceId);
    const accessToken  = signAccessToken(user.id, sessionId);
    const refreshToken = await signRefreshToken(user.id, sessionId);
    maybeSendNewDeviceEmail(user, req, Boolean(payload.deviceTrusted));
    res.json({ accessToken, refreshToken, user: await safeUser(user), usedBackupCode: Boolean(payload.usedBackupCode) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Re-sends the phone code for a pending login MFA stage — by SMS again, or
// as a voice call. The email code is untouched (still the one already sent
// by beginSecondFactorStage). Twilio Verify invalidates the previous code
// automatically once a new one goes out for the same phone number.
router.post("/mfa/resend-code", async (req, res) => {
  try {
    const { tempToken, channel } = req.body;
    if (!tempToken) return res.status(400).json({ error: "tempToken is required" });

    let payload;
    try {
      payload = jwt.verify(tempToken, JWT_SECRET);
    } catch {
      return res.status(401).json({ error: "Login session expired — please sign in again" });
    }
    if (payload.type !== "mfa_pending") return res.status(401).json({ error: "Invalid token" });
    if (!payload.factors.includes("sms")) return res.status(400).json({ error: "No phone code to resend for this login." });

    const user = await queryOne("SELECT * FROM users WHERE id = ?", [payload.sub]);
    if (!user || !user.totp_enabled) return res.status(401).json({ error: "Invalid token" });
    if (user.account_status === "banned") return res.status(403).json({ error: user.ban_reason || TERMINATED_MESSAGE, code: "ACCOUNT_TERMINATED" });

    const resendLimit = await recordRate("login_mfa_otp_resend", `user:${user.id}`, { max: 5, windowMinutes: 30 });
    if (!resendLimit.allowed) return res.status(429).json({ error: "Too many resend attempts. Please try again later." });

    const useVoice = channel === "voice";
    const sendResult = await sendVerificationCode(user.phone, useVoice ? "voice" : "sms");
    if (!sendResult.success) return res.status(503).json({ error: `Couldn't ${useVoice ? "call" : "text"} you a new code. Please try again.` });

    await logSecurityEvent("MFA_CODE_RESENT", { userId: user.id, ip: req.ip, metadata: { channel: useVoice ? "voice" : "sms" } });
    res.json({ message: useVoice ? "Calling you now with your code." : "New code sent by text." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Step 2 of login for a HIGH-risk sign-in on an account WITHOUT TOTP 2FA
// enabled — a phone OTP step-up instead. Same shape and same rule as
// every other verification endpoint in this file: the backend asks Twilio
// directly whether phone+code check out, never trusts a client claim.
router.post("/risk-otp/verify", async (req, res) => {
  try {
    const { tempToken, code } = req.body;
    if (!tempToken || !code) return res.status(400).json({ error: "tempToken and code are required" });

    let payload;
    try {
      payload = jwt.verify(tempToken, JWT_SECRET);
    } catch {
      return res.status(401).json({ error: "Login session expired — please sign in again" });
    }
    if (payload.type !== "risk_otp_pending") return res.status(401).json({ error: "Invalid token" });

    const user = await queryOne("SELECT * FROM users WHERE id = ?", [payload.sub]);
    if (!user || !user.phone_verified || !user.phone) return res.status(401).json({ error: "Invalid token" });
    if (user.account_status === "banned") return res.status(403).json({ error: user.ban_reason || TERMINATED_MESSAGE, code: "ACCOUNT_TERMINATED" });
    if (!user.email_verified) return res.status(403).json({ error: "Please verify your email before signing in.", code: "EMAIL_VERIFICATION_REQUIRED" });

    const verifyLimit = await recordRate("login_risk_otp_verify", `user:${user.id}`, { max: 5, windowMinutes: 15 });
    if (!verifyLimit.allowed) return res.status(429).json({ error: "Too many attempts. Please try again later." });

    const check = await checkVerificationCode(user.phone, code);
    if (!check.approved) {
      await logSecurityEvent("HIGH_RISK_LOGIN_OTP_FAILED", { userId: user.id, ip: req.ip });
      return res.status(401).json({ error: "Invalid or expired code." });
    }

    const deviceId = payload.deviceId || getOrSetDeviceId(req, res).deviceId;
    await trustDevice(user.id, deviceId, parseDevice(req.headers["user-agent"]));
    await logSecurityEvent("HIGH_RISK_LOGIN_OTP_VERIFIED", { userId: user.id, ip: req.ip });

    const sessionId    = await createSession(user.id, req, deviceId);
    const accessToken  = signAccessToken(user.id, sessionId);
    const refreshToken = await signRefreshToken(user.id, sessionId);
    maybeSendNewDeviceEmail(user, req, Boolean(payload.deviceTrusted));
    res.json({ accessToken, refreshToken, user: await safeUser(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.verifyTelegramAuthPayload = verifyTelegramAuthPayload;
module.exports = router;
