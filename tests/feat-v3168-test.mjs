#!/usr/bin/env node
// v3.181 回归：GitHub Actions 固定 SHA / 桌面 moderate 依赖归零 / 空 catch 收紧 / 原生文案迁移 / 注册表与桌面壳拆分
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, APP_VERSION_CODE, DESKTOP_VERSION } from './_version.mjs';
import { readAutoI18nDicts } from './lib/i18n-auto.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const exists = p => fs.existsSync(path.join(root, p));
const lines = p => read(p).split('\n').length;
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };

const ci = read('.github/workflows/ci.yml');
const release = read('.github/workflows/release.yml');
const workflows = ci + '\n' + release;
const pinned = {
  'actions/checkout': '3d3c42e5aac5ba805825da76410c181273ba90b1',
  'actions/setup-node': '8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce',
  'actions/setup-python': '6d4fd22b20465ccc0f7354476588e8df7c9ca0e0',
  'actions/setup-java': 'd1374f8ac74474200d16ef8ecee22c7ae7a51880',
  'actions/upload-artifact': 'cf430e030ddbb5b0abf93d22962f4752f3646cd9',
  'actions/download-artifact': '9000827ccba6bdab643e8b6fd33ac0654aef8333',
  'gradle/actions/setup-gradle': 'e8fca55a592a1b6a1217db26eec54c8faaf5aceb',
  'reactivecircus/android-emulator-runner': 'a421e43855164a8197daf9d8d40fe71c6996bb0d',
};
const uses = [...workflows.matchAll(/uses:\s+([^\s#]+)/g)].map(m => m[1]);
const unpinned = uses.filter(u => !/@[0-9a-f]{40}$/.test(u));
ok('GitHub Actions 全部 uses 固定到 40 位 commit SHA 且覆盖 Node24 兼容版本',
  unpinned.length === 0 && Object.entries(pinned).every(([repo, sha]) => uses.includes(repo + '@' + sha)) &&
  !/@v4\b/.test(workflows) && !/@v5\b/.test(workflows) && ci.includes('feat-v3168-test.mjs') && release.includes('feat-v3168-test.mjs'),
  JSON.stringify({ unpinned, count: uses.length }));

const pkg = JSON.parse(read('desktop/package.json'));
const lock = read('desktop/package-lock.json');
const ov = pkg.overrides || {};
ok('桌面依赖保留安全版本定向 override（minimatch 9/10 → 11.0.28、semver → 7.8.6、tar → 8.2.1）',
  ov['minimatch@9'] === '11.0.28' && ov['minimatch@10'] === '11.0.28' && ov.tar === '8.2.1' &&
  ov['app-builder-lib'] && ov['app-builder-lib'].semver === '7.8.6' && pkg.devDependencies.electron === '45.8.1' &&
  lock.includes('"node_modules/app-builder-lib/node_modules/minimatch"') && lock.includes('"version": "11.0.28"') && lock.includes('"version": "7.8.6"') &&
  !lock.includes('"node_modules/glob/node_modules/minimatch/node_modules/minimatch"'),
  JSON.stringify(ov));

const audit = read('scripts/code_audit.py');
const jsEmpty = (() => { const m = /'android\/app\/assets\/js':\s*(\d+),/.exec(audit); return m ? Number(m[1]) : -1; })();
const srcEmpty = (() => { const m = /'android\/app\/src':\s*(\d+),/.exec(audit); return m ? Number(m[1]) : -1; })();
const deskEmpty = (() => { const m = /'desktop':\s*(\d+),/.exec(audit); return m ? Number(m[1]) : -1; })();
ok('空 catch 基线收紧：JS 96 / Android 117 / 桌面 0，关键路径改为结构化日志',
  jsEmpty === 96 && srcEmpty === 117 && deskEmpty === 0 &&
  read('android/app/assets/js/core-utils.js').includes('function reportMenuError(scope, err, userMessage, context)') &&
  exists('desktop/errors.js') && read('desktop/errors.js').includes('attachReporter') &&
  read('desktop/media.js').includes("reportMenuError('media'") && read('desktop/backup.js').includes("reportMenuError('backup'") &&
  read('android/app/src/com/dsh/menu/NativeDownloadManager.java').includes('Log.w("MenuDownload", "probe failed: "') &&
  read('android/app/src/com/dsh/menu/LanSyncServer.java').includes('Log.w("MenuLanSync", "handle request failed", e)') &&
  ['media-library.js', 'media-extras.js', 'ocr-import.js', 'drafts.js', 'backup-domain.js','file-migration.js', 'wall-module.js'].every(f => read('android/app/assets/js/' + f).includes('reportMenuError(')) &&
  audit.includes('desktop/shell.js') && audit.includes('desktop/errors.js'), JSON.stringify({ jsEmpty, srcEmpty, deskEmpty }));

const resLangs = ['values', 'values-en', 'values-de', 'values-es', 'values-fr', 'values-ja', 'values-ko', 'values-ru'];
const resKeys = lang => [...read('android/app/res/' + lang + '/strings.xml').matchAll(/<string\s+name="([^"]+)"/g)].map(m => m[1]);
const baseKeys = resKeys('values');
const needKeys = ['native_choose_file', 'native_install_signature_mismatch', 'native_install_parse_failed', 'native_storage_root',
  'native_storage_images', 'native_storage_business_data', 'native_storage_custom_backup', 'native_backup_file_failed', 'native_image_save_failed', 'native_network_failed'];
const nativeBaseline = JSON.parse(read('scripts/i18n_native_baseline.json'));
ok('Android 原生文案迁移：213+ 资源、8 套语言 100% 覆盖、硬编码 419→314 且优先级消息已使用 R.string',
  baseKeys.length >= 213 && needKeys.every(k => baseKeys.includes(k)) && resLangs.every(l => needKeys.every(k => resKeys(l).includes(k))) &&
  nativeBaseline.total === 314 && nativeBaseline.categories.Other === 132 &&
  (read('android/app/src/com/dsh/menu/MainActivity.java') + read('android/app/src/com/dsh/menu/NativeUpdateManager.java')).includes('R.string.native_install_signature_mismatch') &&
  read('android/app/src/com/dsh/menu/NativeStorageLayout.java').includes('label(R.string.native_storage_root)') &&
  read('android/app/src/com/dsh/menu/NativeStorageLayout.java').includes('label(R.string.native_storage_custom_backup)') &&
  read('android/app/src/com/dsh/menu/NativeImageImportManager.java').includes('R.string.native_image_save_failed') &&
  read('android/app/src/com/dsh/menu/NativeBackupBridge.java').includes('R.string.native_backup_file_failed') &&
  !read('android/app/src/com/dsh/menu/NativeStorageLayout.java').includes('"应用文件根目录"'),
  JSON.stringify({ resources: baseKeys.length, total: nativeBaseline.total }));

const manual = JSON.parse(read('i18n/manual-overrides.json'));
const manualCount = Object.keys(manual.overrides || {}).length;
ok('WebView 人工校对 917→967 条（7 语言）并已重建自动字典',
  manualCount >= 967 && ['上传失败', '下载地址', '恢复备份', '网络失败', '批量删除'].every(k => manual.overrides[k] && ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'].every(l => manual.overrides[k][l])) &&
  (readAutoI18nDicts(root).en || {})['批量删除'] === 'Batch delete' &&
  (readAutoI18nDicts(root).ja || {})['网络失败'] === 'ネットワークエラー', String(manualCount));

const registry = read('android/app/assets/js/settings-registry.js');
const regData = read('android/app/assets/js/settings-registry-data.js');
const index = read('android/app/assets/index.html');
const main = read('desktop/main.js');
const shell = read('desktop/shell.js');
ok('settings-registry 静态数据拆出（51/86 行）与 desktop shell/errors 拆出（main/shell 预算下调）',
  exists('android/app/assets/js/settings-registry-data.js') && lines('android/app/assets/js/settings-registry.js') <= 100 &&
  lines('android/app/assets/js/settings-registry-data.js') <= 80 && regData.includes('window.MenuSettingsRegistryData') &&
  registry.includes('window.MenuSettingsRegistryData') && registry.includes('const TABS = DATA.tabs') &&
  index.indexOf('/js/settings-registry-data.js') > 0 && index.indexOf('/js/settings-registry-data.js') < index.indexOf('/js/settings-registry.js') &&
  lines('desktop/main.js') <= 200 && lines('desktop/shell.js') <= 70 && lines('desktop/errors.js') <= 60 &&
  shell.includes('setupDesktopShell') && shell.includes('globalShortcut.register') && pkg.build.files.includes('shell.js') && pkg.build.files.includes('errors.js') &&
  main.includes("const deepLink = require('./deep-link')") && main.includes('window.onAppDeepLink || window.onSettingsDeepLink') &&
  main.includes("const APP_VERSION = '" + APP_VERSION + "'") && main.includes("const VERSION_CODE = '" + APP_VERSION_CODE + "'") &&
  read('scripts/ci_check.py').includes("'shell.js'") && read('scripts/ci_check.py').includes("'errors.js'"),
  JSON.stringify({ registry: lines('android/app/assets/js/settings-registry.js'), data: lines('android/app/assets/js/settings-registry-data.js'), main: lines('desktop/main.js'), shell: lines('desktop/shell.js') }));

ok('版本同步与 CHANGELOG 当前 v' + APP_VERSION + ' (' + APP_VERSION_CODE + ') / desktop ' + DESKTOP_VERSION,
  APP_VERSION === '3.181' && /^\d+$/.test(String(APP_VERSION_CODE)) && DESKTOP_VERSION === '3.181.0' &&
  read('CHANGELOG.md').includes('## v3.181') && read('android/app/assets/js/about-module.js').includes("version:'3.181'"));

console.log(JSON.stringify({ suite: 'feat-v3168-test.mjs', version: APP_VERSION, failed: fail }));
process.exit(fail ? 1 : 0);