/* ======================= RASM / VIDEO YUBORISH ======================= */
$("attachBtn").addEventListener("click", () => $("fileInput").click());

$("fileInput").addEventListener("change", async e => {
  const file = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!file || !currentChat) return;
  if (!canPostCurrent()) { toast("Kanaldagi postlarni faqat kanal egasi yubora oladi"); return; }
  const chatId = currentChat.id;
  const replyId = replyTo && replyTo.chat_id === chatId ? replyTo.id : "";
  if (file.size > 100 * 1024 * 1024) { toast("Fayl juda katta (100 MB gacha)"); return; }
  toast("Yuklanmoqda...");
  let previewType = "file";
  if (file.type && file.type.indexOf("image/") === 0) previewType = "image";
  else if (file.type && file.type.indexOf("video/") === 0) previewType = "video";
  else if (file.type && file.type.indexOf("audio/") === 0) previewType = "voice";
  let opt = null;
  try { opt = optimisticMedia(previewType, URL.createObjectURL(file), replyId); } catch (e1) {}
  try {
    const res = await uploadFile(file);
    let mtype = "file";
    if (res.kind === "image") mtype = "image";
    else if (res.kind === "video") mtype = "video";
    else if (res.kind === "voice") mtype = "voice";
    const payload = { type: "message", chat_id: chatId, msg_type: mtype, content: res.url };
    if (replyId) payload.reply_to = replyId;
    if (opt) payload.client_id = opt.clientId;
    if (sendWS(payload)) {
      if (replyId && replyTo && replyTo.id === replyId) cancelReply();
    } else if (opt) { failOptimistic(opt.clientId); toast("Ulanish yo‘q"); }
    else toast("Ulanish yo‘q");
  } catch (e2) {
    if (opt) failOptimistic(opt.clientId);
    toast("Yuklashda xatolik: " + e2.message);
  }
});

