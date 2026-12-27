/* ======================= QIDIRUV ======================= */
let searchTimer = null;
$("searchInput").addEventListener("input", () => {
  clearTimeout(searchTimer);
  const q = $("searchInput").value.trim();
  if (sidebarView === "contacts") { renderContacts(q); return; }
  if (!q) {
    $("searchResults").classList.add("hidden");
    $("chatList").classList.remove("hidden");
    return;
  }
  searchTimer = setTimeout(() => doSearch(q), 250);
});

async function doSearch(q) {
  const box = $("searchResults");
  $("chatList").classList.add("hidden");
  box.classList.remove("hidden");
  box.innerHTML = '<div class="side-empty"><span class="spinner"></span></div>';
  try {
    const d = await api("/api/users?q=" + encodeURIComponent(q));
    const found = d.users || [];
    const ql = q.toLowerCase();
    // Suhbatlar (shaxsiy va guruhlar) ichidan ham qidiramiz — bular sizga allaqachon ko'rinadi
    const localChats = chats.filter(c => chatTitle(c).toLowerCase().includes(ql));
    const digits = q.replace(/\D/g, "");
    const phoneLike = digits.length >= 4 && /^[+\d][\d\s\-()]+$/.test(q);
    let html = "";
    if (localChats.length) {
      html += '<div class="list-label">Suhbatlaringiz</div>' + localChats.map(c => chatItemHTML(c)).join("");
    }
    html += '<div class="list-label">Mening kontaktlarim</div>';
    if (!found.length) {
      html += '<div class="side-empty">Kontaktlaringiz orasida topilmadi.<br><span style="font-size:12.5px">Boshqa foydalanuvchilar maxfiylik uchun ko‘rinmaydi — ularni telefon raqami orqali kontaktga qo‘shsangiz, suhbat ochiladi.</span></div>';
    } else {
      html += found.map(u => userItemHTML(u)).join("");
    }
    if (phoneLike) {
      html += '<button type="button" class="search-add-cta" data-phone="' + esc(q) + '" onclick="openContactModalPrefill(this.dataset.phone)">' + icon("plus") + ' ' + esc(q) + " raqamini kontaktga qo‘shish</button>";
    }
    html += '<div class="privacy-note">' + icon("lock") + ' Maxfiylik: qidiruvda faqat sizning kontaktlaringiz va suhbatlaringiz ko‘rinadi.</div>';
    box.innerHTML = html;
  } catch (e) {
    box.innerHTML = '<div class="side-empty">' + esc(e.message) + "</div>";
  }
}

function chatItemHTML(c) {
  const title = chatTitle(c);
  const un = unread[c.id] || 0;
  const lm = c.last_message;
  const isPrivate = !isSpaceChat(c) && !isSavedChat(c);
  return '<div class="chat-item" onclick="openChatById(\'' + esc(c.id) + '\')">' +
    '<div class="avatar-wrap"><img class="avatar" src="' + esc(chatAvatarSrc(c)) + '" alt="">' +
    (isPrivate && c.peer_online ? '<span class="online-dot"></span>' : "") + "</div>" +
    '<div class="ci-body"><div class="ci-top"><div class="ci-name-line"><div class="ci-name">' + esc(title) + "</div>" + chatTypeTag(c) + "</div>" +
    '<div class="ci-time">' + (lm ? shortTime(lm.created_at) : "") + "</div></div>" +
    '<div class="ci-bottom"><div class="ci-preview">' + previewText(lm, lm && me && lm.sender === me.id, c) + "</div>" +
    (un ? '<div class="ci-badge">' + (un > 99 ? "99+" : un) + "</div>" : "") + "</div></div></div>";
}

function userItemHTML(u) {
  return '<div class="chat-item" onclick="openChatWithUser(\'' + esc(u.id) + '\')">' +
    '<img class="avatar" src="' + esc(avatarSrc(u)) + '" alt="">' +
    '<div class="ci-body"><div class="ci-top"><div class="ci-name">' + esc(u.name) + "</div></div>" +
    '<div class="ci-bottom"><div class="ci-preview">' + esc(u.phone ? "+" + u.phone : "") + "</div></div></div></div>";
}

