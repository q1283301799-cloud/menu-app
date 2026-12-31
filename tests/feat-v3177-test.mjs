#!/usr/bin/env node
// v3.182 回归：多语言共享 key 表、字体布局特性二次裁剪、APK 原生库符号节剥离、CI/Release 接线与版本文档。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, APP_VERSION_CODE, DESKTOP_VERSION } from './_version.mjs';
import { readAutoI18nDicts } from './lib/i18n-auto.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const exists = p => fs.existsSync(path.join(root, p));
const size = p => fs.statSync(path.join(root, p)).size;
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };
const langs = ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'];

const build = read('scripts/build_i18n_auto.py');
const audit = read('scripts/i18n_audit.py');
const loader = read('android/app/assets/js/i18n-auto.js');
const keysSrc = read('android/app/assets/js/i18n-auto-keys.js');
const langSrc = langs.map(l => read(`android/app/assets/js/i18n-auto-${l}.js`)).join('\n');
const dicts = readAutoI18nDicts(root);
ok('v3.182 多语言共享中文 key 表：生成器/审计/加载器接线齐全且首屏仅按需加载',
  build.includes("KEYS_FILE = os.path.join(JS_DIR, 'i18n-auto-keys.js')") && build.includes('__menuAutoI18nKeys=') &&
  build.includes('__menuAutoI18nValues') && build.includes('union_keys') &&
  audit.includes("KEYS = os.path.join(JS_DIR, 'i18n-auto-keys.js')") && audit.includes('__menuAutoI18nKeys') && audit.includes('__menuAutoI18nValues') &&
  loader.includes('__menuAutoI18nValues') && loader.includes('function ensureKeys') && loader.includes('i18n-auto-keys.js') &&
  loader.includes('keysUrl()') && keysSrc.includes('__menuAutoI18nKeys=') && !langSrc.includes('__menuMergeI18n'),
  'shared i18n keys wiring');
ok('v3.182 7 语言译文按共享索引还原，内容完整且总原始体积明显下降',
  langs.every(l => exists(`android/app/assets/js/i18n-auto-${l}.js`) && read(`android/app/assets/js/i18n-auto-${l}.js`).includes('__menuAutoI18nValues')) &&
  dicts && langs.every(l => dicts[l] && Object.keys(dicts[l]).length >= 3000) &&
  dicts.en['批量删除'] === 'Batch delete' && dicts.ja['网络失败'] === 'ネットワークエラー' &&
  dicts.en['搜索设置项…'] && dicts.de['导出'] &&
  size('android/app/assets/js/i18n-auto-keys.js') + langs.reduce((a, l) => a + size(`android/app/assets/js/i18n-auto-${l}.js`), 0) < 1250000,
  JSON.stringify({ keys: size('android/app/assets/js/i18n-auto-keys.js'), en: Object.keys(dicts.en || {}).length }));

const subset = read('scripts/subset_fonts.py');
const fontNoto = size('android/app/assets/fonts/noto-sans-sc.woff2');
const fontLxgw = size('android/app/assets/fonts/lxgw-wen-kai.woff2');
ok('v3.182 字体子集去掉 locl/liga 布局闭包：cmap 覆盖不变，两字体合计再降约 156KB',
  subset.includes("'--layout-features=kern,ccmp,mark,mkmk'") && subset.includes('去掉 locl/liga') &&
  fontNoto < 260000 && fontLxgw < 350000 && (fontNoto + fontLxgw) < 600000,
  JSON.stringify({ fontNoto, fontLxgw, total: fontNoto + fontLxgw }));

const pack = read('scripts/pack_apk.py');
ok('v3.182 APK 原生库去符号节：strip_elf_symbols 安全校验 ALLOC/程序头范围并只在 .so 入口调用',
  pack.includes('def strip_elf_symbols(data):') && pack.includes("n in ('.symtab', '.strtab', '.comment')") &&
  pack.includes('data = strip_elf_symbols(data)') && pack.includes("phfmt, ph_off_i, ph_filesz_i = '<IIQQQQQQ', 2, 5") &&
  pack.includes('sh[1] != 8') && pack.includes('return data'), 'pack strip wiring');

const ci = read('.github/workflows/ci.yml');
const release = read('.github/workflows/release.yml');
const runner = read('tests/run-headless-tests.mjs');
ok('v3.182 静态与无头回归接线到 CI/Release/测试运行器，且版本文档为当前版本',
  ci.includes('node tests/feat-v3177-test.mjs') && release.includes('node tests/feat-v3177-test.mjs') &&
  exists('tests/sim-device/feat-v3177-3177.mjs') && runner.includes('feat-v3177-3177.mjs') &&
  DESKTOP_VERSION === APP_VERSION + '.0' &&
  read('android/app/src/com/dsh/menu/NativeStorageBrowser.java').includes('"' + APP_VERSION + '"') &&
  read('android/app/assets/js/about-module.js').includes("version:'" + APP_VERSION + "'") &&
  read('CHANGELOG.md').includes('## v' + APP_VERSION) && read('README.md').includes(APP_VERSION) &&
  read('docs/REAL-DEVICE-CHECKLIST.md').includes('v' + APP_VERSION) &&
  read('docs/REAL-DEVICE-MATRIX.md').includes('v' + APP_VERSION) && read('docs/PRIVACY.md').includes('v' + APP_VERSION) &&
  String(APP_VERSION_CODE).length >= 3,
  JSON.stringify({ v: APP_VERSION, code: APP_VERSION_CODE }));

if (fail) { console.error(`FAIL feat-v3177 (${fail} failures)`); process.exit(1); }
console.log('PASS feat-v3177 all checks');
