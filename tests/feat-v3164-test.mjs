#!/usr/bin/env node
// v3.166 回归：设置子项独立子页 / hash 路由深链 / 返回与复制链接 / 历史同步 / Android 返回键 / 多语言与版本
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, APP_VERSION_CODE, DESKTOP_VERSION } from './_version.mjs';
import { readAutoI18nDicts } from './lib/i18n-auto.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };

const subnav = read('android/app/assets/js/settings-subnav.js');
const toolsHub = read('android/app/assets/js/tools-hub.js');
const core = ['app-core.js','appearance-apply.js','core-runtime.js','core-ui.js','core-state.js','core-directory.js','cooking-mode.js','dish-library-config.js','menu-export-import.js','core-update.js','log-panel.js'].map(f => read('android/app/assets/js/' + f)).join('\n');
const css = read('android/app/assets/css/app.css');
const index = read('android/app/assets/index.html');

ok('settings-subnav 提供子页路由/深链/历史/复制链接/返回 API',
  ['parseHash', 'routeHash', 'openFromHash', 'syncFromHistory', 'prepareOpen', 'onClose', 'focus', 'back', 'copyLink', 'current',
    "'#settings/'", 'settings-subpage-bar', 'settings-subpage-mode', 'settings-subpage-active', '复制应用内链接', '已复制应用内链接', 'aria-current', 'popstate', 'history.pushState'].every(k => subnav.includes(k)),
  'missing subpage router markers');
ok('settings-subnav 解析 #settings/<tab>/<target>，仅接受 5 个主标签，子页隐藏非目标项',
  subnav.includes("const TABS = ['general', 'appearance', 'data', 'api', 'about']") &&
  subnav.includes('^#settings\\/([^/?#]+)') && subnav.includes('settings-subpage-mode') && subnav.includes('settings-subpage-active'));
ok('tools-hub 接入子页 activate(target)/prepareOpen/onClose，并避免工具中心 popstate 抢占设置路由',
  toolsHub.includes('function switchSettingsTab(tab, opts)') && toolsHub.includes('MenuSettingsSubnav.activate(active, target, { urlMode })') &&
  toolsHub.includes('function openSettings(tab, target, opts)') && toolsHub.includes('MenuSettingsSubnav.prepareOpen') &&
  toolsHub.includes('MenuSettingsSubnav.onClose') && /if\(document\.querySelector\('#settingsOverlay\.open'\)\) return;/.test(toolsHub));
ok('app-core 启动深链自动打开设置子页，Android 返回键逐级退出子页',
  core.includes('function bootOpenSettingsHash()') && core.includes('MenuSettingsSubnav.openFromHash()') &&
  (core.match(/bootOpenSettingsHash\(\);/g) || []).length >= 2 && core.includes('MenuSettingsSubnav.current()') && core.includes('MenuSettingsSubnav.back(sub.tab)'));
ok('CSS 提供子页返回栏/面包屑/复制按钮与子页单列展示，主标签根页保留双列规则',
  ['.settings-subpage-bar', '.settings-subpage-bar[hidden]', '.settings-subpage-back', '.settings-subpage-copy', '.settings-subpage-mode .settings-subnav-target', '.settings-subpage-mode .settings-subnav-target.settings-subpage-active',
    '#settingsAppearanceHost.settings-subpage-mode>section', '#settingsDataHost.settings-subpage-mode>section', 'grid-template-columns:repeat(2,minmax(0,1fr))'].every(k => css.includes(k)));
ok('index.html 缓存串同为当前版本，脚本顺序 app-core → tools-hub → settings-subnav',
  index.includes('/js/app-core.js?v=' + APP_VERSION) && index.includes('/js/tools-hub.js?v=' + APP_VERSION) && index.includes('/js/settings-subnav.js?v=' + APP_VERSION) &&
  index.indexOf('/js/app-core.js?v=') < index.indexOf('/js/tools-hub.js?v=') && index.indexOf('/js/tools-hub.js?v=') < index.indexOf('/js/settings-subnav.js?v='));

const manual = JSON.parse(read('i18n/manual-overrides.json')).overrides;
const langs = ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'];
const autoDicts = readAutoI18nDicts(root);
ok('子页新增文案已人工覆盖 7 语言，自动字典重新生成并包含新 key',
  ['复制应用内链接', '已复制应用内链接'].every(k => manual[k] && langs.every(l => typeof manual[k][l] === 'string' && manual[k][l].trim())) &&
  langs.every(l => autoDicts[l] && autoDicts[l]['复制应用内链接'] && autoDicts[l]['已复制应用内链接']) &&
  Object.keys(manual).length >= 640);

ok('无头回归与静态回归已接线',
  fs.existsSync(path.join(root, 'tests/sim-device/feat-settings-subpage-3164.mjs')) &&
  read('tests/run-headless-tests.mjs').includes('feat-settings-subpage-3164.mjs') &&
  read('tests/sim-device/feat-settings-custom-3159.mjs').includes('settings-subpage-mode') && read('tests/sim-device/feat-settings-custom-3159.mjs').includes('内容总管理独立子页'));

const browser = read('android/app/src/com/dsh/menu/NativeStorageBrowser.java');
ok('版本号统一为当前 v' + APP_VERSION + ' (' + APP_VERSION_CODE + ')',
  DESKTOP_VERSION === APP_VERSION + '.0' && browser.includes('"' + APP_VERSION + '"') &&
  read('desktop/main.js').includes("APP_VERSION = '" + APP_VERSION + "'") && read('desktop/main.js').includes("VERSION_CODE = '" + APP_VERSION_CODE + "'") && read('scripts/ci_check.py').includes('version consistency'));
ok('CHANGELOG / APP_CHANGELOG / README 记录 v3.166 历史与当前版本',
  read('CHANGELOG.md').includes('## v3.166') && read('CHANGELOG.md').includes('## v' + APP_VERSION) && read('android/app/assets/js/about-module.js').includes("version:'3.166'") && read('android/app/assets/js/about-module.js').includes("version:'" + APP_VERSION + "'") && read('README.md').includes(APP_VERSION));

if (fail) { console.error(`FAIL feat-v3164 (${fail} failures)`); process.exit(1); }
console.log('PASS feat-v3164 all checks');