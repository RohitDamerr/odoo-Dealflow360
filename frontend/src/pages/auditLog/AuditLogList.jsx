import { useState } from "react";
import { AuditLogApi } from "../../api/auditLog.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, EmptyState, ViewToggle, ExportButtons, RecordCard } from "../../components/Ui";

const EXPORT_COLUMNS = [
  { header: "When", key: (l) => new Date(l.createdAt).toLocaleString() },
  { header: "Entity", key: (l) => `${l.entityType} · ${l.entityId}` },
  { header: "Action", key: "action" },
  { header: "Reason", key: (l) => l.reason || "—" },
];

export default function AuditLogList() {
  const [entityType, setEntityType] = useState("");
  const [view, setView] = useState("table");
  const { data, loading, error } = useAsync(() => AuditLogApi.list(entityType ? { entityType } : {}), [entityType]);

  return (
    <>
      <div className="page-header">
        <h1>Audit Log</h1>
        <div className="btn-row">
          <ViewToggle view={view} onChange={setView} />
          {data && <ExportButtons title="Audit Log" columns={EXPORT_COLUMNS} rows={data.data} filename="audit-log" />}
        </div>
      </div>

      <div className="field" style={{ maxWidth: 220, marginBottom: "1rem" }}>
        <label htmlFor="entityType">Entity type</label>
        <select id="entityType" value={entityType} onChange={(e) => setEntityType(e.target.value)}>
          <option value="">All</option>
          <option value="Quotation">Quotation</option>
          <option value="ApprovalRequest">ApprovalRequest</option>
          <option value="DealHealthAlert">DealHealthAlert</option>
        </select>
      </div>

      {loading && <Loading />}
      <ErrorAlert message={error} />
      {data && data.data.length === 0 && <EmptyState label="No log entries." />}

      {data && data.data.length > 0 && view === "table" && (
        <table>
          <thead><tr><th>When</th><th>Entity</th><th>Action</th><th>Reason</th></tr></thead>
          <tbody>
            {data.data.map((log) => (
              <tr key={log.id}>
                <td>{new Date(log.createdAt).toLocaleString()}</td>
                <td>{log.entityType} · {log.entityId}</td>
                <td>{log.action}</td>
                <td>{log.reason || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {data && data.data.length > 0 && view === "card" && (
        <div className="record-grid">
          {data.data.map((log) => (
            <RecordCard
              key={log.id}
              title={log.action}
              fields={[
                { label: "When", value: new Date(log.createdAt).toLocaleString() },
                { label: "Entity", value: `${log.entityType} · ${log.entityId}` },
                { label: "Reason", value: log.reason || "—" },
              ]}
            />
          ))}
        </div>
      )}
    </>
  );
}
