#!/usr/bin/env bash
# Baja las fuentes crudas a datos-crudos/ (no se suben al repo: pesan y se pueden volver a bajar).
#   bash scripts/bajar_fuentes.sh
# Para otra versión del GTFS: GTFS_URL=https://www.dtpm.cl/descargas/gtfs/GTFS_AAAAMMDD.zip bash scripts/bajar_fuentes.sh
set -euo pipefail
cd "$(dirname "$0")/.."
D=datos-crudos
mkdir -p "$D/gtfs" "$D/comunas" "$D/osm"

GTFS_URL=${GTFS_URL:-https://www.dtpm.cl/descargas/gtfs/GTFS_20261114_v2.zip}
echo "GTFS de la Red (DTPM): $GTFS_URL"
curl -fL -o "$D/gtfs.zip" "$GTFS_URL"
unzip -oq "$D/gtfs.zip" -d "$D/gtfs"

echo "Comunas (límites BCN vía caracena/chile-geojson): RM y región de O'Higgins"
curl -fL -o "$D/comunas/rm.geojson" https://cdn.jsdelivr.net/gh/caracena/chile-geojson@master/13.geojson
curl -fL -o "$D/comunas/r6.geojson" https://cdn.jsdelivr.net/gh/caracena/chile-geojson@master/6.geojson

echo "Calles de OpenStreetMap (extracto BBBike de Santiago)"
curl -fL -o "$D/osm/Santiago.osm.pbf" https://download.bbbike.org/osm/bbbike/Santiago/Santiago.osm.pbf

echo "Listo. El mapa base se extrae aparte (ver README: scripts/extraer_mapa.py)."
