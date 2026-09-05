import { useState } from "react";
import { UpsellRulesApi } from "../../api/upsellRules.api";
import { ProductsApi } from "../../api/products.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, EmptyState, ViewToggle, ExportButtons, RecordCard } from "../../components/Ui";

const emptyForm = { sourceProductId: "", suggestedProductId: "", coPurchaseWeight: "1", promoted: false, minMarginThreshold: "0" };

export default function UpsellRulesList() {
  const { data, loading, error, refetch } = useAsync(() => UpsellRulesApi.list({ limit: 100 }), []);
  const { data: productsPage } = useAsync(() => ProductsApi.list({ limit: 100 }), []);
  const products = productsPage?.data || [];
  const productName = (id) => products.find((p) => p.id === id)?.name || id;

  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [view, setView] = useState("table");

  const exportColumns = [
    { header: "Source Product ID", key: "sourceProductId" },
    { header: "Source", key: (r) => productName(r.sourceProductId) },
    { header: "Suggested Product ID", key: "suggestedProductId" },
    { header: "Suggests", key: "suggestedProduct.name" },
    { header: "Weight", key: "coPurchaseWeight" },
    { header: "Promoted", key: (r) => (r.promoted ? "Yes" : "No") },
  ];

  async function handleCreate(e) {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);
    try {
      await UpsellRulesApi.create({
        sourceProductId: form.sourceProductId,
        suggestedProductId: form.suggestedProductId,
        coPurchaseWeight: Number(form.coPurchaseWeight),
        promoted: form.promoted,
        minMarginThreshold: Number(form.minMarginThreshold),
      });
      setForm(emptyForm);
      setShowForm(false);
      refetch();
    } catch (err) {
      setFormError(err.response?.data?.message || "Failed to create rule");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id) {
    await UpsellRulesApi.remove(id);
    refetch();
  }

  return (
    <>
      <div className="page-header">
        <h1>Upsell Rules</h1>
        <div className="btn-row">
          <ViewToggle view={view} onChange={setView} />
          {data && <ExportButtons title="Upsell Rules" columns={exportColumns} rows={data.data} filename="upsell-rules" />}
          <button className="btn" onClick={() => setShowForm((s) => !s)}>{showForm ? "Cancel" : "New rule"}</button>
        </div>
      </div>

      {showForm && (
        <form className="card stack pop-card" onSubmit={handleCreate} style={{ maxWidth: 420 }}>
          <ErrorAlert message={formError} />
          <div className="field">
            <label>Source product</label>
            <select required value={form.sourceProductId} onChange={(e) => setForm({ ...form, sourceProductId: e.target.value })}>
              <option value="">Select…</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Suggested product</label>
            <select required value={form.suggestedProductId} onChange={(e) => setForm({ ...form, suggestedProductId: e.target.value })}>
              <option value="">Select…</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="grid-2">
            <div className="field"><label>Co-purchase weight</label><input type="number" min="0" step="0.1" value={form.coPurchaseWeight} onChange={(e) => setForm({ ...form, coPurchaseWeight: e.target.value })} /></div>
            <div className="field"><label>Min margin %</label><input type="number" min="0" max="100" value={form.minMarginThreshold} onChange={(e) => setForm({ ...form, minMarginThreshold: e.target.value })} /></div>
          </div>
          <label style={{ display: "flex", gap: "0.5rem", alignItems: "center", fontSize: "0.9rem" }}>
            <input type="checkbox" checked={form.promoted} onChange={(e) => setForm({ ...form, promoted: e.target.checked })} /> Promoted
          </label>
          <button className="btn" type="submit" disabled={submitting}>{submitting ? "Creating…" : "Create"}</button>
        </form>
      )}

      {loading && <Loading />}
      <ErrorAlert message={error} />
      {data && data.data.length === 0 && <EmptyState label="No upsell rules yet." />}

      {data && data.data.length > 0 && view === "table" && (
        <table>
          <thead><tr><th>Source Product ID</th><th>Source</th><th>Suggested Product ID</th><th>Suggests</th><th>Weight</th><th>Promoted</th><th></th></tr></thead>
          <tbody>
            {data.data.map((rule) => (
              <tr key={rule.id}>
                <td className="code-num muted" style={{ fontSize: "0.78rem" }}>{rule.sourceProductId}</td>
                <td>{productName(rule.sourceProductId)}</td>
                <td className="code-num muted" style={{ fontSize: "0.78rem" }}>{rule.suggestedProductId}</td>
                <td>{rule.suggestedProduct?.name}</td>
                <td>{rule.coPurchaseWeight}</td>
                <td>{rule.promoted ? "Yes" : "No"}</td>
                <td><button className="btn secondary small" onClick={() => handleDelete(rule.id)}>Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {data && data.data.length > 0 && view === "card" && (
        <div className="record-grid">
          {data.data.map((rule) => (
            <RecordCard
              key={rule.id}
              title={`${productName(rule.sourceProductId)} → ${rule.suggestedProduct?.name}`}
              fields={[
                { label: "Source Product ID", value: rule.sourceProductId },
                { label: "Suggested Product ID", value: rule.suggestedProductId },
                { label: "Weight", value: rule.coPurchaseWeight },
                { label: "Promoted", value: rule.promoted ? "Yes" : "No" },
                { label: "", value: <button className="btn secondary small" onClick={() => handleDelete(rule.id)}>Delete</button> },
              ]}
            />
          ))}
        </div>
      )}
    </>
  );
}
