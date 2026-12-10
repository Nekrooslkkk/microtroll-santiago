"use strict";
/* Calles: la red peatonal real de Santiago (OpenStreetMap) para caminar solo por donde se puede.
   - Se baja por bloques de ~6 km (data/calles/g_X_Y.json) cuando hace falta.
   - Cada punto se "engancha" a la calle o vereda más cercana.
   - Busca el camino más corto (Dijkstra / A*) sin autopistas ni calles con foot=no.
   - Privados (condominios, recintos): se puede SALIR del tuyo o LLEGAR al de destino,
     pero no cortar camino por uno ajeno. Estados: 0 = privado de salida, 1 = público,
     2 = privado de llegada.
   Funciona igual en el navegador y en Node (precálculo de transbordos y pruebas). */
(function (raiz) {

const KX = 111320 * Math.cos(-33.45 * Math.PI / 180), KY = 110540;
const ESCALERA = 1.5;      // una escalera cansa: cuenta 1,5 veces su largo
const CG = 100;            // grilla espacial de 100 m para enganchar puntos
const INF = Infinity;

function decodificarInt(str, out) {
  let i = 0, la = 0, lo = 0;
  while (i < str.length) {
    for (let k = 0; k < 2; k++) {
      let r = 0, s = 0, b;
      do { b = str.charCodeAt(i++) - 63; r |= (b & 0x1f) << s; s += 5; } while (b >= 0x20);
      const d = (r & 1) ? ~(r >> 1) : (r >> 1);
      if (k === 0) la += d; else lo += d;
    }
    out.push(la, lo);
  }
  return out;
}

class Monticulo {
  constructor() { this.k = []; this.v = []; this.n = 0; }
  push(k, v) {
    let i = this.n++; this.k[i] = k; this.v[i] = v;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.k[p] <= k) break;
      this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p;
    }
    this.k[i] = k; this.v[i] = v;
  }
  pop() {
    const v = this.v[0], k = this.k[0];
    this.n--;
    if (this.n > 0) {
      const kk = this.k[this.n], vv = this.v[this.n];
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= this.n) break;
        const m = l + 1 < this.n && this.k[l + 1] < this.k[l] ? l + 1 : l;
        if (this.k[m] >= kk) break;
        this.k[i] = this.k[m]; this.v[i] = this.v[m]; i = m;
      }
      this.k[i] = kk; this.v[i] = vv;
    }
    this.ultimo = k;
    return v;
  }
}

class Calles {
  /* indice: data/calles/indice.json · cargar(nombre) -> Promise<objeto JSON> */
  constructor(indice, cargar) {
    this.ix = indice; this.cargar = cargar;
    const V = indice.vertices;
    this.V = V;
    this.la = new Int32Array(V); this.lo = new Int32Array(V); this.ok = new Uint8Array(V);
    this.adj = new Array(V);
    this.eu = []; this.ev = []; this.em = []; this.ef = [];
    this.gb = []; this.eb = []; this.eo = []; this.en = [];   // forma: bloque, inicio, largo (enteros 1e5)
    this.grilla = new Map();
    this.hechos = new Set(); this.pend = new Map();
    this.existe = new Set(indice.grupos.map(g => g[0] + "," + g[1]));
    this.D = new Float64Array(3 * V).fill(INF);
    this.PN = new Int32Array(3 * V); this.PE = new Int32Array(3 * V);
    this.tocados = [];
    this.version = 0;            // sube cada vez que llega un bloque (invalida cachés de afuera)
  }

  get aristas() { return this.eu.length; }

  cubre(lat, lon) {
    const b = this.ix.bbox;
    return lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];
  }

  _gruposEn(lat0, lon0, lat1, lon1) {
    const C = this.ix.celda, G = this.ix.grupo, out = [];
    const gx0 = Math.floor(Math.floor(Math.min(lon0, lon1) / C) / G), gx1 = Math.floor(Math.floor(Math.max(lon0, lon1) / C) / G);
    const gy0 = Math.floor(Math.floor(Math.min(lat0, lat1) / C) / G), gy1 = Math.floor(Math.floor(Math.max(lat0, lat1) / C) / G);
    for (let x = gx0; x <= gx1; x++) for (let y = gy0; y <= gy1; y++) {
      const k = x + "," + y;
      if (this.existe.has(k)) out.push(k);
    }
    return out;
  }

  /* ¿Está todo bajado alrededor de este punto? (si no, el motor camina "en línea recta") */
  listoCerca(lat, lon, R) {
    const dla = R / KY, dlo = R / KX;
    return this._gruposEn(lat - dla, lon - dlo, lat + dla, lon + dlo).every(k => this.hechos.has(k));
  }

  asegurar(lat0, lon0, lat1, lon1) {
    return Promise.all(this._gruposEn(lat0, lon0, lat1, lon1).map(k => this._grupo(k)));
  }

  asegurarCerca(lat, lon, R) {
    const dla = R / KY, dlo = R / KX;
    return this.asegurar(lat - dla, lon - dlo, lat + dla, lon + dlo);
  }

  /* Entre dos puntos (para dibujar caminatas y caminar directo). */
  asegurarEntre(a, b, margen) {
    const m = margen || 400, dla = m / KY, dlo = m / KX;
    return this.asegurar(Math.min(a.lat, b.lat) - dla, Math.min(a.lon, b.lon) - dlo,
      Math.max(a.lat, b.lat) + dla, Math.max(a.lon, b.lon) + dlo);
  }

  cargarTodo() { return Promise.all([...this.existe].map(k => this._grupo(k))); }

  _grupo(k) {
    if (this.hechos.has(k)) return Promise.resolve();
    if (this.pend.has(k)) return this.pend.get(k);
    const [gx, gy] = k.split(",");
    const p = Promise.resolve(this.cargar("g_" + gx + "_" + gy + ".json")).then(obj => {
      if (!this.hechos.has(k)) { this._agregar(obj); this.hechos.add(k); this.version++; }
    }).finally(() => this.pend.delete(k));
    this.pend.set(k, p);
    return p;
  }

  _agregar(obj) {
    const tmp = [];
    for (const c of obj.celdas) {             // primero todas las coordenadas (bordes incluidos)
      tmp.length = 0; decodificarInt(c.vc, tmp);
      for (let i = 0, v = c.v0; i < tmp.length; i += 2, v++) { this.la[v] = tmp[i]; this.lo[v] = tmp[i + 1]; this.ok[v] = 1; }
      if (c.xi && c.xi.length) {
        tmp.length = 0; decodificarInt(c.xc, tmp);
        let v = 0;
        for (let i = 0; i < c.xi.length; i++) {
          v += c.xi[i];
          if (!this.ok[v]) { this.la[v] = tmp[2 * i]; this.lo[v] = tmp[2 * i + 1]; this.ok[v] = 2; }
        }
      }
    }
    const buf = [], nuevas = [], b = this.gb.length;
    for (const c of obj.celdas) {
      const gs = c.g ? c.g.split(" ") : [];
      let u = 0;
      for (let i = 0; i < c.u.length; i++) {
        u += c.u[i];
        const v = u + c.w[i], e = this.eu.length, o = buf.length;
        buf.push(this.la[u], this.lo[u]);
        if (gs[i]) decodificarInt(gs[i], buf);
        buf.push(this.la[v], this.lo[v]);
        this.eu.push(u); this.ev.push(v); this.em.push(c.m[i]); this.ef.push(c.f.charCodeAt(i) - 48);
        this.eb.push(b); this.eo.push(o); this.en.push(buf.length - o);
        (this.adj[u] || (this.adj[u] = [])).push(e);
        if (v !== u) (this.adj[v] || (this.adj[v] = [])).push(e);
        nuevas.push(e);
      }
    }
    this.gb.push(Int32Array.from(buf));
    for (const e of nuevas) this._indexar(e, this.forma(e));
  }

  /* Forma de la arista e: [lat0, lon0, lat1, lon1, ...] en enteros 1e5 (de u a v). */
  forma(e) { return this.gb[this.eb[e]].subarray(this.eo[e], this.eo[e] + this.en[e]); }

  _indexar(e, g) {
    const vistos = new Set();
    for (let i = 0; i + 3 < g.length; i += 2) {
      const x0 = g[i + 1] / 1e5 * KX, y0 = g[i] / 1e5 * KY, x1 = g[i + 3] / 1e5 * KX, y1 = g[i + 2] / 1e5 * KY;
      const cx0 = Math.floor(Math.min(x0, x1) / CG), cx1 = Math.floor(Math.max(x0, x1) / CG);
      const cy0 = Math.floor(Math.min(y0, y1) / CG), cy1 = Math.floor(Math.max(y0, y1) / CG);
      for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) {
        const k = cx * 1e6 + cy;
        if (vistos.has(k)) continue;
        vistos.add(k);
        let l = this.grilla.get(k);
        if (!l) this.grilla.set(k, l = []);
        l.push(e);
      }
    }
  }

  costo(e) { return this.em[e] * (this.ef[e] & 2 ? ESCALERA : 1); }
  privada(e) { return (this.ef[e] & 1) === 1; }

  /* Punto -> calle más cercana. {e, la, lo (grados), d (m del punto a la calle), au, av (m por la calle hasta u / v)} */
  enganchar(lat, lon, opt) {
    const soloPub = opt && opt.soloPublico, Rmax = (opt && opt.R) || 300;
    const x = lon * KX, y = lat * KY;
    let mejor = null;
    for (const R of [60, 150, Rmax]) {
      const vistas = new Set();
      const cx0 = Math.floor((x - R) / CG), cx1 = Math.floor((x + R) / CG), cy0 = Math.floor((y - R) / CG), cy1 = Math.floor((y + R) / CG);
      for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) {
        const l = this.grilla.get(cx * 1e6 + cy);
        if (!l) continue;
        for (const e of l) {
          if (vistas.has(e)) continue;
          vistas.add(e);
          if (soloPub && this.privada(e)) continue;
          const r = this._proyectar(e, x, y);
          if (!mejor || r.d < mejor.d) mejor = r;
        }
      }
      if (mejor && mejor.d <= R) break;
    }
    if (!mejor || mejor.d > Rmax) return null;
    return mejor;
  }

  _proyectar(e, x, y) {
    const g = this.forma(e);
    let best = INF, bk = 0, bt = 0, acum = 0, bacum = 0, total = 0, bx = 0, by = 0;
    for (let i = 0; i + 3 < g.length; i += 2) {
      const x0 = g[i + 1] / 1e5 * KX, y0 = g[i] / 1e5 * KY, x1 = g[i + 3] / 1e5 * KX, y1 = g[i + 2] / 1e5 * KY;
      const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy, L = Math.sqrt(L2);
      let t = L2 ? ((x - x0) * dx + (y - y0) * dy) / L2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = x0 + t * dx, py = y0 + t * dy, d = Math.hypot(x - px, y - py);
      if (d < best) { best = d; bk = i >> 1; bt = t; bacum = acum + t * L; bx = px; by = py; }
      acum += L; total += L;
    }
    // las distancias por la calle se escalan al largo real (la forma está simplificada)
    const esc = total > 0 ? this.em[e] / total : 1;
    const au = bacum * esc;
    return { e, k: bk, t: bt, d: best, la: by / KY, lo: bx / KX, au, av: Math.max(0, this.em[e] - au) };
  }

  _reset() {
    const D = this.D;
    for (const n of this.tocados) D[n] = INF;
    this.tocados.length = 0;
  }

  /* Dijkstra (o A* si hay meta) desde un enganche. zonaB: aristas privadas de llegada permitidas. */
  _buscar(A, R, zonaB, meta) {
    this._reset();
    const D = this.D, PN = this.PN, PE = this.PE, H = new Monticulo();
    const fA = this.ef[A.e] & 2 ? ESCALERA : 1;
    const s0 = this.privada(A.e) ? 0 : 1;
    const hx = meta ? meta.lo * KX : 0, hy = meta ? meta.la * KY : 0;
    const h = (v) => meta ? Math.hypot(this.lo[v] / 1e5 * KX - hx, this.la[v] / 1e5 * KY - hy) : 0;
    const sembrar = (v, c) => {
      const n = v * 3 + s0;
      if (c < D[n]) { if (D[n] === INF) this.tocados.push(n); D[n] = c; PN[n] = -1; PE[n] = A.e; H.push(c + h(v), n); }
    };
    sembrar(this.eu[A.e], A.d + A.au * fA);
    sembrar(this.ev[A.e], A.d + A.av * fA);
    let cota = INF;
    while (H.n) {
      const n = H.pop();
      const pr = H.ultimo, c = D[n];
      if (pr > c + h((n / 3) | 0) + 1e-6) continue;      // entrada vieja
      if (pr > R || pr >= cota) break;
      const v = (n / 3) | 0, s = n - v * 3;
      if (meta) {                                           // ¿llegamos a la arista de la meta?
        const e = meta.e;
        if (this.eu[e] === v || this.ev[e] === v) {
          const priv = this.privada(e);
          if (!priv || s === 0 || (zonaB && zonaB.has(e))) {
            const f = this.ef[e] & 2 ? ESCALERA : 1;
            const t = c + (this.eu[e] === v ? meta.au : meta.av) * f + meta.d;
            if (t < cota) { cota = t; this.metaN = n; }
          }
        }
      }
      const L = this.adj[v];
      if (!L) continue;
      for (const e of L) {
        const w = this.eu[e] === v ? this.ev[e] : this.eu[e];
        if (!this.ok[w]) continue;
        const priv = this.privada(e);
        let s2;
        if (!priv) { if (s === 2) continue; s2 = 1; }
        else if (s === 0) s2 = 0;
        else if (zonaB && zonaB.has(e)) s2 = 2;
        else continue;
        const m = w * 3 + s2, c2 = c + this.costo(e);
        if (c2 < D[m] && c2 <= R) {
          if (D[m] === INF) this.tocados.push(m);
          D[m] = c2; PN[m] = n; PE[m] = e; H.push(c2 + h(w), m);
        }
      }
    }
    return cota;
  }

  /* Aristas privadas conectadas a la del destino (el condominio al que llegas). */
  _zona(B) {
    if (!this.privada(B.e)) return null;
    const z = new Set([B.e]), cola = [B.e];
    while (cola.length && z.size < 4000) {
      const e = cola.pop();
      for (const v of [this.eu[e], this.ev[e]]) for (const f of this.adj[v] || []) {
        if (!z.has(f) && this.privada(f)) { z.add(f); cola.push(f); }
      }
    }
    return z;
  }

  _mejorDe(v) {   // menor costo a v en cualquier estado (tras _buscar)
    const D = this.D;
    return Math.min(D[v * 3], D[v * 3 + 1], D[v * 3 + 2]);
  }

  /* Costo caminando desde (lat,lon) a cada objetivo [{id, lat, lon}] (objetivos en calle pública).
     Devuelve Map id -> metros (solo los alcanzables dentro de R). null si el punto no está en la red. */
  desde(lat, lon, R, objetivos, opt) {
    const A = this.enganchar(lat, lon, opt);
    if (!A) return null;
    const res = new Map();
    this._buscar(A, R + 60, null, null);
    for (const o of objetivos) {
      const T = o.enganche !== undefined ? o.enganche : this.enganchar(o.lat, o.lon, { soloPublico: true, R: 150 });
      if (!T) continue;
      const f = this.ef[T.e] & 2 ? ESCALERA : 1;
      let c = Math.min(this._mejorDe(this.eu[T.e]) + T.au * f, this._mejorDe(this.ev[T.e]) + T.av * f) + T.d;
      if (T.e === A.e) c = Math.min(c, Math.abs(T.au - A.au) * f + T.d + A.d);
      if (c <= R) res.set(o.id, c);
    }
    return res;
  }

  /* Camino más corto entre dos puntos: {m (costo en m), pts [[lon,lat]...]} o null. */
  camino(a, b, opt) {
    opt = opt || {};
    const A = this.enganchar(a.lat, a.lon, { soloPublico: !!opt.aPub });
    const B = this.enganchar(b.lat, b.lon, { soloPublico: !!opt.bPub });
    if (!A || !B) return null;
    const zonaB = this._zona(B);
    this.metaN = -1;
    let cota = this._buscar(A, opt.max || 4000, zonaB, B);
    let directo = INF;
    if (A.e === B.e) {
      const f = this.ef[A.e] & 2 ? ESCALERA : 1;
      directo = Math.abs(A.au - B.au) * f + A.d + B.d;
    }
    if (cota === INF && directo === INF) return null;
    if (directo <= cota) {
      return { m: directo, pts: [[a.lon, a.lat], [A.lo, A.la], ...this._subtramo(A.e, A, B), [B.lo, B.la], [b.lon, b.lat]] };
    }
    // reconstruir: meta <- ... <- semilla
    const pts = [[b.lon, b.lat], [B.lo, B.la]];
    const n = this.metaN, v = (n / 3) | 0;
    // de la meta hacia v (al revés)
    const parcialB = this._parcial(B, v);
    for (let i = parcialB.length - 1; i >= 0; i--) pts.push(parcialB[i]);
    let m = n;
    while (this.PN[m] >= 0) {
      const e = this.PE[m], w = (m / 3) | 0;
      const g = this.forma(e), seq = [];
      for (let i = 0; i < g.length; i += 2) seq.push([g[i + 1] / 1e5, g[i] / 1e5]);
      if (this.ev[e] === w && this.eu[e] !== w) seq.reverse();   // la forma va de u a v; queremos de w hacia prev
      for (const p of seq) pts.push(p);
      m = this.PN[m];
    }
    const v0 = (m / 3) | 0;
    const parcialA = this._parcial(A, v0);
    for (const p of parcialA) pts.push(p);
    pts.push([A.lo, A.la], [a.lon, a.lat]);
    pts.reverse();
    return { m: cota, pts: limpiar(pts) };
  }

  /* Puntos de la arista desde el vértice v hasta el enganche S (sin incluir S). */
  _parcial(S, v) {
    const g = this.forma(S.e), out = [];
    if (this.eu[S.e] === v) for (let i = 0; i <= S.k; i++) out.push([g[2 * i + 1] / 1e5, g[2 * i] / 1e5]);
    else for (let i = g.length / 2 - 1; i > S.k; i--) out.push([g[2 * i + 1] / 1e5, g[2 * i] / 1e5]);
    return out;
  }

  _subtramo(e, A, B) {
    const g = this.forma(e), out = [];
    if (A.au <= B.au) for (let i = A.k + 1; i <= B.k; i++) out.push([g[2 * i + 1] / 1e5, g[2 * i] / 1e5]);
    else for (let i = A.k; i > B.k; i--) out.push([g[2 * i + 1] / 1e5, g[2 * i] / 1e5]);
    return out;
  }
}

function limpiar(pts) {
  const out = [];
  for (const p of pts) {
    const u = out[out.length - 1];
    if (!u || Math.abs(u[0] - p[0]) > 1e-7 || Math.abs(u[1] - p[1]) > 1e-7) out.push(p);
  }
  return out;
}

const CallesMod = { Calles, KX, KY, decodificarInt };
raiz.Calles = CallesMod;
if (typeof module !== "undefined") module.exports = CallesMod;
})(typeof window !== "undefined" ? window : globalThis);
