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

/* v3.168 统一错误上报：写入结构化日志（时间/页面/级别/堆栈），可选用户可见提示；日志本身失败也不抛出。 */
const __reportThrottle = new Map();
function reportMenuError(scope, err, userMessage){
  const msg = (err && err.message) ? String(err.message) : String(err || '未知错误');
  const key = String(scope || 'app') + '|' + msg;
  const now = Date.now();
  if (now - (__reportThrottle.get(key) || 0) < 2500) return null;
  __reportThrottle.set(key, now);
  if (__reportThrottle.size > 120) { const first = __reportThrottle.keys().next().value; __reportThrottle.delete(first); }
  const detail = { scope: String(scope || ''), name: (err && err.name) || 'Error', message: msg, stack: (err && err.stack) ? String(err.stack).slice(0, 800) : '' };
  try {
    if (typeof log !== 'undefined' && log && log.warn) log.warn(String(scope || 'app') + ': ' + msg, detail);
    else if (typeof console !== 'undefined') console.warn('[MenuApp] ' + (scope || 'app') + ': ' + msg);
  } catch (_) { /* ignore */ }
  if (userMessage && typeof toast === 'function') { try { toast(userMessage); } catch (_) { /* ignore */ } }
  return null;
}
window.reportError = reportError;

/* v3.146 非核心模块按需加载：烧土豆/OCR 不再阻塞首屏解析。
   Potato 由 launchPotatoGame 内已有动态补载逻辑处理；OCR 在进入工具页或打开 OCR 卡片时加载。 */
const LAZY_MODULE_PATHS = { ocr: '/js/ocr-import.js', potato: '/js/potato-game.js' };
window.__menuLazyModules = window.__menuLazyModules || {};
function loadMenuLazyModule(key){
  key = String(key || '');
  if(!LAZY_MODULE_PATHS[key]) return Promise.reject(new Error('未知懒加载模块: ' + key));
  if(key === 'ocr' && window.MenuOcr) return Promise.resolve(window.MenuOcr);
  if(key === 'potato' && typeof window.openPotatoGame === 'function') return Promise.resolve(true);
  if(window.__menuLazyModules[key]) return window.__menuLazyModules[key];
  window.__menuLazyModules[key] = new Promise((resolve, reject)=>{
    const sc = document.createElement('script');
    sc.src = LAZY_MODULE_PATHS[key] + '?lazy=1&v=' + encodeURIComponent(window.APP_VERSION || '3.169');
    sc.async = true;
    sc.dataset.lazyModule = key;
    sc.onload = ()=>{ log.info('懒加载模块完成: ' + key); resolve(key === 'ocr' ? window.MenuOcr : true); };
    sc.onerror = ()=>{ try{ delete window.__menuLazyModules[key]; }catch(_e){ reportMenuError('core-utils', _e); } reject(new Error('懒加载模块失败: ' + key)); };
    document.body.appendChild(sc);
  });
  return window.__menuLazyModules[key];
}
window.loadMenuLazyModule = loadMenuLazyModule;
function ensureOcrModuleLoaded(){
  if(window.MenuOcr) return Promise.resolve(window.MenuOcr);
  return loadMenuLazyModule('ocr').catch(e=>{ log.warn('OCR 懒加载失败: ' + (e.message || e)); return null; });
}

/* =========================================================
   时间工具库（统一日期逻辑）
   ========================================================= */
const TimeUtil = {
  today(){
    const d = new Date();
    return this.format(d);
  },
  format(d){
    return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  },
  parse(dateStr){
    return new Date(dateStr + 'T00:00:00');
  },
  addDays(dateStr, n){
    const d = this.parse(dateStr);
    d.setDate(d.getDate() + n);
    return this.format(d);
  },
  yesterday(){
    return this.addDays(this.today(), -1);
  },
  tomorrow(){
    return this.addDays(this.today(), 1);
  },
  mondayOf(dateStr){
    const d = this.parse(dateStr);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return this.format(d);
  },
  compare(a, b){
    try{ return this.parse(a).getTime() - this.parse(b).getTime(); }catch(e){ return 0; }
  },
  weekday(dateStr){
    return ['日','一','二','三','四','五','六'][this.parse(dateStr).getDay()];
  },
  now(){
    const d = new Date();
    return `${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  },
  nowShort(){
    const d = new Date();
    return `${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  },
  nowFull(){
    const d = new Date();
    return `${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  },
  isToday(dateStr){
    return dateStr === this.today();
  }
};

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

