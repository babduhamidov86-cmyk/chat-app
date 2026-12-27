/* ======================= QO‘NG‘IROQLAR (WebRTC) ======================= */
/* Bir nechta STUN serveri, ICE pool va maksimal sifat sozlamalari */
const STUN = {
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:global.stun.twilio.com:3478" },
    {
      urls: [
        "turn:turn.evan-brass.net:3478?transport=udp",
        "turn:turn.evan-brass.net:3478?transport=tcp",
        "turns:turn.evan-brass.net:443?transport=tcp"
      ],
      username: "user",
      credential: "password"
    }
  ],
  iceCandidatePoolSize: 4,
  bundlePolicy: "max-bundle",
  rtcpMuxPolicy: "require",
  iceTransportPolicy: "all"
};
let pc = null, localStream = null, currentCall = null, remoteStream = null;
let incoming = null, pendingIce = [], callTimerInt = null, micOff = false, camOff = false;
let outgoingToneInt = null, incomingRingInt = null, incomingVibInt = null, qualityInt = null;
let iceRestarts = 0, callWatchdogInt = null, callConnectTries = 0, iceRestartAt = 0;
let rtcConfig = null, rtcConfigPromise = null;

/* ICE serverlar serverdan olinadi (TURN env sozlamalari bilan); xato bo'lsa STUN zaxira ishlatiladi */
async function loadRtcConfig() {
  if (rtcConfig) return rtcConfig;
  if (!rtcConfigPromise) {
    rtcConfigPromise = (async () => {
      try {
        const d = await api("/api/rtc-config");
        if (d && Array.isArray(d.iceServers) && d.iceServers.length) {
          rtcConfig = Object.assign({}, STUN, {
            iceServers: d.iceServers,
            iceTransportPolicy: d.iceTransportPolicy || STUN.iceTransportPolicy
          });
          if (d.iceCandidatePoolSize != null) rtcConfig.iceCandidatePoolSize = d.iceCandidatePoolSize;
          return rtcConfig;
        }
      } catch (e) {}
      rtcConfig = STUN;
      return rtcConfig;
    })();
  }
  return rtcConfigPromise;
}

/* ---------- qo‘ng‘iroq ohanglari (WebAudio) ---------- */
function playCallTone(kind) {
  try {
    const ctx = ensureAudioCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.01;
    if (kind === "out") {
      // Gudok: yumshoq ikki ohangli signal
      [[440, 0, 0.62], [480, 0, 0.62]].forEach(([f, off, dur]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.value = f;
        const peak = 0.02 + 0.7 * 0.085;
        g.gain.setValueAtTime(0.0001, t0 + off);
        g.gain.exponentialRampToValueAtTime(peak, t0 + off + 0.05);
        g.gain.setValueAtTime(peak, t0 + off + Math.max(0.08, dur - 0.1));
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + dur);
        o.connect(g).connect(ctx.destination);
        o.start(t0 + off); o.stop(t0 + off + dur + 0.02);
      });
    } else {
      // Kiruvchi jiringlash: yorqin uchlik
      [[880, 0, 0.16], [1175, 0.13, 0.16], [1568, 0.26, 0.22]].forEach(([f, off, dur]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "triangle"; o.frequency.value = f;
        const peak = 0.03 + 0.8 * 0.15;
        g.gain.setValueAtTime(0.0001, t0 + off);
        g.gain.exponentialRampToValueAtTime(peak, t0 + off + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + dur);
        o.connect(g).connect(ctx.destination);
        o.start(t0 + off); o.stop(t0 + off + dur + 0.03);
      });
    }
  } catch (e) {}
}
function startOutgoingTone() {
  stopOutgoingTone();
  try { ensureAudioCtx(); } catch (e) {}
  playCallTone("out");
  outgoingToneInt = setInterval(() => {
    if (!currentCall || currentCall.role !== "caller") { stopOutgoingTone(); return; }
    if (pc && (pc.connectionState === "connected" || pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed")) return;
    playCallTone("out");
  }, 2400);
}
function stopOutgoingTone() {
  if (outgoingToneInt) { clearInterval(outgoingToneInt); outgoingToneInt = null; }
}
function startIncomingRing() {
  stopIncomingRing();
  try { ensureAudioCtx(); } catch (e) {}
  playCallTone("in");
  incomingRingInt = setInterval(() => { if (!incoming) { stopIncomingRing(); return; } playCallTone("in"); }, 1700);
  try { if (navigator.vibrate) navigator.vibrate([280, 160, 280]); } catch (e) {}
  incomingVibInt = setInterval(() => { if (!incoming) { stopIncomingRing(); return; } try { if (navigator.vibrate) navigator.vibrate([280, 160, 280]); } catch (e) {} }, 1900);
}
function stopIncomingRing() {
  if (incomingRingInt) { clearInterval(incomingRingInt); incomingRingInt = null; }
  if (incomingVibInt) { clearInterval(incomingVibInt); incomingVibInt = null; }
  try { if (navigator.vibrate) navigator.vibrate(0); } catch (e) {}
}

/* ---------- media va sifat ---------- */
async function acquireLocalMedia(mode) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("Media qo‘llab-quvvatlanmaydi");
  const wantVideo = mode === "video";
  const richAudio = {
    echoCancellation: true, noiseSuppression: true, autoGainControl: true,
    channelCount: 1, sampleRate: 48000, latency: 0.01
  };
  const richVideo = { width: { ideal: 1280, max: 1920 }, height: { ideal: 720, max: 1080 }, frameRate: { ideal: 30, max: 30 }, facingMode: "user" };
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: richAudio, video: wantVideo ? richVideo : false });
  } catch (e) {
    // Qurilma ba'zi ideal constraint larni qo'llab-quvvatlamasa — oddiy sozlamalar bilan qayta urinamiz
    const fatal = e && (e.name === "NotAllowedError" || e.name === "SecurityError" || e.name === "PermissionDeniedError");
    if (fatal) throw e;
    stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: wantVideo });
  }
  // Audio trek har doim mavjud bo'lishini kafolatlaymiz (bir tomonlama ovoz muammosi oldini oladi)
  if (!stream.getAudioTracks().length) {
    try {
      const a = await navigator.mediaDevices.getUserMedia({ audio: true });
      a.getAudioTracks().forEach(t => stream.addTrack(t));
    } catch (e) {}
  }
  stream.getAudioTracks().forEach(t => {
    try { t.contentHint = "speech"; t.enabled = true; } catch (e) {}
  });
  stream.getVideoTracks().forEach(t => { try { t.contentHint = "motion"; } catch (e) {} });
  return stream;
}
function setQualityLabel(cls, text) {
  const q = $("callQuality");
  if (!q) return;
  q.classList.remove("hidden", "mid", "low");
  if (cls) q.classList.add(cls);
  q.innerHTML = "<i></i><span>Aloqa sifati: " + esc(text) + "</span>";
}
async function tuneSenders(conn) {
  if (!conn) return;
  for (const sender of conn.getSenders()) {
    try {
      const kind = sender.track && sender.track.kind;
      const params = sender.getParameters();
      if (!params.encodings || !params.encodings.length) params.encodings = [{}];
      params.encodings.forEach(enc => {
        if (kind === "video") {
          enc.maxBitrate = 3000000;
          enc.maxFramerate = 30;
          enc.scaleResolutionDownBy = 1;
        } else if (kind === "audio") {
          enc.maxBitrate = 128000;
        }
      });
      if (kind === "video") { try { params.degradationPreference = "maintain-framerate"; } catch (e) {} }
      await sender.setParameters(params);
    } catch (e) {}
  }
}
function stopQualityMonitor() {
  if (qualityInt) { clearInterval(qualityInt); qualityInt = null; }
  const q = $("callQuality");
  if (q) { q.classList.add("hidden"); q.classList.remove("mid", "low"); }
}
function startQualityMonitor() {
  if (qualityInt) return;
  setQualityLabel("mid", "Ulanmoqda...");
  const tick = async () => {
    if (!currentCall) { stopQualityMonitor(); return; }
    if (!pc) return;
    try {
      const stats = await pc.getStats();
      let rtt = null, loss = 0, recv = 0, jitter = 0, selectedPairId = null;
      stats.forEach(r => {
        if (r.type === "transport" && r.selectedCandidatePairId) selectedPairId = r.selectedCandidatePairId;
        if (r.type === "inbound-rtp" && !r.isRemote) {
          if (r.packetsLost != null) loss += Math.max(0, r.packetsLost);
          if (r.packetsReceived) recv += r.packetsReceived;
          if (r.jitter != null) jitter = Math.max(jitter, r.jitter);
        }
      });
      if (selectedPairId && typeof stats.get === "function") {
        const pair = stats.get(selectedPairId);
        if (pair && pair.currentRoundTripTime != null) rtt = pair.currentRoundTripTime;
      }
      if (rtt == null) {
        stats.forEach(r => {
          if (rtt == null && r.type === "candidate-pair" && r.state === "succeeded" && r.currentRoundTripTime != null) rtt = r.currentRoundTripTime;
        });
      }
      const cs = pc.connectionState || pc.iceConnectionState;
      if (cs === "connected" || cs === "completed") {
        clearCallWatchdog();
        const ratio = recv > 0 ? loss / (loss + recv) : 0;
        let score = 100;
        if (rtt != null) { if (rtt > 0.45) score -= 55; else if (rtt > 0.25) score -= 35; else if (rtt > 0.12) score -= 15; }
        if (ratio > 0.08) score -= 45; else if (ratio > 0.03) score -= 25; else if (ratio > 0.01) score -= 10;
        if (jitter > 0.08) score -= 15; else if (jitter > 0.04) score -= 7;
        let label = "A’lo", cls = "";
        if (score < 50) { label = "Past"; cls = "low"; }
        else if (score < 78) { label = "O‘rtacha"; cls = "mid"; }
        else if (score < 92) { label = "Yaxshi"; cls = ""; }
        const detail = rtt != null ? " · " + Math.round(rtt * 1000) + " ms" : "";
        setQualityLabel(cls, label + detail);
      } else if (cs === "failed") {
        setQualityLabel("low", "Uzildi");
      }
    } catch (e) {}
  };
  qualityInt = setInterval(tick, 2000);
  setTimeout(tick, 800);
}
function clearCallWatchdog() {
  if (callWatchdogInt) { clearInterval(callWatchdogInt); callWatchdogInt = null; }
}
function startCallWatchdog() {
  clearCallWatchdog();
  callConnectTries = 0;
  callWatchdogInt = setInterval(() => {
    if (!currentCall || !pc) return;
    const cs = pc.connectionState || pc.iceConnectionState;
    if (cs === "connected" || cs === "completed") { clearCallWatchdog(); return; }
    callConnectTries++;
    if (!pc.remoteDescription || !pc.remoteDescription.type) {
      // Offer/answer hali yetib bormagan bo'lsa — signalizatsiyani qayta yuboramiz
      if (callConnectTries === 5) {
        if (currentCall.role === "callee") sendWS({ type: "call_accept", chat_id: currentCall.chatId, call_id: currentCall.id, mode: currentCall.mode });
        else createOffer();
      } else if (callConnectTries >= 18) {
        setQualityLabel("low", "Ulanish o‘rnatilmadi");
        toast("Qo‘ng‘iroq ulanmadi. Qayta urinib ko‘ring.");
        endCall(true);
      }
      return;
    }
    if (callConnectTries === 8) {
      setQualityLabel("mid", "Tarmoq tekshirilmoqda...");
      tryRestartIce(true);
    } else if (callConnectTries === 15) {
      setQualityLabel("mid", "TURN orqali qayta urinilmoqda...");
      tryRestartIce(true);
    } else if (callConnectTries === 22) {
      setQualityLabel("mid", "Qayta ulanmoqda...");
      tryRestartIce(true);
    } else if (callConnectTries >= 30) {
      setQualityLabel("low", "Ulanish o‘rnatilmadi");
      toast("Qo‘ng‘iroq ulanmadi — tarmoq cheklangan. Birozdan so‘ng qayta urinib ko‘ring.");
      endCall(true);
    }
  }, 1000);
}
async function tryRestartIce(force) {
  if (!pc || !currentCall || currentCall.role !== "caller") return;
  if (iceRestarts >= 4 && !force) return;
  if (iceRestarts >= 6) return;
  if (typeof pc.restartIce !== "function") return;
  const nowMs = Date.now();
  if (!force && nowMs - iceRestartAt < 2500) return;
  iceRestartAt = nowMs;
  iceRestarts++;
  try {
    setQualityLabel("mid", "Qayta ulanmoqda...");
    pc.restartIce();
    const offer = await pc.createOffer({ iceRestart: true });
    await pc.setLocalDescription(offer);
    sendWS({ type: "rtc_offer", chat_id: currentCall.chatId, call_id: currentCall.id, sdp: offer });
  } catch (e) {}
}

/* ---------- qo‘ng‘iroq oqimi ---------- */
function startCall(mode) {
  if (!currentChat || !currentChat.peer) { toast("Suhbatni tanlang"); return; }
  if (currentCall) { toast("Qo‘ng‘iroq allaqachon davom etmoqda"); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast("Bu qurilmada qo‘ng‘iroq qilib bo‘lmaydi"); return; }
  const callId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const peer = currentChat.peer;
  currentCall = {
    id: callId, mode: mode, role: "caller", chatId: currentChat.id,
    peerName: peer.name, peerAvatar: peer.avatar || "", peerId: peer.id,
    offline: false, delivered: false
  };
  remoteStream = null; iceRestarts = 0; pendingIce = [];
  micOff = false; camOff = false;
  $("outTitle").textContent = peer.name;
  $("outSub").textContent = mode === "video" ? "Video qo‘ng‘iroq..." : "Ovozli qo‘ng‘iroq...";
  setAvatar($("outAvatar"), peer);
  $("outgoingCall").classList.remove("hidden");
  startOutgoingTone();
  const ok = sendWS({ type: "call", chat_id: currentChat.id, call_id: callId, mode: mode });
  if (!ok) { toast("Ulanish yo‘q"); stopCallUI(); }
}
function onIncomingCall(d) {
  if (currentCall || incoming) {
    sendWS({ type: "call_reject", chat_id: d.chat_id, call_id: d.call_id, busy: true });
    return;
  }
  incoming = { id: d.call_id, chatId: d.chat_id, mode: d.mode, name: d.from_name, avatar: d.from_avatar, peerId: d.from_id };
  $("callTitle").textContent = d.from_name || "Foydalanuvchi";
  $("callSub").innerHTML = d.mode === "video" ? icon("video") + " Video qo‘ng‘iroq" : icon("phone") + " Ovozli qo‘ng‘iroq";
  setAvatar($("incAvatar"), { name: d.from_name, avatar: d.from_avatar });
  $("incomingCall").classList.remove("hidden");
  startIncomingRing();
}
async function acceptCall() {
  if (!incoming) return;
  const inc = incoming;
  stopIncomingRing();
  try {
    localStream = await acquireLocalMedia(inc.mode);
  } catch (e) {
    toast("Mikrofon/kamera ruxsati berilmadi");
    sendWS({ type: "call_reject", chat_id: inc.chatId, call_id: inc.id });
    incoming = null;
    $("incomingCall").classList.add("hidden");
    return;
  }
  currentCall = {
    id: inc.id, mode: inc.mode, role: "callee", chatId: inc.chatId,
    peerName: inc.name, peerAvatar: inc.avatar, peerId: inc.peerId
  };
  incoming = null;
  micOff = false; camOff = false; remoteStream = null; iceRestarts = 0; pendingIce = [];
  $("incomingCall").classList.add("hidden");
  showActiveCall();
  sendWS({ type: "call_accept", chat_id: currentCall.chatId, call_id: currentCall.id, mode: currentCall.mode });
}
function rejectCall() {
  stopIncomingRing();
  if (incoming) {
    sendWS({ type: "call_reject", chat_id: incoming.chatId, call_id: incoming.id });
    incoming = null;
  }
  $("incomingCall").classList.add("hidden");
}
async function onCallAccepted(d) {
  if (!currentCall || currentCall.role !== "caller") return;
  stopOutgoingTone();
  if (d.call_id) currentCall.id = d.call_id;
  if (d.mode) currentCall.mode = d.mode;
  if (d.from_name) currentCall.peerName = d.from_name;
  if (d.from_avatar !== undefined) currentCall.peerAvatar = d.from_avatar;
  $("outgoingCall").classList.add("hidden");
  if (!localStream) {
    try {
      localStream = await acquireLocalMedia(currentCall.mode);
    } catch (e) {
      toast("Mikrofon/kamera ruxsati berilmadi");
      sendWS({ type: "call_end", chat_id: currentCall.chatId, call_id: currentCall.id });
      stopCallUI();
      return;
    }
  }
  showActiveCall();
  await createOffer();
}
function playRemoteMedia() {
  const rv = $("remoteVideo"), ra = $("remoteAudio");
  if (rv) {
    try { rv.muted = true; } catch (e) {}
    const pv = rv.play();
    if (pv && pv.catch) pv.catch(() => {});
  }
  if (ra && ra.srcObject) {
    try { ra.muted = false; ra.volume = 1; } catch (e) {}
    const pa = ra.play();
    if (pa && pa.catch) pa.catch(() => {
      // Mobil brauzer avtomatik oynatishni bloklasa — birinchi teginishda yoqamiz
      toast("Ovozni yoqish uchun ekranga bosing");
      const retry = () => {
        try { const p2 = ra.play(); if (p2 && p2.catch) p2.catch(() => {}); } catch (e) {}
        document.removeEventListener("pointerdown", retry, true);
      };
      document.addEventListener("pointerdown", retry, true);
    });
  }
}

async function createPeer() {
  if (pc) return pc;
  const cfg = await loadRtcConfig();
  if (pc) return pc;
  pc = new RTCPeerConnection(cfg);
  pc.onicecandidate = e => {
    if (e.candidate && currentCall) {
      sendWS({ type: "rtc_ice", chat_id: currentCall.chatId, call_id: currentCall.id, candidate: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate });
    }
  };
  pc.onicecandidateerror = e => {
    try { if (window.console) console.debug("[rtc] ICE candidate error", e && e.errorCode, e && e.errorText, e && e.url); } catch (er) {}
  };
  pc.ontrack = e => {
    // Har bir trekni yagona remoteStream ga qo'shamiz — video kelganda audio trek yo'qolmaydi
    if (!remoteStream) remoteStream = new MediaStream();
    if (e.streams && e.streams[0]) {
      e.streams[0].getTracks().forEach(t => {
        if (t && !remoteStream.getTracks().some(x => x.id === t.id)) remoteStream.addTrack(t);
      });
    }
    if (e.track && !remoteStream.getTracks().some(x => x.id === e.track.id)) remoteStream.addTrack(e.track);
    const rv = $("remoteVideo"), ra = $("remoteAudio");
    if (rv) { rv.muted = true; rv.srcObject = remoteStream; }
    if (ra) { ra.srcObject = remoteStream; }
    playRemoteMedia();
    if (e.track && e.track.kind === "video") { try { e.track.contentHint = "motion"; } catch (er) {} }
    else if (e.track) { try { e.track.contentHint = "speech"; e.track.enabled = true; } catch (er) {} }
    clearCallWatchdog();
  };
  pc.onconnectionstatechange = () => {
    const cs = pc && pc.connectionState;
    if (cs === "failed") { setQualityLabel("low", "Uzildi"); tryRestartIce(true); }
    else if (cs === "connected") {
      clearCallWatchdog();
      setQualityLabel("", "Yaxshi");
      if (!qualityInt) startQualityMonitor();
    } else if (cs === "disconnected") {
      setQualityLabel("mid", "Qayta ulanmoqda...");
      setTimeout(() => {
        if (pc && (pc.connectionState === "disconnected" || pc.iceConnectionState === "disconnected")) tryRestartIce(true);
      }, 2500);
    }
  };
  pc.oniceconnectionstatechange = () => {
    const st = pc && pc.iceConnectionState;
    if (st === "failed") { setQualityLabel("low", "Uzildi"); tryRestartIce(true); }
    else if (st === "connected" || st === "completed") { clearCallWatchdog(); }
  };
  if (localStream) localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
  await tuneSenders(pc);
  startCallWatchdog();
  return pc;
}
async function createOffer() {
  if (!currentCall) return;
  try {
    await createPeer();
    const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: currentCall.mode === "video" });
    await pc.setLocalDescription(offer);
    await tuneSenders(pc);
    sendWS({ type: "rtc_offer", chat_id: currentCall.chatId, call_id: currentCall.id, sdp: offer });
  } catch (e) {
    toast("Qo‘ng‘iroqni boshlashda xatolik");
    endCall(true);
  }
}
function remoteSdp(d, fallbackType) {
  const payload = d && d.sdp;
  if (payload && typeof payload === "object" && typeof payload.sdp === "string") {
    return { type: payload.type || fallbackType, sdp: payload.sdp };
  }
  if (typeof payload === "string") return { type: fallbackType, sdp: payload };
  return null;
}
async function onRemoteOffer(d) {
  if (!currentCall) return;
  if (d.call_id && currentCall.id && d.call_id !== currentCall.id) return;
  const sd = remoteSdp(d, "offer");
  if (!sd) return;
  try {
    await createPeer();
    await pc.setRemoteDescription(sd);
    await flushIce();
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await tuneSenders(pc);
    sendWS({ type: "rtc_answer", chat_id: currentCall.chatId, call_id: currentCall.id, sdp: answer });
    if (!qualityInt) startQualityMonitor();
  } catch (e) {
    toast("Qo‘ng‘iroqda uzilish yuz berdi");
    endCall(true);
  }
}
async function onRemoteAnswer(d) {
  if (!pc) return;
  const sd = remoteSdp(d, "answer");
  if (!sd) return;
  try {
    await pc.setRemoteDescription(sd);
    await flushIce();
    await tuneSenders(pc);
    if (!qualityInt) startQualityMonitor();
  } catch (e) {
    toast("Ulanishda xatolik — qayta urinilmoqda");
    tryRestartIce();
  }
}
async function onRemoteIce(d) {
  if (!d.candidate) return;
  if (pc && pc.remoteDescription && pc.remoteDescription.type) {
    try { await pc.addIceCandidate(d.candidate); } catch (e) {}
  } else pendingIce.push(d.candidate);
}
async function flushIce() {
  if (!pc) return;
  const list = pendingIce.slice();
  pendingIce = [];
  for (const c of list) { try { await pc.addIceCandidate(c); } catch (e) {} }
}
function showActiveCall() {
  const ac = $("activeCall");
  const isVideo = currentCall && currentCall.mode === "video";
  stopOutgoingTone(); stopIncomingRing();
  ac.classList.toggle("audio-mode", !isVideo);
  $("localVideo").srcObject = localStream;
  $("localVideo").play().catch(() => {});
  const ra0 = $("remoteAudio"), rv0 = $("remoteVideo");
  if (ra0) { ra0.srcObject = remoteStream || null; if (remoteStream) playRemoteMedia(); }
  if (rv0) { rv0.muted = true; rv0.srcObject = remoteStream || null; }
  $("camCallBtn").style.display = isVideo ? "" : "none";
  $("callTopName").textContent = (currentCall && currentCall.peerName) || "Foydalanuvchi";
  $("callTimer").textContent = "00:00";
  $("peerCallState").textContent = "";
  setAvatar($("acRemoteAvatar"), { name: currentCall ? currentCall.peerName : "?", avatar: currentCall ? currentCall.peerAvatar : "" });
  $("acRemoteName").textContent = (currentCall && currentCall.peerName) || "";
  $("outgoingCall").classList.add("hidden");
  $("incomingCall").classList.add("hidden");
  ac.classList.remove("hidden");
  updateToggleUI();
  startCallTimer();
  startQualityMonitor();
  if (pc) startCallWatchdog();
}
function startCallTimer() {
  if (callTimerInt) return;
  const t0 = Date.now();
  callTimerInt = setInterval(() => { $("callTimer").textContent = fmtDur((Date.now() - t0) / 1000); }, 500);
}
function stopCallUI() {
  clearInterval(callTimerInt);
  callTimerInt = null;
  clearCallWatchdog();
  stopOutgoingTone();
  stopIncomingRing();
  stopQualityMonitor();
  pendingIce = [];
  iceRestarts = 0;
  callConnectTries = 0;
  iceRestartAt = 0;
  if (pc) { try { pc.onicecandidate = null; pc.ontrack = null; pc.onconnectionstatechange = null; pc.oniceconnectionstatechange = null; pc.close(); } catch (e) {} pc = null; }
  if (localStream) { localStream.getTracks().forEach(t => { try { t.stop(); } catch (e) {} }); localStream = null; }
  const rv = $("remoteVideo"); if (rv) rv.srcObject = null;
  const ra = $("remoteAudio"); if (ra) { try { ra.pause(); } catch (e) {} ra.srcObject = null; }
  const lv = $("localVideo"); if (lv) lv.srcObject = null;
  remoteStream = null;
  $("activeCall").classList.add("hidden");
  $("incomingCall").classList.add("hidden");
  $("outgoingCall").classList.add("hidden");
  $("peerCallState").textContent = "";
  $("callTimer").textContent = "00:00";
  $("acRemoteName").textContent = "";
  const q = $("callQuality"); if (q) { q.classList.add("hidden"); q.classList.remove("mid", "low"); }
  incoming = null;
  currentCall = null;
  micOff = false; camOff = false;
}
function endCall(send) {
  if (send && currentCall) sendWS({ type: "call_end", chat_id: currentCall.chatId, call_id: currentCall.id });
  stopCallUI();
}
function updateToggleUI() {
  $("micToggle").classList.toggle("off", micOff);
  $("camToggle").classList.toggle("off", camOff);
  $("micLabel").textContent = micOff ? "Mikrofon o‘chiq" : "Mikrofon";
}
function toggleMic() {
  if (!localStream || !currentCall) return;
  micOff = !micOff;
  localStream.getAudioTracks().forEach(t => t.enabled = !micOff);
  updateToggleUI();
  sendWS({ type: "peer_state", chat_id: currentCall.chatId, mic: !micOff, cam: !camOff });
}
function toggleCam() {
  if (!localStream || !currentCall) return;
  camOff = !camOff;
  localStream.getVideoTracks().forEach(t => t.enabled = !camOff);
  updateToggleUI();
  sendWS({ type: "peer_state", chat_id: currentCall.chatId, mic: !micOff, cam: !camOff });
}
function showPeerState(d) {
  if (!currentCall || d.chat_id !== currentCall.chatId) return;
  const parts = [];
  if (!d.mic) parts.push(icon("mic-off") + " mikrofon o‘chiq");
  if (d.cam && currentCall.mode === "video") parts.push(icon("video-off") + " kamera o‘chiq");
  $("peerCallState").innerHTML = parts.join(" · ");
}

/* ---------- o‘tkazib yuborilgan qo‘ng‘iroqlar (push) ---------- */
function clearMissedPushes() {
  for (const k in missedCallData) delete missedCallData[k];
  const st = $("pushStack");
  if (st) st.innerHTML = "";
}
function dismissMissedPush(id) {
  delete missedCallData[id];
  const el = document.querySelector('.push-card[data-call="' + cssEsc(id) + '"]');
  if (el) el.remove();
}
function showMissedCalls(calls) {
  const stack = $("pushStack");
  if (!stack || !Array.isArray(calls)) return;
  calls.forEach(c => {
    if (!c || !c.id || missedCallData[c.id]) return;
    const keys = Object.keys(missedCallData);
    if (keys.length >= 5) dismissMissedPush(keys[0]);
    missedCallData[c.id] = c;
    const card = document.createElement("div");
    card.className = "push-card";
    card.dataset.call = c.id;
    const modeTxt = c.mode === "video" ? "video qo‘ng‘iroq" : "ovozli qo‘ng‘iroq";
    const when = c.created_at ? fmtTime(c.created_at) : "";
    const ava = c.caller_avatar ? asset(c.caller_avatar) : placeholderAvatar(c.caller_name || "?");
    card.innerHTML = '<img class="pc-ava" src="' + esc(ava) + '" alt="">' +
      '<div class="pc-body"><div class="pc-title">' + esc(c.caller_name || "Foydalanuvchi") + '</div>' +
      '<div class="pc-sub">' + icon("phone") + ' O‘tkazib yuborilgan ' + modeTxt + (when ? " · " + esc(when) : "") + '</div></div>' +
      '<div class="pc-actions"><button type="button" class="pc-call" onclick="redialMissed(\'' + esc(c.id) + '\')">Qayta qo‘ng‘iroq</button>' +
      '<button type="button" class="pc-x" onclick="dismissMissedPush(\'' + esc(c.id) + '\')" aria-label="Yopish">' + icon("x") + '</button></div>';
    stack.appendChild(card);
    setTimeout(() => {
      if (missedCallData[c.id] && document.querySelector('.push-card[data-call="' + cssEsc(c.id) + '"]')) dismissMissedPush(c.id);
    }, 60000);
  });
}
async function redialMissed(id) {
  const c = missedCallData[id];
  if (!c) return;
  dismissMissedPush(id);
  if (currentCall) { toast("Qo‘ng‘iroq allaqachon davom etmoqda"); return; }
  let chat = chats.find(x => x.id === c.chat_id);
  if (!chat) {
    try { await loadChats(); } catch (e) {}
    chat = chats.find(x => x.id === c.chat_id);
  }
  if (!chat) { toast("Suhbat topilmadi"); return; }
  const mode = c.mode === "video" ? "video" : "audio";
  if (currentChat && currentChat.id === chat.id && !isSpaceChat(chat)) { startCall(mode); return; }
  await openChat(chat);
  if (currentChat && currentChat.id === chat.id) startCall(mode);
}

window.addEventListener("beforeunload", () => {
  if (currentCall) sendWS({ type: "call_end", chat_id: currentCall.chatId, call_id: currentCall.id });
});


