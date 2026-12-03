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
    <div className="dashboard-editorial">
      <div className="dashboard-marketbar">
        <div className="dashboard-marketbar-ticker">
          <ErrorBoundary boundaryName="tradingview-ticker" fallback={null}>
            <TradingViewTicker colorTheme={theme === "Light" ? "light" : "dark"} />
          </ErrorBoundary>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => nav("stocks")}>
          Explore stocks <ObservatoryIcons.ArrowRight size={14} aria-hidden="true" />
        </button>
      </div>

      <header className="dashboard-overview">
        <div className="dashboard-overview-copy">
          <span className="dashboard-eyebrow">ACCOUNT OVERVIEW <i /></span>
          <h1>Your portfolio</h1>
          <p>A clear view of your balance, positions and the markets you follow.</p>
        </div>
        <div className="dashboard-balance">
          <span className="dashboard-overline">TOTAL ACCOUNT VALUE</span>
          <div className="dashboard-balance-value" title={cur(port.totalValue)}>
            {useCompactStats ? compactCur(port.totalValue) : cur(port.totalValue)}
          </div>
          <div className={`dashboard-performance ${dayPnl >= 0 ? "is-positive" : "is-negative"}`}>
            <span>{dayPnl >= 0 ? "+" : ""}{cur(dayPnl)}</span>
            <span>({dayPnlPct >= 0 ? "+" : ""}{dayPnlPct.toFixed(2)}% today)</span>
          </div>
        </div>
        <div className="dashboard-primary-actions">
          <button type="button" className="btn btn-primary" onClick={goToDeposit}>
            <ObservatoryIcons.Plus size={15} aria-hidden="true" /> Add funds
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => onTrade("buy")}>Buy asset</button>
          <button type="button" className="btn btn-ghost" onClick={() => onTrade("sell")}>Sell</button>
        </div>
      </header>

      <dl className="dashboard-statline">
        <div><dt>Invested holdings</dt><dd>{useCompactStats ? compactCur(port.totalPortfolioValue) : cur(port.totalPortfolioValue)}</dd><small>{activeHoldings.length} active positions</small></div>
        <div><dt>Cash available</dt><dd>{useCompactStats ? compactCur(port.cashBalance) : cur(port.cashBalance)}</dd><small>Available to deploy</small></div>
        <div><dt>Selected market</dt><dd>{selCoin} <span>{cur(lp)}</span></dd><small className={activeChange >= 0 ? "positive" : "negative"}>{activeChange >= 0 ? "+" : ""}{activeChange.toFixed(2)}% in 24h</small></div>
      </dl>

      <div className="dashboard-content-grid">
        <section className="dashboard-chart-section" aria-labelledby="dashboard-market-title">
          <div className="dashboard-section-heading">
            <div>
              <span className="dashboard-eyebrow">MARKET MONITOR</span>
              <h2 id="dashboard-market-title">{activeMeta?.name || selCoin} <span>/{selCoin}</span></h2>
              <p className="dashboard-chart-price">{cur(lp)} <span className={activeChange >= 0 ? "positive" : "negative"}>{activeChange >= 0 ? "+" : ""}{activeChange.toFixed(2)}%</span></p>
            </div>
            <div className="seg-tabs" role="group" aria-label="Chart range">
              {(["1H", "1D", "1W", "1M"] as Range[]).map((r) => (
                <button key={r} type="button" className={`seg-tab ${chartRange === r ? "active" : ""}`} aria-pressed={chartRange === r} onClick={() => setChartRange(r)}>{r}</button>
              ))}
            </div>
          </div>
          <div className="dashboard-chart-canvas">
            {accountLoading && !lcd.length ? <PanelLoading rows={4} label="Loading chart" /> : <TerminalChart data={lcd} symbol={selCoin} />}
          </div>
          <div className="dashboard-chart-footer">
            <div className="dashboard-symbol-switcher">
              {coinList.slice(0, 6).map((c) => (
                <button key={c.symbol} type="button" className={selCoin === c.symbol ? "is-active" : ""} onClick={() => setSelCoin(c.symbol)}>{c.symbol}</button>
              ))}
            </div>
            <button type="button" className="dashboard-text-link" onClick={() => openCoin(selCoin)}>Inspect {selCoin} <ObservatoryIcons.ArrowRight size={13} /></button>
          </div>
        </section>

        <aside className="dashboard-activity-column">
          <section className="dashboard-list-section" aria-labelledby="dashboard-activity-title">
            <div className="dashboard-section-heading compact">
              <div><span className="dashboard-eyebrow">ACCOUNT LEDGER</span><h2 id="dashboard-activity-title">Recent activity</h2></div>
              <button type="button" className="dashboard-text-link" onClick={() => nav("history")}>View all <ObservatoryIcons.ArrowRight size={13} /></button>
            </div>
            {notifLoading ? <PanelLoading rows={3} label="Loading activity" /> : activities.length === 0 ? (
              <EmptyState compact title="No recent activity" description="Orders, deposits and account confirmations will appear here." />
            ) : (
              <div className="dashboard-activity-list">
                {activities.slice(0, 5).map((a) => (
                  <div className="dashboard-activity-row" key={a.id}>
                    <ActivityGlyph type={a.type} />
                    <div className="dashboard-activity-copy"><strong>{a.label}</strong><time>{new Date(a.created_at).toLocaleDateString()}</time></div>
                    {a.amount ? <span className="dashboard-activity-amount mono">{cur(a.amount)}</span> : null}
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="dashboard-list-section dashboard-bulletins" aria-labelledby="dashboard-bulletins-title">
            <div className="dashboard-section-heading compact">
              <div><span className="dashboard-eyebrow">WAVE NOTICES</span><h2 id="dashboard-bulletins-title">Platform updates</h2></div>
              <span className="dashboard-count">{siteUpdates.length.toString().padStart(2, "0")}</span>
            </div>
            {siteUpdates.length === 0 ? <p className="dashboard-muted-note">All execution channels are operational.</p> : (
              <div className="dashboard-update-list">
                {siteUpdates.slice(0, 2).map((u) => <article key={u.id}><h3>{u.title}</h3><p>{u.body}</p></article>)}
              </div>
            )}
          </section>
        </aside>
      </div>

      <section className="dashboard-holdings-section" aria-labelledby="dashboard-holdings-title">
        <div className="dashboard-section-heading">
          <div><span className="dashboard-eyebrow">YOUR ALLOCATION</span><h2 id="dashboard-holdings-title">Holdings</h2></div>
          <button type="button" className="dashboard-text-link" onClick={() => nav("portfolio")}>View portfolio <ObservatoryIcons.ArrowRight size={13} /></button>
        </div>
        {accountLoading ? <PanelLoading rows={2} label="Loading holdings" /> : activeHoldings.length === 0 ? (
          <div className="dashboard-empty-holdings">
            <EmptyState compact title="Your portfolio is ready for its first position" description="Add funds or explore an asset to begin building your allocation.">
              <div className="dashboard-empty-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => nav("trade")}>Open trade desk</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => nav("stocks")}>Browse equities</button>
              </div>
            </EmptyState>
          </div>
        ) : (
          <div className="dashboard-holdings-list">
            {activeHoldings.map((h) => {
              const up = h.change24h >= 0;
              return <button type="button" className="dashboard-holding-row" key={h.symbol} onClick={() => openCoin(h.symbol)}>
                <span className="dashboard-holding-asset">{COINS[h.symbol] ? <CryptoBadge symbol={h.symbol} size={34} /> : <StockLogo symbol={h.symbol} size={34} />}<span><strong>{h.symbol}</strong><small>{h.amount.toFixed(4)} units</small></span></span>
                <span className="dashboard-holding-value"><strong className="mono">{cur(h.value)}</strong><small className={up ? "positive" : "negative"}>{up ? "+" : ""}{h.change24h.toFixed(2)}%</small></span>
                <ObservatoryIcons.ChevronRight size={16} aria-hidden="true" />
              </button>;
            })}
          </div>
        )}
      </section>

      <section className="dashboard-markets-section" aria-labelledby="dashboard-assets-title">
        <div className="dashboard-section-heading">
          <div><span className="dashboard-eyebrow">LIVE PRICING</span><h2 id="dashboard-assets-title">Digital asset market</h2><p>Track prices and daily movement across the assets on Wave.</p></div>
          <div className="seg-tabs">
            <button type="button" className={`seg-tab ${!showWatchlist ? "active" : ""}`} onClick={() => setShowWatchlist(false)}>All markets <span>({coinList.length})</span></button>
            <button type="button" className={`seg-tab ${showWatchlist ? "active" : ""}`} onClick={() => setShowWatchlist(true)}>Watchlist <span>({watchlist.length})</span></button>
          </div>
        </div>
        <div className="table-wrapper dashboard-market-table-wrap">
          <table className="wave-table wave-table-responsive dashboard-market-table">
            <caption>Live cryptocurrency market overview</caption>
            <thead><tr><th scope="col">Asset</th><th scope="col">Price</th><th scope="col">24h move</th>{!mob && <th scope="col">Trend</th>}<th scope="col">Watch</th></tr></thead>
            <tbody>
              {displayedCoins.map((c) => {
                const p = prices[c.symbol] || { price: 0, change24h: 0 };
                const up = priceDir[c.symbol] ?? p.change24h >= 0;
                const watched = watchlist.includes(c.symbol);
                return <tr key={c.symbol} data-clickable="true" onClick={() => openCoin(c.symbol)}>
                  <th scope="row" data-label="Asset"><span className="dashboard-market-asset"><CryptoBadge symbol={c.symbol} size={30} /><span><strong>{c.name}</strong><small>{c.symbol}</small></span></span></th>
                  <td data-label="Price" className="mono">{cur(p.price)}</td>
                  <td data-label="24h move"><span className={`dashboard-market-change ${up ? "positive" : "negative"}`}>{up ? "+" : ""}{p.change24h.toFixed(2)}%</span></td>
                  {!mob && <td data-label="Trend"><MarketSparkline data={charts[c.symbol] || []} positive={up} /></td>}
                  <td data-label="Watch" onClick={(e) => e.stopPropagation()}><button type="button" className={`dashboard-watch-button ${watched ? "is-watched" : ""}`} aria-label={`${watched ? "Remove" : "Add"} ${c.symbol} ${watched ? "from" : "to"} watchlist`} onClick={() => toggleWatch(c.symbol)}>{watched ? <ObservatoryIcons.Check size={15} /> : <ObservatoryIcons.Plus size={15} />}</button></td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
