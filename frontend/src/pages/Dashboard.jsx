import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { DashboardApi } from "../api/dashboard.api";
import { useAsync } from "../hooks/useAsync";
import { Loading, ErrorAlert } from "../components/Ui";
import { ROLES } from "../constants/roles";

export default function Dashboard() {
  const { user } = useAuth();
  // sales_rep sees only their own numbers — the backend force-scopes repId to
  // the caller for that role regardless of what's asked for, so no need to
  // pass anything special here.
  const { data: summary, loading, error } = useAsync(() => DashboardApi.reports(), []);
  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState(false);

  // These previously fired without awaiting or catching anything — if the
  // export failed server-side (expired token, etc.), the client silently did
  // nothing, or (see dashboard.api.js's downloadViaBlob fix) could even
  // download the raw error JSON disguised as a .pdf/.xlsx. Now the real error
  // surfaces instead.
  async function handleExport(fn) {
    setExportError("");
    setExporting(true);
    try {
      await fn();
    } catch (err) {
      setExportError(err.message || "Export failed");
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <div className="page-header">
        <h1>Welcome, {user.name.split(" ")[0]}</h1>
      </div>

      {loading && <Loading />}
      <ErrorAlert message={error} />

      {summary && (
        <>
          <div className="grid-cards" style={{ marginBottom: "1rem" }}>
            <div className="stat-card">
              <div className="label"><span className="material-symbols-outlined">request_quote</span>Quotes Created</div>
              <div className="value">{summary.quotesCreated}</div>
              <div className="sub">{user.role === ROLES.sales_rep ? "Your own quotations" : "Across the whole pipeline"}</div>
            </div>
            <div className="stat-card">
              <div className="label"><span className="material-symbols-outlined">warning_amber</span>Avg Blended Risk</div>
              <div className="value">{summary.avgBlendedRiskScore.toFixed(2)}</div>
              <div className="sub">Discount overage score</div>
            </div>
            {summary.topDiscountedProduct && (
              <div className="stat-card">
                <div className="label"><span className="material-symbols-outlined">sell</span>Top Discounted</div>
                <div className="value">{summary.topDiscountedProduct.avgDiscountPercent.toFixed(1)}%</div>
                <div className="sub">{summary.topDiscountedProduct.productName}</div>
              </div>
            )}
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: "1rem" }}>By status</h2>
            <table>
              <thead>
                <tr><th>Status</th><th>Count</th></tr>
              </thead>
              <tbody>
                {summary.byStatus.map((row) => (
                  <tr key={row.status}><td>{row.status}</td><td>{row.count}</td></tr>
                ))}
              </tbody>
            </table>
          </div>

          <ErrorAlert message={exportError} />
          <div className="btn-row">
            <button className="btn secondary" disabled={exporting} onClick={() => handleExport(() => DashboardApi.exportPdf())}>
              {exporting ? "Exporting…" : "Export PDF"}
            </button>
            <button className="btn secondary" disabled={exporting} onClick={() => handleExport(() => DashboardApi.exportXlsx())}>
              {exporting ? "Exporting…" : "Export Excel"}
            </button>
          </div>
        </>
      )}
    </>
  );
}
