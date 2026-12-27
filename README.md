# Global Messenger — Full-Stack real-time messenjer

Telegram uslubidagi to'liq Full-Stack messenjer: Telegram bot orqali telefon tasdiqlash, shaxsiy suhbatlar, guruhlar va kanallar, real-time WebSocket xabarlar, reaksiyalar, pinlar, forward, media/fayl yuklash, ovozli xabarlar, WebRTC audio/video qo'ng'iroqlar, qurilmalar tarixi, sozlamalar va zamonaviy mobil UI/UX.

- **Backend:** Python 3.13, Starlette ASGI, uvicorn, WebSocket, SQLite (versiyalangan migratsiyalar), Telegram Bot API (long-polling), WebRTC signalizatsiya
- **Frontend:** TypeScript modullar + CSS + legacy yadro → bitta CSP-xavfsiz `static/index.html` (tashqi CDN/shrift/rasm yo'q)
- **Testlar:** 10 ta unittest (API integratsiyasi + frontend shartnomasi) va 461 ta legacy regressiya tekshiruvi — jami **471 ta avtomatik tekshiruv**
- **Infratuzilma:** Docker, Docker Compose, GitHub Actions CI, skriptlar, to'liq hujjatlar

## Imkoniyatlar

- **Auth:** Telegram bot orqali 6 xonali kod, telefon ulash havolasi (`need_link` → `link_status`), 90 kunlik token, qayta kirishda eski WS sessiyalarini `4401` bilan yopish, qurilmalar tarixi.
- **Suhbatlar:** kontaktlar (ID yoki telefon orqali), shaxsiy chatlar, guruhlar (egasi, a'zolar, taklif havolasi, tizim xabarlari, bo'sh guruh o'chirilishi), kanallar (faqat egasi yozadi), "Saqlangan xabarlar".
- **Xabarlar:** matn, rasm, video, ovoz, fayl, stiker; javob (reply), tahrirlash, o'chirish (`all`/`me`), forward, reaksiyalar, qadash (pin), o'qilganlik va yetkazilganlik ticklari, "yozmoqda" indikatori, unread hisoblagich, oxirgi 300 xabar tarixi.
- **Optimistik UI:** `client_id` echo, `tmp:` xabarlar, `sending/failed` holatlari, local blob URL revoke.
- **Qo'ng'iroqlar:** WebRTC P2P audio/video, STUN + TURN relay (CGNAT/firewall orqasida ham ulanadi), SDP/ICE relay, ICE restart va ulanish nazorati, 35 s ringing timeout, oflayn foydalanuvchiga `call_pending` + keyin ulanganda `call_delivered`, missed-call push, PiP va `speaking` indikatori.
- **UX:** v14 dizayn — accent rang tanlash, sidebar resizer, visualViewport sinxronizatsiyasi, command palette (`Ctrl/Cmd+K`), info panel (Info/Media/Qidiruv), xabarlarni guruhlash, swipe-reply, kontekst menyu, lightbox gesture, ovozli xabar waveform/seek, tungi/kunduzgi mavzu, animatsiyalar.
- **Xavfsizlik:** qat'iy CSP, `esc()` bilan ekranlash, `asset()` bilan tokenli fayl havolalari, token hash (SHA-256), rate-limitlar, CSRF Origin tekshiruvi, body hajm nazorati, fayl kengaytmasi oq ro'yxati + magic-bytes tekshiruvi, path traversal himoyasi, maxfiylik (qidiruv faqat kontaktlar ichida).

## Arxitektura

```
server.py                     # Yupqa entrypoint (.env yuklash + uvicorn)
backend/
├── main.py                   # Starlette app, marshrutlar, bot start
├── core/
│   ├── config.py             # Konfiguratsiya va limitlar
│   ├── security.py           # Tokenlar, telefon, rasm tekshiruvi
│   ├── rate_limit.py         # IP, rate-limit, Origin
│   ├── middleware.py         # CSP, sarlavhalar, body limit, CSRF
│   └── hub.py                # WebSocket ulanishlar markazi
├── db/
│   ├── connection.py         # SQLite + Lock
│   └── migrations.py         # Versiyalangan migratsiyalar (1, 2)
├── services/
│   ├── domain.py             # Chat/xabar domen logikasi
│   ├── settings.py           # Sozlamalar, qurilmalar
│   ├── bot.py                # Telegram bot (long-polling)
│   └── calls.py              # Qo'ng'iroqlar navbati/timeout
└── routers/
    ├── auth.py  users.py  contacts.py  spaces.py
    ├── chats.py  uploads.py  ws.py
frontend/
├── build.mjs                 # CSS + legacy + TS → static/index.html
├── index.template.html
├── tsconfig.json
├── package.json
└── src/{styles,legacy,modules,types}
static/index.html             # Tayyor production frontend (bitta fayl)
tests/                        # unittest + legacy regressiya (461)
docs/                         # API.md, ARCHITECTURE.md
scripts/                      # build_frontend.sh, run_legacy_tests.sh, test.sh
```

Batafsil: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) va [docs/API.md](docs/API.md).

> **Eslatma:** backend dastlab FastAPI uchun rejalashtirilgan edi, lekin Termux/Android da pydantic-core (Rust) ni yig'ish barqaror ishlamagani uchun FastAPI asosidagi **Starlette** ASGI kutubxonasida saqlangan. REST/WS shartnomalari to'liq saqlangan; batafsil sabab va kelajakdagi migratsiya yo'li `docs/ARCHITECTURE.md` da.

## Tez boshlash

### Talablar

- Python 3.11+ (loyiha Python 3.13 da sinovdan o'tgan)
- Node.js 20+ (faqat frontend manbalarini o'zgartirganda kerak; tayyor `static/index.html` repoda mavjud)
- Telegram bot tokeni: [@BotFather](https://t.me/BotFather) → `/newbot`

### Termux / oddiy muhit

```bash
pip install -r requirements.txt

cp .env.example .env
# .env faylida TELEGRAM_BOT_TOKEN va TELEGRAM_BOT_USERNAME ni to'ldiring

python3 server.py
```

Ilova: <http://127.0.0.1:8000> — health: <http://127.0.0.1:8000/api/health>.

`server.py` loyiha ildizidagi `.env` faylini avtomatik o'qiydi (mavjud muhit o'zgaruvchilarini ustidan yozmaydi). `.env` siz ham ishlatsa bo'ladi:

```bash
TELEGRAM_BOT_TOKEN="123:ABC..." TELEGRAM_BOT_USERNAME="my_bot" python3 server.py
```

### Muhit o'zgaruvchilari

| Nomi | Default | Tavsif |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | bo'sh | BotFather tokeni. Bo'sh bo'lsa kod yuborish ishlamaydi, `/api/health` da `bot_ready: false` |
| `TELEGRAM_BOT_USERNAME` | bo'sh | Bot username (`@` siz) |
| `HOST` | `127.0.0.1` | Tinglash manzili (`0.0.0.0` — tashqi tarmoq/Docker uchun) |
| `PORT` | `8000` | Port |
| `CHAT_APP_DATA_DIR` | loyiha ildizi | `messenger.db` va `uploads/` joylashadigan papka |
| `TURN_URLS` | (bepul jamoat TURN) | Vergul bilan ajratilgan TURN URL lar, masalan `turn:turn.example.com:3478?transport=udp,turns:turn.example.com:443?transport=tcp` |
| `TURN_USERNAME` | bo'sh | TURN foydalanuvchi nomi |
| `TURN_CREDENTIAL` | bo'sh | TURN paroli |
| `ICE_SERVERS_JSON` | bo'sh | ICE serverlar ro'yxatini to'liq JSON massiv ko'rinishida berish (ixtiyoriy) |
| `RTC_PUBLIC_TURN` | `1` | `0` qilinsa, standart jamoat TURN relayi o'chiriladi (faqat `TURN_URLS` yoki `ICE_SERVERS_JSON` ishlatiladi) |

> **Qo'ng'iroqlar va TURN:** Brauzerlar odatda STUN orqali to'g'ridan-to'g'ri (P2P) ulanadi, lekin mobil operatorlarning CGNAT/NAT tarmoqlarida bu imkonsiz bo'lishi mumkin. Shu sabab `/api/rtc-config` orqali TURN serverlar ham beriladi (default: jamoat relayi). Barqaror production uchun Render Environment bo'limida o'z TURN serveringizni `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL` orqali ulang.

Cheklanmagan (VIP) raqamlar `backend/core/config.py` dagi `UNLIMITED_PHONES` to'plamida.

## Frontend bilan ishlash

Tayyor `static/index.html` repoda saqlanadi. Manbalarni o'zgartirganda:

```bash
cd frontend
npm ci
npm run typecheck      # TypeScript tekshiruvi
npm run build          # static/index.html ni qayta yig'adi
npm run verify         # manbalar bilan bir xilligini tekshiradi
npm run watch          # o'zgarishlarni avtomatik kuzatadi
```

Yoki ildizdan: `bash scripts/build_frontend.sh`.

Manbalar tartibi: `src/styles/*.css` → `src/legacy/*.js` → `src/modules/*.ts` (x → y → z). Chiqish bitta klassik skript bo'lgani uchun inline handlerlar va legacy global funksiyalar saqlanadi. **`tests/` dagi ko'plab testlar `static/index.html` dagi aniq belgilarni tekshiradi** — o'zgartirishdan keyin testlarni ishga tushiring.

## Testlar

```bash
python3 -m unittest discover -s tests -p 'test_*.py' -v   # 10 test (API + frontend shartnomasi)
bash scripts/run_legacy_tests.sh                          # 461 legacy tekshiruv
bash scripts/test.sh                                      # ikkalasi ketma-ket
```

- Unittestlar `tests/test_api.py` (haqiqiy `server.py` ni vaqtinchalik ma'lumot papkasida ko'taradi) va `tests/test_frontend_contract.py` dan iborat.
- Legacy to'plam `tests/legacy/` da: kontaktlar (28), yangi funksiyalar (40), global (55), guruhlar (118), xavfsizlik (144), v1.3 (69), VIP (7).
- `scripts/run_legacy_tests.sh` hamma narsani `.testrun/` nusxasida, 8001-portda, har test uchun toza SQLite bazasi bilan bajaradi — production bazasiga tegmaydi. `TEST_PORT` va `CHAT_TESTRUN_DIR` orqali sozlash mumkin.

## Docker

```bash
cp .env.example .env    # tokenlarni kiriting
docker compose up -d --build
curl http://127.0.0.1:8000/api/health
```

Kontekst: `docker-compose.yml`, `Dockerfile` (non-root foydalanuvchi, `/data` volume, healthcheck).

## CI

`.github/workflows/ci.yml` har push/PR da:

1. Python 3.13: kutubxonalar, `compileall`, unittest, 461 legacy regressiya;
2. Node 22: `npm ci`, `npm run typecheck`, `node build.mjs`, `static/index.html` manbalarga mosligi (`git diff --exit-code`).

## Production eslatmalari

- **TLS/reverse proxy:** ilovani to'g'ridan-to'g'ri internetga chiqarmang; nginx, Caddy yoki cloudflared orqasida ishlating. Proxy `X-Forwarded-For` va `X-Forwarded-Proto` sarlavhalarini o'rnatishi kerak (rate-limit va HSTS uchun).
- **Termux/Android + cloudflared:** IPv6 yo'li yo'q muhitda quick tunnel IPv6 manzilga urinib xato berishi mumkin. IPv4 ni majburlash:
  ```bash
  GODEBUG=netdns=cgo cloudflared tunnel --edge-ip-version 4 --no-autoupdate --url http://localhost:8000
  ```
- **Zaxira nusxa:** `messenger.db` (WAL fayllari bilan) va `uploads/` papkasini birga saqlang.
- **Bot tokenini ommaga chiqarmang:** `.env` `.gitignore` da; loglarga token/OTP yozilmaydi (`access_log=False`).
- **Bitta worker:** in-memory `Hub` va `pending_calls` hamda SQLite uchun ilova bitta uvicorn worker bilan ishlashi mo'ljallangan. Ko'p worker kerak bo'lsa, Redis pub/sub va tashqi DB ga ko'chirish talab qilinadi.

## Hujjatlar

- [docs/API.md](docs/API.md) — REST endpointlar, WS protokoli, rate-limitlar, fayl qoidalari, misollar
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — qatlamlar, DB migratsiyalari, frontend build, test strategiyasi, deployment
- [.env.example](.env.example) — muhit o'zgaruvchilari shabloni
