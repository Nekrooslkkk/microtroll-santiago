---
name: publicar-pages
description: Publica MicroTroll Santiago en GitHub Pages y revisa que la página esté arriba. Úsala siempre que se pida subir, publicar, actualizar o compartir la página o el link de MicroTroll, activar GitHub Pages, o cuando un cambio en docs/ ya esté listo para salir. También para revisar por qué la página no carga.
---

# Publicar MicroTroll en GitHub Pages

La página es **https://nekrooslkkk.github.io/microtroll-santiago/** y se sirve desde la carpeta
`docs/` de la rama `main`. No hay build ni workflow: **publicar es hacer push a `main`**, y
GitHub la actualiza en uno o dos minutos.

## 1. ¿Ya está activada?

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://nekrooslkkk.github.io/microtroll-santiago/
```

- `200`: está activa, pero revisa que sea la app y no el README hecho página:
  `curl -s URL | grep -c "Jekyll"` tiene que dar 0. Si da más, faltan `.nojekyll` o `index.html` en la raíz.
  Sigue con el paso 3.
- `404`: Pages no está activada (o se está desplegando recién; espera 2 minutos y prueba de nuevo).
  Sigue con el paso 2.

## 2. Activarla (una sola vez, la hace el dueño del repo)

En una sesión de Claude Code en la nube, el proxy bloquea la API de Pages
(`repos/.../pages` responde 403), así que no se puede activar desde ahí. Pásale al dueño estos pasos,
en este orden:

1. **Solo con cuenta gratis de GitHub** (Pages en un repo privado necesita GitHub Pro):
   https://github.com/Nekrooslkkk/microtroll-santiago/settings, al final, en *Danger Zone*:
   **Change visibility → Make public**. Antes, corre el chequeo de privacidad del paso 4 sobre
   todo el repo y su historial.
2. https://github.com/Nekrooslkkk/microtroll-santiago/settings/pages: en *Build and deployment*,
   **Source: Deploy from a branch**, **Branch: `main`**, **carpeta `/docs`**, y **Save**.
   Si quedó en la carpeta raíz (`/`), igual funciona: `index.html` de la raíz redirige a `docs/`.
   Con `/docs` la dirección queda más limpia (sin `/docs/` al final).
3. Esperar 1 o 2 minutos y volver al paso 1. El estado del despliegue se ve en
   https://github.com/Nekrooslkkk/microtroll-santiago/actions (*pages build and deployment*).

Si la sesión sí tiene acceso a la API de Pages (por ejemplo, desde el computador del dueño con `gh`):

```bash
gh api -X POST repos/Nekrooslkkk/microtroll-santiago/pages -f "source[branch]=main" -f "source[path]=/docs"
```

## 3. Publicar un cambio

1. `bash test/correr.sh`: todo en verde antes de publicar.
2. Chequeo de privacidad (paso 4).
3. Commit en `main` con un mensaje que diga qué cambia para quien usa la página.
   Anota el cambio en `BITACORA.md`.
4. `git push origin main`.
5. Espera 1 o 2 minutos y revisa:

```bash
U=https://nekrooslkkk.github.io/microtroll-santiago
curl -s "$U/" | grep -q 'id="mapa"\|url=docs/' && echo "OK abre la app" || echo "OJO: no es la app (¿README hecho página? revisa index.html y .nojekyll en la raíz)"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$U/js/app.js")" = 200 ] || U="$U/docs"   # Pages sirviendo la raíz
for f in "" js/app.js js/motor.js js/calles.js data/red.json data/pies.json data/calles/indice.json data/mapa.json; do
  printf "%s %s\n" "$(curl -s -o /dev/null -w '%{http_code}' "$U/$f")" "/$f"
done
```

Todo tiene que dar `200`. Pages cachea unos 10 minutos: si el navegador sigue mostrando lo viejo,
se recarga forzando (Ctrl+Shift+R) o se espera.

## 4. Chequeo de privacidad (antes de cada publicación)

La página es pública. En `docs/` no puede haber direcciones de casas ni nombres reales de personas
como valores por defecto. Los lugares por defecto son públicos (Plaza de Armas → Costanera Center).
Busca coordenadas y números de casa nuevos en `docs/js/app.js` y en las pruebas:

```bash
git grep -nE "[0-9]{3,5}, (La Florida|Maipú|Puente Alto|La Pintana|Ñuñoa)" -- docs test
```

Antes de hacer público el repo, revisa también el historial (`git log -p`). Si aparece algo
personal, avísale al dueño antes de publicar.

## Qué no hacer

- No muevas la app fuera de `docs/`: Pages solo sirve la raíz o `/docs`.
- No borres `.nojekyll` (raíz y `docs/`) ni `index.html` de la raíz: sin ellos, si Pages sirve la
  raíz, muestra el README convertido en página en vez de la app. Ya pasó una vez.
- No agregues un paso de build. La app es HTML + CSS + JS plano, así se mantiene sola.
- Archivos de más de 100 MB no entran a GitHub. Los datos se parten (`mapa-*.txt`, `calles/g_*.json`).
