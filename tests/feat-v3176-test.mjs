#!/usr/bin/env node
// v3.181 回归：食材分类器（最长词优先/歧义词修正/后缀兜底）+ APK Brotli 文本资源/字体裁剪 + Windows 去除未用 dxcompiler。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, APP_VERSION_CODE, DESKTOP_VERSION } from './_version.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const exists = p => fs.existsSync(path.join(root, p));
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };

const ctx = { window: {}, console };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('android/app/assets/js/ingredient-classifier.js'), ctx);
const C = ctx.MenuIngredientClassifier || {};
const expect = {
  vegetable: ['番茄', '青椒', '小米椒', '油菜', '鸡油菌', '羊肚菌', '牛油果', '玉米笋', '红薯', '紫甘蓝', '香蕉', '冬枣', '豆腐', '豆皮'],
  meat: ['猪肉', '鸡翅', '鸭腿', '三文鱼', '虾皮', '花蛤', '生蚝', '鱿鱼', '肉丸', '鸡胸肉', '培根', '牛腩'],
  seasoning: ['花椒', '胡椒', '花椒粉', '八角', '肉桂', '肉蔻', '番茄酱', '辣椒酱', '辣椒油', '蚝油', '鱼露', '酱油', '花生油', '猪油', '牛油', '淀粉', '面粉', '酵母', '腐竹', '紫菜', '海带', '木耳', '红枣', '枸杞', '火锅底料', '五香粉', '芝麻酱', '蛋黄酱'],
  staple: ['鸡蛋', '鸭蛋', '皮蛋', '蛋黄', '牛奶', '酸奶', '奶酪', '黄油', '奶油', '奶油奶酪', '豆浆', '奶粉', '大米', '小米', '米粉', '面条', '面包', '燕麦片', '玉米', '红豆', '藕粉', '豆腐脑'],
  other: ['神秘食材', '']
};
const bad = [];
for (const [want, names] of Object.entries(expect)) {
  for (const name of names) {
    const got = C.classify ? C.classify(name) : 'MISSING';
    if (got !== want) bad.push(`${name}:${got}!=${want}`);
  }
}
ok('v3.181 食材分类器歧义修正：花椒/胡椒/番茄酱/辣椒酱归调料，黄油/奶油归蛋奶，牛油归调料，鸡蛋归蛋奶，小米椒归蔬菜，鸡油菌/羊肚菌归蔬菜',
  typeof C.classify === 'function' && bad.length === 0, bad.join(', '));
ok('v3.181 分类器边界：括号备注/空白归一、未识别走后缀兜底、解释与分组名可用',
  C.normalize && C.normalize(' 花椒（可选） ') === '花椒' && C.classify('奇奇菜') === 'vegetable' && C.classify('特殊粉') === 'seasoning' &&
  C.classify('神秘肉片') === 'meat' && C.classify('神秘蛋') === 'staple' && C.classify('未知食材') === 'other' &&
  C.groupName('seasoning') === '调料 / 干货' && C.groups && C.groups().length === 5 && C.explain('黄油').group === '主食 / 蛋奶',
  JSON.stringify([C.classify('奇奇菜'), C.classify('特殊粉'), C.classify('神秘肉片'), C.classify('神秘蛋'), C.explain && C.explain('黄油')]));

const stats = ['stats-random.js','stats-plan-week.js','stats-plan.js'].map(f => read('android/app/assets/js/' + f)).join('\n');
const index = read('android/app/assets/index.html');
const tsconfig = read('tsconfig.core.checkjs.json');
const types = read('types/menu-globals-core.d.ts');
const audit = read('scripts/code_audit.py');
ok('v3.181 购物/库存分类接入 MenuIngredientClassifier：stats-plan 不再按旧组顺序 includes，分类器在 stats-plan 之前加载并纳入 checkJs/预算',
  stats.includes('MenuIngredientClassifier.classify') && stats.includes('MenuIngredientClassifier.groupName') && !stats.includes("const SHOP_GROUPS = [") &&
  index.indexOf('/js/ingredient-classifier.js') > index.indexOf('/js/ingredient-parser.js') &&
  index.indexOf('/js/ingredient-classifier.js') < index.indexOf('/js/stats-plan.js') &&
  tsconfig.includes('android/app/assets/js/ingredient-classifier.js') && types.includes('declare var MenuIngredientClassifier: any;') &&
  audit.includes("'android/app/assets/js/ingredient-classifier.js': 180"), 'wiring');

const pack = read('scripts/pack_apk.py');
const localServer = read('android/app/src/com/dsh/menu/LocalServer.java');
const release = read('.github/workflows/release.yml');
ok('v3.181 APK 文本资源 Brotli 预压缩：pack_apk 写入 __brotli__ 标记并保留原流回退，LocalServer 仅在标记存在时返回 Content-Encoding: br',
  pack.includes('BROTLI_MARKER') && pack.includes('BROTLI_EXTS') && pack.includes('def compress_text_assets') &&
  pack.includes('brotli.compress(data, mode=brotli.MODE_TEXT, quality=11, lgwin=22)') && pack.includes('import brotli') &&
  pack.includes('if br is None or len(br) >= e[\'csize\']:') && pack.includes('entries, brotli_count = compress_text_assets(entries)') &&
  localServer.includes('hasBrotliAssets') && localServer.includes('readAsset("__brotli__")') && localServer.includes('Content-Encoding: br') &&
  localServer.includes('isBrotliAsset') && localServer.includes('Vary: Accept-Encoding') &&
  read('requirements-dev.txt').includes('brotli==1.2.1') && (release.match(/brotli==1\.2\.1/g) || []).length >= 2, 'brotli wiring');

const subset = read('scripts/subset_fonts.py');
const fontNoto = fs.statSync(path.join(root, 'android/app/assets/fonts/noto-sans-sc.woff2')).size;
const fontLxgw = fs.statSync(path.join(root, 'android/app/assets/fonts/lxgw-wen-kai.woff2')).size;
ok('v3.181 字体子集裁剪：跳过内部词表字符、仅保留横排常用 OpenType 特性并移除竖排/BASE 表，两个 woff2 均进一步缩小',
  subset.includes('SKIP_FILES') && subset.includes("'--layout-features=kern,ccmp,mark,mkmk'") &&
  subset.includes("'--drop-tables+=BASE,VORG,vhea,vmtx'") && subset.includes('ingredient-classifier.js') &&
  fontNoto < 400000 && fontLxgw < 350000 && (fontNoto + fontLxgw) < 740000,
  JSON.stringify({ fontNoto, fontLxgw }));

const desktopPkg = JSON.parse(read('desktop/package.json'));
const afterPack = read('desktop/after-pack.js');
ok('v3.181 Windows EXE 移除未用 dxcompiler.dll 与 default_app.asar：afterPack 接线、仅 win32 删除、不影响 WebGL/语言包/业务资源',
  desktopPkg.build.afterPack === './after-pack.js' && desktopPkg.build.compression === 'maximum' &&
  Array.isArray(desktopPkg.build.electronLanguages) && desktopPkg.build.electronLanguages.length === 9 &&
  afterPack.includes('dxcompiler.dll') && afterPack.includes('default_app.asar') && afterPack.includes("electronPlatformName !== 'win32'") &&
  afterPack.includes('fs.rmSync'), 'desktop afterPack');

const manifest = read('android/app/AndroidManifest.xml');
ok('v3.181 版本/文档/CI 接线：3.181/196 全链路、CHANGELOG/README/真机文档/隐私说明含当前版本、新测试接入 CI 与 Release',
  APP_VERSION === '3.181' && APP_VERSION_CODE === '196' && DESKTOP_VERSION === '3.181.0' &&
  manifest.includes('android:versionName="3.181"') && manifest.includes('android:versionCode="196"') &&
  read('CHANGELOG.md').includes('## v' + APP_VERSION) && read('README.md').includes(APP_VERSION) &&
  read('docs/REAL-DEVICE-CHECKLIST.md').includes('v' + APP_VERSION) && read('docs/REAL-DEVICE-MATRIX.md').includes('v' + APP_VERSION) &&
  read('docs/PRIVACY.md').includes('v' + APP_VERSION) &&
  read('.github/workflows/ci.yml').includes('node tests/feat-v3176-test.mjs') &&
  release.includes('node tests/feat-v3176-test.mjs') &&
  read('tests/run-headless-tests.mjs').includes('feat-v3176-3176.mjs') &&
  exists('tests/sim-device/feat-v3176-3176.mjs'), 'version/docs/ci');

console.log(fail ? `FAILED ${fail}` : 'PASS all');
process.exit(fail ? 1 : 0);