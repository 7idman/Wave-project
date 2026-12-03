import { EmptyState, PanelLoading } from "../components/PlatformFeedback";
import { ObservatoryIcons } from "../components/ObservatoryIcons";

export type ReferralData = {
  code: string | null;
  refereeBonus: number;
  referrerBonus: number;
  depositThreshold: number;
  totalEarned: number;
  referrals: { id: number; name: string; status: string; created_at: string }[];
};

type ReferralsPageProps = {
  data: ReferralData | null;
  loading: boolean;
  mobile: boolean;
  notify: (message: string) => void;
};

export function ReferralsPage({
  data: referralData,
  loading: referralLoading,
  notify,
}: ReferralsPageProps) {
  return (
    <div className="grid-2-col workspace-page workspace-referrals-page">
      <div
        className="plate"
        style={{
          background: "var(--ledger-bg)",
          color: "var(--ledger-ink)",
          borderColor: "var(--brass-rule)",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div className="plate-index-stamp">
          <span>REFERRAL LEDGER</span>
          <span>PROGRAM ACTIVE</span>
        </div>

        <h2
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(1.5rem, 1.2rem + 1vw, 2.05rem)",
            fontWeight: 600,
            lineHeight: 1.15,
            color: "var(--ledger-ink)",
          }}
        >
          Give ${referralData?.refereeBonus ?? 5}, earn ${referralData?.referrerBonus ?? 10}.
        </h2>

        <p style={{ color: "var(--ledger-muted)", fontSize: 14, lineHeight: 1.55 }}>
          Share your invitation code below. When a referred member registers and settles at least $
          {referralData?.depositThreshold ?? 100} in deposits, both accounts receive a cash credit immediately.
        </p>

        {referralLoading ? (
          <PanelLoading rows={2} label="Loading referral code" />
        ) : referralData?.code ? (
          <>
            <div style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
              <div
                className="mono"
                style={{
                  flex: 1,
                  padding: "12px 16px",
                  border: "1px solid var(--ledger-rule)",
                  borderRadius: "var(--radius-sm)",
                  background: "rgba(255, 255, 255, 0.06)",
                  color: "var(--ledger-ink)",
                  fontSize: 18,
                  fontWeight: 700,
                  letterSpacing: 3,
                  textAlign: "center",
                }}
              >
                {referralData.code}
              </div>
              <button
                type="button"
                className="btn"
                style={{ background: "var(--wave-mint)", color: "#061018", borderColor: "var(--wave-mint)" }}
                onClick={() => {
                  navigator.clipboard?.writeText(referralData.code!);
                  notify("Referral code copied");
                }}
              >
                <ObservatoryIcons.Copy size={14} aria-hidden="true" />
                <span>Copy</span>
              </button>
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-full"
              style={{ color: "var(--ledger-ink)", borderColor: "var(--ledger-rule)" }}
              onClick={() => {
                navigator.clipboard?.writeText(`${window.location.origin}/signup?ref=${referralData.code}`);
                notify("Shareable invitation link copied");
              }}
            >
              <ObservatoryIcons.ExternalLink size={14} aria-hidden="true" />
              <span>Copy Invitation Link</span>
            </button>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                paddingTop: 16,
                borderTop: "1px solid var(--ledger-rule)",
              }}
            >
              <div>
                <div style={{ fontSize: 12, color: "var(--ledger-muted)" }}>Members Referred</div>
                <div className="mono" style={{ fontSize: 22, fontWeight: 700 }}>
                  {referralData.referrals.length}
                </div>
              </div>
              <div style={{ textAlign: "end" }}>
                <div style={{ fontSize: 12, color: "var(--ledger-muted)" }}>Total Credited</div>
                <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: "var(--brass-rule)" }}>
                  ${Number(referralData.totalEarned || 0).toLocaleString()}
                </div>
              </div>
            </div>
          </>
        ) : (
          <p style={{ color: "var(--ledger-muted)", fontSize: 13 }}>
            Unable to load your referral code — try refreshing your session.
          </p>
        )}
      </div>

      {/* Invited Ledger */}
      <div className="plate" style={{ padding: 0, overflow: "hidden" }}>
        <div className="plate-header" style={{ padding: "16px 20px", margin: 0 }}>
          <h2 className="plate-title">Invitation Status</h2>
          <span className="plate-tag">{referralData?.referrals.length ?? 0} Invited</span>
        </div>

        {!referralData || referralData.referrals.length === 0 ? (
          <div style={{ padding: 20 }}>
            <EmptyState
              compact
              title="No referred members yet"
              description="Share your referral code or invitation link with a colleague or friend to earn dual credits."
            />
          </div>
        ) : (
          <div className="table-wrapper" style={{ border: 0 }}>
            <table className="wave-table wave-table-responsive">
              <caption>Referred members ledger</caption>
              <thead>
                <tr>
                  <th scope="col">Member</th>
                  <th scope="col">Joined</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {referralData.referrals.map((r) => (
                  <tr key={r.id}>
                    <th scope="row" data-label="Member" style={{ fontWeight: 600 }}>
                      {r.name}
                    </th>
                    <td data-label="Joined" className="muted mono" style={{ fontSize: 12 }}>
                      {new Date(r.created_at).toLocaleDateString()}
                    </td>
                    <td data-label="Status">
                      <span
                        className={`status-pill ${
                          r.status === "rewarded" || r.status === "completed" ? "status-pill-ok" : "status-pill-warn"
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
