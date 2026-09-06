import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { QuotationsApi } from "../../api/quotations.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, StatusPill } from "../../components/Ui";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../constants/roles";

export default function QuotationDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Approvals is the only OTHER place that links into this page — it passes
  // state:{from:"/approvals"} (ApprovalsList.jsx) so the one "back" control
  // here actually returns wherever the visit came from instead of always
  // assuming Quotations (same location.state pattern Login.jsx/QuotationsList.jsx
  // already use elsewhere in this app).
  const backTo = location.state?.from || "/quotations";
  const backLabel = backTo === "/approvals" ? "Back to Approvals" : "Back to Quotations";
  const { data: quotation, error, loading } = useAsync(() => QuotationsApi.getOne(id), [id]);
  const { data: messages, refetch: refetchMessages } = useAsync(() => QuotationsApi.messages(id), [id]);
  const { data: suggestions } = useAsync(() => QuotationsApi.upsellSuggestions(id), [id]);

  const [actionError, setActionError] = useState("");
  const [comment, setComment] = useState("");
  const [posting, setPosting] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const canEdit = user.role === ROLES.admin || user.role === ROLES.sales_rep;

  // Navigates back to the full quotations board instead of lingering on this
  // one record — staying here made it look like submitting only affected
  // this single quotation, when what you actually want to see next is where
  // it landed among everything else.
  async function handleSubmit() {
    setActionError("");
    setSubmitting(true);
    try {
      const result = await QuotationsApi.submit(id);
      const message = result.requiresApproval
        ? `Submitted — routed for approval (${result.approvalLevels.join(" → ")}).`
        : "Submitted — no approval needed, ready to fulfill.";
      navigate("/quotations", { state: { flashMessage: message } });
    } catch (err) {
      setActionError(err.response?.data?.message || "Submit failed");
      setSubmitting(false);
    }
  }

  async function handlePostMessage(e) {
    e.preventDefault();
    if (!comment.trim()) return;
    setPosting(true);
    try {
      await QuotationsApi.postMessage(id, { comment });
      setComment("");
      refetchMessages();
    } catch (err) {
      setActionError(err.response?.data?.message || "Failed to send message");
    } finally {
      setPosting(false);
    }
  }

  if (loading) return <Loading />;
  if (error) return <ErrorAlert message={error} />;
  if (!quotation) return null;

  return (
    <>
      <Link to={backTo} style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem", marginBottom: "0.75rem", fontSize: "0.88rem" }}>
        <span className="material-symbols-outlined" style={{ fontSize: 18 }}>arrow_back</span>
        {backLabel}
      </Link>
      <div className="page-header">
        <h1>{quotation.customerName}</h1>
        <StatusPill status={quotation.status} />
      </div>

      <ErrorAlert message={actionError} />

      <div className="card">
        <div className="grid-2">
          <div><span className="muted">Tier</span><br />{quotation.customerTier}</div>
          <div><span className="muted">Risk score</span><br />{quotation.blendedRiskScore ?? "—"} {quotation.riskLevel ? `(${quotation.riskLevel})` : ""}</div>
        </div>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Lines</h2>
        <table>
          <thead>
            <tr><th>Product</th><th>Qty</th><th>Unit price</th><th>Discount</th><th>Type</th></tr>
          </thead>
          <tbody>
            {quotation.lines.map((line) => (
              <tr key={line.id}>
                <td>{line.product?.name}</td>
                <td>{line.qty}</td>
                <td>${line.unitPrice.toFixed(2)}</td>
                <td>{line.discountPercent}%</td>
                <td>{line.lineType}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {canEdit && quotation.status === "draft" && (
          <div className="btn-row" style={{ marginTop: "1rem" }}>
            <button className="btn" onClick={handleSubmit} disabled={submitting}>
              {submitting ? "Submitting…" : "Submit for approval"}
            </button>
          </div>
        )}

        {quotation.status === "approved" && (
          <div className="btn-row" style={{ marginTop: "1rem" }}>
            <Link className="btn secondary" to={`/fulfillment/${quotation.id}`}>View fulfillment</Link>
          </div>
        )}
      </div>

      {suggestions?.length > 0 && (
        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Upsell suggestions</h2>
          <ul style={{ margin: 0, paddingLeft: "1.2rem" }}>
            {suggestions.map((s) => (
              <li key={s.productId}>{s.productName || s.productId}{s.promoted ? " ⭐" : ""}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="card">
        <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Negotiation</h2>
        <div className="message-thread">
          {(!messages || messages.length === 0) && <p className="muted">No messages yet.</p>}
          {messages?.map((m) => (
            <div key={m.id} className={`message-bubble ${m.authorRole === "customer_portal" ? "from-customer" : "from-internal"}`}>
              <div className="meta">
                {m.authorRole === "customer_portal" ? "Customer" : "Internal"} · {m.type.replace("_", " ")} · {new Date(m.createdAt).toLocaleString()}
              </div>
              {m.comment}
              {m.counterDiscountPercent != null && ` — countered at ${m.counterDiscountPercent}%`}
            </div>
          ))}
        </div>
        {/* quotations:create (which also gates POST .../messages) is
            admin/sales_rep only — sales_manager/finance_ops can read the
            thread but not reply, so no form for them. */}
        {canEdit && (
          <form className="stack" onSubmit={handlePostMessage}>
            <textarea
              placeholder="Write a reply…"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
            <button className="btn secondary" type="submit" disabled={posting}>
              {posting ? "Sending…" : "Send reply"}
            </button>
          </form>
        )}
      </div>
    </>
  );
}
