import { Link } from "react-router-dom";
import { FulfillmentApi } from "../../api/fulfillment.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, EmptyState, StatusPill } from "../../components/Ui";

export default function FulfillmentList() {
  const { data, loading, error } = useAsync(() => FulfillmentApi.list(), []);

  return (
    <>
      <div className="page-header"><h1>Fulfillment</h1></div>

      {loading && <Loading />}
      <ErrorAlert message={error} />

      {data && data.data.length === 0 && <EmptyState label="No fulfillment splits yet." />}

      {data && data.data.length > 0 && (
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
    </>
  );
}
