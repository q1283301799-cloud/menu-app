// v3.182 浏览器回归：书库文件夹扫描分块读取/进度/截断提示、PDF 导入防重入与取消按钮、批量静默保存。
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
await send('Page.navigate', { url: base + '/?v3172=' + Date.now() });
await sleep(1300);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(2400);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}

const BOOT = await ev(`(()=>JSON.stringify({ prog:typeof window.onNativeBookScanProgress, cancel:!!document.querySelector('#pdfImportCancel'), scan:typeof window.onNativeBookFolderScanned, quiet:typeof (window.PlatformBridge && PlatformBridge.saveFileQuiet), mod:typeof importBookForReader }))()`);
const B = BOOT && BOOT.__error ? { __error: BOOT.__error } : JSON.parse(BOOT || '{}');
ok('v3.182 新扫描/PDF 优化入口加载完成：进度回调、取消按钮、PlatformBridge.saveFileQuiet 均可用',
  !B.__error && B.prog === 'function' && B.cancel === true && B.scan === 'function' && B.quiet === 'function' && B.mod === 'function', JSON.stringify(B));

/* 1) 分块读取：4 字节小块循环读取 16 字节书，不调用旧整文件接口；进度回调更新按钮/状态 */
const CH = await ev(`(async()=>{
  closeModal();
  state.books = [];
  save('books');
  const content = '0123456789ABCDEF';
  const bytes = new TextEncoder().encode(content);
  let chunkCalls = 0, oldCalls = 0, cleared = 0;
  const b64 = (u8) => { let s=''; for(let i=0;i<u8.length;i++) s+=String.fromCharCode(u8[i]); return btoa(s); };
  window.AndroidBridge = {
    pickBookFolder(){ return Promise.resolve(true); },
    readBookScanChunk(index, offset, length){
      chunkCalls++;
      if(index !== 0) return Promise.resolve('');
      return Promise.resolve(b64(bytes.slice(offset, Math.min(bytes.length, offset + 4))));
    },
    readBookScanFile(){ oldCalls++; return Promise.resolve(''); },
    clearBookScan(){ cleared++; return Promise.resolve(true); }
  };
  const btn = document.querySelector('#bookScanFolder'), status = document.querySelector('#bookStatus');
  btn.click();
  window.onNativeBookScanProgress('7', '3');
  const progress = { btnText: btn.textContent, status: status.textContent, disabled: btn.disabled };
  await window.onNativeBookFolderScanned(JSON.stringify({ ok:true, folder:'分块目录', truncated:false, files:[{ index:0, name:'分块书.txt', size:bytes.length, ext:'txt' }], skipped:{} }));
  const meta = (state.books || []).find(b => b.name === '分块书.txt');
  const rec = meta ? await getBookContent(meta.id) : null;
  return JSON.stringify({ chunkCalls, oldCalls, cleared, progress, btnAfter: btn.textContent, btnDisabled: btn.disabled, bookCount:(state.books||[]).length, content: rec && rec.content, statusAfter: status.textContent });
})()`);
const RC = CH && CH.__error ? { __error: CH.__error } : JSON.parse(CH || '{}');
ok('v3.182 分块扫描：按块读取 4 次并还原正文入库，旧整文件读取未被调用，扫描结束后清理暂存并恢复按钮',
  !RC.__error && RC.chunkCalls === 4 && RC.oldCalls === 0 && RC.cleared === 1 && RC.bookCount === 1 && RC.content === '0123456789ABCDEF' &&
  RC.btnDisabled === false && RC.btnAfter === '扫描文件夹添加书籍' && RC.statusAfter.includes('新增 1 本'), JSON.stringify(RC));
ok('v3.182 扫描进度回调实时更新按钮文字与状态（正在扫描文件夹… 已发现 7 本）',
  !RC.__error && RC.progress && RC.progress.disabled === true && RC.progress.btnText.includes('正在扫描文件夹… 7 本') && RC.progress.status.includes('正在扫描文件夹… 已发现 7 本'), JSON.stringify(RC.progress));

/* 2) 截断与上限提示 */
const TR = await ev(`(async()=>{
  state.books = [];
  await window.onNativeBookFolderScanned(JSON.stringify({ ok:true, folder:'超限目录', truncated:true, files:[], skipped:{ pdf:0, unsupported:0, large:0, errors:0, limit:1 } }));
  const status = document.querySelector('#bookStatus').textContent;
  const btn = document.querySelector('#bookScanFolder');
  return JSON.stringify({ status, count:(state.books||[]).length, btn:btn.textContent, disabled:btn.disabled });
})()`);
const RT = TR && TR.__error ? { __error: TR.__error } : JSON.parse(TR || '{}');
ok('v3.182 条目超 5000 或超过 200 本时提示明确原因且不增书，按钮恢复可点击',
  !RT.__error && RT.count === 0 && RT.status.includes('达到 200 本上限') && RT.status.includes('文件夹条目过多') && RT.disabled === false && RT.btn === '扫描文件夹添加书籍', JSON.stringify(RT));

/* 3) 分块读取失败计入失败明细并清理暂存 */
const CF = await ev(`(async()=>{
  state.books = [];
  let cleared = 0;
  window.AndroidBridge = {
    pickBookFolder(){ return Promise.resolve(true); },
    readBookScanChunk(){ return Promise.resolve(''); },
    clearBookScan(){ cleared++; return Promise.resolve(true); }
  };
  const btn = document.querySelector('#bookScanFolder'), status = document.querySelector('#bookStatus');
  btn.click();
  await window.onNativeBookFolderScanned(JSON.stringify({ ok:true, folder:'损坏目录', files:[{ index:0, name:'坏书.txt', size:20, ext:'txt' }], skipped:{} }));
  return JSON.stringify({ cleared, count:(state.books||[]).length, status:status.textContent, disabled:btn.disabled });
})()`);
const RF = CF && CF.__error ? { __error: CF.__error } : JSON.parse(CF || '{}');
ok('v3.182 分块返回空时计入失败并显示失败明细「读取分块失败」，随后清理暂存并恢复按钮',
  !RF.__error && RF.cleared === 1 && RF.count === 0 && RF.status.includes('失败 1 本') && RF.status.includes('读取分块失败') && RF.disabled === false, JSON.stringify(RF));

/* 4) 静默保存：仅扫描批量导入走 saveFileQuiet，单本导入仍走 saveFileEx */
const QS = await ev(`(async()=>{
  let quiet = 0, normal = 0;
  window.AndroidBridge = {
    saveFileQuiet(){ quiet++; return ''; },
    saveFileEx(){ normal++; return ''; },
    deleteBookFile(){ return ''; }
  };
  await importBookForReader(new File(['silent book content'], '静默保存书.txt', { type:'text/plain' }), { silent:true });
  await importBookForReader(new File(['normal book content'], '普通保存书.txt', { type:'text/plain' }));
  return JSON.stringify({ quiet, normal, names:(state.books||[]).map(b=>b.name) });
})()`);
const RQ = QS && QS.__error ? { __error: QS.__error } : JSON.parse(QS || '{}');
ok('v3.182 批量扫描 silent 导入调用 saveFileQuiet 静默写入（不逐个弹保存对话框），普通单本导入仍调用 saveFileEx',
  !RQ.__error && RQ.quiet === 1 && RQ.normal === 1 && RQ.names.includes('静默保存书.txt') && RQ.names.includes('普通保存书.txt'), JSON.stringify(RQ));

/* 5) PDF 导入防重入、取消按钮、取消/错误回调释放 UI */
const PD = await ev(`(async()=>{
  let calls = 0, cancels = 0;
  window.AndroidBridge = {
    pickPdfBook(){ calls++; return Promise.resolve(true); },
    cancelPdfImport(){ cancels++; return true; },
    cancelPdfBook(){ return true; }
  };
  const info = document.querySelector('#pdfImportInfo'), btn = document.querySelector('#bookPdfNative'), cancel = document.querySelector('#pdfImportCancel');
  btn.click();
  const first = { disabled: btn.disabled, text: info.textContent, shown: info.style.display !== 'none', cancelBeforeProgress: cancel.style.display === 'inline-block' };
  btn.click();
  const callsAfterSecond = calls;
  window.onNativePdfImportProgress('2', '10');
  const rendering = { text: info.textContent, cancelShown: cancel.style.display === 'inline-block' };
  cancel.click();
  const cancelsAfterClick = cancels;
  window.onNativePdfImportCancelled();
  const afterCancel = { hidden: info.style.display === 'none', disabled: btn.disabled, cancelHidden: cancel.style.display === 'none', busy: pdfImportBusy };
  btn.click();
  window.onNativePdfImportError('文件已加密');
  const afterErr = { hidden: info.style.display === 'none', disabled: btn.disabled, cancelHidden: cancel.style.display === 'none', busy: pdfImportBusy, toast:[...document.querySelectorAll('.toast')].map(x=>x.textContent).join('|') };
  return JSON.stringify({ calls, cancelsAfterClick, callsAfterSecond, first, rendering, afterCancel, afterErr });
})()`);
const RP = PD && PD.__error ? { __error: PD.__error } : JSON.parse(PD || '{}');
ok('v3.182 PDF 导入点击后禁用按钮（选择阶段不显示取消），渲染进度开始后显示取消按钮；重复点击不会二次打开选择器，取消按钮调用原生 cancel',
  !RP.__error && RP.first.disabled === true && RP.first.shown === true && RP.first.text.includes('请选择 PDF 文件') && RP.first.cancelBeforeProgress === false &&
  RP.rendering.text.includes('正在渲染 PDF：2 / 10 页') && RP.rendering.cancelShown === true && RP.callsAfterSecond === 1 && RP.cancelsAfterClick === 1, JSON.stringify(RP));
ok('v3.182 PDF 取消/错误回调释放按钮、隐藏取消按钮与进度提示，并正确结束 busy 状态',
  !RP.__error && RP.afterCancel.hidden === true && RP.afterCancel.disabled === false && RP.afterCancel.cancelHidden === true && RP.afterCancel.busy === false &&
  RP.afterErr.hidden === true && RP.afterErr.disabled === false && RP.afterErr.cancelHidden === true && RP.afterErr.busy === false && RP.afterErr.toast.includes('PDF 导入失败：文件已加密'), JSON.stringify(RP.afterCancel));

const failed = results.filter(r => !r.pass);
console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.map(r => r.name), errors: [] }));
process.exit(failed.length ? 1 : 0);
