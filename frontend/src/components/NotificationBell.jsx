import { useCallback, useEffect, useRef, useState } from "react";
import { RoleInvitationsApi } from "../api/roleInvitations.api";
import { tokenStore } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { ROLES, ROLE_LABELS } from "../constants/roles";

const POLL_MS = 20000;

// Header bell — every logged-in user's own role-invitation inbox (including
// a "pending" account, which has no other permission at all: this is often
// the ONLY functional thing on their screen). No permission gating here on
// purpose, same reasoning as the backend route it calls.
export default function NotificationBell() {
  const { refreshMe } = useAuth();
  const [invitations, setInvitations] = useState([]);
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const wrapRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setInvitations(await RoleInvitationsApi.listMine());
    } catch {
      // Silent — a failed poll shouldn't surface an error banner in the
      // header; the next poll (or the next manual open) just tries again.
    }
  }, []);

  // Initial fetch on mount + poll, same accepted shape as useAsync.js's
  // run()-on-mount (this app has no WebSocket/SSE infra to push updates instead).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    function onClickOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  function roleLabel(inv) {
    // A custom role's real display name isn't known here (only its id) —
    // this bell has no reason to fetch the full roles list just for that,
    // so it names the role generically; RolesConfig.jsx is where an admin
    // sees custom roles by their actual label.
    return inv.role === ROLES.custom_role ? "a custom role" : ROLE_LABELS[inv.role];
  }

  async function handleAccept(id) {
    setBusyId(id);
    try {
      const { accessToken, refreshToken } = await RoleInvitationsApi.accept(id);
      // Must happen BEFORE refreshMe() (and before anything else re-renders
      // and fires its own request, e.g. Home() mounting <Dashboard/> the
      // instant `user.role` changes) — the token this browser was using
      // still carries the OLD role, so every request until this line would
      // otherwise keep hitting a stale-permission 403.
      tokenStore.set(accessToken, refreshToken);
      setInvitations((prev) => prev.filter((i) => i.id !== id));
      await refreshMe(); // role/effectivePermissions/nav update immediately, no reload
    } catch {
      load(); // state may have moved under us (e.g. already resolved) — resync
    } finally {
      setBusyId(null);
    }
  }

  async function handleDecline(id) {
    setBusyId(id);
    try {
      await RoleInvitationsApi.decline(id);
      setInvitations((prev) => prev.filter((i) => i.id !== id));
    } catch {
      load();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="notif-bell-wrap" ref={wrapRef}>
      <button className="notif-bell" onClick={() => setOpen((o) => !o)} aria-label="Notifications" type="button">
        <span className="material-symbols-outlined">notifications</span>
        {invitations.length > 0 && <span className="notif-badge">{invitations.length}</span>}
      </button>

      {open && (
        <div className="notif-panel">
          {invitations.length === 0 && <div className="notif-empty">No invitations right now.</div>}
          {invitations.map((inv) => (
            <div className="notif-item" key={inv.id}>
              <div className="notif-text">
                You've been invited to become: <strong>{roleLabel(inv)}</strong>
              </div>
              <div className="notif-actions">
                <button className="notif-accept" disabled={busyId === inv.id} onClick={() => handleAccept(inv.id)} aria-label="Accept" type="button">
                  <span className="material-symbols-outlined">check</span>
                </button>
                <button className="notif-decline" disabled={busyId === inv.id} onClick={() => handleDecline(inv.id)} aria-label="Decline" type="button">
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
