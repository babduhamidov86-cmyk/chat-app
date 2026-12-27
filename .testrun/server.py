#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Global messenger (Telegram uslubida) — to'liq Full-Stack real-time messenjer.

Bu fayl yupqa ishga tushirish nuqtasi (entrypoint). Kod modullarga ajratilgan:
    backend/core/       — konfiguratsiya, xavfsizlik, Hub, rate-limit, middleware
    backend/db/         — SQLite ulanishi va versiyalangan migratsiyalar
    backend/services/   — bot, domen, sozlamalar, qo'ng'iroqlar navbati
    backend/routers/    — REST va WebSocket marshrutlari
    backend/main.py     — ASGI ilova (`app`) va marshrutlar ro'yxati

Muhit o'zgaruvchilari (yoki loyiha ildizidagi `.env` fayli):
    TELEGRAM_BOT_TOKEN    — @BotFather bergan token
    TELEGRAM_BOT_USERNAME — bot username (ixtiyoriy)
    HOST                  — manzil (default 127.0.0.1)
    PORT                  — port (default 8000)
    CHAT_APP_DATA_DIR     — DB/uploads papkasi (default: loyiha ildizi)
"""
import os
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent


def _load_dotenv(path: Path) -> None:
    """Oddiy `.env` yuklagich: mavjud muhit o'zgaruvchilarini ustidan yozmaydi."""
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return
    for raw in lines:
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


_load_dotenv(BASE_DIR / ".env")

if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from backend.core import config  # noqa: E402
from backend.main import app, start_background_services  # noqa: E402
import uvicorn  # noqa: E402


def main() -> None:
    print("=" * 62)
    print("  Global messenjer ishga tushmoqda...")
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8000"))
    print(f"  Manzil: http://{host}:{port}")
    if config.BOT_TOKEN:
        print(f"  Telegram bot: @{config.BOT_USERNAME or '...'}")
    else:
        print("  OGOHLANTIRISH: TELEGRAM_BOT_TOKEN o'rnatilmagan!")
        print("  Kod yuborish ishlamaydi. Bot yarating: @BotFather → /newbot")
    print("=" * 62)
    start_background_services()
    # access_log=False — URL'lardagi token/parol kabi ma'lumotlar logga tushmasligi uchun
    uvicorn.run(
        app,
        host=host,
        port=port,
        log_level="warning",
        access_log=False,
        server_header=False,
    )


if __name__ == "__main__":
    main()
