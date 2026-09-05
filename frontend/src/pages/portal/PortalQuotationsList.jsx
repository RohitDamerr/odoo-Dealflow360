import { Link } from "react-router-dom";
import { PortalApi } from "../../api/portal.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, EmptyState, StatusPill } from "../../components/Ui";

export default function PortalQuotationsList() {
  const { data, loading, error } = useAsync(() => PortalApi.listQuotations(), []);

  return (
    <>
      <div className="page-header"><h1>My Quotations</h1></div>

      {loading && <Loading />}
      <ErrorAlert message={error} />
      {data && data.data.length === 0 && <EmptyState label="No quotations yet." />}

      {data && data.data.length > 0 && (
        <table>
          <thead><tr><th>Status</th><th>Created</th></tr></thead>
          <tbody>
            {data.data.map((q) => (
              <tr key={q.id}>
                <td><Link to={`/portal/quotations/${q.id}`}><StatusPill status={q.status} /></Link></td>
                <td>{new Date(q.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
