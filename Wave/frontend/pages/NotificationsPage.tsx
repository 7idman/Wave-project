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
  tradeAlerts?: boolean;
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
  tradeAlerts,
  onTradeAlerts,
  onManagePriceAlerts,
  onToggleBalancePush,
  onToggleAdminPush,
  onSignOutDevice,
  onRevokeDeviceTrust,
  onLogout,
}: NotificationsPageProps) {
  const [localTradeAlertsOn, setLocalTradeAlertsOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem("wave_trade_alerts") !== "false";
    } catch {
      return true;
    }
  });
  const tradeAlertsOn = typeof tradeAlerts === "boolean" ? tradeAlerts : localTradeAlertsOn;

  const handleToggleTradeAlerts = () => {
    if (typeof tradeAlerts !== "boolean") {
      setLocalTradeAlertsOn((prev) => {
        const next = !prev;
        try {
          localStorage.setItem("wave_trade_alerts", String(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    }
    onTradeAlerts();
  };

  return (
    <div className="workspace-content-frame workspace-notifications-page">
      <div className="grid-2-col">
        {/* Alert Channels */}
        <div className="surface-panel">
          <div className="panel-header">
            <h2 className="panel-title">Notifications</h2>
            <ObservatoryIcons.Bell size={16} aria-hidden="true" />
          </div>

          <div>
            <div className="setting-row">
              <div>
                <div className="setting-label">Security &amp; Sign-In Alerts</div>
                <div className="setting-desc">
                  Email alerts for new sign-ins or unfamiliar locations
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
                <div className="setting-label">Trade Confirmations</div>
                <div className="setting-desc">
                  Alerts when your trades, plans, or transfers complete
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
                <div className="setting-label">Balance Alerts</div>
                <div className="setting-desc">
                  Browser alerts when deposits or withdrawals update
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
                  <div className="setting-label">Review Queue Alerts</div>
                  <div className="setting-desc">
                    Instant alerts when verifications or deposits need review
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
                <span>Price Alerts</span>
              </button>
            </div>
          </div>
        </div>

        {/* Platform Bulletins */}
        <div className="surface-panel">
          <div className="panel-header">
            <h2 className="panel-title">Platform Updates</h2>
            <span className="meta-tag">{siteUpdates.length} Updates</span>
          </div>
          {notificationLoading ? (
            <PanelLoading rows={3} label="Loading platform updates" />
          ) : siteUpdates.length === 0 ? (
            <EmptyState
              compact
              title="No updates yet"
              description="Product news and service updates appear here."
            />
          ) : (
            <div>
              {siteUpdates.map((u) => (
                <div key={u.id} className="activity-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4 }}>
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, minInlineSize: 0 }}>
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
          <h2 className="panel-title">Recent Activity</h2>
          <span className="meta-tag">{activities.length} Events</span>
        </div>
        {notificationLoading ? (
          <PanelLoading rows={3} label="Loading recent account activity" />
        ) : activities.length === 0 ? (
          <EmptyState
            compact
            title="No recent activity"
            description="Your orders, deposits, profile updates, and alerts will appear here."
          />
        ) : (
          <div>
            {activities.map((a) => (
              <div key={a.id} className="activity-row">
                <div style={{ display: "flex", alignItems: "center", gap: 10, minInlineSize: 0 }}>
                  <ActivityGlyph type={a.type} />
                  <div style={{ minInlineSize: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, color: "var(--ink)", overflowWrap: "anywhere" }}>{a.label}</div>
                    <div className="text-secondary mono" style={{ fontSize: 12 }}>
                      {new Date(a.created_at).toLocaleString()}
                    </div>
                  </div>
                </div>
                {a.amount ? (
                  <span className="mono" style={{ fontWeight: 600, color: "var(--ink)", flexShrink: 0 }}>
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
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Active devices and sessions">
            <table className="wave-table wave-table-responsive">
              <caption>Active devices and sessions</caption>
              <thead>
                <tr>
                  <th scope="col">Device</th>
                  <th scope="col">Signed In</th>
                  <th scope="col">Status</th>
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
                    <td data-label="Status">
                      {s.trusted ? (
                        <span className="status-pill status-pill-ok">Trusted</span>
                      ) : (
                        <span className="meta-tag">Signed in</span>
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
