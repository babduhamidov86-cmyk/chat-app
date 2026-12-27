/* ---------- mobil klaviatura / visualViewport ---------- */
function initViewportSync() {
  const sync = () => {
    const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    if (h > 0) document.documentElement.style.setProperty("--vh", Math.round(h) + "px");
  };
  sync();
  window.addEventListener("resize", sync, { passive: true });
  window.addEventListener("orientationchange", () => { setTimeout(sync, 120); }, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", sync, { passive: true });
    window.visualViewport.addEventListener("scroll", sync, { passive: true });
  }
  input.addEventListener("focus", () => {
    if (window.innerWidth > 820) return;
    setTimeout(() => { try { updateScrollBtn(); if (nearBottom()) scrollBottom(false); } catch (e) {} }, 240);
  }, { passive: true });
}

