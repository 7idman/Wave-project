const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wave-account-features-"));
const dbPath = path.join(dir, "test.db").replaceAll("\\", "/");
process.env.LIBSQL_URL = `file:${dbPath}`;
process.env.OWNER_EMAIL = "";
process.env.JWT_SECRET = "test-jwt-secret-minimum-32-characters-123";
process.env.SESSION_SECRET = "test-session-secret-minimum-32-chars-456";

const db = require("../db");
const { app } = require("../server");
const { signAccessToken } = require("../middleware/auth");
const { evaluateCopierRiskGuards } = require("../services/strategyMirroring");
const { validateProductionSecrets } = require("../lib/productionSecrets");

let server;
let baseUrl;
let userId;
let userToken;
let adminId;
let adminToken;

before(async () => {
  await db.initSchema();
  await db.execute("PRAGMA foreign_keys = ON");
  const u = await db.execute(
    "INSERT INTO users (email,password_hash,name,email_verified,kyc_status,kyc_id_status,kyc_addr_status,cash_balance,cash_balance_cents,role) VALUES ('member@wave.test','x','Member User',1,'verified','verified','verified',5000,500000,'user')"
  );
  userId = Number(u.lastInsertRowid);
  userToken = signAccessToken(userId);

  const a = await db.execute(
    "INSERT INTO users (email,password_hash,name,email_verified,kyc_status,kyc_id_status,kyc_addr_status,cash_balance,cash_balance_cents,role) VALUES ('owner@wave.test','x','Owner Admin',1,'verified','verified','verified',0,0,'owner')"
  );
  adminId = Number(a.lastInsertRowid);
  adminToken = signAccessToken(adminId);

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

async function api(pathname, options = {}) {
  return fetch(`${baseUrl}${pathname}`, options);
}

test("user preferences persist tradeAlerts, investment interests, and VIP interests", async () => {
  const initial = await api("/api/account/preferences", { headers: { authorization: `Bearer ${userToken}` } });
  assert.equal(initial.status, 200);
  assert.deepEqual(await initial.json(), {
    tradeAlerts: true,
    investmentInterests: [],
    vipInterests: [],
    updatedAt: null,
  });

  const patch = await api("/api/account/preferences", {
    method: "PATCH",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({ tradeAlerts: false, toggleInterest: "Crypto", vipInterest: "VIP Monthly" }),
  });
  assert.equal(patch.status, 200);
  assert.deepEqual(await patch.json(), {
    tradeAlerts: false,
    investmentInterests: ["Crypto"],
    vipInterests: ["VIP Monthly"],
  });

  const toggledOff = await api("/api/account/preferences", {
    method: "PATCH",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({ toggleInterest: "Crypto" }),
  });
  assert.equal(toggledOff.status, 200);
  assert.deepEqual((await toggledOff.json()).investmentInterests, []);
});

test("consultation and VIP interest endpoints create real admin_requests rows", async () => {
  const consult = await api("/api/requests/consultation", {
    method: "POST",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({ note: "Looking for tailored allocation" }),
  });
  assert.equal(consult.status, 201);
  const consultBody = await consult.json();
  const consultRow = await db.queryOne("SELECT type,status,details FROM admin_requests WHERE id=?", [consultBody.requestId]);
  assert.equal(consultRow.type, "consultation");
  assert.equal(consultRow.status, "pending");

  const vip = await api("/api/requests/vip-interest", {
    method: "POST",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({ tier: "VIP Lifetime" }),
  });
  assert.equal(vip.status, 201);
  const vipBody = await vip.json();
  const vipRow = await db.queryOne("SELECT type,status,title FROM admin_requests WHERE id=?", [vipBody.requestId]);
  assert.equal(vipRow.type, "vip_interest");
  assert.equal(vipRow.title, "VIP interest: VIP Lifetime");
});

test("evaluateCopierRiskGuards atomically triggers stop-loss and take-profit and ignores zero prices", async () => {
  await db.execute("INSERT INTO strategies (name,description,fee,fee_cents,status) VALUES ('Risk Strat','desc',100,10000,'active')");
  const strat = await db.queryOne("SELECT id FROM strategies WHERE name='Risk Strat'");

  await db.execute("INSERT INTO price_cache (symbol,price,change_24h,asset_type) VALUES ('SLBTC',80,0,'crypto') ON CONFLICT(symbol) DO UPDATE SET price=80");
  await db.execute("INSERT INTO price_cache (symbol,price,change_24h,asset_type) VALUES ('TPETH',130,0,'crypto') ON CONFLICT(symbol) DO UPDATE SET price=130");
  await db.execute("INSERT INTO price_cache (symbol,price,change_24h,asset_type) VALUES ('ZEROC',0,0,'crypto') ON CONFLICT(symbol) DO UPDATE SET price=0");

  // Stop-loss copier: contributed $100, holds 1 SLBTC worth $80 (-20% <= -15%)
  const slP = await db.execute(
    "INSERT INTO portfolios (user_id,type,strategy_id,cash_balance,cash_balance_cents,mirror_paused,stop_loss_pct) VALUES (?,'copier',?,0,0,0,15)",
    [userId, strat.id]
  );
  const slId = Number(slP.lastInsertRowid);
  await db.execute("INSERT INTO internal_transfers (user_id,direction,portfolio_id,amount,amount_cents,reference_id,verification_status,status) VALUES (?,'to_portfolio',?,100,10000,'SLREF1','not_required','completed')", [userId, slId]);
  await db.execute("INSERT INTO portfolio_holdings (portfolio_id,symbol,amount) VALUES (?,'SLBTC',1)", [slId]);

  // Take-profit copier: contributed $100, holds 1 TPETH worth $130 (+30% >= +25%)
  const tpP = await db.execute(
    "INSERT INTO portfolios (user_id,type,strategy_id,cash_balance,cash_balance_cents,mirror_paused,take_profit_pct) VALUES (?,'copier',?,0,0,0,25)",
    [userId, strat.id]
  );
  const tpId = Number(tpP.lastInsertRowid);
  await db.execute("INSERT INTO internal_transfers (user_id,direction,portfolio_id,amount,amount_cents,reference_id,verification_status,status) VALUES (?,'to_portfolio',?,100,10000,'TPREF1','not_required','completed')", [userId, tpId]);
  await db.execute("INSERT INTO portfolio_holdings (portfolio_id,symbol,amount) VALUES (?,'TPETH',1)", [tpId]);

  // Zero-price copier: must NOT trigger
  const zP = await db.execute(
    "INSERT INTO portfolios (user_id,type,strategy_id,cash_balance,cash_balance_cents,mirror_paused,stop_loss_pct) VALUES (?,'copier',?,0,0,0,10)",
    [userId, strat.id]
  );
  const zId = Number(zP.lastInsertRowid);
  await db.execute("INSERT INTO internal_transfers (user_id,direction,portfolio_id,amount,amount_cents,reference_id,verification_status,status) VALUES (?,'to_portfolio',?,100,10000,'ZREF1','not_required','completed')", [userId, zId]);
  await db.execute("INSERT INTO portfolio_holdings (portfolio_id,symbol,amount) VALUES (?,'ZEROC',1)", [zId]);

  const events = await evaluateCopierRiskGuards();
  assert.equal(events.length, 2);

  const slAfter = await db.queryOne("SELECT cash_balance_cents,mirror_paused FROM portfolios WHERE id=?", [slId]);
  assert.equal(slAfter.cash_balance_cents, 8000);
  assert.equal(slAfter.mirror_paused, 1);

  const tpAfter = await db.queryOne("SELECT cash_balance_cents,mirror_paused FROM portfolios WHERE id=?", [tpId]);
  assert.equal(tpAfter.cash_balance_cents, 13000);
  assert.equal(tpAfter.mirror_paused, 1);

  const zAfter = await db.queryOne("SELECT cash_balance_cents,mirror_paused FROM portfolios WHERE id=?", [zId]);
  assert.equal(zAfter.cash_balance_cents, 0);
  assert.equal(zAfter.mirror_paused, 0);
});

test("account_deletion cleanly cascades legacy FK tables", async () => {
  const reqRes = await api("/api/requests/account-deletion", {
    method: "POST",
    headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
    body: JSON.stringify({ confirm: "DELETE" }),
  });
  assert.equal(reqRes.status, 202);
  const { requestId } = await reqRes.json();

  const approve = await api(`/api/admin/requests/${requestId}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
    body: JSON.stringify({ action: "approve" }),
  });
  assert.equal(approve.status, 200, await approve.clone().text());

  const deletedUser = await db.queryOne("SELECT id FROM users WHERE id=?", [userId]);
  assert.equal(deletedUser, null);
  const prefsLeft = await db.queryOne("SELECT user_id FROM user_preferences WHERE user_id=?", [userId]);
  assert.equal(prefsLeft, null);
});

test("validateProductionSecrets validates KYC_ENCRYPTION_KEY safely", () => {
  const base = {
    NODE_ENV: "production",
    JWT_SECRET: "j".repeat(40),
    SESSION_SECRET: "s".repeat(40),
  };
  // Missing key warns instead of crashing existing deployments
  assert.doesNotThrow(() => validateProductionSecrets(base));
  // Short key fails closed
  assert.throws(() => validateProductionSecrets({ ...base, KYC_ENCRYPTION_KEY: "too-short" }), /32 characters/);
  // Reused key fails closed
  assert.throws(() => validateProductionSecrets({ ...base, KYC_ENCRYPTION_KEY: base.JWT_SECRET }), /distinct/);
  // Dedicated strong key passes
  assert.doesNotThrow(() => validateProductionSecrets({ ...base, KYC_ENCRYPTION_KEY: "k".repeat(40) }));
});
