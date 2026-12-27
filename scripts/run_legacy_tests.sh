#!/usr/bin/env bash
# Legacy regressiya to'plami: 7 ta skript, jami 461 ta tekshiruv.
#
# Har bir skript uchun server alohida vaqtinchalik nusxada (CHAT_TESTRUN_DIR,
# default: <loyiha>/.testrun) toza baza bilan ishga tushiriladi. Production
# bazasi va fayllariga tegmaydi.
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TESTRUN="${CHAT_TESTRUN_DIR:-$ROOT/.testrun}"
PORT="${TEST_PORT:-8001}"
HOST_ADDR="127.0.0.1"
BASE="http://$HOST_ADDR:$PORT"
WS="ws://$HOST_ADDR:$PORT/ws"
LOG="$TESTRUN/server.log"
TESTS=(test_contacts.py test_new_features.py test_global.py test_groups.py test_security.py test_new_v13.py test_vip.py)

mkdir -p "$TESTRUN/static"

# Ilovaning toza nusxasi (server.py + backend/ + static/index.html)
cp "$ROOT/server.py" "$TESTRUN/server.py"
rm -rf "$TESTRUN/backend"
if command -v tar >/dev/null 2>&1; then
  (cd "$ROOT" && tar --exclude=__pycache__ -cf - backend) | (cd "$TESTRUN" && tar -xf -)
else
  cp -r "$ROOT/backend" "$TESTRUN/backend"
fi
cp "$ROOT/static/index.html" "$TESTRUN/static/index.html"

stop_server() {
  if [ -f "$TESTRUN/server.pid" ]; then
    local old
    old="$(cat "$TESTRUN/server.pid" 2>/dev/null || true)"
    if [ -n "$old" ]; then
      kill "$old" 2>/dev/null || true
      for _ in $(seq 1 40); do
        kill -0 "$old" 2>/dev/null || break
        sleep 0.1
      done
      kill -9 "$old" 2>/dev/null || true
    fi
  fi
}
cleanup() { stop_server; }
trap cleanup EXIT

rc=0
total_pass=0
total_fail=0
for t in "${TESTS[@]}"; do
  stop_server
  rm -f "$TESTRUN/messenger.db" "$TESTRUN/messenger.db-wal" "$TESTRUN/messenger.db-shm"
  rm -rf "$TESTRUN/uploads"
  : > "$LOG"
  (
    cd "$TESTRUN" || exit 1
    HOST="$HOST_ADDR" PORT="$PORT" CHAT_APP_DATA_DIR="$TESTRUN" \
      TELEGRAM_BOT_TOKEN="" TELEGRAM_BOT_USERNAME="" \
      nohup python3 server.py > "$LOG" 2>&1 &
    echo $! > "$TESTRUN/server.pid"
  )

  ready=0
  for _ in $(seq 1 60); do
    srv_pid="$(cat "$TESTRUN/server.pid" 2>/dev/null || true)"
    if [ -z "$srv_pid" ] || ! kill -0 "$srv_pid" 2>/dev/null; then break; fi
    if curl -s -m 2 "$BASE/api/health" >/dev/null 2>&1; then ready=1; break; fi
    sleep 0.25
  done
  if [ "$ready" -ne 1 ]; then
    echo "### $t: server ishga tushmadi"
    tail -20 "$LOG" || true
    rc=1
    continue
  fi

  out="$TESTRUN/${t%.py}.out"
  ( cd "$ROOT/tests/legacy" && \
    TEST_BASE="$BASE" TEST_WS="$WS" TEST_DB="$TESTRUN/messenger.db" \
    TEST_LOG="$LOG" TEST_INDEX="$ROOT/static/index.html" \
    CHAT_TESTRUN_DIR="$TESTRUN" \
    timeout 200 python3 "$t" ) > "$out" 2>&1
  code=$?
  echo "### $t exit=$code"
  grep -E "NATIJA|✘|Traceback|AssertionError|Error" "$out" | tail -12
  natija=$(grep -oE "NATIJA: [0-9]+ ta o'tdi, [0-9]+ ta yiqildi" "$out" | tail -1)
  p=$(echo "$natija" | grep -oE "[0-9]+ ta o'tdi" | grep -oE "^[0-9]+" || echo 0)
  f=$(echo "$natija" | grep -oE "[0-9]+ ta yiqildi" | grep -oE "^[0-9]+" || echo 0)
  total_pass=$((total_pass + p))
  total_fail=$((total_fail + f))
  [ $code -ne 0 ] && rc=1
done

echo "=== Jami: $total_pass ta o'tdi, $total_fail ta yiqildi ==="
exit $rc
