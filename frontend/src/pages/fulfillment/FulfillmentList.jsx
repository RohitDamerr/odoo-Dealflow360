import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FulfillmentApi } from "../../api/fulfillment.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, EmptyState, StatusPill, ViewToggle, ExportButtons, RecordCard } from "../../components/Ui";

const EXPORT_COLUMNS = [
  { header: "Customer", key: "quotation.customerName" },
  { header: "Product", key: "quotationLine.product.name" },
  { header: "Warehouse", key: (s) => s.warehouse?.name || "Backorder" },
  { header: "Qty", key: "qty" },
  { header: "Status", key: "status" },
];

export default function FulfillmentList() {
  const navigate = useNavigate();
  const [view, setView] = useState("table");
  const { data, loading, error } = useAsync(() => FulfillmentApi.list(), []);

  return (
    <>
      <div className="page-header">
        <h1>Fulfillment</h1>
        <div className="btn-row">
          <ViewToggle view={view} onChange={setView} />
          {data && <ExportButtons title="Fulfillment" columns={EXPORT_COLUMNS} rows={data.data} filename="fulfillment" />}
        </div>
      </div>

      {loading && <Loading />}
      <ErrorAlert message={error} />

      {data && data.data.length === 0 && <EmptyState label="No fulfillment splits yet." />}

      {data && data.data.length > 0 && view === "table" && (
        <table>
          <thead>
            <tr><th>Customer</th><th>Product</th><th>Warehouse</th><th>Qty</th><th>Status</th></tr>
          </thead>
          <tbody>
            {data.data.map((split) => (
              <tr key={split.id}>
                <td><Link to={`/fulfillment/${split.quotationId}`}>{split.quotation?.customerName}</Link></td>
                <td>{split.quotationLine?.product?.name}</td>
                <td>{split.warehouse?.name || "—"}</td>
                <td>{split.qty}</td>
                <td><StatusPill status={split.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {data && data.data.length > 0 && view === "card" && (
        <div className="record-grid">
          {data.data.map((split) => (
            <RecordCard
              key={split.id}
              title={split.quotation?.customerName}
              onClick={() => navigate(`/fulfillment/${split.quotationId}`)}
              fields={[
                { label: "Product", value: split.quotationLine?.product?.name },
                { label: "Warehouse", value: split.warehouse?.name || "Backorder" },
                { label: "Qty", value: split.qty },
                { label: "Status", value: <StatusPill status={split.status} /> },
              ]}
            />
          ))}
        </div>
      )}
    </>
  );
}
