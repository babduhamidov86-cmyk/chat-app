# -*- coding: utf-8 -*-
"""Autentifikatsiya: telefon → Telegram kod → sessiya tokeni."""
import re
import secrets
import uuid

from starlette.requests import Request
from starlette.responses import JSONResponse

from ..core import config
from ..core.config import CODE_COOLDOWN, CODE_MAX_ATTEMPTS, CODE_TTL, TOKEN_TTL
from ..core.hub import hub
from ..core.rate_limit import auth_rate_response
from ..core.security import (
    gen_code, get_user_by_token, hash_token, json_err, normalize_phone, phone_unlimited,
    public_user, request_token, valid_phone,
)
from ..db import db_exec, db_one, now
from ..services.bot import bot_running, send_code_if_pending
from ..services.settings import record_login, user_settings


async def health(request: Request):
    return JSONResponse({"ok": True, "time": now(), "bot": config.BOT_USERNAME or "", "bot_ready": bool(config.BOT_TOKEN), "bot_running": bot_running()})


async def rtc_config(request: Request):
    """Autentifikatsiyalangan foydalanuvchiga ICE serverlar (STUN/TURN) konfigini qaytaradi."""
    token = request.headers.get("x-token") or request.query_params.get("token") or ""
    user = get_user_by_token(token)
    if not user:
        return json_err("Avtorizatsiya talab qilinadi", 401)
    return JSONResponse({
        "iceServers": config.ice_servers(),
        "iceCandidatePoolSize": 4,
        "iceTransportPolicy": "all",
    })


async def auth_request_code(request: Request):
    try:
        body = await request.json()
    except Exception:
        body = None
    phone = normalize_phone(body.get("phone")) if isinstance(body, dict) else ""
    rl = auth_rate_response(request, "req_code", 8, 600, phone)
    if rl is not None:
        return rl
    if not config.BOT_TOKEN:
        return json_err("Serverda Telegram bot sozlanmagan. Administrator TELEGRAM_BOT_TOKEN o‘rnatishi kerak.", 503)
    if not isinstance(body, dict):
        return json_err("So‘rov noto‘g‘ri")
    if not valid_phone(phone):
        return json_err("Telefon raqamni to‘g‘ri kiriting (masalan: +998 90 123 45 67)")

    # Eski, muddati o'tgan yozuvlarni tozalash
    db_exec("DELETE FROM auth_codes WHERE expires_at <= ?", (now() - 3600,))
    db_exec("DELETE FROM link_tokens WHERE created_at <= ?", (now() - 86400,))

    existing = db_one("SELECT * FROM auth_codes WHERE phone = ?", (phone,))
    if (not phone_unlimited(phone) and existing and now() - existing["created_at"] < CODE_COOLDOWN
            and existing["expires_at"] > now()):
        wait = CODE_COOLDOWN - (now() - existing["created_at"])
        return json_err(f"Biroz kuting. Qayta kod so‘rash uchun {wait} soniya", 429)

    code = gen_code()
    t = now()
    db_exec(
        "INSERT OR REPLACE INTO auth_codes(phone, code, expires_at, sent, attempts, created_at) VALUES (?,?,?,0,0,?)",
        (phone, code, t + CODE_TTL, t),
    )

    link = db_one("SELECT * FROM telegram_chats WHERE phone = ?", (phone,))
    if link and send_code_if_pending(phone, link["chat_id"]):
        db_exec("UPDATE link_tokens SET used = 1 WHERE phone = ? AND used = 0", (phone,))
        return JSONResponse({"status": "sent", "bot_username": config.BOT_USERNAME})

    token = secrets.token_urlsafe(18)
    db_exec(
        "INSERT OR REPLACE INTO link_tokens(token, phone, chat_id, created_at, used) VALUES (?,?,?,?,0)",
        (token, phone, "", t),
    )
    return JSONResponse({"status": "need_link", "link_token": token, "bot_username": config.BOT_USERNAME})


async def auth_link_status(request: Request):
    token = request.query_params.get("token") or ""
    row = db_one("SELECT * FROM link_tokens WHERE token = ?", (token,))
    rl = auth_rate_response(request, "link_status", 120, 60, row["phone"] if row else "")
    if rl is not None:
        return rl
    if not row:
        return json_err("Havola eskirgan. Qaytadan kod so‘rang", 404)
    if row["used"]:
        return JSONResponse({"sent": True})
    ac = db_one("SELECT * FROM auth_codes WHERE phone = ?", (row["phone"],))
    sent = bool(ac and ac["sent"] and ac["expires_at"] > now())
    if sent:
        db_exec("UPDATE link_tokens SET used = 1 WHERE token = ?", (token,))
    return JSONResponse({"sent": sent, "bot_username": config.BOT_USERNAME})


async def auth_verify(request: Request):
    try:
        body = await request.json()
    except Exception:
        return json_err("So‘rov noto‘g‘ri")
    if not isinstance(body, dict):
        return json_err("So‘rov noto‘g‘ri")

    phone = normalize_phone(body.get("phone"))
    code = re.sub(r"\D", "", str(body.get("code") or ""))
    rl = auth_rate_response(request, "verify", 20, 600, phone)
    if rl is not None:
        return rl
    vip = phone_unlimited(phone)
    if not valid_phone(phone):
        return json_err("Telefon raqam noto‘g‘ri")
    if len(code) != 6:
        return json_err("Kod 6 xonali bo‘lishi kerak")

    row = db_one("SELECT * FROM auth_codes WHERE phone = ?", (phone,))
    if not row:
        return json_err("Avval kod so‘rang")
    if not vip:
        if row["expires_at"] <= now():
            return json_err("Kod muddati tugagan. Qaytadan kod so‘rang")
        if row["attempts"] >= CODE_MAX_ATTEMPTS:
            return json_err("Juda ko‘p noto‘g‘ri urinish. Qaytadan kod so‘rang", 429)
    if not secrets.compare_digest(str(row["code"]), code):
        if vip:
            return json_err("Kod noto‘g‘ri", 400)
        db_exec("UPDATE auth_codes SET attempts = attempts + 1 WHERE phone = ?", (phone,))
        left = CODE_MAX_ATTEMPTS - row["attempts"] - 1
        return json_err(f"Kod noto‘g‘ri. Qolgan urinishlar: {max(left, 0)}", 400)

    db_exec("DELETE FROM auth_codes WHERE phone = ?", (phone,))
    user = db_one("SELECT * FROM users WHERE phone = ?", (phone,))
    raw_token = secrets.token_urlsafe(32)
    token = hash_token(raw_token)
    is_new = False
    t = now()
    exp = t + TOKEN_TTL
    if user:
        db_exec("UPDATE users SET token = ?, token_expires = ?, last_seen = ? WHERE id = ?", (token, exp, t, user["id"]))
        user = db_one("SELECT * FROM users WHERE id = ?", (user["id"],))
        # Eski sessiya tokeni bekor qilindi — uning WS ulanishlarini ham yopamiz
        await hub.close_user(user["id"], 4401)
    else:
        uid = uuid.uuid4().hex
        db_exec(
            "INSERT INTO users(id, phone, name, avatar, token, created_at, last_seen, token_expires) VALUES (?,?,?,?,?,?,?,?)",
            (uid, phone, "", "", token, t, t, exp),
        )
        user = db_one("SELECT * FROM users WHERE id = ?", (uid,))
        is_new = True

    record_login(user["id"], request)
    return JSONResponse({"token": raw_token, "user": public_user(user, include_phone=True), "is_new": is_new,
                         "settings": user_settings(user["id"])})


async def auth_me(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    return JSONResponse({"user": public_user(user, include_phone=True), "settings": user_settings(user["id"])})


async def auth_logout(request: Request):
    user = get_user_by_token(request_token(request))
    if user:
        db_exec("UPDATE users SET token = NULL, token_expires = 0 WHERE id = ?", (user["id"],))
        await hub.close_user(user["id"], 4401)
    return JSONResponse({"ok": True})
