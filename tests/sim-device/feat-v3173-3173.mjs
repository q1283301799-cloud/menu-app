// v3.173 浏览器回归：PDF 元数据保存修复、真实排版分页（不裁切不丢字）、目录跳转、上下/左右滑动与滚轮翻页、每书 TXT 转换格式。
const port = Number(process.argv[2] || 9582);
const base = process.argv[3] || 'http://127.0.0.1:18767';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 1200) }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass ? '' : ' :: ' + String(detail).slice(0, 600))); };
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => {
  const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), new Promise(res => setTimeout(() => res({ exceptionDetails: { text: 'evaluate timeout (30s)' } }), 30000))]);
  if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value;
};
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: base + '/?v3173=' + Date.now() });
await sleep(1300);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(2500);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}

const BOOT = await ev(`(()=>JSON.stringify({
  time: typeof TimeUtil === 'object' && /^\\d{4}-\\d{2}-\\d{2}$/.test(TimeUtil.today()) && typeof TimeUtil.addDays === 'function',
  tocFn: typeof extractBookToc, swipe: typeof readerHandleSwipe, conv: typeof convertBookStorageFormat,
  tocBtn: !!document.querySelector('#readerTocBtn'), tocPanel: !!document.querySelector('#readerTocPanel'), tocList: !!document.querySelector('#readerTocList'),
  tok: typeof idbGetRecords, pdfUrl: typeof pdfReaderPageUrl
}))()`);
const B = BOOT && BOOT.__error ? { __error: BOOT.__error } : JSON.parse(BOOT || '{}');
ok('v3.173 新模块与入口加载完成：TimeUtil、目录/滑动翻页/格式转换/批量读取辅助与目录 UI 均可用',
  !B.__error && B.time && B.tocFn === 'function' && B.swipe === 'function' && B.conv === 'function' && B.tocBtn && B.tocPanel && B.tocList && B.tok === 'function' && B.pdfUrl === 'function', JSON.stringify(B));

/* 1) PDF 图片书籍元数据经 migrateAndValidate 后完整保留，打开/退出后不显示“正文缺失/没有正文” */
const PDF = await ev(`(async()=>{
  closeModal();
  const pdfBook = { id:'pdfb1', name:'测试 PDF.pdf', format:'pdf', kind:'pdf-images', pdfId:'abc123', pageCount:12, failedPages:1,
    pageBase:'/media/pdfbooks/abc123/page_', size:2048, contentSize:0, extracted:true, readOnly:true, recipeCount:0,
    lastPage:4, lastScroll:0, importedAt:'2026-12-28T00:00:00.000Z' };
  const txtBook = { id:'txtb1', name:'测试文本.txt', format:'txt', path:'/books/测试文本.txt', saveName:'测试文本.txt', size:123, contentSize:123,
    extracted:false, readOnly:true, recipeCount:0, convertFormat:'txt', convertedAt:'2026-12-28T00:00:00.000Z', lastPage:0, lastScroll:0, importedAt:'2026-12-28T00:00:00.000Z' };
  state.books = [pdfBook, txtBook];
  const out = migrateAndValidate(JSON.stringify(state));
  const p = out.books.find(b=>b.id==='pdfb1'), t = out.books.find(b=>b.id==='txtb1');
  state.books = out.books;
  renderBooks();
  const listBefore = document.querySelector('#bookList').textContent;
  renderReader(); // no-op guard when closed
  openReader('pdfb1');
  await new Promise(r=>setTimeout(r,120));
  const opened = { open: readerState.open, isPdf: !!(readerState.pdfBook && readerState.pdfBook.id==='pdfb1'), page: readerState.page,
    img: (document.querySelector('#readerContent img.reader-pdf-page')||{}).getAttribute ? document.querySelector('#readerContent img.reader-pdf-page').getAttribute('src') : '',
    info: (document.querySelector('#readerPageInfo')||{}).textContent || '' };
  document.querySelector('#readerBack').click();
  const afterClose = { open: readerState.open, pdfBook: readerState.pdfBook, missing: !!state.books.find(b=>b.id==='pdfb1').missingContent };
  renderBooks();
  const listAfter = document.querySelector('#bookList').textContent;
  renderReader();
  return JSON.stringify({
    p: p && { kind:p.kind, pdfId:p.pdfId, pageCount:p.pageCount, failedPages:p.failedPages, pageBase:p.pageBase, format:p.format, extracted:p.extracted, readOnly:p.readOnly, lastPage:p.lastPage },
    t: t && { saveName:t.saveName, convertFormat:t.convertFormat, convertedAt:t.convertedAt },
    listBefore, opened, afterClose, listAfter, migratedCount: out.books.length
  });
})()`);
const RP = PDF && PDF.__error ? { __error: PDF.__error } : JSON.parse(PDF || '{}');
ok('v3.173 修复：migrateAndValidate 保留 PDF 书籍 kind/pdfId/pageCount/failedPages/pageBase 与文本 saveName/convertFormat/convertedAt',
  !RP.__error && RP.migratedCount === 2 && RP.p && RP.p.kind === 'pdf-images' && RP.p.pdfId === 'abc123' && RP.p.pageCount === 12 && RP.p.failedPages === 1 && RP.p.pageBase === '/media/pdfbooks/abc123/page_' && RP.p.lastPage === 4 &&
  RP.t && RP.t.saveName === '测试文本.txt' && RP.t.convertFormat === 'txt' && RP.t.convertedAt === '2026-12-28T00:00:00.000Z', JSON.stringify(RP));
ok('v3.173 修复：PDF 书籍阅读第 5 页后退出，书库仍显示 12 页且不出现“正文缺失/没有正文”，reader 状态正确释放',
  !RP.__error && RP.listBefore.includes('12 页') && !RP.listBefore.includes('正文缺失') && RP.opened.open === true && RP.opened.isPdf === true && RP.opened.page === 4 &&
  RP.opened.img.includes('/media/pdfbooks/abc123/page_0005.jpg') && RP.opened.info.includes('5 / 12') && RP.afterClose.open === false && RP.afterClose.pdfBook === null && RP.afterClose.missing === false &&
  RP.listAfter.includes('12 页') && !RP.listAfter.includes('正文缺失'), JSON.stringify(RP));

/* 2) 长文本真实排版分页：每页不裁切，pageTexts 合并后不丢字；目录识别与跳转 */
const TXT = await ev(`(async()=>{
  const para = '这是用于测试分页完整性的中文段落，包含标点符号和比较长的句子，确保每一页都能完整显示而不会被容器裁切。'.repeat(2);
  const lines = ['前言', para, '', '第一章 红烧肉', para + para, '', '## 第二章 清蒸鱼', para + para + para, '', '后记', para];
  const content = lines.join('\\n');
  await putBookContent('txtb1', content, '测试文本.txt');
  state.books = state.books.map(b => b.id === 'txtb1' ? Object.assign({}, b, { contentSize: content.length, lastPage: 0 }) : b);
  await openReader('txtb1');
  await new Promise(r => setTimeout(r, 180));
  const pageCount = readerPageCount();
  const t0 = readerState.page; readerState.page = 0;
  const norm = s => String(s || '').replace(/\\s+/g, '');
  const expected = parseReaderBlocks(content).map(b => b.text).join('');
  const complete = norm((readerState.pageTexts || []).join('')) === norm(expected);
  let maxOverflow = -999, clips = 0;
  const box = document.querySelector('#readerContent');
  const cs = getComputedStyle(box);
  for (let i = 0; i < readerState.pages.length; i++) {
    readerState.page = i; renderReader();
    const inner = box.querySelector('.reader-content-inner');
    if (!inner) continue;
    const br = box.getBoundingClientRect(), ir = inner.getBoundingClientRect();
    const bottom = br.top + box.clientHeight - (parseFloat(cs.paddingBottom) || 0);
    const over = Math.round((ir.bottom - bottom) * 10) / 10;
    if (over > maxOverflow) maxOverflow = over;
    if (over > 1.5) clips++;
  }
  readerState.page = 0; renderReader();
  const tocTitles = (readerState.toc || []).map(x => x.title);
  document.querySelector('#readerTocBtn').click();
  const panelOpen = document.querySelector('#readerTocPanel').classList.contains('show');
  const items = [...document.querySelectorAll('#readerTocList [data-toc-idx]')];
  const targetBtn = items.find(b => b.textContent.includes('第二章 清蒸鱼'));
  const jump = { found: !!targetBtn, before: readerState.page };
  if (targetBtn) targetBtn.click();
  const afterJump = { page: readerState.page, panelClosed: !document.querySelector('#readerTocPanel').classList.contains('show'), pageHasChapter: String((readerState.pageTexts || [])[readerState.page] || '').includes('第二章 清蒸鱼') };
  return JSON.stringify({ contentLen: content.length, expectedLen: expected.length, pages: readerState.pages.length, pageCount, complete, clips, maxOverflow, tocTitles, panelOpen, items: items.length, jump, afterJump });
})()`);
const RT = TXT && TXT.__error ? { __error: TXT.__error } : JSON.parse(TXT || '{}');
ok('v3.173 阅读文本完整显示：按真实排版分页（多页），每页 DOM 高度不超出阅读区域，所有页文字合并与原文一致不丢字',
  !RT.__error && RT.pages >= 3 && RT.pageCount === RT.pages && RT.complete === true && RT.clips === 0 && RT.maxOverflow <= 1.5, JSON.stringify(RT));
ok('v3.173 目录：识别“前言 / 第一章 / ## 第二章 / 后记”，目录面板打开并点击“第二章 清蒸鱼”跳到对应页后自动关闭',
  !RT.__error && ['前言', '第一章 红烧肉', '第二章 清蒸鱼', '后记'].every(t => (RT.tocTitles || []).includes(t)) && RT.panelOpen === true && RT.items >= 4 && RT.jump.found === true && RT.afterJump.page > 0 && RT.afterJump.panelClosed === true && RT.afterJump.pageHasChapter === true, JSON.stringify(RT));

/* 3) 上下/左右滑动翻页与滚轮翻页、PDF 目录空态 */
const GES = await ev(`(async()=>{
  readerState.page = 0; readerState.content && renderReader();
  const p0 = readerState.page;
  const up = readerHandleSwipe(0, -90); const p1 = readerState.page;
  const down = readerHandleSwipe(0, 90); const p2 = readerState.page;
  const left = readerHandleSwipe(-90, 0); const p3 = readerState.page;
  const right = readerHandleSwipe(90, 0); const p4 = readerState.page;
  const small = readerHandleSwipe(8, -12); const p5 = readerState.page;
  readerState.page = 0; renderReader();
  const box = document.querySelector('#readerContent');
  box.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }));
  const wheel1 = readerState.page;
  box.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }));
  const wheelThrottled = readerState.page;
  await new Promise(r => setTimeout(r, 360));
  box.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true }));
  const wheelBack = readerState.page;
  document.querySelector('#readerBack').click();
  openReader('pdfb1'); await new Promise(r => setTimeout(r, 80));
  document.querySelector('#readerTocBtn').click();
  const pdfToc = document.querySelector('#readerTocList').textContent;
  document.querySelector('#readerTocClose').click();
  const closed = !document.querySelector('#readerTocPanel').classList.contains('show');
  document.querySelector('#readerBack').click();
  return JSON.stringify({ p0, up, p1, down, p2, left, p3, right, p4, small, p5, wheel1, wheelThrottled, wheelBack, pdfToc, closed });
})()`);
const RG = GES && GES.__error ? { __error: GES.__error } : JSON.parse(GES || '{}');
ok('v3.173 下滑/上滑/左滑/右滑均可翻页：上滑与左滑到下一页、下滑与右滑回上一页，微小位移不误触；滚轮下滚翻下一页并 320ms 节流，上滚回上一页',
  !RG.__error && RG.p0 === 0 && RG.up === true && RG.p1 === 1 && RG.down === true && RG.p2 === 0 && RG.left === true && RG.p3 === 1 && RG.right === true && RG.p4 === 0 && RG.small === false && RG.p5 === 0 &&
  RG.wheel1 === 1 && RG.wheelThrottled === 1 && RG.wheelBack === 0, JSON.stringify(RG));
ok('v3.173 PDF 图片书籍目录给出明确空态提示，关闭按钮关闭目录面板',
  !RG.__error && RG.pdfToc.includes('PDF 图片书籍暂无目录') && RG.closed === true, JSON.stringify(RG));

/* 4) 每本书单独设置 TXT 转换格式并写入 books 目录；非法格式/PDF 明确拒绝；持久化字段保留 */
const CONV = await ev(`(async()=>{
  let quietCalls = [], exCalls = 0;
  window.PlatformBridge = {
    canSaveFileEx(){ return true; },
    hasMethod(n){ return n === 'saveFileQuiet'; },
    saveFileQuiet(name, b64, kind){ quietCalls.push([name, b64, kind]); return ''; },
    saveFileEx(){ exCalls++; return ''; }
  };
  const ok1 = await convertBookStorageFormat('txtb1', '.TXT');
  const b = state.books.find(x=>x.id==='txtb1');
  const listText = document.querySelector('#bookList').textContent;
  const ok2 = await convertBookStorageFormat('txtb1', 'epub');
  const ok3 = await convertBookStorageFormat('pdfb1', 'txt');
  const out = migrateAndValidate(JSON.stringify(state));
  const b2 = out.books.find(x=>x.id==='txtb1');
  const decoded = quietCalls[0] ? atob(quietCalls[0][1]) : '';
  return JSON.stringify({ ok1, ok2, ok3, quietN: quietCalls.length, exCalls, name: quietCalls[0] && quietCalls[0][0], kind: quietCalls[0] && quietCalls[0][2], converted: b.convertFormat, hasTime: /^\\d{4}-\\d{2}-\\d{2}T/.test(b.convertedAt || ''), size: b.contentSize, listHasBtn: listText.includes('转换格式') && listText.includes('TXT'), b2Conv: b2.convertFormat, b2Time: b2.convertedAt === b.convertedAt, decodedLen: decoded.length });
})()`);
const RC = CONV && CONV.__error ? { __error: CONV.__error } : JSON.parse(CONV || '{}');
ok('v3.173 每书转换格式：支持 .TXT 大小写并走 saveFileQuiet 写入 books 目录，元数据持久化 convertFormat/convertedAt，书库显示转换格式按钮与 TXT 标记',
  !RC.__error && RC.ok1 === true && RC.converted === 'txt' && RC.hasTime === true && RC.quietN === 1 && RC.exCalls === 0 && RC.name === '测试文本.txt' && RC.kind === 'books' && RC.decodedLen > 100 && RC.listHasBtn === true && RC.b2Conv === 'txt' && RC.b2Time === true, JSON.stringify(RC));
ok('v3.173 每书转换格式：不支持的格式与 PDF 图片书籍明确返回失败且不写入文件',
  !RC.__error && RC.ok2 === false && RC.ok3 === false && RC.quietN === 1, JSON.stringify(RC));

/* 5) 书库上限 500 与分层水合并行读取函数可用 */
const CAP = await ev(`(()=>{
  state.books = Array.from({length: 501}, (_, i)=>({ id:'cap'+i, name:'书'+i }));
  capHydratedState();
  const n = state.books.length;
  state.books = [];
  renderBooks();
  return JSON.stringify({ n, hasBatch: typeof idbGetRecords === 'function', threshold: typeof IDB_LAYER_THRESHOLD !== 'undefined' ? IDB_LAYER_THRESHOLD : null });
})()`);
const RCP = CAP && CAP.__error ? { __error: CAP.__error } : JSON.parse(CAP || '{}');
ok('v3.173 书库水合上限提升至 500，IndexedDB 分层阈值下调为 1MB 且批量读取函数存在',
  !RCP.__error && RCP.n === 500 && RCP.hasBatch === true && RCP.threshold === 1048576, JSON.stringify(RCP));

const failed = results.filter(r => !r.pass);
console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.map(r => r.name), errors: [] }));
process.exit(failed.length ? 1 : 0);
