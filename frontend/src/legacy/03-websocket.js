/* ======================= WEBSOCKET ======================= */
function wsURL() { return (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws?token=" + encodeURIComponent(token); }

function connectWS() {
  if (ws) { try { ws.close(); } catch (e) {} }
  try { ws = new WebSocket(wsURL()); } catch (e) { scheduleReconnect(); return; }
  ws.onopen = () => {
    const isReconnect = wsEverConnected || wsRetry > 0;
    wsRetry = 0;
    wsEverConnected = true;
    if (isReconnect) resyncAfterReconnect();
  };
  ws.onmessage = ev => {
    let d; try { d = JSON.parse(ev.data); } catch (e) { return; }
    handleWS(d);
  };
  ws.onclose = ev => {
    if (ev && ev.code === 4401) { handleSessionExpired(); return; }
    if (token) scheduleReconnect();
  };
  ws.onerror = () => { try { ws.close(); } catch (e) {} };
}
function scheduleReconnect() {
  if (!token || authFlowPaused) return;
  wsRetry++;
  setTimeout(() => { if (token && !authFlowPaused) connectWS(); }, Math.min(1500, 400 * wsRetry + 400));
}
function sendWS(obj) {
  if (ws && ws.readyState === 1) { ws.send(JSON.stringify(obj)); return true; }
  return false;
}

/* Ulanish uzilib qayta tiklansa — o'tkazib yuborilgan xabarlarni serverdan tortamiz */
function resyncAfterReconnect() {
  loadChats();
  loadContacts();
  if (currentChat) syncCurrentChat();
}
async function syncCurrentChat() {
  if (!currentChat) return;
  const cid = currentChat.id;
  try {
    const d = await api("/api/chats/" + encodeURIComponent(cid) + "/messages");
    if (!currentChat || currentChat.id !== cid) return;
    if (d.chat) {
      cacheUser(d.chat.peer);
      Object.assign(currentChat, d.chat);
      renderChatHeader();
    }
    firstUnreadId = null;
    const oldById = new Map(messages.map(m => [m.id, m]));
    messages = (d.messages || []).map(m => oldById.has(m.id) ? Object.assign(oldById.get(m.id), m) : m);
    renderMessages();
    pins = d.pins || [];
    renderPins();
    markRead();
  } catch (e) { /* keyingi ulanishda yana urinamiz */ }
}

function handleWS(d) {
  switch (d.type) {
    case "hello": {
      if (d.me) { me = d.me; cacheUser(me); }
      const online = new Set(d.online || []);
      chats.forEach(c => { if (c.peer) c.peer_online = online.has(c.peer.id); });
      if (currentChat && currentChat.peer) currentChat.peer_online = online.has(currentChat.peer.id);
      contacts.forEach(c => { c.online = online.has(c.id); });
      renderChatHeader(); renderChatList();
      if (sidebarView === "contacts") renderContacts($("searchInput").value.trim());
      break;
    }
    case "presence": {
      const u = { id: d.user_id, last_seen: d.last_seen || 0 };
      const cached = usersCache.get(d.user_id) || {};
      cached.last_seen = d.last_seen || cached.last_seen || 0;
      usersCache.set(d.user_id, cached);
      chats.forEach(c => {
        if (c.peer && c.peer.id === d.user_id) {
          c.peer_online = !!d.online;
          if (d.last_seen) c.peer.last_seen = d.last_seen;
        }
      });
      if (currentChat && currentChat.peer && currentChat.peer.id === d.user_id) {
        currentChat.peer_online = !!d.online;
        if (d.last_seen) currentChat.peer.last_seen = d.last_seen;
        renderChatHeader();
      }
      contacts.forEach(c => { if (c.id === d.user_id) c.online = !!d.online; });
      renderChatList();
      if (sidebarView === "contacts") renderContacts($("searchInput").value.trim());
      break;
    }
    case "profile": {
      const u = d.user;
      if (!u) break;
      cacheUser(u);
      if (me && u.id === me.id) { me = u; syncCurrentAccount(); renderAccountButton(); }
      chats.forEach(c => { if (c.peer && c.peer.id === u.id) { c.peer = Object.assign({}, c.peer, u); } });
      if (currentChat && currentChat.peer && currentChat.peer.id === u.id) {
        currentChat.peer = Object.assign({}, currentChat.peer, u);
        renderChatHeader();
      }
      contacts.forEach(c => { if (c.id === u.id) { c.name = u.name || c.name; c.avatar = u.avatar || ""; } });
      renderChatList();
      if (sidebarView === "contacts") renderContacts($("searchInput").value.trim());
      break;
    }
    case "chat_new": {
      if (d.chat && d.chat.id) upsertChat(d.chat);
      break;
    }
    case "chat_updated": {
      const ch = d.chat;
      if (!ch || !ch.id) break;
      upsertChat(ch);
      if (currentChat && currentChat.id === ch.id) renderChatHeader();
      if (groupInfo && groupInfo.chat && groupInfo.chat.id === ch.id && !$("groupInfoModal").classList.contains("hidden")) {
        reloadGroupInfo(ch.id);
      }
      break;
    }
    case "chat_deleted": {
      const cid = d.chat_id;
      if (!cid) break;
      removeChatLocally(cid);
      if (d.reason === "removed") toast("Sizni guruhdan chiqarishdi");
      break;
    }
    case "message": {
      const m = d.message;
      if (!m) break;
      const mine = me && m.sender === me.id;
      const isOpen = currentChat && currentChat.id === m.chat_id;
      const chat = chats.find(c => c.id === m.chat_id);
      // Optimistik (temp) xabarni server echo'si bilan almashtirish — dublikat yaratmaydi
      const tIdx = (isOpen && m.client_id) ? messages.findIndex(x => x.client_id === m.client_id && x.id !== m.id) : -1;
      if (tIdx >= 0) {
        const old = messages[tIdx];
        const prevRow = msgBox.querySelector('.msg-row[data-id="' + cssEsc(old.id) + '"]');
        if (old._localUrl) { try { URL.revokeObjectURL(old._localUrl); } catch (er) {} }
        messages[tIdx] = m;
        if (prevRow) {
          const nr = buildMsgRow(m);
          nr.style.animation = "none";
          prevRow.replaceWith(nr);
          regroupAll();
        } else {
          appendMessage(m, true);
        }
        if (chat && chat.last_message && chat.last_message.id === old.id) {
          chat.last_message = m;
          chat.updated_at = m.created_at;
          sortChats();
        }
        unread[m.chat_id] = 0;
        updateAllTicks();
        if (infoOpen) refreshInfoIfOpen();
        renderChatList();
        break;
      }
      if (chat) {
        chat.last_message = m;
        chat.updated_at = m.created_at;
        sortChats();
      } else {
        loadChats();
      }
      if (isOpen) {
        unread[m.chat_id] = 0;
        if (!messages.some(x => x.id === m.id)) {
          messages.push(m);
          appendMessage(m, true);
        }
        if (!mine) {
          markRead();
          if (document.hidden) notifyIncoming();
        }
      } else {
        if (!mine) {
          unread[m.chat_id] = (unread[m.chat_id] || 0) + 1;
          notifyIncoming();
        }
      }
      renderChatList();
      break;
    }
    case "message_edited": {
      const m = d.message;
      if (!m) break;
      const idx = messages.findIndex(x => x.id === m.id);
      if (idx >= 0) { messages[idx] = m; updateMessageDOM(m); }
      const chat = chats.find(c => c.id === m.chat_id);
      if (chat && chat.last_message && chat.last_message.id === m.id) {
        chat.last_message = Object.assign({}, chat.last_message, m);
        renderChatList();
      }
      renderPins();
      if (chatSearchQ) runChatSearch(chatSearchQ, true);
      break;
    }
    case "message_deleted": {
      const mid = d.message_id;
      if (!mid) break;
      if (currentChat && d.chat_id === currentChat.id) removeMessageLocal(mid);
      if (d.for_all) {
        pins = pins.filter(p => p.id !== mid);
        if (currentChat && d.chat_id === currentChat.id) renderPins();
      }
      const chat = chats.find(c => c.id === d.chat_id);
      if (chat && chat.last_message && chat.last_message.id === mid) loadChats();
      renderChatList();
      break;
    }
    case "reactions": {
      const mid = d.message_id;
      const m = messages.find(x => x.id === mid);
      if (m) { m.reactions = d.reactions || []; renderReactions(mid); }
      break;
    }
    case "pins": {
      if (currentChat && d.chat_id === currentChat.id) {
        pins = d.pins || []; pinIndex = 0; renderPins();
      }
      break;
    }
    case "read": {
      if (currentChat && d.chat_id === currentChat.id && d.user_id !== (me && me.id)) {
        const idx = messages.findIndex(x => x.id === d.up_to_id);
        const limit = idx >= 0 ? idx : messages.length - 1;
        const tnow = Math.floor(Date.now() / 1000);
        for (let i = 0; i <= limit; i++) {
          const m = messages[i];
          if (me && m.sender === me.id) {
            if (!m.delivered_at) m.delivered_at = tnow;
            if (!m.read_at) m.read_at = tnow;
          }
        }
        updateAllTicks();
      }
      break;
    }
    case "typing": {
      if (currentChat && d.chat_id === currentChat.id) {
        setHeaderTyping(true);
        clearTimeout(typingTimer);
        typingTimer = setTimeout(() => setHeaderTyping(false), 2600);
      }
      break;
    }
    case "toast":
      if (d.message) toast(d.message);
      break;
    case "settings":
      if (d.settings) applySettings(d.settings);
      break;
    case "call_error":
      toast(d.message || "Qo‘ng‘iroq bo‘lmadi");
      stopCallUI();
      break;
    case "call":
      onIncomingCall(d);
      break;
    case "call_pending":
      if (currentCall && (!d.call_id || d.call_id === currentCall.id)) {
        currentCall.offline = true;
        const sub = $("outSub");
        if (sub) sub.textContent = d.message || "Do‘stingiz oflayn — gudok davom etmoqda...";
      }
      break;
    case "call_delivered":
      if (currentCall && (!d.call_id || d.call_id === currentCall.id)) {
        currentCall.delivered = true;
        const sub = $("outSub");
        if (sub) sub.textContent = "Qo‘ng‘iroq yetkazildi — javob kutilmoqda...";
      }
      break;
    case "call_timeout":
      toast(d.message || "Javob berilmadi");
      if (currentCall && (!d.call_id || d.call_id === currentCall.id)) stopCallUI();
      break;
    case "missed_calls":
      showMissedCalls(d.calls || []);
      break;
    case "call_accepted":
      onCallAccepted(d);
      break;
    case "call_rejected":
      toast(d.busy ? "Foydalanuvchi boshqa qo‘ng‘iroqda" : "Qo‘ng‘iroq rad etildi");
      stopCallUI();
      break;
    case "call_end":
      if (currentCall) { toast(d.reason === "cancel" ? "Qo‘ng‘iroq bekor qilindi" : "Qo‘ng‘iroq uzildi"); stopCallUI(); }
      else if (incoming) {
        stopIncomingRing();
        incoming = null;
        $("incomingCall").classList.add("hidden");
        toast(d.reason === "cancel" ? "Qo‘ng‘iroq bekor qilindi" : "Qo‘ng‘iroq uzildi");
      }
      break;
    case "rtc_offer": onRemoteOffer(d); break;
    case "rtc_answer": onRemoteAnswer(d); break;
    case "rtc_ice": onRemoteIce(d); break;
    case "peer_state": showPeerState(d); break;
  }
}

