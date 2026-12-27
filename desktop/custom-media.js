/* Menu App Desktop v3.159：自定义文件夹图片/视频枚举、本地受控读取与删除（不越过已选文件夹边界）。 */
'use strict';

function createCustomMediaModule(ctx) {
  const reportMenuError = (typeof ctx.reportMenuError === 'function') ? ctx.reportMenuError : function(scope, e){ try { console.warn('[menu-app][' + scope + '] ' + ((e && e.message) || e)); } catch (_) { /* ignore */ } };
  const { fs, path } = ctx;
  const KINDS = ['backup', 'export', 'video', 'image', 'memo', 'download', 'books', 'music', 'font', 'body', 'restore'];
  const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.heic', '.heif']);
  const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v', '.mkv', '.3gp']);
  const MAX_DEPTH = 12;
  const MAX_FILES = 5000;

  function folders() {
    return (ctx.desktopState && ctx.desktopState.folders && typeof ctx.desktopState.folders === 'object')
      ? ctx.desktopState.folders : {};
  }
  function pathKey(p) {
    const s = path.resolve(String(p || ''));
    return process.platform === 'win32' ? s.toLowerCase() : s;
  }
  function folderRoot(kind) {
    const raw = folders()[kind];
    if (!raw || typeof raw !== 'string') return '';
    try {
      const st = fs.statSync(raw);
      return st.isDirectory() ? path.resolve(raw) : '';
    } catch (_) { return ''; }
  }
  function makeUrl(kind, rel, name) {
    const token = Buffer.from(rel, 'utf8').toString('base64url');
    return ctx.localOrigin + '/custom-media/' + encodeURIComponent(kind) + '/' + token + '/' + encodeURIComponent(name);
  }
  function parsePath(pathname) {
    const prefix = '/custom-media/';
    if (!pathname || !String(pathname).startsWith(prefix)) return null;
    const rest = String(pathname).slice(prefix.length);
    const p1 = rest.indexOf('/');
    const p2 = p1 >= 0 ? rest.indexOf('/', p1 + 1) : -1;
    if (p1 <= 0 || p2 <= p1 + 1) return null;
    const kind = rest.slice(0, p1);
    const token = rest.slice(p1 + 1, p2);
    if (!KINDS.includes(kind)) return null;
    const root = folderRoot(kind);
    if (!root) return null;
    let rel;
    try { rel = Buffer.from(token, 'base64url').toString('utf8'); } catch (_) { return null; }
    if (!rel || rel.includes('\0') || path.isAbsolute(rel)) return null;
    if (rel.split('/').some(part => part === '.' || part === '..')) return null;
    const full = path.resolve(root, rel);
    if (!ctx.isInside(root, full)) return null;
    const ext = path.extname(rel).toLowerCase();
    const type = IMAGE_EXTS.has(ext) ? 'image' : VIDEO_EXTS.has(ext) ? 'video' : '';
    return { kind, rel, root, full, type };
  }
  function parseUrl(url) {
    try {
      const u = new URL(String(url || ''), ctx.localOrigin);
      let pathname;
      try { pathname = decodeURIComponent(u.pathname || ''); } catch (_) { pathname = u.pathname || ''; }
      return parsePath(pathname);
    } catch (_) { return null; }
  }

  function listFiles() {
    const out = [];
    const seen = new Set();
    const state = { count: 0 };
    const walk = (root, dir, folderName, kind, relPrefix, depth) => {
      if (state.count >= MAX_FILES || depth > MAX_DEPTH) return;
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
      entries.sort((a, b) => String(a.name).localeCompare(String(b.name)));
      for (const ent of entries) {
        if (state.count >= MAX_FILES) break;
        if (ent.isSymbolicLink()) continue;
        const full = path.join(dir, ent.name);
        if (!ctx.isInside(root, full)) continue;
        const rel = relPrefix ? relPrefix + '/' + ent.name : ent.name;
        if (ent.isDirectory()) {
          if (depth < MAX_DEPTH) walk(root, full, folderName, kind, rel, depth + 1);
          continue;
        }
        if (!ent.isFile()) continue;
        const ext = path.extname(ent.name).toLowerCase();
        const type = IMAGE_EXTS.has(ext) ? 'image' : VIDEO_EXTS.has(ext) ? 'video' : '';
        if (!type) continue;
        const key = pathKey(full);
        if (seen.has(key)) continue;
        seen.add(key);
        let st;
        try { st = fs.statSync(full); } catch (_) { continue; }
        out.push({
          name: ent.name,
          url: makeUrl(kind, rel, ent.name),
          type,
          size: st.size,
          mtime: st.mtimeMs,
          source: 'custom',
          folderKind: kind,
          folder: folderName
        });
        state.count++;
      }
    };
    for (const kind of KINDS) {
      if (state.count >= MAX_FILES) break;
      const root = folderRoot(kind);
      if (!root) continue;
      const folderName = path.basename(root) || kind;
      walk(root, root, folderName, kind, '', 0);
    }
    return out;
  }

  function serve(pathname, req, res) {
    const parsed = parsePath(pathname);
    if (!parsed) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found'); return true; }
    let wantThumb = false;
    try { wantThumb = new URL(req.url, 'http://127.0.0.1').searchParams.get('thumb') === '1'; } catch(_){ reportMenuError('custom-media', _); }
    if (wantThumb && parsed.type === 'image' && ctx.ensureDesktopThumb) {
      const thumb = ctx.ensureDesktopThumb(parsed.full);
      if (thumb) { ctx.serveFile(thumb, req, res, true); return true; }
    }
    ctx.serveFile(parsed.full, req, res, false);
    return true;
  }

  function deleteUrl(url) {
    const parsed = parseUrl(url);
    if (!parsed) return false;
    try {
      const st = fs.statSync(parsed.full);
      if (!st.isFile()) return false;
      fs.unlinkSync(parsed.full);
      return true;
    } catch (_) { return false; }
  }

  function resolveUrl(url) {
    const parsed = parseUrl(url);
    return parsed ? parsed.full : '';
  }

  return {
    customMediaListFiles: listFiles,
    customMediaServe: serve,
    customMediaDeleteUrl: deleteUrl,
    customMediaResolveUrl: resolveUrl
  };
}

module.exports = createCustomMediaModule;
