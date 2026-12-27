# -*- coding: utf-8 -*-
"""WebSocket: real-time xabarlar, reaksiyalar, o'qilganlik va WebRTC signalizatsiya."""
import asyncio
import json
import re
import uuid

from starlette.websockets import WebSocket, WebSocketDisconnect

from ..core.config import MAX_TEXT_LEN, REACTIONS, UPLOAD_DIR
from ..core.hub import hub
from ..core.rate_limit import client_ip, rate_allow, same_origin
from ..core.security import (
    get_user_by_token, json_err, phone_unlimited, public_user, user_display,
)
from ..db import db_all, db_exec, db_one, now
from ..services.calls import _call_ring_timeout, deliver_missed_calls, deliver_pending_calls, finish_pending_call, pending_calls
from ..services.domain import (
    can_post, chat_kind, chat_members, chat_peer, chat_pins, delivered_ts, is_member,
    reactions_for_msg, save_message, send_to_chat, serialize_message, visible_to_me, who_can_see,
)


async def ws_endpoint(ws: WebSocket):
    origin = ws.headers.get("origin") or ""
    host = ws.headers.get("host") or ""
    if origin and not same_origin(origin, host):
        await ws.close(code=1008)
        return
    token = ws.query_params.get("token") or ws.headers.get("x-token") or ""
    user = get_user_by_token(token)
    if not (user and phone_unlimited(user.get("phone"))) and not rate_allow("ws_connect", client_ip(ws), 180, 60):
        await ws.close(code=1013)
        return
    if not user:
        # Avval accept qilib, keyin 4401 kod bilan yopamiz — brauzer sessiya tugaganini bilib logout qiladi
        await ws.accept()
        await ws.close(code=4401)
        return

    await ws.accept()
    uid = user["id"]
    hub.add(uid, ws)
    first_connection = not hub.is_online(uid)
    hub.online.add(uid)
    db_exec("UPDATE users SET last_seen = ? WHERE id = ?", (now(), uid))

    visible_online = [u for u in hub.online if u != uid and u in visible_to_me(uid)]
    await ws.send_json({"type": "hello", "me": public_user(user, include_phone=True), "online": visible_online})
    if first_connection:
        await hub.send_many(who_can_see(uid), {"type": "presence", "user_id": uid, "online": True, "last_seen": now()})
    # Oflayn paytda jiringlagan qo'ng'iroqlar va o'tkazib yuborilgan qo'ng'iroqlar
    await deliver_pending_calls(uid)
    await deliver_missed_calls(uid)

    try:
        while True:
            raw = await ws.receive_text()
            if len(raw) > 100_000:
                continue
            try:
                data = json.loads(raw)
            except Exception:
                continue
            if isinstance(data, dict):
                await dispatch(ws, user, data)
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        hub.remove(uid, ws)
        if not hub.is_online(uid):
            ts = now()
            db_exec("UPDATE users SET last_seen = ? WHERE id = ?", (ts, uid))
            await hub.send_many(who_can_see(uid), {"type": "presence", "user_id": uid, "online": False, "last_seen": ts})


async def dispatch(ws: WebSocket, user: dict, data: dict):
    uid = user["id"]
    t = data.get("type")

    if t == "ping":
        await ws.send_json({"type": "pong", "time": now()})
        return

    # WebSocket orqali spam/flood oldini olish (cheklovsiz raqam egasi bundan mustasno).
    # WebRTC signalizatsiyasi (ayniqsa ICE candidate lar) alohida, kengroq limit bilan yuriladi.
    if not phone_unlimited(user.get("phone")):
        if t in ("rtc_ice", "rtc_offer", "rtc_answer"):
            if not rate_allow("ws_rtc", uid, 600, 10):
                return
        elif t in ("call", "call_accept", "call_reject", "call_end", "peer_state"):
            if not rate_allow("ws_call", uid, 60, 10):
                return
        elif not rate_allow("ws_op", uid, 120, 10):
            return

    cid = str(data.get("chat_id") or "")

    # ---------------- Xabar yuborish ----------------
    if t == "message":
        if not cid or not is_member(cid, uid):
            return
        if not can_post(cid, uid):
            await ws.send_json({"type": "toast", "message": "Faqat kanal egasi xabar yubora oladi"})
            return
        mtype = data.get("msg_type") or "text"
        content = str(data.get("content") or "").strip()
        if mtype not in ("text", "image", "video", "voice", "file", "sticker"):
            mtype = "text"
        if mtype == "text":
            if not content:
                return
            if len(content) > MAX_TEXT_LEN:
                content = content[:MAX_TEXT_LEN]
        elif mtype == "sticker":
            if not re.fullmatch(r"[a-z0-9_]{1,32}", content):
                return
        else:
            # Media faqat server yuklagan xavfsiz fayllarga havola qilishi mumkin (XSS/IDOR oldini olish)
            if not re.fullmatch(r"/files/[A-Za-z0-9_.-]+", content) or ".." in content:
                return
            if not (UPLOAD_DIR / content[len("/files/"):]).is_file():
                return
        reply_to = str(data.get("reply_to") or "")
        if reply_to:
            rm = db_one("SELECT id FROM messages WHERE id = ? AND chat_id = ? AND deleted = 0 AND mtype != 'system'", (reply_to, cid))
            if not rm:
                reply_to = ""
        delivered = delivered_ts(cid, uid)
        row = save_message(cid, uid, mtype, content, reply_to=reply_to, delivered_at=delivered)
        payload = serialize_message(row)
        payload["client_id"] = data.get("client_id")
        await send_to_chat(cid, {"type": "message", "message": payload})
        return

    # ---------------- Xabarni tahrirlash ----------------
    if t == "edit_message":
        mid = str(data.get("message_id") or "")
        content = str(data.get("content") or "").strip()
        if not mid or not content:
            return
        if len(content) > MAX_TEXT_LEN:
            content = content[:MAX_TEXT_LEN]
        row = db_one("SELECT * FROM messages WHERE id = ? AND deleted = 0", (mid,))
        if not row or row["sender"] != uid or row["mtype"] != "text" or not is_member(row["chat_id"], uid):
            return
        if row["content"] == content:
            return
        db_exec("UPDATE messages SET content = ?, edited_at = ? WHERE id = ?", (content, now(), mid))
        row = db_one("SELECT * FROM messages WHERE id = ?", (mid,))
        await send_to_chat(row["chat_id"], {"type": "message_edited", "message": serialize_message(row)})
        return

    # ---------------- Xabarni o'chirish ----------------
    if t == "delete_message":
        mid = str(data.get("message_id") or "")
        mode = data.get("mode") or ("all" if data.get("for_all") else "me")
        row = db_one("SELECT * FROM messages WHERE id = ? AND deleted = 0 AND mtype != 'system'", (mid,))
        if not row or not is_member(row["chat_id"], uid):
            return
        cid2 = row["chat_id"]
        if mode == "all" and row["sender"] == uid:
            db_exec("UPDATE messages SET deleted = 1 WHERE id = ?", (mid,))
            db_exec("DELETE FROM pins WHERE message_id = ?", (mid,))
            db_exec("DELETE FROM reactions WHERE message_id = ?", (mid,))
            await send_to_chat(cid2, {"type": "message_deleted", "chat_id": cid2, "message_id": mid, "for_all": True})
        else:
            db_exec("INSERT OR IGNORE INTO message_deletes(message_id, user_id) VALUES (?,?)", (mid, uid))
            await hub.send(uid, {"type": "message_deleted", "chat_id": cid2, "message_id": mid, "for_all": False})
        return

    # ---------------- Xabarni uzatish (forward) ----------------
    if t == "forward_message":
        mid = str(data.get("message_id") or "")
        to_cid = str(data.get("to_chat_id") or "")
        orig = db_one("SELECT * FROM messages WHERE id = ? AND deleted = 0 AND mtype != 'system'", (mid,))
        if not orig or not to_cid:
            return
        if not is_member(orig["chat_id"], uid) or not is_member(to_cid, uid) or not can_post(to_cid, uid):
            return
        fwd_from = orig["forwarded_from"] or orig["sender"]
        fwd_name = orig["forwarded_name"] or user_display(orig["sender"])
        delivered = delivered_ts(to_cid, uid)
        row = save_message(to_cid, uid, orig["mtype"], orig["content"],
                           forwarded_from=fwd_from, forwarded_name=fwd_name, delivered_at=delivered)
        await send_to_chat(to_cid, {"type": "message", "message": serialize_message(row)})
        return

    # ---------------- Reaksiya ----------------
    if t == "reaction":
        mid = str(data.get("message_id") or "")
        emoji = str(data.get("emoji") or "")
        if emoji not in REACTIONS or not mid:
            return
        row = db_one("SELECT * FROM messages WHERE id = ? AND deleted = 0 AND mtype != 'system'", (mid,))
        if not row or not is_member(row["chat_id"], uid):
            return
        ex = db_one("SELECT * FROM reactions WHERE message_id = ? AND user_id = ?", (mid, uid))
        if ex and ex["emoji"] == emoji:
            db_exec("DELETE FROM reactions WHERE message_id = ? AND user_id = ?", (mid, uid))
        elif ex:
            db_exec("UPDATE reactions SET emoji = ?, created_at = ? WHERE message_id = ? AND user_id = ?", (emoji, now(), mid, uid))
        else:
            db_exec("INSERT INTO reactions(message_id, user_id, emoji, created_at) VALUES (?,?,?,?)", (mid, uid, emoji, now()))
        await send_to_chat(row["chat_id"], {"type": "reactions", "chat_id": row["chat_id"], "message_id": mid, "reactions": reactions_for_msg(mid)})
        return

    # ---------------- Qadash (pin) ----------------
    if t == "pin_message":
        mid = str(data.get("message_id") or "")
        row = db_one("SELECT * FROM messages WHERE id = ? AND deleted = 0 AND mtype != 'system'", (mid,))
        if not row or not is_member(row["chat_id"], uid):
            return
        cid2 = row["chat_id"]
        if not can_post(cid2, uid):
            return
        if data.get("pinned"):
            db_exec("INSERT OR REPLACE INTO pins(message_id, chat_id, pinned_by, pinned_at) VALUES (?,?,?,?)",
                    (mid, cid2, uid, now()))
        else:
            db_exec("DELETE FROM pins WHERE message_id = ?", (mid,))
        await send_to_chat(cid2, {"type": "pins", "chat_id": cid2, "pins": chat_pins(cid2)})
        return

    # ---------------- O'qilganlik ----------------
    if t == "read":
        mid = str(data.get("message_id") or "")
        row = db_one("SELECT rowid AS rid, * FROM messages WHERE id = ?", (mid,))
        if not row or not is_member(row["chat_id"], uid):
            return
        cid2 = row["chat_id"]
        tnow = now()
        prev = db_one("SELECT last_read_rowid FROM chat_reads WHERE chat_id = ? AND user_id = ?", (cid2, uid))
        last_rid = max(prev["last_read_rowid"] if prev else 0, row["rid"])
        db_exec(
            "INSERT INTO chat_reads(chat_id, user_id, last_read_rowid, updated_at) VALUES (?,?,?,?) "
            "ON CONFLICT(chat_id, user_id) DO UPDATE SET last_read_rowid = excluded.last_read_rowid, updated_at = excluded.updated_at",
            (cid2, uid, last_rid, tnow),
        )
        db_exec(
            "UPDATE messages SET delivered_at = ? WHERE chat_id = ? AND sender != ? AND delivered_at = 0 AND rowid <= ?",
            (tnow, cid2, uid, row["rid"]),
        )
        if chat_kind(cid2) != "group":
            db_exec(
                "UPDATE messages SET read_at = ? WHERE chat_id = ? AND sender != ? AND read_at = 0 AND rowid <= ?",
                (tnow, cid2, uid, row["rid"]),
            )
        else:
            # Guruhda: o'qilganlik har bir a'zo uchun chat_reads da saqlanadi;
            # jo'natuvchiga ko'rinadigan tick uchun read_at "kamida bir kishi o'qidi" ma'nosida.
            db_exec(
                "UPDATE messages SET read_at = ? WHERE chat_id = ? AND sender != ? AND read_at = 0 AND rowid <= ?",
                (tnow, cid2, uid, row["rid"]),
            )
        read_kind = chat_kind(cid2)
        if read_kind == "channel":
            # Kanallarda o'quvchi kimligi boshqa obunachilarga oshkor bo'lmaydi — faqat egasiga
            own = db_one("SELECT owner_id FROM chats WHERE id = ?", (cid2,))
            if own and own["owner_id"] != uid:
                await hub.send(own["owner_id"], {"type": "read", "chat_id": cid2, "user_id": uid, "up_to_id": mid})
        elif read_kind != "saved":
            await send_to_chat(cid2, {"type": "read", "chat_id": cid2, "user_id": uid, "up_to_id": mid})
        return

    # ---------------- Yozmoqda ----------------
    if t == "typing":
        if not cid or not is_member(cid, uid):
            return
        if chat_kind(cid) in ("channel", "saved") or not can_post(cid, uid):
            return
        for m in chat_members(cid):
            if m["id"] != uid:
                await hub.send(m["id"], {"type": "typing", "chat_id": cid, "from": uid})
        return

    # ---------------- WebRTC signalizatsiya va qo'ng'iroqlar ----------------
    if t in ("call", "call_accept", "call_reject", "call_end", "rtc_offer", "rtc_answer", "rtc_ice", "peer_state"):
        if not cid or not is_member(cid, uid):
            return
        kind = chat_kind(cid)
        if kind != "private":
            if kind == "group":
                msg = "Guruhlarda qo‘ng‘iroq hozircha mavjud emas"
            elif kind == "channel":
                msg = "Kanallarda qo‘ng‘iroq mavjud emas"
            else:
                msg = "Bu suhbatda qo‘ng‘iroq qilib bo‘lmaydi"
            await ws.send_json({"type": "call_error", "chat_id": cid, "message": msg})
            return
        peer = chat_peer(cid, uid)
        peer_id = peer["id"] if peer else None
        rec = None
        call_id = str(data.get("call_id") or "")[:64]

        if t == "call":
            if not peer_id:
                await ws.send_json({"type": "call_error", "chat_id": cid, "message": "Bu suhbatda qo‘ng‘iroq qilib bo‘lmaydi"})
                return
            if not call_id:
                call_id = uuid.uuid4().hex
            mode = data.get("mode") if data.get("mode") in ("audio", "video") else "audio"
            # Oldingi jiringlayotgan qo'ng'iroqni bekor qilamiz
            for old_id, old in list(pending_calls.items()):
                if old.get("caller_id") == uid and old.get("status") == "ringing":
                    await finish_pending_call(old_id, "cancel")
            ts = now()
            db_exec(
                "INSERT OR REPLACE INTO calls(id, chat_id, caller_id, callee_id, mode, status, created_at, answered_at, ended_at, notified) "
                "VALUES (?,?,?,?,?,'ringing',?,0,0,0)",
                (call_id, cid, uid, peer_id, mode, ts),
            )
            rec = {"call_id": call_id, "chat_id": cid, "caller_id": uid, "callee_id": peer_id,
                   "mode": mode, "status": "ringing", "created_at": ts, "task": None}
            pending_calls[call_id] = rec
            rec["task"] = asyncio.create_task(_call_ring_timeout(call_id))
            if hub.is_online(peer_id):
                rec["delivered"] = True
                await hub.send(peer_id, {
                    "type": "call", "chat_id": cid, "call_id": call_id, "mode": mode,
                    "from_id": uid, "from_name": user["name"] or "Foydalanuvchi",
                    "from_avatar": user.get("avatar") or "",
                })
            else:
                rec["offline"] = True
                await ws.send_json({
                    "type": "call_pending", "chat_id": cid, "call_id": call_id, "offline": True,
                    "message": "Do‘stingiz hozir oflayn — qo‘ng‘iroq yuborildi, u kirganda ko‘radi",
                })
            return

        if t == "call_accept":
            rec = pending_calls.get(call_id)
            if rec and rec.get("status") == "ringing":
                rec["status"] = "answered"
                pending_calls.pop(call_id, None)
                task = rec.get("task")
                if task and not task.done():
                    task.cancel()
                db_exec("UPDATE calls SET status = 'answered', answered_at = ? WHERE id = ?", (now(), call_id))
            if peer_id:
                payload = {
                    "type": "call_accepted", "chat_id": cid, "call_id": data.get("call_id"),
                    "from": uid, "from_name": user["name"] or "Foydalanuvchi",
                    "from_avatar": user.get("avatar") or "",
                    "mode": data.get("mode") if data.get("mode") in ("audio", "video") else (rec["mode"] if rec else "audio"),
                }
                await hub.send(peer_id, payload)
            return

        if t == "call_reject":
            rec = pending_calls.pop(call_id, None)
            if rec:
                task = rec.get("task")
                if task and not task.done():
                    task.cancel()
                db_exec("UPDATE calls SET status = 'declined', ended_at = ? WHERE id = ?", (now(), call_id))
            if peer_id:
                payload = {
                    "type": "call_rejected", "chat_id": cid, "call_id": data.get("call_id"),
                    "from": uid, "from_name": user["name"] or "Foydalanuvchi",
                    "from_avatar": user.get("avatar") or "",
                    "busy": bool(data.get("busy")),
                }
                await hub.send(peer_id, payload)
            return

        if t == "call_end":
            rec = pending_calls.get(call_id)
            if rec and rec.get("status") == "ringing":
                if uid == rec.get("caller_id"):
                    await finish_pending_call(call_id, "cancel")
                else:
                    pending_calls.pop(call_id, None)
                    task = rec.get("task")
                    if task and not task.done():
                        task.cancel()
                    db_exec("UPDATE calls SET status = 'declined', ended_at = ? WHERE id = ?", (now(), call_id))
                    await hub.send(rec["caller_id"], {"type": "call_rejected", "chat_id": cid,
                                                      "call_id": data.get("call_id"), "busy": False})
                return
            db_exec("UPDATE calls SET status = 'ended', ended_at = ? WHERE id = ? AND status = 'answered'", (now(), call_id))
            if peer_id:
                await hub.send(peer_id, {
                    "type": "call_end", "chat_id": cid, "call_id": data.get("call_id"),
                    "from": uid, "from_name": user["name"] or "Foydalanuvchi",
                    "from_avatar": user.get("avatar") or "",
                })
            return

        if t in ("rtc_offer", "rtc_answer"):
            if peer_id:
                await hub.send(peer_id, {
                    "type": t, "chat_id": cid, "from": uid,
                    "call_id": data.get("call_id"), "sdp": data.get("sdp"),
                })
            return

        if t == "rtc_ice":
            if peer_id:
                await hub.send(peer_id, {
                    "type": "rtc_ice", "chat_id": cid, "from": uid,
                    "call_id": data.get("call_id"), "candidate": data.get("candidate"),
                })
            return

        if t == "peer_state":
            if peer_id:
                await hub.send(peer_id, {
                    "type": "peer_state", "chat_id": cid, "from": uid,
                    "mic": bool(data.get("mic", True)), "cam": bool(data.get("cam", True)),
                })
            return
