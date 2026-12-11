// Prueba en un navegador real (celu simulado). Uso: node tests/navegador.test.js [carpeta-de-capturas]
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const shots = process.argv[2];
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
  await page.goto(url); await page.waitForTimeout(700);

  ok(await page.locator('.tile').count() === 4, 'nivel 1 muestra 4 fichas');
  if (shots) await page.screenshot({ path: shots + '/01-nivel1.png' });

  // toque bloqueado: busco una ficha bloqueada del nivel 1
  const blocked = await page.evaluate(() => { const s = __flechas.state; const n = s.n; for (const p of s.pieces) { let x = p.x, y = p.y, bl = false; const DX = [0,1,0,-1], DY = [-1,0,1,0]; for (;;) { x += DX[p.d]; y += DY[p.d]; if (x<0||y<0||x>=n||y>=n) break; if (s.occ[y*n+x]) { bl = true; break; } } if (bl) return p.id; } return -1; });
  ok(blocked >= 0, 'el nivel 1 tiene alguna ficha bloqueada para probar');
  const before = await page.evaluate(() => __flechas.state.used);
  await page.locator(`.tile[data-id="${blocked}"]`).tap();
  const st = await page.evaluate(() => ({ used: __flechas.state.used, err: __flechas.state.errors, vib: window.__vib.slice() }));
  ok(st.used === before + 1 && st.err === 1, 'tocar una bloqueada gasta un movimiento (errores=1)');
  ok(st.vib.length > 0, 'vibró al bloquear');

  // resolver un nivel tocando de verdad
  async function solveByTapping() {
    for (let guard = 0; guard < 200; guard++) {
      const id = await page.evaluate(() => { const s = __flechas.state; if (s.remaining === 0) return -2; const n = s.n, DX = [0,1,0,-1], DY = [-1,0,1,0];
        for (const p of s.pieces) { if (p.gone) continue; let x = p.x, y = p.y, bl = false; for (;;) { x += DX[p.d]; y += DY[p.d]; if (x<0||y<0||x>=n||y>=n) break; if (s.occ[y*n+x]) { bl = true; break; } } if (!bl) return p.id; } return -1; });
      if (id < 0) return id;
      await page.locator(`.tile[data-id="${id}"]`).first().dispatchEvent('pointerdown', { bubbles: true });
      await page.waitForTimeout(25);
    }
    return -3;
  }
  // deshacer
  await solveByTapping.call(null);
  await page.waitForTimeout(900);
  ok(await page.locator('#win.on').count() === 1, 'al vaciar la grilla aparece la pantalla de victoria');
  if (shots) await page.screenshot({ path: shots + '/02-victoria.png' });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('flechas.v1')));
  ok(saved.level === 2 && saved.streak === 1, 'guardó nivel 2 y racha 1: ' + JSON.stringify(saved));
  ok(await page.evaluate(() => window.__vib.some((v) => Array.isArray(v))), 'vibró al ganar');

  await page.locator('#next').tap(); await page.waitForTimeout(600);
  ok(await page.locator('#lvln').innerText() === '2', 'botón "Siguiente nivel" lleva al nivel 2');

  // deshacer y reiniciar
  const id0 = await page.evaluate(() => { const s = __flechas.state; return s.pieces.find((p) => { const n = s.n, DX=[0,1,0,-1], DY=[-1,0,1,0]; let x=p.x,y=p.y; for(;;){x+=DX[p.d];y+=DY[p.d]; if(x<0||y<0||x>=n||y>=n) return true; if(s.occ[y*n+x]) return false;} }).id; });
  const rem0 = await page.evaluate(() => __flechas.state.remaining);
  await page.locator(`.tile[data-id="${id0}"]`).tap(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => __flechas.state.remaining) === rem0 - 1, 'tocar una libre la saca');
  await page.locator('#undo').tap(); await page.waitForTimeout(400);
  ok(await page.evaluate(() => __flechas.state.remaining) === rem0, 'deshacer la devuelve');
  ok(await page.locator('#undon').innerText() === '2', 'quedan 2 deshacer');
  await page.locator('#restart').tap(); await page.waitForTimeout(600);
  ok(await page.evaluate(() => __flechas.state.used) === 0 && await page.locator('#undon').innerText() === '3', 'reiniciar deja todo como al principio');

  // perder por movimientos: tocar bloqueadas hasta quedarse sin margen
  await page.locator('#restart').tap(); await page.waitForTimeout(500);
  const bl = await page.evaluate(() => { const s = __flechas.state, n = s.n, DX=[0,1,0,-1], DY=[-1,0,1,0]; return s.pieces.find((p) => { let x=p.x,y=p.y; for(;;){x+=DX[p.d];y+=DY[p.d]; if(x<0||y<0||x>=n||y>=n) return false; if(s.occ[y*n+x]) return true;} }).id; });
  for (let i = 0; i < 12 && await page.locator('#win.on').count() === 0; i++) { await page.locator(`.tile[data-id="${bl}"]`).dispatchEvent('pointerdown', { bubbles: true }); await page.waitForTimeout(30); }
  ok(await page.locator('#win.on').count() === 1 && (await page.locator('#wintitle').innerText()).includes('Sin movimientos'), 'tocar bloqueadas de más hace perder por movimientos');
  await page.locator('#next').tap(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => __flechas.state.used) === 0, 'Reintentar reinicia el nivel');

  // perder por tiempo (nivel 8 tiene reloj)
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('flechas.v1')); d.level = 8; localStorage.setItem('flechas.v1', JSON.stringify(d)); });
  await page.reload(); await page.waitForTimeout(700);
  ok(await page.locator('#timebar.on').count() === 1, 'nivel 8 tiene reloj');
  await page.evaluate(() => { __flechas.state.timeLeft = 0.3; });
  const lib = await page.evaluate(() => { const s = __flechas.state, n = s.n, DX=[0,1,0,-1], DY=[-1,0,1,0]; return s.pieces.find((p) => { let x=p.x,y=p.y; for(;;){x+=DX[p.d];y+=DY[p.d]; if(x<0||y<0||x>=n||y>=n) return true; if(s.occ[y*n+x]) return false;} }).id; });
  await page.locator(`.tile[data-id="${lib}"]`).dispatchEvent('pointerdown', { bubbles: true });
  await page.waitForTimeout(900);
  ok((await page.locator('#wintitle').innerText()).includes('tiempo'), 'se acaba el tiempo y se pierde');
  await page.locator('#next').tap(); await page.waitForTimeout(400);

  // silencio
  await page.locator('#mute').tap();
  ok((await page.evaluate(() => JSON.parse(localStorage.getItem('flechas.v1')).muted)) === true, 'silenciar se guarda');
  await page.locator('#mute').tap();

  // niveles grandes: se ven bien y se pueden ganar
  for (const lvl of [3, 12, 40, 70]) {
    await page.evaluate((l) => { const d = JSON.parse(localStorage.getItem('flechas.v1')); d.level = l; localStorage.setItem('flechas.v1', JSON.stringify(d)); }, lvl);
    await page.reload(); await page.waitForTimeout(900);
    const n = await page.evaluate(() => __flechas.state.n);
    if (shots) await page.screenshot({ path: shots + `/03-nivel${lvl}.png` });
    const r = await solveByTapping(); await page.waitForTimeout(900);
    ok(r === -2 && await page.locator('#win.on').count() === 1, `nivel ${lvl} (${n}x${n}) se resuelve tocando`);
  }

  // sin conexión
  await page.waitForTimeout(500);
  const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  ok(sw, 'service worker activo');
  await ctx.setOffline(true); await page.reload(); await page.waitForTimeout(700);
  ok(await page.locator('.tile').count() > 0, 'funciona sin conexión (recarga offline)');
  await ctx.setOffline(false);

  // compu
  const pc = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await pc.goto(url); await pc.waitForTimeout(800);
  if (shots) await pc.screenshot({ path: shots + '/04-compu.png' });

  const m = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  ok(m.icons.every((i) => fs.existsSync(path.join(root, i.src))), 'el manifest apunta a íconos que existen');
  ok(errors.length === 0, 'consola sin errores ni avisos' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close(); srv.close();
  console.log(bad ? `\n${bad} FALLAS` : '\nTODO BIEN en el navegador');
  process.exit(bad ? 1 : 0);
})();
