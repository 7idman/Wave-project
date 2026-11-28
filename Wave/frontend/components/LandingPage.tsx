import { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import type { Price } from "../types";
import { COINS } from "../data/market";
import { LANGUAGE_OPTIONS } from "../data/languages";
import { CoinIcon } from "./PlatformPrimitives";
import { StockLogo } from "./StockLogo";
import { HydrographicPlot } from "./HydrographicPlot";
import { ObservatoryIcons, WaveLogo } from "./ObservatoryIcons";
import { Tilt3DSurface } from "./Tilt3DSurface";
import { WaveShaderCanvas } from "./WaveShaderCanvas";

if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
  gsap.registerPlugin(ScrollTrigger);
}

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
  onCycleTheme: () => void;
  onNavigateAuth: (
    target: AuthRouteTarget,
    prefill?: { symbol?: string; amountUsd?: string; mode?: "crypto" | "stocks" }
  ) => void;
}

const MEMBER_DISPATCHES = [
  {
    quote:
      "Having both crypto and stocks on one clear summary means I no longer juggle three tabs just to rebalance my week.",
    author: "Avery M.",
    role: "Multi-asset investor",
    tag: "UNIFIED LEDGER",
  },
  {
    quote:
      "The recurring plans just run. I set my weekly allocation once and barely have to open the app on busy weeks.",
    author: "Jordan L.",
    role: "Weekly auto-invest user",
    tag: "RECURRING SCHEDULE",
  },
  {
    quote:
      "Withdrawals lock until both authenticator and email codes clear — strict where it matters and fast everywhere else.",
    author: "Samira K.",
    role: "Verified security-tier member",
    tag: "3-FACTOR AUTH",
  },
];

const LANDING_FAQS = [
  {
    q: "How does Wave hold digital assets and U.S. equities on one ledger?",
    a: "Every funded Wave balance operates in settled account cash that routes orders across both cryptocurrency spot markets and fractional or whole U.S. equities with unified FIFO cost-basis tracking.",
  },
  {
    q: "Are recurring auto-invest plans and target alerts configurable?",
    a: "Yes. Choose weekly crypto or stock allocation schedules from $10 upward, pause or resume plans anytime, and attach automated price threshold alerts to any supported ticker.",
  },
  {
    q: "How are logins and withdrawals protected?",
    a: "Wave supports TOTP authenticator 2FA with single-use backup codes, adaptive risk-based OTP checks, device trust revocation per active browser session, and confirmation codes on withdrawals.",
  },
  {
    q: "Which languages and local display currencies are supported?",
    a: "You can switch across 20 languages (including full right-to-left Arabic layout) and 5 display currencies (USD, EUR, GBP, NGN, BTC) from both the navigation drawer and account settings.",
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
  const rootRef = useRef<HTMLDivElement>(null);
  const [calcMode, setCalcMode] = useState<"crypto" | "stocks">("crypto");
  const [calcAsset, setCalcAsset] = useState("BTC");
  const [calcAmount, setCalcAmount] = useState("1000.00");
  const [marketTab, setMarketTab] = useState<"all" | "crypto" | "stocks">("all");
  const [marketSearch, setMarketSearch] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [tickerPaused, setTickerPaused] = useState(false);
  const [activeSpotlight, setActiveSpotlight] = useState(0);
  const [weeklyAmount, setWeeklyAmount] = useState(250);
  const [simPreset, setSimPreset] = useState<keyof typeof SIMULATOR_PRESETS>("balanced");
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => setSystemDark(mq.matches);
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const effectiveTheme: "Light" | "Dark" =
    theme === "System" ? (systemDark ? "Dark" : "Light") : theme;

  const coinList = Object.values(COINS);
  const modeAssets = calcMode === "crypto" ? coinList : FEATURED_STOCKS;
  const activeCalcSymbol = modeAssets.some((a) => a.symbol === calcAsset)
    ? calcAsset
    : modeAssets[0]?.symbol || "BTC";

  const activeAssetPriceUsd =
    prices[activeCalcSymbol]?.price || (calcMode === "crypto" ? 67420.5 : 138.4);
  const rateMultiplier = currencyRates[currencyCode] || 1;
  const curSymbol = currencySymbols[currencyCode] || "$";
  const parsedInput = parseFloat(calcAmount.replace(/,/g, "")) || 0;
  const inputUsd = rateMultiplier > 0 ? parsedInput / rateMultiplier : parsedInput;
  const convertedQty = activeAssetPriceUsd > 0 ? inputUsd / activeAssetPriceUsd : 0;

  const primaryHeroSymbol = calcMode === "crypto" ? activeCalcSymbol : "BTC";
  const secondaryHeroSymbol = calcMode === "stocks" ? activeCalcSymbol : "NVDA";
  const primaryHeroPrice = prices[primaryHeroSymbol] || { price: 67420.5, change24h: 2.34 };
  const secondaryHeroPrice = prices[secondaryHeroSymbol] || { price: 138.4, change24h: 2.1 };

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

  // Lenis smooth scroll + GSAP ScrollTrigger choreography under reduced-motion guard
  useEffect(() => {
    const container = rootRef.current;
    if (!container || typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    gsap.registerPlugin(ScrollTrigger);

    const mm = gsap.matchMedia();
    let lenis: Lenis | null = null;
    let rafCallback: ((time: number) => void) | null = null;

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      lenis = new Lenis({
        duration: 1.0,
        easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
      });
      lenis.on("scroll", ScrollTrigger.update);
      rafCallback = (time: number) => {
        lenis?.raf(time * 1000);
      };
      gsap.ticker.add(rafCallback);
      gsap.ticker.lagSmoothing(0);

      const ctx = gsap.context(() => {
        gsap.from(".gsap-hero-reveal", {
          y: 22,
          rotationX: 5,
          transformPerspective: 1100,
          opacity: 0,
          duration: 0.62,
          stagger: 0.07,
          ease: "power3.out",
          clearProps: "transform,opacity",
        });

        gsap.utils.toArray<HTMLElement>(".gsap-scroll-plate").forEach((el, idx) => {
          gsap.from(el, {
            y: 24,
            rotationX: 5,
            transformPerspective: 1000,
            opacity: 0,
            duration: 0.55,
            delay: (idx % 3) * 0.05,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: {
              trigger: el,
              start: "top 88%",
              once: true,
            },
          });
        });
      }, container);

      return () => {
        ctx.revert();
      };
    });

    return () => {
      mm.revert();
      if (rafCallback) gsap.ticker.remove(rafCallback);
      lenis?.destroy();
    };
  }, []);

  const ThemeIcon =
    theme === "Light"
      ? ObservatoryIcons.Sun
      : theme === "Dark"
      ? ObservatoryIcons.Moon
      : ObservatoryIcons.Monitor;

  const currentPreset = SIMULATOR_PRESETS[simPreset];
  const annualContributionUsd = weeklyAmount * 52;

  return (
    <div ref={rootRef} className="landing-shell">
      <a href="#landing-main" className="skip-link">
        Skip to main content
      </a>

      {/* Floating Pill Dock Header — Clean Mobile-First Collapse */}
      <header className="spatial-header-wrap">
        <div className="spatial-pill-nav">
          <a
            href="#top"
            className="brand-lockup"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <WaveLogo size={28} />
            <span className="brand-wordmark">WAVE</span>
          </a>

          <nav aria-label="Primary" className="landing-nav-links">
            <a href="#bento" className="landing-nav-link">
              Bento Engine
            </a>
            <a href="#markets" className="landing-nav-link">
              Markets
            </a>
            <a href="#dispatches" className="landing-nav-link">
              Members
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
              <ThemeIcon size={15} aria-hidden="true" />
              <span className="theme-btn-text">{theme}</span>
            </button>

            <div className="desktop-util-controls">
              <label htmlFor="landing-lang" className="visually-hidden">
                Language
              </label>
              <select
                id="landing-lang"
                className="util-pill-select"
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
                className="util-pill-select"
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
              className="btn btn-primary btn-sm header-cta-pill"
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
                <ObservatoryIcons.X size={18} aria-hidden="true" />
              ) : (
                <ObservatoryIcons.Menu size={18} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav aria-label="Mobile navigation" className="landing-mobile-drawer">
            <div className="mobile-drawer-links">
              <a href="#bento" onClick={() => setMobileMenuOpen(false)}>
                Bento Engine
              </a>
              <a href="#markets" onClick={() => setMobileMenuOpen(false)}>
                Live Markets
              </a>
              <a href="#dispatches" onClick={() => setMobileMenuOpen(false)}>
                Member Dispatches
              </a>
              <a href="#faq" onClick={() => setMobileMenuOpen(false)}>
                Questions &amp; Custody
              </a>
            </div>

            <div className="mobile-drawer-controls">
              <button
                type="button"
                className="btn btn-secondary btn-full"
                onClick={onCycleTheme}
              >
                <ThemeIcon size={16} aria-hidden="true" />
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
        {/* Full-Bleed WebGL Kinetic Shader Stage + Asymmetric Bento Hero Constellation */}
        <section id="top" className="spatial-hero-stage" aria-labelledby="hero-h1">
          <WaveShaderCanvas theme={effectiveTheme} />
          <div className="hero-shader-scrim" aria-hidden="true" />

          <div className="spatial-hero-inner">
            <div className="hero-statement-bar gsap-hero-reveal">
              <h1 id="hero-h1" className="hero-display-title">
                Invest along every market tide.
              </h1>

              <div className="hero-statement-aside">
                <p className="hero-lead-copy">
                  Spot crypto and U.S. equities unified in one calibrated ledger — instant execution and multi-tier custody.
                </p>
                <div className="hero-cta-cluster">
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    onClick={() => onNavigateAuth("signup")}
                  >
                    <span>Start Investing</span>
                    <ObservatoryIcons.ArrowRight size={16} aria-hidden="true" />
                  </button>
                  <a href="#markets" className="btn btn-secondary btn-lg">
                    <span>Inspect Live Matrix</span>
                  </a>
                </div>
              </div>
            </div>

            {/* Asymmetric 3-Tile Interlocking Figma Hero Bento Trio */}
            <div className="hero-bento-trio">
              {/* Tile 1: 3D Harmonic Waveform Specimen */}
              <Tilt3DSurface className="bento-tile bento-waveform gsap-hero-reveal" intensity={3.2}>
                <span className="hero-3d-orbit-ring" aria-hidden="true" />
                <div className="bento-tile-head">
                  <span className="bento-title-sm">Dual-Market Harmonic Sweep</span>
                  <span className="status-pill status-pill-ok">Live Feed</span>
                </div>
                <HydrographicPlot
                  primary={{
                    symbol: primaryHeroSymbol,
                    label: primaryHeroSymbol,
                    change24h: primaryHeroPrice.change24h ?? 2.34,
                    priceLabel: formatCurrency(primaryHeroPrice.price ?? 67420.5),
                  }}
                  secondary={{
                    symbol: secondaryHeroSymbol,
                    label: secondaryHeroSymbol,
                    change24h: secondaryHeroPrice.change24h ?? 2.1,
                    priceLabel: formatCurrency(secondaryHeroPrice.price ?? 138.4),
                  }}
                  onSelectSymbol={(sym) => {
                    const isCrypto = Boolean(COINS[sym]);
                    setCalcMode(isCrypto ? "crypto" : "stocks");
                    setCalcAsset(sym);
                  }}
                />
              </Tilt3DSurface>

              {/* Tile 2: Instant Order Calculator Capsule */}
              <Tilt3DSurface className="bento-tile bento-order-ticket gsap-hero-reveal" intensity={4.5}>
                <h2 className="calc-heading">Instant Order Calculator</h2>

                <div className="calc-mode-tabs" role="tablist" aria-label="Market class">
                  <button
                    type="button"
                    role="tab"
                    className="calc-mode-tab"
                    aria-selected={calcMode === "crypto"}
                    onClick={() => {
                      setCalcMode("crypto");
                      setCalcAsset(coinList[0]?.symbol || "BTC");
                    }}
                  >
                    Buy Crypto
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className="calc-mode-tab"
                    aria-selected={calcMode === "stocks"}
                    onClick={() => {
                      setCalcMode("stocks");
                      setCalcAsset(FEATURED_STOCKS[0]?.symbol || "NVDA");
                    }}
                  >
                    U.S. Stocks
                  </button>
                </div>

                <div className="calc-field-row">
                  <label htmlFor="calc-fiat-amount" className="visually-hidden">
                    Order amount in {currencyCode}
                  </label>
                  <input
                    id="calc-fiat-amount"
                    type="text"
                    inputMode="decimal"
                    className="calc-amount-input"
                    value={calcAmount}
                    onChange={(e) => setCalcAmount(e.target.value)}
                    aria-label={`Amount in ${currencyCode}`}
                  />
                  <span className="calc-currency-tag">{currencyCode}</span>
                </div>

                <div className="calc-field-row">
                  <label htmlFor="calc-asset-picker" className="visually-hidden">
                    Select Asset
                  </label>
                  <select
                    id="calc-asset-picker"
                    className="calc-asset-select"
                    value={activeCalcSymbol}
                    onChange={(e) => setCalcAsset(e.target.value)}
                  >
                    {modeAssets.map((a) => {
                      const price = prices[a.symbol]?.price ?? 0;
                      return (
                        <option key={a.symbol} value={a.symbol}>
                          {a.symbol} • {formatCurrency(price)} ({a.name})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="calc-conversion-readout tilt-z-lift" aria-live="polite">
                  = {convertedQty.toFixed(calcMode === "crypto" ? 6 : 4)} {activeCalcSymbol}
                </div>

                <button
                  type="button"
                  className="btn btn-primary btn-full tilt-z-lift"
                  onClick={() =>
                    onNavigateAuth("signup", {
                      symbol: activeCalcSymbol,
                      amountUsd: calcAmount,
                      mode: calcMode,
                    })
                  }
                >
                  <span>Preview Order</span>
                  <ObservatoryIcons.ArrowRight size={16} aria-hidden="true" />
                </button>

                <p className="calc-footnote">
                  Settled cash execution · Quote scales in {curSymbol}
                  {currencyCode}
                </p>
              </Tilt3DSurface>

              {/* Tile 3: Stacked Telemetry Vault Column (Verbatim Platform Proof) */}
              <div className="bento-telemetry-stack gsap-hero-reveal">
                <Tilt3DSurface className="bento-tile bento-vault-monolith" intensity={4}>
                  <div className="telemetry-pair-grid">
                    <div>
                      <div className="telemetry-big-val">$2.4B+</div>
                      <div className="telemetry-lbl">Assets represented</div>
                    </div>
                    <div>
                      <div className="telemetry-big-val">99.99%</div>
                      <div className="telemetry-lbl">Platform uptime</div>
                    </div>
                  </div>
                  <div className="telemetry-spectrum-bar" aria-hidden="true" />
                </Tilt3DSurface>

                <Tilt3DSurface className="bento-tile bento-pulse-card" intensity={4}>
                  <div className="telemetry-pair-grid">
                    <div>
                      <div className="telemetry-big-val" style={{ color: "var(--ink)" }}>
                        150+
                      </div>
                      <div className="telemetry-lbl" style={{ color: "var(--ink-2)" }}>
                        Markets available
                      </div>
                    </div>
                    <div>
                      <div className="telemetry-big-val" style={{ color: "var(--ink)" }}>
                        4.9/5
                      </div>
                      <div className="telemetry-lbl" style={{ color: "var(--ink-2)" }}>
                        Member experience
                      </div>
                    </div>
                  </div>
                </Tilt3DSurface>
              </div>
            </div>
          </div>
        </section>

        {/* Kinetic Ticker Stream with WCAG 2.2.2 Pause Control */}
        <section className="ticker-marquee-shell" aria-label="Streaming spot quotes">
          <div className="ticker-marquee-controls">
            <button
              type="button"
              className="btn btn-secondary btn-sm ticker-pause-btn"
              onClick={() => setTickerPaused((p) => !p)}
              aria-label={tickerPaused ? "Play live ticker stream" : "Pause live ticker stream"}
            >
              {tickerPaused ? (
                <>
                  <ObservatoryIcons.Sparkles size={14} aria-hidden="true" />
                  <span>Play</span>
                </>
              ) : (
                <>
                  <ObservatoryIcons.Clock size={14} aria-hidden="true" />
                  <span>Pause</span>
                </>
              )}
            </button>
          </div>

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
                      setCalcMode(item.assetType);
                      setCalcAsset(item.symbol);
                      onNavigateAuth("signin", { symbol: item.symbol, mode: item.assetType });
                    }}
                  >
                    <span className="mono" style={{ fontWeight: 700 }}>
                      {item.symbol}
                    </span>
                    <span className="mono">{formatCurrency(item.priceUsd)}</span>
                    <span className={`mono ${up ? "positive" : "negative"}`}>
                      {up ? "+" : ""}
                      {item.change24h.toFixed(2)}%
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 12-Column Asymmetric Figma Bento Architecture (Zero Equal-Box Clones) */}
        <section id="bento" className="spatial-section">
          <div className="section-head-row">
            <div>
              <h2 className="section-title-display">Engineered as one spatial balance sheet</h2>
              <p className="section-sub-lead">
                Weekly dollar-cost automation, multi-factor custody vaults, and audited copy strategies composed without fragmented tabs.
              </p>
            </div>
          </div>

          <div className="figma-bento-grid">
            {/* Bento 1 (7 Cols Desktop): Interactive Weekly Accumulator Simulator */}
            <Tilt3DSurface className="bento-tile bento-span-7 gsap-scroll-plate" intensity={3.2}>
              <div className="bento-tile-head">
                <div>
                  <h3 className="bento-card-title">Automated Weekly Accumulators</h3>
                  <p className="bento-card-sub">
                    Preview a recurring allocation across Bitcoin, Ethereum, and blue-chip U.S. equities. Pause or adjust without resetting FIFO basis.
                  </p>
                </div>
                <span className="plate-tag">52-WEEK CADENCE</span>
              </div>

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
                  <div key={s.label} className="sim-split-row">
                    <div className="sim-split-meta">
                      <span>{s.label}</span>
                      <span className="mono">{s.pct}%</span>
                    </div>
                    <div className="sim-bar-track">
                      <div
                        className={`sim-bar-fill tone-${s.tone}`}
                        style={{ width: `${s.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Tilt3DSurface>

            {/* Bento 2 (5 Cols Desktop): Tall 3-Factor Custody Architecture Stack */}
            <Tilt3DSurface className="bento-tile bento-span-5 bento-custody-stack gsap-scroll-plate" intensity={4.2}>
              <div className="bento-tile-head">
                <h3 className="bento-card-title">Three-Factor Custody Architecture</h3>
                <ObservatoryIcons.ShieldCheck size={20} className="positive" aria-hidden="true" />
              </div>
              <p className="bento-card-sub">
                Authenticator TOTP, adaptive risk OTP, and per-session browser revocation stacked in hardware-style isolation.
              </p>

              <div className="custody-layers">
                <div className="custody-layer-card">
                  <ObservatoryIcons.KeyRound size={16} aria-hidden="true" />
                  <div>
                    <div className="custody-layer-title">Authenticator TOTP + Backup Keys</div>
                    <div className="custody-layer-meta">Single-use recovery hashes enforced</div>
                  </div>
                  <span className="status-pill status-pill-ok">Active</span>
                </div>

                <div className="custody-layer-card">
                  <ObservatoryIcons.Smartphone size={16} aria-hidden="true" />
                  <div>
                    <div className="custody-layer-title">Verified SMS &amp; Email Withdrawal Lock</div>
                    <div className="custody-layer-meta">Dual out-of-band confirmation before sweep</div>
                  </div>
                  <span className="plate-tag">2-STEP</span>
                </div>

                <div className="custody-layer-card">
                  <ObservatoryIcons.Monitor size={16} aria-hidden="true" />
                  <div>
                    <div className="custody-layer-title">Trusted Browser Session Revocation</div>
                    <div className="custody-layer-meta">Terminate any active session in one click</div>
                  </div>
                  <span className="plate-tag">LIVE</span>
                </div>
              </div>
            </Tilt3DSurface>

            {/* Bento 3 (12 Cols Panoramic Capsule): Signal Copier & Managed Strategies */}
            <Tilt3DSurface className="bento-tile bento-span-12 bento-panoramic gsap-scroll-plate" intensity={2.4}>
              <div className="panoramic-content">
                <h3 className="bento-card-title">Transparent Signal &amp; Managed Strategies</h3>
                <p className="bento-card-sub" style={{ maxInlineSize: "62ch" }}>
                  Subscribe to audited copier strategies or managed allocations that isolate capital inside dedicated sub-ledgers with verifiable fills.
                </p>
              </div>
              <div className="panoramic-actions">
                <div className="panoramic-chips">
                  <span className="status-pill status-pill-ok">Proportional Fill Mirroring</span>
                  <span className="plate-tag">Dedicated Sub-Ledger</span>
                  <span className="plate-tag">0.1% Spot Fee</span>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onNavigateAuth("signup")}
                >
                  <span>Explore Copier Access</span>
                  <ObservatoryIcons.ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>
            </Tilt3DSurface>
          </div>
        </section>

        {/* Container-Queried Live Markets Matrix */}
        <section id="markets" className="spatial-section">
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
                      <span className="plate-tag">{row.assetType}</span>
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
        </section>

        {/* Interactive Focus Spotlight Wall for Member Dispatches */}
        <section id="dispatches" className="spatial-section">
          <div className="section-head-row">
            <div>
              <h2 className="section-title-display">Dispatches from active members</h2>
              <p className="section-sub-lead">Select any dispatch panel to inspect full member notes across multi-asset, recurring, and 3FA custody flows.</p>
            </div>
          </div>

          <div className="spotlight-rail">
            {MEMBER_DISPATCHES.map((item, idx) => {
              const isActive = activeSpotlight === idx;
              return (
                <button
                  key={item.author}
                  type="button"
                  className={`spotlight-card gsap-scroll-plate ${isActive ? "is-active" : ""}`}
                  aria-pressed={isActive}
                  onMouseEnter={() => setActiveSpotlight(idx)}
                  onFocus={() => setActiveSpotlight(idx)}
                  onClick={() => setActiveSpotlight(idx)}
                >
                  <div className="spotlight-card-top">
                    <span className="plate-tag">{item.tag}</span>
                    <ObservatoryIcons.CheckCircle2 size={16} className="positive" aria-hidden="true" />
                  </div>
                  <blockquote className="spotlight-quote">“{item.quote}”</blockquote>
                  <div className="quote-author-line">
                    <div>
                      <strong style={{ color: "var(--ink)", display: "block" }}>{item.author}</strong>
                      <span className="muted" style={{ fontSize: "0.78rem" }}>
                        {item.role}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Asymmetric Split Closing Monolith + Disclosures */}
        <section id="faq" className="spatial-section">
          <div className="closing-split-grid">
            <Tilt3DSurface className="bento-tile bento-vault-monolith closing-cta-monolith" intensity={3.8}>
              <div className="closing-logo-halo" aria-hidden="true">
                <WaveLogo size={42} />
              </div>
              <h2 className="section-title-display" style={{ color: "var(--ledger-ink)", marginTop: 12 }}>
                Questions &amp; settlement specifics
              </h2>
              <p style={{ color: "var(--ledger-muted)", fontSize: "0.95rem", maxInlineSize: "38ch" }}>
                Open your unified crypto and equity account in minutes with live fee previews on every order.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-lg"
                style={{ alignSelf: "flex-start", marginTop: 8 }}
                onClick={() => onNavigateAuth("signup")}
              >
                <span>Open Your Wave Account</span>
                <ObservatoryIcons.ArrowRight size={16} aria-hidden="true" />
              </button>
            </Tilt3DSurface>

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
                          transition: "transform 160ms var(--ease-observatory)",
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
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div className="brand-lockup">
            <WaveLogo size={24} />
            <span className="brand-wordmark" style={{ fontSize: "1.02rem" }}>
              WAVE
            </span>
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
