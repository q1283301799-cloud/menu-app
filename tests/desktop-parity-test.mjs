// v3.157 桌面端 / Android 关键功能契约 parity 测试（自动化，非仅静态接线）：
// - 解析 preload bridgeApi 的每个 invoke(action) 与 main.js 的同步/异步 switch case，确保一一有处理器
// - 校验关键功能 API：备份保存/云分享、日记照片、成果墙照片、迁移包、图片/视频导入、更新下载校验
// - 校验共享 H5 资源包含饮品库/备份域/成果墙/日记，并进入桌面打包 extraResources
// - 校验 P2P 仅 Android 原生支持，桌面端配置检测与不支持时的提示存在（明确降级，不伪造成功）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const fail = [];
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail.push(name); };

const preload = read('desktop/preload.js');
const main = ['main.js','ipc.js','backup.js','media.js','migration.js','download.js','update.js'].map(f => read('desktop/' + f)).join('\n');
const pkg = JSON.parse(read('desktop/package.json'));
const index = read('android/app/assets/index.html');

const preloadActions = [...new Set([...preload.matchAll(/invoke\('([a-z0-9-]+)'/g)].map(m => m[1]))].filter(a => a !== 'bridge-async');
const mainCases = new Set([...main.matchAll(/case '([a-z0-9-]+)':/g)].map(m => m[1]));
const missing = preloadActions.filter(a => !mainCases.has(a));
ok('desktop parity: every preload invoke action has a main-process switch handler', preloadActions.length >= 20 && missing.length === 0, JSON.stringify({ preloadActions: preloadActions.length, missing }));

const featureApis = {
  saveDiaryPhoto: 'save-diary-photo',
  saveWallPhoto: 'save-wall-photo',
  saveBackupToDocument: 'save-backup-document',
  shareBackupToCloud: 'share-backup-cloud',
  exportMigrationArchive: 'export-migration-archive',
  pickMigrationArchive: 'pick-migration-archive',
  importImageData: 'import-image-data',
  importVideoData: 'import-video-data',
  downloadDesktopUpdate: 'download-desktop-update',
  requestStorageBreakdown: 'storage-breakdown'
};
const missingApis = Object.entries(featureApis).filter(([fn, act]) => !new RegExp(fn + '\\s*:').test(preload) || !mainCases.has(act)).map(([fn]) => fn);
ok('desktop parity: backup/diary/wall/migration/media/update/storage bridge APIs wired end-to-end', missingApis.length === 0, JSON.stringify(missingApis));

const sharedAssets = ['diagnostics.js', 'storage-overview.js', 'i18n-core.js', 'backup-domain.js','file-migration.js', 'drinks-module.js', 'wall-module.js', 'diary-module.js', 'menu-lan.js'];
ok('desktop parity: shared H5 feature modules present and loaded by index.html',
  sharedAssets.every(f => fs.existsSync(path.join(root, 'android/app/assets/js', f)) && index.includes('/js/' + f)),
  sharedAssets.filter(f => !index.includes('/js/' + f)).join(','));
ok('desktop parity: electron-builder extraResources copies android/app/assets',
  JSON.stringify(pkg.build.extraResources).includes('android/app/assets') && pkg.build.extraResources[0].to === 'assets');

const apiCenter = read('android/app/assets/js/api-center.js');
const p2pGuard = /if\s*\(\s*!window\.AndroidBridge\s*\|\|\s*!AndroidBridge\.startP2PMagnet\s*\)/.test(['core-utils.js','app-core.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js','diagnostics.js','storage-overview.js','i18n-core.js','state-migration.js','backup-domain.js','file-migration.js'].map(x => read('android/app/assets/js/' + x)).join('\n'));
ok('desktop parity: P2P is Android-only and degrades explicitly on desktop (no fake success)',
  !/startP2PMagnet/.test(preload) && /configured:\s*\(\)\s*=>\s*!!\(window\.AndroidBridge && AndroidBridge\.startP2PMagnet\)/.test(apiCenter) && p2pGuard);

const mainPkgVersion = pkg.version;
const desktopVer = (main.match(/const APP_VERSION\s*=\s*'([^']+)'/) || [])[1];
const appVer = read('android/app/assets/js/app-core.js').match(/const APP_VERSION_FALLBACK\s*=\s*'([^']+)'/);
ok('desktop parity: desktop version matches package version and Android fallback version',
  desktopVer + '.0' === mainPkgVersion && appVer && appVer[1] === mainPkgVersion.replace(/\.0$/, ''), JSON.stringify({ mainPkgVersion, desktopVer, android: appVer && appVer[1] }));

process.exit(fail.length ? 1 : 0);