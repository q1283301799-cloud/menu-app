// v3.117 侧边栏（平板 / 桌面）布局切换回归：
// 1) ≥800px 自动进入侧边栏；2) 手动三档（自动 / 顶部选项卡 / 侧边栏）即时生效并持久化；
// 3) 图标收起（rail-mini）；4) 窄屏不出现切换按钮且仍是顶部选项卡；5) 各宽度无横向溢出。
// Usage: node layout-3117.mjs <cdp-port> <base-url> <artifact-dir>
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
  await sleep(320);
};
const railState = () => ev(`(()=>{
  const seg=document.querySelector('.seg');
  const wrap=document.querySelector('.wrap');
  const segBox=seg.getBoundingClientRect();
  const btn=document.querySelector('#layoutToggle');
  return {
    rail:document.body.classList.contains('layout-rail'),
    mini:document.body.classList.contains('rail-mini'),
    flex:getComputedStyle(seg).flexDirection,
    pos:getComputedStyle(seg).position,
    segW:Math.round(segBox.width),
    segLeft:Math.round(segBox.left),
    wrapLeft:Math.round(wrap.getBoundingClientRect().left),
    navCollapsed:seg.classList.contains('nav-collapsed'),
    toggleShown:!!btn && getComputedStyle(btn).display!=='none',
    cfg:appCfg.layoutMode, miniCfg:appCfg.railMini,
    overflow:document.documentElement.scrollWidth-window.innerWidth
  };
})()`);

await send('Runtime.enable');
await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.AndroidBridge = Object.assign(window.AndroidBridge || {}, {
    isDesktop:false,
    getDeviceAbi(){ return 'arm64-v8a'; },
    getAppVersionName(){ return '3.117'; },
    vibrate(){ return true; },
    saveFileEx(){ return true; }
  });
` });
await setViewport(1280, 900, false);
await send('Page.navigate', { url: base + '/?layout3117=' + Date.now() });
for (let i = 0; i < 60; i++) { if (await ev(`typeof appCfg!=='undefined' && !!document.querySelector('#layoutToggle')`)) break; await sleep(200); }
const appVer = await ev(`typeof APP_VERSION_FALLBACK==='string'?APP_VERSION_FALLBACK:'3.117'`);
await ev(`localStorage.clear(); localStorage.setItem('menu-terms-accepted:'+${JSON.stringify(appVer)}+':v2','yes'); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN')`);
await send('Page.reload', { ignoreCache: true });
await sleep(1600);
for (let i = 0; i < 40; i++) { if (await ev(`document.readyState==='complete' && !!document.querySelector('#layoutToggle')`)) break; await sleep(200); }
await ev(`(()=>{ state.dishes=[]; for(let i=0;i<6;i++) state.dishes.push({id:'L'+i,name:'布局菜'+i,cat:'菜类',tags:['家常'],ingredients:[{name:'盐',amount:'2g',unit:'克'}],steps:'切\\n炒',images:[],cookMinutes:12,difficulty:'easy',servings:2,favorite:false,rating:4}); save(); renderDishes(); applyLayoutMode(); return true })()`);
await sleep(320);

/* 1. 1280 默认自动侧栏 */
let s = await railState();
ok('1280 auto rail on', s.rail === true && s.pos === 'fixed' && s.flex === 'column' && s.segW >= 200, JSON.stringify(s));
ok('1280 content pushed right of rail', s.wrapLeft >= s.segW - 2, JSON.stringify({ wrapLeft: s.wrapLeft, segW: s.segW }));
ok('1280 no horizontal overflow', s.overflow <= 1, JSON.stringify(s));
await shot('layout-1280-rail');

/* 2. 手动切到顶部选项卡 */
await ev(`document.querySelector('#layoutToggle').click()`); await sleep(360);
s = await railState();
ok('toggle -> tabs mode', s.rail === false && s.cfg === 'tabs' && s.navCollapsed === false, JSON.stringify(s));
ok('tabs mode no overflow at 1280', s.overflow <= 1, JSON.stringify(s));
await shot('layout-1280-tabs');

/* 3. 手动切回侧栏 + 图标收起 */
await ev(`document.querySelector('#layoutToggle').click()`); await sleep(360);
await ev(`document.querySelector('#railCollapse').click()`); await sleep(360);
s = await railState();
ok('collapse -> mini rail', s.rail === true && s.mini === true && s.miniCfg === true && s.segW <= 96, JSON.stringify(s));
ok('mini rail keeps content aligned', s.wrapLeft >= s.segW - 2 && s.overflow <= 1, JSON.stringify(s));
await shot('layout-1280-mini');

/* 4. 收起状态持久化：刷新后仍为 mini */
await send('Page.reload'); await sleep(1200);
for (let i = 0; i < 40; i++) {
  const ready = await ev(`document.readyState==='complete' && document.body.classList.contains('layout-rail')`);
  if (ready === true) break;
  await sleep(200);
}
await sleep(300);
s = await railState();
ok('mini state persists after reload', s.rail === true && s.mini === true, JSON.stringify(s));

/* 5. 设置面板三档 chip 与图标收起开关同步 */
await ev(`(()=>{ appCfg.railMini=false; saveCfg(); applyLayoutMode(); document.querySelector('#toolsSettingsBtn').click(); return true })()`); await sleep(420);
await ev(`document.querySelector('[data-settings-tab="appearance"]').click()`); await sleep(300);
const cfgUi = await ev(`(()=>{
  const chips=[...document.querySelectorAll('#layoutChoice .chip')];
  const on=chips.filter(c=>c.classList.contains('on')).map(c=>c.dataset.layout);
  const mini=document.querySelector('#railMiniCfg');
  return { count:chips.length, on, miniChecked:!!mini&&mini.checked, hasMini:!!mini };
})()`);
ok('appearance shows 3 layout chips with active state', cfgUi && cfgUi.count === 3 && cfgUi.on.length === 1 && cfgUi.on[0] === 'rail', JSON.stringify(cfgUi));
const chipTabs = await ev(`(()=>{ document.querySelectorAll('#layoutChoice .chip')[1].click(); return true })()`); await sleep(300);
s = await railState();
ok('chip "顶部选项卡" switches immediately', chipTabs === true && s.rail === false && s.cfg === 'tabs', JSON.stringify(s));
await ev(`document.querySelectorAll('#layoutChoice .chip')[2].click()`); await sleep(300);
s = await railState();
ok('chip "侧边栏" switches immediately', s.rail === true && s.cfg === 'rail', JSON.stringify(s));
await ev(`document.querySelectorAll('#layoutChoice .chip')[0].click()`); await sleep(260);
await ev(`document.querySelector('#settingsClose').click()`); await sleep(260);

/* 6. 平板 834 自动侧栏（3 列卡片） */
await setViewport(834, 1000, false);
s = await railState();
const cards834 = await ev(`(()=>{ const g=document.querySelector('#dishGrid')||document.querySelector('.grid'); const cs=getComputedStyle(g); return { cols:cs.gridTemplateColumns.split(' ').filter(Boolean).length, w:Math.round(g.getBoundingClientRect().width) }; })()`);
ok('834 auto rail on', s.rail === true && s.segW >= 200 && s.overflow <= 1, JSON.stringify(s));
ok('834 rail grid uses 3 columns', cards834 && cards834.cols === 3, JSON.stringify(cards834));
await shot('layout-834-rail');

/* 7. 768 仍是顶部选项卡（自动阈值 800） */
await setViewport(768, 1024, false);
s = await railState();
ok('768 stays tabs mode', s.rail === false && s.flex !== 'column' && s.overflow <= 1, JSON.stringify(s));
ok('768 shows layout toggle (>=760)', s.toggleShown === true, JSON.stringify(s));
await shot('layout-768-tabs');

/* 8. 手机 390：无切换按钮、无侧栏 */
await setViewport(390, 844, true);
s = await railState();
ok('390 hides layout toggle', s.toggleShown === false, JSON.stringify(s));
ok('390 never renders rail', s.rail === false && s.overflow <= 1, JSON.stringify(s));
await shot('layout-390-mobile');

/* 9. 恢复自动 + 侧栏模式下不出现「拖动排序」提示残留（导航为纵向） */
await setViewport(1024, 820, false);
await ev(`(()=>{ appCfg.layoutMode='auto'; appCfg.railMini=false; saveCfg(); applyLayoutMode(); return true })()`); await sleep(320);
const segBox = await ev(`(()=>{ const seg=document.querySelector('.seg'); const r=seg.getBoundingClientRect(); const btns=[...seg.querySelectorAll('button[data-view]')]; const tops=new Set(btns.map(b=>Math.round(b.getBoundingClientRect().top))); return { rows:tops.size, btns:btns.length, left:Math.round(r.left) }; })()`);
ok('1024 rail nav is vertical with all 10 entries', segBox && segBox.btns === 10 && segBox.rows === 10 && segBox.left === 0, JSON.stringify(segBox));

/* 10. 运行时异常 */
ok('no runtime exceptions', errors.length === 0, errors.slice(0, 3).join(' | '));

ws.close();
const failed = results.filter(r => !r.pass);
console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed, runtimeErrors: errors }, null, 2));
process.exit(failed.length ? 1 : 0);