import { useState } from "react";
import { PricelistsApi } from "../../api/pricelists.api";
import { ProductsApi } from "../../api/products.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, EmptyState, ViewToggle, ExportButtons, RecordCard } from "../../components/Ui";

const TIERS = ["bronze", "silver", "gold", "platinum"];
const ADJUSTMENT_TYPES = ["none", "percent_off", "fixed_price"];

const emptyForm = { productId: "", tier: "bronze", currency: "USD", adjustmentType: "none", adjustmentValue: "" };

// Human-readable adjustment label — "percent_off (10)" read like raw enum
// dump; "10% off" / "$450 fixed price" reads like an actual price sheet.
function formatAdjustment(pl) {
  if (pl.adjustmentType === "none") return "—";
  if (pl.adjustmentType === "percent_off") return `${pl.adjustmentValue}% off`;
  if (pl.adjustmentType === "fixed_price") return `$${pl.adjustmentValue.toFixed(2)} fixed price`;
  return `${pl.adjustmentType} (${pl.adjustmentValue})`;
}

const EXPORT_COLUMNS = [
  { header: "Product", key: "product.name" },
  { header: "Tier", key: "tier" },
  { header: "Currency", key: "currency" },
  { header: "Adjustment", key: formatAdjustment },
];

export default function PricelistsList() {
  const { data, loading, error, refetch } = useAsync(() => PricelistsApi.list({ limit: 100 }), []);
  const { data: productsPage } = useAsync(() => ProductsApi.list({ limit: 100 }), []);

  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [view, setView] = useState("table");

  const needsValue = form.adjustmentType !== "none";

  async function handleSave(e) {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);
    try {
      const payload = {
        productId: form.productId,
        tier: form.tier,
        currency: form.currency.toUpperCase(),
        adjustmentType: form.adjustmentType,
        ...(needsValue ? { adjustmentValue: Number(form.adjustmentValue) } : {}),
      };
      await PricelistsApi.upsert(payload);
      setForm(emptyForm);
      setShowForm(false);
      refetch();
    } catch (err) {
      setFormError(err.response?.data?.message || err.response?.data?.errors?.join(", ") || "Failed to save price list entry");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id) {
    await PricelistsApi.remove(id);
    refetch();
  }

  return (
    <>
      <div className="page-header">
        <h1>Price Lists</h1>
        <div className="btn-row">
          <ViewToggle view={view} onChange={setView} />
          {data && <ExportButtons title="Price Lists" columns={EXPORT_COLUMNS} rows={data.data} filename="price-lists" />}
          <button className="btn" onClick={() => setShowForm((s) => !s)}>{showForm ? "Cancel" : "New / update entry"}</button>
        </div>
      </div>

      {showForm && (
        <form className="card stack pop-card" onSubmit={handleSave} style={{ maxWidth: 420 }}>
          <ErrorAlert message={formError} />
          <div className="field">
            <label>Product</label>
            <select required value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })}>
              <option value="">Select…</option>
              {(productsPage?.data || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Tier</label>
              <select value={form.tier} onChange={(e) => setForm({ ...form, tier: e.target.value })}>
                {TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="field"><label>Currency</label><input maxLength={3} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} /></div>
          </div>
          <div className="field">
            <label>Adjustment</label>
            <select value={form.adjustmentType} onChange={(e) => setForm({ ...form, adjustmentType: e.target.value })}>
              {ADJUSTMENT_TYPES.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
          {needsValue && (
            <div className="field">
              <label>{form.adjustmentType === "percent_off" ? "Percent off" : "Fixed price"}</label>
              <input type="number" step="0.01" required value={form.adjustmentValue} onChange={(e) => setForm({ ...form, adjustmentValue: e.target.value })} />
            </div>
          )}
          <button className="btn" type="submit" disabled={submitting}>{submitting ? "Saving…" : "Save"}</button>
        </form>
      )}

      {loading && <Loading />}
      <ErrorAlert message={error} />
      {data && data.data.length === 0 && <EmptyState label="No price list entries yet." />}

      {data && data.data.length > 0 && view === "table" && (
        <table>
          <thead><tr><th>Product</th><th>Tier</th><th>Currency</th><th>Adjustment</th><th></th></tr></thead>
          <tbody>
            {data.data.map((pl) => (
              <tr key={pl.id}>
                <td>{pl.product?.name}</td><td>{pl.tier}</td><td>{pl.currency}</td>
                <td>{formatAdjustment(pl)}</td>
                <td><button className="btn secondary small" onClick={() => handleDelete(pl.id)}>Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {data && data.data.length > 0 && view === "card" && (
        <div className="record-grid">
          {data.data.map((pl) => (
            <RecordCard
              key={pl.id}
              title={pl.product?.name}
              fields={[
                { label: "Tier", value: pl.tier },
                { label: "Currency", value: pl.currency },
                { label: "Adjustment", value: formatAdjustment(pl) },
                { label: "", value: <button className="btn secondary small" onClick={() => handleDelete(pl.id)}>Delete</button> },
              ]}
            />
          ))}
        </div>
      )}
    </>
  );
}
