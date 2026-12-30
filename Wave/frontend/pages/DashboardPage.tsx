import type { Dispatch, SetStateAction } from "react";
import type { Portfolio, Price } from "../types";
import type { Activity, ChartPt, SiteUpdate } from "../types/platform";
import type { Range } from "../data/market";
import { COINS } from "../data/market";
import { StockLogo } from "../components/StockLogo";
import { AssetIcon, CoinIcon as CryptoBadge } from "../components/PlatformPrimitives";
import { MarketSparkline, TerminalChart } from "../components/PlatformCharts";
import { EmptyState, PanelLoading } from "../components/PlatformFeedback";
import { ActivityGlyph } from "../components/ProductIcons";
import { ObservatoryIcons } from "../components/ObservatoryIcons";
import { LiveTickerStrip } from "../components/LiveTickerStrip";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { formatAdaptiveCurrency, getMetricScale } from "../utils/metrics";

function resolveActivitySymbol(label: string, type: string, knownPrices: Record<string, Price>): string {
  const words = String(label || "")
    .toUpperCase()
    .match(/\b[A-Z]{2,5}\b/g);
  if (words) {
    const known = words.find((w) => COINS[w] || knownPrices[w] || w === "USDT" || w === "USDC");
    if (known) return known;
  }
  const t = String(type || "").toLowerCase();
  if (t.includes("deposit") || t.includes("withdraw") || t.includes("bonus") || t.includes("transfer")) {
    return "USD";
  }
  return "USD";
}

type DashboardPageProps = {
  mobile: boolean;
  theme: "Light" | "Dark";
  accountLoading: boolean;
  portfolio: Portfolio;
  dayPnl: number;
  dayPnlPercent: number;
  compactStats: boolean;
  currency: (value: number) => string;
  compactCurrency: (value: number) => string;
  selectedCoin: string;
  selectedPrice: number;
  prices: Record<string, Price>;
  priceDirection: Record<string, boolean>;
  chartRange: Range;
  charts: Record<string, ChartPt[]>;
  selectedChart: ChartPt[];
  watchlist: string[];
  showWatchlist: boolean;
  notificationLoading: boolean;
  activities: Activity[];
  siteUpdates: SiteUpdate[];
  onDeposit: () => void;
  onTrade: (type: string) => void;
  onNavigate: (page: string) => void;
  onSelectCoin: (symbol: string) => void;
  onRangeChange: (range: Range) => void;
  setShowWatchlist: Dispatch<SetStateAction<boolean>>;
  onToggleWatch: (symbol: string) => void;
  onOpenCoin: (symbol: string) => void;
};

export function DashboardPage({
  mobile: mob,
  theme: _theme,
  accountLoading,
  portfolio: port,
  dayPnl,
  dayPnlPercent: dayPnlPct,
  compactStats: useCompactStats,
  currency: cur,
  compactCurrency: compactCur,
  selectedCoin: selCoin,
  selectedPrice: lp,
  prices,
  priceDirection: priceDir,
  chartRange,
  charts,
  selectedChart: lcd,
  watchlist,
  showWatchlist,
  notificationLoading: notifLoading,
  activities,
  siteUpdates,
  onDeposit: goToDeposit,
  onTrade,
  onNavigate: nav,
  onSelectCoin: setSelCoin,
  onRangeChange: setChartRange,
  setShowWatchlist,
  onToggleWatch: toggleWatch,
  onOpenCoin: openCoin,
}: DashboardPageProps) {
  const coinList = Object.values(COINS);
  const activeMeta = COINS[selCoin];
  const activeChange = prices[selCoin]?.change24h ?? 0;
  const activeHoldings = port.holdings.filter((h) => h.amount > 0);
  const displayedCoins = showWatchlist ? coinList.filter((c) => watchlist.includes(c.symbol)) : coinList;
  const formatMetric = (amountUsd: number) =>
    formatAdaptiveCurrency(amountUsd, {
      full: cur,
      compact: compactCur,
      mobile: mob,
      compactStats: useCompactStats,
    });
  const totalBalText = formatMetric(port.totalValue);
  const investedText = formatMetric(port.totalPortfolioValue);
  const cashText = formatMetric(port.cashBalance);
  const pnlText = mob && Math.abs(dayPnl) >= 1_000 ? compactCur(dayPnl) : cur(dayPnl);
  const spotShortText = mob && lp >= 10_000 ? compactCur(lp) : cur(lp);
  const quickExecText = `${selCoin} · ${spotShortText}`;
  const cashSharePct = port.totalValue > 0 ? Math.min(100, Math.max(0, (port.cashBalance / port.totalValue) * 100)) : 0;

  return (
    <div className="workspace-content-frame workspace-dashboard-page">
      {/* Live Market Ticker Strip */}
      <div
        className="surface-panel"
        style={{
          padding: "8px 14px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: mob ? "wrap" : "nowrap",
          gap: 12,
        }}
      >
        <div style={{ flex: "1 1 220px", minInlineSize: 0, maxInlineSize: "100%", overflow: "hidden" }}>
          <ErrorBoundary boundaryName="live-ticker" fallback={null}>
            <LiveTickerStrip
              prices={prices}
              formatPrice={cur}
              onSelectAsset={(symbol, assetType) => {
                if (assetType === "crypto") openCoin(symbol);
                else nav("stocks");
              }}
            />
          </ErrorBoundary>
        </div>
        <div style={{ borderInlineStart: mob ? "none" : "1px solid var(--border)", paddingInlineStart: mob ? 0 : 12, flexShrink: 0 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => nav("stocks")}
          >
            <ObservatoryIcons.BarChart3 size={14} aria-hidden="true" />
            <span>Explore Stocks</span>
            <ObservatoryIcons.ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Ruled KPI Strip */}
      <div className="kpi-strip">
        <div className="kpi-cell">
          <span className="kpi-label">Portfolio Balance</span>
          <span className="kpi-value" data-scale={getMetricScale(totalBalText)} title={cur(port.totalValue)}>
            {totalBalText}
          </span>
          <span
            className={`kpi-sub mono ${dayPnl >= 0 ? "positive" : "negative"}`}
            title={`${dayPnl >= 0 ? "+" : ""}${cur(dayPnl)} (${dayPnlPct >= 0 ? "+" : ""}${dayPnlPct.toFixed(2)}% 24h)`}
          >
            {dayPnl >= 0 ? "+" : ""}
            {pnlText} ({dayPnlPct >= 0 ? "+" : ""}
            {dayPnlPct.toFixed(2)}%{mob ? "" : " 24h"})
          </span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Invested Holdings</span>
          <span className="kpi-value" data-scale={getMetricScale(investedText)} title={cur(port.totalPortfolioValue)}>
            {investedText}
          </span>
          <span className="kpi-sub">
            {activeHoldings.length} active position{activeHoldings.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Cash Available</span>
          <span className="kpi-value" data-scale={getMetricScale(cashText)} title={cur(port.cashBalance)}>
            {cashText}
          </span>
          <div className="kpi-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={goToDeposit}
              title={port.totalValue > 0 ? `${cashSharePct.toFixed(1)}% cash reserve` : undefined}
            >
              <ObservatoryIcons.Plus size={13} aria-hidden="true" />
              <span>Add Funds</span>
            </button>
          </div>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Quick Trade</span>
          <span
            className="kpi-value kpi-value-quote"
            data-scale={getMetricScale(quickExecText)}
            title={`${selCoin} · ${cur(lp)}`}
          >
            {quickExecText}
          </span>
          <div className="kpi-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onTrade("buy")}>
              Buy
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onTrade("sell")}>
              Sell
            </button>
          </div>
        </div>
      </div>

      {/* Main Chart + Quick Watchlist/Activity */}
      <div className="grid-main-aside">
        <div className="surface-panel">
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10, minInlineSize: 0 }}>
              {COINS[selCoin] ? (
                <CryptoBadge symbol={selCoin} size={34} />
              ) : (
                <StockLogo symbol={selCoin} size={34} />
              )}
              <div style={{ minInlineSize: 0 }}>
                <h2 className="panel-title">
                  {activeMeta?.name || selCoin} ({selCoin})
                </h2>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 2 }}>
                  <span className="mono" style={{ fontWeight: 600, fontSize: 14 }}>
                    {cur(lp)}
                  </span>
                  <span
                    className={`status-pill ${activeChange >= 0 ? "status-pill-ok" : "status-pill-err"}`}
                  >
                    {activeChange >= 0 ? (
                      <ObservatoryIcons.TrendingUp size={12} aria-hidden="true" />
                    ) : (
                      <ObservatoryIcons.TrendingDown size={12} aria-hidden="true" />
                    )}
                    <span className="mono">
                      {activeChange >= 0 ? "+" : ""}
                      {activeChange.toFixed(2)}%
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <div className="seg-tabs" role="group" aria-label="Chart range">
              {(["1H", "1D", "1W", "1M"] as Range[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  className="seg-tab"
                  aria-pressed={chartRange === r}
                  onClick={() => setChartRange(r)}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {accountLoading && !lcd.length ? (
            <PanelLoading rows={4} label="Loading chart" />
          ) : (
            <TerminalChart data={lcd} symbol={selCoin} mobile={mob} />
          )}

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              marginTop: 14,
              paddingTop: 12,
              borderTop: "1px solid var(--border)",
            }}
          >
            <div className="seg-tabs" role="group" aria-label="Quick market switcher">
              {coinList.slice(0, 6).map((c) => (
                <button
                  key={c.symbol}
                  type="button"
                  className={`seg-tab ${selCoin === c.symbol ? "active" : ""}`}
                  aria-pressed={selCoin === c.symbol}
                  onClick={() => setSelCoin(c.symbol)}
                >
                  {c.symbol}
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openCoin(selCoin)}>
              <span>Inspect {selCoin}</span>
              <ObservatoryIcons.ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Right Side: Account Dispatches & Activity */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div className="surface-panel">
            <div className="panel-header">
              <h2 className="panel-title">Recent Activity</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => nav("history")}>
                History
              </button>
            </div>
            {notifLoading ? (
              <PanelLoading rows={3} label="Loading activity" />
            ) : activities.length === 0 ? (
              <EmptyState
                compact
                title="No recent activity"
                description="Your trades, deposits, and security confirmations will appear here."
              />
            ) : (
              <div>
                {activities.slice(0, 5).map((a) => {
                  const assetSym = resolveActivitySymbol(a.label, a.type, prices);
                  const isFiat = assetSym === "USD" || assetSym === "EUR" || assetSym === "GBP" || assetSym === "NGN";
                  return (
                    <div key={a.id} className="activity-row">
                      <div style={{ display: "flex", alignItems: "center", gap: 10, minInlineSize: 0 }}>
                        <div style={{ position: "relative", display: "inline-flex", flexShrink: 0 }}>
                          <AssetIcon
                            symbol={assetSym}
                            size={32}
                            assetType={COINS[assetSym] || isFiat ? "crypto" : prices[assetSym]?.assetType}
                          />
                          <span
                            style={{
                              position: "absolute",
                              insetInlineEnd: -3,
                              insetBlockEnd: -2,
                              inlineSize: 16,
                              blockSize: 16,
                              borderRadius: "50%",
                              backgroundColor: "var(--surface-solid, var(--bg))",
                              border: "1px solid var(--border-strong)",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                            aria-hidden="true"
                          >
                            <ActivityGlyph type={a.type} size={10} />
                          </span>
                        </div>
                        <div style={{ minInlineSize: 0 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {a.label}
                          </div>
                          <div className="text-secondary mono" style={{ fontSize: 11.5 }}>
                            {new Date(a.created_at).toLocaleDateString()}
                          </div>
                        </div>
                      </div>
                      {a.amount ? (
                        <span className="mono" style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)", flexShrink: 0 }}>
                          {cur(a.amount)}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="surface-panel">
            <div className="panel-header">
              <h2 className="panel-title">Wave Updates</h2>
              <span className="meta-tag">{siteUpdates.length} Updates</span>
            </div>
            {siteUpdates.length === 0 ? (
              <p className="text-secondary" style={{ fontSize: 13.5 }}>
                Everything is running smoothly.
              </p>
            ) : (
              <div>
                {siteUpdates.slice(0, 2).map((u) => (
                  <div key={u.id} className="activity-row" style={{ flexDirection: "column", alignItems: "flex-start", gap: 3 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink)" }}>{u.title}</div>
                    <p className="text-secondary" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                      {u.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* My Holdings Section */}
      <div className="surface-panel">
        <div className="panel-header">
          <h2 className="panel-title">My Holdings</h2>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => nav("portfolio")}>
            View Portfolio
          </button>
        </div>
        {accountLoading ? (
          <PanelLoading rows={2} label="Loading holdings" />
        ) : activeHoldings.length === 0 ? (
          <EmptyState
            compact
            title="Your holdings ledger is clear"
            description="Add funds or place a crypto or U.S. stock order to start building your portfolio."
          >
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center", marginTop: 4 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => nav("trade")}>
                Start Trading
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => nav("stocks")}>
                Explore Stocks
              </button>
            </div>
          </EmptyState>
        ) : (
          <div className="holding-grid">
            {activeHoldings.map((h) => {
              const up = h.change24h >= 0;
              return (
                <button
                  key={h.symbol}
                  type="button"
                  className="holding-plate"
                  onClick={() => openCoin(h.symbol)}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {COINS[h.symbol] ? (
                      <CryptoBadge symbol={h.symbol} size={32} />
                    ) : (
                      <StockLogo symbol={h.symbol} size={32} />
                    )}
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>{h.symbol}</div>
                      <div className="text-secondary mono" style={{ fontSize: 12 }}>
                        {h.amount.toFixed(4)}
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: "end" }}>
                    <div className="mono" style={{ fontWeight: 600, fontSize: 14, color: "var(--ink)" }}>
                      {cur(h.value)}
                    </div>
                    <div className={`mono ${up ? "positive" : "negative"}`} style={{ fontSize: 12 }}>
                      {up ? "+" : ""}
                      {h.change24h.toFixed(2)}%
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Live Spot Table */}
      <div className="surface-panel-flush">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Crypto Markets</h2>
            <p className="text-secondary" style={{ fontSize: 12.5, marginTop: 2 }}>
              Live crypto prices
            </p>
          </div>
          <div className="seg-tabs" role="group" aria-label="Market view filter">
            <button
              type="button"
              className="seg-tab"
              aria-pressed={!showWatchlist}
              onClick={() => setShowWatchlist(false)}
            >
              All Markets ({coinList.length})
            </button>
            <button
              type="button"
              className="seg-tab"
              aria-pressed={showWatchlist}
              onClick={() => setShowWatchlist(true)}
            >
              Watchlist ({watchlist.length})
            </button>
          </div>
        </div>

        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Live cryptocurrency markets">
          <table className="wave-table wave-table-responsive">
            <caption>Live cryptocurrency market overview</caption>
            <thead>
              <tr>
                <th scope="col">Asset</th>
                <th scope="col">Price</th>
                <th scope="col">24h Change</th>
                {!mob && <th scope="col">Trend</th>}
                <th scope="col">Watch</th>
              </tr>
            </thead>
            <tbody>
              {displayedCoins.map((c) => {
                const p = prices[c.symbol] || { price: 0, change24h: 0 };
                const up = priceDir[c.symbol] ?? p.change24h >= 0;
                const watched = watchlist.includes(c.symbol);
                return (
                  <tr
                    key={c.symbol}
                    data-clickable="true"
                    onClick={() => openCoin(c.symbol)}
                  >
                    <th scope="row" data-label="Asset">
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <CryptoBadge symbol={c.symbol} size={30} />
                        <div>
                          <div style={{ fontWeight: 600, color: "var(--ink)" }}>{c.name}</div>
                          <div className="text-secondary mono" style={{ fontSize: 12 }}>
                            {c.symbol}
                          </div>
                        </div>
                      </div>
                    </th>
                    <td data-label="Price" className="mono" style={{ fontWeight: 600 }}>
                      {cur(p.price)}
                    </td>
                    <td data-label="24h Change">
                      <span className={`status-pill ${up ? "status-pill-ok" : "status-pill-err"}`}>
                        {up ? (
                          <ObservatoryIcons.TrendingUp size={12} aria-hidden="true" />
                        ) : (
                          <ObservatoryIcons.TrendingDown size={12} aria-hidden="true" />
                        )}
                        <span className="mono">
                          {p.change24h >= 0 ? "+" : ""}
                          {p.change24h.toFixed(2)}%
                        </span>
                      </span>
                    </td>
                    {!mob && (
                      <td data-label="Trend">
                        <MarketSparkline data={charts[c.symbol] || []} positive={up} />
                      </td>
                    )}
                    <td
                      data-label="Watch"
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                    >
                      <button
                        type="button"
                        className={`btn btn-sm ${watched ? "btn-dark" : "btn-secondary"}`}
                        aria-pressed={watched}
                        aria-label={watched ? `Remove ${c.symbol} from watchlist` : `Watch ${c.symbol}`}
                        onClick={() => toggleWatch(c.symbol)}
                      >
                        <ObservatoryIcons.Star
                          size={13}
                          aria-hidden="true"
                          fill={watched ? "currentColor" : "none"}
                        />
                        <span>{watched ? "Saved" : "Watch"}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
