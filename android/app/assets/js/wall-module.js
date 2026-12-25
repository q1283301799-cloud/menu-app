function wallThumbUrl(url){
  url = String(url || '');
  if(!/\/media\//.test(url) || /[?&]thumb=1/.test(url)) return url;
  return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'thumb=1';
}
/* Menu App v3.135 — 菜品成果展示墙模块（Stage 3 从 menu-modules.js 拆出）
   对外：window.MenuWall + 兼容旧全局 mmRenderWall / mmUpdateWallDirInfo / mmWallPhoto。
   平台能力：成果墙专用选图经 PlatformBridge；旧版回退选图经 MenuMedia；照片保存经 MenuMedia。 */
(function(){
  'use strict';
  const VERSION = '3.160';
  const $ = (sel, root)=> (root || document).querySelector(sel);
  const esc = (v)=> (typeof escapeHtml === 'function' ? escapeHtml(v) : String(v == null ? '' : v).replace(/[&<>"']/g, c=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])));
  const today = ()=> (window.TimeUtil && TimeUtil.today) ? TimeUtil.today() : (typeof localDateStr === 'function' ? localDateStr() : new Date().toISOString().slice(0,10));
  const uidSafe = ()=> (typeof uid === 'function' ? uid() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2,7));
  const openModal = (...args)=> window.openModal(...args);
  const closeModal = (...args)=> window.closeModal(...args);
  const toast = (...args)=> window.toast(...args);
  const save = (...args)=> window.save(...args);
  const confirmDanger = (...args)=> window.confirmDanger(...args);
  const compressImage = (...args)=> window.compressImage(...args);
  const safeDeleteImage = (...args)=> window.safeDeleteImage(...args);

  /* ---------------- v3.113 菜品成果展示墙 ---------------- */
  function ensureDiaryState(){
    if(window.MenuDiary && typeof MenuDiary.ensureDiaryState === 'function') return MenuDiary.ensureDiaryState();
  }
  function renderDiaryPage(){
    if(window.MenuDiary && typeof MenuDiary.renderDiaryPage === 'function') return MenuDiary.renderDiaryPage();
  }
  function saveWallPhotoData(dataUrl){
    return window.MenuMedia.saveWallPhotoData(dataUrl);
  }
  function collectAchievementItems(){
    ensureDiaryState();
    const out = [], seen = new Set();
    const push = (item)=>{ if(!item || !item.url || seen.has(item.url)) return; seen.add(item.url); out.push(item); };
    state.wallImages.forEach((w, i)=>{
      const obj = typeof w === 'string' ? { id:'', url:w, name:'菜品成果', caption:'', date:'', dishId:'', dishName:'' } : w;
      push({ id:obj.id || '', url:obj.url, name:obj.name || '菜品成果', type:'upload', caption:obj.caption || '', date:obj.date || '', dishId:obj.dishId || '', dishName:obj.dishName || '' });
    });
    (state.diary || []).forEach(d=>(d.photos || []).forEach((u, i)=>push({ id:d.id, url:u, name:(d.title || d.dishName || '烹饪') + ' 成品 ' + (i + 1), type:'diary', caption:d.content || '', date:d.date || '', dishId:d.dishId || '', dishName:d.dishName || '' })));
    (state.dishes || []).forEach(d=>(d.images || []).forEach((u, i)=>push({ id:d.id, url:u, name:(d.name || '菜品') + ' 图片 ' + (i + 1), type:'dish', caption:'', date:'', dishId:d.id, dishName:d.name || '' })));
    (state.dishes || []).forEach(d=>(d.stepImages || []).forEach((u, i)=>{ if(u) push({ id:d.id, url:u, name:(d.name || '菜品') + ' 步骤 ' + (i + 1) + ' 配图', type:'dish', caption:'', date:'', dishId:d.id, dishName:d.name || '' }); }));
    return out;
  }
  function updateWallDirInfo(){
    const el = $('#wallDirInfo'); if(!el) return;
    const has = (typeof hasNativeFolderApi === 'function') && hasNativeFolderApi();
    el.textContent = has
      ? ((nativeFolders && nativeFolders.image) ? '保存到自定义文件夹：' + nativeFolders.image + '（上传的成果图会自动另存一份）' : '未选择保存文件夹：上传后会保存到应用图片目录，可点「选择保存文件夹」指定自定义目录')
      : '当前环境不支持选择文件夹：上传后保存在本机图片目录，可直接保存/下载到系统默认下载目录';
  }
  async function archiveWallItem(item, quiet){
    if(!item || !item.url) return false;
    if(!(window.PlatformBridge && PlatformBridge.hasMethod('saveFileEx'))) return false;
    if(!(nativeFolders && nativeFolders.image)) return false;
    try{
      if(typeof imageUrlToPayload !== 'function' || typeof safeImageName !== 'function') return false;
      const payload = await imageUrlToPayload(item.url, item.name);
      const seq = (window.__wallSaveSeq = (window.__wallSaveSeq || 0) + 1);
      const fileName = safeImageName(item.name) + '_' + TimeUtil.nowFull() + '_' + seq + '.' + payload.ext;
      await PlatformBridge.saveFileEx(fileName, payload.base64, 'image');
      if(!quiet) toast('已保存到文件夹：' + fileName);
      return true;
    }catch(e){ if(!quiet) toast('保存失败：' + (e.message || e)); return false; }
  }
  function openWallEdit(id){
    ensureDiaryState();
    const item = state.wallImages.find(w=>w && typeof w === 'object' && w.id === id);
    if(!item){ toast('找不到这条记录'); return; }
    openModal(`<h3>编辑菜品成果</h3>
      <label>菜名<input type="text" id="wallEditName" maxlength="80" value="${esc(item.name || '')}"></label>
      <label>日期<input type="date" id="wallEditDate" value="${esc(item.date || today())}"></label>
      <label>心得 / 备注<textarea id="wallEditCaption" rows="3" maxlength="500" placeholder="味道怎么样？下次怎么改进…">${esc(item.caption || '')}</textarea></label>
      <div class="actions"><button class="btn" id="wallEditCancel" type="button">取消</button><button class="btn primary" id="wallEditSave" type="button">保存</button></div>`);
    $('#wallEditCancel').onclick = closeModal;
    $('#wallEditSave').onclick = ()=>{
      item.name = $('#wallEditName').value.trim().slice(0, 80) || '菜品成果';
      item.caption = $('#wallEditCaption').value.slice(0, 500);
      item.date = /^\d{4}-\d{2}-\d{2}$/.test($('#wallEditDate').value) ? $('#wallEditDate').value : today();
      item.updatedAt = Date.now();
      save('wall'); closeModal(); renderAchievementWall(); toast('已更新');
    };
  }
  let wallRenderLimit = 60;
  function renderAchievementWall(resetLimit){
    if(resetLimit === true) wallRenderLimit = 60;
    ensureDiaryState();
    const grid = $('#wallGrid'); if(!grid) return;
    updateWallDirInfo();
    const q = String(($('#wallSearch') && $('#wallSearch').value) || '').trim().toLowerCase();
    const filter = ($('#wallFilter') && $('#wallFilter').value) || 'all';
    const all = collectAchievementItems();
    let list = filter === 'all' ? all : all.filter(x=>x.type === filter);
    if(q) list = list.filter(x=>[x.name, x.caption, x.dishName, x.date].some(v=>String(v || '').toLowerCase().includes(q)));
    const countEl = $('#wallCount'); if(countEl) countEl.textContent = list.length ? (list.length + ' 张') : '';
    if(!list.length){
      grid.innerHTML = '<div class="wall-empty">' + (all.length ? '当前筛选下没有照片，换个分类或清空搜索试试。' : '还没有菜品成果照片。<br>点「＋ 上传菜品成果」上传成品图，也可以先写一篇带照片的烹饪日记。') + '</div>';
      return;
    }
    const badge = { upload:'我上传的', diary:'日记成品', dish:'菜品图片' };
    const limit = Math.min(list.length, wallRenderLimit);
    const shown = list.slice(0, limit);
    grid.innerHTML = shown.map((item, i)=>{
      const editable = item.type === 'upload' && item.id;
      return `<article class="wall-tile">
        <img src="${esc(wallThumbUrl(item.url))}" alt="${esc(item.name)}" loading="lazy" decoding="async" data-wall-open="${i}">
        <div class="wall-tile-body">
          <div class="wall-meta"><span class="wall-badge">${badge[item.type] || '照片'}</span>${item.date ? `<span>${esc(item.date)}</span>` : ''}</div>
          <b>${esc(item.name)}</b>
          ${item.caption ? `<div class="wall-caption">${esc(String(item.caption).slice(0, 140))}</div>` : ''}
          <div class="wall-actions">
            <button class="mini" type="button" data-wall-save="${i}">保存</button>
            ${editable ? `<button class="mini" type="button" data-wall-edit="${esc(item.id)}">编辑</button><button class="mini danger" type="button" data-wall-del="${esc(item.id)}">删除</button>` : ''}
          </div>
        </div>
      </article>`;
    }).join('') + (list.length > limit ? `<div class="wall-more-bar" style="grid-column:1/-1;text-align:center;padding:10px"><button class="btn" type="button" data-wall-more="1">加载更多（剩余 ${list.length - limit} 张）</button></div>` : '');
    const moreBtn = grid.querySelector('[data-wall-more]');
    if(moreBtn) moreBtn.onclick = ()=>{ wallRenderLimit += 60; renderAchievementWall(); };
    grid.querySelectorAll('[data-wall-open]').forEach(img=>img.onclick=()=>{
      const item = list[Number(img.dataset.wallOpen)]; if(!item) return;
      if(typeof previewWallImage === 'function') previewWallImage(item);
    });
    grid.querySelectorAll('[data-wall-save]').forEach(b=>b.onclick=async()=>{
      const item = list[Number(b.dataset.wallSave)]; if(!item) return;
      if(nativeFolders && nativeFolders.image && window.PlatformBridge && PlatformBridge.hasMethod('saveFileEx')) await archiveWallItem(item);
      else if(typeof saveWallImage === 'function') await saveWallImage(item);
    });
    grid.querySelectorAll('[data-wall-edit]').forEach(b=>b.onclick=()=>openWallEdit(b.dataset.wallEdit));
    grid.querySelectorAll('[data-wall-del]').forEach(b=>b.onclick=async()=>{
      const item = state.wallImages.find(w=>w && typeof w === 'object' && w.id === b.dataset.wallDel); if(!item) return;
      const ok = await confirmDanger('删除成果图', '将移除这张成果图及其关联引用，并同步删除不再被其他位置使用的图片文件。', '删除');
      if(!ok) return;
      state.wallImages = state.wallImages.filter(w=>!w || typeof w !== 'object' || w.id !== item.id);
      save('wall');
      if(item.url && window.MenuMediaLibrary){ try{ MenuMediaLibrary.deleteIfUnreferenced(item.url); }catch(_){ } }
      renderAchievementWall(); renderDiaryPage(); if(typeof renderImageWall === 'function') renderImageWall(); toast('已删除');
    });
  }
  // v3.132: 成果墙专用的原生选图链路（独立 pickWallImages / onNativeWallImagePicked / onNativeWallImagePickDone），
  // 与菜品编辑、步骤配图、日记使用的 pickImage / onNativeImagePicked 完全分离，互不覆盖回调。
  function addNativeWallItem(name, url){
    if(!url) return false;
    try{
      ensureDiaryState();
      const item = {
        id: uidSafe(), url,
        name: String(name || '菜品成果').replace(/\.[a-z0-9]{2,6}$/i, '').slice(0, 80) || '菜品成果',
        caption: '', date: today(), dishId: '', dishName: '', createdAt: Date.now()
      };
      state.wallImages.push(item);
      if(state.wallImages.length > 500) state.wallImages = state.wallImages.slice(-500);
      const filterSel = $('#wallFilter'); if(filterSel) filterSel.value = 'upload';
      save('wall'); renderAchievementWall(); renderDiaryPage(); if(typeof renderImageWall === 'function') renderImageWall();
      if(nativeFolders && nativeFolders.image){
        try{ const p = archiveWallItem(item, true); if(p && typeof p.catch === 'function') p.catch(()=>{}); }catch(e){}
      }
      return true;
    }catch(e){
      try{ log.warn('成果墙原生选图入库失败: ' + ((e && e.message) || e)); }catch(_){}
      if(typeof safeDeleteImage === 'function' && url) safeDeleteImage(url);
      return false;
    }
  }
  let wallNativePickActive = false, wallNativePickAdded = 0, wallNativePickFailed = 0;
  function resetWallNativePickBtn(){
    const b = $('#wallUploadBtn'); if(b){ b.disabled = false; b.textContent = '＋ 上传菜品成果'; }
  }
  window.onNativeWallImagePicked = function(name, url, size){
    if(!url){
      wallNativePickFailed++;
      try{ log.warn('成果墙图片导入失败：原生回调地址为空'); }catch(_){}
      return;
    }
    if(addNativeWallItem(name, url)) wallNativePickAdded++;
    else wallNativePickFailed++;
  };
  window.onNativeWallImagePickDone = function(status, okCount, failCount, errorMsg){
    const st = String(status || 'done');
    const ok = Math.max(Number(okCount) || 0, wallNativePickAdded);
    const fail = Math.max(Number(failCount) || 0, wallNativePickFailed);
    wallNativePickActive = false;
    resetWallNativePickBtn();
    if(st === 'cancel' || st === 'empty'){
      wallNativePickAdded = 0; wallNativePickFailed = 0;
      try{ log.info('用户取消成果墙图片选择'); }catch(_){}
      return;
    }
    if(ok > 0){
      save('wall'); renderAchievementWall(); renderDiaryPage(); if(typeof renderImageWall === 'function') renderImageWall();
      toast('已加入成果墙 ' + ok + ' 张' + (fail ? '，失败 ' + fail + ' 张' + (errorMsg ? '（' + errorMsg + '）' : '') : (nativeFolders && nativeFolders.image ? '，已另存到自定义文件夹' : '')));
    }else if(st === 'error'){
      toast('无法打开图片选择器：' + (errorMsg || '未知错误'));
    }else if(fail > 0 || errorMsg){
      toast('图片保存失败：' + (errorMsg || '请重试'));
    }
    wallNativePickAdded = 0; wallNativePickFailed = 0;
  };
  $('#wallUploadBtn') && ($('#wallUploadBtn').onclick = ()=>{
    const btn = $('#wallUploadBtn');
    if(window.PlatformBridge && PlatformBridge.canPickWallImages()){
      if(wallNativePickActive) return;
      wallNativePickActive = true; wallNativePickAdded = 0; wallNativePickFailed = 0;
      if(btn){ btn.disabled = true; btn.textContent = '选择图片中…'; }
      try{
        PlatformBridge.pickWallImages();
      }catch(e){
        wallNativePickActive = false; resetWallNativePickBtn();
        toast('无法打开图片选择器：' + ((e && e.message) || e || '未知错误'));
      }
      return;
    }
    // 兼容 v3.131 及更早的原生桥（只有 pickImage、没有 pickWallImages）
    const media = window.MenuMedia;
    if(media && media.nativeImagePickAvailable()){
      if(media.hasNativeImagePickJob()) return;
      if(btn){ btn.disabled = true; btn.textContent = '选择图片中…'; }
      let added = 0, failed = 0;
      media.beginNativeImagePick({
        type: 'wall',
        onPicked: (name, url)=>{ if(addNativeWallItem(name, url)) added++; else failed++; },
        onDone: (ok, fail, err)=>{
          resetWallNativePickBtn();
          const total = added || ok;
          if(total > 0){
            save('wall'); renderAchievementWall(); renderDiaryPage(); if(typeof renderImageWall === 'function') renderImageWall();
            toast('已加入成果墙 ' + total + ' 张' + ((fail || failed) ? '，失败 ' + (fail || failed) + ' 张' : (nativeFolders && nativeFolders.image ? '，已另存到自定义文件夹' : '')));
          }else if(fail > 0 || failed > 0 || (err && err !== 'cancelled' && err !== 'empty')){
            toast('图片保存失败：' + (err || '请重试'));
          }
        },
        onError: (e)=>{
          resetWallNativePickBtn();
          toast('无法打开图片选择器：' + ((e && e.message) || e || '未知错误'));
        }
      });
      return;
    }
    const f = $('#wallFile'); if(f) f.click();
  });
  $('#wallFile') && ($('#wallFile').onchange = async e=>{
    const files = Array.from(e.target.files || []); e.target.value = '';
    if(!files.length) return;
    ensureDiaryState();
    const btn = $('#wallUploadBtn'); if(btn){ btn.disabled = true; btn.textContent = '上传处理中…'; }
    let added = 0, failed = 0;
    try{
      for(const f of files){
        try{
          const data = (window.MenuMediaLibrary && MenuMediaLibrary.compressImageFile) ? (await MenuMediaLibrary.compressImageFile(f, { quality:0.86 })).dataUrl : await compressImage(f, 1200, 0.82);
          const url = await saveWallPhotoData(data);
          if(!url){ failed++; continue; }
          const item = { id:uidSafe(), url, name:String(f.name || '菜品成果').replace(/\.[a-z0-9]{2,6}$/i, '').slice(0, 80) || '菜品成果', caption:'', date:today(), dishId:'', dishName:'', createdAt:Date.now() };
          state.wallImages.push(item);
          added++;
          if(nativeFolders && nativeFolders.image) await archiveWallItem(item, true);
        }catch(err){ failed++; log.warn('成果墙上传失败: ' + (err && err.message || err)); }
      }
      if(state.wallImages.length > 500) state.wallImages = state.wallImages.slice(-500);
    }finally{ if(btn){ btn.disabled = false; btn.textContent = '＋ 上传菜品成果'; } }
    save('wall');
    const filterSel = $('#wallFilter'); if(filterSel) filterSel.value = 'upload';
    renderAchievementWall(); renderDiaryPage();
    if(typeof renderImageWall === 'function') renderImageWall();
    toast(added ? ('已加入成果墙 ' + added + ' 张' + (failed ? '，失败 ' + failed + ' 张' : (nativeFolders && nativeFolders.image ? '，已另存到自定义文件夹' : ''))) : '图片保存失败，请重试');
  });
  $('#wallPickDir') && ($('#wallPickDir').onclick = ()=>{
    if(typeof hasNativeFolderApi === 'function' && hasNativeFolderApi()){
      try{
        if(window.PlatformBridge && PlatformBridge.hasMethod('pickFolder')) PlatformBridge.pickFolder('image');
        return;
      }catch(e){}
    }
    if(typeof showDirectoryPicker === 'function'){ toast('浏览器环境请在系统下载中查看保存结果'); return; }
    toast('当前环境不支持选择文件夹');
  });
  $('#wallSaveAll') && ($('#wallSaveAll').onclick = async ()=>{
    const btn = $('#wallSaveAll'); if(btn && btn.disabled) return;
    const filter = ($('#wallFilter') && $('#wallFilter').value) || 'all';
    const q = String(($('#wallSearch') && $('#wallSearch').value) || '').trim().toLowerCase();
    let list = collectAchievementItems();
    if(filter !== 'all') list = list.filter(x=>x.type === filter);
    if(q) list = list.filter(x=>[x.name, x.caption, x.dishName, x.date].some(v=>String(v || '').toLowerCase().includes(q)));
    if(!list.length){ toast('没有可保存的照片'); return; }
    if(btn){ btn.disabled = true; btn.textContent = '保存中 0/' + list.length; }
    let ok = 0;
    try{
      for(let i=0; i<list.length; i++){
        if(btn) btn.textContent = '保存中 ' + (i + 1) + '/' + list.length;
        try{
          if(nativeFolders && nativeFolders.image && window.PlatformBridge && PlatformBridge.hasMethod('saveFileEx')) await archiveWallItem(list[i], true);
          else if(typeof saveWallImage === 'function') await saveWallImage(list[i], true);
          ok++;
        }catch(e){}
      }
    }finally{ if(btn){ btn.disabled = false; btn.textContent = '全部保存到文件夹'; } }
    toast('已保存 ' + ok + ' / ' + list.length + ' 张' + (nativeFolders && nativeFolders.image ? '到 ' + nativeFolders.image : ''));
    if(typeof renderAchievementWall === 'function') renderAchievementWall();
  });
  // v3.130: 搜索输入防抖 80ms，成果墙/日记大量图片时连续输入不再频繁整块重建 DOM
  let wallSearchTimer = null;
  $('#wallSearch') && ($('#wallSearch').oninput = ()=>{ if(wallSearchTimer) clearTimeout(wallSearchTimer); wallSearchTimer = setTimeout(()=>{ wallSearchTimer = null; renderAchievementWall(); }, 80); });
  $('#wallFilter') && ($('#wallFilter').onchange = ()=>renderAchievementWall());

  window.MenuWall = {
    version: VERSION,
    collectAchievementItems: collectAchievementItems,
    updateWallDirInfo: updateWallDirInfo,
    archiveWallItem: archiveWallItem,
    openWallEdit: openWallEdit,
    renderAchievementWall: renderAchievementWall,
    addNativeWallItem: addNativeWallItem,
    saveWallPhotoData: saveWallPhotoData
  };
  /* @deprecated v3.145: legacy window.mm* aliases, kept for older desktop/Android bridge callers; evaluate removal in next major (v4). Use window.MenuWall instead. */
  window.mmRenderWall = renderAchievementWall;
  window.mmUpdateWallDirInfo = updateWallDirInfo;
  window.mmWallPhoto = saveWallPhotoData;
})();
