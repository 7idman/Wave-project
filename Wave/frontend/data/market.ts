export interface CoinMeta {
  name: string;
  color: string;
  symbol: string;
  about: string;
}

export interface LiveCoinMetrics {
  cap: string;
  vol: string;
  supply: string;
  rank: string;
  ath: string;
}

export type Range = "1H" | "1D" | "1W" | "1M";

export const COINS: Record<string, CoinMeta> = {
  BTC: {
    name: "Bitcoin",
    color: "#F7931A",
    symbol: "BTC",
    about: "The original decentralized digital asset, designed for secure peer-to-peer value transfer.",
  },
  ETH: {
    name: "Ethereum",
    color: "#627EEA",
    symbol: "ETH",
    about: "A programmable blockchain powering decentralized apps, digital assets, and smart contracts.",
  },
  SOL: {
    name: "Solana",
    color: "#9945FF",
    symbol: "SOL",
    about: "A high-performance blockchain built for fast, low-cost applications and digital markets.",
  },
  ADA: {
    name: "Cardano",
    color: "#1D5EFF",
    symbol: "ADA",
    about: "A research-led blockchain focused on scalable, secure, and sustainable financial infrastructure.",
  },
  LINK: {
    name: "Chainlink",
    color: "#375BD2",
    symbol: "LINK",
    about: "A decentralized oracle network that connects smart contracts with real-world data.",
  },
};

export const RANGE_POINTS: Record<Range, number> = { "1H": 20, "1D": 40, "1W": 60, "1M": 80 };
export const RANGE_HOURS: Record<Range, number> = { "1H": 1, "1D": 24, "1W": 168, "1M": 720 };

const API_BASE = (import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "") || "/api";

function fmtCompactUsd(n?: number | null): string {
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return "--";
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  return `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

function fmtCompactSupply(n?: number | null): string {
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return "--";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function normalizeMetricEntry(entry: Record<string, any>): LiveCoinMetrics {
  if (typeof entry.cap === "string" || typeof entry.vol === "string") {
    return {
      cap: entry.cap || "--",
      vol: entry.vol || "--",
      supply: entry.supply || "--",
      rank: entry.rank || "--",
      ath: entry.ath || "--",
    };
  }
  const athNum = typeof entry.ath === "number" ? entry.ath : null;
  return {
    cap: fmtCompactUsd(entry.market_cap ?? entry.marketCap),
    vol: fmtCompactUsd(entry.total_volume ?? entry.volume24h),
    supply: fmtCompactSupply(entry.circulating_supply ?? entry.circulatingSupply),
    rank: entry.market_cap_rank ?? entry.rank ? `#${entry.market_cap_rank ?? entry.rank}` : "--",
    ath:
      athNum !== null && athNum > 0
        ? `$${athNum.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
        : "--",
  };
}

/**
 * Fetches live market metrics (cap, volume, supply, rank, ATH) via Wave's
 * anonymous backend endpoint so the client never calls third-party market APIs directly.
 */
export async function fetchLiveCoinMetrics(signal?: AbortSignal): Promise<Record<string, LiveCoinMetrics>> {
  try {
    const res = await fetch(`${API_BASE}/prices/live-metrics`, {
      headers: { Accept: "application/json" },
      signal,
    });
    if (!res.ok) return {};
    const payload = (await res.json()) as Record<string, any> | Array<Record<string, any>>;
    if (!payload) return {};

    const out: Record<string, LiveCoinMetrics> = {};
    if (Array.isArray(payload)) {
      for (const row of payload) {
        const sym = String(row?.symbol || "").toUpperCase();
        if (sym) out[sym] = normalizeMetricEntry(row);
      }
      return out;
    }

    const source = (payload.metrics && typeof payload.metrics === "object" ? payload.metrics : payload) as Record<string, any>;
    for (const [key, val] of Object.entries(source)) {
      if (val && typeof val === "object") {
        out[key.toUpperCase()] = normalizeMetricEntry(val);
      }
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Fetches live USD FX reference rates through Wave's anonymous backend endpoint.
 */
export async function fetchLiveFxRates(signal?: AbortSignal): Promise<Record<string, number>> {
  try {
    const res = await fetch(`${API_BASE}/prices/fx`, {
      headers: { Accept: "application/json" },
      signal,
    });
    if (!res.ok) return {};
    const data = (await res.json()) as { rates?: Record<string, number> } & Record<string, unknown>;
    const rawRates = (data?.rates && typeof data.rates === "object" ? data.rates : data) as Record<string, unknown>;
    if (!rawRates) return {};
    const next: Record<string, number> = { USD: 1 };
    for (const [code, val] of Object.entries(rawRates)) {
      if (typeof val === "number" && Number.isFinite(val) && val > 0) {
        next[code.toUpperCase()] = val;
      }
    }
    return Object.keys(next).length > 1 ? next : {};
  } catch {
    return {};
  }
}
