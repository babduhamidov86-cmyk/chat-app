# -*- coding: utf-8 -*-
"""IP aniqlash, oddiy token-bucket rate-limit va Origin tekshiruvi."""
import threading
import time
import urllib.parse

from starlette.requests import Request
from starlette.responses import JSONResponse

from .security import phone_unlimited

_rl_lock = threading.Lock()
_rl_hits: dict = {}
_rl_ops = 0


def client_ip_from_headers(headers, fallback: str = "") -> str:
    ip = (headers.get("cf-connecting-ip") or "").strip()
    if ip:
        return ip[:64]
    xff = (headers.get("x-forwarded-for") or "").split(",")[0].strip()
    if xff:
        return xff[:64]
    return (fallback or "unknown")[:64]


def client_ip(request_or_ws) -> str:
    fb = ""
    try:
        c = request_or_ws.client
        if c and c.host:
            fb = c.host
    except Exception:
        pass
    return client_ip_from_headers(request_or_ws.headers, fb)


def rate_allow(bucket: str, ip: str, limit: int, window: int) -> bool:
    global _rl_ops
    nowt = time.time()
    key = (bucket, ip)
    with _rl_lock:
        _rl_ops += 1
        if _rl_ops % 500 == 0:
            dead = [k for k, v in _rl_hits.items() if nowt - v[1] > 900]
            for k in dead:
                _rl_hits.pop(k, None)
        hits, start = _rl_hits.get(key, (0, nowt))
        if nowt - start > window:
            hits, start = 0, nowt
        hits += 1
        _rl_hits[key] = (hits, start)
        return hits <= limit


def same_origin(origin: str, host: str) -> bool:
    if not origin:
        return True
    if not host:
        return True
    try:
        u = urllib.parse.urlsplit(origin)
        return bool(u.netloc) and u.netloc.lower() == host.lower()
    except Exception:
        return False


def auth_rate_response(request: Request, bucket: str, limit: int, window: int, phone: str = ""):
    """Auth endpointlarida IP limiti; cheklovsiz raqam uchun o'tkazib yuboriladi."""
    if phone and phone_unlimited(phone):
        return None
    if not rate_allow(bucket, client_ip(request), limit, window):
        return JSONResponse(
            {"detail": "Juda ko‘p so‘rov. Birozdan so‘ng urinib ko‘ring."},
            status_code=429,
            headers={"Retry-After": "60"},
        )
    return None
