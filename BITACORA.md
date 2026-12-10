# Bitácora

## v2.1 · 10 dic 2026 · lista para GitHub Pages

- Arreglo: Pages quedó sirviendo la raíz del repo y mostraba el README como página. Ahora la raíz
  tiene `index.html` (redirige a `docs/`) y `.nojekyll`, así que funciona con `/` o con `/docs`.

- La app pasa de `web/` a `docs/`: GitHub Pages la publica directo desde `main` y cada push la
  actualiza sola. `docs/.nojekyll` evita que Pages la procese con Jekyll.
- Sin datos personales en la página pública: el origen y destino por defecto ahora son
  Plaza de Armas → Costanera Center. Las pruebas usan Plaza Ñuñoa → Estadio Nacional.
- Habilidad `publicar-pages` (`.claude/skills/`) para publicar, activar Pages y revisar que la
  página esté arriba.

## v2 · 9 dic 2026 · caminar por donde se puede + botón play

- **Bug**: la primera ruta mandaba a caminar por donde no hay calle. El motor medía las caminatas en
  línea recta × 1,3. Al medirlas por calle real aparecieron **8.578 transbordos** que se daban por
  buenos (menos de 400 m en línea recta) y que no se pueden hacer caminando (autopista, río o
  condominio en medio), y 4.022 que eran más del doble de largos.
- Red peatonal desde OpenStreetMap (extracto BBBike, 6 dic 2026): 27.407 km caminables, 306 mil
  cruces y 441 mil tramos, en 101 bloques de ~6 km (`scripts/armar_calles.py`, `web/js/calles.js`).
  - No cuentan: autopistas, vías exclusivas de buses, obras ni calzadas con `foot=no`.
  - Privados (`access=private`): se puede salir del condominio propio y llegar al de destino, pero
    no cortar camino por uno ajeno.
- Transbordos precalculados por calle (`scripts/precalcular_pies.js` → `data/pies.json`, 162 mil pares).
- Accesos, egresos y caminata directa por calle en el navegador. Las caminatas se dibujan siguiendo
  la calle.
- Récords recalculados: la ruta real más larga es Pudahuel (Ecopellets) → San Bernardo (Las Brisas),
  3 h 3 min saliendo a las 07:00. Los pares que exigen 5 vehículos bajaron de 60 a 30 (de 168.510).
- **▶ Recorrido animado**:
  - play/pausa (también con la barra espaciadora) y velocidad de ×10 a ×1200;
  - barra para adelantar o retroceder;
  - cámara que sigue al viajero;
  - el tramo actual se resalta en el mapa y en la lista;
  - la micro avanza paradero por paradero.
- **Dónde estoy** (GPS), si el navegador lo permite.
- **Sin internet**: si el CDN no responde, se usan las copias de `web/lib/`.
- Arreglos:
  - el botón "Armar ruta brígida" ya no se parte en dos líneas;
  - la barra de recorrido no tapa los créditos del mapa.
- Pruebas nuevas en `test/` (`bash test/correr.sh`).

## v1 · 9 dic 2026 · primera versión

- GTFS de la Red (V171) a JSON compacto. RAPTOR por frecuencias, opciones tipo Google con chips de
  colores reales.
- Rutas troll (4 estilos, con presupuesto de tiempo) y maratón de 24 h.
- Récords reales: 411 puntos × 3 horas de salida.
- Mapa base de Santiago recortado de Protomaps y estilo día/noche.
- Interfaz Dark Aero.
