import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const js = f => fs.readFileSync(path.join(root, 'android/app/assets/js', f), 'utf8');
const sandbox = { window: {}, console, Date };
vm.createContext(sandbox);
sandbox.window.KitchenUnits = undefined;
vm.runInContext(js('kitchen-units.js'), sandbox);
vm.runInContext(js('kitchen-inventory-core.js'), sandbox);
const Inv = sandbox.window.KitchenInventoryCore;
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.error('FAIL ' + n); } };
let seed = 202601;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const ri = (a, b) => Math.floor(a + rnd() * (b - a + 1));
const fresh = () => { sandbox.state = { pantry: [], pantryLog: [], leftoverLog: [], household: {}, shop: { budget: 0, unitPrices: {} }, reminders: [] }; };
const total = name => Inv.batchesOf(name).reduce((s, b) => s + Number(b.qty), 0);
for (let i = 0; i < 300; i++) {
  fresh();
  const d = new Date();
  const today = d.toISOString().slice(0, 10);
  const expired = '2000-01-01';
  const futureA = '2099-01-01', futureB = '2099-06-01';
  const qA = ri(1, 10), qB = ri(1, 10), qExp = ri(1, 5);
  const a = Inv.add({ name: '土豆', qty: qA, unit: '个', expiry: futureB, boughtAt: 20 });
  const b = Inv.add({ name: '土豆', qty: qB, unit: '个', expiry: futureA, boughtAt: 10 });
  const e = Inv.add({ name: '土豆', qty: qExp, unit: '个', expiry: expired, boughtAt: 1 });
  ok('valid batches added', a && b && e && !a.full);
  ok('add invalid rejected', Inv.add({ name: '土豆', qty: 0 }) === null && Inv.add({ name: '' }) === null);
  ok('initial total', total('土豆') === qA + qB + qExp);
  const req = ri(1, qA + qB + 5);
  const before = total('土豆');
  const r = Inv.consume('土豆', req, '个');
  const after = total('土豆');
  ok('consume deducts only non-expired', r.ok && r.deducted === Math.min(req, qA + qB));
  ok('expired batch untouched', Inv.findBatch(e.id).qty === qExp);
  ok('quantity conserved', Math.abs((before - after) - r.deducted) < 1e-6);
  ok('shortage correct', Math.abs(r.shortage - Math.max(0, req - (qA + qB))) < 1e-6);
  const first = r.details[0];
  ok('FIFO picks earliest expiry batch', !first || first.batchId === b.id);
  if (r.deducted > 0) {
    const rv = Inv.revert(r.txId);
    ok('revert restores quantity', rv.ok && rv.reverted > 0 && Math.abs(total('土豆') - before) < 1e-6);
    ok('second revert deduplicated', Inv.revert(r.txId).deduplicated === true && Math.abs(total('土豆') - before) < 1e-6);
  }
  ok('invalid consume rejected', Inv.consume('土豆', 0, '个').reason === 'invalid' && Inv.consume('不存在', 1, '个').reason === 'not_found');
  const tx = 'tx-' + i;
  const r1 = Inv.consume('土豆', 1, '个', { cookHistoryId: 'cook-' + i, txId: tx });
  if (r1.deducted > 0) {
    const dup = Inv.consume('土豆', 1, '个', { cookHistoryId: 'cook-' + i, txId: tx });
    ok('cookHistoryId deduplicates', dup.deduplicated === true && dup.ok === true);
  }
}
// v3.184 回归：外部替换/追加原始库存后 ensure 必须迁移新条目
fresh();
Inv.add({ name: '土豆', qty: 2, unit: '个' });
sandbox.state.pantry = [{ name: '番茄', amount: '3个' }];
ok('ensure migrates replaced pantry', Inv.list().length === 1 && Inv.list()[0].qty === 3 && Inv.list()[0].unit === '个');
sandbox.state.pantry.push({ name: '鸡蛋', amount: '2个' });
ok('ensure migrates appended raw entry', Inv.list().length === 2 && Inv.list()[1].qty === 2 && Inv.list()[1].unit === '个');
sandbox.state.pantry = [{ name: '土豆', qty: 1, unit: '个' }];
ok('ensure migrates new array same length', Inv.list().length === 1 && !!Inv.list()[0].id);
console.log(`property-inventory-fifo: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
