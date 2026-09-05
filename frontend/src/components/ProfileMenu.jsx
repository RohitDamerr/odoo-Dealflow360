import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { ROLES, ROLE_LABELS } from "../constants/roles";

// Header's hamburger (3-line) button — replaces the old bare name text next
// to the role badge (which read as a literal duplicate whenever a test
// account's name happened to match its role label, e.g. "Admin" "Admin").
// Name/email/customerId now live inside this dropdown instead, alongside
// logout (moved out of its own standalone topbar button).
export default function ProfileMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    function onClickOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  async function handleLogout() {
    await logout();
    navigate("/login");
  }

  return (
    <div className="notif-bell-wrap" ref={wrapRef}>
      <button className="notif-bell" onClick={() => setOpen((o) => !o)} aria-label="Profile menu" type="button">
        <span className="material-symbols-outlined">menu</span>
      </button>

      {open && (
        <div className="notif-panel profile-panel">
          <div className="profile-row"><span className="profile-k">Username</span><span className="profile-v">{user.name}</span></div>
          <div className="profile-row"><span className="profile-k">User ID</span><span className="profile-v code-num">{user.displayId}</span></div>
          {user.role === ROLES.customer_portal && (
            <div className="profile-row"><span className="profile-k">Customer ID</span><span className="profile-v code-num">{user.customerId}</span></div>
          )}
          <div className="profile-row"><span className="profile-k">Email</span><span className="profile-v">{user.email}</span></div>
          <div className="profile-row"><span className="profile-k">Role</span><span className="profile-v">{ROLE_LABELS[user.role]}</span></div>
          <button className="btn secondary small profile-logout" onClick={handleLogout} type="button">Log out</button>
        </div>
      )}
    </div>
  );
}
