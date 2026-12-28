/* v3.158 拆分：IndexedDB 恢复层 / 分层写入 / 按域保存队列（从 app-core.js 拆出） */
/* v3.140 IndexedDB 分期迁移第 2 阶段：localStorage 仍是同步主存，IndexedDB v2 为带校验和的恢复层（chunks 预留分区存储）。
   当 localStorage 丢失、被清理或配额不足时，可用镜像恢复；同步读写路径保持不变。 */
let idbRecoveryPending = false;
try{ idbRecoveryPending = !dataLoaded && !loadError && !!window.indexedDB && !sessionStorage.getItem('menu-idb-recover-tried'); }catch(e){ idbRecoveryPending = !dataLoaded && !loadError && !!window.indexedDB; }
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
const IDB_LAYER_THRESHOLD = 1 * 1024 * 1024;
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
function idbGetRecords(db, storeName, keys){
  return new Promise((resolve, reject)=>{
    try{
      const tx = db.transaction(storeName, 'readonly');
      const st = tx.objectStore(storeName);
      const out = new Array(keys.length);
      keys.forEach((k, i)=>{
        const rq = st.get(k);
        rq.onsuccess = ()=>{ out[i] = rq.result; };
      });
      tx.oncomplete = ()=>resolve(out);
      tx.onerror = ()=>reject(tx.error || new Error('IndexedDB 批量读取失败'));
      tx.onabort = ()=>reject(tx.error || new Error('IndexedDB 批量读取中止'));
    }catch(e){ reject(e); }
  });
}
function buildLayeredLightJson(full, meta){
  const light = Object.assign({}, full);
  for(const d of (meta.domains || [])) delete light[d];
  light.__idbLayered = meta;
  return JSON.stringify(light);
}
function capHydratedState(){
  const capFirst=(key, max)=>{ if(Array.isArray(state[key]) && state[key].length > max) state[key] = state[key].slice(0, max); };
  const capLast=(key, max)=>{ if(Array.isArray(state[key]) && state[key].length > max) state[key] = state[key].slice(-max); };
  capFirst('reminders', 200);
  capFirst('memos', 50000);
  capFirst('books', 500);
  capFirst('music', 100);
  capLast('banquets', 100);
  capLast('expenses', 5000);
  capLast('cookHistory', 300);
  capLast('drinkLog', 3000);
  capLast('dietEvents', 2000);
  capLast('leftovers', 200);
  capLast('diary', 2000);
  capLast('wallImages', 500);
  if(state.shop && Array.isArray(state.shop.custom) && state.shop.custom.length > 200) state.shop.custom = state.shop.custom.slice(0, 200);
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
    const records = await idbGetRecords(db, IDB_CHUNK_STORE, meta.domains.map(dom => 'domain:' + dom));
    for(let i = 0; i < meta.domains.length; i++){
      const dom = meta.domains[i];
      const rec = records[i];
      if(!rec || rec.generation !== meta.generation || typeof rec.json !== 'string' || rec.checksum !== idbChecksum(rec.json)) throw new Error('分层数据校验失败: ' + dom);
      restored[dom] = JSON.parse(rec.json);
    }
    for(const dom of meta.domains) state[dom] = restored[dom];
    // v3.159：分层水合后补上容量上限（保持增长/书签等域原样恢复，不丢弃未经过完整校验流程的合法数据）
    try{ capHydratedState(); }catch(e){ log.warn('IndexedDB hydrated caps failed: ' + (e.message || e)); }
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
    /* 异步检查期间用户/其他初始化可能已写入主数据：此时不能再从镜像覆盖或强制刷新 */
    if(safeLS.get(KEY)) return false;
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
      if(safeLS.get(KEY)) return false;
      if(safeLS.set(KEY, restoreJson)){
        recordIdbRecovery('shadow-recovered', 'localStorage 主数据缺失');
        log.warn('localStorage 主数据缺失，已从 IndexedDB 镜像恢复，即将重新加载');
        location.reload();
        return true;
      }
      /* 镜像恢复写入失败（例如配额不足）时不要强制 reload，否则会打断当前用户已写入的新状态 */
      if(safeLS.get(KEY)) return false;
      log.warn('IndexedDB 镜像恢复写入失败，保留当前会话');
      return false;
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
  const run = (raw, expectedBak)=>{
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
        // v3.159：异步备份轮转不得覆盖请求之后新写入的备份槽（如导入/测试/他标签页刚更新的 .bak）
        if(safeLS.get(KEY_BACKUP) === expectedBak){
          const ok = safeLS.set(KEY_BACKUP, raw);
          if(ok) stored = true;
          else log.warn('localStorage 旧版备份槽写入失败（继续保留 IndexedDB 备份槽）');
        }else{
          log.debug('backup slot changed, skip stale rotation');
        }
      }
      return Promise.all(tasks).then(()=>{ if(stored) saveLastBackupAt = Date.now(); return stored; });
    }catch(e){ log.warn('备份轮转失败: ' + (e.message||e)); return Promise.resolve(false); }
  };
  // 队列化：轮转进行中再次保存时新请求不能直接丢弃，否则备份会长期停在旧快照；只保留最新一份待写快照。
  if(backupRotateBusy){
    if(!backupRotateNext) backupRotateNext = { previous, expectedBak:safeLS.get(KEY_BACKUP), resolvers: [] };
    else { backupRotateNext.previous = previous; backupRotateNext.expectedBak = safeLS.get(KEY_BACKUP); }
    return new Promise(resolve=>backupRotateNext.resolvers.push(resolve));
  }
  const runOnce = (raw, expectedBak)=>new Promise(resolve=>{
    const exec = ()=>{ Promise.resolve(run(raw, expectedBak)).then(v=>resolve(v)).catch(()=>resolve(false)); };
    if(typeof requestIdleCallback === 'function') requestIdleCallback(exec, { timeout: 600 });
    else setTimeout(exec, 0);
  });
  const drain = (raw, expectedBak)=>{
    const p = runOnce(raw, expectedBak);
    backupRotateBusy = p.then(result=>{
      if(backupRotateNext){
        const nx = backupRotateNext;
        backupRotateNext = null;
        return drain(nx.previous, nx.expectedBak).then(v=>{ nx.resolvers.forEach(resolve=>resolve(v)); return result; });
      }
      backupRotateBusy = null;
      return result;
    });
    return backupRotateBusy;
  };
  return drain(previous, safeLS.get(KEY_BACKUP));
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
  if(typeof backupCfg !== 'undefined' && backupCfg && backupCfg.auto && safeLS.available){
    if(window.__autoBackupTimer) clearTimeout(window.__autoBackupTimer);
    window.__autoBackupTimer = setTimeout(()=>{
      safeRun('自动备份', ()=>autoBackup());
    }, 1500);
  }
}
