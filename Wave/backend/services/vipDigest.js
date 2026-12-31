const { queryAll, execute } = require("../db");
const { sendEmail } = require("./email");

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatPrice(val) {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return "$0.00";
  if (num >= 100) return `$${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (num >= 1) return `$${num.toFixed(2)}`;
  return `$${num.toFixed(4)}`;
}

function formatPct(val) {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return "0.00%";
  const sign = num > 0 ? "+" : "";
  return `${sign}${num.toFixed(2)}%`;
}

/**
 * Reads strictly live records from price_cache, strategies, portfolios, and
 * strategy_trades. Contains only observed market snapshots and recorded
 * activity counts — never synthetic returns or forward-looking guarantees.
 */
async function computeWeeklyMarketMetrics() {
  const [cryptoRows, stockRows, strategyRows] = await Promise.all([
    queryAll(
      `SELECT symbol, price, change_24h, asset_type, updated_at
       FROM price_cache
       WHERE asset_type = 'crypto' AND price > 0
       ORDER BY ABS(COALESCE(change_24h, 0)) DESC, symbol ASC
       LIMIT 5`
    ),
    queryAll(
      `SELECT symbol, price, change_24h, asset_type, updated_at
       FROM price_cache
       WHERE asset_type = 'stock' AND price > 0
       ORDER BY ABS(COALESCE(change_24h, 0)) DESC, symbol ASC
       LIMIT 5`
    ),
    queryAll(
      `SELECT s.id, s.name, s.risk_level, s.asset_focus, s.trader_handle, s.avatar_url,
              (SELECT COUNT(*) FROM portfolios p WHERE p.type = 'copier' AND p.strategy_id = s.id) AS follower_count,
              (SELECT COUNT(*) FROM strategy_trades st WHERE st.strategy_id = s.id) AS trade_count,
              (SELECT MAX(st.created_at) FROM strategy_trades st WHERE st.strategy_id = s.id) AS last_trade_at
       FROM strategies s
       WHERE s.status = 'active'
       ORDER BY follower_count DESC, trade_count DESC, s.id ASC
       LIMIT 5`
    ),
  ]);

  return {
    generatedAt: new Date().toISOString(),
    topCrypto: cryptoRows.map((r) => ({
      symbol: r.symbol,
      price: Number(r.price),
      change24h: Number(r.change_24h || 0),
      updatedAt: r.updated_at || null,
    })),
    topStocks: stockRows.map((r) => ({
      symbol: r.symbol,
      price: Number(r.price),
      change24h: Number(r.change_24h || 0),
      updatedAt: r.updated_at || null,
    })),
    topStrategies: strategyRows.map((s) => ({
      id: s.id,
      name: s.name,
      riskLevel: s.risk_level || "Balanced",
      assetFocus: s.asset_focus || "Crypto & U.S. Equities",
      traderHandle: s.trader_handle || null,
      avatarUrl: s.avatar_url || null,
      followerCount: Number(s.follower_count || 0),
      tradeCount: Number(s.trade_count || 0),
      lastTradeAt: s.last_trade_at || null,
    })),
  };
}

function buildDigestContent(metrics, tierScope) {
  const dateLabel = metrics.generatedAt.slice(0, 10);
  const subject = tierScope === "lifetime"
    ? `Wave VIP Lifetime Weekly Market Snapshot — ${dateLabel}`
    : `Wave VIP Weekly Market Snapshot — ${dateLabel}`;

  const cryptoLines = metrics.topCrypto.length
    ? metrics.topCrypto.map((c) => `${c.symbol}: ${formatPrice(c.price)} (${formatPct(c.change24h)} 24h)`)
    : ["No live crypto prices recorded."];

  const stockLines = metrics.topStocks.length
    ? metrics.topStocks.map((s) => `${s.symbol}: ${formatPrice(s.price)} (${formatPct(s.change24h)} 24h)`)
    : ["No live U.S. stock prices recorded."];

  const strategyLines = metrics.topStrategies.length
    ? metrics.topStrategies.map((st) => `${st.name} (${st.riskLevel}) — ${st.followerCount} active copier(s), ${st.tradeCount} recorded trade(s)`)
    : ["No active signal copiers recorded."];

  const disclaimer = "Data reflects recorded platform price snapshots and activity counts only. Past market movement does not guarantee future results.";

  const summary = [
    `Observed Crypto Movers (24h): ${cryptoLines.join(" · ")}`,
    `Observed U.S. Stock Movers (24h): ${stockLines.join(" · ")}`,
    `Most Active Signal Copiers: ${strategyLines.join(" · ")}`,
    disclaimer,
  ].join("\n\n");

  const renderList = (items) => items.map((item) => `<li style="margin:4px 0">${escapeHtml(item)}</li>`).join("");
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;padding:28px;color:#111827">
      <h1 style="margin:0 0 8px;font-size:22px">${escapeHtml(subject)}</h1>
      <p style="margin:0 0 18px;color:#6b7280;font-size:13px">Factual weekly snapshot from live Wave market feeds and active Signal Copier records.</p>
      <h2 style="font-size:15px;margin:18px 0 6px">Crypto Movers (24h)</h2>
      <ul style="margin:0;padding-left:18px;color:#374151;font-size:14px">${renderList(cryptoLines)}</ul>
      <h2 style="font-size:15px;margin:18px 0 6px">U.S. Stock Movers (24h)</h2>
      <ul style="margin:0;padding-left:18px;color:#374151;font-size:14px">${renderList(stockLines)}</ul>
      <h2 style="font-size:15px;margin:18px 0 6px">Active Signal Copiers</h2>
      <ul style="margin:0;padding-left:18px;color:#374151;font-size:14px">${renderList(strategyLines)}</ul>
      <p style="margin-top:22px;color:#6b7280;font-size:12px;line-height:1.5">${escapeHtml(disclaimer)}</p>
    </div>
  `;

  return { subject, summary, html };
}

async function sendWeeklyVipDigest({ tierScope = "all" } = {}) {
  const scope = tierScope === "lifetime" ? "lifetime" : "all";
  const metrics = await computeWeeklyMarketMetrics();
  const { subject, summary, html } = buildDigestContent(metrics, scope);

  const recipients = await queryAll(
    `SELECT vm.user_id, vm.tier, u.email, u.name
     FROM vip_memberships vm
     JOIN users u ON u.id = vm.user_id
     WHERE vm.status = 'active'
       AND (? = 'all' OR vm.tier = 'lifetime')`,
    [scope]
  );

  const inserted = await execute(
    `INSERT INTO vip_digests (tier_scope, subject, summary, payload_json, sent_count)
     VALUES (?, ?, ?, ?, 0)`,
    [scope, subject, summary, JSON.stringify(metrics)]
  );
  const digestId = inserted.lastInsertRowid;

  let sentCount = 0;
  for (const member of recipients) {
    await execute(
      "INSERT INTO site_updates (title, body, target_user_id) VALUES (?, ?, ?)",
      [subject, summary, member.user_id]
    );
    sentCount += 1;

    if (member.email && !String(member.email).endsWith("@telegram.wave.local")) {
      try {
        const mailRes = await sendEmail({
          to: member.email,
          subject,
          text: summary,
          html,
          tags: [{ name: "type", value: "vip_digest" }],
        });
        if (mailRes?.error) {
          console.warn(`[vipDigest] email skipped/failed for user ${member.user_id}:`, mailRes.error.message || mailRes.error);
        }
      } catch (err) {
        console.warn(`[vipDigest] email failed for user ${member.user_id}:`, err.message);
      }
    }
  }

  await execute("UPDATE vip_digests SET sent_count = ? WHERE id = ?", [sentCount, digestId]);
  return { digestId, sentCount, tierScope: scope, metrics, subject, summary };
}

module.exports = { computeWeeklyMarketMetrics, sendWeeklyVipDigest };
