// Tiny shared presentational bits reused across every page — not a component
// library, just the handful of repeated patterns (error banner, status pill,
// loading/empty states) factored out once.

export function ErrorAlert({ message }) {
  if (!message) return null;
  return <div className="alert error">{message}</div>;
}

export function SuccessAlert({ message }) {
  if (!message) return null;
  return <div className="alert success">{message}</div>;
}

export function StatusPill({ status }) {
  if (!status) return null;
  return <span className={`status-pill ${status}`}>{status.replace(/_/g, " ")}</span>;
}

export function Loading({ label = "Loading…" }) {
  return <div className="empty-state">{label}</div>;
}

export function EmptyState({ label = "Nothing here yet." }) {
  return <div className="empty-state">{label}</div>;
}
