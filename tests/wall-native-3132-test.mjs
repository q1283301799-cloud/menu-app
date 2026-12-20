// v3.132 成果墙专用原生选图静态契约测试（校验 Java 原生层与 JS 调用链存在且请求码不冲突）。
// 注意：静态检查不能替代 Android 真机验收。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const java = fs.readFileSync(path.join(root, 'android/app/src/com/dsh/menu/MainActivity.java'), 'utf8');
const js = fs.readFileSync(path.join(root, 'android/app/assets/js/menu-modules.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'android/app/assets/index.html'), 'utf8');
const checks = [];
const add = (name, cond, detail = '') => { checks.push({ name, pass: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' | ' + detail}`); };
const has = (text, needle) => text.includes(needle);
add('REQ_WALL_IMAGE uses unique request code 1021 (not REQ_TORRENT 1007)', has(java, 'REQ_WALL_IMAGE = 1021;') && has(java, 'REQ_TORRENT = 1007;'), 'request codes');
add('Bridge exposes @JavascriptInterface pickWallImages()', /@JavascriptInterface\s+public void pickWallImages\s*\(\s*\)/.test(java));
add('pickWallImagesInternal uses ACTION_OPEN_DOCUMENT + multi-select and falls back to ACTION_GET_CONTENT', has(java, 'private void pickWallImagesInternal()') && has(java, 'Intent.ACTION_OPEN_DOCUMENT') && has(java, 'Intent.ACTION_GET_CONTENT') && has(java, 'EXTRA_ALLOW_MULTIPLE, true'));
add('onActivityResult handles REQ_WALL_IMAGE with importWallImages and cancel callback', has(java, 'requestCode == REQ_WALL_IMAGE') && has(java, 'importWallImages(data);') && has(java, 'notifyJs("onNativeWallImagePickDone", "cancel"'));
add('importWallImages emits per-image onNativeWallImagePicked and done callback with counts/error', has(java, 'private void importWallImages(Intent data)') && has(java, 'notifyJs("onNativeWallImagePicked", vName, vUrl, vSize)') && has(java, 'notifyJsOnUi("onNativeWallImagePickDone", "done"'));
add('wall import compresses JPEG max 1200 and writes .part before renameTo', has(java, 'private String saveCompressedWallImage(Uri uri, String base)') && has(java, 'BitmapFactory.decodeStream') && has(java, 'Bitmap.CompressFormat.JPEG, 82') && has(java, '> 1200') && has(java, '.part') && has(java, 'renameTo(dest)'));
add('wall import logs real exceptions instead of silent ignore', has(java, 'Log.e("MenuApp", "成果墙图片导入失败 uri=" + uri, e)') && has(java, 'Log.e("MenuApp", "成果墙图片选择器启动失败 (ACTION_OPEN_DOCUMENT)", e)') && has(java, 'Log.w("MenuApp", "成果墙图片压缩失败，回退原图保存: "'));
add('JS wall button prefers pickWallImages and keeps .click() fallback', has(js, "typeof AndroidBridge.pickWallImages === 'function'") && has(js, 'AndroidBridge.pickWallImages();') && has(js, "const f = $('#wallFile'); if(f) f.click();"));
add('JS has dedicated wall callbacks and guard flag', has(js, 'window.onNativeWallImagePicked = function(name, url, size)') && has(js, 'window.onNativeWallImagePickDone = function(status, okCount, failCount, errorMsg)') && has(js, 'wallNativePickActive'));
add('JS wall callbacks stay separate from onNativeImagePicked/onNativeImagePickDone and preserve index.html edit callback', has(js, 'window.onNativeImagePickDone = function(okCount, failCount, errorMsg)') && has(html, 'window.onNativeImagePicked = function(name, url, size)') && !has(js, 'window.onNativeImagePicked ='));
add('AndroidManifest still requires no storage/media permission for SAF', !/READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|READ_MEDIA_IMAGES/.test(fs.readFileSync(path.join(root, 'android/app/AndroidManifest.xml'), 'utf8')));
const passed = checks.filter(c => c.pass).length;
fs.mkdirSync(path.join(root, 'tests/sim-device/artifacts'), { recursive: true });
fs.writeFileSync(path.join(root, 'tests/sim-device/artifacts/wall-native-3132-report.json'), JSON.stringify({ when: new Date().toISOString(), total: checks.length, passed, checks }, null, 2));
console.log(JSON.stringify({ suite: 'wall-native-3132-test.mjs', total: checks.length, passed, failed: checks.filter(c => !c.pass) }, null, 2));
process.exit(passed === checks.length ? 0 : 1);