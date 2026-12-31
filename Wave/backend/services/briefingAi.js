/**
 * services/briefingAi.js
 * AI-Simplified Market Briefings Engine with 4 live, DB-backed callable tools.
 *
 * Uses Google Gemini (`@google/genai`, `gemini-4-hydrogen` via Interactions API)
 * matching `services/supportAi.js` when `GEMINI_API_KEY` or `GOOGLE_API_KEY` is
 * configured, and falls back deterministically to the tool-engine builder when
 * no API key is set or Gemini fails/returns invalid JSON.
 *
 * Strictly grounded in live database records only:
 *   - zero fabricated prices
 *   - zero fake ROI
 *   - zero guaranteed predictions or financial advice
 *   - zero em dashes
 */

const { queryAll, queryOne } = require("../db");

let _aiClient = null;

function getGeminiClient() {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  if (!apiKey) return null;
  if (!_aiClient) {
    const { GoogleGenAI } = require("@google/genai");
    _aiClient = new GoogleGenAI({ apiKey });
  }
  return _aiClient;
}

const DISCLAIMER =
  "Data reflects live Wave price snapshots and recorded activity counts only. Past market movement does not guarantee future results.";

const RANGE_HOURS = {
  "1D": 24,
  "1W": 168,
  "1M": 720,
};

const VALID_CATEGORIES = new Set(["crypto", "stocks", "copiers", "risk"]);
const VALID_ILLUSTRATIONS = new Set(["wave", "compass", "scale", "shield"]);

const COMMON_TICKERS = [
  "BTC", "ETH", "SOL", "ADA", "LINK", "XRP", "DOGE", "BNB", "AVAX", "DOT",
  "AAPL", "NVDA", "TSLA", "MSFT", "AMZN", "GOOGL", "META", "AMD", "SPY", "QQQ",
  "COIN", "NFLX", "LTC", "UNI", "AAVE", "SUI", "TON", "TRX", "ATOM",
];

const NAME_TO_TICKER = {
  bitcoin: "BTC",
  ethereum: "ETH",
  ether: "ETH",
  solana: "SOL",
  cardano: "ADA",
  chainlink: "LINK",
  ripple: "XRP",
  dogecoin: "DOGE",
  apple: "AAPL",
  nvidia: "NVDA",
  tesla: "TSLA",
  microsoft: "MSFT",
  amazon: "AMZN",
  google: "GOOGL",
  alphabet: "GOOGL",
  meta: "META",
  facebook: "META",
  netflix: "NFLX",
  coinbase: "COIN",
};

function sanitizeNoEmDash(value) {
  return String(value ?? "")
    .replace(/\s*\u2014\s*/g, " - ")
    .replace(/\s*\u2013\s*/g, " - ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function formatPrice(val) {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return "$0.00";
  if (num >= 100) {
    return `$${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (num >= 1) return `$${num.toFixed(2)}`;
  return `$${num.toFixed(4)}`;
}

function formatPct(val) {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return "0.00%";
  const sign = num > 0 ? "+" : "";
  return `${sign}${num.toFixed(2)}%`;
}

function clampInt(raw, fallback, min, max) {
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function normalizeSymbol(raw) {
  const cleaned = String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9._-]/g, "");
  return cleaned.slice(0, 12);
}

function normalizeRange(raw) {
  const upper = String(raw || "1W").trim().toUpperCase();
  return RANGE_HOURS[upper] ? upper : "1W";
}

function normalizeMode(raw) {
  const lower = String(raw || "overview").trim().toLowerCase();
  if (["movers", "copiers", "risk", "simplify", "overview"].includes(lower)) return lower;
  if (lower === "digest" || lower === "weekly") return "overview";
  return "overview";
}

function downsamplePoints(points, maxPoints = 20) {
  if (points.length <= maxPoints) return points;
  const sampled = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i += 1) {
    sampled.push(points[Math.round(i * step)]);
  }
  return sampled;
}

// ── Callable DB-backed Tools ──────────────────────────────────────────────────

async function getTopMarketMovers({ assetType = "crypto", limit = 5 } = {}) {
  const type = String(assetType || "crypto").trim().toLowerCase() === "stock" ? "stock" : "crypto";
  const safeLimit = clampInt(limit, 5, 1, 20);
  const rows = await queryAll(
    `SELECT symbol, price, change_24h, asset_type, updated_at
     FROM price_cache
     WHERE asset_type = ? AND price > 0
     ORDER BY ABS(COALESCE(change_24h, 0)) DESC, symbol ASC
     LIMIT ?`,
    [type, safeLimit]
  );
  return rows.map((r) => ({
    symbol: r.symbol,
    price: Number(r.price),
    change24h: Number(r.change_24h || 0),
    assetType: r.asset_type || type,
    updatedAt: r.updated_at || null,
  }));
}

async function getAssetHistory({ symbol, range = "1W" } = {}) {
  const sym = normalizeSymbol(symbol);
  const normalizedRange = normalizeRange(range);
  if (!sym) {
    return { symbol: "", range: normalizedRange, points: [], source: "empty" };
  }
  const hours = RANGE_HOURS[normalizedRange];
  const rows = await queryAll(
    `SELECT price, recorded_at
     FROM price_history
     WHERE symbol = ? AND price > 0 AND recorded_at >= datetime('now', ?)
     ORDER BY recorded_at ASC, id ASC`,
    [sym, `-${hours} hours`]
  );

  if (rows.length >= 2) {
    const rawPoints = rows.map((r) => ({
      t: r.recorded_at,
      price: Number(r.price),
    }));
    return {
      symbol: sym,
      range: normalizedRange,
      points: downsamplePoints(rawPoints, 20),
      source: "price_history",
    };
  }

  const spot = await queryOne(
    `SELECT price, updated_at
     FROM price_cache
     WHERE symbol = ? AND price > 0`,
    [sym]
  );
  if (spot) {
    return {
      symbol: sym,
      range: normalizedRange,
      points: [
        {
          t: spot.updated_at || new Date().toISOString(),
          price: Number(spot.price),
        },
      ],
      source: "price_cache_spot",
    };
  }

  return {
    symbol: sym,
    range: normalizedRange,
    points: rows.map((r) => ({ t: r.recorded_at, price: Number(r.price) })),
    source: rows.length ? "price_history" : "empty",
  };
}

async function getActiveStrategies({ limit = 5 } = {}) {
  const safeLimit = clampInt(limit, 5, 1, 20);
  const rows = await queryAll(
    `SELECT s.id, s.name, s.risk_level, s.asset_focus, s.trader_handle, s.avatar_url,
            (SELECT COUNT(*) FROM portfolios p WHERE p.type = 'copier' AND p.strategy_id = s.id) AS follower_count,
            (SELECT COUNT(*) FROM strategy_trades st WHERE st.strategy_id = s.id) AS trade_count,
            (SELECT MAX(st.created_at) FROM strategy_trades st WHERE st.strategy_id = s.id) AS last_trade_at
     FROM strategies s
     WHERE s.status = 'active'
     ORDER BY follower_count DESC, trade_count DESC, s.id ASC
     LIMIT ?`,
    [safeLimit]
  );
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    riskLevel: s.risk_level || "Balanced",
    assetFocus: s.asset_focus || "Crypto & U.S. Equities",
    traderHandle: s.trader_handle || null,
    avatarUrl: s.avatar_url || null,
    followerCount: Number(s.follower_count || 0),
    tradeCount: Number(s.trade_count || 0),
    lastTradeAt: s.last_trade_at || null,
  }));
}

async function getMarketSummaryStats() {
  const rows = await queryAll(
    `SELECT asset_type, change_24h
     FROM price_cache
     WHERE price > 0`
  );

  let trackedCount = 0;
  let cryptoCount = 0;
  let stockCount = 0;
  let greenCount = 0;
  let redCount = 0;
  let flatCount = 0;
  let sumChange = 0;

  for (const r of rows) {
    trackedCount += 1;
    const type = String(r.asset_type || "crypto").toLowerCase();
    if (type === "stock") stockCount += 1;
    else cryptoCount += 1;

    const change = Number(r.change_24h || 0);
    const safeChange = Number.isFinite(change) ? change : 0;
    sumChange += safeChange;
    if (safeChange > 0) greenCount += 1;
    else if (safeChange < 0) redCount += 1;
    else flatCount += 1;
  }

  const greenPct = trackedCount > 0 ? Number(((greenCount / trackedCount) * 100).toFixed(1)) : 0;
  const redPct = trackedCount > 0 ? Number(((redCount / trackedCount) * 100).toFixed(1)) : 0;
  const avgChangePct = trackedCount > 0 ? Number((sumChange / trackedCount).toFixed(2)) : 0;

  let tone = "mixed";
  let label = "Mixed Session";
  if (trackedCount === 0) {
    tone = "mixed";
    label = "Waiting for Data";
  } else if (greenPct >= 60) {
    tone = "bullish";
    label = "Mostly Up";
  } else if (greenPct <= 35) {
    tone = "cautious";
    label = "Mostly Down";
  }

  return {
    trackedCount,
    cryptoCount,
    stockCount,
    greenCount,
    redCount,
    flatCount,
    greenPct,
    redPct,
    avgChangePct,
    label,
    tone,
  };
}

const BRIEFING_TOOLS = [
  {
    name: "get_top_market_movers",
    description: "Fetch the largest 24h crypto or U.S. stock price movers from live price_cache records.",
    parameters: {
      type: "object",
      properties: {
        assetType: { type: "string", enum: ["crypto", "stock"], description: "Asset class to query." },
        limit: { type: "integer", description: "Maximum movers to return (1-20)." },
      },
    },
  },
  {
    name: "get_asset_history",
    description: "Fetch recorded price history for a ticker symbol (1D, 1W, or 1M), downsampled to at most 20 points with spot fallback.",
    parameters: {
      type: "object",
      properties: {
        symbol: { type: "string", description: "Ticker symbol such as BTC, ETH, AAPL, or NVDA." },
        range: { type: "string", enum: ["1D", "1W", "1M"], description: "Lookback window." },
      },
      required: ["symbol"],
    },
  },
  {
    name: "get_active_strategies",
    description: "Fetch active Signal Copier strategies with real follower counts, trade counts, risk level, and latest trade timestamps.",
    parameters: {
      type: "object",
      properties: {
        limit: { type: "integer", description: "Maximum strategies to return (1-20)." },
      },
    },
  },
  {
    name: "get_market_summary_stats",
    description: "Calculate live market breadth across all tracked assets with positive prices in price_cache.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
];

const TOOL_HANDLERS = {
  get_top_market_movers: getTopMarketMovers,
  get_asset_history: getAssetHistory,
  get_active_strategies: getActiveStrategies,
  get_market_summary_stats: getMarketSummaryStats,
};

async function executeBriefingTool(name, args = {}) {
  const handler = TOOL_HANDLERS[name];
  if (!handler) {
    throw new Error(`Unknown briefing tool: ${name}`);
  }
  return handler(args || {});
}

async function detectMentionedTickers(question) {
  const text = String(question || "").trim();
  if (!text) return [];
  const lower = text.toLowerCase();

  let dbSymbols = [];
  try {
    const rows = await queryAll("SELECT symbol FROM price_cache WHERE price > 0");
    dbSymbols = rows.map((r) => String(r.symbol || "").toUpperCase()).filter(Boolean);
  } catch {
    dbSymbols = [];
  }

  const candidateSet = new Set([...dbSymbols, ...COMMON_TICKERS]);
  const found = new Set();

  for (const [name, sym] of Object.entries(NAME_TO_TICKER)) {
    const re = new RegExp(`\\b${name}\\b`, "i");
    if (re.test(lower) && candidateSet.has(sym)) {
      found.add(sym);
    }
  }

  const tokens = text.match(/\b[A-Za-z]{2,6}\b/g) || [];
  const stopWords = new Set(["ALL", "AND", "ARE", "FOR", "HOW", "NOW", "TOP", "THE", "VIP", "YOU", "CAN", "HAS", "WAS", "WHO", "WHY", "NEW", "BIG", "LOW", "ONE", "TWO"]);
  for (const tok of tokens) {
    const upper = tok.toUpperCase();
    if (stopWords.has(upper)) continue;
    if (candidateSet.has(upper)) {
      found.add(upper);
    }
  }

  return Array.from(found).slice(0, 6);
}

function describeHistoryTrend(symbol, historyObj) {
  const pts = Array.isArray(historyObj?.points) ? historyObj.points : [];
  if (pts.length >= 2) {
    const first = Number(pts[0].price);
    const last = Number(pts[pts.length - 1].price);
    if (first > 0 && Number.isFinite(last)) {
      const pct = ((last - first) / first) * 100;
      const direction = pct > 0.2 ? "up" : pct < -0.2 ? "down" : "roughly flat";
      return `${symbol} moved ${direction} (${formatPct(pct)}) across ${pts.length} recorded snapshots, ending at ${formatPrice(last)}.`;
    }
  }
  if (pts.length === 1) {
    return `${symbol} has 1 live snapshot recorded at ${formatPrice(pts[0].price)} (more history builds as snapshots accumulate).`;
  }
  return `No live price snapshot is currently recorded for ${symbol}.`;
}

function buildDeterministicBriefing({
  tierScope,
  mode,
  question,
  mood,
  cryptoMovers,
  stockMovers,
  strategies,
  sparklines,
  historyMeta,
  mentionedTickers,
  toolsUsed,
  generatedAt,
}) {
  const topCrypto = cryptoMovers[0] || null;
  const topStock = stockMovers[0] || null;
  const topStrategy = strategies[0] || null;

  const mentionedMovers = [];
  const moverIndex = new Map([...cryptoMovers, ...stockMovers].map((m) => [m.symbol, m]));
  for (const sym of mentionedTickers) {
    if (moverIndex.has(sym)) {
      mentionedMovers.push(moverIndex.get(sym));
    } else if (sparklines[sym]?.length) {
      mentionedMovers.push({
        symbol: sym,
        price: Number(sparklines[sym][sparklines[sym].length - 1].price),
        change24h: null,
      });
    }
  }

  let headline;
  if (mentionedTickers.length > 0 && question) {
    const sym = mentionedTickers[0];
    const m = mentionedMovers.find((x) => x.symbol === sym);
    if (m && m.change24h !== null) {
      const dir = m.change24h > 0 ? "up" : m.change24h < 0 ? "down" : "flat";
      headline = `${sym} is ${dir} ${formatPct(m.change24h)} at ${formatPrice(m.price)}`;
    } else if (m) {
      headline = `${sym} live snapshot reads ${formatPrice(m.price)}`;
    } else {
      headline = `Snapshot check for ${sym}: ${mood.label}`;
    }
  } else if (mode === "copiers") {
    headline = topStrategy
      ? `${strategies.length} active Signal Copiers led by ${topStrategy.name}`
      : "No active Signal Copiers recorded right now";
  } else if (mode === "risk") {
    headline = mood.tone === "bullish"
      ? `Broad green day, but big swings still need caution`
      : mood.tone === "cautious"
        ? `Pullback across ${mood.redPct}% of tracked assets today`
        : `Mixed prices across ${mood.trackedCount} tracked assets`;
  } else if (mode === "movers") {
    if (topCrypto && topStock) {
      headline = `Biggest 24h swings: ${topCrypto.symbol} (${formatPct(topCrypto.change24h)}) and ${topStock.symbol} (${formatPct(topStock.change24h)})`;
    } else if (topCrypto) {
      headline = `Biggest crypto mover: ${topCrypto.symbol} (${formatPct(topCrypto.change24h)})`;
    } else if (topStock) {
      headline = `Biggest U.S. stock mover: ${topStock.symbol} (${formatPct(topStock.change24h)})`;
    } else {
      headline = "Waiting for live mover prices";
    }
  } else {
    if (mood.trackedCount === 0) {
      headline = "Waiting for live Wave price snapshots";
    } else if (mood.tone === "bullish") {
      headline = `Markets look mostly up: ${mood.greenCount} of ${mood.trackedCount} assets are green`;
    } else if (mood.tone === "cautious") {
      headline = `Markets are mostly pulling back: ${mood.redCount} of ${mood.trackedCount} assets are down`;
    } else {
      headline = `Mixed market day: ${mood.greenCount} up, ${mood.redCount} down out of ${mood.trackedCount}`;
    }
  }

  const summaryParts = [];
  if (mentionedTickers.length > 0 && question) {
    const notes = mentionedTickers.slice(0, 3).map((sym) => describeHistoryTrend(sym, historyMeta[sym]));
    summaryParts.push(notes.join(" "));
  }

  if (mood.trackedCount > 0) {
    summaryParts.push(
      `Out of ${mood.trackedCount} tracked assets (${mood.cryptoCount} crypto and ${mood.stockCount} U.S. stocks), ${mood.greenCount} moved up (${mood.greenPct}%), ${mood.redCount} moved down (${mood.redPct}%), and ${mood.flatCount} stayed flat over the last 24 hours, with an average move of ${formatPct(mood.avgChangePct)}.`
    );
  } else {
    summaryParts.push("No positive live prices are currently recorded in price_cache, so percentages cannot be calculated yet.");
  }

  if (topCrypto && mode !== "copiers") {
    summaryParts.push(
      `In crypto, ${topCrypto.symbol} had the biggest 24h move at ${formatPrice(topCrypto.price)} (${formatPct(topCrypto.change24h)}).`
    );
  }
  if (topStock && mode !== "copiers") {
    summaryParts.push(
      `In U.S. stocks, ${topStock.symbol} led the swings at ${formatPrice(topStock.price)} (${formatPct(topStock.change24h)}).`
    );
  }
  if (topStrategy && (mode === "overview" || mode === "simplify" || mode === "copiers" || mode === "risk")) {
    summaryParts.push(
      `${topStrategy.name} is currently the most followed Signal Copier with ${topStrategy.followerCount} active copier(s) and ${topStrategy.tradeCount} recorded trade(s).`
    );
  }
  if (mode === "risk") {
    summaryParts.push(
      "Remember that bigger 24h price swings can move both up and down quickly, so checking risk labels before committing cash helps keep surprises smaller."
    );
  }

  const keyTakeaways = [];
  if (cryptoMovers.length > 0) {
    const topList = cryptoMovers.slice(0, 3).map((c) => `${c.symbol} ${formatPct(c.change24h)} (${formatPrice(c.price)})`).join(", ");
    keyTakeaways.push({
      title: "Crypto moves in plain English",
      plainText: sanitizeNoEmDash(`Top 24h crypto swings right now are ${topList}. Larger swings mean prices changed faster over the past day, not a promise of where they go next.`),
      category: "crypto",
      illustration: "wave",
    });
  }
  if (stockMovers.length > 0) {
    const topList = stockMovers.slice(0, 3).map((s) => `${s.symbol} ${formatPct(s.change24h)} (${formatPrice(s.price)})`).join(", ");
    keyTakeaways.push({
      title: "U.S. stocks check-in",
      plainText: sanitizeNoEmDash(`Most active U.S. stock moves in the live feed are ${topList}. Comparing stocks alongside crypto helps you see whether price moves are broad or isolated.`),
      category: "stocks",
      illustration: "compass",
    });
  }
  if (strategies.length > 0) {
    const totalFollowers = strategies.reduce((acc, s) => acc + s.followerCount, 0);
    const totalTrades = strategies.reduce((acc, s) => acc + s.tradeCount, 0);
    keyTakeaways.push({
      title: "What Signal Copiers are doing",
      plainText: sanitizeNoEmDash(`${strategies.length} active Signal Copier(s) currently show ${totalFollowers} total copier link(s) and ${totalTrades} recorded trade(s). Most followed today: ${topStrategy.name} (${topStrategy.riskLevel} risk).`),
      category: "copiers",
      illustration: "scale",
    });
  }
  const largestMove = [...cryptoMovers, ...stockMovers].sort(
    (a, b) => Math.abs(b.change24h) - Math.abs(a.change24h)
  )[0];
  keyTakeaways.push({
    title: "Keep risk simple",
    plainText: sanitizeNoEmDash(
      largestMove
        ? `The sharpest recorded 24h move is ${largestMove.symbol} at ${formatPct(largestMove.change24h)}. Fast movers can reverse just as quickly, so size carefully and treat snapshots as information only.`
        : "Prices move both up and down without warning. Treat live snapshots as factual check-ins rather than predictions."
    ),
    category: "risk",
    illustration: "shield",
  });

  return {
    generatedAt,
    tierScope,
    headline: sanitizeNoEmDash(headline),
    eli5Summary: sanitizeNoEmDash(summaryParts.join(" ")),
    mood,
    keyTakeaways: keyTakeaways.slice(0, 4),
    charts: {
      cryptoBarData: cryptoMovers.map((m) => ({
        symbol: m.symbol,
        price: m.price,
        change24h: m.change24h,
      })),
      stockBarData: stockMovers.map((m) => ({
        symbol: m.symbol,
        price: m.price,
        change24h: m.change24h,
      })),
      breadthData: [
        { name: "Up (24h)", value: mood.greenCount, colorKey: "green" },
        { name: "Down (24h)", value: mood.redCount, colorKey: "red" },
        { name: "Flat", value: mood.flatCount, colorKey: "neutral" },
      ],
      strategyActivity: strategies.map((s) => ({
        name: s.name,
        followers: s.followerCount,
        trades: s.tradeCount,
        riskLevel: s.riskLevel,
      })),
      sparklines,
    },
    toolsUsed,
    provider: "tool-engine",
    disclaimer: DISCLAIMER,
  };
}

const BRIEFING_SYSTEM_INSTRUCTION = `You are Wave Market Briefings AI, explaining live market snapshots in simple, plain English for a complete beginner.

Strict rules:
1. Plain English only, zero financial jargon.
2. NEVER use em dashes or en dashes (use commas, periods, or hyphens instead).
3. NEVER give financial advice, buy/sell recommendations, price targets, or future guarantees.
4. Strictly cite ONLY numbers that appear in the provided tool output JSON. Never invent prices, percentages, ROI, or counts.
5. Keep headline concise (under 90 characters) and eli5Summary clear (2 to 4 short sentences).
6. Return 2 to 4 keyTakeaways with:
   - category: one of "crypto", "stocks", "copiers", "risk"
   - illustration: one of "wave", "compass", "scale", "shield"

Respond strictly with valid JSON matching the schema.`;

function validateGeminiBriefingOutput(parsed) {
  if (!parsed || typeof parsed !== "object") return null;
  const headline = sanitizeNoEmDash(parsed.headline);
  const eli5Summary = sanitizeNoEmDash(parsed.eli5Summary);
  if (!headline || headline.length < 4 || !eli5Summary || eli5Summary.length < 15) return null;
  if (!Array.isArray(parsed.keyTakeaways) || parsed.keyTakeaways.length === 0) return null;

  const takeaways = [];
  for (const item of parsed.keyTakeaways.slice(0, 4)) {
    if (!item || typeof item !== "object") continue;
    const title = sanitizeNoEmDash(item.title);
    const plainText = sanitizeNoEmDash(item.plainText);
    const category = String(item.category || "").trim().toLowerCase();
    const illustration = String(item.illustration || "").trim().toLowerCase();
    if (!title || !plainText) continue;
    if (!VALID_CATEGORIES.has(category)) continue;
    if (!VALID_ILLUSTRATIONS.has(illustration)) continue;
    takeaways.push({ title, plainText, category, illustration });
  }
  if (takeaways.length === 0) return null;

  return { headline: headline.slice(0, 120), eli5Summary: eli5Summary.slice(0, 1200), keyTakeaways: takeaways };
}

async function generateAiMarketBriefing({ tierScope = "all", question = "", mode = "overview" } = {}) {
  const scope = tierScope === "lifetime" ? "lifetime" : "all";
  const cleanQuestion = sanitizeNoEmDash(String(question || "").slice(0, 500));
  const cleanMode = normalizeMode(mode);
  const generatedAt = new Date().toISOString();

  const toolsUsed = [];
  const historyMeta = {};
  const sparklines = {};
  let cryptoMovers = [];
  let stockMovers = [];
  let strategies = [];

  // Always fetch market breadth stats
  const mood = await executeBriefingTool("get_market_summary_stats");
  toolsUsed.push({
    name: "get_market_summary_stats",
    summary: sanitizeNoEmDash(
      `${mood.trackedCount} tracked assets (${mood.greenCount} up, ${mood.redCount} down, ${mood.flatCount} flat, avg ${formatPct(mood.avgChangePct)})`
    ),
  });

  const needMovers = cleanMode === "overview" || cleanMode === "simplify" || cleanMode === "movers" || cleanMode === "risk";
  const needStrategies = cleanMode === "overview" || cleanMode === "simplify" || cleanMode === "copiers" || cleanMode === "risk";
  const mentionedTickers = cleanQuestion ? await detectMentionedTickers(cleanQuestion) : [];

  if (needMovers) {
    [cryptoMovers, stockMovers] = await Promise.all([
      executeBriefingTool("get_top_market_movers", { assetType: "crypto", limit: 5 }),
      executeBriefingTool("get_top_market_movers", { assetType: "stock", limit: 5 }),
    ]);
    toolsUsed.push({
      name: "get_top_market_movers",
      summary: sanitizeNoEmDash(`Fetched ${cryptoMovers.length} crypto mover(s)`),
    });
    toolsUsed.push({
      name: "get_top_market_movers",
      summary: sanitizeNoEmDash(`Fetched ${stockMovers.length} U.S. stock mover(s)`),
    });
  }

  if (needStrategies) {
    strategies = await executeBriefingTool("get_active_strategies", { limit: 5 });
    toolsUsed.push({
      name: "get_active_strategies",
      summary: sanitizeNoEmDash(`Fetched ${strategies.length} active Signal Copier(s)`),
    });
  }

  const historySymbols = [];
  const seenSymbols = new Set();
  const pushSymbol = (sym) => {
    const norm = normalizeSymbol(sym);
    if (!norm || seenSymbols.has(norm)) return;
    seenSymbols.add(norm);
    historySymbols.push(norm);
  };

  if (cleanMode === "overview" || cleanMode === "simplify" || cleanMode === "movers") {
    cryptoMovers.slice(0, 2).forEach((m) => pushSymbol(m.symbol));
    stockMovers.slice(0, 2).forEach((m) => pushSymbol(m.symbol));
  }
  mentionedTickers.forEach((sym) => pushSymbol(sym));

  if (historySymbols.length > 0) {
    const historyResults = await Promise.all(
      historySymbols.map((symbol) => executeBriefingTool("get_asset_history", { symbol, range: "1W" }))
    );
    for (const hist of historyResults) {
      if (!hist?.symbol) continue;
      historyMeta[hist.symbol] = hist;
      sparklines[hist.symbol] = hist.points || [];
      toolsUsed.push({
        name: "get_asset_history",
        summary: sanitizeNoEmDash(
          `${hist.symbol} (${hist.range}): ${hist.points.length} point(s) via ${hist.source}`
        ),
      });
    }
  }

  const fallback = buildDeterministicBriefing({
    tierScope: scope,
    mode: cleanMode,
    question: cleanQuestion,
    mood,
    cryptoMovers,
    stockMovers,
    strategies,
    sparklines,
    historyMeta,
    mentionedTickers,
    toolsUsed,
    generatedAt,
  });

  const client = getGeminiClient();
  if (!client) {
    return fallback;
  }

  try {
    const toolPayload = {
      tierScope: scope,
      mode: cleanMode,
      question: cleanQuestion || null,
      mood,
      topCryptoMovers: cryptoMovers,
      topStockMovers: stockMovers,
      activeStrategies: strategies,
      assetHistory: historyMeta,
    };

    const prompt = [
      `Requested mode: ${cleanMode}`,
      `VIP tier scope: ${scope}`,
      cleanQuestion ? `User question: ${cleanQuestion}` : "Task: Produce a clear beginner-friendly briefing summarizing these live snapshots.",
      `Live tool outputs JSON:\n${JSON.stringify(toolPayload)}`,
    ].join("\n\n");

    const response = await client.interactions.create({
      model: "gemini-4-hydrogen",
      input: prompt,
      system_instruction: BRIEFING_SYSTEM_INSTRUCTION,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            headline: { type: "string" },
            eli5Summary: { type: "string" },
            keyTakeaways: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  plainText: { type: "string" },
                  category: { type: "string", enum: ["crypto", "stocks", "copiers", "risk"] },
                  illustration: { type: "string", enum: ["wave", "compass", "scale", "shield"] },
                },
                required: ["title", "plainText", "category", "illustration"],
              },
            },
          },
          required: ["headline", "eli5Summary", "keyTakeaways"],
        },
      },
    });

    const rawText = response?.output_text || "";
    const parsed = JSON.parse(rawText);
    const validated = validateGeminiBriefingOutput(parsed);
    if (validated) {
      return {
        ...fallback,
        headline: validated.headline,
        eli5Summary: validated.eli5Summary,
        keyTakeaways: validated.keyTakeaways,
        provider: "gemini",
      };
    }
  } catch (err) {
    console.warn("Gemini briefing AI fallback triggered:", err.message);
  }

  return fallback;
}

module.exports = {
  BRIEFING_TOOLS,
  executeBriefingTool,
  generateAiMarketBriefing,
  getTopMarketMovers,
  getAssetHistory,
  getActiveStrategies,
  getMarketSummaryStats,
  DISCLAIMER,
};
