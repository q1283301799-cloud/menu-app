/* Menu App v3.158 — 草稿扩展：自动保存恢复、冲突对比、导出分享
   自动保存独立于正式草稿箱：编辑途中定时写入，正常保存/退出会清理；
   若页面崩溃或误关闭，下次启动提示恢复。 */
(function(){
  'use strict';
  const VERSION = '3.181';
  const AUTOSAVE_KEY = 'menu-draft-autosave-v1';
  const $ = (s, r)=> (r || document).querySelector(s);
  const esc = (v)=> String(v == null ? '' : v).replace(/[&<>"']/g, c=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const toast = (...a)=> { try{ if(typeof window.toast === 'function') window.toast(...a); }catch(_){ reportMenuError('draft-extras', _); } };
  const readSnap = ()=>{ try{ return JSON.parse(localStorage.getItem(AUTOSAVE_KEY) || 'null'); }catch(_){ return null; } };
  const writeSnap = (v)=>{ try{ localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(v)); }catch(_){ reportMenuError('draft-extras', _); } };
  const clearSnap = ()=>{ try{ localStorage.removeItem(AUTOSAVE_KEY); }catch(_){ reportMenuError('draft-extras', _); } };
  const clone = (x)=>{ try{ return JSON.parse(JSON.stringify(x)); }catch(_){ return x; } };

  function draftIngredients(){
    if(typeof tempIngredients !== 'undefined' && Array.isArray(tempIngredients)){
      return tempIngredients.map(x=>{ const o = { name:String((x && x.name) || ''), amount:String((x && x.amount) || '') }; const c = window.MenuIngredientEditor && window.MenuIngredientEditor.normalizeCost ? window.MenuIngredientEditor.normalizeCost(x && x.cost) : null; if(c != null) o.cost = c; return o; }).filter(x=>x.name);
    }
    return Array.from(document.querySelectorAll('#ingBox [data-rm-ing]')).map(row=>{ const host = row.parentNode; const n = host.querySelector('[data-ing-name]'), a = host.querySelector('[data-ing-amount]'), c = host.querySelector('[data-ing-cost]'); const o = { name:(n && n.textContent) || '', amount:(a && a.textContent) || '' }; const cv = c ? Number(c.value) : NaN; if(c && c.value !== '' && Number.isFinite(cv) && cv >= 0 && cv <= 999999.99) o.cost = Math.round(cv * 100) / 100; return o; }).filter(x=>x.name);
  }
  function captureEditor(){
    const modal = $('#modal');
    if(!modal || !modal.classList.contains('show')) return null;
    if($('#fName') && $('#fCat')){
      const imgs = Array.from(document.querySelectorAll('#upBox img')).map(x=>x.getAttribute('src')).filter(x=>x && /^(https?:|data:|\/media\/)/.test(x));
      const stepImgs = [];
      document.querySelectorAll('#stepImgBox .step-edit-thumb').forEach(x=>stepImgs.push(x.getAttribute('src') || ''));
      const v = (typeof tempVideo !== 'undefined' && tempVideo && tempVideo.url) ? { name:tempVideo.name || '视频', size:Number(tempVideo.size) || 0, url:tempVideo.url } : null;
      const ov = (typeof originalVideoUrl !== 'undefined' && originalVideoUrl) ? originalVideoUrl : (v ? v.url : '');
      return { kind:'dish', at:Date.now(), payload:{
        editId:(typeof editId !== 'undefined' && editId) ? editId : '', name:($('#fName') || {}).value || '', cat:($('#fCat') || {}).value || '', newCat:($('#fNewCat') || {}).value || '',
        tags:($('#fTags') || {}).value || '', url:($('#fUrl') || {}).value || '', steps:($('#fSteps') || {}).value || '',
        servings:($('#fServings') || {}).value || 2, cookMinutes:($('#fCookMinutes') || {}).value || 0, difficulty:($('#fDifficulty') || {}).value || 'easy',
        ingredients: draftIngredients(),
        images:imgs, stepImages:stepImgs, video:v, originalVideoUrl:ov, rating:Number(document.querySelector('#formStars .star.on:last-of-type')?.dataset?.star) || 0, favorite:!!($('#fFav') || {}).checked
      } };
    }
    if($('#diaryDate') && $('#diaryTitle')){
      const photos = Array.from(document.querySelectorAll('#diaryEditorPhotos img')).map(x=>x.getAttribute('src')).filter(Boolean);
      return { kind:'diary', at:Date.now(), payload:{
        id:(window.__diaryEditingId || ''), date:($('#diaryDate') || {}).value || '', title:($('#diaryTitle') || {}).value || '',
        dishId:($('#diaryDish') || {}).value || '', dishName:($('#diaryDishName') || {}).value || '',
        cookTime:Number(($('#diaryCookTime') || {}).value) || 0, rating:Number(($('#diaryRating') || {}).value) || 0,
        content:($('#diaryContent') || {}).value || '', photos, draft:true, createdAt:Date.now(), updatedAt:Date.now()
      } };
    }
    if($('#memoTitle') && $('#memoContent')){
      return { kind:'memo', at:Date.now(), payload:{
        id:(typeof memoEditingId !== 'undefined' ? memoEditingId : '') || '',
        title:($('#memoTitle') || {}).value || '', content:($('#memoContent') || {}).value || '',
        fileName:($('#memoFileName') || {}).value || '', tags:($('#memoTags') || {}).value || '', fontSize:($('#memoFontSize') || {}).value || 'normal',
        color:'default', createdAt:Date.now(), updatedAt:Date.now()
      } };
    }
    return null;
  }
  let lastCapture = 0;
  function tick(){
    const snap = captureEditor();
    if(snap && (snap.payload.name || snap.payload.title || snap.payload.content || snap.payload.steps || (snap.payload.images || []).length || (snap.payload.photos || []).length)){
      writeSnap(snap); lastCapture = Date.now();
    }else if(!snap && lastCapture){
      // 编辑器已正常关闭
      clearSnap(); lastCapture = 0;
    }
  }
  setInterval(()=>{ try{ tick(); }catch(_){ reportMenuError('draft-extras', _); } }, 1500);

  function flattenPayload(p){
    p = p || {}; const out = {};
    ['name','title','cat','tags','url','steps','content','servings','cookMinutes','difficulty','rating','favorite','date','dishName','cookTime','fileName','fontSize'].forEach(k=>{ if(p[k] != null && p[k] !== '') out[k] = String(p[k]); });
    if(Array.isArray(p.ingredients)) out.ingredients = p.ingredients.map(x=>(x && x.name ? x.name + (x.amount ? ' ' + x.amount : '') : '')).join('、');
    ['images','stepImages','photos'].forEach(k=>{ if(Array.isArray(p[k]) && p[k].length) out[k] = p[k].length + ' 项'; });
    if(p.video && p.video.url) out.video = p.video.name || '视频';
    return out;
  }
  function diffDraft(draft, original){
    const dp = (draft && (draft.payload || draft)) || {};
    const op = original || {};
    const a = flattenPayload(dp), b = flattenPayload(op);
    const keys = Array.from(new Set(Object.keys(a).concat(Object.keys(b))));
    const out = [];
    keys.forEach(k=>{ if(String(a[k] == null ? '' : a[k]) !== String(b[k] == null ? '' : b[k])) out.push({ field:k, draft:a[k] == null ? '' : a[k], original:b[k] == null ? '' : b[k] }); });
    return out;
  }
  function findOriginal(draft, kind){
    const k = kind || draft.type;
    const srcId = draft.sourceId || (draft.payload && (draft.payload.editId || draft.payload.id)) || draft.id;
    if(k === 'dish') return (state.dishes || []).find(x=>x.id === srcId) || null;
    if(k === 'diary') return (state.diary || []).find(x=>x.id === srcId && !x.draft) || null;
    if(k === 'memo') return (state.memos || []).find(x=>x.id === srcId) || null;
    return null;
  }
  function resumeDraft(draft, kind){
    const k = kind || draft.type || 'dish';
    const original = findOriginal(draft, k);
    const srcId = draft.sourceId || (draft.payload && (draft.payload.editId || draft.payload.id)) || '';
    const hasSource = !!srcId && !!(draft.sourceId || (draft.payload && (draft.payload.editId || draft.payload.id)));
    if(!hasSource){
      doResume(draft, k, false);
      return;
    }
    const diffs = original ? diffDraft(draft, original) : [];
    const rows = diffs.length ? diffs.map(x=>`<tr><td style="padding:3px 6px;border-bottom:1px solid var(--line)">${esc(x.field)}</td><td style="padding:3px 6px;border-bottom:1px solid var(--line);white-space:pre-wrap">${esc(String(x.draft || '').slice(0,120))}</td><td style="padding:3px 6px;border-bottom:1px solid var(--line);white-space:pre-wrap">${esc(String(x.original || '').slice(0,120))}</td></tr>`).join('') : '<tr><td colspan="3" style="padding:6px;color:var(--muted)">草稿与当前内容一致</td></tr>';
    const msg = original ? '草稿与原内容存在差异，请选择处理方式。' : '草稿对应的原内容已删除，可另存为新内容继续编辑或放弃草稿。';
    window.openModal(`<h3>草稿冲突处理</h3><p class="hint" style="margin:0 0 8px">${esc(msg)}</p>
      <div style="max-height:38vh;overflow:auto;margin-bottom:10px"><table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr><th style="text-align:left;padding:4px 6px">字段</th><th style="text-align:left;padding:4px 6px">草稿</th><th style="text-align:left;padding:4px 6px">原内容</th></tr></thead><tbody>${original ? rows : '<tr><td colspan="3" style="padding:6px;color:var(--muted)">原内容已删除</td></tr>'}</tbody></table></div>
      <div class="actions" style="flex-wrap:wrap">
        ${original ? '<button class="btn primary" id="draftOverwrite" type="button">覆盖原内容</button>' : ''}
        <button class="btn primary" id="draftSaveNew" type="button">另存为新草稿</button>
        <button class="btn danger" id="draftDrop" type="button">放弃草稿</button>
        <button class="btn" id="draftConflictCancel" type="button">取消</button>
      </div>`);
    const cancel = $('#draftConflictCancel'); if(cancel) cancel.onclick = ()=> window.closeModal();
    const overwrite = $('#draftOverwrite'); if(overwrite) overwrite.onclick = ()=>{ window.closeModal(); doResume(draft, k, false); };
    const saveNew = $('#draftSaveNew'); if(saveNew) saveNew.onclick = ()=>{ window.closeModal(); doResume(draft, k, true); };
    const drop = $('#draftDrop'); if(drop) drop.onclick = async()=>{
      if(window.confirmDanger){ const ok = await confirmDanger('放弃草稿', '草稿将移入回收站，确定继续？', '放弃'); if(!ok) return; }
      dropDraft(draft, k); window.closeModal(); toast('已放弃草稿');
    };
  }
  function dropDraft(draft, kind){
    if(kind === 'diary'){
      const entry = (state.diary || []).find(x=>x.id === draft.id);
      if(entry){ if(window.MenuMediaExtras && MenuMediaExtras.trashDiary) MenuMediaExtras.trashDiary(entry); state.diary = (state.diary || []).filter(x=>x.id !== entry.id); try{ if(typeof save === 'function') save('diary'); }catch(_){ reportMenuError('draft-extras', _); } }
    }else if(window.MenuDrafts){ if(window.MenuMediaExtras && MenuMediaExtras.trashDraft) MenuMediaExtras.trashDraft(draft); MenuDrafts.remove(draft.id, { deleteMedia:false }); }
    try{ if(typeof renderDiaryPage === 'function') renderDiaryPage(); if(typeof renderDishes === 'function') renderDishes(); if(typeof renderMemos === 'function') renderMemos(); }catch(_){ reportMenuError('draft-extras', _); }
  }
  function doResume(draft, kind, asNew){
    const p = clone(draft.payload || {});
    if(kind === 'dish'){
      if(asNew || !draft.sourceId && !p.editId){ p.editId = ''; if(window.MenuDish && MenuDish.openForm) MenuDish.openForm(null, p, draft.id); else openForm(null, p, draft.id); }
      else { if(window.MenuDish && MenuDish.openDraft) MenuDish.openDraft(draft); else if(window.MenuDish && MenuDish.openForm) MenuDish.openForm(p.editId || draft.sourceId || null, p, draft.id); else openForm(p.editId || draft.sourceId || null, p, draft.id); }
    }else if(kind === 'diary'){
      const snap = Object.assign({}, p); if(asNew){ snap.id = ''; snap.createdAt = Date.now(); }
      if(window.MenuDiary && MenuDiary.openDiaryEditor) MenuDiary.openDiaryEditor(asNew ? null : (draft.id || null), snap);
    }else if(kind === 'memo'){
      if(asNew){ p.id = ''; }
      if(typeof window.openMemoDraft === 'function') window.openMemoDraft({ id:draft.id, payload:p, sourceId:asNew ? '' : (draft.sourceId || '') });
      else if(typeof openMemoForm === 'function') openMemoForm(asNew ? null : (p.id || null), p, draft.id);
    }
  }

  async function exportDraft(draft){
    if(!draft) return false;
    try{
      const payload = { format:'MENU_DRAFT_V1', exportedAt:new Date().toISOString(), draft:clone(draft) };
      let text = JSON.stringify(payload, null, 2);
      let encrypted = false;
      if(window.MenuBackupCrypto && typeof MenuBackupCrypto.encryptForShareIfEnabled === 'function'){
        const r = await MenuBackupCrypto.encryptForShareIfEnabled(text, 'draft', { title:'设置草稿分享密码', hint:'草稿包包含菜品/日记内容与媒体引用；输入至少 8 位密码后导出为 AES-GCM 加密文件。' });
        if(r === null){ toast('已取消导出'); return false; }
        text = r.text; encrypted = !!r.encrypted;
      }
      const blob = new Blob([text], { type:'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = '草稿_' + String(draft.title || draft.type || 'draft').replace(/[\\/:*?"<>|]/g, '_').slice(0, 40) + (encrypted ? '_加密' : '') + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(()=>{ try{ URL.revokeObjectURL(a.href); }catch(_){ reportMenuError('draft-extras', _); } }, 2000);
      toast(encrypted ? '草稿已加密导出' : '草稿已导出为文件');
      return true;
    }catch(_){ toast('导出失败'); return false; }
  }
  async function shareDraft(draft){
    if(!draft) return false;
    let text = JSON.stringify({ format:'MENU_DRAFT_V1', draft:clone(draft) });
    if(window.MenuBackupCrypto && typeof MenuBackupCrypto.encryptForShareIfEnabled === 'function'){
      const r = await MenuBackupCrypto.encryptForShareIfEnabled(text, 'draft', { title:'设置草稿分享密码', hint:'当前已开启分享包加密；请输入至少 8 位密码后分享加密草稿。' });
      if(r === null){ toast('已取消分享'); return false; }
      text = r.text;
    }
    try{
      if(navigator.share){ await navigator.share({ title:'分享草稿：' + (draft.title || ''), text }); toast('已打开分享'); return true; }
    }catch(_){ reportMenuError('draft-extras', _); }
    try{
      if(navigator.clipboard && navigator.clipboard.writeText){ await navigator.clipboard.writeText(text); toast('草稿内容已复制，可粘贴分享'); return true; }
    }catch(_){ reportMenuError('draft-extras', _); }
    toast('当前环境不支持系统分享，已使用导出'); return exportDraft(draft);
  }

  function offerRecovery(){
    const snap = readSnap(); if(!snap || !snap.kind || !snap.payload) return;
    if(Date.now() - Number(snap.at || 0) > 7 * 86400000){ clearSnap(); return; }
    const label = { dish:'菜品', diary:'日记', memo:'备忘' }[snap.kind] || '编辑';
    const title = snap.payload.name || snap.payload.title || snap.payload.content || '未命名内容';
    const modal = $('#modal'); const sheet = $('#sheet');
    if(!modal || !sheet) return;
    window.openModal(`<h3>发现未保存的自动保存版本</h3>
      <p class="hint" style="margin:0 0 8px">上次${esc(label)}编辑可能因崩溃或误关闭未正常保存（${esc(new Date(snap.at).toLocaleString())}）：<b>${esc(String(title).slice(0,60))}</b>。是否恢复继续编辑？</p>
      <div class="actions"><button class="btn primary" id="autosaveRecover" type="button">恢复编辑</button><button class="btn danger" id="autosaveDrop" type="button">放弃版本</button></div>`);
    const recover = $('#autosaveRecover'); if(recover) recover.onclick = ()=>{
      window.closeModal(); const s = clone(snap);
      if(s.kind === 'dish'){ const dishId = s.payload.editId || null; if(window.MenuDish && MenuDish.openForm) MenuDish.openForm(dishId, s.payload); else openForm(dishId, s.payload); }
      else if(s.kind === 'diary'){ if(window.MenuDiary && MenuDiary.openDiaryEditor) MenuDiary.openDiaryEditor(null, Object.assign({}, s.payload, { _originalPhotos:[] })); }
      else if(s.kind === 'memo'){ if(window.openMemoDraft) window.openMemoDraft({ id:'', payload:s.payload, sourceId:'' }); else openMemoForm(null, s.payload); }
      writeSnap(Object.assign(s, { at:Date.now() })); toast('已恢复自动保存版本');
    };
    const drop = $('#autosaveDrop'); if(drop) drop.onclick = ()=>{ clearSnap(); window.closeModal(); toast('已放弃自动保存版本'); };
  }
  function init(){
    if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ()=> setTimeout(offerRecovery, 1800), { once:true });
    else setTimeout(offerRecovery, 1800);
  }
  init();
  window.MenuDraftExtras = { version:VERSION, AUTOSAVE_KEY, captureEditor, tick, readSnap, clearSnap, offerRecovery, diffDraft, findOriginal, resumeDraft, dropDraft, exportDraft, shareDraft };
})();
