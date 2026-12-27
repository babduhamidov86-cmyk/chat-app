#!/usr/bin/env bash
# Barcha avtomatik testlar:
#   1) tests/test_*.py — unittest (API integratsiyasi + frontend shartnomasi), 10 test
#   2) tests/legacy/*.py — 461 legacy regressiya tekshiruvi (alohida vaqtinchalik nusxada)
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "== 1. Unittest to'plami =="
python3 -m unittest discover -s tests -p 'test_*.py' -v
unit_rc=$?

echo
echo "== 2. Legacy regressiya to'plami =="
bash "$ROOT/scripts/run_legacy_tests.sh"
legacy_rc=$?

if [ $unit_rc -ne 0 ] || [ $legacy_rc -ne 0 ]; then
  echo "TESTLAR YIQILDI (unittest=$unit_rc, legacy=$legacy_rc)"
  exit 1
fi
echo "Barcha testlar muvaffaqiyatli o'tdi."
