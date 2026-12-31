import { APP_VERSION } from './_version.mjs';
// v3.135 工程治理 Stage 3 单测：成果墙/日记模块拆分、MediaService 原生选图调度、index.html 媒体桥迁移。
// 运行：node tests/modules-3135-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const bridgeSrc = read('android/app/assets/js/platform-bridge.js');
const mediaSrc = read('android/app/assets/js/media-service.js');
const diarySrc = read('android/app/assets/js/diary-module.js');
const wallSrc = read('android/app/assets/js/wall-module.js');
const modulesSrc = read('android/app/assets/js/menu-modules.js');
const indexSrc = read('android/app/assets/index.html');
const coreSrc = ['core-utils.js','core-runtime.js','core-ui.js','core-state.js','appearance-apply.js','cooking-mode.js','core-directory.js','dish-library-config.js','menu-export-import.js','core-update.js','log-panel.js','app-core.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js','diagnostics.js','storage-overview.js','i18n-core.js','state-migration.js','backup-domain.js','file-migration.js'].map(x => { const t = read('android/app/assets/js/' + x); return x === 'app-core.js' ? t.split('const APP_CHANGELOG')[0] : t; }).join('\n');
const inlineSrc = indexSrc + '\n' + coreSrc;
const ciSrc = read('scripts/ci_check.py');

const checks = [];
const ok = (name, pass, detail = '') => {
  checks.push({ name, pass: !!pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + String(detail).slice(0, 300)}`);
};

/* ---------- 1. 静态结构 ---------- */
ok('v3.135 index.html loads platform-bridge in head and media -> diary -> wall -> menu-modules in order',
  (() => {
    const headEnd = indexSrc.indexOf('</head>');
    const head = indexSrc.slice(0, headEnd);
    const pPos = indexSrc.indexOf('/js/platform-bridge.js?v=' + APP_VERSION);
    const mPos = indexSrc.indexOf('/js/media-service.js?v=' + APP_VERSION);
    const dPos = indexSrc.indexOf('/js/diary-module.js?v=' + APP_VERSION);
    const wPos = indexSrc.indexOf('/js/wall-module.js?v=' + APP_VERSION);
    const mmPos = indexSrc.indexOf('/js/menu-modules.js?v=' + APP_VERSION);
    return head.includes('/js/platform-bridge.js?v=' + APP_VERSION) && pPos >= 0 && pPos < mPos && mPos < dPos && dPos < wPos && wPos < mmPos;
  })());
ok('v3.135 menu-modules.js no longer owns diary/wall functions or picker dispatcher',
  !/function renderDiaryPage\b|function openDiaryEditor\b|function createDiaryDraft\b|function renderAchievementWall\b|function collectAchievementItems\b|function beginNativeImagePick\b|window\.onNativeImagePickDone\s*=/.test(modulesSrc) &&
  modulesSrc.split(/\r?\n/).length < 1100 && /MenuDiary\.renderDiaryPage/.test(modulesSrc) && /MenuWall\.renderAchievementWall/.test(modulesSrc) && /MenuDiary\.createDiaryDraft/.test(modulesSrc));
ok('v3.135 diary-module.js exports MenuDiary and legacy mm* aliases',
  /window\.MenuDiary\s*=\s*\{/.test(diarySrc) && ['renderDiaryPage', 'openDiaryEditor', 'createDiaryDraft', 'saveDiaryPhotoData', 'ensureDiaryState'].every(k => diarySrc.includes(k + ':')) &&
  ['mmRenderDiary', 'mmOpenDiary', 'mmCreateDiaryDraft', 'mmDiaryPhoto'].every(k => diarySrc.includes('window.' + k + ' =')));
ok('v3.135 wall-module.js exports MenuWall and legacy mm* aliases',
  /window\.MenuWall\s*=\s*\{/.test(wallSrc) && ['renderAchievementWall', 'updateWallDirInfo', 'openWallEdit', 'archiveWallItem', 'collectAchievementItems', 'saveWallPhotoData'].every(k => wallSrc.includes(k + ':')) &&
  ['mmRenderWall', 'mmUpdateWallDirInfo', 'mmWallPhoto'].every(k => wallSrc.includes('window.' + k + ' =')) &&
  wallSrc.includes('window.onNativeWallImagePicked = function') && wallSrc.includes('window.onNativeWallImagePickDone = function'));
ok('v3.135 split modules contain no direct media/saveFileEx/pickFolder AndroidBridge calls',
  !(diarySrc + wallSrc + modulesSrc).match(/AndroidBridge\.(pickImage|pickWallImages|saveWallPhoto|saveDiaryPhoto|saveFileEx|pickFolder|deleteImage)\b/));
ok('v3.135 index.html inline media/file bridge calls migrated to PlatformBridge',
  (() => {
    const codeSrc = coreSrc.split('const APP_CHANGELOG')[0];
    return !/AndroidBridge\.(saveFileEx|pickFolder|deleteImage|pickImage)\b/.test(codeSrc) &&
      !/AndroidBridge\s*&&\s*AndroidBridge\.(saveFileEx|pickFolder|deleteImage|pickImage)/.test(codeSrc) &&
      codeSrc.includes('PlatformBridge.canSaveFileEx()') && codeSrc.includes('PlatformBridge.saveFileEx(') &&
      codeSrc.includes('PlatformBridge.canPickFolder()') && codeSrc.includes('PlatformBridge.pickFolder(') &&
      codeSrc.includes('PlatformBridge.canDeleteImage()') && codeSrc.includes('PlatformBridge.deleteImage(') &&
      codeSrc.includes("PlatformBridge.hasMethod('pickImage')") && codeSrc.includes('PlatformBridge.pickImage()') &&
      inlineSrc.includes('window.onNativeImagePicked = function');
  })());
ok('v3.135 PlatformBridge adds media capability helpers',
  ['canDeleteImage', 'canPickFolder'].every(k => bridgeSrc.includes(k + ': ' + k)) && bridgeSrc.includes("const VERSION = '" + APP_VERSION + "'"));
ok('v3.135 MediaService owns native picker dispatcher API',
  ['nativeImagePickAvailable', 'hasNativeImagePickJob', 'beginNativeImagePick'].every(k => mediaSrc.includes(k + ': ' + k)) &&
  mediaSrc.includes('window.onNativeImagePickDone = function') && mediaSrc.includes('window.__nativeImagePickSink = function'));
ok('v3.135 ci_check validates diary/wall cache busters and script order',
  ciSrc.includes("'platform-bridge.js', 'native-task.js', 'cloud-adapters.js', 'media-service.js', 'diary-module.js', 'wall-module.js', 'menu-modules.js'") &&
  ciSrc.includes('script order must be platform-bridge -> media-service -> diary-module -> wall-module -> menu-modules'));

/* ---------- 2. MediaService 原生选图调度行为（vm 无 DOM，仅验证桥契约） ---------- */
function makeSandbox(bridge) {
  const ctx = { console, setTimeout, clearTimeout, Date };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  if (bridge !== undefined) ctx.AndroidBridge = bridge;
  vm.createContext(ctx);
  vm.runInContext(bridgeSrc, ctx, { filename: 'platform-bridge.js' });
  vm.runInContext(mediaSrc, ctx, { filename: 'media-service.js' });
  return ctx;
}
{
  const calls = [];
  let throwNext = false;
  const bridge = {
    isDesktop: false,
    pickImage() { calls.push('pickImage'); if (throwNext) { throwNext = false; throw new Error('picker unavailable'); } }
  };
  const ctx = makeSandbox(bridge);
  const picked = [];
  let done = null;
  const started = ctx.MenuMedia.beginNativeImagePick({
    type: 'diary',
    onPicked: (name, url, size) => picked.push([name, url, size]),
    onDone: (ok, fail, err) => { done = [ok, fail, err]; }
  });
  const duringAvailable = ctx.MenuMedia.nativeImagePickAvailable();
  const duringJob = ctx.MenuMedia.hasNativeImagePickJob();
  const second = ctx.MenuMedia.beginNativeImagePick({ onPicked() {} });
  ctx.__nativeImagePickSink('a.jpg', 'native://a', 123);
  ctx.onNativeImagePickDone(2, 1, 'part');
  const afterJob = ctx.MenuMedia.hasNativeImagePickJob();
  const afterSink = ctx.__nativeImagePickSink;
  let err = null;
  throwNext = true;
  const failedStart = ctx.MenuMedia.beginNativeImagePick({ onError: e => { err = e && e.message; } });
  ok('MediaService picker dispatcher: start, sink callback, done reset, reject reentry, error cleanup',
    started === true && duringAvailable === true && duringJob === true && second === false &&
    picked.length === 1 && picked[0].join('|') === 'a.jpg|native://a|123' && !!done && done.join('|') === '2|1|part' &&
    afterJob === false && !afterSink && failedStart === false && err === 'picker unavailable' && ctx.MenuMedia.hasNativeImagePickJob() === false && calls.length === 2,
    JSON.stringify({ started, duringAvailable, duringJob, second, calls, picked, done, afterJob, failedStart, err }));
}
{
  let desktopCalls = 0;
  const desktop = { isDesktop: true, pickImage() { desktopCalls++; } };
  const ctx = makeSandbox(desktop);
  const noBridge = makeSandbox(undefined);
  ok('MediaService picker unavailable on desktop and without bridge',
    ctx.MenuMedia.nativeImagePickAvailable() === false && noBridge.MenuMedia.nativeImagePickAvailable() === false &&
    noBridge.MenuMedia.beginNativeImagePick({}) === false && desktopCalls === 0);
}

const passed = checks.filter(c => c.pass).length;
fs.mkdirSync(path.join(root, 'tests/sim-device/artifacts'), { recursive: true });
fs.writeFileSync(path.join(root, 'tests/sim-device/artifacts/modules-3135-report.json'), JSON.stringify({ when: new Date().toISOString(), total: checks.length, passed, checks }, null, 2));
console.log(JSON.stringify({ suite: 'modules-3135-test.mjs', total: checks.length, passed, failed: checks.filter(c => !c.pass) }, null, 2));
process.exit(passed === checks.length ? 0 : 1);