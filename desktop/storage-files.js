/* Menu App Desktop v3.163：统一 menu-app 资源目录——manifest、旧目录迁移、软件内文件浏览/重命名/移动/移入 trash/导出 ZIP。 */
'use strict';
const zlib = require('zlib');

function createStorageFiles(ctx, deps) {
  const { fs, path, userDataDir, mediaRoot, imagesDir, videosDir, memosDefaultDir,
    exportsDir, ensureDir, isInside, desktopFolderFor, atomicWriteFileSync,
    APP_VERSION, originMediaUrl } = deps;
  const SCHEMA_VERSION = 2;
  const CATEGORIES = ['images', 'videos', 'recipes', 'memos', 'downloads', 'backups', 'exports', 'fonts', 'books', 'music', 'pdfbooks', 'trash'];
  const SUBFOLDERS = ['images/recipes', 'images/diary', 'images/wall', 'images/drafts', 'images/trash', 'images/thumbs',
    'videos/recipes', 'videos/diary', 'videos/wall', 'videos/drafts', 'videos/trash', 'backups/auto', 'backups/manual'];
  const MAX_LIST = 500;

  function manifestPath() { return path.join(mediaRoot(), 'manifest.json'); }
  function trashDir() { return path.join(mediaRoot(), 'trash'); }

  function writeManifest(extra) {
    try {
      ensureDir(mediaRoot());
      const mig = (ctx.__menuStorageMigration && typeof ctx.__menuStorageMigration === 'object') ? ctx.__menuStorageMigration : {};
      const manifest = {
        schemaVersion: SCHEMA_VERSION,
        appVersion: String(APP_VERSION || ''),
        root: 'menu-app',
        categories: CATEGORIES.slice(),
        subfolders: SUBFOLDERS.slice(),
        migration: {
          status: Number(mig.conflicts || 0) > 0 ? 'partial' : (Number(mig.moved || 0) > 0 ? 'completed' : 'noop'),
          moved: Number(mig.moved || 0), conflicts: Number(mig.conflicts || 0),
          attempted: !!mig.attempted, at: mig.at || new Date().toISOString(),
          legacySources: ['userData/media', 'userData/memos']
        },
        updatedAt: new Date().toISOString()
      };
      if (extra && typeof extra === 'object') Object.assign(manifest, extra);
      atomicWriteFileSync(manifestPath(), JSON.stringify(manifest, null, 2), 'utf8');
      return manifest;
    } catch (_) { return null; }
  }

  function manifestInfo() {
    try { return JSON.parse(fs.readFileSync(manifestPath(), 'utf8')); } catch (_) { return null; }
  }

  function moveFileTracked(src, dest, stats) {
    try {
      if (!fs.existsSync(src)) return false;
      ensureDir(path.dirname(dest));
      if (fs.existsSync(dest)) {
        try { if (fs.statSync(dest).size >= fs.statSync(src).size) { stats.conflicts++; return false; } } catch(_){ void _; }
      }
      try { fs.renameSync(src, dest); }
      catch (_) {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(src, dest);
        fs.unlinkSync(src);
      }
      stats.moved++;
      return true;
    } catch (_) { stats.conflicts++; return false; }
  }

  function moveDirTree(srcDir, destDir, stats, relPrefix, skipNames) {
    let ents = [];
    try { ents = fs.readdirSync(srcDir, { withFileTypes: true }); } catch (_) { return; }
    for (const ent of ents) {
      const src = path.join(srcDir, ent.name);
      const rel = relPrefix ? relPrefix + '/' + ent.name : ent.name;
      if (ent.isDirectory()) moveDirTree(src, path.join(destDir, ent.name), stats, rel, skipNames || {});
      else if (ent.isFile() && !(skipNames && skipNames[rel])) moveFileTracked(src, path.join(destDir, ent.name), stats);
    }
    try { if (fs.readdirSync(srcDir).length === 0) fs.rmdirSync(srcDir); } catch(_){ void _; }
  }

  /* 旧桌面 userData/media 与 userData/memos → userData/menu-app/<分类>/；保留冲突旧文件，不静默覆盖。 */
  function migrateLegacy() {
    if (ctx.__menuStorageMigration && ctx.__menuStorageMigration.doneThisSession) return ctx.__menuStorageMigration;
    const stats = { attempted: true, moved: 0, conflicts: 0, at: new Date().toISOString() };
    const legacyMedia = path.join(userDataDir(), 'media');
    const legacyMemos = path.join(userDataDir(), 'memos');
    const root = mediaRoot();
    ensureDir(root);
    try {
      if (fs.existsSync(legacyMedia) && path.resolve(legacyMedia) !== path.resolve(root)) {
        let ents = [];
        try { ents = fs.readdirSync(legacyMedia, { withFileTypes: true }); } catch (_) { ents = []; }
        for (const ent of ents) {
          const src = path.join(legacyMedia, ent.name);
          let dest;
          if (ent.isDirectory()) {
            if (ent.name === '.thumbs') { dest = path.join(imagesDir(), 'thumbs'); moveDirTree(src, dest, stats, 'images/thumbs'); }
            else if (ent.name === 'imported-music') { dest = path.join(root, 'music'); moveDirTree(src, dest, stats, 'music'); }
            else if (CATEGORIES.includes(ent.name) || ent.name === 'migrated-folders') { dest = path.join(root, ent.name); moveDirTree(src, dest, stats, ent.name); }
            else { dest = path.join(exportsDir(), ent.name); moveDirTree(src, dest, stats, 'exports/' + ent.name); }
          } else if (ent.isFile()) {
            const ext = path.extname(ent.name).toLowerCase();
            if (/^\.(jpg|jpeg|png|webp|gif|bmp)$/.test(ext)) dest = path.join(imagesDir(), ent.name);
            else if (/^\.(mp4|webm|mov|mkv|m4v)$/.test(ext)) dest = path.join(videosDir(), ent.name);
            else if (ext === '.pdf') dest = path.join(root, 'pdfbooks', ent.name);
            else if (/^\.(mp3|wav|flac|m4a|ogg|opus)$/.test(ext)) dest = path.join(root, 'music', ent.name);
            else dest = path.join(root, 'recipes', ent.name);
            moveFileTracked(src, dest, stats);
          }
        }
        try { if (fs.readdirSync(legacyMedia).length === 0) fs.rmdirSync(legacyMedia); } catch(_){ void _; }
      }
      if (fs.existsSync(legacyMemos) && path.resolve(legacyMemos) !== path.resolve(memosDefaultDir())) {
        moveDirTree(legacyMemos, memosDefaultDir(), stats, 'memos');
        try { if (fs.readdirSync(legacyMemos).length === 0) fs.rmdirSync(legacyMemos); } catch(_){ void _; }
      }
    } catch (_) { /* 迁移失败保留旧目录，下次启动重试 */ }
    stats.doneThisSession = true;
    ctx.__menuStorageMigration = stats;
    writeManifest();
    return stats;
  }

  function sanitizeRel(rel) {
    let r = String(rel == null ? '' : rel).replace(/\\/g, '/').trim();
    r = r.replace(/^\/+|\/+$/g, '');
    if (!r) return '';
    const parts = r.split('/');
    const clean = [];
    for (const p of parts) {
      if (!p || p === '.') continue;
      if (p === '..' || /[\x00:*?"<>|]/.test(p) || p.length > 200) throw new Error('非法路径');
      clean.push(p);
    }
    if (!clean.length) return '';
    return clean.join('/');
  }

  function baseFor(kind) {
    const base = desktopFolderFor(kind) || mediaRoot();
    ensureDir(base);
    return fs.realpathSync(base);
  }

  function resolveEntry(kind, rel, allowBase) {
    const base = baseFor(kind);
    const safe = sanitizeRel(rel);
    const target = safe ? path.resolve(base, ...safe.split('/')) : base;
    if (!isInside(base, target) || (!allowBase && path.resolve(target) === path.resolve(base))) throw new Error('路径越界');
    return { base, safe, target };
  }

  function dirSize(dir, depth) {
    if (depth > 8) return 0;
    let total = 0;
    try {
      const ents = fs.readdirSync(dir, { withFileTypes: true });
      for (const ent of ents) {
        const full = path.join(dir, ent.name);
        try { total += ent.isDirectory() ? dirSize(full, depth + 1) : fs.statSync(full).size; } catch(_){ void _; }
      }
    } catch(_){ void _; }
    return total;
  }

  function browseFolder(kind, rel) {
    try {
      const { base, safe, target } = resolveEntry(kind, rel, true);
      if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) throw new Error('目录不存在');
      const rootReal = fs.realpathSync(mediaRoot());
      const crumbs = [{ name: path.basename(rootReal), rel: '' }];
      if (safe) {
        let acc = '';
        for (const part of safe.split('/')) { acc = acc ? acc + '/' + part : part; crumbs.push({ name: part, rel: acc }); }
      }
      const ents = fs.readdirSync(target, { withFileTypes: true }).filter(e => !e.name.startsWith('.manifest'));
      ents.sort((a, b) => {
        const ad = a.isDirectory(), bd = b.isDirectory();
        if (ad !== bd) return ad ? -1 : 1;
        return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
      });
      const files = [];
      let count = 0, totalBytes = 0;
      for (const ent of ents) {
        count++;
        const full = path.join(target, ent.name);
        let st = null; try { st = fs.statSync(full); } catch(_){ void _; }
        const size = ent.isDirectory() ? dirSize(full, 0) : (st ? st.size : 0);
        totalBytes += size;
        if (files.length >= MAX_LIST) continue;
        const item = { name: ent.name, dir: ent.isDirectory(), size, mtime: st ? st.mtimeMs : 0, rel: path.relative(base, full).split(path.sep).join('/'), path: full };
        if (!ent.isDirectory() && isInside(rootReal, full)) {
          const repoRel = path.relative(rootReal, full).split(path.sep).join('/');
          if (/^(images|videos|music|pdfbooks)\//.test(repoRel) && !repoRel.includes('/thumbs/')) {
            item.url = originMediaUrl(repoRel);
            item.kind = repoRel.startsWith('images/') ? 'image' : (repoRel.startsWith('videos/') ? 'video' : 'file');
          }
        }
        files.push(item);
      }
      return { ok: true, key: String(kind || 'root'), rel: safe, path: target, parentRel: safe ? (safe.includes('/') ? safe.slice(0, safe.lastIndexOf('/')) : '') : '',
        breadcrumbs: crumbs, files, count, totalBytes, truncated: count > MAX_LIST, rootDir: rootReal };
    } catch (e) { return { ok: false, error: String((e && e.message) || e), files: [] }; }
  }

  function safeEntryName(name) {
    const n = String(name == null ? '' : name).trim();
    if (!n || n === '.' || n === '..' || n.length > 200 || /[\\/:*?"<>|\x00-\x1f]/.test(n)) throw new Error('文件名不合法');
    return n;
  }

  function renameEntry(kind, rel, newName) {
    try {
      const { base, target } = resolveEntry(kind, rel, false);
      if (!fs.existsSync(target)) throw new Error('文件不存在');
      const safe = safeEntryName(newName);
      if (safe === path.basename(target)) return { ok: true, kind, rel: path.relative(base, target).split(path.sep).join('/') };
      const dest = path.join(path.dirname(target), safe);
      if (fs.existsSync(dest)) throw new Error('同名文件已存在');
      fs.renameSync(target, dest);
      const out = { ok: true, kind, rel: path.relative(base, dest).split(path.sep).join('/') };
      try { if (fs.statSync(dest).isFile() && isInside(fs.realpathSync(mediaRoot()), dest)) out.url = originMediaUrl(path.relative(fs.realpathSync(mediaRoot()), dest).split(path.sep).join('/')); } catch(_){ void _; }
      return out;
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  }

  function moveEntry(kind, rel, destRel) {
    try {
      const { base, target } = resolveEntry(kind, rel, false);
      if (!fs.existsSync(target)) throw new Error('文件不存在');
      const d = resolveEntry(kind, destRel, true);
      const destDir = d.target;
      if (fs.existsSync(destDir) && !fs.statSync(destDir).isDirectory()) throw new Error('目标不是文件夹');
      ensureDir(destDir);
      if (fs.statSync(target).isDirectory() && isInside(target, destDir)) throw new Error('不能移动到自身目录');
      const dest = path.join(destDir, path.basename(target));
      if (fs.existsSync(dest)) throw new Error('目标位置已有同名文件');
      fs.renameSync(target, dest);
      const out = { ok: true, kind, rel: path.relative(base, dest).split(path.sep).join('/') };
      try { if (fs.statSync(dest).isFile() && isInside(fs.realpathSync(mediaRoot()), dest)) out.url = originMediaUrl(path.relative(fs.realpathSync(mediaRoot()), dest).split(path.sep).join('/')); } catch(_){ void _; }
      return out;
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  }

  function deleteEntry(kind, rel) {
    try {
      const { target } = resolveEntry(kind, rel, false);
      if (!fs.existsSync(target)) throw new Error('文件不存在');
      const k = String(kind || 'root').trim() || 'root';
      const trashBase = path.join(trashDir(), k);
      ensureDir(trashBase);
      const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 15);
      let dest = path.join(trashBase, stamp + '_' + path.basename(target));
      let n = 1;
      while (fs.existsSync(dest)) dest = path.join(trashBase, stamp + '_' + (n++) + '_' + path.basename(target));
      fs.renameSync(target, dest);
      return { ok: true, trashPath: dest, trashRel: path.relative(fs.realpathSync(mediaRoot()), dest).split(path.sep).join('/') };
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  }

  const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; } return t; })();
  function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function buildZip(entries) {
    const chunks = [], central = []; let offset = 0;
    for (const e of entries) {
      const name = Buffer.from(e.name, 'utf8');
      const data = e.data;
      const comp = zlib.deflateRawSync(data);
      const useDeflate = comp.length < data.length;
      const body = useDeflate ? comp : data;
      const crc = crc32(data);
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(useDeflate ? 8 : 0, 8);
      local.writeUInt16LE(0, 10); local.writeUInt16LE(0, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22);
      local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
      chunks.push(local, name, body);
      const cd = Buffer.alloc(46);
      cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(0x0800, 8); cd.writeUInt16LE(useDeflate ? 8 : 0, 10);
      cd.writeUInt16LE(0, 12); cd.writeUInt16LE(0, 14); cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(body.length, 20); cd.writeUInt32LE(data.length, 24);
      cd.writeUInt16LE(name.length, 28); cd.writeUInt16LE(0, 30); cd.writeUInt16LE(0, 32); cd.writeUInt16LE(0, 34); cd.writeUInt16LE(0, 36);
      cd.writeUInt32LE(0, 38); cd.writeUInt32LE(offset, 42);
      central.push(cd, name);
      offset += local.length + name.length + body.length;
    }
    const cdBuf = Buffer.concat(central);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(0, 4); eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(cdBuf.length, 12); eocd.writeUInt32LE(offset, 16); eocd.writeUInt16LE(0, 20);
    return Buffer.concat([...chunks, cdBuf, eocd]);
  }
  function exportFolderZip(kind) {
    try {
      const { base, target } = resolveEntry(kind, '', true);
      const src = kind === 'root' ? base : target;
      if (!fs.existsSync(src) || !fs.statSync(src).isDirectory()) throw new Error('目录不存在');
      const k = String(kind || 'root').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_') || 'root';
      const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 15);
      const name = 'menu-app-' + k + '-' + stamp + '.zip';
      const entries = []; let fileCount = 0;
      const walk = (dir) => {
        const ents = fs.readdirSync(dir, { withFileTypes: true });
        for (const ent of ents) {
          if (ent.name.endsWith('.tmp') || ent.name.endsWith('.part') || ent.name === 'manifest.json' || ent.name === '.manifest.json.tmp') continue;
          const full = path.join(dir, ent.name);
          if (ent.isDirectory()) walk(full);
          else if (ent.isFile() && fileCount < 20000) {
            const st = fs.statSync(full);
            if (st.size > 512 * 1024 * 1024) continue;
            entries.push({ name: path.relative(src, full).split(path.sep).join('/'), data: fs.readFileSync(full) });
            fileCount++;
          }
        }
      };
      walk(src);
      const zip = buildZip(entries);
      ensureDir(exportsDir());
      const out = path.join(exportsDir(), name);
      fs.writeFileSync(out, zip);
      return { ok: true, name, path: out, downloads: out, size: zip.length, files: fileCount };
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  }

  function info() {
    let lastScanAt = 0;
    try { lastScanAt = fs.statSync(manifestPath()).mtimeMs; } catch(_){ void _; }
    return { ok: true, rootDir: mediaRoot(), manifestPath: manifestPath(), manifest: manifestInfo(), lastScanAt };
  }

  return { SCHEMA_VERSION, CATEGORIES, SUBFOLDERS, manifestPath, trashDir, writeManifest, manifestInfo, migrateLegacy, browseFolder, renameEntry, moveEntry, deleteEntry, exportFolderZip, info, sanitizeRel };
}
module.exports = createStorageFiles;
