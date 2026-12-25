import { APP_VERSION, APP_VERSION_CODE_NUM } from './_version.mjs';
// v3.143 Android APK 资源路径回归（静态契约，无头可运行；模拟器实测不等于真机验收）
// 根因：Windows aapt2 link -A 生成的嵌套资源条目名是 assets/js\xxx.js（反斜杠），
// Android AssetManager / Java ZipFile 按正斜杠查找全部 404，导致日记/成果墙及所有外部模块失效。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const results = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail).slice(0, 1000) });

const main = fs.readFileSync(path.join(root, 'android/app/src/com/dsh/menu/MainActivity.java'), 'utf8');
const server = fs.readFileSync(path.join(root, 'android/app/src/com/dsh/menu/LocalServer.java'), 'utf8');
const build = fs.readFileSync(path.join(root, 'android/build.ps1'), 'utf8');
const index = fs.readFileSync(path.join(root, 'android/app/assets/index.html'), 'utf8');
const manifest = fs.readFileSync(path.join(root, 'android/app/AndroidManifest.xml'), 'utf8');
const ver = (manifest.match(/android:versionName="([^"]+)"/) || [])[1] || '';
const code = (manifest.match(/android:versionCode="(\d+)"/) || [])[1] || '';

ok('manifest is bumped beyond broken v3.136 (versionCode >= 157)',
  ver === APP_VERSION && Number(code) >= APP_VERSION_CODE_NUM, `version=${ver} code=${code}`);

ok('build.ps1 version flags match AndroidManifest',
  ((build.includes('--version-code ' + code) && build.includes('--version-name ' + ver)) || (build.includes('--version-code $verCode') && build.includes('--version-name $ver'))));

ok('build.ps1 normalizes every ZIP entry separator to forward slash',
  build.includes("$name = $e.FullName.Replace('\\', '/')") && build.includes('$normApk') && build.includes('Move-Item $normApk'),
  'aapt2 Windows backslash asset names must be normalized before signing');

ok('build.ps1 preserves stored entries (resources.arsc) when repacking',
  build.includes('$e.CompressedLength -eq $e.Length') && build.includes('[System.IO.Compression.CompressionLevel]::NoCompression'),
  'resources.arsc must stay uncompressed for Android R+ install');

ok('Assert-ApkAssets validates raw names, every asset file, and stored resources.arsc',
  build.includes("$_.FullName -like 'assets/*' -and $_.FullName.Contains('\\')") &&
  build.includes('Get-ChildItem "$app\\assets" -Recurse -File') &&
  build.includes("$z.GetEntry('resources.arsc')") &&
  build.includes('$arsc.CompressedLength -ne $arsc.Length'));

ok('Assert-ApkAssets runs on unsigned, universal, arm64 and armv7 APKs',
  build.includes('Assert-ApkAssets "$out\\unsigned.apk"') &&
  build.includes('Assert-ApkAssets $apk') &&
  build.includes('Assert-ApkAssets "$root\\$fileName"'),
  'all final signed APKs must be checked after apksigner');

ok('LocalServer has installed-APK asset fallback with forward slash path',
  server.includes('getApplicationInfo().sourceDir') === false && // passed from MainActivity
  main.includes('new LocalServer(this, getAssets(), "index.html", mediaDir, getApplicationInfo().sourceDir)') &&
  server.includes('zf.getEntry("assets/" + path)') && server.includes('readApkAsset'));

ok('MainActivity debug WebView stays opt-in via intent extra',
  main.includes('getBooleanExtra("debug_webview", false)') &&
  main.includes('WebView.setWebContentsDebuggingEnabled(true)'));

const scripts = [...index.matchAll(/<script src="\/js\/([^"?]+)\?v=([^"]+)"/g)];
const missingScripts = scripts.filter(m => !fs.existsSync(path.join(root, 'android/app/assets/js', m[1])));
ok('all index module scripts exist and share current version query',
  scripts.length >= 10 && scripts.every(m => m[2] === ver) && missingScripts.length === 0,
  scripts.map(m => m[1] + '@' + m[2]).join(','));

const passed = results.filter(r => r.pass).length;
console.log(results.map(r => `${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.pass ? '' : ' :: ' + r.detail}`).join('\n'));
console.log(JSON.stringify({ suite: 'android-assets-3137-test.mjs', total: results.length, passed }, null, 2));
process.exit(passed === results.length ? 0 : 1);
