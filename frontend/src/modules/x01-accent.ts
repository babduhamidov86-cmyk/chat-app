/* ============================================================
   v14 UX MODULE A — accent, resizer, palette, info panel
   ============================================================ */
const ACCENT_KEY = "tg_accent";
const ACCENT_LABELS = { "": "Binafsha", ocean: "Okean", emerald: "Zumrad", sunset: "Shafaq", rose: "Atirgul", amber: "Qahrabo" };
const ACCENT_VALUES = ["", "ocean", "emerald", "sunset", "rose", "amber"];

function applyAccent(name) {
  const a = ACCENT_VALUES.includes(name) ? name : "";
  try {
    if (a) document.documentElement.setAttribute("data-accent", a);
    else document.documentElement.removeAttribute("data-accent");
  } catch (e) {}
  document.querySelectorAll("#accentPicker .accent-swatch").forEach((el: HTMLElement) => {
    const on = (el.dataset.accent || "") === a;
    el.classList.toggle("active", on);
    el.setAttribute("aria-checked", on ? "true" : "false");
  });
  const lbl = $("accentLabel");
  if (lbl) lbl.textContent = ACCENT_LABELS[a] || ACCENT_LABELS[""];
}
function setAccent(name) {
  const a = ACCENT_VALUES.includes(name) ? name : "";
  try { localStorage.setItem(ACCENT_KEY, a); } catch (e) {}
  applyAccent(a);
  toast("Interfeys rangi: " + (ACCENT_LABELS[a] || ACCENT_LABELS[""]));
}
function initAccent() {
  let saved = "";
  try { saved = localStorage.getItem(ACCENT_KEY) || ""; } catch (e) {}
  applyAccent(saved);
}

