// Tiny shared presentational bits reused across every page — not a component
// library, just the handful of repeated patterns (error banner, status pill,
// loading/empty states) factored out once.
import { useState } from "react";
import { exportRowsToPdf, exportRowsToXlsx } from "../utils/export";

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

// Password `<input>` + an eye toggle to reveal/hide it while typing — used by
// Login/Register (and anywhere else a password is entered). Wraps the same
// `.field` markup every other labeled input uses, so it drops in without
// disturbing form.stack's spacing.
export function PasswordField({ id, label, value, onChange, autoComplete, required, minLength }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password-field">
        <input
          id={id}
          type={visible ? "text" : "password"}
          required={required}
          minLength={minLength}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
        />
        <button
          type="button"
          className="password-toggle"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
        >
          <span className="material-symbols-outlined">{visible ? "visibility_off" : "visibility"}</span>
        </button>
      </div>
    </div>
  );
}

// Shared search box — Quotations' kanban toolbar had its own inline version
// first; Users/Products/Customers/Warehouses now reuse this exact markup so
// the icon/input styling (index.css's .search-field) only needs to exist once.
export function SearchField({ value, onChange, placeholder }) {
  return (
    <div className="search-field">
      <span className="material-symbols-outlined">search</span>
      <input placeholder={placeholder} value={value} onChange={onChange} />
    </div>
  );
}

export function Loading({ label = "Loading…" }) {
  return <div className="empty-state">{label}</div>;
}

export function EmptyState({ label = "Nothing here yet." }) {
  return <div className="empty-state">{label}</div>;
}

// Quick-peek modal — a summary popup opened from a card, not a full page.
// Clicking the overlay or the × closes it; content + actions are up to the caller.
export function Modal({ title, icon, onClose, children, wide }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className={`modal-panel${wide ? " wide" : ""}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            {icon && <span className="material-symbols-outlined">{icon}</span>}
            {title}
          </h2>
          <button className="modal-close" onClick={onClose} aria-label="Close" type="button">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ModalRow({ label, value }) {
  return (
    <div className="modal-row">
      <span className="modal-row-label">{label}</span>
      <span className="modal-row-value">{value}</span>
    </div>
  );
}

// Generic card for the simple (non-kanban) list pages' card view — one
// title + a stack of label/value rows, same data the table view shows.
export function RecordCard({ title, fields, onClick }) {
  return (
    <div className="record-card" onClick={onClick} style={onClick ? { cursor: "pointer" } : undefined}>
      <div className="record-title">{title}</div>
      {fields.map((f, i) => (
        <div className="record-field" key={i}>
          <span className="k">{f.label}</span>
          <span className="v">{f.value}</span>
        </div>
      ))}
    </div>
  );
}

// Table/card format switch — same toggle button used on every list page.
export function ViewToggle({ view, onChange }) {
  return (
    <button className="btn secondary" onClick={() => onChange(view === "table" ? "card" : "table")} type="button">
      <span className="material-symbols-outlined" style={{ fontSize: 16, verticalAlign: "-3px", marginRight: 4 }}>
        {view === "table" ? "grid_view" : "table_rows"}
      </span>
      {view === "table" ? "Card view" : "Table view"}
    </button>
  );
}

// PDF/Excel export, driven by the exact same `columns`/`rows` the on-screen
// table already uses — see utils/export.js. Errors surface inline instead of
// silently downloading nothing (or, worse, a corrupt file) if generation fails.
export function ExportButtons({ title, columns, rows, filename }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(fn) {
    setError("");
    setBusy(true);
    try {
      await fn({ title, columns, rows, filename });
    } catch (err) {
      setError(err.message || "Export failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.3rem" }}>
      <div className="btn-row">
        <button className="btn secondary small" disabled={busy || rows.length === 0} onClick={() => run(exportRowsToPdf)} type="button">
          <span className="material-symbols-outlined" style={{ fontSize: 14, verticalAlign: "-2px", marginRight: 3 }}>picture_as_pdf</span>
          PDF
        </button>
        <button className="btn secondary small" disabled={busy || rows.length === 0} onClick={() => run(exportRowsToXlsx)} type="button">
          <span className="material-symbols-outlined" style={{ fontSize: 14, verticalAlign: "-2px", marginRight: 3 }}>grid_on</span>
          Excel
        </button>
      </div>
      {error && <span style={{ color: "var(--danger)", fontSize: "0.78rem" }}>{error}</span>}
    </div>
  );
}
