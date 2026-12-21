// v3.130 成果墙/日记稳定性优化回归测试。
// 覆盖：异步桥失败立即结束（不再等 15 秒超时、不污染下一次调用）、成功回调正常返回、
// 成果墙/日记搜索 80ms 防抖（输入后不立即重建 DOM，稍后正确渲染）、筛选仍立即生效。
// Usage: node wall-optimize-3130.mjs <cdp-port> <base-url> <artifacts-dir>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const artifacts = process.argv[4] || path.join(__dirname, 'artifacts');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const errors = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail).slice(0, 600) });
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
  window.__v3130 = { wallCalls: 0, diaryCalls: 0, mode: 'fail-object' };
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; }, vibrate(){ return true; },
    scheduleReminder(){ return true; }, cancelAllReminders(){}, requestNotificationPermission(){ return true; }, testReminderNotification(){ return true; },
    updateWidget(){}, setKeepScreenOn(){}, saveFileEx(){ return true; },
    saveWallPhoto(data){
      window.__v3130.wallCalls++;
      const m = window.__v3130.mode;
      if(m === 'fail-object') return Promise.resolve({ ok:false, error:'未知桌面桥接操作: save-wall-photo' });
      if(m === 'fail-null') return Promise.resolve(null);
      if(m === 'fail-throw') return Promise.reject(new Error('ipc failed'));
      if(m === 'sync-throw') throw new Error('bridge exploded');
      if(m === 'ok'){ setTimeout(()=>{ try{ window.onNativeWallPhoto('http://127.0.0.1/media/images/wall_3130.jpg'); }catch(e){} }, 10); return Promise.resolve(true); }
      return undefined;
    },
    saveDiaryPhoto(data){
      window.__v3130.diaryCalls++;
      const m = window.__v3130.mode;
      if(m === 'ok'){ setTimeout(()=>{ try{ window.onNativeDiaryPhoto('http://127.0.0.1/media/images/diary_3130.jpg'); }catch(e){} }, 10); return Promise.resolve(true); }
      return Promise.resolve({ ok:false, error:'save-diary-photo failed' });
    }
  };
` });
await send('Page.navigate', { url: base + '/?wallOptimize130=' + Date.now() });
await sleep(1000);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1800);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}

/* ---------- 1. async bridge fail-fast (wall) ---------- */
// 慢速 CI 机器上 wait for wall-module alias rather than relying on fixed sleep only
for (let i = 0; i < 40; i++) {
  if (await ev(`typeof window.mmWallPhoto === 'function' && typeof window.mmRenderWall === 'function'`)) break;
  await sleep(150);
}
const wallFail = await ev(`(async()=>{
  try{
    const out = {};
    for(const mode of ['fail-object','fail-null','fail-throw','sync-throw']){
      window.__v3130.mode = mode;
      const t0 = performance.now();
      const url = await window.mmWallPhoto('data:image/jpeg;base64,/9j/4AAQ');
      out[mode] = { url:String(url), ms:Math.round(performance.now() - t0) };
    }
    window.__v3130.mode = 'ok';
    const t1 = performance.now();
    const okUrl = await window.mmWallPhoto('data:image/jpeg;base64,/9j/4AAQ');
    out.ok = { url:String(okUrl), ms:Math.round(performance.now() - t1) };
    out.calls = window.__v3130.wallCalls;
    return out;
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
ok('v3.130 wall photo bridge eval runs', wallFail && !wallFail.err, wallFail && wallFail.err);
if (wallFail && !wallFail.err) {
  const modes = ['fail-object', 'fail-null', 'fail-throw', 'sync-throw'];
  const fast = modes.every(m => wallFail[m] && wallFail[m].url === '' && wallFail[m].ms < 300);
  ok('v3.130 wall photo async failure resolves empty immediately (<300ms, no 15s timeout)', fast, JSON.stringify(modes.map(m => [m, wallFail[m]])));
  ok('v3.130 wall photo success callback still returns saved url', wallFail.ok && /\/media\/images\/wall_3130\.jpg$/.test(wallFail.ok.url) && wallFail.ok.ms < 500, JSON.stringify(wallFail.ok));
  ok('v3.130 failed attempts do not poison ignore-window for next upload', wallFail.ok && wallFail.ok.ms < 500 && wallFail.calls === 5, JSON.stringify({ calls: wallFail.calls }));
}

/* ---------- 2. async bridge fail-fast (diary) + success ---------- */
const diaryFail = await ev(`(async()=>{
  try{
    window.__v3130.mode = 'fail-object';
    const t0 = performance.now();
    const bad = await window.mmDiaryPhoto('data:image/jpeg;base64,/9j/4AAQ');
    const badMs = Math.round(performance.now() - t0);
    window.__v3130.mode = 'ok';
    const t1 = performance.now();
    const good = await window.mmDiaryPhoto('data:image/jpeg;base64,/9j/4AAQ');
    return { bad:String(bad), badMs, good:String(good), goodMs:Math.round(performance.now() - t1), calls:window.__v3130.diaryCalls };
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
ok('v3.130 diary photo async failure resolves empty immediately (<300ms)', diaryFail && !diaryFail.err && diaryFail.bad === '' && diaryFail.badMs < 300, JSON.stringify(diaryFail));
ok('v3.130 diary photo success callback still returns saved url', diaryFail && !diaryFail.err && /\/media\/images\/diary_3130\.jpg$/.test(diaryFail.good) && diaryFail.goodMs < 500, JSON.stringify(diaryFail && { good: diaryFail.good, goodMs: diaryFail.goodMs }));

/* ---------- 3. wall search debounce + filter immediate ---------- */
await ev(`(()=>{
  state.wallImages = [{ id:'w1', url:'http://127.0.0.1/media/images/wall_a.jpg', name:'成就旧图', caption:'', date:'2026-12-20' }];
  state.diary = [];
  document.querySelector('[data-view="wall"]').click();
  window.mmRenderWall();
  return true;
})()`);
await sleep(120);
const wallDebounce = await ev(`(async()=>{
  try{
    const tiles0 = document.querySelectorAll('#wallGrid .wall-tile').length;
    const s = document.querySelector('#wallSearch');
    s.value = '不存在的关键词';
    s.dispatchEvent(new Event('input', { bubbles:true }));
    const immediateTiles = document.querySelectorAll('#wallGrid .wall-tile').length;
    await new Promise(r=>setTimeout(r, 20));
    const at20ms = document.querySelectorAll('#wallGrid .wall-tile').length;
    await new Promise(r=>setTimeout(r, 140));
    const afterTiles = document.querySelectorAll('#wallGrid .wall-tile').length;
    const afterText = document.querySelector('#wallGrid').innerText || '';
    s.value = '';
    s.dispatchEvent(new Event('input', { bubbles:true }));
    await new Promise(r=>setTimeout(r, 140));
    const restoredTiles = document.querySelectorAll('#wallGrid .wall-tile').length;
    const f = document.querySelector('#wallFilter');
    f.value = 'diary'; f.dispatchEvent(new Event('change', { bubbles:true }));
    const filterImmediate = document.querySelectorAll('#wallGrid .wall-tile').length;
    f.value = 'all'; f.dispatchEvent(new Event('change', { bubbles:true }));
    return { tiles0, immediateTiles, at20ms, afterTiles, hasEmptyHint:/没有照片/.test(afterText), restoredTiles, filterImmediate };
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
ok('v3.130 wall search debounced (DOM not rebuilt synchronously on input)', wallDebounce && !wallDebounce.err && wallDebounce.tiles0 === 1 && wallDebounce.immediateTiles === 1 && wallDebounce.at20ms === 1, JSON.stringify(wallDebounce));
ok('v3.130 wall search renders filtered empty state after debounce and restores', wallDebounce && !wallDebounce.err && wallDebounce.afterTiles === 0 && wallDebounce.hasEmptyHint === true && wallDebounce.restoredTiles === 1, JSON.stringify(wallDebounce));
ok('v3.130 wall filter dropdown remains immediate', wallDebounce && !wallDebounce.err && wallDebounce.filterImmediate === 0, JSON.stringify(wallDebounce && { filterImmediate: wallDebounce.filterImmediate }));

/* ---------- 4. diary search debounce ---------- */
await ev(`(()=>{
  state.diary = [{ id:'d1', date:'2026-12-20', title:'红烧肉日记', dishName:'红烧肉', cookTime:30, rating:0, content:'', photos:[], createdAt:Date.now(), updatedAt:Date.now() }];
  document.querySelector('[data-view="diary"]').click();
  window.mmRenderDiary();
  return true;
})()`);
await sleep(120);
const diaryDebounce = await ev(`(async()=>{
  try{
    const cards0 = document.querySelectorAll('#diaryList .diary-card').length;
    const s = document.querySelector('#diarySearch');
    s.value = '不存在';
    s.dispatchEvent(new Event('input', { bubbles:true }));
    const immediate = document.querySelectorAll('#diaryList .diary-card').length;
    await new Promise(r=>setTimeout(r, 20));
    const at20ms = document.querySelectorAll('#diaryList .diary-card').length;
    await new Promise(r=>setTimeout(r, 140));
    const after = document.querySelectorAll('#diaryList .diary-card').length;
    const afterText = document.querySelector('#diaryList').innerText || '';
    s.value = '';
    s.dispatchEvent(new Event('input', { bubbles:true }));
    await new Promise(r=>setTimeout(r, 140));
    return { cards0, immediate, at20ms, after, hasEmptyHint:/没有匹配的日记/.test(afterText), restored:document.querySelectorAll('#diaryList .diary-card').length };
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
ok('v3.130 diary search debounced (not rebuilt synchronously, updates after ~80ms)', diaryDebounce && !diaryDebounce.err && diaryDebounce.cards0 === 1 && diaryDebounce.immediate === 1 && diaryDebounce.at20ms === 1 && diaryDebounce.after === 0 && diaryDebounce.hasEmptyHint === true && diaryDebounce.restored === 1, JSON.stringify(diaryDebounce));

ok('v3.130 no runtime exceptions during wall/diary optimization checks', errors.filter(e => !/mojo|net::ERR|ERR_/i.test(String(e))).length === 0, JSON.stringify(errors.slice(0, 3)));
fs.mkdirSync(artifacts, { recursive: true });
const passed = results.filter(r => r.pass).length;
fs.writeFileSync(path.join(artifacts, 'wall-optimize-3130-report.json'), JSON.stringify({ when: new Date().toISOString(), total: results.length, passed, results }, null, 2));
console.log(JSON.stringify({ suite: 'wall-optimize-3130.mjs', total: results.length, passed, failed: results.filter(r => !r.pass) }, null, 2));
ws.close();
process.exit(passed === results.length ? 0 : 1);