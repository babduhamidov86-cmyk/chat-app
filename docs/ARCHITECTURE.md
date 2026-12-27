# Arxitektura

## Umumiy ko'rinish

```
┌──────────────────────────────────────────────────────────────────────┐
│ Brauzer / mobil brauzer                                              │
│   static/index.html — bitta fayl (CSS + legacy JS + TS modullar)     │
│   • REST fetch (X-Token)   • WebSocket /ws   • WebRTC (STUN)         │
└───────────────┬──────────────────────────────┬───────────────────────┘
                │ HTTPS (REST + /files)        │ WSS /ws
┌───────────────▼──────────────────────────────▼───────────────────────┐
│ SecurityMiddleware (ASGI)                                            │
│   CSP, xavfsizlik sarlavhalari, Origin/CSRF, body limit, rate-limit  │
├──────────────────────────────────────────────────────────────────────┤
│ Starlette ASGI ilovasi (backend/main.py)                             │
│   routers/auth.py      routers/users.py     routers/contacts.py      │
│   routers/spaces.py    routers/chats.py     routers/uploads.py       │
│   routers/ws.py  ──────────────────────────────────────────────────  │
│ services/domain.py  services/settings.py  services/calls.py          │
│ services/bot.py (Telegram long-polling, alohida daemon thread)       │
│ core/hub.py  core/security.py  core/rate_limit.py  core/config.py    │
├──────────────────────────────────────────────────────────────────────┤
│ SQLite (WAL-friendly, bitta ulanish + Lock)  +  uploads/ fayllar     │
└──────────────────────────────────────────────────────────────────────┘
```

## Backend qatlamlari

| Fayl | Vazifasi |
|---|---|
| `server.py` | Yupqa entrypoint: muhitni o'qish, `app` ni uvicorn orqali ishga tushirish, bot pollerini start qilish |
| `backend/main.py` | Marshrutlar ro'yxati, `create_app()`, `app` obyekti, `start_background_services()` |
| `backend/core/config.py` | Barcha konstantalar (limitlar, MIME, ruxsat etilgan kengaytmalar, bot tokeni, yo'llar) |
| `backend/core/security.py` | Telefon normalizatsiyasi, token hash va tekshiruvi, `public_user`, `json_err`, rasm magic-bytes tekshiruvi |
| `backend/core/rate_limit.py` | IP aniqlash, token-bucket rate-limit, `same_origin`, auth limitlari |
| `backend/core/middleware.py` | `SecurityMiddleware` — CSP, HSTS, body hajmi (Content-Length va chunked), CSRF, rate-limit |
| `backend/core/hub.py` | `Hub` — foydalanuvchi → WebSocketlar xaritasi, `online` to'plami, `send`, `send_many`, `close_user` |
| `backend/db/connection.py` | SQLite ulanishi, `db_lock`, `db_one/db_all/db_exec`, `now()` |
| `backend/db/migrations.py` | Versiyalangan migratsiyalar (`schema_migrations`), `run_migrations()`, `cleanup_stale_calls()` |
| `backend/services/domain.py` | Chat/xabar domen logikasi: `chat_payload`, `serialize_message`, ruxsatlar (`is_member`, `can_post`), reaksiyalar, pinlar, unread |
| `backend/services/settings.py` | Foydalanuvchi sozlamalari validatsiyasi, qurilma tarixi, UA tavsifi |
| `backend/services/bot.py` | Telegram Bot API: kod yuborish, telefon ulash, `getUpdates` long-polling |
| `backend/services/calls.py` | Qo'ng'iroqlar navbati: oflayn jiringlash, 35 s timeout, missed-call push |
| `backend/routers/*.py` | HTTP/WS handlerlar (ingichka qatlam — biznes-logika `services` da) |

### So'rov yo'li

1. HTTP so'rov `SecurityMiddleware` ga keladi: Origin tekshiruvi → body hajmi → rate-limit.
2. Starlette router mos handler (`backend/routers/*`) ni chaqiradi.
3. Handler `get_user_by_token(request_token(request))` orqali foydalanuvchini aniqlaydi, DB bilan ishlaydi, `JSONResponse` qaytaradi.
4. Javobga middleware xavfsizlik sarlavhalarini qo'shadi.

WebSocket so'rovlari middleware dan o'zgarishsiz o'tadi; Origin, token va rate-limit `routers/ws.py` ichida tekshiriladi. Tokenga mos kelmasa ulanish qabul qilinadi va `4401` kodi bilan yopiladi — bu frontendga sessiya tugaganini aniq bildiradi.

### Ma'lumotlar bazasi

- SQLite fayli: `CHAT_APP_DATA_DIR/messenger.db` (default: loyiha ildizi).
- Bitta ulanish (`check_same_thread=False`) va `threading.Lock` (`db_lock`) barcha DB amallarini serializatsiya qiladi.
- Jadvallar: `users`, `telegram_chats`, `auth_codes`, `link_tokens`, `chats`, `chat_members`, `messages`, `chat_reads`, `pins`, `reactions`, `message_deletes`, `contacts`, `calls`, `login_events`, `schema_migrations`.

#### Migratsiyalar

`backend/db/migrations.py` da ro'yxat:

| Versiya | Nomi | Mazmuni |
|---|---|---|
| 1 | `initial_schema` | Barcha asosiy jadval va ustunlar (idempotent `CREATE TABLE IF NOT EXISTS` + `add_column_if_missing`) |
| 2 | `query_indexes` | `idx_reactions_message`, `idx_pins_chat`, `idx_deletes_user`, `idx_calls_chat` |

Har bir migratsiya alohida tranzaksiyada bir marta bajariladi va `schema_migrations` ga yoziladi. Yangi o'zgartirish qo'shish:

```python
def _migration_003_taklif() -> None:
    db.execute("CREATE INDEX IF NOT EXISTS idx_x ON jadval(ustun)")

MIGRATIONS = [
    (1, "initial_schema", _migration_001_schema),
    (2, "query_indexes", _migration_002_query_indexes),
    (3, "taklif", _migration_003_taklif),
]
```

Eski, migratsiyasiz bazalar bilan ham mos: 0001 mavjud sxemani idempotent tekshiradi.

### Real-time qatlam

- `Hub` har bir foydalanuvchi uchun bir nechta WS ulanishini saqlaydi (bir nechta qurilma/tab).
- Onlayn holat faqat kontaktlar va umumiy chatlardagi odamlarga (`who_can_see`) yuboriladi.
- Xabarlar `client_id` ni jo'natuvchiga echo qiladi — optimistik UI shu maydon orqali `tmp:` xabarni almashtiradi.
- Rasmiy kanallarda o'qilganlik faqat kanal egasiga uzatiladi.

### Qo'ng'iroqlar

- Faqat `private` chatlarda ruxsat; guruh/kanalda `call_error`.
- `pending_calls` (xotiradagi dict) jiringlayotgan qo'ng'iroqlarni saqlaydi; 35 soniyada javob bo'lmasa `finish_pending_call("timeout")` → `call_timeout` + `missed_calls` push.
- Qabul qiluvchi oflayn bo'lsa qo'ng'iroq DB da `ringing` qoladi, u ulanganda `deliver_pending_calls` yetkazadi; egasi bekor qilsa `call_end(reason=cancel)`.
- SDP/ICE/peer_state faqat suhbatdoshga relay qilinadi (server media oqimini ko'rmaydi); WebRTC STUN orqali P2P ulanadi.

### Telegram bot

- `backend/services/bot.py` alohida daemon threadda `getUpdates` long-polling qiladi (`start_bot()` faqat `server.py` entrypointdan chaqiriladi — testlarda bot ishga tushmaydi).
- Foydalanuvchi botga telefonini ulashganda `telegram_chats` ga yoziladi; keyingi kirishlarda kod to'g'ridan-to'g'ri Telegramga yuboriladi.
- Token yo'q bo'lsa bot thread ishga tushmaydi va `/api/health` da `bot_ready: false` ko'rinadi.

### Nima uchun Starlette (FastAPI emas)?

Loyiha boshida FastAPI + pydantic v2 rejalashtirilgan edi. Termux/Android muhitida pydantic-core (Rust) ni yig'ish juda sekin/ishonchsiz bo'lgani va mavjud muhitda faqat Starlette/uvicorn/websockets barqaror o'rnatilgani uchun backend FastAPI ning o'zi ustida qurilgan **Starlette** ASGI kutubxonasida saqlandi. REST/JSON/WS shartnomalari, marshrutlar va xavfsizlik qatlami to'liq saqlangan; handlerlar oddiy `async def (request)` funksiyalar bo'lgani uchun kelajakda FastAPI'ga o'tish mexanik ish (routerlar `APIRouter` ga ko'chiriladi, mavjud testlar shartnomani qo'riqlaydi).

## Frontend

### Manbalar va build

`frontend/src` → `static/index.html` (bitta fayl, tashqi CDN/shrift/rasm yo'q, qat'iy CSP bilan mos):

```
frontend/
├── build.mjs              # node build.mjs [--watch|--check]
├── index.template.html    # HTML karkas + /*__STYLES__*/ va /*__SCRIPT__*/ joylari
├── tsconfig.json
└── src/
    ├── styles/            # 45 ta CSS fayl (01-...css … 45-...css tartibida)
    ├── legacy/            # 17 ta legacy JS chunk (01-state.js … 17-calls-webrtc.js)
    ├── modules/           # 21 ta TypeScript modul (ES2020 ga transpile qilinadi)
    │   ├── x01-accent.ts … x06-init.ts        # accent, resizer, viewport, palette, info panel
    │   ├── y01-ticks.ts … y09-remove-wrapper.ts  # tick, grouping, bubble, render, optimistic, swipe, menu
    │   └── z01-voice-player.ts … z06-boot.ts  # voice seek, lightbox, call PiP, speaking, sync, boot
    └── types/legacy-globals.d.ts  # legacy global ambient e'lonlari
```

Build ketma-ketligi: CSS fayllar nomi bo'yicha → legacy JS → TS modullar `ts.transpileModule` (target ES2020, `module: None`, izohlar saqlanadi) → `index.template.html` ga joylash → atomik yozish. `--check` bayrog'i `static/index.html` manbalar bilan bir xilligini tekshiradi; `--watch` o'zgarishni kuzatadi.

Muhim: chiqish bitta klassik skript bo'lgani uchun `onclick="fn(...)"` inline handlerlar, global funksiya nomlari va legacy `var/let` o'zgaruvchilari o'zaro ishlaydi. Tartib fayl nomlari bilan belgilanadi — yangi modul qo'shganda `x*` → `y*` → `z*` ketma-ketligini buzmang.

### Optimistik UI

- Jo'natishda `client_id` generatsiya qilinadi va vaqtinchalik xabar (`id: "tmp:..."`, holat `sending`) darhol chiziladi.
- Server `message` eventida shu `client_id` ni qaytaradi → `y05-optimistic.ts` temp xabarni haqiqiy xabar bilan almashtiradi, local blob URL bo'lsa revoke qiladi.
- Xato bo'lsa xabar `failed` holatiga o'tadi va qayta yuborish mumkin.

### CSP va xavfsizlik

- `script-src 'self' 'unsafe-inline'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob:`, `media-src 'self' blob:`, `connect-src 'self' ws: wss:`, `object-src 'none'`, `frame-ancestors 'none'`.
- Foydalanuvchi kontenti `esc()` orqali ekranlanadi, fayl havolalariga token `asset()` orqali qo'shiladi.
- `localStorage` dagi token 401/403 javobida tozalanadi; WS `4401` kodida sessiya majburan yopiladi.

## Test strategiyasi

| To'plam | Joy | Soni | Tavsif |
|---|---|---|---|
| Unittest | `tests/test_api.py` | 6 | Haqiqiy `server.py` jarayonini vaqtinchalik papkada ko'taradi: health/CSP, migratsiyalar, auth, kontakt+chat+WS `client_id` echo, `/files` auth, xato so'rovlar |
| Unittest | `tests/test_frontend_contract.py` | 4 | HTML shartnomasi: bitta `<script>`/`<style>`, tashqi resurs yo'q, IDlar unikal, inline handlerlar global funksiyalarga bog'langan, xavfsizlik markerlari |
| Legacy regressiya | `tests/legacy/*.py` | 461 | Kontaktlar (28), yangi funksiyalar (40), global API (55), guruhlar (118), xavfsizlik (144), v1.3 funksiyalar (69), VIP (7) |

- Unittestlar `unittest discover` bilan ishlaydi: `python3 -m unittest discover -s tests -p 'test_*.py' -v`.
- Legacy skriptlar `scripts/run_legacy_tests.sh` orqali `.testrun/` nusxasida, 8001-portda, har bir skript uchun toza baza bilan bajariladi; production bazasi va fayllariga tegmaydi.
- `scripts/test.sh` ikkala to'plamni ketma-ket ishga tushiradi.

## Konfiguratsiya va deployment

- Barcha muhit o'zgaruvchilari `.env.example` da hujjatlashtirilgan (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `HOST`, `PORT`, `CHAT_APP_DATA_DIR`).
- `server.py` koddan mustaqil ma'lumot papkasini qo'llab-quvvatlaydi (`CHAT_APP_DATA_DIR`), shuning uchun Docker volume yoki systemd `StateDirectory` bilan oson ishlaydi.
- Docker: `Dockerfile` (non-root `app` foydalanuvchisi, `/data` volume, healthcheck) va `docker-compose.yml`.
- CI: `.github/workflows/ci.yml` — Python 3.13 da unittest + legacy to'plam, Node 22 da typecheck + build va `static/index.html` ning manbalarga mosligi.
- Termux/Android da tashqi tunnel uchun: `GODEBUG=netdns=cgo cloudflared tunnel --edge-ip-version 4 --no-autoupdate --url http://localhost:8000` (IPv6 yo'li mavjud bo'lmaganda IPv4 ni majburlaydi).
- Productionda ilova oldiga TLS-terminatsiya qiluvchi reverse proxy (nginx/Caddy/cloudflared) qo'yiladi va `X-Forwarded-For` / `X-Forwarded-Proto` to'g'ri o'rnatiladi (rate-limit IP manbai uchun).
