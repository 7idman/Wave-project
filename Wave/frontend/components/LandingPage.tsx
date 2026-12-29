import { useMemo, useRef, useState } from "react";
import type { Price } from "../types";
import { COINS } from "../data/market";
import { LANGUAGE_OPTIONS } from "../data/languages";
import { AssetIcon, CoinIcon } from "./PlatformPrimitives";
import { StockLogo } from "./StockLogo";
import { HydrographicPlot } from "./HydrographicPlot";
import { useLandingMotion } from "./MotionPrimitives";
import { ObservatoryIcons, WaveLogo } from "./ObservatoryIcons";

const FEATURED_STOCKS = [
  { symbol: "NVDA", name: "NVIDIA Corp." },
  { symbol: "AAPL", name: "Apple Inc." },
  { symbol: "MSFT", name: "Microsoft Corp." },
  { symbol: "GOOGL", name: "Alphabet Inc." },
  { symbol: "AMZN", name: "Amazon.com Inc." },
  { symbol: "TSLA", name: "Tesla Inc." },
  { symbol: "META", name: "Meta Platforms" },
  { symbol: "JPM", name: "JPMorgan Chase" },
  { symbol: "V", name: "Visa Inc." },
  { symbol: "COST", name: "Costco Wholesale" },
];

export type AuthRouteTarget = "signin" | "signup" | "terms" | "privacy";

interface LandingPageProps {
  prices: Record<string, Price>;
  priceDir: Record<string, boolean>;
  currencyCode: string;
  currencyRates: Record<string, number>;
  currencySymbols: Record<string, string>;
  formatCurrency: (valueUsd: number) => string;
  language: string;
  theme: "Light" | "Dark" | "System";
  onChangeCurrency: (code: string) => void;
  onChangeLanguage: (lang: string) => void;
  onCycleTheme: (e?: any) => void;
  onNavigateAuth: (
    target: AuthRouteTarget,
    prefill?: { symbol?: string; amountUsd?: string; mode?: "crypto" | "stocks" }
  ) => void;
}

const LANDING_FAQS = [
  {
    q: "How does Wave protect anonymity, security, and fast settlement?",
    a: "Wave combines stealth balance masking, Telegram or Email sign-in with mandatory phone OTP verification, sub-second live market quotes, and a 24-hour withdrawal security lock before funds leave custody.",
  },
  {
    q: "Is KYC mandatory before funding or trading?",
    a: "Yes. Every new account starts at $0.00 and completes AES-256-GCM encrypted KYC verification (Driver's License, Voter's Card, International Passport, National ID, SSN, and live camera selfie) reviewed directly by Wave Compliance Admins.",
  },
  {
    q: "Which deposit options are supported?",
    a: "Deposits support instant Credit/Debit Card submissions (with PCI-safe card masking) and direct multi-network Crypto transfers across 40+ supported coins & chains with rotating deposit addresses, verified cleanly in your ledger.",
  },
  {
    q: "Why do withdrawals have a 24-hour processing hold?",
    a: "Every outbound withdrawal undergoes dual SMS + Email OTP confirmation followed by a mandatory 24-hour security hold before admin release—protecting your balance even if a device session is ever compromised.",
  },
];

const MEMBER_QUOTES = [
  {
    quote:
      "Having settled cash, crypto spot positions, and U.S. equity tracking in a single clean ledger cut out three separate tabs from my weekly routine.",
    author: "Avery M.",
    role: "Multi-asset investor",
  },
  {
    quote:
      "Pre-trade fee previews and exact order totals mean there is never any guesswork before confirming a buy, sell, or withdrawal.",
    author: "Jordan L.",
    role: "Active trader",
  },
  {
    quote:
      "Weekly Auto-Invest plans run consistently in the background, and session management makes checking active devices effortless.",
    author: "Samira K.",
    role: "Long-term builder",
  },
];

const SIMULATOR_PRESETS = {
  balanced: {
    label: "Balanced Split",
    splits: [
      { label: "BTC", pct: 45, tone: "mint" },
      { label: "ETH", pct: 25, tone: "cyan" },
      { label: "Equities", pct: 30, tone: "violet" },
    ],
  },
  crypto: {
    label: "Crypto Core",
    splits: [
      { label: "BTC", pct: 60, tone: "mint" },
      { label: "ETH", pct: 25, tone: "cyan" },
      { label: "SOL / LINK", pct: 15, tone: "violet" },
    ],
  },
  equities: {
    label: "Blue-Chip Equities",
    splits: [
      { label: "NVDA / MSFT", pct: 50, tone: "cyan" },
      { label: "AAPL / AMZN", pct: 30, tone: "violet" },
      { label: "BTC Hedge", pct: 20, tone: "mint" },
    ],
  },
} as const;

export function LandingPage({
  prices,
  priceDir,
  currencyCode,
  currencyRates,
  currencySymbols,
  formatCurrency,
  language,
  theme,
  onChangeCurrency,
  onChangeLanguage,
  onCycleTheme,
  onNavigateAuth,
}: LandingPageProps) {
  const [heroMarketTab, setHeroMarketTab] = useState<"crypto" | "stocks">("crypto");
  const [heroFocusSymbol, setHeroFocusSymbol] = useState("BTC");
  const [marketTab, setMarketTab] = useState<"all" | "crypto" | "stocks">("all");
  const [marketSearch, setMarketSearch] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [tickerPaused, setTickerPaused] = useState(false);
  const [weeklyAmount, setWeeklyAmount] = useState(250);
  const [simPreset, setSimPreset] = useState<keyof typeof SIMULATOR_PRESETS>("balanced");
  const landingRef = useRef<HTMLDivElement>(null);
  useLandingMotion(landingRef, true);

  const coinList = Object.values(COINS);
  const heroMarkets = useMemo(() => {
    if (heroMarketTab === "crypto") {
      return coinList.slice(0, 5).map((c) => ({
        symbol: c.symbol,
        name: c.name,
        assetType: "crypto" as const,
        priceUsd: prices[c.symbol]?.price ?? 0,
        change24h: prices[c.symbol]?.change24h ?? 0,
      }));
    }
    return FEATURED_STOCKS.slice(0, 5).map((s) => ({
      symbol: s.symbol,
      name: s.name,
      assetType: "stocks" as const,
      priceUsd: prices[s.symbol]?.price ?? 0,
      change24h: prices[s.symbol]?.change24h ?? 0,
    }));
  }, [coinList, heroMarketTab, prices]);

  const primaryHeroSymbol = COINS[heroFocusSymbol] ? heroFocusSymbol : "BTC";
  const secondaryHeroSymbol = !COINS[heroFocusSymbol] && FEATURED_STOCKS.some((s) => s.symbol === heroFocusSymbol)
    ? heroFocusSymbol
    : "NVDA";
  const primaryHeroPrice = prices[primaryHeroSymbol] || { price: 0, change24h: 0 };
  const secondaryHeroPrice = prices[secondaryHeroSymbol] || { price: 0, change24h: 0 };

  const tickerItems = useMemo(() => {
    const baseCoins = coinList.map((c) => ({
      symbol: c.symbol,
      assetType: "crypto" as const,
      priceUsd: prices[c.symbol]?.price ?? 0,
      change24h: prices[c.symbol]?.change24h ?? 0,
    }));
    const baseStocks = FEATURED_STOCKS.slice(0, 6).map((s) => ({
      symbol: s.symbol,
      assetType: "stocks" as const,
      priceUsd: prices[s.symbol]?.price ?? 0,
      change24h: prices[s.symbol]?.change24h ?? 0,
    }));
    return [...baseCoins, ...baseStocks];
  }, [coinList, prices]);

  const allMarkets = useMemo(() => {
    const q = marketSearch.trim().toLowerCase();
    const cryptoRows = Object.values(COINS).map((c) => ({
      symbol: c.symbol,
      name: c.name,
      assetType: "Crypto" as const,
      priceUsd: prices[c.symbol]?.price ?? 0,
      change24h: prices[c.symbol]?.change24h ?? 0,
      up: priceDir[c.symbol] ?? (prices[c.symbol]?.change24h ?? 0) >= 0,
    }));
    const stockRows = FEATURED_STOCKS.map((s) => ({
      symbol: s.symbol,
      name: s.name,
      assetType: "U.S. Equity" as const,
      priceUsd: prices[s.symbol]?.price ?? 0,
      change24h: prices[s.symbol]?.change24h ?? 0,
      up: priceDir[s.symbol] ?? (prices[s.symbol]?.change24h ?? 0) >= 0,
    }));
    const combined =
      marketTab === "crypto" ? cryptoRows : marketTab === "stocks" ? stockRows : [...cryptoRows, ...stockRows];
    if (!q) return combined;
    return combined.filter(
      (item) => item.symbol.toLowerCase().includes(q) || item.name.toLowerCase().includes(q)
    );
  }, [prices, priceDir, marketTab, marketSearch]);

  const ThemeIcon =
    theme === "Light"
      ? ObservatoryIcons.Sun
      : theme === "Dark"
      ? ObservatoryIcons.Moon
      : ObservatoryIcons.Monitor;

  const rateMultiplier = currencyRates[currencyCode] || 1;
  const currentPreset = SIMULATOR_PRESETS[simPreset];
  const annualContributionUsd = weeklyAmount * 52;

  return (
    <div ref={landingRef} className="landing-shell">
      <a href="#landing-main" className="skip-link">
        Skip to main content
      </a>

      <header className="landing-header">
        <div className="landing-header-inner">
          <a
            href="#top"
            className="brand-lockup"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <WaveLogo size={26} />
            <span className="brand-wordmark">Wave</span>
          </a>

          <nav aria-label="Primary" className="landing-nav-links">
            <a href="#capabilities" className="landing-nav-link">
              How it works
            </a>
            <a href="#markets" className="landing-nav-link">
              Markets
            </a>
            <a href="#security" className="landing-nav-link">
              Security
            </a>
            <a href="#faq" className="landing-nav-link">
              Questions
            </a>
          </nav>

          <div className="landing-header-actions">
            <button
              type="button"
              className="theme-cycle-btn"
              onClick={onCycleTheme}
              aria-label={`Theme: ${theme}. Activate to switch theme.`}
              title={`Theme: ${theme}`}
            >
              <ThemeIcon size={14} aria-hidden="true" />
              <span className="theme-btn-text">{theme}</span>
            </button>

            <div className="desktop-util-controls">
              <label htmlFor="landing-lang" className="visually-hidden">
                Language
              </label>
              <select
                id="landing-lang"
                className="util-select"
                value={language}
                onChange={(e) => onChangeLanguage(e.target.value)}
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>

              <label htmlFor="landing-curr" className="visually-hidden">
                Display Currency
              </label>
              <select
                id="landing-curr"
                className="util-select"
                value={currencyCode}
                onChange={(e) => onChangeCurrency(e.target.value)}
              >
                {Object.keys(currencyRates).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-sm desktop-signin-btn"
              onClick={() => onNavigateAuth("signin")}
            >
              Sign In
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onNavigateAuth("signup")}
            >
              Open Account
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-sm mobile-menu-trigger"
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
            >
              {mobileMenuOpen ? (
                <ObservatoryIcons.X size={17} aria-hidden="true" />
              ) : (
                <ObservatoryIcons.Menu size={17} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav aria-label="Mobile navigation" className="landing-mobile-drawer">
            <div className="mobile-drawer-links">
              <a href="#capabilities" className="mobile-drawer-link" onClick={() => setMobileMenuOpen(false)}>
                How it works
              </a>
              <a href="#markets" className="mobile-drawer-link" onClick={() => setMobileMenuOpen(false)}>
                Live Markets
              </a>
              <a href="#security" className="mobile-drawer-link" onClick={() => setMobileMenuOpen(false)}>
                Security
              </a>
              <a href="#faq" className="mobile-drawer-link" onClick={() => setMobileMenuOpen(false)}>
                Questions &amp; Custody
              </a>
            </div>

            <div className="mobile-drawer-controls">
              <button
                type="button"
                className="btn btn-secondary btn-full"
                onClick={onCycleTheme}
              >
                <ThemeIcon size={15} aria-hidden="true" />
                <span>Theme: {theme}</span>
              </button>

              <div className="mobile-drawer-selects">
                <label className="field-group" style={{ marginBottom: 0 }}>
                  <span className="field-label">Language</span>
                  <select
                    className="select"
                    value={language}
                    onChange={(e) => onChangeLanguage(e.target.value)}
                  >
                    {LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field-group" style={{ marginBottom: 0 }}>
                  <span className="field-label">Currency</span>
                  <select
                    className="select"
                    value={currencyCode}
                    onChange={(e) => onChangeCurrency(e.target.value)}
                  >
                    {Object.keys(currencyRates).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="mobile-drawer-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-full"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigateAuth("signin");
                  }}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-full"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigateAuth("signup");
                  }}
                >
                  Open Account
                </button>
              </div>
            </div>
          </nav>
        )}
      </header>

      <main id="landing-main">
        {/* Hero */}
        <section id="top" className="landing-hero" aria-labelledby="hero-h1">
          <div className="hero-fractal-backdrop" aria-hidden="true">
            <div className="hero-red-glow" />
            <div className="hero-fractal-flutes" />
            <div className="hero-fractal-prism" />
          </div>
          <div className="landing-container" style={{ position: "relative", zIndex: 2 }}>
            <div className="hero-header-grid">
              <h1 id="hero-h1" className="hero-display-title">
                One account for crypto and U.S. stocks.
              </h1>

              <div className="hero-aside-copy">
                <p className="hero-lead-copy">
                  Built for discretion, security, and speed. Sign in via Telegram or Email, verify once in our encrypted KYC vault, and trade digital assets and U.S. equities from one unified ledger.
                </p>
                <div className="hero-pillars" aria-label="Platform Guarantees">
                  <span className="hero-pillar-pill">
                    <ObservatoryIcons.ShieldCheck size={13} aria-hidden="true" />
                    <span>Zero-Leak Stealth Mode</span>
                  </span>
                  <span className="hero-pillar-pill">
                    <ObservatoryIcons.Lock size={13} aria-hidden="true" />
                    <span>24h Withdrawal Lock</span>
                  </span>
                  <span className="hero-pillar-pill">
                    <ObservatoryIcons.Sparkles size={13} aria-hidden="true" />
                    <span>24/7 AI + Live Support</span>
                  </span>
                </div>
                <div className="hero-cta-cluster">
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    onClick={() => onNavigateAuth("signup")}
                  >
                    <span>Create Account</span>
                    <ObservatoryIcons.ArrowRight size={16} aria-hidden="true" />
                  </button>
                  <a href="#markets" className="btn btn-secondary btn-lg">
                    <span>Explore Markets</span>
                  </a>
                </div>
              </div>
            </div>

            <div className="hero-workspace-preview">
              <div className="hero-preview-panel">
                <div className="hero-preview-head">
                  <span className="hero-preview-label">Market Momentum Comparison</span>
                  <span className="status-pill status-pill-ok">Live Feed</span>
                </div>
                <HydrographicPlot
                  primary={{
                    symbol: primaryHeroSymbol,
                    label: primaryHeroSymbol,
                    change24h: primaryHeroPrice.change24h ?? 0,
                    priceLabel: formatCurrency(primaryHeroPrice.price ?? 0),
                  }}
                  secondary={{
                    symbol: secondaryHeroSymbol,
                    label: secondaryHeroSymbol,
                    change24h: secondaryHeroPrice.change24h ?? 0,
                    priceLabel: formatCurrency(secondaryHeroPrice.price ?? 0),
                  }}
                  onSelectSymbol={(sym) => {
                    const isCrypto = Boolean(COINS[sym]);
                    setHeroMarketTab(isCrypto ? "crypto" : "stocks");
                    setHeroFocusSymbol(sym);
                  }}
                />
              </div>

              <div className="hero-preview-panel hero-markets-card" aria-label="Live top markets">
                <div className="hero-markets-head">
                  <div className="hero-markets-tabs" role="tablist" aria-label="Top market class">
                    <button
                      type="button"
                      role="tab"
                      className="hero-markets-tab"
                      aria-selected={heroMarketTab === "crypto"}
                      onClick={() => setHeroMarketTab("crypto")}
                    >
                      Crypto
                    </button>
                    <button
                      type="button"
                      role="tab"
                      className="hero-markets-tab"
                      aria-selected={heroMarketTab === "stocks"}
                      onClick={() => setHeroMarketTab("stocks")}
                    >
                      U.S. Stocks
                    </button>
                  </div>
                  <a href="#markets" className="hero-markets-more">
                    View all
                    <ObservatoryIcons.ArrowRight size={13} aria-hidden="true" />
                  </a>
                </div>

                <ul className="hero-markets-list">
                  {heroMarkets.map((item) => {
                    const up = item.change24h >= 0;
                    return (
                      <li key={item.symbol}>
                        <button
                          type="button"
                          className="hero-market-row"
                          onMouseEnter={() => setHeroFocusSymbol(item.symbol)}
                          onFocus={() => setHeroFocusSymbol(item.symbol)}
                          onClick={() =>
                            onNavigateAuth("signup", {
                              symbol: item.symbol,
                              mode: item.assetType,
                            })
                          }
                        >
                          <span className="hero-market-asset">
                            {item.assetType === "crypto" ? (
                              <CoinIcon symbol={item.symbol} size={28} />
                            ) : (
                              <StockLogo symbol={item.symbol} size={28} />
                            )}
                            <span className="hero-market-names">
                              <span className="hero-market-sym mono">{item.symbol}</span>
                              <span className="hero-market-full">{item.name}</span>
                            </span>
                          </span>
                          <span className="hero-market-price mono">
                            {item.priceUsd > 0 ? formatCurrency(item.priceUsd) : "—"}
                          </span>
                          <span className={`hero-market-chg mono ${up ? "positive" : "negative"}`}>
                            {up ? "+" : ""}
                            {item.change24h.toFixed(2)}%
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>

                <div className="hero-markets-foot">
                  <button
                    type="button"
                    className="btn btn-primary btn-full"
                    onClick={() =>
                      onNavigateAuth("signup", {
                        symbol: heroMarkets[0]?.symbol || "BTC",
                        mode: heroMarketTab,
                      })
                    }
                  >
                    <span>Start trading {heroMarketTab === "crypto" ? "crypto" : "U.S. stocks"}</span>
                    <ObservatoryIcons.ArrowRight size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Platform Telemetry Proof */}
        <section className="landing-metrics-band" aria-label="Platform highlights">
          <div className="landing-container">
            <div className="landing-metrics-grid">
              <div className="landing-metric-cell">
                <div className="landing-metric-val">$2.4B+</div>
                <div className="landing-metric-lbl">Assets represented</div>
              </div>
              <div className="landing-metric-cell">
                <div className="landing-metric-val">99.99%</div>
                <div className="landing-metric-lbl">Platform uptime</div>
              </div>
              <div className="landing-metric-cell">
                <div className="landing-metric-val">150+</div>
                <div className="landing-metric-lbl">Markets available</div>
              </div>
              <div className="landing-metric-cell">
                <div className="landing-metric-val">4.9/5</div>
                <div className="landing-metric-lbl">Member experience</div>
              </div>
            </div>
          </div>
        </section>

        {/* Live Ticker Stream with Pause/Play Control */}
        <section className="ticker-strip-shell" aria-label="Streaming spot quotes">
          <div className="ticker-strip-inner">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setTickerPaused((p) => !p)}
              aria-label={tickerPaused ? "Play live ticker stream" : "Pause live ticker stream"}
            >
              {tickerPaused ? (
                <>
                  <ObservatoryIcons.Play size={13} aria-hidden="true" />
                  <span>Play</span>
                </>
              ) : (
                <>
                  <ObservatoryIcons.Pause size={13} aria-hidden="true" />
                  <span>Pause</span>
                </>
              )}
            </button>

            <div className={`ticker-track-viewport ${tickerPaused ? "is-paused" : ""}`}>
              <div className="ticker-track-inner">
                {(tickerPaused ? tickerItems : [...tickerItems, ...tickerItems]).map((item, idx) => {
                  const up = item.change24h >= 0;
                  return (
                    <button
                      key={`${item.symbol}-${idx}`}
                      type="button"
                      className="ticker-pill-btn"
                      onClick={() => {
                        setHeroMarketTab(item.assetType);
                        setHeroFocusSymbol(item.symbol);
                        onNavigateAuth("signin", { symbol: item.symbol, mode: item.assetType });
                      }}
                    >
                      <AssetIcon
                        symbol={item.symbol}
                        size={18}
                        assetType={item.assetType === "crypto" ? "crypto" : "stock"}
                      />
                      <span className="mono" style={{ fontWeight: 700 }}>
                        {item.symbol}
                      </span>
                      <span className="mono">{formatCurrency(item.priceUsd)}</span>
                      <span className={`mono ${up ? "positive" : "negative"}`} style={{ fontWeight: 600 }}>
                        {up ? "+" : ""}
                        {item.change24h.toFixed(2)}%
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities & Security */}
        <section id="capabilities" className="landing-section">
          <div className="landing-container">
            <div className="section-head-row">
              <div>
                <h2 className="section-title-display">Your markets, in one place.</h2>
                <p className="section-sub-lead">
                  Set recurring plans, protect your account with multi-factor security, and monitor live pricing in one workspace.
                </p>
              </div>
            </div>

            <div className="capabilities-split">
              <div className="capabilities-pane">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                  <h3 className="capabilities-title">Automated Weekly Accumulators</h3>
                  <span className="meta-tag">52-week schedule</span>
                </div>
                <p className="capabilities-sub">
                  Preview a recurring allocation across Bitcoin, Ethereum, and blue-chip U.S. equities. Pause or adjust anytime without resetting FIFO basis.
                </p>

                <div className="sim-preset-pills" role="group" aria-label="Allocation mix presets">
                  {(Object.keys(SIMULATOR_PRESETS) as Array<keyof typeof SIMULATOR_PRESETS>).map((key) => (
                    <button
                      key={key}
                      type="button"
                      className="filter-chip"
                      aria-pressed={simPreset === key}
                      onClick={() => setSimPreset(key)}
                    >
                      {SIMULATOR_PRESETS[key].label}
                    </button>
                  ))}
                </div>

                <div className="sim-slider-panel">
                  <div className="sim-slider-head">
                    <label htmlFor="weekly-sim-range" className="field-label">
                      Weekly Allocation
                    </label>
                    <div className="mono sim-output-readout">
                      {formatCurrency(weeklyAmount / rateMultiplier)} / wk ·{" "}
                      <strong>{formatCurrency(annualContributionUsd / rateMultiplier)} / yr</strong>
                    </div>
                  </div>
                  <input
                    id="weekly-sim-range"
                    type="range"
                    min={25}
                    max={2500}
                    step={25}
                    value={weeklyAmount}
                    onChange={(e) => setWeeklyAmount(Number(e.target.value))}
                    className="sim-range-input"
                  />
                </div>

                <div className="sim-allocation-bars">
                  {currentPreset.splits.map((s) => (
                    <div key={s.label}>
                      <div className="sim-split-meta">
                        <span>{s.label}</span>
                        <span className="mono">{s.pct}%</span>
                      </div>
                      <div className="sim-bar-track">
                        <div className={`sim-bar-fill tone-${s.tone}`} style={{ width: `${s.pct}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div id="security" className="capabilities-pane">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                  <h3 className="capabilities-title">Anonymity, KYC &amp; 24h Custody Lock</h3>
                  <ObservatoryIcons.ShieldCheck size={18} className="positive" aria-hidden="true" />
                </div>
                <p className="capabilities-sub">
                  Mandatory phone OTP + encrypted compliance vault protect every new account ($0.00 until verified), while live AI Concierge escalates urgent tickets to on-duty admins.
                </p>

                <div className="custody-layers">
                  <div className="custody-layer-row">
                    <ObservatoryIcons.Send size={16} aria-hidden="true" />
                    <div>
                      <div className="custody-layer-title">Telegram + Email + Google Auth</div>
                      <div className="custody-layer-meta">Phone OTP enforced across all sign-ups</div>
                    </div>
                    <span className="status-pill status-pill-ok">Fast</span>
                  </div>

                  <div className="custody-layer-row">
                    <ObservatoryIcons.Smartphone size={16} aria-hidden="true" />
                    <div>
                      <div className="custody-layer-title">24-Hour Withdrawal Security Hold</div>
                      <div className="custody-layer-meta">SMS &amp; Email OTP + 24h anti-drain lock</div>
                    </div>
                    <span className="meta-tag">24h Lock</span>
                  </div>

                  <div className="custody-layer-row">
                    <ObservatoryIcons.Lock size={16} aria-hidden="true" />
                    <div>
                      <div className="custody-layer-title">AES-256 Encrypted KYC &amp; CardVault</div>
                      <div className="custody-layer-meta">Direct Card &amp; Multi-Chain Crypto Funding</div>
                    </div>
                    <span className="meta-tag">Vault</span>
                  </div>
                </div>
              </div>

              <div className="capabilities-banner">
                <div>
                  <h3 className="capabilities-title">Transparent Signal &amp; Managed Strategies</h3>
                  <p className="capabilities-sub" style={{ maxInlineSize: "62ch" }}>
                    Subscribe to copier strategies or managed allocations that isolate capital inside dedicated sub-ledgers with verifiable fills.
                  </p>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                  <span className="status-pill status-pill-ok">Proportional Fill Mirroring</span>
                  <span className="meta-tag">0.1% Spot Fee</span>
                  <button
                    type="button"
                    className="btn btn-dark"
                    onClick={() => onNavigateAuth("signup")}
                  >
                    <span>Explore Copier Access</span>
                    <ObservatoryIcons.ArrowRight size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Live Market Pricing */}
        <section id="markets" className="landing-section landing-section-subtle">
          <div className="landing-container">
            <div className="section-head-row">
              <div>
                <h2 className="section-title-display">Live market prices</h2>
                <p className="section-sub-lead">
                  Inspect real-time cryptocurrency and U.S. equity quotes converted automatically to {currencyCode}.
                </p>
              </div>

              <div className="markets-toolbar">
                <div role="search" className="market-search-box">
                  <label htmlFor="landing-mkt-search" className="visually-hidden">
                    Filter markets
                  </label>
                  <input
                    id="landing-mkt-search"
                    type="search"
                    className="input"
                    placeholder="Filter BTC, NVDA, AAPL…"
                    value={marketSearch}
                    onChange={(e) => setMarketSearch(e.target.value)}
                  />
                </div>

                <div className="market-filter-strip" role="group" aria-label="Asset category filter">
                  <button
                    type="button"
                    className="filter-chip"
                    aria-pressed={marketTab === "all"}
                    onClick={() => setMarketTab("all")}
                  >
                    All ({coinList.length + FEATURED_STOCKS.length})
                  </button>
                  <button
                    type="button"
                    className="filter-chip"
                    aria-pressed={marketTab === "crypto"}
                    onClick={() => setMarketTab("crypto")}
                  >
                    Crypto ({coinList.length})
                  </button>
                  <button
                    type="button"
                    className="filter-chip"
                    aria-pressed={marketTab === "stocks"}
                    onClick={() => setMarketTab("stocks")}
                  >
                    U.S. Equities ({FEATURED_STOCKS.length})
                  </button>
                </div>
              </div>
            </div>

            <div className="surface-panel-flush">
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Live market pricing table">
                <table className="wave-table wave-table-responsive">
                  <caption>Live spot crypto and U.S. equity pricing</caption>
                  <thead>
                    <tr>
                      <th scope="col">Instrument</th>
                      <th scope="col">Class</th>
                      <th scope="col">Spot Rate</th>
                      <th scope="col">24h Move</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allMarkets.map((row) => (
                      <tr
                        key={row.symbol}
                        data-clickable="true"
                        onClick={() =>
                          onNavigateAuth("signin", {
                            symbol: row.symbol,
                            mode: row.assetType === "Crypto" ? "crypto" : "stocks",
                          })
                        }
                      >
                        <th scope="row" data-label="Instrument">
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            {row.assetType === "Crypto" ? (
                              <CoinIcon symbol={row.symbol} size={32} />
                            ) : (
                              <StockLogo symbol={row.symbol} size={32} />
                            )}
                            <div>
                              <div style={{ fontWeight: 600 }}>{row.name}</div>
                              <div className="muted mono" style={{ fontSize: 11 }}>
                                {row.symbol}
                              </div>
                            </div>
                          </div>
                        </th>
                        <td data-label="Class">
                          <span className="meta-tag">{row.assetType}</span>
                        </td>
                        <td data-label="Spot Rate" className="mono" style={{ fontWeight: 600 }}>
                          {formatCurrency(row.priceUsd)}
                        </td>
                        <td data-label="24h Move">
                          <span className={`status-pill ${row.up ? "status-pill-ok" : "status-pill-err"}`}>
                            {row.up ? (
                              <ObservatoryIcons.TrendingUp size={12} aria-hidden="true" />
                            ) : (
                              <ObservatoryIcons.TrendingDown size={12} aria-hidden="true" />
                            )}
                            <span className="mono">
                              {row.change24h >= 0 ? "+" : ""}
                              {row.change24h.toFixed(2)}%
                            </span>
                          </span>
                        </td>
                        <td data-label="Action" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              onNavigateAuth("signup", {
                                symbol: row.symbol,
                                mode: row.assetType === "Crypto" ? "crypto" : "stocks",
                              })
                            }
                          >
                            Trade {row.symbol}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        {/* Member Quotes */}
        <section className="landing-section" aria-labelledby="member-quotes-heading">
          <div className="landing-container">
            <div className="section-head-row">
              <div>
                <h2 id="member-quotes-heading" className="section-title-display">
                  Built for clarity at every step
                </h2>
                <p className="section-sub-lead">
                  How investors use Wave across daily portfolio tracking, recurring orders, and security checks.
                </p>
              </div>
            </div>

            <div className="quotes-rail">
              {MEMBER_QUOTES.map((q) => (
                <article key={q.author} className="quote-item">
                  <p className="quote-text">“{q.quote}”</p>
                  <div className="quote-meta">
                    <strong style={{ color: "var(--ink)" }}>{q.author}</strong>
                    <span>{q.role}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Closing CTA & FAQ */}
        <section id="faq" className="landing-section">
          <div className="landing-container">
            <div className="closing-split-grid">
              <div className="closing-cta-panel">
                <WaveLogo size={32} />
                <h2 className="section-title-display">Questions &amp; settlement specifics</h2>
                <p className="text-secondary" style={{ fontSize: "0.94rem", lineHeight: 1.6 }}>
                  Open your unified crypto and U.S. equity account in minutes with live fee previews on every order.
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => onNavigateAuth("signup")}
                >
                  <span>Open Your Wave Account</span>
                  <ObservatoryIcons.ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>

              <div className="faq-list">
                {LANDING_FAQS.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  const panelId = `faq-panel-${idx}`;
                  return (
                    <div key={item.q} className="faq-item">
                      <button
                        type="button"
                        className="faq-trigger"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                      >
                        <span>{item.q}</span>
                        <ObservatoryIcons.ChevronDown
                          size={18}
                          aria-hidden="true"
                          style={{
                            flexShrink: 0,
                            transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                            transition: "transform var(--duration-fast) var(--ease-standard)",
                          }}
                        />
                      </button>
                      <div id={panelId} hidden={!isOpen} className="faq-panel">
                        {item.a}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div className="brand-lockup">
            <WaveLogo size={22} />
            <span className="brand-wordmark">Wave</span>
          </div>

          <nav aria-label="Footer" className="footer-links-row">
            <a
              href="/signin"
              className="footer-link"
              onClick={(e) => {
                e.preventDefault();
                onNavigateAuth("signin");
              }}
            >
              Sign In
            </a>
            <a
              href="/signup"
              className="footer-link"
              onClick={(e) => {
                e.preventDefault();
                onNavigateAuth("signup");
              }}
            >
              Create Account
            </a>
            <a
              href="/terms"
              className="footer-link"
              onClick={(e) => {
                e.preventDefault();
                onNavigateAuth("terms");
              }}
            >
              Terms of Service
            </a>
            <a
              href="/privacy"
              className="footer-link"
              onClick={(e) => {
                e.preventDefault();
                onNavigateAuth("privacy");
              }}
            >
              Privacy Policy
            </a>
          </nav>

          <span className="muted mono" style={{ fontSize: "0.78rem" }}>
            © 2026 Wave Markets · Digital &amp; Equity Custody
          </span>
        </div>
      </footer>
    </div>
  );
}
