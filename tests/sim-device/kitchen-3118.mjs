// v3.118 kitchen loop tests: inventory batches + FIFO + ledger + shopping check-in + cook deduction +
// shortage -> shopping + leftovers + expiry reminder + revert + waste + cost/nutrition +
// allergen auto tags + stock-aware smart week + board + LAN sync of pantryLog + persistence.
// Usage: node kitchen-3118.mjs <cdp-port> <base-url> <artifacts-dir>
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
  window.__k3118 = { reminders: [], widget: [], files: [] };
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; }, vibrate(){ return true; },
    scheduleReminder(json){ try{ window.__k3118.reminders.push(JSON.parse(json)); }catch(e){} },
    cancelAllReminders(){ window.__k3118.reminders = []; },
    requestNotificationPermission(){ return true; },
    testReminderNotification(){ return true; },
    updateWidget(json){ try{ window.__k3118.widget.push(JSON.parse(json)); }catch(e){} },
    setKeepScreenOn(){ return true; },
    saveFileEx(name, b64, kind){ window.__k3118.files.push({ name:String(name||''), bytes:String(b64||'').length, kind:String(kind||'') }); return true; }
  };
` });
await send('Page.navigate', { url: base + '/?k3118=' + Date.now() });
await sleep(900);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(2000);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}

/* ---------- 0. module loaded ---------- */
const boot = await ev(`({ inv: !!window.MenuInventory, ver: window.MenuInventory && window.MenuInventory._version, sync: !!(window.__menuSync && window.__menuSync.entities), entities: window.__menuSync ? window.__menuSync.entities : [] })`);
ok('v3.118 kitchen module loaded + sync entities extended', boot.inv && boot.ver === '3.130' && boot.sync && boot.entities.includes('pantryLog') && boot.entities.includes('leftovers'), JSON.stringify(boot));

/* ---------- 1. units ---------- */
const units = await ev(`(()=>{ const M=MenuInventory; return {
  a:M.parseAmount('6个'), b:M.parseAmount('100 g'), c:M.parseAmount('适量'), d:M.parseAmount('1.5斤'), e:M.parseAmount('2 汤匙'),
  c1:M.convert(1,'kg','g'), c2:M.convert(1,'斤','g'), c3:M.convert(1,'kg','斤'), c4:M.convert(500,'g','kg'), c5:M.convert(2,'个','只'), c6:M.convert(2,'个','个'), c7:M.convert(1,'kg','ml'), c8:M.convert(1,'l','ml'), c9:M.convert(1,'两','g')
}; })()`);
ok('v3.118 amount parser handles count/mass/volume/loose', units.a.qty === 6 && units.a.unit === '个' && !units.a.loose && units.b.qty === 100 && units.b.unit === 'g' && units.c.loose === true && units.d.qty === 1.5 && units.d.unit === '斤' && units.e.unit === '汤匙', JSON.stringify(units));
ok('v3.118 unit conversion same-dimension only', units.c1 === 1000 && units.c2 === 500 && units.c3 === 2 && units.c4 === 0.5 && units.c9 === 50 && units.c5 === null && units.c7 === null && units.c8 === 1000 && units.c6 === 2, JSON.stringify(units));

/* ---------- 2. FIFO + expiry skip + mismatch + shortage ---------- */
const fifo = await ev(`(()=>{ const M=MenuInventory; const d=TimeUtil.today();
  state.pantry=[]; state.pantryLog=[]; state.reminders=[]; state.household={leftoverDays:2,expiryReminder:true,expiryTime:'09:00',soonDays:3};
  const b1=M.add({name:'鸡蛋',qty:6,unit:'个',expiry:TimeUtil.addDays(d,2),price:1,priceUnit:'个'});
  const b2=M.add({name:'鸡蛋',qty:4,unit:'个',expiry:TimeUtil.addDays(d,5)});
  const b3=M.add({name:'牛奶',qty:500,unit:'ml',expiry:TimeUtil.addDays(d,-1)});
  const b4=M.add({name:'面粉',qty:500,unit:'g',expiry:TimeUtil.addDays(d,20)});
  const r1=M.consume('鸡蛋',7,'个',{cookHistoryId:'chA',dishId:'dA'});
  const left=state.pantry.filter(x=>x.name==='鸡蛋').map(x=>({qty:x.qty,exp:x.expiry}));
  const r1b=M.consume('鸡蛋',1,'个',{cookHistoryId:'chA',dishId:'dA'});
  const r2=M.consume('牛奶',200,'ml',{cookHistoryId:'chB'});
  const r3=M.consume('面粉',2,'个',{cookHistoryId:'chC'});
  const r4=M.consume('鸡蛋',10,'个',{cookHistoryId:'chD'});
  return { firstDeducted:r1.deducted, firstOk:r1.ok, firstShortage:r1.shortage, left, dedup:r1b.deduplicated, dedupDeducted:r1b.deducted,
    milk:{ok:r2.ok,ded:r2.deducted,skipped:r2.expiredSkipped.length,qtyStill:(state.pantry.find(x=>x.name==='牛奶')||{}).qty},
    flour:{ok:r3.ok,ded:r3.deducted,mis:r3.mismatch.length,reason:r3.reason,qty:(state.pantry.find(x=>x.name==='面粉')||{}).qty},
    short:{ok:r4.ok,ded:r4.deducted,short:r4.shortage},
    logOut: state.pantryLog.filter(e=>e.type==='out').length, logIn: state.pantryLog.filter(e=>e.type==='in').length };
})()`);
ok('v3.118 FIFO deducts earliest expiry batch first', fifo.firstDeducted === 7 && fifo.firstOk && fifo.firstShortage === 0 && fifo.left.length === 1 && fifo.left[0].qty === 3, JSON.stringify(fifo));
ok('v3.118 same cookHistoryId consume is idempotent', fifo.dedup === true && fifo.dedupDeducted === 0, JSON.stringify(fifo));
ok('v3.118 expired batch skipped and not deducted', fifo.milk.ok === false && fifo.milk.ded === 0 && fifo.milk.skipped === 1 && fifo.milk.qtyStill === 500, JSON.stringify(fifo.milk));
ok('v3.118 cross-dimension unit mismatch refused without deduction', fifo.flour.ok === false && fifo.flour.ded === 0 && fifo.flour.mis === 1 && fifo.flour.reason === 'unit_mismatch' && fifo.flour.qty === 500, JSON.stringify(fifo.flour));
ok('v3.118 partial stock returns shortage', fifo.short.ok === true && fifo.short.ded === 3 && fifo.short.short === 7, JSON.stringify(fifo.short));
ok('v3.118 ledger records in/out entries', fifo.logOut >= 3 && fifo.logIn === 4, JSON.stringify({ out: fifo.logOut, in: fifo.logIn }));

/* ---------- 3. revert / waste ---------- */
const rw = await ev(`(()=>{ const M=MenuInventory; const d=TimeUtil.today();
  state.pantry=[]; state.pantryLog=[];
  M.add({name:'番茄',qty:300,unit:'g',expiry:TimeUtil.addDays(d,3),price:3,priceUnit:'斤'});
  M.add({name:'土豆',qty:2,unit:'斤',price:4,priceUnit:'斤'});
  const r=M.consume('番茄',200,'g',{cookHistoryId:'chR'});
  const rv=M.revert(r.txId);
  const after=(state.pantry.find(x=>x.name==='番茄')||{}).qty;
  const rv2=M.revert(r.txId);
  const potato=state.pantry.find(x=>x.name==='土豆');
  const w=M.waste(potato.id);
  const logRevert=state.pantryLog.filter(e=>e.type==='revert').length;
  const logWaste=state.pantryLog.filter(e=>e.type==='waste');
  return { tx:r.txId, deducted:r.deducted, rv, after, rv2, waste:{ok:w.ok,cost:w.cost}, leftPotato:!!state.pantry.find(x=>x.name==='土豆'), logRevert, wasteN:logWaste.length, wasteCost: logWaste[0] && logWaste[0].cost };
})()`);
ok('v3.118 revert restores stock and is one-shot', rw.deducted === 200 && rw.rv.ok && rw.rv.reverted === 1 && rw.after === 300 && rw.rv2.deduplicated === true && rw.rv2.reverted === 0 && rw.logRevert === 1, JSON.stringify(rw));
ok('v3.118 waste removes batch and records cost ledger', rw.waste.ok && rw.waste.cost === 8 && !rw.leftPotato && rw.wasteN === 1 && rw.wasteCost === 8, JSON.stringify(rw));

/* ---------- 4. legacy migration ---------- */
const mig = await ev(`(()=>{ state.pantry=[{id:'old1',name:'土豆',amount:'3个',expiry:'',addedAt:'2026-01-01T00:00:00.000Z'},{id:'old2',name:'盐',amount:'适量'},{id:'old3',name:'葱',amount:'2'}];
  MenuInventory.ensure();
  return state.pantry.map(p=>({id:p.id,qty:p.qty,unit:p.unit,loose:!!p.loose,hasPrice:p.price===0}));
})()`);
ok('v3.118 legacy pantry items migrate to qty/unit', mig[0].qty === 3 && mig[0].unit === '个' && mig[1].qty === 1 && mig[1].unit === '份' && mig[1].loose === true && mig[2].qty === 2 && mig[2].unit === '份', JSON.stringify(mig));

/* ---------- 5. allergen auto mapping ---------- */
const alg = await ev(`(()=>{ const M=MenuInventory;
  const d1={id:'a1',name:'面包片',ingredients:[{name:'面粉',amount:'100g'},{name:'鸡蛋',amount:'1个'},{name:'牛奶',amount:'50ml'}]};
  const d2={id:'a2',name:'花生鸡丁',ingredients:[{name:'花生酱',amount:'2勺'},{name:'鸡胸肉',amount:'200g'}]};
  state.profiles=[{id:'p1',name:'小明',allergens:['花生','麸质'],avoid:['香菜']},{id:'p2',name:'妈妈',allergens:['奶'],avoid:[]}];
  state.diet={allergens:['蛋'],avoid:[]};
  return { tags1:M.autoAllergens(d1), tags2:M.autoAllergens(d2), p1:M.profileHits(state.profiles[0],d1), p1b:M.profileHits(state.profiles[0],d2),
    p2:M.profileHits(state.profiles[1],d1), fam:M.familyHits(d1).map(x=>x.profile.name+':'+x.hits.join('+')), diet:M.dishDietHits(d1) };
})()`);
ok('v3.118 auto allergen tags from ingredients', alg.tags1.includes('麸质') && alg.tags1.includes('蛋') && alg.tags1.includes('奶') && alg.tags2.includes('花生') && !alg.tags2.includes('鱼'), JSON.stringify(alg));
ok('v3.118 profile/diet hits include auto allergen tags', alg.p1.includes('麸质') && alg.p1b.includes('花生') && alg.p2.includes('奶') && alg.fam.some(x=>/小明/.test(x)) && alg.diet.includes('蛋'), JSON.stringify(alg));

/* ---------- 6. cost & nutrition ---------- */
const cost = await ev(`(()=>{ const M=MenuInventory;
  state.nutritionLibrary=[{id:'n1',name:'番茄',per100:{kcal:18,protein:0.9,fat:0.2,carbs:3.9,fiber:1.2,sodiumMg:5}}];
  const dish={id:'c1',name:'番茄炒蛋',ingredients:[{name:'番茄',amount:'200g'},{name:'鸡蛋',amount:'2个'}],defaultServings:2,servings:2};
  state.shop.unitPrices={};
  const c0=M.dishCost(dish,2);
  M.setUnitPrice('番茄',3,'斤'); M.setUnitPrice('鸡蛋',1,'个');
  const c1=M.dishCost(dish,2); const c2=M.dishCost(dish,4);
  const n1=M.dishNutrition(dish,2);
  return { c0missing:c0.missingPrice.map(x=>x.name), total:c1.total, per:c1.perServing, complete:c1.complete, double:c2.total, kcal:n1.kcal, protein:n1.protein, matched:n1.matched, avail:n1.available };
})()`);
ok('v3.118 dish cost: missing prices reported, total/per-serving computed', cost.c0missing.includes('番茄') && cost.c0missing.includes('鸡蛋') && cost.total === 3.2 && cost.per === 1.6 && cost.complete && cost.double === 6.4, JSON.stringify(cost));
ok('v3.118 dish nutrition estimates per serving from local library', cost.avail && cost.matched === 1 && Math.abs(cost.kcal - 18) < 0.01 && Math.abs(cost.protein - 0.9) < 0.01, JSON.stringify(cost));

/* ---------- 7. cook flow: recordCook -> deduction -> modal -> shortage -> shopping -> leftovers ---------- */
const cook = await ev(`(async()=>{ const M=MenuInventory; const d=TimeUtil.today(); const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  state.profiles=[]; state.diet={allergens:[],avoid:[]};
  state.pantry=[]; state.pantryLog=[]; state.cookHistory=[]; state.leftovers=[]; state.reminders=[]; state.shop={budget:0,prices:{},custom:[],recurring:[]};
  state.dishes=[{id:'d1',name:'番茄炒蛋',cat:'菜类',tags:[],ingredients:[{name:'番茄',amount:'200g'},{name:'鸡蛋',amount:'2个'},{name:'盐',amount:'适量'}],steps:'1. 切\\n2. 炒',images:[],cookMinutes:10,defaultServings:2,servings:2}];
  M.add({name:'番茄',qty:300,unit:'g',expiry:TimeUtil.addDays(d,2)});
  M.add({name:'鸡蛋',qty:2,unit:'个',expiry:TimeUtil.addDays(d,4)});
  save();
  recordCook(state.dishes[0], 2);
  await sleep(120);
  const ch=state.cookHistory[state.cookHistory.length-1];
  const inv1=JSON.parse(JSON.stringify(ch.inventory));
  const sheetTxt=document.querySelector('#sheet')?.innerText||'';
  const modalShown=document.querySelector('#modal')?.classList.contains('show');
  const tomatoAfter=(state.pantry.find(x=>x.name==='番茄')||{}).qty;
  const eggGone=!state.pantry.find(x=>x.name==='鸡蛋');
  document.querySelector('#kkDone') && document.querySelector('#kkDone').click(); await sleep(60);
  // 第二次做菜：库存只剩番茄 100g，缺 100g 番茄 + 2 个鸡蛋
  recordCook(state.dishes[0], 2);
  await sleep(120);
  const inv2=JSON.parse(JSON.stringify(state.cookHistory[state.cookHistory.length-1].inventory));
  const sheetTxt2=document.querySelector('#sheet')?.innerText||'';
  const addBtn=document.querySelector('#kkAddShop'); if(addBtn) addBtn.click();
  await sleep(120);
  const customAfter=JSON.parse(JSON.stringify(state.shop.custom||[]));
  // 第三次做菜：记剩菜（做 2 份吃 1 份）
  recordCook(state.dishes[0], 2);
  await sleep(120);
  const eat=document.querySelector('#kkEatNum'); if(eat) eat.value='1';
  const mk=document.querySelector('#kkMakeLeftover'); if(mk) mk.click();
  await sleep(150);
  return { inv:inv1, modalShown, hasDeductText:/已从库存扣减/.test(sheetTxt), hasManual:/适量|未写份量/.test(sheetTxt), tomatoAfter, eggGone,
    inv2, hasShortageText:/缺料/.test(sheetTxt2), customAfter,
    leftovers: state.leftovers.map(x=>({name:x.dishName, portions:x.portions, expiry:x.expiry, expOk: x.expiry===TimeUtil.addDays(d,2)})) };
})()`);
ok('v3.118 recordCook wrapper deducts stock by servings/FIFO', cook.inv && cook.inv.deducted.length === 2 && cook.tomatoAfter === 100 && cook.eggGone, JSON.stringify(cook.inv));
ok('v3.118 cook result modal lists deduction & skips loose amounts', cook.modalShown && cook.hasDeductText && cook.hasManual && cook.inv.manual.includes('盐'), JSON.stringify({ m: cook.modalShown, t: cook.hasDeductText }));
ok('v3.118 shortage -> add to shopping list (merged custom item)', cook.inv2 && cook.inv2.shortages.length === 2 && cook.hasShortageText && cook.customAfter.some(x => x.name === '番茄' && /100g/.test(x.amount)) && cook.customAfter.some(x => x.name === '鸡蛋' && /2个/.test(x.amount)), JSON.stringify({ s: cook.inv2 && cook.inv2.shortages, c: cook.customAfter }));
ok('v3.118 leftover generated with household default shelf life', cook.leftovers.length >= 1 && cook.leftovers[0].name === '番茄炒蛋' && cook.leftovers[0].portions === 1 && cook.leftovers[0].expOk, JSON.stringify(cook.leftovers));

/* ---------- 8. shopping check-in / out ---------- */
const shopIn = await ev(`(async()=>{ const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  state.pantry=[]; state.pantryLog=[]; state.shop={budget:0,prices:{'番茄':4.5},custom:[],recurring:[],unitPrices:{}};
  state.plans={}; state.plans[TimeUtil.today()]={breakfast:[],lunch:['d1'],dinner:[]};
  document.querySelector('#shopRange').value='today';
  window.mm3114Api.addCustomShopItem('牛奶','2盒');
  renderShopping(); await sleep(80);
  const findRow=(name)=>Array.from(document.querySelectorAll('#shoppingList .shopping-item')).find(r=>r.dataset.name===name);
  const milk=findRow('牛奶');
  let inRes=null;
  if(milk){ const cb=milk.querySelector('input[data-check]'); cb.checked=true; cb.dispatchEvent(new Event('change',{bubbles:true})); await sleep(100);
    inRes=state.pantry.map(b=>({name:b.name,qty:b.qty,unit:b.unit,src:b.source,price:b.price})); }
  let outRes2=null;
  const tomato=findRow('番茄');
  if(tomato){ const cb2=tomato.querySelector('input[data-check]'); cb2.checked=true; cb2.dispatchEvent(new Event('change',{bubbles:true})); await sleep(100);
    const before=state.pantry.filter(b=>b.name==='番茄').length;
    const row2=findRow('番茄');
    const cb3=row2 && row2.querySelector('input[data-check]'); if(cb3){ cb3.checked=false; cb3.dispatchEvent(new Event('change',{bubbles:true})); }
    await sleep(100);
    outRes2={before, after:state.pantry.filter(b=>b.name==='番茄').length, logIn: state.pantryLog.filter(e=>e.type==='in'&&e.name==='番茄').length};
  }
  return { inRes, outRes2, tomatoRowExists: !!tomato, amountTxt: tomato ? (tomato.querySelector('.si-amount')||{}).textContent : '' };
})()`);
ok('v3.118 checking shopping item stocks pantry batch with price', shopIn.inRes && shopIn.inRes.some(b => b.name === '牛奶' && b.qty === 2 && b.unit === '盒' && b.src === 'shopping'), JSON.stringify(shopIn));
ok('v3.118 unchecking removes auto-stocked batch and its in-log', shopIn.outRes2 && shopIn.outRes2.before === 1 && shopIn.outRes2.after === 0 && shopIn.outRes2.logIn === 0 && /200g/.test(shopIn.amountTxt), JSON.stringify(shopIn));

/* ---------- 9. expiry reminder ---------- */
const rem = await ev(`(async()=>{ const sleep=ms=>new Promise(r=>setTimeout(r,ms)); const M=MenuInventory; const d=TimeUtil.today();
  state.pantry=[]; state.reminders=[]; state.household={leftoverDays:2,expiryReminder:true,expiryTime:'09:00',soonDays:3};
  M.add({name:'牛奶',qty:500,unit:'ml',expiry:TimeUtil.addDays(d,1)});
  M.add({name:'豆腐',qty:1,unit:'盒',expiry:TimeUtil.addDays(d,-2)});
  const r1=M.syncExpiryReminder(); await sleep(60);
  const e1=state.reminders.find(r=>r.id==='__expiry__');
  const sched=window.__k3118.reminders.map(x=>x.title||'');
  const n1=state.reminders.length;
  M.waste(state.pantry.find(x=>x.name==='豆腐').id); M.waste(state.pantry.find(x=>x.name==='牛奶').id);
  const r2=M.syncExpiryReminder(); await sleep(60);
  return { changed1:r1.changed, title:e1&&e1.title, repeat:e1&&e1.repeat, auto:e1&&e1.auto, hasSched: sched.some(t=>/临期|过期/.test(t)), n1, changed2:r2.changed, n2:state.reminders.length };
})()`);
ok('v3.118 aggregated expiry reminder created & scheduled, auto removed when clear', rem.changed1 && /2 样/.test(rem.title || '') && /1 样已过期/.test(rem.title || '') && rem.repeat === 'daily' && rem.auto === 'expiry' && rem.n1 === 1 && rem.changed2 && rem.n2 === 0, JSON.stringify(rem));

/* ---------- 10. pantry UI render + XSS ---------- */
const ui = await ev(`(()=>{ const M=MenuInventory; const d=TimeUtil.today();
  state.pantry=[]; state.pantryLog=[]; state.household={leftoverDays:2,expiryReminder:true,expiryTime:'09:00',soonDays:3};
  M.add({name:'<img src=x onerror=window.__xss=1>',qty:1,unit:'个'});
  M.add({name:'鸡蛋',qty:2,unit:'个',expiry:TimeUtil.addDays(d,1)});
  M.add({name:'鸡蛋',qty:6,unit:'个',expiry:TimeUtil.addDays(d,9)});
  renderPantry();
  const box=document.querySelector('#pantryList');
  const tmp=document.createElement('div'); tmp.innerHTML=box.innerHTML;
  return { groups:box.querySelectorAll('.pantry-group').length, batches:box.querySelectorAll('.pantry-batch').length, imgs:tmp.querySelectorAll('img').length, xss:!!window.__xss,
    summary:document.querySelector('#pantrySummary')?.textContent||'', hasWasteBtn:!!box.querySelector('[data-pantry-waste]'), hasDelBtn:!!box.querySelector('[data-pantry-del]'), foot:!!document.querySelector('#kkPantryFoot'), logBox:!!document.querySelector('#pantryLogBox') };
})()`);
ok('v3.118 pantry renders grouped batches with badges and escapes HTML', ui.groups === 2 && ui.batches === 3 && ui.imgs === 0 && !ui.xss && ui.hasWasteBtn && ui.hasDelBtn && ui.foot && ui.logBox && /2 种/.test(ui.summary) && /3 批/.test(ui.summary), JSON.stringify(ui));

/* ---------- 11. dish detail extras (cost/nutrition/allergen) ---------- */
const det = await ev(`(async()=>{ const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  state.shop.unitPrices={}; MenuInventory.setUnitPrice('番茄',3,'斤'); MenuInventory.setUnitPrice('鸡蛋',1,'个');
  openDetail('d1'); await sleep(80);
  const box=document.querySelector('#dKitchenExtras');
  return { exists:!!box, text: box?box.innerText:'' };
})()`);
ok('v3.118 dish detail shows cost/nutrition/allergen panel', det.exists && /成本/.test(det.text) && /¥3\.2/.test(det.text) && /过敏原/.test(det.text) && /蛋/.test(det.text) && /营养/.test(det.text), JSON.stringify(det));
await ev(`closeModal()`); await sleep(60);

/* ---------- 12. smart week with stock ---------- */
const wk = await ev(`(async()=>{ const sleep=ms=>new Promise(r=>setTimeout(r,ms)); const M=MenuInventory; const d=TimeUtil.today();
  state.profiles=[]; state.diet={allergens:[],avoid:[]};
  state.pantry=[]; state.pantryLog=[]; state.plans={};
  state.dishes=[{id:'s1',name:'清炒青菜',cat:'菜类',tags:[],ingredients:[{name:'青菜',amount:'300g'}],steps:'x',cookMinutes:8,servings:2},
    {id:'s2',name:'煎蛋',cat:'菜类',tags:[],ingredients:[{name:'鸡蛋',amount:'2个'}],steps:'x',cookMinutes:6,servings:2},
    {id:'s3',name:'土豆丝',cat:'菜类',tags:[],ingredients:[{name:'土豆',amount:'2个'}],steps:'x',cookMinutes:9,servings:2}];
  M.add({name:'青菜',qty:300,unit:'g',expiry:TimeUtil.addDays(d,1)});
  const bonus=M.stockBonusForDish(state.dishes[0]);
  const bonusNone=M.stockBonusForDish(state.dishes[2]);
  document.querySelector('#smartMaxMin').value=''; document.querySelector('#smartFamilySafe').checked=false; document.querySelector('#smartNoRepeat').checked=true;
  document.querySelector('#weekB').value='1'; document.querySelector('#weekL').value='1'; document.querySelector('#weekD').value='1';
  let soonSeen=false, info='';
  for(let i=0;i<12 && !soonSeen;i++){ document.querySelector('#smartWeekGen').click(); info=document.querySelector('#smartWeekInfo')?.textContent||''; if(/临期优先/.test(info)) soonSeen=true; }
  const days=Object.keys(state.plans).length;
  const mealCount=Object.values(state.plans).reduce((n,p)=>n+(p.breakfast||[]).length+(p.lunch||[]).length+(p.dinner||[]).length,0);
  // shortage -> fill button
  state.plans={}; state.plans[d]={breakfast:[],lunch:['s1'],dinner:[]};
  state.shop={budget:0,prices:{},custom:[],recurring:[],unitPrices:{}};
  M.consume('青菜',200,'g',{txId:'lacksTx'});
  const lacks=M.weekShortage();
  document.querySelector('#kkWeekFill').click(); await sleep(60);
  return { bonus:bonus.bonus, soon:bonus.soon, bonusNone:bonusNone.bonus, soonSeen, info, days, mealCount, lacks, custom:(state.shop.custom||[]).map(x=>x.name+'|'+x.amount) };
})()`);
ok('v3.118 stock bonus favours expiring ingredients', wk.bonus > 3 && wk.soon === 1 && wk.bonusNone === 0, JSON.stringify(wk));
ok('v3.118 smart week still generates 7 days x 3 meals and prefers expiring stock', wk.days === 7 && wk.mealCount === 21 && wk.soonSeen === true && /临期优先/.test(wk.info), JSON.stringify(wk.info));
ok('v3.118 week shortage computed and filled into shopping list', wk.lacks.length === 1 && wk.lacks[0].name === '青菜' && wk.custom.some(x => /^青菜\|200g$/.test(x)), JSON.stringify({ lacks: wk.lacks, custom: wk.custom }));

/* ---------- 13. board / waste stats ---------- */
const board = await ev(`(()=>{ const M=MenuInventory; const d=TimeUtil.today();
  state.pantry=[]; state.pantryLog=[]; state.cookHistory=[];
  M.add({name:'看板食材A',qty:2,unit:'斤',price:5,priceUnit:'斤'});
  const bA=M.add({name:'看板食材B',qty:1,unit:'盒',price:2,priceUnit:'盒'});
  M.consume('看板食材A',1,'斤',{txId:'boardTx',cookHistoryId:'boardCh'});
  M.waste(bA.id);
  state.cookHistory.push({id:'bh1',dishId:'s1',dishName:'清炒青菜',date:d,at:TimeUtil.now(),servings:2});
  const w=M.wasteStats('month'); const b=M.boardStats('month');
  document.querySelector('#analyticsRefresh') && document.querySelector('#analyticsRefresh').click();
  return { w, b };
})()`);
await sleep(120);
const boardDom = await ev(`({ exists:!!document.querySelector('#kkBoard'), text:(document.querySelector('#kkBoard')?.innerText||'').slice(0,160) })`);
ok('v3.118 waste & board stats computed and rendered', board.w.count === 1 && board.w.cost === 2 && board.b.ins === 2 && board.b.outs === 1 && boardDom.exists && /厨房看板/.test(boardDom.text), JSON.stringify({ w: board.w, ins: board.b.ins, outs: board.b.outs, dom: boardDom.exists }));

/* ---------- 14. undo deduction from cook history UI ---------- */
const undo = await ev(`(async()=>{ const sleep=ms=>new Promise(r=>setTimeout(r,ms)); const M=MenuInventory; const d=TimeUtil.today();
  state.pantry=[]; state.pantryLog=[]; state.cookHistory=[]; state.leftovers=[];
  M.add({name:'鸡蛋',qty:10,unit:'个'});
  state.dishes[1]={id:'s2',name:'煎蛋',cat:'菜类',tags:[],ingredients:[{name:'鸡蛋',amount:'2个'}],steps:'x',cookMinutes:6,servings:2};
  recordCook(state.dishes[1], 2); await sleep(120);
  document.querySelector('#kkDone') && document.querySelector('#kkDone').click(); await sleep(60);
  renderCookHistory(); await sleep(80);
  const afterCookQty=(state.pantry.find(x=>x.name==='鸡蛋')||{}).qty;
  const btn=document.querySelector('#kkCookInv [data-kk-undo]');
  if(btn) btn.click(); await sleep(100);
  const restored=(state.pantry.find(x=>x.name==='鸡蛋')||{}).qty;
  const html=document.querySelector('#kkCookInv')?.innerText||'';
  return { afterCookQty, hadBtn:!!btn, restored, html };
})()`);
ok('v3.118 cook history undo button restores stock and marks reverted', undo.afterCookQty === 8 && undo.hadBtn && undo.restored === 10 && /已撤销/.test(undo.html), JSON.stringify(undo));

/* ---------- 15. LAN sync: pantryLog + leftovers + tail throttle + conflict copy ---------- */
const sync = await ev(`(async()=>{ const sleep=ms=>new Promise(r=>setTimeout(r,ms)); const M=MenuInventory;
  saveNow(); await sleep(50);
  M.add({name:'同步测试食材',qty:2,unit:'个'});
  state.pantryLog[state.pantryLog.length-1].note='sync-probe';
  save(); await sleep(30); save();   // 连续两次保存（节流窗口内）
  await sleep(1500);
  const pkg=window.__menuSync.buildPackage(0);
  const hasLog=Array.isArray(pkg.entities.pantryLog) && pkg.entities.pantryLog.some(e=>e.note==='sync-probe');
  const hasLeft=Array.isArray(pkg.entities.leftovers);
  const tailTracked=pkg.entities.pantryLog.some(e=>e.note==='sync-probe' && Number(e.syncAt)>0);
  // conflict copy: same id, remote newer, different device
  const localItem=state.pantry.find(x=>x.name==='同步测试食材');
  localItem.syncAt=1000; localItem.syncDevice='devA';
  const remote={id:localItem.id,name:'同步测试食材',qty:9,unit:'个',amount:'9个',syncAt:2000,syncDevice:'devB'};
  const before=JSON.parse(JSON.stringify(state.pantry.find(x=>x.id===localItem.id)));
  window.__menuSync.mergeArray('pantry',[remote]);
  const after=state.pantry.find(x=>x.id===localItem.id);
  const conflicts=(state.sync.conflicts||[]);
  const lastC=conflicts[conflicts.length-1]||{};
  return { hasLog, hasLeft, tailTracked, mergedQty:after.qty, keptLocal:lastC.local && lastC.local.qty, entity:lastC.entity, origId:lastC.origId===localItem.id };
})()`);
ok('v3.118 sync package carries pantryLog/leftovers and trailing throttle keeps last change', sync.hasLog && sync.hasLeft && sync.tailTracked, JSON.stringify({ a: sync.hasLog, b: sync.hasLeft, c: sync.tailTracked }));
ok('v3.118 mergeConflict keeps local copy in sync.conflicts before overwrite', sync.mergedQty === 9 && sync.keptLocal === 2 && sync.entity === 'pantry' && sync.origId, JSON.stringify(sync));

/* ---------- 16. persistence across reload ---------- */
await ev(`(async()=>{ const M=MenuInventory; const d=TimeUtil.today();
  state.pantry=[]; state.pantryLog=[];
  M.add({name:'持久化番茄',qty:250,unit:'g',expiry:TimeUtil.addDays(d,4),price:3,priceUnit:'斤',source:'manual'});
  M.consume('持久化番茄',50,'g',{cookHistoryId:'chP',dishId:'x',txId:'txP'});
  state.household.leftoverDays=3; state.household.soonDays=5; state.household.expiryTime='08:30';
  save(); await sleep(120); saveNow(); await sleep(300); return true; })()`);
await send('Page.reload', { ignoreCache: true });
await sleep(2000);
const persisted = await ev(`(()=>{ const p=(state.pantry||[]).find(x=>x.name==='持久化番茄')||{}; const inv=(state.cookHistory||[]).filter(c=>c.inventory).pop();
  return { qty:p.qty, unit:p.unit, price:p.price, priceUnit:p.priceUnit, log:(state.pantryLog||[]).filter(e=>e.name==='持久化番茄').length, hh:state.household, inv: !!(inv&&inv.inventory&&inv.inventory.txId), unitPrices: Object.keys((state.shop&&state.shop.unitPrices)||{}).length, mod:!!window.MenuInventory }; })()`);
ok('v3.118 pantry batches / ledger / household / cook inventory persist after reload', persisted.qty === 200 && persisted.unit === 'g' && persisted.price === 3 && persisted.priceUnit === '斤' && persisted.log === 2 && persisted.hh.leftoverDays === 3 && persisted.hh.soonDays === 5 && persisted.hh.expiryTime === '08:30' && persisted.inv && persisted.unitPrices >= 1 && persisted.mod, JSON.stringify(persisted));

/* ---------- 17. performance under large stock ---------- */
const perf = await ev(`(()=>{ const M=MenuInventory; const d=TimeUtil.today();
  state.pantry=[]; state.pantryLog=[];
  for(let i=0;i<1500;i++){ state.pantry.push({id:'pf'+i,name:i%50===0?'高频食材':'食材'+i,qty:100,unit:'g',amount:'100g',expiry:TimeUtil.addDays(d,(i%40)-3),boughtAt:Date.now()-i*1000,createdAt:Date.now()-i,price:0,priceUnit:'g',source:'manual'}); }
  const t0=performance.now(); const r=M.consume('高频食材',30,'g',{cookHistoryId:'perf1',txId:'perfTx'}); const t1=performance.now();
  const t2=performance.now(); M.summary(); M.groups(); const t3=performance.now();
  return { ms:t1-t0, sumMs:t3-t2, ok:r.ok, ded:r.deducted, pool:state.pantry.length };
})()`);
ok('v3.118 consume/summary stay fast on 1500 batches', perf.ok && perf.ded === 30 && perf.ms < 600 && perf.sumMs < 600, JSON.stringify(perf));

/* ---------- 18. network-less full backup includes new fields ---------- */
const bk = await ev(`(async()=>{ const b=await buildFullBackupData(); return { hasLog:Array.isArray(b.pantryLog), len:(b.pantryLog||[]).length, hasHH:!!b.household, hasUP: !!(b.shop&&b.shop.unitPrices) }; })()`);
ok('v3.118 full backup carries pantryLog/household/unitPrices', bk.hasLog && bk.len >= 1 && bk.hasHH && bk.hasUP, JSON.stringify(bk));

await shot('kitchen-3118');
await sleep(120);
const out = { total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass), errors: errors.slice(0, 10) };
console.log(JSON.stringify(out, null, 2));
ws.close();
process.exit(out.failed.length || errors.length ? 1 : 0);