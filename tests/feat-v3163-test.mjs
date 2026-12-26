#!/usr/bin/env node
// v3.166 回归：统一 menu-app 资源目录 / 二级分类 / 软件内文件浏览器 / 导出 ZIP / 备份排除 / 多语言与版本
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, APP_VERSION_CODE, DESKTOP_VERSION } from './_version.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };

/* 1. Android 统一目录与桥接 */
const browser = read('android/app/src/com/dsh/menu/NativeStorageBrowser.java');
const layout = read('android/app/src/com/dsh/menu/NativeStorageLayout.java');
const main = read('android/app/src/com/dsh/menu/MainActivity.java');
ok('NativeStorageBrowser 实现 manifest / 浏览 / 改名 / 移动 / 删除进回收站 / 导出 ZIP', ['writeManifest','browseFolderJson','renameEntry','moveEntry','deleteEntry','exportFolderZip','SCHEMA_VERSION'].every(k => browser.includes(k)));
ok('Android 浏览器错误使用错误码并由前端本地化', !/throw new IOException\("[\u4e00-\u9fff]/.test(browser) && read('android/app/assets/js/storage-files.js').includes('ERR_TEXT'));
ok('Android 二级目录 images/{recipes,diary,wall,drafts,trash} 与 videos/*', ['"images/recipes"','"images/diary"','"images/wall"','"images/drafts"','"images/trash"','"videos/drafts"'].every(k => browser.includes(k)) && layout.includes('sub("trash")') && layout.includes('trashDir') && browser.includes('SUBFOLDERS'));
ok('MainActivity 暴露文件浏览器与管理桥方法', ['browseAppFolder','renameAppEntry','moveAppEntry','deleteAppEntry','exportAppFolderZip','storageBrowser()'].every(k => main.includes(k)));
ok('MainActivity 新图片落到 images/wall 与 images/diary', main.includes('mediaUrl("images/wall/"') && main.includes('mediaUrl("images/diary/"'));
ok('迁移跳过 thumbs / manifest 并携带 storageManifest', read('android/app/src/com/dsh/menu/NativeMigrationManager.java').includes('images/thumbs/') && read('android/app/src/com/dsh/menu/NativeMigrationManager.java').includes('storageManifest'));

/* 2. 桌面端统一根目录与 IPC */
const files = read('desktop/storage-files.js');
const media = read('desktop/media.js');
const ipc = read('desktop/ipc.js');
const preload = read('desktop/preload.js');
ok('桌面端 storage-files 实现 manifest/迁移/浏览/回收站/ZIP', ['SCHEMA_VERSION = 2','migrateLegacy','browseFolder','renameEntry','moveEntry','deleteEntry','exportFolderZip','manifest.json'].every(k => files.includes(k)));
ok('桌面端媒体根目录固定为 userData/menu-app', media.includes("path.join(userDataDir(), 'menu-app')") && media.includes("path.join(mediaRoot(), 'memos')") && media.includes("path.join(mediaRoot(), 'downloads')"));
ok('桌面端 IPC 与 preload 暴露管理接口', ["'browse-app-folder'","'rename-app-entry'","'move-app-entry'","'delete-app-entry'","'export-app-folder'"].every(k => ipc.includes(k)) && ['browseAppFolder','renameAppEntry','moveAppEntry','deleteAppEntry','exportAppFolderZip'].every(k => preload.includes(k)));
ok('桌面端迁移排除缓存与根 manifest', read('desktop/migration.js').includes('isMigrationExcludedRel') && read('desktop/migration.js').includes('storageManifest'));
ok('桌面端打包清单包含 storage-files.js', read('desktop/package.json').includes('"storage-files.js"'));

/* 3. 前端增强文件浏览器与入口 */
const index = read('android/app/assets/index.html');
const front = read('android/app/assets/js/storage-files.js');
ok('index 加载 storage-files.js 并包含导出全部资源按钮', index.includes('/js/storage-files.js?v=') && index.includes('storageExportAllBtn'));
ok('storage-files 覆盖增强浏览/定位/改名/移动/批量删除/ZIP', ['MenuStorageFiles','window.openStorageLocationBrowser','locateUrl','renameAppEntry','moveAppEntry','deleteAppEntry','exportAppFolderZip','MenuMediaExtras.replaceAllRefs','MenuMediaExtras.moveToTrash'].every(k => front.includes(k)));
ok('媒体额外功能提供查看文件与大文件 Top 10', read('android/app/assets/js/media-extras.js').includes('查看文件') && read('android/app/assets/js/media-extras.js').includes('大文件 Top 10'));
ok('存储位置说明包含二级目录与回收站', read('android/app/assets/js/storage-overview.js').includes('manifestSchema') && read('android/app/assets/js/storage-overview.js').includes('storageExportAllBtn') && read('android/app/assets/js/storage-overview.js').includes('exportAppFolderZip'));

/* 4. 测试接线 */
ok('桌面统一存储测试与无头套件存在并接线', fs.existsSync(path.join(root, 'tests/storage-unified-3163-test.mjs')) && fs.existsSync(path.join(root, 'tests/sim-device/feat-storage-files-3163.mjs')) && read('tests/run-headless-tests.mjs').includes('feat-storage-files-3163.mjs'));

/* 5. 版本与多语言 */
const manifest = read('android/app/AndroidManifest.xml');
const dPkg = JSON.parse(read('desktop/package.json'));
ok('版本号统一为当前 v' + APP_VERSION + ' (' + APP_VERSION_CODE + ')', manifest.includes('android:versionName="' + APP_VERSION + '"') && manifest.includes('android:versionCode="' + APP_VERSION_CODE + '"') && dPkg.version === DESKTOP_VERSION && browser.includes('"' + APP_VERSION + '"'));
ok('CHANGELOG 与 APP_CHANGELOG 顶部为当前版本（保留 v3.166 历史）', read('CHANGELOG.md').includes('v' + APP_VERSION) && read('CHANGELOG.md').includes('v3.166') && read('android/app/assets/js/about-module.js').includes(APP_VERSION) && read('README.md').includes(APP_VERSION));
const manual = JSON.parse(read('i18n/manual-overrides.json')).overrides;
ok('v3.166 新增文案已人工覆盖 7 语言（导出全部资源/媒体使用地图/路径越界）', ['导出全部资源','媒体使用地图','路径越界','输入新文件名（保留扩展名）'].every(k => manual[k] && ['en','ja','ko','es','fr','de','ru'].every(l => manual[k][l])) && Object.keys(manual).length >= 620);

if (fail) { console.error(`FAIL feat-v3163 (${fail} failures)`); process.exit(1); }
console.log('PASS feat-v3163 all checks');
