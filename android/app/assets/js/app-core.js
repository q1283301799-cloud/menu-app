const TERMS_VERSION = '2';
const APP_VERSION_FALLBACK = '3.184';

function getAppVersionKey(){
  let version = '';
  if(window.AndroidBridge && AndroidBridge.getAppVersion){
    try{ version = AndroidBridge.getAppVersion() || ''; }catch(e){ /* ignore */ }
  }
  return version || APP_VERSION_FALLBACK;
}


/* =========================================================
   偏好设置 UI 绑定
   ========================================================= */
function loadPrefsUI(){
  if(!$('#cfgAnim')) return;
  $('#cfgAnim').checked = !!appCfg.anim;
  $('#cfgDebugLog').checked = !!appCfg.debugLog;
  $('#cfgLogDays').value = appCfg.logDays || 7;
  $('#cfgConfirmDanger').checked = !!appCfg.confirmDanger;
}
$('#cfgAnim').onchange = ()=>{
  appCfg.anim = $('#cfgAnim').checked;
  saveCfg();
  applyAnim();
  log.info('动画: ' + (appCfg.anim ? '开启' : '关闭'));
};
$('#cfgDebugLog').onchange = ()=>{
  appCfg.debugLog = $('#cfgDebugLog').checked;
  saveCfg();
  log.info('调试日志: ' + (appCfg.debugLog ? '开启' : '关闭'));
  renderLogs();
};
$('#cfgLogDays').onchange = ()=>{
  const v = validateNumberInput($('#cfgLogDays').value, { min:1, max:30, allowEmpty:false, fieldName:'日志天数' });
  if(!v.ok){ toast(v.msg); loadPrefsUI(); return; }
  appCfg.logDays = v.value;
  saveCfg();
  cleanOldLogs();
  renderLogs();
};
$('#cfgConfirmDanger').onchange = ()=>{
  appCfg.confirmDanger = $('#cfgConfirmDanger').checked;
  saveCfg();
};

/* =========================================================
   数据概览
   ========================================================= */
function renderStats(){
  const grid = $('#statGrid');
  if(!grid) return;
  const dishCount = state.dishes.length;
  const favCount = state.dishes.filter(d=>d.favorite).length;
  const planDays = Object.keys(state.plans).filter(date=>{
    const p = state.plans[date];
    return p && ((p.breakfast||[]).length + (p.lunch||[]).length + (p.dinner||[]).length > 0);
  }).length;
  const logCount = logs.length;
  grid.innerHTML = `
    <div class="stat-item"><div class="stat-num">${dishCount}</div><div class="stat-lbl">菜品总数</div></div>
    <div class="stat-item"><div class="stat-num">${favCount}</div><div class="stat-lbl">收藏菜品</div></div>
    <div class="stat-item"><div class="stat-num">${planDays}</div><div class="stat-lbl">已排菜单天数</div></div>
    <div class="stat-item"><div class="stat-num">${logCount}</div><div class="stat-lbl">日志条数</div></div>
  `;
}

/* =========================================================
   工具：内存 / 缓存 / 自定义下载
   ========================================================= */
let dlNameTouched = false;

function updateDownloadDirInfo(){
  const el = $('#dlDirInfo');
  if(!el) return;
  let appDir = '';
  if(window.AndroidBridge && AndroidBridge.getDownloadDir){
    try{ appDir = AndroidBridge.getDownloadDir() || ''; }catch(e){ /* ignore */ }
  }
  el.textContent = nativeFolders.download
    ? `保存到：${nativeFolders.download}\n未选择时默认：${appDir || 'App Downloads/menu-downloads'}`
    : `默认保存到：${appDir || 'App Downloads/menu-downloads'}`;
}

/* =========================================================
   工具二级标签 / 设置齿轮 / 本机硬件信息
   ========================================================= */
/* =========================================================
   首次安装语言选择
   ========================================================= */
const LANG_UI = {
  'zh-CN': { title:'选择界面语言', sub:'全新安装只需选择一次，之后可在设置中修改。', confirm:'确认', system:'跟随系统', recommended:'推荐' },
  en: { title:'Choose your language', sub:'Choose once on first install. You can change it later in Settings.', confirm:'Confirm', system:'Use system language', recommended:'Recommended' },
  ja: { title:'表示言語を選択', sub:'初回起動時のみ選択します。後で設定から変更できます。', confirm:'決定', system:'システム言語', recommended:'おすすめ' },
  ko: { title:'표시 언어 선택', sub:'첫 설치 때 한 번만 선택합니다. 나중에 설정에서 변경할 수 있습니다.', confirm:'확인', system:'시스템 언어', recommended:'추천' },
  es: { title:'Elige el idioma', sub:'Solo se elige una vez. Puedes cambiarlo en Ajustes.', confirm:'Confirmar', system:'Idioma del sistema', recommended:'Recomendado' },
  fr: { title:'Choisir la langue', sub:'Choix unique à la première installation. Modifiable dans les réglages.', confirm:'Confirmer', system:'Langue du système', recommended:'Recommandé' },
  de: { title:'Sprache wählen', sub:'Nur bei der ersten Installation. Später in den Einstellungen änderbar.', confirm:'Bestätigen', system:'Systemsprache', recommended:'Empfohlen' },
  ru: { title:'Выберите язык', sub:'Выбирается один раз при установке. Можно изменить в настройках.', confirm:'Подтвердить', system:'Системный язык', recommended:'Рекомендуется' }
};
const LOCALE_CHOSEN_KEY = 'menu-locale-chosen';
const LOCALE_VALUE_KEY = 'menu-locale-value';
const LOCALE_FOLLOW_KEY = 'menu-locale-follow';
let localeStateCache = null;
let langPreview = '';
let langFollow = false;
function normalizeLocale(tag){
  const s = String(tag || '').toLowerCase().replace('_','-');
  if(s.startsWith('zh')) return 'zh-CN';
  if(s.startsWith('en')) return 'en';
  if(s.startsWith('ja')) return 'ja';
  if(s.startsWith('ko')) return 'ko';
  if(s.startsWith('es')) return 'es';
  if(s.startsWith('fr')) return 'fr';
  if(s.startsWith('de')) return 'de';
  if(s.startsWith('ru')) return 'ru';
  return '';
}
function readLocaleState(){
  if(localeStateCache) return localeStateCache;
  let state = { saved:'', chosen:false, followSystem:false, system:[] };
  try{
    if(window.AndroidBridge && AndroidBridge.getLocaleState){
      state = JSON.parse(AndroidBridge.getLocaleState() || '{}') || state;
    }
  }catch(e){ /* ignore */ }
  try{
    state.chosen = state.chosen || localStorage.getItem(LOCALE_CHOSEN_KEY) === '1';
    state.saved = state.saved || localStorage.getItem(LOCALE_VALUE_KEY) || '';
    state.followSystem = state.followSystem || localStorage.getItem(LOCALE_FOLLOW_KEY) === '1';
  }catch(e){ /* ignore */ }
  if(!Array.isArray(state.system) || !state.system.length){
    state.system = [...(navigator.languages || [navigator.language || 'zh-CN'])];
  }
  localeStateCache = state;
  return state;
}
function detectSystemLocale(){
  const state = readLocaleState();
  for(const tag of state.system){
    const normalized = normalizeLocale(tag);
    if(normalized) return normalized;
  }
  return 'zh-CN';
}
function saveLocaleChoice(lang, followSystem){
  try{ appCfg.lang = lang; appCfg.localeFollowSystem = !!followSystem; saveCfg(); }catch(e){ /* ignore */ }
  try{
    localStorage.setItem(LOCALE_CHOSEN_KEY, '1');
    localStorage.setItem(LOCALE_VALUE_KEY, lang);
    localStorage.setItem(LOCALE_FOLLOW_KEY, followSystem ? '1' : '0');
  }catch(e){ /* ignore */ }
  try{
    if(window.AndroidBridge && AndroidBridge.setAppLocale) AndroidBridge.setAppLocale(lang, !!followSystem);
  }catch(e){ /* ignore */ }
  localeStateCache = null;
}
function ensureLanguageGate(){
  const state = readLocaleState();
  if(state.chosen){
    const saved = state.followSystem ? detectSystemLocale() : (normalizeLocale(state.saved) || normalizeLocale(appCfg.lang) || detectSystemLocale());
    if(saved && (appCfg.lang !== saved || !!appCfg.localeFollowSystem !== !!state.followSystem)){
      appCfg.lang = saved;
      appCfg.localeFollowSystem = !!state.followSystem;
      saveCfg();
      applyLanguage();
    }
    return true;
  }
  // 已有数据的升级用户不重复弹首次语言框
  let hasData = false;
  try{
    hasData = !!(safeLS.get(KEY) || safeLS.get(CFG_KEY) || safeLS.get(termsStorageKey()));
  }catch(e){ /* ignore */ }
  if(hasData){
    saveLocaleChoice(normalizeLocale(appCfg.lang) || detectSystemLocale(), false);
    return true;
  }
  const gate = $('#langGate');
  if(!gate) return true;
  const recommended = detectSystemLocale();
  langPreview = recommended;
  langFollow = false;
  renderLangGate(recommended);
  gate.hidden = false;
  document.body.classList.add('terms-blocked');
  return false;
}
function renderLangGate(recommended){
  const grid = $('#langGrid');
  if(!grid) return;
  const ui = LANG_UI[langPreview] || LANG_UI['zh-CN'];
  $('#langTitle').textContent = ui.title;
  $('#langSub').textContent = ui.sub;
  $('#langConfirm').textContent = ui.confirm;
  $('#langSystem').textContent = ui.system;
  grid.innerHTML = LANG_OPTIONS.map(([code,label])=>
    '<button type="button" class="lang-item ' + (code === langPreview && !langFollow ? 'on' : '') + '" data-lang="' + esc(code) + '">' +
    '<span>' + esc(label) + '</span>' +
    (code === recommended ? '<small>' + esc(ui.recommended) + '</small>' : '') +
    '</button>'
  ).join('');
  $$('#langGrid [data-lang]').forEach(btn=>{
    btn.onclick = ()=>{
      langPreview = btn.dataset.lang;
      langFollow = false;
      $('#langConfirm').disabled = false;
      appCfg.lang = langPreview;
      applyLanguage();
      renderLangGate(recommended);
    };
  });
  $('#langConfirm').disabled = false;
  $('#langSystem').classList.toggle('on', langFollow);
}
$('#langConfirm').onclick = ()=>{
  if(!langPreview) return;
  saveLocaleChoice(langPreview, langFollow);
  const gate = $('#langGate');
  if(gate) gate.hidden = true;
  document.body.classList.remove('terms-blocked');
  location.reload();
};
$('#langSystem').onclick = ()=>{
  langPreview = detectSystemLocale();
  langFollow = true;
  appCfg.lang = langPreview;
  saveLocaleChoice(langPreview, true);
  applyLanguage();
  const gate = $('#langGate');
  if(gate) gate.hidden = true;
  document.body.classList.remove('terms-blocked');
  location.reload();
};

function termsStorageKey(){
  return 'menu-terms-accepted:' + getAppVersionKey() + ':v' + TERMS_VERSION;
}

function ensureTermsConsent(){
  if(!ensureLanguageGate()) return false;
  const gate = $('#termsGate');
  if(!gate) return true;
  renderTermsChangelog();

  let accepted = false;
  try{ accepted = localStorage.getItem(termsStorageKey()) === 'yes'; }catch(e){ /* ignore */ }
  if(accepted){
    gate.hidden = true;
    document.body.classList.remove('terms-blocked');
    return true;
  }

  gate.hidden = false;
  document.body.classList.add('terms-blocked');
  const versionEl = $('#termsVersion');
  if(versionEl){
    versionEl.textContent = appCfg.lang === 'en'
      ? 'Version: ' + getAppVersionKey() + ' · Terms v' + TERMS_VERSION
      : '当前版本：' + getAppVersionKey() + ' · 守则版本：v' + TERMS_VERSION;
  }

  const agree = $('#termsAgree');
  const accept = $('#termsAccept');
  const decline = $('#termsDecline');
  const hint = $('#termsBlockedHint');
  if(agree) agree.checked = false;
  if(accept) accept.disabled = true;
  if(hint) hint.hidden = true;

  if(agree && accept){
    agree.onchange = ()=>{ accept.disabled = !agree.checked; };
  }
  if(accept){
    accept.onclick = ()=>{
      if(!agree || !agree.checked) return;
      try{
        localStorage.setItem(termsStorageKey(), 'yes');
      }catch(e){
        toast('无法保存同意状态，请检查存储空间');
        return;
      }
      gate.hidden = true;
      document.body.classList.remove('terms-blocked');
      // 重新走完整初始化，确保未同意前不会创建/渲染任何业务数据
      location.reload();
    };
  }
  if(decline){
    decline.onclick = ()=>{
      if(window.AndroidBridge && AndroidBridge.exitApp){
        try{ AndroidBridge.exitApp(); return; }catch(e){ /* ignore */ }
      }
      if(hint) hint.hidden = false;
    };
  }
  return false;
}

/* =========================================================
   初始化
   ========================================================= */
function initApp(){
  try{
    initSettingsOverlay();
    initBookOverlay();
    applyLanguage();
    if(!ensureTermsConsent()) return;
    applyNavOrder();
    applyLayoutMode();
    applyNavCollapsed();
    applyNavPinned();
    if(!appCfg.navCollapsed && !document.body.classList.contains('layout-rail') && !safeLS.get('nav-drag-hint')){
      setTimeout(()=>{
        if(document.body.classList.contains('layout-rail')) return;
        toast('长按顶部选项卡可拖动排序');
        safeLS.set('nav-drag-hint','1');
      }, 1800);
    }
    $('#date').value = TimeUtil.today();

    if(!dataLoaded && !idbRecoveryPending){
      state.dishes = [
        { id:uid(), name:'番茄炒蛋', cat:'菜类', tags:['快手','下饭'],
          images:[], url:'', steps:'1. 番茄切块，鸡蛋打散\n2. 热油炒蛋盛出\n3. 炒番茄出汁，倒回鸡蛋，加盐与少许糖',
          video:null, rating:4, favorite:true,
          ingredients:[{name:'番茄', amount:'2个'},{name:'鸡蛋', amount:'3个'},{name:'盐', amount:'适量'}] },
        { id:uid(), name:'紫菜蛋花汤', cat:'汤类', tags:['简单'],
          images:[], url:'', steps:'水开后下紫菜，淋入蛋液，加盐与香油即可',
          video:null, rating:3, favorite:false,
          ingredients:[{name:'紫菜', amount:'1小把'},{name:'鸡蛋', amount:'1个'},{name:'香油', amount:'几滴'}] },
        { id:uid(), name:'米饭', cat:'主食类', tags:[],
          images:[], url:'', steps:'', video:null, rating:0, favorite:false,
          ingredients:[{name:'大米', amount:'2杯'}] }
      ];
      save('dishes');
      log.info('首次启动，初始化示例数据');
    }
    if(dataLoaded && !safeLS.get(KEY)){
      // 旧版数据迁移后落盘到 v6，避免下次启动重复迁移
      save('migration');
    }

    applyBg();
    applyPerfMode();
    applyFont();
    renderFontSelect();
    renderFilterChips();
    renderDishes();
    renderMusicList();
    updateMusicUI();
    updateMusicShuffleUI();
    updateMusicLoopUI();
    initRandomSettings();
    bindNumberInput($('#cfgLogDays'), { min:1, max:30, allowEmpty:false, fieldName:'日志保留天数' });
    bindNumberInput($('#backupKeep'), { min:1, max:50, allowEmpty:false, fieldName:'备份保留数' });
    bindNumberInput($('#timerCustomMin'), { min:0, max:1440, allowEmpty:true, fieldName:'计时分钟' });
    bindNumberInput($('#multiMin'), { min:0, max:1440, allowEmpty:true, fieldName:'多计时器分钟' });
    bindNumberInput($('#mealTotal'), { min:1, max:20, allowEmpty:false, fieldName:'今日总数' });
    bindNumberInput($('#mealB'), { min:0, max:20, allowEmpty:false, fieldName:'早餐数量' });
    bindNumberInput($('#mealL'), { min:0, max:20, allowEmpty:false, fieldName:'午餐数量' });
    bindNumberInput($('#mealD'), { min:0, max:20, allowEmpty:false, fieldName:'晚餐数量' });
    bindNumberInput($('#weekTotal'), { min:1, max:20, allowEmpty:false, fieldName:'单日总数' });
    bindNumberInput($('#weekB'), { min:0, max:20, allowEmpty:false, fieldName:'周早餐数量' });
    bindNumberInput($('#weekL'), { min:0, max:20, allowEmpty:false, fieldName:'周午餐数量' });
    bindNumberInput($('#weekD'), { min:0, max:20, allowEmpty:false, fieldName:'周晚餐数量' });

    PERF.bootMs = performance.now();
    log.info('应用启动完成 · ' + Math.round(PERF.bootMs) + 'ms');
    const deferred = ()=>{
      try{ readNativeFolderNames(); }catch(e){ /* ignore */ }
      try{ cleanOldLogs(); }catch(e){ /* ignore */ }
      try{ checkStorageHealth(); }catch(e){ /* ignore */ }
      try{ migrateVideosToNative(); }catch(e){ /* ignore */ }
      try{ migrateImagesToNative(); }catch(e){ /* ignore */ }
      try{ if(dataLoaded || (state.dishes && state.dishes.length)) scheduleIdbShadowSave(JSON.stringify(compactStateForStorage(state))); }catch(e){ /* ignore */ }
      try{ if(window.MenuCloudAdapters && MenuCloudAdapters.baidu) MenuCloudAdapters.baidu.loadUI(); }catch(e){ /* ignore */ }
    };
    if('requestIdleCallback' in window) requestIdleCallback(deferred, { timeout:2500 });
    else setTimeout(deferred, 300);
  }catch(e){
    log.error('初始化失败: ' + (e.message||e), { stack: e.stack ? e.stack.split('\n').slice(0,5).join('\n') : '' });
    showCrashFallback(e);
  }
}
function bootOpenSettingsHash(){
  try{
    if(typeof window.openAppDeepLink === 'function'){
      const h = String(location.hash || '');
      if(/^#(?:settings|recipe|draft|trash)(?:\/|$)/.test(h) && window.openAppDeepLink(h)) return;
    }
    if(window.MenuSettingsSubnav && typeof MenuSettingsSubnav.openFromHash === 'function') MenuSettingsSubnav.openFromHash();
  }catch(e){ log.warn('open deep link failed: ' + (e.message||e)); }
}
function finishLiquidGlassBoot(){
  try{
    if(window.MenuLiquidGlassBoot && MenuLiquidGlassBoot.isActive()) MenuLiquidGlassBoot.finish();
  }catch(e){ log.warn('启动画面收起失败: ' + (e.message || e)); }
}
async function __menuBootInit(){
  if(!idbLayerBootPending){ initApp(); bootOpenSettingsHash(); finishLiquidGlassBoot(); return; }
  idbLayerBootPending = false;
  let ok = false;
  try{ ok = await hydrateLayeredStateFromIdb(); }catch(e){ log.error('IndexedDB 分层水合异常: ' + (e.message || e)); }
  if(!ok){
    idbLayerHydrationFailed = true;
    log.error('IndexedDB 分层恢复失败且无可用完整镜像，请检查数据或从备份恢复');
  }
  initApp();
  bootOpenSettingsHash();
  if(ok){
    // v3.150：IndexedDB 分层水合是异步的，页面脚本首次 renderAll 可能早于水合完成；水合后统一刷新各模块视图
    try{ if(typeof window.mmRenderAll === 'function') window.mmRenderAll(); }catch(e){ log.warn('hydrate refresh failed: ' + (e.message||e)); }
    try{ document.dispatchEvent(new CustomEvent('menu-state-hydrated')); }catch(e){ /* ignore */ }
  }
  if(idbLayerHydrationFailed){
    try{ toast('IndexedDB 分层数据异常，当前显示可用回退数据'); }catch(e){ /* ignore */ }
  }
  finishLiquidGlassBoot();
}
/* v3.152：启动延后到所有拆分脚本加载完成，确保 backup-domain.js 等模块已定义 */
if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', __menuBootInit, { once:true });
else setTimeout(__menuBootInit, 0);
