/* Menu App Desktop preload: exposes an AndroidBridge-compatible object to the
 * shared H5 frontend. The page itself stays sandboxed from Node. */
'use strict';

const { ipcRenderer, contextBridge } = require('electron');
const { formatError } = require('./errors');
function reportMenuError(scope, err) { try { const f = formatError(err); console.warn('[menu-app][' + scope + '] ' + f.name + ': ' + f.msg); } catch (_) { /* ignore */ } }

const sync = (action, ...args) => ipcRenderer.sendSync('bridge-sync', action, args);
const invoke = (action, ...args) => ipcRenderer.invoke('bridge-async', action, args).catch(() => null);
const checkSyncSave = (action, ...args) => {
  const r = sync(action, ...args);
  if (typeof r === 'string' && r.startsWith('__ERROR__:')) throw new Error(r.slice(10) || '保存失败');
  return r;
};

const bridgeApi = {
  isDesktop: true,

  /* ---------- device & paths ---------- */
  getAppVersion: () => sync('get-app-version'),
  getDeviceAbi: () => sync('get-device-abi'),
  getImageDir: () => sync('get-paths', 'images'),
  getVideoDir: () => sync('get-paths', 'videos'),
  getMemoDir: () => sync('get-paths', 'memos'),
  getDownloadDir: () => sync('get-paths', 'downloads'),
  getFolderName: (kind) => sync('get-folder-name', kind),
  listAppFolder: (kind) => sync('list-app-folder', kind),
  browseAppFolder: (kind, rel) => sync('browse-app-folder', kind, rel || ''),
  renameAppEntry: (kind, rel, newName) => sync('rename-app-entry', kind, rel, newName),
  moveAppEntry: (kind, rel, destRel) => sync('move-app-entry', kind, rel, destRel || ''),
  deleteAppEntry: (kind, rel) => sync('delete-app-entry', kind, rel),
  exportAppFolderZip: (kind) => sync('export-app-folder', kind),
  openAppFolder: (kind) => invoke('open-folder', kind),
  getVideoStorageInfo: () => sync('get-video-storage-info'),
  getStorageBreakdown: () => sync('get-storage-breakdown'),
  // v3.127: 异步容量统计（主进程分块扫描并让出事件循环，结果经 onStorageBreakdown 回调）
  requestStorageBreakdown: () => { invoke('storage-breakdown'); },
  getMemoryInfo: () => sync('get-memory-info'),
  getHardwareInfo: () => sync('get-hardware-info'),
  getLocaleState: () => sync('get-locale-state'),
  getDesktopShellPrefs: () => sync('get-desktop-shell-prefs'),
  setDesktopShellPref: (key, value) => sync('set-desktop-shell-pref', key, value),
  setAppLocale: (lang, follow) => sync('set-app-locale', lang, follow),
  getRestoreTreeName: () => sync('get-restore-name'),
  getRestoreTreeUri: () => sync('get-restore-uri'),
  clearRestoreTree: () => sync('clear-restore-tree'),

  /* ---------- folders & pickers ---------- */
  pickFolder: (kind) => invoke('pick-folder', kind),
  pickMusicFolder: () => invoke('pick-music-folder'),
  pickFontFolder: () => invoke('pick-font-folder'),
  pickBookFolder: () => invoke('pick-book-folder'),
  readBookScanFile: (index) => invoke('read-book-scan-file', index),
  readBookScanChunk: (index, offset, length) => invoke('read-book-scan-chunk', index, offset, length),
  clearBookScan: () => invoke('clear-book-scan'),
  pickPdfBook: () => invoke('pick-pdf-book'),
  cancelPdfBook: () => invoke('cancel-pdf-book'),
  deletePdfBook: (id) => invoke('delete-pdf-book', id),
  chooseRestoreTree: () => invoke('choose-restore-tree'),
  clearFolder: (kind) => sync('clear-folder', kind),
  pickImage: () => invoke('pick-image'),
  pickVideo: () => invoke('pick-video'),

  /* ---------- image bridge ---------- */
  importImageData: (dishId, index, data) => invoke('import-image-data', dishId, String(index), data),
  saveDiaryPhoto: (dataUrl) => invoke('save-diary-photo', dataUrl),
  saveWallPhoto: (dataUrl) => invoke('save-wall-photo', dataUrl),
  renameImage: (oldUrl, newName) => sync('rename-image', oldUrl, newName),
  moveImage: (oldUrl, folder) => sync('move-image', oldUrl, folder),
  deleteImage: (url) => sync('delete-image', url),

  /* ---------- video bridge ---------- */
  importVideoData: (dishId, name, data) => invoke('import-video-data', dishId, name, data),
  deleteVideo: (url) => sync('delete-video', url),
  openVideo: (title, src) => invoke('open-video', title, src),
  openVideoDir: () => invoke('open-folder', 'videos'),
  openDownloadFolder: () => invoke('open-folder', 'downloads'),
  openExportFolder: () => invoke('open-folder', 'export'),

  /* ---------- files & backup ---------- */
  saveFile: (name, base64) => checkSyncSave('save-file', name, base64),
  saveFileEx: (name, base64, kind) => checkSyncSave('save-file-ex', name, base64, kind || 'export'),
  saveBackupToDocument: (json, name) => invoke('save-backup-document', json, name),
  shareBackupToCloud: (json, name, mode) => invoke('share-backup-cloud', json, name, mode),
  restoreMediaFile: (folder, name, base64) => sync('restore-media-file', folder, name, base64),
  restoreImageFile: (name, base64) => sync('restore-image-file', name, base64),
  saveRestoreFile: (relativePath, base64) => sync('save-restore-file', relativePath, base64),
  exportMigrationArchive: (backupJson, metaJson) => invoke('export-migration-archive', backupJson, metaJson),
  pickMigrationArchive: () => invoke('pick-migration-archive'),
  commitMigrationArchive: (token) => invoke('commit-migration-archive', token),
  cancelMigrationArchive: (token) => invoke('cancel-migration-archive', token),

  /* ---------- memo bridge ---------- */
  saveMemo: (name, content) => sync('save-memo', name, content),
  deleteMemo: (uri, path, name) => sync('delete-memo', uri, path, name),

  downloadDesktopUpdate: (url, name, sha256) => invoke('download-desktop-update', url, name, sha256),

  /* ---------- network ---------- */
  fetchUpdateJson: (url) => invoke('fetch-update-json', url),
  fetchExternalJson: (url) => invoke('fetch-external-json', url),
  webdavUpload: (url, user, password, base64Data) => sync('webdav-upload', url, user, password, base64Data),
  webdavDownload: (url, user, password) => sync('webdav-download', url, user, password),

  /* ---------- cache & system ---------- */
  clearCache: () => { ipcRenderer.send('bridge-clear-cache'); },
  exitApp: () => invoke('exit-app'),
  setKeepScreenOn: () => {},
  vibrate: () => {},

  /* ---------- v3.114 reminders & widget ---------- */
  scheduleReminder: (json) => { ipcRenderer.send('reminder-schedule', String(json || '')); },
  cancelAllReminders: () => { ipcRenderer.send('reminder-cancel-all'); },
  requestNotificationPermission: () => { return true; },
  testReminderNotification: (title, body) => { ipcRenderer.send('reminder-test', String(title || ''), String(body || '')); },
  updateWidget: () => {},

  /* ---------- speech & sound (web fallbacks) ---------- */
  speakText: (text) => {
    try {
      if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text == null ? '' : text));
      u.lang = 'zh-CN';
      window.speechSynthesis.speak(u);
    } catch (e) { reportMenuError('preload.speak', e); }
  },
  stopSpeakText: () => {
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { reportMenuError('preload.stopSpeak', e); }
  }
};

contextBridge.exposeInMainWorld('AndroidBridge', bridgeApi);
