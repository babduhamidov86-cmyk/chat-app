/* ======================= LIGHTBOX ======================= */
function openLightbox(src) {
  $("lightboxImg").src = src;
  $("lightboxImg").classList.remove("zoomed");
  $("lightbox").classList.remove("hidden");
}
function closeLightbox(e) {
  if (e.target.id === "lightbox" || e.target.closest(".close-lb")) $("lightbox").classList.add("hidden");
}
function toggleZoom(e) { e.stopPropagation(); $("lightboxImg").classList.toggle("zoomed"); }
document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    $("lightbox").classList.add("hidden");
    $("sideMenu").classList.add("hidden");
    closeMsgMenu();
    closeForward();
    closeDeleteModal();
    closeContactModal();
    closeGroupCreate();
    closeGroupInfo();
    closeAccounts();
    closeSettings();
    if (editing) cancelEdit();
  }
});

