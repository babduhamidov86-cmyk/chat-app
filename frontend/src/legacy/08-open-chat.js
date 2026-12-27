/* ======================= CHAT OCHISH ======================= */
function openChatById(id) {
  const c = chats.find(x => x.id === id);
  if (c) openChat(c);
}

async function openChat(chat) {
  currentChat = chat;
  try { localStorage.setItem(LAST_CHAT_KEY, chat.id); } catch (e) {}
  unread[chat.id] = 0;
  exitEditMode(true);
  cancelReply();
  closeChatSearch();
  closeMsgMenu();
  $("emojiPanel").classList.add("hidden");
  $("emojiBtn").classList.remove("open");
  pins = []; pinIndex = 0; firstUnreadId = null; lastReadSent = ""; unreadWhileAway = 0;
  $("scrollDownBadge").textContent = "";
  renderPins();
  document.body.classList.add("chat-open");
  $("emptyPane").classList.add("hidden");
  $("chatPane").classList.remove("hidden");
  renderChatHeader();
  renderChatList();
  input.value = drafts[chat.id] || "";
  autoGrow(); syncSendMic();
  $("messages").innerHTML = '<div class="empty-chat"><span class="spinner"></span></div>';
  messages = [];
  try {
    const d = await api("/api/chats/" + encodeURIComponent(chat.id) + "/messages");
    if (!currentChat || currentChat.id !== chat.id) return;
    if (d.chat) {
      cacheUser(d.chat.peer);
      Object.assign(currentChat, d.chat);
      renderChatHeader();
    }
    messages = d.messages || [];
    pins = d.pins || [];
    firstUnreadId = null;
    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      if (me && m.sender !== me.id && !m.read_at) {
        if (i > 0) firstUnreadId = m.id;
        break;
      }
    }
    renderMessages();
    firstUnreadId = null;
    renderPins();
    inputFocus();
    markRead();
  } catch (e) {
    $("messages").innerHTML = '<div class="empty-chat">' + esc(e.message) + "</div>";
  }
}

function closeChatMobile() {
  document.body.classList.remove("chat-open");
  exitEditMode(true);
  cancelReply();
  closeChatSearch();
  closeMsgMenu();
  $("emojiPanel").classList.add("hidden");
  $("emojiBtn").classList.remove("open");
  currentChat = null;
  try { localStorage.removeItem(LAST_CHAT_KEY); } catch (e) {}
  updateAddContactBtn();
  pins = []; pinIndex = 0;
  renderPins();
  renderChatList();
}

function canPostCurrent() {
  if (!currentChat) return false;
  if (isChannelChat(currentChat)) return !!(currentChat.group && me && currentChat.group.owner_id === me.id);
  return true;
}

function syncComposerMode() {
  const readonly = !!(currentChat && isChannelChat(currentChat) && !canPostCurrent());
  const comp = $("composer");
  if (comp) comp.classList.toggle("readonly", readonly);
  const ro = $("channelReadonly");
  if (ro) ro.classList.toggle("hidden", !readonly);
  if (readonly) {
    const ep = $("emojiPanel"); if (ep) ep.classList.add("hidden");
    const eb = $("emojiBtn"); if (eb) eb.classList.remove("open");
  }
}

function renderChatHeader() {
  const c = currentChat;
  if (!c) return;
  const grp = isGroupChat(c), ch = isChannelChat(c), space = isSpaceChat(c), saved = isSavedChat(c);
  $("addContactHeaderBtn").classList.toggle("hidden", space || saved);
  $("groupInfoBtn").classList.toggle("hidden", !space);
  document.querySelectorAll("#chatHeader .private-only").forEach(b => b.classList.toggle("hidden", space || saved));
  const st = $("chatStatus");
  if (saved) {
    $("chatName").textContent = "Saqlangan xabarlar";
    const simg = $("chatAvatar");
    if (simg) { simg.onerror = null; simg.src = savedAvatarSrc(); }
    $("chatOnlineDot").classList.add("hidden");
    st.textContent = "Faqat sizga ko‘rinadi · shaxsiy xotira";
    st.className = "chat-peer-status";
  } else if (ch) {
    const g = groupOf(c);
    $("chatName").textContent = g.title || "Kanal";
    setAvatar($("chatAvatar"), { name: g.title || "Kanal", avatar: g.avatar || "" });
    $("chatOnlineDot").classList.add("hidden");
    const n = g.members_count || 0;
    const mineCh = !!(me && g.owner_id === me.id);
    st.textContent = (mineCh ? "Kanal egasi" : "Kanal") + (n ? " · " + n + " a’zo" : "") + (g.description ? " · " + g.description.slice(0, 32) : "");
    st.className = "chat-peer-status";
  } else if (grp) {
    const g = groupOf(c);
    $("chatName").textContent = g.title || "Guruh";
    setAvatar($("chatAvatar"), { name: g.title || "Guruh", avatar: g.avatar || "" });
    $("chatOnlineDot").classList.add("hidden");
    const n = g.members_count || 0;
    st.textContent = (n ? n + " a’zo" : "Guruh") + (g.description ? " · " + g.description.slice(0, 38) : "");
    st.className = "chat-peer-status";
  } else {
    const p = c.peer || { name: "Foydalanuvchi" };
    $("chatName").textContent = p.name;
    setAvatar($("chatAvatar"), p);
    $("chatOnlineDot").classList.toggle("hidden", !c.peer_online);
    if (c.peer_online) { st.textContent = "onlayn"; st.className = "chat-peer-status online"; }
    else {
      st.textContent = p.last_seen ? "oxirgi marta " + fmtSeen(p.last_seen) : "oxirgi marta yaqinda";
      st.className = "chat-peer-status";
    }
  }
  syncComposerMode();
  updateAddContactBtn();
}

function fmtSeen(ts) {
  if (!ts) return "yaqinda";
  const now = new Date(), d = new Date(ts * 1000);
  if (dayKey(ts) === dayKey(now.getTime() / 1000)) return fmtTime(ts);
  return d.toLocaleDateString("uz-UZ", { day: "numeric", month: "short" }) + " " + fmtTime(ts);
}

function setHeaderTyping(on) {
  const st = $("chatStatus");
  if (!currentChat) return;
  if (on) {
    st.innerHTML = 'yozmoqda<span class="typing-dots"><i></i><i></i><i></i></span>';
    st.className = "chat-peer-status typing";
  }
  else renderChatHeader();
}

function openPeerProfile() {
  if (!currentChat) return;
  if (isSpaceChat(currentChat)) { openGroupInfo(); return; }
  if (!currentChat.peer) return;
  const c = contacts.find(x => x.id === currentChat.peer.id);
  const p = currentChat.peer;
  const phone = c && c.phone ? "\n+" + c.phone : "";
  toast((p.name || "Foydalanuvchi") + phone, 3200);
}

