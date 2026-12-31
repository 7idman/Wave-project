/**
 * db.js — Wave platform database layer
 * Uses @libsql/client — works with:
 *   - Local SQLite file  (LIBSQL_URL=file:wave.db)
 *   - Turso cloud DB     (LIBSQL_URL=libsql://... + LIBSQL_AUTH_TOKEN=...)
 *
 * ALL functions are async and return:
 *   execute(sql, args)  → { rows, rowsAffected, lastInsertRowid }
 *   queryOne(sql, args) → first row object or null
 *   queryAll(sql, args) → array of row objects
 */

require("dotenv").config();
const crypto = require("crypto");
const { createClient } = require("@libsql/client");

const databaseUrl = process.env.LIBSQL_URL || "file:wave.db";
const db = createClient({
  url:       databaseUrl,
  authToken: process.env.LIBSQL_AUTH_TOKEN || undefined,
});

// ── Helper: turn libsql ResultSet rows into plain objects ──────────────────
function toObjects(result) {
  const cols = result.columns;
  return result.rows.map(row => {
    const obj = {};
    cols.forEach((col, i) => { obj[col] = row[i]; });
    return obj;
  });
}

// ── Public API ──────────────────────────────────────────────────────────────

/**
 * Run a write query (INSERT / UPDATE / DELETE / CREATE / ALTER)
 * Returns { rowsAffected, lastInsertRowid }
 */
async function execute(sql, args = []) {
  const result = await db.execute({ sql, args });
  return {
    rowsAffected:   result.rowsAffected,
    lastInsertRowid: result.lastInsertRowid != null
      ? Number(result.lastInsertRowid)
      : null,
  };
}

/**
 * Run a SELECT and return the first matching row, or null
 */
async function queryOne(sql, args = []) {
  const result = await db.execute({ sql, args });
  const rows = toObjects(result);
  return rows[0] ?? null;
}

/**
 * Run a SELECT and return all matching rows
 */
async function queryAll(sql, args = []) {
  const result = await db.execute({ sql, args });
  return toObjects(result);
}

/**
 * Run multiple statements in a single batch (atomic)
 * Pass array of { sql, args } objects
 */
async function batch(stmts) {
  return db.batch(stmts.map(s => ({ sql: s.sql, args: s.args || [] })));
}

function isDatabaseBusy(error) {
  return error?.code === "SQLITE_BUSY" || error?.cause?.code === "SQLITE_BUSY";
}

async function acquireWriteTransaction(maxAttempts = 7) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await db.transaction("write");
    } catch (error) {
      if (!isDatabaseBusy(error) || attempt === maxAttempts - 1) throw error;
      const delayMs = 20 * (2 ** attempt);
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }
  throw new Error("Unable to acquire database write transaction");
}

/**
 * Run related reads and writes in one serialized write transaction.
 * The callback receives the same execute/query helpers as this module.
 * Any thrown error rolls every statement back before it is re-thrown.
 */
async function runTransaction(callback) {
  const transaction = await acquireWriteTransaction();
  const transactionApi = {
    async execute(sql, args = []) {
      const result = await transaction.execute({ sql, args });
      return {
        rowsAffected: result.rowsAffected,
        lastInsertRowid: result.lastInsertRowid != null
          ? Number(result.lastInsertRowid)
          : null,
      };
    },
    async queryOne(sql, args = []) {
      const result = await transaction.execute({ sql, args });
      return toObjects(result)[0] ?? null;
    },
    async queryAll(sql, args = []) {
      const result = await transaction.execute({ sql, args });
      return toObjects(result);
    },
  };

  try {
    const value = await callback(transactionApi);
    await transaction.commit();
    return value;
  } catch (error) {
    if (!transaction.closed) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error("Database transaction rollback failed:", rollbackError.message);
      }
    }
    throw error;
  } finally {
    transaction.close();
  }
}

// Serialize explicit write transactions for the native local SQLite transport.
// Turso/libSQL manages its remote write queue in production.
let localWriteTail = Promise.resolve();
async function withTransaction(callback) {
  if (!databaseUrl.startsWith("file:")) return runTransaction(callback);

  let release;
  const previous = localWriteTail;
  localWriteTail = new Promise(resolve => { release = resolve; });
  await previous;
  try {
    return await runTransaction(callback);
  } finally {
    release();
  }
}

async function closeDatabase() {
  await db.close();
}

let lastSchemaPayload = null;

function getSchemaPayload() {
  return lastSchemaPayload;
}

function buildDropStatements(mapping) {
  const triggerBase = `sync_money_${mapping.table}_${mapping.cents}`;
  return [
    `DROP TRIGGER IF EXISTS ${triggerBase}_insert`,
    `DROP TRIGGER IF EXISTS ${triggerBase}_cents`,
    `DROP TRIGGER IF EXISTS ${triggerBase}_legacy`,
  ];
}

function buildCreateStatements(mapping) {
  const triggerBase = `sync_money_${mapping.table}_${mapping.cents}`;
  const triggerWhen = mapping.triggerWhere ? ` WHEN ${mapping.triggerWhere}` : "";
  const insertCents = mapping.nullable
    ? `CASE WHEN NEW.${mapping.cents} IS NULL AND NEW.${mapping.legacy} IS NOT NULL THEN CAST(ROUND(NEW.${mapping.legacy} * 100.0) AS INTEGER) ELSE NEW.${mapping.cents} END`
    : `CASE WHEN NEW.${mapping.cents} = 0 AND NEW.${mapping.legacy} <> 0 THEN CAST(ROUND(NEW.${mapping.legacy} * 100.0) AS INTEGER) ELSE NEW.${mapping.cents} END`;
  return [
    `CREATE TRIGGER IF NOT EXISTS ${triggerBase}_insert AFTER INSERT ON ${mapping.table}${triggerWhen}
     BEGIN
       UPDATE ${mapping.table}
       SET ${mapping.cents} = ${insertCents},
           ${mapping.legacy} = (${insertCents}) / 100.0
       WHERE id = NEW.id;
     END`,
    `CREATE TRIGGER IF NOT EXISTS ${triggerBase}_cents AFTER UPDATE OF ${mapping.cents} ON ${mapping.table}${triggerWhen}
     BEGIN
       UPDATE ${mapping.table}
       SET ${mapping.legacy} = NEW.${mapping.cents} / 100.0
       WHERE id = NEW.id;
     END`,
    `CREATE TRIGGER IF NOT EXISTS ${triggerBase}_legacy AFTER UPDATE OF ${mapping.legacy} ON ${mapping.table}
     WHEN ${mapping.triggerWhere ? `(${mapping.triggerWhere}) AND ` : ""}NEW.${mapping.cents} IS OLD.${mapping.cents}
          AND NEW.${mapping.legacy} IS NOT (NEW.${mapping.cents} / 100.0)
     BEGIN
       UPDATE ${mapping.table}
       SET ${mapping.cents} = CAST(ROUND(NEW.${mapping.legacy} * 100.0) AS INTEGER),
           ${mapping.legacy} = CAST(ROUND(NEW.${mapping.legacy} * 100.0) AS INTEGER) / 100.0
       WHERE id = NEW.id;
     END`,
  ];
}

function computeSchemaFingerprint(payload) {
  return crypto
    .createHash("sha1")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 12);
}

async function runMigrationStepsSequentially(execStep, steps) {
  const createSteps = steps.filter(s => s.phase === "create");
  const results = [];
  try {
    for (const step of steps) results.push(await execStep(step));
  } catch (error) {
    // Put the triggers back (CREATE TRIGGER IF NOT EXISTS, so re-running is safe), then rethrow.
    for (const step of createSteps) {
      await execStep(step).catch(restoreError =>
        console.warn("[warn] could not restore sync trigger after migration failure:", restoreError.message));
    }
    throw error;
  }
  return results;
}

// ── Schema bootstrap ────────────────────────────────────────────────────────
async function initSchema() {
  // Run each CREATE TABLE individually instead of batching them together.
  // Batching DDL statements against Turso's cloud HTTP API was triggering
  // "Unexpected status code while fetching migration jobs: 400" regardless
  // of batch mode ("deferred" or "write"). Running them one at a time avoids
  // that code path entirely. Each uses IF NOT EXISTS, so this is safe to
  // re-run on every boot even if a previous attempt partially completed.
  const tables = [
    `CREATE TABLE IF NOT EXISTS roles (
      role_key    TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      permissions TEXT NOT NULL DEFAULT '{}',
      is_owner    INTEGER NOT NULL DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS users (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      google_id        TEXT    UNIQUE,
      email            TEXT    UNIQUE NOT NULL,
      name             TEXT    NOT NULL,
      first_name       TEXT,
      last_name        TEXT,
      email_verified   INTEGER NOT NULL DEFAULT 1,
      email_verified_at TEXT,
      password_hash    TEXT,
      phone            TEXT,
      phone_verified   INTEGER NOT NULL DEFAULT 0,
      avatar_url       TEXT,
      date_of_birth    TEXT,
      country          TEXT,
      kyc_id_status    TEXT    NOT NULL DEFAULT 'pending',
      kyc_addr_status  TEXT    NOT NULL DEFAULT 'pending',
      cash_balance     REAL    NOT NULL DEFAULT 0.00,
      cash_balance_cents INTEGER NOT NULL DEFAULT 0,
      created_at       TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at       TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS refresh_tokens (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token      TEXT    UNIQUE NOT NULL,
      expires_at TEXT    NOT NULL,
      created_at TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS email_verification_tokens (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT    UNIQUE NOT NULL,
      code_hash  TEXT,
      expires_at TEXT    NOT NULL,
      used_at    TEXT,
      created_at TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT    UNIQUE NOT NULL,
      expires_at TEXT    NOT NULL,
      used_at    TEXT,
      created_at TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS signup_phone_tokens (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      phone      TEXT    NOT NULL,
      token_hash TEXT    UNIQUE NOT NULL,
      channel    TEXT    NOT NULL DEFAULT 'sms',
      expires_at TEXT    NOT NULL,
      used_at    TEXT,
      created_at TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS holdings (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      symbol     TEXT    NOT NULL,
      amount     REAL    NOT NULL DEFAULT 0,
      updated_at TEXT    NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, symbol)
    )`,
    `CREATE TABLE IF NOT EXISTS transactions (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type       TEXT    NOT NULL CHECK(type IN ('buy','sell','deposit','withdraw')),
      symbol     TEXT    NOT NULL,
      amount     REAL    NOT NULL,
      amount_cents INTEGER,
      price      REAL    NOT NULL,
      fee        REAL    NOT NULL DEFAULT 0,
      fee_cents  INTEGER NOT NULL DEFAULT 0,
      total      REAL    NOT NULL,
      total_cents INTEGER NOT NULL DEFAULT 0,
      status     TEXT    NOT NULL DEFAULT 'completed',
      created_at TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,    `CREATE TABLE IF NOT EXISTS price_cache (
      symbol     TEXT PRIMARY KEY,
      price      REAL NOT NULL,
      change_24h REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device     TEXT    NOT NULL,
      ip         TEXT,
      login_at   TEXT    NOT NULL DEFAULT (datetime('now')),
      logout_at  TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS http_sessions (
      sid          TEXT PRIMARY KEY,
      session_json TEXT NOT NULL,
      expires_at   TEXT NOT NULL,
      updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS scheduler_leases (
      job_name    TEXT PRIMARY KEY,
      owner_id    TEXT NOT NULL,
      lease_until TEXT NOT NULL,
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS stock_refresh_jobs (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      requested_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      source       TEXT NOT NULL DEFAULT 'scheduled' CHECK(source IN ('scheduled','admin')),
      status       TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','completed','failed')),
      active_key   INTEGER UNIQUE CHECK(active_key IS NULL OR active_key = 1),
      total        INTEGER NOT NULL DEFAULT 0,
      processed    INTEGER NOT NULL DEFAULT 0,
      updated      INTEGER NOT NULL DEFAULT 0,
      skipped      INTEGER NOT NULL DEFAULT 0,
      last_symbol  TEXT,
      last_error   TEXT,
      claimed_at   TEXT,
      completed_at TEXT,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS site_updates (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      title          TEXT NOT NULL,
      body           TEXT NOT NULL,
      target_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS strategy_follows (
      strategy_id INTEGER NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (strategy_id, user_id)
    )`,
    `CREATE TABLE IF NOT EXISTS strategy_likes (
      strategy_id INTEGER NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (strategy_id, user_id)
    )`,
    `CREATE TABLE IF NOT EXISTS support_attachments (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id      INTEGER NOT NULL REFERENCES support_messages(id) ON DELETE CASCADE,
      conversation_id INTEGER NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,
      filename        TEXT    NOT NULL,
      mime_type       TEXT    NOT NULL,
      media_type      TEXT    NOT NULL CHECK(media_type IN ('image','video')),
      width           INTEGER,
      height          INTEGER,
      duration_sec    REAL,
      byte_size       INTEGER NOT NULL,
      data_base64     TEXT    NOT NULL,
      created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS user_dismissed_updates (
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      update_id  INTEGER NOT NULL REFERENCES site_updates(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, update_id)
    )`,
    `CREATE TABLE IF NOT EXISTS activity_log (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type       TEXT    NOT NULL,
      label      TEXT    NOT NULL,
      amount     REAL    NOT NULL DEFAULT 0,
      amount_cents INTEGER NOT NULL DEFAULT 0,
      created_at TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS admin_requests (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_email        TEXT    NOT NULL,
      user_name         TEXT    NOT NULL,
      type              TEXT    NOT NULL,
      title             TEXT    NOT NULL,
      details           TEXT,
      amount            REAL,
      amount_cents      INTEGER,
      payload           TEXT    NOT NULL DEFAULT '{}',
      status            TEXT    NOT NULL DEFAULT 'pending',
      reviewed_by       INTEGER,
      reviewed_by_email TEXT,
      reviewed_at       TEXT,
      admin_note        TEXT,
      created_at        TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS push_subscriptions (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint          TEXT    NOT NULL UNIQUE,
      subscription_json TEXT    NOT NULL,
      created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at        TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS admin_actions (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      admin_email    TEXT,
      action         TEXT    NOT NULL,
      target_user_id INTEGER NOT NULL,
      reason         TEXT,
      created_at     TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    // ── Multi-portfolio support ──────────────────────────────────────────────
    // A "portfolio" is any account beyond the user's original main balance
    // (users.cash_balance + holdings). user_id is NULL for a strategy's own
    // trading account — that account isn't owned by any one user.
    `CREATE TABLE IF NOT EXISTS portfolios (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER REFERENCES users(id) ON DELETE CASCADE,
      type         TEXT    NOT NULL CHECK(type IN ('copier','managed','strategy')),
      strategy_id  INTEGER REFERENCES strategies(id),
      cash_balance REAL    NOT NULL DEFAULT 0,
      cash_balance_cents INTEGER NOT NULL DEFAULT 0,
      mirror_paused INTEGER NOT NULL DEFAULT 0,
      mirror_ratio REAL    NOT NULL DEFAULT 1.0,
      stop_loss_pct REAL,
      take_profit_pct REAL,
      created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS strategies (
      id                    INTEGER PRIMARY KEY AUTOINCREMENT,
      name                  TEXT    NOT NULL,
      description           TEXT,
      fee                   REAL    NOT NULL DEFAULT 0,
      fee_cents             INTEGER NOT NULL DEFAULT 0,
      portfolio_id          INTEGER REFERENCES portfolios(id),
      status                TEXT    NOT NULL DEFAULT 'active',
      risk_level            TEXT    NOT NULL DEFAULT 'Balanced',
      asset_focus           TEXT    NOT NULL DEFAULT 'Crypto & U.S. Equities',
      auto_trade_enabled    INTEGER NOT NULL DEFAULT 0,
      auto_interval_minutes INTEGER NOT NULL DEFAULT 15,
      last_auto_trade_at    TEXT,
      auto_trade_profile    TEXT    NOT NULL DEFAULT 'balanced',
      created_at            TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS strategy_trades (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      strategy_id INTEGER NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
      symbol      TEXT    NOT NULL,
      side        TEXT    NOT NULL CHECK(side IN ('buy','sell')),
      amount      REAL    NOT NULL,
      price       REAL    NOT NULL,
      admin_id    INTEGER NOT NULL REFERENCES users(id),
      created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    // One row per subscriber per trade — the audit trail proving exactly what
    // was mirrored into whose account and why.
    `CREATE TABLE IF NOT EXISTS strategy_trade_mirrors (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      strategy_trade_id INTEGER NOT NULL REFERENCES strategy_trades(id) ON DELETE CASCADE,
      user_id           INTEGER NOT NULL REFERENCES users(id),
      portfolio_id      INTEGER NOT NULL REFERENCES portfolios(id),
      mirrored_amount   REAL    NOT NULL,
      mirrored_price    REAL    NOT NULL,
      created_at        TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    // Durable outbox: the strategy trade and one job per subscriber are
    // committed together. A worker can safely resume pending/stale jobs after
    // a restart without applying the same mirror twice.
    `CREATE TABLE IF NOT EXISTS strategy_mirror_jobs (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      strategy_trade_id INTEGER NOT NULL REFERENCES strategy_trades(id) ON DELETE CASCADE,
      user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      portfolio_id      INTEGER NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
      proportion        REAL    NOT NULL,
      status            TEXT    NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','retry','completed','skipped','failed')),
      attempt_count     INTEGER NOT NULL DEFAULT 0,
      claimed_at        TEXT,
      completed_at      TEXT,
      last_error        TEXT,
      created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at        TEXT    NOT NULL DEFAULT (datetime('now')),
      UNIQUE(strategy_trade_id, portfolio_id)
    )`,
    `CREATE TABLE IF NOT EXISTS internal_transfers (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      direction           TEXT    NOT NULL CHECK(direction IN ('to_portfolio','from_portfolio')),
      portfolio_id        INTEGER NOT NULL REFERENCES portfolios(id),
      amount              REAL    NOT NULL,
      amount_cents        INTEGER NOT NULL DEFAULT 0,
      reference_id        TEXT    NOT NULL UNIQUE,
      verification_status TEXT    NOT NULL DEFAULT 'not_required',
      status              TEXT    NOT NULL DEFAULT 'completed',
      created_at          TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    // Deliberately separate from `holdings` (see chat) — keeps the live main
    // trading engine (trades.js) completely untouched. One row per
    // (portfolio, symbol); safe to use ON CONFLICT upserts here since every
    // portfolio_id here is a real, non-null id — no NULL-uniqueness pitfall.
    `CREATE TABLE IF NOT EXISTS portfolio_holdings (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      portfolio_id INTEGER NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
      symbol       TEXT    NOT NULL,
      amount       REAL    NOT NULL DEFAULT 0,
      updated_at   TEXT    NOT NULL DEFAULT (datetime('now')),
      UNIQUE(portfolio_id, symbol)
    )`,
    // ── Ranking-tier deposit bonuses ────────────────────────────────────────
    // An admin-configured promotion: users at/above min_tier who deposit at
    // least min_deposit while the promotion is active get bonus_pct credited.
    // Admin-editable security thresholds. A DB override here takes
    // priority over the env-var default (see services/settings.js) — lets
    // an admin tune values like the withdrawal verification threshold from
    // the admin panel instead of needing a Railway redeploy. Falls back to
    // the env var, then a hardcoded default, if no row exists for a key.
    `CREATE TABLE IF NOT EXISTS platform_settings (
      key         TEXT PRIMARY KEY,
      value       TEXT NOT NULL,
      updated_by  INTEGER REFERENCES users(id),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS promotions (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT    NOT NULL,
      bonus_pct   REAL    NOT NULL,
      min_tier    TEXT    NOT NULL DEFAULT 'bronze',
      min_deposit REAL    NOT NULL DEFAULT 0,
      min_deposit_cents INTEGER NOT NULL DEFAULT 0,
      lock_days   INTEGER NOT NULL DEFAULT 0,
      start_at    TEXT    NOT NULL,
      end_at      TEXT    NOT NULL,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    // Whether a bonus is still locked is always computed live from unlock_at
    // (unlock_at > now = locked) rather than a separate status column — a
    // second source of truth for the same fact is just something that can
    // drift out of sync with reality.
    `CREATE TABLE IF NOT EXISTS bonus_grants (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      promotion_id   INTEGER NOT NULL REFERENCES promotions(id),
      transaction_id INTEGER REFERENCES transactions(id),
      amount         REAL    NOT NULL,
      amount_cents   INTEGER NOT NULL DEFAULT 0,
      unlock_at      TEXT    NOT NULL,
      created_at     TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    // Referral bonuses live in their own grants table rather than reusing
    // bonus_grants, since bonus_grants.promotion_id is NOT NULL and a
    // referral isn't a promotions-table row. The withdrawal-lock check
    // (trades.js + promotions.js getLockedBonusTotal) sums BOTH tables —
    // keep them in sync if a third bonus source is ever added.
    `CREATE TABLE IF NOT EXISTS referral_bonus_grants (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      referral_id INTEGER NOT NULL REFERENCES referrals(id),
      role        TEXT    NOT NULL, -- 'referrer' | 'referee'
      amount      REAL    NOT NULL,
      amount_cents INTEGER NOT NULL DEFAULT 0,
      unlock_at   TEXT    NOT NULL,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    // One row per successful referral link (referrer's code used at referee's
    // signup). status flips pending -> completed once the referee's lifetime
    // completed deposits cross threshold_amount — checked after every
    // completed deposit, in both the self-service and admin-approved paths.
    `CREATE TABLE IF NOT EXISTS referrals (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      referrer_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      referee_id       INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      status           TEXT    NOT NULL DEFAULT 'pending', -- 'pending' | 'completed'
      threshold_amount REAL    NOT NULL DEFAULT 100,
      threshold_amount_cents INTEGER NOT NULL DEFAULT 10000,
      completed_at     TEXT,
      created_at       TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    // One row per rate-limited attempt (signup, login-failure, OTP send,
    // etc). scope+identifier is e.g. ("login_fail","email:user@x.com") or
    // ("signup","ip:1.2.3.4"). Checked by COUNT(*) WHERE scope=? AND
    // identifier=? AND created_at > now-window — DB-backed so it survives
    // restarts/redeploys and works across multiple dimensions, unlike the
    // original in-memory IP-only limiter it complements (not replaces).
    `CREATE TABLE IF NOT EXISTS rate_limit_entries (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      scope       TEXT    NOT NULL,
      identifier  TEXT    NOT NULL,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    // Structured security audit trail. Never store passwords, raw OTP
    // codes, or third-party secrets/tokens here — metadata only.
    `CREATE TABLE IF NOT EXISTS security_events (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      type        TEXT    NOT NULL,
      user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
      ip          TEXT,
      metadata    TEXT,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    // Device trust is per (user, device_id) — the same browser used to log
    // into two different accounts gets two independent trust records, on
    // purpose (shared/family computers are a normal case). device_id
    // itself is a random, unguessable cookie value (see
    // services/deviceTrust.js) — never derived from anything client-
    // supplied like a "trusted" boolean. expires_at enforces rotation:
    // trust isn't permanent, it lapses and has to be re-earned.
    `CREATE TABLE IF NOT EXISTS trusted_devices (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_id    TEXT    NOT NULL,
      label        TEXT,
      first_seen_at TEXT   NOT NULL DEFAULT (datetime('now')),
      last_seen_at TEXT    NOT NULL DEFAULT (datetime('now')),
      expires_at   TEXT    NOT NULL,
      UNIQUE(user_id, device_id)
    )`,
    // Frontend crash reports from ErrorBoundary components — user_id is
    // self-reported by the client (not verified, since the app may be in a
    // broken/unauthenticated state when this fires) and is for triage
    // context only, never treated as an authenticated claim.
    `CREATE TABLE IF NOT EXISTS client_errors (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id          INTEGER,
      message          TEXT,
      stack            TEXT,
      component_stack  TEXT,
      boundary         TEXT,
      url              TEXT,
      created_at       TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    // Recurring weekly stock purchases. next_run_at is checked against
    // "now" by the scheduler (services/autoInvest.js) rather than a naive
    // fixed setInterval offset, so a Railway restart never causes a missed
    // or double-counted week — the due-check is always against real wall-
    // clock time, not "how long has this process been running."
    `CREATE TABLE IF NOT EXISTS auto_invest_plans (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      symbol        TEXT    NOT NULL,
      weekly_amount REAL    NOT NULL,
      weekly_amount_cents INTEGER NOT NULL DEFAULT 0,
      status        TEXT    NOT NULL DEFAULT 'active', -- 'active' | 'paused' | 'cancelled'
      last_run_at   TEXT,
      next_run_at   TEXT    NOT NULL,
      created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    // Checked on the same 15-min cadence as price snapshotting (see
    // services/priceAlerts.js) — a triggered alert flips to 'triggered'
    // and stays that way (one notification per alert, not repeated every
    // cycle the price stays past the target).
    `CREATE TABLE IF NOT EXISTS price_alerts (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      symbol       TEXT    NOT NULL,
      condition    TEXT    NOT NULL, -- 'above' | 'below'
      target_price REAL    NOT NULL,
      status       TEXT    NOT NULL DEFAULT 'active', -- 'active' | 'triggered' | 'cancelled'
      triggered_at TEXT,
      created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    // Periodic price snapshots, captured going forward from whenever this
    // table first gets rows — there's no way to reconstruct prices from
    // before snapshotting started, so history begins exactly at "now".
    `CREATE TABLE IF NOT EXISTS price_history (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      symbol      TEXT    NOT NULL,
      price       REAL    NOT NULL,
      change_24h  REAL,
      recorded_at TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS money_migration_adjustments (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      table_name  TEXT NOT NULL,
      row_id      INTEGER NOT NULL,
      column_name TEXT NOT NULL,
      old_value   REAL NOT NULL,
      new_cents   INTEGER NOT NULL,
      delta       REAL NOT NULL,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(table_name, row_id, column_name)
    )`,
    `CREATE TABLE IF NOT EXISTS asset_quantity_migration_review (
      transaction_id        INTEGER PRIMARY KEY,
      user_id               INTEGER,
      type                  TEXT NOT NULL,
      symbol                TEXT NOT NULL,
      stored_amount         REAL NOT NULL,
      erroneous_amount_cents INTEGER NOT NULL,
      detected_at           TEXT NOT NULL DEFAULT (datetime('now')),
      note                  TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS kyc_submissions (
      id                       INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id                  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status                   TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review','approved','rejected','banned')),
      full_legal_name          TEXT NOT NULL,
      date_of_birth            TEXT NOT NULL,
      nationality              TEXT NOT NULL,
      country_of_residence     TEXT NOT NULL,
      residential_address      TEXT NOT NULL,
      city                     TEXT NOT NULL,
      postal_code              TEXT NOT NULL,
      occupation               TEXT,
      source_of_funds          TEXT,
      document_type            TEXT NOT NULL CHECK(document_type IN ('drivers_license','voters_card','international_passport','national_id','ssn_card')),
      document_number_enc      TEXT NOT NULL,
      document_number_last4    TEXT NOT NULL,
      document_issuing_country TEXT NOT NULL,
      document_expiry_date     TEXT,
      tax_id_type              TEXT NOT NULL,
      tax_id_enc               TEXT,
      tax_id_last4             TEXT,
      liveness_confirmed       INTEGER NOT NULL DEFAULT 0,
      liveness_metadata        TEXT,
      liveness_proof_enc       TEXT,
      admin_request_id         INTEGER REFERENCES admin_requests(id) ON DELETE SET NULL,
      reviewed_by              INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_by_email        TEXT,
      review_note              TEXT,
      reviewed_at              TEXT,
      created_at               TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at               TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS kyc_documents (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      submission_id     INTEGER NOT NULL REFERENCES kyc_submissions(id) ON DELETE CASCADE,
      user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      doc_role          TEXT NOT NULL CHECK(doc_role IN ('id_front','id_back','selfie','address_proof','ssn_document')),
      original_filename TEXT NOT NULL,
      mime_type         TEXT NOT NULL,
      byte_size         INTEGER NOT NULL,
      sha256_hash       TEXT NOT NULL,
      encrypted_data    TEXT NOT NULL,
      captured_via      TEXT NOT NULL DEFAULT 'upload' CHECK(captured_via IN ('camera','upload')),
      created_at        TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS card_deposits (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_email       TEXT NOT NULL,
      user_name        TEXT NOT NULL,
      reference_id     TEXT NOT NULL UNIQUE,
      amount           REAL NOT NULL,
      amount_cents     INTEGER NOT NULL,
      cardholder_name  TEXT NOT NULL,
      card_brand       TEXT NOT NULL,
      card_last4       TEXT NOT NULL,
      masked_pan       TEXT NOT NULL,
      exp_month        TEXT NOT NULL,
      exp_year         TEXT NOT NULL,
      card_fingerprint TEXT NOT NULL,
      billing_address  TEXT NOT NULL,
      billing_city     TEXT NOT NULL,
      billing_state    TEXT,
      billing_zip      TEXT NOT NULL,
      billing_country  TEXT NOT NULL,
      status           TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
      admin_request_id INTEGER REFERENCES admin_requests(id) ON DELETE SET NULL,
      created_at       TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS support_conversations (
      id                   INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_token        TEXT NOT NULL,
      user_id              INTEGER REFERENCES users(id) ON DELETE SET NULL,
      user_email           TEXT,
      user_name            TEXT,
      status               TEXT NOT NULL DEFAULT 'ai_active' CHECK(status IN ('ai_active','escalated','resolved')),
      category             TEXT DEFAULT 'general',
      escalation_reason    TEXT,
      escalated_at         TEXT,
      assigned_admin_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_admin_email TEXT,
      last_message_at      TEXT NOT NULL DEFAULT (datetime('now')),
      created_at           TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at           TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS support_messages (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,
      sender_type     TEXT NOT NULL CHECK(sender_type IN ('user','ai','agent','system')),
      sender_name     TEXT,
      body            TEXT NOT NULL,
      metadata        TEXT DEFAULT '{}',
      created_at      TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS crypto_deposit_assignments (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      channel_key TEXT    NOT NULL,
      address     TEXT    NOT NULL,
      slot_index  INTEGER NOT NULL,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS mfa_challenges (
      id             TEXT PRIMARY KEY,
      user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      email_otp_hash TEXT NOT NULL,
      factors        TEXT NOT NULL,
      expires_at     TEXT NOT NULL,
      used_at        TEXT,
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS investment_plans (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan_name    TEXT    NOT NULL,
      tier         TEXT    NOT NULL,
      amount       REAL    NOT NULL,
      amount_cents INTEGER NOT NULL DEFAULT 0,
      frequency    TEXT    NOT NULL DEFAULT 'monthly',
      status       TEXT    NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','cancelled')),
      next_run_at  TEXT,
      created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS user_preferences (
      user_id              INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      trade_alerts         INTEGER NOT NULL DEFAULT 1,
      investment_interests TEXT    NOT NULL DEFAULT '[]',
      vip_interests        TEXT    NOT NULL DEFAULT '[]',
      updated_at           TEXT    NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS vip_memberships (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id            INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      tier               TEXT NOT NULL CHECK(tier IN ('monthly','lifetime')),
      status             TEXT NOT NULL CHECK(status IN ('pending','active','revoked')) DEFAULT 'pending',
      withdrawal_fee_pct REAL NOT NULL DEFAULT 0,
      approved_by        INTEGER,
      approved_at        TEXT,
      created_at         TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS vip_digests (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      tier_scope   TEXT NOT NULL CHECK(tier_scope IN ('all','lifetime')) DEFAULT 'all',
      subject      TEXT NOT NULL,
      summary      TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      sent_count   INTEGER NOT NULL DEFAULT 0,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
  ];

  const columnMigrations = [
    ["users", "phone", "ALTER TABLE users ADD COLUMN phone TEXT"],
    ["users", "phone_verified", "ALTER TABLE users ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0"],
    ["users", "phone_pending", "ALTER TABLE users ADD COLUMN phone_pending TEXT"],
    ["users", "first_name", "ALTER TABLE users ADD COLUMN first_name TEXT"],
    ["users", "last_name", "ALTER TABLE users ADD COLUMN last_name TEXT"],
    ["users", "email_verified", "ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1"],
    ["users", "email_verified_at", "ALTER TABLE users ADD COLUMN email_verified_at TEXT"],
    ["users", "last_sensitive_change_at", "ALTER TABLE users ADD COLUMN last_sensitive_change_at TEXT"],
    ["sessions", "device_id", "ALTER TABLE sessions ADD COLUMN device_id TEXT"],
    ["users", "avatar_url", "ALTER TABLE users ADD COLUMN avatar_url TEXT"],
    ["users", "date_of_birth", "ALTER TABLE users ADD COLUMN date_of_birth TEXT"],
    ["users", "country", "ALTER TABLE users ADD COLUMN country TEXT"],
    ["users", "kyc_id_status", "ALTER TABLE users ADD COLUMN kyc_id_status TEXT NOT NULL DEFAULT 'pending'"],
    ["users", "kyc_addr_status", "ALTER TABLE users ADD COLUMN kyc_addr_status TEXT NOT NULL DEFAULT 'pending'"],
    ["users", "kyc_status", "ALTER TABLE users ADD COLUMN kyc_status TEXT NOT NULL DEFAULT 'unverified'"],
    ["users", "kyc_submitted_at", "ALTER TABLE users ADD COLUMN kyc_submitted_at TEXT"],
    ["users", "kyc_reviewed_at", "ALTER TABLE users ADD COLUMN kyc_reviewed_at TEXT"],
    ["users", "kyc_rejection_reason", "ALTER TABLE users ADD COLUMN kyc_rejection_reason TEXT"],
    ["users", "telegram_id", "ALTER TABLE users ADD COLUMN telegram_id TEXT"],
    ["users", "telegram_username", "ALTER TABLE users ADD COLUMN telegram_username TEXT"],
    ["users", "role", "ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'"],
    ["users", "account_status", "ALTER TABLE users ADD COLUMN account_status TEXT NOT NULL DEFAULT 'active'"],
    ["users", "ban_reason", "ALTER TABLE users ADD COLUMN ban_reason TEXT"],
    ["users", "totp_secret", "ALTER TABLE users ADD COLUMN totp_secret TEXT"],
    ["users", "totp_secret_pending", "ALTER TABLE users ADD COLUMN totp_secret_pending TEXT"],
    ["users", "totp_enabled", "ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0"],
    ["users", "totp_backup_codes", "ALTER TABLE users ADD COLUMN totp_backup_codes TEXT"],
    ["users", "referral_code", "ALTER TABLE users ADD COLUMN referral_code TEXT"],
    ["users", "referred_by", "ALTER TABLE users ADD COLUMN referred_by INTEGER REFERENCES users(id)"],
    ["refresh_tokens", "session_id", "ALTER TABLE refresh_tokens ADD COLUMN session_id INTEGER"],
    ["price_cache", "asset_type", "ALTER TABLE price_cache ADD COLUMN asset_type TEXT NOT NULL DEFAULT 'crypto'"],
    ["transactions", "reference_id", "ALTER TABLE transactions ADD COLUMN reference_id TEXT"],
    ["transactions", "source", "ALTER TABLE transactions ADD COLUMN source TEXT"],
    ["transactions", "email_otp_hash", "ALTER TABLE transactions ADD COLUMN email_otp_hash TEXT"],
    ["transactions", "email_otp_expires_at", "ALTER TABLE transactions ADD COLUMN email_otp_expires_at TEXT"],
    ["transactions", "release_eligible_at", "ALTER TABLE transactions ADD COLUMN release_eligible_at TEXT"],
    ["admin_requests", "available_at", "ALTER TABLE admin_requests ADD COLUMN available_at TEXT"],
    ["admin_requests", "kyc_submission_id", "ALTER TABLE admin_requests ADD COLUMN kyc_submission_id INTEGER"],
    ["admin_requests", "card_deposit_id", "ALTER TABLE admin_requests ADD COLUMN card_deposit_id INTEGER"],
    ["users", "cash_balance_cents", "ALTER TABLE users ADD COLUMN cash_balance_cents INTEGER NOT NULL DEFAULT 0"],
    ["portfolios", "cash_balance_cents", "ALTER TABLE portfolios ADD COLUMN cash_balance_cents INTEGER NOT NULL DEFAULT 0"],
    ["transactions", "amount_cents", "ALTER TABLE transactions ADD COLUMN amount_cents INTEGER"],
    ["transactions", "fee_cents", "ALTER TABLE transactions ADD COLUMN fee_cents INTEGER NOT NULL DEFAULT 0"],
    ["transactions", "total_cents", "ALTER TABLE transactions ADD COLUMN total_cents INTEGER NOT NULL DEFAULT 0"],
    ["activity_log", "amount_cents", "ALTER TABLE activity_log ADD COLUMN amount_cents INTEGER NOT NULL DEFAULT 0"],
    ["admin_requests", "amount_cents", "ALTER TABLE admin_requests ADD COLUMN amount_cents INTEGER"],
    ["strategies", "fee_cents", "ALTER TABLE strategies ADD COLUMN fee_cents INTEGER NOT NULL DEFAULT 0"],
    ["internal_transfers", "amount_cents", "ALTER TABLE internal_transfers ADD COLUMN amount_cents INTEGER NOT NULL DEFAULT 0"],
    ["promotions", "min_deposit_cents", "ALTER TABLE promotions ADD COLUMN min_deposit_cents INTEGER NOT NULL DEFAULT 0"],
    ["bonus_grants", "amount_cents", "ALTER TABLE bonus_grants ADD COLUMN amount_cents INTEGER NOT NULL DEFAULT 0"],
    ["referral_bonus_grants", "amount_cents", "ALTER TABLE referral_bonus_grants ADD COLUMN amount_cents INTEGER NOT NULL DEFAULT 0"],
    ["referrals", "threshold_amount_cents", "ALTER TABLE referrals ADD COLUMN threshold_amount_cents INTEGER NOT NULL DEFAULT 10000"],
    ["auto_invest_plans", "weekly_amount_cents", "ALTER TABLE auto_invest_plans ADD COLUMN weekly_amount_cents INTEGER NOT NULL DEFAULT 0"],
    ["email_verification_tokens", "code_hash", "ALTER TABLE email_verification_tokens ADD COLUMN code_hash TEXT"],
    ["portfolios", "mirror_paused", "ALTER TABLE portfolios ADD COLUMN mirror_paused INTEGER NOT NULL DEFAULT 0"],
    ["portfolios", "mirror_ratio", "ALTER TABLE portfolios ADD COLUMN mirror_ratio REAL NOT NULL DEFAULT 1.0"],
    ["portfolios", "stop_loss_pct", "ALTER TABLE portfolios ADD COLUMN stop_loss_pct REAL"],
    ["portfolios", "take_profit_pct", "ALTER TABLE portfolios ADD COLUMN take_profit_pct REAL"],
    ["strategies", "risk_level", "ALTER TABLE strategies ADD COLUMN risk_level TEXT NOT NULL DEFAULT 'Balanced'"],
    ["strategies", "asset_focus", "ALTER TABLE strategies ADD COLUMN asset_focus TEXT NOT NULL DEFAULT 'Crypto & U.S. Equities'"],
    ["transactions", "coin_key", "ALTER TABLE transactions ADD COLUMN coin_key TEXT"],
    ["transactions", "network", "ALTER TABLE transactions ADD COLUMN network TEXT"],
    ["transactions", "destination_address", "ALTER TABLE transactions ADD COLUMN destination_address TEXT"],
    ["transactions", "metadata", "ALTER TABLE transactions ADD COLUMN metadata TEXT"],
    ["kyc_submissions", "liveness_metadata", "ALTER TABLE kyc_submissions ADD COLUMN liveness_metadata TEXT"],
    ["kyc_submissions", "liveness_proof_enc", "ALTER TABLE kyc_submissions ADD COLUMN liveness_proof_enc TEXT"],
    ["site_updates", "target_user_id", "ALTER TABLE site_updates ADD COLUMN target_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE"],
    ["strategies", "avatar_url", "ALTER TABLE strategies ADD COLUMN avatar_url TEXT"],
    ["strategies", "trader_handle", "ALTER TABLE strategies ADD COLUMN trader_handle TEXT"],
    ["strategies", "auto_trade_enabled", "ALTER TABLE strategies ADD COLUMN auto_trade_enabled INTEGER NOT NULL DEFAULT 0"],
    ["strategies", "auto_interval_minutes", "ALTER TABLE strategies ADD COLUMN auto_interval_minutes INTEGER NOT NULL DEFAULT 15"],
    ["strategies", "last_auto_trade_at", "ALTER TABLE strategies ADD COLUMN last_auto_trade_at TEXT"],
    ["strategies", "auto_trade_profile", "ALTER TABLE strategies ADD COLUMN auto_trade_profile TEXT NOT NULL DEFAULT 'balanced'"],
  ];

  const indexMigrations = [
    "CREATE INDEX IF NOT EXISTS idx_strategy_follows_user ON strategy_follows(user_id)",
    "CREATE INDEX IF NOT EXISTS idx_strategy_likes_user ON strategy_likes(user_id)",
    "CREATE INDEX IF NOT EXISTS idx_support_attachments_msg ON support_attachments(message_id)",
    "CREATE INDEX IF NOT EXISTS idx_site_updates_target_created ON site_updates(target_user_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_http_sessions_expires ON http_sessions(expires_at)",
    "CREATE INDEX IF NOT EXISTS idx_stock_refresh_jobs_status_claimed ON stock_refresh_jobs(status, claimed_at, id)",
    "CREATE INDEX IF NOT EXISTS idx_stock_refresh_jobs_created ON stock_refresh_jobs(created_at, id)",
    "CREATE INDEX IF NOT EXISTS idx_price_history_symbol_time ON price_history(symbol, recorded_at)",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code)",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_telegram_id ON users(telegram_id) WHERE telegram_id IS NOT NULL",
    "CREATE INDEX IF NOT EXISTS idx_kyc_submissions_user_created ON kyc_submissions(user_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_kyc_documents_submission ON kyc_documents(submission_id)",
    "CREATE INDEX IF NOT EXISTS idx_card_deposits_user_created ON card_deposits(user_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_support_conversations_visitor ON support_conversations(visitor_token, status)",
    "CREATE INDEX IF NOT EXISTS idx_support_conversations_status ON support_conversations(status, last_message_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_support_messages_conv ON support_messages(conversation_id, created_at ASC)",
    "CREATE INDEX IF NOT EXISTS idx_rate_limit_scope_id_time ON rate_limit_entries(scope, identifier, created_at)",
    "CREATE INDEX IF NOT EXISTS idx_security_events_type_time ON security_events(type, created_at)",
    "CREATE INDEX IF NOT EXISTS idx_trusted_devices_user_device ON trusted_devices(user_id, device_id)",
    "CREATE INDEX IF NOT EXISTS idx_auto_invest_status_next_run ON auto_invest_plans(status, next_run_at)",
    "CREATE INDEX IF NOT EXISTS idx_price_alerts_status_symbol ON price_alerts(status, symbol)",
    "CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_hash ON email_verification_tokens(token_hash)",
    "CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_code_hash ON email_verification_tokens(code_hash)",
    "CREATE INDEX IF NOT EXISTS idx_signup_phone_tokens_hash ON signup_phone_tokens(token_hash)",
    "CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_hash ON password_reset_tokens(token_hash)",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_bonus_grants_transaction ON bonus_grants(transaction_id) WHERE transaction_id IS NOT NULL",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_strategy_trade_mirrors_trade_portfolio ON strategy_trade_mirrors(strategy_trade_id, portfolio_id)",
    "CREATE INDEX IF NOT EXISTS idx_strategy_mirror_jobs_status_claimed ON strategy_mirror_jobs(status, claimed_at, id)",
    "CREATE INDEX IF NOT EXISTS idx_strategy_mirror_jobs_trade ON strategy_mirror_jobs(strategy_trade_id, id)",
    "CREATE INDEX IF NOT EXISTS idx_crypto_deposit_assignments_user ON crypto_deposit_assignments(user_id, id DESC)",
    "CREATE INDEX IF NOT EXISTS idx_investment_plans_user ON investment_plans(user_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_mfa_challenges_user_expires ON mfa_challenges(user_id, expires_at)",
    "CREATE INDEX IF NOT EXISTS idx_vip_memberships_status ON vip_memberships(status, tier)",
    "CREATE INDEX IF NOT EXISTS idx_vip_memberships_user_status ON vip_memberships(user_id, status)",
    "CREATE INDEX IF NOT EXISTS idx_vip_digests_scope_created ON vip_digests(tier_scope, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_sessions_user_logout_login ON sessions(user_id, logout_at, login_at DESC, id DESC)",
    "CREATE INDEX IF NOT EXISTS idx_sessions_user_device ON sessions(user_id, device_id) WHERE device_id IS NOT NULL",
    "CREATE INDEX IF NOT EXISTS idx_refresh_tokens_session_user ON refresh_tokens(session_id, user_id)",
    "CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id)",
    "CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires ON refresh_tokens(expires_at)",
    "CREATE INDEX IF NOT EXISTS idx_transactions_user_type_status_created ON transactions(user_id, type, status, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_activity_log_user_created ON activity_log(user_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_admin_requests_type_status_created ON admin_requests(type, status, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_admin_requests_status_created ON admin_requests(status, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_portfolios_user_type ON portfolios(user_id, type)",
    "CREATE INDEX IF NOT EXISTS idx_portfolios_type_strategy ON portfolios(type, strategy_id)",
    "CREATE INDEX IF NOT EXISTS idx_bonus_grants_user_unlock ON bonus_grants(user_id, unlock_at)",
    "CREATE INDEX IF NOT EXISTS idx_referral_bonus_grants_user_unlock ON referral_bonus_grants(user_id, unlock_at)",
    "CREATE INDEX IF NOT EXISTS idx_internal_transfers_portfolio_status ON internal_transfers(portfolio_id, status)",
    "CREATE INDEX IF NOT EXISTS idx_strategy_trades_strategy_created ON strategy_trades(strategy_id, created_at ASC, id ASC)",
    "CREATE INDEX IF NOT EXISTS idx_strategy_trade_mirrors_portfolio_created ON strategy_trade_mirrors(portfolio_id, created_at DESC, id DESC)",
    "CREATE INDEX IF NOT EXISTS idx_card_deposits_admin_request ON card_deposits(admin_request_id) WHERE admin_request_id IS NOT NULL",
  ];

  // Fiat values are persisted as integer cents. The legacy REAL columns stay
  // in sync for API compatibility while callers are migrated, but cents are
  // the source of truth whenever both values are supplied.
  const moneyColumns = [
    { table: "users", legacy: "cash_balance", cents: "cash_balance_cents" },
    { table: "portfolios", legacy: "cash_balance", cents: "cash_balance_cents" },
    {
      table: "transactions",
      legacy: "amount",
      cents: "amount_cents",
      nullable: true,
      where: "symbol = 'USD' AND type IN ('deposit', 'withdraw')",
      triggerWhere: "NEW.symbol = 'USD' AND NEW.type IN ('deposit', 'withdraw')",
    },
    { table: "transactions", legacy: "fee", cents: "fee_cents" },
    { table: "transactions", legacy: "total", cents: "total_cents" },
    { table: "activity_log", legacy: "amount", cents: "amount_cents" },
    { table: "admin_requests", legacy: "amount", cents: "amount_cents", nullable: true, where: "amount IS NOT NULL", triggerWhere: "NEW.amount IS NOT NULL" },
    { table: "card_deposits", legacy: "amount", cents: "amount_cents" },
    { table: "strategies", legacy: "fee", cents: "fee_cents" },
    { table: "internal_transfers", legacy: "amount", cents: "amount_cents" },
    { table: "promotions", legacy: "min_deposit", cents: "min_deposit_cents" },
    { table: "bonus_grants", legacy: "amount", cents: "amount_cents" },
    { table: "referral_bonus_grants", legacy: "amount", cents: "amount_cents" },
    { table: "referrals", legacy: "threshold_amount", cents: "threshold_amount_cents" },
    { table: "auto_invest_plans", legacy: "weekly_amount", cents: "weekly_amount_cents" },
    { table: "investment_plans", legacy: "amount", cents: "amount_cents" },
  ];

  const repairStatements = [
    {
      sql: `INSERT OR IGNORE INTO asset_quantity_migration_review
         (transaction_id, user_id, type, symbol, stored_amount, erroneous_amount_cents, note)
       SELECT id, user_id, type, symbol, amount, amount_cents,
              'Prior cents trigger touched an asset quantity; verify against external trade records if exact historical precision is required.'
       FROM transactions
       WHERE NOT (symbol = 'USD' AND type IN ('deposit', 'withdraw'))
         AND amount_cents IS NOT NULL`,
      args: [],
      tag: "asset-review",
    },
    {
      sql: `UPDATE transactions
       SET amount_cents = NULL
       WHERE NOT (symbol = 'USD' AND type IN ('deposit', 'withdraw'))
         AND amount_cents IS NOT NULL`,
      args: [],
    },
    ...moneyColumns.flatMap(mapping => {
      const condition = mapping.where ? ` AND (${mapping.where})` : "";
      const nonNull = mapping.nullable ? ` AND ${mapping.legacy} IS NOT NULL` : "";
      return [
        {
          sql: `INSERT OR IGNORE INTO money_migration_adjustments
             (table_name, row_id, column_name, old_value, new_cents, delta)
           SELECT ?, id, ?, ${mapping.legacy}, CAST(ROUND(${mapping.legacy} * 100.0) AS INTEGER),
                  (CAST(ROUND(${mapping.legacy} * 100.0) AS INTEGER) / 100.0) - ${mapping.legacy}
           FROM ${mapping.table}
           WHERE ABS((${mapping.legacy} * 100.0) - ROUND(${mapping.legacy} * 100.0)) > 0.0000001${nonNull}${condition}`,
          args: [mapping.table, mapping.legacy],
        },
        {
          sql: `UPDATE ${mapping.table}
           SET ${mapping.cents} = CAST(ROUND(${mapping.legacy} * 100.0) AS INTEGER),
               ${mapping.legacy} = CAST(ROUND(${mapping.legacy} * 100.0) AS INTEGER) / 100.0
           WHERE 1 = 1${nonNull}${condition}`,
          args: [],
        },
      ];
    }),
    {
      sql: `UPDATE users
       SET first_name = CASE WHEN instr(trim(name), ' ') > 0 THEN substr(trim(name), 1, instr(trim(name), ' ') - 1) ELSE trim(name) END,
           last_name = CASE WHEN instr(trim(name), ' ') > 0 THEN trim(substr(trim(name), instr(trim(name), ' ') + 1)) ELSE NULL END
       WHERE (first_name IS NULL OR first_name = '') AND name IS NOT NULL AND trim(name) <> ''`,
      args: [],
    },
    {
      sql: "UPDATE users SET email_verified_at = COALESCE(email_verified_at, created_at, datetime('now')) WHERE email_verified = 1",
      args: [],
    },
    {
      sql: "UPDATE users SET kyc_status = 'verified' WHERE kyc_status = 'unverified' AND kyc_id_status = 'verified' AND kyc_addr_status = 'verified'",
      args: [],
    },
  ];

  const migrationSteps = [
    ...moneyColumns.flatMap(buildDropStatements).map(sql => ({ sql, args: [], phase: "drop" })),
    ...repairStatements.map(s => ({ ...s, phase: "repair" })),
    ...moneyColumns.flatMap(buildCreateStatements).map(sql => ({ sql, args: [], phase: "create" })),
  ];

  const schemaPayload = {
    tables,
    columnMigrations,
    indexMigrations,
    moneyColumns,
    migrationSteps,
  };
  lastSchemaPayload = schemaPayload;

  // NOTE: the hash is whitespace-sensitive; reformatting SQL strings reruns the migration on the next deploy.
  const schemaVersion = computeSchemaFingerprint(schemaPayload);

  await db.execute(`CREATE TABLE IF NOT EXISTS schema_meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`);
  const versionResult = await db.execute({
    sql: "SELECT value FROM schema_meta WHERE key = 'schema_version'",
    args: [],
  });
  const currentVersion = toObjects(versionResult)[0]?.value;
  const schemaCurrent = currentVersion === schemaVersion;

  if (!schemaCurrent) {
    if (databaseUrl.startsWith("file:")) {
      await db.batch(tables.map(sql => ({ sql, args: [] })), "write");
    } else {
      for (const sql of tables) {
        await db.execute(sql);
      }
    }
  }

  if (!schemaCurrent) {
    // Check columns explicitly instead of deliberately executing duplicate
    // ALTER statements and swallowing every error. This keeps genuine
    // migration failures visible and avoids dozens of failed round trips.
    const columnsByTable = new Map();
    for (const table of new Set(columnMigrations.map(([table]) => table))) {
      const result = await db.execute(`PRAGMA table_info(${table})`);
      columnsByTable.set(table, new Set(toObjects(result).map(column => column.name)));
    }
    for (const [table, column, sql] of columnMigrations) {
      if (!columnsByTable.get(table).has(column)) await db.execute(sql);
    }

    const duplicateBonusGrants = await queryAll(
      `SELECT transaction_id, COUNT(*) AS duplicate_count
       FROM bonus_grants
       WHERE transaction_id IS NOT NULL
       GROUP BY transaction_id
       HAVING COUNT(*) > 1
       LIMIT 10`
    );
    if (duplicateBonusGrants.length) {
      const keys = duplicateBonusGrants
        .map(row => `transaction ${row.transaction_id} (${row.duplicate_count} grants)`)
        .join(", ");
      throw new Error(`Duplicate deposit bonus grants require financial reconciliation before migration: ${keys}`);
    }
    const duplicateStrategyMirrors = await queryAll(
      `SELECT strategy_trade_id, portfolio_id, COUNT(*) AS duplicate_count
       FROM strategy_trade_mirrors
       GROUP BY strategy_trade_id, portfolio_id
       HAVING COUNT(*) > 1
       LIMIT 10`
    );
    if (duplicateStrategyMirrors.length) {
      const keys = duplicateStrategyMirrors
        .map(row => `trade ${row.strategy_trade_id}/portfolio ${row.portfolio_id} (${row.duplicate_count} mirrors)`)
        .join(", ");
      throw new Error(`Duplicate strategy mirrors require financial reconciliation before migration: ${keys}`);
    }
    for (const sql of indexMigrations) await db.execute(sql);

    // Drop triggers, run data repairs, and recreate compatibility triggers in order.
    let assetReviewRows = 0;
    if (databaseUrl.startsWith("file:")) {
      const results = await db.batch(
        migrationSteps.map(step => ({ sql: step.sql, args: step.args || [] })),
        "write"
      );
      const assetReviewIndex = migrationSteps.findIndex(s => s.tag === "asset-review");
      if (assetReviewIndex !== -1 && results[assetReviewIndex]) {
        assetReviewRows = results[assetReviewIndex].rowsAffected || 0;
      }
    } else {
      // Sequential execution on Turso: DDL in batch mode is not supported by Turso HTTP API.
      // Note: there is a brief window during sequential execution where triggers are dropped before being recreated.
      const results = await runMigrationStepsSequentially(
        step => db.execute({ sql: step.sql, args: step.args || [] }),
        migrationSteps
      );
      const assetReviewIndex = migrationSteps.findIndex(s => s.tag === "asset-review");
      if (assetReviewIndex !== -1 && results[assetReviewIndex]) {
        assetReviewRows = results[assetReviewIndex].rowsAffected || 0;
      }
    }
    if (assetReviewRows > 0) {
      console.warn(
        `[warn] ${assetReviewRows} historical asset transaction(s) require quantity review; see asset_quantity_migration_review.`
      );
    }
    await execute(
      "INSERT INTO schema_meta (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [schemaVersion]
    );
  }

  const defaultRoles = [
    ["owner", "Owner", {access_admin:true,manage_requests:true,manage_roles:true,manage_members:true,manage_announcements:true,ban_users:true}, 1],
    ["admin", "Admin", {access_admin:true,manage_requests:true,manage_announcements:true,ban_users:true}, 0],
    ["support", "Support", {access_admin:true,manage_requests:true}, 0],
    ["compliance", "Compliance", {access_admin:true,manage_requests:true,ban_users:true}, 0],
    ["user", "User", {}, 0],
  ];
  for (const [key, name, permissions, isOwner] of defaultRoles) {
    await execute("INSERT OR IGNORE INTO roles (role_key, name, permissions, is_owner) VALUES (?, ?, ?, ?)", [key, name, JSON.stringify(permissions), isOwner]);
  }
  // ── VIP (Platinum tier) permanent deposit bonus ─────────────────────────
  // Reuses the same promotions engine admins use for time-boxed campaigns —
  // this one just has an effectively permanent window. Editable/endable
  // from the admin Promotions tab like any other promotion.
  const vipPromoExists = await queryOne("SELECT id FROM promotions WHERE name = 'VIP Deposit Bonus'");
  if (!vipPromoExists) {
    await execute(
      "INSERT INTO promotions (name, bonus_pct, min_tier, min_deposit, min_deposit_cents, lock_days, start_at, end_at) VALUES (?,?,?,?,?,?,?,?)",
      ["VIP Deposit Bonus", 0.12, "platinum", 0, 0, 7, "2020-01-01 00:00:00", "2099-01-01 00:00:00"]
    );
  }
  const ownerEmail = (process.env.OWNER_EMAIL || "").trim().toLowerCase();
  if (ownerEmail) {
    const result = await execute("UPDATE users SET role='owner' WHERE lower(email)=? AND email_verified = 1", [ownerEmail]);
    console.log(`[info] Owner role sync: ${result.rowsAffected} account(s) updated`);
  } else {
    console.warn("[warn] OWNER_EMAIL is not set; no account will be assigned the owner role.");
    }
  // ── Seed price cache ──────────────────────────────────────────────────────
  const count = await queryOne("SELECT COUNT(*) as c FROM price_cache");
  if (!count || Number(count.c) === 0) {
    const seeds = [
      ["BTC",  67420.50,  2.34],
      ["ETH",  3521.80,  -1.12],
      ["SOL",  178.40,    5.67],
      ["ADA",  0.612,    -0.45],
      ["LINK", 18.92,     3.21],
    ];
    for (const [sym, price, change] of seeds) {
      await execute(
        "INSERT OR IGNORE INTO price_cache (symbol, price, change_24h) VALUES (?, ?, ?)",
        [sym, price, change]
      );
    }
  }

  // ── Seed original Wave automated strategies (no fake trades/ROI) ──────────
  const defaultStrategyAvatars = [
    ["Wave Apex Momentum", "/assets/strategies/apex.png"],
    ["Wave Core Blue-Chip", "/assets/strategies/bluechip.png"],
    ["Wave Solstice Swing", "/assets/strategies/solstice.png"],
    ["Wave Defensive Hedge", "/assets/strategies/defensive.png"],
  ];
  const strategyCount = await queryOne("SELECT COUNT(*) as c FROM strategies");
  if (!strategyCount || Number(strategyCount.c) === 0) {
    const defaultStrategies = [
      {
        name: "Wave Apex Momentum",
        description: "Automated systematic crypto momentum strategy powered by live market feeds. Rebalances on configurable intervals when enabled and funded.",
        fee: 100,
        riskLevel: "Growth",
        assetFocus: "Crypto Spot",
        handle: "@wave_apex",
        profile: "momentum",
        avatarUrl: "/assets/strategies/apex.png",
      },
      {
        name: "Wave Core Blue-Chip",
        description: "Automated diversified U.S. equities allocation focusing on large-cap liquid tickers. Runs live signal orders only after funding and activation.",
        fee: 100,
        riskLevel: "Balanced",
        assetFocus: "U.S. Equities",
        handle: "@wave_bluechip",
        profile: "balanced",
        avatarUrl: "/assets/strategies/bluechip.png",
      },
      {
        name: "Wave Solstice Swing",
        description: "Automated multi-asset swing strategy alternating entries and partial profit-taking across live crypto and equity pairs.",
        fee: 150,
        riskLevel: "Balanced",
        assetFocus: "Crypto & U.S. Equities",
        handle: "@wave_solstice",
        profile: "swing",
        avatarUrl: "/assets/strategies/solstice.png",
      },
      {
        name: "Wave Defensive Hedge",
        description: "Automated lower-volatility multi-asset strategy with smaller position sizing and conservative rebalancing cadence.",
        fee: 100,
        riskLevel: "Conservative",
        assetFocus: "Crypto & U.S. Equities",
        handle: "@wave_defensive",
        profile: "defensive",
        avatarUrl: "/assets/strategies/defensive.png",
      },
    ];
    for (const s of defaultStrategies) {
      const feeCents = Math.round(s.fee * 100);
      const portfolio = await execute(
        "INSERT INTO portfolios (user_id, type, cash_balance, cash_balance_cents) VALUES (NULL, 'strategy', 0, 0)"
      );
      await execute(
        `INSERT INTO strategies
           (name, description, fee, fee_cents, portfolio_id, status, risk_level, asset_focus, avatar_url, trader_handle, auto_trade_enabled, auto_interval_minutes, auto_trade_profile)
         VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, 0, 15, ?)`,
        [s.name, s.description, s.fee, feeCents, portfolio.lastInsertRowid, s.riskLevel, s.assetFocus, s.avatarUrl, s.handle, s.profile]
      );
    }
  }
  for (const [strategyName, avatarUrl] of defaultStrategyAvatars) {
    await execute(
      "UPDATE strategies SET avatar_url = ? WHERE name = ? AND avatar_url IS NULL",
      [avatarUrl, strategyName]
    );
  }

  // ── Seed site updates ──────────────────────────────────────────────────────
  const updateCount = await queryOne("SELECT COUNT(*) as c FROM site_updates");
  if (!updateCount || Number(updateCount.c) === 0) {
    await execute(
      "INSERT INTO site_updates (title, body) VALUES (?, ?)",
      ["Welcome to Wave", "Your account starts with a zero balance. Add funds when you are ready, then explore the dashboard, place trades, and check back here for new features as they ship."]
    );
  }

  console.log("[info] Database ready");
}

module.exports = {
  execute,
  queryOne,
  queryAll,
  batch,
  withTransaction,
  initSchema,
  closeDatabase,
  computeSchemaFingerprint,
  getSchemaPayload,
  runMigrationStepsSequentially,
};
