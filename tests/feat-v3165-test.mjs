#!/usr/bin/env node
// v3.166 回归：设置稳定 ID/搜索/常用/摘要/历史栈/无障碍/脏状态提醒/跨设备 menuapp 深链/二维码/桌面与 Android 接线
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { APP_VERSION, APP_VERSION_CODE, DESKTOP_VERSION } from './_version.mjs';
import { readAutoI18nDicts } from './lib/i18n-auto.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };

const registry = read('android/app/assets/js/settings-registry.js');
const registryData = read('android/app/assets/js/settings-registry-data.js');
const registryAll = registryData + '\n' + registry;
const subnav = read('android/app/assets/js/settings-subnav.js');
const toolsHub = read('android/app/assets/js/tools-hub.js');
const index = read('android/app/assets/index.html');
const css = read('android/app/assets/css/app.css');
const mainJava = read('android/app/src/com/dsh/menu/MainActivity.java');
const nativeDeep = read('android/app/src/com/dsh/menu/NativeDeepLinks.java');
const manifest = read('android/app/AndroidManifest.xml');
const desktopMain = read('desktop/main.js');
const desktopPkg = read('desktop/package.json');
const desktopDeep = read('desktop/deep-link.js');

ok('统一设置注册表包含 37 个稳定设置项，且覆盖 5 个主标签',
  (registryAll.match(/\{ tab:'/g) || []).length >= 38 &&
  ['general','appearance','data','api','about'].every(t => registryAll.includes("tab:'" + t + "'")) &&
  ['language','theme','mediaHub','webdav','apiCenter','updates','storageHealth'].every(k => registryAll.includes("id:'" + k + "'")) &&
  ['settings-anchor-general-0','settings-anchor-data-3','storageOverviewCard','dataMediaHubCard','migrationCard'].every(k => registryAll.includes(k)) &&
  registry.includes('window.MenuSettingsRegistry') && registry.includes('MenuSettingsRegistryData'));
ok('index.html 全部设置项带稳定 data-setting-id，包含搜索/快捷/结果/live/二维码无障碍结构',
  (index.match(/data-setting-id="/g) || []).length === (registryAll.match(/\{ tab:'/g) || []).length && (index.match(/data-setting-id="/g) || []).length >= 38 &&
  index.includes('id="settingsSearch"') && index.includes('id="settingsQuickRow"') && index.includes('id="settingsSearchResults"') &&
  index.includes('id="settingsSubpageLive"') && index.includes('aria-live="polite"') &&
  index.includes('data-setting-id="webdav" data-settings-dirty-guard="1"') && index.includes('data-setting-id="diet" data-settings-dirty-guard="1"') &&
  index.indexOf('/js/settings-registry-data.js') > 0 && index.indexOf('/js/settings-registry-data.js') < index.indexOf('/js/settings-registry.js') && index.indexOf('/js/settings-registry.js') < index.indexOf('/js/settings-subnav.js'));
const subnavAll = subnav + '\n' + read('android/app/assets/js/settings-subnav-dom.js');
ok('settings-subnav 提供稳定路由、旧别名解析、搜索/最近/收藏、历史栈 replace、分享/二维码、脏守卫与深链钩子',
  ['MenuSettingsRegistry','data-subnav-key','data-summary','resolveTarget','renderQuick','searchHits','openSearchHit','guardLeave','confirmDanger','recaptureDirty',
   'copyLocalLink','shareTarget','showQr','openLocalLink','window.onSettingsDeepLink','openHash','openAppLink',
   "const mode = (activeTab === tab && activeSub) ? 'replace' : 'push';", 'ArrowRight', 'focusTitle', 'restoreChipFocus', 'aria-current', '已打开设置项：{name}'].every(k => subnavAll.includes(k)) &&
  subnav.includes("window.MenuSettingsSubnav = {") && subnav.includes('openFromHash, openHash, openAppLink'));
ok('tools-hub 校验未保存修改并刷新摘要、保护关闭/书库跳转，popstate 不抢占设置弹层',
  toolsHub.includes('MenuSettingsSubnav.guardLeave') && toolsHub.includes('MenuSettingsSubnav.recaptureDirty') &&
  toolsHub.includes('function doCloseSettings(opts)') && toolsHub.includes('MenuSettingsSubnav.isDirty') &&
  /if\(document\.querySelector\('#settingsOverlay\.open'\)\) return;/.test(toolsHub));
ok('CSS 提供搜索/快捷/摘要伪元素/脏提示/二维码弹层/读屏辅助样式',
  ['.settings-search-row', '.settings-search-results', '.settings-search-result', '.settings-quick-row', '.settings-quick-chip',
   'attr(data-summary)', '.settings-dirty-badge', '.settings-qr-modal', '.sr-only', '.settings-crumb-link'].every(k => css.includes(k)));
ok('Android 注册 menuapp://settings VIEW 深链，MainActivity 冷/热启动接线且桥接系统分享',
  manifest.includes('android.intent.action.VIEW') && manifest.includes('android:scheme="menuapp"') && manifest.includes('android:host="settings"') &&
  mainJava.includes('NativeDeepLinks.settingsHashFromIntent(getIntent())') && mainJava.includes('notifyJs("onSettingsDeepLink", settingsHash)') &&
  mainJava.includes('public void shareText(final String text)') && mainJava.includes('NativeDeepLinks.shareText(MainActivity.this, text)') &&
  nativeDeep.includes('settingsHashFromUri') && nativeDeep.includes('menuapp://') &&
  nativeDeep.includes('Intent.createChooser'));
ok('NativeDeepLinks Java 行为单测/编译探针已加入 native-media-actions-test',
  read('tests/native-media-actions-test.mjs').includes('NativeDeepLinks') && read('tests/native-media-actions-test.mjs').includes('v3.166 NativeDeepLinks parses tab + target'));
ok('Desktop 注册 menuapp 协议、single-instance 参数与 open-url 转发深链，构建文件列表包含 deep-link.js',
  desktopMain.includes("const deepLink = require('./deep-link')") && desktopMain.includes("app.setAsDefaultProtocolClient('menuapp'") &&
  desktopMain.includes('pendingSettingsHash = deepLink.settingsHashFromArgv(process.argv)') &&
  desktopMain.includes("app.on('open-url'") && desktopMain.includes("app.on('second-instance'") && desktopMain.includes('sendSettingsHash(hash)') &&
  desktopMain.includes("ctx.localOrigin + '/index.html' + initialHash") &&
  desktopPkg.includes('"deep-link.js"') && desktopDeep.includes('settingsHashFromUrl') && desktopDeep.includes('settingsHashFromArgv'));
const dl = require(path.join(root, 'desktop/deep-link.js'));
ok('desktop/deep-link 行为：解析 menuapp 深链、默认 general、拒绝非法 host/tab/多段/控制字符/https',
  dl.settingsHashFromUrl('menuapp://settings/data/mediaHub') === '#settings/data/mediaHub' &&
  dl.settingsHashFromUrl('menuapp://settings') === '#settings/general' &&
  dl.settingsHashFromUrl('MENUAPP://SETTINGS/appearance/theme') === '#settings/appearance/theme' &&
  dl.settingsHashFromArgv(['/app/menu-app', '--foo', 'menuapp://settings/data/webdav']) === '#settings/data/webdav' &&
  dl.settingsHashFromUrl('https://settings/data/x') === '' && dl.settingsHashFromUrl('menuapp://other/data/x') === '' &&
  dl.settingsHashFromUrl('menuapp://settings/nope/x') === '' && dl.settingsHashFromUrl('menuapp://settings/data/a/b') === '' &&
  dl.settingsHashFromUrl('menuapp://settings/data/%2e%2e%2fx') === '' && dl.settingsHashFromArgv([]) === '');
const manual = JSON.parse(read('i18n/manual-overrides.json')).overrides;
const langs = ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'];
const autoDicts = readAutoI18nDicts(root);
const newKeys = ['搜索设置项…','设置搜索结果','清除','离开','有未保存修改','已打开设置项：{name}','未找到该设置项，已返回设置主页',
  '已复制应用内链接','已复制本机链接','复制应用内链接','复制本机链接','分享','二维码','设置项二维码','在本机打开','关闭',
  '最近访问','常用设置','清除最近记录','无匹配设置项','已设置','未设置','深色','浅色','已开启','已关闭','已收藏'];
ok('v3.166 新增设置文案全部人工覆盖 7 语言并进入 7 个自动字典',
  newKeys.every(k => manual[k] && langs.every(l => typeof manual[k][l] === 'string' && manual[k][l].trim())) &&
  Object.keys(manual).length >= 670 &&
  langs.every(l => autoDicts[l] && autoDicts[l]['已复制应用内链接'] && autoDicts[l]['搜索设置项…']));
ok('v3.166 静态/无头回归与 CI/发布工作流阻塞接线',
  fs.existsSync(path.join(root, 'tests/sim-device/feat-settings-enhance-3165.mjs')) &&
  read('tests/run-headless-tests.mjs').includes('feat-settings-enhance-3165.mjs') &&
  read('.github/workflows/ci.yml').includes('node tests/feat-v3165-test.mjs') &&
  read('.github/workflows/release.yml').includes('node tests/feat-v3165-test.mjs') &&
  read('docs/REAL-DEVICE-MATRIX.md').includes('menuapp://settings'));
ok('tsconfig.core.checkjs.json 纳入 settings-registry.js',
  read('tsconfig.core.checkjs.json').includes('android/app/assets/js/settings-registry.js'));
const browser = read('android/app/src/com/dsh/menu/NativeStorageBrowser.java');
ok('版本号统一为当前 v' + APP_VERSION + ' (' + APP_VERSION_CODE + ')',
  DESKTOP_VERSION === APP_VERSION + '.0' && browser.includes('"' + APP_VERSION + '"') &&
  desktopMain.includes("APP_VERSION = '" + APP_VERSION + "'") && desktopMain.includes("VERSION_CODE = '" + APP_VERSION_CODE + "'") && read('scripts/ci_check.py').includes('version consistency'));
ok('CHANGELOG / APP_CHANGELOG / README 记录 v3.166 历史与当前版本',
  read('CHANGELOG.md').includes('## v3.166') && read('CHANGELOG.md').includes('## v' + APP_VERSION) && read('android/app/assets/js/about-module.js').includes("version:'3.166'") && read('android/app/assets/js/about-module.js').includes("version:'" + APP_VERSION + "'") && read('README.md').includes(APP_VERSION));

if (fail) { console.error(`FAIL feat-v3165 (${fail} failures)`); process.exit(1); }
console.log('PASS feat-v3165 all checks');
