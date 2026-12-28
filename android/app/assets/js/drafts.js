/* Menu App v3.159 — 通用草稿箱
   菜品 / 日记 / 备忘等编辑退出时可选“保存到草稿箱”；按类型打开草稿库，删除草稿时一并清理不再被引用的图片/视频和草稿内容。 */
(function(){
  'use strict';
  const VERSION = '3.173';
  const KEY = 'menu-drafts-v1';
  const MAX_DRAFTS = 200;
  const TYPE_LABEL = { dish:'菜品', diary:'日记', memo:'备忘', book:'书库', recipe:'菜谱导入' };
  const $ = (s, r)=> (r || document).querySelector(s);
  const $$ = (s, r)=> Array.from((r || document).querySelectorAll(s));
  const esc = (v)=> (typeof escapeHtml === 'function' ? escapeHtml(v) : String(v == null ? '' : v).replace(/[&<>"']/g, c=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])));
  const toast = (...a)=> (typeof window.toast === 'function' ? window.toast(...a) : null);
  const logWarn = (m)=> { try{ if(typeof log !== 'undefined' && log.warn) log.warn(m); }catch(_){ reportMenuError('drafts', _); } };

  function readAll(){
    try{
      const raw = localStorage.getItem(KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(x=>x && x.id) : [];
    }catch(_){ return []; }
  }
  function writeRaw(arr){
    try{ localStorage.setItem(KEY, JSON.stringify(Array.isArray(arr) ? arr.slice(0, MAX_DRAFTS) : [])); return true; }
    catch(e){ logWarn('保存草稿箱失败: ' + ((e && e.message) || e)); return false; }
  }
  function list(type){
    const arr = readAll().sort((a,b)=>(b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    return type ? arr.filter(d=>d.type === type) : arr;
  }
  function get(id){ return readAll().find(d=>d.id === id) || null; }
  function collectMedia(payload){
    const p = payload || {};
    const lib = window.MenuMediaLibrary;
    if(!lib || typeof lib.uniqueMediaFrom !== 'function'){
      const out = [], seen = new Set();
      const push = u=>{ if(typeof u === 'string' && u && !seen.has(u)){ seen.add(u); out.push(u); } };
      ['images','stepImages','photos'].forEach(k=>{ (p[k] || []).forEach(push); });
      if(p.video && p.video.url) push(p.video.url);
      return out;
    }
    return lib.uniqueMediaFrom(p.images, p.stepImages, p.photos, p.video ? [p.video] : []);
  }
  function save(type, data){
    const d = data || {};
    const arr = readAll();
    const now = Date.now();
    const id = d.id || ('dr_' + now.toString(36) + '_' + Math.random().toString(36).slice(2,7));
    const idx = arr.findIndex(x=>x.id === id);
    const record = {
      id,
      type: String(type || d.type || 'dish'),
      title: String(d.title || '未命名草稿').slice(0, 120),
      subtitle: String(d.subtitle || '').slice(0, 200),
      payload: d.payload && typeof d.payload === 'object' ? d.payload : {},
      media: collectMedia(d.payload || {}),
      sourceId: d.sourceId || '',
      pinned: idx >= 0 ? !!(d.pinned != null ? d.pinned : arr[idx].pinned) : !!d.pinned,
      createdAt: idx >= 0 ? (arr[idx].createdAt || now) : now,
      updatedAt: now
    };
    if(idx >= 0) arr[idx] = record; else arr.unshift(record);
    writeRaw(arr);
    return record;
  }
  function remove(id, options){
    const opts = options || {};
    const arr = readAll();
    const target = arr.find(x=>x.id === id);
    if(!target) return false;
    const next = arr.filter(x=>x.id !== id);
    writeRaw(next);
    if(opts.deleteMedia !== false && window.MenuMediaLibrary){
      const urls = Array.isArray(target.media) ? target.media.slice() : collectMedia(target.payload);
      urls.forEach(u=>{ try{ window.MenuMediaLibrary.deleteIfUnreferenced(u); }catch(_){ reportMenuError('drafts', _); } });
    }
    return true;
  }
  function mediaHtml(urls){
    const list = (urls || []).slice(0, 6);
    if(!list.length) return '';
    return `<div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">${list.map(u=>
      /\.(mp4|webm|mov|m4v)(\?|$)/i.test(u) || /\/media\/videos\//i.test(u)
        ? '<span class="wall-badge">🎬 视频</span>'
        : `<img src="${esc(u)}" alt="" loading="lazy" style="width:42px;height:42px;object-fit:cover;border-radius:7px">`
    ).join('')}</div>`;
  }
  function fmtTime(t){
    try{ return new Date(Number(t) || Date.now()).toLocaleString(); }catch(_){ return ''; }
  }
  function askExitChoice(options){
    const opts = options || {};
    return new Promise(resolve=>{
      const old = document.getElementById('draftExitPrompt');
      if(old) old.remove();
      const wrap = document.createElement('div');
      wrap.id = 'draftExitPrompt';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:18px';
      wrap.innerHTML = `<div style="background:var(--card,#fff);color:var(--text,#222);border-radius:16px;padding:18px;max-width:360px;width:100%;box-shadow:0 12px 40px rgba(0,0,0,.25)">
        <h3 style="margin:0 0 8px;font-size:17px">${esc(opts.title || '退出编辑')}</h3>
        <p style="margin:0 0 14px;font-size:13px;line-height:1.6;color:var(--muted,#666)">${esc(opts.message || '退出前是否把当前内容保存到草稿箱？保存后可在对应页面的草稿箱继续编辑。')}</p>
        <div style="display:grid;gap:8px">
          <button class="btn primary" type="button" data-draft-choice="draft">${esc(opts.saveText || '保存到草稿箱')}</button>
          <button class="btn" type="button" data-draft-choice="discard">${esc(opts.discardText || '直接退出')}</button>
          <button class="btn" type="button" data-draft-choice="cancel">${esc(opts.cancelText || '继续编辑')}</button>
        </div>
      </div>`;
      document.body.appendChild(wrap);
      const finish = (choice)=>{ try{ wrap.remove(); }catch(_){ reportMenuError('drafts', _); } document.removeEventListener('keydown', onKey); resolve(choice); };
      const onKey = (e)=>{ if(e.key === 'Escape'){ e.preventDefault(); finish('cancel'); } };
      document.addEventListener('keydown', onKey);
      $$('[data-draft-choice]', wrap).forEach(b=>{ b.onclick = ()=>finish(b.dataset.draftChoice); });
      wrap.addEventListener('click', e=>{ if(e.target === wrap) finish('cancel'); });
      const first = $('[data-draft-choice="draft"]', wrap); if(first) setTimeout(()=>{ try{ first.focus(); }catch(_){ reportMenuError('drafts', _); } }, 30);
    });
  }

  function refreshPages(){
    try{ if(typeof renderDishes === 'function') renderDishes(); }catch(_){ reportMenuError('drafts', _); }
    try{ if(typeof renderDiaryPage === 'function') renderDiaryPage(); }catch(_){ reportMenuError('drafts', _); }
    try{ if(typeof renderMemos === 'function') renderMemos(); }catch(_){ reportMenuError('drafts', _); }
    try{ if(typeof renderStorageBreakdown === 'function') renderStorageBreakdown(); }catch(_){ reportMenuError('drafts', _); }
  }

  function deleteDiaryDraft(entry){
    if(!entry) return;
    if(window.MenuMediaExtras && MenuMediaExtras.trashDiary){ try{ MenuMediaExtras.trashDiary(entry); }catch(_){ reportMenuError('drafts', _); } }
    state.diary = (state.diary || []).filter(x=>x.id !== entry.id);
    try{ if(typeof save === 'function') save('diary'); }catch(_){ reportMenuError('drafts', _); }
    refreshPages();
  }

  let libState = { type:'all', search:'' };
  function matchDraft(d, q){
    if(!q) return true;
    const hay = [d.title, d.subtitle, d.content, d.date, d.dishName, d.type, d.payload && d.payload.name].filter(Boolean).join(' ').toLowerCase();
    return hay.includes(String(q).toLowerCase());
  }
  function openLibrary(type){
    if(typeof window.openModal !== 'function') return;
    const kind = String(type || 'dish');
    libState.type = kind === 'all' ? (libState.type || 'all') : kind;
    if(kind === 'diary' || kind === 'all') renderLibrary(kind === 'diary' ? 'diary' : libState.type);
    else renderLibrary(kind);
  }
  function renderLibrary(kind){
    const q = libState.search || '';
    const diaryDrafts = (state.diary || []).filter(d=>d && d.draft && matchDraft(d, q)).slice().sort((a,b)=>Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    const genericAll = list(null).filter(d=>matchDraft(d, q));
    if(kind === 'diary'){
      const drafts = diaryDrafts;
      const html = drafts.length ? drafts.map(d=>{
        const pinned = !!d.pinned;
        return `<div class="draft-card" data-draft-id="${esc(d.id)}" style="padding:10px 0;border-bottom:1px solid var(--line)">
        <div style="display:flex;align-items:center;gap:6px"><input type="checkbox" class="draft-check" data-draft-check="${esc(d.id)}" aria-label="选择草稿"><b style="flex:1;font-size:14px">${pinned ? '📌 ' : ''}${esc(d.title || '烹饪日记草稿')}</b><span class="hint" style="margin:0;font-size:11px">${esc(d.date || '')} · ${esc(fmtTime(d.updatedAt))}</span></div>
        <div class="hint" style="margin:4px 0 0;font-size:12px">${esc(String(d.content || '').slice(0, 80))}${String(d.content || '').length > 80 ? '…' : ''}</div>
        ${mediaHtml(d.photos || [])}
        <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap"><button class="btn sm primary" type="button" data-draft-resume="${esc(d.id)}">继续编辑</button><button class="btn sm" type="button" data-draft-pin="${esc(d.id)}">${pinned ? '取消置顶' : '置顶'}</button><button class="btn sm" type="button" data-draft-export="${esc(d.id)}">导出</button><button class="btn sm" type="button" data-draft-share="${esc(d.id)}">分享</button><button class="btn sm danger" type="button" data-draft-del="${esc(d.id)}">删除草稿</button></div>
      </div>`;
      }).join('') : '<p class="empty">日记草稿箱还是空的</p>';
      const filterTypes = '<option value="all">全部草稿</option><option value="dish">菜品</option><option value="diary">日记</option><option value="memo">备忘</option>';
      window.openModal(`<h3>日记草稿箱</h3><p class="hint" style="margin:0 0 8px">删除草稿会先移入回收站；草稿文字和照片可在媒体回收站/恢复后继续使用。</p>
        <div class="row" style="gap:6px;margin-bottom:8px"><input type="search" id="draftSearch" placeholder="搜索草稿标题或内容" value="${esc(q)}" style="flex:1"><select id="draftTypeFilter" aria-label="草稿类型" style="flex:0 0 auto">${filterTypes}</select></div>
        <div class="row" style="gap:6px;margin-bottom:6px"><button class="btn sm danger" id="draftBatchDel" type="button">删除选中</button><span class="hint" style="margin:0;align-self:center">共 ${drafts.length} 条 | 置顶优先</span></div>
        <div style="max-height:48vh;overflow:auto" id="draftLibList">${html}</div>
        <div class="actions"><button class="btn" id="draftLibClose" type="button">关闭</button></div>`);
      bindLibrary(kind);
      return;
    }
    const drafts = kind === 'all' ? genericAll : genericAll.filter(d=>d.type === kind);
    const html = drafts.length ? drafts.map(d=>{
      const pinned = !!d.pinned;
      const typeLabel = TYPE_LABEL[d.type] || d.type || '草稿';
      return `<div class="draft-card" data-draft-id="${esc(d.id)}" style="padding:10px 0;border-bottom:1px solid var(--line)">
      <div style="display:flex;align-items:center;gap:6px"><input type="checkbox" class="draft-check" data-draft-check="${esc(d.id)}" aria-label="选择草稿"><b style="flex:1;font-size:14px">${pinned ? '📌 ' : ''}[${esc(typeLabel)}] ${esc(d.title || '未命名草稿')}</b><span class="hint" style="margin:0;font-size:11px">${esc(fmtTime(d.updatedAt))}</span></div>
      <div class="hint" style="margin:4px 0 0;font-size:12px">${esc(d.subtitle || '')}</div>
      ${mediaHtml(d.media || [])}
      <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap"><button class="btn sm primary" type="button" data-draft-resume="${esc(d.id)}">继续编辑</button><button class="btn sm" type="button" data-draft-pin="${esc(d.id)}">${pinned ? '取消置顶' : '置顶'}</button><button class="btn sm" type="button" data-draft-export="${esc(d.id)}">导出</button><button class="btn sm" type="button" data-draft-share="${esc(d.id)}">分享</button><button class="btn sm danger" type="button" data-draft-del="${esc(d.id)}">删除草稿</button></div>
    </div>`;
    }).join('') : `<p class="empty">${kind === 'all' ? '全部' : esc(TYPE_LABEL[kind] || '')}草稿箱还是空的</p>`;
    const typeOpts = '<option value="all">全部草稿</option><option value="dish">菜品</option><option value="diary">日记</option><option value="memo">备忘</option>';
    const label = kind === 'all' ? '全部草稿' : (TYPE_LABEL[kind] || '草稿');
    window.openModal(`<h3>${esc(label)}草稿箱</h3><p class="hint" style="margin:0 0 8px">草稿只保存在本机；删除草稿会先移入回收站，并清理不再被引用的图片/视频。</p>
      <div class="row" style="gap:6px;margin-bottom:8px"><input type="search" id="draftSearch" placeholder="搜索草稿标题或内容" value="${esc(q)}" style="flex:1"><select id="draftTypeFilter" aria-label="草稿类型" style="flex:0 0 auto">${typeOpts}</select></div>
      <div class="row" style="gap:6px;margin-bottom:6px"><button class="btn sm danger" id="draftBatchDel" type="button">删除选中</button><span class="hint" style="margin:0;align-self:center">共 ${drafts.length} 条 | 置顶优先</span></div>
      <div style="max-height:48vh;overflow:auto" id="draftLibList">${html}</div>
      <div class="actions"><button class="btn" id="draftLibClose" type="button">关闭</button></div>`);
    bindLibrary(kind);
  }
  function bindLibrary(kind){
    const close = $('#draftLibClose'); if(close) close.onclick = ()=>window.closeModal();
    const search = $('#draftSearch'); if(search){ search.oninput = ()=>{ libState.search = search.value.trim(); renderLibrary(kind); const el = $('#draftSearch'); if(el){ el.focus(); try{ el.setSelectionRange(el.value.length, el.value.length); }catch(_){ reportMenuError('drafts', _); } } }; }
    const filt = $('#draftTypeFilter'); if(filt){ filt.value = kind === 'diary' ? 'diary' : (libState.type || kind); filt.onchange = ()=>{ libState.type = filt.value; renderLibrary(filt.value); }; }
    const batch = $('#draftBatchDel'); if(batch) batch.onclick = async()=>{
      const ids = $$('.draft-check:checked').map(x=>x.dataset.draftCheck);
      if(!ids.length){ toast('请先勾选草稿'); return; }
      let ok = true; if(typeof confirmDanger === 'function') ok = await confirmDanger('批量删除草稿', `将删除 ${ids.length} 条草稿，并移入回收站保留 ${ (window.MenuMediaExtras && window.MenuMediaExtras.listTrash) ? '30' : '默认' } 天，确定继续？`, '删除');
      if(!ok) return;
      for(const id of ids) await deleteOne(id, kind === 'diary' ? 'diary' : kind);
      refreshPages(); toast('已删除 ' + ids.length + ' 条草稿'); renderLibrary(kind === 'diary' ? 'diary' : libState.type);
    };
    $$('[data-draft-resume]').forEach(b=>b.onclick=()=>{
      const id = b.dataset.draftResume;
      if(kind === 'diary'){
        const entry = (state.diary || []).find(x=>x.id === id); if(!entry) return;
        window.closeModal();
        if(window.MenuDraftExtras && MenuDraftExtras.resumeDraft) MenuDraftExtras.resumeDraft(entry, 'diary');
        else if(window.MenuDiary && typeof MenuDiary.openDiaryEditor === 'function') MenuDiary.openDiaryEditor(id);
        return;
      }
      const d = get(id); if(!d) return; window.closeModal();
      if(window.MenuDraftExtras && MenuDraftExtras.resumeDraft) MenuDraftExtras.resumeDraft(d, kind === 'all' ? d.type : kind);
      else if((d.type || kind) === 'dish' && window.MenuDish && typeof MenuDish.openDraft === 'function') MenuDish.openDraft(d);
      else if((d.type || kind) === 'memo' && typeof window.openMemoDraft === 'function') window.openMemoDraft(d);
      else toast('暂不支持恢复该类型草稿');
    });
    $$('[data-draft-pin]').forEach(b=>b.onclick=()=>{ togglePinned(b.dataset.draftPin); renderLibrary(kind === 'diary' ? 'diary' : libState.type); });
    $$('[data-draft-export]').forEach(b=>b.onclick=()=>{ const id = b.dataset.draftExport; if(kind === 'diary'){ const d = (state.diary||[]).find(x=>x.id===id); if(d && window.MenuDraftExtras) MenuDraftExtras.exportDraft(Object.assign({ type:'diary', title:d.title, payload:d }, { id:d.id })); } else { const d = get(id); if(d && window.MenuDraftExtras) MenuDraftExtras.exportDraft(d); } });
    $$('[data-draft-share]').forEach(b=>b.onclick=()=>{ const id = b.dataset.draftShare; if(kind === 'diary'){ const d = (state.diary||[]).find(x=>x.id===id); if(d && window.MenuDraftExtras) MenuDraftExtras.shareDraft(Object.assign({ type:'diary', title:d.title, payload:d }, { id:d.id })); } else { const d = get(id); if(d && window.MenuDraftExtras) MenuDraftExtras.shareDraft(d); } });
    $$('[data-draft-del]').forEach(b=>b.onclick=async()=>{
      const id = b.dataset.draftDel;
      const kindNow = kind === 'diary' ? 'diary' : kind;
      let ok = true; if(typeof confirmDanger === 'function') ok = await confirmDanger('删除草稿', '将删除草稿及其文字、图片、视频；媒体先移入回收站，确定继续？', '删除');
      if(!ok) return;
      await deleteOne(id, kindNow);
      toast('已删除草稿'); refreshPages(); renderLibrary(kind === 'diary' ? 'diary' : libState.type);
    });
  }
  async function deleteOne(id, kind){
    if(kind === 'diary'){
      const entry = (state.diary || []).find(x=>x.id === id); if(!entry) return;
      if(window.MenuMediaExtras && MenuMediaExtras.trashDiary){ try{ MenuMediaExtras.trashDiary(entry); }catch(_){ reportMenuError('drafts', _); } }
      state.diary = (state.diary || []).filter(x=>x.id !== entry.id);
      try{ if(typeof save === 'function') save('diary'); }catch(_){ reportMenuError('drafts', _); }
      refreshPages();
      return;
    }
    const d = get(id); if(!d) return;
    if(window.MenuMediaExtras && MenuMediaExtras.trashDraft){ try{ MenuMediaExtras.trashDraft(d); }catch(_){ reportMenuError('drafts', _); } }
    remove(id, { deleteMedia:false });
  }
  function togglePinned(id){
    const d = get(id); if(d){ d.pinned = !d.pinned; const arr = readAll(); const i = arr.findIndex(x=>x.id === id); if(i >= 0){ arr[i].pinned = d.pinned; writeRaw(arr); } }
    const dd = (state.diary || []).find(x=>x.id === id);
    if(dd){ dd.pinned = !dd.pinned; try{ if(typeof save === 'function') save('diary'); }catch(_){ reportMenuError('drafts', _); } }
  }

  window.MenuDrafts = {
    version: VERSION,
    KEY, MAX_DRAFTS,
    list, get, save, remove, writeRaw, collectMedia,
    askExitChoice, openLibrary, deleteDiaryDraft, togglePinned
  };
  window.openDraftLibrary = openLibrary;
})();
