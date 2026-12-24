// v3.127 存储容量扫描基准（可选，不接入 CI）：生成临时文件树，对比同步扫描与异步扫描的耗时、
// 主线程最大停顿（事件循环延迟）与内存占用。
// Usage: node storage-scan-bench.mjs [fileCount=20000] [dirs=200] [fileSizeBytes=1024]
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
if (start < 0 || end < 0) { console.error('cannot locate storage breakdown block'); process.exit(1); }
const block = mainSrc.slice(start, end);

const fileCount = Math.max(100, Number(process.argv[2]) || 20000);
const dirCount = Math.max(1, Number(process.argv[3]) || 200);
const fileSize = Math.max(0, Number(process.argv[4]) || 1024);
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-scan-bench-'));
const media = path.join(root, 'userdata', 'media');
const memos = path.join(root, 'userdata', 'memos');
const custom = path.join(root, 'custom-backup');
const dirs = [];
for (let d = 0; d < dirCount; d++) {
  const sub = path.join(d > 0 && d % 5 === 0 ? dirs[d - 1] : media, 'videos', 'd' + d);
  fs.mkdirSync(sub, { recursive: true });
  dirs.push(sub);
}
fs.mkdirSync(memos, { recursive: true });
fs.mkdirSync(path.join(custom, 'nested'), { recursive: true });
const payload = Buffer.alloc(fileSize, 0x41);
const tCreate = Date.now();
for (let i = 0; i < fileCount; i++) {
  const dir = dirs[i % dirCount];
  fs.writeFileSync(path.join(dir, 'f' + i + '.bin'), payload);
}
fs.writeFileSync(path.join(memos, 'm1.txt'), payload);
fs.writeFileSync(path.join(custom, 'c1.bin'), payload);
fs.writeFileSync(path.join(custom, 'nested', 'c2.bin'), payload);
const createMs = Date.now() - tCreate;

const sandbox = {
  console, fs, path, Buffer, setTimeout, setImmediate, clearTimeout, Date, Math, Promise,
  mediaRoot: () => media,
  memosDefaultDir: () => memos,
  userDataDir: () => path.join(root, 'userdata'),
  desktopState: { folders: { backup: custom, export: path.join(custom, 'nested') } }
};
sandbox.notifyJs = () => {};
sandbox.ctx = sandbox;
const ctx = vm.createContext(sandbox);
vm.runInContext(block, ctx);

function maxGapTracker() {
  let last = performance.now();
  let maxGap = 0;
  let ticks = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    const gap = now - last - 10;
    if (gap > maxGap) maxGap = gap;
    last = now;
    ticks++;
  }, 10);
  return { stop: () => { clearInterval(timer); return { maxGapMs: Math.round(maxGap * 10) / 10, ticks }; } };
}
const heap = () => { try { global.gc && global.gc(); } catch (_) { } return Math.round(process.memoryUsage().heapUsed / 1024 / 1024 * 10) / 10; };

const base = { files: fileCount + 3, bytes: (fileCount + 3) * fileSize };
const sumFiles = info => info.categories.reduce((s, c) => s + c.files, 0);

// synchronously scan -> cannot observe event-loop gap during the call; measure wall time + heap
const heapBefore = heap();
let syncTimerDelay = -1;
const syncTimer = new Promise(resolve => {
  setTimeout(() => { resolve(performance.now() - t0); }, 0);
});
const t0 = performance.now();
const syncInfo = vm.runInContext('storageBreakdownInfo()', ctx);
const syncMs = performance.now() - t0;
syncTimerDelay = await Promise.race([syncTimer, new Promise(r => { setTimeout(() => r(-1), 50); })]);
const syncSum = syncInfo.categories.reduce((s, c) => s + c.bytes, 0);

// async scan with concurrent 10ms timer to measure responsiveness
const tracker = maxGapTracker();
const t1 = performance.now();
const asyncInfo = await vm.runInContext('storageBreakdownInfoAsync()', ctx);
const asyncMs = performance.now() - t1;
const gap = tracker.stop();
const asyncSum = asyncInfo.categories.reduce((s, c) => s + c.bytes, 0);

// also measure main-thread blocking of the SYNC scan using a timer scheduled right before it
const report = {
  when: new Date().toISOString(),
  env: { node: process.version, platform: process.platform, cpu: (os.cpus()[0] || {}).model, fileCount, dirCount, fileSize, createMs },
  sync: { ms: Math.round(syncMs), timerDelayMs: Math.round(syncTimerDelay), bytes: syncSum, files: sumFiles(syncInfo), categories: syncInfo.categories.length, filesOk: syncSum === base.bytes && sumFiles(syncInfo) === base.files, heapAfterMB: heap() },
  async: { ms: Math.round(asyncMs), bytes: asyncSum, files: sumFiles(asyncInfo), categories: asyncInfo.categories.length, filesOk: asyncSum === base.bytes && sumFiles(asyncInfo) === base.files, maxEventLoopGapMs: gap.maxGapMs, timerTicks: gap.ticks, heapAfterMB: heap() },
  memoryDeltaMB: Math.round((heap() - heapBefore) * 10) / 10
};
console.log(JSON.stringify(report, null, 2));
fs.mkdirSync(path.join(__dirname, 'sim-device', 'artifacts'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'sim-device', 'artifacts', 'storage-scan-bench-3127.json'), JSON.stringify(report, null, 2));
try { fs.rmSync(root, { recursive: true, force: true }); } catch (_) { }