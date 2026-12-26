/* v3.166 从 app-core.js 拆出的外观域：图片墙、字体管理（内置字体 + 自定义字体文件夹）与相关事件绑定。 */
/* =========================================================
   图片墙：菜品图片 + 背景图，可保存到自定义文件夹
   ========================================================= */
function collectWallImages(){
  const out = [];
  const seen = new Set();
  const push = (url, name, type)=>{
    if(!url || seen.has(url)) return;
    seen.add(url);
    out.push({ url, name, type:type || 'image' });
  };
  (state.dishes || []).forEach(d=>{
    (d.images || []).forEach((u, i)=>push(u, (d.name || '菜品') + ' 图片 ' + (i + 1), 'dish'));
    (d.stepImages || []).forEach((u, i)=>{ if(u) push(u, (d.name || '菜品') + ' 步骤 ' + (i + 1) + ' 配图', 'dish'); });
  });
  if(appCfg.bg && appCfg.bg.image) push(appCfg.bg.image, '背景图', 'bg');
  return out;
}
function updateImageWallDirInfo(){
  const el = $('#imageWallDirInfo');
  if(!el) return;
  el.textContent = nativeFolders.image
    ? '已选择：' + nativeFolders.image
    : '未选择图片保存文件夹（将保存到系统下载目录）';
}
function renderImageWall(){
  const box = $('#imageWall');
  if(!box) return;
  const images = collectWallImages();
  if(!images.length){
    box.innerHTML = '<div class="image-wall-empty">还没有图片。菜品图片和背景图会出现在这里。</div>';
  }else{
    box.innerHTML = images.slice(0, 60).map((img, i)=>`
      <button class="image-tile" type="button" data-wall-index="${i}" aria-label="预览 ${esc(img.name)}">
        <img src="${esc(img.url)}" alt="${esc(img.name)}" loading="lazy" decoding="async">
        <span>${esc(img.name)}</span>
      </button>`).join('');
    $$('#imageWall [data-wall-index]').forEach(btn=>{
      btn.onclick = ()=>previewWallImage(images[Number(btn.dataset.wallIndex)]);
    });
  }
  const status = $('#imageWallStatus');
  if(status) status.textContent = images.length ? ('共 ' + images.length + ' 张图片' + (images.length > 60 ? '（预览区显示前 60 张，「保存全部」会保存全部 ' + images.length + ' 张）' : '')) : '';
  updateImageWallDirInfo();
}
function blobToBase64(blob){
  return new Promise((resolve, reject)=>{
    const reader = new FileReader();
    reader.onload = ()=>{
      const s = String(reader.result || '');
      resolve(s.slice(s.indexOf(',') + 1));
    };
    reader.onerror = ()=>reject(new Error('读取图片失败'));
    reader.readAsDataURL(blob);
  });
}
function imageExtFromMime(mime, fallback){
  const m = String(mime || '').toLowerCase();
  if(m.includes('png')) return 'png';
  if(m.includes('webp')) return 'webp';
  if(m.includes('gif')) return 'gif';
  if(m.includes('bmp')) return 'bmp';
  if(m.includes('svg')) return 'svg';
  if(m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  return fallback || 'jpg';
}
async function imageUrlToPayload(url, name){
  const u = String(url || '');
  if(/^data:/i.test(u)){
    const m = u.match(/^data:([^;,]+)?(;base64)?,(.*)$/s);
    if(!m) throw new Error('图片数据无效');
    const ext = imageExtFromMime(m[1], 'jpg');
    if(m[2]) return { base64:m[3], ext };
    return { base64:btoa(unescape(encodeURIComponent(decodeURIComponent(m[3])))), ext };
  }
  try{
    const res = await fetch(u);
    if(!res.ok) throw new Error('HTTP ' + res.status);
    const blob = await res.blob();
    const ext = imageExtFromMime(blob.type, (String(u).match(/\.([a-z0-9]{2,5})(?:\?|#|$)/i) || [])[1] || 'jpg');
    return { base64:await blobToBase64(blob), ext };
  }catch(e){
    throw new Error('图片下载失败：' + (e.message || e));
  }
}
function safeImageName(name){
  return String(name || '图片').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
}
async function saveWallImage(item, quiet){
  const status = $('#imageWallStatus');
  if(!item || !item.url) return false;
  try{
    if(status) status.textContent = '正在处理：' + item.name;
    const payload = await imageUrlToPayload(item.url, item.name);
    window.__wallSaveSeq = (window.__wallSaveSeq || 0) + 1;
    const fileName = safeImageName(item.name) + '_' + TimeUtil.nowFull() + '_' + window.__wallSaveSeq + '.' + payload.ext;
    if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){
      PlatformBridge.saveFileEx(fileName, payload.base64, 'image');
      if(status) status.textContent = '已提交保存：' + fileName;
      if(!quiet) toast('已保存：' + fileName);
      return true;
    }
    const byteChars = atob(payload.base64);
    const bytes = new Uint8Array(byteChars.length);
    for(let i=0;i<byteChars.length;i++) bytes[i] = byteChars.charCodeAt(i);
    const blob = new Blob([bytes], { type:'image/' + payload.ext });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href), 1500);
    if(status) status.textContent = '已保存：' + fileName;
    if(!quiet) toast('已保存图片');
    return true;
  }catch(e){
    if(status) status.textContent = '保存失败：' + (e.message || e);
    if(!quiet) toast('保存失败：' + (e.message || e));
    log.warn('图片墙保存失败: ' + (e.message || e));
    return false;
  }
}
function previewWallImage(item){
  if(!item) return;
  openModal(`
    <h3>图片预览</h3>
    <div class="image-wall-preview">
      <img src="${esc(item.url)}" alt="${esc(item.name)}">
      <p class="hint" style="margin:0">${esc(item.name)}</p>
      <div class="actions">
        <button class="btn" id="wallPreviewClose" type="button">关闭</button>
        <button class="btn primary" id="wallPreviewSave" type="button">保存到文件夹</button>
      </div>
    </div>`);
  $('#wallPreviewClose').onclick = closeModal;
  $('#wallPreviewSave').onclick = async ()=>{
    const ok = await saveWallImage(item);
    if(ok) closeModal();
  };
}
$('#imageWallPickDir').onclick = ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('image'); }catch(e){ toast('无法打开文件夹选择器'); }
  }else{
    toast('当前环境不支持选择文件夹');
  }
};
$('#imageWallSaveAll').onclick = async ()=>{
  const images = collectWallImages();
  if(!images.length){ toast('图片墙还是空的'); return; }
  let ok = 0;
  for(const img of images){
    if(await saveWallImage(img, true)) ok++;
    await sleepMs(120);
  }
  toast('已保存 ' + ok + '/' + images.length + ' 张图片');
  $('#imageWallStatus').textContent = '已保存 ' + ok + '/' + images.length + ' 张图片';
};

/* =========================================================
   字体：内置 OFL 字体 + 自定义字体文件夹
   ========================================================= */
const BUILTIN_FONT_OPTIONS = [
  { value:'system', name:'系统默认', css:"-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif" },
  { value:'bundled:noto-sans', name:'思源黑体（Noto Sans SC）', css:"'MenuNotoSans',-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif" },
  { value:'bundled:lxgw', name:'霞鹜文楷（LXGW WenKai）', css:"'MenuLXGW',-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif" }
];
function customFontsSafe(){
  if(!Array.isArray(appCfg.customFonts)) appCfg.customFonts = [];
  appCfg.customFonts = appCfg.customFonts.filter(f=>f && f.id && f.url).slice(0, 100).map(f=>({
    id:sanitizeString(f.id, 40),
    name:sanitizeString(f.name || '自定义字体', 120),
    url:sanitizeString(f.url, 800),
    size:Number.isFinite(f.size) ? f.size : 0,
    format:sanitizeString(f.format || '', 10)
  }));
  return appCfg.customFonts;
}
function customFontFamily(font){ return 'MenuCustom_' + String(font.id).replace(/[^a-zA-Z0-9_-]/g,''); }
function ensureCustomFontFaces(){
  let style = $('#customFontFaces');
  if(!style){
    style = document.createElement('style');
    style.id = 'customFontFaces';
    document.head.appendChild(style);
  }
  style.textContent = customFontsSafe().map(f=>{
    const fmt = /\.woff2(\?|$)/i.test(f.url) ? 'woff2' : /\.woff(\?|$)/i.test(f.url) ? 'woff' : /\.otf(\?|$)/i.test(f.url) ? 'opentype' : 'truetype';
    const safeUrl = String(f.url).replace(/'/g, '%27');
    return `@font-face{font-family:'${customFontFamily(f)}';src:url('${safeUrl}') format('${fmt}');font-display:swap}`;
  }).join('\n');
}
function allFontOptions(){
  return BUILTIN_FONT_OPTIONS.concat(customFontsSafe().map(f=>({
    value:'custom:' + f.id,
    name:'自定义 · ' + f.name,
    css:"'" + customFontFamily(f) + "',-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif"
  })));
}
function fontCssFor(value){
  const opt = allFontOptions().find(o=>o.value === value);
  return opt ? opt.css : BUILTIN_FONT_OPTIONS[0].css;
}
function applyFont(){
  ensureCustomFontFaces();
  const value = appCfg.fontFamily || 'system';
  const exists = allFontOptions().some(o=>o.value === value);
  if(!exists) appCfg.fontFamily = 'system';
  document.documentElement.style.setProperty('--font-ui', fontCssFor(appCfg.fontFamily));
  const sel = $('#fontFamily');
  if(sel) sel.value = appCfg.fontFamily;
  renderFontList();
  updateFontDirInfo();
}
function renderFontSelect(){
  const sel = $('#fontFamily');
  if(!sel) return;
  const opts = allFontOptions();
  sel.innerHTML = opts.map(o=>`<option value="${esc(o.value)}">${esc(o.name)}</option>`).join('');
  sel.value = opts.some(o=>o.value===appCfg.fontFamily) ? appCfg.fontFamily : 'system';
}
function renderFontList(){
  const box = $('#fontList');
  if(!box) return;
  const fonts = customFontsSafe();
  if(!fonts.length){
    box.innerHTML = '<p class="hint" style="margin:4px 0">还没有自定义字体。选择字体文件夹后会出现在这里。</p>';
    return;
  }
  box.innerHTML = fonts.map(f=>`
    <div class="font-item">
      <b style="font-family:${customFontFamily(f)}">${esc(f.name)}</b>
      <span>${esc((f.format || '').toUpperCase())} · ${fmtSize(f.size)}</span>
      <button class="mini danger" type="button" data-font-remove="${esc(f.id)}">移除</button>
    </div>`).join('');
  $$('#fontList [data-font-remove]').forEach(btn=>{
    btn.onclick = ()=>{
      const id = btn.dataset.fontRemove;
      appCfg.customFonts = customFontsSafe().filter(f=>f.id !== id);
      if(appCfg.fontFamily === 'custom:' + id) appCfg.fontFamily = 'system';
      saveCfg(); applyFont(); renderFontSelect();
      toast('已移除自定义字体');
    };
  });
}
function updateFontDirInfo(){
  const el = $('#fontDirInfo');
  if(!el) return;
  el.textContent = nativeFolders.font
    ? '字体文件夹：' + nativeFolders.font + '（自动读取并复制到 App 私有目录）'
    : '未选择字体文件夹（也可以只使用内置字体）';
}
function mergeCustomFonts(fonts, folderName){
  if(folderName) nativeFolders.font = folderName;
  customFontsSafe();
  const existing = new Map(appCfg.customFonts.map(f=>[f.url, f]));
  let added = 0;
  (Array.isArray(fonts) ? fonts : []).forEach(f=>{
    if(!f || !f.url) return;
    const url = String(f.url);
    if(existing.has(url)) return;
    const id = uid().replace(/-/g,'').slice(0,12);
    appCfg.customFonts.push({
      id, name:String(f.name || '自定义字体').slice(0,120), url,
      size:Number(f.size) || 0, format:String(f.format || 'ttf').slice(0,10)
    });
    existing.set(url, true);
    added++;
  });
  if(appCfg.customFonts.length > 100) appCfg.customFonts = appCfg.customFonts.slice(-100);
  saveCfg();
  applyFont();
  renderFontSelect();
  updateFontDirInfo();
  return added;
}
window.onNativeFontsImported = function(json){
  try{
    const data = typeof json === 'string' ? JSON.parse(json || '{}') : (json || {});
    const fonts = Array.isArray(data.fonts) ? data.fonts : (Array.isArray(data) ? data : []);
    const added = mergeCustomFonts(fonts, data.folder || '');
    const status = $('#fontStatus');
    if(status) status.textContent = added ? '已读取 ' + added + ' 个新字体' : '已刷新，共 ' + customFontsSafe().length + ' 个自定义字体';
    if(added) toast('已导入 ' + added + ' 个字体');
    log.info('字体文件夹刷新: 新增 ' + added + '，共 ' + customFontsSafe().length);
  }catch(e){
    toast('字体回调解析失败');
    log.warn('字体回调失败: ' + (e.message||e));
  }
};
let fontWatchTimer = null;
let fontWatchBusy = false;
function stopFontWatch(){
  if(fontWatchTimer){ clearInterval(fontWatchTimer); fontWatchTimer = null; }
}
function startFontWatch(){
  if(fontWatchTimer || !(window.AndroidBridge && AndroidBridge.refreshFontFolder)) return;
  fontWatchTimer = setInterval(()=>{
    if(!document.body.classList.contains('settings-open')) return;
    if(appCfg.settingsTab !== 'appearance') return;
    if(fontWatchBusy) return;
    fontWatchBusy = true;
    try{
      AndroidBridge.refreshFontFolder();
    }catch(e){ /* ignore */ }
    setTimeout(()=>{ fontWatchBusy = false; }, 4000);
  }, 6000);
}
$('#fontFamily').onchange = ()=>{
  appCfg.fontFamily = $('#fontFamily').value || 'system';
  saveCfg();
  applyFont();
  toast('字体已切换');
};
$('#fontPickDir').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.pickFontFolder){
    const status = $('#fontStatus');
    if(status) status.textContent = '请选择字体文件夹，正在读取…';
    try{ AndroidBridge.pickFontFolder(); }catch(e){ toast('无法打开文件夹选择器'); }
  }else{
    toast('当前环境不支持字体文件夹');
  }
};
$('#fontRefresh').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.refreshFontFolder){
    const status = $('#fontStatus');
    if(status) status.textContent = '正在刷新字体…';
    try{ AndroidBridge.refreshFontFolder(); }catch(e){ toast('刷新失败'); }
  }else{
    toast('当前环境不支持字体文件夹');
  }
};
