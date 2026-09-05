import { useState } from "react";
import { DealHealthApi } from "../../api/dealHealth.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, SuccessAlert, EmptyState, StatusPill, ViewToggle, ExportButtons, RecordCard } from "../../components/Ui";

const EXPORT_COLUMNS = [
  { header: "Customer", key: "quotation.customerName" },
  { header: "Type", key: (a) => a.type.replace(/_/g, " ") },
  { header: "Status", key: "status" },
];

export default function DealHealthList() {
  const { data, loading, error, refetch } = useAsync(() => DealHealthApi.list(), []);
  const [actionError, setActionError] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [scanning, setScanning] = useState(false);
  const [view, setView] = useState("table");

  function actionButtons(alert) {
    if (alert.status === "resolved") return null;
    return (
      <div className="btn-row">
        <button className="btn small" onClick={() => act(DealHealthApi.nudge, alert.id)}>Nudge</button>
        {alert.status !== "escalated" && (
          <button className="btn secondary small" onClick={() => act(DealHealthApi.escalate, alert.id)}>Escalate</button>
        )}
        <button className="btn secondary small" onClick={() => act(DealHealthApi.resolve, alert.id)}>Resolve</button>
      </div>
    );
  }

  async function handleScan() {
    setActionError("");
    setActionMsg("");
    setScanning(true);
    try {
      const result = await DealHealthApi.scan();
      const total = (result.stalled?.length || 0) + (result.anomalies?.length || 0);
      setActionMsg(`Scan complete — ${total} new alert(s) (${result.stalled?.length || 0} stalled, ${result.anomalies?.length || 0} discount anomaly).`);
      refetch();
    } catch (err) {
      setActionError(err.response?.data?.message || "Scan failed");
    } finally {
      setScanning(false);
    }
  }

  async function act(fn, id) {
    setActionError("");
    try {
      await fn(id);
      refetch();
    } catch (err) {
      setActionError(err.response?.data?.message || "Action failed");
    }
  }

  return (
    <>
      <div className="page-header">
        <h1>Deal Health</h1>
        <div className="btn-row">
          <ViewToggle view={view} onChange={setView} />
          {data && <ExportButtons title="Deal Health Alerts" columns={EXPORT_COLUMNS} rows={data.data} filename="deal-health-alerts" />}
          <button className="btn" onClick={handleScan} disabled={scanning}>{scanning ? "Scanning…" : "Run scan"}</button>
        </div>
      </div>

      <ErrorAlert message={error || actionError} />
      <SuccessAlert message={actionMsg} />
      {loading && <Loading />}
      {data && data.data.length === 0 && <EmptyState label="No alerts — nothing looks at-risk right now." />}

      {data && data.data.length > 0 && view === "table" && (
        <table>
          <thead><tr><th>Customer</th><th>Type</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {data.data.map((alert) => (
              <tr key={alert.id}>
                <td>{alert.quotation?.customerName}</td>
                <td>{alert.type.replace(/_/g, " ")}</td>
                <td><StatusPill status={alert.status} /></td>
                <td>{actionButtons(alert)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {data && data.data.length > 0 && view === "card" && (
        <div className="record-grid">
          {data.data.map((alert) => (
            <RecordCard
              key={alert.id}
              title={alert.quotation?.customerName}
              fields={[
                { label: "Type", value: alert.type.replace(/_/g, " ") },
                { label: "Status", value: <StatusPill status={alert.status} /> },
                { label: "", value: actionButtons(alert) },
              ]}
            />
          ))}
        </div>
      )}
    </>
  );
}
