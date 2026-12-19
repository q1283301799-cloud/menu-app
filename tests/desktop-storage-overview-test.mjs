// v3.126 桌面端存储容量总览原生扫描单测。
// 从 desktop/main.js 抽取 storageBreakdownInfo 相关函数，在 vm 沙箱内扫描真实临时目录。
// Usage: node desktop-storage-overview-test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const mainSrc = fs.readFileSync(path.join(repoRoot, 'desktop/main.js'), 'utf8');
const start = mainSrc.indexOf('const DESKTOP_STORAGE_FOLDER_KINDS');
const end = mainSrc.indexOf('\nfunction hardwareInfo(', start);
if (start < 0 || end < 0) { console.error('cannot locate storage breakdown section'); process.exit(1); }
const block = mainSrc.slice(start, end);

const results = [];
const add = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 400) }); if (!pass) console.log('FAIL ' + name + ' | ' + detail); else console.log('PASS ' + name); };

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-storage-overview-'));
const userdata = path.join(root, 'userdata');
const media = path.join(userdata, 'media');
const memos = path.join(userdata, 'memos');
const backupCustom = path.join(root, 'backup-folder');
const imageCustom = path.join(root, 'image-folder');
const insideMediaCustom = path.join(media, 'images', 'sub-folder');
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

const sandbox = {
  console, fs, path, Buffer,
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
    video: ''
  } }
};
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
add('breakdown not marked truncated for small fixture', info.truncated === false, String(info.truncated));
const expectedTotalBytes = 1000+2000+5000+5000+3000+4000+1500+700+120+900+1100+2500+500+111+222+333;
const sumBytes = (info.categories || []).reduce((s, c) => s + c.bytes, 0);
add('sum of all category bytes matches fixture exactly', sumBytes === expectedTotalBytes, `sum=${sumBytes} expected=${expectedTotalBytes}`);

fs.mkdirSync(path.join(__dirname, 'sim-device', 'artifacts'), { recursive: true });
const passed = results.filter(r => r.pass).length;
fs.writeFileSync(path.join(__dirname, 'sim-device', 'artifacts', 'desktop-storage-overview-3126-report.json'), JSON.stringify({ when: new Date().toISOString(), total: results.length, passed, results }, null, 2));
try { fs.rmSync(root, { recursive: true, force: true }); } catch (_) { }
console.log(JSON.stringify({ suite: 'desktop-storage-overview-test.mjs', total: results.length, passed, failed: results.filter(r => !r.pass) }, null, 2));
process.exit(passed === results.length ? 0 : 1);