import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api/client";
import { COINS } from "../data/market";
import { AssetIcon } from "./PlatformPrimitives";
import { ObservatoryIcons } from "./ObservatoryIcons";

export interface BriefingMood {
  label: string;
  tone: "bullish" | "mixed" | "cautious";
  greenPct: number;
  redPct: number;
  greenCount: number;
  redCount: number;
  flatCount: number;
  trackedCount: number;
  avgChangePct: number;
}

export interface BriefingTakeaway {
  title: string;
  plainText: string;
  category: "crypto" | "stocks" | "copiers" | "risk";
  illustration?: "wave" | "compass" | "scale" | "shield";
}

export interface BriefingCharts {
  cryptoBarData?: Array<{ symbol: string; price: number; change24h: number }>;
  stockBarData?: Array<{ symbol: string; price: number; change24h: number }>;
  breadthData?: Array<{ name: string; value: number; colorKey?: string }>;
  strategyActivity?: Array<{ name: string; followers: number; trades: number; riskLevel?: string }>;
  sparklines?: Record<string, Array<{ t: string; price: number }>>;
}

export interface BriefingToolUsage {
  name: string;
  summary: string;
}

export interface AiBriefingData {
  generatedAt?: string;
  tierScope?: string;
  headline?: string;
  eli5Summary?: string;
  answer?: string;
  mood?: BriefingMood;
  keyTakeaways?: BriefingTakeaway[];
  charts?: BriefingCharts;
  toolsUsed?: BriefingToolUsage[];
  provider?: string;
  disclaimer?: string;
}

function formatPriceShort(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return "$0.00";
  if (val >= 1000) return `$${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (val >= 1) return `$${val.toFixed(2)}`;
  return `$${val.toFixed(4)}`;
}

function formatSigned(val: number): string {
  if (!Number.isFinite(val)) return "0.00%";
  return `${val > 0 ? "+" : ""}${val.toFixed(2)}%`;
}

/**
 * Lightweight dual-tone geometric vector illustrations tuned for Wave's
 * Light & Dark themes (pure decorative editorial visuals, no fake stats).
 */
export function BriefingIllustration({
  kind,
  tone = "mixed",
  size = 44,
}: {
  kind: "wave" | "compass" | "scale" | "shield";
  tone?: "bullish" | "mixed" | "cautious";
  size?: number;
}) {
  const accent =
    tone === "bullish"
      ? "var(--success)"
      : tone === "cautious"
      ? "var(--error)"
      : "var(--accent-text)";
  const bg =
    tone === "bullish"
      ? "var(--success-bg)"
      : tone === "cautious"
      ? "var(--error-bg)"
      : "var(--accent-soft)";

  return (
    <span
      className="vip-illus-badge"
      style={{ inlineSize: size, blockSize: size, backgroundColor: bg }}
      aria-hidden="true"
    >
      {kind === "wave" && (
        <svg width={size * 0.64} height={size * 0.64} viewBox="0 0 32 32" fill="none">
          <path
            d="M3 21C7 13 11 13 15 21C19 25 23 11 29 7"
            stroke={accent}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="29" cy="7" r="2.8" fill={accent} />
          <path
            d="M3 26H29"
            stroke="currentColor"
            strokeOpacity="0.22"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      )}
      {kind === "compass" && (
        <svg width={size * 0.64} height={size * 0.64} viewBox="0 0 32 32" fill="none">
          <circle cx="16" cy="16" r="12" stroke={accent} strokeWidth="2" strokeOpacity="0.45" />
          <path d="M16 4V7M16 25V28M4 16H7M25 16H28" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1.6" strokeLinecap="round" />
          <polygon points="21,11 17.5,17.5 11,21 14.5,14.5" fill={accent} />
          <circle cx="16" cy="16" r="1.8" fill="var(--surface-solid)" />
        </svg>
      )}
      {kind === "scale" && (
        <svg width={size * 0.64} height={size * 0.64} viewBox="0 0 32 32" fill="none">
          <path d="M16 6V26M11 26H21M7 12H25" stroke="currentColor" strokeOpacity="0.55" strokeWidth="2" strokeLinecap="round" />
          <path d="M7 12L4 19H10L7 12Z" fill={accent} fillOpacity="0.85" />
          <path d="M25 12L22 19H28L25 12Z" fill={accent} fillOpacity="0.45" />
          <circle cx="16" cy="6" r="2.2" fill={accent} />
        </svg>
      )}
      {kind === "shield" && (
        <svg width={size * 0.64} height={size * 0.64} viewBox="0 0 32 32" fill="none">
          <path
            d="M16 4L26 8V15.5C26 21.8 21.7 26.2 16 28C10.3 26.2 6 21.8 6 15.5V8L16 4Z"
            fill={accent}
            fillOpacity="0.2"
            stroke={accent}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path d="M12 16L14.8 19L20.5 13" stroke={accent} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  );
}

function MoodGaugeIllustration({ mood }: { mood: BriefingMood }) {
  const pct = Math.max(0, Math.min(100, Number(mood.greenPct || 50)));
  const angleDeg = -90 + (pct / 100) * 180;
  const toneColor =
    mood.tone === "bullish"
      ? "var(--success)"
      : mood.tone === "cautious"
      ? "var(--error)"
      : "var(--warning)";

  return (
    <div className="vip-mood-gauge" aria-label={`Market mood: ${mood.label}, ${Math.round(pct)}% green`}>
      <svg width="112" height="66" viewBox="0 0 112 66" fill="none" aria-hidden="true">
        <path
          d="M12 56 A44 44 0 0 1 42 15"
          stroke="var(--error)"
          strokeOpacity="0.55"
          strokeWidth="9"
          strokeLinecap="round"
        />
        <path
          d="M46 13.5 A44 44 0 0 1 66 13.5"
          stroke="var(--warning)"
          strokeOpacity="0.55"
          strokeWidth="9"
          strokeLinecap="round"
        />
        <path
          d="M70 15 A44 44 0 0 1 100 56"
          stroke="var(--success)"
          strokeOpacity="0.7"
          strokeWidth="9"
          strokeLinecap="round"
        />
        <g transform={`rotate(${angleDeg.toFixed(1)} 56 56)`}>
          <line x1="56" y1="56" x2="56" y2="20" stroke="var(--ink)" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="56" cy="56" r="5" fill={toneColor} stroke="var(--surface-solid)" strokeWidth="2" />
        </g>
      </svg>
      <div className="vip-mood-gauge-caption">
        <strong style={{ color: toneColor }}>{mood.label}</strong>
        <span className="text-secondary mono">{Math.round(pct)}% up (24h)</span>
      </div>
    </div>
  );
}

function buildFallbackFromLegacyPayload(payload: any, fallbackSummary?: string): AiBriefingData | null {
  if (!payload && !fallbackSummary) return null;
  if (payload?.aiBriefing && typeof payload.aiBriefing === "object") {
    return payload.aiBriefing as AiBriefingData;
  }
  const topCrypto = Array.isArray(payload?.topCrypto) ? payload.topCrypto : [];
  const topStocks = Array.isArray(payload?.topStocks) ? payload.topStocks : [];
  const topStrategies = Array.isArray(payload?.topStrategies) ? payload.topStrategies : [];
  if (!topCrypto.length && !topStocks.length && !topStrategies.length && !fallbackSummary) return null;

  const all = [...topCrypto, ...topStocks];
  const greenCount = all.filter((x: any) => Number(x.change24h || 0) > 0).length;
  const redCount = all.filter((x: any) => Number(x.change24h || 0) < 0).length;
  const trackedCount = all.length;
  const greenPct = trackedCount > 0 ? Math.round((greenCount / trackedCount) * 100) : 0;
  const redPct = trackedCount > 0 ? Math.round((redCount / trackedCount) * 100) : 0;
  const avgChangePct = trackedCount > 0
    ? all.reduce((s: number, x: any) => s + Number(x.change24h || 0), 0) / trackedCount
    : 0;
  const tone = greenPct >= 60 ? "bullish" : greenPct <= 35 && trackedCount > 0 ? "cautious" : "mixed";

  return {
    generatedAt: payload?.generatedAt,
    headline: "Weekly Snapshot in Plain English",
    eli5Summary: fallbackSummary || "Recorded live snapshots from Wave's tracked crypto, U.S. stocks, and active signal copiers.",
    mood: trackedCount
      ? {
          label: tone === "bullish" ? "Mostly Green" : tone === "cautious" ? "Mostly Red" : "Mixed Market",
          tone,
          greenPct,
          redPct,
          greenCount,
          redCount,
          flatCount: Math.max(0, trackedCount - greenCount - redCount),
          trackedCount,
          avgChangePct: Number(avgChangePct.toFixed(2)),
        }
      : undefined,
    charts: {
      cryptoBarData: topCrypto.map((c: any) => ({ symbol: c.symbol, price: Number(c.price || 0), change24h: Number(c.change24h || 0) })),
      stockBarData: topStocks.map((s: any) => ({ symbol: s.symbol, price: Number(s.price || 0), change24h: Number(s.change24h || 0) })),
      breadthData: trackedCount
        ? [
            { name: "Up (24h)", value: greenCount, colorKey: "up" },
            { name: "Down (24h)", value: redCount, colorKey: "down" },
            ...(trackedCount - greenCount - redCount > 0 ? [{ name: "Flat", value: trackedCount - greenCount - redCount, colorKey: "flat" }] : []),
          ]
        : [],
      strategyActivity: topStrategies.map((st: any) => ({
        name: st.name,
        followers: Number(st.followerCount || 0),
        trades: Number(st.tradeCount || 0),
        riskLevel: st.riskLevel || "Balanced",
      })),
    },
    provider: "snapshot",
    disclaimer: "Data reflects live Wave price snapshots and recorded activity counts only. Past market movement does not guarantee future results.",
  };
}

export function VipBriefingVisualCard({
  subject,
  tierScope,
  createdAt,
  summary,
  payload,
  compact = false,
}: {
  subject: string;
  tierScope?: string;
  createdAt?: string | null;
  summary?: string;
  payload?: any;
  compact?: boolean;
}) {
  const briefing = useMemo(
    () => buildFallbackFromLegacyPayload(payload, summary),
    [payload, summary]
  );
  const [barTab, setBarTab] = useState<"crypto" | "stocks">("crypto");
  const [showTools, setShowTools] = useState(false);

  if (!briefing) {
    return (
      <article className="vip-digest-item">
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
          <b style={{ color: "var(--ink)" }}>{subject}</b>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <span className="status-pill status-pill-ok">{tierScope === "lifetime" ? "Lifetime" : "All VIP"}</span>
            {createdAt && <span className="text-secondary mono" style={{ fontSize: 11.5 }}>{new Date(createdAt).toLocaleDateString()}</span>}
          </div>
        </div>
        {summary && <p className="text-secondary" style={{ fontSize: 13, lineHeight: 1.55, whiteSpace: "pre-line", margin: 0 }}>{summary}</p>}
      </article>
    );
  }

  const cryptoBars = briefing.charts?.cryptoBarData || [];
  const stockBars = briefing.charts?.stockBarData || [];
  const activeBars = barTab === "crypto"
    ? (cryptoBars.length ? cryptoBars : stockBars)
    : (stockBars.length ? stockBars : cryptoBars);
  const breadthData = (briefing.charts?.breadthData || []).filter((b) => Number(b.value) > 0);
  const strategyActivity = briefing.charts?.strategyActivity || [];
  const sparkEntries = Object.entries(briefing.charts?.sparklines || {}).filter(([, pts]) => Array.isArray(pts) && pts.length >= 2);
  const takeaways = briefing.keyTakeaways || [];
  const toolsUsed = briefing.toolsUsed || [];
  const mood = briefing.mood;

  const pieColor = (colorKey?: string, name?: string) => {
    const key = (colorKey || name || "").toLowerCase();
    if (key.includes("up") || key.includes("green")) return "var(--success)";
    if (key.includes("down") || key.includes("red")) return "var(--error)";
    return "var(--ink-3)";
  };

  return (
    <article className="vip-visual-card">
      <div className="vip-visual-head">
        <div style={{ display: "flex", flexDirection: "column", gap: 6, minInlineSize: 0, flex: "1 1 240px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <span className="status-pill status-pill-ok">{tierScope === "lifetime" ? "Lifetime" : "All VIP"}</span>
            {briefing.provider && (
              <span className="meta-tag">
                <ObservatoryIcons.Sparkles size={11} aria-hidden="true" />
                <span>{briefing.provider === "gemini" ? "Gemini AI Briefing" : "AI Tool Summary"}</span>
              </span>
            )}
            {createdAt && (
              <span className="text-secondary mono" style={{ fontSize: 11.5 }}>
                {new Date(createdAt).toLocaleDateString()}
              </span>
            )}
          </div>
          <h3 className="vip-visual-title">{briefing.headline || subject}</h3>
          <p className="vip-visual-eli5">{briefing.eli5Summary || briefing.answer || summary}</p>
        </div>
        {mood && <MoodGaugeIllustration mood={mood} />}
      </div>

      {takeaways.length > 0 && !compact && (
        <div className="vip-takeaway-grid">
          {takeaways.map((tk, idx) => (
            <div key={`${tk.title}-${idx}`} className="vip-takeaway-card">
              <BriefingIllustration
                kind={tk.illustration || (tk.category === "risk" ? "shield" : tk.category === "copiers" ? "scale" : tk.category === "crypto" ? "wave" : "compass")}
                tone={tk.category === "risk" ? (mood?.tone || "mixed") : "bullish"}
                size={38}
              />
              <div style={{ minInlineSize: 0 }}>
                <div className="vip-takeaway-title">{tk.title}</div>
                <p className="vip-takeaway-text">{tk.plainText}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {(activeBars.length > 0 || breadthData.length > 0) && (
        <div className={`vip-charts-grid ${compact ? "is-compact" : ""}`}>
          {activeBars.length > 0 && (
            <div className="vip-chart-panel">
              <div className="vip-chart-head">
                <span className="vip-chart-label">24h Movers (%)</span>
                {cryptoBars.length > 0 && stockBars.length > 0 && (
                  <div className="seg-tabs" role="tablist" aria-label="Mover asset type">
                    <button
                      type="button"
                      role="tab"
                      className={`seg-tab ${barTab === "crypto" ? "active" : ""}`}
                      aria-selected={barTab === "crypto"}
                      onClick={() => setBarTab("crypto")}
                    >
                      Crypto
                    </button>
                    <button
                      type="button"
                      role="tab"
                      className={`seg-tab ${barTab === "stocks" ? "active" : ""}`}
                      aria-selected={barTab === "stocks"}
                      onClick={() => setBarTab("stocks")}
                    >
                      U.S. Stocks
                    </button>
                  </div>
                )}
              </div>
              <div className="vip-chart-canvas">
                <ResponsiveContainer width="100%" height={compact ? 175 : 210} minWidth={0}>
                  <BarChart data={activeBars} layout="vertical" margin={{ top: 4, right: 20, left: 4, bottom: 4 }}>
                    <XAxis
                      type="number"
                      tick={{ fill: "var(--chart-axis)", fontSize: 11, fontFamily: "var(--font-mono)" }}
                      tickFormatter={(v) => `${Number(v).toFixed(0)}%`}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="symbol"
                      width={52}
                      tick={{ fill: "var(--ink)", fontSize: 11.5, fontWeight: 700, fontFamily: "var(--font-mono)" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReferenceLine x={0} stroke="var(--chart-zero)" />
                    <Tooltip
                      cursor={{ fill: "var(--bg-muted)", opacity: 0.4 }}
                      contentStyle={{
                        background: "var(--surface-solid)",
                        border: "1px solid var(--border-strong)",
                        borderRadius: "var(--radius-sm)",
                        color: "var(--ink)",
                        fontSize: 12,
                      }}
                      formatter={(value: any, _name: any, item: any) => [
                        `${formatSigned(Number(value))} (${formatPriceShort(Number(item?.payload?.price || 0))})`,
                        "24h Move",
                      ]}
                    />
                    <Bar dataKey="change24h" radius={[4, 4, 4, 4]} maxBarSize={20}>
                      {activeBars.map((entry, idx) => (
                        <Cell
                          key={`${entry.symbol}-${idx}`}
                          fill={Number(entry.change24h) >= 0 ? "var(--success)" : "var(--error)"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {breadthData.length > 0 && !compact && (
            <div className="vip-chart-panel">
              <div className="vip-chart-head">
                <span className="vip-chart-label">Market Breadth</span>
                <span className="meta-tag">{mood?.trackedCount || 0} Assets</span>
              </div>
              <div className="vip-chart-canvas vip-donut-wrap">
                <ResponsiveContainer width="100%" height={180} minWidth={0}>
                  <PieChart>
                    <Pie
                      data={breadthData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={70}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {breadthData.map((entry, idx) => (
                        <Cell key={`${entry.name}-${idx}`} fill={pieColor(entry.colorKey, entry.name)} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: "var(--surface-solid)",
                        border: "1px solid var(--border-strong)",
                        borderRadius: "var(--radius-sm)",
                        color: "var(--ink)",
                        fontSize: 12,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="vip-donut-legend">
                  {breadthData.map((b) => (
                    <span key={b.name} className="vip-legend-item">
                      <span className="vip-legend-dot" style={{ backgroundColor: pieColor(b.colorKey, b.name) }} />
                      <span>{b.name}: <strong className="mono">{b.value}</strong></span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {sparkEntries.length > 0 && !compact && (
        <div className="vip-spark-grid">
          {sparkEntries.slice(0, 4).map(([sym, pts]) => {
            const first = Number(pts[0]?.price || 0);
            const last = Number(pts[pts.length - 1]?.price || 0);
            const deltaPct = first > 0 ? ((last - first) / first) * 100 : 0;
            const up = deltaPct >= 0;
            const stroke = up ? "var(--success)" : "var(--error)";
            return (
              <div key={sym} className="vip-spark-card">
                <div className="vip-spark-head">
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <AssetIcon symbol={sym} size={22} assetType={COINS[sym] ? "crypto" : "stock"} />
                    <span className="mono" style={{ fontWeight: 700, fontSize: 12.5, color: "var(--ink)" }}>{sym}</span>
                  </div>
                  <span className={`mono ${up ? "positive" : "negative"}`} style={{ fontSize: 11.5, fontWeight: 700 }}>
                    {formatSigned(deltaPct)}
                  </span>
                </div>
                <div style={{ inlineSize: "100%", blockSize: 52 }}>
                  <ResponsiveContainer width="100%" height={52} minWidth={0}>
                    <AreaChart data={pts} margin={{ top: 4, right: 2, left: 2, bottom: 2 }}>
                      <YAxis hide domain={["dataMin", "dataMax"]} />
                      <Area
                        type="monotone"
                        dataKey="price"
                        stroke={stroke}
                        strokeWidth={2}
                        fill={stroke}
                        fillOpacity={0.14}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <div className="text-secondary mono" style={{ fontSize: 11.5 }}>{formatPriceShort(last)}</div>
              </div>
            );
          })}
        </div>
      )}

      {strategyActivity.length > 0 && !compact && (
        <div className="vip-chart-panel">
          <div className="vip-chart-head">
            <span className="vip-chart-label">Active Signal Copiers</span>
            <span className="meta-tag">Copiers &amp; Trades</span>
          </div>
          <div className="vip-chart-canvas">
            <ResponsiveContainer width="100%" height={180} minWidth={0}>
              <BarChart data={strategyActivity} margin={{ top: 6, right: 12, left: 0, bottom: 4 }}>
                <XAxis
                  dataKey="name"
                  tick={{ fill: "var(--chart-axis)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  width={34}
                  tick={{ fill: "var(--chart-axis)", fontSize: 11, fontFamily: "var(--font-mono)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    background: "var(--surface-solid)",
                    border: "1px solid var(--border-strong)",
                    borderRadius: "var(--radius-sm)",
                    color: "var(--ink)",
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="followers" name="Active Copiers" fill="var(--success)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="trades" name="Logged Trades" fill="var(--ink-2)" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="vip-visual-foot">
        <span className="text-secondary" style={{ fontSize: 11.5, lineHeight: 1.45 }}>
          {briefing.disclaimer || "Data reflects live Wave price snapshots and recorded activity counts only."}
        </span>
        {toolsUsed.length > 0 && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-expanded={showTools}
            onClick={() => setShowTools((v) => !v)}
          >
            <ObservatoryIcons.Activity size={13} aria-hidden="true" />
            <span>{showTools ? "Hide" : "Tools Used"} ({toolsUsed.length})</span>
          </button>
        )}
      </div>

      {showTools && toolsUsed.length > 0 && (
        <div className="vip-tools-list">
          {toolsUsed.map((tool, idx) => (
            <div key={`${tool.name}-${idx}`} className="vip-tool-chip">
              <span className="mono" style={{ fontWeight: 700, color: "var(--accent-text)" }}>{tool.name}</span>
              <span className="text-secondary">{tool.summary}</span>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

const BRIEFING_QUICK_PROMPTS = [
  { mode: "simplify", label: "Explain simpler", question: "Explain this week's market in very simple everyday English." },
  { mode: "movers", label: "Biggest movers", question: "Which crypto coins and U.S. stocks moved the most in the last 24 hours?" },
  { mode: "copiers", label: "Active copiers", question: "Which signal copiers are most active right now?" },
  { mode: "risk", label: "Market mood & risk", question: "How risky does the market look right now based on live breadth?" },
] as const;

export function VipBriefingAssistant({
  endpoint,
  tierScope = "all",
  title = "Ask Briefing AI",
  subtitle = "Uses live market, history, and strategy tools to simplify briefings with graphs.",
}: {
  endpoint: "/account/vip/ask" | "/admin/vip/ask";
  tierScope?: "all" | "lifetime";
  title?: string;
  subtitle?: string;
}) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AiBriefingData | null>(null);

  const runPrompt = async (mode: string, text: string) => {
    setBusy(true);
    setError("");
    try {
      const data = await api.post(endpoint, { mode, question: text, tierScope });
      setResult(data as AiBriefingData);
    } catch (err: any) {
      setError(err?.message || "Could not generate briefing right now.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="surface-panel vip-ai-box">
      <div className="panel-header" style={{ flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <BriefingIllustration kind="compass" tone="bullish" size={38} />
          <div>
            <h2 className="panel-title">{title}</h2>
            <p className="text-secondary" style={{ fontSize: 12.5, margin: "2px 0 0" }}>{subtitle}</p>
          </div>
        </div>
        <span className="meta-tag">
          <ObservatoryIcons.Sparkles size={11} aria-hidden="true" />
          <span>Live Tools Ready</span>
        </span>
      </div>

      <div className="vip-ai-chips">
        {BRIEFING_QUICK_PROMPTS.map((chip) => (
          <button
            key={chip.mode}
            type="button"
            className="filter-chip"
            disabled={busy}
            onClick={() => {
              setQuestion(chip.question);
              void runPrompt(chip.mode, chip.question);
            }}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <form
        className="vip-ai-form"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = question.trim();
          if (!trimmed) return;
          void runPrompt("custom", trimmed);
        }}
      >
        <input
          type="text"
          className="input"
          placeholder="Ask about BTC, NVDA, market mood, or active signal copiers..."
          aria-label="Ask the market briefing AI"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={busy}
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !question.trim()}>
          <ObservatoryIcons.Sparkles size={14} aria-hidden="true" />
          <span>{busy ? "Analyzing..." : "Generate Visual"}</span>
        </button>
      </form>

      {error && (
        <div className="wave-alert wave-alert-err" role="alert">
          <ObservatoryIcons.AlertTriangle size={15} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <VipBriefingVisualCard
          subject={result.headline || "AI Market Briefing"}
          tierScope={result.tierScope || tierScope}
          createdAt={result.generatedAt}
          summary={result.eli5Summary || result.answer}
          payload={{ aiBriefing: result }}
        />
      )}
    </section>
  );
}
