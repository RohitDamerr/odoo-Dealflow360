import { useEffect, useRef, useState } from "react";
import { NavLink } from "react-router-dom";

// Left-side hamburger — replaces the old horizontal nav-links row (which
// wrapped to 2 rows for a role with many links, e.g. admin's 12+) with a
// single control + vertical dropdown listing every link this user's role
// can see (same `links` list AppLayout.jsx already filters by role/permission).
export default function NavMenu({ links }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    function onClickOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  return (
    <div className="notif-bell-wrap nav-menu-wrap" ref={wrapRef}>
      <button className="notif-bell" onClick={() => setOpen((o) => !o)} aria-label="Navigation menu" type="button">
        <span className="material-symbols-outlined">menu</span>
      </button>

      {open && (
        <div className="notif-panel nav-menu-panel">
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.to === "/"} className="nav-menu-link" onClick={() => setOpen(false)}>
              {link.label}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}
