/* ---------- chat/info panel sinxronligi ---------- */
const _v14OpenChat = openChat;
openChat = async function(chat) {
  if (chat && currentChat && currentChat.id !== chat.id) {
    infoSearchQ = "";
    if (window.innerWidth <= 1120) closeInfoPanel();
  }
  const p = _v14OpenChat(chat);
  try { await p; } catch (e) {}
  if (infoOpen && currentChat && chat && currentChat.id === chat.id) renderInfoPanel();
};

const _v14CloseChatMobile = closeChatMobile;
closeChatMobile = function() {
  closeInfoPanel();
  return _v14CloseChatMobile();
};

const _v14Logout = logout;
logout = function() {
  closeInfoPanel();
  closeCmdPalette();
  toggleCallPiP(false);
  return _v14Logout();
};

