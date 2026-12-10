# MicroTroll Santiago · Edición Nekrodeinas 2027

Mapa de micros y Metro de Santiago con un ruteador propio. Sirve como mapa normal, pero su gracia
es otra: arma **las rutas más brígidas e innecesarias posibles** que igual te dejan en tu destino,
maratones de 24 horas sin bajarse, y los **récords reales** de la Red (la ruta más larga de verdad).

Se ve como una app de mapas clásica (chips con el color real de cada recorrido, líneas punteadas para
caminar) envuelta en ventanas de vidrio oscuro estilo Windows 7 *Dark Aero*.

## Qué hace

| Pestaña | Qué hace |
|---|---|
| **Normal** | La ruta más rápida, como cualquier app de mapas. Sirve para medir cuánto te estás trolleando. |
| **Troll** | Eliges cuánto tiempo perder (30 min a 5 h) y un estilo: *Más micros*, *Vuelta larga*, *Tour de comunas* o *Caos total*. Siempre llega. Muestra el "índice de innecesariedad" contra la ruta normal. |
| **24 h** | Maratón: micro y Metro sin bajarse hasta 24 horas. De noche espera el nocturno. |
| **Récords** | La ruta real más larga entre 411 puntos de la ciudad, las que exigen 5 vehículos sí o sí, y lo más lejos desde tu origen. |

Además:

- **Caminatas por calles reales** (OpenStreetMap): nada de cruzar autopistas, ríos sin puente ni
  condominios ajenos. Del tuyo sí puedes salir, y al de destino sí puedes llegar.
- **▶ Recorrido animado**: la barra sobre el mapa reproduce el viaje. La micro avanza paradero por
  paradero con los tiempos del GTFS, a ×10 hasta ×1200, con la cámara siguiéndote y el paso actual
  resaltado en la lista.
- **Dónde estoy (GPS)**: aparece en la barra de tareas cuando el navegador deja pedir la ubicación.
  Tocas el punto azul y sales desde ahí.
- **Funciona sin internet** si lo sirves tú: las librerías del mapa tienen copia local en `docs/lib/`.

## Abrirlo

**En internet (GitHub Pages):** https://nekrooslkkk.github.io/microtroll-santiago/
Pages publica la carpeta `docs/` de la rama `main`: cada push a `main` actualiza la página sola
(en uno o dos minutos). Como va por https, ahí también funciona el botón de GPS en el celular.

Activarlo es una vez, en Settings → Pages: *Deploy from a branch*, rama `main`, carpeta `/docs`.
Si queda en la carpeta raíz (`/`), igual funciona: `index.html` de la raíz manda a `docs/`, y
`.nojekyll` evita que GitHub convierta el README en la portada.
En una cuenta gratis, GitHub Pages pide que el repo sea público. Los pasos están en
`.claude/skills/publicar-pages/SKILL.md`.

**En tu computador:** cualquier servidor web sirve (el navegador no deja leer los datos con `file://`):

```bash
cd docs
python3 -m http.server 8000
# y abre http://localhost:8000
```

La primera carga baja unos 22 MB (mapa de Santiago, red de micros y transbordos). Las calles se bajan
por bloques de ~6 km solo donde hace falta.

## Estructura

```
docs/                la app tal cual se publica (HTML + CSS + JS sin compilar, sin npm; GitHub Pages sirve esta carpeta)
  index.html
  css/aero.css       estilo Dark Aero
  js/estilo.js       estilo del mapa (día tipo Google / noche Dark Aero)
  js/calles.js       red peatonal: carga por bloques, enganche a la calle, A* con regla de condominios
  js/motor.js        ruteador: RAPTOR por frecuencias + rutas troll + récords
  js/app.js          interfaz, mapa, recorrido animado, GPS
  data/red.json      paraderos, recorridos, frecuencias (desde el GTFS)
  data/pies.json     transbordos a pie medidos por calle real
  data/calles/       red peatonal de OpenStreetMap en bloques (g_X_Y.json + indice.json)
  data/extremos.json récords precalculados
  data/mapa-*.txt    mapa base (PMTiles en base64: el visor de artifacts no sirve binarios)
  data/glifos.json   letras del mapa (Noto Sans)
  sprites/, fonts/   íconos y glifos del mapa base
  lib/               copias locales de MapLibre, PMTiles y Protomaps basemaps (respaldo sin internet)
scripts/             generadores de datos (Python y Node)
test/                pruebas (Node y Playwright)
.claude/skills/      habilidad "publicar-pages" para Claude Code: publicar y revisar la página
```

## Cómo funciona

- **Ruta normal**: RAPTOR (Delling, Pajor y Werneck, *Round-Based Public Transit Routing*, Microsoft
  Research, 2012), adaptado a frecuencias: cada ronda suma un vehículo, la espera es medio intervalo
  (tope 20 min) y la velocidad cambia según la hora.
- **Rutas troll**: unos 160 paseos al azar guiados por un puntaje (más micros, más km, más comunas)
  con el tiempo que diste como límite. Cuando se acaba, cierra con la ruta más rápida al destino sin
  repetir micros, y elige entre las mejores.
- **Caminar**: los transbordos entre paraderos se precalculan con la distancia por calle
  (`pies.json`). Para tu origen y destino, el navegador baja los bloques de calles cercanos y busca el
  camino con Dijkstra/A*. Fuera de la zona con calles (o si no cargan) se estima en línea recta × 1,3.
- **Pasajes**: hasta 2 transbordos en 120 minutos sin repetir servicio (tarifa integrada).

## Regenerar los datos

```bash
pip install -r scripts/requirements.txt
bash scripts/bajar_fuentes.sh                                   # GTFS, comunas y calles a datos-crudos/

python3 scripts/armar_red.py datos-crudos/gtfs datos-crudos/comunas docs/data/red.json
python3 -I scripts/armar_calles.py datos-crudos/osm/Santiago.osm.pbf docs/data    # -> docs/data/calles/
node scripts/precalcular_pies.js docs/data/red.json docs/data/calles docs/data/pies.json
node scripts/precalcular_records.js                             # -> docs/data/extremos.json (~20 s)

# mapa base (solo si quieres actualizarlo): recorta Santiago del mapa planetario de Protomaps
python3 scripts/extraer_mapa.py https://build.protomaps.com/AAAAMMDD.pmtiles docs/data/santiago.pmtiles 14
python3 scripts/empaquetar.py                                   # -> docs/data/mapa-*.txt y glifos.json
```

`scripts/estadisticas_osm.py` cuenta los tipos de calle del extracto (sirve para revisar qué cuenta
como caminable).

## Pruebas

```bash
bash test/correr.sh
```

Revisa sintaxis, la red peatonal, el motor (rutas normales y los 4 estilos troll), una auditoría de
caminatas sobre rutas al azar (ninguna en línea recta por donde no hay calle) y, si hay Playwright,
la interfaz en escritorio y teléfono, el maratón de 24 h y el modo sin internet.

## Límites conocidos

- Solo horario de **día hábil**. Los tiempos son estimados (por frecuencia, no en vivo).
- Las calles cubren lo que trae el extracto de BBBike (lon −70,95 a −70,45, lat −33,70 a −33,17).
  Más al sur (parte de Pirque, Buin, Paine) se camina en línea recta × 1,3.
- No hay búsqueda libre de direcciones: se buscan lugares, estaciones y códigos de paradero, o se toca el mapa.
- El GPS no aparece dentro de vistas incrustadas que bloquean la ubicación.

## Fuentes y licencias

- Recorridos, paraderos y frecuencias: GTFS de la Red Metropolitana de Movilidad (DTPM), V171 (14 nov 2026),
  https://www.dtpm.cl/descargas/gtfs/
- Mapa base y calles: © colaboradores de OpenStreetMap, licencia ODbL (https://www.openstreetmap.org/copyright).
  Teselas de Protomaps; extracto de calles de BBBike. `docs/data/calles/`, `docs/data/pies.json` y el mapa base
  derivan de OpenStreetMap y quedan bajo ODbL.
- Límites comunales: BCN, vía https://github.com/caracena/chile-geojson
- Regla de transbordos: https://www.red.cl/en/?p=42749 y https://www.chileatiende.gob.cl/fichas/80207
- Librerías: MapLibre GL JS y PMTiles (BSD-3-Clause), Protomaps basemaps; letras Noto Sans (SIL OFL).
- El código de este repo todavía no tiene licencia elegida por el autor.

Proyecto de fans sin fines de lucro. No está afiliado a la Red, al Metro ni a ninguna app de mapas.
