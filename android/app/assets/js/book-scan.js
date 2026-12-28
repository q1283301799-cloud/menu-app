/* v3.172 书库文件夹扫描（Android SAF / 桌面 Electron 共用回调协议）：
   原生负责选目录、递归收集支持格式并暂存；这里按 512KB 分块读取暂存文件，避免 50MB 大书整块 base64 造成桥接内存峰值，
   再复用 importBookForReader 的解析/校验/入库链路。旧原生桥无分块方法时自动回退整文件读取。 */
let bookScanBusy = false;
const BOOK_SCAN_CHUNK = 512 * 1024;
const BOOK_SCAN_MAX = 50 * 1024 * 1024;

function bookScanSkippedText(sk, truncated){
  if(!sk) sk = {};
  const parts = [];
  if(Number(sk.pdf)) parts.push(Number(sk.pdf) + ' 个 PDF 请用「添加 PDF」单独导入');
  if(Number(sk.large)) parts.push(Number(sk.large) + ' 个超过 50MB');
  if(Number(sk.unsupported)) parts.push(Number(sk.unsupported) + ' 个不支持的格式');
  if(Number(sk.limit)) parts.push('达到 200 本上限，其余文件未继续扫描');
  if(truncated || sk.truncated) parts.push('文件夹条目过多，已提前停止扫描');
  if(Number(sk.errors)) parts.push(Number(sk.errors) + ' 个读取失败');
  return parts.length ? '；跳过：' + parts.join('、') : '';
}

function bookScanFinish(){
  bookScanBusy = false;
  const btn = $('#bookScanFolder');
  if(btn){ btn.disabled = false; btn.textContent = '扫描文件夹添加书籍'; }
}

function bookScanFile(name, base64){
  const bin = atob(String(base64 || '').replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], name, { type:'application/octet-stream' });
}

async function bookScanReadFile(bridge, f, name){
  const index = Number(f.index);
  const expected = Math.max(0, Number(f.size) || 0);
  if(expected > 0 && expected <= BOOK_SCAN_MAX && bridge && typeof bridge.readBookScanChunk === 'function'){
    const parts = [];
    let offset = 0;
    while(offset < expected){
      const want = Math.min(BOOK_SCAN_CHUNK, expected - offset);
      const raw = await bridge.readBookScanChunk(index, offset, want);
      if(typeof raw !== 'string' || !raw) throw new Error('读取分块失败');
      const bin = atob(raw);
      if(!bin.length) throw new Error('读取分块失败');
      const bytes = new Uint8Array(bin.length);
      for(let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
      parts.push(bytes);
      offset += bytes.length;
      await new Promise(r => setTimeout(r, 0));
    }
    if(offset !== expected) throw new Error('读取暂存文件失败');
    return new File(parts, name, { type:'application/octet-stream' });
  }
  const raw = bridge && typeof bridge.readBookScanFile === 'function' ? await bridge.readBookScanFile(index) : '';
  if(typeof raw !== 'string' || !raw) throw new Error('读取暂存文件失败');
  return bookScanFile(name, raw);
}

window.onNativeBookScanProgress = function(found){
  if(!bookScanBusy) return;
  const n = Math.max(0, Number(found) || 0);
  const btn = $('#bookScanFolder'), status = $('#bookStatus');
  if(btn){ btn.disabled = true; btn.textContent = '正在扫描文件夹… ' + n + ' 本'; }
  if(status) status.textContent = '正在扫描文件夹… 已发现 ' + n + ' 本';
};

window.onNativeBookFolderScanned = async function(json){
  const status = $('#bookStatus');
  let data = null;
  try{ data = typeof json === 'string' ? JSON.parse(json) : (json || {}); }
  catch(e){ data = { ok:false, error:'扫描结果解析失败' }; }
  if(!data || !data.ok){
    bookScanFinish();
    if(data && data.cancelled){ if(status) status.textContent = '已取消扫描文件夹'; return; }
    const msg = (data && data.error) || '未知错误';
    if(status) status.textContent = '扫描文件夹失败：' + msg;
    toast('扫描文件夹失败：' + msg);
    log.warn('书库文件夹扫描失败: ' + msg);
    return;
  }
  const bridge = window.AndroidBridge;
  const files = Array.isArray(data.files) ? data.files : [];
  const folder = String(data.folder || '');
  const skipText = bookScanSkippedText(data.skipped, !!data.truncated);
  if(!files.length){
    bookScanFinish();
    const msg = '文件夹中未找到可导入的书籍（支持 TXT/MD/JSON/DOCX/EPUB/ODT/RTF/HTML）' + skipText;
    if(status) status.textContent = msg;
    toast(msg);
    log.info('书库文件夹扫描: 无可导入文件 · ' + folder);
    return;
  }
  const existing = new Set((state.books || []).map(b => String(b.name || '') + '|' + Number(b.size || 0)));
  let added = 0, dup = 0, failed = 0;
  const errors = [];
  try{
    for(let i = 0; i < files.length; i++){
      const f = files[i] || {};
      const name = String(f.name || '').slice(0, 200);
      const size = Number(f.size) || 0;
      const key = name + '|' + size;
      if(!name){ failed++; continue; }
      if(existing.has(key)){ dup++; continue; }
      if(status) status.textContent = '正在导入第 ' + (i + 1) + ' / ' + files.length + ' 本：' + name + '…';
      try{
        const file = await bookScanReadFile(bridge, f, name);
        if(!file.size) throw new Error('文件内容为空');
        await importBookForReader(file, { silent:true });
        existing.add(key);
        added++;
      }catch(e){
        failed++;
        const msg = String((e && e.message) || e || '导入失败');
        errors.push(name + '：' + msg);
        log.warn('书库扫描导入失败: ' + name + ' · ' + msg);
      }
      await new Promise(r => setTimeout(r, 0));
    }
  } finally {
    try{ if(bridge && typeof bridge.clearBookScan === 'function') await bridge.clearBookScan(); }catch(e){ /* ignore */ }
    bookScanFinish();
  }
  renderBooks();
  const summary = '已扫描文件夹' + (folder ? '「' + folder + '」' : '') + '：新增 ' + added + ' 本，重复 ' + dup + ' 本，失败 ' + failed + ' 本' + skipText;
  if(status) status.textContent = summary + (errors.length ? '；失败明细：' + errors.slice(0, 3).join('；') : '');
  toast('扫描完成：新增 ' + added + ' 本书' + (dup ? '，跳过重复 ' + dup + ' 本' : '') + (failed ? '，失败 ' + failed + ' 本' : ''));
  log.info('书库文件夹扫描完成: 新增=' + added + ' 重复=' + dup + ' 失败=' + failed + ' 目录=' + folder);
};

$('#bookScanFolder').onclick = ()=>{
  if(bookScanBusy) return;
  const bridge = window.AndroidBridge;
  if(!bridge || typeof bridge.pickBookFolder !== 'function'){
    toast('当前环境不支持扫描文件夹，请使用「添加书籍」逐个选择文件');
    return;
  }
  bookScanBusy = true;
  const btn = $('#bookScanFolder'), status = $('#bookStatus');
  if(btn){ btn.disabled = true; btn.textContent = '正在选择文件夹…'; }
  if(status) status.textContent = '请选择包含书籍的文件夹，正在扫描…';
  try{
    const ret = bridge.pickBookFolder();
    if(ret && typeof ret.catch === 'function') ret.catch(e=>{
      bookScanFinish();
      if(status) status.textContent = '扫描文件夹失败：' + ((e && e.message) || e);
      toast('无法打开文件夹选择器');
    });
  }catch(e){
    bookScanFinish();
    if(status) status.textContent = '扫描文件夹失败：' + ((e && e.message) || e);
    toast('无法打开文件夹选择器');
  }
};
