import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.hoisted(() => {
  if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("reduce"),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }
  if (typeof window !== "undefined" && typeof window.ResizeObserver !== "function") {
    window.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
});
import { LandingPage } from "./LandingPage";
import { AuthViews } from "./AuthViews";
import { LegalDocumentView } from "./LegalDocumentView";
import { DashboardPage } from "../pages/DashboardPage";
import { PortfolioPage } from "../pages/PortfolioPage";
import { NotificationsPage } from "../pages/NotificationsPage";
import { HistoryPage } from "../pages/HistoryPage";
import { ReferralsPage } from "../pages/ReferralsPage";
import { AssetIcon, CoinIcon } from "./PlatformPrimitives";
import { LiveTickerStrip } from "./LiveTickerStrip";
import { buildHonestChart } from "../utils/charts";
import { fetchLiveCoinMetrics, fetchLiveFxRates } from "../data/market";
import { formatAdaptiveCurrency, getMetricScale } from "../utils/metrics";

afterEach(cleanup);

const mockPrices = {
  BTC: { price: 94280, change24h: 3.4, assetType: "crypto" },
  ETH: { price: 3410, change24h: 2.1, assetType: "crypto" },
  NVDA: { price: 138.4, change24h: 1.8, assetType: "stock" },
  AAPL: { price: 226.5, change24h: -0.4, assetType: "stock" },
};

describe("Wave Observatory Redesigned Views", () => {
  it("renders landing hero, Binance-style live markets panel (no calculator), corrected copy, and verbatim stats", () => {
    const onNavigateAuth = vi.fn();
    render(
      <LandingPage
        prices={mockPrices}
        priceDir={{ BTC: true, ETH: true, NVDA: true, AAPL: false }}
        currencyCode="USD"
        currencyRates={{ USD: 1, EUR: 0.92, GBP: 0.79, NGN: 1580, BTC: 0.0000148 }}
        currencySymbols={{ USD: "$", EUR: "€", GBP: "£", NGN: "₦", BTC: "₿" }}
        formatCurrency={(v) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
        language="English"
        theme="Light"
        onChangeCurrency={vi.fn()}
        onChangeLanguage={vi.fn()}
        onCycleTheme={vi.fn()}
        onNavigateAuth={onNavigateAuth}
      />
    );

    expect(screen.getByRole("heading", { level: 1, name: /One account for crypto and U\.S\. stocks\./i })).toBeTruthy();
    expect(screen.queryByText(/Estimate a trade/i)).toBeNull();
    expect(screen.queryByLabelText(/Amount in USD/i)).toBeNull();
    expect(screen.getByLabelText(/Live top markets/i)).toBeTruthy();
    expect(screen.getByText(/Live market prices/i)).toBeTruthy();
    expect(screen.queryByText(/Live market prize/i)).toBeNull();
    expect(screen.getByText("$2.4B+")).toBeTruthy();
    expect(screen.getByText("99.99%")).toBeTruthy();
    expect(screen.getByText("150+")).toBeTruthy();
    expect(screen.getByText("4.9/5")).toBeTruthy();
    expect(screen.getByText("Avery M.")).toBeTruthy();
    expect(screen.getByText("Jordan L.")).toBeTruthy();
    expect(screen.getByText("Samira K.")).toBeTruthy();
    expect(document.querySelector(".wave-logo-mark")).toBeTruthy();
    expect(document.querySelector(".capabilities-split")).toBeTruthy();
    expect(document.querySelector(".figma-bento-grid")).toBeNull();

    const menuBtn = screen.getByRole("button", { name: /Toggle navigation menu/i });
    expect(menuBtn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(menuBtn);
    expect(menuBtn.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("navigation", { name: /Mobile navigation/i })).toBeTruthy();

    expect(screen.queryByRole("button", { name: /Pause live ticker stream/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Play live ticker stream/i })).toBeNull();
    expect(document.querySelector('img[src="/assets/avatars/avery.png"]')).toBeTruthy();
    expect(document.querySelector('img[src="/assets/avatars/jordan.png"]')).toBeTruthy();
    expect(document.querySelector('img[src="/assets/avatars/samira.png"]')).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Start trading crypto/i }));
    expect(onNavigateAuth).toHaveBeenCalledWith("signup", {
      symbol: "BTC",
      mode: "crypto",
    });
  }, 25000);

  it("renders accessible native Terms checkbox on signup and clean Sign In view", () => {
    render(
      <AuthViews
        routeView="signup"
        onChangeRoute={vi.fn()}
        theme="Light"
        onCycleTheme={vi.fn()}
        email=""
        setEmail={vi.fn()}
        pw=""
        setPw={vi.fn()}
        loginErr=""
        setLoginErr={vi.fn()}
        authNotice=""
        loading={false}
        loginTurnstileRequired={false}
        setLoginTurnstileToken={vi.fn()}
        loginTurnstileKey={0}
        showResendVerification={false}
        resendBusy={false}
        onResendVerificationEmail={vi.fn()}
        onSubmitLogin={vi.fn()}
        onOAuthClick={vi.fn()}
        pending2FAToken={null}
        pendingRiskOtpToken={null}
        pendingMfaToken={null}
        pendingMfaFactors={[]}
        pendingMfaPhoneRecommended={false}
        twoFACode=""
        setTwoFACode={vi.fn()}
        mfaEmailCode=""
        setMfaEmailCode={vi.fn()}
        mfaResendBusy={false}
        onResendMfaCode={vi.fn()}
        onSubmitTwoFA={vi.fn()}
        onSubmitMfa={vi.fn()}
        onCancelChallenge={vi.fn()}
        showForgotPw={false}
        setShowForgotPw={vi.fn()}
        forgotPwEmail=""
        setForgotPwEmail={vi.fn()}
        forgotPwSent={false}
        forgotPwBusy={false}
        onSubmitForgotPw={vi.fn()}
        resetPwToken=""
        resetPwNew=""
        setResetPwNew={vi.fn()}
        resetPwConfirm=""
        setResetPwConfirm={vi.fn()}
        resetPwBusy={false}
        resetPwErr=""
        resetPwDone={false}
        onSubmitResetPw={vi.fn()}
        onClearResetPw={vi.fn()}
        phoneCountries={[{ code: "US", name: "United States", dial: "+1" }]}
        regFirstName=""
        setRegFirstName={vi.fn()}
        regLastName=""
        setRegLastName={vi.fn()}
        regEmail=""
        setRegEmail={vi.fn()}
        regPw="Abcdefg1"
        setRegPw={vi.fn()}
        regPw2="Abcdefg1"
        setRegPw2={vi.fn()}
        regDob=""
        setRegDob={vi.fn()}
        regCountry=""
        setRegCountry={vi.fn()}
        regPhoneCountry="US"
        setRegPhoneCountry={vi.fn()}
        regPhone=""
        setRegPhone={vi.fn()}
        regPhoneCode=""
        setRegPhoneCode={vi.fn()}
        regPhoneChannel="sms"
        setRegPhoneChannel={vi.fn()}
        regPhoneToken=""
        regVerifiedPhone=""
        phoneVerifyBusy={false}
        onSendSignupPhoneCode={vi.fn()}
        onVerifySignupPhoneCode={vi.fn()}
        regAgree={false}
        setRegAgree={vi.fn()}
        regReferralCode=""
        setRegReferralCode={vi.fn()}
        setRegTurnstileToken={vi.fn()}
        regTurnstileKey={0}
        onSubmitRegister={vi.fn()}
      />
    );

    const checkbox = screen.getByRole("checkbox") as HTMLInputElement;
    expect(checkbox.id).toBe("reg-agree");
    expect(screen.queryByText(/comrade/i)).toBeNull();
  });

  it("renders truthful legal export controls and mobile allocation panel", () => {
    render(<LegalDocumentView kind="privacy" onBack={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Print \/ Save PDF/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Download Text/i })).toBeTruthy();

    render(
      <PortfolioPage
        portfolio={{
          cashBalance: 1200,
          totalPortfolioValue: 3000,
          totalValue: 4200,
          holdings: [{ symbol: "BTC", amount: 0.03, price: 94280, change24h: 3.4, value: 2828.4 }],
        }}
        mobile={true}
        tablet={false}
        compactStats={false}
        currency={(v) => `$${v.toFixed(2)}`}
        compactCurrency={(v) => `$${v.toFixed(0)}`}
        onOpenCoin={vi.fn()}
      />
    );
    expect(screen.getByText(/Allocation Mix/i)).toBeTruthy();
  });

  it("renders empty-state in Dashboard holdings and persisted trade-alerts switch in Notifications", () => {
    render(
      <DashboardPage
        mobile={false}
        theme="Light"
        accountLoading={false}
        portfolio={{ cashBalance: 0, totalPortfolioValue: 0, totalValue: 0, holdings: [] }}
        dayPnl={0}
        dayPnlPercent={0}
        compactStats={false}
        currency={(v) => `$${v.toFixed(2)}`}
        compactCurrency={(v) => `$${v.toFixed(0)}`}
        selectedCoin="BTC"
        selectedPrice={94280}
        prices={mockPrices}
        priceDirection={{ BTC: true }}
        chartRange="1D"
        charts={{ BTC: [{ t: 1, v: 94000 }, { t: 2, v: 94280 }] }}
        selectedChart={[{ t: 1, v: 94000 }, { t: 2, v: 94280 }]}
        watchlist={["BTC"]}
        showWatchlist={false}
        notificationLoading={false}
        activities={[]}
        siteUpdates={[]}
        onDeposit={vi.fn()}
        onTrade={vi.fn()}
        onNavigate={vi.fn()}
        onSelectCoin={vi.fn()}
        onRangeChange={vi.fn()}
        setShowWatchlist={vi.fn()}
        onToggleWatch={vi.fn()}
        onOpenCoin={vi.fn()}
      />
    );
    expect(screen.getByText(/Your holdings ledger is clear/i)).toBeTruthy();

    render(
      <NotificationsPage
        settings={{ notifications: true, currency: "USD", theme: "Light", language: "English" }}
        isAdmin={false}
        balancePushSubscribed={false}
        balancePushBusy={false}
        pushSubscribed={false}
        pushBusy={false}
        loading={false}
        siteUpdates={[]}
        loginHistory={[]}
        activities={[]}
        onToggleLoginNotifications={vi.fn()}
        onTradeAlerts={vi.fn()}
        onManagePriceAlerts={vi.fn()}
        onToggleBalancePush={vi.fn()}
        onToggleAdminPush={vi.fn()}
        onSignOutDevice={vi.fn()}
        onRevokeDeviceTrust={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const tradeSwitch = screen.getByRole("switch", { name: /Order and execution alerts/i });
    const initial = tradeSwitch.getAttribute("aria-checked");
    fireEvent.click(tradeSwitch);
    expect(tradeSwitch.getAttribute("aria-checked")).not.toBe(initial);
  });

  it("supports History filtering by type/search/date and Referrals invitation copy", () => {
    const notify = vi.fn();
    render(
      <>
        <HistoryPage
          mobile={false}
          transactions={[
            { id: 1, type: "buy", symbol: "BTC", amount: 0.1, price: 90000, total: 9000, status: "completed", created_at: "2026-04-01T10:00:00Z" },
            { id: 2, type: "deposit", symbol: "USD", amount: 500, price: 1, total: 500, status: "pending", created_at: "2026-04-05T12:00:00Z" },
          ]}
        />
        <ReferralsPage
          loading={false}
          mobile={false}
          notify={notify}
          data={{
            code: "WAVE2026",
            refereeBonus: 5,
            referrerBonus: 10,
            depositThreshold: 100,
            totalEarned: 20,
            referrals: [{ id: 1, name: "Alex R.", status: "rewarded", created_at: "2026-04-02T00:00:00Z" }],
          }}
        />
      </>
    );

    expect(screen.getByText(/Showing 2 of 2 ledger records/i)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Search asset, type, or ID/i), { target: { value: "BTC" } });
    expect(screen.getByText(/Showing 1 of 2 ledger records/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Clear/i }));
    expect(screen.getByText(/Showing 2 of 2 ledger records/i)).toBeTruthy();

    expect(screen.getByText("WAVE2026")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Copy$/i })).toBeTruthy();
  });

  it("renders high-res offline PNG emblems for crypto, SVG for fiat, and deterministic non-random charts", () => {
    const { container } = render(
      <>
        {["BTC", "ETH", "SOL", "ADA", "LINK", "USDT", "USDC", "USD"].map((sym) => (
          <CoinIcon key={sym} symbol={sym} size={32} />
        ))}
        <AssetIcon symbol="CASH" size={28} />
      </>
    );

    expect(container.querySelectorAll(".coin-icon-svg img").length).toBe(7);
    expect(container.querySelectorAll(".coin-icon-svg svg").length).toBe(2);
    expect(container.querySelector(".coin-icon-circle")).toBeNull();

    const a = buildHonestChart(60000, 4.5, "1D");
    const b = buildHonestChart(60000, 4.5, "1D");
    expect(a.length).toBe(40);
    expect(a.map((p) => p.v)).toEqual(b.map((p) => p.v));

    const nowIso = new Date().toISOString();
    const olderIso = new Date(Date.now() - 120_000).toISOString();
    const recorded = buildHonestChart(60500, 2.0, "1H", [
      { price: 59800, recorded_at: olderIso },
      { price: 60200, recorded_at: nowIso },
    ]);
    expect(recorded[0].v).toBe(59800);
    expect(recorded[1].v).toBe(60200);
  });

  it("renders native LiveTickerStrip with zero pause button and zero external scripts", () => {
    const onSelect = vi.fn();
    render(
      <LiveTickerStrip
        prices={mockPrices}
        assets={[
          { symbol: "BTC", label: "Bitcoin", assetType: "crypto" },
          { symbol: "NVDA", label: "NVIDIA", assetType: "stock" },
        ]}
        onSelectAsset={onSelect}
      />
    );
    expect(document.querySelector('script[src*="tradingview.com"]')).toBeNull();
    expect(screen.queryByRole("button", { name: /Pause live market ticker/i })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: /BTC/i })[0]);
    expect(onSelect).toHaveBeenCalledWith("BTC", "crypto");
  });

  it("adapts mobile portfolio metrics in grid form based on balance magnitude", () => {
    const full = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const compact = (v: number) => `$${(v / 1_000_000).toFixed(2)}M`;

    expect(formatAdaptiveCurrency(4200, { full, compact, mobile: true, compactStats: true })).toBe("$4,200.00");
    expect(formatAdaptiveCurrency(99_961_924.68, { full, compact, mobile: true, compactStats: true })).toBe("$99.96M");
    expect(getMetricScale("$0.00")).toBe("lg");
    expect(getMetricScale("$4,200.00")).toBe("md");
    expect(getMetricScale("0.004250 BTC")).toBe("sm");

    const { rerender } = render(
      <PortfolioPage
        portfolio={{
          cashBalance: 1200,
          totalPortfolioValue: 2800,
          totalValue: 4000,
          holdings: [{ symbol: "BTC", amount: 0.03, price: 93333.33, change24h: 2.1, value: 2800 }],
        }}
        mobile={true}
        tablet={false}
        compactStats={true}
        currency={full}
        compactCurrency={compact}
        onOpenCoin={vi.fn()}
      />
    );

    expect(screen.getByText("$4,000.00")).toBeTruthy();
    expect(screen.getByText("70.0% invested")).toBeTruthy();
    expect(screen.getByText("Top: BTC (100%)")).toBeTruthy();
    expect(screen.getByText("30.0% liquid")).toBeTruthy();
    expect(screen.getByText("Single-asset focus")).toBeTruthy();

    rerender(
      <PortfolioPage
        portfolio={{ cashBalance: 0, totalPortfolioValue: 0, totalValue: 0, holdings: [] }}
        mobile={true}
        tablet={false}
        compactStats={true}
        currency={full}
        compactCurrency={compact}
        onOpenCoin={vi.fn()}
      />
    );

    expect(screen.getByText("Ready to fund")).toBeTruthy();
    expect(screen.getByText("Cash-only ledger")).toBeTruthy();
  });

  it("renders email verification code UI and resend action cleanly on Sign-In and Sign-Up", () => {
    const onVerifyEmailCode = vi.fn();
    const onResendVerificationEmail = vi.fn();
    const setVerifyEmailCodeStr = vi.fn();

    const sharedAuthProps = {
      onChangeRoute: vi.fn(),
      theme: "Light" as const,
      onCycleTheme: vi.fn(),
      email: "trader@wave.test",
      setEmail: vi.fn(),
      pw: "",
      setPw: vi.fn(),
      loginErr: "Please verify your email before signing in.",
      setLoginErr: vi.fn(),
      authNotice: "",
      loading: false,
      loginTurnstileRequired: false,
      setLoginTurnstileToken: vi.fn(),
      loginTurnstileKey: 0,
      showResendVerification: true,
      resendBusy: false,
      onResendVerificationEmail,
      onSubmitLogin: vi.fn(),
      onOAuthClick: vi.fn(),
      pending2FAToken: null,
      pendingRiskOtpToken: null,
      pendingMfaToken: null,
      pendingMfaFactors: [],
      pendingMfaPhoneRecommended: false,
      twoFACode: "",
      setTwoFACode: vi.fn(),
      mfaEmailCode: "",
      setMfaEmailCode: vi.fn(),
      mfaResendBusy: false,
      onResendMfaCode: vi.fn(),
      onSubmitTwoFA: vi.fn(),
      onSubmitMfa: vi.fn(),
      onCancelChallenge: vi.fn(),
      showForgotPw: false,
      setShowForgotPw: vi.fn(),
      forgotPwEmail: "",
      setForgotPwEmail: vi.fn(),
      forgotPwSent: false,
      forgotPwBusy: false,
      onSubmitForgotPw: vi.fn(),
      resetPwToken: "",
      resetPwNew: "",
      setResetPwNew: vi.fn(),
      resetPwConfirm: "",
      setResetPwConfirm: vi.fn(),
      resetPwBusy: false,
      resetPwErr: "",
      resetPwDone: false,
      onSubmitResetPw: vi.fn(),
      onClearResetPw: vi.fn(),
      phoneCountries: [{ code: "US", name: "United States", dial: "+1" }],
      regFirstName: "",
      setRegFirstName: vi.fn(),
      regLastName: "",
      setRegLastName: vi.fn(),
      regEmail: "new@wave.test",
      setRegEmail: vi.fn(),
      regPw: "Abcdefg1",
      setRegPw: vi.fn(),
      regPw2: "Abcdefg1",
      setRegPw2: vi.fn(),
      regDob: "",
      setRegDob: vi.fn(),
      regCountry: "United States",
      setRegCountry: vi.fn(),
      regPhoneCountry: "US",
      setRegPhoneCountry: vi.fn(),
      regPhone: "5550109988",
      setRegPhone: vi.fn(),
      regPhoneCode: "",
      setRegPhoneCode: vi.fn(),
      regPhoneChannel: "sms" as const,
      setRegPhoneChannel: vi.fn(),
      regPhoneCodeSent: true,
      regPhoneToken: "",
      regVerifiedPhone: "",
      phoneVerifyBusy: false,
      onSendSignupPhoneCode: vi.fn(),
      onVerifySignupPhoneCode: vi.fn(),
      emailVerifyPending: true,
      verifyEmailCodeStr: "654321",
      setVerifyEmailCodeStr,
      verifyEmailLoading: false,
      onVerifyEmailCode,
      regAgree: false,
      setRegAgree: vi.fn(),
      regReferralCode: "",
      setRegReferralCode: vi.fn(),
      setRegTurnstileToken: vi.fn(),
      regTurnstileKey: 0,
      onSubmitRegister: vi.fn(),
    };

    const { rerender } = render(<AuthViews routeView="signin" {...sharedAuthProps} />);
    expect(screen.getByRole("heading", { name: /Verify your email/i })).toBeTruthy();
    const emailOtpInput = screen.getByLabelText(/6-Digit Email Code/i) as HTMLInputElement;
    expect(emailOtpInput.value).toBe("654321");

    fireEvent.click(screen.getByRole("button", { name: /Verify Email Code/i }));
    expect(onVerifyEmailCode).toHaveBeenCalledWith("trader@wave.test");

    fireEvent.click(screen.getByRole("button", { name: /Resend verification email/i }));
    expect(onResendVerificationEmail).toHaveBeenCalledTimes(1);

    rerender(<AuthViews routeView="signup" {...sharedAuthProps} />);
    expect(screen.getByLabelText(/Phone Verification Code/i)).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Verify your email/i })).toBeTruthy();
  });

  it("queries Wave anonymous backend endpoints for live metrics and FX rates without direct third-party leaks", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/prices/live-metrics")) {
        return new Response(
          JSON.stringify({
            BTC: { marketCap: 1.9e12, volume24h: 4.5e10, circulatingSupply: 19.7e6, rank: 1, ath: 108000 },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/prices/fx")) {
        return new Response(JSON.stringify({ base: "USD", rates: { USD: 1, EUR: 0.92, GBP: 0.79, NGN: 1580 } }), {
          status: 200,
        });
      }
      return new Response("{}", { status: 404 });
    });

    try {
      const metrics = await fetchLiveCoinMetrics();
      const fx = await fetchLiveFxRates();

      expect(fetchSpy).toHaveBeenCalledWith("/api/prices/live-metrics", expect.any(Object));
      expect(fetchSpy).toHaveBeenCalledWith("/api/prices/fx", expect.any(Object));
      for (const call of fetchSpy.mock.calls) {
        const url = String(call[0]);
        expect(url).not.toContain("coingecko.com");
        expect(url).not.toContain("open.er-api.com");
      }
      expect(metrics.BTC).toEqual({
        cap: "$1.90T",
        vol: "$45.00B",
        supply: "19.7M",
        rank: "#1",
        ath: "$108,000",
      });
      expect(fx).toEqual({ USD: 1, EUR: 0.92, GBP: 0.79, NGN: 1580 });
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
