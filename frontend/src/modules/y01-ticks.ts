/* ============================================================
   v14 UX MODULE B — grouped messages, optimistic UI, media, swipe, history
   ============================================================ */
const MSG_CHUNK = 80;
let renderedFrom = 0;
let msgTmpSeq = 0;
let lastPointer = { x: 0, y: 0 };

window.addEventListener("pointerdown", e => {
  if (typeof e.clientX === "number") { lastPointer.x = e.clientX; lastPointer.y = e.clientY; }
}, { capture: true, passive: true });
window.addEventListener("contextmenu", e => {
  if (typeof e.clientX === "number") { lastPointer.x = e.clientX; lastPointer.y = e.clientY; }
}, { capture: true, passive: true });

const TICK_CHECK1 = icon("check");
const TICK_CHECK2 = icon("check-check");
const TICK_WAIT = icon("clock");

function tickHTML(m) {
  if (!me || m.sender !== me.id) return "";
  if (m._failed) return '<span class="tick failed" title="Yuborilmadi">!</span>';
  if (m._sending) return '<span class="tick pending" title="Yuborilmoqda">' + TICK_WAIT + "</span>";
  if (m.read_at) return '<span class="tick read" title="O‘qilgan">' + TICK_CHECK2 + "</span>";
  if (m.delivered_at) return '<span class="tick sent" title="Yetkazilgan">' + TICK_CHECK2 + "</span>";
  return '<span class="tick sent" title="Yuborilgan">' + TICK_CHECK1 + "</span>";
}

function updateAllTicks() {
  messages.forEach(m => {
    if (!me || m.sender !== me.id) return;
    const row = msgBox.querySelector('.msg-row[data-id="' + cssEsc(m.id) + '"]');
    if (!row) return;
    row.classList.toggle("sending", !!m._sending);
    row.classList.toggle("failed", !!m._failed);
    const meta = row.querySelector(".meta");
    if (!meta) return;
    let t = meta.querySelector(".tick");
    if (!t) { meta.insertAdjacentHTML("beforeend", tickHTML(m)); return; }
    const tmp = document.createElement("span");
    tmp.innerHTML = tickHTML(m);
    const nt = tmp.firstChild as HTMLElement | null;
    if (!nt) return;
    t.className = nt.className;
    t.innerHTML = nt.innerHTML;
    t.title = nt.title || "";
  });
}

