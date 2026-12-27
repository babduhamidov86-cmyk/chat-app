#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Xavfsizlik va maxfiylik testlari (8001-port, testrun DB)."""
import asyncio, json, sqlite3, time, urllib.request, urllib.error, uuid, sys, http.client as httplib, hashlib, os

_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_TESTRUN = os.environ.get("CHAT_TESTRUN_DIR") or os.path.join(_ROOT, ".testrun")
BASE = os.environ.get("TEST_BASE", "http://127.0.0.1:8001")
HOST = os.environ.get("TEST_HOST") or BASE.split("://", 1)[-1]
WS = os.environ.get("TEST_WS") or BASE.replace("https://", "wss://").replace("http://", "ws://") + "/ws"
DB = os.environ.get("TEST_DB") or os.path.join(_TESTRUN, "messenger.db")
LOG = os.environ.get("TEST_LOG") or os.path.join(_TESTRUN, "server.log")
passed = failed = 0
SECRET_TOKEN = None
RUN_IP = "198.18.0." + str(os.getpid() % 250)

def check(name, cond, extra=""):
    global passed, failed
    if cond: passed += 1; print(f"  ✔ {name}")
    else: failed += 1; print(f"  ✘ {name} {extra}")

def http(method, path, data=None, token=None, headers=None, raw_headers=False):
    h = {"CF-Connecting-IP": RUN_IP}
    h.update(headers or {})
    if token: h["X-Token"] = token
    body = None
    if data is not None:
        if isinstance(data, (bytes, bytearray)):
            body = bytes(data)
        else:
            body = json.dumps(data).encode(); h.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(BASE + path, data=body, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            raw = r.read(); hd = {k.lower(): v for k, v in r.headers.items()}
            try: parsed = json.loads(raw)
            except Exception: parsed = raw
            return (r.status, parsed, hd) if raw_headers else (r.status, parsed)
    except urllib.error.HTTPError as e:
        raw = e.read(); hd = {k.lower(): v for k, v in e.headers.items()}
        try: parsed = json.loads(raw)
        except Exception: parsed = raw
        return (e.code, parsed, hd) if raw_headers else (e.code, parsed)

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

def multipart(fields=None, file_field=None):
    boundary = "----tgbound" + uuid.uuid4().hex
    out = b""
    for k, v in (fields or {}).items():
        out += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n").encode("utf-8")
    if file_field:
        name, filename, content, ctype = file_field
        out += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"; filename=\"{filename}\"\r\nContent-Type: {ctype}\r\n\r\n").encode("utf-8")
        out += content + b"\r\n"
    out += f"--{boundary}--\r\n".encode()
    return out, "multipart/form-data; boundary=" + boundary

def upload(token, filename, content, ctype, field="file"):
    body, ct = multipart(file_field=(field, filename, content, ctype))
    h = {"Content-Type": ct, "CF-Connecting-IP": RUN_IP}
    if token: h["X-Token"] = token
    req = urllib.request.Request(BASE + "/api/upload", data=body, headers=h, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        raw = e.read()
        try: return e.code, json.loads(raw)
        except Exception: return e.code, raw

def upload_profile(token, fields=None, file_field=None):
    body, ct = multipart(fields=fields, file_field=file_field)
    h = {"Content-Type": ct, "CF-Connecting-IP": RUN_IP}
    if token: h["X-Token"] = token
    req = urllib.request.Request(BASE + "/api/profile", data=body, headers=h, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        raw = e.read()
        try: return e.code, json.loads(raw)
        except Exception: return e.code, raw

def hconn(timeout=15):
    _h, _p = HOST.rsplit(":", 1)
    return httplib.HTTPConnection(_h, int(_p), timeout=timeout)

def raw_http(method, path, headers=None, body=None):
    conn = hconn(timeout=15)
    try:
        conn.request(method, path, body=body, headers=headers or {})
        r = conn.getresponse()
        data = r.read(); hd = {k.lower(): v for k, v in r.getheaders()}
        return r.status, data, hd
    finally:
        conn.close()

async def recv_until(ws, wanted, timeout=2.5, where=None):
    loop = asyncio.get_event_loop(); end = loop.time() + timeout; events = []
    while loop.time() < end:
        try:
            raw = await asyncio.wait_for(ws.recv(), timeout=max(0.05, end - loop.time()))
        except asyncio.TimeoutError:
            break
        except Exception:
            break
        d = json.loads(raw); events.append(d)
        if d.get("type") == wanted and (where is None or where(d)):
            return d, events
    return None, events

async def sync(ws):
    try:
        await ws.send(json.dumps({"type": "ping"})); await recv_until(ws, "pong", 1.5)
    except Exception:
        pass

def now(): return int(time.time())

async def main():
    global SECRET_TOKEN
    import websockets
    from websockets.exceptions import ConnectionClosed
    suf = str(int(time.time()))[-5:] + str(int(time.time() * 1000) % 100)
    P = lambda i: "99894" + suf + str(i).zfill(2)
    tA, uA = reg(P(1), "111111", "Xavfsiz Ali")
    tB, uB = reg(P(2), "222222", "Xavfsiz Vali")
    SECRET_TOKEN = tA

    print("== 1. Token saqlash, expiry, legacy upgrade ==")
    con = sqlite3.connect(DB, timeout=5)
    row = con.execute("SELECT token, token_expires FROM users WHERE id=?", (uA["id"],)).fetchone()
    con.close()
    expected_hash = hashlib.sha256(("tg-msg:" + tA).encode()).hexdigest()
    check("DB da ochiq token saqlanmaydi", row[0] != tA and row[0] == expected_hash, row[0][:12])
    check("token sha256 hash ko'rinishida", len(row[0]) == 64 and all(c in "0123456789abcdef" for c in row[0]), row[0][:16])
    check("token muddati ~90 kun", abs(row[1] - (now() + 90 * 86400)) < 120, row[1] - now())

    st, d = http("GET", "/api/me", token=tA)
    check("X-Token header bilan /api/me ishlaydi", st == 200 and d["user"]["id"] == uA["id"] and d["user"].get("phone") == P(1), (st, d))
    st, d = http("GET", "/api/me?token=" + tA)
    check("API da URL query token qabul qilinmaydi", st == 401, (st, d))
    st, d = http("GET", "/api/me", token="buzilgan-token")
    check("noto'g'ri token -> 401", st == 401, (st, d))
    for path, method, body in [("/api/chats", "GET", None), ("/api/contacts", "GET", None), ("/api/upload", "POST", {}),
                               ("/api/chats/open", "POST", {"user_id": uB["id"]}), ("/api/groups", "POST", {"name": "x"})]:
        st, d = http(method, path, body, token="")
        check(f"tokensiz {method} {path} -> 401", st == 401, (st, d))

    # Legacy raw token (token_expires=0) avtomatik hashga o'tadi va expiry oladi
    leg_tok = "legacy_" + uuid.uuid4().hex
    leg_id = uuid.uuid4().hex; leg_phone = P(3)
    con = sqlite3.connect(DB, timeout=5)
    con.execute("INSERT INTO users(id, phone, name, avatar, token, created_at, last_seen, token_expires) VALUES (?,?,?,?,?,?,?,0)",
                (leg_id, leg_phone, "Legacy User", "", leg_tok, now(), now()))
    con.commit(); con.close()
    st, d = http("GET", "/api/me", token=leg_tok)
    check("legacy raw token bilan kirish ishlaydi", st == 200 and d["user"]["id"] == leg_id, (st, d))
    con = sqlite3.connect(DB, timeout=5)
    lr = con.execute("SELECT token, token_expires FROM users WHERE id=?", (leg_id,)).fetchone(); con.close()
    check("legacy token hashga o'tdi", lr[0] == hashlib.sha256(("tg-msg:" + leg_tok).encode()).hexdigest() and lr[0] != leg_tok, lr[0][:12])
    check("legacy tokenga 90 kun expiry qo'yildi", abs(lr[1] - (now() + 90 * 86400)) < 120, lr[1] - now())
    st, d = http("GET", "/api/me", token=leg_tok)
    check("legacy token keyingi so'rovlarda ham ishlaydi", st == 200 and d["user"]["id"] == leg_id, (st, d))

    # Muddati o'tgan token
    tExp, uExp = reg(P(4), "444444", "Muddati O'tgan")
    con = sqlite3.connect(DB, timeout=5); con.execute("UPDATE users SET token_expires=? WHERE id=?", (now() - 5, uExp["id"])); con.commit(); con.close()
    st, d = http("GET", "/api/me", token=tExp)
    check("muddati o'tgan token -> 401", st == 401, (st, d))
    ws_bad = await websockets.connect(WS + "?token=" + tExp)
    try:
        await ws_bad.recv(); code_bad = None
    except ConnectionClosed as ce:
        code_bad = ce.rcvd.code if ce.rcvd else ce.code
    check("muddati o'tgan token WS -> 4401", code_bad == 4401, code_bad)

    print("== 2. Logout / qayta kirish revoke va WS yopilishi ==")
    tO, uO = reg(P(5), "555555", "Sessiya User")
    wsO = await websockets.connect(WS + "?token=" + tO)
    helloO = json.loads(await wsO.recv())
    check("WS ulanish va hello ishlaydi", helloO.get("type") == "hello" and helloO["me"]["id"] == uO["id"] and helloO["me"].get("phone") == P(5), helloO.get("type"))
    st, d = http("POST", "/api/auth/logout", token=tO)
    check("logout 200", st == 200 and d.get("ok") is True, (st, d))
    st, d = http("GET", "/api/me", token=tO)
    check("logoutdan keyin token 401", st == 401, (st, d))
    try:
        await asyncio.wait_for(wsO.recv(), timeout=2.5)
        closed_code = None
    except ConnectionClosed as ce:
        closed_code = ce.rcvd.code if ce.rcvd else ce.code
    except Exception:
        closed_code = "boshqa"
    check("logout faol WS ni 4401 bilan yopadi", closed_code == 4401, closed_code)
    con = sqlite3.connect(DB, timeout=5); tr = con.execute("SELECT token, token_expires FROM users WHERE id=?", (uO["id"],)).fetchone(); con.close()
    check("logout DB tokenni tozalaydi", tr[0] is None and tr[1] == 0, tr)
    ws_bad2 = await websockets.connect(WS + "?token=" + tO)
    try:
        await ws_bad2.recv(); c2 = None
    except ConnectionClosed as ce:
        c2 = ce.rcvd.code if ce.rcvd else ce.code
    check("logoutdan keyin WS 4401 bilan rad etiladi", c2 == 4401, c2)

    # Qayta login eski tokenni bekor qiladi va eski WS ni yopadi
    # P(4) avvaldan mavjud -> yangi kod qo'yib qayta kiramiz
    put_code(P(4), "777777")
    st, d = http("POST", "/api/auth/verify", {"phone": P(4), "code": "777777"})
    check("qayta login muvaffaqiyatli", st == 200 and d.get("token") and d.get("is_new") is False, (st, d))
    tExp2 = d["token"]
    st, d = http("GET", "/api/me", token=tExp)
    check("eski token qayta logindan keyin 401", st == 401, (st, d))
    st, d = http("GET", "/api/me", token=tExp2)
    check("yangi token ishlaydi, telefon bilan", st == 200 and d["user"].get("phone") == P(4), (st, d))

    # Re-login faol WS ni yopishi
    tR, uR = reg(P(6), "666666", "Relogin User")
    wsR = await websockets.connect(WS + "?token=" + tR); await wsR.recv()
    put_code(P(6), "666777")
    st, d = http("POST", "/api/auth/verify", {"phone": P(6), "code": "666777"})
    tR2 = d.get("token")
    try:
        await asyncio.wait_for(wsR.recv(), timeout=2.0); cr = None
    except ConnectionClosed as ce:
        cr = ce.rcvd.code if ce.rcvd else ce.code
    except Exception:
        cr = "boshqa"
    check("qayta kirish eski WS ni 4401 bilan yopadi", st == 200 and tR2 and cr == 4401, (st, cr))
    st, d = http("GET", "/api/me", token=tR)
    check("qayta kirish eski tokenni bekor qildi", st == 401, (st, d))

    print("== 3. OTP brute-force va qayta ishlatish ==")
    tOtp, uOtp = reg(P(7), "135790", "OTP User")
    # reg kodni ishlatib bo'ldi; yangi kod qo'yamiz va 5 marta xato urinamiz
    put_code(P(7), "246800")
    xip = {"CF-Connecting-IP": "203.0.113." + str(10 + int(time.time()) % 200)}
    last = None
    for i in range(5):
        st, d = http("POST", "/api/auth/verify", {"phone": P(7), "code": "000000"}, headers=xip)
        last = (st, d)
    check("5 marta xato kod 400 va urinishlar sanaladi", last[0] == 400 and "Qolgan urinishlar: 0" in last[1].get("detail", ""), last)
    st, d = http("POST", "/api/auth/verify", {"phone": P(7), "code": "246800"}, headers=xip)
    check("5 xatodan keyin to'g'ri kod ham 429", st == 429, (st, d))
    con = sqlite3.connect(DB, timeout=5); ar = con.execute("SELECT attempts FROM auth_codes WHERE phone=?", (P(7),)).fetchone(); con.close()
    check("DB da attempts=5", ar and ar[0] == 5, ar)
    # yangi kod muvaffaqiyatli kiradi va bir marta ishlaydi
    put_code(P(7), "112233")
    st, d = http("POST", "/api/auth/verify", {"phone": P(7), "code": "112233"}, headers={"CF-Connecting-IP": "203.0.113.250"})
    check("yangi kod bilan kirish 200", st == 200 and d.get("token"), (st, d))
    st, d = http("POST", "/api/auth/verify", {"phone": P(7), "code": "112233"}, headers={"CF-Connecting-IP": "203.0.113.251"})
    check("ishlatilgan kod qayta ishlamaydi", st == 400, (st, d))

    print("== 4. Maxfiylik: qidiruv, kontakt, open_chat, telefon ==")
    st, d = http("GET", "/api/users?q=" + urllib.parse.quote("Xavfsiz Vali"), token=tA)
    check("kontaktsiz ism bo'yicha qidiruv bo'sh", st == 200 and d.get("users") == [], (st, d))
    st, d = http("GET", "/api/users?q=" + P(2), token=tA)
    check("kontaktsiz telefon bo'yicha qidiruv bo'sh", st == 200 and d.get("users") == [], (st, d))
    st, d = http("GET", "/api/users?q=99894", token=tA)
    check("qisman telefon bo'yicha ham begona ko'rinmaydi", st == 200 and d.get("users") == [], (st, d))
    st, d = http("POST", "/api/chats/open", {"user_id": uB["id"]}, token=tA)
    check("kontaktsiz open_chat -> 403", st == 403, (st, d))
    st, d = http("POST", "/api/contacts/add", {"phone": "998999999999"}, token=tA)
    check("ro'yxatdan o'tmagan telefon -> 404", st == 404 and "topilmadi" in d.get("detail", ""), (st, d))
    st, d = http("POST", "/api/contacts/add", {"user_id": uuid.uuid4().hex}, token=tA)
    check("yo'q user_id kontakt -> 404", st == 404, (st, d))
    st, d = http("POST", "/api/contacts/add", {"phone": P(1)}, token=tA)
    check("o'zini kontaktga qo'shib bo'lmaydi", st == 400, (st, d))
    # B A ni kontaktga qo'shadi — A B ni ko'rmaydi
    st, d = http("POST", "/api/contacts/add", {"phone": P(1)}, token=tB)
    check("B A ni kontaktga qo'shdi (javobda telefon bor)", st == 200 and d["contact"]["id"] == uA["id"] and d["contact"].get("phone") == P(1), (st, d))
    st, d = http("GET", "/api/users?q=Xavfsiz", token=tB)
    check("B o'z kontaktini topadi, javobda telefon bor", st == 200 and len(d["users"]) == 1 and d["users"][0]["id"] == uA["id"] and d["users"][0].get("phone") == P(1), (st, d))
    st, d = http("GET", "/api/users?q=Xavfsiz", token=tA)
    check("A B ni hali ko'rmaydi (bir tomonlama)", st == 200 and d.get("users") == [], (st, d))
    st, d = http("POST", "/api/chats/open", {"user_id": uB["id"]}, token=tA)
    check("A kontaktsiz B bilan chat ocholmaydi", st == 403, (st, d))
    # A telefon orqali B ni qo'shadi
    st, d = http("POST", "/api/contacts/add", {"phone": P(2)}, token=tA)
    check("A B ni telefon orqali kontaktga qo'shdi", st == 200 and d["contact"]["id"] == uB["id"] and d["contact"].get("phone") == P(2), (st, d))
    st, d = http("POST", "/api/chats/open", {"user_id": uB["id"]}, token=tA)
    check("kontakt saqlangach chat ochiladi", st == 200 and d.get("chat"), (st, d))
    cid = d["chat"]["id"] if st == 200 else ""
    peer = (d.get("chat") or {}).get("peer") or {}
    check("chat peer javobida telefon yo'q", peer.get("id") == uB["id"] and "phone" not in peer, peer)
    st, d = http("GET", "/api/chats", token=tA)
    ct = next((c for c in d.get("chats", []) if c["id"] == cid), None) if st == 200 else None
    check("/api/chats peer ida telefon yo'q", ct is not None and "phone" not in (ct.get("peer") or {}), ct)
    st, d = http("GET", f"/api/chats/{cid}/messages", token=tA)
    check("chat messages peer ida telefon yo'q", st == 200 and "phone" not in ((d.get("chat") or {}).get("peer") or {}), (st, d if st != 200 else ""))
    st, d = http("GET", f"/api/chats/{cid}/messages", token=tExp2)
    check("begona shaxsiy chat xabarlarini o'qiy olmaydi (403)", st == 403, (st, d))
    # Kontaktni o'chirish qidiruvdan olib tashlaydi
    st, d = http("POST", "/api/contacts/remove", {"user_id": uB["id"]}, token=tA)
    check("kontakt o'chirildi", st == 200, (st, d))
    st, d = http("GET", "/api/users?q=Xavfsiz", token=tA)
    check("kontakt o'chirilgach qidiruvda ko'rinmaydi", st == 200 and d.get("users") == [], (st, d))
    st, d = http("GET", "/api/contacts", token=tB)
    check("B kontaktlari ro'yxatida A qoldi", st == 200 and any(c["id"] == uA["id"] for c in d.get("contacts", [])), (st, d))

    print("== 5. Maxfiylik: WS hello/presence ==")
    t1, u1 = reg(P(8), "888888", "WS Bir")
    t2, u2 = reg(P(9), "999999", "WS Ikki")
    t3, u3 = reg(P(10), "101010", "WS Uch")
    ws1 = await websockets.connect(WS + "?token=" + t1); h1 = json.loads(await ws1.recv())
    check("1-hello: onlayn ro'yxat bo'sh", h1.get("online") == [], h1.get("online"))
    ws2 = await websockets.connect(WS + "?token=" + t2); h2 = json.loads(await ws2.recv())
    check("2-hello: 1 ni ko'rmaydi", u1["id"] not in (h2.get("online") or []), h2.get("online"))
    ev, _ = await recv_until(ws1, "presence", 0.5, lambda e: e.get("user_id") == u2["id"])
    check("1 ga 2 ning presence eventi kelmadi", ev is None, ev)
    # 2 -> 1 kontakt
    st, d = http("POST", "/api/contacts/add", {"user_id": u1["id"]}, token=t2)
    check("2 1 ni kontaktga qo'shdi", st == 200, (st, d))
    ws2b = await websockets.connect(WS + "?token=" + t2); h2b = json.loads(await ws2b.recv())
    check("2-ning yangi hello'sida 1 onlayn ko'rinadi", u1["id"] in (h2b.get("online") or []), h2b.get("online"))
    ev, _ = await recv_until(ws1, "presence", 0.5, lambda e: e.get("user_id") == u2["id"])
    check("1 hali 2 ni ko'rmaydi (presence yo'q)", ev is None, ev)
    # 3 kiradi: 2 ko'rmaydi; keyin 2 3 ni kontaktga qo'shadi va 3 qayta ulanadi
    ws3 = await websockets.connect(WS + "?token=" + t3); h3 = json.loads(await ws3.recv())
    check("3-hello: 1/2 ni ko'rmaydi", u1["id"] not in (h3.get("online") or []) and u2["id"] not in (h3.get("online") or []), h3.get("online"))
    ev, _ = await recv_until(ws2b, "presence", 0.4, lambda e: e.get("user_id") == u3["id"])
    check("2 3 ning dastlabki presence'ini olmadi", ev is None, ev)
    st, d = http("POST", "/api/contacts/add", {"user_id": u3["id"]}, token=t2)
    check("2 3 ni kontaktga qo'shdi", st == 200, (st, d))
    await ws3.close()
    ev, _ = await recv_until(ws2b, "presence", 1.5, lambda e: e.get("user_id") == u3["id"] and e.get("online") is False)
    check("2 3 oflayn bo'lganini oldi", ev is not None, ev)
    ev1, _ = await recv_until(ws1, "presence", 0.4, lambda e: e.get("user_id") == u3["id"])
    check("1 3 ning presence'ini olmadi", ev1 is None, ev1)
    ws3b = await websockets.connect(WS + "?token=" + t3); h3b = json.loads(await ws3b.recv())
    check("3-hello: 2 ni ko'rmaydi (3 kontakt qo'shmagan)", u2["id"] not in (h3b.get("online") or []), h3b.get("online"))
    check("3-hello: 1 ni ko'rmaydi", u1["id"] not in (h3b.get("online") or []), h3b.get("online"))
    ev, _ = await recv_until(ws2b, "presence", 1.5, lambda e: e.get("user_id") == u3["id"] and e.get("online") is True)
    check("2 3 onlayn bo'lganini oldi (2 ning kontaktida)", ev is not None, ev)
    ev1, _ = await recv_until(ws1, "presence", 0.4, lambda e: e.get("user_id") == u3["id"])
    check("1 3 onlayn bo'lganini olmadi", ev1 is None, ev1)
    # 3 ham 2 ni kontaktga qo'shsa, endi uning hello'sida 2 ko'rinadi (lekin 1 emas)
    st, d = http("POST", "/api/contacts/add", {"user_id": u2["id"]}, token=t3)
    check("3 2 ni kontaktga qo'shdi", st == 200, (st, d))
    ws3c = await websockets.connect(WS + "?token=" + t3); h3c = json.loads(await ws3c.recv())
    check("3-hello: endi 2 onlayn ko'rinadi", u2["id"] in (h3c.get("online") or []), h3c.get("online"))
    check("3-hello: 1 hamon ko'rinmaydi", u1["id"] not in (h3c.get("online") or []), h3c.get("online"))
    for w in (ws1, ws2, ws2b, ws3b, ws3c):
        try: await w.close()
        except Exception: pass

    print("== 6. Fayl endpoint: auth, traversal, MIME, XSS ==")
    st, up = upload(tA, "salom.txt", b"Salom fayl <script>alert(1)</script>", "text/plain")
    check("txt fayl yuklandi", st == 200 and up.get("kind") == "file" and up.get("url", "").startswith("/files/"), (st, up))
    furl = up.get("url") if st == 200 else ""
    st, raw, hd = http("GET", furl, raw_headers=True)
    check("fayl tokensiz -> 401", st == 401, (st, raw))
    st, raw, hd = http("GET", furl + "?token=notogri", raw_headers=True)
    check("fayl noto'g'ri token bilan -> 401", st == 401, (st, raw))
    st, raw, hd = http("GET", furl + "?token=" + tA, raw_headers=True)
    check("fayl to'g'ri token bilan ochiladi", st == 200 and raw == b"Salom fayl <script>alert(1)</script>", (st, raw[:40]))
    check("txt Content-Disposition: attachment", "attachment" in hd.get("content-disposition", ""), hd.get("content-disposition"))
    check("fayl Content-Type text/plain", hd.get("content-type", "").startswith("text/plain"), hd.get("content-type"))
    check("fayl nosniff + sandbox CSP", hd.get("x-content-type-options") == "nosniff" and "sandbox" in hd.get("content-security-policy", ""), (hd.get("x-content-type-options"), hd.get("content-security-policy")))
    check("fayl Cache-Control private", "private" in hd.get("cache-control", ""), hd.get("cache-control"))
    st, raw, hd = http("GET", furl, token=tA, raw_headers=True)
    check("fayl X-Token header bilan ham ochiladi", st == 200 and raw.startswith(b"Salom"), (st, raw[:20]))

    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    st, upi = upload(tA, "rasm.png", png, "image/png")
    check("haqiqiy png yuklandi", st == 200 and upi.get("kind") == "image", (st, upi))
    if st == 200:
        st, raw, hd = http("GET", upi["url"] + "?token=" + tA, raw_headers=True)
        check("png inline ochiladi (attachment yo'q)", st == 200 and raw == png and "content-disposition" not in hd and hd.get("content-type") == "image/png", (st, hd.get("content-disposition"), hd.get("content-type")))
    st, d = upload(tA, "yolg'on.png", b"<html>salom</html>", "image/png")
    check("soxta rasm (magic mos emas) rad etildi", st == 400, (st, d))
    for fn, ct in [("x.html", "text/html"), ("x.svg", "image/svg+xml"), ("x.js", "application/javascript"),
                   ("x.php", "application/x-httpd-php"), ("x.exe", "application/octet-stream"),
                   ("x.xhtml", "application/xhtml+xml"), ("x.html", "image/png"), ("x.svg", "image/png"),
                   ("x.phtml", "text/plain"), ("x.wasm", "application/wasm"), ("x.jar", "application/java-archive")]:
        st, d = upload(tA, fn, b"<script>alert(1)</script>", ct)
        check(f"xavfli fayl rad etildi: {fn} ({ct})", st == 400, (st, d))
    st, d = upload("", "a.txt", b"salom", "text/plain")
    check("tokensiz upload -> 401", st == 401, (st, d))
    # Fayl nomidagi path traversal
    st, up2 = upload(tA, "../../qochish.txt", b"xavfsiz", "text/plain")
    check("path traversalli fayl nomi xavfsiz uuid ga aylanadi", st == 200 and "/" not in up2["url"][len("/files/"):] and ".." not in up2["url"] and "qochish" not in up2["url"], (st, up2))
    # JSON fayl ham attachment
    st, upj = upload(tA, "malumot.json", b'{"x":"<script>"}', "application/json")
    if st == 200:
        st, raw, hd = http("GET", upj["url"] + "?token=" + tA, raw_headers=True)
        check("json fayl attachment + sandbox bilan", st == 200 and "attachment" in hd.get("content-disposition", "") and "sandbox" in hd.get("content-security-policy", ""), (st, hd.get("content-disposition")))
    # Traversal urinishlari
    for bad_path in ["/files/../server.py?token=" + tA, "/files/avatars/../../server.py?token=" + tA,
                     "/files/%2e%2e/server.py?token=" + tA, "/files/%2e%2e%2fserver.py?token=" + tA,
                     "/files/..%5cserver.py?token=" + tA, "/files/%252e%252e/server.py?token=" + tA,
                     "/files/avatars/%2e%2e/%2e%2e/server.py?token=" + tA, "/files//etc/passwd?token=" + tA,
                     "/files/..?token=" + tA]:
        st, raw, hd = raw_http("GET", bad_path)
        check(f"traversal bloklandi: {bad_path.split('?')[0]}", st in (307, 400, 403, 404) and b"FastAPI" not in raw and b"Starlette" not in raw and b"BOT_TOKEN" not in raw, (st, raw[:60]))
    # Profil avatar tekshiruvi
    st, d = upload_profile(tA, fields={"name": "Xavfsiz Ali"}, file_field=("avatar", "soxta.png", b"<html>", "image/png"))
    check("profilga soxta rasm rad etildi", st == 400, (st, d))
    st, d = upload_profile(tA, fields={"name": "Xavfsiz Ali"}, file_field=("avatar", "x.svg", b"<svg onload=alert(1)>", "image/svg+xml"))
    check("profilga svg rad etildi", st == 400, (st, d))
    st, d = upload_profile(tA, fields={"name": "Xavfsiz Ali"}, file_field=("avatar", "avatar.png", png, "image/png"))
    check("profilga haqiqiy png qabul qilindi", st == 200 and d["user"].get("avatar", "").startswith("/files/avatars/"), (st, d))
    if st == 200:
        st, raw, hd = http("GET", d["user"]["avatar"] + "?token=" + tA, raw_headers=True)
        check("avatar token bilan ochiladi", st == 200 and raw == png, (st, raw[:20]))

    print("== 7. So'rov hajmi, Origin/CSRF, headerlar, rate-limit ==")
    # Katta Content-Length darhol 413
    conn = hconn(timeout=10)
    conn.putrequest("POST", "/api/upload", skip_host=True); conn.putheader("Host", HOST)
    conn.putheader("Content-Length", str(100 * 1024 * 1024 + 5 * 1024 * 1024))
    conn.putheader("Content-Type", "multipart/form-data; boundary=x"); conn.endheaders()
    r = conn.getresponse(); raw = r.read(); st_big = r.status; conn.close()
    check("100MB dan katta Content-Length -> 413", st_big == 413, (st_big, raw[:80]))
    conn = hconn(timeout=10)
    conn.putrequest("POST", "/api/chats/open", skip_host=True); conn.putheader("Host", HOST); conn.putheader("X-Token", tA)
    conn.putheader("Content-Length", "2000000"); conn.putheader("Content-Type", "application/json"); conn.endheaders()
    r = conn.getresponse(); raw = r.read(); st_big2 = r.status; conn.close()
    check("API ga 2MB Content-Length -> 413", st_big2 == 413, (st_big2, raw[:80]))
    # Chunked orqali 1MB dan oshib ketish
    def chunks():
        yield b"{" + b" " * (600 * 1024)
        yield b" " * (600 * 1024) + b"}"
    try:
        conn = hconn(timeout=10)
        conn.request("POST", "/api/chats/open", body=chunks(), headers={"X-Token": tA, "Content-Type": "application/json", "CF-Connecting-IP": RUN_IP}, encode_chunked=True)
        r = conn.getresponse(); raw = r.read(); st_ch = r.status; conn.close()
    except Exception as e:
        st_ch = "xato: " + str(e)[:50]
    check("chunked orqali 1MB dan oshgan so'rov -> 413", st_ch == 413, st_ch)

    # Origin tekshiruvi
    st, d = http("POST", "/api/contacts/add", {"user_id": uB["id"]}, token=tA, headers={"Origin": "https://evil.example"})
    check("begona Origin bilan POST -> 403", st == 403, (st, d))
    st, d = http("GET", "/api/contacts", token=tA)
    check("begona Origin so'rovi bajarilmadi", st == 200 and not any(c["id"] == uB["id"] for c in d.get("contacts", [])), d)
    st, d = http("POST", "/api/contacts/add", {"user_id": uB["id"]}, token=tA, headers={"Origin": "http://" + HOST})
    check("o'z Origin bilan POST ishlaydi", st == 200, (st, d))
    st, d = http("POST", "/api/contacts/remove", {"user_id": uB["id"]}, token=tA, headers={"Origin": "http://" + HOST})
    check("o'z Origin bilan remove ishlaydi", st == 200, (st, d))

    # Xavfsizlik headerlari
    st, raw, hd = http("GET", "/", raw_headers=True)
    check("bosh sahifa 200 HTML", st == 200 and hd.get("content-type", "").startswith("text/html"), (st, hd.get("content-type")))
    csp = hd.get("content-security-policy", "")
    check("CSP o'rnatilgan", "default-src 'self'" in csp and "frame-ancestors 'none'" in csp and "object-src 'none'" in csp, csp)
    check("X-Frame-Options DENY", hd.get("x-frame-options") == "DENY", hd.get("x-frame-options"))
    check("X-Content-Type-Options nosniff", hd.get("x-content-type-options") == "nosniff", hd.get("x-content-type-options"))
    check("Referrer-Policy no-referrer", hd.get("referrer-policy") == "no-referrer", hd.get("referrer-policy"))
    check("Permissions-Policy mavjud", "camera=(self)" in hd.get("permissions-policy", "") and "microphone=(self)" in hd.get("permissions-policy", ""), hd.get("permissions-policy"))
    check("COOP/CORP headerlari", hd.get("cross-origin-opener-policy") == "same-origin" and hd.get("cross-origin-resource-policy") == "same-origin", (hd.get("cross-origin-opener-policy"), hd.get("cross-origin-resource-policy")))
    check("index Cache-Control no-cache", "no-cache" in hd.get("cache-control", ""), hd.get("cache-control"))
    check("Server header oshkor qilinmaydi", "server" not in hd, hd.get("server"))
    st, raw, hd = http("GET", "/api/health", raw_headers=True)
    check("API javobida no-store", "no-store" in hd.get("cache-control", ""), hd.get("cache-control"))
    st, raw, hd = http("GET", "/api/health", headers={"CF-Visitor": '{"scheme":"https"}'}, raw_headers=True)
    check("HTTPS orqasida HSTS header", "max-age=" in hd.get("strict-transport-security", ""), hd.get("strict-transport-security"))
    st, raw, hd = http("GET", "/api/health", raw_headers=True)
    check("HTTP da HSTS yo'q", "strict-transport-security" not in hd, hd.get("strict-transport-security"))

    # WS: noto'g'ri Origin rad etiladi, noto'g'ri token 4401
    origin_blocked = False
    try:
        wse = await websockets.connect(WS + "?token=" + tA, additional_headers={"Origin": "https://evil.example"})
        await wse.recv(); await wse.close()
    except Exception:
        origin_blocked = True
    check("begona Origin bilan WS rad etildi", origin_blocked)
    ws_ok = await websockets.connect(WS + "?token=" + tA); hh = json.loads(await ws_ok.recv())
    check("to'g'ri Origin/header bilan WS ishlaydi", hh.get("type") == "hello" and hh["me"]["id"] == uA["id"], hh.get("type"))
    await ws_ok.close()
    wsnt = await websockets.connect(WS + "?token=umuman-yolgon")
    try:
        await wsnt.recv(); cbad = None
    except ConnectionClosed as ce:
        cbad = ce.rcvd.code if ce.rcvd else ce.code
    check("yaroqsiz token WS -> 4401", cbad == 4401, cbad)

    # Rate limit: request_code 8/600 sekund
    rip = {"CF-Connecting-IP": "198.51.100." + str(20 + int(time.time()) % 150), "Content-Type": "application/json"}
    statuses = []
    for i in range(9):
        st, d, hd = http("POST", "/api/auth/request_code", {"phone": "998900000001"}, headers=rip, raw_headers=True)
        statuses.append(st)
        last_hd = hd
    check("request_code: 8 ta so'rov o'tadi, 9-si 429", statuses[:8] == [503] * 8 and statuses[8] == 429, statuses)
    check("429 Retry-After header bilan", last_hd.get("retry-after") == "60", last_hd.get("retry-after"))

    # OTP server loglarida va tokenlar logda yo'q
    try:
        log = open(LOG, encoding="utf-8", errors="ignore").read()
    except Exception:
        log = ""
    check("server logda token yo'q", tA not in log and tO not in log and leg_tok not in log, "log topildi" if (tA in log) else "")
    check("server logda OTP kodlar yo'q", not any(c in log for c in ["246800", "112233", "777777", "666777"]), "")
    # Manba kodida OTP/token/telefon chop etilmasligi
    import re
    app_sources = [os.path.join(_ROOT, "server.py")]
    for _dp, _dn, _fn in os.walk(os.path.join(_ROOT, "backend")):
        if "__pycache__" in _dp or ".testrun" in _dp:
            continue
        app_sources += [os.path.join(_dp, f) for f in _fn if f.endswith(".py")]
    src = "\n".join(open(p, encoding="utf-8").read() for p in app_sources)
    check("print larda OTP/token/phone interpolatsiyasi yo'q", not re.search(r"print\([^\n]*\{[^}\n]*(?:code|token|otp|phone)", src, re.I), re.findall(r"print\([^\n]*\{[^}\n]*(?:code|token|otp|phone)[^\n]*", src, re.I)[:2])
    check("server.py da OTP kod logga yozilmaydi", "log" not in src.lower() or not re.search(r"(log|print)[^\n]*row\[.code.\]", src, re.I), "")

    print("== 8. Frontend maxfiylik/xavfsizlik statik tekshiruvi ==")
    html = open(os.environ.get("TEST_INDEX") or os.path.join(_ROOT, "static", "index.html"), encoding="utf-8").read()
    check("tashqi skript/rasm/CDN yo'q", not re.search(r'<(?:script|link|img)[^>]+(?:src|href)=["\']https?://', html), "")
    check("xabarlar esc() orqali chiqariladi", "function esc(s)" in html and "esc(m.content)" in html and "esc(rText)" in html)
    check("fayl URL lariga token asset() orqali qo'shiladi", "function asset(u)" in html and "asset(m.content)" in html and "setAvatar" in html)
    check("maxfiylik matni qidiruvda bor", "Maxfiylik: qidiruvda faqat sizning kontaktlaringiz" in html)
    check("WS 4401 sessiya tugashi bilan logout", "ev.code === 4401" in html and "function handleSessionExpired" in html)
    check("localStorage token bootda 401/403 da tozalanadi", 'if (e.status === 401 || e.status === 403)' in html)

    print(f"\nNATIJA: {passed} ta o'tdi, {failed} ta yiqildi")
    return failed

if __name__ == "__main__":
    import urllib.parse
    try:
        sys.exit(0 if asyncio.run(main()) == 0 else 1)
    except Exception as e:
        import traceback; traceback.print_exc()
        print(f"\nNATIJA: {passed} ta o'tdi, {failed} ta yiqildi (istisno: {e})")
        sys.exit(1)
