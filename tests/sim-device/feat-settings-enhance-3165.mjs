// v3.166 设置增强回归：稳定 ID/旧别名、搜索/最近/常用、摘要、面包屑、历史栈、焦点/无障碍、未保存提醒、深链分享/二维码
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
await send('Page.navigate', { url: base + '/?settingsenhance=' + Date.now() });
await sleep(1500);
for (let i = 0; i < 80; i++) {
  const r = await ev(`document.readyState==='complete' && typeof MenuSettingsSubnav!=='undefined' && typeof MenuSettingsRegistry!=='undefined' && typeof openSettings==='function' && typeof switchSettingsTab==='function' && typeof closeSettings==='function'`, 1);
  if (r === true) break; await sleep(120);
}
await ev(`(()=>{ const g=document.querySelector('#termsGate'); if(g && !g.hidden){ const c=document.querySelector('#termsAgree'); if(c&&!c.checked)c.click(); const b=document.querySelector('#termsAccept'); if(b&&!b.disabled)b.click(); return true; } return false; })()`);
await sleep(800);
await ev(`(()=>{ try{ localStorage.removeItem('menu_settings_recent_v1'); localStorage.removeItem('menu_settings_fav_v1'); }catch(_){} window.__origConfirmDanger = window.confirmDanger; window.__origCopyText = window.copyText; return true; })()`);

// 1. 统一注册表 + 稳定 data-setting-id + 状态摘要
const registry = await ev(`(async()=>{
  openSettings('general'); await new Promise(r=>setTimeout(r,160));
  const all = MenuSettingsRegistry.all();
  const panes = ['#settingsGeneralPane','#settingsAppearanceHost','#settingsDataHost','#settingsApiPane','#settingsAboutPane'];
  const targets = panes.flatMap(s=>Array.from(document.querySelectorAll(s+' .settings-subnav-target')));
  const keys = targets.map(el=>el.dataset.settingKey || '');
  openSettings('appearance'); await new Promise(r=>setTimeout(r,140));
  const chip = k=>document.querySelector('#settingsAppearanceHost .settings-subnav-chip[data-subnav-key="'+k+'"]');
  const sums = { language:null, theme: chip('theme') ? chip('theme').dataset.summary : '', performance: chip('performance') ? chip('performance').dataset.summary : '', themeText: chip('theme') ? chip('theme').textContent.trim() : '' };
  openSettings('general'); await new Promise(r=>setTimeout(r,100));
  const langChip = document.querySelector('#settingsGeneralPane .settings-subnav-chip[data-subnav-key="language"]');
  sums.language = langChip ? (langChip.dataset.summary || '') : '';
  return { count:all.length, targets:targets.length, unique:new Set(keys).size, allStable:targets.every(el=>!!el.dataset.settingKey), sums };
})()`);
add('统一设置注册表覆盖 >=38 项并给每个设置项稳定 data-setting-key，摘要非空', registry && registry.count>=38 && registry.targets===registry.count && registry.unique===registry.count && registry.allStable && registry.sums.language && registry.sums.theme && registry.sums.performance && registry.sums.themeText==='明暗模式', JSON.stringify(registry));

// 2. 旧别名/旧 ID 深链兼容 + 无效 target 回主页
const aliases = await ev(`(async()=>{
  openSettings('general','settings-anchor-general-0'); await new Promise(r=>setTimeout(r,150));
  const a = { hash:location.hash, active:Array.from(document.querySelectorAll('#settingsGeneralPane .settings-subpage-active')).map(e=>e.id) };
  openSettings('data','dataMediaHubCard'); await new Promise(r=>setTimeout(r,150));
  const b = { hash:location.hash, active:Array.from(document.querySelectorAll('#settingsDataHost .settings-subpage-active')).map(e=>e.id) };
  openSettings('data','settings-anchor-data-3'); await new Promise(r=>setTimeout(r,150));
  const c = { hash:location.hash, active:Array.from(document.querySelectorAll('#settingsDataHost .settings-subpage-active')).map(e=>e.id) };
  openSettings('data','not-a-real-setting'); await new Promise(r=>setTimeout(r,160));
  const toast = document.querySelector('.toast');
  const d = { hash:location.hash, mode:document.querySelector('#settingsDataHost').classList.contains('settings-subpage-mode'), toast:toast ? String(toast.textContent||'') : '' };
  return { a, b, c, d };
})()`);
add('旧序号锚点/旧卡片 id 深链自动映射到稳定路由，无效 target 回到数据根并提示', aliases && aliases.a.hash==='#settings/general/language' && aliases.a.active.join('|')==='settings-anchor-general-0' && aliases.b.hash==='#settings/data/mediaHub' && aliases.b.active.join('|')==='dataMediaHubCard' && aliases.c.hash==='#settings/data/preferences' && aliases.c.active.join('|')==='settings-anchor-data-3' && aliases.d.hash==='#settings/data' && !aliases.d.mode && aliases.d.toast.includes('未找到该设置项'), JSON.stringify(aliases));

// 3. 搜索：英文/中文/拼音、无结果、回车打开、Esc 清除
const search = await ev(`(async()=>{
  openSettings('appearance'); await new Promise(r=>setTimeout(r,140));
  const input=document.querySelector('#settingsSearch');
  const fire=(v)=>{ input.value=v; input.dispatchEvent(new Event('input',{bubbles:true})); };
  fire('theme'); await new Promise(r=>setTimeout(r,60));
  const en=Array.from(document.querySelectorAll('#settingsSearchResults .settings-search-result')).map(b=>b.textContent.trim());
  const searchMode=document.querySelector('.settings-panel').classList.contains('settings-searching');
  const bodyHidden=getComputedStyle(document.querySelector('#settingsOverlay .settings-body')).display==='none';
  fire('备份'); await new Promise(r=>setTimeout(r,60));
  const zh=Array.from(document.querySelectorAll('#settingsSearchResults .settings-search-result')).map(b=>b.textContent.trim());
  const pinyin=MenuSettingsSubnav.searchHits('zhuti').map(e=>e.title);
  fire('zzzz-no-setting'); await new Promise(r=>setTimeout(r,60));
  const emptyText=String(document.querySelector('#settingsSearchResults').textContent||'');
  input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); await new Promise(r=>setTimeout(r,50));
  const cleared={ value:input.value, searching:document.querySelector('.settings-panel').classList.contains('settings-searching') };
  fire('theme'); await new Promise(r=>setTimeout(r,50));
  input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})); await new Promise(r=>setTimeout(r,170));
  const afterOpen={ hash:location.hash, value:input.value, searching:document.querySelector('.settings-panel').classList.contains('settings-searching'), live:String(document.querySelector('#settingsSubpageLive').textContent||''), active:Array.from(document.querySelectorAll('#settingsAppearanceHost .settings-subpage-active')).map(e=>e.id) };
  return { en, zh, pinyin, searchMode, bodyHidden, emptyText, cleared, afterOpen };
})()`);
add('设置搜索支持中英文/拼音关键词、无匹配提示、Esc 清除与回车直达子页', search && search.en.some(t=>t.includes('明暗模式')) && search.zh.some(t=>t.includes('自动备份')) && search.zh.some(t=>t.includes('WebDAV')) && search.pinyin.includes('明暗模式') && search.searchMode && search.bodyHidden && search.emptyText.includes('无匹配设置项') && search.cleared.value==='' && !search.cleared.searching && search.afterOpen.hash==='#settings/appearance/theme' && search.afterOpen.value==='' && !search.afterOpen.searching && search.afterOpen.active.join('|')==='settings-anchor-appearance-3' && search.afterOpen.live.includes('已打开设置项'), JSON.stringify(search));

// 4. 最近访问 + 收藏置顶/常用设置
const quick = await ev(`(async()=>{
  localStorage.removeItem('menu_settings_recent_v1'); localStorage.removeItem('menu_settings_fav_v1');
  openSettings('data','mediaHub'); await new Promise(r=>setTimeout(r,120));
  openSettings('appearance','theme'); await new Promise(r=>setTimeout(r,120));
  const favBtn=document.querySelector('#settingsAppearanceHost .settings-subpage-fav'); if(favBtn) favBtn.click(); await new Promise(r=>setTimeout(r,60));
  const favState={ text:favBtn?favBtn.textContent.trim():'', pressed:favBtn?favBtn.getAttribute('aria-pressed'):'', stored:localStorage.getItem('menu_settings_fav_v1')||'' };
  openSettings('appearance'); await new Promise(r=>setTimeout(r,120));
  const row=document.querySelector('#settingsQuickRow');
  const labels=Array.from(row.querySelectorAll('.settings-quick-label')).map(e=>e.textContent.trim());
  const recent=Array.from(row.querySelectorAll('.settings-quick-chip.recent')).map(e=>e.textContent.trim());
  const favs=Array.from(row.querySelectorAll('.settings-quick-chip.fav')).map(e=>e.textContent.trim());
  const themeChip=document.querySelector('#settingsAppearanceHost .settings-subnav-chip[data-subnav-key="theme"]');
  const themeChipFav=!!(themeChip && themeChip.classList.contains('fav'));
  const dataRecent=Array.from(row.querySelectorAll('.settings-quick-chip.recent')).find(e=>e.textContent.includes('内容总管理'));
  if(dataRecent) dataRecent.click(); await new Promise(r=>setTimeout(r,140));
  const afterRecent={ hash:location.hash, active:Array.from(document.querySelectorAll('#settingsDataHost .settings-subpage-active')).map(e=>e.id) };
  openSettings('appearance'); await new Promise(r=>setTimeout(r,100));
  const clearBtn=document.querySelector('#settingsQuickRow .settings-quick-clear'); if(clearBtn) clearBtn.click(); await new Promise(r=>setTimeout(r,50));
  const afterClear={ recentStored:localStorage.getItem('menu_settings_recent_v1')||'', recentCount:document.querySelectorAll('#settingsQuickRow .settings-quick-chip.recent').length, favCount:document.querySelectorAll('#settingsQuickRow .settings-quick-chip.fav').length, labels:Array.from(document.querySelectorAll('#settingsQuickRow .settings-quick-label')).map(e=>e.textContent.trim()) };
  return { favState, labels, recent, favs, themeChipFav, afterRecent, afterClear };
})()`);
add('访问记录与收藏持久化：最近访问/常用设置展示、收藏高亮、点击快捷项直达、清除最近记录', quick && quick.favState.text==='已收藏' && quick.favState.pressed==='true' && quick.favState.stored.includes('appearance/theme') && quick.labels.includes('最近访问') && quick.labels.includes('常用设置') && quick.recent[0]==='明暗模式' && quick.recent.includes('内容总管理') && quick.favs.includes('明暗模式') && quick.themeChipFav && quick.afterRecent.hash==='#settings/data/mediaHub' && quick.afterRecent.active.join('|')==='dataMediaHubCard' && quick.afterClear.recentStored==='[]' && quick.afterClear.recentCount===0 && quick.afterClear.favCount>=1 && quick.afterClear.labels.includes('常用设置'), JSON.stringify(quick));

// 5. 摘要随状态刷新 + 可点击面包屑（tab 回当前根、设置回通用根）
const summaryCrumb = await ev(`(async()=>{
  openSettings('appearance'); await new Promise(r=>setTimeout(r,140));
  const chip=()=>document.querySelector('#settingsAppearanceHost .settings-subnav-chip[data-subnav-key="theme"]');
  const before=chip()?chip().dataset.summary:'';
  const themeBtn=document.querySelector('#appearanceTheme'); if(themeBtn) themeBtn.click(); await new Promise(r=>setTimeout(r,120));
  MenuSettingsSubnav.refresh(); await new Promise(r=>setTimeout(r,40));
  const after=chip()?chip().dataset.summary:'';
  if(themeBtn) themeBtn.click(); await new Promise(r=>setTimeout(r,80)); MenuSettingsSubnav.refresh();
  openSettings('data','mediaHub'); await new Promise(r=>setTimeout(r,130));
  const crumbTab=document.querySelector('#settingsDataHost .settings-subpage-bar [data-subpage-tab]');
  const crumbRoot=document.querySelector('#settingsDataHost .settings-subpage-bar [data-crumb-root]');
  const crumbTypes={ tab:crumbTab?crumbTab.tagName:'', root:crumbRoot?crumbRoot.tagName:'' };
  if(crumbTab) crumbTab.click(); await new Promise(r=>setTimeout(r,120));
  const afterTab={ hash:location.hash, mode:document.querySelector('#settingsDataHost').classList.contains('settings-subpage-mode') };
  openSettings('data','mediaHub'); await new Promise(r=>setTimeout(r,120));
  const crumbRoot2=document.querySelector('#settingsDataHost .settings-subpage-bar [data-crumb-root]'); if(crumbRoot2) crumbRoot2.click(); await new Promise(r=>setTimeout(r,130));
  const afterRoot={ hash:location.hash, tab:(document.querySelector('#settingsTabs .tools-tab.on')||{}).dataset.settingsTab, mode:document.querySelector('#settingsGeneralPane').classList.contains('settings-subpage-mode') };
  return { before, after, crumbTypes, afterTab, afterRoot };
})()`);
add('状态摘要随主题切换刷新，面包屑 tab/设置可点击返回对应根页', summaryCrumb && summaryCrumb.before && summaryCrumb.after && summaryCrumb.before!==summaryCrumb.after && summaryCrumb.crumbTypes.tab==='BUTTON' && summaryCrumb.crumbTypes.root==='BUTTON' && summaryCrumb.afterTab.hash==='#settings/data' && !summaryCrumb.afterTab.mode && summaryCrumb.afterRoot.hash==='#settings/general' && summaryCrumb.afterRoot.tab==='general' && !summaryCrumb.afterRoot.mode, JSON.stringify(summaryCrumb));

// 6. 历史栈：根->子页 push，同标签子页间 replace，浏览器返回到根页
const historyTest = await ev(`(async()=>{
  openSettings('data'); await new Promise(r=>setTimeout(r,120));
  const chips=()=>Array.from(document.querySelectorAll('#settingsDataHost .settings-subnav-chip'));
  const c1=chips().find(c=>c.textContent.includes('内容总管理')); if(c1) c1.click(); await new Promise(r=>setTimeout(r,80));
  const h1={ hash:location.hash, len:history.length };
  const c2=chips().find(c=>c.textContent.includes('存储容量总览')); if(c2) c2.click(); await new Promise(r=>setTimeout(r,80));
  const h2={ hash:location.hash, len:history.length };
  await new Promise(res=>{ const h=()=>{ window.removeEventListener('popstate',h); setTimeout(res,100); }; window.addEventListener('popstate',h); history.back(); });
  const back={ hash:location.hash, mode:document.querySelector('#settingsDataHost').classList.contains('settings-subpage-mode'), len:history.length };
  await new Promise(res=>{ const h=()=>{ window.removeEventListener('popstate',h); setTimeout(res,100); }; window.addEventListener('popstate',h); history.forward(); });
  const fwd={ hash:location.hash, mode:document.querySelector('#settingsDataHost').classList.contains('settings-subpage-mode'), active:Array.from(document.querySelectorAll('#settingsDataHost .settings-subpage-active')).map(e=>e.id) };
  return { h1, h2, back, fwd };
})()`);
add('设置历史栈：根到子页 push，同标签子页切换 replace，浏览器返回到根页', historyTest && historyTest.h1.hash==='#settings/data/mediaHub' && historyTest.h2.hash==='#settings/data/storageOverview' && historyTest.h2.len===historyTest.h1.len && historyTest.back.hash==='#settings/data' && !historyTest.back.mode && historyTest.fwd.hash==='#settings/data/storageOverview' && historyTest.fwd.mode && historyTest.fwd.active.join('|')==='storageOverviewCard', JSON.stringify(historyTest));

// 7. 无障碍：方向键移动焦点、进入子页焦点到标题、返回恢复 chip 焦点、live 播报
const a11y = await ev(`(async()=>{
  openSettings('appearance'); await new Promise(r=>setTimeout(r,130));
  const nav=document.querySelector('#settingsAppearanceHost .settings-subnav');
  const chips=Array.from(nav.querySelectorAll('.settings-subnav-chip'));
  chips[0].focus();
  chips[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  const arrowFocus=document.activeElement===chips[1];
  const beforeHash=location.hash;
  chips[1].click(); await new Promise(r=>setTimeout(r,150));
  const title=document.querySelector('#settingsAppearanceHost [data-subpage-title]');
  const entered={ focusTitle:document.activeElement===title || document.activeElement===document.querySelector('#settingsAppearanceHost .settings-subpage-back'), live:String(document.querySelector('#settingsSubpageLive').textContent||''), hash:location.hash, ariaCurrent:Array.from(nav.querySelectorAll('.settings-subnav-chip[aria-current="page"]')).map(e=>e.dataset.subnavKey) };
  const backBtn=document.querySelector('#settingsAppearanceHost .settings-subpage-back'); if(backBtn) backBtn.click(); await new Promise(r=>setTimeout(r,120));
  const restored={ focusChip:document.activeElement===chips[1], hash:location.hash };
  return { arrowFocus, beforeHash, entered, restored };
})()`);
add('无障碍焦点管理：左右键移动 chip 焦点、进入子页聚焦标题、返回恢复原 chip、live 区域播报', a11y && a11y.arrowFocus && a11y.beforeHash==='#settings/appearance' && a11y.entered.focusTitle && a11y.entered.live.includes('已打开设置项') && a11y.entered.hash==='#settings/appearance/backgroundEffects' && a11y.entered.ariaCurrent.join('|')==='backgroundEffects' && a11y.restored.focusChip && a11y.restored.hash==='#settings/appearance', JSON.stringify(a11y));

// 8. 未保存提醒：脏标记、chip 切换确认取消/允许、关闭设置确认
const dirty = await ev(`(async()=>{
  openSettings('data','webdav'); await new Promise(r=>setTimeout(r,150));
  const url=document.querySelector('#webdavUrl');
  const initial={ dirty:MenuSettingsSubnav.isDirty(), badgeHidden:!!(document.querySelector('#settingsDataHost .settings-dirty-badge')||{}).hidden };
  url.value='https://dirty.example/'; url.dispatchEvent(new Event('input',{bubbles:true})); await new Promise(r=>setTimeout(r,50));
  const edited={ dirty:MenuSettingsSubnav.isDirty(), badgeVisible:!(document.querySelector('#settingsDataHost .settings-dirty-badge')||{}).hidden, chipDirty:!!document.querySelector('#settingsDataHost .settings-subnav-chip.dirty') };
  window.__confirmCalls=0; window.confirmDanger=async()=>{ window.__confirmCalls++; return false; };
  const chip=Array.from(document.querySelectorAll('#settingsDataHost .settings-subnav-chip')).find(c=>c.textContent.includes('存储容量总览')); if(chip) chip.click(); await new Promise(r=>setTimeout(r,140));
  const blocked={ hash:location.hash, dirty:MenuSettingsSubnav.isDirty(), calls:window.__confirmCalls };
  const closeRetBefore=closeSettings(); await new Promise(r=>setTimeout(r,100));
  const closeBlocked={ open:!!document.querySelector('#settingsOverlay.open'), ret:closeRetBefore, calls:window.__confirmCalls };
  window.confirmDanger=async()=>{ window.__confirmCalls++; return true; };
  if(chip) chip.click(); await new Promise(r=>setTimeout(r,160));
  const allowed={ hash:location.hash, active:Array.from(document.querySelectorAll('#settingsDataHost .settings-subpage-active')).map(e=>e.id), dirty:MenuSettingsSubnav.isDirty(), calls:window.__confirmCalls };
  openSettings('data','webdav'); await new Promise(r=>setTimeout(r,120));
  url.value='https://dirty2.example/'; url.dispatchEvent(new Event('input',{bubbles:true})); await new Promise(r=>setTimeout(r,40));
  const ret=closeSettings(); await new Promise(r=>setTimeout(r,140));
  const closeAllowed={ ret, open:!!document.querySelector('#settingsOverlay.open'), hash:location.hash };
  window.confirmDanger=window.__origConfirmDanger;
  return { initial, edited, blocked, closeBlocked, allowed, closeAllowed };
})()`);
add('未保存修改提醒：打开不误报、编辑显示脏标记、取消留在原页、确认后切换/关闭', dirty && !dirty.initial.dirty && dirty.initial.badgeHidden && dirty.edited.dirty && dirty.edited.badgeVisible && dirty.edited.chipDirty && dirty.blocked.hash==='#settings/data/webdav' && dirty.blocked.dirty && dirty.blocked.calls===1 && dirty.closeBlocked.open && dirty.closeBlocked.ret===false && dirty.closeBlocked.calls===2 && dirty.allowed.hash==='#settings/data/storageOverview' && dirty.allowed.active.join('|')==='storageOverviewCard' && !dirty.allowed.dirty && dirty.allowed.calls===3 && dirty.closeAllowed.ret===false && !dirty.closeAllowed.open && dirty.closeAllowed.hash==='', JSON.stringify(dirty));

// 9. 复制应用内/本机链接、系统分享、二维码弹层、本机打开
const share = await ev(`(async()=>{
  openSettings('data','mediaHub'); await new Promise(r=>setTimeout(r,140));
  window.__copied=''; window.copyText=async t=>{ window.__copied=String(t); return true; };
  window.__shared=''; window.__opened='';
  window.AndroidBridge = window.AndroidBridge || {};
  window.AndroidBridge.shareText = t=>{ window.__shared=String(t); };
  window.AndroidBridge.generateQrDataUrl = (t,s)=>'data:image/png;base64,MOCKQR';
  window.open = (u)=>{ window.__opened=String(u); return {}; };
  const bar=document.querySelector('#settingsDataHost .settings-subpage-bar');
  bar.querySelector('.settings-subpage-copy').click(); await new Promise(r=>setTimeout(r,70));
  const appCopy={ copied:window.__copied, toast:String((document.querySelector('.toast')||{}).textContent||'') };
  bar.querySelector('.settings-subpage-copy-local').click(); await new Promise(r=>setTimeout(r,70));
  const localCopy={ copied:window.__copied, hrefBase:location.href.split('#')[0], toast:String((document.querySelector('.toast')||{}).textContent||'') };
  bar.querySelector('.settings-subpage-share').click(); await new Promise(r=>setTimeout(r,80));
  const shared={ value:window.__shared, toast:String((document.querySelector('.toast')||{}).textContent||'') };
  bar.querySelector('.settings-subpage-qr').click(); await new Promise(r=>setTimeout(r,80));
  const modal=document.getElementById('settingsQrModal');
  const qrImg=modal?modal.querySelector('#settingsQrImg'):null;
  const qr={ open:!!(modal && !modal.hidden), imgOk:!!(qrImg && !qrImg.hidden && qrImg.src.includes('MOCKQR')), link:modal?modal.querySelector('#settingsQrLink').value:'' };
  const closeQrBtn=modal?modal.querySelector('[data-qr-close]'):null; if(closeQrBtn) closeQrBtn.click(); await new Promise(r=>setTimeout(r,40));
  qr.closed=!!(modal && modal.hidden);
  bar.querySelector('.settings-subpage-open-local').click(); await new Promise(r=>setTimeout(r,50));
  const localOpen={ value:window.__opened };
  window.copyText=window.__origCopyText;
  return { appCopy, localCopy, shared, qr, localOpen };
})()`);
add('深链分享：复制应用内/本机链接、系统分享、二维码弹层生成与关闭、本机打开', share && share.appCopy.copied==='menuapp://settings/data/mediaHub' && share.appCopy.toast.includes('已复制应用内链接') && share.localCopy.copied===share.localCopy.hrefBase+'#settings/data/mediaHub' && share.localCopy.toast.includes('已复制本机链接') && share.shared.value==='menuapp://settings/data/mediaHub' && share.shared.toast.includes('已打开分享') && share.qr.open && share.qr.imgOk && share.qr.link==='menuapp://settings/data/mediaHub' && share.qr.closed && share.localOpen.value===share.localCopy.hrefBase+'#settings/data/mediaHub', JSON.stringify(share));

// 10. 原生/系统深链钩子 openHash/openAppLink/onSettingsDeepLink
const deepLink = await ev(`(async()=>{
  closeSettings(); await new Promise(r=>setTimeout(r,80));
  const viaNative=window.onSettingsDeepLink('#settings/data/mediaHub'); await new Promise(r=>setTimeout(r,150));
  const a={ ret:viaNative, open:!!document.querySelector('#settingsOverlay.open'), hash:location.hash, active:Array.from(document.querySelectorAll('#settingsDataHost .settings-subpage-active')).map(e=>e.id) };
  closeSettings(); await new Promise(r=>setTimeout(r,80));
  const viaApp=MenuSettingsSubnav.openAppLink('menuapp://settings/appearance/theme'); await new Promise(r=>setTimeout(r,150));
  const b={ ret:viaApp, open:!!document.querySelector('#settingsOverlay.open'), hash:location.hash, tab:(document.querySelector('#settingsTabs .tools-tab.on')||{}).dataset.settingsTab, active:Array.from(document.querySelectorAll('#settingsAppearanceHost .settings-subpage-active')).map(e=>e.id) };
  closeSettings(); await new Promise(r=>setTimeout(r,60));
  const bad=MenuSettingsSubnav.openAppLink('https://example.com/x'); const bad2=MenuSettingsSubnav.openAppLink('menuapp://settings/nope/x');
  return { a, b, bad, bad2 };
})()`);
add('系统/原生深链入口：onSettingsDeepLink/openAppLink 打开稳定子页，非法链接安全忽略', deepLink && deepLink.a.ret===true && deepLink.a.open && deepLink.a.hash==='#settings/data/mediaHub' && deepLink.a.active.join('|')==='dataMediaHubCard' && deepLink.b.ret===true && deepLink.b.open && deepLink.b.hash==='#settings/appearance/theme' && deepLink.b.tab==='appearance' && deepLink.b.active.join('|')==='settings-anchor-appearance-3' && deepLink.bad===false && deepLink.bad2===false, JSON.stringify(deepLink));

// 11. DOM 顺序变化后旧序号锚点仍能打开对应项
const reorder = await ev(`(async()=>{
  openSettings('data'); await new Promise(r=>setTimeout(r,100));
  const pane=document.querySelector('#settingsDataHost section');
  const prefs=document.getElementById('settings-anchor-data-3');
  const ref=prefs ? prefs.nextElementSibling : null;
  if(prefs && pane && pane.firstElementChild) pane.insertBefore(prefs, pane.firstElementChild);
  closeSettings(); await new Promise(r=>setTimeout(r,60));
  openSettings('data','settings-anchor-data-3'); await new Promise(r=>setTimeout(r,150));
  const out={ hash:location.hash, active:Array.from(document.querySelectorAll('#settingsDataHost .settings-subpage-active')).map(e=>e.id), movedFirst:pane && pane.firstElementChild && pane.firstElementChild.id==='settings-anchor-data-3' };
  if(prefs && pane && ref && ref.parentNode===pane) pane.insertBefore(prefs, ref);
  return out;
})()`);
add('DOM 顺序变化后旧 settings-anchor-data-3 别名仍解析到偏好设置稳定子页', reorder && reorder.movedFirst && reorder.hash==='#settings/data/preferences' && reorder.active.join('|')==='settings-anchor-data-3', JSON.stringify(reorder));

const report = { total:results.length, passed:results.filter(r=>r.pass).length, failed:results.filter(r=>!r.pass), errors };
fs.writeFileSync(path.join(artifacts,'feat-settings-enhance-3165-report.json'), JSON.stringify(report,null,2));
console.log(JSON.stringify({ total:report.total, passed:report.passed, failed:report.failed, errors },null,2));
ws.close();
process.exit(report.passed===report.total ? 0 : 1);
