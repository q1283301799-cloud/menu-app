/* v3.157 多格式书籍文本解析域（从 book-module.js 拆出） */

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

