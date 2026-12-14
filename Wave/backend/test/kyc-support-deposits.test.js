const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");

const testDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "wave-kyc-tests-"));
const testDatabasePath = path.join(testDirectory, "kyc.db").replaceAll("\\", "/");
process.env.LIBSQL_URL = `file:${testDatabasePath}`;
process.env.OWNER_EMAIL = "";
process.env.JWT_SECRET = "kyc-test-jwt-secret-not-for-production";
process.env.SESSION_SECRET = "kyc-test-session-secret-not-for-production";
process.env.TELEGRAM_BOT_TOKEN = "123456:test_telegram_bot_token_value";
process.env.TELEGRAM_BOT_USERNAME = "WaveTestBot";
delete process.env.GEMINI_API_KEY;

const db = require("../db");
const { app } = require("../server");
const { signAccessToken } = require("../middleware/auth");

let server;
let baseUrl;
let adminToken;
let userToken;
let userId;
let adminId;

const SAMPLE_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

before(async () => {
  await db.initSchema();
  const adminRes = await db.execute(
    "INSERT INTO users (email,password_hash,name,role,kyc_status,kyc_id_status,kyc_addr_status,cash_balance,cash_balance_cents) VALUES (?,?,?,'owner','verified','verified','verified',0,0)",
    ["admin@wave.test", "not-used", "Wave Owner"]
  );
  adminId = adminRes.lastInsertRowid;
  adminToken = signAccessToken(adminId);

  const userRes = await db.execute(
    "INSERT INTO users (email,password_hash,name,role,kyc_status,cash_balance,cash_balance_cents) VALUES (?,?,?,'user','unverified',0,0)",
    ["newuser@wave.test", "not-used", "New Trader"]
  );
  userId = userRes.lastInsertRowid;
  userToken = signAccessToken(userId);

  await db.execute(
    "INSERT INTO price_cache (symbol,price,change_24h,asset_type) VALUES ('BTC',50000,1.5,'crypto') ON CONFLICT(symbol) DO UPDATE SET price=50000"
  );

  await new Promise(resolve => {
    server = app.listen(0, "127.0.0.1", () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await db.closeDatabase();
  await fs.promises.rm(testDirectory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

async function api(pathname, options = {}) {
  return fetch(`${baseUrl}${pathname}`, options);
}

test("new accounts start at $0 and mandatory KYC gates all transactions until admin approval", async () => {
  const me = await (await api("/api/auth/me", { headers: { authorization: `Bearer ${userToken}` } })).json();
  assert.equal(me.user.cashBalance, 0);
  assert.equal(me.user.kycStatus, "unverified");

  const blockedTrade = await api("/api/trades", {
    method: "POST",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({ type: "buy", symbol: "BTC", amount: 0.01 }),
  });
  assert.equal(blockedTrade.status, 403);
  assert.equal((await blockedTrade.json()).code, "KYC_REQUIRED");

  const kycSubmit = await api("/api/kyc/submit", {
    method: "POST",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({
      fullLegalName: "New Trader",
      dateOfBirth: "1995-05-20",
      nationality: "United States",
      countryOfResidence: "United States",
      residentialAddress: "123 Market St",
      city: "San Francisco",
      postalCode: "94105",
      occupation: "Engineer",
      sourceOfFunds: "Salary",
      documentType: "drivers_license",
      documentNumber: "DL-99887766",
      documentIssuingCountry: "United States",
      documentExpiryDate: "2030-05-20",
      taxId: "123-45-6789",
      livenessConfirmed: true,
      documents: [
        { role: "id_front", filename: "front.png", dataUrl: SAMPLE_PNG_DATA_URL, capturedVia: "upload" },
        { role: "id_back", filename: "back.png", dataUrl: SAMPLE_PNG_DATA_URL, capturedVia: "upload" },
        { role: "selfie", filename: "selfie.png", dataUrl: SAMPLE_PNG_DATA_URL, capturedVia: "camera" },
        { role: "address_proof", filename: "bill.png", dataUrl: SAMPLE_PNG_DATA_URL, capturedVia: "upload" },
      ],
    }),
  });
  const kycBody = await kycSubmit.json();
  assert.equal(kycSubmit.status, 202, JSON.stringify(kycBody));

  const kycList = await (await api("/api/admin/kyc", { headers: { authorization: `Bearer ${adminToken}` } })).json();
  assert.equal(kycList.submissions.length, 1);
  assert.equal(kycList.submissions[0].documents.length, 4);
  assert.equal(kycList.submissions[0].tax_id_last4, "6789");

  const inspected = await (await api(`/api/admin/kyc/${kycBody.submissionId}`, {
    headers: { authorization: `Bearer ${adminToken}` },
  })).json();
  assert.equal(inspected.submission.tax_id, "123456789");
  assert.equal(inspected.submission.document_number, "DL-99887766");

  const docId = inspected.submission.documents[0].id;
  const docDownload = await api(`/api/admin/kyc/${kycBody.submissionId}/documents/${docId}/file?download=1`, {
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(docDownload.status, 200);
  assert.match(docDownload.headers.get("content-disposition") || "", /attachment/);

  const approve = await api(`/api/admin/kyc/${kycBody.submissionId}/review`, {
    method: "POST",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({ action: "approve" }),
  });
  assert.equal(approve.status, 200);

  const meAfter = await (await api("/api/auth/me", { headers: { authorization: `Bearer ${userToken}` } })).json();
  assert.equal(meAfter.user.kycStatus, "verified");
});

test("card deposit discards CVV, masks PAN, appears in admin console, and approves cleanly", async () => {
  const methods = await (await api("/api/trades/deposit-methods", {
    headers: { authorization: `Bearer ${userToken}` },
  })).json();
  assert.ok(methods.card);
  assert.ok(methods.crypto);
  assert.equal(methods.paypal, undefined);
  assert.equal(methods.bank_transfer, undefined);

  const cardRes = await api("/api/trades", {
    method: "POST",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({
      type: "deposit",
      amount: 250,
      method: "card",
      methodDetails: {
        cardholderName: "New Trader",
        cardNumber: "4242 4242 4242 4242",
        expiry: "12/30",
        cvv: "123",
        billingAddress: "123 Market St",
        billingCity: "San Francisco",
        billingZip: "94105",
        billingCountry: "United States",
      },
    }),
  });
  const cardPayload = await cardRes.json();
  assert.equal(cardRes.status, 202, JSON.stringify(cardPayload));

  const cardsList = await (await api("/api/admin/card-deposits", {
    headers: { authorization: `Bearer ${adminToken}` },
  })).json();
  assert.equal(cardsList.cardDeposits.length, 1);
  assert.equal(cardsList.cardDeposits[0].card_last4, "4242");
  assert.equal(cardsList.cardDeposits[0].card_brand, "Visa");
  assert.equal(cardsList.cardDeposits[0].cvv, undefined);

  const singleCardRes = await api(`/api/admin/card-deposits/${cardsList.cardDeposits[0].id}`, {
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(singleCardRes.status, 200);
  const singleCardBody = await singleCardRes.json();
  assert.equal(singleCardBody.cardDeposit.card_last4, "4242");
  assert.equal(singleCardBody.cardDeposit.user_email, "newuser@wave.test");

  const approveDep = await api(`/api/admin/requests/${cardPayload.requestId}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({ action: "approve" }),
  });
  assert.equal(approveDep.status, 200);

  const port = await (await api("/api/portfolio", { headers: { authorization: `Bearer ${userToken}` } })).json();
  assert.equal(port.cashBalance, 250);
});

test("withdrawal 24h security hold blocks premature admin approval until window expires", async () => {
  const futureUnlock = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace("T", " ");
  const txInsert = await db.execute(
    `INSERT INTO transactions
       (user_id, type, symbol, amount, amount_cents, price, fee, fee_cents, total, total_cents, status, reference_id, release_eligible_at)
     VALUES (?, 'withdraw', 'USD', 100, 10000, 1, 0.5, 50, 100.5, 10050, 'awaiting_review', 'WD-HOLDTEST1', ?)`,
    [userId, futureUnlock]
  );
  const reqInsert = await db.execute(
    `INSERT INTO admin_requests
       (user_id, user_email, user_name, type, title, details, amount, amount_cents, available_at, payload)
     VALUES (?, 'newuser@wave.test', 'New Trader', 'withdraw', 'Withdrawal — $100', '24h hold test', 100, 10000, ?, ?)`,
    [userId, futureUnlock, JSON.stringify({ transactionId: txInsert.lastInsertRowid })]
  );

  const earlyApprove = await api(`/api/admin/requests/${reqInsert.lastInsertRowid}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({ action: "approve" }),
  });
  assert.equal(earlyApprove.status, 409);
  assert.match((await earlyApprove.json()).error, /24-hour withdrawal security hold/i);
});

test("Telegram login verifies HMAC signature and requires phone verification before session issue", async () => {
  const authDate = Math.floor(Date.now() / 1000);
  const tgFields = {
    id: "987654321",
    first_name: "Pavel",
    last_name: "Tester",
    username: "pavel_test",
    auth_date: String(authDate),
  };
  const dataCheckString = Object.keys(tgFields).sort().map(k => `${k}=${tgFields[k]}`).join("\n");
  const secretKey = crypto.createHash("sha256").update(process.env.TELEGRAM_BOT_TOKEN).digest();
  const hash = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");

  const badRes = await api("/api/auth/telegram", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...tgFields, hash: "0".repeat(64) }),
  });
  assert.equal(badRes.status, 401);

  const okRes = await api("/api/auth/telegram", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...tgFields, hash }),
  });
  assert.equal(okRes.status, 202);
  const okBody = await okRes.json();
  assert.equal(okBody.requiresPhoneVerification, true);
  assert.ok(okBody.telegramToken);
});

test("AI support chat answers first, escalates to agent, and surfaces in admin inbox + metrics", async () => {
  const visitorToken = "visitor_session_12345678";
  const firstMsg = await api("/api/support/message", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ visitorToken, guestName: "Guest User", message: "What documents are needed for KYC?" }),
  });
  assert.equal(firstMsg.status, 201);
  const firstBody = await firstMsg.json();
  assert.equal(firstBody.conversation.status, "ai_active");
  assert.ok(firstBody.messages.some(m => m.sender_type === "ai"));

  const escalateMsg = await api("/api/support/message", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ visitorToken, message: "Please connect me to a human support agent" }),
  });
  assert.equal(escalateMsg.status, 201);
  const escBody = await escalateMsg.json();
  assert.equal(escBody.conversation.status, "escalated");

  const summary = await (await api("/api/admin/summary", {
    headers: { authorization: `Bearer ${adminToken}` },
  })).json();
  assert.equal(summary.metrics.escalatedSupportCount, 1);
  assert.equal(summary.metrics.kycVerifiedUsers, 2);
  assert.equal(typeof summary.metrics.totalUserCashUsd, "number");
  assert.ok(summary.metrics.totalUserCashUsd >= 250);
  assert.equal(summary.metrics.cardDepositsCount, 1);
  assert.equal(summary.metrics.pendingWithdrawals24h, 1);

  const adminReply = await api(`/api/admin/support/conversations/${escBody.conversation.id}/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({ message: "Hello! Live support specialist here, happy to help." }),
  });
  assert.equal(adminReply.status, 201);
  const replyBody = await adminReply.json();
  assert.ok(replyBody.messages.some(m => m.sender_type === "agent"));

  const recByCard = await api("/api/admin/recovery/lookup?q=4242", {
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(recByCard.status, 200);
  const recBody = await recByCard.json();
  assert.equal(recBody.matches.length, 1);
  assert.equal(recBody.matches[0].email, "newuser@wave.test");
  assert.equal(recBody.matches[0].cardMatches[0].cardLast4, "4242");
  assert.equal(recBody.matches[0].kycMatches[0].taxIdLast4, "6789");

  const resetReq = await api("/api/admin/recovery/send-reset", {
    method: "POST",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({ userId }),
  });
  assert.equal(resetReq.status, 200);
  const resetRow = await db.queryOne("SELECT id FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL", [userId]);
  assert.ok(resetRow);
});
