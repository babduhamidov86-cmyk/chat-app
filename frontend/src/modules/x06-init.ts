function initNewUI() {
  initAccent();
  initSideResizer();
  initViewportSync();
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && infoOpen && window.innerWidth <= 1120) closeInfoPanel();
  });
  window.addEventListener("resize", () => {
    if (infoOpen && window.innerWidth > 1120) { const bd = $("infoBackdrop"); if (bd) bd.classList.remove("show"); }
  }, { passive: true });
}
