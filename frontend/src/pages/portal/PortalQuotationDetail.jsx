import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PortalApi } from "../../api/portal.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, SuccessAlert, StatusPill } from "../../components/Ui";

const NEGOTIABLE = ["approved", "sent", "negotiation"];

export default function PortalQuotationDetail() {
  const { id } = useParams();
  const { data: quotation, error, loading, refetch } = useAsync(() => PortalApi.getQuotation(id), [id]);
  const { data: messages, refetch: refetchMessages } = useAsync(() => PortalApi.messages(id), [id]);

  const [comment, setComment] = useState("");
  const [counterLineId, setCounterLineId] = useState("");
  const [counterPercent, setCounterPercent] = useState("");
  const [counterReason, setCounterReason] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const negotiable = quotation && NEGOTIABLE.includes(quotation.status);

  async function handleComment(e) {
    e.preventDefault();
    if (!comment.trim()) return;
    setBusy(true);
    setActionError("");
    try {
      await PortalApi.comment(id, { comment });
      setComment("");
      refetchMessages();
    } catch (err) {
      setActionError(err.response?.data?.message || "Failed to send");
    } finally {
      setBusy(false);
    }
  }

  async function handleCounter(e) {
    e.preventDefault();
    setBusy(true);
    setActionError("");
    try {
      await PortalApi.counterDiscount(id, {
        quotationLineId: counterLineId,
        discountPercent: Number(counterPercent),
        comment: counterReason.trim() || undefined,
      });
      setCounterLineId("");
      setCounterPercent("");
      setCounterReason("");
      refetch();
      refetchMessages();
    } catch (err) {
      setActionError(err.response?.data?.message || "Counter-offer failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm() {
    setBusy(true);
    setActionError("");
    setActionMsg("");
    try {
      const result = await PortalApi.confirm(id);
      setActionMsg(result.requiresApproval ? "Confirmed — routed back for approval." : "Confirmed!");
      refetch();
    } catch (err) {
      setActionError(err.response?.data?.message || "Confirm failed");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Loading />;
  if (error) return <ErrorAlert message={error} />;
  if (!quotation) return null;

  return (
    <>
      <Link to="/portal/quotations" style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem", marginBottom: "0.75rem", fontSize: "0.88rem" }}>
        <span className="material-symbols-outlined" style={{ fontSize: 18 }}>arrow_back</span>
        Back to My Quotations
      </Link>
      <div className="page-header">
        <h1>Quotation</h1>
        <StatusPill status={quotation.status} />
      </div>

      <ErrorAlert message={actionError} />
      <SuccessAlert message={actionMsg} />

      <div className="card">
        <table>
          <thead><tr><th>Product</th><th>Qty</th><th>Unit price</th><th>Discount</th></tr></thead>
          <tbody>
            {quotation.lines.map((line) => (
              <tr key={line.id}>
                <td>{line.product?.name}</td><td>{line.qty}</td><td>${line.unitPrice.toFixed(2)}</td><td>{line.discountPercent}%</td>
              </tr>
            ))}
          </tbody>
        </table>

        {negotiable && (
          <div className="btn-row" style={{ marginTop: "1rem" }}>
            <button className="btn" onClick={handleConfirm} disabled={busy}>Confirm final terms</button>
          </div>
        )}
      </div>

      {negotiable && (
        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Counter a discount</h2>
          <form className="stack" onSubmit={handleCounter}>
            <div className="grid-2" style={{ gridTemplateColumns: "2fr 1fr", alignItems: "end" }}>
              <div className="field">
                <label>Line</label>
                <select required value={counterLineId} onChange={(e) => setCounterLineId(e.target.value)}>
                  <option value="">Select a line…</option>
                  {quotation.lines.map((line) => <option key={line.id} value={line.id}>{line.product?.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Requested discount %</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  required
                  placeholder="e.g. 10 for 10% off"
                  value={counterPercent}
                  onChange={(e) => setCounterPercent(e.target.value)}
                />
              </div>
            </div>
            <div className="field">
              <label>Why? (optional)</label>
              <textarea
                placeholder="e.g. a competitor quoted us lower, we're ordering in bulk, budget constraints this quarter…"
                value={counterReason}
                onChange={(e) => setCounterReason(e.target.value)}
              />
            </div>
            <button className="btn secondary small" type="submit" disabled={busy} style={{ alignSelf: "flex-start" }}>Send counter-offer</button>
          </form>
        </div>
      )}

      <div className="card">
        <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Messages</h2>
        <div className="message-thread">
          {(!messages || messages.length === 0) && <p className="muted">No messages yet.</p>}
          {messages?.map((m) => (
            <div key={m.id} className={`message-bubble ${m.authorRole === "customer_portal" ? "from-customer" : "from-internal"}`}>
              <div className="meta">
                {m.authorRole === "customer_portal" ? "You" : "Sales team"} · {m.type.replace("_", " ")} · {new Date(m.createdAt).toLocaleString()}
              </div>
              {m.comment}
              {m.counterDiscountPercent != null && ` — countered at ${m.counterDiscountPercent}%`}
            </div>
          ))}
        </div>
        {negotiable && (
          <form className="stack" onSubmit={handleComment}>
            <textarea placeholder="Ask a question…" value={comment} onChange={(e) => setComment(e.target.value)} />
            <button className="btn secondary" type="submit" disabled={busy}>Send</button>
          </form>
        )}
      </div>
    </>
  );
}
