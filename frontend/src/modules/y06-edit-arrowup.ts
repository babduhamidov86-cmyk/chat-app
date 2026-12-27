/* ---------- ArrowUp — oxirgi xabarni tahrirlash ---------- */
input.addEventListener("keydown", e => {
  if (e.key !== "ArrowUp" || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
  if (editing || !currentChat) return;
  const s = input.selectionStart == null ? 0 : input.selectionStart;
  const en = input.selectionEnd == null ? s : input.selectionEnd;
  if (s !== 0 || en !== 0) return;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (me && m.sender === me.id && m.type === "text" && !m._sending && !m._failed) {
      e.preventDefault();
      editMessage(m.id);
      break;
    }
  }
});

