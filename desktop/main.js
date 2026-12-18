/* Menu App Desktop (Electron) main process.
 * Serves the shared H5 assets on a local loopback server and provides the
 * AndroidBridge-compatible desktop bridge used by the frontend. */
'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, session, screen, net } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const APP_VERSION = '3.109';
const VERSION_CODE = '130';
const APP_ID = 'com.dsh.menu.desktop';

let localOrigin = '';
let mainWindow = null;
let server = null;
let desktopState = { folders: {}, restoreTree: '', locale: { saved: '', chosen: false, followSystem: false } };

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
  try {
    const raw = fs.readFileSync(stateFilePath(), 'utf8');
    const obj = JSON.parse(raw);
    if (obj && typeof obj === 'object') {
      desktopState = {
        folders: (obj.folders && typeof obj.folders === 'object') ? obj.folders : {},
        restoreTree: typeof obj.restoreTree === 'string' ? obj.restoreTree : '',
        locale: (obj.locale && typeof obj.locale === 'object') ? obj.locale : { saved: '', chosen: false, followSystem: false }
      };
    }
  } catch (_) { }
}
function saveDesktopState() {
  try {
    ensureDir(userDataDir());
    fs.writeFileSync(stateFilePath(), JSON.stringify(desktopState, null, 2), 'utf8');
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
  try { mainWindow.webContents.send('native-callback', name, args || []); } catch (_) { }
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
      fs.writeFileSync(target, buf);
      return { ok: true, path: target };
    }
    case 'save-file-ex': {
      const name = safeName(args[0], '导出文件.bin');
      const base64 = String(args[1] || '');
      const kind = String(args[2] || '');
      const folder = desktopState.folders[kind] || downloadsDir();
      ensureDir(folder);
      const target = path.join(folder, name);
      fs.writeFileSync(target, Buffer.from(base64, 'base64'));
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
        fs.writeFileSync(target, content, 'utf8');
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
        fs.writeFileSync(target, buf);
        return true;
      } catch (_) { return false; }
    }
    case 'restore-image-file': {
      try {
        const name = safeName(args[0], 'image.jpg');
        const buf = Buffer.from(String(args[1] || ''), 'base64');
        ensureDir(imagesDir());
        const target = path.join(imagesDir(), name);
        if (!isInside(imagesDir(), target)) return false;
        fs.writeFileSync(target, buf);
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
        fs.writeFileSync(target, Buffer.from(String(args[1] || ''), 'base64'));
        return true;
      } catch (_) { return false; }
    }
    case 'get-memory-info': return JSON.stringify(memoryInfo());
    case 'get-video-storage-info': return JSON.stringify(videoStorageInfo());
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
      fs.writeFileSync(dest, parsed.buf);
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
      fs.writeFileSync(dest, parsed.buf);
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
        fs.writeFileSync(res.filePath, json, 'utf8');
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
        fs.writeFileSync(res.filePath, json, 'utf8');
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
            fs.writeFileSync(target, parsed.buf);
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
    case 'exit-app': { app.quit(); return true; }
    default: throw new Error('未知桌面桥接操作: ' + action);
  }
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
      else if (actionStr === 'get-memory-info' || actionStr === 'get-video-storage-info' || actionStr === 'get-hardware-info' || actionStr === 'get-locale-state') event.returnValue = '{}';
      else event.returnValue = '';
    }
  });
  ipcMain.handle('bridge-async', async (event, action, args) => {
    try { return await handleAsync(String(action || ''), Array.isArray(args) ? args : []); }
    catch (e) { return { ok: false, error: e.message || String(e) }; }
  });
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
      contextIsolation: false,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });
  mainWindow.loadURL(localOrigin + '/index.html');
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
  if (server) { try { server.close(); } catch (_) { } }
});