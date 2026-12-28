// v3.124 性能专项：可复现的性能基线 + 预算回归。
// 夹具：500 菜品（含 8 种食材/步骤/标签）、300 批次（含过期/临期）、2000 备忘、10000 条原始做饭历史、
//       120 天计划、600 条账本、300 条库存流水。
// 指标：loadState 纯函数耗时、冷启动到首屏可交互、菜品库首屏渲染、搜索首次结果/连续键入、
//       切页耗时、单次保存耗时、JS 堆占用。
// Usage: node perf-3124.mjs <cdp-port> <base-url> <artifacts-dir>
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
await send('Page.navigate', { url: base + '/?perf=' + Date.now() });
await sleep(1200);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(2000);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  // 接受守则会触发 location.reload()；必须等重载后的首屏初始化完成且保存队列清空，
  // 否则写入夹具后立即跳转会触发 beforeunload flushSave，把默认内存状态覆盖回 localStorage（偶发冷启动夹具丢失）。
  for (let i = 0; i < 80; i++) {
    const idle = await ev(`(()=>{ try{ const q = window.__saveQueueStats && window.__saveQueueStats(); return document.readyState==='complete' && !!window.MenuInventory && !!window.__perf && window.__perf.interactiveAt > 0 && !!q && !q.pending; }catch(e){ return false; } })()`);
    if (idle === true) break;
    await sleep(150);
  }
  await sleep(300);
}

/* ---------- 0. fixture ---------- */
const fx = await ev(`(()=>{
  const pad = n => String(n).padStart(4,'0');
  const cats = ['家常','汤类','主食','凉菜','烘焙','素菜'];
  const ingPool = ['番茄','鸡蛋','土豆','牛肉','青椒','洋葱','豆腐','鸡胸肉','胡萝卜','西兰花','花生','虾仁','牛奶','面粉','香菇','排骨'];
  const today = TimeUtil.today();
  const st = JSON.parse(JSON.stringify(DEF));
  st.dishes = Array.from({length:500}, (_,i)=>({
    id:'pd_'+i, name:'测试菜品'+pad(i)+(i%7===0?' 番茄':''),
    cat: cats[i%cats.length], tags:['家常','快手','下饭'].slice(0, (i%3)+1),
    images:[], url:'', steps:'1. 洗净切块\\n2. 下锅翻炒 5 分钟\\n3. 加盐调味出锅', video:null,
    rating: (i%5)+1, favorite: i%9===0, servings:2, defaultServings:2, cookMinutes: 10+(i%50), difficulty:['easy','medium','hard'][i%3],
    cookCount: i%20, lastCookedAt:'', ingredients: Array.from({length:8},(_,j)=>({ name: ingPool[(i+j)%ingPool.length], amount:(50+(j*25))+'g' })),
    syncAt:0, syncDevice:''
  }));
  // 修正 name 字段（上面对象字面量里重复键只保留最后一个）
  st.dishes.forEach((d,i)=>{ d.name = '测试菜品'+pad(i)+(i%7===0?' 番茄':''); });
  st.pantry = Array.from({length:300}, (_,i)=>({
    id:'pb_'+i, name: ingPool[i%ingPool.length], qty:100+(i%20)*50, unit:'g', amount:(100+(i%20)*50)+'g',
    expiry: TimeUtil.addDays(today, i<40 ? -2 : (i<70 ? 1 : (i%30))), price: 3+(i%10), priceUnit:'斤',
    source:'manual', shopKey:'', loose:false, boughtAt: Date.now()-i*3600e3, createdAt: Date.now()-i*3600e3, updatedAt: Date.now()-i*3600e3,
    addedAt: new Date(Date.now()-i*3600e3).toISOString(), syncAt:0, syncDevice:''
  }));
  st.memos = Array.from({length:2000}, (_,i)=>({
    id:'pm_'+i, title:'备忘标题 '+i, content:'这是第 '+i+' 条备忘的内容，包含一些采购记录与烹饪心得。'.repeat(4),
    fileName:'', path:'', location:'', uri:'', fontSize:'normal', color:'default', pinned:i%50===0, tags:['家庭','采购'],
    syncAt:0, syncDevice:'', createdAt: Date.now()-i*60e3, updatedAt: Date.now()-i*60e3
  }));
  st.cookHistory = Array.from({length:10000}, (_,i)=>({
    id:'pch_'+i, dishId:'pd_'+(i%500), dishName:'测试菜品'+pad(i%500), date:TimeUtil.addDays(today, -(i%365)),
    at: Date.now()-i*60e3, servings:2
  }));
  st.plans = {};
  for(let d=0; d<120; d++){
    const key = TimeUtil.addDays(today, d-30);
    st.plans[key] = { breakfast:[], lunch:['pd_'+((d*3)%500)], dinner:['pd_'+((d*7)%500),'pd_'+((d*7+1)%500)] };
  }
  st.expenses = Array.from({length:600}, (_,i)=>({
    id:'pexp_'+i, date:TimeUtil.addDays(today, -(i%180)), amount: 20+(i%80), category:'食材', note:'采购', createdAt: Date.now()-i*3600e3
  }));
  st.pantryLog = Array.from({length:300}, (_,i)=>({
    id:'plog_'+i, type: i%2?'in':'consume', name: ingPool[i%ingPool.length], qty: 50, unit:'g', dishId:'pd_'+(i%500),
    date:TimeUtil.addDays(today, -(i%60)), at: Date.now()-i*3600e3, cost: i%2 ? 5 : 0, batchId:'pb_'+(i%300)
  }));
  const json = JSON.stringify(st);
  localStorage.setItem('menu-app-v6', json);
  const saved = JSON.parse(localStorage.getItem('menu-app-v6') || '{}');
  return { bytes: json.length, dishes: st.dishes.length, memos: st.memos.length, rawCookHistory: st.cookHistory.length, storedDishes: (saved.dishes||[]).length, storedMemos: (saved.memos||[]).length };
})()`);
ok('fixture written to localStorage (500 dishes / 300 batches / 2000 memos / 10000 cookHistory)', fx && fx.dishes === 500 && fx.memos === 2000 && fx.rawCookHistory === 10000 && fx.storedDishes === 500 && fx.storedMemos === 2000, JSON.stringify(fx));

/* ---------- 1. cold start ---------- */
const navStart = Date.now();
await send('Page.navigate', { url: base + '/?perf2=' + Date.now() });
let perf = null;
for (let i = 0; i < 400; i++) {
  const p = await ev(`window.__perf ? { start: Math.round(window.__perf.start), interactiveAt: Math.round(window.__perf.interactiveAt), dclAt: Math.round(window.__perf.dclAt), loadAt: Math.round(window.__perf.loadAt), hasInv: !!window.MenuInventory, hasFocus: !!window.MenuFocus } : null`);
  if (p && p.interactiveAt > 0 && p.hasInv && p.hasFocus) { perf = p; break; }
  await sleep(25);
}
const navWall = Date.now() - navStart;
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(300);
}
const loaded = await ev(`({ dishes: state.dishes.length, memos: state.memos.length, pantry: state.pantry.length, cook: state.cookHistory.length, plans: Object.keys(state.plans).length, exp: state.expenses.length })`);
ok('cold start reached interactive first screen with fixture intact', !!perf && loaded && loaded.dishes === 500 && loaded.memos === 2000 && loaded.pantry === 300 && loaded.plans >= 100, JSON.stringify({ perf, loaded, navWall }));

/* ---------- 2. loadState pure ---------- */
const lsTime = await ev(`(()=>{ const raw = safeLS.get(KEY); const sizes=[]; for(let i=0;i<5;i++){ const t0=performance.now(); const s=migrateAndValidate(raw); sizes.push(Math.round((performance.now()-t0)*10)/10); if(!s || s.dishes.length!==500) return { bad:true }; } return { ms: sizes, rawBytes: raw.length }; })()`);

/* ---------- 3. first screen render ---------- */
const renderMs = await ev(`(()=>{ const out=[]; for(let i=0;i<5;i++){ const t0=performance.now(); renderDishes(); document.querySelector('#dishGrid').offsetHeight; out.push(Math.round((performance.now()-t0)*10)/10); } return { ms: out, cards: document.querySelectorAll('#dishGrid .dish').length }; })()`);

/* ---------- 4. search ---------- */
const searchMs = await ev(`(()=>{ const el=document.querySelector('#search'); const keys=['番','番茄','番茄炒','番茄炒蛋']; const each=[]; let first=0; for(const k of keys){ el.value = k; const t0=performance.now(); renderDishes(); document.querySelector('#dishGrid').offsetHeight; const dt=performance.now()-t0; if(!first) first=dt; each.push(Math.round(dt*10)/10); } el.value=''; renderDishes(); return { first: Math.round(first*10)/10, each, hits: state.dishes.filter(d=>d.name.includes('番茄')).length }; })()`);

/* ---------- 5. tab switches ---------- */
// 指标 = 点击处理 JS + 强制样式/布局（主线程阻塞时间）；另记录一帧后的绘制等待 raf 供参考。
// 每个页面切完停 120ms，贴近真人操作节奏，也避免把浏览器帧调度延迟算进 app 耗时。
const switchMs = await ev(`(async()=>{ const views=['lib','plan','week','shop','memo','diary','wall','tools']; const out={}; for(const v of views){ const btn=document.querySelector('#appNav [data-view="'+v+'"]'); if(!btn){ out[v]=null; continue; } const t0=performance.now(); btn.click(); const t1=performance.now(); document.body.offsetHeight; const t2=performance.now(); await new Promise(r=>requestAnimationFrame(()=>r())); const t3=performance.now(); await new Promise(r=>setTimeout(r,120)); out[v]={ block: Math.round((t2-t0)*10)/10, sync: Math.round((t1-t0)*10)/10, layout: Math.round((t2-t1)*10)/10, raf: Math.round((t3-t0)*10)/10 }; } const mb=document.querySelector('#appNav [data-view="lib"]'); if(mb) mb.click(); await new Promise(r=>setTimeout(r,80)); return out; })()`);

/* ---------- 6. save ---------- */
const saveMs = await ev(`(()=>{ const out=[]; const before = JSON.stringify(state).length; for(let i=0;i<3;i++){ state.memos[0].content = '热' + i + state.memos[0].content.slice(2); save(); saveNow(); } for(let i=0;i<20;i++){ state.memos[0].content = '改' + i + state.memos[0].content.slice(2); save(); const t0=performance.now(); saveNow(); out.push(Math.round((performance.now()-t0)*100)/100); } const avg = Math.round(out.reduce((a,b)=>a+b,0)/out.length*100)/100; out.sort((a,b)=>a-b); return { avg, max: out[out.length-1], median: out[Math.floor(out.length/2)], bytes: before, writes: saveWriteCount }; })()`);

/* ---------- 6b. save breakdown ---------- */
const saveBreak = await ev(`(()=>{ const out=[]; for(let i=0;i<8;i++){ state.memos[0].content='拆'+i+state.memos[0].content.slice(2); const t0=performance.now(); prunePlans(); const t1=performance.now(); try{ if(typeof window.trackSyncChanges==='function') window.trackSyncChanges(); }catch(e){} const t2=performance.now(); const payload=compactStateForStorage(state); const t3=performance.now(); const json=JSON.stringify(payload); const t4=performance.now(); safeLS.set(KEY,json); const t5=performance.now(); out.push({ prune: Math.round((t1-t0)*100)/100, track: Math.round((t2-t1)*100)/100, compact: Math.round((t3-t2)*100)/100, stringify: Math.round((t4-t3)*100)/100, set: Math.round((t5-t4)*100)/100, bytes: json.length }); } return out; })()`);

/* ---------- 6c. size probe (compaction potential) ---------- */
const sizeProbe = await ev(`(()=>{ const parts={}; Object.keys(state).forEach(k=>{ parts[k]=JSON.stringify(state[k]).length; });
  const drop = (o, keys)=>{ const c=Object.assign({},o); keys.forEach(k=>{ const v=c[k]; if(v===''||v===0||v===false||v===null||(Array.isArray(v)&&v.length===0)) delete c[k]; }); return c; };
  const dk=['images','url','video','lastCookedAt','syncAt','syncDevice','favorite','rating','cookCount','cookMinutes','difficulty'];
  const cDishes = state.dishes.map(d=>drop(d,dk));
  const mk=['fileName','path','location','uri','fontSize','color','pinned','tags','syncAt','syncDevice','content'];
  const cMemos = state.memos.map(m=>drop(m,mk));
  const full=JSON.stringify(state).length;
  const cj = JSON.stringify(compactStateForStorage(state));
  const cparts={}; const cobj=JSON.parse(cj); Object.keys(cobj).forEach(k=>{ cparts[k]=JSON.stringify(cobj[k]).length; });
  return { full, saved: cj.length, savedRatio: Math.round(cj.length/full*1000)/10, parts: Object.fromEntries(Object.entries(cparts).sort((a,b)=>b[1]-a[1])) };
})()`);

/* ---------- 6d. sustained save x6000 + heap growth ---------- */
await send('HeapProfiler.enable').catch(()=>{});
await send('HeapProfiler.collectGarbage').catch(()=>{});
await sleep(100);
const heapBefore = await ev(`(performance.memory && performance.memory.usedJSHeapSize) ? Math.round(performance.memory.usedJSHeapSize/1048576*10)/10 : -1`);
const save6000 = await ev(`(()=>{ const base = state.memos[0].content; const tAll=performance.now(); let max=0; let sum=0; for(let i=0;i<6000;i++){ state.memos[0].content = '批'+(i%100)+base.slice(3); const t0=performance.now(); save(); saveNow(); const dt=performance.now()-t0; sum+=dt; if(dt>max) max=dt; } const total=performance.now()-tAll; return { totalMs: Math.round(total), avgMs: Math.round(sum/6000*100)/100, maxMs: Math.round(max*100)/100, bytes: JSON.stringify(state).length }; })()`);
await send('HeapProfiler.collectGarbage').catch(()=>{});
await sleep(120);
const heapAfter = await ev(`(performance.memory && performance.memory.usedJSHeapSize) ? Math.round(performance.memory.usedJSHeapSize/1048576*10)/10 : -1`);
const memGrowth = { beforeMB: heapBefore, afterMB: heapAfter, deltaMB: (heapBefore > 0 && heapAfter > 0) ? Math.round((heapAfter - heapBefore)*10)/10 : -1 };

/* ---------- 7. memory ---------- */
await send('HeapProfiler.enable').catch(()=>{});
await send('HeapProfiler.collectGarbage').catch(()=>{});
await sleep(150);
const mem = await ev(`({ heapMB: (performance.memory && performance.memory.usedJSHeapSize) ? Math.round(performance.memory.usedJSHeapSize/1048576*10)/10 : -1, nodes: document.getElementsByTagName('*').length })`);

const report = { when: new Date().toISOString(), fixture: fx, coldStart: perf, navWall, loadState: lsTime, firstRender: renderMs, search: searchMs, switchTab: switchMs, save: saveMs, saveBreakdown: saveBreak, sizeProbe, memory: mem, save6000, memGrowth, errors };
fs.mkdirSync(artifacts, { recursive: true });
fs.writeFileSync(path.join(artifacts, 'perf-3124-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));

/* ---------- assertions (ROADMAP v3.123 budgets) ---------- */
const maxOf = a => Math.max(...a);
ok('loadState <= 150ms (500 dishes / 300 batches / 2000 memos / 10000 history)'.replace(' / ', '/'), lsTime && !lsTime.bad && maxOf(lsTime.ms) <= 150, JSON.stringify(lsTime));
ok('cold start to interactive <= 1200ms (headless)', !!perf && perf.interactiveAt <= 1200, JSON.stringify({ interactiveAt: perf && perf.interactiveAt }));
ok('first screen dish render <= 200ms', renderMs && maxOf(renderMs.ms) <= 200, JSON.stringify(renderMs));
ok('search first result <= 120ms and each keystroke <= 120ms', searchMs && searchMs.first <= 120 && maxOf(searchMs.each) <= 120, JSON.stringify(searchMs));
// 500 菜品/300 库存批次夹具下购物页已做聚合查找、批量渲染裁剪与 content-visibility 优化，实测约 36ms；恢复 100ms 硬阈值
ok('tab switch main-thread cost (JS+layout) each <= 100ms', switchMs && Object.values(switchMs).every(v => v == null || v.block <= 100), JSON.stringify(switchMs));
ok('single save <= 18ms average (after JIT warmup)', saveMs && saveMs.avg <= 18, JSON.stringify(saveMs));
ok('JS heap after load <= 60MB', mem && mem.heapMB > 0 && mem.heapMB <= 60, JSON.stringify(mem));
ok('6000 sustained saves total <= 120000ms and avg <= 20ms', save6000 && save6000.totalMs <= 120000 && save6000.avgMs <= 20, JSON.stringify(save6000));
ok('JS heap growth after 6000 saves <= 30MB', memGrowth && memGrowth.deltaMB >= -5 && memGrowth.deltaMB <= 30, JSON.stringify(memGrowth));
ok('no runtime exceptions', errors.length === 0, JSON.stringify(errors.slice(0, 3)));

console.log(JSON.stringify({ suite: 'perf-3124.mjs', total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass), runtimeErrors: errors }));
ws.close();
process.exit(results.every(r => r.pass) ? 0 : 1);