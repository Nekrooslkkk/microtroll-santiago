// Busca las rutas REALES más largas de la Red (óptimas, sin trolleo): muestras en grilla de 1,5 km.
// Uso (desde la raíz): node scripts/precalcular_records.js   -> docs/data/extremos.json (usa pies.json)
const M = require('../docs/js/motor.js');
const fs = require('fs');
const d = JSON.parse(fs.readFileSync(__dirname + '/../docs/data/red.json', 'utf8'));
const pies = JSON.parse(fs.readFileSync(__dirname + '/../docs/data/pies.json', 'utf8'));
const red = new M.Red(d, pies);   // transbordos por calle real
const fuera = new Set(['Rancagua', 'Graneros', 'Mostazal', 'Buin', 'Paine', 'Codegua']);
const celdas = new Map();
for (let s = 0; s < red.n; s++) {
  if (red.tipo[s] !== 0) continue;
  if (fuera.has(red.comunas[red.com[s]])) continue;
  const k = Math.floor(red.x[s] / 1500) + ':' + Math.floor(red.y[s] / 1500);
  const np = red.spIni[s + 1] - red.spIni[s];
  const c = celdas.get(k);
  if (!c || np > c[1]) celdas.set(k, [s, np]);
}
const reps = [...celdas.values()].map(c => c[0]);
console.error('celdas', reps.length);
const HORAS = [7 * 3600, 10 * 3600, 18 * 3600];
const mejor = new Map();
let t = Date.now();
for (const T0 of HORAS) for (const o of reps) {
  const res = M.raptor(red, { stop: o }, T0, { rondas: 7 });
  for (const dd of reps) {
    if (dd === o) continue;
    let best = M.INF, kmin = 0;
    const porK = [];
    for (let k = 0; k < res.R.length; k++) {
      const v = Math.min(res.R[k].any[dd], k ? porK[k - 1] : M.INF);
      porK.push(v);
      if (v < M.INF && !kmin) kmin = k;
      if (v < best) best = v;
    }
    if (best >= M.INF) continue;
    let kok = porK.findIndex(v => v <= best + 600);    // como Google: no 3 micros más por ganar 2 minutos
    const key = o * 100000 + dd, dur = porK[kok] - T0;
    const m = mejor.get(key);
    if (!m) mejor.set(key, [o, dd, dur, kok, T0, kmin]);
    else { if (dur < m[2]) { m[2] = dur; m[3] = kok; m[4] = T0; } m[5] = Math.min(m[5], kmin); }
  }
}
const pares = [...mejor.values()];
console.error('raptor', Date.now() - t, 'ms', pares.length, 'pares');
const nom = s => red.nom[s] + ' (' + red.comunas[red.com[s]] + ')';
function elegir(lista, n) {
  const out = [], usados = new Set();
  for (const p of lista) {
    const ca = red.comunas[red.com[p[0]]], cb = red.comunas[red.com[p[1]]];
    const k1 = ca + '|' + cb, k2 = cb + '|' + ca;
    if (usados.has(k1) || usados.has(k2)) continue;
    usados.add(k1);
    out.push(p);
    if (out.length >= n) break;
  }
  return out;
}
const porTiempo = elegir(pares.slice().sort((a, b) => b[2] - a[2]), 12);
const porVeh = elegir(pares.slice().sort((a, b) => b[5] - a[5] || b[2] - a[2]), 12);
const fmt = p => ({ a: red.id[p[0]], b: red.id[p[1]], min: Math.round(p[2] / 60), veh: p[3], vmin: p[5], hora: p[4] / 3600 });
porTiempo.forEach(p => console.error('T', Math.round(p[2] / 60), 'min', p[3], 'veh', nom(p[0]), '->', nom(p[1])));
porVeh.forEach(p => console.error('V', p[5], 'vmin', p[3], 'veh', Math.round(p[2] / 60), 'min', nom(p[0]), '->', nom(p[1])));
const hist = {};
for (const p of pares) hist[p[5]] = (hist[p[5]] || 0) + 1;
console.error('histograma vehículos mínimos', hist);
fs.writeFileSync(__dirname + '/../docs/data/extremos.json', JSON.stringify({
  horas: '07:00, 10:00 y 18:00 (la mejor)', celdas: reps.length, pares: pares.length, hist,
  tiempo: porTiempo.map(fmt), vehiculos: porVeh.map(fmt),
}));
