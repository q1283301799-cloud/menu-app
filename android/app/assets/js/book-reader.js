/* v3.174 菜谱书阅读器：真实排版分页不裁切、大字体安全估算、滚动翻页/手势翻页、目录（从 book-module.js 拆出） */
const readerState = {
  book:null, content:'', pages:[], pageTexts:[], page:0, fontSize:18, theme:'light', mode:'page', open:false,
  chunked:false, chunkStarts:[], pdfBook:null, toc:[], tocOpen:false
};
const READER_SCROLL_LIMIT = 2 * 1024 * 1024;
const READER_DOM_PAGINATE_LIMIT = 120000;
const READER_PAGE_BOTTOM_SAFETY = 8;
const READER_CHAPTER_RE = /^\s*(第[〇零一二三四五六七八九十百千万0-9两]+[章节回卷部篇集]|序言?|前言|引言|后记|尾声|附录[〇零一二三四五六七八九十0-9]*|Chapter\s+\d+)(?:[\s:：.、-].{0,32})?$/i;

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

function parseReaderBlocks(text){
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let para = [], offset = 0;
  const flush = ()=>{
    if(!para.length) return;
    const t = para.join('\n');
    blocks.push({ type:'p', text:t, offset });
    offset += t.length + 2;
    para = [];
  };
  lines.forEach(line=>{
    const h = line.match(/^\s{0,3}#{1,3}\s+(.+)$/);
    if(h){
      flush();
      const t = h[1].replace(/\s*#+\s*$/, '').trim();
      if(t){ blocks.push({ type:'h', text:t, offset }); offset += t.length + 2; }
    }else if(!line.trim()){
      flush();
    }else{
      para.push(line);
    }
  });
  flush();
  return blocks.length ? blocks : [{ type:'p', text:String(text || ''), offset:0 }];
}

function extractBookToc(content){
  const toc = [];
  parseReaderBlocks(content).forEach(b=>{
    if(b.type === 'h'){
      toc.push({ title:b.text, offset:b.offset });
      return;
    }
    const first = String(b.text || '').split('\n')[0].trim();
    if(first && first.length <= 40 && READER_CHAPTER_RE.test(first)) toc.push({ title:first, offset:b.offset });
  });
  return toc.slice(0, 200);
}

function readerUsableMetrics(box){
  const cs = getComputedStyle(box);
  const pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0;
  const pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
  const width = Math.max(160, (box.clientWidth || window.innerWidth || 360) - pl - pr);
  const height = Math.max(180, (box.clientHeight || window.innerHeight * 0.6 || 420) - pt - pb - READER_PAGE_BOTTOM_SAFETY);
  const lineHeight = parseFloat(cs.lineHeight) || (readerState.fontSize * 1.95);
  return { width:Math.min(760, width), height, lineHeight };
}

function paginateReaderByDom(content, box){
  const metrics = readerUsableMetrics(box);
  const cs = getComputedStyle(box);
  const measure = document.createElement('div');
  measure.className = 'reader-content';
  measure.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;pointer-events:none;overflow:visible;flex:none;padding:0;width:' + metrics.width + 'px;font-size:' + readerState.fontSize + 'px;line-height:' + metrics.lineHeight + 'px;font-family:' + cs.fontFamily + ';letter-spacing:' + cs.letterSpacing + ';';
  document.body.appendChild(measure);
  const pages = [], pageTexts = [];
  let pageEl = document.createElement('div');
  pageEl.style.cssText = 'overflow:hidden;';
  measure.appendChild(pageEl);
  let pageText = '';
  const addText = t=>{ pageText += (pageText ? '\n' : '') + t; };
  const nextPage = ()=>{
    pages.push(pageEl.innerHTML || '<p></p>');
    pageTexts.push(pageText);
    pageEl = document.createElement('div');
    pageEl.style.cssText = 'overflow:hidden;';
    measure.appendChild(pageEl);
    pageText = '';
  };
  const fits = ()=>Math.max(pageEl.scrollHeight, pageEl.offsetHeight) <= metrics.height + 1;
  const buildEl = (tag, txt)=>{
    const el = document.createElement(tag === 'h' ? 'h3' : 'p');
    el.innerHTML = tag === 'h' ? esc(txt) : esc(txt).replace(/\n/g, '<br>');
    return el;
  };
  try{
    parseReaderBlocks(content).forEach(b=>{
      const tag = b.type === 'h' ? 'h' : 'p';
      let rest = b.text;
      while(rest.length){
        if(!pageEl.childNodes.length){
          const whole = buildEl(tag, rest);
          pageEl.appendChild(whole);
          if(fits()){ addText(rest); rest = ''; break; }
          pageEl.removeChild(whole);
          let lo = 1, hi = rest.length, best = 0;
          while(lo <= hi){
            const mid = (lo + hi) >> 1;
            const test = buildEl(tag, rest.slice(0, mid));
            pageEl.appendChild(test);
            const ok = fits();
            pageEl.removeChild(test);
            if(ok){ best = mid; lo = mid + 1; } else hi = mid - 1;
          }
          let cut = best > 0 ? best : Math.min(rest.length, 20);
          if(cut < rest.length){
            const head = rest.slice(0, cut);
            const br = Math.max(head.lastIndexOf('\n'), head.lastIndexOf('。'));
            if(br >= Math.floor(cut * 0.6)) cut = br + 1;
          }
          const part = rest.slice(0, cut);
          pageEl.appendChild(buildEl(tag, part));
          addText(part);
          rest = rest.slice(cut);
          nextPage();
          continue;
        }
        const el = buildEl(tag, rest);
        pageEl.appendChild(el);
        if(fits()){ addText(rest); rest = ''; }
        else { pageEl.removeChild(el); nextPage(); }
      }
    });
    if(pageEl.innerHTML || !pages.length){
      pages.push(pageEl.innerHTML || '<p></p>');
      pageTexts.push(pageText);
    }else{
      measure.removeChild(pageEl);
    }
  }finally{
    measure.remove();
  }
  return { pages, pageTexts };
}

function paginateReaderByChunks(content, metrics){
  const cpl = Math.max(6, Math.floor(metrics.width / Math.max(1, readerState.fontSize)) - 1);
  const lineH = Math.max(1, metrics.lineHeight);
  const maxLines = Math.max(4, Math.floor(metrics.height / lineH));
  const pages = [], pageTexts = [], starts = [];
  let pos = 0;
  while(pos < content.length){
    let i = pos, lineUsed = 0, lines = 1;
    while(i < content.length){
      const ch = content[i];
      if(ch === '\n'){
        if(lines + 1 > maxLines) break;
        lines++; lineUsed = 0;
      }else{
        if(lineUsed >= cpl){ if(++lines > maxLines) break; lineUsed = 0; }
        lineUsed++;
      }
      i++;
    }
    if(i === pos) i++;
    const raw = content.slice(pos, i);
    pageTexts.push(raw); starts.push(pos);
    const shown = raw.replace(/^\n+/, '').replace(/^\s{0,3}#{1,3}\s+/gm, '').replace(/\n+$/, '');
    pages.push('<div class="reader-chunk">' + esc(shown) + '</div>');
    pos = i;
  }
  if(!pages.length){ pageTexts.push(''); starts.push(0); pages.push('<div class="reader-chunk"></div>'); }
  return { pages, pageTexts, starts };
}

function paginateReader(){
  applyReaderSettings();
  const content = readerState.content;
  if(readerState.pdfBook){
    readerState.pages = []; readerState.pageTexts = []; readerState.chunked = false; readerState.chunkStarts = [];
    const total = Math.max(1, readerState.pdfBook.pageCount || 1);
    readerState.page = Math.max(0, Math.min(total - 1, readerState.page));
    return;
  }
  const box = $('#readerContent');
  if(readerState.mode === 'scroll'){
    readerState.pages = [content]; readerState.pageTexts = [content]; readerState.chunked = false; readerState.chunkStarts = [];
    readerState.page = 0;
    return;
  }
  if(content.length > READER_DOM_PAGINATE_LIMIT || !box){
    const metrics = readerUsableMetrics(box || document.documentElement);
    const built = paginateReaderByChunks(content, metrics);
    readerState.chunked = true;
    readerState.pages = built.pages; readerState.pageTexts = built.pageTexts; readerState.chunkStarts = built.starts;
    readerState.page = Math.max(0, Math.min(readerState.pages.length - 1, readerState.page));
    return;
  }
  readerState.chunked = false;
  const built = paginateReaderByDom(content, box);
  readerState.pages = built.pages; readerState.pageTexts = built.pageTexts; readerState.chunkStarts = [];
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
  $('#readerModeToggle').textContent = readerState.mode === 'page' ? '滚动翻页' : '分页';
  $('#readerModeToggle').classList.toggle('on', readerState.mode === 'page');
  const box = $('#readerContent');
  if(box) box.style.fontSize = readerState.fontSize + 'px';
}

function readerPageCount(){
  if(readerState.pdfBook) return Math.max(1, readerState.pdfBook.pageCount || 1);
  if(readerState.mode === 'scroll') return 1;
  return Math.max(1, readerState.pages.length);
}
function readerPageText(index){
  if(readerState.chunked) return readerState.pageTexts[index] || '';
  if(readerState.mode === 'scroll') return readerState.content;
  if(readerState.pageTexts && typeof readerState.pageTexts[index] === 'string') return readerState.pageTexts[index];
  return String(readerState.pages[index] || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|h3)>/gi, '\n').replace(/<[^>]+>/g, '').trim();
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
  let inner;
  if(readerState.mode === 'scroll') inner = readerTextHtml(readerState.content);
  else if(readerState.chunked) inner = readerState.pages[readerState.page] || '<div class="reader-chunk"></div>';
  else inner = readerState.pages[readerState.page] || '<p></p>';
  box.innerHTML = '<div class="reader-content-inner">' + inner + '</div>';
  const info = $('#readerPageInfo');
  if(info){
    info.textContent = readerState.mode === 'scroll'
      ? '滚动翻页'
      : (readerState.page + 1) + ' / ' + readerPageCount();
  }
  if(readerState.mode === 'scroll'){
    box.scrollTop = readerState.book ? (readerState.book.lastScroll || 0) : 0;
  }else{
    box.scrollTop = 0;
  }
}

function setReaderTocOpen(open){
  readerState.tocOpen = !!open;
  const panel = $('#readerTocPanel');
  if(panel) panel.classList.toggle('show', readerState.tocOpen);
  if(readerState.tocOpen) renderReaderToc();
}
function renderReaderToc(){
  const list = $('#readerTocList');
  if(!list) return;
  if(readerState.pdfBook){
    list.innerHTML = '<p class="reader-toc-empty">PDF 图片书籍暂无目录</p>';
    return;
  }
  const toc = readerState.toc || [];
  if(!toc.length){
    list.innerHTML = '<p class="reader-toc-empty">未识别到目录（支持 # 标题与“第X章 / 前言 / 序言 / 后记”等章节行）</p>';
    return;
  }
  list.innerHTML = toc.map((it, i)=>'<button class="reader-toc-item" type="button" data-toc-idx="' + i + '">' + esc(it.title) + '</button>').join('');
  $$('#readerTocList [data-toc-idx]').forEach(btn=>{
    btn.onclick = ()=>jumpToToc(Number(btn.dataset.tocIdx));
  });
}
function normalizeTocText(s){ return String(s || '').replace(/\s+/g, '').toLowerCase(); }
function readerTocPage(item){
  if(readerState.chunked){
    const starts = readerState.chunkStarts || [];
    let found = 0;
    for(let i = 0; i < starts.length && starts[i] <= (item.offset || 0); i++) found = i;
    return Math.min(readerPageCount() - 1, found);
  }
  const key = normalizeTocText(item.title);
  const texts = readerState.pageTexts || [];
  for(let i = 0; i < texts.length; i++){
    if(normalizeTocText(texts[i]).includes(key)) return i;
  }
  return 0;
}
function jumpToToc(index){
  const item = (readerState.toc || [])[index];
  if(!item) return;
  if(readerState.mode === 'scroll'){
    const box = $('#readerContent');
    if(box){
      const total = Math.max(1, readerState.content.length);
      box.scrollTop = Math.max(0, Math.round(((item.offset || 0) / total) * box.scrollHeight) - 16);
    }
  }else{
    readerState.page = Math.max(0, Math.min(readerPageCount() - 1, readerTocPage(item)));
    renderReader();
    if(readerState.book){ readerState.book.lastPage = readerState.page; save('books'); }
  }
  setReaderTocOpen(false);
}

async function openReader(id){
  const book = (state.books || []).find(b=>b.id === id);
  if(!book){ toast('菜谱书不存在'); return; }
  setReaderTocOpen(false);
  if(book.kind === 'pdf-images'){
    readerState.book = book;
    readerState.pdfBook = book;
    readerState.content = '';
    readerState.pages = [];
    readerState.pageTexts = [];
    readerState.toc = [];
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
    readerState.toc = extractBookToc(rec.content);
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
  setReaderTocOpen(false);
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

function readerHandleSwipe(dx, dy){
  if(!readerState.open || readerState.mode !== 'page') return false;
  if(Math.abs(dx) > 55 && Math.abs(dx) >= Math.abs(dy)){
    readerTurn(dx < 0 ? 1 : -1);
    return true;
  }
  if(Math.abs(dy) > 55 && Math.abs(dy) > Math.abs(dx)){
    readerTurn(dy < 0 ? 1 : -1);
    return true;
  }
  return false;
}

function setReaderFont(delta){
  if(readerState.pdfBook) return;
  const box = $('#readerContent');
  const oldTop = box ? box.scrollTop : 0;
  const oldCount = readerPageCount();
  const oldRatio = oldCount > 1 ? readerState.page / (oldCount - 1) : 0;
  readerState.fontSize = Math.max(14, Math.min(28, readerState.fontSize + delta));
  appCfg.readerFont = readerState.fontSize;
  saveCfg();
  paginateReader();
  if(readerState.mode === 'page' && readerPageCount() > 1) readerState.page = Math.round(oldRatio * (readerPageCount() - 1));
  renderReader();
  if(readerState.mode === 'scroll' && box) box.scrollTop = oldTop;
  if(readerState.book){ readerState.book.lastPage = readerState.page; save('books'); }
}

$('#readerBack').onclick = closeReader;
$('#readerFontMinus').onclick = ()=>setReaderFont(-2);
$('#readerFontPlus').onclick = ()=>setReaderFont(2);
$('#readerPrev').onclick = ()=>readerTurn(-1);
$('#readerNext').onclick = ()=>readerTurn(1);
$('#readerTocBtn') && ($('#readerTocBtn').onclick = ()=>{
  if(!readerState.open) return;
  setReaderTocOpen(!readerState.tocOpen);
});
$('#readerTocClose') && ($('#readerTocClose').onclick = ()=>setReaderTocOpen(false));
$('#readerModeToggle').onclick = ()=>{
  if(readerState.pdfBook){ toast('PDF 固定为图片翻页'); return; }
  if(readerState.mode === 'page' && readerState.content.length > READER_SCROLL_LIMIT){
    toast('大文件请使用翻页模式，避免一次渲染整本书');
    return;
  }
  const nextMode = readerState.mode === 'page' ? 'scroll' : 'page';
  readerState.mode = nextMode;
  appCfg.readerMode = readerState.mode;
  saveCfg();
  readerState.page = 0;
  paginateReader();
  renderReader();
  toast(nextMode === 'scroll' ? '已切换为滚动翻页：向下滑动连续阅读' : '已切换为分页阅读');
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
  let sx=0, sy=0, tracking=false, wheelAt=0;
  box.addEventListener('touchstart', e=>{
    if(readerState.mode !== 'page' || !e.touches || !e.touches.length) return;
    tracking = true; sx = e.touches[0].clientX; sy = e.touches[0].clientY;
  }, {passive:true});
  box.addEventListener('touchmove', e=>{
    if(readerState.mode === 'page' && e.cancelable) e.preventDefault();
  }, {passive:false});
  box.addEventListener('touchend', e=>{
    if(!tracking || readerState.mode !== 'page' || !e.changedTouches || !e.changedTouches.length) return;
    tracking = false;
    readerHandleSwipe(e.changedTouches[0].clientX - sx, e.changedTouches[0].clientY - sy);
  }, {passive:true});
  box.addEventListener('wheel', e=>{
    if(!readerState.open || readerState.mode !== 'page' || Math.abs(e.deltaY) < 4) return;
    if(e.cancelable) e.preventDefault();
    const now = Date.now();
    if(now - wheelAt < 320) return;
    wheelAt = now;
    readerTurn(e.deltaY > 0 ? 1 : -1);
  }, {passive:false});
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
  if(e.key === 'Escape'){
    if(readerState.tocOpen){ setReaderTocOpen(false); return; }
    closeReader();
  }
  if(e.key === 'ArrowLeft') readerTurn(-1);
  if(e.key === 'ArrowRight') readerTurn(1);
  if(e.key === 'ArrowUp' || e.key === 'PageUp') readerTurn(-1);
  if(e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' '){ if(e.key === ' ' || e.key === 'ArrowDown' || e.key === 'PageDown') readerTurn(1); }
});
