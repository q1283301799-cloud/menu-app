// v3.136 Android 升级后入口缓存回归（静态契约，无头可运行；不是真机验收）
// 背景：v3.135 拆分 diary-module / wall-module 后，覆盖安装若复用旧 index.html，
// 会出现「写日记 / 成果墙」点击无响应。验证入口 URL 带版本、HTML/JS/CSS 禁止落盘缓存、
// 构建脚本统一刷新全部脚本版本参数。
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
const verMatch = manifest.match(/android:versionName="([^"]+)"/);
const ver = verMatch ? verMatch[1] : '';

ok('MainActivity loads local entry with version and launch timestamp',
  /\/index\.html\?v=" \+ Uri\.encode\(getAppVersionName\(\)\) \+ "&launch=" \+ System\.currentTimeMillis\(\)/.test(main));

ok('LocalServer marks html/js/css as no-store with Pragma/Expires',
  /String cache = dynamicAsset \? "no-store, no-cache, must-revalidate, max-age=0"/.test(server) &&
  /Pragma: no-cache\\r\\nExpires: 0\\r\\n/.test(server) &&
  (server.match(/"Cache-Control: " \+ cache \+ "\\r\\n" \+ cacheExtra/g) || []).length === 2,
  'HTML/JS/CSS responses must not be cached across APK upgrades');

ok('build.ps1 rewrites every /js/*.js cache-buster from versionName and checks files',
  /\(\<script src="\/js\/\[\^"\?\]\+\\\.js\)\\\?v=\[0-9\.\]\+"/.test(build) &&
  /Test-Path \(Join-Path "\$app\\assets\\js" \$_.Groups\[1\]\.Value\)/.test(build) &&
  /if \(\$scriptRefs\.Count -lt 10 -or \$badScriptRefs\.Count -gt 0\)/.test(build),
  'all module script query versions and existence are validated');

const scriptTags = [...index.matchAll(/<script src="\/js\/([^"?]+)\?v=([^"]+)"/g)].map(m => ({ name: m[1], ver: m[2] }));
ok('index modules all match current Android version',
  scriptTags.length >= 10 && scriptTags.every(x => x.ver === ver),
  `version=${ver} refs=${scriptTags.map(x => x.name + '@' + x.ver).join(',')}`);

ok('diary and wall modules are loaded after media-service and before menu-modules',
  index.indexOf('/js/media-service.js?v=' + ver) < index.indexOf('/js/diary-module.js?v=' + ver) &&
  index.indexOf('/js/diary-module.js?v=' + ver) < index.indexOf('/js/wall-module.js?v=' + ver) &&
  index.indexOf('/js/wall-module.js?v=' + ver) < index.indexOf('/js/menu-modules.js?v=' + ver));

const passed = results.filter(r => r.pass).length;
console.log(results.map(r => `${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.pass ? '' : ' :: ' + r.detail}`).join('\n'));
console.log(JSON.stringify({ suite: 'android-cache-3136-test.mjs', total: results.length, passed }, null, 2));
process.exit(passed === results.length ? 0 : 1);