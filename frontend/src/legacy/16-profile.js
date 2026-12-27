/* ======================= PROFIL ======================= */
let profileFile = null;
let profileSetup = false;

function openProfile(opts) {
  const o = opts || {};
  profileSetup = !!o.setup;
  profileFile = null;
  $("profileTitle").textContent = profileSetup ? "Profilni to‘ldiring" : "Profil";
  $("profileName").value = me ? (me.name_set ? me.name : "") : "";
  setAvatar($("profileAvatar"), me);
  $("profileError").textContent = "";
  $("profileProg").classList.add("hidden");
  $("profileCancelBtn").style.display = profileSetup ? "none" : "";
  $("profileModal").classList.remove("hidden");
  setTimeout(() => $("profileName").focus(), 150);
}

function closeProfile() {
  if (profileSetup) { toast("Davom etish uchun ismingizni kiriting"); return; }
  $("profileModal").classList.add("hidden");
}

$("avatarInput").addEventListener("change", e => {
  const f = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!f) return;
  if (!f.type.startsWith("image/")) { $("profileError").textContent = "Faqat rasm tanlang"; return; }
  profileFile = f;
  const rd = new FileReader();
  rd.onload = ev => { $("profileAvatar").src = ev.target.result; };
  rd.readAsDataURL(f);
});

$("profileName").addEventListener("keydown", e => { if (e.key === "Enter") saveProfile(); });

async function saveProfile() {
  const name = $("profileName").value.trim();
  if (!name) { $("profileError").textContent = "Ismni kiriting"; return; }
  const btn = $("saveProfileBtn");
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';
  $("profileError").textContent = "";
  const prog = $("profileProg");
  prog.classList.remove("hidden");
  prog.querySelector("i").style.width = "40%";
  try {
    const fd = new FormData();
    fd.append("name", name);
    if (profileFile) fd.append("avatar", profileFile);
    const r = await fetch("/api/profile", { method: "POST", body: fd, headers: { "X-Token": token } });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.detail || "Saqlashda xatolik");
    me = data.user;
    cacheUser(me);
    syncCurrentAccount();
    renderAccountButton();
    prog.querySelector("i").style.width = "100%";
    profileSetup = false;
    setTimeout(() => $("profileModal").classList.add("hidden"), 250);
    toast("Profil saqlandi");
  } catch (e) {
    $("profileError").textContent = e.message;
    prog.classList.add("hidden");
  } finally {
    btn.disabled = false; btn.textContent = "Saqlash";
  }
}

