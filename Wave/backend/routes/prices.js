/**
 * routes/prices.js
 * GET /api/prices              — All coin/stock prices (cached, refreshed every 20s)
 * GET /api/prices/live-metrics — Server-side cached market metrics (60s TTL)
 * GET /api/prices/fx           — Server-side cached USD FX rates (1h TTL)
 * GET /api/prices/:symbol      — Single coin/stock price
 * GET /api/prices/:symbol/history?range=1H|1D|1W|1M — Price history (DB or real candles)
 *
 * Uses upstream market feeds server-side so browsers never leak requests directly.
 */

const router = require("express").Router();
const { queryOne, queryAll, execute } = require("../db");
const { fetchWithTimeout } = require("../utils/http");
const shutdownSignal = require("../lib/shutdownSignal");
const { fetchStockPrices, fetchStockHistory, STOCK_SYMBOLS } = require("../services/stocks");

const COIN_IDS = {
  BTC:  "bitcoin",
  ETH:  "ethereum",
  SOL:  "solana",
  ADA:  "cardano",
  LINK: "chainlink",
};

const BINANCE_SYMBOLS = {
  BTC:  "BTCUSDT",
  ETH:  "ETHUSDT",
  SOL:  "SOLUSDT",
  ADA:  "ADAUSDT",
  LINK: "LINKUSDT",
};
const BINANCE_TO_SYM = new Map(Object.entries(BINANCE_SYMBOLS).map(([sym, pair]) => [pair, sym]));

const KRAKEN_PAIRS = {
  BTC:  "XBTUSD",
  ETH:  "ETHUSD",
  SOL:  "SOLUSD",
  ADA:  "ADAUSD",
  LINK: "LINKUSD",
};
const KRAKEN_RESULT_ALIASES = {
  XXBTZUSD: "BTC",
  XBTUSD:   "BTC",
  XETHZUSD: "ETH",
  ETHUSD:   "ETH",
  SOLUSD:   "SOL",
  ADAUSD:   "ADA",
  LINKUSD:  "LINK",
};

const STOCK_SYMBOL_SET = new Set(STOCK_SYMBOLS);

const CRYPTO_HISTORY_RANGES = {
  "1H": { binanceInterval: "5m",  binanceLimit: 12,  cgDays: "1",  filterLastHour: true },
  "1D": { binanceInterval: "15m", binanceLimit: 96,  cgDays: "1",  filterLastHour: false },
  "1W": { binanceInterval: "1h",  binanceLimit: 168, cgDays: "7",  filterLastHour: false },
  "1M": { binanceInterval: "4h",  binanceLimit: 180, cgDays: "30", filterLastHour: false },
};

const METRIC_IDS = {
  ...COIN_IDS,
  USDT: "tether",
  USDC: "usd-coin",
  BNB:  "binancecoin",
  XRP:  "ripple",
  DOGE: "dogecoin",
  TRX:  "tron",
  TON:  "the-open-network",
  LTC:  "litecoin",
  AVAX: "avalanche-2",
  DOT:  "polkadot",
  POL:  "matic-network",
  SUI:  "sui",
  APT:  "aptos",
  NEAR: "near",
  ATOM: "cosmos",
  XLM:  "stellar",
  ALGO: "algorand",
  BCH:  "bitcoin-cash",
  ETC:  "ethereum-classic",
  UNI:  "uniswap",
  AAVE: "aave",
  SHIB: "shiba-inu",
  PEPE: "pepe",
  DAI:  "dai",
  FIL:  "filecoin",
  ICP:  "internet-computer",
};
const ID_TO_METRIC_SYM = new Map(Object.entries(METRIC_IDS).map(([sym, id]) => [id, sym]));

let lastFetch = 0;
let inFlightFetch = null;
const CACHE_TTL = 20_000;
const FALLBACK_TIMEOUT_MS = 5000;

let lastMetricsFetch = 0;
let cachedMetrics = null;
let inFlightMetricsFetch = null;
const METRICS_CACHE_TTL = 60_000;

let lastFxFetch = 0;
let cachedFx = null;
let inFlightFxFetch = null;
const FX_CACHE_TTL = 60 * 60 * 1000;

const HISTORY_CACHE_TTL = 10 * 60 * 1000;
const historyCache = new Map();
const inFlightHistory = new Map();

let lastStockWarmAttempt = 0;
let inFlightStockWarm = null;
const STOCK_WARM_INTERVAL_MS = 120_000;

function isPositivePrice(value) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0;
}

function marketHeaders() {
  const headers = { Accept: "application/json" };
  if (process.env.COINGECKO_API_KEY) headers["x-cg-demo-api-key"] = process.env.COINGECKO_API_KEY;
  return headers;
}

function normalizeHistoryRange(raw) {
  const upper = String(raw || "1D").trim().toUpperCase();
  return CRYPTO_HISTORY_RANGES[upper] ? upper : "1D";
}

function pctChange(price, base) {
  if (!isPositivePrice(base)) return 0;
  const pct = ((price - base) / base) * 100;
  return Number.isFinite(pct) ? Number(pct.toFixed(2)) : 0;
}

async function upsertCryptoPrice(symbol, price, change24h, preserveExistingChange = false) {
  if (!isPositivePrice(price) || shutdownSignal.signal.aborted) return false;
  const safePrice = Number(price);
  if (preserveExistingChange) {
    await execute(
      `INSERT INTO price_cache (symbol, price, change_24h, asset_type, updated_at)
       VALUES (?, ?, 0, 'crypto', datetime('now'))
       ON CONFLICT(symbol) DO UPDATE SET
         price = excluded.price,
         asset_type = 'crypto',
         updated_at = excluded.updated_at`,
      [symbol, safePrice]
    );
  } else {
    const safeChange = Number.isFinite(Number(change24h)) ? Number(change24h) : 0;
    await execute(
      `INSERT INTO price_cache (symbol, price, change_24h, asset_type, updated_at)
       VALUES (?, ?, ?, 'crypto', datetime('now'))
       ON CONFLICT(symbol) DO UPDATE SET
         price = excluded.price,
         change_24h = excluded.change_24h,
         asset_type = 'crypto',
         updated_at = excluded.updated_at`,
      [symbol, safePrice, safeChange]
    );
  }
  return true;
}

async function fetchCoinGeckoPrices(resolved) {
  const ids = Object.values(COIN_IDS).join(",");
  const url = `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`;
  const res = await fetchWithTimeout(
    url,
    { headers: marketHeaders(), signal: shutdownSignal.signal },
    FALLBACK_TIMEOUT_MS
  );
  if (shutdownSignal.signal.aborted) return;
  if (!res.ok) throw new Error(`CoinGecko price feed HTTP ${res.status}`);
  const data = await res.json();
  if (shutdownSignal.signal.aborted || !data || typeof data !== "object") return;

  for (const [sym, id] of Object.entries(COIN_IDS)) {
    const entry = data[id];
    if (entry && isPositivePrice(entry.usd)) {
      const changeRaw = Number(entry.usd_24h_change);
      resolved[sym] = {
        price: Number(entry.usd),
        change24h: Number.isFinite(changeRaw) ? changeRaw : 0,
        preserveExistingChange: false,
      };
    }
  }
}

async function fetchBinancePrices(missingSymbols, resolved) {
  const pairs = missingSymbols.map(sym => BINANCE_SYMBOLS[sym]).filter(Boolean);
  if (!pairs.length) return;
  const encodedSymbols = encodeURIComponent(JSON.stringify(pairs));
  const url = `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodedSymbols}`;
  const res = await fetchWithTimeout(
    url,
    { headers: { Accept: "application/json" }, signal: shutdownSignal.signal },
    FALLBACK_TIMEOUT_MS
  );
  if (shutdownSignal.signal.aborted) return;
  if (!res.ok) throw new Error(`Binance ticker HTTP ${res.status}`);
  const list = await res.json();
  if (shutdownSignal.signal.aborted || !Array.isArray(list)) return;

  for (const item of list) {
    const sym = BINANCE_TO_SYM.get(String(item?.symbol || "").toUpperCase());
    if (!sym || resolved[sym]) continue;
    if (!isPositivePrice(item.lastPrice)) continue;
    const changeRaw = Number(item.priceChangePercent);
    resolved[sym] = {
      price: Number(item.lastPrice),
      change24h: Number.isFinite(changeRaw) ? changeRaw : 0,
      preserveExistingChange: false,
    };
  }
}

async function fetchCoinbasePrices(missingSymbols, resolved) {
  const results = await Promise.allSettled(
    missingSymbols.map(async sym => {
      const url = `https://api.coinbase.com/v2/prices/${encodeURIComponent(sym)}-USD/spot`;
      const res = await fetchWithTimeout(
        url,
        { headers: { Accept: "application/json" }, signal: shutdownSignal.signal },
        FALLBACK_TIMEOUT_MS
      );
      if (shutdownSignal.signal.aborted) return null;
      if (!res.ok) throw new Error(`Coinbase spot HTTP ${res.status} for ${sym}`);
      const data = await res.json();
      const amount = Number(data?.data?.amount);
      if (!isPositivePrice(amount)) return null;
      return { sym, price: amount };
    })
  );

  for (const result of results) {
    if (result.status === "fulfilled" && result.value && !resolved[result.value.sym]) {
      resolved[result.value.sym] = {
        price: result.value.price,
        change24h: 0,
        preserveExistingChange: true,
      };
    }
  }
}

async function fetchKrakenPrices(missingSymbols, resolved) {
  const pairs = missingSymbols.map(sym => KRAKEN_PAIRS[sym]).filter(Boolean);
  if (!pairs.length) return;
  const url = `https://api.kraken.com/0/public/Ticker?pair=${encodeURIComponent(pairs.join(","))}`;
  const res = await fetchWithTimeout(
    url,
    { headers: { Accept: "application/json" }, signal: shutdownSignal.signal },
    FALLBACK_TIMEOUT_MS
  );
  if (shutdownSignal.signal.aborted) return;
  if (!res.ok) throw new Error(`Kraken ticker HTTP ${res.status}`);
  const data = await res.json();
  if (shutdownSignal.signal.aborted) return;
  const result = data?.result;
  if (!result || typeof result !== "object") return;

  for (const [key, entry] of Object.entries(result)) {
    const sym = KRAKEN_RESULT_ALIASES[key.toUpperCase()];
    if (!sym || resolved[sym]) continue;
    const lastPrice = Number(Array.isArray(entry?.c) ? entry.c[0] : NaN);
    if (!isPositivePrice(lastPrice)) continue;
    const openPrice = Number(entry?.o);
    if (isPositivePrice(openPrice)) {
      resolved[sym] = {
        price: lastPrice,
        change24h: ((lastPrice - openPrice) / openPrice) * 100,
        preserveExistingChange: false,
      };
    } else {
      resolved[sym] = {
        price: lastPrice,
        change24h: 0,
        preserveExistingChange: true,
      };
    }
  }
}

// ── Fetch live prices from upstream feed with resilient fallbacks ─────────────
async function fetchLivePrices() {
  if (inFlightFetch) return inFlightFetch;
  inFlightFetch = (async () => {
    const allSymbols = Object.keys(COIN_IDS);
    const resolved = {};
    const errors = [];

    const runProvider = async (label, fn) => {
      if (shutdownSignal.signal.aborted) return;
      const missing = allSymbols.filter(sym => !resolved[sym]);
      if (!missing.length) return;
      try {
        await fn(missing, resolved);
      } catch (err) {
        if (err.name === "AbortError" && shutdownSignal.signal.aborted) return;
        errors.push(`${label}: ${err.message}`);
      }
    };

    await runProvider("CoinGecko", (_missing, out) => fetchCoinGeckoPrices(out));
    await runProvider("Binance", fetchBinancePrices);
    await runProvider("Coinbase", fetchCoinbasePrices);
    await runProvider("Kraken", fetchKrakenPrices);

    if (shutdownSignal.signal.aborted) return;

    let updatedCount = 0;
    for (const [sym, entry] of Object.entries(resolved)) {
      const wrote = await upsertCryptoPrice(sym, entry.price, entry.change24h, entry.preserveExistingChange);
      if (wrote) updatedCount++;
    }

    if (updatedCount > 0) {
      lastFetch = Date.now();
      return;
    }

    throw new Error(errors.length ? `All crypto price feeds failed (${errors.join("; ")})` : "No valid crypto prices returned");
  })();

  try {
    await inFlightFetch;
  } finally {
    inFlightFetch = null;
  }
}

function maybeWarmZeroStocks(rows) {
  if (process.env.NODE_ENV === "test") return;
  if (shutdownSignal.signal.aborted) return;
  if (inFlightStockWarm) return;
  if (Date.now() - lastStockWarmAttempt < STOCK_WARM_INTERVAL_MS) return;

  const hasZeroStock = rows.some(
    r => (r.asset_type || "crypto") === "stock" && !isPositivePrice(r.price)
  );
  if (!hasZeroStock) return;

  lastStockWarmAttempt = Date.now();
  inFlightStockWarm = fetchStockPrices()
    .catch(err => {
      if (err.name === "AbortError" && shutdownSignal.signal.aborted) return;
      console.warn("Background stock warm failed:", err.message);
    })
    .finally(() => {
      inFlightStockWarm = null;
    });
}

async function fetchBinanceHistory(symbol, range) {
  const pair = BINANCE_SYMBOLS[symbol];
  const cfg = CRYPTO_HISTORY_RANGES[range] || CRYPTO_HISTORY_RANGES["1D"];
  if (!pair) return [];
  const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=${cfg.binanceInterval}&limit=${cfg.binanceLimit}`;
  const res = await fetchWithTimeout(
    url,
    { headers: { Accept: "application/json" }, signal: shutdownSignal.signal },
    FALLBACK_TIMEOUT_MS
  );
  if (shutdownSignal.signal.aborted || !res.ok) return [];
  const rows = await res.json();
  if (!Array.isArray(rows)) return [];

  const parsed = [];
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const ts = Number(row[0]);
    const close = Number(row[4]);
    if (!Number.isFinite(ts) || !isPositivePrice(close)) continue;
    parsed.push({ ts, price: close });
  }
  if (!parsed.length) return [];

  const base = parsed[0].price;
  return parsed.map(p => ({
    price: p.price,
    change_24h: pctChange(p.price, base),
    recorded_at: new Date(p.ts).toISOString(),
  }));
}

async function fetchCoinGeckoHistory(symbol, range) {
  const id = COIN_IDS[symbol];
  const cfg = CRYPTO_HISTORY_RANGES[range] || CRYPTO_HISTORY_RANGES["1D"];
  if (!id) return [];
  const url = `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=${cfg.cgDays}`;
  const res = await fetchWithTimeout(
    url,
    { headers: marketHeaders(), signal: shutdownSignal.signal },
    FALLBACK_TIMEOUT_MS
  );
  if (shutdownSignal.signal.aborted || !res.ok) return [];
  const data = await res.json();
  const prices = data?.prices;
  if (!Array.isArray(prices)) return [];

  let parsed = [];
  for (const entry of prices) {
    if (!Array.isArray(entry) || entry.length < 2) continue;
    const ts = Number(entry[0]);
    const price = Number(entry[1]);
    if (!Number.isFinite(ts) || !isPositivePrice(price)) continue;
    parsed.push({ ts, price });
  }
  if (!parsed.length) return [];

  if (cfg.filterLastHour) {
    const cutoff = parsed[parsed.length - 1].ts - 60 * 60 * 1000;
    const lastHour = parsed.filter(p => p.ts >= cutoff);
    parsed = lastHour.length >= 2 ? lastHour : parsed.slice(-12);
  }

  const base = parsed[0].price;
  return parsed.map(p => ({
    price: p.price,
    change_24h: pctChange(p.price, base),
    recorded_at: new Date(p.ts).toISOString(),
  }));
}

async function fetchRemoteHistory(symbol, range) {
  const cacheKey = `${symbol}:${range}`;
  const cached = historyCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt <= HISTORY_CACHE_TTL) {
    return cached.points;
  }
  if (inFlightHistory.has(cacheKey)) return inFlightHistory.get(cacheKey);

  const task = (async () => {
    let points = [];
    if (COIN_IDS[symbol]) {
      try {
        points = await fetchBinanceHistory(symbol, range);
      } catch (err) {
        if (err.name === "AbortError" && shutdownSignal.signal.aborted) return [];
      }
      if (!points.length && !shutdownSignal.signal.aborted) {
        try {
          points = await fetchCoinGeckoHistory(symbol, range);
        } catch (err) {
          if (err.name === "AbortError" && shutdownSignal.signal.aborted) return [];
        }
      }
    } else if (STOCK_SYMBOL_SET.has(symbol)) {
      try {
        points = await fetchStockHistory(symbol, range);
      } catch (err) {
        if (err.name === "AbortError" && shutdownSignal.signal.aborted) return [];
      }
    }

    const cleanPoints = Array.isArray(points)
      ? points.filter(p => isPositivePrice(p?.price) && typeof p?.recorded_at === "string")
      : [];
    if (cleanPoints.length > 0) {
      historyCache.set(cacheKey, { points: cleanPoints, fetchedAt: Date.now() });
    }
    return cleanPoints;
  })();

  inFlightHistory.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightHistory.delete(cacheKey);
  }
}

async function fetchLiveMetrics() {
  if (inFlightMetricsFetch) return inFlightMetricsFetch;
  inFlightMetricsFetch = (async () => {
    const ids = Object.values(METRIC_IDS).join(",");
    const url = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${encodeURIComponent(ids)}&order=market_cap_desc&per_page=50&page=1&sparkline=false`;
    try {
      const res = await fetchWithTimeout(url, { headers: marketHeaders(), signal: shutdownSignal.signal }, 5000);
      if (shutdownSignal.signal.aborted) return cachedMetrics || {};
      if (!res.ok) throw new Error(`Market metrics feed HTTP ${res.status}`);
      const list = await res.json();
      if (!Array.isArray(list)) return cachedMetrics || {};

      const mapped = {};
      for (const item of list) {
        const sym = ID_TO_METRIC_SYM.get(item.id) || String(item.symbol || "").toUpperCase();
        if (!sym) continue;
        mapped[sym] = {
          symbol: sym,
          price: item.current_price ?? null,
          change24h: item.price_change_percentage_24h ?? 0,
          marketCap: item.market_cap ?? null,
          volume24h: item.total_volume ?? null,
          circulatingSupply: item.circulating_supply ?? null,
          totalSupply: item.total_supply ?? null,
          rank: item.market_cap_rank ?? null,
          ath: item.ath ?? null,
          athChangePct: item.ath_change_percentage ?? null,
          high24h: item.high_24h ?? null,
          low24h: item.low_24h ?? null,
          updatedAt: item.last_updated || new Date().toISOString(),
        };
      }
      cachedMetrics = mapped;
      lastMetricsFetch = Date.now();
      return mapped;
    } catch (err) {
      if (err.name === "AbortError" && shutdownSignal.signal.aborted) return cachedMetrics || {};
      console.warn("Live metrics fetch failed; using fallback:", err.message);
      return cachedMetrics || {};
    }
  })();

  try {
    return await inFlightMetricsFetch;
  } finally {
    inFlightMetricsFetch = null;
  }
}

async function fetchFxRates() {
  if (inFlightFxFetch) return inFlightFxFetch;
  inFlightFxFetch = (async () => {
    const url = "https://open.er-api.com/v6/latest/USD";
    try {
      const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" }, signal: shutdownSignal.signal }, 5000);
      if (shutdownSignal.signal.aborted) return cachedFx || {};
      if (!res.ok) throw new Error(`FX feed HTTP ${res.status}`);
      const data = await res.json();
      const raw = data?.rates;
      if (!raw || typeof raw !== "object") throw new Error("FX payload missing rates");

      const rates = { USD: 1 };
      for (const code of ["EUR", "GBP", "NGN"]) {
        const val = Number(raw[code]);
        if (Number.isFinite(val) && val > 0) rates[code] = val;
      }
      if (Object.keys(rates).length <= 1) throw new Error("FX rates unavailable");

      const payload = {
        base: "USD",
        rates,
        updatedAt: data.time_last_update_utc || new Date().toISOString(),
      };
      cachedFx = payload;
      lastFxFetch = Date.now();
      return payload;
    } catch (err) {
      if (err.name === "AbortError" && shutdownSignal.signal.aborted) return cachedFx || {};
      console.warn("FX rate fetch failed; using fallback:", err.message);
      return cachedFx || {};
    }
  })();

  try {
    return await inFlightFxFetch;
  } finally {
    inFlightFxFetch = null;
  }
}

// ── Routes ────────────────────────────────────────────────────────────────────
router.get("/", async (req, res) => {
  try {
    if (Date.now() - lastFetch > CACHE_TTL) {
      try { await fetchLivePrices(); }
      catch (err) { console.warn("Live price refresh failed; serving cached prices:", err.message); }
    }

    const rows   = await queryAll("SELECT * FROM price_cache");
    maybeWarmZeroStocks(rows);
    const prices = {};
    rows.forEach(r => {
      prices[r.symbol] = {
        symbol:    r.symbol,
        price:     r.price,
        change24h: parseFloat((r.change_24h || 0).toFixed(2)),
        updatedAt: r.updated_at,
        assetType: r.asset_type || "crypto",
      };
    });
    res.json(prices);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/live-metrics", async (req, res) => {
  try {
    if (cachedMetrics && Date.now() - lastMetricsFetch <= METRICS_CACHE_TTL) {
      return res.json(cachedMetrics);
    }
    const metrics = await fetchLiveMetrics();
    res.json(metrics && typeof metrics === "object" ? metrics : {});
  } catch {
    res.json(cachedMetrics || {});
  }
});

router.get("/fx", async (req, res) => {
  try {
    if (cachedFx && Date.now() - lastFxFetch <= FX_CACHE_TTL) {
      return res.json(cachedFx);
    }
    const fx = await fetchFxRates();
    res.json(fx && typeof fx === "object" ? fx : {});
  } catch {
    res.json(cachedFx || {});
  }
});

router.get("/:symbol", async (req, res) => {
  try {
    const symbol = req.params.symbol.toUpperCase();
    const row    = await queryOne("SELECT * FROM price_cache WHERE symbol = ?", [symbol]);
    if (!row) return res.status(404).json({ error: "Symbol not found" });
    res.json({
      symbol:    row.symbol,
      price:     row.price,
      change24h: row.change_24h,
      updatedAt: row.updated_at,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/:symbol/history", async (req, res) => {
  try {
    const symbol = req.params.symbol.toUpperCase();
    const range = normalizeHistoryRange(req.query?.range);
    const windowHours = range === "1H" ? 1 : range === "1W" ? 168 : range === "1M" ? 720 : 24;
    const dbRows = await queryAll(
      "SELECT price, change_24h, recorded_at FROM price_history WHERE symbol = ? AND price > 0 AND recorded_at >= datetime('now', ?) ORDER BY recorded_at ASC",
      [symbol, `-${windowHours} hours`]
    );
    const localPoints = dbRows.filter(p => isPositivePrice(p.price));
    const distinctPrices = new Set(localPoints.map(p => Number(p.price).toFixed(6))).size;
    if (localPoints.length >= 6 && distinctPrices >= 6) {
      return res.json({ symbol, points: localPoints });
    }

    const remotePoints = await fetchRemoteHistory(symbol, range);
    if (remotePoints.length > 0) {
      return res.json({ symbol, points: remotePoints });
    }

    res.json({ symbol, points: localPoints });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
module.exports.fetchLivePrices = fetchLivePrices;
module.exports.maybeWarmZeroStocks = maybeWarmZeroStocks;
