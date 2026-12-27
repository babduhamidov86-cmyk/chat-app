/* ---------- guruhlash ---------- */
function sameMsgGroup(a, b) {
  if (!a || !b) return false;
  if (a.type === "system" || b.type === "system") return false;
  if (a.sender !== b.sender) return false;
  if (dayKey(a.created_at) !== dayKey(b.created_at)) return false;
  return Math.abs((b.created_at || 0) - (a.created_at || 0)) <= 300;
}

function msgGroupClass(prev, m, next) {
  if (!m || m.type === "system") return "";
  const joinedPrev = sameMsgGroup(prev, m);
  const joinedNext = sameMsgGroup(m, next);
  let cls = joinedPrev ? (joinedNext ? "grp-mid" : "grp-last") : (joinedNext ? "grp-first" : "grp-single");
  if (m.type === "image") {
    const pImg = !!(prev && prev.type === "image" && sameMsgGroup(prev, m));
    const nImg = !!(next && next.type === "image" && sameMsgGroup(next, m));
    cls += " img-cluster " + (pImg ? (nImg ? "img-mid" : "img-last") : (nImg ? "img-first" : "img-single"));
  }
  return cls;
}

function regroupAll() {
  const rows = msgBox.querySelectorAll(".msg-row[data-id]");
  if (!rows.length) return;
  const idx = new Map();
  for (let i = 0; i < messages.length; i++) idx.set(messages[i].id, i);
  rows.forEach(row => {
    const i = idx.get(row.dataset.id);
    if (i == null) {
      row.classList.remove("grp-single", "grp-first", "grp-mid", "grp-last", "img-cluster", "img-first", "img-mid", "img-last");
      return;
    }
    const m = messages[i];
    row.classList.remove("grp-single", "grp-first", "grp-mid", "grp-last", "img-cluster", "img-first", "img-mid", "img-last");
    if (m.type === "system") return;
    const cls = msgGroupClass(messages[i - 1], m, messages[i + 1]);
    cls.split(" ").forEach(c => { if (c) row.classList.add(c); });
  });
}

function msgAvatarFor(m) {
  const u = usersCache.get(m.sender) || {};
  let avatar = u.avatar || "";
  let name = u.name || m.sender_name || senderName(m.sender) || "?";
  if (currentChat && currentChat.peer && currentChat.peer.id === m.sender) {
    avatar = currentChat.peer.avatar || "";
    name = currentChat.peer.name || name;
  }
  return avatarSrc({ name: name, avatar: avatar });
}

const SWIPE_HINT_HTML = '<span class="swipe-hint" aria-hidden="true">' + icon("reply") + '</span>';

function buildMsgRow(m) {
  const mine = me && m.sender === me.id;
  const row = document.createElement("div");
  row.className = "msg-row" + (mine ? " mine" : "") + (m.type === "system" ? " system" : "");
  row.dataset.id = m.id;
  if (m._sending) row.classList.add("sending");
  if (m._failed) row.classList.add("failed");
  let prefix = "";
  if (m.type !== "system") {
    prefix = SWIPE_HINT_HTML;
    if (!mine) prefix += '<img class="msg-ava" src="' + esc(msgAvatarFor(m)) + '" alt="" loading="lazy">';
  }
  row.innerHTML = prefix + bubbleHTML(m);
  return row;
}

