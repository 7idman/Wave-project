import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.hoisted(() => {
  if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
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
  if (typeof HTMLDialogElement !== "undefined") {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function close() {
      this.open = false;
    };
  }
});

const apiMock = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
  delete: vi.fn(),
  getBlob: vi.fn(),
  hasAccessToken: vi.fn(() => false),
  getAccessToken: vi.fn(() => null),
  getRefreshToken: vi.fn(() => null),
  setTokens: vi.fn(),
  clearTokens: vi.fn(),
}));

vi.mock("../api/client", () => ({
  api: apiMock,
}));

import { SupportChatWidget } from "./SupportChatWidget";
import { KycVerificationModal } from "./KycVerificationModal";
import { AuthViews, type AuthViewsProps } from "./AuthViews";
import AdminPanel from "../admin/AdminPanel";
import PlatformApp from "../PlatformApp";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

beforeEach(() => {
  localStorage.clear();
});

function baseAuthProps(overrides: Partial<AuthViewsProps> = {}): AuthViewsProps {
  return {
    routeView: "signin",
    onChangeRoute: vi.fn(),
    theme: "Dark",
    onCycleTheme: vi.fn(),
    email: "",
    setEmail: vi.fn(),
    pw: "",
    setPw: vi.fn(),
    loginErr: "",
    setLoginErr: vi.fn(),
    authNotice: "",
    loading: false,
    loginTurnstileRequired: false,
    setLoginTurnstileToken: vi.fn(),
    loginTurnstileKey: 0,
    showResendVerification: false,
    resendBusy: false,
    onResendVerificationEmail: vi.fn(),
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
    regEmail: "",
    setRegEmail: vi.fn(),
    regPw: "",
    setRegPw: vi.fn(),
    regPw2: "",
    setRegPw2: vi.fn(),
    regDob: "",
    setRegDob: vi.fn(),
    regCountry: "United States",
    setRegCountry: vi.fn(),
    regPhoneCountry: "US",
    setRegPhoneCountry: vi.fn(),
    regPhone: "",
    setRegPhone: vi.fn(),
    regPhoneCode: "",
    setRegPhoneCode: vi.fn(),
    regPhoneChannel: "sms",
    setRegPhoneChannel: vi.fn(),
    regPhoneToken: "",
    regVerifiedPhone: "",
    phoneVerifyBusy: false,
    onSendSignupPhoneCode: vi.fn(),
    onVerifySignupPhoneCode: vi.fn(),
    regAgree: false,
    setRegAgree: vi.fn(),
    regReferralCode: "",
    setRegReferralCode: vi.fn(),
    setRegTurnstileToken: vi.fn(),
    regTurnstileKey: 0,
    onSubmitRegister: vi.fn(),
    ...overrides,
  };
}

describe("Wave KYC, AI Support, Telegram Auth & Admin UI", () => {
  it("opens sticky customer support dialog, talks to AI first, and escalates to human agent", async () => {
    apiMock.get.mockResolvedValue({ conversation: null, messages: [] });
    apiMock.post
      .mockResolvedValueOnce({
        conversation: { id: 10, status: "ai_active", category: "kyc" },
        messages: [
          { id: 1, sender_type: "user", sender_name: "You", body: "How does mandatory KYC verification work?" },
          { id: 2, sender_type: "ai", sender_name: "Wave AI Concierge", body: "KYC encrypts your ID and selfie via AES-256-GCM." },
        ],
      })
      .mockResolvedValueOnce({
        conversation: { id: 10, status: "escalated", escalationReason: "Customer requested direct transfer" },
        messages: [
          { id: 1, sender_type: "user", sender_name: "You", body: "How does mandatory KYC verification work?" },
          { id: 2, sender_type: "ai", sender_name: "Wave AI Concierge", body: "KYC encrypts your ID and selfie via AES-256-GCM." },
          { id: 3, sender_type: "system", sender_name: "Wave Routing", body: "Connected to Wave Priority Support Queue." },
        ],
      });

    render(<SupportChatWidget user={null} />);
    const fab = screen.getByRole("button", { name: /Open customer service chat/i });
    fireEvent.click(fab);

    expect(await screen.findByText(/Wave Customer Service/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /How does mandatory KYC verification work\?/i }));

    await waitFor(() => {
      expect(apiMock.post).toHaveBeenCalledWith(
        "/support/message",
        expect.objectContaining({ message: "How does mandatory KYC verification work?" })
      );
    });
    expect(await screen.findByText(/KYC encrypts your ID and selfie/i)).toBeTruthy();

    const escalateBtn = screen.getByRole("button", { name: /Connect to Human Agent/i });
    fireEvent.click(escalateBtn);

    await waitFor(() => {
      expect(apiMock.post).toHaveBeenCalledWith(
        "/support/escalate",
        expect.objectContaining({ category: "live_agent_request" })
      );
    });
    expect(await screen.findByText(/Push alert sent to Admin devices/i)).toBeTruthy();
  });

  it("renders Telegram sign-in option and mandatory Telegram phone verification screen", () => {
    const onOAuthClick = vi.fn();
    const { rerender } = render(
      <AuthViews {...baseAuthProps({ onOAuthClick, telegramEnabled: false })} />
    );
    const tgBtn = screen.getByRole("button", { name: /Continue with Telegram/i });
    fireEvent.click(tgBtn);
    expect(onOAuthClick).toHaveBeenCalledWith("Telegram");

    rerender(
      <AuthViews
        {...baseAuthProps({
          pendingTelegramToken: "tg_token_abc",
          pendingTelegramPreview: { name: "Alex", username: "alex_wave" },
          tgPhoneCountry: "US",
          tgPhone: "5550199",
        })}
      />
    );
    expect(screen.getByText(/Verify Your Phone Number/i)).toBeTruthy();
    expect(screen.getByText(/@alex_wave/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Complete Phone Verification/i })).toBeTruthy();
  });

  it("walks through mandatory KYC modal steps including US SSN check and ID options", () => {
    render(
      <KycVerificationModal
        open={true}
        onClose={vi.fn()}
        user={{ id: 1, name: "Jane Doe", email: "jane@wave.test", initials: "JD", role: "user", kycStatus: "unverified" }}
        kycSummary={{ kycStatus: "unverified" }}
        onSubmitted={vi.fn()}
        notify={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/Date of Birth/i), { target: { value: "1994-06-15" } });
    fireEvent.change(screen.getByLabelText(/Residential Street Address/i), { target: { value: "500 Howard St" } });
    fireEvent.change(screen.getByLabelText(/City/i), { target: { value: "San Francisco" } });
    fireEvent.change(screen.getByLabelText(/Postal \/ ZIP Code/i), { target: { value: "94105" } });
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));

    expect(screen.getAllByText(/Driver's License/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Voter's Card/i)).toBeTruthy();
    expect(screen.getByText(/International Passport/i)).toBeTruthy();
    expect(screen.getByText(/National ID Card/i)).toBeTruthy();
    expect(screen.getByText(/SSN Card \+ Photo ID/i)).toBeTruthy();
    expect(screen.getByLabelText(/Social Security Number/i)).toBeTruthy();
  });

  it("renders real telemetry metrics, 24h withdrawal hold lock, and data-label tables in AdminPanel", async () => {
    const futureHold = new Date(Date.now() + 20 * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ");
    apiMock.get.mockResolvedValue({
      requests: [
        {
          id: 99,
          type: "withdraw",
          status: "pending",
          amount: 400,
          title: "Withdrawal — $400",
          details: "Pending 24h security hold",
          user_email: "trader@wave.test",
          user_name: "Trader One",
          created_at: new Date().toISOString(),
          available_at: futureHold,
        },
      ],
      roles: [],
      members: [],
      violations: [],
      updates: [],
      metrics: {
        totalUsers: 42,
        activeUsers: 40,
        bannedUsers: 2,
        kycVerifiedUsers: 31,
        kycPendingUsers: 5,
        pendingKycCount: 4,
        pendingRequests: 1,
        pendingWithdrawals24h: 1,
        totalUserCashUsd: 125430.5,
        tradeVolume30dUsd: 980200,
        trades24hCount: 19,
        completedDepositsUsd: 150000,
        completedDepositsCount: 28,
        completedWithdrawalsUsd: 24500,
        cardDepositsCount: 6,
        cardDepositsPending: 1,
        escalatedSupportCount: 2,
        openSupportCount: 5,
        activeAdmins: 2,
      },
    });

    render(
      <AdminPanel
        currentUser={{ id: 1, name: "Owner", email: "owner@wave.test", initials: "OW", role: "owner" }}
        notify={vi.fn()}
      />
    );

    expect(await screen.findByText("42")).toBeTruthy();
    expect(screen.getByText(/Support \(2\)/i)).toBeTruthy();
    const lockedBtn = screen.getByRole("button", { name: /24h Locked/i }) as HTMLButtonElement;
    expect(lockedBtn.disabled).toBe(true);
    expect(document.querySelectorAll("td[data-label]").length).toBeGreaterThanOrEqual(5);

    apiMock.get.mockResolvedValueOnce({
      matches: [
        {
          userId: 7,
          email: "lost@wave.test",
          name: "Lost Trader",
          phone: "+14155550199",
          role: "user",
          accountStatus: "active",
          kycStatus: "verified",
          cashBalance: 1200,
          cardMatches: [
            {
              id: 5,
              referenceId: "CRD-999",
              cardholderName: "Lost Trader",
              cardBrand: "Visa",
              cardLast4: "4242",
              maskedPan: "•••• •••• •••• 4242",
              expMonth: "12",
              expYear: "2030",
              cardFingerprint: "fp_abc",
              billingAddress: "100 Main St",
              billingCity: "Austin",
              billingZip: "78701",
              billingCountry: "United States",
              amount: 250,
              status: "approved",
              createdAt: new Date().toISOString(),
            },
          ],
          kycMatches: [],
        },
      ],
    });

    fireEvent.click(screen.getByRole("button", { name: /Guide & Recovery/i }));
    expect(await screen.findByText(/Lost Account Recovery & Identity Match Console/i)).toBeTruthy();
    expect(screen.getByText(/3\. Lost Account Recovery Protocol/i)).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText(/Search name, last 4/i), { target: { value: "4242" } });
    fireEvent.click(screen.getByRole("button", { name: /Find Lost Account/i }));
    expect(await screen.findByText(/lost@wave.test/i)).toBeTruthy();
  });

  it("opens plaintext CardVault inspection directly from a pending card request row in AdminPanel", async () => {
    apiMock.get.mockResolvedValue({
      requests: [
        {
          id: 101,
          type: "deposit",
          status: "pending",
          amount: 500,
          title: "Deposit ($500 USD) — Card",
          details: "Visa •••• 4242",
          user_email: "carduser@wave.test",
          user_name: "Card Holder",
          created_at: new Date().toISOString(),
          card_deposit_id: 77,
        },
      ],
      roles: [],
      members: [],
      violations: [],
      updates: [],
      metrics: {
        totalUsers: 1,
        activeUsers: 1,
        bannedUsers: 0,
        kycVerifiedUsers: 1,
        kycPendingUsers: 0,
        pendingKycCount: 0,
        pendingRequests: 1,
        pendingWithdrawals24h: 0,
        totalUserCashUsd: 500,
        tradeVolume30dUsd: 0,
        trades24hCount: 0,
        completedDepositsUsd: 500,
        completedDepositsCount: 1,
        completedWithdrawalsUsd: 0,
        cardDepositsCount: 1,
        cardDepositsPending: 1,
        escalatedSupportCount: 0,
        openSupportCount: 0,
        activeAdmins: 1,
      },
    });

    render(
      <AdminPanel
        currentUser={{ id: 1, name: "Owner", email: "owner@wave.test", initials: "OW", role: "owner" }}
        notify={vi.fn()}
      />
    );

    const viewCardBtn = await screen.findByRole("button", { name: /View Card/i });
    apiMock.get.mockResolvedValueOnce({
      cardDeposit: {
        id: 77,
        reference_id: "CRD-77",
        user_id: 9,
        user_name: "Card Holder",
        user_email: "carduser@wave.test",
        user_phone: "+14155550123",
        user_kyc_status: "verified",
        cardholder_name: "Card Holder",
        card_brand: "Visa",
        card_last4: "4242",
        masked_pan: "•••• •••• •••• 4242",
        exp_month: "12",
        exp_year: "2030",
        billing_address: "123 Market St",
        billing_city: "San Francisco",
        billing_state: "CA",
        billing_zip: "94105",
        billing_country: "United States",
        card_fingerprint: "fp_77",
        amount: 500,
        status: "pending",
        created_at: new Date().toISOString(),
      },
    });

    fireEvent.click(viewCardBtn);
    expect(await screen.findByText(/123 Market St/i)).toBeTruthy();
    expect(screen.getByText(/CRD-77/i)).toBeTruthy();
  });

  it("raises investment tiers ($250/$500/$1,500), fixes the comma bug, and manages real investment plans", async () => {
    localStorage.setItem("wave_tour_seen", "1");
    apiMock.hasAccessToken.mockReturnValue(true);

    let activePlans = [
      {
        id: 11,
        planName: "Balanced auto-invest plan",
        tier: "Balanced",
        amount: 500,
        frequency: "monthly",
        status: "active",
        createdAt: "2026-01-01T00:00:00Z",
      },
    ];

    apiMock.get.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return { user: { id: 1, name: "Jane Doe", email: "jane@wave.test", role: "user", kycStatus: "verified" } };
      if (path === "/kyc/status") return { kycStatus: "verified" };
      if (path === "/portfolio") return { cashBalance: 5000, totalPortfolioValue: 1000, totalValue: 6000, holdings: [] };
      if (path === "/transactions") return { transactions: [] };
      if (path === "/prices") return { BTC: { price: 95000, change24h: 2.5, assetType: "crypto" } };
      if (path === "/trades/investments") return { plans: activePlans };
      if (path === "/trades/deposit-methods") return { card: { enabled: true }, crypto: { enabled: true, coins: [] } };
      if (path.includes("/history")) return { points: [] };
      return {};
    });
    apiMock.post.mockResolvedValue({ message: "Growth auto-invest plan activated", cashBalance: 3500 });
    apiMock.patch.mockImplementation(async (_path: string, body: any) => {
      if (body?.action === "pause") activePlans = [{ ...activePlans[0], status: "paused" }];
      if (body?.action === "cancel") activePlans = [{ ...activePlans[0], status: "cancelled" }];
      return { message: "Updated", plan: activePlans[0] };
    });

    render(<PlatformApp />);
    const investNav = await screen.findByRole("button", { name: /Investment Plans/i });
    fireEvent.click(investNav);

    expect(await screen.findByText("$250 / month")).toBeTruthy();
    expect(screen.getByText("$500 / month")).toBeTruthy();
    expect(screen.getByText("$1,500 / month")).toBeTruthy();

    const amtInput = screen.getByLabelText(/Contribution/i) as HTMLInputElement;
    expect(amtInput.value).toBe("500");

    fireEvent.click(screen.getByRole("button", { name: /Growth.*\$1,500 \/ month/i }));
    expect(amtInput.value).toBe("1500");

    fireEvent.click(screen.getByRole("button", { name: /Activate plan/i }));
    await waitFor(() => {
      expect(apiMock.post).toHaveBeenCalledWith(
        "/trades",
        expect.objectContaining({ type: "investment", amount: 1500, tier: "Growth" })
      );
    });

    expect(await screen.findByText("Balanced auto-invest plan")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Pause$/i }));
    await waitFor(() => {
      expect(apiMock.patch).toHaveBeenCalledWith("/trades/investments/11", { action: "pause" });
    });

    fireEvent.click(screen.getByRole("button", { name: /Redeem & Cancel/i }));
    await waitFor(() => {
      expect(apiMock.patch).toHaveBeenCalledWith("/trades/investments/11", { action: "cancel" });
    });
  }, 20000);

  it("renders Signal Copier controls, 40-coin rotating crypto deposit UI, and email verification code flow", async () => {
    localStorage.setItem("wave_tour_seen", "1");
    apiMock.hasAccessToken.mockReturnValue(true);

    let depositSlot = 0;
    const makeDepositMethods = (slot: number) => ({
      card: { enabled: true },
      crypto: {
        enabled: true,
        poolCount: 40,
        activeSlotIndex: slot,
        cycleCursor: slot,
        coins: [
          { key: "BTC", symbol: "BTC", name: "Bitcoin", network: "Bitcoin", address: `bc1qslot${slot + 1}` },
          { key: "SOL", symbol: "SOL", name: "Solana", network: "Solana", address: `So111slot${slot + 1}` },
        ],
      },
    });

    apiMock.get.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return { user: { id: 1, name: "Jane Doe", email: "jane@wave.test", role: "user", kycStatus: "verified" } };
      if (path === "/kyc/status") return { kycStatus: "verified" };
      if (path === "/portfolio") return { cashBalance: 5000, totalPortfolioValue: 1400, totalValue: 6400, holdings: [] };
      if (path === "/transactions") return { transactions: [] };
      if (path === "/prices") return { BTC: { price: 95000, change24h: 2.5, assetType: "crypto" } };
      if (path === "/strategies") {
        return {
          strategies: [
            {
              id: 88,
              name: "Momentum Alpha",
              description: "Tactical multi-asset momentum",
              fee: 500,
              status: "active",
              riskLevel: "High Growth",
              assetFocus: "BTC / NVDA",
              roi30d: 18.4,
              winRate: 74,
              followerCount: 128,
              totalAumUsd: 420000,
              recentTrades: [{ id: 1, symbol: "BTC", side: "buy", amount: 0.2, price: 95000, created_at: "2026-04-01T10:00:00Z" }],
            },
          ],
        };
      }
      if (path === "/strategies/my") {
        return {
          portfolios: [
            {
              portfolioId: 5,
              strategyId: 99,
              strategyName: "Core Mirror",
              fee: 250,
              cashBalance: 600,
              holdingsValue: 1400,
              totalValue: 2000,
              contributed: 1500,
              unrealizedPnl: 500,
              mirrorPaused: false,
              mirrorRatio: 1,
              holdings: [{ symbol: "NVDA", amount: 10, price: 140, value: 1400 }],
              trades: [],
            },
          ],
        };
      }
      if (path === "/trades/deposit-methods") return makeDepositMethods(depositSlot);
      if (path.includes("/history")) return { points: [] };
      return {};
    });

    apiMock.patch.mockResolvedValue({ message: "Mirror settings updated" });
    apiMock.post.mockImplementation(async (path: string) => {
      if (path === "/transfers/to-portfolio") {
        return { requiresVerification: true, transferId: 77, message: "Verification required — check your phone for a code." };
      }
      if (path === "/transfers/77/confirm") {
        return { message: "Transferred $500", cashBalance: 4500 };
      }
      if (path === "/trades/deposit-methods/next") {
        depositSlot += 1;
        return makeDepositMethods(depositSlot);
      }
      return {};
    });

    const { unmount } = render(<PlatformApp />);
    fireEvent.click(await screen.findByRole("button", { name: /Signal Copier/i }));

    expect(await screen.findByText("Momentum Alpha")).toBeTruthy();
    expect(screen.getByText("High Growth")).toBeTruthy();
    expect(screen.getByText("BTC / NVDA")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Recent Strategy Signals \(1\)/i }));
    expect(await screen.findByText("95,000.00", { exact: false })).toBeTruthy();

    expect(screen.getByText("Portfolio Total")).toBeTruthy();
    expect(screen.getByText("Cash Balance")).toBeTruthy();
    expect(screen.getByText("Contributed")).toBeTruthy();
    expect(screen.getByText("Unrealized P&L")).toBeTruthy();
    expect(screen.getByText("Open Holdings")).toBeTruthy();
    expect(screen.getAllByText("NVDA").length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: /Pause Mirroring/i }));
    await waitFor(() => {
      expect(apiMock.patch).toHaveBeenCalledWith("/strategies/copiers/5", { mirrorPaused: true });
    });

    fireEvent.change(screen.getByLabelText(/Mirror size for Core Mirror/i), { target: { value: "2" } });
    await waitFor(() => {
      expect(apiMock.patch).toHaveBeenCalledWith("/strategies/copiers/5", { mirrorRatio: 2 });
    });

    fireEvent.click(screen.getByRole("button", { name: /^Add Funds$/i }));
    fireEvent.change(await screen.findByLabelText(/Amount \(USD\)/i), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: /Add Funds to Copier/i }));
    const otpInput = await screen.findByLabelText(/Phone Verification Code/i);
    fireEvent.change(otpInput, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm Transfer/i }));
    await waitFor(() => {
      expect(apiMock.post).toHaveBeenCalledWith("/transfers/77/confirm", { code: "123456" });
    });

    fireEvent.click(screen.getByRole("button", { name: /^Transactions$/i }));
    fireEvent.click(await screen.findByRole("tab", { name: /Deposit with Crypto/i }));
    const cryptoSearch = await screen.findByPlaceholderText(/Search across coins & chains/i);
    fireEvent.change(cryptoSearch, { target: { value: "SOL" } });
    expect(screen.getByText(/Rotating Address Slot #1 of 40/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Rotate Next Address/i }));
    await waitFor(() => {
      expect(apiMock.post).toHaveBeenCalledWith("/trades/deposit-methods/next", expect.any(Object));
    });
    expect(await screen.findByText(/Rotating Address Slot #2 of 40/i)).toBeTruthy();

    unmount();

    // Unauthenticated Sign-In email verification code + Resend flow
    apiMock.hasAccessToken.mockReturnValue(false);
    window.history.replaceState(null, "", "/signin");
    apiMock.post.mockImplementation(async (path: string) => {
      if (path === "/auth/login") {
        const err: any = new Error("Please verify your email before signing in.");
        err.code = "EMAIL_VERIFICATION_REQUIRED";
        throw err;
      }
      if (path === "/auth/verify-email-code") return { verified: true, message: "Email verified. You can now sign in." };
      if (path === "/auth/resend-verification") return { message: "Verification email sent." };
      return {};
    });

    render(<PlatformApp />);
    fireEvent.change(await screen.findByLabelText(/Email Address/i), { target: { value: "verify@wave.test" } });
    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: "Secret123!" } });
    fireEvent.click(screen.getByRole("button", { name: /^Sign In$/i }));

    const emailCodeInput = await screen.findByLabelText(/6-Digit Email Code/i);
    fireEvent.change(emailCodeInput, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify Email Code/i }));
    await waitFor(() => {
      expect(apiMock.post).toHaveBeenCalledWith("/auth/verify-email-code", { email: "verify@wave.test", code: "123456" });
    });
  }, 25000);
});
