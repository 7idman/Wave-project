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
    <div className="workspace-content-frame workspace-referrals-page">
      <div className="grid-2-col">
        <div className="service-intro-band">
          <span className="meta-tag">Referral Program · Active</span>

          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(1.45rem, 1.15rem + 0.95vw, 1.95rem)",
              fontWeight: 700,
              letterSpacing: "-0.02em",
              lineHeight: 1.15,
              color: "var(--ink)",
            }}
          >
            Give ${referralData?.refereeBonus ?? 5}, earn ${referralData?.referrerBonus ?? 10}.
          </h2>

          <p className="text-secondary" style={{ fontSize: 14, lineHeight: 1.6 }}>
            Share your invitation code below. When a referred member registers and settles at least $
            {referralData?.depositThreshold ?? 100} in deposits, both accounts receive a cash credit immediately.
          </p>

          {referralLoading ? (
            <PanelLoading rows={2} label="Loading referral code" />
          ) : referralData?.code ? (
            <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "stretch", flexWrap: "wrap" }}>
                <div className="referral-code-box" aria-label="Referral code">
                  {referralData.code}
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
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
                  gap: 16,
                  paddingTop: 16,
                  marginTop: 4,
                  borderTop: "1px solid var(--border)",
                }}
              >
                <div>
                  <div className="text-secondary" style={{ fontSize: 12 }}>
                    Members Referred
                  </div>
                  <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: "var(--ink)" }}>
                    {referralData.referrals.length}
                  </div>
                </div>
                <div style={{ textAlign: "end" }}>
                  <div className="text-secondary" style={{ fontSize: 12 }}>
                    Total Credited
                  </div>
                  <div className="mono positive" style={{ fontSize: 22, fontWeight: 700 }}>
                    ${Number(referralData.totalEarned || 0).toLocaleString()}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-secondary" style={{ fontSize: 13 }}>
              Unable to load your referral code — try refreshing your session.
            </p>
          )}
        </div>

        {/* Invited Ledger */}
        <div className="surface-panel-flush">
          <div className="panel-header">
            <h2 className="panel-title">Invitation Status</h2>
            <span className="meta-tag">{referralData?.referrals.length ?? 0} Invited</span>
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
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Referred members">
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
                      <td data-label="Joined" className="text-secondary mono" style={{ fontSize: 12 }}>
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
    </div>
  );
}
