#!/usr/bin/env bash
# Frontend manbalaridan static/index.html ni yig'adi va tiplarni tekshiradi.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/frontend"

if [ ! -d node_modules ]; then
  npm ci
fi

npm run typecheck
node build.mjs
node build.mjs --check
echo "[frontend] tayyor: $ROOT/static/index.html"
