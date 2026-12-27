# -*- coding: utf-8 -*-
"""ASGI ilovasi: barcha REST/WS marshrutlari va SecurityMiddleware.

`app` obyekti Starlette ASGI ilovasi bo'lib, uvicorn tomonidan ishga tushiriladi.
Biznes-logika `backend/routers/*` va `backend/services/*` modullarida.
"""
from contextlib import asynccontextmanager

from starlette.applications import Starlette
from starlette.routing import Mount, Route, WebSocketRoute
from starlette.staticfiles import StaticFiles

from .core.config import STATIC_DIR
from .core.middleware import SecurityMiddleware
from .db.migrations import cleanup_stale_calls, run_migrations
from .routers import auth as auth_router
from .routers import chats as chats_router
from .routers import contacts as contacts_router
from .routers import spaces as spaces_router
from .routers import uploads as uploads_router
from .routers import users as users_router
from .routers import ws as ws_router

__all__ = ["app", "create_app", "start_background_services"]


@asynccontextmanager
async def _lifespan(app):
    """Har qanday ASGI server (uvicorn/gunicorn) ostida botni ishga tushiradi."""
    start_background_services()
    yield


def _build_routes():
    """Marshrutlar ro'yxati (muhim: `/files/{path:path}` eng oxirida)."""
    return [
        Route("/", uploads_router.index, methods=["GET"]),
        Route("/api/health", auth_router.health, methods=["GET"]),
        Route("/api/rtc-config", auth_router.rtc_config, methods=["GET"]),
        Route("/api/auth/request_code", auth_router.auth_request_code, methods=["POST"]),
        Route("/api/auth/link_status", auth_router.auth_link_status, methods=["GET"]),
        Route("/api/auth/verify", auth_router.auth_verify, methods=["POST"]),
        Route("/api/auth/logout", auth_router.auth_logout, methods=["POST"]),
        Route("/api/me", auth_router.auth_me, methods=["GET"]),
        Route("/api/profile", users_router.update_profile, methods=["POST"]),
        Route("/api/users", users_router.search_users, methods=["GET"]),
        Route("/api/contacts", contacts_router.list_contacts, methods=["GET"]),
        Route("/api/contacts/add", contacts_router.add_contact, methods=["POST"]),
        Route("/api/contacts/remove", contacts_router.remove_contact, methods=["POST"]),
        Route("/api/groups", spaces_router.create_group, methods=["POST"]),
        Route("/api/channels", spaces_router.create_channel, methods=["POST"]),
        Route("/api/saved/open", spaces_router.open_saved, methods=["POST"]),
        Route("/api/settings", users_router.get_settings, methods=["GET"]),
        Route("/api/settings", users_router.update_settings, methods=["POST"]),
        Route("/api/devices", users_router.list_devices, methods=["GET"]),
        Route("/api/devices/clear", users_router.clear_devices_history, methods=["POST"]),
        Route("/api/groups/join", spaces_router.group_join, methods=["POST"]),
        Route("/api/groups/{chat_id}", spaces_router.group_info, methods=["GET"]),
        Route("/api/groups/{chat_id}/members", spaces_router.group_add_members, methods=["POST"]),
        Route("/api/groups/{chat_id}/remove-member", spaces_router.group_remove_member, methods=["POST"]),
        Route("/api/groups/{chat_id}/leave", spaces_router.group_leave, methods=["POST"]),
        Route("/api/groups/{chat_id}/update", spaces_router.group_update, methods=["POST"]),
        Route("/api/chats", chats_router.list_chats, methods=["GET"]),
        Route("/api/chats/open", chats_router.open_chat, methods=["POST"]),
        Route("/api/chats/{chat_id}/messages", chats_router.chat_messages, methods=["GET"]),
        Route("/api/upload", uploads_router.upload, methods=["POST"]),
        WebSocketRoute("/ws", ws_router.ws_endpoint),
        Mount("/static", app=StaticFiles(directory=str(STATIC_DIR)), name="static"),
        Route("/files/{path:path}", uploads_router.file_get, methods=["GET"]),
    ]


def create_app():
    """Yangi ASGI ilova yaratadi (testlarda ham ishlatish mumkin)."""
    run_migrations()
    cleanup_stale_calls()
    return SecurityMiddleware(Starlette(routes=_build_routes(), lifespan=_lifespan))


# Ilova import paytida tayyorlanadi (migratsiyalar shu yerda qo'llanadi).
app = create_app()


def start_background_services() -> None:
    """Telegram bot pollerini ishga tushiradi (server.py entrypoint chaqiradi)."""
    from .services.bot import start_bot

    start_bot()
