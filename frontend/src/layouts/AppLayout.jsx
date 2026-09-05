import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { ROLE_LABELS, hasPermission } from "../constants/roles";
import { NAV_LINKS } from "./navConfig";
import NavMenu from "../components/NavMenu";
import NotificationBell from "../components/NotificationBell";
import ProfileMenu from "../components/ProfileMenu";
import ScrollToTopButton from "../components/ScrollToTopButton";

export default function AppLayout() {
  const { user } = useAuth();

  const links = NAV_LINKS.filter((link) => link.roles.includes(user.role) || hasPermission(user, link.permissionKey));

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <NavMenu links={links} />
          <NavLink to="/" className="brand" end>DealFlow360</NavLink>
        </div>
        <div className="who">
          <NotificationBell />
          <span className="badge-role">{ROLE_LABELS[user.role]}</span>
          <ProfileMenu />
        </div>
      </header>
      <main className="page">
        <Outlet />
      </main>
      <ScrollToTopButton />
    </div>
  );
}
