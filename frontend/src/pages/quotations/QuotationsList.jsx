import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { QuotationsApi } from "../../api/quotations.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, SuccessAlert, EmptyState, StatusPill, Modal, ModalRow, SearchField } from "../../components/Ui";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../constants/roles";

// Column order + a dot color per stage — same 7 statuses the backend
// actually has (Quotation.STATUSES), just laid out as a pipeline instead of
// one flat table.
const COLUMNS = [
  { status: "draft", label: "Draft", dot: "var(--text-muted)" },
  { status: "pending_approval", label: "Pending Approval", dot: "var(--warn-text)" },
  { status: "approved", label: "Approved", dot: "var(--primary)" },
  { status: "negotiation", label: "Negotiation", dot: "var(--gold)" },
  { status: "sent", label: "Sent", dot: "var(--gold-lustre)" },
  { status: "confirmed", label: "Confirmed", dot: "var(--success)" },
  { status: "rejected", label: "Rejected", dot: "var(--danger)" },
];

function riskClass(riskLevel) {
  if (riskLevel === "high") return "high";
  if (riskLevel === "medium") return "medium";
  return "none";
}

export default function QuotationsList() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // A page like QuotationDetail navigates back here after an action (submit)
  // instead of lingering on the single record — this is where that action's
  // success message actually gets shown, once, then cleared so a refresh
  // doesn't keep re-showing it.
  const [flashMessage] = useState(location.state?.flashMessage || "");
  useEffect(() => {
    if (location.state?.flashMessage) navigate(location.pathname, { replace: true, state: {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [search, setSearch] = useState("");
  const [tableView, setTableView] = useState(false);
  const [peeking, setPeeking] = useState(null); // the quotation currently shown in the quick-peek modal
  // Fetched once, unfiltered — the board shows every stage at a glance, so a
  // status dropdown (which would only show one column at a time) doesn't fit
  // this view the way it did the old flat table.
  const { data, loading, error } = useAsync(() => QuotationsApi.list({ limit: 100 }), []);

  const canCreate = user.role === ROLES.admin || user.role === ROLES.sales_rep;

  // Matches on customer name, customer ID, OR the quotation's own ID — a rep
  // who only has a quotation number (e.g. from a customer call) doesn't have
  // to know the customer's name to find it.
  const filtered = useMemo(() => {
    const rows = data?.data || [];
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter(
      (r) =>
        r.customerName?.toLowerCase().includes(q) ||
        r.id?.toLowerCase().includes(q) ||
        r.customerId?.toLowerCase().includes(q)
    );
  }, [data, search]);

  const byStatus = useMemo(() => {
    const grouped = {};
    for (const col of COLUMNS) grouped[col.status] = [];
    for (const q of filtered) (grouped[q.status] ||= []).push(q);
    return grouped;
  }, [filtered]);

  return (
    <>
      <div className="page-header">
        <h1>Quotations</h1>
        <div className="btn-row">
          <button className="btn secondary" onClick={() => setTableView((v) => !v)}>
            <span className="material-symbols-outlined" style={{ fontSize: 16, verticalAlign: "-3px", marginRight: 4 }}>
              {tableView ? "view_kanban" : "table_rows"}
            </span>
            {tableView ? "Card view" : "Table view"}
          </button>
          {canCreate && <Link className="btn" to="/quotations/new">New quotation</Link>}
        </div>
      </div>

      <div className="kanban-toolbar">
        <SearchField placeholder="Search by customer name, customer ID, or quotation ID…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <SuccessAlert message={flashMessage} />
      {loading && <Loading />}
      <ErrorAlert message={error} />
      {data && filtered.length === 0 && <EmptyState label="No quotations match." />}

      {/* Card format — click a card for a quick-peek summary (modal), then
          drill into the full editor from there if you need it. */}
      {data && filtered.length > 0 && !tableView && (
        <div className="kanban-board">
          {COLUMNS.map((col) => (
            <div className="kanban-column" key={col.status}>
              <div className="kanban-column-header">
                <span className="title">
                  <span className="dot" style={{ background: col.dot }} />
                  {col.label}
                </span>
                <span className="count">{byStatus[col.status].length}</span>
              </div>
              <div className="kanban-cards">
                {byStatus[col.status].map((q) => (
                  <div className="kanban-card" key={q.id} onClick={() => setPeeking(q)} role="button" tabIndex={0}>
                    <div className="top-row">
                      <div>
                        <div className="customer-name">{q.customerName}</div>
                        <div className="tier">{q.customerTier} tier</div>
                        <div className="tier" style={{ opacity: 0.7 }}>Quotation #{q.id.slice(-8)}</div>
                      </div>
                    </div>
                    {q.riskLevel && q.riskLevel !== "none" && (
                      <span className={`risk-badge ${riskClass(q.riskLevel)}`}>
                        <span className="material-symbols-outlined" style={{ fontSize: 12 }}>warning</span>
                        Risk {q.blendedRiskScore} ({q.riskLevel})
                      </span>
                    )}
                    <div className="bottom-row">
                      <span>{new Date(q.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                ))}
                {byStatus[col.status].length === 0 && (
                  <div className="muted" style={{ fontSize: "0.78rem", padding: "0.5rem 0.25rem" }}>Nothing here.</div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Table format — full list, click a row to go straight to the editor
          (no quick-peek step; this view is for scanning everything at once). */}
      {data && filtered.length > 0 && tableView && (
        <table>
          <thead>
            <tr>
              <th>Quotation ID</th><th>Customer</th><th>Customer ID</th><th>Tier</th><th>Status</th><th>Risk</th><th>Created</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((q) => (
              <tr key={q.id} onClick={() => navigate(`/quotations/${q.id}`)} style={{ cursor: "pointer" }}>
                <td className="code-num" style={{ fontSize: "0.78rem" }}>{q.id}</td>
                <td>{q.customerName}</td>
                <td className="code-num muted" style={{ fontSize: "0.78rem" }}>{q.customerId}</td>
                <td>{q.customerTier}</td>
                <td><StatusPill status={q.status} /></td>
                <td>{q.riskLevel ? `${q.blendedRiskScore ?? 0} (${q.riskLevel})` : "—"}</td>
                <td>{new Date(q.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {peeking && (
        <Modal title={peeking.customerName} icon="request_quote" onClose={() => setPeeking(null)}>
          <ModalRow label="Quotation ID" value={peeking.id} />
          <ModalRow label="Customer ID" value={peeking.customerId} />
          <ModalRow label="Tier" value={peeking.customerTier} />
          <ModalRow label="Status" value={<StatusPill status={peeking.status} />} />
          <ModalRow
            label="Risk"
            value={peeking.riskLevel ? `${peeking.blendedRiskScore} (${peeking.riskLevel})` : "None"}
          />
          <ModalRow label="Created" value={new Date(peeking.createdAt).toLocaleDateString()} />
          <div className="modal-actions">
            <button className="btn secondary" onClick={() => setPeeking(null)}>Dismiss</button>
            <button className="btn" onClick={() => navigate(`/quotations/${peeking.id}`)}>
              Open full details
              <span className="material-symbols-outlined" style={{ fontSize: 16, verticalAlign: "-3px", marginLeft: 4 }}>arrow_forward</span>
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
