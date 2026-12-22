import { APP_VERSION } from '../_version.mjs';
// v3.135 工程治理 Stage 3 Android 模拟回归：日记/成果墙独立模块 + MediaService 选图调度 + 内联媒体桥迁移。
// 注意：使用无头浏览器与模拟 AndroidBridge，不是 Android 真机验收。
// Usage: node android-modules-3135.mjs <cdp-port> <base-url> <artifacts-dir>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const artifacts = process.argv[4] || path.join(__dirname, 'artifacts');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const errors = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail).slice(0, 1000) });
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
  window.__v3135 = { pickPicks: 0, wallPicks: 0, fileSaves: [], folderPicks: [], deleted: [], folderNames: { image:'成果图', books:'菜谱书库' } };
  window.AndroidBridge = {
    isDesktop: false,
    getDeviceAbi(){ return 'arm64-v8a'; }, vibrate(){ return true; },
    scheduleReminder(){ return true; }, cancelAllReminders(){}, requestNotificationPermission(){ return true; }, testReminderNotification(){ return true; },
    updateWidget(){}, setKeepScreenOn(){}, updateLanSyncData(){}, startCompass(){}, startAltimeter(){}, speakText(){},
    getFolderName(kind){ return window.__v3135.folderNames[kind] || ''; },
    saveFileEx(name, b64, kind){ window.__v3135.fileSaves.push([String(name), String(b64 || '').length, String(kind)]); return true; },
    pickFolder(kind){ window.__v3135.folderPicks.push(String(kind)); },
    pickWallImages(){ window.__v3135.wallPicks++; },
    pickImage(){ window.__v3135.pickPicks++; },
    saveWallPhoto(dataUrl){ return Promise.resolve('native-wall-saved'); },
    saveDiaryPhoto(dataUrl){ return Promise.resolve('native-diary-saved'); },
    deleteImage(url){ window.__v3135.deleted.push(String(url || '')); return true; }
  };
` });
await send('Page.navigate', { url: base + '/?modules3135=' + Date.now() });
await sleep(1000);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1800);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}

/* 1. 模块加载顺序、版本、公开接口与旧全局别名 */
const boot = await ev(`(()=>{
  const scripts = Array.from(document.querySelectorAll('script[src]')).map(s=>s.getAttribute('src') || '');
  const p = scripts.findIndex(s=>s.includes('/js/platform-bridge.js'));
  const m = scripts.findIndex(s=>s.includes('/js/media-service.js'));
  const d = scripts.findIndex(s=>s.includes('/js/diary-module.js'));
  const w = scripts.findIndex(s=>s.includes('/js/wall-module.js'));
  const mm = scripts.findIndex(s=>s.includes('/js/menu-modules.js'));
  return {
    p, m, d, w, mm,
    headHasBridge: Array.from(document.querySelectorAll('head script[src]')).some(s=>(s.getAttribute('src') || '').includes('/js/platform-bridge.js')),
    diaryVer: window.MenuDiary && MenuDiary.version,
    wallVer: window.MenuWall && MenuWall.version,
    mediaVer: window.MenuMedia && MenuMedia.version,
    pbVer: window.PlatformBridge && PlatformBridge.version,
    diaryFns: !!(window.MenuDiary && typeof MenuDiary.renderDiaryPage === 'function' && typeof MenuDiary.openDiaryEditor === 'function' && typeof MenuDiary.createDiaryDraft === 'function' && typeof MenuDiary.saveDiaryPhotoData === 'function'),
    wallFns: !!(window.MenuWall && typeof MenuWall.renderAchievementWall === 'function' && typeof MenuWall.collectAchievementItems === 'function' && typeof MenuWall.saveWallPhotoData === 'function'),
    legacy: typeof window.mmRenderDiary === 'function' && typeof window.mmOpenDiary === 'function' && typeof window.mmCreateDiaryDraft === 'function' && typeof window.mmDiaryPhoto === 'function' && typeof window.mmRenderWall === 'function' && typeof window.mmUpdateWallDirInfo === 'function' && typeof window.mmWallPhoto === 'function',
    mediaPicker: !!(window.MenuMedia && typeof MenuMedia.beginNativeImagePick === 'function' && typeof MenuMedia.hasNativeImagePickJob === 'function')
  };
})()`);
ok('v3.135 page boots split modules in order with head PlatformBridge and legacy aliases',
  boot && !boot.__error && boot.p >= 0 && boot.p < boot.m && boot.m < boot.d && boot.d < boot.w && boot.w < boot.mm && boot.headHasBridge &&
  boot.diaryVer === APP_VERSION && boot.wallVer === APP_VERSION && boot.mediaVer === APP_VERSION && boot.pbVer === APP_VERSION && boot.diaryFns && boot.wallFns && boot.legacy && boot.mediaPicker, JSON.stringify(boot));

/* 2. 跨模块调用：mmCreateDiaryDraft / mmRenderDiary / collectAchievementItems / mmRenderWall */
const integration = await ev(`(()=>{
  try{
    const oldDiary = state.diary, oldWall = state.wallImages;
    state.diary = []; state.wallImages = [];
    const entry = window.mmCreateDiaryDraft({ id:'dish-3135', name:'拆分测试菜', cookMinutes:12 }, 'sess-3135');
    document.querySelector('[data-view="diary"]') && document.querySelector('[data-view="diary"]').click();
    const diaryShown = (document.querySelector('#diaryList')?.textContent || '').includes('拆分测试菜');
    window.mmRenderDiary();
    const stats = document.querySelector('#diaryStats')?.textContent || '';
    state.wallImages = [{ id:'w1', url:'http://127.0.0.1:8765/media/images/wall-w1.jpg', name:'成品一', caption:'', date:'2026-12-20' }];
    state.diary[0].photos = ['http://127.0.0.1:8765/media/images/diary-p1.jpg'];
    const items = MenuWall.collectAchievementItems();
    window.mmRenderWall();
    const wallText = document.querySelector('#wallGrid')?.textContent || '';
    const out = { entryOk: !!(entry && entry.id && entry.draft && entry.dishName === '拆分测试菜' && entry.cookTime === 12), diaryShown, statsHasTotal: stats.includes('1'), items: items.length, hasWall: items.some(x=>x.type === 'upload'), hasDiary: items.some(x=>x.type === 'diary'), wallTextLen: wallText.length, gridHasWall: wallText.includes('成品一') || !!document.querySelector('#wallGrid .wall-card') };
    state.diary = oldDiary; state.wallImages = oldWall; window.mmRenderDiary(); window.mmRenderWall();
    return out;
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.135 menu-modules integrates with MenuDiary/MenuWall and preserves diary/wall rendering',
  integration && !integration.err && integration.entryOk && integration.diaryShown && integration.statsHasTotal && integration.items === 2 && integration.hasWall && integration.hasDiary && integration.gridHasWall, JSON.stringify(integration));

/* 3. 日记编辑器：MediaService 调度 pickImage -> onNativeImagePicked -> onNativeImagePickDone 复位 */
const diaryPick = await ev(`(()=>{
  try{
    window.__v3135.pickPicks = 0; window.__v3135.deleted.length = 0;
    const oldDiary = state.diary; state.diary = [];
    window.mmOpenDiary();
    const btn = document.querySelector('#diaryAddPhoto');
    if(!btn) return { missing: true };
    btn.click(); btn.click();
    const during = { picks: window.__v3135.pickPicks, disabled: btn.disabled, text: btn.textContent };
    const nativeUrl = 'http://127.0.0.1:8765/media/images/diary-native-3135.jpg';
    window.onNativeImagePicked('diary-native.jpg', nativeUrl, 2048);
    const photosHtml = document.querySelector('#diaryEditorPhotos')?.innerHTML || '';
    const afterPick = { hasImg: photosHtml.includes('diary-native-3135.jpg'), deleted: window.__v3135.deleted.slice() };
    window.onNativeImagePickDone(1, 0, '');
    const afterDone = { disabled: document.querySelector('#diaryAddPhoto')?.disabled, text: document.querySelector('#diaryAddPhoto')?.textContent };
    document.querySelector('#diarySaveBtn')?.click();
    const saved = state.diary.some(d=>(d.photos || []).some(u=>u.includes('diary-native-3135.jpg')));
    state.diary = oldDiary; window.mmRenderDiary(); if(window.closeModal) try{ closeModal(); }catch(_){}
    return { during, afterPick, afterDone, saved };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.135 diary editor native picking flows through MenuMedia sink and resets button',
  diaryPick && !diaryPick.err && !diaryPick.missing && diaryPick.during.picks === 1 && diaryPick.during.disabled === true && /选择图片中/.test(diaryPick.during.text || '') &&
  diaryPick.afterPick.hasImg && diaryPick.afterPick.deleted.length === 0 && diaryPick.afterDone.disabled === false && /添加照片/.test(diaryPick.afterDone.text || '') && diaryPick.saved, JSON.stringify(diaryPick));

/* 4. 成果墙回退选图（无 pickWallImages）经 MenuMedia 调度 pickImage 并写入成果墙 */
const wallFallback = await ev(`(()=>{
  try{
    const oldWall = state.wallImages; state.wallImages = [];
    const origWall = AndroidBridge.pickWallImages;
    AndroidBridge.pickWallImages = undefined;
    window.__v3135.pickPicks = 0;
    const btn = document.querySelector('#wallUploadBtn');
    btn.click();
    const during = { picks: window.__v3135.pickPicks, disabled: btn.disabled, text: btn.textContent };
    const nativeUrl = 'http://127.0.0.1:8765/media/images/wall-native-3135.jpg';
    window.onNativeImagePicked('wall-native.jpg', nativeUrl, 4096);
    const added = state.wallImages.length;
    window.onNativeImagePickDone(1, 0, '');
    const after = { disabled: btn.disabled, text: btn.textContent };
    AndroidBridge.pickWallImages = origWall;
    state.wallImages = oldWall; window.mmRenderWall();
    return { during, added, after };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.135 wall legacy fallback picks through MenuMedia and adds native image',
  wallFallback && !wallFallback.err && wallFallback.during.picks === 1 && wallFallback.during.disabled === true && wallFallback.added === 1 && wallFallback.after.disabled === false && /上传菜品成果/.test(wallFallback.after.text || ''), JSON.stringify(wallFallback));

/* 5. index.html 内联媒体/文件桥迁移：saveFileEx / pickFolder / deleteImage 走 PlatformBridge */
const inlineBridge = await ev(`(async()=>{
  try{
    window.__v3135.fileSaves.length = 0; window.__v3135.folderPicks.length = 0; window.__v3135.deleted.length = 0;
    const wr = await writeFileSmart('v3135-test.json', '{"ok":true}', null, 'export');
    document.querySelector('#bookPickDir')?.click();
    const nativeUrl = 'http://127.0.0.1:8765/media/images/delete-3135.jpg';
    safeDeleteImage(nativeUrl);
    return { wr, hasFolder: hasNativeFolderApi(), fileSaves: window.__v3135.fileSaves.slice(), folderPicks: window.__v3135.folderPicks.slice(), deleted: window.__v3135.deleted.slice() };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.135 index inline media/file calls reach AndroidBridge via PlatformBridge',
  inlineBridge && !inlineBridge.err && inlineBridge.wr && inlineBridge.wr.ok === true && /native/.test(inlineBridge.wr.mode || '') && inlineBridge.hasFolder === true &&
  inlineBridge.fileSaves.some(x=>x[0] === 'v3135-test.json' && x[2] === 'export' && x[1] > 0) &&
  inlineBridge.folderPicks.includes('books') && inlineBridge.deleted.some(u=>u.includes('delete-3135.jpg')), JSON.stringify(inlineBridge));

/* 6. 无未捕获异常 */
ok('v3.135 no uncaught page exceptions during split-module regression', errors.length === 0, errors.join(' | '));

if (results.length !== 6) {
  results.push({ name: 'v3.135 split-module regression expected 6 checks', pass: false, detail: 'got ' + results.length });
}
fs.mkdirSync(artifacts, { recursive: true });
const passed = results.filter(r => r.pass).length;
fs.writeFileSync(path.join(artifacts, 'android-modules-3135-report.json'), JSON.stringify({ when: new Date().toISOString(), total: results.length, passed, results, errors }, null, 2));
console.log(results.map(r => `${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.pass ? '' : ' :: ' + r.detail}`).join('\n'));
console.log(JSON.stringify({ suite: 'android-modules-3135.mjs', total: results.length, passed }, null, 2));
ws.close();
process.exit(passed === results.length ? 0 : 1);