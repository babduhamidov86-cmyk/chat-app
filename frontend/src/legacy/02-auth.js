/* ======================= KIRISH: TELEFON + TELEGRAM KOD ======================= */
$("phoneInput").addEventListener("keydown", e => { if (e.key === "Enter") requestCode(); });
$("codeInput").addEventListener("keydown", e => { if (e.key === "Enter") verifyCode(); });
function updateCodeSlots() {
  const slots = $("codeSlots");
  if (!slots) return;
  const n = ($("codeInput").value || "").replace(/\D/g, "").length;
  slots.querySelectorAll("i").forEach((el, i) => el.classList.toggle("on", i < n));
}
$("codeInput").addEventListener("input", () => {
  $("codeInput").value = $("codeInput").value.replace(/\D/g, "").slice(0, 6);
  updateCodeSlots();
});

async function requestCode() {
  const err = $("authErr"); err.textContent = "";
  const raw = $("phoneInput").value.trim();
  if (!raw) { err.textContent = "Telefon raqamni kiriting"; return; }
  const btn = $("requestCodeBtn");
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';
  try {
    const d = await api("/api/auth/request_code", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: raw })
    });
    authPhone = raw;
    $("phoneStep").classList.add("hidden");
    $("codeStep").classList.remove("hidden");
    $("phoneLabel").textContent = raw;
    $("verifyErr").textContent = "";
    $("codeInput").value = "";
    updateCodeSlots();
    clearInterval(authPollTimer);
    if (d.status === "need_link") {
      authLinkToken = d.link_token;
      const bu = d.bot_username || "";
      $("linkBlock").classList.remove("hidden");
      $("codeHint").classList.add("hidden");
      const link = $("botLink");
      if (bu) {
        link.href = "https://t.me/" + bu + "?start=" + encodeURIComponent(d.link_token);
        link.textContent = "Telegram botni ochish (@" + bu + ")";
        link.style.display = "";
        $("linkStatus").innerHTML = 'Botda «' + icon("smartphone") + ' Telefon raqamni ulashish» tugmasini bosing — kod Telegramingizga keladi.';
      } else {
        link.style.display = "none";
        $("linkStatus").textContent = "Serverda bot username olinmagan. Administrator TELEGRAM_BOT_USERNAME ni o‘rnatsin.";
      }
      startLinkPoll();
    } else {
      authLinkToken = null;
      $("linkBlock").classList.add("hidden");
      const hint = $("codeHint");
      hint.classList.remove("hidden");
      hint.innerHTML = icon("check") + " Kod Telegramingizga yuborildi. Iltimos, Telegram ilovasini oching va 6 xonali kodni kiriting.";
    }
    setTimeout(() => $("codeInput").focus(), 150);
  } catch (e) {
    err.textContent = e.message;
  } finally {
    btn.disabled = false; btn.textContent = "Kod olish";
  }
}

function startLinkPoll() {
  authPollTimer = setInterval(async () => {
    if (!authLinkToken) return;
    try {
      const r = await api("/api/auth/link_status?token=" + encodeURIComponent(authLinkToken));
      if (r.sent) {
        clearInterval(authPollTimer);
        $("linkStatus").innerHTML = icon("check") + " <b style='color:#7fe08a'>Kod Telegramingizga yuborildi!</b> Endi kodni kiriting.";
      }
    } catch (e) {}
  }, 2000);
}

function backToPhone() {
  clearInterval(authPollTimer);
  authLinkToken = null;
  $("codeStep").classList.add("hidden");
  $("phoneStep").classList.remove("hidden");
  $("authErr").textContent = "";
  $("verifyErr").textContent = "";
}

async function verifyCode() {
  const err = $("verifyErr"); err.textContent = "";
  const code = $("codeInput").value.trim();
  if (code.length !== 6) { err.textContent = "6 xonali kodni kiriting"; return; }
  const btn = $("verifyBtn");
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';
  try {
    const d = await api("/api/auth/verify", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: authPhone, code })
    });
    const wasAdding = addingAccount;
    token = d.token;
    localStorage.setItem("tg_token", token);
    me = d.user;
    addingAccount = false;
    authFlowPaused = false;
    rememberAccount(token, me);
    if (wasAdding) resetWorkspaceForSwitch();
    if (d.settings) applySettings(d.settings);
    const _acb = $("authCancelBtn"); if (_acb) _acb.classList.add("hidden");
    clearInterval(authPollTimer);
    authLinkToken = null;
    enterApp();
  } catch (e) {
    err.textContent = e.message;
  } finally {
    btn.disabled = false; btn.textContent = "Tasdiqlash";
  }
}

function enterApp() {
  addingAccount = false;
  authFlowPaused = false;
  $("authScreen").classList.add("hidden");
  $("appScreen").classList.remove("hidden");
  const _acb = $("authCancelBtn"); if (_acb) _acb.classList.add("hidden");
  $("authErr").textContent = "";
  cacheUser(me);
  syncCurrentAccount();
  renderAccountButton();
  applySettings();
  updateSoundLabel();
  applyTheme(appSettings.theme);
  connectWS();
  syncServerSettings();
  let savedTab = "chats";
  try { savedTab = localStorage.getItem(SIDE_TAB_KEY) === "contacts" ? "contacts" : "chats"; } catch (e) {}
  switchSideTab(savedTab);
  if (savedTab !== "contacts") loadContacts();
  const needSetup = !me.name_set;
  closeGroupCreate(); closeGroupInfo();
  loadChats().then(() => {
    renderSections();
    if (!me) return;
    let last = "";
    try { last = localStorage.getItem(LAST_CHAT_KEY) || ""; } catch (e) {}
    if (last) {
      const c = chats.find(x => x.id === last);
      if (c && !needSetup) openChat(c);
    }
    if (pendingJoinToken) processPendingJoin();
  });
  if (needSetup) openProfile({ setup: true });
}

function logout() {
  if (token) {
    try { fetch("/api/auth/logout", { method: "POST", headers: { "X-Token": token } }).catch(() => {}); } catch (e) {}
  }
  const oldToken = token;
  localStorage.removeItem("tg_token");
  removeAccountByToken(oldToken);
  try { localStorage.removeItem(LAST_CHAT_KEY); localStorage.removeItem(SIDE_TAB_KEY); } catch (e) {}
  try { sessionStorage.removeItem("tg_join"); } catch (e) {}
  pendingJoinToken = "";
  for (const k in drafts) delete drafts[k];
  saveDrafts();
  authFlowPaused = false;
  addingAccount = false;
  const _acb = $("authCancelBtn"); if (_acb) _acb.classList.add("hidden");
  token = ""; me = null;
  renderAccountButton();
  if (ws) { try { ws.close(); } catch (e) {} ws = null; }
  endCall(false);
  chats = []; messages = []; currentChat = null; unread = {}; usersCache = new Map();
  contacts = []; contactsSet = new Set(); sidebarView = "chats";
  cancelReply(); closeChatSearch(); closeMsgMenu(); closeForward(); closeDeleteModal(); closeContactModal();
  closeGroupCreate(); closeGroupInfo(); closeAccounts(); closeSettings();
  clearMissedPushes();
  pins = []; pinIndex = 0; firstUnreadId = null; lastReadSent = ""; unreadWhileAway = 0;
  $("pinsBar").classList.add("hidden");
  $("scrollDownBadge").textContent = "";
  $("emojiPanel").classList.add("hidden");
  $("emojiBtn").classList.remove("open");
  $("sideMenu").classList.add("hidden");
  if ($("tabChats")) {
    $("tabChats").classList.add("active");
    $("tabContacts").classList.remove("active");
    $("contactsView").classList.add("hidden");
    $("chatList").classList.remove("hidden");
    $("searchInput").placeholder = "Qidirish";
    $("contactsTabCount").textContent = "";
    $("contactList").innerHTML = "";
    updateAddContactBtn();
  }
  document.title = "Telegram";
  document.body.classList.remove("chat-open");
  $("appScreen").classList.add("hidden");
  $("chatPane").classList.add("hidden");
  $("emptyPane").classList.remove("hidden");
  $("messages").innerHTML = "";
  $("authScreen").classList.remove("hidden");
  $("codeStep").classList.add("hidden");
  $("phoneStep").classList.remove("hidden");
  $("authErr").textContent = "";
  $("phoneInput").value = "";
  $("searchInput").value = "";
  $("searchResults").classList.add("hidden");
  $("chatList").classList.remove("hidden");
  const _bar = $("sectionBar"); if (_bar) _bar.classList.add("hidden");
  const _composer = $("composer"); if (_composer) _composer.classList.remove("readonly");
  const _ro = $("channelReadonly"); if (_ro) _ro.classList.add("hidden");
  if (accounts.length) {
    // Boshqa saqlangan akkaunt bo'lsa — avtomatik o'shaga o'tamiz
    token = accounts[accounts.length - 1].token;
    try { localStorage.setItem("tg_token", token); } catch (e) {}
    $("authScreen").classList.add("hidden");
    clearTimeout(bootRetryTimer);
    bootRetryTimer = setTimeout(boot, 60);
    return;
  }
}

function handleSessionExpired(msg) {
  if (!token) return;
  logout();
  $("authErr").textContent = msg || "Sessiya muddati tugagan. Qaytadan kiring.";
}

let bootRetryTimer = null;
async function boot() {
  if (!token) return;
  try {
    const d = await api("/api/me");
    me = d.user;
    if (d.settings) applySettings(d.settings);
    rememberAccount(token, me);
    enterApp();
  } catch (e) {
    if (e.status === 401 || e.status === 403) {
      // sessiya haqiqatan eskirgan — faqat shunda tozalaymiz
      const badToken = token;
      localStorage.removeItem("tg_token");
      token = "";
      me = null;
      removeAccountByToken(badToken);
      addingAccount = false;
      authFlowPaused = false;
      const _acb2 = $("authCancelBtn"); if (_acb2) _acb2.classList.add("hidden");
      if (accounts.length) {
        // Boshqa saqlangan akkaunt bo'lsa — avtomatik o'shanga o'tamiz
        token = accounts[accounts.length - 1].token;
        try { localStorage.setItem("tg_token", token); } catch (e2) {}
        clearTimeout(bootRetryTimer);
        bootRetryTimer = setTimeout(boot, 150);
        return;
      }
      $("appScreen").classList.add("hidden");
      $("authScreen").classList.remove("hidden");
      $("authErr").textContent = "Sessiya muddati tugagan. Qaytadan kiring.";
      return;
    }
    // tarmoq/server vaqtincha uzilgan — token saqlanadi, qayta urinamiz
    $("appScreen").classList.add("hidden");
    $("authScreen").classList.remove("hidden");
    $("authErr").textContent = "Serverga ulanmoqda...";
    clearTimeout(bootRetryTimer);
    bootRetryTimer = setTimeout(boot, 1500);
  }
}

