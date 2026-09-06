import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PortalApi } from "../../api/portal.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, EmptyState, SearchField, StatusPill } from "../../components/Ui";

// Same kanban-board shape QuotationsList.jsx (internal) uses, scoped to the
// customer's own data (CustomerScopeGuard, backend-side — never client-side).
// `draft` is never in this list — the portal controller hides rep-internal
// drafts from the customer entirely (portal.controller.js's
// loadOwnVisibleQuotation), so there's no draft column to render here.
const COLUMNS = [
  { status: "pending_approval", label: "Pending Approval", dot: "var(--warn-text)" },
  { status: "approved", label: "Approved", dot: "var(--primary)" },
  { status: "negotiation", label: "Negotiation", dot: "var(--gold)" },
  { status: "sent", label: "Sent", dot: "var(--gold-lustre)" },
  { status: "confirmed", label: "Confirmed", dot: "var(--success)" },
  { status: "rejected", label: "Rejected", dot: "var(--danger)" },
];

// This browses ALL of the customer's own quotations across every stage
// (separate from "My Quotations", which stays the flat searchable table) —
// same underlying data, a different, board-shaped way to look at it.
export default function PortalQuotationsBoard() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const { data, loading, error } = useAsync(() => PortalApi.listQuotations({ limit: 100 }), []);

  const filtered = useMemo(() => {
    const rows = data?.data || [];
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter((r) => r.id?.toLowerCase().includes(q) || r.status?.toLowerCase().includes(q));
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
      </div>
      <p className="subtitle">Every quotation of yours, at a glance — grouped by stage.</p>

      <SearchField placeholder="Search by quotation ID or status…" value={search} onChange={(e) => setSearch(e.target.value)} />

      {loading && <Loading />}
      <ErrorAlert message={error} />
      {data && filtered.length === 0 && <EmptyState label="No quotations yet." />}

      {data && filtered.length > 0 && (
        <div className="kanban-board" style={{ marginTop: "1rem" }}>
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
                  <div
                    className="kanban-card"
                    key={q.id}
                    onClick={() => navigate(`/portal/quotations/${q.id}`)}
                    role="button"
                    tabIndex={0}
                  >
                    <div className="top-row">
                      <div>
                        <div className="tier" style={{ opacity: 0.7 }}>Quotation #{q.id.slice(-8)}</div>
                        <div style={{ marginTop: "0.35rem" }}><StatusPill status={q.status} /></div>
                      </div>
                    </div>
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
    </>
  );
}
