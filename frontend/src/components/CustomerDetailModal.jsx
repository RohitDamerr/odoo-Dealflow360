import { CustomersApi } from "../api/customers.api";
import { QuotationsApi } from "../api/quotations.api";
import { useAsync } from "../hooks/useAsync";
import { Modal, ModalRow, Loading, ErrorAlert, StatusPill } from "./Ui";
import { TIER_LABELS } from "../constants/tiers";

// Shared by CustomersList.jsx (click a customer row) and UsersList.jsx
// (click a customer_portal user row, via their linked customerId) — "all
// their details + request/deal history" in one place instead of two
// near-duplicate modals.
export default function CustomerDetailModal({ customerId, onClose }) {
  const { data: customer, loading: loadingCustomer, error: customerError } = useAsync(
    () => CustomersApi.getOne(customerId),
    [customerId]
  );
  // "Requests" = this customer's quotations — every one they've ever had
  // raised for them, whatever stage/status it's currently at.
  const { data: quotationsPage, loading: loadingQuotations, error: quotationsError } = useAsync(
    () => QuotationsApi.list({ customerId, limit: 50 }),
    [customerId]
  );

  const requests = quotationsPage?.data || [];

  return (
    <Modal title={customer?.name || "Customer"} icon="person" onClose={onClose} wide>
      {(loadingCustomer || loadingQuotations) && <Loading />}
      <ErrorAlert message={customerError || quotationsError} />

      {customer && (
        <>
          <ModalRow label="Customer ID" value={customer.id} />
          <ModalRow label="Email" value={customer.email} />
          <ModalRow label="Tier" value={TIER_LABELS[customer.tier] || customer.tier} />
        </>
      )}

      {!loadingQuotations && (
        <div style={{ marginTop: "1rem" }}>
          <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--brown-secondary)", marginBottom: "0.5rem" }}>
            Requests / deal history ({requests.length})
          </div>
          {requests.length === 0 && <p className="muted" style={{ fontSize: "0.85rem" }}>No requests yet.</p>}
          {requests.length > 0 && (
            <div style={{ maxHeight: 260, overflowY: "auto" }}>
              <table>
                <thead><tr><th>Quotation ID</th><th>Status</th><th>Risk</th><th>Created</th></tr></thead>
                <tbody>
                  {requests.map((r) => (
                    <tr key={r.id}>
                      <td style={{ fontSize: "0.78rem" }}>{r.id}</td>
                      <td><StatusPill status={r.status} /></td>
                      <td>{r.riskLevel ? `${r.blendedRiskScore ?? 0} (${r.riskLevel})` : "—"}</td>
                      <td>{new Date(r.createdAt).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="modal-actions">
        <button className="btn secondary" onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}
