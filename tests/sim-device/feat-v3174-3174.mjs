// v3.182 浏览器回归：阅读器打开/放大后底部不裁切（DOM 分页 + 超长书分块）、滚动翻页模式、字号位置保持、目录跳转。
const port = Number(process.argv[2] || 9584);
const base = process.argv[3] || 'http://127.0.0.1:18769';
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
  const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), new Promise(res => setTimeout(() => res({ exceptionDetails: { text: 'evaluate timeout (40s)' } }), 40000))]);
  if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value;
};
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: base + '/?v3174=' + Date.now() });
await sleep(1300);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(2300);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}

/* 1) 超长书（>12 万字符，含章节标题/多段/混排）：分块按行分页，放大到 28 号后每页底部不裁切、全文不丢字，目录可跳页 */
const BIG = await ev(`(async()=>{
  const para = '这是用于检验超大书籍在放大字号之后分页是否完整的中文段落，包含标点、English 和数字 123，确保页脚不会挡住正文。'.repeat(2);
  const parts = [];
  for (let c = 1; c <= 12; c++) {
    parts.push('## 第' + c + '章 测试章节' + c);
    for (let i = 0; i < 110; i++) parts.push(para);
  }
  const content = parts.join('\\n\\n') + '\\n\\n短结尾段';
  const book = { id:'big3174', name:'超大阅读测试.txt', format:'txt', path:'/books/超大阅读测试.txt', saveName:'超大阅读测试.txt', size:content.length, contentSize:content.length,
    extracted:false, readOnly:true, recipeCount:0, lastPage:0, lastScroll:0, importedAt:'2026-12-28T00:00:00.000Z' };
  state.books = (state.books || []).filter(b=>b.id!=='big3174').concat([book]);
  await putBookContent('big3174', content, '超大阅读测试.txt');
  appCfg.readerFont = 18; appCfg.readerMode = 'page'; saveCfg();
  await openReader('big3174'); await new Promise(r=>setTimeout(r,180));
  const box = document.querySelector('#readerContent'); const cs = getComputedStyle(box);
  const over = ()=>{ const inner = box.querySelector('.reader-content-inner'); if(!inner) return 999; const br=box.getBoundingClientRect(), ir=inner.getBoundingClientRect(); const bottom=br.top+box.clientHeight-(parseFloat(cs.paddingBottom)||0); return Math.round((ir.bottom-bottom)*10)/10; };
  const sample = [0, Math.floor(readerPageCount()/2), readerPageCount()-1];
  const checks = { fs:readerState.fontSize, chunked:readerState.chunked, pages:readerPageCount(), over:[] };
  for (const p of sample) { readerState.page = p; renderReader(); checks.over.push({ p, over:over(), scrollH:box.scrollHeight, clientH:box.clientHeight }); }
  const joined = (readerState.pageTexts || []).join('');
  checks.complete = joined === content;
  const tocN = (readerState.toc || []).length;
  const targetItem = (readerState.toc || []).find(x => x.title.includes('第12章'));
  if (targetItem) jumpToToc((readerState.toc || []).indexOf(targetItem));
  checks.toc = { n:tocN, page:readerState.page, start:readerState.chunkStarts[readerState.page], offset:targetItem ? targetItem.offset : -1 };
  readerState.page = 0; renderReader();
  for (let i=0;i<5;i++){ document.querySelector('#readerFontPlus').click(); await new Promise(r=>setTimeout(r,45)); }
  checks.fs28 = { fs:readerState.fontSize, pages:readerPageCount(), btn:document.querySelector('#readerModeToggle').textContent, over:[] };
  for (const p of [0, Math.floor(readerPageCount()/2), readerPageCount()-1]) { readerState.page=p; renderReader(); checks.fs28.over.push({ p, over:over(), scrollH:box.scrollHeight, clientH:box.clientHeight }); }
  checks.complete28 = (readerState.pageTexts || []).join('') === content;
  document.querySelector('#readerBack').click();
  return JSON.stringify(checks);
})()`);
const B = BIG && BIG.__error ? { __error: BIG.__error } : JSON.parse(BIG || '{}');
ok('v3.182 超长书分块按行分页：打开 18 号与放大到 28 号后采样页均不越过底部安全区，全文合并与原文完全一致',
  !B.__error && B.chunked === true && B.pages > 150 && B.fs === 18 && B.complete === true && B.complete28 === true && B.fs28 && B.fs28.fs === 28 && B.fs28.btn === '滚动翻页' &&
  B.over.every(x => x.over <= 1.5) && B.fs28.over.every(x => x.over <= 1.5), JSON.stringify(B));
ok('v3.182 超长书目录仍可跳页：按 chunkStarts 定位到含第12章的分块页且该页覆盖章节偏移',
  !B.__error && B.toc && B.toc.n >= 12 && B.toc.page > 0 && B.toc.start <= B.toc.offset && B.toc.page < B.pages, JSON.stringify(B.toc));

/* 2) 普通书保存字号 22 打开（修复前因测量时页脚未占位导致末行被挡住）：所有页不裁切、文字不丢 */
const SMALL = await ev(`(async()=>{
  const para = '这是普通书籍在保存字号为二十二时打开的分页回归段落，用来确认页脚出现之后最底下的文字不会被遮挡，也不会在翻页后显示不全。';
  const lines = ['前言', para.repeat(2), '', '第一章 阅读测试', para.repeat(4), '', '第二章 最后一页', para.repeat(3), '', '后记', '结尾段落。'];
  const content = lines.join('\\n');
  const book = { id:'small3174', name:'普通阅读测试.txt', format:'txt', path:'/books/普通阅读测试.txt', saveName:'普通阅读测试.txt', size:content.length, contentSize:content.length,
    extracted:false, readOnly:true, recipeCount:0, lastPage:0, lastScroll:0, importedAt:'2026-12-28T00:00:00.000Z' };
  state.books = (state.books || []).filter(b=>b.id!=='small3174').concat([book]);
  await putBookContent('small3174', content, '普通阅读测试.txt');
  appCfg.readerFont = 22; appCfg.readerMode = 'page'; saveCfg();
  await openReader('small3174'); await new Promise(r=>setTimeout(r,150));
  const box = document.querySelector('#readerContent'); const cs = getComputedStyle(box);
  const norm = s => String(s||'').replace(/\\s+/g,'');
  let clips = 0, maxOver = -999;
  for (let i=0;i<readerState.pages.length;i++) {
    readerState.page = i; renderReader();
    const inner = box.querySelector('.reader-content-inner'); if(!inner) continue;
    const br = box.getBoundingClientRect(), ir = inner.getBoundingClientRect();
    const bottom = br.top + box.clientHeight - (parseFloat(cs.paddingBottom)||0);
    const over = Math.round((ir.bottom - bottom)*10)/10;
    if (over > maxOver) maxOver = over;
    if (over > 1.5) clips++;
  }
  const complete = norm((readerState.pageTexts||[]).join('')) === norm(parseReaderBlocks(content).map(b=>b.text).join(''));
  const btn = document.querySelector('#readerModeToggle').textContent;
  const foot = getComputedStyle(document.querySelector('.reader-foot')).display;
  const pages = readerPageCount();
  document.querySelector('#readerBack').click();
  return JSON.stringify({ pages, clips, maxOver, complete, btn, foot });
})()`);
const S = SMALL && SMALL.__error ? { __error: SMALL.__error } : JSON.parse(SMALL || '{}');
ok('v3.182 普通书保存 22 号字打开：页脚先参与测量，所有页底部不裁切、全文完整，工具栏显示「滚动翻页」',
  !S.__error && S.pages >= 3 && S.clips === 0 && S.maxOver <= 1.5 && S.complete === true && S.btn === '滚动翻页' && S.foot === 'flex', JSON.stringify(S));

/* 3) 滚动翻页模式：入口文案/样式、原生下滑滚动、放大保留位置、切回分页恢复页脚不裁切 */
const SCROLL = await ev(`(async()=>{
  const para = '滚动翻页模式测试段落，向下滑动可以连续阅读整本书，放大字号后应保持当前滚动位置而不是跳回开头。';
  const content = ['第一章 滚动开始', para.repeat(3), '', '第二章 继续下滑', para.repeat(5), '', '第三章 结尾', para.repeat(4)].join('\\n');
  const book = { id:'scroll3174', name:'滚动翻页测试.txt', format:'txt', path:'/books/滚动翻页测试.txt', saveName:'滚动翻页测试.txt', size:content.length, contentSize:content.length,
    extracted:false, readOnly:true, recipeCount:0, lastPage:0, lastScroll:0, importedAt:'2026-12-28T00:00:00.000Z' };
  state.books = (state.books || []).filter(b=>b.id!=='scroll3174').concat([book]);
  await putBookContent('scroll3174', content, '滚动翻页测试.txt');
  appCfg.readerFont = 18; appCfg.readerMode = 'page'; saveCfg();
  await openReader('scroll3174'); await new Promise(r=>setTimeout(r,140));
  const box = document.querySelector('#readerContent');
  document.querySelector('#readerModeToggle').click(); await new Promise(r=>setTimeout(r,80));
  const cs = getComputedStyle(box);
  const modeState = { mode:readerState.mode, btn:document.querySelector('#readerModeToggle').textContent, foot:getComputedStyle(document.querySelector('.reader-foot')).display,
    overflow:cs.overflowY, touch:cs.touchAction, padBottom:parseFloat(cs.paddingBottom)||0, info:document.querySelector('#readerPageInfo').textContent, scrollable:box.scrollHeight > box.clientHeight };
  box.scrollTop = 100; const before = box.scrollTop;
  document.querySelector('#readerFontPlus').click(); await new Promise(r=>setTimeout(r,80));
  const afterFont = box.scrollTop;
  const beforeTurn = box.scrollTop;
  readerTurn(1); await new Promise(r=>setTimeout(r,650));
  const afterTurn = box.scrollTop;
  document.querySelector('#readerModeToggle').click(); await new Promise(r=>setTimeout(r,90));
  const inner = box.querySelector('.reader-content-inner');
  const br = box.getBoundingClientRect(), ir = inner ? inner.getBoundingClientRect() : null;
  const bottom = br.top + box.clientHeight - (parseFloat(getComputedStyle(box).paddingBottom)||0);
  return JSON.stringify({ mode:modeState.mode, btn:modeState.btn, foot:modeState.foot, overflow:modeState.overflow, touch:modeState.touch, padBottom:modeState.padBottom,
    info:modeState.info, scrollable:modeState.scrollable, before, afterFont, beforeTurn, afterTurn,
    backMode:readerState.mode, backBtn:document.querySelector('#readerModeToggle').textContent, backFoot:getComputedStyle(document.querySelector('.reader-foot')).display,
    backTop:box.scrollTop, backOver: ir ? Math.round((ir.bottom-bottom)*10)/10 : 999, backPages:readerPageCount() });
})()`);
const SC = SCROLL && SCROLL.__error ? { __error: SCROLL.__error } : JSON.parse(SCROLL || '{}');
ok('v3.182 滚动翻页：切换后页脚隐藏、内容原生纵向滚动（pan-y）、底部留白 30px，字号放大保留滚动位置，切换按钮/提示文案正确',
  !SC.__error && SC.mode === 'scroll' && SC.btn === '分页' && SC.foot === 'none' && SC.overflow === 'auto' && SC.touch === 'pan-y' && SC.padBottom === 30 &&
  SC.info === '滚动翻页' && SC.scrollable === true && Math.abs(SC.afterFont - SC.before) <= 2 && SC.afterTurn > SC.beforeTurn, JSON.stringify(SC));
ok('v3.182 从滚动翻页切回分页：页脚恢复、按钮显示「滚动翻页」、回顶 scrollTop=0 且首屏文字完整不被底部遮挡',
  !SC.__error && SC.backMode === 'page' && SC.backBtn === '滚动翻页' && SC.backFoot === 'flex' && SC.backTop === 0 && SC.backOver <= 1.5 && SC.backPages >= 1, JSON.stringify(SC));

const failed = results.filter(r => !r.pass);
console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.map(r => r.name), errors: [] }));
process.exit(failed.length ? 1 : 0);
