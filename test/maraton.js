"use strict";
const { chromium } = require("playwright");
/* Maratón de 24 h en el navegador: se calcula, se trazan sus caminatas por calle y el play avanza.
   Uso: node test/maraton.js <puerto> */
const LIB = __dirname + "/../docs/lib/", OUT = __dirname + "/capturas/";
require("fs").mkdirSync(OUT, { recursive: true });
(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 820 } });
  const errs = [];
  page.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 300)); });
  page.on("pageerror", e => errs.push("PAGEERROR " + e.message));
  await page.route(/cdnjs\.cloudflare\.com.*maplibre-gl\.js$/, r => r.fulfill({ path: LIB + "maplibre-gl.js", contentType: "text/javascript" }));
  await page.route(/cdnjs\.cloudflare\.com.*maplibre-gl\.css$/, r => r.fulfill({ path: LIB + "maplibre-gl.css", contentType: "text/css" }));
  await page.route(/unpkg\.com\/pmtiles.*/, r => r.fulfill({ path: LIB + "pmtiles.js", contentType: "text/javascript" }));
  await page.route(/unpkg\.com\/@protomaps.*/, r => r.fulfill({ path: LIB + "basemaps.js", contentType: "text/javascript" }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ body: "", contentType: "text/css" }));
  await page.goto("http://localhost:" + (process.argv[2] || 8742) + "/index.html");
  await page.waitForSelector("#splash.fuera", { timeout: 90000 });
  await page.waitForFunction(() => window.MicroTroll.sol && window.MicroTroll.sol._trazado, null, { timeout: 60000 });
  await page.click("#t-maraton");
  await page.evaluate(() => { const h = document.querySelector("#horas"); h.value = 24; h.dispatchEvent(new Event("input")); });
  const t = Date.now();
  await page.click("#go-maraton");
  await page.waitForFunction(() => window.MicroTroll.modo === "maraton" && window.MicroTroll.sol && window.MicroTroll.sol.tramos.length > 8, null, { timeout: 120000 });
  console.log("maratón calculado en", Date.now() - t, "ms");
  await page.waitForFunction(() => { const s = window.MicroTroll.sol; return s.tramos.filter(x => x.tipo === "pie" && x.dist > 30).every(x => x.trazo); }, null, { timeout: 120000 });
  console.log("caminatas trazadas en", Date.now() - t, "ms");
  const r = await page.evaluate(() => { const E = window.MicroTroll, s = E.sol; return { veh: s.veh, h: (s.dur / 3600).toFixed(1), km: Math.round(s.km), pies: s.tramos.filter(x => x.tipo === "pie").length, bloques: E.calles.hechos.size }; });
  console.log(r);
  await page.click("#pl-btn");
  await page.waitForTimeout(4000);
  console.log(await page.evaluate(() => document.querySelector("#pl-txt").textContent + " · " + document.querySelector("#pl-hora").textContent));
  await page.screenshot({ path: OUT + "ui-6-maraton.png" });
  const bien = errs.length === 0 && r.veh >= 5 && +r.h > 20;
  console.log(bien ? "OK maratón de 24 h" : "FALLA maratón " + errs.join(" | "));
  if (!bien) process.exitCode = 1;
  await browser.close();
})();
