/* Menu App Desktop v3.155：IPC 注册、桥接同步/异步分发与系统提醒模块（由 main.js 装配） */
'use strict';
function createIpcModule(ctx){
  const reportMenuError = (typeof ctx.reportMenuError === 'function') ? ctx.reportMenuError : function(scope, e){ try { console.warn('[menu-app][' + scope + '] ' + ((e && e.message) || e)); } catch (_) { /* ignore */ } };
  const { ipcMain, session, Notification } = ctx;
  function handleSync(action, args) {
    ctx.ensureDirs();
    switch (action) {
      case 'get-app-version': return ctx.APP_VERSION + ' (' + ctx.VERSION_CODE + ') Desktop';
      case 'get-device-abi': return process.platform + '-' + process.arch;
      case 'get-platform': return process.platform;
      case 'get-paths': {
        const kind = String(args[0] || '');
        if (kind === 'images') return ctx.imagesDir();
        if (kind === 'videos') return ctx.videosDir();
        if (kind === 'memos') return ctx.memosDefaultDir();
        if (kind === 'downloads') return ctx.downloadsDir();
        return ctx.mediaRoot();
      }
      case 'get-folder-name': return String((ctx.desktopState.folders && ctx.desktopState.folders[String(args[0] || '')]) || '');
      case 'get-storage-breakdown': return JSON.stringify(ctx.storageBreakdownInfo());
      case 'list-app-folder': return ctx.listAppFolder(String(args[0] || 'root'));
      case 'browse-app-folder': return ctx.browseAppFolder(String(args[0] || 'root'), String(args[1] || ''));
      case 'rename-app-entry': return ctx.renameAppEntry(String(args[0] || 'root'), String(args[1] || ''), String(args[2] || ''));
      case 'move-app-entry': return ctx.moveAppEntry(String(args[0] || 'root'), String(args[1] || ''), String(args[2] || ''));
      case 'delete-app-entry': return ctx.deleteAppEntry(String(args[0] || 'root'), String(args[1] || ''));
      case 'export-app-folder': return ctx.exportAppFolderZip(String(args[0] || 'root'));
      case 'get-desktop-shell-prefs': return JSON.stringify(ctx.shellPrefs());
      case 'set-desktop-shell-pref': {
        const p = ctx.shellPrefs();
        const key = String(args[0] || '');
        if (key === 'closeToTray' || key === 'autoStart') { p[key] = !!args[1]; ctx.saveShellPrefs(p); ctx.applyShellPrefs(p); }
        return JSON.stringify(p);
      }
      case 'webdav-upload': return ctx.webdavUpload(args[0], args[1], args[2], args[3]);
      case 'webdav-download': return ctx.webdavDownload(args[0], args[1], args[2]);
      case 'delete-image':
      case 'delete-video': return !!ctx.deleteMediaUrl(args[0]);
      case 'list-media-files': return ctx.listMediaFiles ? ctx.listMediaFiles() : JSON.stringify({ ok:false, files:[], error:'not_supported' });
      default: throw new Error('未知桌面桥接操作: ' + action);
    }
  }
  async function handleAsync(action, args) {
    ctx.ensureDirs();
    switch (action) {
      case 'storage-breakdown': {
        ctx.startDesktopStorageBreakdown(args && args[0] ? String(args[0]) : '');
        return true;
      }
      case 'download-desktop-update': return await ctx.downloadDesktopUpdate(args);
      case 'save-wall-photo': return ctx.saveWallPhoto(args);
      case 'save-diary-photo': return ctx.saveDiaryPhoto(args);
      case 'pick-image': return await ctx.pickImage(args);
      case 'pick-video': return await ctx.pickVideo(args);
      case 'import-image-data': return ctx.importImageData(args);
      case 'import-video-data': return ctx.importVideoData(args);
      case 'pick-folder': return await ctx.pickFolder(args);
      case 'choose-restore-tree': return await ctx.chooseRestoreTree(args);
      case 'save-backup-document': return await ctx.saveBackupDocument(args);
      case 'share-backup-cloud': return await ctx.shareBackupCloud(args);
      case 'fetch-update-json': return await ctx.fetchUpdateJson(args);
      case 'fetch-external-json': return await ctx.fetchExternalJson(args);
      case 'open-video': return await ctx.handleOpenVideo(args);
      case 'open-folder': return await ctx.handleOpenFolder(args);
      case 'pick-music-folder': return await ctx.pickNamedFolder('music', '选择音乐文件夹');
      case 'pick-book-folder': return await ctx.pickBookFolder(args);
      case 'read-book-scan-file': return await ctx.readBookScanFile(args && args[0]);
      case 'read-book-scan-chunk': return await ctx.readBookScanChunk(args && args[0], args && args[1], args && args[2]);
      case 'clear-book-scan': return await ctx.clearBookScan();
      case 'pick-pdf-book': return await ctx.pickPdfBook();
      case 'cancel-pdf-book': return await ctx.cancelPdfBook();
      case 'delete-pdf-book': return await ctx.deletePdfBook(args && args[0]);
      case 'pick-font-folder': return await ctx.pickNamedFolder('font', '选择字体文件夹');
      case 'export-migration-archive': return await ctx.desktopMigrationExport(String(args[0] || ''), String(args[1] || '{}'));
      case 'pick-migration-archive': return await ctx.desktopMigrationPick();
      case 'commit-migration-archive': {
        const result = ctx.desktopMigrationCommit(String(args[0] || ''));
        ctx.notifyJs('onMigrationArchiveCommitted', [JSON.stringify(result)]);
        return true;
      }
      case 'cancel-migration-archive': { ctx.desktopMigrationCancel(String(args[0] || '')); return true; }
      case 'exit-app': { ctx.app.quit(); return true; }
      default: throw new Error('未知桌面桥接操作: ' + action);
    }
  }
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
          } catch(_){ reportMenuError('ipc', _); }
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
    } catch(_){ reportMenuError('ipc', _); }
  }
  function registerReminderIpc() {
    ipcMain.on('reminder-cancel-all', () => {
      for (const id of Array.from(desktopReminders.keys())) clearDesktopReminder(id);
    });
    ipcMain.on('reminder-schedule', (_event, raw) => { scheduleDesktopReminder(raw); });
    ipcMain.on('reminder-test', (_event, title, body) => {
      try {
        if (Notification.isSupported()) new Notification({ title: title || '菜单提醒', body: body || '通知测试' }).show();
      } catch(_){ reportMenuError('ipc', _); }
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
      const before = JSON.stringify(ctx.memoryInfo());
      try { await session.defaultSession.clearCache(); } catch(_){ reportMenuError('ipc', _); }
      ctx.notifyJs('onNativeCacheCleared', [before, JSON.stringify(ctx.memoryInfo())]);
    });
  }
  return { handleSync, handleAsync, desktopReminders, clearDesktopReminder, scheduleDesktopReminder, registerReminderIpc, registerIpc };
}
module.exports = createIpcModule;
