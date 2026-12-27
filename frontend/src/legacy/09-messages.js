/* ======================= XABARLAR ======================= */
const msgBox = $("messages");
const activePlayers = [];

function senderName(uid) {
  if (!uid) return "Foydalanuvchi";
  if (me && uid === me.id) return me.name || "Siz";
  if (currentChat && currentChat.peer && currentChat.peer.id === uid) return currentChat.peer.name || "Foydalanuvchi";
  const u = usersCache.get(uid);
  if (u && u.name) return u.name;
  return "Foydalanuvchi";
}

function snippetFor(type, content) {
  if (type === "image") return "Rasm";
  if (type === "video") return "Video";
  if (type === "voice") return "Ovozli xabar";
  if (type === "file") return "Fayl";
  if (type === "sticker") return "Stiker";
  if (type === "system") return String(content || "");
  return String(content || "").replace(/\s+/g, " ").slice(0, 90);
}

function tickHTML(m) {
  if (!me || m.sender !== me.id) return "";
  if (m.read_at) return '<span class="tick read">' + icon("check-check") + '</span>';
  if (m.delivered_at) return '<span class="tick">' + icon("check-check") + '</span>';
  return '<span class="tick one">' + icon("check") + '</span>';
}

function reactionChipsHTML(m) {
  const rs = m.reactions || [];
  if (!rs.length) return "";
  return '<div class="reactions">' + rs.map(r => {
    const mine = me && (r.user_ids || []).includes(me.id);
    return '<button class="reaction' + (mine ? " mine" : "") + '" onclick="event.stopPropagation();toggleReaction(\'' + esc(m.id) + '\',\'' + r.emoji + '\')">' +
      r.emoji + '<span class="rc">' + r.count + "</span></button>";
  }).join("") + "</div>";
}

function renderMessages() {
  msgBox.innerHTML = "";
  lastDayKey = "";
  unreadWhileAway = 0;
  $("scrollDownBadge").textContent = "";
  if (!messages.length) {
    msgBox.innerHTML = '<div class="empty-chat">Hozircha xabar yo‘q.<br>Birinchi xabarni yozing</div>';
    updateScrollBtn();
    return;
  }
  messages.forEach(m => appendMessage(m, false));
  scrollBottom(true);
  updateScrollBtn();
}

function appendMessage(m, animate) {
  if (!m) return;
  if (msgBox.querySelector('.msg-row[data-id="' + cssEsc(m.id) + '"]')) return;
  const empty = msgBox.querySelector(".empty-chat");
  if (empty) empty.remove();

  const wasNear = nearBottom();
  const k = dayKey(m.created_at);
  if (k !== lastDayKey) {
    lastDayKey = k;
    const sep = document.createElement("div");
    sep.className = "day-sep";
    sep.innerHTML = "<span>" + esc(dayLabel(m.created_at)) + "</span>";
    msgBox.appendChild(sep);
  }

  if (firstUnreadId && m.id === firstUnreadId && messages[0] && messages[0].id !== firstUnreadId) {
    const usep = document.createElement("div");
    usep.className = "unread-sep";
    usep.innerHTML = "<span>O‘qilmagan xabarlar</span>";
    msgBox.appendChild(usep);
  }

  const row = document.createElement("div");
  row.className = "msg-row" + (me && m.sender === me.id ? " mine" : "") + (m.type === "system" ? " system" : "");
  row.dataset.id = m.id;
  row.innerHTML = bubbleHTML(m);
  if (!animate) row.style.animation = "none";
  msgBox.appendChild(row);

  if (m.type === "voice") { const v = row.querySelector(".voice"); if (v) initPlayer(v, m.content); }

  const myOwn = me && m.sender === me.id;
  if (!animate || wasNear || myOwn) {
    scrollBottom(false);
    unreadWhileAway = 0;
    $("scrollDownBadge").textContent = "";
  } else if (!myOwn) {
    unreadWhileAway++;
    $("scrollDownBadge").textContent = unreadWhileAway > 99 ? "99+" : unreadWhileAway;
  }
  updateScrollBtn();
}

function updateMessageDOM(m) {
  const row = msgBox.querySelector('.msg-row[data-id="' + cssEsc(m.id) + '"]');
  if (!row) return;
  row.innerHTML = bubbleHTML(m);
}

function bubbleHTML(m) {
  if (m.type === "system") {
    return '<div class="bubble"><div class="txt">' + esc(m.content || "") + "</div></div>";
  }
  const mine = me && m.sender === me.id;
  const tick = tickHTML(m);
  const edited = m.edited_at ? '<span class="edited">tahrirlangan</span>' : "";
  const editBtn = (mine && m.type === "text") ? '<button class="edit-btn" onclick="editMessage(\'' + esc(m.id) + '\')" title="Tahrirlash">' + icon("pencil") + '</button>' : "";
  let top = "";
  if (!mine && currentChat && isSpaceChat(currentChat)) {
    top += '<div class="bubble-sender">' + esc(m.sender_name || senderName(m.sender)) + "</div>";
  }
  if (m.forwarded_from || m.forwarded_name) {
    top += '<div class="fwd-label">Uzatilgan <span>· ' + esc(m.forwarded_name || senderName(m.forwarded_from)) + "</span></div>";
  }
  if (m.reply) {
    const r = m.reply;
    const rText = r.deleted ? "Xabar o‘chirilgan" : snippetFor(r.type, r.content);
    top += '<div class="reply-quote" onclick="event.stopPropagation();jumpToMessage(\'' + esc(r.id) + '\')">' +
      '<span class="rq-line"></span><div class="rq-body">' +
      '<div class="rq-name">' + esc(r.sender_name || senderName(r.sender)) + "</div>" +
      '<div class="rq-text' + (r.type !== "text" || r.deleted ? " media" : "") + '">' + esc(rText) + "</div>" +
      "</div></div>";
  }
  const meta = '<div class="meta">' + edited + '<span class="time">' + fmtTime(m.created_at) + "</span>" + tick + editBtn + "</div>";
  const media = (m.type === "image" || m.type === "video" || m.type === "voice") ? " media" : (m.type === "sticker" ? " sticker" : "");
  let inner = "";
  if (m.type === "image") {
    inner = '<img class="msg-img" src="' + esc(asset(m.content)) + '" alt="rasm" loading="lazy" onclick="openLightbox(this.src)">';
  } else if (m.type === "video") {
    inner = '<video src="' + esc(asset(m.content)) + '" controls preload="metadata" playsinline></video>';
  } else if (m.type === "voice") {
    inner = '<div class="voice" data-url="' + esc(asset(m.content)) + '">' +
      '<button class="v-play">' + icon("play") + '</button>' +
      '<div class="v-body"><div class="v-bars"></div><div class="v-time">00:00</div></div></div>';
  } else if (m.type === "file") {
    inner = '<a class="txt" href="' + esc(asset(m.content)) + '" target="_blank" rel="noopener" download style="color:#8ec7ff">' + icon("paperclip") + ' Fayl</a>';
  } else if (m.type === "sticker") {
    inner = '<div class="sticker-wrap">' + stickerHTML(m.content) + "</div>";
  } else {
    let text = esc(m.content).replace(/\n/g, "<br>");
    text = text.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
    inner = '<div class="txt">' + text + "</div>";
  }
  return '<div class="bubble' + media + '">' + top + inner + meta + reactionChipsHTML(m) + "</div>";
}

function toggleReaction(mid, emoji) {
  closeMsgMenu();
  if (!REACTIONS.includes(emoji)) return;
  if (!sendWS({ type: "reaction", message_id: mid, emoji })) toast("Ulanish yo‘q");
}

function renderReactions(mid) {
  const m = messages.find(x => x.id === mid);
  const row = msgBox.querySelector('.msg-row[data-id="' + cssEsc(mid) + '"]');
  if (!m || !row) return;
  const b = row.querySelector(".bubble");
  if (!b) return;
  const html = reactionChipsHTML(m);
  const box = b.querySelector(".reactions");
  if (!html) { if (box) box.remove(); return; }
  if (box) box.outerHTML = html; else b.insertAdjacentHTML("beforeend", html);
}

function updateAllTicks() {
  messages.forEach(m => {
    if (!me || m.sender !== me.id) return;
    const row = msgBox.querySelector('.msg-row[data-id="' + cssEsc(m.id) + '"]');
    if (!row) return;
    let t = row.querySelector(".tick");
    const meta = row.querySelector(".meta");
    if (!t && meta) {
      meta.insertAdjacentHTML("beforeend", tickHTML(m));
      t = row.querySelector(".tick");
      return;
    }
    if (!t) return;
    const tmp = document.createElement("span");
    tmp.innerHTML = tickHTML(m);
    const nt = tmp.firstChild;
    if (nt) { t.className = nt.className; t.innerHTML = nt.innerHTML; }
  });
}

function removeMessageLocal(mid) {
  messages = messages.filter(x => x.id !== mid);
  const row = msgBox.querySelector('.msg-row[data-id="' + cssEsc(mid) + '"]');
  if (row) row.remove();
  if (chatSearchHits.length) chatSearchHits = chatSearchHits.filter(id => id !== mid);
  if (!messages.length) {
    msgBox.innerHTML = '<div class="empty-chat">Hozircha xabar yo‘q.<br>Birinchi xabarni yozing</div>';
  } else if (window.CSS && CSS.escape) {
    /* bo'sh holat emas */
  }
  if (replyTo && replyTo.id === mid) cancelReply();
}

function jumpToMessage(id) {
  const row = msgBox.querySelector('.msg-row[data-id="' + cssEsc(id) + '"]');
  if (!row) { toast("Xabar topilmadi (eski xabar bo‘lishi mumkin)"); return; }
  row.scrollIntoView({ behavior: "smooth", block: "center" });
  row.classList.remove("flash"); void row.offsetWidth; row.classList.add("flash");
  setTimeout(() => row.classList.remove("flash"), 1300);
}

/* ---------- scroll holati ---------- */
function nearBottom() { return msgBox.scrollHeight - msgBox.scrollTop - msgBox.clientHeight < 160; }
function updateScrollBtn() {
  const far = msgBox.scrollHeight - msgBox.scrollTop - msgBox.clientHeight > 260 && messages.length > 0;
  $("scrollDownBtn").classList.toggle("hidden", !far);
  if (!far) { unreadWhileAway = 0; $("scrollDownBadge").textContent = ""; }
}
function jumpToBottom() {
  unreadWhileAway = 0;
  $("scrollDownBadge").textContent = "";
  scrollBottom(true);
  updateScrollBtn();
}
msgBox.addEventListener("scroll", updateScrollBtn, { passive: true });
msgBox.addEventListener("scroll", () => {
  const pane = $("chatPane");
  if (pane) pane.classList.toggle("is-scrolled", msgBox.scrollTop > 14);
}, { passive: true });

function scrollBottom(instant) {
  if (instant) msgBox.style.scrollBehavior = "auto";
  msgBox.scrollTop = msgBox.scrollHeight;
  if (instant) msgBox.style.scrollBehavior = "smooth";
}

/* ---------- o'qilganlik (read receipt) ---------- */
function markRead() {
  if (!currentChat || document.hidden) return;
  let last = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (me && messages[i].sender !== me.id) { last = messages[i]; break; }
  }
  if (!last) return;
  const key = currentChat.id + ":" + last.id;
  if (lastReadSent === key) return;
  lastReadSent = key;
  if (sendWS({ type: "read", message_id: last.id })) {
    const tnow = Math.floor(Date.now() / 1000);
    const idx = messages.indexOf(last);
    for (let i = 0; i <= idx; i++) {
      const m = messages[i];
      if (me && m.sender !== me.id) {
        if (!m.read_at) m.read_at = tnow;
        if (!m.delivered_at) m.delivered_at = tnow;
      }
    }
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  markRead();
  if (token && (!ws || ws.readyState > 1)) { wsRetry = 0; connectWS(); }
  else if (token && hiddenAt && Date.now() - hiddenAt > 15000) resyncAfterReconnect();
  hiddenAt = 0;
});
window.addEventListener("focus", markRead);
window.addEventListener("online", () => {
  if (!token) return;
  if (!ws || ws.readyState > 1) { wsRetry = 0; connectWS(); }
  else resyncAfterReconnect();
});

/* ---------- xabar menyusi (uzoq bosish / o'ng tugma) ---------- */
let lpTimer = null, lpMoved = false, lpX = 0, lpY = 0;

msgBox.addEventListener("contextmenu", e => {
  const row = e.target.closest(".msg-row");
  if (!row || row.classList.contains("system")) return;
  e.preventDefault();
  if (!$("msgMenu").classList.contains("hidden")) return;
  const m = messages.find(x => x.id === row.dataset.id);
  if (m) openMsgMenu(m);
});

msgBox.addEventListener("touchstart", e => {
  if (e.touches.length !== 1) return;
  const row = e.target.closest(".msg-row");
  if (!row || row.classList.contains("system")) return;
  if (e.target.closest("a,.reply-quote,video,.reaction,.voice")) return;
  const t = e.touches[0];
  lpX = t.clientX; lpY = t.clientY; lpMoved = false;
  clearTimeout(lpTimer);
  lpTimer = setTimeout(() => {
    lpTimer = null;
    if (lpMoved) return;
    const m = messages.find(x => x.id === row.dataset.id);
    if (m) {
      suppressClick = true;
      try { navigator.vibrate && navigator.vibrate(15); } catch (er) {}
      openMsgMenu(m);
    }
  }, 520);
}, { passive: true });

msgBox.addEventListener("touchmove", e => {
  if (!lpTimer) return;
  const t = e.touches[0];
  if (Math.abs(t.clientX - lpX) > 10 || Math.abs(t.clientY - lpY) > 10) {
    lpMoved = true; clearTimeout(lpTimer); lpTimer = null;
  }
}, { passive: true });

msgBox.addEventListener("touchend", () => {
  clearTimeout(lpTimer); lpTimer = null;
  if (suppressClick) setTimeout(() => { suppressClick = false; }, 120);
}, { passive: true });

msgBox.addEventListener("touchcancel", () => {
  clearTimeout(lpTimer); lpTimer = null; suppressClick = false;
}, { passive: true });

msgBox.addEventListener("click", e => {
  if (suppressClick) return;
  if (e.target.closest("a,button,.reply-quote,video,.voice,.msg-media")) return;
  const row = e.target.closest(".msg-row");
  if (!row || row.classList.contains("system")) return;
  const now = Date.now();
  if (lastTapId === row.dataset.id && now - lastTapAt < 320) {
    lastTapId = ""; lastTapAt = 0;
    toggleReaction(row.dataset.id, "❤️");
  } else {
    lastTapId = row.dataset.id; lastTapAt = now;
  }
});

function openMsgMenu(m) {
  if (!m || m.type === "system") { closeMsgMenu(); return; }
  ctxMsg = m;
  const mine = me && m.sender === me.id;
  const myReact = (m.reactions || []).find(r => me && (r.user_ids || []).includes(me.id));
  $("mmReacts").innerHTML = REACTIONS.map(em =>
    '<button class="' + (myReact && myReact.emoji === em ? "on" : "") + '" onclick="toggleReaction(\'' + esc(m.id) + '\',\'' + em + '\')">' + em + "</button>"
  ).join("");
  const isPinned = pins.some(p => p.id === m.id);
  const items = [];
  items.push({ label: "Javob berish", icon: ICON.reply, fn: "msgAction('reply')" });
  if (m.type === "text") items.push({ label: "Nusxa olish", icon: ICON.copy, fn: "msgAction('copy')" });
  items.push({ label: "Uzatish", icon: ICON.forward, fn: "msgAction('forward')" });
  items.push({ label: "Saqlanganlarga", icon: ICON.saved, fn: "msgAction('save')" });
  if (!isChannelChat(currentChat) || canPostCurrent()) items.push({ label: isPinned ? "Qadashdan olib tashlash" : "Qadash", icon: ICON.pin, fn: "msgAction('pin')" });
  if (mine && m.type === "text") items.push({ label: "Tahrirlash", icon: ICON.edit, fn: "msgAction('edit')" });
  items.push({ label: "O‘chirish", icon: ICON.trash, fn: "msgAction('delete')", danger: true });
  $("mmList").innerHTML = items.map(it =>
    '<button class="' + (it.danger ? "danger" : "") + '" onclick="' + it.fn + '">' + it.icon + "<span>" + it.label + "</span></button>"
  ).join("");
  $("msgMenu").classList.remove("hidden");
}

function closeMsgMenu() {
  $("msgMenu").classList.add("hidden");
  ctxMsg = null;
}
function msgMenuBackdrop(e) { if (e.target.id === "msgMenu") closeMsgMenu(); }

function msgAction(a) {
  const m = ctxMsg;
  closeMsgMenu();
  if (!m) return;
  if (a === "reply") startReply(m);
  else if (a === "copy") copyMessage(m);
  else if (a === "forward") openForward(m);
  else if (a === "save") saveMessageToSaved(m);
  else if (a === "pin") togglePin(m);
  else if (a === "edit") editMessage(m.id);
  else if (a === "delete") openDeleteModal(m);
}

async function saveMessageToSaved(m) {
  if (!m) return;
  try {
    const d = await api("/api/saved/open", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
    });
    if (!d.chat) return;
    upsertChat(d.chat);
    if (!sendWS({ type: "forward_message", message_id: m.id, to_chat_id: d.chat.id })) { toast("Ulanish yo‘q"); return; }
    toast("Saqlangan xabarlarga yuborildi");
  } catch (e) { toast(e.message); }
}

/* ---------- javob berish ---------- */
function startReply(m) {
  if (editing) exitEditMode(true);
  replyTo = m;
  $("replyTitle").textContent = "Javob: " + (m.sender_name || senderName(m.sender));
  const rt = $("replyText");
  rt.textContent = snippetFor(m.type, m.content);
  rt.classList.toggle("media", m.type !== "text");
  $("replyBar").classList.remove("hidden");
  inputFocus();
}
function cancelReply() {
  replyTo = null;
  const bar = $("replyBar");
  if (bar) bar.classList.add("hidden");
}

/* ---------- nusxa olish ---------- */
function copyMessage(m) {
  const text = m.content || "";
  const done = () => toast("Xabar nusxa olindi");
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  } else fallbackCopy(text, done);
}
function fallbackCopy(text, done) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    document.execCommand("copy"); ta.remove(); done();
  } catch (e) { toast("Nusxa olib bo‘lmadi"); }
}

/* ---------- qadash (pin) ---------- */
function togglePin(m) {
  const pinned = pins.some(p => p.id === m.id);
  if (!sendWS({ type: "pin_message", message_id: m.id, pinned: !pinned })) { toast("Ulanish yo‘q"); return; }
  toast(pinned ? "Qadashdan olib tashlandi" : "Xabar qadaldi");
}

function renderPins() {
  const bar = $("pinsBar");
  pins = (pins || []).filter(p => p && p.id);
  if (!currentChat || !pins.length) { bar.classList.add("hidden"); pinIndex = 0; return; }
  if (pinIndex >= pins.length) pinIndex = 0;
  const p = pins[pinIndex];
  const m = messages.find(x => x.id === p.id);
  $("pinText").textContent = m ? snippetFor(m.type, m.content) : "Qadalgan xabar";
  $("pinCount").textContent = pins.length > 1 ? (pinIndex + 1) + "/" + pins.length : "";
  bar.classList.remove("hidden");
}
function pinBarClick(e) {
  if (!pins.length || e.target.closest(".pin-x")) return;
  jumpToMessage(pins[pinIndex].id);
  if (pins.length > 1) {
    pinIndex = (pinIndex + 1) % pins.length;
    setTimeout(renderPins, 500);
  }
}
function unpinCurrent(e) {
  e.stopPropagation();
  if (!pins.length) return;
  if (!sendWS({ type: "pin_message", message_id: pins[pinIndex].id, pinned: false })) toast("Ulanish yo‘q");
}

/* ---------- uzatish (forward) ---------- */
function openForward(m) {
  forwardMsg = m;
  const list = $("forwardList");
  if (!chats.length) {
    list.innerHTML = '<div class="side-empty">Hozircha suhbat yo‘q.<br>Avval kontakt qo‘shing yoki guruh yarating.</div>';
  } else {
    const targets = chats.filter(c => {
      if (isChannelChat(c)) return !!(me && c.group && c.group.owner_id === me.id);
      return true;
    });
    if (!targets.length) {
      list.innerHTML = '<div class="side-empty">Uzatish uchun mos suhbat yo‘q.</div>';
    } else {
      list.innerHTML = targets.map(c => {
        const title = chatTitle(c);
        let sub = "Shaxsiy suhbat";
        if (isChannelChat(c)) sub = "Kanal · faqat egasi post yubora oladi";
        else if (isGroupChat(c)) sub = "Guruh · " + ((c.group && c.group.members_count) || 0) + " a’zo";
        else if (isSavedChat(c)) sub = "Saqlangan xabarlar";
        return '<div class="chat-item" onclick="doForward(\'' + esc(c.id) + '\')">' +
          '<img class="avatar" src="' + esc(chatAvatarSrc(c)) + '" alt="">' +
          '<div class="ci-body"><div class="ci-name">' + esc(title) + '</div>' +
          '<div class="ci-preview">' + esc(sub) + "</div></div></div>";
      }).join("");
    }
  }
  $("forwardModal").classList.remove("hidden");
}
function doForward(chatId) {
  if (!forwardMsg) return;
  if (!sendWS({ type: "forward_message", message_id: forwardMsg.id, to_chat_id: chatId })) { toast("Ulanish yo‘q"); return; }
  closeForward();
  toast("Xabar uzatildi");
}
function closeForward() { forwardMsg = null; $("forwardModal").classList.add("hidden"); }
function forwardBackdrop(e) { if (e.target.id === "forwardModal") closeForward(); }

/* ---------- o'chirish ---------- */
function openDeleteModal(m) {
  ctxMsg = m;
  const canAll = me && m.sender === me.id;
  let html = "";
  if (canAll) html += '<button class="mc-danger" onclick="doDelete(\'all\')">Hamma uchun o‘chirish</button>';
  html += '<button class="mc-plain" onclick="doDelete(\'me\')">Men uchun o‘chirish</button>';
  html += '<button class="mc-cancel" onclick="closeDeleteModal()">Bekor qilish</button>';
  $("deleteChoices").innerHTML = html;
  $("deleteModal").classList.remove("hidden");
}
function doDelete(mode) {
  const m = ctxMsg;
  closeDeleteModal();
  if (!m) return;
  if (!sendWS({ type: "delete_message", message_id: m.id, mode: mode })) toast("Ulanish yo‘q");
}
function closeDeleteModal() { ctxMsg = null; $("deleteModal").classList.add("hidden"); }
function deleteBackdrop(e) { if (e.target.id === "deleteModal") closeDeleteModal(); }

/* ---------- suhbat ichida qidiruv ---------- */
function toggleChatSearch() {
  if (!currentChat) return;
  const bar = $("chatSearchBar");
  if (bar.classList.contains("hidden")) {
    bar.classList.remove("hidden");
    $("chatSearchInput").focus();
  } else closeChatSearch();
}
function closeChatSearch() {
  const bar = $("chatSearchBar");
  if (!bar) return;
  bar.classList.add("hidden");
  $("chatSearchInput").value = "";
  chatSearchQ = ""; chatSearchHits = []; chatSearchPos = -1;
  $("chatSearchCount").textContent = "";
  msgBox.querySelectorAll(".msg-row.hit,.msg-row.hit-current").forEach(r => r.classList.remove("hit", "hit-current"));
}
let csTimer = null;
$("chatSearchInput").addEventListener("input", () => {
  clearTimeout(csTimer);
  csTimer = setTimeout(() => runChatSearch($("chatSearchInput").value.trim(), false), 150);
});
$("chatSearchInput").addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); chatSearchStep(e.shiftKey ? -1 : 1); }
  if (e.key === "Escape") closeChatSearch();
});
function runChatSearch(q, keepPos) {
  chatSearchQ = q;
  msgBox.querySelectorAll(".msg-row.hit,.msg-row.hit-current").forEach(r => r.classList.remove("hit", "hit-current"));
  if (!q) { chatSearchHits = []; chatSearchPos = -1; $("chatSearchCount").textContent = ""; return; }
  const ql = q.toLowerCase();
  chatSearchHits = messages.filter(m => m.type === "text" && (m.content || "").toLowerCase().includes(ql)).map(m => m.id);
  if (!chatSearchHits.length) { chatSearchPos = -1; $("chatSearchCount").textContent = "0/0"; return; }
  chatSearchPos = keepPos && chatSearchPos >= 0 && chatSearchPos < chatSearchHits.length ? chatSearchPos : chatSearchHits.length - 1;
  chatSearchHits.forEach(id => {
    const r = msgBox.querySelector('.msg-row[data-id="' + cssEsc(id) + '"]');
    if (r) r.classList.add("hit");
  });
  markCurrentHit();
}
function markCurrentHit() {
  msgBox.querySelectorAll(".msg-row.hit-current").forEach(r => r.classList.remove("hit-current"));
  $("chatSearchCount").textContent = chatSearchHits.length ? (chatSearchPos + 1) + "/" + chatSearchHits.length : "0/0";
  if (chatSearchPos < 0) return;
  const row = msgBox.querySelector('.msg-row[data-id="' + cssEsc(chatSearchHits[chatSearchPos]) + '"]');
  if (row) { row.classList.add("hit-current"); row.scrollIntoView({ behavior: "smooth", block: "center" }); }
}
function chatSearchStep(dir) {
  if (!chatSearchHits.length) { runChatSearch($("chatSearchInput").value.trim(), false); return; }
  chatSearchPos = (chatSearchPos + dir + chatSearchHits.length) % chatSearchHits.length;
  markCurrentHit();
}

/* ---------- bildirishnoma ovozi ---------- */
const SOUND_PATTERNS = {
  aurora: { type: "sine", notes: [[880, 0], [1175, 0.11]] },
  chime:  { type: "triangle", notes: [[1318, 0], [1568, 0.13], [2093, 0.27]] },
  pop:    { type: "sine", notes: [[520, 0], [820, 0.055]] },
  cosmic: { type: "sine", notes: [[523, 0], [784, 0.11], [1046, 0.22]] }
};
function ensureAudioCtx() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) audioCtx = new AC();
  if (audioCtx.state === "suspended") { try { audioCtx.resume(); } catch (e) {} }
  return audioCtx;
}
function playSignal(kind, volume, force) {
  if (!force && !soundOn) return;
  try {
    const ctx = ensureAudioCtx();
    if (!ctx) return;
    const vol = Math.max(0, Math.min(1, Number(volume)));
    if (vol <= 0) return;
    const pat = SOUND_PATTERNS[kind] || SOUND_PATTERNS.aurora;
    const t0 = ctx.currentTime + 0.01;
    pat.notes.forEach(([f, off]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = pat.type; o.frequency.value = f;
      const peak = 0.04 + vol * 0.16;
      g.gain.setValueAtTime(0.0001, t0 + off);
      g.gain.exponentialRampToValueAtTime(peak, t0 + off + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.16);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + off); o.stop(t0 + off + 0.18);
    });
  } catch (e) {}
}
function beep() {
  if (!soundOn) return;
  playSignal(appSettings.sound_kind, appSettings.sound_volume, false);
}
function previewSound() {
  playSignal(appSettings.sound_kind, appSettings.sound_volume, true);
}
function notifyIncoming() {
  beep();
  try { navigator.vibrate && navigator.vibrate(25); } catch (e) {}
}
function updateSoundLabel() {
  const el = $("soundToggleLabel");
  if (el) el.textContent = "Bildirishnoma ovozi: " + (soundOn ? "yoniq" : "o‘chiq");
}
function toggleSound() {
  const next = !soundOn;
  saveSetting("sound_enabled", next);
  soundOn = next;
  try { localStorage.setItem("tg_sound", soundOn ? "1" : "0"); } catch (e) {}
  updateSoundLabel();
  if (soundOn) beep();
  toast(soundOn ? "Bildirishnoma ovozi yoniq" : "Bildirishnoma ovozi o‘chiq");
}

/* ---------- emoji tanlagich ---------- */
$("emojiGrid").innerHTML = EMOJIS.map(e => '<button type="button" data-e="' + e + '">' + e + "</button>").join("");
$("emojiGrid").addEventListener("click", e => {
  const b = e.target.closest("button[data-e]");
  if (!b) return;
  insertAtCursor(input, b.dataset.e);
});
$("stickerGrid").innerHTML = Object.keys(STICKERS).map(id =>
  '<button type="button" class="sticker-cell" data-sid="' + id + '" title="' + esc(STICKERS[id].name) + '">' +
  STICKERS[id].svg + "<span>" + esc(STICKERS[id].name) + "</span></button>"
).join("");
$("stickerGrid").addEventListener("click", e => {
  const b = e.target.closest("button[data-sid]");
  if (!b) return;
  sendSticker(b.dataset.sid);
});
/* Bosishda ripple effekti */
document.addEventListener("pointerdown", e => {
  const el = e.target.closest(".btn,.icon-btn,.side-plus-btn,.g-act,.g-add-btn,.add-contact-btn,.side-tabs button,.circle-btn,.btn-save,.btn-cancel,.rec-act");
  if (!el) return;
  try {
    const r = el.getBoundingClientRect();
    const dia = Math.max(r.width, r.height) * 0.65;
    const ink = document.createElement("span");
    ink.className = "ripple-ink";
    ink.style.width = ink.style.height = dia + "px";
    ink.style.left = (e.clientX - r.left - dia / 2) + "px";
    ink.style.top = (e.clientY - r.top - dia / 2) + "px";
    el.appendChild(ink);
    setTimeout(() => ink.remove(), 620);
  } catch (er) {}
}, { passive: true });
function insertAtCursor(el, text) {
  const s = el.selectionStart == null ? el.value.length : el.selectionStart;
  const en = el.selectionEnd == null ? el.value.length : el.selectionEnd;
  el.value = el.value.slice(0, s) + text + el.value.slice(en);
  const p = s + text.length;
  el.focus();
  try { el.setSelectionRange(p, p); } catch (e) {}
  el.dispatchEvent(new Event("input"));
}
$("emojiBtn").addEventListener("click", e => {
  e.stopPropagation();
  const p = $("emojiPanel");
  p.classList.toggle("hidden");
  $("emojiBtn").classList.toggle("open", !p.classList.contains("hidden"));
});
document.addEventListener("click", e => {
  const p = $("emojiPanel");
  if (!p.classList.contains("hidden") && !e.target.closest("#emojiPanel") && !e.target.closest("#emojiBtn")) {
    p.classList.add("hidden");
    $("emojiBtn").classList.remove("open");
  }
});

/* Auth kartada sichqoncha yorug‘ligi (faqat ish stoli) */
document.addEventListener("pointermove", e => {
  if (e.pointerType === "touch") return;
  const scr = $("authScreen");
  if (!scr || scr.classList.contains("hidden")) return;
  const card = scr.querySelector(".auth-card");
  if (!card) return;
  const r = card.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
  card.style.setProperty("--mx", (e.clientX - r.left) + "px");
  card.style.setProperty("--my", (e.clientY - r.top) + "px");
}, { passive: true });

