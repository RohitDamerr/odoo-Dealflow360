import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FulfillmentApi } from "../../api/fulfillment.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, SuccessAlert, StatusPill } from "../../components/Ui";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../constants/roles";

export default function FulfillmentDetail() {
  const { quotationId } = useParams();
  const { user } = useAuth();
  const { data: splits, error, loading, refetch } = useAsync(() => FulfillmentApi.detail(quotationId), [quotationId]);
  const { data: suggestion } = useAsync(
    () => (splits && splits.length === 0 ? FulfillmentApi.suggestion(quotationId) : Promise.resolve(null)),
    [quotationId, splits?.length]
  );

  const [actionError, setActionError] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [accepting, setAccepting] = useState(false);

  const canOverride = user.role === ROLES.admin || user.role === ROLES.finance_ops;

  async function handleAccept() {
    setActionError("");
    setActionMsg("");
    setAccepting(true);
    try {
      await FulfillmentApi.accept(quotationId);
      setActionMsg("Suggested split accepted — stock reserved.");
      refetch();
    } catch (err) {
      setActionError(err.response?.data?.message || "Accept failed");
    } finally {
      setAccepting(false);
    }
  }

  if (loading) return <Loading />;

  return (
    <>
      <Link to="/fulfillment" style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem", marginBottom: "0.75rem", fontSize: "0.88rem" }}>
        <span className="material-symbols-outlined" style={{ fontSize: 18 }}>arrow_back</span>
        Back to Fulfillment
      </Link>
      <div className="page-header"><h1>Fulfillment</h1></div>

      <ErrorAlert message={error || actionError} />
      <SuccessAlert message={actionMsg} />

      {splits && splits.length > 0 && (
        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Persisted split</h2>
          <table>
            <thead><tr><th>Product</th><th>Warehouse</th><th>Qty</th><th>Status</th></tr></thead>
            <tbody>
              {splits.map((s) => (
                <tr key={s.id}>
                  <td>{s.quotationLine?.product?.name}</td>
                  <td>{s.warehouse?.name || "Backorder"}</td>
                  <td>{s.qty}</td>
                  <td><StatusPill status={s.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {splits && splits.length === 0 && suggestion && (
        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Suggested split (preview — not yet committed)</h2>
          {suggestion.map((line) => (
            <div key={line.quotationLineId} style={{ marginBottom: "0.75rem" }}>
              <strong>{line.productName}</strong> — {line.qtyNeeded} needed
              <ul style={{ margin: "0.3rem 0 0", paddingLeft: "1.2rem" }}>
                {line.allocations.map((a, i) => (
                  <li key={i}>
                    {a.backorder ? "Backorder" : a.warehouseName}: {a.qty}
                    {!a.backorder && ` (shipment cost ${a.shipmentCost})`}
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {canOverride && (
            <button className="btn" onClick={handleAccept} disabled={accepting}>
              {accepting ? "Accepting…" : "Accept suggested split"}
            </button>
          )}
        </div>
      )}

      {splits && splits.length === 0 && !suggestion && !loading && (
        <p className="muted">No suggestion available — quotation may not be approved yet.</p>
      )}
    </>
  );
}
