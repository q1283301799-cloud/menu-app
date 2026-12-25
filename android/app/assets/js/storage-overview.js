'use strict';
/* v3.152 拆分自 app-core.js：存储容量总览、媒体/文档库统计与迁移上限预判（加载在 app-core 之前） */
/* 媒体/文档库容量估算与迁移上限预判（与桌面/Android 迁移上限保持一致；v3.125 起支持 100GB 级内容，ZIP64 打包） */
const STORAGE_MIGRATION_MAX_FILE = 100 * 1024 * 1024 * 1024;
const STORAGE_MIGRATION_MAX_TOTAL = 120 * 1024 * 1024 * 1024;
const STORAGE_MIGRATION_MAX_FILES = 50000;
function storageEntryKind(entry){
  const t = String((entry && (entry.type || entry.kind)) || '').toLowerCase();
  const n = String((entry && (entry.name || entry.path)) || '').toLowerCase();
  if(t === 'video' || /\.(mp4|mov|mkv|avi|webm|m4v|3gp|ts|flv)$/.test(n)) return 'video';
  if(t === 'document' || t === 'doc' || /\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|json|epub|rtf|odt)$/.test(n)) return 'document';
  return 'other';
}
function summarizeStorageLibrary(entries){
  const out = { totalFiles:0, totalBytes:0, videoFiles:0, videoBytes:0, documentFiles:0, documentBytes:0,
    otherFiles:0, otherBytes:0, oversizedFiles:0, oversizedBytes:0, migrationEligibleFiles:0,
    migrationEligibleBytes:0, migrationSkipped:0, migrationSkippedBytes:0, largestFileBytes:0, validEntries:0, invalidEntries:0 };
  for(const e of (Array.isArray(entries) ? entries : [])){
    const size = Number(e && e.size);
    if(!Number.isFinite(size) || size < 0){ out.invalidEntries++; continue; }
    out.validEntries++;
    const kind = storageEntryKind(e);
    out.totalFiles++; out.totalBytes += size;
    if(size > out.largestFileBytes) out.largestFileBytes = size;
    if(kind === 'video'){ out.videoFiles++; out.videoBytes += size; }
    else if(kind === 'document'){ out.documentFiles++; out.documentBytes += size; }
    else { out.otherFiles++; out.otherBytes += size; }
    if(out.migrationEligibleFiles >= STORAGE_MIGRATION_MAX_FILES){
      out.migrationSkipped++; out.migrationSkippedBytes += size;
    }else if(size > STORAGE_MIGRATION_MAX_FILE){
      out.oversizedFiles++; out.oversizedBytes += size; out.migrationSkipped++; out.migrationSkippedBytes += size;
    }else if(out.migrationEligibleBytes + size > STORAGE_MIGRATION_MAX_TOTAL){
      out.migrationSkipped++; out.migrationSkippedBytes += size;
    }else{
      out.migrationEligibleFiles++; out.migrationEligibleBytes += size;
    }
  }
  return out;
}
function storageBudgetCheck(requiredBytes, freeBytes){
  const need = Math.max(0, Number(requiredBytes) || 0);
  const free = Math.max(0, Number(freeBytes) || 0);
  const deficit = Math.max(0, need - free);
  const ratio = need > 0 ? free / need : Infinity;
  return { requiredBytes:need, freeBytes:free, deficitBytes:deficit, sufficient:deficit === 0,
    freeRatio:Number.isFinite(ratio) ? ratio : null, freePercent:Number.isFinite(ratio) ? Math.round(ratio * 100) : null,
    message:deficit === 0 ? '空间充足' : ('空间不足，还差 ' + fmtSize(deficit)) };
}

/* =========================================================
   各数据存储总容量统计（v3.126 引入，v3.127 异步扫描/去重/缓存/防过时结果）
   原生端返回磁盘目录分类统计；浏览器/无原生环境回退到业务数据与记录计数
   ========================================================= */
const STORAGE_OVERVIEW_LABELS = {
  appdata:'业务数据（菜品/库存/备忘等）', images:'图片（菜品/日记/成果墙）', videos:'视频',
  books:'书籍 / PDF', memos:'备忘录文件', audio:'音乐 / 音频', fonts:'字体',
  documents:'文档', migrated:'迁移回退文件', other:'其他文件'
};
const STORAGE_FOLDER_KIND_LABELS = {
  backup:'备份', export:'导出', video:'视频', image:'图片', memo:'备忘录',
  download:'下载', books:'书籍', music:'音乐', font:'字体', body:'身体数据', restore:'恢复'
};
function storageOverviewLabel(key){
  key = String(key || '');
  if(key === 'appdata') return STORAGE_OVERVIEW_LABELS.appdata;
  if(key.indexOf('folder:') === 0){
    const k = key.slice(7);
    return '自定义文件夹 · ' + (STORAGE_FOLDER_KIND_LABELS[k] || k);
  }
  return STORAGE_OVERVIEW_LABELS[key] || key;
}
function utf8ByteLength(str){
  const text = String(str == null ? '' : str);
  // v3.127: 直接统计 UTF-8 字节数，避免 TextEncoder 为整段 JSON 再分配一份缓冲区
  let bytes = 0;
  for(let i = 0; i < text.length; i++){
    const c = text.charCodeAt(i);
    if(c < 0x80) bytes += 1;
    else if(c < 0x800) bytes += 2;
    else if(c >= 0xD800 && c <= 0xDBFF){
      const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      if(next >= 0xDC00 && next <= 0xDFFF){ bytes += 4; i++; }
      else bytes += 3;
    } else bytes += 3;
  }
  return bytes;
}
function normalizeStorageBreakdown(raw){
  let obj = raw;
  if(typeof raw === 'string'){
    try{ obj = JSON.parse(raw || '{}'); }catch(e){ obj = {}; }
  }
  if(!obj || typeof obj !== 'object') obj = {};
  const map = new Map();
  for(const c of (Array.isArray(obj.categories) ? obj.categories : [])){
    if(!c || !c.key) continue;
    const key = String(c.key);
    const files = Math.max(0, Number(c.files) || 0);
    const bytes = Math.max(0, Number(c.bytes) || 0);
    if(!Number.isFinite(files) || !Number.isFinite(bytes)) continue;
    const cur = map.get(key) || { key, files:0, bytes:0 };
    cur.files += files; cur.bytes += bytes;
    map.set(key, cur);
  }
  const locations = (Array.isArray(obj.locations) ? obj.locations : [])
    .filter(x=>x && typeof x === 'object' && (x.key || x.path))
    .map(x=>({ key:String(x.key || ''), label:String(x.label || x.key || ''), path:String(x.path || ''), kind:String(x.kind || 'folder') }));
  return {
    ok: obj.ok !== false,
    total: Math.max(0, Number(obj.total) || 0),
    free: Math.max(0, Number(obj.free) || 0),
    truncated: !!obj.truncated,
    source: String(obj.source || 'native'),
    rootDir: String(obj.rootDir || ''),
    scannedAt: Math.max(0, Number(obj.scannedAt) || 0),
    manifestSchema: Math.max(0, Number(obj.manifestSchema) || 0),
    migrationStatus: String(obj.migrationStatus || ''),
    categories: Array.from(map.values()),
    locations
  };
}
function summarizeStateStorageCounts(stateObj){
  const st = (stateObj && typeof stateObj === 'object') ? stateObj : {};
  const images = (st.dishes || []).reduce((n,d)=>{
      const imgs = (d && Array.isArray(d.images)) ? d.images : [];
      const seen = new Set(imgs);
      const stepImgs = (d && Array.isArray(d.stepImages)) ? d.stepImages.filter(u=>u && !seen.has(u)) : [];
      return n + imgs.length + stepImgs.length;
    }, 0)
    + (st.diary || []).reduce((n,d)=>n + ((d && Array.isArray(d.photos)) ? d.photos.length : 0), 0)
    + ((st.wallImages || []).length);
  const videos = (st.dishes || []).filter(d=>d && d.video).length;
  const books = (st.books || []).length;
  const memos = (st.memos || []).length;
  return { images, videos, books, memos };
}
function buildStorageOverviewData(nativeInfo, stateObj, opts){
  opts = opts || {};
  const st = (stateObj && typeof stateObj === 'object') ? stateObj : {};
  let appdataBytes = Number(opts.appdataBytes);
  if(!Number.isFinite(appdataBytes) || appdataBytes < 0){
    try{
      const payload = (typeof compactStateForStorage === 'function') ? compactStateForStorage(st) : st;
      appdataBytes = utf8ByteLength(JSON.stringify(payload));
    }catch(e){
      appdataBytes = Math.max(0, Number(typeof saveLastBytes !== 'undefined' ? saveLastBytes : 0) || 0);
    }
  }
  const counts = summarizeStateStorageCounts(st);
  const cats = [];
  const catMap = new Map();
  const add = (key, files, bytes, extra)=>{
    if(!key) return;
    let c = catMap.get(key);
    if(!c){ c = { key, files:0, bytes:0 }; catMap.set(key, c); cats.push(c); }
    c.files += Math.max(0, Number(files) || 0);
    c.bytes += Math.max(0, Number(bytes) || 0);
    if(extra) Object.assign(c, extra);
  };
  const records = {
    dishes:(st.dishes || []).length, memos:(st.memos || []).length,
    pantry:(st.pantry || []).length, history:(st.cookHistory || []).length,
    images:counts.images, videos:counts.videos, books:counts.books
  };
  add('appdata', 0, Math.max(0, Math.round(appdataBytes)), { records });
  const native = normalizeStorageBreakdown(nativeInfo || {});
  const nativeValid = native.ok && (native.source === 'android' || native.source === 'desktop' || native.total > 0 || native.categories.length > 0);
  if(native.ok && native.categories.length){
    for(const c of native.categories) if(c.key !== 'appdata') add(c.key, c.files, c.bytes);
  }else{
    add('images', counts.images, 0, { unknownBytes:true });
    add('videos', counts.videos, 0, { unknownBytes:true });
    add('books', counts.books, 0, { unknownBytes:true });
    add('memos', counts.memos, 0, { unknownBytes:true });
  }
  const order = ['appdata','images','videos','books','memos','audio','fonts','documents','migrated','other'];
  const rank = k=>{
    const i = order.indexOf(k);
    if(i >= 0) return i;
    if(k.indexOf('folder:') === 0) return 100;
    return 90;
  };
  const filtered = cats.filter(c=>c.key === 'appdata' || c.unknownBytes || c.files > 0 || c.bytes > 0);
  filtered.sort((a,b)=> rank(a.key) - rank(b.key) || storageOverviewLabel(a.key).localeCompare(storageOverviewLabel(b.key), 'zh-CN'));
  for(const c of filtered) c.label = storageOverviewLabel(c.key);
  const appTotalBytes = filtered.reduce((s,c)=>s + c.bytes, 0);
  const appTotalFiles = filtered.reduce((s,c)=> s + (c.key === 'appdata' ? 0 : c.files), 0);
  let total = nativeValid ? native.total : 0;
  let free = 0;
  if(nativeValid){
    if(total > 0) free = Math.min(total, native.free);
  }else if(opts.webQuota && Number(opts.webQuota.quota) > 0){
    total = Math.max(0, Number(opts.webQuota.quota) || 0);
    const usage = Math.max(0, Number(opts.webQuota.usage) || 0);
    free = Math.max(0, total - usage);
  }
  const used = total > 0 ? Math.max(0, total - Math.min(total, free)) : 0;
  const usedPercent = total > 0 ? Math.min(100, Math.max(0, Math.round(used / total * 100))) : 0;
  return {
    ok:true, categories:filtered, appTotalBytes, appTotalFiles, total, free, used, usedPercent,
    truncated:nativeValid && native.truncated, source:nativeValid ? native.source : 'web',
    estimated:!nativeValid, recordCounts:records,
    rootDir: native.rootDir || '',
    scannedAt: native.scannedAt || 0,
    manifestSchema: native.manifestSchema || 0,
    migrationStatus: native.migrationStatus || '',
    locations: native.locations || fallbackLocations()
  };
}
function fallbackLocations(){
  return [
    { key:'appdata', label:'业务数据（菜品/日记/设置/草稿/回收站）', path:'浏览器 localStorage / IndexedDB（随站点数据清理）', kind:'storage' },
    { key:'downloads', label:'导出与下载文件', path:'浏览器默认下载目录（由浏览器设置决定）', kind:'browser' }
  ];
}
function openStorageLocationBrowser(key, label, knownPath){
  let info = null;
  try{
    const bridge = window.AndroidBridge;
    if(bridge && typeof bridge.listAppFolder === 'function'){
      const raw = bridge.listAppFolder(key);
      info = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if(window.PlatformBridge && PlatformBridge.hasMethod && PlatformBridge.hasMethod('listAppFolder') && !info){
        info = PlatformBridge.invoke('listAppFolder', [key]);
      }
    }
  }catch(e){ info = null; }
  if(!info || info.ok === false){
    if(typeof toast === 'function') toast('当前环境暂不支持浏览该文件夹，可复制路径后在文件管理器查看');
    return;
  }
  const path = info.path || knownPath || '';
  const files = Array.isArray(info.files) ? info.files : [];
  const rows = files.length ? files.map(f=>{
    const size = f.dir ? '文件夹' : (typeof fmtSize === 'function' ? fmtSize(f.size || 0) : ((f.size||0) + ' B'));
    return `<div class="pick" style="cursor:default"><span class="pick-info"><span class="pick-name">${esc(f.name)}</span></span><em>${esc(size)}</em></div>`;
  }).join('') : '<p class="empty">该文件夹目前为空</p>';
  const html = `<h3>${esc(label || '保存位置')}</h3>
    <p class="hint" style="word-break:break-all">${esc(path)}</p>
    <div class="row" style="gap:6px;flex-wrap:wrap;margin:8px 0">
      <button class="btn sm" type="button" id="locBrowserOpenNative">打开系统文件夹</button>
      <button class="btn sm" type="button" id="locBrowserCopy">复制路径</button>
    </div>
    <div class="picklist" style="max-height:48vh;overflow:auto">${rows}</div>
    ${info.truncated ? '<p class="hint">文件较多，仅显示前 500 项。</p>' : ''}
    <div class="actions"><button class="btn" type="button" onclick="closeModal()">关闭</button></div>`;
  if(typeof openModal === 'function') openModal(html);
  const openNative = document.getElementById('locBrowserOpenNative');
  if(openNative) openNative.onclick = ()=>{
    try{ if(window.AndroidBridge && typeof AndroidBridge.openAppFolder === 'function') AndroidBridge.openAppFolder(key); else toast('当前环境不支持打开系统文件夹'); }
    catch(e){ toast('无法打开文件夹'); }
  };
  const copyBtn = document.getElementById('locBrowserCopy');
  if(copyBtn) copyBtn.onclick = async ()=>{
    try{ if(typeof copyText === 'function') await copyText(path); else await navigator.clipboard.writeText(path); toast('已复制路径'); }
    catch(e){ toast('复制失败'); }
  };
}
function renderStorageLocations(data){
  const list = $('#storageLocationsList');
  if(!list) return;
  const locs = Array.isArray(data && data.locations) ? data.locations : [];
  if(!locs.length){ list.innerHTML = '<p class="hint" style="margin:6px 0">暂无保存位置信息</p>'; return; }
  list.innerHTML = locs.map((loc, i)=>{
    const canBrowse = loc.kind === 'folder' && window.AndroidBridge && typeof AndroidBridge.listAppFolder === 'function';
    const canOpen = loc.kind === 'folder' && window.AndroidBridge && typeof AndroidBridge.openAppFolder === 'function';
    const customSaf = loc.kind === 'saf';
    return `<div class="storage-loc-row" data-loc-key="${esc(loc.key)}" data-loc-idx="${i}" style="border-top:1px solid var(--line);padding:8px 0">
      <div style="font-weight:600;font-size:13px">${esc(loc.label || loc.key)}</div>
      <div class="hint" style="word-break:break-all;margin:2px 0 6px">${esc(loc.path || '')}</div>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        ${(canBrowse || customSaf || canOpen) ? `<button class="btn sm" type="button" data-loc-view="${i}">查看文件</button>` : ''}
        ${(canOpen || customSaf) ? `<button class="btn sm" type="button" data-loc-open="${i}">打开文件夹</button>` : ''}
      </div>
    </div>`;
  }).join('');
  list.querySelectorAll('[data-loc-view]').forEach(btn=>{
    btn.onclick = ()=>{
      const loc = locs[Number(btn.getAttribute('data-loc-view'))];
      if(!loc) return;
      if(loc.kind === 'saf'){
        const key = String(loc.key || '').replace(/^custom:/, '');
        openStorageLocationBrowser(key, loc.label, loc.path);
        return;
      }
      openStorageLocationBrowser(loc.key, loc.label, loc.path);
    };
  });
  list.querySelectorAll('[data-loc-open]').forEach(btn=>{
    btn.onclick = ()=>{
      const loc = locs[Number(btn.getAttribute('data-loc-open'))];
      if(!loc) return;
      const key = String(loc.key || '').replace(/^custom:/, '');
      try{ if(window.AndroidBridge && typeof AndroidBridge.openAppFolder === 'function') AndroidBridge.openAppFolder(key); else toast('当前环境不支持打开文件夹'); }
      catch(e){ toast('无法打开文件夹'); }
    };
  });
}
function renderStorageOverviewDom(data){
  const summary = $('#storageOverviewSummary'), list = $('#storageOverviewList');
  const note = $('#storageOverviewNote'), bar = $('#storageOverviewBar'), wrap = $('#storageOverviewBarWrap');
  if(!summary || !list || !data) return;
  let text = '应用数据占用 ' + fmtSize(data.appTotalBytes);
  if(data.total > 0){
    if(data.estimated){
      text += ' · 浏览器配额已用 ' + fmtSize(data.used) + ' / ' + fmtSize(data.total) + '（' + data.usedPercent + '%）';
    }else{
      text += ' · 设备已用 ' + fmtSize(data.used) + ' / 总容量 ' + fmtSize(data.total) + ' · 可用 ' + fmtSize(data.free) + '（已用 ' + data.usedPercent + '%）';
    }
  }else if(!data.estimated && data.free > 0){
    text += ' · 可用空间 ' + fmtSize(data.free);
  }
  if(data.appTotalFiles > 0) text += ' · 文件 ' + data.appTotalFiles + ' 个';
  summary.textContent = text;
  const pct = data.total > 0 ? Math.min(100, Math.max(0, data.usedPercent)) : 0;
  if(bar) bar.style.width = pct + '%';
  if(wrap){
    wrap.classList.toggle('warn', pct >= 80 && pct < 90);
    wrap.classList.toggle('danger', pct >= 90);
  }
  const cats = Array.isArray(data.categories) ? data.categories : [];
  list.innerHTML = cats.map(c=>{
    let meta;
    if(c.key === 'appdata'){
      const r = c.records || {};
      meta = '菜品 ' + (r.dishes || 0) + ' · 备忘 ' + (r.memos || 0) + ' · 库存批次 ' + (r.pantry || 0) + ' · 历史 ' + (r.history || 0);
    }else{
      meta = (c.files || 0) + ' 个文件' + (String(c.key).indexOf('folder:') === 0 ? ' · 已选择的自定义文件夹' : '');
    }
    const unknown = !!(c.unknownBytes && !c.bytes);
    const sizeText = unknown ? '未统计' : fmtSize(c.bytes || 0);
    return '<div class="storage-cap-row" data-storage-key="' + esc(c.key) + '"><div class="storage-cap-name">' + esc(c.label || c.key)
      + '<small>' + esc(meta) + '</small></div><div class="storage-cap-size' + (unknown ? ' unknown' : '') + '">' + esc(sizeText) + '</div></div>';
  }).join('');
  if(!cats.length) list.innerHTML = '<p class="hint" style="margin:8px 0">暂无容量数据</p>';
  if(note){
    if(data.estimated) note.textContent = '未获取到原生目录统计，仅显示业务数据大小与记录数量；在 Android 或 Windows 版可查看各媒体目录的实际占用。';
    else if(data.truncated) note.textContent = '部分目录文件数量超过统计上限，实际占用可能更大；已统计到的容量仍可参考。';
    else note.textContent = '应用数据合计包含本地数据库、媒体文件与已选择的自定义文件夹，不含系统缓存和其他应用。';
    if(!data.estimated){
      const meta = [];
      if(data.rootDir) meta.push('根目录：' + data.rootDir);
      if(data.scannedAt) meta.push('最后扫描：' + new Date(data.scannedAt).toLocaleString());
      if(data.migrationStatus) meta.push('迁移：' + ({ completed:'已完成', partial:'部分完成（有冲突）', noop:'无需迁移' }[data.migrationStatus] || data.migrationStatus));
      if(data.manifestSchema) meta.push('manifest v' + data.manifestSchema);
      if(meta.length) note.textContent += ' ' + meta.join(' · ');
    }
  }
  renderStorageLocations(data);
}
const STORAGE_OVERVIEW_CACHE_MS = 60000;
function renderStorageOverview(force){
  const summary = $('#storageOverviewSummary');
  if(!summary) return;
  const seq = (window.__storageOverviewSeq = (window.__storageOverviewSeq || 0) + 1);
  const finish = (nativeRaw, opts)=>{
    if(seq !== window.__storageOverviewSeq) return;
    const st = (typeof state !== 'undefined' && state) ? state : {};
    const data = buildStorageOverviewData(nativeRaw, st, opts || {});
    renderStorageOverviewDom(data);
    window.__storageOverviewData = data;
    // v3.127: 原生扫描结果缓存 60 秒；仅切换页面重复进入时复用，点「刷新统计」强制重扫
    if(!data.estimated && data.source && data.source !== 'web'){
      window.__storageOverviewCache = { at: Date.now(), nativeRaw: nativeRaw, opts: opts || {} };
    }
  };
  const cache = window.__storageOverviewCache;
  if(!force && cache && (Date.now() - cache.at) < STORAGE_OVERVIEW_CACHE_MS){
    finish(cache.nativeRaw, cache.opts || {});
    return;
  }
  summary.textContent = '正在统计存储容量…';
  const list = $('#storageOverviewList'); if(list) list.innerHTML = '';
  const note = $('#storageOverviewNote'); if(note) note.textContent = '';
  const webFallback = async ()=>{
    let webQuota = null;
    try{
      if(navigator.storage && navigator.storage.estimate){
        const est = await navigator.storage.estimate();
        const quota = Number(est.quota) || 0, usage = Number(est.usage) || 0;
        if(quota > 0) webQuota = { quota, usage };
      }
    }catch(e){ /* ignore */ }
    finish(null, { source:'web', webQuota });
  };
  if(window.__storageOverviewTimer){ clearTimeout(window.__storageOverviewTimer); window.__storageOverviewTimer = 0; }
  try{
    if(window.AndroidBridge && typeof AndroidBridge.requestStorageBreakdown === 'function'){
      // v3.127: 请求携带 requestId，原生回传时原样带回；过时的旧扫描结果即使晚到也不会覆盖最新结果
      const requestId = 'so-' + seq + '-' + Date.now().toString(36);
      window.onStorageBreakdown = (raw)=>{
        if(window.__storageOverviewTimer){ clearTimeout(window.__storageOverviewTimer); window.__storageOverviewTimer = 0; }
        let rid = '';
        try{ const obj = (typeof raw === 'string') ? JSON.parse(raw) : raw; rid = (obj && obj.requestId) ? String(obj.requestId) : ''; }catch(e){ /* ignore */ }
        if(rid && rid !== requestId) return;
        finish(raw, {});
      };
      window.__storageOverviewTimer = setTimeout(()=>{
        window.__storageOverviewTimer = 0;
        if(seq === window.__storageOverviewSeq) webFallback();
      }, 45000);
      try{ AndroidBridge.requestStorageBreakdown(requestId); }
      catch(e){
        if(window.__storageOverviewTimer){ clearTimeout(window.__storageOverviewTimer); window.__storageOverviewTimer = 0; }
        webFallback();
      }
      return;
    }
    if(window.AndroidBridge && typeof AndroidBridge.getStorageBreakdown === 'function'){
      let raw = '';
      try{ raw = AndroidBridge.getStorageBreakdown(); }catch(e){ raw = ''; }
      if(raw){ finish(raw, {}); return; }
    }
  }catch(e){ log.warn('原生存储统计失败: ' + (e.message || e)); }
  webFallback();
}
const _storageOverviewRefreshBtn = document.getElementById('storageOverviewRefresh'); if(_storageOverviewRefreshBtn) _storageOverviewRefreshBtn.onclick = ()=>renderStorageOverview(true);
const _storageExportAllBtn = document.getElementById('storageExportAllBtn');
if(_storageExportAllBtn){
  const canExport = window.AndroidBridge && typeof AndroidBridge.exportAppFolderZip === 'function';
  _storageExportAllBtn.hidden = !canExport;
  _storageExportAllBtn.onclick = ()=>{
    _storageExportAllBtn.disabled = true; const old = _storageExportAllBtn.textContent; _storageExportAllBtn.textContent = '正在打包…';
    try{
      const raw = AndroidBridge.exportAppFolderZip('root');
      const r = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if(r && r.ok && typeof toast === 'function') toast('已导出 ' + r.name + '（' + fmtSize(r.size || 0) + '）' + (r.downloads ? ' → ' + r.downloads : ''));
      else if(typeof toast === 'function') toast('导出失败：' + ({ path_outside:'路径越界', export_failed:'导出失败', downloads_create_failed:'无法在下载目录创建文件', downloads_write_failed:'无法写入下载目录', downloads_mkdir_failed:'无法创建下载目录' }[r && r.error] || (r && r.error) || '当前环境不支持'));
    }catch(e){ if(typeof toast === 'function') toast('导出失败'); }
    _storageExportAllBtn.disabled = false; _storageExportAllBtn.textContent = old;
  };
}
