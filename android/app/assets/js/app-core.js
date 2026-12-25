const TERMS_VERSION = '2';
const APP_VERSION_FALLBACK = '3.163';

function getAppVersionKey(){
  let version = '';
  if(window.AndroidBridge && AndroidBridge.getAppVersion){
    try{ version = AndroidBridge.getAppVersion() || ''; }catch(e){ /* ignore */ }
  }
  return version || APP_VERSION_FALLBACK;
}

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
  try{ if(typeof flushSave === 'function') flushSave(); }catch(e){ /* 拆分模块尚未加载时忽略 */ }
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
window.addEventListener('beforeunload', ()=>{ try{ if(typeof flushSave === 'function') flushSave(); }catch(e){ /* ignore */ } });
window.addEventListener('pagehide', ()=>{
  try{ if(typeof flushSave === 'function') flushSave(); }catch(e){ /* ignore */ }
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
function closeModal(dismissed){
  const wasOpen = $('#modal').classList.contains('show');
  $('#modal').classList.remove('show');
  document.body.classList.remove('modal-open');
  if(wasOpen && dismissed === true && modalOnDismiss){
    const fn = modalOnDismiss;
    modalOnDismiss = null;
    try{ fn(); }catch(e){ /* ignore */ }
  }
}
$('#modal').addEventListener('click', e=>{ if(e.target.id==='modal') closeModal(true); });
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

/* v3.158：IndexedDB 恢复层、分层写入与按域保存队列已拆到 storage-layer.js（加载在 app-core.js 之后） */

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
    if(typeof flushSave === 'function') flushSave();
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
