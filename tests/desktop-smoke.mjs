import { APP_VERSION, APP_VERSION_CODE } from './_version.mjs';
// Smoke test for packaged MenuApp desktop EXE over CDP (v3.110).
// Usage: node desktop-smoke.mjs <cdp-port> <artifact-dir>
import fs from 'node:fs';
import path from 'node:path';

const port = Number(process.argv[2] || 9333);
const artifacts = process.argv[3] || path.resolve('artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const errors = [];
const check = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' | ' + JSON.stringify(detail).slice(0, 260)}`); };

const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = list.find(x => x.type === 'page');
if (!target) throw new Error('no page target');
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
  const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  if (r?.data) fs.writeFileSync(path.join(artifacts, name + '.png'), Buffer.from(r.data, 'base64'));
};
await send('Runtime.enable'); await send('Page.enable');
// v3.127: 小屏远程/虚拟机（如 1280 宽）上实际窗口达不到桌面宽屏阈值，统一用 1440x900 桌面视口验收布局
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(1200);
// 全新用户数据会先出现语言选择、再出现使用守则；依次完成并等待 reload 后重新连接页面。
let gateActions = [];
for (let i = 0; i < 4; i++) {
  const action = await ev(`(()=>{
    const lg=document.querySelector('#langGate'); if(lg && !lg.hidden){ const b=document.querySelector('#langConfirm'); if(b && !b.disabled){ b.click(); return 'lang'; } return 'lang-blocked'; }
    const tg=document.querySelector('#termsGate'); if(tg && !tg.hidden){ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled){ b.click(); return 'terms'; } return 'terms-blocked'; }
    return '';
  })()`);
  if (!action) break;
  gateActions.push(action);
  await sleep(1200);
}
if (gateActions.includes('lang-blocked') || gateActions.includes('terms-blocked')) {
  throw new Error('first-run gate could not be dismissed: ' + JSON.stringify(gateActions));
}
const res = await ev(`(()=>{
  const wrap=document.querySelector('.wrap').getBoundingClientRect();
  const seg=document.querySelector('.seg'); const btns=[...seg.querySelectorAll('button[data-view]')];
  const navRows=new Set(btns.map(b=>Math.round(b.getBoundingClientRect().top))).size;
  return {
    viewport:{ w:window.innerWidth, h:window.innerHeight, dpr:window.devicePixelRatio },
    bridge: (()=>{ try{ return { isDesktop:AndroidBridge.isDesktop, version:AndroidBridge.getAppVersion(), code:AndroidBridge.getAppVersionCode && AndroidBridge.getAppVersionCode(), abi:AndroidBridge.getDeviceAbi(), hasPickImage:typeof AndroidBridge.pickImage, hasSaveFileEx:typeof AndroidBridge.saveFileEx, hasSaveWallPhoto:typeof AndroidBridge.saveWallPhoto, hasSaveDiaryPhoto:typeof AndroidBridge.saveDiaryPhoto, hasPickFolder:typeof AndroidBridge.pickFolder, hasTrashBridge:typeof AndroidBridge.restoreTrash, hasExportMigration:typeof AndroidBridge.exportMigrationArchive, hasPickMigration:typeof AndroidBridge.pickMigrationArchive, hasCommitMigration:typeof AndroidBridge.commitMigrationArchive, hasCancelMigration:typeof AndroidBridge.cancelMigrationArchive }; }catch(e){ return { err:String(e) }; } })(),
    hardware: (()=>{ try{ return JSON.parse(AndroidBridge.getHardwareInfo()); }catch(e){ return { err:String(e) }; } })(),
    locale: (()=>{ try{ return JSON.parse(AndroidBridge.getLocaleState()); }catch(e){ return { err:String(e) }; } })(),
    bodyClass: document.body.className,
    navLefts: btns.map(b => Math.round(b.getBoundingClientRect().left)),
    nav: { count:btns.length, views:btns.map(b=>b.dataset.view), hasDiary:!!seg.querySelector('[data-view="diary"]'), hasWall:!!seg.querySelector('[data-view="wall"]'), rows:navRows },
    removed: { trashCard:!!document.querySelector('#trashCard'), versionCard:!!document.querySelector('#versionCard'), versionDish:!!document.querySelector('#versionDish'), stateTrash:('trash' in state), stateVersions:('dishVersions' in state), mmTrash:typeof window.mmTrashPut, mmVersion:typeof window.mmSaveDishVersion },
    layout: { wrapW:Math.round(wrap.width), wrapMax:getComputedStyle(document.querySelector('.wrap')).maxWidth, overflow:document.documentElement.scrollWidth-window.innerWidth }
  };
})()`);
check('desktop bridge injected with version ' + APP_VERSION + ' (' + APP_VERSION_CODE + ')', res.bridge && res.bridge.isDesktop === true && res.bridge.version === APP_VERSION + ' (' + APP_VERSION_CODE + ') Desktop' && res.bridge.abi === 'win32-x64' && res.bridge.hasPickImage === 'function' && res.bridge.hasSaveFileEx === 'function' && res.bridge.hasSaveWallPhoto === 'function' && res.bridge.hasSaveDiaryPhoto === 'function' && res.bridge.hasPickFolder === 'function' && res.bridge.hasExportMigration === 'function' && res.bridge.hasPickMigration === 'function' && res.bridge.hasCommitMigration === 'function' && res.bridge.hasCancelMigration === 'function', res.bridge);
check('hardware info reports Windows desktop', res.hardware && res.hardware.ok && /Windows/.test(res.hardware.system || '') && /Desktop/.test(res.hardware.appVersion || ''), res.hardware);
check('locale state readable', res.locale && Array.isArray(res.locale.system) && !res.locale.err, res.locale);
check('10 nav tabs with diary and achievement wall', res.nav && res.nav.count === 10 && res.nav.hasDiary && res.nav.hasWall && res.nav.views.includes('diary') && res.nav.views.includes('wall') && res.nav.views.includes('tools'), res.nav);
// v3.127: 全新配置下桌面端默认是自动侧边栏布局（≥800px 生效，10 项纵向排列、wrap max-width 1180px）；
// 若用户配置为顶部选项卡则为单行。两种布局都必须无横向溢出且保持宽屏主内容区。
const railLayout = /\blayout-rail\b/.test(res.bodyClass || '');
check('desktop nav layout valid for auto rail (vertical) or tabs (single row)', railLayout ? (res.nav.rows === 10 && res.navLefts.every(x => x >= 0 && x <= 24)) : (res.nav.rows === 1), { railLayout, rows: res.nav.rows, lefts: res.navLefts, bodyClass: res.bodyClass });
check('desktop window is wide layout (rail 1180px or tabs >=1200px)', res.viewport && res.viewport.w >= 1100 && res.layout && res.layout.wrapW >= 1000 && parseFloat(res.layout.wrapMax) >= (railLayout ? 1180 : 1200) && res.layout.overflow <= 1, { viewport: res.viewport, layout: res.layout, railLayout });
check('trash & version-history removed in packaged app', res.removed && !res.removed.trashCard && !res.removed.versionCard && !res.removed.versionDish && res.removed.stateTrash === false && res.removed.stateVersions === false && res.removed.mmTrash === 'undefined' && res.removed.mmVersion === 'undefined', res.removed);

await ev(`document.querySelector('[data-view="tools"]').click()`); await sleep(350);
const toolsLayout = await ev(`(()=>{ const t=document.querySelector('#v-tools'); const st=getComputedStyle(t); const tiles=[...t.querySelectorAll('#toolsHubGrid .tool-tile')].filter(c=>c.offsetParent!==null); const hub=document.getElementById('toolsHub'); const grid=document.getElementById('toolsHubGrid'); return { display:st.display, cols:st.gridTemplateColumns.split(' ').filter(Boolean).length, hubVisible: !!hub && !hub.hidden, tiles:tiles.length, tileCols: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0 }; })()`);
check('desktop tools hub renders tool tiles in a multi-column grid', toolsLayout && toolsLayout.display === 'grid' && toolsLayout.cols === 2 && toolsLayout.hubVisible && toolsLayout.tiles >= 10 && toolsLayout.tileCols >= 2, toolsLayout);
await shot('desktop-exe-tools');

await ev(`openSettings('data')`); await sleep(350);
const storageOverview = await ev(`(async()=>{
  const t0 = Date.now();
  for (let i = 0; i < 80; i++) {
    if (window.__storageOverviewData && window.__storageOverviewData.source === 'desktop') break;
    await new Promise(r => setTimeout(r, 100));
  }
  const d = window.__storageOverviewData || {};
  return {
    hasAsyncBridge: typeof AndroidBridge.requestStorageBreakdown,
    hasLegacySyncBridge: typeof AndroidBridge.getStorageBreakdown,
    source: d.source, estimated: d.estimated, categories: (d.categories || []).length,
    files: d.appTotalFiles, total: d.total, free: d.free,
    summary: (document.querySelector('#storageOverviewSummary') || {}).textContent || '',
    cached: !!window.__storageOverviewCache, ms: Date.now() - t0
  };
})()`);
check('desktop storage overview uses async bridge and reports desktop data', storageOverview && storageOverview.hasAsyncBridge === 'function' && storageOverview.source === 'desktop' && storageOverview.estimated === false && storageOverview.categories >= 1 && /设备已用/.test(storageOverview.summary || '') && storageOverview.cached === true && storageOverview.ms < 10000, storageOverview);
const settingsLayout = await ev(`(()=>{ const panel=document.querySelector('#settingsOverlay .settings-panel'); const r=panel.getBoundingClientRect(); const sec=document.querySelector('#settingsDataHost section'); const st=getComputedStyle(sec); const mig=document.querySelector('#migrationCard'); return { panelW:Math.round(r.width), display:st.display, cols:st.gridTemplateColumns.split(' ').filter(Boolean).length, cards:sec.children.length, hasMigrationCard:!!mig && mig.className.includes('settings-wide') && !!document.querySelector('#migrationExport') && !!document.querySelector('#migrationImport'), overflow:document.documentElement.scrollWidth-window.innerWidth }; })()`);
check('desktop settings modal is centered 2-column panel', settingsLayout && settingsLayout.panelW >= 850 && settingsLayout.panelW <= 1140 && settingsLayout.display === 'grid' && settingsLayout.cols === 2 && settingsLayout.cards >= 8 && settingsLayout.overflow <= 1, settingsLayout);
check('desktop data settings shows data-migration card', settingsLayout && settingsLayout.hasMigrationCard === true, settingsLayout);
await shot('desktop-exe-settings-data');
await ev(`document.querySelector('#settingsTabs [data-settings-tab="appearance"]').click()`); await sleep(300);
const wall = await ev(`(()=>{ const oldD=state.dishes, oldBg=appCfg.bg; try{ state.dishes=[{id:'s1',name:'冒烟菜',images:['data:image/svg+xml;base64,AA==']}]; appCfg.bg={image:'data:image/svg+xml;base64,BB=='}; renderImageWall(); return { items:collectWallImages().map(x=>x.type), status:document.querySelector('#imageWallStatus')?.textContent||'', wallVisible:!!document.querySelector('#imageWall')?.offsetParent }; } finally { state.dishes=oldD; appCfg.bg=oldBg; renderImageWall(); } })()`);
check('appearance image wall dish+bg only', wall && wall.items.join(',') === 'dish,bg' && /共 2 张图片/.test(wall.status || '') && wall.wallVisible === true, wall);
await shot('desktop-exe-appearance');
await ev(`closeSettings()`); await sleep(200);

// rapid view switching in Electron
const storm = await ev(`(async()=>{ const views=['lib','rand','plan','week','shop','timer','memo','tools']; let n=0; for(let r=0;r<8;r++){ for(const v of views){ const b=document.querySelector('[data-view="'+v+'"]'); if(b){ b.click(); n++; } } await new Promise(r=>setTimeout(r,10)); } return { n, modalOpen:document.querySelector('#modal').classList.contains('show') }; })()`);
check('rapid UI switching in packaged app completes', storm && storm.n === 64 && storm.modalOpen === false, storm);

// memo bridge permanent delete
const memo = await ev(`(()=>{ try{ const r=JSON.parse(AndroidBridge.saveMemo('desktop-smoke-3113','desktop smoke 3113')); if(r.ok && AndroidBridge.deleteMemo) AndroidBridge.deleteMemo(r.uri||'', r.path||'', r.name||''); return r; }catch(e){ return { err:String(e) }; } })()`);
check('memo save/delete bridge works in packaged app', memo && memo.ok === true && /备忘录目录/.test(memo.location || ''), memo);

// v3.129: 成果墙/日记照片保存走异步 bridge-async，回归桌面端选图后无反应（15 秒超时）问题
const wallBridge = await ev(`(async()=>{
  try{
    const c = document.createElement('canvas'); c.width = 16; c.height = 12;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#c33'; ctx.fillRect(0, 0, 16, 12);
    const dataUrl = c.toDataURL('image/jpeg', 0.85);
    const callNative = (cbName, api) => new Promise(resolve=>{
      let done = false;
      const timer = setTimeout(()=>{ if(!done){ done = true; resolve({ timeout:true }); } }, 4000);
      window[cbName] = (url)=>{ if(done) return; done = true; clearTimeout(timer); resolve({ url:String(url || '') }); };
      try{
        const ret = AndroidBridge[api](dataUrl);
        if(ret && typeof ret.then === 'function') ret.then(r=>{ if(r === false && !done){ done = true; clearTimeout(timer); resolve({ returned:r }); } });
      }catch(e){ if(!done){ done = true; clearTimeout(timer); resolve({ threw:String(e && e.message || e) }); } }
    });
    const origWall = window.onNativeWallPhoto, origDiary = window.onNativeDiaryPhoto;
    const wallSave = await callNative('onNativeWallPhoto', 'saveWallPhoto');
    const diarySave = await callNative('onNativeDiaryPhoto', 'saveDiaryPhoto');
    window.onNativeWallPhoto = origWall; window.onNativeDiaryPhoto = origDiary;
    document.querySelector('[data-view="wall"]').click();
    await new Promise(r=>setTimeout(r,250));
    const before = state.wallImages.length;
    const blob = await (await fetch(dataUrl)).blob();
    const f = new File([blob], '冒烟成果.png', { type:'image/png' });
    const dt = new DataTransfer(); dt.items.add(f);
    const inp = document.querySelector('#wallFile'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles:true }));
    let added = false;
    for(let i=0; i<60; i++){ await new Promise(r=>setTimeout(r,100)); if(state.wallImages.length > before){ added = true; break; } }
    return { wallSave, diarySave, before, after:state.wallImages.length, added, tiles:document.querySelectorAll('#wallGrid .wall-tile').length, btn:(document.querySelector('#wallUploadBtn') || {}).textContent || '', toast:(document.querySelector('.toast') || {}).textContent || '' };
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
check('achievement wall & diary photo async bridges save and wall upload renders tile', wallBridge && /\/media\/images\/wall_/.test(wallBridge.wallSave && wallBridge.wallSave.url || '') && /\/media\/images\/diary_/.test(wallBridge.diarySave && wallBridge.diarySave.url || '') && wallBridge.added === true && wallBridge.after === wallBridge.before + 1 && wallBridge.tiles >= 1 && /上传菜品成果/.test(wallBridge.btn || ''), wallBridge);
await shot('desktop-exe-wall-upload');

const fatal = errors.filter(e => !/mojo|net::ERR|ERR_/i.test(e));
check('no runtime exceptions', fatal.length === 0, fatal);
const report = { startedAt: new Date().toISOString(), results, runtimeErrors: fatal };
fs.writeFileSync(path.join(artifacts, 'desktop-smoke-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass) }, null, 2));
ws.close();
process.exitCode = results.some(r => !r.pass) ? 1 : 0;