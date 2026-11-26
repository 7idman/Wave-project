import { ObservatoryIcons, WaveLogo } from "./ObservatoryIcons";

export type LegalDocKind = "terms" | "privacy";

interface LegalDocumentViewProps {
  kind: LegalDocKind;
  onBack: () => void;
  onSwitchDoc?: (next: LegalDocKind) => void;
}

const TERMS_SECTIONS = [
  {
    h: "1. Account Eligibility & Custody Scope",
    t: "Wave provides retail brokerage routing for cryptocurrency spot markets and fractional U.S. equities. You must be 18 or older, reside in an eligible jurisdiction, and maintain accurate phone and identity verification details.",
  },
  {
    h: "2. Order Execution & Market Risk",
    t: "Cryptocurrency and equity prices move continuously. Executed buy, sell, auto-invest, copier, and managed orders settle against live quotes with transparent fee schedules displayed prior to confirmation.",
  },
  {
    h: "3. Security Obligations",
    t: "You are responsible for safeguarding credentials, authenticator backup codes, and verified devices. Report unrecognized access immediately via Active Sessions or password reset.",
  },
  {
    h: "4. Withdrawal Verification & Limits",
    t: "Outbound withdrawals and sensitive account changes require secondary security checks including email confirmation codes, risk OTPs, or TOTP verification before funds are released.",
  },
];

const PRIVACY_SECTIONS = [
  {
    h: "1. Overview",
    t: "Wave collects only the data required to operate custody ledgers, route verified trades, prevent unauthorized account access, and meet regulatory KYC/AML record obligations.",
  },
  {
    h: "2. Information We Collect",
    t: "Identity records (full name, date of birth, country), contact channels (verified email and phone number), transaction ledger timestamps, and device/session telemetry.",
  },
  {
    h: "3. How We Use Your Data",
    t: "Operating multi-asset accounts, verifying withdrawals, alerting you on unrecognized sign-ins, and computing chronological FIFO tax/portfolio reporting.",
  },
  {
    h: "4. Legal Basis & Sharing",
    t: "We never sell personal data. Information is shared solely with essential verification, payment settlement, and infrastructure providers under strict contractual safeguards.",
  },
  {
    h: "5. Your Rights & Controls",
    t: "You can inspect sessions, revoke trusted devices, download plaintext disclosures, or initiate account closure directly within Settings.",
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
          <ObservatoryIcons.ArrowLeft size={15} aria-hidden="true" />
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
            borderBottom: "1px solid var(--border-strong)",
          }}
        >
          <div className="brand-lockup">
            <WaveLogo size={26} />
            <span className="brand-wordmark" style={{ fontSize: "1rem" }}>
              WAVE DISCLOSURES
            </span>
          </div>
          <span className="plate-tag">EFFECTIVE 2026</span>
        </div>

        <h1 className="auth-heading">{title}</h1>

        {sections.map((s) => (
          <section key={s.h} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <h2 style={{ fontSize: "1.02rem", fontWeight: 700, color: "var(--ink)" }}>{s.h}</h2>
            <p style={{ fontSize: "0.94rem", color: "var(--ink-2)", lineHeight: 1.65 }}>{s.t}</p>
          </section>
        ))}

        <div
          style={{
            marginTop: 12,
            paddingTop: 18,
            borderTop: "1px solid var(--border)",
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <button
            type="button"
            className="btn btn-primary btn-sm"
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
