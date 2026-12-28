/* v3.171 桌面书库扩展：扫描用户选择的文件夹，收集可解析的书籍并由前端逐本导入。 */
'use strict';
const fs = /** @type {any} */ (require('fs'));
const path = require('path');
const { spawn } = require('child_process');

function createBooksModule(ctx) {
  const SUPPORTED = new Set(['.txt', '.md', '.markdown', '.json', '.docx', '.epub', '.odt', '.rtf', '.html', '.htm']);
  const MAX_FILES = 200;
  const MAX_FILE = 50 * 1024 * 1024;
  const MAX_DEPTH = 8;
  const MAX_ENTRIES = 5000;
  let scanFiles = new Map();
  let pdfJob = null;

  async function walk(dir, depth, out, skipped, state) {
    if (depth > MAX_DEPTH || out.length >= MAX_FILES || state.stop) return;
    state.dirs++;
    let entries;
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); }
    catch (_) { skipped.errors++; return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of entries) {
      if (state.stop) break;
      if (++state.entries > MAX_ENTRIES) { skipped.truncated = true; state.stop = true; break; }
      if (out.length >= MAX_FILES) { skipped.limit++; state.stop = true; break; }
      if (ent.name.startsWith('.') || (ent.isSymbolicLink && ent.isSymbolicLink())) continue;
      const full = path.join(dir, ent.name);
      let st;
      try { st = await fs.promises.stat(full); } catch (_) { skipped.errors++; continue; }
      if (st.isDirectory()) { await walk(full, depth + 1, out, skipped, state); continue; }
      if (!st.isFile()) continue;
      const ext = path.extname(ent.name).toLowerCase();
      if (ext === '.pdf') { skipped.pdf++; continue; }
      if (!SUPPORTED.has(ext)) { skipped.unsupported++; continue; }
      if (st.size > MAX_FILE) { skipped.large++; continue; }
      out.push({ index: out.length, name: ent.name, path: full, size: st.size, ext: ext.slice(1) });
      state.notify(out.length, state.dirs);
    }
  }

  async function pickBookFolder() {
    const res = await ctx.dialog.showOpenDialog(ctx.mainWindow, { title: '选择包含书籍的文件夹', properties: ['openDirectory'] });
    if (res.canceled || !res.filePaths || !res.filePaths.length) {
      ctx.notifyJs('onNativeBookFolderScanned', [JSON.stringify({ ok: false, cancelled: true })]);
      return true;
    }
    const root = res.filePaths[0];
    const out = [];
    const skipped = { pdf: 0, unsupported: 0, large: 0, errors: 0, limit: 0, truncated: false };
    let lastNotify = 0;
    const state = { dirs: 0, entries: 0, stop: false, notify(found, dirs) {
      const now = Date.now();
      if (now - lastNotify < 150) return;
      lastNotify = now;
      ctx.notifyJs('onNativeBookScanProgress', [String(found), String(dirs)]);
    } };
    await walk(root, 0, out, skipped, state);
    scanFiles = new Map(out.map(f => [f.index, f]));
    ctx.notifyJs('onNativeBookFolderScanned', [JSON.stringify({
      ok: true, folder: path.basename(root),
      files: out.map(f => ({ index: f.index, name: f.name, size: f.size, ext: f.ext })), skipped, truncated: skipped.truncated
    })]);
    return true;
  }

  async function readBookScanFile(index) {
    const f = scanFiles.get(Number(index));
    if (!f) return '';
    try {
      const st = await fs.promises.stat(f.path);
      if (!st.isFile() || st.size > MAX_FILE) return '';
      return (await fs.promises.readFile(f.path)).toString('base64');
    } catch (_) { return ''; }
  }

  async function readBookScanChunk(index, offset, length) {
    const f = scanFiles.get(Number(index));
    const pos = Number(offset), len = Number(length);
    if (!f || !Number.isFinite(pos) || pos < 0 || !Number.isFinite(len) || len <= 0 || len > 512 * 1024) return '';
    let fh = null;
    try {
      fh = await fs.promises.open(f.path, 'r');
      const st = await fh.stat();
      if (!st.isFile() || st.size > MAX_FILE || pos >= st.size) return '';
      const n = Math.min(len, st.size - pos);
      const buf = Buffer.alloc(n);
      const res = await fh.read(buf, 0, n, pos);
      return buf.subarray(0, res.bytesRead).toString('base64');
    } catch (_) { return ''; }
    finally { if (fh) { try { await fh.close(); } catch (_) { /* ignore */ } } }
  }

  async function clearBookScan() {
    scanFiles = new Map();
    return true;
  }

  function removeDir(dir) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  }

  function startPdfRender(pdfPath) {
    const name = path.basename(pdfPath) || 'PDF 书籍';
    if (process.platform !== 'win32') {
      ctx.notifyJs('onNativePdfImportError', ['当前系统不支持内置 PDF 渲染（Windows 10 及以上可用）']);
      return;
    }
    const id = ctx.crypto.randomBytes(8).toString('hex');
    const outDir = path.join(ctx.mediaRoot(), 'pdfbooks', id);
    const script = ctx.app.isPackaged ? path.join(process.resourcesPath, 'pdf-render.ps1') : path.join(__dirname, 'pdf-render.ps1');
    if (!fs.existsSync(script)) {
      ctx.notifyJs('onNativePdfImportError', ['缺少 PDF 渲染组件，请重新安装完整版本']);
      return;
    }
    try { fs.mkdirSync(outDir, { recursive: true }); } catch (e) {
      ctx.notifyJs('onNativePdfImportError', ['无法创建 PDF 目录：' + ((e && e.message) || e)]);
      return;
    }
    const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script,
      '-PdfPath', pdfPath, '-OutDir', outDir, '-MaxPages', '1000', '-MaxWidth', '1600', '-MaxHeight', '3200'];
    let child;
    try { child = spawn('powershell.exe', args, { windowsHide: true }); }
    catch (e) {
      removeDir(outDir);
      ctx.notifyJs('onNativePdfImportError', ['无法启动 PDF 渲染：' + ((e && e.message) || e)]);
      return;
    }
    const job = { child, outDir, name, id, cancelled: false, timedOut: false, total: 0, failed: 0, lastPct: -1 };
    pdfJob = job;
    job.timer = setTimeout(() => {
      if (pdfJob !== job || job.cancelled) return;
      job.timedOut = true;
      try { child.kill(); } catch (_) { /* ignore */ }
    }, 15 * 60 * 1000);
    let outBuf = '', errBuf = '';
    child.stdout.on('data', chunk => {
      outBuf += chunk.toString('utf8');
      let idx;
      while ((idx = outBuf.indexOf('\n')) >= 0) {
        const line = outBuf.slice(0, idx).trim();
        outBuf = outBuf.slice(idx + 1);
        let m = /^PAGE (\d+) (\d+)$/.exec(line);
        if (m) {
          const done = Number(m[1]) || 0;
          job.total = Number(m[2]) || job.total;
          const pct = job.total > 0 ? Math.floor(done * 100 / job.total) : 0;
          if (pct !== job.lastPct) {
            job.lastPct = pct;
            ctx.notifyJs('onNativePdfImportProgress', [String(done), String(job.total)]);
          }
          continue;
        }
        m = /^DONE (\d+) (\d+)$/.exec(line);
        if (m) { job.total = Number(m[1]) || job.total; job.failed = Number(m[2]) || 0; }
      }
    });
    child.stderr.on('data', chunk => { errBuf = (errBuf + chunk.toString('utf8')).slice(-4000); });
    child.on('error', err => {
      if (pdfJob !== job) return;
      clearTimeout(job.timer);
      pdfJob = null;
      removeDir(outDir);
      if (!job.cancelled) ctx.notifyJs('onNativePdfImportError', ['无法启动 PDF 渲染：' + ((err && err.message) || err)]);
    });
    child.on('close', code => {
      if (pdfJob !== job) return;
      clearTimeout(job.timer);
      pdfJob = null;
      if (job.cancelled) {
        removeDir(outDir);
        ctx.notifyJs('onNativePdfImportCancelled', []);
        return;
      }
      if (job.timedOut) {
        removeDir(outDir);
        ctx.notifyJs('onNativePdfImportError', ['PDF 渲染超时，请尝试拆分或压缩 PDF 后重试']);
        return;
      }
      let size = 0, pages = 0;
      try {
        for (const f of fs.readdirSync(outDir)) {
          if (/^page_\d{4}\.jpg$/.test(f)) { pages++; size += fs.statSync(path.join(outDir, f)).size; }
        }
      } catch (_) { /* ignore */ }
      if (code !== 0 || !job.total || pages < job.total) {
        removeDir(outDir);
        const detail = (errBuf.split(/\r?\n/).filter(Boolean).pop() || '').replace(/^ERROR\s*/i, '').slice(0, 240);
        ctx.notifyJs('onNativePdfImportError', [detail || 'PDF 渲染失败，文件可能已加密或已损坏']);
        return;
      }
      ctx.notifyJs('onNativePdfBookImported', [JSON.stringify({ id: job.id, name: job.name, pages: job.total, size, failed: job.failed, format: 'pdf' })]);
    });
  }

  async function pickPdfBook() {
    if (pdfJob) {
      ctx.notifyJs('onNativePdfImportError', ['正在导入另一份 PDF，请稍候']);
      return true;
    }
    const res = await ctx.dialog.showOpenDialog(ctx.mainWindow, {
      title: '选择 PDF 菜谱/书籍', properties: ['openFile'], filters: [{ name: 'PDF 文档', extensions: ['pdf'] }]
    });
    if (res.canceled || !res.filePaths || !res.filePaths.length) {
      ctx.notifyJs('onNativePdfImportCancelled', []);
      return true;
    }
    startPdfRender(res.filePaths[0]);
    return true;
  }

  async function cancelPdfBook() {
    if (!pdfJob) return true;
    pdfJob.cancelled = true;
    try { pdfJob.child.kill(); } catch (_) { /* ignore */ }
    return true;
  }

  async function deletePdfBook(id) {
    const safe = String(id || '');
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(safe)) return false;
    removeDir(path.join(ctx.mediaRoot(), 'pdfbooks', safe));
    return true;
  }

  return { pickBookFolder, readBookScanFile, readBookScanChunk, clearBookScan, pickPdfBook, cancelPdfBook, deletePdfBook };
}

module.exports = createBooksModule;
