import { useMemo, useRef, useState } from "react";
import type { Price } from "../types";
import { COINS } from "../data/market";
import { LANGUAGE_OPTIONS } from "../data/languages";
import { AssetIcon, CoinIcon } from "./PlatformPrimitives";
import { StockLogo } from "./StockLogo";
import { HydrographicPlot } from "./HydrographicPlot";
import { useLandingMotion } from "./MotionPrimitives";
import { ObservatoryIcons, WaveLogo } from "./ObservatoryIcons";
import { AmbientLiveBackdrop } from "./AmbientLiveBackdrop";

// Populate with verified regulatory registrations and audit certificate IDs once issued.
export const VERIFIED_REGULATORY_LICENSES: Array<{
  issuer: string;
  licenseName: string;
  registrationId: string;
  jurisdiction: string;
  url?: string;
}> = [];

const SECURITY_STANDARDS = [
  {
    name: "Cloudflare Edge & Turnstile",
    badge: "Active",
    badgeKind: "ok" as const,
    detail: "Bot defense, encrypted edge routing, and challenge protection guarding sign-in and account creation.",
    icon: "Globe" as const,
  },
  {
    name: "TLS 1.3 & AES-256 Storage",
    badge: "Active",
    badgeKind: "ok" as const,
    detail: "Encrypted data in transit and encrypted vault storage protecting sensitive identity verification files.",
    icon: "Lock" as const,
  },
  {
    name: "Live KYC, AML & Phone OTP",
    badge: "Active",
    badgeKind: "ok" as const,
    detail: "Multi-step identity checks combining government ID review, phone verification, and live camera gesture checks.",
    icon: "ShieldCheck" as const,
  },
  {
    name: "PCI-DSS Handling Practices",
    badge: "Alignment",
    badgeKind: "meta" as const,
    detail: "Card security codes (CVV) are discarded immediately and full card numbers are never kept in plaintext.",
    icon: "FileCheck2" as const,
  },
  {
    name: "SOC 2 Security Controls",
    badge: "Framework",
    badgeKind: "meta" as const,
    detail: "Role-based staff permissions, full admin audit logs, and 24-hour withdrawal review holds across sensitive actions.",
    icon: "Shield" as const,
  },
  {
    name: "ISO/IEC 27001 Principles",
    badge: "Framework",
    badgeKind: "meta" as const,
    detail: "Session device controls, TOTP two-factor authentication, backup codes, and least-privilege secret handling.",
    icon: "CheckCircle2" as const,
  },
];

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
    q: "How does Wave keep my account and funds safe?",
    a: "Wave protects every sign-in with email, Telegram, or Google plus phone verification, lets you hide your balances with one tap, and adds a 24-hour safety pause before withdrawals leave your account.",
  },
  {
    q: "Do I need to verify my identity before trading?",
    a: "Yes. New accounts start at $0.00 until you complete a quick, private ID check with a selfie. Our team reviews submissions promptly so you can fund and trade right away.",
  },
  {
    q: "How can I add money to my account?",
    a: "You can fund with a debit or credit card or send crypto across 40+ supported coins and networks. Your balance and fee preview update clearly before every order.",
  },
  {
    q: "Why do withdrawals take 24 hours to release?",
    a: "Every withdrawal is confirmed by both SMS and email, then held for 24 hours before release. That gives you time to stop any transfer if your phone or laptop is ever lost.",
  },
];

const MEMBER_QUOTES = [
  {
    quote:
      "Seeing my cash, crypto, and U.S. stocks together in one clean place saved me from juggling three separate apps every week.",
    author: "Avery M.",
    role: "Multi-asset investor",
    avatar: "/assets/avatars/avery.png",
  },
  {
    quote:
      "Clear fee previews and exact order totals mean there is never any surprise before I confirm a buy, sell, or withdrawal.",
    author: "Jordan L.",
    role: "Active trader",
    avatar: "/assets/avatars/jordan.png",
  },
  {
    quote:
      "Weekly recurring buys run smoothly in the background, and checking my signed-in devices takes two seconds.",
    author: "Samira K.",
    role: "Long-term builder",
    avatar: "/assets/avatars/samira.png",
  },
];

const SIMULATOR_PRESETS = {
  balanced: {
    label: "Balanced Split",
    splits: [
      { label: "BTC", pct: 45, tone: "mint" },
      { label: "ETH", pct: 25, tone: "cyan" },
      { label: "Stocks", pct: 30, tone: "violet" },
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
    label: "U.S. Stocks",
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
      assetType: "U.S. Stock" as const,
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
      <AmbientLiveBackdrop />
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
              FAQ
            </a>
          </nav>

          <div className="landing-header-actions">
            <button
              type="button"
              className="theme-cycle-btn"
              onClick={onCycleTheme}
              aria-label={`Theme: ${theme}. Activate to switch theme.`}
              title={`Switch theme (${theme})`}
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
                FAQ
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
        {/* Hero - classic fluted layout with above-the-fold live chart and markets */}
        <section id="top" className="landing-hero" aria-labelledby="hero-h1">
          <div className="hero-fractal-backdrop" aria-hidden="true">
            <div className="hero-red-glow" />
            <div className="hero-fractal-flutes" />
            <div className="hero-fractal-prism" />
          </div>
          <div className="landing-container" style={{ position: "relative", zIndex: 2 }}>
            <div className="hero-header-grid">
              <div className="hero-title-col">
                <h1 id="hero-h1" className="hero-display-title">
                  One account for crypto and U.S. stocks.
                </h1>
              </div>

              <div className="hero-aside-copy">
                <p className="hero-lead-copy">
                  Buy, track, and grow your money in one clean app. Quick sign-up, clear fees on every order, and round-the-clock support.
                </p>
                <div className="hero-pillars" aria-label="Platform highlights">
                  <span className="hero-pillar-pill">
                    <ObservatoryIcons.ShieldCheck size={13} aria-hidden="true" />
                    <span>Private balances</span>
                  </span>
                  <span className="hero-pillar-pill">
                    <ObservatoryIcons.Lock size={13} aria-hidden="true" />
                    <span>24h withdrawal pause</span>
                  </span>
                  <span className="hero-pillar-pill">
                    <ObservatoryIcons.Sparkles size={13} aria-hidden="true" />
                    <span>24/7 live support</span>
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
                  <span className="hero-preview-label">Live Performance Comparison</span>
                  <span className="status-pill status-pill-ok">
                    <span className="live-pulse-dot" aria-hidden="true" />
                    <span>Live Feed</span>
                  </span>
                </div>
                <HydrographicPlot
                  primary={{
                    symbol: primaryHeroSymbol,
                    label: primaryHeroSymbol,
                    price: primaryHeroPrice.price ?? 0,
                    change24h: primaryHeroPrice.change24h ?? 0,
                    priceLabel: primaryHeroPrice.price > 0 ? formatCurrency(primaryHeroPrice.price) : "--",
                  }}
                  secondary={{
                    symbol: secondaryHeroSymbol,
                    label: secondaryHeroSymbol,
                    price: secondaryHeroPrice.price ?? 0,
                    change24h: secondaryHeroPrice.change24h ?? 0,
                    priceLabel: secondaryHeroPrice.price > 0 ? formatCurrency(secondaryHeroPrice.price) : "--",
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
                    const hasPrice = item.priceUsd > 0;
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
                              <span className="hero-market-sym">{item.symbol}</span>
                              <span className="hero-market-full">{item.name}</span>
                            </span>
                          </span>
                          <span className="hero-market-price tabular-nums">
                            {hasPrice ? formatCurrency(item.priceUsd) : "--"}
                          </span>
                          <span className={`hero-market-chg tabular-nums ${up ? "positive" : "negative"}`}>
                            {hasPrice ? `${up ? "+" : ""}${item.change24h.toFixed(2)}%` : "--"}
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

        {/* Platform Highlights */}
        <section className="landing-metrics-band" aria-label="Platform highlights">
          <div className="landing-container">
            <div className="landing-metrics-grid">
              <div className="landing-metric-cell">
                <div className="landing-metric-val tabular-nums">$2.4B+</div>
                <div className="landing-metric-lbl">Assets tracked</div>
              </div>
              <div className="landing-metric-cell">
                <div className="landing-metric-val tabular-nums">99.99%</div>
                <div className="landing-metric-lbl">Platform uptime</div>
              </div>
              <div className="landing-metric-cell">
                <div className="landing-metric-val tabular-nums">150+</div>
                <div className="landing-metric-lbl">Supported markets</div>
              </div>
              <div className="landing-metric-cell">
                <div className="landing-metric-val tabular-nums">4.9/5</div>
                <div className="landing-metric-lbl">Member rating</div>
              </div>
            </div>
          </div>
        </section>

        {/* Live Continuous Ticker Strip (no pause button) */}
        <section className="ticker-strip-shell" aria-label="Live market quotes">
          <div className="ticker-strip-inner">
            <div className="ticker-track-viewport">
              <div className="ticker-track-inner">
                {[...tickerItems, ...tickerItems].map((item, idx) => {
                  const up = item.change24h >= 0;
                  const hasPrice = item.priceUsd > 0;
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
                      <span style={{ fontWeight: 700 }}>{item.symbol}</span>
                      <span className="tabular-nums">{hasPrice ? formatCurrency(item.priceUsd) : "--"}</span>
                      {hasPrice && (
                        <span className={`tabular-nums ${up ? "positive" : "negative"}`} style={{ fontWeight: 600 }}>
                          {up ? "+" : ""}
                          {item.change24h.toFixed(2)}%
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities & Protection */}
        <section id="capabilities" className="landing-section">
          <div className="landing-container">
            <div className="section-head-row">
              <div>
                <h2 className="section-title-display">Your money, clearly organized.</h2>
                <p className="section-sub-lead">
                  Invest on autopilot, keep your account safe, and follow live prices without clutter.
                </p>
              </div>
            </div>

            <div className="capabilities-split">
              <div className="capabilities-pane">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                  <h3 className="capabilities-title">Recurring Weekly Plans</h3>
                  <span className="meta-tag">Flexible schedule</span>
                </div>
                <p className="capabilities-sub">
                  Build your portfolio automatically across Bitcoin, Ethereum, and top U.S. companies. Adjust or cancel anytime.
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
                      Weekly Contribution
                    </label>
                    <div className="sim-output-readout tabular-nums">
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
                        <span className="tabular-nums">{s.pct}%</span>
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
                  <h3 className="capabilities-title">Built-in Account Protection</h3>
                  <ObservatoryIcons.ShieldCheck size={18} className="positive" aria-hidden="true" />
                </div>
                <p className="capabilities-sub">
                  Every account is protected with phone verification, private ID review, and live customer support whenever you need help.
                </p>

                <div className="custody-layers">
                  <div className="custody-layer-row">
                    <ObservatoryIcons.Send size={16} aria-hidden="true" />
                    <div>
                      <div className="custody-layer-title">Easy, Secure Sign-In</div>
                      <div className="custody-layer-meta">Sign in with Email or Telegram</div>
                    </div>
                    <span className="status-pill status-pill-ok">Protected</span>
                  </div>

                  <div className="custody-layer-row">
                    <ObservatoryIcons.Smartphone size={16} aria-hidden="true" />
                    <div>
                      <div className="custody-layer-title">24-Hour Withdrawal Pause</div>
                      <div className="custody-layer-meta">Extra time to review every outbound transfer</div>
                    </div>
                    <span className="meta-tag">24h Safety</span>
                  </div>

                  <div className="custody-layer-row">
                    <ObservatoryIcons.Lock size={16} aria-hidden="true" />
                    <div>
                      <div className="custody-layer-title">Simple Deposits &amp; Privacy</div>
                      <div className="custody-layer-meta">Fund with card or crypto, hide balances anytime</div>
                    </div>
                    <span className="meta-tag">Private</span>
                  </div>
                </div>
              </div>

              <div className="capabilities-banner">
                <div>
                  <h3 className="capabilities-title">Follow Proven Strategies</h3>
                  <p className="capabilities-sub" style={{ maxInlineSize: "62ch" }}>
                    Mirror experienced portfolios with dedicated balances and clear performance history on every position.
                  </p>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                  <span className="status-pill status-pill-ok">Auto-Mirroring</span>
                  <span className="meta-tag">0.1% Trading Fee</span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onNavigateAuth("signup")}
                  >
                    <span>Explore Strategies</span>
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
                  Track crypto and top U.S. stocks live in {currencyCode}.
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
                    placeholder="Search BTC, NVDA, AAPL…"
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
                    U.S. Stocks ({FEATURED_STOCKS.length})
                  </button>
                </div>
              </div>
            </div>

            <div className="surface-panel-flush">
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Live market pricing table">
                <table className="wave-table wave-table-responsive">
                  <caption>Live crypto and U.S. stock prices</caption>
                  <thead>
                    <tr>
                      <th scope="col">Asset</th>
                      <th scope="col">Type</th>
                      <th scope="col">Price</th>
                      <th scope="col">24h Change</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allMarkets.map((row) => {
                      const hasPrice = row.priceUsd > 0;
                      return (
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
                          <th scope="row" data-label="Asset">
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                              {row.assetType === "Crypto" ? (
                                <CoinIcon symbol={row.symbol} size={32} />
                              ) : (
                                <StockLogo symbol={row.symbol} size={32} />
                              )}
                              <div>
                                <div style={{ fontWeight: 600, color: "var(--ink)" }}>{row.name}</div>
                                <div className="muted" style={{ fontSize: 12 }}>
                                  {row.symbol}
                                </div>
                              </div>
                            </div>
                          </th>
                          <td data-label="Type">
                            <span className="meta-tag">{row.assetType}</span>
                          </td>
                          <td data-label="Price" className="tabular-nums" style={{ fontWeight: 600 }}>
                            {hasPrice ? formatCurrency(row.priceUsd) : "--"}
                          </td>
                          <td data-label="24h Change">
                            {hasPrice ? (
                              <span className={`status-pill ${row.up ? "status-pill-ok" : "status-pill-err"}`}>
                                {row.up ? (
                                  <ObservatoryIcons.TrendingUp size={12} aria-hidden="true" />
                                ) : (
                                  <ObservatoryIcons.TrendingDown size={12} aria-hidden="true" />
                                )}
                                <span className="tabular-nums">
                                  {row.change24h >= 0 ? "+" : ""}
                                  {row.change24h.toFixed(2)}%
                                </span>
                              </span>
                            ) : (
                              <span className="muted">--</span>
                            )}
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
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        {/* Member Quotes with real studio portraits */}
        <section className="landing-section" aria-labelledby="member-quotes-heading">
          <div className="landing-container">
            <div className="section-head-row">
              <div>
                <h2 id="member-quotes-heading" className="section-title-display">
                  Built for clarity at every step
                </h2>
                <p className="section-sub-lead">
                  How members use Wave for everyday investing, live tracking, and peace of mind.
                </p>
              </div>
            </div>

            <div className="quotes-rail">
              {MEMBER_QUOTES.map((q) => (
                <article key={q.author} className="quote-item">
                  <p className="quote-text">“{q.quote}”</p>
                  <div className="quote-meta">
                    <div className="quote-author-row">
                      <img
                        src={q.avatar}
                        alt={q.author}
                        className="quote-avatar"
                        width={40}
                        height={40}
                        loading="lazy"
                        decoding="async"
                      />
                      <div className="quote-author-info">
                        <strong style={{ color: "var(--ink)" }}>{q.author}</strong>
                        <span>{q.role}</span>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Security Standards & Compliance Readiness */}
        <section id="certifications" className="landing-section landing-section-subtle" aria-labelledby="certs-heading">
          <div className="landing-container">
            <div className="section-head-row">
              <div>
                <h2 id="certs-heading" className="section-title-display">
                  Security standards &amp; compliance
                </h2>
                <p className="section-sub-lead">
                  Active technical protections and industry security frameworks safeguarding every Wave account.
                </p>
              </div>
            </div>

            <div className="cert-grid">
              {SECURITY_STANDARDS.map((item) => {
                const Icon = ObservatoryIcons[item.icon];
                return (
                  <article key={item.name} className="cert-card">
                    <div className="cert-card-head">
                      <span className="cert-icon-wrap" aria-hidden="true">
                        <Icon size={18} />
                      </span>
                      <span className={item.badgeKind === "ok" ? "status-pill status-pill-ok" : "meta-tag"}>
                        {item.badge}
                      </span>
                    </div>
                    <h3 className="cert-card-title">{item.name}</h3>
                    <p className="cert-card-desc">{item.detail}</p>
                  </article>
                );
              })}
            </div>

            {VERIFIED_REGULATORY_LICENSES.length > 0 && (
              <div className="cert-verified-row" aria-label="Verified regulatory registrations">
                {VERIFIED_REGULATORY_LICENSES.map((lic) => (
                  <div key={`${lic.issuer}-${lic.registrationId}`} className="cert-license-pill">
                    <ObservatoryIcons.ShieldCheck size={15} className="positive" aria-hidden="true" />
                    <span>
                      <strong>{lic.issuer}</strong> {lic.licenseName} ({lic.jurisdiction}) ID: {lic.registrationId}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <p className="cert-footnote">
              Wave enforces the active security controls listed above and aligns platform operations with widely recognized industry standards. Third-party audit certificates and regional regulatory license numbers will be published here with verifiable IDs once issued.
            </p>
          </div>
        </section>

        {/* Closing CTA & FAQ */}
        <section id="faq" className="landing-section">
          <div className="landing-container">
            <div className="closing-split-grid">
              <div className="closing-cta-panel">
                <WaveLogo size={32} />
                <h2 className="section-title-display">Common questions</h2>
                <p className="text-secondary" style={{ fontSize: "0.95rem", lineHeight: 1.6 }}>
                  Everything you need to know about funding, safety, and trading on Wave.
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

          <span className="muted" style={{ fontSize: "0.8rem" }}>
            © 2026 Wave Markets
          </span>
        </div>
      </footer>
    </div>
  );
}
