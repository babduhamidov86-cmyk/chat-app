/* ======================= YON MENYU ======================= */
function toggleSideMenu() { $("sideMenu").classList.toggle("hidden"); }
document.addEventListener("click", e => {
  const m = $("sideMenu");
  if (!m.classList.contains("hidden") && !m.contains(e.target) && !e.target.closest(".side-menu-btn")) m.classList.add("hidden");
});

