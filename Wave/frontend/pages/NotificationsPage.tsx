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
    <div className="workspace-content-frame workspace-notifications-page">
      <div className="grid-2-col">
        {/* Alert Channels */}
        <div className="surface-panel">
          <div className="panel-header">
            <h2 className="panel-title">Alert Channels</h2>
            <ObservatoryIcons.Bell size={16} aria-hidden="true" />
          </div>

          <div>
            <div className="setting-row">
              <div>
                <div className="setting-label">Security &amp; Sign-In Alerts</div>
                <div className="setting-desc">
                  Email notice on unrecognized sessions and IP shifts
                </div>
              </div>
              <Toggle
                on={settings.notifications}
                onToggle={onToggleLoginNotifications}
                label="Security and sign-in alerts"
              />
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-label">Order &amp; Execution Receipts</div>
                <div className="setting-desc">
                  Confirmations when spot, auto-invest, or transfer fills clear
                </div>
              </div>
              <Toggle
                on={tradeAlertsOn}
                onToggle={handleToggleTradeAlerts}
                label="Order and execution alerts"
              />
            </div>

            <div className="setting-row">
              <div>
                <div className="setting-label">Balance &amp; Custody Push</div>
                <div className="setting-desc">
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
              <div className="setting-row">
                <div>
                  <div className="setting-label">Admin Queue Push</div>
                  <div className="setting-desc">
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

            <div style={{ paddingTop: 14, borderTop: "1px solid var(--border)" }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={onManagePriceAlerts}>
                <ObservatoryIcons.SlidersHorizontal size={14} aria-hidden="true" />
                <span>Manage Target Price Alerts</span>
              </button>
            </div>
          </div>
        </div>

        {/* Platform Bulletins */}
        <div className="surface-panel">
          <div className="panel-header">
            <h2 className="panel-title">Platform Advisories</h2>
            <span className="meta-tag">{siteUpdates.length} Posted</span>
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
            <div>
              {siteUpdates.map((u) => (
                <div key={u.id} className="activity-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <strong style={{ fontSize: 14, color: "var(--ink)" }}>{u.title}</strong>
                    <span className="text-secondary mono" style={{ fontSize: 12 }}>
                      {new Date(u.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-secondary" style={{ fontSize: 13, lineHeight: 1.5 }}>
                    {u.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Account Activity */}
      <div className="surface-panel">
        <div className="panel-header">
          <h2 className="panel-title">Recent Account Events</h2>
          <span className="meta-tag">{activities.length} Events</span>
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
          <div>
            {activities.map((a) => (
              <div key={a.id} className="activity-row">
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <ActivityGlyph type={a.type} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14, color: "var(--ink)" }}>{a.label}</div>
                    <div className="text-secondary mono" style={{ fontSize: 12 }}>
                      {new Date(a.created_at).toLocaleString()}
                    </div>
                  </div>
                </div>
                {a.amount ? (
                  <span className="mono" style={{ fontWeight: 600, color: "var(--ink)" }}>
                    ${Number(a.amount).toLocaleString()}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Active Sessions */}
      <div className="surface-panel-flush">
        <div className="panel-header">
          <h2 className="panel-title">Active Devices &amp; Sessions</h2>
          <button type="button" className="btn btn-danger-ghost btn-sm" onClick={onLogout}>
            Sign Out This Device
          </button>
        </div>
        {loginHistory.length === 0 ? (
          <div style={{ padding: 20 }}>
            <EmptyState compact title="No active sessions found" description="Sign in again to register this device." />
          </div>
        ) : (
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Authenticated device sessions">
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
                    <td data-label="Signed In" className="text-secondary mono" style={{ fontSize: 12 }}>
                      {new Date(s.login_at).toLocaleString()}
                    </td>
                    <td data-label="Trust">
                      {s.trusted ? (
                        <span className="status-pill status-pill-ok">Trusted</span>
                      ) : (
                        <span className="meta-tag">Standard</span>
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
