/* ---------- lightbox: pastga tortib yopish + zoom ---------- */
let lbDrag = null, lbSuppressToggle = false;

function resetLightboxVars() {
  const img = $("lightboxImg");
  if (img) {
    img.classList.remove("zoomed");
    img.style.removeProperty("--lb-tx");
    img.style.removeProperty("--lb-ty");
    img.style.removeProperty("--lb-s");
  }
  const lb = $("lightbox");
  if (lb) { lb.classList.remove("dragging"); lb.style.opacity = ""; }
}

function openLightbox(src) {
  lbDrag = null;
  resetLightboxVars();
  $("lightboxImg").src = src;
  $("lightbox").classList.remove("hidden");
}

function closeLightbox(e) {
  const lb = $("lightbox");
  if (!lb) return;
  const t = e && e.target;
  if (!e || (t && (t.id === "lightbox" || (t.closest && t.closest(".close-lb"))))) {
    lb.classList.add("hidden");
    lbDrag = null;
    resetLightboxVars();
  }
}

function toggleZoom(e) {
  if (lbSuppressToggle) { lbSuppressToggle = false; if (e && e.stopPropagation) e.stopPropagation(); return; }
  e.stopPropagation();
  const img = $("lightboxImg");
  if (!img) return;
  img.classList.toggle("zoomed");
  img.style.removeProperty("--lb-tx");
  img.style.removeProperty("--lb-ty");
  img.style.removeProperty("--lb-s");
}

(function initLightboxGestures() {
  const lb = $("lightbox");
  if (!lb) return;
  lb.addEventListener("pointerdown", e => {
    if (e.target.closest && e.target.closest(".close-lb")) return;
    const img = $("lightboxImg");
    if (!img || img.classList.contains("zoomed")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    lbDrag = { x0: e.clientX, y0: e.clientY, t0: Date.now(), dx: 0, dy: 0, pid: e.pointerId, moved: false };
    try { lb.setPointerCapture(e.pointerId); } catch (er) {}
  });
  lb.addEventListener("pointermove", e => {
    if (!lbDrag || e.pointerId !== lbDrag.pid) return;
    const dx = e.clientX - lbDrag.x0, dy = e.clientY - lbDrag.y0;
    if (!lbDrag.moved) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      lbDrag.moved = true;
      lb.classList.add("dragging");
    }
    lbDrag.dx = dx; lbDrag.dy = dy;
    const img = $("lightboxImg");
    if (!img) return;
    const dist = Math.hypot(dx, Math.max(0, dy));
    img.style.setProperty("--lb-tx", (dx * 0.55).toFixed(1) + "px");
    img.style.setProperty("--lb-ty", dy.toFixed(1) + "px");
    img.style.setProperty("--lb-s", Math.max(0.7, 1 - dist / 1100).toFixed(3));
    lb.style.opacity = String(Math.max(0.3, 1 - dist / 520));
  });
  const end = e => {
    if (!lbDrag) return;
    if (e && e.pointerId !== undefined && e.pointerId !== lbDrag.pid) return;
    const d = lbDrag;
    lbDrag = null;
    lb.classList.remove("dragging");
    if (!d.moved) return;
    lbSuppressToggle = true;
    setTimeout(() => { lbSuppressToggle = false; }, 350);
    try { lb.releasePointerCapture(d.pid); } catch (er) {}
    const dist = Math.hypot(d.dx, Math.max(0, d.dy));
    const speed = dist / Math.max(1, Date.now() - d.t0);
    if (d.dy > 110 || (d.dy > 36 && speed > 1.05)) {
      lb.classList.add("hidden");
      lb.style.opacity = "";
      resetLightboxVars();
    } else {
      lb.style.opacity = "";
      const img = $("lightboxImg");
      if (img) {
        img.style.removeProperty("--lb-tx");
        img.style.removeProperty("--lb-ty");
        img.style.removeProperty("--lb-s");
      }
    }
  };
  lb.addEventListener("pointerup", end);
  lb.addEventListener("pointercancel", end);
})();

