// v3.109 stress / stability test: desktop layout, large datasets, rapid UI switching,
// legacy-data migration, permanent delete and responsive overflow checks.
// Usage: node stress-test.mjs <cdp-port> <base-url> <artifact-dir>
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
  await sleep(180);
};

await send('Runtime.enable');
await send('Page.enable');
await setViewport(1280, 900, false);
await send('Page.navigate', { url: base + '/?stress=' + Date.now() });
await sleep(900);
await ev(`localStorage.clear(); localStorage.setItem('menu-terms-accepted:3.111:v2','yes'); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1800);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true})()`);
  await sleep(400);
}
ok('desktop boot', await ev(`!!document.querySelector('.seg') && !!document.querySelector('#v-lib') && typeof runPropertyTests === 'function'`));

// ---------- desktop layout ----------
await ev(`document.querySelector('[data-view="tools"]').click()`); await sleep(320);
const desktopTools = await ev(`(()=>{
  const wrap=document.querySelector('.wrap'), seg=document.querySelector('.seg'), tools=document.querySelector('#v-tools');
  const navBtns=[...seg.querySelectorAll('button[data-view]')];
  const rows=new Set(navBtns.map(b=>Math.round(b.getBoundingClientRect().top))).size;
  const st=getComputedStyle(tools);
  const cols=st.gridTemplateColumns.split(' ').filter(Boolean).length;
  const visibleCards=[...tools.querySelectorAll(':scope > .card')].filter(c=>!c.hidden && getComputedStyle(c).display!=='none');
  const lefts=new Set(visibleCards.slice(0,6).map(c=>Math.round(c.getBoundingClientRect().left)));
  return { wrapMax:getComputedStyle(wrap).maxWidth, wrapW:Math.round(wrap.getBoundingClientRect().width), navRows:rows,
    display:st.display, cols, visibleCards:visibleCards.length, distinctLefts:lefts.size,
    overflow:document.documentElement.scrollWidth-window.innerWidth,
    trashCard:!!document.querySelector('#trashCard'), versionCard:!!document.querySelector('#versionCard') };
})()`);
ok('v3.109 desktop nav is single row', desktopTools && desktopTools.navRows === 1, JSON.stringify(desktopTools).slice(0,300));
ok('v3.109 desktop layout is wide and tools use 2-column grid', desktopTools && desktopTools.display === 'grid' && desktopTools.cols === 2 && desktopTools.visibleCards >= 10 && desktopTools.distinctLefts >= 2 && parseFloat(desktopTools.wrapMax) >= 1200 && desktopTools.overflow <= 1, JSON.stringify(desktopTools).slice(0,400));
ok('v3.109 trash/version-history cards absent', desktopTools && !desktopTools.trashCard && !desktopTools.versionCard, JSON.stringify({trash:desktopTools&&desktopTools.trashCard,version:desktopTools&&desktopTools.versionCard}));
await shot('stress-desktop-tools');

// ---------- large dataset seed & render ----------
const seed = await ev(`(()=>{
  const t0=performance.now();
  try{
    const cats=['家常','川菜','汤类','主食'];
    state.cats=cats;
    state.dishes=Array.from({length:140},(_,i)=>({id:'sd'+i,name:'压力菜品'+i,cat:cats[i%4],tags:[i%2?'快手':'下饭','测试'],ingredients:[{name:'食材'+(i%8),amount:'1',unit:'份'}],steps:'切配 2 分钟\\n翻炒 3 分钟',images:[],url:'',createdAt:Date.now()-i*1000,updatedAt:Date.now()-i*1000,cookCount:i%5,rating:(i%5)+1}));
    state.memos=Array.from({length:90},(_,i)=>({id:'sm'+i,title:'压力备忘'+i,content:'- [ ] 待办 '+i+'\\n这里是备忘正文 '+i,tags:[i%3?'家务':'购物'],createdAt:Date.now()-i*500,updatedAt:Date.now()-i*500}));
    state.cookHistory=Array.from({length:120},(_,i)=>({id:'sh'+i,dishId:'sd'+(i%140),dishName:'压力菜品'+(i%140),date:'2026-12-'+String((i%28)+1).padStart(2,'0'),at:new Date(Date.now()-i*3600000).toISOString(),servings:2}));
    state.leftovers=Array.from({length:60},(_,i)=>({id:'sl'+i,dishId:'sd'+(i%140),dishName:'压力菜品'+(i%140),portions:1,expiry:'2026-12-25',createdAt:Date.now()-i*600000}));
    state.pantry=Array.from({length:80},(_,i)=>({id:'sp'+i,name:'库存食材'+i,amount:'2 份',expiry:'2026-12-25',addedAt:new Date().toISOString()}));
    state.profiles=Array.from({length:12},(_,i)=>({id:'pr'+i,name:'成员'+i,allergens:i%2?['花生']:[],avoid:i%3?['香菜']:[]}));
    state.dietEvents=Array.from({length:80},(_,i)=>({id:'se'+i,type:'meal',timestamp:Date.now()-i*600000,ingredient:'食材'+i,amount:'1 份',cost:i%20,memberId:null,sourceId:''}));
    state.nutritionLibrary=Array.from({length:40},(_,i)=>({id:'sn'+i,name:'营养食材'+i,brand:'',per100:{kcal:100+i,protein:5,fat:2,carbs:12,fiber:1,sodiumMg:50}}));
    state.plans={};
    const today=new Date();
    for(let d=0; d<35; d++){
      const dt=new Date(today.getFullYear(),today.getMonth(),today.getDate()+d);
      const key=dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0');
      state.plans[key]={breakfast:['sd'+(d%140)],lunch:['sd'+((d+3)%140),'sd'+((d+7)%140)],dinner:['sd'+((d+11)%140)]};
    }
    save();
    const views=['lib','rand','plan','week','shop','timer','memo','tools'];
    for(const v of views){ const b=document.querySelector('[data-view="'+v+'"]'); if(b) b.click(); }
    renderDishes(); renderMemos(); try{renderMeals();}catch(e){}
    if(typeof window.renderProfiles==='function') window.renderProfiles();
    return { ms: Math.round(performance.now()-t0), dishes:state.dishes.length, memos:state.memos.length, views,
      libHtml:document.querySelector('#dishGrid')?.children.length||0, memoHtml:document.querySelector('#memoList')?.children.length||0,
      mealsHtml:document.querySelector('#meals')?.children.length||0,
      hasTrash:'trash' in state, hasVersions:'dishVersions' in state };
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
ok('v3.109 large dataset renders without error', seed && !seed.err && seed.dishes === 140 && seed.memos === 90 && seed.libHtml > 0 && seed.memoHtml > 0 && seed.mealsHtml >= 3 && seed.hasTrash === false && seed.hasVersions === false, JSON.stringify(seed).slice(0,500));
ok('v3.109 large dataset render under 5s', seed && seed.ms < 5000, `render ${seed && seed.ms}ms`);
await ev(`document.querySelector('[data-view="lib"]').click()`); await sleep(250);
await shot('stress-desktop-lib');

// ---------- rapid navigation / settings / modal switching ----------
const storm = await ev(`(async()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const t0=performance.now(); let actions=0;
  try{
    const views=['lib','rand','plan','week','shop','timer','memo','tools'];
    for(let round=0; round<10; round++){
      for(const v of views){ const b=document.querySelector('[data-view="'+v+'"]'); if(b){ b.click(); actions++; } }
    }
    document.querySelector('[data-view="tools"]').click(); await wait(60);
    const tabs=[...document.querySelectorAll('#v-tools .tools-topbar [data-tools-tab], #v-tools .tools-topbar .tools-tab')];
    for(let round=0; round<6; round++) for(const b of tabs){ b.click(); actions++; }
    if(tabs[0]) tabs[0].click();
    for(let round=0; round<6; round++){
      document.querySelector('#toolsSettingsBtn').click(); await wait(25); actions++;
      const stabs=[...document.querySelectorAll('#settingsTabs [data-settings-tab]')];
      for(const b of stabs){ b.click(); actions++; }
      try{ closeSettings(); }catch(e){}
      await wait(25); actions++;
    }
    document.querySelector('[data-view="lib"]').click(); await wait(50);
    for(let round=0; round<12; round++){
      openDetail('sd'+round); await wait(10); closeModal(); await wait(10); actions+=2;
    }
    return { actions, ms: Math.round(performance.now()-t0), modalOpen:document.querySelector('#modal').classList.contains('show') };
  }catch(e){ return { err:String(e && e.stack || e), actions }; }
})()`);
ok('v3.109 rapid UI switching storm completes', storm && !storm.err && storm.actions >= 120 && storm.modalOpen === false, JSON.stringify(storm).slice(0,400));

// ---------- v3.111: extreme dataset + storage + search + confirm-dialog storm ----------
const extreme = await ev(`(async()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const t0=performance.now();
  try{
    const cats=['家常','川菜','汤类','主食'];
    state.cats=cats;
    state.dishes=Array.from({length:400},(_,i)=>({id:'ex'+i,name:'批量菜品'+i,cat:cats[i%4],tags:[i%2?'快手':'下饭','压测'],ingredients:[{name:'食材'+(i%12),amount:'1',unit:'份'}],steps:'切配 2 分钟\\n翻炒 3 分钟',images:[],url:'',createdAt:Date.now()-i*1000,updatedAt:Date.now()-i*1000,cookCount:i%5,rating:(i%5)+1}));
    state.memos=Array.from({length:160},(_,i)=>({id:'em'+i,title:'批量备忘'+i,content:'- [ ] 待办 '+i+'\\n批量正文 '+i,tags:[i%3?'家务':'购物'],createdAt:Date.now()-i*500,updatedAt:Date.now()-i*500}));
    state.pantry=Array.from({length:150},(_,i)=>({id:'ep'+i,name:'批量库存'+i,amount:'2 份',expiry:'2026-12-25',addedAt:new Date().toISOString()}));
    state.cookHistory=Array.from({length:240},(_,i)=>({id:'eh'+i,dishId:'ex'+(i%400),dishName:'批量菜品'+(i%400),date:'2026-12-'+String((i%28)+1).padStart(2,'0'),at:new Date(Date.now()-i*3600000).toISOString(),servings:2}));
    state.dietEvents=Array.from({length:240},(_,i)=>({id:'ee'+i,type:'meal',timestamp:Date.now()-i*600000,ingredient:'食材'+i,amount:'1 份',cost:i%20,memberId:null,sourceId:''}));
    save();
    for(let i=0;i<60;i++){ save(); JSON.parse(JSON.stringify(state)); }
    renderDishes(); renderMemos();
    document.querySelector('[data-view="week"]').click(); try{ renderWeek(); }catch(e){}
    document.querySelector('[data-view="plan"]').click(); try{ renderMeals(); }catch(e){}
    document.querySelector('[data-view="lib"]').click(); renderDishes();
    const s=document.querySelector('#search');
    s.value='批量菜品399'; s.dispatchEvent(new Event('input',{bubbles:true})); await wait(230);
    const matchCards=document.querySelectorAll('#dishGrid .dish').length;
    const matchText=document.querySelector('#dishGrid').textContent.includes('批量菜品399');
    s.value='__不存在的菜__'; s.dispatchEvent(new Event('input',{bubbles:true})); await wait(230);
    const emptyCards=document.querySelectorAll('#dishGrid .dish').length;
    const emptyShown=emptyCards===0 || /没有|无匹配|暂无/.test(document.querySelector('#dishGrid').textContent);
    s.value=''; s.dispatchEvent(new Event('input',{bubbles:true})); await wait(230);
    return { ms:Math.round(performance.now()-t0), dishes:state.dishes.length, memos:state.memos.length, cards:document.querySelectorAll('#dishGrid .dish').length, matchCards, matchText, emptyCards, emptyShown };
  }catch(e){ return { err:String(e&&e.stack||e) }; }
})()`);
ok('v3.111 extreme dataset save/search/render stays responsive', extreme && !extreme.err && extreme.dishes === 400 && extreme.memos === 160 && extreme.matchText && extreme.matchCards >= 1 && extreme.emptyShown && extreme.cards >= 1 && extreme.ms < 9000, JSON.stringify(extreme).slice(0,500));

const confirmStorm = await ev(`(async()=>{
  appCfg.confirmDanger = true;
  let resolvedFalse = 0;
  for(let i=0;i<60;i++){
    const p = confirmDanger('压测确认', '点击遮罩取消 ' + i, '确定');
    const modal = document.querySelector('#modal');
    if(!modal.classList.contains('show')) return { err:'modal not shown', i };
    modal.click();
    const r = await Promise.race([p, new Promise(res=>setTimeout(()=>res('TIMEOUT'), 400))]);
    if(r === false) resolvedFalse++;
    if(document.body.classList.contains('modal-open')) return { err:'modal-open leaked', i };
  }
  return { total:60, resolvedFalse, modalOpen:document.querySelector('#modal').classList.contains('show'), bodyLocked:document.body.classList.contains('modal-open') };
})()`);
ok('v3.111 confirmDanger backdrop storm resolves 60/60 without UI lock', confirmStorm && !confirmStorm.err && confirmStorm.resolvedFalse === 60 && !confirmStorm.modalOpen && !confirmStorm.bodyLocked, JSON.stringify(confirmStorm));

// ---------- settings desktop panel layout & screenshots ----------
await ev(`openSettings('data')`); await sleep(320);
const settingsLayout = await ev(`(()=>{
  const panel=document.querySelector('#settingsOverlay .settings-panel');
  const r=panel?panel.getBoundingClientRect():{width:0,height:0};
  const host=document.querySelector('#settingsDataHost');
  const sec=host?host.querySelector('section'):null;
  const cards=sec?[...sec.children].filter(c=>c.classList.contains('card')):[];
  const grid=sec?getComputedStyle(sec):{display:'',gridTemplateColumns:''};
  const cols=String(grid.gridTemplateColumns||'').split(' ').filter(Boolean).length;
  const wide=sec?[...sec.querySelectorAll('.card.settings-wide')].length:0;
  return { panelW:Math.round(r.width), panelH:Math.round(r.height), display:grid.display, cols, cards:cards.length, wide,
    overflowPanel:panel?panel.scrollWidth-panel.clientWidth:0, overflowDoc:document.documentElement.scrollWidth-window.innerWidth,
    viewport:[window.innerWidth,window.innerHeight] };
})()`);
ok('v3.109 desktop settings uses centered wide 2-column panel', settingsLayout && settingsLayout.panelW >= 900 && settingsLayout.panelW <= 1140 && settingsLayout.display === 'grid' && settingsLayout.cols === 2 && settingsLayout.cards >= 8 && settingsLayout.wide >= 2 && settingsLayout.overflowPanel <= 1 && settingsLayout.overflowDoc <= 1, JSON.stringify(settingsLayout).slice(0,400));
await shot('stress-desktop-settings-data');
await ev(`document.querySelector('#settingsTabs [data-settings-tab="appearance"]').click()`); await sleep(260);
const appearanceLayout = await ev(`(()=>{ const sec=document.querySelector('#v-appearance'); const grid=getComputedStyle(sec); const cols=String(grid.gridTemplateColumns||'').split(' ').filter(Boolean).length; return { display:grid.display, cols, cards:sec.children.length, overflow:document.documentElement.scrollWidth-window.innerWidth }; })()`);
ok('v3.109 desktop appearance settings is 2-column', appearanceLayout && appearanceLayout.display === 'grid' && appearanceLayout.cols === 2 && appearanceLayout.cards >= 4 && appearanceLayout.overflow <= 1, JSON.stringify(appearanceLayout));
await shot('stress-desktop-settings-appearance');
await ev(`document.querySelector('#settingsTabs [data-settings-tab="api"]').click()`); await sleep(200);
const apiLayout = await ev(`(()=>{ const p=document.querySelector('#settingsApiPane'); const st=getComputedStyle(p); return {on:p.classList.contains('on'), display:st.display, cols:String(st.gridTemplateColumns||'').split(' ').filter(Boolean).length}; })()`);
ok('v3.109 desktop API settings pane is 2-column', apiLayout && apiLayout.on && apiLayout.display === 'grid' && apiLayout.cols === 2, JSON.stringify(apiLayout));
await ev(`closeSettings()`); await sleep(200);

// ---------- responsive resize ----------
await setViewport(1000, 720, false);
await ev(`document.querySelector('[data-view="tools"]').click()`); await sleep(200);
const narrowDesk = await ev(`(()=>{ const wrap=document.querySelector('.wrap').getBoundingClientRect(); const st=getComputedStyle(document.querySelector('#v-tools')); return {wrapW:Math.round(wrap.width), cols:st.gridTemplateColumns.split(' ').filter(Boolean).length, overflow:document.documentElement.scrollWidth-window.innerWidth}; })()`);
ok('v3.109 1000px desktop window keeps 2-column tools without overflow', narrowDesk && narrowDesk.cols === 2 && narrowDesk.overflow <= 1, JSON.stringify(narrowDesk));
await setViewport(1600, 1000, false); await sleep(200);
const wideDesk = await ev(`(()=>{ const wrap=document.querySelector('.wrap').getBoundingClientRect(); return {wrapW:Math.round(wrap.width), wrapMax:getComputedStyle(document.querySelector('.wrap')).maxWidth, overflow:document.documentElement.scrollWidth-window.innerWidth}; })()`);
ok('v3.109 1600px desktop width remains readable', wideDesk && wideDesk.wrapW >= 1200 && wideDesk.wrapW <= 1400 && wideDesk.overflow <= 1, JSON.stringify(wideDesk));

// ---------- mobile viewport sanity ----------
await setViewport(390, 844, true);
await send('Page.reload', { ignoreCache: true });
await sleep(1500);
await ev(`document.querySelector('[data-view="lib"]').click()`); await sleep(180);
const mobile = await ev(`(()=>{ const wrap=document.querySelector('.wrap').getBoundingClientRect(); const seg=document.querySelector('.seg'); const btns=[...seg.querySelectorAll('button[data-view]')]; const rows=new Set(btns.map(b=>Math.round(b.getBoundingClientRect().top))).size; return {wrapW:Math.round(wrap.width), navRows:rows, overflow:document.documentElement.scrollWidth-window.innerWidth, libVisible:!!document.querySelector('#v-lib.on')}; })()`);
ok('v3.109 mobile layout keeps 2-row nav and no horizontal overflow', mobile && mobile.wrapW <= 390 && mobile.navRows === 2 && mobile.overflow <= 1 && mobile.libVisible, JSON.stringify(mobile));
await shot('stress-mobile-lib');

// ---------- page-level errors ----------
const fatal = errors.filter(e => !/mojo|Mojo|net::ERR|ERR_/i.test(e));
ok('v3.109 stress run has no runtime exceptions', fatal.length === 0, fatal.join(' | ').slice(0, 500));

const report = { startedAt: new Date().toISOString(), results, runtimeErrors: fatal, screenshots: fs.readdirSync(artifacts).filter(f => f.startsWith('stress-') && f.endsWith('.png')) };
fs.writeFileSync(path.join(artifacts, 'stress-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass), runtimeErrors: fatal }, null, 2));
process.exitCode = results.some(r => !r.pass) ? 1 : 0;
ws.close();