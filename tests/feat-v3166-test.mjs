#!/usr/bin/env node
// v3.166 静态契约回归：设置拆分/预算/未保存守卫/搜索快捷键/原生 i18n/人工覆盖/内容深链/版本与 CI 接线
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, APP_VERSION_CODE, DESKTOP_VERSION } from './_version.mjs';
import { readAutoI18nDicts } from './lib/i18n-auto.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const lines = rel => read(rel).split('\n').length;
let fail = 0;
const ok = (name, cond, detail = '') => { if (cond) console.log('PASS ' + name); else { fail++; console.error('FAIL ' + name + (detail ? ' :: ' + detail : '')); } };

const subnav = read('android/app/assets/js/settings-subnav.js');
const search = read('android/app/assets/js/settings-search.js');
const guard = read('android/app/assets/js/settings-dirty-guard.js');
const share = read('android/app/assets/js/settings-share.js');
const appearance = read('android/app/assets/js/appearance-core.js');
const deepLinks = read('android/app/assets/js/app-deep-links.js');
const index = read('android/app/assets/index.html');
const css = read('android/app/assets/css/app.css');
const audit = read('scripts/code_audit.py');
const staticGates = read('scripts/check_static_gates.py');
const tsconfig = read('tsconfig.core.checkjs.json');

ok('settings-subnav 主文件 ≤600 行，搜索/脏检查/分享独立模块且保留旧 API',
  lines('android/app/assets/js/settings-subnav.js') <= 600 && search.includes('window.MenuSettingsSearch') && guard.includes('window.MenuSettingsDirtyGuard') && share.includes('window.MenuSettingsShare') &&
  ['window.onSettingsDeepLink', 'openFromHash', 'openAppLink', 'guardLeave', 'recaptureDirty', 'showQr', 'copyLocalLink', 'window.MenuSettingsSubnav'].every(k => subnav.includes(k)));
ok('设置四模块 + settings-registry 均登记行数预算并纳入 checkJs',
  ["'android/app/assets/js/settings-subnav.js': 600", "'android/app/assets/js/settings-search.js': 360", "'android/app/assets/js/settings-dirty-guard.js': 280", "'android/app/assets/js/settings-share.js': 180", "'android/app/assets/js/settings-registry.js': 100"].every(x => audit.includes(x)) &&
  ['settings-registry.js', 'settings-registry-data.js', 'settings-search.js', 'settings-dirty-guard.js', 'settings-share.js', 'settings-subnav.js'].every(x => tsconfig.includes('android/app/assets/js/' + x)) && audit.includes("'android/app/assets/js/settings-registry-data.js': 80"));
ok('app-core 拆出 appearance-core 并下调预算；MainActivity 拆出 NativeImageImportManager 并下调预算',
  lines('android/app/assets/js/app-core.js') <= 3000 && appearance.includes('font') && index.includes('/js/appearance-core.js?v=' + APP_VERSION) &&
  lines('android/app/src/com/dsh/menu/MainActivity.java') <= 3750 && lines('android/app/src/com/dsh/menu/NativeImageImportManager.java') <= 340 &&
  audit.includes("'android/app/assets/js/app-core.js': 3000") && audit.includes("'android/app/src/com/dsh/menu/MainActivity.java': 3750") && audit.includes("'android/app/src/com/dsh/menu/NativeImageImportManager.java': 340") &&
  staticGates.includes('MAIN_BUDGET = 3750') && staticGates.includes('APP_CORE_BUDGET = 3000') && tsconfig.includes('android/app/assets/js/appearance-core.js'));

ok('设置搜索：Ctrl/Cmd+K 与 / 快捷键、mark 高亮、按标签分组、猜你想找相近建议',
  search.includes("key.toLowerCase() === 'k'") && search.includes("key === '/'") && search.includes('<mark class="settings-search-mark">') &&
  search.includes('settings-search-group') && search.includes('settings-search-group-title') && search.includes('settings-search-suggestion') && search.includes('猜你想找') &&
  index.includes('id="settingsSearchKbd"') && css.includes('.settings-search-mark') && css.includes('.settings-search-group') && css.includes('.settings-search-suggestion'));
ok('未保存守卫：autosave/staged 模式、字段级校验、beforeunload/pagehide、恢复提示',
  guard.includes("mode === 'autosave'") && guard.includes("UNLOAD_KEY = 'menu_settings_unload_mark_v1'") && guard.includes("addEventListener('beforeunload'") && guard.includes("addEventListener('pagehide'") &&
  guard.includes('端口应为 1-65535 的整数') && guard.includes('请输入有效的主机地址') && guard.includes('远端目录应以 / 开头') && guard.includes('aria-invalid') && guard.includes('settings-field-error') &&
  ['preferences', 'autoBackup', 'mediaManager', 'export'].every(id => new RegExp('data-setting-id="' + id + '"[^>]*data-settings-dirty-guard="autosave"').test(index)) &&
  ['deviceSync', 'netdisk'].every(id => new RegExp('data-setting-id="' + id + '"[^>]*data-settings-dirty-guard="1"').test(index)) &&
  index.includes('id="lanHostIp"') && index.includes('data-validate="host"') && index.includes('id="lanHostPort"') && index.includes('min="1" max="65535"') && index.includes('data-validate="port"') && index.includes('id="baiduDir"') && index.includes('data-validate="remote-path"'));
ok('内容深链前端：recipe/draft/trash 路由、严格 ID、拒绝 query/fragment/https，index 加载',
  deepLinks.includes('function openRecipe') && deepLinks.includes('function openDraft') && deepLinks.includes('function openTrash') && deepLinks.includes('function validId') &&
  deepLinks.includes("'..'") && deepLinks.includes("charAt(0) !== '.'") && deepLinks.includes("h === '#trash'") && deepLinks.includes('window.onAppDeepLink') && index.includes('/js/app-deep-links.js?v=' + APP_VERSION) &&
  ['dish-list.js','dish-form.js','dish-crud.js'].map(f => read('android/app/assets/js/' + f)).join('\n').includes('openDetail: openDetail') && tsconfig.includes('android/app/assets/js/app-deep-links.js') && audit.includes("'android/app/assets/js/app-deep-links.js': 130"));
ok('Android 原生深链：严格解析内容路由、Manifest host、冷/热启动接线',
  read('android/app/src/com/dsh/menu/NativeDeepLinks.java').includes('contentHashFromUri') && read('android/app/src/com/dsh/menu/NativeDeepLinks.java').includes('getRawQuery() != null') &&
  read('android/app/src/com/dsh/menu/NativeDeepLinks.java').includes('contentHashFromIntent') &&
  ['menuapp', 'recipe', 'draft', 'trash'].every(x => read('android/app/AndroidManifest.xml').includes(x)) &&
  read('android/app/src/com/dsh/menu/MainActivity.java').includes('NativeDeepLinks.contentHashFromIntent(getIntent())') && read('android/app/src/com/dsh/menu/MainActivity.java').includes('notifyJs("onAppDeepLink", contentHash)'));
ok('桌面端深链：严格 query/userinfo 拒绝 + recipe/draft/trash + main 优先 onAppDeepLink',
  read('desktop/deep-link.js').includes('contentHashFromUrl') && read('desktop/deep-link.js').includes('u.search || u.hash || u.username || u.password') &&
  read('desktop/main.js').includes('deepLink.contentHashFromArgv(process.argv)') && read('desktop/main.js').includes('window.onAppDeepLink || window.onSettingsDeepLink') && read('desktop/main.js').includes('deepLink.hashFromUrl(url)'));
const dl = await import('../desktop/deep-link.js').then(m => m.default || m);
ok('desktop-deep-link 行为：内容路由解析、空路径 trash、拒绝 query/fragment/userinfo/多段',
  dl.hashFromUrl('menuapp://recipe/d_abc-1') === '#recipe/d_abc-1' && dl.hashFromUrl('menuapp://draft/dr_123') === '#draft/dr_123' && dl.hashFromUrl('menuapp://trash') === '#trash' && dl.hashFromUrl('menuapp://trash/') === '#trash' &&
  dl.hashFromUrl('menuapp://recipe/a?token=1') === '' && dl.hashFromUrl('menuapp://recipe/a#frag') === '' && dl.hashFromUrl('menuapp://recipe/a/b') === '' && dl.hashFromUrl('menuapp://recipe/..%2Fx') === '' && dl.hashFromUrl('menuapp://trash/x') === '' && dl.hashFromUrl('menuapp://u@recipe/a') === '' && dl.contentHashFromArgv(['x', 'menuapp://draft/d1']) === '#draft/d1');

const langs = ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'];
const vals = read('android/app/res/values/strings.xml');
const nativeKeys = [...vals.matchAll(/<string name="(native_[^"]+)"/g)].map(m => m[1]);
ok('原生 strings.xml：v3.166 新增 52 条 + v3.181 新增 46 条 native_* 资源、8 套语言全部覆盖且主要页面已改用 getString',
  nativeKeys.length >= 98 && nativeKeys.includes('native_page_crash_message') && nativeKeys.includes('native_ring_picker_fail_fmt') && nativeKeys.includes('native_folder_opened_fmt') &&
  langs.every(l => { const s = read(`android/app/res/values-${l}/strings.xml`); return nativeKeys.every(k => s.includes(`name="${k}"`)); }) &&
  ['CrashReporter.java', 'MainActivity.java', 'NativeAlarmManager.java', 'NativePdfManager.java', 'P2PService.java', 'PlayerActivity.java', 'NativeSensorManager.java'].every(f => read('android/app/src/com/dsh/menu/' + f).includes('R.string.native_')));
const baseline = JSON.parse(read('scripts/i18n_native_baseline.json'));
ok('原生 i18n 基线：硬编码 <=500 且 Dialog/Toast/Notification/Widget 归零，审计报告 100% 覆盖',
  baseline.total <= 500 && !Object.keys(baseline.categories || {}).some(k => ['Dialog', 'Toast', 'Notification', 'Widget'].includes(k)) &&
  read('docs/I18N-NATIVE-AUDIT.md').includes('全部语言 100% 覆盖') && baseline.total === Object.values(baseline.files || {}).reduce((a, b) => a + b, 0));
const manualDoc = JSON.parse(read('i18n/manual-overrides.json'));
const manual = manualDoc.overrides;
const newKeys = ['猜你想找', '未找到该草稿', '未找到该菜品', '请填写必填项', '请输入有效数值', '请输入有效网址', '输入格式不正确', '媒体回收站不可用', '数值超出允许范围', '请输入有效的主机地址', '存在无效输入，请先修正', '远端目录应以 / 开头', '当前环境不支持打开菜品详情', '检测到上次离开设置时有未保存修改', '端口应为 1-65535 的整数', '按 Ctrl+K 或 / 快速搜索', '暂不支持恢复该类型草稿'];
const reviewed = ['保存', '删除', '导入', '视频', '文件夹', '取消', '编辑', '媒体管理', '草稿', '媒体回收站', '压缩预设', '省空间', '均衡', '高画质'];
ok('WebView 人工覆盖：>=720 条，新增设置/校验/深链与高频按钮错误文案 7 语言齐备并写入自动字典',
  Object.keys(manual).length >= 720 && [...newKeys, ...reviewed].every(k => manual[k] && langs.every(l => typeof manual[k][l] === 'string' && manual[k][l].trim())) &&
  langs.every(l => { const d = readAutoI18nDicts(root)[l] || {}; return !!d['猜你想找'] && !!d['端口应为 1-65535 的整数'] && !!d['媒体回收站不可用'] && !!d['压缩预设']; }));
ok('v3.166 静态/无头/javac 回归与 CI/发布工作流阻塞接线',
  fs.existsSync(path.join(root, 'tests/sim-device/feat-settings-guard-deeplink-3166.mjs')) &&
  read('tests/run-headless-tests.mjs').includes('feat-settings-guard-deeplink-3166.mjs') &&
  read('tests/native-media-actions-test.mjs').includes('v3.166 NativeDeepLinks content hash recipe/draft/trash') &&
  read('.github/workflows/ci.yml').includes('node tests/feat-v3166-test.mjs') && read('.github/workflows/release.yml').includes('node tests/feat-v3166-test.mjs'));
ok('版本同步 v' + APP_VERSION + ' (' + APP_VERSION_CODE + ') 且 CHANGELOG/APP_CHANGELOG/README/文档齐备',
  DESKTOP_VERSION === APP_VERSION + '.0' &&
  read('android/app/src/com/dsh/menu/NativeStorageBrowser.java').includes('"' + APP_VERSION + '"') && read('android/app/assets/js/about-module.js').includes("version:'" + APP_VERSION + "'") &&
  read('CHANGELOG.md').includes('## v' + APP_VERSION) && read('README.md').includes(APP_VERSION) && read('docs/REAL-DEVICE-CHECKLIST.md').includes('v' + APP_VERSION) &&
  read('docs/REAL-DEVICE-MATRIX.md').includes('v' + APP_VERSION) && read('docs/PRIVACY.md').includes('v' + APP_VERSION));

if (fail) { console.error(`FAIL feat-v3166 (${fail} failures)`); process.exit(1); }
console.log('PASS feat-v3166 all checks');