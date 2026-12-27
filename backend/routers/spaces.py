# -*- coding: utf-8 -*-
"""Guruhlar, kanallar va saqlangan xabarlar."""
import re
import secrets
import uuid

from starlette.requests import Request
from starlette.responses import JSONResponse

from ..core.config import MAX_GROUP_DESC, MAX_GROUP_MEMBERS, MAX_GROUP_NAME
from ..core.hub import hub
from ..core.security import (
    get_user_by_token, json_err, normalize_phone, request_token, user_display, valid_phone,
)
from ..db import db_all, db_exec, db_one, now
from ..services.domain import (
    can_post, chat_members, chat_payload, is_member, save_message, send_to_chat, serialize_message,
)


def clean_group_text(raw, max_len: int) -> str:
    s = re.sub(r"[\x00-\x1f\x7f]", " ", str(raw or ""))
    return " ".join(s.split())[:max_len]


def group_members_list(chat_id: str):
    rows = db_all(
        "SELECT u.id, u.name, u.avatar, u.last_seen, m.joined_at FROM chat_members m "
        "JOIN users u ON u.id = m.user_id WHERE m.chat_id = ? ORDER BY m.joined_at ASC, m.rowid ASC",
        (chat_id,),
    )
    return [
        {
            "id": r["id"],
            "name": r["name"] or "Foydalanuvchi",
            "avatar": r["avatar"] or "",
            "last_seen": r["last_seen"] or 0,
            "online": hub.is_online(r["id"]),
        }
        for r in rows
    ]


async def post_system_message(chat_id: str, text: str):
    row = save_message(chat_id, "system", "system", text[:300])
    await send_to_chat(chat_id, {"type": "message", "message": serialize_message(row)})


async def notify_chat_updated(chat_id: str, new_members=None):
    new_set = set(new_members or ())
    for m in chat_members(chat_id):
        payload = chat_payload(chat_id, m["id"])
        if not payload:
            continue
        ev = "chat_new" if m["id"] in new_set else "chat_updated"
        await hub.send(m["id"], {"type": ev, "chat": payload})


async def _create_space(request: Request, kind: str = "group"):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    try:
        body = await request.json()
    except Exception:
        return json_err("So‘rov noto‘g‘ri")
    if not isinstance(body, dict):
        return json_err("So‘rov noto‘g‘ri")
    label = "Kanal" if kind == "channel" else "Guruh"
    title = clean_group_text(body.get("name") or body.get("title"), MAX_GROUP_NAME)
    if not title:
        return json_err(f"{label} nomini kiriting")
    description = clean_group_text(body.get("description"), MAX_GROUP_DESC)
    member_ids = body.get("member_ids") or []
    phones = body.get("phones") or []
    if not isinstance(member_ids, list) or not isinstance(phones, list):
        return json_err("So‘rov noto‘g‘ri")
    if len(member_ids) + len(phones) > MAX_GROUP_MEMBERS:
        return json_err(f"{label}ga juda ko‘p a’zo qo‘shilmoqda")

    cid = ("ch:" if kind == "channel" else "g:") + uuid.uuid4().hex
    t = now()
    invite = secrets.token_urlsafe(16)
    db_exec(
        "INSERT INTO chats(id, created_at, kind, title, avatar, owner_id, invite_token, description) "
        "VALUES (?,?,?,?, '', ?, ?, ?)",
        (cid, t, kind, title, user["id"], invite, description),
    )
    db_exec("INSERT INTO chat_members(chat_id, user_id, joined_at) VALUES (?,?,?)", (cid, user["id"], t))
    added = []
    for uid2 in member_ids:
        uid2 = str(uid2 or "").strip()
        if not uid2 or uid2 == user["id"] or uid2 in added:
            continue
        if db_one("SELECT 1 AS x FROM users WHERE id = ?", (uid2,)):
            db_exec("INSERT OR IGNORE INTO chat_members(chat_id, user_id, joined_at) VALUES (?,?,?)", (cid, uid2, t + 1))
            added.append(uid2)
    for ph in phones:
        p = normalize_phone(ph)
        if not valid_phone(p):
            continue
        tu = db_one("SELECT id FROM users WHERE phone = ?", (p,))
        if tu and tu["id"] != user["id"] and tu["id"] not in added:
            db_exec("INSERT OR IGNORE INTO chat_members(chat_id, user_id, joined_at) VALUES (?,?,?)", (cid, tu["id"], t + 1))
            added.append(tu["id"])
    for m in chat_members(cid):
        payload = chat_payload(cid, m["id"])
        if payload:
            await hub.send(m["id"], {"type": "chat_new", "chat": payload})
    return JSONResponse({"chat": chat_payload(cid, user["id"])})


async def create_group(request: Request):
    return await _create_space(request, "group")


async def create_channel(request: Request):
    return await _create_space(request, "channel")


async def group_info(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    cid = request.path_params.get("chat_id", "")
    chat = db_one("SELECT * FROM chats WHERE id = ?", (cid,))
    if not chat or (chat["kind"] or "private") not in ("group", "channel"):
        return json_err("Guruh topilmadi", 404)
    if not is_member(cid, user["id"]):
        return json_err("Bu suhbatga ruxsat yo‘q", 403)
    if not chat["invite_token"]:
        tok = secrets.token_urlsafe(16)
        db_exec("UPDATE chats SET invite_token = ? WHERE id = ?", (tok, cid))
        chat["invite_token"] = tok
    return JSONResponse({
        "chat": chat_payload(cid, user["id"]),
        "members": group_members_list(cid),
        "invite_token": chat["invite_token"],
    })


async def group_add_members(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    cid = request.path_params.get("chat_id", "")
    chat = db_one("SELECT * FROM chats WHERE id = ?", (cid,))
    if not chat or (chat["kind"] or "private") not in ("group", "channel"):
        return json_err("Guruh topilmadi", 404)
    if not is_member(cid, user["id"]):
        return json_err("Bu suhbatga ruxsat yo‘q", 403)
    space_kind = chat["kind"] or "group"
    if space_kind == "channel" and chat["owner_id"] != user["id"]:
        return json_err("Faqat kanal egasi obunachi qo‘sha oladi", 403)
    try:
        body = await request.json()
    except Exception:
        return json_err("So‘rov noto‘g‘ri")
    if not isinstance(body, dict):
        return json_err("So‘rov noto‘g‘ri")

    uids = []
    if body.get("user_id"):
        uids.append(str(body.get("user_id")).strip())
    if isinstance(body.get("user_ids"), list):
        uids.extend(str(x).strip() for x in body.get("user_ids")[:MAX_GROUP_MEMBERS] if x)
    phones = []
    if body.get("phone"):
        phones.append(body.get("phone"))
    if isinstance(body.get("phones"), list):
        phones.extend(body.get("phones")[:MAX_GROUP_MEMBERS])
    if not uids and not phones:
        return json_err("Foydalanuvchini tanlang yoki telefon raqamini kiriting")
    if len(uids) + len(phones) > MAX_GROUP_MEMBERS:
        return json_err("Guruhga juda ko‘p a’zo qo‘shilmoqda")

    targets = []
    missing = []
    for uid2 in uids:
        tu = db_one("SELECT * FROM users WHERE id = ?", (uid2,))
        if tu:
            targets.append(tu)
        else:
            missing.append(uid2)
    for ph in phones:
        p = normalize_phone(ph)
        if not valid_phone(p):
            return json_err("Telefon raqamni to‘g‘ri kiriting (masalan: +998 90 123 45 67)")
        tu = db_one("SELECT * FROM users WHERE phone = ?", (p,))
        if tu:
            targets.append(tu)
        else:
            missing.append(str(ph))

    if not targets and missing:
        if body.get("phone") or body.get("phones"):
            return json_err("Bu raqam bo‘yicha foydalanuvchi topilmadi", 404)
        return json_err("Foydalanuvchi topilmadi", 404)

    count_row = db_one("SELECT COUNT(*) AS c FROM chat_members WHERE chat_id = ?", (cid,))
    room = MAX_GROUP_MEMBERS - (count_row["c"] if count_row else 0)
    added = []
    t = now()
    for tu in targets:
        if len(added) >= room:
            break
        if tu["id"] == user["id"] or is_member(cid, tu["id"]):
            continue
        db_exec("INSERT OR IGNORE INTO chat_members(chat_id, user_id, joined_at) VALUES (?,?,?)", (cid, tu["id"], t))
        added.append(tu["id"])

    if not added:
        if len(targets) == 1:
            return json_err("Bu foydalanuvchi allaqachon guruhda", 400)
        return JSONResponse({"added": [], "chat": chat_payload(cid, user["id"])})

    names = [user_display(x) for x in added[:5]]
    suffix = f" va yana {len(added) - 5} kishi" if len(added) > 5 else ""
    sys_text = ", ".join(names) + suffix + " guruhga qo‘shildi"
    await notify_chat_updated(cid, new_members=added)
    if space_kind == "group":
        await post_system_message(cid, sys_text)
    return JSONResponse({"added": added, "chat": chat_payload(cid, user["id"])})


async def group_remove_member(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    cid = request.path_params.get("chat_id", "")
    chat = db_one("SELECT * FROM chats WHERE id = ?", (cid,))
    if not chat or (chat["kind"] or "private") not in ("group", "channel"):
        return json_err("Guruh topilmadi", 404)
    if chat["owner_id"] != user["id"]:
        return json_err("Faqat egasi a’zoni chiqara oladi", 403)
    try:
        body = await request.json()
    except Exception:
        return json_err("So‘rov noto‘g‘ri")
    uid2 = str((body or {}).get("user_id") or "").strip() if isinstance(body, dict) else ""
    if not uid2 or uid2 == user["id"] or uid2 == chat["owner_id"]:
        return json_err("Foydalanuvchini chiqarib bo‘lmaydi")
    if not is_member(cid, uid2):
        return json_err("Foydalanuvchi guruhda emas", 404)
    db_exec("DELETE FROM chat_members WHERE chat_id = ? AND user_id = ?", (cid, uid2))
    db_exec("DELETE FROM chat_reads WHERE chat_id = ? AND user_id = ?", (cid, uid2))
    removed_name = user_display(uid2)
    await hub.send(uid2, {"type": "chat_deleted", "chat_id": cid, "reason": "removed"})
    await notify_chat_updated(cid)
    if (chat["kind"] or "group") == "group":
        await post_system_message(cid, f"{removed_name} guruhdan chiqarildi")
    return JSONResponse({"ok": True, "chat": chat_payload(cid, user["id"])})


async def group_leave(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    cid = request.path_params.get("chat_id", "")
    chat = db_one("SELECT * FROM chats WHERE id = ?", (cid,))
    if not chat or (chat["kind"] or "private") not in ("group", "channel"):
        return json_err("Guruh topilmadi", 404)
    if not is_member(cid, user["id"]):
        return json_err("Siz bu suhbatda emassiz", 403)
    leave_kind = chat["kind"] or "group"
    uid = user["id"]
    leaver_name = user_display(uid)
    db_exec("DELETE FROM chat_members WHERE chat_id = ? AND user_id = ?", (cid, uid))
    db_exec("DELETE FROM chat_reads WHERE chat_id = ? AND user_id = ?", (cid, uid))
    await hub.send(uid, {"type": "chat_deleted", "chat_id": cid, "reason": "left"})
    remaining = chat_members(cid)
    if not remaining:
        db_exec("DELETE FROM reactions WHERE message_id IN (SELECT id FROM messages WHERE chat_id = ?)", (cid,))
        db_exec("DELETE FROM message_deletes WHERE message_id IN (SELECT id FROM messages WHERE chat_id = ?)", (cid,))
        db_exec("DELETE FROM pins WHERE chat_id = ?", (cid,))
        db_exec("DELETE FROM messages WHERE chat_id = ?", (cid,))
        db_exec("DELETE FROM chat_reads WHERE chat_id = ?", (cid,))
        db_exec("DELETE FROM chat_members WHERE chat_id = ?", (cid,))
        db_exec("DELETE FROM chats WHERE id = ?", (cid,))
        return JSONResponse({"ok": True})
    if chat["owner_id"] == uid:
        nr = db_one("SELECT user_id FROM chat_members WHERE chat_id = ? ORDER BY joined_at ASC, rowid ASC LIMIT 1", (cid,))
        if nr:
            db_exec("UPDATE chats SET owner_id = ? WHERE id = ?", (nr["user_id"], cid))
    await notify_chat_updated(cid)
    if leave_kind == "group":
        await post_system_message(cid, f"{leaver_name} guruhdan chiqdi")
    return JSONResponse({"ok": True})


async def group_update(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    cid = request.path_params.get("chat_id", "")
    chat = db_one("SELECT * FROM chats WHERE id = ?", (cid,))
    if not chat or (chat["kind"] or "private") not in ("group", "channel"):
        return json_err("Guruh topilmadi", 404)
    if chat["owner_id"] != user["id"]:
        return json_err("Faqat egasi nomni o‘zgartira oladi", 403)
    try:
        body = await request.json()
    except Exception:
        return json_err("So‘rov noto‘g‘ri")
    if not isinstance(body, dict):
        return json_err("So‘rov noto‘g‘ri")
    if "name" in body or "title" in body:
        title = clean_group_text(body.get("name") or body.get("title"), MAX_GROUP_NAME)
        if not title:
            return json_err("Guruh nomi bo‘sh bo‘lmasin")
        db_exec("UPDATE chats SET title = ? WHERE id = ?", (title, cid))
    if "description" in body:
        desc = clean_group_text(body.get("description"), MAX_GROUP_DESC)
        db_exec("UPDATE chats SET description = ? WHERE id = ?", (desc, cid))
    await notify_chat_updated(cid)
    return JSONResponse({"ok": True, "chat": chat_payload(cid, user["id"])})


async def group_join(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    try:
        body = await request.json()
    except Exception:
        return json_err("So‘rov noto‘g‘ri")
    tok = str((body or {}).get("token") or "").strip() if isinstance(body, dict) else ""
    if not tok or len(tok) > 80:
        return json_err("Taklif havolasi noto‘g‘ri")
    chat = db_one("SELECT * FROM chats WHERE invite_token = ?", (tok,))
    if not chat or (chat["kind"] or "private") not in ("group", "channel"):
        return json_err("Taklif havolasi eskirgan yoki noto‘g‘ri", 404)
    cid = chat["id"]
    join_kind = chat["kind"] or "group"
    if is_member(cid, user["id"]):
        return JSONResponse({"chat": chat_payload(cid, user["id"]), "joined": False})
    count_row = db_one("SELECT COUNT(*) AS c FROM chat_members WHERE chat_id = ?", (cid,))
    if count_row and count_row["c"] >= MAX_GROUP_MEMBERS:
        return json_err("Kanal to‘lgan" if join_kind == "channel" else "Guruh to‘lgan", 403)
    db_exec("INSERT OR IGNORE INTO chat_members(chat_id, user_id, joined_at) VALUES (?,?,?)", (cid, user["id"], now()))
    await notify_chat_updated(cid, new_members=[user["id"]])
    if join_kind == "group":
        await post_system_message(cid, f"{user_display(user['id'])} guruhga qo‘shildi")
    return JSONResponse({"chat": chat_payload(cid, user["id"]), "joined": True})


async def open_saved(request: Request):
    """Saqlangan xabarlar — faqat o'ziga tegishli yozuvlar chati."""
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    uid = user["id"]
    cid = "s:" + uid
    t = now()
    chat = db_one("SELECT * FROM chats WHERE id = ?", (cid,))
    if not chat:
        db_exec(
            "INSERT INTO chats(id, created_at, kind, title, avatar, owner_id, invite_token, description) "
            "VALUES (?,?, 'saved', ?, '', ?, '', '')",
            (cid, t, "Saqlangan xabarlar", uid),
        )
    db_exec("INSERT OR IGNORE INTO chat_members(chat_id, user_id, joined_at) VALUES (?,?,?)", (cid, uid, t))
    payload = chat_payload(cid, uid)
    await hub.send(uid, {"type": "chat_new", "chat": payload})
    return JSONResponse({"chat": payload})
