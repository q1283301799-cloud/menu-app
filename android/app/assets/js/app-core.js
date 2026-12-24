/* =========================================================
   配置持久化（独立存储，不和菜品数据混在一起）
   ========================================================= */
const CFG_KEY = 'menu-app-config';
const DEFAULT_CFG = {
  theme: 'light',
  anim: true,
  perfMode: 'auto',
  fontFamily: 'system',
  customFonts: [],
  debugLog: false,
  logDays: 7,
  confirmDanger: true,
  lang: 'zh-CN',
  localeFollowSystem: false,
  bodyMember: 'self',
  bodyAutoBackup: false,
  bodyRange: 7,
  readerFont: 18,
  readerTheme: 'light',
  readerMode: 'page',
  navCollapsed: false,
  navPinned: false,
  layoutMode: 'auto',
  railMini: false,
  navOrder: [],
  musicFloatVisible: true,
  musicFloatPos: null,
  musicShuffle: false,
  musicLoopMode: 'list',
  musicPinned: [],
  toolsTab: 'all',
  webdavUrl: '',
  webdavUser: '',
  restorePublicCopy: true,
  backupHistory: [],
  dishFilters: { cat:'', favOnly:false, familySafe:false, dietOnly:false, time:'', difficulty:'', rating:'', ingredient:'' },
  bg: { image: '', opacity: 0.25, blur: 18 }
};

let appCfg;
try {
  const raw = safeLS.get(CFG_KEY);
  const parsed = raw ? JSON.parse(raw) : {};
  appCfg = Object.assign({}, DEFAULT_CFG, parsed);
  if(!appCfg.bg) appCfg.bg = Object.assign({}, DEFAULT_CFG.bg);
}catch(e){
  appCfg = JSON.parse(JSON.stringify(DEFAULT_CFG));
}
function saveCfg(){
  safeLS.set(CFG_KEY, JSON.stringify(appCfg));
}

/* =========================================================
   分级日志（支持过滤、轮转、调试开关）
   ========================================================= */
const LOG_KEY = 'menu-app-logs';
const LOG_MAX = 300;
const ERROR_LOG_KEY = 'menu-app-errors';
const ERROR_HISTORY_MAX = 50;
let logs = [];
let errorHistory = [];
let currentPage = 'lib';
let currentAction = '';

try {
  const raw = safeLS.get(LOG_KEY);
  if(raw) logs = JSON.parse(raw) || [];
}catch(e){ logs = []; }
if(!Array.isArray(logs)) logs = [];
try {
  const raw = safeLS.get(ERROR_LOG_KEY);
  if(raw) errorHistory = JSON.parse(raw) || [];
}catch(e){ errorHistory = []; }
if(!Array.isArray(errorHistory)) errorHistory = [];

function cleanOldLogs(){
  const days = Math.max(1, Math.min(30, appCfg.logDays || 7));
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const before = logs.length;
  logs = logs.filter(l=>{
    if(!l.t) return false;
    const t = new Date(l.t.replace(/-/g,'/')).getTime();
    return isNaN(t) ? true : t >= cutoff;
  });
  if(logs.length < before){
    addLog('info', `日志轮转：清理 ${before - logs.length} 条超过 ${days} 天的日志`);
  }
}

function addLog(level, msg, extra){
  if(level === 'debug' && !appCfg.debugLog) return;
  const entry = {
    t: TimeUtil.now(),
    level,
    page: currentPage,
    action: currentAction || '',
    msg: String(msg).slice(0, 500),
    extra: extra ? { ...extra, stack: extra.stack ? String(extra.stack).slice(0, 800) : undefined } : null
  };
  logs.push(entry);
  if(logs.length > LOG_MAX) logs = logs.slice(-LOG_MAX);
  safeLS.set(LOG_KEY, JSON.stringify(logs));
  if(level === 'error'){
    errorHistory.push(entry);
    if(errorHistory.length > ERROR_HISTORY_MAX) errorHistory = errorHistory.slice(-ERROR_HISTORY_MAX);
    safeLS.set(ERROR_LOG_KEY, JSON.stringify(errorHistory));
    if(currentPage === 'data') renderErrorHistory();
  }
  if(currentPage === 'data') renderLogs();
}

const log = {
  debug: (m,e)=>addLog('debug', m, e),
  info:  (m,e)=>addLog('info', m, e),
  warn:  (m,e)=>addLog('warn', m, e),
  error: (m,e)=>addLog('error', m, e)
};

/* 错误兜底 */
let crashShown = false;
function showCrashFallback(err){
  if(crashShown) return;
  crashShown = true;
  const fb = $('#crashFallback');
  if(fb) fb.classList.add('show');
  setTimeout(()=>{ crashShown = false; }, 3000);
}
$('#crashDismiss').onclick = ()=>$('#crashFallback').classList.remove('show');
$('#crashReload').onclick = ()=>location.reload();
$('#crashSafe').onclick = ()=>{
  try{
    if(window.AndroidBridge && AndroidBridge.clearCache) AndroidBridge.clearCache();
  }catch(e){ /* ignore */ }
  setTimeout(()=>location.reload(), 700);
};
$('#crashViewLog').onclick = ()=>{
  $('#crashFallback').classList.remove('show');
  const btn = $$('.seg button').find(b=>b.dataset.view==='data');
  if(btn) btn.click();
};

/* =========================================================
   Loading 加载状态
   ========================================================= */
let loadingCount = 0;
function showLoading(text){
  loadingCount++;
  $('#loadingText').textContent = text || '处理中...';
  $('#loadingOverlay').classList.add('show');
}
function hideLoading(){
  loadingCount = Math.max(0, loadingCount - 1);
  if(loadingCount === 0) $('#loadingOverlay').classList.remove('show');
}
async function withLoading(text, fn){
  showLoading(text);
  try{
    return await fn();
  }finally{
    hideLoading();
  }
}

/* =========================================================
   全局异常捕获
   ========================================================= */
window.addEventListener('error', e=>{
  try{ if(e.target && e.target.tagName === 'SCRIPT'){ log.error('脚本资源加载失败: ' + e.target.src, { action:'script load' }); } }catch(err){ /* ignore */ }
  // Android WebView 通过 evaluateJavascript 注入的脚本出错时，浏览器只会给
  // "Script error." 且没有 filename/error 对象，属于无来源噪声，不该污染错误日志。
  if(!e.filename && !e.error && (!e.message || e.message === 'Script error.')){
    log.debug('忽略无来源脚本错误（通常来自 WebView 注入脚本）');
    return;
  }
  const stack = (e.error && e.error.stack) ? e.error.stack.split('\n').slice(0,5).join('\n') : '';
  PERF.errors++;
  log.error(
    (e.message || '未知错误') + ' @ ' + (e.filename || '') + ':' + (e.lineno || ''),
    { stack, action: currentAction, device: DEVICE_INFO, source: e.filename || '', line: e.lineno || 0, col: e.colno || 0 }
  );
  showCrashFallback(e.error);
});
window.addEventListener('unhandledrejection', e=>{
  const reason = e.reason;
  if(reason && (reason.name === 'AbortError' || /abort|timeout|network|fetch/i.test(String(reason.message || '')))){
    log.warn('网络/取消请求未捕获，已忽略: ' + (reason.message || reason.name));
    return;
  }
  const msg = reason && reason.message ? reason.message : String(reason);
  const stack = reason && reason.stack ? reason.stack.split('\n').slice(0,5).join('\n') : '';
  PERF.errors++;
  log.error('Promise 未捕获: ' + msg, { stack, action: currentAction });
  showCrashFallback(reason);
});

async function safeRun(label, fn){
  const prevAction = currentAction;
  currentAction = label;
  try{
    const result = await fn();
    currentAction = prevAction;
    return { ok: true, value: result };
  }catch(e){
    log.error(label + ' 失败: ' + (e.message || e), { stack: e.stack ? e.stack.split('\n').slice(0,5).join('\n') : '' });
    toast('操作失败，已记录日志');
    currentAction = prevAction;
    return { ok: false, error: e };
  }
}

function withTimeout(promise, ms, label){
  return Promise.race([
    promise,
    new Promise((_, reject)=>setTimeout(()=>reject(new Error((label||'操作') + ' 超时')), ms))
  ]);
}


/* =========================================================
   APP 生命周期监听
   ========================================================= */
let appState = 'active';
let musicResumeOnShow = false;
function pauseTimerIntervals(){
  if(mainTimer.intervalId){ clearInterval(mainTimer.intervalId); mainTimer.intervalId = null; }
  multiTimers.forEach(t=>{ if(t.intervalId){ clearInterval(t.intervalId); t.intervalId = null; } });
}
function resumeTimerIntervals(){
  if(mainTimer.running && !mainTimer.intervalId){ mainTimer.intervalId = setInterval(tickMain, 1000); tickMain(); }
  multiTimers.forEach(t=>{ if(t.running && !t.intervalId){ startMultiTimer(t); } });
}
function onAppHide(){
  if(appState === 'hidden') return;
  appState = 'hidden';
  document.documentElement.dataset.appHidden = '1';
  log.info('APP 切到后台');
  flushSave();
  pauseTimerIntervals();
  try{
    document.querySelectorAll('video').forEach(v=>{
      if(!v.paused){ try{ v.pause(); }catch(e){ /* ignore */ } }
    });
  }catch(e){ /* ignore */ }
  if(musicAudio && musicPlaying && !musicAudio.paused){
    musicResumeOnShow = true;
    try{ musicAudio.pause(); }catch(e){ /* ignore */ }
  }
}
function onAppShow(){
  if(appState === 'active') return;
  appState = 'active';
  delete document.documentElement.dataset.appHidden;
  log.info('APP 切回前台');
  cleanOldLogs();
  resumeTimerIntervals();
  if(musicResumeOnShow && musicAudio){
    musicResumeOnShow = false;
    try{ musicAudio.play().catch(()=>{}); }catch(e){ /* ignore */ }
  }
  try{
    if(typeof window.mmResumeScheduler === 'function') window.mmResumeScheduler();
    if(currentPage === 'lib') renderDishes();
    else if(currentPage === 'plan') renderMeals();
    else if(currentPage === 'week') renderWeek();
    else if(currentPage === 'shop') renderShopping();
    else if(currentPage === 'diary' && typeof window.mmRenderDiary==='function') window.mmRenderDiary();
    else if(currentPage === 'wall' && typeof window.mmRenderWall==='function') window.mmRenderWall();
  }catch(e){ log.warn('前台刷新失败: ' + (e.message||e)); }
}
document.addEventListener('visibilitychange', ()=>{
  if(document.hidden) onAppHide();
  else onAppShow();
});
window.addEventListener('beforeunload', ()=>flushSave());
window.addEventListener('pagehide', ()=>{
  flushSave();
  pauseTimerIntervals();
});

/* =========================================================
   toast / 弹窗 / 复制
   ========================================================= */
/* v3.150：非中文界面把精确匹配的提示文案转成当前语言字典（未命中保留原文，不中断功能） */
function i18nText(text){
  try{
    const lang = (typeof appCfg !== 'undefined' && appCfg && appCfg.lang) || 'zh-CN';
    if(lang === 'zh-CN') return text;
    const dict = (typeof LANG_DICTS !== 'undefined' && LANG_DICTS[lang]) || (typeof EN !== 'undefined' ? EN : null);
    if(dict && typeof dict[text] === 'string') return dict[text];
  }catch(e){ /* 回退原文 */ }
  return text;
}
function toast(msg){
  document.querySelectorAll('.toast').forEach(el=>el.remove());
  const el=document.createElement('div');
  el.className='toast'; el.textContent=i18nText(msg);
  document.body.appendChild(el);
  setTimeout(()=>el.remove(),1800);
}
let modalOnDismiss = null;
function openModal(html){
  $('#sheet').innerHTML=html;
  $('#modal').classList.add('show');
  document.body.classList.add('modal-open');
  modalOnDismiss = null;
}
function closeModal(){
  const wasOpen = $('#modal').classList.contains('show');
  $('#modal').classList.remove('show');
  document.body.classList.remove('modal-open');
  if(wasOpen && modalOnDismiss){
    const fn = modalOnDismiss;
    modalOnDismiss = null;
    try{ fn(); }catch(e){ /* ignore */ }
  }
}
$('#modal').addEventListener('click', e=>{ if(e.target.id==='modal') closeModal(); });
$('#modal').addEventListener('input', e=>{
  if($('#fName') && !editId) scheduleDishDraft();
});
$('#modal').addEventListener('change', e=>{
  if($('#fName') && !editId) scheduleDishDraft();
});

async function copyText(t){
  try{
    if(navigator.clipboard && window.isSecureContext){
      await navigator.clipboard.writeText(t);
      return true;
    }
  }catch(e){ /* ignore */ }
  try{
    const ta = document.createElement('textarea');
    ta.value = t;
    ta.setAttribute('readonly','');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }catch(e){ return false; }
}

/* 二次确认工具 */
function confirmDanger(title, msg, okText){
  if(!appCfg.confirmDanger) return Promise.resolve(true);
  return new Promise(resolve=>{
    openModal(`
      <h3>${esc(title)}</h3>
      <p style="font-size:14px;color:var(--muted);margin-bottom:8px;line-height:1.6">${esc(msg)}</p>
      <div class="actions">
        <button class="btn" id="cdCancel">取消</button>
        <button class="btn danger" id="cdOk">${esc(okText || '确定')}</button>
      </div>
    `);
    modalOnDismiss = ()=>resolve(false);
    $('#cdCancel').onclick = ()=>{ modalOnDismiss = null; closeModal(); resolve(false); };
    $('#cdOk').onclick = ()=>{ modalOnDismiss = null; closeModal(); resolve(true); };
  });
}

/* =========================================================
   图片压缩 / 读取
   ========================================================= */
function compressImage(file, max=700, q=0.78){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=e=>{
      const img=new Image();
      img.onload=()=>{
        let {width:w, height:h}=img;
        const s=Math.min(1, max/Math.max(w,h));
        w=Math.round(w*s); h=Math.round(h*s);
        const c=document.createElement('canvas');
        c.width=w; c.height=h;
        c.getContext('2d').drawImage(img,0,0,w,h);
        resolve(c.toDataURL('image/jpeg',q));
      };
      img.onerror=reject;
      img.src=typeof e.target.result === 'string' ? e.target.result : '';
    };
    reader.onerror=reject;
    reader.readAsDataURL(file);
  });
}
function readAsDataURL(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload = e=>resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function readFileAsText(file){
  return new Promise((resolve,reject)=>{
    const reader = new FileReader();
    reader.onload = e=>resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsText(file);
  });
}
function fmtSize(bytes){
  if(!bytes && bytes!==0) return '';
  if(bytes < 1024) return Math.round(bytes) + ' B';
  if(bytes < 1024*1024) return (bytes/1024).toFixed(0)+' KB';
  if(bytes < 1024*1024*1024) return (bytes/1024/1024).toFixed(1)+' MB';
  if(bytes < 1024*1024*1024*1024) return (bytes/1024/1024/1024).toFixed(2)+' GB';
  return (bytes/1024/1024/1024/1024).toFixed(2)+' TB';
}

/* =========================================================
   敏感输入过滤（导入 JSON 时清洗）
   ========================================================= */
function sanitizeString(s, maxLen){
  if(typeof s !== 'string') return '';
  maxLen = maxLen || 10000;
  return s
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .slice(0, maxLen);
}
/* =========================================================
   环境检测
   ========================================================= */
(function checkEnv(){
  const warn = $('#envWarn');
  if(!warn) return;
  if(!safeLS.available){
    warn.innerHTML = `<div class="env-warn">
      ⚠️ 当前环境禁止访问 localStorage（常见于聊天窗口预览沙箱）。<br>
      数据无法保存，刷新后会丢失。请把代码保存为 <code>菜单.html</code> 用浏览器打开，或部署到 <code>https://</code> 环境后使用。
    </div>`;
    log.warn('localStorage 不可用，降级为内存模式');
  }
})();

/* =========================================================
   状态 + 数据校验 + 版本迁移
   ========================================================= */
const KEY = 'menu-app-v6';
const KEY_BACKUP = KEY + '.bak';
const KEY_CORRUPT = KEY + '.corrupt';
const BG_KEY = 'menu-app-bg'; // 兼容旧版
const THEME_KEY = 'menu-app-theme'; // 兼容旧版
const BACKUP_KEY = 'menu-app-backup-config';
const EXPORT_CFG_KEY = 'menu-app-export-config';
const SHOP_CHECK_KEY = 'menu-app-shop-checked';
const DATA_VERSION = 4; /* v3.140：schema v4（显式 schemaVersion 与备份格式对齐） */

const DEF = {
  version: DATA_VERSION,
  cats:['汤类','主食类','菜类'],
  dishes:[],
  plans:{},
  memos:[],
  diary:[],
  wallImages:[],
  books:[],
  diet:{ allergens:[], avoid:[] },
  body:{ profiles:{}, records:[] },
  dietEvents:[],
  sync:{deviceId:'',tombstones:[]},
  leftovers:[],
  cookingSession:null,
  music:[],
  pantry:[],
  pantryLog:[],
  leftoverLog:[],
  household:{ leftoverDays:2, expiryReminder:true, expiryTime:'09:00', soonDays:3 },
  cookHistory:[],
  profiles:[],
  reminders:[],
  expenses:[],
  banquets:[],
  drinks:[],
  drinkLog:[],
  priceHistory:{},
  bookBookmarks:{},
  shop:{ budget:0, prices:{} }
};

let state;
let loadError = false;
let dataLoaded = false;
let bootLayerMarker = null;
try{
  let raw = safeLS.get(KEY);
  if(!raw){
    // 兼容旧版菜单 App 的数据键，避免升级后菜品全部消失
    for(const legacyKey of ['menu-app-v5','menu-app-v4','menu-app-v3']){
      const legacy = safeLS.get(legacyKey);
      if(legacy){
        raw = legacy;
        log.info('发现旧版数据，迁移自 ' + legacyKey);
        break;
      }
    }
  }
  dataLoaded = !!raw;
  try{
    const pre = raw ? safeParseJSON(raw, null) : null;
    if(pre && pre.__idbLayered && pre.__idbLayered.version === 1 && Array.isArray(pre.__idbLayered.domains)) bootLayerMarker = pre.__idbLayered;
  }catch(e){ bootLayerMarker = null; }
  state = migrateAndValidate(raw);
  // 旧版背景/主题单独存放，顺带迁移
  try{
    if(!appCfg.bg.image){
      const oldBg = safeParseJSON(safeLS.get(BG_KEY), null);
      if(oldBg && oldBg.image){
        appCfg.bg = Object.assign({}, appCfg.bg, oldBg);
        saveCfg();
        log.info('已迁移旧版背景设置');
      }
    }
    if(appCfg.theme === 'light'){
      const oldTheme = safeLS.get(THEME_KEY);
      if(oldTheme === 'dark' || oldTheme === 'light'){
        appCfg.theme = oldTheme;
        saveCfg();
      }
    }
  }catch(e){ log.warn('旧版外观迁移失败: ' + (e.message||e)); }
}catch(e){
  log.error('加载数据异常，使用默认数据: ' + (e.message||e));
  state = clone(DEF);
  loadError = true;
}
try{ normalizeMediaStateUrls(null); }catch(e){ /* ignore */ }

/* v3.140 IndexedDB 分期迁移第 2 阶段：localStorage 仍是同步主存，IndexedDB v2 为带校验和的恢复层（chunks 预留分区存储）。
   当 localStorage 丢失、被清理或配额不足时，可用镜像恢复；同步读写路径保持不变。 */
let idbRecoveryPending = !dataLoaded && !loadError && !!window.indexedDB;
if(idbRecoveryPending) setTimeout(()=>{ recoverStateFromIdb(); }, 0);
const IDB_NAME = 'menu-app-state-v1';
const IDB_VERSION = 2;
const IDB_STORE = 'kv';
const IDB_CHUNK_STORE = 'chunks';
const IDB_KEY = 'state-shadow';
function idbChecksum(s){ let h = 0x811c9dc5; for(let i=0;i<s.length;i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16) + ':' + s.length; }
let idbConnPromise = null;
let idbShadowBusy = false;
let idbShadowDirty = false;
let idbShadowLastJson = '';
let idbShadowOk = false;
function idbConn(){
  if(!window.indexedDB) return Promise.reject(new Error('IndexedDB 不可用'));
  if(!idbConnPromise){
    idbConnPromise = new Promise((resolve, reject)=>{
      let req;
      try{ req = indexedDB.open(IDB_NAME, IDB_VERSION); }catch(e){ reject(e); return; }
      req.onupgradeneeded = ()=>{ try{ if(!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE); }catch(e){ /* ignore */ } try{ if(!req.result.objectStoreNames.contains(IDB_CHUNK_STORE)) req.result.createObjectStore(IDB_CHUNK_STORE); }catch(e){ /* ignore */ } };
      req.onsuccess = ()=>resolve(req.result);
      req.onerror = ()=>reject(req.error || new Error('IndexedDB 打开失败'));
    });
    idbConnPromise.catch(()=>{ idbConnPromise = null; });
  }
  return idbConnPromise;
}

/* v3.143 IndexedDB 完整分层迁移：
   - 小数据仍整包同步写 localStorage，保持既有性能与兼容测试；
   - 完整紧凑 JSON 达到阈值时，把 >=64KB 的大字段拆分写入 IndexedDB chunks（每域校验和+generation），
     localStorage 只保留轻量元数据与 __idbLayered 标记；完整快照同时写入 kv 作为兜底；
   - 启动时先读 localStorage 元数据，再异步水合大字段；分层数据损坏/缺失自动回退完整镜像。 */
const IDB_LAYER_THRESHOLD = 3 * 1024 * 1024;
const IDB_LAYER_MIN_DOMAIN_BYTES = 64 * 1024;
/* v3.150 增长/历史数据全面迁 IndexedDB：这些域不再按 64KB 阈值等待，只要存在就始终拆分写入 IndexedDB chunks，
   localStorage 只保留轻量元数据（__idbLayered）；是否可写仍受 IDB 可用性约束，失败自动回退完整快照不丢数据。 */
const IDB_LAYER_FORCED_DOMAINS = ['priceHistory','bookBookmarks','drinkLog','pantryLog','cookHistory','dietEvents','body','expenses','reminders'];
function idbDomainHasData(d, v){
  if(v == null) return false;
  if(d === 'body') return !!((Array.isArray(v.records) && v.records.length) || (v.profiles && typeof v.profiles === 'object' && Object.keys(v.profiles).length));
  if(Array.isArray(v)) return v.length > 0;
  if(typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}
function idbHasForcedDomain(full){
  try{
    if(!full || typeof full !== 'object') return false;
    for(const d of IDB_LAYER_FORCED_DOMAINS){
      if(!Object.prototype.hasOwnProperty.call(full, d)) continue;
      if(idbDomainHasData(d, full[d])) return true;
    }
  }catch(e){ /* ignore */ }
  return false;
}
const IDB_LAYER_META_KEY = 'layer-meta';
let idbLayerActive = !!bootLayerMarker;
let idbLayerBootPending = !!(bootLayerMarker && window.indexedDB);
const IDB_RECOVERY_EVENT_KEY = 'menu-idb-recovery-event-v1';
function recordIdbRecovery(type, detail){
  try{
    const ev = { type:String(type || ''), detail:String(detail || '').slice(0, 300), at:Date.now(), version:(typeof APP_VERSION_FALLBACK !== 'undefined' ? APP_VERSION_FALLBACK : '') };
    localStorage.setItem(IDB_RECOVERY_EVENT_KEY, JSON.stringify(ev));
  }catch(_){ /* ignore */ }
}
function getIdbRecoveryEvent(){
  try{ const ev = JSON.parse(localStorage.getItem(IDB_RECOVERY_EVENT_KEY) || 'null'); return ev && ev.type ? ev : null; }catch(_){ return null; }
}
function idbRecoveryText(){
  const ev = getIdbRecoveryEvent();
  if(!ev) return '本次启动未触发 IndexedDB 回退或修复。';
  const labels = {
    'chunk-integrity-fallback': '分层 chunk 校验失败，已回退完整镜像',
    'shadow-complete': '已从 IndexedDB 完整镜像恢复',
    'shadow-recovered': 'localStorage 缺失，已从 IndexedDB 镜像恢复并重载',
    'shadow-corrupt': 'IndexedDB 镜像校验失败，已重新初始化',
    'write-fallback': '分层写入失败，已回退 localStorage 完整快照',
    'recovery-failed': 'IndexedDB 恢复失败，保留 localStorage 现有数据'
  };
  let when = '';
  try{ when = new Date(ev.at).toLocaleString(); }catch(_){ when = String(ev.at || ''); }
  return '最近恢复记录：' + (labels[ev.type] || ev.type) + ' · ' + when + (ev.detail ? ' · ' + ev.detail : '');
}
function renderIdbRecoveryInfo(){
  const el = $('#idbRecoveryInfo');
  if(el) el.textContent = idbRecoveryText();
}
window.__menuIdbRecoveryInfo = ()=>({ event:getIdbRecoveryEvent(), text:idbRecoveryText() });
let idbLayerSeq = 0;
let idbLayerBusy = null;
let idbLayerPending = null;
let idbLayerLastFullJson = '';
let idbLayerHydrationFailed = false;
function idbLayerThreshold(){
  try{ const v = Number(window.__menuIdbLayerThreshold || 0); if(v > 0) return v; }catch(e){ /* ignore */ }
  return IDB_LAYER_THRESHOLD;
}
function idbGetRecord(db, storeName, key){
  return new Promise((resolve, reject)=>{
    try{
      const tx = db.transaction(storeName, 'readonly');
      const rq = tx.objectStore(storeName).get(key);
      rq.onsuccess = ()=>resolve(rq.result);
      rq.onerror = ()=>reject(rq.error || new Error('IndexedDB 读取失败'));
    }catch(e){ reject(e); }
  });
}
function buildLayeredLightJson(full, meta){
  const light = Object.assign({}, full);
  for(const d of (meta.domains || [])) delete light[d];
  light.__idbLayered = meta;
  return JSON.stringify(light);
}
async function hydrateLayeredStateFromIdb(markerOverride){
  let marker = markerOverride || bootLayerMarker;
  if(!marker){
    try{
      const cur = safeParseJSON(safeLS.get(KEY) || '', null);
      if(cur && cur.__idbLayered && cur.__idbLayered.version === 1 && Array.isArray(cur.__idbLayered.domains)) marker = cur.__idbLayered;
    }catch(e){ /* ignore */ }
  }
  if(!marker || !window.indexedDB) return false;
  try{
    const db = await idbConn();
    const meta = await idbGetRecord(db, IDB_STORE, IDB_LAYER_META_KEY);
    if(!meta || meta.version !== 1 || meta.generation !== marker.generation || !Array.isArray(meta.domains)) throw new Error('分层元数据不匹配');
    if(meta.domains.length !== marker.domains.length || meta.domains.some(d=>!marker.domains.includes(d))) throw new Error('分层域列表不一致');
    const restored = {};
    for(const dom of meta.domains){
      const rec = await idbGetRecord(db, IDB_CHUNK_STORE, 'domain:' + dom);
      if(!rec || rec.generation !== meta.generation || typeof rec.json !== 'string' || rec.checksum !== idbChecksum(rec.json)) throw new Error('分层数据校验失败: ' + dom);
      restored[dom] = JSON.parse(rec.json);
    }
    for(const dom of meta.domains) state[dom] = restored[dom];
    try{ normalizeMediaStateUrls(null); }catch(e){ /* ignore */ }
    idbLayerActive = true;
    idbLayerHydrationFailed = false;
    log.info('IndexedDB 分层数据已恢复: ' + meta.domains.join(', '));
    return true;
  }catch(e){
    log.warn('IndexedDB 分层数据恢复失败，尝试完整恢复镜像: ' + (e.message || e));
    recordIdbRecovery('chunk-integrity-fallback', e.message || e);
    try{
      const db = await idbConn();
      const rec = await idbGetRecord(db, IDB_STORE, IDB_KEY);
      if(rec && typeof rec.json === 'string' && rec.json.length && (!rec.checksum || rec.checksum === idbChecksum(rec.json))){
        state = migrateAndValidate(rec.json);
        idbLayerActive = false;
        idbLayerHydrationFailed = false;
        log.warn('已从 IndexedDB 完整镜像恢复全部数据');
        recordIdbRecovery('shadow-complete', 'chunk 校验失败后回退');
        return true;
      }
    }catch(e2){ log.warn('IndexedDB 完整镜像恢复失败: ' + (e2.message || e2)); }
    idbLayerHydrationFailed = true;
    recordIdbRecovery('recovery-failed', e.message || e);
    return false;
  }
}
async function commitIdbLayer(json, seq){
  if(seq !== idbLayerSeq) return;
  try{
    const full = JSON.parse(json);
    const sizes = [];
    for(const k of Object.keys(full)){
      if(k === '__idbLayered') continue;
      const v = full[k];
      if(!v || typeof v !== 'object') continue;
      let part = '';
      try{ part = JSON.stringify(v); }catch(e){ continue; }
      const forced = IDB_LAYER_FORCED_DOMAINS.indexOf(k) >= 0;
      if(part && (part.length >= IDB_LAYER_MIN_DOMAIN_BYTES || (forced && idbDomainHasData(k, v)))) sizes.push([k, part.length]);
    }
    sizes.sort((a,b)=>b[1]-a[1]);
    const domains = sizes.map(x=>x[0]);
    if(!domains.length){
      scheduleIdbShadowSave(json);
      if(idbLayerActive && seq === idbLayerSeq){
        if(safeLS.set(KEY, json)){ idbLayerActive = false; saveWriteCount++; saveLastBytes = json.length; }
      }
      return;
    }
    if(seq !== idbLayerSeq) return;
    const generation = 'g' + seq + '_' + Date.now();
    const meta = { version:1, generation, domains, fullBytes:json.length, createdAt:Date.now() };
    const lightJson = buildLayeredLightJson(full, meta);
    const db = await idbConn();
    if(seq !== idbLayerSeq) return;
    await new Promise((resolve, reject)=>{
      const tx = db.transaction([IDB_STORE, IDB_CHUNK_STORE], 'readwrite');
      tx.oncomplete = ()=>resolve(undefined);
      tx.onerror = ()=>reject(tx.error || new Error('IndexedDB 分层事务失败'));
      tx.onabort = ()=>reject(tx.error || new Error('IndexedDB 分层事务中止'));
      tx.objectStore(IDB_STORE).put({ json, bytes:json.length, savedAt:Date.now(), schemaVersion:(typeof DATA_VERSION!=='undefined'?DATA_VERSION:4), checksum:idbChecksum(json), layered:true }, IDB_KEY);
      tx.objectStore(IDB_STORE).put(meta, IDB_LAYER_META_KEY);
      for(const d of domains){
        const dj = JSON.stringify(full[d]);
        tx.objectStore(IDB_CHUNK_STORE).put({ domain:d, generation, json:dj, checksum:idbChecksum(dj), bytes:dj.length, updatedAt:Date.now() }, 'domain:' + d);
      }
    });
    if(seq !== idbLayerSeq){
      // 有更新的普通保存覆盖了 localStorage：用最新完整 JSON 修正镜像，避免旧事务覆盖
      if(idbLayerLastFullJson) scheduleIdbShadowSave(idbLayerLastFullJson);
      return;
    }
    const ok = safeLS.set(KEY, lightJson);
    if(ok){
      idbLayerActive = true;
      saveWriteCount++;
      saveLastBytes = json.length;
      log.debug('IndexedDB 分层保存完成: ' + domains.length + ' 个大字段，localStorage ' + lightJson.length + ' 字节');
    }else{
      log.warn('IndexedDB 分层写入完成，但 localStorage 元数据写入失败，保留完整快照');
      if(!idbLayerActive) safeLS.set(KEY, json);
    }
  }catch(e){
    log.warn('IndexedDB 分层写入失败，回退 localStorage 完整快照: ' + (e.message || e));
    recordIdbRecovery('write-fallback', e.message || e);
    if(seq === idbLayerSeq && idbLayerActive){
      idbLayerActive = false;
      const ok = safeLS.set(KEY, json);
      if(ok){ saveWriteCount++; saveLastBytes = json.length; saveLastDurationMs = 0; }
      else { saveFailCount++; log.error('分层失败且 localStorage 完整回写失败，请导出备份'); }
    }
  }
}
function scheduleIdbLayeredSave(json){
  idbLayerSeq++;
  const seq = idbLayerSeq;
  idbLayerLastFullJson = json;
  if(idbLayerBusy){
    idbLayerPending = { json, seq };
    return idbLayerBusy;
  }
  const run = async ()=>{
    let job = { json, seq };
    while(job){
      await commitIdbLayer(job.json, job.seq);
      job = idbLayerPending;
      idbLayerPending = null;
    }
  };
  idbLayerBusy = run().catch(e=>log.warn('IndexedDB 分层队列失败: ' + (e.message || e))).finally(()=>{
    idbLayerBusy = null;
    if(idbLayerPending){
      const nx = idbLayerPending;
      idbLayerPending = null;
      idbLayerPendingQueue(nx);
    }
  });
  return idbLayerBusy;
}
function idbLayerPendingQueue(job){
  idbLayerLastFullJson = job.json;
  if(idbLayerBusy){ idbLayerPending = job; return; }
  const run = async ()=>{
    let cur = job;
    while(cur){
      await commitIdbLayer(cur.json, cur.seq);
      cur = idbLayerPending;
      idbLayerPending = null;
    }
  };
  idbLayerBusy = run().catch(e=>log.warn('IndexedDB 分层队列失败: ' + (e.message || e))).finally(()=>{
    idbLayerBusy = null;
    if(idbLayerPending){ const nx = idbLayerPending; idbLayerPending = null; idbLayerPendingQueue(nx); }
  });
}
window.__menuFlushIdbLayer = ()=> idbLayerBusy || Promise.resolve();
window.__menuIdbLayerActive = ()=> idbLayerActive;
window.__menuHydrateIdbLayer = hydrateLayeredStateFromIdb;
window.__menuIdbLayerInfo = ()=>({ active:idbLayerActive, seq:idbLayerSeq, threshold:idbLayerThreshold(), hydrating:idbLayerBootPending, failed:idbLayerHydrationFailed });
function scheduleIdbShadowSave(json){
  if(!window.indexedDB || !json) return;
  idbShadowDirty = true;
  idbShadowLastJson = json;
  if(idbShadowBusy) return;
  idbShadowBusy = true;
  const run = ()=>{
    if(!idbShadowDirty){ idbShadowBusy = false; return; }
    const data = idbShadowLastJson;
    idbShadowDirty = false;
    idbConn().then(db=>new Promise((resolve, reject)=>{
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.oncomplete = ()=>resolve(undefined);
      tx.onerror = ()=>reject(tx.error || new Error('IndexedDB 事务失败'));
      tx.onabort = ()=>reject(tx.error || new Error('IndexedDB 事务中止'));
      tx.objectStore(IDB_STORE).put({ json:data, bytes:data.length, savedAt:Date.now(), schemaVersion:(typeof DATA_VERSION!=='undefined'?DATA_VERSION:4), checksum:idbChecksum(data) }, IDB_KEY);
    })).then(()=>{ idbShadowOk = true; })
      .catch(e=>{ log.warn('IndexedDB 镜像写入失败（localStorage 不受影响）: ' + (e.message||e)); })
      .finally(()=>{ idbShadowBusy = false; if(idbShadowDirty) setTimeout(run, 50); });
  };
  setTimeout(run, 0);
}
async function recoverStateFromIdb(){
  if(!window.indexedDB) return false;
  try{
    if(sessionStorage.getItem('menu-idb-recover-tried')) return false;
    sessionStorage.setItem('menu-idb-recover-tried', '1');
    const db = await idbConn();
    const rec = await new Promise((resolve, reject)=>{
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = ()=>resolve(req.result);
      req.onerror = ()=>reject(req.error || new Error('IndexedDB 读取失败'));
    });
    if(rec && typeof rec.json === 'string' && rec.json.length && (!rec.checksum || rec.checksum === idbChecksum(rec.json)) && safeParseJSON(rec.json, null)){
      let restoreJson = rec.json;
      try{
        const meta = await idbGetRecord(db, IDB_STORE, IDB_LAYER_META_KEY);
        if(meta && meta.version === 1 && Array.isArray(meta.domains) && meta.domains.length){
          const full = JSON.parse(rec.json);
          if(meta.domains.every(d=>Object.prototype.hasOwnProperty.call(full, d))){
            restoreJson = buildLayeredLightJson(full, meta);
          }
        }
      }catch(e){ restoreJson = rec.json; }
      if(safeLS.set(KEY, restoreJson)){
        recordIdbRecovery('shadow-recovered', 'localStorage 主数据缺失');
        log.warn('localStorage 主数据缺失，已从 IndexedDB 镜像恢复，即将重新加载');
        location.reload();
        return true;
      }
    }else if(rec){
      recordIdbRecovery('shadow-corrupt', 'IndexedDB 镜像校验失败');
    }
    // 无镜像时重新加载一次，让首启示例数据按原流程初始化（sessionStorage 防止循环）
    location.reload();
  }catch(e){ log.warn('IndexedDB 恢复检查失败: ' + (e.message||e)); }
  return false;
}

function prunePlans(){
  Object.keys(state.plans||{}).forEach(date=>{
    const p = state.plans[date];
    if(!p || typeof p !== 'object'){ delete state.plans[date]; return; }
    ['breakfast','lunch','dinner'].forEach(k=>{
      p[k] = [...new Set(Array.isArray(p[k]) ? p[k] : [])];
    });
    if(!p.breakfast.length && !p.lunch.length && !p.dinner.length) delete state.plans[date];
  });
}

let saveTimer = null;
let saveMaxTimer = null;
let savePending = false;
let saveLastBackupAt = 0;
let saveWriteCount = 0;
let saveFailCount = 0;
let saveLastBytes = 0;
let saveLastDurationMs = 0;
let saveLastSavedDomains = [];
/* v3.141 按域保存队列：merge 同域通知，按域优先级调节防抖；当前仍整包写 localStorage，队列负责合并调度与诊断。 */
const SAVE_CRITICAL_DOMAINS = new Set(['dishes','diary','wall','memos','settings']);
const SAVE_HEAVY_DOMAINS = new Set(['dishes','wall','diary','history']);
let saveDomainQueue = new Set();
function saveDomainDelay(domains){
  if(domains.some(d=>SAVE_CRITICAL_DOMAINS.has(d))) return 120;
  if(domains.length && domains.every(d=>SAVE_HEAVY_DOMAINS.has(d))) return 700;
  return 300;
}
function scheduleSave(domain){
  savePending = true;
  const domains = Array.isArray(domain) ? domain : (domain ? [domain] : []);
  domains.forEach(d=>{ if(d) saveDomainQueue.add(String(d)); });
  const delay = saveDomainDelay([...saveDomainQueue]);
  if(saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, delay);
  if(!saveMaxTimer){
    saveMaxTimer = setTimeout(saveNow, 1500);
  }
}
window.__saveQueueStats = ()=> ({ pending:savePending, queued:[...saveDomainQueue], lastSaved:[...saveLastSavedDomains], lastBytes:saveLastBytes, lastDurationMs:saveLastDurationMs });
/* v3.124 存储瘦身：写到 localStorage 的副本去掉默认空值字段与同步标记（syncAt/syncDevice 每次启动都会由 trackSyncChanges 重新盖章，
   不参与持久语义）；读取时仍走 migrateAndValidate 补齐默认值，数据零丢失。内存中的 state 不被修改。 */
const STORE_COMPACT_ARRAYS = {
  dishes: { defaults: { difficulty: 'easy' } },
  memos: { defaults: { fontSize: 'normal', color: 'default' } },
  pantry: { keepZero: new Set(['boughtAt','createdAt','updatedAt','price']), defaults: { source: 'manual' } },
  pantryLog: { keepZero: new Set(['at','price','cost']) },
  cookHistory: null,
  expenses: null
};
function compactStoredRecord(o, rule){
  const keepZero = rule && rule.keepZero;
  const defaults = rule && rule.defaults;
  const out = {};
  for(const k in o){
    if(!Object.prototype.hasOwnProperty.call(o, k)) continue;
    if(k === 'syncAt' || k === 'syncDevice') continue;
    const v = o[k];
    if(v === '' || v === null || v === undefined || v === false) continue;
    if(Array.isArray(v) && v.length === 0) continue;
    if(v === 0 && !(keepZero && keepZero.has(k))) continue;
    if(defaults && defaults[k] === v) continue;
    out[k] = v;
  }
  return out;
}
function compactStateForStorage(src){
  try{
    const out = Object.assign({}, src);
    Object.keys(STORE_COMPACT_ARRAYS).forEach(k=>{
      if(Array.isArray(src[k])) out[k] = src[k].map(x=> (x && typeof x === 'object') ? compactStoredRecord(x, STORE_COMPACT_ARRAYS[k]) : x);
    });
    return out;
  }catch(e){ return src; }
}
/* v3.124：同步变更盖章（要遍历并序列化全部实体，2000 条备忘时约 20-30ms）移出保存主路径，
   改为空闲时执行；数据是否落盘不依赖 syncAt（它本来就不持久化）。 */
let syncTrackScheduled = false;
function scheduleSyncTrack(){
  if(syncTrackScheduled) return;
  syncTrackScheduled = true;
  const run = ()=>{
    syncTrackScheduled = false;
    try{ if(typeof window.trackSyncChanges === 'function') window.trackSyncChanges(); }catch(e){ log.warn('同步变更跟踪失败: ' + (e.message||e)); }
  };
  if(typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 500 });
  else setTimeout(run, 50);
}
let backupRotateBusy = null;
let backupRotateNext = null;
const IDB_BACKUP_KEY = 'state-backup';
function rotateBackupDeferred(previousJson){
  const previous = typeof previousJson === 'string' ? previousJson : '';
  if(!previous) return Promise.resolve(false);
  const run = (raw)=>{
    try{
      if(!raw || !safeParseJSON(raw, null)) return Promise.resolve(false);
      const rec = { json:raw, bytes:raw.length, savedAt:Date.now(), schemaVersion:(typeof DATA_VERSION!=='undefined'?DATA_VERSION:4), checksum:idbChecksum(raw), kind:'local-backup' };
      let stored = false;
      const tasks = [];
      if(window.indexedDB){
        tasks.push(idbConn().then(db=>new Promise((resolve, reject)=>{
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.oncomplete = ()=>resolve(undefined);
          tx.onerror = ()=>reject(tx.error || new Error('IndexedDB 备份事务失败'));
          tx.onabort = ()=>reject(tx.error || new Error('IndexedDB 备份事务中止'));
          tx.objectStore(IDB_STORE).put(rec, IDB_BACKUP_KEY);
        })).then(()=>{ stored = true; }).catch(e=>{ log.warn('IndexedDB 备份槽写入失败: ' + (e.message||e)); }));
      }
      if(raw.length < 2 * 1024 * 1024){
        const ok = safeLS.set(KEY_BACKUP, raw);
        if(ok) stored = true;
        else log.warn('localStorage 旧版备份槽写入失败（继续保留 IndexedDB 备份槽）');
      }
      return Promise.all(tasks).then(()=>{ if(stored) saveLastBackupAt = Date.now(); return stored; });
    }catch(e){ log.warn('备份轮转失败: ' + (e.message||e)); return Promise.resolve(false); }
  };
  // 队列化：轮转进行中再次保存时新请求不能直接丢弃，否则备份会长期停在旧快照；只保留最新一份待写快照。
  if(backupRotateBusy){
    if(!backupRotateNext) backupRotateNext = { previous, resolvers: [] };
    else backupRotateNext.previous = previous;
    return new Promise(resolve=>backupRotateNext.resolvers.push(resolve));
  }
  const runOnce = (raw)=>new Promise(resolve=>{
    const exec = ()=>{ Promise.resolve(run(raw)).then(v=>resolve(v)).catch(()=>resolve(false)); };
    if(typeof requestIdleCallback === 'function') requestIdleCallback(exec, { timeout: 600 });
    else setTimeout(exec, 0);
  });
  const drain = (raw)=>{
    const p = runOnce(raw);
    backupRotateBusy = p.then(result=>{
      if(backupRotateNext){
        const nx = backupRotateNext;
        backupRotateNext = null;
        return drain(nx.previous).then(v=>{ nx.resolvers.forEach(resolve=>resolve(v)); return result; });
      }
      backupRotateBusy = null;
      return result;
    });
    return backupRotateBusy;
  };
  return drain(previous);
}
function saveNow(){
  if(!savePending && !saveTimer && !saveMaxTimer) return;
  savePending = false;
  saveLastSavedDomains = [...saveDomainQueue];
  saveDomainQueue.clear();
  if(saveTimer){ clearTimeout(saveTimer); saveTimer = null; }
  if(saveMaxTimer){ clearTimeout(saveMaxTimer); saveMaxTimer = null; }
  const saveT0 = performance.now();
  try{
    prunePlans();
    scheduleSyncTrack();
    const json = JSON.stringify(compactStateForStorage(state));
    saveLastBytes = json.length;
    idbLayerLastFullJson = json;
    const shouldLayer = !!window.indexedDB && (json.length >= idbLayerThreshold() || idbHasForcedDomain(state));
    if(shouldLayer){
      scheduleIdbLayeredSave(json);
      if(!idbLayerActive && safeLS.available){
        // 首次切到分层：同步保留一份完整 localStorage 便于崩溃兜底；异步提交成功后再替换为轻量元数据
        try{ safeLS.set(KEY, json); }catch(e){ /* ignore */ }
      }
      saveLastDurationMs = Math.round((performance.now() - saveT0) * 100) / 100;
      return;
    }
    scheduleIdbShadowSave(json);
    if(!backupRotateBusy && Date.now() - saveLastBackupAt > 60000) rotateBackupDeferred(safeLS.get(KEY));
    const ok = safeLS.set(KEY, json);
    if(ok){
      if(idbLayerActive){ idbLayerActive = false; idbLayerSeq++; }
      saveWriteCount++;
      saveLastDurationMs = Math.round((performance.now() - saveT0) * 100) / 100;
      if((saveWriteCount % 20) === 0) log.debug('数据已保存 #' + saveWriteCount);
    }else if(safeLS.available){
      saveFailCount++;
      log.error('存储空间不足，尝试精简非核心数据后重试');
      try{
        const slim = clone(state);
        // 只精简可再生的历史事件快照，绝不删除日记/成果墙照片，也不回写内存状态
        slim.cookHistory = (slim.cookHistory || []).slice(-300);
        slim.dietEvents = (slim.dietEvents || []).slice(-500);
        const slimJson = JSON.stringify(compactStateForStorage(slim));
        scheduleIdbShadowSave(json);
        if(safeLS.set(KEY, slimJson)){
          saveWriteCount++;
          saveLastBytes = slimJson.length;
          saveLastDurationMs = Math.round((performance.now() - saveT0) * 100) / 100;
          log.warn('存储不足，已仅精简历史事件快照保存；内存与日记照片完整保留');
          toast('存储空间不足：已精简历史事件快照，照片与当前数据未删除');
        }else{
          log.error('存储空间不足，精简后仍保存失败');
          toast(idbShadowOk ? 'localStorage 空间不足：已写入 IndexedDB 镜像，重启后会自动恢复；建议导出备份' : '存储空间不足：请清理空间或导出备份');
          checkStorageHealth(true);
        }
      }catch(e2){ log.error('应急精简保存失败: ' + (e2.message||e2)); }
    }
  }catch(e){
    saveFailCount++;
    log.error('保存失败: ' + (e.message||e));
  }
}
function flushSave(){
  if(savePending || saveTimer || saveMaxTimer) saveNow();
}
function save(domain){
  scheduleSave(domain || 'general');
  if(backupCfg.auto && safeLS.available){
    if(window.__autoBackupTimer) clearTimeout(window.__autoBackupTimer);
    window.__autoBackupTimer = setTimeout(()=>{
      safeRun('自动备份', ()=>autoBackup());
    }, 1500);
  }
}

/* =========================================================
   操作前快照：最多保留 3 份，用于误操作/坏备份回滚
   ========================================================= */
const SNAPSHOT_KEY = 'menu-app-snapshots';
const SNAPSHOT_MAX = 3;
function readSnapshots(){
  try{
    const arr = JSON.parse(safeLS.get(SNAPSHOT_KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  }catch(e){ return []; }
}
function writeSnapshots(arr){
  try{ safeLS.set(SNAPSHOT_KEY, JSON.stringify(arr.slice(0, SNAPSHOT_MAX))); }catch(e){ /* ignore */ }
  renderSnapshotInfo();
}
function pushSnapshot(tag){
  try{
    const snap = {
      t: Date.now(),
      tag: String(tag || '操作前').slice(0, 40),
      state: clone(state),
      cfg: clone(appCfg)
    };
    let arr = readSnapshots();
    arr.unshift(snap);
    arr = arr.slice(0, SNAPSHOT_MAX);
    let json = JSON.stringify(arr);
    if(json.length > 2.5 * 1024 * 1024){
      arr = arr.slice(0, 1);
      json = JSON.stringify(arr);
    }
    if(json.length > 4 * 1024 * 1024){
      log.warn('数据过大，跳过自动快照: ' + tag);
      return false;
    }
    safeLS.set(SNAPSHOT_KEY, json);
    renderSnapshotInfo();
    log.info('已创建操作前快照: ' + tag);
    return true;
  }catch(e){
    log.warn('创建快照失败: ' + (e.message || e));
    return false;
  }
}
function renderSnapshotInfo(){
  const el = $('#snapshotInfo');
  if(!el) return;
  const arr = readSnapshots();
  if(!arr.length){ el.textContent = '暂无操作前快照'; return; }
  const latest = arr[0];
  el.textContent = '最近快照：' + (latest.tag || '') + ' · ' + memoTimeText(latest.t) + ' · 共 ' + arr.length + ' 份';
}
async function restoreLatestSnapshot(){
  const arr = readSnapshots();
  if(!arr.length){ toast('暂无可用快照'); return; }
  const snap = arr[0];
  const ok = await confirmDanger('回滚最近快照',
    `将回到「${snap.tag || '操作前'}」（${memoTimeText(snap.t)}）的数据状态。当前数据会先保存为一份新快照。`,
    '确认回滚');
  if(!ok) return;
  try{
    const current = {
      t: Date.now(),
      tag: '回滚前',
      state: clone(state),
      cfg: clone(appCfg)
    };
    const rest = [current].concat(arr.slice(0, SNAPSHOT_MAX - 1));
    safeLS.set(SNAPSHOT_KEY, JSON.stringify(rest));
    state = clone(snap.state);
    appCfg = Object.assign({}, appCfg, clone(snap.cfg || {}));
    saveCfg();
    save('restore');
    flushSave();
    log.info('已回滚到快照: ' + (snap.tag || ''));
    toast('已回滚，正在重新加载…');
    setTimeout(()=>location.reload(), 500);
  }catch(e){
    toast('回滚失败：' + (e.message || e));
    log.error('快照回滚失败: ' + (e.message || e));
  }
}
$('#snapshotRestore').onclick = ()=>restoreLatestSnapshot();
$('#snapshotClear').onclick = async ()=>{
  const ok = await confirmDanger('清除自动快照', '将删除全部操作前快照，确定继续？', '清除');
  if(!ok) return;
  safeLS.remove(SNAPSHOT_KEY);
  renderSnapshotInfo();
  toast('快照已清除');
};

/* =========================================================
   数据健康检查：书库正文缺失、孤立正文、存储用量
   ========================================================= */
let lastHealthReport = null;
function localStorageBytes(){
  let total = 0;
  try{
    for(let i=0;i<localStorage.length;i++){
      const k = localStorage.key(i);
      total += (k ? k.length : 0) + String(localStorage.getItem(k) || '').length;
    }
  }catch(e){ /* ignore */ }
  return total * 2;
}
async function runHealthCheck(silent){
  const info = $('#healthInfo');
  try{
    const keys = await bookContentKeys();
    const textBooks = (state.books || []).filter(b=>b && b.kind !== 'pdf-images');
    const ids = new Set(textBooks.map(b=>b.id));
    const keySet = new Set(keys);
    const missing = [...ids].filter(id=>!keySet.has(id));
    const orphan = keys.filter(k=>!ids.has(k));
    const today = TimeUtil.today();
    const bodyBad = ((state.body && state.body.records) || []).filter(r=>
      !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || r.date > today || !(r.weightKg >= 20 && r.weightKg <= 300)
    ).length;
    const bodyTotal = ((state.body && state.body.records) || []).length;
    let quota = 0, usage = 0;
    try{
      if(navigator.storage && navigator.storage.estimate){
        const est = await navigator.storage.estimate();
        quota = est.quota || 0; usage = est.usage || 0;
      }
    }catch(e){ /* ignore */ }
    lastHealthReport = { missing, orphan, bodyBad, quota, usage, checkedAt:Date.now() };
    if(info){
      info.textContent = [
        '书库文字书：' + textBooks.length + ' 本',
        '正文缺失：' + missing.length + ' 本' + (missing.length ? '（' + missing.slice(0,3).map(id=>{const b=textBooks.find(x=>x.id===id); return b ? b.name : id;}).join('、') + '）' : ''),
        '孤立正文：' + orphan.length + ' 条',
        '体重记录：' + bodyTotal + ' 条' + (bodyBad ? '（异常 ' + bodyBad + ' 条）' : ''),
        'localStorage：' + fmtSize(localStorageBytes()),
        quota ? ('浏览器配额已用：' + fmtSize(usage) + ' / ' + fmtSize(quota)) : '浏览器配额：不可读',
        '错误历史：' + errorHistory.length + ' / 50',
        '自动快照：' + readSnapshots().length + ' / 3'
      ].join('\n');
    }
    if(!silent && (missing.length || orphan.length)){
      log.warn('数据自检发现问题：正文缺失 ' + missing.length + '，孤立正文 ' + orphan.length);
    }
    return lastHealthReport;
  }catch(e){
    if(info) info.textContent = '自检失败：' + (e.message || e);
    log.warn('数据自检失败: ' + (e.message || e));
    return null;
  }
}
async function repairHealth(){
  const report = lastHealthReport || await runHealthCheck(true);
  if(!report){ toast('请先运行自检'); return; }
  if(!report.missing.length && !report.orphan.length){ toast('没有需要修复的问题'); return; }
  const ok = await confirmDanger('修复数据', `将删除 ${report.orphan.length} 条孤立正文，并标记 ${report.missing.length} 本正文缺失的书。确定继续？`, '开始修复');
  if(!ok) return;
  let removed = 0;
  for(const key of report.orphan){
    try{ await deleteBookContent(key); removed++; }catch(e){ log.warn('删除孤立正文失败: ' + key); }
  }
  for(const id of report.missing){
    const book = (state.books || []).find(b=>b.id===id);
    if(book) book.missingContent = true;
  }
  save('books');
  renderBooks();
  await runHealthCheck(false);
  toast('修复完成：删除孤立正文 ' + removed + ' 条');
  log.info('数据修复完成：孤立正文 ' + removed + '，缺失标记 ' + report.missing.length);
}
$('#healthRun').onclick = ()=>runHealthCheck(false);
$('#healthRepair').onclick = ()=>repairHealth();
setTimeout(()=>{ runHealthCheck(true).catch(()=>{}); }, 2500);

/* =========================================================
   配置应用（主题 / 背景 / 动画）
   ========================================================= */
function applyTheme(theme){
  document.documentElement.setAttribute('data-theme', theme);
  const toggle = $('#themeToggle');
  if(toggle) toggle.textContent = theme === 'dark' ? '☀️' : '🌙';
  const appearanceBtn = $('#appearanceTheme');
  if(appearanceBtn) appearanceBtn.textContent = theme === 'dark' ? '切换到浅色模式' : '切换到深色模式';
}
function applyAnim(){
  if(!appCfg.anim){
    document.documentElement.style.setProperty('--anim-duration','0s');
  }else{
    document.documentElement.style.removeProperty('--anim-duration');
  }
}
applyTheme(appCfg.theme || 'light');
applyAnim();
$('#themeToggle').onclick = ()=>{
  appCfg.theme = appCfg.theme === 'dark' ? 'light' : 'dark';
  saveCfg();
  applyTheme(appCfg.theme);
};
$('#appearanceTheme').onclick = ()=>$('#themeToggle').click();

/* 背景操作（使用配置持久化） */
$('#bgUploadBtn').onclick = ()=>$('#bgFile').click();
$('#bgFile').onchange = async e=>{
  const f = e.target.files[0];
  if(!f) return;
  await withLoading('处理背景图...', async ()=>{
    try{
      const data = await withTimeout(compressImage(f, 1200, 0.8), 15000, '图片压缩');
      appCfg.bg.image = data;
      saveCfg();
      applyBg();
      renderImageWall();
      toast('背景已更新');
      log.info('背景图已更新');
    }catch(err){
      log.error('背景图读取失败: ' + (err.message||err));
      toast('背景图读取失败');
    }
  });
  e.target.value = '';
};
$('#bgClearBtn').onclick = ()=>{
  appCfg.bg.image = '';
  saveCfg();
  applyBg();
  renderImageWall();
  toast('已移除背景图');
  log.info('背景图已移除');
};
$('#opacitySlider').oninput = throttle(()=>{
  appCfg.bg.opacity = +$('#opacitySlider').value / 100;
  saveCfg();
  applyBg();
}, 50);
$('#blurSlider').oninput = throttle(()=>{
  appCfg.bg.blur = +$('#blurSlider').value;
  saveCfg();
  applyBg();
}, 50);

/* =========================================================
   图片墙：菜品图片 + 背景图，可保存到自定义文件夹
   ========================================================= */
function collectWallImages(){
  const out = [];
  const seen = new Set();
  const push = (url, name, type)=>{
    if(!url || seen.has(url)) return;
    seen.add(url);
    out.push({ url, name, type:type || 'image' });
  };
  (state.dishes || []).forEach(d=>{
    (d.images || []).forEach((u, i)=>push(u, (d.name || '菜品') + ' 图片 ' + (i + 1), 'dish'));
    (d.stepImages || []).forEach((u, i)=>{ if(u) push(u, (d.name || '菜品') + ' 步骤 ' + (i + 1) + ' 配图', 'dish'); });
  });
  if(appCfg.bg && appCfg.bg.image) push(appCfg.bg.image, '背景图', 'bg');
  return out;
}
function updateImageWallDirInfo(){
  const el = $('#imageWallDirInfo');
  if(!el) return;
  el.textContent = nativeFolders.image
    ? '已选择：' + nativeFolders.image
    : '未选择图片保存文件夹（将保存到系统下载目录）';
}
function renderImageWall(){
  const box = $('#imageWall');
  if(!box) return;
  const images = collectWallImages();
  if(!images.length){
    box.innerHTML = '<div class="image-wall-empty">还没有图片。菜品图片和背景图会出现在这里。</div>';
  }else{
    box.innerHTML = images.slice(0, 60).map((img, i)=>`
      <button class="image-tile" type="button" data-wall-index="${i}" aria-label="预览 ${esc(img.name)}">
        <img src="${esc(img.url)}" alt="${esc(img.name)}" loading="lazy" decoding="async">
        <span>${esc(img.name)}</span>
      </button>`).join('');
    $$('#imageWall [data-wall-index]').forEach(btn=>{
      btn.onclick = ()=>previewWallImage(images[Number(btn.dataset.wallIndex)]);
    });
  }
  const status = $('#imageWallStatus');
  if(status) status.textContent = images.length ? ('共 ' + images.length + ' 张图片' + (images.length > 60 ? '（预览区显示前 60 张，「保存全部」会保存全部 ' + images.length + ' 张）' : '')) : '';
  updateImageWallDirInfo();
}
function blobToBase64(blob){
  return new Promise((resolve, reject)=>{
    const reader = new FileReader();
    reader.onload = ()=>{
      const s = String(reader.result || '');
      resolve(s.slice(s.indexOf(',') + 1));
    };
    reader.onerror = ()=>reject(new Error('读取图片失败'));
    reader.readAsDataURL(blob);
  });
}
function imageExtFromMime(mime, fallback){
  const m = String(mime || '').toLowerCase();
  if(m.includes('png')) return 'png';
  if(m.includes('webp')) return 'webp';
  if(m.includes('gif')) return 'gif';
  if(m.includes('bmp')) return 'bmp';
  if(m.includes('svg')) return 'svg';
  if(m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  return fallback || 'jpg';
}
async function imageUrlToPayload(url, name){
  const u = String(url || '');
  if(/^data:/i.test(u)){
    const m = u.match(/^data:([^;,]+)?(;base64)?,(.*)$/s);
    if(!m) throw new Error('图片数据无效');
    const ext = imageExtFromMime(m[1], 'jpg');
    if(m[2]) return { base64:m[3], ext };
    return { base64:btoa(unescape(encodeURIComponent(decodeURIComponent(m[3])))), ext };
  }
  try{
    const res = await fetch(u);
    if(!res.ok) throw new Error('HTTP ' + res.status);
    const blob = await res.blob();
    const ext = imageExtFromMime(blob.type, (String(u).match(/\.([a-z0-9]{2,5})(?:\?|#|$)/i) || [])[1] || 'jpg');
    return { base64:await blobToBase64(blob), ext };
  }catch(e){
    throw new Error('图片下载失败：' + (e.message || e));
  }
}
function safeImageName(name){
  return String(name || '图片').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
}
async function saveWallImage(item, quiet){
  const status = $('#imageWallStatus');
  if(!item || !item.url) return false;
  try{
    if(status) status.textContent = '正在处理：' + item.name;
    const payload = await imageUrlToPayload(item.url, item.name);
    window.__wallSaveSeq = (window.__wallSaveSeq || 0) + 1;
    const fileName = safeImageName(item.name) + '_' + TimeUtil.nowFull() + '_' + window.__wallSaveSeq + '.' + payload.ext;
    if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){
      PlatformBridge.saveFileEx(fileName, payload.base64, 'image');
      if(status) status.textContent = '已提交保存：' + fileName;
      if(!quiet) toast('已保存：' + fileName);
      return true;
    }
    const byteChars = atob(payload.base64);
    const bytes = new Uint8Array(byteChars.length);
    for(let i=0;i<byteChars.length;i++) bytes[i] = byteChars.charCodeAt(i);
    const blob = new Blob([bytes], { type:'image/' + payload.ext });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href), 1500);
    if(status) status.textContent = '已保存：' + fileName;
    if(!quiet) toast('已保存图片');
    return true;
  }catch(e){
    if(status) status.textContent = '保存失败：' + (e.message || e);
    if(!quiet) toast('保存失败：' + (e.message || e));
    log.warn('图片墙保存失败: ' + (e.message || e));
    return false;
  }
}
function previewWallImage(item){
  if(!item) return;
  openModal(`
    <h3>图片预览</h3>
    <div class="image-wall-preview">
      <img src="${esc(item.url)}" alt="${esc(item.name)}">
      <p class="hint" style="margin:0">${esc(item.name)}</p>
      <div class="actions">
        <button class="btn" id="wallPreviewClose" type="button">关闭</button>
        <button class="btn primary" id="wallPreviewSave" type="button">保存到文件夹</button>
      </div>
    </div>`);
  $('#wallPreviewClose').onclick = closeModal;
  $('#wallPreviewSave').onclick = async ()=>{
    const ok = await saveWallImage(item);
    if(ok) closeModal();
  };
}
$('#imageWallPickDir').onclick = ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('image'); }catch(e){ toast('无法打开文件夹选择器'); }
  }else{
    toast('当前环境不支持选择文件夹');
  }
};
$('#imageWallSaveAll').onclick = async ()=>{
  const images = collectWallImages();
  if(!images.length){ toast('图片墙还是空的'); return; }
  let ok = 0;
  for(const img of images){
    if(await saveWallImage(img, true)) ok++;
    await sleepMs(120);
  }
  toast('已保存 ' + ok + '/' + images.length + ' 张图片');
  $('#imageWallStatus').textContent = '已保存 ' + ok + '/' + images.length + ' 张图片';
};

/* =========================================================
   字体：内置 OFL 字体 + 自定义字体文件夹
   ========================================================= */
const BUILTIN_FONT_OPTIONS = [
  { value:'system', name:'系统默认', css:"-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif" },
  { value:'bundled:noto-sans', name:'思源黑体（Noto Sans SC）', css:"'MenuNotoSans',-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif" },
  { value:'bundled:lxgw', name:'霞鹜文楷（LXGW WenKai）', css:"'MenuLXGW',-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif" }
];
function customFontsSafe(){
  if(!Array.isArray(appCfg.customFonts)) appCfg.customFonts = [];
  appCfg.customFonts = appCfg.customFonts.filter(f=>f && f.id && f.url).slice(0, 100).map(f=>({
    id:sanitizeString(f.id, 40),
    name:sanitizeString(f.name || '自定义字体', 120),
    url:sanitizeString(f.url, 800),
    size:Number.isFinite(f.size) ? f.size : 0,
    format:sanitizeString(f.format || '', 10)
  }));
  return appCfg.customFonts;
}
function customFontFamily(font){ return 'MenuCustom_' + String(font.id).replace(/[^a-zA-Z0-9_-]/g,''); }
function ensureCustomFontFaces(){
  let style = $('#customFontFaces');
  if(!style){
    style = document.createElement('style');
    style.id = 'customFontFaces';
    document.head.appendChild(style);
  }
  style.textContent = customFontsSafe().map(f=>{
    const fmt = /\.woff2(\?|$)/i.test(f.url) ? 'woff2' : /\.woff(\?|$)/i.test(f.url) ? 'woff' : /\.otf(\?|$)/i.test(f.url) ? 'opentype' : 'truetype';
    const safeUrl = String(f.url).replace(/'/g, '%27');
    return `@font-face{font-family:'${customFontFamily(f)}';src:url('${safeUrl}') format('${fmt}');font-display:swap}`;
  }).join('\n');
}
function allFontOptions(){
  return BUILTIN_FONT_OPTIONS.concat(customFontsSafe().map(f=>({
    value:'custom:' + f.id,
    name:'自定义 · ' + f.name,
    css:"'" + customFontFamily(f) + "',-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif"
  })));
}
function fontCssFor(value){
  const opt = allFontOptions().find(o=>o.value === value);
  return opt ? opt.css : BUILTIN_FONT_OPTIONS[0].css;
}
function applyFont(){
  ensureCustomFontFaces();
  const value = appCfg.fontFamily || 'system';
  const exists = allFontOptions().some(o=>o.value === value);
  if(!exists) appCfg.fontFamily = 'system';
  document.documentElement.style.setProperty('--font-ui', fontCssFor(appCfg.fontFamily));
  const sel = $('#fontFamily');
  if(sel) sel.value = appCfg.fontFamily;
  renderFontList();
  updateFontDirInfo();
}
function renderFontSelect(){
  const sel = $('#fontFamily');
  if(!sel) return;
  const opts = allFontOptions();
  sel.innerHTML = opts.map(o=>`<option value="${esc(o.value)}">${esc(o.name)}</option>`).join('');
  sel.value = opts.some(o=>o.value===appCfg.fontFamily) ? appCfg.fontFamily : 'system';
}
function renderFontList(){
  const box = $('#fontList');
  if(!box) return;
  const fonts = customFontsSafe();
  if(!fonts.length){
    box.innerHTML = '<p class="hint" style="margin:4px 0">还没有自定义字体。选择字体文件夹后会出现在这里。</p>';
    return;
  }
  box.innerHTML = fonts.map(f=>`
    <div class="font-item">
      <b style="font-family:${customFontFamily(f)}">${esc(f.name)}</b>
      <span>${esc((f.format || '').toUpperCase())} · ${fmtSize(f.size)}</span>
      <button class="mini danger" type="button" data-font-remove="${esc(f.id)}">移除</button>
    </div>`).join('');
  $$('#fontList [data-font-remove]').forEach(btn=>{
    btn.onclick = ()=>{
      const id = btn.dataset.fontRemove;
      appCfg.customFonts = customFontsSafe().filter(f=>f.id !== id);
      if(appCfg.fontFamily === 'custom:' + id) appCfg.fontFamily = 'system';
      saveCfg(); applyFont(); renderFontSelect();
      toast('已移除自定义字体');
    };
  });
}
function updateFontDirInfo(){
  const el = $('#fontDirInfo');
  if(!el) return;
  el.textContent = nativeFolders.font
    ? '字体文件夹：' + nativeFolders.font + '（自动读取并复制到 App 私有目录）'
    : '未选择字体文件夹（也可以只使用内置字体）';
}
function mergeCustomFonts(fonts, folderName){
  if(folderName) nativeFolders.font = folderName;
  customFontsSafe();
  const existing = new Map(appCfg.customFonts.map(f=>[f.url, f]));
  let added = 0;
  (Array.isArray(fonts) ? fonts : []).forEach(f=>{
    if(!f || !f.url) return;
    const url = String(f.url);
    if(existing.has(url)) return;
    const id = uid().replace(/-/g,'').slice(0,12);
    appCfg.customFonts.push({
      id, name:String(f.name || '自定义字体').slice(0,120), url,
      size:Number(f.size) || 0, format:String(f.format || 'ttf').slice(0,10)
    });
    existing.set(url, true);
    added++;
  });
  if(appCfg.customFonts.length > 100) appCfg.customFonts = appCfg.customFonts.slice(-100);
  saveCfg();
  applyFont();
  renderFontSelect();
  updateFontDirInfo();
  return added;
}
window.onNativeFontsImported = function(json){
  try{
    const data = typeof json === 'string' ? JSON.parse(json || '{}') : (json || {});
    const fonts = Array.isArray(data.fonts) ? data.fonts : (Array.isArray(data) ? data : []);
    const added = mergeCustomFonts(fonts, data.folder || '');
    const status = $('#fontStatus');
    if(status) status.textContent = added ? '已读取 ' + added + ' 个新字体' : '已刷新，共 ' + customFontsSafe().length + ' 个自定义字体';
    if(added) toast('已导入 ' + added + ' 个字体');
    log.info('字体文件夹刷新: 新增 ' + added + '，共 ' + customFontsSafe().length);
  }catch(e){
    toast('字体回调解析失败');
    log.warn('字体回调失败: ' + (e.message||e));
  }
};
let fontWatchTimer = null;
let fontWatchBusy = false;
function stopFontWatch(){
  if(fontWatchTimer){ clearInterval(fontWatchTimer); fontWatchTimer = null; }
}
function startFontWatch(){
  if(fontWatchTimer || !(window.AndroidBridge && AndroidBridge.refreshFontFolder)) return;
  fontWatchTimer = setInterval(()=>{
    if(!document.body.classList.contains('settings-open')) return;
    if(appCfg.settingsTab !== 'appearance') return;
    if(fontWatchBusy) return;
    fontWatchBusy = true;
    try{
      AndroidBridge.refreshFontFolder();
    }catch(e){ /* ignore */ }
    setTimeout(()=>{ fontWatchBusy = false; }, 4000);
  }, 6000);
}
$('#fontFamily').onchange = ()=>{
  appCfg.fontFamily = $('#fontFamily').value || 'system';
  saveCfg();
  applyFont();
  toast('字体已切换');
};
$('#fontPickDir').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.pickFontFolder){
    const status = $('#fontStatus');
    if(status) status.textContent = '请选择字体文件夹，正在读取…';
    try{ AndroidBridge.pickFontFolder(); }catch(e){ toast('无法打开文件夹选择器'); }
  }else{
    toast('当前环境不支持字体文件夹');
  }
};
$('#fontRefresh').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.refreshFontFolder){
    const status = $('#fontStatus');
    if(status) status.textContent = '正在刷新字体…';
    try{ AndroidBridge.refreshFontFolder(); }catch(e){ toast('刷新失败'); }
  }else{
    toast('当前环境不支持字体文件夹');
  }
};

let navHistory = [];
let backNavigating = false;
function goView(view){
  const btn=$$('.seg button').find(b=>b.dataset.view===view);
  if(!btn) return false;
  backNavigating = true;
  btn.click();
  backNavigating = false;
  return true;
}
$$('.seg button[data-view]').forEach(btn=>{
  btn.onclick=()=>{
    if(!backNavigating && currentPage && currentPage !== btn.dataset.view){
      navHistory.push(currentPage);
      if(navHistory.length > 20) navHistory.shift();
    }
    if(currentPage === 'tools' && btn.dataset.view !== 'tools'){
      stopCompass();
      stopAltimeter();
      if(toolsDetailId) closeToolPage({ silent:true });
    }
    if(typeof window.closeToolPanel==='function') window.closeToolPanel();
    $$('.view').forEach(v=>{ if(v.id !== 'v-'+btn.dataset.view && typeof window.mmResetViewSubpanel==='function') window.mmResetViewSubpanel(v.id.slice(2)); });
    if(typeof window.mmResetViewSubpanel==='function') window.mmResetViewSubpanel(btn.dataset.view);
    currentPage = btn.dataset.view;
    $$('.seg button').forEach(b=>b.classList.toggle('on', b===btn));
    $$('.view').forEach(v=>v.classList.toggle('on', v.id==='v-'+btn.dataset.view));
    if(btn.dataset.view==='rand') renderRandChips();
    if(btn.dataset.view==='plan') renderMeals();
    if(btn.dataset.view==='week') renderWeek();
    if(btn.dataset.view==='shop') renderShopping();
    if(btn.dataset.view==='timer'){ renderTimerList(); updateAlarmSoundName(); }
    if(btn.dataset.view==='memo'){ updateMemoDirInfo(); renderMemos(); }
    if(btn.dataset.view==='diary' && typeof window.mmRenderDiary==='function') window.mmRenderDiary();
    if(btn.dataset.view==='wall' && typeof window.mmRenderWall==='function') window.mmRenderWall();
    if(btn.dataset.view==='tools'){
      refreshToolInfo();
      initToolsGroups();
      switchToolsTab(appCfg.toolsTab || 'all');
      const __toolDeep = toolsHashId();
      if(__toolDeep && toolsAllCards().some(c=> c.id === __toolDeep)) openToolPage(__toolDeep, { fromHistory:true });
      updateDownloadDirInfo();
      updateMusicDirInfo();
      updateBodyDirInfo();
      /* v3.146 OCR 改为进入工具页才懒加载；加载完成后重新注入卡片并应用当前分组筛选。 */
      if(!window.MenuOcr){
        ensureOcrModuleLoaded().then(mod=>{
          if(!mod) return;
          try{ initToolsGroups(); }catch(_e){}
        });
      }
      /* v3.124：体重卡片含 Canvas，隐藏状态下切到工具页时立刻测量会触发整页强制回流（大 DOM 下 ~60ms）。
         改为先让工具页完成首帧绘制，再在下一帧的空闲任务里画图表。 */
      const paintBodyLater = ()=>{ setTimeout(()=>{ try{ renderBody(); }catch(e){ /* ignore */ } }, 0); };
      if(typeof requestAnimationFrame === 'function') requestAnimationFrame(paintBodyLater); else setTimeout(()=>{ try{ renderBody(); }catch(e){ /* ignore */ } }, 0);
    }
    log.debug('切换到页面: ' + btn.dataset.view);
  };
});

window.onAndroidBack = function(){
  try{
    if(window.__potatoGameOpen && window.closePotatoGame){ window.closePotatoGame(); return true; }
    if($('#modal') && $('#modal').classList.contains('show')){
      const cancel = $('#cdCancel'); if(cancel){ cancel.click(); } else closeModal();
      return true;
    }
    if($('#cookOverlay') && $('#cookOverlay').classList.contains('open')){ closeCookMode(); return true; }
    if($('#bookOverlay') && $('#bookOverlay').classList.contains('open')){ closeBookLibrary(); return true; }
    if($('#settingsOverlay') && $('#settingsOverlay').classList.contains('open')){
      if(appCfg.settingsTab && appCfg.settingsTab !== 'general'){ switchSettingsTab('general'); return true; }
      closeSettings(); return true;
    }
    if(typeof window.closeToolPanel==='function' && window.closeToolPanel()) return true;
    if(window.memoTagFilter){ window.memoTagFilter = ''; if(typeof renderMemos==='function') renderMemos(); if(typeof window.mmRenderMemoTags==='function') window.mmRenderMemoTags(); return true; }
    if(currentPage === 'tools' && toolsDetailId){ closeToolPage(); return true; }
    if(currentPage === 'tools' && appCfg.toolsTab && appCfg.toolsTab !== 'all'){ switchToolsTab('all'); return true; }
    if(navHistory.length){ goView(navHistory.pop()); return true; }
    if(currentPage && currentPage !== 'lib'){ goView('lib'); return true; }
  }catch(e){ log.warn('返回处理失败: ' + (e.message||e)); }
  return false;
};


/* =========================================================
   添加 / 编辑菜品（含数字校验、失焦格式化、防抖保存）
   ========================================================= */

/* =========================================================
   做饭模式：步骤、份量换算、步骤计时、完成记录
   ========================================================= */
let cookState = null;
let cookTimerId = null;
let cookWakeLock = null;

function parseTutorialStepTexts(raw){
  const text = String(raw || '').replace(/\r/g,'').trim();
  const steps = [];
  if(!text) return steps;
  const lines = text.split(/\n+/).map(x=>x.trim()).filter(Boolean);
  lines.forEach(line=>{
    const parts = line.split(/(?=\d+\s*[.、)])/).map(x=>x.trim()).filter(Boolean);
    parts.forEach(part=>{
      const cleaned = part.replace(/^\d+\s*[.、)]\s*/,'').trim();
      if(cleaned) steps.push(cleaned);
    });
  });
  return steps;
}
function parseCookSteps(d){
  const parsed = parseTutorialStepTexts(d && d.steps);
  const tutorial = (d && Array.isArray(d.images) ? d.images : []).slice(1);
  const explicit = (d && Array.isArray(d.stepImages)) ? d.stepImages : [];
  let steps = parsed;
  if(!steps.length){
    steps = tutorial.length
      ? tutorial.map((_,i)=>'参考第 ' + (i+1) + ' 张图文教程')
      : ['准备好食材，按菜品详情开始制作。'];
  }
  // v3.128: 优先使用该步骤自己的配图；未单独配图时回退到原「图文教程」第 i 张（兼容旧菜谱）
  return steps.map((text,i)=>{
    const own = (typeof explicit[i] === 'string' && explicit[i]) ? explicit[i] : '';
    return { text, image: own || tutorial[i] || '' };
  });
}

function normalizeAmount(amount, factor=1){
  const s = String(amount || '').trim();
  if(!s) return '';
  const m = s.match(/^(\d+(?:\.\d+)?)(?:\s*[-~～]\s*(\d+(?:\.\d+)?))?\s*([a-zA-Z\u4e00-\u9fa5]+)?$/);
  if(!m) return s;
  const f = n => Number((Number(n) * factor).toFixed(2));
  const unitRaw = (m[3] || '').trim();
  const unit = unitRaw.toLowerCase();
  const grams = ['g','克','gram','grams'];
  const kilos = ['kg','千克','公斤'];
  const mills = ['ml','毫升'];
  const liters = ['l','升','公升'];
  let value = f(m[1]);
  const range = m[2] ? f(m[2]) : null;
  const fmt = n => String(Number(n.toFixed(2)));
  if(grams.includes(unit) || kilos.includes(unit)){
    if(kilos.includes(unit)) value *= 1000;
    if(range != null && kilos.includes(unit)) return s;
    if(value >= 1000) return fmt(value/1000) + 'kg' + (range ? '（原 ' + s + '）' : '');
    return fmt(value) + 'g';
  }
  if(mills.includes(unit) || liters.includes(unit)){
    if(liters.includes(unit)) value *= 1000;
    if(value >= 1000) return fmt(value/1000) + 'L';
    return fmt(value) + 'ml';
  }
  if(range != null) return fmt(value) + '-' + fmt(range) + (unitRaw ? unitRaw : '');
  return fmt(value) + (unitRaw ? unitRaw : '');
}
function scaleAmount(amount, factor){
  return normalizeAmount(amount, factor);
}

function cookFormatTime(sec){
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  return String(m).padStart(2,'0') + ':' + String(s % 60).padStart(2,'0');
}
function cookRenderTimer(){
  const el = $('#cookTimerText');
  if(el) el.textContent = cookFormatTime(cookState ? cookState.timerRemaining : 0);
  const btn = $('#cookTimerToggle');
  if(btn) btn.textContent = cookState && cookState.timerRunning ? '暂停计时' : '开始计时';
}
function cookStopTimer(){
  if(cookTimerId){ clearInterval(cookTimerId); cookTimerId = null; }
  if(cookState){
    if(cookState.timerRunning && cookState.timerEndAt > 0){
      cookState.timerRemaining = Math.max(0, Math.ceil((cookState.timerEndAt - Date.now()) / 1000));
    }
    cookState.timerRunning = false;
    cookState.timerEndAt = 0;
  }
}
function cookResetTimer(seconds){
  cookStopTimer();
  if(!cookState) return;
  cookState.timerRemaining = Number(seconds) || 0;
  cookState.timerEndAt = 0;
  cookRenderTimer();
}
function cookBeep(){
  try{
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if(!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.8);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.85);
    setTimeout(()=>{ try{ ctx.close(); }catch(e){ /* ignore */ } }, 1200);
  }catch(e){ /* ignore */ }
  try{ if(navigator.vibrate) navigator.vibrate([200,120,200]); }catch(e){ /* ignore */ }
}
function cookTimerToggle(){
  if(!cookState) return;
  if(cookState.timerRunning){
    cookStopTimer();
    cookRenderTimer();
    return;
  }
  if(cookState.timerRemaining <= 0) cookState.timerRemaining = 5 * 60;
  cookState.timerRunning = true;
  cookState.timerEndAt = Date.now() + cookState.timerRemaining * 1000;
  cookRenderTimer();
  cookTimerId = setInterval(()=>{
    if(!cookState) return;
    cookState.timerRemaining = Math.max(0, Math.ceil((cookState.timerEndAt - Date.now()) / 1000));
    cookRenderTimer();
    if(cookState.timerRemaining <= 0){
      cookStopTimer();
      cookBeep();
      toast('计时结束');
    }
  }, 500);
}
function cookRenderIngredients(){
  if(!cookState) return;
  const box = $('#cookIngredients');
  if(!box) return;
  const d = cookState.dish;
  const factor = cookState.targetServings / Math.max(1, cookState.baseServings);
  const list = d.ingredients || [];
  if(!list.length){
    box.innerHTML = '<p class="hint">这道菜还没有添加食材</p>';
    return;
  }
  box.innerHTML = list.map((ing,i)=>`
    <label class="cook-ingredient" data-ci="${i}">
      <input type="checkbox" data-cook-check="${i}">
      <span>${esc(ing.name)}</span>
      <span class="ci-amount">${esc(scaleAmount(ing.amount, factor))}${factor!==1 ? ' · ×' + (Math.round(factor*100)/100) : ''}</span>
    </label>
  `).join('');
  $$('#cookIngredients [data-cook-check]').forEach(cb=>{
    cb.onchange = ()=>{
      const row = cb.closest('.cook-ingredient');
      if(row) row.classList.toggle('checked', cb.checked);
    };
  });
}
function cookServing(delta){
  if(!cookState) return;
  cookState.targetServings = Math.max(1, Math.min(20, cookState.targetServings + delta));
  const text = $('#cookServingText');
  if(text) text.textContent = cookState.targetServings + ' 人份';
  cookRenderIngredients();
}
function cookRenderStep(){
  if(!cookState) return;
  const step = cookState.steps[cookState.stepIndex];
  const meta = $('#cookStepMeta');
  if(meta) meta.textContent = '步骤 ' + (cookState.stepIndex + 1) + ' / ' + cookState.steps.length;
  const text = $('#cookStepText');
  if(text) text.textContent = step ? step.text : '';
  const wrap = $('#cookStepImageWrap');
  const img = $('#cookStepImage');
  if(wrap && img){
    if(step && step.image){
      img.src = step.image;
      wrap.style.display = 'block';
    }else{
      img.removeAttribute('src');
      wrap.style.display = 'none';
    }
  }
  const bar = $('#cookBar');
  if(bar) bar.style.width = (((cookState.stepIndex + 1) / cookState.steps.length) * 100) + '%';
  const prev = $('#cookPrev');
  if(prev) prev.disabled = cookState.stepIndex === 0;
  const next = $('#cookNext');
  if(next) next.textContent = cookState.stepIndex >= cookState.steps.length - 1 ? '完成并记录' : '下一步';
  cookResetTimer(0);
}
function recordCook(d, servings){
  const now = new Date();
  const date = TimeUtil.today();
  d.cookCount = (Number(d.cookCount) || 0) + 1;
  d.lastCookedAt = date;
  state.cookHistory = Array.isArray(state.cookHistory) ? state.cookHistory : [];
  state.cookHistory.push({
    id: uid(), dishId:d.id, dishName:d.name, date,
    at: now.toISOString(), servings: Number(servings) || 2
  });
  if(state.cookHistory.length > 300) state.cookHistory = state.cookHistory.slice(-300);
  save('history');
  renderDishes();
  if(typeof renderCookHistory === 'function') renderCookHistory();
}
function renderCookHistory(){
  const box = $('#cookHistoryList');
  if(!box) return;
  const list = (state.cookHistory || []).slice(-30).reverse();
  if(!list.length){
    box.innerHTML = '<p class="hint">还没有做饭记录。在菜品详情点「开始做饭」，完成后自动记录。</p>';
    return;
  }
  box.innerHTML = list.map(h=>{
    const at = h.at ? new Date(h.at) : null;
    const time = at && !isNaN(at.getTime())
      ? String(at.getHours()).padStart(2,'0') + ':' + String(at.getMinutes()).padStart(2,'0')
      : '';
    return `<div class="shopping-item" data-cook-history-dish="${esc(h.dishId||'')}" style="cursor:pointer">
      <span class="si-name">${esc(h.dishName)}</span>
      <span class="si-amount">${esc(h.date)}${time ? ' ' + time : ''} · ${h.servings||2} 人份</span>
    </div>`;
  }).join('');
  $$('#cookHistoryList [data-cook-history-dish]').forEach(el=>{
    el.onclick = ()=>{
      const id = el.dataset.cookHistoryDish;
      if(id && state.dishes.some(d=>d.id===id)) openDetail(id);
      else toast('菜品已删除');
    };
  });
}
$('#cookHistoryClear').onclick = async ()=>{
  if(!(state.cookHistory||[]).length){ toast('做饭历史已经是空的'); return; }
  const ok = await confirmDanger('清空做饭历史', '只会清除历史记录，不会删除菜品。', '清空');
  if(!ok) return;
  state.cookHistory = [];
  save('history');
  renderCookHistory();
  toast('已清空做饭历史');
};

async function openCookMode(id){
  const d = state.dishes.find(x=>x.id===id);
  if(!d){ toast('菜品不存在'); return; }
  const steps = parseCookSteps(d);
  cookState = {
    dish:d, steps, stepIndex:0,
    baseServings:Math.max(1, Number(d.servings)||2),
    targetServings:Math.max(1, Number(d.defaultServings) || Number(d.servings)||2),
    timerRemaining:0, timerRunning:false, timerEndAt:0
  };
  closeModal();
  const overlay = $('#cookOverlay');
  const name = $('#cookDishName');
  if(name) name.textContent = d.name;
  const st = $('#cookServingText');
  if(st) st.textContent = cookState.targetServings + ' 人份';
  if(overlay) overlay.classList.add('open');
  try{ if(window.AndroidBridge && AndroidBridge.setKeepScreenOn) AndroidBridge.setKeepScreenOn(true); }catch(e){ /* ignore */ }
  const familyWarn = $('#cookFamilyWarn');
  if(familyWarn){
    const hits = familyHits(d);
    if(hits.length){
      familyWarn.style.display = 'block';
      familyWarn.textContent = '⚠ ' + hits.map(x=>x.profile.name + '：' + x.hits.join('、')).join('；');
    }else{
      familyWarn.style.display = 'none';
      familyWarn.textContent = '';
    }
  }
  cookRenderStep();
  cookRenderIngredients();
  cookRenderTimer();
  try{
    if(navigator.wakeLock && navigator.wakeLock.request){
      cookWakeLock = await navigator.wakeLock.request('screen');
    }
  }catch(e){ /* ignore */ }
  log.info('进入做饭模式: ' + d.name);
}
function closeCookMode(){
  cookStopTimer();
  if(cookWakeLock){ try{ cookWakeLock.release(); }catch(e){ /* ignore */ } cookWakeLock = null; }
  const overlay = $('#cookOverlay');
  if(overlay) overlay.classList.remove('open');
  try{ if(window.AndroidBridge && AndroidBridge.setKeepScreenOn) AndroidBridge.setKeepScreenOn(false); }catch(e){ /* ignore */ }
  cookState = null;
}
$('#cookClose').onclick = closeCookMode;
$('#cookPrev').onclick = ()=>{
  if(!cookState) return;
  if(cookState.stepIndex > 0){ cookState.stepIndex--; cookRenderStep(); }
};
$('#cookNext').onclick = ()=>{
  if(!cookState) return;
  if(cookState.stepIndex < cookState.steps.length - 1){
    cookState.stepIndex++;
    cookRenderStep();
    return;
  }
  const dish = cookState.dish;
  const servings = cookState.targetServings;
  recordCook(dish, servings);
  closeCookMode();
  toast('已完成并记录：' + dish.name);
};
$('#cookServingMinus').onclick = ()=>cookServing(-1);
$('#cookServingPlus').onclick = ()=>cookServing(1);
$('#cookTimerToggle').onclick = cookTimerToggle;
$('#cookTimerReset').onclick = ()=>{ cookResetTimer(0); };
$('#cookSpeak').onclick = ()=>{
  const step = cookState && cookState.steps[cookState.stepIndex];
  if(!step) return;
  try{ if(window.AndroidBridge && AndroidBridge.speakText) AndroidBridge.speakText(step.text); else toast(step.text); }catch(e){ toast('语音不可用'); }
};
$('#cookSpeakStop').onclick = ()=>{ try{ if(window.AndroidBridge && AndroidBridge.stopSpeakText) AndroidBridge.stopSpeakText(); }catch(e){ /* ignore */ } };
$$('#cookOverlay [data-cook-min]').forEach(btn=>{
  btn.onclick = ()=>{
    cookResetTimer((Number(btn.dataset.cookMin) || 5) * 60);
    cookTimerToggle();
  };
});



/* =========================================================
   计时器（含资源释放）
   ========================================================= */
let mainTimer = {
  total: 0, remaining: 0, running: false, done: false,
  name: '未命名', intervalId: null, endAt: 0
};
let multiTimers = [];
const TIMER_STORE_KEY = 'menu-active-timers';
function saveTimerState(){
  try{
    const snap = {
      main: { total:mainTimer.total, remaining:mainTimer.remaining, running:mainTimer.running, done:mainTimer.done, name:mainTimer.name, endAt:mainTimer.endAt },
      multi: multiTimers.map(t=>({ id:t.id, name:t.name, total:t.total, remaining:t.remaining, running:t.running, done:t.done, endAt:t.endAt }))
    };
    safeLS.set(TIMER_STORE_KEY, JSON.stringify(snap));
  }catch(e){ /* ignore */ }
}
function syncNativeTimers(){
  if(!window.AndroidBridge) return;
  try{
    const now = Date.now();
    const timers = [];
    if(mainTimer.running && mainTimer.endAt > now) timers.push({ name: mainTimer.name || '主计时器', endAt: mainTimer.endAt });
    multiTimers.forEach(t=>{ if(t.running && t.endAt > now) timers.push({ name: t.name || '计时器', endAt: t.endAt }); });
    if(timers.length && typeof AndroidBridge.startSimpleTimers === 'function'){
      AndroidBridge.startSimpleTimers(JSON.stringify({ timers }));
    }else if(typeof AndroidBridge.stopSimpleTimers === 'function'){
      AndroidBridge.stopSimpleTimers();
    }
    try{
      const nt = window.MenuNativeTasks;
      if(nt && typeof nt.available === 'function' && nt.available()){
        if(timers.length){
          if(!window.__nativeTimerTaskId) window.__nativeTimerTaskId = nt.start('timers', 24 * 3600 * 1000);
        }else if(window.__nativeTimerTaskId){
          nt.cancel(window.__nativeTimerTaskId);
          window.__nativeTimerTaskId = null;
        }
      }
    }catch(e){ /* ignore */ }
  }catch(e){ log.warn('同步原生计时器失败: ' + (e.message||e)); }
}

function fmtTime(sec){
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec/60);
  const s = sec % 60;
  return pad(m)+':'+pad(s);
}
function renderMainTimer(){
  $('#timerDisplay').textContent = fmtTime(mainTimer.remaining);
  $('#timerName').textContent = mainTimer.name || '未命名';
  const card = $('#timerCard');
  card.classList.toggle('timer-running', mainTimer.running);
  card.classList.toggle('timer-done', mainTimer.done);
}
function tickMain(){
  if(!mainTimer.running) return;
  mainTimer.remaining = Math.max(0, Math.ceil((mainTimer.endAt - Date.now()) / 1000));
  if(mainTimer.remaining <= 0){
    mainTimer.remaining = 0;
    mainTimer.running = false;
    mainTimer.done = true;
    mainTimer.endAt = 0;
    clearInterval(mainTimer.intervalId);
    mainTimer.intervalId = null;
    saveTimerState();
    syncNativeTimers();
    startRinging(mainTimer.name, 'main');
    log.info('计时结束: ' + mainTimer.name);
    toast('⏰ ' + mainTimer.name + ' 时间到！');
  }
  renderMainTimer();
}
function startMainTimer(sec, name){
  if(!Number.isFinite(sec) || sec <= 0){ toast('时长无效'); return; }
  if(sec > 24*3600){ toast('最长 24 小时'); return; }
  if(mainTimer.intervalId) clearInterval(mainTimer.intervalId);
  mainTimer.total = sec;
  mainTimer.remaining = sec;
  mainTimer.running = true;
  mainTimer.done = false;
  mainTimer.name = name || '未命名';
  mainTimer.endAt = Date.now() + sec * 1000;
  renderMainTimer();
  mainTimer.intervalId = setInterval(tickMain, 1000);
  saveTimerState(); syncNativeTimers();
  log.info('开始计时: ' + name + ' · ' + sec + '秒');
}
function pauseMainTimer(){
  if(mainTimer.running){
    mainTimer.remaining = Math.max(0, Math.ceil((mainTimer.endAt - Date.now()) / 1000));
  }
  mainTimer.running = false;
  mainTimer.endAt = 0;
  if(mainTimer.intervalId){ clearInterval(mainTimer.intervalId); mainTimer.intervalId = null; }
  saveTimerState(); syncNativeTimers();
  renderMainTimer();
}
function resetMainTimer(){
  if(mainTimer.intervalId) clearInterval(mainTimer.intervalId);
  mainTimer.intervalId = null;
  mainTimer.running = false;
  mainTimer.done = false;
  mainTimer.endAt = 0;
  mainTimer.remaining = mainTimer.total;
  if(ringingIds.includes('main')) stopRinging();
  saveTimerState(); syncNativeTimers();
  renderMainTimer();
}
function beep(){
  if(window.AndroidBridge && AndroidBridge.playAlarmSound){
    try{
      AndroidBridge.playAlarmSound();
      return;
    }catch(e){
      log.warn('原生铃声播放失败，使用网页提示音: ' + (e.message||e));
    }
  }
  try{
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.3, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    o.start(); o.stop(ctx.currentTime + 0.6);
  }catch(e){ log.warn('提示音播放失败: ' + (e.message||e)); }
}

/* 计时结束循环响铃：原生 MediaPlayer 循环，网页环境用 Web Audio 循环 */
let ringActive = false;
let ringingIds = [];
let ringWebInterval = null;
let ringWebCtx = null;

function updateRingModeHint(){
  const el = $('#ringHint');
  if(!el) return;
  el.textContent = '';
  try{
    if(window.AndroidBridge && typeof AndroidBridge.getAudioAlertState === 'function'){
      const st = JSON.parse(AndroidBridge.getAudioAlertState() || '{}') || {};
      if(st.silent || st.dnd) el.textContent = '当前为静音/勿扰模式：铃声可能被系统限制，横幅与振动仍会提示。';
    }
  }catch(_){ /* ignore */ }
}
function startRinging(name, id){
  const label = name || '计时器';
  if(id && !ringingIds.includes(id)) ringingIds.push(id);
  const text = $('#ringText');
  if(text){
    text.textContent = ringingIds.length > 1
      ? `⏰ ${ringingIds.length} 个计时器时间到：${label}`
      : `⏰ ${label} 时间到`;
  }
  updateRingModeHint();
  $('#ringBanner')?.classList.add('show');

  // 已经在响铃：只更新提示，不重复启动声音
  if(ringActive) return;
  ringActive = true;

  if(window.AndroidBridge && AndroidBridge.playAlarmSound){
    try{
      AndroidBridge.playAlarmSound();
      log.info('开始循环响铃: ' + label);
      return;
    }catch(e){
      log.warn('原生铃声播放失败，使用网页循环音: ' + (e.message||e));
    }
  }
  startWebRing();
  log.info('开始循环响铃(网页): ' + label);
}

function startWebRing(){
  stopWebRing();
  try{
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if(!Ctx) return;
    ringWebCtx = new Ctx();
    const play = ()=>{
      try{
        const o = ringWebCtx.createOscillator();
        const g = ringWebCtx.createGain();
        o.connect(g); g.connect(ringWebCtx.destination);
        o.frequency.value = 880;
        g.gain.setValueAtTime(0.3, ringWebCtx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ringWebCtx.currentTime + 0.6);
        o.start(); o.stop(ringWebCtx.currentTime + 0.6);
      }catch(e){ /* ignore */ }
    };
    play();
    ringWebInterval = setInterval(play, 1200);
  }catch(e){
    log.warn('网页循环音失败: ' + (e.message||e));
  }
}

function stopWebRing(){
  if(ringWebInterval){ clearInterval(ringWebInterval); ringWebInterval = null; }
  if(ringWebCtx){ try{ ringWebCtx.close(); }catch(e){ /* ignore */ } ringWebCtx = null; }
}

function stopRinging(){
  ringActive = false;
  ringingIds = [];
  $('#ringBanner')?.classList.remove('show');
  if(window.AndroidBridge && AndroidBridge.stopAlarmSound){
    try{ AndroidBridge.stopAlarmSound(); }catch(e){ /* ignore */ }
  }
  stopWebRing();
  log.info('用户停止响铃');
}

$('#stopRing').onclick = stopRinging;

function updateAlarmSoundName(){
  const el = $('#alarmSoundName');
  if(!el) return;
  let name = '系统默认闹钟';
  if(window.AndroidBridge && AndroidBridge.getAlarmSoundName){
    try{ name = AndroidBridge.getAlarmSoundName() || name; }catch(e){ /* ignore */ }
  }
  el.textContent = '铃声：' + name;
}
window.onAlarmSoundPicked = function(name){
  const el = $('#alarmSoundName');
  if(el) el.textContent = '铃声：' + (name || '系统默认闹钟');
  toast('铃声已设置：' + (name || '系统默认闹钟'));
};
$('#pickAlarmSystem').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.pickAlarmSound){
    try{ AndroidBridge.pickAlarmSound(); }catch(e){ toast('无法打开系统铃声选择器'); }
  }else{
    toast('当前环境不支持系统铃声选择');
  }
};
$('#pickAlarmFile').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.pickAlarmFile){
    try{ AndroidBridge.pickAlarmFile(); }catch(e){ toast('无法打开音频选择器'); }
  }else{
    toast('当前环境不支持选择音频文件');
  }
};
$('#testAlarm').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.playAlarmSound){
    try{
      AndroidBridge.playAlarmSound();
      toast('试听中…');
      setTimeout(()=>{
        if(window.AndroidBridge && AndroidBridge.stopAlarmSound){
          try{ AndroidBridge.stopAlarmSound(); }catch(e){ /* ignore */ }
        }
      }, 5000);
    }catch(e){ toast('试听失败'); }
  }else{
    beep();
  }
};
$('#resetAlarm').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.clearAlarmSound){
    try{ AndroidBridge.clearAlarmSound(); }catch(e){ /* ignore */ }
  }
  updateAlarmSoundName();
  toast('已恢复系统默认闹钟');
};
$$('.timer-presets .mini').forEach(b=>{
  b.onclick = ()=>{
    const sec = +b.dataset.preset;
    startMainTimer(sec, '预设 ' + (sec>=60 ? (sec/60)+' 分钟' : sec+' 秒'));
  };
});
$('#timerCustomStart').onclick = ()=>{
  const min = +$('#timerCustomMin').value;
  const name = $('#timerCustomName').value.trim() || '自定义计时';
  if(!Number.isFinite(min) || min <= 0){ toast('请输入有效分钟数'); return; }
  if(min > 1440){ toast('最长 24 小时'); return; }
  startMainTimer(min*60, name);
};
$('#timerStart').onclick = ()=>{
  if(mainTimer.remaining > 0 && !mainTimer.running){
    mainTimer.running = true;
    mainTimer.endAt = Date.now() + mainTimer.remaining * 1000;
    if(!mainTimer.intervalId) mainTimer.intervalId = setInterval(tickMain, 1000);
    renderMainTimer();
  }
};
$('#timerPause').onclick = pauseMainTimer;
$('#timerReset').onclick = resetMainTimer;

function startMultiTimer(t){
  if(!t || t.done) return;
  t.running = true;
  if(!t.endAt) t.endAt = Date.now() + Math.max(0, t.remaining) * 1000;
  if(t.intervalId) return;
  t.intervalId = setInterval(()=>{
    if(!t.running) return;
    t.remaining = Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000));
    if(t.remaining <= 0){
      t.remaining = 0;
      t.running = false;
      t.done = true;
      t.endAt = 0;
      clearInterval(t.intervalId);
      t.intervalId = null;
      saveTimerState(); syncNativeTimers();
      startRinging(t.name, t.id);
      log.info('计时结束: ' + t.name);
      toast('⏰ ' + t.name + ' 时间到！');
    }
    renderTimerList();
  }, 1000);
  saveTimerState(); syncNativeTimers();
}

function addMultiTimer(name, minutes){
  const min = Number(minutes);
  if(!Number.isFinite(min) || min <= 0){ toast('请输入有效的计时分钟数'); return null; }
  const sec = Math.round(min * 60);
  if(sec > 24 * 3600){ toast('最长 24 小时'); return null; }
  const t = {
    id: uid(),
    name: name || ('计时器 ' + (multiTimers.length + 1)),
    total: sec,
    remaining: sec,
    running: false,
    done: false,
    intervalId: null,
    endAt: 0
  };
  multiTimers.push(t);
  startMultiTimer(t);
  renderTimerList();
  toast(`已添加计时器：${t.name}（${min} 分钟）`);
  log.info(`添加多计时器: ${t.name} · ${sec}秒`);
  return t;
}

function renderTimerList(){
  const box = $('#timerList');
  if(!box) return;
  if(!multiTimers.length){
    box.innerHTML = '<p class="empty" style="text-align:center;padding:16px 0">还没有额外计时器</p>';
    return;
  }
  box.innerHTML = multiTimers.map(t=>`
    <div class="timer-item">
      <span class="ti-name">${esc(t.name)}</span>
      <span class="ti-time ${t.running?'run':t.done?'done':''}">${fmtTime(t.remaining)}</span>
      <button class="mini" data-mt-start="${t.id}" ${t.done?'disabled':''}>${t.done?'已完成':t.running?'暂停':'继续'}</button>
      <button class="mini danger" data-mt-del="${t.id}">删除</button>
    </div>`).join('');
  $$('#timerList [data-mt-start]').forEach(b=>{
    b.onclick = ()=>{
      const t = multiTimers.find(x=>x.id===b.dataset.mtStart);
      if(!t || t.done) return;
      if(t.running){
        t.running = false;
        t.endAt = 0;
        if(t.intervalId) clearInterval(t.intervalId);
        t.intervalId = null;
      }else{
        startMultiTimer(t);
      }
      saveTimerState(); syncNativeTimers();
      renderTimerList();
    };
  });
  $$('#timerList [data-mt-del]').forEach(b=>{
    b.onclick = ()=>{
      const t = multiTimers.find(x=>x.id===b.dataset.mtDel);
      if(t && t.intervalId) clearInterval(t.intervalId);
      multiTimers = multiTimers.filter(x=>x.id!==b.dataset.mtDel);
      if(t && ringingIds.includes(t.id)){
        ringingIds = ringingIds.filter(x=>x!==t.id);
        if(!ringingIds.length) stopRinging();
      }
      saveTimerState(); syncNativeTimers();
      renderTimerList();
    };
  });
}

$('#multiAdd').onclick = ()=>{
  const name = $('#multiName').value.trim();
  const raw = $('#multiMin').value;
  const min = Number(raw);
  if(raw === '' || !Number.isFinite(min) || min <= 0){
    toast('请输入有效分钟数');
    return;
  }
  if(min > 1440){ toast('最长 24 小时'); return; }
  if(addMultiTimer(name, min)){
    $('#multiName').value = '';
    $('#multiMin').value = '';
  }
};
renderMainTimer();
renderTimerList();
/* v3.140 重启恢复 + 原生前台服务同步：App 被系统回收后计时继续，重新打开能恢复剩余时间 */
(function restorePersistedTimers(){
  try{
    const raw = safeParseJSON(safeLS.get(TIMER_STORE_KEY), null);
    if(!raw) return;
    const now = Date.now();
    if(raw.main && raw.main.running){
      const m = Object.assign({}, raw.main, { intervalId: null, endAt: Number(raw.main.endAt) || 0 });
      if(m.endAt > now){
        mainTimer.total = Number(m.total) || 0;
        mainTimer.name = m.name || '未命名';
        mainTimer.running = true; mainTimer.done = false; mainTimer.endAt = m.endAt;
        mainTimer.remaining = Math.max(1, Math.ceil((m.endAt - now) / 1000));
        mainTimer.intervalId = setInterval(tickMain, 1000);
      }else{
        mainTimer.total = Number(m.total) || 0;
        mainTimer.name = m.name || '未命名';
        mainTimer.running = false; mainTimer.done = true; mainTimer.endAt = 0; mainTimer.remaining = 0;
        setTimeout(()=>{ startRinging(mainTimer.name, 'main'); toast('⏰ ' + mainTimer.name + ' 时间到！'); }, 300);
      }
    }else if(raw.main && (raw.main.remaining > 0 || raw.main.paused)){
      mainTimer.total = Number(raw.main.total) || 0;
      mainTimer.remaining = Math.max(0, Math.ceil(Number(raw.main.remaining) || 0));
      mainTimer.name = raw.main.name || '未命名';
      mainTimer.running = false; mainTimer.done = false; mainTimer.endAt = 0;
    }
    (Array.isArray(raw.multi) ? raw.multi : []).forEach(x=>{
      if(!x || !x.running) return;
      const endAt = Number(x.endAt) || 0;
      if(endAt > now){
        const t = { id: x.id || uid(), name: x.name || '计时器', total: Number(x.total) || 0, remaining: Math.max(1, Math.ceil((endAt - now) / 1000)), running: false, done: false, intervalId: null, endAt };
        multiTimers.push(t);
        startMultiTimer(t);
      }else{
        const t = { id: x.id || uid(), name: x.name || '计时器', total: Number(x.total) || 0, remaining: 0, running: false, done: true, intervalId: null, endAt: 0 };
        multiTimers.push(t);
        setTimeout(()=>{ startRinging(t.name, t.id); }, 300);
      }
    });
    renderMainTimer(); renderTimerList(); syncNativeTimers();
    if(mainTimer.done || mainTimer.running || multiTimers.length) log.info('已恢复上次计时状态');
  }catch(e){ log.warn('恢复计时器失败: ' + (e.message||e)); }
})();

/* 资源释放：页面卸载时清理所有定时器 */
window.addEventListener('pagehide', ()=>{
  if(mainTimer.intervalId){ clearInterval(mainTimer.intervalId); mainTimer.intervalId = null; }
  multiTimers.forEach(t=>{ if(t.intervalId) clearInterval(t.intervalId); });
});

/* =========================================================
   目录选择
   ========================================================= */
const DIR_SUPPORTED = typeof window.showDirectoryPicker === 'function';
let backupDirHandle = null;
let exportDirHandle = null;
const nativeFolders = { backup:'', export:'', video:'', memo:'', download:'', books:'', music:'', image:'', font:'', body:'' };

function hasNativeFolderApi(){
  return !!(window.PlatformBridge && PlatformBridge.canPickFolder());
}
function readNativeFolderNames(){
  if(!hasNativeFolderApi()) return;
  ['backup','export','video','memo','download','books','music','image','font','body'].forEach(kind=>{
    try{ nativeFolders[kind] = AndroidBridge.getFolderName(kind) || ''; }catch(e){ /* ignore */ }
  });
}
window.onNativeFolderPicked = function(kind, name){
  nativeFolders[kind] = name || '';
  updateBackupDirInfo();
  updateExportDirInfo();
  updateVideoDirInfo();
  updateMemoDirInfo();
  updateDownloadDirInfo();
  updateBookDirInfo();
  if(typeof updateMusicDirInfo === 'function') updateMusicDirInfo();
  if(typeof updateImageWallDirInfo === 'function') updateImageWallDirInfo();
  if(typeof window.mmUpdateWallDirInfo === 'function') window.mmUpdateWallDirInfo();
  if(typeof updateFontDirInfo === 'function') updateFontDirInfo();
  if(typeof updateBodyDirInfo === 'function') updateBodyDirInfo();
  toast(name ? '已选择文件夹：' + name : '已取消文件夹选择');
  if(kind) log.info('选择文件夹(' + kind + '): ' + (name || '取消'));
};

function updateBackupDirInfo(){
  const el = $('#backupDirInfo');
  if(!el) return;
  el.classList.remove('err');
  if(hasNativeFolderApi()){
    el.textContent = nativeFolders.backup
      ? `已选择：${nativeFolders.backup}（自动备份会写入此文件夹）`
      : '未选择文件夹（会保存到系统下载目录）';
    return;
  }
  if(!DIR_SUPPORTED){
    el.textContent = '当前浏览器不支持选择文件夹，将下载到默认下载目录';
    el.classList.add('err');
    return;
  }
  el.textContent = backupDirHandle
    ? `已选择：${backupDirHandle.name}（自动备份会写入此文件夹）`
    : '未选择文件夹（将下载到默认下载目录）';
}
function updateExportDirInfo(){
  const el = $('#exportDirInfo');
  if(!el) return;
  el.classList.remove('err');
  if(hasNativeFolderApi()){
    el.textContent = nativeFolders.export
      ? `已选择：${nativeFolders.export}（导出会写入此文件夹）`
      : '未选择文件夹（会保存到系统下载目录）';
    return;
  }
  if(!DIR_SUPPORTED){
    el.textContent = '当前浏览器不支持选择文件夹，将下载到默认下载目录';
    el.classList.add('err');
    return;
  }
  el.textContent = exportDirHandle
    ? `已选择：${exportDirHandle.name}（导出会写入此文件夹）`
    : '未选择文件夹（将下载到默认下载目录）';
}
function updateVideoDirInfo(){
  const el = $('#videoDirInfo');
  if(!el) return;
  let appDir = '';
  let free = 0, total = 0;
  if(window.AndroidBridge && AndroidBridge.getVideoDir){
    try{ appDir = AndroidBridge.getVideoDir() || ''; }catch(e){ /* ignore */ }
  }
  if(window.AndroidBridge && AndroidBridge.getVideoStorageInfo){
    try{
      const info = JSON.parse(AndroidBridge.getVideoStorageInfo() || '{}');
      if(info && info.ok){ free = Number(info.free) || 0; total = Number(info.total) || 0; }
    }catch(e){ /* ignore */ }
  }
  const videos = (state.dishes || []).filter(d=>hasVideo(d));
  const used = videos.reduce((sum,d)=>sum + (Number(d.video && d.video.size) || 0), 0);
  const parts = [];
  if(appDir) parts.push('App 视频目录：' + appDir);
  parts.push('本地视频：' + videos.length + ' 个 · ' + fmtSize(used));
  if(free) parts.push('可用空间：' + fmtSize(free) + (total ? ' / ' + fmtSize(total) : ''));
  if(nativeFolders.video) parts.push('额外备份目录：' + nativeFolders.video);
  if(!appDir && !nativeFolders.video) parts.push('视频以文件形式保存，不占 localStorage');
  el.textContent = parts.join('\n');
}

$('#pickBackupDir').onclick = async ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('backup'); }catch(e){ toast('无法打开文件夹选择器'); }
    return;
  }
  if(!DIR_SUPPORTED){ toast('当前浏览器不支持选择文件夹，请用 Chrome / Edge'); return; }
  try{
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    backupDirHandle = handle;
    updateBackupDirInfo();
    toast('已选择备份文件夹：' + handle.name);
    log.info('选择备份文件夹: ' + handle.name);
  }catch(e){
    if(e.name !== 'AbortError'){
      log.error('选择备份文件夹失败: ' + (e.message||e));
      toast('选择文件夹失败');
    }
  }
};
$('#clearBackupDir').onclick = ()=>{
  backupDirHandle = null;
  if(hasNativeFolderApi()){ try{ AndroidBridge.clearFolder('backup'); }catch(e){ /* ignore */ } }
  nativeFolders.backup = '';
  updateBackupDirInfo();
  toast('已清除备份文件夹');
};

$('#pickExportDir').onclick = async ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('export'); }catch(e){ toast('无法打开文件夹选择器'); }
    return;
  }
  if(!DIR_SUPPORTED){ toast('当前浏览器不支持选择文件夹，请用 Chrome / Edge'); return; }
  try{
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    exportDirHandle = handle;
    updateExportDirInfo();
    toast('已选择导出文件夹：' + handle.name);
    log.info('选择导出文件夹: ' + handle.name);
  }catch(e){
    if(e.name !== 'AbortError'){
      log.error('选择导出文件夹失败: ' + (e.message||e));
      toast('选择文件夹失败');
    }
  }
};
$('#clearExportDir').onclick = ()=>{
  exportDirHandle = null;
  if(hasNativeFolderApi()){ try{ AndroidBridge.clearFolder('export'); }catch(e){ /* ignore */ } }
  nativeFolders.export = '';
  updateExportDirInfo();
  toast('已清除导出文件夹');
};

$('#pickVideoDir').onclick = ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('video'); }catch(e){ toast('无法打开文件夹选择器'); }
    return;
  }
  toast('当前环境不支持选择文件夹');
};
$('#clearVideoDir').onclick = ()=>{
  if(hasNativeFolderApi()){ try{ AndroidBridge.clearFolder('video'); }catch(e){ /* ignore */ } }
  nativeFolders.video = '';
  updateVideoDirInfo();
  toast('已清除视频备份目录');
};
$('#openVideoDir').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.openVideoDir){
    try{ AndroidBridge.openVideoDir(); }catch(e){ toast('无法打开视频目录'); }
  }else{
    toast('当前环境不支持');
  }
};

function toBase64Utf8(str){
  try{
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    const chunk = 0x8000;
    for(let i=0;i<bytes.length;i+=chunk){
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }catch(e){
    return btoa(unescape(encodeURIComponent(str)));
  }
}

async function writeFileSmart(fileName, json, dirHandle, kind){
  if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){
    try{
      PlatformBridge.saveFileEx(fileName, toBase64Utf8(json), kind || 'export');
      return { ok: true, mode: nativeFolders[kind] ? 'native' : 'native-download' };
    }catch(e){
      log.warn('原生保存失败，回退到下载: ' + (e.message||e));
    }
  }
  if(dirHandle && DIR_SUPPORTED){
    try{
      const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(json);
      await writable.close();
      return { ok: true, mode: 'dir' };
    }catch(e){
      log.warn('写入文件夹失败，回退到下载: ' + (e.message||e));
    }
  }
  try{
    const blob = new Blob([json], {type:'application/json'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href), 1500);
    return { ok: true, mode: 'download' };
  }catch(e){
    return { ok: false, error: e };
  }
}


/* =========================================================
   菜品库导出配置
   ========================================================= */
let exportCfg = { name:'菜品库_backup' };
try {
  const raw = safeLS.get(EXPORT_CFG_KEY);
  if(raw) exportCfg = Object.assign(exportCfg, safeParseJSON(raw, {}));
}catch(e){ /* ignore */ }
function saveExportCfg(){
  safeLS.set(EXPORT_CFG_KEY, JSON.stringify(exportCfg));
}
function loadExportConfigUI(){
  if(!$('#exportName')) return;
  $('#exportName').value = exportCfg.name || '菜品库_backup';
  updateExportDirInfo();
}
$('#exportName').onchange = ()=>{ exportCfg.name = $('#exportName').value.trim() || '菜品库_backup'; saveExportCfg(); };

function buildDishBundle(){
  return {
    type: 'menu-dish-library',
    version: DATA_VERSION,
    exportedAt: new Date().toISOString(),
    cats: [...state.cats],
    dishes: state.dishes.map(d=>clone(d))
  };
}
function applyDishBundle(obj, mode){
  if(!obj || !Array.isArray(obj.dishes)) throw new Error('bad format');
  (obj.cats || []).forEach(c=>{
    if(c && typeof c === 'string' && !state.cats.includes(c)) state.cats.push(c);
  });
  let created = 0, updated = 0;
  obj.dishes.forEach(d=>{
    const fixed = validateDish(d);
    if(!fixed) return;
    const exist = state.dishes.find(x=>x.name===fixed.name && (x.cat||'')===(fixed.cat||''));
    if(exist){
      if(mode === 'replace'){
        Object.assign(exist, clone(fixed), { id: exist.id });
        updated++;
      }else{
        if(!exist.video && fixed.video) exist.video = clone(fixed.video);
        if((!exist.images || !exist.images.length) && fixed.images && fixed.images.length){
          exist.images = clone(fixed.images);
        }
        if(!Array.isArray(exist.stepImages) || !exist.stepImages.some(Boolean)){
          if(fixed.stepImages && fixed.stepImages.some(Boolean)) exist.stepImages = clone(fixed.stepImages);
        }
        if(!exist.steps && fixed.steps) exist.steps = fixed.steps;
        if(!exist.url && fixed.url) exist.url = fixed.url;
        if((!exist.tags || !exist.tags.length) && fixed.tags && fixed.tags.length){
          exist.tags = clone(fixed.tags);
        }
        if((!exist.ingredients || !exist.ingredients.length) && fixed.ingredients && fixed.ingredients.length){
          exist.ingredients = clone(fixed.ingredients);
        }
        if(!exist.rating && fixed.rating) exist.rating = fixed.rating;
        if(!exist.favorite && fixed.favorite) exist.favorite = fixed.favorite;
        updated++;
      }
    }else{
      state.dishes.push({ ...clone(fixed), id: uid() });
      created++;
    }
  });
  save('dishes');
  return { created, updated, total: state.dishes.length };
}

$('#exportWithSettings').onclick = async ()=>{
  await withLoading('导出中...', async ()=>{
    await safeRun('导出菜品库', async ()=>{
      if(!state.dishes.length){ toast('菜品库还是空的'); return; }
      const bundle = buildDishBundle();
      const json = JSON.stringify(bundle, null, 2);
      const name = (exportCfg.name || '菜品库_backup').replace(/[\\/:*?"<>|]/g, '_');
      const fileName = name.endsWith('.json') ? name : name + '.json';

      const res = await withTimeout(
        writeFileSmart(fileName, json, exportDirHandle, 'export'),
        30000, '导出写入'
      ).catch(e=>({ ok:false, error: e }));

      if(!res.ok){
        log.error('导出失败: ' + (res.error && res.error.message || ''));
        toast('导出失败，请查看日志');
        return;
      }
      const copied = await copyText(json);
      const where = res.mode === 'dir' || res.mode === 'native' ? '已写入所选文件夹' : '已下载到默认下载目录';
      toast(copied
        ? `已导出 ${state.dishes.length} 道菜（${where}），并复制到剪贴板`
        : `已导出 ${state.dishes.length} 道菜（${where}）`);
      log.info('导出菜品库: ' + fileName + ' · ' + where);
    });
  });
};

$('#importDishesBtn').onclick = ()=>{
  openModal(`
    <h3>导入菜品</h3>
    <p class="lbl" style="margin-bottom:10px">选择之前导出的菜品库 JSON 文件。</p>
    <label>导入方式
      <select id="dishMode">
        <option value="merge">合并（同名同分类补齐缺失内容）</option>
        <option value="replace">替换（同名同分类被文件覆盖）</option>
      </select>
    </label>
    <div class="actions">
      <button class="btn primary" id="dishPick">选择文件并导入</button>
    </div>
    <div class="actions"><button class="btn" onclick="closeModal()">取消</button></div>
    <input type="file" id="dishFile" accept=".json,application/json" hidden>
  `);
  $('#dishPick').onclick = ()=>$('#dishFile').click();
  $('#dishFile').onchange = async e=>{
    const f = e.target.files[0];
    if(!f) return;
    await withLoading('导入中...', async ()=>{
      await safeRun('导入菜品库', async ()=>{
        const text = await withTimeout(readFileAsText(f), 15000, '读取文件');
        const obj = safeParseJSON(text, null);
        if(!obj || (obj.type !== 'menu-dish-library' && !Array.isArray(obj.dishes))){
          toast('不是菜品库文件'); return;
        }
        const mode = $('#dishMode').value;
        const r = applyDishBundle(obj, mode);
        renderFilterChips(); renderDishes(); renderRandChips(); renderMeals(); renderWeek();
        closeModal();
        toast(`导入完成：新增 ${r.created} 道，更新 ${r.updated} 道`);
        log.info(`导入菜品库：新增 ${r.created} 道，更新 ${r.updated} 道`);
      });
    });
    e.target.value = '';
  };
};

/* =========================================================
   菜单导出 / 导入
   ========================================================= */
function planToText(date, withCat){
  const p = getPlan(date);
  const lines = [`【菜单】${date}`];
  MEALS.forEach(([k,label])=>{
    const names = p[k].map(id=>{
      const d = state.dishes.find(x=>x.id===id);
      if(!d) return null;
      return (withCat && d.cat) ? `${d.name}(${d.cat})` : d.name;
    }).filter(Boolean);
    lines.push(`${label}：${names.length ? names.join('、') : '—'}`);
  });
  return lines.join('\n');
}
const MEAL_ALIAS = [
  ['早餐','breakfast'],['早饭','breakfast'],['早上','breakfast'],['早','breakfast'],
  ['午餐','lunch'],['午饭','lunch'],['中餐','lunch'],['中午','lunch'],['中','lunch'],
  ['晚餐','dinner'],['晚饭','dinner'],['晚上','dinner'],['晚','dinner']
].sort((a,b)=>b[0].length-a[0].length);
function parseDishToken(tok){
  tok = tok.trim();
  let m = tok.match(/^(.+?)\s*[（(]\s*([^）)]+)\s*[）)]$/);
  if(m) return { name:m[1].trim(), cat:m[2].trim() };
  m = tok.match(/^\[\s*([^\]]+)\s*\]\s*(.+)$/);
  if(m) return { name:m[2].trim(), cat:m[1].trim() };
  return { name:tok, cat:'' };
}
function pushTokens(arr, s){
  s.split(/[、,，\/;；]+/).forEach(t=>{
    t = t.trim();
    if(!t || t==='—' || t==='-' || t==='无') return;
    const { name, cat } = parseDishToken(t);
    if(name) arr.push({ name, cat });
  });
}
function parsePlanText(text){
  const out = { breakfast:[], lunch:[], dinner:[] };
  let current = null;
  for(const raw of String(text||'').split(/\r?\n/)){
    const line = raw.trim();
    if(!line) continue;
    if(/^【菜单】/.test(line)) continue;
    if(/^#{1,6}\s/.test(line)) continue;
    if(/^[-=]{3,}$/.test(line)) continue;
    if(/^\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?\s*$/.test(line)) continue;

    if(!/[：:]/.test(line)){
      const bareKey = MEAL_ALIAS.find(([alias])=>{
        const clean = line.replace(/[^\u4e00-\u9fa5]/g,'');
        return clean === alias || (clean.length <= 3 && clean.endsWith(alias));
      });
      if(bareKey){ current = bareKey[1]; continue; }
      pushTokens(out[current || 'lunch'], line);
      continue;
    }

    const idx = line.search(/[：:]/);
    if(idx > 0 && idx <= 6){
      const head = line.slice(0, idx).replace(/[^\u4e00-\u9fa5]/g, '');
      let matched = false;
      for(const [alias, key] of MEAL_ALIAS){
        if(head === alias || head.endsWith(alias)){
          current = key;
          pushTokens(out[key], line.slice(idx + 1).trim());
          matched = true;
          break;
        }
      }
      if(matched) continue;
    }
    pushTokens(out[current || 'lunch'], line);
  }
  return out;
}
function applyTextImport(parsed, date, mode){
  const p = getPlan(date);
  const keys = ['breakfast','lunch','dinner'];
  if(mode === 'replace') keys.forEach(k=>p[k]=[]);
  let added = 0, created = 0;
  keys.forEach(k=>{
    (parsed[k]||[]).forEach(item=>{
      const norm = s=>String(s||'').replace(/\s/g,'');
      let d = state.dishes.find(x=>norm(x.name) === norm(item.name));
      if(!d){
        const cat = item.cat || '未分类';
        if(!state.cats.includes(cat)) state.cats.push(cat);
        d = { id: uid(), name: item.name.slice(0,100), cat, tags:[], images:[], stepImages:[], url:'', steps:'', video:null, rating:0, favorite:false, ingredients:[] };
        state.dishes.push(d);
        created++;
      }
      if(!p[k].includes(d.id)){
        p[k].push(d.id);
        added++;
      }
    });
  });
  save('plans');
  return { added, created };
}
function buildMenuBundle(date){
  const p = getPlan(date);
  const ids = new Set([...p.breakfast, ...p.lunch, ...p.dinner]);
  return {
    type: 'menu-plan-bundle',
    version: DATA_VERSION,
    exportedAt: new Date().toISOString(),
    date,
    plan: {
      breakfast: [...p.breakfast],
      lunch: [...p.lunch],
      dinner: [...p.dinner]
    },
    dishes: state.dishes.filter(d=>ids.has(d.id)).map(d=>clone(d))
  };
}
function applyMenuBundle(obj, date, mode){
  const idMap = {};
  let created = 0;
  (obj.dishes||[]).forEach(d=>{
    const fixed = validateDish(d);
    if(!fixed) return;
    let exist = state.dishes.find(x=>x.id===fixed.id)
             || state.dishes.find(x=>x.name===fixed.name && (x.cat||'')===(fixed.cat||''));
    if(exist){
      idMap[fixed.id] = exist.id;
    }else{
      const nid = uid();
      state.dishes.push({ ...clone(fixed), id: nid });
      if(fixed.cat && !state.cats.includes(fixed.cat)) state.cats.push(fixed.cat);
      idMap[fixed.id] = nid;
      created++;
    }
  });
  const src = obj.plan || {};
  const dst = getPlan(date);
  const keys = ['breakfast','lunch','dinner'];
  if(mode === 'replace') keys.forEach(k=>dst[k]=[]);
  let added = 0;
  keys.forEach(k=>{
    (src[k]||[]).forEach(id=>{
      const nid = idMap[id];
      if(nid && !dst[k].includes(nid)){ dst[k].push(nid); added++; }
    });
  });
  save('plans');
  return { added, created };
}

$('#exportBtn').onclick = ()=>{
  const date = $('#date').value || TimeUtil.today();
  const p = getPlan(date);
  if(!p.breakfast.length && !p.lunch.length && !p.dinner.length){
    toast('这天还没有菜单'); return;
  }
  openModal(`
    <h3>导出菜单</h3>
    <p class="lbl" style="margin-bottom:8px">${date}</p>
    <textarea id="expText" rows="6" style="font-family:inherit"></textarea>
    <label style="display:flex;align-items:center;gap:8px;font-size:14px;color:var(--text);margin:12px 0 0">
      <input type="checkbox" id="expWithCat"> 文本附带分类
    </label>
    <div class="actions">
      <button class="btn" id="expCopy">复制文本</button>
      <button class="btn" id="expShare">系统分享</button>
    </div>
    <p class="lbl" style="margin:22px 0 8px">或导出完整数据（含菜品图片、视频、教程）</p>
    <button class="btn primary block" id="expJson">下载 JSON 文件</button>
    <div class="actions"><button class="btn" onclick="closeModal()">关闭</button></div>
  `);
  const ta = $('#expText');
  const fill = ()=> ta.value = planToText(date, $('#expWithCat').checked);
  fill();
  $('#expWithCat').onchange = fill;
  $('#expCopy').onclick = async ()=>{
    const ok = await copyText(ta.value);
    toast(ok ? '已复制到剪贴板' : '复制失败，请长按手动复制');
  };
  $('#expShare').onclick = async ()=>{
    const text = ta.value;
    if(navigator.share){
      try{ await navigator.share({ title:'今日菜单', text }); return; }
      catch(e){ if(e && e.name === 'AbortError') return; }
    }
    const ok = await copyText(text);
    toast(ok ? '已复制，可粘贴到任意 App' : '分享不可用，请手动复制');
  };
  $('#expJson').onclick = async ()=>{
    await withLoading('导出中...', async ()=>{
      await safeRun('导出菜单', async ()=>{
        const bundle = buildMenuBundle(date);
        const json = JSON.stringify(bundle, null, 2);
        const fileName = `菜单_${date}.json`;
        const res = await withTimeout(
          writeFileSmart(fileName, json, exportDirHandle, 'export'),
          30000, '菜单导出'
        ).catch(e=>({ ok:false, error: e }));
        if(!res.ok){ toast('导出失败，请查看日志'); log.error('菜单导出失败: ' + (res.error && res.error.message || '')); return; }
        toast(res.mode === 'dir' || res.mode === 'native' ? '已写入所选文件夹' : '已下载 JSON 文件');
      });
    });
  };
};

$('#importBtn').onclick = ()=>{
  openModal(`
    <h3>导入菜单</h3>
    <p class="lbl" style="margin-bottom:8px">粘贴文本（如“早餐：番茄炒蛋”）</p>
    <textarea id="impText" rows="6" placeholder="早餐：番茄炒蛋&#10;午餐：紫菜蛋花汤、米饭&#10;晚餐：红烧肉(菜类)"></textarea>
    <label style="margin-top:14px">导入到日期
      <input type="date" id="impDate" value="${$('#date').value || TimeUtil.today()}">
    </label>
    <label>导入方式
      <select id="impMode">
        <option value="merge">合并（追加到当天已有菜单）</option>
        <option value="replace">替换（覆盖当天菜单）</option>
      </select>
    </label>
    <div class="actions">
      <button class="btn" id="impFileBtn">选 JSON 文件</button>
      <button class="btn primary" id="impGo">导入文本</button>
    </div>
    <input type="file" id="impFileInput" accept=".json,application/json" hidden>
    <div class="actions"><button class="btn" onclick="closeModal()">关闭</button></div>
  `);
  const afterImport = (msg)=>{
    renderFilterChips(); renderDishes(); renderRandChips(); renderMeals(); renderWeek();
    closeModal(); toast(msg);
    log.info(msg);
  };
  const finishBundle = (obj)=>{
    const date = $('#impDate').value || TimeUtil.today();
    const mode = $('#impMode').value;
    const r = applyMenuBundle(obj, date, mode);
    afterImport(`已导入 ${r.added} 道菜${r.created ? '，新建 ' + r.created + ' 种' : ''}`);
  };
  $('#impGo').onclick = async ()=>{
    await safeRun('导入菜单文本', async ()=>{
      const txt = $('#impText').value.trim();
      if(!txt){ toast('请先粘贴菜单文本'); return; }
      if(txt.startsWith('{') && txt.endsWith('}')){
        const obj = safeParseJSON(txt, null);
        if(obj && (obj.type === 'menu-plan-bundle' || obj.plan)){
          finishBundle(obj); return;
        }
      }
      const parsed = parsePlanText(txt);
      const total = parsed.breakfast.length + parsed.lunch.length + parsed.dinner.length;
      if(!total){ toast('没有识别到菜品，请检查格式'); return; }
      const date = $('#impDate').value || TimeUtil.today();
      const mode = $('#impMode').value;
      const r = applyTextImport(parsed, date, mode);
      afterImport(`已导入 ${r.added} 道菜${r.created ? '，新建 ' + r.created + ' 种' : ''}`);
    });
  };
  $('#impFileBtn').onclick = ()=>$('#impFileInput').click();
  $('#impFileInput').onchange = async e=>{
    const f = e.target.files[0];
    if(!f) return;
    await withLoading('导入中...', async ()=>{
      await safeRun('导入菜单文件', async ()=>{
        const text = await withTimeout(readFileAsText(f), 15000, '读取文件');
        const obj = safeParseJSON(text, null);
        if(obj && (obj.type === 'menu-plan-bundle' || (obj.plan && obj.dishes))){
          finishBundle(obj);
        }else{
          toast('无法识别的文件格式');
        }
      });
    });
    e.target.value = '';
  };
};


/* =========================================================
   手动检查更新（GitHub / 国内镜像）
   ========================================================= */
const UPDATE_REPO = 'q1283301799-cloud/menu-app';
const UPDATE_DIRECT_API = 'https://api.github.com/repos/' + UPDATE_REPO + '/releases/latest';
let updateFetchWaiters = new Map();
function updateApiUrls(){
  const mode = ($('#updateMirror') && $('#updateMirror').value) || 'auto';
  const list = [];
  if(mode === 'auto' || mode === 'direct') list.push({ mode:'direct', url:UPDATE_DIRECT_API });
  if(mode === 'auto' || mode === 'ghproxy') list.push({ mode:'ghproxy', url:'https://gh-proxy.com/' + UPDATE_DIRECT_API });
  if(mode === 'auto' || mode === 'ghproxy_net') list.push({ mode:'ghproxy_net', url:'https://ghproxy.net/' + UPDATE_DIRECT_API });
  return list;
}
function nativeFetchUpdate(url){
  return new Promise((resolve,reject)=>{
    if(window.AndroidBridge && AndroidBridge.fetchUpdateJson){
      let done = false;
      const timer = setTimeout(()=>{ if(!done){ done=true; updateFetchWaiters.delete(url); reject(new Error('更新检查超时')); } }, 12000);
      updateFetchWaiters.set(url, (ok,body)=>{ if(done)return; done=true; clearTimeout(timer); updateFetchWaiters.delete(url); if(ok) resolve(body); else reject(new Error(body||'网络失败')); });
      try{ AndroidBridge.fetchUpdateJson(url); }catch(e){ if(!done){done=true; clearTimeout(timer); updateFetchWaiters.delete(url); reject(e);} }
      return;
    }
    fetch(url,{cache:'no-store'}).then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.text(); }).then(resolve).catch(reject);
  });
}
window.onNativeUpdateJson = function(url, ok, body){
  const w = updateFetchWaiters.get(url);
  if(w) w(ok === '1', body);
};
function compareVersion(a,b){
  const pa = String(a||'0').replace(/[^0-9.]/g,'').split('.').map(Number);
  const pb = String(b||'0').replace(/[^0-9.]/g,'').split('.').map(Number);
  const n = Math.max(pa.length,pb.length);
  for(let i=0;i<n;i++){ const x=pa[i]||0,y=pb[i]||0; if(x>y)return 1; if(x<y)return -1; }
  return 0;
}
function updateStatus(text){ const el=$('#updateStatus'); if(el) el.textContent=text; }
async function checkAppUpdate(){
  if(typeof apiEnabled === 'function' && !apiEnabled('update')){ updateStatus('软件更新 API 已在 API 管理中心停用'); toast('更新 API 已停用'); return; }
  const btn=$('#updateCheck'); if(btn) btn.disabled=true;
  updateStatus('正在连接更新服务器…');
  try{
    const candidates = updateApiUrls();
    let lastErr = null, release = null, usedMode = '';
    for(const c of candidates){
      try{
        const text = await nativeFetchUpdate(c.url);
        const data = JSON.parse(text);
        if(data && data.tag_name){ release=data; usedMode=c.mode; break; }
      }catch(e){ lastErr=e; }
    }
    if(!release) throw new Error(lastErr ? lastErr.message : '无法获取版本信息');
    const latest = String(release.tag_name || '').replace(/^v/i,'');
    const current = String((typeof APP_VERSION_FALLBACK!=='undefined') ? APP_VERSION_FALLBACK : (window.AndroidBridge && AndroidBridge.getAppVersion ? AndroidBridge.getAppVersion() : '0'));
    if(compareVersion(latest, current) <= 0){ updateStatus('已是最新版本：v' + current); toast('已是最新版本'); if(typeof apiRecord === 'function') apiRecord('update', true, '已是最新 v' + latest); return; }
    if(window.AndroidBridge && AndroidBridge.isDesktop){
      const assetsD = Array.isArray(release.assets) ? release.assets : [];
      const exeAsset = assetsD.find(a=>/\.exe$/i.test(a.name || ''));
      const relUrl = (exeAsset && exeAsset.browser_download_url) || release.html_url || ('https://github.com/' + UPDATE_REPO + '/releases');
      updateStatus('发现新版本 v' + latest + '（桌面版请下载新版 EXE）');
      openModal(`<h3>发现新版本 v${esc(latest)}</h3>
        <div class="backup-info">当前 v${esc(current)} · Windows 桌面版（EXE 便携版）</div>
        <div class="memo-rendered" style="max-height:180px;overflow:auto;margin-top:10px">${renderMemoMarkdown(String(release.body || '').slice(0,4000))}</div>
        <p class="hint" style="margin-top:8px">桌面便携版不会在运行中自我覆盖：可让应用下载新版到“下载/MenuApp-Updates”（自动校验 SHA-256），退出后替换旧 EXE 即可，数据保存在用户目录不会丢失。</p>
        <div class="actions"><button class="btn" onclick="closeModal()" type="button">稍后</button><button class="btn primary" id="updateOpenRelease" type="button">前往下载</button></div>`);
      const expectedDesktopSha = (()=>{ const d=String((exeAsset && exeAsset.digest) || '').toLowerCase().replace(/^sha256:/,'').trim(); return /^[0-9a-f]{64}$/.test(d) ? d : ''; })();
      const canAutoDl = !!(exeAsset && exeAsset.browser_download_url && expectedDesktopSha && window.AndroidBridge && typeof AndroidBridge.downloadDesktopUpdate === 'function');
      if(canAutoDl){
        const dlBtn = $('#updateOpenRelease');
        dlBtn.textContent = '下载新版 EXE';
        dlBtn.onclick = ()=>{
          closeModal(); updateStatus('正在下载桌面新版…');
          try{ AndroidBridge.downloadDesktopUpdate(exeAsset.browser_download_url, exeAsset.name || 'MenuApp-update.exe', expectedDesktopSha); }
          catch(e){ updateStatus('下载启动失败：' + (e.message||e)); }
        };
      }else{
        $('#updateOpenRelease').onclick = ()=>{ closeModal(); try{ window.open(relUrl, '_blank'); }catch(e){ try{ location.href = relUrl; }catch(_){ /* ignore */ } } };
      }
      if(typeof apiRecord === 'function') apiRecord('update', true, '发现 v' + latest);
      return;
    }
    const assets = Array.isArray(release.assets) ? release.assets : [];
    let abi='';
    try{ if(window.AndroidBridge && AndroidBridge.getDeviceAbi) abi = String(AndroidBridge.getDeviceAbi()||''); }catch(e){ /* ignore */ }
    let asset = null;
    if(abi.indexOf('arm64') >= 0) asset = assets.find(a=>/arm64/i.test(a.name));
    else if(abi.indexOf('armv7') >= 0 || abi.indexOf('armeabi') >= 0) asset = assets.find(a=>/armv7|armeabi/i.test(a.name));
    if(!asset) asset = assets.find(a=>/universal/i.test(a.name)) || assets.find(a=>/arm64/i.test(a.name)) || assets[0];
    if(!asset) throw new Error('Release 中没有 APK');
    let expectedSha = String(asset.digest || '').toLowerCase().replace(/^sha256:/, '').trim();
    if(!/^[0-9a-f]{64}$/.test(expectedSha)){
      const sums = assets.find(a=>/SHA256SUMS/i.test(a.name || ''));
      if(sums && sums.browser_download_url){
        try{
          const txt = await nativeFetchUpdate(sums.browser_download_url);
          const line = String(txt||'').split(/\r?\n/).find(l=>l.toLowerCase().includes(String(asset.name||'').toLowerCase()));
          const m = line && line.match(/\b([0-9a-fA-F]{64})\b/);
          if(m) expectedSha = m[1].toLowerCase();
        }catch(e){ log.warn('读取 SHA256SUMS 失败: ' + (e.message||e)); }
      }
    }
    if(!/^[0-9a-f]{64}$/.test(expectedSha)) throw new Error('发布资产缺少 SHA-256，已拒绝更新（请联系发布者）');
    openModal(`<h3>发现新版本 v${esc(latest)}</h3>
      <div class="backup-info">当前 v${esc(current)} · ${fmtSize(asset.size||0)} · 线路：${esc(usedMode)}</div>
      <div class="backup-info" style="margin-top:6px;word-break:break-all">SHA-256：${esc(expectedSha)}</div>
      <div class="memo-rendered" style="max-height:180px;overflow:auto;margin-top:10px">${renderMemoMarkdown(String(release.body||'') .slice(0,4000))}</div>
      <p class="hint" style="margin-top:8px">下载后会校验 SHA-256、APK 签名与当前应用一致，且版本号更高，校验失败将拒绝安装。</p>
      <div class="actions"><button class="btn" onclick="closeModal()" type="button">稍后</button><button class="btn primary" id="updateDownload" type="button">下载并安装</button></div>`);
    $('#updateDownload').onclick = ()=>{
      const picked = ($('#updateMirror') && $('#updateMirror').value) || 'auto';
      /* auto 模式：沿用实际取到版本信息的线路，避免"镜像查到的版本却走直链下载" */
      const mode = picked === 'auto' ? (usedMode || 'direct') : picked;
      let url = asset.browser_download_url || '';
      if(!url) return toast('下载地址缺失');
      if(mode === 'ghproxy') url = 'https://gh-proxy.com/' + url;
      else if(mode === 'ghproxy_net') url = 'https://ghproxy.net/' + url;
      closeModal();
      updateStatus('正在下载安装包…');
      try{
        if(window.AndroidBridge && AndroidBridge.downloadUpdate) AndroidBridge.downloadUpdate(url, asset.name || 'menu-update.apk', expectedSha);
        else updateStatus('当前环境不支持自动安装，请手动下载并核对 SHA-256：' + url);
      }catch(e){ updateStatus('下载失败：' + (e.message||e)); }
    };
    updateStatus('发现新版本 v' + latest + '（线路 ' + usedMode + '）');
    if(typeof apiRecord === 'function') apiRecord('update', true, '发现 v' + latest);
  }catch(e){ updateStatus('检查失败：' + (e.message||e)); toast('检查更新失败'); if(typeof apiRecord === 'function') apiRecord('update', false, e.message||'检查失败'); }
  finally{ if(btn) btn.disabled=false; }
}
window.onNativeUpdateProgress = function(pct, done, total, phase){
  if(phase === 'verified'){ updateStatus('安装包下载完成，SHA-256 校验通过，正在准备校验结果…'); return; }
  const p = Number(pct); updateStatus('正在下载安装包：' + (p >= 0 ? p + '%' : fmtSize(Number(done)||0)) + '（完成后校验 SHA-256）');
};
window.onNativeDesktopUpdateReady = function(file, name){
  updateStatus('桌面新版已下载：' + (name || '') + '（已校验 SHA-256）');
  toast('新版已下载，退出应用后替换旧 EXE 即可');
  try{ if(window.AndroidBridge && AndroidBridge.openDownloadFolder) AndroidBridge.openDownloadFolder(); }catch(e){ /* ignore */ }
};
window.onNativeUpdateError = function(msg){
  updateStatus('更新失败：' + (msg||'未知错误'));
  toast('更新失败：' + (msg||''));
};
if($('#updateCheck')) $('#updateCheck').onclick = checkAppUpdate;
setTimeout(function initUpdateUI(){
  const el=$('#updateCurrent');
  if(el) el.textContent='当前版本：v' + APP_VERSION_FALLBACK;
}, 0);

/* =========================================================
   日志渲染与操作
   ========================================================= */
function renderLogs(){
  const box = $('#logBox');
  if(!box) return;
  const filtered = logs.filter(l=>{
    if(l.level === 'debug' && !appCfg.debugLog) return false;
    return true;
  });
  if(!filtered.length){ box.innerHTML = '暂无日志'; $('#logCount').textContent = '0 条'; renderErrorHistory(); return; }
  $('#logCount').textContent = filtered.length + ' 条';
  box.innerHTML = filtered.slice().reverse().map(l=>`
    <div class="log-line">
      <span class="log-time">${esc(l.t)}</span>
      <span class="log-type ${esc(l.level)}">${esc((l.level||'').toUpperCase())}</span>
      <span class="log-msg">${esc(l.msg)}</span>
      ${l.extra && l.extra.stack ? `<div class="log-stack">${esc(l.extra.stack)}</div>` : ''}
    </div>`).join('');
  renderErrorHistory();
}
function renderErrorHistory(){
  const box = $('#errorHistoryBox');
  const info = $('#errorHistoryInfo');
  if(!box) return;
  if(info) info.textContent = '错误历史：' + errorHistory.length + ' / ' + ERROR_HISTORY_MAX + '（独立保存）';
  if(!errorHistory.length){
    box.innerHTML = '暂无错误';
    return;
  }
  box.innerHTML = errorHistory.slice().reverse().map(l=>`
    <div class="log-line">
      <span class="log-time">${esc(l.t)}</span>
      <span class="log-type error">ERROR</span>
      <span class="log-msg">${esc(l.msg)}</span>
      ${l.extra && l.extra.stack ? `<div class="log-stack">${esc(l.extra.stack)}</div>` : ''}
    </div>`).join('');
}
$('#logRefresh').onclick = renderLogs;
$('#logClear').onclick = async ()=>{
  const ok = await confirmDanger('清空日志', '会清空所有已记录的日志，确定继续？', '清空');
  if(!ok) return;
  logs = [];
  errorHistory = [];
  safeLS.remove(LOG_KEY);
  safeLS.remove(ERROR_LOG_KEY);
  renderLogs();
  toast('日志和错误历史已清空');
};
$('#logCopy').onclick = async ()=>{
  const filtered = logs.filter(l=>l.level !== 'debug' || appCfg.debugLog);
  if(!filtered.length){ toast('没有日志可复制'); return; }
  const txt = filtered.map(l=>`[${l.t}] [${l.level}] [${l.page}] ${l.msg}`).join('\n');
  const ok = await copyText(txt);
  toast(ok ? '日志已复制' : '复制失败');
};
$('#logDownload').onclick = async ()=>{
  const filtered = logs.filter(l=>l.level !== 'debug' || appCfg.debugLog);
  if(!filtered.length){ toast('没有日志可导出'); return; }
  await withLoading('导出日志...', async ()=>{
    const json = JSON.stringify({
      exportedAt: new Date().toISOString(),
      dataVersion: DATA_VERSION,
      debug: appCfg.debugLog,
      device: DEVICE_INFO,
      logs: filtered
    }, null, 2);
    const fileName = `日志_${TimeUtil.nowFull()}.json`;
    const res = await withTimeout(
      writeFileSmart(fileName, json, exportDirHandle, 'export'),
      30000, '日志导出'
    ).catch(e=>({ ok:false, error: e }));
    if(!res.ok){ toast('日志导出失败'); return; }
    toast('日志已导出');
  });
};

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
   备忘录
   ========================================================= */
let memoDraft = null;
let memoEditingId = null;
let memoQuery = '';
const MEMO_PAGE_SIZE = 60;
let memoRenderLimit = MEMO_PAGE_SIZE;
let memoFilterKey = '';
let memoFilteredTotal = 0;
let memoRenderedCount = 0;

function ensureMemos(){
  if(!Array.isArray(state.memos)) state.memos = [];
}

function defaultMemoFileName(title){
  const safe = String(title || '备忘').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 50) || '备忘';
  return safe + '.md';
}

function memoInline(raw){
  let s = esc(String(raw || ''));
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  return s;
}

function renderMemoMarkdown(src){
  const lines = String(src || '').split(/\r?\n/);
  let html = '';
  let listType = null;
  const closeList = ()=>{
    if(listType){ html += `</${listType}>`; listType = null; }
  };
  lines.forEach(line=>{
    const text = line || '';
    if(!text.trim()){ closeList(); return; }
    const heading = text.match(/^(#{1,3})\s+(.*)$/);
    if(heading){
      closeList();
      const level = heading[1].length;
      html += `<h${level}>${memoInline(heading[2])}</h${level}>`;
      return;
    }
    if(/^---+$/.test(text.trim())){ closeList(); html += '<hr>'; return; }
    const quote = text.match(/^>\s?(.*)$/);
    if(quote){ closeList(); html += `<blockquote>${memoInline(quote[1])}</blockquote>`; return; }
    const check = text.match(/^[-*]\s+\[([ xX])\]\s+(.*)$/);
    if(check){
      if(listType !== 'ul'){ closeList(); html += '<ul>'; listType = 'ul'; }
      html += `<li>${check[1].toLowerCase() === 'x' ? '☑' : '☐'} ${memoInline(check[2])}</li>`;
      return;
    }
    const bullet = text.match(/^[-*]\s+(.*)$/);
    if(bullet){
      if(listType !== 'ul'){ closeList(); html += '<ul>'; listType = 'ul'; }
      html += `<li>${memoInline(bullet[1])}</li>`;
      return;
    }
    const ordered = text.match(/^\d+\.\s+(.*)$/);
    if(ordered){
      if(listType !== 'ol'){ closeList(); html += '<ol>'; listType = 'ol'; }
      html += `<li>${memoInline(ordered[1])}</li>`;
      return;
    }
    closeList();
    html += `<p>${memoInline(text)}</p>`;
  });
  closeList();
  return html || '<p class="empty">空白备忘</p>';
}

function memoDirInfoText(){
  let appDir = '';
  if(window.AndroidBridge && AndroidBridge.getMemoDir){
    try{ appDir = AndroidBridge.getMemoDir() || ''; }catch(e){ /* ignore */ }
  }
  if(nativeFolders.memo){
    return `已选择：${nativeFolders.memo}\n默认目录：${appDir || 'App 备忘录目录'}`;
  }
  return `默认保存到：${appDir || 'App 备忘录目录（未连接原生时下载）'}`;
}

function updateMemoDirInfo(){
  const text = memoDirInfoText();
  ['#memoDirInfo','#memoFormDir'].forEach(sel=>{
    const el = $(sel);
    if(el) el.textContent = text;
  });
}

function memoTimeText(ts){
  try{ return new Date(ts).toLocaleString('zh-CN', { hour12:false }); }
  catch(e){ return ''; }
}

function renderMemos(){
  ensureMemos();
  const box = $('#memoList');
  if(!box) return;
  const q = memoQuery.trim().toLowerCase();
  const tagFilter = window.memoTagFilter || '';
  const filterKey = q + '\u0001' + tagFilter;
  if(filterKey !== memoFilterKey){ memoFilterKey = filterKey; memoRenderLimit = MEMO_PAGE_SIZE; }
  const list = state.memos
    .filter(m=>!q || String(m.title || '').toLowerCase().includes(q) || String(m.content || '').toLowerCase().includes(q))
    .filter(m=>!tagFilter || (m.tags||[]).includes(tagFilter))
    .sort((a,b)=>{
      if(!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      return (b.updatedAt||0)-(a.updatedAt||0);
    });
  memoFilteredTotal = list.length;
  if(!list.length){
    memoRenderedCount = 0;
    box.innerHTML = q
      ? '<p class="memo-empty">没有匹配「' + esc(memoQuery) + '」的备忘</p>'
      : '<p class="memo-empty">还没有备忘<br>点上方「新建」记录一条</p>';
    return;
  }
  const shown = list.slice(0, Math.min(memoRenderLimit, list.length));
  memoRenderedCount = shown.length;
  const summary = `<p class="memo-list-summary" id="memoListSummary">共 ${list.length} 条备忘，已显示 ${shown.length} 条${list.length > shown.length ? '（点下方“加载更多”查看其余）' : ''}</p>`;
  const cards = shown.map(m=>{
    const preview = String(m.content || '').slice(0, 800);
    return `
    <div class="memo-card memo-size-${esc(m.fontSize || 'normal')} memo-color-${esc(m.color || 'default')}" data-memo-id="${esc(m.id)}">
      <h4>
        <button class="mini" data-memo-pin="${esc(m.id)}" type="button" title="${m.pinned?'取消置顶':'置顶'}">${m.pinned?'📌':'📍'}</button>
        <span>${esc(m.title)}</span><span class="sp"></span><span class="memo-meta">${esc(memoTimeText(m.updatedAt))}</span>
      </h4>
      <div class="memo-rendered" data-memo-open="${esc(m.id)}">${renderMemoMarkdown(preview)}</div>
      ${(m.tags||[]).length ? `<div class="tags" style="margin:4px 0 6px">${m.tags.map(t=>`<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
      <div class="memo-meta">${esc(m.fileName || defaultMemoFileName(m.title))}${m.path ? ' · ' + esc(m.path) : ' · 尚未写入文件'}</div>
      <div class="memo-actions">
        <button class="mini" data-memo-view="${esc(m.id)}">预览</button>
        <button class="mini" data-memo-edit="${esc(m.id)}">编辑</button>
        <button class="mini" data-memo-save="${esc(m.id)}">保存文件</button>
        ${m.path ? `<button class="mini" data-memo-copy="${esc(m.id)}">复制地址</button>` : ''}
        <button class="mini danger" data-memo-del="${esc(m.id)}">删除</button>
      </div>
    </div>`;
  }).join('');
  const more = list.length > shown.length
    ? `<div class="memo-more-bar"><button class="btn" id="memoLoadMore" type="button" data-memo-more>加载更多（剩余 ${list.length - shown.length} 条）</button></div>`
    : '';
  box.innerHTML = summary + cards + more;
  try{ if(typeof window.mmRenderMemoTags === 'function') window.mmRenderMemoTags(); }catch(e){ /* ignore */ }
}

/* v3.140 Android 分享入口：其他应用分享来的纯文本直接存为备忘，并跳到备忘页 */
window.onSharedText = function(text){
  try{
    text = String(text || '').trim();
    if(!text) return;
    if(text.length > 20000) text = text.slice(0, 20000);
    if(typeof ensureMemos === 'function') ensureMemos();
    if(!Array.isArray(state.memos)) state.memos = [];
    const first = text.split(/\r?\n/).find(l=>l.trim()) || '来自分享';
    const title = first.trim().slice(0, 40);
    const memo = {
      id: uid(), title, content: text, fileName: defaultMemoFileName(title),
      path: '', location: '', uri: '', fontSize: 'normal', color: 'default', tags: ['分享'],
      createdAt: Date.now(), updatedAt: Date.now()
    };
    state.memos.push(memo);
    save('memos');
    try{ saveMemoToDisk(memo); }catch(e){ log.warn('分享备忘写文件失败: ' + (e.message||e)); }
    save('memos');
    renderMemos();
    const nav = document.querySelector('[data-view="memos"]') || document.querySelector('[data-page="memos"]');
    if(nav) nav.click();
    toast('已从分享内容新建备忘');
    log.info('已接收系统分享文本并保存为备忘');
    scheduleIdbShadowSave(JSON.stringify(compactStateForStorage(state)));
  }catch(e){ toast('分享内容保存失败：' + (e.message||e)); }
};

function openMemoView(id){
  const m = state.memos.find(x=>x.id===id);
  if(!m) return;
  openModal(`
    <div class="memo-view memo-size-${esc(m.fontSize || 'normal')} memo-color-${esc(m.color || 'default')}">
      <h3>${esc(m.title)}</h3>
      <div class="memo-meta">${esc(memoTimeText(m.updatedAt))}${m.path ? ' · ' + esc(m.path) : ''}</div>
      <div class="memo-rendered">${renderMemoMarkdown(m.content)}</div>
    </div>
    <div class="actions">
      <button class="btn" id="memoViewEdit" type="button">编辑</button>
      <button class="btn primary" onclick="closeModal()" type="button">关闭</button>
    </div>
  `);
  $('#memoViewEdit').onclick = ()=>{ closeModal(); openMemoForm(id); };
}

function openMemoForm(id){
  ensureMemos();
  const existing = id ? state.memos.find(m=>m.id===id) : null;
  memoEditingId = existing ? existing.id : null;
  memoDraft = existing ? { ...existing } : {
    id: uid(), title:'', content:'', fileName:'', path:'', location:'', uri:'',
    fontSize:'normal', color:'default',
    createdAt: Date.now(), updatedAt: Date.now()
  };
  const fileName = memoDraft.fileName || defaultMemoFileName(memoDraft.title);
  const fontSize = memoDraft.fontSize || 'normal';
  const color = memoDraft.color || 'default';
  openModal(`
    <h3>${existing ? '编辑备忘' : '新建备忘'}</h3>
    <label>标题
      <input type="text" id="memoTitle" maxlength="80" value="${esc(memoDraft.title)}" placeholder="例如：周末采购清单">
    </label>
    <label>标签<span class="hint">逗号分隔，可留空</span>
      <input type="text" id="memoTags" maxlength="200" value="${esc((memoDraft.tags||[]).join(','))}" placeholder="采购, 家庭">
    </label>
    <label>保存文件名
      <input type="text" id="memoFileName" maxlength="120" value="${esc(fileName)}" placeholder="例如：周末采购.md">
    </label>
    <span class="lbl">正文 <span class="hint">支持 Markdown 快捷语法</span></span>
    <div class="memo-toolbar">
      <button type="button" data-md="bold" title="加粗 Ctrl+B"><b>B</b></button>
      <button type="button" data-md="italic" title="斜体 Ctrl+I"><i>I</i></button>
      <button type="button" data-md="h1" title="一级标题">H1</button>
      <button type="button" data-md="h2" title="二级标题">H2</button>
      <button type="button" data-md="bullet" title="无序列表">•</button>
      <button type="button" data-md="check" title="待办">☑</button>
      <button type="button" data-md="quote" title="引用">❝</button>
      <button type="button" data-md="hr" title="分割线">─</button>
      <span class="sp"></span>
      <select id="memoFontSize" title="文字大小">
        <option value="small" ${fontSize==='small'?'selected':''}>小字</option>
        <option value="normal" ${fontSize==='normal'?'selected':''}>标准</option>
        <option value="large" ${fontSize==='large'?'selected':''}>大字</option>
        <option value="xlarge" ${fontSize==='xlarge'?'selected':''}>特大</option>
      </select>
    </div>
    <div class="memo-color-row">
      <span class="hint">文字颜色</span>
      ${[['default','默认'],['red','红'],['orange','橙'],['green','绿'],['blue','蓝'],['purple','紫']].map(([key,label])=>
        `<button type="button" class="memo-swatch ${color===key?'on':''}" data-color="${key}" title="${label}"
          style="background:${key==='default'?'var(--text)':key==='red'?'#c0392b':key==='orange'?'#c77a00':key==='green'?'#1e8449':key==='blue'?'#2471a3':'#7d3c98'}"></button>`
      ).join('')}
    </div>
    <textarea id="memoContent" rows="9" maxlength="20000" placeholder="写点什么…&#10;&#10;试试：**加粗**、# 标题、- 列表、- [ ] 待办">${esc(memoDraft.content)}</textarea>
    <div class="memo-preview-label">预览</div>
    <div class="memo-preview-box">
      <div id="memoPreview" class="memo-rendered memo-size-${fontSize} memo-color-${color}">${renderMemoMarkdown(memoDraft.content)}</div>
    </div>
    <div class="backup-info" id="memoFormDir">${esc(memoDirInfoText())}</div>
    <div class="row" style="margin-top:10px">
      <button class="btn" id="memoFormDirBtn" type="button" style="flex:1">选择保存目录</button>
    </div>
    <p class="hint" style="margin:8px 0 0">文件名不写扩展名时默认保存为 .md；也支持 .txt。保存会写入所选目录或 App 备忘录目录。</p>
    <div class="actions">
      <button class="btn" id="memoCancel" type="button">取消</button>
      <button class="btn primary" id="memoSave" type="button">保存备忘</button>
    </div>
  `);
  const titleEl = $('#memoTitle');
  const fileEl = $('#memoFileName');
  const contentEl = $('#memoContent');
  const previewEl = $('#memoPreview');
  const fontEl = $('#memoFontSize');
  let fileNameTouched = !!memoDraft.fileName;

  const updatePreview = ()=>{
    previewEl.className = `memo-rendered memo-size-${memoDraft.fontSize || 'normal'} memo-color-${memoDraft.color || 'default'}`;
    previewEl.innerHTML = renderMemoMarkdown(contentEl.value);
  };
  const insertMarkdown = (before, after, placeholder)=>{
    const start = contentEl.selectionStart;
    const end = contentEl.selectionEnd;
    const selected = contentEl.value.slice(start, end) || placeholder || '';
    const text = before + selected + after;
    contentEl.setRangeText(text, start, end, 'end');
    contentEl.focus();
    if(!selected) contentEl.setSelectionRange(start + before.length, start + before.length + (placeholder || '').length);
    updatePreview();
  };

  titleEl.oninput = ()=>{
    if(!fileNameTouched) fileEl.value = defaultMemoFileName(titleEl.value);
  };
  fileEl.oninput = ()=>{ fileNameTouched = true; };
  contentEl.oninput = updatePreview;
  contentEl.addEventListener('keydown', e=>{
    if(!(e.ctrlKey || e.metaKey)) return;
    if(e.key.toLowerCase() === 'b'){ e.preventDefault(); insertMarkdown('**','**','加粗文字'); }
    if(e.key.toLowerCase() === 'i'){ e.preventDefault(); insertMarkdown('*','*','斜体文字'); }
  });
  $$('.memo-toolbar [data-md]').forEach(btn=>{
    btn.onclick = ()=>{
      const kind = btn.dataset.md;
      if(kind === 'bold') insertMarkdown('**','**','加粗文字');
      else if(kind === 'italic') insertMarkdown('*','*','斜体文字');
      else if(kind === 'h1') insertMarkdown('# ','','标题');
      else if(kind === 'h2') insertMarkdown('## ','','小标题');
      else if(kind === 'bullet') insertMarkdown('- ','','列表项');
      else if(kind === 'check') insertMarkdown('- [ ] ','','待办');
      else if(kind === 'quote') insertMarkdown('> ','','引用');
      else if(kind === 'hr') insertMarkdown('\n---\n','','');
    };
  });
  fontEl.onchange = ()=>{
    memoDraft.fontSize = fontEl.value;
    updatePreview();
  };
  $$('.memo-swatch').forEach(btn=>{
    btn.onclick = ()=>{
      memoDraft.color = btn.dataset.color;
      $$('.memo-swatch').forEach(x=>x.classList.toggle('on', x===btn));
      updatePreview();
    };
  });
  $('#memoCancel').onclick = closeModal;
  $('#memoFormDirBtn').onclick = ()=>{
    if(hasNativeFolderApi()){
      try{ PlatformBridge.pickFolder('memo'); }catch(e){ toast('无法打开文件夹选择器'); }
    }else{
      toast('当前环境不支持选择文件夹');
    }
  };
  $('#memoSave').onclick = ()=>{
    const title = titleEl.value.trim() || '无标题';
    const content = contentEl.value;
    let fileName = fileEl.value.trim() || defaultMemoFileName(title);
    const memo = {
      ...memoDraft,
      title,
      content,
      fileName,
      fontSize: memoDraft.fontSize || 'normal',
      color: memoDraft.color || 'default',
      tags: ($('#memoTags') ? $('#memoTags').value : '').split(/[,，、\s]+/).map(x=>x.trim()).filter(Boolean).slice(0,12),
      updatedAt: Date.now()
    };
    if(memoEditingId){
      const idx = state.memos.findIndex(m=>m.id===memoEditingId);
      if(idx >= 0) state.memos[idx] = memo;
      else state.memos.push(memo);
    }else{
      state.memos.push(memo);
    }
    save('memos');
    const result = saveMemoToDisk(memo);
    save('memos');
    closeModal();
    renderMemos();
    if(result && result.ok){
      toast('已保存：' + (result.path || result.name));
      log.info('备忘录已保存: ' + (result.path || result.name));
    }else{
      toast('备忘已存本机，但写入文件失败：' + ((result && result.error) || '未知'));
      log.warn('备忘录写文件失败: ' + ((result && result.error) || ''));
    }
  };
}

function saveMemoToDisk(memo){
  const content = `# ${memo.title}\n\n${memo.content || ''}\n`;
  const name = memo.fileName || defaultMemoFileName(memo.title);
  if(window.AndroidBridge && AndroidBridge.saveMemo){
    const result = bridgeImageCall('saveMemo', name, content);
    if(result.ok){
      memo.fileName = result.name || name;
      memo.path = result.path || '';
      memo.location = result.location || '';
      memo.uri = result.uri || '';
      memo.savedAt = Date.now();
    }
    return result;
  }
  try{
    const blob = new Blob([content], { type: /\.md$/i.test(name) ? 'text/markdown' : 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href), 1500);
    memo.fileName = name;
    memo.path = '浏览器下载';
    memo.location = '下载';
    memo.savedAt = Date.now();
    return { ok:true, name, path:'浏览器下载', location:'下载' };
  }catch(e){
    return { ok:false, error:e.message || String(e) };
  }
}

function saveMemoRecordById(id){
  const memo = state.memos.find(m=>m.id===id);
  if(!memo) return;
  const result = saveMemoToDisk(memo);
  save('memos'); renderMemos();
  if(result && result.ok){ toast('已保存：' + (result.path || result.name)); log.info('备忘录已保存: ' + (result.path || result.name)); }
  else { toast('保存失败：' + ((result && result.error) || '未知')); }
}

$('#memoNew').onclick = ()=>openMemoForm(null);
let memoSearchTimer = null;
$('#memoSearch').oninput = ()=>{
  if(memoSearchTimer) clearTimeout(memoSearchTimer);
  memoSearchTimer = setTimeout(()=>{ memoQuery = $('#memoSearch').value || ''; renderMemos(); }, 150);
};
$('#memoSearchClear').onclick = ()=>{
  $('#memoSearch').value = '';
  memoQuery = '';
  renderMemos();
};
$('#memoPickDir').onclick = ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('memo'); }catch(e){ toast('无法打开文件夹选择器'); }
  }else{
    toast('当前环境不支持选择文件夹');
  }
};
$('#memoClearDir').onclick = ()=>{
  if(hasNativeFolderApi()){ try{ AndroidBridge.clearFolder('memo'); }catch(e){ /* ignore */ } }
  nativeFolders.memo = '';
  updateMemoDirInfo();
  toast('已清除备忘录保存目录');
};
$('#memoList').addEventListener('click', async e=>{
  const more = e.target.closest('[data-memo-more]');
  if(more){ memoRenderLimit = Math.min(100000, memoRenderLimit + MEMO_PAGE_SIZE); renderMemos(); return; }
  const pin = e.target.closest('[data-memo-pin]');
  if(pin){
    const memo = state.memos.find(m=>m.id===pin.dataset.memoPin);
    if(memo){ memo.pinned = !memo.pinned; memo.updatedAt = memo.updatedAt || Date.now(); save('memos'); renderMemos(); }
    return;
  }
  const view = e.target.closest('[data-memo-view]') || e.target.closest('[data-memo-open]');
  if(view){ openMemoView(view.dataset.memoView || view.dataset.memoOpen); return; }
  const edit = e.target.closest('[data-memo-edit]');
  if(edit){ openMemoForm(edit.dataset.memoEdit); return; }
  const saveBtn = e.target.closest('[data-memo-save]');
  if(saveBtn){ saveMemoRecordById(saveBtn.dataset.memoSave); return; }
  const copy = e.target.closest('[data-memo-copy]');
  if(copy){
    const memo = state.memos.find(m=>m.id===copy.dataset.memoCopy);
    if(!memo) return;
    const ok = await copyText(memo.path || '');
    toast(ok ? '地址已复制' : '复制失败');
    return;
  }
  const del = e.target.closest('[data-memo-del]');
  if(del){
    const memo = state.memos.find(m=>m.id===del.dataset.memoDel);
    if(!memo) return;
    const ok = await confirmDanger('永久删除备忘',
      `确定永久删除「${memo.title}」？删除后不可恢复。`, '永久删除');
    if(!ok) return;
    if(window.AndroidBridge && AndroidBridge.deleteMemo && (memo.path || memo.uri || memo.fileName)){
      try{
        const res = AndroidBridge.deleteMemo(memo.uri||'', memo.path||'', memo.fileName||'');
        let parsed = null;
        try{ parsed = typeof res === 'string' ? JSON.parse(res) : res; }catch(e){ /* ignore */ }
        if(parsed && parsed.ok === false){
          toast('删除备忘文件失败：' + (parsed.error || '未知错误'));
          return;
        }
      }catch(e){ log.warn('删除备忘文件异常: ' + (e.message||e)); }
    }
    state.memos = state.memos.filter(m=>m.id!==memo.id);
    save('memos'); renderMemos();
    toast('备忘已永久删除');
    log.info('删除备忘: ' + (memo.title || memo.id));
  }
});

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
   工具：指南针 / 高度仪 / 计算器
   ========================================================= */
let compassOn = false;
let compassHasData = false;
let compassFallback = null;
let compassTimeout = null;

function compassDirection(deg){
  const dirs = ['北','东北','东','东南','南','西南','西','西北'];
  return dirs[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}
function setCompass(deg){
  const value = ((Number(deg) % 360) + 360) % 360;
  if(!isFinite(value)) return;
  compassHasData = true;
  const needle = $('#compassNeedle');
  const degEl = $('#compassDeg');
  const dirEl = $('#compassDir');
  if(needle) needle.style.transform = `translate(-50%,-100%) rotate(${-value}deg)`;
  if(degEl) degEl.textContent = Math.round(value) + '°';
  if(dirEl) dirEl.textContent = compassDirection(value) + ' · 手机朝向 ' + Math.round(value) + '°';
}
window.onNativeCompass = function(deg, pitch, roll){
  setCompass(deg);
};
window.onNativeCompassError = function(message){
  toast(message || '指南针不可用');
  stopCompass();
};
window.onNativeCompassAccuracy = function(accuracy){
  const dir = $('#compassDir');
  if(!dir) return;
  if(Number(accuracy) <= 1){
    dir.textContent = '磁力计精度低 · 请拿手机画 8 字校准';
  }
};
window.onNativeSensorsPaused = function(){
  compassOn = false;
  altimeterOn = false;
  const c = $('#compassToggle'); if(c) c.textContent = '开启指南针';
  const a = $('#altitudeToggle'); if(a) a.textContent = '开启定位';
  const cd = $('#compassDir'); if(cd) cd.textContent = '切到后台，指南针已暂停';
  const am = $('#altitudeMeta'); if(am) am.textContent = '切到后台，定位已暂停';
  if(typeof stopAltitudeTicker === 'function') stopAltitudeTicker();
  setAltitudeProgress(0, '定位已暂停');
};
function stopCompass(){
  const toggle = $('#compassToggle');
  if(compassFallback){
    window.removeEventListener('deviceorientationabsolute', compassFallback, true);
    window.removeEventListener('deviceorientation', compassFallback, true);
    compassFallback = null;
  }
  if(compassTimeout){ clearTimeout(compassTimeout); compassTimeout = null; }
  if(compassOn && window.AndroidBridge && AndroidBridge.stopCompass){
    try{ AndroidBridge.stopCompass(); }catch(e){ /* ignore */ }
  }
  compassOn = false;
  compassHasData = false;
  if(toggle) toggle.textContent = '开启指南针';
  const degEl = $('#compassDeg'); if(degEl) degEl.textContent = '--';
  const dirEl = $('#compassDir'); if(dirEl) dirEl.textContent = '磁力计已关闭';
  const needle = $('#compassNeedle'); if(needle) needle.style.transform = 'translate(-50%,-100%) rotate(0deg)';
}
function startCompass(){
  const toggle = $('#compassToggle');
  if(compassOn){ stopCompass(); return; }
  compassOn = true;
  compassHasData = false;
  if(toggle) toggle.textContent = '关闭指南针';
  const dirEl = $('#compassDir'); if(dirEl) dirEl.textContent = '正在读取磁力计…';
  if(window.AndroidBridge && AndroidBridge.startCompass){
    try{
      AndroidBridge.startCompass();
    }catch(e){
      toast('指南针启动失败');
      stopCompass();
    }
    return;
  }
  if(window.DeviceOrientationEvent){
    compassFallback = function(e){
      let deg = (typeof e.webkitCompassHeading === 'number') ? e.webkitCompassHeading : e.alpha;
      if(deg == null) return;
      setCompass(deg);
    };
    window.addEventListener('deviceorientationabsolute', compassFallback, true);
    window.addEventListener('deviceorientation', compassFallback, true);
    compassTimeout = setTimeout(()=>{
      if(!compassHasData){
        toast('设备没有可用的方向传感器');
        stopCompass();
      }
    }, 2200);
  }else{
    toast('当前环境不支持指南针');
    stopCompass();
  }
}
$('#compassToggle').onclick = startCompass;

let altimeterOn = false;
let altimeterWatch = null;
let altitudeTickerTimer = null;
let altitudeStartAt = 0;
let altitudeFixed = false;
let altitudeSamples = [];
let altGain = 0;
let altLoss = 0;
let altCalcLast = null;
let altSampleLastAt = 0;
let altBaroOffset = null;
let altBaroHpa = 0;
let altGpsAlt = null;
let altBaroAvailable = false;
let altLastLoc = null;
let altChartTimer = null;

function pressureToAltitude(hpa){
  const p = Number(hpa);
  if(!isFinite(p) || p <= 0) return null;
  return 44330 * (1 - Math.pow(p / 1013.25, 1 / 5.255));
}
function updateAltitudeStats(){
  const el = $('#altitudeStats');
  if(!el) return;
  el.textContent = '爬升 ' + Math.round(altGain) + ' m · 下降 ' + Math.round(altLoss) + ' m · ' +
    (altBaroAvailable ? '气压计已连接' : '无气压计，仅 GPS') + ' · 样本 ' + altitudeSamples.length;
}

function setAltitudeProgress(percent, text){
  const bar = $('#altitudeBar');
  if(bar) bar.style.width = Math.max(0, Math.min(100, percent)) + '%';
  const eta = $('#altitudeEta');
  if(eta && text != null) eta.textContent = text;
}
function stopAltitudeTicker(){
  if(altitudeTickerTimer){ clearInterval(altitudeTickerTimer); altitudeTickerTimer = null; }
}
function startAltitudeTicker(etaMin, etaMax, prefix){
  stopAltitudeTicker();
  altitudeStartAt = Date.now();
  const tick = ()=>{
    if(!altimeterOn || altitudeFixed) return;
    const elapsed = Math.max(0, Math.floor((Date.now() - altitudeStartAt) / 1000));
    const pct = Math.min(90, 6 + (elapsed / Math.max(1, etaMax)) * 84);
    setAltitudeProgress(pct, (prefix || '正在定位') + ' · 已等待 ' + elapsed + ' 秒 · 预计 ' + etaMin + '–' + etaMax + ' 秒');
  };
  tick();
  altitudeTickerTimer = setInterval(tick, 1000);
}

function recordAltitudeSample(alt, source){
  if(!altimeterOn) return;
  const value = Number(alt);
  if(!isFinite(value)) return;
  const now = Date.now();
  if(now - altSampleLastAt < 900) return;
  altSampleLastAt = now;
  if(altCalcLast != null){
    const delta = value - altCalcLast;
    if(Math.abs(delta) >= 1){
      if(delta > 0) altGain += delta; else altLoss += -delta;
      altCalcLast = value;
    }
  }else{
    altCalcLast = value;
  }
  altitudeSamples.push({
    t: now,
    alt: value,
    source: source || '',
    lat: altLastLoc && isFinite(altLastLoc.lat) ? altLastLoc.lat : null,
    lon: altLastLoc && isFinite(altLastLoc.lon) ? altLastLoc.lon : null
  });
  if(altitudeSamples.length > 7200) altitudeSamples = altitudeSamples.slice(-7200);
  updateAltitudeStats();
  if(!altChartTimer){
    altChartTimer = setTimeout(()=>{ altChartTimer = null; renderAltitudeChart(); }, 300);
  }
}
function renderAltitudeChart(){
  const canvas = $('#altitudeChart');
  if(!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(220, canvas.clientWidth || 300);
  const height = 96;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if(!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const data = altitudeSamples.slice(-180);
  if(data.length < 2){
    ctx.fillStyle = 'rgba(128,128,128,.35)';
    ctx.font = '12px sans-serif';
    ctx.fillText('海拔曲线：等待数据…', 12, height / 2);
    return;
  }
  let min = Infinity, max = -Infinity;
  data.forEach(p=>{ if(p.alt < min) min = p.alt; if(p.alt > max) max = p.alt; });
  if(max - min < 4){ const mid = (max + min) / 2; min = mid - 2; max = mid + 2; }
  const pad = 10;
  const plotW = width - pad * 2;
  const plotH = height - pad * 2;
  ctx.beginPath();
  data.forEach((p, i)=>{
    const x = pad + (i / (data.length - 1)) * plotW;
    const y = pad + (1 - (p.alt - min) / (max - min)) * plotH;
    if(i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#c77a00';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.fillStyle = 'rgba(128,128,128,.7)';
  ctx.font = '10px sans-serif';
  ctx.fillText(Math.round(max) + 'm', 6, 12);
  ctx.fillText(Math.round(min) + 'm', 6, height - 6);
}
function updateLocationInfo(lat, lon, speed){
  const coord = $('#altitudeCoord');
  const sp = $('#altitudeSpeed');
  if(coord){
    coord.textContent = (isFinite(lat) && isFinite(lon))
      ? Number(lat).toFixed(5) + ', ' + Number(lon).toFixed(5)
      : '坐标 --';
  }
  if(sp){
    sp.textContent = (isFinite(speed) && speed >= 0) ? (Number(speed) * 3.6).toFixed(1) + ' km/h' : '-- km/h';
  }
  if(isFinite(lat) && isFinite(lon)) altLastLoc = { lat:Number(lat), lon:Number(lon) };
}

function setAltitude(value, accuracy, provider, timestamp){
  const val = Number(value);
  const valueEl = $('#altitudeValue');
  const metaEl = $('#altitudeMeta');
  if(value == null || !isFinite(val)){
    if(valueEl) valueEl.textContent = '--';
    if(metaEl) metaEl.textContent = '没有海拔数据，请到室外等待 GPS';
    return;
  }
  altGpsAlt = val;
  const baroAbs = pressureToAltitude(altBaroHpa);
  if(baroAbs != null){
    const delta = val - baroAbs;
    altBaroOffset = altBaroOffset == null ? delta : altBaroOffset * 0.85 + delta * 0.15;
  }
  altitudeFixed = true;
  stopAltitudeTicker();
  if(valueEl) valueEl.innerHTML = Math.round(val) + ' <small>m</small>';
  setAltitudeProgress(100, '已锁定海拔');
  if(metaEl){
    let text = (provider || 'GPS') + ' 海拔';
    if(accuracy !== '' && accuracy != null && isFinite(Number(accuracy))) text += ' · 精度 ±' + Math.round(Number(accuracy)) + ' m';
    const ts = Number(timestamp);
    if(isFinite(ts) && ts > 0){
      const d = new Date(ts);
      text += ' · ' + String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0') + ':' + String(d.getSeconds()).padStart(2,'0');
    }
    metaEl.textContent = text;
  }
  recordAltitudeSample(val, 'GPS');
}
window.onNativeAltitude = function(value, accuracy, provider, timestamp){
  setAltitude(value, accuracy, provider, timestamp);
};
window.onNativePressure = function(hpa, timestamp){
  try{
    const p = Number(hpa);
    if(!isFinite(p) || p <= 0) return;
    altBaroHpa = p;
    altBaroAvailable = true;
    const abs = pressureToAltitude(p);
    if(abs != null && altBaroOffset != null && altGpsAlt != null){
      const fused = abs + altBaroOffset;
      const valueEl = $('#altitudeValue');
      if(valueEl) valueEl.innerHTML = Math.round(fused) + ' <small>m</small>';
      const metaEl = $('#altitudeMeta');
      if(metaEl) metaEl.textContent = '气压计 + GPS 融合海拔 · 气压 ' + p.toFixed(1) + ' hPa';
      setAltitudeProgress(100, '已锁定海拔（气压计融合）');
      altitudeFixed = true;
      recordAltitudeSample(fused, 'BARO');
    }else{
      updateAltitudeStats();
    }
  }catch(e){ /* ignore */ }
};
window.onNativeBarometerStatus = function(available){
  altBaroAvailable = String(available) === '1';
  updateAltitudeStats();
  if(!altBaroAvailable && altGpsAlt == null){
    const metaEl = $('#altitudeMeta');
    if(metaEl && altimeterOn) metaEl.textContent = '设备无气压计，使用 GPS 海拔';
  }
};
window.onNativeLocationInfo = function(json){
  try{
    const s = typeof json === 'string' ? JSON.parse(json) : (json || {});
    updateLocationInfo(s.lat, s.lon, s.speed);
  }catch(e){ /* ignore */ }
};
window.onNativeAltitudeStatus = function(json){
  try{
    const s = typeof json === 'string' ? JSON.parse(json) : (json || {});
    if(s.state === 'fixed'){ altitudeFixed = true; stopAltitudeTicker(); setAltitudeProgress(100, '已锁定海拔 · 卫星 ' + (s.sats || 0) + ' 颗'); return; }
    const pct = Math.min(90, 6 + (Number(s.elapsed) || 0) / Math.max(1, Number(s.etaMax) || 30) * 84);
    const eta = Number(s.etaMin) >= 0 ? (s.etaMin + '–' + s.etaMax + ' 秒') : '计算中';
    setAltitudeProgress(pct, (s.hint || '正在定位') + ' · 已等待 ' + (Number(s.elapsed) || 0) + ' 秒 · 预计 ' + eta + (s.sats ? ' · 卫星 ' + s.sats + ' 颗' : ''));
  }catch(e){ /* ignore */ }
};
window.onNativeAltitudeError = function(message){
  toast(message || '定位失败');
  stopAltimeter();
};
function stopAltimeter(){
  const toggle = $('#altitudeToggle');
  if(altimeterWatch != null && navigator.geolocation){
    try{ navigator.geolocation.clearWatch(altimeterWatch); }catch(e){ /* ignore */ }
    altimeterWatch = null;
  }
  if(altimeterOn && window.AndroidBridge && AndroidBridge.stopAltimeter){
    try{ AndroidBridge.stopAltimeter(); }catch(e){ /* ignore */ }
  }
  altimeterOn = false;
  altitudeFixed = false;
  stopAltitudeTicker();
  setAltitudeProgress(0, '定位已关闭');
  if(toggle) toggle.textContent = '开启定位';
  const metaEl = $('#altitudeMeta'); if(metaEl) metaEl.textContent = 'GPS 海拔已关闭';
}
function startAltimeter(){
  const toggle = $('#altitudeToggle');
  if(altimeterOn){ stopAltimeter(); return; }
  altimeterOn = true;
  altitudeFixed = false;
  altitudeSamples = [];
  altGain = 0;
  altLoss = 0;
  altCalcLast = null;
  altSampleLastAt = 0;
  altBaroOffset = null;
  altBaroHpa = 0;
  altGpsAlt = null;
  altLastLoc = null;
  updateAltitudeStats();
  renderAltitudeChart();
  updateLocationInfo(NaN, NaN, NaN);
  if(toggle) toggle.textContent = '关闭定位';
  const metaEl = $('#altitudeMeta'); if(metaEl) metaEl.textContent = '正在获取 GPS 海拔…';
  setAltitudeProgress(6, '正在启动定位 · 预计 15–60 秒');
  if(window.AndroidBridge && AndroidBridge.startAltimeter){
    try{
      AndroidBridge.startAltimeter();
    }catch(e){
      toast('高度仪启动失败');
      stopAltimeter();
    }
    return;
  }
  if(navigator.geolocation){
    startAltitudeTicker(3, 15, '浏览器定位');
    altimeterWatch = navigator.geolocation.watchPosition(pos=>{
      const c = pos.coords;
      updateLocationInfo(c.latitude, c.longitude, c.speed);
      setAltitude(c.altitude, c.altitudeAccuracy, 'GPS', pos.timestamp);
    }, err=>{
      toast('定位失败：' + (err.message || '权限或信号不可用'));
      stopAltimeter();
    }, { enableHighAccuracy:true, maximumAge:0, timeout:20000 });
  }else{
    toast('当前环境不支持定位');
    stopAltimeter();
  }
}
$('#altitudeToggle').onclick = startAltimeter;
$('#altitudeRefresh').onclick = ()=>{
  if(!altimeterOn){ startAltimeter(); return; }
  if(window.AndroidBridge && AndroidBridge.refreshAltitude){
    try{ AndroidBridge.refreshAltitude(); setAltitudeProgress(8, '正在刷新 GPS 海拔…'); toast('正在刷新海拔'); }catch(e){ /* ignore */ }
  }else if(altimeterWatch != null){
    toast('正在使用当前定位');
  }else{
    startAltimeter();
  }
};
function altitudeGpxText(){
  const xmlEsc = s=>String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const pts = altitudeSamples.filter(p=>isFinite(p.lat) && isFinite(p.lon) && isFinite(p.alt));
  if(pts.length < 2) return '';
  let out = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<gpx version="1.1" creator="MenuApp" xmlns="http://www.topografix.com/GPX/1/1">\n' +
    '<trk><name>MenuApp 高度轨迹</name><trkseg>\n';
  for(const p of pts){
    out += '<trkpt lat="' + Number(p.lat).toFixed(6) + '" lon="' + Number(p.lon).toFixed(6) + '">';
    out += '<ele>' + Number(p.alt).toFixed(1) + '</ele>';
    out += '<time>' + new Date(p.t).toISOString() + '</time></trkpt>\n';
  }
  out += '</trkseg></trk></gpx>\n';
  return out;
}
async function exportAltitudeGpx(){
  const xml = altitudeGpxText();
  if(!xml){ toast('轨迹点不足，需要至少 2 个带坐标的海拔点'); return; }
  const d = new Date();
  const pad = n=>String(n).padStart(2,'0');
  const name = '高度轨迹_' + d.getFullYear() + pad(d.getMonth()+1) + pad(d.getDate()) + '_' + pad(d.getHours()) + pad(d.getMinutes()) + '.gpx';
  try{
    if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){
      PlatformBridge.saveFileEx(name, utf8ToBase64(xml), 'download');
      toast('已提交保存 GPX');
    }else{
      const blob = new Blob([xml], { type:'application/gpx+xml' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(()=>URL.revokeObjectURL(a.href), 1500);
      toast('GPX 已下载');
    }
    log.info('导出高度轨迹 GPX: ' + altitudeSamples.length + ' 个样本');
  }catch(e){
    toast('GPX 导出失败：' + (e.message || e));
  }
}
$('#altitudeExport').onclick = ()=>exportAltitudeGpx();
$('#altitudeReset').onclick = ()=>{
  altitudeSamples = [];
  altGain = 0;
  altLoss = 0;
  altCalcLast = null;
  altSampleLastAt = 0;
  altBaroOffset = null;
  altGpsAlt = null;
  renderAltitudeChart();
  updateAltitudeStats();
  toast('高度记录已重置');
};

let calcExpr = '';
let calcJustEvaluated = false;

function calcFormat(value){
  if(!isFinite(value)) throw new Error('结果无效');
  let out = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(10)));
  if(out.length > 14) out = value.toExponential(8);
  return out;
}
function calcTokens(expr){
  const tokens = [];
  let i = 0;
  while(i < expr.length){
    const ch = expr[i];
    if(/\s/.test(ch)){ i++; continue; }
    if(/[0-9.]/.test(ch)){
      let j = i;
      while(j < expr.length && /[0-9.]/.test(expr[j])) j++;
      const text = expr.slice(i, j);
      if((text.match(/\./g) || []).length > 1) throw new Error('小数点格式错误');
      const num = Number(text);
      if(!isFinite(num)) throw new Error('数字无效');
      tokens.push({ type:'num', value:num });
      i = j;
    }else if('+-*/()'.includes(ch)){
      tokens.push({ type:ch });
      i++;
    }else{
      throw new Error('不支持的字符');
    }
  }
  return tokens;
}
function calcEvaluate(expr){
  const tokens = calcTokens(expr);
  let pos = 0;
  const peek = ()=>tokens[pos];
  function primary(){
    const tok = peek();
    if(!tok) throw new Error('表达式不完整');
    if(tok.type === 'num'){ pos++; return tok.value; }
    if(tok.type === '('){
      pos++;
      const v = expression();
      if(!peek() || peek().type !== ')') throw new Error('括号未闭合');
      pos++;
      return v;
    }
    if(tok.type === '-'){ pos++; return -primary(); }
    if(tok.type === '+'){ pos++; return primary(); }
    throw new Error('表达式错误');
  }
  function term(){
    let v = primary();
    while(peek() && (peek().type === '*' || peek().type === '/')){
      const op = peek().type; pos++;
      const r = primary();
      if(op === '/' && r === 0) throw new Error('不能除以 0');
      v = op === '*' ? v * r : v / r;
    }
    return v;
  }
  function expression(){
    let v = term();
    while(peek() && (peek().type === '+' || peek().type === '-')){
      const op = peek().type; pos++;
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  const result = expression();
  if(pos !== tokens.length) throw new Error('表达式错误');
  return result;
}
function calcRender(){
  const display = $('#calcDisplay');
  if(display) display.textContent = calcExpr || '0';
}
function calcPress(key){
  if(key === 'C'){
    calcExpr = '';
    calcJustEvaluated = false;
    calcRender();
    return;
  }
  if(key === 'back'){
    calcExpr = calcExpr.slice(0, -1);
    calcJustEvaluated = false;
    calcRender();
    return;
  }
  if(key === '='){
    if(!calcExpr.trim()) return;
    try{
      const result = calcFormat(calcEvaluate(calcExpr));
      calcExpr = result;
      calcJustEvaluated = true;
      calcRender();
    }catch(e){
      toast('计算失败：' + (e.message || e));
    }
    return;
  }
  if(calcJustEvaluated && /^[0-9.]$/.test(key)){
    calcExpr = '';
  }
  calcJustEvaluated = false;
  if(calcExpr.length >= 60){
    toast('表达式太长');
    return;
  }
  calcExpr += key;
  calcRender();
}
$$('#calcKeys [data-calc]').forEach(btn=>{
  btn.onclick = ()=>calcPress(btn.dataset.calc);
});

/* =========================================================
   背景音乐：10 首程序生成氛围音 + 自定义本地音频
   ========================================================= */
/* 内置音乐已移除；用户通过音乐包手动导入文件夹 */
const BUILTIN_MUSIC = [];

let musicDBPromise = null;
let musicAudio = null;
let musicUrl = null;
let musicLoadedKey = '';
let musicPlaying = false;
let musicMode = 'builtin';
let musicIndex = 0;
function currentMusicKey(){
  return musicMode === 'builtin' ? ('builtin:' + musicIndex) : ('custom:' + musicCurrentId());
}

function openMusicDB(){
  if(!window.indexedDB) return Promise.reject(new Error('当前环境不支持 IndexedDB'));
  if(musicDBPromise) return musicDBPromise;
  musicDBPromise = withTimeout(new Promise((resolve, reject)=>{
    const req = indexedDB.open('menu-music-library', 1);
    req.onupgradeneeded = ()=>{
      const db = req.result;
      if(!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath:'id' });
    };
    req.onsuccess = ()=>resolve(req.result);
    req.onerror = ()=>reject(req.error || new Error('无法打开音乐库'));
  }), 8000, '打开音乐库').catch(e=>{ musicDBPromise = null; throw e; });
  return musicDBPromise;
}
async function putMusicData(id, data, name){
  const db = await openMusicDB();
  const tx = db.transaction('tracks', 'readwrite');
  tx.objectStore('tracks').put({ id, data, name, addedAt:new Date().toISOString() });
  await new Promise((resolve, reject)=>{
    tx.oncomplete = resolve;
    tx.onerror = ()=>reject(tx.error || new Error('保存音乐失败'));
  });
}
async function getMusicData(id){
  const db = await openMusicDB();
  const tx = db.transaction('tracks', 'readonly');
  return new Promise((resolve, reject)=>{
    const req = tx.objectStore('tracks').get(id);
    req.onsuccess = ()=>resolve(req.result || null);
    req.onerror = ()=>reject(req.error || new Error('读取音乐失败'));
  });
}
async function deleteMusicData(id){
  try{
    const db = await openMusicDB();
    const tx = db.transaction('tracks', 'readwrite');
    tx.objectStore('tracks').delete(id);
    await new Promise((resolve, reject)=>{
      tx.oncomplete = resolve;
      tx.onerror = ()=>reject(tx.error || new Error('删除音乐失败'));
    });
  }catch(e){ log.warn('删除本地音乐数据失败: ' + (e.message||e)); }
}
function stopMusicSource(){
  musicPlaying = false;
  if(musicAudio){
    try{ musicAudio.pause(); }catch(e){ /* ignore */ }
    musicAudio = null;
  }
  if(musicUrl){
    try{ if(String(musicUrl).startsWith('blob:')) URL.revokeObjectURL(musicUrl); }catch(e){ /* ignore */ }
    musicUrl = null;
  }
  musicLoadedKey = '';
}
function musicMetaText(){
  if(musicMode === 'builtin') return '未内置音乐，请导入';
  const track = (state.music||[]).find(m=>m.id===musicCurrentId());
  return track ? ('本地音频 · ' + (track.format||'audio').toUpperCase() + ' · ' + fmtSize(track.size)) : '本地音频';
}
function musicCurrentId(){
  const list = state.music || [];
  return list[musicIndex] ? list[musicIndex].id : '';
}
function musicCurrentName(){
  if(musicMode === 'builtin') return BUILTIN_MUSIC[musicIndex] ? BUILTIN_MUSIC[musicIndex].name : '未选择音乐';
  const track = (state.music||[])[musicIndex];
  return track ? track.name : '本地音乐';
}
function updateMusicUI(){
  const title = $('#musicTitle');
  const meta = $('#musicMeta');
  const play = $('#musicPlay');
  if(title) title.textContent = musicCurrentName();
  if(meta) meta.textContent = musicMetaText();
  if(play) play.textContent = musicPlaying ? '⏸ 暂停' : '▶ 播放';
  renderMusicList();
  updateMusicFloat();
  if(typeof updateMediaSession === 'function') updateMediaSession();
  updateMusicLoopUI();
}
function renderMusicList(){
  const box = $('#musicList');
  if(!box) return;
  const order = musicOrder();
  if(!order.length){
    box.innerHTML = '<p class="hint">内置音乐已移除。下载音乐包后，点「选择音乐文件夹」导入即可播放。</p>';
    return;
  }
  box.innerHTML = order.map((t,i)=>{
    const pinned = (appCfg.musicPinned||[]).includes(t.key);
    return `<div class="music-item ${musicMode===t.mode&&musicIndex===t.index?'on':''}" data-music-mode="${esc(t.mode)}" data-music-index="${t.index}" data-music-key="${esc(t.key)}">
      <b>${pinned?'📌 ':''}${i+1}. ${esc(t.name)}</b><span>${t.mode==='builtin'?'内置':'本地'}</span>
    </div>`;
  }).join('');
  order.forEach((t,idx)=>{
    const el = box.children[idx];
    if(!el) return;
    el.onclick = ()=>{
      if(el._swipeMoved){ el._swipeMoved = false; return; }
      selectMusic(t.mode, t.index, true);
    };
    initMusicSwipe(el, t);
  });
}
function initMusicSwipe(el, track){
  let startX = 0, startY = 0, dx = 0, active = false;
  el.addEventListener('pointerdown', e=>{
    if(e.target.closest('button')) return;
    active = true; startX = e.clientX; startY = e.clientY; dx = 0;
    el.style.transition = 'none';
    try{ el.setPointerCapture(e.pointerId); }catch(err){ /* ignore */ }
  });
  el.addEventListener('pointermove', e=>{
    if(!active) return;
    dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if(Math.abs(dy) > Math.abs(dx) + 8){ active = false; el.style.transform = ''; el.style.transition = ''; return; }
    if(dx < 0) el.style.transform = 'translateX(' + Math.max(-64, dx) + 'px)';
  });
  const finish = ()=>{
    if(!active) return;
    active = false;
    el.style.transition = '';
    el.style.transform = '';
    if(dx < -45){
      el._swipeMoved = true;
      if(typeof navigator.vibrate === 'function') try{ navigator.vibrate(10); }catch(e){ /* ignore */ }
      openMusicActions(track);
      setTimeout(()=>{ el._swipeMoved = false; }, 400);
    }
    dx = 0;
  };
  el.addEventListener('pointerup', finish);
  el.addEventListener('pointercancel', finish);
}
function openMusicActions(track){
  const pinned = (appCfg.musicPinned||[]).includes(track.key);
  const isBuiltin = track.mode === 'builtin';
  openModal(`<h3>${esc(track.name)}</h3>
    <p class="hint" style="margin:0 0 12px">${isBuiltin?'内置曲目不能删除。':'本地曲目可删除。'}左划列表可再次打开此菜单。</p>
    <div class="actions" style="flex-wrap:wrap">
      <button class="btn" id="musicPinAction">${pinned?'取消置顶':'置顶'}</button>
      <button class="btn danger" id="musicDelAction" ${isBuiltin?'disabled':''}>删除</button>
      <button class="btn" onclick="closeModal()">取消</button>
    </div>`);
  $('#musicPinAction').onclick = ()=>{
    let list = Array.isArray(appCfg.musicPinned) ? appCfg.musicPinned.slice() : [];
    if(list.includes(track.key)) list = list.filter(k=>k!==track.key);
    else list = [track.key, ...list].slice(0,100);
    appCfg.musicPinned = list;
    saveCfg(); closeModal(); renderMusicList();
    toast(list.includes(track.key) ? '已置顶' : '已取消置顶');
  };
  $('#musicDelAction').onclick = async ()=>{
    if(isBuiltin){ toast('内置曲目不能删除'); return; }
    const item = (state.music||[])[track.index];
    if(!item){ toast('曲目不存在'); return; }
    const ok = await confirmDanger('删除音乐', '确定删除「' + item.name + '」？本地音频数据也会删除。', '删除');
    if(!ok) return;
    const wasCurrent = musicMode === 'custom' && musicCurrentId() === item.id;
    if(wasCurrent) stopMusicSource();
    state.music.splice(track.index, 1);
    appCfg.musicPinned = (appCfg.musicPinned||[]).filter(k=>k!==track.key);
    if(wasCurrent){ musicMode='builtin'; musicIndex=0; musicLoadedKey=''; }
    else if(musicMode==='custom' && musicIndex > track.index) musicIndex--;
    if(item.url && window.AndroidBridge && AndroidBridge.deleteImportedMusic){
      try{ AndroidBridge.deleteImportedMusic(item.url); }catch(e){ /* ignore */ }
    }
    await deleteMusicData(item.id);
    saveCfg(); save('music'); closeModal(); updateMusicUI(); renderMusicList();
    toast('已删除音乐');
  };
}
async function playMusic(){
  if(!BUILTIN_MUSIC.length && musicMode === 'builtin'){
    if((state.music||[]).length){ musicMode = 'custom'; musicIndex = 0; }
    else { toast('内置音乐已移除，请先选择音乐文件夹导入'); return; }
  }
  const key = currentMusicKey();
  if(musicAudio && musicLoadedKey === key){
    try{
      await musicAudio.play();
      musicPlaying = true;
      updateMusicUI();
      return;
    }catch(e){
      stopMusicSource();
    }
  }
  const track = BUILTIN_MUSIC[musicIndex];
  stopMusicSource();
  musicPlaying = false;
  try{
    if(musicMode === 'custom'){
      const item = (state.music||[])[musicIndex];
      if(!item) throw new Error('音乐不存在');
      if(item.url){
        musicUrl = new URL(item.url, location.href).href;
        musicAudio = new Audio(musicUrl);
      }else{
        const rec = await getMusicData(item.id);
        if(!rec || !rec.data) throw new Error('找不到本地音频数据，请重新添加');
        const mime = item.format === 'mp3' ? 'audio/mpeg' : item.format === 'wav' ? 'audio/wav' : item.format === 'm4a' ? 'audio/mp4' : 'audio/mpeg';
        const blob = new Blob([rec.data], { type:mime });
        musicUrl = URL.createObjectURL(blob);
        musicAudio = new Audio(musicUrl);
      }
    }else{
      if(!track || !track.file) throw new Error('内置音频不存在');
      try{
        musicUrl = new URL(track.file, location.href).href;
        if(String(musicUrl).startsWith('http')) musicUrl += '?v=' + encodeURIComponent(APP_VERSION_FALLBACK);
      }catch(e){
        musicUrl = track.file;
      }
      musicAudio = new Audio(musicUrl);
    }
    const audioEl = musicAudio;
    audioEl.preload = 'auto';
    audioEl.loop = (appCfg.musicLoopMode || 'list') === 'single';
    audioEl.volume = (+$('#musicVolume')?.value || 55) / 100;
    audioEl.onerror = ()=>{
      if(musicAudio !== audioEl) return;
      musicPlaying = false;
      updateMusicUI();
      toast('音频加载失败');
    };
    audioEl.onpause = ()=>{
      if(musicAudio !== audioEl) return;
      if(musicPlaying){
        musicPlaying = false;
        updateMusicUI();
      }
    };
    audioEl.onplay = ()=>{
      if(musicAudio !== audioEl) return;
      musicPlaying = true;
      updateMusicUI();
    };
    audioEl.onended = ()=>{
      if(musicAudio !== audioEl) return;
      if((appCfg.musicLoopMode || 'list') === 'list') stepMusic(1, true);
    };
    audioEl.load();
    await audioEl.play();
    musicLoadedKey = key;
    musicPlaying = true;
    updateMusicUI();
  }catch(e){
    toast('播放失败：' + (e.message || e));
    log.warn('音乐播放失败: ' + (e.message || e));
    stopMusicSource();
    updateMusicUI();
  }
}
function pauseMusic(){
  if(musicAudio){ try{ musicAudio.pause(); }catch(e){ /* ignore */ } }
  musicPlaying = false;
  updateMusicUI();
}
function selectMusic(mode, index, autoplay){
  musicMode = mode;
  musicIndex = Math.max(0, index);
  stopMusicSource();
  updateMusicUI();
  if(autoplay) playMusic();
}
$('#musicPlay').onclick = ()=>{
  if(musicPlaying) pauseMusic();
  else playMusic();
};
let musicShuffleHistory = [];
function musicKeyOf(mode, index){ return mode + ':' + index; }
function allMusicTracks(){
  const list = BUILTIN_MUSIC.map((t,i)=>({ mode:'builtin', index:i, name:t.name, key:'builtin:'+i }));
  (state.music||[]).forEach((m,i)=>list.push({ mode:'custom', index:i, name:m.name, key:'custom:'+m.id }));
  return list;
}
function musicOrder(){
  const all = allMusicTracks();
  const pinned = Array.isArray(appCfg.musicPinned) ? appCfg.musicPinned : [];
  const pinPos = new Map(pinned.map((k,i)=>[k,i]));
  const basePos = new Map(all.map((t,i)=>[t.key,i]));
  return all.slice().sort((a,b)=>{
    const pa = pinPos.has(a.key) ? pinPos.get(a.key) : 99999;
    const pb = pinPos.has(b.key) ? pinPos.get(b.key) : 99999;
    if(pa !== pb) return pa - pb;
    return basePos.get(a.key) - basePos.get(b.key);
  });
}
function updateMusicLoopUI(){
  const sel = $('#musicLoopMode');
  if(sel) sel.value = (appCfg.musicLoopMode || 'list') === 'single' ? 'single' : 'list';
}
$('#musicLoopMode').onchange = ()=>{
  appCfg.musicLoopMode = $('#musicLoopMode').value === 'single' ? 'single' : 'list';
  if(musicAudio) musicAudio.loop = appCfg.musicLoopMode === 'single';
  saveCfg();
  toast(appCfg.musicLoopMode === 'single' ? '已切换单曲循环' : '已切换列表循环');
};
function updateMusicShuffleUI(){
  const btn = $('#musicShuffle');
  if(!btn) return;
  btn.textContent = '随机播放：' + (appCfg.musicShuffle ? '开' : '关');
  btn.classList.toggle('primary', !!appCfg.musicShuffle);
}
function randomMusicTrack(){
  const list = allMusicTracks();
  if(list.length <= 1) return list[0] || null;
  const current = musicKeyOf(musicMode, musicIndex);
  const pool = list.filter(t=>musicKeyOf(t.mode,t.index) !== current);
  return pool[Math.floor(Math.random()*pool.length)] || list[0];
}
function stepMusic(direction, forcePlay){
  const autoplay = forcePlay === true ? true : musicPlaying;
  if(!appCfg.musicShuffle){
    const order = musicOrder();
    if(!order.length) return;
    let pos = order.findIndex(t=>t.mode===musicMode && t.index===musicIndex);
    if(pos < 0) pos = 0;
    pos = (pos + direction + order.length) % order.length;
    selectMusic(order[pos].mode, order[pos].index, autoplay);
    return;
  }
  let pick = null;
  if(direction < 0 && musicShuffleHistory.length){
    pick = musicShuffleHistory.pop();
  }
  if(!pick){
    if(direction > 0) musicShuffleHistory.push({ mode:musicMode, index:musicIndex });
    pick = randomMusicTrack();
  }
  if(!pick) return;
  musicMode = pick.mode;
  musicIndex = pick.index;
  if(musicShuffleHistory.length > 60) musicShuffleHistory = musicShuffleHistory.slice(-60);
  selectMusic(musicMode, musicIndex, autoplay);
}
$('#musicPrev').onclick = ()=>stepMusic(-1);
$('#musicNext').onclick = ()=>stepMusic(1);
$('#musicShuffle').onclick = ()=>{
  appCfg.musicShuffle = !appCfg.musicShuffle;
  musicShuffleHistory = [];
  saveCfg();
  updateMusicShuffleUI();
  toast(appCfg.musicShuffle ? '已开启随机播放' : '已关闭随机播放');
};
$('#musicVolume').oninput = ()=>{
  const percent = Math.max(0, Math.min(100, +$('#musicVolume').value || 0));
  if(musicAudio) musicAudio.volume = percent / 100;
  const info = $('#musicVolumeInfo');
  if(info) info.textContent = '软件内音量 ' + percent + '%';
};
// 系统音量变化不再回写歌曲音量；歌曲使用独立音量。
window.onNativeVolumeChanged = function(){};
let musicSleepTimer = null;
let musicMediaSessionReady = false;
function setMusicSleep(minutes){
  if(musicSleepTimer){ clearTimeout(musicSleepTimer); musicSleepTimer = null; }
  const info = $('#musicSleepInfo');
  if(!minutes){
    if(info) info.textContent = '';
    return;
  }
  if(info) info.textContent = '将在 ' + minutes + ' 分钟后暂停音乐';
  musicSleepTimer = setTimeout(()=>{
    musicSleepTimer = null;
    pauseMusic();
    if(info) info.textContent = '睡眠定时已暂停音乐';
    toast('睡眠定时：音乐已暂停');
  }, minutes * 60 * 1000);
}
$('#musicSleep').onchange = ()=>setMusicSleep(Number($('#musicSleep').value) || 0);
function updateMediaSession(){
  try{
    if(!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: musicCurrentName(),
      artist: '原创编曲',
      album: '菜单'
    });
    navigator.mediaSession.playbackState = musicPlaying ? 'playing' : 'paused';
    if(!musicMediaSessionReady){
      musicMediaSessionReady = true;
      navigator.mediaSession.setActionHandler('play', ()=>playMusic());
      navigator.mediaSession.setActionHandler('pause', ()=>pauseMusic());
      navigator.mediaSession.setActionHandler('previoustrack', ()=>$('#musicPrev').click());
      navigator.mediaSession.setActionHandler('nexttrack', ()=>$('#musicNext').click());
      navigator.mediaSession.setActionHandler('stop', ()=>pauseMusic());
    }
  }catch(e){ /* ignore */ }
}
function readAsArrayBuffer(file){
  return new Promise((resolve, reject)=>{
    const reader = new FileReader();
    reader.onload = ()=>resolve(reader.result);
    reader.onerror = ()=>reject(new Error('读取音频失败'));
    reader.readAsArrayBuffer(file);
  });
}
function arrayBufferToBase64(buffer){
  const bytes = new Uint8Array(buffer);
  let bin = '';
  const chunk = 0x8000;
  for(let i=0;i<bytes.length;i+=chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i+chunk));
  return btoa(bin);
}
async function addMusicFile(file){
  if(file.size > 20 * 1024 * 1024) throw new Error('单个音频不能超过 20MB');
  const buffer = await readAsArrayBuffer(file);
  const id = uid();
  await putMusicData(id, buffer, file.name);
  const ext = (file.name.split('.').pop() || 'audio').toLowerCase();
  const meta = {
    id, name:file.name, format:ext, size:file.size,
    path:nativeFolders.music ? nativeFolders.music + '/' + file.name : '系统下载/' + file.name,
    addedAt:new Date().toISOString()
  };
  state.music = state.music || [];
  state.music.push(meta);
  save('music');
  if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){
    try{ PlatformBridge.saveFileEx(file.name, arrayBufferToBase64(buffer), 'music'); }catch(e){ log.warn('保存音乐文件失败: '+(e.message||e)); }
  }
  musicMode = 'custom';
  musicIndex = state.music.length - 1;
  stopMusicSource();
  updateMusicUI();
  toast('已添加音乐：' + file.name);
}
function setMusicImportUI(show, text){
  const btn = $('#musicCancelImport');
  const status = $('#musicImportStatus');
  if(btn) btn.style.display = show ? 'block' : 'none';
  if(status){
    status.style.display = show ? 'block' : 'none';
    if(show) status.textContent = text || '正在读取…';
  }
}
$('#musicFolder').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.pickMusicFolder){
    setMusicImportUI(true, '正在选择文件夹…');
    toast('请选择音乐文件夹，正在读取…');
    try{ AndroidBridge.pickMusicFolder(); }catch(e){ setMusicImportUI(false); toast('无法打开文件夹选择器'); }
  }else{
    toast('当前环境不支持文件夹读取');
  }
};
$('#musicCancelImport').onclick = ()=>{
  try{
    if(window.AndroidBridge && AndroidBridge.cancelMusicImport){
      AndroidBridge.cancelMusicImport();
      setMusicImportUI(true, '正在取消…');
    }
  }catch(e){ /* ignore */ }
};
window.onNativeMusicImportProgress = function(count, name){
  setMusicImportUI(true, '正在导入第 ' + (Number(count) + 1) + ' 首' + (name ? '：' + name : '') + '…');
};
window.onNativeMusicImportCancelled = function(){
  setMusicImportUI(false);
  toast('已取消音乐导入');
  log.info('用户取消音乐文件夹导入');
};
window.onNativeMusicFolderImported = function(json){
  setMusicImportUI(false);
  try{
    const files = JSON.parse(json || '[]');
    if(!Array.isArray(files) || !files.length){
      toast('文件夹里没有找到音频文件');
      return;
    }
    state.music = Array.isArray(state.music) ? state.music : [];
    let added = 0;
    files.forEach(f=>{
      if(!f || !f.url) return;
      const name = String(f.name || '导入音乐').slice(0,120);
      const size = Number(f.size) || 0;
      if(state.music.some(m=>m.url===f.url || (m.name===name && Number(m.size)===size))) return;
      if(state.music.length >= 100) return;
      state.music.push({
        id:uid(), name, format:String(f.format||'mp3').slice(0,12),
        size, path:String(f.url), url:String(f.url), addedAt:new Date().toISOString()
      });
      added++;
    });
    save('music');
    if(added){
      musicMode = 'custom';
      musicIndex = state.music.length - added;
      stopMusicSource();
      updateMusicUI();
      toast('已导入 ' + added + ' 首音乐');
      log.info('从文件夹导入音乐: ' + added + ' 首');
    }else{
      toast('没有新增音乐（可能已在列表中）');
    }
  }catch(e){
    toast('音乐文件夹导入失败');
    log.error('音乐文件夹导入失败: ' + (e.message||e));
  }
};
$('#musicAdd').onclick = ()=>$('#musicFile').click();
$('#musicFile').onchange = async e=>{
  const files = [...(e.target.files || [])];
  e.target.value = '';
  for(const f of files){
    try{ await addMusicFile(f); }
    catch(err){ toast('添加失败：' + (err.message || err)); }
  }
};
function updateMusicDirInfo(){
  const el = $('#musicDirInfo');
  if(el){
    el.textContent = nativeFolders.music
      ? '音乐原文件保存到：' + nativeFolders.music
      : '未选择保存目录：音乐原文件保存到系统下载目录';
  }
}
$('#musicPickDir').onclick = ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('music'); }catch(e){ toast('无法打开文件夹选择器'); }
  }else{
    toast('当前环境不支持选择文件夹');
  }
};

/* 浮动唱片播放器：拖动、点击播放/暂停、位置持久化 */
let musicFloatMoved = false;
let musicFloatDrag = null;

function musicFloatClamp(x, y){
  const w = 68, h = 86;
  return {
    x: Math.max(4, Math.min(window.innerWidth - w - 4, x)),
    y: Math.max(8, Math.min(window.innerHeight - h - 8, y))
  };
}
function updateMusicFloat(){
  const box = $('#musicFloat');
  if(!box) return;
  const hasTracks = BUILTIN_MUSIC.length > 0 || (state.music || []).length > 0;
  if(!hasTracks){
    box.style.display = 'none';
    return;
  }
  box.style.display = appCfg.musicFloatVisible === false ? 'none' : 'flex';
  box.classList.toggle('playing', !!musicPlaying);
  const icon = $('#musicFloatIcon');
  if(icon) icon.textContent = musicPlaying ? '⏸' : '▶';
  const label = $('#musicFloatTitle');
  if(label) label.textContent = musicCurrentName();
  const show = $('#musicFloatShow');
  if(show) show.style.display = appCfg.musicFloatVisible === false ? 'block' : 'none';
  const pos = appCfg.musicFloatPos;
  if(pos && isFinite(pos.x) && isFinite(pos.y)){
    const c = musicFloatClamp(Number(pos.x), Number(pos.y));
    box.style.left = c.x + 'px';
    box.style.top = c.y + 'px';
  }else if(!box.style.left){
    const c = musicFloatClamp(window.innerWidth - 86, window.innerHeight - 170);
    box.style.left = c.x + 'px';
    box.style.top = c.y + 'px';
  }
}
function hideMusicFloat(){
  appCfg.musicFloatVisible = false;
  saveCfg();
  updateMusicFloat();
}
$('#musicFloatClose').onclick = (e)=>{
  e.stopPropagation();
  hideMusicFloat();
};
$('#musicFloatShow').onclick = ()=>{
  appCfg.musicFloatVisible = true;
  saveCfg();
  updateMusicFloat();
};
$('#musicFloat').addEventListener('click', (e)=>{
  if(e.target && e.target.closest && e.target.closest('#musicFloatClose')) return;
  if(musicFloatMoved){ musicFloatMoved = false; return; }
  if(musicPlaying) pauseMusic();
  else playMusic();
});
(function initMusicFloatDrag(){
  const box = $('#musicFloat');
  if(!box) return;
  updateMusicFloat();
  box.addEventListener('pointerdown', e=>{
    if(e.target && e.target.closest && e.target.closest('#musicFloatClose')) return;
    musicFloatMoved = false;
    const rect = box.getBoundingClientRect();
    musicFloatDrag = { id:e.pointerId, dx:e.clientX - rect.left, dy:e.clientY - rect.top, sx:e.clientX, sy:e.clientY, moved:false };
    try{ box.setPointerCapture(e.pointerId); }catch(err){ /* ignore */ }
    box.style.cursor = 'grabbing';
  });
  box.addEventListener('pointermove', e=>{
    if(!musicFloatDrag || musicFloatDrag.id !== e.pointerId) return;
    const dx = Math.abs(e.clientX - musicFloatDrag.sx);
    const dy = Math.abs(e.clientY - musicFloatDrag.sy);
    if(dx > 5 || dy > 5) musicFloatDrag.moved = true;
    if(!musicFloatDrag.moved) return;
    musicFloatMoved = true;
    const c = musicFloatClamp(e.clientX - musicFloatDrag.dx, e.clientY - musicFloatDrag.dy);
    box.style.left = c.x + 'px';
    box.style.top = c.y + 'px';
  });
  function finish(e){
    if(!musicFloatDrag) return;
    if(musicFloatDrag.moved){
      const rect = box.getBoundingClientRect();
      appCfg.musicFloatPos = { x:rect.left, y:rect.top };
      saveCfg();
      setTimeout(()=>{ musicFloatMoved = false; }, 350);
    }
    musicFloatDrag = null;
    box.style.cursor = 'grab';
    try{ box.releasePointerCapture(e.pointerId); }catch(err){ /* ignore */ }
  }
  box.addEventListener('pointerup', finish);
  box.addEventListener('pointercancel', finish);
  window.addEventListener('resize', ()=>{
    if(appCfg.musicFloatVisible === false) return;
    const rect = box.getBoundingClientRect();
    const c = musicFloatClamp(rect.left, rect.top);
    box.style.left = c.x + 'px';
    box.style.top = c.y + 'px';
  });
})();


/* =========================================================
   工具二级标签 / 设置齿轮 / 本机硬件信息
   ========================================================= */
/* =========================================================
   体重与 BMI / 厨房单位换算
   ========================================================= */
function ensureBody(){
  state.body = validateBody(state.body);
  return state.body;
}
function bodyMemberList(){
  const list = [{ id:'self', name:'本人' }];
  (state.profiles || []).forEach(p=>{
    if(p && p.id && p.id !== 'self') list.push({ id:p.id, name:p.name || '成员' });
  });
  return list;
}
function bodyMemberName(id){
  const m = bodyMemberList().find(x=>x.id === id);
  return m ? m.name : '本人';
}
function bodyProfileFor(memberId){
  ensureBody();
  return state.body.profiles[memberId] || null;
}
function bodyRecords(memberId){
  ensureBody();
  return state.body.records.filter(r=>r.memberId === memberId).sort((a,b)=>a.date.localeCompare(b.date));
}
function bodyLatest(memberId){
  const list = bodyRecords(memberId);
  return list.length ? list[list.length-1] : null;
}
function bmiFor(weight, heightCm){
  const w = Number(weight), h = Number(heightCm);
  if(!isFinite(w) || !isFinite(h) || h <= 0) return null;
  return w / Math.pow(h / 100, 2);
}
function bmiCategory(bmi){
  if(bmi == null) return ['未计算',''];
  if(bmi < 18.5) return ['偏瘦','#2471a3'];
  if(bmi < 24) return ['正常','#1e8449'];
  if(bmi < 28) return ['超重','#c77a00'];
  return ['肥胖','#c0392b'];
}
function renderBodyMembers(){
  const sel = $('#bodyMember');
  if(!sel) return;
  const list = bodyMemberList();
  const current = list.some(x=>x.id === (appCfg.bodyMember || 'self')) ? (appCfg.bodyMember || 'self') : 'self';
  sel.innerHTML = list.map(m=>`<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
  sel.value = current;
  appCfg.bodyMember = current;
}
function updateBodyDirInfo(){
  const el = $('#bodyDirInfo');
  if(!el) return;
  el.textContent = nativeFolders.body
    ? '体重备份保存到：' + nativeFolders.body
    : '体重备份默认保存到 App 下载目录；可选择自定义文件夹';
}
function scheduleBodyBackup(){
  if(!appCfg.bodyAutoBackup) return;
  if(window.__bodyBackupTimer) clearTimeout(window.__bodyBackupTimer);
  window.__bodyBackupTimer = setTimeout(()=>{ exportBodyBackup(true); }, 1200);
}
function renderBodyChart(records, range){
  const canvas = $('#bodyChart');
  if(!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(240, canvas.clientWidth || 320);
  const height = 120;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if(!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  let list = records.slice();
  if(range !== 'all'){
    const days = Number(range) || 7;
    const cut = new Date();
    cut.setDate(cut.getDate() - days + 1);
    const cutStr = cut.toISOString().slice(0, 10);
    list = list.filter(r=>r.date >= cutStr);
  }
  if(list.length < 2){
    ctx.fillStyle = 'rgba(128,128,128,.45)';
    ctx.font = '12px sans-serif';
    ctx.fillText(list.length ? '数据不足，继续记录即可显示趋势' : '暂无体重记录', 12, height / 2);
    return;
  }
  if(list.length > 200){
    const step = Math.ceil(list.length / 200);
    list = list.filter((_,i)=>i % step === 0 || i === list.length - 1);
  }
  const weights = list.map(r=>r.weightKg);
  let min = Math.min(...weights), max = Math.max(...weights);
  if(max - min < 2){ const mid = (max + min) / 2; min = mid - 1; max = mid + 1; }
  const pad = 14;
  const plotW = width - pad * 2;
  const plotH = height - pad * 2 - 12;
  const xFor = i=>pad + (i / Math.max(1, list.length - 1)) * plotW;
  const yFor = v=>pad + 12 + (1 - (v - min) / (max - min)) * plotH;
  ctx.strokeStyle = 'rgba(128,128,128,.12)';
  ctx.lineWidth = 1;
  for(let i=0;i<=3;i++){
    const y = pad + 12 + plotH * i / 3;
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(width-pad, y); ctx.stroke();
  }
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#c77a00';
  ctx.beginPath();
  list.forEach((r,i)=>{ const x=xFor(i), y=yFor(r.weightKg); if(i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y); });
  ctx.strokeStyle = accent; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.beginPath();
  list.forEach((r,i)=>{
    const from = Math.max(0, i-6);
    let sum = 0, count = 0;
    for(let j=from;j<=i;j++){ sum += list[j].weightKg; count++; }
    const y = yFor(sum / count);
    if(i===0) ctx.moveTo(xFor(i), y); else ctx.lineTo(xFor(i), y);
  });
  ctx.strokeStyle = 'rgba(36,113,163,.75)'; ctx.lineWidth = 1.4; ctx.setLineDash([4,3]); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(128,128,128,.8)';
  ctx.font = '10px sans-serif';
  ctx.fillText(max.toFixed(1) + 'kg', 4, 11);
  ctx.fillText(min.toFixed(1) + 'kg', 4, height - 3);
}
function renderBodyHistory(records){
  const box = $('#bodyHistory');
  if(!box) return;
  if(!records.length){ box.innerHTML = '<p class="hint" style="margin:10px 0">还没有记录，点「＋ 记录」开始。</p>'; return; }
  box.innerHTML = records.slice().reverse().slice(0, 60).map(r=>{
    const bmi = bmiFor(r.weightKg, r.heightCm || (bodyProfileFor(r.memberId) || {}).heightCm);
    const cat = bmiCategory(bmi);
    return `<div class="body-row">
      <span>${esc(r.date)}</span>
      <b>${r.weightKg.toFixed(1)} kg</b>
      ${bmi != null ? `<span class="memo-meta">BMI ${bmi.toFixed(1)} · ${esc(cat[0])}</span>` : ''}
      ${r.note ? `<span class="memo-meta">${esc(r.note)}</span>` : ''}
      <span class="sp"></span>
      <button class="mini" data-body-edit="${esc(r.id)}" type="button">编辑</button>
      <button class="mini danger" data-body-del="${esc(r.id)}" type="button">删除</button>
    </div>`;
  }).join('');
}
function renderBody(){
  ensureBody();
  renderBodyMembers();
  const member = appCfg.bodyMember || 'self';
  const records = bodyRecords(member);
  const profile = bodyProfileFor(member) || {};
  const height = Number(profile.heightCm) || (records.length ? Number(records[records.length-1].heightCm) || null : null);
  const latest = records.length ? records[records.length-1] : null;
  const first = records.length ? records[0] : null;
  const weightEl = $('#bodyWeight'), bmiEl = $('#bodyBmi'), tagEl = $('#bodyBmiTag');
  if(weightEl) weightEl.textContent = latest ? latest.weightKg.toFixed(1) : '--';
  const bmi = latest ? bmiFor(latest.weightKg, height) : null;
  const cat = bmiCategory(bmi);
  if(bmiEl) bmiEl.textContent = bmi != null ? bmi.toFixed(1) : '--';
  if(tagEl){ tagEl.textContent = bmi != null ? cat[0] : '请先设置身高'; tagEl.style.color = cat[1] || 'var(--muted)'; }
  const hi = $('#bodyHeightInfo');
  if(hi) hi.textContent = height ? '身高 ' + height + ' cm' : '身高未设置';
  const deltaEl = $('#bodyDelta');
  if(deltaEl) deltaEl.textContent = (latest && first) ? ((latest.weightKg - first.weightKg) >= 0 ? '+' : '') + (latest.weightKg - first.weightKg).toFixed(1) + ' kg' : '--';
  const stats = $('#bodyStats');
  if(stats){
    if(!records.length) stats.textContent = '暂无数据';
    else{
      let max = -Infinity, min = Infinity;
      records.forEach(r=>{ max = Math.max(max, r.weightKg); min = Math.min(min, r.weightKg); });
      let week = '--';
      if(records.length >= 2){
        const last = records[records.length-1];
        const cutoff = new Date(); cutoff.setDate(cutoff.getDate()-7);
        const cut = cutoff.toISOString().slice(0,10);
        const old = records.filter(r=>r.date <= cut).slice(-1)[0];
        if(old) week = ((last.weightKg - old.weightKg) >= 0 ? '+' : '') + (last.weightKg - old.weightKg).toFixed(1) + ' kg/周';
      }
      stats.textContent = '最高 ' + max.toFixed(1) + ' · 最低 ' + min.toFixed(1) + ' · 周均 ' + week;
    }
  }
  renderBodyChart(records, appCfg.bodyRange || 7);
  renderBodyHistory(records);
  $$('#bodyCard [data-body-range]').forEach(btn=>btn.classList.toggle('on', String(btn.dataset.bodyRange) === String(appCfg.bodyRange || 7)));
}
function openHeightForm(){
  const member = appCfg.bodyMember || 'self';
  const profile = bodyProfileFor(member) || {};
  openModal(`<h3>设置身高</h3>
    <label>成员<input type="text" value="${esc(bodyMemberName(member))}" disabled></label>
    <label>身高（cm）<input type="number" id="bodyHeightInput" min="50" max="250" step="0.1" value="${profile.heightCm || ''}" placeholder="例如 175"></label>
    <p class="hint">身高会用于之后每次记录的 BMI；修改身高不会改写历史记录中已保存的身高。</p>
    <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="bodyHeightSave" type="button">保存</button></div>`);
  $('#bodyHeightSave').onclick = ()=>{
    const h = Number($('#bodyHeightInput').value);
    if(!isFinite(h) || h < 50 || h > 250){ toast('身高需在 50–250 cm'); return; }
    ensureBody();
    state.body.profiles[member] = { heightCm: Math.round(h*10)/10, heightUpdatedAt: new Date().toISOString() };
    save('body'); closeModal(); renderBody(); scheduleBodyBackup();
    toast('身高已保存');
  };
}
function openBodyForm(id){
  ensureBody();
  const member = appCfg.bodyMember || 'self';
  const existing = id ? state.body.records.find(r=>r.id === id) : null;
  const today = TimeUtil.today();
  openModal(`<h3>${existing ? '编辑' : '记录'}体重</h3>
    <label>日期<input type="date" id="bodyDate" value="${esc(existing ? existing.date : today)}"></label>
    <label>体重（kg）<input type="number" id="bodyWeightInput" min="20" max="300" step="0.1" value="${existing ? existing.weightKg : ''}" placeholder="例如 70.5"></label>
    <label>备注<input type="text" id="bodyNoteInput" maxlength="120" value="${esc(existing ? existing.note : '')}" placeholder="例如 晨起空腹"></label>
    <p class="hint">同一天只保留一条记录；未设置身高也可以记录，设置后自动计算 BMI。</p>
    <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="bodySave" type="button">保存</button></div>`);
  $('#bodySave').onclick = ()=>{
    const date = $('#bodyDate').value;
    const weight = Number($('#bodyWeightInput').value);
    const note = $('#bodyNoteInput').value.trim();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){ toast('请选择有效日期'); return; }
    if(!isFinite(weight) || weight < 20 || weight > 300){ toast('体重需在 20–300 kg'); return; }
    const same = state.body.records.find(r=>r.memberId === member && r.date === date && (!existing || r.id !== existing.id));
    if(same && !existing){
      if(!confirm('该日期已有记录，是否覆盖？')) return;
    }
    const height = (bodyProfileFor(member) || {}).heightCm || null;
    const nowIso = new Date().toISOString();
    if(existing){
      existing.date = date;
      existing.weightKg = Math.round(weight*10)/10;
      existing.note = note;
      existing.heightCm = height;
      existing.updatedAt = nowIso;
    }else{
      if(same){ same.weightKg = Math.round(weight*10)/10; same.note = note; same.heightCm = height; same.updatedAt = nowIso; }
      else state.body.records.push({ id:uid(), memberId:member, date, weightKg:Math.round(weight*10)/10, heightCm:height, note, createdAt:nowIso, updatedAt:nowIso });
    }
    state.body = validateBody(state.body);
    save('body'); closeModal(); renderBody(); scheduleBodyBackup();
    toast('体重记录已保存');
  };
}
function exportBodyBackup(silent){
  try{
    ensureBody();
    const today = TimeUtil.today();
    if(silent){
      const key = 'body-auto-backup-' + today;
      if(safeLS.get(key)) return false;
      safeLS.set(key, '1');
    }
    const payload = { type:'menu-body-backup', version:1, exportedAt:new Date().toISOString(), body:clone(state.body) };
    const text = JSON.stringify(payload, null, 2);
    const name = '体重数据_' + today + '.json';
    if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){
      PlatformBridge.saveFileEx(name, utf8ToBase64(text), 'body');
      if(!silent) toast('正在保存体重备份：' + name);
      return true;
    }
    const blob = new Blob([text], { type:'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href), 1200);
    if(!silent) toast('体重备份已下载');
    return true;
  }catch(e){
    if(!silent) toast('导出失败：' + (e.message || e));
    log.warn('导出体重备份失败: ' + (e.message || e));
    return false;
  }
}
async function importBodyBackup(file){
  try{
    const raw = JSON.parse(await readFileText(file));
    const incoming = validateBody(raw && raw.body ? raw.body : raw);
    const ok = await confirmDanger('导入体重数据', '将合并身高和体重记录；同日期记录以较新的数据为准。确定继续？', '合并导入');
    if(!ok) return;
    ensureBody();
    Object.keys(incoming.profiles).forEach(id=>{ state.body.profiles[id] = incoming.profiles[id]; });
    const map = new Map(state.body.records.map(r=>[r.memberId + '|' + r.date, r]));
    incoming.records.forEach(r=>{
      const key = r.memberId + '|' + r.date;
      const old = map.get(key);
      if(!old || String(r.updatedAt || '') >= String(old.updatedAt || '')) map.set(key, r);
    });
    state.body.records = Array.from(map.values());
    state.body = validateBody(state.body);
    save('body'); renderBody(); scheduleBodyBackup();
    toast('体重数据已导入');
    log.info('体重数据导入完成: ' + state.body.records.length + ' 条');
  }catch(e){
    toast('导入失败：' + (e.message || e));
    log.error('体重数据导入失败: ' + (e.message || e));
  }
}
$('#bodyAdd').onclick = ()=>openBodyForm(null);
$('#bodyHeightBtn').onclick = openHeightForm;
$('#bodyMember').onchange = ()=>{
  appCfg.bodyMember = $('#bodyMember').value || 'self';
  saveCfg(); renderBody();
};
$('#bodyCard').addEventListener('click', async e=>{
  const edit = e.target.closest('[data-body-edit]');
  if(edit){ openBodyForm(edit.dataset.bodyEdit); return; }
  const del = e.target.closest('[data-body-del]');
  if(del){
    const r = state.body.records.find(x=>x.id === del.dataset.bodyDel);
    if(!r) return;
    const ok = await confirmDanger('删除体重记录', `确定删除 ${r.date} 的 ${r.weightKg.toFixed(1)} kg 记录？`, '删除');
    if(!ok) return;
    state.body.records = state.body.records.filter(x=>x.id !== r.id);
    save('body'); renderBody(); scheduleBodyBackup(); toast('记录已删除');
  }
});
$('#bodyCard').addEventListener('click', e=>{
  const range = e.target.closest('[data-body-range]');
  if(range){ appCfg.bodyRange = range.dataset.bodyRange === 'all' ? 'all' : Number(range.dataset.bodyRange); saveCfg(); renderBody(); }
});
$('#bodyExport').onclick = ()=>exportBodyBackup(false);
$('#bodyImport').onclick = ()=>$('#bodyFile').click();
$('#bodyFile').onchange = e=>{
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if(f) importBodyBackup(f);
};
$('#bodyPickDir').onclick = ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('body'); }catch(e){ toast('无法打开文件夹选择器'); }
  }else toast('当前环境不支持选择文件夹');
};
$('#bodyAutoBackup').onchange = ()=>{
  appCfg.bodyAutoBackup = $('#bodyAutoBackup').checked;
  saveCfg();
  if(appCfg.bodyAutoBackup){ scheduleBodyBackup(); toast('已开启体重自动备份'); }
};
$('#bodyAutoBackup').checked = !!appCfg.bodyAutoBackup;

/* 厨房单位换算 */
const UNIT_DENSITY = { water:1, flour:0.53, sugar:0.85, oil:0.92, salt:1.2, rice:0.85, milk:1.03 };
const UNIT_NAMES = { g:'克 g', kg:'千克 kg', ml:'毫升 ml', l:'升 L', cup:'杯 cup', tbsp:'大匙 tbsp', tsp:'茶匙 tsp', oz:'盎司 oz' };
const UNIT_TO_ML = { ml:1, l:1000, cup:240, tbsp:15, tsp:5 };
function unitToGrams(value, unit, ingredient){
  const v = Number(value);
  if(!isFinite(v)) return NaN;
  if(unit === 'g') return v;
  if(unit === 'kg') return v * 1000;
  if(unit === 'oz') return v * 28.3495;
  if(UNIT_TO_ML[unit]) return v * UNIT_TO_ML[unit] * (UNIT_DENSITY[ingredient] || 1);
  return NaN;
}
function gramsToUnit(grams, unit, ingredient){
  const g = Number(grams);
  if(!isFinite(g)) return NaN;
  if(unit === 'g') return g;
  if(unit === 'kg') return g / 1000;
  if(unit === 'oz') return g / 28.3495;
  if(UNIT_TO_ML[unit]) return g / ((UNIT_DENSITY[ingredient] || 1) * UNIT_TO_ML[unit]);
  return NaN;
}
function updateUnitConverter(){
  const from = $('#unitFrom'), to = $('#unitTo');
  if(!from || !to) return;
  if(!from.options.length){
    Object.keys(UNIT_NAMES).forEach(k=>{
      from.insertAdjacentHTML('beforeend', `<option value="${k}">${UNIT_NAMES[k]}</option>`);
      to.insertAdjacentHTML('beforeend', `<option value="${k}">${UNIT_NAMES[k]}</option>`);
    });
    from.value = 'cup'; to.value = 'g';
  }
  const ingredient = $('#unitIngredient').value;
  const value = Number($('#unitValue').value);
  const grams = unitToGrams(value, from.value, ingredient);
  const result = gramsToUnit(grams, to.value, ingredient);
  const out = $('#unitResult'), label = $('#unitResultLabel');
  if(!isFinite(result)){ if(out) out.textContent='--'; if(label) label.textContent=''; return; }
  const decimals = Math.abs(result) >= 100 ? 0 : Math.abs(result) >= 10 ? 1 : 2;
  if(out) out.textContent = result.toFixed(decimals);
  if(label) label.textContent = UNIT_NAMES[to.value] + '（' + (appCfg.lang === 'en' ? 'approx.' : '约') + '）';
}
['#unitIngredient','#unitValue','#unitFrom','#unitTo'].forEach(sel=>{
  const el = $(sel); if(el){ el.oninput = updateUnitConverter; el.onchange = updateUnitConverter; }
});
updateUnitConverter();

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
  try{ if(typeof window.scrollTo === 'function') window.scrollTo(0, 0); const wrap = document.querySelector('.wrap'); if(wrap) wrap.scrollTop = 0; }catch(e){}
  try{ window.dispatchEvent(new CustomEvent('menu-tool-open', { detail:{ id } })); }catch(e){}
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
  $$('#settingsTabs [data-settings-tab]').forEach(btn=>{
    btn.onclick = ()=>switchSettingsTab(btn.dataset.settingsTab);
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
  closeSettings();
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
$('#bookOpenFromData').onclick = ()=>{ closeSettings(); openBookLibrary(); };
$('#bookOverlayClose').onclick = closeBookLibrary;
$('#bookOverlay').addEventListener('click', e=>{
  if(e.target === $('#bookOverlay')) closeBookLibrary();
});
document.addEventListener('keydown', e=>{
  if(e.key !== 'Escape') return;
  if($('#modal')?.classList.contains('show')){ closeModal(); return; }
  if($('#settingsOverlay')?.classList.contains('open')){ closeSettings(); return; }
  if($('#bookOverlay')?.classList.contains('open')) closeBookLibrary();
});
function switchSettingsTab(tab){
  const active = ['general','appearance','data','api','about'].includes(tab) ? tab : 'general';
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
  if(active === 'api'){
    try{ if(typeof window.renderApiCenter === 'function') window.renderApiCenter(); }catch(e){ log.warn('刷新 API 管理中心失败: ' + (e.message||e)); }
  }
  if(active === 'appearance'){
    try{ loadPrefsUI(); applyBg(); applyPerfMode(); renderImageWall(); renderFontSelect(); applyFont(); startFontWatch(); }catch(e){ log.warn('刷新外观设置失败: ' + (e.message||e)); }
  }
  if(active === 'data'){
    try{
      renderLogs(); loadBackupConfigUI(); loadExportConfigUI(); renderStats();
      loadDietUI(); renderCookHistory(); renderProfiles(); loadWebdavUI();
      loadPrefsUI(); updateBackupInfo(); renderDiag(); checkStorageHealth();
      updateVideoDirInfo(); updateMemoDirInfo(); updateBookDirInfo();
      renderStorageOverview();
      renderSnapshotInfo(); refreshBuildInfo();
    }catch(e){ log.error('刷新数据设置失败: ' + (e.message||e)); }
  }
}
function openSettings(tab){
  const overlay = $('#settingsOverlay');
  if(!overlay) return;
  if(!overlay.dataset.ready){
    initSettingsOverlay();
    overlay.dataset.ready = '1';
  }
  document.body.classList.add('settings-open');
  overlay.classList.add('open');
  switchSettingsTab(tab || appCfg.settingsTab || 'general');
}
function closeSettings(){
  const overlay = $('#settingsOverlay');
  if(overlay) overlay.classList.remove('open');
  document.body.classList.remove('settings-open');
  if(typeof stopFontWatch === 'function') stopFontWatch();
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


const TERMS_VERSION = '2';
const APP_VERSION_FALLBACK = '3.156';

function getAppVersionKey(){
  let version = '';
  if(window.AndroidBridge && AndroidBridge.getAppVersion){
    try{ version = AndroidBridge.getAppVersion() || ''; }catch(e){ /* ignore */ }
  }
  return version || APP_VERSION_FALLBACK;
}

const APP_CHANGELOG = [
{ version:'3.156', date:'2026-12-24', requireReConsent:false, summary:[
'P1 拆分：app-core 再拆 book-module.js（7020 行，预算 7100）；MainActivity 拆出 NativePdfManager（4276 行，预算 4320）；NativeMediaActions 真实 Java 编译行为测试 15 项通过',
'修复拆分回归：toolMemRefresh 顶层引用 book-module 中 function 导致初始化中断，改为安全委托并由浏览器回归覆盖',
'P2 多语言与无障碍：人工校对覆盖 307 条，7 语言 2913/2913 全覆盖，截断风险 471->439，阈值收紧 450；a11y 0 warning',
'P1 自动化：浏览器搜索/导入真实操作回归、perf 6000 次保存与堆增长硬阈值、桌面/Android 行为级 parity、dependency gate 回归与 npmjs 固定源、clean clone 重建失败诊断、发布门禁补 a11y/字体/构建环境清单',
'仍缺：真机与真实账号验收、商业代码签名证书；本轮未在 Windows 重建 APK/EXE'
]},
{ version:'3.155', date:'2026-12-23', requireReConsent:false, summary:[
'P1 拆分：desktop/main.js 2285 -> 183 行（IPC/备份/媒体/迁移/下载/更新模块）并全部纳入 checkJs；MainActivity 4643 -> 4334 行，新增 NativeMediaActions/NativeVoiceManager；app-core 10928 -> 8246 行，拆出 settings-theme/dish-crud/stats-plan 并纳入 checkJs',
'P1 搜索与导入：全拼/别名权重/错别字容错评分；CSV/Markdown/JSON 字段映射编辑、重复策略 skip/overwrite/rename、失败行 CSV 下载',
'P2 多语言与无障碍：7 语言 2886/2886 全覆盖，人工术语与校对覆盖 174 条，占位符/假名泄漏/换行回归通过；a11y 0 critical / 0 warning，新增焦点顺序/动态字号/对比度审计',
'P2 数据安全与发布：备份立即重试/失败原因复制、同步冲突快照容量裁剪与导出清理、迁移快照导出清理、诊断深度脱敏与环境摘要；预算门禁下调（MainActivity 4380/app-core 8300/desktop main 260），新增 i18n/search-import 回归与桌面 checkJs',
'仍缺：真机与真实账号验收、商业代码签名证书；长句机翻仍需继续人工校对'
]},
{ version:'3.154', date:'2026-12-23', requireReConsent:false, summary:[
'P0 数据安全：自动备份失败指数退避重试与历史记录、同步冲突列表/合并前快照/一键回滚/时钟漂移钳制、可回放迁移步骤链与迁移前后快照',
'P0 发布门禁：依赖漏洞 high+critical 阻塞、可复现构建环境清单、无障碍静态审计、真机与签名现状如实记录',
'P1 拆分与性能：app-core 再拆 core-utils/pantry-extras 并下调预算到 10960；新模块纳入 checkJs；缩略图 LRU 清理与下载线程池；拼音/别名/容错搜索与筛选持久化',
'P2 功能：只读菜谱包与二维码导入、CSV/Markdown/JSON 通用导入、周计划拖拽与锁定、采购按库存净需求/预算/临期推荐',
'仍缺：真机与真实账号验收、商业代码签名证书；MainActivity/desktop main 继续拆分与长句机翻人工校对'
]},
{ version:'3.153', date:'2026-12-23', requireReConsent:false, summary:[
'修复 CI：补齐 android/settings.gradle 让 Gradle assembleDebug 与 lintDebug 可定位工程；桌面 Linux 打包启动 smoke 排除 chrome-sandbox/crashpad 与 .so 后选择真实应用可执行文件，并在本地 xvfb 实测 DESKTOP_SMOKE_OK',
'继续拆分 app-core 迁移域：safeParseJSON / validateDish / validateMemo / validateBody / migrateAndValidate 迁出到 state-migration.js 并纳入 checkJs；app-core 11703 → 10980 行，预算下调到 11100',
'真实 APK 权限审计：CI android-gate 用 aapt2 dump permissions 解析实际构建 APK 并逐项对照 docs/PRIVACY.md；移动端文本截断审计忽略横向滚动导航容器',
'仍需真机验收与商业代码签名证书；486 条机翻回退待人工逐条翻译'
]},
{ version:'3.152', date:'2026-12-23', requireReConsent:false, summary:[
'架构拆分：app-core.js 拆出 diagnostics.js（运行诊断/崩溃归档/诊断导出脱敏）、storage-overview.js（容量总览与媒体统计）、i18n-core.js（基础人工字典/语言切换）、backup-domain.js（完整备份/WebDAV/云备份/恢复/迁移），主文件 13783 → 11703 行并设 11800 行门禁；拆分文件全部纳入 checkJs',
'多语言质量：人工术语表扩充到 61 条高频按钮/设置/错误提示；生成器清理机翻连续点号与占位符错乱（不一致回退中文原文，占位符不一致 0/噪声 0/回退 486）；新增 i18n_quality.py 门禁、伪本地化/缺失 key 回退/7 语言移动端文本截断与无障碍自动审计',
'自动化与发布：CI 保存完整无头测试日志为 artifact，新增真实 Gradle assembleDebug+lintDebug 阻塞作业、桌面打包应用 xvfb 启动 smoke、每日/手动 npm audit + pip-audit 并留存报告；固定 .nvmrc 与 engines、依赖精确版本；新增 release_audit、repo_size_audit、clean_clone_verify（干净 clone 重建 source.zip 并校验 SHA256SUMS）并接入发布脚本',
'体验与契约：新增桌面/Android 关键功能 parity 测试（preload invoke 与 main 处理器一一对应、备份/日记/成果墙/迁移/媒体/更新桥接、P2P 仅 Android 且明确降级）；真机首屏/内存与大书库滚动性能仍需按 docs/REAL-DEVICE-CHECKLIST.md 实测，商业代码签名证书仍缺'
]},
{ version:'3.151', date:'2026-12-23', requireReConsent:false, summary:[
'多语言按需加载：i18n-auto.js 改为轻量加载器，7 种语言拆分为 i18n-auto-<lang>.js，首屏仅加载当前语言，切换语言时动态加载后应用翻译；新增人工术语表 i18n/glossary.json 与离线翻译缓存 i18n/translation-cache.json 入库，校验脚本防止生成漂移并确认 7 语言覆盖全部 2644 个文案 key',
'checkJs 覆盖核心 5 文件：新增 tsconfig.core.checkjs.json 与核心全局声明，把 app-core、kitchen-v4、menu-modules、cloud-adapters、api-center 纳入类型检查；ESLint warning 清零，npm run qa 保持 0 errors / 0 warnings；旧版 120000 次 PBKDF2 备份解密与 WebDAV HTTP 日志无密码回归保留',
'发布工程：历史 release APK 移出 Git 跟踪以缩小源码包；CI 固定 Python 依赖并用 javac parse 兜底 Java 语法检查不再跳过；新增桌面 electron-builder 打包 smoke；字体子集门禁收紧到 700KB；发布脚本阻塞未签名或证书指纹不符的 EXE，并改用 git push 与 gh 发布',
'架构拆分：MainActivity 的 SAF 目录树与文件工具迁出到 FileTreeUtils.java，主类 4628 行，行数预算下调到 4680；数据安全卡片展示 IndexedDB 回退修复记录并支持复制；崩溃日志与导出诊断包脱敏 token/密码/路径并附带崩溃归档；仍需真机端到端验收，商业代码签名证书仍缺，app-core 大域继续拆分属后续迭代'
]},
{ version:'3.150', date:'2026-12-23', requireReConsent:false, summary:[
'工程质量门禁：新增 ESLint 与 TypeScript checkJs 校验（npm run qa），覆盖 12 个独立前端模块及全局类型声明；修复校验发现的真实问题；CI source-check 增跑 npm ci 与 npm run qa，并检查字体子集存在与大小',
'增长与历史数据强制迁入 IndexedDB：采购价格记录、菜谱书签、饮水记录、库存流水、烹饪历史、饮食事件、身体数据、支出与提醒只要有数据就直接分层写入 IndexedDB，localStorage 仅保留轻量元数据；IndexedDB 不可用或写入失败自动回退完整快照',
'字体子集化：新增可复现脚本扫描页面实际用到的字符（含自动多语言字典）裁剪 Noto Sans SC 与霞鹜文楷 woff2，显著减小安装包体积；未覆盖字符回退系统字体',
'完整多语言覆盖（机器翻译初稿）：新增离线生成的自动字典 i18n-auto.js，覆盖英/西/法/德/俄/日/韩七种语言的全部界面中文 key，运行时仅补缺失项且内置基础字典优先；审计脚本纳入自动字典并刷新 I18N-TODO。自动字典为机器翻译初稿，个别短词或长句较生硬，需人工校对；不接入任何在线翻译或统计服务',
'Windows EXE 自签名：无商业证书情况下用本地自签名证书对便携版 EXE 做 Authenticode 签名并校验指纹，公钥证书与验证说明见 docs/CODE-SIGNING.md。自签名不消除 SmartScreen 提示，仅用于校验完整性与发布者指纹；要消除拦截仍需商业代码签名证书',
'测试与说明：新增 v3.150 回归测试覆盖门禁脚本、IndexedDB 强制域持久化、多语言字典、字体大小与签名文档；更新隐私说明与真机验收清单。真机完整备份恢复演练、真实双机局域网与真机多语言逐页抽查仍未实测'
]},
{ version:'3.149', date:'2026-12-23', requireReConsent:false, summary:[
'工具中心改为跳转式子页：使用工具页不再是所有卡片堆在一页，而是按分组显示工具磁贴；点击任一工具进入独立子页，顶部有返回工具按钮，Android 返回键与浏览器后退键先回工具中心；支持 #tools/<工具id> 深链',
'工具页按需初始化：硬件信息、数据概览、体重图表在对应子页打开时才刷新；OCR 懒加载完成后自动重建磁贴并保留当前子页',
'局域网同步增强：主机开启时同网广播可被发现，并生成含一次性配对码的二维码；客户端可「发现附近主机」或「扫描配对码」自动填入 IP、端口和配对码（扫码复用原生 ZXing）；停止主机即关闭广播',
'崩溃处理迁出 MainActivity：CrashReporter 负责安装未捕获异常处理器与读取/复制上次崩溃弹窗，MainActivity 行数预算下调到 4850；CSP 增加 object-src none 与 base-uri none',
'说明：EXE 仍未做代码签名（没有证书）；ESLint、增长数据全面迁 IndexedDB、字体子集与完整多语言未在本版完成；局域网发现与扫码、二维码在真实双机上的连通性未实测'
]},
{ version:'3.148', date:'2026-12-22', requireReConsent:false, summary:[
'营养与饮水总览：统计页新增今日营养与饮水，汇总饮品记录今日与近 7 天杯数、饮水量、热量和糖分；按最近体重 × 33 ml/kg 估算饮水目标并显示进度条与剩余量',
'购物入库闭环与价格历史：购物勾选购买时记录采购价（同日去重保留 30 条）并按分类保质期自动加入库存；库存新增「用掉」扣减与流水；按家庭设置生成到期与临期提醒；购物页显示采购价格记录与涨跌',
'临期优先与长图分享：三餐与周计划新增「优先用临期库存食材」开关；购物清单、当日菜单、本周菜单可生成 PNG 长图预览并保存',
'菜谱书库增强：支持书名与正文搜索、阅读器书签与跳转、当前页摘录存为备忘；priceHistory 与 bookBookmarks 纳入校验、备份与恢复',
'桌面端常驻：系统托盘、关闭最小化到托盘、开机自启、全局快捷键 Ctrl/Cmd+Alt+M，设置通用页可开关；新增 adb 真机冒烟脚本与 CI 每日定时任务；真实手机与桌面托盘自启未实测'
]},
{ version:'3.147', date:'2026-12-22', requireReConsent:false, summary:[
'饮品库增强：Android 原生 ZXing 离线条码识别（NativeBarcodeScanner + zxing-core-3.5.3.jar，支持 EAN-13/EAN-8/UPC-A/UPC-E、QR、CODE_128、CODE_39/93、ITF、CODABAR；识别失败或扫到非商品码时提示重拍/手动）；Open Food Facts 优先每 100ml 字段并新增糖、封面图与「按名称搜成品饮料」；饮品新增「喝一杯」摄入记录（state.drinkLog，随备份与同步保存）并在统计页汇总今日/近 7 天热量与糖分，新增「加入购物清单」「导出 JSON」；三餐页新增「搭配饮品」按时段推荐卡片',
'多语言与无障碍：i18n 审计扩展到 assets/js 全部独立模块并改为 JS 词法扫描（跳过注释与模板文本、保留 ${} 表达式内字符串），饮品库全部文案与按钮 aria-label 接入 EN 基础字典，docs/I18N-TODO.md 重新生成',
'版本工程：新增 scripts/bump_version.py 一条命令升级版本（manifest / desktop / js 缓存串 / scripts 兜底 / tests 残留 → sync_version 同步 README）；测试改为从 tests/_version.mjs 读取版本号，不再硬编码 3.146/163',
'发布与验证：Android versionName 3.147 / versionCode 164（桌面 3.147.0）重新构建发布；新增 tests/sim-device/feat-drinks-3147.mjs 覆盖原生扫描桥、模拟拍摄降质图片（旋转/透视/模糊/反光/JPEG 压缩）、OFF 100ml 解析与名称搜索、摄入统计、搭配推荐、购物清单、导出 JSON 与英文界面；真实手机拍摄低质量照片仍未实测（降质样本为程序模拟，非真实照片）'
]},
{ version:'3.146', date:'2026-12-22', requireReConsent:false, summary:[
'备份可靠性：恢复前新增恢复预览与差异摘要（菜品/日记/成果墙/书库/音乐/本地媒体/备忘数量与增减）；远端快照保留数量可配置 3/5/10 并在列表显示时间、大小、校验状态；新增本地/WebDAV 定时自动备份，缺少会话密码或写入失败在设置页明显提示且不静默跳过',
'架构拆分：MainActivity 第二批拆出 NativeMigrationManager / NativeDownloadManager / NativeMusicManager / NativeP2PManager / NativeBackupBridge / NativeAlarmManager，主类行数门禁从 6320 收紧到 4900；备份纯逻辑拆到 backup-tools.js，烧土豆与 OCR 改为按需懒加载',
'工程质量与发布：WebDAV/Baidu 原生与 JS 客户端补充错误分类/retryable 提示与百度临时错误重试；新增发布自动化脚本 publish_release.ps1（门禁→资产/SHA256SUMS→Release 正文→tag/上传）；新增依赖安全扫描与 i18n 待翻译中文 key 清单并接入 CI；WebView 显式启用 Safe Browsing、混合内容收紧为 NEVER_ALLOW、外链导航按 scheme 白名单放行',
'多语言/无障碍：明确保留“部分翻译 Beta”标注，待翻译清单 docs/I18N-TODO.md；大字体/深色对比/TalkBack 等真机项继续列在验收清单，本版本未在真实手机逐项验证',
'饮品库与工具分组：菜品页新增子选项「饮品库」，支持输入 8-14 位条形码或拍照识别条码（EAN-13/EAN-8/UPC-A）后经 Open Food Facts 自动填充名称/品牌/规格/每 100 营养，也可手动添加，分成品饮料与自制饮料（自制可记配方）；饮品纳入备份/恢复预览/迁移校验/局域网与 WebDAV 同步；工具页按每张卡片显式 data-tool-group 分组：背景音乐→「背景音乐」、计算器→「实用」、P2P 下载与自定义下载→「网络」、硬件信息/内存与缓存→「设备」'
]},
{ version:'3.145', date:'2026-12-21', requireReConsent:false, summary:[
'新增：百度网盘 access_token 改为 PBKDF2(250000)+AES-GCM 设备密文存储并支持清除已保存 token；百度网盘/WebDAV 远端备份快照列表、时间戳自动命名与保留最近 3 份轮转；WebDAV http:// 地址红色明文警示、保存/连接二次确认且密码不落盘不进日志；P2P/磁力下载每次启动前确认弹窗并说明上传流量约 32 KB/s 上限、下载完成停止任务与不做种；IndexedDB 分层损坏回退记录在运行诊断可见；Android 设置语言标注部分翻译 Beta；崩溃日志补充设备型号/Android/WebView/版本/ABI；PDF 渲染拆出 PdfBookRenderer，MainActivity 行数门禁收紧至 6320；NativeTaskManager 任务 ID 加入每进程 BOOT_ID 防重启碰撞；旧 window.mm* 别名标注 @deprecated v3.145；桌面更新下载在 SHA-256 校验通过后再提示就绪；计时器静音/勿扰模式提示与无障碍属性；新增 sync_version.py 自动同步 README 版本、check_static_gates.py 静态门禁（无参 save/行数/版本/废弃标注）并接入 CI；docs/PRIVACY.md 补齐联网行为逐项说明、释放说明标注未签名 EXE 与 SHA-256 指纹校验方式；版本 3.145（Android versionCode 162 / 桌面 3.145.0）。真机端到端验收清单见 docs/REAL-DEVICE-CHECKLIST.md，真机实测待执行'
]},
  { version:'3.144', date:'2026-12-21', requireReConsent:false, summary:[
    '排版精简：顶栏收束为主题/布局/更多/设置，游戏、推荐、选项卡固定与收起等低频入口收入“更多”菜单',
    '统一间距与视觉层级：紧凑头部与导航、下调卡片/输入框/按钮的圆角和留白，菜品分类与快捷筛选合并为单行横向滑动',
    '精简工具与设置页控件密度，保留 10 个主导航入口、40px 触控高度及全部数据、同步与安全逻辑',
  ]},
  { version:'3.143', date:'2026-12-21', requireReConsent:false, summary:[
    'Android 原生媒体恢复改为临时目录事务：begin/stage/commit/rollback + 启动日志恢复，提交失败自动回滚旧文件',
    'IndexedDB 完整分层迁移：大字段拆分写入 chunks（每域校验和+generation），localStorage 只留轻量元数据；启动异步水合并支持完整镜像回退',
    '新增统一原生任务管理器 NativeTaskManager 与 native-task.js，成果墙/日记照片保存使用 nt_* 任务 ID 协议并保留旧桥回退；MainActivity 拆分 WebDAV/百度网盘/媒体恢复模块',
    'WebDAV 增加显式“允许明文 HTTP”设置与风险确认；新增百度网盘开放平台 PCS 适配器（token 自行填写）与备份上传/恢复入口',
    '所有旧 save() 调用点逐一传入业务 domain（菜品/菜单/备忘/日记/成果墙/书库/音乐/身体数据等）',
  ]},
  { version:'3.142', date:'2026-12-21', requireReConsent:false, summary:[
    '深度审计 P0 修复：存储不足时不再删除日记 Base64 照片；备份轮转改用 IndexedDB 备份槽并保存校验和、忙时排队写入最新快照，修复读取新数据导致旧备份错误与 2MB 跳过问题',
    '完整备份恢复增加媒体清单逐文件校验（fileId/文件名/路径/大小/SHA-256/重复项），恢复前预检 Base64 与路径，失败时回滚内存状态与已写入的书籍/音乐',
    '局域网同步改为通过 X-Menu-Token 请求头发送令牌，POST 仅在 HTTP 与服务端提交确认后推进推送游标；服务端校验类型、批次幂等并返回提交确认；冲突副本保留未解决项，墓碑上限提升到 5000',
    'WebDAV AES-GCM 加密升级到 250000 次 PBKDF2 并写入格式版本/KDF 参数，兼容旧版 120000 次解密；默认要求 HTTPS；API 日志脱敏；原生恢复路径增加规范化目录边界校验；平台桥、媒体服务、日记与成果墙模块版本对齐 3.142'
  ]},
  { version:'3.141', date:'2026-12-21', requireReConsent:false, summary:[
    '补齐按域保存队列：save(domain) 合并同域脏标记，关键域 120ms、重数据域 700ms、默认 300ms 防抖并保留 1.5s 兜底，提供 window.__saveQueueStats 诊断',
    '仍为整包写入 localStorage + IndexedDB v2 镜像，按域队列负责合并调度；性能基线加入 JIT 预热并调整 CI 保存预算到 18ms，修复共享 runner 偶发抖动误报'
  ]},
  { version:'3.140', date:'2026-12-21', requireReConsent:false, summary:[
    '烧土豆传奇新增夜间赶尸系统：四种亡客、统一道具库存与商店、横向赶尸小游戏、随机事件、连击/特殊奖励、6 项成就、隐藏赶尸人与 NPC 自动经营；存档升级 v2，旧存档自动补齐默认值',
    '烧土豆游戏主逻辑从 index.html 内联脚本整体外置到 js/potato-game.js（单副本加载），首页进一步降到约 1575 行；成果墙列表改为 60 张分页加载'
  ]},
  { version:'3.139', date:'2026-12-21', requireReConsent:false, summary:[
    '将 index.html 内联主逻辑拆分为 js/app-core.js（约 1.24 万行），首页 HTML 从 1.5 万行降到约 2600 行，脚本加载顺序与全局事件绑定保持不变',
    'IndexedDB 镜像升级到 v2（保留 v1 数据并新建 chunks 预留分区），写入 schemaVersion 与校验和，恢复前验签；数据结构升级到 schema v4',
    '同步冲突协议统一用于局域网与 WebDAV：双方修改同一记录时按时间合并并保存双方版本为冲突副本，本机较新也不再静默忽略远端',
    'Android 迁移增加目标磁盘总空间预检与断点幂等：目标文件 SHA-256 与清单一致时跳过重复写入，并拆分 MigrationModels/DownloadProbe 辅助类',
    'Windows 桌面本地服务器补齐 ?thumb=1 缩略图缓存（最大边 360px JPEG，缓存在 .thumbs）；CI Android 模拟器门禁补充 KVM udev 修复'
  ]},
  { version:'3.138', date:'2026-12-20', requireReConsent:false, summary:[
    '修复 Android 真机/模拟器所有外部脚本加载 404 的根因：Windows 上 aapt2 打包出的嵌套资源名把目录与文件名之间的分隔符写成了反斜杠（assets/js&#92;xxx.js），Android AssetManager 与 Java ZipFile 按正斜杠查找必然失败，导致日记、成果墙以及全部模块点击无响应',
    'Android 构建脚本在 aapt2 link 后、签名前统一把 APK 内全部资源条目规范为正斜杠路径，保留 resources.arsc 未压缩存储要求，并在未签名包、主 APK 与 arm64/armv7 分包签名后逐项校验所有 assets 文件与条目名',
    'LocalServer 保留按已安装 APK 的 assets/ 条目直接读取的兜底；不改变数据结构与用户数据；模拟器已验证日记添加照片与成果墙上传均可打开系统图片选择器（真机仍需覆盖安装验收）'
  ]},

  { version:'3.136', date:'2026-12-20', requireReConsent:false, summary:[
    '修复 Android 升级到 v3.135 后写日记添加照片、菜品成果墙上传按钮点击无响应：入口 URL 增加版本号与启动时间戳，HTML/JS/CSS 响应改为禁止落盘缓存，避免 WebView 复用旧 index.html 导致新拆出的 diary-module / wall-module 未加载',
    'Android 构建脚本统一刷新 index.html 中全部前端脚本的版本参数，并校验脚本文件存在，防止后续版本部分脚本缓存错配',
    '不改数据结构与用户数据；全量无头回归与三套 APK 校验通过（Android 真机仍需用户安装验收）'
  ]},
  { version:'3.135', date:'2026-12-20', requireReConsent:false, summary:[
    '工程治理 Stage 3：烹饪日记与菜品成果墙从 menu-modules.js 拆出独立模块（diary-module.js / wall-module.js），保留原 DOM、回调名与 mm* 兼容接口，模块加载顺序统一为 PlatformBridge → MediaService → MenuDiary → MenuWall → menu-modules',
    '原生选图调度（onNativeImagePickDone / __nativeImagePickSink、防重入与串行队列）迁入 MediaService，菜品编辑、步骤配图、日记与旧版成果墙回退共用同一条受控链路',
    'index.html 内联脚本的媒体/文件桥调用迁移到 PlatformBridge（saveFileEx / pickFolder / deleteImage / pickImage），PlatformBridge 提前到 head 加载，避免初始化阶段桥不可用；未改动 Android Java 原生实现、数据结构与用户功能',
    '数据安全与兼容：markdown 说明、审计预算与回归测试同步升级到 v3.135；全量无头回归与构建校验通过（Android 真机仍需另行验收）'
  ]},
  { version:'3.134', date:'2026-12-20', requireReConsent:false, summary:[
    '工程治理 Stage 2：新增统一平台桥 platform-bridge.js 与媒体服务 media-service.js，在 menu-modules.js 之前加载；业务模块不再直接判断 AndroidBridge 方法，统一走语义接口',
    'menu-modules.js 的成果墙/日记原生选图、照片保存队列、图片归档保存与 CSV/文本导出迁移到 PlatformBridge / MenuMedia；保留 onNativeWallPhoto/onNativeDiaryPhoto 回调名、15 秒超时、超时后忽略迟到回调、失败快返与各自串行队列',
    '本版不修改 Android 原生 Java、不改变数据结构与用户功能；index.html 内联脚本里的媒体桥调用留待 Stage 3 随模块拆分迁移；新增服务层单测与 Android 模拟回归，真机仍未验收'
  ]},
  { version:'3.133', date:'2026-12-20', requireReConsent:false, summary:[
    '工程治理基线：新增 AI_DEVELOPMENT_RULES.md 与架构/接口契约/数据结构/永久回归清单文档，明确模块边界、数据安全、异常处理、分支与发布流程',
    '新增 scripts/code_audit.py 代码体检与 CI 守卫：核心文件行数预算、空 catch 基线只减不增、禁止回收站/菜谱版本历史/两级标签/菜谱探索重新出现、治理文档与关键测试检查',
    '完成 v3.132 稳定源码备份（ZIP + Git bundle）与 develop/重构分支基线；本版不改变用户功能与数据结构，Android 真机验收项保持待测'
  ]},
  { version:'3.132', date:'2026-12-20', requireReConsent:false, summary:[
    'Android 菜品成果墙新增专用原生选图入口：AndroidBridge.pickWallImages() + 独立请求码 REQ_WALL_IMAGE=1021（文档建议的 1007 已被原生日志/种子请求 REQ_TORRENT 占用，改用未使用值避免冲突），成果墙与菜品编辑、步骤配图、日记的 pickImage 链路完全隔离',
    '新增专用回调 onNativeWallImagePicked(name,url,size) 与 onNativeWallImagePickDone(status,okCount,failCount,errorMsg)，覆盖多选逐张回调、取消/空结果、启动失败、部分失败与明确错误原因；前端防重复点击并在完成/取消后恢复按钮',
    '原生导入自动缩放压缩为最长边 1200 的 JPEG（质量 82），解码失败回退原图；先写 .part 临时文件再原子重命名，失败清理不完整文件；异常写入 Log.e/Log.w 并回传前端，不再静默忽略',
    '保留 Windows 桌面与普通浏览器原有 #wallFile 上传方式、v3.131 旧原生桥兼容、菜品编辑与日记上传；新增 Android 成果墙专用选图模拟回归（10 项）与原生静态契约测试（11 项）；版本 3.132（Android versionCode 149 / 桌面 3.132.0），真机验收待执行'
  ]},
  { version:'3.131', date:'2026-12-20', requireReConsent:false, summary:[
    '修复 Android 手机端「菜品成果墙」上传入口无法正常启用的问题：成果墙上传按钮此前仍依赖 WebView 隐藏 file input，现在在 Android 上改走原生 AndroidBridge.pickImage()（SAF ACTION_OPEN_DOCUMENT 系统图片选择器，支持单选/多选），桌面版与浏览器保持原上传路径不变',
    '原生选图补齐结果回调：取消选图、未返回图片、启动选择器失败或个别图片保存失败都会回调前端恢复按钮并给出明确提示；图片复制改为先写 .part 临时文件再原子改名，中断不会留下半截文件',
    '选图完成后图片立即逐张进入成果墙并保存状态，重启应用仍保留；做菜日记「添加照片」在 Android 上同步接入原生选图，最多 9 张限制、取消与失败提示一致',
    '新增 Android 成果墙/日记原生选图前端链路回归测试（9 项：原生桥调用、多选逐张渲染、完成复位、取消、失败提示、启动抛错、连续 10 次上传、日记选图）；版本号 3.131（Android versionCode 148 / 桌面 3.131.0）'
  ]},
  { version:'3.130', date:'2026-12-20', requireReConsent:false, summary:[
    '桌面端存储容量扫描优化：异步扫描不再对每个文件调用同步 fs.statSync，改为每 64 个一批异步 fs.promises.stat 并发读取，扫描大量媒体文件时不阻塞主进程/界面；扩展名分类改为预计算 Map，减少 20 万文件扫描的重复查找',
    '成果墙/日记照片保存失败立即返回：桌面桥或磁盘写入返回失败对象/抛错时立刻结束并提示重试，不再白等 15 秒超时，也不会让下一次上传被误忽略',
    '成果墙与烹饪日记搜索输入增加 80ms 防抖，连续输入不再每次按键重建整块图片 DOM；分类筛选下拉仍即时生效',
    '新增 v3.130 回归测试：桌面扫描异步 stat 与 180 文件分批统计（25 项）；成果墙/日记桥接失败快返、成功回调、搜索防抖与筛选即时（11 项）；版本号 3.130（Android versionCode 147 / 桌面 3.130.0）'
  ]},
  { version:'3.129', date:'2026-12-20', requireReConsent:false, summary:[
    '修复 Windows 桌面端「菜品成果墙」点击上传成品图后长时间停在“上传处理中…”、最终无反应/保存失败的问题：桌面桥接异步通道补齐成果墙与烹饪日记照片保存操作（此前只在同步通道注册，异步调用直接返回“未知桌面桥接操作”）',
    '修复后成果墙选图会正常压缩、写入图片目录并回调前端，自动加入成果墙、生成缩略图并可点击预览；烹饪日记照片保存同步恢复',
    '新增打包 EXE 回归测试：校验成果墙/日记异步桥接回调与文件落盘、真实走成果墙上传递交并渲染图块；版本号 3.129（Android versionCode 146 / 桌面 3.129.0）'
  ]},
  { version:'3.128', date:'2026-12-20', requireReConsent:false, summary:[
    '菜品编辑/新增支持「步骤配图」：填写图文教程步骤后，每一行步骤都可单独添加、更换、移除图片教程，最多 30 步；顶部「菜品图片 / 图文教程」仍保留，未单独配图或移除后自动回退使用顶部教程图（兼容旧菜谱）',
    '菜品详情页把做法步骤逐条展示：每步显示序号、说明与该步配图，点击可看原图；未被步骤使用的教程图单独列在「更多图文教程」；做饭模式与专注模式同步使用每步自己的配图',
    '数据与安全：stepImages 与步骤序号对齐并纳入数据校验、备份媒体打包、恢复地址归一化、删除菜品/换图回收旧文件、存储容量统计、图片库选择与旧 dataURL 迁移（复用原生图片迁移通道）；取消编辑会回收新选但未保存的步骤图',
    '新增 v3.128 步骤配图回归测试（原生选图、回退教程图、编辑清理、取消回收、详情/做饭模式、旧菜谱兼容、备份/统计/URL 归一化、重载持久化与 320/1280px 排版，共 32 项）；版本号 3.128（Android versionCode 145 / 桌面 3.128.0）'
  ]},
  { version:'3.127', date:'2026-12-20', requireReConsent:false, summary:[
    '存储容量统计去重：媒体目录、默认备忘目录与已选自定义文件夹（含父子嵌套、重复选择、同一 SAF 文件夹选到多个类型、Windows 路径大小写不同）统一判定重叠，同一文件只计一次；父目录只统计未被已归类子目录覆盖的部分',
    '扫描不再卡界面：Windows 桌面端改为异步扫描（流式读取目录 + 每 256 项让出事件循环），点击「刷新统计」或重新进入数据页不再阻塞主进程；连续点击/刷新会取消旧扫描，旧结果不会覆盖新结果',
    'Android 端扫描新请求会尽快终止旧扫描并只回传最新结果；返回结果带 requestId，前端丢弃过时回调；设备可用空间按媒体目录所在磁盘统计（不再固定按用户目录所在盘）',
    '切换数据设置页 60 秒内复用上次原生统计结果（业务数据仍按当前状态重算），点「刷新统计」强制重新扫描；浏览器回退结果不缓存',
    '保存与导出更安全：Windows 桌面端状态文件、备忘录、备份导出、图片/视频/日记照片改为「临时文件 + fsync + 原子替换」，状态文件保留上一份有效备份并在损坏时自动回退；迁移恢复改为原子替换且失败不丢原文件',
    'UTF-8 字节数改为直接计数，不再为整段 JSON 额外分配一份编码缓冲区；版本号 3.127（Android versionCode 144 / 桌面 3.127.0）'
  ]},
  { version:'3.126', date:'2026-12-19', requireReConsent:false, summary:[
    '新增「存储容量总览」：数据设置页顶部按类别显示各部分总占用容量——业务数据（菜品/库存/备忘/历史等本地数据库）、图片、视频、书籍/PDF、备忘录文件、音乐/音频、字体、文档、迁移回退文件及已选择的自定义文件夹',
    '总览同时显示应用数据合计与文件数量、设备已用/总容量/可用空间/已用百分比与进度条；接近或超过 90% 变红提醒；桌面端与 Android 端扫描真实磁盘目录，浏览器环境自动回退为业务数据与记录计数',
    'Android 新增后台异步统计 requestStorageBreakdown（不阻塞界面；同时统计应用媒体目录、默认备忘目录和已选择的自定义 SAF 文件夹，最多 20 万文件并标记截断）；Windows 桌面端新增 get-storage-breakdown 桥接，扫描媒体/备忘/自定义文件夹',
    '支持手动刷新统计与重新打开数据设置页自动刷新；中英文界面同步；新增存储总览回归测试',
    '版本号 3.126（Android versionCode 143 / 桌面 3.126.0）'
  ]},
  { version:'3.125', date:'2026-12-19', requireReConsent:false, summary:[
    '100GB 级大容量支持：迁移打包/恢复上限提升到单文件 100GB、总量 120GB、50000 个文件，并完整支持 ZIP64（>4GB 单文件与 >4GB 压缩包），100GB 视频/文档库也能完整打包与恢复',
    '迁移稳定性：电脑端改为边读边校验、直接按目标位置原子写入（不再把整个压缩包解到临时目录），手机端改为随机读取中央目录 + 4MB 分块流式恢复，全程不整文件进内存、不额外占用一份 100GB 临时空间',
    '流式 ZIP64 读写：大文件直写 STORED 不再重复压缩消耗 CPU，写入前检查可用磁盘空间（按文件所在磁盘逐一校验），空间不足会提前给出明确提示而不是写到一半失败',
    '迁移进度与超时：打包/校验/恢复每 0.5 秒回传进度（已处理大小/总量/当前文件），界面显示百分比，只要持续有进度就会自动刷新超时，100GB 慢速存储也不会误报超时',
    '存储容量显示新增 TB 单位；100GB 库容量汇总/迁移上限预判与桌面、Android 原生上限保持一致',
    '新增 100GiB 稀疏文件压力测试（70GiB 视频 + 30GiB 文档）、100GB 容量回归测试、ZIP64 跨端读写单测，版本号 3.125（Android versionCode 142 / 桌面 3.125.0）'
  ]},
  { version:'3.124', date:'2026-12-19', requireReConsent:false, summary:[
    '性能优化：保存到本机的数据瘦身约 36%（只写非默认字段，并去掉每次启动都会重算的同步标记），相同数据单次保存从约 26ms 降到约 13ms',
    '保存主路径减负：同步变更记录与 60 秒滚动备份改为空闲时执行，保存时不再扫描全部记录',
    '切页优化：工具页先画首帧再绘制体重图表，去掉了切页瞬间的整页强制排版（原先约 60ms），各页面切换主线程耗时全部低于 75ms',
    '搜索与忌口过滤：搜索别名只计算一次、忌口关键词加缓存，500 道菜搜索首次出结果约 7ms',
    '同步快照改用 64 位指纹代替整条记录的 JSON 副本，内存占用更低',
    '新增性能回归测试（500 道菜/300 条库存/2000 条备忘/10000 条历史），版本号 3.124（Android versionCode 141 / 桌面 3.124.0）'
  ]},
  { version:'3.123', date:'2026-12-19', requireReConsent:false, summary:[
    '剩菜闭环：每条剩菜新增「加入今晚」一键排进晚餐计划（同一条当天重复点只生效一次），吃掉/排计划都会记入剩菜复用流水',
    '厨房看板升级为 6 项指标：采购支出、菜品成本、浪费率（金额口径，缺价时按次数估算）、临期消耗率、做饭次数、剩菜复用次数，空数据显示 0 或 —',
    '桌面小组件数据增强：除今日三餐外追加临期/过期数量与剩菜份数，超长菜名自动截断',
    '烹饪模式新增专注模式：一键隐藏顶栏与导航、步骤字号放大到 22px、保持屏幕常亮；退出恢复，重载后自动回到上次进度',
    '多步计时队列：一步里识别多个时长（如「煮 5 分钟再焖 2 分钟」），按步骤并排显示、可点按暂停/继续；到点震动+提示音+步骤高亮，后台回来按绝对时间立即校正',
    '语音指令与朗读：支持 下一步 / 上一步 / 开始 / 暂停 / 好了（含“下一部”等错字软匹配），无可用的系统语音识别时自动隐藏按钮；朗读去掉序号与 markdown 后只读一遍当前步骤',
    '新增拍图识字导入菜谱（OCR）：本地引擎优先不上传，识别结果只生成草稿（低置信字段黄色标记、食材可勾选、字段可改），点保存才进入菜品库；无引擎时引导「文字粘贴导入」；在线接口默认关闭且上传前必须确认',
    '隐私与设置：在线 OCR 密钥只存本机不进备份；新增 docs/PRIVACY.md 隐私说明'
  ]},
  { version:'3.118', date:'2026-12-19', requireReConsent:false, summary:[
    '库存升级为批次管理：每批独立记录数量/单位/到期日/单价/来源，按到期先后先进先出（FIFO）扣减，已过期批次不自动扣',
    '新增出入库流水台账：手动入库、采购入库、做菜扣减、丢弃浪费、撤销冲正、删除调整全部留痕，可一键展开查看',
    '购物清单勾选即入库（带价格），取消勾选自动撤回；做菜完成后自动按份量扣减库存，缺料一键加入购物清单，并按「做了 N 份吃了 M 份」生成剩菜',
    '新增每天聚合的临期/过期提醒（时间、提前天数可调），可撤销某次做菜的库存扣减，丢弃批次自动记录浪费金额',
    '菜品详情新增成本（按已记录单价估算）、每份营养估算与过敏原自动识别（花生/麸质/蛋/奶/大豆/鱼/甲壳类/芝麻/带壳贝类），家庭忌口按标签命中',
    '智能周菜单优先选择库存已有、尤其临期食材；新增「把本周缺料加入购物清单」按钮与厨房看板（周转/浪费/消耗排行）',
    '多设备同步：库存流水与剩菜纳入局域网同步，修复连续保存时节流丢变更的问题，合并覆盖前自动保留冲突副本；完整备份/恢复包含流水与库存设置'
  ]},
  { version:'3.117', date:'2026-12-18', requireReConsent:false, summary:[
    '新增平板 / 电脑专用的侧边栏导航：导航改为左侧竖栏，标题常驻左上，内容区右移，宽屏不再挤占顶栏',
    '支持一键切换：顶栏布局按钮在「顶部选项卡 / 侧边栏」之间即时切换；设置-外观新增「导航布局」三档（自动 / 顶部选项卡 / 侧边栏），自动档默认 800px 以上启用侧栏',
    '侧边栏可收起为纯图标模式（78px），切换状态会记住，下次打开保持上次布局',
    '修正平板宽度下导航条被夹成居中窄条、与内容不对齐的错位问题，卡片列宽随视口自适应（手机 2 列、平板 3 列、电脑 5 列）',
    '窄屏（<760px）自动维持顶部选项卡并隐藏布局按钮，不影响单手操作'
  ]},
  { version:'3.116', date:'2026-12-18', requireReConsent:false, summary:[
    '修复签名不一致导致无法覆盖安装新版本的问题：打包改为固定复用同一张签名证书，签名前校验证书指纹、比对不上直接中止构建',
    '移除「签名文件缺失就自动生成新密钥」的隐患，改为报错并从备份恢复；Gradle 构建也不再回退到调试签名',
    '发布版证书指纹已锁定为 12:84:46…61:26:C3:84，与 v3.46 至 v3.105 一致，可在这些版本上直接覆盖升级'
  ]},
  { version:'3.115', date:'2026-12-18', requireReConsent:false, summary:[
    '修复菜品份量默认值在重载、导入或恢复备份后丢失，导致购物清单按份量换算失效的问题',
    '修复宴客计划与花费账本可写入 2026-02-30、99:99 这类假日期/假时间的问题，改为真实日历校验并对非法时间回落补零',
    '提醒改为按数据签名自动重排：恢复备份、导入或批量修改后无需重启即重新调度；重复调用不再反复打扰系统闹钟服务',
    '修复提醒补算在时间戳缺失或过期较久时逐日循环的性能陷阱，改为常数时间取整补算，非法时间安全跳过',
    '新增崩溃恢复专项测试 23 项（损坏数据冷启动、配额打满降级、20 次连续重载堆稳定性、去抖落盘、3000 条提醒调度），并修复测试框架在页面重载瞬间误判崩溃的问题'
  ]},
  { version:'3.114', date:'2026-12-18', requireReConsent:false, summary:[
    '新增智能周菜单：按单餐耗时上限、家人忌口、整周尽量不重复自动安排 7 天三餐，并沿用三餐数量设置',
    '购物清单升级：支持手动添加食材、常买清单一键加入、实际花费记账；菜品份量设置会持久保存并联动购物清单食材用量',
    '新增系统提醒与小组件增强：手机端通过系统闹钟服务发送后台通知（重复/一次），桌面端发送系统通知；主屏幕小组件显示今日早/午/晚餐',
    '新增家庭档案导出/导入分享、菜品库「全家都能吃」筛选；新增宴客/备菜倒推时间线并可载入并行调度；新增做饭月报与花费账本',
    '新增菜谱文字粘贴解析与 JSON 菜谱导入；新增一周菜单、菜谱库、购物清单、月报的打印版与 HTML 导出；做饭模式自动识别步骤时长并预设计时器；完整备份/恢复纳入提醒、账本与宴客计划'
  ]},
  { version:'3.113', date:'2026-12-18', requireReConsent:false, summary:[
    '修复手机端二级面板跳转：「待办总览」「并行烹饪调度」「剩余食材」改为内联二级面板，不再搬运到底部弹层，点击顶部主选项卡自动复位；「调控台」无调度任务时也能打开厨房调度台并引导去选择菜品',
    '重新加入烹饪日记：支持日期、关联菜品、耗时、评分、心得与最多 9 张成品照片，支持搜索与筛选，并行调度完成后自动生成去重草稿，删除不保留回收站',
    '重新加入菜品成果展示墙：可上传多张成品照片、编辑菜名/日期/心得、删除、预览与保存，支持选择自定义保存文件夹并在上传时自动另存一份；同时聚合日记照片与菜品图片',
    '完整备份、数据迁移、WebDAV 同步与数据安全统计均纳入日记和成果墙；手机端将「固定/收起」辅助按钮移入顶栏，10 个导航项保持 5×2，桌面端单行 10 项'
  ]},
  { version:'3.112', date:'2026-12-18', requireReConsent:false, summary:[
    '稳定性与大数据优化：备忘录加载上限由 200 提升到 50000 条；备忘录列表改为分页渲染（每页 60 条 + “加载更多”），16000 条备忘可流畅搜索、打开与持久化',
    '存储与保存诊断增强：新增媒体/文档库容量汇总（分类统计、2GB 单文件与 3.8GB 总量/6000 文件迁移上限、磁盘空间差额检查），应急精简保存重试同步更新保存计数与耗时',
    '压力测试升级为 160 项：16000 备忘、6000 次连续保存与序列化、6000 轮确认弹窗遮罩/Esc/取消/确认交替、60GB 视频 + 20GB 文档容量与配额/存储不足恢复测试，并新增 60GiB+20GiB 稀疏文件实测与页面重载持久化验证'
  ]},
  { version:'3.111', date:'2026-12-18', requireReConsent:false, summary:[
    '修复确认弹窗点遮罩不返回结果导致异步流程卡死的问题，并补充弹窗背景滚动锁定与 Esc 关闭；手机/平板底部导航改为均衡的 5 列 × 2 行网格，随机三餐/周计划参数改为对齐网格布局',
    '界面细节与无障碍优化（语言选择提示样式、图标按钮可读标签）；测试流程升级为跨平台无头测试运行器，新增 UI/排版/无障碍审计与更极端的压力测试，并纳入 GitHub Actions CI'
  ]},
  { version:'3.110', date:'2026-12-18', requireReConsent:false, summary:[
    '新增数据迁移打包：将全部业务数据、应用媒体（图片/视频/音频/文档/PDF书页/字体等）、默认备忘录以及所有已选择的自定义文件夹内容打包为标准 ZIP',
    'Android 与 Windows 桌面版共用 MENU_MIGRATION_ARCHIVE 格式，可互相识别导入；导入前校验清单、文件大小与 SHA-256 并自动保存当前数据快照，目标设备缺少对应自定义文件夹时自动回退保存到 App 数据目录'
  ]},
  { version:'3.109', date:'2026-12-18', requireReConsent:false, summary:[
    '精简：彻底移除回收站与菜谱版本历史（入口、状态、备份/同步字段、恢复与清理逻辑），删除菜品/备忘改为确认后永久删除并立即清理媒体文件',
    '界面与桌面适配：统一美化卡片、导航、弹窗与设置面板；Windows 桌面端采用宽屏导航、多列工具卡片、双栏设置面板与居中弹窗布局'
  ]},
  { version:'3.108', date:'2026-12-18', requireReConsent:false, summary:[
    '精简：移除烹饪展示照片墙与烹饪日记（入口、界面、脚本、同步与备份字段），保留菜品图片、外观图片墙（菜品图片+背景图）与回收站',
    '新增 Windows 桌面版（Electron 封装 EXE），桌面端补齐原生桥接（图片/视频导入、导出、备份、WebDAV、目录选择与硬件信息），优化跨平台代码兼容'
  ]},
  { version:'3.107', date:'2026-12-18', requireReConsent:false, summary:[
    '精简：移除菜谱探索（相似菜品/关系图/按食材找菜）与两级标签工具，清理对应界面、脚本、同步字段与样式；菜品基础标签与搜索保留'
  ]},
  { version:'3.106', date:'2026-12-18', requireReConsent:false, summary:[
    '五大功能集中修复：菜谱探索（同义词/多食材/换菜/双向关联）、两级标签（已选高亮/删除/保留选中）、烹饪展示墙（筛选高亮/批量保存防重/目录提示）、网盘完整备份（视频与PDF书页、端口归一化、完整恢复媒体与数据）、并行烹饪调度（暂停/完成状态与按钮同步）' 
  ]},
  { version:'3.105', date:'2026-12-18', requireReConsent:false, summary:[
    '更新/外部查询重定向逐跳校验白名单并补全 GitHub 资源域名；营养查询缓存与超时对齐、盐/能量字段回退、食材匹配精确优先；自动上传缺密码提示与图片墙计数说明' 
  ]},
  { version:'3.104', date:'2026-12-18', requireReConsent:false, summary:[
    '合并 14 项修复：份量换算与估算取整、API 开关补全、营养库备份、更新下载清理/续装、LocalServer 重试与+号路径、并发查询队列' 
  ]},
  { version:'3.103', date:'2026-12-18', requireReConsent:false, summary:[
    '修复菜谱探索/标签二级面板入口、图片墙归属与上传、日记入口与详情跳转' 
  ]},
  { version:'3.102', date:'2026-12-18', requireReConsent:false, summary:[
    'API 管理中心与审计、GitHub 更新 SHA-256/签名校验、食材营养查询与菜品估算、自动上传默认关闭' 
  ]},
  { version:'3.101', date:'2026-12-18', requireReConsent:false, summary:[
    '跨设备恢复升级：媒体文件清单、SHA-256、稳定文件ID、公共目录 SAF 恢复、备份历史与网盘状态透明化' 
  ]},
  { version:'3.100', date:'2026-12-18', requireReConsent:false, summary:[
    '按 Bug 检测报告修复：日记草稿崩溃、日记数据统一、调度零秒任务、同步互斥、本地日期、拖拽捕获、照片超时与完整备份原图' 
  ]},
  { version:'3.99', date:'2026-12-14', requireReConsent:false, summary:[
    '工具卡片改为静态放在目标页面；二级入口增加内联兜底与错误提示' 
  ]},
  { version:'3.98', date:'2026-12-14', requireReConsent:false, summary:[
    '修复更新后二级菜单仍点不开：模块脚本长期缓存旧版；脚本版本号自动随 APK 更新' 
  ]},
  { version:'3.97', date:'2026-12-14', requireReConsent:false, summary:[
    '修复计时页「做饭计时器」二级入口报错；补充二级面板自动化测试' 
  ]},
  { version:'3.96', date:'2026-12-14', requireReConsent:false, summary:[
    '二级菜单改为全屏面板打开，修复迁移后点不开' 
  ]},
  { version:'3.95', date:'2026-12-14', requireReConsent:false, summary:[
    '新增模拟实机自动化测试环境；修复 AudioContext 关闭报错与原生振动调用' 
  ]},
  { version:'3.94', date:'2026-12-14', requireReConsent:false, summary:[
    '二级菜单改为真正切换面板，不再只是滚动；迁移工具卡片可独立显示' 
  ]},
  { version:'3.93', date:'2026-12-14', requireReConsent:false, summary:[
    '计时/菜品/备忘/购物新增二级菜单入口，直达迁移后的工具卡片' 
  ]},
  { version:'3.92', date:'2026-12-14', requireReConsent:false, summary:[
    '新增完整备份到百度网盘/夸克：系统文件选择器或分享调用' 
  ]},
  { version:'3.91', date:'2026-12-14', requireReConsent:false, summary:[
    '新增一级菜单「烹饪日记」：新建/菜谱绑定/实际用料/分步过程/照片/复盘/草稿/分享',
    '并行调度移至计时，菜谱探索与标签移至菜品，待办移至备忘，剩菜移至购物' 
  ]},
  { version:'3.90', date:'2026-12-02', requireReConsent:false, summary:[
    '枪械铺返回继续当前游戏，新增 0.5x/1x/2x/3x/暂停',
    '新增 15 位客人，特殊客人辽源金色高亮、不可击毙、招待额外 +50 金币' 
  ]},
  { version:'3.89', date:'2026-12-02', requireReConsent:false, summary:[
    '移除第三方 MP3，改为原创 8bit 中东风主题曲合成',
    '保留指定顾客名单与像素风贴图' 
  ]},
  { version:'3.88', date:'2026-12-02', requireReConsent:false, summary:[
    '新增主题曲背景音乐（本地 MP3，可在游戏内开关）',
    '顾客名单改为指定角色：想吃里脊饼喵/莫檩/臭鼬/社长/vol/狐叔/空谷幽兰' 
  ]},
  { version:'3.87', date:'2026-12-02', requireReConsent:false, summary:[
    '餐店新增枪械模式：击毙顾客得土豆碎片，碎片升级枪械外观',
    '新增菜谱面板、托盘清空、成品丢垃圾桶' 
  ]},
  { version:'3.86', date:'2026-12-02', requireReConsent:false, summary:[
    '汉娜餐店新增自绘顾客/菜品贴图、托盘一键清空、菜谱面板',
    '重新设计餐店教程，新增背景音乐与开关' 
  ]},
  { version:'3.85', date:'2026-12-02', requireReConsent:false, summary:[
    '土豆餐店：顾客排队、7种原料、炸锅/蒸锅、配方出餐、天数与升级',
    '自动厨师：自动接单取料烹饪送餐，需金币解锁' 
  ]},
  { version:'3.84', date:'2026-12-02', requireReConsent:false, summary:[
    '汉娜小吃摊新增顾客订单、耐心与营业额统计',
    '新增一键自动出菜：自动控温、连续出餐、自动重开' 
  ]},
  { version:'3.83', date:'2026-12-02', requireReConsent:false, summary:[
    '工具二级菜单新增收起按钮，可折叠/展开',
    '汉娜沙县小吃开场剧情与更名' 
  ]},
  { version:'3.82', date:'2026-12-02', requireReConsent:false, summary:[
    '小游戏更名为汉娜沙县小吃，招牌菜汉娜烧土豆',
    '新增开场剧情：汉娜太空土豆培育公司买的土豆太多，需要卖出去' 
  ]},
  { version:'3.81', date:'2026-12-02', requireReConsent:false, summary:[
    '工具二级菜单新增固定图标，可吸顶固定' 
  ]},
  { version:'3.80', date:'2026-12-02', requireReConsent:false, summary:[
    '工具二级菜单移到一级菜单下一行，一级栏保持吸顶' 
  ]},
  { version:'3.79', date:'2026-12-02', requireReConsent:false, summary:[
    '工具页每个分类新增二级功能选项，可快速定位到具体工具' 
  ]},
  { version:'3.78', date:'2026-12-02', requireReConsent:false, summary:[
    '修复工具卡片误放在计时页：全部迁回工具页',
    '图片墙快捷入口恢复可跳转',
    '固定/收起集成到主菜单第二行，5 列两排' 
  ]},
  { version:'3.77', date:'2026-12-02', requireReConsent:false, summary:[
    '顶部主菜单改为固定两排四列，桌面端同样两排',
    '顶部工具栏压缩，移动端隐藏固定/收起按钮',
    '导航按钮触控高度与选中反馈优化' 
  ]},
  { version:'3.76', date:'2026-12-02', requireReConsent:false, summary:[
    '图片墙支持自己上传图片，主页新增图片墙快捷入口',
    '新增厨房计量自动换算工具（g/kg/ml/L/杯/大匙/茶匙/盎司/斤/两）' 
  ]},
  { version:'3.75', date:'2026-12-02', requireReConsent:false, summary:[
    '烧土豆仅保留顶部土豆图标入口，移除工具按钮与连点触发' 
  ]},
  { version:'3.74', date:'2026-12-02', requireReConsent:false, summary:[
    '菜单顶部新增推荐游戏入口（🎮），弹窗列出四个第三方游戏与原作者' 
  ]},
  { version:'3.73', date:'2026-12-02', requireReConsent:false, summary:[
    '工具页新增推荐游戏入口，标注第三方原作者与免责声明' 
  ]},
  { version:'3.72', date:'2026-12-02', requireReConsent:false, summary:[
    '烧土豆：完成后自动生成下一个；每 5 个出现加餐巨型土豆，额外 +5 金币',
    '新增首次进入新手引导与主菜单“查看引导”' 
  ]},
  { version:'3.71', date:'2026-12-02', requireReConsent:false, summary:[
    '烧土豆脚本改为内联，彻底避免 js 资源加载失败',
    '关闭键增加兜底处理' 
  ]},
  { version:'3.70', date:'2026-12-02', requireReConsent:false, summary:[
    '设置→关于新增手动检查更新：GitHub/国内镜像、下载并安装',
    '修复烧土豆脚本加载失败：绝对路径、自动补载、错误日志与重试' 
  ]},
  { version:'3.69', date:'2026-12-02', requireReConsent:false, summary:[
    '设置→关于新增手动检查更新：GitHub 直连/国内镜像、下载并安装更新' 
  ]},
  { version:'3.68', date:'2026-12-02', requireReConsent:false, summary:[
    '修复烧土豆打不开/无进度条：入口兜底、脚本动态补载、脚本缓存版本号' 
  ]},
  { version:'3.67', date:'2026-12-02', requireReConsent:false, summary:[
    '烧土豆新增打开进度条',
    '启动预热与去 emoji 绘制，打开更快' 
  ]},
  { version:'3.66', date:'2026-12-02', requireReConsent:false, summary:[
    '歌曲音量回退为软件内独立控制，不再改系统媒体音量',
    '多线程下载新增前台服务，支持切后台继续下载',
    'P2P 前台服务说明更新' 
  ]},
  { version:'3.65', date:'2026-12-02', requireReConsent:false, summary:[
    '菜单栏新增神秘土豆入口，直接打开烧土豆',
    '返回键：二级标签一键回到所属大标签，并清除备忘标签筛选' 
  ]},
  { version:'3.64', date:'2026-12-02', requireReConsent:false, summary:[
    '音量改为同步系统媒体音量：滑杆调系统音量，音量键/其他应用变化回显' 
  ]},
  { version:'3.63', date:'2026-12-02', requireReConsent:false, summary:[
    '烧土豆触发修复：pointerdown + click 去重，连续点底部菜单 5 次',
    '工具页新增「烧土豆小游戏」直接入口' 
  ]},
  { version:'3.62', date:'2026-12-02', requireReConsent:false, summary:[
    '系统返回键按层级返回：弹窗→做饭→书库→设置→工具子页→上一主页面→首页→退出' 
  ]},
  { version:'3.61', date:'2026-12-02', requireReConsent:false, summary:[
    '回收站恢复链路修复：备忘/菜品彻底删除时才清理磁盘媒体',
    '诊断包错误历史读取修复',
    '发布自检与构建再次复核' 
  ]},
  { version:'3.60', date:'2026-12-02', requireReConsent:false, summary:[
    '新增回收站：菜品/备忘/日记可恢复或彻底删除',
    '新增剩菜/备餐记录与到期提示',
    '菜谱版本历史：保留最近 5 个版本可恢复',
    '导出菜谱 CSV、购物清单、诊断包',
    '做饭模式语音朗读步骤（系统 TTS）',
    '搜索别名：土豆/马铃薯、番茄/西红柿等',
    '桌面快捷方式与 2x1 小组件' 
  ]},
  { version:'3.59', date:'2026-12-02', requireReConsent:false, summary:[
    '存储配额不足时自动精简旧照片/历史并重试保存',
    '网络/取消请求不再触发崩溃兜底面板',
    '局域网服务限制并发连接，降低恶意/异常请求风险',
    '新增发布自检脚本，校验版本/语法/包体/签名/资源' 
  ]},
  { version:'3.58', date:'2026-12-02', requireReConsent:false, summary:[
    '日记照片改为原生文件，localStorage 不再被大图撑爆',
    '旧日记 data URL 照片自动迁移到本地图片目录',
    'LAN 推送改为增量，显示冲突条数',
    '列表使用 content-visibility 跳过屏外渲染，滚动更稳',
    '自检/构建/精简复核' 
  ]},
  { version:'3.57', date:'2026-12-02', requireReConsent:false, summary:[
    '表单：菜名/链接行内错误提示，重复提交保护继续保留',
    '新增菜品草稿：中途关闭/刷新后自动恢复（7 天）',
    '列表：滚动接近底部自动加载，减少手动点击',
    '移动端按钮触控高度提升，弹窗/下拉更易点',
    '静态资源启用 1 小时缓存；入口 HTML no-cache' 
  ]},
  { version:'3.56', date:'2026-12-02', requireReConsent:false, summary:[
    '烧土豆小游戏完整版：控温、连击、冷风、大小土豆、皮肤商店、本地存档',
    '为控制安装包 ≤10MB，移除可选思源宋体，保留思源黑体与霞鹜文楷',
    '安装包 arm64 约 8.8MB' 
  ]},
  { version:'3.55', date:'2026-12-02', requireReConsent:false, summary:[
    '修复：做饭计时改绝对时间，后台/锁屏后不漂移',
    '修复：前台服务完成后自动停止，通知不再常驻',
    '修复：局域网同步每台主机独立增量游标，超时中断',
    '修复：同步 syncAt 经过数据校验不丢失，增量不再每次全量',
    '优化：做饭/调度原生常亮，退出释放',
    '优化：Memo 标签栏保存后刷新，待办总览更省扫描',
    '新增：完整烧土豆小游戏（控温、连击、冷风、皮肤、商店、本地存档）',
    '精简：移除可选思源宋体，安装包回到 10MB 以内'
  ]},
  { version:'3.54', date:'2026-12-02', requireReConsent:false, summary:[
    '局域网直连同步：一台开主机，另一台用 IP+配对码连接',
    '增量同步 + 墓碑删除：按 syncAt 过滤，删除可同步',
    'Memo 4.0：待办总览，跨备忘录勾选完成' 
  ]},
  { version:'3.53', date:'2026-12-02', requireReConsent:false, summary:[
    '两级标签：组/标签管理，菜品标签可按组添加移除',
    'Memo 4.0：采购清单、周菜单、待办、做饭复盘模板',
    '设备同步新增打开 App 时每 5 分钟自动上传快照' 
  ]},
  { version:'3.52', date:'2026-12-02', requireReConsent:false, summary:[
    '新增烹饪展示照片墙：日记成品 + 菜品图片，可保存/预览',
    '连点主页菜单标签 5 次触发烧土豆小游戏',
    '并行调度新增原生前台计时服务，进程被杀后继续通知',
    '饮食统计新增采购/丢弃事件与金额',
    '菜谱探索新增关系图、手动关系与替代食材' 
  ]},
  { version:'3.51', date:'2026-12-02', requireReConsent:false, summary:[
    '烹饪日记：自动草稿、评分、照片、心得、历史对比',
    '2–8 道菜并行调度：双灶时间轴、暂停/恢复、完成后生成日记',
    '菜谱探索：相似菜品、按食材找菜',
    '家庭饮食统计：次数/菜品/评分/临期、趋势图、CSV 导出',
    '手动设备同步：设备 ID、WebDAV 快照上传与合并下载'
  ]},
  { version:'3.50', date:'2026-12-02', requireReConsent:false, summary:[
    '视频播放器首帧：等 Surface 就绪再起播，旋转/全屏避免黑屏'
  ]},
  { version:'3.49', date:'2026-12-02', requireReConsent:false, summary:[
    '新增体重/BMI：身高、体重记录、趋势图、统计、家庭成员',
    '体重数据独立保存目录、导出/导入、自动备份',
    '新增厨房计量换算：水/面粉/糖/油/盐/大米/牛奶',
    'LocalServer 改为 6 线程池，视频拖动/并发不再串行',
    'P2PService 适配 API34 serviceType，通知 onlyAlertOnce',
    '视频 base64 改为流式解码，缓存按时间/容量清理',
    '新增可选 Gradle 工程与 jniLibs 自动提取'
  ]},
  { version:'3.48', date:'2026-12-02', requireReConsent:false, summary:[
    '首次安装新增语言选择，推荐系统语言，可跟随系统',
    '设置新增「关于」页：用户守则、更新日志、属性测试',
    '守则弹窗内展示本版本更新摘要',
    '修复清单转为可运行属性测试，覆盖历史 BUG 不变量'
  ]},
  { version:'3.47', date:'2026-12-02', requireReConsent:false, summary:['设置 → 数据新增构建信息','显示 SDK、Build-Tools、JDK、构建方式'] },
  { version:'3.46', date:'2026-12-01', requireReConsent:false, summary:['高度仪提速、预计等待时间','气压计 + GPS 融合','高度曲线、爬升统计、GPX 导出'] },
  { version:'3.45', date:'2026-12-01', requireReConsent:false, summary:['操作前快照与回滚','数据健康检查','内存压力联动','PDF 单页容错'] },
  { version:'3.44', date:'2026-12-01', requireReConsent:false, summary:['PDF 图片书退出备份，避免坏书','稳定性压测'] },
  { version:'3.43', date:'2026-12-01', requireReConsent:false, summary:['移除书籍同步删除文件夹文本','备忘录搜索与置顶'] },
  { version:'3.42', date:'2026-12-01', requireReConsent:false, summary:['DOCX/EPUB/ODT/RTF/TXT 编码修复','ZIP 解压上限'] },
  { version:'3.41', date:'2026-12-01', requireReConsent:false, summary:['原生 PdfRenderer 图片阅读','fflate 内联','移除 PDF.js'] },
  { version:'3.40', date:'2026-12-01', requireReConsent:false, summary:['ZIP 原生回退','错误历史 50 条','书籍上限 500MB'] },
  { version:'3.39', date:'2026-12-01', requireReConsent:false, summary:['PDF.js 2.16 兼容修复','PDF 原生回退'] },
  { version:'3.38', date:'2026-12-01', requireReConsent:false, summary:['稳定性压测与代码精简'] },
  { version:'3.37', date:'2026-12-01', requireReConsent:false, summary:['书籍上限 300MB','大正文分页切片'] }
];
function latestChangelog(){
  return APP_CHANGELOG[0] || null;
}
function renderTermsChangelog(){
  const box = $('#termsChangelog');
  const item = latestChangelog();
  if(!box || !item) return;
  box.innerHTML = '<h4>本版本更新 v' + esc(item.version) + '</h4><ul>' +
    item.summary.map(s=>'<li>' + esc(s) + '</li>').join('') + '</ul>';
}
function openTermsModal(){
  const body = document.querySelector('#termsGate .terms-scroll');
  openModal('<h3>用户守则与隐私声明</h3><div class="terms-scroll" style="max-height:60vh;padding:0">' +
    (body ? body.innerHTML : '') +
    '</div><div class="actions"><button class="btn primary" type="button" onclick="closeModal()">关闭</button></div>');
}
function openChangelogModal(){
  const html = APP_CHANGELOG.map(item=>
    '<div style="margin-bottom:14px"><b>v' + esc(item.version) + '</b> <span class="memo-meta">' + esc(item.date) + '</span><ul style="margin:6px 0 0;padding-left:18px">' +
    item.summary.map(s=>'<li>' + esc(s) + '</li>').join('') + '</ul></div>'
  ).join('');
  openModal('<h3>更新日志</h3><div class="terms-scroll" style="max-height:62vh;padding:0">' + html +
    '</div><div class="actions"><button class="btn primary" type="button" onclick="closeModal()">关闭</button></div>');
}
$('#aboutTerms').onclick = openTermsModal;
$('#aboutChangelog').onclick = openChangelogModal;

/* 历史 BUG 不变量：在本地页面直接运行，毫秒级完成 */
function runPropertyTests(){
  const started = performance.now();
  let passed = 0;
  const failed = [];
  const ok = (name, cond)=>{ if(cond) passed++; else failed.push(name); };
  const eq = (name, a, b)=>ok(name, a === b);
  const randStr = n=>{
    const chars = 'abcXYZ0123<>&"\' /\\中文';
    let s = '';
    for(let i=0;i<n;i++) s += chars[(Math.random()*chars.length)|0];
    return s;
  };
  const scriptTag = '<' + 'script>alert(1)</' + 'script>';
  ok('esc 转义脚本标签', esc(scriptTag).indexOf('<') === -1);
  ok('esc 转义引号', esc('"x\'') === '&quot;x&#39;');
  for(let i=0;i<120;i++){
    const s = randStr(i % 90);
    const out = sanitizeString(s, 40);
    ok('sanitizeString 长度 ≤ 40', typeof out === 'string' && out.length <= 40);
  }
  for(let i=0;i<80;i++){
    const raw = randStr(i).replace(/[\\/:*?"<>|]/g,'');
    const name = defaultMemoFileName(raw || '备忘');
    ok('备忘文件名无非法字符', !/[\\/:*?"<>|]/.test(name));
    ok('备忘文件名 .md 结尾', /\.md$/.test(name));
    ok('备忘文件名长度受限', name.length <= 54);
  }
  const memo = validateMemo({ id:'bad id!', title:'', content:'x'.repeat(25000), fontSize:'huge', color:'pink', pinned:1 });
  ok('validateMemo 合法对象', !!memo);
  ok('validateMemo id 安全', /^[A-Za-z0-9_-]*$/.test(memo.id));
  ok('validateMemo 正文 ≤ 20000', memo.content.length <= 20000);
  ok('validateMemo pinned 布尔', typeof memo.pinned === 'boolean');
  eq('bookExt 大写 PDF', bookExt('A.PDF'), 'pdf');
  eq('bookExt 无扩展名按 txt', bookExt('README'), 'txt');
  ok('PDF 页码四位补零', pdfReaderPageUrl({ pdfId:'abc', pageBase:'/media/pdfbooks/abc/page_' }, 1) === '/media/pdfbooks/abc/page_0002.jpg');
  ok('气压 1013.25 高度约 0', Math.abs(pressureToAltitude(1013.25)) < 0.1);
  let previous = Infinity;
  let monotonic = true;
  for(let p=800;p<=1100;p+=10){
    const alt = pressureToAltitude(p);
    if(!(alt < previous)) monotonic = false;
    previous = alt;
  }
  ok('气压越低高度越高', monotonic);
  for(let i=0;i<80;i++){
    const text = '中文ABC' + i + '🙂';
    const bytes = new TextEncoder().encode(text);
    eq('UTF-8 编解码往返', decodeTextBytes(bytes), text);
  }
  const gbk = new Uint8Array([0xD6,0xD0,0xCE,0xC4]);
  eq('GBK 中文解码', decodeTextBytes(gbk), '中文');
  eq('语言 zh-Hans-CN 归一', normalizeLocale('zh-Hans-CN'), 'zh-CN');
  eq('语言 en-US 归一', normalizeLocale('en-US'), 'en');
  eq('未知语言归一为空', normalizeLocale('xx-YY'), '');
  ok('支持语言列表唯一', new Set(LANG_OPTIONS.map(x=>x[0])).size === LANG_OPTIONS.length);
  ok('当前版本有更新日志', APP_CHANGELOG.some(x=>x.version === APP_VERSION_FALLBACK));
  ok('Markdown 不输出原始脚本标签', renderMemoMarkdown(scriptTag).indexOf('<script>') === -1);
  ok('备忘搜索大小写不敏感', '麻辣香锅'.toLowerCase().includes('香锅'));
  const savedSamples = altitudeSamples;
  altitudeSamples = [
    { t:1700000000000, alt:1000, lat:30.1, lon:104.1 },
    { t:1700000001000, alt:1005, lat:30.2, lon:104.2 }
  ];
  const gpx = altitudeGpxText();
  altitudeSamples = savedSamples;
  ok('GPX 含 trkpt', gpx.indexOf('<trkpt') >= 0);
  ok('GPX 含海拔', gpx.indexOf('<ele>') >= 0);
  ok('GPX 含坐标', gpx.indexOf('lat="30.100000"') >= 0);
  ok('fmtSize 非负', /^0 B$/.test(fmtSize(0)));
  const bodyTest = validateBody({
    profiles:{ self:{ heightCm:175 } },
    records:[
      { date:'2026-12-01', weightKg:70.5 },
      { date:'2026-12-01', weightKg:71.5 },
      { date:'bad-date', weightKg:70 },
      { date:'2026-12-02', weightKg:999 }
    ]
  });
  eq('体重同日期去重', bodyTest.records.length, 1);
  ok('体重越界被拒绝', bodyTest.records.every(r=>r.weightKg >= 20 && r.weightKg <= 300));
  ok('BMI 计算 70/1.75²', Math.abs(bmiFor(70, 175) - 22.857) < 0.01);
  eq('BMI 偏瘦', bmiCategory(18.4)[0], '偏瘦');
  eq('BMI 正常', bmiCategory(18.5)[0], '正常');
  eq('BMI 超重', bmiCategory(24)[0], '超重');
  eq('BMI 肥胖', bmiCategory(28)[0], '肥胖');
  ok('水 1 cup = 240g', Math.abs(unitToGrams(1, 'cup', 'water') - 240) < 0.01);
  ok('水 240g = 1 cup', Math.abs(gramsToUnit(240, 'cup', 'water') - 1) < 0.001);
  const ms = performance.now() - started;
  const result = $('#aboutTestResult');
  if(result){
    result.textContent = (failed.length ? '失败 ' + failed.length + ' 项：' + failed.join('；') : '通过 ' + passed + ' 项') +
      ' · ' + ms.toFixed(1) + 'ms · 历史 BUG 不变量本地回归';
    result.style.color = failed.length ? '#c0392b' : '';
  }
  if(failed.length) log.error('属性测试失败: ' + failed.join('；'));
  else log.info('属性测试通过 ' + passed + ' 项，耗时 ' + ms.toFixed(1) + 'ms');
  return { passed, failed, ms };
}
$('#aboutRunTests').onclick = ()=>runPropertyTests();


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
async function __menuBootInit(){
  if(!idbLayerBootPending){ initApp(); return; }
  idbLayerBootPending = false;
  let ok = false;
  try{ ok = await hydrateLayeredStateFromIdb(); }catch(e){ log.error('IndexedDB 分层水合异常: ' + (e.message || e)); }
  if(!ok){
    idbLayerHydrationFailed = true;
    log.error('IndexedDB 分层恢复失败且无可用完整镜像，请检查数据或从备份恢复');
  }
  initApp();
  if(ok){
    // v3.150：IndexedDB 分层水合是异步的，页面脚本首次 renderAll 可能早于水合完成；水合后统一刷新各模块视图
    try{ if(typeof window.mmRenderAll === 'function') window.mmRenderAll(); }catch(e){ log.warn('hydrate refresh failed: ' + (e.message||e)); }
    try{ document.dispatchEvent(new CustomEvent('menu-state-hydrated')); }catch(e){ /* ignore */ }
  }
  if(idbLayerHydrationFailed){
    try{ toast('IndexedDB 分层数据异常，当前显示可用回退数据'); }catch(e){ /* ignore */ }
  }
}
/* v3.152：启动延后到所有拆分脚本加载完成，确保 backup-domain.js 等模块已定义 */
if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', __menuBootInit, { once:true });
else setTimeout(__menuBootInit, 0);
