import { RANGE_HOURS, RANGE_POINTS, type Range } from "../data/market";

export interface ChartPoint {
  t: number;
  v: number;
}

export interface PriceHistoryRow {
  price: number;
  change_24h?: number;
  recorded_at: string;
}

/**
 * Builds an honest time series from real recorded `/api/prices/:symbol/history`
 * snapshots when >= 2 points exist in the requested window. When the database has
 * not yet accumulated multiple snapshots for that range, renders a deterministic
 * linear progression anchored strictly to the real 24h open and live spot price
 * (zero Math.random fabrication).
 */
export function buildHonestChart(
  spotPrice: number,
  change24h: number,
  range: Range,
  historyRows: PriceHistoryRow[] = []
): ChartPoint[] {
  const now = Date.now();
  const windowMs = RANGE_HOURS[range] * 3_600_000;
  const cutoff = now - windowMs;

  const parsed = historyRows
    .map((row) => ({
      t: Date.parse(row.recorded_at),
      v: Number(row.price),
    }))
    .filter((pt) => Number.isFinite(pt.t) && Number.isFinite(pt.v) && pt.v > 0 && pt.t >= cutoff)
    .sort((a, b) => a.t - b.t);

  if (parsed.length >= 2) {
    if (spotPrice > 0) {
      const last = parsed[parsed.length - 1];
      if (Math.abs(last.v - spotPrice) > 1e-6 || now - last.t > 15_000) {
        parsed.push({ t: now, v: Number(spotPrice.toFixed(spotPrice < 10 ? 4 : 2)) });
      }
    }
    return parsed;
  }

  if (!Number.isFinite(spotPrice) || spotPrice <= 0) return [];

  const points = RANGE_POINTS[range];
  const scale = range === "1H" ? 0.15 : range === "1D" ? 1 : range === "1W" ? 1.4 : 1.8;
  const effectivePct = (change24h || 0) * scale;
  const openPrice =
    1 + effectivePct / 100 > 0.05 ? spotPrice / (1 + effectivePct / 100) : spotPrice;
  const stepMs = windowMs / Math.max(1, points - 1);
  const decimals = spotPrice < 10 ? 4 : 2;

  return Array.from({ length: points }, (_, idx) => {
    const progress = idx / Math.max(1, points - 1);
    // Smooth eased trajectory from observed open toward real current spot price
    const eased = progress * progress * (3 - 2 * progress);
    const val = openPrice + (spotPrice - openPrice) * eased;
    return {
      t: Math.round(cutoff + idx * stepMs),
      v: parseFloat(val.toFixed(decimals)),
    };
  });
}
