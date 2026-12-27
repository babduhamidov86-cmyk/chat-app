/* ============================================================
   O‘NG INFO PANEL — Info / Media / Qidiruv
   ============================================================ */
let infoOpen = false, infoTab = "info", infoMediaFilter = "all", infoSearchQ = "", infoSearchTimer = null;

function chatInfoStatus(c) {
  if (!c) return "";
  if (isSavedChat(c)) return "Faqat sizga ko‘rinadi · shaxsiy xotira";
  if (isChannelChat(c)) {
    const g = groupOf(c), mineCh = !!(me && g.owner_id === me.id), n = g.members_count || 0;
    return (mineCh ? "Kanal egasi" : "Kanal") + (n ? " · " + n + " a’zo" : "");
  }
  if (isGroupChat(c)) { const g = groupOf(c); return (g.members_count || 0) + " a’zo · Guruh"; }
  const p = c.peer || {};
  if (c.peer_online) return "onlayn";
  return p.last_seen ? "oxirgi marta " + fmtSeen(p.last_seen) : "oxirgi marta yaqinda";
}

function infoAvatarFor(c) {
  if (!c) return placeholderAvatar("?");
  return chatAvatarSrc(c);
}

function renderInfoHero(c) {
  const title = chatTitle(c);
  const status = chatInfoStatus(c);
  const online = !!(c && c.peer_online && !isSpaceChat(c) && !isSavedChat(c));
  const peerContact = c && c.peer ? contactsSet.has(c.peer.id) : false;
  const group = groupOf(c);
  const grp = isSpaceChat(c);
  const saved = isSavedChat(c);
  const kindChip = isChannelChat(c) ? "Kanal" : isGroupChat(c) ? "Guruh" : saved ? "Saqlangan" : "Shaxsiy";
  const desc = grp ? (group.description || "") : (saved ? "Xabarlar, havolalar va eslatmalar shu yerda saqlanadi." : "");
  const contact = c && c.peer ? contacts.find(x => x.id === c.peer.id) : null;
  const bio = c && c.peer && c.peer.bio ? String(c.peer.bio) : "";
  const counts = { image: 0, video: 0, file: 0, voice: 0, link: 0 };
  messages.forEach(m => {
    if (m.type === "image") counts.image++;
    else if (m.type === "video") counts.video++;
    else if (m.type === "file") counts.file++;
    else if (m.type === "voice") counts.voice++;
    else if (m.type === "text" && /https?:\/\/[^\s]+/i.test(m.content || "")) counts.link++;
  });
  let actions = "";
  if (grp) {
    actions = '<button class="info-action" onclick="infoAction(\'group\')"><span class="ia-emoji">' + icon("users") + '</span>Guruh ma’lumoti</button>' +
      '<button class="info-action" onclick="infoAction(\'search\')"><span class="ia-emoji">' + icon("search") + '</span>Qidiruv</button>' +
      '<button class="info-action" onclick="infoAction(\'media\')"><span class="ia-emoji">' + icon("image") + '</span>Media</button>';
  } else if (saved) {
    actions = '<button class="info-action" onclick="infoAction(\'search\')"><span class="ia-emoji">' + icon("search") + '</span>Qidiruv</button>' +
      '<button class="info-action" onclick="infoAction(\'media\')"><span class="ia-emoji">' + icon("image") + '</span>Media</button>' +
      '<button class="info-action" onclick="infoAction(\'saved\')"><span class="ia-emoji">' + icon("bookmark") + '</span>Saqlangan</button>';
  } else {
    actions = '<button class="info-action" onclick="infoAction(\'profile\')"><span class="ia-emoji">' + icon("user") + '</span>Profil</button>' +
      '<button class="info-action" onclick="infoAction(\'call\')"><span class="ia-emoji">' + icon("phone") + '</span>Qo‘ng‘iroq</button>' +
      '<button class="info-action" onclick="infoAction(\'video\')"><span class="ia-emoji">' + icon("video") + '</span>Video</button>';
  }
  let html = '<div class="info-hero">' +
    '<img class="avatar" src="' + esc(infoAvatarFor(c)) + '" alt="">' +
    '<div class="info-hero-name">' + esc(title) + '</div>' +
    '<div class="info-hero-sub' + (online ? " online" : "") + '">' + esc(status) + '</div>' +
    '<div class="info-chips"><span class="info-chip accent">' + esc(kindChip) + '</span>' +
      (online ? '<span class="info-chip">' + icon("circle") + ' onlayn</span>' : "") +
      (peerContact ? '<span class="info-chip">' + icon("check") + ' Kontakt</span>' : "") +
      (grp && group.is_public ? '<span class="info-chip">Ommaviy</span>' : "") +
    "</div></div>" +
    '<div class="info-actions">' + actions + "</div>";
  if (desc) html += '<div class="info-section-title">Tavsif</div><div class="info-bio">' + esc(desc) + "</div>";
  if (bio) html += '<div class="info-section-title">Bio</div><div class="info-bio">' + esc(bio) + "</div>";
  html += '<div class="info-section-title">Statistika</div><div class="info-stats">' +
    '<div class="info-stat"><b>' + messages.length + '</b><span>Xabar</span></div>' +
    '<div class="info-stat"><b>' + (counts.image + counts.video) + '</b><span>Media</span></div>' +
    '<div class="info-stat"><b>' + (counts.file + counts.voice) + '</b><span>Fayl / ovoz</span></div>' +
    "</div>";
  if (!saved && !grp && c && c.peer) {
    html += '<div class="info-section-title">Kontakt</div>';
    if (contact && contact.phone) {
      html += '<div class="info-contact-row"><span class="ic-ico">' + icon("smartphone") + '</span><div class="ic-body"><div class="ic-title">Telefon raqami</div><div class="ic-val">+' + esc(contact.phone) + "</div></div></div>";
    }
    html += '<div class="info-contact-row"><span class="ic-ico">' + (peerContact ? icon("check") : icon("plus")) + '</span><div class="ic-body"><div class="ic-title">Kontaktlar</div><div class="ic-val">' +
      (peerContact ? "Kontaktlaringizda saqlangan" : "Hali kontaktlaringizga qo‘shilmagan") + "</div></div>" +
      (peerContact ? "" : '<button class="set-btn primary" style="padding:7px 10px;font-size:11.5px;flex:0 0 auto" onclick="addCurrentPeerContact()">Qo‘shish</button>') + "</div>";
    html += '<div class="info-section-title">Havolalar</div>';
    const links = [];
    messages.forEach(m => { if (m.type === "text" && /https?:\/\/[^\s]+/i.test(m.content || "")) { const mm = String(m.content).match(/https?:\/\/[^\s]+/i); if (mm) links.push({ url: mm[0], id: m.id }); } });
    if (links.length) {
      html += '<div class="info-file-list">' + links.slice(-5).reverse().map(l => '<a class="info-file-row" href="' + esc(l.url) + '" target="_blank" rel="noopener" style="text-decoration:none"><span class="if-ico">' + icon("link") + '</span><span class="if-body"><span class="if-name" style="display:block">' + esc(l.url.replace(/^https?:\/\//i, "").slice(0, 42)) + '</span><span class="if-sub" style="display:block">Havola</span></span></a>').join("") + "</div>";
    } else html += '<div class="info-empty" style="padding:18px 10px">Havolalar topilmadi</div>';
  }
  return html;
}

function renderInfoMedia(c) {
  const media = messages.filter(m => m.type === "image" || m.type === "video");
  const files = messages.filter(m => m.type === "file" || m.type === "voice");
  const f = infoMediaFilter;
  let html = '<div class="info-filter-row">' +
    '<button class="info-filter' + (f === "all" ? " active" : "") + '" onclick="setInfoMediaFilter(\'all\')">Barchasi</button>' +
    '<button class="info-filter' + (f === "image" ? " active" : "") + '" onclick="setInfoMediaFilter(\'image\')">Rasmlar</button>' +
    '<button class="info-filter' + (f === "video" ? " active" : "") + '" onclick="setInfoMediaFilter(\'video\')">Videolar</button>' +
    '<button class="info-filter' + (f === "files" ? " active" : "") + '" onclick="setInfoMediaFilter(\'files\')">Fayllar</button>' +
    "</div>";
  const items = (f === "files") ? [] : media.filter(m => f === "all" || m.type === f).slice().reverse();
  if (items.length) {
    html += '<div class="info-media-grid">' + items.slice(0, 60).map(m => {
      const src = asset(m.content);
      return '<button class="info-media-cell" title="' + (m.type === "video" ? "Videoni ochish" : "Rasmni ochish") + '" onclick="openInfoMedia(\'' + m.type + '\',\'' + esc(m.id) + '\')">' +
        (m.type === "image"
          ? '<img src="' + esc(src) + '" alt="rasm" loading="lazy">'
          : '<video src="' + esc(src) + '" muted preload="metadata" playsinline></video><span class="im-play">' + icon("play") + '</span>') +
        "</button>";
    }).join("") + "</div>";
    if (items.length > 60) html += '<div class="info-search-count" style="margin-top:8px">Oxirgi 60 ta media ko‘rsatilgan · jami ' + items.length + " ta</div>";
  } else if (f !== "files") {
    html += '<div class="info-empty"><div class="ie-ico">' + icon("image") + '</div>Hozircha ' + (f === "image" ? "rasmlar" : f === "video" ? "videolar" : "media fayllar") + " yo‘q.</div>";
  }
  if (f === "all" || f === "files") {
    html += '<div class="info-section-title">Fayllar va ovozli xabarlar</div>';
    if (files.length) {
      html += '<div class="info-file-list">' + files.slice().reverse().slice(0, 30).map(m => {
        const isVoice = m.type === "voice";
        const src = asset(m.content);
        return '<button type="button" class="info-file-row" onclick="' + (isVoice ? "openInfoMedia('voice','" + esc(m.id) + "')" : "window.open(this.dataset.href,'_blank','noopener')") + '" data-href="' + esc(src) + '">' +
          '<span class="if-ico">' + (isVoice ? icon("mic") : icon("paperclip")) + '</span><span class="if-body"><span class="if-name" style="display:block">' + (isVoice ? "Ovozli xabar" : "Yuklangan fayl") + '</span><span class="if-sub" style="display:block">' + esc(fmtSeen(m.created_at)) + " · ochish</span></span></button>";
      }).join("") + "</div>";
    } else html += '<div class="info-empty" style="padding:16px 10px">Fayl yoki ovozli xabar yo‘q.</div>';
  }
  return html;
}

function renderInfoSearch(c) {
  const q = (infoSearchQ || "").trim();
  let html = '<div class="info-search-wrap">' + icon("search") +
    '<input id="infoSearchInput" type="text" placeholder="Suhbat ichidan qidirish..." autocomplete="off" value="' + esc(q) + '" oninput="onInfoSearchInput(this.value)" aria-label="Suhbat ichidan qidirish"></div>';
  if (!q) {
    html += '<div class="info-empty"><div class="ie-ico">' + icon("search") + '</div>Xabar matni, fayl yoki havolani qidiring.<br>Natijani bosib xabarga o‘tasiz.</div>';
    return html;
  }
  const ql = q.toLowerCase();
  const hits = messages.filter(m => m.type !== "system" && (String(m.content || "").toLowerCase().includes(ql) || (m.type === "file" && "fayl file".includes(ql)) || (m.type === "voice" && "ovoz voice audio".includes(ql)) || (m.type === "image" && "rasm image".includes(ql)) || (m.type === "video" && "video".includes(ql))));
  html += '<div class="info-search-count">' + (hits.length ? hits.length + " ta natija topildi" : "Natija topilmadi") + "</div>";
  if (hits.length) {
    html += '<div class="info-search-results">' + hits.slice().reverse().slice(0, 40).map(m => {
      const who = (me && m.sender === me.id) ? "Siz" : (m.sender_name || senderName(m.sender));
      const snippet = snippetFor(m.type, m.content);
      return '<button type="button" class="info-search-item" onclick="jumpToMessageFromInfo(\'' + esc(m.id) + '\')">' +
        '<div class="is-top"><span>' + esc(who) + '</span><time>' + esc(fmtSeen(m.created_at)) + '</time></div>' +
        '<div class="is-text">' + esc(snippet) + "</div></button>";
    }).join("") + "</div>";
  }
  return html;
}

function renderInfoPanel() {
  const body = $("infoBody");
  if (!body) return;
  document.querySelectorAll("#infoPanel .info-tab").forEach((b: HTMLElement) => b.classList.toggle("active", b.dataset.infoTab === infoTab));
  if (!currentChat) {
    body.innerHTML = '<div class="info-empty"><div class="ie-ico">' + icon("message-circle") + '</div>Suhbat tanlanmagan.</div>';
    return;
  }
  const c = currentChat;
  if (infoTab === "media") body.innerHTML = renderInfoMedia(c);
  else if (infoTab === "search") body.innerHTML = renderInfoSearch(c);
  else body.innerHTML = renderInfoHero(c);
}

function refreshInfoIfOpen() {
  if (!infoOpen || !currentChat) return;
  const body = $("infoBody");
  if (!body) return;
  if (infoTab === "search") {
    const active = document.activeElement && document.activeElement.id === "infoSearchInput";
    const pos = active ? (document.activeElement as HTMLInputElement).selectionStart : null;
    renderInfoPanel();
    if (active) { const inp = $("infoSearchInput"); if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (e) {} } }
  } else renderInfoPanel();
}

function toggleInfoPanel(force?: boolean) {
  if (!currentChat) { toast("Avval suhbatni tanlang"); return; }
  const next = typeof force === "boolean" ? force : !infoOpen;
  if (next === infoOpen) { if (next) renderInfoPanel(); return; }
  infoOpen = next;
  const app = $("appScreen");
  const bd = $("infoBackdrop");
  const btn = $("infoPanelBtn");
  if (app) app.classList.toggle("info-open", infoOpen);
  if (bd) bd.classList.toggle("show", infoOpen);
  if (btn) { btn.classList.toggle("active", infoOpen); btn.setAttribute("aria-expanded", infoOpen ? "true" : "false"); }
  if (infoOpen) renderInfoPanel();
}
function closeInfoPanel() {
  if (!infoOpen) {
    const app = $("appScreen"), bd = $("infoBackdrop"), btn = $("infoPanelBtn");
    if (app) app.classList.remove("info-open");
    if (bd) bd.classList.remove("show");
    if (btn) { btn.classList.remove("active"); btn.setAttribute("aria-expanded", "false"); }
    return;
  }
  infoOpen = false;
  const app = $("appScreen"), bd = $("infoBackdrop"), btn = $("infoPanelBtn");
  if (app) app.classList.remove("info-open");
  if (bd) bd.classList.remove("show");
  if (btn) { btn.classList.remove("active"); btn.setAttribute("aria-expanded", "false"); }
}
function setInfoTab(tab) {
  if (!["info", "media", "search"].includes(tab)) tab = "info";
  infoTab = tab;
  if (!infoOpen) toggleInfoPanel(true);
  else renderInfoPanel();
  if (tab === "search") setTimeout(() => { const inp = $("infoSearchInput"); if (inp && !infoSearchQ) { try { inp.focus(); } catch (e) {} } }, 40);
}
function setInfoMediaFilter(f) {
  infoMediaFilter = f || "all";
  renderInfoPanel();
}
function onInfoSearchInput(v) {
  infoSearchQ = v || "";
  clearTimeout(infoSearchTimer);
  infoSearchTimer = setTimeout(() => {
    const body = $("infoBody");
    if (!body || infoTab !== "search") return;
    const inp = $("infoSearchInput");
    const active = document.activeElement === inp;
    const pos = active ? inp.selectionStart : null;
    renderInfoPanel();
    const ni = $("infoSearchInput");
    if (ni && active) {
      try { ni.focus(); ni.setSelectionRange(pos, pos); } catch (e) {}
    }
  }, 170);
}
function jumpToMessageFromInfo(id) {
  jumpToMessage(id);
  if (window.innerWidth <= 1120) closeInfoPanel();
}
function openInfoMedia(kind, id) {
  const m = messages.find(x => x.id === id);
  if (!m) return;
  const src = asset(m.content);
  if (kind === "image") { openLightbox(src); return; }
  if (kind === "video" || kind === "voice" || kind === "file") {
    try { window.open(src, "_blank", "noopener"); } catch (e) {}
  }
}
function infoAction(kind) {
  if (!currentChat) return;
  if (kind === "profile") openPeerProfile();
  else if (kind === "group") openGroupInfo();
  else if (kind === "call") startCall("audio");
  else if (kind === "video") startCall("video");
  else if (kind === "search") setInfoTab("search");
  else if (kind === "media") setInfoTab("media");
  else if (kind === "saved") openSavedMessages();
}
