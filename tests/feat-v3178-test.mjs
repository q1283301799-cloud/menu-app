#!/usr/bin/env node
// v3.178 回归：APK/EXE 文本注释等长空白剥离、PNG 图标无损转 WebP、i18n key 分组排序、Zopfli 8 次迭代与构建链接线。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, APP_VERSION_CODE, DESKTOP_VERSION } from './_version.mjs';
import { readAutoI18nDicts } from './lib/i18n-auto.mjs';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const exists = p => fs.existsSync(path.join(root, p));
const size = p => fs.statSync(path.join(root, p)).size;
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };
const langs = ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'];

// 1) 构建期 PNG → 无损 WebP：源 PNG 保留，build-linux/ci-build 在临时 res 输出 WebP
const iconPng = 'android/app/res/mipmap-xxxhdpi/ic_launcher.png';
const fgIconPng = 'android/app/res/mipmap-xxxhdpi/ic_launcher_foreground.png';
const iconWebpSrc = 'android/app/res/mipmap-xxxhdpi/ic_launcher.webp';
const fgIconWebpSrc = 'android/app/res/mipmap-xxxhdpi/ic_launcher_foreground.webp';
const prep = read('scripts/prepare_webp_res.py');
const tmpRes = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-v3178-res-'));
const prepRun = spawnSync('python3', [path.join(root, 'scripts/prepare_webp_res.py'), '--src', path.join(root, 'android/app/res'), '--dst', tmpRes], { cwd: root, encoding: 'utf8' });
const tmpIcon = path.join(tmpRes, 'mipmap-xxxhdpi', 'ic_launcher.webp');
const tmpFg = path.join(tmpRes, 'mipmap-xxxhdpi', 'ic_launcher_foreground.webp');
const tmpIconPng = path.join(tmpRes, 'mipmap-xxxhdpi', 'ic_launcher.png');
let pixelsOk = false;
if (prepRun.status === 0 && fs.existsSync(tmpIcon) && fs.existsSync(tmpFg)) {
  const py = 'from PIL import Image; import sys; a=sys.argv; assert all(Image.open(a[i]).convert("RGBA").tobytes()==Image.open(a[i+1]).convert("RGBA").tobytes() for i in (1,3))';
  pixelsOk = spawnSync('python3', ['-c', py, path.join(root, iconPng), tmpIcon, path.join(root, fgIconPng), tmpFg], { encoding: 'utf8' }).status === 0;
}
const buildLinux = read('android/build-linux.sh');
const ciBuild = read('android/ci-build.sh');
const reqDev = read('requirements-dev.txt');
const ciNow = read('.github/workflows/ci.yml');
const relNow = read('.github/workflows/release.yml');
ok('v3.178 构建期 PNG 无损转 WebP（22,326→9,694 B，逐像素一致，源 PNG 保留，低密度目录仍为空）',
  exists(iconPng) && exists(fgIconPng) && !exists(iconWebpSrc) && !exists(fgIconWebpSrc) &&
  size(iconPng) === 10587 && size(fgIconPng) === 11739 &&
  prepRun.status === 0 && fs.existsSync(tmpIcon) && fs.existsSync(tmpFg) && !fs.existsSync(tmpIconPng) &&
  fs.statSync(tmpIcon).size === 4730 && fs.statSync(tmpFg).size === 4964 &&
  (fs.statSync(tmpIcon).size + fs.statSync(tmpFg).size) < 10000 && pixelsOk &&
  prep.includes('lossless=True, quality=100, method=6, exact=True') &&
  buildLinux.includes('prepare_webp_res.py') && buildLinux.includes('compile --dir "$out/res"') &&
  ciBuild.includes('prepare_webp_res.py') && ciBuild.includes('compile --dir "$out/res"') &&
  reqDev.includes('Pillow==13.0.0') && (relNow.match(/Pillow==13\.0\.0/g) || []).length === 2 &&
  ciNow.includes('Pillow==13.0.0') &&
  read('android/app/res/mipmap-anydpi-v26/ic_launcher.xml').includes('@mipmap/ic_launcher_foreground') &&
  read('android/app/AndroidManifest.xml').includes('android:icon="@mipmap/ic_launcher"') &&
  ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi'].every(d => !exists('android/app/res/mipmap-' + d)),
  JSON.stringify({ status: prepRun.status, stderr: prepRun.stderr, pixelsOk }));
fs.rmSync(tmpRes, { recursive: true, force: true });

// 2) pack_apk 注释剥离接线与 acorn 依赖
const pack = read('scripts/pack_apk.py');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
ok('v3.178 APK 打包器接入 JS/CSS/HTML 注释等长空白剥离（acorn 精确解析，Node 缺失自动跳过）',
  pack.includes('def strip_comments_keep_layout(text, kind):') &&
  pack.includes('def strip_js_comments_from_entries(entries, raws):') &&
  pack.includes("strip_js_comments.mjs") && pack.includes('COMMENT_KEEP_RE') &&
  pack.includes('strip_js_comments_from_entries(entries, raws)') &&
  pack.includes("low.endswith(('.css', '.html'))") &&
  pack.includes("MENU_APK_ZOPFLI_ITER', '8'") &&
  pack.includes('brotli.compress(data, mode=brotli.MODE_TEXT, quality=11, lgwin=22)') &&
  exists('scripts/strip_js_comments.mjs') && exists('scripts/strip_comments_lib.cjs') &&
  pkg.devDependencies.acorn === '8.19.2' && lock.packages[''].devDependencies.acorn === '8.19.2' &&
  read('scripts/strip_comments_lib.cjs').includes('function stripJavaScript(src, acorn)') &&
  read('desktop/after-pack.js').includes('stripAssetComments(dir)') &&
  read('desktop/after-pack.js').includes("require('../scripts/strip_comments_lib.cjs')"), 'strip wiring');

// 3) 注释剥离脚本行为：同长度/行号/列号、字符串与模板字面量不受影响、许可证注释保留、token 流一致
const acorn = require('acorn');
const sample = [
  '// remove me',
  "const url = 'http://example.com/*keep*/';",
  'const tpl = `a // b /* c */\\nline2`;',
  'const re = /a\\/\\/b/g; /* inline */ const sum = 1 + 2;',
  '/*! Copyright 2026 MenuApp — keep license */',
  'function f(){ return 1; }',
  '',
].join('\n');
const helper = spawnSync(process.execPath, [path.join(root, 'scripts', 'strip_js_comments.mjs')], {
  cwd: root,
  input: JSON.stringify([{ name: 'assets/js/sample.js', text: sample }]),
  encoding: 'utf8',
});
let stripped = '';
try { stripped = JSON.parse(helper.stdout || '{}')['assets/js/sample.js'] || ''; } catch (_e) { stripped = ''; }
const tokenSig = src => {
  const out = [];
  for (const sourceType of ['script', 'module']) {
    const toks = [];
    try {
      acorn.parse(src, { ecmaVersion: 'latest', sourceType, allowHashBang: true, onToken: t => toks.push(String(t.type.label) + ':' + String(t.value ?? '')) });
      return JSON.stringify(toks);
    } catch (_e) { /* next */ }
  }
  return out.join(',');
};
let leftoverComments = [];
try {
  acorn.parse(stripped, { ecmaVersion: 'latest', sourceType: 'script', onComment: (_block, text) => { leftoverComments.push(text); } });
} catch (_e) { leftoverComments = ['<parse error>']; }
ok('v3.178 注释剥离保持等长布局/token 流/许可证注释，stripped 结果仅保留许可证注释',
  helper.status === 0 && stripped.length === sample.length &&
  stripped.split('\n').length === sample.split('\n').length &&
  leftoverComments.length === 1 && leftoverComments[0].includes('Copyright 2026 MenuApp') &&
  tokenSig(stripped) === tokenSig(sample) &&
  stripped.includes("'http://example.com/*keep*/'") && stripped.includes('`a // b /* c */') &&
  stripped.includes('/*! Copyright 2026 MenuApp — keep license */') &&
  !stripped.includes('// remove me') && !stripped.includes('/* inline */'), helper.stderr);

// 4) i18n key 表按英文译文分组排序，总 Brotli 体积下降
const dicts = readAutoI18nDicts(root);
const keysMatch = read('android/app/assets/js/i18n-auto-keys.js').match(/__menuAutoI18nKeys\s*=\s*(\[[\s\S]*\])\s*;/);
let keys = [];
try { keys = keysMatch ? JSON.parse(keysMatch[1]) : []; } catch (_e) { keys = []; }
const cmp = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
let sortedOk = keys.length > 3000;
for (let i = 1; sortedOk && i < keys.length; i++) {
  const pa = dicts && dicts.en ? (dicts.en[keys[i - 1]] || '') : '';
  const pb = dicts && dicts.en ? (dicts.en[keys[i]] || '') : '';
  if (cmp(pa, pb) > 0 || (pa === pb && cmp(keys[i - 1], keys[i]) > 0)) sortedOk = false;
}
let i18nBrTotal = 0;
const consts = zlib.constants;
for (const name of ['i18n-auto-keys.js', ...langs.map(l => `i18n-auto-${l}.js`)]) {
  const p = path.join(root, 'android/app/assets/js', name);
  const br = zlib.brotliCompressSync(fs.readFileSync(p), { params: { [consts.BROTLI_PARAM_QUALITY]: 11, [consts.BROTLI_PARAM_MODE]: 1, [consts.BROTLI_PARAM_LGWIN]: 22 } });
  i18nBrTotal += br.length;
}
ok('v3.178 i18n 共享 key 表按英文译文分组排序且 8 文件 Brotli 总计 <317KB（较原顺序少约 4KB）',
  read('scripts/build_i18n_auto.py').includes("key=lambda x: ((d_by_lang.get('en', {}).get(x) or ''), x)") &&
  sortedOk && i18nBrTotal > 250000 && i18nBrTotal < 317000 &&
  dicts && dicts.en && dicts.en['批量删除'] === 'Batch delete',
  JSON.stringify({ keys: keys.length, i18nBrTotal }));

// 5) Release 构建链安装 Node/acorn，测试接入 CI/Release 与版本文档
const ci = read('.github/workflows/ci.yml');
const rel = read('.github/workflows/release.yml');
const afterPack = read('desktop/after-pack.js');
ok('v3.178 Release apk/apk-repro/desktop 固定 npm ci 安装 acorn，feat-v3178 接入 CI/Release，版本文档同步',
  (rel.match(/npm ci --no-audit --no-fund/g) || []).length >= 4 &&
  (rel.match(/node-version-file: '\.nvmrc'/g) || []).length >= 4 &&
  afterPack.includes('stripAssetComments') && afterPack.includes("electronPlatformName !== 'win32'") &&
  ci.includes('Install root Node dependencies for afterPack comment stripper') &&
  rel.includes("branches: ['v*']") && rel.includes("startsWith(github.ref, 'refs/heads/v')") &&
  ci.includes('node tests/feat-v3178-test.mjs') && rel.includes('node tests/feat-v3178-test.mjs') &&
  APP_VERSION === '3.178' && APP_VERSION_CODE === '195' && DESKTOP_VERSION === '3.178.0' &&
  read('android/app/assets/js/about-module.js').includes("version:'3.178'") &&
  read('android/app/assets/js/about-module.js').split('\n').length <= 801 &&
  read('CHANGELOG.md').includes('## v3.178') &&
  read('README.md').includes('3.178') &&
  read('docs/REAL-DEVICE-CHECKLIST.md').includes('v3.178') &&
  read('docs/REAL-DEVICE-MATRIX.md').includes('v3.178') &&
  read('docs/PRIVACY.md').includes('v3.178'), 'release chain');

if (fail) { console.error(`FAIL feat-v3178 (${fail} failures)`); process.exit(1); }
console.log('PASS feat-v3178 all checks');