/* ======================= GURUHLAR ======================= */
function groupBackdrop(e, id) {
  if (!e || !e.target || e.target.id !== id) return;
  if (id === "groupCreateModal") closeGroupCreate();
  else if (id === "groupInfoModal") closeGroupInfo();
}
function openSpaceCreate(kind) {
  kind = kind === "channel" ? "channel" : "group";
  groupCreateKind = kind;
  $("sideMenu").classList.add("hidden");
  $("groupCreateTitle").textContent = kind === "channel" ? "Yangi kanal" : "Yangi guruh";
  $("groupNameInput").value = "";
  $("groupNameInput").placeholder = kind === "channel" ? "Kanal nomi" : "Guruh nomi";
  $("groupDescInput").value = "";
  $("groupDescInput").placeholder = kind === "channel" ? "Kanal tavsifi (ixtiyoriy)" : "Tavsif (ixtiyoriy)";
  $("groupCreateErr").textContent = "";
  $("groupCreateBtn").disabled = false;
  $("groupCreateBtn").textContent = kind === "channel" ? "Kanal yaratish" : "Yaratish";
  const orb = $("groupCreateOrb");
  if (orb) orb.innerHTML = kind === "channel"
    ? icon("megaphone")
    : icon("users");
  groupPick = new Set();
  renderGroupCreatePicker();
  $("groupCreateModal").classList.remove("hidden");
  setTimeout(() => { try { $("groupNameInput").focus(); } catch (e) {} }, 100);
  loadContacts().then(renderGroupCreatePicker);
}
function openGroupCreate() { openSpaceCreate("group"); }
function openChannelCreate() { openSpaceCreate("channel"); }
function closeGroupCreate() {
  const m = $("groupCreateModal");
  if (m) m.classList.add("hidden");
  const err = $("groupCreateErr");
  if (err) err.textContent = "";
  groupPick = new Set();
}
function renderGroupCreatePicker() {
  const box = $("groupMemberPicker");
  if (!box) return;
  const countEl = $("groupPickCount");
  if (!contacts.length) {
    box.innerHTML = '<div class="g-empty">Kontaktlaringiz yo‘q — ' + (groupCreateKind === "channel" ? "kanal" : "guruh") + 'ni yaratib, taklif havolasi orqali istalgan odamni qo‘shishingiz mumkin.</div>';
    if (countEl) countEl.textContent = "";
    return;
  }
  box.innerHTML = contacts.map(c => {
    const on = groupPick.has(c.id);
    return '<button type="button" class="pick-chip' + (on ? " selected" : "") + '" onclick="toggleGroupPick(\'' + esc(c.id) + '\')">' +
      '<img src="' + esc(avatarSrc(c)) + '" alt="">' + esc(c.name || ("+" + (c.phone || ""))) +
      '<span class="pc-check">' + (on ? icon("check") : "") + "</span></button>";
  }).join("");
  if (countEl) countEl.textContent = groupPick.size ? "(" + groupPick.size + " tanlandi)" : "";
}
function toggleGroupPick(uid) {
  if (!uid) return;
  if (groupPick.has(uid)) groupPick.delete(uid); else groupPick.add(uid);
  renderGroupCreatePicker();
}
async function createGroup() {
  const kind = groupCreateKind === "channel" ? "channel" : "group";
  const err = $("groupCreateErr");
  err.textContent = "";
  const name = $("groupNameInput").value.trim();
  if (!name) { err.textContent = (kind === "channel" ? "Kanal" : "Guruh") + " nomini kiriting"; return; }
  const btn = $("groupCreateBtn");
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';
  try {
    const d = await api(kind === "channel" ? "/api/channels" : "/api/groups", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name, description: $("groupDescInput").value.trim(), member_ids: Array.from(groupPick) })
    });
    closeGroupCreate();
    if (d.chat) { upsertChat(d.chat); openChat(d.chat); }
    toast(kind === "channel" ? "Kanal yaratildi" : "Guruh yaratildi");
  } catch (e) {
    err.textContent = e.message;
  } finally {
    btn.disabled = false; btn.textContent = kind === "channel" ? "Kanal yaratish" : "Yaratish";
  }
}

async function openGroupInfo() {
  if (!currentChat || !isSpaceChat(currentChat)) return;
  const cid = currentChat.id;
  const isCh = isChannelChat(currentChat);
  const mh = document.querySelector("#groupInfoModal h2");
  if (mh) mh.textContent = isCh ? "Kanal ma’lumotlari" : "Guruh ma’lumotlari";
  groupInfo = { chat: currentChat, members: [], invite_token: "" };
  $("groupInfoErr").textContent = "";
  $("groupInviteBox").classList.add("hidden");
  $("groupAddPhone").value = "";
  $("groupMembersList").innerHTML = '<div class="side-empty"><span class="spinner"></span></div>';
  $("groupContactPicks").innerHTML = "";
  renderGroupInfo();
  $("groupInfoModal").classList.remove("hidden");
  await reloadGroupInfo(cid);
}
function closeGroupInfo() {
  const m = $("groupInfoModal");
  if (m) m.classList.add("hidden");
  groupInfo = null;
}
async function reloadGroupInfo(cid) {
  try {
    const d = await api("/api/groups/" + encodeURIComponent(cid));
    if (!groupInfo || !groupInfo.chat || groupInfo.chat.id !== cid) return;
    groupInfo = { chat: d.chat, members: d.members || [], invite_token: d.invite_token || "" };
    const ch = chats.find(c => c.id === cid);
    if (ch && d.chat) Object.assign(ch, d.chat);
    if (currentChat && currentChat.id === cid && d.chat) {
      Object.assign(currentChat, d.chat);
      renderChatHeader();
    }
    renderChatList();
    renderGroupInfo();
  } catch (e) {
    if (groupInfo) $("groupInfoErr").textContent = e.message;
  }
}
function renderGroupInfo() {
  if (!groupInfo || !groupInfo.chat) return;
  const isCh = groupInfo.chat.kind === "channel";
  const g = groupInfo.chat.group || {};
  const title = g.title || groupInfo.chat.title || (isCh ? "Kanal" : "Guruh");
  $("groupInfoTitle").textContent = title;
  $("groupInfoAvatar").innerHTML = '<img src="' + esc(g.avatar ? asset(g.avatar) : placeholderAvatar(title)) + '" alt="">';
  const members = groupInfo.members || [];
  $("groupInfoMeta").textContent = members.length + (isCh ? " obunachi" : " a’zo") + (g.description ? " · " + g.description : "");
  $("groupMembersCount").textContent = members.length ? "(" + members.length + ")" : "";
  const ownerId = g.owner_id || "";
  const isOwner = ownerId === (me && me.id);
  const canManage = !isCh || isOwner;
  $("groupLeaveBtn").textContent = isCh ? "Kanalni tark etish" : (isOwner ? "Guruhdan chiqish" : "Chiqish");
  const addRow = $("gAddRow");
  if (addRow) addRow.classList.toggle("hidden", !canManage);
  const inviteHint = $("groupInviteHint");
  if (inviteHint) inviteHint.textContent = isCh
    ? "Havolani istalgan odamga yuboring — u kanalga obuna bo‘ladi"
    : "Havolani istalgan odamga yuboring — u guruhga qo‘shiladi";
  const addBtn = $("groupAddMemberBtn");
  if (addBtn) addBtn.classList.toggle("hidden", !canManage);
  const list = $("groupMembersList");
  if (!members.length) {
    list.innerHTML = '<div class="g-empty">A’zolar ro‘yxati bo‘sh</div>';
  } else {
    list.innerHTML = members.map(m => {
      const isOwner = m.id === ownerId;
      const isMe = me && m.id === me.id;
      const viewerIsOwner = !!(me && ownerId === me.id);
      const sub = isOwner ? (isCh ? "Kanal egasi" : "Guruh egasi") : (m.online ? "onlayn" : (m.last_seen ? "oxirgi marta " + fmtSeen(m.last_seen) : "oflayn"));
      const kick = (viewerIsOwner && !isOwner && !isMe) ? '<button class="gm-kick" title="Chiqarish" onclick="removeGroupMember(\'' + esc(m.id) + '\')">' + icon("x") + '</button>' : "";
      return '<div class="g-member">' +
        '<img src="' + esc(avatarSrc(m)) + '" alt="">' +
        '<div class="gm-body"><div class="gm-name">' + esc(m.name || "Foydalanuvchi") + (isMe ? " (siz)" : "") + "</div>" +
        '<div class="gm-sub">' + esc(sub) + "</div></div>" +
        (isOwner ? '<span class="gm-owner">Egasi</span>' : "") + kick + "</div>";
    }).join("");
  }
  const canManage2 = groupInfo.chat.kind !== "channel" || (groupInfo.chat.group && groupInfo.chat.group.owner_id === (me && me.id));
  if (canManage2) renderGroupContactPicks();
  else {
    const box = $("groupContactPicks");
    if (box) box.innerHTML = '<div class="g-empty">Kanal obunachilarini faqat kanal egasi boshqaradi.</div>';
  }
}
function renderGroupContactPicks() {
  const box = $("groupContactPicks");
  if (!box || !groupInfo) return;
  if (groupInfo.chat.kind === "channel" && (!groupInfo.chat.group || groupInfo.chat.group.owner_id !== (me && me.id))) {
    box.innerHTML = '<div class="g-empty">Kanal obunachilarini faqat kanal egasi boshqaradi.</div>';
    return;
  }
  const have = new Set((groupInfo.members || []).map(m => m.id));
  const cand = contacts.filter(c => !have.has(c.id));
  if (!cand.length) {
    box.innerHTML = '<div class="g-empty">Barcha kontaktlaringiz allaqachon guruhda. Boshqa odamni telefon raqami yoki taklif havolasi orqali qo‘shing.</div>';
    return;
  }
  box.innerHTML = cand.map(c =>
    '<button type="button" class="pick-chip" onclick="addGroupMemberById(\'' + esc(c.id) + '\')" title="Guruhga qo‘shish">' +
    '<span class="pc-check">' + icon("plus") + '</span>' + esc(c.name || ("+" + (c.phone || ""))) + "</button>"
  ).join("");
}
function focusAddMember() {
  $("groupInfoErr").textContent = "";
  try {
    $("groupAddPhone").scrollIntoView({ behavior: "smooth", block: "center" });
    $("groupAddPhone").focus();
  } catch (e) {}
  toast("Telefon raqamini kiriting yoki kontaktni tanlang");
}
async function addGroupMemberById(uid) {
  if (!groupInfo) return;
  const cid = groupInfo.chat.id;
  $("groupInfoErr").textContent = "";
  try {
    await api("/api/groups/" + encodeURIComponent(cid) + "/members", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: uid })
    });
    toast("A’zo qo‘shildi");
    await reloadGroupInfo(cid);
  } catch (e) { $("groupInfoErr").textContent = e.message; }
}
async function addMemberByPhone() {
  if (!groupInfo) return;
  const cid = groupInfo.chat.id;
  const phone = $("groupAddPhone").value.trim();
  $("groupInfoErr").textContent = "";
  if (!phone) { $("groupInfoErr").textContent = "Telefon raqamni kiriting"; return; }
  try {
    await api("/api/groups/" + encodeURIComponent(cid) + "/members", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: phone })
    });
    $("groupAddPhone").value = "";
    toast("A’zo qo‘shildi");
    await reloadGroupInfo(cid);
  } catch (e) { $("groupInfoErr").textContent = e.message; }
}
async function showGroupInvite() {
  if (!groupInfo) return;
  const cid = groupInfo.chat.id;
  $("groupInfoErr").textContent = "";
  if (!groupInfo.invite_token) await reloadGroupInfo(cid);
  if (!groupInfo || !groupInfo.invite_token) { $("groupInfoErr").textContent = "Taklif havolasi yaratilmadi"; return; }
  const link = location.origin + "/?join=" + encodeURIComponent(groupInfo.invite_token);
  $("groupInviteLink").value = link;
  $("groupInviteBox").classList.remove("hidden");
  setTimeout(() => { try { $("groupInviteLink").select(); } catch (e) {} }, 60);
}
function copyGroupInvite() {
  const txt = ($("groupInviteLink") && $("groupInviteLink").value) || "";
  if (!txt) return;
  const done = () => toast("Taklif havolasi nusxa olindi");
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done).catch(() => fallbackCopy(txt, done));
  else fallbackCopy(txt, done);
}
async function removeGroupMember(uid) {
  if (!groupInfo || !uid) return;
  if (!await uiConfirm("A’zoni guruhdan chiqarasizmi?", { title: "A’zoni chiqarish", confirmLabel: "Chiqarish", danger: true })) return;
  const cid = groupInfo.chat.id;
  $("groupInfoErr").textContent = "";
  try {
    await api("/api/groups/" + encodeURIComponent(cid) + "/remove-member", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: uid })
    });
    toast("A’zo chiqarildi");
    await reloadGroupInfo(cid);
  } catch (e) { $("groupInfoErr").textContent = e.message; }
}
async function leaveGroup() {
  if (!currentChat || !isSpaceChat(currentChat)) return;
  const isCh = isChannelChat(currentChat);
  if (!await uiConfirm(isCh ? "Kanalni tark etishni tasdiqlaysizmi?" : "Guruhdan chiqishni tasdiqlaysizmi?", { title: isCh ? "Kanalni tark etish" : "Guruhdan chiqish", confirmLabel: isCh ? "Tark etish" : "Chiqish", danger: true })) return;
  const cid = currentChat.id;
  try {
    await api("/api/groups/" + encodeURIComponent(cid) + "/leave", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
    });
    closeGroupInfo();
    removeChatLocally(cid);
    toast(isCh ? "Kanaldan chiqdingiz" : "Guruhdan chiqdingiz");
  } catch (e) { $("groupInfoErr").textContent = e.message; }
}
function removeChatLocally(cid) {
  if (!cid) return;
  chats = chats.filter(c => c.id !== cid);
  delete unread[cid];
  if (drafts[cid]) { delete drafts[cid]; saveDrafts(); }
  if (currentChat && currentChat.id === cid) {
    closeChatMobile();
    $("chatPane").classList.add("hidden");
    $("emptyPane").classList.remove("hidden");
  }
  if (groupInfo && groupInfo.chat && groupInfo.chat.id === cid) closeGroupInfo();
  renderChatList();
}

/* Taklif havolasi orqali guruhga qo'shilish (?join=token) */
let pendingJoinToken = "";
function captureJoinToken() {
  try {
    const u = new URL(location.href);
    const t = (u.searchParams.get("join") || "").trim();
    if (t) {
      sessionStorage.setItem("tg_join", t.slice(0, 80));
      u.searchParams.delete("join");
      history.replaceState(null, "", u.pathname + (u.search || "") + u.hash);
    }
    pendingJoinToken = (sessionStorage.getItem("tg_join") || "").slice(0, 80);
  } catch (e) { pendingJoinToken = ""; }
}
async function processPendingJoin() {
  if (!pendingJoinToken || !token || !me) return;
  const tok = pendingJoinToken;
  pendingJoinToken = "";
  try { sessionStorage.removeItem("tg_join"); } catch (e) {}
  try {
    const d = await api("/api/groups/join", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: tok })
    });
    if (d.chat) { upsertChat(d.chat); openChat(d.chat); }
    await loadChats();
    const isCh = d.chat && d.chat.kind === "channel";
    toast(d.joined ? (isCh ? "Kanalga obuna bo‘ldingiz" : "Guruhga qo‘shildingiz") : (isCh ? "Siz allaqachon bu kanaldasiz" : "Siz allaqachon bu guruhdasiz"));
  } catch (e) { toast(e.message); }
}

function clearSearch() {
  $("searchInput").value = "";
  $("searchResults").classList.add("hidden");
  if (sidebarView === "chats") $("chatList").classList.remove("hidden");
}

async function openChatWithUser(uid) {
  try {
    const d = await api("/api/chats/open", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: uid })
    });
    cacheUser(d.chat.peer);
    clearSearch();
    upsertChat(d.chat);
    openChat(d.chat);
  } catch (e) { toast(e.message); }
}

