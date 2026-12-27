#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Yangi funksiyalar testi: reply, reaction, pin, read, delete, forward, unread."""
import asyncio, json, sqlite3, time, urllib.request, urllib.error, uuid, sys, os

_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_TESTRUN = os.environ.get("CHAT_TESTRUN_DIR") or os.path.join(_ROOT, ".testrun")
BASE = os.environ.get("TEST_BASE", "http://127.0.0.1:8001")
WS = os.environ.get("TEST_WS") or BASE.replace("https://", "wss://").replace("http://", "ws://") + "/ws"
DB = os.environ.get("TEST_DB") or os.path.join(_TESTRUN, "messenger.db")
passed = failed = 0

def check(name, cond, extra=""):
    global passed, failed
    if cond: passed += 1; print(f"  ✔ {name}")
    else: failed += 1; print(f"  ✘ {name} {extra}")

def http(method, path, data=None, token=None):
    h = {}
    if token: h["X-Token"] = token
    body = None
    if data is not None:
        body = json.dumps(data).encode(); h["Content-Type"] = "application/json"
    req = urllib.request.Request(BASE + path, data=body, headers=h, method=method)
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read()
            return r.status, json.loads(raw)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try: return e.code, json.loads(raw)
        except Exception: return e.code, raw

def put_code(phone, code):
    con = sqlite3.connect(DB, timeout=5); t = int(time.time())
    con.execute("INSERT OR REPLACE INTO auth_codes(phone, code, expires_at, sent, attempts, created_at) VALUES (?,?,?,?,0,?)",
                (phone, code, t + 300, 1, t))
    con.commit(); con.close()

def reg(phone, code, name):
    put_code(phone, code)
    st, d = http("POST", "/api/auth/verify", {"phone": phone, "code": code})
    assert st == 200, (st, d)
    t = d["token"]; u = d["user"]
    st, p = http("POST", "/api/profile", {"name": name}, token=t) if False else (None, None)
    # profil multipart o'rniga JSON ishlamaydi — name'ni to'g'ridan bazada yangilaymiz
    con = sqlite3.connect(DB, timeout=5); con.execute("UPDATE users SET name=? WHERE id=?", (name, u["id"])); con.commit(); con.close()
    return t, u

async def recv_until(ws, wanted, timeout=2.5, where=None, ignore=()):
    events = []
    loop = asyncio.get_event_loop()
    end = loop.time() + timeout
    while loop.time() < end:
        try:
            raw = await asyncio.wait_for(ws.recv(), timeout=max(0.05, end - loop.time()))
        except asyncio.TimeoutError:
            break
        d = json.loads(raw)
        if d.get("type") in ignore:
            continue
        events.append(d)
        if d.get("type") == wanted and (where is None or where(d)):
            return d, events
    return None, events

async def sync(ws):
    """Oldingi eventlarni tozalash uchun ping-pong."""
    await ws.send(json.dumps({"type": "ping"}))
    await recv_until(ws, "pong", 2.0)

def msgs(tok, cid):
    st, d = http("GET", f"/api/chats/{cid}/messages", token=tok)
    return st, d

async def main():
    import websockets
    suf = str(int(time.time()))[-6:]
    pa, pb, pc = "99890" + suf + "01", "99890" + suf + "02", "99890" + suf + "03"
    tA, uA = reg(pa, "111111", "TestAli")
    tB, uB = reg(pb, "222222", "TestVali")
    tC, uC = reg(pc, "333333", "TestHasan")
    # Maxfiylik: avval kontaktga qo'shish kerak
    http("POST", "/api/contacts/add", {"user_id": uB["id"]}, token=tA)
    http("POST", "/api/contacts/add", {"user_id": uC["id"]}, token=tA)
    _, d = http("POST", "/api/chats/open", {"user_id": uB["id"]}, token=tA); cidAB = d["chat"]["id"]
    _, d = http("POST", "/api/chats/open", {"user_id": uC["id"]}, token=tA); cidAC = d["chat"]["id"]

    wsA = await websockets.connect(WS + "?token=" + tA); await wsA.recv()
    wsB = await websockets.connect(WS + "?token=" + tB); await wsB.recv()
    wsC = await websockets.connect(WS + "?token=" + tC); await wsC.recv()
    await recv_until(wsA, "presence", 2.0, lambda x: x["user_id"] == uB["id"])
    await sync(wsA); await sync(wsB); await sync(wsC)
    print("[1] reply, reaction, pin, read, delete, forward")
    # --- 1. oddiy xabar + javob ---
    await wsA.send(json.dumps({"type": "message", "chat_id": cidAB, "msg_type": "text", "content": "Birinchi xabar"}))
    m1, _ = await recv_until(wsB, "message", 2.0, lambda x: x["message"]["content"] == "Birinchi xabar")
    check("A xabari B ga keldi", m1 is not None)
    m1id = m1["message"]["id"]
    _, _ = await recv_until(wsA, "message", 2.0)
    await wsB.send(json.dumps({"type": "message", "chat_id": cidAB, "msg_type": "text", "content": "Javob matni", "reply_to": m1id}))
    rep, _ = await recv_until(wsA, "message", 2.0, lambda x: x["message"]["content"] == "Javob matni")
    check("reply_to saqlandi", rep and rep["message"]["reply_to"] == m1id, rep)
    check("reply obyekti to'ldirildi", rep and rep["message"]["reply"] and rep["message"]["reply"]["id"] == m1id and rep["message"]["reply"]["content"] == "Birinchi xabar", rep)
    repid = rep["message"]["id"]
    await recv_until(wsB, "message", 2.0)
    await sync(wsA); await sync(wsB); await sync(wsC)

    # --- 2. reaksiyalar ---
    await wsA.send(json.dumps({"type": "message", "chat_id": cidAB, "msg_type": "text", "content": "Reaksiya uchun"}))
    m3, _ = await recv_until(wsB, "message", 2.0, lambda x: x["message"]["content"] == "Reaksiya uchun")
    m3id = m3["message"]["id"]; await recv_until(wsA, "message", 2.0)
    await wsB.send(json.dumps({"type": "reaction", "message_id": m3id, "emoji": "👍"}))
    rc, _ = await recv_until(wsA, "reactions", 2.0, lambda x: x["message_id"] == m3id)
    check("B reaksiyasi A ga keldi", rc is not None and rc["reactions"] and rc["reactions"][0]["emoji"] == "👍" and rc["reactions"][0]["count"] == 1, rc)
    await recv_until(wsB, "reactions", 2.0)
    # xuddi shu emoji qayta -> olib tashlanadi
    await wsB.send(json.dumps({"type": "reaction", "message_id": m3id, "emoji": "👍"}))
    rc2, _ = await recv_until(wsA, "reactions", 2.0, lambda x: x["message_id"] == m3id)
    check("reaksiya toggle (olib tashlash)", rc2 is not None and rc2["reactions"] == [], rc2)
    # boshqa emoji, keyin almashtirish
    await wsB.send(json.dumps({"type": "reaction", "message_id": m3id, "emoji": "❤️"}))
    rc3, _ = await recv_until(wsA, "reactions", 2.0, lambda x: x["message_id"] == m3id)
    await wsB.send(json.dumps({"type": "reaction", "message_id": m3id, "emoji": "🔥"}))
    rc4, _ = await recv_until(wsA, "reactions", 2.0, lambda x: x["message_id"] == m3id)
    check("reaksiya almashtirildi (1 ta qoladi)", rc4 and len(rc4["reactions"]) == 1 and rc4["reactions"][0]["emoji"] == "🔥" and rc4["reactions"][0]["user_ids"] == [uB["id"]], rc4)
    # ruxsat etilmagan emoji
    await wsB.send(json.dumps({"type": "reaction", "message_id": m3id, "emoji": "💩"}))
    await sync(wsB)
    st, md = msgs(tA, cidAB)
    m3srv = [m for m in md["messages"] if m["id"] == m3id][0]
    check("ruxsat etilmagan emoji rad etildi", len(m3srv["reactions"]) == 1 and m3srv["reactions"][0]["emoji"] == "🔥", m3srv["reactions"])
    await sync(wsA); await recv_until(wsB, "reactions", 1.0, lambda x: x["message_id"] == m3id, ignore=("pong",)); await sync(wsA)

    # --- 3. qadash (pin) ---
    await wsA.send(json.dumps({"type": "pin_message", "message_id": m3id, "pinned": True}))
    pn, _ = await recv_until(wsB, "pins", 2.0, lambda x: x["chat_id"] == cidAB)
    check("pin B ga keldi", pn and any(p["id"] == m3id for p in pn["pins"]), pn)
    st, md = msgs(tB, cidAB)
    check("GET messages pins qaytaradi", any(p["id"] == m3id for p in md.get("pins", [])), md.get("pins"))
    # boshqa chat pinlari aralashmasin
    st, md2 = msgs(tC, cidAC)
    check("boshqa chatda pin yo'q", md2.get("pins") == [], md2.get("pins"))
    await wsA.send(json.dumps({"type": "pin_message", "message_id": m3id, "pinned": False}))
    pu, _ = await recv_until(wsB, "pins", 2.0, lambda x: x["chat_id"] == cidAB)
    check("pin olib tashlandi", pu and pu["pins"] == [], pu)
    await sync(wsA); await sync(wsB)

    # --- 4. yetkazilganlik / o'qilganlik / unread ---
    st, cl = http("GET", "/api/chats", token=tB)
    chat_b = [c for c in cl["chats"] if c["id"] == cidAB][0]
    check("unread: B da A yuborgan 2 ta o'qilmagan xabar", chat_b.get("unread", 0) == 2, chat_b.get("unread"))
    await wsA.send(json.dumps({"type": "message", "chat_id": cidAB, "msg_type": "text", "content": "O'qilishi kerak"}))
    m4, _ = await recv_until(wsB, "message", 2.0, lambda x: x["message"]["content"] == "O'qilishi kerak")
    m4id = m4["message"]["id"]
    check("onlayn B ga delivered_at qo'yildi", m4 and m4["message"]["delivered_at"] > 0, m4)
    await recv_until(wsA, "message", 2.0)
    st, cl = http("GET", "/api/chats", token=tB)
    un_before = [c for c in cl["chats"] if c["id"] == cidAB][0]["unread"]
    st, md = msgs(tA, cidAB)
    check("A ko'rinishida read_at hali 0", [m for m in md["messages"] if m["id"] == m4id][0]["read_at"] == 0)
    await wsB.send(json.dumps({"type": "read", "message_id": m4id}))
    rd, _ = await recv_until(wsA, "read", 2.0, lambda x: x["chat_id"] == cidAB and x["up_to_id"] == m4id)
    check("read hodisasi A ga keldi", rd is not None and rd.get("user_id") == uB["id"], rd)
    rd_self, _ = await recv_until(wsB, "read", 2.0, lambda x: x["chat_id"] == cidAB)
    check("read hodisasi B ga ham keldi (user_id bilan)", rd_self is not None and rd_self.get("user_id") == uB["id"], rd_self)
    st, md = msgs(tA, cidAB)
    got = {m["id"]: m for m in md["messages"]}
    check("A ko'rinishida read_at o'rnatildi", got[m4id]["read_at"] > 0, got[m4id])
    check("avvalgi xabarlar ham read bo'ldi", all(got[i]["read_at"] > 0 for i in (m1id, m3id) if i in got), [(i, got.get(i, {}).get("read_at")) for i in (m1id, m3id)])
    st, cl = http("GET", "/api/chats", token=tB)
    un_after = [c for c in cl["chats"] if c["id"] == cidAB][0]["unread"]
    check("unread 0 ga tushdi", un_before > 0 and un_after == 0, (un_before, un_after))

    # --- 5. o'chirish: men uchun ---
    await sync(wsA); await sync(wsB); await sync(wsC)
    await wsB.send(json.dumps({"type": "delete_message", "message_id": m1id, "mode": "me"}))
    dme, _ = await recv_until(wsB, "message_deleted", 2.0, lambda x: x["message_id"] == m1id)
    check("B ga message_deleted (for_all=False)", dme and dme.get("for_all") is False, dme)
    other, _ = await recv_until(wsA, "message_deleted", 1.0, lambda x: x["message_id"] == m1id)
    check("A ga 'men uchun' o'chirish haqida xabar kelmadi", other is None, other)
    st, mdb = msgs(tB, cidAB); st, mda = msgs(tA, cidAB)
    check("B ro'yxatida m1 yo'q", all(m["id"] != m1id for m in mdb["messages"]))
    check("A ro'yxatida m1 bor", any(m["id"] == m1id for m in mda["messages"]))
    # javobi o'chirilgan xabar -> B da reply "deleted" ko'rinadi
    rb = [m for m in mdb["messages"] if m["id"] == repid]
    check("javob xabari va reply saqlanib qoldi", rb and rb[0]["reply"] and rb[0]["reply"]["content"] == "Birinchi xabar", rb)

    # --- 6. o'chirish: hamma uchun + pin tozalanadi ---
    await wsA.send(json.dumps({"type": "pin_message", "message_id": m4id, "pinned": True}))
    await recv_until(wsB, "pins", 2.0, lambda x: x["chat_id"] == cidAB)
    await recv_until(wsA, "pins", 2.0, lambda x: x["chat_id"] == cidAB)
    await wsA.send(json.dumps({"type": "delete_message", "message_id": m4id, "mode": "all"}))
    da, _ = await recv_until(wsA, "message_deleted", 2.0, lambda x: x["message_id"] == m4id)
    db_, _ = await recv_until(wsB, "message_deleted", 2.0, lambda x: x["message_id"] == m4id)
    check("A ga message_deleted (for_all=True)", da and da.get("for_all") is True, da)
    check("B ga message_deleted (for_all=True)", db_ and db_.get("for_all") is True, db_)
    st, mda = msgs(tA, cidAB); st, mdb = msgs(tB, cidAB)
    check("m4 ikkala ro'yxatdan o'chdi", all(m["id"] != m4id for m in mda["messages"]) and all(m["id"] != m4id for m in mdb["messages"]))
    check("o'chgan xabar pini ham tozalandi", all(p["id"] != m4id for p in mda["pins"]) and all(p["id"] != m4id for p in mdb["pins"]), (mda["pins"], mdb["pins"]))
    # o'chirilgan xabarga javob berib bo'lmaydi
    await wsB.send(json.dumps({"type": "message", "chat_id": cidAB, "msg_type": "text", "content": "O'chgan xabarga javob", "reply_to": m4id}))
    bad, _ = await recv_until(wsA, "message", 2.0, lambda x: x["message"]["content"] == "O'chgan xabarga javob")
    check("o'chirilgan xabarga reply_to tozalandi", bad and bad["message"]["reply_to"] == "" and bad["message"]["reply"] is None, bad)
    badid = bad["message"]["id"]
    await recv_until(wsB, "message", 1.5)
    # birovning xabarini 'hamma uchun' o'chirishga urinish -> faqat o'zi uchun bo'ladi
    await sync(wsA)
    await wsB.send(json.dumps({"type": "delete_message", "message_id": m3id, "mode": "all"}))
    dme2, _ = await recv_until(wsB, "message_deleted", 2.0, lambda x: x["message_id"] == m3id)
    check("begona xabarni 'all' bilan o'chirish -> faqat men uchun", dme2 and dme2.get("for_all") is False, dme2)
    none_ev, _ = await recv_until(wsA, "message_deleted", 1.0, lambda x: x["message_id"] == m3id)
    check("A ga bu haqda event kelmadi", none_ev is None, none_ev)
    st, mda = msgs(tA, cidAB); st, mdb = msgs(tB, cidAB)
    check("m3 A da bor, B da yo'q", any(m["id"] == m3id for m in mda["messages"]) and all(m["id"] != m3id for m in mdb["messages"]))
    # tahrirlangan javobda reply saqlanadi
    await wsB.send(json.dumps({"type": "edit_message", "message_id": repid, "content": "Javob (tahrir)"}))
    ed, _ = await recv_until(wsA, "message_edited", 2.0, lambda x: x["message"]["id"] == repid)
    check("tahrirda reply obyekti saqlanadi", ed and ed["message"]["reply_to"] == m1id and ed["message"]["edited_at"] > 0, ed)
    await recv_until(wsB, "message_edited", 1.5)

    # --- 7. forward ---
    await sync(wsC); await wsA.send(json.dumps({"type": "ping"})); await recv_until(wsA, "pong", 1.5)
    await wsA.send(json.dumps({"type": "forward_message", "message_id": m3id, "to_chat_id": cidAC}))
    fw, _ = await recv_until(wsC, "message", 2.0, lambda x: x["message"]["chat_id"] == cidAC)
    check("forward C ga keldi", fw is not None, fw)
    fm = fw["message"] if fw else {}
    check("forwarded_from / name to'g'ri", fm.get("forwarded_from") == uA["id"] and fm.get("forwarded_name") == "TestAli" and fm.get("content") == "Reaksiya uchun", fm)
    # forward qilingan xabarni qayta forward qilish -> asl muallif saqlanadi
    fwid = fm.get("id")
    await wsA.send(json.dumps({"type": "forward_message", "message_id": fwid, "to_chat_id": cidAB}))
    fw2, _ = await recv_until(wsB, "message", 2.0, lambda x: x["message"].get("forwarded_from") == uA["id"])
    check("forward zanjiri asl muallifni saqlaydi", fw2 and fw2["message"]["forwarded_name"] == "TestAli", fw2)
    # ruxsat etilmagan foydalanuvchi forward qila olmaydi
    await sync(wsC)
    await wsC.send(json.dumps({"type": "forward_message", "message_id": m3id, "to_chat_id": cidAC}))
    await sync(wsC)
    st, mdc = msgs(tC, cidAC)
    check("begona xabarni forward qilib bo'lmaydi", sum(1 for m in mdc["messages"] if m["content"] == "Reaksiya uchun" and m.get("forwarded_from")) == 1, [m.get("content") for m in mdc["messages"]])
    # begona chatga forward qilib bo'lmaydi
    await wsC.send(json.dumps({"type": "forward_message", "message_id": fw["message"]["id"], "to_chat_id": cidAC, "user_id": uB["id"]}))
    await sync(wsC)

    # --- 8. ruxsatlar: begona foydalanuvchi reaksiya/pin qila olmaydi ---
    await sync(wsA); await sync(wsB)
    await wsC.send(json.dumps({"type": "reaction", "message_id": m3id, "emoji": "😂"}))
    await wsC.send(json.dumps({"type": "pin_message", "message_id": m3id, "pinned": True}))
    await wsC.send(json.dumps({"type": "read", "message_id": m3id}))
    await sync(wsC)
    st, mda = msgs(tA, cidAB)
    m3s = [m for m in mda["messages"] if m["id"] == m3id][0]
    check("begona reaksiya qo'sha olmadi", all(u != uC["id"] for r in m3s["reactions"] for u in r["user_ids"]), m3s["reactions"])
    check("begona pin qila olmadi", mda["pins"] == [], mda["pins"])
    stray, _ = await recv_until(wsA, "reactions", 0.6, lambda x: x["message_id"] == m3id)
    check("A ga begona reaksiya eventi kelmadi", stray is None, stray)

    await wsA.close(); await wsB.close(); await wsC.close()
    print(f"\nNATIJA: {passed} ta o'tdi, {failed} ta yiqildi")
    return 0 if failed == 0 else 1

if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
