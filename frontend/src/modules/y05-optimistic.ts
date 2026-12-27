/* ---------- optimistic yuborish ---------- */
function newClientId() {
  return "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + (++msgTmpSeq);
}

function optimisticLocal(msgType, content, replyId, clientId, localUrl) {
  if (!currentChat || !me) return null;
  const chatId = currentChat.id;
  const now = Math.floor(Date.now() / 1000);
  const rm = replyId ? messages.find(x => x.id === replyId) : null;
  const tmp = {
    id: "tmp:" + clientId, chat_id: chatId, sender: me.id, sender_name: me.name || "Siz",
    type: msgType, content: content, created_at: now, edited_at: 0,
    reply_to: replyId || "",
    reply: rm ? { id: rm.id, sender: rm.sender, sender_name: rm.sender_name || senderName(rm.sender), type: rm.type, content: rm.content } : null,
    forwarded_from: "", forwarded_name: "", delivered_at: 0, read_at: 0, reactions: [],
    client_id: clientId, _sending: true, _failed: false, _localUrl: localUrl || ""
  };
  messages.push(tmp);
  const chat = chats.find(c => c.id === chatId);
  if (chat) { chat.last_message = tmp; chat.updated_at = now; sortChats(); renderChatList(); }
  if (currentChat && currentChat.id === chatId) {
    firstUnreadId = null;
    appendMessage(tmp, true);
  }
  return tmp;
}

function failOptimistic(clientId) {
  const cur = messages.find(x => x.client_id === clientId);
  if (cur && cur._sending) {
    cur._sending = false; cur._failed = true;
    updateAllTicks();
    const ch = chats.find(c => c.id === cur.chat_id);
    if (ch && ch.last_message && ch.last_message.id === cur.id) { ch.last_message = cur; renderChatList(); }
  }
}

function optimisticSend(msgType, content, replyId) {
  if (!currentChat || !me) return false;
  const chatId = currentChat.id;
  const clientId = newClientId();
  const payload: Record<string, any> = { type: "message", chat_id: chatId, msg_type: msgType, content: content, client_id: clientId };
  if (replyId) payload.reply_to = replyId;
  if (!sendWS(payload)) return false;
  optimisticLocal(msgType, content, replyId, clientId, "");
  setTimeout(() => failOptimistic(clientId), 12000);
  return true;
}

/* media/ovoz yuklanguncha lokal preview bilan optimistik xabar */
function optimisticMedia(msgType, localUrl, replyId) {
  if (!currentChat || !me) return null;
  const clientId = newClientId();
  const tmp = optimisticLocal(msgType, localUrl, replyId, clientId, localUrl);
  if (!tmp) return null;
  return { clientId: clientId };
}

function onSendClick() {
  const text = input.value.trim();
  if (!text) return;
  if (editing) {
    const id = editing.id;
    if (text === editing.content) { exitEditMode(true); return; }
    if (!sendWS({ type: "edit_message", message_id: id, content: text })) { toast("Ulanish yo‘q"); return; }
    exitEditMode(true);
    return;
  }
  if (!currentChat) return;
  if (!canPostCurrent()) { toast("Kanaldagi postlarni faqat kanal egasi yubora oladi"); return; }
  const replyId = replyTo ? replyTo.id : "";
  if (!optimisticSend("text", text, replyId)) {
    toast("Ulanish yo‘q. Qayta urinmoqda...");
    return;
  }
  input.value = "";
  autoGrow();
  syncSendMic();
  cancelReply();
  delete drafts[currentChat.id];
  saveDrafts();
  $("emojiPanel").classList.add("hidden");
  $("emojiBtn").classList.remove("open");
}

function sendSticker(id) {
  if (!currentChat) { toast("Avval suhbatni tanlang"); return; }
  if (!canPostCurrent()) { toast("Kanaldagi postlarni faqat kanal egasi yubora oladi"); return; }
  if (!STICKERS[id]) return;
  const replyId = replyTo ? replyTo.id : "";
  if (!optimisticSend("sticker", id, replyId)) { toast("Ulanish yo‘q"); return; }
  cancelReply();
  $("emojiPanel").classList.add("hidden");
  $("emojiBtn").classList.remove("open");
}

