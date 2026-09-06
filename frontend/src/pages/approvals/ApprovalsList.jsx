import { useState } from "react";
import { Link } from "react-router-dom";
import { ApprovalsApi } from "../../api/approvals.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, SuccessAlert, EmptyState, StatusPill, ViewToggle, ExportButtons, RecordCard } from "../../components/Ui";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../constants/roles";

const EXPORT_COLUMNS = [
  { header: "Customer", key: "quotation.customerName" },
  { header: "Level", key: "level" },
  { header: "Risk Score", key: "quotation.blendedRiskScore" },
  { header: "Risk Level", key: "quotation.riskLevel" },
  { header: "Status", key: "status" },
];

// approvals:read is shared (admin/sales_manager/finance_ops all see every
// pending request, regardless of level) but approvals:act is level-matched —
// a sales_manager can only act on a "manager" level request, finance_ops
// only on "finance" (backend: approvalRouting.service.js's
// _assertActorCanAct). Showing Approve/Reject on a level the caller can't
// actually act on would just 403 on click, so gate it in the UI too.
function canActOn(actorRole, level) {
  if (actorRole === ROLES.admin) return true;
  if (actorRole === ROLES.sales_manager) return level === "manager";
  if (actorRole === ROLES.finance_ops) return level === "finance";
  return false;
}

export default function ApprovalsList() {
  const { user } = useAuth();
  const [status, setStatus] = useState("pending");
  const { data, loading, error, refetch } = useAsync(() => ApprovalsApi.list(status ? { status } : {}), [status]);
  const [actionError, setActionError] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [reasonFor, setReasonFor] = useState(null); // approval id currently prompting for a reason
  const [reason, setReason] = useState("");
  const [view, setView] = useState("table");

  async function act(fn, id) {
    setActionError("");
    setActionMsg("");
    try {
      await fn(id);
      setActionMsg("Done.");
      refetch();
    } catch (err) {
      setActionError(err.response?.data?.message || "Action failed");
    }
  }

  async function submitReason(kind) {
    if (!reason.trim()) return;
    const fn = kind === "reject" ? ApprovalsApi.reject : ApprovalsApi.returnForRevision;
    await act((id) => fn(id, reason), reasonFor);
    setReasonFor(null);
    setReason("");
  }

  return (
    <>
      <div className="page-header">
        <h1>Approvals</h1>
        <div className="btn-row">
          <ViewToggle view={view} onChange={setView} />
          {data && <ExportButtons title="Approvals" columns={EXPORT_COLUMNS} rows={data.data} filename="approvals" />}
        </div>
      </div>

      <div className="field" style={{ maxWidth: 220, marginBottom: "1rem" }}>
        <label htmlFor="status">Status</label>
        <select id="status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="returned">Returned</option>
          <option value="">All</option>
        </select>
      </div>

      {loading && <Loading />}
      <ErrorAlert message={error || actionError} />
      <SuccessAlert message={actionMsg} />

      {data && data.data.length === 0 && <EmptyState label="Nothing here." />}

      {data && data.data.length > 0 && view === "card" && (
        <div className="record-grid">
          {data.data.map((req) => (
            <RecordCard
              key={req.id}
              title={req.quotation.customerName}
              fields={[
                { label: "Level", value: req.level },
                { label: "Risk", value: `${req.quotation.blendedRiskScore ?? "—"} ${req.quotation.riskLevel ? `(${req.quotation.riskLevel})` : ""}` },
                { label: "Status", value: <StatusPill status={req.status} /> },
                {
                  label: "",
                  value:
                    req.status === "pending" && canActOn(user.role, req.level) ? (
                      <div className="btn-row">
                        <button className="btn small" onClick={() => act(ApprovalsApi.approve, req.id)}>Approve</button>
                        <button className="btn secondary small" onClick={() => setReasonFor(req.id)}>Reject/Return</button>
                      </div>
                    ) : req.status === "pending" ? (
                      <span className="muted" style={{ fontSize: "0.82rem" }}>Waiting on {req.level}</span>
                    ) : (
                      <Link to={`/quotations/${req.quotationId}`} state={{ from: "/approvals" }}>View quotation</Link>
                    ),
                },
              ]}
            />
          ))}
        </div>
      )}

      {data && data.data.length > 0 && view === "table" && (
        <table>
          <thead>
            <tr><th>Customer</th><th>Level</th><th>Risk</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {data.data.map((req) => (
              <tr key={req.id}>
                <td><Link to={`/quotations/${req.quotationId}`} state={{ from: "/approvals" }}>{req.quotation.customerName}</Link></td>
                <td>{req.level}</td>
                <td>{req.quotation.blendedRiskScore ?? "—"} {req.quotation.riskLevel ? `(${req.quotation.riskLevel})` : ""}</td>
                <td><StatusPill status={req.status} /></td>
                <td>
                  {req.status === "pending" && canActOn(user.role, req.level) && (
                    <div className="btn-row">
                      <button className="btn small" onClick={() => act(ApprovalsApi.approve, req.id)}>Approve</button>
                      <button className="btn secondary small" onClick={() => setReasonFor(req.id)}>Reject / Return</button>
                    </div>
                  )}
                  {req.status === "pending" && !canActOn(user.role, req.level) && (
                    <span className="muted" style={{ fontSize: "0.82rem" }}>Waiting on {req.level}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {reasonFor && (
        <div className="card pop-card" style={{ marginTop: "1rem" }}>
          <div className="field">
            <label>Reason (required)</label>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why?" />
          </div>
          <div className="btn-row" style={{ marginTop: "0.6rem" }}>
            <button className="btn danger small" onClick={() => submitReason("reject")}>Confirm reject</button>
            <button className="btn secondary small" onClick={() => submitReason("return")}>Confirm return</button>
            <button className="btn secondary small" onClick={() => { setReasonFor(null); setReason(""); }}>Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}
