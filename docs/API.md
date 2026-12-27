# API va WebSocket protokoli

Barcha HTTP endpointlar `http://<host>:<port>` manzilida, WebSocket esa `ws://<host>:<port>/ws` da joylashgan.
Javoblar JSON formatida (fayllar bundan mustasno). Xatolar quyidagi ko'rinishda qaytadi:

```json
{ "detail": "Xato matni" }
```

## 1. Autentifikatsiya

- REST so'rovlarida token `X-Token: <token>` sarlavhasida yuboriladi.
- `/files/*` havolalarida token `?token=<token>` query parametrida ham qabul qilinadi (rasm/video/audio ko'rish uchun).
- WebSocket: `/ws?token=<token>` (yoki `X-Token` sarlavhasi).
- Token serverda SHA-256 hash ko'rinishida saqlanadi; amal qilish muddati 90 kun (`TOKEN_TTL`).
- Kirish Telegram bot orqali tasdiqlanadi: foydalanuvchi telefon raqamini kiritadi, bot unga 6 xonali kodni yuboradi.

### Auth oqimi

1. `POST /api/auth/request_code` — `{ "phone": "+998901234567" }`
   - Bot ulangan chat mavjud bo'lsa: `200 { "status": "sent", "bot_username": "..." }`.
   - Aks holda: `200 { "status": "need_link", "link_token": "...", "bot_username": "..." }` — foydalanuvchi botga o'tib telefon raqamini ulashadi, keyin `GET /api/auth/link_status?token=<link_token>` `sent: true` bo'lguncha kutiladi.
   - `503` — serverda `TELEGRAM_BOT_TOKEN` sozlanmagan; `400` — noto'g'ri telefon; `429` — 30 soniyalik cooldown yoki IP limiti.
2. `POST /api/auth/verify` — `{ "phone": "...", "code": "123456" }`
   - `200 { "token": "...", "user": {...}, "is_new": true, "settings": {...} }`
   - `400` — kod noto'g'ri/muddati o'tgan; `429` — 5 ta noto'g'ri urinishdan keyin yoki IP limitidan oshganda.
3. `POST /api/auth/logout` — token bekor qilinadi va shu foydalanuvchining barcha WS ulanishlari `4401` kodi bilan yopiladi.

## 2. Rate limit va xavfsizlik sarlavhalari

Har bir so'rov `SecurityMiddleware` dan o'tadi:

| Bucket | Limit | Oyna |
|---|---|---|
| `auth:request_code` | 8 | 600 s (IP) |
| `auth:link_status` | 120 | 60 s (IP) |
| `auth:verify` | 20 | 600 s (IP) |
| `api` (boshqa `/api/*`) | 600 | 60 s (IP) |
| `upload` (`/api/upload`) | 40 | 600 s (IP) |
| `contact_add` (`/api/contacts/add`) | 60 | 600 s (IP) |
| `groups` (`/api/groups*`, `/api/channels`) | 60 | 600 s (IP) |
| `ws_connect` | 180 | 60 s (IP) |
| `ws_op` | 120 | 10 s (foydalanuvchi) |

- Limitdan oshganda `429 { "detail": "Juda ko‘p so‘rov. Birozdan so‘ng urinib ko‘ring." }` va `Retry-After: 60`.
- `198.18.x.x` test tarmog'i va cheklovsiz raqam (`UNLIMITED_PHONES`) egalari uchun cheklovlar qo'llanilmaydi (testlar va VIP rejim uchun).
- IP aniqlash: `CF-Connecting-IP` → `X-Forwarded-For` (birinchi qiymat) → ulanish manzili. Reverse proxy orqasida ishlatilganda proxy bu sarlavhalarni ishonchli qilib o'rnatishi kerak.
- `Origin` sarlavhasi mavjud bo'lgan `POST/PUT/PATCH/DELETE` so'rovlarda u `Host` bilan mos kelmasa `403`.
- So'rov tanasi hajmi: oddiy API — 1 MB, `/api/profile` — ~10 MB, `/api/upload` — ~102 MB (`MAX_FILE_SIZE + 2 MB`); oshganda `413`.
- Xavfsizlik sarlavhalari barcha javoblarga qo'shiladi: qat'iy `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, `Permissions-Policy`, HTTPS orqasida `Strict-Transport-Security`.

## 3. REST endpointlar

### Tizim

| Metod | Yo'l | Auth | Tavsif |
|---|---|---|---|
| `GET` | `/` | — | `static/index.html` (single-page ilova, `Cache-Control: no-cache`) |
| `GET` | `/api/health` | — | `{ "ok": true, "time": 1798..., "bot": "...", "bot_ready": true }` |
| `GET` | `/static/*` | — | Statik fayllar (majburiy CSP sarlavhalari bilan) |

### Autentifikatsiya va profil

| Metod | Yo'l | Auth | So'rov | Javob |
|---|---|---|---|---|
| `POST` | `/api/auth/request_code` | — | `{phone}` | `{status, bot_username, link_token?}` |
| `GET` | `/api/auth/link_status` | — | `?token=<link_token>` | `{sent, bot_username}` |
| `POST` | `/api/auth/verify` | — | `{phone, code}` | `{token, user, is_new, settings}` |
| `POST` | `/api/auth/logout` | ✔ | — | `{ok: true}` |
| `GET` | `/api/me` | ✔ | — | `{user, settings}` |
| `POST` | `/api/profile` | ✔ | `multipart/form-data`: `name`, `avatar` (yoki JSON `{name}`) | `{user}` |

`avatar`: faqat rasm turlari (`.jpg .jpeg .png .gif .webp .bmp`), 8 MB gacha, sehrli baytlar tekshiriladi (`image_magic_ok`). Ism 1–40 belgi.

### Kontaktlar va qidiruv

| Metod | Yo'l | Auth | So'rov | Javob |
|---|---|---|---|---|
| `GET` | `/api/contacts` | ✔ | — | `{contacts: [{id, name, phone, avatar, online, chat_id, ...}]}` |
| `POST` | `/api/contacts/add` | ✔ | `{user_id}` yoki `{phone}` | `{contact, added: true}` |
| `POST` | `/api/contacts/remove` | ✔ | `{user_id}` | `{ok: true, user_id}` |
| `GET` | `/api/users?q=` | ✔ | `q` — ism yoki telefon bo'lagi | `{users: [...]}` |

Maxfiylik: `/api/users` faqat foydalanuvchining **o'z kontaktlari** ichidan qidiradi; begona odamlar ro'yxati ko'rinmaydi. Yangi shaxsiy suhbat ochish uchun avval kontakt qo'shilgan bo'lishi shart.

### Guruhlar, kanallar, saqlangan xabarlar

| Metod | Yo'l | Auth | So'rov | Javob |
|---|---|---|---|---|
| `POST` | `/api/groups` | ✔ | `{name\|title, description?, member_ids?, phones?}` | `{chat}` |
| `POST` | `/api/channels` | ✔ | yuqoridagi bilan bir xil | `{chat}` |
| `GET` | `/api/groups/{chat_id}` | ✔ (a'zo) | — | `{chat, members, invite_token}` |
| `POST` | `/api/groups/{chat_id}/members` | ✔ (egasi) | `{user_id\|user_ids\|phone\|phones}` | `{added, chat}` |
| `POST` | `/api/groups/{chat_id}/remove-member` | ✔ (egasi) | `{user_id}` | `{ok, chat}` |
| `POST` | `/api/groups/{chat_id}/leave` | ✔ (a'zo) | — | `{ok}` (oxirgi a'zo chiqsa chat butunlay o'chiriladi) |
| `POST` | `/api/groups/{chat_id}/update` | ✔ (egasi) | `{name\|title?, description?}` | `{ok, chat}` |
| `POST` | `/api/groups/join` | ✔ | `{token}` (taklif tokeni) | `{chat, joined}` |
| `POST` | `/api/saved/open` | ✔ | — | `{chat}` — "Saqlangan xabarlar" (`s:<uid>`) |

- Guruh/kanal nomi 1–60 belgi, tavsif 200 belgigacha, a'zolar soni 500 gacha.
- Kanallarda faqat egasi xabar yozadi; boshqa a'zolar o'qiy oladi. Kanallarda o'qilganlik faqat egasiga yetkaziladi.
- Guruhda a'zo chiqsa tizim xabari yoziladi; bo'sh qolgan guruh o'chiriladi.

### Suhbatlar va sozlamalar

| Metod | Yo'l | Auth | So'rov | Javob |
|---|---|---|---|---|
| `GET` | `/api/chats` | ✔ | — | `{chats: [...]}` (oxirgi xabar vaqti bo'yicha kamayish tartibida) |
| `POST` | `/api/chats/open` | ✔ | `{user_id}` | `{chat}` (kontakt bo'lmasa `403`) |
| `GET` | `/api/chats/{chat_id}/messages` | ✔ (a'zo) | — | `{chat, messages, pins, reactions}` — oxirgi 300 ta xabar, xronologik tartibda |
| `GET` | `/api/settings` | ✔ | — | `{settings}` |
| `POST` | `/api/settings` | ✔ | `{settings yoki kalitlar}` | `{settings}` |
| `GET` | `/api/devices` | ✔ | — | `{current, history}` |
| `POST` | `/api/devices/clear` | ✔ | — | `{ok: true}` |

Sozlamalar kalitlari (`DEFAULT_SETTINGS`): `last_seen_visible`, `read_receipts`, `sound_enabled`, `sound_kind`, `sound_volume` (0–1), `theme`, `enter_send`, `animations`, `typing_indicator`. Notanish kalitlar e'tiborsiz qoldiriladi.

### Fayllar

| Metod | Yo'l | Auth | So'rov | Javob |
|---|---|---|---|---|
| `POST` | `/api/upload` | ✔ | `multipart/form-data`: `file` | `{url: "/files/<hex>.<ext>", kind, name, size}` |
| `GET` | `/files/{path}` | ✔ (header yoki `?token=`) | — | Fayl (`FileResponse`) |

Qoidalar:

- Ruxsat etilgan kengaytmalar `ALLOWED_EXT` bo'yicha turlarga bo'linadi: `image` (`jpg jpeg png gif webp bmp`), `video` (`mp4 webm ogv mov m4v 3gp`), `voice` (`webm ogg oga mp3 m4a wav mp4`), `file` (`pdf txt zip rar 7z doc docx xls xlsx ppt pptx csv json mp3 wav ogg m4a opus mp4 webm jpg jpeg png gif webp`).
- Xavfli kengaytmalar (`html, htm, svg, js, css, php, py, sh, exe, apk, ...` — `BLOCKED_EXT`) umuman rad etiladi.
- Rasm fayllar `image_magic_ok` orqali haqiqiy rasm ekanligi tekshiriladi.
- Maksimal hajm: 100 MB (`MAX_FILE_SIZE`), avatar uchun 8 MB.
- `/files/*` javobida xavfsiz `Content-Type` (`SAFE_MIME`), `X-Content-Type-Options: nosniff`; `INLINE_MIME` turlar brauzerda ko'riladi, qolganlari `attachment` sifatida yuboriladi. Yo'l traversal urinishlari `400/403/404` bilan rad etiladi.

## 4. WebSocket protokoli (`/ws`)

Ulanish: `ws://<host>:<port>/ws?token=<token>`.

- Origin mavjud bo'lsa `Host` bilan mos kelishi shart, aks holda ulanish `1008` bilan yopiladi.
- Token yaroqsiz bo'lsa ulanish qabul qilinadi va darhol `4401` kodi bilan yopiladi — frontend buni ko'rib tokenni tozalaydi va login ekraniga qaytadi.
- IP limiti oshsa `1013` kodi bilan yopiladi.
- Har bir xabar JSON obyekt; `type` maydoni majburiy. 100 KB dan katta yoki noto'g'ri JSON xabarlar e'tiborsiz qoldiriladi.
- Foydalanuvchi ulanganda birinchi marta `presence` (online) yuboriladi, uzilganda `presence` (offline, `last_seen`) yuboriladi. Faqat kontaktlar/umumiy chatlar ko'radigan doiraga yuboriladi.

### Server → mijoz xabarlari

| `type` | Payload | Tavsif |
|---|---|---|
| `hello` | `{me, online: [user_id]}` | Ulanish tasdiqlangandan keyin birinchi xabar |
| `pong` | `{time}` | `ping` ga javob |
| `presence` | `{user_id, online, last_seen}` | Onlayn holat o'zgarishi |
| `message` | `{message}` | Yangi xabar (`client_id` jo'natuvchiga echo qilinadi) |
| `message_edited` | `{message}` | Tahrirlangan xabar |
| `message_deleted` | `{chat_id, message_id, for_all}` | O'chirilgan xabar |
| `reactions` | `{chat_id, message_id, reactions: [{emoji, count, user_ids}]}` | Reaksiya yangilandi |
| `pins` | `{chat_id, pins: [{id, pinned_by, pinned_at}]}` | Qadash ro'yxati |
| `read` | `{chat_id, user_id, up_to_id}` | O'qilganlik |
| `typing` | `{chat_id, from}` | "Yozmoqda" |
| `chat_new` | `{chat}` | Yangi chat/suhbat ochildi yoki foydalanuvchi qo'shildi |
| `chat_updated` | `{chat}` | Chat ma'lumoti yangilandi (nom, a'zolar, oxirgi xabar) |
| `chat_deleted` | `{chat_id, reason?}` | Chat o'chirildi yoki foydalanuvchi chiqarildi/chiqdi |
| `profile` | `{user}` | Profil yangilandi |
| `settings` | `{settings}` | Sozlamalar yangilandi |
| `toast` | `{message}` | Bir martalik bildirishnoma (masalan, kanalda faqat egasi yoza oladi) |
| `call` | `{chat_id, call_id, mode, from_id, from_name, from_avatar}` | Kiruvchi qo'ng'iroq |
| `call_pending` | `{chat_id, call_id, offline, message}` | Qo'ng'iroq qilingan foydalanuvchi oflayn |
| `call_delivered` | `{chat_id, call_id}` | Oflayn qo'ng'iroq yetkazildi (qabul qiluvchi keyin ulandi) |
| `call_accepted` | `{chat_id, call_id, from, from_name, from_avatar, mode}` | Qo'ng'iroq qabul qilindi |
| `call_rejected` | `{chat_id, call_id, from, from_name, from_avatar, busy}` | Qo'ng'iroq rad etildi |
| `call_end` | `{chat_id, call_id, from?, from_name?, from_avatar?, reason?}` | Qo'ng'iroq tugadi |
| `call_timeout` | `{chat_id, call_id, message}` | 35 soniya ichida javob bo'lmadi |
| `call_error` | `{chat_id, message}` | Qo'ng'iroq mumkin emas (guruh/kanal, a'zo emas) |
| `missed_calls` | `{calls: [{id, chat_id, caller_id, caller_name, caller_avatar, mode, created_at}]}` | O'tkazib yuborilgan qo'ng'iroqlar ro'yxati |
| `rtc_offer` / `rtc_answer` | `{chat_id, from, call_id, sdp}` | WebRTC SDP signalizatsiya |
| `rtc_ice` | `{chat_id, from, call_id, candidate}` | ICE nomzodi |
| `peer_state` | `{chat_id, from, mic, cam}` | Suhbatdosh mikrofon/kamera holati |

### Mijoz → server xabarlari

| `type` | Payload | Tavsif |
|---|---|---|
| `ping` | `{}` | Ulanishni tekshirish |
| `message` | `{chat_id, msg_type, content, client_id?, reply_to?}` | Xabar yuborish. `msg_type`: `text`, `image`, `video`, `voice`, `file`, `sticker`. Matn ≤ 4096 belgi. Media faqat `/files/<nom>` ko'rinishidagi server yuklagan faylga havola bo'lishi mumkin. Stiker ID `[a-z0-9_]{1,32}`. |
| `edit_message` | `{message_id, content}` | Faqat muallif o'z matn xabarini tahrirlay oladi |
| `delete_message` | `{message_id, mode?: "all" \| "me", for_all?}` | `all` — faqat muallif hamma uchun o'chiradi; `me` — faqat o'zi uchun |
| `forward_message` | `{message_id, to_chat_id}` | Xabarni boshqa chatga uzatish |
| `reaction` | `{message_id, emoji}` | Reaksiya qo'shish/o'zgartirish/olib tashlash. Ruxsat etilgan emojilar: `👍 ❤️ 🔥 😂 😮 😢 🎉 👏` |
| `pin_message` | `{message_id, pinned: true\|false}` | Qadash / qadashdan olish (kanalda faqat egasi) |
| `read` | `{message_id}` | Shu xabargacha o'qilgan deb belgilash |
| `typing` | `{chat_id}` | Boshqa a'zolarga "yozmoqda" yuborish |
| `call` | `{chat_id, mode: "audio"\|"video", call_id?}` | Shaxsiy suhbatda qo'ng'iroq boshlash |
| `call_accept` | `{chat_id, call_id, mode?}` | Qabul qilish |
| `call_reject` | `{chat_id, call_id, busy?}` | Rad etish |
| `call_end` | `{chat_id, call_id}` | Qo'ng'iroqni tugatish |
| `rtc_offer` / `rtc_answer` | `{chat_id, call_id, sdp}` | SDP uzatish (suhbatdoshga relay qilinadi) |
| `rtc_ice` | `{chat_id, call_id, candidate}` | ICE nomzodi |
| `peer_state` | `{chat_id, call_id, mic, cam}` | Kamera/mikrofon holati |

### Xabar obyekti (`message`)

```json
{
  "id": "hex",
  "chat_id": "c:<uid1>:<uid2> | s:<uid> | <hex>",
  "sender": "<user_id> | system",
  "type": "text | image | video | voice | file | sticker | system",
  "content": "Salom!",
  "created_at": 1798348000,
  "edited_at": 0,
  "reply_to": "",
  "reply": null,
  "forwarded_from": "",
  "forwarded_name": "",
  "delivered_at": 0,
  "read_at": 0,
  "reactions": [],
  "sender_name": "Ali",
  "client_id": "m-..."
}
```

`client_id` faqat `message` eventida, jo'natuvchining o'z nusxasida qaytariladi (optimistik UI: `tmp:` xabarni haqiqiy xabar bilan almashtirish uchun).

## 5. Misol

```bash
# Health
curl http://127.0.0.1:8000/api/health

# Profil
curl -H "X-Token: $TOKEN" http://127.0.0.1:8000/api/me

# Fayl yuklash
curl -H "X-Token: $TOKEN" -F "file=@rasm.png" http://127.0.0.1:8000/api/upload
```

WebSocket (Python `websockets`):

```python
import asyncio, json, websockets

async def main():
    async with websockets.connect("ws://127.0.0.1:8000/ws?token=" + TOKEN) as ws:
        hello = json.loads(await ws.recv())
        print("ulandi:", hello["me"]["id"])
        await ws.send(json.dumps({
            "type": "message", "chat_id": CHAT_ID,
            "msg_type": "text", "content": "Salom!", "client_id": "c-1",
        }))
        ev = json.loads(await ws.recv())
        print(ev["message"]["content"])

asyncio.run(main())
```
