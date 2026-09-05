import { useState } from "react";
import { ProductsApi } from "../../api/products.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, SuccessAlert, EmptyState } from "../../components/Ui";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../constants/roles";

const emptyForm = { name: "", category: "", price: "", unit: "", taxPercent: "0", description: "" };

export default function ProductsList() {
  const { user } = useAuth();
  const { data, loading, error, refetch } = useAsync(() => ProductsApi.list({ limit: 100 }), []);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);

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
        {user.role === ROLES.admin && (
          <button className="btn" onClick={() => setShowForm((s) => !s)}>{showForm ? "Cancel" : "New product"}</button>
        )}
      </div>

      {showForm && (
        <form className="card stack" onSubmit={handleCreate} style={{ maxWidth: 420 }}>
          <ErrorAlert message={formError} />
          <div className="field"><label>Name</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="field"><label>Category</label><input required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
          <div className="grid-2">
            <div className="field"><label>Price</label><input type="number" min="0" step="0.01" required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></div>
            <div className="field"><label>Unit</label><input required value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></div>
          </div>
          <div className="field"><label>Tax %</label><input type="number" min="0" max="100" value={form.taxPercent} onChange={(e) => setForm({ ...form, taxPercent: e.target.value })} /></div>
          <div className="field"><label>Description</label><textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <button className="btn" type="submit" disabled={submitting}>{submitting ? "Creating…" : "Create"}</button>
        </form>
      )}

      <SuccessAlert message={formSuccess} />
      {loading && <Loading />}
      <ErrorAlert message={error} />

      {data && data.data.length === 0 && <EmptyState label="No products yet." />}

      {data && data.data.length > 0 && (
        <table>
          <thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Unit</th><th>Tax %</th></tr></thead>
          <tbody>
            {data.data.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td><td>{p.category}</td><td>${p.price.toFixed(2)}</td><td>{p.unit}</td><td>{p.taxPercent}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
