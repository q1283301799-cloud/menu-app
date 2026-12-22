/* 测试用版本号单一来源：从 AndroidManifest.xml / desktop/package.json 读取，避免测试里硬编码版本号。
   bump 版本时只需要改 android/app/AndroidManifest.xml 与 desktop/package.json，再由 scripts/bump_version.py 同步缓存串。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(here, '..');

const manifest = fs.readFileSync(path.join(REPO_ROOT, 'android', 'app', 'AndroidManifest.xml'), 'utf8');
const vm = /android:versionName="([^"]+)"/.exec(manifest);
const vc = /android:versionCode="([^"]+)"/.exec(manifest);
export const APP_VERSION = vm ? vm[1] : '';
export const APP_VERSION_CODE = vc ? vc[1] : '';
export const APP_VERSION_CODE_NUM = Number(APP_VERSION_CODE) || 0;

let desktopVersion = '';
try {
  desktopVersion = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'desktop', 'package.json'), 'utf8')).version || '';
} catch (e) { desktopVersion = ''; }
export const DESKTOP_VERSION = desktopVersion;