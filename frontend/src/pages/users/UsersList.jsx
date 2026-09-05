import { useState } from "react";
import { UsersApi } from "../../api/users.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, EmptyState, ViewToggle, ExportButtons, RecordCard } from "../../components/Ui";
import { ROLE_LABELS } from "../../constants/roles";

const EXPORT_COLUMNS = [
  { header: "Name", key: "name" },
  { header: "Email", key: "email" },
  { header: "Role", key: (u) => ROLE_LABELS[u.role] },
  { header: "Created", key: (u) => new Date(u.createdAt).toLocaleDateString() },
];

// Read-only — account creation happens via open self-signup now (any role,
// admin included; see auth.validation.js's signupSchema), so a separate
// admin "create user" form here would just be a second, redundant path.
export default function UsersList() {
  const [view, setView] = useState("table");
  const { data, loading, error } = useAsync(() => UsersApi.list({ limit: 100 }), []);

  return (
    <>
      <div className="page-header">
        <h1>Users</h1>
        <div className="btn-row">
          <ViewToggle view={view} onChange={setView} />
          {data && <ExportButtons title="Users" columns={EXPORT_COLUMNS} rows={data.data} filename="users" />}
        </div>
      </div>

      {loading && <Loading />}
      <ErrorAlert message={error} />

      {data && data.data.length === 0 && <EmptyState label="No users yet." />}

      {data && data.data.length > 0 && view === "table" && (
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

      {data && data.data.length > 0 && view === "card" && (
        <div className="record-grid">
          {data.data.map((u) => (
            <RecordCard
              key={u.id}
              title={u.name}
              fields={[
                { label: "Email", value: u.email },
                { label: "Role", value: ROLE_LABELS[u.role] },
                { label: "Created", value: new Date(u.createdAt).toLocaleDateString() },
              ]}
            />
          ))}
        </div>
      )}
    </>
  );
}
