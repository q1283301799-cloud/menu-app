/* v3.180 拆分自 app-core.js：配置持久化/分级日志/Loading/全局异常/生命周期 */
/* =========================================================
   配置持久化（独立存储，不和菜品数据混在一起）
   ========================================================= */
const CFG_KEY = 'menu-app-config';
const DEFAULT_CFG = {
  theme: 'light',
  anim: true,
  perfMode: 'auto',
  launchMode: 'classic',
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
    extra: extra ? { ...extra, stack: extra.stack ? String(extra.stack).slice(0, 1600) : undefined } : null
  };
  logs.push(entry);
  if(logs.length > LOG_MAX) logs = logs.slice(-LOG_MAX);
  safeLS.set(LOG_KEY, JSON.stringify(logs));
  if(level !== 'error'){ try{ if(window.MenuErrorReport) MenuErrorReport.addBreadcrumb(level, entry.msg, entry.page, entry.action); }catch(_e){ /* ignore */ } }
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
function reportResourceError(target){
  try{
    const tag = String((target && target.tagName) || 'RESOURCE').toUpperCase();
    const url = String((target && (target.src || target.href || target.currentSrc)) || '').slice(0, 300);
    const err = new Error('资源加载失败: ' + tag + ' ' + url);
    err.name = 'ResourceError';
    err.stack = 'ResourceError: ' + err.message + '\n    at <' + tag + '> (' + url + ')';
    return reportMenuError('resource.error', err, '', { tag, url });
  }catch(_e){ return null; }
}
window.addEventListener('error', e=>{
  try{
    const tgt = /** @type {any} */ (e && e.target);
    if(tgt && tgt !== window && tgt.tagName){
      const tag = String(tgt.tagName).toUpperCase();
      if(['SCRIPT','LINK','IMG','VIDEO','AUDIO','SOURCE','IFRAME'].includes(tag)){
        try{ log.warn('资源加载失败: ' + tag + ' ' + (tgt.src || tgt.href || tgt.currentSrc || '')); }catch(_e){ /* ignore */ }
        reportResourceError(tgt);
        return;
      }
    }
  }catch(_e){ /* ignore */ }
  // Android WebView 通过 evaluateJavascript 注入的脚本出错时，浏览器只会给
  // "Script error." 且没有 filename/error 对象，属于无来源噪声，不该污染错误日志。
  if(!e.filename && !e.error && (!e.message || e.message === 'Script error.')){
    log.debug('忽略无来源脚本错误（通常来自 WebView 注入脚本）');
    return;
  }
  let err = e.error;
  if(!err || typeof err !== 'object'){
    err = new Error(e.message || '未知错误');
    err.name = 'Error';
  }
  if(!err.stack){
    err.stack = 'Error: ' + (e.message || err.message || '') + '\n    at <window.onerror> (' + (e.filename || '') + ':' + (e.lineno || 0) + ':' + (e.colno || 0) + ')';
  }
  try{ reportMenuError('window.onerror', err, '', { filename:e.filename || '', lineno:e.lineno || 0, colno:e.colno || 0 }); }catch(_e){ /* ignore */ }
  showCrashFallback(err);
});
window.addEventListener('unhandledrejection', e=>{
  const reason = e.reason;
  if(reason && (reason.name === 'AbortError' || /abort|timeout|network|fetch/i.test(String(reason.message || '')))){
    log.warn('网络/取消请求未捕获，已忽略: ' + (reason.message || reason.name));
    try{ if(window.MenuErrorReport) MenuErrorReport.addBreadcrumb('warn', 'ignored rejection: ' + (reason.message || reason.name), currentPage, currentAction); }catch(_e){ /* ignore */ }
    return;
  }
  let err = reason;
  if(!err || typeof err !== 'object') err = new Error(String(reason));
  try{ reportMenuError('unhandledrejection', err, ''); }catch(_e){ /* ignore */ }
  showCrashFallback(err);
});
window.addEventListener('securitypolicyviolation', e=>{
  try{
    const directive = String((e && e.violatedDirective) || (e && e.effectiveDirective) || '');
    const blocked = String((e && e.blockedURI) || '').slice(0, 240);
    const err = /** @type {any} */ (new Error('CSP 拦截: ' + directive + ' ' + blocked));
    err.name = 'SecurityPolicyError';
    err.code = directive;
    err.stack = 'SecurityPolicyError: ' + err.message + '\n    at <csp> (' + String((e && (e.sourceFile || e.documentURI)) || '') + ':' + ((e && e.lineNumber) || 0) + ':' + ((e && e.columnNumber) || 0) + ')';
    reportMenuError('securitypolicyviolation', err, '', { directive, blockedURI: blocked, disposition: (e && e.disposition) || '' });
  }catch(_e){ /* ignore */ }
});

async function safeRun(label, fn){
  const prevAction = currentAction;
  currentAction = label;
  try{
    if(window.MenuErrorReport) MenuErrorReport.addBreadcrumb('action', label, currentPage, currentAction);
    const result = await fn();
    return { ok: true, value: result };
  }catch(e){
    try{ reportMenuError('safeRun', e, '', { label }); }catch(_e){ /* ignore */ }
    toast('操作失败，已记录日志');
    return { ok: false, error: e };
  }finally{
    currentAction = prevAction;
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
function onAppHide(){
  if(appState === 'hidden') return;
  appState = 'hidden';
  document.documentElement.dataset.appHidden = '1';
  log.info('APP 切到后台');
  try{ if(typeof flushSave === 'function') flushSave(); }catch(e){ /* 拆分模块尚未加载时忽略 */ }
  if(typeof window.pauseTimerIntervals === 'function') window.pauseTimerIntervals();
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
  if(typeof window.resumeTimerIntervals === 'function') window.resumeTimerIntervals();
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
  if(typeof window.pauseTimerIntervals === 'function') window.pauseTimerIntervals();
});

