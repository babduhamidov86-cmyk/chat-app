/* ---------- swipe-to-reply ---------- */
let msgSwipe = null;
function resetMsgSwipe(row, animate) {
  if (!row) return;
  row.classList.remove("swiping", "swipe-ready");
  if (animate) {
    row.classList.add("snapback");
    row.style.setProperty("--swipe-x", "0px");
    setTimeout(() => { row.classList.remove("snapback"); row.style.removeProperty("--swipe-x"); }, 360);
  } else {
    row.classList.remove("snapback");
    row.style.removeProperty("--swipe-x");
  }
}

msgBox.addEventListener("pointerdown", e => {
  if (e.pointerType === "mouse") return;
  if (e.button !== undefined && e.button > 0) return;
  if (!$("msgMenu").classList.contains("hidden")) return;
  const row = e.target.closest(".msg-row");
  if (!row || row.classList.contains("system")) return;
  if (e.target.closest("a,button,video,.reaction,.voice,.msg-media,.reply-quote")) return;
  msgSwipe = { row: row, id: row.dataset.id, x0: e.clientX, y0: e.clientY, dx: 0, lock: false, pid: e.pointerId };
}, { passive: true });

msgBox.addEventListener("pointermove", e => {
  if (!msgSwipe || e.pointerId !== msgSwipe.pid) return;
  const dx = e.clientX - msgSwipe.x0;
  const dy = e.clientY - msgSwipe.y0;
  if (!msgSwipe.lock) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { msgSwipe = null; return; }
    if (dx > 9 && dx > Math.abs(dy) * 1.2) {
      msgSwipe.lock = true;
      msgSwipe.row.classList.add("swiping");
      clearTimeout(lpTimer); lpTimer = null;
    } else return;
  }
  const clamped = Math.max(0, Math.min(96, dx * 0.82));
  msgSwipe.dx = clamped;
  msgSwipe.row.style.setProperty("--swipe-x", clamped + "px");
  msgSwipe.row.classList.toggle("swipe-ready", clamped >= 54);
  if (clamped > 4) suppressClick = true;
}, { passive: true });

function finishMsgSwipe(e) {
  if (!msgSwipe) return;
  if (e && e.pointerId !== undefined && e.pointerId !== msgSwipe.pid) return;
  const s = msgSwipe;
  msgSwipe = null;
  const row = s.row;
  if (!s.lock) return;
  const ready = s.dx >= 54;
  if (ready) {
    const m = messages.find(x => x.id === s.id);
    if (m) {
      try { navigator.vibrate && navigator.vibrate(12); } catch (er) {}
      startReply(m);
    }
  }
  resetMsgSwipe(row, true);
  suppressClick = true;
  setTimeout(() => { suppressClick = false; clearTimeout(lpTimer); lpTimer = null; }, 140);
}
msgBox.addEventListener("pointerup", finishMsgSwipe);
msgBox.addEventListener("pointercancel", finishMsgSwipe);

