// v3.134 工程治理 Stage 2 单测：PlatformBridge / MediaService 静态契约与行为兼容。
// 运行：node tests/services-3134-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const bridgeSrc = read('android/app/assets/js/platform-bridge.js');
const mediaSrc = read('android/app/assets/js/media-service.js');
const modulesSrc = read('android/app/assets/js/menu-modules.js');
const diarySrc = read('android/app/assets/js/diary-module.js');
const wallSrc = read('android/app/assets/js/wall-module.js');
const featureSrc = diarySrc + '\n' + wallSrc;
const indexSrc = read('android/app/assets/index.html');
const ciSrc = read('scripts/ci_check.py');

const checks = [];
const ok = (name, pass, detail = '') => {
  checks.push({ name, pass: !!pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + String(detail).slice(0, 300)}`);
};
const flush = () => new Promise(r => setImmediate(r));

function makeSandbox(bridge) {
  let now = 0;
  let nextTimer = 1;
  const timers = [];
  const warns = [];
  const ctx = {
    console: { warn: (...args) => warns.push(args.join(' ')) },
    setTimeout(fn, ms) {
      const t = { id: nextTimer++, at: now + Number(ms || 0), fn, canceled: false };
      timers.push(t);
      return t.id;
    },
    clearTimeout(id) {
      const t = timers.find(x => x.id === id);
      if (t) t.canceled = true;
    },
    Date: { now: () => now }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  if (bridge !== undefined) ctx.AndroidBridge = bridge;
  vm.createContext(ctx);
  vm.runInContext(bridgeSrc, ctx, { filename: 'platform-bridge.js' });
  vm.runInContext(mediaSrc, ctx, { filename: 'media-service.js' });
  const advance = ms => {
    const target = now + ms;
    for (;;) {
      const due = timers.filter(t => !t.canceled && t.at <= target).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      due.canceled = true;
      now = due.at;
      due.fn();
    }
    now = target;
  };
  return { ctx, advance, warns, timers, getNow: () => now };
}

/* ---------- 1. 静态契约 ---------- */
ok('v3.134 platform-bridge.js exposes semantic bridge API',
  ['isDesktop', 'hasMethod', 'invoke', 'canNativePickImage', 'canPickWallImages', 'hasFolderApi', 'canSaveFileEx', 'pickImage', 'pickWallImages', 'saveWallPhoto', 'saveDiaryPhoto', 'saveFileEx', 'deleteImage', 'pickFolder'].every(k => bridgeSrc.includes(k)) && bridgeSrc.includes("const VERSION = '3.143'"));
ok('v3.134 media-service.js owns photo callbacks and queue semantics',
  mediaSrc.includes("createPhotoChannel('onNativeWallPhoto'") && mediaSrc.includes("createPhotoChannel('onNativeDiaryPhoto'") && mediaSrc.includes('15000') && mediaSrc.includes('Date.now() + 5000') && mediaSrc.includes("res.ok === false") && mediaSrc.includes("const VERSION = '3.143'") && mediaSrc.includes('beginNativeImagePick') && mediaSrc.includes('hasNativeImagePickJob'));
const directMediaCalls = (modulesSrc + diarySrc + wallSrc).match(/AndroidBridge\.(pickImage|pickWallImages|saveWallPhoto|saveDiaryPhoto|saveFileEx|pickFolder)\b/g) || [];
ok('v3.134 menu-modules.js has no direct media/saveFileEx AndroidBridge calls', directMediaCalls.length === 0, directMediaCalls.join(', '));
ok('v3.135 feature modules delegate to PlatformBridge and MenuMedia',
  featureSrc.includes('PlatformBridge.canPickWallImages()') && featureSrc.includes('PlatformBridge.pickWallImages();') && featureSrc.includes('window.MenuMedia.saveDiaryPhotoData(dataUrl)') && featureSrc.includes('window.MenuMedia.saveWallPhotoData(dataUrl)') && featureSrc.includes('window.mmDiaryPhoto = saveDiaryPhotoData;') && featureSrc.includes('window.mmWallPhoto = saveWallPhotoData;') && modulesSrc.includes('window.MenuDiary && MenuDiary.renderDiaryPage') && modulesSrc.includes('window.MenuWall && MenuWall.renderAchievementWall'));
ok('v3.135 modules no longer redefine photo callbacks',
  !(modulesSrc + featureSrc).includes('window.onNativeWallPhoto =') && !(modulesSrc + featureSrc).includes('window.onNativeDiaryPhoto =') && !(modulesSrc + featureSrc).includes('diaryPhotoWaiter') && !(modulesSrc + featureSrc).includes('wallPhotoWaiter'));
const pPos = indexSrc.indexOf('/js/platform-bridge.js?v=3.143');
const mPos = indexSrc.indexOf('/js/media-service.js?v=3.143');
const dPos = indexSrc.indexOf('/js/diary-module.js?v=3.143');
const wPos = indexSrc.indexOf('/js/wall-module.js?v=3.143');
const mmPos = indexSrc.indexOf('/js/menu-modules.js?v=3.143');
ok('v3.135 index.html loads platform-bridge -> media-service -> diary -> wall -> menu-modules with v3.143 cache-buster', pPos > 0 && pPos < mPos && mPos < dPos && dPos < wPos && wPos < mmPos);
ok('v3.134 ci_check validates all js modules and required script order',
  ciSrc.includes("glob.glob(os.path.join(ASSETS, 'js', '*.js'))") && ciSrc.includes("'platform-bridge.js', 'native-task.js', 'cloud-adapters.js', 'media-service.js', 'diary-module.js', 'wall-module.js', 'menu-modules.js'") && indexSrc.includes('native-task.js?v=3.143') && indexSrc.includes('cloud-adapters.js?v=3.143') && ciSrc.includes('script order must be platform-bridge -> media-service -> diary-module -> wall-module -> menu-modules'));

/* ---------- 2. PlatformBridge 能力检测 ---------- */
{
  const s = makeSandbox(undefined);
  const pb = s.ctx.PlatformBridge;
  ok('v3.134 no AndroidBridge: capabilities false and invoke throws',
    pb.version === '3.143' && pb.isDesktop() === false && pb.hasMethod('pickImage') === false && pb.canNativePickImage() === false && pb.canPickWallImages() === false && pb.hasFolderApi() === false && pb.canSaveFileEx() === false && (() => { try { pb.invoke('pickImage', []); return false; } catch (e) { return /原生桥不可用/.test(e.message); } })());
}
{
  const calls = [];
  const desktop = { isDesktop: true, pickImage() { calls.push('pickImage'); }, saveFileEx(n, b, k) { calls.push(['saveFileEx', n, b, k]); } };
  const s = makeSandbox(desktop);
  const pb = s.ctx.PlatformBridge;
  pb.pickImage();
  pb.saveFileEx('a.png', 'AAA', 'image');
  ok('v3.134 desktop bridge: native Android picker disabled but file save semantic call works',
    pb.isDesktop() === true && pb.hasMethod('pickImage') === true && pb.canNativePickImage() === false && pb.canSaveFileEx() === true && pb.hasFolderApi() === false && calls[0] === 'pickImage' && calls[1][1] === 'a.png' && calls[1][2] === 'AAA' && calls[1][3] === 'image');
}
{
  const calls = [];
  const android = {
    isDesktop: false,
    pickImage() { calls.push(['pickImage', arguments.length]); },
    pickWallImages() { calls.push(['pickWallImages', arguments.length]); },
    saveWallPhoto(d) { calls.push(['saveWallPhoto', d]); return Promise.resolve(); },
    saveDiaryPhoto(d) { calls.push(['saveDiaryPhoto', d]); return Promise.resolve(); },
    saveFileEx(n, b, k) { calls.push(['saveFileEx', n, b, k]); },
    deleteImage(u) { calls.push(['deleteImage', u]); },
    pickFolder(k) { calls.push(['pickFolder', k]); }
  };
  const s = makeSandbox(android);
  const pb = s.ctx.PlatformBridge;
  pb.pickImage();
  pb.pickWallImages();
  pb.saveWallPhoto('w');
  pb.saveDiaryPhoto('d');
  pb.saveFileEx('f', 'b', 'k');
  pb.deleteImage('u');
  pb.pickFolder('image');
  ok('v3.134 android bridge: all capabilities true and semantic calls pass original args',
    pb.canNativePickImage() && pb.canPickWallImages() && pb.canSaveFileEx() && pb.hasFolderApi() && calls.some(c => c[0] === 'pickImage' && c[1] === 0) && calls.some(c => c[0] === 'pickWallImages' && c[1] === 0) && calls.some(c => c[0] === 'saveWallPhoto' && c[1] === 'w') && calls.some(c => c[0] === 'saveDiaryPhoto' && c[1] === 'd') && calls.some(c => c[0] === 'saveFileEx' && c[1] === 'f' && c[2] === 'b' && c[3] === 'k') && calls.some(c => c[0] === 'deleteImage' && c[1] === 'u') && calls.some(c => c[0] === 'pickFolder' && c[1] === 'image'));
}

/* ---------- 3. MediaService 回调、无桥降级、失败快返 ---------- */
{
  const s = makeSandbox(undefined);
  const same1 = await s.ctx.MenuMedia.saveWallPhotoData('data:wall');
  const same2 = await s.ctx.MenuMedia.saveDiaryPhotoData('data:diary');
  ok('v3.134 MediaService installs legacy callbacks and passes dataUrl through without bridge',
    typeof s.ctx.onNativeWallPhoto === 'function' && typeof s.ctx.onNativeDiaryPhoto === 'function' && same1 === 'data:wall' && same2 === 'data:diary');
}
{
  const calls = [];
  const bridge = {
    saveWallPhoto(d) {
      calls.push(['wall', d]);
      if (d === 'ok') return new Promise(resolve => { bridge._resolveWall = resolve; });
      if (d === 'bad') return Promise.resolve({ ok: false });
      if (d === 'false') return Promise.resolve(false);
      if (d === 'null') return Promise.resolve(null);
      if (d === 'reject') return Promise.reject(new Error('disk'));
      if (d === 'throw') throw new Error('sync');
      return Promise.resolve();
    },
    saveDiaryPhoto(d) {
      calls.push(['diary', d]);
      if (d === 'diary-ok') return new Promise(resolve => { bridge._resolveDiary = resolve; });
      return Promise.resolve();
    }
  };
  const s = makeSandbox(bridge);
  const pOk = s.ctx.MenuMedia.saveWallPhotoData('ok');
  await flush();
  s.ctx.onNativeWallPhoto('native://wall-ok');
  const okVal = await pOk;
  const badVal = await s.ctx.MenuMedia.saveWallPhotoData('bad');
  const falseVal = await s.ctx.MenuMedia.saveWallPhotoData('false');
  const nullVal = await s.ctx.MenuMedia.saveWallPhotoData('null');
  const rejectVal = await s.ctx.MenuMedia.saveWallPhotoData('reject');
  const throwVal = await s.ctx.MenuMedia.saveWallPhotoData('throw');
  const pD = s.ctx.MenuMedia.saveDiaryPhotoData('diary-ok');
  await flush();
  s.ctx.onNativeDiaryPhoto('native://diary-ok');
  const dVal = await pD;
  ok('v3.134 success callbacks, failure fast-return, rejection/throw handling and diary isolation',
    okVal === 'native://wall-ok' && badVal === '' && falseVal === '' && nullVal === '' && rejectVal === '' && throwVal === '' && dVal === 'native://diary-ok' && calls.filter(c => c[0] === 'wall').length === 6 && calls.filter(c => c[0] === 'diary').length === 1 && s.warns.length === 0,
    JSON.stringify({ okVal, badVal, falseVal, nullVal, rejectVal, throwVal, dVal, calls, warns: s.warns }));
}

/* ---------- 4. 并发串行队列与成果墙/日记回调隔离 ---------- */
{
  const calls = { wall: [], diary: [] };
  const bridge = {
    saveWallPhoto(d) { calls.wall.push(d); return new Promise(() => {}); },
    saveDiaryPhoto(d) { calls.diary.push(d); return new Promise(() => {}); }
  };
  const s = makeSandbox(bridge);
  const pW1 = s.ctx.MenuMedia.saveWallPhotoData('w1');
  const pD1 = s.ctx.MenuMedia.saveDiaryPhotoData('d1');
  const pW2 = s.ctx.MenuMedia.saveWallPhotoData('w2');
  await flush(); await flush();
  const before = JSON.stringify(calls);
  s.ctx.onNativeWallPhoto('native://w1');
  const rW1 = await pW1;
  await flush(); await flush();
  const wallAfterFirst = calls.wall.slice();
  s.ctx.onNativeDiaryPhoto('native://d1');
  const rD1 = await pD1;
  s.ctx.onNativeWallPhoto('native://w2');
  const rW2 = await pW2;
  ok('v3.134 wall queue is serial, diary runs independently, callbacks never cross-talk',
    before === JSON.stringify({ wall: ['w1'], diary: ['d1'] }) && rW1 === 'native://w1' && wallAfterFirst.join(',') === 'w1,w2' && rD1 === 'native://d1' && rW2 === 'native://w2' && calls.wall.join(',') === 'w1,w2' && calls.diary.join(',') === 'd1',
    JSON.stringify({ before, rW1, wallAfterFirst, rD1, rW2, calls }));
}

/* ---------- 5. 15 秒超时、5 秒忽略迟到回调、队列继续 ---------- */
{
  const calls = [];
  const bridge = {
    saveWallPhoto(d) { calls.push(d); return new Promise(() => {}); }
  };
  const s = makeSandbox(bridge);
  let firstResolved;
  const p1 = s.ctx.MenuMedia.saveWallPhotoData('timeout-1').then(v => { firstResolved = v; return v; });
  await flush(); await flush();
  s.advance(14999);
  await flush();
  const beforeTimeout = firstResolved;
  s.advance(1);
  const r1 = await p1;
  const warnOk = s.warns.some(w => w.includes('成果墙照片保存超时'));
  s.ctx.onNativeWallPhoto('native://late'); // 迟到旧回调：处于忽略窗口，不得被记录为任何请求结果
  const p2 = s.ctx.MenuMedia.saveWallPhotoData('after-timeout');
  await flush(); await flush();
  const callsDuringIgnore = calls.slice();
  s.advance(5019);
  await flush(); await flush();
  const callsBeforeIgnoreEnds = calls.slice();
  const beforeCallbackP2 = await Promise.race([p2.then(v => 'resolved:' + v), flush().then(() => 'pending')]);
  s.advance(2);
  await flush(); await flush();
  const callsAfterIgnore = calls.slice();
  s.ctx.onNativeWallPhoto('native://fresh');
  const r2 = await p2;
  ok('v3.134 15s timeout resolves empty, warns, ignores late callback, next queued request waits and succeeds',
    beforeTimeout === undefined && r1 === '' && warnOk && callsDuringIgnore.join(',') === 'timeout-1' && callsBeforeIgnoreEnds.join(',') === 'timeout-1' && beforeCallbackP2 === 'pending' && callsAfterIgnore.join(',') === 'timeout-1,after-timeout' && r2 === 'native://fresh',
    JSON.stringify({ beforeTimeout, r1, warnOk, callsDuringIgnore, callsBeforeIgnoreEnds, beforeCallbackP2, callsAfterIgnore, r2, warns: s.warns }));
}

/* ---------- 6. savePhotoData 路由 ---------- */
{
  const calls = [];
  const bridge = {
    saveWallPhoto() { calls.push('wall'); return Promise.resolve({ ok: false }); },
    saveDiaryPhoto() { calls.push('diary'); return Promise.resolve({ ok: false }); }
  };
  const s = makeSandbox(bridge);
  const unknown = await s.ctx.MenuMedia.savePhotoData('other', 'data:other');
  await flush();
  await s.ctx.MenuMedia.savePhotoData('wall', 'data:w');
  await s.ctx.MenuMedia.savePhotoData('diary', 'data:d');
  ok('v3.134 savePhotoData routes wall/diary and leaves unknown kinds unchanged',
    unknown === 'data:other' && calls.includes('wall') && calls.includes('diary'));
}

const failed = checks.filter(c => !c.pass);
console.log(JSON.stringify({ suite: 'services-3134-test.mjs', total: checks.length, passed: checks.length - failed.length, failed: failed.map(x => x.name) }, null, 2));
process.exit(failed.length ? 1 : 0);