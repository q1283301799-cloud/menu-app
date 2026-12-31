import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const js = f => fs.readFileSync(path.join(root, 'android/app/assets/js', f), 'utf8');
function load(files, extra = {}) {
  const sb = { window: {}, console, Date, performance, ...extra };
  vm.createContext(sb);
  for (const f of files) vm.runInContext(js(f), sb);
  return sb.window;
}
function bench(name, fn, iterations) {
  const t0 = performance.now();
  for (let i = 0; i < iterations; i++) fn(i);
  const ms = performance.now() - t0;
  return { name, iterations, ms: Math.round(ms * 100) / 100, opsPerSec: Math.round(iterations / (ms / 1000)) };
}
const results = [];
const P = load(['ingredient-parser.js']).MenuIngredientParser;
const lines = Array.from({ length: 1000 }, (_, i) => `食材${i} ${10 + (i % 90)}g`).join('\n');
results.push(bench('ingredient.parse(1000 lines)', () => P.parse(lines, { limit: 200 }), 20));
results.push(bench('ingredient.merge(1000 items)', () => P.merge([], Array.from({ length: 1000 }, (_, i) => ({ name: '食材' + i, amount: '10g' })), 200), 20));
const S = load(['search-utils.js']).MenuSearch;
const foods = Array.from({ length: 1000 }, (_, i) => `菜品${i} 番茄土豆牛肉鸡蛋`);
const queries = ['番茄', '土豆', '鸡蛋', 'td', 'fq', '牛肉', '番茄炒蛋'];
results.push(bench('search.score(1000 foods x 7 queries)', () => {
  for (const food of foods) for (const q of queries) S.scoreText(food, q);
}, 5));
const U = load(['kitchen-units.js']);
const Inv = load(['kitchen-units.js', 'kitchen-inventory-core.js'], { state: { pantry: [], pantryLog: [], leftoverLog: [], household: {}, shop: { budget: 0, unitPrices: {} }, reminders: [] } }).KitchenInventoryCore;
results.push(bench('inventory.add(1000 batches)', () => {
  for (let i = 0; i < 1000; i++) {
    if (Inv.list().length >= 480) { const b = Inv.list()[0]; Inv.removeBatch(b.id, 'bench'); }
    Inv.add({ name: '土豆', qty: 5, unit: '个', expiry: '2099-01-01' });
  }
}, 1));
const ok = results.every(r => r.ms < 5000 && r.opsPerSec > 0);
console.log(JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, results, ok }, null, 2));
const out = process.argv.find(a => a.startsWith('--out='));
if (out) fs.mkdirSync(path.dirname(out.slice(6)), { recursive: true });
if (out) fs.writeFileSync(out.slice(6), JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, results }, null, 2));
process.exit(ok ? 0 : 1);
