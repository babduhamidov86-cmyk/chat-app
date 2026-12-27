# -*- coding: utf-8 -*-
"""Asosiy integratsiya testlari (stdlib unittest + websockets).

Har bir test to'plami alohida jarayonda, vaqtinchalik ma'lumot papkasida
(CHAT_APP_DATA_DIR) server ishga tushiradi — production bazasiga tegmaydi.
"""
import asyncio
import json
import os
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class ServerProcess:
    def __init__(self, data_dir: Path):
        self.data_dir = data_dir
        self.port = _free_port()
        self.base = f"http://127.0.0.1:{self.port}"
        self.ws = f"ws://127.0.0.1:{self.port}/ws"
        self.db_path = data_dir / "messenger.db"
        env = dict(os.environ)
        env.update({
            "HOST": "127.0.0.1",
            "PORT": str(self.port),
            "CHAT_APP_DATA_DIR": str(data_dir),
            "TELEGRAM_BOT_TOKEN": "",
            "TELEGRAM_BOT_USERNAME": "",
        })
        self.log_path = data_dir / "server.log"
        self._log = open(self.log_path, "wb")
        self.proc = subprocess.Popen(
            [sys.executable, str(ROOT / "server.py")],
            cwd=str(ROOT), env=env, stdout=self._log, stderr=subprocess.STDOUT,
        )

    def wait_ready(self, timeout: float = 20.0) -> None:
        deadline = time.time() + timeout
        while time.time() < deadline:
            if self.proc.poll() is not None:
                raise RuntimeError("server.py erta to'xtadi:\n" + self.log_path.read_text(errors="replace")[-2000:])
            try:
                status, _ = self.http("GET", "/api/health")
                if status == 200:
                    return
            except Exception:
                pass
            time.sleep(0.15)
        raise RuntimeError("server.py tayyor bo'lmadi:\n" + self.log_path.read_text(errors="replace")[-2000:])

    def stop(self) -> None:
        if self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait(timeout=5)
        try:
            self._log.close()
        except Exception:
            pass

    def http(self, method: str, path: str, data=None, token: str = ""):
        headers = {}
        body = None
        if data is not None:
            body = json.dumps(data).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if token:
            headers["X-Token"] = token
        req = urllib.request.Request(self.base + path, data=body, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                raw = r.read()
                return r.status, json.loads(raw) if raw[:1] in (b"{", b"[") else raw
        except urllib.error.HTTPError as e:
            raw = e.read()
            try:
                return e.code, json.loads(raw)
            except Exception:
                return e.code, raw

    def put_code(self, phone: str, code: str) -> None:
        con = sqlite3.connect(str(self.db_path), timeout=5)
        t = int(time.time())
        con.execute(
            "INSERT OR REPLACE INTO auth_codes(phone, code, expires_at, sent, attempts, created_at) "
            "VALUES (?,?,?,?,0,?)",
            (phone, code, t + 300, 1, t),
        )
        con.commit()
        con.close()

    def verify(self, phone: str, code: str, name: str):
        self.put_code(phone, code)
        st, d = self.http("POST", "/api/auth/verify", {"phone": phone, "code": code})
        assert st == 200, (st, d)
        con = sqlite3.connect(str(self.db_path), timeout=5)
        con.execute("UPDATE users SET name = ? WHERE id = ?", (name, d["user"]["id"]))
        con.commit()
        con.close()
        return d["token"], d["user"]


class ApiIntegrationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="chat-app-test-"))
        cls.srv = ServerProcess(cls.tmp)
        cls.srv.wait_ready()

    @classmethod
    def tearDownClass(cls):
        cls.srv.stop()
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_01_health_index_and_headers(self):
        st, d = self.srv.http("GET", "/api/health")
        self.assertEqual(st, 200)
        self.assertTrue(d.get("ok"))

        req = urllib.request.Request(self.srv.base + "/")
        with urllib.request.urlopen(req, timeout=10) as r:
            html = r.read().decode("utf-8")
            csp = r.headers.get("Content-Security-Policy", "")
            self.assertEqual(r.status, 200)
        self.assertIn("<title>Telegram</title>", html)
        self.assertIn("initNewUI", html)
        self.assertIn("function bubbleHTML", html)
        self.assertNotRegex(html, r'<(?:script|link|img)[^>]+(?:src|href)=["\']https?://')
        self.assertIn("default-src 'self'", csp)
        self.assertIn("script-src 'self' 'unsafe-inline'", csp)

    def test_02_migrations_recorded(self):
        con = sqlite3.connect(str(self.srv.db_path))
        versions = [r[0] for r in con.execute("SELECT version FROM schema_migrations ORDER BY version")]
        tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        con.close()
        self.assertEqual(versions, [1, 2])
        for t in ("users", "chats", "chat_members", "messages", "calls", "contacts", "login_events"):
            self.assertIn(t, tables)

    def test_03_auth_verify_and_me(self):
        tok, user = self.srv.verify("998900000101", "123456", "TestAli")
        self.assertTrue(tok)
        self.assertTrue(user["id"])
        self.assertEqual(user["phone"], "998900000101")
        st, me = self.srv.http("GET", "/api/me", token=tok)
        self.assertEqual(st, 200)
        self.assertEqual(me["user"]["id"], user["id"])
        self.assertEqual(me["user"]["name"], "TestAli")
        self.assertIn("settings", me)
        st, _ = self.srv.http("GET", "/api/me")
        self.assertEqual(st, 401)

    def test_04_contacts_chat_and_ws_message_contract(self):
        async def scenario():
            import websockets

            ta, ua = self.srv.verify("998900000102", "123456", "Ali")
            tb, ub = self.srv.verify("998900000103", "123456", "Vali")
            st, _ = self.srv.http("POST", "/api/contacts/add", {"user_id": ub["id"]}, token=ta)
            self.assertEqual(st, 200)
            st, _ = self.srv.http("POST", "/api/contacts/add", {"user_id": ua["id"]}, token=tb)
            self.assertEqual(st, 200)
            st, opened = self.srv.http("POST", "/api/chats/open", {"user_id": ub["id"]}, token=ta)
            self.assertEqual(st, 200)
            cid = opened["chat"]["id"]

            async with websockets.connect(self.srv.ws + "?token=" + ta) as wa, \
                    websockets.connect(self.srv.ws + "?token=" + tb) as wb:
                self.assertEqual(json.loads(await wa.recv())["type"], "hello")
                self.assertEqual(json.loads(await wb.recv())["type"], "hello")
                client_id = "c-test-" + uuid.uuid4().hex[:8]
                await wa.send(json.dumps({
                    "type": "message", "chat_id": cid, "msg_type": "text",
                    "content": "Salom, Vali!", "client_id": client_id,
                }))
                # Ikkala tomonga ham echo keladi va client_id saqlanadi (optimistik UI shartnomasi)
                got = {}
                for _ in range(2):
                    raw = await asyncio.wait_for(wb.recv(), timeout=4)
                    ev = json.loads(raw)
                    if ev.get("type") == "message":
                        got["b"] = ev["message"]
                        break
                raw = await asyncio.wait_for(wa.recv(), timeout=4)
                eva = json.loads(raw)
                while eva.get("type") != "message":
                    raw = await asyncio.wait_for(wa.recv(), timeout=4)
                    eva = json.loads(raw)
                got["a"] = eva["message"]
                self.assertEqual(got["b"]["content"], "Salom, Vali!")
                self.assertEqual(got["a"]["id"], got["b"]["id"])
                self.assertEqual(got["a"]["client_id"], client_id)

            st, hist = self.srv.http("GET", f"/api/chats/{cid}/messages", token=tb)
            self.assertEqual(st, 200)
            self.assertEqual(len(hist["messages"]), 1)
            self.assertEqual(hist["messages"][0]["content"], "Salom, Vali!")

        asyncio.run(scenario())

    def test_05_files_require_auth(self):
        st, _ = self.srv.http("GET", "/files/does-not-exist.png")
        self.assertEqual(st, 401)

    def test_06_invalid_auth_requests(self):
        st, _ = self.srv.http("POST", "/api/auth/request_code", {"phone": "123"})
        self.assertIn(st, (400, 503))
        st, _ = self.srv.http("POST", "/api/auth/verify", {"phone": "998900000999", "code": "000000"})
        self.assertEqual(st, 400)


if __name__ == "__main__":
    unittest.main(verbosity=2)
