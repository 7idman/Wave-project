import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { Portfolio } from "../types";
import { COINS } from "../data/market";
import { StockLogo } from "../components/StockLogo";
import { CoinIcon } from "../components/PlatformPrimitives";
import { EmptyState } from "../components/PlatformFeedback";
import { ObservatoryIcons } from "../components/ObservatoryIcons";
import { Tilt3DSurface } from "../components/Tilt3DSurface";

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
  "var(--signal-teal)",
  "var(--accent-brass)",
  "var(--signal-vermilion)",
  "#2F5D8C",
  "#4D7C5F",
  "#6B5B95",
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
  const pieData = activeHoldings.map((h, i) => ({
    name: h.symbol,
    value: h.value,
    color: COINS[h.symbol]?.color || PALETTE_SWATCHES[i % PALETTE_SWATCHES.length],
  }));

  return (
    <div className="workspace-page workspace-portfolio-page" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Top 4 KPIs */}
      <div className="kpi-grid-4">
        {[
          {
            label: "Total Balance",
            val: useCompactStats ? compactCur(port.totalValue) : cur(port.totalValue),
            full: cur(port.totalValue),
          },
          {
            label: "Invested Assets",
            val: useCompactStats ? compactCur(port.totalPortfolioValue) : cur(port.totalPortfolioValue),
            full: cur(port.totalPortfolioValue),
          },
          {
            label: "Settled Cash",
            val: useCompactStats ? compactCur(port.cashBalance) : cur(port.cashBalance),
            full: cur(port.cashBalance),
          },
          {
            label: "Positions Held",
            val: String(activeHoldings.length),
            full: undefined,
          },
        ].map((stat) => (
          <Tilt3DSurface key={stat.label} className="kpi-plate" intensity={4.5}>
            <span className="kpi-label">{stat.label}</span>
            <span className="kpi-value" title={stat.full}>
              {stat.val}
            </span>
          </Tilt3DSurface>
        ))}
      </div>

      {/* Allocation & Holdings Breakdown — Pie chart now ALWAYS renders on mobile too */}
      <div className="grid-main-aside">
        <div className="plate" style={{ padding: 0, overflow: "hidden" }}>
          <div className="plate-header" style={{ padding: "16px 20px", margin: 0 }}>
            <h2 className="plate-title">Open Positions</h2>
            <span className="plate-tag">{activeHoldings.length} Active</span>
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
            <div className="table-wrapper" style={{ border: 0 }}>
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
                            {COINS[h.symbol] ? (
                              <CoinIcon symbol={h.symbol} size={30} />
                            ) : (
                              <StockLogo symbol={h.symbol} size={30} />
                            )}
                            <div>
                              <div style={{ fontWeight: 600 }}>{h.symbol}</div>
                              <div className="muted" style={{ fontSize: 11 }}>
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

        {/* Allocation Donut Plate — visible on desktop & mobile, theme-aware tooltip */}
        <div className="plate">
          <div className="plate-header">
            <h2 className="plate-title">Allocation Mix</h2>
            <span className="plate-tag">Weight %</span>
          </div>
          {pieData.length === 0 ? (
            <EmptyState compact title="No allocation weights" description="Acquire an asset to inspect portfolio weight distribution." />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ inlineSize: "100%", blockSize: mob ? 200 : 230 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={84}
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
                        backgroundColor: "var(--surface-raised)",
                        border: "1px solid var(--border-strong)",
                        borderRadius: "var(--radius-sm)",
                        color: "var(--ink)",
                        fontFamily: "var(--font-mono)",
                        fontSize: 12,
                      }}
                      formatter={(val: any) => cur(Number(val || 0))}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {pieData.map((p) => {
                  const pct = port.totalPortfolioValue > 0 ? (p.value / port.totalPortfolioValue) * 100 : 0;
                  return (
                    <div
                      key={p.name}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        fontSize: 13,
                        paddingBottom: 6,
                        borderBottom: "1px solid var(--border)",
                      }}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                        <span
                          aria-hidden="true"
                          style={{ width: 10, height: 10, background: p.color, display: "inline-block" }}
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
