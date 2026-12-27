"use strict";

/* ======================= HOLAT ======================= */
const $ = id => document.getElementById(id);
let token = localStorage.getItem("tg_token") || "";
let me = null;
let chats = [];            // suhbatlar ro'yxati
let currentChat = null;
let messages = [];         // joriy chat xabarlari
let usersCache = new Map();
let unread = {};
let editing = null;        // tahrirlanayotgan xabar
let ws = null, wsRetry = 0;
let lastDayKey = "";
let typingTimer = null;

let authPhone = "";
let authLinkToken = null;
let authPollTimer = null;

/* yangi: javob, pin, qidiruv, reaksiya, qoralama, ovoz */
let replyTo = null;
let pins = [], pinIndex = 0;
let ctxMsg = null, forwardMsg = null;
let chatSearchQ = "", chatSearchHits = [], chatSearchPos = -1;
let firstUnreadId = null, lastReadSent = "";
let lastTapId = "", lastTapAt = 0, suppressClick = false;
let unreadWhileAway = 0;
let soundOn = localStorage.getItem("tg_sound") !== "0";
let audioCtx = null;
const drafts = (() => { try { return JSON.parse(localStorage.getItem("tg_drafts") || "{}") || {}; } catch (e) { return {}; } })();
let contacts = [], contactsSet = new Set(), sidebarView = "chats";
let wsEverConnected = false, hiddenAt = 0;
let groupInfo = null, groupPick = new Set(), groupInfoLoading = false;
const LAST_CHAT_KEY = "tg_last_chat";
const STICKER_TYPES = "sticker";

/* --- 1.3: akkauntlar (3 tagacha), sozlamalar, jildlar, bo'limlar --- */
const ACCOUNTS_KEY = "tg_accounts", SETTINGS_KEY = "tg_settings", FOLDERS_KEY = "tg_folders", SECTION_KEY = "tg_chat_section";
const MAX_ACCOUNTS = 3;
const DEFAULT_SETTINGS = {
  last_seen_visible: true, read_receipts: true, sound_enabled: true, sound_kind: "aurora",
  sound_volume: 0.7, theme: "nebula", enter_send: true, animations: true, typing_indicator: true
};
function loadAccountsStore() {
  try {
    const a = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || "[]");
    return Array.isArray(a) ? a.filter(x => x && x.token).slice(0, MAX_ACCOUNTS) : [];
  } catch (e) { return []; }
}
function loadSettingsStore() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {};
    const merged = Object.assign({}, DEFAULT_SETTINGS, saved);
    if (!Object.prototype.hasOwnProperty.call(saved, "sound_enabled")) merged.sound_enabled = localStorage.getItem("tg_sound") !== "0";
    return merged;
  } catch (e) { return Object.assign({}, DEFAULT_SETTINGS); }
}
function loadFoldersStore() {
  try { const a = JSON.parse(localStorage.getItem(FOLDERS_KEY) || "[]"); return Array.isArray(a) ? a.filter(f => f && f.id && f.name) : []; }
  catch (e) { return []; }
}
let accounts = loadAccountsStore();
let appSettings = loadSettingsStore();
let addingAccount = false;
let folders = loadFoldersStore();
let chatSection = (() => { try { return localStorage.getItem(SECTION_KEY) || "all"; } catch (e) { return "all"; } })();
let savedEnsured = false;
let groupCreateKind = "group";
let authFlowPaused = false;
const missedCallData = {};

/* --- akkauntlar, sozlamalar, jildlar va bo'limlar yordamchilari --- */
function saveAccountsStore() {
  try { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts.slice(0, MAX_ACCOUNTS))); } catch (e) {}
}
function accountSnapshot(tok, u) {
  return {
    token: tok, id: (u && u.id) || "", name: (u && u.name) || "Foydalanuvchi",
    phone: (u && u.phone) || "", avatar: (u && u.avatar) || "", name_set: !!(u && u.name_set)
  };
}
function rememberAccount(tok, u) {
  if (!tok || !u) return;
  const snap = accountSnapshot(tok, u);
  const same = accounts.findIndex(a => a.token !== tok && ((snap.id && a.id === snap.id) || (snap.phone && a.phone === snap.phone)));
  if (same >= 0) accounts.splice(same, 1);
  const i = accounts.findIndex(a => a.token === tok);
  if (i >= 0) accounts[i] = Object.assign({}, accounts[i], snap);
  else accounts.push(snap);
  if (accounts.length > MAX_ACCOUNTS) accounts = accounts.slice(accounts.length - MAX_ACCOUNTS);
  saveAccountsStore();
}
function syncCurrentAccount() {
  if (!token || !me) return;
  const i = accounts.findIndex(a => a.token === token);
  if (i >= 0) accounts[i] = Object.assign({}, accounts[i], accountSnapshot(token, me));
  else rememberAccount(token, me);
  saveAccountsStore();
}
function removeAccountByToken(tok) {
  if (!tok) return;
  accounts = accounts.filter(a => a.token !== tok);
  saveAccountsStore();
}
function accountAvatarSrc(a) {
  const u = a || {};
  if (u.avatar) return asset(u.avatar);
  return placeholderAvatar(u.name || u.phone || "?");
}
function renderAccountButton() {
  const img = $("accountAvatar");
  if (!img) return;
  const u = me || (accounts.find(a => a.token === token) || accounts[0] || {});
  img.onerror = function () { this.onerror = null; this.src = placeholderAvatar(u.name || u.phone || "?"); };
  img.src = accountAvatarSrc(u);
}
function openAccounts() {
  $("sideMenu").classList.add("hidden");
  renderAccounts();
  $("accountsModal").classList.remove("hidden");
}
function accountsBackdrop(e) { if (e.target && e.target.id === "accountsModal") closeAccounts(); }
function closeAccounts() { const m = $("accountsModal"); if (m) m.classList.add("hidden"); }
function renderAccounts() {
  const box = $("accountsList");
  if (!box) return;
  const list = accounts.length ? accounts : (me ? [accountSnapshot(token, me)] : []);
  if (!list.length) {
    box.innerHTML = '<div class="acc-note">Hozircha saqlangan akkaunt yo‘q.</div>';
  } else {
    box.innerHTML = list.map((a, i) => {
      const active = a.token === token;
      const phone = a.phone ? (String(a.phone).startsWith("+") ? a.phone : "+" + a.phone) : "Telefon raqam yo‘q";
      return '<div class="acc-item' + (active ? " active" : "") + '" onclick="switchAccountByIndex(' + i + ')">' +
        '<img src="' + esc(accountAvatarSrc(a)) + '" alt="">' +
        '<div class="acc-meta"><div class="acc-name">' + esc(a.name || "Foydalanuvchi") + '</div><div class="acc-phone">' + esc(phone) + '</div></div>' +
        (active ? '<span class="acc-badge">Joriy</span>' : "") +
        '<button type="button" class="acc-x" title="Akkauntni o‘chirish" onclick="event.stopPropagation();removeSavedAccount(' + i + ')">' + icon("x") + '</button>' +
        '</div>';
    }).join("");
  }
  const addBtn = $("addAccountBtn");
  if (addBtn) {
    addBtn.disabled = accounts.length >= MAX_ACCOUNTS;
    addBtn.innerHTML = accounts.length >= MAX_ACCOUNTS ? "Maksimal 3 ta akkaunt qo‘shilgan" : icon("plus") + " Yangi akkaunt qo‘shish";
  }
}
function closeWsForSwitch() {
  if (!ws) return;
  try { ws.onopen = null; ws.onmessage = null; ws.onclose = null; ws.onerror = null; ws.close(); } catch (e) {}
  ws = null;
  wsEverConnected = false; wsRetry = 0;
}
function resetWorkspaceForSwitch() {
  closeWsForSwitch();
  endCall(false);
  clearMissedPushes();
  for (const k in drafts) delete drafts[k];
  saveDrafts();
  chats = []; messages = []; currentChat = null; unread = {}; usersCache = new Map();
  contacts = []; contactsSet = new Set(); sidebarView = "chats";
  pins = []; pinIndex = 0; firstUnreadId = null; lastReadSent = ""; unreadWhileAway = 0;
  editing = null; replyTo = null; ctxMsg = null; forwardMsg = null;
  savedEnsured = false;
  cancelReply(); closeChatSearch(); closeMsgMenu(); closeForward(); closeDeleteModal(); closeContactModal();
  closeGroupCreate(); closeGroupInfo(); closeAccounts(); closeSettings();
  const ep = $("emojiPanel"); if (ep) ep.classList.add("hidden");
  const eb = $("emojiBtn"); if (eb) eb.classList.remove("open");
  const pb = $("pinsBar"); if (pb) pb.classList.add("hidden");
  const msgs = $("messages"); if (msgs) msgs.innerHTML = "";
  const search = $("searchInput"); if (search) { search.value = ""; search.placeholder = "Qidirish"; }
  const sr = $("searchResults"); if (sr) sr.classList.add("hidden");
  const cl = $("chatList"); if (cl) cl.classList.remove("hidden");
  const cv = $("contactsView"); if (cv) cv.classList.add("hidden");
  const clist = $("contactList"); if (clist) clist.innerHTML = "";
  const cct = $("contactsTabCount"); if (cct) cct.textContent = "";
  const tc = $("tabChats"); if (tc) tc.classList.add("active");
  const tk = $("tabContacts"); if (tk) tk.classList.remove("active");
  const sb = $("sectionBar"); if (sb) sb.classList.add("hidden");
  const sm = $("sideMenu"); if (sm) sm.classList.add("hidden");
  const cp = $("chatPane"); if (cp) cp.classList.add("hidden");
  const epane = $("emptyPane"); if (epane) epane.classList.remove("hidden");
  const comp = $("composer"); if (comp) comp.classList.remove("readonly");
  const ro = $("channelReadonly"); if (ro) ro.classList.add("hidden");
  document.body.classList.remove("chat-open");
  updateAddContactBtn();
}
function switchAccountByIndex(i) {
  const a = accounts[i];
  closeAccounts();
  if (!a || !a.token || a.token === token) return;
  switchAccountTo(a.token);
}
function switchAccountTo(tok) {
  if (!tok) return;
  authFlowPaused = false; addingAccount = false;
  const ab = $("authCancelBtn"); if (ab) ab.classList.add("hidden");
  const as = $("authScreen"); if (as) as.classList.add("hidden");
  resetWorkspaceForSwitch();
  token = tok;
  try { localStorage.setItem("tg_token", token); } catch (e) {}
  me = null;
  toast("Akkaunt almashtirilmoqda...");
  boot();
}
function removeSavedAccount(i) {
  const a = accounts[i];
  if (!a) return;
  if (a.token === token) { logout(); return; }
  try { fetch("/api/auth/logout", { method: "POST", headers: { "X-Token": a.token } }).catch(() => {}); } catch (e) {}
  accounts.splice(i, 1);
  saveAccountsStore();
  renderAccounts();
  toast("Akkaunt o‘chirildi");
}
function startAddAccount() {
  if (accounts.length >= MAX_ACCOUNTS) { toast("Ko‘pi bilan 3 ta akkaunt saqlash mumkin"); return; }
  closeAccounts();
  $("sideMenu").classList.add("hidden");
  addingAccount = true;
  authFlowPaused = true;
  if (currentCall || incoming) endCall(true);
  stopIncomingRing();
  stopOutgoingTone();
  closeWsForSwitch();
  clearInterval(authPollTimer); authPollTimer = null; authLinkToken = null; authPhone = "";
  const as = $("authScreen"); if (as) as.classList.remove("hidden");
  const ps = $("phoneStep"); if (ps) ps.classList.remove("hidden");
  const cs = $("codeStep"); if (cs) cs.classList.add("hidden");
  const lb = $("linkBlock"); if (lb) lb.classList.add("hidden");
  const ch = $("codeHint"); if (ch) ch.classList.add("hidden");
  const pi = $("phoneInput"); if (pi) pi.value = "";
  const ci = $("codeInput"); if (ci) ci.value = "";
  const ae = $("authErr"); if (ae) ae.textContent = "";
  const ve = $("verifyErr"); if (ve) ve.textContent = "";
  const ls = $("linkStatus"); if (ls) ls.innerHTML = "";
  updateCodeSlots();
  const ab = $("authCancelBtn"); if (ab) ab.classList.remove("hidden");
  setTimeout(() => { try { $("phoneInput").focus(); } catch (e) {} }, 120);
}
function cancelAddAccount() {
  addingAccount = false;
  authFlowPaused = false;
  clearInterval(authPollTimer); authPollTimer = null; authLinkToken = null;
  const as = $("authScreen"); if (as) as.classList.add("hidden");
  const ab = $("authCancelBtn"); if (ab) ab.classList.add("hidden");
  const ae = $("authErr"); if (ae) ae.textContent = "";
  const ve = $("verifyErr"); if (ve) ve.textContent = "";
  const ps = $("phoneStep"); if (ps) ps.classList.remove("hidden");
  const cs = $("codeStep"); if (cs) cs.classList.add("hidden");
  if (token) { wsEverConnected = true; connectWS(); }
}

/* --- sozlamalar --- */
function persistSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(appSettings)); } catch (e) {}
}
function syncSettingsControls() {
  const setChecked = (id, v) => { const el = $(id); if (el) el.checked = !!v; };
  setChecked("setLastSeen", appSettings.last_seen_visible !== false);
  setChecked("setReadReceipts", appSettings.read_receipts !== false);
  setChecked("setEnterSend", appSettings.enter_send !== false);
  setChecked("setAnimations", appSettings.animations !== false);
  setChecked("setTyping", appSettings.typing_indicator !== false);
  setChecked("setSoundOn", appSettings.sound_enabled !== false);
  const kind = $("setSoundKind");
  if (kind) kind.value = ["aurora", "chime", "pop", "cosmic"].includes(appSettings.sound_kind) ? appSettings.sound_kind : "aurora";
  const vol = Math.max(0, Math.min(100, Math.round((Number(appSettings.sound_volume) || 0) * 100)));
  const rng = $("setVolume");
  if (rng) rng.value = String(vol);
  const vv = $("setVolumeVal"); if (vv) vv.textContent = vol + "%";
}
function applyTheme(theme) {
  const light = theme === "light";
  try { document.documentElement.setAttribute("data-theme", light ? "light" : "dark"); } catch (e) {}
  const lbl = $("themeToggleLabel"); if (lbl) lbl.textContent = light ? "Kunduzgi rejim" : "Tungi rejim";
  const cb = $("setNightMode"); if (cb) cb.checked = !light;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", light ? "#edf1fb" : "#05070f");
}
function applySettings(remote) {
  if (remote && typeof remote === "object") appSettings = Object.assign({}, DEFAULT_SETTINGS, appSettings, remote);
  else appSettings = Object.assign({}, DEFAULT_SETTINGS, appSettings);
  persistSettings();
  soundOn = appSettings.sound_enabled !== false;
  try { localStorage.setItem("tg_sound", soundOn ? "1" : "0"); } catch (e) {}
  document.body.classList.toggle("no-anim", appSettings.animations === false);
  applyTheme(appSettings.theme);
  syncSettingsControls();
  updateSoundLabel();
}
async function syncServerSettings() {
  if (!token) return;
  try {
    const d = await api("/api/settings");
    if (d && d.settings) applySettings(d.settings);
  } catch (e) {}
}
function saveSetting(key, value) {
  appSettings[key] = value;
  persistSettings();
  if (key === "sound_enabled") {
    soundOn = value !== false;
    try { localStorage.setItem("tg_sound", soundOn ? "1" : "0"); } catch (e) {}
    updateSoundLabel();
  } else if (key === "animations") {
    document.body.classList.toggle("no-anim", value === false);
  } else if (key === "theme") {
    applyTheme(value);
  }
  syncSettingsControls();
  if (!token) return;
  const patch = {}; patch[key] = value;
  api("/api/settings", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch)
  }).then(d => {
    if (d && d.settings) {
      appSettings = Object.assign({}, DEFAULT_SETTINGS, appSettings, d.settings);
      persistSettings();
      soundOn = appSettings.sound_enabled !== false;
      document.body.classList.toggle("no-anim", appSettings.animations === false);
      applyTheme(appSettings.theme);
      syncSettingsControls();
      updateSoundLabel();
    }
  }).catch(() => {});
}
function openSettings() {
  $("sideMenu").classList.add("hidden");
  closeAccounts();
  applySettings();
  renderFolders();
  $("settingsModal").classList.remove("hidden");
  setTimeout(() => { try { refreshStorageInfo(); } catch (e) {} }, 60);
}
function settingsBackdrop(e) { if (e.target && e.target.id === "settingsModal") closeSettings(); }
function closeSettings() { const m = $("settingsModal"); if (m) m.classList.add("hidden"); }
function switchSettingsTab(tab) {
  document.querySelectorAll("#setTabs button").forEach(b => b.classList.toggle("active", b.dataset.set === tab));
  document.querySelectorAll("#settingsModal .set-pane").forEach(p => p.classList.toggle("active", p.id === "setPane-" + tab));
  if (tab === "devices") loadDevices();
  else if (tab === "data") refreshStorageInfo();
  else if (tab === "folders") renderFolders();
}
function toggleNightMode() {
  const next = appSettings.theme === "light" ? "dark" : "light";
  saveSetting("theme", next);
  applyTheme(next);
  toast(next === "light" ? "Kunduzgi rejim yoqildi" : "Tungi rejim yoqildi");
}
function toggleNightModeFromSettings(checked) {
  const theme = checked ? "dark" : "light";
  saveSetting("theme", theme);
  applyTheme(theme);
  toast(checked ? "Tungi rejim yoqildi" : "Kunduzgi rejim yoqildi");
}
function toggleSoundFromSettings(checked) {
  saveSetting("sound_enabled", !!checked);
  updateSoundLabel();
  toast(checked ? "Bildirishnoma ovozi yoniq" : "Bildirishnoma ovozi o‘chiq");
  if (checked) previewSound();
}
function setSoundVolume(v) {
  const n = Math.max(0, Math.min(100, Number(v) || 0));
  appSettings.sound_volume = n / 100;
  persistSettings();
  const vv = $("setVolumeVal"); if (vv) vv.textContent = Math.round(n) + "%";
}
async function refreshStorageInfo() {
  const el = $("storageInfo");
  if (!el) return;
  let used = 0, quota = 0, hasEst = false;
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      used = est.usage || 0; quota = est.quota || 0; hasEst = true;
    }
  } catch (e) {}
  let localBytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      const v = localStorage.getItem(k) || "";
      localBytes += (String(k).length + v.length) * 2;
    }
  } catch (e) {}
  const fmt = b => {
    if (!b) return "0 KB";
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + " KB";
    if (b < 1024 * 1024 * 1024) return (b / 1024 / 1024).toFixed(1) + " MB";
    return (b / 1024 / 1024 / 1024).toFixed(2) + " GB";
  };
  el.innerHTML = icon("database") + " Qurilma xotirasi: <b>" + fmt(used) + "</b>" + (quota ? " / " + fmt(quota) : "") + (hasEst ? " band" : " (taxminiy)") +
    "<br>" + icon("archive") + " Lokal kesh: <b>" + fmt(localBytes) + "</b> · suhbatlar: <b>" + chats.length + "</b> · yuklangan xabarlar: <b>" + messages.length + "</b>";
}
function clearDraftsNow() {
  for (const k in drafts) delete drafts[k];
  saveDrafts();
  if (currentChat && !editing) { input.value = ""; autoGrow(); syncSendMic(); }
  toast("Qoralamalar tozalandi");
  refreshStorageInfo();
}
function clearAppCache() {
  for (const k of ["tg_drafts", "tg_last_chat", "tg_side_tab"]) { try { localStorage.removeItem(k); } catch (e) {} }
  for (const k in drafts) delete drafts[k];
  drafts && saveDrafts();
  if (window.caches && caches.keys) {
    caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k)))).catch(() => {});
  }
  refreshStorageInfo();
  toast("Kesh tozalandi");
}

/* --- jildlar va bo'limlar --- */
const FOLDER_TYPES = { all: "Barchasi", private: "Shaxsiy", group: "Guruhlar", channel: "Kanallar", saved: "Saqlangan" };
function folderTypeLabel(t) { return FOLDER_TYPES[t] || "Barchasi"; }
function saveFoldersStore() {
  try { localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders)); } catch (e) {}
}
function folderById(id) { return folders.find(f => "f:" + f.id === id || f.id === id) || null; }
function sectionLabel(sec) {
  const base = { all: "Barchasi", private: "Shaxsiy", group: "Guruhlar", channel: "Kanallar", saved: "Saqlangan" };
  if (sec && sec.startsWith("f:")) {
    const f = folderById(sec);
    return f ? f.name : "Barchasi";
  }
  return base[sec] || "Barchasi";
}
function chatMatchesSection(c, sec) {
  if (!sec || sec === "all") return true;
  let type = sec;
  if (sec.startsWith("f:")) {
    const f = folderById(sec);
    if (!f) return true;
    type = f.type || "all";
  }
  if (type === "all") return true;
  if (type === "private") return !isSpaceChat(c) && !isSavedChat(c);
  if (type === "group") return isGroupChat(c);
  if (type === "channel") return isChannelChat(c);
  if (type === "saved") return isSavedChat(c);
  return true;
}
function setChatSection(sec) {
  chatSection = sec || "all";
  try { localStorage.setItem(SECTION_KEY, chatSection); } catch (e) {}
  renderChatList();
}
function renderSections() {
  const bar = $("sectionBar");
  if (!bar) return;
  if (chatSection && chatSection !== "all" && !folderById(chatSection) && !["private", "group", "channel", "saved"].includes(chatSection)) chatSection = "all";
  const base = [
    { id: "all", icon: "layers", label: "Barchasi" },
    { id: "private", icon: "user", label: "Shaxsiy" },
    { id: "group", icon: "users", label: "Guruhlar" },
    { id: "channel", icon: "megaphone", label: "Kanallar" },
    { id: "saved", icon: "star", label: "Saqlangan" }
  ];
  const all = base.map(b => ({
    id: b.id, icon: b.icon, label: b.label, folder: false,
    count: chats.filter(c => chatMatchesSection(c, b.id)).length
  }));
  folders.forEach(f => {
    const sid = "f:" + f.id;
    all.push({
      id: sid, icon: "folder", label: f.name, folder: true,
      count: chats.filter(c => chatMatchesSection(c, sid)).length
    });
  });
  bar.innerHTML = all.map(x =>
    '<button type="button" class="section-chip' + (x.folder ? " folder" : "") + (chatSection === x.id ? " active" : "") + '" onclick="setChatSection(\'' + esc(x.id) + '\')">' +
    '<span class="sec-ico">' + icon(x.icon) + '</span>' + esc(x.label) +
    (x.count ? '<span class="sc-count">' + x.count + '</span>' : "") + '</button>'
  ).join("");
}
function renderFolders() {
  const box = $("foldersList");
  if (!box) return;
  if (!folders.length) {
    box.innerHTML = '<div class="set-info" style="margin-top:10px">Hozircha jildlar yo‘q. Quyida nom va tur tanlab yangi jild qo‘shing — u suhbatlar bo‘limida filtr sifatida paydo bo‘ladi.</div>';
    return;
  }
  box.innerHTML = folders.map(f =>
    '<div class="folder-row"><span class="fr-ico">' + icon("folder") + '</span><div class="fr-name">' + esc(f.name) + '</div>' +
    '<span class="fr-type">' + esc(folderTypeLabel(f.type)) + '</span>' +
    '<button type="button" onclick="removeFolder(\'' + esc(f.id) + '\')" title="Jildni o‘chirish" aria-label="Jildni o‘chirish">' + icon("x") + '</button></div>'
  ).join("");
}
function addFolder() {
  const inp = $("folderNameInput"), sel = $("folderTypeSelect");
  const name = (inp && inp.value || "").trim().slice(0, 24);
  if (!name) { toast("Jild nomini kiriting"); if (inp) inp.focus(); return; }
  if (folders.some(f => f.name.toLowerCase() === name.toLowerCase())) { toast("Bunday nomli jild allaqachon bor"); return; }
  const type = sel && FOLDER_TYPES[sel.value] ? sel.value : "all";
  const fid = "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  folders.push({ id: fid, name: name, type: type });
  saveFoldersStore();
  if (inp) inp.value = "";
  renderFolders();
  renderSections();
  toast("Jild qo‘shildi");
}
function removeFolder(fid) {
  folders = folders.filter(f => f.id !== fid);
  saveFoldersStore();
  if (chatSection === "f:" + fid) chatSection = "all";
  try { localStorage.setItem(SECTION_KEY, chatSection); } catch (e) {}
  renderFolders();
  renderSections();
  renderChatList();
  toast("Jild o‘chirildi");
}

/* --- qurilmalar --- */
function deviceIcon(name) {
  const s = String(name || "").toLowerCase();
  if (s.includes("iphone") || s.includes("ipad") || s.includes("ios") || s.includes("safari")) return icon("smartphone");
  if (s.includes("android") || s.includes("mobile") || s.includes("chrome")) return icon("smartphone");
  if (s.includes("windows")) return icon("monitor");
  if (s.includes("mac") || s.includes("darwin")) return icon("laptop");
  if (s.includes("linux")) return icon("terminal");
  return icon("tablet");
}
function fmtDeviceDate(ts) {
  if (!ts) return "—";
  try { return new Date(ts * 1000).toLocaleString("uz-UZ", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }); }
  catch (e) { return new Date(ts * 1000).toLocaleString(); }
}
async function loadDevices() {
  const cur = $("deviceCurrent"), hist = $("deviceHistory");
  if (cur) cur.innerHTML = '<div class="dv-ico">' + icon("smartphone") + '</div><div class="dv-body"><div class="dv-name"><span class="spinner"></span> Yuklanmoqda...</div></div>';
  if (hist) hist.innerHTML = '<div class="side-empty"><span class="spinner"></span></div>';
  if (!token) return;
  try {
    const d = await api("/api/devices");
    const c = d.current || {};
    if (cur) {
      cur.innerHTML = '<div class="dv-ico">' + deviceIcon(c.device) + '</div>' +
        '<div class="dv-body"><div class="dv-name">' + esc(c.device || "Noma’lum qurilma") + '</div>' +
        '<div class="dv-sub">' + esc((c.ip || "IP noma’lum") + " · sessiya " + fmtDeviceDate(c.since)) + '</div></div>' +
        '<span class="dv-tag">Joriy</span>';
    }
    const rows = d.history || [];
    if (hist) {
      if (!rows.length) hist.innerHTML = '<div class="set-info">Kirish tarixi hozircha bo‘sh.</div>';
      else hist.innerHTML = rows.map((r, i) =>
        '<div class="device-row"><div class="dv-ico">' + deviceIcon(r.device) + '</div>' +
        '<div class="dv-body"><div class="dv-name">' + esc(r.device || "Noma’lum qurilma") + (i === 0 ? " · oxirgi kirish" : "") + '</div>' +
        '<div class="dv-sub">' + esc((r.ip || "IP noma’lum") + " · " + fmtDeviceDate(r.created_at)) + '</div></div></div>'
      ).join("");
    }
  } catch (e) {
    if (cur) cur.innerHTML = '<div class="dv-ico">' + icon("alert-triangle") + '</div><div class="dv-body"><div class="dv-name">Yuklab bo‘lmadi</div><div class="dv-sub">' + esc(e.message) + '</div></div>';
    if (hist) hist.innerHTML = "";
    if (e.status === 401) handleSessionExpired();
  }
}
async function clearDeviceHistory() {
  if (!await uiConfirm("Kirish tarixini tozalaysizmi?", { title: "Kirish tarixini tozalash", confirmLabel: "Tozalash", danger: true })) return;
  try {
    await api("/api/devices/clear", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    toast("Kirish tarixi tozalandi");
    loadDevices();
  } catch (e) { toast(e.message); }
}

/* --- saqlangan xabarlar --- */
async function openSavedMessages() {
  $("sideMenu").classList.add("hidden");
  if (!token) return;
  try {
    const d = await api("/api/saved/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (d && d.chat) {
      savedEnsured = true;
      upsertChat(d.chat);
      if (sidebarView !== "chats") switchSideTab("chats");
      openChat(d.chat);
    }
  } catch (e) { toast(e.message); }
}
if (!token && accounts.length) {
  token = accounts[accounts.length - 1].token;
  try { localStorage.setItem("tg_token", token); } catch (e) {}
}

function asset(u) {
  if (!u || typeof u !== "string") return u || "";
  if (!u.startsWith("/files/")) return u;
  if (!token) return u;
  return u + (u.includes("?") ? "&" : "?") + "token=" + encodeURIComponent(token);
}
function isGroupChat(c) { return !!(c && c.kind === "group"); }
function isChannelChat(c) { return !!(c && c.kind === "channel"); }
function isSavedChat(c) { return !!(c && c.kind === "saved"); }
function isSpaceChat(c) { return isGroupChat(c) || isChannelChat(c); }
function groupOf(c) { return (c && c.group) || {}; }
function chatTitle(c) {
  if (!c) return "Suhbat";
  if (isSavedChat(c)) return "Saqlangan xabarlar";
  if (isChannelChat(c)) return (c.group && c.group.title) || "Kanal";
  if (isGroupChat(c)) return (c.group && c.group.title) || "Guruh";
  return (c.peer && c.peer.name) || "Foydalanuvchi";
}
function savedAvatarSrc() {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80">' +
    '<defs><linearGradient id="sv" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3ee08f"/><stop offset="1" stop-color="#2b8fff"/></linearGradient></defs>' +
    '<rect width="80" height="80" fill="url(#sv)"/><path d="M40 16l6.4 13 14.3 2.1-10.3 10 2.4 14.3L40 48.7 27.2 55.4l2.4-14.3-10.3-10L33.6 29z" fill="#fff" opacity=".95"/>' +
    '<circle cx="62" cy="18" r="9" fill="rgba(255,255,255,.18)"/></svg>';
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
function chatAvatarSrc(c) {
  if (!c) return placeholderAvatar("?");
  if (isSavedChat(c)) return savedAvatarSrc();
  if (isSpaceChat(c)) {
    const g = groupOf(c);
    return g.avatar ? asset(g.avatar) : placeholderAvatar(g.title || (isChannelChat(c) ? "Kanal" : "Guruh"));
  }
  return avatarSrc(c.peer || {});
}
function latestSenderName(m) {
  if (!m) return "";
  if (m.sender_name) return m.sender_name;
  return senderName(m.sender);
}
const REACTIONS = ["👍", "❤️", "🔥", "😂", "😮", "😢", "🎉", "👏"];
const EMOJIS = ["😀","😁","😂","🤣","😊","😍","😘","😎","🤔","😅","😇","🙃","😉","😌","😢","😭","😤","😡","🥳","🤩","😴","🤗","🤫","😬","👍","👎","👏","🙏","👌","✌️","🤝","💪","❤️","🔥","✨","🎉","🎂","🌹","🌸","☀️","🌙","⭐","💯","✅","❌","⚡","💬","📌","📎","🎤","🎥","🖼","📞","🔔","🚀","🍕","☕","⚽","🎵","💤","🤯","😱","🥺","😋"];
const ICON = {
  reply: icon("reply"),
  copy: icon("copy"),
  forward: icon("forward"),
  pin: icon("pin"),
  saved: icon("bookmark"),
  edit: icon("pencil"),
  trash: icon("trash")
};

/* O'zimizning inline SVG animatsiyali stikerlar (standart stikerlar emas) */
const STICKERS = {
  sevgi: { name: "Sevgi", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><radialGradient id="stkHeartG" cx="35%" cy="30%" r="78%"><stop offset="0" stop-color="#ff96b6"/><stop offset=".55" stop-color="#ff3f6c"/><stop offset="1" stop-color="#c9184a"/></radialGradient></defs><g class="stk-pulse"><path d="M60 103C60 103 15 75 15 44c0-15 11-27 26-27 9 0 16 4 19 11 3-7 10-11 19-11 15 0 26 12 26 27 0 31-45 59-45 59z" fill="url(#stkHeartG)"/><path d="M34 37c5-7 13-10 21-8" fill="none" stroke="rgba(255,255,255,.6)" stroke-width="5" stroke-linecap="round"/></g><g class="stk-twinkle"><path d="M99 17l3.5 8.5L111 29l-8.5 3.5L99 41l-3.5-8.5L87 29l8.5-3.5z" fill="#ffd166"/></g><g class="stk-float" style="animation-delay:.4s"><circle cx="20" cy="86" r="4.5" fill="#ffb3c7"/></g><g class="stk-twinkle" style="animation-delay:.9s"><path d="M18 28l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="#ffd166"/></g></svg>` },
  olov: { name: "Olov", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g class="stk-flicker"><path d="M64 10c5 18-10 25-10 40 0-9-6-13-10-18-9 10-23 23-23 44 0 22 18 36 40 36s40-14 40-36c0-16-8-29-20-40 2 10-2 16-7 19 2-17-3-33-10-45z" fill="#ff7a00"/><path d="M62 56c3 8-4 13-4 20 0-5-4-7-6-10-4 6-9 11-9 20 0 10 8 18 19 18s19-8 19-18c0-12-9-21-19-30z" fill="#ffd23f"/><path d="M58 84c2 3 0 6 0 9 0-2-2-3-3-4-1 2-3 3-3 6 0 4 3 6 7 6s7-2 7-6c0-4-4-8-8-11z" fill="#fff3b0"/></g><g class="stk-float"><circle cx="20" cy="30" r="3" fill="#ffb703"/><circle cx="100" cy="40" r="2.5" fill="#ff9e00"/><circle cx="96" cy="18" r="2" fill="#ffd166"/></g></svg>` },
  yulduz: { name: "Yulduz", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="stkStarG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe58a"/><stop offset="1" stop-color="#ffb703"/></linearGradient></defs><g class="stk-twinkle"><path d="M60 12l13.5 29.5L106 45 80 67l7.5 32-27.5-17-27.5 17L40 67 14 45l32.5-3.5z" fill="url(#stkStarG)" stroke="#e08e00" stroke-width="3" stroke-linejoin="round"/><path d="M50 46c4-4 10-5 15-3" fill="none" stroke="rgba(255,255,255,.7)" stroke-width="4" stroke-linecap="round"/></g><g class="stk-orbit" style="transform-origin:60px 60px"><circle cx="60" cy="8" r="3.5" fill="#9be7ff"/><circle cx="108" cy="74" r="3" fill="#ffd6a5"/><circle cx="14" cy="70" r="2.5" fill="#c8b6ff"/></g></svg>` },
  tabrik: { name: "Tabrik", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g transform="rotate(-16 52 72)"><path d="M36 76l14-26 30 18-20 22z" fill="#5ad1ff"/><path d="M36 76l24 14-22 18z" fill="#ffd166"/><path d="M50 50l8-12 22 13-6 13z" fill="#ff5d8f"/></g><g class="stk-confetti" style="--dx:-30px;--d:0s"><rect x="62" y="34" width="7" height="7" rx="1.6" fill="#ff5d8f"/></g><g class="stk-confetti" style="--dx:-12px;--d:.25s"><circle cx="76" cy="30" r="3.6" fill="#ffd166"/></g><g class="stk-confetti" style="--dx:8px;--d:.5s"><rect x="84" y="28" width="7" height="7" rx="1.6" fill="#5ad1ff"/></g><g class="stk-confetti" style="--dx:24px;--d:.1s"><circle cx="92" cy="34" r="3.2" fill="#c8b6ff"/></g><g class="stk-confetti" style="--dx:36px;--d:.7s"><rect x="98" y="40" width="7" height="7" rx="1.6" fill="#7bf1a8"/></g><g class="stk-twinkle" style="animation-delay:.3s"><path d="M46 20l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="#ffd166"/></g></svg>` },
  zo_r: { name: "Zo‘r", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><radialGradient id="stkCoolG" cx="35%" cy="28%" r="80%"><stop offset="0" stop-color="#ffe98a"/><stop offset="1" stop-color="#ffb703"/></radialGradient></defs><g class="stk-breathe"><circle cx="60" cy="60" r="44" fill="url(#stkCoolG)" stroke="#e08e00" stroke-width="3"/><path d="M32 48h56v16c0 5-4 8-9 8H49c-9 0-17-8-17-17z" fill="#1b2632"/><path d="M32 52l12-5 18 5-18 5z" fill="#2b3b4d"/><path d="M30 46h10v5H30zM80 46h10v5H80z" fill="#1b2632"/><path d="M44 82c9 8 23 8 32 0" fill="none" stroke="#7a3e00" stroke-width="5" stroke-linecap="round"/></g><g class="stk-twinkle"><path d="M98 22l3 7.5 7.5 3-7.5 3-3 7.5-3-7.5-7.5-3 7.5-3z" fill="#fff3b0"/></g></svg>` },
  kulgi: { name: "Kulgi", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><radialGradient id="stkLaughG" cx="35%" cy="28%" r="80%"><stop offset="0" stop-color="#ffe98a"/><stop offset="1" stop-color="#ffb703"/></radialGradient></defs><g class="stk-pulse"><circle cx="60" cy="60" r="44" fill="url(#stkLaughG)" stroke="#e08e00" stroke-width="3"/><path d="M34 48c6-7 15-7 21 0M65 48c6-7 15-7 21 0" fill="none" stroke="#5c3100" stroke-width="5" stroke-linecap="round"/><path d="M36 66c6 18 42 18 48 0z" fill="#5c2a00"/><path d="M46 82c8 5 20 5 28 0-6 8-22 8-28 0z" fill="#ff6b81"/></g><g class="stk-flicker"><path d="M20 34c-4 6-4 12 0 18" fill="none" stroke="#9be7ff" stroke-width="4" stroke-linecap="round"/><path d="M100 34c4 6 4 12 0 18" fill="none" stroke="#9be7ff" stroke-width="4" stroke-linecap="round"/></g></svg>` },
  raketa: { name: "Raketa", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="stkRocketG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eef5fc"/><stop offset="1" stop-color="#9fb8d1"/></linearGradient></defs><g transform="rotate(28 60 60)"><g class="stk-float"><path d="M60 12c14 12 20 30 20 48l-8 10H48l-8-10c0-18 6-36 20-48z" fill="url(#stkRocketG)" stroke="#6f8ca8" stroke-width="2.5"/><circle cx="60" cy="48" r="9" fill="#5ad1ff" stroke="#2b6f96" stroke-width="3"/><path d="M48 68l-14 16 16-4zM72 68l14 16-16-4z" fill="#ff5d8f"/><path d="M52 78h16l-3 8H55z" fill="#475f78"/></g><g class="stk-bar" style="--d:0s;transform-origin:60px 105px"><rect x="55" y="86" width="10" height="22" rx="5" fill="#ffb703"/></g><g class="stk-bar" style="--d:.2s;transform-origin:60px 105px"><rect x="42" y="90" width="7" height="16" rx="3.5" fill="#ff7a00"/></g></g><g class="stk-twinkle"><circle cx="24" cy="28" r="2.6" fill="#9be7ff"/><circle cx="98" cy="26" r="2.2" fill="#ffd166"/><circle cx="104" cy="86" r="2.6" fill="#c8b6ff"/></g></svg>` },
  salom: { name: "Salom", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g class="stk-wave" style="transform-origin:60px 96px"><path d="M44 92V52c0-5 7-5 7 0v12-22c0-5 7-5 7 0v20-26c0-5 7-5 7 0v26-18c0-5 7-5 7 0v20-10c0-5 7-5 7 0v24c0 18-10 28-24 28-13 0-22-8-22-22V62c0-5 7-5 7 0v12z" fill="#ffcf99" stroke="#d9954f" stroke-width="3" stroke-linejoin="round"/><path d="M52 92c6 4 14 4 20 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".55"/></g><g class="stk-flicker"><path d="M22 44c-6 6-8 12-6 20M98 40c7 6 9 13 7 21" fill="none" stroke="#9be7ff" stroke-width="4" stroke-linecap="round"/></g></svg>` },
  sovga: { name: "Sovg‘a", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g class="stk-bounce"><rect x="28" y="56" width="64" height="44" rx="9" fill="#5ad1ff" stroke="#2388b8" stroke-width="3"/><rect x="24" y="45" width="72" height="17" rx="7" fill="#ff6b9d" stroke="#c2376a" stroke-width="3"/><path d="M55 45h10v55H55z" fill="#ffe066"/><path d="M60 45c-11-17-29-9-24 4 4 8 17 3 24-4zm0 0c11-17 29-9 24 4-4 8-17 3-24-4z" fill="none" stroke="#ffe066" stroke-width="6" stroke-linecap="round"/></g><g class="stk-twinkle"><path d="M99 22l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="#ffd166"/></g><circle class="stk-float" cx="20" cy="30" r="3.5" fill="#9be7ff"/></svg>` },
  quyosh: { name: "Quyosh", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><radialGradient id="stkSunG" cx="38%" cy="34%" r="72%"><stop offset="0" stop-color="#fff3a6"/><stop offset=".6" stop-color="#ffc233"/><stop offset="1" stop-color="#ff8a00"/></radialGradient></defs><g class="stk-orbit" style="transform-origin:60px 60px"><g stroke="#ffb703" stroke-width="5" stroke-linecap="round"><path d="M60 8v12M60 100v12M8 60h12M100 60h12M23 23l9 9M88 88l9 9M97 23l-9 9M32 88l-9 9"/></g></g><g class="stk-glow"><circle cx="60" cy="60" r="27" fill="url(#stkSunG)" stroke="#e08e00" stroke-width="2.5"/></g><path d="M48 57c3-3 7-3 10 0M62 57c3-3 7-3 10 0" fill="none" stroke="#7a3e00" stroke-width="3.5" stroke-linecap="round"/><path d="M50 68c6 7 14 7 20 0" fill="none" stroke="#7a3e00" stroke-width="3.5" stroke-linecap="round"/></svg>` },
  oy: { name: "Oy", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="stkMoonG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6c9"/><stop offset="1" stop-color="#ffd166"/></linearGradient></defs><g class="stk-float"><path d="M75 18a44 44 0 1 0 26 74A37 37 0 0 1 75 18z" fill="url(#stkMoonG)" stroke="#d9a520" stroke-width="3" stroke-linejoin="round"/><circle cx="52" cy="60" r="4" fill="#e8c35a" opacity=".7"/><circle cx="64" cy="80" r="5.5" fill="#e8c35a" opacity=".55"/><circle cx="43" cy="78" r="2.8" fill="#e8c35a" opacity=".6"/></g><g class="stk-twinkle"><path d="M92 24l3 7.5 7.5 3-7.5 3-3 7.5-3-7.5-7.5-3 7.5-3z" fill="#9be7ff"/></g><circle class="stk-float" style="animation-delay:.5s" cx="101" cy="64" r="3" fill="#ffd6a5"/><circle class="stk-twinkle" style="animation-delay:.8s" cx="22" cy="30" r="2.5" fill="#c8b6ff"/></svg>` },
  kamalak: { name: "Kamalak", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g fill="none" stroke-width="8" stroke-linecap="round"><path class="stk-dash" d="M18 92a42 42 0 0 1 84 0" stroke="#ff5d8f"/><path class="stk-dash" style="animation-delay:.15s" d="M28 92a32 32 0 0 1 64 0" stroke="#ffb703"/><path class="stk-dash" style="animation-delay:.3s" d="M38 92a22 22 0 0 1 44 0" stroke="#35d0ff"/><path class="stk-dash" style="animation-delay:.45s" d="M48 92a12 12 0 0 1 24 0" stroke="#7c5cff"/></g><g class="stk-float"><ellipse cx="20" cy="98" rx="13" ry="9" fill="#eef6ff"/><ellipse cx="100" cy="98" rx="13" ry="9" fill="#eef6ff"/><ellipse cx="26" cy="96" rx="8" ry="6" fill="#eef6ff"/><ellipse cx="94" cy="96" rx="8" ry="6" fill="#eef6ff"/></g><g class="stk-twinkle"><path d="M97 24l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="#ffe066"/></g></svg>` },
  mushuk: { name: "Mushuk", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g class="stk-wiggle"><path d="M30 44 26 20l22 12zM90 44l4-24-22 12z" fill="#ffb26b" stroke="#c97a34" stroke-width="3" stroke-linejoin="round"/><ellipse cx="60" cy="66" rx="38" ry="34" fill="#ffd6a5" stroke="#c97a34" stroke-width="3"/><path d="M40 56c3-4 8-4 11 0" fill="none" stroke="#5c3517" stroke-width="4" stroke-linecap="round"/><g class="stk-blink"><ellipse cx="76" cy="56" rx="5" ry="6" fill="#5c3517"/></g><path d="M55 68l5 4 5-4z" fill="#ff7a9c"/><path d="M60 72c0 7-6 10-11 8M60 72c0 7 6 10 11 8" fill="none" stroke="#5c3517" stroke-width="3" stroke-linecap="round"/><path d="M18 66h16M18 76h14M86 66h16M88 76h14" stroke="#c97a34" stroke-width="2.5" stroke-linecap="round"/></g><g class="stk-twinkle"><path d="M100 22l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="#ffd166"/></g></svg>` },
  kofe: { name: "Kofe", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g class="stk-steam" style="--d:0s"><path d="M46 36c-6-7 6-11 0-19" fill="none" stroke="#cfe3ff" stroke-width="4" stroke-linecap="round"/></g><g class="stk-steam" style="--d:.6s"><path d="M60 34c-6-7 6-11 0-19" fill="none" stroke="#cfe3ff" stroke-width="4" stroke-linecap="round"/></g><g class="stk-steam" style="--d:1.1s"><path d="M74 36c-6-7 6-11 0-19" fill="none" stroke="#cfe3ff" stroke-width="4" stroke-linecap="round"/></g><g class="stk-breathe"><path d="M28 48h56v18c0 17-12 28-28 28S28 83 28 66z" fill="#f7f1ff" stroke="#8c6fd6" stroke-width="3"/><path d="M84 54h6c10 0 14 24-2 27" fill="none" stroke="#8c6fd6" stroke-width="6" stroke-linecap="round"/><path d="M32 56h48v8c0 2-2 3-4 3H36c-2 0-4-1-4-3z" fill="#6b3f2a"/><ellipse cx="60" cy="96" rx="34" ry="6" fill="rgba(0,0,0,.25)"/></g><g class="stk-twinkle"><path d="M98 26l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="#ffd166"/></g></svg>` },
  musiqa: { name: "Musiqa", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="stkNoteG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8fd4ff"/><stop offset="1" stop-color="#7c5cff"/></linearGradient></defs><g class="stk-note"><path d="M52 84V30l34-8v50" fill="none" stroke="#ffd166" stroke-width="6" stroke-linejoin="round"/><path d="M52 42l34-8" stroke="#ffd166" stroke-width="6"/><ellipse cx="42" cy="84" rx="14" ry="10" fill="url(#stkNoteG)" stroke="#3a2fb8" stroke-width="2.5"/><ellipse cx="76" cy="72" rx="14" ry="10" fill="url(#stkNoteG)" stroke="#3a2fb8" stroke-width="2.5"/></g><g class="stk-note" style="animation-delay:.45s"><path d="M88 52V28l18-4v22" fill="none" stroke="#ff8fb8" stroke-width="4.5" stroke-linejoin="round"/><ellipse cx="83" cy="52" rx="8" ry="6" fill="#ff8fb8"/><ellipse cx="101" cy="46" rx="8" ry="6" fill="#ff8fb8"/></g><g class="stk-twinkle"><circle cx="22" cy="34" r="3" fill="#9be7ff"/><circle cx="26" cy="92" r="2.5" fill="#ffd166"/></g></svg>` },
  gul: { name: "Gul", svg: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M60 78v28" stroke="#2fb874" stroke-width="6" stroke-linecap="round"/><path d="M60 92c-14 0-20-8-20-16 10 0 18 4 20 16zM60 98c13 0 19-7 19-14-9 0-16 3-19 14z" fill="#3ee08f" stroke="#1f8a57" stroke-width="2.5"/><g class="stk-bloom"><g fill="#ff7aa8" stroke="#c9376e" stroke-width="2.5"><ellipse cx="60" cy="30" rx="12" ry="18"/><ellipse cx="88" cy="48" rx="12" ry="18" transform="rotate(60 88 48)"/><ellipse cx="88" cy="78" rx="12" ry="18" transform="rotate(125 88 78)"/><ellipse cx="60" cy="92" rx="12" ry="18"/><ellipse cx="32" cy="78" rx="12" ry="18" transform="rotate(-125 32 78)"/><ellipse cx="32" cy="48" rx="12" ry="18" transform="rotate(-60 32 48)"/></g><circle cx="60" cy="62" r="16" fill="#ffd166" stroke="#e08e00" stroke-width="2.5"/><circle cx="54" cy="58" r="2.5" fill="#e08e00"/><circle cx="66" cy="58" r="2.5" fill="#e08e00"/><circle cx="60" cy="68" r="2.5" fill="#e08e00"/></g><g class="stk-twinkle"><path d="M99 20l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="#ffe066"/></g></svg>` }
};
function stickerHTML(id) {
  const s = STICKERS[id];
  if (s) return s.svg;
  return '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><circle cx="60" cy="60" r="42" fill="#2b5278"/><path d="M60 26l8.5 25.5L94 60l-25.5 8.5L60 94l-8.5-25.5L26 60l25.5-8.5z" fill="#cfe6fb"/><circle cx="60" cy="60" r="10" fill="#7c5cff"/></svg>';
}
function switchPickerTab(tab) {
  const st = tab === "sticker";
  $("tabEmoji").classList.toggle("active", !st);
  $("tabSticker").classList.toggle("active", st);
  $("emojiGrid").classList.toggle("hidden", st);
  $("stickerGrid").classList.toggle("hidden", !st);
}
function sendSticker(id) {
  if (!currentChat) { toast("Avval suhbatni tanlang"); return; }
  if (!canPostCurrent()) { toast("Kanaldagi postlarni faqat kanal egasi yubora oladi"); return; }
  if (!STICKERS[id]) return;
  const payload = { type: "message", chat_id: currentChat.id, msg_type: "sticker", content: id };
  if (replyTo) payload.reply_to = replyTo.id;
  if (!sendWS(payload)) { toast("Ulanish yo‘q"); return; }
  cancelReply();
  $("emojiPanel").classList.add("hidden");
  $("emojiBtn").classList.remove("open");
}

function cssEsc(s) { return (window.CSS && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/["\\]/g, "\\$&"); }
function saveDrafts() { try { localStorage.setItem("tg_drafts", JSON.stringify(drafts)); } catch (e) {} }

function toast(msg, ms = 2600) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove("show"), ms);
}

async function api(path, opts = {}) {
  const headers = Object.assign({}, opts.headers || {});
  if (token && !path.startsWith("/api/auth/")) headers["X-Token"] = token;
  const r = await fetch(path, Object.assign({}, opts, { headers }));
  let data = {};
  try { data = await r.json(); } catch (e) {}
  if (!r.ok) {
    const err = new Error(data.detail || "Xatolik yuz berdi");
    err.status = r.status;
    throw err;
  }
  return data;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function fmtTime(ts) { const d = new Date(ts * 1000); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
function dayKey(ts) { const d = new Date(ts * 1000); return d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate(); }
function dayLabel(ts) {
  const today = new Date(), yest = new Date(); yest.setDate(today.getDate() - 1);
  if (dayKey(ts) === dayKey(today.getTime() / 1000)) return "Bugun";
  if (dayKey(ts) === dayKey(yest.getTime() / 1000)) return "Kecha";
  return new Date(ts * 1000).toLocaleDateString("uz-UZ", { day: "numeric", month: "long", year: "numeric" });
}
function shortTime(ts) {
  if (!ts) return "";
  const d = new Date(ts * 1000), now = new Date();
  if (dayKey(ts) === dayKey(now.getTime() / 1000)) return fmtTime(ts);
  return String(d.getDate()).padStart(2, "0") + "." + String(d.getMonth() + 1).padStart(2, "0");
}
function initials(name) { return (name || "?").trim().charAt(0).toUpperCase() || "?"; }
function fmtDur(sec) { sec = Math.max(0, Math.floor(sec)); return String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0"); }

const AV_PALETTES = [
  ["#4a8ad0", "#264a73"], ["#7666e6", "#3a2f8f"], ["#2fb3b0", "#166b76"],
  ["#d1689b", "#7d2f60"], ["#d2903f", "#8a4f1c"], ["#4fae76", "#256341"],
  ["#5b86e0", "#2a4a8a"], ["#c96161", "#7a2f2f"]
];
function hashName(s) {
  let h = 0;
  s = String(s || "?");
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
function placeholderAvatar(name, color) {
  const ch = esc(initials(name));
  const pal = AV_PALETTES[hashName(name || "?") % AV_PALETTES.length];
  const c1 = color || pal[0], c2 = pal[1];
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs>' +
    '<rect width="80" height="80" fill="url(#g)"/>' +
    '<circle cx="64" cy="12" r="24" fill="rgba(255,255,255,0.08)"/>' +
    '<text x="40" y="41" fill="#eef5fc" font-size="34" font-weight="700" font-family="sans-serif" text-anchor="middle" dominant-baseline="central">' + ch + "</text></svg>";
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
function setAvatar(el, user) {
  if (!el) return;
  const name = user ? (user.name || "?") : "?";
  const ph = placeholderAvatar(name);
  el.onerror = () => { el.onerror = null; el.src = ph; };
  if (user && user.avatar) el.src = asset(user.avatar);
  else { el.onerror = null; el.src = ph; }
}
function cacheUser(u) { if (u && u.id) usersCache.set(u.id, u); }

