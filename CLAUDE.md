# CLAUDE.md · contexto de MicroTroll Santiago

Lee `README.md` (qué es, estructura, cómo regenerar datos) y `BITACORA.md` (qué cambió y por qué)
antes de tocar algo. No hace falta que te re-expliquen el proyecto.

## Qué es
Mapa de micros y Metro de Santiago con ruteador propio. Lo central es trollear: rutas absurdamente
largas que igual llegan, maratones de 24 h, y récords reales de la Red. La marca visible es
"Edición Nekrodeinas 2027".

## Reglas
- **Sin build ni npm en la app**: `docs/` (la app; se llama así porque GitHub Pages la publica desde ahí) es HTML + CSS + JS plano (ES2020, `"use strict"`), se abre
  con cualquier servidor estático. Identificadores y comentarios en español.
- **Tiene que funcionar sin internet** cuando se sirve localmente (copias en `docs/lib/`) y degradarse
  sin romperse: si no llegan las calles, se camina en línea recta × 1,3.
- **Caminar solo por donde se puede**: toda caminata nueva pasa por `docs/js/calles.js`. Si agregas
  un tipo de caminata, la auditoría `test/caminatas.js` tiene que cubrirla.
- **Integridad de datos**: tiempos estimados se presentan como estimados; nada de inventar datos de
  la Red. Fuentes y licencias en el README (OSM es ODbL: mantener la atribución).
- El visor de artifacts de claude.ai no sirve binarios (`.pmtiles`, `.pbf`): por eso el mapa va en
  base64 (`data/mapa-*.txt`) y los glifos en `data/glifos.json`.

## Cómo probar
`bash test/correr.sh` (Node; las de navegador si hay Playwright). Para mirar a mano:
`cd docs && python3 -m http.server 8000`. El navegador cachea los `.js`: usa un puerto nuevo para ver cambios.

## Publicación
- **GitHub Pages**: https://nekrooslkkk.github.io/microtroll-santiago/ sirve `docs/` de `main`.
  Publicar = probar, commit y push a `main`. Todo el detalle está en la habilidad
  `.claude/skills/publicar-pages/SKILL.md`: úsala siempre que se hable de publicar o de la página.
- **Nada personal en `docs/`**: la página es pública. Ni direcciones de casas ni nombres reales como
  valores por defecto (el origen y destino por defecto son Plaza de Armas → Costanera Center).
- También vive como artifact privado en claude.ai: "MicroTroll Santiago",
  slug `89881a8c-c314-4a3d-9e28-81253008685e`. Para republicar, se suben los archivos de `docs/`
  menos `lib/`, `fonts/` y `.nojekyll`.
