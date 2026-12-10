"use strict";
/* Red peatonal: carga por bloques, camino Plaza Ñuñoa -> Estadio Nacional, ida = vuelta, cruce del Mapocho por puente. */
const fs = require("fs"), path = require("path");
const { Calles, KX, KY } = require("../docs/js/calles.js");
const dir = path.join(__dirname, "../docs/data/calles");
const ix = JSON.parse(fs.readFileSync(path.join(dir, "indice.json")));
(async () => {
  const c = new Calles(ix, n => JSON.parse(fs.readFileSync(path.join(dir, n))));
  let t = Date.now();
  const A = { lat: -33.45608, lon: -70.59371 }, B = { lat: -33.46238, lon: -70.60622 };
  await c.asegurarEntre(A, B, 800);
  console.log("bloques", c.hechos.size, "aristas", c.aristas, "ms", Date.now() - t);
  t = Date.now();
  const r = c.camino(A, B);
  const recta = Math.hypot((A.lon - B.lon) * KX, (A.lat - B.lat) * KY);
  console.log("camino m", r && Math.round(r.m), "recta", Math.round(recta), "pts", r && r.pts.length, "ms", Date.now() - t);
  let L = 0; for (let i = 1; i < r.pts.length; i++) L += Math.hypot((r.pts[i][0] - r.pts[i-1][0]) * KX, (r.pts[i][1] - r.pts[i-1][1]) * KY);
  console.log("largo dibujado", Math.round(L));
  console.log("enganche A", c.enganchar(A.lat, A.lon), "B", c.enganchar(B.lat, B.lon));
  t = Date.now(); await c.cargarTodo(); console.log("todo", c.hechos.size, c.aristas, Date.now() - t, "ms", Math.round(process.memoryUsage().heapUsed / 1e6), "MB");
  // al revés debe dar lo mismo
  const r2 = c.camino(B, A);
  console.log("ida", Math.round(r.m), "vuelta", Math.round(r2.m));
  // Plaza de Armas -> La Moneda
  const P = { lat: -33.43778, lon: -70.65045 }, Mo = { lat: -33.44286, lon: -70.65413 };
  const r3 = c.camino(P, Mo); console.log("plaza->moneda", Math.round(r3.m), "recta", Math.round(Math.hypot((P.lon - Mo.lon) * KX, (P.lat - Mo.lat) * KY)));
  // cruzar el Mapocho: Bellas Artes -> Patronato (hay puentes)
  t = Date.now();
  const X = { lat: -33.4360, lon: -70.6440 }, Y = { lat: -33.4310, lon: -70.6440 };
  const r4 = c.camino(X, Y); console.log("mapocho", Math.round(r4.m), "ms", Date.now() - t);
  const bien = r && Math.abs(L - r.m) < 5 && Math.round(r.m) === Math.round(r2.m) && r4 && r4.m < 1500;
  console.log(bien ? "OK red peatonal" : "FALLA red peatonal");
  if (!bien) process.exitCode = 1;
})();
