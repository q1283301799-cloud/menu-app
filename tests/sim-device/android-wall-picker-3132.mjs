// v3.132 Android 成果墙专用原生选图回归测试（无头模拟 AndroidBridge，非真机验收）。
// 覆盖：点击上传调用 AndroidBridge.pickWallImages（不调用 pickImage / 隐藏 file input）、
// 连续点击防重入、多图回调入库渲染、完成/取消/错误/部分失败提示、启动抛错复位、
// 连续 10 次上传、与日记 pickImage 回调隔离、不误删图片。
// Usage: node android-wall-picker-3132.mjs <cdp-port> <base-url> <artifacts-dir>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const artifacts = process.argv[4] || path.join(__dirname, 'artifacts');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const errors = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail).slice(0, 700) });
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
  window.__v3132 = { wallPicks: 0, pickPicks: 0, fileClicks: 0, deleted: [] };
  window.AndroidBridge = {
    isDesktop: false,
    getDeviceAbi(){ return 'arm64-v8a'; }, vibrate(){ return true; },
    scheduleReminder(){ return true; }, cancelAllReminders(){}, requestNotificationPermission(){ return true; }, testReminderNotification(){ return true; },
    updateWidget(){}, setKeepScreenOn(){}, saveFileEx(){ return true; },
    pickWallImages(){ window.__v3132.wallPicks++; },
    pickImage(){ window.__v3132.pickPicks++; },
    deleteImage(url){ window.__v3132.deleted.push(String(url || '')); return true; }
  };
` });
await send('Page.navigate', { url: base + '/?wall3132=' + Date.now() });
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
  const inp = document.querySelector('#wallFile'); inp.addEventListener('click', ()=>{ window.__v3132.fileClicks++; });
  return true;
})()`);
await sleep(250);

/* 1. 点击上传走专用 pickWallImages，不触发 pickImage / 隐藏 file input；活动期间重复点击不重复拉起 */
const click1 = await ev(`(()=>{
  try{
    const btn = document.querySelector('#wallUploadBtn');
    btn.click(); btn.click();
    return { wallPicks: window.__v3132.wallPicks, pickPicks: window.__v3132.pickPicks, fileClicks: window.__v3132.fileClicks, disabled: btn.disabled, text: btn.textContent };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.132 wall upload calls AndroidBridge.pickWallImages once, not pickImage or hidden file input', click1 && !click1.err && click1.wallPicks === 1 && click1.pickPicks === 0 && click1.fileClicks === 0 && click1.disabled === true && /选择图片中/.test(click1.text || ''), JSON.stringify(click1));

/* 2. 多张专用回调逐张入库并立即渲染，不误删 */
const multi = await ev(`(async()=>{
  try{
    window.onNativeWallImagePicked('专用A.png', 'http://127.0.0.1/media/images/wall_a.jpg', '111');
    const afterA = { n: state.wallImages.length, name: state.wallImages[0] && state.wallImages[0].name, tiles: document.querySelectorAll('#wallGrid .wall-tile').length, filter: document.querySelector('#wallFilter').value };
    window.onNativeWallImagePicked('专用B.jpg', 'http://127.0.0.1/media/images/wall_b.jpg', '222');
    const afterB = { n: state.wallImages.length, names: state.wallImages.map(x=>x.name), tiles: document.querySelectorAll('#wallGrid .wall-tile').length, deleted: window.__v3132.deleted.length };
    window.onNativeWallImagePickDone('done', '2', '0', '');
    await new Promise(r=>setTimeout(r, 100));
    const done = { disabled: document.querySelector('#wallUploadBtn').disabled, text: document.querySelector('#wallUploadBtn').textContent, toast: (document.querySelector('.toast') || {}).textContent || '' };
    return { afterA, afterB, done };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.132 dedicated wall callbacks add multiple images immediately without deleting files', multi && !multi.err && multi.afterA && multi.afterA.n === 1 && multi.afterA.name === '专用A' && multi.afterA.tiles === 1 && multi.afterA.filter === 'upload' && multi.afterB && multi.afterB.n === 2 && multi.afterB.names.join(',') === '专用A,专用B' && multi.afterB.tiles === 2 && multi.afterB.deleted === 0, JSON.stringify(multi));
ok('v3.132 wall pick done restores button and reports added count', multi && !multi.err && multi.done && multi.done.disabled === false && /上传菜品成果/.test(multi.done.text || '') && /已加入成果墙 2 张/.test(multi.done.toast || ''), JSON.stringify(multi && multi.done));

/* 3. 取消：恢复按钮，不新增，不报失败 */
const cancel = await ev(`(async()=>{
  try{
    const btn = document.querySelector('#wallUploadBtn');
    btn.click();
    window.onNativeWallImagePickDone('cancel', '0', '0', '');
    await new Promise(r=>setTimeout(r, 90));
    return { n: state.wallImages.length, disabled: btn.disabled, text: btn.textContent, toast: (document.querySelector('.toast') || {}).textContent || '', wallPicks: window.__v3132.wallPicks };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.132 cancel restores wall button without error or phantom item', cancel && !cancel.err && cancel.n === 2 && cancel.disabled === false && /上传菜品成果/.test(cancel.text || '') && !/失败|无法打开/.test(cancel.toast || '') && cancel.wallPicks === 2, JSON.stringify(cancel));

/* 4. 启动错误：明确提示并恢复按钮 */
const errCase = await ev(`(async()=>{
  try{
    const btn = document.querySelector('#wallUploadBtn');
    btn.click();
    window.onNativeWallImagePickDone('error', '0', '1', '未找到可用的相册/文件管理器');
    await new Promise(r=>setTimeout(r, 90));
    return { disabled: btn.disabled, toast: (document.querySelector('.toast') || {}).textContent || '' };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.132 picker launch error shows explicit reason and restores button', errCase && !errCase.err && errCase.disabled === false && /无法打开图片选择器：未找到可用的相册\/文件管理器/.test(errCase.toast || ''), JSON.stringify(errCase));

/* 5. 部分失败：成功图片保留，失败原因提示 */
const partial = await ev(`(async()=>{
  try{
    const btn = document.querySelector('#wallUploadBtn');
    btn.click();
    window.onNativeWallImagePicked('部分成功.jpg', 'http://127.0.0.1/media/images/wall_c.jpg', '333');
    window.onNativeWallImagePickDone('done', '1', '1', '图片写入存储失败');
    await new Promise(r=>setTimeout(r, 90));
    return { n: state.wallImages.length, disabled: btn.disabled, toast: (document.querySelector('.toast') || {}).textContent || '' };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.132 partial failure keeps successful image and reports failure reason', partial && !partial.err && partial.n === 3 && partial.disabled === false && /已加入成果墙 1 张，失败 1 张（图片写入存储失败）/.test(partial.toast || ''), JSON.stringify(partial));

/* 6. pickWallImages 抛错：提示并恢复，不卡死 */
const throwCase = await ev(`(async()=>{
  try{
    const orig = window.AndroidBridge.pickWallImages;
    window.AndroidBridge.pickWallImages = function(){ throw new Error('无系统相册'); };
    const btn = document.querySelector('#wallUploadBtn');
    btn.click();
    await new Promise(r=>setTimeout(r, 80));
    const out = { disabled: btn.disabled, text: btn.textContent, toast: (document.querySelector('.toast') || {}).textContent || '' };
    window.AndroidBridge.pickWallImages = orig;
    btn.click();
    window.onNativeWallImagePickDone('cancel', '0', '0', '');
    return out;
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.132 pickWallImages exception resets state and shows error', throwCase && !throwCase.err && throwCase.disabled === false && /上传菜品成果/.test(throwCase.text || '') && /无法打开图片选择器：无系统相册/.test(throwCase.toast || ''), JSON.stringify(throwCase));

/* 7. 连续 10 次上传 */
const ten = await ev(`(async()=>{
  try{
    const btn = document.querySelector('#wallUploadBtn');
    const before = state.wallImages.length, picksBefore = window.__v3132.wallPicks;
    let stuck = 0;
    for(let i=0;i<10;i++){
      btn.click();
      if(!btn.disabled) stuck++;
      window.onNativeWallImagePicked('连拍' + (i+1) + '.jpg', 'http://127.0.0.1/media/images/wall_loop_' + i + '.jpg', '100');
      window.onNativeWallImagePickDone('done', '1', '0', '');
    }
    await new Promise(r=>setTimeout(r, 120));
    return { before, after: state.wallImages.length, picked: window.__v3132.wallPicks - picksBefore, stuck, disabled: btn.disabled, tiles: document.querySelectorAll('#wallGrid .wall-tile').length };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.132 ten consecutive wall uploads succeed without getting stuck', ten && !ten.err && ten.after === ten.before + 10 && ten.picked === 10 && ten.stuck === 0 && ten.disabled === false && ten.tiles >= 13, JSON.stringify(ten));

/* 8. 日记仍走 pickImage / onNativeImagePicked，且与成果墙完成回调互不干扰 */
const diary = await ev(`(async()=>{
  try{
    window.mmOpenDiary(null);
    await new Promise(r=>setTimeout(r, 120));
    const file = document.querySelector('#diaryPhotoFile');
    if(file) file.addEventListener('click', ()=>{ window.__v3132.fileClicks++; });
    const add = document.querySelector('#diaryAddPhoto');
    const p0 = window.__v3132.pickPicks, w0 = window.__v3132.wallPicks;
    add.click();
    const during = { pickPicks: window.__v3132.pickPicks - p0, wallPicks: window.__v3132.wallPicks - w0, fileClicks: window.__v3132.fileClicks, disabled: add.disabled };
    // 伪造一个无关的成果墙完成回调，不能影响日记选图任务
    window.onNativeWallImagePickDone('cancel', '0', '0', '');
    const stillDiaryDisabled = add.disabled;
    window.onNativeImagePicked('日记照.png', 'http://127.0.0.1/media/images/diary_3132.jpg', '200');
    const imgs = document.querySelectorAll('#diaryEditorPhotos img').length;
    window.onNativeImagePickDone('1', '0', '');
    await new Promise(r=>setTimeout(r, 80));
    const done = { disabled: add.disabled, text: add.textContent, toast: (document.querySelector('.toast') || {}).textContent || '' };
    if(typeof closeModal === 'function') closeModal();
    if(typeof window.mmRenderDiary === 'function') window.mmRenderDiary();
    return { during, stillDiaryDisabled, imgs, done };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('v3.132 diary keeps pickImage path and is isolated from wall callbacks', diary && !diary.err && diary.during && diary.during.pickPicks === 1 && diary.during.wallPicks === 0 && diary.during.fileClicks === 0 && diary.during.disabled === true && diary.stillDiaryDisabled === true && diary.imgs === 1 && diary.done && diary.done.disabled === false && /已添加照片 1 张/.test(diary.done.toast || ''), JSON.stringify(diary));

ok('v3.132 no runtime exceptions during dedicated wall picker flow', errors.filter(e => !/mojo|net::ERR|ERR_/i.test(String(e))).length === 0, JSON.stringify(errors.slice(0, 3)));
fs.mkdirSync(artifacts, { recursive: true });
const passed = results.filter(r => r.pass).length;
fs.writeFileSync(path.join(artifacts, 'android-wall-picker-3132-report.json'), JSON.stringify({ when: new Date().toISOString(), total: results.length, passed, results }, null, 2));
console.log(JSON.stringify({ suite: 'android-wall-picker-3132.mjs', total: results.length, passed, failed: results.filter(r => !r.pass) }, null, 2));
ws.close();
process.exit(passed === results.length ? 0 : 1);