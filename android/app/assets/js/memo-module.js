'use strict';
/* v3.162 拆分自 app-core.js：备忘录列表 / 编辑 / 导出 / 删除 */
/* =========================================================
   备忘录
   ========================================================= */
let memoDraft = null;
let memoEditingId = null;
let memoDraftRecordId = null;
let memoExitBusy = false;
let memoQuery = '';
const MEMO_PAGE_SIZE = 60;
let memoRenderLimit = MEMO_PAGE_SIZE;
let memoFilterKey = '';
let memoFilteredTotal = 0;
let memoRenderedCount = 0;

function ensureMemos(){
  if(!Array.isArray(state.memos)) state.memos = [];
}

function defaultMemoFileName(title){
  const safe = String(title || '备忘').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 50) || '备忘';
  return safe + '.md';
}

function memoInline(raw){
  let s = esc(String(raw || ''));
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  return s;
}

function renderMemoMarkdown(src){
  const lines = String(src || '').split(/\r?\n/);
  let html = '';
  let listType = null;
  const closeList = ()=>{
    if(listType){ html += `</${listType}>`; listType = null; }
  };
  lines.forEach(line=>{
    const text = line || '';
    if(!text.trim()){ closeList(); return; }
    const heading = text.match(/^(#{1,3})\s+(.*)$/);
    if(heading){
      closeList();
      const level = heading[1].length;
      html += `<h${level}>${memoInline(heading[2])}</h${level}>`;
      return;
    }
    if(/^---+$/.test(text.trim())){ closeList(); html += '<hr>'; return; }
    const quote = text.match(/^>\s?(.*)$/);
    if(quote){ closeList(); html += `<blockquote>${memoInline(quote[1])}</blockquote>`; return; }
    const check = text.match(/^[-*]\s+\[([ xX])\]\s+(.*)$/);
    if(check){
      if(listType !== 'ul'){ closeList(); html += '<ul>'; listType = 'ul'; }
      html += `<li>${check[1].toLowerCase() === 'x' ? '☑' : '☐'} ${memoInline(check[2])}</li>`;
      return;
    }
    const bullet = text.match(/^[-*]\s+(.*)$/);
    if(bullet){
      if(listType !== 'ul'){ closeList(); html += '<ul>'; listType = 'ul'; }
      html += `<li>${memoInline(bullet[1])}</li>`;
      return;
    }
    const ordered = text.match(/^\d+\.\s+(.*)$/);
    if(ordered){
      if(listType !== 'ol'){ closeList(); html += '<ol>'; listType = 'ol'; }
      html += `<li>${memoInline(ordered[1])}</li>`;
      return;
    }
    closeList();
    html += `<p>${memoInline(text)}</p>`;
  });
  closeList();
  return html || '<p class="empty">空白备忘</p>';
}

function memoDirInfoText(){
  let appDir = '';
  if(window.AndroidBridge && AndroidBridge.getMemoDir){
    try{ appDir = AndroidBridge.getMemoDir() || ''; }catch(e){ /* ignore */ }
  }
  if(nativeFolders.memo){
    return `已选择：${nativeFolders.memo}\n默认目录：${appDir || 'App 备忘录目录'}`;
  }
  return `默认保存到：${appDir || 'App 备忘录目录（未连接原生时下载）'}`;
}

function updateMemoDirInfo(){
  const text = memoDirInfoText();
  ['#memoDirInfo','#memoFormDir'].forEach(sel=>{
    const el = $(sel);
    if(el) el.textContent = text;
  });
}

function memoTimeText(ts){
  try{ return new Date(ts).toLocaleString('zh-CN', { hour12:false }); }
  catch(e){ return ''; }
}

function renderMemos(){
  ensureMemos();
  const box = $('#memoList');
  if(!box) return;
  const q = memoQuery.trim().toLowerCase();
  const tagFilter = window.memoTagFilter || '';
  const filterKey = q + '\u0001' + tagFilter;
  if(filterKey !== memoFilterKey){ memoFilterKey = filterKey; memoRenderLimit = MEMO_PAGE_SIZE; }
  const list = state.memos
    .filter(m=>!q || String(m.title || '').toLowerCase().includes(q) || String(m.content || '').toLowerCase().includes(q))
    .filter(m=>!tagFilter || (m.tags||[]).includes(tagFilter))
    .sort((a,b)=>{
      if(!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      return (b.updatedAt||0)-(a.updatedAt||0);
    });
  memoFilteredTotal = list.length;
  if(!list.length){
    memoRenderedCount = 0;
    box.innerHTML = q
      ? '<p class="memo-empty">没有匹配「' + esc(memoQuery) + '」的备忘</p>'
      : '<p class="memo-empty">还没有备忘<br>点上方「新建」记录一条</p>';
    return;
  }
  const shown = list.slice(0, Math.min(memoRenderLimit, list.length));
  memoRenderedCount = shown.length;
  const summary = `<p class="memo-list-summary" id="memoListSummary">共 ${list.length} 条备忘，已显示 ${shown.length} 条${list.length > shown.length ? '（点下方“加载更多”查看其余）' : ''}</p>`;
  const cards = shown.map(m=>{
    const preview = String(m.content || '').slice(0, 800);
    return `
    <div class="memo-card memo-size-${esc(m.fontSize || 'normal')} memo-color-${esc(m.color || 'default')}" data-memo-id="${esc(m.id)}">
      <h4>
        <button class="mini" data-memo-pin="${esc(m.id)}" type="button" title="${m.pinned?'取消置顶':'置顶'}">${m.pinned?'📌':'📍'}</button>
        <span>${esc(m.title)}</span><span class="sp"></span><span class="memo-meta">${esc(memoTimeText(m.updatedAt))}</span>
      </h4>
      <div class="memo-rendered" data-memo-open="${esc(m.id)}">${renderMemoMarkdown(preview)}</div>
      ${(m.tags||[]).length ? `<div class="tags" style="margin:4px 0 6px">${m.tags.map(t=>`<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
      <div class="memo-meta">${esc(m.fileName || defaultMemoFileName(m.title))}${m.path ? ' · ' + esc(m.path) : ' · 尚未写入文件'}</div>
      <div class="memo-actions">
        <button class="mini" data-memo-view="${esc(m.id)}">预览</button>
        <button class="mini" data-memo-edit="${esc(m.id)}">编辑</button>
        <button class="mini" data-memo-save="${esc(m.id)}">保存文件</button>
        ${m.path ? `<button class="mini" data-memo-copy="${esc(m.id)}">复制地址</button>` : ''}
        <button class="mini danger" data-memo-del="${esc(m.id)}">删除</button>
      </div>
    </div>`;
  }).join('');
  const more = list.length > shown.length
    ? `<div class="memo-more-bar"><button class="btn" id="memoLoadMore" type="button" data-memo-more>加载更多（剩余 ${list.length - shown.length} 条）</button></div>`
    : '';
  box.innerHTML = summary + cards + more;
  try{ if(typeof window.mmRenderMemoTags === 'function') window.mmRenderMemoTags(); }catch(e){ /* ignore */ }
}

/* v3.140 Android 分享入口：其他应用分享来的纯文本直接存为备忘，并跳到备忘页 */
window.onSharedText = function(text){
  try{
    text = String(text || '').trim();
    if(!text) return;
    if(text.length > 20000) text = text.slice(0, 20000);
    if(typeof ensureMemos === 'function') ensureMemos();
    if(!Array.isArray(state.memos)) state.memos = [];
    const first = text.split(/\r?\n/).find(l=>l.trim()) || '来自分享';
    const title = first.trim().slice(0, 40);
    const memo = {
      id: uid(), title, content: text, fileName: defaultMemoFileName(title),
      path: '', location: '', uri: '', fontSize: 'normal', color: 'default', tags: ['分享'],
      createdAt: Date.now(), updatedAt: Date.now()
    };
    state.memos.push(memo);
    save('memos');
    try{ saveMemoToDisk(memo); }catch(e){ log.warn('分享备忘写文件失败: ' + (e.message||e)); }
    save('memos');
    renderMemos();
    const nav = document.querySelector('[data-view="memos"]') || document.querySelector('[data-page="memos"]');
    if(nav) nav.click();
    toast('已从分享内容新建备忘');
    log.info('已接收系统分享文本并保存为备忘');
    scheduleIdbShadowSave(JSON.stringify(compactStateForStorage(state)));
  }catch(e){ toast('分享内容保存失败：' + (e.message||e)); }
};

function openMemoView(id){
  const m = state.memos.find(x=>x.id===id);
  if(!m) return;
  openModal(`
    <div class="memo-view memo-size-${esc(m.fontSize || 'normal')} memo-color-${esc(m.color || 'default')}">
      <h3>${esc(m.title)}</h3>
      <div class="memo-meta">${esc(memoTimeText(m.updatedAt))}${m.path ? ' · ' + esc(m.path) : ''}</div>
      <div class="memo-rendered">${renderMemoMarkdown(m.content)}</div>
    </div>
    <div class="actions">
      <button class="btn" id="memoViewEdit" type="button">编辑</button>
      <button class="btn primary" onclick="closeModal()" type="button">关闭</button>
    </div>
  `);
  $('#memoViewEdit').onclick = ()=>{ closeModal(); openMemoForm(id); };
}

function openMemoForm(id, draftPayload, draftId){
  ensureMemos();
  const existing = id ? state.memos.find(m=>m.id===id) : null;
  memoDraftRecordId = draftId || null;
  if(draftPayload){
    memoEditingId = draftPayload.id || id || null;
    memoDraft = Object.assign({
      id: memoEditingId || uid(), title:'', content:'', fileName:'', path:'', location:'', uri:'',
      fontSize:'normal', color:'default', tags:[], createdAt: Date.now(), updatedAt: Date.now()
    }, draftPayload, { id: memoEditingId || uid() });
  }else{
    memoEditingId = existing ? existing.id : null;
    memoDraft = existing ? { ...existing } : {
      id: uid(), title:'', content:'', fileName:'', path:'', location:'', uri:'',
      fontSize:'normal', color:'default',
      createdAt: Date.now(), updatedAt: Date.now()
    };
  }
  const fileName = memoDraft.fileName || defaultMemoFileName(memoDraft.title);
  const fontSize = memoDraft.fontSize || 'normal';
  const color = memoDraft.color || 'default';
  openModal(`
    <h3>${existing ? '编辑备忘' : '新建备忘'}</h3>
    <label>标题
      <input type="text" id="memoTitle" maxlength="80" value="${esc(memoDraft.title)}" placeholder="例如：周末采购清单">
    </label>
    <label>标签<span class="hint">逗号分隔，可留空</span>
      <input type="text" id="memoTags" maxlength="200" value="${esc((memoDraft.tags||[]).join(','))}" placeholder="采购, 家庭">
    </label>
    <label>保存文件名
      <input type="text" id="memoFileName" maxlength="120" value="${esc(fileName)}" placeholder="例如：周末采购.md">
    </label>
    <span class="lbl">正文 <span class="hint">支持 Markdown 快捷语法</span></span>
    <div class="memo-toolbar">
      <button type="button" data-md="bold" title="加粗 Ctrl+B"><b>B</b></button>
      <button type="button" data-md="italic" title="斜体 Ctrl+I"><i>I</i></button>
      <button type="button" data-md="h1" title="一级标题">H1</button>
      <button type="button" data-md="h2" title="二级标题">H2</button>
      <button type="button" data-md="bullet" title="无序列表">•</button>
      <button type="button" data-md="check" title="待办">☑</button>
      <button type="button" data-md="quote" title="引用">❝</button>
      <button type="button" data-md="hr" title="分割线">─</button>
      <span class="sp"></span>
      <select id="memoFontSize" title="文字大小">
        <option value="small" ${fontSize==='small'?'selected':''}>小字</option>
        <option value="normal" ${fontSize==='normal'?'selected':''}>标准</option>
        <option value="large" ${fontSize==='large'?'selected':''}>大字</option>
        <option value="xlarge" ${fontSize==='xlarge'?'selected':''}>特大</option>
      </select>
    </div>
    <div class="memo-color-row">
      <span class="hint">文字颜色</span>
      ${[['default','默认'],['red','红'],['orange','橙'],['green','绿'],['blue','蓝'],['purple','紫']].map(([key,label])=>
        `<button type="button" class="memo-swatch ${color===key?'on':''}" data-color="${key}" title="${label}"
          style="background:${key==='default'?'var(--text)':key==='red'?'#c0392b':key==='orange'?'#c77a00':key==='green'?'#1e8449':key==='blue'?'#2471a3':'#7d3c98'}"></button>`
      ).join('')}
    </div>
    <textarea id="memoContent" rows="9" maxlength="20000" placeholder="写点什么…&#10;&#10;试试：**加粗**、# 标题、- 列表、- [ ] 待办">${esc(memoDraft.content)}</textarea>
    <div class="memo-preview-label">预览</div>
    <div class="memo-preview-box">
      <div id="memoPreview" class="memo-rendered memo-size-${fontSize} memo-color-${color}">${renderMemoMarkdown(memoDraft.content)}</div>
    </div>
    <div class="backup-info" id="memoFormDir">${esc(memoDirInfoText())}</div>
    <div class="row" style="margin-top:10px">
      <button class="btn" id="memoFormDirBtn" type="button" style="flex:1">选择保存目录</button>
    </div>
    <p class="hint" style="margin:8px 0 0">文件名不写扩展名时默认保存为 .md；也支持 .txt。保存会写入所选目录或 App 备忘录目录。</p>
    <div class="actions">
      <button class="btn" id="memoCancel" type="button">取消</button>
      <button class="btn primary" id="memoSave" type="button">保存备忘</button>
    </div>
  `);
  modalOnDismiss = ()=>{ if(!memoExitBusy) handleMemoExitAfterClose(); };
  const titleEl = $('#memoTitle');
  const fileEl = $('#memoFileName');
  const contentEl = $('#memoContent');
  const previewEl = $('#memoPreview');
  const fontEl = $('#memoFontSize');
  let fileNameTouched = !!memoDraft.fileName;

  const updatePreview = ()=>{
    previewEl.className = `memo-rendered memo-size-${memoDraft.fontSize || 'normal'} memo-color-${memoDraft.color || 'default'}`;
    previewEl.innerHTML = renderMemoMarkdown(contentEl.value);
  };
  const insertMarkdown = (before, after, placeholder)=>{
    const start = contentEl.selectionStart;
    const end = contentEl.selectionEnd;
    const selected = contentEl.value.slice(start, end) || placeholder || '';
    const text = before + selected + after;
    contentEl.setRangeText(text, start, end, 'end');
    contentEl.focus();
    if(!selected) contentEl.setSelectionRange(start + before.length, start + before.length + (placeholder || '').length);
    updatePreview();
  };

  titleEl.oninput = ()=>{
    if(!fileNameTouched) fileEl.value = defaultMemoFileName(titleEl.value);
  };
  fileEl.oninput = ()=>{ fileNameTouched = true; };
  contentEl.oninput = updatePreview;
  contentEl.addEventListener('keydown', e=>{
    if(!(e.ctrlKey || e.metaKey)) return;
    if(e.key.toLowerCase() === 'b'){ e.preventDefault(); insertMarkdown('**','**','加粗文字'); }
    if(e.key.toLowerCase() === 'i'){ e.preventDefault(); insertMarkdown('*','*','斜体文字'); }
  });
  $$('.memo-toolbar [data-md]').forEach(btn=>{
    btn.onclick = ()=>{
      const kind = btn.dataset.md;
      if(kind === 'bold') insertMarkdown('**','**','加粗文字');
      else if(kind === 'italic') insertMarkdown('*','*','斜体文字');
      else if(kind === 'h1') insertMarkdown('# ','','标题');
      else if(kind === 'h2') insertMarkdown('## ','','小标题');
      else if(kind === 'bullet') insertMarkdown('- ','','列表项');
      else if(kind === 'check') insertMarkdown('- [ ] ','','待办');
      else if(kind === 'quote') insertMarkdown('> ','','引用');
      else if(kind === 'hr') insertMarkdown('\n---\n','','');
    };
  });
  fontEl.onchange = ()=>{
    memoDraft.fontSize = fontEl.value;
    updatePreview();
  };
  $$('.memo-swatch').forEach(btn=>{
    btn.onclick = ()=>{
      memoDraft.color = btn.dataset.color;
      $$('.memo-swatch').forEach(x=>x.classList.toggle('on', x===btn));
      updatePreview();
    };
  });
  $('#memoCancel').onclick = ()=>{ handleMemoCancel(); };
  $('#memoFormDirBtn').onclick = ()=>{
    if(hasNativeFolderApi()){
      try{ PlatformBridge.pickFolder('memo'); }catch(e){ toast('无法打开文件夹选择器'); }
    }else{
      toast('当前环境不支持选择文件夹');
    }
  };
  $('#memoSave').onclick = ()=>{
    const title = titleEl.value.trim() || '无标题';
    const content = contentEl.value;
    let fileName = fileEl.value.trim() || defaultMemoFileName(title);
    const memo = {
      ...memoDraft,
      title,
      content,
      fileName,
      fontSize: memoDraft.fontSize || 'normal',
      color: memoDraft.color || 'default',
      tags: ($('#memoTags') ? $('#memoTags').value : '').split(/[,，、\s]+/).map(x=>x.trim()).filter(Boolean).slice(0,12),
      updatedAt: Date.now()
    };
    if(memoEditingId){
      const idx = state.memos.findIndex(m=>m.id===memoEditingId);
      if(idx >= 0) state.memos[idx] = memo;
      else state.memos.push(memo);
    }else{
      state.memos.push(memo);
    }
    save('memos');
    const result = saveMemoToDisk(memo);
    save('memos');
    if(memoDraftRecordId && window.MenuDrafts){ try{ MenuDrafts.remove(memoDraftRecordId, { deleteMedia:false }); }catch(_){ reportMenuError('memo-module', _); } memoDraftRecordId = null; }
    modalOnDismiss = null;
    closeModal();
    renderMemos();
    if(result && result.ok){
      toast('已保存：' + (result.path || result.name));
      log.info('备忘录已保存: ' + (result.path || result.name));
    }else{
      toast('备忘已存本机，但写入文件失败：' + ((result && result.error) || '未知'));
      log.warn('备忘录写文件失败: ' + ((result && result.error) || ''));
    }
  };
}

function saveMemoToDisk(memo){
  const content = `# ${memo.title}\n\n${memo.content || ''}\n`;
  const name = memo.fileName || defaultMemoFileName(memo.title);
  if(window.AndroidBridge && AndroidBridge.saveMemo){
    const result = bridgeImageCall('saveMemo', name, content);
    if(result.ok){
      memo.fileName = result.name || name;
      memo.path = result.path || '';
      memo.location = result.location || '';
      memo.uri = result.uri || '';
      memo.savedAt = Date.now();
    }
    return result;
  }
  try{
    const blob = new Blob([content], { type: /\.md$/i.test(name) ? 'text/markdown' : 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href), 1500);
    memo.fileName = name;
    memo.path = '浏览器下载';
    memo.location = '下载';
    memo.savedAt = Date.now();
    return { ok:true, name, path:'浏览器下载', location:'下载' };
  }catch(e){
    return { ok:false, error:e.message || String(e) };
  }
}

function saveMemoRecordById(id){
  const memo = state.memos.find(m=>m.id===id);
  if(!memo) return;
  const result = saveMemoToDisk(memo);
  save('memos'); renderMemos();
  if(result && result.ok){ toast('已保存：' + (result.path || result.name)); log.info('备忘录已保存: ' + (result.path || result.name)); }
  else { toast('保存失败：' + ((result && result.error) || '未知')); }
}

$('#memoNew').onclick = ()=>openMemoForm(null);
let memoSearchTimer = null;
$('#memoSearch').oninput = ()=>{
  if(memoSearchTimer) clearTimeout(memoSearchTimer);
  memoSearchTimer = setTimeout(()=>{ memoQuery = $('#memoSearch').value || ''; renderMemos(); }, 150);
};
$('#memoSearchClear').onclick = ()=>{
  $('#memoSearch').value = '';
  memoQuery = '';
  renderMemos();
};
$('#memoPickDir').onclick = ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('memo'); }catch(e){ toast('无法打开文件夹选择器'); }
  }else{
    toast('当前环境不支持选择文件夹');
  }
};
$('#memoClearDir').onclick = ()=>{
  if(hasNativeFolderApi()){ try{ AndroidBridge.clearFolder('memo'); }catch(e){ /* ignore */ } }
  nativeFolders.memo = '';
  updateMemoDirInfo();
  toast('已清除备忘录保存目录');
};
$('#memoList').addEventListener('click', async e=>{
  const more = e.target.closest('[data-memo-more]');
  if(more){ memoRenderLimit = Math.min(100000, memoRenderLimit + MEMO_PAGE_SIZE); renderMemos(); return; }
  const pin = e.target.closest('[data-memo-pin]');
  if(pin){
    const memo = state.memos.find(m=>m.id===pin.dataset.memoPin);
    if(memo){ memo.pinned = !memo.pinned; memo.updatedAt = memo.updatedAt || Date.now(); save('memos'); renderMemos(); }
    return;
  }
  const view = e.target.closest('[data-memo-view]') || e.target.closest('[data-memo-open]');
  if(view){ openMemoView(view.dataset.memoView || view.dataset.memoOpen); return; }
  const edit = e.target.closest('[data-memo-edit]');
  if(edit){ openMemoForm(edit.dataset.memoEdit); return; }
  const saveBtn = e.target.closest('[data-memo-save]');
  if(saveBtn){ saveMemoRecordById(saveBtn.dataset.memoSave); return; }
  const copy = e.target.closest('[data-memo-copy]');
  if(copy){
    const memo = state.memos.find(m=>m.id===copy.dataset.memoCopy);
    if(!memo) return;
    const ok = await copyText(memo.path || '');
    toast(ok ? '地址已复制' : '复制失败');
    return;
  }
  const del = e.target.closest('[data-memo-del]');
  if(del){
    const memo = state.memos.find(m=>m.id===del.dataset.memoDel);
    if(!memo) return;
    const ok = await confirmDanger('永久删除备忘',
      `确定永久删除「${memo.title}」？删除后不可恢复。`, '永久删除');
    if(!ok) return;
    if(window.AndroidBridge && AndroidBridge.deleteMemo && (memo.path || memo.uri || memo.fileName)){
      try{
        const res = AndroidBridge.deleteMemo(memo.uri||'', memo.path||'', memo.fileName||'');
        let parsed = null;
        try{ parsed = typeof res === 'string' ? JSON.parse(res) : res; }catch(e){ /* ignore */ }
        if(parsed && parsed.ok === false){
          toast('删除备忘文件失败：' + (parsed.error || '未知错误'));
          return;
        }
      }catch(e){ log.warn('删除备忘文件异常: ' + (e.message||e)); }
    }
    state.memos = state.memos.filter(m=>m.id!==memo.id);
    save('memos'); renderMemos();
    toast('备忘已永久删除');
    log.info('删除备忘: ' + (memo.title || memo.id));
  }
});

