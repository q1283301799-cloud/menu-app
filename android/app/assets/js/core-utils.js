'use strict';
/* =========================================================
   基础工具函数
   ========================================================= */
/** @type {(s:any, r?:any)=>any} */
const $  = (s,r=document)=>r.querySelector(s);
/** @type {(s:any, r?:any)=>any[]} */
const $$ = (s,r=document)=>[...r.querySelectorAll(s)];
const uid = ()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const esc = s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone = o => JSON.parse(JSON.stringify(o));
function shuffle(list){
  const arr = [...list];
  for(let i=arr.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [arr[i],arr[j]] = [arr[j],arr[i]];
  }
  return arr;
}
const pad = n=>String(n).padStart(2,'0');
/* v3.170 统一错误上报：写入 error 级日志与错误历史（作用域/错误名/来源位置/页面/操作/版本/重复次数/堆栈），2.5 秒节流；日志失败也不抛出。 */
const __reportThrottle = new Map();
function __menuErrorSource(stack){
  const text = String(stack || '');
  let m = null;
  for(const ln of text.split('\n')){ if(/^\s*at\s/.test(ln)){ m = /((?:https?:\/\/|file:\/\/|blob:)[^\s()]+)/i.exec(ln); if(m) break; } }
  if(!m) m = /((?:https?:\/\/|file:\/\/|blob:)[^\s()]+)/i.exec(text);
  let file = m ? m[1] : '', line = 0, col = 0;
  if(!file) return { file:'', line:0, col:0, source:'' };
  const tail = /:(\d+)(?::(\d+))?$/.exec(file);
  if(tail){ line = Number(tail[1]) || 0; col = Number(tail[2]) || 0; file = file.slice(0, file.length - tail[0].length); }
  file = file.slice(0, 220);
  return { file, line, col, source: file + (line ? ':' + line + (col ? ':' + col : '') : '') };
}
function reportMenuError(scope, err, userMessage, context){
  const sc = String(scope || 'app').slice(0, 60);
  const rep = (typeof window !== 'undefined' && window.MenuErrorReport) ? window.MenuErrorReport : null;
  let norm = null;
  try{ if(rep && rep.normalizeError) norm = rep.normalizeError(err, '未知错误'); }catch(_e){ norm = null; }
  const name = String((norm && norm.name) || (err && err.name) || 'Error').slice(0, 60);
  const msg = String((norm && norm.message) || ((err && err.message) ? err.message : (err == null ? '未知错误' : err))).slice(0, 500);
  const now = Date.now();
  const key = sc + '|' + name + '|' + msg;
  const prev = __reportThrottle.get(key);
  if(prev && now - prev.t < 2500){ prev.suppressed = (prev.suppressed || 0) + 1; return null; }
  const repeat = prev && now - prev.t < 60000 ? (prev.repeat || 1) + 1 + (prev.suppressed || 0) : 1;
  __reportThrottle.set(key, { t:now, repeat, suppressed:0 });
  if(__reportThrottle.size > 120){ const first = __reportThrottle.keys().next().value; __reportThrottle.delete(first); }
  const stack = String((norm && norm.stack) || (err && err.stack) || '').slice(0, 1600);
  const src = __menuErrorSource(stack);
  const cls = (rep && rep.classifyError) ? rep.classifyError(sc, name, msg) : { category:'runtime', severity:'error' };
  const fp = (rep && rep.fingerprintOf) ? rep.fingerprintOf(sc, name, msg, src.file) : '';
  const page = (typeof currentPage !== 'undefined' ? String(currentPage) : '');
  const action = (typeof currentAction !== 'undefined' ? String(currentAction) : '');
  let breadcrumbs = [];
  try{ if(rep && rep.getBreadcrumbs) breadcrumbs = rep.getBreadcrumbs(12); }catch(_e){ breadcrumbs = []; }
  const detail = {
    scope: sc, name, message: msg, stack,
    source: src.source, file: src.file, line: src.line, col: src.col,
    page,
    action,
    hash: (typeof location !== 'undefined' ? String(location.hash || '').slice(0, 120) : ''),
    appVersion: (typeof APP_VERSION_FALLBACK !== 'undefined' ? APP_VERSION_FALLBACK : ''),
    repeat, at: new Date(now).toISOString(),
    fingerprint: fp, category: cls.category, severity: cls.severity
  };
  if(norm && norm.code) detail.code = norm.code; if(norm && norm.causes && norm.causes.length) detail.causes = norm.causes.map(c=>({ name:c.name, message:c.message, code:c.code || '', at:c.depth }));
  if(norm && norm.aggregate && norm.aggregate.length) detail.aggregateErrors = norm.aggregate;
  if(breadcrumbs.length) detail.breadcrumbs = breadcrumbs;
  if(context && typeof context === 'object'){
    try{ Object.keys(context).slice(0, 12).forEach(k=>{ const v = context[k]; if(v == null || ['string','number','boolean'].includes(typeof v)) detail['ctx_' + k] = String(v == null ? '' : v).slice(0, 200); }); }catch(_e){ /* ignore */ }
  }
  try {
    if (typeof log !== 'undefined' && log && log.error) log.error(sc + ': ' + msg, detail);
    else if (typeof console !== 'undefined') console.warn('[MenuApp] ' + sc + ': ' + msg);
    if (typeof PERF !== 'undefined' && PERF) PERF.errors++;
  } catch (_e) { /* ignore */ }
  try{ if(rep && rep.addBreadcrumb) rep.addBreadcrumb('error', sc + ': ' + msg, page, action); }catch(_e){ /* ignore */ }
  if (userMessage && typeof toast === 'function') { try { toast(String(userMessage)); } catch (_e) { /* ignore */ } }
  return detail;
}
window.reportMenuError = reportMenuError;
/* v3.146 非核心模块按需加载：烧土豆/OCR 不再阻塞首屏解析；OCR 在进入工具页或打开 OCR 卡片时加载。 */
const LAZY_MODULE_PATHS = { ocr: ['/js/ocr-import.js'], potato: ['/js/potato-corpse-model.js', '/js/potato-game.js'] };
window.__menuLazyModules = window.__menuLazyModules || {};
function loadMenuLazyModule(key){
  key = String(key || '');
  if(!LAZY_MODULE_PATHS[key]) return Promise.reject(new Error('未知懒加载模块: ' + key));
  const lazyPaths = Array.isArray(LAZY_MODULE_PATHS[key]) ? LAZY_MODULE_PATHS[key] : [LAZY_MODULE_PATHS[key]];
  if(key === 'ocr' && window.MenuOcr) return Promise.resolve(window.MenuOcr);
  if(key === 'potato' && typeof window.openPotatoGame === 'function') return Promise.resolve(true);
  if(window.__menuLazyModules[key]) return window.__menuLazyModules[key];
  window.__menuLazyModules[key] = new Promise((resolve, reject)=>{
    let idx = 0;
    const loadNext = ()=>{
      if(idx >= lazyPaths.length){ log.info('懒加载模块完成: ' + key); resolve(key === 'ocr' ? window.MenuOcr : true); return; }
      const sc = document.createElement('script');
      sc.src = lazyPaths[idx++] + '?lazy=1&v=' + encodeURIComponent(window.APP_VERSION || '3.182'); sc.async = true; sc.dataset.lazyModule = key;
      sc.onload = loadNext; sc.onerror = ()=>{ try{ delete window.__menuLazyModules[key]; }catch(_e){ reportMenuError('core-utils', _e); } reject(new Error('懒加载模块失败: ' + key)); };
      document.body.appendChild(sc);
    };
    loadNext();
  });
  return window.__menuLazyModules[key];
}
window.loadMenuLazyModule = loadMenuLazyModule;
function ensureOcrModuleLoaded(){
  if(window.MenuOcr) return Promise.resolve(window.MenuOcr);
  return loadMenuLazyModule('ocr').catch(e=>{ log.warn('OCR 懒加载失败: ' + (e.message || e)); return null; });
}

/* v3.173 时间工具库 TimeUtil 已拆分到 time-utils.js */
/* =========================================================
   防抖 / 节流
   ========================================================= */
function debounce(fn, wait){
  let timer = null;
  return function(...args){
    if(timer) clearTimeout(timer);
    timer = setTimeout(()=>{ fn.apply(this, args); timer = null; }, wait);
  };
}
function throttle(fn, wait){
  let last = 0;
  let timer = null;
  return function(...args){
    const now = Date.now();
    const remaining = wait - (now - last);
    if(remaining <= 0){
      if(timer){ clearTimeout(timer); timer = null; }
      last = now;
      fn.apply(this, args);
    }else if(!timer){
      timer = setTimeout(()=>{
        last = Date.now();
        timer = null;
        fn.apply(this, args);
      }, remaining);
    }
  };
}

/* =========================================================
   数字输入校验
   ========================================================= */
function validateNumberInput(val, opts){
  opts = opts || {};
  const { min = -Infinity, max = Infinity, allowEmpty = true, fieldName = '数值' } = opts;
  if(val === '' || val === null || val === undefined){
    if(allowEmpty) return { ok:true, value: null };
    return { ok:false, msg: fieldName + '不能为空' };
  }
  const str = String(val).trim();
  if(!/^-?\d+(\.\d+)?$/.test(str)){
    return { ok:false, msg: fieldName + '必须是数字' };
  }
  const num = parseFloat(str);
  if(!Number.isFinite(num)){
    return { ok:false, msg: fieldName + '格式不正确' };
  }
  if(num < min) return { ok:false, msg: fieldName + '不能小于 ' + min };
  if(num > max) return { ok:false, msg: fieldName + '不能大于 ' + max };
  return { ok:true, value: num };
}

/* 输入框失焦自动格式化 */
function bindNumberInput(inputEl, opts){
  if(!inputEl) return;
  inputEl.addEventListener('blur', ()=>{
    const str = String(inputEl.value || '').trim();
    if(str === '') return;
    const v = validateNumberInput(str, opts);
    if(v.ok && v.value !== null){
      inputEl.value = v.value;
    }else{
      inputEl.value = '';
    }
  });
}

/* =========================================================
   设备信息
   ========================================================= */
function getDeviceInfo(){
  return {
    ua: navigator.userAgent || '',
    platform: navigator.platform || '',
    lang: navigator.language || '',
    screen: `${screen.width}x${screen.height}`,
    dpr: window.devicePixelRatio || 1,
    online: navigator.onLine
  };
}
const DEVICE_INFO = getDeviceInfo();
/* =========================================================
   安全 localStorage
   ========================================================= */
const safeLS = {
  available: (()=>{
    try{
      const k = '__test__';
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
      return true;
    }catch(e){ return false; }
  })(),
  get(key){
    if(!this.available) return null;
    try{ return window.localStorage.getItem(key); }catch(e){ return null; }
  },
  set(key, val){
    if(!this.available) return false;
    try{ window.localStorage.setItem(key, val); this.lastError = ''; return true; }
    catch(e){ this.lastError = (e && (e.name||e.message)) || 'QuotaExceededError'; return false; }
  },
  remove(key){
    if(!this.available) return;
    try{ window.localStorage.removeItem(key); }catch(e){ /* ignore */ }
  }
};