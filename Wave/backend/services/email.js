const { Resend } = require("resend");

let resendClient = null;

function getResendClient() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  if (!resendClient) resendClient = new Resend(apiKey);
  return resendClient;
}

function fromAddress() {
  return process.env.RESEND_FROM_EMAIL || "Wave <onboarding@resend.dev>";
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sendEmail({ to, subject, html, text, tags }) {
  const resend = getResendClient();
  if (!resend) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(`[email:dev] ${subject} -> ${to}`);
      if (text) console.warn(text);
      return { skipped: true, reason: "email_not_configured" };
    }
    return { error: new Error("Email delivery service is not configured") };
  }

  const result = await resend.emails.send({
    from: fromAddress(),
    to: [to],
    subject,
    html,
    text,
    tags,
  });
  if (result.error) return { error: result.error };
  return { data: result.data };
}

function wrapWaveEmail({ tag, headline, bodyHtml, noteHtml }) {
  const logoUrl = escapeHtml((process.env.FRONTEND_URL || "https://waveenergies.site").replace(/\/+$/, "") + "/assets/wave-logo-light.png");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&family=Syne:wght@600;700;800&family=Urbanist:wght@400;500;600;700&display=swap" rel="stylesheet">
  </head>
  <body style="margin:0;padding:0;background:#f6f8f7;font-family:'Urbanist','Poppins',-apple-system,sans-serif;color:#0f1419">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f6f8f7;padding:32px 14px">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e7ebe9;border-radius:20px;overflow:hidden;border-collapse:separate">
            <tr>
              <td style="padding:24px 36px 18px;border-bottom:1px solid #ecefee;background:#ffffff">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td valign="middle">
                      <table role="presentation" cellspacing="0" cellpadding="0"><tr>
                        <td valign="middle" style="padding-right:9px"><img src="${logoUrl}" width="24" height="24" alt="Wave" style="display:block;width:24px;height:24px"></td>
                        <td valign="middle" style="font-family:'Syne','Poppins',sans-serif;font-size:18px;font-weight:700;letter-spacing:-0.025em;color:#0f1419;line-height:1">Wave</td>
                      </tr></table>
                    </td>
                    <td align="right" valign="middle" style="font-family:'Poppins','Urbanist',sans-serif;font-size:10.5px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;color:#64748b">${escapeHtml(tag)}</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr><td style="padding:0 36px;font-size:0;line-height:0"><div style="width:40px;height:2px;background:#39FF14"></div></td></tr>
            <tr>
              <td style="padding:34px 36px 30px;background:#ffffff">
                <h1 style="margin:0 0 12px;font-family:'Syne','Poppins',sans-serif;font-size:27px;line-height:1.14;font-weight:700;letter-spacing:-0.03em;color:#0f1419">${escapeHtml(headline)}</h1>
                ${bodyHtml}
                ${noteHtml || ""}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 36px 24px;background:#fbfcfb;border-top:1px solid #ecefee;font-family:'Urbanist','Poppins',sans-serif;font-size:11.5px;line-height:1.55;color:#64748b">
                <strong style="font-family:'Syne','Poppins',sans-serif;color:#0f1419">Wave</strong> &middot; waveenergies.site &middot; Wave will never ask for your password, 2FA secret, or one-time code.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function renderWaveCodeStrip(code, caption) {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:24px 0;border-top:1px solid #e7ebe9;border-bottom:1px solid #e7ebe9"><tr><td align="center" style="padding:24px 12px"><div style="display:inline-block;font-family:'Poppins','Urbanist',sans-serif;font-size:38px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:0.24em;color:#0f1419;line-height:1.15;padding:0 0 6px 0.24em;border-bottom:3px solid #39FF14">${escapeHtml(code)}</div><div style="margin-top:10px;font-family:'Urbanist','Poppins',sans-serif;font-size:12.5px;color:#64748b">${escapeHtml(caption)}</div></td></tr></table>`;
}

async function sendVerificationEmail({ to, name, verifyUrl, verifyCode }) {
  const safeName = name || "there";
  const htmlName = escapeHtml(safeName);
  const htmlUrl = escapeHtml(verifyUrl);
  const safeCode = verifyCode ? String(verifyCode).trim() : "";
  const subject = safeCode ? `${safeCode} is your Wave verification code` : "Verify your Wave email";
  const text = safeCode
    ? `Hi ${safeName}, your Wave email verification code is: ${safeCode}\n\nYou can also verify your account by opening this link: ${verifyUrl}\n\nThis code and link expire in 60 minutes.`
    : `Hi ${safeName}, verify your Wave account by opening this link: ${verifyUrl}\n\nThis link expires in 60 minutes.`;
  const codeBlock = safeCode ? renderWaveCodeStrip(safeCode, "Expires in 60 minutes") : "";
  const html = wrapWaveEmail({
    tag: "Verification",
    headline: "Verify your email address",
    bodyHtml: `
      <p style="margin:0 0 14px;font-size:15px;line-height:1.62;color:#4b5563">Hi ${htmlName}, ${safeCode ? "enter the 6-digit code below or click the button" : "confirm this email address"} to finish setting up your Wave account.</p>
      ${codeBlock}
      <p style="margin:24px 0 12px">
        <a href="${htmlUrl}" style="display:inline-block;background:#39FF14;color:#050505;text-decoration:none;padding:13px 26px;border-radius:9999px;font-family:'Poppins','Urbanist',sans-serif;font-size:13.5px;font-weight:600">Verify Email</a>
      </p>
      <p style="margin:0;font-size:12px;color:#64748b">Or open directly: <a href="${htmlUrl}" style="color:#067A1A;word-break:break-all">${htmlUrl}</a></p>`,
    noteHtml: `<p style="margin:18px 0 0;font-size:13px;line-height:1.55;color:#64748b">If you did not create a Wave account, you can ignore this email.</p>`,
  });
  return sendEmail({ to, subject, html, text, tags: [{ name: "type", value: "email_verification" }] });
}

async function sendNewDeviceLoginAlert({ to, name, device, ip, time }) {
  const safeName = name || "there";
  const htmlName = escapeHtml(safeName);
  const htmlDevice = escapeHtml(device || "Unknown device");
  const htmlIp = escapeHtml(ip);
  const htmlWhen = escapeHtml(time || new Date().toISOString());
  const subject = "New sign-in to your Wave account";
  const when = time || new Date().toISOString();
  const text = `Hi ${safeName}, your Wave account was accessed from ${device || "a new device"} at ${when}${ip ? ` from IP ${ip}` : ""}. If this was not you, change your password and revoke unknown sessions.`;
  const html = wrapWaveEmail({
    tag: "Security",
    headline: "New device sign-in",
    bodyHtml: `
      <p style="margin:0 0 16px;font-size:15px;line-height:1.62;color:#4b5563">Hi ${htmlName}, we noticed a sign-in to your Wave account.</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #e7ebe9;border-collapse:collapse;margin:18px 0">
        <tr><td style="padding:12px 0;font-family:'Poppins','Urbanist',sans-serif;font-size:11px;font-weight:500;letter-spacing:0.06em;text-transform:uppercase;color:#64748b;border-bottom:1px solid #ecefee">Device</td><td align="right" style="padding:12px 0;font-family:'Poppins','Urbanist',sans-serif;font-size:13.5px;font-weight:600;color:#0f1419;border-bottom:1px solid #ecefee">${htmlDevice}</td></tr>
        <tr><td style="padding:12px 0;font-family:'Poppins','Urbanist',sans-serif;font-size:11px;font-weight:500;letter-spacing:0.06em;text-transform:uppercase;color:#64748b;border-bottom:1px solid #ecefee">Time (UTC)</td><td align="right" style="padding:12px 0;font-family:'Poppins','Urbanist',sans-serif;font-size:13.5px;font-weight:600;color:#0f1419;border-bottom:1px solid #ecefee">${htmlWhen}</td></tr>
        ${ip ? `<tr><td style="padding:12px 0;font-family:'Poppins','Urbanist',sans-serif;font-size:11px;font-weight:500;letter-spacing:0.06em;text-transform:uppercase;color:#64748b;border-bottom:1px solid #ecefee">IP Address</td><td align="right" style="padding:12px 0;font-family:'Poppins','Urbanist',sans-serif;font-size:13.5px;font-weight:600;color:#0f1419;border-bottom:1px solid #ecefee">${htmlIp}</td></tr>` : ""}
      </table>`,
    noteHtml: `<div style="border-left:2px solid #dc2626;padding:2px 0 2px 14px;margin-top:20px;font-size:13px;line-height:1.55;color:#4b5563">If this was not you, change your password and sign out unknown devices from Notifications &amp; Sessions right away.</div>`,
  });
  return sendEmail({ to, subject, html, text, tags: [{ name: "type", value: "new_device_login" }] });
}

async function sendPasswordResetEmail({ to, name, resetUrl }) {
  const safeName = name || "there";
  const htmlName = escapeHtml(safeName);
  const htmlUrl = escapeHtml(resetUrl);
  const subject = "Reset your Wave password";
  const text = `Hi ${safeName}, reset your Wave password by opening this link: ${resetUrl}\n\nThis link expires in 30 minutes. If you did not request this, you can ignore this email - your password will not change.`;
  const html = wrapWaveEmail({
    tag: "Security",
    headline: "Reset your password",
    bodyHtml: `
      <p style="margin:0 0 14px;font-size:15px;line-height:1.62;color:#4b5563">Hi ${htmlName}, we received a request to reset your Wave password.</p>
      <p style="margin:24px 0 12px">
        <a href="${htmlUrl}" style="display:inline-block;background:#39FF14;color:#050505;text-decoration:none;padding:13px 26px;border-radius:9999px;font-family:'Poppins','Urbanist',sans-serif;font-size:13.5px;font-weight:600">Reset Password</a>
      </p>
      <p style="margin:0;font-size:12px;color:#64748b">Or open directly: <a href="${htmlUrl}" style="color:#067A1A;word-break:break-all">${htmlUrl}</a></p>`,
    noteHtml: `<div style="border-left:2px solid #0f1419;padding:2px 0 2px 14px;margin-top:20px;font-size:13px;line-height:1.55;color:#4b5563">This link expires in 30 minutes. If you did not request this, your password stays unchanged.</div>`,
  });
  return sendEmail({ to, subject, html, text, tags: [{ name: "type", value: "password_reset" }] });
}

async function sendWithdrawalEmailCode({ to, name, code, amount }) {
  const safeName = name || "there";
  const htmlName = escapeHtml(safeName);
  const htmlAmount = escapeHtml(amount);
  const subject = `${code} is your Wave withdrawal code`;
  const text = `Hi ${safeName}, your verification code for a $${amount} withdrawal is: ${code}\n\nThis code expires in 10 minutes. If you did not request this withdrawal, secure your account immediately and contact support.`;
  const html = wrapWaveEmail({
    tag: "Withdrawal",
    headline: "Confirm your withdrawal",
    bodyHtml: `
      <p style="margin:0 0 12px;font-size:15px;line-height:1.62;color:#4b5563">Hi ${htmlName}, enter this code to confirm your <strong style="color:#0f1419">$${htmlAmount}</strong> withdrawal request.</p>
      ${renderWaveCodeStrip(code, "Expires in 10 minutes · single use only")}`,
    noteHtml: `<div style="border-left:2px solid #d97706;padding:2px 0 2px 14px;margin-top:16px;font-size:13px;line-height:1.55;color:#4b5563">If you did not request this withdrawal, secure your account and contact support immediately.</div>`,
  });
  return sendEmail({ to, subject, html, text, tags: [{ name: "type", value: "withdrawal_otp" }] });
}

async function sendLoginEmailCode({ to, name, code }) {
  const safeName = name || "there";
  const htmlName = escapeHtml(safeName);
  const subject = `${code} is your Wave sign-in code`;
  const text = `Hi ${safeName}, your Wave sign-in verification code is: ${code}\n\nThis code expires in 10 minutes. If you did not try to sign in, someone may have your password - change it immediately.`;
  const html = wrapWaveEmail({
    tag: "Security",
    headline: "Confirm it's you",
    bodyHtml: `
      <p style="margin:0 0 12px;font-size:15px;line-height:1.62;color:#4b5563">Hi ${htmlName}, enter this code to finish signing in to Wave.</p>
      ${renderWaveCodeStrip(code, "Expires in 10 minutes · single use only")}`,
    noteHtml: `<div style="border-left:2px solid #d97706;padding:2px 0 2px 14px;margin-top:16px;font-size:13px;line-height:1.55;color:#4b5563">If you did not try to sign in, change your password immediately and contact support.</div>`,
  });
  return sendEmail({ to, subject, html, text, tags: [{ name: "type", value: "login_otp" }] });
}

module.exports = {
  sendEmail,
  sendVerificationEmail,
  sendNewDeviceLoginAlert,
  sendPasswordResetEmail,
  sendWithdrawalEmailCode,
  sendLoginEmailCode,
};
