/* ---------- suzuvchi context menu (desktop) ---------- */
function openMsgMenu(m) {
  if (!m || m.type === "system") { closeMsgMenu(); return; }
  ctxMsg = m;
  const mine = me && m.sender === me.id;
  const myReact = (m.reactions || []).find(r => me && (r.user_ids || []).includes(me.id));
  $("mmReacts").innerHTML = REACTIONS.map(em =>
    '<button class="' + (myReact && myReact.emoji === em ? "on" : "") + '" onclick="toggleReaction(\'' + esc(m.id) + '\',\'' + em + '\')">' + em + "</button>"
  ).join("");
  const isPinned = pins.some(p => p.id === m.id);
  const items = [];
  items.push({ label: "Javob berish", icon: ICON.reply, fn: "msgAction('reply')" });
  if (m.type === "text") items.push({ label: "Nusxa olish", icon: ICON.copy, fn: "msgAction('copy')" });
  items.push({ label: "Uzatish", icon: ICON.forward, fn: "msgAction('forward')" });
  items.push({ label: "Saqlanganlarga", icon: ICON.saved, fn: "msgAction('save')" });
  if (!isChannelChat(currentChat) || canPostCurrent()) items.push({ label: isPinned ? "Qadashdan olib tashlash" : "Qadash", icon: ICON.pin, fn: "msgAction('pin')" });
  if (mine && m.type === "text") items.push({ label: "Tahrirlash", icon: ICON.edit, fn: "msgAction('edit')" });
  items.push({ label: "O‘chirish", icon: ICON.trash, fn: "msgAction('delete')", danger: true });
  $("mmList").innerHTML = items.map(it =>
    '<button class="' + (it.danger ? "danger" : "") + '" onclick="' + it.fn + '">' + it.icon + "<span>" + it.label + "</span></button>"
  ).join("");
  const menu = $("msgMenu");
  menu.classList.remove("hidden");
  const sheet = menu.querySelector(".mm-sheet");
  if (sheet && window.innerWidth > 820) {
    const px = lastPointer.x || (window.innerWidth / 2);
    const py = lastPointer.y || (window.innerHeight / 2);
    const w = sheet.offsetWidth || 268;
    const h = Math.min(sheet.offsetHeight || 380, window.innerHeight - 16);
    let x = px + 12;
    let y = py + 12;
    if (x + w > window.innerWidth - 8) x = px - w - 12;
    if (y + h > window.innerHeight - 8) y = py - h - 12;
    x = Math.min(Math.max(8, x), Math.max(8, window.innerWidth - w - 8));
    y = Math.min(Math.max(8, y), Math.max(8, window.innerHeight - h - 8));
    sheet.style.left = Math.round(x) + "px";
    sheet.style.top = Math.round(y) + "px";
  } else if (sheet) {
    sheet.style.left = "";
    sheet.style.top = "";
  }
}

