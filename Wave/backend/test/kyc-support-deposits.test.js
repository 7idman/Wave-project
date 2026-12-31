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
// Tests must never use production settings or send real email (Railway runs
// `npm test` with production variables). Set these BEFORE the app is loaded.
process.env.NODE_ENV = "test";
delete process.env.RESEND_API_KEY;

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
  if (server) {
    const closePromise = new Promise(resolve => server.close(resolve));
    server.closeAllConnections?.();
    await closePromise;
  }
  await db.closeDatabase();
  await fs.promises.rm(testDirectory, { recursive: true, force: true, maxRetries: 30, retryDelay: 200 });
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

test("40 crypto channels, bulk multi-address import, rotating deposit addresses, and unified USD settlement", async () => {
  const walletCfg = await (await api("/api/admin/crypto-wallets", {
    headers: { authorization: `Bearer ${adminToken}` },
  })).json();
  assert.equal(walletCfg.channelCount, 40);
  assert.equal(walletCfg.wallets.length, 40);

  // First test raw pool-only mode (no per-channel mappings) -> maps cleanly across CRYPTO_CHANNELS & rotates
  const poolOnlyRes = await api("/api/admin/crypto-wallets/bulk", {
    method: "POST",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({
      mode: "pool",
      bulkText: "pool-addr-0\npool-addr-1\npool-addr-2",
    }),
  });
  assert.equal(poolOnlyRes.status, 200);
  const poolOnlyBody = await poolOnlyRes.json();
  assert.equal(poolOnlyBody.importedCount, 3);
  assert.equal(poolOnlyBody.poolAddresses.length, 3);

  const poolMethods1 = await (await api("/api/trades/deposit-methods?rotate=1", {
    headers: { authorization: `Bearer ${userToken}` },
  })).json();
  const poolMethods2 = await (await api("/api/trades/deposit-methods?rotate=1", {
    headers: { authorization: `Bearer ${userToken}` },
  })).json();
  assert.equal(poolMethods1.crypto.coins.length, 3);
  assert.notEqual(poolMethods1.crypto.coins[0].address, poolMethods2.crypto.coins[0].address);

  // Now test bulk import with multiple keyed addresses + both mode
  const bulkRes = await api("/api/admin/crypto-wallets/bulk", {
    method: "POST",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({
      mode: "both",
      bulkText: [
        "BTC: bc1qfirstaddress0001",
        "BTC | bc1qsecondaddress002",
        "USDT_TRC20=TTrC20Address000001",
        "SOL: SoLanaAddress00000001",
      ].join("\n"),
    }),
  });
  assert.equal(bulkRes.status, 200);
  const bulkBody = await bulkRes.json();
  assert.equal(bulkBody.importedCount, 4);
  const btcConfig = bulkBody.wallets.find(w => w.key === "BTC");
  assert.deepEqual(btcConfig.addresses, ["bc1qfirstaddress0001", "bc1qsecondaddress002"]);

  // Reset cursor so rotation starts predictably
  const resetRes = await api("/api/admin/crypto-wallets", {
    method: "PUT",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({ resetCycle: true }),
  });
  assert.equal(resetRes.status, 200);

  const rot1 = await (await api("/api/trades/deposit-methods?rotate=1", {
    headers: { authorization: `Bearer ${userToken}` },
  })).json();
  const rot2 = await (await api("/api/trades/deposit-methods?rotate=1", {
    headers: { authorization: `Bearer ${userToken}` },
  })).json();
  const btc1 = rot1.crypto.coins.find(c => c.key === "BTC");
  const btc2 = rot2.crypto.coins.find(c => c.key === "BTC");
  assert.ok(btc1 && btc2);
  assert.notEqual(btc1.address, btc2.address);
  assert.ok(btc2.qrDataUrl.startsWith("data:image/png;base64,"));

  // Next endpoint also advances rotation and persists latest assignment
  const nextRes = await api("/api/trades/deposit-methods/next", {
    method: "POST",
    headers: { authorization: `Bearer ${userToken}` },
  });
  assert.equal(nextRes.status, 200);
  const nextBody = await nextRes.json();
  const btc3 = nextBody.crypto.coins.find(c => c.key === "BTC");
  assert.notEqual(btc3.address, btc2.address);

  // Submitting crypto deposit uses user's assigned rotating address and credits single USD cash_balance
  const beforePort = await (await api("/api/portfolio", {
    headers: { authorization: `Bearer ${userToken}` },
  })).json();
  const depRes = await api("/api/trades", {
    method: "POST",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({
      type: "deposit",
      amount: 300,
      method: "crypto",
      methodDetails: {
        coinKey: "BTC",
        senderAddress: "bc1qsenderwallet",
        reference: "0xtxhashabc123",
      },
    }),
  });
  assert.equal(depRes.status, 202);
  const depBody = await depRes.json();

  const reqRow = await db.queryOne("SELECT payload FROM admin_requests WHERE id = ?", [depBody.requestId]);
  const parsedPayload = JSON.parse(reqRow.payload);
  assert.equal(parsedPayload.coinKey, "BTC");
  assert.equal(parsedPayload.network, "Bitcoin");
  assert.equal(parsedPayload.destinationAddress, btc3.address);

  const approveCrypto = await api(`/api/admin/requests/${depBody.requestId}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({ action: "approve" }),
  });
  assert.equal(approveCrypto.status, 200);

  const afterPort = await (await api("/api/portfolio", {
    headers: { authorization: `Bearer ${userToken}` },
  })).json();
  assert.equal(afterPort.cashBalance, beforePort.cashBalance + 300);

  const txRow = await db.queryOne(
    "SELECT coin_key, network, destination_address FROM transactions WHERE user_id = ? AND type = 'deposit' ORDER BY id DESC LIMIT 1",
    [userId]
  );
  assert.equal(txRow.coin_key, "BTC");
  assert.equal(txRow.network, "Bitcoin");
  assert.equal(txRow.destination_address, btc3.address);
});

test("strategy copier controls, partial sell mirroring, transfer from-portfolio, and investment plans", async () => {
  // Admin creates and updates strategy metadata
  const createStrat = await api("/api/admin/strategies", {
    method: "POST",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({
      name: "Wave Alpha Quant",
      description: "Systematic momentum",
      fee: 100,
      riskLevel: "Growth",
      assetFocus: "BTC & Equities",
    }),
  });
  assert.equal(createStrat.status, 201);
  const { strategyId } = await createStrat.json();

  const patchStrat = await api(`/api/admin/strategies/${strategyId}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({ riskLevel: "Balanced", assetFocus: "Crypto & U.S. Equities" }),
  });
  assert.equal(patchStrat.status, 200);

  await api(`/api/admin/strategies/${strategyId}/fund`, {
    method: "POST",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({ amount: 50000 }),
  });

  // User subscribes (fee $100 goes into copier portfolio)
  const subRes = await api(`/api/strategies/${strategyId}/subscribe`, {
    method: "POST",
    headers: { authorization: `Bearer ${userToken}` },
  });
  assert.equal(subRes.status, 201);
  const { portfolioId } = await subRes.json();

  // Top up copier portfolio by $400 (total $500)
  const toPort = await api("/api/transfers/to-portfolio", {
    method: "POST",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({ portfolioId, amount: 400 }),
  });
  assert.equal(toPort.status, 201);

  // Update copier mirror controls (ratio 0.5, stopLoss 12, takeProfit 35)
  const copierPatch = await api(`/api/strategies/copiers/${portfolioId}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({ mirrorPaused: false, mirrorRatio: 0.5, stopLossPct: 12, takeProfitPct: 35 }),
  });
  assert.equal(copierPatch.status, 200);
  const copierBody = await copierPatch.json();
  assert.equal(copierBody.mirrorRatio, 0.5);
  assert.equal(copierBody.stopLossPct, 12);
  assert.equal(copierBody.takeProfitPct, 35);

  // Admin logs a 0.2 BTC buy ($10,000 / $50,000 = 20% of strategy). Subscriber with 0.5 ratio mirrors 10% ($50).
  const tradeRes = await api(`/api/admin/strategies/${strategyId}/trades`, {
    method: "POST",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({ symbol: "BTC", side: "buy", amount: 0.2 }),
  });
  assert.equal(tradeRes.status, 201);
  const tradeBody = await tradeRes.json();
  assert.equal(tradeBody.mirrored, 1);

  // Pause copying -> next strategy trade skips with clear note
  await api(`/api/strategies/copiers/${portfolioId}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({ mirrorPaused: true }),
  });
  const pausedTrade = await api(`/api/admin/strategies/${strategyId}/trades`, {
    method: "POST",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({ symbol: "BTC", side: "buy", amount: 0.1 }),
  });
  const pausedTradeBody = await pausedTrade.json();
  assert.equal(pausedTradeBody.skipped, 1);
  assert.equal(pausedTradeBody.mirrorResults[0].reason, "Copying paused by subscriber");

  // Resume and log a full sell exceeding copier holdings -> sells available holding qty cleanly
  await api(`/api/strategies/copiers/${portfolioId}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({ mirrorPaused: false, mirrorRatio: 2.0 }),
  });
  const sellTrade = await api(`/api/admin/strategies/${strategyId}/trades`, {
    method: "POST",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({ symbol: "BTC", side: "sell", amount: 0.3 }),
  });
  const sellTradeBody = await sellTrade.json();
  assert.equal(sellTradeBody.mirrored, 1);

  // Verify enriched public strategies and /my endpoints
  const publicStrats = await (await api("/api/strategies", {
    headers: { authorization: `Bearer ${userToken}` },
  })).json();
  const alpha = publicStrats.strategies.find(s => s.id === strategyId);
  assert.equal(alpha.followerCount, 1);
  assert.equal(alpha.tradeCount, 3);
  assert.ok(alpha.totalAumUsd >= 490);
  assert.equal(alpha.recentTrades.length, 3);

  const myStrats = await (await api("/api/strategies/my", {
    headers: { authorization: `Bearer ${userToken}` },
  })).json();
  const myCopier = myStrats.portfolios.find(p => p.portfolioId === portfolioId);
  assert.equal(myCopier.contributed, 500);
  assert.equal(myCopier.mirrorRatio, 2);

  // Transfer cash back from copier portfolio to main balance ($250 back -> enough for $250 plan)
  const beforeBack = await (await api("/api/portfolio", {
    headers: { authorization: `Bearer ${userToken}` },
  })).json();
  const fromPort = await api("/api/transfers/from-portfolio", {
    method: "POST",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({ portfolioId, amount: 250 }),
  });
  assert.equal(fromPort.status, 201);
  const fromPortBody = await fromPort.json();
  assert.equal(fromPortBody.cashBalance, beforeBack.cashBalance + 250);

  const myAfterBack = await (await api("/api/strategies/my", {
    headers: { authorization: `Bearer ${userToken}` },
  })).json();
  const updatedCopier = myAfterBack.portfolios.find(p => p.portfolioId === portfolioId);
  assert.equal(updatedCopier.contributed, 250);

  // Investment plans ($250 / $500 / $1,500) + pause / resume / cancel with refund
  const invRes = await api("/api/trades", {
    method: "POST",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({ type: "investment", amount: 250, planName: "Starter Growth", tier: "$250" }),
  });
  assert.equal(invRes.status, 201);
  const invBody = await invRes.json();
  assert.equal(invBody.plan.tier, "$250");
  assert.equal(invBody.cashBalance, fromPortBody.cashBalance - 250);

  const listPlans = await (await api("/api/trades/investments", {
    headers: { authorization: `Bearer ${userToken}` },
  })).json();
  assert.equal(listPlans.plans.length, 1);

  const pausePlan = await api(`/api/trades/investments/${invBody.plan.id}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({ action: "pause" }),
  });
  assert.equal((await pausePlan.json()).plan.status, "paused");

  const cancelPlan = await api(`/api/trades/investments/${invBody.plan.id}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({ action: "cancel" }),
  });
  const cancelBody = await cancelPlan.json();
  assert.equal(cancelBody.plan.status, "cancelled");
  assert.equal(cancelBody.cashBalance, fromPortBody.cashBalance);
});

test("email verification code flow: unverified login blocked -> code verified -> login succeeds", async () => {
  const bcrypt = require("bcryptjs");
  const email = "verify-code-user@wave.test";
  const password = "StrongPassword123!";
  const passwordHash = await bcrypt.hash(password, 4);

  await db.execute(
    `INSERT INTO users (email, password_hash, name, first_name, last_name, email_verified, phone, phone_verified, role)
     VALUES (?, ?, 'Verify User', 'Verify', 'User', 0, '+15555550199', 1, 'user')`,
    [email, passwordHash]
  );

  // Capture dev-mode email output from resend-verification to extract the 6-digit code
  const logs = [];
  const origWarn = console.warn;
  const origFetch = global.fetch;
  const origTurnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  process.env.TURNSTILE_SECRET_KEY = "test-turnstile-secret";
  global.fetch = async (url, options) => {
    if (String(url).includes("challenges.cloudflare.com/turnstile")) {
      return { ok: true, status: 200, json: async () => ({ success: true }) };
    }
    return origFetch(url, options);
  };
  console.warn = (...args) => logs.push(args.join(" "));
  try {
    const resendRes = await api("/api/auth/resend-verification", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    assert.equal(resendRes.status, 200);

    const codeMatch = logs.join("\n").match(/\b(\d{6})\b/);
    assert.ok(codeMatch, "verification email should include a 6-digit verification code");
    const verifyCode = codeMatch[1];

    // Unverified login returns 403 EMAIL_VERIFICATION_REQUIRED with email
    const blockedLogin = await api("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, turnstileToken: "test-token" }),
    });
    assert.equal(blockedLogin.status, 403);
    const blockedBody = await blockedLogin.json();
    assert.equal(blockedBody.code, "EMAIL_VERIFICATION_REQUIRED");
    assert.equal(blockedBody.email, email);

    // Wrong code fails
    const badCodeRes = await api("/api/auth/verify-email-code", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, code: "000000" }),
    });
    assert.equal(badCodeRes.status, 400);

    // Correct 6-digit code verifies the email
    const verifyRes = await api("/api/auth/verify-email-code", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, code: verifyCode }),
    });
    assert.equal(verifyRes.status, 200);
    const verifyBody = await verifyRes.json();
    assert.equal(verifyBody.verified, true);

    // Login now succeeds
    const okLogin = await api("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, turnstileToken: "test-token" }),
    });
    assert.equal(okLogin.status, 200);
    const okBody = await okLogin.json();
    assert.ok(okBody.accessToken);
    assert.equal(okBody.user.emailVerified, true);
  } finally {
    console.warn = origWarn;
    global.fetch = origFetch;
    if (origTurnstileSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY;
    else process.env.TURNSTILE_SECRET_KEY = origTurnstileSecret;
  }
});

test("prices anonymity proxy routes (/fx and /live-metrics) cache upstream responses and fall back cleanly", async () => {
  const originalFetch = global.fetch;
  const originalWarn = console.warn;
  console.warn = () => {};

  let upstreamMode = "fail";
  let metricsCalls = 0;
  let fxCalls = 0;

  global.fetch = async (url, options) => {
    const strUrl = String(url);
    if (strUrl.startsWith(baseUrl)) {
      return originalFetch(url, options);
    }
    if (strUrl.includes("/coins/markets")) {
      metricsCalls += 1;
      if (upstreamMode === "fail") throw new Error("network down");
      return {
        ok: true,
        status: 200,
        json: async () => [
          {
            id: "bitcoin",
            symbol: "btc",
            current_price: 70000,
            price_change_percentage_24h: 2.5,
            market_cap: 1380000000000,
            total_volume: 32000000000,
            circulating_supply: 19700000,
            total_supply: 21000000,
            market_cap_rank: 1,
            ath: 73750,
            ath_change_percentage: -5.1,
            high_24h: 71000,
            low_24h: 68500,
            last_updated: "2026-01-01T00:00:00Z",
          },
        ],
      };
    }
    if (strUrl.includes("open.er-api.com")) {
      fxCalls += 1;
      if (upstreamMode === "fail") throw new Error("fx down");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          result: "success",
          time_last_update_utc: "Thu, 01 Jan 2026 00:00:00 +0000",
          rates: { USD: 1, EUR: 0.92, GBP: 0.79, NGN: 1550 },
        }),
      };
    }
    return originalFetch(url, options);
  };

  try {
    // Error fallback returns clean {}
    const failMetrics = await (await api("/api/prices/live-metrics")).json();
    const failFx = await (await api("/api/prices/fx")).json();
    assert.deepEqual(failMetrics, {});
    assert.deepEqual(failFx, {});

    // Healthy upstream responses populate and cache
    upstreamMode = "ok";
    const m1 = await (await api("/api/prices/live-metrics")).json();
    const m2 = await (await api("/api/prices/live-metrics")).json();
    assert.equal(m1.BTC.marketCap, 1380000000000);
    assert.equal(m1.BTC.rank, 1);
    assert.equal(m2.BTC.volume24h, 32000000000);
    assert.equal(metricsCalls, 2); // 1 fail + 1 cached success

    const fx1 = await (await api("/api/prices/fx")).json();
    const fx2 = await (await api("/api/prices/fx")).json();
    assert.equal(fx1.base, "USD");
    assert.equal(fx1.rates.EUR, 0.92);
    assert.equal(fx1.rates.GBP, 0.79);
    assert.equal(fx1.rates.NGN, undefined);
    assert.equal(fx2.rates.GBP, 0.79);
    assert.equal(fxCalls, 2); // 1 fail + 1 cached success
  } finally {
    global.fetch = originalFetch;
    console.warn = originalWarn;
  }
});
