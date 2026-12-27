#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Global messenjer serveri uchun to'liq avtomatik test."""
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

def http(method, path, data=None, headers=None, form=None, token=None):
    h = dict(headers or {})
    if token: h["X-Token"] = token
    body = None
    if form is not None:
        boundary = "----t" + uuid.uuid4().hex
        parts = []
        for k, v in form.items():
            if isinstance(v, tuple):
                fn, b, ct = v
                parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"; filename="{fn}"\r\nContent-Type: {ct}\r\n\r\n'.encode() + b + b"\r\n")
            else:
                parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
        body = b"".join(parts) + f"--{boundary}--\r\n".encode()
        h["Content-Type"] = f"multipart/form-data; boundary={boundary}"
    elif data is not None:
        body = json.dumps(data).encode()
        h["Content-Type"] = "application/json"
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

def put_code(phone, code, sent=1):
    con = sqlite3.connect(DB, timeout=5)
    t = int(time.time())
    con.execute("INSERT OR REPLACE INTO auth_codes(phone, code, expires_at, sent, attempts, created_at) VALUES (?,?,?,?,0,?)",
                (phone, code, t + 300, sent, t))
    con.commit(); con.close()

async def recv_until(ws, wanted, timeout=3.0, where=None):
    events = []
    loop = asyncio.get_event_loop()
    end = loop.time() + timeout
    while loop.time() < end:
        try:
            raw = await asyncio.wait_for(ws.recv(), timeout=max(0.05, end - loop.time()))
        except asyncio.TimeoutError:
            break
        d = json.loads(raw)
        events.append(d)
        if d.get("type") == wanted and (where is None or where(d)):
            return d, events
    return None, events

async def main():
    import websockets

    print("== 1. Asosiy ==")
    st, html = http("GET", "/")
    check("GET / -> 200", st == 200)
    check("Telegram UI sahifasi", b"authScreen" in html)
    st, h = http("GET", "/api/health")
    check("health", st == 200 and h.get("ok") is True, h)
    st, d = http("POST", "/api/auth/request_code", {"phone": "+998901112233"})
    check("bot tokenisiz request_code -> 503", st == 503, (st, d))

    print("== 2. Ro'yxatdan o'tish (telefon + kod) ==")
    put_code("998901112233", "123456")
    st, d = http("POST", "/api/auth/verify", {"phone": "998901112233", "code": "000000"})
    check("noto'g'ri kod -> 400", st == 400, (st, d))
    st, d = http("POST", "/api/auth/verify", {"phone": "998901112233", "code": "12345"})
    check("qisqa kod -> 400", st == 400, (st, d))
    st, d = http("POST", "/api/auth/verify", {"phone": "+998 90 111 22 33", "code": "123456"})
    check("Ali verify muvaffaqiyatli", st == 200 and d.get("is_new") is True and d.get("token"), (st, d))
    t1 = d["token"]; u1 = d["user"]
    st, d2 = http("POST", "/api/auth/verify", {"phone": "998901112233", "code": "123456"})
    check("kod qayta ishlatilmaydi", st == 400, (st, d2))

    st, d = http("GET", "/api/me", token=t1)
    check("me (tokensiz ism)", st == 200 and d["user"]["name_set"] is False, d)
    st, d = http("POST", "/api/profile", token=t1, form={"name": "Ali Valiyev"})
    check("profil ism saqlandi", st == 200 and d["user"]["name"] == "Ali Valiyev" and d["user"]["name_set"] is True, (st, d))
    st, d = http("POST", "/api/auth/verify", {"phone": "998901112233", "code": "999999"})
    check("kod yo'q -> 400", st == 400, (st, d))

    # Vali
    put_code("998902223344", "654321")
    st, d = http("POST", "/api/auth/verify", {"phone": "998902223344", "code": "654321"})
    check("Vali ro'yxatdan o'tdi", st == 200 and d.get("token"), (st, d))
    t2 = d["token"]; u2 = d["user"]
    http("POST", "/api/profile", token=t2, form={"name": "Vali Karimov"})

    # 3-foydalanuvchi ham global tizimda kira oladi
    put_code("998903334455", "111222")
    st, d = http("POST", "/api/auth/verify", {"phone": "998903334455", "code": "111222"})
    check("3-foydalanuvchi ham kiradi (global)", st == 200 and d.get("token"), (st, d))
    t3 = d["token"]; u3 = d["user"]
    http("POST", "/api/profile", token=t3, form={"name": "Hasan"})

    print("== 3. Qidiruv ==")
    st, d = http("GET", "/api/users?q=Vali", token=t1)
    check("kontaktsiz begona qidiruvda ko'rinmaydi", st == 200 and not d["users"], d)
    st, d = http("GET", "/api/users?q=2223344", token=t1)
    check("kontaktsiz telefon qidiruvda ko'rinmaydi", st == 200 and not d["users"], d)
    st, d = http("POST", "/api/contacts/add", {"phone": "998902223344"}, token=t1)
    check("Vali telefon orqali kontaktga qo'shildi", st == 200 and d["contact"]["id"] == u2["id"], (st, d))
    st, d = http("POST", "/api/contacts/add", {"phone": "998903334455"}, token=t1)
    check("Hasan telefon orqali kontaktga qo'shildi", st == 200 and d["contact"]["id"] == u3["id"], (st, d))
    st, d = http("GET", "/api/users?q=Vali", token=t1)
    check("kontakt bo'lgach ism bo'yicha qidiruv", st == 200 and any(u["id"] == u2["id"] for u in d["users"]), d)
    st, d = http("GET", "/api/users?q=2223344", token=t1)
    check("kontakt bo'lgach telefon bo'yicha qidiruv", st == 200 and any(u["id"] == u2["id"] for u in d["users"]), d)
    st, d = http("GET", "/api/users?q=Ali", token=t1)
    check("o'zini qidiruvda ko'rmaydi", st == 200 and not any(u["id"] == u1["id"] for u in d["users"]), d)

    print("== 4. Chat ochish ==")
    st, d = http("POST", "/api/chats/open", {"user_id": u2["id"]}, token=t1)
    check("Ali-Vali chat ochildi", st == 200 and d["chat"]["id"] and d["chat"]["peer"]["id"] == u2["id"], (st, d))
    cid12 = d["chat"]["id"]
    st, d = http("GET", "/api/chats", token=t2)
    check("Vali chatlar ro'yxatida", st == 200 and any(c["id"] == cid12 for c in d["chats"]), d)
    st, d = http("GET", f"/api/chats/{cid12}/messages", token=t3)
    check("begona chat xabarlari -> 403", st == 403, (st, d))
    st, d = http("POST", "/api/chats/open", {"user_id": u1["id"]}, token=t1)
    check("o'zi bilan chat -> 400", st == 400, (st, d))

    print("== 5. WebSocket + xabar + tahrirlash ==")
    ws1 = await websockets.connect(WS + "?token=" + t1)
    h1 = json.loads(await ws1.recv()); check("Ali hello", h1["type"] == "hello" and h1["me"]["id"] == u1["id"], h1)
    ws2 = await websockets.connect(WS + "?token=" + t2)
    h2 = json.loads(await ws2.recv()); check("Vali hello", h2["type"] == "hello", h2)
    pres, _ = await recv_until(ws1, "presence", 2.0, lambda x: x["user_id"] == u2["id"])
    check("presence online", pres and pres["online"] is True, pres)

    await ws1.send(json.dumps({"type": "message", "chat_id": cid12, "msg_type": "text", "content": "Salom Vali!"}))
    m, _ = await recv_until(ws2, "message", 2.0)
    check("Vali xabarni real-time oldi", m and m["message"]["content"] == "Salom Vali!" and m["message"]["chat_id"] == cid12, m)
    mid = m["message"]["id"]
    echo, _ = await recv_until(ws1, "message", 2.0)
    check("Ali echo oldi", echo and echo["message"]["id"] == mid, echo)

    # begona odam chatga xabar yubora olmaydi
    ws3 = await websockets.connect(WS + "?token=" + t3)
    await ws3.recv()
    await ws3.send(json.dumps({"type": "message", "chat_id": cid12, "msg_type": "text", "content": "Buzg'unchi"}))
    await ws3.send(json.dumps({"type": "ping"}))
    pong, evs = await recv_until(ws3, "pong", 1.5)
    check("begona chatga xabar yozolmaydi", pong is not None and not any(e.get("type") == "message" for e in evs), evs)
    await ws3.close()

    # tahrirlash
    await ws1.send(json.dumps({"type": "edit_message", "message_id": mid, "content": "Salom Vali! (tahrirlandi)"}))
    ed, _ = await recv_until(ws2, "message_edited", 2.0)
    check("Vali tahrirlangan xabarni real-time oldi", ed and ed["message"]["content"] == "Salom Vali! (tahrirlandi)" and ed["message"]["edited_at"] > 0, ed)
    ed_self, _ = await recv_until(ws1, "message_edited", 2.0)
    check("Ali o'z tahririni tasdiq oldi", ed_self and ed_self["message"]["id"] == mid, ed_self)

    # Vali Alining xabarini tahrirlay olmaydi
    await ws2.send(json.dumps({"type": "edit_message", "message_id": mid, "content": "Buzilgan"}))
    await ws2.send(json.dumps({"type": "ping"}))
    p2, evs2 = await recv_until(ws2, "pong", 1.5)
    check("begona xabarni tahrirlab bo'lmaydi", p2 is not None and not any(e.get("type") == "message_edited" for e in evs2), evs2)

    st, d = http("GET", f"/api/chats/{cid12}/messages", token=t2)
    mm = [x for x in d["messages"] if x["id"] == mid][0]
    check("tahrir SQLite'da saqlangan", mm["content"] == "Salom Vali! (tahrirlandi)" and mm["edited_at"] > 0, mm)

    print("== 6. Fayllar (ovoz/rasm/video) ==")
    st, up = http("POST", "/api/upload", token=t1, form={"file": ("voice.webm", b"AUDIO" * 40, "audio/webm")})
    check("ovoz yuklandi", st == 200 and up["kind"] == "voice", (st, up))
    st, up_img = http("POST", "/api/upload", token=t1, form={"file": ("rasm.png", b"\x89PNG\r\n\x1a\n" + b"0" * 64, "image/png")})
    check("rasm yuklandi", st == 200 and up_img["kind"] == "image", (st, up_img))
    st, up_vid = http("POST", "/api/upload", token=t1, form={"file": ("klip.mp4", b"VID" * 60, "video/mp4")})
    check("video yuklandi", st == 200 and up_vid["kind"] == "video", (st, up_vid))
    st, raw = http("GET", up["url"] + "?token=" + t1)
    check("fayl URL token bilan ochiladi", st == 200 and raw == b"AUDIO" * 40)
    st, raw = http("GET", up["url"])
    check("fayl URL tokensiz 401", st == 401 and isinstance(raw, dict), (st, raw))

    await ws1.send(json.dumps({"type": "message", "chat_id": cid12, "msg_type": "voice", "content": up["url"]}))
    vm, _ = await recv_until(ws2, "message", 2.0, lambda x: x["message"]["type"] == "voice")
    check("ovozli xabar relay", vm and vm["message"]["content"] == up["url"], vm)
    await ws1.send(json.dumps({"type": "message", "chat_id": cid12, "msg_type": "image", "content": up_img["url"]}))
    im, _ = await recv_until(ws2, "message", 2.0, lambda x: x["message"]["type"] == "image")
    check("rasm xabari relay", im and im["message"]["content"] == up_img["url"], im)

    print("== 7. Qo'ng'iroq signalizatsiyasi ==")
    await ws1.send(json.dumps({"type": "call", "chat_id": cid12, "call_id": "c1", "mode": "video"}))
    inc, _ = await recv_until(ws2, "call", 2.0)
    check("kiruvchi qo'ng'iroq", inc and inc["mode"] == "video" and inc["from_name"] == "Ali Valiyev" and inc["chat_id"] == cid12, inc)
    await ws2.send(json.dumps({"type": "call_accept", "chat_id": cid12, "call_id": "c1", "mode": "video"}))
    acc, _ = await recv_until(ws1, "call_accepted", 2.0)
    check("call_accept relay", acc and acc["call_id"] == "c1", acc)
    await ws1.send(json.dumps({"type": "rtc_offer", "chat_id": cid12, "call_id": "c1", "sdp": {"type": "offer", "sdp": "v=0"}}))
    off, _ = await recv_until(ws2, "rtc_offer", 2.0)
    check("offer relay", off and off["sdp"]["sdp"] == "v=0", off)
    await ws2.send(json.dumps({"type": "rtc_answer", "chat_id": cid12, "call_id": "c1", "sdp": {"type": "answer", "sdp": "v=0a"}}))
    ans, _ = await recv_until(ws1, "rtc_answer", 2.0)
    check("answer relay", ans and ans["sdp"]["sdp"] == "v=0a", ans)
    await ws1.send(json.dumps({"type": "rtc_ice", "chat_id": cid12, "call_id": "c1", "candidate": {"candidate": "cand"}}))
    ice, _ = await recv_until(ws2, "rtc_ice", 2.0)
    check("ice relay", ice and ice["candidate"]["candidate"] == "cand", ice)
    await ws1.send(json.dumps({"type": "peer_state", "chat_id": cid12, "mic": False, "cam": True}))
    ps, _ = await recv_until(ws2, "peer_state", 2.0)
    check("peer_state relay", ps and ps["mic"] is False, ps)
    await ws1.send(json.dumps({"type": "call_end", "chat_id": cid12, "call_id": "c1"}))
    ce, _ = await recv_until(ws2, "call_end", 2.0)
    check("call_end relay", ce and ce["call_id"] == "c1", ce)

    # oflayn foydalanuvchiga qo'ng'iroq
    await ws2.close()
    await recv_until(ws1, "presence", 2.0, lambda x: x["user_id"] == u2["id"] and x["online"] is False)
    st, d = http("POST", "/api/chats/open", {"user_id": u3["id"]}, token=t1)
    cid13 = d["chat"]["id"]
    ws3 = await websockets.connect(WS + "?token=" + t3)
    await ws3.recv()
    await ws3.close()
    await asyncio.sleep(0.4)
    await ws1.send(json.dumps({"type": "call", "chat_id": cid13, "call_id": "c2", "mode": "audio"}))
    pend, _ = await recv_until(ws1, "call_pending", 2.0)
    check("oflayn foydalanuvchiga call_pending (gudok davom etadi)", pend and pend.get("call_id") == "c2" and pend.get("offline") is True, pend)
    ws3 = await websockets.connect(WS + "?token=" + t3)
    await ws3.recv()
    inc, _ = await recv_until(ws3, "call", 2.0, lambda x: x.get("call_id") == "c2")
    check("kalon qaytganda jiringlash yetib boradi", inc and inc.get("from_id") == u1["id"], inc)
    deliv, _ = await recv_until(ws1, "call_delivered", 2.0, lambda x: x.get("call_id") == "c2")
    check("chaqiruvchiga call_delivered yuboriladi", deliv is not None, deliv)
    await ws3.send(json.dumps({"type": "call_accept", "chat_id": cid13, "call_id": "c2", "mode": "audio"}))
    acc, _ = await recv_until(ws1, "call_accepted", 2.0, lambda x: x.get("call_id") == "c2")
    check("oflayn qo'ng'iroq qabul qilindi", acc is not None, acc)
    await ws1.send(json.dumps({"type": "call_end", "chat_id": cid13, "call_id": "c2"}))
    ce, _ = await recv_until(ws3, "call_end", 2.0, lambda x: x.get("call_id") == "c2")
    check("qo'ng'iroq yakunlandi", ce is not None, ce)
    await ws3.close()

    print("== 8. Profil avatar ==")
    st, pr = http("POST", "/api/profile", token=t1, form={"name": "Ali Valiyev", "avatar": ("a.png", b"\x89PNG\r\n\x1a\n" + b"1" * 70, "image/png")})
    check("avatar yuklandi", st == 200 and pr["user"]["avatar"].startswith("/files/avatars/"), (st, pr))
    st, raw = http("GET", pr["user"]["avatar"] + "?token=" + t1)
    check("avatar URL token bilan ochiladi", st == 200)

    await ws1.close()

    print(f"\nNATIJA: {passed} ta o'tdi, {failed} ta yiqildi")
    return 0 if failed == 0 else 1

if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
