import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { ROLE_LABELS } from "../constants/roles";
import { NAV_LINKS } from "./navConfig";

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const links = NAV_LINKS.filter((link) => link.roles.includes(user.role));

  async function handleLogout() {
    await logout();
    navigate("/login");
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <span className="brand">DealFlow360</span>
        <nav>
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.to === "/"}>
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="who">
          <span>{user.name}</span>
          <span className="badge-role">{ROLE_LABELS[user.role]}</span>
          <button className="btn secondary small" onClick={handleLogout}>Log out</button>
        </div>
      </header>
      <main className="page">
        <Outlet />
      </main>
    </div>
  );
}
