export type BalanceScale = "sm" | "md" | "lg";

export type AdaptiveMetricOptions = {
  full: (value: number) => string;
  compact: (value: number) => string;
  mobile: boolean;
  compactStats: boolean;
};

/**
 * Picks full precision or compact notation depending on balance magnitude and viewport constraints.
 * Small balances stay exact inside narrow 2-column mobile grid cells; large balances switch to
 * compact notation before digits wrap or overflow.
 */
export function formatAdaptiveCurrency(
  amountUsd: number,
  { full, compact, mobile, compactStats }: AdaptiveMetricOptions
): string {
  const abs = Math.abs(Number(amountUsd) || 0);
  if (mobile) {
    return abs >= 10_000 ? compact(amountUsd) : full(amountUsd);
  }
  if (compactStats) {
    return abs >= 100_000 ? compact(amountUsd) : full(amountUsd);
  }
  return full(amountUsd);
}

/**
 * Classifies rendered metric text length so CSS can tune font scale smoothly inside compact grids.
 */
export function getMetricScale(displayText: string): BalanceScale {
  const len = displayText.trim().length;
  if (len >= 11) return "sm";
  if (len >= 8) return "md";
  return "lg";
}
