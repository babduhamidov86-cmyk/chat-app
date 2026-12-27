/* ============================================================
   COMMAND PALETTE (Ctrl/⌘ + K)
   ============================================================ */
let cmdItems = [], cmdSel = 0;

function paletteActions() {
  const list = [
    { id: "a:new-group", icon: "users", title: "Yangi guruh yaratish", sub: "Bir nechta kontakt bilan suhbat", fn: () => openGroupCreate() },
    { id: "a:new-channel", icon: "megaphone", title: "Yangi kanal yaratish", sub: "Postlarni faqat egasi yuboradi", fn: () => openChannelCreate() },
    { id: "a:saved", icon: "bookmark", title: "Saqlangan xabarlar", sub: "Shaxsiy xotira va eslatmalar", fn: () => openSavedMessages() },
    { id: "a:settings", icon: "settings", title: "Sozlamalar", sub: "Maxfiylik, chat, ovoz, jildlar, qurilmalar", fn: () => openSettings() },
    { id: "a:accounts", icon: "user", title: "Akkauntlar", sub: "3 tagacha akkauntni almashtirish", fn: () => openAccounts() },
    { id: "a:theme", icon: "moon", title: "Tungi / kunduzgi rejim", sub: "Mavzuni almashtirish", fn: () => toggleNightMode() },
    { id: "a:new-contact", icon: "plus", title: "Kontakt qo‘shish", sub: "Telefon raqami orqali", fn: () => openContactModal() },
    { id: "a:profile", icon: "pencil", title: "Profilni tahrirlash", sub: "Ism va avatar", fn: () => openProfile({ setup: false }) }
  ];
  if (currentChat) {
    list.push({ id: "a:info", icon: "info", title: "Chat ma’lumot paneli", sub: infoOpen ? "Panelni yopish" : "Media, fayl va qidiruv", fn: () => toggleInfoPanel() });
    list.push({ id: "a:chat-search", icon: "search", title: "Suhbat ichidan qidirish", sub: "Joriy chatdagi xabarlar", fn: () => { toggleChatSearch(); if (infoOpen) setInfoTab("search"); } });
  }
  return list;
}

function buildCmdItems(q) {
  const ql = (q || "").trim().toLowerCase();
  const out = [];
  const match = (s) => !ql || String(s || "").toLowerCase().includes(ql);
  const actions = paletteActions().filter(a => match(a.title + " " + a.sub));
  actions.forEach(a => out.push(Object.assign({ kind: "action" }, a)));

  const chatMatches = chats.filter(c => match(chatTitle(c)) || match(c.kind || "") || (c.peer && match(c.peer.phone))).slice(0, ql ? 12 : 6);
  chatMatches.forEach(c => out.push({
    kind: "chat", id: "c:" + c.id, icon: "", avatar: chatAvatarSrc(c),
    title: chatTitle(c),
    sub: isSpaceChat(c) ? ((isChannelChat(c) ? "Kanal" : "Guruh") + " · " + ((groupOf(c).members_count || 0) + " a’zo")) : (isSavedChat(c) ? "Saqlangan xabarlar" : (c.peer_online ? "onlayn" : ((c.peer && c.peer.phone) ? "Shaxsiy · +" + c.peer.phone : "Shaxsiy suhbat"))),
    fn: () => openChatById(c.id)
  }));

  if (ql) {
    contacts.filter(c => match(c.name) || match(c.phone) || match("+" + (c.phone || ""))).slice(0, 8).forEach(c => out.push({
      kind: "contact", id: "u:" + c.id, icon: "", avatar: avatarSrc(c),
      title: c.name || ("+" + (c.phone || "")), sub: "Kontakt" + (c.phone ? " · +" + c.phone : ""),
      fn: () => openChatWithUser(c.id)
    }));
    const digits = ql.replace(/\D/g, "");
    if (digits.length >= 4 && /^[+\d][\d\s\-()]+$/.test(ql)) {
      out.push({ kind: "msg", id: "a:add-phone", icon: "plus", title: "Kontakt qo‘shish: " + q.trim(), sub: "Telefon raqami orqali qo‘shish", fn: () => openContactModalPrefill(q.trim()) });
    }
    if (currentChat) {
      const cid = currentChat.id;
      const chatObj = currentChat;
      messages.filter(m => m.type !== "system" && m.type !== "sticker" && String(m.content || "").toLowerCase().includes(ql)).slice(-6).reverse().forEach(m => out.push({
        kind: "msg", id: "m:" + m.id, icon: "message-circle",
        title: snippetFor(m.type, m.content),
        sub: (chatTitle(chatObj) + " · " + ((me && m.sender === me.id) ? "Siz" : (m.sender_name || senderName(m.sender)))),
        fn: async () => {
          const target = m;
          if (currentChat && currentChat.id === cid) { closeCmdPalette(); jumpToMessage(target.id); }
          else {
            const ch = chats.find(c => c.id === cid);
            if (ch) { await openChat(ch); setTimeout(() => jumpToMessage(target.id), 90); }
          }
        }
      }));
    }
  }
  return out.slice(0, 24);
}

function renderCmdResults() {
  const box = $("cmdResults");
  const inp = $("cmdInput");
  if (!box || !inp) return;
  const q = inp.value;
  cmdItems = buildCmdItems(q);
  if (cmdSel < 0 || cmdSel >= cmdItems.length) cmdSel = 0;
  if (!cmdItems.length) {
    box.innerHTML = '<div class="cmd-empty">Hech narsa topilmadi.<br><b>' + esc(q) + '</b> bo‘yicha suhbat, kontakt yoki buyruq yo‘q.</div>';
    return;
  }
  let html = "";
  let lastKind = "";
  cmdItems.forEach((it, i) => {
    if (it.kind !== lastKind) {
      lastKind = it.kind;
      const g = it.kind === "action" ? (q ? "Buyruqlar" : "Tezkor buyruqlar") : (it.kind === "chat" ? "Suhbatlar" : (it.kind === "contact" ? "Kontaktlar" : "Xabarlar"));
      html += '<div class="cmd-group">' + g + "</div>";
    }
    const ico = it.avatar
      ? '<span class="ci-ico"><img src="' + esc(it.avatar) + '" alt=""></span>'
      : '<span class="ci-ico">' + icon(it.icon || "message-circle") + "</span>";
    html += '<button type="button" class="cmd-item' + (i === cmdSel ? " sel" : "") + '" data-idx="' + i + '" onclick="cmdExec(' + i + ')">' +
      ico + '<span class="ci-copy"><span class="ci-t" style="display:block">' + esc(it.title) + '</span><span class="ci-s" style="display:block">' + esc(it.sub || "") + "</span></span>" +
      (it.kind === "action" ? '<span class="ci-k">' + icon("corner-down-left") + "</span>" : "") + "</button>";
  });
  box.innerHTML = html;
  const sel = box.querySelector(".cmd-item.sel");
  if (sel && sel.scrollIntoView) { try { sel.scrollIntoView({ block: "nearest" }); } catch (e) {} }
}

function openCmdPalette() {
  const p = $("cmdPalette");
  if (!p) return;
  const sm = $("sideMenu"); if (sm) sm.classList.add("hidden");
  p.classList.remove("hidden");
  const inp = $("cmdInput");
  inp.value = "";
  cmdSel = 0;
  renderCmdResults();
  setTimeout(() => { try { inp.focus(); } catch (e) {} }, 30);
}
function closeCmdPalette() {
  const p = $("cmdPalette");
  if (p) p.classList.add("hidden");
}
function cmdBackdrop(e) { if (e.target && e.target.id === "cmdPalette") closeCmdPalette(); }
function cmdExec(i) {
  const it = cmdItems[i];
  if (!it) return;
  closeCmdPalette();
  try { const r = it.fn(); if (r && r.catch) r.catch(() => toast("Amalni bajarib bo‘lmadi")); } catch (e) { toast("Amalni bajarib bo‘lmadi"); }
}
function cmdMove(dir) {
  if (!cmdItems.length) return;
  cmdSel = (cmdSel + dir + cmdItems.length) % cmdItems.length;
  document.querySelectorAll("#cmdResults .cmd-item").forEach((el, i) => el.classList.toggle("sel", i === cmdSel));
  const sel = document.querySelector("#cmdResults .cmd-item.sel");
  if (sel && sel.scrollIntoView) { try { sel.scrollIntoView({ block: "nearest" }); } catch (e) {} }
}
function cmdKeydown(e) {
  if (e.key === "ArrowDown") { e.preventDefault(); cmdMove(1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); cmdMove(-1); }
  else if (e.key === "Enter") { e.preventDefault(); cmdExec(cmdSel); }
  else if (e.key === "Escape") { e.preventDefault(); closeCmdPalette(); }
}
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "k" || e.key === "K")) {
    e.preventDefault();
    const p = $("cmdPalette");
    if (p && !p.classList.contains("hidden")) closeCmdPalette();
    else openCmdPalette();
  }
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape") closeCmdPalette();
});
if ($("cmdResults")) $("cmdResults").addEventListener("mousemove", e => {
  const b = e.target.closest(".cmd-item");
  if (!b) return;
  const i = Number(b.dataset.idx);
  if (Number.isFinite(i) && i !== cmdSel) { cmdSel = i; document.querySelectorAll("#cmdResults .cmd-item").forEach((el, k) => el.classList.toggle("sel", k === i)); }
});

