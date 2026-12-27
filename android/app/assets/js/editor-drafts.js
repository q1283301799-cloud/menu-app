/* Menu App v3.158 — 编辑器退出/草稿箱桥接（菜品 / 日记 / 备忘）
   拆分自 dish-crud / diary-module / app-core，避免单文件预算因草稿功能膨胀。 */
(function(){
  'use strict';
  function todayStr(){
    try{ if(window.TimeUtil && TimeUtil.today) return TimeUtil.today(); }catch(_){ reportMenuError('editor-drafts', _); }
    return new Date().toISOString().slice(0,10);
  }
  let exitBusy = false;
  const ctx = {
    getPhotos: ()=>[],
    setPhotos: ()=>{},
    getOriginal: ()=>[],
    setOriginal: ()=>{},
    setExitBusy: ()=>{}
  };
  function syncDiaryCtx(){
    if(window.__diaryEditorCtx) Object.assign(ctx, window.__diaryEditorCtx);
  }
function collectDishDraftFull(){
  return {
    editId: editId || '',
    draftId: currentDishDraftId || '',
    payload: {
      editId: editId || '',
      name: $('#fName') ? $('#fName').value : '',
      cat: $('#fCat') ? $('#fCat').value : '',
      newCat: $('#fNewCat') ? $('#fNewCat').value : '',
      tags: $('#fTags') ? $('#fTags').value : '',
      url: $('#fUrl') ? $('#fUrl').value : '',
      steps: $('#fSteps') ? $('#fSteps').value : '',
      servings: $('#fServings') ? $('#fServings').value : 2,
      cookMinutes: $('#fCookMinutes') ? $('#fCookMinutes').value : 0,
      difficulty: $('#fDifficulty') ? $('#fDifficulty').value : 'easy',
      ingredients: clone(tempIngredients || []),
      images: (tempImages || []).slice(),
      stepImages: (tempStepImages || []).slice(),
      originalStepImages: (originalStepImages || []).slice(),
      originalVideoUrl: originalVideoUrl || '',
      video: tempVideo ? { ...tempVideo } : null,
      rating: Number(tempRating) || 0,
      favorite: !!tempFavorite,
      updatedAt: Date.now()
    }
  };
}
function reopenDishFromSnapshot(snapshot){
  if(!snapshot) return;
  openForm(snapshot.editId || null, snapshot.payload, snapshot.draftId || null);
}
function cleanupDishSnapshotMedia(snapshot){
  if(!snapshot || !snapshot.payload) return;
  const p = snapshot.payload;
  const urls = [];
  (p.images || []).forEach(u=>urls.push(u));
  (p.stepImages || []).forEach(u=>{ if(u) urls.push(u); });
  if(p.video && p.video.url) urls.push(p.video.url);
  const keep = new Set([].concat(p.originalStepImages || [], p.originalVideoUrl ? [p.originalVideoUrl] : []));
  const lib = window.MenuMediaLibrary;
  urls.forEach(u=>{
    if(!u || keep.has(u)) return;
    if(lib && typeof lib.deleteIfUnreferenced === 'function'){ try{ lib.deleteIfUnreferenced(u); }catch(_){ reportMenuError('editor-drafts', _); } }
    else if(typeof safeDeleteImage === 'function'){ safeDeleteImage(u); }
  });
}
async function resolveDishExit(snapshot, alreadyClosed){
  if(dishExitBusy) return;
  dishExitBusy = true;
  let choice = 'discard';
  if(window.MenuDrafts && typeof MenuDrafts.askExitChoice === 'function'){
    choice = await MenuDrafts.askExitChoice({ title: '退出菜品编辑', message: '退出前是否把当前菜品内容（含图片、步骤图、视频）保存到菜品草稿箱？' });
  }
  if(choice === 'cancel'){
    dishExitBusy = false;
    if(alreadyClosed) reopenDishFromSnapshot(snapshot);
    return;
  }
  if(choice === 'draft' && window.MenuDrafts){
    const name = String(snapshot.payload.name || '').trim();
    const rec = MenuDrafts.save('dish', {
      id: snapshot.draftId || undefined,
      title: name || '未命名菜品草稿',
      subtitle: (snapshot.payload.ingredients || []).length ? '食材 ' + snapshot.payload.ingredients.length + ' 项' : '菜品草稿',
      payload: snapshot.payload,
      sourceId: snapshot.editId || ''
    });
    currentDishDraftId = rec && rec.id ? rec.id : currentDishDraftId;
    toast('已保存到菜品草稿箱');
  }else{
    if(snapshot.draftId && window.MenuDrafts){ try{ MenuDrafts.remove(snapshot.draftId, { deleteMedia:false }); }catch(_){ reportMenuError('editor-drafts', _); } }
    cleanupDishSnapshotMedia(snapshot);
    toast('已放弃编辑');
  }
  clearDishDraft();
  modalOnDismiss = null;
  tempVideo = null;
  originalVideoUrl = '';
  tempImages = [];
  tempStepImages = [];
  originalStepImages = [];
  originalVideoUrl = '';
  pendingStepImageIndex = -1;
  currentDishDraftId = null;
  if(!alreadyClosed) closeModal();
  dishExitBusy = false;
  try{ if(typeof renderDishes === 'function') renderDishes(); }catch(_){ reportMenuError('editor-drafts', _); }
  try{ if(typeof MenuMediaLibrary !== 'undefined' && MenuMediaLibrary.renderSummary) MenuMediaLibrary.renderSummary(); }catch(_){ reportMenuError('editor-drafts', _); }
}
function handleDishCancel(){
  resolveDishExit(collectDishDraftFull(), false);
}
function handleDishExitAfterClose(){
  if(dishExitBusy) return;
  resolveDishExit(collectDishDraftFull(), true);
}

  function collectDiaryEditorSnapshot(){
    syncDiaryCtx();
    const $ = (x)=>document.querySelector(x);
    const dishSel = $('#diaryDish');
    const dish = dishSel ? (state.dishes || []).find(x=>x.id === dishSel.value) : null;
    const dishName = dish ? dish.name : (($('#diaryDishName') && $('#diaryDishName').value.trim()) || '');
    const dateVal = $('#diaryDate') ? $('#diaryDate').value : '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateVal) ? dateVal : todayStr();
    const titleVal = ($('#diaryTitle') && $('#diaryTitle').value.trim()) || '';
    const title = titleVal || (dishName ? dishName + ' 烹饪日记' : '烹饪日记');
    const existing = (window.__diaryEditingId && (state.diary || []).find(x=>x.id === window.__diaryEditingId)) || null;
    return {
      id: existing ? existing.id : '',
      date, title,
      dishId: dish ? dish.id : '',
      dishName,
      cookTime: Math.max(0, Math.min(1440, Math.round(Number($('#diaryCookTime') && $('#diaryCookTime').value) || 0))),
      rating: Math.max(0, Math.min(5, Math.round(Number($('#diaryRating') && $('#diaryRating').value) || 0))),
      content: ($('#diaryContent') && $('#diaryContent').value || '').slice(0, 5000),
      photos: ctx.getPhotos().slice(0, 9),
      draft: true,
      sourceSessionId: existing ? (existing.sourceSessionId || '') : '',
      createdAt: existing ? (existing.createdAt || Date.now()) : Date.now(),
      updatedAt: Date.now(),
      _originalPhotos: ctx.getOriginal().slice()
    };
  }
  function cleanupNewDiaryPhotos(snapshot){
    syncDiaryCtx();
    if(!snapshot) return;
    const keep = new Set(snapshot._originalPhotos || []);
    (snapshot.photos || []).forEach(u=>{
      if(u && !keep.has(u) && window.MenuMediaLibrary){ try{ MenuMediaLibrary.deleteIfUnreferenced(u); }catch(_){ reportMenuError('editor-drafts', _); } }
    });
  }
  function saveDiaryDraftSnapshot(snapshot){
    syncDiaryCtx();
    if(window.MenuDiary && MenuDiary.ensureDiaryState) MenuDiary.ensureDiaryState();
    const id = snapshot.id || ((typeof uid === 'function') ? uid() : ('dr_' + Date.now().toString(36) + Math.random().toString(36).slice(2,7)));
    const existing = (state.diary || []).find(x=>x.id === id);
    const entry = {
      id, date:snapshot.date, title:snapshot.title, dishId:snapshot.dishId, dishName:snapshot.dishName,
      cookTime:snapshot.cookTime, rating:snapshot.rating, content:snapshot.content, photos:(snapshot.photos || []).slice(0,9),
      draft:true, sourceSessionId:snapshot.sourceSessionId || '', createdAt:(existing && existing.createdAt) || snapshot.createdAt || Date.now(), updatedAt:Date.now()
    };
    if(existing) Object.assign(existing, entry); else state.diary.push(entry);
    if(state.diary.length > 2000) state.diary = state.diary.slice(-2000);
    save('diary');
    return entry;
  }
  async function resolveDiaryExit(snapshot, alreadyClosed){
    syncDiaryCtx();
    if(exitBusy) return;
    exitBusy = true;
    let choice = 'discard';
    if(window.MenuDrafts && typeof MenuDrafts.askExitChoice === 'function'){
      choice = await MenuDrafts.askExitChoice({ title: '退出日记编辑', message: '退出前是否把当前日记内容（含文字和照片）保存到日记草稿箱？' });
    }
    if(choice === 'cancel'){
      exitBusy = false;
      if(alreadyClosed && window.MenuDiary) window.MenuDiary.openDiaryEditor(snapshot.id || null, snapshot);
      return;
    }
    if(choice === 'draft'){
      saveDiaryDraftSnapshot(snapshot);
      toast('已保存到日记草稿箱');
    }else{
      cleanupNewDiaryPhotos(snapshot);
      toast('已放弃编辑');
    }
    ctx.setPhotos([]); ctx.setOriginal([]);
    window.__diaryEditingId = '';
    modalOnDismiss = null;
    if(!alreadyClosed) closeModal();
    exitBusy = false;
    renderDiaryPage();
    try{ if(typeof MenuMediaLibrary !== 'undefined' && MenuMediaLibrary.renderSummary) MenuMediaLibrary.renderSummary(); }catch(_){ reportMenuError('editor-drafts', _); }
  }
  function handleDiaryCancel(){ resolveDiaryExit(collectDiaryEditorSnapshot(), false); }
  function handleDiaryExitAfterClose(){ if(!exitBusy) resolveDiaryExit(collectDiaryEditorSnapshot(), true); }
function collectMemoDraftSnapshot(){
  const titleEl = $('#memoTitle');
  const contentEl = $('#memoContent');
  const fileEl = $('#memoFileName');
  const tagsEl = $('#memoTags');
  const fontEl = $('#memoFontSize');
  return {
    id: memoEditingId || '',
    title: titleEl ? titleEl.value : (memoDraft && memoDraft.title) || '',
    content: contentEl ? contentEl.value : (memoDraft && memoDraft.content) || '',
    fileName: fileEl ? fileEl.value : (memoDraft && memoDraft.fileName) || '',
    tags: tagsEl ? tagsEl.value.split(/[,，、\s]+/).map(x=>x.trim()).filter(Boolean).slice(0,12) : ((memoDraft && memoDraft.tags) || []),
    fontSize: fontEl ? fontEl.value : (memoDraft && memoDraft.fontSize) || 'normal',
    color: (memoDraft && memoDraft.color) || 'default',
    createdAt: (memoDraft && memoDraft.createdAt) || Date.now(),
    updatedAt: Date.now(),
    _draftId: memoDraftRecordId || ''
  };
}
function reopenMemoFromSnapshot(snapshot){
  if(!snapshot) return;
  openMemoForm(snapshot.id || null, snapshot, snapshot._draftId || null);
}
async function resolveMemoExit(snapshot, alreadyClosed){
  if(memoExitBusy) return;
  memoExitBusy = true;
  let choice = 'discard';
  if(window.MenuDrafts && typeof MenuDrafts.askExitChoice === 'function'){
    choice = await MenuDrafts.askExitChoice({ title: '退出备忘编辑', message: '退出前是否把当前备忘内容保存到备忘草稿箱？' });
  }
  if(choice === 'cancel'){
    memoExitBusy = false;
    if(alreadyClosed) reopenMemoFromSnapshot(snapshot);
    return;
  }
  if(choice === 'draft' && window.MenuDrafts){
    const rec = MenuDrafts.save('memo', {
      id: snapshot._draftId || undefined,
      title: String(snapshot.title || '').trim() || '未命名备忘草稿',
      subtitle: String(snapshot.content || '').slice(0, 80),
      payload: snapshot,
      sourceId: snapshot.id || ''
    });
    memoDraftRecordId = rec && rec.id ? rec.id : memoDraftRecordId;
    toast('已保存到备忘草稿箱');
  }else{
    if(snapshot._draftId && window.MenuDrafts){ try{ MenuDrafts.remove(snapshot._draftId, { deleteMedia:false }); }catch(_){ reportMenuError('editor-drafts', _); } }
    toast('已放弃编辑');
  }
  modalOnDismiss = null;
  memoDraftRecordId = null;
  if(!alreadyClosed) closeModal();
  memoExitBusy = false;
  try{ if(typeof renderMemos === 'function') renderMemos(); }catch(_){ reportMenuError('editor-drafts', _); }
}
function handleMemoCancel(){ resolveMemoExit(collectMemoDraftSnapshot(), false); }
function handleMemoExitAfterClose(){ if(!memoExitBusy) resolveMemoExit(collectMemoDraftSnapshot(), true); }
function openMemoDraft(draft){
  if(!draft) return;
  const p = Object.assign({}, draft.payload || {});
  if(!p.id && draft.sourceId) p.id = draft.sourceId;
  openMemoForm(p.id || null, p, draft.id);
}
$('#memoDraftsBtn') && ($('#memoDraftsBtn').onclick = ()=>{ if(window.MenuDrafts) MenuDrafts.openLibrary('memo'); });

  window.handleDishCancel = handleDishCancel;
  window.handleDishExitAfterClose = handleDishExitAfterClose;
  window.handleDiaryCancel = handleDiaryCancel;
  window.handleDiaryExitAfterClose = handleDiaryExitAfterClose;
  window.handleMemoCancel = handleMemoCancel;
  window.handleMemoExitAfterClose = handleMemoExitAfterClose;
  window.openMemoDraft = openMemoDraft;
})();
