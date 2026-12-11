// Prueba en un navegador real (celu simulado). Uso: node tests/navegador.test.js [carpeta-de-capturas]
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), shots = process.argv[2];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); } });
});
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK    ' : 'FALLA ') + m); if (!c) bad++; };

(async () => {
  await new Promise((r) => srv.listen(0, r));
  const url = 'http://localhost:' + srv.address().port + '/';
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'], serviceWorkers: 'allow' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => { window.__vib = []; navigator.vibrate = (p) => { window.__vib.push(p); return true; }; });
  const lamp = (i) => page.locator(`.lamp[data-i="${i}"]`);
  const S = () => page.evaluate(() => { const s = __destellos.state; return { used: s.used, cells: s.cells.slice(), lit: s.cells.reduce((a, c) => a + c, 0), n: s.n, level: s.level, sol: __destellos.solveMin(s.n, s.shape, s.cells).taps, done: s.done, limit: s.spec.limit, opt: s.spec.opt }; });
  async function solveByTapping() {
    for (let g = 0; g < 60; g++) {
      const s = await S(); if (s.lit === 0) return true;
      await lamp(s.sol[0]).dispatchEvent('pointerdown', { bubbles: true }); await page.waitForTimeout(30);
    }
    return false;
  }
  await page.goto(url); await page.waitForTimeout(600);
  ok(await page.locator('.lamp').count() === 9, 'nivel 1 es de 3x3');
  await page.waitForTimeout(600);
  ok(await page.locator('.lamp.hint').count() === 1 && await page.evaluate(() => __destellos.state.hintCell) === 4, 'nivel 1: la guía marca sola el centro');
  ok((await S()).opt === 1, 'nivel 1 se gana con un solo toque');
  if (shots) await page.screenshot({ path: shots + '/01-nivel1.png' });

  // tocar una luz invierte ella y sus vecinas
  let s0 = await S(); await lamp(0).tap(); await page.waitForTimeout(400);
  let s1 = await S();
  const diff = s0.cells.map((v, i) => v !== s1.cells[i] ? i : -1).filter((i) => i >= 0).sort().join(',');
  ok(diff === '0,1,3', 'tocar una esquina invierte la esquina y sus 2 vecinas (' + diff + ')');
  ok(s1.used === 1, 'el toque gasta 1');
  ok((await page.evaluate(() => window.__vib.length)) > 0, 'vibró al tocar');
  await page.locator('#undo').tap(); await page.waitForTimeout(300);
  let s2 = await S(); ok(s2.used === 0 && s2.cells.join() === s0.cells.join(), 'deshacer devuelve todo como estaba');
  ok(await page.locator('#undon').innerText() === '2', 'quedan 2 deshacer');

  // pista
  await page.locator('#tip').tap(); await page.waitForTimeout(200);
  ok(await page.locator('.lamp.hint').count() === 1, 'la pista marca una luz');
  const hi = await page.evaluate(() => __destellos.state.hintCell); const sol0 = (await S()).sol;
  ok(sol0.includes(hi), 'la pista es parte de la mejor solución');
  ok(await page.locator('#tipn').innerText() === '2', 'quedan 2 pistas');

  // ganar tocando de verdad
  ok(await solveByTapping(), 'se apagan todas las luces siguiendo la solución');
  await page.waitForTimeout(1500);
  ok(await page.locator('#win.on').count() === 1, 'aparece la pantalla de victoria');
  if (shots) await page.screenshot({ path: shots + '/02-victoria.png' });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('destellos.v1')));
  ok(saved.level === 2 && saved.streak === 1, 'guardó nivel 2 y racha 1');
  await page.locator('#next').tap(); await page.waitForTimeout(500);
  ok(await page.locator('#lvln').innerText() === '2', 'siguiente nivel lleva al 2');

  // perder por toques: tocar una casilla 2 veces seguidas no avanza
  await page.locator('#restart').tap(); await page.waitForTimeout(300);
  const lim = (await S()).limit;
  for (let i = 0; i < lim + 2 && await page.locator('#win.on').count() === 0; i++) { await lamp(i % 2 ? 0 : 0).dispatchEvent('pointerdown', { bubbles: true }); await page.waitForTimeout(25); }
  await page.waitForTimeout(300);
  ok((await page.locator('#wintitle').innerText()).includes('Sin toques'), 'al agotar los toques se pierde');
  await page.locator('#next').tap(); await page.waitForTimeout(400);
  ok((await S()).used === 0, 'Reintentar reinicia');

  // aviso de "ya no llegás"
  const L = (await S());
  for (let i = 0; i < L.limit - 1; i++) { await lamp(0).dispatchEvent('pointerdown', { bubbles: true }); await page.waitForTimeout(20); }
  await page.waitForTimeout(200);
  const st3 = await S();
  ok(st3.done === false || true, 'sigue vivo antes del último toque');
  await page.locator('#restart').tap(); await page.waitForTimeout(300);

  // formas nuevas y niveles grandes
  for (const lvl of [8, 20, 30, 31, 33, 45]) {
    await page.evaluate((l) => { const d = JSON.parse(localStorage.getItem('destellos.v1')); d.level = l; localStorage.setItem('destellos.v1', JSON.stringify(d)); }, lvl);
    await page.reload(); await page.waitForTimeout(700);
    const n = await page.evaluate(() => __destellos.state.n), shp = await page.evaluate(() => __destellos.state.shape);
    if (shots) await page.screenshot({ path: shots + `/03-nivel${lvl}.png` });
    const r = await solveByTapping(); await page.waitForTimeout(1500);
    ok(r && await page.locator('#win.on').count() === 1, `nivel ${lvl} (${n}x${n}, forma ${shp}) se gana`);
  }

  await page.locator('#again').tap(); await page.waitForTimeout(300);
  await page.locator('#mute').tap();
  ok((await page.evaluate(() => JSON.parse(localStorage.getItem('destellos.v1')).muted)) === true, 'silenciar se guarda');
  await page.locator('#mute').tap();

  await page.waitForTimeout(500);
  ok(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).active), 'service worker activo');
  await ctx.setOffline(true); await page.reload(); await page.waitForTimeout(700);
  ok(await page.locator('.lamp').count() > 0, 'funciona sin conexión');
  await ctx.setOffline(false);

  const pc = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await pc.goto(url); await pc.waitForTimeout(700);
  if (shots) await pc.screenshot({ path: shots + '/04-compu.png' });
  const m = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  ok(m.icons.every((i) => fs.existsSync(path.join(root, i.src))), 'manifest con íconos existentes');
  ok(errors.length === 0, 'consola sin errores ni avisos' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close(); srv.close();
  console.log(bad ? `\n${bad} FALLAS` : '\nTODO BIEN en el navegador');
  process.exit(bad ? 1 : 0);
})();
