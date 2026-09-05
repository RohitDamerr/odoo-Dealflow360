import { useMemo, useState } from "react";
import { WarehousesApi } from "../../api/warehouses.api";
import { ProductsApi } from "../../api/products.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, SuccessAlert, EmptyState, ExportButtons, SearchField } from "../../components/Ui";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../constants/roles";

const WAREHOUSE_EXPORT_COLUMNS = [
  { header: "Name", key: "name" },
  { header: "Shipping Cost Weight", key: "shippingCostWeight" },
];
const STOCK_EXPORT_COLUMNS = [
  { header: "Product", key: "product.name" },
  { header: "On Hand", key: "quantityOnHand" },
  { header: "Reserved", key: "reserved" },
];

export default function WarehousesList() {
  const { user } = useAuth();
  const { data: warehouses, loading, error, refetch } = useAsync(() => WarehousesApi.list(), []);
  const { data: productsPage } = useAsync(() => ProductsApi.list({ limit: 100 }), []);

  const [form, setForm] = useState({ name: "", shippingCostWeight: "1" });
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [expanded, setExpanded] = useState(null);
  const [stockForm, setStockForm] = useState({ productId: "", quantityOnHand: "0" });
  const [stockMsg, setStockMsg] = useState("");
  const [stockError, setStockError] = useState("");
  const [search, setSearch] = useState("");

  const filteredWarehouses = useMemo(() => {
    if (!warehouses) return warehouses;
    if (!search.trim()) return warehouses;
    const q = search.toLowerCase();
    return warehouses.filter((w) => w.name?.toLowerCase().includes(q) || w.id?.toLowerCase().includes(q));
  }, [warehouses, search]);
  const { data: stockPage, refetch: refetchStock } = useAsync(
    () => (expanded ? WarehousesApi.listStock(expanded, { limit: 50 }) : Promise.resolve(null)),
    [expanded]
  );

  const isAdmin = user.role === ROLES.admin;

  async function handleCreate(e) {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);
    try {
      await WarehousesApi.create({ name: form.name, shippingCostWeight: Number(form.shippingCostWeight) });
      setForm({ name: "", shippingCostWeight: "1" });
      setShowForm(false);
      refetch();
    } catch (err) {
      setFormError(err.response?.data?.message || "Failed to create warehouse");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStockSave(e) {
    e.preventDefault();
    setStockError("");
    setStockMsg("");
    try {
      await WarehousesApi.upsertStock(expanded, { productId: stockForm.productId, quantityOnHand: Number(stockForm.quantityOnHand) });
      setStockMsg("Stock saved.");
      refetchStock();
    } catch (err) {
      setStockError(err.response?.data?.message || "Failed to save stock");
    }
  }

  return (
    <>
      <div className="page-header">
        <h1>Warehouses</h1>
        <div className="btn-row">
          {warehouses && <ExportButtons title="Warehouses" columns={WAREHOUSE_EXPORT_COLUMNS} rows={warehouses} filename="warehouses" />}
          {isAdmin && <button className="btn" onClick={() => setShowForm((s) => !s)}>{showForm ? "Cancel" : "New warehouse"}</button>}
        </div>
      </div>

      {showForm && (
        <form className="card stack pop-card" onSubmit={handleCreate} style={{ maxWidth: 380 }}>
          <ErrorAlert message={formError} />
          <div className="field"><label>Name</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="field"><label>Shipping cost weight</label><input type="number" min="0" step="0.1" value={form.shippingCostWeight} onChange={(e) => setForm({ ...form, shippingCostWeight: e.target.value })} /></div>
          <button className="btn" type="submit" disabled={submitting}>{submitting ? "Creating…" : "Create"}</button>
        </form>
      )}

      <SearchField placeholder="Search by name or warehouse ID…" value={search} onChange={(e) => setSearch(e.target.value)} />

      {loading && <Loading />}
      <ErrorAlert message={error} />
      {warehouses && warehouses.length === 0 && <EmptyState label="No warehouses yet." />}
      {filteredWarehouses && warehouses.length > 0 && filteredWarehouses.length === 0 && <EmptyState label="No matching warehouses." />}

      {filteredWarehouses?.map((w) => {
        // Every catalog product that has NO stock row at all here yet —
        // "products that haven't arrived here" — distinct from a stocked
        // product that's simply at 0/reserved-out.
        const missingProducts = expanded === w.id
          ? (productsPage?.data || []).filter((p) => !(stockPage?.data || []).some((s) => s.productId === p.id))
          : [];

        return (
          <div className="card" key={w.id}>
            <div
              className="page-header"
              style={{ marginBottom: 0, cursor: "pointer" }}
              onClick={() => setExpanded(expanded === w.id ? null : w.id)}
            >
              <div><strong>{w.name}</strong> <span className="muted">— shipping weight {w.shippingCostWeight}</span></div>
              <div className="btn-row">
                {expanded === w.id && stockPage && (
                  <ExportButtons title={`${w.name} Stock`} columns={STOCK_EXPORT_COLUMNS} rows={stockPage.data} filename={`${w.name}-stock`} />
                )}
                <button className="btn secondary small" onClick={(e) => { e.stopPropagation(); setExpanded(expanded === w.id ? null : w.id); }}>
                  {expanded === w.id ? "Hide stock" : "View products & stock"}
                </button>
              </div>
            </div>

            {expanded === w.id && (
              <div className="pop-card" style={{ marginTop: "1rem" }}>
                <ErrorAlert message={stockError} />
                <SuccessAlert message={stockMsg} />

                {/* warehouses:config (write) is admin/finance_ops — sales_manager
                    only has warehouses:read, so they never see the edit form, just the table below. */}
                {isAdmin && (
                  <form className="grid-2" style={{ gridTemplateColumns: "2fr 1fr auto", alignItems: "end", marginBottom: "1rem" }} onSubmit={handleStockSave}>
                    <div className="field">
                      <label>Product</label>
                      <select required value={stockForm.productId} onChange={(e) => setStockForm({ ...stockForm, productId: e.target.value })}>
                        <option value="">Select…</option>
                        {(productsPage?.data || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label>Qty on hand</label>
                      <input type="number" min="0" value={stockForm.quantityOnHand} onChange={(e) => setStockForm({ ...stockForm, quantityOnHand: e.target.value })} />
                    </div>
                    <button className="btn small" type="submit">Save</button>
                  </form>
                )}

                <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--brown-secondary)", marginBottom: "0.4rem" }}>Products in stock here</div>
                <table>
                  <thead><tr><th>Product</th><th>On hand</th><th>Reserved</th><th>Available</th></tr></thead>
                  <tbody>
                    {(stockPage?.data || []).map((s) => (
                      <tr key={s.id}>
                        <td>{s.product?.name}</td>
                        <td>{s.quantityOnHand}</td>
                        <td>{s.reserved}</td>
                        <td>{s.quantityOnHand - s.reserved}</td>
                      </tr>
                    ))}
                    {stockPage?.data?.length === 0 && <tr><td colSpan={4} className="muted">No stock recorded yet.</td></tr>}
                  </tbody>
                </table>

                <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--brown-secondary)", margin: "1rem 0 0.4rem" }}>
                  Products not yet stocked here ({missingProducts.length})
                </div>
                {missingProducts.length === 0 && <p className="muted" style={{ fontSize: "0.85rem" }}>Every catalog product already has a stock record here.</p>}
                {missingProducts.length > 0 && (
                  <ul style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.85rem" }}>
                    {missingProducts.map((p) => <li key={p.id}>{p.name} <span className="muted">— awaiting arrival</span></li>)}
                  </ul>
                )}

                <div className="alert info" style={{ marginTop: "1rem" }}>
                  Shipping tracking for incoming stock — coming soon.
                </div>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
