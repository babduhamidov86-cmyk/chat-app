/* ======================= SUHBATLAR RO'YXATI ======================= */
function sortChats() { chats.sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0)); }

function upsertChat(chat) {
  if (!chat || !chat.id) return;
  const ex = chats.find(c => c.id === chat.id);
  if (ex) {
    Object.assign(ex, chat, { peer_online: chat.peer_online || (ex.peer_online && chat.peer && ex.peer && chat.peer.id === ex.peer.id) });
    if (currentChat && currentChat.id === chat.id) currentChat = ex;
  } else {
    chats.push(chat);
    if (currentChat && currentChat.id === chat.id) currentChat = chat;
  }
  sortChats();
  renderChatList();
}

async function loadChats() {
  try {
    const d = await api("/api/chats");
    const prev = new Map(chats.map(c => [c.id, c]));
    chats = (d.chats || []).map(c => {
      const old = prev.get(c.id);
      if (old && !c.peer_online && old.peer_online && c.peer && old.peer && c.peer.id === old.peer.id && Date.now() - old._onlineAt < 5000) c.peer_online = true;
      return c;
    });
    chats.forEach(c => {
      if (currentChat && currentChat.id === c.id) { unread[c.id] = 0; if (c.unread) c.unread = 0; }
      else if (c.unread !== undefined) unread[c.id] = c.unread || 0;
    });
    sortChats();
    if (currentChat) currentChat = chats.find(c => c.id === currentChat.id) || currentChat;
    renderChatList();
  } catch (e) { /* token eskirgan bo'lsa keyinroq qayta urinadi */ }
}

function previewText(m, mine, chat) {
  if (!m) return "";
  if (m.type === "system") return '<span class="sys-prev">' + esc((m.content || "").replace(/\s+/g, " ").slice(0, 80)) + "</span>";
  const grp = isSpaceChat(chat || currentChat);
  let prefix = mine ? '<span class="me">Siz: </span>' : (grp ? esc(latestSenderName(m)) + ": " : "");
  if (m.type === "image") return prefix + icon("image") + " Rasm";
  if (m.type === "video") return prefix + icon("video") + " Video";
  if (m.type === "voice") return prefix + icon("mic") + " Ovozli xabar";
  if (m.type === "file") return prefix + icon("paperclip") + " Fayl";
  if (m.type === "sticker") return prefix + icon("sparkles") + " Stiker";
  return prefix + esc((m.content || "").replace(/\s+/g, " ").slice(0, 80));
}

function chatTypeTag(c) {
  if (isChannelChat(c)) return '<span class="ci-group-ico channel">KANAL</span>';
  if (isGroupChat(c)) return '<span class="ci-group-ico">GURUH</span>';
  if (isSavedChat(c)) return '<span class="ci-group-ico saved">SAQLANGAN</span>';
  return "";
}

function renderChatList() {
  const list = $("chatList");
  if (!list) return;
  renderSections();
  if (!chats.length) {
    list.innerHTML = '<div class="side-empty">Hozircha suhbatlar yo‘q.<br>Kontakt qo‘shing yoki <b>' + icon("plus") + '</b> orqali guruh/kanal yarating.</div>';
    document.title = "Telegram";
    return;
  }
  let totalUnread = 0;
  chats.forEach(c => { totalUnread += unread[c.id] || 0; });
  const visible = chats.filter(c => chatMatchesSection(c, chatSection));
  if (!visible.length) {
    const label = sectionLabel(chatSection);
    list.innerHTML = '<div class="side-empty">«' + esc(label) + '» bo‘limida suhbatlar yo‘q.<br>Boshqa bo‘limni tanlang yoki yangi suhbat oching.</div>';
    document.title = (totalUnread ? "(" + totalUnread + ") " : "") + "Telegram";
    return;
  }
  list.innerHTML = visible.map(c => {
    const title = chatTitle(c);
    const active = currentChat && currentChat.id === c.id ? " active" : "";
    const lm = c.last_message;
    const un = unread[c.id] || 0;
    const dr = drafts[c.id];
    const preview = dr
      ? '<span style="color:#ff8a8a">Qoralama: </span>' + esc(dr.replace(/\s+/g, " ").slice(0, 60))
      : previewText(lm, lm && me && lm.sender === me.id, c);
    const isPrivate = !isSpaceChat(c) && !isSavedChat(c);
    return '<div class="chat-item' + active + '" onclick="openChatById(\'' + esc(c.id) + '\')">' +
      '<div class="avatar-wrap"><img class="avatar" src="' + esc(chatAvatarSrc(c)) + '" alt="">' +
      (isPrivate && c.peer_online ? '<span class="online-dot"></span>' : "") + "</div>" +
      '<div class="ci-body">' +
        '<div class="ci-top"><div class="ci-name-line"><div class="ci-name">' + esc(title) + '</div>' +
        chatTypeTag(c) +
        '</div><div class="ci-time">' + (lm ? shortTime(lm.created_at) : "") + "</div></div>" +
        '<div class="ci-bottom"><div class="ci-preview' + (lm && lm.type === "system" ? " is-system" : "") + '">' + preview + "</div>" +
        (un ? '<div class="ci-badge">' + (un > 99 ? "99+" : un) + "</div>" : "") + "</div>" +
      "</div></div>";
  }).join("");
  document.title = (totalUnread ? "(" + totalUnread + ") " : "") + "Telegram";
}

function avatarSrc(u) {
  if (u && u.avatar) return asset(u.avatar);
  return placeholderAvatar(u ? u.name : "?");
}

