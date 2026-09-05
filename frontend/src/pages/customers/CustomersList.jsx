import { useState } from "react";
import { CustomersApi } from "../../api/customers.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, SuccessAlert, EmptyState } from "../../components/Ui";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../constants/roles";

const emptyForm = { name: "", email: "", tier: "bronze" };

export default function CustomersList() {
  const { user } = useAuth();
  const { data, loading, error, refetch } = useAsync(() => CustomersApi.list({ limit: 100 }), []);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [inviteMsg, setInviteMsg] = useState("");
  const [inviteError, setInviteError] = useState("");

  const isAdmin = user.role === ROLES.admin;

  async function handleCreate(e) {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);
    try {
      await CustomersApi.create(form);
      setForm(emptyForm);
      setShowForm(false);
      refetch();
    } catch (err) {
      setFormError(err.response?.data?.message || "Failed to create customer");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleInvite(id) {
    setInviteError("");
    setInviteMsg("");
    try {
      const result = await CustomersApi.invitePortal(id);
      setInviteMsg(`Portal link: ${result.link || "(already had an account, no new link sent)"}`);
    } catch (err) {
      setInviteError(err.response?.data?.message || "Invite failed");
    }
  }

  return (
    <>
      <div className="page-header">
        <h1>Customers</h1>
        {isAdmin && <button className="btn" onClick={() => setShowForm((s) => !s)}>{showForm ? "Cancel" : "New customer"}</button>}
      </div>

      {showForm && (
        <form className="card stack" onSubmit={handleCreate} style={{ maxWidth: 380 }}>
          <ErrorAlert message={formError} />
          <div className="field"><label>Name</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="field"><label>Email</label><input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div className="field">
            <label>Tier</label>
            <select value={form.tier} onChange={(e) => setForm({ ...form, tier: e.target.value })}>
              <option value="bronze">Bronze</option>
              <option value="silver">Silver</option>
              <option value="gold">Gold</option>
            </select>
          </div>
          <button className="btn" type="submit" disabled={submitting}>{submitting ? "Creating…" : "Create"}</button>
        </form>
      )}

      <ErrorAlert message={error || inviteError} />
      <SuccessAlert message={inviteMsg} />
      {loading && <Loading />}

      {data && data.data.length === 0 && <EmptyState label="No customers yet." />}

      {data && data.data.length > 0 && (
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Tier</th>{isAdmin && <th></th>}</tr></thead>
          <tbody>
            {data.data.map((c) => (
              <tr key={c.id}>
                <td>{c.name}</td><td>{c.email}</td><td>{c.tier}</td>
                {isAdmin && <td><button className="btn secondary small" onClick={() => handleInvite(c.id)}>Portal invite</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
