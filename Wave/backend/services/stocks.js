/**
 * services/stocks.js
 * Fetches real stock quotes from Finnhub (when FINNHUB_API_KEY is configured)
 * with key-free live fallbacks (Yahoo Finance v8 chart, then Stooq CSV) and
 * writes positive prices into price_cache (asset_type='stock').
 *
 * Never hardcode API keys in source.
 */

const { execute } = require("../db");
const { fetchWithTimeout } = require("../utils/http");
const shutdownSignal = require("../lib/shutdownSignal");

const FALLBACK_TIMEOUT_MS = 5000;
const FALLBACK_BATCH_SIZE = 5;
const FALLBACK_HEADERS = {
  "User-Agent": "Mozilla/5.0",
  Accept: "application/json",
};
const STOOQ_HEADERS = {
  "User-Agent": "Mozilla/5.0",
  Accept: "text/csv,text/plain,*/*",
};

const STOCK_HISTORY_RANGES = {
  "1H": { interval: "5m", range: "1d", filterLastHour: true },
  "1D": { interval: "5m", range: "1d", filterLastHour: false },
  "1W": { interval: "1h", range: "5d", filterLastHour: false },
  "1M": { interval: "1d", range: "1mo", filterLastHour: false },
};

function isPositivePrice(value) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0;
}

function normalizeSymbol(symbol) {
  return String(symbol || "").trim().toUpperCase();
}

// A curated, broad set across major sectors — not "all stocks," but wide
// enough to be useful. At the current 5-minute refresh cycle this averages
// ~8 calls/min, well inside Finnhub's 60/min free-tier limit even with
// this many symbols. Easy to extend further — just add to this list.
const STOCK_NAMES = {
  // Tech
  AAPL: "Apple Inc.", MSFT: "Microsoft Corp.", GOOGL: "Alphabet Inc.", AMZN: "Amazon.com Inc.",
  TSLA: "Tesla Inc.", NVDA: "NVIDIA Corp.", META: "Meta Platforms", NFLX: "Netflix Inc.",
  ADBE: "Adobe Inc.", CRM: "Salesforce Inc.", ORCL: "Oracle Corp.", INTC: "Intel Corp.",
  AMD: "Advanced Micro Devices", CSCO: "Cisco Systems", IBM: "IBM Corp.",
  // Finance
  JPM: "JPMorgan Chase", V: "Visa Inc.", MA: "Mastercard Inc.", BAC: "Bank of America",
  WFC: "Wells Fargo", GS: "Goldman Sachs", MS: "Morgan Stanley", AXP: "American Express",
  // Healthcare
  JNJ: "Johnson & Johnson", PFE: "Pfizer Inc.", UNH: "UnitedHealth Group",
  ABBV: "AbbVie Inc.", MRK: "Merck & Co.", LLY: "Eli Lilly and Co.",
  // Consumer
  WMT: "Walmart Inc.", PG: "Procter & Gamble", KO: "Coca-Cola Co.", PEP: "PepsiCo Inc.",
  MCD: "McDonald's Corp.", NKE: "Nike Inc.", SBUX: "Starbucks Corp.", DIS: "Walt Disney Co.",
  HD: "Home Depot Inc.", COST: "Costco Wholesale",
  // Energy & Industrials
  XOM: "Exxon Mobil Corp.", CVX: "Chevron Corp.", BA: "Boeing Co.", CAT: "Caterpillar Inc.", GE: "General Electric",
  // Telecom
  T: "AT&T Inc.", VZ: "Verizon Communications",
};
const STOCK_SYMBOLS = Object.keys(STOCK_NAMES);

// Finnhub counts requests in short windows, so sending the whole symbol list
// concurrently can receive HTTP 429 even when the five-minute average looks
// safe. All quote calls in this process share this queue and are kept below
// one request per second by default. The values remain configurable for paid
// plans without requiring a code change.
const DEFAULT_REQUEST_INTERVAL_MS = 1100;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 61_000;
const MAX_RATE_LIMIT_RETRIES = 1;

function positiveInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function requestIntervalMs() {
  return positiveInteger(
    process.env.FINNHUB_REQUEST_INTERVAL_MS,
    DEFAULT_REQUEST_INTERVAL_MS
  );
}

function defaultCooldownMs() {
  return positiveInteger(
    process.env.FINNHUB_RATE_LIMIT_COOLDOWN_MS,
    DEFAULT_RATE_LIMIT_COOLDOWN_MS
  );
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function abortError() {
  const e = new Error("aborted");
  e.name = "AbortError";
  return e;
}

function abortableSleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(abortError());
    const onAbort = () => { clearTimeout(timer); reject(abortError()); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", onAbort); resolve(); }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function retryAfterMs(response) {
  const raw = response.headers.get("retry-after");
  if (!raw) return defaultCooldownMs();

  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.max(1000, Math.ceil(seconds * 1000));
  }

  const retryAt = Date.parse(raw);
  return Number.isFinite(retryAt)
    ? Math.max(1000, retryAt - Date.now())
    : defaultCooldownMs();
}

let requestQueue = Promise.resolve();
let nextRequestAt = 0;
let rateLimitUntil = 0;

function queueFinnhubRequest(url) {
  const request = requestQueue.then(async () => {
    const waitMs = Math.max(nextRequestAt, rateLimitUntil) - Date.now();
    if (waitMs > 0) await abortableSleep(waitMs, shutdownSignal.signal);
    if (shutdownSignal.signal.aborted) throw abortError();

    const response = await fetchWithTimeout(url, { signal: shutdownSignal.signal });
    nextRequestAt = Date.now() + requestIntervalMs();
    if (response.status === 429) {
      rateLimitUntil = Math.max(
        rateLimitUntil,
        Date.now() + retryAfterMs(response)
      );
    }
    return response;
  });

  // A failed request must not poison the shared queue for later refreshes.
  requestQueue = request.catch(() => undefined);
  return request;
}

async function fetchStockQuote(symbol) {
  const apiKey = process.env.FINNHUB_API_KEY;
  if (!apiKey) throw new Error("FINNHUB_API_KEY is not set");

  const url = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(apiKey)}`;
  let res;
  for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt++) {
    res = await queueFinnhubRequest(url);
    if (res.status !== 429) break;
    if (attempt === MAX_RATE_LIMIT_RETRIES) {
      const error = new Error(`Finnhub rate limit persisted for ${symbol} after retry`);
      error.code = "FINNHUB_RATE_LIMITED";
      throw error;
    }
    console.warn(`Stocks: Finnhub rate-limited ${symbol}; waiting before one retry`);
  }

  if (!res.ok) throw new Error(`Finnhub request failed for ${symbol}: HTTP ${res.status}`);
  const data = await res.json();

  // Finnhub returns c:0 for an invalid/unknown symbol rather than an error
  // status — treat that as "no real data" instead of writing a fake $0 price.
  if (!data || !isPositivePrice(data.c)) {
    throw new Error(`No quote data returned for ${symbol}`);
  }

  return {
    symbol,
    price: Number(data.c),
    // Finnhub gives the day's absolute + percent change directly (dp) —
    // reuse that rather than recomputing it ourselves.
    change24h: typeof data.dp === "number" && Number.isFinite(data.dp) ? data.dp : 0,
  };
}

async function fetchYahooQuote(symbol) {
  const sym = normalizeSymbol(symbol);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1d&range=5d`;
  const res = await fetchWithTimeout(
    url,
    { headers: FALLBACK_HEADERS, signal: shutdownSignal.signal },
    FALLBACK_TIMEOUT_MS
  );
  if (shutdownSignal.signal.aborted) throw abortError();
  if (!res.ok) throw new Error(`Yahoo Finance quote HTTP ${res.status} for ${sym}`);
  const data = await res.json();
  if (shutdownSignal.signal.aborted) throw abortError();

  const meta = data?.chart?.result?.[0]?.meta;
  const price = Number(meta?.regularMarketPrice);
  if (!isPositivePrice(price)) {
    throw new Error(`Yahoo Finance returned no positive price for ${sym}`);
  }

  const prevClose = isPositivePrice(meta?.previousClose)
    ? Number(meta.previousClose)
    : isPositivePrice(meta?.chartPreviousClose)
      ? Number(meta.chartPreviousClose)
      : null;
  const change24h = prevClose ? ((price - prevClose) / prevClose) * 100 : 0;

  return {
    symbol: sym,
    price,
    change24h: Number.isFinite(change24h) ? change24h : 0,
    source: "yahoo",
  };
}

function parseStooqCsv(csvText, symbol) {
  const lines = String(csvText || "")
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
  if (lines.length < 2) throw new Error(`Stooq CSV missing rows for ${symbol}`);

  const headers = lines[0].split(",").map(h => h.trim().toLowerCase());
  const values = lines[1].split(",").map(v => v.trim());
  const openIdx = headers.indexOf("open");
  const closeIdx = headers.indexOf("close");
  if (closeIdx === -1) throw new Error(`Stooq CSV missing close column for ${symbol}`);

  const closeRaw = values[closeIdx];
  if (!closeRaw || closeRaw.toUpperCase() === "N/D") {
    throw new Error(`Stooq returned N/D for ${symbol}`);
  }
  const price = Number(closeRaw);
  if (!isPositivePrice(price)) {
    throw new Error(`Stooq returned invalid price for ${symbol}`);
  }

  const openRaw = openIdx >= 0 ? values[openIdx] : "";
  const open = openRaw && openRaw.toUpperCase() !== "N/D" ? Number(openRaw) : NaN;
  const change24h = isPositivePrice(open) ? ((price - open) / open) * 100 : 0;

  return {
    symbol,
    price,
    change24h: Number.isFinite(change24h) ? change24h : 0,
    source: "stooq",
  };
}

async function fetchStooqQuote(symbol) {
  const sym = normalizeSymbol(symbol);
  const url = `https://stooq.com/q/l/?s=${encodeURIComponent(sym.toLowerCase())}.us&f=sd2t2ohlcv&h&e=csv`;
  const res = await fetchWithTimeout(
    url,
    { headers: STOOQ_HEADERS, signal: shutdownSignal.signal },
    FALLBACK_TIMEOUT_MS
  );
  if (shutdownSignal.signal.aborted) throw abortError();
  if (!res.ok) throw new Error(`Stooq HTTP ${res.status} for ${sym}`);
  const text = await res.text();
  if (shutdownSignal.signal.aborted) throw abortError();
  return parseStooqCsv(text, sym);
}

async function fetchFallbackStockQuote(symbol) {
  const sym = normalizeSymbol(symbol);
  if (!sym) throw new Error("Stock symbol is required");
  let yahooErr;
  try {
    return await fetchYahooQuote(sym);
  } catch (err) {
    if (err.name === "AbortError" && shutdownSignal.signal.aborted) throw err;
    yahooErr = err;
  }

  try {
    return await fetchStooqQuote(sym);
  } catch (stooqErr) {
    if (stooqErr.name === "AbortError" && shutdownSignal.signal.aborted) throw stooqErr;
    throw new Error(`Fallback quotes failed for ${sym} (Yahoo: ${yahooErr.message}; Stooq: ${stooqErr.message})`);
  }
}

async function fetchStockHistory(symbol, range = "1D") {
  const sym = normalizeSymbol(symbol);
  const upperRange = String(range || "1D").trim().toUpperCase();
  const cfg = STOCK_HISTORY_RANGES[upperRange] || STOCK_HISTORY_RANGES["1D"];
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=${cfg.interval}&range=${cfg.range}`;

  const res = await fetchWithTimeout(
    url,
    { headers: FALLBACK_HEADERS, signal: shutdownSignal.signal },
    FALLBACK_TIMEOUT_MS
  );
  if (shutdownSignal.signal.aborted) return [];
  if (!res.ok) return [];

  const data = await res.json();
  if (shutdownSignal.signal.aborted) return [];

  const result = data?.chart?.result?.[0];
  const timestamps = result?.timestamp;
  const closes = result?.indicators?.quote?.[0]?.close;
  if (!Array.isArray(timestamps) || !Array.isArray(closes)) return [];

  let parsed = [];
  const len = Math.min(timestamps.length, closes.length);
  for (let i = 0; i < len; i++) {
    const ts = Number(timestamps[i]);
    const close = Number(closes[i]);
    if (!Number.isFinite(ts) || !isPositivePrice(close)) continue;
    parsed.push({ ts, price: close });
  }
  if (!parsed.length) return [];

  if (cfg.filterLastHour) {
    const cutoff = parsed[parsed.length - 1].ts - 3600;
    const lastHour = parsed.filter(p => p.ts >= cutoff);
    parsed = lastHour.length >= 2 ? lastHour : parsed.slice(-12);
  }

  const meta = result?.meta;
  const base = upperRange === "1D" && isPositivePrice(meta?.previousClose)
    ? Number(meta.previousClose)
    : parsed[0].price;

  return parsed.map(point => {
    const pct = isPositivePrice(base) ? ((point.price - base) / base) * 100 : 0;
    return {
      price: point.price,
      change_24h: Number.isFinite(pct) ? Number(pct.toFixed(2)) : 0,
      recorded_at: new Date(point.ts * 1000).toISOString(),
    };
  });
}

async function upsertStockPrice(quote) {
  if (!quote || !isPositivePrice(quote.price) || shutdownSignal.signal.aborted) {
    throw new Error(`Invalid stock quote for ${quote?.symbol || "unknown"}`);
  }
  const safePrice = Number(quote.price);
  const safeChange = Number.isFinite(Number(quote.change24h)) ? Number(quote.change24h) : 0;
  await execute(
    `INSERT INTO price_cache (symbol, price, change_24h, asset_type, updated_at)
     VALUES (?, ?, ?, 'stock', datetime('now'))
     ON CONFLICT(symbol) DO UPDATE SET price=excluded.price, change_24h=excluded.change_24h, asset_type='stock', updated_at=excluded.updated_at`,
    [quote.symbol, safePrice, safeChange]
  );
}

async function reportProgress(onProgress, processed, updated, lastSymbol) {
  if (!onProgress) return;
  try {
    await onProgress({
      total: STOCK_SYMBOLS.length,
      processed,
      updated,
      skipped: processed - updated,
      lastSymbol,
    });
  } catch (progressError) {
    console.error("Stock refresh progress update failed:", progressError.message);
  }
}

async function runFallbackBatch(symbols, state, onProgress) {
  for (let i = 0; i < symbols.length; i += FALLBACK_BATCH_SIZE) {
    if (shutdownSignal.signal.aborted) throw abortError();
    const batch = symbols.slice(i, i + FALLBACK_BATCH_SIZE);
    const settled = await Promise.allSettled(
      batch.map(symbol => fetchFallbackStockQuote(symbol))
    );
    if (shutdownSignal.signal.aborted) throw abortError();

    for (let j = 0; j < batch.length; j++) {
      const symbol = batch[j];
      const result = settled[j];
      try {
        if (result.status === "rejected") {
          if (result.reason?.name === "AbortError" && shutdownSignal.signal.aborted) {
            throw result.reason;
          }
          throw result.reason;
        }
        await upsertStockPrice(result.value);
        state.updated++;
      } catch (err) {
        if (err.name === "AbortError" && shutdownSignal.signal.aborted) throw err;
        console.error(`Stock fallback quote failed for ${symbol}:`, err.message);
      } finally {
        state.processed++;
        await reportProgress(onProgress, state.processed, state.updated, symbol);
      }
    }
  }
}

let inFlightStockFetch = null;
async function fetchStockPrices(options = {}) {
  if (inFlightStockFetch) return inFlightStockFetch;
  inFlightStockFetch = runStockRefresh(options);
  try {
    return await inFlightStockFetch;
  } finally {
    inFlightStockFetch = null;
  }
}

async function runStockRefresh({ onProgress } = {}) {
  const state = { updated: 0, processed: 0 };
  let rateLimited = false;

  if (!process.env.FINNHUB_API_KEY) {
    console.warn("Stocks: FINNHUB_API_KEY not set; using key-free Yahoo/Stooq fallbacks");
    await runFallbackBatch(STOCK_SYMBOLS, state, onProgress);
    return {
      total: STOCK_SYMBOLS.length,
      processed: state.processed,
      updated: state.updated,
      skipped: STOCK_SYMBOLS.length - state.updated,
      rateLimited: false,
    };
  }

  for (let i = 0; i < STOCK_SYMBOLS.length; i++) {
    const symbol = STOCK_SYMBOLS[i];
    if (shutdownSignal.signal.aborted) throw abortError();
    try {
      let quote;
      try {
        quote = await fetchStockQuote(symbol);
      } catch (finnhubErr) {
        if (finnhubErr.name === "AbortError" && shutdownSignal.signal.aborted) throw finnhubErr;
        if (finnhubErr.code === "FINNHUB_RATE_LIMITED") {
          console.warn(`Stocks: ${finnhubErr.message}; switching remaining symbols to fallback feeds`);
          rateLimited = true;
          await runFallbackBatch(STOCK_SYMBOLS.slice(i), state, onProgress);
          break;
        }
        quote = await fetchFallbackStockQuote(symbol);
      }
      if (shutdownSignal.signal.aborted) throw abortError();
      await upsertStockPrice(quote);
      state.updated++;
    } catch (err) {
      if (err.name === "AbortError" && shutdownSignal.signal.aborted) throw err;
      // One bad symbol must never stop the rest of the refresh.
      console.error(`Stock price fetch failed for ${symbol}:`, err.message);
    } finally {
      if (!rateLimited) {
        state.processed++;
        await reportProgress(onProgress, state.processed, state.updated, symbol);
      }
    }
  }
  return {
    total: STOCK_SYMBOLS.length,
    processed: state.processed,
    updated: state.updated,
    skipped: STOCK_SYMBOLS.length - state.updated,
    rateLimited,
  };
}

module.exports = {
  fetchStockPrices,
  fetchStockQuote,
  fetchFallbackStockQuote,
  fetchStockHistory,
  STOCK_SYMBOLS,
};
