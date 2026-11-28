import { useState } from "react";
import { Turnstile } from "./Turnstile";
import { LegalDocumentView, type LegalDocKind } from "./LegalDocumentView";
import { ObservatoryIcons, WaveLogo } from "./ObservatoryIcons";
import { Tilt3DSurface } from "./Tilt3DSurface";
import { WaveShaderCanvas } from "./WaveShaderCanvas";

export interface PhoneCountry {
  code: string;
  name: string;
  dial: string;
}

export interface AuthViewsProps {
  routeView: "signin" | "signup" | "terms" | "privacy";
  onChangeRoute: (next: "landing" | "signin" | "signup" | "terms" | "privacy") => void;
  theme: "Light" | "Dark" | "System";
  onCycleTheme: () => void;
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
  regPhoneToken: string;
  regVerifiedPhone: string;
  phoneVerifyBusy: boolean;
  onSendSignupPhoneCode: () => void;
  onVerifySignupPhoneCode: () => void;
  regAgree: boolean;
  setRegAgree: (v: boolean) => void;
  regReferralCode: string;
  setRegReferralCode: (v: string) => void;
  setRegTurnstileToken: (v: string) => void;
  regTurnstileKey: number;
  onSubmitRegister: () => void;
}

export function AuthViews(p: AuthViewsProps) {
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [showRegPw, setShowRegPw] = useState(false);

  if (p.routeView === "terms" || p.routeView === "privacy") {
    return (
      <div className="landing-shell">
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

  return (
    <div className="auth-shell">
      <a href="#auth-main-panel" className="skip-link">
        Skip to authentication form
      </a>

      {/* Left Cosmic Obsidian Context Panel with Live WebGL Shader Backdrop */}
      <aside className="auth-aside" aria-label="Platform Overview">
        <WaveShaderCanvas theme="Dark" />
        <div className="hero-shader-scrim" aria-hidden="true" />
        <div style={{ position: "relative", zIndex: 2 }}>
          <a
            href="/"
            className="brand-lockup"
            style={{ color: "var(--ledger-ink)", marginBottom: 32 }}
            onClick={(e) => {
              e.preventDefault();
              p.onChangeRoute("landing");
            }}
          >
            <WaveLogo size={30} />
            <span className="brand-wordmark" style={{ color: "var(--ledger-ink)" }}>
              WAVE
            </span>
          </a>

          <h2 className="auth-aside-title">
            {isSignUp
              ? "Calibrated investing in crypto and U.S. stocks."
              : "Return to your multi-asset custody ledger."}
          </h2>
          <p style={{ color: "var(--ledger-muted)", fontSize: "0.96rem", lineHeight: 1.6, maxWidth: "44ch" }}>
            Execute instant spot trades, maintain automated recurring deposits, inspect FIFO analytics, and manage multi-factor device trust from one coherent workspace.
          </p>

          <div className="auth-aside-metrics">
            <div className="auth-aside-cell">
              <div className="mono" style={{ fontSize: "1.25rem", fontWeight: 600 }}>
                $2.4B+
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--ledger-muted)" }}>Assets represented</div>
            </div>
            <div className="auth-aside-cell">
              <div className="mono" style={{ fontSize: "1.25rem", fontWeight: 600 }}>
                99.99%
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--ledger-muted)" }}>Platform uptime</div>
            </div>
            <div className="auth-aside-cell">
              <div className="mono" style={{ fontSize: "1.25rem", fontWeight: 600 }}>
                150+
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--ledger-muted)" }}>Markets available</div>
            </div>
            <div className="auth-aside-cell">
              <div className="mono" style={{ fontSize: "1.25rem", fontWeight: 600 }}>
                4.9/5
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--ledger-muted)" }}>Member experience</div>
            </div>
          </div>
        </div>

        <p style={{ position: "relative", zIndex: 2, fontSize: "0.8rem", color: "var(--ledger-muted)", marginTop: 28 }}>
          Protected by TOTP two-factor verification, Cloudflare Turnstile screening, and per-session device revocation.
        </p>
      </aside>

      {/* Right Form Panel */}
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
            onClick={p.onCycleTheme}
            aria-label={`Theme: ${p.theme}`}
          >
            <ThemeIcon size={14} aria-hidden="true" />
            <span>{p.theme}</span>
          </button>
        </div>

        <Tilt3DSurface className="auth-card" intensity={3}>
          {/* Prefill Ticket Callout if coming from Hero Calculator */}
          {p.prefillOrder?.symbol && (
            <div className="wave-alert wave-alert-ok" style={{ marginBottom: 16 }}>
              <ObservatoryIcons.Compass size={16} aria-hidden="true" />
              <div style={{ fontSize: "0.82rem" }}>
                <strong>Saved quote preview:</strong> {p.prefillOrder.amountUsd || "1000.00"} USD in{" "}
                <span className="mono">{p.prefillOrder.symbol}</span> — sign in or create an account to settle.
              </div>
            </div>
          )}

          {/* Reset Password Flow (triggered via email link ?resetToken=...) */}
          {p.resetPwToken ? (
            <div>
              <h1 className="auth-heading">Set New Password</h1>
              <p className="muted" style={{ fontSize: "0.9rem", marginBottom: 18 }}>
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
            /* Forgot Password Inline Card */
            <div>
              <h1 className="auth-heading">Password Recovery</h1>
              <p className="muted" style={{ fontSize: "0.9rem", marginBottom: 18 }}>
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
            /* Primary Sign In / Create Account Switch */
            <>
              <div className="auth-mode-switch" role="tablist" aria-label="Account mode">
                <button
                  type="button"
                  role="tab"
                  className="auth-mode-btn"
                  aria-selected={!isSignUp}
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
                    {p.showResendVerification && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ marginTop: 8 }}
                        disabled={p.resendBusy}
                        onClick={p.onResendVerificationEmail}
                      >
                        {p.resendBusy ? "Sending…" : "Resend verification email"}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {!isSignUp ? (
                p.pendingMfaToken ? (
                  /* 3-Factor MFA Challenge */
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      p.onSubmitMfa();
                    }}
                  >
                    <h1 className="auth-heading">Multi-Factor Check</h1>
                    <p className="muted" style={{ fontSize: "0.88rem", marginBottom: 16 }}>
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
                        <div style={{ display: "flex", gap: 12, marginTop: 4 }}>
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
                  /* Authenticator 2FA or Risk OTP */
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      p.onSubmitTwoFA();
                    }}
                  >
                    <h1 className="auth-heading">
                      {p.pending2FAToken ? "Two-Factor Verification" : "Device Security Check"}
                    </h1>
                    <p className="muted" style={{ fontSize: "0.88rem", marginBottom: 16 }}>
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
                  /* Standard Email + Password Sign In */
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      p.onSubmitLogin();
                    }}
                  >
                    <h1 className="auth-heading">Sign In to Wave</h1>
                    <p className="muted" style={{ fontSize: "0.88rem", marginBottom: 18 }}>
                      Enter your verified email and password to access your portfolio.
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
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        required
                        value={p.email}
                        onChange={(e) => p.setEmail(e.target.value)}
                        placeholder="you@domain.com"
                      />
                    </div>

                    <div className="field-group">
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <label htmlFor="login-password" className="field-label">
                          Password
                        </label>
                        <button
                          type="button"
                          style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--accent-brass)" }}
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
                          style={{ paddingInlineEnd: 48 }}
                          autoComplete="current-password"
                          required
                          value={p.pw}
                          onChange={(e) => p.setPw(e.target.value)}
                          placeholder="••••••••"
                        />
                        <button
                          type="button"
                          aria-pressed={showLoginPw}
                          aria-label={showLoginPw ? "Hide password" : "Show password"}
                          onClick={() => setShowLoginPw((v) => !v)}
                          style={{
                            position: "absolute",
                            insetInlineEnd: 8,
                            insetBlockStart: "50%",
                            transform: "translateY(-50%)",
                            padding: 6,
                            color: "var(--ink-3)",
                          }}
                        >
                          {showLoginPw ? (
                            <ObservatoryIcons.EyeOff size={17} aria-hidden="true" />
                          ) : (
                            <ObservatoryIcons.Eye size={17} aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    {p.loginTurnstileRequired && (
                      <div className="field-group">
                        <Turnstile
                          key={p.loginTurnstileKey}
                          onVerify={(tok) => p.setLoginTurnstileToken(tok)}
                          onError={() => p.setLoginTurnstileToken("")}
                        />
                      </div>
                    )}

                    <button type="submit" className="btn btn-primary btn-full" disabled={p.loading}>
                      <span>{p.loading ? "Signing in…" : "Sign In"}</span>
                      <ObservatoryIcons.ArrowRight size={15} aria-hidden="true" />
                    </button>

                    <div className="auth-divider">or</div>

                    <button
                      type="button"
                      className="btn btn-secondary btn-full"
                      onClick={() => p.onOAuthClick("Google")}
                    >
                      <ObservatoryIcons.Globe size={15} aria-hidden="true" />
                      <span>Continue with Google</span>
                    </button>
                  </form>
                )
              ) : (
                /* Dedicated Create Account Form */
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    p.onSubmitRegister();
                  }}
                >
                  <h1 className="auth-heading">Open Your Account</h1>
                  <p className="muted" style={{ fontSize: "0.88rem", marginBottom: 18 }}>
                    Create your unified crypto and U.S. equities account in minutes.
                  </p>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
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

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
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

                  {/* Phone Number + OTP Verification */}
                  <div className="field-group">
                    <label htmlFor="reg-phone-num" className="field-label">
                      Phone Number Verification
                    </label>
                    <div style={{ display: "grid", gridTemplateColumns: "128px 1fr auto", gap: 6 }}>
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
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={p.phoneVerifyBusy || !p.regPhone.trim()}
                        onClick={p.onSendSignupPhoneCode}
                      >
                        {p.phoneVerifyBusy ? "Sending…" : "Send Code"}
                      </button>
                    </div>
                    <div style={{ display: "flex", gap: 8, marginTop: 4, alignItems: "center" }}>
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

                    {p.regPhoneToken && !p.regVerifiedPhone && (
                      <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                        <input
                          aria-label="6-digit phone verification code"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          className="input mono"
                          placeholder="Enter 6-digit code"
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
                    )}
                  </div>

                  {/* Passphrase */}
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
                        style={{ paddingInlineEnd: 48 }}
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
                          insetInlineEnd: 8,
                          insetBlockStart: "50%",
                          transform: "translateY(-50%)",
                          padding: 6,
                          color: "var(--ink-3)",
                        }}
                      >
                        {showRegPw ? (
                          <ObservatoryIcons.EyeOff size={17} aria-hidden="true" />
                        ) : (
                          <ObservatoryIcons.Eye size={17} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    <span id="reg-pw-hint" className="field-hint">
                      {pwLengthOk && pwMixedOk
                        ? "Strong passphrase confirmed (length and mixed characters met)."
                        : pwLengthOk
                        ? "8+ characters met. Add uppercase letters and numbers for stronger custody security."
                        : "Minimum 8 characters with uppercase, lowercase, and numeric characters recommended."}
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

                  <div className="field-group">
                    <Turnstile
                      key={p.regTurnstileKey}
                      onVerify={(tok) => p.setRegTurnstileToken(tok)}
                      onError={() => p.setRegTurnstileToken("")}
                    />
                  </div>

                  {/* Accessible Native Checkbox — Fixes fake <div onClick> checkbox bug */}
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
                          style={{ color: "var(--accent-brass)", fontWeight: 600 }}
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
                          style={{ color: "var(--accent-brass)", fontWeight: 600 }}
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

                  <button type="submit" className="btn btn-primary btn-full" disabled={p.loading}>
                    <span>{p.loading ? "Creating account…" : "Create Wave Account"}</span>
                    <ObservatoryIcons.ArrowRight size={15} aria-hidden="true" />
                  </button>
                </form>
              )}
            </>
          )}
        </Tilt3DSurface>
      </main>
    </div>
  );
}
