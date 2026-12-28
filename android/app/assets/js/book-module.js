/* v3.157 菜谱书库与多格式书籍解析域（从 app-core.js 拆出，随 app-core 之后加载） */
/* =========================================================
   菜谱书：导入、拆分、存放位置、打包导入导出
   ========================================================= */
/* 菜谱书正文存放在 IndexedDB，避免把整本书塞进 localStorage */
const BOOK_DB_NAME = 'menu-books-library';
let bookDBPromise = null;

function openBookDB(){
  if(!window.indexedDB) return Promise.reject(new Error('当前环境不支持 IndexedDB'));
  if(bookDBPromise) return bookDBPromise;
  bookDBPromise = withTimeout(new Promise((resolve, reject)=>{
    const req = indexedDB.open(BOOK_DB_NAME, 1);
    req.onupgradeneeded = ()=>{
      const db = req.result;
      if(!db.objectStoreNames.contains('books')) db.createObjectStore('books', { keyPath:'id' });
    };
    req.onsuccess = ()=>resolve(req.result);
    req.onerror = ()=>reject(req.error || new Error('无法打开书籍库'));
  }), 8000, '打开书籍库').catch(e=>{ bookDBPromise = null; throw e; });
  return bookDBPromise;
}

function dbRequest(req){
  return new Promise((resolve, reject)=>{
    req.onsuccess = ()=>resolve(req.result);
    req.onerror = ()=>reject(req.error || new Error('书籍库操作失败'));
  });
}

async function putBookContent(id, content, name){
  const db = await openBookDB();
  const tx = db.transaction('books', 'readwrite');
  tx.objectStore('books').put({ id, content:String(content||''), name:String(name||''), addedAt:new Date().toISOString() });
  await new Promise((resolve, reject)=>{
    tx.oncomplete = resolve;
    tx.onerror = ()=>reject(tx.error || new Error('保存书籍失败'));
    tx.onabort = ()=>reject(tx.error || new Error('保存书籍被中止'));
  });
}

async function getBookContent(id){
  const db = await openBookDB();
  const tx = db.transaction('books', 'readonly');
  return dbRequest(tx.objectStore('books').get(id));
}

async function deleteBookContent(id){
  const db = await openBookDB();
  const tx = db.transaction('books', 'readwrite');
  tx.objectStore('books').delete(id);
  await new Promise((resolve, reject)=>{
    tx.oncomplete = resolve;
    tx.onerror = ()=>reject(tx.error || new Error('删除书籍失败'));
  });
}

async function bookContentKeys(){
  const db = await openBookDB();
  const tx = db.transaction('books', 'readonly');
  return dbRequest(tx.objectStore('books').getAllKeys());
}

const readerState = {
  book:null, content:'', pages:[], page:0, fontSize:18, theme:'light', mode:'page', open:false,
  chunked:false, charsPerPage:0, pdfBook:null
};
const READER_SCROLL_LIMIT = 2 * 1024 * 1024;

function readerThemeValue(){
  if(readerState.theme === 'dark') return 'dark';
  if(readerState.theme === 'sepia') return 'sepia';
  return 'light';
}

function readerTextHtml(text){
  const lines = String(text || '').split('\n');
  let html = '';
  let para = [];
  const flush = ()=>{
    if(!para.length) return;
    html += '<p>' + para.map(l=>esc(l)).join('<br>') + '</p>';
    para = [];
  };
  lines.forEach(line=>{
    const h = line.match(/^\s{0,3}#{1,3}\s+(.+)$/);
    if(h){
      flush();
      html += '<h3>' + esc(h[1].replace(/\s*#+\s*$/, '')) + '</h3>';
    }else if(!line.trim()){
      flush();
    }else{
      para.push(line);
    }
  });
  flush();
  return html || '<p></p>';
}

function pdfReaderPageUrl(book, page){
  const base = book.pageBase || ('/media/pdfbooks/' + encodeURIComponent(book.pdfId) + '/page_');
  return base + String(page + 1).padStart(4, '0') + '.jpg';
}
function paginateReader(){
  const content = readerState.content;
  if(readerState.pdfBook){
    readerState.pages = [];
    readerState.chunked = false;
    const total = Math.max(1, readerState.pdfBook.pageCount || 1);
    readerState.page = Math.max(0, Math.min(total - 1, readerState.page));
    return;
  }
  const box = $('#readerContent');
  const height = Math.max(240, box ? box.clientHeight : 480);
  const charsPerPage = Math.max(260, Math.floor(height / (readerState.fontSize * 1.9)) * 24);
  if(readerState.mode === 'scroll'){
    readerState.pages = [content];
    readerState.chunked = false;
    readerState.page = 0;
    return;
  }
  if(content.length > READER_SCROLL_LIMIT){
    readerState.chunked = true;
    readerState.charsPerPage = charsPerPage;
    readerState.pages = [];
    readerState.page = Math.max(0, Math.min(Math.ceil(content.length / charsPerPage) - 1, readerState.page));
    return;
  }
  readerState.chunked = false;
  const paragraphs = content.split(/\n{2,}/);
  const pages = [];
  let current = '';
  paragraphs.forEach(par=>{
    const block = par.trim();
    if(!block) return;
    if(block.length > charsPerPage){
      if(current){ pages.push(current); current=''; }
      for(let i=0;i<block.length;i+=charsPerPage) pages.push(block.slice(i, i+charsPerPage));
      return;
    }
    if((current + '\n\n' + block).length > charsPerPage && current){
      pages.push(current);
      current = block;
    }else{
      current = current ? current + '\n\n' + block : block;
    }
  });
  if(current) pages.push(current);
  readerState.pages = pages.length ? pages : [''];
  readerState.page = Math.max(0, Math.min(readerState.pages.length - 1, readerState.page));
}

function applyReaderSettings(){
  const reader = $('#reader');
  if(!reader) return;
  reader.classList.remove('theme-light','theme-sepia','theme-dark');
  reader.classList.add('theme-' + readerThemeValue());
  reader.classList.toggle('page-mode', readerState.mode === 'page');
  $('#readerFontSize').textContent = String(readerState.fontSize);
  $$('#reader [data-reader-theme]').forEach(b=>{
    b.classList.toggle('on', b.dataset.readerTheme === readerState.theme);
  });
  $('#readerModeToggle').textContent = readerState.mode === 'page' ? '翻页' : '滚动';
  $('#readerModeToggle').classList.toggle('on', readerState.mode === 'page');
  const box = $('#readerContent');
  if(box) box.style.fontSize = readerState.fontSize + 'px';
}

function readerPageCount(){
  if(readerState.pdfBook) return Math.max(1, readerState.pdfBook.pageCount || 1);
  return readerState.chunked
    ? Math.ceil(readerState.content.length / Math.max(1, readerState.charsPerPage))
    : readerState.pages.length;
}
function readerPageText(index){
  if(readerState.chunked){
    const start = index * readerState.charsPerPage;
    return readerState.content.slice(start, start + readerState.charsPerPage);
  }
  return readerState.pages[index] || '';
}
function renderReader(){
  applyReaderSettings();
  const box = $('#readerContent');
  if(!box) return;
  if(readerState.pdfBook){
    const url = pdfReaderPageUrl(readerState.pdfBook, readerState.page);
    box.innerHTML = '<div class="reader-content-inner reader-pdf-wrap"><img class="reader-pdf-page" src="' + esc(url) + '" alt="PDF 第 ' + (readerState.page + 1) + ' 页"></div>';
    const info = $('#readerPageInfo');
    if(info) info.textContent = (readerState.page + 1) + ' / ' + readerPageCount();
    const toggle = $('#readerModeToggle');
    if(toggle){ toggle.textContent = 'PDF'; toggle.classList.add('on'); }
    return;
  }
  const text = readerState.mode === 'scroll' ? readerState.content : readerPageText(readerState.page);
  box.innerHTML = '<div class="reader-content-inner">' + readerTextHtml(text) + '</div>';
  const info = $('#readerPageInfo');
  if(info){
    info.textContent = readerState.mode === 'scroll'
      ? '滚动阅读'
      : (readerState.page + 1) + ' / ' + readerPageCount();
  }
  if(readerState.mode === 'scroll'){
    box.scrollTop = readerState.book ? (readerState.book.lastScroll || 0) : 0;
  }
}

async function openReader(id){
  const book = (state.books || []).find(b=>b.id === id);
  if(!book){ toast('菜谱书不存在'); return; }
  if(book.kind === 'pdf-images'){
    readerState.book = book;
    readerState.pdfBook = book;
    readerState.content = '';
    readerState.pages = [];
    readerState.mode = 'page';
    readerState.page = Math.max(0, Math.min((book.pageCount || 1) - 1, book.lastPage || 0));
    readerState.fontSize = Math.max(14, Math.min(28, Number(appCfg.readerFont) || 18));
    readerState.theme = appCfg.readerTheme || 'light';
    readerState.open = true;
    $('#readerTitle').textContent = book.name;
    $('#reader').classList.add('show');
    document.body.classList.add('reader-open');
    requestAnimationFrame(()=>{ paginateReader(); renderReader(); });
    return;
  }
  readerState.pdfBook = null;
  try{
    const rec = await getBookContent(id);
    if(!rec || !rec.content){
      toast('这本书没有正文，请重新导入');
      return;
    }
    readerState.book = book;
    readerState.content = rec.content;
    readerState.fontSize = Math.max(14, Math.min(28, Number(appCfg.readerFont) || 18));
    readerState.theme = appCfg.readerTheme || 'light';
    readerState.mode = appCfg.readerMode || 'page';
    if(readerState.content.length > READER_SCROLL_LIMIT && readerState.mode === 'scroll'){
      readerState.mode = 'page';
      toast('大文件已切换到翻页模式，避免一次渲染整本书');
    }
    readerState.page = book.lastPage || 0;
    readerState.open = true;
    $('#readerTitle').textContent = book.name;
    $('#reader').classList.add('show');
    document.body.classList.add('reader-open');
    requestAnimationFrame(()=>{
      paginateReader();
      renderReader();
    });
  }catch(e){
    toast('打开菜谱书失败：' + (e.message||e));
    log.error('打开菜谱书失败: ' + (e.message||e));
  }
}

function closeReader(){
  if(!readerState.open) return;
  if(readerState.book){
    readerState.book.lastPage = readerState.page;
    readerState.book.lastScroll = $('#readerContent')?.scrollTop || 0;
    save('books');
  }
  readerState.open = false;
  readerState.pdfBook = null;
  $('#reader').classList.remove('show');
  document.body.classList.remove('reader-open');
}

function readerTurn(delta){
  if(!readerState.open) return;
  if(readerState.mode === 'scroll'){
    const box = $('#readerContent');
    if(box) box.scrollBy({ top: delta * Math.max(240, box.clientHeight * 0.85), behavior:'smooth' });
    return;
  }
  const next = readerState.page + delta;
  if(next < 0 || next >= readerPageCount()) return;
  readerState.page = next;
  renderReader();
  if(readerState.book){
    readerState.book.lastPage = readerState.page;
    save('books');
  }
}

function setReaderFont(delta){
  if(readerState.pdfBook) return;
  readerState.fontSize = Math.max(14, Math.min(28, readerState.fontSize + delta));
  appCfg.readerFont = readerState.fontSize;
  saveCfg();
  paginateReader();
  renderReader();
  if(readerState.book){ readerState.book.lastPage = readerState.page; save('books'); }
}

$('#readerBack').onclick = closeReader;
$('#readerFontMinus').onclick = ()=>setReaderFont(-2);
$('#readerFontPlus').onclick = ()=>setReaderFont(2);
$('#readerPrev').onclick = ()=>readerTurn(-1);
$('#readerNext').onclick = ()=>readerTurn(1);
$('#readerModeToggle').onclick = ()=>{
  if(readerState.pdfBook){ toast('PDF 固定为图片翻页'); return; }
  if(readerState.mode === 'page' && readerState.content.length > READER_SCROLL_LIMIT){
    toast('大文件请使用翻页模式，避免一次渲染整本书');
    return;
  }
  readerState.mode = readerState.mode === 'page' ? 'scroll' : 'page';
  appCfg.readerMode = readerState.mode;
  saveCfg();
  readerState.page = 0;
  paginateReader();
  renderReader();
};
$$('#reader [data-reader-theme]').forEach(btn=>{
  btn.onclick = ()=>{
    readerState.theme = btn.dataset.readerTheme || 'light';
    appCfg.readerTheme = readerState.theme;
    saveCfg();
    applyReaderSettings();
  };
});
(function initReaderGestures(){
  const box = $('#readerContent');
  if(!box) return;
  let sx=0, sy=0, tracking=false;
  box.addEventListener('touchstart', e=>{
    if(readerState.mode !== 'page' || !e.touches || !e.touches.length) return;
    tracking = true; sx = e.touches[0].clientX; sy = e.touches[0].clientY;
  }, {passive:true});
  box.addEventListener('touchend', e=>{
    if(!tracking || readerState.mode !== 'page' || !e.changedTouches || !e.changedTouches.length) return;
    tracking = false;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if(Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy)) readerTurn(dx < 0 ? 1 : -1);
  }, {passive:true});
})();
let readerResizeTimer = null;
window.addEventListener('resize', ()=>{
  if(!readerState.open) return;
  if(readerResizeTimer) clearTimeout(readerResizeTimer);
  readerResizeTimer = setTimeout(()=>{
    readerResizeTimer = null;
    requestAnimationFrame(()=>{
      paginateReader();
      renderReader();
    });
  }, 150);
});
document.addEventListener('keydown', e=>{
  if(!readerState.open) return;
  if(e.key === 'Escape') closeReader();
  if(e.key === 'ArrowLeft') readerTurn(-1);
  if(e.key === 'ArrowRight') readerTurn(1);
});

async function importBookForReader(file, opts){
  opts = opts || {};
  const MAX_BOOK_FILE_SIZE = 500 * 1024 * 1024;
  if(file.size > MAX_BOOK_FILE_SIZE) throw new Error('书籍文件超过 500MB');
  if(file.size > 200 * 1024 * 1024){
    const ok = confirm('文件约 ' + fmtSize(file.size) + '，解析和阅读可能较慢，确定继续吗？');
    if(!ok) return;
  }
  const ext = bookExt(file.name);
  const supported = ['txt','md','markdown','json','docx','epub','odt','rtf','html','htm'];
  if(ext === 'pdf') throw new Error('PDF 请使用「添加 PDF（图片阅读）」按原生方式导入');
  if(!supported.includes(ext)){
    throw new Error('支持 TXT / MD / JSON / DOCX / EPUB / ODT / RTF / HTML；旧版 DOC 请另存为 DOCX');
  }
  if(['docx','epub','odt'].includes(ext)){
    try{
      const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
      if(!(head[0] === 0x50 && head[1] === 0x4B)){
        throw new Error('文件不是有效的 ZIP 格式（' + ext.toUpperCase() + '）');
      }
    }catch(e){
      if(/不是有效/.test(e.message || '')) throw e;
      throw new Error('无法读取文件头，文件可能已损坏');
    }
  }
  try{
    if(navigator.storage && navigator.storage.estimate){
      const est = await navigator.storage.estimate();
      if(est.quota && (est.usage || 0) + file.size * 1.2 > est.quota * 0.95){
        throw new Error('存储空间不足，无法导入 ' + fmtSize(file.size) + ' 的书');
      }
    }
  }catch(e){
    if(/存储空间不足/.test(e.message || '')) throw e;
  }
  const text = await withLoading('正在解析 ' + ext.toUpperCase() + ' · ' + fmtSize(file.size) + '…', async ()=>{
    let value = await extractBookText(file, ext);
    if(!value || !value.trim()) throw new Error('文件内容为空');
    if(ext === 'json'){
      try{ value = JSON.stringify(JSON.parse(value), null, 2); }catch(e){ /* 保留原文 */ }
    }
    if(value.length > 500 * 1024 * 1024) throw new Error('解析后的正文超过 500MB');
    return value;
  });
  const id = uid();
  const size = text.length < 50 * 1024 * 1024 ? new Blob([text]).size : text.length * 2;
  try{
    if(navigator.storage && navigator.storage.estimate){
      const est = await navigator.storage.estimate();
      if(est.quota && est.quota > 0 && (est.usage || 0) + size > est.quota * 0.9){
        throw new Error('存储空间不足，无法保存这本 ' + fmtSize(file.size) + ' 的书');
      }
    }
  }catch(e){
    if(/存储空间不足/.test(e.message || '')) throw e;
  }
  await putBookContent(id, text, file.name);
  if(text.length <= 10 * 1024 * 1024){
    const verify = await getBookContent(id);
    if(!verify || String(verify.content || '').length !== text.length){
      try{ await deleteBookContent(id); }catch(e){ /* ignore */ }
      throw new Error('书籍正文写入校验失败，请重试');
    }
  }
  const binary = ['pdf','docx','epub','odt','rtf','html','htm'].includes(ext);
  const baseName = file.name.replace(/\.[^.]+$/,'') || file.name;
  const saveName = binary ? baseName + '_' + ext + '.txt' : file.name;
  const meta = {
    id, name:file.name, format:ext, path:nativeFolders.books ? nativeFolders.books + '/' + saveName : '系统下载/' + saveName,
    saveName, size:file.size, contentSize:size, extracted:binary, readOnly:true, recipeCount:0,
    lastPage:0, lastScroll:0, importedAt:new Date().toISOString()
  };
  state.books = state.books || [];
  state.books.push(meta);
  save('books');
  const quietSave = !!opts.silent && window.PlatformBridge && PlatformBridge.hasMethod('saveFileQuiet');
  if(window.PlatformBridge && PlatformBridge.canSaveFileEx() && file.size <= 100 * 1024 * 1024 && (!opts.silent || quietSave)){
    try{ if(quietSave) PlatformBridge.saveFileQuiet(saveName, utf8ToBase64(text), 'books'); else PlatformBridge.saveFileEx(saveName, utf8ToBase64(text), 'books'); }catch(e){ log.warn('保存书籍失败: '+(e.message||e)); }
  }
  if(!opts.silent){ renderBooks(); toast('已加入书库（仅阅读，未导入菜品目录）'); }
  log.info('菜谱书仅阅读导入: ' + file.name + '，未生成菜品');
}

let pdfImportBusy = false, pdfImportRendering = false;
function setPdfImportUI(show, text){
  const box = $('#pdfImportInfo'), btn = $('#bookPdfNative'), cancel = $('#pdfImportCancel');
  if(!box) return;
  box.style.display = show ? 'block' : 'none';
  if(show) box.textContent = text || '正在渲染 PDF…';
  if(btn) btn.disabled = !!show;
  if(cancel) cancel.style.display = show && pdfImportBusy && pdfImportRendering ? 'inline-block' : 'none';
  if(!show){ pdfImportBusy = false; pdfImportRendering = false; }
}
window.onNativeMemoryPressure = function(level){
  try{
    flushSave();
    log.warn('系统内存压力，已强制保存数据: level=' + level);
    if(Number(level) >= 80){
      document.documentElement.dataset.perf = 'low';
      if(readerState.open) renderReader();
    }
  }catch(e){ /* ignore */ }
};
window.onNativePdfImportProgress = function(done, total){
  pdfImportRendering = true;
  setPdfImportUI(true, '正在渲染 PDF：' + done + ' / ' + total + ' 页');
};
window.onNativePdfImportCancelled = function(){
  setPdfImportUI(false);
  toast('已取消 PDF 导入');
};
window.onNativePdfImportError = function(message){
  setPdfImportUI(false);
  const msg = String(message || '未知错误');
  toast('PDF 导入失败：' + msg);
  log.error('PDF 导入失败: ' + msg);
};
window.onNativePdfBookImported = function(json){
  setPdfImportUI(false);
  try{
    const data = typeof json === 'string' ? JSON.parse(json) : (json || {});
    if(!data.id || !data.pages) throw new Error('PDF 回调数据无效');
    state.books = state.books || [];
    if(state.books.some(b=>b.pdfId === data.id)) return;
    const book = {
      id:uid(), name:data.name || 'PDF 书籍', format:'pdf', kind:'pdf-images',
      pdfId:String(data.id), pageCount:Number(data.pages) || 0,
      failedPages:Number(data.failed) || 0,
      pageBase:'/media/pdfbooks/' + encodeURIComponent(data.id) + '/page_',
      size:Number(data.size) || 0, contentSize:0, extracted:true, readOnly:true, recipeCount:0,
      lastPage:0, lastScroll:0, importedAt:new Date().toISOString()
    };
    state.books.push(book);
    save('books');
    renderBooks();
    toast(book.failedPages > 0
      ? '已加入书库：' + book.pageCount + ' 页，其中 ' + book.failedPages + ' 页显示占位图'
      : '已加入书库（PDF 图片阅读，未导入菜品目录）');
    log.info('PDF 图片书籍导入: ' + book.name + ' · ' + book.pageCount + ' 页');
  }catch(e){
    toast('PDF 导入回调失败：' + (e.message || e));
    log.error('PDF 回调失败: ' + (e.message || e));
  }
};
$('#bookPdfNative').onclick = ()=>{
  if(pdfImportBusy) return;
  if(window.AndroidBridge && AndroidBridge.pickPdfBook){
    pdfImportBusy = true;
    pdfImportRendering = false;
    setPdfImportUI(true, '请选择 PDF 文件…');
    try{ AndroidBridge.pickPdfBook(); }catch(e){ pdfImportBusy = false; setPdfImportUI(false); toast('无法打开 PDF 选择器'); }
  }else{
    toast('当前环境不支持原生 PDF 阅读，请使用 TXT/EPUB/DOCX');
  }
};
$('#pdfImportCancel').onclick = ()=>{
  try{
    if(window.AndroidBridge && typeof AndroidBridge.cancelPdfImport === 'function') AndroidBridge.cancelPdfImport();
    else if(window.AndroidBridge && typeof AndroidBridge.cancelPdfBook === 'function') AndroidBridge.cancelPdfBook();
  }catch(e){ log.warn('取消 PDF 导入失败: ' + (e.message||e)); }
};

function renderBooks(){
  const box = $('#bookList');
  if(!box) return;
  const books = Array.isArray(state.books) ? state.books : [];
  if(!books.length){
    box.innerHTML = '<p class="empty" style="margin:4px 0">书库还是空的，导入一本菜谱书开始阅读</p>';
    updateBookShortcut();
    return;
  }
  box.innerHTML = books.map(b=>`
    <div class="book-item">
      <div class="book-item-head"><b>📖 ${esc(b.name)}</b><span class="mini">${esc((b.format||'txt').toUpperCase())}</span><span class="book-readonly">仅阅读</span>${b.missingContent?'<span class="book-readonly">正文缺失</span>':''}</div>
      <div class="book-meta">${b.kind === 'pdf-images' ? (b.pageCount || 0) + ' 页 · ' + fmtSize(b.size || 0) : (b.contentSize || b.size ? fmtSize(b.contentSize || b.size) : '') + ' · ' + esc(b.path || '')}</div>
      <div class="book-actions">
        <button class="mini" data-book-open="${esc(b.id)}" type="button">阅读</button>
        <button class="mini danger" data-book-remove="${esc(b.id)}" type="button">移除</button>
      </div>
    </div>
  `).join('');
  $$('#bookList [data-book-open]').forEach(btn=>{
    btn.onclick = ()=>openReader(btn.dataset.bookOpen);
  });
  $$('#bookList [data-book-remove]').forEach(btn=>{
    btn.onclick = async ()=>{
      const id = btn.dataset.bookRemove;
      const book = (state.books||[]).find(b=>b.id===id);
      if(!book) return;
      const ok = await confirmDanger('移除菜谱书', `将从书库移除《${book.name}》，并删除保存到文件夹里的书籍文本。已导入的菜品不会删除。`, '确认移除');
      if(!ok) return;
      pushSnapshot('移除书籍前');
      let disk = { ok:true, deleted:false };
      if(book.kind === 'pdf-images' && book.pdfId && window.AndroidBridge && AndroidBridge.deletePdfBook){
        try{ AndroidBridge.deletePdfBook(book.pdfId); disk.deleted = true; }catch(e){ log.warn('删除 PDF 页面失败: ' + (e.message||e)); }
      }else if(window.AndroidBridge && AndroidBridge.deleteBookFile){
        try{
          const fileName = book.saveName || (book.path ? String(book.path).split('/').pop() : '') || book.name;
          const raw = AndroidBridge.deleteBookFile(fileName);
          if(raw) disk = JSON.parse(raw);
        }catch(e){ log.warn('删除书籍文本失败: ' + (e.message||e)); }
      }
      try{ await deleteBookContent(id); }catch(e){ log.warn('删除书籍正文失败: '+(e.message||e)); }
      state.books = (state.books||[]).filter(b=>b.id!==id);
      save('books');
      renderBooks();
      toast(disk.deleted ? '已移除菜谱书，并删除文件夹中的文本' : '已移除菜谱书');
    };
  });
  updateBookShortcut();
}

function updateBookDirInfo(){
  const el = $('#bookDirInfo');
  if(el){
    el.textContent = nativeFolders.books
      ? `菜谱书保存到：${nativeFolders.books}`
      : '未选择存放位置：导入的书籍会保存到系统下载目录';
  }
  renderBooks();
}

function bookExt(name){
  const m = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : 'txt';
}


/* =========================================================
   多格式书籍解析：TXT / MD / JSON / PDF / DOCX / EPUB / ODT / RTF / HTML
   ========================================================= */
function readFileBuffer(file){
  return new Promise((resolve, reject)=>{
    const reader = new FileReader();
    reader.onload = ()=>resolve(new Uint8Array(/** @type {ArrayBuffer} */ (reader.result) || new ArrayBuffer(0)));
    reader.onerror = ()=>reject(new Error('读取文件失败'));
    reader.readAsArrayBuffer(file);
  });
}
function decodeTextBytes(bytes){
  if(!bytes || !bytes.length) return '';
  try{
    if(bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF){
      return new TextDecoder('utf-8').decode(bytes.subarray(3));
    }
    if(bytes[0] === 0xFF && bytes[1] === 0xFE){
      return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    }
    if(bytes[0] === 0xFE && bytes[1] === 0xFF){
      return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    }
    try{ return new TextDecoder('utf-8', {fatal:true}).decode(bytes); }catch(e){ /* ignore */ }
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1200));
    const m = head.match(/encoding\s*=\s*["']([^"']+)["']/i);
    if(m){
      const label = m[1].toLowerCase();
      try{ return new TextDecoder(label).decode(bytes); }catch(e){ /* ignore */ }
    }
    for(const label of ['gbk','gb18030','big5']){
      try{
        const text = new TextDecoder(label).decode(bytes);
        if(text && !text.includes('\ufffd')) return text;
      }catch(e){ /* ignore */ }
    }
    return new TextDecoder('utf-8').decode(bytes);
  }catch(e){
    let out = '';
    for(let i=0;i<bytes.length;i+=0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return out;
  }
}
function bytesToLatin1(bytes){
  let out = '';
  for(let i=0;i<bytes.length;i+=0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return out;
}
function ensureFflate(){
  if(window.fflate && window.fflate.unzipSync) return Promise.resolve(window.fflate);
  return Promise.reject(new Error('ZIP 解压库未内置'));
}
async function zipEntries(bytes){
  const lib = await ensureFflate();
  if(!lib.unzipSync) throw new Error('ZIP 解压库不可用');
  let total = 0;
  try{
    return lib.unzipSync(bytes, { filter:file=>{
      total += Number(file.originalSize) || Number(file.size) || 0;
      if(total > 1500 * 1024 * 1024) throw new Error('压缩包解压后超过 1.5GB，已停止解析');
      return true;
    }});
  }catch(e){
    if(/1\.5GB/.test(e.message || '')) throw e;
    throw new Error('ZIP 解析失败：' + (e.message || '文件可能已损坏'));
  }
}
function zipGet(files, path){
  if(files[path]) return files[path];
  const key = Object.keys(files).find(k=>k.toLowerCase() === String(path).toLowerCase());
  return key ? files[key] : null;
}
function normalizeZipPath(path){
  return String(path || '').replace(/\\/g,'/').replace(/^\.?\//,'');
}
function resolveZipPath(basePath, href){
  try{
    const u = new URL(decodeURI(String(href||'')), 'http://book.local/' + normalizeZipPath(basePath));
    return normalizeZipPath(decodeURIComponent(u.pathname)).replace(/^\/+/,'');
  }catch(e){
    const dir = normalizeZipPath(basePath).split('/').slice(0,-1).join('/');
    return normalizeZipPath((dir ? dir + '/' : '') + href);
  }
}
function htmlToBookText(source){
  try{
    const cleaned = String(source || '')
      .replace(/<script[\s\S]*?<\/script>/gi,'')
      .replace(/<style[\s\S]*?<\/style>/gi,'')
      .replace(/<svg[\s\S]*?<\/svg>/gi,'');
    const doc = new DOMParser().parseFromString(cleaned, 'text/html');
    doc.querySelectorAll('br,p,div,h1,h2,h3,h4,h5,h6,li,tr,section,article').forEach(el=>{
      el.appendChild(doc.createTextNode('\n'));
    });
    return cleanBookText(doc.body ? doc.body.textContent : cleaned.replace(/<[^>]+>/g,'\n'));
  }catch(e){
    return cleanBookText(String(source||'').replace(/<[^>]+>/g,'\n'));
  }
}
function cleanBookText(text){
  return String(text || '')
    .replace(/\r/g,'')
    .replace(/\u00a0/g,' ')
    .replace(/[ \t]+\n/g,'\n')
    .replace(/\n[ \t]+/g,'\n')
    .replace(/\n{3,}/g,'\n\n')
    .trim();
}
async function extractDocxText(bytes){
  const files = await zipEntries(bytes);
  const doc = zipGet(files, 'word/document.xml');
  if(!doc) throw new Error('DOCX 缺少 word/document.xml，可能是旧版 DOC 文件');
  const xml = decodeTextBytes(doc);
  let out = '';
  try{
    const dom = new DOMParser().parseFromString(xml, 'application/xml');
    const walk = (node)=>{
      if(!node) return;
      if(node.nodeType === 3){ out += node.nodeValue || ''; return; }
      if(node.nodeType !== 1) return;
      const name = node.localName || node.nodeName;
      if(name === 't'){ out += node.textContent || ''; return; }
      if(name === 'tab'){ out += '\t'; return; }
      if(name === 'br' || name === 'cr'){ out += '\n'; return; }
      if(name === 'instrText' || name === 'delText') return;
      for(let c=node.firstChild;c;c=c.nextSibling) walk(c);
      if(name === 'p' || name === 'tr') out += '\n';
      if(name === 'tc') out += '\t';
    };
    walk(dom.documentElement);
  }catch(e){
    out = xml.replace(/<w:tab[^>]*\/>/g,'\t').replace(/<w:br[^>]*\/>/g,'\n').replace(/<\/w:p>/g,'\n').replace(/<[^>]+>/g,'');
  }
  out = cleanBookText(out);
  if(!out) throw new Error('DOCX 中没有可读取的文字');
  return out;
}
async function extractEpubText(bytes){
  const files = await zipEntries(bytes);
  const container = zipGet(files, 'META-INF/container.xml');
  let opfPath = '';
  if(container){
    try{
      const cdoc = new DOMParser().parseFromString(decodeTextBytes(container), 'application/xml');
      const root = cdoc.querySelector('rootfile');
      opfPath = root ? root.getAttribute('full-path') : '';
    }catch(e){ /* ignore */ }
  }
  if(!opfPath){
    opfPath = Object.keys(files).find(k=>/\.opf$/i.test(k)) || '';
  }
  let ordered = [];
  if(opfPath){
    const opfBytes = zipGet(files, opfPath);
    if(opfBytes){
      try{
        const odoc = new DOMParser().parseFromString(decodeTextBytes(opfBytes), 'application/xml');
        const manifest = {};
        odoc.querySelectorAll('manifest > item').forEach(item=>{
          manifest[item.getAttribute('id')] = item.getAttribute('href');
        });
        odoc.querySelectorAll('spine > itemref').forEach(ref=>{
          const href = manifest[ref.getAttribute('idref')];
          if(href) ordered.push(resolveZipPath(opfPath, href));
        });
      }catch(e){ /* ignore */ }
    }
  }
  if(!ordered.length){
    ordered = Object.keys(files).filter(k=>/\.(xhtml|html|htm)$/i.test(k) && !/nav\.x?html?$/i.test(k)).sort();
  }
  const parts = [];
  let totalLen = 0;
  for(const path of ordered){
    const data = zipGet(files, path);
    if(!data) continue;
    const text = htmlToBookText(decodeTextBytes(data));
    if(text){ parts.push(text); totalLen += text.length + 2; }
    if(totalLen > 5000000) break;
  }
  const out = cleanBookText(parts.join('\n\n'));
  if(!out) throw new Error('EPUB 中没有可读取的正文');
  return out;
}
async function extractOdtText(bytes){
  const files = await zipEntries(bytes);
  const content = zipGet(files, 'content.xml');
  if(!content) throw new Error('ODT 缺少 content.xml');
  const xml = decodeTextBytes(content);
  let out = '';
  try{
    const dom = new DOMParser().parseFromString(xml, 'application/xml');
    const walk = (node)=>{
      if(!node) return;
      if(node.nodeType === 3){ out += node.nodeValue || ''; return; }
      if(node.nodeType !== 1) return;
      const name = node.localName || node.nodeName;
      if(name === 's'){
        const count = Math.max(1, Math.min(100, parseInt(node.getAttribute('text:c') || node.getAttribute('c') || '1', 10) || 1));
        out += ' '.repeat(count);
        return;
      }
      if(name === 'tab'){ out += '\t'; return; }
      if(name === 'line-break'){ out += '\n'; return; }
      for(let c=node.firstChild;c;c=c.nextSibling) walk(c);
      if(name === 'p' || name === 'h' || name === 'table-cell') out += '\n';
    };
    walk(dom.documentElement);
  }catch(e){
    out = xml.replace(/<text:p[^>]*>/g,'').replace(/<\/text:p>/g,'\n').replace(/<[^>]+>/g,'');
  }
  out = cleanBookText(out);
  if(!out) throw new Error('ODT 中没有可读取的文字');
  return out;
}
function extractRtfText(bytes){
  let s = bytesToLatin1(bytes);
  const cpMatch = s.match(/\\ansicpg(\d+)/);
  const cp = cpMatch ? cpMatch[1] : '1252';
  const label = cp === '936' ? 'gbk' : cp === '950' ? 'big5' : cp === '65001' ? 'utf-8' : 'windows-' + cp;
  s = s.replace(/\{\\fonttbl[\s\S]*?\}\}/gi, '')
       .replace(/\{\\colortbl[\s\S]*?\}\}/gi, '')
       .replace(/\{\\stylesheet[\s\S]*?\}\}/gi, '')
       .replace(/\{\\\*[\s\S]*?\}\}/gi, '');
  s = s.replace(/(?:\\'[0-9a-f]{2})+/gi, run=>{
    const arr = [];
    const re = /\\'([0-9a-f]{2})/gi;
    let m;
    while((m = re.exec(run))) arr.push(parseInt(m[1], 16));
    try{ return new TextDecoder(label).decode(new Uint8Array(arr)); }
    catch(e){ return String.fromCharCode.apply(null, arr); }
  });
  s = s.replace(/\\u(-?\d+)\??/g, (_,n)=>String.fromCharCode((Number(n)+65536)%65536));
  s = s.replace(/\\par[d]?/gi,'\n').replace(/\\line/gi,'\n').replace(/\\tab/gi,'\t');
  s = s.replace(/\\[a-z]+-?\d* ?/gi,'').replace(/[{}]/g,'');
  s = cleanBookText(s);
  if(!s) throw new Error('RTF 中没有可读取的文字');
  return s;
}
async function extractBookText(file, ext){
  const e = String(ext || bookExt(file.name)).toLowerCase();
  if(e === 'pdf') throw new Error('PDF 请使用「添加 PDF（图片阅读）」按原生方式导入');
  if(e === 'docx') return extractDocxText(await readFileBuffer(file));
  if(e === 'epub') return extractEpubText(await readFileBuffer(file));
  if(e === 'odt') return extractOdtText(await readFileBuffer(file));
  if(e === 'rtf') return extractRtfText(await readFileBuffer(file));
  if(e === 'html' || e === 'htm') return htmlToBookText(await readFileText(file));
  return await readFileText(file);
}

function utf8ToBase64(str){
  const bytes = new TextEncoder().encode(String(str || ''));
  let bin = '';
  const chunk = 0x8000;
  for(let i=0;i<bytes.length;i+=chunk){
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function readFileText(file){
  return decodeTextBytes(await readFileBuffer(file));
}

$('#bookPickDir').onclick = ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('books'); }catch(e){ toast('无法打开文件夹选择器'); }
  }else{
    toast('当前环境不支持选择文件夹');
  }
};
$('#bookImport').onclick = ()=>$('#bookFile').click();
$('#bookFile').onchange = async (e)=>{
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if(!file) return;
  try{
    await importBookForReader(file);
  }catch(err){
    toast('导入失败：' + (err.message||err));
    log.error('菜谱书导入失败: ' + (err.message||err));
  }
};
$('#bookPackageExport').onclick = async ()=>{
  const books = Array.isArray(state.books) ? state.books.filter(b=>b && b.kind !== 'pdf-images') : [];
  if(!books.length){ toast('书库没有可打包的文字书籍（PDF 图片书不支持打包）'); return; }
  try{
    const packed = [];
    for(const b of books){
      let content = '';
      try{
        const rec = await getBookContent(b.id);
        content = rec && rec.content ? rec.content : '';
      }catch(e){ log.warn('读取书籍正文失败: ' + (e.message||e)); }
      packed.push({ ...b, content });
    }
    const pkg = {
      app:'menu',
      type:'menu-book-library-package',
      version:2,
      exportedAt:new Date().toISOString(),
      books:packed
    };
    const text = JSON.stringify(pkg);
    const fileName = '菜谱书库_' + TimeUtil.today() + '.json';
    if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){
      PlatformBridge.saveFileEx(fileName, utf8ToBase64(text), 'books');
      $('#bookStatus').textContent = `已提交保存：${fileName}（${books.length} 本书）`;
      toast('正在保存菜谱书库');
    }else{
      const blob = new Blob([text], {type:'application/json'});
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(()=>URL.revokeObjectURL(a.href), 1000);
      $('#bookStatus').textContent = `已下载：${fileName}`;
    }
  }catch(e){
    toast('打包导出失败：' + (e.message||e));
  }
};
$('#bookPackageImport').onclick = ()=>$('#bookPackageFile').click();
$('#bookPackageFile').onchange = async (e)=>{
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if(file) await importBookLibraryPackage(file);
};

async function importBookLibraryPackage(file){
  try{
    if(file.size > 24 * 1024 * 1024) throw new Error('菜谱书库包超过 24MB');
    const pkg = JSON.parse(await readFileText(file));
    const isNew = pkg && pkg.type === 'menu-book-library-package' && Array.isArray(pkg.books);
    const isLegacy = pkg && pkg.type === 'recipe-book-package' && Array.isArray(pkg.books);
    if(!isNew && !isLegacy) throw new Error('不是有效的菜谱书库包');
    const ok = await confirmDanger('导入菜谱书库', `将合并 ${pkg.books.length} 本书到当前书库，不会自动拆分成菜品。`, '合并导入');
    if(!ok) return;
    pushSnapshot('导入书库包前');
    const ids = new Set((state.books||[]).map(b=>b.id));
    let added = 0, withContent = 0;
    for(const b of pkg.books){
      if(!b || !b.id || !b.name || ids.has(b.id)) continue;
      if(b.kind === 'pdf-images' || String(b.format || '').toLowerCase() === 'pdf') continue;
      const id = sanitizeString(b.id,50).replace(/[^a-zA-Z0-9_-]/g,'');
      if(!id) continue;
      const content = typeof b.content === 'string' ? b.content : '';
      if(content){
        await putBookContent(id, content, b.name);
        withContent++;
      }
      state.books = state.books || [];
      state.books.push({
        id,
        name:sanitizeString(b.name,120),
        format:sanitizeString(b.format||'txt',12),
        path:sanitizeString(b.path||'书库包导入',500),
        size:Number.isFinite(b.size)?b.size:0,
        contentSize:content ? new Blob([content]).size : 0,
        lastPage:0,
        lastScroll:0,
        importedAt:sanitizeString(b.importedAt||'',40)
      });
      ids.add(id);
      added++;
    }
    save('books');
    renderBooks();
    toast(`书库导入完成：${added} 本，其中 ${withContent} 本可直接阅读`);
  }catch(e){
    toast('菜谱书库导入失败：' + (e.message||e));
    log.error('菜谱书库导入失败: ' + (e.message||e));
  }
}

function refreshToolInfo(){
  const set = (id, text)=>{ const el=$(id); if(el) el.textContent = text; };
  if(!window.AndroidBridge || !AndroidBridge.getMemoryInfo){
    ['#toolMemUsed','#toolMemAvail','#toolPss','#toolCache','#toolStorage','#toolHeap']
      .forEach(id=>set(id, '--'));
    return;
  }
  try{
    const info = JSON.parse(AndroidBridge.getMemoryInfo() || '{}');
    if(info.ok === false){ throw new Error(info.error || '读取失败'); }
    set('#toolMemUsed', fmtSize(info.used));
    set('#toolMemAvail', fmtSize(info.avail));
    set('#toolPss', fmtSize(info.pss));
    set('#toolCache', fmtSize(info.cache));
    set('#toolStorage', fmtSize(info.storageFree) + ' 可用');
    set('#toolHeap', Math.round((info.heapUsed || 0) / 1048576) + ' / ' + Math.round((info.heapMax || 0) / 1048576) + ' MB');
  }catch(e){
    ['#toolMemUsed','#toolMemAvail','#toolPss','#toolCache','#toolStorage','#toolHeap']
      .forEach(id=>set(id, '读取失败'));
    log.warn('读取内存信息失败: ' + (e.message||e));
  }
}

window.onNativeCacheCleared = function(beforeJson, afterJson){
  try{
    const before = JSON.parse(beforeJson || '{}');
    const after = JSON.parse(afterJson || '{}');
    refreshToolInfo();
    const freed = Math.max(0, (before.cache || 0) - (after.cache || 0));
    toast(freed > 0 ? '清理完成，释放约 ' + fmtSize(freed) : '清理完成');
    log.info('缓存清理完成，释放: ' + fmtSize(freed));
  }catch(e){
    refreshToolInfo();
    toast('缓存已清理');
  }
};

let dlLastDone = 0;
let dlLastTime = 0;

window.onNativeDownloadProgress = function(done, total, percent){
  const d = Number(done) || 0;
  const t = Number(total) || 0;
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  const bar = $('#dlProgressBar');
  const text = $('#dlProgressText');
  if(bar) bar.style.width = p + '%';
  const now = Date.now();
  let speed = 0;
  if(dlLastTime && now > dlLastTime){
    speed = Math.max(0, (d - dlLastDone) * 1000 / (now - dlLastTime));
  }
  dlLastDone = d;
  dlLastTime = now;
  if(text){
    text.textContent = p + '% · ' + fmtSize(d) + (t > 0 ? ' / ' + fmtSize(t) : '') +
      (speed > 0 ? ' · ' + fmtSize(speed) + '/s' : '');
  }
};

window.onNativeDownloadDone = function(ok, path, name, error){
  const btn = $('#dlStart');
  if(btn) btn.disabled = false;
  const cancelBtn = $('#dlCancel');
  if(cancelBtn) cancelBtn.style.display = 'none';
  const status = $('#dlStatus');
  if(ok === '1' || ok === 'true' || ok === true){
    const bar = $('#dlProgressBar');
    if(bar) bar.style.width = '100%';
    const text = '下载完成：' + (path || name || '');
    if(status) status.textContent = text;
    toast('下载完成：' + (name || ''));
    log.info('自定义下载完成: ' + text);
  }else if(/取消|cancel/i.test(error || '')){
    const bar = $('#dlProgressBar');
    if(bar) bar.style.width = '0%';
    if(status) status.textContent = '已取消';
    const progressText = $('#dlProgressText');
    if(progressText) progressText.textContent = '已取消';
    toast('已取消下载');
    log.info('自定义下载已取消');
  }else{
    const text = '下载失败：' + (error || '未知错误');
    if(status) status.textContent = text;
    toast(text);
    log.warn(text);
  }
};

function downloadFileNameFromUrl(raw){
  try{
    const u = new URL(raw);
    const name = decodeURIComponent((u.pathname.split('/').pop() || '').trim());
    return name || ('download_' + Date.now() + '.bin');
  }catch(e){
    return 'download_' + Date.now() + '.bin';
  }
}

$('#dlUrl').oninput = ()=>{
  if(!dlNameTouched){
    const name = downloadFileNameFromUrl($('#dlUrl').value.trim());
    $('#dlName').value = /^https?:\/\//.test($('#dlUrl').value.trim()) ? name : '';
  }
};
$('#dlName').oninput = ()=>{ dlNameTouched = true; };
$('#dlPickDir').onclick = ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('download'); }catch(e){ toast('无法打开文件夹选择器'); }
  }else{
    toast('当前环境不支持选择文件夹');
  }
};
$('#dlOpenDir').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.openDownloadFolder){
    try{ AndroidBridge.openDownloadFolder(); }catch(e){ toast('无法打开下载目录'); }
  }else{
    toast('当前环境不支持打开目录');
  }
};
$('#dlStart').onclick = ()=>{
  const url = $('#dlUrl').value.trim();
  if(!/^https?:\/\//i.test(url)){ toast('请输入有效的 http/https 下载地址'); return; }
  const name = $('#dlName').value.trim() || downloadFileNameFromUrl(url);
  const threads = Number($('#dlThreads').value) || 4;
  const status = $('#dlStatus');
  if(window.AndroidBridge && AndroidBridge.downloadFile){
    $('#dlStart').disabled = true;
    $('#dlCancel').style.display = 'block';
    $('#dlCancel').disabled = false;
    $('#dlProgressWrap').style.display = 'block';
    $('#dlProgressBar').style.width = '0%';
    $('#dlProgressText').textContent = '准备下载…';
    if(status) status.textContent = '下载中…';
    dlLastDone = 0;
    dlLastTime = 0;
    try{
      AndroidBridge.downloadFile(url, name, threads);
    }catch(e){
      $('#dlStart').disabled = false;
      $('#dlCancel').style.display = 'none';
      if(status) status.textContent = '下载失败：' + (e.message || e);
      toast('下载失败');
    }
  }else{
    try{
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      if(status) status.textContent = '已交给浏览器下载';
      toast('已交给浏览器下载');
    }catch(e){
      toast('下载失败');
    }
  }
};
$('#dlCancel').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.cancelDownload){
    try{
      AndroidBridge.cancelDownload();
      $('#dlCancel').disabled = true;
      $('#dlStatus').textContent = '取消中…';
    }catch(e){
      toast('取消失败');
    }
  }
};

function looksLikeMagnet(value){
  const v = String(value || '').trim();
  return /^magnet:\?/i.test(v) && /xt=urn:btih:[a-z0-9]{32,40}/i.test(v);
}

function resetP2PButtons(){
  const open = $('#btOpen');
  if(open) open.disabled = false;
  const cancel = $('#btCancel');
  if(cancel){
    cancel.style.display = 'none';
    cancel.disabled = false;
  }
}

function p2pFailed(message){
  const status = $('#btStatus');
  if(status) status.textContent = message || 'P2P 下载失败';
  resetP2PButtons();
  toast(message || 'P2P 下载失败');
}

window.onNativeP2PState = function(state){
  const status = $('#btStatus');
  if(status) status.textContent = state || 'P2P 下载中…';
  if(/已取消|已停止|取消/.test(String(state || ''))){
    resetP2PButtons();
    const cancel = $('#btCancel');
    if(cancel) cancel.disabled = false;
  }
};
window.onNativeP2PProgress = function(percent, done, total, rate, peers){
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  const bar = $('#p2pBar');
  if(bar) bar.style.width = p + '%';
  const text = $('#p2pText');
  if(text){
    text.textContent = p + '% · ' + fmtSize(Number(done)||0) +
      (Number(total)>0 ? ' / ' + fmtSize(Number(total)) : '') +
      (Number(rate)>0 ? ' · ' + fmtSize(Number(rate)) + '/s' : '') +
      (Number(peers)>0 ? ' · ' + peers + ' 连接' : '');
  }
};
window.onNativeP2PFinished = function(name, path){
  const bar = $('#p2pBar');
  if(bar) bar.style.width = '100%';
  const status = $('#btStatus');
  if(status) status.textContent = 'P2P 下载完成：' + (path || name || '');
  resetP2PButtons();
  toast('P2P 下载完成：' + (name || ''));
};
window.onNativeP2PError = function(message){
  p2pFailed(message);
};

async function ensureP2PWarning(){
  return await confirmDanger(
    'P2P 下载确认',
    'P2P 会连接 Tracker、DHT 和 Peer，你的 IP 可能对对方可见；请只下载你有权获取的内容。\n\n上传流量与带宽：下载期间会向其他节点上传分片（上传速率上限约 32 KB/s），因此会消耗上传流量；下载完成后自动停止任务、不做长期做种。P2P 使用前台服务保活，可切后台；强行停止 App 会中断。',
    '我已了解上传流量，继续下载'
  );
}
$('#btOpen').onclick = async ()=>{
  if(typeof apiEnabled === 'function' && !apiEnabled('p2p')){ toast('P2P 已在 API 管理中心停用'); if($('#btStatus')) $('#btStatus').textContent = 'P2P 已停用'; return; }
  const magnet = $('#btMagnet').value.trim();
  const status = $('#btStatus');
  if(!looksLikeMagnet(magnet)){
    toast('请输入有效的磁力链接');
    if(status) status.textContent = '磁力链接格式不正确';
    return;
  }
  if(!window.AndroidBridge || !AndroidBridge.startP2PMagnet){
    toast('当前环境不支持内置 P2P');
    return;
  }
  if(!(await ensureP2PWarning())) return;
  try{
    $('#btOpen').disabled = true;
    $('#btCancel').style.display = 'block';
    $('#p2pProgressWrap').style.display = 'block';
    $('#p2pBar').style.width = '0%';
    $('#p2pText').textContent = '正在启动 P2P 引擎…';
    if(status) status.textContent = '正在启动 P2P 引擎…';
    AndroidBridge.startP2PMagnet(magnet);
  }catch(e){
    p2pFailed('启动失败：' + (e.message||e));
  }
};
$('#btPick').onclick = async ()=>{
  if(typeof apiEnabled === 'function' && !apiEnabled('p2p')){ toast('P2P 已在 API 管理中心停用'); return; }
  if(window.AndroidBridge && AndroidBridge.pickTorrentP2P){
    if(!(await ensureP2PWarning())) return;
    try{
      $('#btOpen').disabled = true;
      $('#btCancel').style.display = 'block';
      $('#p2pProgressWrap').style.display = 'block';
      $('#p2pBar').style.width = '0%';
      $('#p2pText').textContent = '正在读取种子…';
      $('#btStatus').textContent = '请选择 .torrent 文件';
      AndroidBridge.pickTorrentP2P();
    }catch(e){
      p2pFailed('无法打开种子选择器');
    }
  }else{
    toast('当前环境不支持内置 P2P');
  }
};
$('#btCancel').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.cancelP2P){
    try{
      AndroidBridge.cancelP2P();
      $('#btCancel').disabled = true;
      $('#btStatus').textContent = '正在取消…';
    }catch(e){
      toast('取消失败');
    }
  }
};
$('#btMagnet').addEventListener('keydown', e=>{
  if(e.key === 'Enter'){ e.preventDefault(); $('#btOpen').click(); }
});
