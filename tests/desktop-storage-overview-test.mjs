// v3.126 桌面端存储容量总览原生扫描单测。
// 从 desktop/media.js 抽取 storageBreakdownInfo 相关函数，在 vm 沙箱内扫描真实临时目录。
// Usage: node desktop-storage-overview-test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const mainSrc = fs.readFileSync(path.join(repoRoot, 'desktop/media.js'), 'utf8');
const start = mainSrc.indexOf('const DESKTOP_STORAGE_FOLDER_KINDS');
const end = mainSrc.indexOf('\nfunction hardwareInfo(', start);
if (start < 0 || end < 0) { console.error('cannot locate storage breakdown section'); process.exit(1); }
const block = mainSrc.slice(start, end);

const results = [];
const add = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 400) }); if (!pass) console.log('FAIL ' + name + ' | ' + detail); else console.log('PASS ' + name); };

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-storage-overview-'));
const userdata = path.join(root, 'userdata');
const media = path.join(userdata, 'menu-app');
const memos = path.join(media, 'memos');
const backupCustom = path.join(root, 'backup-folder');
const imageCustom = path.join(root, 'image-folder');
const insideMediaCustom = path.join(media, 'images', 'sub-folder');
const parentCustom = path.join(root, 'parent-folder');
const childCustom = path.join(parentCustom, 'child');
const put = (p, size, byte = 0x41) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.alloc(size, byte)); };
put(path.join(media, 'images', 'a.jpg'), 1000);
put(path.join(media, 'images', 'deep', 'b.png'), 2000);
put(path.join(media, 'videos', 'v.mp4'), 5000);
put(path.join(media, 'pdfbooks', 'b1', 'page.jpg'), 3000);
put(path.join(media, 'imported-music', 'm.mp3'), 4000);
put(path.join(media, 'fonts', 'f.ttf'), 1500);
put(path.join(media, 'stray.webm'), 700);
put(path.join(media, 'loose.txt'), 120);
put(path.join(media, 'migrated-folders', 'books', 'x.txt'), 900);
put(path.join(memos, 'm1.txt'), 1100);
put(path.join(backupCustom, 'file1.bin'), 2500);
put(path.join(backupCustom, 'nested', 'file2.bin'), 500);
put(path.join(imageCustom, 'p1.jpg'), 111);
put(path.join(imageCustom, 'p2.jpg'), 222);
put(path.join(imageCustom, 'p3.jpg'), 333);
put(path.join(insideMediaCustom, 'already-counted.jpg'), 5000);
put(path.join(parentCustom, 'loose.bin'), 400);
put(path.join(childCustom, 'child.bin'), 100);

const sandbox = {
  console, fs, path, Buffer, setTimeout, setImmediate, clearTimeout, Date, Math, Promise,
  mediaRoot: () => media,
  memosDefaultDir: () => memos,
  userDataDir: () => userdata,
  isInside(base, target) {
    const b = path.resolve(base), t = path.resolve(target);
    return t === b || t.startsWith(b + path.sep);
  },
  desktopState: { folders: {
    backup: backupCustom,
    export: backupCustom,              // duplicate path should be deduped
    image: imageCustom,
    books: insideMediaCustom,          // inside app media -> already counted via media scan
    video: '',
    memo: path.join(backupCustom, 'nested'), // v3.127: nested inside backup -> deduped
    body: parentCustom,                // v3.127: parent of a custom folder -> scanned excluding child
    font: childCustom                  // v3.127: child folder keeps its own category
  } }
};
sandbox.notifyJs = () => {};
sandbox.ctx = sandbox;
const ctx = vm.createContext(sandbox);
vm.runInContext(block, ctx);
const info = vm.runInContext('storageBreakdownInfo()', ctx);
const map = new Map((info.categories || []).map(c => [c.key, c]));
const cat = k => map.get(k) || { files: 0, bytes: 0 };
add('desktop breakdown returns ok + desktop source', info.ok === true && info.source === 'desktop', JSON.stringify({ ok: info.ok, source: info.source }));
add('desktop breakdown reports real filesystem total/free', info.total > 0 && info.free >= 0 && info.free <= info.total, `total=${info.total} free=${info.free}`);
add('images category counts 3 files / 8000 bytes (includes file inside nested custom dir)', cat('images').files === 3 && cat('images').bytes === 8000, JSON.stringify(cat('images')));
add('videos category includes videos dir + loose ext (2 files / 5700 bytes)', cat('videos').files === 2 && cat('videos').bytes === 5700, JSON.stringify(cat('videos')));
add('pdfbooks category classified as books (1 file / 3000 bytes)', cat('books').files === 1 && cat('books').bytes === 3000, JSON.stringify(cat('books')));
add('audio category from imported-music (1 file / 4000 bytes)', cat('audio').files === 1 && cat('audio').bytes === 4000, JSON.stringify(cat('audio')));
add('fonts category (1 file / 1500 bytes)', cat('fonts').files === 1 && cat('fonts').bytes === 1500, JSON.stringify(cat('fonts')));
add('documents category includes loose txt (1 file / 120 bytes)', cat('documents').files === 1 && cat('documents').bytes === 120, JSON.stringify(cat('documents')));
add('migrated fallback folder category (1 file / 900 bytes)', cat('migrated').files === 1 && cat('migrated').bytes === 900, JSON.stringify(cat('migrated')));
add('memo default directory counted as memos (1 file / 1100 bytes)', cat('memos').files === 1 && cat('memos').bytes === 1100, JSON.stringify(cat('memos')));
add('custom backup folder counted with nested files (2 files / 3000 bytes)', cat('folder:backup').files === 2 && cat('folder:backup').bytes === 3000, JSON.stringify(cat('folder:backup')));
add('custom image folder counted (3 files / 666 bytes)', cat('folder:image').files === 3 && cat('folder:image').bytes === 666, JSON.stringify(cat('folder:image')));
add('duplicate folder path deduped (no folder:export duplicate)', !map.has('folder:export'), map.has('folder:export') ? JSON.stringify(cat('folder:export')) : '');
add('custom folder inside app media skipped to avoid double count', !map.has('folder:books'), map.has('folder:books') ? JSON.stringify(cat('folder:books')) : '');
add('v3.127 nested custom folder inside another custom folder deduped', !map.has('folder:memo'), map.has('folder:memo') ? JSON.stringify(cat('folder:memo')) : '');
add('v3.127 parent custom folder counts only files not already in child custom folder', cat('folder:body').files === 1 && cat('folder:body').bytes === 400, JSON.stringify(cat('folder:body')));
add('v3.127 child custom folder keeps its own category', cat('folder:font').files === 1 && cat('folder:font').bytes === 100, JSON.stringify(cat('folder:font')));
add('breakdown not marked truncated for small fixture', info.truncated === false, String(info.truncated));
const expectedTotalBytes = 1000+2000+5000+5000+3000+4000+1500+700+120+900+1100+2500+500+111+222+333+400+100;
const sumBytes = (info.categories || []).reduce((s, c) => s + c.bytes, 0);
add('sum of all category bytes matches fixture exactly', sumBytes === expectedTotalBytes, `sum=${sumBytes} expected=${expectedTotalBytes}`);

// v3.127: async scan path (used by desktop preload requestStorageBreakdown) must match sync result
// v3.130: async scan must use batched fs.promises.stat instead of per-file fs.statSync (no event-loop blocking)
let asyncInfo = null, asyncCancelled = 'not-run', asyncError = '';
let asyncStatCalls = 0, syncStatCalls = 0;
const origPromisesStat = fs.promises.stat;
const origStatSync = fs.statSync;
fs.promises.stat = function (...args) { asyncStatCalls++; return origPromisesStat.apply(fs.promises, args); };
fs.statSync = function (...args) { syncStatCalls++; return origStatSync.apply(fs, args); };
try {
  asyncInfo = await vm.runInContext('storageBreakdownInfoAsync()', ctx);
  asyncCancelled = await vm.runInContext('storageBreakdownInfoAsync(function(){ return true; })', ctx);
} catch (e) { asyncError = String(e && e.stack || e); }
fs.promises.stat = origPromisesStat;
fs.statSync = origStatSync;
const asyncSum = asyncInfo ? (asyncInfo.categories || []).reduce((s, c) => s + c.bytes, 0) : -1;
const syncSorted = JSON.stringify((info.categories || []).slice().sort((a, b) => a.key.localeCompare(b.key)));
const asyncSorted = asyncInfo ? JSON.stringify(asyncInfo.categories.slice().sort((a, b) => a.key.localeCompare(b.key))) : '';
add('v3.127 async scan completes without error', !asyncError && asyncInfo && asyncInfo.ok === true, asyncError);
add('v3.127 async scan categories and bytes match sync scan exactly', syncSorted === asyncSorted && asyncSum === expectedTotalBytes, `asyncSum=${asyncSum} expected=${expectedTotalBytes} sync=${syncSorted} async=${asyncSorted}`);
add('v3.127 async scan can be cancelled (returns null)', asyncCancelled === null, String(asyncCancelled));
add('v3.130 async scan uses fs.promises.stat for files instead of per-file fs.statSync', asyncStatCalls >= 18 && syncStatCalls <= 20, `promisesStat=${asyncStatCalls} syncStat=${syncStatCalls}`);

// v3.130: 180-file directory exercises batched concurrent stat flush (>= 2 full batches + remainder)
const manyDir = path.join(root, 'many-files');
for (let i = 0; i < 180; i++) put(path.join(manyDir, 'img_' + i + '.jpg'), i + 1);
let manyAsyncCallsBefore = asyncStatCalls;
fs.promises.stat = function (...args) { asyncStatCalls++; return origPromisesStat.apply(fs.promises, args); };
let manyRes = null, manyErr = '';
try {
  manyRes = await vm.runInContext(`(async()=>{
    const b = new Map();
    const budget = { left: 200000, entries: 400000, truncated: false };
    const done = await scanDesktopStorageDirAsync(${JSON.stringify(manyDir)}, b, budget, null, null, null);
    const c = b.get('images') || { files: 0, bytes: 0 };
    return { done, files: c.files, bytes: c.bytes, truncated: budget.truncated };
  })()`, ctx);
} catch (e) { manyErr = String(e && e.stack || e); }
fs.promises.stat = origPromisesStat;
const expectedManyBytes = 180 * 181 / 2;
add('v3.130 batched async scan counts 180 files and exact bytes', !manyErr && manyRes && manyRes.done === true && manyRes.files === 180 && manyRes.bytes === expectedManyBytes && manyRes.truncated === false, `${manyErr} ${JSON.stringify(manyRes)} expected=${expectedManyBytes}`);
add('v3.130 batched async scan used async stat for every file', asyncStatCalls - manyAsyncCallsBefore === 180, `calls=${asyncStatCalls - manyAsyncCallsBefore}`);

fs.mkdirSync(path.join(__dirname, 'sim-device', 'artifacts'), { recursive: true });
const passed = results.filter(r => r.pass).length;
fs.writeFileSync(path.join(__dirname, 'sim-device', 'artifacts', 'desktop-storage-overview-3126-report.json'), JSON.stringify({ when: new Date().toISOString(), total: results.length, passed, results }, null, 2));
try { fs.rmSync(root, { recursive: true, force: true }); } catch (_) { }
console.log(JSON.stringify({ suite: 'desktop-storage-overview-test.mjs', total: results.length, passed, failed: results.filter(r => !r.pass) }, null, 2));
process.exit(passed === results.length ? 0 : 1);