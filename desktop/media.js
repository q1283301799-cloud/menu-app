/* Menu App Desktop v3.155：路径 / 媒体 URL / 缩略图 / 本地静态服务 / 存储总览 / 硬件与语言环境模块（由 main.js 装配） */
'use strict';
function createMediaModule(ctx){
  const { app, fs, path, os, http, crypto, nativeImage, shell, screen, atomicWriteFileSync, APP_VERSION, VERSION_CODE } = ctx;
  let server = null;
  let storageBootstrapped = false;
function assetsDir() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'assets');
  return path.join(__dirname, '..', 'android', 'app', 'assets');
}
function userDataDir() { return app.getPath('userData'); }
function mediaRoot() { return path.join(userDataDir(), 'menu-app'); }
function imagesDir() { return path.join(mediaRoot(), 'images'); }
function videosDir() { return path.join(mediaRoot(), 'videos'); }
function memosDefaultDir() { return path.join(mediaRoot(), 'memos'); }
function downloadsDir() { return path.join(mediaRoot(), 'downloads'); }
function stateFilePath() { return path.join(userDataDir(), 'desktop-state.json'); }

function ensureDir(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch(_){ reportMenuError('media', _); }
}
function loadDesktopState() {
  const applyState = (raw) => {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return false;
    ctx.desktopState = {
      folders: (obj.folders && typeof obj.folders === 'object') ? obj.folders : {},
      restoreTree: typeof obj.restoreTree === 'string' ? obj.restoreTree : '',
      locale: (obj.locale && typeof obj.locale === 'object') ? obj.locale : { saved: '', chosen: false, followSystem: false }
    };
    return true;
  };
  try {
    if (applyState(fs.readFileSync(stateFilePath(), 'utf8'))) return;
  } catch (e) { void e; }
  // v3.127: 主配置文件损坏/半写时回退到上一次成功的 .bak，避免静默重置文件夹配置
  try { applyState(fs.readFileSync(stateFilePath() + '.bak', 'utf8')); } catch(_){ reportMenuError('media', _); }
}
function saveDesktopState() {
  try {
    ensureDir(userDataDir());
    const fp = stateFilePath();
    // v3.127: 先备份当前有效文件，再原子替换（临时文件 + fsync + rename）
    try { if (fs.existsSync(fp)) fs.copyFileSync(fp, fp + '.bak'); } catch(_){ reportMenuError('media', _); }
    atomicWriteFileSync(fp, JSON.stringify(ctx.desktopState, null, 2), 'utf8');
  } catch (e) { void e; }
}
function recipesDir() { return path.join(mediaRoot(), 'recipes'); }
function backupsDir() { return path.join(mediaRoot(), 'backups'); }
function exportsDir() { return path.join(mediaRoot(), 'exports'); }
function ensureDirs() {
  const subDirs = ['images/recipes', 'images/diary', 'images/wall', 'images/drafts', 'images/trash', 'images/thumbs',
    'videos/recipes', 'videos/diary', 'videos/wall', 'videos/drafts', 'videos/trash', 'backups/auto', 'backups/manual', 'trash'];
  [userDataDir(), mediaRoot(), imagesDir(), videosDir(), memosDefaultDir(), recipesDir(), backupsDir(), exportsDir(),
    path.join(mediaRoot(), 'fonts'), path.join(mediaRoot(), 'books'), path.join(mediaRoot(), 'music'), path.join(mediaRoot(), 'pdfbooks'), path.join(mediaRoot(), 'downloads')].forEach(ensureDir);
  subDirs.forEach(rel => ensureDir(path.join(mediaRoot(), rel)));
  if (!storageBootstrapped) {
    storageBootstrapped = true;
    try { storageFiles.migrateLegacy(); } catch (e) { console.warn('storage migration failed', e && e.message); }
    try { storageFiles.writeManifest(); } catch (e) { console.warn('storage manifest failed', e && e.message); }
  }
}
function desktopFolderFor(kind) {
  const k = String(kind || '').trim().toLowerCase();
  if (k === 'root' || k === 'app') return mediaRoot();
  if (k === 'images' || k === 'image' || k === 'wall' || k === 'diary') return imagesDir();
  if (k === 'videos' || k === 'video') return videosDir();
  if (k === 'recipes' || k === 'recipe') return recipesDir();
  if (k === 'memos' || k === 'memo') return memosDefaultDir();
  if (k === 'downloads' || k === 'download') return downloadsDir();
  if (k === 'p2p') return path.join(downloadsDir(), 'p2p');
  if (k === 'backups' || k === 'backup') return backupsDir();
  if (k === 'exports' || k === 'export' || k === 'body' || k === 'drinks') return exportsDir();
  if (k === 'fonts' || k === 'font') return path.join(mediaRoot(), 'fonts');
  if (k === 'books' || k === 'book') return path.join(mediaRoot(), 'books');
  if (k === 'music' || k === 'audio') return path.join(mediaRoot(), 'music');
  if (k === 'pdfbooks') return path.join(mediaRoot(), 'pdfbooks');
  if (k === 'trash') return path.join(mediaRoot(), 'trash');
  return null;
}
function storageLocationsInfo() { return desktopStorageLocationsData(); }
function listAppFolder(kind) {
  try { return JSON.stringify(storageFiles.browseFolder(kind, '')); }
  catch (e) { return JSON.stringify({ ok:false, files:[], error:String((e && e.message) || e) }); }
}
function browseAppFolder(kind, rel) { return JSON.stringify(storageFiles.browseFolder(kind, rel)); }
function renameAppEntry(kind, rel, newName) { return JSON.stringify(storageFiles.renameEntry(kind, rel, newName)); }
function moveAppEntry(kind, rel, destRel) { return JSON.stringify(storageFiles.moveEntry(kind, rel, destRel)); }
function deleteAppEntry(kind, rel) { return JSON.stringify(storageFiles.deleteEntry(kind, rel)); }
function exportAppFolderZip(kind) { return JSON.stringify(storageFiles.exportFolderZip(kind)); }
function storageManifestInfo() { return storageFiles.info(); }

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
  return ctx.localOrigin + '/media/' + encodeMediaRel(rel);
}
function imageUrlFromRel(rel) {
  return ctx.localOrigin + '/media/images/' + encodeMediaRel(String(rel).replace(/\\/g, '/'));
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
  const u = new URL(String(url), ctx.localOrigin);
  const p = decodeURIComponent(u.pathname || '');
  if (!p.startsWith('/media/images/')) throw new Error('不是应用内图片地址');
  const rel = p.slice('/media/images/'.length);
  if (!rel) throw new Error('图片地址为空');
  return rel;
}
function resolveMediaFromUrl(url) {
  try {
    const u = new URL(String(url), ctx.localOrigin);
    const p = decodeURIComponent(u.pathname || '');
    if (p.startsWith('/media/images/')) return safeResolve(imagesDir(), p.slice('/media/images/'.length));
    if (p.startsWith('/media/videos/')) return safeResolve(videosDir(), p.slice('/media/videos/'.length));
    if (p.startsWith('/media/')) return safeResolve(mediaRoot(), p.slice('/media/'.length));
    if (p.startsWith('/custom-media/') && ctx.customMediaResolveUrl) return ctx.customMediaResolveUrl(url);
  } catch (e) { void e; }
  return '';
}

const storageFiles = require('./storage-files.js')(ctx, {
  fs, path, userDataDir, mediaRoot, imagesDir, videosDir, memosDefaultDir, downloadsDir, recipesDir, backupsDir, exportsDir,
  ensureDir, isInside, desktopFolderFor, atomicWriteFileSync, APP_VERSION, originMediaUrl
});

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
    try { fs.renameSync(part, dest); } catch (_) { try { fs.unlinkSync(part); } catch(_){ reportMenuError('media', _); } return fs.existsSync(dest) ? dest : ''; }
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
      if (pathname.startsWith('/custom-media/') && ctx.customMediaServe) { ctx.customMediaServe(pathname, req, res); return; }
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
      ctx.localOrigin = 'http://127.0.0.1:' + port;
      resolve(port);
    });
  });
}

function memoryInfo() {
  let storageFree = 0;
  try { const st = fs.statfsSync(userDataDir()); storageFree = Number(st.bavail) * Number(st.bsize); } catch(_){ reportMenuError('media', _); }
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
  try { const st = fs.statfsSync(dir); free = Number(st.bavail) * Number(st.bsize); total = Number(st.blocks) * Number(st.bsize); } catch(_){ reportMenuError('media', _); }
  return { ok: true, free, total, dir };
}

const DESKTOP_STORAGE_FOLDER_KINDS = ['backup','export','video','image','memo','download','books','music','font','body','restore'];
  const reportMenuError = (typeof ctx.reportMenuError === 'function') ? ctx.reportMenuError : function(scope, e){ try { console.warn('[menu-app][' + scope + '] ' + ((e && e.message) || e)); } catch (_) { /* ignore */ } };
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
  if (r.startsWith('images/') || r.startsWith('images')) return 'images';
  if (r.startsWith('videos/') || r.startsWith('videos')) return 'videos';
  if (r.startsWith('memos/')) return 'memos';
  if (r.startsWith('music/')) return 'audio';
  if (r.startsWith('pdfbooks/') || r.startsWith('books/')) return 'books';
  if (r.startsWith('fonts/')) return 'fonts';
  if (r.startsWith('trash/')) return 'other';
  if (r.startsWith('recipes/') || r.startsWith('backups/') || r.startsWith('exports/') || r.startsWith('downloads/')) return 'documents';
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
  try { s = (fs.realpathSync.native || fs.realpathSync)(s); } catch(_){ reportMenuError('media', _); }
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
    try { root = (fs.realpathSync.native || fs.realpathSync)(root); } catch(_){ reportMenuError('media', _); }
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
  const folders = (ctx.desktopState && ctx.desktopState.folders) || {};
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
  } catch (e) { void e; }
  return { total, free };
}
function desktopStorageLocationsData() {
  const locs = [
    { key:'appdata', label:'业务数据（菜品/日记/设置/草稿/回收站）', path:path.join(userDataDir(), 'Local Storage / IndexedDB'), kind:'storage' },
    { key:'root', label:'应用资源根目录（menu-app）', path:mediaRoot(), kind:'folder' },
    { key:'videos', label:'视频', path:path.join(mediaRoot(), 'videos'), kind:'folder' },
    { key:'images', label:'图片（菜品/日记/成果墙）', path:path.join(mediaRoot(), 'images'), kind:'folder' },
    { key:'recipes', label:'菜品库导出', path:path.join(mediaRoot(), 'recipes'), kind:'folder' },
    { key:'memos', label:'备忘录', path:path.join(mediaRoot(), 'memos'), kind:'folder' },
    { key:'downloads', label:'下载资源', path:path.join(mediaRoot(), 'downloads'), kind:'folder' },
    { key:'backups', label:'备份', path:path.join(mediaRoot(), 'backups'), kind:'folder' },
    { key:'exports', label:'导出', path:path.join(mediaRoot(), 'exports'), kind:'folder' },
    { key:'fonts', label:'字体', path:path.join(mediaRoot(), 'fonts'), kind:'folder' },
    { key:'books', label:'书库导出', path:path.join(mediaRoot(), 'books'), kind:'folder' },
    { key:'music', label:'音乐', path:path.join(mediaRoot(), 'music'), kind:'folder' },
    { key:'pdfbooks', label:'PDF 图片书', path:path.join(mediaRoot(), 'pdfbooks'), kind:'folder' },
    { key:'trash', label:'文件回收站', path:path.join(mediaRoot(), 'trash'), kind:'folder' }
  ];
  return { rootDir: mediaRoot(), locations: locs };
}
function desktopStorageBreakdownFromBuckets(buckets, budget, plan) {
  const cap = desktopStorageCapacity(plan);
  const categories = Array.from(buckets.values()).filter(c => c.files > 0);
  const loc = desktopStorageLocationsData();
  let mi = {};
  try { if (typeof storageManifestInfo === 'function') mi = storageManifestInfo() || {}; } catch (e) { mi = {}; }
  const mf = mi.manifest || {};
  return { ok: true, source: 'desktop', total: cap.total, free: cap.free, truncated: !!budget.truncated, categories,
    rootDir: loc.rootDir, locations: loc.locations, scannedAt: Date.now(),
    manifestSchema: Number(mf.schemaVersion) || 0, migrationStatus: (mf.migration && mf.migration.status) || '' };
}
function storageBreakdownInfo() {
  const buckets = new Map();
  const budget = { left: 200000, entries: 400000, truncated: false };
  const plan = desktopStorageScanPlan();
  for (const t of plan) {
    try { scanDesktopStorageDir(t.root, buckets, budget, t.fixedKey, t.excludeKeys); } catch(_){ reportMenuError('media', _); }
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
      try { if (handle) await handle.close(); } catch(_){ /* for-await 已自动关闭 Dir，忽略重复 close */ }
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
    } catch (e) { void e; }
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
    ctx.notifyJs('onStorageBreakdown', [JSON.stringify(info)]);
  } catch (e) {
    if (seq === desktopStorageScanSeq) {
      const out = { ok: false, source: 'desktop', message: String((e && e.message) || e) };
      if (rid) out.requestId = rid;
      try { ctx.notifyJs('onStorageBreakdown', [JSON.stringify(out)]); } catch(_){ reportMenuError('media', _); }
    }
  }
}
function hardwareInfo() {
  const cpus = os.cpus() || [];
  const mem = process.memoryUsage();
  let storageFree = 0, storageTotal = 0;
  try { const st = fs.statfsSync(userDataDir()); storageFree = Number(st.bavail) * Number(st.bsize); storageTotal = Number(st.blocks) * Number(st.bsize); } catch(_){ reportMenuError('media', _); }
  let screenW = 0, screenH = 0, scale = 1;
  try { const d = screen.getPrimaryDisplay(); screenW = d.size.width; screenH = d.size.height; scale = d.scaleFactor || 1; } catch(_){ reportMenuError('media', _); }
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
  const loc = ctx.desktopState.locale || {};
  return {
    saved: loc.saved || '',
    chosen: !!loc.chosen,
    followSystem: !!loc.followSystem,
    system: sys
  };
}

function notifyJs(name, args) {
  if (!ctx.mainWindow || ctx.mainWindow.isDestroyed()) return;
  try {
    // v3.143 contextIsolation+sandbox 后 preload 与页面隔离，回调必须在页面主世界执行
    const payload = JSON.stringify({ n: String(name || ''), a: Array.isArray(args) ? args : [] });
    ctx.mainWindow.webContents.executeJavaScript(
      `(function(){var p=${payload};try{if(typeof window[p.n]==='function')window[p.n].apply(window,p.a);}catch(e){console.error('native callback failed',e);}})();`,
      true
    ).catch(() => { });
  } catch (e) { void e; }
}
  function deleteMediaUrl(url) {
    try {
      if (String(url || '').includes('/custom-media/') && ctx.customMediaDeleteUrl) return ctx.customMediaDeleteUrl(url);
      const file = resolveMediaFromUrl(String(url || ''));
      if (!file || !isInside(mediaRoot(), file)) return false;
      if (!fs.existsSync(file)) return false;
      const st = fs.statSync(file);
      if (!st.isFile()) return false;
      fs.unlinkSync(file);
      return true;
    } catch (_) { return false; }
  }
  function listMediaFiles() {
    const out = [];
    const walk = (dir, relPrefix, type) => {
      try {
        if (!dir || !fs.existsSync(dir)) return;
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const ent of entries) {
          const full = path.join(dir, ent.name);
          const rel = relPrefix ? relPrefix + '/' + ent.name : ent.name;
          if (ent.isDirectory()) walk(full, rel, type);
          else if (ent.isFile()) {
            try {
              const st = fs.statSync(full);
              out.push({ name: ent.name, url: ctx.localOrigin + '/media/' + rel.split('/').map(encodeURIComponent).join('/'), type, size: st.size, mtime: st.mtimeMs });
            } catch (e) { void e; }
          }
        }
      } catch (e) { void e; }
    };
    const imgRoot = imagesDir();
    const vidRoot = videosDir();
    walk(imgRoot, 'images', 'image');
    walk(vidRoot, 'videos', 'video');
    if (ctx.customMediaListFiles) out.push.apply(out, ctx.customMediaListFiles());
    return JSON.stringify({ ok: true, files: out });
  }
  async function handleOpenVideo(args) {
    const name = String(args[0] || ''), source = String(args[1] || '');
    let target = '';
    try {
      if (/^data:video\//i.test(source)) {
        const parsed = parseDataUrl(source);
        if (parsed) {
          const tmpDir = path.join(userDataDir(), 'temp');
          ensureDir(tmpDir);
          target = uniqueFile(tmpDir, 'video', mimeToExt(parsed.mime, '.mp4'), safeName(name, 'video.mp4'));
          ctx.atomicWriteFileSync(target, parsed.buf);
        }
      } else if (/^https?:\/\//i.test(source)) { target = source; }
      else if (source.startsWith('/media/')) { target = resolveMediaFromUrl(source) || (ctx.localOrigin + source); }
      else if (source.startsWith('/custom-media/')) { target = resolveMediaFromUrl(source) || ''; }
      else if (source) { const file = resolveMediaFromUrl(source) || path.resolve(source); target = fs.existsSync(file) ? file : ''; }
    } catch (e) { void e; }
    if (target) { try { await shell.openExternal(target); } catch (_) { try { await shell.openPath(target); } catch(_){ reportMenuError('media', _); } } }
    return true;
  }
  async function handleOpenFolder(args) {
    ensureDirs();
    const kind = String(args[0] || 'media');
    let dir = desktopFolderFor(kind) || mediaRoot();
    if (!desktopFolderFor(kind) && args[1] && ctx.desktopState && ctx.desktopState.folders && ctx.desktopState.folders[String(args[1])]) dir = ctx.desktopState.folders[String(args[1])];
    ensureDir(dir);
    try { await shell.openPath(dir); } catch(_){ reportMenuError('media', _); }
    return true;
  }

  return {
    assetsDir, userDataDir, mediaRoot, imagesDir, videosDir, memosDefaultDir, downloadsDir, recipesDir, backupsDir, exportsDir, stateFilePath,
    ensureDir, loadDesktopState, saveDesktopState, ensureDirs, storageLocationsInfo, listAppFolder, desktopFolderFor,
    browseAppFolder, renameAppEntry, moveAppEntry, deleteAppEntry, exportAppFolderZip, storageManifestInfo,
    safeName, safeRelPath, isInside, safeResolve, uniqueFile, encodeMediaRel, originMediaUrl, imageUrlFromRel,
    parseDataUrl, mimeToExt, imageRelFromUrl, resolveMediaFromUrl, mimeFor, ensureDesktopThumb, serveFile,
    createLocalServer, closeLocalServer: () => { if (server) { try { server.close(); } catch(_){ reportMenuError('media', _); } } },
    memoryInfo, videoStorageInfo, storageBreakdownInfo, startDesktopStorageBreakdown,
    hardwareInfo, localeState, notifyJs, handleOpenVideo, handleOpenFolder, deleteMediaUrl, listMediaFiles
  };
}
module.exports = createMediaModule;
