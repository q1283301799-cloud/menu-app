// v3.123 tests: WASTE-03 leftover -> tonight plan (idempotent), DATA-01 6-metric kitchen board
// (fixture equality + empty + perf), WIDGET-01 widget payload (3 meals + expiry + leftovers + clip),
// leftoverLog persistence / backup.
// Usage: node v3123.mjs <cdp-port> <base-url> <artifacts-dir>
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
  window.__v3123 = { widget: [], keep: [], vib: [], tts: [], voiceStarts: 0, fetches: [], ocrCalls: 0, ocrImpl: null };
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; }, vibrate(){ return true; },
    scheduleReminder(){ return true; }, cancelAllReminders(){}, requestNotificationPermission(){ return true; }, testReminderNotification(){ return true; },
    updateWidget(json){ try{ window.__v3123.widget.push(JSON.parse(json)); }catch(e){} },
    setKeepScreenOn(on){ window.__v3123.keep.push(!!on); },
    saveFileEx(){ return true; }
  };
` });
await send('Page.navigate', { url: base + '/?v3123=' + Date.now() });
await sleep(900);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(2000);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}

/* ---------- 0. modules ---------- */
/* v3.146: OCR 为按需懒加载，进入工具页并条件轮询等待卡片注入 */
await ev(`(()=>{ const tb=document.querySelector('[data-view="tools"]'); if(tb) tb.click(); return true; })()`);
for(let i = 0; i < 60; i++){
  if(await ev(`!!(window.MenuOcr && document.querySelector('#ocrImportCard'))`)) break;
  await sleep(150);
}
const boot = await ev(`({ inv: !!window.MenuInventory, ver: window.MenuInventory && window.MenuInventory._version, addT: typeof (window.MenuInventory||{}).addLeftoverToTonight, focus: !!window.MenuFocus, ocr: !!window.MenuOcr, card: !!document.querySelector('#ocrImportCard') })`);
ok('v3.123 modules loaded (inventory 3.123 / MenuFocus / MenuOcr / ocr card)', boot.inv && boot.ver === '3.135' && boot.addT === 'function' && boot.focus && boot.ocr && boot.card, JSON.stringify(boot));

/* ---------- 1. WASTE-03 加入今晚 ---------- */
const waste3 = await ev(`(()=>{ const M=MenuInventory; const d=TimeUtil.today();
  state.dishes=[{id:'d_lo',name:'红烧肉',cat:'家常',ingredients:[],steps:'1. 炖',tags:[],defaultServings:2}];
  state.leftovers=[{id:'lo1',dishId:'d_lo',dishName:'红烧肉',portions:2,expiry:TimeUtil.addDays(d,2),createdAt:Date.now()}];
  state.leftoverLog=[]; state.plans={};
  if(typeof window.__openMovedTool==='function') window.__openMovedTool('leftoverCard');
  if(typeof window.renderLeftovers==='function') window.renderLeftovers(); else if(typeof renderLeftovers==='function') renderLeftovers();
  const btn=document.querySelector('#leftoverList [data-left-tonight="lo1"]'); const hasBtn=!!btn; if(btn) btn.click();
  const plan1=JSON.parse(JSON.stringify((state.plans&&state.plans[d])||{})); const log1=(state.leftoverLog||[]).length;
  const btn2=document.querySelector('#leftoverList [data-left-tonight="lo1"]');
  const dis2=!!(btn2&&btn2.disabled); if(btn2&&!btn2.disabled) btn2.click();
  const again=M.addLeftoverToTonight('lo1');
  const plan2=JSON.parse(JSON.stringify((state.plans&&state.plans[d])||{})); const log2=(state.leftoverLog||[]).length;
  return { hasBtn, dinner1:plan1.dinner||[], log1, dis2, dinner2:plan2.dinner||[], log2, again, btn2Text: btn2 ? btn2.textContent : '' };
})()`);
ok('WASTE-03 加入今晚 generates one plan reference', waste3.hasBtn && waste3.dinner1.length === 1 && waste3.dinner1[0] === 'd_lo' && waste3.log1 === 1, JSON.stringify(waste3));
ok('WASTE-03 repeated click is idempotent (1 plan, 1 reuse log)', waste3.dis2 === true && waste3.dinner2.length === 1 && waste3.log2 === 1 && waste3.again && waste3.again.idempotent === true && waste3.again.ok === true, JSON.stringify(waste3));

const waste3b = await ev(`(()=>{ const d=TimeUtil.today();
  if(typeof window.renderLeftovers==='function') window.renderLeftovers();
  const eatBtns=()=>Array.from(document.querySelectorAll('#leftoverList [data-left-eat="lo1"]'));
  eatBtns().forEach(b=>b.click()); eatBtns().forEach(b=>b.click());
  const left=(state.leftovers||[]).filter(l=>l.id==='lo1').length;
  const eats=(state.leftoverLog||[]).filter(e=>e.action==='eat').length;
  const total=(state.leftoverLog||[]).length;
  return { left, eats, total, emptyBox:(document.querySelector('#leftoverList')||{}).innerText||'' };
})()`);
ok('WASTE-03 eat till 0 removes leftover and logs reuse (1 plan + 2 eat)', waste3b.left === 0 && waste3b.eats === 2 && waste3b.total === 3 && /还没有剩菜/.test(waste3b.emptyBox), JSON.stringify(waste3b));

/* ---------- 2. DATA-01 fixture ---------- */
const fx = await ev(`(()=>{ const M=MenuInventory; const d=TimeUtil.today();
  state.pantry=[]; state.pantryLog=[]; state.leftoverLog=[]; state.leftovers=[]; state.cookHistory=[]; state.expenses=[]; state.plans={};
  state.dishes=[{id:'d_cost',name:'番茄炒蛋',cat:'家常',ingredients:[{name:'番茄',amount:'500g'}],steps:'1. 炒',tags:[],defaultServings:2,servings:2}];
  M.setUnitPrice('番茄', 6, '斤');
  state.expenses.push({ id:'e1', date:d, amount:100, category:'食材', note:'fixture' });
  const b1=M.add({name:'番茄',qty:500,unit:'g',expiry:TimeUtil.addDays(d,2),price:6,priceUnit:'斤'});
  const b2=M.add({name:'土豆',qty:1,unit:'斤',expiry:TimeUtil.addDays(d,20),price:4,priceUnit:'斤'});
  const con=M.consume('番茄',200,'g',{cookHistoryId:'fxch'});
  const wst=M.waste(b2.id);
  state.cookHistory.push({id:'ch1',dishId:'d_cost',dishName:'番茄炒蛋',date:d,at:TimeUtil.now(),servings:2});
  M.logLeftoverUse({id:'lx1',dishId:'d_cost',dishName:'番茄炒蛋'},'plan',1);
  M.logLeftoverUse({id:'lx2',dishId:'d_cost',dishName:'番茄炒蛋'},'eat',1);
  const cc=M.dishCost(state.dishes[0],2);
  const b=M.boardStats('month');
  return { b, ccTotal:cc.total, ins:[b1&&b1.qty,b2&&b2.qty], conOk:con.ok, wOk:wst.ok, today:d };
})()`);
const b = fx.b || {};
ok('DATA-01 fixture: purchase spend from ledger', b.spend && b.spend.total === 100 && b.spend.count === 1, JSON.stringify(b.spend));
ok('DATA-01 fixture: dish cost equals dishCost(dish,2)', b.dishCostHas === true && Math.abs((Number(b.estCost) || 0) - (Number(fx.ccTotal) || 0)) < 0.011 && fx.ccTotal > 0, JSON.stringify({ estCost: b.estCost, expect: fx.ccTotal }));
ok('DATA-01 fixture: waste rate = waste/inCost = 4/10 = 40%', b.wasteBasis === 'money' && b.wasteRate === 40 && b.waste && b.waste.cost === 4 && b.inCost === 10, JSON.stringify({ rate: b.wasteRate, basis: b.wasteBasis, cost: b.waste && b.waste.cost, inCost: b.inCost }));
ok('DATA-01 fixture: expiry consume rate 100% (1/1 batch consumed in window)', b.expiry && b.expiry.has === true && b.expiry.rate === 100 && b.expiry.consumed === 1 && b.expiry.total === 1, JSON.stringify(b.expiry));
ok('DATA-01 fixture: cook count 1 and leftover reuse 2', b.cooks === 1 && b.leftoverReuse === 2, JSON.stringify({ cooks: b.cooks, reuse: b.leftoverReuse }));

await ev(`(()=>{ const sel=document.querySelector('#analyticsRange'); if(sel) sel.value='month'; const r=document.querySelector('#analyticsRefresh'); if(r) r.click(); try{ MenuInventory.renderBoard(); }catch(e){} return true; })()`);
await sleep(200);
const dom1 = await ev(`(()=>{ const box=document.querySelector('#kkBoard'); if(!box) return { exists:false };
  const m={}; box.querySelectorAll('[data-metric]').forEach(el=>{ m[el.dataset.metric]=el.querySelector('b').dataset.val; });
  return { exists:true, n:box.querySelectorAll('[data-metric]').length, m, text:box.innerText.slice(0,300) };
})()`);
ok('DATA-01 DOM renders 6 metrics with fixture values', dom1.exists && dom1.n === 6 && dom1.m.spend === '100' && dom1.m.dishcost === String(b.estCost) && dom1.m.wasterate === '40' && dom1.m.expiryrate === '100' && dom1.m.cooks === '1' && dom1.m.leftoverreuse === '2', JSON.stringify(dom1));

/* ---------- 3. DATA-01 empty ---------- */
const empty = await ev(`(()=>{ state.pantry=[]; state.pantryLog=[]; state.leftoverLog=[]; state.leftovers=[]; state.cookHistory=[]; state.expenses=[]; state.dishes=[{id:'d_empty',name:'空菜',cat:'家常',ingredients:[],steps:'1. 空',tags:[]}];
  const b=MenuInventory.boardStats('month'); MenuInventory.renderBoard(); const box=document.querySelector('#kkBoard');
  const m={}; box.querySelectorAll('[data-metric]').forEach(el=>{ m[el.dataset.metric]={ val:el.querySelector('b').dataset.val, txt:el.querySelector('b').textContent }; });
  return { b:{ spend:b.spend.total, spendHas:b.spend.has, dishCostHas:b.dishCostHas, wasteRate:b.wasteRate, expiryHas:b.expiry.has, cooks:b.cooks, reuse:b.leftoverReuse }, m };
})()`);
ok('DATA-01 empty data => 0 / —', empty.b.spend === 0 && empty.b.spendHas === false && empty.b.dishCostHas === false && empty.b.wasteRate === null && empty.b.expiryHas === false && empty.b.cooks === 0 && empty.b.reuse === 0 && empty.m.dishcost.txt === '—' && empty.m.wasterate.txt === '—' && empty.m.expiryrate.txt === '—' && empty.m.cooks.txt === '0' && empty.m.leftoverreuse.txt === '0' && /¥0\.00/.test(empty.m.spend.txt), JSON.stringify(empty));

/* ---------- 4. DATA-01 perf: 500 dishes / 300 batches ---------- */
const perf = await ev(`(()=>{ const M=MenuInventory; const d=TimeUtil.today();
  const baseAt = new Date(d + 'T12:00:00').getTime();
  state.pantry=[]; state.pantryLog=[]; state.expenses=[]; state.leftoverLog=[]; state.cookHistory=[];
  state.dishes=[]; for(let i=0;i<500;i++) state.dishes.push({id:'pd'+i,name:'性能菜'+i,cat:'家常',ingredients:[{name:'食材'+(i%40),amount:'100g'}],steps:'1. 炒\\n2. 煮 3 分钟',tags:[],defaultServings:2});
  for(let i=0;i<300;i++){ state.pantry.push({id:'pb'+i,name:'食材'+(i%40),qty:500,unit:'g',amount:'500g',expiry:TimeUtil.addDays(d,(i%30)-2),price:5,priceUnit:'斤',source:'manual',boughtAt:Date.now(),createdAt:Date.now()});
    state.pantryLog.push({id:'pl'+i,txId:'t'+i,type:'in',at:baseAt-i*60000,name:'食材'+(i%40),qty:500,unit:'g',batchId:'pb'+i,expiry:TimeUtil.addDays(d,(i%30)-2),price:5,cost:5,source:'manual'}); }
  for(let i=0;i<40;i++) state.cookHistory.push({id:'pc'+i,dishId:'pd'+(i*7),date:d,at:baseAt,servings:2});
  const t0=performance.now(); M.renderBoard(); const t1=performance.now();
  const t2=performance.now(); const b=M.boardStats('month'); const t3=performance.now();
  return { ms:Math.round((t1-t0)*100)/100, statsMs:Math.round((t3-t2)*100)/100, has:(document.querySelector('#kkBoard')&&document.querySelector('#kkBoard').querySelectorAll('[data-metric]').length)||0, ins:b.ins };
})()`);
ok('DATA-01 board renders 500 dishes / 300 batches in <=200ms', perf.has === 6 && perf.ins === 300 && perf.ms <= 200, JSON.stringify(perf));

/* ---------- 5. WIDGET-01 ---------- */
const widget = await ev(`(()=>{ const M=MenuInventory; const d=TimeUtil.today(); const longName='超级无敌好吃的秘制红烧狮子头配时蔬拼盘特别长名字';
  state.dishes=[{id:'w1',name:'牛奶燕麦粥',cat:'早餐',ingredients:[],steps:'1. 煮',tags:[]},{id:'w2',name:'番茄牛腩',cat:'主菜',ingredients:[],steps:'1. 炖',tags:[]},{id:'w3',name:longName,cat:'主菜',ingredients:[],steps:'1. 炖',tags:[]}];
  state.plans={ [d]: { breakfast:['w1'], lunch:['w2'], dinner:['w3'] } };
  state.pantry=[]; state.pantryLog=[]; state.leftoverLog=[];
  M.add({name:'临期牛奶',qty:1,unit:'盒',expiry:TimeUtil.addDays(d,1)});
  M.add({name:'过期酸奶',qty:1,unit:'盒',expiry:TimeUtil.addDays(d,-1)});
  state.leftovers=[{id:'wl1',dishId:'w2',dishName:'番茄牛腩',portions:2,expiry:TimeUtil.addDays(d,2)},{id:'wl2',dishId:'w1',dishName:'牛奶燕麦粥',portions:1.5,expiry:TimeUtil.addDays(d,2)}];
  window.__v3123.widget.length=0;
  if(typeof window.mm3114Refresh==='function') window.mm3114Refresh();
  const ws=window.__v3123.widget; const w=ws[ws.length-1]||null;
  return { calls:ws.length, w, longName };
})()`);
const w = widget.w || {};
ok('WIDGET-01 payload has 3 meals + expiry counts + leftover portions', widget.calls >= 1 && w && /今日菜单/.test(w.title || '') && /早：牛奶燕麦粥/.test(w.line1 || '') && /午：番茄牛腩/.test(w.line2 || '') && /晚：/.test(w.line3 || '') && w.expiring === 1 && w.expired === 1 && w.leftovers === 3.5 && /临期 1 样/.test(w.line4 || '') && /剩菜 3\.5 份/.test(w.line4 || ''), JSON.stringify({ calls: widget.calls, w }));
ok('WIDGET-01 long dish name clipped with ellipsis', /…/.test(w.line3 || '') && (w.line3 || '').indexOf(widget.longName) < 0 && (w.line3 || '').length <= 30, JSON.stringify({ line3: w.line3 }));

const widgetJava = fs.readFileSync(path.join(__dirname, '../../android/app/src/com/dsh/menu/MenuWidgetProvider.java'), 'utf8');
ok('WIDGET-01 Java provider reads line4/badge and clips long text', /optString\("line4", o\.optString\("badge"/.test(widgetJava) && /static String clip\(/.test(widgetJava) && /line4\.length\(\) > 0/.test(widgetJava), '');

/* ---------- 6. leftoverLog persistence + backup ---------- */
await ev(`(async()=>{ const M=MenuInventory; state.leftoverLog=[]; M.logLeftoverUse({id:'plo',dishId:'w2',dishName:'番茄牛腩'},'plan',2); save(); await new Promise(r=>setTimeout(r,120)); saveNow(); await new Promise(r=>setTimeout(r,250)); return true; })()`);
const bk = await ev(`(async()=>{ const b=await buildFullBackupData(); return { has:Array.isArray(b.leftoverLog), len:(b.leftoverLog||[]).length, sample:(b.leftoverLog||[])[0] || null }; })()`);
await send('Page.reload', { ignoreCache: true });
await sleep(2200);
const persisted = await ev(`({ len:(state.leftoverLog||[]).length, first:(state.leftoverLog||[])[0] || null })`);
ok('v3.123 leftoverLog in full backup and survives reload', bk.has && bk.len === 1 && bk.sample && bk.sample.action === 'plan' && persisted.len === 1 && persisted.first && persisted.first.dishName === '番茄牛腩', JSON.stringify({ bk: { has: bk.has, len: bk.len }, persisted }));

const out = { total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass), errors: errors.slice(0, 10) };
console.log(JSON.stringify(out, null, 2));
ws.close();
process.exit(out.failed.length || errors.length ? 1 : 0);