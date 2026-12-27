# -*- coding: utf-8 -*-
"""Foydalanuvchi sozlamalari va qurilmalar (login) tarixi."""
import json
import uuid

from starlette.requests import Request

from ..core import config
from ..core.rate_limit import client_ip
from ..db import db_one, db_exec, now


def user_settings(uid: str) -> dict:
    out = dict(config.DEFAULT_SETTINGS)
    row = db_one("SELECT settings FROM users WHERE id = ?", (uid,))
    if not row:
        return out
    try:
        data = json.loads(row["settings"] or "{}")
    except Exception:
        data = {}
    if isinstance(data, dict):
        for k, v in data.items():
            if k not in config.DEFAULT_SETTINGS:
                continue
            dv = config.DEFAULT_SETTINGS[k]
            if isinstance(dv, bool):
                if isinstance(v, bool):
                    out[k] = v
            elif isinstance(dv, (int, float)):
                if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v:
                    out[k] = max(0.0, min(1.0 if k == "sound_volume" else 100.0, float(v)))
            elif isinstance(dv, str):
                if isinstance(v, str):
                    out[k] = v[:32]
    return out


def save_user_settings(uid: str, patch) -> dict:
    cur = user_settings(uid)
    if isinstance(patch, dict):
        for k, v in patch.items():
            if k not in config.DEFAULT_SETTINGS:
                continue
            dv = config.DEFAULT_SETTINGS[k]
            if isinstance(dv, bool):
                if isinstance(v, bool):
                    cur[k] = v
            elif isinstance(dv, (int, float)):
                if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v:
                    cur[k] = max(0.0, min(1.0 if k == "sound_volume" else 100.0, float(v)))
            elif isinstance(dv, str):
                if isinstance(v, str) and v.strip():
                    cur[k] = v.strip()[:32]
    db_exec("UPDATE users SET settings = ? WHERE id = ?", (json.dumps(cur, ensure_ascii=False), uid))
    return cur


def describe_ua(ua: str) -> str:
    ua = ua or ""
    os_name = "Noma’lum qurilma"
    if "Android" in ua:
        os_name = "Android"
    elif "iPhone" in ua or "iPad" in ua:
        os_name = "iOS"
    elif "Windows" in ua:
        os_name = "Windows"
    elif "Macintosh" in ua or "Mac OS" in ua:
        os_name = "macOS"
    elif "Linux" in ua:
        os_name = "Linux"
    browser = "Brauzer"
    for key, name in (("Telegram", "Telegram"), ("Edg/", "Edge"), ("OPR/", "Opera"),
                      ("YaBrowser", "Yandex"), ("Chrome/", "Chrome"), ("Firefox/", "Firefox"),
                      ("Safari/", "Safari")):
        if key in ua:
            browser = name
            break
    if browser == "Brauzer" and not ua:
        browser = "Noma’lum"
    return os_name + " · " + browser


def record_login(uid: str, request: Request) -> None:
    try:
        db_exec(
            "INSERT INTO login_events(id, user_id, ip, ua, created_at) VALUES (?,?,?,?,?)",
            (uuid.uuid4().hex, uid, client_ip(request)[:64], (request.headers.get("user-agent") or "")[:300], now()),
        )
    except Exception:
        pass
