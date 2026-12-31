import { APP_VERSION, APP_VERSION_CODE, DESKTOP_VERSION } from './_version.mjs';
// v3.143 安全/隐私/现代化静态回归（无头可跑；不等于真机验收）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const R = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(R, rel), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) { pass++; console.log('  [PASS] ' + name); } else { fail++; console.error('  [FAIL] ' + name + (detail ? ' :: ' + detail : '')); } };

const man = read('android/app/AndroidManifest.xml');
ok('manifest v' + APP_VERSION + '/' + APP_VERSION_CODE + ' targetSdk 35', man.includes('versionName="' + APP_VERSION + '"') && man.includes('versionCode="' + APP_VERSION_CODE + '"') && /targetSdkVersion="35"/.test(man));
ok('backup disabled + extraction rules', /allowBackup="false"/.test(man) && /dataExtractionRules="@xml\/data_extraction_rules"/.test(man) && fs.existsSync(path.join(R, 'android/app/res/xml/data_extraction_rules.xml')));
ok('ACTION_SEND share entry', /android\.intent\.action\.SEND/.test(man) && /text\/plain/.test(man) && /image\/\*/.test(man));
ok('SimpleTimerService registered', /android:name="\.SimpleTimerService"/.test(man));

const preload = read('desktop/preload.js');
ok('preload uses contextBridge, no window.AndroidBridge assignment', /contextBridge\.exposeInMainWorld\('AndroidBridge'/.test(preload) && !/window\.AndroidBridge\s*=/.test(preload) && !/ipcRenderer\.on\('native-callback'/.test(preload));
const dmain = ['main','ipc','backup','media','migration','download','update'].map(f=>read('desktop/'+f+'.js')).join('\n');
ok('Electron contextIsolation + sandbox', /contextIsolation:\s*true/.test(dmain) && /sandbox:\s*true/.test(dmain) && /nodeIntegration:\s*false/.test(dmain));
ok('desktop notifyJs executes in main world', /executeJavaScript/.test(dmain) && !/webContents\.send\('native-callback'/.test(dmain));
ok('desktop version ' + DESKTOP_VERSION, JSON.parse(read('desktop/package.json')).version === DESKTOP_VERSION && DESKTOP_VERSION === APP_VERSION + '.0');

const idx = read('android/app/assets/index.html');
const core = ['core-utils.js','storage-layer.js','core-runtime.js','core-ui.js','core-state.js','appearance-apply.js','app-core.js','cooking-mode.js','core-directory.js','dish-library-config.js','menu-export-import.js','core-update.js','log-panel.js','timer-core.js','tools-hub.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js','diagnostics.js','storage-overview.js','i18n-core.js','state-migration.js','backup-domain.js','file-migration.js','memo-module.js','body-module.js'].map(x => read('android/app/assets/js/' + x)).join('\n');
const idxAll = idx + '\n' + core;
ok('index CSP meta present', /http-equiv="Content-Security-Policy"/.test(idx) && /script-src 'self' 'unsafe-inline'/.test(idx));
ok('CSS extracted to css/app.css', fs.existsSync(path.join(R, 'android/app/assets/css/app.css')) && new RegExp('href="/css/app\\.css\\?v=' + APP_VERSION.replace(/\\./g, '\\.') + '"').test(idx) && !/<style>\n@font-face/.test(idx));
ok('IndexedDB shadow save + recover', /scheduleIdbShadowSave\(json\)/.test(core) && /recoverStateFromIdb/.test(core) && /menu-app-state-v1/.test(core) && /IDB_VERSION = 2/.test(core) && /idbChecksum/.test(core));
ok('frontend thumb + share text + native timers', /thumb=1/.test(read('android/app/assets/js/wall-module.js')) && /onSharedText/.test(idxAll) && /startSimpleTimers/.test(idxAll) && /menu-active-timers/.test(idxAll));
ok('desktop update download + SHA verify UI', /downloadDesktopUpdate/.test(idxAll) && /onNativeDesktopUpdateReady/.test(idxAll) && /download-desktop-update/.test(dmain));

const local = (read('android/app/src/com/dsh/menu/LocalServer.java') + read('android/app/src/com/dsh/menu/ThumbCache.java'));
ok('LocalServer CSP + nosniff + thumb cache', /Content-Security-Policy/.test(local) && /X-Content-Type-Options: nosniff/.test(local) && /ensureThumb/.test(local) && /\.thumbs/.test(local));
const ma = read('android/app/src/com/dsh/menu/MainActivity.java') + '\n' + read('android/app/src/com/dsh/menu/NativeImageImportManager.java');
ok('no silent file:// fallback on port failure', !/web\.loadUrl\("file:\/\/\/android_asset\/index\.html"\)/.test(ma) && /固定端口 18765 被占用/.test(read('android/app/res/values/strings.xml')) && /setPositiveButton\(getString\(R\.string\.native_retry\)/.test(ma));
ok('Photo Picker and share + simple timers bridge', /ACTION_PICK_IMAGES/.test(ma) && /handleShareIntent/.test(ma) && /startSimpleTimers/.test(ma) && /stopSimpleTimers/.test(ma));
ok('edge-to-edge inset handler for API 35', /Build\.VERSION\.SDK_INT >= 35/.test(ma) && /setOnApplyWindowInsetsListener/.test(ma));
ok('WebView Safe Browsing enabled + mixed content NEVER + scheme allowlist', /setSafeBrowsingEnabled\(true\)/.test(ma) && /MIXED_CONTENT_NEVER_ALLOW/.test(ma) && !/MIXED_CONTENT_COMPATIBILITY_MODE/.test(ma) && /getScheme\(\)/.test(ma) && /mailto/.test(ma));
ok('SimpleTimerService source included', fs.existsSync(path.join(R, 'android/app/src/com/dsh/menu/SimpleTimerService.java')) && /finishSession/.test(read('android/app/src/com/dsh/menu/SimpleTimerService.java')));

const bp = read('android/build.ps1');
ok('build.ps1 targetSdk 35 + -P 16 + dynamic version', /target-sdk-version 35/.test(bp) && /zipalign\.exe" -f -P 16 4/.test(bp) && /\$verCode/.test(bp));
ok('CI android gate + emulator smoke', /android-gate:/.test(read('.github/workflows/ci.yml')) && /android-emulator-smoke\.mjs/.test(read('.github/workflows/ci.yml')) && fs.existsSync(path.join(R, 'android/ci-build.sh')) && fs.existsSync(path.join(R, 'tests/android-emulator-smoke.mjs')));

const readme = read('README.md');
const priv = read('docs/PRIVACY.md');
ok('privacy docs aligned (no false only-INTERNET claim)', !/不申请通讯录、定位、相机、麦克风权限/.test(readme) && !/应用只声明：/.test(priv) && /allowBackup="false"/.test(priv) && /RECORD_AUDIO/.test(priv) && /ACCESS_FINE_LOCATION/.test(priv));
ok('desktop signing doc forbids fake cert', /CSC_LINK/.test(read('desktop/SIGNING.md')) && /不会自动生成/.test(read('desktop/SIGNING.md')));
console.log(`\nandroid-security-3138: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
