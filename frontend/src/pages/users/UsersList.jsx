import { useState } from "react";
import { UsersApi } from "../../api/users.api";
import { CustomersApi } from "../../api/customers.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, SuccessAlert, EmptyState } from "../../components/Ui";
import { ROLES, ROLE_LABELS } from "../../constants/roles";

const emptyForm = { name: "", email: "", role: ROLES.sales_rep, password: "", customerId: "" };

export default function UsersList() {
  const { data, loading, error, refetch } = useAsync(() => UsersApi.list({ limit: 100 }), []);
  const { data: customersPage } = useAsync(() => CustomersApi.list({ limit: 100 }), []);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isPortalRole = form.role === ROLES.customer_portal;

  async function handleCreate(e) {
    e.preventDefault();
    setFormError("");
    setFormSuccess("");
    setSubmitting(true);
    try {
      const payload = { name: form.name, email: form.email, role: form.role };
      if (isPortalRole) payload.customerId = form.customerId;
      else payload.password = form.password;

      await UsersApi.create(payload);
      setFormSuccess("User created.");
      setForm(emptyForm);
      setShowForm(false);
      refetch();
    } catch (err) {
      setFormError(err.response?.data?.message || err.response?.data?.errors?.join(", ") || "Failed to create user");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="page-header">
        <h1>Users</h1>
        <button className="btn" onClick={() => setShowForm((s) => !s)}>{showForm ? "Cancel" : "New user"}</button>
      </div>

      {showForm && (
        <form className="card stack" onSubmit={handleCreate} style={{ maxWidth: 420 }}>
          <ErrorAlert message={formError} />
          <div className="field"><label>Name</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="field"><label>Email</label><input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div className="field">
            <label>Role</label>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {Object.values(ROLES).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
          </div>
          {isPortalRole ? (
            <div className="field">
              <label>Linked customer</label>
              <select required value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })}>
                <option value="">Select a customer…</option>
                {(customersPage?.data || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <span className="muted" style={{ fontSize: "0.8rem" }}>Portal users log in via magic link, no password.</span>
            </div>
          ) : (
            <div className="field"><label>Password</label><input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
          )}
          <button className="btn" type="submit" disabled={submitting}>{submitting ? "Creating…" : "Create"}</button>
        </form>
      )}

      <SuccessAlert message={formSuccess} />
      {loading && <Loading />}
      <ErrorAlert message={error} />

      {data && data.data.length === 0 && <EmptyState label="No users yet." />}

      {data && data.data.length > 0 && (
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Created</th></tr></thead>
          <tbody>
            {data.data.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td><td>{u.email}</td><td>{ROLE_LABELS[u.role]}</td><td>{new Date(u.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
