/* ---------- removeMessageLocal wrapper: indekslarni sinxronlash ---------- */
const _v14RemoveMessageLocal = removeMessageLocal;
removeMessageLocal = function(mid) {
  const idx = messages.findIndex(x => x.id === mid);
  _v14RemoveMessageLocal(mid);
  if (idx >= 0 && idx < renderedFrom) renderedFrom = Math.max(0, renderedFrom - 1);
  if (!messages.length) renderedFrom = 0;
  regroupAll();
  if (infoOpen) refreshInfoIfOpen();
};
