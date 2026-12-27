# -*- coding: utf-8 -*-
"""Domen yordamchilari: chatlar, a'zolar, xabarlar, reaksiyalar, unread, ruxsatlar."""
import uuid
from typing import Optional

from ..core import config
from ..core.hub import hub
from ..core.security import public_user, user_display
from ..db import db_all, db_one, db_exec, now


def chat_id_for(a: str, b: str) -> str:
    x, y = sorted([a, b])
    return x + ":" + y


def is_member(chat_id: str, uid: str) -> bool:
    return bool(db_one("SELECT 1 AS x FROM chat_members WHERE chat_id = ? AND user_id = ?", (chat_id, uid)))


def chat_kind(chat_id: str) -> str:
    row = db_one("SELECT kind FROM chats WHERE id = ?", (chat_id,))
    return (row["kind"] if row and row.get("kind") else "private")


def visible_to_me(uid: str) -> set:
    """Foydalanuvchi kimlarni ko'ra oladi: o'z kontaktlari + umumiy chatlardagi odamlar."""
    rows = db_all(
        "SELECT contact_id AS id FROM contacts WHERE owner_id = ? "
        "UNION SELECT m2.user_id AS id FROM chat_members m1 JOIN chat_members m2 ON m2.chat_id = m1.chat_id "
        "WHERE m1.user_id = ? AND m2.user_id != ?",
        (uid, uid, uid),
    )
    return {r["id"] for r in rows if r["id"] and r["id"] != uid}


def who_can_see(uid: str) -> set:
    """Kimlar shu foydalanuvchini ko'ra oladi: uni kontaktga saqlaganlar + umumiy chatdoshlar."""
    rows = db_all(
        "SELECT owner_id AS id FROM contacts WHERE contact_id = ? "
        "UNION SELECT m2.user_id AS id FROM chat_members m1 JOIN chat_members m2 ON m2.chat_id = m1.chat_id "
        "WHERE m1.user_id = ? AND m2.user_id != ?",
        (uid, uid, uid),
    )
    return {r["id"] for r in rows if r["id"] and r["id"] != uid}


def chat_peer(chat_id: str, uid: str):
    return db_one(
        "SELECT u.* FROM chat_members m JOIN users u ON u.id = m.user_id WHERE m.chat_id = ? AND m.user_id != ? LIMIT 1",
        (chat_id, uid),
    )


def chat_members(chat_id: str):
    return db_all(
        "SELECT u.* FROM chat_members m JOIN users u ON u.id = m.user_id WHERE m.chat_id = ?",
        (chat_id,),
    )


def reactions_for_msg(mid: str):
    rows = db_all(
        "SELECT user_id, emoji FROM reactions WHERE message_id = ? ORDER BY created_at ASC", (mid,)
    )
    groups = {}
    for r in rows:
        groups.setdefault(r["emoji"], []).append(r["user_id"])
    return [{"emoji": e, "count": len(u), "user_ids": u} for e, u in groups.items()]


def resolve_reply(m: dict, cache: Optional[dict] = None):
    rid = m.get("reply_to") or ""
    if not rid:
        return None
    r = None
    if cache is not None and rid in cache:
        r = cache[rid]
    if r is None:
        r = db_one("SELECT * FROM messages WHERE id = ?", (rid,))
        if cache is not None:
            cache[rid] = r
    if not r:
        return None
    return {
        "id": r["id"],
        "sender": r["sender"],
        "type": r["mtype"],
        "content": r["content"],
        "deleted": bool(r["deleted"]),
        "sender_name": user_display(r["sender"]),
    }


def msg_pub(m: Optional[dict]) -> Optional[dict]:
    if not m:
        return None
    return {
        "id": m["id"],
        "chat_id": m["chat_id"],
        "sender": m["sender"],
        "type": m["mtype"],
        "content": m["content"],
        "created_at": m["created_at"],
        "edited_at": m["edited_at"] or 0,
        "reply_to": m.get("reply_to") or "",
        "reply": None,
        "forwarded_from": m.get("forwarded_from") or "",
        "forwarded_name": m.get("forwarded_name") or "",
        "delivered_at": m.get("delivered_at") or 0,
        "read_at": m.get("read_at") or 0,
        "reactions": [],
    }


def serialize_message(m: dict, cache: Optional[dict] = None) -> dict:
    d = msg_pub(m)
    d["reply"] = resolve_reply(m, cache)
    d["reactions"] = reactions_for_msg(m["id"])
    d["sender_name"] = user_display(m["sender"])
    return d


def chat_pins(chat_id: str):
    rows = db_all(
        "SELECT p.message_id AS id, p.pinned_by, p.pinned_at FROM pins p "
        "JOIN messages m ON m.id = p.message_id "
        "WHERE p.chat_id = ? AND m.deleted = 0 ORDER BY p.pinned_at ASC",
        (chat_id,),
    )
    return rows


def chat_unread(chat_id: str, uid: str, kind: str) -> int:
    rr = db_one("SELECT last_read_rowid FROM chat_reads WHERE chat_id = ? AND user_id = ?", (chat_id, uid))
    if rr:
        threshold = rr["last_read_rowid"]
    elif kind not in ("group", "channel"):
        # Eski 1:1 chatlar uchun read_at asosidagi boshlang'ich chegara
        base = db_one("SELECT COALESCE(MAX(rowid), 0) AS m FROM messages WHERE chat_id = ? AND read_at > 0", (chat_id,))
        threshold = base["m"] if base else 0
    else:
        threshold = 0
    row = db_one(
        "SELECT COUNT(*) AS c FROM messages WHERE chat_id = ? AND deleted = 0 AND sender != ? AND rowid > ? "
        "AND id NOT IN (SELECT message_id FROM message_deletes WHERE user_id = ?)",
        (chat_id, uid, threshold, uid),
    )
    return row["c"] if row else 0


def group_payload(chat: dict, uid: str) -> dict:
    cid = chat["id"]
    kind = chat["kind"] if chat.get("kind") else "group"
    members_count_row = db_one("SELECT COUNT(*) AS c FROM chat_members WHERE chat_id = ?", (cid,))
    return {
        "id": cid,
        "kind": kind,
        "title": chat["title"] or ("Kanal" if kind == "channel" else "Guruh"),
        "avatar": chat["avatar"] or "",
        "description": chat["description"] or "",
        "owner_id": chat["owner_id"] or "",
        "members_count": members_count_row["c"] if members_count_row else 0,
        "invite_token": chat["invite_token"] if is_member(cid, uid) else "",
    }


def chat_payload(chat_id: str, uid: str) -> Optional[dict]:
    chat = db_one("SELECT * FROM chats WHERE id = ?", (chat_id,))
    if not chat or not is_member(chat_id, uid):
        return None
    kind = chat["kind"] or "private"
    last = db_one(
        "SELECT * FROM messages WHERE chat_id = ? AND deleted = 0 "
        "AND id NOT IN (SELECT message_id FROM message_deletes WHERE user_id = ?) "
        "ORDER BY created_at DESC, rowid DESC LIMIT 1",
        (chat_id, uid),
    )
    lm = msg_pub(last) if last else None
    last_sender = user_display(last["sender"]) if last else ""
    if lm:
        lm["sender_name"] = last_sender
    if kind in ("group", "channel"):
        d = {
            "id": chat_id,
            "kind": kind,
            "peer": None,
            "peer_online": False,
            "group": group_payload(chat, uid),
            "last_message": lm,
            "last_sender_name": last_sender,
            "unread": chat_unread(chat_id, uid, kind),
            "created_at": chat["created_at"],
            "updated_at": (last["created_at"] if last else chat["created_at"]),
        }
        return d
    if kind == "saved":
        return {
            "id": chat_id,
            "kind": "saved",
            "title": "Saqlangan xabarlar",
            "peer": None,
            "peer_online": False,
            "last_message": lm,
            "last_sender_name": last_sender,
            "unread": 0,
            "created_at": chat["created_at"],
            "updated_at": (last["created_at"] if last else chat["created_at"]),
        }
    peer = chat_peer(chat_id, uid)
    return {
        "id": chat_id,
        "kind": "private",
        "peer": public_user(peer) if peer else None,
        "peer_online": hub.is_online(peer["id"]) if peer else False,
        "last_message": lm,
        "unread": chat_unread(chat_id, uid, "private"),
        "created_at": chat["created_at"],
        "updated_at": (last["created_at"] if last else chat["created_at"]),
    }


def can_post(chat_id: str, uid: str) -> bool:
    """Kanalda faqat egasi yoza oladi; boshqa chatlarda a'zolik yetarli."""
    row = db_one("SELECT kind, owner_id FROM chats WHERE id = ?", (chat_id,))
    if not row:
        return False
    if (row["kind"] or "private") == "channel":
        return row["owner_id"] == uid
    return bool(db_one("SELECT 1 AS x FROM chat_members WHERE chat_id = ? AND user_id = ?", (chat_id, uid)))


def delivered_ts(chat_id: str, uid: str) -> int:
    """Qabul qiluvchi(lar)dan birortasi onlayn bo'lsa — yetkazilgan vaqti."""
    k = chat_kind(chat_id)
    if k == "saved":
        return 0
    if k in ("group", "channel"):
        for m in chat_members(chat_id):
            if m["id"] != uid and hub.is_online(m["id"]):
                return now()
        return 0
    peer = chat_peer(chat_id, uid)
    return now() if (peer and hub.is_online(peer["id"])) else 0


def save_message(chat_id: str, sender: str, mtype: str, content: str,
                 reply_to: str = "", forwarded_from: str = "", forwarded_name: str = "",
                 delivered_at: int = 0) -> dict:
    mid = uuid.uuid4().hex
    ts = now()
    db_exec(
        "INSERT INTO messages(id, chat_id, sender, mtype, content, created_at, edited_at, deleted, "
        "reply_to, forwarded_from, forwarded_name, delivered_at, read_at) VALUES (?,?,?,?,?,?,0,0,?,?,?,?,0)",
        (mid, chat_id, sender, mtype, content, ts, reply_to, forwarded_from, forwarded_name, delivered_at),
    )
    return db_one("SELECT * FROM messages WHERE id = ?", (mid,))


async def send_to_chat(chat_id: str, payload: dict):
    for m in chat_members(chat_id):
        await hub.send(m["id"], payload)
