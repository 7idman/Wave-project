const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wave-dvs-"));
const dbPath = path.join(dir, "test.db").replaceAll("\\", "/");
process.env.NODE_ENV = "test";
process.env.LIBSQL_URL = `file:${dbPath}`;
process.env.OWNER_EMAIL = "";
process.env.JWT_SECRET = "test-jwt-secret-minimum-32-characters-123";
process.env.SESSION_SECRET = "test-session-secret-minimum-32-chars-456";
delete process.env.RESEND_API_KEY;
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_API_KEY;

// Stub external Turnstile/Twilio providers before loading server routes
const turnstilePath = require.resolve("../services/turnstile");
require.cache[turnstilePath] = {
  id: turnstilePath,
  filename: turnstilePath,
  loaded: true,
  exports: { verifyTurnstileToken: async () => ({ success: true }) },
};
const twilioPath = require.resolve("../services/twilio");
require.cache[twilioPath] = {
  id: twilioPath,
  filename: twilioPath,
  loaded: true,
  exports: {
    normalizeToE164: (p) => p,
    lookupLineType: async () => ({ valid: true, lineType: "mobile" }),
    sendVerificationCode: async () => ({ success: true }),
    checkVerificationCode: async () => ({ approved: true }),
  },
};

const db = require("../db");
const { app } = require("../server");
const { signAccessToken, signRefreshToken } = require("../middleware/auth");
const { computeWeeklyMarketMetrics, buildDigestContent, sendWeeklyVipDigest } = require("../services/vipDigest");
const { BRIEFING_TOOLS, executeBriefingTool } = require("../services/briefingAi");

let server;
let baseUrl;
let ownerId;
let ownerToken;
let userMonthlyId;
let userMonthlyToken;
let userLifetimeId;
let userLifetimeToken;
let userPlainId;
let userPlainToken;

before(async () => {
  await db.initSchema();
  await db.execute("PRAGMA foreign_keys = ON");

  const owner = await db.execute(
    "INSERT INTO users (email,password_hash,name,email_verified,role) VALUES ('owner@wave.test','x','Owner',1,'owner')"
  );
  ownerId = Number(owner.lastInsertRowid);
  ownerToken = signAccessToken(ownerId);

  const m = await db.execute(
    `INSERT INTO users (email,password_hash,name,email_verified,phone,phone_verified,kyc_status,kyc_id_status,kyc_addr_status,role,cash_balance,cash_balance_cents)
     VALUES ('monthly@wave.test','x','Monthly Vip',1,'+15550001111',1,'verified','verified','verified','user',5000,500000)`
  );
  userMonthlyId = Number(m.lastInsertRowid);
  userMonthlyToken = signAccessToken(userMonthlyId);

  const l = await db.execute(
    `INSERT INTO users (email,password_hash,name,email_verified,phone,phone_verified,kyc_status,kyc_id_status,kyc_addr_status,role,cash_balance,cash_balance_cents)
     VALUES ('lifetime@wave.test','x','Lifetime Vip',1,'+15550002222',1,'verified','verified','verified','user',5000,500000)`
  );
  userLifetimeId = Number(l.lastInsertRowid);
  userLifetimeToken = signAccessToken(userLifetimeId);

  const p = await db.execute(
    `INSERT INTO users (email,password_hash,name,email_verified,role,cash_balance,cash_balance_cents)
     VALUES ('plain@wave.test','x','Plain User',1,'user',1000,100000)`
  );
  userPlainId = Number(p.lastInsertRowid);
  userPlainToken = signAccessToken(userPlainId);

  await db.execute(
    `INSERT INTO price_cache (symbol, price, change_24h, asset_type) VALUES
     ('BTC', 68000, 4.5, 'crypto'),
     ('ETH', 3500, -2.1, 'crypto'),
     ('SOL', 180, 9.2, 'crypto'),
     ('ADA', 0.65, 1.1, 'crypto'),
     ('LINK', 19, 3.8, 'crypto'),
     ('XRP', 0.55, 0.2, 'crypto'),
     ('AAPL', 220, 1.5, 'stock'),
     ('MSFT', 430, 2.8, 'stock'),
     ('NVDA', 135, 6.4, 'stock'),
     ('TSLA', 250, -3.9, 'stock'),
     ('AMZN', 188, 0.9, 'stock'),
     ('GOOGL', 175, -0.4, 'stock'),
     ('ZERO', 0, 50.0, 'crypto')
     ON CONFLICT(symbol) DO UPDATE SET price=excluded.price, change_24h=excluded.change_24h, asset_type=excluded.asset_type`
  );

  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await db.closeDatabase();
  await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

async function api(pathname, token, opts = {}) {
  const headers = { "content-type": "application/json", ...(opts.headers || {}) };
  if (token) headers.authorization = `Bearer ${token}`;
  return fetch(`${baseUrl}${pathname}`, { ...opts, headers });
}

test("1. session accuracy: clean UA parsing, current-first ordering, trusted expiry, expired refresh exclusion, clean logout", async () => {
  const iphoneUa = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
  const winUa = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

  const oldCurrent = await db.execute(
    "INSERT INTO sessions (user_id, device, ip, device_id, login_at) VALUES (?, ?, '127.0.0.1', 'dev-iphone', '2026-01-01 00:00:00')",
    [userPlainId, iphoneUa]
  );
  const newerOther = await db.execute(
    "INSERT INTO sessions (user_id, device, ip, device_id, login_at) VALUES (?, ?, '127.0.0.1', 'dev-win-expired', '2026-01-02 00:00:00')",
    [userPlainId, winUa]
  );
  const endedSess = await db.execute(
    "INSERT INTO sessions (user_id, device, ip, device_id, login_at, logout_at) VALUES (?, 'Chrome on Linux', '127.0.0.1', 'dev-ended', '2026-01-03 00:00:00', '2026-01-03 01:00:00')",
    [userPlainId]
  );
  const expiredTokenSess = await db.execute(
    "INSERT INTO sessions (user_id, device, ip, device_id, login_at) VALUES (?, 'Firefox on macOS', '127.0.0.1', 'dev-old', '2026-01-04 00:00:00')",
    [userPlainId]
  );

  const sidCurrent = Number(oldCurrent.lastInsertRowid);
  const sidOther = Number(newerOther.lastInsertRowid);
  const sidEnded = Number(endedSess.lastInsertRowid);
  const sidExpired = Number(expiredTokenSess.lastInsertRowid);

  await db.execute(
    "INSERT INTO trusted_devices (user_id, device_id, label, expires_at) VALUES (?, 'dev-iphone', 'Safari on iPhone', datetime('now', '+30 days'))",
    [userPlainId]
  );
  await db.execute(
    "INSERT INTO trusted_devices (user_id, device_id, label, expires_at) VALUES (?, 'dev-win-expired', 'Chrome on Windows', datetime('now', '-1 day'))",
    [userPlainId]
  );

  const rtCurrent = await signRefreshToken(userPlainId, sidCurrent);
  const rtOther = await signRefreshToken(userPlainId, sidOther);
  const rtExpired = await signRefreshToken(userPlainId, sidExpired);
  await db.execute("UPDATE refresh_tokens SET expires_at = datetime('now', '-1 hour') WHERE token = ?", [rtExpired]);

  const accessCurrent = signAccessToken(userPlainId, sidCurrent);
  const res = await api("/api/auth/sessions", accessCurrent);
  assert.equal(res.status, 200);
  const { sessions } = await res.json();

  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].id, sidCurrent, "current session must be ordered first even when older");
  assert.equal(sessions[0].current, true);
  assert.equal(sessions[0].trusted, true);
  assert.equal(sessions[0].device, "Safari on iPhone");

  assert.equal(sessions[1].id, sidOther);
  assert.equal(sessions[1].current, false);
  assert.equal(sessions[1].trusted, false, "expired trusted_devices row must not mark session trusted");
  assert.equal(sessions[1].device, "Chrome on Windows");

  assert.ok(!sessions.some((s) => s.id === sidEnded));
  assert.ok(!sessions.some((s) => s.id === sidExpired));

  // Expired refresh token is rejected and cleaned up
  const refreshExpRes = await api("/api/auth/refresh", null, {
    method: "POST",
    body: JSON.stringify({ refreshToken: rtExpired }),
  });
  assert.equal(refreshExpRes.status, 401);
  assert.equal(await db.queryOne("SELECT id FROM refresh_tokens WHERE token = ?", [rtExpired]), null);

  // Valid refresh keeps sid claim intact
  const refreshOk = await (await api("/api/auth/refresh", null, {
    method: "POST",
    body: JSON.stringify({ refreshToken: rtOther }),
  })).json();
  assert.ok(refreshOk.accessToken);
  const otherSessions = await (await api("/api/auth/sessions", refreshOk.accessToken)).json();
  assert.equal(otherSessions.sessions[0].id, sidOther);
  assert.equal(otherSessions.sessions[0].current, true);

  // DELETE /sessions/:id ends session and deletes its refresh token
  const delRes = await api(`/api/auth/sessions/${sidOther}`, accessCurrent, { method: "DELETE" });
  assert.equal(delRes.status, 200);
  assert.equal(await db.queryOne("SELECT id FROM refresh_tokens WHERE token = ?", [rtOther]), null);

  // POST /logout with Bearer access token only ends current session and cleans refresh tokens
  const logoutBearer = await api("/api/auth/logout", accessCurrent, { method: "POST", body: JSON.stringify({}) });
  assert.equal(logoutBearer.status, 200);
  assert.equal(await db.queryOne("SELECT id FROM refresh_tokens WHERE token = ?", [rtCurrent]), null);
  const sRow = await db.queryOne("SELECT logout_at FROM sessions WHERE id = ?", [sidCurrent]);
  assert.ok(sRow.logout_at);
});

test("2. GET /api/admin/deposits joins card_deposits and transactions safely with summary counts", async () => {
  const reqCard = await db.execute(
    `INSERT INTO admin_requests (user_id, user_email, user_name, type, title, details, amount, amount_cents, payload, status)
     VALUES (?, 'plain@wave.test', 'Plain User', 'deposit', 'Card Deposit', 'Visa •••• 4242', 500, 50000, ?, 'pending')`,
    [userPlainId, JSON.stringify({ method: "card", referenceId: "CRD-TEST01", amount: 500 })]
  );
  const cd = await db.execute(
    `INSERT INTO card_deposits
       (user_id, user_email, user_name, reference_id, amount, amount_cents, cardholder_name, card_brand, card_last4, masked_pan,
        exp_month, exp_year, card_fingerprint, billing_address, billing_city, billing_state, billing_zip, billing_country, status, admin_request_id)
     VALUES (?, 'plain@wave.test', 'Plain User', 'CRD-TEST01', 500, 50000, 'Plain User', 'Visa', '4242', '•••• •••• •••• 4242',
             '12', '28', 'fp_secret_hash', '123 Main St', 'New York', 'NY', '10001', 'US', 'pending', ?)`,
    [userPlainId, reqCard.lastInsertRowid]
  );
  await db.execute("UPDATE admin_requests SET card_deposit_id = ? WHERE id = ?", [cd.lastInsertRowid, reqCard.lastInsertRowid]);

  const txCrypto = await db.execute(
    `INSERT INTO transactions (user_id, type, symbol, amount, amount_cents, price, fee, fee_cents, total, total_cents, status, reference_id, source, coin_key, network, destination_address, metadata)
     VALUES (?, 'deposit', 'USD', 1200, 120000, 1, 0, 0, 1200, 120000, 'completed', 'DEP-CR01', 'crypto', 'USDT_TRC20', 'TRC20', 'TDestAddr', ?)`,
    [userPlainId, JSON.stringify({ txReference: "0xabc123hash", coin: "USDT", network: "TRC20" })]
  );
  await db.execute(
    `INSERT INTO admin_requests (user_id, user_email, user_name, type, title, details, amount, amount_cents, payload, status)
     VALUES (?, 'plain@wave.test', 'Plain User', 'deposit', 'Crypto Deposit', 'USDT', 1200, 120000, ?, 'approved')`,
    [userPlainId, JSON.stringify({ method: "crypto", transactionId: txCrypto.lastInsertRowid, coin: "USDT", coinKey: "USDT_TRC20", network: "TRC20", reference: "0xabc123hash" })]
  );

  await db.execute(
    `INSERT INTO admin_requests (user_id, user_email, user_name, type, title, details, amount, amount_cents, payload, status)
     VALUES (?, 'plain@wave.test', 'Plain User', 'deposit', 'Rejected Card', 'Declined', 250, 25000, ?, 'rejected')`,
    [userPlainId, JSON.stringify({ method: "card", cardBrand: "Mastercard", cardLast4: "5555" })]
  );

  const forbidden = await api("/api/admin/deposits", userPlainToken);
  assert.equal(forbidden.status, 403);

  const res = await api("/api/admin/deposits", ownerToken);
  assert.equal(res.status, 200);
  const data = await res.json();

  assert.deepEqual(data.summary, {
    pending: 1,
    approved: 1,
    rejected: 1,
    cardCount: 2,
    cryptoCount: 1,
    totalPendingUsd: 500,
    totalApprovedUsd: 1200,
  });

  const cardRow = data.deposits.find((d) => d.reference_id === "CRD-TEST01");
  assert.ok(cardRow);
  assert.equal(cardRow.card_brand, "Visa");
  assert.equal(cardRow.card_last4, "4242");
  assert.equal(cardRow.billing_summary, "123 Main St, New York, NY, 10001, US");
  assert.equal(cardRow.card_number, undefined);
  assert.equal(cardRow.cvv, undefined);
  assert.equal(cardRow.card_fingerprint, undefined);

  const cryptoRow = data.deposits.find((d) => d.method === "crypto");
  assert.ok(cryptoRow);
  assert.equal(cryptoRow.network, "TRC20");
  assert.equal(cryptoRow.coin_key, "USDT_TRC20");
  assert.equal(cryptoRow.tx_hash, "0xabc123hash");
  assert.equal(cryptoRow.tx_status, "completed");
});

test("3. VIP memberships, approval/rejection, real weekly digest scoping, trade VIP metadata, and deletion cleanup", async () => {
  // Invalid tier rejected
  const bad = await api("/api/requests/vip-membership", userMonthlyToken, {
    method: "POST",
    body: JSON.stringify({ tier: "diamond" }),
  });
  assert.equal(bad.status, 400);

  // Request monthly + lifetime
  const reqM = await api("/api/requests/vip-membership", userMonthlyToken, {
    method: "POST",
    body: JSON.stringify({ tier: "monthly" }),
  });
  assert.equal(reqM.status, 201);
  const reqMData = await reqM.json();

  const reqL = await api("/api/requests/vip-membership", userLifetimeToken, {
    method: "POST",
    body: JSON.stringify({ tier: "lifetime" }),
  });
  assert.equal(reqL.status, 201);
  const reqLData = await reqL.json();

  // Request rejected for plain user
  const reqRej = await (await api("/api/requests/vip-membership", userPlainToken, {
    method: "POST",
    body: JSON.stringify({ tier: "monthly" }),
  })).json();
  const rejectRes = await api(`/api/admin/requests/${reqRej.requestId}`, ownerToken, {
    method: "PATCH",
    body: JSON.stringify({ action: "reject", note: "Review declined" }),
  });
  assert.equal(rejectRes.status, 200);
  const rejectedRow = await db.queryOne("SELECT status FROM vip_memberships WHERE user_id = ?", [userPlainId]);
  assert.equal(rejectedRow.status, "revoked");

  // Pending user sees standard fee & no digests
  const pendingVip = await (await api("/api/account/vip", userMonthlyToken)).json();
  assert.equal(pendingVip.membership.status, "pending");
  assert.equal(pendingVip.withdrawalFeePct, 1.5);
  assert.equal(pendingVip.standardWithdrawalFeePct, 1.5);
  assert.equal(pendingVip.digests.length, 0);

  // Approve monthly & lifetime
  assert.equal((await api(`/api/admin/requests/${reqMData.requestId}`, ownerToken, {
    method: "PATCH",
    body: JSON.stringify({ action: "approve" }),
  })).status, 200);
  assert.equal((await api(`/api/admin/requests/${reqLData.requestId}`, ownerToken, {
    method: "PATCH",
    body: JSON.stringify({ action: "approve" }),
  })).status, 200);

  // Real metrics exclude zero-price crypto and cap each list to 5
  const metrics = await computeWeeklyMarketMetrics();
  assert.equal(metrics.topCrypto.length, 5);
  assert.ok(!metrics.topCrypto.some((c) => c.symbol === "ZERO"));
  assert.equal(metrics.topCrypto[0].symbol, "SOL");
  assert.equal(metrics.topStocks.length, 5);
  assert.equal(metrics.topStocks[0].symbol, "NVDA");
  assert.equal(metrics.topStrategies.length, 4);

  // Admin VIP list & digest send (all -> 2 recipients, lifetime -> 1 recipient)
  const adminVipRes = await api("/api/admin/vip", ownerToken);
  assert.equal(adminVipRes.status, 200);
  const adminVip = await adminVipRes.json();
  assert.equal(adminVip.summary.activeCount, 2);
  assert.equal(adminVip.summary.monthlyCount, 1);
  assert.equal(adminVip.summary.lifetimeCount, 1);
  assert.equal(adminVip.summary.revokedCount, 1);

  const sendAll = await api("/api/admin/vip/send-digest", ownerToken, {
    method: "POST",
    body: JSON.stringify({ tierScope: "all" }),
  });
  assert.equal(sendAll.status, 201);
  const allDigest = await sendAll.json();
  assert.equal(allDigest.sentCount, 2);

  const sendLife = await sendWeeklyVipDigest({ tierScope: "lifetime" });
  assert.equal(sendLife.sentCount, 1);

  // Monthly sees only 'all' digest; lifetime sees both
  const mVip = await (await api("/api/account/vip", userMonthlyToken)).json();
  assert.equal(mVip.withdrawalFeePct, 1.0);
  assert.equal(mVip.digests.length, 1);
  assert.equal(mVip.digests[0].tierScope, "all");

  const lVip = await (await api("/api/account/vip", userLifetimeToken)).json();
  assert.equal(lVip.withdrawalFeePct, 0);
  assert.equal(lVip.digests.length, 2);

  // Private site_updates created for each recipient
  const mUpdates = await db.queryAll("SELECT id FROM site_updates WHERE target_user_id = ?", [userMonthlyId]);
  const lUpdates = await db.queryAll("SELECT id FROM site_updates WHERE target_user_id = ?", [userLifetimeId]);
  assert.equal(mUpdates.length, 1);
  assert.equal(lUpdates.length, 2);

  // Withdraw endpoint returns vipTier/vipWithdrawalFeePct cleanly while preserving exact debit math
  const wdRes = await api("/api/trades", userLifetimeToken, {
    method: "POST",
    body: JSON.stringify({ type: "withdraw", amount: 100, turnstileToken: "ok" }),
  });
  assert.equal(wdRes.status, 202);
  const wdData = await wdRes.json();
  assert.equal(wdData.vipTier, "lifetime");
  assert.equal(wdData.vipWithdrawalFeePct, 0);
  const wdTx = await db.queryOne("SELECT amount_cents, fee_cents, total_cents FROM transactions WHERE id = ?", [wdData.transactionId]);
  assert.equal(Number(wdTx.amount_cents), 10000);
  assert.equal(Number(wdTx.fee_cents), 50); // existing 0.5% debit math preserved
  assert.equal(Number(wdTx.total_cents), 10050);

  // Account deletion cleans up vip_memberships
  const delReq = await (await api("/api/requests/account-deletion", userPlainToken, {
    method: "POST",
    body: JSON.stringify({ confirm: "DELETE" }),
  })).json();
  assert.equal((await api(`/api/admin/requests/${delReq.requestId}`, ownerToken, {
    method: "PATCH",
    body: JSON.stringify({ action: "approve" }),
  })).status, 200);
  assert.equal(await db.queryOne("SELECT id FROM vip_memberships WHERE user_id = ?", [userPlainId]), null);
  assert.equal(await db.queryOne("SELECT id FROM users WHERE id = ?", [userPlainId]), null);
});

test("4. GET /api/strategies/:id returns full profile + default avatar backfill works", async () => {
  // Verify seeded avatars
  const list = await (await api("/api/strategies", userMonthlyToken)).json();
  assert.equal(list.strategies.length, 4);
  const expectedAvatars = new Map([
    ["Wave Apex Momentum", "/assets/strategies/apex.png"],
    ["Wave Core Blue-Chip", "/assets/strategies/bluechip.png"],
    ["Wave Solstice Swing", "/assets/strategies/solstice.png"],
    ["Wave Defensive Hedge", "/assets/strategies/defensive.png"],
  ]);
  for (const s of list.strategies) {
    assert.equal(s.avatarUrl, expectedAvatars.get(s.name));
  }

  // Simulate legacy NULL avatar_url and confirm initSchema backfills it
  const apex = list.strategies.find((s) => s.name === "Wave Apex Momentum");
  await db.execute("UPDATE strategies SET avatar_url = NULL WHERE id = ?", [apex.id]);
  await db.initSchema();
  const apexAfter = await db.queryOne("SELECT avatar_url FROM strategies WHERE id = ?", [apex.id]);
  assert.equal(apexAfter.avatar_url, "/assets/strategies/apex.png");

  // Seed 55 trades to verify GET /api/strategies/:id caps recentTrades to 50
  for (let i = 0; i < 55; i += 1) {
    await db.execute(
      "INSERT INTO strategy_trades (strategy_id, symbol, side, amount, price, admin_id) VALUES (?, 'BTC', ?, 0.01, ?, ?)",
      [apex.id, i % 2 === 0 ? "buy" : "sell", 60000 + i * 100, ownerId]
    );
  }
  await api(`/api/strategies/${apex.id}/follow`, userMonthlyToken, { method: "POST" });
  await api(`/api/strategies/${apex.id}/like`, userMonthlyToken, { method: "POST" });

  const profRes = await api(`/api/strategies/${apex.id}`, userMonthlyToken);
  assert.equal(profRes.status, 200);
  const prof = await profRes.json();

  assert.equal(prof.id, apex.id);
  assert.equal(prof.name, "Wave Apex Momentum");
  assert.equal(prof.avatarUrl, "/assets/strategies/apex.png");
  assert.equal(prof.traderHandle, "@wave_apex");
  assert.equal(prof.tradeCount, 55);
  assert.equal(prof.recentTrades.length, 50);
  assert.equal(prof.isFollowing, true);
  assert.equal(prof.isLiked, true);
  assert.equal(prof.socialFollowerCount, 1);
  assert.equal(prof.likeCount, 1);
  assert.equal(typeof prof.winRate, "number");
  assert.equal(typeof prof.roi30d, "number");
  assert.equal(typeof prof.maxDrawdownPct, "number");
  assert.equal(typeof prof.totalAumUsd, "number");
  assert.ok(Array.isArray(prof.equityCurve) && prof.equityCurve.length > 0);

  // Non-numeric and missing IDs return 400 and 404
  assert.equal((await api("/api/strategies/notanid", userMonthlyToken)).status, 400);
  assert.equal((await api("/api/strategies/999999", userMonthlyToken)).status, 404);
});

test("5. session deduplication: repeated logins yield 1 row, distinct devices stay separate, DELETE ends target device only", async () => {
  const bcrypt = require("bcryptjs");
  const passHash = await bcrypt.hash("Passw0rd!123", 4);

  const u1 = await db.execute(
    "INSERT INTO users (email,password_hash,name,email_verified,role,cash_balance,cash_balance_cents) VALUES ('dedup1@wave.test',?,'Dedup One',1,'user',1000,100000)",
    [passHash]
  );
  const u1Id = Number(u1.lastInsertRowid);

  const u2 = await db.execute(
    "INSERT INTO users (email,password_hash,name,email_verified,role,cash_balance,cash_balance_cents) VALUES ('dedup2@wave.test',?,'Dedup Two',1,'user',1000,100000)",
    [passHash]
  );
  const u2Id = Number(u2.lastInsertRowid);

  const winChromeUa = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
  const iphoneSafariUa = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
  const devACookie = `wave_device_id=${"a".repeat(48)}`;
  const devBCookie = `wave_device_id=${"b".repeat(48)}`;

  // 1a) Login 3 times with SAME wave_device_id cookie -> only 1 active row
  let lastA = null;
  for (let i = 0; i < 3; i += 1) {
    const res = await api("/api/auth/login", null, {
      method: "POST",
      headers: { "user-agent": winChromeUa, cookie: devACookie },
      body: JSON.stringify({ email: "dedup1@wave.test", password: "Passw0rd!123" }),
    });
    assert.equal(res.status, 200);
    lastA = await res.json();
  }
  const activeA1 = await db.queryAll("SELECT id, device, logout_at FROM sessions WHERE user_id = ? AND logout_at IS NULL", [u1Id]);
  assert.equal(activeA1.length, 1, "3 logins with same device cookie must keep only 1 active session row");
  const listA1 = await (await api("/api/auth/sessions", lastA.accessToken)).json();
  assert.equal(listA1.sessions.length, 1);
  assert.equal(listA1.sessions[0].current, true);
  assert.equal(listA1.sessions[0].device, "Chrome on Windows");
  assert.ok(listA1.sessions[0].loginAt);
  assert.equal(listA1.sessions[0].login_at, listA1.sessions[0].loginAt);
  assert.equal(listA1.sessions[0].ip, "127.0.0.1");
  const refreshCountA1 = await db.queryOne("SELECT COUNT(*) AS c FROM refresh_tokens WHERE user_id = ?", [u1Id]);
  assert.equal(Number(refreshCountA1.c), 1, "superseded refresh tokens must be deleted");

  // 2a) Second distinct device (different cookie + UA) -> 2 active rows
  const resB = await api("/api/auth/login", null, {
    method: "POST",
    headers: { "user-agent": iphoneSafariUa, cookie: devBCookie },
    body: JSON.stringify({ email: "dedup1@wave.test", password: "Passw0rd!123" }),
  });
  assert.equal(resB.status, 200);
  const dataB = await resB.json();
  const listBoth = await (await api("/api/auth/sessions", dataB.accessToken)).json();
  assert.equal(listBoth.sessions.length, 2, "distinct second device must stay visible alongside first");
  const firstRow = listBoth.sessions.find((s) => s.device === "Chrome on Windows");
  const secondRow = listBoth.sessions.find((s) => s.device === "Safari on iPhone");
  assert.ok(firstRow && secondRow);
  assert.equal(secondRow.current, true);

  // 3a) Legacy duplicate active row for device A + DELETE /sessions/:id ends ALL rows for device A without touching device B
  await db.execute(
    "INSERT INTO sessions (user_id, device, ip, device_id) VALUES (?, 'Chrome on Windows', '127.0.0.1', ?)",
    [u1Id, "a".repeat(48)]
  );
  const delA = await api(`/api/auth/sessions/${firstRow.id}`, dataB.accessToken, { method: "DELETE" });
  assert.equal(delA.status, 200);
  const listAfterDel = await (await api("/api/auth/sessions", dataB.accessToken)).json();
  assert.equal(listAfterDel.sessions.length, 1);
  assert.equal(listAfterDel.sessions[0].id, secondRow.id);
  assert.equal(listAfterDel.sessions[0].current, true);
  assert.equal((await api("/api/auth/me", lastA.accessToken)).status, 401);
  assert.equal((await api("/api/auth/me", dataB.accessToken)).status, 200);

  // 1b) Login 3 times WITHOUT cookie/deviceId but same User-Agent + IP -> only 1 active row
  let lastNoCookie = null;
  for (let i = 0; i < 3; i += 1) {
    const res = await api("/api/auth/login", null, {
      method: "POST",
      headers: { "user-agent": winChromeUa },
      body: JSON.stringify({ email: "dedup2@wave.test", password: "Passw0rd!123" }),
    });
    assert.equal(res.status, 200);
    lastNoCookie = await res.json();
  }
  const activeU2 = await db.queryAll("SELECT id FROM sessions WHERE user_id = ? AND logout_at IS NULL", [u2Id]);
  assert.equal(activeU2.length, 1, "3 cookie-less logins from same UA+IP must supersede prior active rows");
  const listU2 = await (await api("/api/auth/sessions", lastNoCookie.accessToken)).json();
  assert.equal(listU2.sessions.length, 1);
  assert.equal(listU2.sessions[0].current, true);

  // 2b) Second distinct device without cookie (Safari/iPhone) -> 2 active rows
  const resU2B = await api("/api/auth/login", null, {
    method: "POST",
    headers: { "user-agent": iphoneSafariUa },
    body: JSON.stringify({ email: "dedup2@wave.test", password: "Passw0rd!123" }),
  });
  assert.equal(resU2B.status, 200);
  const dataU2B = await resU2B.json();
  const listU2Both = await (await api("/api/auth/sessions", dataU2B.accessToken)).json();
  assert.equal(listU2Both.sessions.length, 2, "distinct UA without cookie must remain separate");

  // Smoke-check read-time dedup when legacy duplicate rows already exist in DB
  await db.execute(
    "INSERT INTO sessions (user_id, device, ip, device_id, login_at) VALUES (?, 'Chrome on Windows', '127.0.0.1', ?, '2026-01-01 00:00:00')",
    [u2Id, "c".repeat(48)]
  );
  await db.execute(
    "INSERT INTO sessions (user_id, device, ip, device_id, login_at) VALUES (?, 'Chrome on Windows', '127.0.0.1', ?, '2026-01-02 00:00:00')",
    [u2Id, "c".repeat(48)]
  );
  const dedupRead = await (await api("/api/auth/sessions", dataU2B.accessToken)).json();
  const cRows = dedupRead.sessions.filter((s) => s.device === "Chrome on Windows" && s.sessionCount === 2);
  assert.equal(cRows.length, 1, "read-time dedup must collapse duplicate active rows sharing device_id");
});

test("6. batched valuation & parallelized endpoints preserve response contracts", async () => {
  await db.execute(
    "INSERT INTO portfolios (user_id, type, cash_balance, cash_balance_cents) VALUES (?, 'managed', 500, 50000)",
    [userMonthlyId]
  );
  const [adminStrats, adminManaged, adminSummary, myStrats, myManaged, tier, analytics, history, portfolio] = await Promise.all([
    api("/api/admin/strategies", ownerToken),
    api("/api/admin/managed", ownerToken),
    api("/api/admin/summary", ownerToken),
    api("/api/strategies/my", userMonthlyToken),
    api("/api/managed/my", userMonthlyToken),
    api("/api/account/tier", userMonthlyToken),
    api("/api/account/wallet-analytics", userMonthlyToken),
    api("/api/account/balance-history", userMonthlyToken),
    api("/api/portfolio", userMonthlyToken),
  ]);
  for (const r of [adminStrats, adminManaged, adminSummary, myStrats, myManaged, tier, analytics, history, portfolio]) {
    assert.equal(r.status, 200);
  }
  const managedJson = await myManaged.json();
  assert.equal(managedJson.portfolios.length, 1);
  assert.equal(managedJson.portfolios[0].totalValue, 500);
  const adminManagedJson = await adminManaged.json();
  assert.ok(adminManagedJson.accounts.length >= 1);
  const adminStratsJson = await adminStrats.json();
  assert.equal(adminStratsJson.strategies.length, 4);
  const analyticsJson = await analytics.json();
  assert.equal(typeof analyticsJson.netFlow, "number");
  assert.equal(typeof analyticsJson.depositCount, "number");
});

test("7. AI-Simplified Market Briefings Engine: 4 live tools, digest payload & HTML, VIP & admin ask endpoints", async () => {
  // Verify tool registry exports all 4 tools
  const toolNames = BRIEFING_TOOLS.map((t) => t.name).sort();
  assert.deepEqual(toolNames, [
    "get_active_strategies",
    "get_asset_history",
    "get_market_summary_stats",
    "get_top_market_movers",
  ]);
  await assert.rejects(() => executeBriefingTool("nonexistent_tool", {}), /Unknown briefing tool/);

  // Seed 28 BTC price_history points within the last 24h + 1 old point beyond 1M
  for (let i = 0; i < 28; i += 1) {
    const minsAgo = (28 - i) * 15;
    await db.execute(
      "INSERT INTO price_history (symbol, price, change_24h, recorded_at) VALUES ('BTC', ?, 2.5, datetime('now', ?))",
      [66000 + i * 100, `-${minsAgo} minutes`]
    );
  }
  await db.execute(
    "INSERT INTO price_history (symbol, price, change_24h, recorded_at) VALUES ('BTC', 12000, -1.0, datetime('now', '-45 days'))"
  );

  // Tool 1: get_top_market_movers (crypto & stock, excludes ZERO)
  const cryptoMovers = await executeBriefingTool("get_top_market_movers", { assetType: "crypto", limit: 3 });
  assert.equal(cryptoMovers.length, 3);
  assert.equal(cryptoMovers[0].symbol, "SOL");
  assert.equal(cryptoMovers[0].assetType, "crypto");
  assert.ok(!cryptoMovers.some((m) => m.symbol === "ZERO"));
  const stockMovers = await executeBriefingTool("get_top_market_movers", { assetType: "stock", limit: 4 });
  assert.equal(stockMovers.length, 4);
  assert.equal(stockMovers[0].symbol, "NVDA");
  assert.equal(stockMovers[0].assetType, "stock");

  // Tool 2: get_asset_history (downsamples to <= 20, excludes 45d-old row, falls back to spot for <2 points)
  const btcHist = await executeBriefingTool("get_asset_history", { symbol: "btc", range: "1W" });
  assert.equal(btcHist.symbol, "BTC");
  assert.equal(btcHist.source, "price_history");
  assert.equal(btcHist.points.length, 20);
  assert.equal(btcHist.points[0].price, 66000);
  assert.equal(btcHist.points[19].price, 68700);
  const solSpot = await executeBriefingTool("get_asset_history", { symbol: "SOL", range: "1D" });
  assert.equal(solSpot.source, "price_cache_spot");
  assert.equal(solSpot.points.length, 1);
  assert.equal(solSpot.points[0].price, 180);

  // Tool 3: get_active_strategies
  const activeStrats = await executeBriefingTool("get_active_strategies", { limit: 5 });
  assert.ok(activeStrats.length >= 1);
  assert.equal(typeof activeStrats[0].followerCount, "number");
  assert.equal(typeof activeStrats[0].tradeCount, "number");
  assert.ok("riskLevel" in activeStrats[0]);
  assert.ok("assetFocus" in activeStrats[0]);
  assert.ok("traderHandle" in activeStrats[0]);
  assert.ok("avatarUrl" in activeStrats[0]);
  assert.ok("lastTradeAt" in activeStrats[0]);

  // Tool 4: get_market_summary_stats
  const stats = await executeBriefingTool("get_market_summary_stats");
  assert.equal(stats.trackedCount, 12); // ZERO excluded
  assert.equal(stats.cryptoCount, 6);
  assert.equal(stats.stockCount, 6);
  assert.equal(stats.greenCount, 9);
  assert.equal(stats.redCount, 3);
  assert.equal(stats.flatCount, 0);
  assert.equal(stats.greenPct, 75);
  assert.equal(stats.redPct, 25);
  assert.equal(stats.tone, "bullish");
  assert.equal(stats.label, "Mostly Up");

  // Send digest via admin endpoint and verify payload.aiBriefing + backward compatibility + zero em dashes
  const digestRes = await api("/api/admin/vip/send-digest", ownerToken, {
    method: "POST",
    body: JSON.stringify({ tierScope: "all" }),
  });
  assert.equal(digestRes.status, 201);
  const digestJson = await digestRes.json();
  assert.ok(digestJson.digestId);
  assert.ok(digestJson.aiBriefing);
  assert.ok(!digestJson.subject.includes("\u2014"));
  assert.ok(!digestJson.summary.includes("\u2014"));

  const stored = await db.queryOne("SELECT payload_json, subject, summary FROM vip_digests WHERE id = ?", [digestJson.digestId]);
  const storedPayload = JSON.parse(stored.payload_json);
  assert.ok(Array.isArray(storedPayload.topCrypto) && storedPayload.topCrypto.length === 5);
  assert.ok(Array.isArray(storedPayload.topStocks) && storedPayload.topStocks.length === 5);
  assert.ok(Array.isArray(storedPayload.topStrategies));
  assert.ok(storedPayload.aiBriefing);
  assert.equal(storedPayload.aiBriefing.provider, "tool-engine");
  assert.ok(storedPayload.aiBriefing.headline);
  assert.ok(storedPayload.aiBriefing.eli5Summary);
  assert.equal(storedPayload.aiBriefing.mood.tone, "bullish");
  assert.ok(Array.isArray(storedPayload.aiBriefing.charts.cryptoBarData));
  assert.ok(Array.isArray(storedPayload.aiBriefing.charts.stockBarData));
  assert.equal(storedPayload.aiBriefing.charts.breadthData.length, 3);
  assert.ok(Array.isArray(storedPayload.aiBriefing.charts.strategyActivity));
  assert.ok(storedPayload.aiBriefing.charts.sparklines.BTC.length === 20);
  assert.ok(Array.isArray(storedPayload.aiBriefing.toolsUsed) && storedPayload.aiBriefing.toolsUsed.length >= 4);

  // Verify Wave-branded email HTML has dark header + #39FF14 accent + crisp white body + zero em dashes
  const rendered = buildDigestContent(digestJson.metrics, "all", storedPayload.aiBriefing);
  assert.ok(rendered.html.includes("#0b0e0c"));
  assert.ok(rendered.html.includes("#39FF14"));
  assert.ok(rendered.html.includes("#ffffff"));
  assert.ok(rendered.html.includes("Mostly Up"));
  assert.ok(!rendered.html.includes("\u2014"));
  assert.ok(!rendered.subject.includes("\u2014"));
  assert.ok(!rendered.summary.includes("\u2014"));

  // Non-VIP and pending-VIP users rejected with 403 on POST /api/account/vip/ask
  const nonVipInsert = await db.execute(
    "INSERT INTO users (email,password_hash,name,email_verified,role) VALUES ('nonvip@wave.test','x','Non Vip',1,'user')"
  );
  const nonVipToken = signAccessToken(Number(nonVipInsert.lastInsertRowid));
  assert.equal(
    (await api("/api/account/vip/ask", nonVipToken, { method: "POST", body: JSON.stringify({ question: "Summary?" }) })).status,
    403
  );

  const pendingVipInsert = await db.execute(
    "INSERT INTO users (email,password_hash,name,email_verified,role) VALUES ('pendvip@wave.test','x','Pend Vip',1,'user')"
  );
  const pendingVipId = Number(pendingVipInsert.lastInsertRowid);
  await db.execute("INSERT INTO vip_memberships (user_id, tier, status) VALUES (?, 'monthly', 'pending')", [pendingVipId]);
  assert.equal(
    (await api("/api/account/vip/ask", signAccessToken(pendingVipId), { method: "POST", body: JSON.stringify({ question: "Summary?" }) })).status,
    403
  );

  // Active VIP works with custom question mentioning BTC + mode variations
  const vipAskRes = await api("/api/account/vip/ask", userMonthlyToken, {
    method: "POST",
    body: JSON.stringify({ question: "How is BTC doing today?", mode: "movers" }),
  });
  assert.equal(vipAskRes.status, 200);
  const vipAsk = await vipAskRes.json();
  assert.equal(vipAsk.answer, vipAsk.eli5Summary);
  assert.ok(vipAsk.headline.includes("BTC"));
  assert.ok(vipAsk.charts.sparklines.BTC.length === 20);
  assert.ok(vipAsk.toolsUsed.some((t) => t.name === "get_asset_history" && t.summary.includes("BTC")));
  assert.ok(!vipAsk.eli5Summary.includes("\u2014"));

  const copiersAsk = await (await api("/api/account/vip/ask", userLifetimeToken, {
    method: "POST",
    body: JSON.stringify({ mode: "copiers" }),
  })).json();
  assert.equal(copiersAsk.tierScope, "lifetime");
  assert.ok(copiersAsk.toolsUsed.some((t) => t.name === "get_active_strategies"));
  assert.ok(copiersAsk.charts.strategyActivity.length >= 1);

  // Admin ask rejects non-admin, rejects invalid tierScope, succeeds for owner
  assert.equal(
    (await api("/api/admin/vip/ask", userMonthlyToken, { method: "POST", body: JSON.stringify({ mode: "overview" }) })).status,
    403
  );
  assert.equal(
    (await api("/api/admin/vip/ask", ownerToken, { method: "POST", body: JSON.stringify({ tierScope: "platinum" }) })).status,
    400
  );
  const adminAskRes = await api("/api/admin/vip/ask", ownerToken, {
    method: "POST",
    body: JSON.stringify({ question: "Explain risk simply", mode: "risk", tierScope: "lifetime" }),
  });
  assert.equal(adminAskRes.status, 200);
  const adminAsk = await adminAskRes.json();
  assert.equal(adminAsk.tierScope, "lifetime");
  assert.equal(adminAsk.answer, adminAsk.eli5Summary);
  assert.ok(Array.isArray(adminAsk.keyTakeaways) && adminAsk.keyTakeaways.length > 0);
  assert.ok(Array.isArray(adminAsk.toolsUsed) && adminAsk.toolsUsed.length >= 4);
  assert.ok(adminAsk.disclaimer.includes("Past market movement does not guarantee future results."));
});
