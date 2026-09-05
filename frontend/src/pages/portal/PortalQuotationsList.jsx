import { useState } from "react";
import { Link } from "react-router-dom";
import { PortalApi } from "../../api/portal.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, EmptyState, StatusPill, ExportButtons } from "../../components/Ui";

const STATUSES = ["draft", "pending_approval", "approved", "rejected", "sent", "negotiation", "confirmed"];
const EXPORT_COLUMNS = [
  { header: "Status", key: "status" },
  { header: "Created", key: (q) => new Date(q.createdAt).toLocaleDateString() },
];

export default function PortalQuotationsList() {
  const [status, setStatus] = useState("");
  const { data, loading, error } = useAsync(() => PortalApi.listQuotations(status ? { status } : {}), [status]);

  return (
    <>
      <div className="page-header">
        <h1>My Quotations</h1>
        {data && <ExportButtons title="My Quotations" columns={EXPORT_COLUMNS} rows={data.data} filename="my-quotations" />}
      </div>

      <div className="field" style={{ maxWidth: 220, marginBottom: "1rem" }}>
        <label htmlFor="status">Filter by status</label>
        <select id="status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
        </select>
      </div>

      {loading && <Loading />}
      <ErrorAlert message={error} />
      {data && data.data.length === 0 && <EmptyState label={status ? `No ${status.replace("_", " ")} quotations.` : "No quotations yet."} />}

      {data && data.data.length > 0 && (
        <table>
          <thead><tr><th>Status</th><th>Created</th></tr></thead>
          <tbody>
            {data.data.map((q) => (
              <tr key={q.id}>
                <td><Link to={`/portal/quotations/${q.id}`}><StatusPill status={q.status} /></Link></td>
                <td>{new Date(q.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
