#!/usr/bin/env bash
# Corre todas las pruebas de MicroTroll.
#   bash test/correr.sh          # todo (las de navegador solo si hay Playwright)
# Las de navegador levantan docs/ en un puerto al azar y dejan capturas en test/capturas/.
set -uo pipefail
cd "$(dirname "$0")/.."
falla=0
paso() { echo; echo "== $1"; }

paso "sintaxis"
for f in docs/js/*.js scripts/*.js test/*.js; do node --check "$f" || { echo "  error en $f"; falla=1; }; done
python3 -m py_compile scripts/*.py || falla=1

paso "red peatonal";            node test/calles.js     || falla=1
paso "motor";                   node test/motor.js      || falla=1
paso "caminatas por calle real"; node test/caminatas.js 40 || falla=1

if node -e "require('playwright')" 2>/dev/null; then
  PUERTO=$((8800 + RANDOM % 900))
  (cd docs && exec python3 -m http.server "$PUERTO" >/dev/null 2>&1) &
  SRV=$!
  trap 'kill $SRV 2>/dev/null' EXIT
  sleep 1
  paso "interfaz (escritorio y teléfono)"; node test/ui.js "$PUERTO"      || falla=1
  paso "maratón de 24 h";                  node test/maraton.js "$PUERTO" || falla=1
  paso "sin internet";                     node test/offline.js "$PUERTO" || falla=1
else
  echo; echo "(sin Playwright: me salto las pruebas de navegador)"
fi

echo
if [ "$falla" = 0 ]; then echo "TODO OK"; else echo "HAY FALLAS"; fi
exit "$falla"
