// v3.166 设置独立子页回归：hash 路由、只显示目标项、返回/复制链接、历史前进后退、主标签切换、深链直达
import fs from 'node:fs';
import path from 'node:path';
const port = Number(process.argv[2] || 9568);
const base = process.argv[3] || 'http://127.0.0.1:18767';
const artifacts = process.argv[4] || path.resolve('artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const add = (n, p, d = '') => { results.push({ name:n, pass:!!p, detail:String(d).slice(0,900) }); console.log((p ? 'PASS ' : 'FAIL ') + n + (p ? '' : ' :: ' + d)); };
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once:true }); ws.addEventListener('error', rej, { once:true }); });
let seq = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.error ? { __cdpError:m.error } : (m.result ?? {})); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || 'exception');
});
const send = (method, params = {}) => new Promise(r => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression, tries = 4) => {
  let last = '';
  for (let a = 0; a < tries; a++) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise:true, returnByValue:true });
    if (!r) { last = 'empty'; await sleep(250); continue; }
    if (r.__cdpError) { last = r.__cdpError.message || 'cdp'; if (!/context|navigat|target|destroy|closed/i.test(last)) return { __error:last }; await sleep(300); continue; }
    if (r.exceptionDetails) return { __error:r.exceptionDetails.exception?.description || r.exceptionDetails.text };
    return r.result?.value;
  }
  return { __error:last };
};
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:2, mobile:true });
await send('Page.addScriptToEvaluateOnNewDocument', { source:`
  window.AndroidBridge = {
    isDesktop:false, getDeviceAbi(){return 'arm64-v8a';}, vibrate(){return true;},
    setKeepScreenOn(){}, updateWidget(){}, scheduleReminder(){return true;}, cancelAllReminders(){},
    requestNotificationPermission(){}, testReminderNotification(){}, saveFileEx(){return true;},
    deleteImage(){}, deleteVideo(){}, listMediaFiles(){ return JSON.stringify({ ok:true, files:[] }); }
  };
` });
await send('Page.navigate', { url: base + '/?settingsubpage=' + Date.now() });
await sleep(1500);
for (let i = 0; i < 80; i++) {
  const r = await ev(`document.readyState==='complete' && typeof MenuSettingsSubnav!=='undefined' && typeof openSettings==='function' && typeof switchSettingsTab==='function' && typeof closeSettings==='function'`, 1);
  if (r === true) break; await sleep(120);
}
await ev(`(()=>{ const g=document.querySelector('#termsGate'); if(g && !g.hidden){ const c=document.querySelector('#termsAgree'); if(c&&!c.checked)c.click(); const b=document.querySelector('#termsAccept'); if(b&&!b.disabled)b.click(); return true; } return false; })()`);
await sleep(800);

const snapshot = `(()=>{
  const q=s=>document.querySelector(s), qa=s=>Array.from(document.querySelectorAll(s));
  const pane=q('#settingsDataHost');
  const bar=pane?pane.querySelector('.settings-subpage-bar'):null;
  const targets=qa('#settingsDataHost .settings-subnav-target');
  const active=targets.filter(el=>el.classList.contains('settings-subpage-active'));
  return {
    open:!!(q('#settingsOverlay') && q('#settingsOverlay').classList.contains('open')),
    hash:location.hash,
    tab:(q('#settingsTabs .tools-tab.on')||{}).dataset ? q('#settingsTabs .tools-tab.on').dataset.settingsTab : '',
    dataOn:!!(pane && pane.classList.contains('on')),
    mode:!!(pane && pane.classList.contains('settings-subpage-mode')),
    barVisible:!!(bar && !bar.hidden),
    crumb:bar ? String((bar.querySelector('.settings-subpage-crumb')||{}).textContent||'').replace(/\\s+/g,' ').trim() : '',
    activeIds:active.map(el=>el.id),
    activeVisible:active.length===1 && getComputedStyle(active[0]).display!=='none',
    othersHidden:active.length===1 && targets.filter(el=>el!==active[0]).every(el=>getComputedStyle(el).display==='none'),
    chipsOn:qa('#settingsDataHost .settings-subnav-chip.on').map(el=>el.dataset.subnavTarget),
    ariaCurrent:qa('#settingsDataHost .settings-subnav-chip[aria-current="page"]').map(el=>el.dataset.subnavTarget),
    scrollTop:(q('#settingsOverlay .settings-body')||{}).scrollTop
  };
})()`;

// 1. 主标签根页：不进入子页，hash 为 #settings/<tab>，全部卡片可见
const root = await ev(`(async()=>{
  openSettings('data'); await new Promise(r=>setTimeout(r,180));
  const pane=document.querySelector('#settingsDataHost');
  const targets=Array.from(pane.querySelectorAll('.settings-subnav-target'));
  const bars=Array.from(pane.querySelectorAll('.settings-subpage-bar'));
  return { open:!!document.querySelector('#settingsOverlay.open'), hash:location.hash, tab:(document.querySelector('#settingsTabs .tools-tab.on')||{}).dataset.settingsTab, mode:pane.classList.contains('settings-subpage-mode'), barsVisible:bars.filter(b=>!b.hidden).length, chips:pane.querySelectorAll('.settings-subnav-chip').length, allVisible:targets.length>0 && targets.every(el=>getComputedStyle(el).display!=='none'), targets:targets.length };
})()`);
add('设置根页 openSettings(data) 写入 #settings/data，保持全部卡片展示且不进入子页', root && root.open && root.hash==='#settings/data' && root.tab==='data' && !root.mode && root.barsVisible===0 && root.chips>=15 && root.allVisible, JSON.stringify(root));

// 2. 点击子标签 chip -> 独立子页，只显示目标卡片，返回栏/面包屑/复制按钮可用
const enter = await ev(`(async()=>{
  const chip=Array.from(document.querySelectorAll('#settingsDataHost .settings-subnav-chip')).find(c=>c.textContent.includes('内容总管理'));
  if(chip) chip.click(); await new Promise(r=>setTimeout(r,120));
  return (${snapshot});
})()`);
add('点击“内容总管理”进入独立子页：hash 路由、仅目标项可见、返回栏与面包屑显示', enter && enter.open && enter.hash==='#settings/data/mediaHub' && enter.dataOn && enter.mode && enter.barVisible && enter.activeIds.join('|')==='dataMediaHubCard' && enter.activeVisible && enter.othersHidden && enter.crumb.includes('设置') && enter.crumb.includes('数据') && enter.crumb.includes('内容总管理') && enter.chipsOn.join('|')==='dataMediaHubCard' && enter.ariaCurrent.join('|')==='dataMediaHubCard' && enter.scrollTop===0, JSON.stringify(enter));

// 3. 子页之间切换 + 复制子页链接
const switchAndCopy = await ev(`(async()=>{
  const chips=Array.from(document.querySelectorAll('#settingsDataHost .settings-subnav-chip'));
  const chip=chips.find(c=>c.textContent.includes('存储容量总览'));
  if(chip) chip.click(); await new Promise(r=>setTimeout(r,120));
  const state=(${snapshot});
  window.__copied='';
  const orig=window.copyText;
  window.copyText=async t=>{ window.__copied=String(t); return true; };
  const copyBtn=document.querySelector('#settingsDataHost .settings-subpage-copy');
  if(copyBtn) copyBtn.click();
  await new Promise(r=>setTimeout(r,80));
  const toast=document.querySelector('.toast');
  const out={ state, copyBtn:!!copyBtn, copied:window.__copied, toast:toast?String(toast.textContent||''):'', hrefBase:location.href.split('#')[0] };
  window.copyText=orig;
  return out;
})()`);
add('子页可切换到其他设置项并更新 hash/可见项/面包屑，复制子页链接写入完整深链并提示', switchAndCopy && switchAndCopy.copyBtn && switchAndCopy.state.hash==='#settings/data/storageOverview' && switchAndCopy.state.activeIds.join('|')==='storageOverviewCard' && switchAndCopy.state.activeVisible && switchAndCopy.state.othersHidden && switchAndCopy.state.crumb.includes('存储容量总览') && switchAndCopy.state.chipsOn.join('|')==='storageOverviewCard' && switchAndCopy.copied==='menuapp://settings/data/storageOverview' && switchAndCopy.toast.includes('已复制应用内链接'), JSON.stringify(switchAndCopy));

// 4. 子页返回按钮回到主标签根页
const backBtn = await ev(`(async()=>{
  const btn=document.querySelector('#settingsDataHost .settings-subpage-back'); if(btn) btn.click(); await new Promise(r=>setTimeout(r,100));
  const pane=document.querySelector('#settingsDataHost');
  const targets=Array.from(pane.querySelectorAll('.settings-subnav-target'));
  const bar=pane.querySelector('.settings-subpage-bar');
  return { hash:location.hash, mode:pane.classList.contains('settings-subpage-mode'), barHidden:!!(bar && bar.hidden), activeCount:pane.querySelectorAll('.settings-subpage-active').length, allVisible:targets.length>0 && targets.every(el=>getComputedStyle(el).display!=='none') };
})()`);
add('子页返回按钮退出到 #settings/data 根页，所有设置项恢复显示', backBtn && backBtn.hash==='#settings/data' && !backBtn.mode && backBtn.barHidden && backBtn.activeCount===0 && backBtn.allVisible, JSON.stringify(backBtn));

// 5. 浏览器历史后退/前进同步子页
const historyNav = await ev(`(async()=>{
  const chips=()=>Array.from(document.querySelectorAll('#settingsDataHost .settings-subnav-chip'));
  const c1=chips().find(c=>c.textContent.includes('内容总管理')); if(c1) c1.click(); await new Promise(r=>setTimeout(r,80));
  const c2=chips().find(c=>c.textContent.includes('存储容量总览')); if(c2) c2.click(); await new Promise(r=>setTimeout(r,80));
  const beforeHistory=(${snapshot});
  await new Promise(res=>{ const h=()=>{ window.removeEventListener('popstate',h); setTimeout(res,90); }; window.addEventListener('popstate',h); history.back(); });
  const afterBack=(${snapshot});
  await new Promise(res=>{ const h=()=>{ window.removeEventListener('popstate',h); setTimeout(res,90); }; window.addEventListener('popstate',h); history.forward(); });
  const afterForward=(${snapshot});
  return { beforeHistory, afterBack, afterForward };
})()`);
add('popstate 历史后退/前进保持设置弹层打开并同步子页 hash、显隐与面包屑', historyNav && historyNav.beforeHistory.hash==='#settings/data/storageOverview' && historyNav.afterBack.open && historyNav.afterBack.hash==='#settings/data' && !historyNav.afterBack.mode && !historyNav.afterBack.barVisible && historyNav.afterForward.open && historyNav.afterForward.hash==='#settings/data/storageOverview' && historyNav.afterForward.activeIds.join('|')==='storageOverviewCard' && historyNav.afterForward.crumb.includes('存储容量总览'), JSON.stringify(historyNav));

// 6. 子页中切换主标签 -> 自动退出子页并写到主标签根 hash；五个主标签路由
const tabSwitch = await ev(`(async()=>{
  const chip=Array.from(document.querySelectorAll('#settingsDataHost .settings-subnav-chip')).find(c=>c.textContent.includes('内容总管理')); if(chip) chip.click(); await new Promise(r=>setTimeout(r,80));
  const before=(${snapshot});
  const btn=document.querySelector('#settingsTabs [data-settings-tab="appearance"]'); if(btn) btn.click(); await new Promise(r=>setTimeout(r,160));
  const ap=document.querySelector('#settingsAppearanceHost');
  const apTargets=Array.from(ap.querySelectorAll('.settings-subnav-target'));
  const after={ hash:location.hash, tab:(document.querySelector('#settingsTabs .tools-tab.on')||{}).dataset.settingsTab, dataOn:document.querySelector('#settingsDataHost').classList.contains('on'), appOn:ap.classList.contains('on'), appMode:ap.classList.contains('settings-subpage-mode'), appBarHidden:!!(ap.querySelector('.settings-subpage-bar') && ap.querySelector('.settings-subpage-bar').hidden), appAllVisible:apTargets.length>0 && apTargets.every(el=>getComputedStyle(el).display!=='none') };
  const roots={};
  for(const tab of ['general','appearance','data','api','about']){
    const b=document.querySelector('#settingsTabs [data-settings-tab="'+tab+'"]'); if(b) b.click(); await new Promise(r=>setTimeout(r,70));
    roots[tab]={ hash:location.hash, paneOn:!!document.querySelector('#settingsTabs .tools-tab.on[data-settings-tab="'+tab+'"]'), mode:!!document.querySelector('.settings-pane.on.settings-subpage-mode') || !!document.querySelector('.settings-host.settings-subpage-mode') };
  }
  return { before, after, roots };
})()`);
const rootsOk = tabSwitch && ['general','appearance','data','api','about'].every(t=>tabSwitch.roots[t] && tabSwitch.roots[t].hash==='#settings/'+t && tabSwitch.roots[t].paneOn && !tabSwitch.roots[t].mode);
add('子页中切换主标签退出子页，5 个主标签根路由均可往返 #settings/<tab>', tabSwitch && tabSwitch.before.mode && tabSwitch.after.hash==='#settings/appearance' && tabSwitch.after.tab==='appearance' && !tabSwitch.after.dataOn && tabSwitch.after.appOn && !tabSwitch.after.appMode && tabSwitch.after.appBarHidden && tabSwitch.after.appAllVisible && rootsOk, JSON.stringify(tabSwitch));

// 7. 关闭设置清理 hash，直接 API 打开子页，Android 返回键逐级返回
const androidBack = await ev(`(async()=>{
  const dataBtn=document.querySelector('#settingsTabs [data-settings-tab="data"]'); if(dataBtn) dataBtn.click(); await new Promise(r=>setTimeout(r,60));
  closeSettings(); await new Promise(r=>setTimeout(r,60));
  const afterClose={ open:!!document.querySelector('#settingsOverlay.open'), hash:location.hash, bodyOpen:document.body.classList.contains('settings-open') };
  openSettings('data','dataMediaHubCard'); await new Promise(r=>setTimeout(r,130));
  const opened={ hash:location.hash, mode:document.querySelector('#settingsDataHost').classList.contains('settings-subpage-mode'), activeIds:Array.from(document.querySelectorAll('#settingsDataHost .settings-subpage-active')).map(e=>e.id), crumb:String((document.querySelector('#settingsDataHost .settings-subpage-crumb')||{}).textContent||'').replace(/\\s+/g,' ').trim() };
  const b1=window.onAndroidBack(); await new Promise(r=>setTimeout(r,90));
  const after1={ ret:b1, hash:location.hash, mode:document.querySelector('#settingsDataHost').classList.contains('settings-subpage-mode'), open:!!document.querySelector('#settingsOverlay.open') };
  const b2=window.onAndroidBack(); await new Promise(r=>setTimeout(r,110));
  const after2={ ret:b2, hash:location.hash, tab:(document.querySelector('#settingsTabs .tools-tab.on')||{}).dataset.settingsTab, open:!!document.querySelector('#settingsOverlay.open') };
  const b3=window.onAndroidBack(); await new Promise(r=>setTimeout(r,80));
  const after3={ ret:b3, hash:location.hash, open:!!document.querySelector('#settingsOverlay.open'), bodyOpen:document.body.classList.contains('settings-open') };
  return { afterClose, opened, after1, after2, after3 };
})()`);
add('关闭设置清理 #settings hash；openSettings(tab,target) 直达子页；Android 返回键按 子页→数据根→通用→关闭 逐级返回', androidBack && !androidBack.afterClose.open && androidBack.afterClose.hash==='' && !androidBack.afterClose.bodyOpen && androidBack.opened.hash==='#settings/data/mediaHub' && androidBack.opened.mode && androidBack.opened.activeIds.join('|')==='dataMediaHubCard' && androidBack.opened.crumb.includes('内容总管理') && androidBack.after1.ret===true && androidBack.after1.hash==='#settings/data' && !androidBack.after1.mode && androidBack.after1.open && androidBack.after2.ret===true && androidBack.after2.hash==='#settings/general' && androidBack.after2.tab==='general' && androidBack.after2.open && androidBack.after3.ret===true && androidBack.after3.hash==='' && !androidBack.after3.open && !androidBack.after3.bodyOpen, JSON.stringify(androidBack));

// 8. 通用页 label 等非 card 项目也能独立成子页
const generalSub = await ev(`(async()=>{
  openSettings('general','settings-anchor-general-0'); await new Promise(r=>setTimeout(r,100));
  const pane=document.querySelector('#settingsGeneralPane');
  const active=pane.querySelector('.settings-subpage-active');
  const bar=pane.querySelector('.settings-subpage-bar');
  return { hash:location.hash, mode:pane.classList.contains('settings-subpage-mode'), activeTag:active?active.tagName:'', activeTitle:active?String(active.textContent||'').trim().slice(0,20):'', barVisible:!!(bar && !bar.hidden), crumb:bar?String((bar.querySelector('.settings-subpage-crumb')||{}).textContent||'').replace(/\\s+/g,' ').trim():'', othersHidden:Array.from(pane.querySelectorAll('.settings-subnav-target')).filter(el=>el!==active).every(el=>getComputedStyle(el).display==='none') };
})()`);
add('通用页非卡片项目（界面语言 label）也可作为独立子页并显示面包屑', generalSub && generalSub.hash==='#settings/general/language' && generalSub.mode && generalSub.activeTag==='LABEL' && generalSub.activeTitle.includes('界面语言') && generalSub.barVisible && generalSub.crumb.includes('通用') && generalSub.crumb.includes('界面语言') && generalSub.othersHidden, JSON.stringify(generalSub));

// 9. 深链首次加载：#settings/data/dataMediaHubCard 自动打开设置并直达子页；关闭后浏览器后退可重新打开
await send('Page.navigate', { url: base + '/?settingsubpage=' + Date.now() + '#settings/data/dataMediaHubCard' });
let deepReady = false;
for (let i = 0; i < 90; i++) {
  const r = await ev(`document.readyState==='complete' && typeof openSettings==='function' && !!document.querySelector('#settingsOverlay.open') && location.hash==='#settings/data/mediaHub'`, 1);
  if (r === true) { deepReady = true; break; }
  await sleep(120);
}
await sleep(200);
const deep = await ev(`(()=>{
  const pane=document.querySelector('#settingsDataHost');
  const bar=pane?pane.querySelector('.settings-subpage-bar'):null;
  const active=Array.from(document.querySelectorAll('#settingsDataHost .settings-subpage-active')).map(el=>el.id);
  const targets=Array.from(document.querySelectorAll('#settingsDataHost .settings-subnav-target'));
  return { ready:${deepReady}, open:!!document.querySelector('#settingsOverlay.open'), bodyOpen:document.body.classList.contains('settings-open'), hash:location.hash, tab:(document.querySelector('#settingsTabs .tools-tab.on')||{}).dataset.settingsTab, dataOn:!!(pane && pane.classList.contains('on')), mode:!!(pane && pane.classList.contains('settings-subpage-mode')), active, activeVisible:active.length===1 && getComputedStyle(document.getElementById(active[0])).display!=='none', othersHidden:active.length===1 && targets.filter(el=>el.id!==active[0]).every(el=>getComputedStyle(el).display==='none'), barVisible:!!(bar && !bar.hidden), crumb:bar?String((bar.querySelector('.settings-subpage-crumb')||{}).textContent||'').replace(/\\s+/g,' ').trim():'', chips:pane?pane.querySelectorAll('.settings-subnav-chip').length:0 };
})()`);
add('深链首次加载 #settings/data/dataMediaHubCard 自动打开设置并直达子页', deep && deep.ready && deep.open && deep.bodyOpen && deep.hash==='#settings/data/mediaHub' && deep.tab==='data' && deep.dataOn && deep.mode && deep.active.join('|')==='dataMediaHubCard' && deep.activeVisible && deep.othersHidden && deep.barVisible && deep.crumb.includes('内容总管理') && deep.chips>=15, JSON.stringify(deep));

const deepCloseBack = await ev(`(async()=>{
  const close=document.querySelector('#settingsClose'); if(close) close.click(); await new Promise(r=>setTimeout(r,100));
  const closed={ open:!!document.querySelector('#settingsOverlay.open'), hash:location.hash, bodyOpen:document.body.classList.contains('settings-open') };
  await new Promise(res=>{ const h=()=>{ window.removeEventListener('popstate',h); setTimeout(res,100); }; window.addEventListener('popstate',h); history.back(); });
  const reopened={ open:!!document.querySelector('#settingsOverlay.open'), hash:location.hash, mode:!!document.querySelector('#settingsDataHost.settings-subpage-mode'), active:Array.from(document.querySelectorAll('#settingsDataHost .settings-subpage-active')).map(e=>e.id) };
  return { closed, reopened };
})()`);
add('深链页关闭设置清理 hash，浏览器后退回到深链时重新打开同一设置子页', deepCloseBack && !deepCloseBack.closed.open && deepCloseBack.closed.hash==='' && !deepCloseBack.closed.bodyOpen && deepCloseBack.reopened.open && deepCloseBack.reopened.hash==='#settings/data/mediaHub' && deepCloseBack.reopened.mode && deepCloseBack.reopened.active.join('|')==='dataMediaHubCard', JSON.stringify(deepCloseBack));

const report = { total:results.length, passed:results.filter(r=>r.pass).length, failed:results.filter(r=>!r.pass), errors };
fs.writeFileSync(path.join(artifacts,'feat-settings-subpage-3164-report.json'), JSON.stringify(report,null,2));
console.log(JSON.stringify({ total:report.total, passed:report.passed, failed:report.failed, errors },null,2));
ws.close();
process.exit(report.passed===report.total ? 0 : 1);