/* Menu App Desktop (Electron) main process.
 * Serves the shared H5 assets on a local loopback server and provides the
 * AndroidBridge-compatible desktop bridge used by the frontend. */
'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, session, screen, net, Notification, Tray, nativeImage, globalShortcut } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const APP_VERSION = '3.152';
const VERSION_CODE = '169';
const APP_ID = 'com.dsh.menu.desktop';

let localOrigin = '';
let mainWindow = null;
let server = null;
let desktopState = { folders: {}, restoreTree: '', locale: { saved: '', chosen: false, followSystem: false } };
let tray = null;
let isQuitting = false;
function shellPrefsPath() { return path.join(userDataDir(), 'shell-prefs.json'); }
function shellPrefs() {
  const def = { closeToTray: true, autoStart: false };
  try { const o = JSON.parse(fs.readFileSync(shellPrefsPath(), 'utf8')); return Object.assign(def, o && typeof o === 'object' ? o : {}); } catch (_) { return def; }
}
function saveShellPrefs(p) { try { atomicWriteFileSync(shellPrefsPath(), JSON.stringify(p), 'utf8'); } catch (e) { console.warn('保存桌面常驻偏好失败', e && e.message); } }
function applyShellPrefs(p) { try { app.setLoginItemSettings({ openAtLogin: !!p.autoStart }); } catch (e) { console.warn('应用开机自启失败', e && e.message); } }
function showMainWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show(); mainWindow.focus();
}
function setupDesktopShell() {
  const iconPath = path.join(__dirname, 'build', 'icon.ico');
  const prefs = shellPrefs();
  applyShellPrefs(prefs);
  if (fs.existsSync(iconPath) && !tray) {
    try {
      tray = new Tray(nativeImage.createFromPath(iconPath));
      tray.setToolTip('菜单 MenuApp');
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: '显示主窗口', click: () => showMainWindow() },
        { type: 'separator' },
        { label: '退出', click: () => { isQuitting = true; app.quit(); } }
      ]));
      tray.on('click', () => showMainWindow());
      tray.on('double-click', () => showMainWindow());
    } catch (_) { tray = null; }
  }
  const toggle = () => {
    if (!mainWindow) { createWindow(); return; }
    if (mainWindow.isVisible() && mainWindow.isFocused()) mainWindow.hide(); else showMainWindow();
  };
  try { globalShortcut.register('CommandOrControl+Alt+M', toggle); } catch (e) { console.warn('注册全局快捷键失败', e && e.message); }
}

function assetsDir() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'assets');
  return path.join(__dirname, '..', 'android', 'app', 'assets');
}
function userDataDir() { return app.getPath('userData'); }
function mediaRoot() { return path.join(userDataDir(), 'media'); }
function imagesDir() { return path.join(mediaRoot(), 'images'); }
function videosDir() { return path.join(mediaRoot(), 'videos'); }
function memosDefaultDir() { return path.join(userDataDir(), 'memos'); }
function downloadsDir() { return app.getPath('downloads'); }
function stateFilePath() { return path.join(userDataDir(), 'desktop-state.json'); }

function ensureDir(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { }
}
function loadDesktopState() {
  const applyState = (raw) => {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return false;
    desktopState = {
      folders: (obj.folders && typeof obj.folders === 'object') ? obj.folders : {},
      restoreTree: typeof obj.restoreTree === 'string' ? obj.restoreTree : '',
      locale: (obj.locale && typeof obj.locale === 'object') ? obj.locale : { saved: '', chosen: false, followSystem: false }
    };
    return true;
  };
  try {
    if (applyState(fs.readFileSync(stateFilePath(), 'utf8'))) return;
  } catch (_) { }
  // v3.127: 主配置文件损坏/半写时回退到上一次成功的 .bak，避免静默重置文件夹配置
  try { applyState(fs.readFileSync(stateFilePath() + '.bak', 'utf8')); } catch (_) { }
}
function saveDesktopState() {
  try {
    ensureDir(userDataDir());
    const fp = stateFilePath();
    // v3.127: 先备份当前有效文件，再原子替换（临时文件 + fsync + rename）
    try { if (fs.existsSync(fp)) fs.copyFileSync(fp, fp + '.bak'); } catch (_) { }
    atomicWriteFileSync(fp, JSON.stringify(desktopState, null, 2), 'utf8');
  } catch (_) { }
}
function ensureDirs() {
  [userDataDir(), mediaRoot(), imagesDir(), videosDir(), memosDefaultDir()].forEach(ensureDir);
}

function safeName(name, fallback = 'file') {
  let n = String(name == null ? '' : name).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '').trim();
  if (!n) n = fallback;
  if (n.length > 120) {
    const ext = path.extname(n).slice(0, 12);
    n = n.slice(0, 120 - ext.length) + ext;
  }
  return n;
}
function safeRelPath(rel, fallback = '') {
  const parts = String(rel == null ? '' : rel).replace(/\\/g, '/').split('/').filter(Boolean);
  if (!parts.length || parts.length > 8) return fallback;
  const cleaned = [];
  for (const part of parts) {
    if (part === '.' || part === '..') return fallback;
    const safe = safeName(part, '');
    if (!safe) return fallback;
    cleaned.push(safe);
  }
  return cleaned.join(path.sep);
}
function isInside(base, target) {
  const b = path.resolve(base);
  const t = path.resolve(target);
  return t === b || t.startsWith(b + path.sep);
}
function safeResolve(base, rel) {
  const safeRel = safeRelPath(rel, '');
  if (!safeRel) return '';
  const full = path.resolve(base, safeRel);
  return isInside(base, full) ? full : '';
}
function uniqueFile(dir, prefix, ext, originalBase) {
  ensureDir(dir);
  const safeExt = String(ext || '').toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 12) || '.bin';
  let base = originalBase ? safeName(originalBase).replace(/\.[^.]+$/, '') : prefix;
  if (!base) base = prefix;
  let name = base + safeExt;
  if (fs.existsSync(path.join(dir, name))) {
    const stamp = Date.now().toString(36) + '_' + crypto.randomBytes(3).toString('hex');
    name = base + '_' + stamp + safeExt;
  }
  return path.join(dir, name);
}
function encodeMediaRel(rel) {
  return String(rel).replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/');
}
function originMediaUrl(rel) {
  return localOrigin + '/media/' + encodeMediaRel(rel);
}
function imageUrlFromRel(rel) {
  return localOrigin + '/media/images/' + encodeMediaRel(String(rel).replace(/\\/g, '/'));
}
function parseDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const m = /^data:([^;,]*)(;base64)?,([\s\S]*)$/.exec(dataUrl);
  if (!m) return null;
  const isBase64 = !!m[2];
  try {
    const buf = isBase64 ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8');
    return { buf, mime: m[1] || 'application/octet-stream' };
  } catch (_) { return null; }
}
function mimeToExt(mime, fallback = '.jpg') {
  const m = String(mime || '').toLowerCase();
  if (m.includes('png')) return '.png';
  if (m.includes('webp')) return '.webp';
  if (m.includes('gif')) return '.gif';
  if (m.includes('jpeg') || m.includes('jpg')) return '.jpg';
  if (m.includes('mp4')) return '.mp4';
  if (m.includes('webm')) return '.webm';
  if (m.includes('quicktime')) return '.mov';
  if (m.includes('pdf')) return '.pdf';
  if (m.includes('json')) return '.json';
  if (m.includes('plain')) return '.txt';
  return fallback;
}
function imageRelFromUrl(url) {
  const u = new URL(String(url), localOrigin);
  const p = decodeURIComponent(u.pathname || '');
  if (!p.startsWith('/media/images/')) throw new Error('不是应用内图片地址');
  const rel = p.slice('/media/images/'.length);
  if (!rel) throw new Error('图片地址为空');
  return rel;
}
function resolveMediaFromUrl(url) {
  try {
    const u = new URL(String(url), localOrigin);
    const p = decodeURIComponent(u.pathname || '');
    if (p.startsWith('/media/images/')) return safeResolve(imagesDir(), p.slice('/media/images/'.length));
    if (p.startsWith('/media/videos/')) return safeResolve(videosDir(), p.slice('/media/videos/'.length));
    if (p.startsWith('/media/')) return safeResolve(mediaRoot(), p.slice('/media/'.length));
  } catch (_) { }
  return '';
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.bmp': 'image/bmp',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska',
  '.pdf': 'application/pdf', '.zip': 'application/zip', '.epub': 'application/epub+zip'
};
function mimeFor(file) { return MIME_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream'; }

function ensureDesktopThumb(src) {
  try {
    const ext = path.extname(src).toLowerCase();
    if (ext !== '.jpg' && ext !== '.jpeg' && ext !== '.png' && ext !== '.webp' && ext !== '.bmp') return '';
    const st = fs.statSync(src);
    if (!st.isFile() || st.size <= 48 * 1024) return '';
    const dir = path.join(mediaRoot(), '.thumbs');
    if (!fs.existsSync(dir) && !fs.mkdirSync(dir, { recursive: true })) return '';
    const key = path.basename(src) + '|' + st.size + '|' + st.mtimeMs;
    const dest = path.join(dir, crypto.createHash('sha256').update(key).digest('hex').slice(0, 24) + '.jpg');
    if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return dest;
    const img = nativeImage.createFromPath(src);
    if (!img || img.isEmpty()) return '';
    const sz = img.getSize();
    const maxDim = Math.max(sz.width || 0, sz.height || 0);
    if (maxDim <= 480) return '';
    const scale = maxDim > 360 ? 360 / maxDim : 1;
    const out = maxDim > 360 ? img.resize({ width: Math.max(1, Math.round(sz.width * scale)), height: Math.max(1, Math.round(sz.height * scale)), quality: 'good' }) : img;
    const jpg = out.toJPEG(72);
    if (!jpg || !jpg.length) return '';
    const part = dest + '.part';
    fs.writeFileSync(part, jpg);
    try { fs.renameSync(part, dest); } catch (_) { try { fs.unlinkSync(part); } catch (_) { } return fs.existsSync(dest) ? dest : ''; }
    return dest;
  } catch (_) { return ''; }
}

function serveFile(file, req, res, cacheable) {
  let stat;
  try { stat = fs.statSync(file); } catch (_) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found'); return; }
  if (!stat.isFile()) { res.writeHead(404); res.end('Not found'); return; }
  const type = mimeFor(file);
  const headers = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': cacheable ? 'no-cache' : 'no-store',
    'X-Content-Type-Options': 'nosniff'
  };
  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
    if (!m) { res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }); res.end(); return; }
    let start = m[1] === '' ? null : Number(m[1]);
    let end = m[2] === '' ? null : Number(m[2]);
    if (start === null && end !== null) { start = Math.max(0, stat.size - end); end = stat.size - 1; }
    if (start === null) start = 0;
    if (end === null || end >= stat.size) end = stat.size - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= stat.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }); res.end(); return;
    }
    res.writeHead(206, Object.assign({}, headers, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Content-Length': end - start + 1
    }));
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, Object.assign({}, headers, { 'Content-Length': stat.size }));
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(file).pipe(res);
}

function createLocalServer() {
  server = http.createServer((req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
      const u = new URL(req.url, 'http://127.0.0.1');
      let pathname;
      try { pathname = decodeURIComponent(u.pathname || '/'); } catch (_) { res.writeHead(400); res.end(); return; }
      if (pathname.startsWith('/media/')) {
        const file = safeResolve(mediaRoot(), pathname.slice('/media/'.length));
        if (!file) { res.writeHead(403); res.end('Forbidden'); return; }
        if (u.searchParams.get('thumb') === '1') {
          const thumb = ensureDesktopThumb(file);
          if (thumb) { serveFile(thumb, req, res, true); return; }
        }
        serveFile(file, req, res, false);
        return;
      }
      if (pathname === '/' || pathname === '') pathname = '/index.html';
      const file = safeResolve(assetsDir(), pathname.replace(/^\/+/, ''));
      if (!file) { res.writeHead(403); res.end('Forbidden'); return; }
      serveFile(file, req, res, true);
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Server error');
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      localOrigin = 'http://127.0.0.1:' + port;
      resolve(port);
    });
  });
}

function memoryInfo() {
  let storageFree = 0;
  try { const st = fs.statfsSync(userDataDir()); storageFree = Number(st.bavail) * Number(st.bsize); } catch (_) { }
  const mem = process.memoryUsage();
  return {
    ok: true,
    used: os.totalmem() - os.freemem(),
    avail: os.freemem(),
    pss: mem.rss,
    cache: 0,
    storageFree,
    heapUsed: mem.heapUsed,
    heapMax: mem.heapTotal
  };
}
function videoStorageInfo() {
  const dir = mediaRoot();
  ensureDir(dir);
  let free = 0, total = 0;
  try { const st = fs.statfsSync(dir); free = Number(st.bavail) * Number(st.bsize); total = Number(st.blocks) * Number(st.bsize); } catch (_) { }
  return { ok: true, free, total, dir };
}

const DESKTOP_STORAGE_FOLDER_KINDS = ['backup','export','video','image','memo','download','books','music','font','body','restore'];
const DESKTOP_STORAGE_EXT_GROUPS = {
  images: new Set(['.jpg','.jpeg','.png','.webp','.gif','.bmp','.avif','.svg','.heic']),
  videos: new Set(['.mp4','.mov','.mkv','.avi','.webm','.m4v','.3gp','.ts','.flv']),
  audio: new Set(['.mp3','.wav','.flac','.aac','.ogg','.m4a','.opus','.wma']),
  fonts: new Set(['.ttf','.otf','.woff','.woff2']),
  books: new Set(['.pdf','.epub','.mobi','.azw3']),
  documents: new Set(['.doc','.docx','.xls','.xlsx','.ppt','.pptx','.txt','.md','.csv','.json','.rtf','.odt'])
};
/* v3.130: 扩展名 → 分类预计算为 Map，扫描 20 万文件时不再每个文件遍历 6 个 Set。 */
const DESKTOP_STORAGE_EXT_MAP = (function () {
  const m = new Map();
  for (const key of Object.keys(DESKTOP_STORAGE_EXT_GROUPS)) {
    for (const ext of DESKTOP_STORAGE_EXT_GROUPS[key]) m.set(ext, key);
  }
  return m;
})();
function classifyDesktopStorageRel(rel) {
  const r = String(rel || '').replace(/\\/g, '/').toLowerCase();
  if (r.startsWith('images/')) return 'images';
  if (r.startsWith('videos/')) return 'videos';
  if (r.startsWith('pdfbooks/')) return 'books';
  if (r.startsWith('fonts/')) return 'fonts';
  if (r.startsWith('imported-music/')) return 'audio';
  if (r.startsWith('migrated-folders/')) return 'migrated';
  const ext = path.extname(r);
  return (ext && DESKTOP_STORAGE_EXT_MAP.get(ext)) || 'other';
}
/* v3.127: 统一路径归一化（Windows 不区分大小写；已存在路径解析符号链接/实际大小写），
   用于自定义文件夹与媒体/备忘/其他自定义文件夹的重叠判定，避免同一文件被重复统计。 */
function desktopPlainPathKey(p) {
  let s = path.resolve(String(p || ''));
  if (path.sep === '\\') s = s.toLowerCase();
  if (s.length > 1 && !/^[a-zA-Z]:\\$/.test(s)) s = s.replace(/[\\/]+$/, '');
  return s;
}
function desktopPathKey(p) {
  let s = path.resolve(String(p || ''));
  try { s = (fs.realpathSync.native || fs.realpathSync)(s); } catch (_) { }
  if (path.sep === '\\') s = s.toLowerCase();
  if (s.length > 1 && !/^[a-zA-Z]:\\$/.test(s)) s = s.replace(/[\\/]+$/, '');
  return s;
}
function desktopPathInside(baseKey, targetKey) {
  if (targetKey === baseKey) return true;
  return targetKey.startsWith(baseKey + path.sep);
}
/* 规划扫描目标：按顺序接受目录；已被更早目录覆盖的子目录跳过，
   若新目录是已接受目录的父目录，则扫描时排除这些子目录（其余文件仍计入当前类别）。 */
function desktopStorageScanPlan() {
  const accepted = [];
  const plan = [];
  const consider = (rawPath, fixedKey) => {
    if (!rawPath) return;
    let root;
    try { root = path.resolve(String(rawPath)); } catch (_) { return; }
    let st;
    try { st = fs.statSync(root); } catch (_) { return; }
    if (!st.isDirectory()) return;
    try { root = (fs.realpathSync.native || fs.realpathSync)(root); } catch (_) { }
    const key = desktopPathKey(root);
    for (const a of accepted) {
      if (desktopPathInside(a.key, key)) return; // 同一目录或已被先扫描的目录包含
    }
    const excludeKeys = accepted.filter(a => desktopPathInside(key, a.key)).map(a => a.key);
    accepted.push({ key });
    plan.push({ root, fixedKey, excludeKeys });
  };
  consider(mediaRoot(), null);
  consider(memosDefaultDir(), 'memos');
  const folders = (desktopState && desktopState.folders) || {};
  for (const kind of DESKTOP_STORAGE_FOLDER_KINDS) {
    if (folders[kind]) consider(folders[kind], 'folder:' + kind);
  }
  return plan;
}
function scanDesktopStorageDir(rootDir, buckets, budget, fixedKey, excludeKeys) {
  const walk = (dir, relPrefix, depth) => {
    if (budget.left <= 0 || budget.entries <= 0) { budget.truncated = true; return; }
    if (depth > 24) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const ent of entries) {
      if (budget.entries <= 0) { budget.truncated = true; return; }
      budget.entries--;
      const full = path.join(dir, ent.name);
      const rel = relPrefix ? relPrefix + '/' + ent.name : ent.name;
      if (ent.isDirectory()) {
        if (excludeKeys && excludeKeys.length) {
          const childKey = desktopPlainPathKey(full);
          if (excludeKeys.some(k => desktopPathInside(k, childKey))) continue;
        }
        walk(full, rel, depth + 1);
        continue;
      }
      if (!ent.isFile()) continue;
      if (budget.left <= 0) { budget.truncated = true; return; }
      budget.left--;
      let size = 0;
      try { size = Number(fs.statSync(full).size) || 0; } catch (_) { size = 0; }
      const key = fixedKey || classifyDesktopStorageRel(rel);
      let b = buckets.get(key);
      if (!b) { b = { key, files: 0, bytes: 0 }; buckets.set(key, b); }
      b.files++;
      b.bytes += Math.max(0, size);
    }
  };
  walk(rootDir, '', 0);
}
function desktopStorageCapacity(plan) {
  let total = 0, free = 0;
  let statDir = userDataDir();
  if (plan && plan.length) statDir = plan[0].root; // 以媒体目录所在磁盘为准（媒体可能不在系统盘）
  try {
    const st = fs.statfsSync(statDir);
    total = Number(st.blocks) * Number(st.bsize);
    free = Number(st.bavail) * Number(st.bsize);
  } catch (_) { }
  return { total, free };
}
function desktopStorageBreakdownFromBuckets(buckets, budget, plan) {
  const cap = desktopStorageCapacity(plan);
  const categories = Array.from(buckets.values()).filter(c => c.files > 0);
  return { ok: true, source: 'desktop', total: cap.total, free: cap.free, truncated: !!budget.truncated, categories };
}
function storageBreakdownInfo() {
  const buckets = new Map();
  const budget = { left: 200000, entries: 400000, truncated: false };
  const plan = desktopStorageScanPlan();
  for (const t of plan) {
    try { scanDesktopStorageDir(t.root, buckets, budget, t.fixedKey, t.excludeKeys); } catch (_) { }
    if (budget.left <= 0 || budget.entries <= 0) break;
  }
  return desktopStorageBreakdownFromBuckets(buckets, budget, plan);
}
/* v3.127: 异步扫描（opendir 流式读取 + 每 256 项让出事件循环），不阻塞主进程/界面；
   支持取消（新请求或前端刷新会递增序号，旧扫描尽快停止）。 */
/* v3.130: 文件大小改用异步 fs.promises.stat 并每 64 个一批并发（此前每个文件 fs.statSync 同步阻塞主进程）；
   取消时立即返回 false；目录项/文件预算与排除规则与同步版保持一致。 */
async function scanDesktopStorageDirAsync(rootDir, buckets, budget, fixedKey, excludeKeys, isCancelled) {
  const STAT_BATCH = 64;
  const stack = [{ dir: rootDir, relPrefix: '', depth: 0 }];
  let ops = 0;
  const pending = [];
  const yieldNow = () => new Promise(resolve => {
    if (typeof setImmediate === 'function') setImmediate(resolve);
    else if (typeof setTimeout === 'function') setTimeout(resolve, 0);
    else Promise.resolve().then(resolve);
  });
  const flushPending = async () => {
    if (!pending.length) return true;
    const batch = pending.splice(0, pending.length);
    for (let i = 0; i < batch.length; i += STAT_BATCH) {
      if (isCancelled && isCancelled()) return false;
      const chunk = batch.slice(i, i + STAT_BATCH);
      const sizes = await Promise.all(chunk.map(it => fs.promises.stat(it.full).then(st => Number(st.size) || 0, () => 0)));
      if (isCancelled && isCancelled()) return false;
      for (let j = 0; j < chunk.length; j++) {
        const it = chunk[j];
        let b = buckets.get(it.key);
        if (!b) { b = { key: it.key, files: 0, bytes: 0 }; buckets.set(it.key, b); }
        b.files++;
        b.bytes += Math.max(0, sizes[j]);
      }
    }
    return true;
  };
  let stopScan = false;
  while (stack.length && !stopScan) {
    if (isCancelled && isCancelled()) return false;
    if (budget.left <= 0 || budget.entries <= 0) { budget.truncated = true; break; }
    const cur = stack.pop();
    let handle = null;
    try { handle = await fs.promises.opendir(cur.dir); } catch (_) { continue; }
    try {
      for await (const ent of handle) {
        if (isCancelled && isCancelled()) return false;
        if (budget.entries <= 0) { budget.truncated = true; stopScan = true; break; }
        budget.entries--;
        const full = path.join(cur.dir, ent.name);
        const rel = cur.relPrefix ? cur.relPrefix + '/' + ent.name : ent.name;
        if (ent.isDirectory()) {
          if (cur.depth + 1 > 24) continue;
          if (excludeKeys && excludeKeys.length) {
            const childKey = desktopPlainPathKey(full);
            if (excludeKeys.some(k => desktopPathInside(k, childKey))) continue;
          }
          stack.push({ dir: full, relPrefix: rel, depth: cur.depth + 1 });
        } else if (ent.isFile()) {
          if (budget.left <= 0) { budget.truncated = true; stopScan = true; break; }
          budget.left--;
          pending.push({ full, key: fixedKey || classifyDesktopStorageRel(rel) });
          if (pending.length >= STAT_BATCH) {
            if (!(await flushPending())) return false;
            ops = 0;
          }
        }
        if ((++ops & 255) === 0) await yieldNow();
      }
    } finally {
      try { if (handle) await handle.close(); } catch (_) { }
    }
  }
  if (isCancelled && isCancelled()) return false;
  if (!(await flushPending())) return false;
  return true;
}
async function storageBreakdownInfoAsync(isCancelled) {
  const buckets = new Map();
  const budget = { left: 200000, entries: 400000, truncated: false };
  const plan = desktopStorageScanPlan();
  for (const t of plan) {
    if (isCancelled && isCancelled()) return null;
    try {
      const done = await scanDesktopStorageDirAsync(t.root, buckets, budget, t.fixedKey, t.excludeKeys, isCancelled);
      if (!done) return null;
    } catch (_) { }
    if (budget.left <= 0 || budget.entries <= 0) break;
  }
  if (isCancelled && isCancelled()) return null;
  const result = desktopStorageBreakdownFromBuckets(buckets, budget, plan);
  result.scannedAt = Date.now();
  return result;
}
let desktopStorageScanSeq = 0;
async function startDesktopStorageBreakdown(requestId) {
  const seq = ++desktopStorageScanSeq;
  const rid = requestId ? String(requestId) : '';
  try {
    const info = await storageBreakdownInfoAsync(() => seq !== desktopStorageScanSeq);
    if (!info || seq !== desktopStorageScanSeq) return;
    if (rid) info.requestId = rid;
    notifyJs('onStorageBreakdown', [JSON.stringify(info)]);
  } catch (e) {
    if (seq === desktopStorageScanSeq) {
      const out = { ok: false, source: 'desktop', message: String((e && e.message) || e) };
      if (rid) out.requestId = rid;
      try { notifyJs('onStorageBreakdown', [JSON.stringify(out)]); } catch (_) { }
    }
  }
}
function hardwareInfo() {
  const cpus = os.cpus() || [];
  const mem = process.memoryUsage();
  let storageFree = 0, storageTotal = 0;
  try { const st = fs.statfsSync(userDataDir()); storageFree = Number(st.bavail) * Number(st.bsize); storageTotal = Number(st.blocks) * Number(st.bsize); } catch (_) { }
  let screenW = 0, screenH = 0, scale = 1;
  try { const d = screen.getPrimaryDisplay(); screenW = d.size.width; screenH = d.size.height; scale = d.scaleFactor || 1; } catch (_) { }
  const osName = process.platform === 'win32'
    ? 'Windows ' + (os.release().split('.')[0] === '10' ? (Number(os.release().split('.')[2] || 0) >= 22000 ? '11' : '10') : os.release())
    : (os.type() + ' ' + os.release());
  const cpu = (cpus[0] && cpus[0].model) ? cpus[0].model.trim() : process.arch;
  return {
    ok: true,
    manufacturer: 'PC',
    brand: osName,
    model: process.arch + ' PC',
    system: osName + ' (' + process.arch + ')',
    android: '',
    sdk: '',
    patch: '',
    abi: process.arch,
    cores: cpus.length || 1,
    cpu,
    ramTotal: os.totalmem(),
    ramAvail: os.freemem(),
    storageFree,
    storageTotal,
    screenW,
    screenH,
    densityDpi: Math.round(96 * scale),
    webview: 'Electron ' + process.versions.electron,
    appVersion: APP_VERSION + ' (' + VERSION_CODE + ') Desktop',
    pss: mem.rss,
    heapUsed: mem.heapUsed,
    heapMax: mem.heapTotal
  };
}
function localeState() {
  const sys = [app.getLocale ? app.getLocale() : 'zh-CN'];
  if (!sys.includes('zh-CN')) sys.push('zh-CN');
  const loc = desktopState.locale || {};
  return {
    saved: loc.saved || '',
    chosen: !!loc.chosen,
    followSystem: !!loc.followSystem,
    system: sys
  };
}

function notifyJs(name, args) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    // v3.143 contextIsolation+sandbox 后 preload 与页面隔离，回调必须在页面主世界执行
    const payload = JSON.stringify({ n: String(name || ''), a: Array.isArray(args) ? args : [] });
    mainWindow.webContents.executeJavaScript(
      `(function(){var p=${payload};try{if(typeof window[p.n]==='function')window[p.n].apply(window,p.a);}catch(e){console.error('native callback failed',e);}})();`,
      true
    ).catch(() => { });
  } catch (_) { }
}

/* ===================== Data migration ZIP (desktop) ===================== */
const MIGRATION_FORMAT = 'MENU_MIGRATION_ARCHIVE';
const MIGRATION_FOLDER_KINDS = ['backup', 'export', 'video', 'image', 'memo', 'download', 'books', 'music', 'font', 'body', 'restore'];
const migrationSessions = new Map();

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32Update(value, buf) {
  if (typeof zlib.crc32 === 'function') {
    try { return zlib.crc32(buf, value || 0) >>> 0; } catch (_) { }
  }
  let c = ((value || 0) ^ 0xFFFFFFFF) >>> 0;
  for (let i = 0; i < buf.length; i++) c = CRC32_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function dosTimeDay(date) {
  const d = date instanceof Date && !isNaN(date.getTime()) ? date : new Date();
  const year = Math.max(1980, d.getFullYear());
  const time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((Math.floor(d.getSeconds() / 2)) & 31);
  const day = (((year - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
  return { time, day };
}
function isMigrationArchiveName(name) {
  const n = String(name || '');
  return /^菜单数据迁移_.*\.zip$/i.test(n) || /^menu-migration-.*\.zip$/i.test(n) || /\.(tmp|part)$/i.test(n);
}
function desktopCustomFolder(kind) {
  if (kind === 'restore') return desktopState.restoreTree || '';
  return (desktopState.folders && desktopState.folders[kind]) || '';
}
function listDiskFilesRecursive(rootDir, opts = {}) {
  const out = [];
  if (!rootDir) return out;
  try { if (!fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory()) return out; } catch (_) { return out; }
  const stack = [{ dir: rootDir, rel: '' }];
  while (stack.length) {
    const cur = stack.pop();
    let ents = [];
    try { ents = fs.readdirSync(cur.dir, { withFileTypes: true }); }
    catch (e) { if (opts.onSkip) opts.onSkip(cur.rel || '.', '无法读取目录: ' + (e.message || e)); continue; }
    ents.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    for (const ent of ents) {
      const rel = cur.rel ? cur.rel + '/' + ent.name : ent.name;
      if (opts.shouldSkip && opts.shouldSkip(rel, ent)) continue;
      const full = path.join(cur.dir, ent.name);
      let st = null;
      try { st = fs.lstatSync(full); } catch (_) { continue; }
      if (st.isSymbolicLink()) { if (opts.onSkip) opts.onSkip(rel, '符号链接不打包'); continue; }
      if (st.isDirectory()) {
        if (rel.split('/').length >= 8) { if (opts.onSkip) opts.onSkip(rel, '目录层级超过 8 层'); continue; }
        stack.push({ dir: full, rel });
        continue;
      }
      if (!st.isFile()) continue;
      out.push({ full, rel, size: st.size, mtime: st.mtime });
    }
  }
  out.sort((a, b) => a.rel.localeCompare(b.rel));
  return out;
}
function buildDesktopMigrationPlan() {
  const files = [];
  const skipped = [];
  const folders = [];
  const MAX_FILES = 50000;
  const MAX_TOTAL_RAW = 120 * 1024 * 1024 * 1024;
  const MAX_FILE = 100 * 1024 * 1024 * 1024;
  let totalRaw = 0, skippedCount = 0;
  let mediaFiles = 0, memoFiles = 0, folderFiles = 0;
  const addSkip = (p, reason) => { skippedCount++; if (skipped.length < 300) skipped.push({ path: String(p).slice(0, 200), reason: String(reason) }); };
  const addEntry = (entry, displayPath) => {
    if (files.length >= MAX_FILES) { addSkip(displayPath, '文件数量超过 ' + MAX_FILES + ' 个'); return false; }
    if (entry.size > MAX_FILE) { addSkip(displayPath, '单文件超过 100GB 上限'); return false; }
    if (totalRaw + entry.size > MAX_TOTAL_RAW) { addSkip(displayPath, '打包总大小超过 120GB 上限'); return false; }
    totalRaw += entry.size;
    files.push(entry);
    return true;
  };
  const mediaList = listDiskFilesRecursive(mediaRoot(), { onSkip: (rel, why) => addSkip('应用媒体/' + rel, why) });
  for (const f of mediaList) {
    if (isMigrationArchiveName(path.basename(f.full))) continue;
    if (addEntry({ archivePath: 'files/media/' + f.rel, full: f.full, size: f.size, mtime: f.mtime }, '应用媒体/' + f.rel)) mediaFiles++;
  }
  const memoList = listDiskFilesRecursive(memosDefaultDir(), { onSkip: (rel, why) => addSkip('默认备忘录/' + rel, why) });
  for (const f of memoList) {
    if (addEntry({ archivePath: 'files/memos/' + f.rel, full: f.full, size: f.size, mtime: f.mtime }, '默认备忘录/' + f.rel)) memoFiles++;
  }
  const coveredRoots = [path.resolve(mediaRoot()), path.resolve(memosDefaultDir())];
  const inCovered = p => { const r = path.resolve(p); return coveredRoots.some(base => r === base || r.startsWith(base + path.sep)); };
  for (const kind of MIGRATION_FOLDER_KINDS) {
    const root = desktopCustomFolder(kind);
    if (!root) continue;
    const info = { kind, name: path.basename(root) || kind, files: 0, bytes: 0, truncated: false, error: '' };
    let exists = false;
    try { exists = fs.existsSync(root) && fs.statSync(root).isDirectory(); } catch (_) { }
    if (!exists) { info.error = '文件夹不存在或不可读取'; folders.push(info); continue; }
    if (inCovered(root)) { info.note = '已包含在应用媒体/默认备忘录目录中'; folders.push(info); continue; }
    const list = listDiskFilesRecursive(root, {
      shouldSkip: (rel, ent) => isMigrationArchiveName(ent.name),
      onSkip: (rel, why) => { info.truncated = true; addSkip(info.name + '/' + rel, why); }
    });
    for (const f of list) {
      const before = skippedCount;
      if (addEntry({ archivePath: 'files/folders/' + kind + '/' + f.rel, full: f.full, size: f.size, mtime: f.mtime, folderKind: kind }, info.name + '/' + f.rel)) {
        info.files++; info.bytes += f.size; folderFiles++;
      } else { info.truncated = true; }
      if (skippedCount > before) { /* recorded by addEntry */ }
    }
    folders.push(info);
  }
  return {
    files, folders, skipped, skippedCount,
    counts: { mediaFiles, memoFiles, folderFiles, totalFiles: files.length, totalBytes: totalRaw }
  };
}
/* v3.125：流式 ZIP64 写入（支持 >4GB 单文件与 >4GB 总大小的迁移包；小文件仍写经典 ZIP 头，
   由数据描述符记录大小；文件条目默认使用 STORED 直写避免对 100GB 视频重复压缩消耗 CPU）。
   所有条目都带 UTF-8 标志位；中央目录/结尾在偏移或大小超过 32 位时自动写 ZIP64 记录。 */
const ZIP64_LIMIT = 0xFFFFFFFF;
function zipExtraZip64(usize, csize, localOffset) {
  const extra = Buffer.alloc(28);
  extra.writeUInt16LE(0x0001, 0); extra.writeUInt16LE(24, 2);
  extra.writeBigUInt64LE(BigInt(usize), 4);
  extra.writeBigUInt64LE(BigInt(csize), 12);
  extra.writeBigUInt64LE(BigInt(localOffset), 20);
  return extra;
}
function zipLocalHeader(nameBuf, flags, method, crc, csize, usize, time, day, zip64) {
  const h = Buffer.alloc(30);
  const extraLen = zip64 ? 20 : 0;
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(zip64 ? 45 : 20, 4);
  h.writeUInt16LE((flags | 0x0800) & 0xFFFF, 6); h.writeUInt16LE(method, 8);
  h.writeUInt16LE(time, 10); h.writeUInt16LE(day, 12); h.writeUInt32LE(crc >>> 0, 14);
  if (zip64) { h.writeUInt32LE(ZIP64_LIMIT, 18); h.writeUInt32LE(ZIP64_LIMIT, 22); }
  else { h.writeUInt32LE(csize >>> 0, 18); h.writeUInt32LE(usize >>> 0, 22); }
  h.writeUInt16LE(nameBuf.length, 26); h.writeUInt16LE(extraLen, 28);
  if (!zip64) return Buffer.concat([h, nameBuf]);
  const extra = Buffer.alloc(20);
  extra.writeUInt16LE(0x0001, 0); extra.writeUInt16LE(16, 2);
  return Buffer.concat([h, nameBuf, extra]);
}
function zipCentralHeader(nameBuf, flags, method, crc, csize, usize, time, day, localOffset) {
  const need64 = usize >= ZIP64_LIMIT || csize >= ZIP64_LIMIT || localOffset >= ZIP64_LIMIT;
  const h = Buffer.alloc(46);
  h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(need64 ? 0x002d : 0x0014, 4); h.writeUInt16LE(need64 ? 45 : 20, 6);
  h.writeUInt16LE((flags | 0x0800) & 0xFFFF, 8);
  h.writeUInt16LE(method, 10); h.writeUInt16LE(time, 12); h.writeUInt16LE(day, 14); h.writeUInt32LE(crc >>> 0, 16);
  if (need64) { h.writeUInt32LE(ZIP64_LIMIT, 20); h.writeUInt32LE(ZIP64_LIMIT, 24); h.writeUInt32LE(ZIP64_LIMIT, 42); }
  else { h.writeUInt32LE(csize >>> 0, 20); h.writeUInt32LE(usize >>> 0, 24); h.writeUInt32LE(localOffset >>> 0, 42); }
  h.writeUInt16LE(nameBuf.length, 28);
  h.writeUInt16LE(need64 ? 28 : 0, 30); h.writeUInt16LE(0, 32); h.writeUInt16LE(0, 34); h.writeUInt16LE(0, 36);
  h.writeUInt32LE(0, 38);
  if (!need64) return Buffer.concat([h, nameBuf]);
  return Buffer.concat([h, nameBuf, zipExtraZip64(usize, csize, localOffset)]);
}
function writeZipBufferEntry(zw, name, buf, mtime) {
  const nameBuf = Buffer.from(name, 'utf8');
  const dt = dosTimeDay(mtime);
  const compressed = zlib.deflateRawSync(buf, { level: 6 });
  const crc = crc32Update(0, buf) >>> 0;
  const localOffset = zw.offset;
  zw.write(zipLocalHeader(nameBuf, 0x0800, 8, crc, compressed.length, buf.length, dt.time, dt.day, false));
  zw.write(compressed);
  zw.central.push(zipCentralHeader(nameBuf, 0x0800, 8, crc, compressed.length, buf.length, dt.time, dt.day, localOffset));
  zw.entries++;
  return { size: buf.length, compressed: compressed.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
}
async function writeZipFileEntry(zw, name, filePath, mtime, expectedSize) {
  const nameBuf = Buffer.from(name, 'utf8');
  const dt = dosTimeDay(mtime || new Date());
  const localOffset = zw.offset;
  const zip64 = expectedSize == null || expectedSize >= ZIP64_LIMIT || localOffset >= ZIP64_LIMIT;
  const method = (expectedSize != null && expectedSize <= 8 * 1024 * 1024) ? 8 : 0;
  zw.write(zipLocalHeader(nameBuf, 0x0808, method, 0, 0, 0, dt.time, dt.day, zip64));
  let crc = 0, rawSize = 0, compSize = 0;
  const hash = crypto.createHash('sha256');
  return await new Promise((resolve, reject) => {
    let settled = false;
    let deflate = null;
    const fail = e => { if (settled) return; settled = true; try { rs && rs.destroy(); } catch (_) { } try { deflate && deflate.destroy(); } catch (_) { } reject(e); };
    const rs = fs.createReadStream(filePath, { highWaterMark: 1024 * 1024 });
    const finish = () => {
      if (settled) return;
      try {
        if (expectedSize != null && rawSize !== expectedSize) throw new Error('读取文件大小发生变化: ' + name);
        if (!zip64 && (rawSize >= ZIP64_LIMIT || compSize >= ZIP64_LIMIT)) throw new Error('文件在打包过程中增长超过 4GB，请重新打包: ' + name);
        const desc = Buffer.alloc(zip64 ? 24 : 16);
        desc.writeUInt32LE(0x08074b50, 0); desc.writeUInt32LE(crc >>> 0, 4);
        if (zip64) { desc.writeBigUInt64LE(BigInt(compSize), 8); desc.writeBigUInt64LE(BigInt(rawSize), 16); }
        else { desc.writeUInt32LE(compSize >>> 0, 8); desc.writeUInt32LE(rawSize >>> 0, 12); }
        zw.write(desc);
        zw.central.push(zipCentralHeader(nameBuf, 0x0808, method, crc >>> 0, compSize, rawSize, dt.time, dt.day, localOffset));
        zw.entries++;
        settled = true;
        resolve({ size: rawSize, compressed: compSize, sha256: hash.digest('hex') });
      } catch (e) { fail(e); }
    };
    rs.on('error', fail);
    rs.on('data', chunk => {
      try { hash.update(chunk); crc = crc32Update(crc, chunk); rawSize += chunk.length; }
      catch (e) { return fail(e); }
      if (method === 0) {
        try { zw.write(chunk); compSize += chunk.length; }
        catch (e) { fail(e); }
      }
    });
    if (method === 8) {
      deflate = zlib.createDeflateRaw({ level: 6 });
      deflate.on('error', fail);
      deflate.on('data', chunk => { try { zw.write(chunk); compSize += chunk.length; } catch (e) { fail(e); } });
      deflate.on('end', finish);
      rs.pipe(deflate);
    } else {
      rs.on('end', finish);
    }
  });
}
async function writeMigrationZip(zipPath, backupJson, plan, meta, backupData, archiveName, onProgress) {
  const fd = fs.openSync(zipPath, 'w');
  const zw = { fd, offset: 0, central: [], entries: 0 };
  zw.write = buf => { if (!buf || !buf.length) return; fs.writeSync(fd, buf, 0, buf.length); zw.offset += buf.length; };
  try {
    const backupBuf = Buffer.from(backupJson, 'utf8');
    const backupInfo = writeZipBufferEntry(zw, 'backup.json', backupBuf, new Date());
    const fileList = [];
    const totalBytes = plan.files.reduce((s, f) => s + (Number(f.size) || 0), 0);
    let doneBytes = 0, lastEmit = 0;
    if (typeof onProgress === 'function') { try { onProgress(0, totalBytes, '准备写入…'); } catch (_) { } }
    for (const f of plan.files) {
      const info = await writeZipFileEntry(zw, f.archivePath, f.full, f.mtime, f.size);
      fileList.push({ path: f.archivePath, size: info.size, sha256: info.sha256 });
      doneBytes += info.size;
      const now = Date.now();
      if (typeof onProgress === 'function' && (now - lastEmit >= 400 || doneBytes === totalBytes)) {
        lastEmit = now;
        try { onProgress(doneBytes, totalBytes, f.archivePath); } catch (_) { }
      }
    }
    const manifest = {
      magic: MIGRATION_FORMAT,
      formatVersion: 1,
      app: 'MenuApp',
      appVersion: APP_VERSION,
      versionCode: VERSION_CODE,
      platform: 'desktop',
      exportedAt: new Date().toISOString(),
      archiveName: archiveName || path.basename(zipPath),
      backupFile: 'backup.json',
      backup: { path: 'backup.json', size: backupInfo.size, sha256: backupInfo.sha256 },
      counts: plan.counts,
      folders: plan.folders,
      skippedCount: plan.skippedCount,
      skipped: plan.skipped,
      files: fileList
    };
    writeZipBufferEntry(zw, 'manifest.json', Buffer.from(JSON.stringify(manifest), 'utf8'), new Date());
    const cdOffset = zw.offset;
    for (const c of zw.central) zw.write(c);
    const cdSize = zw.offset - cdOffset;
    const needZip64Eocd = zw.entries >= 0xFFFF || cdSize >= ZIP64_LIMIT || cdOffset >= ZIP64_LIMIT;
    if (needZip64Eocd) {
      const z64Offset = zw.offset;
      const rec = Buffer.alloc(56);
      rec.writeUInt32LE(0x06064b50, 0); rec.writeBigUInt64LE(44n, 4);
      rec.writeUInt16LE(0x002d, 12); rec.writeUInt16LE(45, 14);
      rec.writeUInt32LE(0, 16); rec.writeUInt32LE(0, 20);
      rec.writeBigUInt64LE(BigInt(zw.entries), 24); rec.writeBigUInt64LE(BigInt(zw.entries), 32);
      rec.writeBigUInt64LE(BigInt(cdSize), 40); rec.writeBigUInt64LE(BigInt(cdOffset), 48);
      zw.write(rec);
      const loc = Buffer.alloc(20);
      loc.writeUInt32LE(0x07064b50, 0); loc.writeUInt32LE(0, 4);
      loc.writeBigUInt64LE(BigInt(z64Offset), 8); loc.writeUInt32LE(1, 16);
      zw.write(loc);
    }
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(0, 4); eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(needZip64Eocd ? 0xFFFF : (zw.entries & 0xFFFF), 8);
    eocd.writeUInt16LE(needZip64Eocd ? 0xFFFF : (zw.entries & 0xFFFF), 10);
    eocd.writeUInt32LE(cdSize >= ZIP64_LIMIT ? ZIP64_LIMIT : (cdSize >>> 0), 12);
    eocd.writeUInt32LE(cdOffset >= ZIP64_LIMIT ? ZIP64_LIMIT : (cdOffset >>> 0), 16);
    eocd.writeUInt16LE(0, 20);
    zw.write(eocd);
    return {
      counts: plan.counts, skippedCount: plan.skippedCount,
      skipReason: plan.skippedCount ? Array.from(new Set(plan.skipped.map(s => s.reason))).slice(0, 2).join('；') : ''
    };
  } finally {
    try { fs.closeSync(fd); } catch (_) { }
  }
}
function migrationExistingAncestor(p) {
  let cur = path.resolve(String(p || '.'));
  for (let i = 0; i < 40; i++) {
    try { if (fs.existsSync(cur)) return cur; } catch (_) { }
    const up = path.dirname(cur);
    if (up === cur) break;
    cur = up;
  }
  return cur;
}
function migrationFreeBytes(p) {
  try {
    if (typeof fs.statfsSync !== 'function') return null;
    const st = fs.statfsSync(migrationExistingAncestor(p));
    const free = Number(st.bavail) * Number(st.bsize);
    return Number.isFinite(free) && free > 0 ? free : null;
  } catch (_) { return null; }
}
function migrationFmtBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return Math.round(v) + ' B';
  if (v < 1024 * 1024) return (v / 1024).toFixed(0) + ' KB';
  if (v < 1024 * 1024 * 1024) return (v / 1024 / 1024).toFixed(1) + ' MB';
  if (v < 1024 * 1024 * 1024 * 1024) return (v / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  return (v / 1024 / 1024 / 1024 / 1024).toFixed(2) + ' TB';
}
function migrationEnsureFree(targetPath, needBytes, label) {
  const need = Math.max(0, Number(needBytes) || 0);
  const free = migrationFreeBytes(targetPath);
  if (free == null) return;
  const margin = Math.max(256 * 1024 * 1024, Math.min(2 * 1024 * 1024 * 1024, Math.ceil(need * 0.005)));
  if (free < need + margin) {
    throw new Error('磁盘空间不足' + (label ? '（' + label + '）' : '') + '：至少需要 ' + migrationFmtBytes(need + margin) + '，当前可用 ' + migrationFmtBytes(free) + '，请清理空间或更换位置');
  }
}
async function desktopMigrationExport(backupJson, metaJson) {
  try {
    let meta = {};
    try { meta = JSON.parse(String(metaJson || '{}')); } catch (_) { }
    let backupData = null;
    try { backupData = JSON.parse(String(backupJson || '')); } catch (_) { }
    if (!backupData || backupData.type !== 'menu-full-backup') throw new Error('迁移备份数据格式无效');
    const d = new Date(), p = n => String(n).padStart(2, '0');
    const stamp = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
    const defaultName = safeName(meta.fileName || ('菜单数据迁移_' + stamp + '.zip'), '菜单数据迁移.zip');
    const res = await dialog.showSaveDialog(mainWindow, {
      title: '保存数据迁移包', defaultPath: path.join(downloadsDir(), defaultName),
      filters: [{ name: '数据迁移包 ZIP', extensions: ['zip'] }]
    });
    if (res.canceled || !res.filePath) {
      notifyJs('onMigrationArchiveExported', [JSON.stringify({ ok: false, cancelled: true })]);
      return true;
    }
    let dest = res.filePath;
    if (!/\.zip$/i.test(dest)) dest += '.zip';
    ensureDir(path.dirname(dest));
    const tmpDest = dest + '.part';
    try {
      const plan = buildDesktopMigrationPlan();
      notifyJs('onMigrationArchiveProgress', [JSON.stringify({ phase: 'scan', done: 0, total: plan.counts.totalBytes, current: '共 ' + plan.counts.totalFiles + ' 个文件' })]);
      migrationEnsureFree(path.dirname(dest), plan.counts.totalBytes, '迁移包保存位置');
      let lastProgressAt = 0;
      const info = await writeMigrationZip(tmpDest, String(backupJson || ''), plan, meta, backupData, path.basename(dest), (doneBytes, totalBytes, current) => {
        const now = Date.now();
        if (now - lastProgressAt < 400 && doneBytes < totalBytes) return;
        lastProgressAt = now;
        notifyJs('onMigrationArchiveProgress', [JSON.stringify({ phase: 'export', done: doneBytes, total: totalBytes, current: current ? ('正在写入 ' + current) : '' })]);
      });
      try { if (fs.existsSync(dest)) fs.unlinkSync(dest); } catch (_) { }
      fs.renameSync(tmpDest, dest);
      const result = {
        ok: true, name: path.basename(dest), location: dest, size: fs.statSync(dest).size,
        counts: info.counts, skippedCount: info.skippedCount, skipReason: info.skipReason
      };
      notifyJs('onMigrationArchiveExported', [JSON.stringify(result)]);
    } catch (e) {
      try { if (fs.existsSync(tmpDest)) fs.unlinkSync(tmpDest); } catch (_) { }
      notifyJs('onMigrationArchiveExported', [JSON.stringify({ ok: false, error: e.message || String(e) })]);
    }
  } catch (e) {
    notifyJs('onMigrationArchiveExported', [JSON.stringify({ ok: false, error: e.message || String(e) })]);
  }
  return true;
}
function readZipCentral(zipPath) {
  const fd = fs.openSync(zipPath, 'r');
  try {
    const stat = fs.fstatSync(fd);
    if (stat.size < 22) throw new Error('不是有效的 ZIP 文件');
    const tailLen = Math.min(stat.size, 66000);
    const tail = Buffer.alloc(tailLen);
    fs.readSync(fd, tail, 0, tailLen, stat.size - tailLen);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) {
        const commentLen = tail.readUInt16LE(i + 20);
        if (i + 22 + commentLen <= tail.length) { eocd = i; break; }
      }
    }
    if (eocd < 0) throw new Error('ZIP 文件损坏（缺少目录结尾）');
    let total = tail.readUInt16LE(eocd + 10);
    let cdSize = tail.readUInt32LE(eocd + 12);
    let cdOffset = tail.readUInt32LE(eocd + 16);
    let zip64 = false;
    const eocdAbs = stat.size - tailLen + eocd;
    if (total === 0xFFFF || cdSize === ZIP64_LIMIT || cdOffset === ZIP64_LIMIT) {
      // ZIP64 EOCD locator 位于经典 EOCD 前 20 字节
      if (eocdAbs < 20) throw new Error('ZIP64 目录定位失败');
      const loc = Buffer.alloc(20);
      fs.readSync(fd, loc, 0, 20, eocdAbs - 20);
      if (loc.readUInt32LE(0) !== 0x07064b50) throw new Error('ZIP 文件损坏（缺少 ZIP64 目录定位）');
      const z64OffNum = loc.readBigUInt64LE(8);
      if (z64OffNum > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('ZIP64 目录偏移超出支持范围');
      const z64Off = Number(z64OffNum);
      const rec = Buffer.alloc(56);
      if (z64Off + 56 > stat.size) throw new Error('ZIP64 目录记录越界');
      fs.readSync(fd, rec, 0, 56, z64Off);
      if (rec.readUInt32LE(0) !== 0x06064b50) throw new Error('ZIP 文件损坏（ZIP64 目录记录无效）');
      const tp = rec.readBigUInt64LE(32), cs = rec.readBigUInt64LE(40), co = rec.readBigUInt64LE(48);
      if (tp > BigInt(Number.MAX_SAFE_INTEGER) || cs > BigInt(Number.MAX_SAFE_INTEGER) || co > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error('ZIP64 目录规模超出支持范围');
      }
      total = Number(tp); cdSize = Number(cs); cdOffset = Number(co);
      zip64 = true;
    }
    if (cdOffset + cdSize > stat.size) throw new Error('ZIP 中央目录损坏');
    const cd = Buffer.alloc(cdSize);
    if (cdSize > 0) fs.readSync(fd, cd, 0, cdSize, cdOffset);
    const entries = [];
    let p = 0;
    for (let i = 0; i < total; i++) {
      if (p + 46 > cd.length || cd.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP 目录项损坏');
      const flags = cd.readUInt16LE(p + 8), method = cd.readUInt16LE(p + 10);
      const time = cd.readUInt16LE(p + 12), day = cd.readUInt16LE(p + 14);
      const crc = cd.readUInt32LE(p + 16);
      let csize = cd.readUInt32LE(p + 20), usize = cd.readUInt32LE(p + 24);
      const nameLen = cd.readUInt16LE(p + 28), extraLen = cd.readUInt16LE(p + 30), commentLen = cd.readUInt16LE(p + 32);
      let localOffset = cd.readUInt32LE(p + 42);
      const name = cd.subarray(p + 46, p + 46 + nameLen).toString('utf8');
      const extraStart = p + 46 + nameLen, extraEnd = extraStart + extraLen;
      if (extraEnd > cd.length) throw new Error('ZIP 目录扩展字段损坏');
      if (csize === ZIP64_LIMIT || usize === ZIP64_LIMIT || localOffset === ZIP64_LIMIT) {
        let ep = extraStart, found = false;
        while (ep + 4 <= extraEnd) {
          const id = cd.readUInt16LE(ep), len = cd.readUInt16LE(ep + 2);
          const dataStart = ep + 4;
          if (dataStart + len > extraEnd) break;
          if (id === 0x0001) {
            let q = dataStart;
            const need = (usize === ZIP64_LIMIT ? 1 : 0) + (csize === ZIP64_LIMIT ? 1 : 0) + (localOffset === ZIP64_LIMIT ? 1 : 0);
            if (q + need * 8 <= dataStart + len) {
              const readU64 = () => { const v = cd.readBigUInt64LE(q); q += 8; if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('ZIP64 条目超出支持范围'); return Number(v); };
              if (usize === ZIP64_LIMIT) usize = readU64();
              if (csize === ZIP64_LIMIT) csize = readU64();
              if (localOffset === ZIP64_LIMIT) localOffset = readU64();
              found = true;
            }
            break;
          }
          ep = dataStart + len;
        }
        if (!found) throw new Error('ZIP64 目录项缺少扩展字段');
        zip64 = true;
      }
      p = extraEnd + commentLen;
      entries.push({ name, flags, method, time, day, crc, csize, usize, localOffset });
    }
    return { fd, entries, fileSize: stat.size, zip64 };
  } catch (e) {
    try { fs.closeSync(fd); } catch (_) { }
    throw e;
  }
}
function readZipEntryBuffer(zip, entry, maxBytes) {
  if (entry.usize > maxBytes) throw new Error('ZIP 内文件过大: ' + entry.name);
  const lh = Buffer.alloc(30);
  fs.readSync(zip.fd, lh, 0, 30, entry.localOffset);
  if (lh.readUInt32LE(0) !== 0x04034b50) throw new Error('ZIP 本地头损坏: ' + entry.name);
  const nameLen = lh.readUInt16LE(26), extraLen = lh.readUInt16LE(28);
  const dataStart = entry.localOffset + 30 + nameLen + extraLen;
  if (dataStart + entry.csize > zip.fileSize) throw new Error('ZIP 数据越界: ' + entry.name);
  const raw = Buffer.alloc(entry.csize);
  if (entry.csize > 0) fs.readSync(zip.fd, raw, 0, entry.csize, dataStart);
  let out;
  if (entry.method === 0) out = raw;
  else if (entry.method === 8) out = zlib.inflateRawSync(raw);
  else throw new Error('不支持的 ZIP 压缩方式: ' + entry.name);
  if (out.length !== entry.usize) throw new Error('解压大小不符: ' + entry.name);
  if ((crc32Update(0, out) >>> 0) !== (entry.crc >>> 0)) throw new Error('CRC 校验失败: ' + entry.name);
  return out;
}
function safeZipRelSegments(rel) {
  const parts = String(rel || '').replace(/\\/g, '/').split('/').filter(x => x !== '');
  if (!parts.length || parts.length > 10) return null;
  const out = [];
  for (const part of parts) {
    if (part === '.' || part === '..' || part.includes('\0')) return null;
    const safe = safeName(part, '');
    if (!safe) return null;
    out.push(safe);
  }
  return out;
}
function zipEntryDataStart(zipPath, entry) {
  const lh = Buffer.alloc(30);
  const fd = fs.openSync(zipPath, 'r');
  let nameLen = 0, extraLen = 0, fileSize = 0;
  try {
    fs.readSync(fd, lh, 0, 30, entry.localOffset);
    if (lh.readUInt32LE(0) !== 0x04034b50) throw new Error('ZIP 本地头损坏');
    nameLen = lh.readUInt16LE(26); extraLen = lh.readUInt16LE(28);
    fileSize = fs.fstatSync(fd).size;
  } finally { fs.closeSync(fd); }
  const dataStart = entry.localOffset + 30 + nameLen + extraLen;
  if (dataStart + entry.csize > fileSize) throw new Error('ZIP 数据越界');
  return dataStart;
}
async function _verifyZipEntry(zipPath, entry, onBytes) {
  if (entry.usize === 0) {
    if ((entry.crc >>> 0) !== 0) throw new Error('CRC 校验失败: ' + entry.name);
    return { size: 0, sha256: crypto.createHash('sha256').update(Buffer.alloc(0)).digest('hex') };
  }
  const dataStart = zipEntryDataStart(zipPath, entry);
  return await new Promise((resolve, reject) => {
    let settled = false;
    let inflate = null;
    const fail = e => { if (settled) return; settled = true; try { rs.destroy(); } catch (_) { } try { inflate && inflate.destroy(); } catch (_) { } reject(e); };
    const rs = fs.createReadStream(zipPath, { start: dataStart, end: dataStart + entry.csize - 1 });
    const hash = crypto.createHash('sha256');
    let crc = 0, size = 0;
    let src = rs;
    if (entry.method === 8) {
      inflate = zlib.createInflateRaw();
      rs.on('error', fail); inflate.on('error', fail);
      src = rs.pipe(inflate);
    } else if (entry.method === 0) {
      rs.on('error', fail);
    } else {
      fail(new Error('不支持的 ZIP 压缩方式: ' + entry.name));
      return;
    }
    src.on('data', chunk => {
      hash.update(chunk); crc = crc32Update(crc, chunk); size += chunk.length;
      if (typeof onBytes === 'function') { try { onBytes(chunk.length); } catch (_) { } }
    });
    src.on('end', () => {
      if (settled) return;
      try {
        if (size !== entry.usize) throw new Error('解压大小不符: ' + entry.name);
        if ((crc >>> 0) !== (entry.crc >>> 0)) throw new Error('CRC 校验失败: ' + entry.name);
        settled = true;
        resolve({ size, sha256: hash.digest('hex') });
      } catch (e) { fail(e); }
    });
  });
}
async function _extractZipEntryToFile(zipPath, entry, destPath, onBytes) {
  ensureDir(path.dirname(destPath));
  const dataStart = zipEntryDataStart(zipPath, entry);
  if (entry.csize === 0) {
    fs.writeFileSync(destPath, Buffer.alloc(0));
    if ((entry.crc >>> 0) !== 0 || entry.usize !== 0) throw new Error('CRC 校验失败');
    return { size: 0, sha256: crypto.createHash('sha256').update(Buffer.alloc(0)).digest('hex') };
  }
  return await new Promise((resolve, reject) => {
    let settled = false;
    const fail = e => {
      if (settled) return; settled = true;
      try { rs.destroy(); } catch (_) { }
      try { out.destroy(); } catch (_) { }
      try { if (fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch (_) { }
      reject(e);
    };
    const rs = fs.createReadStream(zipPath, { start: dataStart, end: dataStart + entry.csize - 1 });
    const out = fs.createWriteStream(destPath);
    const hash = crypto.createHash('sha256');
    let crc = 0, size = 0;
    let src = rs;
    if (entry.method === 8) {
      const inflate = zlib.createInflateRaw();
      rs.on('error', fail); inflate.on('error', fail);
      src = rs.pipe(inflate);
    } else if (entry.method === 0) {
      rs.on('error', fail);
    } else {
      fail(new Error('不支持的 ZIP 压缩方式'));
      return;
    }
    src.on('data', chunk => {
      hash.update(chunk); crc = crc32Update(crc, chunk); size += chunk.length;
      if (typeof onBytes === 'function') { try { onBytes(chunk.length); } catch (_) { } }
    });
    out.on('error', fail);
    out.on('finish', () => {
      if (settled) return;
      try {
        if (size !== entry.usize) throw new Error('解压大小不符: ' + entry.name);
        if ((crc >>> 0) !== (entry.crc >>> 0)) throw new Error('CRC 校验失败: ' + entry.name);
        settled = true;
        resolve({ size, sha256: hash.digest('hex') });
      } catch (e) { fail(e); }
    });
    src.pipe(out);
  });
}
function cleanupOldMigrationSessions() {
  const now = Date.now();
  for (const [token, sess] of Array.from(migrationSessions.entries())) {
    if (now - sess.createdAt > 2 * 60 * 60 * 1000) desktopMigrationCancel(token);
  }
  try {
    const base = path.join(userDataDir(), 'temp');
    if (fs.existsSync(base)) {
      for (const name of fs.readdirSync(base)) {
        if (!name.startsWith('migration-import-')) continue;
        const p = path.join(base, name);
        try { if (now - fs.statSync(p).mtimeMs > 2 * 60 * 60 * 1000) fs.rmSync(p, { recursive: true, force: true }); } catch (_) { }
      }
    }
  } catch (_) { }
}
function desktopMigrationCancel(token) {
  const key = String(token || '');
  const sess = migrationSessions.get(key);
  if (sess) {
    migrationSessions.delete(key);
    if (sess.dir) { try { fs.rmSync(sess.dir, { recursive: true, force: true }); } catch (_) { } }
  } else if (key && /^[a-f0-9]{16,64}$/i.test(key)) {
    try { fs.rmSync(path.join(userDataDir(), 'temp', 'migration-import-' + key), { recursive: true, force: true }); } catch (_) { }
  }
}
/* 同步分块读取：大文件条目（STORED）按 4MB 从磁盘读，内存占用恒定；
   压缩条目仅用于小文件（<=64MB 压缩数据），读取后解压校验。 */
function zipEntryStreamChunks(zipPath, entry, onChunk) {
  const dataStart = zipEntryDataStart(zipPath, entry);
  if (entry.method === 8) {
    if (entry.csize > 64 * 1024 * 1024 || entry.usize > 256 * 1024 * 1024) throw new Error('压缩条目过大，无法安全解压: ' + entry.name);
    const raw = Buffer.alloc(entry.csize);
    const fd = fs.openSync(zipPath, 'r');
    try { if (entry.csize > 0) fs.readSync(fd, raw, 0, entry.csize, dataStart); } finally { fs.closeSync(fd); }
    const out = zlib.inflateRawSync(raw);
    onChunk(out);
    return;
  }
  if (entry.method !== 0) throw new Error('不支持的 ZIP 压缩方式: ' + entry.name);
  const fd = fs.openSync(zipPath, 'r');
  try {
    const buf = Buffer.allocUnsafe(4 * 1024 * 1024);
    let left = entry.csize, pos = dataStart;
    while (left > 0) {
      const n = fs.readSync(fd, buf, 0, Math.min(buf.length, left), pos);
      if (n <= 0) throw new Error('ZIP 数据提前结束: ' + entry.name);
      onChunk(n === buf.length ? buf : buf.subarray(0, n));
      pos += n; left -= n;
    }
  } finally { fs.closeSync(fd); }
}
function verifyZipEntrySync(zipPath, entry, onBytes) {
  if (entry.usize === 0) {
    if ((entry.crc >>> 0) !== 0) throw new Error('CRC 校验失败: ' + entry.name);
    return { size: 0, sha256: crypto.createHash('sha256').update(Buffer.alloc(0)).digest('hex') };
  }
  const hash = crypto.createHash('sha256');
  let crc = 0, size = 0;
  zipEntryStreamChunks(zipPath, entry, chunk => {
    hash.update(chunk); crc = crc32Update(crc, chunk); size += chunk.length;
    if (typeof onBytes === 'function') { try { onBytes(chunk.length); } catch (_) { } }
  });
  if (size !== entry.usize) throw new Error('解压大小不符: ' + entry.name);
  if ((crc >>> 0) !== (entry.crc >>> 0)) throw new Error('CRC 校验失败: ' + entry.name);
  return { size, sha256: hash.digest('hex') };
}
function extractZipEntryToFileSync(zipPath, entry, destPath, onBytes) {
  ensureDir(path.dirname(destPath));
  const hash = crypto.createHash('sha256');
  let crc = 0, size = 0;
  let outFd = -1;
  try {
    outFd = fs.openSync(destPath, 'w');
    zipEntryStreamChunks(zipPath, entry, chunk => {
      hash.update(chunk); crc = crc32Update(crc, chunk); size += chunk.length;
      fs.writeSync(outFd, chunk, 0, chunk.length);
      if (typeof onBytes === 'function') { try { onBytes(chunk.length); } catch (_) { } }
    });
    if (size !== entry.usize) throw new Error('解压大小不符: ' + entry.name);
    if ((crc >>> 0) !== (entry.crc >>> 0)) throw new Error('CRC 校验失败: ' + entry.name);
    try { fs.fsyncSync(outFd); } catch (_) { }
    fs.closeSync(outFd); outFd = -1;
    return { size, sha256: hash.digest('hex') };
  } catch (e) {
    if (outFd >= 0) { try { fs.closeSync(outFd); } catch (_) { } }
    try { if (fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch (_) { }
    throw e;
  }
}
async function stageDesktopMigrationArchive(zipPath) {
  cleanupOldMigrationSessions();
  const zip = readZipCentral(zipPath);
  try {
    const manifestEntry = zip.entries.find(e => e.name === 'manifest.json');
    const backupEntry = zip.entries.find(e => e.name === 'backup.json');
    if (!manifestEntry || !backupEntry) throw new Error('不是 MenuApp 数据迁移包（缺少 manifest.json / backup.json）');
    const manifest = JSON.parse(readZipEntryBuffer(zip, manifestEntry, 32 * 1024 * 1024).toString('utf8'));
    if (!manifest || manifest.magic !== MIGRATION_FORMAT || manifest.formatVersion !== 1) throw new Error('迁移包格式版本不受支持');
    const backupBuf = readZipEntryBuffer(zip, backupEntry, 256 * 1024 * 1024);
    const backupJson = backupBuf.toString('utf8');
    let backupData = null;
    try { backupData = JSON.parse(backupJson); } catch (_) { }
    if (!backupData || backupData.type !== 'menu-full-backup' || !Array.isArray(backupData.dishes)) throw new Error('迁移包内备份数据无效');
    if (!Array.isArray(manifest.files)) throw new Error('迁移包清单缺少文件列表');
    if (manifest.files.length > 50000) throw new Error('迁移包文件数量过多（超过 50000 个）');
    const listed = new Map();
    const allowedKind = new Set(MIGRATION_FOLDER_KINDS);
    const MAX_TOTAL = 120 * 1024 * 1024 * 1024;
    let totalBytes = 0, largestBytes = 0;
    for (const f of manifest.files) {
      if (!f || typeof f.path !== 'string' || !f.sha256) throw new Error('迁移包清单项损坏');
      const p = f.path.replace(/\\/g, '/');
      let valid = false, kind = '';
      if (p.startsWith('files/media/')) valid = safeZipRelSegments(p.slice(12)) !== null;
      else if (p.startsWith('files/memos/')) valid = safeZipRelSegments(p.slice(12)) !== null;
      else if (p.startsWith('files/folders/')) {
        const rest = p.slice(14); const slash = rest.indexOf('/');
        if (slash > 0) { kind = rest.slice(0, slash); valid = allowedKind.has(kind) && safeZipRelSegments(rest.slice(slash + 1)) !== null; }
      }
      if (!valid) throw new Error('迁移包包含不安全或未知路径: ' + p.slice(0, 120));
      if (listed.has(p)) throw new Error('迁移包清单存在重复文件');
      const size = Number(f.size) || 0;
      if (!Number.isFinite(size) || size < 0) throw new Error('迁移包清单文件大小无效: ' + p.slice(0, 120));
      totalBytes += size;
      if (size > largestBytes) largestBytes = size;
      if (totalBytes > MAX_TOTAL) throw new Error('迁移包解压大小超过 120GB 上限');
      listed.set(p, { size, sha256: String(f.sha256).toLowerCase(), kind });
    }
    const zipFiles = zip.entries.filter(e => e.name !== 'manifest.json' && e.name !== 'backup.json');
    const entryByName = new Map(zip.entries.map(e => [e.name, e]));
    for (const e of zipFiles) if (!listed.has(e.name)) throw new Error('迁移包包含清单外文件: ' + e.name.slice(0, 120));
    for (const [rel, meta] of listed) {
      const e = entryByName.get(rel);
      if (!e) throw new Error('迁移包缺少清单文件: ' + rel.slice(0, 120));
      if (e.usize !== meta.size) throw new Error('迁移包文件大小与清单不符: ' + rel.slice(0, 120));
    }
    // 不把任何文件解到临时目录：顺序流式校验全部条目（100GB 时也不会额外占用 100GB 磁盘）
    let doneBytes = 0, lastEmit = 0;
    const emit = (force) => {
      const now = Date.now();
      if (!force && now - lastEmit < 500) return;
      lastEmit = now;
      try {
        notifyJs('onMigrationArchiveProgress', [JSON.stringify({ phase: 'verify', done: doneBytes, total: totalBytes, current: '正在校验迁移包完整性' })]);
      } catch (_) { }
    };
    emit(true);
    for (const [rel, meta] of listed) {
      const e = entryByName.get(rel);
      const info = verifyZipEntrySync(zipPath, e, n => { doneBytes += n; emit(false); });
      if (info.size !== meta.size) throw new Error('文件大小与清单不符: ' + rel.slice(0, 120));
      if (info.sha256.toLowerCase() !== meta.sha256) throw new Error('文件 SHA-256 校验失败: ' + rel.slice(0, 120));
    }
    emit(true);
    const token = crypto.randomBytes(12).toString('hex');
    const session = { token, dir: '', zipPath, manifest, listed, entryByName, totalBytes, largestBytes, createdAt: Date.now() };
    migrationSessions.set(token, session);
    const summary = {
      magic: manifest.magic, formatVersion: manifest.formatVersion, appVersion: manifest.appVersion || '',
      platform: manifest.platform || '', exportedAt: manifest.exportedAt || '', counts: manifest.counts || {},
      folders: Array.isArray(manifest.folders) ? manifest.folders : [], skippedCount: manifest.skippedCount || 0
    };
    return { token, summary, backupJson, dir: '' };
  } finally {
    try { fs.closeSync(zip.fd); } catch (_) { }
  }
}
async function desktopMigrationPick() {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '选择数据迁移包', properties: ['openFile'],
    filters: [{ name: '数据迁移包 ZIP', extensions: ['zip'] }]
  });
  if (res.canceled || !res.filePaths.length) {
    notifyJs('onMigrationArchivePicked', [JSON.stringify({ ok: false, cancelled: true }), '']);
    return true;
  }
  try {
    const staged = await stageDesktopMigrationArchive(res.filePaths[0]);
    notifyJs('onMigrationArchivePicked', [JSON.stringify({ ok: true, token: staged.token, manifest: staged.summary }), staged.backupJson]);
  } catch (e) {
    notifyJs('onMigrationArchivePicked', [JSON.stringify({ ok: false, error: e.message || String(e) }), '']);
  }
  return true;
}
function desktopMigrationCommit(token) {
  const key = String(token || '');
  const sess = migrationSessions.get(key);
  if (!sess) return { ok: false, error: '迁移暂存已失效，请重新选择迁移包' };
  const result = { ok: true, restoredMedia: 0, restoredMemos: 0, restoredFolderFiles: 0, restoredFolders: {}, fallbackFolders: [], errors: [] };
  let doneBytes = 0, curBytes = 0, lastEmit = 0, currentRel = '';
  const totalBytes = sess.totalBytes || 0;
  const onBytes = n => {
    curBytes += n;
    const now = Date.now();
    if (now - lastEmit >= 500) {
      lastEmit = now;
      try {
        notifyJs('onMigrationArchiveProgress', [JSON.stringify({ phase: 'restore', done: doneBytes + curBytes, total: totalBytes, current: currentRel })]);
      } catch (_) { }
    }
  };
  const extractToDest = (rel, meta, dest) => {
    const entry = sess.entryByName.get(rel);
    if (!entry) throw new Error('迁移包缺少文件条目');
    ensureDir(path.dirname(dest));
    migrationEnsureFree(path.dirname(dest), meta.size, '恢复 ' + rel.slice(0, 80));
    const tmp = dest + '.menu-migrating-' + key.slice(0, 8) + '.part';
    curBytes = 0;
    let info;
    try {
      info = extractZipEntryToFileSync(sess.zipPath, entry, tmp, onBytes);
      if (info.size !== meta.size) throw new Error('文件大小与清单不符');
      if (info.sha256.toLowerCase() !== meta.sha256) throw new Error('文件 SHA-256 校验失败');
      // v3.127: 原子替换，不再先删除原文件；rename 失败时保留原文件并回滚
      try { fs.renameSync(tmp, dest); }
      catch (e1) {
        if (!fs.existsSync(dest)) throw e1;
        const old = dest + '.menu-old-' + key.slice(0, 8) + '.tmp';
        try {
          fs.renameSync(dest, old);
          try { fs.renameSync(tmp, dest); }
          catch (e2) { try { if (!fs.existsSync(dest) && fs.existsSync(old)) fs.renameSync(old, dest); } catch (_) { } throw e2; }
          try { fs.unlinkSync(old); } catch (_) { }
        } catch (e3) {
          if (e3 !== e1) throw e3;
          throw e1;
        }
      }
    } catch (e) {
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch (_) { }
      throw e;
    }
  };
  try {
    for (const [rel, meta] of sess.listed) {
      currentRel = rel;
      try {
        if (rel.startsWith('files/media/')) {
          const relPath = safeRelPath(rel.slice(12), '');
          if (!relPath) throw new Error('路径不合法');
          const dest = path.resolve(mediaRoot(), relPath);
          if (!isInside(mediaRoot(), dest)) throw new Error('目标路径越界');
          extractToDest(rel, meta, dest);
          result.restoredMedia++;
        } else if (rel.startsWith('files/memos/')) {
          const relPath = safeRelPath(rel.slice(12), '');
          if (!relPath) throw new Error('路径不合法');
          const dest = path.resolve(memosDefaultDir(), relPath);
          if (!isInside(memosDefaultDir(), dest)) throw new Error('目标路径越界');
          extractToDest(rel, meta, dest);
          result.restoredMemos++;
        } else if (rel.startsWith('files/folders/')) {
          const rest = rel.slice(14);
          const slash = rest.indexOf('/');
          const kind = rest.slice(0, slash);
          const relPath = safeRelPath(rest.slice(slash + 1), '');
          if (!kind || !relPath || !MIGRATION_FOLDER_KINDS.includes(kind)) throw new Error('文件夹类型不合法');
          const custom = desktopCustomFolder(kind);
          let root = custom;
          let usedFallback = false;
          if (!root || !fs.existsSync(root)) {
            usedFallback = true;
            root = kind === 'memo' ? memosDefaultDir() : path.join(mediaRoot(), 'migrated-folders', kind);
            ensureDir(root);
            if (!result.fallbackFolders.includes(kind)) result.fallbackFolders.push(kind);
          }
          let dest = path.resolve(root, relPath);
          if (!isInside(root, dest)) throw new Error('自定义文件夹目标越界');
          try { extractToDest(rel, meta, dest); }
          catch (e) {
            if (!usedFallback) {
              const fbRoot = kind === 'memo' ? memosDefaultDir() : path.join(mediaRoot(), 'migrated-folders', kind);
              ensureDir(fbRoot);
              dest = path.resolve(fbRoot, relPath);
              if (!isInside(fbRoot, dest)) throw e;
              extractToDest(rel, meta, dest);
              usedFallback = true;
              if (!result.fallbackFolders.includes(kind)) result.fallbackFolders.push(kind);
            } else throw e;
          }
          result.restoredFolderFiles++;
          result.restoredFolders[kind] = (result.restoredFolders[kind] || 0) + 1;
        }
        doneBytes += meta.size;
        curBytes = 0;
        const now = Date.now();
        if (now - lastEmit >= 400) {
          lastEmit = now;
          try { notifyJs('onMigrationArchiveProgress', [JSON.stringify({ phase: 'restore', done: doneBytes, total: totalBytes, current: rel })]); } catch (_) { }
        }
      } catch (e) {
        curBytes = 0;
        result.errors.push(rel.slice(0, 160) + ': ' + (e.message || String(e)));
      }
    }
    try { notifyJs('onMigrationArchiveProgress', [JSON.stringify({ phase: 'restore', done: totalBytes, total: totalBytes, current: '恢复完成' })]); } catch (_) { }
    if (result.errors.length && (result.restoredMedia + result.restoredMemos + result.restoredFolderFiles) === 0) {
      result.ok = false;
      result.error = '迁移文件写入全部失败：' + result.errors.slice(0, 2).join('；');
    }
  } finally {
    desktopMigrationCancel(key);
  }
  return result;
}

/* v3.127: 原子写入（同目录临时文件 → fsync → rename 覆盖）。用于桌面状态、备忘、
   导入媒体与备份导出，避免断电/退出/磁盘满时留下半截文件或破坏原文件。 */
function atomicWriteFileSync(filePath, data, encoding) {
  const dir = path.dirname(filePath);
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { }
  const tmp = filePath + '.atomic-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + '.tmp';
  let fd = null;
  try {
    fd = fs.openSync(tmp, 'w');
    if (typeof data === 'string') fs.writeFileSync(fd, data, encoding || 'utf8');
    else fs.writeFileSync(fd, data);
    try { fs.fsyncSync(fd); } catch (_) { }
    try { fs.closeSync(fd); } catch (_) { }
    fd = null;
    try { fs.renameSync(tmp, filePath); }
    catch (e1) {
      // 少数文件系统/Windows 占用场景不允许 rename 覆盖：先把旧文件改名备份，再放新文件；
      // 新文件放失败时恢复旧文件，绝不先删掉唯一一份旧数据
      if (!fs.existsSync(filePath)) throw e1;
      const old = filePath + '.old-' + Date.now().toString(36) + '.tmp';
      fs.renameSync(filePath, old);
      try {
        fs.renameSync(tmp, filePath);
      } catch (e2) {
        try { if (!fs.existsSync(filePath) && fs.existsSync(old)) fs.renameSync(old, filePath); } catch (_) { }
        throw e2;
      }
      try { fs.unlinkSync(old); } catch (_) { }
    }
  } catch (e) {
    try { if (fd !== null) fs.closeSync(fd); } catch (_) { }
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch (_) { }
    throw e;
  }
}
function saveNativePhotoDataUrl(dataUrl, prefix, callbackName) {
  try {
    const m = /^data:image\/(png|jpe?g|webp);base64,(.+)$/is.exec(String(dataUrl || ''));
    if (!m) throw new Error('无效图片数据');
    const buf = Buffer.from(m[2], 'base64');
    if (!buf.length || buf.length > 8 * 1024 * 1024) throw new Error('图片过大或为空');
    const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
    const name = prefix + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.' + ext;
    ensureDir(imagesDir());
    const target = path.join(imagesDir(), name);
    if (!isInside(imagesDir(), target)) throw new Error('路径无效');
    atomicWriteFileSync(target, buf);
    notifyJs(callbackName, [originMediaUrl('images/' + name)]);
    return true;
  } catch (e) {
    try { notifyJs(callbackName, ['']); } catch (_) {}
    return false;
  }
}
function copyFileToImages(srcFile, originalName) {
  const ext = path.extname(originalName || srcFile) || '.jpg';
  const dest = uniqueFile(imagesDir(), 'img', ext, originalName || srcFile);
  fs.copyFileSync(srcFile, dest);
  return { stored: path.basename(dest), path: dest, size: fs.statSync(dest).size };
}
function copyFileToVideos(srcFile, originalName) {
  const ext = path.extname(originalName || srcFile) || '.mp4';
  const dest = uniqueFile(videosDir(), 'v', ext, originalName || srcFile);
  fs.copyFileSync(srcFile, dest);
  return { stored: path.basename(dest), path: dest, size: fs.statSync(dest).size };
}

function runCurl(args, options = {}) {
  const bin = process.platform === 'win32' ? 'curl.exe' : 'curl';
  return spawnSync(bin, args, Object.assign({ windowsHide: true, maxBuffer: 200 * 1024 * 1024 }, options));
}
function webdavUpload(url, user, password, base64Data) {
  try {
    if (!/^https?:\/\//i.test(String(url || ''))) return JSON.stringify({ ok: false, message: '只支持 http/https WebDAV 地址', status: 0 });
    const data = Buffer.from(String(base64Data || ''), 'base64');
    if (data.length > 100 * 1024 * 1024) return JSON.stringify({ ok: false, message: '备份超过 100MB', status: 0 });
    const r = runCurl(['-sS', '-L', '--max-time', '60', '-u', String(user || '') + ':' + String(password || ''), '-X', 'PUT', '--data-binary', '@-', '-o', os.devNull(), '-w', '%{http_code}', String(url)], { input: data, encoding: 'utf8' });
    const status = Number(String(r.stdout || '').trim()) || 0;
    if (r.error) return JSON.stringify({ ok: false, message: r.error.message, status });
    if (status >= 200 && status < 300) return JSON.stringify({ ok: true, status, message: '上传成功' });
    return JSON.stringify({ ok: false, status, message: (r.stderr || ('HTTP ' + status)).toString().trim().slice(0, 200) });
  } catch (e) {
    return JSON.stringify({ ok: false, status: 0, message: e.message || String(e) });
  }
}
function webdavDownload(url, user, password) {
  const tmp = path.join(os.tmpdir(), 'menu-webdav-' + process.pid + '-' + Date.now() + '.bin');
  try {
    if (!/^https?:\/\//i.test(String(url || ''))) return JSON.stringify({ ok: false, message: '只支持 http/https WebDAV 地址', status: 0 });
    const r = runCurl(['-sS', '-L', '--max-time', '60', '-u', String(user || '') + ':' + String(password || ''), '-o', tmp, '-w', '%{http_code}', String(url)], { encoding: 'utf8' });
    const status = Number(String(r.stdout || '').trim()) || 0;
    if (r.error) return JSON.stringify({ ok: false, message: r.error.message, status, data: '' });
    if (status >= 200 && status < 300 && fs.existsSync(tmp)) {
      const buf = fs.readFileSync(tmp);
      if (buf.length > 100 * 1024 * 1024) return JSON.stringify({ ok: false, status, message: '备份超过 100MB', data: '' });
      return JSON.stringify({ ok: true, status, data: buf.toString('base64') });
    }
    return JSON.stringify({ ok: false, status, message: (r.stderr || ('HTTP ' + status)).toString().trim().slice(0, 200), data: '' });
  } catch (e) {
    return JSON.stringify({ ok: false, status: 0, message: e.message || String(e), data: '' });
  } finally {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch (_) { }
  }
}

async function fetchChecked(url, allowedHosts, headers) {
  if (!/^https?:\/\//i.test(String(url || ''))) throw new Error('只支持 http/https 地址');
  const allowed = (u) => {
    try { return allowedHosts.includes(new URL(u).hostname.toLowerCase()); } catch (_) { return false; }
  };
  if (!allowed(url)) throw new Error('不允许的地址');
  const resp = await net.fetch(url, { headers, redirect: 'follow' });
  if (!allowed(resp.url)) throw new Error('重定向到不允许的地址');
  if (!resp.ok) return { ok: false, body: '' };
  const text = await resp.text();
  if (text.length > 2 * 1024 * 1024) throw new Error('响应过大');
  return { ok: true, body: text };
}

function handleSync(action, args) {
  ensureDirs();
  switch (action) {
    case 'get-app-version': return APP_VERSION + ' (' + VERSION_CODE + ') Desktop';
    case 'get-device-abi': return process.platform + '-' + process.arch;
    case 'get-platform': return process.platform;
    case 'get-desktop-shell-prefs': return JSON.stringify(shellPrefs());
    case 'set-desktop-shell-pref': {
      const p = shellPrefs();
      const key = String(args[0] || '');
      if (key === 'closeToTray' || key === 'autoStart') { p[key] = !!args[1]; saveShellPrefs(p); applyShellPrefs(p); }
      return JSON.stringify(p);
    }
    case 'get-paths': {
      const kind = String(args[0] || '');
      if (kind === 'images') return imagesDir();
      if (kind === 'videos') return videosDir();
      if (kind === 'memos') return memosDefaultDir();
      if (kind === 'downloads') return downloadsDir();
      if (kind === 'folder') return desktopState.folders[String(args[1] || '')] || '';
      if (kind === 'restore-tree') return desktopState.restoreTree || '';
      return '';
    }
    case 'get-folder-name': {
      const folder = desktopState.folders[String(args[0] || '')] || '';
      return folder ? path.basename(folder) : '';
    }
    case 'get-restore-name': return desktopState.restoreTree ? path.basename(desktopState.restoreTree) : '';
    case 'get-restore-uri': return desktopState.restoreTree || '';
    case 'clear-folder': {
      const kind = String(args[0] || '');
      if (kind) { delete desktopState.folders[kind]; saveDesktopState(); }
      return true;
    }
    case 'clear-restore-tree': { desktopState.restoreTree = ''; saveDesktopState(); return true; }
    case 'save-file': {
      const name = safeName(args[0], '导出文件.bin');
      const data = parseDataUrl(args[1]);
      const buf = data ? data.buf : Buffer.from(String(args[1] || ''), 'base64');
      const target = path.join(downloadsDir(), name);
      ensureDir(downloadsDir());
      atomicWriteFileSync(target, buf);
      return { ok: true, path: target };
    }
    case 'save-file-ex': {
      const name = safeName(args[0], '导出文件.bin');
      const base64 = String(args[1] || '');
      const kind = String(args[2] || '');
      const folder = desktopState.folders[kind] || downloadsDir();
      ensureDir(folder);
      const target = path.join(folder, name);
      atomicWriteFileSync(target, Buffer.from(base64, 'base64'));
      return { ok: true, path: target };
    }
    case 'rename-image': {
      const oldUrl = args[0], newName = String(args[1] || '');
      try {
        const rel = imageRelFromUrl(oldUrl);
        const src = safeResolve(imagesDir(), rel);
        if (!src || !fs.existsSync(src)) return JSON.stringify({ ok: false, error: '图片不存在' });
        const ext = path.extname(src);
        let clean = safeName(newName, 'image');
        if (!path.extname(clean)) clean += ext;
        const parentRel = path.dirname(rel);
        const targetRel = parentRel === '.' ? clean : path.join(parentRel, clean);
        const dest = safeResolve(imagesDir(), targetRel);
        if (!dest) return JSON.stringify({ ok: false, error: '名称无效' });
        if (path.resolve(src) !== path.resolve(dest) && fs.existsSync(dest)) return JSON.stringify({ ok: false, error: '同名文件已存在' });
        fs.renameSync(src, dest);
        const newRel = path.relative(imagesDir(), dest).replace(/\\/g, '/');
        return JSON.stringify({ ok: true, url: imageUrlFromRel(newRel), name: path.basename(dest), path: dest, error: '' });
      } catch (e) { return JSON.stringify({ ok: false, error: e.message || String(e) }); }
    }
    case 'move-image': {
      const oldUrl = args[0], folder = String(args[1] || '');
      try {
        const rel = imageRelFromUrl(oldUrl);
        const src = safeResolve(imagesDir(), rel);
        if (!src || !fs.existsSync(src)) return JSON.stringify({ ok: false, error: '图片不存在' });
        const sub = safeRelPath(folder, '');
        if (!sub) return JSON.stringify({ ok: false, error: '文件夹名称无效' });
        const destDir = safeResolve(imagesDir(), sub);
        if (!destDir) return JSON.stringify({ ok: false, error: '文件夹名称无效' });
        ensureDir(destDir);
        const dest = path.join(destDir, path.basename(src));
        if (path.resolve(src) === path.resolve(dest)) return JSON.stringify({ ok: true, url: imageUrlFromRel(path.relative(imagesDir(), dest).replace(/\\/g, '/')), name: path.basename(dest), path: dest, error: '' });
        if (fs.existsSync(dest)) return JSON.stringify({ ok: false, error: '目标文件夹已有同名图片' });
        fs.renameSync(src, dest);
        const newRel = path.relative(imagesDir(), dest).replace(/\\/g, '/');
        return JSON.stringify({ ok: true, url: imageUrlFromRel(newRel), name: path.basename(dest), path: dest, error: '' });
      } catch (e) { return JSON.stringify({ ok: false, error: e.message || String(e) }); }
    }
    case 'delete-image': {
      try {
        const rel = imageRelFromUrl(args[0]);
        const file = safeResolve(imagesDir(), rel);
        if (file && fs.existsSync(file)) fs.unlinkSync(file);
      } catch (_) { }
      return true;
    }
    case 'delete-video': {
      const file = resolveMediaFromUrl(args[0]);
      if (file && fs.existsSync(file)) { try { fs.unlinkSync(file); } catch (_) { } }
      else {
        try {
          const p = decodeURIComponent(new URL(String(args[0]), localOrigin).pathname || '');
          const name = safeName(path.basename(p), '');
          if (name) {
            for (const f of [path.join(mediaRoot(), name), path.join(videosDir(), name), path.join(imagesDir(), name)]) {
              if (isInside(mediaRoot(), f) && fs.existsSync(f)) { try { fs.unlinkSync(f); } catch (_) { } }
            }
          }
        } catch (_) { }
      }
      return true;
    }
    case 'save-memo': {
      try {
        const name = safeName(args[0] || '备忘.md', '备忘.md');
        const content = String(args[1] || '');
        const folder = desktopState.folders.memo || memosDefaultDir();
        ensureDir(folder);
        const target = path.join(folder, /\.(md|txt|json)$/i.test(name) ? name : (name + '.txt'));
        atomicWriteFileSync(target, content, 'utf8');
        return JSON.stringify({ ok: true, name: path.basename(target), path: target, uri: '', location: desktopState.folders.memo ? '所选文件夹' : 'App 备忘录目录', error: '' });
      } catch (e) { return JSON.stringify({ ok: false, error: e.message || String(e) }); }
    }
    case 'delete-memo': {
      try {
        const p = args[1] || args[0] || '';
        const full = path.resolve(String(p));
        const allowedRoots = [desktopState.folders.memo, memosDefaultDir()].filter(Boolean);
        if (allowedRoots.some(root => isInside(root, full)) && fs.existsSync(full)) fs.unlinkSync(full);
      } catch (_) { }
      return true;
    }
    case 'restore-media-file': {
      try {
        const folder = safeRelPath(args[0], '');
        const name = safeName(args[1], 'file.bin');
        const buf = Buffer.from(String(args[2] || ''), 'base64');
        if (!folder) return false;
        const dir = safeResolve(mediaRoot(), folder);
        if (!dir) return false;
        ensureDir(dir);
        const target = path.join(dir, name);
        if (!isInside(mediaRoot(), target)) return false;
        atomicWriteFileSync(target, buf);
        return true;
      } catch (_) { return false; }
    }
    case 'save-diary-photo': {
      return saveNativePhotoDataUrl(args[0], 'diary', 'onNativeDiaryPhoto');
    }
    case 'save-wall-photo': {
      return saveNativePhotoDataUrl(args[0], 'wall', 'onNativeWallPhoto');
    }
    case 'restore-image-file': {
      try {
        const name = safeName(args[0], 'image.jpg');
        const buf = Buffer.from(String(args[1] || ''), 'base64');
        ensureDir(imagesDir());
        const target = path.join(imagesDir(), name);
        if (!isInside(imagesDir(), target)) return false;
        atomicWriteFileSync(target, buf);
        return true;
      } catch (_) { return false; }
    }
    case 'save-restore-file': {
      try {
        if (!desktopState.restoreTree) return false;
        const rel = safeRelPath(args[0], '');
        if (!rel) return false;
        const target = path.resolve(desktopState.restoreTree, rel);
        if (!isInside(desktopState.restoreTree, target)) return false;
        ensureDir(path.dirname(target));
        atomicWriteFileSync(target, Buffer.from(String(args[1] || ''), 'base64'));
        return true;
      } catch (_) { return false; }
    }
    case 'get-memory-info': return JSON.stringify(memoryInfo());
    case 'get-video-storage-info': return JSON.stringify(videoStorageInfo());
    case 'get-storage-breakdown': return JSON.stringify(storageBreakdownInfo());
    case 'get-hardware-info': return JSON.stringify(hardwareInfo());
    case 'get-locale-state': return JSON.stringify(localeState());
    case 'set-app-locale': {
      const tag = String(args[0] || '');
      const follow = !!args[1];
      desktopState.locale = { saved: tag, chosen: true, followSystem: follow };
      saveDesktopState();
      return true;
    }
    case 'webdav-upload': return webdavUpload(args[0], args[1], args[2], args[3]);
    case 'webdav-download': return webdavDownload(args[0], args[1], args[2]);
    default: throw new Error('未知桌面桥接操作: ' + action);
  }
}

async function handleAsync(action, args) {
  ensureDirs();
  switch (action) {
    case 'storage-breakdown': {
      startDesktopStorageBreakdown(args && args[0] ? String(args[0]) : '');
      return true;
    }
    /* v3.129: preload 通过 invoke('bridge-async') 调用日记/成果墙照片保存；此前只在同步 handleBridge
       中注册，导致桌面端选择成品图后等待 15 秒超时并提示保存失败（成果墙看起来没反应）。 */
    case 'download-desktop-update': {
      const url = String(args[0] || '');
      const rawName = path.basename(String(args[1] || 'MenuApp-update.exe'));
      const safe = rawName.replace(/[^A-Za-z0-9._-]/g, '_') || 'MenuApp-update.exe';
      if (!/^https:\/\//i.test(url) || !/\.exe$/i.test(safe)) return { ok: false, error: '更新地址无效' };
      const sha = String(args[2] || '').toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(sha)) return { ok: false, error: '缺少 SHA-256，已拒绝下载' };
      const dir = path.join(downloadsDir(), 'MenuApp-Updates');
      ensureDir(dir);
      const dest = path.join(dir, safe);
      const part = dest + '.part';
      let res;
      try { res = await fetch(url, { redirect: 'follow' }); }
      catch (e) { notifyJs('onNativeUpdateError', ['下载失败：' + (e.message || e)]); return { ok: false, error: e.message || String(e) }; }
      if (!res.ok || !res.body) { notifyJs('onNativeUpdateError', ['HTTP ' + res.status]); return { ok: false, error: 'HTTP ' + res.status }; }
      const total = Number(res.headers.get('content-length') || 0);
      const hash = crypto.createHash('sha256');
      const out = fs.createWriteStream(part);
      const reader = res.body.getReader();
      let done = 0, lastPct = -1;
      try {
        for (;;) {
          const r = await reader.read();
          if (r.done) break;
          const chunk = Buffer.from(r.value);
          hash.update(chunk);
          if (!out.write(chunk)) await new Promise(r2 => out.once('drain', r2));
          done += chunk.length;
          const pct = total > 0 ? Math.floor(done * 100 / total) : -1;
          if (pct !== lastPct) { lastPct = pct; notifyJs('onNativeUpdateProgress', [String(pct), String(done), String(total)]); }
        }
        await new Promise((resolve, reject) => out.end(err => err ? reject(err) : resolve()));
      } catch (e) {
        try { out.destroy(); } catch (_) { /* 更新下载失败时保留原文件 */ }
        try { fs.unlinkSync(part); } catch (_) { /* 更新下载失败时保留原文件 */ }
        notifyJs('onNativeUpdateError', ['下载中断：' + (e.message || e)]);
        return { ok: false, error: e.message || String(e) };
      }
      const digest = hash.digest('hex');
      if (digest !== sha) {
        try { fs.unlinkSync(part); } catch (_) { /* 更新下载失败时保留原文件 */ }
        notifyJs('onNativeUpdateError', ['SHA-256 校验失败，已删除下载文件']);
        return { ok: false, error: 'SHA-256 mismatch' };
      }
      try { fs.renameSync(part, dest); } catch (_) { try { fs.copyFileSync(part, dest); fs.unlinkSync(part); } catch (_) { /* 更新下载失败时保留原文件 */ } }
      notifyJs('onNativeUpdateProgress', ['100', String(done), String(total || done), 'verified']);
      await new Promise(r => setTimeout(r, 120));
      notifyJs('onNativeDesktopUpdateReady', [dest, safe]);
      return { ok: true, path: dest, name: safe, sha256: digest };
    }
    case 'save-wall-photo': {
      return saveNativePhotoDataUrl(args[0], 'wall', 'onNativeWallPhoto');
    }
    case 'save-diary-photo': {
      return saveNativePhotoDataUrl(args[0], 'diary', 'onNativeDiaryPhoto');
    }
    case 'pick-image': {
      const res = await dialog.showOpenDialog(mainWindow, {
        title: '选择菜品图片', properties: ['openFile', 'multiSelections'],
        filters: [{ name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }]
      });
      if (!res.canceled && res.filePaths.length) {
        for (const src of res.filePaths) {
          try {
            const r = copyFileToImages(src, path.basename(src));
            notifyJs('onNativeImagePicked', [r.stored, imageUrlFromRel(r.stored), r.size]);
          } catch (e) { notifyJs('onNativeImagePicked', ['', '', 0]); }
        }
      }
      return true;
    }
    case 'pick-video': {
      const res = await dialog.showOpenDialog(mainWindow, {
        title: '选择菜品视频', properties: ['openFile'],
        filters: [{ name: '视频', extensions: ['mp4', 'webm', 'mov', 'm4v', 'mkv'] }]
      });
      if (!res.canceled && res.filePaths.length) {
        try {
          const src = res.filePaths[0];
          const originalName = path.basename(src);
          const r = copyFileToVideos(src, originalName);
          const chosenFolder = desktopState.folders.video;
          if (chosenFolder) {
            try { ensureDir(chosenFolder); fs.copyFileSync(src, path.join(chosenFolder, safeName(originalName, 'video.mp4'))); } catch (_) { }
          }
          notifyJs('onNativeVideoPicked', [originalName, originMediaUrl('videos/' + r.stored), r.size]);
        } catch (e) { notifyJs('onNativeVideoPicked', ['', '', 0]); }
      }
      return true;
    }
    case 'import-image-data': {
      const dishId = String(args[0] || ''), index = String(args[1] || '');
      const parsed = parseDataUrl(args[2]);
      if (!parsed) { notifyJs('onNativeImageMigrated', [dishId, index, '', '', 0]); return false; }
      const ext = mimeToExt(parsed.mime, '.jpg');
      const dest = uniqueFile(imagesDir(), 'img', ext);
      atomicWriteFileSync(dest, parsed.buf);
      const stored = path.basename(dest);
      notifyJs('onNativeImageMigrated', [dishId, index, imageUrlFromRel(stored), stored, parsed.buf.length]);
      return true;
    }
    case 'import-video-data': {
      const dishId = String(args[0] || ''), originalName = String(args[1] || '');
      const parsed = parseDataUrl(args[2]);
      if (!parsed) { notifyJs('onNativeVideoMigrated', [dishId, '', originalName, 0]); return false; }
      const ext = path.extname(originalName) || mimeToExt(parsed.mime, '.mp4');
      const dest = uniqueFile(videosDir(), 'v', ext);
      atomicWriteFileSync(dest, parsed.buf);
      notifyJs('onNativeVideoMigrated', [dishId, originMediaUrl('videos/' + path.basename(dest)), originalName || path.basename(dest), parsed.buf.length]);
      return true;
    }
    case 'pick-folder': {
      const kind = String(args[0] || '');
      const res = await dialog.showOpenDialog(mainWindow, { title: '选择保存文件夹', properties: ['openDirectory', 'createDirectory'] });
      if (!res.canceled && res.filePaths.length) {
        desktopState.folders[kind] = res.filePaths[0];
        saveDesktopState();
        notifyJs('onNativeFolderPicked', [kind, path.basename(res.filePaths[0])]);
      }
      return true;
    }
    case 'choose-restore-tree': {
      const res = await dialog.showOpenDialog(mainWindow, { title: '选择恢复目录', properties: ['openDirectory', 'createDirectory'] });
      if (!res.canceled && res.filePaths.length) {
        desktopState.restoreTree = res.filePaths[0];
        saveDesktopState();
        notifyJs('onRestoreTreePicked', [path.basename(res.filePaths[0])]);
      }
      return true;
    }
    case 'save-backup-document': {
      const json = String(args[0] || ''), name = safeName(args[1], '菜单完整备份.json');
      const res = await dialog.showSaveDialog(mainWindow, { title: '保存完整备份', defaultPath: path.join(downloadsDir(), name), filters: [{ name: 'JSON 备份', extensions: ['json'] }] });
      if (res.canceled || !res.filePath) { notifyJs('onCloudBackupSaved', ['']); return true; }
      try {
        ensureDir(path.dirname(res.filePath));
        atomicWriteFileSync(res.filePath, json, 'utf8');
        notifyJs('onCloudBackupSaved', [path.basename(res.filePath)]);
      } catch (e) { notifyJs('onCloudBackupError', [e.message || String(e)]); }
      return true;
    }
    case 'share-backup-cloud': {
      const json = String(args[0] || ''), name = safeName(args[1], '菜单完整备份.json');
      const res = await dialog.showSaveDialog(mainWindow, { title: '保存完整备份到网盘同步目录', defaultPath: path.join(downloadsDir(), name), filters: [{ name: 'JSON 备份', extensions: ['json'] }] });
      if (res.canceled || !res.filePath) { notifyJs('onCloudBackupSaved', ['']); return true; }
      try {
        ensureDir(path.dirname(res.filePath));
        atomicWriteFileSync(res.filePath, json, 'utf8');
        notifyJs('onCloudBackupSaved', [path.basename(res.filePath)]);
      } catch (e) { notifyJs('onCloudBackupError', [e.message || String(e)]); }
      return true;
    }
    case 'fetch-update-json': {
      const url = String(args[0] || '');
      try {
        const r = await fetchChecked(url, ['api.github.com', 'github.com', 'raw.githubusercontent.com', 'gh-proxy.com', 'ghproxy.net'], { 'User-Agent': 'MenuApp-Desktop/' + APP_VERSION, 'Accept': 'application/vnd.github+json' });
        notifyJs('onNativeUpdateJson', [url, r.ok ? '1' : '0', r.ok ? r.body : '']);
      } catch (e) { notifyJs('onNativeUpdateJson', [url, '0', e.message || '网络失败']); }
      return true;
    }
    case 'fetch-external-json': {
      const url = String(args[0] || '');
      try {
        const r = await fetchChecked(url, ['world.openfoodfacts.org', 'api.openfoodfacts.org', 'www.themealdb.com', 'themealdb.com', 'api.github.com'], { 'User-Agent': 'MenuApp-Desktop/' + APP_VERSION, 'Accept': 'application/json' });
        notifyJs('onNativeExternalJson', [url, r.ok ? '1' : '0', r.ok ? r.body : '']);
      } catch (e) { notifyJs('onNativeExternalJson', [url, '0', e.message || '网络失败']); }
      return true;
    }
    case 'open-video': {
      const name = String(args[0] || ''), source = String(args[1] || '');
      let target = '';
      try {
        if (/^data:video\//i.test(source)) {
          const parsed = parseDataUrl(source);
          if (parsed) {
            const tmpDir = path.join(userDataDir(), 'temp');
            ensureDir(tmpDir);
            target = uniqueFile(tmpDir, 'video', mimeToExt(parsed.mime, '.mp4'), safeName(name, 'video.mp4'));
            atomicWriteFileSync(target, parsed.buf);
          }
        } else if (/^https?:\/\//i.test(source)) {
          target = source;
        } else if (source.startsWith('/media/')) {
          target = resolveMediaFromUrl(source) || (localOrigin + source);
        } else if (source) {
          const file = resolveMediaFromUrl(source) || path.resolve(source);
          target = fs.existsSync(file) ? file : '';
        }
      } catch (_) { }
      if (target) { try { await shell.openExternal(target); } catch (_) { try { await shell.openPath(target); } catch (_) { } } }
      return true;
    }
    case 'open-folder': {
      ensureDirs();
      const kind = String(args[0] || 'media');
      let dir = mediaRoot();
      if (kind === 'videos') dir = videosDir();
      else if (kind === 'images') dir = imagesDir();
      else if (kind === 'downloads' || kind === 'download') dir = desktopState.folders.download || downloadsDir();
      else if (kind === 'memos' || kind === 'memo') dir = desktopState.folders.memo || memosDefaultDir();
      else if (desktopState.folders[kind]) dir = desktopState.folders[kind];
      else if (args[1] && desktopState.folders[String(args[1])]) dir = desktopState.folders[String(args[1])];
      ensureDir(dir);
      try { await shell.openPath(dir); } catch (_) { }
      return true;
    }
    case 'pick-music-folder': {
      const res = await dialog.showOpenDialog(mainWindow, { title: '选择音乐文件夹', properties: ['openDirectory', 'createDirectory'] });
      if (!res.canceled && res.filePaths.length) {
        desktopState.folders.music = res.filePaths[0];
        saveDesktopState();
        notifyJs('onNativeFolderPicked', ['music', path.basename(res.filePaths[0])]);
      }
      return true;
    }
    case 'pick-font-folder': {
      const res = await dialog.showOpenDialog(mainWindow, { title: '选择字体文件夹', properties: ['openDirectory', 'createDirectory'] });
      if (!res.canceled && res.filePaths.length) {
        desktopState.folders.font = res.filePaths[0];
        saveDesktopState();
        notifyJs('onNativeFolderPicked', ['font', path.basename(res.filePaths[0])]);
      }
      return true;
    }
    case 'export-migration-archive': return await desktopMigrationExport(String(args[0] || ''), String(args[1] || '{}'));
    case 'pick-migration-archive': return await desktopMigrationPick();
    case 'commit-migration-archive': {
      const result = desktopMigrationCommit(String(args[0] || ''));
      notifyJs('onMigrationArchiveCommitted', [JSON.stringify(result)]);
      return true;
    }
    case 'cancel-migration-archive': { desktopMigrationCancel(String(args[0] || '')); return true; }
    case 'exit-app': { app.quit(); return true; }
    default: throw new Error('未知桌面桥接操作: ' + action);
  }
}


/* ---------- v3.114 system reminders ---------- */
const desktopReminders = new Map();
function clearDesktopReminder(id) {
  const t = desktopReminders.get(id);
  if (t && t.timer) clearTimeout(t.timer);
  desktopReminders.delete(id);
}
function scheduleDesktopReminder(raw) {
  try {
    const r = JSON.parse(String(raw || '{}'));
    if (!r || !r.id || !r.title) return;
    clearDesktopReminder(r.id);
    if (r.enabled === false) return;
    const repeat = r.repeat || 'once';
    let at = Number(r.at) || 0;
    if (at <= 0) return;
    if (repeat !== 'once' && at < Date.now() - 1000) {
      const step = repeat === 'weekly' ? 7 * 86400000 : 86400000;
      while (at < Date.now()) at += step;
    }
    const arm = () => {
      const delay = at - Date.now();
      if (delay <= 0) return;
      const wait = Math.min(delay, 2147483000);
      const timer = setTimeout(() => {
        if (wait < delay) { arm(); return; }
        try {
          if (Notification.isSupported()) {
            new Notification({ title: r.title, body: r.body || ('菜单提醒：' + r.title), silent: false }).show();
          }
        } catch (_) { }
        if (repeat !== 'once') {
          const step = repeat === 'weekly' ? 7 * 86400000 : 86400000;
          let next = at + step;
          while (next <= Date.now()) next += step;
          r.at = next;
          scheduleDesktopReminder(JSON.stringify(r));
        } else {
          desktopReminders.delete(r.id);
        }
      }, wait);
      desktopReminders.set(r.id, { timer, data: r });
    };
    arm();
  } catch (_) { }
}
function registerReminderIpc() {
  ipcMain.on('reminder-cancel-all', () => {
    for (const id of Array.from(desktopReminders.keys())) clearDesktopReminder(id);
  });
  ipcMain.on('reminder-schedule', (_event, raw) => { scheduleDesktopReminder(raw); });
  ipcMain.on('reminder-test', (_event, title, body) => {
    try {
      if (Notification.isSupported()) new Notification({ title: title || '菜单提醒', body: body || '通知测试' }).show();
    } catch (_) { }
  });
}

function registerIpc() {
  ipcMain.on('bridge-sync', (event, action, args) => {
    try {
      event.returnValue = handleSync(String(action || ''), Array.isArray(args) ? args : []);
    } catch (e) {
      const actionStr = String(action || '');
      if (['rename-image', 'move-image', 'save-memo'].includes(actionStr)) event.returnValue = JSON.stringify({ ok: false, error: e.message || String(e) });
      else if (actionStr === 'save-file' || actionStr === 'save-file-ex') event.returnValue = '__ERROR__:' + (e.message || String(e));
      else if (actionStr === 'webdav-upload') event.returnValue = JSON.stringify({ ok: false, status: 0, message: e.message || String(e) });
      else if (actionStr === 'webdav-download') event.returnValue = JSON.stringify({ ok: false, status: 0, message: e.message || String(e), data: '' });
      else if (actionStr === 'get-memory-info' || actionStr === 'get-video-storage-info' || actionStr === 'get-storage-breakdown' || actionStr === 'get-hardware-info' || actionStr === 'get-locale-state') event.returnValue = '{}';
      else event.returnValue = '';
    }
  });
  ipcMain.handle('bridge-async', async (event, action, args) => {
    try { return await handleAsync(String(action || ''), Array.isArray(args) ? args : []); }
    catch (e) { return { ok: false, error: e.message || String(e) }; }
  });
  registerReminderIpc();
  ipcMain.on('bridge-clear-cache', async () => {
    const before = JSON.stringify(memoryInfo());
    try { await session.defaultSession.clearCache(); } catch (_) { }
    notifyJs('onNativeCacheCleared', [before, JSON.stringify(memoryInfo())]);
  });
}

function createWindow() {
  const iconPath = path.join(__dirname, 'build', 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 880,
    minWidth: 960,
    minHeight: 660,
    title: '菜单',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#faf7f2',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });
  mainWindow.loadURL(localOrigin + '/index.html');
  if (process.argv.includes('--smoke-test')) {
    // v3.152 CI 桌面打包启动冒烟：页面加载完成后打印标记并自动退出
    mainWindow.webContents.once('did-finish-load', () => {
      console.log('DESKTOP_SMOKE_OK');
      setTimeout(() => { isQuitting = true; app.quit(); }, 300);
    });
  }
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      const target = new URL(url);
      if (target.origin !== localOrigin) {
        event.preventDefault();
        if (/^https?:\/\//i.test(url)) shell.openExternal(url);
      }
    } catch (_) { event.preventDefault(); }
  });
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    }
  });
  mainWindow.on('close', (event) => {
    if (isQuitting) return;
    if (tray && shellPrefs().closeToTray !== false) { event.preventDefault(); mainWindow.hide(); }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  app.whenReady().then(async () => {
    app.setAppUserModelId(APP_ID);
    ensureDirs();
    loadDesktopState();
    Menu.setApplicationMenu(null);
    registerIpc();
    await createLocalServer();
    createWindow();
    setupDesktopShell();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  }).catch((e) => {
    dialog.showErrorBox('菜单桌面版启动失败', e && e.message ? e.message : String(e));
    app.quit();
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
app.on('before-quit', () => {
  isQuitting = true;
  try { globalShortcut.unregisterAll(); } catch (e) { console.warn('注销快捷键失败', e && e.message); }
  if (server) { try { server.close(); } catch (_) { } }
});