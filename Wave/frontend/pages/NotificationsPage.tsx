import { useState } from "react";
import type { Activity, AppSettings, LoginEvent, SiteUpdate } from "../types/platform";
import { EmptyState, PanelLoading } from "../components/PlatformFeedback";
import { Toggle } from "../components/PlatformPrimitives";
import { ActivityGlyph } from "../components/ProductIcons";
import { ObservatoryIcons } from "../components/ObservatoryIcons";

type NotificationsPageProps = {
  settings: AppSettings;
  isAdmin: boolean;
  balancePushSubscribed: boolean;
  balancePushBusy: boolean;
  pushSubscribed: boolean;
  pushBusy: boolean;
  loading: boolean;
  siteUpdates: SiteUpdate[];
  loginHistory: LoginEvent[];
  activities: Activity[];
  onToggleLoginNotifications: () => void;
  onTradeAlerts: () => void;
  onManagePriceAlerts: () => void;
  onToggleBalancePush: () => void;
  onToggleAdminPush: () => void;
  onSignOutDevice: (session: LoginEvent) => void;
  onRevokeDeviceTrust: (session: LoginEvent) => void;
  onLogout: () => void;
};

export function NotificationsPage({
  settings,
  isAdmin,
  balancePushSubscribed,
  balancePushBusy,
  pushSubscribed,
  pushBusy,
  loading: notificationLoading,
  siteUpdates,
  loginHistory,
  activities,
  onToggleLoginNotifications,
  onTradeAlerts,
  onManagePriceAlerts,
  onToggleBalancePush,
  onToggleAdminPush,
  onSignOutDevice,
  onRevokeDeviceTrust,
  onLogout,
}: NotificationsPageProps) {
  const [tradeAlertsOn, setTradeAlertsOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem("wave_trade_alerts") !== "false";
    } catch {
      return true;
    }
  });

  const handleToggleTradeAlerts = () => {
    setTradeAlertsOn((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("wave_trade_alerts", String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    onTradeAlerts();
  };

  return (
    <div className="workspace-page workspace-notifications-page" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="grid-2-col">
        {/* Alert Channels */}
        <div className="plate">
          <div className="plate-header">
            <h2 className="plate-title">Alert Channels</h2>
            <ObservatoryIcons.Bell size={16} aria-hidden="true" />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Security & Sign-In Alerts</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  Email notice on unrecognized sessions and IP shifts
                </div>
              </div>
              <Toggle
                on={settings.notifications}
                onToggle={onToggleLoginNotifications}
                label="Security and sign-in alerts"
              />
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Order & Execution Receipts</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  Confirmations when spot, auto-invest, or transfer fills clear
                </div>
              </div>
              <Toggle
                on={tradeAlertsOn}
                onToggle={handleToggleTradeAlerts}
                label="Order and execution alerts"
              />
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Balance & Custody Push</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  Browser push notices for deposits and withdrawals
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={balancePushBusy}
                onClick={onToggleBalancePush}
              >
                {balancePushBusy ? "Updating…" : balancePushSubscribed ? "Enabled" : "Enable"}
              </button>
            </div>

            {isAdmin && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>Admin Queue Push</div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Real-time alert when member verification or funding awaits review
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={pushBusy}
                  onClick={onToggleAdminPush}
                >
                  {pushBusy ? "Updating…" : pushSubscribed ? "Subscribed" : "Subscribe"}
                </button>
              </div>
            )}

            <div style={{ paddingTop: 10, borderTop: "1px solid var(--border)" }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={onManagePriceAlerts}>
                <ObservatoryIcons.SlidersHorizontal size={14} aria-hidden="true" />
                <span>Manage Target Price Alerts</span>
              </button>
            </div>
          </div>
        </div>

        {/* Platform Bulletins */}
        <div className="plate">
          <div className="plate-header">
            <h2 className="plate-title">Platform Advisories</h2>
            <span className="plate-tag">{siteUpdates.length} Posted</span>
          </div>
          {notificationLoading ? (
            <PanelLoading rows={3} label="Loading platform updates" />
          ) : siteUpdates.length === 0 ? (
            <EmptyState
              compact
              title="No active advisories"
              description="System release notes and maintenance bulletins appear here."
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {siteUpdates.map((u) => (
                <div key={u.id} style={{ paddingBottom: 10, borderBottom: "1px solid var(--border)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <strong style={{ fontSize: 14 }}>{u.title}</strong>
                    <span className="muted mono" style={{ fontSize: 11 }}>
                      {new Date(u.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                    {u.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Account Activity — Fixed missing empty state */}
      <div className="plate">
        <div className="plate-header">
          <h2 className="plate-title">Recent Account Events</h2>
          <span className="plate-tag">{activities.length} Events</span>
        </div>
        {notificationLoading ? (
          <PanelLoading rows={3} label="Loading recent account activity" />
        ) : activities.length === 0 ? (
          <EmptyState
            compact
            title="No logged events yet"
            description="Your orders, deposits, profile edits, and alert triggers will appear in chronological order."
          />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {activities.map((a) => (
              <div
                key={a.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: "10px 0",
                  borderBottom: "1px solid var(--border)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <ActivityGlyph type={a.type} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{a.label}</div>
                    <div className="muted mono" style={{ fontSize: 11 }}>
                      {new Date(a.created_at).toLocaleString()}
                    </div>
                  </div>
                </div>
                {a.amount ? (
                  <span className="mono" style={{ fontWeight: 600 }}>
                    ${Number(a.amount).toLocaleString()}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Active Sessions */}
      <div className="plate" style={{ padding: 0, overflow: "hidden" }}>
        <div className="plate-header" style={{ padding: "16px 20px", margin: 0 }}>
          <h2 className="plate-title">Active Devices &amp; Sessions</h2>
          <button type="button" className="btn btn-danger-ghost btn-sm" onClick={onLogout}>
            Sign Out This Device
          </button>
        </div>
        {loginHistory.length === 0 ? (
          <div style={{ padding: 20 }}>
            <EmptyState compact title="No active sessions found" description="Sign in again to register this device." />
          </div>
        ) : (
          <div className="table-wrapper" style={{ border: 0 }}>
            <table className="wave-table wave-table-responsive">
              <caption>Authenticated device sessions</caption>
              <thead>
                <tr>
                  <th scope="col">Device</th>
                  <th scope="col">Signed In</th>
                  <th scope="col">Trust</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loginHistory.map((s) => (
                  <tr key={s.id}>
                    <th scope="row" data-label="Device">
                      <span style={{ fontWeight: 600 }}>{s.device}</span>{" "}
                      {s.current && <span className="status-pill status-pill-ok">Current</span>}
                    </th>
                    <td data-label="Signed In" className="mono" style={{ fontSize: 12 }}>
                      {new Date(s.login_at).toLocaleString()}
                    </td>
                    <td data-label="Trust">
                      {s.trusted ? (
                        <span className="status-pill status-pill-ok">Trusted</span>
                      ) : (
                        <span className="status-pill">Standard</span>
                      )}
                    </td>
                    <td data-label="Actions">
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {s.trusted && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onRevokeDeviceTrust(s)}
                          >
                            Revoke Trust
                          </button>
                        )}
                        {!s.current && (
                          <button
                            type="button"
                            className="btn btn-danger-ghost btn-sm"
                            onClick={() => onSignOutDevice(s)}
                          >
                            End Session
                          </button>
                        )}
                      </div>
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
