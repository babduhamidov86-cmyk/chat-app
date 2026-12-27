/* ---------- yon panel kengligi (desktop resizer) ---------- */
function initSideResizer() {
  const KEY = "tg_side_w";
  const root = document.documentElement;
  let saved = 0;
  try { saved = parseFloat(localStorage.getItem(KEY) || "0"); } catch (e) {}
  if (saved >= 270 && saved <= 460) root.style.setProperty("--side-w", saved + "px");
  const rz = $("sideResizer");
  const sb = $("sidebar");
  if (!rz || !sb) return;
  let dragging = false;
  const apply = w => {
    const max = Math.max(300, Math.min(460, Math.round(window.innerWidth * 0.42)));
    const nw = Math.max(268, Math.min(max, Math.round(w)));
    root.style.setProperty("--side-w", nw + "px");
    return nw;
  };
  rz.addEventListener("pointerdown", e => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    dragging = true;
    document.body.classList.add("side-resizing");
    rz.classList.add("dragging");
    try { rz.setPointerCapture(e.pointerId); } catch (er) {}
    apply(sb.getBoundingClientRect().width);
  });
  rz.addEventListener("pointermove", e => {
    if (!dragging) return;
    apply(e.clientX);
  });
  const end = e => {
    if (!dragging) return;
    dragging = false;
    document.body.classList.remove("side-resizing");
    rz.classList.remove("dragging");
    try { rz.releasePointerCapture(e.pointerId); } catch (er) {}
    try { localStorage.setItem(KEY, String(Math.round(sb.getBoundingClientRect().width))); } catch (er) {}
  };
  rz.addEventListener("pointerup", end);
  rz.addEventListener("pointercancel", end);
  rz.addEventListener("dblclick", () => {
    root.style.setProperty("--side-w", "340px");
    try { localStorage.removeItem(KEY); } catch (e) {}
  });
}

