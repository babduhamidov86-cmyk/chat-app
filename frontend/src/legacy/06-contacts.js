/* ======================= KONTAKTLAR ======================= */
const SIDE_TAB_KEY = "tg_side_tab";

function switchSideTab(tab) {
  sidebarView = tab === "contacts" ? "contacts" : "chats";
  try { localStorage.setItem(SIDE_TAB_KEY, sidebarView); } catch (e) {}
  $("sideMenu").classList.add("hidden");
  const isContacts = sidebarView === "contacts";
  $("tabChats").classList.toggle("active", !isContacts);
  $("tabContacts").classList.toggle("active", isContacts);
  $("contactsView").classList.toggle("hidden", !isContacts);
  $("searchResults").classList.add("hidden");
  $("searchInput").value = "";
  $("searchInput").placeholder = isContacts ? "Kontakt qidirish" : "Qidirish";
  const secBar = $("sectionBar");
  if (secBar) secBar.classList.toggle("hidden", isContacts);
  if (isContacts) {
    $("chatList").classList.add("hidden");
    renderContacts("");
    loadContacts();
  } else {
    $("chatList").classList.remove("hidden");
    renderSections();
    renderChatList();
  }
}

function updateContactsCount() {
  const el = $("contactsTabCount");
  if (el) el.textContent = contacts.length ? " (" + contacts.length + ")" : "";
}

async function loadContacts() {
  if (!token) return;
  try {
    const d = await api("/api/contacts");
    contacts = d.contacts || [];
    contactsSet = new Set(contacts.map(c => c.id));
    updateContactsCount();
    updateAddContactBtn();
    if (sidebarView === "contacts") renderContacts($("searchInput").value.trim());
  } catch (e) {
    if (e.status === 401) { handleSessionExpired(); }
  }
}

function updateAddContactBtn() {
  const btn = $("addContactHeaderBtn");
  if (!btn) return;
  const inC = !!(currentChat && currentChat.peer && contactsSet.has(currentChat.peer.id));
  btn.classList.toggle("in-contacts", inC);
  btn.title = inC ? "Kontaktlaringizda bor" : "Kontaktga qo‘shish";
}

function contactItemHTML(c) {
  const un = c.unread || 0;
  return '<div class="chat-item" onclick="openChatWithUser(\'' + esc(c.id) + '\')">' +
    '<div class="avatar-wrap"><img class="avatar" src="' + esc(avatarSrc(c)) + '" alt="">' +
    (c.online ? '<span class="online-dot"></span>' : "") + "</div>" +
    '<div class="ci-body"><div class="ci-top"><div class="ci-name">' + esc(c.name || ("+" + (c.phone || ""))) + "</div></div>" +
    '<div class="ci-bottom"><div class="ci-preview">' + esc(c.phone ? "+" + c.phone : "Kontakt") + "</div>" +
    (un ? '<div class="ci-badge">' + un + "</div>" : "") + "</div></div>" +
    '<button class="contact-del" title="Kontaktdan o‘chirish" onclick="event.stopPropagation();removeContact(\'' + esc(c.id) + '\')">' + icon("x") + '</button>' +
    "</div>";
}

function renderContacts(q) {
  const box = $("contactList");
  if (!box) return;
  const ql = (q || "").toLowerCase();
  const list = contacts.filter(c => {
    if (!ql) return true;
    const name = (c.name || "").toLowerCase();
    const phone = (c.phone || "").toLowerCase();
    return name.includes(ql) || phone.includes(ql);
  });
  if (!contacts.length) {
    box.innerHTML = '<div class="side-empty">Hozircha kontaktlar yo‘q.<br>Yuqoridagi «' + icon("plus") + ' Kontakt qo‘shish» tugmasi orqali qo‘shing.</div>';
    return;
  }
  if (!list.length) {
    box.innerHTML = '<div class="side-empty">Kontakt topilmadi.</div>';
    return;
  }
  box.innerHTML = list.map(contactItemHTML).join("");
}

function openContactModal() {
  $("sideMenu").classList.add("hidden");
  $("contactPhone").value = "";
  $("contactErr").textContent = "";
  $("contactSaveBtn").disabled = false;
  $("contactSaveBtn").textContent = "Qo‘shish";
  $("contactModal").classList.remove("hidden");
  setTimeout(() => { try { $("contactPhone").focus(); } catch (e) {} }, 100);
}
function openContactModalPrefill(phone) {
  openContactModal();
  if (phone) $("contactPhone").value = phone;
}

function closeContactModal() {
  const m = $("contactModal");
  if (m) m.classList.add("hidden");
  const err = $("contactErr");
  if (err) err.textContent = "";
}

function contactBackdrop(e) {
  if (e.target && e.target.id === "contactModal") closeContactModal();
}

async function addContactByPhone() {
  const err = $("contactErr");
  err.textContent = "";
  const phone = $("contactPhone").value.trim();
  if (!phone) { err.textContent = "Telefon raqamni kiriting"; return; }
  const btn = $("contactSaveBtn");
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';
  try {
    const d = await api("/api/contacts/add", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone })
    });
    closeContactModal();
    toast("Kontakt qo‘shildi");
    await loadContacts();
    if (d.contact && sidebarView === "contacts") renderContacts($("searchInput").value.trim());
  } catch (e) {
    err.textContent = e.message;
  } finally {
    btn.disabled = false; btn.textContent = "Qo‘shish";
  }
}

async function addCurrentPeerContact() {
  if (!currentChat || !currentChat.peer) return;
  const p = currentChat.peer;
  if (contactsSet.has(p.id)) { toast("Bu foydalanuvchi allaqachon kontaktlaringizda"); return; }
  try {
    await api("/api/contacts/add", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: p.id })
    });
    toast("Kontaktga qo‘shildi");
    await loadContacts();
  } catch (e) { toast(e.message); }
}

async function removeContact(uid) {
  const c = contacts.find(x => x.id === uid);
  try {
    await api("/api/contacts/remove", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: uid })
    });
    contacts = contacts.filter(x => x.id !== uid);
    contactsSet.delete(uid);
    updateContactsCount();
    updateAddContactBtn();
    if (sidebarView === "contacts") renderContacts($("searchInput").value.trim());
    toast((c && c.name ? c.name + " " : "Kontakt ") + "o‘chirildi");
  } catch (e) { toast(e.message); }
}

$("contactPhone").addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); addContactByPhone(); }
  if (e.key === "Escape") closeContactModal();
});

