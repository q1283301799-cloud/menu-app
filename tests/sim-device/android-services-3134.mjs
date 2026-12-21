// v3.135 工程治理 Stage 2 Android 模拟回归：统一 PlatformBridge / MediaService 接入真实页面链路。
// 注意：使用无头模拟 AndroidBridge，不是 Android 真机验收。
// Usage: node android-services-3134.mjs <cdp-port> <base-url> <artifacts-dir>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const artifacts = process.argv[4] || path.join(__dirname, 'artifacts');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const errors = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail).slice(0, 900) });
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value;
};
await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__v3134 = { wallPicks: 0, pickPicks: 0, wallSaveCalls: [], diarySaveCalls: [], fileSaves: [], folderPicks: [], deleted: [], saveMode: 'pending', resolvers: [] };
  window.AndroidBridge = {
    isDesktop: false,
    getDeviceAbi(){ return 'arm64-v8a'; }, vibrate(){ return true; },
    scheduleReminder(){ return true; }, cancelAllReminders(){}, requestNotificationPermission(){ return true; }, testReminderNotification(){ return true; },
    updateWidget(){}, setKeepScreenOn(){}, updateLanSyncData(){}, startCompass(){}, startAltimeter(){}, speakText(){},
    saveFileEx(name, b64, kind){ window.__v3134.fileSaves.push([String(name), String(b64 || '').length, String(kind)]); return true; },
    pickFolder(kind){ window.__v3134.folderPicks.push(String(kind)); },
    pickWallImages(){ window.__v3134.wallPicks++; },
    pickImage(){ window.__v3134.pickPicks++; },
    saveWallPhoto(dataUrl){
      window.__v3134.wallSaveCalls.push(String(dataUrl));
      if(window.__v3134.saveMode === 'fail') return Promise.resolve({ ok:false, error:'模拟失败' });
      return new Promise(resolve => window.__v3134.resolvers.push(resolve));
    },
    saveDiaryPhoto(dataUrl){
      window.__v3134.diarySaveCalls.push(String(dataUrl));
      if(window.__v3134.saveMode === 'fail') return Promise.resolve(false);
      return new Promise(resolve => window.__v3134.resolvers.push(resolve));
    },
    deleteImage(url){ window.__v3134.deleted.push(String(url || '')); return true; }
  };
` });
await send('Page.navigate', { url: base + '/?services3134=' + Date.now() });
await sleep(1000);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1800);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}
await ev(`(()=>{
  state.wallImages = [];
  document.querySelector('[data-view="wall"]').click();
  return true;
})()`);
await sleep(250);

/* 1. 服务加载顺序、版本与旧回调名 */
const boot = await ev(`(()=>{
  const scripts = Array.from(document.querySelectorAll('script[src]')).map(s=>s.getAttribute('src') || '');
  const p = scripts.findIndex(s=>s.includes('/js/platform-bridge.js'));
  const m = scripts.findIndex(s=>s.includes('/js/media-service.js'));
  const d = scripts.findIndex(s=>s.includes('/js/diary-module.js'));
  const w = scripts.findIndex(s=>s.includes('/js/wall-module.js'));
  const mm = scripts.findIndex(s=>s.includes('/js/menu-modules.js'));
  return {
    p, m, d, w, mm,
    pb: !!(window.PlatformBridge && typeof PlatformBridge.canPickWallImages === 'function'),
    pbVer: window.PlatformBridge && PlatformBridge.version,
    mediaVer: window.MenuMedia && MenuMedia.version,
    wallCb: typeof window.onNativeWallPhoto,
    diaryCb: typeof window.onNativeDiaryPhoto,
    mmWall: typeof window.mmWallPhoto,
    mmDiary: typeof window.mmDiaryPhoto,
    appVer: typeof APP_VERSION_FALLBACK !== 'undefined' ? APP_VERSION_FALLBACK : ''
  };
})()`);
ok('v3.135 page loads platform-bridge -> media-service -> diary -> wall -> menu-modules and keeps legacy callbacks',
  boot && pOk(boot) && boot.pb && boot.pbVer === '3.145' && boot.mediaVer === '3.145' && boot.appVer === '3.145' && boot.wallCb === 'function' && boot.diaryCb === 'function' && boot.mmWall === 'function' && boot.mmDiary === 'function', JSON.stringify(boot));
function pOk(b) { return b.p >= 0 && b.p < b.m && b.m < b.d && b.d < b.w && b.w < b.mm; }

/* 2. 成果墙按钮经 PlatformBridge 调 pickWallImages，并能正常复位 */
const wallClick = await ev(`(()=>{
  try{
    const btn = document.querySelector('#wallUploadBtn');
    btn.click(); btn.click();
    const during = { wallPicks: window.__v3134.wallPicks, pickPicks: window.__v3134.pickPicks, disabled: btn.disabled, text: btn.textContent };
    window.onNativeWallImagePickDone('cancel', 0, 0, '');
    return { during, afterDisabled: btn.disabled, afterText: btn.textContent };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.135 wall upload button reaches AndroidBridge.pickWallImages through PlatformBridge and resets',
  wallClick && !wallClick.err && wallClick.during.wallPicks === 1 && wallClick.during.pickPicks === 0 && wallClick.during.disabled === true && /选择图片中/.test(wallClick.during.text || '') && wallClick.afterDisabled === false, JSON.stringify(wallClick));

/* 3. 动态能力检测：移除 pickWallImages 后自动回退旧 pickImage 链路 */
const fallback = await ev(`(()=>{
  try{
    const orig = AndroidBridge.pickWallImages;
    const before = { pick: window.__v3134.pickPicks };
    AndroidBridge.pickWallImages = undefined;
    document.querySelector('#wallUploadBtn').click();
    const during = { pick: window.__v3134.pickPicks, disabled: document.querySelector('#wallUploadBtn').disabled };
    window.onNativeImagePickDone(0, 0, 'cancelled');
    const afterDisabled = document.querySelector('#wallUploadBtn').disabled;
    AndroidBridge.pickWallImages = orig;
    return { before, during, afterDisabled, restored: typeof AndroidBridge.pickWallImages === 'function' };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.135 PlatformBridge dynamic capability falls back to pickImage when pickWallImages removed',
  fallback && !fallback.err && fallback.before.pick === 0 && fallback.during.pick === 1 && fallback.during.disabled === true && fallback.afterDisabled === false && fallback.restored, JSON.stringify(fallback));

/* 4. mcWallPhoto/mmDiaryPhoto 经 MenuMedia 串行队列并保持回调隔离 */
const queue = await ev(`(async()=>{
  try{
    window.__v3134.wallSaveCalls.length = 0; window.__v3134.diarySaveCalls.length = 0;
    const pW1 = window.mmWallPhoto('data:image/png;base64,W1');
    const pW2 = window.mmWallPhoto('data:image/png;base64,W2');
    const pD1 = window.mmDiaryPhoto('data:image/png;base64,D1');
    await new Promise(r=>setTimeout(r,40));
    const started = { wall: window.__v3134.wallSaveCalls.slice(), diary: window.__v3134.diarySaveCalls.slice() };
    window.onNativeWallPhoto('native://w1');
    const rW1 = await pW1;
    await new Promise(r=>setTimeout(r,40));
    const afterW1 = { wall: window.__v3134.wallSaveCalls.slice(), diary: window.__v3134.diarySaveCalls.slice() };
    window.onNativeDiaryPhoto('native://d1');
    const rD1 = await pD1;
    const beforeW2Cb = { wall: window.__v3134.wallSaveCalls.slice() };
    window.onNativeWallPhoto('native://w2');
    const rW2 = await pW2;
    return { rW1, rD1, rW2, started, afterW1, beforeW2Cb };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.135 real page MenuMedia queues wall serially, runs diary independently, and routes callbacks correctly',
  queue && !queue.err && queue.rW1 === 'native://w1' && queue.rW2 === 'native://w2' && queue.rD1 === 'native://d1' &&
  queue.started.wall.join(',') === 'data:image/png;base64,W1' && queue.started.diary.join(',') === 'data:image/png;base64,D1' &&
  queue.afterW1.wall.join(',') === 'data:image/png;base64,W1,data:image/png;base64,W2' && queue.beforeW2Cb.wall.length === 2, JSON.stringify(queue));

/* 5. 原生桥返回失败对象/false 时立即结束，不空等 15 秒 */
const failFast = await ev(`(async()=>{
  try{
    window.__v3134.saveMode = 'fail';
    const t0 = performance.now();
    const w = await Promise.race([window.mmWallPhoto('data:fail-wall'), new Promise(r=>setTimeout(()=>r('TIMEOUT'), 400))]);
    const d = await Promise.race([window.mmDiaryPhoto('data:fail-diary'), new Promise(r=>setTimeout(()=>r('TIMEOUT'), 400))]);
    const ms = performance.now() - t0;
    window.__v3134.saveMode = 'pending';
    return { w, d, ms };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.135 real page photo save failure returns immediately instead of waiting timeout',
  failFast && !failFast.err && failFast.w === '' && failFast.d === '' && failFast.ms < 350, JSON.stringify(failFast));

/* 6. 原生 pickWallImages 抛错经 PlatformBridge 透出，按钮复位并提示 */
const throwCase = await ev(`(async()=>{
  try{
    const orig = AndroidBridge.pickWallImages;
    AndroidBridge.pickWallImages = function(){ throw new Error('无系统相册'); };
    const btn = document.querySelector('#wallUploadBtn');
    btn.click();
    await new Promise(r=>setTimeout(r, 80));
    const res = { disabled: btn.disabled, text: btn.textContent, toast: (document.querySelector('.toast') || {}).textContent || '' };
    AndroidBridge.pickWallImages = orig;
    return res;
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.135 pickWallImages exception propagates through PlatformBridge and resets button with error toast',
  throwCase && !throwCase.err && throwCase.disabled === false && /上传菜品成果/.test(throwCase.text || '') && /无法打开图片选择器：无系统相册/.test(throwCase.toast || ''), JSON.stringify(throwCase));

/* 7. 成果墙选择目录经 PlatformBridge.pickFolder 调用，不绕过统一桥 */
const folder = await ev(`(()=>{
  try{
    window.__v3134.folderPicks.length = 0;
    const btn = document.querySelector('#wallPickDir');
    if(!btn) return { missing: true };
    btn.click();
    return { picks: window.__v3134.folderPicks.slice() };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.135 wall folder picker goes through PlatformBridge.hasMethod/pickFolder',
  folder && !folder.err && !folder.missing && folder.picks.includes('image'), JSON.stringify(folder));

/* 8. 全程无未捕获异常 */
ok('v3.135 no uncaught page exceptions during services regression', errors.length === 0, errors.join(' | '));

/* 达标保护：至少 8 项检查 */
if (results.length !== 8) {
  results.push({ name: 'v3.135 services regression expected 8 checks', pass: false, detail: 'got ' + results.length });
}
fs.mkdirSync(artifacts, { recursive: true });
const passed = results.filter(r => r.pass).length;
fs.writeFileSync(path.join(artifacts, 'android-services-3134-report.json'), JSON.stringify({ when: new Date().toISOString(), total: results.length, passed, results, errors }, null, 2));
console.log(results.map(r => `${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.pass ? '' : ' :: ' + r.detail}`).join('\n'));
console.log(JSON.stringify({ suite: 'android-services-3134.mjs', total: results.length, passed }, null, 2));
ws.close();
process.exit(passed === results.length ? 0 : 1);