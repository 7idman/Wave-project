import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { BalancePoint } from "../types";
import type { ChartPt } from "../types/platform";
import { CT } from "./PlatformPrimitives";

type WalletHistoryRange = "7D" | "30D" | "ALL";

export function AnimatedStat({ value, format }: { value: number; format: (n: number) => string }) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const startVal = prevRef.current;
    prevRef.current = value;
    if (Math.abs(startVal - value) < 1e-9) {
      setDisplay(value);
      return;
    }

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      setDisplay(value);
      return;
    }

    const duration = 320;
    const t0 = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(startVal + (value - startVal) * eased);
      if (progress < 1) {
        frameRef.current = requestAnimationFrame(tick);
      } else {
        setDisplay(value);
      }
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [value]);

  return <span className="tabular-nums">{format(display)}</span>;
}

export function WalletBalanceHistoryChart({ points, mobile }: { points: BalancePoint[]; mobile: boolean }) {
  const [range, setRange] = useState<WalletHistoryRange>("ALL");
  const [hoveredPoint, setHoveredPoint] = useState<BalancePoint | null>(null);
  const gradId = useId().replace(/:/g, "");

  const visiblePoints = useMemo(() => {
    if (!points?.length) return [];
    if (range === "7D") return points.slice(-7);
    if (range === "30D") return points.slice(-30);
    return points;
  }, [points, range]);

  const activePoint = hoveredPoint || visiblePoints[visiblePoints.length - 1];
  const firstVal = visiblePoints[0]?.balance ?? 0;
  const lastVal = visiblePoints[visiblePoints.length - 1]?.balance ?? 0;
  const delta = lastVal - firstVal;
  const deltaPct = firstVal > 0 ? (delta / firstVal) * 100 : 0;
  const isUp = delta >= 0;

  return (
    <div className="surface-panel" style={{ display: "flex", flexDirection: "column", gap: 14, minInlineSize: 0 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div style={{ minInlineSize: 0 }}>
          <div className="kpi-value">
            ${Number(activePoint?.balance ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 4, fontSize: 12 }}>
            <span className={`mono ${isUp ? "positive" : "negative"}`} style={{ fontWeight: 600 }}>
              {isUp ? "+" : ""}
              ${Math.abs(delta).toLocaleString(undefined, { maximumFractionDigits: 2 })} ({deltaPct >= 0 ? "+" : ""}
              {deltaPct.toFixed(2)}%)
            </span>
            <span className="muted mono">{activePoint?.date || "Latest"}</span>
          </div>
        </div>

        <div className="seg-tabs" role="group" aria-label="Balance history range">
          {(["7D", "30D", "ALL"] as WalletHistoryRange[]).map((option) => (
            <button
              key={option}
              type="button"
              className="seg-tab"
              aria-pressed={range === option}
              onClick={() => {
                setRange(option);
                setHoveredPoint(null);
              }}
            >
              {option === "ALL" ? "All" : option}
            </button>
          ))}
        </div>
      </div>

      <div className="chart-responsive-box" style={{ blockSize: mobile ? 200 : 250 }}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart
            data={visiblePoints}
            margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
            onMouseMove={(state: any) => {
              const p = state?.activePayload?.[0]?.payload as BalancePoint | undefined;
              if (p) setHoveredPoint(p);
            }}
            onMouseLeave={() => setHoveredPoint(null)}
          >
            <defs>
              <linearGradient id={`balGrad-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-primary)" stopOpacity={0.18} />
                <stop offset="100%" stopColor="var(--chart-primary)" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="date"
              tick={{ fill: "var(--chart-axis)", fontSize: 10.5, fontFamily: "var(--font-mono)" }}
              axisLine={{ stroke: "var(--border)" }}
              tickLine={false}
              minTickGap={28}
            />
            <YAxis
              tick={{ fill: "var(--chart-axis)", fontSize: 10.5, fontFamily: "var(--font-mono)" }}
              axisLine={false}
              tickLine={false}
              width={mobile ? 56 : 70}
              tickFormatter={(v) => {
                const n = Number(v);
                if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
                if (Math.abs(n) >= 10_000) return `$${(n / 1_000).toFixed(0)}k`;
                return `$${n.toLocaleString()}`;
              }}
            />
            <Tooltip
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as BalancePoint | undefined;
                if (!active || !point) return null;
                return (
                  <div
                    style={{
                      background: "var(--surface-solid, var(--surface))",
                      border: "1px solid var(--border-strong)",
                      borderRadius: "var(--radius-sm)",
                      boxShadow: "var(--shadow-sm)",
                      padding: "8px 12px",
                      fontSize: 12,
                      color: "var(--ink)",
                    }}
                  >
                    <div className="muted mono" style={{ marginBottom: 2 }}>
                      {point.date}
                    </div>
                    <div className="mono" style={{ fontWeight: 700 }}>
                      ${Number(point.balance ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                  </div>
                );
              }}
            />
            <Area
              type="monotone"
              dataKey="balance"
              stroke="var(--chart-primary)"
              strokeWidth={2}
              fill={`url(#balGrad-${gradId})`}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function TerminalChart({
  data,
  symbol,
  mobile = false,
}: {
  data: ChartPt[];
  symbol: string;
  mobile?: boolean;
}) {
  const chartId = useId().replace(/:/g, "");
  const isPositive = data.length < 2 || data[data.length - 1].v >= data[0].v;
  const strokeColor = isPositive ? "var(--success)" : "var(--error)";

  if (!data?.length) {
    return (
      <div
        className="chart-responsive-box"
        style={{
          blockSize: mobile ? 200 : 270,
          display: "grid",
          placeItems: "center",
          color: "var(--ink-3)",
          fontSize: 13,
        }}
        aria-label={`${symbol} chart loading`}
      >
        Syncing live {symbol} quotes…
      </div>
    );
  }

  return (
    <div
      className="chart-responsive-box"
      style={{ blockSize: mobile ? 210 : 270 }}
      aria-label={`${symbol} historical chart`}
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={`termGrad-${chartId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity={0.16} />
              <stop offset="100%" stopColor={strokeColor} stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="t" hide />
          <YAxis
            domain={["auto", "auto"]}
            width={mobile ? 56 : 70}
            axisLine={false}
            tickLine={false}
            tick={{ fill: "var(--chart-axis)", fontSize: 10.5, fontFamily: "var(--font-mono)" }}
            tickFormatter={(v) => {
              const n = Number(v);
              if (n >= 1000) return `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
              return `$${n.toFixed(n < 1 ? 4 : 2)}`;
            }}
          />
          <Tooltip content={<CT />} />
          <Area
            type="monotone"
            dataKey="v"
            stroke={strokeColor}
            strokeWidth={2}
            fill={`url(#termGrad-${chartId})`}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MarketSparkline({ data, positive }: { data: ChartPt[]; positive: boolean }) {
  const strokeColor = positive ? "var(--success)" : "var(--error)";
  const hasSeries = data && data.length >= 2;
  if (!hasSeries) {
    return (
      <div
        style={{
          inlineSize: 96,
          blockSize: 32,
          display: "flex",
          alignItems: "center",
          color: "var(--ink-3)",
          fontSize: 12,
        }}
        aria-hidden="true"
      >
        --
      </div>
    );
  }
  return (
    <div style={{ inlineSize: 96, blockSize: 32, minInlineSize: 0, flexShrink: 0, overflow: "hidden" }}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} margin={{ top: 4, right: 2, left: 2, bottom: 4 }}>
          <YAxis
            hide
            domain={([dataMin, dataMax]: readonly [number, number]) => {
              const span = dataMax - dataMin;
              const pad = span > 0 ? span * 0.14 : Math.max(Math.abs(dataMax) * 0.002, 0.0001);
              return [dataMin - pad, dataMax + pad] as [number, number];
            }}
          />
          <Area
            type="monotone"
            dataKey="v"
            stroke={strokeColor}
            strokeWidth={1.75}
            fill="none"
            dot={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StrategyEquitySparkline({
  data,
  positive = true,
}: {
  data: Array<{ t: string; v: number }>;
  positive?: boolean;
}) {
  const gradId = useId().replace(/:/g, "");
  const strokeColor = positive ? "var(--success)" : "var(--error)";
  if (!data || data.length < 2) {
    return (
      <div
        className="strategy-sparkline-box"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 11.5,
          color: "var(--ink-3)",
          border: "1px dashed var(--border)",
          borderRadius: "var(--radius-sm)",
        }}
      >
        Chart builds live as trades execute
      </div>
    );
  }
  return (
    <div className="strategy-sparkline-box" aria-label="Strategy live equity curve">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} margin={{ top: 6, right: 4, left: 4, bottom: 4 }}>
          <defs>
            <linearGradient id={`stratGrad-${gradId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity={0.22} />
              <stop offset="100%" stopColor={strokeColor} stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <YAxis
            hide
            domain={([dataMin, dataMax]: readonly [number, number]) => {
              const span = dataMax - dataMin;
              const pad = span > 0 ? span * 0.16 : Math.max(Math.abs(dataMax) * 0.005, 0.25);
              return [dataMin - pad, dataMax + pad] as [number, number];
            }}
          />
          <Area
            type="monotone"
            dataKey="v"
            stroke={strokeColor}
            strokeWidth={2}
            fill={`url(#stratGrad-${gradId})`}
            dot={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
