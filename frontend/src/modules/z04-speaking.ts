
function makeAnalyserNode(stream) {
  if (!stream) return null;
  try {
    if (!stream.getAudioTracks || !stream.getAudioTracks().length) return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!speakAudioCtx) speakAudioCtx = new AC();
    if (speakAudioCtx.state === "suspended") { try { speakAudioCtx.resume(); } catch (e) {} }
    const src = speakAudioCtx.createMediaStreamSource(stream);
    const an = speakAudioCtx.createAnalyser();
    an.fftSize = 512;
    an.smoothingTimeConstant = 0.55;
    src.connect(an);
    return { src: src, an: an, buf: new Uint8Array(an.fftSize) };
  } catch (e) { return null; }
}

function analyserLevel(node) {
  if (!node) return 0;
  try {
    node.an.getByteTimeDomainData(node.buf);
    let sum = 0;
    for (let i = 0; i < node.buf.length; i++) {
      const v = (node.buf[i] - 128) / 128;
      sum += v * v;
    }
    return Math.sqrt(sum / node.buf.length);
  } catch (e) { return 0; }
}

function startSpeakingMonitor() {
  stopSpeakingMonitor();
  let lastRemoteStream = null, lastLocalStream = null;
  speakTimer = setInterval(() => {
    if (!currentCall) { stopSpeakingMonitor(); return; }
    if (remoteStream !== lastRemoteStream) {
      if (speakRemoteNode) { try { speakRemoteNode.src.disconnect(); } catch (e) {} }
      speakRemoteNode = makeAnalyserNode(remoteStream);
      lastRemoteStream = remoteStream;
    }
    if (localStream !== lastLocalStream) {
      if (speakLocalNode) { try { speakLocalNode.src.disconnect(); } catch (e) {} }
      speakLocalNode = makeAnalyserNode(localStream);
      lastLocalStream = localStream;
    }
    if (callPipOpen && remoteStream) {
      const pv = $("pipVideo");
      if (pv && pv.srcObject !== remoteStream) { pv.srcObject = remoteStream; try { pv.play().catch(() => {}); } catch (e) {} }
    }
    const rl = analyserLevel(speakRemoteNode);
    const ll = micOff ? 0 : analyserLevel(speakLocalNode);
    const rs = rl > 0.035, ls = ll > 0.05;
    const ac = $("activeCall"), pip = $("callPip");
    if (ac) { ac.classList.toggle("remote-speaking", rs); ac.classList.toggle("local-speaking", ls); }
    if (pip) { pip.classList.toggle("remote-speaking", rs); pip.classList.toggle("local-speaking", ls); }
    const badge = $("speakingBadge");
    if (badge) {
      if (rs) badge.innerHTML = "<i><b></b><b></b><b></b></i>" + esc((currentCall && currentCall.peerName) || "Suhbatdosh") + " gapirmoqda";
      else if (ls) badge.innerHTML = "<i><b></b><b></b><b></b></i>Siz gapirmoqdasiz";
      else if (badge.innerHTML) badge.innerHTML = "";
    }
  }, 140);
}

function stopSpeakingMonitor() {
  if (speakTimer) { clearInterval(speakTimer); speakTimer = null; }
  try { if (speakLocalNode && speakLocalNode.src) speakLocalNode.src.disconnect(); } catch (e) {}
  try { if (speakRemoteNode && speakRemoteNode.src) speakRemoteNode.src.disconnect(); } catch (e) {}
  speakLocalNode = null;
  speakRemoteNode = null;
  try { if (speakAudioCtx && speakAudioCtx.state !== "closed") speakAudioCtx.close(); } catch (e) {}
  speakAudioCtx = null;
  const ac = $("activeCall"); if (ac) ac.classList.remove("remote-speaking", "local-speaking");
  const pip = $("callPip"); if (pip) pip.classList.remove("remote-speaking", "local-speaking");
  const badge = $("speakingBadge"); if (badge) badge.innerHTML = "";
}

const _v14ShowActiveCall = showActiveCall;
showActiveCall = function() {
  _v14ShowActiveCall();
  callPipOpen = false;
  const pip = $("callPip");
  if (pip) pip.classList.remove("show", "remote-speaking", "local-speaking", "ringing");
  const ac = $("activeCall");
  if (ac) ac.classList.remove("pip-mode", "remote-speaking", "local-speaking");
  const pv = $("pipVideo");
  if (pv) pv.srcObject = remoteStream || null;
  updateCallPipInfo();
  startSpeakingMonitor();
};

const _v14StopCallUI = stopCallUI;
stopCallUI = function() {
  stopSpeakingMonitor();
  callPipOpen = false;
  const pip = $("callPip");
  if (pip) pip.classList.remove("show", "remote-speaking", "local-speaking", "ringing");
  const ac = $("activeCall");
  if (ac) ac.classList.remove("pip-mode", "remote-speaking", "local-speaking");
  const pv = $("pipVideo");
  if (pv) { try { pv.srcObject = null; } catch (e) {} }
  _v14StopCallUI();
};

function startCallTimer() {
  if (callTimerInt) return;
  const t0 = Date.now();
  const tick = () => {
    const txt = fmtDur((Date.now() - t0) / 1000);
    const ct = $("callTimer"); if (ct) ct.textContent = txt;
    const pt = $("pipTimer"); if (pt) pt.textContent = txt;
  };
  callTimerInt = setInterval(tick, 500);
  tick();
}

