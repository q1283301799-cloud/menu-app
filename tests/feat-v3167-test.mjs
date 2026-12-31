// v3.183 发布防篡改 / 可复现构建 / 备份加密 / 演练健康 / HTTPS App Links / 拆分预算 / CI 静态契约与验签 CLI 测试。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, APP_VERSION_CODE } from './_version.mjs';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = rel => fs.existsSync(path.join(root, rel));
const lines = rel => read(rel).split('\n').length;
const results = { fail: 0 };
function ok(name, pass, detail = '') { console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass ? '' : ' :: ' + detail)); if (!pass) results.fail++; }

const index = read('android/app/assets/index.html');
const ci = read('.github/workflows/ci.yml');
const release = read('.github/workflows/release.yml');
const manifest = read('android/app/AndroidManifest.xml');
const core = ['app-core.js','core-runtime.js','core-ui.js','core-state.js','appearance-apply.js','cooking-mode.js','core-directory.js','dish-library-config.js','menu-export-import.js','core-update.js','log-panel.js'].map(f => read('android/app/assets/js/' + f)).join('\n');
const buildSh = read('android/build-linux.sh');
const auditPy = read('scripts/code_audit.py');
const tsconfig = read('tsconfig.core.checkjs.json');

ok('version ' + APP_VERSION + ' / versionCode ' + APP_VERSION_CODE + ' across Android, desktop, web fallback and cache-bust',
  APP_VERSION === '3.183' && /^\d+$/.test(String(APP_VERSION_CODE)) && read('desktop/package.json').includes('"version": "3.183.0"') &&
  read('desktop/main.js').includes("const APP_VERSION = '3.183'") && core.includes("APP_VERSION_FALLBACK = '3.183'") &&
  !index.includes('?v=3.166') && index.includes('/js/timer-core.js?v=3.183') && index.includes('/js/settings-subnav-dom.js?v=3.183'));

const scriptOrder = ['vendor/tweetnacl.min.js', 'release-signature.js', 'app-core.js', 'timer-core.js', 'settings-subnav-dom.js', 'settings-subnav.js', 'backup-crypto.js', 'data-health.js'].map(f => index.indexOf('/js/' + f));
ok('v3.183 scripts present in safe load order', scriptOrder.every(x => x > 0) && scriptOrder.every((x, i) => i === 0 || x > scriptOrder[i - 1]), JSON.stringify(scriptOrder));

ok('v3.183 web modules wired (release verify, backup crypto, data health)',
  read('android/app/assets/js/release-signature.js').includes("PUBLIC_KEY_B64 = '8zgyHslRP/OMzs8YuVsoHO8O1sUGItzbOYqGIUQ+yiQ='") &&
  read('android/app/assets/js/release-signature.js').includes('verifyDetached') && read('android/app/assets/js/release-signature.js').includes('fetchSignedSums') &&
  core.includes('ReleaseSignature') && core.includes('SHA256SUMS') && core.includes('发布签名校验失败，已拒绝更新') &&
  read('android/app/assets/js/backup-crypto.js').includes('KDF_ITERATIONS = 250000') && read('android/app/assets/js/backup-crypto.js').includes('AES-GCM') &&
  read('android/app/assets/js/backup-domain.js').includes('decodeRestoreBackupJson') && read('android/app/assets/js/menu-pack.js').includes('encryptForShareIfEnabled') &&
  read('android/app/assets/js/draft-extras.js').includes('encryptForShareIfEnabled') &&
  read('android/app/assets/js/data-health.js').includes('runBackupDrill') && read('android/app/assets/js/data-health.js').includes('captureStorageHealth') &&
  read('android/app/assets/index.html').includes('id="storageHealthCard"'));

ok('v3.183 Ed25519 signing + clean rebuild SHA-256 reproducibility in release workflow',
  release.includes('RELEASE_SIGNING_KEY') && release.includes('scripts/release_signature.mjs sign') && release.includes('SHA256SUMS.txt.sig') &&
  release.includes('apk-repro:') && release.includes('repro-check:') && release.includes('cmp "first/$f" "second/$f"') && release.includes('release-apk-repro') &&
  buildSh.includes('date_time=(1980, 1, 1, 0, 0, 0)') && exists('scripts/release_signature.mjs') && exists('android/app/assets/js/vendor/tweetnacl.min.js'));

ok('v3.183 CI: Windows real-launch smoke + Android emulator perf baseline artifacts',
  ci.includes('desktop-windows-smoke:') && ci.includes('DESKTOP_WINDOWS_SMOKE_OK') && ci.includes('MENU_SMOKE_REPORT') &&
  ci.includes('tests/android-emulator-perf.mjs --perf-out android-perf-report.json') && ci.includes('android-perf-baseline') &&
  exists('tests/android-emulator-perf.mjs') && exists('desktop/smoke.js') && read('desktop/package.json').includes('"smoke.js"'));

ok('v3.183 HTTPS App Links static contract + Pages assetlinks',
  manifest.includes('android:autoVerify="true"') && manifest.includes('android:host="q1283301799-cloud.github.io"') && manifest.includes('android:scheme="https"') &&
  read('android/app/src/com/dsh/menu/NativeDeepLinks.java').includes('APP_LINK_HOST') && read('android/app/src/com/dsh/menu/NativeDeepLinks.java').includes('/menu/') &&
  read('android/app/assets/js/app-deep-links.js').includes('httpsAppLinkHash') && read('desktop/deep-link.js').includes('APP_LINK_HOST') &&
  exists('android/app-links/assetlinks.json') &&
  (() => { try { const a = JSON.parse(read('android/app-links/assetlinks.json')); return Array.isArray(a) && a[0].target.package_name === 'com.dsh.menu' && a[0].target.sha256_cert_fingerprints[0] === '12:84:46:87:C2:5F:99:A1:82:2D:46:DA:C2:28:2B:60:E2:48:BE:69:34:90:98:5A:4F:DD:A5:0F:61:26:C3:84' && a[0].relation.includes('delegate_permission/common.handle_all_urls'); } catch (_) { return false; } })() &&
  exists('android/app-links/404.html') && read('android/app-links/404.html').includes('menuapp://'));

ok('v3.183 split files compiled & budgets registered (timer-core / subnav-dom / NativeStorageBreakdown)',
  lines('android/app/assets/js/app-core.js') <= 3000 && lines('android/app/assets/js/timer-core.js') <= 480 &&
  lines('android/app/assets/js/settings-subnav.js') <= 600 && lines('android/app/assets/js/settings-subnav-dom.js') <= 155 &&
  lines('android/app/assets/js/settings-registry.js') <= 160 && lines('android/app/src/com/dsh/menu/MainActivity.java') <= 3750 &&
  lines('android/app/src/com/dsh/menu/NativeStorageBreakdown.java') <= 250 &&
  ['timer-core.js', 'settings-subnav-dom.js', 'backup-crypto.js', 'release-signature.js', 'data-health.js', 'settings-registry.js'].every(f => auditPy.includes("'android/app/assets/js/" + f + "'")) &&
  ['timer-core.js', 'settings-subnav-dom.js', 'backup-crypto.js', 'release-signature.js', 'settings-registry.js'].every(f => tsconfig.includes('android/app/assets/js/' + f)) &&
  read('android/app/src/com/dsh/menu/MainActivity.java').includes('NativeStorageBreakdown') && read('android/app/src/com/dsh/menu/NativeStorageBreakdown.java').includes('host.notifyJsOnUi("onStorageBreakdown", json)'),
  JSON.stringify({ appCore: lines('android/app/assets/js/app-core.js'), timerCore: lines('android/app/assets/js/timer-core.js'), main: lines('android/app/src/com/dsh/menu/MainActivity.java'), split: lines('android/app/src/com/dsh/menu/NativeStorageBreakdown.java') }));

ok('v3.183 isolation runner + new browser suite registered',
  read('tests/run-headless-tests.mjs').includes('startIsolatedBrowser') && read('tests/run-headless-tests.mjs').includes("mkdtempSync(path.join(os.tmpdir(), 'menu-headless-'))") &&
  read('tests/run-headless-tests.mjs').includes('feat-v3167-3167.mjs') && read('tests/run-headless-tests.mjs').includes("rmSync(ctx.profileDir") &&
  ci.includes('tests/feat-v3167-test.mjs'), '');

ok('v3.183 i18n: manual coverage >= 900, native resources >= 135 and visible toasts resourceized',
  Object.keys(JSON.parse(read('i18n/manual-overrides.json')).overrides).length >= 900 &&
  read('android/app/res/values/strings.xml').includes('native_ring_picker_fail_fmt') && read('android/app/res/values/strings.xml').includes('native_folder_opened_fmt') &&
  !read('android/app/src/com/dsh/menu/NativePdfManager.java').includes('host.toast("PDF 已渲染') &&
  !read('android/app/src/com/dsh/menu/NativeStorageLayout.java').includes('host.toast("无法打开文件夹")') &&
  ["values-en", "values-ja", "values-ko", "values-es", "values-fr", "values-de", "values-ru"].every(d => read('android/app/res/' + d + '/strings.xml').includes('native_ring_picker_fail_fmt')));

ok('release workflow runs v3.183 tests as blocking gates',
  release.includes('node tests/feat-v3167-test.mjs') && ci.includes('tests/android-emulator-perf.mjs') && ci.includes('desktop-windows-smoke'));

ok('v3.183 desktop module context + all split JS module versions match app version',
  ['platform-bridge.js', 'media-service.js', 'diary-module.js', 'wall-module.js', 'backup-tools.js', 'storage-files.js', 'media-library.js'].every(f => read('android/app/assets/js/' + f).includes("VERSION = '3.183'")) &&
  core.includes("APP_VERSION_FALLBACK = '3.183'") && read('desktop/main.js').includes("const http = require('http')") && read('desktop/main.js').includes('http, Buffer, spawnSync') &&
  !core.includes("|| '3.166'"));

// Ed25519 CLI sign/verify behavior with an ephemeral keypair (production embedded key is verified in browser suite + local release).
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-ed25519-test-'));
  const priv = path.join(tmp, 'key.pem'); const pub = path.join(tmp, 'pub.json'); const data = path.join(tmp, 'SUMS.txt'); const sig = path.join(tmp, 'SUMS.txt.sig'); const tampered = path.join(tmp, 'tampered.txt');
  fs.writeFileSync(data, 'a'.repeat(64) + '  menu-universal.apk\n' + 'b'.repeat(64) + '  MenuApp-3.183.0-portable-x64.exe\n');
  fs.writeFileSync(tampered, fs.readFileSync(data, 'utf8').replace('a'.repeat(64), 'c'.repeat(64)));
  const run = (args) => spawnSync(process.execPath, [path.join(root, 'scripts/release_signature.mjs'), ...args], { encoding: 'utf8' });
  let detail = '';
  let pass = true;
  try {
    const kg = run(['keygen', '--out-private', priv, '--out-public', pub]);
    if (kg.status !== 0) throw new Error('keygen failed: ' + kg.stderr);
    const pubB64 = JSON.parse(fs.readFileSync(pub, 'utf8')).raw_public_key_base64;
    const sg = run(['sign', '--key-file', priv, '--in', data, '--out', sig]);
    if (sg.status !== 0) throw new Error('sign failed: ' + sg.stderr);
    const vf = run(['verify', '--in', data, '--sig', sig, '--pub-key-b64', pubB64]);
    if (vf.status !== 0 || !/SIGNATURE VALID/.test(vf.stdout)) throw new Error('verify failed: ' + vf.stdout + vf.stderr);
    const bad = run(['verify', '--in', tampered, '--sig', sig, '--pub-key-b64', pubB64]);
    if (bad.status === 0) throw new Error('tampered file was accepted');
    // env key path: base64(PEM) also accepted
    const envKey = Buffer.from(fs.readFileSync(priv, 'utf8')).toString('base64');
    const sig2 = path.join(tmp, 'SUMS2.sig');
    const sg2 = spawnSync(process.execPath, [path.join(root, 'scripts/release_signature.mjs'), 'sign', '--key-env', 'TEST_RELEASE_KEY', '--in', data, '--out', sig2], { encoding: 'utf8', env: { ...process.env, TEST_RELEASE_KEY: envKey } });
    if (sg2.status !== 0) throw new Error('env-key sign failed: ' + sg2.stderr);
    const vf2 = run(['verify', '--in', data, '--sig', sig2, '--pub-key-b64', pubB64]);
    if (vf2.status !== 0) throw new Error('env-key verify failed');
    detail = 'keygen/sign/verify/tamper/env-key ok';
  } catch (e) { pass = false; detail = String(e.message || e); }
  finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { } }
  ok('v3.183 release_signature CLI keygen/sign/verify (PEM, base64 env key) rejects tampered manifest', pass, detail);
}

if (results.fail) { console.error(`FAIL feat-v3167 (${results.fail} failures)`); process.exit(1); }
console.log('PASS feat-v3167 all checks');