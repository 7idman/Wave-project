import { useMemo, useState } from "react";
import type { Tx } from "../types";
import { COINS } from "../data/market";
import { CoinIcon, Modal } from "../components/PlatformPrimitives";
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
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedTx, setSelectedTx] = useState<Tx | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return txs.filter((tx) => {
      if (typeFilter !== "all" && String(tx.type || "").toLowerCase() !== typeFilter) return false;
      if (dateFrom) {
        const day = new Date(tx.created_at).toISOString().slice(0, 10);
        if (day < dateFrom) return false;
      }
      if (dateTo) {
        const day = new Date(tx.created_at).toISOString().slice(0, 10);
        if (day > dateTo) return false;
      }
      if (!q) return true;
      return (
        String(tx.symbol || "").toLowerCase().includes(q) ||
        String(tx.type || "").toLowerCase().includes(q) ||
        String(tx.status || "").toLowerCase().includes(q) ||
        String(tx.id || "").toLowerCase().includes(q)
      );
    });
  }, [txs, search, typeFilter, dateFrom, dateTo]);

  const hasFilters = Boolean(search || typeFilter !== "all" || dateFrom || dateTo);

  const exportCsv = () => {
    const csv = [
      "ID,Type,Symbol,Amount,Price,Total,Status,Date",
      ...filtered.map((t) =>
        [
          t.id,
          t.type,
          t.symbol || "USD",
          Number(t.amount ?? 0),
          Number(t.price ?? 0),
          Number(t.total ?? 0),
          t.status || "completed",
          new Date(t.created_at).toISOString(),
        ].join(","),
      ),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "wave-ledger.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="workspace-content-frame workspace-history-page">
      <div className="surface-panel-flush">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">All Transactions</h2>
            <p className="text-secondary" style={{ fontSize: 12.5, marginTop: 2 }}>
              Showing {filtered.length} of {txs.length} ledger records
            </p>
          </div>
          <div className="filter-toolbar">
            <span className="meta-tag">{filtered.length} Records</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={exportCsv}
              disabled={filtered.length === 0}
            >
              <ObservatoryIcons.Download size={13} aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <div
          style={{
            padding: mob ? "12px 14px" : "12px 20px",
            borderBottom: "1px solid var(--border)",
            backgroundColor: "var(--bg-subtle)",
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            alignItems: "center",
          }}
        >
          <div style={{ flex: "1 1 180px", minInlineSize: 160 }}>
            <label htmlFor="history-search" className="visually-hidden">
              Search ledger
            </label>
            <input
              id="history-search"
              type="search"
              className="input"
              placeholder="Search asset, type, or ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="history-type" className="visually-hidden">
              Filter by transaction type
            </label>
            <select
              id="history-type"
              className="select"
              style={{ width: "auto" }}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="all">All types</option>
              <option value="buy">Buy</option>
              <option value="sell">Sell</option>
              <option value="deposit">Deposit</option>
              <option value="withdraw">Withdraw</option>
              <option value="investment">Investment</option>
            </select>
          </div>
          <div>
            <label htmlFor="history-date-from" className="visually-hidden">
              From date
            </label>
            <input
              id="history-date-from"
              type="date"
              className="input"
              style={{ width: "auto" }}
              value={dateFrom}
              aria-label="From date"
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="history-date-to" className="visually-hidden">
              To date
            </label>
            <input
              id="history-date-to"
              type="date"
              className="input"
              style={{ width: "auto" }}
              value={dateTo}
              aria-label="To date"
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>
          {hasFilters && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setSearch("");
                setTypeFilter("all");
                setDateFrom("");
                setDateTo("");
              }}
            >
              Clear
            </button>
          )}
        </div>

        {filtered.length === 0 ? (
          <div style={{ padding: 20 }}>
            <EmptyState
              title={txs.length === 0 ? "No ledger entries yet" : "No matching transactions"}
              description={
                txs.length === 0
                  ? "Every trade execution, fiat deposit, withdrawal, and allocation transfer will be stamped here."
                  : "Adjust or reset your search query or date filters to view matching ledger records."
              }
            >
              {hasFilters && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setSearch("");
                    setTypeFilter("all");
                    setDateFrom("");
                    setDateTo("");
                  }}
                >
                  Reset Filters
                </button>
              )}
            </EmptyState>
          </div>
        ) : (
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Transaction ledger">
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
                {filtered.map((tx) => {
                  const isCrypto = Boolean(COINS[tx.symbol]);
                  return (
                    <tr key={tx.id} data-clickable="true" onClick={() => setSelectedTx(tx)}>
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
                      <td data-label="Recorded" className="text-secondary mono" style={{ fontSize: 12 }}>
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

      <Modal open={Boolean(selectedTx)} onClose={() => setSelectedTx(null)} title="Transaction Details">
        {selectedTx && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="order-summary-box">
              <div className="order-summary-row">
                <span className="label">Type</span>
                <span className="val" style={{ textTransform: "capitalize" }}>{selectedTx.type}</span>
              </div>
              <div className="order-summary-row">
                <span className="label">Asset</span>
                <span className="val">{selectedTx.symbol || "USD"}</span>
              </div>
              <div className="order-summary-row">
                <span className="label">Units</span>
                <span className="val">{Number(selectedTx.amount ?? 0).toFixed(4)}</span>
              </div>
              <div className="order-summary-row">
                <span className="label">Execution Rate</span>
                <span className="val">${Number(selectedTx.price ?? 0).toLocaleString()}</span>
              </div>
              <div className="order-summary-row">
                <span className="label">Total Value</span>
                <span className="val">
                  ${Number(selectedTx.total ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="order-summary-row">
                <span className="label">Timestamp</span>
                <span className="val">{new Date(selectedTx.created_at).toLocaleString()}</span>
              </div>
              <div className="order-summary-row">
                <span className="label">Status</span>
                <span>{renderStatus(selectedTx.status)}</span>
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-full" onClick={() => setSelectedTx(null)}>
              Close
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
