const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wave-notif-test-"));
const dbPath = path.join(dir, "test.db").replaceAll("\\", "/");
process.env.LIBSQL_URL = `file:${dbPath}`;
process.env.OWNER_EMAIL = "";
process.env.JWT_SECRET = "test-jwt-secret-minimum-32-characters-123";
process.env.SESSION_SECRET = "test-session-secret-minimum-32-chars-456";

const db = require("../db");
const { app } = require("../server");
const { signAccessToken } = require("../middleware/auth");

let server;
let baseUrl;
let userAId;
let userAToken;
let userBId;
let userBToken;
let adminToken;

before(async () => {
  await db.initSchema();
  await db.execute("PRAGMA foreign_keys = ON");

  const a = await db.execute(
    "INSERT INTO users (email,password_hash,name,email_verified,role) VALUES ('alice@wave.test','x','Alice',1,'user')"
  );
  userAId = Number(a.lastInsertRowid);
  userAToken = signAccessToken(userAId);

  const b = await db.execute(
    "INSERT INTO users (email,password_hash,name,email_verified,role) VALUES ('bob@wave.test','x','Bob',1,'user')"
  );
  userBId = Number(b.lastInsertRowid);
  userBToken = signAccessToken(userBId);

  const o = await db.execute(
    "INSERT INTO users (email,password_hash,name,email_verified,role) VALUES ('owner@wave.test','x','Owner',1,'owner')"
  );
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

async function api(pathname, token, options = {}) {
  return fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
}

test("admin can target notifications to an individual account only and delete notifications", async () => {
  const globalRes = await api("/api/admin/announcements", adminToken, {
    method: "POST",
    body: JSON.stringify({ title: "Global Update", body: "Visible to all accounts", recipientMode: "all" }),
  });
  assert.equal(globalRes.status, 201);
  const globalData = await globalRes.json();
  const globalId = Number(globalData.id);

  const privRes = await api("/api/admin/announcements", adminToken, {
    method: "POST",
    body: JSON.stringify({
      title: "Private Notice",
      body: "Only for Alice",
      recipientMode: "individual",
      targetEmail: "alice@wave.test",
    }),
  });
  assert.equal(privRes.status, 201);
  const privData = await privRes.json();
  const privId = Number(privData.id);
  assert.equal(privData.targetEmail, "alice@wave.test");

  const missingRes = await api("/api/admin/announcements", adminToken, {
    method: "POST",
    body: JSON.stringify({
      title: "Nobody",
      body: "Should fail",
      recipientMode: "individual",
      targetEmail: "nobody@wave.test",
    }),
  });
  assert.equal(missingRes.status, 404);

  const aliceList = await (await api("/api/notifications/updates", userAToken)).json();
  const bobList = await (await api("/api/notifications/updates", userBToken)).json();
  assert.ok(aliceList.updates.some(u => u.id === globalId));
  assert.ok(aliceList.updates.some(u => u.id === privId));
  assert.ok(bobList.updates.some(u => u.id === globalId));
  assert.ok(!bobList.updates.some(u => u.id === privId), "Bob must NOT see Alice's private notification");

  const bobStealDel = await api(`/api/notifications/updates/${privId}`, userBToken, { method: "DELETE" });
  assert.equal(bobStealDel.status, 404);

  // Alice dismisses global notice: gone for Alice, still visible for Bob
  const aliceDismissGlobal = await api(`/api/notifications/updates/${globalId}`, userAToken, { method: "DELETE" });
  assert.equal(aliceDismissGlobal.status, 200);
  const aliceAfterDismiss = await (await api("/api/notifications/updates", userAToken)).json();
  const bobAfterDismiss = await (await api("/api/notifications/updates", userBToken)).json();
  assert.ok(!aliceAfterDismiss.updates.some(u => u.id === globalId));
  assert.ok(bobAfterDismiss.updates.some(u => u.id === globalId));

  // Alice deletes private notification
  const aliceDelPriv = await api(`/api/notifications/updates/${privId}`, userAToken, { method: "DELETE" });
  assert.equal(aliceDelPriv.status, 200);
  const privInDb = await db.queryOne("SELECT id FROM site_updates WHERE id = ?", [privId]);
  assert.equal(privInDb, null);

  // Admin deletes global notification for everyone
  const adminDel = await api(`/api/admin/announcements/${globalId}`, adminToken, { method: "DELETE" });
  assert.equal(adminDel.status, 200);
  const bobAfterAdminDel = await (await api("/api/notifications/updates", userBToken)).json();
  assert.ok(!bobAfterAdminDel.updates.some(u => u.id === globalId));
});

test("users can delete their own activity notifications without deleting other users' rows", async () => {
  const actA = await db.execute(
    "INSERT INTO activity_log (user_id,type,label,amount) VALUES (?,'security','Alice login notice',0)",
    [userAId]
  );
  const actB = await db.execute(
    "INSERT INTO activity_log (user_id,type,label,amount) VALUES (?,'security','Bob login notice',0)",
    [userBId]
  );
  const idA = Number(actA.lastInsertRowid);
  const idB = Number(actB.lastInsertRowid);

  const crossDel = await api(`/api/notifications/activity/${idB}`, userAToken, { method: "DELETE" });
  assert.equal(crossDel.status, 404);

  const ownDel = await api(`/api/notifications/activity/${idA}`, userAToken, { method: "DELETE" });
  assert.equal(ownDel.status, 200);

  const feedA = await (await api("/api/notifications/activity", userAToken)).json();
  const feedB = await (await api("/api/notifications/activity", userBToken)).json();
  assert.ok(!feedA.activities.some(a => a.source === "activity" && a.id === idA));
  assert.ok(feedB.activities.some(a => a.source === "activity" && a.id === idB));
});
