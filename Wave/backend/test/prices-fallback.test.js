const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const express = require("express");

const testDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "wave-prices-fallback-"));
const testDatabasePath = path.join(testDirectory, "prices.db").replaceAll("\\", "/");
process.env.LIBSQL_URL = `file:${testDatabasePath}`;
process.env.OWNER_EMAIL = "";
process.env.NODE_ENV = "test";
delete process.env.FINNHUB_API_KEY;

const db = require("../db");
const pricesRouter = require("../routes/prices");
const { fetchLivePrices } = pricesRouter;
const { fetchStockPrices, fetchFallbackStockQuote, STOCK_SYMBOLS } = require("../services/stocks");
const { takeSnapshot } = require("../services/priceSnapshot");
const { verifyTurnstileToken } = require("../services/turnstile");

let server;
let baseUrl;

before(async () => {
  await db.initSchema();
  const app = express();
  app.use("/api/prices", pricesRouter);
  await new Promise(resolve => {
    server = app.listen(0, "127.0.0.1", () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    const closePromise = new Promise(resolve => server.close(resolve));
    server.closeAllConnections?.();
    await closePromise;
  }
  await db.closeDatabase();
  await fs.promises.rm(testDirectory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

async function resetPriceTables() {
  await db.execute("DELETE FROM price_history");
  await db.execute("DELETE FROM price_cache");
}

test("crypto fallback updates prices from Binance, Coinbase (preserving change_24h), and Kraken when CoinGecko returns 429", async () => {
  await resetPriceTables();
  await db.execute(
    `INSERT INTO price_cache (symbol, price, change_24h, asset_type)
     VALUES ('BTC', 60000, 1.25, 'crypto'),
            ('ETH', 3000, -0.5, 'crypto'),
            ('SOL', 120, 4.75, 'crypto'),
            ('ADA', 0.45, 2.1, 'crypto'),
            ('LINK', 14.0, 0.8, 'crypto')`
  );

  const originalFetch = global.fetch;
  const originalKey = process.env.COINGECKO_API_KEY;
  process.env.COINGECKO_API_KEY = "cg-test-key";
  let sawCoinGeckoKeyHeader = false;

  global.fetch = async (url, options = {}) => {
    const strUrl = String(url);
    if (strUrl.includes("api.coingecko.com/api/v3/simple/price")) {
      sawCoinGeckoKeyHeader = options.headers?.["x-cg-demo-api-key"] === "cg-test-key";
      return { ok: false, status: 429, json: async () => ({}) };
    }
    if (strUrl.includes("api.binance.com/api/v3/ticker/24hr")) {
      // Return valid prices for BTC & ETH, zero/invalid for others so they cascade
      return {
        ok: true,
        status: 200,
        json: async () => [
          { symbol: "BTCUSDT", lastPrice: "68500.50", priceChangePercent: "3.20" },
          { symbol: "ETHUSDT", lastPrice: "3450.25", priceChangePercent: "-1.10" },
          { symbol: "SOLUSDT", lastPrice: "0", priceChangePercent: "0" },
          { symbol: "ADAUSDT", lastPrice: "NaN", priceChangePercent: "0" },
        ],
      };
    }
    if (strUrl.includes("api.coinbase.com/v2/prices/SOL-USD/spot")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: { base: "SOL", currency: "USD", amount: "155.75" } }),
      };
    }
    if (strUrl.includes("api.coinbase.com/v2/prices/")) {
      return { ok: false, status: 503, json: async () => ({}) };
    }
    if (strUrl.includes("api.kraken.com/0/public/Ticker")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          error: [],
          result: {
            ADAUSD: { c: ["0.55", "100"], o: "0.50" },
            LINKUSD: { c: ["18.25", "10"], o: "0" },
          },
        }),
      };
    }
    return originalFetch(url, options);
  };

  try {
    await fetchLivePrices();
    assert.equal(sawCoinGeckoKeyHeader, true);

    const rows = await db.queryAll("SELECT symbol, price, change_24h FROM price_cache ORDER BY symbol");
    const bySym = Object.fromEntries(rows.map(r => [r.symbol, r]));

    assert.equal(bySym.BTC.price, 68500.5);
    assert.equal(bySym.BTC.change_24h, 3.2);
    assert.equal(bySym.ETH.price, 3450.25);
    assert.equal(bySym.ETH.change_24h, -1.1);
    // Coinbase spot preserves existing change_24h (4.75)
    assert.equal(bySym.SOL.price, 155.75);
    assert.equal(bySym.SOL.change_24h, 4.75);
    // Kraken computes change from open (0.50 -> 0.55 = +10%, tolerating float drift)
    assert.equal(bySym.ADA.price, 0.55);
    assert.ok(Math.abs(bySym.ADA.change_24h - 10) < 1e-9, `expected ~10, got ${bySym.ADA.change_24h}`);
    // Kraken with open=0 preserves existing change_24h (0.8)
    assert.equal(bySym.LINK.price, 18.25);
    assert.equal(bySym.LINK.change_24h, 0.8);
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.COINGECKO_API_KEY;
    else process.env.COINGECKO_API_KEY = originalKey;
  }
});

test("zero and invalid crypto or stock prices are never written to price_cache or price_history", async () => {
  await resetPriceTables();
  await db.execute(
    `INSERT INTO price_cache (symbol, price, change_24h, asset_type)
     VALUES ('BTC', 61000, 1.0, 'crypto'),
            ('AAPL', 0, 0, 'stock')`
  );

  const originalFetch = global.fetch;
  const originalError = console.error;
  const originalWarn = console.warn;
  console.error = () => {};
  console.warn = () => {};

  global.fetch = async url => {
    const strUrl = String(url);
    if (strUrl.includes("api.coingecko.com")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ bitcoin: { usd: 0, usd_24h_change: 0 } }),
      };
    }
    if (strUrl.includes("api.binance.com")) {
      return {
        ok: true,
        status: 200,
        json: async () => [{ symbol: "BTCUSDT", lastPrice: "-5", priceChangePercent: "0" }],
      };
    }
    if (strUrl.includes("api.coinbase.com")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: { amount: "not-a-number" } }),
      };
    }
    if (strUrl.includes("api.kraken.com")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ error: [], result: { XXBTZUSD: { c: ["0", "1"], o: "100" } } }),
      };
    }
    if (strUrl.includes("query1.finance.yahoo.com")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ chart: { result: [{ meta: { regularMarketPrice: 0, chartPreviousClose: 100 } }] } }),
      };
    }
    if (strUrl.includes("stooq.com")) {
      return {
        ok: true,
        status: 200,
        text: async () => "Symbol,Date,Time,Open,High,Low,Close,Volume\nAAPL.US,N/D,N/D,N/D,N/D,N/D,N/D,N/D",
      };
    }
    return originalFetch(url);
  };

  try {
    await assert.rejects(() => fetchLivePrices(), /No valid crypto prices returned/);
    const btc = await db.queryOne("SELECT price FROM price_cache WHERE symbol = 'BTC'");
    assert.equal(btc.price, 61000);

    await assert.rejects(() => fetchFallbackStockQuote("AAPL"), /Fallback quotes failed/);

    const snapped = await takeSnapshot();
    assert.equal(snapped, 1);
    const historyRows = await db.queryAll("SELECT symbol, price FROM price_history");
    assert.deepEqual(historyRows, [{ symbol: "BTC", price: 61000 }]);
  } finally {
    global.fetch = originalFetch;
    console.error = originalError;
    console.warn = originalWarn;
  }
});

test("stock fallback updates prices from Yahoo Finance and Stooq when FINNHUB_API_KEY is absent", async () => {
  await resetPriceTables();
  const originalFetch = global.fetch;
  const originalWarn = console.warn;
  const originalError = console.error;
  const originalFinnhub = process.env.FINNHUB_API_KEY;
  delete process.env.FINNHUB_API_KEY;
  console.warn = () => {};
  console.error = () => {};

  const calledUrls = [];
  global.fetch = async (url, options = {}) => {
    const strUrl = String(url);
    calledUrls.push(strUrl);
    if (strUrl.includes("finnhub.io")) {
      throw new Error("Should not call Finnhub when FINNHUB_API_KEY is unset");
    }
    if (strUrl.includes("query1.finance.yahoo.com/v8/finance/chart/MSFT")) {
      return { ok: false, status: 500, json: async () => ({}) };
    }
    if (strUrl.includes("query1.finance.yahoo.com/v8/finance/chart/")) {
      assert.equal(options.headers?.["User-Agent"], "Mozilla/5.0");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          chart: {
            result: [
              {
                meta: {
                  regularMarketPrice: 220,
                  chartPreviousClose: 200,
                },
              },
            ],
          },
        }),
      };
    }
    if (strUrl.includes("stooq.com/q/l/?s=msft.us")) {
      return {
        ok: true,
        status: 200,
        text: async () =>
          "Symbol,Date,Time,Open,High,Low,Close,Volume\nMSFT.US,2026-12-29,22:00:00,400,425,395,420,123456",
      };
    }
    return originalFetch(url, options);
  };

  try {
    const result = await fetchStockPrices();
    assert.equal(result.total, STOCK_SYMBOLS.length);
    assert.equal(result.updated, STOCK_SYMBOLS.length);
    assert.equal(result.skipped, 0);
    assert.equal(calledUrls.some(u => u.includes("finnhub.io")), false);

    const aapl = await db.queryOne("SELECT price, change_24h, asset_type FROM price_cache WHERE symbol = 'AAPL'");
    assert.equal(aapl.price, 220);
    assert.equal(aapl.change_24h, 10);
    assert.equal(aapl.asset_type, "stock");

    const msft = await db.queryOne("SELECT price, change_24h, asset_type FROM price_cache WHERE symbol = 'MSFT'");
    assert.equal(msft.price, 420);
    assert.equal(msft.change_24h, 5);
    assert.equal(msft.asset_type, "stock");
  } finally {
    global.fetch = originalFetch;
    console.warn = originalWarn;
    console.error = originalError;
    if (originalFinnhub !== undefined) process.env.FINNHUB_API_KEY = originalFinnhub;
  }
});

test("turnstile enforces TURNSTILE_EXPECTED_HOSTNAMES and optional expectedAction", async () => {
  const originalFetch = global.fetch;
  const originalSecret = process.env.TURNSTILE_SECRET_KEY;
  const originalHostnames = process.env.TURNSTILE_EXPECTED_HOSTNAMES;
  process.env.TURNSTILE_SECRET_KEY = "turnstile-test-secret";
  process.env.TURNSTILE_EXPECTED_HOSTNAMES = "Wave.Example, app.wave.example";

  let mockResponse = { success: true, hostname: "evil.example" };
  global.fetch = async url => {
    if (String(url).includes("challenges.cloudflare.com/turnstile")) {
      return { ok: true, status: 200, json: async () => mockResponse };
    }
    return originalFetch(url);
  };

  try {
    const mismatch = await verifyTurnstileToken("tok", "127.0.0.1");
    assert.deepEqual(mismatch, { success: false, reason: "hostname_mismatch" });

    mockResponse = { success: true };
    const missingHost = await verifyTurnstileToken("tok", "127.0.0.1");
    assert.deepEqual(missingHost, { success: false, reason: "hostname_mismatch" });

    mockResponse = { success: true, hostname: "wave.example", action: "signup" };
    const actionMismatch = await verifyTurnstileToken("tok", "127.0.0.1", { expectedAction: "login" });
    assert.deepEqual(actionMismatch, { success: false, reason: "action_mismatch" });

    mockResponse = { success: true, hostname: "APP.WAVE.EXAMPLE", action: "login" };
    const ok = await verifyTurnstileToken("tok", "127.0.0.1", { expectedAction: "login" });
    assert.deepEqual(ok, { success: true });

    // Without data.action present, expectedAction still passes
    mockResponse = { success: true, hostname: "wave.example" };
    const okNoAction = await verifyTurnstileToken("tok", "127.0.0.1", { expectedAction: "login" });
    assert.deepEqual(okNoAction, { success: true });
  } finally {
    global.fetch = originalFetch;
    if (originalSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY;
    else process.env.TURNSTILE_SECRET_KEY = originalSecret;
    if (originalHostnames === undefined) delete process.env.TURNSTILE_EXPECTED_HOSTNAMES;
    else process.env.TURNSTILE_EXPECTED_HOSTNAMES = originalHostnames;
  }
});

test("history route serves real Binance/CoinGecko/Yahoo candles when price_history is empty or zero-filled, and returns [] on total failure", async () => {
  await resetPriceTables();
  // Seed 10 zero-price junk rows for BTC to prove they are ignored
  for (let i = 0; i < 10; i++) {
    await db.execute(
      "INSERT INTO price_history (symbol, price, change_24h, recorded_at) VALUES ('BTC', 0, 0, datetime('now', ?))",
      [`-${i} minutes`]
    );
  }

  const originalFetch = global.fetch;
  global.fetch = async (url, options = {}) => {
    const strUrl = String(url);
    if (strUrl.startsWith(baseUrl)) {
      return originalFetch(url, options);
    }
    if (strUrl.includes("api.binance.com/api/v3/klines?symbol=BTCUSDT")) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          [1735459200000, "65000", "65500", "64800", "65000", "10"],
          [1735460100000, "65000", "66000", "64900", "65650", "12"],
          [1735461000000, "65650", "66200", "65500", "66300", "15"],
        ],
      };
    }
    if (strUrl.includes("api.binance.com/api/v3/klines?symbol=ETHUSDT")) {
      return { ok: false, status: 500, json: async () => ({}) };
    }
    if (strUrl.includes("api.coingecko.com/api/v3/coins/ethereum/market_chart")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          prices: [
            [1735459200000, 3200],
            [1735460100000, 3264],
          ],
        }),
      };
    }
    if (strUrl.includes("query1.finance.yahoo.com/v8/finance/chart/AAPL")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          chart: {
            result: [
              {
                meta: { previousClose: 200 },
                timestamp: [1735459200, 1735459500, 1735459800],
                indicators: { quote: [{ close: [200, null, 210] }] },
              },
            ],
          },
        }),
      };
    }
    if (strUrl.includes("api.binance.com/api/v3/klines?symbol=SOLUSDT")) {
      return { ok: false, status: 503, json: async () => ({}) };
    }
    if (strUrl.includes("api.coingecko.com/api/v3/coins/solana/market_chart")) {
      return { ok: false, status: 429, json: async () => ({}) };
    }
    return originalFetch(url, options);
  };

  try {
    // 1. BTC uses Binance klines despite 10 zero-price rows in DB
    const btcRes = await fetch(`${baseUrl}/api/prices/BTC/history?range=1D`);
    assert.equal(btcRes.status, 200);
    const btcBody = await btcRes.json();
    assert.equal(btcBody.symbol, "BTC");
    assert.equal(btcBody.points.length, 3);
    assert.deepEqual(Object.keys(btcBody.points[0]).sort(), ["change_24h", "price", "recorded_at"]);
    assert.equal(btcBody.points[0].price, 65000);
    assert.equal(btcBody.points[0].change_24h, 0);
    assert.equal(btcBody.points[2].price, 66300);
    assert.equal(btcBody.points[2].change_24h, 2);
    assert.equal(btcBody.points[0].recorded_at, new Date(1735459200000).toISOString());

    // 2. ETH falls back to CoinGecko market_chart when Binance fails
    const ethRes = await fetch(`${baseUrl}/api/prices/ETH/history?range=1W`);
    const ethBody = await ethRes.json();
    assert.equal(ethBody.symbol, "ETH");
    assert.equal(ethBody.points.length, 2);
    assert.equal(ethBody.points[1].price, 3264);
    assert.equal(ethBody.points[1].change_24h, 2);

    // 3. AAPL uses Yahoo Finance v8 chart and skips null closes
    const aaplRes = await fetch(`${baseUrl}/api/prices/AAPL/history?range=1D`);
    const aaplBody = await aaplRes.json();
    assert.equal(aaplBody.symbol, "AAPL");
    assert.equal(aaplBody.points.length, 2);
    assert.equal(aaplBody.points[0].price, 200);
    assert.equal(aaplBody.points[1].price, 210);
    assert.equal(aaplBody.points[1].change_24h, 5);

    // 4. Total upstream failure returns empty [] (no fabricated points)
    const solRes = await fetch(`${baseUrl}/api/prices/SOL/history?range=1M`);
    const solBody = await solRes.json();
    assert.deepEqual(solBody, { symbol: "SOL", points: [] });

    // 5. Local DB history (>= 6 positive points) wins over upstream
    for (let i = 0; i < 6; i++) {
      await db.execute(
        "INSERT INTO price_history (symbol, price, change_24h, recorded_at) VALUES ('SOL', ?, ?, datetime('now', ?))",
        [150 + i, i, `-${6 - i} minutes`]
      );
    }
    const solLocalRes = await fetch(`${baseUrl}/api/prices/SOL/history?range=1M`);
    const solLocalBody = await solLocalRes.json();
    assert.equal(solLocalBody.points.length, 6);
    assert.equal(solLocalBody.points[0].price, 150);
  } finally {
    global.fetch = originalFetch;
  }
});
