/**
 * Live Dual-Asset Market Chart.
 * Fetches real historical price series from Wave's backend (/api/prices/:symbol/history)
 * and appends live spot ticks as they arrive, normalizing both instruments to % change
 * from window open so crypto and U.S. stocks compare honestly on one clean chart.
 */
import { useEffect, useId, useMemo, useState } from "react";
import { api } from "../api/client";

interface WaveSeries {
  symbol: string;
  label: string;
  price?: number;
  change24h: number;
  priceLabel: string;
}

interface HistoryPoint {
  price: number;
  change_24h?: number;
  recorded_at?: string;
}

interface HydrographicPlotProps {
  primary?: WaveSeries;
  secondary?: WaveSeries;
  onSelectSymbol?: (symbol: string) => void;
}

const WIDTH = 820;
const HEIGHT = 236;
const PAD = { top: 20, right: 24, bottom: 28, left: 48 };
const PLOT_W = WIDTH - PAD.left - PAD.right;
const PLOT_H = HEIGHT - PAD.top - PAD.bottom;

function normalizeSeries(points: HistoryPoint[], livePrice?: number): number[] {
  const valid = points.map((p) => Number(p.price)).filter((n) => Number.isFinite(n) && n > 0);
  if (typeof livePrice === "number" && Number.isFinite(livePrice) && livePrice > 0) {
    if (!valid.length || Math.abs(valid[valid.length - 1] - livePrice) / livePrice > 0.0001) {
      valid.push(livePrice);
    }
  }
  if (valid.length < 2) return [];
  const base = valid[0];
  return valid.map((val) => ((val - base) / base) * 100);
}

function buildPolyline(vals: number[], minY: number, maxY: number): { path: string; area: string; coords: Array<{ x: number; y: number; pct: number }> } {
  if (vals.length < 2) return { path: "", area: "", coords: [] };
  const span = Math.max(0.25, maxY - minY);
  const coords = vals.map((pct, i) => {
    const x = PAD.left + (i / (vals.length - 1)) * PLOT_W;
    const norm = (pct - minY) / span;
    const y = PAD.top + PLOT_H - norm * PLOT_H;
    return { x, y, pct };
  });
  const path = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const bottom = PAD.top + PLOT_H;
  const area = `${path} L${coords[coords.length - 1].x.toFixed(1)},${bottom} L${coords[0].x.toFixed(1)},${bottom} Z`;
  return { path, area, coords };
}

const historyCache = new Map<string, { ts: number; points: HistoryPoint[] }>();
const HISTORY_CACHE_TTL_MS = 60_000;

async function fetchCachedHistory(symbol: string, range: string): Promise<HistoryPoint[]> {
  const key = `${symbol.toUpperCase()}:${range}`;
  const hit = historyCache.get(key);
  if (hit && Date.now() - hit.ts < HISTORY_CACHE_TTL_MS) return hit.points;
  const res = await api.get(`/prices/${encodeURIComponent(symbol)}/history?range=${range}`);
  const points = Array.isArray(res?.points) ? res.points : [];
  historyCache.set(key, { ts: Date.now(), points });
  return points;
}

export function HydrographicPlot({
  primary = { symbol: "BTC", label: "BTC", change24h: 0, priceLabel: "--" },
  secondary = { symbol: "NVDA", label: "NVDA", change24h: 0, priceLabel: "--" },
  onSelectSymbol,
}: HydrographicPlotProps) {
  const [range, setRange] = useState<"1D" | "1W" | "1M">("1D");
  const [primaryPts, setPrimaryPts] = useState<HistoryPoint[]>([]);
  const [secondaryPts, setSecondaryPts] = useState<HistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const gradId = useId().replace(/:/g, "");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      Promise.allSettled([
        fetchCachedHistory(primary.symbol, range),
        fetchCachedHistory(secondary.symbol, range),
      ])
        .then(([resA, resB]) => {
          if (cancelled) return;
          setPrimaryPts(resA.status === "fulfilled" ? resA.value : []);
          setSecondaryPts(resB.status === "fulfilled" ? resB.value : []);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [primary.symbol, secondary.symbol, range]);

  const pNorm = useMemo(() => normalizeSeries(primaryPts, primary.price), [primaryPts, primary.price]);
  const sNorm = useMemo(() => normalizeSeries(secondaryPts, secondary.price), [secondaryPts, secondary.price]);

  const hasChartData = pNorm.length >= 2 || sNorm.length >= 2;

  const { minY, maxY, primaryShape, secondaryShape, maxLen } = useMemo(() => {
    const all = [...pNorm, ...sNorm];
    if (!all.length) {
      return {
        minY: -2,
        maxY: 2,
        primaryShape: { path: "", area: "", coords: [] as Array<{ x: number; y: number; pct: number }> },
        secondaryShape: { path: "", area: "", coords: [] as Array<{ x: number; y: number; pct: number }> },
        maxLen: 0,
      };
    }
    const lo = Math.min(...all, 0);
    const hi = Math.max(...all, 0);
    const pad = Math.max(0.4, (hi - lo) * 0.14);
    const min = lo - pad;
    const max = hi + pad;
    return {
      minY: min,
      maxY: max,
      primaryShape: buildPolyline(pNorm, min, max),
      secondaryShape: buildPolyline(sNorm, min, max),
      maxLen: Math.max(pNorm.length, sNorm.length),
    };
  }, [pNorm, sNorm]);

  const fmtPct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;

  const activeIndex = hoverIdx !== null && maxLen > 1 ? Math.max(0, Math.min(maxLen - 1, hoverIdx)) : maxLen - 1;
  const activeP = primaryShape.coords.length
    ? primaryShape.coords[Math.min(primaryShape.coords.length - 1, Math.round((activeIndex / Math.max(1, maxLen - 1)) * (primaryShape.coords.length - 1)))]
    : null;
  const activeS = secondaryShape.coords.length
    ? secondaryShape.coords[Math.min(secondaryShape.coords.length - 1, Math.round((activeIndex / Math.max(1, maxLen - 1)) * (secondaryShape.coords.length - 1)))]
    : null;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({
    y: PAD.top + f * PLOT_H,
    label: fmtPct(maxY - f * (maxY - minY)),
  }));

  const zeroY = PAD.top + ((maxY - 0) / Math.max(0.25, maxY - minY)) * PLOT_H;

  return (
    <figure className="wave-hydro-plot" aria-labelledby="wave-plot-caption">
      <div className="wave-plot-controls" role="group" aria-label="Chart timeframe">
        {(["1D", "1W", "1M"] as const).map((r) => (
          <button
            key={r}
            type="button"
            className={`wave-range-btn ${range === r ? "is-active" : ""}`}
            aria-pressed={range === r}
            onClick={() => {
              setHoverIdx(null);
              setRange(r);
            }}
          >
            {r}
          </button>
        ))}
      </div>

      <div className="wave-hydro-canvas-wrap">
        {hasChartData ? (
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            className="wave-hydro-svg"
            role="img"
            aria-label={`Live performance comparison for ${primary.symbol} and ${secondary.symbol} over ${range}`}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((e.clientX - rect.left) / rect.width) * WIDTH;
              const frac = Math.max(0, Math.min(1, (relX - PAD.left) / PLOT_W));
              setHoverIdx(Math.round(frac * Math.max(0, maxLen - 1)));
            }}
            onPointerLeave={() => setHoverIdx(null)}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") {
                e.preventDefault();
                setHoverIdx((i) => Math.min(maxLen - 1, (i ?? maxLen - 1) + 2));
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                setHoverIdx((i) => Math.max(0, (i ?? maxLen - 1) - 2));
              }
            }}
          >
            <defs>
              <linearGradient id={`wave-area-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-primary)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--chart-primary)" stopOpacity="0" />
              </linearGradient>
            </defs>

            {yTicks.map((t, i) => (
              <g key={i}>
                <line x1={PAD.left} y1={t.y} x2={PAD.left + PLOT_W} y2={t.y} className="hydro-axis-line" />
                <text x={PAD.left - 8} y={t.y + 4} textAnchor="end" className="hydro-tick-text">
                  {t.label}
                </text>
              </g>
            ))}

            {zeroY >= PAD.top && zeroY <= PAD.top + PLOT_H && (
              <line x1={PAD.left} y1={zeroY} x2={PAD.left + PLOT_W} y2={zeroY} className="hydro-axis-zero" />
            )}

            {primaryShape.area && (
              <path d={primaryShape.area} fill={`url(#wave-area-${gradId})`} />
            )}
            {secondaryShape.path && (
              <path d={secondaryShape.path} fill="none" className="hydro-curve-secondary" />
            )}
            {primaryShape.path && (
              <path d={primaryShape.path} fill="none" className="hydro-curve-primary" />
            )}

            {activeP && (
              <>
                <line x1={activeP.x} y1={PAD.top} x2={activeP.x} y2={PAD.top + PLOT_H} className="hydro-vernier-line" />
                <circle cx={activeP.x} cy={activeP.y} r="4.5" className="hydro-pip-primary" />
              </>
            )}
            {activeS && (
              <circle cx={activeS.x} cy={activeS.y} r="4.5" className="hydro-pip-secondary" />
            )}
          </svg>
        ) : (
          <div className="wave-hydro-empty">
            {loading ? (
              <span>Loading live market chart…</span>
            ) : (
              <span>Live history is syncing for {primary.symbol} and {secondary.symbol}. Current quotes appear alongside.</span>
            )}
          </div>
        )}
      </div>

      <figcaption id="wave-plot-caption" className="hydro-caption-bar">
        <span className="hydro-caption-metrics">
          <button type="button" className="hydro-inline-btn" onClick={() => onSelectSymbol?.(primary.symbol)}>
            <span className="hydro-dot-teal" aria-hidden="true" />
            <strong>{primary.symbol}</strong> {primary.priceLabel}{" "}
            <span className={((activeP ? activeP.pct : primary.change24h) >= 0) ? "positive" : "negative"}>
              ({fmtPct(activeP ? activeP.pct : primary.change24h)})
            </span>
          </button>
          <button type="button" className="hydro-inline-btn" onClick={() => onSelectSymbol?.(secondary.symbol)}>
            <span className="hydro-dot-verm" aria-hidden="true" />
            <strong>{secondary.symbol}</strong> {secondary.priceLabel}{" "}
            <span className={((activeS ? activeS.pct : secondary.change24h) >= 0) ? "positive" : "negative"}>
              ({fmtPct(activeS ? activeS.pct : secondary.change24h)})
            </span>
          </button>
        </span>
        <span className="hydro-cal-meta">{range} live change · hover to inspect</span>
      </figcaption>
    </figure>
  );
}
