import { useMemo, useState } from "react";
import { ProductsApi } from "../../api/products.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, SuccessAlert, EmptyState, ViewToggle, ExportButtons, RecordCard, SearchField } from "../../components/Ui";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../constants/roles";

const emptyForm = { name: "", category: "", price: "", unit: "", taxPercent: "0", description: "" };

const EXPORT_COLUMNS = [
  { header: "Product ID", key: "id" },
  { header: "Name", key: "name" },
  { header: "Category", key: "category" },
  { header: "Price", key: (p) => p.price.toFixed(2) },
  { header: "Unit", key: "unit" },
  { header: "Tax %", key: "taxPercent" },
];

export default function ProductsList() {
  const { user } = useAuth();
  const { data, loading, error, refetch } = useAsync(() => ProductsApi.list({ limit: 100 }), []);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [view, setView] = useState("table");
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const rows = data?.data || [];
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter((p) => p.name?.toLowerCase().includes(q) || p.id?.toLowerCase().includes(q));
  }, [data, search]);

  // Distinct categories already in use, from the already-fetched product
  // list — no separate "categories" endpoint exists (category is just a
  // free-text field on Product, not its own entity), so there's nothing to
  // "create" beyond typing a new value here and saving the product; the
  // datalist below suggests existing ones but never blocks a new one.
  const existingCategories = useMemo(() => [...new Set((data?.data || []).map((p) => p.category))].sort(), [data]);

  async function handleCreate(e) {
    e.preventDefault();
    setFormError("");
    setFormSuccess("");
    setSubmitting(true);
    try {
      await ProductsApi.create({
        name: form.name,
        category: form.category,
        price: Number(form.price),
        unit: form.unit,
        taxPercent: Number(form.taxPercent) || 0,
        description: form.description || undefined,
      });
      setFormSuccess("Product created.");
      setForm(emptyForm);
      setShowForm(false);
      refetch();
    } catch (err) {
      setFormError(err.response?.data?.message || err.response?.data?.errors?.join(", ") || "Failed to create product");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="page-header">
        <h1>Products</h1>
        <div className="btn-row">
          <ViewToggle view={view} onChange={setView} />
          {data && <ExportButtons title="Products" columns={EXPORT_COLUMNS} rows={data.data} filename="products" />}
          {user.role === ROLES.admin && (
            <button className="btn" onClick={() => setShowForm((s) => !s)}>{showForm ? "Cancel" : "New product"}</button>
          )}
        </div>
      </div>

      {showForm && (
        <form className="card stack pop-card" onSubmit={handleCreate} style={{ maxWidth: 420 }}>
          <ErrorAlert message={formError} />
          <div className="field"><label>Name</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="field">
            <label>Category</label>
            <input
              required
              list="product-categories"
              placeholder="Pick an existing one or type a new one"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            />
            <datalist id="product-categories">
              {existingCategories.map((c) => <option key={c} value={c} />)}
            </datalist>
          </div>
          <div className="grid-2">
            <div className="field"><label>Price</label><input type="number" min="0" step="0.01" required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></div>
            <div className="field"><label>Unit</label><input required value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></div>
          </div>
          <div className="field"><label>Tax %</label><input type="number" min="0" max="100" value={form.taxPercent} onChange={(e) => setForm({ ...form, taxPercent: e.target.value })} /></div>
          <div className="field"><label>Description</label><textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <button className="btn" type="submit" disabled={submitting}>{submitting ? "Creating…" : "Create"}</button>
        </form>
      )}

      <SearchField placeholder="Search by name or product ID…" value={search} onChange={(e) => setSearch(e.target.value)} />

      <SuccessAlert message={formSuccess} />
      {loading && <Loading />}
      <ErrorAlert message={error} />

      {data && filtered.length === 0 && <EmptyState label="No matching products." />}

      {data && filtered.length > 0 && view === "table" && (
        <table>
          <thead><tr><th>Product ID</th><th>Name</th><th>Category</th><th>Price</th><th>Unit</th><th>Tax %</th></tr></thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id}>
                <td className="code-num muted" style={{ fontSize: "0.78rem" }}>{p.id}</td>
                <td>{p.name}</td><td>{p.category}</td><td>${p.price.toFixed(2)}</td><td>{p.unit}</td><td>{p.taxPercent}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {data && filtered.length > 0 && view === "card" && (
        <div className="record-grid">
          {filtered.map((p) => (
            <RecordCard
              key={p.id}
              title={p.name}
              fields={[
                { label: "Product ID", value: p.id },
                { label: "Category", value: p.category },
                { label: "Price", value: `$${p.price.toFixed(2)}` },
                { label: "Unit", value: p.unit },
                { label: "Tax %", value: `${p.taxPercent}%` },
              ]}
            />
          ))}
        </div>
      )}
    </>
  );
}
