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

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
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
});
