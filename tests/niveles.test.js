// Prueba de la generación de niveles. Uso: node tests/niveles.test.js [cantidad]
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const code = html.split('/*ENGINE_START*/')[1].split('/*ENGINE_END*/')[0];
const E = new Function(code + '; return {generateLevel, levelParams, solveMin, applyTap, effectOf, SHAPES, starsFor};')();
const N = +process.argv[2] || 500;
let fallos = 0; const fail = (m) => { fallos++; if (fallos < 30) console.log('FALLA:', m); };

// 1) el mínimo calculado es de verdad el mínimo (fuerza bruta en 3x3 y 4x4, todas las formas)
for (const shape of Object.keys(E.SHAPES)) for (const n of [3, 4]) {
  const NN = n * n, minBy = new Map();
  for (let mask = 0; mask < (1 << NN); mask++) {   // cada combinación de toques da un estado; guardo el menor
    const st = new Array(NN).fill(0); let w = 0;
    for (let i = 0; i < NN; i++) if (mask >> i & 1) { E.applyTap(n, shape, st, i); w++; }
    const key = st.join(''); if (!minBy.has(key) || minBy.get(key) > w) minBy.set(key, w);
  }
  let bad = 0, tested = 0;
  for (const [key, w] of minBy) { if (tested++ > 400) break; const s = E.solveMin(n, shape, key.split('').map(Number)); if (!s || s.opt !== w) bad++; }
  console.log(`  mínimo exacto ${shape} ${n}x${n}: ${bad ? bad + ' ERRORES' : 'ok'} (${minBy.size} estados posibles)`);
  if (bad) fail(`mínimo incorrecto ${shape} ${n}x${n}`);
}

// 2) niveles
const stats = {}, t0 = Date.now();
for (let lvl = 1; lvl <= N; lvl++) {
  const a = E.generateLevel(lvl), b = E.generateLevel(lvl);
  if (JSON.stringify(a) !== JSON.stringify(b)) fail(`nivel ${lvl} no es determinista`);
  const st = a.state.slice();
  a.solution.forEach((i) => E.applyTap(a.size, a.shape, st, i));            // aplicar la solución
  if (st.some((v) => v)) fail(`nivel ${lvl}: la solución NO apaga todo`);
  if (a.solution.length !== a.opt) fail(`nivel ${lvl}: opt no coincide`);
  if (new Set(a.solution).size !== a.solution.length) fail(`nivel ${lvl}: toques repetidos`);
  if (!a.state.some((v) => v)) fail(`nivel ${lvl}: arranca ya apagado`);
  if (a.limit <= a.opt) fail(`nivel ${lvl}: sin margen`);
  const key = a.size + 'x' + a.size + ' ' + a.shape;
  const s = (stats[key] = stats[key] || { n: 0, opt: 0, min: 99, max: 0, lit: 0 });
  s.n++; s.opt += a.opt; s.min = Math.min(s.min, a.opt); s.max = Math.max(s.max, a.opt); s.lit += a.lit;
}
const ms = Date.now() - t0;
console.log(`Probados ${N} niveles en ${ms} ms (${(ms / N).toFixed(1)} ms por nivel)`);
Object.keys(stats).sort().forEach((k) => { const s = stats[k]; console.log(`  ${k.padEnd(10)} ${String(s.n).padStart(4)} niveles, mínimo de toques ${s.min}–${s.max} (prom ${(s.opt / s.n).toFixed(1)}), luces prendidas prom ${(s.lit / s.n).toFixed(1)}`); });
console.log(fallos ? `\n${fallos} FALLAS` : `\nTODO BIEN: ${N} niveles con solución verificada, mínimo exacto y deterministas`);
process.exit(fallos ? 1 : 0);
