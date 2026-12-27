# -*- coding: utf-8 -*-
"""ASGI xavfsizlik qatlami: CSP, xavfsiz headerlar, Origin, hajm va rate-limit."""
import json

from starlette.datastructures import MutableHeaders

from .config import MAX_AVATAR_SIZE, MAX_FILE_SIZE
from .rate_limit import client_ip_from_headers, rate_allow, same_origin
from .security import is_unlimited_token


CSP = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob:; "
    "media-src 'self' blob:; "
    "font-src 'self' data:; "
    "connect-src 'self' ws: wss: stun: turn: turns:; "
    "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
)


class SecurityMiddleware:
    """ASGI darajasidagi himoya qatlami."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}
        method = scope.get("method", "GET").upper()
        path = scope.get("path", "")
        client = (scope.get("client") or ["", 0])[0]
        ip = client_ip_from_headers(headers, client)

        async def respond_json(status: int, detail: str, extra=None):
            body = json.dumps({"detail": detail}, ensure_ascii=False).encode("utf-8")
            hdrs = [
                (b"content-type", b"application/json; charset=utf-8"),
                (b"content-length", str(len(body)).encode()),
                (b"x-content-type-options", b"nosniff"),
                (b"x-frame-options", b"DENY"),
                (b"referrer-policy", b"no-referrer"),
                (b"content-security-policy", CSP.encode()),
                (b"cache-control", b"no-store"),
            ]
            if extra:
                for k, v in extra.items():
                    hdrs.append((k.lower().encode(), str(v).encode()))
            await send({"type": "http.response.start", "status": status, "headers": hdrs})
            await send({"type": "http.response.body", "body": body})

        # Origin tekshiruvi (CSRF / cross-origin so'rovlar)
        origin = headers.get("origin", "")
        host = headers.get("host", "")
        if origin and method in ("POST", "PUT", "PATCH", "DELETE") and not same_origin(origin, host):
            return await respond_json(403, "Ruxsat etilmagan manba")

        # So'rov tanasi hajmi
        try:
            clen = int(headers.get("content-length", "0") or 0)
        except Exception:
            clen = 0
        max_body = (MAX_FILE_SIZE + 2 * 1024 * 1024) if path == "/api/upload" else (
            (MAX_AVATAR_SIZE + 2 * 1024 * 1024) if path == "/api/profile" else 1_000_000)
        if clen > max_body or clen < 0:
            return await respond_json(413, "So‘rov hajmi juda katta")

        # Content-Length bo'lmagan (chunked) so'rovlarda ham oqimli hajm nazorati
        received = 0

        async def limited_receive():
            nonlocal received
            msg = await receive()
            if msg.get("type") == "http.request":
                received += len(msg.get("body") or b"")
                if received > max_body:
                    raise _BodyTooLarge()
            return msg

        # Rate-limit (auth endpointlari o'z ichida raqamni bilib limitlaydi — VIP bypass uchun)
        tok = headers.get("x-token", "")
        vip_token = bool(tok) and is_unlimited_token(tok)
        if path in ("/api/auth/request_code", "/api/auth/verify", "/api/auth/link_status"):
            ok = True
        elif vip_token:
            ok = True
        elif path == "/api/upload":
            ok = rate_allow("upload", ip, 40, 600)
        elif path == "/api/contacts/add":
            ok = rate_allow("contact_add", ip, 60, 600)
        elif path.startswith("/api/groups") or path.startswith("/api/channels"):
            ok = rate_allow("groups", ip, 60, 600)
        elif path.startswith("/api/"):
            ok = rate_allow("api", ip, 600, 60)
        else:
            ok = True
        if not ok:
            return await respond_json(429, "Juda ko‘p so‘rov. Birozdan so‘ng urinib ko‘ring.", {"Retry-After": "60"})

        is_https = (headers.get("x-forwarded-proto", "") == "https" or bool(headers.get("cf-visitor", "")))
        is_api = path.startswith("/api/") or path.startswith("/files/")
        is_asset = path == "/" or path.startswith("/static/")

        async def send_wrapper(message):
            if message["type"] == "http.response.start":
                h = MutableHeaders(scope=message)
                h.setdefault("X-Content-Type-Options", "nosniff")
                h.setdefault("X-Frame-Options", "DENY")
                h.setdefault("Referrer-Policy", "no-referrer")
                h.setdefault("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(), payment=()")
                h.setdefault("Content-Security-Policy", CSP)
                h.setdefault("Cross-Origin-Opener-Policy", "same-origin")
                h.setdefault("Cross-Origin-Resource-Policy", "same-origin")
                if is_https:
                    h.setdefault("Strict-Transport-Security", "max-age=15552000")
                if is_api:
                    h.setdefault("Cache-Control", "no-store")
                elif is_asset:
                    h.setdefault("Cache-Control", "no-cache")
            await send(message)

        try:
            return await self.app(scope, limited_receive, send_wrapper)
        except _BodyTooLarge:
            return await respond_json(413, "So‘rov hajmi juda katta")


class _BodyTooLarge(BaseException):
    # Ataylab BaseException: marshrutlardagi `except Exception` uni yutib yubormasligi kerak
    pass
