import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { Portfolio } from "../types";
import { COINS } from "../data/market";
import { AssetIcon } from "../components/PlatformPrimitives";
import { EmptyState } from "../components/PlatformFeedback";
import { ObservatoryIcons } from "../components/ObservatoryIcons";
import { formatAdaptiveCurrency, getMetricScale } from "../utils/metrics";

type PortfolioPageProps = {
  portfolio: Portfolio;
  mobile: boolean;
  tablet: boolean;
  compactStats: boolean;
  currency: (value: number) => string;
  compactCurrency: (value: number) => string;
  onOpenCoin: (symbol: string) => void;
};

const PALETTE_SWATCHES = [
  "var(--accent)",
  "var(--ink-2)",
  "#71717a",
  "#a1a1aa",
  "#52525b",
  "#d4d4d8",
];

export function PortfolioPage({
  portfolio: port,
  mobile: mob,
  compactStats: useCompactStats,
  currency: cur,
  compactCurrency: compactCur,
  onOpenCoin: openCoin,
}: PortfolioPageProps) {
  const activeHoldings = port.holdings.filter((h) => h.amount > 0);
  const investedPct =
    port.totalValue > 0 ? Math.min(100, Math.max(0, (port.totalPortfolioValue / port.totalValue) * 100)) : 0;
  const cashPct = port.totalValue > 0 ? Math.min(100, Math.max(0, (port.cashBalance / port.totalValue) * 100)) : 0;
  const topHolding = activeHoldings.reduce<(typeof activeHoldings)[number] | null>(
    (best, item) => (!best || item.value > best.value ? item : best),
    null
  );
  const topShare =
    topHolding && port.totalPortfolioValue > 0 ? (topHolding.value / port.totalPortfolioValue) * 100 : 0;
  const formatMetric = (amountUsd: number) =>
    formatAdaptiveCurrency(amountUsd, {
      full: cur,
      compact: compactCur,
      mobile: mob,
      compactStats: useCompactStats,
    });
  const pieData = activeHoldings.map((h, i) => ({
    name: h.symbol,
    value: h.value,
    color: COINS[h.symbol]?.color || PALETTE_SWATCHES[i % PALETTE_SWATCHES.length],
  }));

  return (
    <div className="workspace-content-frame workspace-portfolio-page">
      {/* Ruled KPI Strip */}
      <div className="kpi-strip">
        {[
          {
            label: "Total Balance",
            val: formatMetric(port.totalValue),
            full: cur(port.totalValue),
            sub:
              port.totalValue <= 0
                ? "Ready to fund"
                : port.totalPortfolioValue <= 0
                  ? "100% cash liquidity"
                  : `${investedPct.toFixed(1)}% invested`,
          },
          {
            label: "Invested Assets",
            val: formatMetric(port.totalPortfolioValue),
            full: cur(port.totalPortfolioValue),
            sub: topHolding ? `Top: ${topHolding.symbol} (${topShare.toFixed(0)}%)` : "No open positions",
          },
          {
            label: "Settled Cash",
            val: formatMetric(port.cashBalance),
            full: cur(port.cashBalance),
            sub: port.totalValue > 0 ? `${cashPct.toFixed(1)}% liquid` : "Available cash",
          },
          {
            label: "Positions Held",
            val: String(activeHoldings.length),
            full: undefined,
            sub:
              activeHoldings.length === 0
                ? "Cash-only ledger"
                : activeHoldings.length === 1
                  ? "Single-asset focus"
                  : `${activeHoldings.length} active assets`,
          },
        ].map((stat) => (
          <div key={stat.label} className="kpi-cell">
            <span className="kpi-label">{stat.label}</span>
            <span className="kpi-value" data-scale={getMetricScale(stat.val)} title={stat.full}>
              {stat.val}
            </span>
            <span className="kpi-sub">{stat.sub}</span>
          </div>
        ))}
      </div>

      {/* Allocation & Holdings Breakdown */}
      <div className="grid-main-aside">
        <div className="surface-panel-flush">
          <div className="panel-header">
            <h2 className="panel-title">Open Positions</h2>
            <span className="meta-tag">{activeHoldings.length} Active</span>
          </div>

          {activeHoldings.length === 0 ? (
            <div style={{ padding: 20 }}>
              <EmptyState
                compact
                title="No assets in custody yet"
                description="Your crypto and equity holdings will populate with live allocation percentages once an order settles."
              />
            </div>
          ) : (
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Portfolio open positions">
              <table className="wave-table wave-table-responsive">
                <caption>Portfolio positions table</caption>
                <thead>
                  <tr>
                    <th scope="col">Asset</th>
                    <th scope="col">Units</th>
                    <th scope="col">Spot Rate</th>
                    <th scope="col">Value</th>
                    <th scope="col">Share</th>
                    <th scope="col">24h</th>
                  </tr>
                </thead>
                <tbody>
                  {activeHoldings.map((h) => {
                    const share = port.totalPortfolioValue > 0 ? (h.value / port.totalPortfolioValue) * 100 : 0;
                    const up = h.change24h >= 0;
                    return (
                      <tr key={h.symbol} data-clickable="true" onClick={() => openCoin(h.symbol)}>
                        <th scope="row" data-label="Asset">
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <AssetIcon symbol={h.symbol} size={30} />
                            <div>
                              <div style={{ fontWeight: 600, color: "var(--ink)" }}>{h.symbol}</div>
                              <div className="text-secondary" style={{ fontSize: 12 }}>
                                {COINS[h.symbol]?.name || h.symbol}
                              </div>
                            </div>
                          </div>
                        </th>
                        <td data-label="Units" className="mono">
                          {h.amount.toFixed(4)}
                        </td>
                        <td data-label="Spot Rate" className="mono">
                          {cur(h.price)}
                        </td>
                        <td data-label="Value" className="mono" style={{ fontWeight: 600 }}>
                          {cur(h.value)}
                        </td>
                        <td data-label="Share" className="mono">
                          {share.toFixed(1)}%
                        </td>
                        <td data-label="24h">
                          <span className={`status-pill ${up ? "status-pill-ok" : "status-pill-err"}`}>
                            {up ? (
                              <ObservatoryIcons.TrendingUp size={12} aria-hidden="true" />
                            ) : (
                              <ObservatoryIcons.TrendingDown size={12} aria-hidden="true" />
                            )}
                            <span className="mono">
                              {up ? "+" : ""}
                              {h.change24h.toFixed(2)}%
                            </span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Allocation Donut */}
        <div className="surface-panel">
          <div className="panel-header">
            <h2 className="panel-title">Allocation Mix</h2>
            <span className="meta-tag">Weight %</span>
          </div>
          {pieData.length === 0 ? (
            <EmptyState compact title="No allocation weights" description="Acquire an asset to inspect portfolio weight distribution." />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 16, minInlineSize: 0 }}>
              <div className="chart-responsive-box" style={{ blockSize: mob ? 196 : 230 }}>
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={mob ? 44 : 52}
                      outerRadius={mob ? 72 : 84}
                      paddingAngle={2}
                      stroke="var(--surface)"
                      strokeWidth={2}
                    >
                      {pieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--surface-solid, var(--surface))",
                        border: "1px solid var(--border-strong)",
                        borderRadius: "var(--radius-sm)",
                        color: "var(--ink)",
                        fontFamily: "var(--font-mono)",
                        fontSize: 12,
                        boxShadow: "var(--shadow-sm)",
                      }}
                      formatter={(val: any) => cur(Number(val || 0))}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, minInlineSize: 0 }}>
                {pieData.map((p) => {
                  const pct = port.totalPortfolioValue > 0 ? (p.value / port.totalPortfolioValue) * 100 : 0;
                  return (
                    <div
                      key={p.name}
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        fontSize: 13,
                        paddingBottom: 6,
                        borderBottom: "1px solid var(--border)",
                      }}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                        <span
                          aria-hidden="true"
                          style={{ width: 10, height: 10, borderRadius: 3, background: p.color, display: "inline-block" }}
                        />
                        {p.name}
                      </span>
                      <span className="mono">
                        {cur(p.value)} ({pct.toFixed(1)}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
