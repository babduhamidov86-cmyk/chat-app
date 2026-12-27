# -*- coding: utf-8 -*-
"""Qo'ng'iroqlar navbati: oflayn jiringlash, timeout, missed push."""
import asyncio

from ..core import config
from ..core.hub import hub
from ..db import db_all, db_one, db_exec, now


pending_calls: dict = {}


async def deliver_pending_calls(uid: str):
    """Foydalanuvchi WS ga ulanganda unga qaratilgan jiringlayotgan qo'ng'iroqlarni yetkazish."""
    for rec in list(pending_calls.values()):
        if rec.get("status") != "ringing" or rec.get("callee_id") != uid:
            continue
        caller = db_one("SELECT * FROM users WHERE id = ?", (rec["caller_id"],))
        await hub.send(uid, {
            "type": "call", "chat_id": rec["chat_id"], "call_id": rec["call_id"], "mode": rec["mode"],
            "from_id": rec["caller_id"],
            "from_name": (caller["name"] if caller and caller["name"] else "Foydalanuvchi"),
            "from_avatar": (caller["avatar"] if caller else "") or "",
        })
        rec["delivered"] = True
        await hub.send(rec["caller_id"], {"type": "call_delivered", "chat_id": rec["chat_id"], "call_id": rec["call_id"]})


async def deliver_missed_calls(uid: str):
    """O'tkazib yuborilgan qo'ng'iroqlarni push sifatida yuborish (faqat onlayn bo'lsa)."""
    if not hub.is_online(uid):
        return
    rows = db_all(
        "SELECT * FROM calls WHERE callee_id = ? AND status = 'missed' AND notified = 0 "
        "ORDER BY created_at DESC LIMIT 10",
        (uid,),
    )
    if not rows:
        return
    items = []
    for r in rows:
        caller = db_one("SELECT * FROM users WHERE id = ?", (r["caller_id"],))
        items.append({
            "id": r["id"], "chat_id": r["chat_id"], "caller_id": r["caller_id"],
            "caller_name": (caller["name"] if caller and caller["name"] else "Foydalanuvchi"),
            "caller_avatar": (caller["avatar"] if caller else "") or "",
            "mode": r["mode"], "created_at": r["created_at"],
        })
    marks = ",".join("?" for _ in rows)
    db_exec("UPDATE calls SET notified = 1 WHERE id IN (" + marks + ")", tuple(r["id"] for r in rows))
    await hub.send(uid, {"type": "missed_calls", "calls": items})


async def _call_ring_timeout(call_id: str):
    try:
        await asyncio.sleep(config.RING_TIMEOUT)
    except asyncio.CancelledError:
        return
    await finish_pending_call(call_id, "timeout")


async def finish_pending_call(call_id: str, reason: str = "timeout"):
    """Jiringlab, javobsiz qolgan qo'ng'iroqni yakunlash: missed + push."""
    rec = pending_calls.pop(call_id, None)
    if not rec or rec.get("status") != "ringing":
        return
    task = rec.get("task")
    if task and task is not asyncio.current_task() and not task.done():
        task.cancel()
    caller_id = rec["caller_id"]
    callee_id = rec["callee_id"]
    cid2 = rec["chat_id"]
    ts = now()
    if reason == "cancel":
        # Jo'natuvchi bekor qildi — o'tkazib yuborilgan qo'ng'iroq sifatida push yuborilmaydi
        db_exec("UPDATE calls SET status = 'declined', ended_at = ? WHERE id = ?", (ts, call_id))
        await hub.send(callee_id, {"type": "call_end", "chat_id": cid2, "call_id": call_id, "reason": reason})
        return
    db_exec("UPDATE calls SET status = 'missed', ended_at = ? WHERE id = ?", (ts, call_id))
    if reason == "timeout":
        await hub.send(caller_id, {"type": "call_timeout", "chat_id": cid2, "call_id": call_id,
                                   "message": "Javob berilmadi"})
    # qabul qiluvchi ekranida jiringlashni to'xtatamiz va missed push yuboramiz
    await hub.send(callee_id, {"type": "call_end", "chat_id": cid2, "call_id": call_id, "reason": reason})
    await deliver_missed_calls(callee_id)
