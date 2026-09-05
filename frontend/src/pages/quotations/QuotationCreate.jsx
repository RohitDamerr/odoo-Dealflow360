import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CustomersApi } from "../../api/customers.api";
import { ProductsApi } from "../../api/products.api";
import { QuotationsApi } from "../../api/quotations.api";
import { useAsync } from "../../hooks/useAsync";
import { ErrorAlert } from "../../components/Ui";

const emptyLine = () => ({ productId: "", qty: 1, discountPercent: 0 });

export default function QuotationCreate() {
  const navigate = useNavigate();
  const { data: customersPage } = useAsync(() => CustomersApi.list({ limit: 100 }), []);
  const { data: productsPage } = useAsync(() => ProductsApi.list({ limit: 100 }), []);

  const [customerId, setCustomerId] = useState("");
  const [lines, setLines] = useState([emptyLine()]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function updateLine(index, field, value) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, [field]: value } : line)));
  }

  function addLine() {
    setLines((prev) => [...prev, emptyLine()]);
  }

  function removeLine(index) {
    setLines((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const payload = {
        customerId,
        lines: lines.map((l) => ({ productId: l.productId, qty: Number(l.qty), discountPercent: Number(l.discountPercent) || 0 })),
      };
      const quotation = await QuotationsApi.create(payload);
      navigate(`/quotations/${quotation.id}`);
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.errors?.join(", ") || "Failed to create quotation");
    } finally {
      setSubmitting(false);
    }
  }

  const customers = customersPage?.data || [];
  const products = productsPage?.data || [];

  return (
    <>
      <div className="page-header"><h1>New quotation</h1></div>

      <ErrorAlert message={error} />

      <form className="card stack pop-card" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="customer">Customer</label>
          <select id="customer" required value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">Select a customer…</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.tier})</option>)}
          </select>
        </div>

        <div>
          <label style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-muted)" }}>Lines</label>
          {lines.map((line, i) => (
            <div key={i} className="grid-2" style={{ gridTemplateColumns: "2fr 1fr 1fr auto", alignItems: "end", marginTop: "0.5rem" }}>
              <div className="field">
                <label>Product</label>
                <select required value={line.productId} onChange={(e) => updateLine(i, "productId", e.target.value)}>
                  <option value="">Select…</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Qty</label>
                <input type="number" min="1" required value={line.qty} onChange={(e) => updateLine(i, "qty", e.target.value)} />
              </div>
              <div className="field">
                <label>Discount %</label>
                <input type="number" min="0" max="100" value={line.discountPercent} onChange={(e) => updateLine(i, "discountPercent", e.target.value)} />
              </div>
              <button type="button" className="btn secondary small" disabled={lines.length === 1} onClick={() => removeLine(i)}>Remove</button>
            </div>
          ))}
          <button type="button" className="btn secondary small" style={{ marginTop: "0.6rem" }} onClick={addLine}>+ Add line</button>
        </div>

        <button className="btn" type="submit" disabled={submitting}>
          {submitting ? "Creating…" : "Create quotation"}
        </button>
      </form>
    </>
  );
}
