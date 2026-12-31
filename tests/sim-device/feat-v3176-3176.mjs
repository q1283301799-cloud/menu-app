// v3.182 浏览器回归：购物/库存食材分类接入最长词分类器，歧义食材归类与默认保质期联动正确。
const port = Number(process.argv[2] || 9596);
const base = process.argv[3] || 'http://127.0.0.1:18769';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 1200) }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass ? '' : ' :: ' + String(detail).slice(0, 600))); };
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => {
  const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), new Promise(res => setTimeout(() => res({ exceptionDetails: { text: 'evaluate timeout (40s)' } }), 40000))]);
  if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value;
};
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: base + '/?v3176=' + Date.now() });
await sleep(1300);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(2300);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}
const R = await ev(`(()=>{
  const has = typeof window.MenuIngredientClassifier === 'object' && typeof shopCategory === 'function';
  const cases = { '花椒':'seasoning', '胡椒':'seasoning', '番茄酱':'seasoning', '辣椒酱':'seasoning', '黄油':'staple', '牛油':'seasoning', '鸡蛋':'staple', '小米椒':'vegetable', '鸡油菌':'vegetable', '牛油果':'vegetable', '腐竹':'seasoning', '紫菜':'seasoning', '海带':'seasoning', '大米':'staple', '红薯':'vegetable' };
  const mism = [];
  Object.keys(cases).forEach(n => { const got = shopCategory(n); if (got !== cases[n]) mism.push(n + ':' + got + '!=' + cases[n]); });
  const shelf = { seasoning: MenuGrowth.shelfDaysFor('花椒'), staple: MenuGrowth.shelfDaysFor('黄油'), vegetable: MenuGrowth.shelfDaysFor('小米椒'), meat: MenuGrowth.shelfDaysFor('三文鱼') };
  return JSON.stringify({ has, mism, shelf, group: shopGroupName('seasoning'), unknown: shopCategory('神秘食材') });
})()`);
const D = R && R.__error ? { __error: R.__error } : JSON.parse(R || '{}');
ok('v3.182 浏览器内分类器加载并驱动 shopCategory：歧义食材归类正确、未知食材归其他',
  !D.__error && D.has === true && Array.isArray(D.mism) && D.mism.length === 0 && D.unknown === 'other' && D.group === '调料 / 干货',
  JSON.stringify(D));
ok('v3.182 默认保质期随新分类联动：花椒=180 天（调料/干货）、黄油=14 天（主食/蛋奶）、小米椒=3 天（蔬菜/水果）、三文鱼=2 天（肉类/海鲜）',
  !D.__error && D.shelf && D.shelf.seasoning === 180 && D.shelf.staple === 14 && D.shelf.vegetable === 3 && D.shelf.meat === 2,
  JSON.stringify(D.shelf || D));
ws.close();
const bad = results.filter(r => !r.pass).length;
console.log(bad ? `FAILED ${bad}` : 'PASS all');
process.exit(bad ? 1 : 0);