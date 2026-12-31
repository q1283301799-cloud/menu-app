/* v3.157 书库数据库 / 阅读导入 / PDF 导入 / 格式转换 / 书架渲染域（从 book-module.js 拆出） */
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

/* v3.173 阅读器已拆分到 book-reader.js（按真实排版分页/目录/上下滑动翻页） */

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
    convertFormat:'txt', convertedAt:new Date().toISOString(),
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

const BOOK_CONVERT_FORMATS = { txt:{ label:'TXT 纯文本', ext:'txt' } };
function normalizeBookConvertFormat(v){
  const f = String(v || '').trim().toLowerCase().replace(/^\./, '');
  return BOOK_CONVERT_FORMATS[f] ? f : '';
}
async function convertBookStorageFormat(id, formatInput){
  const book = (state.books || []).find(b=>b.id === id);
  if(!book){ toast('菜谱书不存在'); return false; }
  const fmt = normalizeBookConvertFormat(formatInput);
  if(!fmt){ toast('暂不支持该转换格式，当前支持：TXT 纯文本'); return false; }
  if(book.kind === 'pdf-images'){ toast('PDF 图片书籍没有可转换文本，暂不支持'); return false; }
  let rec = null;
  try{ rec = await getBookContent(id); }catch(e){ log.warn('读取书籍正文失败: ' + (e.message || e)); }
  if(!rec || !rec.content){ toast('这本书没有正文，无法转换格式'); return false; }
  const text = String(rec.content).replace(/\r\n?/g, '\n').replace(/\u0000/g, '');
  const baseName = String(book.name || 'book').replace(/\.[^.]+$/, '') || 'book';
  const saveName = book.saveName && /\.txt$/i.test(book.saveName)
    ? book.saveName
    : baseName.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) + '.txt';
  book.convertFormat = fmt;
  book.convertedAt = new Date().toISOString();
  book.contentSize = text.length;
  book.saveName = saveName;
  if(!book.path) book.path = '系统下载/' + saveName;
  try{
    if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){
      if(PlatformBridge.hasMethod && PlatformBridge.hasMethod('saveFileQuiet')) PlatformBridge.saveFileQuiet(saveName, utf8ToBase64(text), 'books');
      else PlatformBridge.saveFileEx(saveName, utf8ToBase64(text), 'books');
    }
  }catch(e){ log.warn('保存转换后的书籍失败: ' + (e.message || e)); }
  save('books');
  renderBooks();
  toast('已将《' + book.name + '》按 ' + BOOK_CONVERT_FORMATS[fmt].label + ' 格式存入');
  log.info('书籍转换格式: ' + book.name + ' -> ' + fmt);
  return true;
}
async function promptBookConvertFormat(id){
  const book = (state.books || []).find(b=>b.id === id);
  if(!book) return false;
  if(book.kind === 'pdf-images'){ toast('PDF 图片书籍没有可转换文本，暂不支持'); return false; }
  const cur = book.convertFormat || 'txt';
  const input = window.prompt('设置《' + book.name + '》的存储转换格式（当前支持：txt）', cur);
  if(input === null) return false;
  return convertBookStorageFormat(id, input);
}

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
      <div class="book-meta">${b.kind === 'pdf-images' ? (b.pageCount || 0) + ' 页 · ' + fmtSize(b.size || 0) : (b.contentSize || b.size ? fmtSize(b.contentSize || b.size) : '') + ' · ' + esc(b.path || '')}${b.kind === 'pdf-images' ? '' : ' · 转换格式：' + esc((b.convertFormat || 'txt').toUpperCase())}</div>
      <div class="book-actions">
        <button class="mini" data-book-open="${esc(b.id)}" type="button">阅读</button>
        <button class="mini" data-book-format="${esc(b.id)}" type="button">转换格式</button>
        <button class="mini danger" data-book-remove="${esc(b.id)}" type="button">移除</button>
      </div>
    </div>
  `).join('');
  $$('#bookList [data-book-open]').forEach(btn=>{
    btn.onclick = ()=>openReader(btn.dataset.bookOpen);
  });
  $$('#bookList [data-book-format]').forEach(btn=>{
    btn.onclick = ()=>{ promptBookConvertFormat(btn.dataset.bookFormat).catch(e=>{ toast('转换格式失败：' + (e.message || e)); log.warn('转换书籍格式失败: ' + (e.message || e)); }); };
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

