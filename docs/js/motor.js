"use strict";
/* Motor de rutas de MicroTroll.
   - Red: carga el JSON compacto (patrones = recorrido + sentido + secuencia de paraderos).
   - raptor(): ruta "normal" por rondas (cada ronda = una micro/metro más), modelo por frecuencias
     (espera esperada = intervalo / 2, tiempo de viaje del GTFS ajustado por hora).
   - trollear(): rutas brígidas por búsqueda aleatoria guiada con presupuesto de tiempo.
   Funciona igual en el navegador y en Node (para pruebas y precálculos). */
(function (raiz) {

const INF = 1e15;
const VEL = 1.25;          // m/s caminando
const DESVIO = 1.3;        // sin red de calles: la calle nunca es línea recta
const R_TRANSB = 400;      // m en línea recta para un transbordo (solo si no hay data/pies.json)
const R_ACCESO = 1500;     // m caminando (por calle) al primer paradero / desde el último
const KX = 111320 * Math.cos(-33.45 * Math.PI / 180), KY = 110540;
const BUS = 0;
const MAX_ESPERA = 1200;   // si pasa cada 1 h, igual uno mira la app: espera esperada tope 20 min

function hora(t) { return Math.floor(t / 3600) % 24; }
function caminata(m) { return m / VEL; }        // m = metros caminados de verdad
function recto(d) { return d * DESVIO; }          // estimación cuando no hay calles bajadas

function mulberry(semilla) {
  let a = semilla >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function decodificar(str) {
  const out = [];
  let i = 0, la = 0, lo = 0;
  while (i < str.length) {
    for (let k = 0; k < 2; k++) {
      let r = 0, s = 0, b;
      do { b = str.charCodeAt(i++) - 63; r |= (b & 0x1f) << s; s += 5; } while (b >= 0x20);
      const d = (r & 1) ? ~(r >> 1) : (r >> 1);
      if (k === 0) la += d; else lo += d;
    }
    out.push([lo / 1e5, la / 1e5]);
  }
  return out;
}

class Red {
  /* d: data/red.json · pies: data/pies.json (transbordos por calle real; opcional) */
  constructor(d, pies) {
    this.feed = d.feed; this.dia = d.dia;
    this.comunas = d.comunas; this.rutas = d.rutas;
    const P = d.paraderos, n = P.id.length;
    this.n = n;
    this.id = P.id; this.cod = P.cod; this.nom = P.nom; this.est = P.est;
    this.com = Uint8Array.from(P.com); this.tipo = Uint8Array.from(P.tipo);
    this.lat = new Float64Array(n); this.lon = new Float64Array(n);
    this.x = new Float64Array(n); this.y = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      this.lat[i] = P.lat[i] / 1e5; this.lon[i] = P.lon[i] / 1e5;
      this.x[i] = this.lon[i] * KX; this.y[i] = this.lat[i] * KY;
    }
    this.pat = d.patrones.map((p, k) => ({
      k, r: p.r, h: p.h, x: p.x, d: p.d,
      p: Int32Array.from(p.p), t: Float64Array.from(p.t), m: Float64Array.from(p.m),
      f: Int32Array.from(p.f), v: Float64Array.from(p.v.map(x => x / 100)),
      s: p.s, i: p.i, _geo: null,
    }));
    this.linea = this.id.map(id => { const m = /_(L\d+A?)_/.exec(id); return m ? m[1] : ""; });
    this.calles = null;
    this._eng = new Map(); this._engV = -1;
    this._indices(pies);
  }

  /* Conecta la red peatonal (js/calles.js) para accesos y caminatas por calle real. */
  usarCalles(calles) { this.calles = calles; this._eng = new Map(); this._engV = -1; }

  _indices(pies) {
    const n = this.n;
    // paradero -> (patrón, posición)
    const cnt = new Int32Array(n + 1);
    for (const p of this.pat) for (const s of p.p) cnt[s + 1]++;
    for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
    this.spIni = cnt;
    this.spPat = new Int32Array(cnt[n]); this.spPos = new Int32Array(cnt[n]);
    const pos = cnt.slice();
    for (const p of this.pat) for (let i = 0; i < p.p.length; i++) {
      const s = p.p[i]; this.spPat[pos[s]] = p.k; this.spPos[pos[s]] = i; pos[s]++;
    }
    // grilla espacial de 250 m
    this.grilla = new Map();
    for (let i = 0; i < n; i++) {
      const k = this._celda(this.x[i], this.y[i]);
      if (!this.grilla.has(k)) this.grilla.set(k, []);
      this.grilla.get(k).push(i);
    }
    // transbordos a pie: por calle real (pies.json) o, si no hay, en línea recta x 1,3
    const vec = [], met = [], cini = new Int32Array(n + 1);
    if (pies) {
      let q = 0;
      for (let s = 0; s < n; s++) {
        for (let k = 0; k < pies.c[s]; k++, q++) {
          const s2 = s + pies.s[q], m = pies.m[q];
          vec.push(s2, Math.round(this._costoTransb(s, s2, m))); met.push(m);
        }
        cini[s + 1] = vec.length / 2;
      }
    } else {
      for (let s = 0; s < n; s++) {
        for (const [s2, d] of this.cerca(this.x[s], this.y[s], R_TRANSB)) {
          if (s2 === s) continue;
          vec.push(s2, Math.round(this._costoTransb(s, s2, recto(d)))); met.push(Math.round(recto(d)));
        }
        cini[s + 1] = vec.length / 2;
      }
    }
    this.fIni = cini; this.fDat = Int32Array.from(vec); this.fM = Int32Array.from(met);
    this.porCalle = !!pies;
  }

  /* Metros del transbordo a pie a -> b (o línea recta si no está en la tabla). */
  metrosTransb(a, b) {
    if (a === b) return 0;
    for (let e = this.fIni[a]; e < this.fIni[a + 1]; e++) if (this.fDat[2 * e] === b) return this.fM[e];
    return recto(Math.hypot(this.x[a] - this.x[b], this.y[a] - this.y[b]));
  }

  _celda(x, y) { return Math.floor(x / 250) * 1e6 + Math.floor(y / 250); }

  cerca(x, y, R) {
    const out = [], cx = Math.floor(x / 250), cy = Math.floor(y / 250), c = Math.ceil(R / 250);
    for (let i = cx - c; i <= cx + c; i++) for (let j = cy - c; j <= cy + c; j++) {
      const l = this.grilla.get(i * 1e6 + j);
      if (!l) continue;
      for (const s of l) {
        const d = Math.hypot(this.x[s] - x, this.y[s] - y);
        if (d <= R) out.push([s, d]);
      }
    }
    return out;
  }

  cercaLL(lat, lon, R) { return this.cerca(lon * KX, lat * KY, R); }

  _costoTransb(a, b, m) {
    const ta = this.tipo[a], tb = this.tipo[b];
    let c = caminata(m);
    if (ta !== BUS && tb !== BUS && this.est[a] && this.est[a] === this.est[b]) {
      c = this.linea[a] && this.linea[a] === this.linea[b] ? 90 : 240;   // mismo andén opuesto / otra línea
    } else if (ta !== BUS || tb !== BUS) c += ta !== BUS && tb !== BUS ? 180 : 120; // bajar/subir al andén
    return c;
  }

  // ---- utilidades de patrón ----
  espera(p, t) {
    const h = hora(t), f = p.f[h];
    if (f > 0) return Math.min(f / 2, MAX_ESPERA);
    for (let k = 1; k <= 3; k++) {
      const g = p.f[(h + k) % 24];
      if (g > 0) return (Math.floor(t / 3600) + k) * 3600 - t + Math.min(g / 2, 600);
    }
    return null;
  }
  viaje(p, i, j, tSub) { return (p.t[j] - p.t[i]) * p.v[hora(tSub)]; }
  geo(p) { if (!p._geo) p._geo = decodificar(p.s); return p._geo; }
  tramo(p, i, j) { return this.geo(p).slice(p.i[i], p.i[j] + 1); }
  ruta(p) { return this.rutas[p.r]; }
  modo(p) { return this.rutas[p.r][4]; }
  nombre(s) { return this.nom[s]; }

  /* Paraderos a los que se llega caminando desde (lat, lon): [[paradero, segundos, metros]].
     Con calles bajadas: distancia por calle real. Si no, línea recta x 1,3. */
  accesos(lat, lon, R) {
    R = R || R_ACCESO;
    const C = this.calles, extra = (s) => (this.tipo[s] !== BUS ? 120 : 0);
    if (C && C.cubre(lat, lon) && C.listoCerca(lat, lon, R + 300)) {
      const cand = this.cercaLL(lat, lon, R);
      const objs = cand.map(([s]) => ({ id: s, enganche: this.enganche(s) }));
      const m = C.desde(lat, lon, R, objs.filter(o => o.enganche));
      if (m) {
        const out = [];
        for (let i = 0; i < cand.length; i++) {
          const [s, d] = cand[i];
          let mm = m.get(s);
          if (mm === undefined) { if (objs[i].enganche || recto(d) > R) continue; mm = recto(d); }
          out.push([s, caminata(mm) + extra(s), Math.round(mm)]);
        }
        return out;
      }
    }
    return this.cercaLL(lat, lon, R / DESVIO).map(([s, d]) => [s, caminata(recto(d)) + extra(s), Math.round(recto(d))]);
  }

  /* Enganche del paradero a la calle pública más cercana (caché por versión de calles). */
  enganche(s) {
    const C = this.calles;
    if (!C) return null;
    if (this._engV !== C.version) { this._eng = new Map(); this._engV = C.version; }
    let e = this._eng.get(s);
    if (e === undefined) {
      e = C.cubre(this.lat[s], this.lon[s]) ? C.enganchar(this.lat[s], this.lon[s], { soloPublico: true, R: 150 }) : null;
      this._eng.set(s, e);
    }
    return e;
  }

  /* Metros caminando entre dos puntos (por calle si están bajadas). INF si no se puede dentro de max. */
  aPie(a, b, max) {
    const d = Math.hypot((a.lon - b.lon) * KX, (a.lat - b.lat) * KY);
    const C = this.calles;
    if (C && C.cubre(a.lat, a.lon) && C.cubre(b.lat, b.lon) && C.listoCerca(a.lat, a.lon, 300) && C.listoCerca(b.lat, b.lon, 300)) {
      const r = C.camino(a, b, { max: max || 4000, aPub: a.stop != null, bPub: b.stop != null });
      if (r) return r.m;
      if (C.enganchar(a.lat, a.lon) && C.enganchar(b.lat, b.lon)) return INF;
    }
    return recto(d);
  }
}

/* ---------------- RAPTOR por frecuencias ---------------- */
function raptor(red, origen, t0, opt) {
  opt = opt || {};
  const n = red.n, K = opt.rondas || 6, prohib = opt.prohibidas || null;
  const acc = origen.stop != null ? vecinos(red, origen.stop) : red.accesos(origen.lat, origen.lon, opt.rAcceso);
  const egr = opt.destino ? (opt.destino.stop != null ? [[opt.destino.stop, 0, 0]] : red.accesos(opt.destino.lat, opt.destino.lon, opt.rAcceso)) : null;
  const mejor = new Float64Array(n).fill(INF);
  const R = [];
  const r0 = ronda(n);
  let marc = [];
  for (const [s, c] of acc) if (t0 + c < r0.any[s]) { r0.any[s] = t0 + c; r0.tipo[s] = 3; mejor[s] = t0 + c; marc.push(s); }
  R.push(r0);
  let cota = INF;
  const dest = [];
  const evalDest = (k) => {
    if (!egr) return;
    let b = null;
    for (const [s, c] of egr) {
      const t = R[k].any[s] + c;
      if (t < (b ? b.t : INF)) b = { t, s, k };
    }
    dest[k] = b;
    if (b && b.t < cota) cota = b.t;
  };
  evalDest(0);
  if (opt.destino && origen.lat != null && opt.destino.lat != null) {
    const d = Math.hypot((origen.lon - opt.destino.lon) * KX, (origen.lat - opt.destino.lat) * KY);
    if (d < 3200) {
      const m = red.aPie(origen, opt.destino, 4200);
      if (m < INF) { dest.pie = { t: t0 + caminata(m), d: m }; if (m < 3300) cota = Math.min(cota, dest.pie.t); }
    }
  }
  for (let k = 1; k <= K && marc.length; k++) {
    const prev = R[k - 1], cur = ronda(n);
    const Q = new Map();
    for (const s of marc) for (let e = red.spIni[s]; e < red.spIni[s + 1]; e++) {
      const p = red.spPat[e], i = red.spPos[e];
      const q = Q.get(p);
      if (q === undefined || i < q) Q.set(p, i);
    }
    const nuevos = [];
    for (const [pk, i0] of Q) {
      const p = red.pat[pk];
      if (prohib && prohib.has(p.r)) continue;
      const L = p.p.length;
      let b = -1, tb = 0, fac = 1;
      for (let i = i0; i < L; i++) {
        const s = p.p[i];
        let cont = INF;
        if (b >= 0) {
          cont = tb + (p.t[i] - p.t[b]) * fac;
          if (cont < cur.any[s] && cont < mejor[s] && cont < cota) {
            cur.any[s] = cur.ride[s] = cont; cur.tipo[s] = 1;
            cur.pat[s] = pk; cur.sub[s] = b; cur.baj[s] = i; mejor[s] = cont;
            nuevos.push(s);
          }
        }
        const tp = prev.any[s];
        if (tp < INF && i < L - 1 && !(prev.tipo[s] === 1 && red.pat[prev.pat[s]].r === p.r)) {
          const w = red.espera(p, tp);
          if (w !== null && tp + w < cont) { b = i; tb = tp + w; fac = p.v[hora(tb)]; }
        }
      }
    }
    const marcSet = new Set(nuevos);
    for (const s of nuevos) {
      const base = cur.ride[s];
      for (let e = red.fIni[s]; e < red.fIni[s + 1]; e++) {
        const s2 = red.fDat[2 * e], t = base + red.fDat[2 * e + 1];
        if (t < cur.any[s2] && t < mejor[s2] && t < cota) {
          cur.any[s2] = t; cur.tipo[s2] = 2; cur.de[s2] = s; mejor[s2] = t; marcSet.add(s2);
        }
      }
    }
    R.push(cur);
    marc = [...marcSet];
    evalDest(k);
  }
  return { R, dest, t0, origen, destino: opt.destino || null, egr, mejor, acc };
}

function ronda(n) {
  return {
    any: new Float64Array(n).fill(INF), ride: new Float64Array(n).fill(INF),
    tipo: new Uint8Array(n), pat: new Int32Array(n), sub: new Int32Array(n),
    baj: new Int32Array(n), de: new Int32Array(n),
  };
}

/* Reconstruye la lista de tramos para llegar al paradero s en la ronda k. */
function reconstruir(red, res, k, s, final) {
  const tramos = [];
  const R = res.R;
  while (k > 0) {
    const r = R[k];
    if (r.tipo[s] === 2) {
      const de = r.de[s];
      tramos.unshift(pie(red, { stop: de }, { stop: s }, r.ride[de], r.any[s] - r.ride[de], red.metrosTransb(de, s)));
      s = de;
    }
    const p = red.pat[r.pat[s]], b = r.sub[s], a = r.baj[s];
    const sb = p.p[b];
    const tLlega = R[k - 1].any[sb];
    tramos.unshift(viajeTramo(red, p, b, a, tLlega));
    s = sb; k--;
  }
  const o = res.origen;
  if (o.stop == null) {
    const a = res.acc.find(x => x[0] === s);
    tramos.unshift(pie(red, { lat: o.lat, lon: o.lon, nom: o.nom }, { stop: s }, res.t0, R[0].any[s] - res.t0, a ? a[2] : undefined));
  } else if (s !== o.stop) {
    tramos.unshift(pie(red, { stop: o.stop }, { stop: s }, res.t0, R[0].any[s] - res.t0, red.metrosTransb(o.stop, s)));
  }
  if (final) tramos.push(final);
  return arreglar(tramos);
}

/* Tramo a pie. metros: distancia caminada real (si se sabe); si no, línea recta x 1,3.
   piezas: cada caminata original (al juntar caminatas seguidas se dibuja cada una por su calle). */
function pie(red, a, b, t, dur, metros) {
  const A = punto(red, a), B = punto(red, b);
  const m = metros != null ? metros : recto(Math.hypot((A.lon - B.lon) * KX, (A.lat - B.lat) * KY));
  return { tipo: "pie", desde: A, hasta: B, t0: t, t1: t + dur, dur, dist: m, piezas: [{ desde: A, hasta: B, dist: m }] };
}

function punto(red, x) {
  if (x.stop != null) return { stop: x.stop, lat: red.lat[x.stop], lon: red.lon[x.stop], nom: red.nom[x.stop] };
  return { lat: x.lat, lon: x.lon, nom: x.nom || "" };
}

function viajeTramo(red, p, i, j, tLlega) {
  const w = red.espera(p, tLlega) || 0;
  const tSub = tLlega + w, dur = red.viaje(p, i, j, tSub);
  const ru = red.ruta(p);
  return {
    tipo: ["bus", "metro", "tren"][ru[4]], pat: p.k, i, j,
    ruta: ru[0], color: "#" + ru[2], texto: "#" + ru[3], hacia: p.h, expreso: p.x,
    desde: punto(red, { stop: p.p[i] }), hasta: punto(red, { stop: p.p[j] }),
    t0: tLlega, espera: w, tSub, t1: tSub + dur, dur, paradas: j - i,
    dist: p.m[j] - p.m[i], intervalo: p.f[hora(tSub)], partes: [{ pat: p.k, i, j }],
  };
}

/* Junta caminatas seguidas y quita caminatas de 0 m. */
function arreglar(tr) {
  let out = [];
  for (const t of tr) {
    const u = out[out.length - 1];
    if (t.tipo === "pie" && u && u.tipo === "pie") {
      u.hasta = t.hasta; u.t1 = t.t1; u.dur = u.t1 - u.t0; u.dist += t.dist; u.piezas = u.piezas.concat(t.piezas);
    } else out.push(t);
  }
  out = out.filter(t => !(t.tipo === "pie" && t.dist < 5 && t.dur < 30));
  // misma micro seguida (variante o mismo paradero): es un solo viaje
  const fin = [];
  for (let k = 0; k < out.length; k++) {
    const t = out[k], u = fin[fin.length - 1];
    const v = u && u.tipo === "pie" && u.dist < 40 ? fin[fin.length - 2] : u;
    if (t.ruta && v && v.ruta === t.ruta && v.tipo === t.tipo) {
      if (v !== u) fin.pop();
      v.hasta = t.hasta; v.t1 = t.t1; v.dur = v.t1 - v.tSub; v.paradas += t.paradas;
      v.dist += t.dist; v.partes = v.partes.concat(t.partes);
      continue;
    }
    fin.push(t);
  }
  return fin;
}

/* Opciones tipo Google: una por cantidad de vehículos (si mejora), ordenadas por costo. */
function opciones(red, origen, destino, t0, opt) {
  const res = raptor(red, origen, t0, Object.assign({ destino }, opt));
  const out = [];
  let mejorT = INF;
  for (let k = 1; k < res.dest.length; k++) {
    const d = res.dest[k];
    if (!d || d.t >= mejorT - 60) continue;
    mejorT = d.t;
    const c = res.egr.find(e => e[0] === d.s);
    const fin = pie(red, { stop: d.s }, destino, res.R[k].any[d.s], c[1], c[2]);
    out.push(resumen(red, reconstruir(red, res, k, d.s, fin), t0));
  }
  if (res.dest.pie && res.dest.pie.d < 4000) {
    out.push(resumen(red, [pie(red, origen, destino, t0, res.dest.pie.t - t0, res.dest.pie.d)], t0));
  }
  out.sort((a, b) => a.costo - b.costo);
  return out;
}

/* Estadísticas de un itinerario. */
function resumen(red, tramos, t0) {
  const veh = tramos.filter(t => t.tipo !== "pie" && t.tipo !== "espera");
  const comunas = new Set();
  let km = 0, kmPie = 0, espera = 0;
  for (const t of tramos) {
    if (t.tipo === "pie") kmPie += t.dist / 1000;
    if (t.tipo === "espera") espera += t.dur;
    if (t.partes) {
      for (const q of t.partes) {
        const p = red.pat[q.pat];
        for (let x = q.i; x <= q.j; x++) comunas.add(red.com[p.p[x]]);
      }
      km += t.dist / 1000; espera += t.espera;
    }
  }
  const t1 = tramos.length ? tramos[tramos.length - 1].t1 : t0;
  const lineas = new Set(veh.filter(t => t.tipo !== "bus").map(t => t.ruta));
  return {
    tramos, t0, t1, dur: t1 - t0, veh: veh.length, micros: veh.filter(t => t.tipo === "bus").length,
    lineas: [...lineas], comunas: [...comunas].map(c => red.comunas[c]), km, kmPie, espera,
    pasajes: pasajes(tramos), costo: (t1 - t0) + Math.max(0, veh.length - 1) * 300 + kmPie * 120,
  };
}

/* Pasajes con tarifa integrada: hasta 3 etapas (2 transbordos) en 120 min,
   sin repetir servicio; los metros seguidos sin salir del andén son una etapa. */
function pasajes(tramos) {
  let n = 0, ini = -INF, etapas = 0, usados = new Set(), previo = null;
  for (const t of tramos) {
    if (t.tipo === "pie" || t.tipo === "espera") { if (t.tipo === "pie" && t.dist > 5) previo = null; continue; }
    const sigueMetro = previo && previo.tipo === "metro" && t.tipo === "metro";
    if (sigueMetro) { previo = t; continue; }
    const clave = t.tipo === "bus" ? t.ruta : t.tipo;
    if (n === 0 || t.tSub - ini > 7200 || etapas >= 3 || usados.has(clave)) {
      n++; ini = t.tSub; etapas = 0; usados = new Set();
    }
    etapas++; usados.add(clave); previo = t;
  }
  return n;
}

/* Tiempo mínimo desde cada paradero hasta el destino (Dijkstra inverso sin límite de micros). */
function tiempoHacia(red, destino, t) {
  const n = red.n, D = new Float64Array(n).fill(INF);
  const heap = new Heap();
  for (const [s, c] of red.accesos(destino.lat, destino.lon)) if (c < D[s]) { D[s] = c; heap.push(c, s); }
  const h = hora(t), listo = new Uint8Array(n);
  // vecinos a pie en reversa (la grilla es simétrica salvo costos de andén: suficiente para heurística)
  while (heap.n) {
    const [d, j] = heap.pop();
    if (listo[j]) continue;
    listo[j] = 1;
    for (let e = red.fIni[j]; e < red.fIni[j + 1]; e++) {
      const s2 = red.fDat[2 * e], c = d + red.fDat[2 * e + 1];
      if (c < D[s2]) { D[s2] = c; heap.push(c, s2); }
    }
    for (let e = red.spIni[j]; e < red.spIni[j + 1]; e++) {
      const p = red.pat[red.spPat[e]], ij = red.spPos[e];
      const f = p.f[h];
      if (!f) continue;
      const w = Math.min(f / 2, MAX_ESPERA), fac = p.v[h];
      for (let i = ij - 1; i >= 0; i--) {
        const s = p.p[i], c = d + w + (p.t[ij] - p.t[i]) * fac;
        if (c < D[s]) { D[s] = c; heap.push(c, s); }
      }
    }
  }
  return D;
}

class Heap {
  constructor() { this.k = []; this.v = []; this.n = 0; }
  push(k, v) {
    let i = this.n++; this.k[i] = k; this.v[i] = v;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.k[p] <= this.k[i]) break;
      [this.k[p], this.k[i]] = [this.k[i], this.k[p]]; [this.v[p], this.v[i]] = [this.v[i], this.v[p]]; i = p;
    }
  }
  pop() {
    const r = [this.k[0], this.v[0]];
    this.n--;
    if (this.n > 0) {
      this.k[0] = this.k[this.n]; this.v[0] = this.v[this.n];
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, d = l + 1;
        let m = i;
        if (l < this.n && this.k[l] < this.k[m]) m = l;
        if (d < this.n && this.k[d] < this.k[m]) m = d;
        if (m === i) break;
        [this.k[m], this.k[i]] = [this.k[i], this.k[m]]; [this.v[m], this.v[i]] = [this.v[i], this.v[m]]; i = m;
      }
    }
    return r;
  }
}

/* ---------------- Rutas brígidas ----------------
   estilo: "micros" (máximo de micros), "km" (vuelta más larga), "comunas" (tour), "caos" (todo junto).
   Respeta el presupuesto T (segundos) y siempre termina en el destino (si hay destino). */
const ESTILOS = {
  micros: { minPar: 2, obj: s => s.veh * 10 + s.comunas.length * 0.2 + s.km * 0.05, sc: (o) => 2.5 - (o.min + o.esp) * 0.15 + o.nuevoModo * 1.0 + o.nuevasCom * 0.1 },
  km: { temp: 2.6, obj: s => s.km + s.veh * 0.5, sc: (o) => o.km * 0.35 + o.lejos * 0.6 + o.nuevoModo * 0.5 },
  comunas: { obj: s => s.comunas.length * 10 + s.km * 0.1 + s.veh, sc: (o) => o.nuevasCom * 1.4 + o.km * 0.06 + o.nuevoModo * 0.4 },
  caos: { obj: s => s.veh * 4 + s.comunas.length * 3 + s.km * 0.4 + s.lineas.length * 3, sc: (o) => o.nuevasCom * 0.7 + o.km * 0.12 + o.nuevoModo * 1.5 + 0.8 - o.min * 0.04 },
};

function rollout(red, A, B, t0, T, E, rnd, D, holgura, accA, comA, opt) {
  let t = t0, cur = -1, legs = [];
  const usadas = new Set(), comunas = new Set([comA]), modos = new Set();
  let km = 0, veh = 0;
  const limite = t0 + T + holgura;
  const minPar = opt.minParadas || E.minPar || 3;
  for (let paso = 0; paso < 140; paso++) {
    const cand = cur < 0 ? accA : vecinos(red, cur);
    const ops = [];
    for (const [s, w, wm] of cand) {
      const tA = t + w;
      for (let e = red.spIni[s]; e < red.spIni[s + 1]; e++) {
        const p = red.pat[red.spPat[e]], idx = red.spPos[e];
        if (usadas.has(p.r)) continue;
        const L = p.p.length;
        if (idx >= L - minPar) continue;
        const es = red.espera(p, tA);
        if (es === null || es > 1800) continue;
        const tD = tA + es, fac = p.v[hora(tD)];
        const modo = red.modo(p);
        const paso2 = L > 60 ? 3 : L > 30 ? 2 : 1;
        let nc = 0;
        const vistas = new Set();
        for (let j = idx + 1; j < L; j++) {
          const sj = p.p[j], cj = red.com[sj];
          if (!comunas.has(cj) && !vistas.has(cj)) { vistas.add(cj); nc++; }
          if (j - idx < minPar || ((j - idx) % paso2 && j !== L - 1)) continue;
          const tB = tD + (p.t[j] - p.t[idx]) * fac;
          if (tB > limite) break;
          const resto = D ? D[sj] * 1.15 + 180 : 0;
          if (!(resto < INF) || tB + resto > limite) continue;
          const dkm = (p.m[j] - p.m[idx]) / 1000;
          const o = {
            s, w, wm, p: p.k, idx, j, tA, tD, tB, km: dkm, min: (tB - tA) / 60,
            esp: (tD - tA) / 60, nuevasCom: nc, nuevoModo: modo !== BUS && !modos.has(p.r) ? 1 : 0,
            lejos: D ? Math.min(1, resto / Math.max(1, (limite - tB))) : dkm / 10,
          };
          o.sc = E.sc(o) - w / 600 + rnd() * 1.1;
          ops.push(o);
        }
      }
    }
    if (!ops.length) {
      if (!D && cur >= 0 && t < t0 + T - 1800) {      // maratón: de noche se espera el nocturno
        legs.push({ espera: true, s: cur, dur: 1800 });
        t += 1800;
        continue;
      }
      break;
    }
    // muestreo por softmax
    let mx = -INF;
    for (const o of ops) if (o.sc > mx) mx = o.sc;
    let sum = 0;
    const temp = E.temp || 1.6;
    for (const o of ops) { o.w8 = Math.exp((o.sc - mx) * temp); sum += o.w8; }
    let u = rnd() * sum, el = ops[ops.length - 1];
    for (const o of ops) { u -= o.w8; if (u <= 0) { el = o; break; } }
    const p = red.pat[el.p];
    legs.push(el);
    usadas.add(p.r);
    if (red.modo(p) !== BUS) modos.add(p.r);
    for (let x = el.idx; x <= el.j; x++) comunas.add(red.com[p.p[x]]);
    km += el.km; veh++;
    t = el.tB; cur = p.p[el.j];
    const resto = D ? D[cur] * 1.15 + 180 : 0;
    if (D && limite - t - resto < 300) break;
    if (!D && t >= t0 + T) break;
  }
  if (!legs.length) return null;
  const est = E.obj({ veh: veh + (B ? 1 : 0), km, comunas: [...comunas], lineas: [...modos] });
  return { legs, t, cur, usadas, est };
}

function vecinos(red, s) {
  const out = [[s, 0, 0]];
  for (let e = red.fIni[s]; e < red.fIni[s + 1]; e++) out.push([red.fDat[2 * e], red.fDat[2 * e + 1], red.fM[e]]);
  return out;
}

/* Convierte el borrador en tramos reales y lo cierra con la mejor ruta al destino. */
function cerrar(red, b, A, B, t0) {
  const tramos = [];
  let t = t0, prev = null;
  for (const l of b.legs) {
    if (l.espera) {
      const u = tramos[tramos.length - 1];
      if (u && u.tipo === "espera") { u.t1 += l.dur; u.dur += l.dur; }
      else tramos.push({ tipo: "espera", en: punto(red, { stop: l.s }), t0: t, t1: t + l.dur, dur: l.dur });
      t += l.dur;
      continue;
    }
    if (prev === null) {
      tramos.push(pie(red, A, { stop: l.s }, t, l.w, l.wm));
    } else if (l.s !== prev) {
      tramos.push(pie(red, { stop: prev }, { stop: l.s }, t, l.w, l.wm));
    }
    const p = red.pat[l.p];
    const v = viajeTramo(red, p, l.idx, l.j, t + l.w);
    tramos.push(v);
    t = v.t1; prev = p.p[l.j];
  }
  if (B) {
    const prohib = new Set(b.usadas);
    let ops = opciones(red, { stop: prev }, B, t, { prohibidas: prohib, rondas: 4 });
    if (!ops.length) ops = opciones(red, { stop: prev }, B, t, { rondas: 4 });
    if (!ops.length) return null;
    const fin = ops.reduce((a, c) => (c.t1 < a.t1 ? c : a));
    for (const x of fin.tramos) tramos.push(x);
  }
  return tramos;
}

/* Rutas brígidas: muchos intentos al azar guiados, se cierran los 6 mejores con ruta real. */
function trollCompleto(red, A, B, t0, T, estilo, semilla, opt) {
  const E = ESTILOS[estilo] || ESTILOS.caos;
  const rnd = mulberry(semilla || 1);
  const N = (opt && opt.intentos) || 160;
  const D = B ? tiempoHacia(red, B, t0 + T / 2) : null;
  const holgura = Math.min(600, T * 0.08);
  const accA = red.accesos(A.lat, A.lon, 1200);
  if (!accA.length) return null;
  let comA = red.com[accA.reduce((a, c) => (c[2] < a[2] ? c : a))[0]];
  const bs = [];
  for (let it = 0; it < N; it++) {
    const b = rollout(red, A, B, t0, T, E, rnd, D, holgura, accA, comA, opt || {});
    if (b) bs.push(b);
  }
  if (!bs.length) return null;
  bs.sort((a, b) => b.est - a.est);
  const evitar = (opt && opt.evitar) || new Set();
  const sols = [];
  const vistos = new Set();
  for (const b of bs) {
    if (sols.length >= 10) break;
    const firma0 = b.legs.filter(l => !l.espera).map(l => red.pat[l.p].r).join(">");
    if (vistos.has(firma0)) continue;
    vistos.add(firma0);
    const tr = cerrar(red, b, A, B, t0);
    if (!tr) continue;
    const sol = resumen(red, arreglar(tr), t0);
    sol.firma = sol.tramos.filter(x => x.ruta).map(x => x.ruta).join(">");
    if (evitar.has(sol.firma)) continue;
    const exceso = Math.max(0, sol.dur - T - holgura);
    sol.puntaje = E.obj(sol) - (exceso > 0 ? 1000 + exceso / 10 : 0);
    sols.push(sol);
  }
  if (!sols.length) return null;
  sols.sort((a, b) => b.puntaje - a.puntaje);
  // la mejor casi siempre; a veces la segunda o tercera para que "otra ruta" sorprenda
  const top = sols.filter(x => x.puntaje > sols[0].puntaje - 15).slice(0, 3);
  const mejor = top[Math.floor(rnd() * top.length * 0.999)] || sols[0];
  mejor.estilo = estilo; mejor.presupuesto = T;
  return mejor;
}

/* Desde A: el paradero más "lejos" en tiempo con la ruta óptima (realista). */
function masLejos(red, A, t0, cuantos) {
  const res = raptor(red, A, t0, { rondas: 6 });
  const mejor = new Float64Array(red.n).fill(INF), kk = new Int8Array(red.n);
  for (let k = res.R.length - 1; k >= 1; k--) {
    const r = res.R[k];
    for (let s = 0; s < red.n; s++) if (r.any[s] <= mejor[s]) { mejor[s] = r.any[s]; kk[s] = k; }
  }
  const lista = [];
  for (let s = 0; s < red.n; s++) if (mejor[s] < INF && red.tipo[s] === BUS) lista.push(s);
  lista.sort((a, b) => mejor[b] - mejor[a]);
  const out = [], comVistas = new Set();
  for (const s of lista) {
    if (comVistas.has(red.com[s])) continue;
    comVistas.add(red.com[s]);
    out.push(s);
    if (out.length >= (cuantos || 5)) break;
  }
  return out.map(s => ({ s, t: mejor[s] - t0, k: kk[s] }));
}

const Motor = { Red, raptor, opciones, trollear: trollCompleto, masLejos, tiempoHacia, resumen, pasajes, decodificar, hora, ESTILOS, INF, KX, KY, caminata, R_ACCESO };
raiz.Motor = Motor;
if (typeof module !== "undefined") module.exports = Motor;
})(typeof window !== "undefined" ? window : globalThis);
