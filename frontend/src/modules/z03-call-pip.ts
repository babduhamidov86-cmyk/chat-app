/* ---------- qo‘ng‘iroq: PiP, gapirish indikatori, timer ---------- */
let callPipOpen = false, pipDragged = false;
let speakTimer = null, speakAudioCtx = null, speakRemoteNode = null, speakLocalNode = null;

function updateCallPipInfo() {
  const c = currentCall;
  if (!c) return;
  const nm = $("pipName"); if (nm) nm.textContent = c.peerName || "Foydalanuvchi";
  const av = $("pipAvatar");
  if (av) {
    const aca = $("acRemoteAvatar");
    av.src = (aca && aca.src) ? aca.src : placeholderAvatar(c.peerName || "?");
  }
  const pip = $("callPip");
  if (pip) {
    pip.classList.toggle("pip-audio", c.mode !== "video");
    pip.classList.remove("ringing");
  }
  const st = $("pipState");
  if (st) st.textContent = "· " + (c.mode === "video" ? "video" : "ovozli");
  const pt = $("pipTimer"), ct = $("callTimer");
  if (pt && ct) pt.textContent = ct.textContent;
}

function toggleCallPiP(minimize: boolean, event?: Event) {
  if (event && event.stopPropagation) event.stopPropagation();
  if (!currentCall) return;
  const pip = $("callPip"), ac = $("activeCall");
  if (!pip || !ac) return;
  if (minimize) {
    callPipOpen = true;
    updateCallPipInfo();
    const pv = $("pipVideo");
    if (pv) {
      pv.muted = true;
      if (remoteStream && pv.srcObject !== remoteStream) {
        pv.srcObject = remoteStream;
        try { pv.play().catch(() => {}); } catch (e) {}
      }
    }
    ac.classList.add("pip-mode");
    pip.classList.add("show");
    pip.classList.toggle("remote-speaking", ac.classList.contains("remote-speaking"));
    pip.classList.toggle("local-speaking", ac.classList.contains("local-speaking"));
    if (pip.style.left) {
      const r = pip.getBoundingClientRect();
      pip.style.left = Math.round(Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - r.width - 8))) + "px";
      pip.style.top = Math.round(Math.min(Math.max(8, r.top), Math.max(8, window.innerHeight - r.height - 8))) + "px";
    }
  } else {
    callPipOpen = false;
    ac.classList.remove("pip-mode");
    pip.classList.remove("show");
  }
}

(function initPipDrag() {
  const pip = $("callPip");
  if (!pip) return;
  let start = null;
  pip.addEventListener("pointerdown", e => {
    if (e.target.closest && e.target.closest(".pip-expand")) return;
    if (!callPipOpen) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    start = { x: e.clientX, y: e.clientY, rect: pip.getBoundingClientRect(), moved: false, pid: e.pointerId };
    try { pip.setPointerCapture(e.pointerId); } catch (er) {}
  });
  pip.addEventListener("pointermove", e => {
    if (!start || e.pointerId !== start.pid) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 7) return;
    start.moved = true;
    pipDragged = true;
    pip.style.transition = "none";
    const nx = Math.min(Math.max(8, start.rect.left + dx), Math.max(8, window.innerWidth - start.rect.width - 8));
    const ny = Math.min(Math.max(8, start.rect.top + dy), Math.max(8, window.innerHeight - start.rect.height - 8));
    pip.style.left = Math.round(nx) + "px";
    pip.style.top = Math.round(ny) + "px";
    pip.style.right = "auto";
    pip.style.bottom = "auto";
  });
  const end = e => {
    if (!start) return;
    const moved = start.moved;
    start = null;
    pip.style.transition = "";
    try { pip.releasePointerCapture(e.pointerId); } catch (er) {}
    if (moved) setTimeout(() => { pipDragged = false; }, 80);
  };
  pip.addEventListener("pointerup", end);
  pip.addEventListener("pointercancel", end);
  pip.addEventListener("click", e => {
    if (pipDragged) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
})();
