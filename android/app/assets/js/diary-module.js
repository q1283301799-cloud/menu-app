function diaryThumbUrl(url){
  url = String(url || '');
  if(!/\/media\//.test(url) || /[?&]thumb=1/.test(url)) return url;
  return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'thumb=1';
}
/* Menu App v3.135 — 烹饪日记模块（Stage 3 从 menu-modules.js 拆出）
   对外：window.MenuDiary + 兼容旧全局 mmRenderDiary / mmOpenDiary / mmCreateDiaryDraft / mmDiaryPhoto。
   平台能力：原生选图经 MenuMedia（PlatformBridge），照片保存经 MenuMedia 队列。 */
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

  /* ---------------- v3.113 烹饪日记 ---------------- */
  function ensureDiaryState(){
    if(!Array.isArray(state.diary)) state.diary = [];
    if(!Array.isArray(state.wallImages)) state.wallImages = [];
    if(!state.diary.every(d=>d && typeof d === 'object' && d.id)) state.diary = state.diary.map(d=>d && typeof d === 'object' && d.id ? d : { id:uidSafe(), date:today(), title:'烹饪日记', dishName:'', cookTime:0, rating:0, content:'', photos:[], createdAt:Date.now(), updatedAt:Date.now() });
  }
  let diaryDraftPhotos = [];
  let diaryOriginalPhotos = [];
  let diaryExitBusy = false;
  window.__diaryEditorCtx = {
    getPhotos: ()=>diaryDraftPhotos.slice(),
    setPhotos: (v)=>{ diaryDraftPhotos = Array.isArray(v) ? v.slice() : []; },
    getOriginal: ()=>diaryOriginalPhotos.slice(),
    setOriginal: (v)=>{ diaryOriginalPhotos = Array.isArray(v) ? v.slice() : []; },
    setExitBusy: (v)=>{ diaryExitBusy = !!v; }
  };
  function saveDiaryPhotoData(dataUrl){
    return window.MenuMedia.saveDiaryPhotoData(dataUrl);
  }
  function diaryListSorted(){
    ensureDiaryState();
    return (state.diary || []).slice().sort((a,b)=>String(b.date || '').localeCompare(String(a.date || '')) || (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
  }
  function diaryStatsCompute(){
    const list = diaryListSorted();
    const avg = list.length ? (list.reduce((s,d)=>s + (Number(d.rating) || 0), 0) / list.filter(d=>Number(d.rating) > 0).length || 0) : 0;
    const rated = list.filter(d=>Number(d.rating) > 0);
    const avgTaste = rated.length ? (rated.reduce((s,d)=>s + Number(d.rating), 0) / rated.length).toFixed(1) : '--';
    const dishCount = {};
    list.forEach(d=>{ const n = String(d.dishName || '').trim(); if(n) dishCount[n] = (dishCount[n] || 0) + 1; });
    const top = Object.keys(dishCount).sort((a,b)=>dishCount[b] - dishCount[a])[0] || '—';
    return { total:list.length, photos:list.reduce((n,d)=>n + ((d.photos || []).length), 0), avgTaste, top, minutes:list.reduce((s,d)=>s + (Number(d.cookTime) || 0), 0) };
  }
  function renderDiaryEditorPhotos(){
    const box = $('#diaryEditorPhotos'); if(!box) return;
    if(!diaryDraftPhotos.length){ box.innerHTML = '<span class="hint" style="margin:0">还没有照片，点上方「添加照片」</span>'; return; }
    box.innerHTML = diaryDraftPhotos.map((url, i)=>`<div class="diary-editor-photo"><img src="${esc(url)}" alt="日记照片 ${i+1}"><button type="button" data-diary-photo-del="${i}" aria-label="删除照片 ${i+1}">×</button></div>`).join('');
    box.querySelectorAll('[data-diary-photo-del]').forEach(b=>b.onclick=()=>{ diaryDraftPhotos.splice(Number(b.dataset.diaryPhotoDel), 1); renderDiaryEditorPhotos(); });
  }
  function openDiaryEditor(id, snapshot){
    ensureDiaryState();
    const existing = id ? state.diary.find(x=>x.id === id) : null;
    const d = snapshot ? Object.assign({}, snapshot) : existing;
    window.__diaryEditingId = (existing && existing.id) || (d && d.id) || '';
  const sourcePhotos = (d && Array.isArray(d.photos)) ? d.photos.slice(0, 9) : [];
    diaryDraftPhotos = sourcePhotos.slice();
    diaryOriginalPhotos = (snapshot && Array.isArray(snapshot._originalPhotos)) ? snapshot._originalPhotos.slice() : sourcePhotos.slice();
    const dishes = state.dishes || [];
    const dishOptions = '<option value="">自定义 / 暂不关联菜品</option>' + dishes.map(x=>`<option value="${esc(x.id)}" ${d && d.dishId === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
    openModal(`<h3>${d ? '编辑日记' : '写烹饪日记'}</h3>
      <label>日期<input type="date" id="diaryDate" value="${esc((d && d.date) || today())}"></label>
      <label>标题<input type="text" id="diaryTitle" maxlength="100" value="${esc((d && d.title) || '')}" placeholder="例如：周末红烧肉"></label>
      <label>关联菜品<select id="diaryDish">${dishOptions}</select></label>
      <label>菜名（未关联菜品时填写）<input type="text" id="diaryDishName" maxlength="100" value="${esc((d && d.dishName) || '')}" placeholder="例如：红烧肉"></label>
      <div class="rand-fields" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">
        <label>耗时（分钟）<input type="number" id="diaryCookTime" min="0" max="1440" step="1" value="${Number(d && d.cookTime) || 0}"></label>
        <label>评分（0–5 星）<input type="number" id="diaryRating" min="0" max="5" step="1" value="${Number(d && d.rating) || 0}"></label>
      </div>
      <label>心得 / 做法记录<textarea id="diaryContent" rows="4" maxlength="5000" placeholder="今天做得怎么样？火候、调味、下次改进…">${esc((d && d.content) || '')}</textarea></label>
      <div class="row" style="margin:8px 0 0"><span class="lbl" style="margin:0">成品照片</span><span class="sp"></span><button class="btn sm" id="diaryAddPhoto" type="button">＋ 添加照片</button><input type="file" id="diaryPhotoFile" accept="image/*" multiple hidden></div>
      <div class="diary-editor-photos" id="diaryEditorPhotos"></div>
      <div class="actions"><button class="btn" id="diaryCancelBtn" type="button">取消</button><button class="btn primary" id="diarySaveBtn" type="button">保存日记</button></div>`);
    renderDiaryEditorPhotos();
    $('#diaryCancelBtn').onclick = ()=>{ handleDiaryCancel(); };
    modalOnDismiss = ()=>{ handleDiaryExitAfterClose(); };
    $('#diaryAddPhoto').onclick = ()=>{
      // v3.131: Android 端改走原生 SAF 选图（pickImage 支持多选，取消/失败有明确回调），不再依赖 WebView 文件输入
      const media = window.MenuMedia;
      if(media && media.nativeImagePickAvailable()){
        if(media.hasNativeImagePickJob()) return;
        const btn = $('#diaryAddPhoto'); if(btn){ btn.disabled = true; btn.textContent = '选择图片中…'; }
        media.beginNativeImagePick({
          type: 'diary',
          onPicked: (name, url)=>{
            if(!url) return;
            if(!$('#diaryEditorPhotos')){ if(typeof safeDeleteImage === 'function') safeDeleteImage(url); return; }
            if(diaryDraftPhotos.length >= 9){
              toast('每篇日记最多 9 张照片');
              if(typeof safeDeleteImage === 'function') safeDeleteImage(url);
              return;
            }
            diaryDraftPhotos.push(url);
            renderDiaryEditorPhotos();
          },
          onDone: (ok, fail, err)=>{
            const b = $('#diaryAddPhoto'); if(b){ b.disabled = false; b.textContent = '＋ 添加照片'; }
            if($('#diaryEditorPhotos')) renderDiaryEditorPhotos();
            if(ok > 0) toast('已添加照片 ' + ok + ' 张' + (fail ? '，失败 ' + fail + ' 张' : ''));
            else if(fail > 0 || (err && err !== 'cancelled' && err !== 'empty')) toast('照片保存失败：' + (err || '请重试'));
          },
          onError: (e)=>{
            const b = $('#diaryAddPhoto'); if(b){ b.disabled = false; b.textContent = '＋ 添加照片'; }
            toast('无法打开图片选择器：' + ((e && e.message) || e || '未知错误'));
          }
        });
        return;
      }
      $('#diaryPhotoFile').click();
    };
    $('#diaryPhotoFile').onchange = async e=>{
      const files = Array.from(e.target.files || []); e.target.value = '';
      if(!files.length) return;
      const btn = $('#diaryAddPhoto'); if(btn){ btn.disabled = true; btn.textContent = '处理中…'; }
      let ok = 0, failed = 0;
      try{
        for(const f of files){
          if(diaryDraftPhotos.length >= 9){ toast('每篇日记最多 9 张照片'); break; }
          try{
            const data = (window.MenuMediaLibrary && MenuMediaLibrary.compressImageFile) ? (await MenuMediaLibrary.compressImageFile(f)).dataUrl : await compressImage(f, 1000, 0.8);
            const url = await saveDiaryPhotoData(data);
            if(url){ diaryDraftPhotos.push(url); ok++; } else failed++;
          }catch(err){ failed++; }
        }
      }finally{ if(btn){ btn.disabled = false; btn.textContent = '＋ 添加照片'; } }
      renderDiaryEditorPhotos();
      if(ok) toast('已添加照片 ' + ok + ' 张' + (failed ? '，失败 ' + failed + ' 张' : ''));
      else if(failed) toast('照片保存失败，请重试');
    };
    $('#diarySaveBtn').onclick = ()=>{
      const sel = $('#diaryDish');
      const dish = dishes.find(x=>x.id === sel.value) || null;
      const dishName = dish ? dish.name : $('#diaryDishName').value.trim().slice(0, 100);
      const date = /^\d{4}-\d{2}-\d{2}$/.test($('#diaryDate').value) ? $('#diaryDate').value : today();
      const title = $('#diaryTitle').value.trim().slice(0, 100) || (dishName ? dishName + ' 烹饪日记' : '烹饪日记');
      const entry = {
        id: d ? d.id : uidSafe(),
        date, title,
        dishId: dish ? dish.id : '',
        dishName,
        cookTime: Math.max(0, Math.min(1440, Math.round(Number($('#diaryCookTime').value) || 0))),
        rating: Math.max(0, Math.min(5, Math.round(Number($('#diaryRating').value) || 0))),
        content: $('#diaryContent').value.slice(0, 5000),
        photos: diaryDraftPhotos.slice(0, 9),
        draft: false,
        sourceSessionId: (d && d.sourceSessionId) || '',
        createdAt: (d && d.createdAt) || Date.now(),
        updatedAt: Date.now()
      };
      if(d && d.id){
        const target = state.diary.find(x=>x.id === d.id);
        if(target) Object.assign(target, entry); else state.diary.push(entry);
      }else state.diary.push(entry);
      if(state.diary.length > 2000) state.diary = state.diary.slice(-2000);
      save('diary');
      // 保存后清理被移除的旧照片（仍被其他日记/菜品/草稿引用时保留）
      const nowPhotos = new Set(entry.photos);
      diaryOriginalPhotos.forEach(u=>{ if(u && !nowPhotos.has(u) && window.MenuMediaLibrary) MenuMediaLibrary.deleteIfUnreferenced(u); });
      modalOnDismiss = null;
      closeModal(); renderDiaryPage();
      toast('日记已保存');
    };
  }

  function createDiaryDraft(d, sessionId){
    if(!d || !d.id) return null;
    ensureDiaryState();
    if(sessionId && state.diary.some(x=>x.sourceSessionId === sessionId && x.dishId === d.id)) return null;
    const entry = {
      id:uidSafe(), date:today(), title:(d.name || '菜品') + ' 烹饪日记',
      dishId:d.id, dishName:d.name || '', cookTime:Number(d.cookMinutes) || 0, rating:0,
      content:'通过并行烹饪调度完成，点击「编辑」补充今天的火候、调味和心得。',
      photos:[], draft:true, sourceSessionId:sessionId || '', createdAt:Date.now(), updatedAt:Date.now()
    };
    state.diary.push(entry);
    if(state.diary.length > 2000) state.diary = state.diary.slice(-2000);
    save('diary');
    if(typeof renderDiaryPage === 'function') renderDiaryPage();
    return entry;
  }
  function renderDiaryPage(){
    ensureDiaryState();
    const stats = diaryStatsCompute();
    const statsBox = $('#diaryStats');
    if(statsBox){
      statsBox.innerHTML = `<div class="diary-stat"><b>${stats.total}</b><small>日记篇数</small></div>
        <div class="diary-stat"><b>${stats.photos}</b><small>成品照片</small></div>
        <div class="diary-stat"><b>${stats.avgTaste}</b><small>平均评分</small></div>
        <div class="diary-stat"><b>${esc(stats.top).slice(0, 12)}</b><small>最常做</small></div>`;
    }
    const box = $('#diaryList'); if(!box) return;
    const q = String(($('#diarySearch') && $('#diarySearch').value) || '').trim().toLowerCase();
    const filter = ($('#diaryFilter') && $('#diaryFilter').value) || 'all';
    let list = diaryListSorted();
    if(filter === 'withPhotos') list = list.filter(d=>Array.isArray(d.photos) && d.photos.length);
    if(filter === 'highRated') list = list.filter(d=>(Number(d.rating) || 0) >= 4);
    if(q) list = list.filter(d=>[d.title, d.dishName, d.content, d.date].some(v=>String(v || '').toLowerCase().includes(q)));
    if(!list.length){
      box.innerHTML = '<div class="diary-empty">' + (state.diary.length ? '没有匹配的日记' : '还没有烹饪日记。点「＋ 写日记」记录今天的菜品、照片和心得。') + '</div>';
      return;
    }
    box.innerHTML = list.map(d=>{
      const stars = d.rating ? '★'.repeat(Math.max(0, Math.min(5, Number(d.rating)))) + '☆'.repeat(5 - Math.max(0, Math.min(5, Number(d.rating)))) : '';
      const photos = Array.isArray(d.photos) ? d.photos.slice(0, 6) : [];
      return `<article class="diary-card" data-diary-id="${esc(d.id)}">
        <div class="diary-card-head"><h4>${esc(d.title || '烹饪日记')}</h4><span class="diary-date">${esc(d.date || '')}</span></div>
        <div class="wall-meta" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:11px;color:var(--faint)">
          ${d.dishName ? `<span class="wall-badge">${esc(d.dishName)}</span>` : ''}
          ${d.cookTime ? `<span>耗时 ${Number(d.cookTime)} 分钟</span>` : ''}
          ${stars ? `<span class="diary-stars" aria-label="${Number(d.rating)} 星">${stars}</span>` : ''}
          ${d.draft ? '<span class="wall-badge">草稿</span>' : ''}
        </div>
        ${photos.length ? `<div class="diary-photos">${photos.map((u, i)=>`<img src="${esc(diaryThumbUrl(u))}" alt="${esc(d.title || '日记')} 照片 ${i+1}" loading="lazy" decoding="async" data-diary-photo="${i}" data-diary-open="${esc(d.id)}">`).join('')}</div>` : ''}
        ${d.content ? `<div class="diary-content">${esc(d.content)}</div>` : ''}
        <div class="diary-actions">
          <button class="mini" type="button" data-diary-edit="${esc(d.id)}">编辑</button>
          <button class="mini danger" type="button" data-diary-del="${esc(d.id)}">删除</button>
        </div>
      </article>`;
    }).join('');
    box.querySelectorAll('[data-diary-edit]').forEach(b=>b.onclick=()=>openDiaryEditor(b.dataset.diaryEdit));
    box.querySelectorAll('[data-diary-del]').forEach(b=>b.onclick=async()=>{
      const entry = state.diary.find(x=>x.id === b.dataset.diaryDel); if(!entry) return;
      let usageExtra = '';
      try{ if(window.MenuMediaExtras && MenuMediaExtras.remainingAfterDiary){ const labels = MenuMediaExtras.remainingAfterDiary(entry); usageExtra = '；' + MenuMediaExtras.remainingText(labels); } }catch(_){ }
      const ok = await confirmDanger('删除日记', '将删除《' + (entry.title || '烹饪日记') + '》，照片与文字会移入回收站，可在媒体中心恢复' + usageExtra + '。', '删除');
      if(!ok) return;
      if(window.MenuMediaExtras && MenuMediaExtras.trashDiary){ try{ MenuMediaExtras.trashDiary(entry); }catch(_){ } }
      state.diary = state.diary.filter(x=>x.id !== entry.id);
      save('diary');
      if(!(window.MenuMediaExtras && MenuMediaExtras.trashDiary)){
        const photos = Array.isArray(entry.photos) ? entry.photos.slice() : [];
        if(window.MenuMediaLibrary) photos.forEach(u=>{ try{ MenuMediaLibrary.deleteIfUnreferenced(u); }catch(_){ } });
      }
      renderDiaryPage(); if(window.MenuWall && typeof MenuWall.renderAchievementWall === 'function') MenuWall.renderAchievementWall();
      toast('已移入回收站');
    });
    box.querySelectorAll('[data-diary-open]').forEach(img=>img.onclick=()=>{
      const entry = state.diary.find(x=>x.id === img.dataset.diaryOpen); if(!entry) return;
      const idx = Number(img.dataset.diaryPhoto) || 0;
      const url = (entry.photos || [])[idx]; if(!url) return;
      if(typeof previewWallImage === 'function') previewWallImage({ url, name:(entry.title || '日记') + ' 照片 ' + (idx + 1), type:'diary' });
    });
  }
  $('#diaryNew') && ($('#diaryNew').onclick = ()=>openDiaryEditor(null));
  $('#diaryDraftsBtn') && ($('#diaryDraftsBtn').onclick = ()=>{ if(window.MenuDrafts) MenuDrafts.openLibrary('diary'); });
  // v3.130: 搜索输入防抖 80ms，连续输入不再每次按键都整表重排（筛选下拉立即生效）
  let diarySearchTimer = null;
  $('#diarySearch') && ($('#diarySearch').oninput = ()=>{ if(diarySearchTimer) clearTimeout(diarySearchTimer); diarySearchTimer = setTimeout(()=>{ diarySearchTimer = null; renderDiaryPage(); }, 80); });
  $('#diaryFilter') && ($('#diaryFilter').onchange = ()=>renderDiaryPage());


  window.MenuDiary = {
    version: VERSION,
    ensureDiaryState: ensureDiaryState,
    diaryListSorted: diaryListSorted,
    diaryStatsCompute: diaryStatsCompute,
    renderDiaryEditorPhotos: renderDiaryEditorPhotos,
    openDiaryEditor: openDiaryEditor,
    createDiaryDraft: createDiaryDraft,
    renderDiaryPage: renderDiaryPage,
    saveDiaryPhotoData: saveDiaryPhotoData
  };
  /* @deprecated v3.145: legacy window.mm* aliases, kept for older desktop/Android bridge callers; evaluate removal in next major (v4). Use window.MenuDiary instead. */
  window.mmRenderDiary = renderDiaryPage;
  window.mmOpenDiary = openDiaryEditor;
  window.mmCreateDiaryDraft = createDiaryDraft;
  window.mmDiaryPhoto = saveDiaryPhotoData;
})();
