/* Menu App v3.158 — 统一媒体管理与图片/视频上传压缩
   职责：
   1. 汇总菜品/步骤/日记/成果墙/草稿中的图片与视频引用；
   2. 删除菜品、日记、草稿或媒体管理项时，仅删除不再被任何位置引用的应用内媒体文件；
   3. 提供统一媒体管理弹窗（查看归属、删除引用与磁盘文件）；
   4. 上传图片按 1080P（横屏 1920×1080 / 竖屏 1080×1920）压缩，上传视频尝试按 720P（1280×720）压缩。 */
(function(){
  'use strict';
  const VERSION = '3.178';
  const DRAFTS_KEY = 'menu-drafts-v1';
  const IMAGE_MAX_WIDTH = 1920;
  const IMAGE_MAX_HEIGHT = 1080;
  const VIDEO_MAX_WIDTH = 1280;
  const VIDEO_MAX_HEIGHT = 720;
  const COMPRESSION_PRESETS = {
    saver: { imageW:1280, imageH:720, videoW:854, videoH:480, quality:0.78, bitrate:1200000, label:'省空间' },
    balance: { imageW:1920, imageH:1080, videoW:1280, videoH:720, quality:0.86, bitrate:2500000, label:'均衡' },
    quality: { imageW:2560, imageH:1440, videoW:1920, videoH:1080, quality:0.94, bitrate:4500000, label:'高画质' }
  };
  function resolvePreset(options){
    const opts = options || {};
    const name = opts.preset || (window.appCfg && appCfg.compressPreset) || 'balance';
    const p = COMPRESSION_PRESETS[name] || COMPRESSION_PRESETS.balance;
    return {
      name: COMPRESSION_PRESETS[name] ? name : 'balance',
      imageW: opts.width || opts.maxWidth || p.imageW,
      imageH: opts.height || opts.maxHeight || p.imageH,
      videoW: opts.width || opts.maxWidth || p.videoW,
      videoH: opts.height || opts.maxHeight || p.videoH,
      quality: Number(opts.quality) || p.quality,
      bitrate: Number(opts.bitrate) || p.bitrate
    };
  }
  function shouldDeferByDevice(opts){
    if(opts && opts.force) return '';
    try{
      if(window.appCfg && appCfg.wifiOnlyCompress && navigator.connection){
        const t = String(navigator.connection.type || navigator.connection.effectiveType || '');
        if(t && t !== 'wifi' && !/4g|5g/.test(t)) return 'non_wifi';
      }
      if(window.appCfg && appCfg.lowBatteryPauseCompress && navigator.getBattery){
        // 异步电量由任务队列检查；这里只做同步 saveData 提示
        if(navigator.connection && navigator.connection.saveData) return 'save_data';
      }
    }catch(_){ reportMenuError('media-library', _); }
    return '';
  }
  function recordMediaMeta(url, meta){
    try{ if(window.MenuMediaExtras && MenuMediaExtras.recordMeta) MenuMediaExtras.recordMeta(url, meta); }catch(_){ reportMenuError('media-library', _); }
  }
  const $ = (s, r)=> (r || document).querySelector(s);
  const $$ = (s, r)=> Array.from((r || document).querySelectorAll(s));
  const esc = (v)=> (typeof escapeHtml === 'function' ? escapeHtml(v) : String(v == null ? '' : v).replace(/[&<>"']/g, c=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])));
  const toast = (...a)=> (typeof window.toast === 'function' ? window.toast(...a) : null);
  const log = (...a)=> { try{ if(typeof window.log !== 'undefined') window.log.warn(...a); }catch(_){ reportMenuError('media-library', _); } };

  function normalizeUrl(url){
    return String(url || '').trim().replace(/[?&]thumb=1/g, '').replace(/[?&]$/, '');
  }
  function isManagedUrl(url){
    const u = normalizeUrl(url);
    return /\/media\/(images|videos)\//i.test(u) || /\/custom-media\//i.test(u);
  }
  function kindOf(url){
    const u = normalizeUrl(url);
    if(/\/media\/videos\//i.test(u)) return 'video';
    if(/\.(mp4|webm|mov|m4v|mkv)(\?|#|$)/i.test(u)) return 'video';
    return 'image';
  }
  /* 自定义文件夹地址带本机 origin/端口（桌面端每次启动端口可能变化）。
     引用匹配只取 /custom-media/... 路径，避免端口不同导致同一文件被当成两个媒体。 */
  function customMediaPath(url){
    const s = normalizeUrl(url);
    if(!/\/custom-media\//i.test(s)) return '';
    try{
      const u = new URL(s, location.href);
      if(!/^\/custom-media\//i.test(u.pathname || '')) return '';
      return u.pathname;
    }catch(_){
      const m = s.match(/\/custom-media\/[^?#]+/i);
      return m ? m[0] : '';
    }
  }
  function refKey(url){
    const u = normalizeUrl(url);
    if(!u) return '';
    const p = customMediaPath(u);
    return p ? 'custom:' + p : u;
  }
  function addRef(map, url, owner, label, forceType){
    const u = normalizeUrl(url);
    if(!u) return;
    const key = refKey(u);
    if(!map.has(key)) map.set(key, { url:u, type:forceType || kindOf(u), owners:[], label:label || '' });
    else if(label && !map.get(key).label) map.get(key).label = label;
    const item = map.get(key);
    if(owner && !item.owners.includes(owner)) item.owners.push(owner);
  }
  function readGenericDrafts(){
    try{
      const raw = localStorage.getItem(DRAFTS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    }catch(_){ return []; }
  }
  function collectRefs(stateOverride){
    const st = stateOverride || (typeof state !== 'undefined' ? state : {});
    const map = new Map();
    (st.dishes || []).forEach(d=>{
      if(!d) return;
      const label = '菜品：' + (d.name || '未命名');
      (d.images || []).forEach(u=>addRef(map, u, 'dish', label, 'image'));
      (d.stepImages || []).forEach(u=>addRef(map, u, 'dish', label, 'image'));
      if(d.video && d.video.url) addRef(map, d.video.url, 'dish', label, 'video');
    });
    (st.diary || []).forEach(d=>{
      if(!d) return;
      const label = '日记：' + (d.title || d.date || '未命名');
      (d.photos || []).forEach(u=>addRef(map, u, d.draft ? 'diary-draft' : 'diary', label, 'image'));
    });
    (st.wallImages || []).forEach(w=>{
      if(!w || typeof w !== 'object') return;
      addRef(map, w.url, 'wall', '成果墙：' + (w.name || w.caption || '图片'), 'image');
    });
    // 通用草稿（菜品/备忘等）中保留的媒体同样视为“仍在使用”，删除草稿后再按引用释放
    readGenericDrafts().forEach(dr=>{
      if(!dr) return;
      const label = (dr.type === 'dish' ? '菜品草稿：' : dr.type === 'diary' ? '日记草稿：' : '草稿：') + (dr.title || '未命名');
      const media = Array.isArray(dr.media) ? dr.media : [];
      media.forEach(u=>addRef(map, u, 'draft', label));
      try{
        const p = dr.payload || {};
        ['images','stepImages','photos'].forEach(k=>{ if(Array.isArray(p[k])) p[k].forEach(u=>addRef(map, u, 'draft', label)); });
        if(p.video && p.video.url) addRef(map, p.video.url, 'draft', label, 'video');
      }catch(_){ reportMenuError('media-library', _); }
    });
    // 兼容未迁移的旧菜品草稿键
    try{
      const legacy = JSON.parse(localStorage.getItem('menu-dish-draft-v1') || 'null');
      if(legacy){
        (legacy.images || []).forEach(u=>addRef(map, u, 'draft', '菜品草稿（自动保存）'));
        (legacy.stepImages || []).forEach(u=>addRef(map, u, 'draft', '菜品草稿（自动保存）'));
        if(legacy.video && legacy.video.url) addRef(map, legacy.video.url, 'draft', '菜品草稿（自动保存）', 'video');
      }
    }catch(_){ reportMenuError('media-library', _); }
    return map;
  }
  function isReferenced(url, stateOverride){
    return collectRefs(stateOverride).has(refKey(url));
  }
  function deleteFile(url){
    const u = normalizeUrl(url);
    if(!isManagedUrl(u)) return false;
    const type = kindOf(u);
    try{
      if(type === 'video'){
        const pb = window.PlatformBridge;
        if(pb && typeof pb.canDeleteVideo === 'function' && pb.canDeleteVideo()){ pb.deleteVideo(u); return true; }
        if(pb && typeof pb.deleteVideo === 'function'){ pb.deleteVideo(u); return true; }
        if(window.AndroidBridge && typeof AndroidBridge.deleteVideo === 'function'){ AndroidBridge.deleteVideo(u); return true; }
        return false;
      }
      const pb = window.PlatformBridge;
      if(pb && typeof pb.canDeleteImage === 'function' && pb.canDeleteImage()){ pb.deleteImage(u); return true; }
      if(pb && typeof pb.deleteImage === 'function'){ pb.deleteImage(u); return true; }
      if(window.AndroidBridge && typeof AndroidBridge.deleteImage === 'function'){ AndroidBridge.deleteImage(u); return true; }
    }catch(e){ log('删除媒体失败: ' + ((e && e.message) || e)); }
    return false;
  }
  function deleteIfUnreferenced(url, stateOverride){
    const u = normalizeUrl(url);
    if(!u || !isManagedUrl(u)) return false;
    if(isReferenced(u, stateOverride)) return false;
    return deleteFile(u);
  }
  function uniqueMediaFrom(...lists){
    const out = [], seen = new Set();
    lists.forEach(list=>{
      (Array.isArray(list) ? list : []).forEach(item=>{
        let u = '';
        if(typeof item === 'string') u = item;
        else if(item && typeof item === 'object') u = item.url || '';
        u = normalizeUrl(u);
        if(u && isManagedUrl(u) && !seen.has(refKey(u))){ seen.add(refKey(u)); out.push(u); }
      });
    });
    return out;
  }
  function removeFromState(st, url){
    const u = normalizeUrl(url), uk = refKey(u);
    let removed = 0;
    (st.dishes || []).forEach(d=>{
      if(!d) return;
      if(Array.isArray(d.images)){
        const n = d.images.length;
        d.images = d.images.filter(x=>refKey(x) !== uk);
        removed += n - d.images.length;
      }
      if(Array.isArray(d.stepImages)){
        d.stepImages = d.stepImages.map(x=>(refKey(x) === uk ? '' : x));
      }
      if(d.video && refKey(d.video.url) === uk){ d.video = null; removed++; }
    });
    (st.diary || []).forEach(d=>{
      if(d && Array.isArray(d.photos)){
        const n = d.photos.length;
        d.photos = d.photos.filter(x=>refKey(x) !== uk);
        removed += n - d.photos.length;
      }
    });
    if(Array.isArray(st.wallImages)){
      const n = st.wallImages.length;
      st.wallImages = st.wallImages.filter(w=>!w || typeof w !== 'object' || refKey(w.url) !== uk);
      removed += n - st.wallImages.length;
    }
    // 通用草稿里移除该媒体引用，草稿文字仍保留
    try{
      const arr = readGenericDrafts();
      let changed = false;
      arr.forEach(dr=>{
        if(!dr) return;
        const before = (dr.media || []).length;
        dr.media = (dr.media || []).filter(x=>refKey(x) !== uk);
        if(dr.media.length !== before){ removed += before - dr.media.length; changed = true; }
        const p = dr.payload || {};
        ['images','stepImages','photos'].forEach(k=>{
          if(Array.isArray(p[k])) p[k] = p[k].filter(x=>refKey(x) !== uk);
        });
        if(p.video && refKey(p.video.url) === uk) p.video = null;
      });
      if(changed && typeof window.MenuDrafts !== 'undefined') window.MenuDrafts.writeRaw(arr);
    }catch(_){ reportMenuError('media-library', _); }
    return removed;
  }
  function removeMediaEverywhere(url, options){
    const u = normalizeUrl(url);
    if(!u) return { removed:0, deleted:false };
    const removed = removeFromState(state, u);
    if(typeof window.save === 'function'){ try{ window.save('dishes'); window.save('diary'); window.save('wall'); }catch(_){ reportMenuError('media-library', _); } }
    const deleted = (options && options.keepFile) ? false : deleteFile(u);
    return { removed, deleted };
  }
  function listMedia(){
    return Array.from(collectRefs().values()).filter(x=>isManagedUrl(x.url)).map(x=>Object.assign({}, x, {
      name: (x.url.split('/').pop() || '媒体').split('?')[0],
      managed: true
    }));
  }
  function openManager(){
    if(typeof window.openModal !== 'function') return;
    const items = listMedia();
    const rows = items.length ? items.map((it, i)=>`<div class="media-row" style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--line)">
      ${it.type === 'video' ? '<span style="font-size:22px">🎬</span>' : `<img src="${esc(it.url)}" alt="" style="width:44px;height:44px;object-fit:cover;border-radius:8px" loading="lazy">`}
      <div style="flex:1;min-width:0">
        <div style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.name)}</div>
        <div class="hint" style="margin:0;font-size:11px">${it.type === 'video' ? '视频' : '图片'} · ${esc(it.label || it.owners.join('/'))}</div>
      </div>
      <button class="btn sm danger" type="button" data-media-del="${i}">删除</button>
    </div>`).join('') : '<p class="empty">暂无应用内图片或视频文件</p>';
    window.openModal(`<h3>媒体管理</h3>
      <p class="hint" style="margin:0 0 10px">集中查看菜品、日记、成果墙和草稿引用的图片/视频。删除时会同步移除关联引用并删除应用内文件；同一文件仍被其他位置引用时只移除当前引用。</p>
      <div class="backup-info" id="mediaMgrSummary">共 ${items.length} 个媒体文件，其中 ${items.filter(x=>x.type==='video').length} 个视频、${items.filter(x=>x.type==='image').length} 个图片</div>
      <div id="mediaMgrList" style="max-height:52vh;overflow:auto;margin:10px 0">${rows}</div>
      <div class="actions"><button class="btn" id="mediaMgrClose" type="button">关闭</button></div>`);
    const closeBtn = $('#mediaMgrClose'); if(closeBtn) closeBtn.onclick = ()=>window.closeModal();
    $$('#mediaMgrList [data-media-del]').forEach(btn=>btn.onclick = async ()=>{
      const it = items[Number(btn.dataset.mediaDel)];
      if(!it) return;
      let ok = true;
      if(typeof window.confirmDanger === 'function') ok = await window.confirmDanger('删除媒体', `将删除「${it.name}」及其在${it.label || '应用内'}的引用，不可恢复。确定继续？`, '删除');
      if(!ok) return;
      const res = removeMediaEverywhere(it.url);
      toast(res.deleted || res.removed ? '已删除媒体' : '已移除引用（文件可能已不存在）');
      if(typeof window.renderDishes === 'function') window.renderDishes();
      if(typeof window.renderDiaryPage === 'function') window.renderDiaryPage();
      if(typeof window.MenuWall !== 'undefined' && typeof window.MenuWall.renderAchievementWall === 'function') window.MenuWall.renderAchievementWall();
      openManager();
      try{ if(typeof renderStorageBreakdown === 'function') renderStorageBreakdown(); }catch(_){ reportMenuError('media-library', _); }
    });
  }
  function renderSummary(){
    const el = $('#mediaManagerSummary');
    if(!el) return;
    const items = listMedia();
    el.textContent = `当前共管理 ${items.length} 个媒体文件（图片 ${items.filter(x=>x.type==='image').length}，视频 ${items.filter(x=>x.type==='video').length}）。`;
  }

  /* ---------------- 上传压缩 ---------------- */
  function fitBox(w, h, maxW, maxH, allowRotate){
    w = Math.max(1, Number(w) || 1); h = Math.max(1, Number(h) || 1);
    let boxW = maxW, boxH = maxH;
    if(allowRotate && h > w){ boxW = maxH; boxH = maxW; }
    const s = Math.min(1, boxW / w, boxH / h);
    return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)), scale:s };
  }
  function compressImageFile(file, options){
    const opts = options || {};
    const preset = resolvePreset(opts);
    const q = preset.quality;
    const maxW = preset.imageW, maxH = preset.imageH;
    const defer = shouldDeferByDevice(opts);
    return new Promise((resolve, reject)=>{
      const reader = new FileReader();
      reader.onerror = ()=>reject(new Error('图片读取失败'));
      reader.onload = ()=>{
        const originalData = String(reader.result || '');
        const img = new Image();
        img.onerror = ()=>reject(new Error('图片解析失败'));
        img.onload = ()=>{
          try{
            const ow = img.naturalWidth || img.width, oh = img.naturalHeight || img.height;
            const fit = fitBox(ow, oh, maxW, maxH, true);
            if(defer || (fit.scale >= 1 && opts.reencodeSmall !== true)){
              resolve({ dataUrl:originalData, width:ow, height:oh, originalWidth:ow, originalHeight:oh, compressed:false, skipped:true, reason:defer || 'below_target', preset:preset.name, size:file.size, originalSize:file.size, savedBytes:0 });
              return;
            }
            const c = document.createElement('canvas');
            c.width = fit.width; c.height = fit.height;
            const g = c.getContext('2d');
            g.drawImage(img, 0, 0, fit.width, fit.height);
            const out = c.toDataURL('image/jpeg', q);
            const size = Math.round(out.length * 0.75);
            resolve({ dataUrl:out, width:fit.width, height:fit.height, originalWidth:ow, originalHeight:oh, compressed:true, skipped:false, preset:preset.name, size, originalSize:file.size, savedBytes:Math.max(0, file.size - size) });
          }catch(e){ reject(e); }
        };
        img.src = originalData;
      };
      reader.readAsDataURL(file);
    });
  }
  function pickVideoMime(){
    try{
      if(typeof MediaRecorder === 'undefined') return '';
      const cands = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
      for(const m of cands){ if(MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) return m; }
    }catch(_){ reportMenuError('media-library', _); }
    return '';
  }
  function compressVideoFile(file, options){
    const opts = options || {};
    const preset = resolvePreset(opts);
    const timeoutMs = Number(opts.timeoutMs) || 45000;
    const defer = shouldDeferByDevice(opts);
    return new Promise((resolve)=>{
      const fallback = (reason)=>{
        const reader = new FileReader();
        reader.onload = ()=>resolve({ dataUrl:String(reader.result || ''), width:0, height:0, compressed:false, mime:file.type || 'video/mp4', reason:reason || 'fallback' });
        reader.onerror = ()=>resolve({ dataUrl:'', width:0, height:0, compressed:false, reason:'read_failed' });
        reader.readAsDataURL(file);
      };
      let settled = false;
      const done = (val)=>{ if(settled) return; settled = true; clearTimeout(timer); resolve(val); };
      const timer = setTimeout(()=>done({ dataUrl:'', width:0, height:0, compressed:false, reason:'timeout' }), timeoutMs);
      if(typeof document === 'undefined' || typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function'){
        fallback('unsupported');
        return;
      }
      if(defer){ fallback(defer); return; }
      const mime = pickVideoMime();
      if(!mime){ fallback('no_mime'); return; }
      const srcUrl = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.muted = true; video.playsInline = true; video.preload = 'auto'; video.src = srcUrl;
      let recorder = null, canvas = null, raf = 0, audioCtx = null;
      const cleanup = ()=>{
        try{ if(raf) cancelAnimationFrame(raf); }catch(_){ reportMenuError('media-library', _); }
        try{ if(recorder && recorder.state !== 'inactive') recorder.stop(); }catch(_){ reportMenuError('media-library', _); }
        try{ if(audioCtx) audioCtx.close(); }catch(_){ reportMenuError('media-library', _); }
        try{ video.pause(); }catch(_){ reportMenuError('media-library', _); }
        try{ URL.revokeObjectURL(srcUrl); }catch(_){ reportMenuError('media-library', _); }
      };
      const fail = (reason)=>{ cleanup(); fallback(reason); };
      video.onerror = ()=>fail('decode');
      video.onloadedmetadata = ()=>{
        const fit = fitBox(video.videoWidth || 1, video.videoHeight || 1, preset.videoW, preset.videoH, true);
        const originalWidth = video.videoWidth || 0, originalHeight = video.videoHeight || 0, duration = Number(video.duration) || 0;
        canvas = document.createElement('canvas');
        canvas.width = fit.width; canvas.height = fit.height;
        const g = canvas.getContext('2d');
        let stream;
        try{ stream = canvas.captureStream(24); }catch(_){ fail('capture'); return; }
        // 尽量保留原视频音轨；不支持时静音压缩，保证体积下降
        try{
          const AC = window.AudioContext || window.webkitAudioContext;
          if(AC && video.captureStream){
            const vs = video.captureStream();
            const at = vs.getAudioTracks && vs.getAudioTracks()[0];
            if(at){
              audioCtx = new AC();
              const dest = audioCtx.createMediaStreamDestination();
              const srcNode = audioCtx.createMediaStreamSource(vs);
              srcNode.connect(dest);
              const track = dest.stream.getAudioTracks()[0];
              if(track) stream.addTrack(track);
            }
          }
        }catch(_){ reportMenuError('media-library', _); }
        try{
          recorder = new MediaRecorder(stream, { mimeType:mime, videoBitsPerSecond: preset.bitrate });
        }catch(e){ fail('recorder'); return; }
        const chunks = [];
        recorder.ondataavailable = e=>{ if(e.data && e.data.size) chunks.push(e.data); };
        recorder.onerror = ()=>fail('recorder_error');
        recorder.onstop = ()=>{
          try{ if(raf) cancelAnimationFrame(raf); }catch(_){ reportMenuError('media-library', _); }
          try{ if(audioCtx) audioCtx.close(); }catch(_){ reportMenuError('media-library', _); }
          try{ URL.revokeObjectURL(srcUrl); }catch(_){ reportMenuError('media-library', _); }
          if(settled) return;
          if(!chunks.length){ fallback('empty'); return; }
          const blob = new Blob(chunks, { type:mime.split(';')[0] });
          let poster = '';
          try{ if(canvas){ const pc = document.createElement('canvas'); const pw = 320; const ph = Math.max(1, Math.round(canvas.height * pw / Math.max(1, canvas.width))); pc.width = pw; pc.height = ph; pc.getContext('2d').drawImage(canvas, 0, 0, pw, ph); poster = pc.toDataURL('image/jpeg', 0.62); } }catch(_){ reportMenuError('media-library', _); }
          if(blob.size >= file.size * 0.98 && fit.scale >= 1){
            // 压缩后未变小且原视频已低于目标分辨率：保留原文件
            fallback('not_smaller'); return;
          }
          const reader = new FileReader();
          reader.onload = ()=>done({ dataUrl:String(reader.result || ''), width:fit.width, height:fit.height, originalWidth, originalHeight, duration, poster, compressed:true, mime:blob.type, size:blob.size, originalSize:file.size, savedBytes:Math.max(0, file.size - blob.size), preset:preset.name });
          reader.onerror = ()=>done({ dataUrl:'', width:fit.width, height:fit.height, compressed:false, reason:'read_failed' });
          reader.readAsDataURL(blob);
        };
        const draw = ()=>{
          if(settled || !canvas) return;
          try{ g.drawImage(video, 0, 0, canvas.width, canvas.height); }catch(_){ reportMenuError('media-library', _); }
          raf = requestAnimationFrame(draw);
        };
        video.play().then(()=>{
          try{ recorder.start(250); }catch(e){ fail('start'); return; }
          draw();
        }).catch(()=>fail('play'));
      };
    });
  }

  function bindUi(){
    const openBtn = $('#mediaManagerOpen');
    if(openBtn) openBtn.onclick = ()=> (window.MenuMediaExtras && MenuMediaExtras.openPanel ? MenuMediaExtras.openPanel('all') : openManager());
    const refreshBtn = $('#mediaManagerRefresh');
    if(refreshBtn) refreshBtn.onclick = ()=>{ renderSummary(); toast('媒体统计已刷新'); };
    renderSummary();
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindUi, { once:true });
  else bindUi();

  window.MenuMediaLibrary = {
    version: VERSION,
    IMAGE_MAX_WIDTH, IMAGE_MAX_HEIGHT, VIDEO_MAX_WIDTH, VIDEO_MAX_HEIGHT, COMPRESSION_PRESETS, resolvePreset,
    normalizeUrl, isManagedUrl, kindOf, customMediaPath, refKey, collectRefs, isReferenced, deleteFile, deleteIfUnreferenced,
    uniqueMediaFrom, removeMediaEverywhere, listMedia, openManager, renderSummary,
    fitBox, compressImageFile, compressVideoFile
  };
})();
