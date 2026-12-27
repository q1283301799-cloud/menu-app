/* Menu App v3.123 — OCR 菜谱导入（本地优先，草稿不自动入库）
   引擎顺序：Android/桌面 AndroidBridge.ocrImage(dataUrl)（本地）→ 用户自配在线多模态接口（默认关闭，上传前必须确认）→ 文字粘贴导入降级。
   草稿存 localStorage 独立 key（menu_ocr_draft_v1），不混入 state.dishes；点保存才写入菜品库。 */
(function(){
  'use strict';
  const $ = s => document.querySelector(s);
  const DRAFT_KEY = 'menu_ocr_draft_v1';
  const KEY_LS = 'menu_ocr_key_v1';
  const OCR_DEVICE_SECRET_KEY = 'menu-device-secret-v1';
  const OCR_KDF_ITERATIONS = 250000;
  let ocrKeyCache = '';
  const LOW_CONF = 0.8;
  let draft = null;
  let busy = false;
  let pendingOnlineImage = '';
  let lastRun = null;

  function ST(){ try{ return state; }catch(e){ return null; } }
  function toastSafe(m){ try{ if(typeof toast === 'function') toast(m); }catch(e){ reportMenuError('ocr-import', e); } }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function normTxt(s){ return String(s || '').replace(/[\s，。,.!！?？、：:;；"'“”‘’()（）\[\]【】]/g, '').toLowerCase(); }
  function cfg(){ try{ return (typeof appCfg !== 'undefined' && appCfg) ? appCfg : (window.appCfg || (window.appCfg = {})); }catch(e){ return window.appCfg || (window.appCfg = {}); } }
  function saveCfgSafe(){ try{ if(typeof saveCfg === 'function') saveCfg(); }catch(e){ reportMenuError('ocr-import', e); } }
  function saveState(){ try{ if(typeof save === 'function') save('ocr'); }catch(e){ reportMenuError('ocr-import', e); } }

  /* ---------------- 在线 OCR 配置（默认关闭；密钥只存本机 LS，不进备份） ---------------- */
  function onlineCfg(){
    const c = cfg();
    const o = (c.ocrOnline && typeof c.ocrOnline === 'object') ? c.ocrOnline : {};
    return { enabled: o.enabled === true, endpoint: String(o.endpoint || '').trim(), model: String(o.model || '').trim() || 'gpt-4o-mini' };
  }
  function onlineConfigured(){ const o = onlineCfg(); return !!(o.enabled && /^https?:\/\//i.test(o.endpoint)); }
  /* 与云端 token 一致的设备级加密：PBKDF2(250000) + AES-256-GCM，禁止新写入明文 */
  function bytesToBase64(bytes){ let bin=''; for(let i=0;i<bytes.length;i++) bin += String.fromCharCode(bytes[i]); return btoa(bin); }
  function base64ToBytes(b64){ const bin=atob(String(b64||'')); const out=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) out[i]=bin.charCodeAt(i); return out; }
  function ocrDeviceSecret(){
    if(!window.crypto || !crypto.subtle) throw new Error('当前环境不支持 WebCrypto，无法加密保存密钥');
    let sec='';
    try{ sec = localStorage.getItem(OCR_DEVICE_SECRET_KEY) || ''; }catch(e){ reportMenuError('ocr-import', e); }
    if(!sec){
      const rnd = crypto.getRandomValues(new Uint8Array(32));
      sec = bytesToBase64(rnd);
      try{ localStorage.setItem(OCR_DEVICE_SECRET_KEY, sec); }catch(e){ throw new Error('无法写入本机密钥存储'); }
    }
    return sec;
  }
  async function ocrDeriveKey(salt){
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(ocrDeviceSecret()), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name:'PBKDF2', salt, iterations:OCR_KDF_ITERATIONS, hash:'SHA-256' }, material, { name:'AES-GCM', length:256 }, false, ['encrypt','decrypt']);
  }
  async function encryptOcrKey(plain){
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await ocrDeriveKey(salt);
    const cipher = await crypto.subtle.encrypt({ name:'AES-GCM', iv }, key, new TextEncoder().encode(String(plain == null ? '' : plain)));
    return { magic:'MENU_DEVICE_ENC_V1', kdf:'PBKDF2', iterations:OCR_KDF_ITERATIONS, cipher:'AES-GCM', purpose:'ocr-key', salt:bytesToBase64(salt), iv:bytesToBase64(iv), data:bytesToBase64(new Uint8Array(cipher)) };
  }
  async function decryptOcrKey(pkg){
    if(!pkg || pkg.magic !== 'MENU_DEVICE_ENC_V1' || pkg.kdf !== 'PBKDF2' || Number(pkg.iterations) !== OCR_KDF_ITERATIONS || pkg.cipher !== 'AES-GCM') throw new Error('OCR 密钥密文格式无效');
    const key = await ocrDeriveKey(base64ToBytes(pkg.salt));
    const plain = await crypto.subtle.decrypt({ name:'AES-GCM', iv:base64ToBytes(pkg.iv) }, key, base64ToBytes(pkg.data));
    return new TextDecoder().decode(plain);
  }
  function isEncryptedOcrKey(raw){
    try{ const o=JSON.parse(String(raw||'')); return !!(o && o.magic==='MENU_DEVICE_ENC_V1' && o.kdf==='PBKDF2' && o.cipher==='AES-GCM'); }catch(e){ return false; }
  }
  async function onlineKey(){
    if(ocrKeyCache) return ocrKeyCache;
    let raw=''; try{ raw = localStorage.getItem(KEY_LS) || ''; }catch(e){ return ''; }
    if(!raw) return '';
    if(!isEncryptedOcrKey(raw)){
      /* 旧版明文自动迁移为设备密文，兼容已保存用户 */
      try{ const enc = await encryptOcrKey(raw); localStorage.setItem(KEY_LS, JSON.stringify(enc)); ocrKeyCache = raw; return raw; }catch(e){ return raw; }
    }
    try{ ocrKeyCache = String(await decryptOcrKey(JSON.parse(raw)) || ''); return ocrKeyCache; }catch(e){ return ''; }
  }
  function clearOcrKeyMemory(){ ocrKeyCache = ''; }
  async function saveOcrKey(plain){
    const v = String(plain == null ? '' : plain).trim();
    if(!v){ clearSavedOcrKey(); return false; }
    const enc = await encryptOcrKey(v);
    localStorage.setItem(KEY_LS, JSON.stringify(enc));
    ocrKeyCache = v;
    return true;
  }
  function clearSavedOcrKey(){ ocrKeyCache=''; try{ localStorage.removeItem(KEY_LS); }catch(e){ reportMenuError('ocr-import', e); } }
  async function ocrKeySaved(){ try{ const raw=localStorage.getItem(KEY_LS)||''; if(!raw) return false; if(!isEncryptedOcrKey(raw)){ await onlineKey(); } return !!localStorage.getItem(KEY_LS); }catch(e){ return false; } }
  function updateOcrKeyState(){
    const el = $('#ocrKeyState'); if(!el) return;
    ocrKeySaved().then(has=>{ el.textContent = has ? '已加密保存（PBKDF2 + AES-GCM，仅本机）' : '未设置'; }).catch(()=>{});
  }

  /* ---------------- 引擎能力检测 ---------------- */
  function bridgeAvailable(){ return !!(window.AndroidBridge && typeof AndroidBridge.ocrImage === 'function'); }
  function detectEngine(){
    if(bridgeAvailable()) return 'local_bridge';
    if(onlineConfigured()) return 'online';
    return 'none';
  }

  /* ---------------- 结果解析 & 草稿构造 ---------------- */
  function parseBridgeResult(res){
    if(res == null) return { ok:false, reason:'engine_missing' };
    let o = res;
    if(typeof res === 'string'){
      const t = res.trim();
      if(!t) return { ok:false, reason:'engine_missing' };
      try{ o = JSON.parse(t); }catch(e){ return { ok:false, reason:'bad_result' }; }
    }
    if(typeof o !== 'object' || !o) return { ok:false, reason:'bad_result' };
    if(o.ok === false) return { ok:false, reason:String(o.reason || 'engine_missing') };
    const lines = Array.isArray(o.lines) ? o.lines.map(l => ({ text:String((l && l.text) || ''), conf: (l && typeof l.conf === 'number') ? l.conf : 1 })).filter(l => l.text.trim()) : [];
    let text = String(o.text || '');
    if(!text && lines.length) text = lines.map(l => l.text).join('\n');
    return { ok:true, text, lines };
  }
  function minConfFor(lines, needle){
    if(!Array.isArray(lines) || !lines.length) return 1;
    const n = normTxt(needle);
    if(!n) return 1;
    const probe = n.length >= 6 ? n.slice(0, 6) : n;
    let best = null;
    lines.forEach(l => {
      const t = normTxt(l && l.text);
      if(!t) return;
      if(t.indexOf(n) >= 0 || t.indexOf(probe) >= 0){
        const c = (typeof l.conf === 'number') ? l.conf : 1;
        if(best === null || c < best) best = c;
      }
    });
    return best === null ? 1 : best;
  }
  function makeDraftFromText(text, lines, engine){
    const rawText = String(text || '');
    if(!rawText.trim()) return { ok:false, reason:'empty_text', text:rawText };
    let parsed = null;
    try{ parsed = (window.mm3114Api && typeof mm3114Api.parseRecipeText === 'function') ? mm3114Api.parseRecipeText(rawText) : null; }catch(e){ parsed = null; }
    if(!parsed){
      /* 兜底：第一行当菜名，其它行当步骤 */
      const ls = rawText.split(/\n+/).map(x => x.trim()).filter(Boolean);
      if(!ls.length) return { ok:false, reason:'empty_text', text:rawText };
      parsed = { name: ls[0].slice(0, 60), cat: '未分类', ingredients: [], steps: ls.slice(1).map((s, i) => (i + 1) + '. ' + s).join('\n') };
    }
    const nameConf = minConfFor(lines, parsed.name);
    const ings = (parsed.ingredients || []).slice(0, 60).map((x, i) => {
      const c = minConfFor(lines, x.name);
      return { id: 'oi_' + i, name: String(x.name || ''), amount: String(x.amount || ''), checked: true, conf: c, low: c < LOW_CONF };
    });
    const stepText = String(parsed.steps || '');
    const stepLines = stepText.split(/\n+/).map(x => x.replace(/^\s*\d+\s*[.、)）]\s*/, '').trim()).filter(Boolean);
    const steps = stepLines.map((s, i) => {
      const c = minConfFor(lines, s.slice(0, 10));
      return { id: 'os_' + i, text: s, conf: c, low: c < LOW_CONF };
    });
    const d = {
      name: String(parsed.name || '').slice(0, 100),
      cat: String(parsed.cat || '未分类').slice(0, 20),
      nameLow: nameConf < LOW_CONF,
      ingredients: ings,
      steps,
      rawText: rawText.slice(0, 20000),
      engine: engine || 'unknown',
      at: Date.now()
    };
    return { ok:true, draft: d, parsed };
  }

  /* ---------------- 草稿存取（独立 key） ---------------- */
  function saveDraftLS(){
    try{
      if(draft) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      else localStorage.removeItem(DRAFT_KEY);
    }catch(e){ reportMenuError('ocr-import', e); }
  }
  function loadDraftLS(){
    try{
      const raw = localStorage.getItem(DRAFT_KEY);
      if(!raw) return null;
      const d = JSON.parse(raw);
      if(!d || typeof d !== 'object' || !Array.isArray(d.ingredients) || !Array.isArray(d.steps)) return null;
      return d;
    }catch(e){ return null; }
  }
  function clearDraft(){ draft = null; try{ localStorage.removeItem(DRAFT_KEY); }catch(e){ reportMenuError('ocr-import', e); } renderDraft(); }

  /* ---------------- 核心识别入口 ---------------- */
  async function recognizeDataUrl(dataUrl){
    const t0 = performance.now();
    const engine = detectEngine();
    setStatus(engine === 'online' ? '准备上传识别…' : '正在识别图片文字…');
    let parsedRes = null;
    if(engine === 'local_bridge'){
      try{
        const raw = AndroidBridge.ocrImage(dataUrl);
        const r = (raw && typeof raw.then === 'function') ? await raw : raw;
        parsedRes = parseBridgeResult(r);
      }catch(e){ parsedRes = { ok:false, reason:'error' }; }
      if(!parsedRes.ok && onlineConfigured()){
        /* 本地引擎不可用但用户配置了在线 OCR → 走在线（仍需确认） */
        return { ok:false, needConfirm:true, engine:'online', ms: Math.round(performance.now() - t0) };
      }
    } else if(engine === 'online'){
      return { ok:false, needConfirm:true, engine:'online', ms: Math.round(performance.now() - t0) };
    } else {
      showDegrade('当前设备没有可用的图片文字识别引擎（未内置 OCR 模型，也未配置在线识别）。');
      lastRun = { ok:false, reason:'no_engine', engine:'none', ms: Math.round(performance.now() - t0) };
      setStatus('无可用 OCR 引擎');
      return lastRun;
    }
    if(!parsedRes || !parsedRes.ok){
      const reason = (parsedRes && parsedRes.reason) || 'engine_missing';
      if(reason === 'engine_missing' || reason === 'unavailable' || reason === 'error' || reason === 'bad_result'){
        showDegrade('本地 OCR 引擎不可用（模型未下载或系统不支持）。');
        lastRun = { ok:false, reason, engine, ms: Math.round(performance.now() - t0) };
        setStatus('本地 OCR 不可用');
        return lastRun;
      }
      lastRun = { ok:false, reason, engine, ms: Math.round(performance.now() - t0) };
      setStatus('识别失败：' + reason);
      return lastRun;
    }
    return finishRecognition(parsedRes.text, parsedRes.lines, engine, t0);
  }
  function finishRecognition(text, lines, engine, t0){
    hideDegrade();
    const r = makeDraftFromText(text, lines || [], engine);
    if(!r.ok){
      draft = null; saveDraftLS(); renderDraft();
      setStatus('没有识别到可用文字，可能是图片过暗或模糊，请换一张清晰照片，或改用文字粘贴导入。');
      lastRun = { ok:false, reason:'empty_text', engine, ms: Math.round(performance.now() - t0) };
      return lastRun;
    }
    draft = r.draft;
    saveDraftLS();
    renderDraft();
    const ms = Math.round(performance.now() - t0);
    setStatus('识别完成（' + (engine === 'online' ? '在线接口' : engine === 'local_bridge' ? '本地引擎' : engine) + '，' + ms + ' ms）。草稿尚未保存到菜品库，请核对后点“保存到菜品库”。');
    lastRun = { ok:true, engine, ms, textLength: String(text || '').length, lowCount: countLow(draft) };
    return lastRun;
  }
  function countLow(d){
    if(!d) return 0;
    let n = 0; if(d.nameLow) n++;
    (d.ingredients || []).forEach(x => { if(x.low) n++; });
    (d.steps || []).forEach(x => { if(x.low) n++; });
    return n;
  }

  /* ---------------- 在线（需用户明确确认，拒绝不发请求） ---------------- */
  async function doOnlineRequest(){
    const o = onlineCfg();
    if(!pendingOnlineImage) return { ok:false, reason:'no_image' };
    const t0 = performance.now();
    setStatus('正在上传并识别…');
    try{
      const headers = { 'Content-Type': 'application/json' };
      const k = await onlineKey(); if(k) headers['Authorization'] = 'Bearer ' + k;
      const body = {
        model: o.model,
        temperature: 0,
        stream: false,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: '请识别这张菜谱图片中的全部文字，逐行原样输出，不要添加任何解释。' },
            { type: 'image_url', image_url: { url: pendingOnlineImage } }
          ]
        }]
      };
      const resp = await fetch(o.endpoint, { method:'POST', headers, body: JSON.stringify(body) });
      if(!resp.ok) throw new Error('HTTP ' + resp.status);
      const j = await resp.json();
      let text = '';
      try{ text = j.choices[0].message.content; }catch(e){ text = j.text || j.result || ''; }
      if(Array.isArray(text)) text = text.map(x => (x && (x.text || x.content)) || '').join('\n');
      const lines = String(text || '').split(/\n+/).map(x => ({ text:x.trim(), conf:1 })).filter(x => x.text);
      const r = finishRecognition(String(text || ''), lines, 'online', t0);
      pendingOnlineImage = '';
      return r;
    }catch(e){
      pendingOnlineImage = '';
      setStatus('在线识别失败：' + (e && e.message ? e.message : e) + '。可改用文字粘贴导入。');
      lastRun = { ok:false, reason:'online_error', engine:'online', ms: Math.round(performance.now() - t0) };
      return lastRun;
    }
  }

  /* ---------------- 图片选择与预处理 ---------------- */
  function fileToDataUrl(file){
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result || ''));
      fr.onerror = () => rej(fr.error || new Error('读取图片失败'));
      fr.readAsDataURL(file);
    });
  }
  function downscaleDataUrl(dataUrl, maxDim){
    return new Promise(res => {
      try{
        const img = new Image();
        img.onload = () => {
          try{
            const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
            if(!w || !h){ res(dataUrl); return; }
            const scale = Math.min(1, (maxDim || 1600) / Math.max(w, h));
            if(scale >= 1){ res(dataUrl); return; }
            const c = document.createElement('canvas');
            c.width = Math.round(w * scale); c.height = Math.round(h * scale);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            const out = c.toDataURL('image/jpeg', 0.9);
            res(out && out.length > 100 ? out : dataUrl);
          }catch(e){ res(dataUrl); }
        };
        img.onerror = () => res(dataUrl);
        img.src = dataUrl;
      }catch(e){ res(dataUrl); }
    });
  }
  async function handleFile(file){
    if(!file || busy) return null;
    busy = true; syncBusy();
    try{
      let dataUrl = await fileToDataUrl(file);
      dataUrl = await downscaleDataUrl(dataUrl, 1600);
      const r = await recognizeDataUrl(dataUrl);
      if(r && r.needConfirm){
        pendingOnlineImage = dataUrl;
        showConfirm();
        setStatus('在线识别需要把图片上传到你配置的接口，请确认是否继续。');
      }
      return r;
    }catch(e){
      setStatus('图片读取失败：' + (e && e.message ? e.message : e));
      return { ok:false, reason:'read_error' };
    }finally{
      busy = false; syncBusy();
    }
  }

  /* ---------------- UI ---------------- */
  function setStatus(msg){ const el = $('#ocrStatus'); if(el) el.textContent = msg || ''; }
  function syncBusy(){ const b = $('#ocrPickBtn'); if(b){ b.disabled = busy; b.textContent = busy ? '识别中…' : '选择菜谱图片并识别'; } }
  function showDegrade(msg){
    const box = $('#ocrDegrade'); if(!box) return;
    box.hidden = false;
    const t = $('#ocrDegradeText'); if(t) t.textContent = (msg || '') + '可以改用“文字粘贴导入”，不需要联网或模型。';
  }
  function hideDegrade(){ const box = $('#ocrDegrade'); if(box) box.hidden = true; }
  function showConfirm(){ const box = $('#ocrOnlineConfirm'); if(box) box.hidden = false; }
  function hideConfirm(){ const box = $('#ocrOnlineConfirm'); if(box) box.hidden = true; }

  function ingestPasteFallback(){
    hideConfirm();
    try{
      if(typeof mm3114Api !== 'undefined' && mm3114Api && typeof mm3114Api.parseRecipeText === 'function' && $('#impText') && $('#impText').value.trim() && $('#impParse')){
        $('#impParse').click();
        toastSafe('已进入文字粘贴导入');
        return;
      }
    }catch(e){ reportMenuError('ocr-import', e); }
    const ta = $('#impText');
    if(ta){
      try{ ta.scrollIntoView({ block:'center', behavior:'smooth' }); }catch(e){ reportMenuError('ocr-import', e); }
      try{ ta.focus(); }catch(e){ reportMenuError('ocr-import', e); }
      try{ const card = $('#recipeImportCard'); if(card && card.scrollIntoView) card.scrollIntoView({ block:'start' }); }catch(e){ reportMenuError('ocr-import', e); }
      toastSafe('请把菜谱文字粘贴到“菜谱导入增强”文本框，再点解析预览');
    }else{
      toastSafe('未找到文字粘贴导入入口，请在“工具”页查找“菜谱导入增强”');
    }
  }

  function renderDraft(){
    const box = $('#ocrDraftBox'); if(!box) return;
    if(!draft){ box.innerHTML = ''; return; }
    const badge = '<span class="ocr-low-badge">低置信·需核对</span>';
    const ingRows = (draft.ingredients || []).map((x, i) => `<label class="ocr-ing-row ${x.low ? 'low' : ''}" data-ocr-ing-row="${i}">
        <input type="checkbox" data-ocr-ing-check="${i}" ${x.checked !== false ? 'checked' : ''} style="width:auto">
        <input type="text" data-ocr-ing-name="${i}" value="${esc(x.name)}" maxlength="60" placeholder="食材名" style="flex:1;min-width:80px">
        <input type="text" data-ocr-ing-amt="${i}" value="${esc(x.amount || '')}" maxlength="30" placeholder="用量" style="flex:0 0 78px">
        ${x.low ? badge : ''}
      </label>`).join('');
    const stepRows = (draft.steps || []).map((x, i) => `<div class="ocr-step-row ${x.low ? 'low' : ''}" data-ocr-step-row="${i}">
        <span class="ocr-step-no">${i + 1}</span>
        <input type="text" data-ocr-step="${i}" value="${esc(x.text)}" maxlength="400" class="ocr-step-in">
        ${x.low ? badge : ''}
      </div>`).join('');
    const anyLow = countLow(draft) > 0;
    box.innerHTML = `<div class="card ocr-draft-card" data-ocr-draft="1" style="margin:0">
      <div class="row" style="margin:0 0 6px"><b>识别草稿</b><span class="sp"></span><span class="memo-meta">${anyLow ? '黄色字段为低置信，请核对' : '识别置信正常'} · 草稿尚未入库</span></div>
      <label>菜名 ${draft.nameLow ? badge : ''}<input type="text" id="ocrDraftName" value="${esc(draft.name || '')}" maxlength="100"></label>
      <label style="margin-top:6px">分类 <input type="text" id="ocrDraftCat" value="${esc(draft.cat || '未分类')}" maxlength="20"></label>
      <div class="lbl" style="margin-top:8px">食材（勾选要保留的，共 ${(draft.ingredients || []).length} 项）</div>
      <div id="ocrDraftIngs" class="ocr-ing-list">${ingRows || '<span class="hint">未识别到食材，可稍后在菜品里补充</span>'}</div>
      <div class="lbl" style="margin-top:8px">步骤（${(draft.steps || []).length} 步，可直接修改）</div>
      <div id="ocrDraftSteps" class="ocr-step-list">${stepRows || '<span class="hint">未识别到步骤，请补充后再保存</span>'}</div>
      <div class="actions" style="margin-top:10px">
        <button class="btn primary" id="ocrDraftSave" type="button">保存到菜品库</button>
        <button class="btn" id="ocrDraftCancel" type="button">取消</button>
      </div>
      <p class="hint" style="margin:6px 0 0">点“保存到菜品库”之前不会写入菜品；取消后草稿立即清除。</p>
    </div>`;
    const sv = $('#ocrDraftSave'); if(sv) sv.onclick = saveDraftToLibrary;
    const cc = $('#ocrDraftCancel'); if(cc) cc.onclick = () => { clearDraft(); setStatus('已取消，草稿未保存'); toastSafe('已取消，草稿已清除'); };
  }

  function saveDraftToLibrary(){
    if(!draft){ toastSafe('没有可保存的草稿'); return false; }
    const st = ST(); if(!st) return false;
    const name = String(($('#ocrDraftName') && $('#ocrDraftName').value) || '').trim().slice(0, 100);
    if(!name){ toastSafe('菜名不能为空'); return false; }
    const cat = String(($('#ocrDraftCat') && $('#ocrDraftCat').value) || '').trim().slice(0, 20) || '未分类';
    const ings = [];
    const ingBox = $('#ocrDraftIngs');
    if(ingBox){
      ingBox.querySelectorAll('[data-ocr-ing-row]').forEach(row => {
        const i = row.dataset.ocrIngRow;
        const chk = row.querySelector('[data-ocr-ing-check="' + i + '"]');
        const nm = row.querySelector('[data-ocr-ing-name="' + i + '"]');
        const am = row.querySelector('[data-ocr-ing-amt="' + i + '"]');
        if(chk && chk.checked && nm && nm.value.trim()) ings.push({ name: nm.value.trim().slice(0, 60), amount: am ? am.value.trim().slice(0, 30) : '' });
      });
    }
    const stepTexts = [];
    const stepBox = $('#ocrDraftSteps');
    if(stepBox){
      stepBox.querySelectorAll('[data-ocr-step]').forEach(inp => { const tv = String(inp.value || '').trim(); if(tv) stepTexts.push(tv); });
    }
    if(!stepTexts.length){ toastSafe('至少保留 1 个步骤才能保存'); return false; }
    const steps = stepTexts.map((s, i) => (i + 1) + '. ' + s).join('\n');
    let d = null;
    try{
      d = (window.mm3114Api && typeof mm3114Api.normalizeImportedDish === 'function')
        ? mm3114Api.normalizeImportedDish({ name, cat, ingredients: ings, steps, tags: ['OCR导入'] })
        : null;
    }catch(e){ d = null; }
    if(!d){
      /* normalizeImportedDish 不可用时走最小可用结构，保持与菜品库字段一致 */
      d = { id: 'd_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, cat, ingredients: ings, steps, tags: ['OCR导入'], createdAt: Date.now() };
    }
    if(!Array.isArray(st.dishes)) st.dishes = [];
    st.dishes.push(d);
    saveState();
    try{ if(typeof renderDishes === 'function') renderDishes(); }catch(e){ reportMenuError('ocr-import', e); }
    try{ if(typeof renderFilterChips === 'function') renderFilterChips(); }catch(e){ reportMenuError('ocr-import', e); }
    draft = null; try{ localStorage.removeItem(DRAFT_KEY); }catch(e){ reportMenuError('ocr-import', e); }
    renderDraft();
    setStatus('已保存到菜品库：' + d.name);
    toastSafe('已保存菜品：' + d.name);
    return true;
  }

  function clearDraftOnly(){ draft = null; try{ localStorage.removeItem(DRAFT_KEY); }catch(e){ reportMenuError('ocr-import', e); } renderDraft(); hideConfirm(); pendingOnlineImage=''; }

  function injectCard(){
    if($('#ocrImportCard')) return;
    const anchor = $('#recipeImportCard') || $('#recommendCard');
    if(!anchor) return;
    const html = `
      <div class="card tools-card" data-tool-group="utility" id="ocrImportCard" style="margin-top:12px">
        <div class="row" style="margin:0 0 8px">
          <h4 style="margin:0;font-size:16px">拍图识字导入（OCR）</h4>
          <span class="sp"></span>
          <span class="memo-meta" id="ocrEngineTag">检测中…</span>
        </div>
        <p class="hint" style="margin:0 0 8px">本地引擎优先，图片不上传；识别结果只做草稿，核对并点保存后才进入菜品库。</p>
        <div class="row" style="margin:0 0 8px;gap:8px;flex-wrap:wrap">
          <button class="btn sm primary" id="ocrPickBtn" type="button">选择菜谱图片并识别</button>
          <button class="btn sm" id="ocrPasteFallbackBtn" type="button">改用文字粘贴导入</button>
          <input type="file" id="ocrFileInput" accept="image/*" hidden>
        </div>
        <div id="ocrStatus" class="hint" style="margin:0 0 6px"></div>
        <div id="ocrDegrade" class="ocr-degrade" hidden>
          <div id="ocrDegradeText"></div>
          <button class="btn sm" id="ocrPasteFallback" type="button">改用文字粘贴导入</button>
        </div>
        <div id="ocrOnlineConfirm" class="ocr-confirm" hidden>
          <div><b>在线识别确认</b>：将把这张图片上传到你配置的在线 OCR 接口（<span id="ocrOnlineHost"></span>）。是否继续？</div>
          <div class="row" style="margin-top:6px;gap:8px">
            <button class="btn sm primary" id="ocrOnlineOk" type="button">继续上传</button>
            <button class="btn sm" id="ocrOnlineCancel" type="button">取消上传</button>
          </div>
        </div>
        <div id="ocrDraftBox" style="margin-top:8px"></div>
        <details class="ocr-online-cfg" style="margin-top:8px">
          <summary class="memo-meta">在线 OCR 接口设置（默认关闭；密钥只存本机，不进备份）</summary>
          <label class="ocr-cfg-row"><input type="checkbox" id="ocrOnlineEnable" style="width:auto"> 启用在线 OCR（需用户确认才会上传图片）</label>
          <label class="ocr-cfg-row">接口地址 <input type="text" id="ocrOnlineEndpoint" placeholder="https://…/v1/chat/completions" maxlength="300" style="flex:1;min-width:140px"></label>
          <label class="ocr-cfg-row">模型 <input type="text" id="ocrOnlineModel" placeholder="gpt-4o-mini" maxlength="60" style="flex:0 0 130px"></label>
          <label class="ocr-cfg-row">密钥 <input type="password" id="ocrOnlineKey" placeholder="留空保留已保存密钥；仅本机加密存储" maxlength="200" style="flex:1;min-width:140px" autocomplete="off"></label>
          <div class="ocr-cfg-row"><span class="memo-meta" id="ocrKeyState">检查中…</span><button class="btn sm" id="ocrOnlineSave" type="button">保存在线设置</button><button class="btn sm" id="ocrOnlineClear" type="button">清除密钥</button></div>
        </details>
      </div>`;
    try{ anchor.insertAdjacentHTML('afterend', html); }catch(e){ return; }
    const fileInput = $('#ocrFileInput');
    $('#ocrPickBtn').onclick = () => { if(!busy) fileInput.click(); };
    fileInput.onchange = async e => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if(f) await handleFile(f);
    };
    $('#ocrPasteFallbackBtn').onclick = ingestPasteFallback;
    $('#ocrPasteFallback').onclick = ingestPasteFallback;
    $('#ocrOnlineOk').onclick = async () => { hideConfirm(); const r = await doOnlineRequest(); if(r && r.needConfirm) showConfirm(); };
    $('#ocrOnlineCancel').onclick = () => { pendingOnlineImage = ''; hideConfirm(); setStatus('已取消上传，图片未发送。'); toastSafe('已取消上传'); };
    const o = onlineCfg();
    $('#ocrOnlineEnable').checked = o.enabled;
    $('#ocrOnlineEndpoint').value = o.endpoint;
    $('#ocrOnlineModel').value = o.model;
    updateOcrKeyState();
    $('#ocrOnlineSave').onclick = async () => {
      const c = cfg();
      c.ocrOnline = { enabled: !!$('#ocrOnlineEnable').checked, endpoint: String($('#ocrOnlineEndpoint').value || '').trim().slice(0, 300), model: String($('#ocrOnlineModel').value || '').trim().slice(0, 60) || 'gpt-4o-mini' };
      const k = String($('#ocrOnlineKey').value || '').trim();
      if(k){
        try{ await saveOcrKey(k); $('#ocrOnlineKey').value=''; toastSafe('OCR 密钥已加密保存（仅本机）'); }
        catch(e){ toastSafe('OCR 密钥保存失败：' + (e && e.message || e)); }
      }
      saveCfgSafe();
      updateOcrKeyState();
      refreshEngineTag();
      if(!k) toastSafe(c.ocrOnline.enabled && onlineConfigured() ? '在线 OCR 已启用（上传前会再次确认）' : '在线 OCR 设置已保存（未启用）');
    };
    $('#ocrOnlineClear').onclick = () => {
      clearSavedOcrKey(); $('#ocrOnlineKey').value=''; updateOcrKeyState();
      toastSafe('已清除本机保存的 OCR 密钥');
    };
    refreshEngineTag();
  }
  function refreshEngineTag(){
    const tag = $('#ocrEngineTag'); if(!tag) return;
    const e = detectEngine();
    tag.textContent = e === 'local_bridge' ? '引擎：本地桥接' : e === 'online' ? '引擎：在线接口（上传前确认）' : '引擎：不可用（可粘贴导入）';
  }

  function injectStyle(){
    if(document.getElementById('ocrStyle')) return;
    const st = document.createElement('style'); st.id = 'ocrStyle';
    st.textContent = `
.ocr-low-badge{display:inline-block;margin-left:4px;padding:1px 6px;border-radius:6px;background:#fff3cd;color:#7a5600;font-size:11px;border:1px solid #f0c36d;white-space:nowrap}
.ocr-ing-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:4px 0;font-size:13px}
.ocr-ing-row.low,.ocr-step-row.low{background:rgba(255,214,102,.22);border-radius:8px;padding:3px 5px}
.ocr-step-row{display:flex;align-items:center;gap:6px;margin:4px 0}
.ocr-step-no{flex:0 0 20px;color:var(--muted,#888);font-size:12px;text-align:right}
.ocr-step-in{flex:1;min-width:0}
.ocr-degrade,.ocr-confirm{margin:6px 0;padding:8px 10px;border-radius:10px;border:1px solid #f0c36d;background:rgba(255,214,102,.16);font-size:13px}
.ocr-cfg-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:4px 0;font-size:12.5px}
@media (max-width:420px){.ocr-step-row{flex-wrap:wrap}.ocr-step-in{flex:1 1 100%}}
`;
    document.head.appendChild(st);
  }
  function init(){
    try{ injectStyle(); injectCard(); }catch(e){ try{ console.warn('[ocr] inject', e); }catch(_){ reportMenuError('ocr-import', _); } }
    const saved = loadDraftLS();
    if(saved){ draft = saved; renderDraft(); setStatus('已恢复未保存的识别草稿（尚未入库）。'); }
    refreshEngineTag();
    syncBusy();
  }

  window.MenuOcr = {
    version: '3.135',
    handleFile, recognizeDataUrl, doOnlineRequest,
    handleText: (text, lines, engine) => finishRecognition(text, lines || [], engine || 'manual', performance.now()),
    saveDraftToLibrary, clearDraft: clearDraftOnly, getDraft: () => draft,
    detectEngine, refreshEngineTag, ingestPasteFallback,
    _cfg: { DRAFT_KEY, LOW_CONF },
    _keyStore: { keyName: KEY_LS, onlineKey, saveKey: saveOcrKey, clearKey: clearSavedOcrKey, clearMemory: clearOcrKeyMemory },
    get lastRun(){ return lastRun; }
  };

  window.addEventListener('pagehide', clearOcrKeyMemory);
  window.addEventListener('beforeunload', clearOcrKeyMemory);

  if(document.readyState === 'complete') setTimeout(init, 50);
  else window.addEventListener('load', () => setTimeout(init, 50));
})();