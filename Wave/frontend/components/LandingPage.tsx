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
  formatCurrency: (usdValue: number) => string;
  language: string;
  theme: "Light" | "Dark" | "System";
  onChangeCurrency: (next: string) => void;
  onChangeLanguage: (next: string) => void;
  onCycleTheme: () => void;
  onNavigateAuth: (
    route: AuthRouteTarget,
    prefill?: { symbol?: string; amountUsd?: string; mode?: "crypto" | "stocks" }
  ) => void;
}

const MEMBER_DISPATCHES = [
  {
    quote:
      "Having my long-term ETFs and Bitcoin on one clean ledger cut four spreadsheets out of my Sunday routine.",
    author: "Avery M.",
    role: "Long-term index & spot member",
    tag: "UNIFIED CUSTODY",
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
    a: "You can switch across 20 languages (including full right-to-left Arabic layout) and 5 display currencies (USD, EUR, GBP, NGN, CAD) from both the landing bar and account settings.",
  },
];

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

  const coinList = Object.values(COINS);
  // Sync asset when calcMode switches cleanly
  const modeAssets = calcMode === "crypto" ? coinList : FEATURED_STOCKS;
  const activeCalcSymbol = modeAssets.some((a) => a.symbol === calcAsset)
    ? calcAsset
    : modeAssets[0]?.symbol || "BTC";

  const activeAssetPriceUsd = prices[activeCalcSymbol]?.price || (calcMode === "crypto" ? 94280 : 138.4);
  const rateMultiplier = currencyRates[currencyCode] || 1;
  const curSymbol = currencySymbols[currencyCode] || "$";
  const parsedInput = parseFloat(calcAmount.replace(/,/g, "")) || 0;
  const inputUsd = rateMultiplier > 0 ? parsedInput / rateMultiplier : parsedInput;
  const convertedQty = activeAssetPriceUsd > 0 ? inputUsd / activeAssetPriceUsd : 0;

  // Dynamic waveforms driven by real live ticker data
  const primaryHeroSymbol = calcMode === "crypto" ? activeCalcSymbol : "BTC";
  const secondaryHeroSymbol = calcMode === "stocks" ? activeCalcSymbol : "NVDA";
  const primaryHeroPrice = prices[primaryHeroSymbol] || { price: 94280, change24h: 3.4 };
  const secondaryHeroPrice = prices[secondaryHeroSymbol] || { price: 138.4, change24h: 2.1 };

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
      assetType: "Equity" as const,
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

  // Lenis + GSAP ScrollTrigger choreography (with full reduced-motion static bypass)
  useEffect(() => {
    const container = rootRef.current;
    if (!container || typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    gsap.registerPlugin(ScrollTrigger);

    const mm = gsap.matchMedia();
    let lenis: Lenis | null = null;
    let rafCallback: ((time: number) => void) | null = null;

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      lenis = new Lenis({
        duration: 1.05,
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
          rotationX: 6,
          transformPerspective: 1100,
          opacity: 0,
          duration: 0.65,
          stagger: 0.08,
          ease: "power3.out",
          clearProps: "transform,opacity",
        });

        gsap.utils.toArray<HTMLElement>(".gsap-scroll-plate").forEach((el, idx) => {
          gsap.from(el, {
            y: 24,
            rotationX: 7,
            transformPerspective: 1000,
            opacity: 0,
            duration: 0.58,
            delay: (idx % 3) * 0.06,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: {
              trigger: el,
              start: "top 86%",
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

  return (
    <div ref={rootRef} className="landing-shell">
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
            <WaveLogo size={30} />
            <span className="brand-wordmark">WAVE</span>
          </a>

          <nav aria-label="Primary" className="landing-nav-links">
            <a href="#markets" className="landing-nav-link">
              Markets
            </a>
            <a href="#pillars" className="landing-nav-link">
              Auto-Invest
            </a>
            <a href="#dispatches" className="landing-nav-link">
              Signals
            </a>
            <a href="#faq" className="landing-nav-link">
              Security
            </a>
          </nav>

          <div className="landing-header-actions">
            <button
              type="button"
              className="theme-cycle-btn"
              onClick={onCycleTheme}
              aria-label={`Theme: ${theme}. Activate to switch theme.`}
            >
              <ThemeIcon size={14} aria-hidden="true" />
              <span className="sidebar-label-hide">{theme}</span>
            </button>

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

            <button
              type="button"
              className="btn btn-secondary btn-sm"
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
                <ObservatoryIcons.X size={16} aria-hidden="true" />
              ) : (
                <ObservatoryIcons.Menu size={16} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
        {mobileMenuOpen && (
          <nav aria-label="Mobile" className="landing-mobile-drawer">
            <a href="#markets" onClick={() => setMobileMenuOpen(false)}>
              Markets
            </a>
            <a href="#pillars" onClick={() => setMobileMenuOpen(false)}>
              Auto-Invest
            </a>
            <a href="#dispatches" onClick={() => setMobileMenuOpen(false)}>
              Signals
            </a>
            <a href="#faq" onClick={() => setMobileMenuOpen(false)}>
              Security
            </a>
          </nav>
        )}
      </header>

      <main id="landing-main">
        {/* Hero Viewport — Matches Wave-Tank Hydrographic Observatory comp geometry */}
        <section id="top" className="landing-hero-stage" aria-labelledby="hero-h1">
          <div className="landing-hero-grid">
            <div className="hero-left-col">
              <h1 id="hero-h1" className="hero-display-title gsap-hero-reveal">
                Invest along every market tide.
              </h1>
              <p className="hero-lead-copy gsap-hero-reveal">
                Spot crypto and U.S. equities unified in one calibrated ledger — instant execution and multi-tier custody.
              </p>

              <div className="gsap-hero-reveal">
                <Tilt3DSurface className="hero-plot-card" intensity={3.2}>
                  <span className="hero-3d-orbit-ring" aria-hidden="true" />
                  <HydrographicPlot
                    primary={{
                      symbol: primaryHeroSymbol,
                      label: primaryHeroSymbol,
                      change24h: primaryHeroPrice.change24h ?? 3.4,
                      priceLabel: formatCurrency(primaryHeroPrice.price ?? 94280),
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
              </div>
            </div>

            {/* Right Column: Rounded 3D Instant Order Calculator Card */}
            <aside className="gsap-hero-reveal" aria-label="Instant Order Calculator">
              <Tilt3DSurface className="caliper-calc-box" intensity={5.2}>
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

                <p style={{ textAlign: "center", marginTop: 12, fontSize: "0.78rem", color: "var(--ink-3)" }}>
                  Instant settlement in settled USD cash · Quote scales in {curSymbol}
                  {currencyCode}
                </p>
              </Tilt3DSurface>
            </aside>
          </div>

          {/* Bottom 4-Cell Deep Pelagic Ledger Strip */}
          <div className="stats-ledger-band" role="region" aria-label="Platform highlights">
            <div className="stats-ledger-grid">
              <div className="stats-ledger-cell">
                <div className="stats-ledger-val">$2.4B+</div>
                <div className="stats-ledger-lbl">Assets represented</div>
              </div>
              <div className="stats-ledger-cell">
                <div className="stats-ledger-val">99.99%</div>
                <div className="stats-ledger-lbl">Platform uptime</div>
              </div>
              <div className="stats-ledger-cell">
                <div className="stats-ledger-val">150+</div>
                <div className="stats-ledger-lbl">Markets available</div>
              </div>
              <div className="stats-ledger-cell">
                <div className="stats-ledger-val">4.9/5</div>
                <div className="stats-ledger-lbl">Member experience</div>
              </div>
            </div>
          </div>
        </section>

        {/* Live Markets Split-Cell Survey Table */}
        <section id="markets" className="landing-section">
          <div className="section-head-row">
            <div>
              <h2 className="section-title-serif">Live market prices</h2>
              <p className="section-sub-lead">
                Inspect real-time digital currency and U.S. equity rates converted automatically to {currencyCode}.
              </p>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
              <div role="search" style={{ inlineSize: "min(240px, 100%)" }}>
                <label htmlFor="landing-mkt-search" className="visually-hidden">
                  Filter markets
                </label>
                <input
                  id="landing-mkt-search"
                  type="search"
                  className="input"
                  style={{ minBlockSize: 38, fontSize: "0.88rem" }}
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

          <div className="table-wrapper">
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
                {allMarkets.slice(0, 12).map((row) => (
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
                          <CoinIcon symbol={row.symbol} size={30} />
                        ) : (
                          <StockLogo symbol={row.symbol} size={30} />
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
                    <td
                      data-label="Action"
                      onClick={(e) => e.stopPropagation()}
                    >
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

        {/* Three Calibrated Platform Plates */}
        <section id="pillars" className="landing-section">
          <div className="section-head-row">
            <div>
              <h2 className="section-title-serif">Engineered as one continuous instrument</h2>
              <p className="section-sub-lead">
                Spot execution, recurring dollar-cost schedules, signal copying, and verification operate on one unified balance sheet.
              </p>
            </div>
          </div>

          <div className="plate-grid-3">
            <Tilt3DSurface className="survey-plate-item gsap-scroll-plate" intensity={4}>
              <div className="plate-index-stamp">
                <span>PILLAR 01</span>
                <ObservatoryIcons.Layers size={16} aria-hidden="true" />
              </div>
              <h3 className="survey-plate-title">Automated Weekly Accumulators</h3>
              <p className="survey-plate-copy">
                Schedule recurring purchases across Bitcoin, Ethereum, or blue-chip equities. Pause, resize, or rebalance without resetting historical cost basis.
              </p>
            </Tilt3DSurface>

            <Tilt3DSurface className="survey-plate-item gsap-scroll-plate" intensity={4}>
              <div className="plate-index-stamp">
                <span>PILLAR 02</span>
                <ObservatoryIcons.Activity size={16} aria-hidden="true" />
              </div>
              <h3 className="survey-plate-title">Transparent Signal &amp; Managed Strategies</h3>
              <p className="survey-plate-copy">
                Subscribe to audited copier strategies or managed allocations that isolate capital in dedicated sub-ledgers with transparent live trade logs.
              </p>
            </Tilt3DSurface>

            <Tilt3DSurface className="survey-plate-item gsap-scroll-plate" intensity={4}>
              <div className="plate-index-stamp">
                <span>PILLAR 03</span>
                <ObservatoryIcons.ShieldCheck size={16} aria-hidden="true" />
              </div>
              <h3 className="survey-plate-title">Three-Factor Custody Architecture</h3>
              <p className="survey-plate-copy">
                Combine authenticator TOTP, verified SMS checks, email withdrawal confirmations, and instant trusted-device revocation across every active browser session.
              </p>
            </Tilt3DSurface>
          </div>
        </section>

        {/* Member Dispatches — Fixed verbatim quotes per A1 */}
        <section id="dispatches" className="landing-section">
          <div className="section-head-row">
            <div>
              <h2 className="section-title-serif">Dispatches from active members</h2>
            </div>
          </div>

          <div className="plate-grid-3">
            {MEMBER_DISPATCHES.map((item, idx) => (
              <Tilt3DSurface key={item.author} className="survey-plate-item gsap-scroll-plate" intensity={4}>
                <blockquote style={{ display: "flex", flexDirection: "column", gap: 12, height: "100%" }}>
                  <div className="plate-index-stamp">
                    <span>DISPATCH 0{idx + 1}</span>
                    <span>{item.tag}</span>
                  </div>
                  <p style={{ fontFamily: "var(--font-display)", fontSize: "1.06rem", lineHeight: 1.55, color: "var(--ink)" }}>
                    “{item.quote}”
                  </p>
                  <footer className="quote-author-line">
                    <div>
                      <strong style={{ color: "var(--ink)", display: "block" }}>{item.author}</strong>
                      <span className="muted" style={{ fontSize: "0.78rem" }}>
                        {item.role}
                      </span>
                    </div>
                    <ObservatoryIcons.CheckCircle2 size={16} className="positive" aria-hidden="true" />
                  </footer>
                </blockquote>
              </Tilt3DSurface>
            ))}
          </div>
        </section>

        {/* FAQ Disclosures */}
        <section id="faq" className="landing-section">
          <div className="section-head-row">
            <div>
              <h2 className="section-title-serif">Questions &amp; settlement specifics</h2>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => onNavigateAuth("signup")}>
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
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div className="brand-lockup">
            <WaveLogo size={24} />
            <span className="brand-wordmark" style={{ fontSize: "1.05rem" }}>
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
