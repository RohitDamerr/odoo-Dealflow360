import { useCallback, useEffect, useState } from "react";

// Shared loading/error/data plumbing for the many "fetch on mount, refetch on
// demand" list/detail pages — used enough times across this app that a small
// hook is warranted rather than repeating the same three useState calls everywhere.
export function useAsync(fn, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fn();
      setData(result);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    run();
  }, [run]);

  return { data, error, loading, refetch: run, setData };
}
