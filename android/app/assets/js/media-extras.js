/* Menu App v3.158 — 媒体中心扩展
   回收站、孤立媒体扫描、重复媒体合并、批量管理、压缩预设/预览/任务队列、
   视频封面与媒体信息、媒体使用地图、缺失媒体修复、审计日志。 */
(function(){
  'use strict';
  const VERSION = '3.171';
  const TRASH_KEY = 'menu-media-trash-v1';
  const AUDIT_KEY = 'menu-media-audit-v1';
  const META_KEY = 'menu-media-meta-v1';
  const MAX_TRASH = 300, MAX_AUDIT = 300, MAX_META = 1200;
  const $ = (s, r)=> (r || document).querySelector(s);
  const $$ = (s, r)=> Array.from((r || document).querySelectorAll(s));
  const esc = (v)=> String(v == null ? '' : v).replace(/[&<>"']/g, c=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const toast = (...a)=> { try{ if(typeof window.toast === 'function') window.toast(...a); }catch(_){ reportMenuError('media-extras', _); } };
  const lib = ()=> window.MenuMediaLibrary;
  const readJSON = (k, def)=>{ try{ const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? def : v; }catch(_){ return def; } };
  const writeJSON = (k, v)=>{ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(_){ return false; } };
  const fmtSize = (n)=>{ n = Number(n) || 0; if(n < 1024) return n + ' B'; if(n < 1048576) return (n/1024).toFixed(1) + ' KB'; return (n/1048576).toFixed(2) + ' MB'; };
  const fmtTime = (t)=>{ try{ return new Date(Number(t) || Date.now()).toLocaleString(); }catch(_){ return ''; } };
  const clone = (x)=> { try{ return JSON.parse(JSON.stringify(x)); }catch(_){ return x; } };
  const norm = (u)=> lib() ? lib().normalizeUrl(u) : String(u || '').trim();
  const managed = (u)=> lib() ? lib().isManagedUrl(u) : /\/media\/(images|videos)\/|\/custom-media\//i.test(String(u || ''));
  const isCustomMediaUrl = (u)=> /\/custom-media\//i.test(String(u || ''));
  const kindOf = (u)=> lib() ? lib().kindOf(u) : (/\.(mp4|webm|mov|m4v|mkv)(\?|#|$)/i.test(String(u)) ? 'video' : 'image');
  const mediaRefKey = (u)=>{
    if(lib() && typeof lib().refKey === 'function') return lib().refKey(u);
    const n = norm(u);
    if(!isCustomMediaUrl(n)) return n;
    try{ const p = new URL(n, location.href).pathname || ''; if(/^\/custom-media\//i.test(p)) return 'custom:' + p; }catch(_){ const m = n.match(/\/custom-media\/[^?#]+/i); return m ? 'custom:' + m[0] : n; }
    const m = n.match(/\/custom-media\/[^?#]+/i);
    return m ? 'custom:' + m[0] : n;
  };
  const sameMediaRef = (a, b)=>{ const ka = mediaRefKey(a), kb = mediaRefKey(b); return !!ka && ka === kb; };

  function audit(action, detail){
    const arr = readJSON(AUDIT_KEY, []);
    arr.unshift({ at:Date.now(), action:String(action || ''), detail:String(detail || '').slice(0, 500) });
    writeJSON(AUDIT_KEY, arr.slice(0, MAX_AUDIT));
  }
  function listAudit(){ return readJSON(AUDIT_KEY, []); }
  function clearAudit(){ writeJSON(AUDIT_KEY, []); }

  function getMetaMap(){ return readJSON(META_KEY, {}); }
  function recordMeta(url, meta){
    const u = norm(url); if(!u || !meta) return;
    const map = getMetaMap();
    map[u] = Object.assign({}, map[u] || {}, meta, { updatedAt:Date.now() });
    const keys = Object.keys(map);
    if(keys.length > MAX_META){ keys.sort((a,b)=>Number(map[a].updatedAt||0)-Number(map[b].updatedAt||0)); keys.slice(0, keys.length - MAX_META).forEach(k=>delete map[k]); }
    writeJSON(META_KEY, map);
  }
  function getMeta(url){ return getMetaMap()[norm(url)] || null; }

  function detailedRefs(url){
    const out = [];
    (state.dishes || []).forEach(d=>{
      if(!d) return;
      (d.images || []).forEach((x,i)=>{ if(sameMediaRef(x, url)) out.push({ kind:'dish', owner:'dish', field:'images', index:i, id:d.id, label:'菜品：' + (d.name || '未命名') }); });
      (d.stepImages || []).forEach((x,i)=>{ if(sameMediaRef(x, url)) out.push({ kind:'dish', owner:'dish', field:'stepImages', index:i, id:d.id, label:'菜品步骤：' + (d.name || '未命名') }); });
      if(d.video && sameMediaRef(d.video.url, url)) out.push({ kind:'dish', owner:'dish', field:'video', id:d.id, label:'菜品视频：' + (d.name || '未命名') });
    });
    (state.diary || []).forEach(d=>{
      if(!d) return;
      (d.photos || []).forEach((x,i)=>{ if(sameMediaRef(x, url)) out.push({ kind:'diary', owner:d.draft ? 'diary-draft' : 'diary', field:'photos', index:i, id:d.id, label:(d.draft ? '日记草稿：' : '日记：') + (d.title || d.date || '未命名') }); });
    });
    (state.wallImages || []).forEach(w=>{
      if(w && typeof w === 'object' && sameMediaRef(w.url, url)) out.push({ kind:'wall', owner:'wall', field:'url', id:w.id, label:'成果墙：' + (w.name || w.caption || '图片') });
    });
    try{
      const drafts = JSON.parse(localStorage.getItem('menu-drafts-v1') || '[]');
      (Array.isArray(drafts) ? drafts : []).forEach(dr=>{
        if(!dr) return;
        if((dr.media || []).some(x=>sameMediaRef(x, url))) out.push({ kind:'draft', owner:'draft', field:'media', id:dr.id, label:'草稿：' + (dr.title || '未命名') });
        const p = dr.payload || {};
        ['images','stepImages','photos'].forEach(f=>{ (p[f] || []).forEach((x,i)=>{ if(sameMediaRef(x, url)) out.push({ kind:'draft', owner:'draft', field:'payload.' + f, index:i, id:dr.id, label:'草稿：' + (dr.title || '未命名') }); }); });
        if(p.video && sameMediaRef(p.video.url, url)) out.push({ kind:'draft', owner:'draft', field:'payload.video', id:dr.id, label:'草稿视频：' + (dr.title || '未命名') });
      });
    }catch(_){ reportMenuError('media-extras', _); }
    return out;
  }
  function usageOf(url){ return detailedRefs(url); }
  function remainingRefs(url, exclude){
    const all = detailedRefs(url);
    if(!exclude) return all;
    return all.filter(r=>{
      if(exclude.owner && r.owner === exclude.owner && r.id === exclude.id) return false;
      return true;
    });
  }
  function urlsOfDish(dish){
    const out = [];
    ((dish && dish.images) || []).forEach(u=>{ if(u) out.push(u); });
    ((dish && dish.stepImages) || []).forEach(u=>{ if(u) out.push(u); });
    if(dish && dish.video && dish.video.url) out.push(dish.video.url);
    return Array.from(new Set(out));
  }
  function remainingAfterDish(dish){
    const labels = [];
    urlsOfDish(dish).forEach(u=>remainingRefs(u, { owner:'dish', id:dish.id }).forEach(r=>labels.push(r.label)));
    return Array.from(new Set(labels));
  }
  function remainingAfterDiary(entry){
    const labels = [];
    const photos = Array.isArray(entry && entry.photos) ? entry.photos : [];
    photos.forEach(u=>remainingRefs(u, { owner:'diary', id:entry.id }).forEach(r=>labels.push(r.label)));
    return Array.from(new Set(labels));
  }
  function remainingText(labels){
    const arr = Array.isArray(labels) ? labels.filter(Boolean) : [];
    return arr.length ? '删除后仍被其他位置保留引用：' + arr.join('、') : '删除后没有其他位置保留引用';
  }
  function usageDeleteText(url){
    const refs = detailedRefs(url);
    const labels = Array.from(new Set(refs.map(r=>r.label)));
    if(!labels.length) return '当前没有引用';
    return '当前引用：' + labels.join('、') + '；删除后将移除以上全部引用，' + remainingText([]);
  }
  function replaceAllRefs(oldUrl, newUrl){
    const oldU = norm(oldUrl), newU = norm(newUrl); let changed = 0;
    if(!oldU || !newU || sameMediaRef(oldU, newU)) return 0;
    const swap = (arr)=>{ if(!Array.isArray(arr)) return 0; let n = 0; for(let i=0;i<arr.length;i++){ if(sameMediaRef(arr[i], oldU)){ arr[i] = newU; n++; } } return n; };
    (state.dishes || []).forEach(d=>{
      if(!d) return;
      changed += swap(d.images); changed += swap(d.stepImages);
      if(d.video && sameMediaRef(d.video.url, oldU)){ d.video.url = newU; changed++; }
    });
    (state.diary || []).forEach(d=>{ if(d) changed += swap(d.photos); });
    (state.wallImages || []).forEach(w=>{ if(w && typeof w === 'object' && sameMediaRef(w.url, oldU)){ w.url = newU; changed++; } });
    try{
      const arr = JSON.parse(localStorage.getItem('menu-drafts-v1') || '[]');
      let dchg = false;
      (Array.isArray(arr) ? arr : []).forEach(dr=>{
        if(!dr) return;
        const n0 = swap(dr.media); if(n0){ changed += n0; dchg = true; }
        const p = dr.payload || {};
        ['images','stepImages','photos'].forEach(f=>{ const n = swap(p[f]); if(n){ changed += n; dchg = true; } });
        if(p.video && sameMediaRef(p.video.url, oldU)){ p.video.url = newU; changed++; dchg = true; }
      });
      if(dchg) localStorage.setItem('menu-drafts-v1', JSON.stringify(arr));
    }catch(_){ reportMenuError('media-extras', _); }
    if(changed && typeof window.save === 'function'){ try{ window.save('dishes'); window.save('diary'); window.save('wall'); }catch(_){ reportMenuError('media-extras', _); } }
    return changed;
  }

  /* ---------------- 回收站 ---------------- */
  function readTrash(){ const a = readJSON(TRASH_KEY, []); return Array.isArray(a) ? a.filter(x=>x && x.id) : []; }
  function updateHomeTrashBadge(list){
    const badge = $('#homeTrashBadge'); if(!badge) return;
    const n = (Array.isArray(list) ? list : readTrash()).length;
    badge.hidden = n <= 0;
    badge.textContent = n > 99 ? '99+' : (n > 0 ? String(n) : '');
  }
  function writeTrash(a){ const list = Array.isArray(a) ? a.slice(0, MAX_TRASH) : []; writeJSON(TRASH_KEY, list); updateHomeTrashBadge(list); }
  function trashDays(){ const d = Number(window.appCfg && appCfg.mediaTrashDays); return [7, 30].includes(d) ? d : 30; }
  function recordTrash(rec){
    const a = readTrash();
    a.unshift(Object.assign({ id:'tr_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,7), deletedAt:Date.now(), expiresAt:Date.now() + trashDays() * 86400000 }, rec));
    writeTrash(a);
  }
  function moveToTrash(urls, meta){
    const list = (Array.isArray(urls) ? urls : [urls]).map(norm).filter(Boolean);
    const moved = [];
    list.forEach(url=>{
      if(!managed(url)) return;
      if(readTrash().some(t=>t.kind === 'media' && sameMediaRef(t.url, url))) return;
      const refs = detailedRefs(url);
      const m = getMeta(url) || {};
      const name = (meta && meta.name) || (url.split('/').pop() || '媒体').split('?')[0];
      if(lib() && lib().removeMediaEverywhere) lib().removeMediaEverywhere(url, { keepFile:true });
      recordTrash({ kind:'media', url, name, type:kindOf(url), size:Number((meta && meta.size) || m.size) || 0, refsSnapshot:refs, meta:Object.assign({}, m, meta || {}) });
      moved.push(url);
    });
    if(moved.length){ audit('trash', '移入回收站 ' + moved.length + ' 个媒体'); refreshPages(); }
    return moved;
  }
  function trashDish(dish, remainingDishes){
    if(!dish) return null;
    const urls = [];
    (dish.images || []).forEach(u=>urls.push(u)); (dish.stepImages || []).forEach(u=>{ if(u) urls.push(u); }); if(dish.video && dish.video.url) urls.push(dish.video.url);
    const rec = { id:'tr_dish_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,6), kind:'dish', title:'菜品：' + (dish.name || '未命名'), urls:urls.map(norm).filter(Boolean), payload:clone(dish), deletedAt:Date.now(), expiresAt:Date.now() + trashDays() * 86400000, remainingIds:(remainingDishes || []).map(x=>x.id) };
    const a = readTrash(); a.unshift(rec); writeTrash(a);
    audit('trash', '移入回收站：' + rec.title);
    return rec;
  }
  function trashDiary(entry){
    if(!entry) return null;
    const rec = { id:'tr_diary_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,6), kind:'diary', title:'日记：' + (entry.title || entry.date || '未命名'), urls:(entry.photos || []).map(norm).filter(Boolean), payload:clone(entry), deletedAt:Date.now(), expiresAt:Date.now() + trashDays() * 86400000 };
    const a = readTrash(); a.unshift(rec); writeTrash(a); audit('trash', '移入回收站：' + rec.title); return rec;
  }
  function trashWall(item){
    if(!item) return null;
    const rec = { id:'tr_wall_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,6), kind:'wall', title:'成果墙：' + (item.name || item.caption || '图片'), urls:[norm(item.url)].filter(Boolean), payload:clone(item), deletedAt:Date.now(), expiresAt:Date.now() + trashDays() * 86400000 };
    const a = readTrash(); a.unshift(rec); writeTrash(a); audit('trash', '移入回收站：' + rec.title); return rec;
  }
  function trashDraft(rec){
    if(!rec) return null;
    const urls = [];
    (rec.media || []).forEach(u=>urls.push(u));
    const p = rec.payload || {};
    ['images','stepImages','photos'].forEach(f=>(p[f] || []).forEach(u=>{ if(u) urls.push(u); }));
    if(p.video && p.video.url) urls.push(p.video.url);
    const uniq = Array.from(new Set(urls.map(norm).filter(Boolean)));
    const t = { id:'tr_draft_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,6), kind:'draft', title:'草稿：' + (rec.title || '未命名'), urls:uniq, payload:clone(rec), deletedAt:Date.now(), expiresAt:Date.now() + trashDays() * 86400000 };
    const a = readTrash(); a.unshift(t); writeTrash(a); audit('trash', '移入回收站：' + t.title); return t;
  }
  function reapplyRefs(refs){
    const arr = Array.isArray(refs) ? refs : [];
    let n = 0;
    arr.forEach(r=>{
      if(r.owner === 'dish'){
        const d = (state.dishes || []).find(x=>x.id === r.id); if(!d) return;
        if(r.field === 'video'){ d.video = d.video || { name:'视频', url:r.url }; d.video.url = r.url; n++; }
        else{ d[r.field] = Array.isArray(d[r.field]) ? d[r.field] : []; if(!d[r.field].includes(r.url)) d[r.field].splice(Math.min(r.index || d[r.field].length, d[r.field].length), 0, r.url); n++; }
      }else if(r.owner === 'diary' || r.owner === 'diary-draft'){
        const d = (state.diary || []).find(x=>x.id === r.id); if(!d) return;
        d.photos = Array.isArray(d.photos) ? d.photos : []; if(!d.photos.includes(r.url)) d.photos.splice(Math.min(r.index || d.photos.length, d.photos.length), 0, r.url); n++;
      }else if(r.owner === 'wall'){
        const w = (state.wallImages || []).find(x=>x.id === r.id); if(w){ w.url = r.url; n++; }
      }else if(r.owner === 'draft'){
        try{
          const ds = JSON.parse(localStorage.getItem('menu-drafts-v1') || '[]'); const dr = ds.find(x=>x.id === r.id); if(!dr) return;
          if(r.field === 'media'){ dr.media = Array.isArray(dr.media) ? dr.media : []; if(!dr.media.includes(r.url)) dr.media.push(r.url); n++; }
          else if(r.field === 'payload.video'){ dr.payload = dr.payload || {}; dr.payload.video = dr.payload.video || {}; dr.payload.video.url = r.url; n++; }
          else if(String(r.field || '').startsWith('payload.')){
            const f = String(r.field).slice(8); dr.payload = dr.payload || {}; dr.payload[f] = Array.isArray(dr.payload[f]) ? dr.payload[f] : [];
            if(!dr.payload[f].includes(r.url)) dr.payload[f].splice(Math.min(r.index || dr.payload[f].length, dr.payload[f].length), 0, r.url); n++;
          }
          localStorage.setItem('menu-drafts-v1', JSON.stringify(ds));
        }catch(_){ reportMenuError('media-extras', _); }
      }
    });
    if(n && typeof window.save === 'function'){ try{ window.save('dishes'); window.save('diary'); window.save('wall'); }catch(_){ reportMenuError('media-extras', _); } }
    return n;
  }
  function restoreTrash(id){
    const a = readTrash(); const idx = a.findIndex(x=>x.id === id); if(idx < 0) return false;
    const rec = a[idx]; const urls = rec.kind === 'media' ? [norm(rec.url)] : (rec.urls || []).map(norm).filter(Boolean);
    if(rec.kind === 'dish'){
      const d = clone(rec.payload); if(!(state.dishes || []).some(x=>x.id === d.id)) state.dishes.unshift(d);
      if(typeof window.save === 'function') window.save('dishes');
    }else if(rec.kind === 'diary'){
      const d = clone(rec.payload); if(!(state.diary || []).some(x=>x.id === d.id)) state.diary.unshift(d);
      if(typeof window.save === 'function') window.save('diary');
    }else if(rec.kind === 'wall'){
      const w = clone(rec.payload); if(!(state.wallImages || []).some(x=>x.id === w.id)) state.wallImages.push(w);
      if(typeof window.save === 'function') window.save('wall');
    }else if(rec.kind === 'draft'){
      try{
        const ds = JSON.parse(localStorage.getItem('menu-drafts-v1') || '[]');
        if(!ds.some(x=>x.id === rec.payload.id)) ds.unshift(clone(rec.payload));
        localStorage.setItem('menu-drafts-v1', JSON.stringify(ds.slice(0, 200)));
      }catch(_){ reportMenuError('media-extras', _); }
    }else if(rec.kind === 'media'){
      reapplyRefs((rec.refsSnapshot || []).map(r=>Object.assign({ url:rec.url }, r)));
    }
    a.splice(idx, 1); writeTrash(a);
    audit('restore', '从回收站恢复：' + (rec.title || rec.name || rec.url));
    refreshPages();
    return true;
  }
  function purgeTrash(id, silent){
    const a = readTrash(); const idx = a.findIndex(x=>x.id === id); if(idx < 0) return false;
    const rec = a[idx];
    const urls = rec.kind === 'media' ? [norm(rec.url)] : (rec.urls || []).map(norm).filter(Boolean);
    if(urls.length){ const gone = new Set(urls.map(mediaRefKey)); hubCache.custom = (hubCache.custom || []).filter(x=>!gone.has(mediaRefKey(x.url))); hubCache.customLoadedAt = 0; }
    let deleted = 0;
    urls.forEach(u=>{
      if(!u || !managed(u)) return;
      if(lib() && lib().isReferenced && lib().isReferenced(u)) return;
      try{ if(lib() && lib().deleteFile && lib().deleteFile(u)) deleted++; }catch(_){ reportMenuError('media-extras', _); }
    });
    a.splice(idx, 1); writeTrash(a);
    if(!silent) audit('purge', '彻底删除：' + (rec.title || rec.name || rec.url) + '（文件 ' + deleted + '）');
    return true;
  }
  function cleanupExpiredTrash(silent){
    const now = Date.now(); const a = readTrash(); const expired = a.filter(x=>Number(x.expiresAt) <= now);
    let n = 0; expired.forEach(x=>{ if(purgeTrash(x.id, true)) n++; });
    if(n && !silent) audit('expire', '回收站到期自动清理 ' + n + ' 项');
    return n;
  }
  function emptyTrash(){ const a = readTrash(); let n = 0; a.forEach(x=>{ if(purgeTrash(x.id, true)) n++; }); audit('purge', '清空回收站 ' + n + ' 项'); return n; }
  function listTrash(){ cleanupExpiredTrash(true); return readTrash(); }

  /* ---------------- 磁盘枚举 / 孤立 / 缺失 ---------------- */
  async function listDiskFiles(){
    try{
      if(window.MenuMediaExtras && Array.isArray(MenuMediaExtras.mockDiskFiles)) return MenuMediaExtras.mockDiskFiles.slice();
      const pb = window.PlatformBridge;
      if(pb && typeof pb.hasMethod === 'function' && pb.hasMethod('listMediaFiles')){
        const raw = pb.invoke('listMediaFiles', []);
        const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if(obj && Array.isArray(obj.files)) return obj.files;
      }
      const b = window.AndroidBridge;
      if(b && typeof b.listMediaFiles === 'function'){
        const raw = b.listMediaFiles(); const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if(obj && Array.isArray(obj.files)) return obj.files;
      }
    }catch(_){ reportMenuError('media-extras', _); }
    return null;
  }
  async function scanOrphans(filesOverride){
    const disk = Array.isArray(filesOverride) ? filesOverride : await listDiskFiles();
    if(!disk) return { supported:false, files:[], totalBytes:0, message:'当前平台不支持枚举媒体目录（Android/桌面新版支持）' };
    const refs = lib().collectRefs();
    const trash = new Set(); readTrash().forEach(t=>{ if(t.kind === 'media') trash.add(mediaRefKey(t.url)); else (t.urls || []).forEach(u=>trash.add(mediaRefKey(u))); });
    const out = disk.map(f=>{
      const url = norm(f.url || f.path || f.name);
      return { url, name:f.name || url.split('/').pop(), type:f.type || kindOf(url), size:Number(f.size) || 0, mtime:Number(f.mtime || f.lastModified) || 0 };
    }).filter(f=>f.url && !isCustomMediaUrl(f.url) && !refs.has(mediaRefKey(f.url)) && !trash.has(mediaRefKey(f.url)));
    out.sort((a,b)=>b.size-a.size);
    return { supported:true, files:out, totalBytes:out.reduce((s,f)=>s + f.size, 0) };
  }
  async function cleanupOrphans(list){
    const arr = Array.isArray(list) ? list : [];
    let deleted = 0, bytes = 0;
    arr.forEach(f=>{ const u = norm(f.url || f); if(!u || !managed(u)) return; if(lib().isReferenced && lib().isReferenced(u)) return; try{ if(lib().deleteFile(u)){ deleted++; bytes += Number(f.size) || 0; } }catch(_){ reportMenuError('media-extras', _); } });
    audit('orphan', '清理孤立媒体 ' + deleted + ' 个 / ' + fmtSize(bytes));
    return { deleted, bytes };
  }
  async function scanMissing(filesOverride){
    const disk = Array.isArray(filesOverride) ? filesOverride : await listDiskFiles();
    const refs = lib().collectRefs();
    const out = [];
    if(disk){
      const have = new Set(disk.map(f=>mediaRefKey(f.url || f.path || f.name)));
      for(const [key, item] of refs.entries()){
        const url = item.url || key;
        if(!managed(url)) continue;
        if(!have.has(mediaRefKey(url))) out.push({ url, type:item.type, label:item.label || (item.owners || []).join('/'), owners:item.owners || [] });
      }
      return { supported:true, missing:out };
    }
    // 浏览器/未提供目录枚举时用 HEAD/GET 探测引用
    for(const [key, item] of refs.entries()){
      const url = item.url || key;
      if(!managed(url)) continue;
      try{
        const r = await fetch(url, { method:'HEAD', cache:'no-store' });
        if(!r.ok) throw new Error('HTTP ' + r.status);
      }catch(_){ out.push({ url, type:item.type, label:item.label || (item.owners || []).join('/'), owners:item.owners || [] }); }
    }
    return { supported:false, missing:out };
  }
  function repairMissing(url, action, newUrl){
    const u = norm(url);
    if(action === 'relink' && newUrl){
      const n = replaceAllRefs(u, newUrl); audit('repair', '缺失媒体重新关联 -> ' + newUrl); return { ok:n > 0, changed:n };
    }
    if(action === 'placeholder'){
      const ph = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="100%" height="100%" fill="#eee"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#999" font-size="18">媒体文件缺失</text></svg>');
      const n = replaceAllRefs(u, ph); audit('repair', '缺失媒体替换为占位图'); return { ok:n > 0, changed:n };
    }
    if(lib() && lib().removeMediaEverywhere) lib().removeMediaEverywhere(u, { keepFile:true });
    audit('repair', '移除失效媒体引用：' + u); refreshPages();
    return { ok:true };
  }

  /* ---------------- 重复媒体 ---------------- */
  async function hashUrl(url){
    try{
      const r = await fetch(url, { cache:'force-cache' });
      if(!r.ok) throw new Error('HTTP ' + r.status);
      const buf = await r.arrayBuffer();
      if(window.crypto && crypto.subtle){
        const d = await crypto.subtle.digest('SHA-256', buf);
        return { hash:Array.from(new Uint8Array(d)).map(b=>b.toString(16).padStart(2,'0')).join(''), size:buf.byteLength };
      }
      let h = 2166136261; const a = new Uint8Array(buf);
      for(let i=0;i<a.length;i+=997){ h ^= a[i]; h = Math.imul(h, 16777619); }
      return { hash:'fnv-' + (h >>> 0).toString(16), size:buf.byteLength };
    }catch(_){ return null; }
  }
  async function findDuplicates(){
    const items = lib().listMedia(); const groups = new Map();
    for(const it of items){
      if(!managed(it.url)) continue;
      const h = await hashUrl(it.url);
      if(!h) continue;
      const key = h.hash + ':' + h.size;
      if(!groups.has(key)) groups.set(key, { hash:h.hash, size:h.size, items:[] });
      groups.get(key).items.push(Object.assign({}, it, { meta:getMeta(it.url) || {} }));
    }
    return Array.from(groups.values()).filter(g=>g.items.length > 1).map(g=>{
      // 优先保留分辨率更高/视频分辨率更大的项（兜底保留第一项）
      g.items.sort((a,b)=>((b.meta.width||0)*(b.meta.height||0)) - ((a.meta.width||0)*(a.meta.height||0)));
      return g;
    });
  }
  function mergeDuplicates(keepUrl, dupUrls){
    let replaced = 0; const list = (Array.isArray(dupUrls) ? dupUrls : [dupUrls]).map(norm).filter(Boolean);
    list.forEach(u=>{ if(u && u !== norm(keepUrl)){ replaced += replaceAllRefs(u, keepUrl); removeMediaEverywhereForDuplicate(u); } });
    audit('dedupe', '合并重复媒体 ' + list.length + ' 个，保留 ' + keepUrl);
    refreshPages();
    return { replaced, kept:norm(keepUrl), removed:list.length };
  }
  function removeMediaEverywhereForDuplicate(url){
    if(lib() && lib().removeMediaEverywhere) lib().removeMediaEverywhere(url, { keepFile:true });
    const a = readTrash();
    if(!a.some(t=>t.kind === 'media' && norm(t.url) === url)){
      a.unshift({ id:'tr_dup_' + Date.now().toString(36) + Math.random().toString(36).slice(2,6), kind:'media', url:norm(url), name:(url.split('/').pop() || '媒体').split('?')[0], type:kindOf(url), size:Number((getMeta(url)||{}).size)||0, refsSnapshot:[], deletedAt:Date.now(), expiresAt:Date.now() + trashDays() * 86400000 });
      writeTrash(a);
    }
  }

  /* ---------------- 压缩任务队列与预览 ---------------- */
  const queue = { tasks:[], running:false, listeners:[] };
  function emitQueue(){ queue.listeners.slice().forEach(fn=>{ try{ fn(queue.tasks.slice()); }catch(_){ reportMenuError('media-extras', _); } }); renderQueueUI(); }
  function onQueue(fn){ if(typeof fn === 'function'){ queue.listeners.push(fn); return ()=>{ const i=queue.listeners.indexOf(fn); if(i>=0) queue.listeners.splice(i,1); }; } return ()=>{}; }
  async function batteryLow(){
    try{
      if(!navigator.getBattery) return false;
      if(!queue._battery){ queue._battery = await navigator.getBattery(); }
      return queue._battery && !queue._battery.charging && queue._battery.level <= 0.15;
    }catch(_){ return false; }
  }
  function enqueueCompression(task){
    const item = Object.assign({ id:'cq_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,6), status:'queued', progress:0, retries:0, createdAt:Date.now(), error:'' }, task);
    queue.tasks.unshift(item); emitQueue();
    if(!queue.running) runQueue();
    return item.id;
  }
  async function runQueue(){
    if(queue.running) return; queue.running = true;
    while(true){
      const task = queue.tasks.slice().reverse().find(t=>t.status === 'queued');
      if(!task) break;
      task.status = 'running'; task.progress = 5; emitQueue();
      try{
        if(task.type === 'video' && window.appCfg && appCfg.lowBatteryPauseCompress && await batteryLow()) throw new Error('低电量已暂停压缩');
        const runner = task.fn;
        if(typeof runner !== 'function') throw new Error('缺少压缩任务');
        task.progress = 30; emitQueue();
        const res = await runner();
        task.result = res; task.progress = 100; task.status = res && res.compressed === false && res.skipped ? 'skipped' : 'done'; task.finishedAt = Date.now();
        if(task.onDone){ try{ task.onDone(res); }catch(_){ reportMenuError('media-extras', _); } }
      }catch(e){
        task.error = String((e && e.message) || e); task.status = 'error'; task.finishedAt = Date.now();
      }
      emitQueue();
    }
    queue.running = false; emitQueue();
  }
  function cancelTask(id){ const t = queue.tasks.find(x=>x.id === id); if(t && t.status === 'queued'){ t.status = 'cancelled'; emitQueue(); return true; } return false; }
  function retryTask(id){ const t = queue.tasks.find(x=>x.id === id); if(t && (t.status === 'error' || t.status === 'cancelled')){ t.status = 'queued'; t.error = ''; t.retries++; emitQueue(); if(!queue.running) runQueue(); return true; } return false; }
  function clearQueue(){ queue.tasks = queue.tasks.filter(t=>t.status === 'running' || t.status === 'queued'); emitQueue(); }
  async function previewCompression(file, type, options){
    if(!file) throw new Error('请选择文件');
    const kind = type || (String(file.type || '').startsWith('video/') ? 'video' : 'image');
    const res = kind === 'video' ? await lib().compressVideoFile(file, Object.assign({ timeoutMs:15000 }, options || {})) : await lib().compressImageFile(file, options || {});
    const after = res && Number(res.size) ? res.size : Math.round(((res && res.dataUrl) || '').length * 0.75);
    return { type:kind, preset:res && res.preset, originalSize:file.size, afterSize:after, savedBytes:Math.max(0, file.size - after), savedPercent:file.size ? Math.round(Math.max(0, file.size - after) / file.size * 100) : 0, width:res.width, height:res.height, originalWidth:res.originalWidth, originalHeight:res.originalHeight, compressed:!!(res && res.compressed), skipped:!!(res && res.skipped), reason:res && res.reason, duration:res && res.duration, poster:res && res.poster };
  }
  async function runCompressionTask(file, type, options){
    const kind = type || (String(file.type || '').startsWith('video/') ? 'video' : 'image');
    return new Promise((resolve, reject)=>{
      enqueueCompression({ name:file.name || kind, type:kind, fn:()=> kind === 'video' ? lib().compressVideoFile(file, options || {}) : lib().compressImageFile(file, options || {}), onDone:(res)=>{ recordMeta('pending:' + (file.name || kind), Object.assign({ size:res.size, width:res.width, height:res.height, duration:res.duration, poster:res.poster }, res)); resolve(res); } });
    });
  }

  /* ---------------- 使用地图 / 弹窗 ---------------- */
  function jumpToRef(r){
    try{
      if($('#settingsOverlay') && $('#settingsOverlay').classList.contains('open') && typeof window.closeSettings === 'function') window.closeSettings();
      if(r.kind === 'dish'){ window.closeModal(); if(typeof openDetail === 'function') openDetail(r.id); }
      else if(r.kind === 'diary'){ window.closeModal(); const tab = $('.seg button[data-view="diary"]'); if(tab) tab.click(); if(window.MenuDiary && MenuDiary.openDiaryEditor) MenuDiary.openDiaryEditor(r.id); }
      else if(r.kind === 'wall'){ window.closeModal(); const tab = $('.seg button[data-view="wall"]'); if(tab) tab.click(); }
      else if(r.kind === 'draft'){ window.closeModal(); if(window.MenuDrafts) MenuDrafts.openLibrary('all'); }
    }catch(_){ reportMenuError('media-extras', _); }
  }
  function customKindLabel(kind){
    const k = String(kind || '');
    try{ if(typeof STORAGE_FOLDER_KIND_LABELS !== 'undefined' && STORAGE_FOLDER_KIND_LABELS[k]) return STORAGE_FOLDER_KIND_LABELS[k]; }catch(_){ reportMenuError('media-extras', _); }
    return ({ backup:'备份', export:'导出', video:'视频', image:'图片', memo:'备忘录', download:'下载', books:'书籍', music:'音乐', font:'字体', body:'身体数据', restore:'恢复' })[k] || k;
  }
  function customSourceInfo(url, sourceItem){
    if(!isCustomMediaUrl(url)) return null;
    let item = sourceItem && (sourceItem.source === 'custom' || sourceItem.folder || sourceItem.folderKind) ? sourceItem : null;
    if(!item){
      try{ item = (hubCache.custom || []).find(x=>sameMediaRef(x.url, url)); }catch(_){ item = null; }
    }
    let kind = (item && item.folderKind) || '';
    if(!kind){
      try{ kind = decodeURIComponent(String((new URL(norm(url), location.href).pathname || '').split('/')[2] || '')); }catch(_){ kind = ''; }
    }
    const kindLabel = customKindLabel(kind);
    const folder = item && item.folder ? String(item.folder) : '';
    const detail = folder ? (folder === kindLabel ? folder : folder + (kindLabel ? '（' + kindLabel + '）' : '')) : kindLabel;
    return { label:'自定义文件夹' + (detail ? ' · ' + detail : ''), folder, folderKind:kind, kindLabel };
  }
  function openUsageMap(url, sourceItem){
    const u = norm(url), refs = detailedRefs(u);
    const src = customSourceInfo(u, sourceItem);
    const kinds = Array.from(new Set(refs.map(r=>r.owner === 'diary-draft' ? '日记草稿' : r.owner === 'dish' ? (r.field === 'stepImages' ? '菜品步骤' : r.field === 'video' ? '菜品视频' : '菜品') : r.owner === 'diary' ? '日记' : r.owner === 'wall' ? '成果墙' : '草稿')));
    const emptyHtml = src
      ? `<p class="empty">菜品、步骤、日记、成果墙和草稿中暂无引用；该文件位于${esc(src.label)}，删除会移入媒体回收站并从自定义文件夹移除。</p>`
      : '<p class="empty">当前没有引用，可安全清理</p>';
    const rows = refs.length ? refs.map((r,i)=>`<div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--line)"><span style="flex:1;font-size:13px">${esc(r.label)}</span><button class="btn sm" type="button" data-usage-jump="${i}">跳转</button></div>`).join('') : emptyHtml;
    const deleteText = (src && !refs.length) ? `当前位于${src.label}；删除后会从该文件夹移除并进入回收站，保留期内可恢复。` : usageDeleteText(u);
    const sourceHtml = src ? `<div class="backup-info" id="usageMapSource" style="margin:0 0 8px">归属：${esc(src.label)}</div>` : '';
    window.openModal(`<h3>媒体使用地图</h3>${sourceHtml}<p class="hint" style="word-break:break-all">${esc(u)}</p>
      <p class="hint" style="margin:0 0 6px">引用位置（${refs.length}）：${refs.length ? esc(kinds.join(' / ')) : '无'}；删除媒体会移除以上全部引用，如只想移除某一处请到对应菜品/日记中删除。</p>
      <div style="max-height:44vh;overflow:auto">${rows}</div>
      <p class="hint" style="margin:8px 0 0">${esc(deleteText)}</p>
      <div class="actions"><button class="btn" id="usageMapLocate" type="button">查看文件</button><button class="btn" id="usageMapClose" type="button">关闭</button></div>`);
    $$('[data-usage-jump]').forEach(b=>b.onclick = ()=> jumpToRef(refs[Number(b.dataset.usageJump)]));
    const umLoc = $('#usageMapLocate'); if(umLoc) umLoc.onclick = ()=>{ if(window.MenuStorageFiles && MenuStorageFiles.locateUrl) MenuStorageFiles.locateUrl(u, '媒体使用地图'); else toast('当前环境不支持文件定位'); };
    const c = $('#usageMapClose'); if(c) c.onclick = ()=> window.closeModal();
  }
  function exportReport(name, data){
    try{
      const blob = new Blob([JSON.stringify(data, null, 2)], { type:'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(()=>{ try{ URL.revokeObjectURL(a.href); }catch(_){ reportMenuError('media-extras', _); } }, 2000);
      return true;
    }catch(_){ return false; }
  }

  function refreshPages(){
    try{ if(typeof renderDishes === 'function') renderDishes(); }catch(_){ reportMenuError('media-extras', _); }
    try{ if(typeof renderDiaryPage === 'function') renderDiaryPage(); }catch(_){ reportMenuError('media-extras', _); }
    try{ if(window.MenuWall && MenuWall.renderAchievementWall) MenuWall.renderAchievementWall(); }catch(_){ reportMenuError('media-extras', _); }
    try{ if(lib() && lib().renderSummary) lib().renderSummary(); }catch(_){ reportMenuError('media-extras', _); }
    try{ renderDataHub(); }catch(_){ reportMenuError('media-extras', _); }
  }
  function renderQueueUI(){
    const box = $('#mediaCompressQueue'); if(!box) return;
    const tasks = queue.tasks.slice(0, 8);
    box.innerHTML = tasks.length ? tasks.map(t=>`<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid var(--line)">
      <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px">${esc(t.name || '文件')} · ${t.status === 'running' ? t.progress + '%' : t.status === 'error' ? '失败' : t.status === 'done' ? '完成' : t.status === 'skipped' ? '已跳过' : t.status === 'cancelled' ? '已取消' : '排队'}</span>
      ${t.status === 'error' ? `<span class="hint" style="margin:0;color:var(--danger);max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.error)}</span>` : ''}
      ${t.status === 'queued' ? `<button class="mini" type="button" data-cq-cancel="${esc(t.id)}">取消</button>` : ''}
      ${t.status === 'error' || t.status === 'cancelled' ? `<button class="mini" type="button" data-cq-retry="${esc(t.id)}">重试</button>` : ''}
    </div>`).join('') : '<p class="hint" style="margin:0">暂无压缩任务</p>';
    $$('[data-cq-cancel]', box).forEach(b=>b.onclick = ()=> cancelTask(b.dataset.cqCancel));
    $$('[data-cq-retry]', box).forEach(b=>b.onclick = ()=> retryTask(b.dataset.cqRetry));
  }

  /* ---------------- 数据页：内容总管理（视频/图片/日记） ---------------- */
  const hubState = { tab:'video' };
  const hubCache = { items:[], custom:[], customLoadedAt:0, renderToken:0 };
  function trashUrlSet(){ const set = new Set(); readTrash().forEach(t=>{ if(t.kind === 'media') set.add(mediaRefKey(t.url)); else (t.urls || []).forEach(u=>set.add(mediaRefKey(u))); }); return set; }
  function absorbCustomFiles(disk){
    hubCache.custom = (Array.isArray(disk) ? disk : []).filter(f=>f && isCustomMediaUrl(f.url)).map(f=>{
      const url = norm(f.url); const type = f.type || kindOf(url); const folder = f.folder || f.folderKind || '';
      return { url, name:f.name || String(url).split('/').pop() || '媒体', type, size:Number(f.size) || 0, mtime:Number(f.mtime) || 0,
        source:'custom', folderKind:f.folderKind || '', folder, label:'自定义文件夹' + (folder ? ' · ' + folder : ''), owners:['custom'] };
    });
    hubCache.customLoadedAt = Date.now();
    return hubCache.custom;
  }
  async function refreshCustomCache(){ try{ const disk = await listDiskFiles(); absorbCustomFiles(disk); }catch(_){ absorbCustomFiles([]); } return hubCache.custom; }
  function hubMediaList(tab){
    const raw = (lib() && lib().listMedia ? lib().listMedia() : []).filter(x=>x.type === tab);
    const customAll = (hubCache.custom || []).filter(x=>x.type === tab);
    const customByKey = new Map(customAll.map(x=>[mediaRefKey(x.url), x]));
    // 同一自定义文件被菜品/日记等跨端口引用时，列表展示当前自定义文件夹条目，避免预览地址停留在旧端口
    const base = raw.map(x=>{
      if(!isCustomMediaUrl(x.url)) return x;
      const hit = customByKey.get(mediaRefKey(x.url));
      if(!hit) return x;
      return Object.assign({}, x, { url:hit.url, name:hit.name || x.name, size:Number(hit.size) || x.size || 0, mtime:Number(hit.mtime) || x.mtime || 0,
        source:'custom', folderKind:hit.folderKind || x.folderKind || '', folder:hit.folder || x.folder || '', label:hit.label || x.label,
        owners:Array.from(new Set([].concat(x.owners || [], ['custom']))) });
    });
    const trash = trashUrlSet(); const have = new Set(base.map(x=>mediaRefKey(x.url)));
    const extra = customAll.filter(x=>!trash.has(mediaRefKey(x.url)) && !have.has(mediaRefKey(x.url)));
    return base.concat(extra);
  }
  function hubDiaries(){ return (state.diary || []).filter(Boolean).slice().sort((a,b)=>Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0)); }
  function hubKeyOfDiary(d, i){ return String(d.id || d.date || ('idx' + i)); }
  function hubItems(tab){
    if(tab === 'diary') return hubDiaries().map((d,i)=>({ kind:'diary', key:hubKeyOfDiary(d,i), item:d }));
    return hubMediaList(tab === 'image' ? 'image' : 'video').map(x=>({ kind:tab === 'image' ? 'image' : 'video', key:x.url, item:x }));
  }
  function hubSummaryText(){
    const vids = hubMediaList('video'), imgs = hubMediaList('image'), diaries = hubDiaries();
    const mm = getMetaMap();
    const sum = arr=>arr.reduce((s,x)=>s + (Number((mm[norm(x.url)] || {}).size) || Number(x.size) || 0), 0);
    const drafts = (()=>{ try{ const a = JSON.parse(localStorage.getItem('menu-drafts-v1') || '[]'); return Array.isArray(a) ? a.length : 0; }catch(_){ return 0; } })();
    const parts = [
      `视频 ${vids.length} 个${sum(vids) ? '（' + fmtSize(sum(vids)) + '）' : ''}`,
      `图片 ${imgs.length} 张${sum(imgs) ? '（' + fmtSize(sum(imgs)) + '）' : ''}`,
      `日记 ${diaries.length} 篇`,
      `菜品 ${(state.dishes || []).length} 道`,
      `备忘 ${(state.memos || []).length} 条`,
      `草稿 ${drafts} 条`
    ];
    return parts.join(' · ');
  }
  function updateHubSelectionHint(){
    const n = $$('#dataMediaList .dh-check:checked').length;
    const hint = $('#dataHubSelectedHint'); if(hint) hint.textContent = '已选 ' + n + ' 项';
    const all = $('#dataHubSelectAll'); const boxes = $$('#dataMediaList .dh-check');
    if(all) all.checked = boxes.length > 0 && n === boxes.length;
  }
  function hubRowHtml(tab, entry, idx){
    const it = entry.item;
    const check = `<input type="checkbox" class="dh-check" data-dh-index="${idx}" aria-label="选择">`;
    if(tab === 'diary'){
      const d = it; const photos = Array.isArray(d.photos) ? d.photos : [];
      const thumb = photos.length ? `<img src="${esc(photos[0])}" alt="" loading="lazy" style="width:44px;height:44px;object-fit:cover;border-radius:8px">` : '<span style="font-size:22px">📔</span>';
      const sub = [d.date || '', (photos.length ? photos.length + ' 张照片' : '无照片'), String(d.content || '').slice(0, 40)].filter(Boolean).join(' · ');
      return `<div class="media-row data-hub-row" style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--line)">
        ${check}${thumb}
        <div style="flex:1;min-width:0"><div style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(d.title || d.date || '未命名日记')}</div>
        <div class="hint" style="margin:0;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(sub)}</div></div>
        <button class="mini" type="button" data-dh-open="${idx}">打开</button>
        <button class="btn sm danger" type="button" data-dh-del="${idx}">删除</button>
      </div>`;
    }
    const m = getMeta(it.url) || {};
    const refsNow = detailedRefs(it.url);
    const refLabels = Array.from(new Set(refsNow.map(r=>r.label)));
    const srcInfo = customSourceInfo(it.url, it);
    const info = [srcInfo ? ('归属：' + srcInfo.label) : (it.label || (it.owners || []).join('/') || '未归属')];
    if(refLabels.length > 1) info.push('引用 ' + refLabels.length + ' 处：' + refLabels.join(' / '));
    else if(srcInfo && refLabels.length === 1) info.push('引用：' + refLabels[0]);
    if(m.width && m.height) info.push(m.width + '×' + m.height);
    if(m.duration) info.push(Math.round(m.duration) + '秒');
    const sizeNow = Number(m.size || it.size || 0);
    if(sizeNow) info.push(fmtSize(sizeNow));
    const thumb = tab === 'video'
      ? (m.poster ? `<img src="${esc(m.poster)}" alt="" style="width:56px;height:42px;object-fit:cover;border-radius:8px">` : '<span style="font-size:22px">🎬</span>')
      : `<img src="${esc(it.url)}" alt="" loading="lazy" style="width:44px;height:44px;object-fit:cover;border-radius:8px">`;
    return `<div class="media-row data-hub-row" style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--line)">
      ${check}${thumb}
      <div style="flex:1;min-width:0"><div style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.name || '媒体')}</div>
      <div class="hint" style="margin:0;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(info.join(' · '))}</div></div>
      <button class="mini" type="button" data-dh-usage="${idx}">归属</button>
      <button class="mini" type="button" data-dh-open="${idx}">打开</button>
      <button class="btn sm danger" type="button" data-dh-del="${idx}">删除</button>
    </div>`;
  }
  function openDataHubItem(entry){
    if(!entry) return;
    const it = entry.item;
    if(entry.kind === 'diary'){
      const d = it; const photos = Array.isArray(d.photos) ? d.photos : [];
      window.openModal(`<h3>${esc(d.title || '日记详情')}</h3><p class="hint" style="margin:0 0 8px">${esc(d.date || '')}</p>
        <div style="white-space:pre-wrap;font-size:14px;line-height:1.6;max-height:42vh;overflow:auto">${esc(d.content || '')}</div>
        ${photos.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">${photos.map(u=>`<img src="${esc(u)}" alt="" style="width:96px;height:96px;object-fit:cover;border-radius:8px">`).join('')}</div>` : ''}
        <div class="actions"><button class="btn danger" id="hubOpenDel" type="button">删除日记</button><button class="btn" id="hubOpenClose" type="button">关闭</button></div>`);
    }else{
      const m = getMeta(it.url) || {};
      const media = entry.kind === 'video'
        ? `<video id="hubOpenVideo" src="${esc(it.url)}" poster="${esc(m.poster || '')}" controls autoplay playsinline style="width:100%;max-height:55vh;border-radius:10px;background:#000"></video>`
        : `<img src="${esc(it.url)}" alt="" style="width:100%;max-height:55vh;object-fit:contain;border-radius:10px;background:#000">`;
      const sizeNow = Number(m.size || it.size || 0);
      const srcInfo = customSourceInfo(it.url, it);
      const meta = [srcInfo ? srcInfo.label : (it.label || (it.owners || []).join('/')), m.width && m.height ? m.width + '×' + m.height : '', m.duration ? Math.round(m.duration) + ' 秒' : '', sizeNow ? fmtSize(sizeNow) : ''].filter(Boolean).join(' · ');
      const refsNow = detailedRefs(it.url);
      const rows = refsNow.length ? refsNow.map((r,i)=>`<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid var(--line)"><span style="flex:1;font-size:12px">${esc(r.label)}</span><button class="mini" type="button" data-hub-jump="${i}">跳转</button></div>`).join('') : '<span class="hint">当前没有引用位置</span>';
      window.openModal(`<h3>${entry.kind === 'video' ? '视频' : '图片'}</h3><p class="hint" style="margin:0 0 8px;word-break:break-all">${esc(it.name || '')}${meta ? ' · ' + esc(meta) : ''}</p>${media}
        <div style="margin-top:8px"><div style="font-size:12px;font-weight:600;margin-bottom:4px">引用位置（${refsNow.length}）</div><div style="max-height:22vh;overflow:auto">${rows}</div></div>
        <p class="hint" style="margin:6px 0 0">${esc(usageDeleteText(it.url))}</p>
        <div class="actions"><button class="btn" id="hubOpenLocate" type="button">查看文件</button><button class="btn danger" id="hubOpenDel" type="button">删除${entry.kind === 'video' ? '视频' : '图片'}</button><button class="btn" id="hubOpenClose" type="button">关闭</button></div>`);
      const hubLoc = $('#hubOpenLocate'); if(hubLoc) hubLoc.onclick = ()=>{ if(window.MenuStorageFiles && MenuStorageFiles.locateUrl) MenuStorageFiles.locateUrl(it.url, '内容总管理'); else toast('当前环境不支持文件定位'); };
      $$('[data-hub-jump]').forEach(b=>{ b.onclick = ()=> jumpToRef(refsNow[Number(b.dataset.hubJump)]); });
    }
    const c = $('#hubOpenClose'); if(c) c.onclick = ()=> window.closeModal();
    const del = $('#hubOpenDel'); if(del) del.onclick = ()=> deleteHubByKeys([entry.key], entry.kind);
  }
  async function deleteHubByKeys(keys, kind, skipConfirm){
    const list = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
    if(!list.length){ toast('请先勾选要删除的内容'); return false; }
    if(!skipConfirm){
      let ok = true;
      if(typeof window.confirmDanger === 'function'){
        const label = kind === 'diary' ? '篇日记' : kind === 'video' ? '个视频' : '张图片';
        let tail = '删除的日记会移入回收站，可在恢复后继续使用。';
        if(kind !== 'diary'){
          const refLabels = [];
          list.forEach(u=>detailedRefs(u).forEach(r=>{ if(!refLabels.includes(r.label)) refLabels.push(r.label); }));
          tail = (refLabels.length ? '当前引用：' + refLabels.join('、') + '；删除后将移除以上全部引用，' + remainingText([]) + '。' : '当前没有引用位置，删除后将进入回收站。') + '删除的媒体会先移入回收站，可在媒体回收站恢复。';
        }
        ok = await window.confirmDanger('删除' + (kind === 'diary' ? '日记' : kind === 'video' ? '视频' : '图片'), `将删除选中的 ${list.length} ${label}；${tail}确定继续？`, '删除');
      }
      if(!ok) return false;
    }
    if(kind === 'diary'){
      const ids = new Set(list); const arr = state.diary || [];
      arr.forEach(d=>{ if(d && ids.has(String(d.id || ''))){ try{ trashDiary(d); }catch(_){ reportMenuError('media-extras', _); } } });
      state.diary = arr.filter(d=>!(d && ids.has(String(d.id || ''))));
      try{ if(typeof save === 'function') save('diary'); }catch(_){ reportMenuError('media-extras', _); }
    }else{
      moveToTrash(list);
    }
    try{ window.closeModal(); }catch(_){ reportMenuError('media-extras', _); }
    renderDataHub(); toast('已删除 ' + list.length + ' 项');
    return true;
  }
  async function renderDataHub(){
    const summary = $('#dataMediaSummary'); if(!summary) return;
    const token = ++hubCache.renderToken;
    const overlay = $('#settingsOverlay');
    if(overlay && overlay.classList.contains('open')){
      await refreshCustomCache();
      if(token !== hubCache.renderToken) return;
    }
    const vids = hubMediaList('video'), imgs = hubMediaList('image'), diaries = hubDiaries();
    summary.textContent = hubSummaryText();
    const tabVideo = $('#dataHubTabVideo'), tabImage = $('#dataHubTabImage'), tabDiary = $('#dataHubTabDiary');
    if(tabVideo) tabVideo.textContent = '视频 (' + vids.length + ')';
    if(tabImage) tabImage.textContent = '图片 (' + imgs.length + ')';
    if(tabDiary) tabDiary.textContent = '日记 (' + diaries.length + ')';
    $$('#dataMediaHubTabs [data-datahub-tab]').forEach(b=>b.classList.toggle('on', b.dataset.datahubTab === hubState.tab));
    const items = hubItems(hubState.tab);
    hubCache.items = items;
    const list = $('#dataMediaList');
    if(list){
      if(!items.length){
        list.innerHTML = `<p class="empty">${hubState.tab === 'video' ? '还没有保存的视频' : hubState.tab === 'image' ? '还没有保存的图片' : '还没有保存的日记'}</p>`;
      }else{
        list.innerHTML = items.map((e,i)=>hubRowHtml(hubState.tab, e, i)).join('');
      }
      $$('#dataMediaList .dh-check').forEach(c=>{ c.onchange = ()=> updateHubSelectionHint(); });
      $$('#dataMediaList [data-dh-usage]').forEach(b=>{ b.onclick = ()=>{ const e = hubCache.items[Number(b.dataset.dhUsage)]; if(e) openUsageMap(e.key, e.item); }; });
      $$('#dataMediaList [data-dh-open]').forEach(b=>{ b.onclick = ()=> openDataHubItem(hubCache.items[Number(b.dataset.dhOpen)]); });
      $$('#dataMediaList [data-dh-del]').forEach(b=>{ b.onclick = ()=>{ const e = hubCache.items[Number(b.dataset.dhDel)]; if(e) deleteHubByKeys([e.key], e.kind); }; });
    }
    updateHubSelectionHint();
  }

  /* ---------------- 媒体中心弹窗 ---------------- */
  const panelState = { tab:'all', filter:'all', sort:'name', date:'all', orphanResult:null, dupes:null, missing:null };
  function tabBtn(id, label){ return `<button class="tools-tab ${panelState.tab === id ? 'on' : ''}" type="button" data-me-tab="${id}">${esc(label)}</button>`; }
  function mediaListHtml(){
    let items = rawItems().map((it, i)=>Object.assign({}, it, { idx:i }));
    if(panelState.filter === 'image') items = items.filter(x=>x.type === 'image');
    if(panelState.filter === 'video') items = items.filter(x=>x.type === 'video');
    if(panelState.filter === 'dish') items = items.filter(x=>(x.owners || []).includes('dish'));
    if(panelState.filter === 'diary') items = items.filter(x=>(x.owners || []).some(o=>o === 'diary' || o === 'diary-draft'));
    if(panelState.filter === 'wall') items = items.filter(x=>(x.owners || []).includes('wall'));
    if(panelState.filter === 'draft') items = items.filter(x=>(x.owners || []).includes('draft'));
    if(panelState.filter === 'custom') items = items.filter(x=>(x.owners || []).includes('custom'));
    if(panelState.date !== 'all'){
      const cut = Date.now() - (panelState.date === '7' ? 7 : 30) * 86400000;
      items = items.filter(x=>Number((x.meta || {}).updatedAt || x.mtime || 0) >= cut);
    }
    items.sort((a,b)=>{
      if(panelState.sort === 'size') return Number((b.meta || {}).size || b.size || 0) - Number((a.meta || {}).size || a.size || 0);
      if(panelState.sort === 'date') return Number((b.meta || {}).updatedAt || b.mtime || 0) - Number((a.meta || {}).updatedAt || a.mtime || 0);
      return String(a.name).localeCompare(String(b.name));
    });
    if(!items.length) return '<p class="empty">暂无应用内图片或视频文件</p>';
    return items.map((it, i)=>{
      const meta = it.meta || {};
      const refsNow = detailedRefs(it.url);
      const info = [it.type === 'video' ? '视频' : '图片', it.label || (it.owners || []).join('/') || '未归属', refsNow.length ? '使用中' : '未被引用'];
      if(meta.width && meta.height) info.push(meta.width + '×' + meta.height);
      if(meta.duration) info.push(Math.round(meta.duration) + '秒');
      const sizeNow = Number(meta.size || it.size || 0);
      if(sizeNow) info.push(fmtSize(sizeNow));
      const thumb = it.type === 'video'
        ? (meta.poster ? `<img src="${esc(meta.poster)}" alt="" style="width:44px;height:44px;object-fit:cover;border-radius:8px">` : '<span style="font-size:22px">🎬</span>')
        : `<img src="${esc(it.url)}" alt="" style="width:44px;height:44px;object-fit:cover;border-radius:8px" loading="lazy">`;
      return `<div class="media-row" style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--line)">
        <input type="checkbox" class="me-check" data-me-check="${esc(it.url)}" aria-label="选择 ${esc(it.name)}">
        ${thumb}
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.name)}</div>
          <div class="hint" style="margin:0;font-size:11px">${esc(info.join(' · '))}</div>
        </div>
        <button class="mini" type="button" data-media-locate="${esc(it.url)}">查看文件</button>
        <button class="mini" type="button" data-media-usage="${esc(it.url)}">归属</button>
        <button class="btn sm danger" type="button" data-media-del="${esc(it.url)}">删除</button>
      </div>`;
    }).join('');
  }
  function trashHtml(){
    const list = listTrash(); const total = list.reduce((s,t)=>s + Number(t.size || 0), 0);
    if(!list.length) return '<p class="empty">回收站是空的</p>';
    return list.map((t,i)=>`<div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--line)">
      <div style="flex:1;min-width:0"><div style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.title || t.name || t.url)}</div>
      <div class="hint" style="margin:0;font-size:11px">${esc(fmtTime(t.deletedAt))} 删除 · ${t.size ? fmtSize(t.size) + ' · ' : ''}${esc(fmtTime(t.expiresAt))} 到期</div></div>
      <button class="btn sm" type="button" data-trash-restore="${esc(t.id)}">恢复</button>
      <button class="btn sm danger" type="button" data-trash-purge="${esc(t.id)}">彻底删除</button>
    </div>`).join('') + `<p class="hint" style="margin:8px 0 0">共 ${list.length} 项${total ? '，可释放 ' + fmtSize(total) : ''}；到期自动清理。</p>`;
  }
  function renderPanel(){
    const sheet = $('#sheet'); if(!sheet) return;
    const tab = panelState.tab;
    const trash = listTrash();
    const title = { all:'媒体管理', trash:'媒体回收站', orphans:'孤立媒体扫描', dupes:'重复媒体识别', missing:'缺失媒体修复', audit:'媒体操作记录' }[tab] || '媒体管理';
    let body = '';
    if(tab === 'all'){
      body = `<div class="row" style="gap:6px;flex-wrap:wrap;margin:0 0 8px">
        <select id="meFilter" aria-label="筛选媒体" style="flex:1;min-width:110px"><option value="all">全部归属</option><option value="image">仅图片</option><option value="video">仅视频</option><option value="dish">菜品</option><option value="diary">日记</option><option value="wall">成果墙</option><option value="draft">草稿</option><option value="custom">自定义文件夹</option></select>
        <select id="meSort" aria-label="媒体排序" style="flex:1;min-width:100px"><option value="name">按名称</option><option value="size">按大小</option><option value="date">按时间</option></select>
        <select id="meDate" aria-label="媒体日期" style="flex:1;min-width:100px"><option value="all">全部时间</option><option value="7">近 7 天</option><option value="30">近 30 天</option></select>
        <button class="btn sm" id="meBatchDel" type="button">批量移入回收站</button>
        <button class="btn sm" id="meBatchMove" type="button">批量移动图片目录</button>
      </div>
      <div id="mediaMgrList" style="max-height:45vh;overflow:auto;margin:8px 0">${mediaListHtml()}</div>
      <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn sm" id="meRefresh" type="button">刷新</button><button class="btn sm" id="meBigFiles" type="button">大文件 Top 10</button><button class="btn sm" id="meExport" type="button">导出媒体清单</button><button class="btn sm" id="meUsageHelp" type="button">查看说明</button></div>`;
    }else if(tab === 'trash'){
      body = `<p class="hint" style="margin:0 0 8px">删除的媒体、菜品、日记和草稿会先进入回收站；保留期内可恢复，到期自动清理。仍被其他位置引用的文件不会物理删除。</p><div id="mediaMgrList" style="max-height:45vh;overflow:auto">${trashHtml()}</div>
      <div class="row" style="gap:6px;margin-top:8px"><button class="btn sm danger" id="meEmptyTrash" type="button">清空回收站</button><select id="meTrashDays" style="flex:1"><option value="7">保留 7 天</option><option value="30">保留 30 天</option></select></div>`;
    }else if(tab === 'orphans'){
      const r = panelState.orphanResult;
      body = `<div class="row" style="margin:0 0 8px"><button class="btn sm primary" id="meScanOrphans" type="button">开始扫描</button><button class="btn sm" id="meCleanOrphans" type="button">一键清理</button><button class="btn sm" id="meExportOrphans" type="button">导出报告</button></div>
        ${r ? (r.supported ? (r.files.length ? `<p class="hint">发现 ${r.files.length} 个孤立媒体，共 ${fmtSize(r.totalBytes)}</p><div id="mediaMgrList" style="max-height:42vh;overflow:auto">${r.files.map(f=>`<div style="display:flex;gap:8px;padding:6px 0;border-bottom:1px solid var(--line)"><span style="flex:1;font-size:12px;word-break:break-all">${esc(f.name)}<br><span class="hint" style="font-size:11px">${esc(f.type)} · ${fmtSize(f.size)} · ${esc(fmtTime(f.mtime))}</span></span></div>`).join('')}</div>` : '<p class="empty">没有发现孤立媒体</p>') : `<p class="empty">${esc(r.message || '当前平台不支持磁盘枚举')}</p>`) : '<p class="hint">对比媒体目录实际文件与菜品/日记/成果墙/草稿引用，找出无人使用的图片和视频。</p>'}`;
    }else if(tab === 'dupes'){
      const gs = panelState.dupes;
      body = `<div class="row" style="margin:0 0 8px"><button class="btn sm primary" id="meScanDupes" type="button">扫描重复媒体</button></div>${gs == null ? '<p class="hint">按文件 SHA-256 查找重复图片/视频；合并时保留分辨率更高/第一项并移除其他引用。</p>' : (gs.length ? gs.map((g,gi)=>`<div style="padding:8px 0;border-bottom:1px solid var(--line)"><div style="font-size:12px;font-weight:600">重复组 ${gi+1} · ${fmtSize(g.size)} · ${g.items.length} 个</div>${g.items.map((it,ii)=>`<div style="display:flex;gap:6px;align-items:center;padding:4px 0"><span style="flex:1;font-size:11px;word-break:break-all">${esc(it.name)}${ii===0?'（建议保留）':''}</span></div>`).join('')}<button class="btn sm" type="button" data-dupe-merge="${gi}">合并到第一项</button></div>`).join('') : '<p class="empty">没有发现重复媒体</p>')}`;
    }else if(tab === 'missing'){
      const r = panelState.missing;
      body = `<div class="row" style="margin:0 0 8px"><button class="btn sm primary" id="meScanMissing" type="button">检查缺失文件</button></div>${r ? (r.missing.length ? r.missing.map((m,i)=>`<div style="display:flex;align-items:center;gap:6px;padding:8px 0;border-bottom:1px solid var(--line)"><div style="flex:1;min-width:0"><div style="font-size:12px;word-break:break-all">${esc(m.url)}</div><div class="hint" style="margin:0;font-size:11px">${esc(m.label || '')}</div></div><button class="btn sm" type="button" data-missing-repair="${i}" data-action="placeholder">占位图</button><button class="btn sm danger" type="button" data-missing-repair="${i}" data-action="remove">移除引用</button></div>`).join('') : '<p class="empty">所有引用的媒体文件都存在</p>') : '<p class="hint">检查引用存在但磁盘文件缺失的图片/视频（浏览器环境用 HEAD 探测）。</p>'}`;
    }else if(tab === 'audit'){
      const logs = listAudit();
      body = `<div class="row" style="margin:0 0 8px"><button class="btn sm" id="meExportAudit" type="button">导出记录</button><button class="btn sm danger" id="meClearAudit" type="button">清空记录</button></div>${logs.length ? `<div style="max-height:50vh;overflow:auto">${logs.map(l=>`<div style="padding:6px 0;border-bottom:1px solid var(--line)"><div style="font-size:12px">${esc(l.action)} · ${esc(l.detail)}</div><div class="hint" style="margin:0;font-size:11px">${esc(fmtTime(l.at))}</div></div>`).join('')}</div>` : '<p class="empty">暂无操作记录</p>'}`;
    }
    let summary = tab === 'trash' ? `回收站 ${trash.length} 项` : '';
    if(tab === 'all'){
      const all = rawItems(); const mm = getMetaMap(); const by = { dish:0, diary:0, wall:0, draft:0 };
      all.forEach(it=>{ const sz = Number((mm[norm(it.url)] || {}).size) || 0; const oo = it.owners || []; if(oo.includes('dish')) by.dish += sz; if(oo.some(o=>o === 'diary' || o === 'diary-draft')) by.diary += sz; if(oo.includes('wall')) by.wall += sz; if(oo.includes('draft')) by.draft += sz; });
      summary = `共 ${all.length} 个媒体文件（图片 ${all.filter(x=>x.type === 'image').length}，视频 ${all.filter(x=>x.type === 'video').length}）· 菜品 ${fmtSize(by.dish)} · 日记 ${fmtSize(by.diary)} · 成果墙 ${fmtSize(by.wall)} · 草稿 ${fmtSize(by.draft)}`;
    }
    sheet.innerHTML = `<h3>${esc(title)}</h3>
      <div class="row" style="gap:4px;flex-wrap:wrap;margin:0 0 8px">${tabBtn('all','全部媒体')}${tabBtn('trash','回收站(' + trash.length + ')')}${tabBtn('orphans','孤立媒体')}${tabBtn('dupes','重复媒体')}${tabBtn('missing','缺失修复')}${tabBtn('audit','操作记录')}</div>
      ${summary ? `<div class="backup-info" id="mediaMgrSummary">${esc(summary)}</div>` : ''}
      ${body}
      <div class="actions"><button class="btn" id="mediaMgrClose" type="button">关闭</button></div>`;
    bindPanel();
  }
  function rawItems(){
    const customAll = (hubCache.custom || []).filter(x=>managed(x.url));
    const customByKey = new Map(customAll.map(x=>[mediaRefKey(x.url), x]));
    const base = lib().listMedia().filter(it=>managed(it.url)).map(it=>{
      const src = isCustomMediaUrl(it.url) ? customByKey.get(mediaRefKey(it.url)) : null;
      const merged = src ? Object.assign({}, it, { url:src.url, name:src.name || it.name, size:Number(src.size) || it.size || 0, mtime:Number(src.mtime) || it.mtime || 0,
        source:'custom', folderKind:src.folderKind || it.folderKind || '', folder:src.folder || it.folder || '', label:src.label || it.label,
        owners:Array.from(new Set([].concat(it.owners || [], ['custom']))) }) : it;
      return Object.assign({}, merged, { meta:getMeta(merged.url) || {} });
    });
    const trash = trashUrlSet(); const have = new Set(base.map(x=>mediaRefKey(x.url)));
    const custom = customAll.filter(x=>!trash.has(mediaRefKey(x.url)) && !have.has(mediaRefKey(x.url))).map(x=>Object.assign({}, x, {
      meta:Object.assign({ size:x.size, mtime:x.mtime }, getMeta(x.url) || {})
    }));
    return base.concat(custom);
  }
  function bindPanel(){
    $$('[data-me-tab]').forEach(b=>b.onclick = ()=>{ panelState.tab = b.dataset.meTab; renderPanel(); });
    const close = $('#mediaMgrClose'); if(close) close.onclick = ()=> window.closeModal();
    // all tab
    const f = $('#meFilter'); if(f){ f.value = panelState.filter; f.onchange = ()=>{ panelState.filter = f.value; renderPanel(); }; }
    const s = $('#meSort'); if(s){ s.value = panelState.sort; s.onchange = ()=>{ panelState.sort = s.value; renderPanel(); }; }
    const dt = $('#meDate'); if(dt){ dt.value = panelState.date; dt.onchange = ()=>{ panelState.date = dt.value; renderPanel(); }; }
    const refresh = $('#meRefresh'); if(refresh) refresh.onclick = ()=> renderPanel();
    const exportList = $('#meExport'); if(exportList) exportList.onclick = ()=>{ const ok = exportReport('media-inventory-' + Date.now() + '.json', { exportedAt:Date.now(), items:lib().listMedia(), trash:listTrash(), meta:getMetaMap() }); toast(ok ? '媒体清单已导出' : '导出失败'); };
    const usageHelp = $('#meUsageHelp'); if(usageHelp) usageHelp.onclick = ()=> toast('点击每项的「归属」查看引用位置并跳转');
    const bigFiles = $('#meBigFiles'); if(bigFiles) bigFiles.onclick = ()=>{
      const top = rawItems().slice().sort((a,b)=>Number((b.meta || {}).size || b.size || 0) - Number((a.meta || {}).size || a.size || 0)).slice(0, 10);
      const html = `<h3>大文件 Top 10</h3>${top.length ? top.map(it=>`<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line)"><span style="flex:1;min-width:0;font-size:12px;word-break:break-all">${esc(it.name)}<br><span class="hint" style="font-size:11px">${esc(fmtSize(Number((it.meta || {}).size || it.size || 0)))} · ${esc(it.type === 'video' ? '视频' : '图片')}</span></span><button class="mini" type="button" data-big-locate="${esc(it.url)}">查看文件</button></div>`).join('') : '<p class="empty">暂无媒体文件</p>'}<div class="actions"><button class="btn" type="button" onclick="closeModal()">关闭</button></div>`;
      window.openModal(html);
      $$('[data-big-locate]').forEach(b=>{ b.onclick = ()=>{ if(window.MenuStorageFiles && MenuStorageFiles.locateUrl) MenuStorageFiles.locateUrl(b.dataset.bigLocate, '大文件'); else toast('当前环境不支持文件定位'); }; });
    };
    const itemsNow = rawItems();
    const findItem = (url)=> itemsNow.find(x=>norm(x.url) === norm(url));
    $$('#mediaMgrList [data-media-del]').forEach(btn=>btn.onclick = async()=>{
      const it = findItem(btn.dataset.mediaDel); if(!it) return;
      let ok = true; if(typeof confirmDanger === 'function') ok = await confirmDanger('移入回收站', `将「${it.name}」移入回收站，保留 ${trashDays()} 天，可恢复；关联引用会移除。确定继续？`, '移入回收站');
      if(!ok) return;
      moveToTrash([it.url], { name:it.name, size:(it.meta || {}).size || it.size || 0 });
      toast('已移入回收站'); renderPanel();
    });
    $$('#mediaMgrList [data-media-usage]').forEach(btn=>btn.onclick = ()=>{ const it = findItem(btn.dataset.mediaUsage); if(it) openUsageMap(it.url, it); });
    $$('#mediaMgrList [data-media-locate]').forEach(btn=>btn.onclick = ()=>{ if(window.MenuStorageFiles && MenuStorageFiles.locateUrl) MenuStorageFiles.locateUrl(btn.dataset.mediaLocate, '媒体管理'); else toast('当前环境不支持文件定位'); });
    const batchDel = $('#meBatchDel'); if(batchDel) batchDel.onclick = async()=>{
      const urls = $$('.me-check:checked').map(x=>x.dataset.meCheck);
      if(!urls.length){ toast('请先勾选媒体'); return; }
      let ok = true; if(typeof confirmDanger === 'function') ok = await confirmDanger('批量移入回收站', `将 ${urls.length} 个媒体移入回收站并移除关联引用，确定继续？`, '移入回收站');
      if(!ok) return; moveToTrash(urls); toast('已移入回收站 ' + urls.length + ' 个'); renderPanel();
    };
    const batchMove = $('#meBatchMove'); if(batchMove) batchMove.onclick = async()=>{
      const urls = $$('.me-check:checked').map(x=>x.dataset.meCheck).filter(u=>kindOf(u) === 'image');
      if(!urls.length){ toast('请先勾选图片（视频暂不支持移动目录）'); return; }
      const folder = window.prompt('输入目标文件夹名（留空表示根目录）', '');
      if(folder === null) return;
      let moved = 0;
      if(window.AndroidBridge && typeof AndroidBridge.moveImage === 'function'){
        urls.forEach(url=>{ try{ const raw = AndroidBridge.moveImage(url, folder || ''); const r = raw ? JSON.parse(raw) : null; if(r && r.ok && r.url){ if(replaceAllRefs(url, r.url)) moved++; } }catch(_){ reportMenuError('media-extras', _); } });
      }
      audit('move', '批量移动图片 ' + moved + ' 个到 ' + (folder || '根目录'));
      toast(moved ? '已移动并更新引用 ' + moved + ' 个' : '当前平台不支持或移动失败');
      renderPanel();
    };
    // trash tab
    $$('[data-trash-restore]').forEach(b=>b.onclick = ()=>{ if(restoreTrash(b.dataset.trashRestore)){ toast('已恢复'); renderPanel(); } });
    $$('[data-trash-purge]').forEach(b=>b.onclick = async()=>{ let ok = true; if(typeof confirmDanger === 'function') ok = await confirmDanger('彻底删除', '彻底删除后文件将无法恢复，确定继续？', '彻底删除'); if(!ok) return; purgeTrash(b.dataset.trashPurge); toast('已彻底删除'); renderPanel(); });
    const empty = $('#meEmptyTrash'); if(empty) empty.onclick = async()=>{ let ok = true; if(typeof confirmDanger === 'function') ok = await confirmDanger('清空回收站', '将彻底删除回收站内所有文件与记录，确定继续？', '清空'); if(!ok) return; const n = emptyTrash(); toast('已清空 ' + n + ' 项'); renderPanel(); };
    const days = $('#meTrashDays'); if(days){ days.value = String(trashDays()); days.onchange = ()=>{ if(window.appCfg){ appCfg.mediaTrashDays = Number(days.value) || 30; if(typeof saveCfg === 'function') saveCfg(); } toast('回收站保留时间已设为 ' + days.value + ' 天'); }; }
    // orphans
    const so = $('#meScanOrphans'); if(so) so.onclick = async()=>{ so.disabled = true; so.textContent = '扫描中…'; panelState.orphanResult = await scanOrphans(); renderPanel(); };
    const co = $('#meCleanOrphans'); if(co) co.onclick = async()=>{ const r = panelState.orphanResult; if(!r || !r.supported || !r.files.length){ toast('没有可清理的孤立媒体'); return; } let ok = true; if(typeof confirmDanger === 'function') ok = await confirmDanger('清理孤立媒体', `将删除 ${r.files.length} 个无引用媒体，共 ${fmtSize(r.totalBytes)}，确定继续？`, '清理'); if(!ok) return; const res = await cleanupOrphans(r.files); toast('已清理 ' + res.deleted + ' 个 / ' + fmtSize(res.bytes)); panelState.orphanResult = await scanOrphans(); renderPanel(); };
    const eo = $('#meExportOrphans'); if(eo) eo.onclick = ()=>{ if(!panelState.orphanResult){ toast('请先扫描'); return; } exportReport('orphan-media-' + Date.now() + '.json', panelState.orphanResult); toast('孤立媒体报告已导出'); };
    // dupes
    const sd = $('#meScanDupes'); if(sd) sd.onclick = async()=>{ sd.disabled = true; sd.textContent = '扫描中…'; panelState.dupes = await findDuplicates(); renderPanel(); };
    $$('[data-dupe-merge]').forEach(b=>b.onclick = async()=>{ const g = panelState.dupes && panelState.dupes[Number(b.dataset.dupeMerge)]; if(!g) return; const keep = g.items[0].url, dups = g.items.slice(1).map(x=>x.url); let ok = true; if(typeof confirmDanger === 'function') ok = await confirmDanger('合并重复媒体', `保留「${g.items[0].name}」并移除另外 ${dups.length} 个重复引用，确定继续？`, '合并'); if(!ok) return; const r = mergeDuplicates(keep, dups); toast('已合并 ' + r.removed + ' 个重复项'); panelState.dupes = await findDuplicates(); renderPanel(); });
    // missing
    const sm = $('#meScanMissing'); if(sm) sm.onclick = async()=>{ sm.disabled = true; sm.textContent = '检查中…'; panelState.missing = await scanMissing(); renderPanel(); };
    $$('[data-missing-repair]').forEach(b=>b.onclick = ()=>{ const m = panelState.missing && panelState.missing.missing[Number(b.dataset.missingRepair)]; if(!m) return; const res = repairMissing(m.url, b.dataset.action); toast(res.ok ? (b.dataset.action === 'placeholder' ? '已替换为占位图' : '已移除失效引用') : '未找到引用'); renderPanel(); });
    const ea = $('#meExportAudit'); if(ea) ea.onclick = ()=>{ exportReport('media-audit-' + Date.now() + '.json', listAudit()); toast('操作记录已导出'); };
    const ca = $('#meClearAudit'); if(ca) ca.onclick = ()=>{ clearAudit(); toast('记录已清空'); renderPanel(); };
  }
  function openPanel(tab){
    panelState.tab = tab || 'all'; if(!$('#modal')) return;
    window.openModal(''); renderPanel();
    refreshCustomCache().then(()=>{ if($('#mediaMgrList') && panelState.tab === 'all') renderPanel(); }).catch(()=>{});
  }

  function bindUi(){
    cleanupExpiredTrash(true);
    updateHomeTrashBadge(listTrash());
    const homeTrash = $('#homeTrashBtn');
    if(homeTrash) homeTrash.onclick = ()=> openPanel('trash');
    const openBtn = $('#mediaManagerOpen');
    if(openBtn) openBtn.onclick = ()=> openPanel('all');
    const refreshBtn = $('#mediaManagerRefresh');
    if(refreshBtn) refreshBtn.onclick = ()=>{ if(lib() && lib().renderSummary) lib().renderSummary(); toast('媒体统计已刷新'); };
    const dhCenter = $('#dataMediaOpenCenter');
    if(dhCenter) dhCenter.onclick = ()=> openPanel('all');
    const dhRefresh = $('#dataMediaRefresh');
    if(dhRefresh) dhRefresh.onclick = ()=>{ renderDataHub(); toast('统计已刷新'); };
    $$('#dataMediaHubTabs [data-datahub-tab]').forEach(b=>{ b.onclick = ()=>{ hubState.tab = b.dataset.datahubTab || 'video'; renderDataHub(); }; });
    const dhAll = $('#dataHubSelectAll');
    if(dhAll) dhAll.onchange = ()=>{ $$('#dataMediaList .dh-check').forEach(c=>{ c.checked = dhAll.checked; }); updateHubSelectionHint(); };
    const dhBatch = $('#dataHubBatchDel');
    if(dhBatch) dhBatch.onclick = ()=>{ const keys = $$('#dataMediaList .dh-check:checked').map(c=>{ const e = hubCache.items[Number(c.dataset.dhIndex)]; return e && e.key; }).filter(Boolean); deleteHubByKeys(keys, hubState.tab); };
    renderDataHub();
    const preset = $('#compressPreset');
    if(preset){
      preset.value = (window.appCfg && appCfg.compressPreset) || 'balance';
      preset.onchange = ()=>{ if(window.appCfg){ appCfg.compressPreset = preset.value; if(typeof saveCfg === 'function') saveCfg(); } toast('压缩预设：' + preset.options[preset.selectedIndex].textContent); };
    }
    const wifi = $('#cfgWifiOnlyCompress');
    if(wifi){ wifi.checked = !!(window.appCfg && appCfg.wifiOnlyCompress); wifi.onchange = ()=>{ if(window.appCfg){ appCfg.wifiOnlyCompress = wifi.checked; if(typeof saveCfg === 'function') saveCfg(); } }; }
    const lowb = $('#cfgLowBatteryPause');
    if(lowb){ lowb.checked = !!(window.appCfg && appCfg.lowBatteryPauseCompress); lowb.onchange = ()=>{ if(window.appCfg){ appCfg.lowBatteryPauseCompress = lowb.checked; if(typeof saveCfg === 'function') saveCfg(); } }; }
    const pvFile = $('#compressPreviewFile');
    if(pvFile) pvFile.onchange = async()=>{
      const f = pvFile.files && pvFile.files[0]; if(!f) return;
      const box = $('#compressPreviewResult'); if(box) box.textContent = '正在计算压缩预览…';
      try{ pvFile.value = ''; const r = await previewCompression(f); if(box) box.textContent = `原 ${fmtSize(r.originalSize)} → ${fmtSize(r.afterSize)}，预计节省 ${r.savedPercent}%（${fmtSize(r.savedBytes)}），${r.width}×${r.height}${r.skipped ? '，已低于目标分辨率直接跳过' : ''}${r.duration ? '，视频 ' + Math.round(r.duration) + ' 秒' : ''}`; }
      catch(e){ if(box) box.textContent = '预览失败：' + ((e && e.message) || e); }
    };
    onQueue(()=>{});
    // 启动体检（延迟，不阻塞首屏）
    setTimeout(()=>{ try{
      const expired = cleanupExpiredTrash(true);
      if(expired) audit('expire', '启动清理过期媒体 ' + expired + ' 项');
      scanMissing().then(r=>{ if(r && r.missing && r.missing.length){ audit('missing', '启动体检发现缺失媒体 ' + r.missing.length + ' 个'); if(window.appCfg && appCfg.mediaHealthNotice !== false) toast('发现 ' + r.missing.length + ' 个媒体引用缺失，可在媒体管理→缺失修复处理'); } }).catch(()=>{});
    }catch(_){ reportMenuError('media-extras', _); } }, 3500);
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindUi, { once:true });
  else bindUi();

  window.MenuMediaExtras = {
    version: VERSION, TRASH_KEY, AUDIT_KEY, META_KEY,
    audit, listAudit, clearAudit, getAudit:listAudit,
    getMeta, recordMeta, listMeta:getMetaMap,
    usageOf, jumpToRef, openUsageMap, replaceAllRefs,
    moveToTrash, trashDish, trashDiary, trashWall, trashDraft,
    listTrash, restoreTrash, purgeTrash, emptyTrash, cleanupExpiredTrash,
    listDiskFiles, scanOrphans, cleanupOrphans, scanMissing, repairMissing,
    findDuplicates, mergeDuplicates, hashUrl,
    enqueueCompression, runCompressionTask, cancelTask, retryTask, clearQueue, previewCompression, onQueue, queue,
    refreshPages, exportReport, openPanel, renderPanel, renderQueueUI,
    renderDataHub, openDataHubItem, deleteHubByKeys, hubState,
    remainingRefs, remainingAfterDish, remainingAfterDiary, remainingText, usageDeleteText
  };
})();
