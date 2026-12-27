# -*- coding: utf-8 -*-
"""Tokenlar, telefon tekshiruvi, ruxsat yordamchilari va xavfsiz rasm tekshiruvi."""
import hashlib
import re
import secrets
from typing import Optional

from starlette.requests import Request
from starlette.responses import JSONResponse

from . import config
from .config import TOKEN_TTL, UNLIMITED_PHONES
from ..db import db_exec, db_one, now


def normalize_phone(raw) -> str:
    s = re.sub(r"\D", "", str(raw or ""))
    if s.startswith("00"):
        s = s[2:]
    return s


def valid_phone(phone: str) -> bool:
    return 7 <= len(phone) <= 15


def phone_unlimited(phone) -> bool:
    return normalize_phone(phone) in UNLIMITED_PHONES


def is_unlimited_token(token: str) -> bool:
    """Token egasi cheklovsiz raqam egasimi (middleware/WS uchun)."""
    if not token or not isinstance(token, str) or len(token) > 200:
        return False
    try:
        h = hash_token(token)
        row = db_one("SELECT phone FROM users WHERE token = ?", (h,))
        if not row:
            row = db_one("SELECT phone FROM users WHERE token = ?", (token,))
        return bool(row and phone_unlimited(row.get("phone")))
    except Exception:
        return False


def gen_code() -> str:
    return f"{secrets.randbelow(1000000):06d}"


def hash_token(token: str) -> str:
    return hashlib.sha256(("tg-msg:" + str(token)).encode("utf-8")).hexdigest()


def public_user(u: Optional[dict], include_phone: bool = False) -> Optional[dict]:
    """Ommaviy foydalanuvchi ma'lumoti. Telefon raqam faqat o'ziga/ kontaktiga ko'rinadi."""
    if not u:
        return None
    d = {
        "id": u["id"],
        "name": u.get("name") or "Foydalanuvchi",
        "name_set": bool(u.get("name")),
        "avatar": u.get("avatar") or "",
        "last_seen": u.get("last_seen") or 0,
    }
    if include_phone:
        d["phone"] = u.get("phone", "")
    return d


def user_display(uid: str) -> str:
    u = db_one("SELECT name FROM users WHERE id = ?", (uid,))
    return (u["name"] if u and u["name"] else "Foydalanuvchi")


def image_magic_ok(ext: str, data: bytes) -> bool:
    if ext in (".jpg", ".jpeg"):
        return data.startswith(b"\xff\xd8\xff")
    if ext == ".png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if ext == ".gif":
        return data.startswith((b"GIF87a", b"GIF89a"))
    if ext == ".webp":
        return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if ext == ".bmp":
        return data[:2] == b"BM"
    return False


def get_user_by_token(token: str):
    if not token or not isinstance(token, str) or len(token) > 200:
        return None
    h = hash_token(token)
    row = db_one("SELECT * FROM users WHERE token = ?", (h,))
    if not row:
        # Eski (ochiq saqlangan) tokenlar bilan moslik — avtomatik hashga o'tadi
        row = db_one("SELECT * FROM users WHERE token = ?", (token,))
        if row:
            exp = row.get("token_expires") or (now() + TOKEN_TTL)
            db_exec("UPDATE users SET token = ?, token_expires = ? WHERE id = ?", (h, exp, row["id"]))
            row = db_one("SELECT * FROM users WHERE id = ?", (row["id"],))
    if not row:
        return None
    exp = row.get("token_expires") or 0
    if exp and exp < now():
        return None
    return row


def request_token(request: Request) -> str:
    # API so'rovlarida token faqat sarlavhadan; URL query faqat fayl havolalari uchun
    h = request.headers.get("x-token")
    if h:
        return h
    try:
        if request.url.path.startswith("/files/"):
            return request.query_params.get("token") or ""
    except Exception:
        pass
    return ""


def json_err(message: str, status: int = 400) -> JSONResponse:
    return JSONResponse({"detail": message}, status_code=status)


def esc_like(s: str) -> str:
    return s.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
