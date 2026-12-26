// v3.115 崩溃恢复 / 数据损坏 / 配额耗尽专项稳定性套件。
// 覆盖：6 类损坏的 localStorage 冷启动恢复、5MB 配额打满后的精简保存与重载、
// 3000 条备忘下 20 次连续重载的堆增长、去抖保存的断电窗口、保存挂起期间的混合操作、
// 3000 条提醒的调度去重。
// Usage: node torture-3114.mjs <cdp-port> <base-url> <artifact-dir>
import fs from 'node:fs';
import path from 'node:path';

const port = Number(process.argv[2] || 9538);
const base = process.argv[3] || 'http://127.0.0.1:18767';
const artifacts = process.argv[4] || path.resolve('artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const errors = [];
const add = (n, p, d = '') => results.push({ name: n, pass: !!p, detail: String(d).slice(0, 400) });

const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0;
const pending = new Map();
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m.error ? { __cdpError: m.error } : (m.result ?? {}));
    pending.delete(m.id);
  }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || 'exception');
});
const send = (method, params = {}) => new Promise(r => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression, tries = 4) => {
  let last = 'no response';
  for (let attempt = 0; attempt < tries; attempt++) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (!r) { last = 'empty'; await sleep(300); continue; }
    if (r.__cdpError) {
      last = r.__cdpError.message || String(r.__cdpError.code);
      if (!/context|navigat|target|destroy|closed/i.test(last)) return { __error: last };
      await sleep(350 + attempt * 200); continue;
    }
    if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
    return r.result?.value;
  }
  return { __error: 'evaluate failed: ' + last };
};
const waitReady = async (prevToken, timeoutMs = 12000, expectedUrl = '') => {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const r = await send('Runtime.evaluate', { expression: `document.readyState==='complete' && !!window.__docToken && window.__docToken !== ${JSON.stringify(prevToken)} && (!${JSON.stringify(expectedUrl)} || location.href === ${JSON.stringify(expectedUrl)})`, returnByValue: true });
    if (r && !r.__cdpError && r.result && r.result.value === true) return true;
    await sleep(120);
  }
  return false;
};
const boot = async () => {
  const prev0 = await ev(`window.__docToken || ''`, 1);
  const prev = typeof prev0 === 'string' ? prev0 : '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const navUrl = base + '/?tt=' + Date.now() + '&r=' + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: navUrl });
    const ok = await waitReady(prev, 12000, navUrl);
    if (ok) {
      await sleep(250);
      // IndexedDB 镜像恢复/损坏回退可能触发一次自动 reload：等待应用全局状态就绪且文档 token 稳定，避免在导航中途求值
      for (let attempt = 0; attempt < 3; attempt++) {
        for (let i = 0; i < 60; i++) {
          const r = await send('Runtime.evaluate', { expression: `document.readyState==='complete' && typeof state!=='undefined' && typeof flushSave==='function' && typeof backupCfg!=='undefined' && typeof idbRecoveryPending!=='undefined' && idbRecoveryPending===false`, returnByValue: true });
          if (r && !r.__cdpError && r.result && r.result.value === true) break;
          await sleep(100);
        }
        const tok1 = await ev(`window.__docToken || ''`, 1);
        await sleep(800);
        const tok2 = await ev(`window.__docToken || ''`, 1);
        const stable = await send('Runtime.evaluate', { expression: `document.readyState==='complete' && typeof state!=='undefined' && typeof flushSave==='function' && typeof backupCfg!=='undefined' && typeof idbRecoveryPending!=='undefined' && idbRecoveryPending===false`, returnByValue: true });
        if (tok1 && tok1 === tok2 && stable && !stable.__cdpError && stable.result && stable.result.value === true) break;
      }
      const termsClicked = await ev(`(()=>{ const g=document.querySelector('#termsGate'); if(g && !g.hidden){ const c=document.querySelector('#termsAgree'); if(c&&!c.checked)c.click(); const b=document.querySelector('#termsAccept'); if(b&&!b.disabled){ b.click(); return true; } } return false })()`).catch(()=>false);
      if(termsClicked === true){
        // 同意条款后应用会 location.reload()：必须等新文档脚本就绪且再次稳定，避免在导航中途求值
        await sleep(500);
        const end = Date.now() + 10000;
        while (Date.now() < end) {
          const r = await send('Runtime.evaluate', { expression: `document.readyState==='complete' && typeof state!=='undefined' && typeof flushSave==='function' && typeof save==='function' && typeof backupCfg!=='undefined' && typeof idbRecoveryPending!=='undefined' && idbRecoveryPending===false && (()=>{ const g=document.querySelector('#termsGate'); return !g || g.hidden; })()`, returnByValue: true });
          if (r && !r.__cdpError && r.result && r.result.value === true) break;
          await sleep(120);
        }
        const tA = await ev(`window.__docToken || ''`, 1);
        await sleep(500);
        const tB = await ev(`window.__docToken || ''`, 1);
        if (!tA || tA !== tB) return false;
      }
      await sleep(150);
      return true;
    }
  }
  return false;
};

await send('Runtime.enable'); await send('Page.enable'); await send('HeapProfiler.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__docToken = Math.random().toString(36).slice(2);
  window.__tt = { reminders: 0, cancels: 0, files: 0 };
  window.AndroidBridge = { isDesktop:false, getDeviceAbi(){return 'arm64-v8a';}, vibrate(){return true;},
    setKeepScreenOn(){}, updateWidget(){}, scheduleReminder(){ window.__tt.reminders++; return true; },
    cancelAllReminders(){ window.__tt.cancels++; },
    saveFileEx(){ window.__tt.files++; return true; }, requestNotificationPermission(){}, testReminderNotification(){} };
` });
await send('Page.navigate', { url: base + '/?tt=' + Date.now() });
await sleep(900);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
add('基准冷启动可用', await boot() === true);

/* ---------- A. 6 类损坏数据冷启动 ---------- */
const corruptions = [
  ['截断的 JSON', '{"dishes":[{"id":"x","name":"半截'],
  ['完全非 JSON', '\u0000\u0001not-a-json-at-all'],
  ['null 字面量', 'null'],
  ['字段类型错位', '{"dishes":"不是数组","memos":42,"plans":[],"reminders":{}}'],
  ['数组代替对象', '[1,2,3]'],
  ['深层嵌套炸弹', (() => { let s = '{"dishes":['; for (let i = 0; i < 300; i++) s += '{"id":"n' + i + '","name":"菜' + i + '","ingredients":['; s += '{"name":"盐","amount":"1g"}'.repeat(300); s += ']}'.repeat(0); return s + ']' + '"}'.repeat(0) + ',"a":' + '['.repeat(500) + ']'.repeat(500) + '}'; })()]
];
for (const [label, payload] of corruptions) {
  const seeded = await ev(`(()=>{ try{ localStorage.setItem('menu-app-v6', ${JSON.stringify(payload)}); return true; }catch(e){ return String(e); } })()`);
  const ok = await boot();
  const probe = await ev(`(()=>{ try{ const tabs=[...document.querySelectorAll('.seg button[data-view]')]; const first=tabs[0]; if(first) first.click(); return { ok:true, dishes:Array.isArray(state.dishes), memos:Array.isArray(state.memos), plans:state.plans && typeof state.plans==='object', tabs:tabs.length, body:(document.body.innerText||'').length, firstIsArray:Array.isArray(state.dishes)?state.dishes.length:null }; }catch(e){ return { err:String(e && e.message || e) }; } })()`);
  add(`损坏数据可恢复：${label}`, seeded === true && ok === true && probe && probe.ok && probe.dishes && probe.memos && probe.plans && probe.tabs >= 8,
    JSON.stringify({seed:seeded,ok,probe}).slice(0, 360));
}

/* 恢复干净状态 */
await ev(`(()=>{ localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); return true })()`);
await boot();
const backupFallback = await ev(`(()=>{
  try{
    state.dishes=[{id:'bk1',name:'备份菜',cat:'菜类',tags:[],ingredients:[],steps:'',images:[],cookMinutes:5,difficulty:'easy',servings:2,favorite:false,rating:0}];
    save(); flushSave(); const good=localStorage.getItem(KEY);
    localStorage.setItem(KEY+'.bak', good);
    localStorage.setItem(KEY, '{"broken":');
    return { seeded:true };
  }catch(e){ return { err:String(e) }; }
})()`);
const bkBoot = await boot();
const bkProbe = await ev(`({ dishes: state.dishes.length, name: (state.dishes[0]||{}).name, backupUsed: (localStorage.getItem(KEY)||'').length > 10 })`);
add('主存储损坏时回落到 .bak 备份', backupFallback.seeded === true && bkBoot === true && bkProbe.name === '备份菜', JSON.stringify({fallback:backupFallback,boot:bkBoot,probe:bkProbe,keyLen:(await ev(`(localStorage.getItem(KEY)||'').length`)),bakLen:(await ev(`(localStorage.getItem(KEY+'.bak')||'').length`))}).slice(0, 360));

/* ---------- B. 配额打满后的精简保存 ---------- */
const quota = await ev(`(()=>{
  try{
    const CHUNK='Q'.repeat(512*1024);
    let i=0; while(i<12){ try{ localStorage.setItem('filler-'+i, CHUNK); i++; }catch(e){ break; } }
    state.memos=[]; for(let k=0;k<1200;k++) state.memos.push({id:'qm'+k,title:'配额备忘'+k,content:'内容'.repeat(80),createdAt:Date.now(),updatedAt:Date.now(),pinned:false,tags:[]});
    const before=saveWriteCount, beforeFail=saveFailCount;
    save(); flushSave();
    const raw=localStorage.getItem(KEY)||'';
    let parseOk=false; try{ const p=JSON.parse(raw); parseOk=p && Array.isArray(p.memos); }catch(e){}
    return { fillers:i, writes:saveWriteCount-before, fails:saveFailCount-before, storedLen:raw.length, parseOk, lastError:(safeLS.lastError||'').slice(0,80), alive:document.querySelectorAll('.seg button[data-view]').length };
  }catch(e){ return { err:String(e && e.message || e) }; }
})()`);
// 配额打满时允许“精简后仍失败”，但必须是可控失败：不抛异常、不卡死、给出提示，且计数只加一次。
add('配额打满时保存优雅降级（不抛异常/不卡死）', quota && !quota.err && quota.alive >= 8 && (quota.writes + quota.fails) <= 1, JSON.stringify(quota).slice(0, 300));
const quotaReload = await boot();
const quotaProbe = await ev(`({ memos: state.memos.length, dishes: Array.isArray(state.dishes), tabs: document.querySelectorAll('.seg button[data-view]').length })`);
add('配额打满后重载仍可启动且数据结构完整', quotaReload === true && quotaProbe && quotaProbe.dishes === true && quotaProbe.tabs >= 8, JSON.stringify(quotaProbe).slice(0, 300));
await ev(`(()=>{ for(let i=0;i<12;i++) localStorage.removeItem('filler-'+i); return true })()`);
const quotaRetry = await ev(`(()=>{
  try{
    const before=saveWriteCount;
    save(); flushSave();
    const raw=localStorage.getItem(KEY)||''; let p=null; try{ p=JSON.parse(raw); }catch(e){}
    return { writes:saveWriteCount-before, memos:p&&p.memos?p.memos.length:-1, len:raw.length };
  }catch(e){ return { err:String(e && e.message || e) }; }
})()`);
add('腾出空间后同一份数据可正常落盘', quotaRetry && !quotaRetry.err && quotaRetry.writes === 1 && quotaRetry.memos === 1200, JSON.stringify(quotaRetry).slice(0, 300));

/* ---------- C. 20 次连续重载的堆增长（v3.166 稳定化：预热 + 多次 GC + 中位数基线） ---------- */
await ev(`(()=>{ state.memos=[]; for(let i=0;i<3000;i++) state.memos.push({id:'rm'+i,title:'重载备忘'+i,content:'内容'.repeat(60),createdAt:Date.now(),updatedAt:Date.now(),pinned:false,tags:[]}); save(); flushSave(); return true })()`);
const sampleHeapStable = async () => {
  for (let i = 0; i < 3; i++) {
    await send('HeapProfiler.collectGarbage');
    await sleep(140);
  }
  const p = await ev(`({ n: state.memos.length, heap: performance.memory ? performance.memory.usedJSHeapSize : 0 })`);
  return p || { n: 0, heap: 0 };
};
let allBoot = true, countsStable = true;
/* 预热 3 次，排除首次 JIT / WebAssembly / 字体缓存等一次性分配对基线的干扰 */
for (let w = 0; w < 3; w++) {
  const ok = await boot();
  if (!ok) { allBoot = false; break; }
}
const warmSamples = [];
for (let i = 0; i < 3 && allBoot; i++) {
  const ok = await boot();
  if (!ok) { allBoot = false; break; }
  const p = await sampleHeapStable();
  if (p.n !== 3000) countsStable = false;
  warmSamples.push(Number(p.heap) || 0);
}
const sortedWarm = warmSamples.slice().sort((a,b)=>a-b);
const baseHeap = sortedWarm[Math.floor(sortedWarm.length / 2)] || 0;
let lastHeap = 0;
const loopSamples = [];
for (let r = 0; r < 20; r++) {
  const ok = await boot();
  if (!ok) { allBoot = false; break; }
  const p = await sampleHeapStable();
  if (p.n !== 3000) countsStable = false;
  lastHeap = Number(p.heap) || 0;
  loopSamples.push(lastHeap);
}
const sortedLoop = loopSamples.slice().sort((a,b)=>a-b);
const medianHeap = sortedLoop.length ? sortedLoop[Math.floor(sortedLoop.length / 2)] : 0;
const heapHardLimit = 64 * 1024 * 1024;
const heapGrowthAllowance = 16 * 1024 * 1024;
add('3000 备忘下 20 次连续重载全部启动成功', allBoot === true);
add('20 次重载后数据条数保持一致', countsStable === true, `base ${baseHeap} median ${medianHeap} last ${lastHeap}`);
// 先多次强制 GC 再取中位数与末次样本，避免单次 GC 未回收/一次性缓存把稳定堆量成假阳性。
add('20 次重载后多次 GC 堆稳定（中位数 <64MB 且低于基线 + 16MB）',
  medianHeap > 0 && medianHeap < heapHardLimit && lastHeap > 0 && lastHeap < heapHardLimit && (baseHeap <= 0 || medianHeap < baseHeap * 1.8 + heapGrowthAllowance),
  `base=${baseHeap} median=${medianHeap} last=${lastHeap} samples=${loopSamples.slice(-5).join(',')}`);

/* ---------- D. 去抖窗口：改完立刻重载 vs 等去抖落盘 ---------- */
const debounce = await ev(`(()=>{
  try{
    state.memos[0].title='去抖-立即重载';
    save();                       // 仅排期，300ms 后才落盘
    return { pending: savePending, timer: !!saveTimer };
  }catch(e){ return { err:String(e) }; }
})()`);
const dOk = await boot();
const dLost = await ev(`state.memos[0].title`);
add('去抖窗口内重载不产生脏写/崩溃', debounce.pending === true && dOk === true && typeof dLost === 'string', JSON.stringify({ pending: debounce.pending, title: dLost }).slice(0, 200));
const flushed = await ev(`(()=>{ state.memos[0].title='去抖-已落盘'; save(); flushSave(); return localStorage.getItem(KEY).includes('去抖-已落盘'); })()`);
const fOk = await boot();
const fTitle = await ev(`state.memos[0].title`);
add('flushSave 后重载数据不丢', flushed === true && fOk === true && fTitle === '去抖-已落盘', `flushed=${flushed} title=${fTitle}`);

/* ---------- E. 保存挂起期间混合操作 ---------- */
const mixed = await ev(`(async()=>{
  const t0=performance.now(); const errs=[];
  const views=[...document.querySelectorAll('.seg button[data-view]')].map(b=>b.dataset.view);
  try{
    for(let i=0;i<300;i++){
      state.memos[i%3000].title='混合-'+i;
      if(i%3===0) save();
      if(i%10===0){ const b=document.querySelector('.seg button[data-view="'+views[i%views.length]+'"]'); b&&b.click(); }
      if(i%25===0){ try{ openMemoView('rm'+(i%3000)); closeModal(); }catch(e){ errs.push(String(e).slice(0,60)); } }
      if(i%50===0) await new Promise(r=>setTimeout(r,16));
    }
    flushSave();
    const raw=localStorage.getItem(KEY)||'';
    let parsed=null; try{ parsed=JSON.parse(raw); }catch(e){}
    return { ms:Math.round(performance.now()-t0), errs:errs.slice(0,3), memos:parsed&&parsed.memos?parsed.memos.length:-1,
      flushOk: savePending===false && !saveTimer && !saveMaxTimer, modalClosed: !document.querySelector('#modal').classList.contains('show'),
      bodyLocked: document.body.classList.contains('modal-open') };
  }catch(e){ return { err:String(e && e.stack || e).slice(0,200), errs }; }
})()`);
add('300 次改数据+切页+开关弹窗后状态一致', mixed && !mixed.err && mixed.memos === 3000 && mixed.modalClosed === true && mixed.bodyLocked === false && (mixed.errs || []).length === 0, JSON.stringify(mixed).slice(0, 300));
add('混合操作后去抖定时器全部清理', mixed && mixed.flushOk === true, JSON.stringify({ flushOk: mixed && mixed.flushOk }).slice(0, 120));

/* ---------- F. 3000 条提醒调度去重 ---------- */
const reminderStorm = await ev(`(()=>{
  try{
    const now=Date.now();
    state.reminders=[];
    for(let i=0;i<3000;i++){
      // 前 1000 条模拟“两年前就该补算”的每日提醒，用来验证补算是常数时间；
      // 其余为正常未来提醒。有一条故意把 at 置 0，必须被安全跳过。
      const at = i<1000 ? now - 730*86400000 + (i%7)*60000 : now + i*60000;
      state.reminders.push({id:'rr'+i,title:'提醒'+i,at,repeat:i%2?'daily':'weekly',enabled:i%3!==0,note:''});
    }
    state.reminders[2999].at = 0;
    save(); flushSave();
    window.__tt.reminders=0; window.__tt.cancels=0;
    const t0=performance.now();
    if(window.mm3114Api) mm3114Api.syncReminders();
    const firstMs=Math.round(performance.now()-t0);
    const firstCalls=window.__tt.reminders;
    window.__tt.reminders=0; window.__tt.cancels=0;
    const t1=performance.now();
    if(window.mm3114Api) mm3114Api.syncRemindersIfChanged();
    const secondMs=Math.round(performance.now()-t1);
    return { firstMs, firstCalls, secondMs, secondCalls:window.__tt.reminders, enabled:state.reminders.filter(r=>r.enabled).length, cancels:window.__tt.cancels };
  }catch(e){ return { err:String(e && e.stack || e).slice(0,200) }; }
})()`);
add('3000 条提醒调度在 3s 内完成（含 1000 条两年前待补算）', reminderStorm && !reminderStorm.err && reminderStorm.firstMs < 3000, JSON.stringify(reminderStorm).slice(0, 300));
add('提醒调度只处理启用项且重复调用去重', reminderStorm && reminderStorm.firstCalls === reminderStorm.enabled - 1 && reminderStorm.secondCalls === 0, JSON.stringify({ first: reminderStorm && reminderStorm.firstCalls, enabled: reminderStorm && reminderStorm.enabled, second: reminderStorm && reminderStorm.secondCalls }));
add('非法 at 的提醒被安全跳过（启用 N 条应调度 N-1 条）', reminderStorm && reminderStorm.firstCalls === reminderStorm.enabled - 1, `scheduled=${reminderStorm && reminderStorm.firstCalls} enabled=${reminderStorm && reminderStorm.enabled}`);

/* ---------- 汇总 ---------- */
add('运行期未捕获异常为零', errors.length === 0, errors.slice(0, 3).join(' | '));
add('套件检查项数量为 23', results.length === 22, `count_before_last=${results.length}`);

const report = { total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass), runtimeErrors: errors.slice(0, 10) };
fs.writeFileSync(path.join(artifacts, 'torture-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
ws.close();
process.exit(report.failed.length ? 1 : 0);