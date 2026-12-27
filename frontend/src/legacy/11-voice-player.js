/* ======================= OVOZLI PLEYER ======================= */
function initPlayer(root, url) {
  if (!root) return;
  const bars = root.querySelector(".v-bars");
  const timeEl = root.querySelector(".v-time");
  const btn = root.querySelector(".v-play");
  const N = 30;
  const heights = [];
  for (let i = 0; i < N; i++) heights.push(5 + Math.abs(Math.sin(i * 1.7) * 17) + (i % 3) * 2);
  bars.innerHTML = heights.map(h => '<i style="height:' + Math.round(h) + 'px"></i>').join("");
  const barEls = bars.querySelectorAll("i");

  const audio = new Audio(url);
  let playing = false;
  activePlayers.push(audio);

  audio.addEventListener("loadedmetadata", () => { if (isFinite(audio.duration)) timeEl.textContent = fmtDur(audio.duration); });
  audio.addEventListener("timeupdate", () => {
    if (!audio.duration || !isFinite(audio.duration)) return;
    const idx = Math.floor((audio.currentTime / audio.duration) * N);
    barEls.forEach((el, i) => el.classList.toggle("on", i <= idx));
    timeEl.textContent = fmtDur(audio.currentTime) + " / " + fmtDur(audio.duration);
  });
  audio.addEventListener("ended", () => {
    playing = false;
    btn.innerHTML = icon("play");
    barEls.forEach(el => el.classList.remove("on"));
    if (isFinite(audio.duration)) timeEl.textContent = fmtDur(audio.duration);
  });

  btn.addEventListener("click", e => {
    e.stopPropagation();
    if (playing) {
      audio.pause(); playing = false;
      btn.innerHTML = icon("play");
    } else {
      activePlayers.forEach(a => { if (a !== audio) { try { a.pause(); } catch (e) {} } });
      audio.play().then(() => {
        playing = true;
        btn.innerHTML = icon("pause");
      }).catch(() => toast("Ovozni ijro etib bo‘lmadi"));
    }
  });

  bars.addEventListener("click", e => {
    const r = bars.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    if (audio.duration) audio.currentTime = p * audio.duration;
  });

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

