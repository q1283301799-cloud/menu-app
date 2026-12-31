import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const files = fs.readdirSync(__dirname).filter(f => /^property-.*-test\.mjs$/.test(f)).sort();
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { encoding: 'utf8' });
  const out = (r.stdout || '').trim().split('\n').pop() || '';
  console.log(`${r.status === 0 ? 'PASS' : 'FAIL'} ${f} :: ${out}`);
  if (r.status !== 0) { failed++; console.error(r.stderr || r.stdout); }
}
console.log(`property suites: ${files.length - failed}/${files.length} passed`);
process.exit(failed ? 1 : 0);
