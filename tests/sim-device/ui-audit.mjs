// UI audit: responsive layout, navigation symmetry, modal dismissal & accessibility baseline.
// Usage: node ui-audit.mjs <cdp-port> <base-url> <artifact-dir>
import fs from 'node:fs';
import path from 'node:path';

const port = Number(process.argv[2] || 9532);
const base = process.argv[3] || 'http://127.0.0.1:18765';
const artifacts = process.argv[4] || path.resolve('artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const errors = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail });

const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = list.find(x => x.type === 'page');
if (!target) throw new Error('No Chromium page target');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0;
const pending = new Map();
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    errors.push(d.exception?.description || d.text || 'unknown exception');
  }
});
const send = (method, params = {}) => new Promise(resolve => {
  const id = ++seq; pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params }));
});
const ev = async expression => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value;
};
const shot = async name => {
  const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  if (r?.data) fs.writeFileSync(path.join(artifacts, name + '.png'), Buffer.from(r.data, 'base64'));
};
const setViewport = async (width, height, mobile = false) => {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 });
  await sleep(220);
};
async function _waitUntil(expr, timeout = 3000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { if (await ev(expr)) return true; } catch (_) { }
    await sleep(60);
  }
  return false;
}
const views = ['lib', 'rand', 'plan', 'week', 'shop', 'timer', 'memo', 'diary', 'wall', 'tools'];

await send('Runtime.enable');
await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__uiAuditDevice = true;
  window.AndroidBridge = Object.assign(window.AndroidBridge || {}, {
    getDeviceAbi(){ return 'arm64-v8a'; },
    getAppVersion(){ return 'sim-3.94'; },
    getAppVersionName(){ return '3.94'; },
    vibrate(){ return true; }
  });
` });
await setViewport(390, 844, true);
await send('Page.navigate', { url: base + '/?uiaudit=' + Date.now() });
await sleep(900);
await ev(`(()=>{ localStorage.clear(); localStorage.setItem('menu-terms-accepted:sim-3.94:v2','yes'); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); return true; })()`);
await send('Page.reload', { ignoreCache: true });
await sleep(1700);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true})()`);
  await sleep(500);
}
// Seed deterministic, varied but compact data for visual/layout checks.
await ev(`(()=>{
  const cats=['家常菜','川湘菜','汤羹'];
  state.cats=cats;
  state.dishes=Array.from({length:12},(_,i)=>({
    id:'ui'+i, name:['番茄牛腩煲','蒜蓉西兰花','香菇滑鸡','超长名字测试菜品——红烧狮子头配时蔬','清蒸鲈鱼','麻婆豆腐'][i%6]+(i>5?i:''),
    cat:cats[i%3], tags:[i%2?'快手':'下饭','家常'], ingredients:[{name:'食材'+(i%4),amount:'1',unit:'份'}],
    steps:'准备食材 5 分钟\\n下锅烹饪 10 分钟\\n出锅装盘', images:[], rating:(i%5)+1, cookCount:i, favorite:i%3===0
  }));
  state.memos=Array.from({length:4},(_,i)=>({id:'um'+i,title:'本周采购与做饭安排'+i,content:'- [ ] 买牛奶\\n- [x] 整理冰箱\\n普通备忘正文',tags:['家务'],createdAt:Date.now()-i*1000,updatedAt:Date.now()-i*1000}));
  state.plans={};
  const today=new Date();
  for(let d=0;d<14;d++){
    const dt=new Date(today.getFullYear(),today.getMonth(),today.getDate()+d);
    const key=dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0');
    state.plans[key]={breakfast:['ui0'],lunch:['ui1','ui2'],dinner:['ui3']};
  }
  state.pantry=[{id:'up1',name:'土豆',amount:'2 个',expiry:'2026-12-25',addedAt:new Date().toISOString()}];
  state.profiles=[{id:'upr1',name:'测试成员',allergens:['花生'],avoid:['香菜']}];
  save(); return true;
})()`);
await send('Page.reload', { ignoreCache: true });
await sleep(1600);

// ---------- v3.144 顶栏收束 / 菜品筛选单行 ----------
const compactUi = await ev(`(()=>{
  const header=document.querySelector('header');
  const primary=[...header.querySelectorAll(':scope > .header-actions > button, :scope > .header-actions > details > summary')]
    .filter(el=>{ const r=el.getBoundingClientRect(); return r.width>0 && r.height>0 && getComputedStyle(el).display!=='none'; });
  const more=document.querySelector('#headerMore');
  const menu=more.querySelector('.header-more-menu');
  more.open=true;
  const menuRect=menu.getBoundingClientRect();
  const menuFits=menuRect.left>=0 && menuRect.right<=innerWidth && menuRect.width>120;
  const menuItems=menu.querySelectorAll('button').length;
  document.body.click();
  const closed=!more.open;
  const chipRows=[...document.querySelectorAll('.lib-chips > .chips')].filter(c=>c.querySelector('button')).map(c=>Math.round(c.getBoundingClientRect().top));
  const chipSingleRow=chipRows.length===2 && Math.abs(chipRows[0]-chipRows[1])<=2;
  return { primary:primary.length, ids:primary.map(e=>e.id||e.parentElement.id), menuItems, menuFits, closed, chipSingleRow };
})()`);
ok('v3.166 mobile header keeps 4 primary controls (home recycle bin entry added) and folds extras into More menu', compactUi && compactUi.primary === 4 && compactUi.ids[0] === 'homeTrashBtn' && compactUi.menuItems >= 4 && compactUi.menuFits && compactUi.closed, JSON.stringify(compactUi));
ok('v3.144 library category and quick chips share one horizontal row', compactUi && compactUi.chipSingleRow, JSON.stringify(compactUi));

// ---------- modal / confirmDanger dismissal ----------
const confirmTests = await ev(`(async()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const timeout=()=>new Promise(r=>setTimeout(()=>r('TIMEOUT'),500));
  // 1) backdrop click must resolve confirmDanger(false) instead of hanging forever
  const p1=confirmDanger('确认导入',' backdrop 取消测试','确认');
  await wait(40);
  const opened=document.querySelector('#modal').classList.contains('show');
  const locked=document.body.classList.contains('modal-open');
  document.querySelector('#modal').click();
  const v1=await Promise.race([p1, timeout()]);
  const afterBackdrop={ modal:document.querySelector('#modal').classList.contains('show'), locked:document.body.classList.contains('modal-open') };
  // 2) Escape key closes ordinary modal
  openModal('<h3 id="escProbe">esc</h3>');
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  const afterEscModal=!document.querySelector('#modal').classList.contains('show') && !document.body.classList.contains('modal-open');
  // 3) Cancel/OK buttons still resolve correctly
  const p2=confirmDanger('取消按钮','x','ok'); await wait(30); document.querySelector('#cdCancel').click();
  const v2=await Promise.race([p2, timeout()]);
  const p3=confirmDanger('确认按钮','x','ok'); await wait(30); document.querySelector('#cdOk').click();
  const v3=await Promise.race([p3, timeout()]);
  // 4) Escape closes settings and book overlays
  openSettings('data'); await wait(60);
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  const afterEscSettings=!document.querySelector('#settingsOverlay').classList.contains('open') && !document.body.classList.contains('settings-open');
  openBookLibrary(); await wait(60);
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  const afterEscBook=!document.querySelector('#bookOverlay').classList.contains('open') && !document.body.classList.contains('book-open');
  return { opened, locked, v1, afterBackdrop, afterEscModal, v2, v3, afterEscSettings, afterEscBook };
})()`);
ok('confirmDanger backdrop dismiss resolves false and unlocks body', confirmTests && confirmTests.opened && confirmTests.locked && confirmTests.v1 === false && confirmTests.afterBackdrop && !confirmTests.afterBackdrop.modal && !confirmTests.afterBackdrop.locked, JSON.stringify(confirmTests));
ok('Escape closes modal, settings and book overlays', confirmTests && confirmTests.afterEscModal && confirmTests.afterEscSettings && confirmTests.afterEscBook, JSON.stringify(confirmTests));
ok('confirm buttons still resolve false/true', confirmTests && confirmTests.v2 === false && confirmTests.v3 === true, JSON.stringify(confirmTests));

// ---------- responsive layout sweep ----------
const viewports = [
  { name: '320x640', w: 320, h: 640, mobile: true },
  { name: '360x740', w: 360, h: 740, mobile: true },
  { name: '390x844', w: 390, h: 844, mobile: true },
  { name: '768x1024', w: 768, h: 1024, mobile: false },
  { name: '780x800', w: 780, h: 800, mobile: false },
  { name: '900x720', w: 900, h: 720, mobile: false },
  { name: '1280x900', w: 1280, h: 900, mobile: false }
];
const sweep = [];
const a11yIssues = [];
for (const vp of viewports) {
  await setViewport(vp.w, vp.h, vp.mobile);
  const nav = await ev(`(()=>{
    const seg=document.querySelector('.seg');
    const btns=[...seg.querySelectorAll('button')];
    const st=getComputedStyle(seg);
    const cols=(st.gridTemplateColumns && st.gridTemplateColumns!=='none') ? st.gridTemplateColumns.split(' ').filter(Boolean).length : 1;
    const vis=btns.filter(b=>{ const cs=getComputedStyle(b); const r=b.getBoundingClientRect(); return b.offsetParent!==null && cs.display!=='none' && r.width>0 && r.height>0; });
    const rows=[...new Set(vis.map(b=>Math.round(b.getBoundingClientRect().top)))];
    const perRow=rows.map(top=>vis.filter(b=>Math.round(b.getBoundingClientRect().top)===top).length);
    const clipped=vis.filter(b=>b.scrollWidth>b.clientWidth+1).map(b=>b.id||b.textContent.trim());
    const minH=vis.length?Math.min(...vis.map(b=>Math.round(b.getBoundingClientRect().height))):0;
    return { display:st.display, cols, rows:rows.length, perRow, clipped, minH, count:btns.length, visible:vis.length };
  })()`);
  const viewStats = [];
  for (const view of views) {
    await ev(`(()=>{ const b=document.querySelector('[data-view="${view}"]'); if(b) b.click(); return true; })()`);
    await sleep(90);
    const s = await ev(`(()=>{
      const v=document.querySelector('#v-${view}');
      const btns=[...document.querySelectorAll('button')].filter(b=>b.offsetParent!==null);
      const nameless=btns.filter(b=>!String(b.textContent||'').trim() && !b.getAttribute('aria-label') && !b.getAttribute('title')).map(b=>b.id||b.className);
      const tiny=btns.filter(b=>{ const r=b.getBoundingClientRect(); return r.width>0 && r.height<30 && !b.closest('.seg'); }).map(b=>(b.id||b.textContent.trim().slice(0,8))+' '+Math.round(b.getBoundingClientRect().height));
      return { on:v&&v.classList.contains('on'), overflow:document.documentElement.scrollWidth-window.innerWidth, wrap:Math.round(document.querySelector('.wrap').getBoundingClientRect().width), nameless, tiny:tiny.slice(0,6), tinyCount:tiny.length };
    })()`);
    viewStats.push({ view, ...s });
    if (vp.name === '390x844') await shot('ui-mobile-390-' + view);
    if (vp.name === '1280x900' && view === 'lib') await shot('ui-desktop-1280-lib');
  }
  const badOverflow = viewStats.filter(s => !s.on || s.overflow > 1);
  const nameless = Array.from(new Set(viewStats.flatMap(s => s.nameless || [])));
  if (nameless.length) a11yIssues.push({ vp: vp.name, nameless });
  sweep.push({ ...vp, nav, badOverflow: badOverflow.map(s => ({ view: s.view, on: s.on, overflow: s.overflow })), maxWrap: Math.max(...viewStats.map(s => s.wrap || 0)), tiny: Array.from(new Set(viewStats.flatMap(s => s.tiny || []))).slice(0, 8) });
}
const mobilePts = sweep.filter(s => s.w < 800);
ok('all views fit every viewport without horizontal overflow', sweep.every(s => s.badOverflow.length === 0), JSON.stringify(sweep.filter(s => s.badOverflow.length)));
ok('mobile nav (<800px) is a balanced 5-column x 2-row grid', mobilePts.every(s => s.nav.display === 'grid' && s.nav.cols === 5 && s.nav.rows === 2 && s.nav.perRow.every(n => n === 5) && s.nav.clipped.length === 0), JSON.stringify(mobilePts.map(s => ({ vp: s.name, nav: s.nav }))));
ok('desktop (>=800px) nav becomes a vertical rail with 10 entries', sweep.filter(s => s.w >= 800).every(s => s.nav.rows === 10 && s.nav.visible === 10 && s.nav.clipped.length === 0), JSON.stringify(sweep.filter(s => s.w >= 800).map(s => ({ vp: s.name, nav: s.nav }))));
ok('mobile nav buttons meet 40px touch height', mobilePts.every(s => s.nav.minH >= 40), JSON.stringify(mobilePts.map(s => ({ vp: s.name, minH: s.nav.minH }))));
ok('visible buttons have accessible names', a11yIssues.length === 0, JSON.stringify(a11yIssues).slice(0, 600));

// ---------- random-plan settings grid (week & daily) ----------
await setViewport(390, 844, true);
const randMobile = await ev(`(async()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out={};
  for(const view of ['week','plan']){
    document.querySelector('[data-view="'+view+'"]').click(); await wait(80);
    const host=document.querySelector('#v-'+view+' .rand-fields');
    const card=host ? host.closest('.card') : null;
    const cols=host ? getComputedStyle(host).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
    const labels=host ? [...host.querySelectorAll('.rand-field')] : [];
    const cardR=card ? card.getBoundingClientRect() : null;
    const overflow=labels.some(l=>{ const r=l.getBoundingClientRect(); return cardR && (r.right > cardR.right || r.left < cardR.left || r.width <= 0); });
    out[view]={ cols, fields:labels.length, overflow };
  }
  return out;
})()`);
ok('390px week/plan random settings uses aligned 2-column field grid', randMobile && randMobile.week && randMobile.plan && randMobile.week.cols === 2 && randMobile.plan.cols === 2 && randMobile.week.fields === 4 && randMobile.plan.fields === 4 && !randMobile.week.overflow && !randMobile.plan.overflow, JSON.stringify(randMobile));
await setViewport(1280, 900, false);
const randDesktop = await ev(`(async()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms)); document.querySelector('[data-view="week"]').click(); await wait(90);
  const host=document.querySelector('#v-week .rand-fields');
  return { cols: host ? getComputedStyle(host).gridTemplateColumns.split(' ').filter(Boolean).length : 0, fields: host ? host.querySelectorAll('.rand-field').length : 0 };
})()`);
ok('desktop week random settings uses 4-column single row', randDesktop && randDesktop.cols === 4 && randDesktop.fields === 4, JSON.stringify(randDesktop));

// ---------- 320px stress details ----------
await setViewport(320, 640, true);
await ev(`(()=>{ document.querySelector('[data-view="lib"]').click(); return true; })()`);
await sleep(150);
const narrow = await ev(`(()=>{
  const header=document.querySelector('header').getBoundingClientRect();
  const add=document.querySelector('#addBtn').getBoundingClientRect();
  const search=document.querySelector('#search').getBoundingClientRect();
  const chips=document.querySelector('#catChips');
  const empty=document.querySelector('#dishGrid .empty');
  return { headerW:Math.round(header.width), addW:Math.round(add.width), searchW:Math.round(search.width), chipsOverflow:chips?chips.scrollWidth-chips.clientWidth:0, gridChildren:document.querySelector('#dishGrid')?.children.length||0, emptyText:empty?empty.textContent.trim():'' };
})()`);
ok('320px header/search/add remain usable and grid renders', narrow && narrow.headerW <= 290 && narrow.addW >= 40 && narrow.searchW >= 180 && narrow.gridChildren > 0, JSON.stringify(narrow));

const fatal = errors.filter(e => !/mojo|Mojo|net::ERR|ERR_/i.test(e));
ok('UI audit run has no runtime exceptions', fatal.length === 0, fatal.join(' | ').slice(0, 500));

const report = { startedAt: new Date().toISOString(), results, runtimeErrors: fatal, sweep };
fs.writeFileSync(path.join(artifacts, 'ui-audit-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass), sweep: sweep.map(s => ({ vp: s.name, nav: s.nav.rows + 'x' + s.nav.perRow.join('/'), overflow: s.badOverflow.length, tiny: s.tiny.slice(0, 3) })) }, null, 2));
process.exitCode = results.some(r => !r.pass) ? 1 : 0;
ws.close();