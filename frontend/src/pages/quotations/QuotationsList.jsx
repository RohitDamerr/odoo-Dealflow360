import { useState } from "react";
import { Link } from "react-router-dom";
import { QuotationsApi } from "../../api/quotations.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, EmptyState, StatusPill } from "../../components/Ui";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../constants/roles";

const STATUSES = ["draft", "pending_approval", "approved", "rejected", "sent", "negotiation", "confirmed"];

export default function QuotationsList() {
  const { user } = useAuth();
  const [status, setStatus] = useState("");
  const { data, loading, error } = useAsync(() => QuotationsApi.list(status ? { status } : {}), [status]);

  const canCreate = user.role === ROLES.admin || user.role === ROLES.sales_rep;

  return (
    <>
      <div className="page-header">
        <h1>Quotations</h1>
        {canCreate && <Link className="btn" to="/quotations/new">New quotation</Link>}
      </div>

      <div className="field" style={{ maxWidth: 220, marginBottom: "1rem" }}>
        <label htmlFor="status">Filter by status</label>
        <select id="status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {loading && <Loading />}
      <ErrorAlert message={error} />

      {data && data.data.length === 0 && <EmptyState label="No quotations yet." />}

      {data && data.data.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Customer</th><th>Tier</th><th>Status</th><th>Risk</th><th>Created</th>
            </tr>
          </thead>
          <tbody>
            {data.data.map((q) => (
              <tr key={q.id}>
                <td><Link to={`/quotations/${q.id}`}>{q.customerName}</Link></td>
                <td>{q.customerTier}</td>
                <td><StatusPill status={q.status} /></td>
                <td>{q.riskLevel ? `${q.blendedRiskScore ?? 0} (${q.riskLevel})` : "—"}</td>
                <td>{new Date(q.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
