const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wave-admin-wd-sess-bot-"));
const dbPath = path.join(dir, "test.db").replaceAll("\\", "/");
process.env.NODE_ENV = "test";
process.env.LIBSQL_URL = `file:${dbPath}`;
process.env.OWNER_EMAIL = "";
process.env.JWT_SECRET = "test-jwt-secret-minimum-32-characters-123";
process.env.SESSION_SECRET = "test-session-secret-minimum-32-chars-456";

const db = require("../db");
const { app } = require("../server");
const { signAccessToken, signRefreshToken } = require("../middleware/auth");
const { executeAutoTradeForStrategy } = require("../services/autoStrategyEngine");

let server;
let baseUrl;
let ownerId;
let ownerToken;
let userAId;
let userAToken;
let userBId;

before(async () => {
  await db.initSchema();
  await db.execute("PRAGMA foreign_keys = ON");

  const o = await db.execute(
    "INSERT INTO users (email,password_hash,name,email_verified,role) VALUES ('owner@wave.test','x','Owner',1,'owner')"
  );
  ownerId = Number(o.lastInsertRowid);
  ownerToken = signAccessToken(ownerId);

  const a = await db.execute(
    "INSERT INTO users (email,password_hash,name,email_verified,role,cash_balance,cash_balance_cents) VALUES ('alice@wave.test','x','Alice',1,'user',50,5000)"
  );
  userAId = Number(a.lastInsertRowid);
  userAToken = signAccessToken(userAId);

  const b = await db.execute(
    "INSERT INTO users (email,password_hash,name,email_verified,role,cash_balance,cash_balance_cents) VALUES ('bob@wave.test','x','Bob',1,'user',0,0)"
  );
  userBId = Number(b.lastInsertRowid);

  // Ensure both crypto and stock rows exist with positive prices
  await db.execute(
    `INSERT INTO price_cache (symbol, price, change_24h, asset_type)
     VALUES ('BTC', 65000, 3.2, 'crypto'), ('ETH', 3200, 1.4, 'crypto'), ('AAPL', 210, 0.8, 'stock')
     ON CONFLICT(symbol) DO UPDATE SET price=excluded.price, change_24h=excluded.change_24h, asset_type=excluded.asset_type`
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
  await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

async function api(pathname, token, opts = {}) {
  const headers = { "content-type": "application/json", ...(opts.headers || {}) };
  if (token) headers.authorization = `Bearer ${token}`;
  return fetch(`${baseUrl}${pathname}`, { ...opts, headers });
}

test("ended session disappears from GET /api/auth/sessions and its refresh token is deleted", async () => {
  const s1 = await db.execute(
    "INSERT INTO sessions (user_id, device, ip) VALUES (?, 'Desktop · Chrome on Windows', '127.0.0.1')",
    [userAId]
  );
  const s2 = await db.execute(
    "INSERT INTO sessions (user_id, device, ip) VALUES (?, 'Mobile · Safari on iOS', '127.0.0.1')",
    [userAId]
  );
  const sessionId1 = Number(s1.lastInsertRowid);
  const sessionId2 = Number(s2.lastInsertRowid);

  const access1 = signAccessToken(userAId, sessionId1);
  const access2 = signAccessToken(userAId, sessionId2);
  const refresh1 = await signRefreshToken(userAId, sessionId1);
  const refresh2 = await signRefreshToken(userAId, sessionId2);

  const listBefore = await (await api("/api/auth/sessions", access2)).json();
  assert.equal(listBefore.sessions.length, 2);
  assert.ok(listBefore.sessions.some(s => s.id === sessionId1));
  assert.ok(listBefore.sessions.some(s => s.id === sessionId2 && s.current === true));

  // End session 1 via DELETE /api/auth/sessions/:id
  const delRes = await api(`/api/auth/sessions/${sessionId1}`, access2, { method: "DELETE" });
  assert.equal(delRes.status, 200);

  // Ending an already-ended session returns 404
  const delAgain = await api(`/api/auth/sessions/${sessionId1}`, access2, { method: "DELETE" });
  assert.equal(delAgain.status, 404);

  // Only active session 2 remains in GET /api/auth/sessions
  const listAfter = await (await api("/api/auth/sessions", access2)).json();
  assert.equal(listAfter.sessions.length, 1);
  assert.equal(listAfter.sessions[0].id, sessionId2);

  // Session 1 marked logged out and its refresh token deleted; session 2 refresh token untouched
  const s1Row = await db.queryOne("SELECT logout_at FROM sessions WHERE id = ?", [sessionId1]);
  assert.ok(s1Row.logout_at, "logout_at should be set for ended session");
  const r1Row = await db.queryOne("SELECT id FROM refresh_tokens WHERE token = ?", [refresh1]);
  const r2Row = await db.queryOne("SELECT id FROM refresh_tokens WHERE token = ?", [refresh2]);
  assert.equal(r1Row, null, "refresh token for ended session should be deleted");
  assert.ok(r2Row, "refresh token for active session should still exist");

  // Ended session's access token is rejected
  const meWithEnded = await api("/api/auth/me", access1);
  assert.equal(meWithEnded.status, 401);

  // POST /api/auth/logout ends session 2 and deletes its refresh token
  const logoutRes = await api("/api/auth/logout", null, {
    method: "POST",
    body: JSON.stringify({ refreshToken: refresh2 }),
  });
  assert.equal(logoutRes.status, 200);
  const r2After = await db.queryOne("SELECT id FROM refresh_tokens WHERE token = ?", [refresh2]);
  const s2After = await db.queryOne("SELECT logout_at FROM sessions WHERE id = ?", [sessionId2]);
  assert.equal(r2After, null);
  assert.ok(s2After.logout_at);
});

test("GET /api/admin/withdrawals returns pending withdrawal summary and 24h lock info", async () => {
  const futureUtc = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString().slice(0, 19).replace("T", " ");
  const pastUtc = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString().slice(0, 19).replace("T", " ");

  const txLocked = await db.execute(
    `INSERT INTO transactions (user_id, type, symbol, amount, amount_cents, price, fee, fee_cents, total, total_cents, status, reference_id, coin_key, network, destination_address, release_eligible_at)
     VALUES (?, 'withdraw', 'USD', 200, 20000, 1, 1, 100, 201, 20100, 'awaiting_review', 'WD-LOCK1', 'USDT_TRC20', 'TRC20', 'TTestLockedAddr123', ?)`,
    [userAId, futureUtc]
  );
  const txReady = await db.execute(
    `INSERT INTO transactions (user_id, type, symbol, amount, amount_cents, price, fee, fee_cents, total, total_cents, status, reference_id, coin_key, network, destination_address, release_eligible_at)
     VALUES (?, 'withdraw', 'USD', 150, 15000, 1, 0.75, 75, 150.75, 15075, 'awaiting_review', 'WD-READY1', 'BTC', 'Bitcoin', 'bc1qreadyaddr', ?)`,
    [userAId, pastUtc]
  );
  const txApproved = await db.execute(
    `INSERT INTO transactions (user_id, type, symbol, amount, amount_cents, price, fee, fee_cents, total, total_cents, status, reference_id)
     VALUES (?, 'withdraw', 'USD', 300, 30000, 1, 1.5, 150, 301.5, 30150, 'completed', 'WD-APP1')`,
    [userAId]
  );
  const txRejected = await db.execute(
    `INSERT INTO transactions (user_id, type, symbol, amount, amount_cents, price, fee, fee_cents, total, total_cents, status, reference_id)
     VALUES (?, 'withdraw', 'USD', 50, 5000, 1, 0.25, 25, 50.25, 5025, 'rejected', 'WD-REJ1')`,
    [userAId]
  );

  await db.execute(
    `INSERT INTO admin_requests (user_id, user_email, user_name, type, title, details, amount, amount_cents, payload, status, available_at)
     VALUES (?, 'alice@wave.test', 'Alice', 'withdraw', 'Withdrawal — $200', '24h hold', 200, 20000, ?, 'pending', ?)`,
    [userAId, JSON.stringify({ transactionId: txLocked.lastInsertRowid, releaseEligibleAt: futureUtc }), futureUtc]
  );
  await db.execute(
    `INSERT INTO admin_requests (user_id, user_email, user_name, type, title, details, amount, amount_cents, payload, status, available_at)
     VALUES (?, 'alice@wave.test', 'Alice', 'withdraw', 'Withdrawal — $150', 'Ready', 150, 15000, ?, 'pending', ?)`,
    [userAId, JSON.stringify({ transactionId: txReady.lastInsertRowid, releaseEligibleAt: pastUtc }), pastUtc]
  );
  await db.execute(
    `INSERT INTO admin_requests (user_id, user_email, user_name, type, title, details, amount, amount_cents, payload, status)
     VALUES (?, 'alice@wave.test', 'Alice', 'withdraw', 'Withdrawal — $300', 'Approved', 300, 30000, ?, 'approved')`,
    [userAId, JSON.stringify({ transactionId: txApproved.lastInsertRowid })]
  );
  await db.execute(
    `INSERT INTO admin_requests (user_id, user_email, user_name, type, title, details, amount, amount_cents, payload, status)
     VALUES (?, 'alice@wave.test', 'Alice', 'withdraw', 'Withdrawal — $50', 'Rejected', 50, 5000, ?, 'rejected')`,
    [userAId, JSON.stringify({ transactionId: txRejected.lastInsertRowid })]
  );

  const forbidden = await api("/api/admin/withdrawals", userAToken);
  assert.equal(forbidden.status, 403);

  const res = await api("/api/admin/withdrawals", ownerToken);
  assert.equal(res.status, 200);
  const data = await res.json();

  assert.deepEqual(data.summary, {
    pending: 2,
    locked24h: 1,
    readyToApprove: 1,
    approved: 1,
    rejected: 1,
    totalPendingUsd: 350,
    totalApprovedUsd: 300,
  });

  const lockedRow = data.withdrawals.find(w => w.reference_id === "WD-LOCK1");
  assert.ok(lockedRow);
  assert.equal(lockedRow.destination_address, "TTestLockedAddr123");
  assert.equal(lockedRow.network, "TRC20");
  assert.equal(lockedRow.coin_key, "USDT_TRC20");
  assert.equal(lockedRow.tx_status, "awaiting_review");
  assert.equal(lockedRow.release_eligible_at, futureUtc);
  assert.equal(lockedRow.available_at, futureUtc);
  assert.equal(lockedRow.is_locked_24h, true);
  assert.ok(lockedRow.hold_remaining_ms > 0);

  const readyRow = data.withdrawals.find(w => w.reference_id === "WD-READY1");
  assert.ok(readyRow);
  assert.equal(readyRow.is_locked_24h, false);
  assert.equal(readyRow.hold_remaining_ms, 0);
});

test("POST /api/admin/managed/:portfolioId/withdraw handles user_cash, external, and rejects overdrafts", async () => {
  const created = await db.execute(
    "INSERT INTO portfolios (user_id, type, cash_balance, cash_balance_cents) VALUES (?, 'managed', 1000, 100000)",
    [userAId]
  );
  const portfolioId = Number(created.lastInsertRowid);

  // Withdraw to user_cash: $1,000 -> $750 managed, $50 -> $300 main cash
  const resUserCash = await api(`/api/admin/managed/${portfolioId}/withdraw`, ownerToken, {
    method: "POST",
    body: JSON.stringify({ amount: 250, destination: "user_cash", reason: "Rebalance payout" }),
  });
  assert.equal(resUserCash.status, 200);
  const data1 = await resUserCash.json();
  assert.equal(data1.cashBalance, 750);
  assert.equal(data1.mainCashBalance, 300);

  const transferRow = await db.queryOne(
    "SELECT direction, status, amount_cents FROM internal_transfers WHERE portfolio_id = ? AND reference_id = ?",
    [portfolioId, data1.referenceId]
  );
  assert.ok(transferRow);
  assert.equal(transferRow.direction, "from_portfolio");
  assert.equal(transferRow.status, "completed");
  assert.equal(Number(transferRow.amount_cents), 25000);

  const actionRow = await db.queryOne(
    "SELECT action, target_user_id FROM admin_actions WHERE action = 'withdraw_managed_account' AND target_user_id = ? ORDER BY id DESC LIMIT 1",
    [userAId]
  );
  assert.ok(actionRow);

  const activityRow = await db.queryOne(
    "SELECT type, amount_cents FROM activity_log WHERE user_id = ? AND type = 'managed_withdraw' ORDER BY id DESC LIMIT 1",
    [userAId]
  );
  assert.ok(activityRow);
  assert.equal(Number(activityRow.amount_cents), 25000);

  // Withdraw externally: $750 -> $600 managed, main cash remains $300
  const resExternal = await api(`/api/admin/managed/${portfolioId}/withdraw`, ownerToken, {
    method: "POST",
    body: JSON.stringify({ amount: 150, destination: "external", reason: "External wire" }),
  });
  assert.equal(resExternal.status, 200);
  const data2 = await resExternal.json();
  assert.equal(data2.cashBalance, 600);
  assert.equal(data2.mainCashBalance, 300);

  const extTransferCount = await db.queryOne(
    "SELECT COUNT(*) AS c FROM internal_transfers WHERE portfolio_id = ? AND reference_id = ?",
    [portfolioId, data2.referenceId]
  );
  assert.equal(Number(extTransferCount.c), 0);

  // Overdraft rejected with 400 and balances unchanged
  const resOverdraft = await api(`/api/admin/managed/${portfolioId}/withdraw`, ownerToken, {
    method: "POST",
    body: JSON.stringify({ amount: 700, destination: "user_cash" }),
  });
  assert.equal(resOverdraft.status, 400);

  const pfAfter = await db.queryOne("SELECT cash_balance_cents FROM portfolios WHERE id = ?", [portfolioId]);
  const userAfter = await db.queryOne("SELECT cash_balance_cents FROM users WHERE id = ?", [userAId]);
  assert.equal(Number(pfAfter.cash_balance_cents), 60000);
  assert.equal(Number(userAfter.cash_balance_cents), 30000);

  // Invalid destination and missing managed portfolio
  const badDest = await api(`/api/admin/managed/${portfolioId}/withdraw`, ownerToken, {
    method: "POST",
    body: JSON.stringify({ amount: 10, destination: "wire" }),
  });
  assert.equal(badDest.status, 400);

  const missingPf = await api("/api/admin/managed/999999/withdraw", ownerToken, {
    method: "POST",
    body: JSON.stringify({ amount: 10, destination: "user_cash" }),
  });
  assert.equal(missingPf.status, 404);
});

test("executeAutoTradeForStrategy logs a real trade and mirrors only to active copiers", async () => {
  // Confirm 4 original Wave strategies were seeded safely with auto_trade_enabled=0 and empty equityCurve
  const initialList = await (await api("/api/strategies", userAToken)).json();
  assert.equal(initialList.strategies.length, 4);
  for (const s of initialList.strategies) {
    assert.equal(s.autoTradeEnabled, false);
    assert.deepEqual(s.equityCurve, []);
  }

  const cryptoStrategy = initialList.strategies.find(s => s.name === "Wave Apex Momentum");
  assert.ok(cryptoStrategy);

  // Fund strategy portfolio with $10,000 and enable auto-trading via admin API
  const fundRes = await api(`/api/admin/strategies/${cryptoStrategy.id}/fund`, ownerToken, {
    method: "POST",
    body: JSON.stringify({ amount: 10000 }),
  });
  assert.equal(fundRes.status, 200);

  const patchRes = await api(`/api/admin/strategies/${cryptoStrategy.id}`, ownerToken, {
    method: "PATCH",
    body: JSON.stringify({ autoTradeEnabled: true, autoIntervalMinutes: 10, autoTradeProfile: "momentum" }),
  });
  assert.equal(patchRes.status, 200);
  const patched = await patchRes.json();
  assert.equal(patched.strategy.autoTradeEnabled, true);
  assert.equal(patched.strategy.autoIntervalMinutes, 10);
  assert.equal(patched.strategy.autoTradeProfile, "momentum");

  // Active copier (Alice) and paused copier (Bob)
  const activeCopier = await db.execute(
    "INSERT INTO portfolios (user_id, type, strategy_id, cash_balance, cash_balance_cents, mirror_paused) VALUES (?, 'copier', ?, 2000, 200000, 0)",
    [userAId, cryptoStrategy.id]
  );
  const pausedCopier = await db.execute(
    "INSERT INTO portfolios (user_id, type, strategy_id, cash_balance, cash_balance_cents, mirror_paused) VALUES (?, 'copier', ?, 2000, 200000, 1)",
    [userBId, cryptoStrategy.id]
  );
  const activeCopierId = Number(activeCopier.lastInsertRowid);
  const pausedCopierId = Number(pausedCopier.lastInsertRowid);

  // Execute one automated trade
  const result = await executeAutoTradeForStrategy(cryptoStrategy.id, { adminId: ownerId });
  assert.equal(result.skipped, false);
  assert.equal(result.side, "buy");
  const pickedPriceRow = await db.queryOne("SELECT asset_type, price FROM price_cache WHERE symbol = ?", [result.symbol]);
  assert.ok(pickedPriceRow && Number(pickedPriceRow.price) > 0, `Picked symbol ${result.symbol} must exist with positive price`);
  assert.equal(pickedPriceRow.asset_type, "crypto", `Crypto Spot strategy should pick crypto symbol, got ${result.symbol} (${pickedPriceRow.asset_type})`);
  assert.equal(result.mirrored, 1);
  assert.equal(result.skippedMirrors, 1);

  // Verify strategy_trades row & last_auto_trade_at
  const tradeRow = await db.queryOne("SELECT * FROM strategy_trades WHERE id = ?", [result.tradeId]);
  assert.ok(tradeRow);
  assert.equal(tradeRow.symbol, result.symbol);
  assert.equal(tradeRow.side, "buy");

  const stratRow = await db.queryOne("SELECT last_auto_trade_at FROM strategies WHERE id = ?", [cryptoStrategy.id]);
  assert.ok(stratRow.last_auto_trade_at);

  // Active copier cash was deducted and holding added
  const activePfAfter = await db.queryOne("SELECT cash_balance_cents FROM portfolios WHERE id = ?", [activeCopierId]);
  assert.ok(Number(activePfAfter.cash_balance_cents) < 200000, "Active copier cash should decrease on buy");
  const activeHolding = await db.queryOne(
    "SELECT amount FROM portfolio_holdings WHERE portfolio_id = ? AND symbol = ?",
    [activeCopierId, result.symbol]
  );
  assert.ok(activeHolding && Number(activeHolding.amount) > 0);
  const mirrorRow = await db.queryOne(
    "SELECT id FROM strategy_trade_mirrors WHERE strategy_trade_id = ? AND portfolio_id = ?",
    [result.tradeId, activeCopierId]
  );
  assert.ok(mirrorRow);

  // Paused copier was untouched
  const pausedPfAfter = await db.queryOne("SELECT cash_balance_cents FROM portfolios WHERE id = ?", [pausedCopierId]);
  assert.equal(Number(pausedPfAfter.cash_balance_cents), 200000);
  const pausedHolding = await db.queryOne(
    "SELECT amount FROM portfolio_holdings WHERE portfolio_id = ? AND symbol = ?",
    [pausedCopierId, result.symbol]
  );
  assert.equal(pausedHolding, null);
  const pausedJob = await db.queryOne(
    "SELECT status FROM strategy_mirror_jobs WHERE strategy_trade_id = ? AND portfolio_id = ?",
    [result.tradeId, pausedCopierId]
  );
  assert.equal(pausedJob.status, "skipped");

  // GET /api/strategies now includes real equityCurve & auto-trade fields
  const afterList = await (await api("/api/strategies", userAToken)).json();
  const updatedStrat = afterList.strategies.find(s => s.id === cryptoStrategy.id);
  assert.equal(updatedStrat.autoTradeEnabled, true);
  assert.equal(updatedStrat.autoIntervalMinutes, 10);
  assert.ok(updatedStrat.lastAutoTradeAt);
  assert.ok(Array.isArray(updatedStrat.equityCurve) && updatedStrat.equityCurve.length >= 1);
  assert.equal(updatedStrat.equityCurve[0].v, 100);

  // Admin manual trigger endpoint works
  const triggerRes = await api(`/api/admin/strategies/${cryptoStrategy.id}/auto-trade-now`, ownerToken, {
    method: "POST",
  });
  assert.equal(triggerRes.status, 201);
  const triggerData = await triggerRes.json();
  assert.equal(triggerData.skipped, false);
  assert.ok(triggerData.tradeId > result.tradeId);
});

test("GET /api/prices/fx excludes NGN and returns USD/EUR/GBP", async () => {
  const originalFetch = global.fetch;
  global.fetch = async (url, init) => {
    if (String(url).includes("open.er-api.com")) {
      return new Response(
        JSON.stringify({
          rates: { USD: 1, EUR: 0.92, GBP: 0.79, NGN: 1550 },
          time_last_update_utc: "2026-01-01T00:00:00Z",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return originalFetch(url, init);
  };
  try {
    const res = await api("/api/prices/fx");
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.base, "USD");
    assert.deepEqual(data.rates, { USD: 1, EUR: 0.92, GBP: 0.79 });
    assert.equal("NGN" in data.rates, false);
  } finally {
    global.fetch = originalFetch;
  }
});
