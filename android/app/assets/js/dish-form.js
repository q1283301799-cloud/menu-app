/* v3.155 菜品表单 / 草稿 / 食材编辑 / 视频导入域（从 dish-crud.js 拆出） */
let editId = null;
let tempImages = [];
let tempVideo = null;
let originalVideoUrl = '';
let originalStepImages = [];
let currentDishDraftId = null;
let dishExitBusy = false;

function setVideoImportUI(show, text){
  const info = $('#videoImportInfo');
  const cancel = $('#vCancelImport');
  if(info){
    info.style.display = show ? 'block' : 'none';
    if(show && text) info.textContent = text;
  }
  if(cancel) cancel.style.display = show ? 'inline-block' : 'none';
}
window.onNativeVideoImportProgress = function(percent, done, total){
  if(!$('#videoImportInfo')) return;
  const p = Number(percent);
  setVideoImportUI(true, '正在导入：' + (p >= 0 ? p + '%' : fmtSize(Number(done) || 0)) +
    (Number(total) > 0 ? ' · ' + fmtSize(Number(done) || 0) + ' / ' + fmtSize(Number(total)) : ''));
};
window.onNativeVideoImportCancelled = function(){
  setVideoImportUI(false);
  toast('已取消视频导入');
  log.info('用户取消视频导入');
};
window.onNativeVideoImportNotice = function(msg){
  if(msg) toast(msg);
  log.info('视频导入提示: ' + msg);
};
let nativeVideoCompress = null;
window.onNativeVideoPicked = function(name, url, size){
  setVideoImportUI(false);
  if(!$('#vName')){
    if(window.AndroidBridge && AndroidBridge.deleteVideo){ try{ AndroidBridge.deleteVideo(url); }catch(e){ /* ignore */ } }
    return;
  }
  tempVideo = { name: name || '视频', size: Number(size) || 0, url };
  renderVideoBox();
  log.info('视频已存入' + ((window.AndroidBridge && AndroidBridge.isDesktop) ? '电脑: ' : '手机: ') + (name || url));
  if(!(window.MenuMediaLibrary && MenuMediaLibrary.compressVideoFile && window.AndroidBridge && AndroidBridge.importVideoData) || !/^http:\/\/127\.0\.0\.1:\d+\/media\/videos\//.test(String(url))){
    toast((window.AndroidBridge && AndroidBridge.isDesktop) ? '视频已保存到电脑' : '视频已保存到手机');
    return;
  }
  (async()=>{
    try{
      if(Number(size) > 80 * 1024 * 1024){ toast('视频已保存到手机'); return; }
      setVideoImportUI(true, '正在压缩视频到 720P…');
      const resp = await fetch(url);
      if(!resp.ok) throw new Error('读取视频失败');
      const blob = await resp.blob();
      const file = new File([blob], name || 'video.mp4', { type: blob.type || 'video/mp4' });
      const vres = await withTimeout(MenuMediaLibrary.compressVideoFile(file, { timeoutMs: 30000 }), 35000, '视频压缩');
      if(!vres || !vres.compressed || !vres.dataUrl){ setVideoImportUI(false); toast('视频已保存到手机'); return; }
      const outName = String(name || '视频').replace(/\.[a-z0-9]+$/i, '') + (/\.mp4$/i.test(vres.mime || '') ? '.mp4' : '.webm');
      nativeVideoCompress = { originalUrl:url, name:outName, width:vres.width, height:vres.height };
      AndroidBridge.importVideoData('__compress__', outName, vres.dataUrl);
    }catch(e){
      setVideoImportUI(false);
      toast('视频已保存到手机（720P 压缩不可用）');
      log.warn('原生视频压缩回退原文件: ' + ((e && e.message) || e));
    }
  })();
};
window.onNativeVideoMigrated = function(dishId, url, name, size){
  if(dishId === '__compress__'){
    const pending = nativeVideoCompress; nativeVideoCompress = null;
    setVideoImportUI(false);
    if(!$('#vName')){ try{ if(window.AndroidBridge && AndroidBridge.deleteVideo) AndroidBridge.deleteVideo(url); }catch(_){ reportMenuError('dish-crud', _); } return; }
    tempVideo = { name: name || (pending && pending.name) || '视频', size: Number(size) || 0, url };
    renderVideoBox();
    toast('视频已压缩到 720P');
    if(pending && pending.originalUrl && pending.originalUrl !== url){ try{ if(window.AndroidBridge && AndroidBridge.deleteVideo) AndroidBridge.deleteVideo(pending.originalUrl); }catch(_){ reportMenuError('dish-crud', _); } }
    return;
  }
  migratingVideoIds.delete(dishId);
  const d = state.dishes.find(x => x.id === dishId);
  if(!d) return;
  d.video = { name: name || '视频', size: Number(size) || 0, url };
  save('dishes');
  renderDishes();
  log.info('旧视频已迁移到手机文件: ' + d.name);
};

const migratingVideoIds = new Set();

function migrateVideosToNative(){
  if(!window.AndroidBridge || !AndroidBridge.importVideoData) return;
  const pending = state.dishes.filter(d => d.video && d.video.data && !d.video.url && !migratingVideoIds.has(d.id));
  if(!pending.length) return;
  let index = 0;
  const next = ()=>{
    if(index >= pending.length) return;
    const d = pending[index++];
    migratingVideoIds.add(d.id);
    try{
      AndroidBridge.importVideoData(d.id, d.video.name || '视频', d.video.data);
    }catch(e){
      migratingVideoIds.delete(d.id);
      log.warn('旧视频迁移调用失败: ' + (e.message || e));
    }
    setTimeout(next, 300);
  };
  next();
}
let tempRating = 0;
let tempFavorite = false;
let tempIngredients = [];
let tempStepImages = [];
let pendingStepImageIndex = -1;

function openForm(id, draftPayload, draftId){
  editId = (draftPayload && draftPayload.editId) || id || null;
  currentDishDraftId = draftId || null;
  const base = { name:'', cat:state.cats[0]||'', tags:[], images:[], stepImages:[], url:'', steps:'', video:null, rating:0, favorite:false, servings:2, cookMinutes:0, difficulty:'easy', ingredients:[] };
  let d;
  if(draftPayload){
    d = Object.assign({}, base, draftPayload, {
      images: Array.isArray(draftPayload.images) ? draftPayload.images.slice() : [],
      stepImages: Array.isArray(draftPayload.stepImages) ? draftPayload.stepImages.slice() : [],
      ingredients: Array.isArray(draftPayload.ingredients) ? clone(draftPayload.ingredients) : [],
      video: draftPayload.video ? { ...draftPayload.video } : null,
      rating: Number(draftPayload.rating) || 0,
      favorite: !!draftPayload.favorite
    });
  }else if(id){
    d = state.dishes.find(x=>x.id===id) || base;
  }else{
    d = base;
  }
  tempImages = [...(d.images||[])];
  tempStepImages = Array.isArray(d.stepImages) ? d.stepImages.slice(0,30).map(x=>typeof x === 'string' ? x : '') : [];
  originalStepImages = tempStepImages.slice();
  pendingStepImageIndex = -1;
  tempVideo  = d.video ? { ...d.video } : null;
  originalVideoUrl = (draftPayload && typeof draftPayload.originalVideoUrl === 'string') ? draftPayload.originalVideoUrl : ((d.video && d.video.url) ? d.video.url : '');
  if(draftPayload && Array.isArray(draftPayload.originalStepImages)) originalStepImages = draftPayload.originalStepImages.slice(0,30);
  tempRating = d.rating || 0;
  tempFavorite = !!d.favorite;
  tempIngredients = clone(d.ingredients || []);

  const catOpts = state.cats.map(c=>
    `<option value="${esc(c)}" ${c===d.cat?'selected':''}>${esc(c)}</option>`
  ).join('');

  openModal(`
    <h3>${id?'编辑菜品':'添加菜品'}</h3>
    <span class="lbl">菜品图片 / 图文教程<span class="hint">第一张作为封面，其余作为教程图（步骤未单独配图时按顺序使用）</span></span>
    <div class="uploader" id="upBox"></div>
    <input type="file" id="fileInput" accept="image/*" multiple hidden>
    <p class="hint" style="margin:-12px 0 16px">上传的图片保存到手机磁盘；点缩略图上的「改名 / 目录」可修改文件名和保存文件夹。</p>
    <span class="lbl">教程视频</span>
    <div class="video-edit">
      <div class="vname" id="vName"></div>
      <div class="vrow">
        <button class="btn sm" id="vPick" type="button">选择视频</button>
        <button class="btn sm danger" id="vClear" type="button" style="display:none">移除</button>
        <button class="btn sm danger" id="vCancelImport" type="button" style="display:none">取消导入</button>
      </div>
      <div class="backup-info" id="videoImportInfo" style="display:none;margin-top:8px"></div>
      <input type="file" id="vFile" accept="video/*" hidden>
    </div>
    <label>菜名
      <input type="text" id="fName" value="${esc(d.name)}" placeholder="例如 番茄炒蛋" maxlength="100">
      <span class="field-error" id="fNameError" hidden></span>
    </label>
    <label>分类
      <select id="fCat">
        ${catOpts}
        <option value="__new" ${state.cats.length?'':'selected'}>＋ 新建分类</option>
      </select>
    </label>
    <label id="newCatLabel" style="display:${state.cats.length?'none':'block'}">新分类名称
      <input type="text" id="fNewCat" placeholder="例如 甜点" maxlength="20">
    </label>
    <label>标签<span class="hint">用逗号分隔</span>
      <input type="text" id="fTags" value="${esc((d.tags||[]).join(','))}" placeholder="快手, 下饭">
    </label>
    <label>评分</label>
    <div class="star-row" id="formStars">
      ${[1,2,3,4,5].map(i=>`<span class="star ${i<=tempRating?'on':''}" data-star="${i}">★</span>`).join('')}
      <span style="font-size:13px;color:var(--muted);margin-left:8px" id="starText">${tempRating?tempRating+' 星':'未评分'}</span>
    </div>
    <label style="display:flex;align-items:center;gap:8px;font-size:14px;color:var(--text);cursor:pointer">
      <input type="checkbox" id="fFav" ${tempFavorite?'checked':''}> 收藏（摇菜时优先）
    </label>
    <label>基准份量<span class="hint">人份，做饭模式可换算</span>
      <input type="number" id="fServings" min="1" max="20" step="1" value="${d.servings||2}">
    </label>
    <label>耗时<span class="hint">分钟</span>
      <input type="number" id="fCookMinutes" min="0" max="600" step="1" value="${d.cookMinutes||0}">
    </label>
    <label>难度
      <select id="fDifficulty">
        <option value="easy" ${(!d.difficulty||d.difficulty==='easy')?'selected':''}>简单</option>
        <option value="medium" ${d.difficulty==='medium'?'selected':''}>中等</option>
        <option value="hard" ${d.difficulty==='hard'?'selected':''}>较难</option>
      </select>
    </label>
    <span class="lbl" style="margin-top:16px">食材<span class="hint">用于购物清单汇总</span></span>
    <div id="ingParseBox"></div>
    <div id="ingBox"></div>
    <div class="ing-cost-summary" id="ingCostSummary" hidden></div>
    <div class="row" style="margin-top:6px">
      <input type="text" id="ingName" placeholder="食材名，如 番茄" style="flex:1" maxlength="50">
      <input type="text" id="ingAmount" placeholder="用量，如 2个" style="flex:0 0 110px" maxlength="30">
      <button class="btn sm" id="ingAdd" type="button">添加</button>
    </div>
    <label style="margin-top:16px">教程链接
      <input type="text" id="fUrl" value="${esc(d.url||'')}" placeholder="https://…" maxlength="2000">
      <span class="field-error" id="fUrlError" hidden></span>
    </label>
    <label>图文教程 / 步骤
      <textarea id="fSteps" rows="4" placeholder="1. 番茄切块&#10;2. 鸡蛋打散…" maxlength="10000">${esc(d.steps||'')}</textarea>
    </label>
    <span class="lbl">步骤配图<span class="hint">可选：为每一步单独添加图片教程，最多 30 步</span></span>
    <div id="stepImgBox" class="step-edit-list"></div>
    <input type="file" id="stepImgFile" accept="image/*" hidden>
    <div class="actions">
      <button class="btn" id="fCancel">取消</button>
      <button class="btn primary" id="fSave">保存</button>
    </div>
  `);
  renderUploader();
  renderVideoBox();
  renderIngredientsInForm();
  bindIngredientTextParser();
  renderStepImagesInForm();

  $('#fCat').onchange = ()=>{
    $('#newCatLabel').style.display = $('#fCat').value==='__new' ? 'block' : 'none';
    if($('#fCat').value==='__new') setTimeout(()=>$('#fNewCat').focus(),50);
  };
  $('#fileInput').onchange = async e=>{
    pendingStepImageIndex = -1;
    const files = [...e.target.files];
    await withLoading('处理图片...', async ()=>{
      for(const f of files){
        try {
          const cimg = window.MenuMediaLibrary && MenuMediaLibrary.compressImageFile ? await MenuMediaLibrary.compressImageFile(f) : { dataUrl: await compressImage(f) };
          tempImages.push(cimg.dataUrl);
        }
        catch(err){ log.error('图片读取失败: ' + (err.message||err)); toast('图片读取失败'); }
      }
      renderUploader();
      renderStepImagesInForm();
    });
    e.target.value = '';
  };
  $('#stepImgFile').onchange = async e=>{
    const f = e.target.files[0];
    const idx = pendingStepImageIndex;
    pendingStepImageIndex = -1;
    e.target.value = '';
    if(!f || idx < 0) return;
    const stepCount = parseTutorialStepTexts($('#fSteps') ? $('#fSteps').value : '').slice(0,30).length;
    if(idx >= stepCount){ toast('步骤已变化，请重新为当前步骤添加图片'); renderStepImagesInForm(); return; }
    await withLoading('处理步骤图片...', async ()=>{
      try{
        const data = (window.MenuMediaLibrary && MenuMediaLibrary.compressImageFile) ? (await withTimeout(MenuMediaLibrary.compressImageFile(f), 15000, '步骤图片压缩')).dataUrl : await withTimeout(compressImage(f), 15000, '步骤图片压缩');
        const old = tempStepImages[idx];
        tempStepImages[idx] = data;
        renderStepImagesInForm();
        if(old && old !== data && !originalStepImages.includes(old) && !isStepImageStillReferenced(old)) safeDeleteImage(old);
        toast('已添加步骤 ' + (idx + 1) + ' 配图');
        if(typeof scheduleDishDraft === 'function') scheduleDishDraft();
      }catch(err){
        log.error('步骤图片读取失败: ' + (err.message||err));
        toast('步骤图片读取失败');
      }
    });
  };
  $('#vPick').onclick = ()=>{
    if(window.AndroidBridge && AndroidBridge.pickVideo){
      setVideoImportUI(true, '请选择视频，正在检查存储空间…');
      try{ AndroidBridge.pickVideo(); }catch(e){ setVideoImportUI(false); toast('无法打开视频选择器'); }
      return;
    }
    $('#vFile').click();
  };
  $('#vCancelImport').onclick = ()=>{
    try{
      if(window.AndroidBridge && AndroidBridge.cancelVideoImport){
        AndroidBridge.cancelVideoImport();
        setVideoImportUI(true, '正在取消…');
      }
    }catch(e){ /* ignore */ }
  };
  $('#vFile').onchange = async e=>{
    const f = e.target.files[0];
    if(!f) return;
    if(f.size > 64*1024*1024){
      toast('浏览器模式最多读取 64MB 视频；大视频请用 Android App 的「选择视频」');
      e.target.value='';
      return;
    }
    if(f.size > 20*1024*1024){
      if(!confirm('视频约 ' + fmtSize(f.size) + '，浏览器模式需载入内存，可能较慢。仍要添加吗？')) {
        e.target.value=''; return;
      }
    }
    await withLoading('读取视频...', async ()=>{
      try{
        let vres = null;
        if(window.MenuMediaLibrary && MenuMediaLibrary.compressVideoFile){
          vres = await withTimeout(MenuMediaLibrary.compressVideoFile(f, { timeoutMs: 40000 }), 45000, '视频压缩');
        }
        const data = (vres && vres.dataUrl) ? vres.dataUrl : await withTimeout(readAsDataURL(f), 30000, '视频读取');
        const outName = (vres && vres.compressed) ? f.name.replace(/\.[a-z0-9]+$/i, '') + (/\.mp4$/i.test(vres.mime || '') ? '.mp4' : '.webm') : f.name;
        tempVideo = { name: outName, size: (vres && vres.compressed ? (vres.size || Math.round(data.length * 0.75)) : f.size), data, width: vres && vres.width, height: vres && vres.height, compressed: !!(vres && vres.compressed) };
        renderVideoBox();
        if(vres && vres.compressed) toast('视频已压缩到 ' + vres.width + '×' + vres.height + '（720P 上限）');
      }catch(err){ log.error('视频读取失败: ' + (err.message||err)); toast('视频读取失败'); }
    });
    e.target.value = '';
  };
  $('#vClear').onclick = ()=>{
    // 不在编辑中直接删文件：保存时清理旧视频，取消时按“草稿/直接退出”决定是否清理新视频
    tempVideo = null;
    renderVideoBox();
    if(typeof scheduleDishDraft === 'function') scheduleDishDraft();
  };
  $$('#formStars .star').forEach(st=>{
    st.onclick = ()=>{
      tempRating = +st.dataset.star;
      $$('#formStars .star').forEach(s=>s.classList.toggle('on', +s.dataset.star <= tempRating));
      $('#starText').textContent = tempRating + ' 星';
    };
  });
  $('#ingAdd').onclick = ()=>{
    const name = $('#ingName').value.trim();
    const amount = $('#ingAmount').value.trim();
    if(!name){ toast('请填写食材名'); return; }
    if(tempIngredients.length >= 50){ toast('食材最多 50 条'); return; }
    tempIngredients.push({ name: name.slice(0,50), amount: amount.slice(0,30) });
    $('#ingName').value = '';
    $('#ingAmount').value = '';
    $('#ingName').focus();
    renderIngredientsInForm();
    if(typeof scheduleDishDraft === 'function') scheduleDishDraft();
  };
  $('#ingName').addEventListener('keydown', e=>{
    if(e.key === 'Enter'){ e.preventDefault(); $('#ingAdd').click(); }
  });
  $('#ingAmount').addEventListener('keydown', e=>{
    if(e.key === 'Enter'){ e.preventDefault(); $('#ingAdd').click(); }
  });
  $('#fSteps').addEventListener('input', ()=>{
    renderStepImagesInForm();
    if(typeof scheduleDishDraft === 'function') scheduleDishDraft();
  });
  $('#fServings').addEventListener('input', ()=>{
    if(window.MenuIngredientEditor) window.MenuIngredientEditor.refreshSummary($('#ingCostSummary'), tempIngredients);
    if(typeof scheduleDishDraft === 'function') scheduleDishDraft();
  });
  $('#fCancel').onclick = ()=>{ handleDishCancel(); };
  $('#fSave').onclick = saveDish;
  modalOnDismiss = ()=>{ if(!dishExitBusy) handleDishExitAfterClose(); };
  if(!editId && !draftPayload) restoreDishDraft();
}
const DISH_DRAFT_KEY = 'menu-dish-draft-v1';
let dishDraftTimer = null;
function collectDishDraft(){
  if(!$('#fName')) return null;
  return {
    name:$('#fName').value, cat:$('#fCat') ? $('#fCat').value : '',
    newCat:$('#fNewCat') ? $('#fNewCat').value : '',
    tags:$('#fTags') ? $('#fTags').value : '',
    url:$('#fUrl') ? $('#fUrl').value : '',
    steps:$('#fSteps') ? $('#fSteps').value : '',
    servings:$('#fServings') ? $('#fServings').value : 2,
    cookMinutes:$('#fCookMinutes') ? $('#fCookMinutes').value : 0,
    difficulty:$('#fDifficulty') ? $('#fDifficulty').value : 'easy',
    ingredients: clone(tempIngredients || []),
    updatedAt: Date.now()
  };
}
function scheduleDishDraft(){
  if(editId) return;
  if(dishDraftTimer) clearTimeout(dishDraftTimer);
  dishDraftTimer = setTimeout(()=>{
    try{ const draft = collectDishDraft(); if(draft && draft.name.trim()) safeLS.set(DISH_DRAFT_KEY, JSON.stringify(draft)); }catch(e){ /* ignore */ }
  }, 400);
}
function clearDishDraft(){
  if(dishDraftTimer){ clearTimeout(dishDraftTimer); dishDraftTimer = null; }
  try{ safeLS.remove(DISH_DRAFT_KEY); }catch(e){ /* ignore */ }
}
function restoreDishDraft(){
  try{
    const draft = safeParseJSON(safeLS.get(DISH_DRAFT_KEY), null);
    if(!draft || !draft.updatedAt) return;
    if(Date.now() - draft.updatedAt > 7 * 86400000){ clearDishDraft(); return; }
    if(!$('#fName') || $('#fName').value.trim()) return;
    const set=(sel,val)=>{ const el=$(sel); if(el && val != null) el.value = val; };
    set('#fName', draft.name); set('#fTags', draft.tags); set('#fUrl', draft.url);
    set('#fSteps', draft.steps); set('#fServings', draft.servings);
    set('#fCookMinutes', draft.cookMinutes); set('#fDifficulty', draft.difficulty);
    if(draft.cat) set('#fCat', draft.cat);
    if(Array.isArray(draft.ingredients) && draft.ingredients.length){
      tempIngredients = draft.ingredients; renderIngredientsInForm();
    }
    if(typeof renderStepImagesInForm === 'function') renderStepImagesInForm();
    toast('已恢复上次未保存的草稿');
    log.info('恢复菜品草稿');
  }catch(e){ log.warn('恢复草稿失败: ' + (e.message||e)); }
}

function validateDishForm(){
  const name = $('#fName').value.trim();
  if(!name) return { ok:false, msg:'请填写菜名', field:'fName', error:'fNameError' };
  if(name.length > 100) return { ok:false, msg:'菜名太长（最多 100 字）', field:'fName', error:'fNameError' };
  let cat = $('#fCat').value;
  if(cat === '__new'){
    cat = $('#fNewCat').value.trim();
    if(!cat) return { ok:false, msg:'请输入新分类名称', field:'fNewCat', error:'fCatError' };
    if(cat.length > 20) return { ok:false, msg:'分类名称太长', field:'fNewCat', error:'fCatError' };
  }
  const url = $('#fUrl').value.trim();
  if(url && !/^https?:\/\//i.test(url)) return { ok:false, msg:'教程链接需以 http:// 或 https:// 开头', field:'fUrl', error:'fUrlError' };
  return { ok:true, name, cat, url };
}

function bindIngredientTextParser(){
  if(!window.MenuIngredientParser || !MenuIngredientParser.bindDishEditor) return;
  MenuIngredientParser.bindDishEditor({
    box:$('#ingParseBox'), getList:()=>tempIngredients,
    setList:list=>{ tempIngredients = list; }, render:renderIngredientsInForm, toast:toast,
    onChanged:()=>{ if(typeof scheduleDishDraft === 'function') scheduleDishDraft(); }
  });
}
function renderIngredientsInForm(){
  const box = $('#ingBox');
  if(!box || !window.MenuIngredientEditor) return;
  window.MenuIngredientEditor.render({
    box, summary:$('#ingCostSummary'), list:tempIngredients,
    onRemove:i=>{ tempIngredients.splice(i, 1); renderIngredientsInForm(); if(typeof scheduleDishDraft === 'function') scheduleDishDraft(); },
    onChanged:()=>{ if(typeof scheduleDishDraft === 'function') scheduleDishDraft(); },
    onInvalid:msg=>{ toast(msg); }
  });
}
function renderVideoBox(){
  const nameEl = $('#vName');
  const clearBtn = $('#vClear');
  if(!nameEl) return;
  if(tempVideo){
    nameEl.innerHTML = `<span>🎬 ${esc(tempVideo.name || '视频')}</span>
      <span style="color:var(--faint)"> · ${fmtSize(tempVideo.size)}</span>`;
    clearBtn.style.display = 'inline-block';
  }else{
    nameEl.innerHTML = '<span class="none">尚未添加视频</span>';
    clearBtn.style.display = 'none';
  }
}
