/* ============================================================
   PREMIUM ICON SYSTEM — yagona outline SVG (Lucide uslubi)
   24x24, stroke-width 1.75, round cap/join. Barcha ikonlar shu
   yerdan `icon(name)` yoki `<span data-ico="name">` orqali olinadi.
   ============================================================ */

function icoMarkup(name: string): string {
  switch (name) {
    /* navigatsiya */
    case "send":
    case "plane":
      return '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>';
    case "arrow-up":
      return '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>';
    case "arrow-down":
      return '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>';
    case "arrow-left":
      return '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>';
    case "arrow-right":
      return '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>';
    case "chevron-left":
      return '<path d="m15 18-6-6 6-6"/>';
    case "chevron-right":
      return '<path d="m9 18 6-6-6-6"/>';
    case "chevron-down":
      return '<path d="m6 9 6 6 6-6"/>';
    case "chevron-up":
      return '<path d="m18 15-6-6-6 6"/>';
    case "corner-down-left":
      return '<path d="M20 4v7a4 4 0 0 1-4 4H4"/><path d="m9 10-5 5 5 5"/>';
    case "maximize":
      return '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>';

    /* holat / belgilar */
    case "circle":
      return '<circle cx="12" cy="12" r="4"/>';
    case "check":
      return '<path d="M20 6 9 17l-5-5"/>';
    case "check-check":
      return '<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>';
    case "clock":
      return '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>';
    case "x":
      return '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>';
    case "plus":
      return '<path d="M5 12h14"/><path d="M12 5v14"/>';
    case "minus":
      return '<path d="M5 12h14"/>';
    case "search":
      return '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>';
    case "menu":
      return '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>';
    case "info":
      return '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>';
    case "alert-triangle":
      return '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>';
    case "alert-circle":
      return '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>';
    case "settings":
      return '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>';
    case "moon":
      return '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>';
    case "sun":
      return '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>';
    case "volume-2":
      return '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>';
    case "volume-x":
      return '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/>';
    case "bell":
      return '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>';
    case "lock":
      return '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>';
    case "shield":
      return '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>';
    case "shield-check":
      return '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>';
    case "zap":
      return '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>';
    case "sparkles":
      return '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/><path d="M5 3v4"/><path d="M19 17v4"/><path d="M3 5h4"/><path d="M17 19h4"/>';
    case "power":
      return '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>';

    /* xabarlar amallari */
    case "message-circle":
      return '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"/>';
    case "message-plus":
      return '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"/><path d="M8.5 11.5h7"/><path d="M12 8v7"/>';
    case "reply":
      return '<path d="M20 18v-2a4 4 0 0 0-4-4H4"/><path d="m9 17-5-5 5-5"/>';
    case "forward":
      return '<path d="M4 18v-2a4 4 0 0 1 4-4h12"/><path d="m15 7 5 5-5 5"/>';
    case "copy":
      return '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>';
    case "bookmark":
      return '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>';
    case "pin":
      return '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>';
    case "pencil":
      return '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>';
    case "trash":
      return '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>';
    case "star":
      return '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>';
    case "layers":
      return '<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>';
    case "folder":
      return '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>';
    case "archive":
      return '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>';

    /* odamlar / aloqa */
    case "users":
      return '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>';
    case "user":
      return '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>';
    case "user-plus":
      return '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/>';
    case "megaphone":
      return '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>';
    case "phone":
      return '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>';
    case "phone-off":
      return '<path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.66A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91"/><path d="m2 2 20 20"/>';
    case "mic":
      return '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>';
    case "mic-off":
      return '<path d="m2 2 20 20"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><path d="M19 10v2a7 7 0 0 1-.54 2.69"/><path d="M12 19v3"/><path d="M5 10v2a7 7 0 0 0 11.31 5.42"/>';
    case "video":
      return '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>';
    case "video-off":
      return '<path d="M10.66 6H14a2 2 0 0 1 2 2v2.5l5.248-3.062A.5.5 0 0 1 22 7.87v8.196"/><path d="M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2"/><path d="m2 2 20 20"/>';
    case "camera":
      return '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>';
    case "image":
      return '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>';
    case "paperclip":
      return '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>';
    case "smile":
      return '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01"/><path d="M15 9h.01"/>';
    case "play":
      return '<path d="m6 3 14 9-14 9V3z"/>';
    case "pause":
      return '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>';
    case "link":
      return '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>';
    case "log-out":
      return '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>';

    /* tizim / qurilmalar / ma'lumot */
    case "refresh-cw":
      return '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>';
    case "refresh-ccw":
      return '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>';
    case "database":
      return '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>';
    case "hard-drive":
      return '<path d="M22 12H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><path d="M6 16h.01"/><path d="M10 16h.01"/>';
    case "smartphone":
      return '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>';
    case "tablet":
      return '<rect width="16" height="20" x="4" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>';
    case "monitor":
      return '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>';
    case "laptop":
      return '<path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/>';
    case "terminal":
      return '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>';
    case "cpu":
      return '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>';

    default:
      return '<circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><path d="M12 16h.01"/>';
  }
}

function icon(name: string, cls?: string): string {
  const extra = cls ? " " + String(cls).replace(/[^A-Za-z0-9_ -]/g, "") : "";
  return '<svg class="ico' + extra + '" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + icoMarkup(name) + "</svg>";
}

function hydrateIcons(root?: ParentNode | Document): void {
  const scope: ParentNode = (root as ParentNode) || document;
  const nodes = scope.querySelectorAll ? scope.querySelectorAll("[data-ico]") : [];
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i] as HTMLElement;
    if (el.getAttribute("data-ico-ready") === "1") continue;
    const name = el.getAttribute("data-ico") || "";
    if (!name) continue;
    const extraClass = el.getAttribute("data-ico-class") || "";
    if (el.classList && el.classList.contains("ico") && !extraClass) {
      /* <span class="ico" data-ico="..."> — to‘g‘ridan-to‘g‘ri svg.ico bilan almashtiramiz
         (ichma-ich .ico bo‘lmasligi va eski CSS selektorlari ishlashi uchun). */
      el.outerHTML = icon(name);
      continue;
    }
    el.innerHTML = icon(name, extraClass);
    el.setAttribute("data-ico-ready", "1");
  }
}

/* Premium tasdiq modali — native confirm() o'rniga */
function uiConfirm(message: string, opts?: { title?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean; icon?: string }): Promise<boolean> {
  const o = opts || {};
  return new Promise<boolean>(resolve => {
    const old = document.getElementById("uiConfirm");
    if (old) old.remove();
    const danger = !!o.danger;
    const wrap = document.createElement("div");
    wrap.id = "uiConfirm";
    wrap.className = "overlay ui-confirm-overlay";
    wrap.setAttribute("role", "alertdialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-labelledby", "uiConfirmTitle");
    wrap.setAttribute("aria-describedby", "uiConfirmMsg");
    wrap.innerHTML =
      '<div class="modal ui-confirm' + (danger ? " danger" : "") + '">' +
        '<div class="uc-ico">' + icon(o.icon || (danger ? "alert-triangle" : "info")) + "</div>" +
        '<h2 id="uiConfirmTitle">' + esc(o.title || "Tasdiqlaysizmi?") + "</h2>" +
        '<p id="uiConfirmMsg" class="modal-lead">' + esc(message || "") + "</p>" +
        '<div class="m-actions">' +
          '<button type="button" class="btn-cancel" data-uc="cancel">' + esc(o.cancelLabel || "Bekor qilish") + "</button>" +
          '<button type="button" class="btn-save' + (danger ? " danger" : "") + '" data-uc="ok">' + esc(o.confirmLabel || "Tasdiqlash") + "</button>" +
        "</div>" +
      "</div>";
    document.body.appendChild(wrap);
    let done = false;
    function close(val: boolean) {
      if (done) return;
      done = true;
      document.removeEventListener("keydown", onKey, true);
      wrap.remove();
      resolve(val);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") { e.preventDefault(); close(false); }
      else if (e.key === "Enter") { e.preventDefault(); close(true); }
    }
    wrap.addEventListener("click", e => {
      const t = e.target as HTMLElement;
      if (t === wrap) { close(false); return; }
      const btn = t.closest ? (t.closest("[data-uc]") as HTMLElement | null) : null;
      if (!btn) return;
      close(btn.getAttribute("data-uc") === "ok");
    });
    document.addEventListener("keydown", onKey, true);
    setTimeout(() => {
      try {
        const focusEl = wrap.querySelector(danger ? '[data-uc="cancel"]' : '[data-uc="ok"]') as HTMLElement | null;
        if (focusEl) focusEl.focus();
      } catch (e) {}
    }, 30);
  });
}
