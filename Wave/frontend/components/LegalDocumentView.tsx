import { ObservatoryIcons, WaveLogo } from "./ObservatoryIcons";

export type LegalDocKind = "terms" | "privacy";

interface LegalDocumentViewProps {
  kind: LegalDocKind;
  onBack: () => void;
  onSwitchDoc?: (next: LegalDocKind) => void;
}

const TERMS_SECTIONS = [
  {
    h: "1. Account Eligibility & Services",
    t: "Wave provides access to cryptocurrency spot markets and fractional U.S. stocks. You must be 18 or older, live in an eligible region, and keep your phone and identity verification details accurate.",
  },
  {
    h: "2. Order Execution & Market Risk",
    t: "Cryptocurrency and stock prices change continuously. Buy, sell, auto-invest, copier, and managed orders execute at live quotes, with applicable fees shown before you confirm.",
  },
  {
    h: "3. Keeping Your Account Secure",
    t: "You are responsible for safeguarding credentials, authenticator backup codes, and verified devices. Report unrecognized access immediately via Active Sessions or password reset.",
  },
  {
    h: "4. Withdrawal Verification & Limits",
    t: "Withdrawals and sensitive account changes require an extra security check—such as an email confirmation code, one-time security code, or authenticator app verification—before funds are released.",
  },
];

const PRIVACY_SECTIONS = [
  {
    h: "1. Overview",
    t: "Wave collects only the information needed to maintain your account and balances, process your trades, prevent unauthorized access, and meet legal identity-verification requirements.",
  },
  {
    h: "2. Information We Collect",
    t: "Identity details (full name, date of birth, country), contact details (verified email and phone number), transaction history, and basic device and sign-in activity.",
  },
  {
    h: "3. How We Use Your Data",
    t: "Running your multi-asset account, verifying withdrawals, alerting you to unrecognized sign-ins, and preparing accurate transaction and portfolio reports.",
  },
  {
    h: "4. Legal Basis & Sharing",
    t: "We never sell personal data. Information is shared solely with essential verification, payment settlement, and infrastructure providers under strict contractual safeguards.",
  },
  {
    h: "5. Your Rights & Controls",
    t: "You can review active sessions, remove trusted devices, download these documents as plain text, or close your account directly in Settings.",
  },
];

export function LegalDocumentView({ kind, onBack, onSwitchDoc }: LegalDocumentViewProps) {
  const isTerms = kind === "terms";
  const title = isTerms ? "Terms of Service" : "Privacy Policy";
  const sections = isTerms ? TERMS_SECTIONS : PRIVACY_SECTIONS;

  const downloadPlaintext = () => {
    const content = [
      `WAVE — ${title.toUpperCase()}`,
      `Effective: 2026`,
      "",
      ...sections.map((s) => `${s.h}\n${s.t}\n`),
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = isTerms ? "wave-terms-of-service.txt" : "wave-privacy-policy.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="legal-reader">
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 20,
        }}
      >
        <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
          <ObservatoryIcons.ArrowLeft size={14} aria-hidden="true" />
          <span>Back</span>
        </button>

        {onSwitchDoc && (
          <div className="seg-tabs" role="tablist" aria-label="Legal documents">
            <button
              type="button"
              role="tab"
              className={`seg-tab ${isTerms ? "active" : ""}`}
              aria-selected={isTerms}
              onClick={() => onSwitchDoc("terms")}
            >
              Terms of Service
            </button>
            <button
              type="button"
              role="tab"
              className={`seg-tab ${!isTerms ? "active" : ""}`}
              aria-selected={!isTerms}
              onClick={() => onSwitchDoc("privacy")}
            >
              Privacy Policy
            </button>
          </div>
        )}
      </div>

      <article className="legal-article">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingBottom: 16,
            borderBottom: "1px solid var(--border)",
          }}
        >
          <div className="brand-lockup">
            <WaveLogo size={24} />
            <span className="brand-wordmark">Wave Disclosures</span>
          </div>
          <span className="meta-tag">Effective 2026</span>
        </div>

        <h1 className="auth-heading">{title}</h1>

        {sections.map((s) => (
          <section key={s.h} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <h2 style={{ fontSize: "1rem", fontWeight: 600, color: "var(--ink)" }}>{s.h}</h2>
            <p style={{ fontSize: "0.9rem", color: "var(--ink-2)", lineHeight: 1.65 }}>{s.t}</p>
          </section>
        ))}

        <div
          style={{
            marginTop: 8,
            paddingTop: 18,
            borderTop: "1px solid var(--border)",
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <button
            type="button"
            className="btn btn-dark btn-sm"
            onClick={() => window.print()}
          >
            <ObservatoryIcons.FileCheck2 size={14} aria-hidden="true" />
            <span>Print / Save PDF</span>
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={downloadPlaintext}>
            <ObservatoryIcons.Download size={14} aria-hidden="true" />
            <span>Download Text (.txt)</span>
          </button>
        </div>
      </article>
    </div>
  );
}
