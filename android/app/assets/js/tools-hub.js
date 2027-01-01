/* v3.158 拆分：工具中心子页 / 设置与书库覆盖层 / 烧土豆入口 / 硬件信息（从 app-core.js 拆出） */
/* ===== v3.149 工具中心：列表磁贴 + 独立工具子页（#tools/<卡片id>） ===== */
const TOOL_ICONS = {
  nutritionCard:'🥗', hardwareCard:'📱', memCard:'🧹', customDownloadCard:'⬇️', p2pCard:'🔗', compassCard:'🧭', altitudeCard:'⛰️',
  calculatorCard:'🧮', musicCard:'🎵', bodyCard:'⚖️', analyticsCard:'📊', recommendCard:'🎮', unitCard:'🥄', exportCard:'📤',
  leftoverCard:'🍱', schedCard:'📅', memoTodoCard:'✅', reminderCard:'⏰', banquetCard:'🍽️', monthlyCard:'📈', recipeImportCard:'📥', ocrImportCard:'🔍'
};
const TOOL_GROUP_LABELS = { all:'全部', device:'设备', network:'网络', utility:'实用', music:'背景音乐' };
let toolsDetailId = '';
let toolsHubBound = false;
let toolsHubRebuildTimer = null;
function toolsAllCards(){ return $$('#v-tools > .tools-card'); }
function toolCardGroup(card){ return card.dataset.toolGroup || 'utility'; }
function toolCardTitle(card){
  const h = card.querySelector('h4');
  const t = h ? h.textContent.trim() : '';
  return t || card.dataset.toolTitle || card.id || '工具';
}
function toolsHashId(){
  try{
    const m = /^#tools\/([^/?#]+)$/.exec(String(location.hash || ''));
    return m ? decodeURIComponent(m[1]) : '';
  }catch(e){ return ''; }
}
function initToolsGroups(){
  $$('#v-tools > .card').forEach((card, i)=>{
    card.classList.add('tools-card');
    if(!card.dataset.toolGroup) card.dataset.toolGroup = 'utility';
    if(!card.id) card.id = 'toolCard_' + i;
  });
  bindToolsHubOnce();
  renderToolsRoute();
}
function bindToolsHubOnce(){
  if(toolsHubBound) return;
  toolsHubBound = true;
  const grid = $('#toolsHubGrid');
  if(grid) grid.addEventListener('click', e=>{
    const tile = e.target.closest('[data-tool-open]');
    if(tile) openToolPage(tile.dataset.toolOpen);
  });
  const back = $('#toolsBack');
  if(back) back.addEventListener('click', ()=> closeToolPage());
  window.addEventListener('popstate', ()=>{
    if(document.querySelector('#settingsOverlay.open')) return;
    if(currentPage !== 'tools') return;
    const id = toolsHashId();
    if(id && id !== toolsDetailId) openToolPage(id, { fromHistory:true });
    else if(!id && toolsDetailId){ toolsDetailId = ''; renderToolsRoute(); }
  });
  try{
    const host = document.getElementById('v-tools');
    if(host && typeof MutationObserver === 'function'){
      new MutationObserver(muts=>{
        if(!muts.some(m=> Array.from(m.addedNodes || []).some(n=> n.nodeType === 1 && (n.classList.contains('tools-card') || (n.querySelector && n.querySelector('.tools-card')))) || Array.from(m.removedNodes || []).some(n=> n.nodeType === 1 && n.classList && n.classList.contains('tools-card')))) return;
        if(toolsHubRebuildTimer) clearTimeout(toolsHubRebuildTimer);
        toolsHubRebuildTimer = setTimeout(()=>{ toolsHubRebuildTimer = null; try{ initToolsGroups(); }catch(e){ console.warn(e); } }, 40);
      }).observe(host, { childList:true });
    }
  }catch(e){ console.warn('工具中心观察器初始化失败', e); }
}
function renderToolsSubTabs(active){
  /* 旧二级滚动菜单已由独立子页取代；保留空容器与函数名兼容旧调用。 */
  const bar = $('#toolsSubTabs'); const row = $('#toolsSubRow');
  if(row) row.hidden = true;
  if(bar){ bar.hidden = true; bar.innerHTML = ''; }
  const pin = $('#toolsSubPin'); const collapse = $('#toolsSubCollapse');
  if(pin) pin.hidden = true;
  if(collapse) collapse.hidden = true;
}
function renderToolsHub(){
  const grid = $('#toolsHubGrid');
  if(!grid) return;
  const active = appCfg.toolsTab || 'all';
  const cards = toolsAllCards().filter(c=> active === 'all' || toolCardGroup(c) === active);
  const title = $('#toolsHubTitle');
  if(title) title.textContent = active === 'all' ? '工具' : (TOOL_GROUP_LABELS[active] || '工具');
  const count = $('#toolsHubCount');
  if(count) count.textContent = cards.length ? ('共 ' + cards.length + ' 个工具') : '';
  grid.innerHTML = cards.length ? cards.map(card=>{
    const id = card.id;
    const name = toolCardTitle(card);
    const ico = TOOL_ICONS[id] || '🛠️';
    const grp = TOOL_GROUP_LABELS[toolCardGroup(card)] || '实用';
    return `<button class="tool-tile" type="button" role="listitem" data-tool-open="${esc(id)}" aria-label="打开${esc(name)}">
      <span class="tt-ico" aria-hidden="true">${ico}</span>
      <span class="tt-name">${esc(name)}</span>
      <span class="tt-meta">${esc(grp)}</span>
    </button>`;
  }).join('') : '<p class="hint">该分类暂无可用的工具。</p>';
}
function ensureToolReady(card){
  if(!card) return;
  try{
    if(card.id === 'hardwareCard' && !card.dataset.loaded && typeof refreshHardwareInfo === 'function') refreshHardwareInfo();
    else if(card.id === 'analyticsCard' && typeof window.mmRenderAnalytics === 'function') window.mmRenderAnalytics();
    else if(card.id === 'bodyCard' && typeof renderBody === 'function') renderBody();
  }catch(e){ console.warn('工具子页初始化失败: ' + (e.message || e)); }
}
function renderToolsRoute(){
  if(!$('#toolsHub')) return;
  const cards = toolsAllCards();
  let detail = null;
  if(toolsDetailId){
    detail = cards.find(c=> c.id === toolsDetailId) || null;
    if(!detail) toolsDetailId = '';
  }
  const hub = $('#toolsHub'), head = $('#toolsDetailHead');
  const view = document.getElementById('v-tools');
  if(hub) hub.hidden = !!detail;
  if(head) head.hidden = !detail;
  if(view) view.classList.toggle('tools-detail', !!detail);
  if(detail){
    const title = toolCardTitle(detail);
    const dt = $('#toolsDetailTitle'), dg = $('#toolsDetailGroup');
    if(dt) dt.textContent = title;
    if(dg) dg.textContent = (TOOL_GROUP_LABELS[toolCardGroup(detail)] || '工具') + ' · 独立子页';
  }
  cards.forEach(c=>{ c.hidden = detail ? c.id !== toolsDetailId : true; });
  renderToolsSubTabs(appCfg.toolsTab || 'all');
  if(detail) ensureToolReady(detail);
  else renderToolsHub();
}
function openToolPage(id, opts){
  if(!id) return false;
  const card = toolsAllCards().find(c=> c.id === id);
  if(!card){ toast('未找到该工具'); return false; }
  toolsDetailId = id;
  if(appCfg.toolsTab && appCfg.toolsTab !== 'all' && toolCardGroup(card) !== appCfg.toolsTab){
    appCfg.toolsTab = 'all';
    saveCfg();
    $$('#toolsTabs [data-tools-tab]').forEach(btn=> btn.classList.toggle('on', btn.dataset.toolsTab === 'all'));
  }
  renderToolsRoute();
  if(!(opts && opts.fromHistory)){
    try{ history.pushState({ toolsTool:id }, '', '#tools/' + encodeURIComponent(id)); }catch(e){ console.warn(e); }
  }else{
    try{ history.replaceState({ toolsTool:id }, '', '#tools/' + encodeURIComponent(id)); }catch(e){ console.warn(e); }
  }
  try{ if(typeof window.scrollTo === 'function') window.scrollTo(0, 0); const wrap = document.querySelector('.wrap'); if(wrap) wrap.scrollTop = 0; }catch(e){ reportMenuError('tools-hub', e); }
  try{ window.dispatchEvent(new CustomEvent('menu-tool-open', { detail:{ id } })); }catch(e){ reportMenuError('tools-hub', e); }
  return true;
}
function closeToolPage(opts){
  if(!toolsDetailId) return false;
  const closing = toolsDetailId;
  toolsDetailId = '';
  if(closing === 'compassCard' && typeof stopCompass === 'function'){ try{ stopCompass(); }catch(e){ console.warn(e); } }
  if(closing === 'altitudeCard' && typeof stopAltimeter === 'function'){ try{ stopAltimeter(); }catch(e){ console.warn(e); } }
  renderToolsRoute();
  const url = location.pathname + location.search;
  try{
    if(opts && (opts.fromHistory || opts.silent)) history.replaceState({}, '', url);
    else history.pushState({}, '', url);
  }catch(e){ console.warn(e); }
  return true;
}
function switchToolsTab(tab){
  const active = tab || 'all';
  appCfg.toolsTab = active;
  saveCfg();
  $$('#toolsTabs [data-tools-tab]').forEach(btn=>btn.classList.toggle('on', btn.dataset.toolsTab === active));
  if(toolsDetailId) toolsDetailId = '';
  renderToolsRoute();
}
window.openToolPage = openToolPage;
window.closeToolPage = closeToolPage;
$('#toolsTabs').addEventListener('click', e=>{
  const btn = e.target.closest('[data-tools-tab]');
  if(btn) switchToolsTab(btn.dataset.toolsTab);
});
function initSettingsOverlay(){
  const lang = $('#settingsLang');
  if(lang && !lang.options.length){
    lang.innerHTML = LANG_OPTIONS.map(([value,label])=>`<option value="${esc(value)}">${esc(label)}</option>`).join('') +
      '<option value="__system">跟随系统</option>';
  }
  const appearance = $('#v-appearance');
  const data = $('#v-data');
  const appearanceHost = $('#settingsAppearanceHost');
  const dataHost = $('#settingsDataHost');
  if(appearance && appearanceHost && !appearanceHost.contains(appearance)){
    appearance.classList.remove('view');
    appearance.style.display = 'block';
    appearanceHost.classList.add('settings-host');
    appearanceHost.appendChild(appearance);
  }
  if(data && dataHost && !dataHost.contains(data)){
    data.classList.remove('view');
    data.style.display = 'block';
    dataHost.classList.add('settings-host');
    dataHost.appendChild(data);
  }
  [appearance, data].forEach(sec=>{
    if(!sec) return;
    Array.from(sec.children).forEach(card=>{
      if(!card.classList || !card.classList.contains('card')) return;
      if(card.id === 'bookLibraryPlaceholder' || card.querySelector('#imageWall,#fontList,#autoBackupToggle,#logBox')){
        card.classList.add('settings-wide');
      }
    });
  });
  const sel = $('#settingsLang');
  if(sel){
    sel.value = appCfg.localeFollowSystem ? '__system' : (appCfg.lang || 'zh-CN');
    sel.onchange = ()=>{
      if(sel.value === '__system'){
        const detected = detectSystemLocale();
        saveLocaleChoice(detected, true);
        appCfg.lang = detected;
        saveCfg();
        applyLanguage();
        toast('已跟随系统语言');
        return;
      }
      appCfg.lang = sel.value || 'zh-CN';
      saveLocaleChoice(appCfg.lang, false);
      saveCfg();
      applyLanguage();
      toast('界面语言已切换');
    };
  }
  try{ if(window.MenuSettingsSubnav && MenuSettingsSubnav.build) MenuSettingsSubnav.build(); }catch(e){ log.warn('subnav build failed: ' + (e.message || e)); }
  $$('#settingsTabs [data-settings-tab]').forEach(btn=>{
    btn.onclick = ()=>{
      const go = ()=>switchSettingsTab(btn.dataset.settingsTab);
      if(window.MenuSettingsSubnav && MenuSettingsSubnav.guardLeave){ MenuSettingsSubnav.guardLeave(go); return; }
      go();
    };
  });
}
function updateBookShortcut(){
  const books = Array.isArray(state.books) ? state.books : [];
  const meta = $('#bookShortcutMeta');
  const sub = $('#bookOverlaySub');
  if(meta){
    if(!books.length){
      meta.textContent = '导入 PDF / DOCX / EPUB / TXT 开始阅读';
    }else{
      const last = books[books.length - 1];
      meta.textContent = '已导入 ' + books.length + ' 本 · ' + (last.name || '继续阅读');
    }
  }
  if(sub) sub.textContent = books.length ? '本地阅读 · 已导入 ' + books.length + ' 本' : '本地阅读 · 不上传';
}
function initBookOverlay(){
  const overlay = $('#bookOverlay');
  const host = $('#bookOverlayHost');
  const card = $('#bookLibraryCard');
  if(overlay && host && card && !host.contains(card)){
    host.appendChild(card);
  }
  updateBookShortcut();
}
function openBookLibrary(){
  const overlay = $('#bookOverlay');
  if(!overlay) return;
  if(closeSettings() === false) return;
  document.body.classList.add('book-open');
  overlay.classList.add('open');
  try{ renderBooks(); updateBookDirInfo(); }catch(e){ log.warn('打开书库失败: ' + (e.message||e)); }
  updateBookShortcut();
}
function closeBookLibrary(){
  const overlay = $('#bookOverlay');
  if(overlay) overlay.classList.remove('open');
  document.body.classList.remove('book-open');
}
$('#bookShortcut').onclick = openBookLibrary;
$('#bookOpenFromData').onclick = ()=>{ if(closeSettings() === false) return; openBookLibrary(); };
$('#bookOverlayClose').onclick = closeBookLibrary;
$('#bookOverlay').addEventListener('click', e=>{
  if(e.target === $('#bookOverlay')) closeBookLibrary();
});
document.addEventListener('keydown', e=>{
  if(e.key !== 'Escape') return;
  if($('#modal')?.classList.contains('show')){ closeModal(true); return; }
  if($('#settingsOverlay')?.classList.contains('open')){ closeSettings(); return; }
  if($('#bookOverlay')?.classList.contains('open')) closeBookLibrary();
});
function switchSettingsTab(tab, opts){
  const active = ['general','appearance','data','api','about'].includes(tab) ? tab : 'general';
  const target = opts && typeof opts.target === 'string' ? opts.target : '';
  const urlMode = opts && opts.urlMode ? opts.urlMode : 'push';
  appCfg.settingsTab = active;
  saveCfg();
  $$('#settingsTabs [data-settings-tab]').forEach(btn=>btn.classList.toggle('on', btn.dataset.settingsTab === active));
  const general = $('#settingsGeneralPane');
  if(general) general.classList.toggle('on', active === 'general');
  const ah = $('#settingsAppearanceHost');
  const dh = $('#settingsDataHost');
  const ab = $('#settingsAboutPane');
  const ap = $('#settingsApiPane');
  if(ah) ah.classList.toggle('on', active === 'appearance');
  if(dh) dh.classList.toggle('on', active === 'data');
  if(ap) ap.classList.toggle('on', active === 'api');
  if(ab) ab.classList.toggle('on', active === 'about');
  try{ if(window.MenuSettingsSubnav && MenuSettingsSubnav.activate) MenuSettingsSubnav.activate(active, target, { urlMode }); }catch(e){ log.warn('subnav activate failed: ' + (e.message || e)); }
  if(active === 'api'){
    try{ if(typeof window.renderApiCenter === 'function') window.renderApiCenter(); }catch(e){ log.warn('刷新 API 管理中心失败: ' + (e.message||e)); }
  }
  if(active === 'appearance'){
    try{ loadPrefsUI(); applyBg(); applyPerfMode(); applyLaunchMode(); renderImageWall(); renderFontSelect(); applyFont(); startFontWatch(); }catch(e){ log.warn('刷新外观设置失败: ' + (e.message||e)); }
  }
  if(active === 'data'){
    try{
      renderLogs(); loadBackupConfigUI(); loadExportConfigUI(); renderStats();
      loadDietUI(); renderCookHistory(); renderProfiles(); loadWebdavUI();
      loadPrefsUI(); updateBackupInfo(); renderDiag(); checkStorageHealth();
      updateVideoDirInfo(); updateMemoDirInfo(); updateBookDirInfo();
      renderStorageOverview();
      if(window.MenuMediaExtras && typeof MenuMediaExtras.renderDataHub === 'function') MenuMediaExtras.renderDataHub();
      renderSnapshotInfo(); refreshBuildInfo();
    }catch(e){ log.error('刷新数据设置失败: ' + (e.message||e)); }
  }
  try{ if(window.MenuSettingsSubnav && MenuSettingsSubnav.recaptureDirty) MenuSettingsSubnav.recaptureDirty(); if(window.MenuSettingsSubnav && MenuSettingsSubnav.refresh) MenuSettingsSubnav.refresh(); }catch(e){ log.warn('settings refresh failed: ' + (e.message||e)); }
}
function openSettings(tab, target, opts){
  const overlay = $('#settingsOverlay');
  if(!overlay) return;
  const wasOpen = overlay.classList.contains('open');
  if(!overlay.dataset.ready){
    initSettingsOverlay();
    overlay.dataset.ready = '1';
  }
  if(!wasOpen && !(opts && opts.fromHistory)){
    try{ if(window.MenuSettingsSubnav && MenuSettingsSubnav.prepareOpen) MenuSettingsSubnav.prepareOpen(); }catch(e){ log.warn('subnav prepare failed: ' + (e.message || e)); }
  }
  document.body.classList.add('settings-open');
  overlay.classList.add('open');
  switchSettingsTab(tab || appCfg.settingsTab || 'general', { target: target || '', fromHistory: !!(opts && opts.fromHistory), urlMode: opts && opts.urlMode ? opts.urlMode : 'push' });
}
function doCloseSettings(opts){
  const overlay = $('#settingsOverlay');
  const wasOpen = !!(overlay && overlay.classList.contains('open'));
  if(overlay) overlay.classList.remove('open');
  document.body.classList.remove('settings-open');
  if(typeof stopFontWatch === 'function') stopFontWatch();
  if(wasOpen){
    try{ if(window.MenuSettingsSubnav && MenuSettingsSubnav.onClose) MenuSettingsSubnav.onClose(opts || {}); }catch(e){ log.warn('subnav close failed: ' + (e.message || e)); }
  }
  return true;
}
function closeSettings(opts){
  if(!(opts && opts.fromHistory) && window.MenuSettingsSubnav && MenuSettingsSubnav.guardLeave && MenuSettingsSubnav.isDirty && MenuSettingsSubnav.isDirty()){
    MenuSettingsSubnav.guardLeave(()=>doCloseSettings(opts));
    return false;
  }
  return doCloseSettings(opts);
}
$('#settingsClose').onclick = closeSettings;
$('#settingsOverlay').addEventListener('click', e=>{
  if(e.target === $('#settingsOverlay')) closeSettings();
});
$('#toolsSettingsBtn').onclick = ()=>openSettings('general');
function showPotatoBootError(msg, detail){
  const full = (msg || '游戏加载失败') + (detail ? ' · ' + detail : '');
  try{ log.error('烧土豆加载失败: ' + full, { action:'opening potato game' }); }catch(e){ /* ignore */ }
  const loading = $('#potatoLoading');
  if(loading){
    loading.hidden = false;
    const title = loading.querySelector('.potato-loading-title');
    if(title) title.textContent = msg || '游戏加载失败';
    const pct = $('#potatoLoadingPct'); if(pct) pct.textContent = detail || '请点重试或重启 App';
    const retry = $('#potatoRetry'); if(retry) retry.hidden = false;
  }
  toast(msg || '游戏加载失败');
}
window.launchPotatoGame = function(){
  const overlay = $('#potatoGame');
  if(!overlay){ toast('游戏入口不存在'); return; }
  overlay.hidden = false;
  const retry = $('#potatoRetry'); if(retry) retry.hidden = true;
  const loading = $('#potatoLoading');
  if(loading){
    loading.hidden = false;
    const title = loading.querySelector('.potato-loading-title');
    if(title) title.textContent = '正在点火…';
    const bar = $('#potatoLoadingBar'); if(bar) bar.style.width = '6%';
    const pct = $('#potatoLoadingPct'); if(pct) pct.textContent = '6%';
  }
  if(typeof window.openPotatoGame === 'function'){
    try{ window.openPotatoGame(); log.info('烧土豆已打开'); }catch(e){ showPotatoBootError('游戏打开失败', e.message||e.name); }
    return;
  }
  // 脚本未加载/被旧缓存影响时，动态补载一次
  const old = document.getElementById('potatoGameScript');
  if(old) old.remove();
  const oldModel = document.getElementById('potatoCorpseModelScript');
  if(oldModel) oldModel.remove();
  const model = document.createElement('script');
  model.id = 'potatoCorpseModelScript';
  model.src = '/js/potato-corpse-model.js?retry=' + Date.now();
  model.onload = ()=>{
    const sc = document.createElement('script');
    sc.id = 'potatoGameScript';
    sc.src = '/js/potato-game.js?retry=' + Date.now();
    sc.onload = ()=>{
      if(typeof window.openPotatoGame === 'function'){
        try{ window.openPotatoGame(); }catch(e){ showPotatoBootError('游戏初始化失败'); }
      }else showPotatoBootError('游戏脚本不完整', 'openPotatoGame 未定义');
    };
    sc.onerror = (ev)=>showPotatoBootError('游戏脚本加载失败', 'URL: ' + sc.src);
    document.body.appendChild(sc);
  };
  model.onerror = (ev)=>showPotatoBootError('游戏脚本加载失败', 'URL: ' + model.src);
  document.body.appendChild(model);
};
window.closePotatoGame = window.closePotatoGame || function(){ const o=$('#potatoGame'); if(o) o.hidden=true; };
$('#potatoRetry') && ($('#potatoRetry').onclick = ()=>{ const r=$('#potatoRetry'); if(r) r.hidden=true; window.launchPotatoGame(); });
$('#mysteryBtn').onclick = ()=>window.launchPotatoGame();
function openRecommendGames(){
  openModal(`<h3>推荐游戏</h3>
    <p class="hint" style="margin:0 0 10px">以下游戏均由第三方作者制作，<b>不是本应用作者制作</b>，版权归原作者所有。点击后由系统浏览器打开。</p>
    <div class="body-history">
      <div class="body-row"><b>土豆 Epic</b><span class="memo-meta">原作者：土豆味小哲有问题的红河</span><span class="sp"></span><a class="btn sm" href="https://www.bilibili.com/toy/potatoepic" rel="noopener">打开</a></div>
      <div class="body-row"><b>Opus MC</b><span class="memo-meta">原作者：土豆味小哲有问题的红河</span><span class="sp"></span><a class="btn sm" href="https://www.bilibili.com/toy/OpusMC" rel="noopener">打开</a></div>
      <div class="body-row"><b>toytoy</b><span class="memo-meta">原作者：MARK__33</span><span class="sp"></span><a class="btn sm" href="https://www.bilibili.com/toy/toytoy/index.html" rel="noopener">打开</a></div>
      <div class="body-row"><b>Small Magic</b><span class="memo-meta">原作者：麻辣腐竹</span><span class="sp"></span><a class="btn sm" href="https://patch.gg/play/blendi/small-magic" rel="noopener">打开</a></div>
    </div>
    <p class="hint" style="margin:10px 0 0">声明：本应用仅提供外部链接，不托管、不修改、不声称拥有上述游戏；游戏内容与安全由对应平台和原作者负责。</p>
    <div class="actions"><button class="btn" onclick="closeModal()" type="button">关闭</button></div>`);
}
$('#recommendBtn').onclick = openRecommendGames;
(()=>{
  const more = $('#headerMore');
  if(!more) return;
  more.querySelectorAll('.header-more-menu button').forEach(btn=>btn.addEventListener('click', ()=>{ more.open = false; }));
  document.addEventListener('click', e=>{ if(more.open && !more.contains(e.target)) more.open = false; });
})();
$('#potatoClose') && ($('#potatoClose').onclick = ()=>{ const o=$('#potatoGame'); if(o) o.hidden=true; if(window.__potatoGameOpen && typeof window.closePotatoGame==='function'){ try{ window.closePotatoGame(); }catch(e){ /* ignore */ } } });

function hardwareFallback(){
  const nav = navigator;
  const screenInfo = (window.screen && screen.width && screen.height)
    ? (screen.width + ' × ' + screen.height + ' @ ' + (window.devicePixelRatio || 1) + 'x')
    : '--';
  return {
    manufacturer:'浏览器环境',
    model:'WebView',
    android:'--',
    abi:nav.userAgent.includes('arm') ? 'ARM' : '--',
    cores:nav.hardwareConcurrency || '--',
    ram:`${nav.deviceMemory ? nav.deviceMemory + ' GB' : '--'}`,
    screen:screenInfo,
    webview:nav.userAgent.replace(/^.*Chrome\//,'Chrome ').split(' ')[0] || '--',
    appVersion:APP_VERSION_FALLBACK,
    sensors:[]
  };
}
function hardwareRows(info){
  const fmt = v=> v > 0 ? fmtSize(v) : '--';
  const battery = info.batteryLevel != null ? (info.batteryLevel + '%' + (info.batteryTemp ? ' · ' + info.batteryTemp + '°C' : '')) : '--';
  const ram = info.ramTotal ? fmt(info.ramTotal - (info.ramAvail||0)) + ' / ' + fmt(info.ramTotal) : (info.ram || '--');
  const storage = info.storageTotal ? fmt(info.storageFree||0) + ' / ' + fmt(info.storageTotal) : '--';
  const screen = info.screenW ? (info.screenW + ' × ' + info.screenH + ' @ ' + info.densityDpi + 'dpi') : (info.screen || '--');
  const sensors = Array.isArray(info.sensors) ? info.sensors : [];
  return [
    ['设备', [info.manufacturer, info.brand, info.model].filter(Boolean).join(' ').trim() || '--'],
    ['系统', info.system ? info.system : (info.android && info.android !== '--' ? ('Android ' + info.android + ' (SDK ' + info.sdk + ')') : '--')],
    ['安全补丁', info.patch || '--'],
    ['架构', info.abi || '--'],
    ['CPU', info.cores ? info.cores + ' 核' : '--'],
    ['内存', ram],
    ['存储', storage],
    ['屏幕', screen],
    ['电池', battery],
    ['WebView', info.webview || '--'],
    ['传感器', sensors.length ? (sensors.slice(0,8).join('、') + (sensors.length>8 ? ' 等 ' + sensors.length + ' 个' : '')) : '未读取'],
    ['应用版本', info.appVersion || '--']
  ];
}
function refreshBuildInfo(){
  const box = $('#buildInfo');
  if(!box) return;
  let appVersion = APP_VERSION_FALLBACK;
  try{
    if(window.AndroidBridge && AndroidBridge.getAppVersion) appVersion = AndroidBridge.getAppVersion() || appVersion;
  }catch(e){ /* ignore */ }
  const desktop = !!(window.AndroidBridge && AndroidBridge.isDesktop);
  const rows = desktop ? [
    ['应用版本', appVersion],
    ['运行平台', 'Windows 桌面版（Electron）'],
    ['包名', 'com.dsh.menu.desktop'],
    ['打包格式', 'EXE（x64 便携版）'],
    ['构建链', 'Electron + electron-builder'],
    ['支持系统', 'Windows 10 / 11（x64）']
  ] : [
    ['应用版本', appVersion],
    ['包名', 'com.dsh.menu'],
    ['编译 SDK', 'API 35（Android 15）'],
    ['targetSdk', '34（Android 14）'],
    ['minSdk', '24（Android 7.0）'],
    ['Build-Tools', '34.0.0'],
    ['aapt2', '2.19-10229193'],
    ['JDK', 'OpenJDK 17.0.2'],
    ['Android Studio', '未使用（命令行构建）'],
    ['Gradle', '未使用'],
    ['构建链', 'aapt2 → javac → d8 → zipalign → apksigner'],
    ['支持架构', 'arm64-v8a / armeabi-v7a / universal']
  ];
  box.innerHTML = rows.map(([k,v])=>`<div class="hw-item"><span>${esc(k)}</span><b>${esc(String(v))}</b></div>`).join('');
}
function refreshHardwareInfo(){
  const box = $('#hardwareInfo');
  if(!box) return;
  let info = null;
  try{
    if(window.AndroidBridge && AndroidBridge.getHardwareInfo){
      info = JSON.parse(AndroidBridge.getHardwareInfo() || '{}');
    }
  }catch(e){ log.warn('读取硬件信息失败: ' + (e.message||e)); }
  if(!info || info.error) info = hardwareFallback();
  box.innerHTML = hardwareRows(info).map(([k,v])=>`<div class="hw-item"><span>${esc(k)}</span><b>${esc(String(v))}</b></div>`).join('');
  const card = $('#hardwareCard');
  if(card) card.dataset.loaded = '1';
}
$('#hardwareRefresh').onclick = refreshHardwareInfo;

$('#toolMemRefresh').onclick = function(){ if(typeof refreshToolInfo === 'function') refreshToolInfo(); };
$('#toolMemClean').onclick = async ()=>{
  const ok = await confirmDanger(
    '清理确认',
    '即将清理本 App 缓存、WebView 缓存和临时视频/下载缓存。清理不会删除菜品、图片原文件、视频原文件、备忘录或备份。Android 不允许清理其他 App 的内存。',
    '确认清理'
  );
  if(!ok) return;
  if(window.AndroidBridge && AndroidBridge.clearCache){
    toast('清理中…');
    try{ AndroidBridge.clearCache(); }catch(e){ toast('清理失败'); }
  }else{
    toast('当前环境不支持原生缓存清理');
  }
};
