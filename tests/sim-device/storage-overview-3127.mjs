// v3.127 存储容量总览优化回归测试。
// 覆盖：UTF-8 字节数无分配统计（与 TextEncoder 结果一致）、原生结果 60 秒缓存（切换页面不重扫）、
// 强制刷新绕过缓存、缓存结果仍按当前业务数据重算、Web 回退不写缓存、桌面异步桥调用与乱序丢弃。
// Usage: node storage-overview-3127.mjs <cdp-port> <base-url> <artifacts-dir>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const artifacts = process.argv[4] || path.join(__dirname, 'artifacts');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const errors = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail).slice(0, 500) });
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
  window.__v3127 = { calls: 0, delayMs: 30, pendingCallbacks: [] };
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; }, vibrate(){ return true; },
    scheduleReminder(){ return true; }, cancelAllReminders(){}, requestNotificationPermission(){ return true; }, testReminderNotification(){ return true; },
    updateWidget(){}, setKeepScreenOn(){}, saveFileEx(){ return true; },
    requestStorageBreakdown(requestId){
      window.__v3127.calls++;
      window.__v3127.lastReqId = String(requestId || '');
      const n = window.__v3127.calls;
      const raw = JSON.stringify({ ok:true, source:'desktop', total: ${1024 ** 3}, free: ${512 * 1024 ** 2}, truncated:false, requestId: String(requestId || ''),
        categories:[{key:'images',files:1,bytes:${1024 ** 2}},{key:'videos',files:1,bytes:${2 * 1024 ** 2}}] });
      const fire = () => { try{ window.onStorageBreakdown(raw); }catch(e){} };
      if(window.__v3127.manual){ window.__v3127.pendingCallbacks.push(fire); return; }
      setTimeout(fire, window.__v3127.delayMs);
    }
  };
` });
await send('Page.navigate', { url: base + '/?storageOverview127=' + Date.now() });
await sleep(1000);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1800);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}

/* ---------- 1. UTF-8 byte length matches TextEncoder ---------- */
const utf = await ev(`(()=>{
  try{
    const samples = ['', 'abc', '中文菜单', '🍅🥕 厨房', 'a\\u0000b', 'é€😀', '\\ud800', '\\udc00', 'x\\ud83d\\ude00y', '全角　空格', '线\\u2028分隔'];
    const enc = new TextEncoder();
    const rows = samples.map(s => ({ s: JSON.stringify(s), got: utf8ByteLength(s), want: enc.encode(s).length }));
    const big = '测试abc😀'.repeat(20000);
    const t0 = performance.now(); const n = utf8ByteLength(big); const dt = performance.now() - t0;
    return { rows, ok: rows.every(r => r.got === r.want), bigN: n, bigWant: enc.encode(big).length, dt };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
if (!utf || utf.err) ok('utf8ByteLength evaluation runs without exception', false, utf && utf.err);
else {
  ok('utf8ByteLength matches TextEncoder for ASCII/CJK/emoji/lone surrogates/control chars', utf.ok, JSON.stringify(utf.rows.filter(r => r.got !== r.want)));
  ok('utf8ByteLength handles 20k-repeat mixed string without allocation and matches byte count', utf.bigN === utf.bigWant && utf.bigWant > 200000, JSON.stringify({ got: utf.bigN, want: utf.bigWant, ms: utf.dt }));
}

/* ---------- 2. async desktop bridge + cache ---------- */
await ev(`openSettings('data'); true`);
await sleep(500);
const cached = await ev(`(async()=>{
  try{
    window.__v3127.calls = 0;
    renderStorageOverview(true);
    await new Promise(r=>setTimeout(r,140));
    const afterFirst = { calls: window.__v3127.calls, data: window.__storageOverviewData ? { source: window.__storageOverviewData.source, total: window.__storageOverviewData.total, estimated: window.__storageOverviewData.estimated } : null, cache: !!window.__storageOverviewCache };
    // 不强制刷新：应命中缓存，不再调用原生
    renderStorageOverview();
    await new Promise(r=>setTimeout(r,80));
    const afterSecond = { calls: window.__v3127.calls, data: window.__storageOverviewData ? { source: window.__storageOverviewData.source, total: window.__storageOverviewData.total } : null };
    // 业务数据变化：命中缓存仍应按当前 state 重算 appdata 记录数
    state.dishes = [{ id:'so127_d1', name:'测试菜', ingredients:[], steps:'' }];
    renderStorageOverview();
    await new Promise(r=>setTimeout(r,50));
    const appRow = document.querySelector('.storage-cap-row[data-storage-key="appdata"]');
    const afterStateChange = { calls: window.__v3127.calls, appText: appRow ? appRow.innerText.replace(/\\s+/g,' ').trim() : '' };
    // 点击刷新统计（force）：应重新请求原生
    document.querySelector('#storageOverviewRefresh').click();
    await new Promise(r=>setTimeout(r,140));
    const afterForce = { calls: window.__v3127.calls, data: window.__storageOverviewData ? { source: window.__storageOverviewData.source, total: window.__storageOverviewData.total } : null };
    return { afterFirst, afterSecond, afterStateChange, afterForce };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
if (!cached || cached.err) ok('desktop async bridge + cache evaluation runs without exception', false, cached && cached.err);
else {
  ok('desktop requestStorageBreakdown async callback drives overview data', cached.afterFirst.calls === 1 && cached.afterFirst.data && cached.afterFirst.data.source === 'desktop' && cached.afterFirst.data.estimated === false && cached.afterFirst.data.total === 1024 ** 3 && cached.afterFirst.cache === true, JSON.stringify(cached.afterFirst));
  ok('re-entering data settings within 60s reuses cache without rescanning', cached.afterSecond.calls === 1 && cached.afterSecond.data && cached.afterSecond.data.source === 'desktop' && cached.afterSecond.data.total === 1024 ** 3, JSON.stringify(cached.afterSecond));
  ok('cached native result still recomputes appdata rows from current state', cached.afterStateChange.calls === 1 && /菜品 1/.test(cached.afterStateChange.appText), JSON.stringify(cached.afterStateChange));
  ok('refresh button forces a fresh native scan', cached.afterForce.calls === 2 && cached.afterForce.data && cached.afterForce.data.source === 'desktop', JSON.stringify(cached.afterForce));
}

/* ---------- 3. out-of-order native callbacks: older slow result must be ignored ---------- */
const order = await ev(`(async()=>{
  try{
    window.__v3127.manual = true; window.__v3127.pendingCallbacks = []; window.__v3127.calls = 0;
    renderStorageOverview(true);
    await new Promise(r=>setTimeout(r,30));
    renderStorageOverview(true);
    await new Promise(r=>setTimeout(r,30));
    const fires = window.__v3127.pendingCallbacks.slice();
    const latestId = window.__v3127.lastReqId;
    // 第二次（最新）先返回 777MB 总容量，第一次（过时）后返回 111MB 总容量
    const latest = { ok:true, source:'desktop', requestId: latestId, total: 777*1024*1024, free: 700*1024*1024, truncated:false, categories:[{key:'images',files:1,bytes:5}] };
    const stale = { ok:true, source:'desktop', requestId: 'so-stale-1', total: 111*1024*1024, free: 100*1024*1024, truncated:false, categories:[{key:'images',files:9,bytes:99}] };
    window.onStorageBreakdown(JSON.stringify(latest));
    await new Promise(r=>setTimeout(r,30));
    window.onStorageBreakdown(JSON.stringify(stale));
    await new Promise(r=>setTimeout(r,30));
    const d = window.__storageOverviewData || {};
    const row = document.querySelector('.storage-cap-row[data-storage-key="images"]');
    return { fires: fires.length, latestId, total: d.total, files: (d.categories||[]).find(c=>c.key==='images')?.files, row: row ? row.innerText.replace(/\\s+/g,' ').trim() : '' };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
if (!order || order.err) ok('out-of-order callback evaluation runs without exception', false, order && order.err);
else {
  ok('stale native result (older requestId) does not overwrite latest result', order.fires === 2 && order.latestId && order.total === 777 * 1024 * 1024 && order.files === 1 && /1 个文件/.test(order.row), JSON.stringify(order));
}

/* ---------- 4. web fallback is never cached ---------- */
await ev(`delete window.AndroidBridge.requestStorageBreakdown; delete window.AndroidBridge.getStorageBreakdown; window.__storageOverviewCache = null; true`);
const web = await ev(`(async()=>{
  try{
    renderStorageOverview(true);
    await new Promise(r=>setTimeout(r,160));
    const first = window.__storageOverviewData ? { source: window.__storageOverviewData.source, estimated: window.__storageOverviewData.estimated } : null;
    const cache = window.__storageOverviewCache;
    renderStorageOverview();
    await new Promise(r=>setTimeout(r,160));
    const second = window.__storageOverviewData ? { source: window.__storageOverviewData.source, estimated: window.__storageOverviewData.estimated } : null;
    return { first, cache, second };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
if (!web || web.err) ok('web fallback cache evaluation runs without exception', false, web && web.err);
else {
  ok('web fallback result is not cached (next entry re-evaluates)', web.first && web.first.source === 'web' && web.first.estimated === true && !web.cache && web.second && web.second.source === 'web' && web.second.estimated === true, JSON.stringify(web));
}

ok('no runtime exceptions during v3.127 storage overview checks', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
await ev(`localStorage.clear()`).catch(()=>{});

fs.mkdirSync(artifacts, { recursive: true });
fs.writeFileSync(path.join(artifacts, 'storage-overview-3127-report.json'), JSON.stringify({ when: new Date().toISOString(), results }, null, 2));
console.log(JSON.stringify({ suite: 'storage-overview-3127.mjs', total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass) }, null, 2));
ws.close();
process.exit(results.every(r => r.pass) ? 0 : 1);