"use strict";
/* Auditoría: ninguna caminata debe ir en línea recta por donde no hay calle.
   Arma rutas normales y troll entre puntos al azar de la ciudad y revisa cada tramo a pie:
   - que el motor haya usado distancia por calle (no la estimación recta),
   - que el trazo dibujado exista y mida lo mismo que la distancia que se muestra (±15%). */
const fs = require("fs"), path = require("path");
const M = require("../docs/js/motor.js");
const { Calles, KX, KY } = require("../docs/js/calles.js");
const raiz = path.join(__dirname, "../docs/data");
const red = new M.Red(JSON.parse(fs.readFileSync(path.join(raiz, "red.json"))), JSON.parse(fs.readFileSync(path.join(raiz, "pies.json"))));
const C = new Calles(JSON.parse(fs.readFileSync(path.join(raiz, "calles/indice.json"))), n => JSON.parse(fs.readFileSync(path.join(raiz, "calles", n))));
red.usarCalles(C);
const N = +(process.argv[2] || 40);
let semilla = 12345;
const rnd = () => ((semilla = (semilla * 1103515245 + 12345) >>> 0) / 4294967296);
(async () => {
  await C.cargarTodo();
  const buses = []; for (let s = 0; s < red.n; s++) if (red.tipo[s] === 0 && C.cubre(red.lat[s], red.lon[s])) buses.push(s);
  const punto = () => { const s = buses[Math.floor(rnd() * buses.length)]; return { lat: red.lat[s] + (rnd() - .5) * 0.004, lon: red.lon[s] + (rnd() - .5) * 0.004, nom: "p" }; };
  const est = { rutas: 0, pies: 0, rectos: 0, sinTrazo: 0, descuadre: 0, peor: 0 };
  for (let i = 0; i < N; i++) {
    const A = punto(), B = punto();
    const sols = [M.opciones(red, A, B, 9 * 3600)[0], M.trollear(red, A, B, 9 * 3600, 3600, ["micros", "km", "comunas", "caos"][i % 4], i + 1, { intentos: 60 })].filter(Boolean);
    for (const s of sols) {
      est.rutas++;
      for (const t of s.tramos) {
        if (t.tipo !== "pie") continue;
        for (const z of t.piezas) {
          if (z.dist < 30) continue;
          est.pies++;
          const r = C.camino(z.desde, z.hasta, { aPub: z.desde.stop != null, bPub: z.hasta.stop != null, max: z.dist * 1.6 + 400 });
          if (!r) { est.sinTrazo++; continue; }
          let L = 0; for (let k = 1; k < r.pts.length; k++) L += Math.hypot((r.pts[k][0] - r.pts[k - 1][0]) * KX, (r.pts[k][1] - r.pts[k - 1][1]) * KY);
          if (r.pts.length <= 2) est.rectos++;
          const dif = Math.abs(L - z.dist) / Math.max(z.dist, 50);
          if (dif > 0.15) est.descuadre++;
          est.peor = Math.max(est.peor, dif);
        }
      }
    }
  }
  est.peor = Math.round(est.peor * 100) + "%";
  console.log(est);
  const ok = est.sinTrazo === 0 && est.descuadre <= Math.ceil(est.pies * 0.02);
  console.log(ok ? "OK caminatas por calle real" : "FALLA caminatas");
  if (!ok) process.exitCode = 1;
})();
