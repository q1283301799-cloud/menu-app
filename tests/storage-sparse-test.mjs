// v3.125 real sparse-file storage stress: 70GiB video + 30GiB document = 100GiB.
// Creates truly 70GiB/30GiB logical files without allocating physical space,
// verifies stat/read/sparse behavior and cleanup. Windows uses fsutil sparse;
// Linux/macOS rely on ftruncate sparse files.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const artifacts = path.join(__dirname, 'sim-device', 'artifacts', 'storage-sparse-report.json');
const GiB = 1024 ** 3;
const results = [];
const add = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 500) }); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-sparse-'));
const video = path.join(dir, 'video_70gb.mp4');
const doc = path.join(dir, 'document_30gb.pdf');

function makeSparse(file, size) {
  if (process.platform === 'win32') {
    fs.writeFileSync(file, '');
    const flag = spawnSync('fsutil', ['sparse', 'setflag', file], { encoding: 'utf8' });
    if (flag.status !== 0) throw new Error('fsutil sparse setflag failed: ' + (flag.stderr || flag.stdout));
    const eof = spawnSync('fsutil', ['file', 'seteof', file, String(size)], { encoding: 'utf8' });
    if (eof.status !== 0) throw new Error('fsutil file seteof failed: ' + (eof.stderr || eof.stdout));
  } else {
    const fd = fs.openSync(file, 'w');
    fs.ftruncateSync(fd, size);
    fs.closeSync(fd);
  }
}
function readAt(file, offset, len) {
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(len);
  try { fs.readSync(fd, buf, 0, len, offset); } finally { fs.closeSync(fd); }
  return buf;
}
function freeBytes(p) {
  try { if (typeof fs.statfsSync === 'function') { const st = fs.statfsSync(p); return Number(st.bavail) * Number(st.bsize); } } catch (_) {}
  return null;
}
try {
  const freeBefore = freeBytes(dir);
  const t0 = Date.now();
  makeSparse(video, 70 * GiB);
  makeSparse(doc, 30 * GiB);
  add('create 70GiB sparse video and 30GiB sparse document', true, `ms=${Date.now() - t0}`);
  const sv = fs.statSync(video), sd = fs.statSync(doc);
  add('sparse video logical size is exactly 70GiB', sv.size === 70 * GiB, `size=${sv.size}`);
  add('sparse document logical size is exactly 30GiB', sd.size === 30 * GiB, `size=${sd.size}`);
  add('total sparse logical size is exactly 100GiB', sv.size + sd.size === 100 * GiB, `total=${sv.size + sd.size}`);
  add('total logical size passes 100GB-class threshold', sv.size + sd.size >= 100 * GiB, `total=${sv.size + sd.size}`);
  const headV = readAt(video, 0, 16), tailV = readAt(video, 70 * GiB - 16, 16);
  const headD = readAt(doc, 0, 16), tailD = readAt(doc, 30 * GiB - 16, 16);
  add('sparse video head/tail read back as zeros without error', headV.length === 16 && tailV.length === 16 && headV.every(b => b === 0) && tailV.every(b => b === 0), `${headV.length}/${tailV.length}`);
  add('sparse document head/tail read back as zeros without error', headD.length === 16 && tailD.length === 16 && headD.every(b => b === 0) && tailD.every(b => b === 0), `${headD.length}/${tailD.length}`);
  const freeAfter = freeBytes(dir);
  if (freeBefore != null && freeAfter != null) {
    const consumed = freeBefore - freeAfter;
    add('sparse files consume under 1GiB physical disk', consumed < GiB, `consumed=${consumed}`);
  } else {
    add('sparse files consume under 1GiB physical disk', false, 'statfs unavailable');
  }
  if (process.platform === 'win32') {
    // v3.130: 不同控制台代码页下 fsutil 可能输出英文或 GBK 中文，按 UTF-8 + GBK 双解码后判断，
    // 并显式排除 “NOT set as sparse / 未设置 / 不能设置为稀疏” 等否定结果。
    const q = spawnSync('fsutil', ['sparse', 'queryflag', video], { encoding: 'buffer' });
    const raw = Buffer.concat([q.stdout || Buffer.alloc(0), Buffer.alloc(1), q.stderr || Buffer.alloc(0)]);
    let out = raw.toString('utf8');
    try { out += ' ' + new TextDecoder('gbk').decode(raw); } catch (_) { }
    out = out.replace(/\u0000/g, ' ').replace(/\uFFFD/g, '').trim();
    const markedSparse = /set as sparse|已?设置为稀疏|为稀疏/i.test(out) && !/not set as sparse|未设置|不能设置|不能设为|not sparse/i.test(out);
    add('Windows marks video file as sparse', q.status === 0 && markedSparse, out.slice(0, 120));
  } else {
    add('POSIX sparse file allocated blocks below 1GiB', fs.statSync(video).blocks * 512 < GiB, `blocks=${fs.statSync(video).blocks}`);
  }
  add('both sparse files visible to recursive directory scan', fs.readdirSync(dir).filter(n => n.endsWith('.mp4') || n.endsWith('.pdf')).length === 2, JSON.stringify(fs.readdirSync(dir)));
  fs.rmSync(video, { force: true });
  fs.rmSync(doc, { force: true });
  add('sparse stress files delete cleanly', !fs.existsSync(video) && !fs.existsSync(doc), JSON.stringify(fs.readdirSync(dir)));
} catch (e) {
  add('sparse storage stress runs without exception', false, String(e && e.stack || e));
} finally {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
}
const passed = results.filter(r => r.pass).length;
fs.mkdirSync(path.dirname(artifacts), { recursive: true });
fs.writeFileSync(artifacts, JSON.stringify({ startedAt: new Date().toISOString(), total: results.length, passed, failed: results.filter(r => !r.pass), results }, null, 2));
console.log(JSON.stringify({ total: results.length, passed, failed: results.filter(r => !r.pass) }, null, 2));
process.exitCode = passed === results.length ? 0 : 1;