// v3.166 大规模性能基线：1200 菜品 / 600 库存批次 / 4000 备忘 / 20000 历史 / 400 本书。
// 目的：在 CI/nightly 固定“1000+ 菜谱 + 大列表”阈值，避免只验证 500 菜品小夹具。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const artifacts = process.argv[4] || path.join(__dirname, 'artifacts');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const errors = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail });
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
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__perf = { start: performance.now(), interactiveAt: 0, dclAt: 0, loadAt: 0 };
  document.addEventListener('DOMContentLoaded', () => {
    window.__perf.dclAt = performance.now();
    const check = () => {
      if (window.__perf.interactiveAt) return;
      const g = document.querySelector('#dishGrid');
      if (g && g.children.length > 0) window.__perf.interactiveAt = performance.now();
    };
    try { new MutationObserver(check).observe(document.documentElement, { childList: true, subtree: true }); } catch (e) {}
    check();
  });
  window.addEventListener('load', () => { window.__perf.loadAt = performance.now(); });
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; }, vibrate(){ return true; },
    scheduleReminder(){ return true; }, cancelAllReminders(){}, requestNotificationPermission(){ return true; }, testReminderNotification(){ return true; },
    updateWidget(){}, setKeepScreenOn(){}, saveFileEx(){ return true; }
  };
` });
await send('Page.navigate', { url: base + '/?perflarge=' + Date.now() });
await sleep(1200);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(2000);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  // 接受守则后 location.reload()，需等重载首屏完成且保存队列清空，避免写入夹具后的跳转触发 beforeunload flushSave 覆盖夹具。
  for (let i = 0; i < 80; i++) {
    const idle = await ev(`(()=>{ try{ const q = window.__saveQueueStats && window.__saveQueueStats(); return document.readyState==='complete' && !!window.MenuInventory && !!window.__perf && window.__perf.interactiveAt > 0 && !!q && !q.pending; }catch(e){ return false; } })()`);
    if (idle === true) break;
    await sleep(150);
  }
  await sleep(300);
}
const fx = await ev(`(()=>{
  const pad = n => String(n).padStart(4,'0');
  const cats = ['家常','汤类','主食','凉菜','烘焙','素菜'];
  const ingPool = ['番茄','鸡蛋','土豆','牛肉','青椒','洋葱','豆腐','鸡胸肉','胡萝卜','西兰花','花生','虾仁','牛奶','面粉','香菇','排骨'];
  const today = TimeUtil.today();
  const st = JSON.parse(JSON.stringify(DEF));
  st.dishes = Array.from({length:1200}, (_,i)=>({
    id:'pl_'+i, name:'大库菜品'+pad(i)+(i%9===0?' 番茄':''), cat: cats[i%cats.length], tags:['家常','快手'],
    images:[], url:'', steps:'1. 洗净切块\\n2. 下锅翻炒 5 分钟\\n3. 加盐调味出锅', video:null,
    rating:(i%5)+1, favorite:i%11===0, servings:2, defaultServings:2, cookMinutes:10+(i%60), difficulty:['easy','medium','hard'][i%3],
    cookCount:i%25, lastCookedAt:'', ingredients:Array.from({length:8},(_,j)=>({name:ingPool[(i+j)%ingPool.length], amount:(40+j*20)+'g'})),
    syncAt:0, syncDevice:''
  }));
  st.pantry = Array.from({length:600}, (_,i)=>({
    id:'plb_'+i, name:ingPool[i%ingPool.length], qty:80+(i%30)*40, unit:'g', amount:(80+(i%30)*40)+'g',
    expiry:TimeUtil.addDays(today, i<60?-1:(i%45)), price:3+(i%12), priceUnit:'斤', source:'manual', shopKey:'', loose:false,
    boughtAt:Date.now()-i*3600e3, createdAt:Date.now()-i*3600e3, updatedAt:Date.now()-i*3600e3,
    addedAt:new Date(Date.now()-i*3600e3).toISOString(), syncAt:0, syncDevice:''
  }));
  st.memos = Array.from({length:4000}, (_,i)=>({
    id:'plm_'+i, title:'大库备忘 '+i, content:'这是第 '+i+' 条备忘的内容，包含采购记录与烹饪心得。'.repeat(3),
    fileName:'', path:'', location:'', uri:'', fontSize:'normal', color:'default', pinned:i%100===0, tags:['家庭','采购'],
    syncAt:0, syncDevice:'', createdAt:Date.now()-i*60e3, updatedAt:Date.now()-i*60e3
  }));
  st.cookHistory = Array.from({length:20000}, (_,i)=>({ id:'plch_'+i, dishId:'pl_'+(i%1200), dishName:'大库菜品'+pad(i%1200), date:TimeUtil.addDays(today, -(i%365)), at:Date.now()-i*60e3, servings:2 }));
  st.books = Array.from({length:400}, (_,i)=>({
    id:'plb_'+i, name:'大库书籍 '+pad(i)+'.txt', type:'txt', size:2000+(i%500), addedAt:Date.now()-i*60e3,
    content:'第一章 这是一本用于性能测试的书籍正文。'.repeat(20), progress:0, tags:['测试']
  }));
  st.plans = {};
  for(let d=0; d<180; d++){
    const key = TimeUtil.addDays(today, d-60);
    st.plans[key] = { breakfast:[], lunch:['pl_'+((d*5)%1200)], dinner:['pl_'+((d*11)%1200),'pl_'+((d*11+1)%1200)] };
  }
  const json = JSON.stringify(st);
  localStorage.setItem('menu-app-v6', json);
  const saved = JSON.parse(localStorage.getItem('menu-app-v6') || '{}');
  return { bytes:json.length, dishes:st.dishes.length, pantry:st.pantry.length, memos:st.memos.length, cookHistory:st.cookHistory.length, books:st.books.length, storedDishes:(saved.dishes||[]).length, storedBooks:(saved.books||[]).length };
})()`);
ok('fixture 1200 dishes / 600 batches / 4000 memos / 20000 history / 400 books', fx && fx.dishes === 1200 && fx.memos === 4000 && fx.books === 400 && fx.storedDishes === 1200 && fx.storedBooks === 400, JSON.stringify(fx));
const navStart = Date.now();
await send('Page.navigate', { url: base + '/?perflarge2=' + Date.now() });
let perf = null;
for (let i = 0; i < 600; i++) {
  const p = await ev(`window.__perf ? { start: Math.round(window.__perf.start), interactiveAt: Math.round(window.__perf.interactiveAt), dclAt: Math.round(window.__perf.dclAt), loadAt: Math.round(window.__perf.loadAt), hasInv: !!window.MenuInventory, hasFocus: !!window.MenuFocus } : null`);
  if (p && p.interactiveAt > 0 && p.hasInv && p.hasFocus) { perf = p; break; }
  await sleep(25);
}
const navWall = Date.now() - navStart;
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(300);
}
const loaded = await ev(`({ dishes:state.dishes.length, memos:state.memos.length, pantry:state.pantry.length, cook:state.cookHistory.length, books:state.books.length })`);
ok('large fixture loaded after migration caps (1200 dishes / 4000 memos / 500 pantry / 400 books) and reached interactive', !!perf && loaded && loaded.dishes === 1200 && loaded.memos === 4000 && loaded.pantry === 500 && loaded.books === 400, JSON.stringify({ perf, loaded, navWall }));
const lsTime = await ev(`(()=>{ const raw=safeLS.get(KEY); const sizes=[]; for(let i=0;i<4;i++){ const t0=performance.now(); const s=migrateAndValidate(raw); sizes.push(Math.round((performance.now()-t0)*10)/10); if(!s || s.dishes.length!==1200) return { bad:true }; } return { ms:sizes, rawBytes:raw.length }; })()`);
const renderMs = await ev(`(()=>{ const out=[]; for(let i=0;i<4;i++){ const t0=performance.now(); renderDishes(); document.querySelector('#dishGrid').offsetHeight; out.push(Math.round((performance.now()-t0)*10)/10); } return { ms:out, cards:document.querySelectorAll('#dishGrid .dish').length }; })()`);
const searchMs = await ev(`(()=>{ const el=document.querySelector('#search'); const keys=['大','大库','大库菜','大库菜品0','番茄']; const each=[]; let first=0; for(const k of keys){ el.value=k; const t0=performance.now(); renderDishes(); document.querySelector('#dishGrid').offsetHeight; const dt=performance.now()-t0; if(!first) first=dt; each.push(Math.round(dt*10)/10); } el.value=''; renderDishes(); return { first:Math.round(first*10)/10, each, hits:state.dishes.filter(d=>String(d.name).includes('番茄')).length }; })()`);
const bookSearch = await ev(`(()=>{ const t0=performance.now(); const hits=(state.books||[]).filter(b=>String(b.name||'').includes('书籍 001')); return { ms:Math.round((performance.now()-t0)*10)/10, hits:hits.length, sample:(state.books||[]).slice(0,2).map(b=>b.name) }; })()`);
const switchMs = await ev(`(async()=>{ const views=['lib','plan','week','shop','memo','diary','wall','tools']; const out={}; for(const v of views){ const btn=document.querySelector('#appNav [data-view="'+v+'"]'); if(!btn){ out[v]=null; continue; } const t0=performance.now(); btn.click(); const t1=performance.now(); document.body.offsetHeight; const t2=performance.now(); await new Promise(r=>requestAnimationFrame(()=>r())); const t3=performance.now(); await new Promise(r=>setTimeout(r,100)); out[v]={ block:Math.round((t2-t0)*10)/10, sync:Math.round((t1-t0)*10)/10, layout:Math.round((t2-t1)*10)/10, raf:Math.round((t3-t0)*10)/10 }; } const mb=document.querySelector('#appNav [data-view="lib"]'); if(mb) mb.click(); await new Promise(r=>setTimeout(r,80)); return out; })()`);
await send('HeapProfiler.enable').catch(()=>{});
await send('HeapProfiler.collectGarbage').catch(()=>{});
await sleep(100);
const mem = await ev(`({ heapMB:(performance.memory && performance.memory.usedJSHeapSize)?Math.round(performance.memory.usedJSHeapSize/1048576*10)/10:-1, nodes:document.getElementsByTagName('*').length })`);
const report = { when:new Date().toISOString(), fixture:fx, coldStart:perf, navWall, loadState:lsTime, firstRender:renderMs, search:searchMs, bookSearch, switchTab:switchMs, memory:mem, errors };
fs.mkdirSync(artifacts, { recursive:true });
fs.writeFileSync(path.join(artifacts, 'perf-large-3158-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
const maxOf = a => Math.max(...a);
ok('large loadState <= 350ms', lsTime && !lsTime.bad && maxOf(lsTime.ms) <= 350, JSON.stringify(lsTime));
ok('large cold start to interactive <= 1800ms (headless)', !!perf && perf.interactiveAt <= 1800, JSON.stringify(perf));
ok('first screen dish render <= 300ms (1200 dishes)', renderMs && maxOf(renderMs.ms) <= 300, JSON.stringify(renderMs));
ok('search first <= 300ms and each keystroke <= 300ms (1200 dishes)', searchMs && searchMs.first <= 300 && maxOf(searchMs.each) <= 300, JSON.stringify(searchMs));
ok('book name filter <= 50ms (400 retained books)', bookSearch && bookSearch.ms <= 50 && bookSearch.hits >= 10, JSON.stringify(bookSearch));
ok('large tab switch main-thread cost <= 120ms each', switchMs && Object.values(switchMs).every(v => v == null || v.block <= 120), JSON.stringify(switchMs));
ok('JS heap after large fixture load <= 120MB', mem && mem.heapMB > 0 && mem.heapMB <= 120, JSON.stringify(mem));
ok('no runtime exceptions', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
console.log(JSON.stringify({ suite:'perf-large-3158.mjs', total:results.length, passed:results.filter(r=>r.pass).length, failed:results.filter(r=>!r.pass), runtimeErrors:errors }));
ws.close();
process.exit(results.every(r => r.pass) ? 0 : 1);
