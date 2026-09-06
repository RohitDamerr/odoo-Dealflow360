import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { PortalApi } from "../../api/portal.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, SuccessAlert, EmptyState, StatusPill, ExportButtons } from "../../components/Ui";

const STATUSES = ["draft", "pending_approval", "approved", "rejected", "sent", "negotiation", "confirmed"];
const EXPORT_COLUMNS = [
  { header: "Status", key: "status" },
  { header: "Created", key: (q) => new Date(q.createdAt).toLocaleDateString() },
];

export default function PortalQuotationsList() {
  const navigate = useNavigate();
  const location = useLocation();
  // Same one-time flash-message pattern QuotationsList.jsx uses after a
  // submit — PortalProductsList.jsx navigates here with one after a
  // successful self-service request.
  const [flashMessage] = useState(location.state?.flashMessage || "");
  useEffect(() => {
    if (location.state?.flashMessage) navigate(location.pathname, { replace: true, state: {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [status, setStatus] = useState("");
  const { data, loading, error } = useAsync(() => PortalApi.listQuotations({ mine: true, ...(status ? { status } : {}) }), [status]);

  return (
    <>
      <div className="page-header">
        <h1>My Quotations</h1>
        {data && <ExportButtons title="My Quotations" columns={EXPORT_COLUMNS} rows={data.data} filename="my-quotations" />}
      </div>

      <SuccessAlert message={flashMessage} />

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
              <tr key={q.id} onClick={() => navigate(`/portal/quotations/${q.id}`)} style={{ cursor: "pointer" }}>
                <td><StatusPill status={q.status} /></td>
                <td>{new Date(q.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
