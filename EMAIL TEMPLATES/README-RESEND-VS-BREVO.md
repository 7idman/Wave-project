# Wave Email Templates: Resend vs Brevo Recommendation Guide

This folder contains the complete, production-ready HTML email suite for **Wave** (`https://waveenergies.site`): 56 minimalist editorial templates styled with Wave's exact fonts (`Syne`, `Urbanist`, `Poppins`) and Light-theme palette, crisp brand logo assets (`assets/wave-logo-light.png` for light email headers, `assets/wave-logo.png` for dark surfaces, and `assets/wave-logo.svg`), and an offline interactive gallery preview (`index.html`).

---

## Executive Recommendation: Start with Resend

**Recommended primary provider right now: Resend.**

Wave's backend (`Wave/backend/package.json`) already depends on the official `resend` Node SDK (`^6.18.1`), and `Wave/backend/services/email.js` already implements:

- `sendEmail` (with Resend `tags` support)
- `sendVerificationEmail` (`email_verification`)
- `sendNewDeviceLoginAlert` (`new_device_login`)
- `sendPasswordResetEmail` (`password_reset`)
- `sendWithdrawalEmailCode` (`withdrawal_otp`)
- `sendLoginEmailCode` (`login_otp`)
- Environment configuration via `RESEND_API_KEY` and `RESEND_FROM_EMAIL`

Keeping **Resend** as the primary transactional provider avoids adding a second SDK, preserves fast API delivery for time-sensitive OTP and security alerts, and keeps deliverability reputation clean.

### Side-by-Side Comparison

| Criteria | Resend (Recommended Primary) | Brevo (Optional Marketing Add-On) |
| --- | --- | --- |
| Current Wave integration | Already wired in `Wave/backend/services/email.js` (`resend` `^6.18.1`) | Not integrated (would require new SDK/SMTP setup) |
| Best fit | Transactional mail: OTPs, login alerts, password reset, KYC, deposits/withdrawals, receipts, weekly VIP brief via API | Bulk promotional campaigns, newsletters, contact list management, visual drag-and-drop editor |
| Developer experience | Clean REST/Node API, simple tags, lightweight payloads, predictable webhook events | Solid API too, though UI is oriented around marketing suites and CRM lists |
| Free tier profile | Best for early transactional sending (~3,000 emails/mo, 100/day cap historically; verify current plan) | Generous contact storage with ~300 emails/day free cap historically; verify current plan |
| Deliverability for OTPs | Excellent when sending from a verified dedicated subdomain | Good, though mixing promotional broadcasts on the same sender hurts inbox placement |
| Drag-and-drop campaign builder | Minimal (API/code-first; use these HTML templates directly) | Strong built-in drag-and-drop builder, segmentation, A/B testing |
| SMS / WhatsApp | Email focused (Wave already includes `twilio` `^6.0.2` for SMS) | Built-in SMS/WhatsApp marketing tools |

### Practical Rollout Strategy

1. **Templates `01`-`12` and `14`-`16` (Transactional & VIP):** Send through **Resend** from `Wave <no-reply@mail.waveenergies.site>` (or `no-reply@waveenergies.site`).
2. **Template `13` (Promotional Campaigns):** Start with **Resend Broadcasts** or scripted batch sends for small lists. Only add **Brevo** later if a non-technical team wants a drag-and-drop newsletter suite with large contact lists and visual automations. If you add Brevo, send marketing mail from a separate subdomain (`news.waveenergies.site`) so marketing unsubscribes or spam flags never impact OTP/login inbox placement.

> **Important:** The default fallback sender in `Wave/backend/services/email.js` (`Wave <onboarding@resend.dev>`) is sandbox-only and can only send to your own Resend account email. Verify your domain before sending to real users.

---

## DNS Setup Checklist (SPF, DKIM, DMARC)

Add these DNS records at your registrar/DNS provider (e.g., Cloudflare, Namecheap) for the domain or subdomain you verify in Resend (recommended: `mail.waveenergies.site` for transactional, `news.waveenergies.site` if adding Brevo for marketing):

1. **SPF (TXT record)**
   - Authorizes Resend's mail servers to send on behalf of your subdomain.
   - Resend gives you the exact `TXT` record (typically on `send.mail.waveenergies.site` for custom return-path alignment). Copy the exact value shown in your Resend dashboard rather than guessing.
2. **DKIM (TXT or CNAME records)**
   - Cryptographically signs outgoing emails so receiving servers confirm they were not tampered with.
   - Resend provides `resend._domainkey.<subdomain>` (or CNAME records depending on region/setup). Keep Cloudflare proxy **OFF (DNS only)** on CNAME mail records.
3. **DMARC (TXT record)**
   - Publish on `_dmarc.waveenergies.site` (covers subdomains unless overridden).
   - Start in monitoring mode:
     `v=DMARC1; p=none; rua=mailto:dmarc@waveenergies.site; fo=1`
   - After 2 to 4 weeks of clean reports, tighten to `p=quarantine`, then `p=reject` once every legitimate sender passes SPF/DKIM.
4. **Separate Reply-To & Unsubscribe**
   - Set `reply_to` to a monitored inbox like `support@waveenergies.site`.
   - For promotional emails (`13`) and optional briefings (`12`), include `List-Unsubscribe` and `List-Unsubscribe-Post` headers alongside the visible unsubscribe link (`{{UNSUBSCRIBE_URL}}`).
5. **Test Before Production**
   - Send test copies to Gmail, Outlook.com, and Apple iCloud Mail.
   - Inspect headers ("Show original" in Gmail) and confirm `SPF: PASS`, `DKIM: PASS`, and `DMARC: PASS`.

---

## Hosting the Brand Logo (`{{LOGO_URL}}`)

Gmail strips inline `<svg>` elements and blocks `data:` URIs in most clients. Every template therefore uses:

```html
<img src="{{LOGO_URL}}" width="36" height="36" alt="Wave" ... />
```

1. Host `assets/wave-logo-light.png` (256x256 transparent dark-ink PNG, rendered cleanly at 26x26 CSS pixels on pure white headers) at a public HTTPS URL with no auth or hotlink restrictions. It is already copied into `Wave/frontend/public/assets/wave-logo-light.png`, so Vite serves it automatically at:
   - `https://waveenergies.site/assets/wave-logo-light.png` (primary Light email header logo; keep `assets/wave-logo.png` for dark surfaces)
   - Or Cloudinary/CDN URL returned by your asset host
2. Confirm the URL returns HTTP `200`, `Content-Type: image/png`, and stays fast worldwide.
3. Always substitute `{{LOGO_URL}}` with that absolute `https://` URL before calling `resend.emails.send(...)`.
4. Note: `index.html` automatically replaces `{{LOGO_URL}}` with `assets/wave-logo-light.png` so previews work 100% offline.

---

## Template Rendering Notes

- **Placeholder style:** Double curly braces (`{{VAR_NAME}}`). Always HTML-escape user-supplied values (names, device strings, reason summaries, promo text) before replacement using `escapeHtml(...)` in `Wave/backend/services/email.js`.
- **URL values:** Validate that `VERIFY_URL`, `RESET_URL`, `ACTION_URL`, etc. start with `https://` (or trusted Wave origin) before injecting into `href`.
- **Brevo compatibility:** If you import any template into Brevo later, replace `{{FIRST_NAME}}` with `{{ params.FIRST_NAME }}` (or Brevo contact attributes like `{{ contact.FIRSTNAME }}`).
- **Plain-text multipart:** Always send a matching `text` version alongside `html` (just like `Wave/backend/services/email.js` already does) for accessibility, Apple Watch snippets, and spam-filter trust.
- **Line/email safety:** All 16 templates use `role="presentation"` table layouts, inline CSS, `max-width: 600px`, hidden preheader text, mobile media query helpers, plain fallback URLs under every CTA button, accessible link contrast (`#067A1A`), and zero em dashes.

---

## Complete Template & Variable Reference (All 16 Templates)

Every template also uses `{{LOGO_URL}}` in the top header bar.

| # | Filename | Purpose | Suggested Resend Tag | Recommended Subject | Variables (besides `{{LOGO_URL}}`) |
| --- | --- | --- | --- | --- | --- |
| 01 | `01-otp-verification-code.html` | Universal OTP code (login, withdrawal, settings) | `otp_code` | `{{OTP_CODE}} is your Wave verification code` | `{{FIRST_NAME}}`, `{{OTP_PURPOSE}}`, `{{OTP_CODE}}`, `{{EXPIRES_MINUTES}}`, `{{SUPPORT_URL}}` |
| 02 | `02-welcome-account.html` | New account welcome and onboarding | `welcome` | `Welcome to Wave, {{FIRST_NAME}}` | `{{FIRST_NAME}}`, `{{DASHBOARD_URL}}`, `{{KYC_URL}}` |
| 03 | `03-email-verification-link.html` | Confirm email address (code + link) | `email_verification` | `{{VERIFY_CODE}} is your Wave verification code` | `{{FIRST_NAME}}`, `{{VERIFY_CODE}}`, `{{VERIFY_URL}}`, `{{EXPIRES_MINUTES}}` |
| 04 | `04-password-reset.html` | Password reset request | `password_reset` | `Reset your Wave password` | `{{FIRST_NAME}}`, `{{RESET_URL}}`, `{{EXPIRES_MINUTES}}` |
| 05 | `05-security-login-alert.html` | New device / IP sign-in alert | `new_device_login` | `New sign-in to your Wave account` | `{{FIRST_NAME}}`, `{{DEVICE_NAME}}`, `{{IP_ADDRESS}}`, `{{LOGIN_TIME}}`, `{{LOCATION}}`, `{{SECURITY_URL}}` |
| 06 | `06-price-and-activity-alert.html` | Market price movement or account alert | `market_alert` | `Wave Alert: {{ALERT_TITLE}}` | `{{FIRST_NAME}}`, `{{ALERT_TITLE}}`, `{{ASSET_SYMBOL}}`, `{{CURRENT_PRICE}}`, `{{CHANGE_24H}}`, `{{ALERT_DETAIL}}`, `{{ACTION_URL}}` |
| 07 | `07-kyc-confirmation.html` | KYC verification confirmation / status update | `kyc_status` | `Wave KYC update: {{KYC_STATUS}}` | `{{FIRST_NAME}}`, `{{KYC_STATUS}}`, `{{REFERENCE_ID}}`, `{{STATUS_MESSAGE}}`, `{{DASHBOARD_URL}}` |
| 08 | `08-deposit-withdrawal-update.html` | Deposit approved / withdrawal 24h hold / release | `ledger_update` | `Wave {{TX_TYPE}}: {{TX_STATUS}} ({{TX_AMOUNT}})` | `{{FIRST_NAME}}`, `{{TX_TYPE}}`, `{{TX_STATUS}}`, `{{TX_AMOUNT}}`, `{{TX_METHOD}}`, `{{REFERENCE_ID}}`, `{{RELEASE_TIME}}`, `{{LEDGER_URL}}` |
| 09 | `09-signal-copier-confirmation.html` | Signal Copier opt-in confirmation | `signal_copier` | `Signal Copier active: {{STRATEGY_NAME}}` | `{{FIRST_NAME}}`, `{{STRATEGY_NAME}}`, `{{RISK_LEVEL}}`, `{{CONNECTION_FEE}}`, `{{MIRROR_RATIO}}`, `{{COPIER_URL}}` |
| 10 | `10-account-management-confirmation.html` | Account Management opt-in / funding notice | `account_management` | `Account Management confirmed: {{PORTFOLIO_ID}}` | `{{FIRST_NAME}}`, `{{PORTFOLIO_ID}}`, `{{FUNDED_AMOUNT}}`, `{{ALLOCATION_SUMMARY}}`, `{{MANAGED_URL}}` |
| 11 | `11-vip-membership-welcome.html` | VIP monthly / lifetime approved welcome | `vip_welcome` | `Welcome to Wave VIP ({{VIP_TIER}})` | `{{FIRST_NAME}}`, `{{VIP_TIER}}`, `{{WITHDRAWAL_FEE_PCT}}`, `{{VIP_URL}}` |
| 12 | `12-vip-weekly-market-briefing.html` | Weekly VIP market briefing with mover bars | `vip_briefing` | `Wave VIP Weekly Briefing: {{MARKET_MOOD}}` | `{{FIRST_NAME}}`, `{{MARKET_MOOD}}`, `{{VIP_URL}}` (plus sample mover copy you can swap in dynamically before sending) |
| 13 | `13-promotional-campaign.html` | Product launch / promotional campaign | `promo_campaign` | `{{PROMO_HEADLINE}}` | `{{FIRST_NAME}}`, `{{PROMO_BADGE}}`, `{{PROMO_HEADLINE}}`, `{{PROMO_BODY}}`, `{{PROMO_PERK_1}}`, `{{PROMO_PERK_2}}`, `{{PROMO_CTA_LABEL}}`, `{{PROMO_URL}}`, `{{UNSUBSCRIBE_URL}}` |
| 14 | `14-account-deletion-request.html` | Account deletion request received | `account_deletion` | `Wave account deletion request received` | `{{FIRST_NAME}}`, `{{REQUEST_ID}}`, `{{REQUEST_DATE}}`, `{{CANCEL_URL}}` |
| 15 | `15-account-banned-suspended.html` | Account suspended or banned notice | `account_action` | `Important notice regarding your Wave account` | `{{FIRST_NAME}}`, `{{ACTION_TYPE}}`, `{{EFFECTIVE_DATE}}`, `{{REASON_SUMMARY}}`, `{{APPEAL_URL}}`, `{{SUPPORT_EMAIL}}` |
| 16 | `16-referral-reward.html` | Referral reward credited | `referral_reward` | `You earned {{REWARD_AMOUNT}} from a Wave referral` | `{{FIRST_NAME}}`, `{{FRIEND_NAME}}`, `{{REWARD_AMOUNT}}`, `{{REFERRAL_CODE}}`, `{{REFERRALS_URL}}` |

---

## Simple Node Helper Pattern (Resend)

```js
const fs = require("fs");
const path = require("path");

function renderTemplate(filename, vars) {
  const filePath = path.join(__dirname, "EMAIL TEMPLATES", filename);
  let html = fs.readFileSync(filePath, "utf8");
  const merged = {
    LOGO_URL: process.env.WAVE_LOGO_URL || "https://waveenergies.site/assets/wave-logo-light.png",
    ...vars,
  };
  for (const [key, value] of Object.entries(merged)) {
    html = html.split(`{{${key}}}`).join(escapeHtml(String(value ?? "")));
  }
  return html;
}
```

Use an `escapeHtml` helper (already defined in `Wave/backend/services/email.js`) for every dynamic value, and validate URLs separately before escaping attribute values.

---

## Additional Templates (17 to 24)

| File | Trigger | Key Variables |
| --- | --- | --- |
| `17-two-factor-enabled-disabled.html` | 2FA enabled / turned off | `{{FIRST_NAME}}`, `{{TWO_FA_ACTION}}`, `{{DEVICE_NAME}}`, `{{EVENT_TIME}}`, `{{SECURITY_URL}}` |
| `18-password-changed-confirmation.html` | Password updated | `{{FIRST_NAME}}`, `{{DEVICE_NAME}}`, `{{IP_ADDRESS}}`, `{{EVENT_TIME}}`, `{{SECURITY_URL}}` |
| `19-trade-order-confirmation.html` | Crypto / U.S. stock order filled | `{{FIRST_NAME}}`, `{{ORDER_ID}}`, `{{ORDER_SIDE}}`, `{{ASSET_CLASS}}`, `{{ASSET_SYMBOL}}`, `{{ASSET_QUANTITY}}`, `{{UNIT_PRICE}}`, `{{ORDER_FEE}}`, `{{ORDER_TOTAL}}`, `{{PORTFOLIO_URL}}` |
| `20-recurring-auto-invest-execution.html` | Recurring plan executed | `{{FIRST_NAME}}`, `{{PLAN_NAME}}`, `{{ASSET_SYMBOL}}`, `{{AMOUNT_INVESTED}}`, `{{PLAN_FREQUENCY}}`, `{{NEXT_RUN_DATE}}`, `{{PLANS_URL}}` |
| `21-signal-copier-trade-mirror.html` | Signal Copier trade mirrored | `{{FIRST_NAME}}`, `{{STRATEGY_NAME}}`, `{{TRADE_SIDE}}`, `{{ASSET_SYMBOL}}`, `{{MIRRORED_AMOUNT}}`, `{{EXECUTION_PRICE}}`, `{{REMAINING_CASH}}`, `{{COPIER_URL}}` |
| `22-support-agent-reply.html` | Live support agent reply | `{{FIRST_NAME}}`, `{{TICKET_ID}}`, `{{AGENT_NAME}}`, `{{REPLY_SNIPPET}}`, `{{SUPPORT_URL}}` |
| `23-managed-account-withdrawal-notice.html` | Managed account withdrawal/update | `{{FIRST_NAME}}`, `{{PORTFOLIO_ID}}`, `{{MANAGED_ACTION}}`, `{{ACTION_AMOUNT}}`, `{{REMAINING_BALANCE}}`, `{{EVENT_TIME}}`, `{{MANAGED_URL}}` |
| `24-monthly-account-statement.html` | Monthly statement ready | `{{FIRST_NAME}}`, `{{STATEMENT_PERIOD}}`, `{{OPENING_BALANCE}}`, `{{NET_DEPOSITS}}`, `{{ENDING_BALANCE}}`, `{{HISTORY_URL}}` |

---

## Additional Templates (25 to 40)

| File | Trigger | Key Variables |
| --- | --- | --- |
| `25-kyc-action-required.html` | KYC resubmission needed | `{{FIRST_NAME}}`, `{{REFERENCE_ID}}`, `{{REJECTION_REASON}}`, `{{KYC_URL}}` |
| `26-phone-number-verified.html` | Phone number verified | `{{FIRST_NAME}}`, `{{PHONE_LAST4}}`, `{{MASKED_PHONE}}`, `{{VERIFY_CHANNEL}}`, `{{EVENT_TIME}}`, `{{SETTINGS_URL}}` |
| `27-telegram-account-linked.html` | Telegram Sign-In linked | `{{FIRST_NAME}}`, `{{TELEGRAM_USERNAME}}`, `{{EVENT_TIME}}`, `{{SETTINGS_URL}}` |
| `28-deposit-received-pending.html` | Deposit received (pending review) | `{{FIRST_NAME}}`, `{{DEPOSIT_AMOUNT}}`, `{{DEPOSIT_METHOD}}`, `{{REFERENCE_ID}}`, `{{LEDGER_URL}}` |
| `29-withdrawal-completed-released.html` | Withdrawal released post-24h hold | `{{FIRST_NAME}}`, `{{WITHDRAW_AMOUNT}}`, `{{DESTINATION_MASKED}}`, `{{PAYOUT_METHOD}}`, `{{REFERENCE_ID}}`, `{{EVENT_TIME}}`, `{{LEDGER_URL}}` |
| `30-withdrawal-cancelled-rejected.html` | Withdrawal cancelled / returned | `{{FIRST_NAME}}`, `{{WITHDRAW_AMOUNT}}`, `{{REFERENCE_ID}}`, `{{REASON_NOTE}}`, `{{SUPPORT_URL}}` |
| `31-card-verification-needed.html` | Card deposit review (masked) | `{{FIRST_NAME}}`, `{{CARD_BRAND}}`, `{{CARD_LAST4}}`, `{{DEPOSIT_AMOUNT}}`, `{{BILLING_CITY}}`, `{{REVIEW_STATUS}}`, `{{REFERENCE_ID}}`, `{{LEDGER_URL}}` |
| `32-vip-renewal-reminder.html` | VIP Monthly renewal reminder | `{{FIRST_NAME}}`, `{{RENEWAL_DATE}}`, `{{RENEWAL_PRICE}}`, `{{WITHDRAWAL_FEE_PCT}}`, `{{VIP_URL}}` |
| `33-vip-membership-expired-revoked.html` | VIP membership ended | `{{FIRST_NAME}}`, `{{PREVIOUS_TIER}}`, `{{STANDARD_FEE_PCT}}`, `{{EVENT_DATE}}`, `{{MANAGED_URL}}` |
| `34-account-restored-unbanned.html` | Account access restored | `{{FIRST_NAME}}`, `{{EVENT_TIME}}`, `{{REFERENCE_ID}}`, `{{DASHBOARD_URL}}` |
| `35-consultation-request-confirmed.html` | Consultation request received | `{{FIRST_NAME}}`, `{{REQUEST_ID}}`, `{{TOPIC_SUMMARY}}`, `{{RESPONSE_WINDOW}}`, `{{MANAGED_URL}}` |
| `36-scheduled-maintenance-notice.html` | Scheduled maintenance window | `{{FIRST_NAME}}`, `{{MAINT_DATE}}`, `{{START_TIME}}`, `{{END_TIME}}`, `{{IMPACT_SUMMARY}}`, `{{APP_URL}}` |
| `37-investment-plan-activated.html` | Investment plan activated | `{{FIRST_NAME}}`, `{{PLAN_NAME}}`, `{{PLAN_TIER}}`, `{{PLAN_AMOUNT}}`, `{{PLAN_FREQUENCY}}`, `{{NEXT_RUN_DATE}}`, `{{PLANS_URL}}` |
| `38-investment-plan-redeemed.html` | Investment plan redeemed | `{{FIRST_NAME}}`, `{{PLAN_NAME}}`, `{{RETURNED_AMOUNT}}`, `{{EVENT_TIME}}`, `{{WALLET_URL}}` |
| `39-copier-weekly-activity.html` | Weekly Signal Copier activity recap | `{{FIRST_NAME}}`, `{{STRATEGY_COUNT}}`, `{{TRADE_COUNT}}`, `{{WEEK_RANGE}}`, `{{COPIER_CASH}}`, `{{COPIER_URL}}` |
| `40-new-device-trusted.html` | Trusted device added | `{{FIRST_NAME}}`, `{{DEVICE_NAME}}`, `{{IP_ADDRESS}}`, `{{EVENT_TIME}}`, `{{SECURITY_URL}}` |

---

## Additional Templates (41 to 56: Customer Support Lifecycle & More)

| File | Trigger | Key Variables |
| --- | --- | --- |
| `41-support-ticket-opened.html` | Support ticket opened / received | `{{FIRST_NAME}}`, `{{TICKET_ID}}`, `{{TICKET_SUBJECT}}`, `{{CATEGORY}}`, `{{RESPONSE_WINDOW}}`, `{{SUPPORT_URL}}` |
| `42-support-ticket-escalated.html` | Ticket escalated to human specialist | `{{FIRST_NAME}}`, `{{TICKET_ID}}`, `{{QUEUE_PRIORITY}}`, `{{ESCALATION_REASON}}`, `{{SUPPORT_URL}}` |
| `43-support-ticket-awaiting-user.html` | Support waiting on customer reply | `{{FIRST_NAME}}`, `{{TICKET_ID}}`, `{{REQUESTED_INFO}}`, `{{AUTO_CLOSE_DAYS}}`, `{{SUPPORT_URL}}` |
| `44-support-ticket-resolved.html` | Support ticket resolved / closed | `{{FIRST_NAME}}`, `{{TICKET_ID}}`, `{{RESOLUTION_SUMMARY}}`, `{{REOPEN_URL}}`, `{{SUPPORT_URL}}` |
| `45-support-feedback-survey.html` | Post-resolution 1 to 5 rating | `{{FIRST_NAME}}`, `{{TICKET_ID}}`, `{{AGENT_NAME}}`, `{{SURVEY_URL}}` |
| `46-dispute-or-appeal-received.html` | Appeal / dispute case logged | `{{FIRST_NAME}}`, `{{CASE_ID}}`, `{{CASE_TYPE}}`, `{{REVIEW_WINDOW}}`, `{{SUPPORT_URL}}` |
| `47-kyc-submission-received.html` | KYC documents received (under review) | `{{FIRST_NAME}}`, `{{REFERENCE_ID}}`, `{{DOCUMENT_TYPE}}`, `{{REVIEW_WINDOW}}`, `{{DASHBOARD_URL}}` |
| `48-email-change-verification.html` | Email address change confirmation | `{{FIRST_NAME}}`, `{{OLD_EMAIL}}`, `{{NEW_EMAIL}}`, `{{VERIFY_URL}}` |
| `49-suspicious-activity-lock.html` | Urgent temporary protection hold | `{{FIRST_NAME}}`, `{{ACTION_TAKEN}}`, `{{TRIGGER_REASON}}`, `{{RECOVERY_URL}}` |
| `50-backup-codes-regenerated.html` | 2FA backup codes regenerated | `{{FIRST_NAME}}`, `{{DEVICE_NAME}}`, `{{EVENT_TIME}}`, `{{SETTINGS_URL}}` |
| `51-price-alert-created.html` | Price alert configured | `{{FIRST_NAME}}`, `{{ASSET_SYMBOL}}`, `{{CONDITION}}`, `{{TARGET_PRICE}}`, `{{CURRENT_PRICE}}`, `{{ALERTS_URL}}` |
| `52-copier-paused-or-disconnected.html` | Signal Copier paused / disconnected | `{{FIRST_NAME}}`, `{{STRATEGY_NAME}}`, `{{COPIER_STATUS}}`, `{{RETURNED_CASH}}`, `{{COPIER_URL}}` |
| `53-deposit-bonus-credited.html` | Deposit bonus credited | `{{FIRST_NAME}}`, `{{TIER_NAME}}`, `{{BONUS_AMOUNT}}`, `{{UNLOCK_DATE}}`, `{{SETTINGS_URL}}` |
| `54-tier-level-upgraded.html` | Loyalty tier upgraded | `{{FIRST_NAME}}`, `{{NEW_TIER}}`, `{{LIFETIME_DEPOSITS}}`, `{{TIER_PERKS}}`, `{{SETTINGS_URL}}` |
| `55-data-export-ready.html` | Statement / CSV export ready | `{{FIRST_NAME}}`, `{{EXPORT_RANGE}}`, `{{EXPIRES_HOURS}}`, `{{DOWNLOAD_URL}}` |
| `56-terms-privacy-policy-update.html` | Terms / Privacy policy update | `{{FIRST_NAME}}`, `{{EFFECTIVE_DATE}}`, `{{SUMMARY_POINTS}}`, `{{POLICY_URL}}` |

---

## Interactive Offline Preview

Open `index.html` directly in Chrome, Edge, or Safari to browse all 56 templates with realistic sample data, switch between **Desktop (640px)** and **Mobile (375px)** viewports, inspect the required placeholders, and copy raw template HTML in one click.
