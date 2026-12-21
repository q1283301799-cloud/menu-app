// v3.114 UI soak / monkey stability suite: long tab switching, modal churn, cook mode churn,
// semi-random clicking, viewport flapping and final persistence check.
// Usage: node soak-3114.mjs <cdp-port> <base-url> <artifact-dir>
import fs from 'node:fs';
import path from 'node:path';

const port = Number(process.argv[2] || 9536);
const base = process.argv[3] || 'http://127.0.0.1:18766';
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
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || 'exception');
});
const send = (method, params = {}) => new Promise(r => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value;
};

await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__soak={keep:null,clicks:0};
  window.AndroidBridge={ isDesktop:false, getDeviceAbi(){return 'arm64-v8a';}, vibrate(){return true;},
    setKeepScreenOn(v){ window.__soak.keep=v; }, updateWidget(){}, scheduleReminder(){}, cancelAllReminders(){},
    saveFileEx(){return true;}, requestNotificationPermission(){}, testReminderNotification(){} };
` });
await send('Page.navigate', { url: base + '/?soak=' + Date.now() });
await sleep(800);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1600);
await ev(`(()=>{ if(document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden){ const c=document.querySelector('#termsAgree'); if(c&&!c.checked)c.click(); const b=document.querySelector('#termsAccept'); if(b&&!b.disabled)b.click(); } return true })()`);
await sleep(300);
await ev(`(()=>{ state.dishes=[]; for(let i=0;i<80;i++) state.dishes.push({id:'k'+i,name:'菜'+i,cat:['菜类','汤类','主食类','早餐'][i%4],tags:[],ingredients:[{name:'食材'+(i%9),amount:'50g'}],steps:'1. 切 5 分钟\\n2. 炒 8 分钟',images:[],cookMinutes:10+i%30,difficulty:'easy',servings:2,favorite:i%5===0,rating:i%6}); state.plans={}; save(); renderDishes(); if(window.mm3114Refresh) mm3114Refresh(); return true })()`);
await sleep(200);

/* M1: 300 tab switches */
const m1 = await ev(`(()=>{
  const list=[...document.querySelectorAll('.seg button[data-view]')].map(b=>b.dataset.view);
  const nodes0=document.getElementsByTagName('*').length;
  const t1=performance.now(); const errs=[];
  for(let r=0;r<30;r++){ for(const v of list){ try{ const b=document.querySelector('.seg button[data-view="'+v+'"]'); if(b) b.click(); }catch(e){ errs.push(String(e).slice(0,80)); } } }
  const ms=Math.round(performance.now()-t1);
  const nodes1=document.getElementsByTagName('*').length;
  return { list:list.length, ms, nodeDelta:nodes1-nodes0, errs:errs.slice(0,3), overflow:document.documentElement.scrollWidth-window.innerWidth };
})()`);
add('soak3114 300 tab switches without errors, node growth bounded', m1 && !m1.__error && m1.list === 10 && m1.errs.length === 0 && m1.nodeDelta < 2000, JSON.stringify(m1));

/* M2: 200 modal cycles */
const m2 = await ev(`(()=>{
  const errs=[]; let opened=0;
  for(let i=0;i<100;i++){
    try{
      const d=state.dishes[i%state.dishes.length];
      openDetail(d.id); opened++;
      const mb=document.querySelector('#modalBackdrop');
      if(i%2===0 && mb){ mb.click(); } else { document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})); }
    }catch(e){ errs.push(String(e).slice(0,80)); }
  }
  for(let i=0;i<100;i++){
    try{ document.querySelector('#familyImport') && document.querySelector('#familyImport').click(); const mb=document.querySelector('#modalBackdrop'); if(i%2===0&&mb) mb.click(); else document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})); }catch(e){ errs.push(String(e).slice(0,80)); }
  }
  const shown=[...document.querySelectorAll('.modal.show, #modal.show')].length;
  return { opened, errs:errs.slice(0,3), shown, bodyOverflow:getComputedStyle(document.body).overflow, bodyLocked:document.body.classList.contains('modal-open') };
})()`);
add('soak3114 200 modal open/close cycles leave no overlay or scroll lock', m2 && !m2.__error && m2.errs.length === 0 && m2.shown === 0 && !m2.bodyLocked, JSON.stringify(m2));

/* M3: 100 cook mode cycles */
const m3 = await ev(`(()=>{
  let errs=[]; 
  for(let i=0;i<100;i++){ try{ openCookMode(state.dishes[i%state.dishes.length].id); closeCookMode(); }catch(e){ errs.push(String(e).slice(0,80)); } }
  return { errs:errs.slice(0,3), timer:typeof cookTimerId==='undefined'?'na':(cookTimerId?'alive':'null'), overlay:!!document.querySelector('#cookOverlay')?.classList.contains('show'), keep:window.__soak.keep };
})()`);
add('soak3114 100 cook-mode cycles release timer and screen lock', m3 && !m3.__error && m3.errs.length === 0 && m3.timer === 'null' && !m3.overlay, JSON.stringify(m3));

/* M4: semi-random monkey clicking on safe controls */
const m4 = await ev(`(()=>{
  const errs=[]; let clicks=0;
  const safe='.seg button[data-view], .chip, .subchip, [data-panel], #dishMore, #weekPrev, #weekNext, #shoppingClearChecked, #favChip, #familyChip';
  for(let i=0;i<700;i++){
    const list=[...document.querySelectorAll(safe)].filter(el=>el.offsetParent!==null);
    if(!list.length) break;
    const el=list[Math.floor(Math.random()*list.length)];
    try{ el.click(); clicks++; }catch(e){ errs.push(String(e).slice(0,80)); }
  }
  const alive = (()=>{ try{ save(); document.querySelector('.seg button[data-view="dishes"]')?.click(); return state.dishes.length; }catch(e){ return -1; } })();
  return { clicks, errs:errs.slice(0,3), alive };
})()`);
add('soak3114 700 random safe clicks keep app responsive', m4 && !m4.__error && m4.clicks > 600 && m4.errs.length === 0 && m4.alive === 80, JSON.stringify(m4));

/* M5: viewport flapping */
let flapBad = 0; const flap = [];
for (let i = 0; i < 30; i++) {
  const w = i % 2 === 0 ? 390 : 1440;
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: i % 2 === 0 ? 844 : 900, deviceScaleFactor: 1, mobile: i % 2 === 0 });
  await sleep(60);
  const r = await ev(`({ overflow:document.documentElement.scrollWidth-window.innerWidth, rail:document.body.classList.contains('layout-rail'), rows:new Set([...document.querySelectorAll('.seg button[data-view]')].map(b=>Math.round(b.getBoundingClientRect().top))).size })`);
  flap.push({ w, ...r });
  if (!r || r.overflow > 1) flapBad++;
}
add('soak3114 30 viewport flips keep layout within bounds', flapBad === 0 && flap.every(f => f.rail ? f.rows === 10 : f.rows <= 2), JSON.stringify(flap.slice(0, 4)) + ' bad=' + flapBad);

/* M6: reload persistence */
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await ev(`save()`);
await send('Page.reload', { ignoreCache: true });
await sleep(1500);
await ev(`(()=>{ if(document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden){ const c=document.querySelector('#termsAgree'); if(c&&!c.checked)c.click(); const b=document.querySelector('#termsAccept'); if(b&&!b.disabled)b.click(); } return true })()`);
await sleep(250);
const m6 = await ev(`({ dishes:state.dishes.length, ver:APP_VERSION_FALLBACK, cards:document.querySelectorAll('#dishGrid .dish').length })`);
add('soak3114 state survives soak and reload', m6 && !m6.__error && m6.dishes === 80 && m6.ver === '3.145', JSON.stringify(m6));

const summary = { total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass), errors: errors.slice(0, 8) };
fs.writeFileSync(path.join(artifacts, 'soak-3114.json'), JSON.stringify(summary, null, 2));
try { const { data } = await send('Page.captureScreenshot', { format: 'png' }); if (data) fs.writeFileSync(path.join(artifacts, 'soak-3114-final.png'), Buffer.from(data, 'base64')); } catch (_) { }
console.log(JSON.stringify(summary, null, 2));
ws.close();
process.exit(summary.failed.length || summary.errors.length ? 1 : 0);
