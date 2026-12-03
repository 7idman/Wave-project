import type { Tx } from "../types";
import { COINS } from "../data/market";
import { CoinIcon } from "../components/PlatformPrimitives";
import { StockLogo } from "../components/StockLogo";
import { EmptyState } from "../components/PlatformFeedback";
import { ActivityGlyph } from "../components/ProductIcons";
import { ObservatoryIcons } from "../components/ObservatoryIcons";

function renderStatus(status: string) {
  const norm = String(status || "").toLowerCase();
  if (norm === "completed" || norm === "approved") {
    return (
      <span className="status-pill status-pill-ok">
        <ObservatoryIcons.CheckCircle2 size={12} aria-hidden="true" />
        <span>Completed</span>
      </span>
    );
  }
  if (norm === "failed" || norm === "rejected" || norm === "cancelled") {
    return (
      <span className="status-pill status-pill-err">
        <ObservatoryIcons.X size={12} aria-hidden="true" />
        <span>{status}</span>
      </span>
    );
  }
  return (
    <span className="status-pill status-pill-warn">
      <ObservatoryIcons.Clock size={12} aria-hidden="true" />
      <span>{status || "Pending"}</span>
    </span>
  );
}

export function HistoryPage({
  transactions: txs,
  mobile: mob,
}: {
  transactions: Tx[];
  mobile: boolean;
}) {
  return (
    <div className="plate workspace-page workspace-history-page" style={{ padding: 0, overflow: "hidden" }}>
      <div
        className="plate-header"
        style={{ padding: mob ? "14px 16px" : "18px 22px", margin: 0 }}
      >
        <h2 className="plate-title">All Transactions</h2>
        <span className="plate-tag">{txs.length} Records</span>
      </div>

      {txs.length === 0 ? (
        <div style={{ padding: 20 }}>
          <EmptyState
            title="No ledger entries yet"
            description="Every trade execution, fiat deposit, withdrawal, and allocation transfer will be stamped here."
          />
        </div>
      ) : (
        <div className="table-wrapper" style={{ border: 0 }}>
          <table className="wave-table wave-table-responsive">
            <caption>Complete transaction ledger</caption>
            <thead>
              <tr>
                <th scope="col">Type</th>
                <th scope="col">Asset</th>
                <th scope="col">Amount</th>
                <th scope="col">Rate</th>
                <th scope="col">Total</th>
                <th scope="col">Recorded</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {txs.map((tx) => {
                const isCrypto = Boolean(COINS[tx.symbol]);
                return (
                  <tr key={tx.id}>
                    <th scope="row" data-label="Type">
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 8, textTransform: "capitalize", fontWeight: 600 }}>
                        <ActivityGlyph type={tx.type} />
                        {tx.type}
                      </span>
                    </th>
                    <td data-label="Asset">
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                        {isCrypto ? (
                          <CoinIcon symbol={tx.symbol || "USD"} size={24} />
                        ) : (
                          <StockLogo symbol={tx.symbol || "USD"} size={24} />
                        )}
                        <span className="mono" style={{ fontWeight: 600 }}>
                          {tx.symbol || "USD"}
                        </span>
                      </div>
                    </td>
                    <td data-label="Amount" className="mono">
                      {Number(tx.amount ?? 0).toFixed(4)}
                    </td>
                    <td data-label="Rate" className="mono">
                      ${Number(tx.price ?? 0).toLocaleString()}
                    </td>
                    <td data-label="Total" className="mono" style={{ fontWeight: 600 }}>
                      ${Number(tx.total ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td data-label="Recorded" className="muted mono" style={{ fontSize: 12 }}>
                      {new Date(tx.created_at).toLocaleString()}
                    </td>
                    <td data-label="Status">{renderStatus(tx.status)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
