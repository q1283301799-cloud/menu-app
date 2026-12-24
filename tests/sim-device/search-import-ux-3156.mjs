// v3.156 浏览器真实操作回归：搜索全拼/别名/错别字 + CSV 字段映射/重复策略/失败行报告
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 9574);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const artifacts = process.argv[4] || path.join(__dirname, 'artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const errors = [];
const ok = (name, pass, detail='') => results.push({ name, pass: !!pass, detail });
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text }; return r.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__sim = true; window.AndroidBridge = { getDeviceAbi(){ return 'arm64-v8a'; }, getAppVersion(){ return '3.156'; }, saveFileEx(){ return true; }, decodeImageFile(){ return ''; } };` });
await send('Page.navigate', { url: base + '/?ux3156=' + Date.now() });
await sleep(1200);
await ev(`localStorage.clear(); localStorage.setItem('menu-terms-accepted:3.156:v2','yes'); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(2000);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}
const boot = await ev(`({ app: typeof renderDishes === 'function' && typeof state === 'object', imp: !!window.MenuRecipeImport, search: !!window.MenuSearch })`);
ok('应用启动且搜索/导入模块可用', boot && boot.app && boot.imp && boot.search, JSON.stringify(boot));

// 准备 3 道测试菜并刷新菜品库
await ev(`(()=>{ state.dishes.push({ id:'ux_'+Date.now(), name:'土豆炖牛肉', cat:'肉菜', ingredients:[{name:'土豆',amount:'2个'}], tags:[], steps:'炖', rating:0, favorite:false, cookMinutes:40, difficulty:'medium', servings:2, images:[], video:null, syncAt:0, syncDevice:'' }); state.dishes.push({ id:'ux2_'+Date.now(), name:'番茄炒蛋', cat:'家常', ingredients:[{name:'番茄',amount:'2个'},{name:'鸡蛋',amount:'3个'}], tags:[], steps:'炒', rating:0, favorite:false, cookMinutes:10, difficulty:'easy', servings:2, images:[], video:null, syncAt:0, syncDevice:'' }); state.dishes.push({ id:'ux3_'+Date.now(), name:'糖醋排骨', cat:'肉菜', ingredients:[{name:'排骨',amount:'500g'}], tags:[], steps:'排骨', rating:0, favorite:false, cookMinutes:50, difficulty:'medium', servings:2, images:[], video:null, syncAt:0, syncDevice:'' }); save(); document.querySelector('[data-view="lib"]').click(); return state.dishes.length; })()`);
await sleep(350);
async function searchFor(q) {
  await ev(`(()=>{ const el=document.querySelector('#search'); el.value=${JSON.stringify(q)}; el.dispatchEvent(new Event('input', {bubbles:true})); return true; })()`);
  await sleep(350);
  return await ev(`document.querySelector('#dishGrid').innerText`);
}
let txt = await searchFor('tudou');
ok('浏览器搜索全拼 tudou 命中土豆炖牛肉', txt.includes('土豆炖牛肉'), txt.slice(0,120));
txt = await searchFor('西红柿');
ok('浏览器搜索别名 西红柿 命中番茄炒蛋', txt.includes('番茄炒蛋'), txt.slice(0,120));
txt = await searchFor('糖错排骨');
ok('浏览器搜索错别字 糖错排骨 命中糖醋排骨', txt.includes('糖醋排骨'), txt.slice(0,120));
await searchFor('');

// CSV 上传 -> 字段映射 UI 出现且可修改 -> 选择重复策略 rename -> 确认导入
const csv = '菜名,分类,食材,耗时,难度,份量,做法\n番茄炒蛋,家常,番茄;鸡蛋,10,1,2,炒\n新菜A,家常,土豆,20,1,2,炖\n,家常,土豆,20,1,2,做\n';
const prep = await ev(`(async()=>{ const dt=new DataTransfer(); dt.items.add(new File([${JSON.stringify(csv)}], 'test.csv', {type:'text/csv'})); const inp=document.querySelector('#bulkImportFile'); inp.files=dt.files; inp.dispatchEvent(new Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,500)); const maps=[...document.querySelectorAll('#bulkImportMapping select')].map(s=>({f:s.getAttribute('data-map-field'), opts:s.options.length, v:s.value})); return { maps, info:document.querySelector('#bulkImportInfo').textContent, confirmDisabled:document.querySelector('#bulkImportConfirm').disabled }; })()`);
ok('CSV 上传后出现字段映射下拉与预览', prep && prep.maps && prep.maps.length >= 4 && prep.maps.some(x=>x.f==='name') && prep.maps.some(x=>x.f==='cat') && prep.confirmDisabled === false, JSON.stringify(prep));
// 修改映射：将分类映射置空（忽略）再确认，验证映射编辑生效
if (prep && prep.maps) {
  await ev(`(()=>{ const s=document.querySelector('#bulkImportMapping select[data-map-field="cat"]'); if(s){ s.value='__ignore__'; s.dispatchEvent(new Event('change',{bubbles:true})); } return true; })()`);
  await sleep(350);
  const mapAfter = await ev(`({ v: (document.querySelector('#bulkImportMapping select[data-map-field="cat"]')||{}).value, info: document.querySelector('#bulkImportInfo').textContent })`);
  ok('字段映射选择可修改并刷新预览', mapAfter && mapAfter.v === '' && /字段映射已更新/.test(mapAfter.info), JSON.stringify(mapAfter));
}
await ev(`(()=>{ const p=document.querySelector('#bulkImportDupPolicy'); p.value='rename'; p.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
await sleep(200);
await ev(`document.querySelector('#bulkImportConfirm').click()`);
await sleep(300);
await ev(`(()=>{ const b=document.querySelector('#cdOk'); if(b) b.click(); return !!b; })()`);
await sleep(900);
const afterImport = await ev(`({ names: state.dishes.map(d=>d.name), hasBad: state.dishes.some(d=>d.name==='坏行'), info: document.querySelector('#bulkImportInfo').textContent, failedBtn: !!document.querySelector('#bulkImportFailed'), report: window.MenuRecipeImport.failedReportText(window.MenuRecipeImport.lastReport() || {failedItems:[]}) })`);
ok('重复策略 rename 实际导入生成 (导入2) 且新菜入库', afterImport && Array.isArray(afterImport.names) && afterImport.names.includes('番茄炒蛋 (导入2)') && afterImport.names.includes('新菜A'), JSON.stringify(afterImport));
ok('缺少/非法字段行不落库且失败行报告可生成', afterImport && afterImport && !afterImport.hasBad && afterImport.failedBtn && typeof afterImport.report==='string' && afterImport.report.includes('缺少菜名') && afterImport.report.includes('"4"'), JSON.stringify(afterImport && {hasBad:afterImport.hasBad, failedBtn:afterImport.failedBtn, report:afterImport.report}));
ok('无运行时异常', errors.length === 0, errors.join(' | ').slice(0,300));
fs.writeFileSync(path.join(artifacts, 'search-import-ux-3156.json'), JSON.stringify({ results, errors }, null, 2));
console.log(JSON.stringify({ suite:'search-import-ux-3156.mjs', total: results.length, passed: results.filter(r=>r.pass).length, failed: results.filter(r=>!r.pass), runtimeErrors: errors }));
ws.close(); process.exit(results.every(r => r.pass) ? 0 : 1);
