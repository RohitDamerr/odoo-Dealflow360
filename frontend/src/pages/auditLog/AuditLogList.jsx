import { useState } from "react";
import { AuditLogApi } from "../../api/auditLog.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, EmptyState } from "../../components/Ui";

export default function AuditLogList() {
  const [entityType, setEntityType] = useState("");
  const { data, loading, error } = useAsync(() => AuditLogApi.list(entityType ? { entityType } : {}), [entityType]);

  return (
    <>
      <div className="page-header"><h1>Audit Log</h1></div>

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

      {data && data.data.length > 0 && (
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
    </>
  );
}
