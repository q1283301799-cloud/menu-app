/* Menu App Desktop v3.155：备份 / WebDAV / 媒体选图与保存桥接模块（由 main.js 装配） */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');
const { attachReporter } = require('./errors');

function atomicWriteFileSync(filePath, data, encoding) {
  const reportMenuError = (scope, e) => { try { console.warn('[menu-app][backup.atomic] ' + scope + ': ' + ((e && e.message) || e)); } catch (_) { /* ignore */ } };
  const dir = path.dirname(filePath);
  try { fs.mkdirSync(dir, { recursive: true }); } catch(_){ reportMenuError('backup', _); }
  const tmp = filePath + '.atomic-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + '.tmp';
  let fd = null;
  try {
    fd = fs.openSync(tmp, 'w');
    if (typeof data === 'string') fs.writeFileSync(fd, data, encoding || 'utf8');
    else fs.writeFileSync(fd, data);
    try { fs.fsyncSync(fd); } catch(_){ reportMenuError('backup', _); }
    try { fs.closeSync(fd); } catch(_){ reportMenuError('backup', _); }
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
        try { if (!fs.existsSync(filePath) && fs.existsSync(old)) fs.renameSync(old, filePath); } catch(_){ reportMenuError('backup', _); }
        throw e2;
      }
      try { fs.unlinkSync(old); } catch(_){ reportMenuError('backup', _); }
    }
  } catch (e) {
    try { if (fd !== null) fs.closeSync(fd); } catch(_){ reportMenuError('backup', _); }
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch(_){ reportMenuError('backup', _); }
    throw e;
  }
}

function createBackupModule(ctx){
  const reportMenuError = attachReporter(ctx);
  const { dialog, net, Buffer, atomicWriteFileSync: atomic } = ctx;
  const writeAtomic = atomic || atomicWriteFileSync;
  function saveNativePhotoDataUrl(dataUrl, prefix, callbackName) {
    try {
      const m = /^data:image\/(png|jpe?g|webp);base64,(.+)$/is.exec(String(dataUrl || ''));
      if (!m) throw new Error('无效图片数据');
      const buf = Buffer.from(m[2], 'base64');
      if (!buf.length || buf.length > 8 * 1024 * 1024) throw new Error('图片过大或为空');
      const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
      const name = prefix + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.' + ext;
      ctx.ensureDir(ctx.imagesDir());
      const target = path.join(ctx.imagesDir(), name);
      if (!ctx.isInside(ctx.imagesDir(), target)) throw new Error('路径无效');
      writeAtomic(target, buf);
      ctx.notifyJs(callbackName, [ctx.originMediaUrl('images/' + name)]);
      return true;
    } catch (e) {
      try { ctx.notifyJs(callbackName, ['']); } catch(_){ reportMenuError('backup', _); }
      return false;
    }
  }
  function copyFileToImages(srcFile, originalName) {
    const ext = path.extname(originalName || srcFile) || '.jpg';
    const dest = ctx.uniqueFile(ctx.imagesDir(), 'img', ext, originalName || srcFile);
    fs.copyFileSync(srcFile, dest);
    return { stored: path.basename(dest), path: dest, size: fs.statSync(dest).size };
  }
  function copyFileToVideos(srcFile, originalName) {
    const ext = path.extname(originalName || srcFile) || '.mp4';
    const dest = ctx.uniqueFile(ctx.videosDir(), 'v', ext, originalName || srcFile);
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
      const r = runCurl(['-sS', '-L', '--max-time', '60', '-u', String(user || '') + ':' + String(password || ''), '-X', 'PUT', '--data-binary', '@-', '-o', os.devNull, '-w', '%{http_code}', String(url)], { input: data, encoding: 'utf8' });
      const status = Number(String(r.stdout || '').trim()) || 0;
      if (r.error) return JSON.stringify({ ok: false, message: r.error.message, status });
      if (status >= 200 && status < 300) return JSON.stringify({ ok: true, status, message: '上传成功' });
      return JSON.stringify({ ok: false, status, message: String(r.stderr || ('HTTP ' + status)).trim().slice(0, 200) });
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
        const buf = /** @type {any} */ (fs.readFileSync(tmp));
        if (buf.length > 100 * 1024 * 1024) return JSON.stringify({ ok: false, status, message: '备份超过 100MB', data: '' });
        return JSON.stringify({ ok: true, status, data: buf.toString('base64') });
      }
      return JSON.stringify({ ok: false, status, message: String(r.stderr || ('HTTP ' + status)).trim().slice(0, 200), data: '' });
    } catch (e) {
      return JSON.stringify({ ok: false, status: 0, message: e.message || String(e), data: '' });
    } finally {
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch(_){ reportMenuError('backup', _); }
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
  async function pickImage() {
    const res = await dialog.showOpenDialog(ctx.mainWindow, { title: '选择菜品图片', properties: ['openFile', 'multiSelections'], filters: [{ name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }] });
    if (!res.canceled && res.filePaths.length) {
      for (const src of res.filePaths) {
        try { const r = copyFileToImages(src, path.basename(src)); ctx.notifyJs('onNativeImagePicked', [r.stored, ctx.imageUrlFromRel(r.stored), r.size]); }
        catch (e) { ctx.notifyJs('onNativeImagePicked', ['', '', 0]); }
      }
    }
    return true;
  }
  async function pickVideo() {
    const res = await dialog.showOpenDialog(ctx.mainWindow, { title: '选择菜品视频', properties: ['openFile'], filters: [{ name: '视频', extensions: ['mp4', 'webm', 'mov', 'm4v', 'mkv'] }] });
    if (!res.canceled && res.filePaths.length) {
      try {
        const src = res.filePaths[0];
        const originalName = path.basename(src);
        const r = copyFileToVideos(src, originalName);
        const chosenFolder = ctx.desktopState.folders.video;
        if (chosenFolder) { try { ctx.ensureDir(chosenFolder); fs.copyFileSync(src, path.join(chosenFolder, ctx.safeName(originalName, 'video.mp4'))); } catch(_){ reportMenuError('backup', _); } }
        ctx.notifyJs('onNativeVideoPicked', [originalName, ctx.originMediaUrl('videos/' + r.stored), r.size]);
      } catch (e) { ctx.notifyJs('onNativeVideoPicked', ['', '', 0]); }
    }
    return true;
  }
  function importImageData(args) {
    const dishId = String(args[0] || ''), index = String(args[1] || '');
    const parsed = ctx.parseDataUrl(args[2]);
    if (!parsed) { ctx.notifyJs('onNativeImageMigrated', [dishId, index, '', '', 0]); return false; }
    const ext = ctx.mimeToExt(parsed.mime, '.jpg');
    const dest = ctx.uniqueFile(ctx.imagesDir(), 'img', ext);
    writeAtomic(dest, parsed.buf);
    const stored = path.basename(dest);
    ctx.notifyJs('onNativeImageMigrated', [dishId, index, ctx.imageUrlFromRel(stored), stored, parsed.buf.length]);
    return true;
  }
  function importVideoData(args) {
    const dishId = String(args[0] || ''), originalName = String(args[1] || '');
    const parsed = ctx.parseDataUrl(args[2]);
    if (!parsed) { ctx.notifyJs('onNativeVideoMigrated', [dishId, '', originalName, 0]); return false; }
    const ext = path.extname(originalName) || ctx.mimeToExt(parsed.mime, '.mp4');
    const dest = ctx.uniqueFile(ctx.videosDir(), 'v', ext);
    writeAtomic(dest, parsed.buf);
    ctx.notifyJs('onNativeVideoMigrated', [dishId, ctx.originMediaUrl('videos/' + path.basename(dest)), originalName || path.basename(dest), parsed.buf.length]);
    return true;
  }
  async function pickFolder(args) {
    const kind = String(args[0] || '');
    const res = await dialog.showOpenDialog(ctx.mainWindow, { title: '选择保存文件夹', properties: ['openDirectory', 'createDirectory'] });
    if (!res.canceled && res.filePaths.length) {
      ctx.desktopState.folders[kind] = res.filePaths[0];
      ctx.saveDesktopState();
      ctx.notifyJs('onNativeFolderPicked', [kind, path.basename(res.filePaths[0])]);
    }
    return true;
  }
  async function chooseRestoreTree() {
    const res = await dialog.showOpenDialog(ctx.mainWindow, { title: '选择恢复目录', properties: ['openDirectory', 'createDirectory'] });
    if (!res.canceled && res.filePaths.length) {
      ctx.desktopState.restoreTree = res.filePaths[0];
      ctx.saveDesktopState();
      ctx.notifyJs('onRestoreTreePicked', [path.basename(res.filePaths[0])]);
    }
    return true;
  }
  async function pickNamedFolder(kind, title) {
    const res = await dialog.showOpenDialog(ctx.mainWindow, { title, properties: ['openDirectory', 'createDirectory'] });
    if (!res.canceled && res.filePaths.length) {
      ctx.desktopState.folders[kind] = res.filePaths[0];
      ctx.saveDesktopState();
      ctx.notifyJs('onNativeFolderPicked', [kind, path.basename(res.filePaths[0])]);
    }
    return true;
  }
  async function saveBackupDialog(title, callbackName, args) {
    const json = String(args[0] || ''), name = ctx.safeName(args[1], '菜单完整备份.json');
    const res = await dialog.showSaveDialog(ctx.mainWindow, { title, defaultPath: path.join(ctx.downloadsDir(), name), filters: [{ name: 'JSON 备份', extensions: ['json'] }] });
    if (res.canceled || !res.filePath) { ctx.notifyJs(callbackName, ['']); return true; }
    try {
      ctx.ensureDir(path.dirname(res.filePath));
      writeAtomic(res.filePath, json, 'utf8');
      ctx.notifyJs(callbackName, [path.basename(res.filePath)]);
    } catch (e) { ctx.notifyJs('onCloudBackupError', [e.message || String(e)]); }
    return true;
  }
  function saveBackupDocument(args) { return saveBackupDialog('保存完整备份', 'onCloudBackupSaved', args); }
  function shareBackupCloud(args) { return saveBackupDialog('保存完整备份到网盘同步目录', 'onCloudBackupSaved', args); }
  return {
    saveNativePhotoDataUrl, copyFileToImages, copyFileToVideos, runCurl, webdavUpload, webdavDownload, fetchChecked,
    pickImage, pickVideo, importImageData, importVideoData, pickFolder, chooseRestoreTree, pickNamedFolder,
    saveBackupDocument, shareBackupCloud,
    saveWallPhoto: (args) => saveNativePhotoDataUrl(args[0], 'wall', 'onNativeWallPhoto'),
    saveDiaryPhoto: (args) => saveNativePhotoDataUrl(args[0], 'diary', 'onNativeDiaryPhoto')
  };
}
module.exports = { atomicWriteFileSync, createBackupModule };
