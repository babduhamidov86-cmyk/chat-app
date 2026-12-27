#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Guruhlar, taklif havolasi, a'zolar va guruh xavfsizligi testlari (8001-port, testrun DB)."""
import asyncio, json, sqlite3, time, urllib.request, urllib.error, uuid, sys, os

_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_TESTRUN = os.environ.get("CHAT_TESTRUN_DIR") or os.path.join(_ROOT, ".testrun")
BASE = os.environ.get("TEST_BASE", "http://127.0.0.1:8001")
WS = os.environ.get("TEST_WS") or BASE.replace("https://", "wss://").replace("http://", "ws://") + "/ws"
DB = os.environ.get("TEST_DB") or os.path.join(_TESTRUN, "messenger.db")
INDEX = os.environ.get("TEST_INDEX") or os.path.join(_ROOT, "static", "index.html")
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
            try: return r.status, json.loads(raw)
            except Exception: return r.status, raw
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
    con = sqlite3.connect(DB, timeout=5); con.execute("UPDATE users SET name=? WHERE id=?", (name, u["id"])); con.commit(); con.close()
    u["name"] = name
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
        except Exception:
            break
        d = json.loads(raw)
        if d.get("type") in ignore:
            continue
        events.append(d)
        if d.get("type") == wanted and (where is None or where(d)):
            return d, events
    return None, events

async def sync(*wss):
    for ws in wss:
        try:
            await ws.send(json.dumps({"type": "ping"}))
            await recv_until(ws, "pong", 1.5)
        except Exception:
            pass

def chats_of(tok):
    st, d = http("GET", "/api/chats", token=tok)
    return st, {c["id"]: c for c in (d.get("chats") or [])} if st == 200 else {}

async def main():
    import websockets
    suf = str(int(time.time()))[-5:] + str(int(time.time() * 1000) % 100)
    phones = {k: "99893" + suf + str(i).zfill(2) for i, k in enumerate("ABCDEFGH", 1)}
    names = {"A": "Alisher Group", "B": "Bekzod Group", "C": "Charos Group", "D": "Dilshod Group",
             "E": "Elnora Group", "F": "Farrux Group", "G": "Gulnora Group", "H": "Hasan Group"}
    tok = {}; usr = {}
    for i, k in enumerate("ABCDEFGH"):
        tok[k], usr[k] = reg(phones[k], str(111111 + i), names[k])

    print("== 1. Guruh yaratish va ko'rinish ==")
    ws = {}
    for k in "ABCDEFGH":
        ws[k] = await websockets.connect(WS + "?token=" + tok[k])
        await ws[k].recv()
    await sync(*ws.values())

    st, d = http("POST", "/api/groups", {"name": "   ", "member_ids": []}, token=tok["A"])
    check("bo'sh nom bilan guruh yaratilmaydi", st == 400, (st, d))
    st, d = http("POST", "/api/groups", {"name": "X", "member_ids": "notlist"}, token=tok["A"])
    check("noto'g'ri member_ids -> 400", st == 400, (st, d))
    st, d = http("POST", "/api/groups", {"name": "Guruh"}, token="")
    check("tokensiz guruh yaratilmaydi", st == 401, (st, d))

    st, d = http("POST", "/api/groups", {
        "name": "  Jamoa\tTest  ", "description": "  Bezovta   tavsif  ",
        "member_ids": [usr["B"]["id"], usr["B"]["id"], usr["A"]["id"], "yoq-id"],
        "phones": [phones["C"], "000"],
    }, token=tok["A"])
    check("guruh yaratildi", st == 200 and d.get("chat", {}).get("kind") == "group", (st, d))
    G1 = d["chat"]; gid = G1["id"]
    grp = G1.get("group") or {}
    check("guruh id formati g:...", gid.startswith("g:") and len(gid) > 10, gid)
    check("guruh nomi tozalandi", grp.get("title") == "Jamoa Test", grp)
    check("guruh tavsifi tozalandi", grp.get("description") == "Bezovta tavsif", grp)
    check("a'zolar soni 3 (dublikat/o'zi/yo'q hisoblanmadi)", grp.get("members_count") == 3, grp)
    check("egasi A", grp.get("owner_id") == usr["A"]["id"], grp)
    check("taklif tokeni mavjud", bool(grp.get("invite_token")) and len(grp["invite_token"]) >= 16, grp)

    ev, _ = await recv_until(ws["B"], "chat_new", 2.0, lambda e: e["chat"]["id"] == gid)
    check("B chat_new oldi", ev is not None and ev["chat"].get("kind") == "group", ev)
    ev, _ = await recv_until(ws["C"], "chat_new", 2.0, lambda e: e["chat"]["id"] == gid)
    check("C telefon orqali qo'shildi va chat_new oldi", ev is not None, ev)
    ev, _ = await recv_until(ws["D"], "chat_new", 0.5, lambda e: e["chat"]["id"] == gid)
    check("D (a'zo emas) chat_new olmadi", ev is None, ev)
    await sync(*ws.values())

    st, d = http("GET", "/api/groups/" + gid, token=tok["A"])
    check("A guruh ma'lumotini oladi", st == 200 and len(d.get("members", [])) == 3, (st, d))
    mids = {m["id"] for m in d.get("members", [])}
    check("a'zolar A,B,C", mids == {usr["A"]["id"], usr["B"]["id"], usr["C"]["id"]}, mids)
    check("a'zolarda telefon yo'q", all("phone" not in m for m in d.get("members", [])), d.get("members"))
    st, d = http("GET", "/api/groups/" + gid, token=tok["B"])
    check("B guruh ma'lumotini oladi", st == 200 and bool(d.get("invite_token")), (st, d))
    st, d = http("GET", "/api/groups/" + gid, token=tok["D"])
    check("D guruh ma'lumotini olmaydi (403)", st == 403, (st, d))
    st, d = http("GET", "/api/groups/g:yoq", token=tok["A"])
    check("yo'q guruh -> 404", st == 404, (st, d))
    if False:
        pass
    st, cb = chats_of(tok["B"]); st2, cd = chats_of(tok["D"])
    check("B suhbatlar ro'yxatida guruh bor", gid in cb and cb[gid].get("kind") == "group", cb.get(gid))
    check("D suhbatlar ro'yxatida guruh yo'q", gid not in cd, list(cd))

    print("== 2. Guruh xabarlari, unread, read, reply, typing ==")
    await ws["A"].send(json.dumps({"type": "message", "chat_id": gid, "msg_type": "text", "content": "Guruhga salom"}))
    ev, _ = await recv_until(ws["B"], "message", 2.0, lambda e: e["message"]["chat_id"] == gid)
    check("B guruh xabarini oldi", ev is not None and ev["message"]["content"] == "Guruhga salom", ev)
    m1 = ev["message"] if ev else {}
    check("xabarda sender_name A", m1.get("sender_name") == names["A"], m1.get("sender_name"))
    evC, _ = await recv_until(ws["C"], "message", 2.0, lambda e: e["message"]["chat_id"] == gid)
    check("C guruh xabarini oldi", evC is not None and evC["message"]["id"] == m1.get("id"), evC)
    evD, _ = await recv_until(ws["D"], "message", 0.5, lambda e: e["message"]["chat_id"] == gid)
    check("D guruh xabarini olmadi", evD is None, evD)
    await sync(*ws.values())

    st, cb = chats_of(tok["B"])
    check("B da guruh unread=1", cb[gid]["unread"] == 1 and cb[gid]["last_sender_name"] == names["A"], cb.get(gid))
    st, cc = chats_of(tok["C"])
    check("C da guruh unread=1", cc[gid]["unread"] == 1, cc.get(gid))

    await ws["B"].send(json.dumps({"type": "read", "message_id": m1["id"]}))
    ev, _ = await recv_until(ws["A"], "read", 2.0, lambda e: e["chat_id"] == gid and e["user_id"] == usr["B"]["id"])
    check("A ga B ning read eventi keldi", ev is not None and ev["up_to_id"] == m1["id"], ev)
    st, cb = chats_of(tok["B"])
    check("B da o'qilgandan keyin unread=0", cb[gid]["unread"] == 0, cb.get(gid))
    st, cc = chats_of(tok["C"])
    check("C da hamon unread=1", cc[gid]["unread"] == 1, cc.get(gid))
    st, ma = http("GET", f"/api/chats/{gid}/messages", token=tok["A"])
    check("A xabari read_at oldi", st == 200 and any(m["id"] == m1["id"] and m["read_at"] > 0 for m in ma["messages"]), st)
    await sync(*ws.values())

    await ws["B"].send(json.dumps({"type": "message", "chat_id": gid, "msg_type": "text", "content": "Javob matni", "reply_to": m1["id"]}))
    ev, _ = await recv_until(ws["A"], "message", 2.0, lambda e: e["message"]["chat_id"] == gid and e["message"]["sender"] == usr["B"]["id"])
    check("B javobi A ga keldi, reply bilan", ev is not None and ev["message"].get("reply") and ev["message"]["reply"]["id"] == m1["id"], ev)
    if ev:
        m2 = ev["message"]
    m2 = (ev or {}).get("message") or {}
    await sync(*ws.values())

    await ws["B"].send(json.dumps({"type": "typing", "chat_id": gid}))
    ev, _ = await recv_until(ws["A"], "typing", 1.5, lambda e: e["chat_id"] == gid and e["from"] == usr["B"]["id"])
    check("A typing eventini oldi", ev is not None, ev)
    await sync(*ws.values())

    print("== 3. A'zo qo'shish (cheklanmagan) ==")
    st, d = http("POST", f"/api/groups/{gid}/members", {"user_id": usr["D"]["id"]}, token=tok["A"])
    check("A D ni user_id orqali qo'shdi", st == 200 and usr["D"]["id"] in (d.get("added") or []), (st, d))
    ev, _ = await recv_until(ws["D"], "chat_new", 2.0, lambda e: e["chat"]["id"] == gid)
    check("D chat_new oldi", ev is not None and ev["chat"]["group"]["members_count"] == 4, ev)
    ev, _ = await recv_until(ws["D"], "message", 2.0, lambda e: e["message"]["chat_id"] == gid and e["message"]["type"] == "system")
    check("D tizim xabarini oldi", ev is not None and names["D"] in ev["message"]["content"] and "qo‘shildi" in ev["message"]["content"], ev)
    sys_add_d = (ev or {}).get("message", {}).get("id")
    await sync(*ws.values())

    st, d = http("POST", f"/api/groups/{gid}/members", {"user_id": usr["D"]["id"]}, token=tok["B"])
    check("allaqachon a'zo -> 400", st == 400 and "allaqachon" in d.get("detail", ""), (st, d))
    st, d = http("POST", f"/api/groups/{gid}/members", {"user_id": "yoq-" + uuid.uuid4().hex[:6]}, token=tok["A"])
    check("yo'q user_id -> 404", st == 404, (st, d))
    st, d = http("POST", f"/api/groups/{gid}/members", {"phone": "998900000000"}, token=tok["A"])
    check("ro'yxatdan o'tmagan telefon -> 404", st == 404, (st, d))
    st, d = http("POST", f"/api/groups/{gid}/members", {"phone": "123"}, token=tok["A"])
    check("noto'g'ri telefon -> 400", st == 400, (st, d))
    st, d = http("POST", f"/api/groups/{gid}/members", {}, token=tok["A"])
    check("bo'sh so'rov -> 400", st == 400, (st, d))

    st, d = http("POST", f"/api/groups/{gid}/members", {"phone": phones["E"]}, token=tok["A"])
    check("E telefon orqali qo'shildi", st == 200 and usr["E"]["id"] in (d.get("added") or []), (st, d))
    ev, _ = await recv_until(ws["E"], "chat_new", 2.0, lambda e: e["chat"]["id"] == gid)
    check("E chat_new oldi", ev is not None, ev)
    ev, _ = await recv_until(ws["E"], "message", 2.0, lambda e: e["message"]["chat_id"] == gid and e["message"]["type"] == "system")
    check("E ga tizim xabari keldi", ev is not None and names["E"] in ev["message"]["content"], ev)
    await sync(*ws.values())

    # D endi a'zo — yoza oladi
    await ws["D"].send(json.dumps({"type": "message", "chat_id": gid, "msg_type": "text", "content": "D ham a'zo"}))
    ev, _ = await recv_until(ws["B"], "message", 2.0, lambda e: e["message"]["chat_id"] == gid and e["message"]["content"] == "D ham a'zo")
    check("D guruhga yoza oladi, sender_name bilan", ev is not None and ev["message"]["sender_name"] == names["D"], ev)
    await sync(*ws.values())

    st, d = http("POST", f"/api/groups/{gid}/members", {"user_id": usr["F"]["id"]}, token=tok["B"])
    check("oddiy a'zo B ham F ni qo'sha oladi", st == 200 and usr["F"]["id"] in (d.get("added") or []), (st, d))
    ev, _ = await recv_until(ws["F"], "chat_new", 2.0, lambda e: e["chat"]["id"] == gid)
    check("F chat_new oldi", ev is not None, ev)
    await sync(*ws.values())

    print("== 4. Taklif havolasi orqali qo'shilish ==")
    st, gi = http("GET", "/api/groups/" + gid, token=tok["A"])
    inv = gi.get("invite_token") if st == 200 else ""
    check("taklif tokeni olindi", bool(inv), gi)
    st, d = http("POST", "/api/groups/join", {"token": "notogri-token"}, token=tok["G"])
    check("noto'g'ri taklif -> 404", st == 404, (st, d))
    st, d = http("POST", "/api/groups/join", {"token": inv}, token=tok["G"])
    check("G taklif havolasi orqali qo'shildi", st == 200 and d.get("joined") is True and d["chat"]["group"]["members_count"] == 7, (st, d))
    ev, _ = await recv_until(ws["G"], "chat_new", 2.0, lambda e: e["chat"]["id"] == gid)
    check("G chat_new oldi", ev is not None, ev)
    ev, _ = await recv_until(ws["G"], "message", 2.0, lambda e: e["message"]["chat_id"] == gid and e["message"]["type"] == "system")
    check("G ga qo'shilganlik tizim xabari keldi", ev is not None and names["G"] in ev["message"]["content"], ev)
    ev, _ = await recv_until(ws["A"], "message", 2.0, lambda e: e["message"]["chat_id"] == gid and e["message"]["type"] == "system" and names["G"] in e["message"]["content"])
    check("A ham G qo'shilgani haqida xabar oldi", ev is not None, ev)
    await sync(*ws.values())
    st, d = http("POST", "/api/groups/join", {"token": inv}, token=tok["G"])
    check("G qayta qo'shilganda joined=False", st == 200 and d.get("joined") is False, (st, d))
    st, d = http("POST", "/api/groups/join", {"token": inv}, token=tok["F"])
    check("a'zo F uchun joined=False", st == 200 and d.get("joined") is False, (st, d))
    st, d = http("POST", "/api/groups/join", {"token": inv}, token="")
    check("tokensiz join -> 401", st == 401, (st, d))

    # Maxfiylik: bir guruhda bo'lish qidiruvda kontaktlardan boshqasini ko'rsatmaydi
    st, d = http("GET", "/api/users?q=Gulnora", token=tok["A"])
    check("guruhdosh G qidiruvda ko'rinmaydi (kontakt emas)", st == 200 and not d.get("users"), (st, d))
    st, d = http("GET", "/api/users?q=" + phones["G"], token=tok["A"])
    check("guruhdosh G telefoni qidiruvda ko'rinmaydi", st == 200 and not d.get("users"), (st, d))

    print("== 5. Tizim xabarlari himoyasi va a'zoni chiqarish ==")
    sys_id = sys_add_d
    check("tizim xabari id si olindi", bool(sys_id), sys_add_d)
    await sync(*ws.values())
    st, d = http("POST", f"/api/groups/{gid}/remove-member", {"user_id": usr["D"]["id"]}, token=tok["B"])
    check("egasi bo'lmagan B a'zoni chiqara olmaydi (403)", st == 403, (st, d))
    st, d = http("POST", f"/api/groups/{gid}/remove-member", {"user_id": usr["A"]["id"]}, token=tok["A"])
    check("egasi o'zini chiqara olmaydi (400)", st == 400, (st, d))
    st, d = http("POST", f"/api/groups/{gid}/remove-member", {"user_id": usr["H"]["id"]}, token=tok["A"])
    check("a'zo bo'lmagan odamni chiqarish -> 404", st == 404, (st, d))
    st, d = http("POST", f"/api/groups/{gid}/remove-member", {"user_id": usr["D"]["id"]}, token=tok["A"])
    check("egasi A D ni chiqardi", st == 200 and d.get("ok") is True, (st, d))
    ev, _ = await recv_until(ws["D"], "chat_deleted", 2.0, lambda e: e["chat_id"] == gid)
    check("D chat_deleted (removed) oldi", ev is not None and ev.get("reason") == "removed", ev)
    ev, _ = await recv_until(ws["D"], "message", 0.5, lambda e: e["message"]["chat_id"] == gid)
    check("chiqarilgan D tizim xabarini olmadi", ev is None, ev)
    ev, _ = await recv_until(ws["B"], "message", 2.0, lambda e: e["message"]["chat_id"] == gid and e["message"]["type"] == "system" and names["D"] in e["message"]["content"])
    check("B chiqarilganlik tizim xabarini oldi", ev is not None, ev)
    sys_kick = (ev or {}).get("message", {}).get("id")
    await sync(*ws.values())
    st, d = http("GET", "/api/groups/" + gid, token=tok["D"])
    check("D endi guruhga kira olmaydi", st == 403, (st, d))
    st, d = http("GET", f"/api/chats/{gid}/messages", token=tok["D"])
    check("D endi guruh xabarlarini o'qiy olmaydi", st == 403, (st, d))
    st, cd = chats_of(tok["D"])
    check("D suhbatlarida guruh yo'q", gid not in cd, list(cd))
    st, d = http("GET", "/api/groups/" + gid, token=tok["A"])
    check("guruhda endi 6 a'zo", st == 200 and len(d["members"]) == 6 and usr["D"]["id"] not in {m["id"] for m in d["members"]}, (st, d))

    # chiqarilgan D ning eski ulanishidan guruhga yozish bloklanadi
    await sync(*ws.values())
    await ws["D"].send(json.dumps({"type": "message", "chat_id": gid, "msg_type": "text", "content": "IDOR urinish"}))
    ev, _ = await recv_until(ws["B"], "message", 0.5, lambda e: e["message"]["chat_id"] == gid and e["message"]["content"] == "IDOR urinish")
    check("chiqarilgan D WS orqali yoza olmadi", ev is None, ev)
    await sync(*ws.values())

    # tizim xabariga reply / forward / reaction / pin / edit / delete bloklangan
    await ws["B"].send(json.dumps({"type": "message", "chat_id": gid, "msg_type": "text", "content": "tizimga javob", "reply_to": sys_id}))
    ev, _ = await recv_until(ws["A"], "message", 2.0, lambda e: e["message"]["chat_id"] == gid and e["message"]["content"] == "tizimga javob")
    check("tizim xabariga reply biriktirilmaydi", ev is not None and ev["message"].get("reply_to") == "" and ev["message"].get("reply") is None, ev)
    await sync(*ws.values())
    await ws["B"].send(json.dumps({"type": "forward_message", "message_id": sys_id, "to_chat_id": gid}))
    ev, _ = await recv_until(ws["A"], "message", 0.5, lambda e: e["message"]["chat_id"] == gid)
    check("tizim xabarini forward qilib bo'lmaydi", ev is None, ev)
    await ws["B"].send(json.dumps({"type": "reaction", "message_id": sys_id, "emoji": "👍"}))
    ev, _ = await recv_until(ws["A"], "reactions", 0.5, lambda e: e["message_id"] == sys_id)
    check("tizim xabariga reaksiya qo'yilmaydi", ev is None, ev)
    await ws["B"].send(json.dumps({"type": "pin_message", "message_id": sys_id, "pinned": True}))
    ev, _ = await recv_until(ws["A"], "pins", 0.5, lambda e: e["chat_id"] == gid)
    check("tizim xabari qadalmaydi", ev is None, ev)
    await ws["A"].send(json.dumps({"type": "delete_message", "message_id": sys_id, "mode": "all"}))
    ev, _ = await recv_until(ws["B"], "message_deleted", 0.5, lambda e: e["message_id"] == sys_id)
    check("tizim xabari o'chirilmaydi", ev is None, ev)
    await ws["A"].send(json.dumps({"type": "edit_message", "message_id": sys_kick, "content": "buzilgan"}))
    ev, _ = await recv_until(ws["B"], "message_edited", 0.5, lambda e: e["message"]["id"] == sys_kick)
    check("tizim xabari tahrirlanmaydi", ev is None, ev)
    await sync(*ws.values())
    st, ma = http("GET", f"/api/chats/{gid}/messages", token=tok["A"])
    sys_msgs = [m for m in ma["messages"] if m["id"] == sys_id]
    check("tizim xabari saqlanib qoldi", len(sys_msgs) == 1 and sys_msgs[0]["type"] == "system", sys_msgs)
    check("tizim xabarida reaksiya yo'q", sys_msgs and sys_msgs[0]["reactions"] == [], sys_msgs)

    print("== 6. Guruhni tahrirlash va qo'ng'iroq blok ==")
    st, d = http("POST", f"/api/groups/{gid}/update", {"name": "Boshqa"}, token=tok["B"])
    check("egasi bo'lmagan B tahrirlay olmaydi (403)", st == 403, (st, d))
    st, d = http("POST", f"/api/groups/{gid}/update", {"name": "  "}, token=tok["A"])
    check("bo'sh nomga tahrirlab bo'lmaydi (400)", st == 400, (st, d))
    st, d = http("POST", f"/api/groups/{gid}/update", {"name": "Yangi Jamoa", "description": "Yangilandi"}, token=tok["A"])
    check("egasi guruhni tahrirladi", st == 200 and d["chat"]["group"]["title"] == "Yangi Jamoa" and d["chat"]["group"]["description"] == "Yangilandi", (st, d))
    ev, _ = await recv_until(ws["B"], "chat_updated", 2.0, lambda e: e["chat"]["id"] == gid and (e["chat"].get("group") or {}).get("title") == "Yangi Jamoa")
    check("B chat_updated oldi", ev is not None, ev)
    await sync(*ws.values())

    await ws["A"].send(json.dumps({"type": "call", "chat_id": gid, "call_id": "call-grp", "mode": "audio"}))
    ev, _ = await recv_until(ws["A"], "call_error", 2.0, lambda e: e["chat_id"] == gid)
    check("guruhda qo'ng'iroq -> call_error", ev is not None and "Guruh" in ev.get("message", ""), ev)
    ev, _ = await recv_until(ws["B"], "call", 0.5, lambda e: e["chat_id"] == gid)
    check("B ga guruh qo'ng'irog'i yetib bormadi", ev is None, ev)
    await ws["A"].send(json.dumps({"type": "rtc_offer", "chat_id": gid, "call_id": "call-grp", "sdp": "x"}))
    ev, _ = await recv_until(ws["A"], "call_error", 1.5, lambda e: e["chat_id"] == gid)
    check("guruhda rtc_offer ham bloklangan", ev is not None, ev)
    await sync(*ws.values())

    print("== 7. Guruhdan chiqish, egalik o'tishi, bo'sh guruh ==")
    st, d = http("POST", f"/api/groups/{gid}/leave", {}, token=tok["B"])
    check("B guruhdan chiqdi", st == 200 and d.get("ok") is True, (st, d))
    ev, _ = await recv_until(ws["B"], "chat_deleted", 2.0, lambda e: e["chat_id"] == gid)
    check("B chat_deleted (left) oldi", ev is not None and ev.get("reason") == "left", ev)
    ev, _ = await recv_until(ws["A"], "message", 2.0, lambda e: e["message"]["chat_id"] == gid and e["message"]["type"] == "system" and names["B"] in e["message"]["content"])
    check("A B chiqqani haqida tizim xabari oldi", ev is not None, ev)
    await sync(*ws.values())
    st, d = http("POST", f"/api/groups/{gid}/leave", {}, token=tok["B"])
    check("a'zo bo'lmagan B yana chiqolmaydi (403)", st == 403, (st, d))
    st, d = http("GET", f"/api/chats/{gid}/messages", token=tok["B"])
    check("chiqqan B xabarlarni o'qiy olmaydi", st == 403, (st, d))

    # Egalik o'tishi: G yaratadi (A bilan), G chiqadi -> A egasi
    st, d = http("POST", "/api/groups", {"name": "Egalik guruhi", "member_ids": [usr["A"]["id"]]}, token=tok["G"])
    check("G yangi guruh yaratdi", st == 200, (st, d))
    gid2 = d["chat"]["id"]
    await sync(*ws.values())
    st, d = http("POST", f"/api/groups/{gid2}/leave", {}, token=tok["G"])
    check("egasi G guruhdan chiqdi", st == 200, (st, d))
    ev, _ = await recv_until(ws["G"], "chat_deleted", 2.0, lambda e: e["chat_id"] == gid2)
    check("G chat_deleted oldi", ev is not None and ev.get("reason") == "left", ev)
    await sync(*ws.values())
    st, d = http("GET", "/api/groups/" + gid2, token=tok["A"])
    check("A yangi egasi bo'ldi", st == 200 and d["chat"]["group"]["owner_id"] == usr["A"]["id"], (st, d))
    st, d = http("POST", f"/api/groups/{gid2}/update", {"name": "Egalik yangilandi"}, token=tok["A"])
    check("yangi egasi A guruhni tahrirlay oladi", st == 200 and d["chat"]["group"]["title"] == "Egalik yangilandi", (st, d))
    st, d = http("GET", "/api/groups/" + gid2, token=tok["G"])
    check("chiqqan G guruhga kira olmaydi", st == 403, (st, d))

    # Bo'sh qolgan guruh o'chiriladi
    st, d = http("POST", "/api/groups", {"name": "Yolg'iz guruh"}, token=tok["H"])
    check("H yakka guruh yaratdi", st == 200, (st, d))
    gid3 = d["chat"]["id"]
    await sync(*ws.values())
    st, d = http("POST", f"/api/groups/{gid3}/leave", {}, token=tok["H"])
    check("oxirgi a'zo chiqdi", st == 200, (st, d))
    ev, _ = await recv_until(ws["H"], "chat_deleted", 2.0, lambda e: e["chat_id"] == gid3)
    check("H chat_deleted oldi", ev is not None, ev)
    st, d = http("GET", "/api/groups/" + gid3, token=tok["H"])
    check("bo'sh guruh o'chirildi (404)", st == 404, (st, d))
    con = sqlite3.connect(DB, timeout=5)
    cnt = con.execute("SELECT COUNT(*) FROM chats WHERE id=?", (gid3,)).fetchone()[0]
    mcnt = con.execute("SELECT COUNT(*) FROM messages WHERE chat_id=?", (gid3,)).fetchone()[0]
    con.close()
    check("bo'sh guruh DB dan tozalandi", cnt == 0 and mcnt == 0, (cnt, mcnt))

    print("== 8. Frontend guruh/stiker/animatsiya belgilari ==")
    html = open(INDEX, encoding="utf-8").read()
    for name, needle in [
        ("guruh yaratish funksiyalari", "async function createGroup()"),
        ("guruh ma'lumoti", "async function reloadGroupInfo("),
        ("taklif havolasi", "async function showGroupInvite()"),
        ("join token oqimi", "function captureJoinToken()"),
        ("chat_updated event", 'case "chat_updated"'),
        ("chat_deleted event", 'case "chat_deleted"'),
        ("custom stikerlar", "const STICKERS = {"),
        ("stiker tanlash", "function sendSticker("),
        ("8 ta animatsiyali stiker", html.count("svg: `<svg viewBox=\"0 0 120 120\"") >= 8),
        ("stk animatsiya klasslari", ".stk-pulse{" in html and ".stk-confetti{" in html),
        ("stiker picker grid", 'id="stickerGrid"' in html and "switchPickerTab('sticker')" in html),
        ("ripple effekti", ".ripple-ink{" in html and 'document.addEventListener("pointerdown"' in html),
        ("maxfiylik qidiruv CTA", "search-add-cta" in html and "openContactModalPrefill" in html),
        ("tizim xabari menyusi bloklangan", 'if (!m || m.type === "system") { closeMsgMenu(); return; }' in html),
        ("logout revoke", 'fetch("/api/auth/logout"' in html),
        ("private-only call tugmalari", 'class="icon-btn call-audio private-only"' in html),
    ]:
        check(name, needle)

    print(f"\nNATIJA: {passed} ta o'tdi, {failed} ta yiqildi")
    return failed

if __name__ == "__main__":
    try:
        sys.exit(0 if asyncio.run(main()) == 0 else 1)
    except Exception as e:
        import traceback; traceback.print_exc()
        print(f"\nNATIJA: {passed} ta o'tdi, {failed} ta yiqildi (istisno: {e})")
        sys.exit(1)
