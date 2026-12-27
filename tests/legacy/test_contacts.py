#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Kontaktlar API testi (8001-port, testrun DB)."""
import json, sqlite3, time, urllib.request, urllib.error, os

_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_TESTRUN = os.environ.get("CHAT_TESTRUN_DIR") or os.path.join(_ROOT, ".testrun")
BASE = os.environ.get("TEST_BASE", "http://127.0.0.1:8001")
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
            return r.status, json.loads(r.read())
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
    return t, u

def main():
    suf = str(int(time.time()))[-6:]
    pa, pb = "99891" + suf + "01", "99891" + suf + "02"
    tA, uA = reg(pa, "111111", "KontaktAli")
    tB, uB = reg(pb, "222222", "KontaktVali")

    st, d = http("GET", "/api/contacts")
    check("tokensiz kontaktlar 401", st == 401, (st, d))
    st, d = http("GET", "/api/contacts", token=tA)
    check("bo'sh kontaktlar ro'yxati", st == 200 and d.get("contacts") == [], (st, d))

    st, d = http("POST", "/api/contacts/add", {"phone": ""}, token=tA)
    check("bo'sh raqam rad etildi", st == 400, (st, d))
    st, d = http("POST", "/api/contacts/add", {"phone": "123"}, token=tA)
    check("noto'g'ri raqam rad etildi", st == 400, (st, d))
    st, d = http("POST", "/api/contacts/add", {"phone": "99899" + suf + "99"}, token=tA)
    check("mavjud bo'lmagan raqam 404", st == 404, (st, d))
    st, d = http("POST", "/api/contacts/add", {"phone": pa}, token=tA)
    check("o'zini kontaktga qo'shib bo'lmaydi", st == 400 and "O‘zingizni" in d.get("detail", ""), (st, d))
    st, d = http("POST", "/api/contacts/add", {"user_id": uA["id"]}, token=tA)
    check("o'z ID sini qo'shib bo'lmaydi", st == 400, (st, d))

    st, d = http("POST", "/api/contacts/add", {"phone": "+" + pb}, token=tA)
    check("telefon orqali kontakt qo'shildi", st == 200 and d.get("added") and d["contact"]["id"] == uB["id"], (st, d))
    c = d.get("contact", {})
    check("kontaktda ism, raqam, chat_id, online bor",
          c.get("name") == "KontaktVali" and c.get("phone") == pb and c.get("chat_id") and "online" in c, c)

    st, d = http("GET", "/api/contacts", token=tA)
    check("A ro'yxatida 1 ta kontakt", st == 200 and len(d.get("contacts", [])) == 1 and d["contacts"][0]["id"] == uB["id"], d)
    st, d = http("GET", "/api/contacts", token=tB)
    check("B ro'yxati bo'sh (bir tomonlama)", st == 200 and d.get("contacts") == [], d)

    st, d = http("POST", "/api/contacts/add", {"user_id": uB["id"]}, token=tA)
    check("takror qo'shish idempotent", st == 200 and d.get("added"), (st, d))
    st, d = http("GET", "/api/contacts", token=tA)
    check("dublikat yo'q", len(d.get("contacts", [])) == 1, d)

    st, d = http("POST", "/api/contacts/remove", {"user_id": uB["id"]}, token=tA)
    check("kontaktdan o'chirish", st == 200 and d.get("ok"), (st, d))
    st, d = http("GET", "/api/contacts", token=tA)
    check("o'chirgach ro'yxat bo'sh", d.get("contacts") == [], d)

    st, d = http("POST", "/api/contacts/add", {"user_id": uB["id"]}, token=tB)
    check("B o'zini qo'sha olmaydi", st == 400, (st, d))

    # saqlanishi: yangi HTTP so'rovda ham kontakt turadi
    st, d = http("POST", "/api/contacts/add", {"user_id": uB["id"]}, token=tA)
    st, d = http("GET", "/api/contacts", token=tA)
    check("qayta qo'shilib saqlanadi", len(d.get("contacts", [])) == 1, d)

    # frontend statik tekshiruvlar
    st, html = None, urllib.request.urlopen(BASE + "/").read().decode("utf-8")
    for name in ["switchSideTab", "loadContacts", "renderContacts", "openContactModal", "addContactByPhone", "addCurrentPeerContact", "removeContact", "tg_last_chat", "resyncAfterReconnect", "handleSessionExpired"]:
        check("frontend: " + name, name in html)
    check("sahifada kontakt modal mavjud", 'id="contactModal"' in html and 'id="contactsView"' in html)

    print(f"\nNATIJA: {passed} ta o'tdi, {failed} ta yiqildi")
    return 0 if failed == 0 else 1

if __name__ == "__main__":
    raise SystemExit(main())
