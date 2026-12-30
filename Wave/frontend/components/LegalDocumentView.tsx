import { ObservatoryIcons, WaveLogo } from "./ObservatoryIcons";

export type LegalDocKind = "terms" | "privacy";

interface LegalDocumentViewProps {
  kind: LegalDocKind;
  onBack: () => void;
  onSwitchDoc?: (next: LegalDocKind) => void;
}

const TERMS_LAST_UPDATED = "December 30, 2026";
const TERMS_VERSION = "Version 2.0";

const TERMS_SECTIONS: Array<{ id: string; h: string; p: string[] }> = [
  {
    id: "acceptance",
    h: "1. Acceptance of Terms and Scope of Services",
    p: [
      "These Terms of Service ('Terms') form a legally binding agreement between you ('User', 'you', or 'your') and Wave Markets ('Wave', 'we', 'us', or 'our') governing your access to and use of the Wave web platform, mobile interfaces, APIs, customer support channels, cryptocurrency spot features, U.S. equities tracking and execution tools, recurring auto-invest plans, signal copier tools, and managed portfolio services (collectively, the 'Services').",
      "By creating an account, clicking 'Create Account', signing in via Email or Telegram, funding a balance, or otherwise using any part of the Services, you acknowledge that you have read, understood, and agreed to be bound by these Terms and our Privacy Policy. If you do not agree to every provision of these Terms, you must not access or use the Services.",
      "Wave does not provide personalized legal, tax, accounting, or fiduciary investment advice. All market quotes, historical performance charts, comparison metrics, strategy profiles, and automated allocation previews are provided strictly for informational and execution-support purposes.",
    ],
  },
  {
    id: "eligibility",
    h: "2. Eligibility, Age Requirements, and Geographic Restrictions",
    p: [
      "To register and maintain a Wave account, you must be at least 18 years of age (or the age of legal majority in your jurisdiction, whichever is higher), possess full legal capacity to enter into binding contracts, and not be prohibited from using financial or digital-asset services under applicable laws.",
      "You may use the Services solely for your own lawful personal account (unless separately authorized in writing by Wave for an entity account). You represent that you are not located in, organized under the laws of, or a resident of any jurisdiction subject to comprehensive financial sanctions, trade embargoes, or restrictions imposed by applicable regulatory authorities, and that you do not appear on any government denied-party or sanctions watchlist.",
      "Wave reserves the right to restrict, limit, or decline Services in any jurisdiction, state, or country at any time without liability where legal, regulatory, compliance, or risk considerations require.",
    ],
  },
  {
    id: "registration",
    h: "3. Account Registration, Security, and Authentication",
    p: [
      "You must provide accurate, complete, and current information during registration, including your legal name, date of birth, country of residence, valid email address, and verified phone number. You agree to promptly update your profile whenever any detail changes.",
      "You may access your account using supported authentication methods including verified email and password credentials, optional two-factor authentication (TOTP authenticator app and single-use backup codes), or supported Telegram login paired with required contact verification. You are solely responsible for maintaining the confidentiality of your password, authenticator device, backup codes, email inbox, phone number, and any trusted devices.",
      "You accept full responsibility for all activity conducted through your authenticated account unless you have promptly notified Wave of unauthorized access before the activity occurred. If you suspect your credentials, phone number, or session have been compromised, immediately revoke active devices in Settings or Notifications, rotate your password, disable compromised trust tokens, and contact Wave Support.",
      "Each individual is permitted to maintain only one active personal Wave account unless Wave grants prior written approval. Creating duplicate accounts to evade verification limits, promotional rules, bans, or risk controls is strictly prohibited.",
    ],
  },
  {
    id: "kyc-aml",
    h: "4. Identity Verification (KYC), AML, and Sanctions Compliance",
    p: [
      "In accordance with anti-money laundering (AML), counter-terrorist financing (CTF), fraud prevention, and know-your-customer (KYC) obligations, Wave requires identity verification before unlocking deposits, trades, withdrawals, transfers, or other regulated platform features.",
      "Verification may require submission of valid government-issued photo identification (such as a driver's license, passport, or national ID card), taxpayer or national identification identifiers where required by law, proof of residential address, occupation and source-of-funds disclosures, and a real-time camera selfie with live gesture verification to confirm physical presence and prevent impersonation.",
      "You authorize Wave and its vetted compliance reviewers or verification partners to review, verify, and cross-check the authenticity of submitted information and documents. Wave may request enhanced due diligence (EDD) at any time, including supporting bank statements or source-of-wealth documentation. Pending completion of verification or review, Wave may keep your account restricted or place temporary holds on transactions.",
    ],
  },
  {
    id: "deposits",
    h: "5. Deposits, Funding Sources, and Payment Card Rules",
    p: [
      "You may fund your Wave cash balance only using approved deposit channels shown inside your account (such as supported payment cards or designated cryptocurrency deposit networks). You represent that every payment method, wallet address, or bank source you use belongs exclusively to you and that funds originate from lawful sources.",
      "Minimum deposit thresholds, supported networks, and confirmation requirements are displayed before submission. Sending cryptocurrency over an unsupported network, to an expired or rotated address, or below minimum thresholds may result in permanent, irreversible loss of funds. Wave is not liable for transfers mistakenly directed to incompatible networks or incorrect addresses.",
      "For card deposits, payment card verification data is handled using strict masking and tokenization practices. Wave does not store CVV security codes or plaintext full card numbers after processing. Card chargebacks, payment reversals, or unauthorized funding claims may result in immediate account restriction, reversal of credited balances, deduction of associated fees, and permanent account termination.",
      "Promotional deposit bonuses, referral incentives, and reward credits (if offered) are subject to published eligibility thresholds, minimum deposit amounts, and lock periods. Promotional funds cannot be withdrawn until all unlock requirements are satisfied.",
    ],
  },
  {
    id: "withdrawals",
    h: "6. Withdrawals, Security Holds, and Review Windows",
    p: [
      "To safeguard customer assets against account takeover and unauthorized transfers, outbound withdrawals and sensitive account changes require multi-factor confirmation (such as email verification code, SMS/phone verification code, and/or authenticator app confirmation) prior to queuing.",
      "Confirmed withdrawals are subject to a mandatory security hold (including a 24-hour anti-drain review window where applicable) before final settlement and release. During this window, Wave may review the transfer for unusual sign-in activity, newly added devices, suspicious destination addresses, or compliance flags. Wave may pause, cancel, or request further verification on any withdrawal where fraud, legal order, or policy violation is suspected.",
      "Once a cryptocurrency withdrawal has been broadcast to a blockchain network, it is final and irreversible. You are solely responsible for double-checking destination wallet addresses, memos, tags, and network selections before confirming.",
    ],
  },
  {
    id: "crypto-trading",
    h: "7. Cryptocurrency Spot Markets and Order Execution",
    p: [
      "Wave enables eligible verified users to buy, sell, and hold supported digital assets against available cash balances at displayed live market quotes aggregated from external liquidity and pricing feeds.",
      "Digital asset prices are highly volatile and fluctuate continuously across global venues. Market quotes displayed before execution are indicative until the order is accepted and filled by Wave's settlement engine. During extreme market volatility, network congestion, or upstream data interruptions, orders may execute at slightly different prices than initially previewed, be delayed, or be declined if valid live pricing is unavailable.",
      "Wave never guarantees uninterrupted liquidity or execution of any order. You acknowledge that cryptocurrency transactions are not insured by government deposit insurance schemes such as FDIC or SIPC and that digital assets carry substantial risk of partial or total loss of value.",
    ],
  },
  {
    id: "equities",
    h: "8. U.S. Equities Access, Fractional Shares, and Market Hours",
    p: [
      "Where available, Wave displays live reference quotes and provides access to supported U.S. equity positions and fractional share allocations. Availability of specific securities, corporate actions, dividend handling, and order execution mechanics depend on market liquidity and supported trading venues.",
      "Standard U.S. equity markets operate on regular exchange trading hours and observe U.S. market holidays. Orders submitted outside regular trading hours may be queued, delayed, or executed using prevailing available reference quotes. Corporate actions such as stock splits, reverse splits, mergers, delistings, or symbol changes may adjust holdings quantities and unit cost basis automatically.",
      "Historical performance figures, analyst indicators, and comparison charts do not guarantee future results. Equity values can decline significantly due to company-specific events, macroeconomic conditions, interest rates, and broader market volatility.",
    ],
  },
  {
    id: "fees",
    h: "9. Fees, Spreads, Network Charges, and Pre-Trade Transparency",
    p: [
      "Wave charges transparent platform fees, trading commissions, spreads, strategy management/copier fees, and applicable blockchain or payment-processing charges. The applicable fee rate and estimated total cost or net proceeds are displayed clearly in the order review screen before you confirm any transaction.",
      "Fee schedules may be updated prospectively as market conditions, payment rails, or operational costs evolve. Material updates to fee structures will be communicated via platform updates or email prior to taking effect where required by law. Blockchain miner/validator fees and third-party intermediary bank charges are external costs outside Wave's control.",
    ],
  },
  {
    id: "plans-copier",
    h: "10. Auto-Invest Plans, Signal Copier, and Managed Portfolios",
    p: [
      "Recurring Auto-Invest plans execute scheduled purchases using your available cash balance according to the frequency, amount, and asset selection you configure. If your cash balance is insufficient on a scheduled run date, that execution will be skipped and logged without creating negative-balance debt. You may pause, edit, or cancel plans anytime.",
      "Signal Copier and Managed Portfolio features allow you to mirror strategy allocations inside a dedicated sub-account. Past returns, win rates, 30-day ROI, and follower counts reflect historical or strategy-level data and are NOT guarantees of future performance. You remain exposed to full market downside risk, including total loss of capital allocated to a copied strategy or managed account.",
      "Optional risk controls such as stop-loss or take-profit thresholds operate on a best-efforts basis using available live price feeds. Sharp price gaps, thin liquidity, or delayed upstream pricing may cause realized exit values to differ materially from configured target percentages.",
    ],
  },
  {
    id: "custody-risks",
    h: "11. Market Risks, Volatility, and Technology Disclosures",
    p: [
      "Investing in cryptocurrencies and equities carries significant financial risk and may not be suitable for every person. You should never commit funds that you cannot afford to lose. Prices can experience rapid double-digit swings within minutes due to regulatory developments, protocol bugs, market liquidations, exchange outages, macroeconomic data, or geopolitical events.",
      "Software platforms depend on third-party infrastructure including internet carriers, cloud hosting providers, email and SMS gateways, pricing feeds, and blockchain networks. Scheduled maintenance, force majeure events, or unexpected outages may temporarily interrupt access to the Services, quotes, or order routing.",
    ],
  },
  {
    id: "privacy-comms",
    h: "12. Privacy Controls, Notifications, and Electronic Communications",
    p: [
      "By creating an account, you consent to receive essential electronic communications related to your account, including verification codes, sign-in security alerts, deposit and withdrawal confirmations, legal updates, compliance requests, and direct account notifications from Wave administrators.",
      "You may manage optional alert channels, browser push notifications, and trading alerts directly inside Notifications, and delete or dismiss eligible notifications from your inbox. Security alerts and legally required notices may continue to be delivered even if promotional preferences are turned off.",
      "Our collection, encrypted storage, use, and safeguarding of personal data are governed by the Wave Privacy Policy, which forms an integral part of these Terms.",
    ],
  },
  {
    id: "taxes",
    h: "13. Taxes and Financial Reporting",
    p: [
      "You are solely responsible for determining what taxes, if any, apply to your deposits, cryptocurrency trades, equity transactions, staking or bonus credits, copied strategy fills, and withdrawals, and for reporting and remitting the correct taxes to the appropriate tax authorities in your jurisdiction.",
      "Wave does not calculate, withhold, or file personal income or capital-gains taxes on your behalf unless explicitly mandated by applicable law. You can export your completed transaction history from the History section for your records and tax advisor.",
    ],
  },
  {
    id: "prohibited",
    h: "14. Prohibited Activities and Acceptable Use",
    p: [
      "You agree not to use the Services for any unlawful, abusive, or deceptive purpose. Prohibited conduct includes: money laundering, terrorist financing, sanctions evasion, structuring transactions to bypass verification thresholds, fraud, phishing, identity theft, or funding accounts with stolen payment methods.",
      "You must not engage in market manipulation (such as wash trading, spoofing, layering, or exploiting stale quotes), deploy unauthorized automated scrapers or bots, attempt to bypass Cloudflare verification, probe or attack Wave servers or APIs, upload malicious files, harass Wave support staff, or interfere with other users' access to the Services.",
      "Violation of this section may result in immediate freezing of funds pending investigation, permanent ban of your account, forfeiture of unearned promotional credits, notification to relevant financial or law-enforcement authorities, and legal claims for resulting damages.",
    ],
  },
  {
    id: "termination",
    h: "15. Suspension, Termination, and Account Deletion",
    p: [
      "You may request permanent closure of your account at any time through Settings once all open disputes, pending withdrawals, active obligations, and review holds are resolved. Note that certain compliance, accounting, and audit records may be retained securely after closure strictly for the minimum period required by law.",
      "Wave may suspend, restrict, or terminate your account or access to specific features with or without prior notice if: (a) required by a court order, subpoena, or regulator; (b) we detect suspected fraud, unauthorized takeover, or high-risk activity; (c) you breach these Terms or fail KYC/AML screening; or (d) we discontinue part of the Services.",
      "Where legally permitted and upon completion of any required compliance review, Wave will make eligible unrestricted funds available for withdrawal to a verified account belonging to you.",
    ],
  },
  {
    id: "ip",
    h: "16. Intellectual Property and Limited License",
    p: [
      "All Wave trademarks, logos, icons, design systems, visual layouts, written content, software source code, pricing displays, and documentation are the exclusive property of Wave Markets or its licensors and are protected by copyright, trademark, and international intellectual property laws.",
      "Subject to your compliance with these Terms, Wave grants you a limited, non-exclusive, non-transferable, revocable license to access and use the Services strictly for their intended personal financial purpose. You may not copy, reverse-engineer, redistribute, frame, sell, or create derivative works from the Services without written permission.",
      "Third-party asset symbols, company logos, and cryptocurrency brand marks displayed on Wave remain the trademarks of their respective owners and are used solely to identify the underlying assets.",
    ],
  },
  {
    id: "liability",
    h: "17. Disclaimers, Limitation of Liability, and Indemnification",
    p: [
      "THE SERVICES ARE PROVIDED ON AN 'AS IS' AND 'AS AVAILABLE' BASIS WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, NON-INFRINGEMENT, UNINTERRUPTED ACCESS, OR ERROR-FREE OPERATION.",
      "TO THE FULLEST EXTENT PERMITTED BY APPLICABLE LAW, WAVE MARKETS, ITS AFFILIATES, OFFICERS, DIRECTORS, EMPLOYEES, AND SERVICE PROVIDERS SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, EXEMPLARY, OR PUNITIVE DAMAGES, OR FOR ANY LOSS OF PROFITS, REVENUES, DATA, GOODWILL, OR TRADING LOSSES ARISING FROM YOUR USE OF THE SERVICES, MARKET VOLATILITY, THIRD-PARTY FEED OUTAGES, OR BLOCKCHAIN ERRORS.",
      "IN NO EVENT SHALL WAVE'S TOTAL AGGREGATE LIABILITY FOR ALL CLAIMS ARISING OUT OF OR RELATING TO THESE TERMS EXCEED THE TOTAL PLATFORM FEES ACTUALLY PAID BY YOU TO WAVE DURING THE TWELVE (12) MONTHS IMMEDIATELY PRECEDING THE EVENT GIVING RISE TO THE CLAIM.",
      "You agree to defend, indemnify, and hold harmless Wave Markets and its personnel from any third-party claims, losses, liabilities, fines, damages, and reasonable legal fees arising from your breach of these Terms, violation of applicable law, submission of inaccurate information, or infringement of any third-party rights.",
    ],
  },
  {
    id: "governing",
    h: "18. Governing Law, Dispute Resolution, Changes, and Contact",
    p: [
      "If you have a dispute or concern regarding the Services, you agree to first contact Wave Support through the in-app support widget or official email support channel and give us at least 30 calendar days to attempt an informal, good-faith resolution before commencing any formal legal action.",
      "Except where prohibited by mandatory local consumer protection laws, any unresolved dispute shall be governed by applicable commercial laws and submitted to binding arbitration or competent courts as specified in your applicable account jurisdiction notice. To the fullest extent permitted by law, disputes must be brought on an individual basis and not as a class or representative action.",
      "Wave may revise these Terms from time to time. We will update the 'Last updated' date and version number at the top of this page and notify users of material changes through the platform or email. Continued use of the Services after revised Terms take effect constitutes your acceptance of the updated Terms. If any provision is held unenforceable, the remaining provisions continue in full force.",
      "For questions regarding these Terms, compliance inquiries, or legal notices, reach out directly through the 24/7 Support Desk inside your Wave dashboard.",
    ],
  },
];

const PRIVACY_SECTIONS: Array<{ id: string; h: string; p: string[] }> = [
  {
    id: "overview",
    h: "1. Privacy Overview",
    p: [
      "Wave collects only the information necessary to operate your multi-asset account, execute trades, prevent fraud and unauthorized access, verify customer identities, and meet legal compliance requirements. We never sell or rent your personal data to advertisers or data brokers.",
    ],
  },
  {
    id: "collect",
    h: "2. Information We Collect",
    p: [
      "Account and identity data: legal name, date of birth, country of residence, email address, verified phone number, optional Telegram handle/ID, government ID documents, proof of address, and live gesture verification images submitted during KYC.",
      "Financial and usage data: cash balances, deposit and withdrawal records, trade history, auto-invest plans, copier settings, watchlist selections, notification preferences, device descriptors, IP address, and sign-in session logs.",
    ],
  },
  {
    id: "use",
    h: "3. How We Use Your Information",
    p: [
      "We use collected data to authenticate your sessions, protect withdrawals with multi-factor checks, execute orders, deliver live portfolio analytics, send account and security notifications, investigate disputes or fraud signals, and comply with legal obligations.",
    ],
  },
  {
    id: "security",
    h: "4. Encryption and Security Safeguards",
    p: [
      "Data in transit is protected using modern TLS encryption. Sensitive identity records and liveness verification artifacts are stored using encrypted vaults with strict role-based admin access controls and audit logging. Payment card CVV codes are discarded immediately and full card numbers are never stored in plaintext.",
      "We apply rate limiting, Cloudflare Turnstile edge protection, hashed authentication tokens, TOTP two-factor authentication, and 24-hour withdrawal security holds to defend accounts against unauthorized activity.",
    ],
  },
  {
    id: "sharing",
    h: "5. How Information Is Shared",
    p: [
      "We share information solely with vetted infrastructure, cloud hosting, email/SMS delivery, market-data, verification, and payment settlement providers under strict confidentiality obligations, or when compelled by valid legal process, court order, or regulatory authority.",
    ],
  },
  {
    id: "retention",
    h: "6. Data Retention and Deletion",
    p: [
      "We retain active account data while your account remains open. Following a verified account deletion request, personal profile information, active sessions, notifications, and preferences are removed or anonymized, except for limited transaction and compliance records that must be kept to meet legal, tax, or anti-fraud obligations.",
    ],
  },
  {
    id: "controls",
    h: "7. Your Privacy Choices and Rights",
    p: [
      "Depending on your location, you may request access to, correction of, or deletion of your personal data, review and terminate active device sessions, delete notifications, toggle balance stealth mode, download plain-text copies of these policies, or initiate account closure directly in Settings.",
    ],
  },
  {
    id: "contact",
    h: "8. Policy Updates and Support Contact",
    p: [
      "We may update this Privacy Policy as our product or regulatory obligations evolve. Material changes will be reflected by an updated version date on this page and notified through the platform. Contact Wave Support anytime through the in-app support widget for privacy requests.",
    ],
  },
];

export function LegalDocumentView({ kind, onBack, onSwitchDoc }: LegalDocumentViewProps) {
  const isTerms = kind === "terms";
  const title = isTerms ? "Terms of Service" : "Privacy Policy";
  const sections = isTerms ? TERMS_SECTIONS : PRIVACY_SECTIONS;

  const downloadPlaintext = () => {
    const content = [
      `WAVE MARKETS - ${title.toUpperCase()}`,
      `Last Updated: ${TERMS_LAST_UPDATED} (${TERMS_VERSION})`,
      "",
      ...sections.flatMap((s) => [s.h, ...s.p, ""]),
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
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            paddingBottom: 16,
            borderBottom: "1px solid var(--border)",
          }}
        >
          <div className="brand-lockup">
            <WaveLogo size={24} />
            <span className="brand-wordmark">Wave Disclosures</span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <span className="meta-tag">{TERMS_VERSION}</span>
            <span className="meta-tag">Updated {TERMS_LAST_UPDATED}</span>
          </div>
        </div>

        <h1 className="auth-heading" style={{ marginBottom: 4 }}>{title}</h1>
        <p className="text-secondary" style={{ fontSize: "0.88rem", lineHeight: 1.55, marginBottom: 8 }}>
          {isTerms
            ? "Please read these Terms carefully before opening an account, funding balances, or placing orders on Wave."
            : "How Wave collects, protects, retains, and respects your personal and financial data."}
        </p>

        <nav aria-label="Document sections" className="legal-toc">
          {sections.map((s) => (
            <a key={s.id} href={`#legal-${s.id}`} className="legal-toc-chip">
              {s.h.split(".")[0]}. {s.h.split(". ")[1]?.split(",")[0]}
            </a>
          ))}
        </nav>

        <div style={{ display: "flex", flexDirection: "column", gap: 22, marginTop: 6 }}>
          {sections.map((s) => (
            <section
              key={s.id}
              id={`legal-${s.id}`}
              style={{ display: "flex", flexDirection: "column", gap: 8, scrollMarginTop: 84 }}
            >
              <h2 style={{ fontSize: "1.02rem", fontWeight: 700, color: "var(--ink)" }}>{s.h}</h2>
              {s.p.map((para, i) => (
                <p
                  key={i}
                  style={{ fontSize: "0.9rem", color: "var(--ink-2)", lineHeight: 1.7, margin: 0 }}
                >
                  {para}
                </p>
              ))}
            </section>
          ))}
        </div>

        <div
          style={{
            marginTop: 18,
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
