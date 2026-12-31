import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Strategy } from "../types";
import { COINS } from "../data/market";
import { AssetIcon } from "./PlatformPrimitives";
import { ObservatoryIcons } from "./ObservatoryIcons";
import { EmptyState } from "./PlatformFeedback";

export function StrategyProfileView({
  strategy,
  loading,
  connected,
  formatCurrency,
  compactCurrency,
  onBack,
  onToggleFollow,
  onToggleLike,
  onConnect,
  onOpenCopier,
}: {
  strategy: Strategy | null;
  loading: boolean;
  connected: boolean;
  formatCurrency: (usd: number) => string;
  compactCurrency: (usd: number) => string;
  onBack: () => void;
  onToggleFollow: (id: number) => void;
  onToggleLike: (id: number) => void;
  onConnect: (id: number, name: string) => void;
  onOpenCopier: () => void;
}) {
  if (loading && !strategy) {
    return (
      <div className="workspace-content-frame">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <ObservatoryIcons.ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Signal Copier</span>
        </button>
        <div className="surface-panel" style={{ padding: 28, textAlign: "center", marginTop: 14 }}>
          Loading strategy profile…
        </div>
      </div>
    );
  }

  if (!strategy) {
    return (
      <div className="workspace-content-frame">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <ObservatoryIcons.ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Signal Copier</span>
        </button>
        <div style={{ marginTop: 14 }}>
          <EmptyState title="Strategy not found" description="This strategy may have been paused or removed." />
        </div>
      </div>
    );
  }

  const initials =
    strategy.name
      .trim()
      .split(/\s+/)
      .map((w) => w[0] || "")
      .slice(0, 2)
      .join("")
      .toUpperCase() || "ST";
  const hasTrades = Number(strategy.tradeCount || 0) > 0;
  const curve = strategy.equityCurve || [];
  const curvePositive = (strategy.roi30d ?? 0) >= 0;
  const strokeColor = curvePositive ? "var(--success)" : "var(--error)";

  return (
    <div className="workspace-content-frame">
      <div style={{ marginBottom: 14 }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <ObservatoryIcons.ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Signal Copier</span>
        </button>
      </div>

      <section className="surface-panel strategy-profile-hero">
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", minInlineSize: 0 }}>
          <div className="strategy-avatar-chip" style={{ inlineSize: 64, blockSize: 64, fontSize: "1.2rem" }}>
            {strategy.avatarUrl ? <img src={strategy.avatarUrl} width={64} height={64} loading="lazy" decoding="async" alt={strategy.name} /> : initials}
          </div>
          <div style={{ minInlineSize: 0, flex: "1 1 220px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(1.3rem, 1rem + 0.9vw, 1.85rem)", fontWeight: 700, margin: 0, color: "var(--ink)" }}>
                {strategy.name}
              </h1>
              {strategy.riskLevel && <span className="status-pill status-pill-info">{strategy.riskLevel}</span>}
              {strategy.autoTradeEnabled && (
                <span className="status-pill status-pill-ok">
                  Auto-Trade ({strategy.autoIntervalMinutes || 15}m)
                </span>
              )}
            </div>
            <div className="text-secondary mono" style={{ fontSize: 12.5, marginTop: 4 }}>
              {strategy.traderHandle ? `@${strategy.traderHandle.replace(/^@/, "")}` : "Wave Automated Strategy"}
              {strategy.assetFocus ? ` · ${strategy.assetFocus}` : ""}
            </div>
            <p className="text-secondary" style={{ fontSize: 13.5, lineHeight: 1.55, marginTop: 8, maxInlineSize: "66ch" }}>
              {strategy.description || "Automated Wave allocation strategy tracking live market quotes."}
            </p>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className={`btn btn-sm ${strategy.isFollowing ? "btn-dark" : "btn-secondary"}`}
            aria-pressed={Boolean(strategy.isFollowing)}
            onClick={() => onToggleFollow(strategy.id)}
          >
            <ObservatoryIcons.UserPlus size={13} aria-hidden="true" />
            <span>{strategy.isFollowing ? "Following" : "Follow"} · {Number(strategy.socialFollowerCount || 0)}</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${strategy.isLiked ? "btn-dark" : "btn-secondary"}`}
            aria-pressed={Boolean(strategy.isLiked)}
            onClick={() => onToggleLike(strategy.id)}
          >
            <ObservatoryIcons.Star size={13} aria-hidden="true" fill={strategy.isLiked ? "currentColor" : "none"} />
            <span>{strategy.isLiked ? "Liked" : "Like"} · {Number(strategy.likeCount || 0)}</span>
          </button>
          {connected ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenCopier}>
              Manage My Copier
            </button>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onConnect(strategy.id, strategy.name)}>
              Connect - ${strategy.fee.toLocaleString()}
            </button>
          )}
        </div>
      </section>

      <section className="strategy-profile-stats" aria-label="Strategy performance statistics">
        <div className="kpi-cell">
          <span className="kpi-label">30d ROI</span>
          <span className={`kpi-value mono ${hasTrades && typeof strategy.roi30d === "number" ? (strategy.roi30d >= 0 ? "positive" : "negative") : ""}`}>
            {hasTrades && typeof strategy.roi30d === "number" ? `${strategy.roi30d >= 0 ? "+" : ""}${strategy.roi30d.toFixed(2)}%` : "New"}
          </span>
        </div>
        <div className="kpi-cell">
          <span className="kpi-label">Win Rate</span>
          <span className="kpi-value mono">
            {hasTrades && typeof strategy.winRate === "number" ? `${strategy.winRate.toFixed(1)}%` : "--"}
          </span>
        </div>
        <div className="kpi-cell">
          <span className="kpi-label">Max Drawdown</span>
          <span className="kpi-value mono">
            {hasTrades && typeof strategy.maxDrawdownPct === "number" ? `-${strategy.maxDrawdownPct.toFixed(1)}%` : "--"}
          </span>
        </div>
        <div className="kpi-cell">
          <span className="kpi-label">Total AUM</span>
          <span className="kpi-value mono">{compactCurrency(Number(strategy.totalAumUsd || 0))}</span>
        </div>
        <div className="kpi-cell">
          <span className="kpi-label">Active Copiers</span>
          <span className="kpi-value mono">{Number(strategy.followerCount || 0).toLocaleString()}</span>
        </div>
        <div className="kpi-cell">
          <span className="kpi-label">Logged Trades</span>
          <span className="kpi-value mono">{Number(strategy.tradeCount || 0).toLocaleString()}</span>
        </div>
      </section>

      <section className="surface-panel strategy-profile-chart-card">
        <div className="panel-header">
          <h2 className="panel-title">Live Equity Curve (Index 100)</h2>
          <span className="meta-tag">
            {strategy.lastAutoTradeAt ? `Last trade: ${new Date(strategy.lastAutoTradeAt).toLocaleString()}` : "Live DB history"}
          </span>
        </div>
        {curve.length < 2 ? (
          <EmptyState compact title="Equity curve building" description="The live chart updates automatically as trades execute." />
        ) : (
          <div style={{ inlineSize: "100%", blockSize: 260 }}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart data={curve} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="profileEquityGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={strokeColor} stopOpacity={0.22} />
                    <stop offset="100%" stopColor={strokeColor} stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="t" hide />
                <YAxis
                  width={54}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "var(--chart-axis)", fontSize: 11, fontFamily: "var(--font-mono)" }}
                  domain={["auto", "auto"]}
                />
                <Tooltip
                  formatter={(v: any) => [Number(v).toFixed(2), "Equity Index"]}
                  labelFormatter={(l: any) => (l ? new Date(String(l)).toLocaleString() : "")}
                />
                <Area
                  type="monotone"
                  dataKey="v"
                  stroke={strokeColor}
                  strokeWidth={2.2}
                  fill="url(#profileEquityGrad)"
                  dot={false}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <section className="surface-panel-flush">
        <div className="panel-header">
          <h2 className="panel-title">Recent Trade Signals</h2>
          <span className="meta-tag">{strategy.recentTrades?.length || 0} Trades</span>
        </div>
        {!strategy.recentTrades?.length ? (
          <div style={{ padding: 20 }}>
            <EmptyState compact title="No trades logged yet" description="Executed buys and sells appear here automatically." />
          </div>
        ) : (
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Strategy trade signals">
            <table className="wave-table wave-table-responsive">
              <caption>Recent strategy trade signals</caption>
              <thead>
                <tr>
                  <th scope="col">Asset</th>
                  <th scope="col">Side</th>
                  <th scope="col">Quantity</th>
                  <th scope="col">Price</th>
                  <th scope="col">Executed</th>
                </tr>
              </thead>
              <tbody>
                {strategy.recentTrades.map((rt, idx) => (
                  <tr key={rt.id ?? idx}>
                    <th scope="row" data-label="Asset">
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                        <AssetIcon symbol={rt.symbol} size={22} assetType={COINS[rt.symbol] ? "crypto" : "stock"} />
                        <b className="mono">{rt.symbol}</b>
                      </span>
                    </th>
                    <td data-label="Side">
                      <span className={`status-pill ${rt.side === "buy" ? "status-pill-ok" : "status-pill-err"}`}>
                        {rt.side.toUpperCase()}
                      </span>
                    </td>
                    <td data-label="Quantity" className="mono">
                      {typeof rt.amount === "number" ? rt.amount.toFixed(4) : "--"}
                    </td>
                    <td data-label="Price" className="mono">
                      {rt.price ? formatCurrency(rt.price) : "--"}
                    </td>
                    <td data-label="Executed" className="text-secondary mono" style={{ fontSize: 12 }}>
                      {rt.createdAt || rt.created_at ? new Date(String(rt.createdAt || rt.created_at)).toLocaleString() : "--"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
