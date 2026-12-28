/* Menu App Desktop (Electron) main process (v3.168).
 * 负责应用生命周期、窗口装配与深链入口；外壳/托盘在 shell.js，各领域模块在独立文件。 */
'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, session, screen, net, Notification, Tray, nativeImage, globalShortcut } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const zlib = require('zlib');
const http = require('http');
const { spawnSync } = require('child_process');
const deepLink = require('./deep-link');
const { attachSmoke } = require('./smoke');

const APP_VERSION = '3.177';
const VERSION_CODE = '194';
const APP_ID = 'com.dsh.menu.desktop';

let localOrigin = '';
let mainWindow = null;
let desktopState = { folders: {}, restoreTree: '', locale: { saved: '', chosen: false, followSystem: false } };
let isQuitting = false;
let pendingSettingsHash = deepLink.settingsHashFromArgv(process.argv) || deepLink.contentHashFromArgv(process.argv) || '';

/* 共享上下文：模块通过 getter/setter 访问可变状态，避免复制引用 */
const ctx = {
  app, BrowserWindow, ipcMain, dialog, shell, Menu, session, screen, net, Notification, Tray, nativeImage, globalShortcut,
  fs, path, os, crypto, zlib, http, Buffer, spawnSync, APP_VERSION, VERSION_CODE, APP_ID,
  get mainWindow() { return mainWindow; },
  set mainWindow(v) { mainWindow = v; },
  get desktopState() { return desktopState; },
  set desktopState(v) { desktopState = v; },
  get localOrigin() { return localOrigin; },
  set localOrigin(v) { localOrigin = v; },
  get isQuitting() { return isQuitting; },
  set isQuitting(v) { isQuitting = v; },
  tray: null
};

const { atomicWriteFileSync, createBackupModule } = require('./backup');
ctx.atomicWriteFileSync = atomicWriteFileSync;
ctx.reportMenuError = require('./errors').attachReporter(ctx);

/* ---------- 模块装配：领域逻辑在独立模块，main 只做生命周期、窗口与深链 ---------- */
const shellModule = require('./shell')(ctx);
Object.assign(ctx, shellModule);
const { shellPrefs, setupDesktopShell, unregisterGlobalShortcuts } = shellModule;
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
const books = require('./books')(ctx);
Object.assign(ctx, books);

function sendSettingsHash(hash) {
  if (!hash) return;
  if (!mainWindow) { pendingSettingsHash = hash; return; }
  ctx.showMainWindow();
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
  if (process.argv.includes('--smoke-test')) attachSmoke(mainWindow, ctx, Date.now());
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
    if (ctx.tray && shellPrefs().closeToTray !== false) { event.preventDefault(); mainWindow.hide(); }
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
    setupDesktopShell(createWindow);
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
  unregisterGlobalShortcuts();
  try { ctx.closeLocalServer(); } catch (e) { console.warn('[menu-app][main] closeLocalServer: ' + ((e && e.message) || e)); }
});