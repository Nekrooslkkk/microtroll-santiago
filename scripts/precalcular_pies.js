"use strict";
/* Transbordos a pie entre paraderos, medidos por la red peatonal real (no en línea recta).
   Uso (desde la raíz): node scripts/precalcular_pies.js docs/data/red.json docs/data/calles docs/data/pies.json
   - Caminata máxima de transbordo: 550 m por calle (antes: 400 m en línea recta).
   - Si cruzar es imposible (autopista sin pasarela, río sin puente, condominio), el par desaparece
     o queda con su distancia real.
   - Paraderos fuera de la red de calles (Rancagua, Buin, etc.): línea recta x 1,3 como antes.
   - Mismo complejo de Metro: siempre conectados (el cambio de andén se cobra aparte en el motor). */
const fs = require("fs"), path = require("path");
const M = require("../docs/js/motor.js");
const { Calles, KX, KY } = require("../docs/js/calles.js");

const [, , fRed, dCalles, fSalida] = process.argv;
const MAX = 550, CAND = 480, RECTO = 400, DESVIO = 1.3;

(async () => {
  const d = JSON.parse(fs.readFileSync(fRed));
  const red = new M.Red(d);
  const ix = JSON.parse(fs.readFileSync(path.join(dCalles, "indice.json")));
  const C = new Calles(ix, n => JSON.parse(fs.readFileSync(path.join(dCalles, n))));
  let t = Date.now();
  await C.cargarTodo();
  console.log("calles cargadas", C.aristas, "aristas en", Date.now() - t, "ms");
  t = Date.now();
  const eng = new Array(red.n);
  let sinRed = 0;
  for (let s = 0; s < red.n; s++) {
    eng[s] = C.cubre(red.lat[s], red.lon[s]) ? C.enganchar(red.lat[s], red.lon[s], { soloPublico: true, R: 150 }) : null;
    if (!eng[s]) sinRed++;
  }
  console.log("paraderos enganchados", red.n - sinRed, "sin red", sinRed, Date.now() - t, "ms");
  const cuenta = [], vec = [], met = [];
  const est = { total: 0, quitados: 0, alargados: 0, recto: 0, estacion: 0 };
  t = Date.now();
  for (let s = 0; s < red.n; s++) {
    const cand = red.cerca(red.x[s], red.y[s], CAND).filter(([s2]) => s2 !== s);
    let n = 0;
    let dist = null;
    if (eng[s]) {
      const objs = cand.filter(([s2]) => eng[s2]).map(([s2]) => ({ id: s2, enganche: eng[s2] }));
      dist = C.desde(red.lat[s], red.lon[s], MAX, objs, { soloPublico: true });
    }
    for (const [s2, dr] of cand) {
      const mismaEst = red.tipo[s] !== 0 && red.tipo[s2] !== 0 && red.est[s] && red.est[s] === red.est[s2];
      let m;
      if (eng[s] && eng[s2]) {
        m = dist && dist.get(s2);
        if (m === undefined) {
          if (mismaEst) { m = dr * DESVIO; est.estacion++; }
          else { if (dr <= RECTO) est.quitados++; continue; }
        } else if (m > dr * 2.2 && dr <= RECTO) est.alargados++;
      } else {
        if (dr > RECTO && !mismaEst) continue;
        m = dr * DESVIO; est.recto++;
      }
      vec.push(s2 - s); met.push(Math.round(m)); n++;
    }
    cuenta.push(n); est.total += n;
  }
  console.log("transbordos", est, Date.now() - t, "ms");
  const out = { nota: "Transbordos a pie por la red peatonal real (OpenStreetMap). c: cuántos por paradero, s: vecino - paradero, m: metros.", c: cuenta, s: vec, m: met };
  const txt = JSON.stringify(out);
  fs.writeFileSync(fSalida, txt);
  console.log("escrito", fSalida, txt.length, "bytes");
})();
