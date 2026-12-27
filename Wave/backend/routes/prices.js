/**
 * routes/prices.js
 * GET /api/prices              — All coin/stock prices (cached, refreshed every 20s)
 * GET /api/prices/live-metrics — Server-side cached market metrics (60s TTL)
 * GET /api/prices/fx           — Server-side cached USD FX rates (1h TTL)
 * GET /api/prices/:symbol      — Single coin price
 *
 * Uses upstream market feeds server-side so browsers never leak requests directly.
 */

const router = require("express").Router();
const { queryOne, queryAll, execute } = require("../db");
const { fetchWithTimeout } = require("../utils/http");
const shutdownSignal = require("../lib/shutdownSignal");

const COIN_IDS = {
  BTC:  "bitcoin",
  ETH:  "ethereum",
  SOL:  "solana",
  ADA:  "cardano",
  LINK: "chainlink",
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

let lastMetricsFetch = 0;
let cachedMetrics = null;
let inFlightMetricsFetch = null;
const METRICS_CACHE_TTL = 60_000;

let lastFxFetch = 0;
let cachedFx = null;
let inFlightFxFetch = null;
const FX_CACHE_TTL = 60 * 60 * 1000;

function marketHeaders() {
  const headers = { Accept: "application/json" };
  if (process.env.COINGECKO_API_KEY) headers["x-cg-demo-api-key"] = process.env.COINGECKO_API_KEY;
  return headers;
}

// ── Fetch live prices from upstream feed ──────────────────────────────────────
async function fetchLivePrices() {
  if (inFlightFetch) return inFlightFetch;
  inFlightFetch = (async () => {
    const ids = Object.values(COIN_IDS).join(",");
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`;
    try {
      const res = await fetchWithTimeout(url, { headers: marketHeaders(), signal: shutdownSignal.signal });
      if (shutdownSignal.signal.aborted) return;
      if (!res.ok) throw new Error(`Market price feed HTTP ${res.status}`);
      const data = await res.json();
      if (shutdownSignal.signal.aborted) return;

      for (const [sym, id] of Object.entries(COIN_IDS)) {
        const entry = data[id];
        if (entry) {
          await execute(
            "UPDATE price_cache SET price = ?, change_24h = ?, updated_at = datetime('now') WHERE symbol = ?",
            [entry.usd, entry.usd_24h_change ?? 0, sym]
          );
        }
      }
      lastFetch = Date.now();
    } catch (err) {
      if (err.name === "AbortError" && shutdownSignal.signal.aborted) return;
      throw err;
    }
  })();

  try {
    await inFlightFetch;
  } finally {
    inFlightFetch = null;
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
    const points = await queryAll(
      "SELECT price, change_24h, recorded_at FROM price_history WHERE symbol = ? ORDER BY recorded_at ASC",
      [symbol]
    );
    res.json({ symbol, points });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
module.exports.fetchLivePrices = fetchLivePrices;
