'use strict';
/* Menu App v3.154 只读菜谱包：.menu-pack 导出/导入（菜品、图片、标签；不含库存/日记/备份） */
(function(){
  'use strict';
  const PACK_TYPE = 'menu-pack';
  const PACK_VERSION = 1;
  const MAX_IMAGES_BYTES = 24 * 1024 * 1024;
  const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
  function S(){ return window.MenuSanitize || { safeFileName:(n,f)=>String(n||f||'file'), truncate:(s,n)=>String(s||'').slice(0,n||200), escapeHtml:s=>String(s||'') }; }
  function cleanCost(x){ const v = x && x.cost; const n = typeof v === 'number' ? v : (typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : NaN); return Number.isFinite(n) && n >= 0 && n <= 999999.99 ? Math.round(n * 100) / 100 : null; }
  function info(text){
    const el = document.getElementById('menuPackInfo');
    if(el) el.textContent = text;
  }
  function toastSafe(text){
    if(typeof toast === 'function') toast(text);
    else info(text);
  }
  function safeImgUrl(url){
    const u = String(url || '');
    return /^(data:image\/|https?:\/\/|\/media\/|media\/)/i.test(u) ? u : '';
  }
  async function imageToDataUrl(url){
    const u = safeImgUrl(url);
    if(!u) return '';
    if(/^data:image\//i.test(u)) return u.length <= MAX_IMAGE_BYTES ? u : '';
    try{
      const res = await fetch(u, { cache:'force-cache' });
      if(!res.ok) return '';
      const buf = await res.arrayBuffer();
      if(!buf.byteLength || buf.byteLength > MAX_IMAGE_BYTES) return '';
      const mime = res.headers.get('content-type') || (/\.png(\?|$)/i.test(u) ? 'image/png' : 'image/jpeg');
      const b64 = (typeof arrayBufferToBase64 === 'function') ? arrayBufferToBase64(buf) : '';
      return b64 ? ('data:' + mime + ';base64,' + b64) : '';
    }catch(_e){ return ''; }
  }
  function sanitizeDishForPack(d, images){
    return {
      name: S().truncate(d.name, 100).trim(),
      cat: S().truncate(d.cat || '未分类', 20).trim() || '未分类',
      tags: Array.isArray(d.tags) ? d.tags.map(x=>S().truncate(x, 20).trim()).filter(Boolean).slice(0, 20) : [],
      ingredients: Array.isArray(d.ingredients) ? d.ingredients.slice(0, 50).map(x=>{ const o = { name:S().truncate(x && x.name || '', 50), amount:S().truncate(x && x.amount || '', 30) }; const c = cleanCost(x); if(c != null) o.cost = c; return o; }).filter(x=>x.name) : [],
      steps: S().truncate(d.steps || '', 10000),
      cookMinutes: Number(d.cookMinutes) || 0,
      difficulty: ['easy','medium','hard'].includes(d.difficulty) ? d.difficulty : 'easy',
      servings: Number(d.servings) || 2,
      url: /^https?:\/\//i.test(String(d.url || '')) ? S().truncate(d.url, 2000) : '',
      images: Array.isArray(images) ? images : [],
      stepImages: Array.isArray(d.stepImages) ? d.stepImages.slice(0, 30) : []
    };
  }
  async function buildPack(dishes, packName){
    const src = Array.isArray(dishes) ? dishes : (state && Array.isArray(state.dishes) ? state.dishes : []);
    let imageBytes = 0;
    const outDishes = [];
    for(const d of src){
      if(!d || !d.name) continue;
      const imgs = [];
      for(const url of (Array.isArray(d.images) ? d.images : [])){
        const dataUrl = await imageToDataUrl(url);
        if(dataUrl && imageBytes + dataUrl.length <= MAX_IMAGES_BYTES){ imgs.push(dataUrl); imageBytes += dataUrl.length; }
      }
      outDishes.push(sanitizeDishForPack(d, imgs));
    }
    return {
      type: PACK_TYPE, version: PACK_VERSION,
      name: S().truncate(packName || ('家庭菜谱包 ' + (typeof TimeUtil !== 'undefined' ? TimeUtil.today() : new Date().toISOString().slice(0,10))), 80),
      exportedAt: new Date().toISOString(),
      readOnly: true,
      includes: ['dishes','images','tags'],
      excludes: ['pantry','diary','wallImages','backup','settings','drinks'],
      dishes: outDishes
    };
  }
  function validatePack(pkg){
    if(!pkg || typeof pkg !== 'object') throw new Error('不是有效的菜谱包');
    if(pkg.type !== PACK_TYPE) throw new Error('文件类型不是 .menu-pack');
    if(Number(pkg.version) !== PACK_VERSION) throw new Error('菜谱包版本不受支持（当前支持 v' + PACK_VERSION + '）');
    if(!Array.isArray(pkg.dishes)) throw new Error('菜谱包缺少菜品列表');
    if(pkg.dishes.length > 500) throw new Error('菜谱包菜品数量过多（最多 500 道）');
    return pkg;
  }
  function importPack(pkg, opts){
    opts = opts || {};
    validatePack(pkg);
    if(!Array.isArray(state.dishes)) state.dishes = [];
    const existing = new Set(state.dishes.map(d=>String(d && d.name || '').trim().toLowerCase()).filter(Boolean));
    const packName = S().truncate(pkg.name || '家庭菜谱包', 80);
    const added = /** @type {any[]} */ ([]);
    const skipped = [];
    const failed = [];
    const dupInPack = new Set();
    (pkg.dishes || []).forEach((raw, idx)=>{
      const name = S().truncate(raw && raw.name || '', 100).trim();
      if(!name){ failed.push({ index: idx + 1, reason:'缺少菜名' }); return; }
      const key = name.toLowerCase();
      if(existing.has(key) || dupInPack.has(key)){ skipped.push({ index: idx + 1, name, reason: existing.has(key) ? '已存在同名菜品' : '包内重复' }); return; }
      const images = (Array.isArray(raw.images) ? raw.images : []).filter(x=>typeof x === 'string' && /^data:image\//i.test(x)).slice(0, 20);
      const base = {
        id: 'mp_' + (typeof uid === 'function' ? uid() : (Date.now().toString(36) + idx)),
        name,
        cat: S().truncate(raw.cat || '未分类', 20).trim() || '未分类',
        tags: Array.isArray(raw.tags) ? raw.tags.map(x=>S().truncate(x, 20).trim()).filter(Boolean).slice(0, 20) : [],
        ingredients: Array.isArray(raw.ingredients) ? raw.ingredients.slice(0, 50).map(x=>{ const o = { name:S().truncate(x && x.name || '', 50).trim(), amount:S().truncate(x && x.amount || '', 30).trim() }; const c = cleanCost(x); if(c != null) o.cost = c; return o; }).filter(x=>x.name) : [],
        steps: S().truncate(raw.steps || '', 10000),
        cookMinutes: Math.max(0, Math.min(600, Number(raw.cookMinutes) || 0)),
        difficulty: ['easy','medium','hard'].includes(raw.difficulty) ? raw.difficulty : 'easy',
        servings: Math.max(1, Math.min(20, Number(raw.servings) || 2)),
        url: /^https?:\/\//i.test(String(raw.url || '')) ? S().truncate(raw.url, 2000) : '',
        images,
        stepImages: Array.isArray(raw.stepImages) ? raw.stepImages.slice(0, 30).filter(x=>typeof x === 'string' && /^(data:image\/|https?:\/\/)/i.test(x)) : [],
        rating: 0, favorite: false, cookCount: 0, lastCookedAt: '',
        readOnlySource: { type: PACK_TYPE, version: PACK_VERSION, name: packName, exportedAt: String(pkg.exportedAt || ''), readOnly: true, importedAt: Date.now() }
      };
      let fixed = /** @type {any} */ (base);
      if(typeof validateDish === 'function'){
        try{ fixed = validateDish(base) || base; }catch(_e){ fixed = base; }
      }
      fixed.id = base.id;
      fixed.readOnlySource = base.readOnlySource;
      if(!opts.dryRun) state.dishes.push(fixed);
      existing.add(key); dupInPack.add(key); added.push(fixed);
    });
    if(added.length && !opts.dryRun){
      if(typeof save === 'function') save('import');
      try{ if(typeof renderDishes === 'function') renderDishes(); }catch(_e){ reportMenuError('menu-pack', _e); }
      try{ if(typeof window.renderAll === 'function') window.renderAll(); }catch(_e){ reportMenuError('menu-pack', _e); }
    }
    return { added: added.length, skipped: skipped.length, failed: failed.length, skippedItems: skipped, failedItems: failed, packName };
  }
  function parsePackText(text){
    let pkg;
    try{ pkg = JSON.parse(String(text || '')); }catch(_e){ throw new Error('菜谱包内容不是有效 JSON'); }
    return validatePack(pkg);
  }
  async function downloadPack(pack){
    let text = JSON.stringify(pack);
    let encrypted = false;
    if(window.MenuBackupCrypto && typeof MenuBackupCrypto.encryptForShareIfEnabled === 'function'){
      const r = await MenuBackupCrypto.encryptForShareIfEnabled(text, 'menu-pack', { title:'设置菜谱包密码', hint:'当前已开启分享包加密；请输入至少 8 位密码，接收方导入时需要输入相同密码。' });
      if(r === null){ info('已取消导出菜谱包'); return null; }
      text = r.text; encrypted = !!r.encrypted;
    }
    const fileName = S().safeFileName((pack.name || '家庭菜谱包') + (encrypted ? '_加密' : '') + '.menu-pack', '家庭菜谱包.menu-pack');
    const blob = new Blob([text], { type:'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href), 1000);
    return { fileName, bytes:blob.size, text, encrypted };
  }
  async function exportPack(){
    const pack = await buildPack(state.dishes);
    const res = await downloadPack(pack);
    if(!res) return null;
    info('已导出只读菜谱包：' + res.fileName + ' · ' + pack.dishes.length + ' 道 · ' + (typeof fmtSize === 'function' ? fmtSize(res.bytes) : res.bytes + ' B') + (res.encrypted ? ' · AES-GCM 已加密' : '') + '（不含个人库存/日记/备份）');
    toastSafe(res.encrypted ? '加密菜谱包已导出' : '菜谱包已导出');
    return res;
  }
  async function importPackFile(file){
    if(!file) return null;
    if(file.size > 32 * 1024 * 1024) throw new Error('菜谱包超过 32MB');
    let text = await (typeof readFileText === 'function' ? readFileText(file) : file.text());
    if(window.MenuBackupCrypto && MenuBackupCrypto.isEncryptedText(text)){
      let env;
      try{ env = JSON.parse(text); }catch(_e){ throw new Error('加密菜谱包内容损坏'); }
      if(env.purpose && env.purpose !== 'menu-pack') throw new Error('不是菜谱包的加密文件');
      const pass = await MenuBackupCrypto.askPassword({ title:'输入菜谱包密码', hint:'该菜谱包已使用 AES-GCM 加密，请输入分享者设置的密码。', minLength:1 });
      if(pass === null){ info('已取消导入菜谱包'); return null; }
      text = await MenuBackupCrypto.decryptEnvelope(env, pass);
    }
    const pkg = parsePackText(text);
    const preview = importPack(pkg, { dryRun:true });
    const ok = await confirmDanger('导入只读菜谱包', `将导入《${preview.packName}》中的 ${pkg.dishes.length} 道菜（预计新增 ${preview.added} 道，跳过重复 ${preview.skipped} 道，无效 ${preview.failed} 条）。导入后标记为只读来源，不包含个人数据。确定继续？`, '确认导入');
    if(!ok){ info('已取消导入菜谱包'); return null; }
    const res = importPack(pkg, { dryRun:false });
    info(`导入完成：新增 ${res.added} 道，跳过 ${res.skipped} 道，失败 ${res.failed} 条` + (res.failedItems.length ? '（' + res.failedItems.slice(0,3).map(x=>x.reason).join('；') + '）' : ''));
    toastSafe('已导入 ' + res.added + ' 道只读菜品');
    return res;
  }

  function buildCompactQrPack(dishes, maxBytes){
    const limit = maxBytes || 1800;
    const src = Array.isArray(dishes) ? dishes : [];
    const out = [];
    const base = { type:PACK_TYPE, version:PACK_VERSION, name:'二维码菜谱包', exportedAt:new Date().toISOString(), readOnly:true, includes:['dishes','tags'], excludes:['images','pantry','diary','wallImages','backup','settings','drinks'], dishes:out };
    for(const d of src){
      if(!d || !d.name) continue;
      const item = { name:S().truncate(d.name,60).trim(), cat:S().truncate(d.cat || '未分类',16).trim() || '未分类', tags:Array.isArray(d.tags)?d.tags.map(x=>S().truncate(x,12).trim()).filter(Boolean).slice(0,8):[], ingredients:Array.isArray(d.ingredients)?d.ingredients.slice(0,20).map(x=>{const o={name:S().truncate(x&&x.name||'',24),amount:S().truncate(x&&x.amount||'',12)};const c=cleanCost(x);if(c!=null)o.cost=c;return o;}).filter(x=>x.name):[], steps:S().truncate(d.steps||'',600), cookMinutes:Number(d.cookMinutes)||0, difficulty:['easy','medium','hard'].includes(d.difficulty)?d.difficulty:'easy', servings:Number(d.servings)||2 };
      out.push(item);
      if(JSON.stringify(base).length > limit){ out.pop(); break; }
    }
    if(!out.length) throw new Error('菜品步骤过长，无法放入二维码；请改用 .menu-pack 文件分享');
    return JSON.parse(JSON.stringify(base));
  }
  function makeQrDataUrl(text, size){
    try{
      if(window.AndroidBridge && typeof AndroidBridge.generateQrDataUrl === 'function') return String(AndroidBridge.generateQrDataUrl(text, size || 340) || '');
    }catch(_e){ reportMenuError('menu-pack', _e); }
    return '';
  }
  function showQrModal(text, qrUrl){
    const old = document.getElementById('menuPackQrModal'); if(old) old.remove();
    const div = document.createElement('div'); div.id = 'menuPackQrModal'; div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
    const box = document.createElement('div'); box.style.cssText = 'background:var(--card,#fff);border-radius:14px;padding:16px;max-width:92vw;max-height:88vh;overflow:auto;text-align:center';
    const h = document.createElement('h4'); h.textContent = '只读菜谱包二维码'; h.style.margin = '0 0 8px';
    box.appendChild(h);
    if(qrUrl){ const img = document.createElement('img'); img.alt = '菜谱包二维码'; img.src = qrUrl; img.style.cssText = 'width:min(320px,78vw);height:auto;image-rendering:pixelated;background:#fff'; box.appendChild(img); }
    else { const warn = document.createElement('p'); warn.className='hint'; warn.textContent = '当前环境不支持离线生成二维码图片；可复制下方内容，在 Android 端扫描/粘贴导入。'; box.appendChild(warn); }
    const ta = document.createElement('textarea'); ta.value = text; ta.readOnly = true; ta.style.cssText = 'width:min(420px,80vw);height:120px;margin-top:8px;font-size:12px'; box.appendChild(ta);
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:10px';
    const copy = document.createElement('button'); copy.className='btn sm'; copy.type='button'; copy.textContent='复制二维码内容'; copy.onclick=async()=>{ try{ await navigator.clipboard.writeText(text); toastSafe('已复制二维码内容'); }catch(_e){ ta.select(); ta.focus(); } };
    const close = document.createElement('button'); close.className='btn sm'; close.type='button'; close.textContent='关闭'; close.onclick=()=>div.remove();
    row.appendChild(copy); row.appendChild(close); box.appendChild(row); div.appendChild(box); div.onclick=(e)=>{ if(e.target===div) div.remove(); };
    document.body.appendChild(div);
  }
  async function exportQrPack(){
    const pack = buildCompactQrPack(state.dishes);
    const text = JSON.stringify(pack);
    const qrUrl = makeQrDataUrl(text, 380);
    showQrModal(text, qrUrl);
    info('已生成菜谱包二维码：' + pack.dishes.length + ' 道菜（' + text.length + ' 字符；不含图片，内容过长时会自动截取可放入的菜品）。');
    return { pack, text, qrUrl };
  }
  async function scanQrDataUrl(dataUrl){
    if(!window.AndroidBridge || typeof AndroidBridge.scanBarcodeBase64 !== 'function') throw new Error('当前环境不支持扫码识别，请手动粘贴二维码文本');
    const r = JSON.parse(AndroidBridge.scanBarcodeBase64(dataUrl) || '{}');
    if(!r || r.error || !r.code) throw new Error('未识别到二维码：' + ((r && r.error) || '未找到'));
    return String(r.code);
  }
  async function importQrText(text){
    const pkg = parsePackText(text);
    const preview = importPack(pkg, { dryRun:true });
    const ok = await confirmDanger('导入二维码菜谱包', `将导入《${preview.packName}》中的 ${pkg.dishes.length} 道菜（预计新增 ${preview.added} 道，跳过重复 ${preview.skipped} 道，无效 ${preview.failed} 条）。确定继续？`, '确认导入');
    if(!ok){ info('已取消二维码导入'); return null; }
    const res = importPack(pkg, { dryRun:false });
    info(`二维码导入完成：新增 ${res.added} 道，跳过 ${res.skipped} 道，失败 ${res.failed} 条`);
    toastSafe('二维码已导入 ' + res.added + ' 道只读菜品');
    return res;
  }

  function bindUI(){
    const exp = document.getElementById('menuPackExport');
    const imp = document.getElementById('menuPackImport');
    const file = /** @type {HTMLInputElement} */ (document.getElementById('menuPackFile'));
    if(exp) exp.onclick = ()=>exportPack().catch(e=>{ info('导出失败：' + (e.message || e)); toastSafe('导出失败：' + (e.message || e)); });
    if(imp && file) imp.onclick = ()=>file.click();
    if(file) file.onchange = async ()=>{
      const f = file.files && file.files[0];
      file.value = '';
      if(!f) return;
      try{ await importPackFile(f); }catch(e){ info('导入失败：' + (e.message || e)); toastSafe('导入失败：' + (e.message || e)); }
    };
    const qrExp = document.getElementById('menuPackQrExport');
    const qrImp = document.getElementById('menuPackQrImport');
    const qrFile = /** @type {HTMLInputElement} */ (document.getElementById('menuPackQrFile'));
    if(qrExp) qrExp.onclick = ()=>exportQrPack().catch(e=>{ info('二维码生成失败：' + (e.message || e)); toastSafe('二维码生成失败：' + (e.message || e)); });
    if(qrImp && qrFile) qrImp.onclick = ()=>{ if(window.AndroidBridge && typeof AndroidBridge.scanBarcodeBase64 === 'function') qrFile.click(); else { const t = window.prompt('请粘贴菜谱二维码中的文本内容：'); if(t) importQrText(t).catch(e=>{ info('二维码导入失败：' + (e.message || e)); }); } };
    if(qrFile) qrFile.onchange = ()=>{
      const f = qrFile.files && qrFile.files[0]; qrFile.value = '';
      if(!f) return;
      const reader = new FileReader();
      reader.onload = async ()=>{ try{ const text = await scanQrDataUrl(String(reader.result || '')); await importQrText(text); }catch(e){ info('二维码导入失败：' + (e.message || e)); toastSafe('二维码导入失败：' + (e.message || e)); } };
      reader.onerror = ()=>info('读取二维码图片失败');
      reader.readAsDataURL(f);
    };
  }
  window.MenuPack = { PACK_TYPE, PACK_VERSION, buildPack, parsePackText, validatePack, importPack, exportPack, importPackFile, buildCompactQrPack, exportQrPack, importQrText, scanQrDataUrl, makeQrDataUrl, bindUI };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindUI);
  else bindUI();
})();
