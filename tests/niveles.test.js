// Prueba de la generación de niveles. Uso: node tests/niveles.test.js [cantidad]
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const code = html.split('/*ENGINE_START*/')[1].split('/*ENGINE_END*/')[0];
const E = new Function(code + '; return {generateLevel, levelParams, solve, firstBlocker, countFree, DX, DY};')();

const N = +process.argv[2] || 600;
let fallos = 0;
const fail = (m) => { fallos++; console.log('FALLA:', m); };
const stats = {};
const t0 = Date.now();

for (let lvl = 1; lvl <= N; lvl++) {
  const a = E.generateLevel(lvl);
  const b = E.generateLevel(lvl);
  if (JSON.stringify(a) !== JSON.stringify(b)) fail(`nivel ${lvl} no es determinista`);

  // 1) dentro de la grilla y sin fichas encimadas
  const seen = new Set();
  a.pieces.forEach((p) => {
    if (p.x < 0 || p.y < 0 || p.x >= a.size || p.y >= a.size) fail(`nivel ${lvl}: ficha fuera de grilla`);
    const k = p.x + ',' + p.y; if (seen.has(k)) fail(`nivel ${lvl}: fichas encimadas`); seen.add(k);
  });

  // 2) solución propia (la de la construcción) simulada paso a paso desde cero
  const occ = new Array(a.size * a.size).fill(-1);
  a.pieces.forEach((p) => (occ[p.y * a.size + p.x] = p.id));
  a.solution.forEach((id) => {
    const p = a.pieces[id];
    if (E.firstBlocker(occ, a.size, p.x, p.y, p.d) !== null) fail(`nivel ${lvl}: la solución saca una ficha bloqueada`);
    occ[p.y * a.size + p.x] = -1;
  });
  if (occ.some((v) => v >= 0)) fail(`nivel ${lvl}: la solución no vacía la grilla`);

  // 3) un solver independiente también tiene que poder vaciarla
  if (!E.solve(a.size, a.pieces)) fail(`nivel ${lvl}: el solver no la vacía`);

  // 4) movimientos y progresión
  if (a.limit < a.k) fail(`nivel ${lvl}: límite menor al mínimo`);
  const key = a.size + 'x' + a.size;
  (stats[key] = stats[key] || { niveles: 0, min: 1e9, max: 0, libres: 0 });
  const s = stats[key]; s.niveles++; s.min = Math.min(s.min, a.k); s.max = Math.max(s.max, a.k);
  s.libres += E.countFree(a.size, a.pieces) / a.k; s.prof = (s.prof||0) + a.depth;
}
const ms = Date.now() - t0;
console.log(`Probados ${N} niveles en ${ms} ms (${(ms / N).toFixed(1)} ms por nivel)`);
Object.keys(stats).forEach((k) => {
  const s = stats[k];
  console.log(`  ${k}: ${s.niveles} niveles, fichas ${s.min}–${s.max}, ${(100 * s.libres / s.niveles).toFixed(0)}% libres al arrancar, ${(s.prof / s.niveles).toFixed(1)} rondas de profundidad`);
});
const p1 = E.levelParams(1), p8 = E.levelParams(60);
console.log('Nivel 1 :', p1.size + 'x' + p1.size, p1.k, 'fichas');
console.log('Nivel 60:', p8.size + 'x' + p8.size, p8.k, 'fichas');
console.log(fallos ? `\n${fallos} FALLAS` : `\nTODO BIEN: ${N} niveles resolubles y deterministas`);
process.exit(fallos ? 1 : 0);
