# -*- coding: utf-8 -*-
"""Kontaktlar: ro'yxat, qo'shish (id yoki telefon), o'chirish."""
from starlette.requests import Request
from starlette.responses import JSONResponse

from ..core.hub import hub
from ..core.security import (
    get_user_by_token, json_err, normalize_phone, public_user, request_token, valid_phone,
)
from ..db import db_all, db_exec, db_one, now
from ..services.domain import chat_id_for


def contact_pub(u: dict, owner_id: str) -> dict:
    d = public_user(u, include_phone=True)
    d["name"] = u["name"] if u.get("name") else ("+" + (u.get("phone") or ""))
    d["online"] = hub.is_online(u["id"])
    d["chat_id"] = chat_id_for(owner_id, u["id"])
    return d


async def list_contacts(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    rows = db_all(
        "SELECT u.* FROM contacts c JOIN users u ON u.id = c.contact_id "
        "WHERE c.owner_id = ? ORDER BY COALESCE(NULLIF(u.name, ''), u.phone) COLLATE NOCASE",
        (user["id"],),
    )
    return JSONResponse({"contacts": [contact_pub(r, user["id"]) for r in rows]})


async def add_contact(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    try:
        body = await request.json()
    except Exception:
        return json_err("So‘rov noto‘g‘ri")
    if not isinstance(body, dict):
        return json_err("So‘rov noto‘g‘ri")

    target = None
    uid = str(body.get("user_id") or "").strip()
    if uid:
        target = db_one("SELECT * FROM users WHERE id = ?", (uid,))
        if not target:
            return json_err("Foydalanuvchi topilmadi", 404)
    else:
        phone = normalize_phone(body.get("phone"))
        if not valid_phone(phone):
            return json_err("Telefon raqamni to‘g‘ri kiriting (masalan: +998 90 123 45 67)")
        target = db_one("SELECT * FROM users WHERE phone = ?", (phone,))
        if not target:
            # Maxfiylik: ro'yxatdan o'tganlik fakti oshkor qilinmaydi
            return json_err("Bu raqam bo‘yicha foydalanuvchi topilmadi", 404)

    if target["id"] == user["id"]:
        return json_err("O‘zingizni kontaktga qo‘sha olmaysiz")

    db_exec(
        "INSERT OR IGNORE INTO contacts(owner_id, contact_id, created_at) VALUES (?,?,?)",
        (user["id"], target["id"], now()),
    )
    return JSONResponse({"contact": contact_pub(target, user["id"]), "added": True})


async def remove_contact(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    try:
        body = await request.json()
    except Exception:
        return json_err("So‘rov noto‘g‘ri")
    if not isinstance(body, dict):
        return json_err("So‘rov noto‘g‘ri")
    uid = str(body.get("user_id") or "").strip()
    if not uid:
        return json_err("Foydalanuvchi noto‘g‘ri")
    db_exec("DELETE FROM contacts WHERE owner_id = ? AND contact_id = ?", (user["id"], uid))
    return JSONResponse({"ok": True, "user_id": uid})
