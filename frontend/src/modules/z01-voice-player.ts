/* ============================================================
   v14 UX MODULE C — voice seek, lightbox gestures, call PiP, boot
   ============================================================ */

/* ---------- ovozli pleyer: drag-seek, tezlik, waveform ---------- */
function initPlayer(root, url) {
  if (!root) return;
  if (root.dataset.v14Init === "1") return;
  root.dataset.v14Init = "1";
  const bars = root.querySelector(".v-bars");
  const timeEl = root.querySelector(".v-time");
  const btn = root.querySelector(".v-play");
  if (!bars || !timeEl || !btn) return;
  const N = 30;
  const heights = [];
  for (let i = 0; i < N; i++) heights.push(5 + Math.abs(Math.sin(i * 1.7) * 17) + (i % 3) * 2);
  bars.innerHTML = heights.map(h => '<i style="height:' + Math.round(h) + 'px"></i>').join("");
  const barEls = bars.querySelectorAll("i");

  const audio = new Audio(url);
  audio.preload = "metadata";
  let playing = false;
  let pendingFrac = null;
  let lastPaint = 0;
  activePlayers.push(audio);

  const dur = () => (isFinite(audio.duration) && audio.duration > 0) ? audio.duration : 0;
  function paint() {
    const d = dur();
    let frac = d ? audio.currentTime / d : (pendingFrac != null ? pendingFrac : 0);
    frac = Math.min(1, Math.max(0, frac));
    const idx = Math.round(frac * (N - 1));
    barEls.forEach((el, i) => el.classList.toggle("on", i <= idx));
    if (d && !seeking) timeEl.textContent = fmtDur(audio.currentTime) + " / " + fmtDur(d);
  }

  audio.addEventListener("loadedmetadata", () => {
    if (dur()) timeEl.textContent = fmtDur(audio.duration);
    if (pendingFrac != null && dur()) {
      try { audio.currentTime = pendingFrac * dur(); } catch (e) {}
      pendingFrac = null;
    }
    paint();
  });
  audio.addEventListener("timeupdate", () => {
    const now = Date.now();
    if (seeking || now - lastPaint < 50) return;
    lastPaint = now;
    paint();
  });
  audio.addEventListener("ended", () => {
    playing = false;
    btn.innerHTML = icon("play");
    barEls.forEach(el => el.classList.remove("on"));
    if (dur()) timeEl.textContent = fmtDur(audio.duration);
  });

  btn.addEventListener("click", e => {
    e.stopPropagation();
    if (playing) {
      audio.pause(); playing = false;
      btn.innerHTML = icon("play");
    } else {
      activePlayers.forEach(a => { if (a !== audio) { try { a.pause(); } catch (e2) {} } });
      audio.play().then(() => {
        playing = true;
        btn.innerHTML = icon("pause");
        paint();
      }).catch(() => toast("Ovozni ijro etib bo‘lmadi"));
    }
  });

  let seeking = false;
  function seekAt(clientX) {
    const r = bars.getBoundingClientRect();
    if (!r.width) return;
    const f = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    pendingFrac = f;
    if (dur()) {
      try { audio.currentTime = f * dur(); } catch (e) {}
      pendingFrac = null;
      timeEl.textContent = fmtDur(audio.currentTime) + " / " + fmtDur(dur());
    } else {
      timeEl.textContent = "00:00";
    }
    paint();
  }
  bars.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    seeking = true;
    bars.classList.add("seeking");
    try { bars.setPointerCapture(e.pointerId); } catch (er) {}
    seekAt(e.clientX);
  });
  bars.addEventListener("pointermove", e => {
    if (!seeking) return;
    e.preventDefault();
    seekAt(e.clientX);
  });
  const endSeek = e => {
    if (!seeking) return;
    seeking = false;
    bars.classList.remove("seeking");
    try { bars.releasePointerCapture(e.pointerId); } catch (er) {}
    paint();
  };
  bars.addEventListener("pointerup", endSeek);
  bars.addEventListener("pointercancel", endSeek);

  // ijro tezligi: 1x → 1.5x → 2x
  const SPEEDS = [1, 1.5, 2];
  let speedIdx = 0;
  const speedBtn = document.createElement("button");
  speedBtn.className = "v-speed";
  speedBtn.type = "button";
  speedBtn.textContent = "1x";
  speedBtn.title = "Ijro tezligi";
  speedBtn.addEventListener("click", e => {
    e.stopPropagation();
    speedIdx = (speedIdx + 1) % SPEEDS.length;
    audio.playbackRate = SPEEDS[speedIdx];
    speedBtn.textContent = SPEEDS[speedIdx] + "x";
  });
  root.appendChild(speedBtn);
}

