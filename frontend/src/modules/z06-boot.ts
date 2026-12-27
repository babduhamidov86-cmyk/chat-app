/* ---------- ishga tushirish ---------- */
initNewUI();
hydrateIcons(document);
if (token) {
  $("authScreen").classList.add("hidden");
  boot();
}
