"use strict";
/* MicroTroll: interfaz. Depende de maplibregl, pmtiles, basemaps, EstiloMapa, Calles y Motor. */
{
const $ = s => document.querySelector(s);
const M = window.Motor;
const CLAVE = "microtroll.v1";
const TAM = { red: 2600000, mapa: 17536268, ext: 2000, glifos: 1074271, pies: 1342522, calles: 4000 };   // por si el servidor no manda Content-Length

// Los dos primeros son el origen y destino por defecto (después se recuerda lo último que usaste).
const LUGARES = [
  ["Plaza de Armas", -33.43742, -70.65128, "Santiago"],
  ["Costanera Center", -33.41803, -70.60675, "Providencia"],
  ["Palacio de La Moneda", -33.44282, -70.65421, "Santiago"],
  ["Ciudad Empresarial", -33.3898, -70.61836, "Huechuraba"],
  ["Plaza de San Bernardo", -33.59381, -70.70423, "San Bernardo"],
  ["Plaza de Puente Alto", -33.60952, -70.57584, "Puente Alto"],
  ["Plaza de Maipú", -33.5102, -70.757, "Maipú"],
  ["Plaza Ñuñoa", -33.45608, -70.59371, "Ñuñoa"],
  ["Estadio Monumental", -33.50647, -70.60492, "Macul"],
  ["Estadio Nacional", -33.46238, -70.60622, "Ñuñoa"],
  ["Parque O'Higgins", -33.46085, -70.65685, "Santiago"],
  ["Mall Plaza Vespucio", -33.51755, -70.59837, "La Florida"],
  ["Mall Plaza Oeste", -33.51784, -70.71737, "Cerrillos"],
].map(([n, lat, lon, s]) => ({ n, nom: n, s, lat, lon, tipo: "lugar" }));

const DICHOS = {
  micros: ["Ni el chofer entiende qué estás haciendo.", "Tu Bip! va a pedir licencia médica.", "Subir, validar, bajar, repetir. Es cardio.", "Técnicamente llegaste. Moralmente, no."],
  km: ["Le diste la vuelta a medio Santiago para llegar a la esquina.", "Si te preguntan, andabas viendo departamentos.", "Ruta certificada por el Ministerio de Hacer Hora."],
  comunas: ["Turismo comunal intensivo, cero fotos.", "Pasaporte comunal: timbrado.", "Conociste más comunas que muchos alcaldes."],
  caos: ["Esta ruta existe porque se puede, no porque se deba.", "Metro, micro, micro, caminata y fe.", "La micro te conoce más que tu familia."],
  maraton: ["Un día entero sin bajarse: la micro ya es tu casa.", "A las 3 de la mañana solo quedan tú y el nocturno.", "Récord personal de asiento ocupado."],
};

const E = {
  red: null, ext: null, map: null, listo: false, A: null, B: null,
  modo: "troll", estilo: "caos", estiloM: "km", sabor: "dia", verRed: true,
  semilla: 1, evitar: new Set(), sol: null, ops: [], sel: 0, marcas: [], lejos: null,
  calles: null, calcN: 0, viaje: null, gps: null,
};

/* ---------------- formato ---------------- */
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function fDur(s) {
  const m = Math.max(1, Math.round(s / 60));
  if (m < 60) return m + " min";
  const h = Math.floor(m / 60), r = m % 60;
  return h + " h" + (r ? " " + r + " min" : "");
}
function fHora(s) {
  const m = Math.round(s / 60);
  return String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
}
const fNum = (x, d) => x.toLocaleString("es-CL", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
const fKm = km => fNum(km, km < 10 ? 1 : 0) + " km";
const fM = m => (m < 1000 ? Math.round(m / 10) * 10 + " m" : fNum(m / 1000, 1) + " km");
const norm = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
function distKm(a, b) { return Math.hypot((a.lon - b.lon) * M.KX, (a.lat - b.lat) * M.KY) / 1000; }
function hora0() {
  const v = $("#hora").value || "10:00";
  const [h, m] = v.split(":").map(Number);
  return h * 3600 + m * 60;
}
function aviso(txt) {
  const a = $("#aviso");
  a.textContent = txt; a.hidden = false;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => { a.hidden = true; }, 2600);
}

/* ---------------- carga con progreso ---------------- */
const progreso = {};
function pintarProgreso() {
  let got = 0, tot = 0;
  for (const k in progreso) { got += progreso[k][0]; tot += progreso[k][1]; }
  $("#sp-barra").style.width = Math.min(100, tot ? got / tot * 100 : 0) + "%";
  $("#sp-num").textContent = fNum(got / 1048576, 1) + " de " + fNum(tot / 1048576, 1) + " MB";
}
async function bajar(url, clave, esperado) {
  progreso[clave] = [0, esperado || TAM[clave]];
  pintarProgreso();
  const r = await fetch(url);
  if (!r.ok) throw new Error("No se pudo bajar " + url + " (" + r.status + ")");
  const total = +r.headers.get("content-length") || esperado || TAM[clave];
  progreso[clave] = [0, total];
  if (!r.body || !r.body.getReader) {
    const b = await r.arrayBuffer();
    progreso[clave] = [b.byteLength, b.byteLength]; pintarProgreso();
    return b;
  }
  const lector = r.body.getReader(), partes = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    partes.push(value); n += value.length;
    progreso[clave] = [n, Math.max(total, n)]; pintarProgreso();
  }
  progreso[clave] = [n, n]; pintarProgreso();
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of partes) { out.set(p, o); o += p.length; }
  return out.buffer;
}
const texto = b => new TextDecoder().decode(b);

/* El mapa viene en partes de texto base64 (el servidor de artifacts no sirve .pmtiles). */
async function bajarMapa() {
  const man = JSON.parse(texto(await bajar("data/mapa.json", "mapa-man", 100)));
  const porParte = man.b64 / man.partes;
  progreso.mapa = [0, 0];
  const partes = await Promise.all(Array.from({ length: man.partes }, (_, i) =>
    bajar("data/mapa-" + i + ".txt", "mapa-" + i, porParte)));
  const out = new Uint8Array(man.bytes);
  let o = 0;
  for (const p of partes) {
    const u = new Uint8Array(EstiloMapa.b64(texto(p)));
    out.set(u, o); o += u.length;
  }
  return out.buffer;
}

/* ---------------- librerías del mapa ----------------
   Vienen de un CDN; si no hay internet (o el CDN se cae), se usan las copias de lib/. */
function cargarScript(src) {
  return new Promise((ok, mal) => {
    const el = document.createElement("script");
    el.src = src; el.onload = ok; el.onerror = () => mal(new Error("No cargó " + src));
    document.head.appendChild(el);
  });
}
async function asegurarLibs() {
  if (!window.maplibregl) {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = "lib/maplibre-gl.css";
    document.head.appendChild(l);
    await cargarScript("lib/maplibre-gl.js");
  }
  if (!window.pmtiles) await cargarScript("lib/pmtiles.js");
  if (!window.basemaps) await cargarScript("lib/basemaps.js");
}

/* ---------------- mapa ---------------- */
class FuenteMem {
  constructor(buf) { this.buf = buf; }
  getKey() { return "santiago"; }
  async getBytes(offset, length) { return { data: this.buf.slice(offset, offset + length) }; }
}
const BASE = new URL(".", location.href).href;

function montarMapa(buf) {
  const pm = new pmtiles.PMTiles(new FuenteMem(buf));
  const proto = new pmtiles.Protocol();
  proto.add(pm);
  maplibregl.addProtocol("pmtiles", proto.tile);
  maplibregl.addProtocol("glifo", EstiloMapa.protocoloGlifos(E.glifos));
  E.map = new maplibregl.Map({
    container: "mapa", style: EstiloMapa.estiloMapa(E.sabor, BASE),
    center: [-70.62, -33.48], zoom: 11.2, minZoom: 8, maxZoom: 18,
    maxBounds: [[-71.7, -34.6], [-69.8, -32.7]], attributionControl: { compact: true },
  });
  E.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  E.map.on("style.load", () => { capas(); dibujar(); if (E.viaje && E.viaje.k >= 0) resaltar(E.viaje.k); });
  E.map.on("dragstart", () => {       // si el usuario mueve el mapa, la cámara deja de seguir
    const v = E.viaje;
    if (v && v.seguir && v.corre) { v.seguir = false; $("#pl-seguir").setAttribute("aria-pressed", false); }
  });
  E.map.on("click", clicMapa);
  E.map.on("styleimagemissing", ev => {     // íconos que el sprite no trae: transparentes
    if (!E.map.hasImage(ev.id)) E.map.addImage(ev.id, { width: 1, height: 1, data: new Uint8Array(4) });
  });
  E.map.on("movestart", () => { $("#ctx").hidden = true; });
}

function capas() {
  const m = E.map, noche = E.sabor === "noche";
  const vacio = { type: "FeatureCollection", features: [] };
  for (const s of ["red-metro", "red-est", "r-lin", "r-pie", "r-par", "r-int"]) if (!m.getSource(s)) m.addSource(s, { type: "geojson", data: vacio });
  m.getSource("red-metro").setData(redMetro());
  m.getSource("red-est").setData(estaciones());
  m.addLayer({ id: "red-metro", type: "line", source: "red-metro", layout: { "line-join": "round", "line-cap": "round", visibility: E.verRed ? "visible" : "none" },
    paint: { "line-color": ["get", "c"], "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1.5, 13, 3.5, 16, 6], "line-opacity": noche ? .75 : .6 } });
  m.addLayer({ id: "red-est", type: "circle", source: "red-est", minzoom: 11.5, layout: { visibility: E.verRed ? "visible" : "none" },
    paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 2.5, 16, 5], "circle-color": "#fff", "circle-stroke-color": ["get", "c"], "circle-stroke-width": 2 } });
  m.addLayer({ id: "red-est-n", type: "symbol", source: "red-est", minzoom: 13.5, layout: { visibility: E.verRed ? "visible" : "none",
    "text-field": ["get", "n"], "text-font": ["Noto Sans Medium"], "text-size": 12, "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true },
    paint: { "text-color": noche ? "#cfe3f5" : "#3c4043", "text-halo-color": noche ? "#0b1520" : "#ffffff", "text-halo-width": 1.6 } });
  m.addLayer({ id: "r-pie", type: "line", source: "r-pie", layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": noche ? "#9fc4e6" : "#5f6368", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 3, 15, 6], "line-dasharray": [0, 2] } });
  m.addLayer({ id: "r-cas", type: "line", source: "r-lin", layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": noche ? "#06101a" : "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 7, 15, 12] } });
  m.addLayer({ id: "r-lin", type: "line", source: "r-lin", layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": ["get", "c"], "line-width": ["interpolate", ["linear"], ["zoom"], 10, 4, 15, 8] } });
  m.addLayer({ id: "r-int", type: "circle", source: "r-int", minzoom: 13,
    paint: { "circle-radius": 2.6, "circle-color": "#fff", "circle-stroke-color": ["get", "c"], "circle-stroke-width": 1.4 } });
  m.addLayer({ id: "r-par", type: "circle", source: "r-par",
    paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 4, 15, 7], "circle-color": "#ffffff", "circle-stroke-color": noche ? "#06101a" : "#202124", "circle-stroke-width": 2.5 } });
}

function redMetro() {
  const red = E.red, mejor = new Map();
  for (const p of red.pat) {
    if (red.modo(p) === 0) continue;
    const r = red.ruta(p);
    if (r[0] === "MTR") continue;
    const k = p.r;
    if (!mejor.has(k) || p.p.length > mejor.get(k).p.length) mejor.set(k, p);
  }
  return { type: "FeatureCollection", features: [...mejor.values()].map(p => ({
    type: "Feature", properties: { c: "#" + red.ruta(p)[2] }, geometry: { type: "LineString", coordinates: red.geo(p) } })) };
}
function estaciones() {
  const red = E.red, vistos = new Map();
  for (const p of red.pat) {
    if (red.modo(p) === 0 || red.ruta(p)[0] === "MTR") continue;
    for (const s of p.p) {
      const k = red.est[s] || red.nom[s];
      if (!vistos.has(k)) vistos.set(k, { s, c: "#" + red.ruta(p)[2] });
    }
  }
  return { type: "FeatureCollection", features: [...vistos.values()].map(({ s, c }) => ({
    type: "Feature", properties: { n: red.nom[s], c }, geometry: { type: "Point", coordinates: [red.lon[s], red.lat[s]] } })) };
}

function cambiarSabor(s) {
  if (E.sabor === s) return;
  E.sabor = s;
  $("#tk-dia").setAttribute("aria-pressed", s === "dia");
  $("#tk-noche").setAttribute("aria-pressed", s === "noche");
  $("#mapa").classList.toggle("noche", s === "noche");
  if (E.map) E.map.setStyle(EstiloMapa.estiloMapa(s, BASE), { diff: false });
  guardar();
}

function chipHTML(t, conMin) {
  if (t.tipo === "pie") return `<span class="chip pie"><svg><use href="#i-pie"/></svg>${conMin ? Math.max(1, Math.round(t.dur / 60)) : ""}</span>`;
  if (t.tipo === "espera") return `<span class="chip pie"><svg><use href="#i-reloj"/></svg>${Math.round(t.dur / 60)}</span>`;
  const st = `background:${esc(t.color)};color:${esc(t.texto)}`;
  if (t.tipo === "metro") return `<span class="chip metro" style="${st}"><span class="m" style="color:${esc(t.color)}">M</span>${esc(t.ruta)}</span>`;
  const ic = t.tipo === "tren" ? "i-tren" : "i-bus";
  return `<span class="chip" style="${st}"><svg><use href="#${ic}"/></svg>${esc(t.ruta)}</span>`;
}

function dibujar() {
  const m = E.map;
  if (!m || !m.getSource("r-lin")) return;
  for (const mk of E.marcas) mk.remove();
  E.marcas = [];
  const sol = E.sol, red = E.red;
  const lin = [], pie = [], par = [], int = [];
  if (sol) {
    sol.tramos.forEach((t, k) => {
      if (t.tipo === "pie") {
        pie.push({ type: "Feature", properties: { k }, geometry: { type: "LineString", coordinates: trazoPie(t) } });
      } else if (t.partes) {
        let largo = null, lmax = -1;
        for (const q of t.partes) {
          const p = red.pat[q.pat];
          const g = red.tramo(p, q.i, q.j);
          lin.push({ type: "Feature", properties: { c: t.color, k }, geometry: { type: "LineString", coordinates: g } });
          for (let x = q.i + 1; x < q.j; x++) int.push(pt(red.lon[p.p[x]], red.lat[p.p[x]], { c: t.color }));
          if (g.length > lmax) { lmax = g.length; largo = g; }
        }
        par.push(pt(t.desde.lon, t.desde.lat), pt(t.hasta.lon, t.hasta.lat));
        if (largo) {
          const f = [0.5, 0.3, 0.7][E.marcas.length % 3];
          const el = document.createElement("div");
          el.className = "mk-chip";
          el.innerHTML = chipHTML(t);
          E.marcas.push(new maplibregl.Marker({ element: el }).setLngLat(largo[Math.floor((largo.length - 1) * f)]).addTo(m));
        }
      }
    });
  }
  m.getSource("r-lin").setData(fc(lin));
  m.getSource("r-pie").setData(fc(pie));
  m.getSource("r-par").setData(fc(par));
  m.getSource("r-int").setData(fc(int));
  if (E.A) {
    const el = document.createElement("div"); el.className = "mk-o";
    E.marcas.push(new maplibregl.Marker({ element: el }).setLngLat([E.A.lon, E.A.lat]).addTo(m));
  }
  if (E.B) {
    const el = document.createElement("div");
    el.innerHTML = '<svg class="mk-d" viewBox="0 0 30 40"><use href="#i-pin"/></svg>';
    E.marcas.push(new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([E.B.lon, E.B.lat]).addTo(m));
  }
}
/* Caminata: por la calle real si ya se calculó; si no, recta (se corrige apenas llegan las calles). */
function trazoPie(t) {
  return t.trazo || [[t.desde.lon, t.desde.lat], [t.hasta.lon, t.hasta.lat]];
}
function dibujarPie() {
  const m = E.map;
  if (!m || !m.getSource("r-pie") || !E.sol) return;
  const f = [];
  E.sol.tramos.forEach((t, k) => { if (t.tipo === "pie") f.push({ type: "Feature", properties: { k }, geometry: { type: "LineString", coordinates: trazoPie(t) } }); });
  m.getSource("r-pie").setData(fc(f));
}

/* Calcula por dónde se camina de verdad cada tramo a pie (baja los bloques de calles que falten). */
async function trazar(sol) {
  const C = E.calles;
  if (!C || !sol || sol._trazado) return;
  sol._trazado = true;
  for (const t of sol.tramos) {
    if (t.tipo !== "pie") continue;
    const pts = [];
    for (const z of t.piezas || [{ desde: t.desde, hasta: t.hasta, dist: t.dist }]) {
      let g = null;
      if (z.dist >= 25 && C.cubre(z.desde.lat, z.desde.lon) && C.cubre(z.hasta.lat, z.hasta.lon)) {
        try { await C.asegurarEntre(z.desde, z.hasta, 400); } catch (e) { console.warn("calles", e); }
        const r = C.camino(z.desde, z.hasta, { aPub: z.desde.stop != null, bPub: z.hasta.stop != null, max: Math.max(900, z.dist * 1.6 + 400) });
        if (r) g = r.pts;
      }
      for (const p of g || [[z.desde.lon, z.desde.lat], [z.hasta.lon, z.hasta.lat]]) pts.push(p);
    }
    t.trazo = pts;
  }
  if (E.sol === sol) {
    dibujarPie();
    if (E.viaje && E.viaje.sol === sol) { E.viaje.segs = armarViaje(sol); if (E.viaje.mk) moverA(E.viaje.t); }
  }
}

const pt = (lon, lat, props) => ({ type: "Feature", properties: props || {}, geometry: { type: "Point", coordinates: [lon, lat] } });
const fc = f => ({ type: "FeatureCollection", features: f });

function centrar() {
  if (!E.map) return;
  const pts = [];
  if (E.sol) for (const t of E.sol.tramos) {
    if (t.partes) for (const q of t.partes) for (const c of E.red.tramo(E.red.pat[q.pat], q.i, q.j)) pts.push(c);
    else if (t.desde) for (const c of trazoPie(t)) pts.push(c);
  }
  if (E.A) pts.push([E.A.lon, E.A.lat]);
  if (E.B) pts.push([E.B.lon, E.B.lat]);
  if (!pts.length) return;
  const b = new maplibregl.LngLatBounds(pts[0], pts[0]);
  for (const p of pts) b.extend(p);
  const movil = innerWidth <= 720, panel = $("#panel"), barra = $("#play").hidden ? 0 : $("#play").offsetHeight + 24;
  const pad = movil
    ? { top: 50 + barra, bottom: (panel.classList.contains("min") ? 40 : panel.offsetHeight) + 20, left: 30, right: 30 }
    : { top: 50, bottom: 40 + barra, left: (panel.classList.contains("min") ? 0 : panel.offsetWidth + 12) + 40, right: 60 };
  E.map.fitBounds(b, { padding: pad, maxZoom: 15.5, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900 });
}

/* ---------------- clic en el mapa ---------------- */
let puntoCtx = null;
function clicMapa(ev) {
  const { lng, lat } = ev.lngLat;
  const c = E.red.cercaLL(lat, lng, 600).sort((a, b) => a[1] - b[1])[0];
  const ref = c ? E.red.nom[c[0]] + " (" + E.red.comunas[E.red.com[c[0]]] + ")" : "";
  puntoCtx = { lat, lon: lng, nom: c ? "Cerca de " + E.red.nom[c[0]] : "Punto en el mapa" };
  $("#ctx-dir").textContent = c ? "Paradero más cercano a " + Math.round(c[1]) + " m: " + ref : "No hay paraderos a menos de 600 m.";
  const box = $("#ctx");
  box.hidden = false;
  const r = $("#mapa").getBoundingClientRect();
  const x = Math.min(innerWidth - box.offsetWidth - 8, Math.max(8, r.left + ev.point.x + 12));
  const y = Math.min(innerHeight - box.offsetHeight - 54, Math.max(8, r.top + ev.point.y + 12));
  box.style.left = x + "px"; box.style.top = y + "px";
}

/* ---------------- búsqueda ---------------- */
let indice = [];
function armarIndice() {
  const red = E.red, ests = new Map();
  indice = LUGARES.map(x => Object.assign({ k: norm(x.n + " " + x.s) }, x));
  for (let s = 0; s < red.n; s++) {
    const com = red.comunas[red.com[s]];
    if (red.tipo[s] !== 0) {
      const k = red.est[s] || red.nom[s];
      if (ests.has(k)) continue;
      const lineas = new Set();
      for (let e = red.spIni[s]; e < red.spIni[s + 1]; e++) lineas.add(red.ruta(red.pat[red.spPat[e]])[0]);
      ests.set(k, 1);
      const r = red.ruta(red.pat[red.spPat[red.spIni[s]]]);
      indice.push({ n: red.nom[s], s: (red.tipo[s] === 1 ? "Metro " : "Tren ") + [...lineas].join(" · ") + " · " + com, lat: red.lat[s], lon: red.lon[s], tipo: red.tipo[s] === 1 ? "metro" : "tren", c: "#" + r[2], k: norm(red.nom[s] + " " + com + (red.tipo[s] === 1 ? " metro estacion" : " tren estacion")) });
    } else {
      indice.push({ n: red.nom[s], s: (red.cod[s] ? red.cod[s] + " · " : "") + com, lat: red.lat[s], lon: red.lon[s], tipo: "paradero", k: norm(red.nom[s] + " " + red.cod[s] + " " + com) });
    }
  }
}
function buscar(q) {
  const t = norm(q).split(" ").filter(Boolean);
  if (!t.length) return [];
  const pri = { lugar: 0, metro: 1, tren: 1, paradero: 2 };
  const out = [];
  for (const x of indice) {
    if (!t.every(w => x.k.includes(w))) continue;
    const ini = x.k.startsWith(t[0]) || x.k.includes(" " + t[0]) ? 0 : 1;
    out.push([pri[x.tipo] * 2 + ini, x]);
    if (out.length > 400) break;
  }
  out.sort((a, b) => a[0] - b[0] || a[1].n.length - b[1].n.length);
  return out.slice(0, 8).map(x => x[1]);
}
let campoAct = null, sugs = [], sugI = -1;
function mostrarSug(campo) {
  campoAct = campo;
  const q = campo.value;
  sugs = buscar(q); sugI = -1;
  const ul = $("#sug");
  if (!q.trim()) { ul.hidden = true; return; }
  ul.style.top = (campo.offsetTop + campo.offsetHeight + 4) + "px";
  ul.innerHTML = sugs.length ? sugs.map((x, i) => {
    const ic = x.tipo === "metro" ? `<span class="ic" style="background:${esc(x.c)};color:#fff">M</span>`
      : x.tipo === "tren" ? `<span class="ic" style="background:${esc(x.c)};color:#fff"><svg width="16" height="16"><use href="#i-tren"/></svg></span>`
      : x.tipo === "lugar" ? `<span class="ic" style="background:#d93025;color:#fff"><svg width="14" height="18" viewBox="0 0 30 40"><use href="#i-pin"/></svg></span>`
      : `<span class="ic" style="background:#2c3e52;color:#fff"><svg width="16" height="16"><use href="#i-bus"/></svg></span>`;
    return `<li role="option" data-i="${i}">${ic}<span>${esc(x.n)}<small>${esc(x.s)}</small></span></li>`;
  }).join("") : `<li><span></span><span>No encontré «${esc(q)}».<small>Prueba con un paradero, una estación, o toca el mapa en el punto exacto.</small></span></li>`;
  ul.hidden = false;
}
function elegirSug(i) {
  const x = sugs[i];
  if (!x || !campoAct) return;
  const p = { lat: x.lat, lon: x.lon, nom: x.n };
  campoAct.value = x.n;
  $("#sug").hidden = true;
  if (campoAct.id === "q-a") E.A = p; else E.B = p;
  E.evitar.clear();
  guardar();
  dibujar();
  if (E.A && E.B && E.modo !== "records") calcular();
}

/* ---------------- cálculo ---------------- */
function enCurso() {
  $("#res").innerHTML = '<div class="cargando"><span class="rueda"></span>Probando cientos de combinaciones de micros…</div>';
  for (const b of document.querySelectorAll(".ctrl .btn")) b.disabled = true;
}
function fin() { for (const b of document.querySelectorAll(".ctrl .btn")) b.disabled = false; }

/* Baja los bloques de calles alrededor del origen y destino (para caminar por donde se puede). */
async function prepararCalles() {
  const C = E.calles;
  if (!C) return;
  const R = M.R_ACCESO + 300, ps = [];
  if (E.A) ps.push(C.asegurarCerca(E.A.lat, E.A.lon, R));
  if (E.B) ps.push(C.asegurarCerca(E.B.lat, E.B.lon, R));
  if (E.A && E.B && distKm(E.A, E.B) < 3.3) ps.push(C.asegurarEntre(E.A, E.B, 600));
  try { await Promise.all(ps); } catch (e) { console.warn("No llegaron las calles: se camina en línea recta", e); }
}

function calcular(otra) {
  if (!E.listo) return;
  if (E.modo === "records") { pintarRecords(); return; }
  if (!E.A || (!E.B && !(E.modo === "maraton" && !$("#volver").checked))) {
    $("#res").innerHTML = '<p class="vacio">Elige un origen y un destino: escríbelos arriba o toca el mapa.</p>';
    return;
  }
  if (otra && E.sol && E.sol.firma) { E.evitar.add(E.sol.firma); E.semilla++; }
  enCurso();
  pararViaje();
  const n = ++E.calcN;
  prepararCalles().then(() => setTimeout(() => {
    if (n !== E.calcN) return;          // llegó un cálculo más nuevo
    try {
      const t0 = hora0(), red = E.red;
      if (E.modo === "normal") {
        E.ops = M.opciones(red, E.A, E.B, t0);
        E.sel = 0;
        E.sol = E.ops[0] || null;
        pintarOpciones();
      } else if (E.modo === "troll") {
        const T = +$("#presu").value * 60;
        const base = M.opciones(red, E.A, E.B, t0)[0];
        E.sol = M.trollear(red, E.A, E.B, t0, T, E.estilo, E.semilla, { evitar: E.evitar });
        if (E.sol) E.sol.base = base;
        pintarTroll("troll");
      } else {
        const T = +$("#horas").value * 3600;
        const B = $("#volver").checked ? E.B : null;
        const t = hora0();
        E.sol = M.trollear(red, E.A, B, t, T, E.estiloM, E.semilla, { evitar: E.evitar, intentos: 40 });
        pintarTroll("maraton");
      }
    } catch (e) {
      console.error(e);
      $("#res").innerHTML = '<p class="vacio">Algo falló calculando la ruta: ' + esc(e.message) + "</p>";
    }
    fin();
    dibujar();
    nuevoViaje();
    centrar();
    trazar(E.sol);
    if (innerWidth <= 720) {
      const it = $("#panel .interior");
      it.scrollTo({ top: $("#res").offsetTop - 8, behavior: "smooth" });
    }
  }, 20));
}

/* ---------------- pintar resultados ---------------- */
function chipsResumen(sol) {
  const vis = sol.tramos.filter(t => t.tipo !== "pie" || t.dur > 60);
  return vis.map(t => chipHTML(t, true)).join('<span class="sep">›</span>');
}

function pintarOpciones() {
  if (!E.ops.length) {
    $("#res").innerHTML = '<p class="vacio">No encontré una ruta en micro o Metro a esta hora. Prueba otra hora (de noche el Metro cierra).</p>';
    return;
  }
  $("#res").innerHTML = E.ops.map((o, i) => `
    <div class="opcion${i === E.sel ? " sel" : ""}" data-i="${i}" tabindex="0">
      <div class="op-cab"><div class="chips">${chipsResumen(o)}</div><div class="dur">${fDur(o.dur)}</div></div>
      <div class="op-sub"><span>${fHora(o.t0)} – ${fHora(o.t1)}</span><span>${fM(o.kmPie * 1000)} a pie · ${o.pasajes} ${o.pasajes === 1 ? "pasaje" : "pasajes"}</span></div>
    </div>${i === E.sel ? pasosHTML(o) : ""}`).join("");
}

function pintarTroll(tipo) {
  const s = E.sol;
  if (!s) {
    $("#res").innerHTML = '<p class="vacio">No salió ninguna ruta brígida con ese tiempo. Dale más minutos o prueba otro estilo.</p>';
    return;
  }
  const red = E.red;
  const veh = s.tramos.filter(t => t.partes);
  const nMicro = veh.filter(t => t.tipo === "bus").length, nMetro = veh.filter(t => t.tipo === "metro").length, nTren = veh.filter(t => t.tipo === "tren").length;
  const partes = [];
  if (nMicro) partes.push(nMicro + (nMicro === 1 ? " micro" : " micros"));
  if (nMetro) partes.push(nMetro + " Metro");
  if (nTren) partes.push(nTren + " tren");
  const linea = partes.join(", ").replace(/, ([^,]*)$/, " y $1");
  const recto = E.B ? distKm(E.A, E.B) : 0;
  const titulo = tipo === "maraton"
    ? `${fDur(s.dur)} arriba: ${linea}, ${fKm(s.km)}`
    : `${linea} para avanzar ${fKm(recto)}`;
  const lista = DICHOS[tipo === "maraton" ? "maraton" : s.estilo] || DICHOS.caos;
  let dicho = lista[(E.semilla - 1) % lista.length];
  if (s.km > 230) dicho += ` Son más km que ir de Santiago a Valparaíso y volver (unos ${fNum(240)} km).`;
  else if (s.km > 90) dicho += ` Más o menos lo que hay de Santiago a Rancagua (unos 90 km).`;
  const indice = s.base ? s.dur / s.base.dur : 0;
  const cif = [
    [fDur(s.dur), "en total"],
    [String(veh.length), veh.length === 1 ? "vehículo" : "vehículos"],
    [String(s.comunas.length), "comunas"],
    [fKm(s.km), "arriba de algo"],
    [String(s.pasajes), s.pasajes === 1 ? "pasaje" : "pasajes"],
  ];
  if (indice) cif.push(["×" + fNum(indice, 1), "innecesariedad", true]);
  $("#res").innerHTML = `
    <div class="troll-cab">
      <h2>${esc(titulo)}</h2>
      <p class="dicho">${esc(dicho)}${s.base ? " La ruta normal: " + esc(fDur(s.base.dur)) + "." : ""}</p>
      <div class="cifras">${cif.map(c => `<div class="cifra${c[2] ? " grande" : ""}"><b>${esc(c[0])}</b><span>${esc(c[1])}</span></div>`).join("")}</div>
      <div class="chips">${chipsResumen(s)}</div>
    </div>
    <div class="acciones">
      <button class="btn" id="r-otra"><svg><use href="#i-dado"/></svg>Otra ruta</button>
      <button class="btn" id="r-copiar"><svg><use href="#i-copiar"/></svg>Copiar ruta</button>
    </div>
    ${pasosHTML(s)}`;
  $("#r-otra").onclick = () => calcular(true);
  $("#r-copiar").onclick = copiar;
}

function pasosHTML(sol) {
  const red = E.red, filas = [];
  let k = -1;
  const fila = (cl, hr, c, tx) => filas.push(`<div class="paso ${cl}" data-k="${k}"${c ? ` style="--c:${esc(c)}"` : ""}><div class="hr">${hr}</div><div class="eje"><i></i></div><div class="tx">${tx}</div></div>`);
  const tr = sol.tramos;
  const ini = tr[0], ult = tr[tr.length - 1];
  if (E.A && ini && ini.tipo === "pie") fila("parada", fHora(sol.t0), "", `<b>${esc(E.A.nom)}</b>`);
  for (k = 0; k < tr.length; k++) {
    const t = tr[k];
    if (t.tipo === "pie") {
      const hasta = k === tr.length - 1 || !tr[k + 1].partes ? ` hasta <b>${esc(t.hasta.nom)}</b>` : "";
      const msg = t.dist < 30 ? "Cambio de andén o de paradero" : "Camina " + fDur(t.dur) + " (" + fM(t.dist) + ")";
      fila("pie", "", "", msg + hasta);
    } else if (t.tipo === "espera") {
      fila("espera", fHora(t.t0), "", `<b>Esperando en ${esc(t.en.nom)}</b><small>${fDur(t.dur)} sin micros a esta hora: toca el nocturno o el primer Metro</small>`);
    } else {
      const s0 = t.desde.stop, cod = s0 != null && red.cod[s0] ? red.cod[s0] + " · " : "";
      const com = s0 != null ? red.comunas[red.com[s0]] : "";
      fila("parada", fHora(t.tSub), t.color, `<b>${esc(t.desde.nom)}</b><small>${esc(cod + com)}</small>`);
      const cada = t.intervalo ? "Pasa cada " + Math.max(1, Math.round(t.intervalo / 60)) + " min · " : "";
      const exp = t.expreso ? " · Ruta " + esc(t.expreso) : "";
      fila("", "", t.color, `${chipHTML(t)} hacia <b>${esc(t.hacia)}</b>${exp}<small>${cada}espera ~${Math.max(1, Math.round(t.espera / 60))} min</small><small>${t.paradas} ${t.paradas === 1 ? "parada" : "paradas"} · ${fDur(t.dur)} · ${fKm(t.dist / 1000)}</small>`);
      const s1 = t.hasta.stop;
      fila("parada", fHora(t.t1), t.color, `<b>${esc(t.hasta.nom)}</b><small>Te bajas aquí${s1 != null ? " · " + esc(red.comunas[red.com[s1]]) : ""}</small>`);
    }
  }
  k = tr.length - 1;
  if (E.B && ult && ult.tipo === "pie" && sol.destinoFinal !== false) fila("parada", fHora(sol.t1), "", `<b>${esc(E.B.nom)}</b><small>Llegaste. Más o menos.</small>`);
  return `<div class="pasos">${filas.join("")}</div>`;
}

function textoRuta(s) {
  const out = [`Ruta brígida MicroTroll (Edición Nekrodeinas 2027)`];
  if (E.A) out.push(`De: ${E.A.nom}${E.B ? "  →  A: " + E.B.nom : ""}`);
  out.push(`${fHora(s.t0)} – ${fHora(s.t1)} · ${fDur(s.dur)} · ${s.tramos.filter(t => t.partes).length} vehículos · ${s.comunas.length} comunas · ${fKm(s.km)} · ${s.pasajes} pasajes`);
  let n = 1;
  for (const t of s.tramos) {
    if (t.tipo === "pie") { if (t.dist > 30) out.push(`${n++}. Camina ${fM(t.dist)} hasta ${t.hasta.nom}`); }
    else if (t.tipo === "espera") out.push(`${n++}. Espera ${fDur(t.dur)} en ${t.en.nom}`);
    else out.push(`${n++}. ${t.ruta} hacia ${t.hacia}: de ${t.desde.nom} a ${t.hasta.nom} (${t.paradas} paradas, ${fDur(t.dur)})`);
  }
  if (s.base) out.push(`Índice de innecesariedad: ×${fNum(s.dur / s.base.dur, 1)} (la ruta normal es de ${fDur(s.base.dur)})`);
  return out.join("\n");
}
async function copiar() {
  try { await navigator.clipboard.writeText(textoRuta(E.sol)); aviso("Ruta copiada: pégala en el grupo."); }
  catch (e) { aviso("Tu navegador no dejó copiar. Haz una captura, que también sirve."); }
}

/* ---------------- récords ---------------- */
function pintarRecords() {
  const red = E.red, ex = E.ext;
  const idx = id => red.id.indexOf(id);
  const nombre = s => red.nom[s] + " (" + red.comunas[red.com[s]] + ")";
  const fila = (r, i, grupo) => {
    const a = idx(r.a), b = idx(r.b);
    if (a < 0 || b < 0) return "";
    return `<div class="rec" data-g="${grupo}" data-i="${i}" tabindex="0"><b>${esc(red.comunas[red.com[a]])} → ${esc(red.comunas[red.com[b]])}</b><small>${esc(nombre(a))} a ${esc(nombre(b))} · ${r.veh} vehículos · saliendo ${String(r.hora).padStart(2, "0")}:00</small><span class="n">${fDur(r.min * 60)}</span></div>`;
  };
  const tot = Object.values(ex.hist).reduce((a, b) => a + b, 0);
  const maxH = Math.max(...Object.values(ex.hist));
  const vmax = Math.max(...ex.vehiculos.map(v => v.vmin));
  let h = `<div class="records">
    <h3>La ruta real más larga de la Red: ${fDur(ex.tiempo[0].min * 60)}</h3>
    <p>El camino más rápido posible entre ${fNum(ex.celdas)} puntos repartidos por la ciudad, probando salidas a las 07:00, 10:00 y 18:00. Aun haciéndolo perfecto, demoras esto.</p>
    ${ex.tiempo.slice(0, 8).map((r, i) => fila(r, i, "tiempo")).join("")}
    <h3>Las que exigen ${vmax} vehículos sí o sí</h3>
    <p>No hay forma de hacerlas con menos: ${ex.hist[vmax] || 0} de ${fNum(tot)} pares de puntos.</p>
    ${ex.vehiculos.filter(v => v.vmin === vmax).slice(0, 6).map((r, i) => fila(r, i, "vehiculos")).join("")}
    <h3>¿Cuántos vehículos necesitas en Santiago?</h3>
    <p>Mínimo de micros o trenes para unir dos puntos cualquiera de la ciudad.</p>
    <div class="hist">${Object.entries(ex.hist).filter(([k]) => k !== "0").map(([k, v]) => `<div><span>${k} ${k === "1" ? "vehículo" : "vehículos"}</span><i style="width:${(v / maxH * 100).toFixed(1)}%"></i><span>${fNum(v / tot * 100, v / tot < .01 ? 2 : 0)}%</span></div>`).join("")}</div>`;
  if (E.lejos) {
    h += `<h3>Lo más lejos desde ${esc(E.A ? E.A.nom : "tu origen")}</h3><p>Con la mejor ruta posible saliendo a las ${$("#hora").value}.</p>` +
      E.lejos.map((x, i) => `<div class="rec" data-g="lejos" data-i="${i}" tabindex="0"><b>${esc(red.comunas[red.com[x.s]])}</b><small>${esc(red.nom[x.s])} · ${x.k} vehículos</small><span class="n">${fDur(x.t)}</span></div>`).join("");
  }
  $("#res").innerHTML = h + "</div>";
}

function abrirRecord(g, i) {
  const red = E.red;
  let a, b, hora;
  if (g === "lejos") {
    const x = E.lejos[i];
    E.B = { lat: red.lat[x.s], lon: red.lon[x.s], nom: red.nom[x.s] };
  } else {
    const r = E.ext[g][i];
    a = red.id.indexOf(r.a); b = red.id.indexOf(r.b); hora = r.hora;
    E.A = { lat: red.lat[a], lon: red.lon[a], nom: red.nom[a] };
    E.B = { lat: red.lat[b], lon: red.lon[b], nom: red.nom[b] };
    $("#hora").value = String(hora).padStart(2, "0") + ":00";
  }
  $("#q-a").value = E.A.nom; $("#q-b").value = E.B.nom;
  ponerModo("normal");
  calcular();
}

/* ---------------- modos y estado ---------------- */
function ponerModo(m) {
  E.modo = m;
  for (const k of ["normal", "troll", "maraton", "records"]) {
    $("#t-" + k).setAttribute("aria-selected", k === m);
    $("#c-" + k).hidden = k !== m;
  }
  guardar();
}
function guardar() {
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ A: E.A, B: E.B, hora: $("#hora").value, modo: E.modo, estilo: E.estilo,
      estiloM: E.estiloM, presu: $("#presu").value, horas: $("#horas").value, sabor: E.sabor, verRed: E.verRed }));
  } catch (e) { /* sin almacenamiento: no pasa nada */ }
}
function recuperar() {
  let g = null;
  try { g = JSON.parse(localStorage.getItem(CLAVE) || "null"); } catch (e) { g = null; }
  const h = window.claude && window.claude.hot && window.claude.hot.data;
  if (h && h.A) g = h;
  return g;
}
function presu() {
  const v = +$("#presu").value;
  $("#presu-v").textContent = fDur(v * 60);
  const h = +$("#horas").value;
  $("#horas-v").textContent = h + " h";
}

function eventos() {
  for (const k of ["normal", "troll", "maraton", "records"]) $("#t-" + k).onclick = () => {
    ponerModo(k);
    if (k === "records") pintarRecords(); else if (E.A && E.B) calcular();
  };
  $("#go-normal").onclick = () => calcular();
  $("#go-troll").onclick = () => calcular();
  $("#otra-troll").onclick = () => calcular(true);
  $("#go-maraton").onclick = () => calcular();
  $("#otra-maraton").onclick = () => calcular(true);
  $("#go-lejos").onclick = () => {
    if (!E.A) { aviso("Primero elige un origen."); return; }
    E.lejos = M.masLejos(E.red, E.A, hora0(), 6);
    pintarRecords();
  };
  for (const b of document.querySelectorAll("#estilos button")) b.onclick = () => {
    E.estilo = b.dataset.e; E.evitar.clear();
    for (const x of document.querySelectorAll("#estilos button")) x.setAttribute("aria-pressed", x === b);
    guardar(); calcular();
  };
  for (const b of document.querySelectorAll("#estilos-m button")) b.onclick = () => {
    E.estiloM = b.dataset.e; E.evitar.clear();
    for (const x of document.querySelectorAll("#estilos-m button")) x.setAttribute("aria-pressed", x === b);
    guardar();
  };
  $("#presu").oninput = presu;
  $("#presu").onchange = () => { E.evitar.clear(); guardar(); calcular(); };
  $("#horas").oninput = presu;
  $("#horas").onchange = guardar;
  $("#hora").onchange = () => { guardar(); if (E.modo !== "records") calcular(); };
  $("#swap").onclick = () => {
    [E.A, E.B] = [E.B, E.A];
    $("#q-a").value = E.A ? E.A.nom : ""; $("#q-b").value = E.B ? E.B.nom : "";
    E.evitar.clear(); guardar(); dibujar(); calcular();
  };
  for (const id of ["#q-a", "#q-b"]) {
    const c = $(id);
    c.oninput = () => mostrarSug(c);
    c.onfocus = () => { c.select(); };
    c.onkeydown = ev => {
      const ul = $("#sug");
      if (ul.hidden) return;
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        sugI = Math.max(0, Math.min(sugs.length - 1, sugI + (ev.key === "ArrowDown" ? 1 : -1)));
        ul.querySelectorAll("li").forEach((li, i) => li.classList.toggle("act", i === sugI));
      } else if (ev.key === "Enter") { ev.preventDefault(); elegirSug(sugI < 0 ? 0 : sugI); }
      else if (ev.key === "Escape") ul.hidden = true;
    };
    c.onblur = () => setTimeout(() => { $("#sug").hidden = true; }, 180);
  }
  $("#sug").onmousedown = ev => {
    const li = ev.target.closest("li[data-i]");
    if (li) { ev.preventDefault(); elegirSug(+li.dataset.i); }
  };
  $("#res").onclick = ev => {
    const op = ev.target.closest(".opcion");
    if (op) { pararViaje(); E.sel = +op.dataset.i; E.sol = E.ops[E.sel]; pintarOpciones(); dibujar(); nuevoViaje(); centrar(); trazar(E.sol); return; }
    const rec = ev.target.closest(".rec");
    if (rec) abrirRecord(rec.dataset.g, +rec.dataset.i);
  };
  $("#res").onkeydown = ev => { if (ev.key === "Enter" && ev.target.matches(".opcion,.rec")) ev.target.click(); };
  $("#ctx-a").onclick = () => { E.A = puntoCtx; $("#q-a").value = puntoCtx.nom; $("#ctx").hidden = true; E.evitar.clear(); guardar(); dibujar(); if (E.B) calcular(); };
  $("#ctx-b").onclick = () => { E.B = puntoCtx; $("#q-b").value = puntoCtx.nom; $("#ctx").hidden = true; E.evitar.clear(); guardar(); dibujar(); if (E.A) calcular(); };
  $("#b-min").onclick = () => { $("#panel").classList.toggle("min"); };
  $("#b-max").onclick = centrar;
  $("#b-x").onclick = () => { pararViaje(); E.sol = null; E.ops = []; $("#res").innerHTML = ""; dibujar(); nuevoViaje(); };
  $("#pl-btn").onclick = () => (E.viaje && E.viaje.corre ? pausar() : reproducir());
  $("#pl-vel").onclick = () => {
    const v = E.viaje; if (!v) return;
    v.vel = VELS[(VELS.indexOf(v.vel) + 1) % VELS.length];
    $("#pl-vel").textContent = "×" + v.vel;
  };
  $("#pl-seguir").onclick = () => {
    const v = E.viaje; if (!v) return;
    v.seguir = !v.seguir;
    $("#pl-seguir").setAttribute("aria-pressed", v.seguir);
    if (v.seguir && v.pos && E.map) E.map.easeTo({ center: v.pos, duration: 500 });
  };
  $("#pl-rango").oninput = () => {
    const v = E.viaje; if (!v) return;
    moverA(v.sol.t0 + (+$("#pl-rango").value / 1000) * (v.sol.t1 - v.sol.t0), true);
  };
  document.addEventListener("keydown", ev => {
    if (ev.key !== " " || !E.viaje || $("#play").hidden) return;
    if (ev.target.closest("input[type=text],input:not([type]),input[type=time],textarea,select")) return;
    if (ev.target.closest("button") && ev.target.id !== "pl-btn") return;
    ev.preventDefault();
    if (E.viaje.corre) pausar(); else reproducir();
  });
  $("#tk-gps").onclick = alternarGps;
  $("#tk-dia").onclick = () => cambiarSabor("dia");
  $("#tk-noche").onclick = () => cambiarSabor("noche");
  $("#tk-centrar").onclick = centrar;
  $("#tk-red").onclick = () => {
    E.verRed = !E.verRed;
    $("#tk-red").setAttribute("aria-pressed", E.verRed);
    if (E.map) for (const l of ["red-metro", "red-est", "red-est-n"]) if (E.map.getLayer(l)) E.map.setLayoutProperty(l, "visibility", E.verRed ? "visible" : "none");
    guardar();
  };
  $("#orbe").onclick = ev => { ev.stopPropagation(); $("#inicio").hidden = !$("#inicio").hidden; };
  document.addEventListener("click", ev => {
    if (!ev.target.closest("#inicio") && !ev.target.closest("#orbe")) $("#inicio").hidden = true;
    if (!ev.target.closest("#ctx") && !ev.target.closest("#mapa")) $("#ctx").hidden = true;
  });
}

/* ---------------- recorrido animado (play) ----------------
   El viaje se arma en segmentos: caminar (por la calle real), esperar en el paradero y
   viajar paradero a paradero con los tiempos del GTFS escalados a la duración del tramo. */
const VELS = [10, 30, 60, 120, 300, 600, 1200];
const KX = M.KX, KY = M.KY;

function armarViaje(sol) {
  const red = E.red, segs = [];
  sol.tramos.forEach((t, k) => {
    if (t.tipo === "pie") {
      segs.push(tramoMovil(k, t, t.t0, t.t1, trazoPie(t), null));
    } else if (t.tipo === "espera") {
      segs.push({ k, t, t0: t.t0, t1: t.t1, fijo: [t.en.lon, t.en.lat], espera: true });
    } else if (t.partes) {
      if (t.tSub > t.t0 + 1) segs.push({ k, t, t0: t.t0, t1: t.tSub, fijo: [t.desde.lon, t.desde.lat], espera: true });
      const g = [], marcas = [];
      let horario = 0;
      for (const q of t.partes) {
        const p = red.pat[q.pat], geo = red.geo(p);
        const base = g.length ? g.length - 1 : 0, ini = p.i[q.i];
        const trozo = geo.slice(ini, p.i[q.j] + 1);
        if (g.length) trozo.shift();
        for (const c of trozo) g.push(c);
        for (let x = q.i; x <= q.j; x++) {
          if (x === q.i && marcas.length) continue;
          marcas.push({ gi: base + (p.i[x] - ini), h: horario + (p.t[x] - p.t[q.i]), s: p.p[x] });
        }
        horario += p.t[q.j] - p.t[q.i];
      }
      const dur = t.t1 - t.tSub;
      for (const mk of marcas) mk.tm = t.tSub + (horario > 0 ? mk.h / horario : 0) * dur;
      segs.push(tramoMovil(k, t, t.tSub, t.t1, g.length > 1 ? g : [[t.desde.lon, t.desde.lat], [t.hasta.lon, t.hasta.lat]], marcas));
    }
  });
  return segs;
}

function tramoMovil(k, t, t0, t1, g, marcas) {
  const cum = [0];
  for (let i = 1; i < g.length; i++) cum.push(cum[i - 1] + Math.hypot((g[i][0] - g[i - 1][0]) * KX, (g[i][1] - g[i - 1][1]) * KY));
  const L = cum[cum.length - 1];
  const kf = marcas && marcas.length > 1
    ? marcas.map(mk => ({ d: cum[Math.min(mk.gi, cum.length - 1)], tm: mk.tm, s: mk.s }))
    : [{ d: 0, tm: t0 }, { d: L, tm: t1 }];
  return { k, t, t0, t1, g, cum, kf };
}

function posicion(sg, tm) {
  if (sg.fijo) return sg.fijo;
  const kf = sg.kf;
  let i = 0;
  while (i < kf.length - 2 && kf[i + 1].tm <= tm) i++;
  const a = kf[i], b = kf[i + 1];
  const f = b.tm > a.tm ? Math.min(1, Math.max(0, (tm - a.tm) / (b.tm - a.tm))) : 1;
  const d = a.d + (b.d - a.d) * f, cum = sg.cum, g = sg.g;
  let lo = 0, hi = cum.length - 1;
  while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid; }
  const L = cum[hi] - cum[lo], u = L > 0 ? (d - cum[lo]) / L : 0;
  return [g[lo][0] + (g[hi][0] - g[lo][0]) * u, g[lo][1] + (g[hi][1] - g[lo][1]) * u];
}

function nuevoViaje() {
  pararViaje();
  const sol = E.sol;
  if (!sol || !sol.tramos.length) { E.viaje = null; $("#play").hidden = true; return; }
  const dur = sol.t1 - sol.t0;
  const vel = VELS.find(v => v >= dur / 60) || VELS[VELS.length - 1];
  E.viaje = { sol, segs: armarViaje(sol), t: sol.t0, corre: false, vel, seguir: true, k: -1, mk: null, pos: null };
  $("#pl-vel").textContent = "×" + vel;
  $("#pl-seguir").setAttribute("aria-pressed", true);
  $("#play").hidden = false;
  pintarBoton();
  $("#pl-rango").value = 0;
  $("#pl-txt").textContent = "Dale play para ver el viaje";
  $("#pl-ico").innerHTML = "";
  $("#pl-hora").textContent = fHora(sol.t0);
}

function pintarBoton() {
  const corre = E.viaje && E.viaje.corre;
  $("#pl-btn").innerHTML = `<svg><use href="#${corre ? "i-pausa" : "i-play"}"/></svg>`;
  $("#pl-btn").setAttribute("aria-label", corre ? "Pausar el viaje" : "Reproducir el viaje");
}

function reproducir() {
  const v = E.viaje;
  if (!v) return;
  if (v.t >= v.sol.t1 - 1) v.t = v.sol.t0;         // terminó: parte de nuevo
  v.corre = true; v.ultimo = null;
  pintarBoton();
  if (v.seguir && E.map) {
    const p = posicionEn(v.t);
    E.map.easeTo({ center: p, zoom: Math.max(E.map.getZoom(), 14.5), duration: 700 });
    v.esperarCam = performance.now() + 720;
  }
  moverA(v.t);
  v.raf = requestAnimationFrame(cuadro);
}

function pausar() {
  const v = E.viaje;
  if (!v) return;
  v.corre = false;
  cancelAnimationFrame(v.raf);
  pintarBoton();
}

function pararViaje() {
  const v = E.viaje;
  if (!v) return;
  pausar();
  if (v.mk) v.mk.remove();
  v.mk = null;
  resaltar(-1);
  for (const el of document.querySelectorAll(".paso.ahora")) el.classList.remove("ahora");
}

function cuadro(ahora) {
  const v = E.viaje;
  if (!v || !v.corre) return;
  if (v.ultimo != null) v.t = Math.min(v.sol.t1, v.t + (ahora - v.ultimo) / 1000 * v.vel);
  v.ultimo = ahora;
  moverA(v.t);
  if (v.t >= v.sol.t1) { pausar(); $("#pl-txt").textContent = E.B ? "Llegaste. Más o menos." : "Fin del maratón."; return; }
  v.raf = requestAnimationFrame(cuadro);
}

function segEn(tm) {
  const segs = E.viaje.segs;
  for (const sg of segs) if (tm < sg.t1) return sg;
  return segs[segs.length - 1];
}
function posicionEn(tm) { const sg = segEn(tm); return sg ? posicion(sg, Math.max(sg.t0, tm)) : [E.viaje.sol.tramos[0].desde.lon, E.viaje.sol.tramos[0].desde.lat]; }

function moverA(tm, manual) {
  const v = E.viaje;
  if (!v || !v.segs.length) return;
  v.t = tm;
  const sg = segEn(tm), pos = posicion(sg, Math.max(sg.t0, tm));
  v.pos = pos;
  if (E.map) {
    if (!v.mk) {
      const el = document.createElement("div");
      el.className = "mk-viaje";
      v.mk = new maplibregl.Marker({ element: el }).setLngLat(pos).addTo(E.map);
      v.k = -1; v.modo = "";
    }
    v.mk.setLngLat(pos);
    const t = sg.t, modo = sg.espera ? "espera" : t.tipo;
    if (sg.k !== v.k || modo !== v.modo) {
      const el = v.mk.getElement();
      const ic = modo === "pie" ? "i-pie" : modo === "espera" ? "i-reloj" : modo === "metro" ? "i-metro" : modo === "tren" ? "i-tren" : "i-bus";
      const col = modo === "pie" ? "#ffffff" : modo === "espera" ? "#ffd25a" : t.color;
      el.style.setProperty("--c", col);
      el.style.setProperty("--t", modo === "pie" || modo === "espera" ? "#202124" : t.texto);
      el.innerHTML = `<svg><use href="#${ic}"/></svg>`;
      resaltar(sg.k);
      marcarPaso(sg.k);
      v.k = sg.k; v.modo = modo;
    }
    const camLibre = !v.esperarCam || performance.now() > v.esperarCam;
    if (v.seguir && camLibre && (v.corre || manual)) E.map.jumpTo({ center: pos });
  }
  // texto
  const t = sg.t;
  let txt, ico = "";
  if (sg.espera && t.tipo === "espera") { txt = "Esperando en " + t.en.nom + ": no pasan micros a esta hora"; ico = chipHTML(t); }
  else if (sg.espera) { txt = "Esperando " + (t.tipo === "metro" ? "el Metro" : t.tipo === "tren" ? "el tren" : "la " + t.ruta) + " en " + t.desde.nom; ico = chipHTML(t); }
  else if (t.tipo === "pie") { txt = "Caminando hacia " + t.hasta.nom + " (" + fM(t.dist) + ")"; ico = chipHTML(t); }
  else {
    const faltan = sg.kf.filter(x => x.tm > tm + 0.5).length;
    txt = "hacia " + t.hacia + " · " + (faltan <= 1 ? "te bajas en la próxima" : "faltan " + faltan + " paradas");
    ico = chipHTML(t);
  }
  if ($("#pl-txt").textContent !== txt) { $("#pl-txt").textContent = txt; $("#pl-ico").innerHTML = ico; }
  $("#pl-hora").textContent = fHora(tm);
  if (!manual) $("#pl-rango").value = Math.round((tm - v.sol.t0) / Math.max(1, v.sol.t1 - v.sol.t0) * 1000);
}

/* Atenúa el resto de la ruta para que se vea el tramo actual. */
function resaltar(k) {
  const m = E.map;
  if (!m || !m.getLayer("r-lin")) return;
  const op = k < 0 ? 1 : ["case", ["==", ["get", "k"], k], 1, 0.3];
  for (const l of ["r-lin", "r-cas", "r-pie"]) m.setPaintProperty(l, "line-opacity", op);
}

function marcarPaso(k) {
  let primero = null;
  for (const el of document.querySelectorAll("#res .paso")) {
    const si = +el.dataset.k === k;
    el.classList.toggle("ahora", si);
    if (si && !primero) primero = el;
  }
  if (primero && innerWidth > 720) primero.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

/* ---------------- dónde estoy (GPS) ----------------
   Solo aparece si el navegador deja pedir la ubicación (dentro de algunas vistas incrustadas no se puede). */
function gpsPosible() {
  if (!("geolocation" in navigator) || !window.isSecureContext) return false;
  const pol = document.permissionsPolicy || document.featurePolicy;
  if (pol && typeof pol.allowsFeature === "function" && !pol.allowsFeature("geolocation")) return false;
  return true;
}

function alternarGps() {
  if (E.gps) {
    navigator.geolocation.clearWatch(E.gps.id);
    if (E.gps.mk) E.gps.mk.remove();
    E.gps = null;
    $("#tk-gps").setAttribute("aria-pressed", false);
    return;
  }
  E.gps = { id: null, mk: null, pos: null };
  $("#tk-gps").setAttribute("aria-pressed", true);
  aviso("Buscando dónde estás…");
  E.gps.id = navigator.geolocation.watchPosition(p => {
    const g = E.gps;
    if (!g) return;
    const ll = [p.coords.longitude, p.coords.latitude], primera = !g.pos;
    g.pos = { lat: ll[1], lon: ll[0], nom: "Mi ubicación" };
    if (E.map) {
      if (!g.mk) {
        const el = document.createElement("div");
        el.className = "mk-gps"; el.title = "Estás aquí. Toca para salir desde aquí.";
        el.onclick = ev => {
          ev.stopPropagation();
          E.A = Object.assign({}, E.gps.pos); $("#q-a").value = E.A.nom;
          E.evitar.clear(); guardar(); dibujar(); if (E.B) calcular();
        };
        g.mk = new maplibregl.Marker({ element: el }).setLngLat(ll).addTo(E.map);
      }
      g.mk.setLngLat(ll);
      if (primera) { E.map.easeTo({ center: ll, zoom: Math.max(E.map.getZoom(), 15), duration: 800 }); aviso("Te encontré. Toca el punto azul para salir desde ahí."); }
    }
  }, err => {
    aviso(err.code === 1 ? "No diste permiso para ver tu ubicación." : "No pude ver tu ubicación ahora.");
    alternarGps();
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}

function reloj() {
  const d = new Date();
  $("#reloj-h").textContent = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

/* ---------------- arranque ---------------- */
async function arrancar(hot) {
  eventos();
  presu();
  reloj(); setInterval(reloj, 30000);
  const g = hot && hot.A ? hot : recuperar();
  if (g) {
    if (g.hora) $("#hora").value = g.hora;
    if (g.presu) $("#presu").value = g.presu;
    if (g.horas) $("#horas").value = g.horas;
    if (g.estilo && M.ESTILOS[g.estilo]) E.estilo = g.estilo;
    if (g.estiloM) E.estiloM = g.estiloM;
    if (g.sabor === "noche") { E.sabor = "noche"; $("#tk-dia").setAttribute("aria-pressed", false); $("#tk-noche").setAttribute("aria-pressed", true); $("#mapa").classList.add("noche"); }
    if (g.verRed === false) { E.verRed = false; $("#tk-red").setAttribute("aria-pressed", false); }
    for (const x of document.querySelectorAll("#estilos button")) x.setAttribute("aria-pressed", x.dataset.e === E.estilo);
    for (const x of document.querySelectorAll("#estilos-m button")) x.setAttribute("aria-pressed", x.dataset.e === E.estiloM);
    presu();
  }
  const lug = x => ({ lat: x.lat, lon: x.lon, nom: x.nom });
  E.A = g && g.A && g.A.nom ? g.A : lug(LUGARES[0]);
  E.B = g && g.B && g.B.nom ? g.B : lug(LUGARES[1]);
  $("#q-a").value = E.A.nom; $("#q-b").value = E.B.nom;
  ponerModo(g && g.modo ? g.modo : "troll");
  if (window.claude && window.claude.hot && window.claude.hot.snapshot) {
    window.claude.hot.snapshot(() => ({ A: E.A, B: E.B, hora: $("#hora").value, modo: E.modo, estilo: E.estilo, estiloM: E.estiloM,
      presu: $("#presu").value, horas: $("#horas").value, sabor: E.sabor, verRed: E.verRed }));
  }
  try {
    $("#sp-txt").textContent = "Bajando recorridos y el mapa de Santiago…";
    progreso.mapa = [0, TAM.mapa];
    const opcional = (pr) => pr.catch(e => { console.warn(e); return null; });
    const [bRed, bMapa, bExt, bGl, bPies, bCal] = await Promise.all([bajar("data/red.json", "red"), bajarMapa(), bajar("data/extremos.json", "ext"),
      bajar("data/glifos.json", "glifos"), opcional(bajar("data/pies.json", "pies")), opcional(bajar("data/calles/indice.json", "calles"))]);
    E.glifos = JSON.parse(texto(bGl));
    $("#sp-txt").textContent = "Armando la red de micros y calles…";
    await new Promise(r => setTimeout(r, 20));
    E.red = new M.Red(JSON.parse(texto(bRed)), bPies ? JSON.parse(texto(bPies)) : null);
    if (bCal && window.Calles) {
      E.calles = new window.Calles.Calles(JSON.parse(texto(bCal)), async n => {
        const r = await fetch("data/calles/" + n);
        if (!r.ok) throw new Error("No se pudo bajar el bloque de calles " + n);
        return r.json();
      });
      E.red.usarCalles(E.calles);
    }
    if (gpsPosible()) $("#tk-gps").hidden = false;
    E.ext = JSON.parse(texto(bExt));
    $("#fuente-red").textContent = "Recorridos, paraderos y frecuencias: GTFS de la Red Metropolitana de Movilidad (DTPM), versión " + E.red.feed + ", día hábil. Tren Nos incluido.";
    $("#reloj-f").textContent = "GTFS " + E.red.feed.split(".")[0];
    armarIndice();
    E.listo = true;
    try { await asegurarLibs(); montarMapa(bMapa); }
    catch (e) {
      console.error(e);
      $("#mapa").innerHTML = '<p class="vacio" style="padding:80px 24px 0 440px">Este navegador no pudo dibujar el mapa (necesita WebGL). Las rutas igual se calculan en el panel.</p>';
    }
    calcular();
    $("#splash").classList.add("fuera");
  } catch (e) {
    console.error(e);
    $("#sp-txt").textContent = "No se pudo cargar: " + e.message;
    $("#sp-barra").style.background = "linear-gradient(180deg,#f3a0a0,#d33 50%,#b11 51%,#d44)";
  }
}

window.MicroTroll = E;     // para revisar desde la consola (y las pruebas automáticas)
if (window.claude && window.claude.hot && window.claude.hot.ready) window.claude.hot.ready(arrancar);
else arrancar(window.claude && window.claude.hot ? window.claude.hot.data : null);
}
