/* Menu App Desktop v3.155：数据迁移 ZIP（ZIP64、流式读写、自定义文件夹/媒体恢复）模块（由 main.js 装配） */
'use strict';
function createMigrationModule(ctx){
  const reportMenuError = (typeof ctx.reportMenuError === 'function') ? ctx.reportMenuError : function(scope, e){ try { console.warn('[menu-app][' + scope + '] ' + ((e && e.message) || e)); } catch (_) { /* ignore */ } };
  const { APP_VERSION, VERSION_CODE, fs, path, zlib, crypto, Buffer, dialog } = ctx;
  const { ensureDir, safeName, safeRelPath, isInside, mediaRoot, memosDefaultDir, downloadsDir, userDataDir } = ctx;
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
    try { return zlib.crc32(buf, value || 0) >>> 0; } catch(_){ reportMenuError('migration', _); }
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
/* v3.163：迁移包排除临时文件、缩略图缓存、根 manifest 与重复的 memos/ 子树（memos 单独走 files/memos/）。 */
function isMigrationExcludedRel(rel, ent) {
  const r = String(rel || '').replace(/\\/g, '/');
  const name = String((ent && ent.name) || r.split('/').pop() || '');
  if (isMigrationArchiveName(name)) return true;
  if (r === 'manifest.json' || r === '.manifest.json.tmp' || r === '.storage-migration.json') return true;
  if (r === '.thumbs' || r.startsWith('.thumbs/')) return true;
  if (r === 'images/thumbs' || r.startsWith('images/thumbs/')) return true;
  if (r === 'memos' || r.startsWith('memos/')) return true;
  return false;
}
function storageManifestForArchive() {
  try {
    const info = ctx.storageManifestInfo ? ctx.storageManifestInfo() : null;
    if (info && info.manifest && info.manifest.schemaVersion) return info.manifest;
  } catch(_){ reportMenuError('migration', _); }
  return { schemaVersion: 2, root: 'menu-app', manifest: 'manifest.json',
    categories: ['images','videos','recipes','memos','downloads','backups','exports','fonts','books','music','pdfbooks','trash'] };
}
function desktopCustomFolder(kind) {
  if (kind === 'restore') return ctx.desktopState.restoreTree || '';
  return (ctx.desktopState.folders && ctx.desktopState.folders[kind]) || '';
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
  const mediaList = listDiskFilesRecursive(mediaRoot(), {
    shouldSkip: (rel, ent) => isMigrationExcludedRel(rel, ent),
    onSkip: (rel, why) => addSkip('应用媒体/' + rel, why)
  });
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
    try { exists = fs.existsSync(root) && fs.statSync(root).isDirectory(); } catch(_){ reportMenuError('migration', _); }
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
    const fail = e => { if (settled) return; settled = true; try { rs && rs.destroy(); } catch(_){ reportMenuError('migration', _); } try { deflate && deflate.destroy(); } catch(_){ reportMenuError('migration', _); } reject(e); };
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
    if (typeof onProgress === 'function') { try { onProgress(0, totalBytes, '准备写入…'); } catch(_){ reportMenuError('migration', _); } }
    for (const f of plan.files) {
      const info = await writeZipFileEntry(zw, f.archivePath, f.full, f.mtime, f.size);
      fileList.push({ path: f.archivePath, size: info.size, sha256: info.sha256 });
      doneBytes += info.size;
      const now = Date.now();
      if (typeof onProgress === 'function' && (now - lastEmit >= 400 || doneBytes === totalBytes)) {
        lastEmit = now;
        try { onProgress(doneBytes, totalBytes, f.archivePath); } catch(_){ reportMenuError('migration', _); }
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
      storageManifest: storageManifestForArchive(),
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
    try { fs.closeSync(fd); } catch(_){ reportMenuError('migration', _); }
  }
}
function migrationExistingAncestor(p) {
  let cur = path.resolve(String(p || '.'));
  for (let i = 0; i < 40; i++) {
    try { if (fs.existsSync(cur)) return cur; } catch(_){ reportMenuError('migration', _); }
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
    try { meta = JSON.parse(String(metaJson || '{}')); } catch(_){ reportMenuError('migration', _); }
    let backupData = null;
    try { backupData = JSON.parse(String(backupJson || '')); } catch(_){ reportMenuError('migration', _); }
    if (!backupData || backupData.type !== 'menu-full-backup') throw new Error('迁移备份数据格式无效');
    const d = new Date(), p = n => String(n).padStart(2, '0');
    const stamp = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
    const defaultName = safeName(meta.fileName || ('菜单数据迁移_' + stamp + '.zip'), '菜单数据迁移.zip');
    const res = await dialog.showSaveDialog(ctx.mainWindow, {
      title: '保存数据迁移包', defaultPath: path.join(downloadsDir(), defaultName),
      filters: [{ name: '数据迁移包 ZIP', extensions: ['zip'] }]
    });
    if (res.canceled || !res.filePath) {
      ctx.notifyJs('onMigrationArchiveExported', [JSON.stringify({ ok: false, cancelled: true })]);
      return true;
    }
    let dest = res.filePath;
    if (!/\.zip$/i.test(dest)) dest += '.zip';
    ensureDir(path.dirname(dest));
    const tmpDest = dest + '.part';
    try {
      const plan = buildDesktopMigrationPlan();
      ctx.notifyJs('onMigrationArchiveProgress', [JSON.stringify({ phase: 'scan', done: 0, total: plan.counts.totalBytes, current: '共 ' + plan.counts.totalFiles + ' 个文件' })]);
      migrationEnsureFree(path.dirname(dest), plan.counts.totalBytes, '迁移包保存位置');
      let lastProgressAt = 0;
      const info = await writeMigrationZip(tmpDest, String(backupJson || ''), plan, meta, backupData, path.basename(dest), (doneBytes, totalBytes, current) => {
        const now = Date.now();
        if (now - lastProgressAt < 400 && doneBytes < totalBytes) return;
        lastProgressAt = now;
        ctx.notifyJs('onMigrationArchiveProgress', [JSON.stringify({ phase: 'export', done: doneBytes, total: totalBytes, current: current ? ('正在写入 ' + current) : '' })]);
      });
      try { if (fs.existsSync(dest)) fs.unlinkSync(dest); } catch(_){ reportMenuError('migration', _); }
      fs.renameSync(tmpDest, dest);
      const result = {
        ok: true, name: path.basename(dest), location: dest, size: fs.statSync(dest).size,
        counts: info.counts, skippedCount: info.skippedCount, skipReason: info.skipReason
      };
      ctx.notifyJs('onMigrationArchiveExported', [JSON.stringify(result)]);
    } catch (e) {
      try { if (fs.existsSync(tmpDest)) fs.unlinkSync(tmpDest); } catch(_){ reportMenuError('migration', _); }
      ctx.notifyJs('onMigrationArchiveExported', [JSON.stringify({ ok: false, error: e.message || String(e) })]);
    }
  } catch (e) {
    ctx.notifyJs('onMigrationArchiveExported', [JSON.stringify({ ok: false, error: e.message || String(e) })]);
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
    try { fs.closeSync(fd); } catch(_){ reportMenuError('migration', _); }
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
    const fail = e => { if (settled) return; settled = true; try { rs.destroy(); } catch(_){ reportMenuError('migration', _); } try { inflate && inflate.destroy(); } catch(_){ reportMenuError('migration', _); } reject(e); };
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
      if (typeof onBytes === 'function') { try { onBytes(chunk.length); } catch(_){ reportMenuError('migration', _); } }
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
      try { rs.destroy(); } catch(_){ reportMenuError('migration', _); }
      try { out.destroy(); } catch(_){ reportMenuError('migration', _); }
      try { if (fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch(_){ reportMenuError('migration', _); }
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
      if (typeof onBytes === 'function') { try { onBytes(chunk.length); } catch(_){ reportMenuError('migration', _); } }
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
        try { if (now - fs.statSync(p).mtimeMs > 2 * 60 * 60 * 1000) fs.rmSync(p, { recursive: true, force: true }); } catch(_){ reportMenuError('migration', _); }
      }
    }
  } catch(_){ reportMenuError('migration', _); }
}
function desktopMigrationCancel(token) {
  const key = String(token || '');
  const sess = migrationSessions.get(key);
  if (sess) {
    migrationSessions.delete(key);
    if (sess.dir) { try { fs.rmSync(sess.dir, { recursive: true, force: true }); } catch(_){ reportMenuError('migration', _); } }
  } else if (key && /^[a-f0-9]{16,64}$/i.test(key)) {
    try { fs.rmSync(path.join(userDataDir(), 'temp', 'migration-import-' + key), { recursive: true, force: true }); } catch(_){ reportMenuError('migration', _); }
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
    if (typeof onBytes === 'function') { try { onBytes(chunk.length); } catch(_){ reportMenuError('migration', _); } }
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
      if (typeof onBytes === 'function') { try { onBytes(chunk.length); } catch(_){ reportMenuError('migration', _); } }
    });
    if (size !== entry.usize) throw new Error('解压大小不符: ' + entry.name);
    if ((crc >>> 0) !== (entry.crc >>> 0)) throw new Error('CRC 校验失败: ' + entry.name);
    try { fs.fsyncSync(outFd); } catch(_){ reportMenuError('migration', _); }
    fs.closeSync(outFd); outFd = -1;
    return { size, sha256: hash.digest('hex') };
  } catch (e) {
    if (outFd >= 0) { try { fs.closeSync(outFd); } catch(_){ reportMenuError('migration', _); } }
    try { if (fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch(_){ reportMenuError('migration', _); }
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
    try { backupData = JSON.parse(backupJson); } catch(_){ reportMenuError('migration', _); }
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
        ctx.notifyJs('onMigrationArchiveProgress', [JSON.stringify({ phase: 'verify', done: doneBytes, total: totalBytes, current: '正在校验迁移包完整性' })]);
      } catch(_){ reportMenuError('migration', _); }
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
    try { fs.closeSync(zip.fd); } catch(_){ reportMenuError('migration', _); }
  }
}
async function desktopMigrationPick() {
  const res = await dialog.showOpenDialog(ctx.mainWindow, {
    title: '选择数据迁移包', properties: ['openFile'],
    filters: [{ name: '数据迁移包 ZIP', extensions: ['zip'] }]
  });
  if (res.canceled || !res.filePaths.length) {
    ctx.notifyJs('onMigrationArchivePicked', [JSON.stringify({ ok: false, cancelled: true }), '']);
    return true;
  }
  try {
    const staged = await stageDesktopMigrationArchive(res.filePaths[0]);
    ctx.notifyJs('onMigrationArchivePicked', [JSON.stringify({ ok: true, token: staged.token, manifest: staged.summary }), staged.backupJson]);
  } catch (e) {
    ctx.notifyJs('onMigrationArchivePicked', [JSON.stringify({ ok: false, error: e.message || String(e) }), '']);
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
        ctx.notifyJs('onMigrationArchiveProgress', [JSON.stringify({ phase: 'restore', done: doneBytes + curBytes, total: totalBytes, current: currentRel })]);
      } catch(_){ reportMenuError('migration', _); }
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
          catch (e2) { try { if (!fs.existsSync(dest) && fs.existsSync(old)) fs.renameSync(old, dest); } catch(_){ reportMenuError('migration', _); } throw e2; }
          try { fs.unlinkSync(old); } catch(_){ reportMenuError('migration', _); }
        } catch (e3) {
          if (e3 !== e1) throw e3;
          throw e1;
        }
      }
    } catch (e) {
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch(_){ reportMenuError('migration', _); }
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
          try { ctx.notifyJs('onMigrationArchiveProgress', [JSON.stringify({ phase: 'restore', done: doneBytes, total: totalBytes, current: rel })]); } catch(_){ reportMenuError('migration', _); }
        }
      } catch (e) {
        curBytes = 0;
        result.errors.push(rel.slice(0, 160) + ': ' + (e.message || String(e)));
      }
    }
    try { ctx.notifyJs('onMigrationArchiveProgress', [JSON.stringify({ phase: 'restore', done: totalBytes, total: totalBytes, current: '恢复完成' })]); } catch(_){ reportMenuError('migration', _); }
    if (result.errors.length && (result.restoredMedia + result.restoredMemos + result.restoredFolderFiles) === 0) {
      result.ok = false;
      result.error = '迁移文件写入全部失败：' + result.errors.slice(0, 2).join('；');
    }
  } finally {
    desktopMigrationCancel(key);
  }
  return result;
}
  return { desktopMigrationExport, desktopMigrationPick, desktopMigrationCommit, desktopMigrationCancel,
    __internals: { readZipCentral, readZipEntryBuffer, stageDesktopMigrationArchive, migrationSessions, zipCentralHeader, zipLocalHeader, ZIP64_LIMIT } };
}
module.exports = createMigrationModule;
