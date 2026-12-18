// v3.114 feature tests: smart week menu, manual/recurring shopping items,
// spend ledger, reminders bridge, family import/export/filter, banquet timeline,
// monthly report, recipe text/JSON import, printable export, portion scaling,
// cook timer auto-fill, widget sync, and backup field wiring.
// Usage: node v3114-features.mjs <cdp-port> <base-url> <artifacts-dir>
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
const shot = async name => {
  try {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(artifacts, { recursive: true });
    fs.writeFileSync(path.join(artifacts, name + '.png'), Buffer.from(data, 'base64'));
  } catch (_) { }
};

await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__v3114 = { files: [], reminders: [], widget: [], keep: null };
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; }, vibrate(){ return true; },
    scheduleReminder(json){ try{ window.__v3114.reminders.push(JSON.parse(json)); }catch(e){} },
    cancelAllReminders(){ window.__v3114.reminders = []; },
    requestNotificationPermission(){ window.__v3114.perm = true; },
    testReminderNotification(t,b){ window.__v3114.test = [t,b]; },
    updateWidget(json){ try{ window.__v3114.widget.push(JSON.parse(json)); }catch(e){} },
    setKeepScreenOn(v){ window.__v3114.keep = v; },
    saveFileEx(name, b64, kind){ window.__v3114.files.push({ name:String(name||''), bytes:String(b64||'').length, kind:String(kind||'') }); return true; }
  };
` });
await send('Page.navigate', { url: base + '/?v3114=' + Date.now() });
await sleep(900);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1900);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}

/* ---------- setup dishes ---------- */
await ev(`(()=>{
  state.profiles=[{id:'p1',name:'小明',allergens:['花生'],avoid:[]}];
  state.plans={}; state.cookHistory=[]; state.expenses=[]; state.reminders=[]; state.banquets=[]; state.shop={budget:0,prices:{},custom:[],recurring:[]};
  state.dishes=[
    {id:'d1',name:'番茄炒蛋',cat:'菜类',tags:['快手'],ingredients:[{name:'番茄',amount:'100g'},{name:'鸡蛋',amount:'2个'}],steps:'1. 番茄切块\\n2. 翻炒 5 分钟',images:[],cookMinutes:10,difficulty:'easy',servings:2,favorite:true,rating:5},
    {id:'d2',name:'花生炖猪蹄',cat:'汤类',tags:[],ingredients:[{name:'花生',amount:'200g'}],steps:'1. 炖 40 分钟',images:[],cookMinutes:90,difficulty:'medium',servings:4},
    {id:'d3',name:'清炒时蔬',cat:'菜类',tags:[],ingredients:[{name:'青菜',amount:'300g'}],steps:'1. 翻炒 3 分钟',images:[],cookMinutes:8,difficulty:'easy',servings:2},
    {id:'d4',name:'小米粥',cat:'主食类',tags:['早餐'],ingredients:[{name:'小米',amount:'80g'}],steps:'1. 煮 20 分钟',images:[],cookMinutes:20,difficulty:'easy',servings:2}
  ];
  save(); renderFilterChips(); renderDishes(); if(window.mm3114Refresh) mm3114Refresh();
  return true;
})()`);
await sleep(200);

/* ---------- 1. injected cards ---------- */
const cards = await ev(`({smart:!!document.querySelector('#smartWeekCard'),shop:!!document.querySelector('#shopPlusCard'),rem:!!document.querySelector('#reminderCard'),banq:!!document.querySelector('#banquetCard'),month:!!document.querySelector('#monthlyCard'),imp:!!document.querySelector('#recipeImportCard'),print:!!document.querySelector('#printExportRow'),family:!!document.querySelector('#familyShareRow'),module:!!window.mm3114Refresh})`);
ok('v3.114 all new feature cards injected', Object.values(cards).every(Boolean), JSON.stringify(cards));

/* ---------- 2. family-safe filter ---------- */
await ev(`document.querySelector('#familyChip').click()`); await sleep(100);
const safeCount = await ev(`document.querySelectorAll('#dishGrid .dish').length`);
const safeNoPeanut = await ev(`![...document.querySelectorAll('#dishGrid .dish h4')].some(h=>/花生/.test(h.textContent))`);
ok('v3.114 全家都能吃 filter hides allergen dishes', safeCount === 3 && safeNoPeanut, JSON.stringify({ safeCount, safeNoPeanut }));
await ev(`document.querySelector('#familyChip').click()`); await sleep(100);

/* ---------- 3. smart week: excludes allergen, respects max time, no repeat ---------- */
await ev(`(()=>{ const m=document.querySelector('#smartMaxMin'); m.value='30'; document.querySelector('#smartFamilySafe').checked=true; document.querySelector('#smartNoRepeat').checked=true; document.querySelector('#weekB').value='1'; document.querySelector('#weekL').value='1'; document.querySelector('#weekD').value='1'; document.querySelector('#smartWeekGen').click(); return true; })()`);
await sleep(250);
const week = await ev(`(()=>{ const dates=Object.keys(state.plans).sort(); const ids=dates.flatMap(d=>[...(state.plans[d].breakfast||[]),...(state.plans[d].lunch||[]),...(state.plans[d].dinner||[])]); return {days:dates.length, total:ids.length, unique:new Set(ids).size, bad:ids.filter(id=>id==='d2').length, info:document.querySelector('#smartWeekInfo')?.textContent||''}; })()`);
ok('v3.114 smart week generates 7 days, excludes allergen & long dishes, minimizes repeats', week.days === 7 && week.total === 21 && week.unique === 3 && week.bad === 0 && /忌口排除/.test(week.info), JSON.stringify(week));

/* ---------- 4. portion scaling + manual & recurring shopping ---------- */
await ev(`(()=>{ const d=state.dishes.find(x=>x.id==='d1'); d.defaultServings=4; state.plans[TimeUtil.today()]={breakfast:[],lunch:['d1'],dinner:[]}; document.querySelector('#shopRange').value='today'; save(); renderShopping(); document.querySelector('#shopRecurName').value='葱'; document.querySelector('#shopCustomAmount').value='2根'; document.querySelector('#shopCustomAdd').click(); document.querySelector('#shopRecurName').value='姜'; document.querySelector('#shopCustomAmount').value=''; document.querySelector('#shopCustomAdd').click(); return true; })()`);
await sleep(200);
await ev(`(()=>{ const b=document.querySelector('#shopRecurList [data-shop-recur-add]'); if(b) b.click(); return true; })()`);
await sleep(150);
await ev(`(()=>{ document.querySelector('#shopRecurAdd').click(); return true; })()`);
await sleep(150);
const shop = await ev(`(()=>{ const list=document.querySelector('#shoppingList').innerText; const row=[...document.querySelectorAll('#shoppingList .shopping-item')].find(el=>el.dataset.name==='番茄'); const amt=row?.querySelector('.si-amount')?.textContent||''; const custom=state.shop.custom.map(x=>x.name+'|'+x.amount); return { hasTomato200:/200g/.test(amt), amt, hasCustom:/葱/.test(list)&&/姜/.test(list), custom, recurring:(state.shop.recurring||[]).length, spendInfo:document.querySelector('#shopSpendInfo')?.textContent||'' }; })()`);
ok('v3.114 shopping scales ingredient by defaultServings and merges manual/recurring items', shop.hasTomato200 && shop.hasCustom && shop.custom.includes('葱|2根') && shop.recurring > 0, JSON.stringify(shop));
await ev(`(()=>{ const a=document.querySelector('#shopSpendAmount'); a.value='88.5'; document.querySelector('#shopSpendNote').value='周末采购'; document.querySelector('#shopSpendSave').click(); return true; })()`);
await sleep(150);
const spend = await ev(`({ len:state.expenses.length, amount:state.expenses[0]?.amount, cat:state.expenses[0]?.category, info:document.querySelector('#shopSpendInfo')?.textContent||'' })`);
ok('v3.114 shopping actual spend saves to ledger', spend.len === 1 && spend.amount === 88.5 && /88\.50/.test(spend.info), JSON.stringify(spend));

/* ---------- 5. reminders + bridge ---------- */
const tomorrow = await ev(`(()=>{ const d=new Date(Date.now()+3600000); return d.toISOString().slice(0,16); })()`);
await ev(`(()=>{ document.querySelector('#remTitle').value='解冻排骨'; const t=document.querySelector('#remTime'); t.value=${JSON.stringify(tomorrow)}; document.querySelector('#remRepeat').value='daily'; document.querySelector('#remAdd').click(); document.querySelector('#remTest').click(); return true; })()`);
await sleep(150);
const rem = await ev(`({ n:state.reminders.length, title:state.reminders[0]?.title, repeat:state.reminders[0]?.repeat, scheduled:window.__v3114.reminders.length, test:window.__v3114.test, list:(document.querySelector('#remList')?.innerText||'') })`);
ok('v3.114 reminder saved and scheduled through native bridge', rem.n === 1 && rem.title === '解冻排骨' && rem.repeat === 'daily' && rem.scheduled === 1 && rem.test && /解冻排骨/.test(rem.list), JSON.stringify(rem));

/* ---------- 6. family import/export ---------- */
await ev(`document.querySelector('#familyImport').click()`); await sleep(120);
await ev(`(()=>{ document.querySelector('#familyImportText').value=JSON.stringify({type:'menu-family',version:1,profiles:[{name:'小红',allergens:['虾'],avoid:['辣']}],diet:{allergens:['芒果'],avoid:[]}}); document.querySelector('#familyImportGo').click(); return true; })()`);
await sleep(200);
const fam = await ev(`({ names:state.profiles.map(p=>p.name), hong:state.profiles.find(p=>p.name==='小红'), diet:state.diet, modal:document.querySelector('#modal').classList.contains('show') })`);
ok('v3.114 family archive import merges profile & diet', fam.names.includes('小红') && fam.hong && fam.hong.allergens.includes('虾') && fam.diet.allergens.includes('芒果') && !fam.modal, JSON.stringify(fam));

/* ---------- 7. banquet timeline ---------- */
await ev(`(()=>{ document.querySelector('#banqName').value='周末家宴'; document.querySelector('#banqDate').value='2026-12-25'; document.querySelector('#banqTime').value='18:00'; const b=document.querySelector('#banqDishPick [data-banq-dish="d1"]'); b.click(); document.querySelector('#banqDishPick [data-banq-dish="d2"]').click(); document.querySelector('#banqGen').click(); return true; })()`);
await sleep(180);
const banq = await ev(`({ n:state.banquets.length, name:state.banquets[0]?.name, ids:state.banquets[0]?.dishIds, tl:(document.querySelector('#banqTimeline')?.innerText||''), saved:(document.querySelector('#banqSaved')?.innerText||'') })`);
ok('v3.114 banquet timeline back-calculates prep and saves plan', banq.n === 1 && banq.name === '周末家宴' && banq.ids.length === 2 && /开始备菜/.test(banq.tl) && /18:00/.test(banq.tl) && /周末家宴/.test(banq.saved), JSON.stringify({ n:banq.n, name:banq.name, tl:banq.tl.slice(0,120) }));

/* ---------- 8. monthly report ---------- */
await ev(`(()=>{ state.cookHistory=[{id:'h1',dishId:'d1',dishName:'番茄炒蛋',date:'2026-12-18',at:new Date().toISOString(),servings:2}]; save(); renderAnalytics(); const m=document.querySelector('#monthPick'); m.value='2026-12'; m.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
await sleep(120);
await ev(`(()=>{ document.querySelector('#expDate').value='2026-12-18'; document.querySelector('#expAmount').value='30'; document.querySelector('#expCat').value='食材'; document.querySelector('#expNote').value='午饭'; document.querySelector('#expAdd').click(); return true; })()`);
await sleep(150);
const month = await ev(`({ summary:document.querySelector('#monthSummary')?.innerText||'', top:document.querySelector('#monthTop')?.innerText||'', rows:document.querySelectorAll('#expList .v3114-line').length, exp:state.expenses.filter(e=>e.date.startsWith('2026-12')).length })`);
ok('v3.114 monthly report aggregates cooks and ledger expenses', /1\s*做饭次数/.test(month.summary) && /¥119/.test(month.summary) && /常做：番茄炒蛋×1/.test(month.top) && month.rows === 2, JSON.stringify({ summary:month.summary.replace(/\n/g,' '), top:month.top, rows:month.rows }));

/* ---------- 9. recipe text import ---------- */
await ev(`(()=>{ document.querySelector('#impText').value='香菇滑鸡\\n食材：鸡腿肉 300g，香菇 5朵，盐 2g\\n步骤：\\n1. 鸡肉切块腌制\\n2. 香菇切片下锅翻炒 8 分钟'; document.querySelector('#impCat').value='菜类'; document.querySelector('#impParse').click(); return true; })()`);
await sleep(150);
const preview = await ev(`({ show:!!document.querySelector('#impSave'), name:document.querySelector('#impName')?.value, tags:document.querySelector('#impPreview')?.innerText||'' })`);
await ev(`document.querySelector('#impSave').click()`); await sleep(200);
const imp = await ev(`(()=>{ const d=state.dishes.find(x=>x.name==='香菇滑鸡'); return { found:!!d, ing:d?.ingredients?.length, steps:d?.steps, cat:d?.cat, count:state.dishes.length }; })()`);
ok('v3.114 pasted recipe text parses and imports dish', preview.show && preview.name === '香菇滑鸡' && /鸡腿肉/.test(preview.tags) && imp.found && imp.ing === 3 && /鸡肉切块/.test(imp.steps) && imp.cat === '菜类', JSON.stringify({ preview, imp }));

/* ---------- 10. export/print HTML ---------- */
await ev(`(()=>{ document.querySelector('#v-tools') && (document.querySelector('[data-view="tools"]').click()); document.querySelector('#htmlWeekBtn').click(); document.querySelector('#htmlRecipesBtn').click(); document.querySelector('#printWeekBtn').click(); return true; })()`);
await sleep(150);
const exp = await ev(`({ files:window.__v3114.files, printArea:(document.querySelector('#printArea')?.innerText||'').slice(0,80) })`);
ok('v3.114 printable/export HTML covers week & recipes and fills print area', exp.files.length === 3 && exp.files.some(f=>/本周菜单/.test(f.name)) && exp.files.some(f=>/菜谱库/.test(f.name)) && /本周菜单/.test(exp.printArea), JSON.stringify(exp));

/* ---------- 11. cook mode auto timer from step ---------- */
await ev(`openCookMode('d1')`); await sleep(200);
await ev(`document.querySelector('#cookNext').click()`); await sleep(180);
const cook = await ev(`({ timer:document.querySelector('#cookTimerText')?.textContent, step:document.querySelector('#cookStepMeta')?.textContent, speak:!!document.querySelector('#cookSpeak') })`);
ok('v3.114 cook mode auto-fills timer from step duration', cook.timer === '05:00' && /步骤 2/.test(cook.step) && cook.speak, JSON.stringify(cook));
await ev(`closeCookMode()`); await sleep(120);

/* ---------- 12. widget sync & backup fields ---------- */
const widget = await ev(`(()=>{ if(window.mm3114Refresh) mm3114Refresh(); const w=window.__v3114.widget.slice(-1)[0]; return { w, today:TimeUtil.today() }; })()`);
ok('v3.114 home widget receives today menu summary', widget.w && /今日菜单/.test(widget.w.title) && widget.w.line2 !== undefined, JSON.stringify(widget));
const backup = await ev(`(async()=>{ const b=await buildFullBackupData(); return { rem:b.reminders?.length, exp:b.expenses?.length, banq:b.banquets?.length, custom:b.shop?.custom?.length, rec:b.shop?.recurring?.length }; })()`);
ok('v3.114 full backup includes reminders/expenses/banquets/shop extras', backup.rem === 1 && backup.exp >= 2 && backup.banq === 1 && backup.custom >= 2 && backup.rec >= 1, JSON.stringify(backup));

await shot('v3114-desktop-tools');
await sleep(120);
const out = { total: results.length, passed: results.filter(r=>r.pass).length, failed: results.filter(r=>!r.pass), errors: errors.slice(0,10) };
console.log(JSON.stringify(out, null, 2));
ws.close();
process.exit(out.failed.length || errors.length ? 1 : 0);
