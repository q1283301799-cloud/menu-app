// v3.181 浏览器回归：食材逐项成本编辑/保存/份量换算、厨房成本面板 Enter 重入修复、详细报错日志与错误历史。
const port = Number(process.argv[2] || 9580);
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
await send('Page.navigate', { url: base + '/?v3170=' + Date.now() });
await sleep(1300);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(2400);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}

const boot = await ev(`(()=>{
  const scripts = [...document.scripts].map(s=>s.getAttribute('src')||'');
  const pi = scripts.findIndex(x=>x.includes('/js/ingredient-parser.js'));
  const ei = scripts.findIndex(x=>x.includes('/js/ingredient-editor.js'));
  const di = scripts.findIndex(x=>x.includes('/js/dish-crud.js'));
  const E = window.MenuIngredientEditor || {};
  return JSON.stringify({ editor: typeof E.render, parseCost: typeof E.parseCostText, pi, ei, di, open: typeof openForm, report: typeof reportMenuError });
})()`);
const B = boot && boot.__error ? { __error: boot.__error } : JSON.parse(boot || '{}');
ok('v3.181 食材编辑器模块在 dish-crud 前加载，成本解析与统一错误上报 API 可用',
  !B.__error && B.editor === 'function' && B.parseCost === 'function' && B.pi > 0 && B.ei > B.pi && B.di > B.ei && B.open === 'function' && B.report === 'function', JSON.stringify(B));

const ED = await ev(`(()=>{
  openForm(null);
  const add = (name, amount) => { document.querySelector('#ingName').value = name; document.querySelector('#ingAmount').value = amount; document.querySelector('#ingAdd').click(); };
  add('番茄', '2个'); add('鸡蛋', '3个');
  const inputs = [...document.querySelectorAll('#ingBox [data-ing-cost]')];
  const summaryEl = document.querySelector('#ingCostSummary');
  const initial = { count: inputs.length, vals: inputs.map(x=>x.value), ph: inputs[0] ? inputs[0].placeholder : '', summary: summaryEl ? summaryEl.textContent : '', rows: document.querySelectorAll('#ingBox [data-rm-ing]').length };
  inputs[0].value = '5.5'; inputs[0].dispatchEvent(new Event('input', { bubbles:true })); inputs[0].dispatchEvent(new Event('change', { bubbles:true }));
  const after1 = { list: JSON.parse(JSON.stringify(tempIngredients)), summary: summaryEl.textContent };
  inputs[1].value = '2'; inputs[1].dispatchEvent(new Event('input', { bubbles:true })); inputs[1].dispatchEvent(new Event('change', { bubbles:true }));
  const after2 = { list: JSON.parse(JSON.stringify(tempIngredients)), summary: summaryEl.textContent };
  inputs[1].value = '-3'; inputs[1].dispatchEvent(new Event('input', { bubbles:true }));
  const invalid1 = { cost: tempIngredients[1].cost, cls: inputs[1].className };
  inputs[1].dispatchEvent(new Event('change', { bubbles:true }));
  const invalid2 = { cost: tempIngredients[1].cost, val: inputs[1].value, toast: (document.querySelector('.toast') || {}).textContent || '' };
  document.querySelector('#fName').value = '逐项成本测试菜';
  document.querySelector('#fSave').click();
  const saved = (state.dishes || []).find(d => d.name === '逐项成本测试菜');
  const c2 = saved && window.MenuInventory ? MenuInventory.dishCost(saved, 2) : null;
  const c4 = saved && window.MenuInventory ? MenuInventory.dishCost(saved, 4) : null;
  return JSON.stringify({ initial, after1, after2, invalid1, invalid2, saved: saved ? saved.ingredients : null,
    c2: c2 ? { total:c2.total, items:c2.items, missing:c2.missingPrice } : null, c4: c4 ? { total:c4.total, perServing:c4.perServing } : null });
})()`);
const E1 = ED && ED.__error ? { __error: ED.__error } : JSON.parse(ED || '{}');
ok('v3.181 每个食材行显示成本输入与自动占位，编辑后实时写入食材对象并刷新合计',
  !E1.__error && E1.initial.count === 2 && E1.initial.vals.join('|') === '|' && E1.initial.ph === '自动' && E1.initial.rows === 2 &&
  E1.after1.list[0].cost === 5.5 && E1.after1.list[1].cost === undefined && E1.after1.summary.includes('5.50') && E1.after1.summary.includes('鸡蛋') &&
  E1.after2.list[1].cost === 2 && E1.after2.summary.includes('7.50') && !E1.after2.summary.includes('未定价'), JSON.stringify(E1));
ok('v3.181 非法成本不写入对象，失焦时恢复原值并提示范围；合法成本随菜品保存并按份数换算',
  !E1.__error && E1.invalid1.cost === 2 && E1.invalid1.cls.includes('is-invalid') && E1.invalid2.cost === 2 && E1.invalid2.val === '2' && E1.invalid2.toast.includes('0～999999.99') &&
  JSON.stringify(E1.saved) === JSON.stringify([{ name:'番茄', amount:'2个', cost:5.5 }, { name:'鸡蛋', amount:'3个', cost:2 }]) &&
  E1.c2 && E1.c2.total === 7.5 && E1.c2.items.length === 2 && E1.c2.items.every(x => x.manual) && E1.c2.missing.length === 0 &&
  E1.c4 && E1.c4.total === 15, JSON.stringify(E1));

await ev(`(()=>{
  state.dishes.push({ id:'v3170-detail-bug', name:'成本面板重入回归', cat:(state.cats && state.cats[0]) || '家常菜', tags:[], images:[], steps:'', url:'', video:null, rating:0, favorite:false, ingredients:[{ name:'v3170罕见食材', amount:'1个' }] });
  save();
  window.__v3170errs = [];
  window.addEventListener('error', e => window.__v3170errs.push(String(e.message || (e.error && e.error.message) || e)));
  openDetail('v3170-detail-bug');
  const inp = document.querySelector('#dKitchenExtras input[data-kk-price]');
  window.__v3170reentry = 0;
  if(inp){
    inp.focus(); inp.value = '8';
    const active = document.activeElement;
    const nativeRemove = Element.prototype.remove, nativeRemoveChild = Node.prototype.removeChild;
    let fired = false;
    const trigger = el => {
      if(fired || !el || !el.contains || !active || !el.contains(active)) return;
      fired = true; window.__v3170reentry++;
      active.dispatchEvent(new Event('change', { bubbles:true }));
    };
    Element.prototype.remove = function(){ trigger(this); return nativeRemove.call(this); };
    Node.prototype.removeChild = function(child){ trigger(child); return nativeRemoveChild.call(this, child); };
    try { inp.dispatchEvent(new KeyboardEvent('keydown', { key:'Enter', code:'Enter', keyCode:13, bubbles:true, cancelable:true })); }
    finally { Element.prototype.remove = nativeRemove; Node.prototype.removeChild = nativeRemoveChild; }
  }
  return JSON.stringify({ hasInput: !!inp, reentry: window.__v3170reentry, errs: window.__v3170errs.slice(), boxes: document.querySelectorAll('#dKitchenExtras').length });
})()`);
await sleep(80);
const DK = await ev(`(()=>{
  const d = (state.dishes || []).find(x => x.id === 'v3170-detail-bug');
  const sv0 = Number(d.defaultServings) || 2;
  const before = MenuInventory.dishCost(d, sv0);
  const extras = document.querySelectorAll('#dKitchenExtras');
  const html = extras[0] ? extras[0].innerText : '';
  const servingBefore = (document.querySelector('#dServingText') || {}).textContent || '';
  const plus = document.querySelector('#dServingPlus'); if(plus) plus.click();
  return JSON.stringify({ errs: window.__v3170errs.slice(), reentry: window.__v3170reentry, boxes: extras.length, beforeHtml: html, beforeTotal: before.total, beforePer: before.perServing, servingBefore, remainingInputs: document.querySelectorAll('#dKitchenExtras input[data-kk-price]').length });
})()`);
await sleep(80);
const DK2 = await ev(`(()=>{
  const d = (state.dishes || []).find(x => x.id === 'v3170-detail-bug');
  const sv1 = Number(d.defaultServings) || 2;
  const after = MenuInventory.dishCost(d, sv1);
  const extras = document.querySelectorAll('#dKitchenExtras');
  return JSON.stringify({ errs: window.__v3170errs.slice(), boxes: extras.length, afterTotal: after.total, afterPer: after.perServing, afterHtml: extras[0] ? extras[0].innerText : '', servingAfter: (document.querySelector('#dServingText') || {}).textContent || '' });
})()`);
const D = { ...(DK && DK.__error ? { __error: DK.__error } : JSON.parse(DK || '{}')), ...(DK2 && DK2.__error ? { __error2: DK2.__error } : JSON.parse(DK2 || '{}')) };
ok('v3.181 成本面板输入后按 Enter 不再触发重入/remove NotFoundError，只保留一个成本面板并记录单价',
  !D.__error && !D.__error2 && (!D.errs || D.errs.length === 0) && D.boxes === 1 && D.beforeTotal === 8 && D.remainingInputs === 0 && D.beforeHtml.includes('¥8') && D.reentry >= 1,
  JSON.stringify(D));
ok('v3.181 份量切换后成本面板等待重绘仍无报错且保持单一节点，份量/总成本/每份成本同步更新',
  !D.__error && !D.__error2 && (!D.errs || D.errs.length === 0) && D.boxes === 1 && D.afterTotal === 12 && D.beforePer === 4 && D.afterPer === 4 &&
  D.servingBefore === '2 人份' && D.servingAfter === '3 人份' && D.afterHtml.includes('¥12') && D.afterHtml.includes('每份 ¥4'), JSON.stringify(D));

const ER = await ev(`(()=>{
  closeModal();
  logs.length = 0; errorHistory.length = 0;
  localStorage.removeItem('menu-app-logs'); localStorage.removeItem('menu-app-errors');
  currentAction = 'v3170-action';
  const err = new Error('boom-detail');
  err.stack = 'Error: boom-detail\\n    at injectDetailExtras (http://127.0.0.1:18765/js/kitchen-v4.js:1044:52)\\n    at apply (http://127.0.0.1:18765/js/kitchen-v4.js:1058:9)';
  const before = PERF.errors;
  const d1 = reportMenuError('v3170.test', err, '', { dishId:'d1', count:2 });
  const d2 = reportMenuError('v3170.test', err);
  const stored1 = JSON.parse(localStorage.getItem('menu-app-errors') || '[]');
  const len1 = errorHistory.length;
  const realNow = Date.now; Date.now = () => realNow() + 3000;
  const d3 = reportMenuError('v3170.test', err);
  Date.now = realNow;
  const after = PERF.errors;
  renderErrorHistory(); renderLogs();
  const box = document.querySelector('#errorHistoryBox'), logBox = document.querySelector('#logBox');
  const html = box ? box.innerHTML : '', text = box ? box.innerText : '';
  return JSON.stringify({ d1, d2, d3null: d3 === null, d3repeat: d3 && d3.repeat, len1, len3: errorHistory.length, storedLen: stored1.length,
    storedSource: stored1[0] && stored1[0].extra && stored1[0].extra.source, perfDelta: after - before,
    tags: box ? box.querySelectorAll('.log-tag').length : 0, items: box ? box.querySelectorAll('.log-error-item').length : 0,
    details: box ? box.querySelectorAll('details.log-details').length : 0, summary: box && box.querySelector('details summary') ? box.querySelector('details summary').textContent : '',
    info: (document.querySelector('#errorHistoryInfo') || {}).textContent || '',
    hasScope: text.includes('v3170.test'), hasSource: text.includes('kitchen-v4.js:1044:52'), hasMeta: text.includes('Error') && text.includes('v3.181'),
    logTags: logBox ? logBox.querySelectorAll('.log-tag').length : 0, logStack: logBox ? logBox.querySelectorAll('.log-stack').length : 0, text, html });
})()`);
const R = ER && ER.__error ? { __error: ER.__error } : JSON.parse(ER || '{}');
ok('v3.181 reportMenuError 写入 error 级/错误历史/PERF，包含来源定位、页面/操作、版本、重复次数与上下文',
  !R.__error && R.d1 && R.d1.scope === 'v3170.test' && R.d1.name === 'Error' && R.d1.message === 'boom-detail' &&
  R.d1.source === 'http://127.0.0.1:18765/js/kitchen-v4.js:1044:52' && R.d1.file === 'http://127.0.0.1:18765/js/kitchen-v4.js' && R.d1.line === 1044 && R.d1.col === 52 &&
  R.d1.action === 'v3170-action' && R.d1.appVersion === '3.181' && R.d1.repeat === 1 && R.d1.ctx_dishId === 'd1' && R.d1.ctx_count === '2' &&
  R.d2 === null && R.len1 === 1 && R.storedLen === 1 && R.storedSource === R.d1.source && R.d3null === false && R.d3repeat === 3 &&
  R.len3 === 2 && R.perfDelta === 2, JSON.stringify(R));
ok('v3.181 错误历史面板按条展示作用域/来源/页面/操作/次数标签与可展开详情，普通日志同步显示元信息',
  !R.__error && R.items === 2 && R.tags >= 9 && R.details === 2 && R.summary === '查看详情' &&
  R.info.includes('2 / 50') && R.hasScope && R.hasSource && R.hasMeta && R.logTags >= 5 && R.logStack >= 2, JSON.stringify(R));

const ER2 = await ev(`(()=>{
  try{
    logs.length = 0; errorHistory.length = 0;
    localStorage.removeItem('menu-app-logs'); localStorage.removeItem('menu-app-errors');
    if(window.MenuErrorReport) MenuErrorReport.clearBreadcrumbs();
    currentAction = 'v3179-action';
    const root = new Error('backup failed');
    root.stack = 'Error: backup failed\\n    at doRestore (http://127.0.0.1:18765/js/backup-domain.js:12:3)';
    const wrapper = new Error('restore wrapper');
    wrapper.name = 'RestoreError'; wrapper.code = 'E_RESTORE';
    wrapper.stack = 'Error: restore wrapper\\n    at restoreNow (http://127.0.0.1:18765/js/backup-domain.js:20:5)';
    try{ Object.defineProperty(wrapper, 'cause', { value: root, configurable: true }); }catch(_e){}
    const d = reportMenuError('backup.restore', wrapper, '', { dishId:'d9' });
    const s1 = MenuErrorReport.summarize(errorHistory);
    const g1 = MenuErrorReport.groupErrors(errorHistory);
    const cls = [MenuErrorReport.classifyError('backup.restore','RestoreError','timeout'), MenuErrorReport.classifyError('net','Error','fetch failed'), MenuErrorReport.classifyError('ui','TypeError','Cannot read properties of null')];
    const data = collectErrorReportData(logs);
    const safe = redactDiagDeep(data, 0);
    safe.reportMarkdown = MenuErrorReport.buildErrorReportMarkdown(safe);
    const md = safe.reportMarkdown;
    const btn = document.querySelector('#errorReportDownload');
    const evt = new Event('securitypolicyviolation');
    Object.defineProperty(evt, 'violatedDirective', { value: 'script-src' });
    Object.defineProperty(evt, 'blockedURI', { value: 'https://blocked.example/x.js' });
    Object.defineProperty(evt, 'documentURI', { value: location.href });
    window.dispatchEvent(evt);
    const afterCsp = errorHistory[errorHistory.length - 1];
    return JSON.stringify({ d, s1, g1, cls, schema: data.schemaVersion, hasEnv: !!data.environmentSummary,
      hasGroups: Array.isArray(data.errorGroups) && data.errorGroups.length === 1, btn: !!btn,
      mdFlags: { header: md.includes('# MenuApp 错误报告'), groups: md.includes('## 错误分组'), fp: md.includes(d.fingerprint), crumb: md.includes('## 面包屑'), crash: md.includes('## 原生崩溃日志'), cause: md.includes('cause: Error: backup failed'), env: md.includes('## 环境') },
      mdLen: md.length,
      csp: afterCsp && afterCsp.extra ? { scope: afterCsp.extra.scope, category: afterCsp.extra.category, fingerprint: afterCsp.extra.fingerprint, source: afterCsp.extra.source } : null,
      crumbCount: MenuErrorReport.getBreadcrumbs().length });
  }catch(e){ return JSON.stringify({ __error: String(e && e.stack || e) }); }
})()`);
const R2 = ER2 && ER2.__error ? { __error: ER2.__error } : JSON.parse(ER2 || '{}');
ok('v3.181 结构化错误输出指纹/分类/级别/cause 链与上下文，分组统计和 Markdown 错误报告内容完整',
  !R2.__error && R2.d && R2.d.fingerprint && R2.d.fingerprint.startsWith('ERR-') && R2.d.category === 'backup' && R2.d.severity === 'error' &&
  R2.d.code === 'E_RESTORE' && Array.isArray(R2.d.causes) && R2.d.causes.length === 1 && R2.d.causes[0].message === 'backup failed' &&
  R2.d.ctx_dishId === 'd9' && R2.d.action === 'v3179-action' && R2.s1 && R2.s1.groups === 1 && R2.s1.occurrences === 1 &&
  R2.s1.byCategory && R2.s1.byCategory.backup === 1 && R2.g1 && R2.g1.length === 1 && R2.g1[0].fingerprint === R2.d.fingerprint && R2.g1[0].count === 1 &&
  R2.cls && R2.cls[0].category === 'backup' && R2.cls[1].category === 'network' && R2.cls[2].category === 'ui' &&
  R2.schema === 3 && R2.hasEnv && R2.hasGroups && R2.btn &&
  R2.mdFlags && Object.values(R2.mdFlags).every(Boolean), JSON.stringify(R2).slice(0, 1500));
ok('v3.181 CSP 违规事件接入统一错误上报并生成来源定位/分类/指纹，面包屑随错误记录',
  !R2.__error && R2.csp && R2.csp.scope === 'securitypolicyviolation' && R2.csp.fingerprint && R2.csp.fingerprint.startsWith('ERR-') &&
  R2.csp.category === 'runtime' && typeof R2.csp.source === 'string' && R2.csp.source.includes('127.0.0.1') && R2.crumbCount >= 1,
  JSON.stringify({ csp: R2.csp, crumbCount: R2.crumbCount }).slice(0, 800));

console.log(JSON.stringify({ suite: 'feat-v3170-3170.mjs', total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass) }));
process.exit(results.every(r => r.pass) ? 0 : 1);