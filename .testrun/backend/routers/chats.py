# -*- coding: utf-8 -*-
"""Shaxsiy suhbatlar: ochish, ro'yxat va xabarlar tarixi."""
from starlette.requests import Request
from starlette.responses import JSONResponse

from ..core.config import REACTIONS
from ..core.hub import hub
from ..core.security import get_user_by_token, json_err, request_token
from ..db import db_all, db_exec, db_one, now
from ..services.domain import chat_id_for, chat_payload, chat_pins, is_member, serialize_message


async def open_chat(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    try:
        body = await request.json()
    except Exception:
        return json_err("So‘rov noto‘g‘ri")
    if not isinstance(body, dict):
        return json_err("So‘rov noto‘g‘ri")
    target_id = str(body.get("user_id") or "")
    if not target_id or target_id == user["id"]:
        return json_err("Foydalanuvchi noto‘g‘ri")
    target = db_one("SELECT * FROM users WHERE id = ?", (target_id,))
    if not target:
        return json_err("Foydalanuvchi topilmadi", 404)

    cid = chat_id_for(user["id"], target["id"])
    existing_chat = db_one("SELECT * FROM chats WHERE id = ?", (cid,))
    if not existing_chat:
        # Maxfiylik: kontaktga saqlanmagan odam bilan yangi suhbat ochib bo'lmaydi
        if not db_one("SELECT 1 AS x FROM contacts WHERE owner_id = ? AND contact_id = ?", (user["id"], target["id"])):
            return json_err("Avval foydalanuvchini kontaktga qo‘shing", 403)
        t = now()
        db_exec("INSERT INTO chats(id, created_at, kind) VALUES (?,?, 'private')", (cid, t))
        db_exec("INSERT OR IGNORE INTO chat_members(chat_id, user_id, joined_at) VALUES (?,?,?)", (cid, user["id"], t))
        db_exec("INSERT OR IGNORE INTO chat_members(chat_id, user_id, joined_at) VALUES (?,?,?)", (cid, target["id"], t))

    payload_me = chat_payload(cid, user["id"])
    payload_peer = chat_payload(cid, target["id"])
    await hub.send(user["id"], {"type": "chat_new", "chat": payload_me})
    if target["id"] != user["id"]:
        await hub.send(target["id"], {"type": "chat_new", "chat": payload_peer})
    return JSONResponse({"chat": payload_me})


async def list_chats(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    rows = db_all(
        "SELECT c.id AS id FROM chats c JOIN chat_members m ON m.chat_id = c.id WHERE m.user_id = ?",
        (user["id"],),
    )
    items = []
    for r in rows:
        p = chat_payload(r["id"], user["id"])
        if p:
            items.append(p)
    items.sort(key=lambda x: x.get("updated_at") or 0, reverse=True)
    return JSONResponse({"chats": items})


async def chat_messages(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    uid = user["id"]
    cid = request.path_params.get("chat_id", "")
    if not is_member(cid, uid):
        return json_err("Bu suhbatga ruxsat yo‘q", 403)

    rows = db_all(
        "SELECT * FROM (SELECT rowid AS rid, * FROM messages "
        "WHERE chat_id = ? AND deleted = 0 "
        "AND id NOT IN (SELECT message_id FROM message_deletes WHERE user_id = ?) "
        "ORDER BY created_at DESC, rowid DESC LIMIT 300) "
        "ORDER BY created_at ASC, rid ASC",
        (cid, uid),
    )
    cache = {}
    msgs = [serialize_message(r, cache) for r in rows]
    return JSONResponse({
        "chat": chat_payload(cid, uid),
        "messages": msgs,
        "pins": chat_pins(cid),
        "reactions": REACTIONS,
    })
