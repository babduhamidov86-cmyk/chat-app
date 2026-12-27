# -*- coding: utf-8 -*-
"""Muhit va konfiguratsiya — barcha sozlamalar bitta joyda.

Muhit o'zgaruvchilari:
    TELEGRAM_BOT_TOKEN    — @BotFather bergan token
    TELEGRAM_BOT_USERNAME — bot username (ixtiyoriy)
    HOST                  — tinglash manzili (default 127.0.0.1)
    PORT                  — port (default 8000)
    CHAT_APP_DATA_DIR     — DB/uploads joylashadigan papka (default: loyiha ildizi)
"""
import os
from pathlib import Path

# ---------------------------------------------------------------------------
# Yo'llar
# ---------------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.environ.get("CHAT_APP_DATA_DIR") or str(BASE_DIR)).resolve()
UPLOAD_DIR = DATA_DIR / "uploads"
AVATAR_DIR = UPLOAD_DIR / "avatars"
STATIC_DIR = BASE_DIR / "static"
DB_PATH = DATA_DIR / "messenger.db"
INDEX_FILE = STATIC_DIR / "index.html"

for _d in (DATA_DIR, UPLOAD_DIR, AVATAR_DIR, STATIC_DIR):
    _d.mkdir(parents=True, exist_ok=True)

# ---------------------------------------------------------------------------
# Telegram bot
# ---------------------------------------------------------------------------
BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
BOT_USERNAME = os.environ.get("TELEGRAM_BOT_USERNAME", "").strip().lstrip("@")

# ---------------------------------------------------------------------------
# Auth / limitlar
# ---------------------------------------------------------------------------
CODE_TTL = 300
CODE_COOLDOWN = 30
CODE_MAX_ATTEMPTS = 5

# Faqat shu telefon raqam(lar) uchun kirish/urinish cheklovlari qo'llanilmaydi
UNLIMITED_PHONES = {"79066864078"}

MAX_FILE_SIZE = 100 * 1024 * 1024
MAX_AVATAR_SIZE = 8 * 1024 * 1024
MAX_TEXT_LEN = 4096
MAX_GROUP_NAME = 60
MAX_GROUP_DESC = 200
MAX_GROUP_MEMBERS = 500
TOKEN_TTL = 90 * 24 * 3600  # 90 kun
RING_TIMEOUT = 35  # javob kutiladigan vaqt (soniya)

DEFAULT_SETTINGS = {
    "last_seen_visible": True,
    "read_receipts": True,
    "sound_enabled": True,
    "sound_kind": "aurora",
    "sound_volume": 0.7,
    "theme": "nebula",
    "enter_send": True,
    "animations": True,
    "typing_indicator": True,
}

# ---------------------------------------------------------------------------
# Fayl turlari
# ---------------------------------------------------------------------------
ALLOWED_EXT = {
    "image": {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp"},
    "video": {".mp4", ".webm", ".ogv", ".mov", ".m4v", ".3gp"},
    "voice": {".webm", ".ogg", ".oga", ".mp3", ".m4a", ".wav", ".mp4"},
    "file":  {".pdf", ".txt", ".zip", ".rar", ".7z", ".doc", ".docx", ".xls", ".xlsx",
              ".ppt", ".pptx", ".csv", ".json", ".mp3", ".wav", ".ogg", ".m4a", ".opus",
              ".mp4", ".webm", ".jpg", ".jpeg", ".png", ".gif", ".webp"},
}

# Brauzerda bajarilishi mumkin bo'lgan xavfli turlar — umuman qabul qilinmaydi
BLOCKED_EXT = {
    ".html", ".htm", ".xhtml", ".xht", ".svg", ".xml", ".xslt", ".js", ".mjs", ".cjs",
    ".css", ".php", ".phtml", ".jsp", ".asp", ".aspx", ".cgi", ".pl", ".py", ".rb",
    ".sh", ".bash", ".zsh", ".bat", ".cmd", ".exe", ".dll", ".com", ".scr", ".msi",
    ".ps1", ".vbs", ".jar", ".swf", ".wasm", ".hta", ".lnk", ".apk", ".deb",
}

# Xizmat ko'rsatishda xavfsiz MIME turlari (faqat oq ro'yxat)
SAFE_MIME = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif",
    ".webp": "image/webp", ".bmp": "image/bmp",
    ".mp4": "video/mp4", ".webm": "video/webm", ".ogv": "video/ogg", ".mov": "video/quicktime",
    ".m4v": "video/x-m4v", ".3gp": "video/3gpp",
    ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".ogg": "audio/ogg",
    ".oga": "audio/ogg", ".opus": "audio/ogg",
    ".pdf": "application/pdf", ".txt": "text/plain; charset=utf-8",
    ".zip": "application/zip", ".rar": "application/vnd.rar", ".7z": "application/x-7z-compressed",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".csv": "text/csv; charset=utf-8", ".json": "application/json; charset=utf-8",
}
INLINE_MIME = {"image/jpeg", "image/png", "image/gif", "image/webp", "image/bmp",
               "video/mp4", "video/webm", "video/ogg", "video/quicktime", "video/x-m4v", "video/3gpp",
               "audio/mpeg", "audio/mp4", "audio/wav", "audio/ogg"}

REACTIONS = ["👍", "❤️", "🔥", "😂", "😮", "😢", "🎉", "👏"]
