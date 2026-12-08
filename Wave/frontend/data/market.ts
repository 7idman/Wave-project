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

export const COINGECKO_IDS: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  ADA: "cardano",
  LINK: "chainlink",
};

export const RANGE_POINTS: Record<Range, number> = { "1H": 20, "1D": 40, "1W": 60, "1M": 80 };
export const RANGE_HOURS: Record<Range, number> = { "1H": 1, "1D": 24, "1W": 168, "1M": 720 };

function fmtCompactUsd(n?: number | null): string {
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  return `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

function fmtCompactSupply(n?: number | null): string {
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

/**
 * Fetches live CoinGecko market metrics (cap, volume, supply, rank, ATH).
 * Returns only live values — never fabricated historical figures.
 */
export async function fetchLiveCoinMetrics(signal?: AbortSignal): Promise<Record<string, LiveCoinMetrics>> {
  try {
    const ids = Object.values(COINGECKO_IDS).join(",");
    const url = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}&sparkline=false`;
    const res = await fetch(url, { headers: { Accept: "application/json" }, signal });
    if (!res.ok) return {};
    const rows = (await res.json()) as Array<{
      id: string;
      market_cap?: number;
      total_volume?: number;
      circulating_supply?: number;
      market_cap_rank?: number;
      ath?: number;
    }>;
    const idToSym = Object.fromEntries(Object.entries(COINGECKO_IDS).map(([sym, id]) => [id, sym]));
    const out: Record<string, LiveCoinMetrics> = {};
    for (const row of rows) {
      const sym = idToSym[row.id];
      if (!sym) continue;
      out[sym] = {
        cap: fmtCompactUsd(row.market_cap),
        vol: fmtCompactUsd(row.total_volume),
        supply: fmtCompactSupply(row.circulating_supply),
        rank: row.market_cap_rank ? `#${row.market_cap_rank}` : "—",
        ath:
          typeof row.ath === "number" && row.ath > 0
            ? `$${row.ath.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
            : "—",
      };
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Fetches live USD FX reference rates without hardcoded static multipliers.
 */
export async function fetchLiveFxRates(signal?: AbortSignal): Promise<Record<string, number>> {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      headers: { Accept: "application/json" },
      signal,
    });
    if (!res.ok) return {};
    const data = (await res.json()) as { rates?: Record<string, number> };
    const r = data?.rates;
    if (!r) return {};
    const next: Record<string, number> = { USD: 1 };
    if (typeof r.EUR === "number" && r.EUR > 0) next.EUR = r.EUR;
    if (typeof r.GBP === "number" && r.GBP > 0) next.GBP = r.GBP;
    if (typeof r.NGN === "number" && r.NGN > 0) next.NGN = r.NGN;
    return next;
  } catch {
    return {};
  }
}
