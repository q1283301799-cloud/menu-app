/* Menu App Desktop (Electron) main process (v3.155).
 * 仅负责应用生命周期、窗口装配与各领域模块（media / backup / migration / download / update / ipc）的组装。 */
'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, session, screen, net, Notification, Tray, nativeImage, globalShortcut } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const deepLink = require('./deep-link');

const APP_VERSION = '3.166';
const VERSION_CODE = '183';
const APP_ID = 'com.dsh.menu.desktop';

let localOrigin = '';
let mainWindow = null;
let desktopState = { folders: {}, restoreTree: '', locale: { saved: '', chosen: false, followSystem: false } };
let tray = null;
let isQuitting = false;
let pendingSettingsHash = deepLink.settingsHashFromArgv(process.argv) || deepLink.contentHashFromArgv(process.argv) || '';

/* 共享上下文：模块通过 getter/setter 访问可变状态，避免复制引用 */
const ctx = {
  app, BrowserWindow, ipcMain, dialog, shell, Menu, session, screen, net, Notification, Tray, nativeImage, globalShortcut,
  fs, path, os, crypto, zlib, spawnSync, APP_VERSION, VERSION_CODE, APP_ID,
  get mainWindow() { return mainWindow; },
  set mainWindow(v) { mainWindow = v; },
  get desktopState() { return desktopState; },
  set desktopState(v) { desktopState = v; },
  get localOrigin() { return localOrigin; },
  set localOrigin(v) { localOrigin = v; }
};

const { atomicWriteFileSync, createBackupModule } = require('./backup');
ctx.atomicWriteFileSync = atomicWriteFileSync;

/* ---------- 模块装配：领域逻辑在独立模块，main 只做生命周期与窗口 ---------- */
const media = require('./media')(ctx);
Object.assign(ctx, media);
const customMedia = require('./custom-media')(ctx);
Object.assign(ctx, customMedia);
ctx.notifyJs = media.notifyJs;
const backup = createBackupModule(ctx);
Object.assign(ctx, backup);
const migration = require('./migration')(ctx);
Object.assign(ctx, migration);
const download = require('./download')(ctx);
Object.assign(ctx, download);
const update = require('./update')(ctx);
Object.assign(ctx, update);

function shellPrefsPath() { return path.join(ctx.userDataDir(), 'shell-prefs.json'); }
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
function sendSettingsHash(hash) {
  if (!hash) return;
  if (!mainWindow) { pendingSettingsHash = hash; return; }
  showMainWindow();
  const js = '(window.onAppDeepLink || window.onSettingsDeepLink) && (window.onAppDeepLink || window.onSettingsDeepLink)(' + JSON.stringify(hash) + ');';
  const run = () => {
    try {
      const p = mainWindow && mainWindow.webContents.executeJavaScript(js);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) { /* ignore */ }
  };
  try {
    if (mainWindow.webContents.isLoading()) mainWindow.webContents.once('did-finish-load', run);
    else run();
  } catch (_) { /* ignore */ }
}
function registerDeepLinkProtocol() {
  try {
    if (process.defaultApp && process.argv.length >= 2) {
      app.setAsDefaultProtocolClient('menuapp', process.execPath, [path.resolve(process.argv[1])]);
    } else {
      app.setAsDefaultProtocolClient('menuapp');
    }
  } catch (e) { console.warn('注册 menuapp 协议失败', e && e.message); }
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
ctx.shellPrefs = shellPrefs;
ctx.saveShellPrefs = saveShellPrefs;
ctx.applyShellPrefs = applyShellPrefs;

const ipc = require('./ipc')(ctx);
ctx.handleSync = ipc.handleSync;
ctx.handleAsync = ipc.handleAsync;
ctx.registerIpc = ipc.registerIpc;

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
  const initialHash = pendingSettingsHash;
  pendingSettingsHash = '';
  mainWindow.loadURL(ctx.localOrigin + '/index.html' + initialHash);
  if (process.argv.includes('--smoke-test')) {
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
      if (target.origin !== ctx.localOrigin) {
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

registerDeepLinkProtocol();
app.on('open-url', (event, url) => {
  try {
    event.preventDefault();
    const hash = deepLink.hashFromUrl(url);
    if (hash) sendSettingsHash(hash);
  } catch (_) { /* ignore */ }
});
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (event, commandLine) => {
    const hash = deepLink.hashFromArgv(commandLine);
    if (hash) sendSettingsHash(hash);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  app.whenReady().then(async () => {
    app.setAppUserModelId(APP_ID);
    ctx.ensureDirs();
    ctx.loadDesktopState();
    Menu.setApplicationMenu(null);
    ctx.registerIpc();
    await ctx.createLocalServer();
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
  try { ctx.closeLocalServer(); } catch (_) { }
});
