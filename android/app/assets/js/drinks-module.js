/* Menu App v3.146 — 饮品库（菜品子选项）模块
   入口：菜品页顶部子选项「饮品库」→ #drinkLibraryCard（subpanel-card）。
   能力：① 输入 8-14 位条形码或拍照/选图识别 EAN-13 / EAN-8 / UPC-A 条形码，经 Open Food Facts
   （window.lookupBarcodeProduct，需启用「食材营养查询」API）预填名称、品牌、规格与每 100ml 营养；
   ② 手动添加/编辑/删除饮品，区分「成品饮料」(packaged) 与「自制饮料」(homemade，可记录配方/做法)；
   ③ 数据保存在 state.drinks，随完整备份、局域网/WebDAV 同步与恢复一起保存（save('drinks')）。
   图片识别优先使用浏览器原生 BarcodeDetector（若存在），否则使用内置纯 JS 解码；识别失败一律回退手动输入。 */
(function(){
  'use strict';
  const VERSION = '3.146';
  const MAX_DRINKS = 2000;
  const MAX_RENDER = 300;
  const $ = (sel, root)=> (root || document).querySelector(sel);
  const escHtml = (v)=> String(v == null ? '' : v).replace(/[&<>"']/g, c=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const uidSafe = ()=> (typeof uid === 'function' ? uid() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2,7));
  const openModal = (...args)=> window.openModal(...args);
  const closeModal = (...args)=> window.closeModal(...args);
  const toast = (...args)=> window.toast(...args);
  const confirmDanger = (...args)=> window.confirmDanger(...args);

  let drinkFilter = 'all';
  let drinkQuery = '';
  let editingDrinkId = '';

  function persistDrinks(){
    try{ if(typeof window.save === 'function') window.save('drinks'); }catch(e){ /* ignore */ }
  }

  /* ---------------- 状态 ---------------- */
  function ensureDrinksState(){
    if(!Array.isArray(state.drinks)) state.drinks = [];
    state.drinks = state.drinks.filter(d=>d && typeof d === 'object' && d.id && d.name);
    state.drinks.forEach(d=>{
      if(!d.per100 || typeof d.per100 !== 'object') d.per100 = { kcal:0, protein:0, fat:0, carbs:0, sodiumMg:0 };
    });
    return state.drinks;
  }

  /* ---------------- 条形码工具 ---------------- */
  /* 12 位 UPC-A 补前导 0 转 13 位 EAN-13，其余仅保留数字 */
  function normalizeBarcode(raw){
    const digits = String(raw == null ? '' : raw).replace(/\D/g, '');
    if(digits.length === 12) return '0' + digits;
    return digits;
  }
  function isValidBarcode(code){
    return /^\d{8,14}$/.test(String(code || ''));
  }
  function ean13ChecksumOk(code){
    if(!/^\d{13}$/.test(String(code || ''))) return false;
    let sum = 0;
    for(let i=0;i<12;i++) sum += Number(code[i]) * (i % 2 === 0 ? 1 : 3);
    return (10 - (sum % 10)) % 10 === Number(code[12]);
  }
  function ean8ChecksumOk(code){
    if(!/^\d{8}$/.test(String(code || ''))) return false;
    let sum = 0;
    for(let i=0;i<7;i++) sum += Number(code[i]) * (i % 2 === 0 ? 3 : 1);
    return (10 - (sum % 10)) % 10 === Number(code[7]);
  }
  function validateBarcodeChecksum(code){
    const c = String(code || '').replace(/\D/g, '');
    if(c.length === 13) return ean13ChecksumOk(c);
    if(c.length === 8) return ean8ChecksumOk(c);
    if(c.length === 12) return ean13ChecksumOk('0' + c);
    return false;
  }
  function clampNumber(value, min, max, decimals){
    const n = Number(value);
    if(!Number.isFinite(n)) return 0;
    const v = Math.min(max, Math.max(min, n));
    const f = Math.pow(10, decimals == null ? 0 : decimals);
    return Math.round(v * f) / f;
  }
  function parseVolumeMl(quantity){
    const m = String(quantity || '').match(/(\d+(?:\.\d+)?)\s*(ml|毫升|mL|ML|l|L|升)/);
    if(!m) return 0;
    const n = Number(m[1]) || 0;
    const unit = String(m[2]).toLowerCase();
    const ml = (unit === 'l' || unit === '升') ? n * 1000 : n;
    return clampNumber(ml, 0, 5000, 0);
  }

  /* ---------------- 纯 JS 条形码解码（EAN-13 / EAN-8 / UPC-A→EAN-13） ---------------- */
  /* 每个数字 7 个模块、4 段游程；L 码游程宽度表（R 码宽度与 L 相同，G 码为 L 反转） */
  const L_WIDTHS = [[3,2,1,1],[2,2,2,1],[2,1,2,2],[1,4,1,1],[1,1,3,2],[1,2,3,1],[1,1,1,4],[1,3,1,2],[1,2,1,3],[3,1,1,2]];
  const G_WIDTHS = L_WIDTHS.map(w=>w.slice().reverse());
  const R_WIDTHS = L_WIDTHS;
  /* EAN-13 首位数字 ↔ 左侧 6 位的 L/G 奇偶序列（0=L，1=G） */
  const PARITY_TO_FIRST = { '000000':0, '001011':1, '001101':2, '001110':3, '010011':4, '011001':5, '011100':6, '010101':7, '010110':8, '011010':9 };
  const MAX_DIGIT_ERR = 0.28;

  function runsFromBinary(bits){
    const runs = [];
    let cur = bits[0] ? 1 : 0, len = 1, start = 0;
    for(let i=1;i<bits.length;i++){
      const b = bits[i] ? 1 : 0;
      if(b === cur){ len++; }
      else { runs.push({ black: cur === 1, len, start }); cur = b; len = 1; start = i; }
    }
    runs.push({ black: cur === 1, len, start });
    return runs;
  }
  function matchDigitWidths(len4, table){
    const T = len4[0] + len4[1] + len4[2] + len4[3];
    if(T <= 0) return { digit:-1, err:9 };
    let best = -1, bestErr = 9;
    for(let d=0; d<10; d++){
      const p = table[d];
      let err = 0;
      for(let k=0; k<4; k++) err += Math.abs(len4[k] - p[k] * T / 7);
      err /= T;
      if(err < bestErr){ bestErr = err; best = d; }
    }
    return { digit: bestErr <= MAX_DIGIT_ERR ? best : -1, err: bestErr };
  }
  function fourLens(runs, idx){
    return [runs[idx].len, runs[idx+1].len, runs[idx+2].len, runs[idx+3].len];
  }
  function decodeEan13At(runs, i){
    let parity = '', digits = '';
    for(let d=0; d<6; d++){
      const l4 = fourLens(runs, i + 3 + d * 4);
      const ml = matchDigitWidths(l4, L_WIDTHS), mg = matchDigitWidths(l4, G_WIDTHS);
      let digit, bit;
      if(ml.digit >= 0 && (mg.digit < 0 || ml.err <= mg.err)){ digit = ml.digit; bit = '0'; }
      else if(mg.digit >= 0){ digit = mg.digit; bit = '1'; }
      else return '';
      parity += bit;
      digits += String(digit);
    }
    const first = PARITY_TO_FIRST[parity];
    if(first === undefined) return '';
    for(let d=0; d<6; d++){
      const mr = matchDigitWidths(fourLens(runs, i + 32 + d * 4), R_WIDTHS);
      if(mr.digit < 0) return '';
      digits += String(mr.digit);
    }
    const code = String(first) + digits;
    return ean13ChecksumOk(code) ? code : '';
  }
  function decodeEan8At(runs, i){
    let digits = '';
    for(let d=0; d<4; d++){
      const ml = matchDigitWidths(fourLens(runs, i + 3 + d * 4), L_WIDTHS);
      if(ml.digit < 0) return '';
      digits += String(ml.digit);
    }
    for(let d=0; d<4; d++){
      const mr = matchDigitWidths(fourLens(runs, i + 24 + d * 4), R_WIDTHS);
      if(mr.digit < 0) return '';
      digits += String(mr.digit);
    }
    return ean8ChecksumOk(digits) ? digits : '';
  }
  const GUARD_OFFSETS_13 = [0,1,2,27,28,29,30,31,56,57,58];
  const GUARD_OFFSETS_8 = [0,1,2,19,20,21,22,23,40,41,42];
  function tryDecodeAt(runs, i, type){
    const total = type === 13 ? 59 : 43;
    const modules = type === 13 ? 95 : 67;
    if(i + total > runs.length) return '';
    const first = runs[i], last = runs[i + total - 1];
    if(!first.black || !last.black) return '';
    const span = (last.start + last.len) - first.start;
    const m = span / modules;
    if(m < 0.5) return '';
    const guardIdx = type === 13 ? GUARD_OFFSETS_13 : GUARD_OFFSETS_8;
    for(let g=0; g<guardIdx.length; g++){
      const len = runs[i + guardIdx[g]].len;
      if(len < 0.4 * m || len > 2.1 * m) return '';
    }
    /* 若左侧还有扫描区域，要求存在左侧静区（白）以避免把数字中间误判为起始符 */
    if(i > 0){
      const q = runs[i - 1];
      if(q.black || q.len < 1.5 * m) return '';
    }
    return type === 13 ? decodeEan13At(runs, i) : decodeEan8At(runs, i);
  }
  function decodeBits(bits){
    if(!bits || bits.length < 67) return '';
    const runs = runsFromBinary(bits);
    for(let i=0; i + 59 <= runs.length; i++){
      if(!runs[i].black) continue;
      const c = tryDecodeAt(runs, i, 13);
      if(c) return c;
    }
    for(let i=0; i + 43 <= runs.length; i++){
      if(!runs[i].black) continue;
      const c = tryDecodeAt(runs, i, 8);
      if(c) return c;
    }
    return '';
  }
  function smoothLine(line){
    const n = line.length, out = new Uint8Array(n);
    if(n < 3){ out.set(line); return out; }
    out[0] = line[0]; out[n - 1] = line[n - 1];
    for(let i=1; i<n-1; i++) out[i] = (line[i - 1] + line[i] * 2 + line[i + 1]) >> 2;
    return out;
  }
  function otsuThreshold(line){
    const hist = new Uint32Array(256);
    for(let i=0; i<line.length; i++) hist[line[i]]++;
    const total = line.length;
    let sum = 0;
    for(let t=0; t<256; t++) sum += t * hist[t];
    let sumB = 0, wB = 0, best = 0, bestVar = -1;
    for(let t=0; t<256; t++){
      wB += hist[t];
      if(!wB) continue;
      const wF = total - wB;
      if(!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB, mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if(between > bestVar){ bestVar = between; best = t; }
    }
    return best;
  }
  function adaptiveBits(line, radius){
    const n = line.length, bits = new Uint8Array(n);
    const pref = new Int32Array(n + 1);
    for(let i=0; i<n; i++) pref[i + 1] = pref[i] + line[i];
    for(let i=0; i<n; i++){
      const a = Math.max(0, i - radius), b = Math.min(n - 1, i + radius);
      const mean = (pref[b + 1] - pref[a]) / (b - a + 1);
      bits[i] = line[i] < mean - 6 ? 1 : 0;
    }
    return bits;
  }
  /* 单条扫描线（一行像素或一列像素的灰度）尝试多种阈值解码 */
  function decodeEanFromLine(raw){
    const n = raw ? raw.length : 0;
    if(n < 67) return '';
    const line = smoothLine(raw);
    let min = 255, max = 0;
    for(let i=0; i<n; i++){
      const v = line[i];
      if(v < min) min = v;
      if(v > max) max = v;
    }
    if(max - min < 24) return '';
    const mid = (min + max) / 2;
    let ot = otsuThreshold(line);
    if(ot < min + (max - min) * 0.2 || ot > max - (max - min) * 0.2) ot = mid;
    const thresholds = [mid];
    if(Math.abs(ot - mid) > 4) thresholds.push(ot);
    for(let t=0; t<thresholds.length; t++){
      const th = thresholds[t];
      const bits = new Uint8Array(n);
      for(let i=0; i<n; i++) bits[i] = line[i] <= th ? 1 : 0;
      const code = decodeBits(bits);
      if(code) return code;
    }
    return decodeBits(adaptiveBits(line, 24));
  }
  /* 对整幅图像灰度扫描：横向/纵向多条扫描线，正反两个方向都尝试（覆盖横竖屏与 180° 颠倒） */
  function decodeBarcodeFromImageData(imgData){
    if(!imgData || !imgData.data) return '';
    const w = imgData.width | 0, h = imgData.height | 0, data = imgData.data;
    if(w < 32 || h < 32) return '';
    const gray = new Uint8Array(w * h);
    for(let i=0, p=0; i<gray.length; i++, p+=4){
      gray[i] = (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114 + 500) / 1000 | 0;
    }
    const fracs = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82];
    const lines = [];
    for(let f=0; f<fracs.length; f++){
      const y = Math.min(h - 1, Math.max(0, Math.round(h * fracs[f])));
      const row = new Uint8Array(w);
      for(let x=0; x<w; x++) row[x] = gray[y * w + x];
      lines.push(row);
      const x2 = Math.min(w - 1, Math.max(0, Math.round(w * fracs[f])));
      const col = new Uint8Array(h);
      for(let yy=0; yy<h; yy++) col[yy] = gray[yy * w + x2];
      lines.push(col);
    }
    for(let l=0; l<lines.length; l++){
      const line = lines[l];
      const fwd = decodeEanFromLine(line);
      if(fwd) return fwd;
      const rev = new Uint8Array(line.length);
      for(let i=0; i<line.length; i++) rev[i] = line[line.length - 1 - i];
      const back = decodeEanFromLine(rev);
      if(back) return back;
    }
    return '';
  }
  async function decodeBarcodeFromCanvas(cvs){
    if(!cvs || typeof cvs.getContext !== 'function') return '';
    /* 1) 浏览器原生 BarcodeDetector（部分 WebView/Chrome 支持） */
    if(typeof window.BarcodeDetector === 'function'){
      try{
        let det = null;
        try{ det = new window.BarcodeDetector({ formats:['ean_13','ean_8','upc_a','upc_e'] }); }
        catch(e){ det = new window.BarcodeDetector(); }
        const found = await det.detect(cvs);
        for(let i=0; i<(found ? found.length : 0); i++){
          const raw = String((found[i] && found[i].rawValue) || '').replace(/\D/g, '');
          if(isValidBarcode(raw)) return normalizeBarcode(raw);
        }
      }catch(e){ /* 原生不可用或格式不支持：继续用内置解码 */ }
    }
    /* 2) 内置纯 JS 解码 */
    try{
      const ctx = cvs.getContext('2d', { willReadFrequently: true });
      if(!ctx) return '';
      const img = ctx.getImageData(0, 0, cvs.width, cvs.height);
      return decodeBarcodeFromImageData(img) || '';
    }catch(e){ return ''; }
  }

  /* ---------------- 列表渲染 ---------------- */
  function drinkTypeLabel(d){ return d && d.type === 'homemade' ? '自制饮料' : '成品饮料'; }
  function drinkTotalKcal(d){
    const per = Number(d && d.per100 && d.per100.kcal) || 0;
    const ml = Number(d && d.volumeMl) || 0;
    return ml > 0 ? Math.round(per * ml / 100) : 0;
  }
  function setScanStatus(text, isWarn){
    const el = $('#drinkScanStatus');
    if(!el) return;
    if(!text){ el.hidden = true; el.textContent = ''; el.classList.remove('err'); return; }
    el.hidden = false;
    el.textContent = text;
    el.classList.toggle('err', !!isWarn);
  }
  function renderDrinkLibrary(){
    ensureDrinksState();
    const box = $('#drinkList');
    const countEl = $('#drinkCount');
    const total = state.drinks.length;
    const packaged = state.drinks.filter(d=>d.type !== 'homemade').length;
    if(countEl) countEl.textContent = total ? ('共 ' + total + ' 款 · 成品 ' + packaged + ' · 自制 ' + (total - packaged)) : '0 款';
    if(!box) return;
    if(!total){
      box.innerHTML = '<div class="empty" style="padding:18px 0;text-align:center">饮品库还是空的：输入条形码后点「条码添加」或「拍照识别」，也可以点「＋ 手动添加」。</div>';
      return;
    }
    const kw = drinkQuery.trim().toLowerCase();
    const list = state.drinks.slice().sort((a, b)=>(Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0)).filter(d=>{
      const type = d.type === 'homemade' ? 'homemade' : 'packaged';
      if(drinkFilter !== 'all' && type !== drinkFilter) return false;
      if(!kw) return true;
      return String(d.name || '').toLowerCase().includes(kw) || String(d.brand || '').toLowerCase().includes(kw) || String(d.barcode || '').includes(kw);
    });
    if(!list.length){
      box.innerHTML = '<div class="empty" style="padding:18px 0;text-align:center">没有匹配的饮品</div>';
      return;
    }
    const shown = list.slice(0, MAX_RENDER);
    box.innerHTML = shown.map(d=>{
      const p = d.per100 || {};
      const meta = [];
      if(d.brand) meta.push(escHtml(d.brand));
      if(d.barcode) meta.push('条码 ' + escHtml(d.barcode));
      if(Number(d.volumeMl) > 0) meta.push(Number(d.volumeMl) + ' ml');
      meta.push('整瓶约 ' + drinkTotalKcal(d) + ' kcal');
      const nut = '每100ml：' + (Number(p.kcal) || 0) + ' kcal · 蛋白 ' + (Number(p.protein) || 0) + ' g · 脂肪 ' + (Number(p.fat) || 0) + ' g · 碳水 ' + (Number(p.carbs) || 0) + ' g · 钠 ' + (Number(p.sodiumMg) || 0) + ' mg';
      const recipe = String(d.recipe || '');
      const note = String(d.note || '');
      return `<div class="body-row drink-row" data-drink-id="${escHtml(d.id)}" style="align-items:flex-start">
        <div style="flex:1;min-width:0">
          <b>${escHtml(d.name)}</b> <span class="tag">${drinkTypeLabel(d)}</span>
          <div class="memo-meta">${meta.join(' · ')}</div>
          <div class="memo-meta">${escHtml(nut)}</div>
          ${recipe ? `<div class="memo-meta" style="white-space:pre-wrap;word-break:break-word">配方：${escHtml(recipe.slice(0, 300))}${recipe.length > 300 ? '…' : ''}</div>` : ''}
          ${note ? `<div class="memo-meta" style="white-space:pre-wrap;word-break:break-word">备注：${escHtml(note.slice(0, 200))}${note.length > 200 ? '…' : ''}</div>` : ''}
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;flex:0 0 auto">
          <button class="mini" type="button" data-drink-edit="${escHtml(d.id)}">编辑</button>
          <button class="mini danger" type="button" data-drink-del="${escHtml(d.id)}">删除</button>
        </div>
      </div>`;
    }).join('') + (list.length > shown.length ? `<p class="hint" style="display:block;margin:8px 0 0">共 ${list.length} 条，仅显示最近 ${shown.length} 条，请用搜索缩小范围。</p>` : '');
  }

  /* ---------------- 添加 / 编辑 / 删除 ---------------- */
  function setEditorHint(text){
    const el = $('#drinkFHint');
    if(!el) return;
    if(!text){ el.hidden = true; el.textContent = ''; return; }
    el.hidden = false;
    el.textContent = text;
  }
  function setField(sel, value){
    const el = $(sel);
    if(el) el.value = value == null ? '' : String(value);
  }
  function fillEditorFromProduct(product){
    if(!product) return;
    const per = product.per100 || {};
    const nameEl = $('#drinkFName');
    if(nameEl && !String(nameEl.value || '').trim()) nameEl.value = String(product.name || '').slice(0, 60);
    const brandEl = $('#drinkFBrand');
    if(brandEl && !String(brandEl.value || '').trim()) brandEl.value = String(product.brand || '').slice(0, 60);
    const codeEl = $('#drinkFBarcode');
    if(codeEl && !String(codeEl.value || '').trim()) codeEl.value = String(product.code || '');
    const volEl = $('#drinkFVolume');
    if(volEl && !String(volEl.value || '').trim()){
      const ml = parseVolumeMl(product.quantity);
      if(ml) volEl.value = String(ml);
    }
    setField('#drinkFKcal', Math.round(Number(per.kcal) || 0));
    setField('#drinkFProtein', Number(per.protein) || 0);
    setField('#drinkFFat', Number(per.fat) || 0);
    setField('#drinkFCarbs', Number(per.carbs) || 0);
    setField('#drinkFSodium', Math.round(Number(per.sodiumMg) || 0));
    setEditorHint('已从 Open Food Facts 按条码填充：' + (product.name || '') + (product.brand ? ' · ' + product.brand : '') + (product.quantity ? ' · ' + product.quantity : '') + '。请核对包装规格与每 100ml 营养后保存。');
  }
  function saveDrinkEditor(){
    ensureDrinksState();
    const name = String(($('#drinkFName') && $('#drinkFName').value) || '').trim().slice(0, 60);
    if(!name){
      toast('请输入饮品名称');
      const el = $('#drinkFName'); if(el) el.focus();
      return;
    }
    const bcRaw = String(($('#drinkFBarcode') && $('#drinkFBarcode').value) || '').trim();
    const barcode = normalizeBarcode(bcRaw);
    if(barcode && !isValidBarcode(barcode)){
      toast('条形码需为 8-14 位数字（可留空）');
      const el = $('#drinkFBarcode'); if(el) el.focus();
      return;
    }
    const now = Date.now();
    const per100 = {
      kcal: clampNumber($('#drinkFKcal') && $('#drinkFKcal').value, 0, 9000, 0),
      protein: clampNumber($('#drinkFProtein') && $('#drinkFProtein').value, 0, 100, 1),
      fat: clampNumber($('#drinkFFat') && $('#drinkFFat').value, 0, 100, 1),
      carbs: clampNumber($('#drinkFCarbs') && $('#drinkFCarbs').value, 0, 100, 1),
      sodiumMg: clampNumber($('#drinkFSodium') && $('#drinkFSodium').value, 0, 200000, 0)
    };
    const idx = editingDrinkId ? state.drinks.findIndex(x=>x.id === editingDrinkId) : -1;
    const old = idx >= 0 ? state.drinks[idx] : null;
    const record = {
      id: old ? old.id : ('drink_' + uidSafe()),
      name,
      type: ($('#drinkFType') && $('#drinkFType').value) === 'homemade' ? 'homemade' : 'packaged',
      brand: String(($('#drinkFBrand') && $('#drinkFBrand').value) || '').trim().slice(0, 60),
      barcode,
      volumeMl: clampNumber($('#drinkFVolume') && $('#drinkFVolume').value, 0, 5000, 0),
      per100,
      recipe: String(($('#drinkFRecipe') && $('#drinkFRecipe').value) || '').trim().slice(0, 2000),
      note: String(($('#drinkFNote') && $('#drinkFNote').value) || '').trim().slice(0, 500),
      createdAt: old && old.createdAt ? old.createdAt : now,
      updatedAt: now,
      syncAt: old && old.syncAt ? old.syncAt : 0,
      syncDevice: old && old.syncDevice ? old.syncDevice : ''
    };
    if(old) state.drinks[idx] = record; else state.drinks.push(record);
    if(state.drinks.length > MAX_DRINKS) state.drinks = state.drinks.slice(-MAX_DRINKS);
    persistDrinks();
    editingDrinkId = '';
    closeModal();
    renderDrinkLibrary();
    toast(old ? '已更新饮品：' + name : '已添加到饮品库：' + name);
  }
  async function deleteDrink(id){
    ensureDrinksState();
    const d = state.drinks.find(x=>x.id === id);
    if(!d) return false;
    let ok = true;
    try{ ok = await confirmDanger('删除饮品', '确定从饮品库删除「' + d.name + '」？删除后会立即保存。', '删除'); }
    catch(e){ ok = false; }
    if(!ok) return false;
    state.drinks = state.drinks.filter(x=>x.id !== id);
    persistDrinks();
    renderDrinkLibrary();
    toast('已删除饮品：' + d.name);
    return true;
  }
  function openDrinkEditor(opts){
    ensureDrinksState();
    opts = opts || {};
    const id = String(opts.id || '');
    const existing = id ? state.drinks.find(x=>x.id === id) : null;
    if(opts.id && !existing){ toast('饮品不存在或已删除'); return; }
    const draft = opts.draft || existing || {};
    editingDrinkId = existing ? existing.id : '';
    const per = draft.per100 || {};
    const val = v=> (v == null ? '' : String(v));
    /* 条码查询草稿只有 quantity（如 330ml / 1.5L）时折算成规格 ml 预填 */
    const volumePrefill = draft.volumeMl ? draft.volumeMl : parseVolumeMl(draft.quantity);
    const hint = opts.hint || (existing ? '' : '带 * 为必填；条形码、规格与营养信息可按包装填写或留空。');
    openModal(`<h3>${existing ? '编辑饮品' : '添加饮品'}</h3>
      <div class="backup-info" id="drinkFHint" ${hint ? '' : 'hidden'} style="margin:0 0 10px">${escHtml(hint)}</div>
      <label>饮品名称 *<input type="text" id="drinkFName" maxlength="60" autocomplete="off" placeholder="如 无糖乌龙茶 / 柠檬气泡水" value="${escHtml(val(draft.name))}"></label>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin:0 0 10px">
        <label style="flex:1;min-width:130px">类型<select id="drinkFType">
          <option value="packaged" ${draft.type === 'homemade' ? '' : 'selected'}>成品饮料</option>
          <option value="homemade" ${draft.type === 'homemade' ? 'selected' : ''}>自制饮料</option>
        </select></label>
        <label style="flex:1;min-width:130px">品牌（可选）<input type="text" id="drinkFBrand" maxlength="60" autocomplete="off" placeholder="如 农夫山泉" value="${escHtml(val(draft.brand))}"></label>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin:0 0 10px;align-items:flex-end">
        <label style="flex:1;min-width:110px">规格 ml（可选）<input type="number" id="drinkFVolume" min="0" max="5000" step="10" inputmode="numeric" placeholder="如 330 / 500" value="${volumePrefill ? escHtml(val(volumePrefill)) : ''}"></label>
        <label style="flex:2;min-width:160px">条形码（8-14 位，可选）<input type="text" id="drinkFBarcode" maxlength="14" inputmode="numeric" autocomplete="off" placeholder="如 6901234567892" value="${escHtml(val(draft.barcode))}"></label>
        <button class="btn sm" id="drinkFLookup" type="button">查条码填充</button>
      </div>
      <div class="lbl">每 100ml 营养（可选，按包装营养成分表填写）</div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin:4px 0 10px">
        <label style="flex:1;min-width:96px">热量 kcal<input type="number" id="drinkFKcal" min="0" max="9000" step="1" inputmode="numeric" placeholder="0" value="${escHtml(val(per.kcal))}"></label>
        <label style="flex:1;min-width:96px">蛋白质 g<input type="number" id="drinkFProtein" min="0" max="100" step="0.1" inputmode="decimal" placeholder="0" value="${escHtml(val(per.protein))}"></label>
        <label style="flex:1;min-width:96px">脂肪 g<input type="number" id="drinkFFat" min="0" max="100" step="0.1" inputmode="decimal" placeholder="0" value="${escHtml(val(per.fat))}"></label>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin:0 0 10px">
        <label style="flex:1;min-width:96px">碳水 g<input type="number" id="drinkFCarbs" min="0" max="100" step="0.1" inputmode="decimal" placeholder="0" value="${escHtml(val(per.carbs))}"></label>
        <label style="flex:1;min-width:96px">钠 mg<input type="number" id="drinkFSodium" min="0" max="200000" step="1" inputmode="numeric" placeholder="0" value="${escHtml(val(per.sodiumMg))}"></label>
      </div>
      <label>配方 / 做法（自制饮料填写配料、比例、步骤；成品可留空）<textarea id="drinkFRecipe" rows="3" maxlength="2000" placeholder="如 柠檬 1 个榨汁 + 气泡水 300ml + 蜂蜜 10g，加冰摇匀">${escHtml(val(draft.recipe))}</textarea></label>
      <label>备注（可选）<input type="text" id="drinkFNote" maxlength="500" autocomplete="off" placeholder="如 常买 / 咖啡因含量 / 购买渠道" value="${escHtml(val(draft.note))}"></label>
      <div class="actions">
        <button class="btn" onclick="closeModal()" type="button">取消</button>
        <button class="btn primary" id="drinkFSave" type="button">保存饮品</button>
      </div>`);
    const saveBtn = $('#drinkFSave');
    if(saveBtn) saveBtn.onclick = saveDrinkEditor;
    const nameInput = $('#drinkFName');
    if(nameInput){ setTimeout(()=>{ try{ nameInput.focus(); }catch(e){} }, 60); }
    const lookupBtn = $('#drinkFLookup');
    if(lookupBtn) lookupBtn.onclick = async ()=>{
      const code = normalizeBarcode($('#drinkFBarcode') && $('#drinkFBarcode').value);
      if(!isValidBarcode(code)){ toast('请输入 8-14 位条形码'); return; }
      const oldText = lookupBtn.textContent;
      lookupBtn.disabled = true; lookupBtn.textContent = '查询中…';
      try{
        const product = await lookupBarcode(code);
        if(product) fillEditorFromProduct(product);
        else setEditorHint('Open Food Facts 未收录条码 ' + code + '：请手动补全名称与营养信息后保存。');
      }catch(e){
        setEditorHint('条码查询失败（' + ((e && e.message) || e || '网络错误') + '）：可手动填写后保存。');
      }finally{
        lookupBtn.disabled = false;
        lookupBtn.textContent = oldText || '查条码填充';
      }
    };
    const bcInput = $('#drinkFBarcode');
    if(bcInput) bcInput.onkeydown = e=>{ if(e.key === 'Enter'){ e.preventDefault(); if(lookupBtn) lookupBtn.click(); } };
  }

  /* ---------------- 条码查询 / 拍照识别 ---------------- */
  async function lookupBarcode(raw){
    const code = normalizeBarcode(raw);
    if(!isValidBarcode(code)) throw new Error('请输入 8-14 位条形码');
    if(typeof window.lookupBarcodeProduct !== 'function') throw new Error('条码查询服务未加载');
    return await window.lookupBarcodeProduct(code);
  }
  async function addByBarcode(raw){
    const code = normalizeBarcode(raw);
    if(!isValidBarcode(code)){
      toast('请输入 8-14 位条形码');
      return { ok:false, reason:'invalid' };
    }
    ensureDrinksState();
    const existing = state.drinks.find(d=>normalizeBarcode(d.barcode) === code);
    if(existing){
      setScanStatus('条形码 ' + code + ' 已在饮品库中：' + existing.name + '，已打开编辑。', false);
      openDrinkEditor({ id: existing.id, hint: '该条形码已在饮品库中，可直接修改后保存。' });
      return { ok:true, existing:true, id: existing.id };
    }
    const btn = $('#drinkBarcodeAdd');
    const oldText = btn ? btn.textContent : '';
    if(btn){ btn.disabled = true; btn.textContent = '查询中…'; }
    let product = null, hint = '';
    setScanStatus('正在查询条形码 ' + code + ' …', false);
    try{
      product = await lookupBarcode(code);
      if(product){
        hint = '已从 Open Food Facts 按条形码 ' + code + ' 查询到「' + product.name + '」，已预填，请核对规格与营养后保存。';
      }else{
        hint = 'Open Food Facts 未收录条码 ' + code + '：已预填条形码，请手动补全名称与营养信息后保存。';
      }
    }catch(e){
      hint = '条码查询失败（' + ((e && e.message) || e || '网络错误') + '）：已预填条形码，可直接手动填写后保存。';
    }finally{
      if(btn){ btn.disabled = false; btn.textContent = oldText || '条码添加'; }
    }
    setScanStatus(hint, !product);
    const draft = Object.assign({ barcode: code, type: 'packaged' }, product || {});
    draft.barcode = code;
    openDrinkEditor({ draft, hint });
    return { ok: !!product, notFound: !product, code };
  }
  async function scanDrinkBarcodeFile(file){
    if(!file) return '';
    setScanStatus('正在识别条形码图片…', false);
    let code = '';
    try{
      const dataUrl = await new Promise((resolve, reject)=>{
        const fr = new FileReader();
        fr.onload = ()=>resolve(String(fr.result || ''));
        fr.onerror = ()=>reject(new Error('读取图片失败'));
        fr.readAsDataURL(file);
      });
      const img = await new Promise((resolve, reject)=>{
        const im = new Image();
        im.onload = ()=>resolve(im);
        im.onerror = ()=>reject(new Error('图片无法解码'));
        im.src = dataUrl;
      });
      const w0 = img.naturalWidth || img.width || 1, h0 = img.naturalHeight || img.height || 1;
      const scale = Math.min(1, 1400 / Math.max(w0, h0));
      const cvs = document.createElement('canvas');
      cvs.width = Math.max(1, Math.round(w0 * scale));
      cvs.height = Math.max(1, Math.round(h0 * scale));
      const ctx = cvs.getContext('2d');
      ctx.drawImage(img, 0, 0, cvs.width, cvs.height);
      code = await decodeBarcodeFromCanvas(cvs);
    }catch(e){
      setScanStatus('图片识别失败：' + ((e && e.message) || e || '未知错误') + '。请手动输入条码后点「条码添加」，或直接手动添加。', true);
      toast('图片识别失败，请手动输入条码');
      return '';
    }
    if(!code){
      setScanStatus('未从图片中识别出条形码：请让条形码清晰、竖直并尽量占满画面中部后再试；也可以直接手动输入条码后点「条码添加」。', true);
      toast('未识别到条形码，请手动输入');
      return '';
    }
    const input = $('#drinkBarcode');
    if(input) input.value = code;
    setScanStatus('已识别条形码：' + code + '，正在查询商品信息…', false);
    await addByBarcode(code);
    return code;
  }

  /* ---------------- 事件绑定 ---------------- */
  function bindDrinkEvents(){
    const bcAdd = $('#drinkBarcodeAdd');
    if(bcAdd) bcAdd.onclick = ()=> addByBarcode($('#drinkBarcode') && $('#drinkBarcode').value);
    const bcInput = $('#drinkBarcode');
    if(bcInput) bcInput.onkeydown = e=>{ if(e.key === 'Enter'){ e.preventDefault(); addByBarcode(bcInput.value); } };
    const scanBtn = $('#drinkScanPicBtn'), scanFile = $('#drinkScanFile');
    if(scanBtn && scanFile) scanBtn.onclick = ()=>{ try{ scanFile.click(); }catch(e){} };
    if(scanFile) scanFile.onchange = ()=>{
      const file = scanFile.files && scanFile.files[0];
      try{ scanFile.value = ''; }catch(e){}
      if(file) scanDrinkBarcodeFile(file);
    };
    const manualBtn = $('#drinkManualAdd');
    if(manualBtn) manualBtn.onclick = ()=> openDrinkEditor({});
    const search = $('#drinkSearch');
    if(search) search.oninput = ()=>{ drinkQuery = search.value || ''; renderDrinkLibrary(); };
    const chips = $('#drinkFilterChips');
    if(chips) chips.addEventListener('click', e=>{
      const btn = e.target && e.target.closest ? e.target.closest('[data-drink-filter]') : null;
      if(!btn) return;
      drinkFilter = ['all','packaged','homemade'].indexOf(btn.dataset.drinkFilter) >= 0 ? btn.dataset.drinkFilter : 'all';
      chips.querySelectorAll('[data-drink-filter]').forEach(b=>{
        const on = b === btn;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      renderDrinkLibrary();
    });
    const list = $('#drinkList');
    if(list) list.addEventListener('click', e=>{
      const target = e.target && e.target.closest ? e.target.closest('button') : null;
      if(!target) return;
      if(target.dataset.drinkEdit){ openDrinkEditor({ id: target.dataset.drinkEdit }); return; }
      if(target.dataset.drinkDel){ deleteDrink(target.dataset.drinkDel); }
    });
  }

  window.MenuDrinks = {
    version: VERSION,
    ensureDrinksState: ensureDrinksState,
    renderDrinkLibrary: renderDrinkLibrary,
    openDrinkEditor: openDrinkEditor,
    addByBarcode: addByBarcode,
    lookupBarcode: lookupBarcode,
    deleteDrink: deleteDrink,
    scanDrinkBarcodeFile: scanDrinkBarcodeFile,
    normalizeBarcode: normalizeBarcode,
    isValidBarcode: isValidBarcode,
    validateBarcodeChecksum: validateBarcodeChecksum,
    parseVolumeMl: parseVolumeMl,
    decodeBarcodeFromCanvas: decodeBarcodeFromCanvas,
    decodeBarcodeFromImageData: decodeBarcodeFromImageData,
    decodeEanFromLine: decodeEanFromLine
  };

  if(typeof document !== 'undefined'){
    bindDrinkEvents();
    try{ renderDrinkLibrary(); }catch(e){ /* ignore */ }
  }
})();