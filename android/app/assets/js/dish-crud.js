/* v3.155 菜品媒体清理 / 图片上传 / 保存与 MenuDish 接口域（从 dish-crud.js 保留） */
function isNativeImageUrl(src){
  return typeof src === 'string' && /^http:\/\/127\.0\.0\.1:\d+\/media\/images\//.test(src);
}
function cleanupDishMedia(dish, remainingDishes){
  if(!dish) return;
  const remaining = Array.isArray(remainingDishes) ? remainingDishes : (state.dishes || []);
  const st = Object.assign({}, state, { dishes: remaining });
  const urls = [];
  (dish.images || []).forEach(u=>{ if(u) urls.push(u); });
  (dish.stepImages || []).forEach(u=>{ if(u) urls.push(u); });
  if(dish.video && dish.video.url) urls.push(dish.video.url);
  const lib = window.MenuMediaLibrary;
  const seen = new Set();
  urls.forEach(url=>{
    if(!url || seen.has(url)) return;
    seen.add(url);
    if(lib && typeof lib.deleteIfUnreferenced === 'function'){
      try{ lib.deleteIfUnreferenced(url, st); }catch(e){ log.warn('删除菜品媒体失败: ' + ((e && e.message) || e)); }
    }
  });
}
function imageNameFromUrl(src){
  try{ return decodeURIComponent(src.split('/').pop() || '图片'); }catch(e){ return '图片'; }
}
function imageFolderFromUrl(src){
  try{
    const parts = src.split('/media/images/')[1] || '';
    const bits = parts.split('/');
    bits.pop();
    return decodeURIComponent(bits.join('/'));
  }catch(e){ return ''; }
}
function bridgeImageCall(method, ...args){
  if(!window.AndroidBridge || typeof AndroidBridge[method] !== 'function'){
    return { ok:false, error:'当前环境不支持文件操作' };
  }
  try{
    const raw = AndroidBridge[method](...args);
    return raw ? JSON.parse(raw) : { ok:false, error:'空响应' };
  }catch(e){
    return { ok:false, error:e.message || String(e) };
  }
}
function safeDeleteImage(url){
  if(!url) return;
  if(window.MenuMediaLibrary && typeof MenuMediaLibrary.deleteIfUnreferenced === 'function'){
    try{ MenuMediaLibrary.deleteIfUnreferenced(url); return; }catch(e){ log.warn('删除图片失败: ' + ((e && e.message) || e)); }
  }
  if(!isNativeImageUrl(url)) return;
  if(window.PlatformBridge && PlatformBridge.canDeleteImage()){
    try{ PlatformBridge.deleteImage(url); }catch(e){ log.warn('删除图片失败: ' + (e.message||e)); }
  }
}
function safeDeleteVideo(url){
  if(!url) return;
  if(window.MenuMediaLibrary && typeof MenuMediaLibrary.deleteIfUnreferenced === 'function'){
    try{ MenuMediaLibrary.deleteIfUnreferenced(url); return; }catch(_){ reportMenuError('dish-crud', _); }
  }
  if(window.AndroidBridge && AndroidBridge.deleteVideo){
    try{ AndroidBridge.deleteVideo(url); }catch(_){ reportMenuError('dish-crud', _); }
  }
}
function isStepImageStillReferenced(url){
  if(!url) return false;
  if(tempImages.includes(url) || tempStepImages.includes(url)) return true;
  if(window.MenuMediaLibrary && typeof MenuMediaLibrary.isReferenced === 'function'){
    try{ return MenuMediaLibrary.isReferenced(url); }catch(_){ reportMenuError('dish-crud', _); }
  }
  return (state.dishes || []).some(d=>(d.images||[]).includes(url) || (d.stepImages||[]).includes(url));
}
function stepImageUrlsInForm(){
  return tempStepImages.filter(Boolean);
}
function renderStepImagesInForm(){
  const box = $('#stepImgBox');
  if(!box) return;
  const steps = parseTutorialStepTexts($('#fSteps') ? $('#fSteps').value : '').slice(0,30);
  if(!steps.length){
    box.innerHTML = '<p class="empty" style="margin:0">先在上方填写步骤（每行一步，或使用 1. 2. 编号），这里会按步骤显示配图按钮。</p>';
    return;
  }
  if(tempStepImages.length > steps.length){
    const dropped = tempStepImages.splice(steps.length);
    dropped.forEach(u=>{ if(u && !originalStepImages.includes(u) && !isStepImageStillReferenced(u)) safeDeleteImage(u); });
  }
  const tutorial = tempImages.slice(1);
  box.innerHTML = steps.map((text,i)=>{
    const own = (typeof tempStepImages[i] === 'string' && tempStepImages[i]) ? tempStepImages[i] : '';
    const fallback = own ? '' : (tutorial[i] || '');
    const img = own || fallback;
    return `<div class="step-edit-row" data-step-row="${i}">
      <span class="step-edit-no">${i+1}</span>
      <div class="step-edit-main">
        <div class="step-edit-text">${esc(text)}</div>
        <div class="step-edit-media">
          ${img ? `<img class="step-edit-thumb" src="${esc(img)}" alt="步骤 ${i+1} 配图" loading="lazy" decoding="async">` : ''}
          <div class="step-edit-actions">
            <button class="mini" type="button" data-step-pick="${i}" style="border:0;background:none;color:var(--accent-2);cursor:pointer;font-size:12.5px;padding:4px 2px">${own ? '更换图片' : (fallback ? '添加专属图片' : '添加图片')}</button>
            ${own ? `<button class="mini danger" type="button" data-step-rm="${i}" style="border:0;background:none;color:var(--danger);cursor:pointer;font-size:12.5px;padding:4px 2px">移除</button>` : ''}
          </div>
        </div>
        <div class="step-edit-tag">${own ? '已添加专属步骤图' : (fallback ? '当前使用上方图文教程第 ' + (i + 1) + ' 张，可添加专属图片覆盖' : '未添加配图')}</div>
      </div>
    </div>`;
  }).join('');
  $$('#stepImgBox [data-step-pick]').forEach(b=>{
    b.onclick = ()=> pickStepImage(+b.dataset.stepPick);
  });
  $$('#stepImgBox [data-step-rm]').forEach(b=>{
    b.onclick = ()=> removeStepImage(+b.dataset.stepRm);
  });
}
function pickStepImage(i){
  const box = $('#stepImgBox');
  if(!box) return;
  const steps = parseTutorialStepTexts($('#fSteps') ? $('#fSteps').value : '');
  if(!(i >= 0 && i < steps.length)){ toast('步骤已变化，请重新选择'); renderStepImagesInForm(); return; }
  pendingStepImageIndex = i;
  if(window.PlatformBridge && PlatformBridge.hasMethod('pickImage')){
    try{ PlatformBridge.pickImage(); }catch(e){ pendingStepImageIndex = -1; toast('无法打开图片选择器'); }
    return;
  }
  const inp = $('#stepImgFile');
  if(inp){ inp.value = ''; inp.click(); }
}
function removeStepImage(i){
  const old = tempStepImages[i];
  tempStepImages[i] = '';
  pendingStepImageIndex = -1;
  renderStepImagesInForm();
  if(old && !originalStepImages.includes(old) && !isStepImageStillReferenced(old)) safeDeleteImage(old);
  if(typeof scheduleDishDraft === 'function') scheduleDishDraft();
}
function replaceImageUrl(oldUrl, newUrl){
  if(!oldUrl || !newUrl) return;
  tempImages = tempImages.map(x=>x===oldUrl ? newUrl : x);
  tempStepImages = tempStepImages.map(x=>x===oldUrl ? newUrl : x);
  originalStepImages = originalStepImages.map(x=>x===oldUrl ? newUrl : x);
  state.dishes.forEach(d=>{
    if(Array.isArray(d.images)) d.images = d.images.map(x=>x===oldUrl ? newUrl : x);
    if(Array.isArray(d.stepImages)) d.stepImages = d.stepImages.map(x=>x===oldUrl ? newUrl : x);
  });
  save('dishes');
  renderDishes();
  renderUploader();
  renderStepImagesInForm();
}
function renameTempImage(index){
  const oldUrl = tempImages[index];
  if(!isNativeImageUrl(oldUrl)) return;
  openImageEditModal(index, 'rename');
}
function moveTempImage(index){
  const oldUrl = tempImages[index];
  if(!isNativeImageUrl(oldUrl)) return;
  openImageEditModal(index, 'move');
}
function openImageEditModal(index, mode){
  const oldUrl = tempImages[index];
  if(!isNativeImageUrl(oldUrl)) return;
  const isRename = mode === 'rename';
  const overlay = $('#imgEditOverlay');
  overlay.dataset.index = String(index);
  overlay.dataset.mode = mode;
  $('#imgEditTitle').textContent = isRename ? '修改图片文件名' : '修改图片保存目录';
  $('#imgEditLabel').textContent = isRename ? '文件名（可含扩展名）' : '子目录（留空表示 images 根目录）';
  $('#imgFieldInput').value = isRename ? imageNameFromUrl(oldUrl) : imageFolderFromUrl(oldUrl);
  $('#imgFieldInput').placeholder = isRename ? '例如 红烧肉.jpg' : '例如 2026-12';
  $('#imgEditHint').textContent = isRename
    ? '如果只写文件名，会自动保留原扩展名；所有菜品对这张图片的引用会同步更新。'
    : '目录是 App 图片目录下的子文件夹；移动后图片 URL 会自动更新。';
  overlay.hidden = false;
  setTimeout(()=>{ try{ $('#imgFieldInput').focus(); }catch(e){ /* ignore */ } }, 50);
}
$('#imgFieldCancel').onclick = ()=>{ $('#imgEditOverlay').hidden = true; };
$('#imgFieldSave').onclick = ()=>{
  const overlay = $('#imgEditOverlay');
  const index = Number(overlay.dataset.index);
  const mode = overlay.dataset.mode;
  const isRename = mode === 'rename';
  const oldUrl = tempImages[index];
  if(!isNativeImageUrl(oldUrl)){ overlay.hidden = true; return; }
  const next = $('#imgFieldInput').value.trim();
  if(isRename && !next){ toast('文件名不能为空'); return; }
  overlay.hidden = true;
  const result = isRename
    ? bridgeImageCall('renameImage', oldUrl, next)
    : bridgeImageCall('moveImage', oldUrl, next);
  if(!result.ok){ toast((isRename ? '重命名' : '移动') + '失败：' + (result.error || '')); return; }
  replaceImageUrl(oldUrl, result.url);
  toast(isRename ? '已重命名为：' + result.name : '已移动图片：' + result.path);
  log.info((isRename ? '图片重命名: ' : '图片移动: ') + result.path);
};
window.onNativeImagePicked = function(name, url, size){
  // v3.131: 成果墙/日记在 Android 上复用原生 SAF 选图（不经过 WebView 文件选择器），
  // 由 menu-modules 注册专用接收器；这里必须优先分流，不能因没有 #upBox 就把刚保存的图片删掉。
  if(typeof window.__nativeImagePickSink === 'function'){
    try{ window.__nativeImagePickSink(name || '', url || '', size); }
    catch(e){ try{ log.warn('原生图片回调处理失败: ' + (e && e.message || e)); }catch(_){ /* ignore */ } }
    return;
  }
  if(!$('#upBox')){
    safeDeleteImage(url);
    return;
  }
  const stepIdx = pendingStepImageIndex;
  pendingStepImageIndex = -1;
  if(stepIdx >= 0 && $('#stepImgBox')){
    const stepCount = parseTutorialStepTexts($('#fSteps') ? $('#fSteps').value : '').slice(0,30).length;
    if(stepIdx >= stepCount){
      safeDeleteImage(url);
      renderStepImagesInForm();
      toast('步骤已变化，请重新为当前步骤添加图片');
      return;
    }
    const old = tempStepImages[stepIdx];
    tempStepImages[stepIdx] = url;
    renderStepImagesInForm();
    if(old && old !== url && !originalStepImages.includes(old) && !isStepImageStillReferenced(old)) safeDeleteImage(old);
    toast(((window.AndroidBridge && AndroidBridge.isDesktop) ? '步骤图片已保存到电脑：' : '步骤图片已保存到手机：') + (name || ('步骤 ' + (stepIdx + 1))));
    log.info('步骤配图已存入' + ((window.AndroidBridge && AndroidBridge.isDesktop) ? '电脑: ' : '手机: ') + (name || url) + ' · ' + size + ' bytes');
    if(typeof scheduleDishDraft === 'function') scheduleDishDraft();
    return;
  }
  tempImages.push(url);
  renderUploader();
  renderStepImagesInForm();
  toast(((window.AndroidBridge && AndroidBridge.isDesktop) ? '图片已保存到电脑：' : '图片已保存到手机：') + (name || ''));
  log.info('图片已存入' + ((window.AndroidBridge && AndroidBridge.isDesktop) ? '电脑: ' : '手机: ') + (name || url) + ' · ' + size + ' bytes');
};
window.onNativeImageMigrated = function(dishId, index, url, name, size){
  const d = state.dishes.find(x=>x.id===dishId);
  const rawIdx = Number(index);
  const isStep = rawIdx >= 1000; // v3.128: 步骤配图用 index+1000 复用旧图片迁移通道
  const i = isStep ? rawIdx - 1000 : rawIdx;
  if(!d || !Number.isInteger(i) || i < 0) return;
  const list = isStep ? d.stepImages : d.images;
  if(!Array.isArray(list) || typeof list[i] !== 'string') return;
  if(!/^data:image\//i.test(list[i])) return;
  const oldUrl = list[i];
  list[i] = url;
  if(isStep){
    if(Array.isArray(tempStepImages) && tempStepImages[i] === oldUrl) tempStepImages[i] = url;
    if(Array.isArray(originalStepImages) && originalStepImages[i] === oldUrl) originalStepImages[i] = url;
    if($('#stepImgBox') && typeof renderStepImagesInForm === 'function') renderStepImagesInForm();
  }
  save('dishes');
  renderDishes();
  log.info((isStep ? '旧步骤配图' : '旧图片') + '已迁移到本机文件: ' + (name || url));
};
function migrateImagesToNative(){
  if(!window.AndroidBridge || !AndroidBridge.importImageData) return;
  const pending = [];
  state.dishes.forEach(d=>{
    (d.images || []).forEach((src, i)=>{
      if(typeof src === 'string' && /^data:image\//i.test(src)){
        pending.push({ dishId:d.id, index:i, data:src });
      }
    });
    (d.stepImages || []).forEach((src, i)=>{
      if(typeof src === 'string' && /^data:image\//i.test(src)){
        pending.push({ dishId:d.id, index:1000 + i, data:src });
      }
    });
  });
  if(!pending.length) return;
  let cursor = 0;
  const next = ()=>{
    if(cursor >= pending.length) return;
    const item = pending[cursor++];
    try{
      AndroidBridge.importImageData(item.dishId, item.index, item.data);
    }catch(e){
      log.warn('旧图片迁移调用失败: ' + (e.message || e));
    }
    setTimeout(next, 200);
  };
  next();
}

function renderUploader(){
  const box = $('#upBox');
  if(!box) return;
  box.innerHTML = tempImages.map((src,i)=>`
    <div class="up-item ${i===0?'':'setcover'}" data-idx="${i}">
      <img src="${esc(src)}" alt="">
      ${i===0 ? '<span class="up-flag">封面</span>' : ''}
      <button class="up-del" data-del="${i}">×</button>
      ${isNativeImageUrl(src) ? `<div class="up-tools">
        <button type="button" data-rename="${i}">改名</button>
        <button type="button" data-move="${i}">目录</button>
      </div>` : ''}
    </div>`).join('')
    + `<div class="up-add" id="upAdd">＋</div>`;
  $('#upAdd').onclick = ()=>{
    pendingStepImageIndex = -1;
    if(window.PlatformBridge && PlatformBridge.hasMethod('pickImage')){
      try{ PlatformBridge.pickImage(); }catch(e){ toast('无法打开图片选择器'); }
      return;
    }
    $('#fileInput').click();
  };
  $$('#upBox [data-del]').forEach(btn=>{
    btn.onclick = e=>{
      e.stopPropagation();
      const idx = +btn.dataset.del;
      const url = tempImages[idx];
      tempImages.splice(idx, 1);
      if(isNativeImageUrl(url) && window.PlatformBridge && PlatformBridge.canDeleteImage()){
        const referenced = state.dishes.some(d=>(d.images||[]).includes(url) || (d.stepImages||[]).includes(url))
          || tempStepImages.includes(url);
        if(!referenced){ try{ PlatformBridge.deleteImage(url); }catch(err){ /* ignore */ } }
      }
      renderUploader();
      renderStepImagesInForm();
    };
  });
  $$('#upBox [data-rename]').forEach(btn=>{
    btn.onclick = e=>{ e.stopPropagation(); renameTempImage(+btn.dataset.rename); };
  });
  $$('#upBox [data-move]').forEach(btn=>{
    btn.onclick = e=>{ e.stopPropagation(); moveTempImage(+btn.dataset.move); };
  });
  $$('#upBox .setcover').forEach(el=>{
    el.onclick = e=>{
      if(e.target.closest('[data-del]') || e.target.closest('[data-rename]') || e.target.closest('[data-move]')) return;
      const i = +el.dataset.idx;
      const [img] = tempImages.splice(i,1);
      tempImages.unshift(img);
      renderUploader();
      renderStepImagesInForm();
    };
  });
}
function saveDish(){
  const saveBtn = $('#fSave');
  if(saveBtn && saveBtn.disabled) return;
  if(saveBtn) saveBtn.disabled = true;
  const unlock = ()=>{ if(saveBtn) saveBtn.disabled = false; };

  const v = validateDishForm();
  if(!v.ok){
    ['fNameError','fUrlError'].forEach(id=>{ const el=document.getElementById(id); if(el){ el.hidden=true; el.textContent=''; } });
    if(v.error){
      let el = document.getElementById(v.error);
      if(!el && v.error === 'fCatError'){
        const input = $('#fNewCat');
        if(input && !input.parentNode.querySelector('.field-error')){
          const span = document.createElement('span'); span.className='field-error'; span.id='fCatError'; input.parentNode.appendChild(span);
        }
        el = document.getElementById('fCatError');
      }
      if(el){ el.hidden=false; el.textContent=v.msg; }
    }
    if(v.field && $('#'+v.field)){ $('#'+v.field).focus(); $('#'+v.field).style.borderColor='#c0392b'; }
    toast(v.msg); unlock(); return;
  }
  let cat = v.cat;
  if(cat === '__new'){
    cat = $('#fNewCat').value.trim();
    if(!state.cats.includes(cat)) state.cats.push(cat);
  }
  const tags = $('#fTags').value.split(/[,，、\s]+/).filter(Boolean).slice(0, 20);
  const stepsText = $('#fSteps').value.trim().slice(0, 10000);
  const stepCount = parseTutorialStepTexts(stepsText).slice(0, 30).length;
  const stepImgs = [];
  for(let i=0;i<stepCount;i++){
    const u = tempStepImages[i];
    stepImgs.push((typeof u === 'string' && /^(data:image\/|https?:\/\/)/i.test(u)) ? u : '');
  }
  while(stepImgs.length && !stepImgs[stepImgs.length - 1]) stepImgs.pop();
  const data = {
    name: v.name.slice(0,100),
    cat,
    tags,
    images: [...tempImages].slice(0, 20),
    stepImages: stepImgs,
    url: v.url,
    steps: stepsText,
    video: tempVideo ? { ...tempVideo } : null,
    rating: tempRating,
    favorite: $('#fFav').checked,
    servings: Math.max(1, Math.min(20, parseInt($('#fServings').value,10) || 2)),
    cookMinutes: Math.max(0, Math.min(600, parseInt($('#fCookMinutes').value,10) || 0)),
    difficulty: ['easy','medium','hard'].includes($('#fDifficulty').value) ? $('#fDifficulty').value : 'easy',
    ingredients: clone(tempIngredients).slice(0, 50)
  };
  let oldDish = null;
  if(editId){
    const target = state.dishes.find(x=>x.id===editId);
    if(target){
      oldDish = { id: target.id, images: [...(target.images||[])], stepImages: [...(target.stepImages||[])], video: target.video ? { ...target.video } : null };
      Object.assign(target, data);
    }else state.dishes.push({ id: editId, ...data });
  }else{
    state.dishes.push({ id: uid(), ...data });
  }
  pendingStepImageIndex = -1;
  save('dishes');
  modalOnDismiss = null;
  closeModal();
  if(currentDishDraftId && window.MenuDrafts){
    try{ MenuDrafts.remove(currentDishDraftId, { deleteMedia:false }); }catch(_){ reportMenuError('dish-crud', _); }
    currentDishDraftId = null;
  }
  if(oldDish) cleanupDishMedia(oldDish, state.dishes);
  tempStepImages = [];
  originalStepImages = [];
  clearDishDraft();
  if(originalVideoUrl && (!tempVideo || tempVideo.url !== originalVideoUrl)) safeDeleteVideo(originalVideoUrl);
  originalVideoUrl = '';
  tempVideo = null;
  tempImages = [];
  renderFilterChips(); renderDishes(); renderMeals(); renderWeek();
  try{ if(typeof MenuMediaLibrary !== 'undefined' && MenuMediaLibrary.renderSummary) MenuMediaLibrary.renderSummary(); }catch(_){ reportMenuError('dish-crud', _); }
  toast(editId ? '已保存' : '已添加');
  log.info((editId?'编辑':'新增') + '菜品: ' + data.name);
}
window.MenuDish = {
  openForm: openForm,
  openDetail: openDetail,
  openDraft: function(draft){
    if(!draft) return;
    const p = Object.assign({}, draft.payload || {});
    if(!p.editId && draft.sourceId) p.editId = draft.sourceId;
    openForm(p.editId || null, p, draft.id);
  }
};
