/* ---------- chunked render / tarix ---------- */
function makeOlderBar(count) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "older-bar";
  b.innerHTML = icon("arrow-up") + " Yuqoridagi " + count + " ta xabarni ko‘rsatish";
  b.addEventListener("click", () => loadOlderMessages());
  return b;
}

function appendNodesForIndex(frag, i, noAnim) {
  const m = messages[i];
  if (!m) return;
  const prev = messages[i - 1];
  if (!prev || dayKey(prev.created_at) !== dayKey(m.created_at)) {
    const sep = document.createElement("div");
    sep.className = "day-sep";
    sep.innerHTML = "<span>" + esc(dayLabel(m.created_at)) + "</span>";
    frag.appendChild(sep);
  }
  if (firstUnreadId && m.id === firstUnreadId && i > 0) {
    const usep = document.createElement("div");
    usep.className = "unread-sep";
    usep.innerHTML = "<span>O‘qilmagan xabarlar</span>";
    frag.appendChild(usep);
  }
  const row = buildMsgRow(m);
  if (noAnim) row.style.animation = "none";
  if (m.type === "voice") { const v = row.querySelector(".voice"); if (v) initPlayer(v, asset(m.content)); }
  frag.appendChild(row);
}

function renderMessages() {
  msgBox.innerHTML = "";
  lastDayKey = "";
  unreadWhileAway = 0;
  const badge = $("scrollDownBadge"); if (badge) badge.textContent = "";
  if (!messages.length) {
    msgBox.innerHTML = '<div class="empty-chat">Hozircha xabar yo‘q.<br>Birinchi xabarni yozing</div>';
    updateScrollBtn();
    return;
  }
  renderedFrom = Math.max(0, messages.length - MSG_CHUNK);
  const frag = document.createDocumentFragment();
  if (renderedFrom > 0) frag.appendChild(makeOlderBar(renderedFrom));
  for (let i = renderedFrom; i < messages.length; i++) appendNodesForIndex(frag, i, true);
  msgBox.appendChild(frag);
  regroupAll();
  scrollBottom(true);
  updateScrollBtn();
}

function loadOlderMessages() {
  if (renderedFrom <= 0) return;
  const oldH = msgBox.scrollHeight, oldT = msgBox.scrollTop;
  const newFrom = Math.max(0, renderedFrom - MSG_CHUNK);
  const frag = document.createDocumentFragment();
  if (newFrom > 0) frag.appendChild(makeOlderBar(newFrom));
  for (let i = newFrom; i < renderedFrom; i++) appendNodesForIndex(frag, i, true);
  const oldBar = msgBox.querySelector(".older-bar");
  if (oldBar) oldBar.remove();
  msgBox.insertBefore(frag, msgBox.firstChild);
  renderedFrom = newFrom;
  regroupAll();
  msgBox.scrollTop = oldT + (msgBox.scrollHeight - oldH);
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

  const row = buildMsgRow(m);
  if (!animate) row.style.animation = "none";
  msgBox.appendChild(row);
  if (m.type === "voice") { const v = row.querySelector(".voice"); if (v) initPlayer(v, asset(m.content)); }
  regroupAll();
  if (infoOpen) refreshInfoIfOpen();

  const myOwn = me && m.sender === me.id;
  if (!animate || wasNear || myOwn) {
    scrollBottom(false);
    unreadWhileAway = 0;
    const b = $("scrollDownBadge"); if (b) b.textContent = "";
  } else if (!myOwn) {
    unreadWhileAway++;
    const b = $("scrollDownBadge"); if (b) b.textContent = unreadWhileAway > 99 ? "99+" : unreadWhileAway;
  }
  updateScrollBtn();
}

function updateMessageDOM(m) {
  const row = msgBox.querySelector('.msg-row[data-id="' + cssEsc(m.id) + '"]');
  if (!row) return;
  const nr = buildMsgRow(m);
  nr.style.animation = "none";
  row.replaceWith(nr);
  regroupAll();
  if (infoOpen) refreshInfoIfOpen();
}

function jumpToMessage(id) {
  const idx = messages.findIndex(x => x.id === id);
  if (idx < 0) { toast("Xabar topilmadi (eski xabar bo‘lishi mumkin)"); return; }
  let guard = 0;
  while (idx < renderedFrom && guard < 50) {
    const before = renderedFrom;
    loadOlderMessages();
    guard++;
    if (renderedFrom === before) break;
  }
  const row = msgBox.querySelector('.msg-row[data-id="' + cssEsc(id) + '"]');
  if (!row) { toast("Xabar topilmadi (eski xabar bo‘lishi mumkin)"); return; }
  row.scrollIntoView({ behavior: "smooth", block: "center" });
  row.classList.remove("flash"); void row.offsetWidth; row.classList.add("flash");
  setTimeout(() => row.classList.remove("flash"), 1300);
}

