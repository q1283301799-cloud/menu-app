#!/usr/bin/env node
// v3.182 回归：APK/EXE 极限体积优化配置守卫（R8、Zopfli 确定性打包、关闭 v1、低密度图标裁剪、Electron 语言白名单/最大压缩）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const exists = p => fs.existsSync(path.join(root, p));
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };

const manifest = read('android/app/AndroidManifest.xml');
const pkg = JSON.parse(read('desktop/package.json'));
const mainJs = read('desktop/main.js');
const about = read('android/app/assets/js/about-module.js');
ok('v3.182 版本号/versionCode 全链路同步（3.182 / 199）',
  manifest.includes('android:versionName="3.182"') && manifest.includes('android:versionCode="199"') &&
  pkg.version === '3.182.0' && /const APP_VERSION\s*=\s*'3\.182'/.test(mainJs) && /const VERSION_CODE\s*=\s*'199'/.test(mainJs) &&
  about.includes("{ version:'3.182'") && read('README.md').includes('当前源码版本：**3.182**') &&
  read('android/app/src/com/dsh/menu/NativeStorageBrowser.java').includes('APP_VERSION = "3.182";') &&
  read('scripts/bump_version.py').includes('NativeStorageBrowser.java'));

const r8 = read('android/r8.pro');
ok('v3.182 R8 keep 规则保留应用/原生桥接/行号/ZXing names 与 enum values/valueOf（避免 EnumMap 反射 NPE）',
  r8.includes('-keepattributes SourceFile,LineNumberTable,RuntimeVisibleAnnotations,AnnotationDefault,Signature,Exceptions,InnerClasses,EnclosingMethod') &&
  r8.includes('@android.webkit.JavascriptInterface <methods>;') &&
  r8.includes('-keep class com.dsh.menu.** { *; }') && r8.includes('-keep class org.libtorrent4j.** { *; }') &&
  r8.includes('-keepnames class com.google.zxing.** { *; }') &&
  r8.includes('public static **[] values();') && r8.includes('public static ** valueOf(java.lang.String);'));

const linux = read('android/build-linux.sh'), ps1 = read('android/build.ps1'), ciBuild = read('android/ci-build.sh');
ok('v3.182 Linux/Windows/CI 构建优先 R8 并回退 d8，保留旧打包断言字符串',
  linux.includes('com.android.tools.r8.R8') && linux.includes('--pg-conf "$root/r8.pro"') &&
  ps1.includes('com.android.tools.r8.R8') && ps1.includes('--pg-conf "$root\\r8.pro"') && ps1.includes('d8.bat') &&
  ciBuild.includes('com.android.tools.r8.R8') && ciBuild.includes('zxing-core-3.5.3.jar'));

ok('v3.182 APK 签名关闭 v1（minSdk 24 仅 v2/v3），Linux/Windows 签名脚本一致',
  linux.includes('apksigner" sign --v1-signing-enabled false') &&
  (ps1.match(/apksigner\.bat" sign --v1-signing-enabled false/g) || []).length >= 2 &&
  !ps1.includes('apksigner.bat" sign `\n    --ks') && !ps1.includes('apksigner.bat" sign `\n        --ks'));

const pack = read('scripts/pack_apk.py');
ok('v3.182 确定性 Zopfli APK 打包器保留 aapt2 stored 条目/原始流回退并固定 1980 时间戳',
  pack.includes('zopfli.zlib.compress') && pack.includes("MENU_APK_ZOPFLI_ITER") &&
  pack.includes('if method == 0:') && pack.includes('if len(raw) < csize:') &&
  pack.includes('DOS_DATE_1980 = ((1980 - 1980) << 9) | (1 << 5) | 1') &&
  linux.includes('scripts/pack_apk.py') && linux.includes('date_time=(1980, 1, 1, 0, 0, 0)') &&
  read('requirements-dev.txt').includes('zopfli==0.4.3'));

ok('v3.182 启动图标仅保留 xxxhdpi 与 anydpi-v26，删除低密度冗余',
  exists('android/app/res/mipmap-xxxhdpi/ic_launcher.png') && exists('android/app/res/mipmap-anydpi-v26/ic_launcher.xml') &&
  ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi'].every(d => !exists('android/app/res/mipmap-' + d)));

ok('v3.182 Windows EXE 最大压缩 + 9 个界面语言白名单',
  pkg.build.compression === 'maximum' &&
  Array.isArray(pkg.build.electronLanguages) && pkg.build.electronLanguages.length === 9 &&
  ['zh-CN', 'zh-TW', 'en-US', 'ja', 'ko', 'de', 'fr', 'es', 'ru'].every(l => pkg.build.electronLanguages.includes(l)));

const ci = read('.github/workflows/ci.yml'), rel = read('.github/workflows/release.yml');
ok('v3.182 Release apk/apk-repro 固定安装 zopfli，feat-v3175 已接入 CI 与 Release',
  (rel.match(/pip install --disable-pip-version-check zopfli==0\.4\.3/g) || []).length === 2 &&
  ci.includes('node tests/feat-v3175-test.mjs') && rel.includes('node tests/feat-v3175-test.mjs'));

console.log(fail ? `FAILED ${fail}` : 'PASS all');
process.exit(fail ? 1 : 0);
