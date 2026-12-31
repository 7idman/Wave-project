import { useEffect, useRef, useState } from "react";
import { Turnstile, preloadTurnstileScript } from "./Turnstile";
import { LegalDocumentView, type LegalDocKind } from "./LegalDocumentView";
import { ObservatoryIcons, WaveLogo } from "./ObservatoryIcons";
import { AmbientLiveBackdrop } from "./AmbientLiveBackdrop";

export interface PhoneCountry {
  code: string;
  name: string;
  dial: string;
}

export interface AuthViewsProps {
  routeView: "signin" | "signup" | "terms" | "privacy";
  onChangeRoute: (next: "landing" | "signin" | "signup" | "terms" | "privacy") => void;
  theme: "Light" | "Dark" | "System";
  onCycleTheme: (e?: any) => void;
  prefillOrder?: { symbol?: string; amountUsd?: string; mode?: "crypto" | "stocks" } | null;
  // Login state
  email: string;
  setEmail: (v: string) => void;
  pw: string;
  setPw: (v: string) => void;
  loginErr: string;
  setLoginErr: (v: string) => void;
  authNotice: string;
  loading: boolean;
  loginTurnstileRequired: boolean;
  setLoginTurnstileToken: (v: string) => void;
  loginTurnstileKey: number;
  showResendVerification: boolean;
  resendBusy: boolean;
  onResendVerificationEmail: () => void;
  onSubmitLogin: () => void;
  onOAuthClick: (provider: string) => void;
  // 2FA / Risk OTP / MFA
  pending2FAToken: string | null;
  pendingRiskOtpToken: string | null;
  pendingMfaToken: string | null;
  pendingMfaFactors: string[];
  pendingMfaPhoneRecommended: boolean;
  twoFACode: string;
  setTwoFACode: (v: string) => void;
  mfaEmailCode: string;
  setMfaEmailCode: (v: string) => void;
  mfaResendBusy: boolean;
  onResendMfaCode: (ch: "sms" | "voice") => void;
  onSubmitTwoFA: () => void;
  onSubmitMfa: () => void;
  onCancelChallenge: () => void;
  // Forgot / Reset Password
  showForgotPw: boolean;
  setShowForgotPw: (v: boolean) => void;
  forgotPwEmail: string;
  setForgotPwEmail: (v: string) => void;
  forgotPwSent: boolean;
  forgotPwBusy: boolean;
  onSubmitForgotPw: () => void;
  resetPwToken: string;
  resetPwNew: string;
  setResetPwNew: (v: string) => void;
  resetPwConfirm: string;
  setResetPwConfirm: (v: string) => void;
  resetPwBusy: boolean;
  resetPwErr: string;
  resetPwDone: boolean;
  onSubmitResetPw: () => void;
  onClearResetPw: () => void;
  // Register state
  phoneCountries: readonly PhoneCountry[];
  regFirstName: string;
  setRegFirstName: (v: string) => void;
  regLastName: string;
  setRegLastName: (v: string) => void;
  regEmail: string;
  setRegEmail: (v: string) => void;
  regPw: string;
  setRegPw: (v: string) => void;
  regPw2: string;
  setRegPw2: (v: string) => void;
  regDob: string;
  setRegDob: (v: string) => void;
  regCountry: string;
  setRegCountry: (v: string) => void;
  regPhoneCountry: string;
  setRegPhoneCountry: (v: string) => void;
  regPhone: string;
  setRegPhone: (v: string) => void;
  regPhoneCode: string;
  setRegPhoneCode: (v: string) => void;
  regPhoneChannel: "sms" | "voice";
  setRegPhoneChannel: (v: "sms" | "voice") => void;
  regPhoneCodeSent?: boolean;
  regPhoneToken: string;
  regVerifiedPhone: string;
  phoneVerifyBusy: boolean;
  onSendSignupPhoneCode: () => void;
  onVerifySignupPhoneCode: () => void;
  emailVerifyPending?: string | boolean;
  verifyEmailCodeStr?: string;
  setVerifyEmailCodeStr?: (v: string) => void;
  verifyEmailLoading?: boolean;
  onVerifyEmailCode?: (emailOverride?: string) => void;
  regAgree: boolean;
  setRegAgree: (v: boolean) => void;
  regReferralCode: string;
  setRegReferralCode: (v: string) => void;
  setRegTurnstileToken: (v: string) => void;
  regTurnstileKey: number;
  onSubmitRegister: () => void;
  // Telegram Login + Mandatory Phone Verification Gate
  telegramEnabled?: boolean;
  telegramBotUsername?: string;
  onTelegramAuth?: (tgPayload: Record<string, unknown>) => void;
  pendingTelegramToken?: string | null;
  pendingTelegramPreview?: { name?: string; username?: string } | null;
  tgPhoneCountry?: string;
  setTgPhoneCountry?: (v: string) => void;
  tgPhone?: string;
  setTgPhone?: (v: string) => void;
  tgPhoneCode?: string;
  setTgPhoneCode?: (v: string) => void;
  tgPhoneChannel?: "sms" | "voice";
  setTgPhoneChannel?: (v: "sms" | "voice") => void;
  tgEmail?: string;
  setTgEmail?: (v: string) => void;
  tgPhoneCodeSent?: boolean;
  tgPhoneBusy?: boolean;
  onSendTelegramPhoneCode?: () => void;
  onSubmitTelegramPhone?: () => void;
  onCancelTelegramPhone?: () => void;
}

function TelegramLogo({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <circle cx="12" cy="12" r="12" fill="#26A5E4" />
      <path
        fill="#FFFFFF"
        d="M16.906 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"
      />
    </svg>
  );
}

function TelegramLoginSection({
  enabled,
  botUsername,
  onTelegramAuth,
  onOAuthClick,
}: {
  enabled?: boolean;
  botUsername?: string;
  onTelegramAuth?: (tgPayload: Record<string, unknown>) => void;
  onOAuthClick: (provider: string) => void;
}) {
  const widgetHostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!enabled || !botUsername || !widgetHostRef.current) return;
    const host = widgetHostRef.current;
    host.innerHTML = "";
    (window as any).__waveTelegramAuth = (user: Record<string, unknown>) => {
      onTelegramAuth?.(user);
    };
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.setAttribute("data-telegram-login", botUsername);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-userpic", "false");
    script.setAttribute("data-radius", "8");
    script.setAttribute("data-request-access", "write");
    script.setAttribute("data-onauth", "__waveTelegramAuth(user)");
    host.appendChild(script);
    return () => {
      host.innerHTML = "";
      delete (window as any).__waveTelegramAuth;
    };
  }, [enabled, botUsername, onTelegramAuth]);

  return (
    <div className="tg-auth-wrap">
      {enabled && botUsername ? (
        <div ref={widgetHostRef} className="tg-widget-slot" />
      ) : (
        <button
          type="button"
          className="btn btn-secondary btn-lg btn-full tg-fallback-btn"
          onClick={() => onOAuthClick("Telegram")}
        >
          <TelegramLogo size={18} />
          <span>Continue with Telegram</span>
        </button>
      )}
    </div>
  );
}

const AUTH_TYPEWRITER_PHRASES = [
  "Simple. Private. Built for you.",
  "Crypto and U.S. stocks together.",
  "Clear fees on every order.",
  "Protected transfers, 24/7 support.",
];

export function AuthViews(p: AuthViewsProps) {
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [showRegPw, setShowRegPw] = useState(false);
  const [localEmailOtp, setLocalEmailOtp] = useState("");
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [typedText, setTypedText] = useState(AUTH_TYPEWRITER_PHRASES[0]);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    void preloadTurnstileScript();
  }, []);

  // Subtle Apple-style typing headline loop on the auth editorial panel
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setTypedText(AUTH_TYPEWRITER_PHRASES[0]);
      return;
    }
    const target = AUTH_TYPEWRITER_PHRASES[phraseIdx];
    const delay = isDeleting
      ? 26
      : typedText === target
      ? 2100
      : 48;

    const timer = window.setTimeout(() => {
      if (!isDeleting && typedText === target) {
        setIsDeleting(true);
      } else if (isDeleting && typedText.length === 0) {
        setIsDeleting(false);
        setPhraseIdx((i) => (i + 1) % AUTH_TYPEWRITER_PHRASES.length);
      } else {
        setTypedText(
          isDeleting
            ? target.slice(0, typedText.length - 1)
            : target.slice(0, typedText.length + 1)
        );
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [isDeleting, phraseIdx, typedText]);

  if (p.routeView === "terms" || p.routeView === "privacy") {
    return (
      <div className="landing-shell">
        <AmbientLiveBackdrop />
        <LegalDocumentView
          kind={p.routeView as LegalDocKind}
          onBack={() => p.onChangeRoute("landing")}
          onSwitchDoc={(next) => p.onChangeRoute(next)}
        />
      </div>
    );
  }

  const isSignUp = p.routeView === "signup";
  const ThemeIcon =
    p.theme === "Light"
      ? ObservatoryIcons.Sun
      : p.theme === "Dark"
      ? ObservatoryIcons.Moon
      : ObservatoryIcons.Monitor;

  const pwLengthOk = p.regPw.length >= 8;
  const pwMixedOk = /[A-Z]/.test(p.regPw) && /[a-z]/.test(p.regPw) && /[0-9]/.test(p.regPw);
  const emailOtpValue = p.verifyEmailCodeStr !== undefined ? p.verifyEmailCodeStr : localEmailOtp;
  const updateEmailOtp = (next: string) => {
    const clean = next.replace(/\D/g, "").slice(0, 6);
    if (p.setVerifyEmailCodeStr) p.setVerifyEmailCodeStr(clean);
    else setLocalEmailOtp(clean);
  };
  const pendingEmailString = typeof p.emailVerifyPending === "string" ? p.emailVerifyPending : "";
  const verifyEmailTarget = (pendingEmailString || (isSignUp ? p.regEmail : p.email) || p.email || p.regEmail || "").trim();
  const showEmailVerificationCard =
    (Boolean(p.emailVerifyPending) || p.showResendVerification) &&
    !p.pendingTelegramToken &&
    !p.pendingMfaToken &&
    !p.pending2FAToken &&
    !p.pendingRiskOtpToken;

  return (
    <div className="auth-shell">
      <AmbientLiveBackdrop />
      <a href="#auth-main-panel" className="skip-link">
        Skip to authentication form
      </a>

      <aside className="auth-aside" aria-label="Platform Overview">
        <div className="auth-aside-backdrop" aria-hidden="true" />
        <div className="auth-aside-inner">
          <a
            href="/"
            className="brand-lockup"
            onClick={(e) => {
              e.preventDefault();
              p.onChangeRoute("landing");
            }}
          >
            <WaveLogo size={28} />
            <span className="brand-wordmark">Wave</span>
          </a>

          <h2 className="auth-aside-title">
            {isSignUp ? "Open your Wave account." : "Welcome back."}
          </h2>
          <p className="auth-typewriter-line" aria-live="off">
            <span>{typedText}</span>
            <span className="auth-typewriter-caret" aria-hidden="true" />
          </p>
          <p className="auth-aside-desc">
            Manage crypto and U.S. stocks together with clear pricing, private balances, and fast funding.
          </p>

          <div className="auth-aside-points">
            <div className="auth-aside-point">
              <ObservatoryIcons.ShieldCheck size={16} className="positive" aria-hidden="true" />
              <span>Private balance mode &amp; extra sign-in protection</span>
            </div>
            <div className="auth-aside-point">
              <ObservatoryIcons.Lock size={16} style={{ color: "var(--accent-text)" }} aria-hidden="true" />
              <span>24-hour safety pause on outbound withdrawals</span>
            </div>
            <div className="auth-aside-point">
              <ObservatoryIcons.FileCheck2 size={16} style={{ color: "var(--ink-2)" }} aria-hidden="true" />
              <span>Fast, private identity check reviewed by our team</span>
            </div>
          </div>
        </div>

        <p className="auth-aside-foot">
          Live support available 24/7 whenever you need a hand.
        </p>
      </aside>

      <main id="auth-main-panel" className="auth-main">
        <div className="auth-top-bar">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => p.onChangeRoute("landing")}
          >
            <ObservatoryIcons.ArrowLeft size={14} aria-hidden="true" />
            <span>Back to Home</span>
          </button>

          <button
            type="button"
            className="theme-cycle-btn"
            style={{ display: "inline-flex" }}
            onClick={p.onCycleTheme}
            aria-label={`Theme: ${p.theme}`}
          >
            <ThemeIcon size={14} aria-hidden="true" />
            <span>{p.theme}</span>
          </button>
        </div>

        <div className="auth-card">
          {p.prefillOrder?.symbol && (
            <div className="wave-alert wave-alert-ok" style={{ marginBottom: 16 }}>
              <ObservatoryIcons.Compass size={16} aria-hidden="true" />
              <div style={{ fontSize: "0.82rem" }}>
                <strong>Saved quote preview:</strong> {p.prefillOrder.amountUsd || "1000.00"} USD in{" "}
                <span className="mono">{p.prefillOrder.symbol}</span>: sign in or create an account to settle.
              </div>
            </div>
          )}

          {p.resetPwToken ? (
            <div>
              <h1 className="auth-heading">Set New Password</h1>
              <p className="auth-sub">
                Enter a new passphrase for your Wave account (minimum 8 characters).
              </p>

              {p.resetPwDone ? (
                <div className="wave-alert wave-alert-ok" style={{ flexDirection: "column", gap: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                    <ObservatoryIcons.CheckCircle2 size={16} aria-hidden="true" />
                    <span>Password updated cleanly</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-full"
                    onClick={() => {
                      p.onClearResetPw();
                      p.onChangeRoute("signin");
                    }}
                  >
                    <span>Continue to Sign In</span>
                    <ObservatoryIcons.ArrowRight size={15} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    p.onSubmitResetPw();
                  }}
                >
                  {p.resetPwErr && (
                    <div className="wave-alert wave-alert-err" role="alert" style={{ marginBottom: 14 }}>
                      <ObservatoryIcons.AlertTriangle size={16} aria-hidden="true" />
                      <span>{p.resetPwErr}</span>
                    </div>
                  )}
                  <div className="field-group">
                    <label htmlFor="reset-new-pw" className="field-label">
                      New Password
                    </label>
                    <input
                      id="reset-new-pw"
                      name="newPassword"
                      type="password"
                      className="input"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      value={p.resetPwNew}
                      onChange={(e) => p.setResetPwNew(e.target.value)}
                    />
                  </div>
                  <div className="field-group">
                    <label htmlFor="reset-confirm-pw" className="field-label">
                      Confirm New Password
                    </label>
                    <input
                      id="reset-confirm-pw"
                      name="confirmPassword"
                      type="password"
                      className="input"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      value={p.resetPwConfirm}
                      onChange={(e) => p.setResetPwConfirm(e.target.value)}
                    />
                  </div>
                  <div style={{ display: "flex", gap: 10 }}>
                    <button
                      type="submit"
                      className="btn btn-primary btn-full"
                      disabled={p.resetPwBusy}
                    >
                      {p.resetPwBusy ? "Updating…" : "Update Password"}
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={p.onClearResetPw}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : p.showForgotPw ? (
            <div>
              <h1 className="auth-heading">Password Recovery</h1>
              <p className="auth-sub">
                We will email a time-limited reset link if your address matches a registered Wave profile.
              </p>

              {p.forgotPwSent ? (
                <div className="wave-alert wave-alert-ok" style={{ flexDirection: "column", gap: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                    <ObservatoryIcons.Mail size={16} aria-hidden="true" />
                    <span>Reset dispatch sent</span>
                  </div>
                  <p style={{ fontSize: "0.86rem" }}>
                    Check the inbox for <strong>{p.forgotPwEmail}</strong> to finish resetting your password.
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary btn-full"
                    onClick={() => p.setShowForgotPw(false)}
                  >
                    Return to Sign In
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    p.onSubmitForgotPw();
                  }}
                >
                  <div className="field-group">
                    <label htmlFor="forgot-email" className="field-label">
                      Account Email
                    </label>
                    <input
                      id="forgot-email"
                      name="email"
                      type="email"
                      className="input"
                      autoComplete="email"
                      autoCapitalize="none"
                      required
                      value={p.forgotPwEmail}
                      onChange={(e) => p.setForgotPwEmail(e.target.value)}
                      placeholder="name@domain.com"
                    />
                  </div>
                  <div style={{ display: "flex", gap: 10 }}>
                    <button type="submit" className="btn btn-primary btn-full" disabled={p.forgotPwBusy}>
                      {p.forgotPwBusy ? "Sending…" : "Send Recovery Link"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => p.setShowForgotPw(false)}
                    >
                      Back
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <>
              <div className="auth-mode-switch" role="tablist" aria-label="Account mode">
                <button
                  type="button"
                  role="tab"
                  className="auth-mode-btn"
                  aria-selected={!isSignUp}
                  onMouseEnter={() => {
                    void preloadTurnstileScript();
                  }}
                  onClick={() => {
                    p.setLoginErr("");
                    p.onChangeRoute("signin");
                  }}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  className="auth-mode-btn"
                  aria-selected={isSignUp}
                  onMouseEnter={() => {
                    void preloadTurnstileScript();
                  }}
                  onClick={() => {
                    p.setLoginErr("");
                    p.onChangeRoute("signup");
                  }}
                >
                  Create Account
                </button>
              </div>

              {p.authNotice && (
                <div className="wave-alert wave-alert-ok" role="status" style={{ marginBottom: 16 }}>
                  <ObservatoryIcons.CheckCircle2 size={16} aria-hidden="true" />
                  <span>{p.authNotice}</span>
                </div>
              )}

              {p.loginErr && (
                <div className="wave-alert wave-alert-err" role="alert" style={{ marginBottom: 16 }}>
                  <ObservatoryIcons.AlertTriangle size={16} aria-hidden="true" />
                  <div style={{ flex: 1 }}>
                    <div>{p.loginErr}</div>
                  </div>
                </div>
              )}

              {showEmailVerificationCard && (
                <section
                  aria-labelledby="verify-email-card-title"
                  className="surface-panel"
                  style={{
                    marginBottom: 16,
                    padding: "14px 16px",
                    borderColor: "var(--accent-border)",
                    backgroundColor: "var(--bg-subtle)",
                  }}
                >
                  <form
                    method="POST"
                    onSubmit={(e) => {
                      e.preventDefault();
                      p.onVerifyEmailCode?.(verifyEmailTarget || undefined);
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      <ObservatoryIcons.Mail size={16} style={{ color: "var(--accent-text)", flexShrink: 0 }} aria-hidden="true" />
                      <h2 id="verify-email-card-title" style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--ink)" }}>
                        Verify your email
                      </h2>
                    </div>
                    <p id="auth-email-otp-hint" className="field-hint" style={{ marginBottom: 10 }}>
                      {verifyEmailTarget ? (
                        <>
                          Enter the 6-digit verification code sent to <strong style={{ color: "var(--ink)" }}>{verifyEmailTarget}</strong>, or click the link in your email.
                        </>
                      ) : (
                        "Enter the 6-digit verification code sent to your email address, or click the link in your email."
                      )}
                    </p>
                    <div className="field-group" style={{ marginBlockEnd: 10 }}>
                      <label htmlFor="auth-email-otp" className="field-label">
                        6-Digit Email Code
                      </label>
                      <input
                        id="auth-email-otp"
                        name="emailVerificationCode"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="\d{6}"
                        maxLength={6}
                        aria-describedby="auth-email-otp-hint"
                        className="input mono"
                        placeholder="000000"
                        value={emailOtpValue}
                        onChange={(e) => updateEmailOtp(e.target.value)}
                        required
                      />
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm"
                        disabled={Boolean(p.verifyEmailLoading)}
                      >
                        {p.verifyEmailLoading ? "Verifying…" : "Verify Email Code"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={p.resendBusy}
                        onClick={p.onResendVerificationEmail}
                      >
                        {p.resendBusy ? "Sending…" : "Resend verification email"}
                      </button>
                    </div>
                  </form>
                </section>
              )}

              {p.pendingTelegramToken ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    p.onSubmitTelegramPhone?.();
                  }}
                >
                  <h1 className="auth-heading">Verify Your Phone Number</h1>
                  <p className="auth-sub">
                    Signed in via Telegram
                    {p.pendingTelegramPreview?.username ? ` (@${p.pendingTelegramPreview.username})` : ""}. Wave requires SMS or Voice phone verification for every account before access.
                  </p>

                  <div className="field-group">
                    <label htmlFor="tg-phone-country" className="field-label">
                      Country Dial Code &amp; Phone Number
                    </label>
                    <div className="auth-phone-row">
                      <select
                        id="tg-phone-country"
                        className="select"
                        value={p.tgPhoneCountry || "US"}
                        onChange={(e) => p.setTgPhoneCountry?.(e.target.value)}
                      >
                        {p.phoneCountries.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code} ({c.dial})
                          </option>
                        ))}
                      </select>
                      <input
                        type="tel"
                        className="input"
                        autoComplete="tel-national"
                        placeholder="Phone number"
                        value={p.tgPhone || ""}
                        onChange={(e) => p.setTgPhone?.(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="field-group">
                    <label htmlFor="tg-opt-email" className="field-label">
                      Recovery Email (Optional for alerts)
                    </label>
                    <input
                      id="tg-opt-email"
                      type="email"
                      className="input"
                      autoComplete="email"
                      placeholder="you@domain.com"
                      value={p.tgEmail || ""}
                      onChange={(e) => p.setTgEmail?.(e.target.value)}
                    />
                  </div>

                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={Boolean(p.tgPhoneBusy) || !(p.tgPhone || "").trim()}
                      onClick={() => p.onSendTelegramPhoneCode?.()}
                    >
                      {p.tgPhoneBusy ? "Sending…" : p.tgPhoneCodeSent ? "Resend Code" : "Send Phone OTP"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => p.setTgPhoneChannel?.(p.tgPhoneChannel === "voice" ? "sms" : "voice")}
                    >
                      Via: {p.tgPhoneChannel === "voice" ? "Voice Call" : "SMS"}
                    </button>
                  </div>

                  <div className="field-group">
                    <label htmlFor="tg-phone-otp" className="field-label">
                      6-Digit Verification Code
                    </label>
                    <input
                      id="tg-phone-otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      className="input mono"
                      placeholder="000000"
                      value={p.tgPhoneCode || ""}
                      onChange={(e) => p.setTgPhoneCode?.(e.target.value)}
                      required
                    />
                  </div>

                  <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={Boolean(p.tgPhoneBusy)}>
                    <span>{p.tgPhoneBusy ? "Verifying…" : "Complete Phone Verification"}</span>
                    <ObservatoryIcons.ArrowRight size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-lg btn-full"
                    style={{ marginTop: 10 }}
                    onClick={() => p.onCancelTelegramPhone?.()}
                  >
                    Cancel Telegram Sign-In
                  </button>
                </form>
              ) : !isSignUp ? (
                p.pendingMfaToken ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      p.onSubmitMfa();
                    }}
                  >
                    <h1 className="auth-heading">Multi-Factor Check</h1>
                    <p className="auth-sub">
                      {p.pendingMfaFactors.includes("sms")
                        ? "Enter both your SMS verification code and your emailed confirmation code."
                        : "Enter the verification code sent to your email address."}
                    </p>

                    {p.pendingMfaPhoneRecommended && (
                      <div className="wave-alert wave-alert-warn" style={{ marginBottom: 14, fontSize: "0.82rem" }}>
                        Add a verified phone number in Settings after sign-in to enable SMS protection.
                      </div>
                    )}

                    {p.pendingMfaFactors.includes("sms") && (
                      <div className="field-group">
                        <label htmlFor="mfa-sms-code" className="field-label">
                          SMS / Authenticator Code
                        </label>
                        <input
                          id="mfa-sms-code"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          className="input mono"
                          placeholder="000000"
                          value={p.twoFACode}
                          onChange={(e) => p.setTwoFACode(e.target.value)}
                          required
                        />
                        <div style={{ display: "flex", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={p.mfaResendBusy}
                            onClick={() => p.onResendMfaCode("sms")}
                          >
                            Resend SMS
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={p.mfaResendBusy}
                            onClick={() => p.onResendMfaCode("voice")}
                          >
                            Call Instead
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="field-group">
                      <label htmlFor="mfa-email-code" className="field-label">
                        Email Confirmation Code
                      </label>
                      <input
                        id="mfa-email-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        className="input mono"
                        placeholder="000000"
                        value={p.mfaEmailCode}
                        onChange={(e) => p.setMfaEmailCode(e.target.value)}
                        required
                      />
                    </div>

                    <div style={{ display: "flex", gap: 10 }}>
                      <button type="submit" className="btn btn-primary btn-full" disabled={p.loading}>
                        {p.loading ? "Verifying…" : "Verify & Continue"}
                      </button>
                      <button type="button" className="btn btn-secondary" onClick={p.onCancelChallenge}>
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : p.pending2FAToken || p.pendingRiskOtpToken ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      p.onSubmitTwoFA();
                    }}
                  >
                    <h1 className="auth-heading">
                      {p.pending2FAToken ? "Two-Factor Verification" : "Device Security Check"}
                    </h1>
                    <p className="auth-sub">
                      {p.pending2FAToken
                        ? "Enter the 6-digit code from your authenticator app or an 8-character backup code."
                        : "Enter the verification code sent to confirm this sign-in."}
                    </p>
                    <div className="field-group">
                      <label htmlFor="challenge-code" className="field-label">
                        Verification Code
                      </label>
                      <input
                        id="challenge-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        className="input mono"
                        placeholder="000000"
                        value={p.twoFACode}
                        onChange={(e) => p.setTwoFACode(e.target.value)}
                        required
                      />
                    </div>
                    <div style={{ display: "flex", gap: 10 }}>
                      <button type="submit" className="btn btn-primary btn-full" disabled={p.loading}>
                        {p.loading ? "Checking…" : "Confirm Sign In"}
                      </button>
                      <button type="button" className="btn btn-secondary" onClick={p.onCancelChallenge}>
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <form
                    autoComplete="off"
                    onSubmit={(e) => {
                      e.preventDefault();
                      p.onSubmitLogin();
                    }}
                  >
                    <h1 className="auth-heading">Sign In to Wave</h1>
                    <p className="auth-sub">
                      Sign in to manage your crypto and stock portfolio.
                    </p>

                    <div className="field-group">
                      <label htmlFor="login-email" className="field-label">
                        Email Address
                      </label>
                      <input
                        id="login-email"
                        name="email"
                        type="email"
                        className="input"
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        required
                        value={p.email}
                        onChange={(e) => p.setEmail(e.target.value)}
                        placeholder="you@domain.com"
                      />
                    </div>

                    <div className="field-group">
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <label htmlFor="login-password" className="field-label">
                          Password
                        </label>
                        <button
                          type="button"
                          style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--accent-text)" }}
                          onClick={() => {
                            p.setForgotPwEmail(p.email);
                            p.setShowForgotPw(true);
                          }}
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div style={{ position: "relative" }}>
                        <input
                          id="login-password"
                          name="password"
                          type={showLoginPw ? "text" : "password"}
                          className="input"
                          style={{ paddingInlineEnd: 44 }}
                          autoComplete="off"
                          required
                          value={p.pw}
                          onChange={(e) => p.setPw(e.target.value)}
                          placeholder="Enter password"
                        />
                        <button
                          type="button"
                          aria-pressed={showLoginPw}
                          aria-label={showLoginPw ? "Hide password" : "Show password"}
                          onClick={() => setShowLoginPw((v) => !v)}
                          style={{
                            position: "absolute",
                            insetInlineEnd: 6,
                            insetBlockStart: "50%",
                            transform: "translateY(-50%)",
                            padding: 6,
                            color: "var(--ink-2)",
                          }}
                        >
                          {showLoginPw ? (
                            <ObservatoryIcons.EyeOff size={16} aria-hidden="true" />
                          ) : (
                            <ObservatoryIcons.Eye size={16} aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    {p.loginTurnstileRequired && (
                      <div className="field-group auth-turnstile-field">
                        <Turnstile
                          key="signin-turnstile"
                          resetTrigger={p.loginTurnstileKey}
                          onVerify={(tok) => p.setLoginTurnstileToken(tok)}
                          onError={() => p.setLoginTurnstileToken("")}
                        />
                      </div>
                    )}

                    <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={p.loading}>
                      <span>{p.loading ? "Signing in…" : "Sign In"}</span>
                      <ObservatoryIcons.ArrowRight size={15} aria-hidden="true" />
                    </button>

                    <div className="auth-divider">or</div>

                    <div className="auth-oauth-stack">
                      <TelegramLoginSection
                        enabled={p.telegramEnabled}
                        botUsername={p.telegramBotUsername}
                        onTelegramAuth={p.onTelegramAuth}
                        onOAuthClick={p.onOAuthClick}
                      />
                    </div>
                  </form>
                )
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    p.onSubmitRegister();
                  }}
                >
                  <h1 className="auth-heading">Open Your Account</h1>
                  <p className="auth-sub">
                    Create your unified crypto and U.S. equities account in minutes.
                  </p>

                  <div className="auth-grid-2">
                    <div className="field-group">
                      <label htmlFor="reg-first" className="field-label">
                        First Name
                      </label>
                      <input
                        id="reg-first"
                        name="givenName"
                        type="text"
                        className="input"
                        autoComplete="given-name"
                        required
                        value={p.regFirstName}
                        onChange={(e) => p.setRegFirstName(e.target.value)}
                      />
                    </div>
                    <div className="field-group">
                      <label htmlFor="reg-last" className="field-label">
                        Last Name
                      </label>
                      <input
                        id="reg-last"
                        name="familyName"
                        type="text"
                        className="input"
                        autoComplete="family-name"
                        required
                        value={p.regLastName}
                        onChange={(e) => p.setRegLastName(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="field-group">
                    <label htmlFor="reg-email" className="field-label">
                      Email Address
                    </label>
                    <input
                      id="reg-email"
                      name="email"
                      type="email"
                      className="input"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                      value={p.regEmail}
                      onChange={(e) => p.setRegEmail(e.target.value)}
                      placeholder="name@domain.com"
                    />
                  </div>

                  <div className="auth-grid-2">
                    <div className="field-group">
                      <label htmlFor="reg-dob" className="field-label">
                        Date of Birth
                      </label>
                      <input
                        id="reg-dob"
                        name="dob"
                        type="date"
                        className="input"
                        autoComplete="bday"
                        required
                        value={p.regDob}
                        onChange={(e) => p.setRegDob(e.target.value)}
                      />
                    </div>
                    <div className="field-group">
                      <label htmlFor="reg-country" className="field-label">
                        Country
                      </label>
                      <input
                        id="reg-country"
                        name="country"
                        type="text"
                        className="input"
                        autoComplete="country-name"
                        required
                        value={p.regCountry}
                        onChange={(e) => p.setRegCountry(e.target.value)}
                        placeholder="United States"
                      />
                    </div>
                  </div>

                  <div className="field-group">
                    <label htmlFor="reg-phone-num" className="field-label">
                      Phone Number Verification
                    </label>
                    <div className="auth-phone-row">
                      <select
                        aria-label="Phone country code"
                        className="select"
                        value={p.regPhoneCountry}
                        onChange={(e) => p.setRegPhoneCountry(e.target.value)}
                      >
                        {p.phoneCountries.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code} {c.dial}
                          </option>
                        ))}
                      </select>
                      <input
                        id="reg-phone-num"
                        name="phone"
                        type="tel"
                        className="input mono"
                        autoComplete="tel-national"
                        value={p.regPhone}
                        onChange={(e) => p.setRegPhone(e.target.value)}
                        placeholder="5550109988"
                      />
                    </div>

                    <div style={{ display: "flex", gap: 12, marginTop: 6, alignItems: "center", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={p.phoneVerifyBusy || !p.regPhone.trim()}
                        onClick={p.onSendSignupPhoneCode}
                      >
                        {p.phoneVerifyBusy ? "Sending…" : "Send Code"}
                      </button>

                      <label className="checkbox-row" style={{ fontSize: "0.78rem" }}>
                        <input
                          type="radio"
                          name="phone-channel"
                          checked={p.regPhoneChannel === "sms"}
                          onChange={() => p.setRegPhoneChannel("sms")}
                        />
                        <span>SMS</span>
                      </label>
                      <label className="checkbox-row" style={{ fontSize: "0.78rem" }}>
                        <input
                          type="radio"
                          name="phone-channel"
                          checked={p.regPhoneChannel === "voice"}
                          onChange={() => p.setRegPhoneChannel("voice")}
                        />
                        <span>Voice call</span>
                      </label>
                      {p.regVerifiedPhone && (
                        <span className="status-pill status-pill-ok" style={{ marginInlineStart: "auto" }}>
                          <ObservatoryIcons.CheckCircle2 size={12} aria-hidden="true" />
                          <span>Verified</span>
                        </span>
                      )}
                    </div>

                    {(p.regPhoneCodeSent || p.regPhoneToken) && !p.regVerifiedPhone && (
                      <div style={{ marginTop: 10 }}>
                        <label htmlFor="reg-phone-otp" className="field-label">
                          Phone Verification Code
                        </label>
                        <p id="reg-phone-otp-hint" className="field-hint" style={{ marginBottom: 6 }}>
                          Enter the 6-digit code sent via {p.regPhoneChannel === "voice" ? "voice call" : "SMS"}.
                        </p>
                        <div style={{ display: "flex", gap: 8 }}>
                          <input
                            id="reg-phone-otp"
                            name="phoneOtp"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            aria-describedby="reg-phone-otp-hint"
                            className="input mono"
                            placeholder="000000"
                            value={p.regPhoneCode}
                            onChange={(e) => p.setRegPhoneCode(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={p.phoneVerifyBusy}
                            onClick={p.onVerifySignupPhoneCode}
                          >
                            Verify
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="reg-pw" className="field-label">
                      Password
                    </label>
                    <div style={{ position: "relative" }}>
                      <input
                        id="reg-pw"
                        name="password"
                        type={showRegPw ? "text" : "password"}
                        className="input"
                        style={{ paddingInlineEnd: 44 }}
                        autoComplete="new-password"
                        minLength={8}
                        aria-describedby="reg-pw-hint"
                        required
                        value={p.regPw}
                        onChange={(e) => p.setRegPw(e.target.value)}
                      />
                      <button
                        type="button"
                        aria-pressed={showRegPw}
                        aria-label={showRegPw ? "Hide password" : "Show password"}
                        onClick={() => setShowRegPw((v) => !v)}
                        style={{
                          position: "absolute",
                          insetInlineEnd: 6,
                          insetBlockStart: "50%",
                          transform: "translateY(-50%)",
                          padding: 6,
                          color: "var(--ink-2)",
                        }}
                      >
                        {showRegPw ? (
                          <ObservatoryIcons.EyeOff size={16} aria-hidden="true" />
                        ) : (
                          <ObservatoryIcons.Eye size={16} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    <span id="reg-pw-hint" className="field-hint">
                      {pwLengthOk && pwMixedOk
                        ? "Strong password ready."
                        : pwLengthOk
                        ? "Add uppercase letters and numbers for extra safety."
                        : "Use at least 8 characters with letters and numbers."}
                    </span>
                  </div>

                  <div className="field-group">
                    <label htmlFor="reg-pw2" className="field-label">
                      Confirm Password
                    </label>
                    <input
                      id="reg-pw2"
                      name="confirmPassword"
                      type="password"
                      className="input"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      value={p.regPw2}
                      onChange={(e) => p.setRegPw2(e.target.value)}
                    />
                  </div>

                  <div className="field-group">
                    <label htmlFor="reg-ref" className="field-label">
                      Referral Code (Optional)
                    </label>
                    <input
                      id="reg-ref"
                      name="referralCode"
                      type="text"
                      className="input mono"
                      value={p.regReferralCode}
                      onChange={(e) => p.setRegReferralCode(e.target.value)}
                      placeholder="WAVE-XXXX"
                    />
                  </div>

                  <div className="field-group auth-turnstile-field">
                    <Turnstile
                      key="signup-turnstile"
                      resetTrigger={p.regTurnstileKey}
                      onVerify={(tok) => p.setRegTurnstileToken(tok)}
                      onError={() => p.setRegTurnstileToken("")}
                    />
                  </div>

                  <div className="field-group">
                    <label htmlFor="reg-agree" className="checkbox-row">
                      <input
                        id="reg-agree"
                        type="checkbox"
                        checked={p.regAgree}
                        onChange={(e) => p.setRegAgree(e.target.checked)}
                        required
                      />
                      <span>
                        I agree to Wave’s{" "}
                        <a
                          href="/terms"
                          style={{ color: "var(--accent-text)", fontWeight: 600 }}
                          onClick={(e) => {
                            e.preventDefault();
                            p.onChangeRoute("terms");
                          }}
                        >
                          Terms of Service
                        </a>{" "}
                        and{" "}
                        <a
                          href="/privacy"
                          style={{ color: "var(--accent-text)", fontWeight: 600 }}
                          onClick={(e) => {
                            e.preventDefault();
                            p.onChangeRoute("privacy");
                          }}
                        >
                          Privacy Policy
                        </a>
                        .
                      </span>
                    </label>
                  </div>

                  <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={p.loading}>
                    <span>{p.loading ? "Creating account…" : "Create Wave Account"}</span>
                    <ObservatoryIcons.ArrowRight size={15} aria-hidden="true" />
                  </button>

                  <div className="auth-divider">or instant sign-up</div>
                  <div className="auth-oauth-stack">
                    <TelegramLoginSection
                      enabled={p.telegramEnabled}
                      botUsername={p.telegramBotUsername}
                      onTelegramAuth={p.onTelegramAuth}
                      onOAuthClick={p.onOAuthClick}
                    />
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
