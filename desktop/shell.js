/* Menu App Desktop shell helpers (v3.168 从 main.js 拆出).
 * 负责外壳偏好、托盘/开机自启、全局快捷键与主窗口唤起；应用生命周期仍在 main.js。 */
'use strict';

module.exports = function createShellModule(ctx) {
  const { app, Menu, Tray, nativeImage, globalShortcut, fs, path } = ctx;

  function shellPrefsPath() { return path.join(ctx.userDataDir(), 'shell-prefs.json'); }
  function shellPrefs() {
    const def = { closeToTray: true, autoStart: false };
    try { const o = JSON.parse(fs.readFileSync(shellPrefsPath(), 'utf8')); return Object.assign(def, o && typeof o === 'object' ? o : {}); } catch (_) { return def; }
  }
  function saveShellPrefs(p) {
    try { ctx.atomicWriteFileSync(shellPrefsPath(), JSON.stringify(p), 'utf8'); }
    catch (e) { console.warn('保存桌面常驻偏好失败', e && e.message); }
  }
  function applyShellPrefs(p) {
    try { app.setLoginItemSettings({ openAtLogin: !!p.autoStart }); }
    catch (e) { console.warn('应用开机自启失败', e && e.message); }
  }
  function showMainWindow() {
    const win = ctx.mainWindow;
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show(); win.focus();
  }
  function setupDesktopShell(createWindow) {
    const iconPath = path.join(__dirname, 'build', 'icon.ico');
    applyShellPrefs(shellPrefs());
    if (fs.existsSync(iconPath) && !ctx.tray) {
      try {
        const tray = new Tray(nativeImage.createFromPath(iconPath));
        ctx.tray = tray;
        tray.setToolTip('菜单 MenuApp');
        tray.setContextMenu(Menu.buildFromTemplate([
          { label: '显示主窗口', click: () => showMainWindow() },
          { type: 'separator' },
          { label: '退出', click: () => { ctx.isQuitting = true; app.quit(); } }
        ]));
        tray.on('click', () => showMainWindow());
        tray.on('double-click', () => showMainWindow());
      } catch (_) { ctx.tray = null; }
    }
    const toggle = () => {
      const win = ctx.mainWindow;
      if (!win) { createWindow(); return; }
      if (win.isVisible() && win.isFocused()) win.hide(); else showMainWindow();
    };
    try { globalShortcut.register('CommandOrControl+Alt+M', toggle); }
    catch (e) { console.warn('注册全局快捷键失败', e && e.message); }
  }
  function unregisterGlobalShortcuts() {
    try { globalShortcut.unregisterAll(); }
    catch (e) { console.warn('注销快捷键失败', e && e.message); }
  }
  return { shellPrefsPath, shellPrefs, saveShellPrefs, applyShellPrefs, showMainWindow, setupDesktopShell, unregisterGlobalShortcuts };
};