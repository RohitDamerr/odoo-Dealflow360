import { useEffect, useState } from "react";

const SHOW_AFTER_PX = 240;

// Fixed bottom-right on every page (rendered once in AppLayout.jsx, outside
// <main> so it overlays regardless of scroll position) — only appears once
// there's actually somewhere to scroll back FROM, fades in/out with scroll.
export default function ScrollToTopButton() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    function onScroll() {
      setVisible(window.scrollY > SHOW_AFTER_PX);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <button
      className={`scroll-top-btn${visible ? " visible" : ""}`}
      onClick={scrollToTop}
      aria-label="Scroll to top"
      type="button"
    >
      <span className="material-symbols-outlined">keyboard_arrow_up</span>
    </button>
  );
}
