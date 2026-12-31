const { queryAll, execute } = require("../db");
const { sendEmail } = require("./email");
const { generateAiMarketBriefing } = require("./briefingAi");

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripEmDash(value) {
  return String(value ?? "")
    .replace(/\s*\u2014\s*/g, " - ")
    .replace(/\s*\u2013\s*/g, " - ")
    .replace(/\s{2,}/g, " ")
    .trim();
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
 * activity counts, never synthetic returns or forward-looking guarantees.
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

function renderMoodPill(mood) {
  if (!mood) return "";
  const tone = mood.tone || "mixed";
  const styles = tone === "bullish"
    ? { bg: "#ecfdf3", border: "#a7f3d0", text: "#065f46", dot: "#16a34a" }
    : tone === "cautious"
      ? { bg: "#fef2f2", border: "#fecaca", text: "#991b1b", dot: "#dc2626" }
      : { bg: "#f3f4f6", border: "#e5e7eb", text: "#374151", dot: "#6b7280" };
  return `
    <div style="display:inline-block;background:${styles.bg};border:1px solid ${styles.border};color:${styles.text};border-radius:999px;padding:6px 12px;font-size:12px;font-weight:700;margin:0 0 18px">
      <span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:${styles.dot};margin-right:6px;vertical-align:middle"></span>
      ${escapeHtml(stripEmDash(mood.label))} &middot; ${Number(mood.greenPct || 0)}% up, ${Number(mood.redPct || 0)}% down (${Number(mood.trackedCount || 0)} tracked)
    </div>`;
}

function renderMoverBars(rows, emptyText) {
  if (!rows || rows.length === 0) {
    return `<p style="margin:6px 0 0;color:#6b7280;font-size:13px">${escapeHtml(emptyText)}</p>`;
  }
  const maxAbs = Math.max(
    ...rows.map((r) => Math.abs(Number(r.change24h || 0))),
    0.01
  );
  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-top:6px">
      ${rows.map((item) => {
        const ch = Number(item.change24h || 0);
        const isUp = ch > 0;
        const isDown = ch < 0;
        const barColor = isUp ? "#16a34a" : isDown ? "#dc2626" : "#9ca3af";
        const pctTextColor = isUp ? "#15803d" : isDown ? "#b91c1c" : "#4b5563";
        const rawWidth = Math.round((Math.abs(ch) / maxAbs) * 100);
        const widthPct = ch === 0 ? 4 : Math.max(8, Math.min(100, rawWidth));
        return `
          <tr>
            <td style="padding:8px 8px 8px 0;font-size:13px;font-weight:700;color:#0b0e0c;width:72px;border-bottom:1px solid #f3f4f6">${escapeHtml(item.symbol)}</td>
            <td style="padding:8px 10px 8px 0;width:44%;border-bottom:1px solid #f3f4f6">
              <div style="width:100%;height:8px;background:#f3f4f6;border-radius:999px;overflow:hidden">
                <div style="width:${widthPct}%;height:8px;background:${barColor};border-radius:999px"></div>
              </div>
            </td>
            <td style="padding:8px 10px 8px 0;font-size:13px;color:#374151;text-align:right;white-space:nowrap;border-bottom:1px solid #f3f4f6">${escapeHtml(formatPrice(item.price))}</td>
            <td style="padding:8px 0;font-size:13px;font-weight:700;color:${pctTextColor};text-align:right;white-space:nowrap;width:78px;border-bottom:1px solid #f3f4f6">${escapeHtml(formatPct(ch))}</td>
          </tr>`;
      }).join("")}
    </table>`;
}

function renderStrategyRows(rows) {
  if (!rows || rows.length === 0) {
    return `<p style="margin:6px 0 0;color:#6b7280;font-size:13px">No active Signal Copiers recorded right now.</p>`;
  }
  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-top:6px">
      ${rows.map((st) => `
        <tr>
          <td style="padding:10px 12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;margin-bottom:6px">
            <div style="font-size:13px;font-weight:700;color:#0b0e0c">${escapeHtml(stripEmDash(st.name))}</div>
            <div style="font-size:12px;color:#4b5563;margin-top:3px">
              ${escapeHtml(stripEmDash(st.riskLevel || "Balanced"))} risk &middot; ${Number(st.followerCount || 0)} active copier(s) &middot; ${Number(st.tradeCount || 0)} recorded trade(s)
            </div>
          </td>
        </tr>
        <tr><td style="height:6px;line-height:6px;font-size:0">&nbsp;</td></tr>`).join("")}
    </table>`;
}

function buildDigestContent(metrics, tierScope, aiBriefing = null) {
  const dateLabel = String(metrics.generatedAt || new Date().toISOString()).slice(0, 10);
  const scopeLabel = tierScope === "lifetime" ? "VIP Lifetime" : "VIP";
  const subject = stripEmDash(
    tierScope === "lifetime"
      ? `Wave VIP Lifetime Weekly Market Snapshot - ${dateLabel}`
      : `Wave VIP Weekly Market Snapshot - ${dateLabel}`
  );

  const headline = stripEmDash(
    aiBriefing?.headline || "Weekly Wave Market Snapshot"
  );
  const eli5Summary = stripEmDash(
    aiBriefing?.eli5Summary || "Here is a plain-English summary of recorded live market prices and Signal Copier activity."
  );
  const mood = aiBriefing?.mood || null;
  const takeaways = Array.isArray(aiBriefing?.keyTakeaways) ? aiBriefing.keyTakeaways : [];

  const cryptoLines = metrics.topCrypto.length
    ? metrics.topCrypto.map((c) => `${c.symbol}: ${formatPrice(c.price)} (${formatPct(c.change24h)} 24h)`)
    : ["No live crypto prices recorded."];

  const stockLines = metrics.topStocks.length
    ? metrics.topStocks.map((s) => `${s.symbol}: ${formatPrice(s.price)} (${formatPct(s.change24h)} 24h)`)
    : ["No live U.S. stock prices recorded."];

  const strategyLines = metrics.topStrategies.length
    ? metrics.topStrategies.map((st) => `${stripEmDash(st.name)} (${stripEmDash(st.riskLevel)}) - ${st.followerCount} active copier(s), ${st.tradeCount} recorded trade(s)`)
    : ["No active signal copiers recorded."];

  const disclaimer = stripEmDash(
    aiBriefing?.disclaimer ||
    "Data reflects live Wave price snapshots and recorded activity counts only. Past market movement does not guarantee future results."
  );

  const summary = stripEmDash([
    headline,
    eli5Summary,
    `Observed Crypto Movers (24h): ${cryptoLines.join(" | ")}`,
    `Observed U.S. Stock Movers (24h): ${stockLines.join(" | ")}`,
    `Most Active Signal Copiers: ${strategyLines.join(" | ")}`,
    disclaimer,
  ].join("\n\n"));

  const takeawayHtml = takeaways.length
    ? `
      <div style="margin-top:22px">
        <h2 style="font-size:13px;letter-spacing:0.06em;text-transform:uppercase;color:#6b7280;margin:0 0 10px">Plain-English Takeaways</h2>
        ${takeaways.map((t) => `
          <div style="border-left:3px solid #39FF14;background:#f9fafb;padding:10px 12px;margin:0 0 8px;border-radius:0 6px 6px 0">
            <div style="font-size:13px;font-weight:700;color:#0b0e0c;margin-bottom:2px">${escapeHtml(stripEmDash(t.title))}</div>
            <div style="font-size:13px;color:#374151;line-height:1.5">${escapeHtml(stripEmDash(t.plainText))}</div>
          </div>`).join("")}
      </div>`
    : "";

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f4f6f5;font-family:Inter,Arial,Helvetica,sans-serif;color:#111827">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6f5;padding:24px 12px">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
            <tr>
              <td style="background:#0b0e0c;border-bottom:3px solid #39FF14;padding:22px 28px">
                <div style="font-size:12px;font-weight:800;letter-spacing:0.16em;color:#39FF14;text-transform:uppercase">WAVE &middot; ${escapeHtml(scopeLabel)}</div>
                <h1 style="margin:8px 0 4px;font-size:21px;line-height:1.3;color:#ffffff;font-weight:700">${escapeHtml(headline)}</h1>
                <div style="font-size:12px;color:#9ca3af">Live Market Snapshot &middot; ${escapeHtml(dateLabel)}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:26px 28px;background:#ffffff">
                ${renderMoodPill(mood)}
                <p style="margin:0 0 22px;font-size:14px;line-height:1.65;color:#1f2937">${escapeHtml(eli5Summary)}</p>

                <h2 style="font-size:13px;letter-spacing:0.06em;text-transform:uppercase;color:#6b7280;margin:0 0 4px">Top Crypto Movers (24h)</h2>
                ${renderMoverBars(metrics.topCrypto, "No live crypto prices recorded.")}

                <h2 style="font-size:13px;letter-spacing:0.06em;text-transform:uppercase;color:#6b7280;margin:22px 0 4px">Top U.S. Stock Movers (24h)</h2>
                ${renderMoverBars(metrics.topStocks, "No live U.S. stock prices recorded.")}

                <h2 style="font-size:13px;letter-spacing:0.06em;text-transform:uppercase;color:#6b7280;margin:22px 0 6px">Active Signal Copiers</h2>
                ${renderStrategyRows(metrics.topStrategies)}

                ${takeawayHtml}

                <div style="margin-top:24px;padding-top:16px;border-top:1px solid #e5e7eb;color:#6b7280;font-size:12px;line-height:1.55">
                  ${escapeHtml(disclaimer)}
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, summary, html };
}

async function sendWeeklyVipDigest({ tierScope = "all" } = {}) {
  const scope = tierScope === "lifetime" ? "lifetime" : "all";
  const [metrics, aiBriefing] = await Promise.all([
    computeWeeklyMarketMetrics(),
    generateAiMarketBriefing({ tierScope: scope, mode: "overview" }),
  ]);
  const { subject, summary, html } = buildDigestContent(metrics, scope, aiBriefing);
  const payload = { ...metrics, aiBriefing };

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
    [scope, subject, summary, JSON.stringify(payload)]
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
  return { digestId, sentCount, tierScope: scope, metrics, aiBriefing, subject, summary };
}

module.exports = { computeWeeklyMarketMetrics, buildDigestContent, sendWeeklyVipDigest };
