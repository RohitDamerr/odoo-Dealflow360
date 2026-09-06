import { useMemo, useState } from "react";
import { UsersApi } from "../../api/users.api";
import { RolesApi } from "../../api/roles.api";
import { useAsync } from "../../hooks/useAsync";
import { useAuth } from "../../context/AuthContext";
import { Loading, ErrorAlert, SuccessAlert, EmptyState, ViewToggle, ExportButtons, RecordCard, SearchField } from "../../components/Ui";
import CustomerDetailModal from "../../components/CustomerDetailModal";
import { ROLES, ROLE_LABELS, ROLE_ASSIGNMENT_MATRIX } from "../../constants/roles";

// PATCH /users/:id's role-change target universe: the 5 real roles (not
// `pending` — that's a state to LEAVE, not a target; not `custom_role`
// itself, that's a marker — a specific CustomRole is a separate option
// below) plus every existing CustomRole row. A select's value can't encode
// two fields (role + customRoleId) at once, so custom-role options are
// value-encoded as "custom:<id>" and decoded on submit.
const REASSIGNABLE_SYSTEM_ROLES = [ROLES.admin, ROLES.sales_rep, ROLES.sales_manager, ROLES.finance_ops, ROLES.customer_portal];

// customer_portal rows show their LINKED customerId here (clickable — opens
// the same detail/deal-history modal CustomersList.jsx uses); every other
// role shows their own role-coded displayId (e.g. "SRP-4F2A9C1B" — see
// models/User.js) — just informational, not clickable (there's no "detail"
// concept for an internal staff account the way there is for a customer's
// deal history).
function idColumnValue(u) {
  return u.role === ROLES.customer_portal ? u.customerId : u.displayId;
}

const EXPORT_COLUMNS = [
  { header: "ID", key: idColumnValue },
  { header: "Name", key: "name" },
  { header: "Email", key: "email" },
  { header: "Role", key: (u) => ROLE_LABELS[u.role] },
  { header: "Created", key: (u) => new Date(u.createdAt).toLocaleDateString() },
];

// Every not-yet-staff account (legacy `pending` rows, plus every
// `customer_portal` account — every self-signup lands as the latter
// immediately now, see auth.service.js's signup) that could be invited to a
// role — the assignable target roles shown per row are filtered
// client-side by ROLE_ASSIGNMENT_MATRIX for the current user's own role (the
// backend re-checks this regardless; see users.controller.js's
// assertSalesRepOnlyAllowed). Uses updateUser (not the narrower
// PATCH /:id/role) since that's the one endpoint that accepts a
// customer_portal target.
function InviteQueue({ onAssigned }) {
  const { user } = useAuth();
  const { data, loading, error, refetch } = useAsync(() => UsersApi.listPending({ limit: 100 }), []);
  const { data: rolesData } = useAsync(() => RolesApi.list(), []);
  const [search, setSearch] = useState("");
  const [pendingRole, setPendingRole] = useState({});
  const [actionError, setActionError] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [assigning, setAssigning] = useState("");

  const assignableRoles = ROLE_ASSIGNMENT_MATRIX[user.role] || [];

  const filtered = useMemo(() => {
    const rows = data?.data || [];
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter(
      (u) => u.name?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q) || u.displayId?.toLowerCase().includes(q)
    );
  }, [data, search]);

  // Role no longer changes here directly — this sends an invitation
  // (backend's updateUser) that the target must accept themselves via their
  // own notification bell (NotificationBell.jsx) before it actually lands.
  // `pendingRole[target.id]` is either a real role name, or "custom:<id>"
  // (same value-encoding AllUsersTable's roleSelect() uses) — decode before sending.
  async function handleAssign(target) {
    const selected = pendingRole[target.id];
    if (!selected) return;
    setActionError("");
    setActionMsg("");
    setAssigning(target.id);
    try {
      const payload = selected.startsWith("custom:")
        ? { role: ROLES.custom_role, customRoleId: selected.slice(7) }
        : { role: selected };
      const label = selected.startsWith("custom:")
        ? rolesData?.customRoles.find((r) => r.id === selected.slice(7))?.label || "a custom role"
        : ROLE_LABELS[selected];
      await UsersApi.updateUser(target.id, payload);
      setActionMsg(`Invitation sent to ${target.name} for "${label}" — waiting for them to accept.`);
      refetch();
      onAssigned?.();
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not send invitation");
    } finally {
      setAssigning("");
    }
  }

  function invitedRoleLabel(invitation) {
    if (invitation.role === ROLES.custom_role) {
      return rolesData?.customRoles.find((r) => r.id === invitation.customRoleId)?.label || "a custom role";
    }
    return ROLE_LABELS[invitation.role];
  }

  if (assignableRoles.length === 0) return null;

  return (
    <div className="card" style={{ marginBottom: "1.5rem" }}>
      <h2>Invite Someone to a Role</h2>
      <p className="subtitle">Every customer account — invite one to become staff. They accept it themselves via their notification bell.</p>

      <SearchField placeholder="Search by name, email, or ID…" value={search} onChange={(e) => setSearch(e.target.value)} />

      {loading && <Loading />}
      <ErrorAlert message={error || actionError} />
      <SuccessAlert message={actionMsg} />

      {data && filtered.length === 0 && <EmptyState label="No matching accounts." />}

      {data && filtered.length > 0 && (
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Signed up</th><th>Invite to role</th><th></th></tr></thead>
          <tbody>
            {filtered.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>{new Date(u.createdAt).toLocaleDateString()}</td>
                {u.pendingInvitation ? (
                  <td colSpan={2} className="muted" style={{ fontSize: "0.85rem" }}>
                    Invited as <strong>{invitedRoleLabel(u.pendingInvitation)}</strong> · awaiting response
                  </td>
                ) : (
                  <>
                    <td>
                      <select
                        value={pendingRole[u.id] || ""}
                        onChange={(e) => setPendingRole({ ...pendingRole, [u.id]: e.target.value })}
                      >
                        <option value="">Choose a role…</option>
                        {/* Exclude whatever this row's CURRENT role already is — offering
                            "invite them to become what they already are" is a no-op. */}
                        {assignableRoles.filter((r) => r !== u.role).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                        {/* Custom roles were previously only assignable from the admin-only
                            "All Users" table further down — offer them here too, same
                            "custom:<id>" value-encoding, decoded in handleAssign. Admin only —
                            sales_manager's backend capability is pinned to exactly "sales_rep"
                            (assertSalesRepOnlyAllowed), so showing these to them would just be a
                            guaranteed 403 on click. */}
                        {user.role === ROLES.admin && rolesData?.customRoles.map((r) => <option key={r.id} value={`custom:${r.id}`}>{r.label} (custom)</option>)}
                      </select>
                    </td>
                    <td>
                      <button
                        className="btn small"
                        disabled={!pendingRole[u.id] || assigning === u.id}
                        onClick={() => handleAssign(u)}
                      >
                        {assigning === u.id ? "Sending…" : "Invite"}
                      </button>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// Full directory is admin-only (backend's "users:manage") — everyone else
// who can assign roles only ever sees the pending queue above, via the
// separate "users:assign-role" permission.
function AllUsersTable() {
  const [view, setView] = useState("table");
  const [search, setSearch] = useState("");
  const [detailCustomerId, setDetailCustomerId] = useState(null);
  const { data, loading, error, refetch } = useAsync(() => UsersApi.list({ limit: 100 }), []);
  const { data: rolesData } = useAsync(() => RolesApi.list(), []);
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState("");
  const [savingId, setSavingId] = useState(null);
  const [actionError, setActionError] = useState("");
  const [actionMsg, setActionMsg] = useState("");

  const filtered = useMemo(() => {
    const rows = data?.data || [];
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter(
      (u) => u.name?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q) || idColumnValue(u)?.toLowerCase().includes(q)
    );
  }, [data, search]);

  function handleRowClick(u) {
    if (u.role === ROLES.customer_portal && u.customerId) setDetailCustomerId(u.customerId);
  }

  function startEdit(u, e) {
    e.stopPropagation();
    setActionError("");
    setActionMsg("");
    setEditingId(u.id);
    setEditValue(u.role === ROLES.custom_role ? `custom:${u.customRoleId}` : u.role);
  }

  async function saveEdit(u, e) {
    e.stopPropagation();
    setSavingId(u.id);
    setActionError("");
    try {
      const payload = editValue.startsWith("custom:")
        ? { role: ROLES.custom_role, customRoleId: editValue.slice(7) }
        : { role: editValue };
      const result = await UsersApi.updateUser(u.id, payload);
      // A still-pending target (u.role === ROLES.pending) gets an invitation
      // instead of an instant change (backend's updateUser) — `result` is
      // `{invitation}`, not `{user}`, in that case.
      setActionMsg(result.invitation ? `Invitation sent to ${u.name} — waiting for them to accept.` : `${u.name}'s role updated.`);
      setEditingId(null);
      refetch();
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not update role");
    } finally {
      setSavingId(null);
    }
  }

  function roleSelect(u) {
    return (
      <div className="btn-row" onClick={(e) => e.stopPropagation()}>
        <select value={editValue} onChange={(e) => setEditValue(e.target.value)}>
          {REASSIGNABLE_SYSTEM_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          {rolesData?.customRoles.map((r) => <option key={r.id} value={`custom:${r.id}`}>{r.label} (custom)</option>)}
        </select>
        <button className="btn small" disabled={savingId === u.id} onClick={(e) => saveEdit(u, e)}>
          {savingId === u.id ? "Saving…" : "Save"}
        </button>
        <button className="btn secondary small" onClick={(e) => { e.stopPropagation(); setEditingId(null); }}>Cancel</button>
      </div>
    );
  }

  return (
    <>
      <div className="page-header">
        <h2>All Users</h2>
        <div className="btn-row">
          <ViewToggle view={view} onChange={setView} />
          {data && <ExportButtons title="Users" columns={EXPORT_COLUMNS} rows={data.data} filename="users" />}
        </div>
      </div>

      <SearchField placeholder="Search by name, email, or ID…" value={search} onChange={(e) => setSearch(e.target.value)} />

      {loading && <Loading />}
      <ErrorAlert message={error || actionError} />
      <SuccessAlert message={actionMsg} />

      {data && filtered.length === 0 && <EmptyState label="No matching users." />}

      {data && filtered.length > 0 && view === "table" && (
        <table>
          <thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Role</th><th>Created</th><th></th></tr></thead>
          <tbody>
            {filtered.map((u) => (
              <tr
                key={u.id}
                onClick={() => handleRowClick(u)}
                style={u.role === ROLES.customer_portal ? { cursor: "pointer" } : undefined}
              >
                <td className="code-num muted" style={{ fontSize: "0.78rem" }}>{idColumnValue(u)}</td>
                <td>{u.name}</td><td>{u.email}</td>
                <td>{u.role === ROLES.custom_role ? (rolesData?.customRoles.find((r) => r.id === u.customRoleId)?.label || "Custom role") : ROLE_LABELS[u.role]}</td>
                <td>{new Date(u.createdAt).toLocaleDateString()}</td>
                <td>{editingId === u.id ? roleSelect(u) : <button className="btn secondary small" onClick={(e) => startEdit(u, e)}>Change role</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {data && filtered.length > 0 && view === "card" && (
        <div className="record-grid">
          {filtered.map((u) => (
            <RecordCard
              key={u.id}
              title={u.name}
              onClick={u.role === ROLES.customer_portal ? () => handleRowClick(u) : undefined}
              fields={[
                { label: "ID", value: idColumnValue(u) },
                { label: "Email", value: u.email },
                { label: "Role", value: u.role === ROLES.custom_role ? (rolesData?.customRoles.find((r) => r.id === u.customRoleId)?.label || "Custom role") : ROLE_LABELS[u.role] },
                { label: "Created", value: new Date(u.createdAt).toLocaleDateString() },
                { label: "", value: editingId === u.id ? roleSelect(u) : <button className="btn secondary small" onClick={(e) => startEdit(u, e)}>Change role</button> },
              ]}
            />
          ))}
        </div>
      )}

      {detailCustomerId && <CustomerDetailModal customerId={detailCustomerId} onClose={() => setDetailCustomerId(null)} />}
    </>
  );
}

export default function UsersList() {
  const { user } = useAuth();
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <>
      <div className="page-header">
        <h1>Users</h1>
      </div>

      <InviteQueue onAssigned={() => setRefreshKey((k) => k + 1)} />

      {user.role === ROLES.admin && <AllUsersTable key={refreshKey} />}
    </>
  );
}
