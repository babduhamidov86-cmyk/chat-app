# -*- coding: utf-8 -*-
"""Telegram bot: telefon ulash, ro'yxatdan o'tish kodi va poller."""
import json
import threading
import time
import urllib.request
from typing import Optional

from ..core import config
from ..core.security import normalize_phone, valid_phone
from ..db import db_one, db_exec, now


_bot_lock = threading.Lock()
_bot_started = False


CONTACT_KEYBOARD = {
    "keyboard": [[{"text": "📱 Telefon raqamni ulashish", "request_contact": True}]],
    "resize_keyboard": True,
    "one_time_keyboard": True,
}


def safe_err(e) -> str:
    txt = str(e)
    if config.BOT_TOKEN:
        txt = txt.replace(config.BOT_TOKEN, "***")
    return txt[:200]


def tg_call(method: str, payload: Optional[dict] = None, timeout: int = 40) -> dict:
    url = f"https://api.telegram.org/bot{config.BOT_TOKEN}/{method}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def tg_send(chat_id, text: str, extra: Optional[dict] = None) -> bool:
    if not config.BOT_TOKEN:
        return False
    payload = {"chat_id": chat_id, "text": text, "disable_web_page_preview": True}
    if extra:
        payload.update(extra)
    try:
        res = tg_call("sendMessage", payload, timeout=15)
        return bool(res.get("ok"))
    except Exception:
        return False


def send_code_if_pending(phone: str, chat_id) -> bool:
    row = db_one("SELECT * FROM auth_codes WHERE phone = ?", (phone,))
    if not row or row["expires_at"] <= now():
        return False
    if row["sent"]:
        return True
    text = (
        f"🔐 Kirish kodi: {row['code']}\n\n"
        "Kod 5 daqiqa amal qiladi. Uni hech kimga bermang."
    )
    if tg_send(chat_id, text, {"reply_markup": {"remove_keyboard": True}}):
        db_exec("UPDATE auth_codes SET sent = 1 WHERE phone = ?", (phone,))
        return True
    return False


def bot_handle_update(upd: dict) -> None:
    msg = upd.get("message") or {}
    chat = msg.get("chat") or {}
    if chat.get("type") != "private":
        return
    chat_id = chat.get("id")
    if not chat_id:
        return
    text = (msg.get("text") or "").strip()
    contact = msg.get("contact")

    if contact:
        # Xavfsizlik: faqat o'zining raqamini ulash mumkin (begona kontakt kartasi orqali OTP o'g'irlashga yo'l qo'ymaslik)
        from_id = (msg.get("from") or {}).get("id")
        if not from_id or contact.get("user_id") != from_id:
            tg_send(chat_id, "Faqat o‘zingizning telefon raqamingizni ulashingiz mumkin 👇", {"reply_markup": CONTACT_KEYBOARD})
            return
        phone = normalize_phone(contact.get("phone_number") or "")
        if not valid_phone(phone):
            tg_send(chat_id, "Telefon raqam noto‘g‘ri. Qaytadan ulashing.", {"reply_markup": CONTACT_KEYBOARD})
            return
        db_exec(
            "INSERT INTO telegram_chats(phone, chat_id, linked_at) VALUES (?,?,?) "
            "ON CONFLICT(phone) DO UPDATE SET chat_id = excluded.chat_id, linked_at = excluded.linked_at",
            (phone, str(chat_id), now()),
        )
        db_exec("UPDATE link_tokens SET chat_id = ? WHERE chat_id = '' AND phone = ?", (str(chat_id), phone))
        ok = send_code_if_pending(phone, chat_id)
        if ok:
            tg_send(chat_id, "✅ Telefon raqamingiz tasdiqlandi. Kirish kodi yuborildi.", {"reply_markup": {"remove_keyboard": True}})
        else:
            tg_send(
                chat_id,
                "✅ Telefon raqamingiz ulandi. Endi ilovada raqamingizni kiritib kod so‘rashingiz mumkin.",
                {"reply_markup": {"remove_keyboard": True}},
            )
        return

    if text.startswith("/start"):
        parts = text.split(maxsplit=1)
        if len(parts) > 1:
            tok = parts[1].strip()
            row = db_one("SELECT * FROM link_tokens WHERE token = ?", (tok,))
            if row:
                db_exec("UPDATE link_tokens SET chat_id = ? WHERE token = ?", (str(chat_id), tok))
        tg_send(
            chat_id,
            "Salom! Ro‘yxatdan o‘tish va kirish uchun telefon raqamingizni ulashing 👇",
            {"reply_markup": CONTACT_KEYBOARD},
        )
        return

    if text:
        tg_send(
            chat_id,
            "Telefon raqamingizni ulashish uchun quyidagi tugmani bosing 👇",
            {"reply_markup": CONTACT_KEYBOARD},
        )


def bot_loop() -> None:
    offset = 0
    try:
        me = tg_call("getMe", timeout=10)
        if me.get("ok") and me["result"].get("username"):
            config.BOT_USERNAME = me["result"]["username"]
            print(f"[bot] Ishlayapti: @{config.BOT_USERNAME}")
    except Exception as e:
        print(f"[bot] getMe xatosi: {safe_err(e)}")

    while True:
        try:
            res = tg_call(
                "getUpdates",
                {"offset": offset, "timeout": 25, "allowed_updates": ["message"]},
                timeout=40,
            )
            if not res.get("ok"):
                time.sleep(2)
                continue
            for upd in res.get("result", []):
                try:
                    offset = max(offset, int(upd["update_id"]) + 1)
                except Exception:
                    pass
                try:
                    bot_handle_update(upd)
                except Exception as e:
                    print(f"[bot] update xatosi: {safe_err(e)}")
        except Exception:
            time.sleep(3)


def start_bot() -> None:
    global _bot_started
    with _bot_lock:
        if _bot_started:
            return
        if not config.BOT_TOKEN:
            print("[bot] TELEGRAM_BOT_TOKEN o'rnatilmagan — Telegram orqali kod yuborib bo'lmaydi!")
            print("[bot] Bot yarating: @BotFather → /newbot → tokenni muhit o'zgaruvchisiga qo'ying.")
            return
        try:
            t = threading.Thread(target=bot_loop, name="telegram-bot", daemon=True)
            t.start()
            _bot_started = True
        except Exception as e:
            print(f"[bot] ishga tushmadi: {safe_err(e)}")


def bot_running() -> bool:
    return bool(_bot_started)
