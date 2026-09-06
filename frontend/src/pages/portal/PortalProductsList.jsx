import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PortalApi } from "../../api/portal.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, EmptyState, SearchField } from "../../components/Ui";
import { TIER_LABELS } from "../../constants/tiers";

// The customer's own catalog view — base price, their tier's price-list
// discount (if any), tax, and the total that results, PLUS the ability to
// select products+quantities and submit a self-service quote request (no
// rep has to create one for them first — see api/portal.api.js's
// requestQuote / backend's portalNegotiation.service.js).
export default function PortalProductsList() {
  const navigate = useNavigate();
  const { data, loading, error } = useAsync(() => PortalApi.catalog(), []);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState({}); // { [productId]: qty }
  const [requestComment, setRequestComment] = useState("");
  const [requestError, setRequestError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    const rows = data?.items || [];
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter((p) => p.name?.toLowerCase().includes(q) || p.id?.toLowerCase().includes(q));
  }, [data, search]);

  function toggleSelect(id) {
    setSelected((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = 1;
      return next;
    });
  }

  function setQty(id, qty) {
    setSelected((prev) => ({ ...prev, [id]: Math.max(1, Math.floor(qty) || 1) }));
  }

  const selectedIds = Object.keys(selected);
  const selectedTotal = useMemo(() => {
    return selectedIds.reduce((sum, id) => {
      const item = data?.items.find((p) => p.id === id);
      return sum + (item ? item.total * selected[id] : 0);
    }, 0);
  }, [selectedIds, selected, data]);

  async function handleRequestQuote() {
    setRequestError("");
    setSubmitting(true);
    try {
      const lines = selectedIds.map((productId) => ({ productId, qty: selected[productId] }));
      await PortalApi.requestQuote(lines, requestComment);
      navigate("/portal/quotations", { state: { flashMessage: "Quote request submitted — it's ready to view below." } });
    } catch (err) {
      setRequestError(err.response?.data?.message || "Could not submit request");
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="page-header">
        <h1>Products</h1>
        {data && <span className="badge-role">Your tier: {TIER_LABELS[data.tier] || data.tier}</span>}
      </div>
      <p className="subtitle">Prices already reflect your tier's discount — tax is added on top. Select what you need and request a quote.</p>

      <SearchField placeholder="Search by name or product ID…" value={search} onChange={(e) => setSearch(e.target.value)} />

      {loading && <Loading />}
      <ErrorAlert message={error || requestError} />
      {data && filtered.length === 0 && <EmptyState label="No matching products." />}

      {data && filtered.length > 0 && (
        <table>
          <thead>
            <tr><th></th><th>Name</th><th>Category</th><th>Price</th><th>Your discount</th><th>Tax</th><th>Total</th><th>Qty</th></tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id} className={selected[p.id] ? "selected-row" : undefined}>
                <td><input type="checkbox" checked={!!selected[p.id]} onChange={() => toggleSelect(p.id)} /></td>
                <td>{p.name}</td>
                <td>{p.category}</td>
                <td>${p.price.toFixed(2)}</td>
                <td>{p.discountPercent > 0 ? `${p.discountPercent}% off` : "—"}</td>
                <td>{p.taxPercent}%</td>
                <td><strong>${p.total.toFixed(2)}</strong></td>
                <td>
                  {selected[p.id] ? (
                    <input
                      type="number"
                      min="1"
                      value={selected[p.id]}
                      onChange={(e) => setQty(p.id, Number(e.target.value))}
                      style={{ width: "70px" }}
                    />
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {selectedIds.length > 0 && (
        <div className="card pop-card" style={{ marginTop: "1rem", position: "sticky", bottom: "1rem" }}>
          <div className="page-header" style={{ marginBottom: "0.75rem" }}>
            <div>
              <strong>{selectedIds.length} product{selectedIds.length > 1 ? "s" : ""} selected</strong>
              <span className="muted" style={{ marginLeft: "0.6rem" }}>Est. total: ${selectedTotal.toFixed(2)}</span>
            </div>
            <button className="btn" onClick={handleRequestQuote} disabled={submitting}>
              {submitting ? "Submitting…" : "Request Quote"}
            </button>
          </div>
          <div className="field">
            <label>Anything the rep should know? (optional)</label>
            <textarea
              placeholder="e.g. need these by end of month, ask about bulk pricing, this is for a renewal…"
              value={requestComment}
              onChange={(e) => setRequestComment(e.target.value)}
            />
          </div>
        </div>
      )}
    </>
  );
}
