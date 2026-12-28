// v3.175 浏览器回归：份量换算一致性、成本输入/草稿恢复、书库文件夹扫描与 PDF 导入回调。
const port = Number(process.argv[2] || 9581);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 1000) }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass ? '' : ' :: ' + String(detail).slice(0, 500))); };
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => {
  const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), new Promise(res => setTimeout(() => res({ exceptionDetails: { text: 'evaluate timeout (30s)' } }), 30000))]);
  if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value;
};
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: base + '/?v3171=' + Date.now() });
await sleep(1300);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(2400);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}

const BOOT = await ev(`(()=>JSON.stringify({ inv:typeof MenuInventory, ed:typeof MenuIngredientEditor, dr:typeof MenuDraftExtras, scan:typeof window.onNativeBookFolderScanned, pdfErr:typeof window.onNativePdfImportError, btn:!!document.querySelector('#bookScanFolder') }))()`);
const B = BOOT && BOOT.__error ? { __error: BOOT.__error } : JSON.parse(BOOT || '{}');
ok('v3.175 新模块脚本加载完成：食材编辑器/草稿/扫描回调/PDF 错误回调与扫描按钮均可用',
  !B.__error && B.inv === 'object' && B.ed === 'object' && B.dr === 'object' && B.scan === 'function' && B.pdfErr === 'function' && B.btn === true, JSON.stringify(B));

/* 1) 份量换算：成本、营养、详情面板 */
const S1 = await ev(`(()=>{
  closeModal();
  state.nutritionLibrary = [{ id:'n3171', name:'番茄', per100:{ kcal:18, protein:0.9, fat:0.2, carbs:3.9, fiber:1.2, sodiumMg:5 } }];
  state.shop = { budget:0, prices:{}, unitPrices:{}, custom:[], recurring:[] };
  state.dishes = [{ id:'v3171-serve', name:'份量换算菜', cat:'家常', tags:[], images:[], steps:'', url:'', video:null, servings:4, ingredients:[{ name:'番茄', amount:'400g', cost:20 }] }];
  state.pantry = []; state.pantryLog = []; state.cookHistory = []; state.plans = {};
  save();
  openDetail('v3171-serve');
  const d = state.dishes[0];
  const c4 = MenuInventory.dishCost(d,4), c5 = MenuInventory.dishCost(d,5), c10 = MenuInventory.dishCost(d,10);
  const n4 = MenuInventory.dishNutrition(d,4), n10 = MenuInventory.dishNutrition(d,10);
  const ex = document.querySelector('#dKitchenExtras');
  return JSON.stringify({ c4:{ total:c4.total, per:c4.perServing }, c5:{ total:c5.total, per:c5.perServing }, c10:{ total:c10.total, per:c10.perServing }, n4:n4.kcal, n10:n10.kcal, n4p:n4.protein, n10p:n10.protein, text:ex ? ex.innerText : '' });
})()`);
const R1 = S1 && S1.__error ? { __error: S1.__error } : JSON.parse(S1 || '{}');
ok('v3.175 基准 4 人份且未设默认份量的菜品：详情按 4 人份显示，成本 ¥20 / 每份 ¥5，营养每份 18 千卡',
  !R1.__error && R1.c4.total === 20 && R1.c4.per === 5 && R1.c5.total === 25 && R1.c5.per === 5 && R1.c10.total === 50 && R1.c10.per === 5 &&
  Math.abs(R1.n4 - 18) < 0.01 && Math.abs(R1.n10 - 18) < 0.01 && Math.abs(R1.n4p - 0.9) < 0.01 && Math.abs(R1.n10p - 0.9) < 0.01 &&
  R1.text.includes('¥20') && R1.text.includes('4 人份') && R1.text.includes('每份 ¥5') && R1.text.includes('18'), JSON.stringify(R1));

await ev(`(()=>{ const p=document.querySelector('#dServingPlus'); if(p) p.click(); return true; })()`);
await sleep(120);
const S2 = await ev(`(()=>{
  const d = state.dishes[0];
  const ex = document.querySelector('#dKitchenExtras');
  const c5 = MenuInventory.dishCost(d,5), n5 = MenuInventory.dishNutrition(d,5), n10 = MenuInventory.dishNutrition(d,10), c10 = MenuInventory.dishCost(d,10);
  return JSON.stringify({ defaultServings:d.defaultServings, servings:d.servings, c5:{ total:c5.total, per:c5.perServing }, c10:{ total:c10.total, per:c10.perServing }, n5:n5.kcal, n10:n10.kcal, text:ex ? ex.innerText : '' });
})()`);
const R2 = S2 && S2.__error ? { __error: S2.__error } : JSON.parse(S2 || '{}');
ok('v3.175 详情切到 5 人份后总成本按 5/4 缩放为 ¥25、每份仍 ¥5，营养每份仍 18 千卡且基准份量不被改写',
  !R2.__error && R2.defaultServings === 5 && R2.servings === 4 && R2.c5.total === 25 && R2.c5.per === 5 && R2.c10.total === 50 && R2.c10.per === 5 &&
  Math.abs(R2.n5 - 18) < 0.01 && Math.abs(R2.n10 - 18) < 0.01 && R2.text.includes('5 人份') && R2.text.includes('¥25') && R2.text.includes('每份 ¥5'), JSON.stringify(R2));

/* 2) 布尔/非法成本不再被当成 0 元人工成本 */
const BC = await ev(`(()=>{
  state.shop.unitPrices = {};
  const d = { id:'v3171-bool', name:'布尔成本', servings:2, ingredients:[{ name:'盐', amount:'1g', cost:false },{ name:'糖', amount:'1g', cost:true },{ name:'油', amount:'1g', cost:'1e2' }] };
  const c = MenuInventory.dishCost(d,2);
  return JSON.stringify({ items:c.items.length, missing:c.missingPrice.map(x=>x.name) });
})()`);
const RB = BC && BC.__error ? { __error: BC.__error } : JSON.parse(BC || '{}');
ok('v3.175 dishCost 忽略布尔/科学计数法成本字段，按缺少单价处理而不是算作 0 元',
  !RB.__error && RB.items === 0 && ['盐','糖','油'].every(n => RB.missing.includes(n)), JSON.stringify(RB));

/* 3) 库存扣减按目标/基准份数换算 */
const AC = await ev(`(()=>{
  closeModal();
  state.pantry = []; state.pantryLog = []; state.cookHistory = []; state.plans = {};
  const d = { id:'v3171-cook', name:'扣减测试菜', cat:'家常', ingredients:[{ name:'番茄', amount:'200g' }], servings:2, defaultServings:3 };
  state.dishes.push(d);
  MenuInventory.add({ name:'番茄', qty:1000, unit:'g', price:1, priceUnit:'g' });
  state.cookHistory.push({ id:'ch3171', dishId:d.id, dishName:d.name, date:TimeUtil.today(), at:new Date().toISOString(), servings:3 });
  const inv = MenuInventory.afterCook(d,3);
  const left = (state.pantry.find(x => x.name === '番茄') || {}).qty;
  return JSON.stringify({ deducted:inv.deducted, left, served:state.cookHistory[0].served });
})()`);
const RC = AC && AC.__error ? { __error: AC.__error } : JSON.parse(AC || '{}');
ok('v3.175 2 人份菜谱按 3 人份做饭时库存扣减 300g（按 1.5 倍），剩余 700g',
  !RC.__error && RC.deducted && RC.deducted.length === 1 && RC.deducted[0].qty === 300 && RC.deducted[0].unit === 'g' && RC.left === 700 && RC.served === 3, JSON.stringify(RC));

/* 4) 周菜单缺料：份数缩放 + 单位归一合并 */
const WS = await ev(`(()=>{
  state.pantry = []; state.pantryLog = []; state.plans = {};
  const today = TimeUtil.today();
  const a = { id:'wsA', name:'菜A', cat:'家常', ingredients:[{ name:'番茄', amount:'200g' }], servings:2, defaultServings:3 };
  const b = { id:'wsB', name:'菜B', cat:'家常', ingredients:[{ name:'番茄', amount:'1斤' }], servings:2 };
  state.dishes = [a,b]; state.plans[today] = { breakfast:[], lunch:['wsA'], dinner:[] };
  const s1 = MenuInventory.weekShortage([today]);
  MenuInventory.add({ name:'番茄', qty:500, unit:'g' });
  state.plans[today].lunch = ['wsA','wsB'];
  const s2 = MenuInventory.weekShortage([today]);
  return JSON.stringify({ s1, s2 });
})()`);
const RW = WS && WS.__error ? { __error: WS.__error } : JSON.parse(WS || '{}');
ok('v3.175 周菜单缺料按 3/2 份数缩放，并把 200g 与 1斤 合并为 800g；库存 500g 时缺 300g',
  !RW.__error && Array.isArray(RW.s1) && RW.s1.length === 1 && RW.s1[0].qty === 300 && RW.s1[0].unit === 'g' &&
  Array.isArray(RW.s2) && RW.s2.length === 1 && RW.s2[0].qty === 300 && RW.s2[0].unit === 'g', JSON.stringify(RW));

/* 5) 成本输入文本化：12. 中间态、非法恢复、规范草稿保留成本、基准份量切换不重复乘系数 */
const ED = await ev(`(()=>{
  closeModal(); MenuDraftExtras.clearSnap();
  openForm(null);
  document.querySelector('#fName').value = '成本输入与草稿测试菜';
  document.querySelector('#ingName').value = '番茄'; document.querySelector('#ingAmount').value = '2个'; document.querySelector('#ingAdd').click();
  const inp = document.querySelector('#ingBox [data-ing-cost]');
  const sum = document.querySelector('#ingCostSummary');
  const meta = { type:inp.type, inputmode:inp.getAttribute('inputmode'), autocomplete:inp.getAttribute('autocomplete') };
  const fire = (el, n) => el.dispatchEvent(new Event(n, { bubbles:true }));
  inp.value = '5.5'; fire(inp,'input'); fire(inp,'change');
  const after55 = { cost:tempIngredients[0].cost, summary:sum.textContent, val:inp.value };
  inp.value = '12.'; fire(inp,'input');
  const dotInput = { cost:tempIngredients[0].cost, summary:sum.textContent, bad:inp.classList.contains('is-invalid') };
  fire(inp,'change');
  const dotChange = { cost:tempIngredients[0].cost, val:inp.value, summary:sum.textContent, bad:inp.classList.contains('is-invalid') };
  inp.value = '12.345'; fire(inp,'input');
  const badInput = { cost:tempIngredients[0].cost, bad:inp.classList.contains('is-invalid') };
  fire(inp,'change');
  const badChange = { cost:tempIngredients[0].cost, val:inp.value, toast:[...document.querySelectorAll('.toast')].map(x=>x.textContent).join('|') };
  inp.value = '-3'; fire(inp,'input');
  MenuDraftExtras.tick();
  const snap = MenuDraftExtras.readSnap();
  const draftCost = snap && snap.payload && snap.payload.ingredients && snap.payload.ingredients[0] ? snap.payload.ingredients[0].cost : null;
  fire(inp,'change');
  inp.value = '5.5'; fire(inp,'input'); fire(inp,'change');
  const sv = document.querySelector('#fServings'); sv.value = '4'; fire(sv,'input');
  const summaryAt4 = sum.textContent;
  document.querySelector('#fSave').click();
  const saved = (state.dishes || []).find(d => d.name === '成本输入与草稿测试菜');
  const c4 = saved ? MenuInventory.dishCost(saved,4) : null, c8 = saved ? MenuInventory.dishCost(saved,8) : null;
  return JSON.stringify({ meta, after55, dotInput, dotChange, badInput, badChange, draftCost, summaryAt4,
    saved: saved ? { servings:saved.servings, ingredients:saved.ingredients, total4:c4.total, per4:c4.perServing, total8:c8.total } : null });
})()`);
const RE = ED && ED.__error ? { __error: ED.__error } : JSON.parse(ED || '{}');
ok('v3.175 成本输入为 decimal 文本键盘；输入 12. 实时记为 12，非法 12.345 失焦恢复并提示，不再清空成本',
  !RE.__error && RE.meta.type === 'text' && RE.meta.inputmode === 'decimal' && RE.meta.autocomplete === 'off' &&
  RE.after55.cost === 5.5 && RE.dotInput.cost === 12 && RE.dotInput.bad === false && RE.dotChange.cost === 12 && RE.dotChange.val === '12' && RE.dotChange.bad === false &&
  RE.badInput.cost === 12 && RE.badInput.bad === true && RE.badChange.cost === 12 && RE.badChange.val === '12' && RE.badChange.toast.includes('0～999999.99'), JSON.stringify(RE));
ok('v3.175 非法中间态自动保存仍写入规范成本 12；编辑台成本合计按表单基准份量计算，保存后 4 人份 ¥5.5、8 人份 ¥11',
  !RE.__error && RE.draftCost === 12 && RE.summaryAt4.includes('5.50') && RE.saved && RE.saved.servings === 4 &&
  JSON.stringify(RE.saved.ingredients) === JSON.stringify([{ name:'番茄', amount:'2个', cost:5.5 }]) && RE.saved.total4 === 5.5 && RE.saved.per4 === 1.38 && RE.saved.total8 === 11, JSON.stringify(RE));

/* 6) 崩溃恢复：编辑已有菜品保留 editId 与视频引用，恢复后更新原菜品而不是新增重复项 */
const RC2 = await ev(`(()=>{
  closeModal(); MenuDraftExtras.clearSnap();
  const beforeCount = state.dishes.length;
  state.dishes.push({ id:'v3171-edit', name:'恢复前菜名', cat:'家常', tags:[], ingredients:[{ name:'番茄', amount:'2个', cost:5.5 }], steps:'', images:[], servings:2, video:{ name:'演示.mp4', size:321, url:'http://127.0.0.1:9/media/videos/demo.mp4' } });
  const pushCount = state.dishes.length;
  openForm('v3171-edit');
  document.querySelector('#fName').value = '恢复后的菜名';
  const cap = MenuDraftExtras.captureEditor();
  const snap = { kind:'dish', at:Date.now(), payload:cap.payload };
  const capInfo = { editId:cap.payload.editId, video:cap.payload.video && cap.payload.video.url, orig:cap.payload.originalVideoUrl, ing:cap.payload.ingredients };
  closeModal();
  localStorage.setItem(MenuDraftExtras.AUTOSAVE_KEY, JSON.stringify(snap));
  MenuDraftExtras.offerRecovery();
  const recoverBtn = document.querySelector('#autosaveRecover');
  if(recoverBtn) recoverBtn.click();
  const heading = (document.querySelector('#sheet h3') || {}).textContent || '';
  const nameVal = (document.querySelector('#fName') || {}).value || '';
  document.querySelector('#fSave').click();
  const found = state.dishes.filter(x => x.id === 'v3171-edit');
  const afterCount = state.dishes.length;
  MenuDraftExtras.clearSnap();
  const vd = validateDish({ id:'vd1', name:'校验菜', servings:2, ingredients:[{ name:'盐', amount:'1g', cost:false },{ name:'糖', amount:'1g', cost:true },{ name:'油', amount:'1g', cost:'2.5' },{ name:'醋', amount:'1g', cost:'1e2' }] });
  return JSON.stringify({ beforeCount, pushCount, afterCount, capInfo, heading, nameVal, foundCount:found.length, foundName:found[0] && found[0].name, foundVideo:found[0] && found[0].video && found[0].video.url, foundCost:found[0] && found[0].ingredients[0] && found[0].ingredients[0].cost, vd:vd.ingredients });
})()`);
const RR = RC2 && RC2.__error ? { __error: RC2.__error } : JSON.parse(RC2 || '{}');
ok('v3.175 自动保存草稿带 editId、视频引用与规范成本；崩溃恢复以编辑模式打开，保存后原菜品被更新且总数不增加',
  !RR.__error && RR.capInfo.editId === 'v3171-edit' && RR.capInfo.video === 'http://127.0.0.1:9/media/videos/demo.mp4' && RR.capInfo.orig === RR.capInfo.video &&
  JSON.stringify(RR.capInfo.ing) === JSON.stringify([{ name:'番茄', amount:'2个', cost:5.5 }]) && RR.heading.includes('编辑') && RR.nameVal === '恢复后的菜名' &&
  RR.afterCount === RR.pushCount && RR.foundCount === 1 && RR.foundName === '恢复后的菜名' && RR.foundVideo === RR.capInfo.video && RR.foundCost === 5.5, JSON.stringify(RR));
ok('v3.175 validateDish 清洗食材成本时忽略布尔与非法字符串，仅保留合法数字',
  !RR.__error && JSON.stringify(RR.vd) === JSON.stringify([{ name:'盐', amount:'1g' },{ name:'糖', amount:'1g' },{ name:'油', amount:'1g', cost:2.5 },{ name:'醋', amount:'1g' }]), JSON.stringify(RR.vd));

/* 7) 书库文件夹扫描：通过原生回调协议逐本导入，跳过重复与不支持文件 */
const BS = await ev(`(async()=>{
  closeModal();
  state.books = [{ id:'existing1', name:'已存在的书.txt', format:'txt', size:5, kind:'text', path:'', contentSize:5 }];
  let cleared = 0;
  const b64 = s => btoa(unescape(encodeURIComponent(s)));
  const enc = s => new TextEncoder().encode(s).length;
  window.AndroidBridge = {
    pickBookFolder(){ setTimeout(()=>window.onNativeBookFolderScanned(JSON.stringify({ ok:true, folder:'我的书库', files:[
      { index:0, name:'新书一.txt', size:enc('第一章 你好'), ext:'txt' },
      { index:1, name:'已存在的书.txt', size:5, ext:'txt' },
      { index:2, name:'损坏空书.txt', size:0, ext:'txt' },
      { index:3, name:'新书二.md', size:enc('# 第二章'), ext:'md' }
    ], skipped:{ pdf:1, unsupported:2, large:0, errors:0, limit:0 } })), 20); },
    readBookScanFile(i){ return Promise.resolve(i === 0 ? b64('第一章 你好') : i === 2 ? '' : b64('# 第二章')); },
    clearBookScan(){ cleared++; return Promise.resolve(true); }
  };
  const btn = document.querySelector('#bookScanFolder'); btn.click();
  const during = { disabled:btn.disabled, text:document.querySelector('#bookStatus').textContent };
  for(let i=0;i<60 && btn.disabled;i++) await new Promise(r=>setTimeout(r,50));
  const snap = await new Promise(r=>setTimeout(()=>r(null),30));
  const books = (state.books || []).map(b=>({ id:b.id, name:b.name, format:b.format, size:b.size }));
  return JSON.stringify({ during, cleared, disabledAfter:btn.disabled, status:document.querySelector('#bookStatus').textContent, books });
})()`);
const RB2 = BS && BS.__error ? { __error: BS.__error } : JSON.parse(BS || '{}');
ok('v3.175 扫描文件夹按钮调用原生选择器，逐本解析 TXT/MD 加入书库，重复/错误文件计入失败，原生暂存被清理',
  !RB2.__error && RB2.during.disabled === true && RB2.cleared === 1 && RB2.disabledAfter === false &&
  RB2.books.length === 3 && RB2.books.some(b => b.name === '新书一.txt' && b.size === 16) && RB2.books.some(b => b.name === '新书二.md') &&
  RB2.status.includes('新增 2 本') && RB2.status.includes('重复 1 本') && RB2.status.includes('失败 1 本') && RB2.status.includes('PDF'), JSON.stringify(RB2));

const BC2 = await ev(`(async()=>{
  const before = (state.books || []).length;
  await window.onNativeBookFolderScanned(JSON.stringify({ ok:true, folder:'空目录', files:[], skipped:{ pdf:2, unsupported:1, large:0, errors:0, limit:0 } }));
  const status = document.querySelector('#bookStatus').textContent;
  const after = (state.books || []).length;
  await window.onNativeBookFolderScanned(JSON.stringify({ ok:true, folder:'全重复', files:[{ index:9, name:'新书一.txt', size:new TextEncoder().encode('第一章 你好').length, ext:'txt' }], skipped:{} }));
  const status2 = document.querySelector('#bookStatus').textContent;
  return JSON.stringify({ before, after, status, status2 });
})()`);
const RB3 = BC2 && BC2.__error ? { __error: BC2.__error } : JSON.parse(BC2 || '{}');
ok('v3.175 空目录只提示发现 PDF/不支持格式且不增书；全部重复时不重复入库',
  !RB3.__error && RB3.before === RB3.after && RB3.status.includes('未找到可导入的书籍') && RB3.status.includes('2 个 PDF') && RB3.status2.includes('新增 0 本') && RB3.status2.includes('重复 1 本'), JSON.stringify(RB3));

/* 8) PDF 导入：桥接支持时按钮进入渲染状态，取消/错误回调释放 UI 并提示 */
const PD = await ev(`(async()=>{
  let calls = 0;
  window.AndroidBridge = { pickPdfBook(){ calls++; return Promise.resolve(true); } };
  const info = document.querySelector('#pdfImportInfo'); const btn = document.querySelector('#bookPdfNative');
  btn.click();
  const shown = info.style.display !== 'none' ? info.textContent : '';
  window.onNativePdfImportCancelled();
  const afterCancel = info.style.display === 'none';
  btn.click();
  window.onNativePdfImportError('文件已加密');
  const afterErr = { hidden: info.style.display === 'none', toast:[...document.querySelectorAll('.toast')].map(x=>x.textContent).join('|') };
  return JSON.stringify({ calls, shown, afterCancel, afterErr });
})()`);
const RP = PD && PD.__error ? { __error: PD.__error } : JSON.parse(PD || '{}');
ok('v3.175 添加 PDF 按钮在原生桥可用时调用 pickPdfBook，取消/错误回调会关闭进度提示；错误回调显示原因',
  !RP.__error && RP.calls === 2 && RP.shown.includes('请选择 PDF 文件') && RP.afterCancel === true && RP.afterErr.hidden === true && RP.afterErr.toast.includes('PDF 导入失败：文件已加密'), JSON.stringify(RP));

const failed = results.filter(r => !r.pass);
console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.map(r => r.name), errors: [] }));
process.exit(failed.length ? 1 : 0);
