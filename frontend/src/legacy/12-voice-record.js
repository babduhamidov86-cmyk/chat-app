/* ======================= OVOZLI XABAR YOZISH ======================= */
let mediaRec = null, recChunks = [], recTimer = null, recStart = 0, recReplyTo = null;

$("micBtn").addEventListener("click", () => {
  if (mediaRec && mediaRec.state === "recording") { stopRecording(true); return; }
  startRecording();
});

async function startRecording() {
  if (!currentChat) return;
  if (!canPostCurrent()) { toast("Kanaldagi postlarni faqat kanal egasi yubora oladi"); return; }
  recReplyTo = replyTo && replyTo.chat_id === currentChat.id ? replyTo : null;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast("Bu qurilmada ovoz yozib bo‘lmaydi"); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recChunks = [];
    const opts = {};
    if (window.MediaRecorder) {
      if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) opts.mimeType = "audio/webm;codecs=opus";
      else if (MediaRecorder.isTypeSupported("audio/webm")) opts.mimeType = "audio/webm";
    }
    mediaRec = new MediaRecorder(stream, opts);
    mediaRec.ondataavailable = e => { if (e.data && e.data.size) recChunks.push(e.data); };
    mediaRec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      clearInterval(recTimer);
      $("recBar").classList.add("hidden");
      $("micBtn").classList.remove("rec");
    };
    mediaRec.start();
    recStart = Date.now();
    $("recTime").textContent = "00:00";
    $("recBar").classList.remove("hidden");
    $("micBtn").classList.add("rec");
    recTimer = setInterval(() => {
      $("recTime").textContent = fmtDur((Date.now() - recStart) / 1000);
      if (Date.now() - recStart > 300000) stopRecording(true);
    }, 250);
  } catch (e) { toast("Mikrofonga ruxsat berilmadi"); }
}

async function stopRecording(send) {
  if (!mediaRec || mediaRec.state !== "recording") return;
  const chunks = recChunks;
  const blobType = mediaRec.mimeType || "audio/webm";
  const chatId = currentChat ? currentChat.id : null;
  const replyId = recReplyTo && recReplyTo.chat_id === chatId ? recReplyTo.id : "";
  mediaRec.stop();
  mediaRec = null;
  recReplyTo = null;
  if (!send || !chunks.length || !chatId) return;
  const blob = new Blob(chunks, { type: blobType });
  const ext = blobType.indexOf("ogg") >= 0 ? ".ogg" : ".webm";
  const file = new File([blob], "voice" + ext, { type: blobType });
  let opt = null, blobUrl = "";
  try { blobUrl = URL.createObjectURL(blob); opt = optimisticMedia("voice", blobUrl, replyId); } catch (e0) {}
  try {
    const res = await uploadFile(file);
    const payload = { type: "message", chat_id: chatId, msg_type: "voice", content: res.url };
    if (replyId) payload.reply_to = replyId;
    if (opt) payload.client_id = opt.clientId;
    if (sendWS(payload)) { if (replyId && replyTo && replyTo.id === replyId) cancelReply(); }
    else if (opt) { failOptimistic(opt.clientId); toast("Ulanish yo‘q"); }
  } catch (e) {
    if (opt) failOptimistic(opt.clientId);
    toast("Ovozni yuklab bo‘lmadi: " + e.message);
  }
}

function cancelRecording() {
  if (mediaRec) { recChunks = []; try { mediaRec.stop(); } catch (e) {} mediaRec = null; }
  clearInterval(recTimer);
  $("recBar").classList.add("hidden");
  $("micBtn").classList.remove("rec");
}

async function uploadFile(file) {
  const fd = new FormData();
  fd.append("file", file);
  const r = await fetch("/api/upload", { method: "POST", body: fd, headers: { "X-Token": token } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.detail || "Yuklashda xatolik");
  return data;
}

