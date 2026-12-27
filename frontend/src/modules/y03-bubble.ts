/* ---------- bubble HTML ---------- */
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
    const src = esc(asset(m.content));
    inner = '<div class="msg-media img-frame" onclick="openLightbox(this.querySelector(\'img\').src)">' +
      '<img class="msg-img" src="' + src + '" alt="rasm" loading="lazy" decoding="async"></div>';
  } else if (m.type === "video") {
    const src = esc(asset(m.content));
    inner = '<div class="msg-media video-frame" onclick="toggleInlineVideo(this, event)">' +
      '<video src="' + src + '" preload="metadata" playsinline></video>' +
      '<span class="media-play"><span>' + icon("play") + '</span></span></div>';
  } else if (m.type === "voice") {
    inner = '<div class="voice" data-url="' + esc(asset(m.content)) + '">' +
      '<button class="v-play">' + icon("play") + '</button>' +
      '<div class="v-body"><div class="v-bars"></div><div class="v-time">00:00</div></div></div>';
  } else if (m.type === "file") {
    inner = '<a class="txt file-link" href="' + esc(asset(m.content)) + '" target="_blank" rel="noopener" download>' + icon("paperclip") + ' Fayl</a>';
  } else if (m.type === "sticker") {
    inner = '<div class="sticker-wrap">' + stickerHTML(m.content) + "</div>";
  } else {
    let text = esc(m.content).replace(/\n/g, "<br>");
    text = text.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
    inner = '<div class="txt">' + text + "</div>";
  }
  return '<div class="bubble' + media + '">' + top + inner + meta + reactionChipsHTML(m) + "</div>";
}

function toggleInlineVideo(el, ev) {
  if (ev && ev.stopPropagation) ev.stopPropagation();
  if (!el) return;
  const v = el.querySelector("video");
  if (!v) return;
  if (v.paused) {
    try {
      msgBox.querySelectorAll(".msg-media.video-frame.playing").forEach(f => {
        if (f !== el) { const ov = f.querySelector("video"); if (ov) { try { ov.pause(); } catch (er) {} } f.classList.remove("playing"); }
      });
    } catch (er) {}
    v.play().then(() => el.classList.add("playing")).catch(() => el.classList.remove("playing"));
  } else {
    v.pause();
    el.classList.remove("playing");
  }
}

msgBox.addEventListener("load", e => {
  const t = e.target;
  if (!t || !t.classList) return;
  if (t.classList.contains("msg-img")) {
    t.classList.add("loaded");
    const w = t.closest(".msg-media"); if (w) w.classList.remove("error");
  }
}, true);
msgBox.addEventListener("error", e => {
  const t = e.target;
  if (!t || !t.tagName) return;
  if (t.classList && t.classList.contains("msg-img")) { const w = t.closest(".msg-media"); if (w) w.classList.add("error"); }
  else if (t.tagName === "VIDEO") { const w = t.closest(".msg-media"); if (w) w.classList.add("error"); }
}, true);
msgBox.addEventListener("ended", e => {
  if (e.target && e.target.tagName === "VIDEO") { const f = e.target.closest(".msg-media"); if (f) f.classList.remove("playing"); }
}, true);

