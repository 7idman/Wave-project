/**
 * services/adminCopilot.js
 * Strictly scoped Admin Assistant limited ONLY to:
 *   1. Signal Copiers (strategies: list, create, update, pause, resume, fund)
 *   2. Account Management (managed portfolios: list, search users, fund cash, allocate asset)
 *   3. Notifications (site_updates: list, send global/individual, delete)
 *
 * Out-of-scope actions (KYC/SSN, CardVault, withdrawals, bans, roles, deletions,
 * secrets, arbitrary SQL) are explicitly refused.
 */

const { queryOne, queryAll, execute, withTransaction } = require("../db");
const { valuePortfolio } = require("./portfolioValuation");
const { notifyUserPush, notifyAdmins } = require("./push");
const { parseMoneyToCents, dollarsFromCents } = require("../utils/money");

const OUT_OF_SCOPE_RE = /\b(ban|unban|restore|revoke|owner|role|permission|kyc|ssn|passport|license|card\s?vault|cardholder|cvv|pan|withdraw|deposit\s+request|approve\s+request|reject\s+request|delete\s+(?:user|account)|password|secret|env|api[_\s]?key|sql|drop\s+table)\b/i;

const ALLOWED_SCOPE_HELP =
  "I can only help with Signal Copiers (create, pause, resume, update, fund, list), Account Management (list managed accounts, search users, fund cash, allocate assets), and Notifications (draft/send global or individual account notices, list, delete).";

function parsePermissions(raw) {
  if (!raw) return {};
  if (typeof raw === "object") return raw;
  try { return JSON.parse(raw); } catch { return {}; }
}

function hasPerm(user, perm) {
  if (!user) return false;
  if (user.role === "owner") return true;
  const perms = parsePermissions(user.permissions);
  return Boolean(perms[perm]);
}

function extractQuoted(text) {
  const m = text.match(/["“”]([^"“”]+)["“”]/);
  return m ? m[1].trim() : "";
}

function extractEmail(text) {
  const m = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return m ? m[0].toLowerCase() : "";
}

function extractAmount(text) {
  const m = text.match(/\$\s*([\d,]+(?:\.\d{1,2})?)/) || text.match(/(?:amount|with|fee|cost|usd)\s*[:=]?\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function extractFee(text) {
  const m = text.match(/fee\s*(?:of|at|is|:|=)?\s*\$?\s*([\d,]+(?:\.\d{1,2})?)/i) || text.match(/\$\s*([\d,]+(?:\.\d{1,2})?)\s*fee/i);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseIntent(rawMessage) {
  const text = String(rawMessage || "").trim();
  const lower = text.toLowerCase();

  // Strictly block out-of-scope keywords unless clearly scoped inside notifications/strategy copy
  const isNotificationDraft = /\b(notif|notification|announce|announcement|message|alert)\b/i.test(lower);
  const isStrategyWrite = /\b(strateg|copier|signal)\b/i.test(lower);
  const isManagedAction = /\b(managed|account\s+management|allocate|fund)\b/i.test(lower);

  if (OUT_OF_SCOPE_RE.test(lower) && !isNotificationDraft && !isStrategyWrite) {
    return { kind: "refuse", reason: "That request is outside my permitted scope." };
  }

  // ── Notifications ──────────────────────────────────────────────────────────
  if (/\b(delete|remove)\b/i.test(lower) && /\b(notif|notification|update|announcement)\b/i.test(lower)) {
    const idMatch = text.match(/#?(\d+)/);
    if (!idMatch) {
      return { kind: "ask", reply: "Please include the notification ID to delete (for example: \"Delete notification 12\")." };
    }
    return {
      kind: "confirm",
      action: {
        type: "delete_notification",
        summary: `Permanently delete notification #${idMatch[1]}`,
        params: { id: Number(idMatch[1]) },
      },
    };
  }

  if (/\b(list|show|view)\b/i.test(lower) && /\b(notif|notification|update|announcement)s?\b/i.test(lower)) {
    return { kind: "read", action: "list_notifications" };
  }

  if (/\b(send|post|write|create|draft|broadcast|push)\b/i.test(lower) && isNotificationDraft) {
    const email = extractEmail(text);
    const bodyMatch =
      text.match(/(?:saying|body|message|text)\s*[:=-]?\s*["“”]?([^"“”\n]+)["“”]?$/i) ||
      text.match(/:\s*["“”]?([^"“”\n]+)["“”]?$/);
    const titleMatch = text.match(/(?:title|titled|subject)\s*[:=-]?\s*["“”]([^"“”]+)["“”]/i);
    const quoted = extractQuoted(text);
    const body = (bodyMatch?.[1] || quoted || "").trim().slice(0, 1200);
    const title = (titleMatch?.[1] || (email ? "Account Notice" : "Platform Update")).trim().slice(0, 140);

    if (!body || body.length < 3) {
      return {
        kind: "ask",
        reply: email
          ? `Sure. Include the message text for ${email}, for example: Send notification to ${email} titled "Account Ready" saying "Your managed portfolio is ready."`
          : "Sure. Include the message text, for example: Send notification to all titled \"Maintenance Notice\" saying \"Scheduled update tonight at 11 PM UTC.\"",
      };
    }

    return {
      kind: "confirm",
      action: {
        type: "send_notification",
        summary: email
          ? `Send private notification "${title}" ONLY to ${email}`
          : `Send global notification "${title}" to ALL accounts`,
        params: {
          recipientMode: email ? "individual" : "all",
          targetEmail: email || null,
          title,
          body,
        },
      },
    };
  }

  // ── Signal Copiers (Strategies) ────────────────────────────────────────────
  if (/\b(list|show|view|all)\b/i.test(lower) && /\b(strateg|copier|signal)/i.test(lower)) {
    return { kind: "read", action: "list_strategies" };
  }

  if (/\b(pause|stop|disable)\b/i.test(lower) && /\b(strateg|copier|signal)/i.test(lower)) {
    const idMatch = text.match(/#?(\d+)/);
    if (!idMatch) return { kind: "ask", reply: "Specify the strategy ID to pause (for example: \"Pause strategy 2\")." };
    return {
      kind: "confirm",
      action: {
        type: "set_strategy_status",
        summary: `Pause Signal Copier strategy #${idMatch[1]}`,
        params: { strategyId: Number(idMatch[1]), status: "paused" },
      },
    };
  }

  if (/\b(resume|activate|unpause|enable)\b/i.test(lower) && /\b(strateg|copier|signal)/i.test(lower)) {
    const idMatch = text.match(/#?(\d+)/);
    if (!idMatch) return { kind: "ask", reply: "Specify the strategy ID to resume (for example: \"Resume strategy 2\")." };
    return {
      kind: "confirm",
      action: {
        type: "set_strategy_status",
        summary: `Resume (activate) Signal Copier strategy #${idMatch[1]}`,
        params: { strategyId: Number(idMatch[1]), status: "active" },
      },
    };
  }

  if (/\bfund\b/i.test(lower) && /\b(strateg|copier|signal)/i.test(lower)) {
    const idMatch = text.match(/(?:strategy|copier|signal)?\s*#?(\d+)/i);
    const amount = extractAmount(text);
    if (!idMatch || !amount || amount <= 0) {
      return { kind: "ask", reply: "Include both the strategy ID and USD amount (for example: \"Fund strategy 1 with $5000\")." };
    }
    return {
      kind: "confirm",
      action: {
        type: "fund_strategy",
        summary: `Add $${amount.toLocaleString()} cash to Signal Copier strategy #${idMatch[1]}`,
        params: { strategyId: Number(idMatch[1]), amount },
      },
    };
  }

  if (/\b(create|new|add|make)\b/i.test(lower) && /\b(strateg|copier|signal)/i.test(lower)) {
    const quoted = extractQuoted(text);
    const namedMatch = text.match(/(?:called|named)\s+["“”]?([A-Za-z0-9 &._-]{2,60})["“”]?/i);
    const rawName = (quoted || namedMatch?.[1] || "").replace(/\s+(with|fee|risk|at)\b.*$/i, "").trim();
    const fee = extractFee(text) ?? 250;
    const riskLevel = /conservative|low\s*risk/i.test(lower)
      ? "Conservative"
      : /growth|aggressive|high\s*risk/i.test(lower)
        ? "Growth"
        : "Balanced";
    const assetFocus = /stock|equit/i.test(lower) && !/crypto|btc|eth/i.test(lower)
      ? "U.S. Equities"
      : /crypto|btc|eth|sol/i.test(lower) && !/stock|equit/i.test(lower)
        ? "Crypto Spot"
        : "Crypto & U.S. Equities";

    if (!rawName || rawName.length < 2) {
      return {
        kind: "ask",
        reply: "Tell me the strategy name, fee, and risk level. Example: Create a Balanced strategy called \"Apex Swing\" with $250 fee.",
      };
    }

    return {
      kind: "confirm",
      action: {
        type: "create_strategy",
        summary: `Create ${riskLevel} Signal Copier "${rawName}" (${assetFocus}, $${fee.toLocaleString()} setup fee)`,
        params: {
          name: rawName,
          description: `${riskLevel} ${assetFocus} allocation strategy managed in Wave Admin Center.`,
          fee,
          riskLevel,
          assetFocus,
        },
      },
    };
  }

  // ── Account Management (Managed Accounts) ──────────────────────────────────
  if (/\b(list|show|view)\b/i.test(lower) && /\bmanaged\b/i.test(lower)) {
    return { kind: "read", action: "list_managed_accounts" };
  }

  if (/\b(search|find|lookup)\b/i.test(lower) && /\b(user|account|member|email)\b/i.test(lower)) {
    const email = extractEmail(text);
    const qMatch = text.match(/(?:search|find|lookup)\s+(?:user|account|member)?\s*["“”]?([^"“”\n]{2,60})["“”]?/i);
    const q = (email || qMatch?.[1] || "").trim();
    if (!q) return { kind: "ask", reply: "Enter a name or email to search (for example: \"Find user alice@example.com\")." };
    return { kind: "read", action: "search_users", params: { q } };
  }

  if (/\b(allocate|assign)\b/i.test(lower) && isManagedAction) {
    const email = extractEmail(text);
    const amtSym = text.match(/([\d,]+(?:\.\d{1,8})?)\s*([A-Z]{2,6})\b/);
    if (!email || !amtSym) {
      return {
        kind: "ask",
        reply: "Include quantity, ticker symbol, and account email. Example: Allocate 0.5 BTC to managed account alice@example.com.",
      };
    }
    const amount = Number(amtSym[1].replace(/,/g, ""));
    const symbol = amtSym[2].toUpperCase();
    return {
      kind: "confirm",
      action: {
        type: "allocate_managed_asset",
        summary: `Allocate ${amount} ${symbol} to ${email}'s managed account`,
        params: { email, symbol, amount },
      },
    };
  }

  if (/\bfund\b/i.test(lower) && isManagedAction) {
    const email = extractEmail(text);
    const amount = extractAmount(text);
    if (!email || !amount || amount <= 0) {
      return {
        kind: "ask",
        reply: "Include the user email and USD amount. Example: Fund managed account for alice@example.com with $1000.",
      };
    }
    return {
      kind: "confirm",
      action: {
        type: "fund_managed_account",
        summary: `Credit $${amount.toLocaleString()} cash to ${email}'s managed account`,
        params: { email, amount },
      },
    };
  }

  return { kind: "help", reply: ALLOWED_SCOPE_HELP };
}

async function runReadAction(action, params = {}) {
  if (action === "list_strategies") {
    const rows = await queryAll(
      "SELECT id, name, fee, status, risk_level, asset_focus, portfolio_id FROM strategies ORDER BY id DESC LIMIT 20"
    );
    if (!rows.length) return { reply: "No Signal Copier strategies exist yet.", data: { strategies: [] } };
    const lines = rows.map(r => `#${r.id} ${r.name} [${r.status}] - ${r.risk_level} - $${Number(r.fee).toLocaleString()} fee (${r.asset_focus})`);
    return { reply: `Active & paused Signal Copiers (${rows.length}):\n${lines.join("\n")}`, data: { strategies: rows } };
  }

  if (action === "list_managed_accounts") {
    const rows = await queryAll(
      `SELECT p.id AS portfolio_id, u.email, u.name, p.cash_balance_cents
       FROM portfolios p JOIN users u ON u.id = p.user_id
       WHERE p.type = 'managed' ORDER BY p.created_at DESC LIMIT 20`
    );
    if (!rows.length) return { reply: "No managed accounts have been opened yet.", data: { accounts: [] } };
    const enriched = [];
    for (const r of rows) {
      const val = await valuePortfolio(r.portfolio_id);
      enriched.push({ portfolioId: r.portfolio_id, email: r.email, name: r.name, totalValue: val.totalValue, cashBalance: val.cashBalance });
    }
    const lines = enriched.map(a => `Portfolio #${a.portfolioId} - ${a.name} (${a.email}) - Total $${a.totalValue.toLocaleString(undefined, { maximumFractionDigits: 2 })}`);
    return { reply: `Managed accounts (${enriched.length}):\n${lines.join("\n")}`, data: { accounts: enriched } };
  }

  if (action === "list_notifications") {
    const rows = await queryAll(
      `SELECT su.id, su.title, su.target_user_id, u.email AS target_email, su.created_at
       FROM site_updates su LEFT JOIN users u ON u.id = su.target_user_id
       ORDER BY su.created_at DESC, su.id DESC LIMIT 15`
    );
    if (!rows.length) return { reply: "No notifications or platform updates found.", data: { updates: [] } };
    const lines = rows.map(r => `#${r.id} "${r.title}" -> ${r.target_email || "All accounts"}`);
    return { reply: `Recent notifications (${rows.length}):\n${lines.join("\n")}`, data: { updates: rows } };
  }

  if (action === "search_users") {
    const like = `%${String(params.q || "").trim()}%`;
    const rows = await queryAll(
      "SELECT id, name, email, account_status FROM users WHERE lower(email) LIKE lower(?) OR lower(name) LIKE lower(?) LIMIT 10",
      [like, like]
    );
    if (!rows.length) return { reply: `No accounts matched "${params.q}".`, data: { users: [] } };
    const lines = rows.map(u => `#${u.id} ${u.name} (${u.email}) [${u.account_status}]`);
    return { reply: `Matching accounts (${rows.length}):\n${lines.join("\n")}`, data: { users: rows } };
  }

  return { reply: ALLOWED_SCOPE_HELP };
}

async function executeConfirmedAction(action, adminUser) {
  const { type, params = {} } = action || {};
  if (!type) return { error: "Missing action type.", status: 400 };

  if (type === "create_strategy") {
    const name = String(params.name || "").trim().slice(0, 120);
    const description = String(params.description || "").trim().slice(0, 500);
    const riskLevel = String(params.riskLevel || "Balanced").trim().slice(0, 60);
    const assetFocus = String(params.assetFocus || "Crypto & U.S. Equities").trim().slice(0, 120);
    const feeCents = parseMoneyToCents(params.fee ?? 0, { allowZero: true });
    const fee = dollarsFromCents(feeCents);
    if (!name) return { error: "Strategy name is required.", status: 400 };

    const created = await withTransaction(async tx => {
      const portfolio = await tx.execute("INSERT INTO portfolios (user_id,type,cash_balance,cash_balance_cents) VALUES (NULL,'strategy',0,0)");
      const strategy = await tx.execute(
        "INSERT INTO strategies (name,description,fee,fee_cents,portfolio_id,status,risk_level,asset_focus) VALUES (?,?,?,?,?,'active',?,?)",
        [name, description, fee, feeCents, portfolio.lastInsertRowid, riskLevel, assetFocus]
      );
      await tx.execute(
        "INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",
        [adminUser.id, adminUser.email, "copilot_create_strategy", adminUser.id, name]
      );
      return { strategyId: strategy.lastInsertRowid };
    });
    return { reply: `Created Signal Copier "${name}" (#${created.strategyId}) with $${fee.toLocaleString()} setup fee.`, refresh: "strategies" };
  }

  if (type === "set_strategy_status") {
    const id = Number(params.strategyId);
    const status = params.status === "paused" ? "paused" : "active";
    const row = await queryOne("SELECT id, name FROM strategies WHERE id = ?", [id]);
    if (!row) return { error: `Strategy #${id} was not found.`, status: 404 };
    await execute("UPDATE strategies SET status = ? WHERE id = ?", [status, id]);
    await execute(
      "INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",
      [adminUser.id, adminUser.email, "copilot_strategy_status", adminUser.id, `${row.name} -> ${status}`]
    );
    return { reply: `Strategy #${id} (${row.name}) is now ${status}.`, refresh: "strategies" };
  }

  if (type === "fund_strategy") {
    const id = Number(params.strategyId);
    const amountCents = parseMoneyToCents(params.amount);
    const amount = dollarsFromCents(amountCents);
    const row = await queryOne("SELECT id, name, portfolio_id FROM strategies WHERE id = ?", [id]);
    if (!row) return { error: `Strategy #${id} was not found.`, status: 404 };
    await withTransaction(async tx => {
      await tx.execute("UPDATE portfolios SET cash_balance_cents = cash_balance_cents + ?, updated_at = datetime('now') WHERE id = ?", [amountCents, row.portfolio_id]);
      await tx.execute(
        "INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",
        [adminUser.id, adminUser.email, "copilot_fund_strategy", adminUser.id, `$${amount} -> strategy #${id}`]
      );
    });
    return { reply: `Funded "${row.name}" (#${id}) with $${amount.toLocaleString()}.`, refresh: "strategies" };
  }

  if (type === "fund_managed_account") {
    const email = String(params.email || "").trim().toLowerCase();
    const amountCents = parseMoneyToCents(params.amount);
    const amount = dollarsFromCents(amountCents);
    const targetUser = await queryOne("SELECT id, email, name FROM users WHERE lower(email) = ?", [email]);
    if (!targetUser) return { error: `No account found for ${email}.`, status: 404 };

    await withTransaction(async tx => {
      let port = await tx.queryOne("SELECT id FROM portfolios WHERE user_id = ? AND type = 'managed'", [targetUser.id]);
      let portfolioId = port?.id;
      if (!portfolioId) {
        const ins = await tx.execute("INSERT INTO portfolios (user_id,type,cash_balance,cash_balance_cents) VALUES (?,'managed',0,0)", [targetUser.id]);
        portfolioId = ins.lastInsertRowid;
      }
      await tx.execute("UPDATE portfolios SET cash_balance_cents = cash_balance_cents + ?, updated_at = datetime('now') WHERE id = ?", [amountCents, portfolioId]);
      await tx.execute(
        "INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",
        [adminUser.id, adminUser.email, "copilot_fund_managed", targetUser.id, `$${amount} to ${targetUser.email}`]
      );
      await tx.execute(
        "INSERT INTO activity_log (user_id,type,label,amount,amount_cents) VALUES (?,?,?,?,?)",
        [targetUser.id, "managed_allocation", `Managed account funded with $${amount.toLocaleString()}`, amount, amountCents]
      );
    });
    return { reply: `Credited $${amount.toLocaleString()} cash to ${targetUser.email}'s managed account.`, refresh: "managed" };
  }

  if (type === "allocate_managed_asset") {
    const email = String(params.email || "").trim().toLowerCase();
    const symbol = String(params.symbol || "").toUpperCase().trim();
    const amount = Number(params.amount);
    if (!symbol || !Number.isFinite(amount) || amount <= 0) {
      return { error: "Provide a valid symbol and positive asset quantity.", status: 400 };
    }
    const targetUser = await queryOne("SELECT id, email FROM users WHERE lower(email) = ?", [email]);
    if (!targetUser) return { error: `No account found for ${email}.`, status: 404 };
    const priceRow = await queryOne("SELECT price FROM price_cache WHERE symbol = ?", [symbol]);
    if (!priceRow) return { error: `Unknown market symbol: ${symbol}.`, status: 404 };

    await withTransaction(async tx => {
      let port = await tx.queryOne("SELECT id FROM portfolios WHERE user_id = ? AND type = 'managed'", [targetUser.id]);
      let portfolioId = port?.id;
      if (!portfolioId) {
        const ins = await tx.execute("INSERT INTO portfolios (user_id,type,cash_balance,cash_balance_cents) VALUES (?,'managed',0,0)", [targetUser.id]);
        portfolioId = ins.lastInsertRowid;
      }
      await tx.execute(
        "INSERT INTO portfolio_holdings (portfolio_id,symbol,amount,updated_at) VALUES (?,?,?,datetime('now')) ON CONFLICT(portfolio_id,symbol) DO UPDATE SET amount=amount+excluded.amount,updated_at=excluded.updated_at",
        [portfolioId, symbol, amount]
      );
      await tx.execute(
        "INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",
        [adminUser.id, adminUser.email, "copilot_allocate_managed", targetUser.id, `${amount} ${symbol} to ${targetUser.email}`]
      );
      await tx.execute(
        "INSERT INTO activity_log (user_id,type,label,amount) VALUES (?,?,?,0)",
        [targetUser.id, "managed_allocation", `Your managed account allocated ${amount} ${symbol}`]
      );
    });
    return { reply: `Allocated ${amount} ${symbol} to ${targetUser.email}'s managed account.`, refresh: "managed" };
  }

  if (type === "send_notification") {
    if (!hasPerm(adminUser, "manage_announcements")) {
      return { error: "You do not have the manage_announcements permission to send notifications.", status: 403 };
    }
    const title = String(params.title || "").trim().slice(0, 160);
    const body = String(params.body || "").trim().slice(0, 2000);
    const targetEmail = params.targetEmail ? String(params.targetEmail).trim().toLowerCase() : "";
    if (!title || !body) return { error: "Notification title and body are required.", status: 400 };

    if (params.recipientMode === "individual" || targetEmail) {
      const targetUser = await queryOne("SELECT id, email FROM users WHERE lower(email) = ?", [targetEmail]);
      if (!targetUser) return { error: `No user found with email ${targetEmail}.`, status: 404 };
      const ins = await execute("INSERT INTO site_updates (title, body, target_user_id) VALUES (?, ?, ?)", [title, body, targetUser.id]);
      try {
        await notifyUserPush(targetUser.id, { type: "account_notification", title, body, url: "/notifications" });
      } catch {
        // non-fatal when push isn't configured
      }
      await execute(
        "INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",
        [adminUser.id, adminUser.email, "copilot_send_notification", targetUser.id, title]
      );
      return { reply: `Sent private notification #${ins.lastInsertRowid} ("${title}") only to ${targetUser.email}.`, refresh: "updates" };
    }

    const ins = await execute("INSERT INTO site_updates (title, body, target_user_id) VALUES (?, ?, NULL)", [title, body]);
    try { await notifyAdmins({ title: "Platform update", body, url: "/" }); } catch {}
    await execute(
      "INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",
      [adminUser.id, adminUser.email, "copilot_send_broadcast", adminUser.id, title]
    );
    return { reply: `Sent global notification #${ins.lastInsertRowid} ("${title}") to all accounts.`, refresh: "updates" };
  }

  if (type === "delete_notification") {
    if (!hasPerm(adminUser, "manage_announcements")) {
      return { error: "You do not have the manage_announcements permission to delete notifications.", status: 403 };
    }
    const id = Number(params.id);
    const existing = await queryOne("SELECT id, title, target_user_id FROM site_updates WHERE id = ?", [id]);
    if (!existing) return { error: `Notification #${id} was not found.`, status: 404 };
    await execute("DELETE FROM user_dismissed_updates WHERE update_id = ?", [id]);
    await execute("DELETE FROM site_updates WHERE id = ?", [id]);
    await execute(
      "INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",
      [adminUser.id, adminUser.email, "copilot_delete_notification", existing.target_user_id || adminUser.id, existing.title]
    );
    return { reply: `Deleted notification #${id} ("${existing.title}").`, refresh: "updates" };
  }

  return { error: "Action is not permitted for Admin Copilot.", status: 403 };
}

async function handleAdminCopilot({ message, confirmAction, adminUser }) {
  if (confirmAction && typeof confirmAction === "object") {
    return executeConfirmedAction(confirmAction, adminUser);
  }
  const intent = parseIntent(message);
  if (intent.kind === "refuse") {
    return { reply: `${intent.reason} ${ALLOWED_SCOPE_HELP}`, refused: true };
  }
  if (intent.kind === "ask" || intent.kind === "help") {
    return { reply: intent.reply };
  }
  if (intent.kind === "read") {
    return runReadAction(intent.action, intent.params);
  }
  if (intent.kind === "confirm") {
    return {
      reply: `Ready to run: ${intent.action.summary}. Click Confirm & Run below to execute.`,
      requiresConfirmation: true,
      pendingAction: intent.action,
    };
  }
  return { reply: ALLOWED_SCOPE_HELP };
}

module.exports = { handleAdminCopilot, parseIntent, ALLOWED_SCOPE_HELP };
