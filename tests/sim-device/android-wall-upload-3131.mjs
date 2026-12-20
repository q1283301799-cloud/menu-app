// v3.131 Android 成果墙/日记原生 SAF 选图修复回归测试。
// 覆盖：点击上传调用 AndroidBridge.pickImage（不再走 WebView 隐藏 file input）、
// 多图逐张回调入库并立即渲染、完成回调恢复按钮与统计提示、取消不报错、失败显示明确原因、
// 启动选择器抛错提示、连续 10 次上传不失效、日记原生添加照片与完成状态复位。
// 注意：这是无头模拟 AndroidBridge 的桥接/前端链路测试，不等同于 Android 真机验收。
// Usage: node android-wall-upload-3131.mjs <cdp-port> <base-url> <artifacts-dir>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const artifacts = process.argv[4] || path.join(__dirname, 'artifacts');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const errors = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail).slice(0, 650) });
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
  window.__v3131 = { picks: 0, fileClicks: 0, deleted: [] };
  window.AndroidBridge = {
    isDesktop: false,
    getDeviceAbi(){ return 'arm64-v8a'; }, vibrate(){ return true; },
    scheduleReminder(){ return true; }, cancelAllReminders(){}, requestNotificationPermission(){ return true; }, testReminderNotification(){ return true; },
    updateWidget(){}, setKeepScreenOn(){}, saveFileEx(){ return true; },
    pickImage(){ window.__v3131.picks++; },
    deleteImage(url){ window.__v3131.deleted.push(String(url || '')); return true; }
  };
` });
await send('Page.navigate', { url: base + '/?androidWall3131=' + Date.now() });
await sleep(1000);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1800);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}

/* ---------- 1. Android 成果墙：点击上传走原生 pickImage，不走隐藏 file input ---------- */
await ev(`(()=>{
  state.wallImages = [];
  document.querySelector('[data-view="wall"]').click();
  const inp = document.querySelector('#wallFile'); inp.addEventListener('click', ()=>{ window.__v3131.fileClicks++; });
  return true;
})()`);
await sleep(250);
const firstClick = await ev(`(()=>{
  try{
    document.querySelector('#wallUploadBtn').click();
    return { picks:window.__v3131.picks, fileClicks:window.__v3131.fileClicks, disabled:!!document.querySelector('#wallUploadBtn').disabled, btn:document.querySelector('#wallUploadBtn').textContent, sink:typeof window.__nativeImagePickSink };
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
ok('v3.131 Android wall upload button calls AndroidBridge.pickImage (not hidden file input)', firstClick && !firstClick.err && firstClick.picks === 1 && firstClick.fileClicks === 0 && firstClick.disabled === true && /选择图片中/.test(firstClick.btn || '') && firstClick.sink === 'function', JSON.stringify(firstClick));

/* ---------- 2. 多图逐张回调立即入库渲染 + 完成恢复按钮 ---------- */
const multiPick = await ev(`(async()=>{
  try{
    window.onNativeImagePicked('成品A.png', 'http://127.0.0.1/media/images/img_a.jpg', '12345');
    const afterA = { n:state.wallImages.length, name:state.wallImages[0] && state.wallImages[0].name, tiles:document.querySelectorAll('#wallGrid .wall-tile').length, filter:document.querySelector('#wallFilter').value };
    window.onNativeImagePicked('成品B.jpg', 'http://127.0.0.1/media/images/img_b.jpg', '23456');
    const afterB = { n:state.wallImages.length, names:state.wallImages.map(x=>x.name), tiles:document.querySelectorAll('#wallGrid .wall-tile').length, deleted:window.__v3131.deleted.length };
    window.onNativeImagePickDone('2', '0', '');
    await new Promise(r=>setTimeout(r, 120));
    const done = { disabled:!!document.querySelector('#wallUploadBtn').disabled, btn:document.querySelector('#wallUploadBtn').textContent, sink:typeof window.__nativeImagePickSink, toast:(document.querySelector('.toast') || {}).textContent || '' };
    return { afterA, afterB, done };
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
ok('v3.131 multiple native image callbacks add wall items and render tiles immediately', multiPick && !multiPick.err && multiPick.afterA && multiPick.afterA.n === 1 && multiPick.afterA.name === '成品A' && multiPick.afterA.tiles === 1 && multiPick.afterA.filter === 'upload' && multiPick.afterB && multiPick.afterB.n === 2 && multiPick.afterB.tiles === 2 && multiPick.afterB.names.join(',') === '成品A,成品B' && multiPick.afterB.deleted === 0, JSON.stringify(multiPick));
ok('v3.131 pick-done callback restores button, clears sink and shows added count', multiPick && !multiPick.err && multiPick.done && multiPick.done.disabled === false && /上传菜品成果/.test(multiPick.done.btn || '') && multiPick.done.sink !== 'function' && /已加入成果墙 2 张/.test(multiPick.done.toast || ''), JSON.stringify(multiPick && multiPick.done));

/* ---------- 3. 取消选择：恢复按钮、不新增、不报失败 ---------- */
const cancelPick = await ev(`(async()=>{
  try{
    const btn = document.querySelector('#wallUploadBtn');
    btn.click();
    const during = { disabled:btn.disabled, picks:window.__v3131.picks };
    window.onNativeImagePickDone('0', '0', 'cancelled');
    await new Promise(r=>setTimeout(r, 80));
    return { during, n:state.wallImages.length, disabled:btn.disabled, btn:btn.textContent, toast:(document.querySelector('.toast') || {}).textContent || '' };
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
ok('v3.131 cancelling native picker restores button without error or phantom item', cancelPick && !cancelPick.err && cancelPick.during && cancelPick.during.disabled === true && cancelPick.during.picks === 2 && cancelPick.n === 2 && cancelPick.disabled === false && /上传菜品成果/.test(cancelPick.btn || '') && !/失败/.test(cancelPick.toast || ''), JSON.stringify(cancelPick));

/* ---------- 4. 保存失败：显示明确错误原因并恢复按钮 ---------- */
const failPick = await ev(`(async()=>{
  try{
    const btn = document.querySelector('#wallUploadBtn');
    btn.click();
    window.onNativeImagePickDone('0', '1', '图片写入存储失败');
    await new Promise(r=>setTimeout(r, 80));
    return { disabled:btn.disabled, btn:btn.textContent, toast:(document.querySelector('.toast') || {}).textContent || '', n:state.wallImages.length };
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
ok('v3.131 native save failure shows explicit error reason and restores button', failPick && !failPick.err && failPick.disabled === false && /图片保存失败：图片写入存储失败/.test(failPick.toast || '') && failPick.n === 2, JSON.stringify(failPick));

/* ---------- 5. 原生 pickImage 抛错：提示并恢复，不进入永久禁用 ---------- */
const throwPick = await ev(`(async()=>{
  try{
    const orig = window.AndroidBridge.pickImage;
    window.AndroidBridge.pickImage = function(){ throw new Error('未找到相册应用'); };
    const btn = document.querySelector('#wallUploadBtn');
    btn.click();
    await new Promise(r=>setTimeout(r, 80));
    const out = { disabled:btn.disabled, btn:btn.textContent, toast:(document.querySelector('.toast') || {}).textContent || '', sink:typeof window.__nativeImagePickSink };
    window.AndroidBridge.pickImage = orig;
    return out;
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
ok('v3.131 pickImage launch exception shows error and resets upload state', throwPick && !throwPick.err && throwPick.disabled === false && /上传菜品成果/.test(throwPick.btn || '') && /无法打开图片选择器：未找到相册应用/.test(throwPick.toast || '') && throwPick.sink !== 'function', JSON.stringify(throwPick));

/* ---------- 6. 连续 10 次上传不失效 ---------- */
const tenTimes = await ev(`(async()=>{
  try{
    const btn = document.querySelector('#wallUploadBtn');
    const before = state.wallImages.length, picksBefore = window.__v3131.picks;
    let stuck = 0;
    for(let i=0;i<10;i++){
      btn.click();
      if(!btn.disabled) stuck++;
      window.onNativeImagePicked('连拍' + (i+1) + '.jpg', 'http://127.0.0.1/media/images/img_loop_' + i + '.jpg', '100');
      window.onNativeImagePickDone('1', '0', '');
    }
    await new Promise(r=>setTimeout(r, 150));
    return { before, after:state.wallImages.length, picked:window.__v3131.picks - picksBefore, stuck, disabled:btn.disabled, btn:btn.textContent, sink:typeof window.__nativeImagePickSink, tiles:document.querySelectorAll('#wallGrid .wall-tile').length };
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
ok('v3.131 ten consecutive native uploads succeed without button/callback getting stuck', tenTimes && !tenTimes.err && tenTimes.after === tenTimes.before + 10 && tenTimes.picked === 10 && tenTimes.stuck === 0 && tenTimes.disabled === false && tenTimes.sink !== 'function' && tenTimes.tiles >= 12, JSON.stringify(tenTimes));

/* ---------- 7. 日记编辑器：Android 原生添加照片 + 取消/完成复位 ---------- */
const diaryPick = await ev(`(async()=>{
  try{
    window.mmOpenDiary(null);
    await new Promise(r=>setTimeout(r, 120));
    const file = document.querySelector('#diaryPhotoFile');
    if(file) file.addEventListener('click', ()=>{ window.__v3131.fileClicks++; });
    const add = document.querySelector('#diaryAddPhoto');
    const picksBefore = window.__v3131.picks;
    add.click();
    const during = { picks:window.__v3131.picks - picksBefore, fileClicks:window.__v3131.fileClicks, disabled:add.disabled, btn:add.textContent };
    window.onNativeImagePicked('日记照.png', 'http://127.0.0.1/media/images/img_diary.jpg', '200');
    const afterImg = document.querySelectorAll('#diaryEditorPhotos img').length;
    window.onNativeImagePickDone('1', '0', '');
    await new Promise(r=>setTimeout(r, 80));
    const done = { disabled:add.disabled, btn:add.textContent, toast:(document.querySelector('.toast') || {}).textContent || '', sink:typeof window.__nativeImagePickSink };
    window.mmRenderDiary && window.mmRenderDiary();
    if(typeof closeModal === 'function') closeModal();
    return { during, afterImg, done };
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
ok('v3.131 diary add-photo on Android uses native pickImage and previews picked photo', diaryPick && !diaryPick.err && diaryPick.during && diaryPick.during.picks === 1 && diaryPick.during.fileClicks === 0 && diaryPick.during.disabled === true && diaryPick.afterImg === 1 && diaryPick.done && diaryPick.done.disabled === false && /添加照片/.test(diaryPick.done.btn || '') && /已添加照片 1 张/.test(diaryPick.done.toast || '') && diaryPick.done.sink !== 'function', JSON.stringify(diaryPick));

ok('v3.131 no runtime exceptions during Android wall/diary pick flow', errors.filter(e => !/mojo|net::ERR|ERR_/i.test(String(e))).length === 0, JSON.stringify(errors.slice(0, 3)));
fs.mkdirSync(artifacts, { recursive: true });
const passed = results.filter(r => r.pass).length;
fs.writeFileSync(path.join(artifacts, 'android-wall-upload-3131-report.json'), JSON.stringify({ when: new Date().toISOString(), total: results.length, passed, results }, null, 2));
console.log(JSON.stringify({ suite: 'android-wall-upload-3131.mjs', total: results.length, passed, failed: results.filter(r => !r.pass) }, null, 2));
ws.close();
process.exit(passed === results.length ? 0 : 1);