"use strict";
/* Sin internet: todo lo que no sea el servidor local se corta. El mapa tiene que salir igual (lib/). */
const { chromium } = require("playwright");
require("fs").mkdirSync(__dirname + "/capturas", { recursive: true });
(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 760 } });
  const errs = [], cortadas = [];
  page.on("pageerror", e => errs.push("PAGEERROR " + e.message));
  await page.route(u => !/^http:\/\/localhost/.test(u.href), r => { cortadas.push(new URL(r.request().url()).host); r.abort(); });
  await page.goto("http://localhost:" + (process.argv[2] || 8742) + "/index.html");
  await page.waitForSelector("#splash.fuera", { timeout: 90000 });
  await page.waitForFunction(() => window.MicroTroll.sol && window.MicroTroll.sol._trazado, null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => ({ mapa: !!(window.MicroTroll.map && window.MicroTroll.map.loaded()), lib: !!window.maplibregl, sol: window.MicroTroll.sol.veh }));
  console.log("cortadas:", [...new Set(cortadas)].join(", "));
  console.log(r, errs.length ? errs : "sin errores de página");
  await page.screenshot({ path: __dirname + "/capturas/ui-7-offline.png" });
  console.log(r.mapa && r.lib ? "OK funciona sin internet" : "FALLA sin internet");
  if (!(r.mapa && r.lib) || errs.length) process.exitCode = 1;
  await browser.close();
})();
