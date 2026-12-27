// v3.170 浏览器回归：菜品编辑弹窗「食材文字一键识别并添加」——解析、合并去重、补全用量、上限截断、保存落库。
const port = Number(process.argv[2] || 9580);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 800) }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass ? '' : ' :: ' + String(detail).slice(0, 400))); };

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
await send('Page.navigate', { url: base + '/?v3169=' + Date.now() });
await sleep(1300);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(2400);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}

// 1) 模块加载与脚本顺序
const boot = await ev(`(()=>{
  const scripts = [...document.scripts].map(s=>s.getAttribute('src')||'');
  const pi = scripts.findIndex(x=>x.includes('/js/ingredient-parser.js'));
  const di = scripts.findIndex(x=>x.includes('/js/dish-crud.js'));
  return JSON.stringify({ parser: typeof window.MenuIngredientParser, fn: typeof (window.MenuIngredientParser||{}).parse, pi, di, open: typeof openForm });
})()`);
const B = boot && boot.__error ? { __error: boot.__error } : JSON.parse(boot || '{}');
ok('v3.170 食材解析模块先于 dish-crud 加载且解析 API 可用', !B.__error && B.parser === 'object' && B.fn === 'function' && B.pi > 0 && B.di > B.pi && B.open === 'function', JSON.stringify(B));

// 2) 编辑弹窗粘贴文字一键识别并保存
const mixed = await ev(`(()=>{
  openForm(null);
  const ta = document.querySelector('#ingPasteText'), btn = document.querySelector('#ingParseBtn');
  if(!ta || !btn) return JSON.stringify({ missing: true, ta: !!ta, btn: !!btn });
  ta.value = '番茄2个，鸡蛋3个；盐少许\\n葱、姜、蒜各适量\\n- 500g牛肉\\n- 两个番茄';
  btn.click();
  const list = JSON.parse(JSON.stringify(tempIngredients));
  const boxText = (document.querySelector('#ingBox')||{}).innerText || '';
  const toastEl = document.querySelector('.toast');
  const afterVal = ta.value;
  document.querySelector('#fName').value = '一键识别番茄炒蛋';
  document.querySelector('#fSave').click();
  const saved = (state.dishes || []).find(d => d.name === '一键识别番茄炒蛋');
  return JSON.stringify({ list, boxText, toast: toastEl ? toastEl.textContent : '', afterVal,
    saved: saved ? saved.ingredients : null, modalOpen: !!document.querySelector('#ingPasteText') });
})()`);
const M = mixed && mixed.__error ? { __error: mixed.__error } : JSON.parse(mixed || '{}');
const expectMixed = [
  { name: '番茄', amount: '2个' }, { name: '鸡蛋', amount: '3个' }, { name: '盐', amount: '少许' },
  { name: '葱', amount: '适量' }, { name: '姜', amount: '适量' }, { name: '蒜', amount: '适量' }, { name: '牛肉', amount: '500g' }
];
ok('v3.170 弹窗内粘贴多格式文字，一键识别出名称/数量并渲染、清空输入框及 toast 汇总',
  !M.__error && JSON.stringify(M.list) === JSON.stringify(expectMixed) &&
  ['番茄', '2个', '鸡蛋', '3个', '盐', '少许', '葱', '姜', '蒜', '牛肉', '500g'].every(t => M.boxText.includes(t)) &&
  M.afterVal === '' && M.toast.includes('新增 7 条') && M.toast.includes('跳过 0 条'), JSON.stringify(M));
ok('v3.170 一键识别的食材随菜品保存进入 state.dishes（含数量）',
  !M.__error && Array.isArray(M.saved) && JSON.stringify(M.saved) === JSON.stringify(expectMixed), JSON.stringify(M.saved));

// 3) 已有同名食材且用量为空：补全用量，不重复追加
const upd = await ev(`(()=>{
  openForm(null);
  document.querySelector('#ingName').value = '番茄';
  document.querySelector('#ingAmount').value = '';
  document.querySelector('#ingAdd').click();
  const ta = document.querySelector('#ingPasteText'), btn = document.querySelector('#ingParseBtn');
  ta.value = '番茄2个，鸡蛋3个';
  btn.click();
  return JSON.stringify({ list: JSON.parse(JSON.stringify(tempIngredients)), boxText: (document.querySelector('#ingBox')||{}).innerText || '', toast: (document.querySelector('.toast')||{}).textContent || '' });
})()`);
const U = upd && upd.__error ? { __error: upd.__error } : JSON.parse(upd || '{}');
ok('v3.170 同名空用量自动补全（updated=1，不产生重复行）',
  !U.__error && JSON.stringify(U.list) === JSON.stringify([{ name: '番茄', amount: '2个' }, { name: '鸡蛋', amount: '3个' }]) &&
  U.boxText.includes('番茄') && U.boxText.includes('2个') && U.toast.includes('补全 1 条') && U.toast.includes('新增 1 条'), JSON.stringify(U));

// 4) 重复识别：全部跳过
const dup = await ev(`(()=>{
  openForm(null);
  const ta = document.querySelector('#ingPasteText'), btn = document.querySelector('#ingParseBtn');
  ta.value = '番茄2个，鸡蛋3个';
  btn.click();
  ta.value = '番茄2个，鸡蛋3个';
  btn.click();
  return JSON.stringify({ list: JSON.parse(JSON.stringify(tempIngredients)), toast: (document.querySelector('.toast')||{}).textContent || '' });
})()`);
const D = dup && dup.__error ? { __error: dup.__error } : JSON.parse(dup || '{}');
ok('v3.170 再次识别相同食材全部跳过并提示跳过数量',
  !D.__error && Array.isArray(D.list) && D.list.length === 2 && D.toast.includes('新增 0 条') && D.toast.includes('跳过 2 条'), JSON.stringify(D));

// 5) 空输入 / 纯步骤文字不添加并给出提示
const invalid = await ev(`(()=>{
  openForm(null);
  const ta = document.querySelector('#ingPasteText'), btn = document.querySelector('#ingParseBtn');
  ta.value = ''; btn.click();
  const t1 = (document.querySelector('.toast')||{}).textContent || '';
  ta.value = '油热后加入鸡蛋翻炒\\n锅里放油'; btn.click();
  const t2 = (document.querySelector('.toast')||{}).textContent || '';
  return JSON.stringify({ t1, t2, n: tempIngredients.length, val: ta.value });
})()`);
const I = invalid && invalid.__error ? { __error: invalid.__error } : JSON.parse(invalid || '{}');
ok('v3.170 空文字与纯步骤文字不误添加，并给出可见提示',
  !I.__error && I.t1.includes('请先粘贴或输入食材文字') && I.t2.includes('没有识别到食材，请检查文字格式') && I.n === 0 && I.val.length > 0, JSON.stringify(I));

// 6) 超过 50 条上限：只保留前 50 条并提示超限数量
const cap = await ev(`(()=>{
  openForm(null);
  const lines = [];
  for(let i=0;i<55;i++) lines.push('食材' + String.fromCharCode(0x4e00 + i) + ' ' + (i+1) + '个');
  const ta = document.querySelector('#ingPasteText'), btn = document.querySelector('#ingParseBtn');
  ta.value = lines.join('\\n'); btn.click();
  const toast = (document.querySelector('.toast')||{}).textContent || '';
  return JSON.stringify({ n: tempIngredients.length, first: tempIngredients[0], last: tempIngredients[tempIngredients.length-1], toast, rows: document.querySelectorAll('#ingBox [data-rm-ing]').length });
})()`);
const C = cap && cap.__error ? { __error: cap.__error } : JSON.parse(cap || '{}');
ok('v3.170 超过 50 条时截断为 50 条，渲染 50 行并提示超限 5 条',
  !C.__error && C.n === 50 && C.rows === 50 && C.first && C.first.amount === '1个' && C.last && C.last.amount === '50个' && C.toast.includes('超限 5 条'), JSON.stringify(C));

console.log(JSON.stringify({ suite: 'feat-v3169-3169.mjs', total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass) }));
process.exit(results.every(r => r.pass) ? 0 : 1);
