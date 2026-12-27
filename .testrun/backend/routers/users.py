# -*- coding: utf-8 -*-
"""Profil, sozlamalar, qurilmalar tarixi va kontaktlar ichidan qidiruv."""
import uuid
from pathlib import Path

from starlette.datastructures import UploadFile
from starlette.requests import Request
from starlette.responses import JSONResponse

from ..core import config
from ..core.config import ALLOWED_EXT, AVATAR_DIR, BLOCKED_EXT, MAX_AVATAR_SIZE, TOKEN_TTL
from ..core.hub import hub
from ..core.rate_limit import client_ip
from ..core.security import (
    esc_like, get_user_by_token, image_magic_ok, json_err, normalize_phone, public_user,
    request_token,
)
from ..db import db_all, db_exec, db_one, now
from ..services.domain import who_can_see
from ..services.settings import describe_ua, record_login, save_user_settings, user_settings
from .contacts import contact_pub
from .uploads import read_form


async def update_profile(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    form = await read_form(request)
    if form is None:
        return json_err("So‘rov noto‘g‘ri")

    name = form.get("name")
    avatar = form.get("avatar")

    if isinstance(name, str):
        new_name = " ".join(name.strip().split())[:41]
        if new_name:
            if len(new_name) > 40:
                return json_err("Ism 40 ta belgidan uzun bo‘lmasin")
            db_exec("UPDATE users SET name = ? WHERE id = ?", (new_name, user["id"]))

    if isinstance(avatar, UploadFile) and avatar.filename:
        ext = Path(avatar.filename).suffix.lower()
        if ext in BLOCKED_EXT or ext not in ALLOWED_EXT["image"]:
            return json_err("Faqat rasm fayli yuklash mumkin")
        data = await avatar.read(MAX_AVATAR_SIZE + 1)
        await avatar.close()
        if not data:
            return json_err("Fayl bo‘sh")
        if len(data) > MAX_AVATAR_SIZE:
            return json_err("Rasm 8 MB dan katta bo‘lmasin")
        # Rasm sarlavhasini tekshirish (haqiqiy rasm ekaniga ishonch hosil qilish)
        if not image_magic_ok(ext, data):
            return json_err("Fayl haqiqiy rasm emas")
        fname = "av_" + uuid.uuid4().hex + ext
        (AVATAR_DIR / fname).write_bytes(data)
        db_exec("UPDATE users SET avatar = ? WHERE id = ?", ("/files/avatars/" + fname, user["id"]))

    updated = db_one("SELECT * FROM users WHERE id = ?", (user["id"],))
    if not updated["name"]:
        return json_err("Ismni kiriting")
    audience = who_can_see(user["id"]) | {user["id"]}
    await hub.send_many(audience, {"type": "profile", "user": public_user(updated)})
    return JSONResponse({"user": public_user(updated, include_phone=True)})


async def get_settings(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    return JSONResponse({"settings": user_settings(user["id"])})


async def update_settings(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    try:
        body = await request.json()
    except Exception:
        return json_err("So‘rov noto‘g‘ri")
    if not isinstance(body, dict):
        return json_err("So‘rov noto‘g‘ri")
    cur = save_user_settings(user["id"], body)
    await hub.send(user["id"], {"type": "settings", "settings": cur})
    return JSONResponse({"settings": cur})


async def list_devices(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    ua = request.headers.get("user-agent") or ""
    exp = user.get("token_expires") or 0
    current = {
        "device": describe_ua(ua),
        "ip": client_ip(request),
        "since": max(0, exp - TOKEN_TTL),
        "expires_at": exp,
        "current": True,
    }
    rows = db_all(
        "SELECT ip, ua, created_at FROM login_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 15",
        (user["id"],),
    )
    history = [
        {"device": describe_ua(r["ua"]), "ip": r["ip"] or "", "created_at": r["created_at"]}
        for r in rows
    ]
    return JSONResponse({"current": current, "history": history})


async def clear_devices_history(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    db_exec("DELETE FROM login_events WHERE user_id = ?", (user["id"],))
    return JSONResponse({"ok": True})


async def search_users(request: Request):
    """Maxfiylik: faqat o'z kontaktlari ichidan qidiradi. Boshqa foydalanuvchilar ko'rinmaydi."""
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    q = (request.query_params.get("q") or "").strip()[:80]
    if not q:
        return JSONResponse({"users": []})
    pattern = "%" + esc_like(q) + "%"
    digits = normalize_phone(q)
    rows = db_all(
        "SELECT u.* FROM contacts c JOIN users u ON u.id = c.contact_id "
        "WHERE c.owner_id = ? AND (u.name LIKE ? ESCAPE '\\' COLLATE NOCASE OR u.phone LIKE ? ESCAPE '\\') "
        "ORDER BY COALESCE(NULLIF(u.name, ''), u.phone) COLLATE NOCASE LIMIT 30",
        (user["id"], pattern, "%" + digits + "%" if digits else pattern),
    )
    return JSONResponse({"users": [contact_pub(r, user["id"]) for r in rows]})
