import type { Dispatch, SetStateAction } from "react";
import type { Portfolio, Price } from "../types";
import type { Activity, ChartPt, SiteUpdate } from "../types/platform";
import type { Range } from "../data/market";
import { COINS } from "../data/market";
import { StockLogo } from "../components/StockLogo";
import { CoinIcon as CryptoBadge } from "../components/PlatformPrimitives";
import { MarketSparkline, TerminalChart } from "../components/PlatformCharts";
import { EmptyState, PanelLoading } from "../components/PlatformFeedback";
import { ActivityGlyph } from "../components/ProductIcons";
import { ObservatoryIcons } from "../components/ObservatoryIcons";
import { TradingViewTicker } from "../components/TradingViewTicker";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { Tilt3DSurface } from "../components/Tilt3DSurface";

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
  theme,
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

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Live Market Ticker Strip */}
      <div
        className="plate"
        style={{
          padding: "10px 14px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div style={{ flex: 1, minInlineSize: 0, overflow: "hidden" }}>
          <ErrorBoundary boundaryName="tradingview-ticker" fallback={null}>
            <TradingViewTicker colorTheme={theme === "Light" ? "light" : "dark"} />
          </ErrorBoundary>
        </div>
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

      {/* KPI Strip */}
      <div className="kpi-grid-4">
        <Tilt3DSurface className="kpi-plate" intensity={4.5}>
          <span className="kpi-label">Portfolio Balance</span>
          <span className="kpi-value" title={cur(port.totalValue)}>
            {useCompactStats ? compactCur(port.totalValue) : cur(port.totalValue)}
          </span>
          <span style={{ fontSize: 12 }} className={dayPnl >= 0 ? "positive mono" : "negative mono"}>
            {dayPnl >= 0 ? "+" : ""}
            {cur(dayPnl)} ({dayPnlPct >= 0 ? "+" : ""}
            {dayPnlPct.toFixed(2)}% 24h)
          </span>
        </Tilt3DSurface>

        <Tilt3DSurface className="kpi-plate" intensity={4.5}>
          <span className="kpi-label">Invested Holdings</span>
          <span className="kpi-value" title={cur(port.totalPortfolioValue)}>
            {useCompactStats ? compactCur(port.totalPortfolioValue) : cur(port.totalPortfolioValue)}
          </span>
          <span className="muted" style={{ fontSize: 12 }}>
            {activeHoldings.length} active position{activeHoldings.length === 1 ? "" : "s"}
          </span>
        </Tilt3DSurface>

        <Tilt3DSurface className="kpi-plate" intensity={4.5}>
          <span className="kpi-label">Cash Available</span>
          <span className="kpi-value" title={cur(port.cashBalance)}>
            {useCompactStats ? compactCur(port.cashBalance) : cur(port.cashBalance)}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ alignSelf: "flex-start", marginTop: 2 }}
            onClick={goToDeposit}
          >
            <ObservatoryIcons.Plus size={13} aria-hidden="true" />
            <span>Add Funds</span>
          </button>
        </Tilt3DSurface>

        <Tilt3DSurface className="kpi-plate" intensity={4.5}>
          <span className="kpi-label">Quick Execution</span>
          <span className="kpi-value" style={{ fontSize: "1.18rem" }}>
            {selCoin} · {cur(lp)}
          </span>
          <div style={{ display: "flex", gap: 8, marginTop: 2 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onTrade("buy")}>
              Buy
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onTrade("sell")}>
              Sell
            </button>
          </div>
        </Tilt3DSurface>
      </div>

      {/* Main Chart + Quick Watchlist/Activity */}
      <div className="grid-main-aside">
        <div className="plate">
          <div className="plate-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10, minInlineSize: 0 }}>
              {COINS[selCoin] ? (
                <CryptoBadge symbol={selCoin} size={34} />
              ) : (
                <StockLogo symbol={selCoin} size={34} />
              )}
              <div>
                <h2 className="plate-title">
                  {activeMeta?.name || selCoin} ({selCoin})
                </h2>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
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
            <TerminalChart data={lcd} symbol={selCoin} />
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
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {coinList.slice(0, 6).map((c) => (
                <button
                  key={c.symbol}
                  type="button"
                  className={`seg-tab ${selCoin === c.symbol ? "active" : ""}`}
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
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="plate">
            <div className="plate-header">
              <h2 className="plate-title">Recent Activity</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => nav("history")}>
                Ledger
              </button>
            </div>
            {notifLoading ? (
              <PanelLoading rows={3} label="Loading activity" />
            ) : activities.length === 0 ? (
              <EmptyState
                compact
                title="No recent dispatches"
                description="Executed orders, deposits, and security confirmations will log here."
              />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {activities.slice(0, 5).map((a) => (
                  <div
                    key={a.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      paddingBottom: 8,
                      borderBottom: "1px solid var(--border)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minInlineSize: 0 }}>
                      <ActivityGlyph type={a.type} />
                      <div style={{ minInlineSize: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {a.label}
                        </div>
                        <div className="muted mono" style={{ fontSize: 11 }}>
                          {new Date(a.created_at).toLocaleDateString()}
                        </div>
                      </div>
                    </div>
                    {a.amount ? (
                      <span className="mono" style={{ fontSize: 12, fontWeight: 600 }}>
                        {cur(a.amount)}
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="plate">
            <div className="plate-header">
              <h2 className="plate-title">Platform Bulletins</h2>
              <span className="plate-tag">{siteUpdates.length} Notes</span>
            </div>
            {siteUpdates.length === 0 ? (
              <p className="muted" style={{ fontSize: 13 }}>
                All execution channels operational.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {siteUpdates.slice(0, 2).map((u) => (
                  <div key={u.id} style={{ paddingBottom: 8, borderBottom: "1px solid var(--border)" }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{u.title}</div>
                    <p className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                      {u.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* My Holdings Section — Fixes blank state when holdings=0 */}
      <div className="plate">
        <div className="plate-header">
          <h2 className="plate-title">My Holdings</h2>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => nav("portfolio")}>
            Full Allocation
          </button>
        </div>
        {accountLoading ? (
          <PanelLoading rows={2} label="Loading holdings" />
        ) : activeHoldings.length === 0 ? (
          <EmptyState
            compact
            title="Your holdings ledger is clear"
            description="Fund your account or preview a digital asset or U.S. stock order to open your first position."
          >
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center", marginTop: 4 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => nav("trade")}>
                Open Trade Desk
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => nav("stocks")}>
                Browse Equities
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
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{h.symbol}</div>
                      <div className="muted mono" style={{ fontSize: 11 }}>
                        {h.amount.toFixed(4)}
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: "end" }}>
                    <div className="mono" style={{ fontWeight: 600, fontSize: 14 }}>
                      {cur(h.value)}
                    </div>
                    <div className={`mono ${up ? "positive" : "negative"}`} style={{ fontSize: 11 }}>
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
      <div className="plate" style={{ padding: 0, overflow: "hidden" }}>
        <div
          style={{
            padding: mob ? "14px 16px" : "18px 20px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            borderBottom: "1px solid var(--border)",
          }}
        >
          <div>
            <h2 className="plate-title">Digital Asset Survey</h2>
            <p className="muted" style={{ fontSize: 12, marginTop: 2 }}>
              Live calibrated crypto spot index
            </p>
          </div>
          <div className="seg-tabs">
            <button
              type="button"
              className={`seg-tab ${!showWatchlist ? "active" : ""}`}
              onClick={() => setShowWatchlist(false)}
            >
              All Markets ({coinList.length})
            </button>
            <button
              type="button"
              className={`seg-tab ${showWatchlist ? "active" : ""}`}
              onClick={() => setShowWatchlist(true)}
            >
              Watchlist ({watchlist.length})
            </button>
          </div>
        </div>

        <div className="table-wrapper" style={{ border: 0 }}>
          <table className="wave-table wave-table-responsive">
            <caption>Live cryptocurrency market overview</caption>
            <thead>
              <tr>
                <th scope="col">Asset</th>
                <th scope="col">Price</th>
                <th scope="col">24h Move</th>
                {!mob && <th scope="col">Curve</th>}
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
                          <div style={{ fontWeight: 600 }}>{c.name}</div>
                          <div className="muted mono" style={{ fontSize: 11 }}>
                            {c.symbol}
                          </div>
                        </div>
                      </div>
                    </th>
                    <td data-label="Price" className="mono" style={{ fontWeight: 600 }}>
                      {cur(p.price)}
                    </td>
                    <td data-label="24h Move">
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
                      <td data-label="Curve">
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
                        className="btn btn-secondary btn-sm"
                        aria-pressed={watched}
                        aria-label={watched ? `Remove ${c.symbol} from watchlist` : `Watch ${c.symbol}`}
                        onClick={() => toggleWatch(c.symbol)}
                      >
                        <ObservatoryIcons.Check size={13} aria-hidden="true" style={{ opacity: watched ? 1 : 0.35 }} />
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
