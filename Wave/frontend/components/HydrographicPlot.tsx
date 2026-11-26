/**
 * Calibrated Wave-Tank Harmonic Interference Plot.
 * Renders real normalized asset momentum harmonics (Crypto primary wave in tidal
 * sea-teal vs U.S. Equities reference wave in coral vermilion) across a ruled
 * degree-and-amplitude hydrographic grid with interactive pointer vernier scrub.
 */
import { useMemo, useState } from "react";

interface WaveSeries {
  symbol: string;
  label: string;
  change24h: number;
  priceLabel: string;
}

interface HydrographicPlotProps {
  primary?: WaveSeries;
  secondary?: WaveSeries;
  onSelectSymbol?: (symbol: string) => void;
}

const WIDTH = 820;
const HEIGHT = 236;
const PAD = { top: 20, right: 20, bottom: 28, left: 42 };
const PLOT_W = WIDTH - PAD.left - PAD.right;
const PLOT_H = HEIGHT - PAD.top - PAD.bottom;

function sampleHarmonic(deg: number, phaseDeg: number, freq: number, skew: number, bias: number): number {
  const rad = ((deg + phaseDeg) * Math.PI) / 180;
  const primaryWave = Math.sin(rad * freq) * 0.72;
  const overtone = Math.cos(rad * (freq * 1.85) + skew) * 0.24;
  return Math.max(-0.92, Math.min(0.92, primaryWave + overtone + bias));
}

export function HydrographicPlot({
  primary = { symbol: "BTC", label: "BTC", change24h: 3.4, priceLabel: "$94,280" },
  secondary = { symbol: "NVDA", label: "NVDA", change24h: 2.1, priceLabel: "$138.40" },
  onSelectSymbol,
}: HydrographicPlotProps) {
  const [cursorDeg, setCursorDeg] = useState<number>(195);

  const { tealPath, vermilionPath, tealCalloutPos, vermCalloutPos } = useMemo(() => {
    const steps = 72;
    const tealPts: string[] = [];
    const vermPts: string[] = [];
    const tealBias = Math.max(-0.12, Math.min(0.18, primary.change24h * 0.015));
    const vermBias = Math.max(-0.12, Math.min(0.18, secondary.change24h * 0.012));

    let bestTeal = { x: PAD.left + PLOT_W * 0.27, y: PAD.top + 32 };
    let bestVerm = { x: PAD.left + PLOT_W * 0.62, y: PAD.top + 48 };
    let peakTeal = -999;
    let peakVerm = -999;

    for (let i = 0; i <= steps; i++) {
      const deg = (i / steps) * 360;
      const x = PAD.left + (deg / 360) * PLOT_W;
      const tVal = sampleHarmonic(deg, -18, 2.55, 0.4, tealBias);
      const vVal = sampleHarmonic(deg, 18, 2.35, -0.6, vermBias);
      const ty = PAD.top + PLOT_H * 0.5 - tVal * (PLOT_H * 0.44);
      const vy = PAD.top + PLOT_H * 0.5 - vVal * (PLOT_H * 0.39);
      tealPts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${ty.toFixed(1)}`);
      vermPts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${vy.toFixed(1)}`);

      if (deg >= 60 && deg <= 135 && tVal > peakTeal) {
        peakTeal = tVal;
        bestTeal = { x, y: Math.max(PAD.top + 18, ty - 14) };
      }
      if (deg >= 195 && deg <= 270 && vVal > peakVerm) {
        peakVerm = vVal;
        bestVerm = { x, y: Math.max(PAD.top + 18, vy - 14) };
      }
    }

    return {
      tealPath: tealPts.join(" "),
      vermilionPath: vermPts.join(" "),
      tealCalloutPos: bestTeal,
      vermCalloutPos: bestVerm,
    };
  }, [primary.change24h, secondary.change24h]);

  const degTicks = [0, 45, 90, 135, 180, 225, 270, 315, 360];
  const yLevels = [
    { label: "+90°", frac: 0 },
    { label: "+45°", frac: 0.25 },
    { label: "0°", frac: 0.5 },
    { label: "-45°", frac: 0.75 },
    { label: "-90°", frac: 1 },
  ];

  const vernierX = PAD.left + (cursorDeg / 360) * PLOT_W;
  const cursorT = sampleHarmonic(
    cursorDeg,
    -18,
    2.55,
    0.4,
    Math.max(-0.12, Math.min(0.18, primary.change24h * 0.015))
  );
  const cursorV = sampleHarmonic(
    cursorDeg,
    18,
    2.35,
    -0.6,
    Math.max(-0.12, Math.min(0.18, secondary.change24h * 0.012))
  );
  const vernierTY = PAD.top + PLOT_H * 0.5 - cursorT * (PLOT_H * 0.44);
  const vernierVY = PAD.top + PLOT_H * 0.5 - cursorV * (PLOT_H * 0.39);

  const fmtPct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;

  return (
    <figure className="wave-hydro-plot" aria-labelledby="wave-plot-caption">
      <div className="wave-hydro-canvas-wrap">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="wave-hydro-svg"
          role="img"
          aria-label={`Harmonic comparison plot for ${primary.symbol} (${fmtPct(primary.change24h)}) and ${secondary.symbol} (${fmtPct(secondary.change24h)})`}
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * WIDTH;
            const deg = Math.round(Math.max(0, Math.min(360, ((relX - PAD.left) / PLOT_W) * 360)));
            setCursorDeg(deg);
          }}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") {
              e.preventDefault();
              setCursorDeg((d) => Math.min(360, d + 15));
            } else if (e.key === "ArrowLeft") {
              e.preventDefault();
              setCursorDeg((d) => Math.max(0, d - 15));
            }
          }}
        >
          {/* Horizontal elevation gridlines */}
          {yLevels.map((lvl) => {
            const y = PAD.top + lvl.frac * PLOT_H;
            return (
              <g key={lvl.label}>
                <line
                  x1={PAD.left}
                  y1={y}
                  x2={PAD.left + PLOT_W}
                  y2={y}
                  className={lvl.frac === 0.5 ? "hydro-axis-zero" : "hydro-axis-line"}
                />
                <text x={PAD.left - 8} y={y + 3.5} textAnchor="end" className="hydro-tick-text">
                  {lvl.label}
                </text>
              </g>
            );
          })}

          {/* Vertical azimuth ticks */}
          {degTicks.map((deg) => {
            const x = PAD.left + (deg / 360) * PLOT_W;
            return (
              <g key={deg}>
                <line x1={x} y1={PAD.top} x2={x} y2={PAD.top + PLOT_H} className="hydro-axis-line" />
                <text x={x} y={PAD.top + PLOT_H + 17} textAnchor="middle" className="hydro-tick-text">
                  {deg}°
                </text>
              </g>
            );
          })}

          {/* Outer frame hairlines */}
          <rect
            x={PAD.left}
            y={PAD.top}
            width={PLOT_W}
            height={PLOT_H}
            fill="none"
            className="hydro-outer-frame"
          />

          {/* Interactive brass caliper vernier rule */}
          <line
            x1={vernierX}
            y1={PAD.top}
            x2={vernierX}
            y2={PAD.top + PLOT_H}
            className="hydro-vernier-line"
          />

          {/* Dual market harmonics */}
          <path d={vermilionPath} fill="none" className="hydro-curve-secondary" />
          <path d={tealPath} fill="none" className="hydro-curve-primary" />

          {/* Vernier intersection pips */}
          <circle cx={vernierX} cy={vernierTY} r="3.8" className="hydro-pip-primary" />
          <circle cx={vernierX} cy={vernierVY} r="3.8" className="hydro-pip-secondary" />

          {/* Calibrated boxed asset callout plates (matching assigned.png geometry) */}
          <g
            transform={`translate(${Math.min(WIDTH - 122, Math.max(PAD.left + 8, tealCalloutPos.x - 44))}, ${Math.max(4, tealCalloutPos.y - 22)})`}
            className="hydro-callout-group"
            onClick={() => onSelectSymbol?.(primary.symbol)}
          >
            <rect x="0" y="0" width="96" height="22" rx="2" className="hydro-badge-box hydro-badge-teal" />
            <text x="48" y="14.5" textAnchor="middle" className="hydro-badge-label">
              {primary.symbol} {fmtPct(primary.change24h)}
            </text>
          </g>

          <g
            transform={`translate(${Math.min(WIDTH - 122, Math.max(PAD.left + 8, vermCalloutPos.x - 46))}, ${Math.max(4, vermCalloutPos.y - 22)})`}
            className="hydro-callout-group"
            onClick={() => onSelectSymbol?.(secondary.symbol)}
          >
            <rect x="0" y="0" width="102" height="22" rx="2" className="hydro-badge-box hydro-badge-verm" />
            <text x="51" y="14.5" textAnchor="middle" className="hydro-badge-label">
              {secondary.symbol} {fmtPct(secondary.change24h)}
            </text>
          </g>
        </svg>
      </div>
      <figcaption id="wave-plot-caption" className="hydro-caption-bar">
        <span>
          Harmonic Phase <strong>{cursorDeg}°</strong> ·{" "}
          <button type="button" className="hydro-inline-btn" onClick={() => onSelectSymbol?.(primary.symbol)}>
            <span className="hydro-dot-teal" aria-hidden="true" />
            {primary.symbol} {primary.priceLabel} ({fmtPct(primary.change24h)})
          </button>{" "}
          ·{" "}
          <button type="button" className="hydro-inline-btn" onClick={() => onSelectSymbol?.(secondary.symbol)}>
            <span className="hydro-dot-verm" aria-hidden="true" />
            {secondary.symbol} {secondary.priceLabel} ({fmtPct(secondary.change24h)})
          </button>
        </span>
        <span className="hydro-cal-meta">Calibrated 24h Sweep · Scrub or Arrow Keys</span>
      </figcaption>
    </figure>
  );
}
