# Wave Setup Guide — Resend Email & Telegram Sign-In

This guide covers exact environment variables, domain verification, and BotFather configuration required to enable **Resend email delivery** and **Telegram Login Widget** in production on Wave.

---

## 1. Resend Email Setup (Verification Codes, MFA, Password Reset & Withdrawals)

Wave sends email through the official Resend SDK (`Wave/backend/services/email.js`) for:
- Sign-up **6-digit email verification code** & verification link
- **Password reset** links (self-service & admin account recovery)
- **Login MFA** email confirmation codes (for 2FA-enabled accounts)
- **Withdrawal** email OTP codes (dual SMS + Email confirmation)
- **New-device login** security alerts

### Step 1: Create a Resend Account & Verify Your Sending Domain
1. Sign up at https://resend.com and open **Domains → Add Domain**.
2. Add your sending domain (for example, `mail.yourdomain.com` or `yourdomain.com`).
3. Copy the **SPF**, **DKIM**, and optional **DMARC** DNS records provided by Resend into your DNS provider (Cloudflare, Namecheap, Route 53, GoDaddy, etc.).
4. Click **Verify DNS Records** in Resend until status shows **Verified**.

> **Important (Sandbox Limitation):** The default `Wave <onboarding@resend.dev>` sender only delivers to the email address that owns your Resend account. Sending verification codes, password resets, or OTPs to real users **will fail** until you verify a custom domain and update `RESEND_FROM_EMAIL`.

### Step 2: Generate an API Key
1. In Resend, go to **API Keys → Create API Key**.
2. Give it a name (e.g. `wave-prod-backend`), set permission to **Sending access**, and scope it to your verified domain.
3. Copy the generated key (`re_...`). Keep it **strictly server-side** (never put it in Vercel / `VITE_*` variables).

### Step 3: Set Backend Environment Variables (Railway / Host)
Set these on the **backend** service (`Wave/backend`):

```env
RESEND_API_KEY=re_your_live_api_key_here
RESEND_FROM_EMAIL=Wave <no-reply@yourdomain.com>

# Exact HTTPS origins (no trailing slashes)
CLIENT_URL=https://your-frontend-domain.com
API_PUBLIC_URL=https://your-backend-domain.com

# Optional token TTL overrides (defaults shown)
EMAIL_VERIFY_TTL_MINUTES=60
PASSWORD_RESET_TTL_MINUTES=30
```

> **URL Usage:**
> - `API_PUBLIC_URL` builds clickable email verification links: `${API_PUBLIC_URL}/api/auth/verify-email?token=...`
> - `CLIENT_URL` builds password reset links (`${CLIENT_URL}/?resetToken=...`) and the post-verification redirect (`${CLIENT_URL}/?emailVerified=1`).

### Step 4: Verify Behavior
- In **development** (`NODE_ENV !== "production"`), if `RESEND_API_KEY` is omitted, Wave logs `[email:dev]` and the full text/code to the backend console instead of sending mail.
- In **production** (`NODE_ENV=production`), Wave fails explicitly if `RESEND_API_KEY` is missing or if Resend returns an error.
- Test end-to-end by registering a test account on `/signup` (or clicking **Forgot password?** on `/signin`) and checking **Resend → Logs** to confirm status is `Delivered`.

---

## 2. Telegram Sign-In Setup (Telegram Login Widget + Phone OTP Gate)

Wave uses the **Telegram Login Widget** verified via HMAC-SHA256 on `POST /api/auth/telegram` (`Wave/backend/routes/auth.js`). No Telegram webhook URL is required.

### Step 1: Create a Telegram Bot via `@BotFather`
1. Open Telegram and message **`@BotFather`**.
2. Send `/newbot`.
3. Enter a display name (e.g. `Wave Auth`) and a unique username ending in `bot` (e.g. `wave_invest_auth_bot`).
4. Copy the **HTTP API Token** returned by BotFather (`123456789:ABC...`). Keep this secret server-side only.

### Step 2: Bind Your Frontend Domain (`/setdomain`)
1. Still in `@BotFather`, send `/setdomain`.
2. Select your bot (e.g. `@wave_invest_auth_bot`).
3. Enter your **exact production frontend domain** serving `/signin` and `/signup` — **without** `https://` or trailing slashes (for example: `app.waveinvest.io` or `your-app.vercel.app`).

> **Note:** Telegram Login Widget only renders on the exact domain registered with `/setdomain` over HTTPS. If testing on a custom domain AND a `.vercel.app` preview URL, Telegram only allows **one** domain per bot—use a dedicated staging bot for preview environments.

### Step 3: Set Backend Environment Variables
Set both variables on the **backend** service (`Wave/backend`):

```env
TELEGRAM_BOT_TOKEN=123456789:ABCdefGHIjklMNOpqrsTUVwxyz
TELEGRAM_BOT_USERNAME=wave_invest_auth_bot

# Required so credentialed POST /api/auth/telegram requests succeed
CLIENT_URL=https://your-frontend-domain.com
```

> Do **not** include a leading `@` if avoidable (the backend strips `@` automatically via `GET /api/auth/telegram/config`, which returns `{ enabled: true, botUsername }` only when **both** variables are present).

### Step 4: Configure Mandatory Phone Verification (Twilio Verify)
Every new Telegram signup starts with `phone_verified = 0` and enters the mandatory phone OTP gate (`POST /api/auth/telegram/complete-phone`), using the shared signup phone endpoints:
- `POST /api/auth/signup-phone/send-code`
- `POST /api/auth/telegram/complete-phone`

Ensure these backend variables are also configured so Telegram users can finish phone verification:

```env
TWILIO_ACCOUNT_SID=AC...
TWILIO_AUTH_TOKEN=...
TWILIO_VERIFY_SERVICE_SID=VA...
```

### Step 5: Verify Telegram Sign-In
1. Restart/redeploy the backend.
2. Confirm `GET ${API_PUBLIC_URL}/api/auth/telegram/config` returns:
   ```json
   { "enabled": true, "botUsername": "wave_invest_auth_bot" }
   ```
3. Visit `${CLIENT_URL}/signin` and confirm the official Telegram Login button renders instead of the fallback button.
4. Click **Log in with Telegram**, approve in Telegram, and complete the SMS/Voice phone OTP check.
5. Note on server time: Wave rejects Telegram payloads whose `auth_date` differs from server UTC time by more than **5 minutes** (300s). Hosted platforms (Railway, Render, Fly) automatically sync UTC via NTP.

---

## 3. Quick Production Checklist (Vercel Frontend + Backend)

### Frontend (Vercel — Root Directory: `Wave/frontend`)
- `Wave/frontend/vercel.json` is included in this repo so refreshing `/signin`, `/signup`, `/terms`, `/privacy`, or `/auth/callback` rewrites cleanly to `index.html` instead of returning a 404.
- Set these environment variables in **Vercel → Project Settings → Environment Variables**:
  ```env
  VITE_API_URL=https://your-backend-domain.com/api
  VITE_TURNSTILE_SITE_KEY=0x4AAAAAAA...
  ```
- In **Cloudflare Dashboard → Turnstile → Widget Settings**, add your exact frontend hostname(s) (and `localhost` for local dev).

### Backend (Railway / Node Host — Root Directory: `Wave/backend`)
- Required security secrets:
  ```env
  NODE_ENV=production
  JWT_SECRET=<64-hex random string>
  SESSION_SECRET=<64-hex random string>
  KYC_ENCRYPTION_KEY=<64-hex random string>
  TURNSTILE_SECRET_KEY=0x4AAAAAAA...
  ```
- Email + Telegram + Phone OTP: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`.
- Origins: `CLIENT_URL` and `API_PUBLIC_URL` set to exact HTTPS origins.
