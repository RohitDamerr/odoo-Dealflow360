import { useState } from "react";
import { RolesApi } from "../../api/roles.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, SuccessAlert, EmptyState, RecordCard } from "../../components/Ui";

const emptyForm = { name: "", label: "", permissions: [] };

// Groups a flat permission-key list ("products:read", "products:write", ...)
// by its module prefix (before the ":") so the create-form's checklist reads
// as "Products: [ ] read [ ] write" instead of one long flat list.
function groupByModule(keys) {
  const groups = {};
  for (const key of keys) {
    const [module] = key.split(":");
    (groups[module] ||= []).push(key);
  }
  return groups;
}

// Admin's no-code "create a new role" screen — a role here is ALWAYS just a
// checklist of existing, generic permission keys (config/permissions.js's
// CUSTOM_ROLE_ELIGIBLE_KEYS, backend-enforced) assigned to users via
// UsersList.jsx/PATCH /users. It can never become a manager/finance-style
// approval-chain participant or a customer-portal-style surface — those need
// real code (RBAC.md's 3-layer design ties them to hardcoded business logic).
export default function RolesConfig() {
  const { data, loading, error, refetch } = useAsync(() => RolesApi.list(), []);
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionMsg, setActionMsg] = useState("");

  const groups = data ? groupByModule(data.eligiblePermissions) : {};

  function togglePermission(key) {
    setForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(key) ? prev.permissions.filter((p) => p !== key) : [...prev.permissions, key],
    }));
  }

  async function handleCreate(e) {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);
    try {
      // Backend's `name` is a stable, enum-like internal key (styled like
      // the 5 real Role values, e.g. "sales_rep") and rejects anything but
      // lowercase letters/digits/underscores — normalize here instead of
      // just hoping the admin types it that way (a plain "Auditor" is a
      // completely natural thing to type and would otherwise 400).
      const normalizedName = form.name.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^[^a-z]+/, "");
      await RolesApi.create({ ...form, name: normalizedName });
      setForm(emptyForm);
      setShowForm(false);
      refetch();
    } catch (err) {
      // Specific per-field detail FIRST — the backend's generic top-level
      // `message` ("Validation failed") is always present on a 400 and was
      // masking the actually-useful `errors[]` reason.
      setFormError(err.response?.data?.errors?.join(", ") || err.response?.data?.message || "Failed to create role");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(role) {
    setActionError("");
    setActionMsg("");
    try {
      await RolesApi.remove(role.id);
      setActionMsg(`"${role.label}" deleted.`);
      refetch();
    } catch (err) {
      setActionError(err.response?.data?.message || "Delete failed");
    }
  }

  return (
    <>
      <div className="page-header">
        <h1>Roles</h1>
        <button className="btn" onClick={() => setShowForm((s) => !s)}>{showForm ? "Cancel" : "+ New role"}</button>
      </div>

      {showForm && (
        <form className="card stack pop-card" onSubmit={handleCreate} style={{ maxWidth: 560 }}>
          <ErrorAlert message={formError} />
          <div className="grid-2">
            <div className="field">
              <label>Name (internal key)</label>
              <input
                required
                placeholder="e.g. auditor"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              <p className="muted" style={{ fontSize: "0.78rem", margin: "0.15rem 0 0" }}>
                Lowercase letters, digits, underscores only — spaces/capitals are auto-converted (e.g. "Auditor" → "auditor").
              </p>
            </div>
            <div className="field">
              <label>Label (display name)</label>
              <input required placeholder="e.g. Auditor" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
            </div>
          </div>

          <div>
            <label style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-muted)" }}>Permissions</label>
            <p className="muted" style={{ fontSize: "0.8rem", margin: "0.2rem 0 0.6rem" }}>
              A role here is always this kind of checklist — it can't become an approver in the quotation chain or a
              customer-portal-style account, those need real code.
            </p>
            {Object.entries(groups).map(([module, keys]) => (
              <div key={module} style={{ marginBottom: "0.6rem" }}>
                <div style={{ fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", color: "var(--brown-secondary)", marginBottom: "0.25rem" }}>
                  {module.replace(/-/g, " ")}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
                  {keys.map((key) => (
                    <label key={key} style={{ display: "flex", alignItems: "center", gap: "0.35rem", fontSize: "0.85rem" }}>
                      <input type="checkbox" checked={form.permissions.includes(key)} onChange={() => togglePermission(key)} />
                      {key.split(":")[1]}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <button className="btn" type="submit" disabled={submitting}>{submitting ? "Creating…" : "Create role"}</button>
        </form>
      )}

      {loading && <Loading />}
      <ErrorAlert message={error || actionError} />
      <SuccessAlert message={actionMsg} />

      {data && (
        <>
          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: "1rem" }}>System roles</h2>
            <p className="muted" style={{ fontSize: "0.85rem", marginTop: "-0.5rem" }}>
              Built-in, fixed roles with their own hardcoded workflow logic — not editable here.
            </p>
            <div className="record-grid">
              {data.systemRoles.map((r) => (
                <RecordCard key={r.name} title={r.label} fields={[{ label: "Key", value: r.name }]} />
              ))}
            </div>
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Custom roles</h2>
            {data.customRoles.length === 0 && <EmptyState label="No custom roles yet — create one above." />}
            {data.customRoles.length > 0 && (
              <table>
                <thead><tr><th>Name</th><th>Label</th><th>Permissions</th><th>Users</th><th></th></tr></thead>
                <tbody>
                  {data.customRoles.map((r) => (
                    <tr key={r.id}>
                      <td className="code-num muted" style={{ fontSize: "0.78rem" }}>{r.name}</td>
                      <td>{r.label}</td>
                      <td>{r.permissions.length === 0 ? "—" : r.permissions.join(", ")}</td>
                      <td>{r.userCount}</td>
                      <td>
                        <button className="btn secondary small" onClick={() => handleDelete(r)} disabled={r.userCount > 0} title={r.userCount > 0 ? "Reassign its users first" : ""}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </>
  );
}
