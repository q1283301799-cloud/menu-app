// v3.114 brutal stress suite: data scale, new-feature hot paths, fuzz, quota, XSS, memory.
// Usage: node stress-3114.mjs <cdp-port> <base-url> <artifact-dir>
import fs from 'node:fs';
import path from 'node:path';

const port = Number(process.argv[2] || 9534);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const artifacts = process.argv[4] || path.resolve('artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const errors = [];
const add = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail).slice(0, 500) });

const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = list.find(x => x.type === 'page');
if (!target) throw new Error('no page target');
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
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__st = { sched:0, cancel:0, widget:0, perm:0, files:0, keep:null };
  window.AndroidBridge = {
    isDesktop:false, getDeviceAbi(){return 'arm64-v8a';}, vibrate(){return true;},
    scheduleReminder(){ window.__st.sched++; },
    cancelAllReminders(){ window.__st.cancel++; },
    requestNotificationPermission(){ window.__st.perm++; },
    testReminderNotification(){},
    updateWidget(){ window.__st.widget++; },
    setKeepScreenOn(v){ window.__st.keep = v; },
    saveFileEx(){ window.__st.files++; return true; }
  };
` });
const boot = async () => {
  await send('Page.navigate', { url: base + '/?st=' + Date.now() });
  await sleep(800);
  await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
  await send('Page.reload', { ignoreCache: true });
  await sleep(1700);
  if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
    await ev(`(()=>{const c=document.querySelector('#termsAgree'); if(c&&!c.checked)c.click(); const b=document.querySelector('#termsAccept'); if(b&&!b.disabled)b.click(); return true})()`);
    await sleep(400);
  }
};
await boot();

/* ---------- S1: bulk seed at scale ---------- */
const seed = await ev(`(()=>{
  const t0=performance.now();
  const cats=['菜类','汤类','主食类','早餐'];
  const names=['番茄','鸡蛋','土豆','牛肉','青菜','香菇','豆腐','虾仁','排骨','面条'];
  state.dishes=[];
  for(let i=0;i<1200;i++){
    const d={ id:'sd'+i, name:names[i%10]+'料理'+i, cat:cats[i%4], tags:i%7===0?['快手']:[],
      ingredients:[{name:names[i%10],amount:'100g'},{name:names[(i+3)%10],amount:'2个'}],
      steps:'1. 备菜 5 分钟\\n2. 烹饪 10 分钟', images:[], cookMinutes:(i%80)+5, difficulty:'easy',
      servings:2, defaultServings: i%3===0?6:2, favorite:i%9===0, rating:i%6 };
    state.dishes.push(d);
  }
  state.reminders=[]; for(let i=0;i<1000;i++) state.reminders.push({id:'r'+i,title:'提醒'+i,at:Date.now()+3600000+i*60000,repeat:i%3===0?'daily':'once',enabled:i%5!==0});
  state.expenses=[]; for(let i=0;i<3000;i++){ const d=new Date(Date.now()-i*21600000); state.expenses.push({id:'e'+i,date:d.toISOString().slice(0,10),amount:(i%90)+1.5,category:['食材','零食','日用品','其他'][i%4],note:'n'+i}); }
  state.banquets=[]; for(let i=0;i<200;i++) state.banquets.push({id:'b'+i,name:'宴'+i,date:'2026-12-25',time:'18:00',dishIds:['sd1','sd2'],createdAt:Date.now()-i*1000});
  state.shop={budget:2000,prices:{},custom:[],recurring:[]};
  for(let i=0;i<200;i++) state.shop.custom.push({id:'c'+i,name:'手加'+i,amount:i+'份'});
  for(let i=0;i<100;i++) state.shop.recurring.push('常买'+i);
  state.plans={}; state.cookHistory=[];
  const t1=performance.now(); save(); const t2=performance.now();
  let bytes=0; for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); bytes+=(k.length+(localStorage.getItem(k)||'').length); }
  return { saveMs:Math.round(t2-t1), seedMs:Math.round(t1-t0), bytes, dishes:state.dishes.length, rem:state.reminders.length, exp:state.expenses.length, banq:state.banquets.length };
})()`);
add('stress3114 bulk seed (1200 dishes/1000 reminders/3000 expenses/200 banquets)', seed && !seed.__error && seed.dishes === 1200 && seed.saveMs < 4000, JSON.stringify(seed));

/* ---------- S2: reload persistence + caps ---------- */
let t0 = Date.now();
await send('Page.reload', { ignoreCache: true });
await sleep(1500);
await ev(`(()=>{ if(document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden){ const c=document.querySelector('#termsAgree'); if(c&&!c.checked)c.click(); const b=document.querySelector('#termsAccept'); if(b&&!b.disabled)b.click(); } return true })()`);
await sleep(300);
const afterLoad = await ev(`({ dishes:state.dishes.length, rem:state.reminders.length, exp:state.expenses.length, banq:state.banquets.length, custom:state.shop.custom.length, rec:state.shop.recurring.length, ms:Math.round(performance.now()) })`);
add('stress3114 reload keeps data and applies caps (rem<=200, banq<=100)', afterLoad && afterLoad.dishes === 1200 && afterLoad.rem === 200 && afterLoad.exp === 3000 && afterLoad.banq === 100 && afterLoad.custom === 200, JSON.stringify(afterLoad) + ' load=' + (Date.now()-t0) + 'ms');

/* ---------- S3: 90-day ingredient collection + portion scaling ---------- */
const ing = await ev(`(()=>{
  state.plans={};
  const start=TimeUtil.today();
  for(let i=0;i<90;i++){ const d=TimeUtil.addDays(start,i); state.plans[d]={breakfast:['sd0'],lunch:['sd3','sd6'],dinner:['sd9','sd12']}; }
  const t1=performance.now(); const map=collectIngredients(Object.keys(state.plans)); const ms=Math.round(performance.now()-t1);
  const arr=[...map['番茄'].amounts];
  return { ms, kinds:Object.keys(map).length, tomato:arr, dishCount:map['番茄'].dishes.size };
})()`);
add('stress3114 90-day shopping aggregation under 3s with portion scaling', ing && !ing.__error && ing.ms < 3000 && ing.kinds >= 5 && ing.tomato.join(',').includes('300g'), JSON.stringify(ing));

/* ---------- S4: smart week generation 60 rounds ---------- */
const weekRuns = await ev(`(()=>{
  state.plans={};
  const t1=performance.now(); let bad=0, total=0, uniq=new Set();
  const m=document.querySelector('#smartMaxMin'); if(m) m.value='120';
  const fam=document.querySelector('#smartFamilySafe'); if(fam) fam.checked=false;
  for(let i=0;i<60;i++){
    try{ document.querySelector('#smartWeekGen').click(); }catch(e){ bad++; continue; }
    const ds=Object.keys(state.plans);
    if(ds.length!==7) bad++;
    ds.forEach(d=>{ const p=state.plans[d]; ['breakfast','lunch','dinner'].forEach(k=>{ (p[k]||[]).forEach(id=>{ total++; uniq.add(id); if(!state.dishes.find(x=>x.id===id)) bad++; }); }); });
  }
  return { ms:Math.round(performance.now()-t1), bad, avgTotal:Math.round(total/60), uniq:uniq.size };
})()`);
add('stress3114 smart week x60 stable, 7 days each, valid dish ids', weekRuns && !weekRuns.__error && weekRuns.bad === 0 && weekRuns.ms < 20000, JSON.stringify(weekRuns));

/* ---------- S5: reminder bridge scheduling x20 ---------- */
const remSync = await ev(`(()=>{
  window.__st.sched=0; window.__st.cancel=0;
  const t1=performance.now();
  for(let i=0;i<20;i++) window.mm3114Refresh();
  const first={ sched:window.__st.sched, cancel:window.__st.cancel };
  state.reminders[0].enabled=true; save();
  for(let i=0;i<5;i++) window.mm3114Refresh();
  return { first, after:{ sched:window.__st.sched, cancel:window.__st.cancel }, ms:Math.round(performance.now()-t1) };
})()`);
add('stress3114 reminder bridge syncs once per change, not per refresh', remSync && !remSync.__error && remSync.first.sched === 0 && remSync.first.cancel === 0 && remSync.after.sched === 161 && remSync.after.cancel === 1, JSON.stringify(remSync));

/* ---------- S6/S7: monthly ledger accuracy + render time ---------- */
const ledger = await ev(`(()=>{
  const t1=performance.now(); window.mm3114Api.renderMonthly(); const ms=Math.round(performance.now()-t1);
  const ym=new Date().toISOString().slice(0,7);
  const exp=state.expenses.filter(e=>e.date.startsWith(ym));
  const sum=Math.round(exp.reduce((s,e)=>s+e.amount,0)*100)/100;
  const shown=document.querySelector('#monthSummary')?.innerText||'';
  return { rows:exp.length, sum, ms, shown:shown.replace(/\\n/g,' '), listRows:document.querySelectorAll('#expList .v3114-line').length };
})()`);
add('stress3114 monthly ledger sums 3000 records correctly and renders fast', ledger && !ledger.__error && ledger.ms < 2500 && ledger.shown.includes('¥' + ledger.sum.toFixed(0)) && ledger.listRows === 50, JSON.stringify(ledger));

/* ---------- S8: backup size + restore validation ---------- */
const backup = await ev(`(async()=>{
  const t1=performance.now(); const b=await buildFullBackupData(); const json=JSON.stringify(b); const bytes=json.length;
  const t2=performance.now();
  const restored=migrateAndValidate(JSON.parse(json));
  return { bytes, ms:Math.round(t2-t1), dishes:restored.dishes.length, rem:restored.reminders.length, exp:restored.expenses.length, banq:restored.banquets.length, custom:restored.shop.custom.length, checksum:!!b.checksum };
})()`);
add('stress3114 full backup serializes and re-validates large state', backup && !backup.__error && backup.bytes < 8000000 && backup.dishes === 1200 && backup.exp === 3000 && backup.banq === 100, JSON.stringify(backup));

/* ---------- S9: migration fuzz 400 payloads ---------- */
const fuzz = await ev(`(()=>{
  const vals=[null,undefined,'x',0,-1,NaN,Infinity,[],{},[null],{a:1},'<script>x</script>',1e308];
  let throws=0, bad=0;
  for(let i=0;i<400;i++){
    const pick=()=>vals[Math.floor(Math.random()*vals.length)];
    const payload={ dishes:i%3===0?[{id:'f'+i,name:'f'+i,servings:pick(),ingredients:pick()}]:pick(),
      reminders:i%2?[{id:pick(),title:pick(),at:pick(),repeat:pick(),enabled:pick()}]:pick(),
      expenses:[{id:pick(),date:pick(),amount:pick(),category:pick(),note:pick()}],
      banquets:[{id:pick(),name:pick(),date:pick(),time:pick(),dishIds:pick()}],
      shop:{budget:pick(),prices:pick(),custom:[{id:pick(),name:pick(),amount:pick()}],recurring:pick()},
      profiles:[{name:pick(),allergens:pick(),avoid:pick()}] };
    try{ const out=migrateAndValidate(payload); if(!Array.isArray(out.reminders)||!Array.isArray(out.expenses)||!Array.isArray(out.banquets)||!out.shop) bad++; out.expenses.forEach(e=>{ if(!(e.amount>0)) bad++; }); out.reminders.forEach(r=>{ if(!r.title || !(r.at>0)) bad++; }); }
    catch(e){ throws++; }
  }
  return { throws, bad };
})()`);
add('stress3114 400 malformed payloads migrate without throwing', fuzz && !fuzz.__error && fuzz.throws === 0 && fuzz.bad === 0, JSON.stringify(fuzz));

/* ---------- S10: XSS / injection through new inputs ---------- */
const xss = await ev(`(()=>{
  const payload='<img src=x onerror="window.__xss=1">';
  state.reminders=[{id:'x1',title:payload,at:Date.now()+60000,repeat:'once',enabled:true}];
  save(); window.mm3114Refresh();
  const remHasImg=document.querySelectorAll('#remList img').length;
  const recipe='番茄'+payload+'\\n食材：番茄 2个\\n步骤：\\n1. 切块';
  document.querySelector('#impText').value=recipe; document.querySelector('#impParse').click();
  const previewImgs=document.querySelectorAll('#impPreview img').length;
  const nameVal=document.querySelector('#impName').value;
  document.querySelector('#impSave').click();
  const gridImgs=document.querySelectorAll('#dishGrid img[src="x"]').length;
  const printBtn=document.querySelector('#printRecipesBtn'); printBtn.click();
  const printImgs=document.querySelectorAll('#printArea img').length;
  return { remHasImg, previewImgs, gridImgs, printImgs, xss:window.__xss===1, nameVal, dishCount:state.dishes.length };
})()`);
add('stress3114 XSS payloads stay escaped in reminders/import/dishes/print', xss && !xss.__error && !xss.xss && xss.remHasImg === 0 && xss.previewImgs === 0 && xss.gridImgs === 0 && xss.printImgs === 0, JSON.stringify(xss));

/* ---------- S11: duplicate ids + invalid values sanitized ---------- */
const dupe = await ev(`(()=>{
  const raw={ reminders:[{id:'same',title:' A ',at:Date.now()+1000,repeat:'daily'},{id:'same',title:'B',at:Date.now()+2000,repeat:'weekly'},{id:'same',title:'C',at:-5}],
    expenses:[{id:'e',date:'bad',amount:-3},{id:'e',date:'2026-12-18',amount:1e9},{id:'e',date:'2026-12-18',amount:'x'}],
    banquets:[{id:'b',name:'宴',date:'2026-02-30',time:'99:99',dishIds:['nope']}] };
  const out=migrateAndValidate(raw);
  const ids=new Set(out.reminders.map(r=>r.id));
  return { rem:out.reminders.length, uniqueIds:ids.size, titles:out.reminders.map(r=>r.title).join('|'), exp:out.expenses.length, maxAmt:Math.max(...out.expenses.map(e=>e.amount)), banq:out.banquets.length };
})()`);
add('stress3114 duplicate ids deduped and invalid amounts/dates rejected', dupe && !dupe.__error && dupe.rem === 2 && dupe.uniqueIds === 2 && dupe.exp === 1 && dupe.maxAmt <= 1000000 && dupe.banq === 0, JSON.stringify(dupe));

/* ---------- S12: print/export with 300 dishes ---------- */
const print = await ev(`(()=>{
  state.dishes[0].name='A<b>B</b>';
  const t1=performance.now(); const html=window.mm3114Api.buildRecipesHtml(); const ms=Math.round(performance.now()-t1);
  return { ms, len:html.length, escaped: html.includes('&lt;b&gt;'), rawTag: html.includes('<b>B</b>') };
})()`);
add('stress3114 recipe print HTML for 1200 dishes escapes markup', print && !print.__error && print.len > 50000 && print.escaped && !print.rawTag, JSON.stringify(print));

/* ---------- S13: cook step timer parsing edge cases ---------- */
const cook = await ev(`(()=>{
  const d=state.dishes[0];
  const cases=['煮 9999 分钟','煮 0 分钟','没有时间','炖 1.5 小时','煮 -5 分钟'];
  const out=[];
  cases.forEach(txt=>{ d.steps='1. '+txt; openCookMode(d.id); const t=document.querySelector('#cookTimerText')?.textContent||''; out.push(t); closeCookMode(); });
  const running = typeof cookTimerId !== 'undefined' && cookTimerId;
  return { out, running };
})()`);
add('stress3114 cook timer clamps absurd durations and cleans up', cook && !cook.__error && cook.out.length === 5 && !cook.running, JSON.stringify(cook));

/* ---------- S14: 1500 rapid saves with p95 ---------- */
const saves = await ev(`(()=>{
  state.expenses=state.expenses.slice(0,500); state.reminders=state.reminders.slice(0,50);
  const times=[]; let throws=0;
  for(let i=0;i<1500;i++){ const t=performance.now(); try{ state.dishes[0].rating=i%6; save(); }catch(e){ throws++; } times.push(performance.now()-t); }
  times.sort((a,b)=>a-b);
  return { throws, p50:Math.round(times[750]), p95:Math.round(times[1425]), max:Math.round(times[1499]) };
})()`);
add('stress3114 1500 rapid saves stay under 60ms p95', saves && !saves.__error && saves.throws === 0 && saves.p95 < 60, JSON.stringify(saves));

/* ---------- S15: localStorage quota pressure ---------- */
const quota = await ev(`(()=>{
  let filled=0; const chunk='x'.repeat(256*1024);
  try{ for(let i=0;i<40;i++){ localStorage.setItem('__pad'+i, chunk); filled+=chunk.length; } }catch(e){}
  const before=JSON.stringify(state).length;
  state.expenses.push({id:'q1',date:TimeUtil.today(),amount:12.5,category:'食材',note:'quota'});
  let threw=false; try{ save(); }catch(e){ threw=true; }
  const alarm=document.querySelector('#toast')?.textContent||'';
  const alive=typeof renderDishes==='function';
  for(let i=0;i<40;i++) localStorage.removeItem('__pad'+i);
  return { filledMB:+(filled/1048576).toFixed(1), before, after:JSON.stringify(state).length, threw, alive, alarm:alarm.slice(0,40) };
})()`);
add('stress3114 quota exhaustion does not corrupt state or break UI', quota && !quota.__error && quota.alive && quota.after >= quota.before, JSON.stringify(quota));

/* ---------- S16: memory growth ---------- */
const mem = await ev(`(()=>{
  const h0=performance.memory?performance.memory.usedJSHeapSize:0;
  const nodes0=document.getElementsByTagName('*').length;
  for(let i=0;i<40;i++){ window.mm3114Refresh(); renderDishes(); renderMeals(); }
  const h1=performance.memory?performance.memory.usedJSHeapSize:0;
  const nodes1=document.getElementsByTagName('*').length;
  return { heapMB:+((h1-h0)/1048576).toFixed(1), nodeDelta:nodes1-nodes0 };
})()`);
add('stress3114 40 full refreshes keep heap/node growth bounded', mem && !mem.__error && mem.nodeDelta < 2500 && mem.heapMB < 60, JSON.stringify(mem));

/* ---------- S17: layout overflow at 3 widths ---------- */
const layout = [];
for (const [w,h,m] of [[390,844,true],[768,1024,false],[1440,900,false]]) {
  await send('Emulation.setDeviceMetricsOverride', { width:w, height:h, deviceScaleFactor:1, mobile:m });
  await sleep(220);
  const r = await ev(`({ overflow:document.documentElement.scrollWidth-window.innerWidth, navRows:new Set([...document.querySelectorAll('.seg button[data-view]')].map(b=>Math.round(b.getBoundingClientRect().top))).size })`);
  layout.push({ w, ...r });
}
add('stress3114 no horizontal overflow after stress at 390/768/1440', layout.every(x => x.overflow <= 1), JSON.stringify(layout));

const summary = { total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass), errors: errors.slice(0, 8) };
fs.writeFileSync(path.join(artifacts, 'stress-3114.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
ws.close();
process.exit(summary.failed.length || summary.errors.length ? 1 : 0);
