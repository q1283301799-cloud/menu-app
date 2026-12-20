// v3.127 桌面端原子写入单测：从 desktop/main.js 抽取 atomicWriteFileSync，在临时目录验证
// 正常写入、覆盖旧内容、二进制、rename 失败/写入失败时原文件保持完整且不残留临时文件。
// Usage: node desktop-atomic-write-test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const mainSrc = fs.readFileSync(path.join(repoRoot, 'desktop/main.js'), 'utf8');
const start = mainSrc.indexOf('function atomicWriteFileSync(');
const end = mainSrc.indexOf('\nfunction saveNativePhotoDataUrl(', start);
if (start < 0 || end < 0) { console.error('cannot locate atomicWriteFileSync'); process.exit(1); }
const block = mainSrc.slice(start, end);

const results = [];
const add = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 400) }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass ? '' : ' | ' + detail)); };

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-atomic-'));
const leftTmp = dir => fs.readdirSync(dir).filter(n => /\.atomic-.*\.tmp$/i.test(n));

function makeCtx(fsImpl) {
  const sandbox = { console, fs: fsImpl, path, Buffer, Date, Math };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(block, ctx);
  return ctx;
}

// 1. new UTF-8 file
const ctx = makeCtx(fs);
const f1 = path.join(root, 'state.json');
vm.runInContext(`atomicWriteFileSync(${JSON.stringify(f1)}, '{"名字":"菜单","emoji":"🍅"}', 'utf8')`, ctx);
add('writes new UTF-8 file with exact content', fs.readFileSync(f1, 'utf8') === '{"名字":"菜单","emoji":"🍅"}' && leftTmp(root).length === 0, fs.readFileSync(f1, 'utf8'));

// 2. overwrite with shorter content (old trailing bytes must not remain)
vm.runInContext(`atomicWriteFileSync(${JSON.stringify(f1)}, '{"a":1}', 'utf8')`, ctx);
add('overwrites existing file completely (no trailing bytes)', fs.readFileSync(f1, 'utf8') === '{"a":1}' && fs.statSync(f1).size === 7 && leftTmp(root).length === 0, `${fs.readFileSync(f1, 'utf8')} size=${fs.statSync(f1).size}`);

// 3. Buffer binary
const f2 = path.join(root, 'sub', 'img.bin');
const bin = Buffer.from(Array.from({ length: 4096 }, (_, i) => i & 0xff));
vm.runInContext(`atomicWriteFileSync(${JSON.stringify(f2)}, Buffer.from([${Array.from(bin).join(',')}]), 'binary')`, ctx);
add('writes binary Buffer into a new nested directory', Buffer.compare(fs.readFileSync(f2), bin) === 0 && leftTmp(path.dirname(f2)).length === 0, `size=${fs.statSync(f2).size}`);

// 4. write failure keeps old file intact + cleans temp
const fsFailWrite = Object.create(fs);
fsFailWrite.writeFileSync = function (target, data, enc) {
  if (typeof target === 'number') { try { fs.writeSync(target, Buffer.from('{"broken')); } catch (_) { } throw new Error('simulated disk full'); }
  return fs.writeFileSync(target, data, enc);
};
const ctxW = makeCtx(fsFailWrite);
let threw = false;
try { vm.runInContext(`atomicWriteFileSync(${JSON.stringify(f1)}, '{"new":2}', 'utf8')`, ctxW); } catch (e) { threw = true; }
add('write failure throws, preserves original content and removes temp file', threw && fs.readFileSync(f1, 'utf8') === '{"a":1}' && leftTmp(root).length === 0, `threw=${threw} content=${fs.readFileSync(f1, 'utf8')} tmp=${leftTmp(root).join(',')}`);

// 5. rename failure keeps old file intact, removes temp, and does not leave .bak-like junk
const fsFailRename = Object.create(fs);
fsFailRename.renameSync = function () { const e = new Error('simulated rename denied'); e.code = 'EPERM'; throw e; };
const ctxR = makeCtx(fsFailRename);
let threwR = false;
try { vm.runInContext(`atomicWriteFileSync(${JSON.stringify(f1)}, '{"new":3}', 'utf8')`, ctxR); } catch (e) { threwR = true; }
add('rename failure preserves original file and cleans temp file', fs.readFileSync(f1, 'utf8') === '{"a":1}' && leftTmp(root).length === 0 && (threwR || fs.readFileSync(f1, 'utf8') === '{"new":3}'), `threw=${threwR} content=${fs.readFileSync(f1, 'utf8')} tmp=${leftTmp(root).join(',')}`);

try { fs.rmSync(root, { recursive: true, force: true }); } catch (_) { }
fs.mkdirSync(path.join(__dirname, 'sim-device', 'artifacts'), { recursive: true });
const passed = results.filter(r => r.pass).length;
fs.writeFileSync(path.join(__dirname, 'sim-device', 'artifacts', 'desktop-atomic-write-3127-report.json'), JSON.stringify({ when: new Date().toISOString(), total: results.length, passed, results }, null, 2));
console.log(JSON.stringify({ suite: 'desktop-atomic-write-test.mjs', total: results.length, passed, failed: results.filter(r => !r.pass) }, null, 2));
process.exit(passed === results.length ? 0 : 1);