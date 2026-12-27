#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""1.3 yangi funksiyalar: kanallar, saqlangan, sozlamalar, qurilmalar, oflayn qo'ng'iroq."""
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

def http(method, path, data=None, token=None, headers=None):
    h = dict(headers or {})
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
    con = sqlite3.connect(DB, timeout=5)
    con.execute("UPDATE users SET name=? WHERE id=?", (name, u["id"])); con.commit(); con.close()
    u["name"] = name
    return t, u

async def recv_until(ws, wanted, timeout=3.0, where=None):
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
        events.append(d)
        if d.get("type") == wanted and (where is None or where(d)):
            return d, events
    return None, events

async def open_ws(tok):
    import websockets
    ws = await websockets.connect(WS + "?token=" + tok)
    hello = json.loads(await asyncio.wait_for(ws.recv(), timeout=3))
    return ws, hello

async def close_ws(ws):
    try: await ws.close()
    except Exception: pass

async def main():
    suf = str(int(time.time()))[-5:] + str(int(time.time() * 1000) % 100)
    P = {k: "99894" + suf + str(i).zfill(2) for i, k in enumerate("ABCD", 1)}
    tok = {}; usr = {}
    for i, k in enumerate("ABCD"):
        tok[k], usr[k] = reg(P[k], str(211111 + i), f"{k} Foydalanuvchi")

    print("== 1. Sozlamalar ==")
    st, d = http("GET", "/api/settings")
    check("settings auth talab qiladi", st == 401, (st, d))
    st, d = http("GET", "/api/settings", token=tok["A"])
    s0 = d.get("settings") or {}
    check("sozlamalar standart qiymatlari", st == 200 and s0.get("last_seen_visible") is True and s0.get("sound_kind") == "aurora" and abs(s0.get("sound_volume", 0) - 0.7) < 1e-6, (st, d))
    wsA, _ = await open_ws(tok["A"])
    patch = {"last_seen_visible": False, "read_receipts": False, "sound_enabled": False, "sound_kind": "chime",
             "sound_volume": 0.35, "theme": "light", "enter_send": False, "animations": False, "typing_indicator": False}
    st, d = http("POST", "/api/settings", patch, token=tok["A"])
    s1 = d.get("settings") or {}
    check("sozlamalar saqlandi", st == 200 and all(s1.get(k) == v for k, v in patch.items()), (st, d))
    ev, _ = await recv_until(wsA, "settings", 2.0, lambda e: e.get("settings", {}).get("sound_kind") == "chime")
    check("sozlamalar WS dalda uzatiladi", ev is not None, ev)
    st, d = http("POST", "/api/settings", {"sound_volume": 99, "sound_kind": "", "noma_lum": 1}, token=tok["A"])
    s2 = d.get("settings") or {}
    check("noto'g'ri qiymatlar cheklandi", st == 200 and s2.get("sound_volume") == 1.0 and s2.get("sound_kind") == "chime" and "noma_lum" not in s2, (st, d))
    st, d = http("GET", "/api/settings", token=tok["A"])
    check("sozlamalar GET da saqlanib qoldi", st == 200 and d["settings"].get("theme") == "light" and d["settings"].get("enter_send") is False, d)
    await close_ws(wsA)

    print("== 2. Qurilmalar ==")
    st, d = http("GET", "/api/devices")
    check("devices auth talab qiladi", st == 401, (st, d))
    st, d = http("GET", "/api/devices", token=tok["A"], headers={"User-Agent": "TestAgent/1.0"})
    cur = d.get("current") or {}; hist = d.get("history") or []
    check("joriy qurilma ma'lumoti", st == 200 and cur.get("device") and cur.get("current") is True and cur.get("expires_at", 0) > int(time.time()), (st, d))
    check("kirish tarixida yozuv bor", len(hist) >= 1 and hist[0].get("device"), hist)
    st, d = http("POST", "/api/devices/clear", {}, token=tok["A"])
    check("tarix tozalandi", st == 200 and d.get("ok") is True, (st, d))
    st, d = http("GET", "/api/devices", token=tok["A"])
    check("tozalangandan keyin tarix bo'sh", st == 200 and (d.get("history") or []) == [], d)

    print("== 3. Kanallar ==")
    wsB, _ = await open_ws(tok["B"])
    st, d = http("POST", "/api/channels", {"name": "Nebula Kanal", "description": "Yangiliklar", "member_ids": [usr["B"]["id"]]}, token=tok["A"])
    ch = d.get("chat") or {}
    cid = ch.get("id", "")
    check("kanal yaratildi", st == 200 and ch.get("kind") == "channel" and cid.startswith("ch:") and ch["group"]["owner_id"] == usr["A"]["id"], (st, d))
    ev, _ = await recv_until(wsB, "chat_new", 2.0, lambda e: e.get("chat", {}).get("id") == cid)
    check("a'zo kanal haqida chat_new oldi", ev is not None, ev)

    wsB_events = []
    await wsB.send(json.dumps({"type": "message", "chat_id": cid, "msg_type": "text", "content": "B post"}))
    toast, _ = await recv_until(wsB, "toast", 2.0, lambda e: "kanal" in (e.get("message") or "").lower())
    check("kanalga oddiy a'zo post yubora olmaydi (toast)", toast is not None, toast)
    st, d = http("GET", f"/api/chats/{cid}/messages", token=tok["A"])
    check("ruxsatsiz post saqlanmadi", st == 200 and len(d.get("messages") or []) == 0, d)

    wsA, _ = await open_ws(tok["A"])
    await wsA.send(json.dumps({"type": "message", "chat_id": cid, "msg_type": "text", "content": "Birinchi post"}))
    mB, _ = await recv_until(wsB, "message", 2.0, lambda e: e.get("message", {}).get("content") == "Birinchi post")
    mA, _ = await recv_until(wsA, "message", 2.0, lambda e: e.get("message", {}).get("content") == "Birinchi post")
    m1 = (mA or mB or {}).get("message") or {}
    check("kanal egasi post yubordi va a'zo oldi", mB is not None and mA is not None and m1.get("id"), (mA, mB))

    wsC, _ = await open_ws(tok["C"])
    st, d = http("POST", f"/api/groups/{cid}/members", {"phone": P["C"]}, token=tok["A"])
    check("kanal egasi a'zo qo'shdi", st == 200 and usr["C"]["id"] in (d.get("added") or []), (st, d))
    evC, _ = await recv_until(wsC, "chat_new", 2.0, lambda e: e.get("chat", {}).get("id") == cid)
    check("yangi a'zo kanal chat_new oldi", evC is not None, evC)
    await recv_until(wsB, "chat_updated", 1.5, lambda e: e.get("chat", {}).get("id") == cid)

    await wsA.send(json.dumps({"type": "message", "chat_id": cid, "msg_type": "text", "content": "Ikkinchi post"}))
    mB2, _ = await recv_until(wsB, "message", 2.0, lambda e: e.get("message", {}).get("content") == "Ikkinchi post")
    mC2, _ = await recv_until(wsC, "message", 2.0, lambda e: e.get("message", {}).get("content") == "Ikkinchi post")
    m2 = (mC2 or mB2 or {}).get("message") or {}
    check("kanal posti barcha a'zolarga bordi", mB2 is not None and mC2 is not None, (mB2, mC2))

    # B o'qidi -> faqat egasi A read oladi, boshqa a'zo C olmaydi
    await wsB.send(json.dumps({"type": "read", "message_id": m2.get("id")}))
    rdA, _ = await recv_until(wsA, "read", 2.0, lambda e: e.get("chat_id") == cid and e.get("user_id") == usr["B"]["id"])
    check("kanal read faqat egasiga boradi", rdA is not None and rdA.get("up_to_id") == m2.get("id"), rdA)
    rdC, _ = await recv_until(wsC, "read", 0.7, lambda e: e.get("chat_id") == cid)
    check("kanal read boshqa a'zolarga oshkor bo'lmaydi", rdC is None, rdC)

    # B typing yubora olmaydi
    await wsB.send(json.dumps({"type": "typing", "chat_id": cid}))
    typA, _ = await recv_until(wsA, "typing", 0.6, lambda e: e.get("chat_id") == cid)
    check("kanalda typing bloklangan", typA is None, typA)

    # B pin qila olmaydi
    await wsB.send(json.dumps({"type": "pin_message", "message_id": m2.get("id"), "pinned": True}))
    await asyncio.sleep(0.3)
    st, d = http("GET", f"/api/chats/{cid}/messages", token=tok["A"])
    check("kanalda oddiy a'zo pin qila olmaydi", st == 200 and (d.get("pins") or []) == [], (st, d.get("pins") if st == 200 else d))

    # B kanalda qo'ng'iroq qila olmaydi
    await wsB.send(json.dumps({"type": "call", "chat_id": cid, "call_id": "chcall", "mode": "audio"}))
    errB, _ = await recv_until(wsB, "call_error", 2.0, lambda e: e.get("chat_id") == cid)
    check("kanalda qo'ng'iroq bloklangan", errB is not None and "Kanal" in (errB.get("message") or ""), errB)

    # C a'zo qo'sha olmaydi
    st, d = http("POST", f"/api/groups/{cid}/members", {"phone": P["D"]}, token=tok["C"])
    check("kanalda oddiy a'zo boshqa a'zoni qo'sha olmaydi (403)", st == 403, (st, d))

    # taklif havolasi orqali D kiradi
    st, d = http("GET", f"/api/groups/{cid}", token=tok["B"])
    inv = d.get("invite_token", "")
    check("kanal taklif tokeni mavjud", st == 200 and inv, (st, d))
    st, d = http("POST", "/api/groups/join", {"token": inv}, token=tok["D"])
    check("D taklif havolasi orqali kanalga qo'shildi", st == 200 and d.get("joined") is True and d["chat"]["kind"] == "channel", (st, d))

    # B kanaldan chiqadi
    st, d = http("POST", f"/api/groups/{cid}/leave", {}, token=tok["B"])
    check("B kanaldan chiqdi", st == 200, (st, d))
    delB, _ = await recv_until(wsB, "chat_deleted", 2.0, lambda e: e.get("chat_id") == cid)
    check("B chat_deleted oldi", delB is not None, delB)
    st, d = http("GET", f"/api/chats/{cid}/messages", token=tok["B"])
    check("chiqqan a'zo kanal xabarlarini ko'ra olmaydi", st == 403, (st, d))
    await close_ws(wsB)

    # Egasi A chiqsa egalik C ga o'tadi
    st, d = http("POST", f"/api/groups/{cid}/leave", {}, token=tok["A"])
    check("kanal egasi chiqdi", st == 200, (st, d))
    st, d = http("GET", f"/api/groups/{cid}", token=tok["C"])
    check("kanal egaligi C ga o'tdi", st == 200 and d["chat"]["group"]["owner_id"] == usr["C"]["id"], (st, d))
    await close_ws(wsA)
    wsC2, _ = await open_ws(tok["C"])
    st, d = http("POST", f"/api/groups/{cid}/update", {"name": "Yangi Nebula"}, token=tok["C"])
    check("yangi egasi kanalni tahrirladi", st == 200 and d["chat"]["group"]["title"] == "Yangi Nebula", (st, d))
    await wsC2.send(json.dumps({"type": "message", "chat_id": cid, "msg_type": "text", "content": "Yangi ega posti"}))
    own, _ = await recv_until(wsC2, "message", 2.0, lambda e: e.get("message", {}).get("content") == "Yangi ega posti")
    check("kanalning yangi egasi post yubora oladi", own is not None, own)
    await close_ws(wsC2)

    print("== 4. Saqlangan xabarlar ==")
    st, d = http("POST", "/api/saved/open", {}, token=tok["A"])
    saved = d.get("chat") or {}
    sid = saved.get("id", "")
    check("saqlangan xabarlar chati ochildi", st == 200 and saved.get("kind") == "saved" and sid == "s:" + usr["A"]["id"], (st, d))
    st, d2 = http("POST", "/api/saved/open", {}, token=tok["A"])
    check("saqlangan chat idempotent", st == 200 and d2["chat"]["id"] == sid, (st, d2))
    st, d = http("GET", f"/api/chats/{sid}/messages", token=tok["B"])
    check("boshqa foydalanuvchi saqlanganga kira olmaydi", st == 403, (st, d))

    wsA2, _ = await open_ws(tok["A"])
    await wsA2.send(json.dumps({"type": "message", "chat_id": sid, "msg_type": "text", "content": "Mening eslatmam"}))
    sm, _ = await recv_until(wsA2, "message", 2.0, lambda e: e.get("message", {}).get("chat_id") == sid)
    check("saqlanganga xabar yuborildi", sm is not None and sm["message"]["content"] == "Mening eslatmam", sm)
    # saqlangan xabarni yana saqlanganga uzatish
    await wsA2.send(json.dumps({"type": "forward_message", "message_id": sm["message"]["id"], "to_chat_id": sid}))
    fm, _ = await recv_until(wsA2, "message", 2.0, lambda e: e.get("message", {}).get("chat_id") == sid and e.get("message", {}).get("forwarded_from"))
    check("xabar saqlanganga uzatildi", fm is not None and fm["message"].get("forwarded_name"), fm)
    st, d = http("GET", f"/api/chats/{sid}/messages", token=tok["A"])
    check("saqlangan xabarlar ro'yxati", st == 200 and len(d.get("messages") or []) == 2, (st, d))
    await wsA2.send(json.dumps({"type": "call", "chat_id": sid, "call_id": "sc1", "mode": "audio"}))
    errS, _ = await recv_until(wsA2, "call_error", 2.0, lambda e: e.get("chat_id") == sid)
    check("saqlanganda qo'ng'iroq bloklangan", errS is not None, errS)
    await close_ws(wsA2)

    print("== 5. Oflayn qo'ng'iroq: bekor qilish va timeout/missed ==")
    st, d = http("POST", "/api/contacts/add", {"phone": P["B"]}, token=tok["A"])
    check("A B ni kontaktga qo'shdi", st == 200, (st, d))
    st, d = http("POST", "/api/chats/open", {"user_id": usr["B"]["id"]}, token=tok["A"])
    pcid = d["chat"]["id"]
    wsCall, _ = await open_ws(tok["A"])
    await wsCall.send(json.dumps({"type": "call", "chat_id": pcid, "call_id": "cancel1", "mode": "audio"}))
    pend, _ = await recv_until(wsCall, "call_pending", 2.0, lambda e: e.get("call_id") == "cancel1")
    check("oflayn do'stga gudok (call_pending)", pend is not None and pend.get("offline") is True, pend)
    await wsCall.send(json.dumps({"type": "call_end", "chat_id": pcid, "call_id": "cancel1"}))
    await asyncio.sleep(0.4)
    con = sqlite3.connect(DB, timeout=5)
    row = con.execute("SELECT status FROM calls WHERE id=?", ("cancel1",)).fetchone(); con.close()
    check("bekor qilingan qo'ng'iroq declined", row and row[0] == "declined", row)
    wsB2, _ = await open_ws(tok["B"])
    noCall, _ = await recv_until(wsB2, "call", 0.8, lambda e: e.get("call_id") == "cancel1")
    check("bekor qilingan qo'ng'iroq uchun jiringlash yo'q", noCall is None, noCall)
    await close_ws(wsB2)

    # Timeout: 35 soniya kutamiz -> call_timeout + keyin kirganda missed_calls
    await wsCall.send(json.dumps({"type": "call", "chat_id": pcid, "call_id": "timeout1", "mode": "video"}))
    pend2, _ = await recv_until(wsCall, "call_pending", 2.0, lambda e: e.get("call_id") == "timeout1")
    check("timeout uchun call_pending keldi", pend2 is not None, pend2)
    tout, _ = await recv_until(wsCall, "call_timeout", 42.0, lambda e: e.get("call_id") == "timeout1")
    check("javobsiz qo'ng'iroq call_timeout oldi", tout is not None, tout)
    wsB3, _ = await open_ws(tok["B"])
    missed, _ = await recv_until(wsB3, "missed_calls", 3.0, lambda e: any(c.get("id") == "timeout1" for c in (e.get("calls") or [])))
    check("oflayn foydalanuvchi kirganda missed_calls push oldi", missed is not None and any(c.get("caller_id") == usr["A"]["id"] and c.get("mode") == "video" for c in missed.get("calls") or []), missed)
    await close_ws(wsB3)
    await close_ws(wsCall)

    print("== 6. Frontend yangi funksiyalar ==")
    html = open(INDEX, encoding="utf-8").read()
    for name, needle in [
        ("akkauntlar modal", 'id="accountsModal"'),
        ("3 tagacha akkaunt", "MAX_ACCOUNTS = 3"),
        ("akkaunt almashtirish", "function switchAccountByIndex("),
        ("yangi akkaunt qo'shish", "function startAddAccount("),
        ("bo'limlar paneli", 'id="sectionBar"'),
        ("bo'lim filtri", "function chatMatchesSection("),
        ("kanal yaratish", "function openChannelCreate("),
        ("kanal read-only", 'id="channelReadonly"'),
        ("sozlamalar modal", 'id="settingsModal"'),
        ("sozlamalar 6 tab", all(x in html for x in ['data-set="privacy"', 'data-set="chat"', 'data-set="sounds"', 'data-set="data"', 'data-set="folders"', 'data-set="devices"'])),
        ("tungi rejim", 'html[data-theme="light"]' in html and "function toggleNightMode("),
        ("tungi rejim saqlash", 'function applyTheme('),
        ("jildlar", "function addFolder(" and 'id="foldersList"'),
        ("qurilmalar", "function loadDevices(" and 'id="deviceHistory"'),
        ("xotira hisobi", "function refreshStorageInfo("),
        ("saqlangan xabarlar menyusi", 'id="savedMenuBtn"' and "function openSavedMessages("),
        ("push stack", 'id="pushStack"' and "function showMissedCalls("),
        ("call quality", 'id="callQuality"' and "function startQualityMonitor("),
        ("ko'p STUN", "stun:stun1.l.google.com:19302" in html and "iceCandidatePoolSize: 4" in html),
        ("offline call frontend", 'case "call_pending":' in html and 'case "call_delivered":' in html and 'case "call_timeout":' in html and 'case "missed_calls":' in html),
        ("yangi stikerlar", 'STICKERS' in html and html.count("svg: `<svg viewBox=\"0 0 120 120\"") >= 16),
    ]:
        check("frontend: " + name, bool(needle))

    print(f"\nNATIJA: {passed} ta o'tdi, {failed} ta yiqildi")
    return 0 if failed == 0 else 1

if __name__ == "__main__":
    try:
        raise SystemExit(asyncio.run(main()))
    except SystemExit:
        raise
    except Exception:
        import traceback; traceback.print_exc()
        print("NATIJA: 0 ta o'tdi, 1 ta yiqildi")
        raise SystemExit(1)
