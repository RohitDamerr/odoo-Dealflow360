import { useMemo, useState } from "react";
import { PortalApi } from "../../api/portal.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, EmptyState, SearchField } from "../../components/Ui";
import { TIER_LABELS } from "../../constants/tiers";

// The customer's own read-only view of the catalog — base price, their
// tier's price-list discount (if any), tax, and the total that results, so
// they can see roughly what they'd pay before ever asking a rep for a quote.
export default function PortalProductsList() {
  const { data, loading, error } = useAsync(() => PortalApi.catalog(), []);
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const rows = data?.items || [];
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter((p) => p.name?.toLowerCase().includes(q) || p.id?.toLowerCase().includes(q));
  }, [data, search]);

  return (
    <>
      <div className="page-header">
        <h1>Products</h1>
        {data && <span className="badge-role">Your tier: {TIER_LABELS[data.tier] || data.tier}</span>}
      </div>
      <p className="subtitle">Prices already reflect your tier's discount — tax is added on top.</p>

      <SearchField placeholder="Search by name or product ID…" value={search} onChange={(e) => setSearch(e.target.value)} />

      {loading && <Loading />}
      <ErrorAlert message={error} />
      {data && filtered.length === 0 && <EmptyState label="No matching products." />}

      {data && filtered.length > 0 && (
        <table>
          <thead>
            <tr><th>Name</th><th>Category</th><th>Price</th><th>Your discount</th><th>Tax</th><th>Total</th></tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{p.category}</td>
                <td>${p.price.toFixed(2)}</td>
                <td>{p.discountPercent > 0 ? `${p.discountPercent}% off` : "—"}</td>
                <td>{p.taxPercent}%</td>
                <td><strong>${p.total.toFixed(2)}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
