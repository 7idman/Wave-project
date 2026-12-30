const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { after, before, test } = require("node:test");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wave-copilot-social-"));
const dbPath = path.join(dir, "test.db").replaceAll("\\", "/");
process.env.LIBSQL_URL = `file:${dbPath}`;
process.env.OWNER_EMAIL = "";
process.env.JWT_SECRET = "test-jwt-secret-minimum-32-characters-123";
process.env.SESSION_SECRET = "test-session-secret-minimum-32-chars-456";

const db = require("../db");
const { app } = require("../server");
const { signAccessToken } = require("../middleware/auth");

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function makePng(width, height) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  const row = Buffer.alloc(1 + width * 3);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", idat), pngChunk("IEND", Buffer.alloc(0))]);
}

let server, baseUrl, userAToken, userBToken, adminToken;

before(async () => {
  await db.initSchema();
  await db.execute("PRAGMA foreign_keys = ON");

  const a = await db.execute("INSERT INTO users (email,password_hash,name,email_verified,role) VALUES ('alice@wave.test','x','Alice',1,'user')");
  userAToken = signAccessToken(Number(a.lastInsertRowid));
  const b = await db.execute("INSERT INTO users (email,password_hash,name,email_verified,role) VALUES ('bob@wave.test','x','Bob',1,'user')");
  userBToken = signAccessToken(Number(b.lastInsertRowid));
  const o = await db.execute("INSERT INTO users (email,password_hash,name,email_verified,role) VALUES ('owner@wave.test','x','Owner',1,'owner')");
  adminToken = signAccessToken(Number(o.lastInsertRowid));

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

test("Admin Copilot refuses out-of-scope requests and executes confirmed Signal Copier, Managed Account, and Notification actions", async () => {
  const refused = await (await api("/api/admin/assistant", adminToken, {
    method: "POST",
    body: JSON.stringify({ message: "ban user alice@wave.test" }),
  })).json();
  assert.equal(refused.refused, true);

  const refusedKyc = await (await api("/api/admin/assistant", adminToken, {
    method: "POST",
    body: JSON.stringify({ message: "show me KYC SSN documents" }),
  })).json();
  assert.equal(refusedKyc.refused, true);

  // Create strategy via confirmation
  const draftStrat = await (await api("/api/admin/assistant", adminToken, {
    method: "POST",
    body: JSON.stringify({ message: 'Create Balanced strategy called "Wave Core" with $250 fee' }),
  })).json();
  assert.equal(draftStrat.requiresConfirmation, true);
  assert.equal(draftStrat.pendingAction.type, "create_strategy");

  const execStrat = await (await api("/api/admin/assistant", adminToken, {
    method: "POST",
    body: JSON.stringify({ confirmAction: draftStrat.pendingAction }),
  })).json();
  assert.equal(execStrat.refresh, "strategies");

  // Follow & like the newly created strategy as Alice
  const listData = await (await api("/api/strategies", userAToken)).json();
  const strat = listData.strategies.find(s => s.name === "Wave Core");
  assert.ok(strat, "Strategy should be visible via /api/strategies");

  const followRes = await (await api(`/api/strategies/${strat.id}/follow`, userAToken, { method: "POST" })).json();
  assert.equal(followRes.following, true);
  assert.equal(followRes.socialFollowerCount, 1);

  const likeRes = await (await api(`/api/strategies/${strat.id}/like`, userAToken, { method: "POST" })).json();
  assert.equal(likeRes.liked, true);
  assert.equal(likeRes.likeCount, 1);

  const bobView = await (await api("/api/strategies", userBToken)).json();
  const bobStrat = bobView.strategies.find(s => s.id === strat.id);
  assert.equal(bobStrat.socialFollowerCount, 1);
  assert.equal(bobStrat.likeCount, 1);
  assert.equal(bobStrat.isFollowing, false);
  assert.equal(bobStrat.isLiked, false);

  // Fund managed account via Copilot
  const draftFund = await (await api("/api/admin/assistant", adminToken, {
    method: "POST",
    body: JSON.stringify({ message: "Fund managed account for alice@wave.test with $1500" }),
  })).json();
  assert.equal(draftFund.requiresConfirmation, true);
  const execFund = await (await api("/api/admin/assistant", adminToken, {
    method: "POST",
    body: JSON.stringify({ confirmAction: draftFund.pendingAction }),
  })).json();
  assert.equal(execFund.refresh, "managed");

  // Send individual notification via Copilot
  const draftNotif = await (await api("/api/admin/assistant", adminToken, {
    method: "POST",
    body: JSON.stringify({ message: 'Send notification to alice@wave.test titled "Welcome" saying "Managed account funded."' }),
  })).json();
  assert.equal(draftNotif.pendingAction.params.recipientMode, "individual");
  await api("/api/admin/assistant", adminToken, {
    method: "POST",
    body: JSON.stringify({ confirmAction: draftNotif.pendingAction }),
  });

  const aliceUpdates = await (await api("/api/notifications/updates", userAToken)).json();
  const bobUpdates = await (await api("/api/notifications/updates", userBToken)).json();
  assert.ok(aliceUpdates.updates.some(u => u.title === "Welcome"));
  assert.ok(!bobUpdates.updates.some(u => u.title === "Welcome"));
});

test("Support media upload rejects SVG and tiny images, accepts valid PNG, and protects attachment access", async () => {
  const visitorToken = "wv_test_visitor_token_123456";
  const svgRes = await api("/api/support/message", userAToken, {
    method: "POST",
    body: JSON.stringify({
      visitorToken,
      message: "Bad SVG",
      attachment: { filename: "x.svg", dataUrl: "data:image/svg+xml;base64," + Buffer.from("<svg/>").toString("base64") },
    }),
  });
  assert.equal(svgRes.status, 400);

  const tinyPng = makePng(16, 16);
  const tinyRes = await api("/api/support/message", userAToken, {
    method: "POST",
    body: JSON.stringify({
      visitorToken,
      message: "Too small",
      attachment: { filename: "tiny.png", dataUrl: "data:image/png;base64," + tinyPng.toString("base64") },
    }),
  });
  assert.equal(tinyRes.status, 400);

  const goodPng = makePng(160, 120);
  const okRes = await api("/api/support/message", userAToken, {
    method: "POST",
    body: JSON.stringify({
      visitorToken,
      message: "Screenshot attached",
      attachment: { filename: "screen.png", dataUrl: "data:image/png;base64," + goodPng.toString("base64") },
    }),
  });
  assert.equal(okRes.status, 201);
  const okData = await okRes.json();
  const userMsg = okData.messages.find(m => m.sender_type === "user" && m.attachments?.length);
  assert.ok(userMsg, "Expected uploaded attachment metadata");
  const att = userMsg.attachments[0];
  assert.equal(att.width, 160);
  assert.equal(att.height, 120);
  assert.equal(att.mediaType, "image");

  // Bob cannot view Alice's attachment
  const bobFetch = await api(att.url, userBToken);
  assert.equal(bobFetch.status, 403);

  // Alice and Admin can view Alice's attachment
  const aliceFetch = await api(att.url, userAToken);
  assert.equal(aliceFetch.status, 200);
  assert.equal(aliceFetch.headers.get("content-type"), "image/png");
  assert.equal(aliceFetch.headers.get("x-content-type-options"), "nosniff");

  const adminFetch = await api(att.url, adminToken);
  assert.equal(adminFetch.status, 200);
});
