/* Motor: opciones normales, los 4 estilos troll y "lo más lejos" entre Plaza Ñuñoa y el Estadio Nacional. */
const M = require('../docs/js/motor.js');
const d = JSON.parse(require('fs').readFileSync(__dirname + '/../docs/data/red.json', 'utf8'));
let t = Date.now();
const fs = require('fs'), path = require('path');
const pies = JSON.parse(fs.readFileSync(__dirname + '/../docs/data/pies.json', 'utf8'));
const red = new M.Red(d, pies);
console.log('red', Date.now() - t, 'ms', 'transbordos', red.fDat.length / 2);
const { Calles } = require('../docs/js/calles.js');
const dir = path.join(__dirname, '../docs/data/calles');
const C = new Calles(JSON.parse(fs.readFileSync(path.join(dir, 'indice.json'))), n => JSON.parse(fs.readFileSync(path.join(dir, n))));
red.usarCalles(C);
(async () => {
await C.asegurarCerca(-33.45608, -70.59371, 2500); await C.asegurarCerca(-33.46238, -70.60622, 2500);
const A = { lat: -33.45608, lon: -70.59371, nom: 'Plaza Ñuñoa' }, B = { lat: -33.46238, lon: -70.60622, nom: 'Estadio Nacional' };
const hhmm = x => { x = Math.round(x / 60); return String(Math.floor(x / 60) % 24).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
function mostrar(o) {
  console.log(`  ${hhmm(o.t0)}-${hhmm(o.t1)} ${Math.round(o.dur / 60)} min | veh ${o.veh} | km ${o.km.toFixed(1)} | pie ${o.kmPie.toFixed(2)} km | comunas ${o.comunas.length} | pasajes ${o.pasajes}`);
  for (const x of o.tramos) {
    if (x.tipo === 'pie') console.log(`     🚶 ${Math.round(x.dist)} m ${Math.round(x.dur / 60)} min -> ${x.hasta.nom}`);
    else console.log(`     ${x.tipo} ${x.ruta}${x.expreso ? ' expreso ' + x.expreso : ''} hacia ${x.hacia}: ${x.desde.nom} -> ${x.hasta.nom} (${x.paradas} par, espera ${Math.round(x.espera / 60)}, ${Math.round(x.dur / 60)} min, ${(x.dist / 1000).toFixed(1)} km)`);
  }
}
t = Date.now();
const ops = M.opciones(red, A, B, 10 * 3600);
console.log('opciones', Date.now() - t, 'ms');
ops.forEach(mostrar);
let fallas = 0;
const revisar = (c, m) => { console.log((c ? 'OK    ' : 'FALLA ') + m); if (!c) fallas++; };
revisar(red.porCalle, 'transbordos por calle real (pies.json)');
revisar(ops.length >= 1 && ops[0].dur < 45 * 60, 'ruta normal razonable');
revisar(ops.some(o => o.veh === 0 && o.kmPie > 1.5 && o.kmPie < 2.5), 'opción a pie medida por calle (1,5–2,5 km)');
for (const [est, T] of [['micros', 3600], ['km', 3600], ['comunas', 7200], ['caos', 3600]]) {
  t = Date.now();
  const r = M.trollear(red, A, B, 10 * 3600, T, est, 7);
  console.log('TROLL', est, T / 60, 'min ->', Date.now() - t, 'ms');
  if (r) mostrar(r); else console.log('  nada');
  revisar(r && r.dur > T * 0.6 && r.dur < T * 1.35 && r.veh >= 2, 'troll ' + est + ' respeta el presupuesto');
}
t = Date.now();
const lej = M.masLejos(red, A, 10 * 3600, 5);
console.log('mas lejos', Date.now() - t, 'ms', lej.map(x => [red.nom[x.s], red.comunas[red.com[x.s]], Math.round(x.t / 60), x.k]));
if (fallas) process.exitCode = 1;
})();
