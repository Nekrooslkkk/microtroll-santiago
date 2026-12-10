"use strict";
/* Prueba de interfaz con Playwright: carga, ruta troll, caminatas por calle, botón play, teléfono.
   Uso: node test/ui.js <puerto>   (con docs/ servido en ese puerto; test/correr.sh lo hace solo).
   Deja capturas en test/capturas/. */
const { chromium } = require("playwright");
const LIB = __dirname + "/../docs/lib/";
const OUT = __dirname + "/capturas/";
const PUERTO = process.argv[2] || "8742";
require("fs").mkdirSync(OUT, { recursive: true });

async function abrir(browser, vista) {
  const page = await browser.newPage(vista);
  const errs = [];
  page.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 300)); });
  page.on("pageerror", e => errs.push("PAGEERROR " + e.message));
  await page.route(/cdnjs\.cloudflare\.com.*maplibre-gl\.js$/, r => r.fulfill({ path: LIB + "maplibre-gl.js", contentType: "text/javascript" }));
  await page.route(/cdnjs\.cloudflare\.com.*maplibre-gl\.css$/, r => r.fulfill({ path: LIB + "maplibre-gl.css", contentType: "text/css" }));
  await page.route(/unpkg\.com\/pmtiles.*/, r => r.fulfill({ path: LIB + "pmtiles.js", contentType: "text/javascript" }));
  await page.route(/unpkg\.com\/@protomaps.*/, r => r.fulfill({ path: LIB + "basemaps.js", contentType: "text/javascript" }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ body: "", contentType: "text/css" }));
  const t = Date.now();
  await page.goto(`http://localhost:${PUERTO}/index.html`);
  await page.waitForSelector("#splash.fuera", { timeout: 90000 });
  await page.waitForFunction(() => window.MicroTroll && window.MicroTroll.sol && window.MicroTroll.sol._trazado, null, { timeout: 60000 });
  await page.waitForTimeout(2500);
  return { page, errs, ms: Date.now() - t };
}

const ok = (c, msg) => { console.log((c ? "OK   " : "FALLA") + " " + msg); if (!c) process.exitCode = 1; };

(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  const { page, errs, ms } = await abrir(browser, { viewport: { width: 1366, height: 820 }, deviceScaleFactor: 1 });
  console.log("cargado en", ms, "ms");
  const info = await page.evaluate(() => {
    const E = window.MicroTroll, s = E.sol;
    const pies = s.tramos.filter(t => t.tipo === "pie");
    return {
      tramos: s.tramos.length, pies: pies.length,
      puntos: pies.map(t => (t.trazo || []).length), metros: pies.map(t => Math.round(t.dist)),
      bloques: E.calles ? E.calles.hechos.size : 0, porCalle: E.red.porCalle,
      play: !document.querySelector("#play").hidden, hora: document.querySelector("#pl-hora").textContent,
    };
  });
  console.log(info);
  ok(info.porCalle, "transbordos por calle real cargados");
  ok(info.bloques > 0, "bloques de calles bajados: " + info.bloques);
  ok(info.puntos.every((n, i) => n > 2 || info.metros[i] < 60), "caminatas siguen la calle (más de 2 puntos)");
  ok(info.play, "barra de recorrido visible");
  await page.screenshot({ path: OUT + "ui-1-ruta.png" });

  // play
  await page.click("#pl-btn");
  await page.waitForTimeout(3500);
  const p1 = await page.evaluate(() => ({ hora: document.querySelector("#pl-hora").textContent, txt: document.querySelector("#pl-txt").textContent,
    mk: !!document.querySelector(".mk-viaje"), ahora: document.querySelectorAll("#res .paso.ahora").length, rango: +document.querySelector("#pl-rango").value }));
  console.log(p1);
  ok(p1.mk && p1.rango > 0, "el marcador avanza");
  ok(p1.ahora > 0, "el paso actual se resalta en la lista");
  await page.screenshot({ path: OUT + "ui-2-play.png" });
  // saltar a la mitad
  await page.evaluate(() => { const r = document.querySelector("#pl-rango"); r.value = 480; r.dispatchEvent(new Event("input")); });
  await page.waitForTimeout(1500);
  const p2 = await page.evaluate(() => ({ hora: document.querySelector("#pl-hora").textContent, txt: document.querySelector("#pl-txt").textContent }));
  console.log(p2);
  await page.screenshot({ path: OUT + "ui-3-mitad.png" });
  await page.click("#pl-btn");          // pausa
  // modo normal
  await page.click("#t-normal");
  await page.waitForFunction(() => window.MicroTroll.sol && window.MicroTroll.sol._trazado && window.MicroTroll.modo === "normal", null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  const n = await page.evaluate(() => window.MicroTroll.ops.map(o => o.tramos.map(t => t.tipo === "pie" ? "pie " + Math.round(t.dist) + "m" : t.ruta).join(" > ") + " | " + Math.round(o.dur / 60) + " min"));
  console.log(n);
  await page.screenshot({ path: OUT + "ui-4-normal.png" });
  ok(errs.length === 0, "sin errores en consola" + (errs.length ? ": " + errs.join(" | ") : ""));

  // teléfono
  const tel = await abrir(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await tel.page.click("#pl-btn");
  await tel.page.waitForTimeout(3000);
  await tel.page.screenshot({ path: OUT + "ui-5-telefono.png" });
  ok(tel.errs.length === 0, "teléfono sin errores" + (tel.errs.length ? ": " + tel.errs.join(" | ") : ""));
  await browser.close();
})();
