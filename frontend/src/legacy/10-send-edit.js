/* ======================= XABAR YUBORISH / TAHRIRLASH ======================= */
const input = $("msgInput");

function autoGrow() {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 120) + "px";
}
function syncSendMic() {
  const has = input.value.trim().length > 0;
  $("sendBtn").classList.toggle("hidden", !has);
  $("micBtn").classList.toggle("hidden", has);
}
function saveDraft() {
  if (!currentChat || editing) return;
  const v = input.value;
  if (v.trim()) drafts[currentChat.id] = v; else delete drafts[currentChat.id];
  saveDrafts();
}

input.addEventListener("input", () => {
  autoGrow();
  syncSendMic();
  saveDraft();
});

input.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) {
    if (appSettings.enter_send !== false || e.ctrlKey || e.metaKey) {
      e.preventDefault();
      onSendClick();
    }
  }
  if (e.key === "Escape") {
    if (editing) cancelEdit();
    else if (replyTo) cancelReply();
  }
});

$("sendBtn").addEventListener("click", onSendClick);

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
  const payload = { type: "message", chat_id: currentChat.id, msg_type: "text", content: text };
  if (replyTo) payload.reply_to = replyTo.id;
  if (!sendWS(payload)) {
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

let lastTypingSent = 0;
input.addEventListener("input", () => {
  if (editing || !currentChat) return;
  if (appSettings.typing_indicator === false) return;
  if (isChannelChat(currentChat) || isSavedChat(currentChat)) return;
  const t = Date.now();
  if (t - lastTypingSent > 1500 && input.value.trim()) {
    lastTypingSent = t;
    sendWS({ type: "typing", chat_id: currentChat.id });
  }
});

function editMessage(id) {
  const m = messages.find(x => x.id === id);
  if (!m || !me || m.sender !== me.id || m.type !== "text") return;
  cancelReply();
  editing = m;
  input.value = m.content;
  input.dispatchEvent(new Event("input"));
  $("editBar").classList.remove("hidden");
  $("editBar").querySelector(".eb-text").textContent = "Xabarni tahrirlash";
  inputFocus();
  try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
}

function cancelEdit() { exitEditMode(true); }

function exitEditMode(clearInput) {
  if (!editing) return;
  editing = null;
  $("editBar").classList.add("hidden");
  if (clearInput) {
    input.value = (currentChat && drafts[currentChat.id]) || "";
    autoGrow();
    syncSendMic();
  }
}

function inputFocus() { setTimeout(() => { try { input.focus(); } catch (e) {} }, 80); }

