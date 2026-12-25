/* Menu App v3.147 — 饮品库（菜品子选项）模块
   入口：菜品页顶部子选项「饮品库」→ #drinkLibraryCard（subpanel-card）。
   能力：① 输入 8-14 位条形码、拍照/选图识别，或按名称搜索成品饮料（Open Food Facts，window.lookupBarcodeProduct /
   window.searchDrinkProducts，需启用「食材营养查询」API）预填名称、品牌、规格、图片、每 100ml 营养（含糖）；
   ② 手动添加/编辑/删除饮品，区分「成品饮料」(packaged) 与「自制饮料」(homemade，可记录配方/做法)；
   ③ 「喝一杯」记录饮品摄入到 state.drinkLog（统计页汇总今日/近 7 天热量与糖分）；「加入购物清单」写入 state.shop.custom；
   「导出 JSON」导出饮品库；三餐页「搭配饮品」按时段推荐；
   ④ 数据保存在 state.drinks / state.drinkLog，随完整备份、局域网/WebDAV 同步与恢复一起保存（save('drinks')）。
   图片识别顺序：Android 原生 ZXing（AndroidBridge.scanBarcodeBase64，离线，支持 EAN/UPC/QR/CODE_128/ITF 等）→
   浏览器 BarcodeDetector（若存在）→ 内置纯 JS EAN 解码；识别失败一律回退手动输入。
   多语言：T(zh) 读取 app-core 的 EN 基础字典（非中文界面返回英文，缺省回退中文）。 */
(function(){
  'use strict';
  const VERSION = '3.160';
  const MAX_DRINKS = 2000;
  const MAX_LOG = 3000;
  const MAX_RENDER = 300;
  const $ = (sel, root)=> (root || document).querySelector(sel);
  const escHtml = (v)=> String(v == null ? '' : v).replace(/[&<>"']/g, c=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const uidSafe = ()=> (typeof uid === 'function' ? uid() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2,7));

  /* ---------------- i18n：非中文界面查 EN 基础字典 ---------------- */
  function isZhLang(){
    try{ return !(typeof appCfg !== 'undefined' && appCfg && appCfg.lang && appCfg.lang !== 'zh-CN'); }catch(e){ return true; }
  }
  function T(zh){
    if(isZhLang()) return zh;
    try{
      const lang = (typeof appCfg !== 'undefined' && appCfg && appCfg.lang) || 'en';
      const dict = (typeof LANG_DICTS !== 'undefined' && LANG_DICTS[lang]) || null;
      if(dict && typeof dict[zh] === 'string') return dict[zh];
      if(typeof EN !== 'undefined' && EN && typeof EN[zh] === 'string') return EN[zh];
    }catch(e){ /* 回退中文 */ }
    return zh;
  }
  function fmt(tpl, vars){
    return String(tpl).replace(/\{(\w+)\}/g, (m, k)=> (vars && vars[k] != null ? String(vars[k]) : ''));
  }
  function TF(zh, vars){ return fmt(T(zh), vars); }

  let drinkFilter = 'all';
  let drinkQuery = '';
  let editingDrinkId = '';
  let drinkSearchResults = [];
  let lastSearchQuery = '';
  let scanFailCount = 0;
  let planDrinkIndex = 0;
  let currentPlanDrinkId = '';

  function persistDrinks(){
    try{ if(typeof window.save === 'function') window.save('drinks'); }catch(e){ /* 忽略持久化队列异常 */ }
  }

  /* ---------------- 状态 ---------------- */
  function normalizePer100(per){
    const p = (per && typeof per === 'object') ? per : {};
    return {
      kcal: Number(p.kcal) || 0,
      protein: Number(p.protein) || 0,
      fat: Number(p.fat) || 0,
      carbs: Number(p.carbs) || 0,
      sugar: Number(p.sugar) || 0,
      sodiumMg: Number(p.sodiumMg) || 0
    };
  }
  function ensureDrinksState(){
    if(!Array.isArray(state.drinks)) state.drinks = [];
    state.drinks = state.drinks.filter(d=>d && typeof d === 'object' && d.id && d.name);
    state.drinks.forEach(d=>{
      d.per100 = normalizePer100(d.per100);
      if(typeof d.imageUrl !== 'string') d.imageUrl = '';
    });
    if(!Array.isArray(state.drinkLog)) state.drinkLog = [];
    state.drinkLog = state.drinkLog.filter(x=>x && typeof x === 'object' && x.id);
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
    const T4 = len4[0] + len4[1] + len4[2] + len4[3];
    if(T4 <= 0) return { digit:-1, err:9 };
    let best = -1, bestErr = 9;
    for(let d=0; d<10; d++){
      const p = table[d];
      let err = 0;
      for(let k=0; k<4; k++) err += Math.abs(len4[k] - p[k] * T4 / 7);
      err /= T4;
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

  /* ---------------- 多引擎识别（原生 ZXing → BarcodeDetector → 内置纯 JS） ---------------- */
  function finalizeDetected(rawValue, format, engine){
    const raw = String(rawValue == null ? '' : rawValue).trim();
    if(!raw) return null;
    const digits = raw.replace(/\D/g, '');
    if(isValidBarcode(digits)) return { code: normalizeBarcode(digits), raw, format: format || '', engine: engine || '', unusable: false };
    /* 二维码/条码里常是带数字的网址或文本：尝试提取 8-14 位连续数字（如 ?barcode=6901234567892） */
    const m = raw.match(/\d{8,14}/);
    if(m && isValidBarcode(m[0])) return { code: normalizeBarcode(m[0]), raw, format: format || '', engine: engine || '', unusable: false };
    return { code: '', raw, format: format || '', engine: engine || '', unusable: true };
  }
  function detectWithNative(cvs, jpegDataUrl){
    try{
      const bridge = window.AndroidBridge;
      if(!bridge || typeof bridge.scanBarcodeBase64 !== 'function') return null;
      let b64 = String(jpegDataUrl || '');
      if(!b64 && cvs && typeof cvs.toDataURL === 'function'){
        try{ b64 = cvs.toDataURL('image/jpeg', 0.85); }catch(e){ /* 无法导出 JPEG 时放弃原生通道 */ }
      }
      if(!b64) return null;
      const raw = String(bridge.scanBarcodeBase64(b64) || '');
      let res = null;
      try{ res = JSON.parse(raw); }catch(e){ res = null; }
      if(!res || typeof res !== 'object') return null;
      if(res.code) return { code: String(res.code), format: String(res.format || ''), engine: 'zxing-native', error: '' };
      return { code: '', format: '', engine: 'zxing-native', error: String(res.error || 'not_found') };
    }catch(e){
      return { code: '', format: '', engine: 'zxing-native', error: 'exception' };
    }
  }
  async function detectWithBarcodeDetector(cvs){
    if(typeof window.BarcodeDetector !== 'function') return null;
    let det = null;
    try{ det = new window.BarcodeDetector({ formats:['ean_13','ean_8','upc_a','upc_e','qr_code','code_128','itf'] }); }
    catch(e){
      try{ det = new window.BarcodeDetector(); }catch(e2){ return null; }
    }
    try{
      const found = await det.detect(cvs);
      if(!found || !found.length) return { code: '', format: '', engine: 'barcode-detector', error: 'not_found' };
      for(let i=0;i<found.length;i++){
        const f = found[i] || {};
        const hit = finalizeDetected(f.rawValue, f.format || '', 'barcode-detector');
        if(hit && hit.code) return hit;
        if(hit && hit.unusable && i === found.length - 1) return hit;
      }
      return { code: '', format: '', engine: 'barcode-detector', error: 'not_found' };
    }catch(e){ return { code: '', format: '', engine: 'barcode-detector', error: 'exception' }; }
  }
  /* 返回 { code, raw, format, engine, unusable } 或 null；code 为规范化后的 8-14 位商品条码 */
  async function detectBarcodeFromCanvas(cvs, jpegDataUrl){
    if(!cvs || typeof cvs.getContext !== 'function') return null;
    /* 1) Android 原生 ZXing（离线，支持 QR / CODE_128 / ITF 等更多码制） */
    const native = detectWithNative(cvs, jpegDataUrl);
    if(native && native.code){
      const hit = finalizeDetected(native.code, native.format, 'zxing-native');
      if(hit) return hit;
    }
    /* 2) 浏览器原生 BarcodeDetector */
    const bd = await detectWithBarcodeDetector(cvs);
    if(bd && bd.code) return bd;
    if(bd && bd.unusable) return bd;
    /* 3) 内置纯 JS EAN 解码（EAN-13 / EAN-8 / UPC-A） */
    try{
      const ctx = cvs.getContext('2d', { willReadFrequently: true });
      if(!ctx) return null;
      const img = ctx.getImageData(0, 0, cvs.width, cvs.height);
      const code = decodeBarcodeFromImageData(img) || '';
      if(code) return { code: normalizeBarcode(code), raw: code, format: code.length === 8 ? 'EAN_8' : 'EAN_13', engine: 'js-ean', unusable: false };
    }catch(e){ /* 像素读取失败：按未识别处理 */ }
    return null;
  }
  async function decodeBarcodeFromCanvas(cvs){
    const hit = await detectBarcodeFromCanvas(cvs, '');
    if(!hit || hit.unusable) return '';
    return hit.code || '';
  }

  /* ---------------- 列表渲染 ---------------- */
  function drinkTypeLabel(d){ return d && d.type === 'homemade' ? T('自制饮料') : T('成品饮料'); }
  function drinkTotalKcal(d){
    const per = Number(d && d.per100 && d.per100.kcal) || 0;
    const ml = Number(d && d.volumeMl) || 0;
    return ml > 0 ? Math.round(per * ml / 100) : 0;
  }
  function drinkTotalSugar(d){
    const per = Number(d && d.per100 && d.per100.sugar) || 0;
    const ml = Number(d && d.volumeMl) || 0;
    return ml > 0 ? Math.round(per * ml / 100 * 10) / 10 : 0;
  }
  function nutText(per){
    const p = normalizePer100(per);
    if(p.sugar > 0){
      return TF('每100ml：{kcal} kcal · 蛋白 {protein} g · 脂肪 {fat} g · 碳水 {carbs} g · 糖 {sugar} g · 钠 {sodium} mg',
        { kcal:p.kcal, protein:p.protein, fat:p.fat, carbs:p.carbs, sugar:p.sugar, sodium:p.sodiumMg });
    }
    return TF('每100ml：{kcal} kcal · 蛋白 {protein} g · 脂肪 {fat} g · 碳水 {carbs} g · 钠 {sodium} mg',
      { kcal:p.kcal, protein:p.protein, fat:p.fat, carbs:p.carbs, sodium:p.sodiumMg });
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
    if(countEl) countEl.textContent = total ? TF('共 {n} 款 · 成品 {p} · 自制 {h}', { n:total, p:packaged, h:total - packaged }) : T('0 款');
    if(!box) return;
    if(!total){
      box.innerHTML = '<div class="empty" style="padding:18px 0;text-align:center">' + escHtml(T('饮品库还是空的：输入条形码后点「条码添加」或「拍照识别」，也可以点「＋ 手动添加」。')) + '</div>';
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
      box.innerHTML = '<div class="empty" style="padding:18px 0;text-align:center">' + escHtml(T('没有匹配的饮品')) + '</div>';
      return;
    }
    const shown = list.slice(0, MAX_RENDER);
    box.innerHTML = shown.map(d=>{
      const p = normalizePer100(d.per100);
      const meta = [];
      if(d.brand) meta.push(escHtml(d.brand));
      if(d.barcode) meta.push(escHtml(TF('条码 {code}', { code: d.barcode })));
      if(Number(d.volumeMl) > 0) meta.push(Number(d.volumeMl) + ' ml');
      const sugarTotal = drinkTotalSugar(d);
      meta.push(sugarTotal > 0 ? TF('整瓶约 {n} kcal', { n: drinkTotalKcal(d) }) + ' · ' + TF('糖 {sugar} g', { sugar: sugarTotal }) : TF('整瓶约 {n} kcal', { n: drinkTotalKcal(d) }));
      const recipe = String(d.recipe || '');
      const note = String(d.note || '');
      const img = /^https?:\/\//i.test(String(d.imageUrl || '')) ? `<img src="${escHtml(d.imageUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.hidden=true" style="width:46px;height:46px;object-fit:cover;border-radius:8px;flex:0 0 auto;background:#eee">` : '';
      return `<div class="body-row drink-row" role="listitem" data-drink-id="${escHtml(d.id)}" style="align-items:flex-start">
        ${img}
        <div style="flex:1;min-width:0">
          <b>${escHtml(d.name)}</b> <span class="tag">${escHtml(drinkTypeLabel(d))}</span>
          <div class="memo-meta">${meta.join(' · ')}</div>
          <div class="memo-meta">${escHtml(nutText(p))}</div>
          ${recipe ? `<div class="memo-meta" style="white-space:pre-wrap;word-break:break-word">${escHtml(TF('配方：{r}', { r: recipe.slice(0, 300) + (recipe.length > 300 ? '…' : '') }))}</div>` : ''}
          ${note ? `<div class="memo-meta" style="white-space:pre-wrap;word-break:break-word">${escHtml(TF('备注：{n}', { n: note.slice(0, 200) + (note.length > 200 ? '…' : '') }))}</div>` : ''}
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;flex:0 0 auto">
          <button class="mini primary" type="button" data-drink-log="${escHtml(d.id)}" aria-label="${escHtml(TF('记录喝一杯 {name}', { name: d.name }))}">${escHtml(T('喝一杯'))}</button>
          <button class="mini" type="button" data-drink-shop="${escHtml(d.id)}" aria-label="${escHtml(TF('把 {name} 加入购物清单', { name: d.name }))}">${escHtml(T('加入购物清单'))}</button>
          <button class="mini" type="button" data-drink-edit="${escHtml(d.id)}" aria-label="${escHtml(TF('编辑 {name}', { name: d.name }))}">${escHtml(T('编辑'))}</button>
          <button class="mini danger" type="button" data-drink-del="${escHtml(d.id)}" aria-label="${escHtml(TF('删除 {name}', { name: d.name }))}">${escHtml(T('删除'))}</button>
        </div>
      </div>`;
    }).join('') + (list.length > shown.length ? `<p class="hint" style="display:block;margin:8px 0 0">${escHtml(TF('共 {n} 条，仅显示最近 {m} 条，请用搜索缩小范围。', { n: list.length, m: shown.length }))}</p>` : '');
    if(!box.children.length) box.setAttribute('aria-unused', '1'); else box.removeAttribute('aria-unused');
  }

  /* ---------------- 按名称搜索成品饮料（Open Food Facts） ---------------- */
  function renderDrinkSearchResults(query){
    const box = $('#drinkSearchResults');
    if(!box) return;
    if(!drinkSearchResults.length){ box.innerHTML = ''; return; }
    box.innerHTML = drinkSearchResults.map((p, i)=>{
      const nut = normalizePer100(p.per100);
      const meta = [];
      if(p.brand) meta.push(escHtml(p.brand));
      if(p.code) meta.push(escHtml(TF('条码 {code}', { code: p.code })));
      if(p.quantity) meta.push(escHtml(p.quantity));
      meta.push(escHtml(TF('每100ml：{kcal} kcal · 蛋白 {protein} g · 脂肪 {fat} g · 碳水 {carbs} g · 糖 {sugar} g · 钠 {sodium} mg', { kcal:nut.kcal, protein:nut.protein, fat:nut.fat, carbs:nut.carbs, sugar:nut.sugar, sodium:nut.sodiumMg })));
      const img = /^https?:\/\//i.test(String(p.imageUrl || '')) ? `<img src="${escHtml(p.imageUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.hidden=true" style="width:40px;height:40px;object-fit:cover;border-radius:8px;flex:0 0 auto;background:#eee">` : '';
      return `<div class="body-row drink-result" data-drink-result="${i}">
        ${img}
        <div style="flex:1;min-width:0">
          <b>${escHtml(p.name)}</b>
          <div class="memo-meta">${meta.join(' · ')}</div>
          <div class="memo-meta">${escHtml(T('来源：Open Food Facts'))}</div>
        </div>
        <button class="mini primary" type="button" data-drink-use="${i}" aria-label="${escHtml(TF('填入 {name}', { name: p.name }))}">${escHtml(T('填入'))}</button>
      </div>`;
    }).join('');
  }
  async function searchDrinksByName(){
    const q = String(($('#drinkNameQuery') && $('#drinkNameQuery').value) || '').trim();
    if(!q){
      toast(T('请输入要搜索的饮品名称'));
      return { ok:false, reason:'empty' };
    }
    if(typeof window.searchDrinkProducts !== 'function'){
      toast(T('搜索服务未加载'));
      return { ok:false, reason:'unavailable' };
    }
    const btn = $('#drinkNameSearchBtn');
    const oldText = btn ? btn.textContent : '';
    if(btn){ btn.disabled = true; btn.textContent = T('搜索中…'); }
    setScanStatus(T('正在搜索 Open Food Facts…'), false);
    lastSearchQuery = q;
    try{
      const list = await window.searchDrinkProducts(q);
      drinkSearchResults = Array.isArray(list) ? list : [];
      renderDrinkSearchResults(q);
      if(!drinkSearchResults.length){
        setScanStatus(TF('未找到「{q}」相关的成品饮料，可换个关键词或手动添加。', { q }), true);
      }else{
        setScanStatus(TF('已找到 {n} 款成品饮料，点「填入」打开预填编辑器。', { n: drinkSearchResults.length }), false);
      }
      return { ok:true, count: drinkSearchResults.length };
    }catch(e){
      drinkSearchResults = [];
      renderDrinkSearchResults(q);
      const msg = (e && e.message) || String(e || '网络错误');
      setScanStatus(TF('搜索失败：{err}', { err: msg }), true);
      return { ok:false, reason:'error', error: msg };
    }finally{
      if(btn){ btn.disabled = false; btn.textContent = oldText || T('搜成品饮料'); }
    }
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
    const per = normalizePer100(product.per100);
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
    const imgEl = $('#drinkFImage');
    if(imgEl && !String(imgEl.value || '').trim() && /^https?:\/\//i.test(String(product.imageUrl || ''))) imgEl.value = String(product.imageUrl);
    setField('#drinkFKcal', Math.round(per.kcal));
    setField('#drinkFProtein', per.protein);
    setField('#drinkFFat', per.fat);
    setField('#drinkFCarbs', per.carbs);
    setField('#drinkFSugar', per.sugar);
    setField('#drinkFSodium', Math.round(per.sodiumMg));
    const info = (product.name || '') + (product.brand ? ' · ' + product.brand : '') + (product.quantity ? ' · ' + product.quantity : '') + (product.per100Basis === '100g' ? ' · ' + T('营养为每 100g 数据（包装未提供每 100ml）') : '');
    setEditorHint(TF('已从 Open Food Facts 填充：{info}。请核对包装规格与每 100ml 营养后保存。', { info }));
  }
  function saveDrinkEditor(){
    ensureDrinksState();
    const name = String(($('#drinkFName') && $('#drinkFName').value) || '').trim().slice(0, 60);
    if(!name){
      toast(T('请输入饮品名称'));
      const el = $('#drinkFName'); if(el) el.focus();
      return;
    }
    const bcRaw = String(($('#drinkFBarcode') && $('#drinkFBarcode').value) || '').trim();
    const barcode = normalizeBarcode(bcRaw);
    if(barcode && !isValidBarcode(barcode)){
      toast(T('条形码需为 8-14 位数字（可留空）'));
      const el = $('#drinkFBarcode'); if(el) el.focus();
      return;
    }
    const imageRaw = String(($('#drinkFImage') && $('#drinkFImage').value) || '').trim();
    if(imageRaw && !/^https?:\/\/[^\s]+$/i.test(imageRaw)){
      toast(T('封面图片 URL 需以 http(s):// 开头（可留空）'));
      const el = $('#drinkFImage'); if(el) el.focus();
      return;
    }
    const now = Date.now();
    const per100 = {
      kcal: clampNumber($('#drinkFKcal') && $('#drinkFKcal').value, 0, 9000, 0),
      protein: clampNumber($('#drinkFProtein') && $('#drinkFProtein').value, 0, 100, 1),
      fat: clampNumber($('#drinkFFat') && $('#drinkFFat').value, 0, 100, 1),
      carbs: clampNumber($('#drinkFCarbs') && $('#drinkFCarbs').value, 0, 100, 1),
      sugar: clampNumber($('#drinkFSugar') && $('#drinkFSugar').value, 0, 100, 1),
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
      imageUrl: imageRaw.slice(0, 500),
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
    renderDrinkIntakeSummary();
    renderPlanDrinkSuggestion();
    toast(old ? TF('已更新饮品：{name}', { name }) : TF('已添加到饮品库：{name}', { name }));
  }
  async function deleteDrink(id){
    ensureDrinksState();
    const d = state.drinks.find(x=>x.id === id);
    if(!d) return false;
    let ok = true;
    try{ ok = await window.confirmDanger(T('删除饮品'), TF('确定从饮品库删除「{name}」？删除后会立即保存。', { name: d.name }), T('删除')); }
    catch(e){ ok = false; }
    if(!ok) return false;
    state.drinks = state.drinks.filter(x=>x.id !== id);
    persistDrinks();
    renderDrinkLibrary();
    renderPlanDrinkSuggestion();
    toast(TF('已删除饮品：{name}', { name: d.name }));
    return true;
  }
  function openDrinkEditor(opts){
    ensureDrinksState();
    opts = opts || {};
    const id = String(opts.id || '');
    const existing = id ? state.drinks.find(x=>x.id === id) : null;
    if(opts.id && !existing){ toast(T('饮品不存在或已删除')); return; }
    const draft = opts.draft || existing || {};
    editingDrinkId = existing ? existing.id : '';
    const per = normalizePer100(draft.per100);
    const val = v=> (v == null ? '' : String(v));
    /* 条码查询/名称搜索草稿只有 quantity（如 330ml / 1.5L）时折算成规格 ml 预填 */
    const volumePrefill = draft.volumeMl ? draft.volumeMl : parseVolumeMl(draft.quantity);
    const hint = opts.hint || (existing ? '' : T('带 * 为必填；条形码、规格与营养信息可按包装填写或留空。'));
    window.openModal(`<h3>${existing ? escHtml(T('编辑饮品')) : escHtml(T('添加饮品'))}</h3>
      <div class="backup-info" id="drinkFHint" ${hint ? '' : 'hidden'} style="margin:0 0 10px">${escHtml(hint)}</div>
      <label>${escHtml(T('饮品名称 *'))}<input type="text" id="drinkFName" maxlength="60" autocomplete="off" placeholder="${escHtml(T('如 无糖乌龙茶 / 柠檬气泡水'))}" value="${escHtml(val(draft.name))}"></label>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin:0 0 10px">
        <label style="flex:1;min-width:130px">${escHtml(T('类型'))}<select id="drinkFType">
          <option value="packaged" ${draft.type === 'homemade' ? '' : 'selected'}>${escHtml(T('成品饮料'))}</option>
          <option value="homemade" ${draft.type === 'homemade' ? 'selected' : ''}>${escHtml(T('自制饮料'))}</option>
        </select></label>
        <label style="flex:1;min-width:130px">${escHtml(T('品牌（可选）'))}<input type="text" id="drinkFBrand" maxlength="60" autocomplete="off" placeholder="${escHtml(T('如 农夫山泉'))}" value="${escHtml(val(draft.brand))}"></label>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin:0 0 10px;align-items:flex-end">
        <label style="flex:1;min-width:110px">${escHtml(T('规格 ml（可选）'))}<input type="number" id="drinkFVolume" min="0" max="5000" step="10" inputmode="numeric" placeholder="${escHtml(T('如 330 / 500'))}" value="${volumePrefill ? escHtml(val(volumePrefill)) : ''}"></label>
        <label style="flex:2;min-width:160px">${escHtml(T('条形码（8-14 位，可选）'))}<input type="text" id="drinkFBarcode" maxlength="14" inputmode="numeric" autocomplete="off" placeholder="${escHtml(T('如 6901234567892'))}" value="${escHtml(val(draft.barcode))}"></label>
        <button class="btn sm" id="drinkFLookup" type="button">${escHtml(T('查条码填充'))}</button>
      </div>
      <label>${escHtml(T('封面图片 URL（可选）'))}<input type="url" id="drinkFImage" maxlength="500" autocomplete="off" placeholder="https://..." value="${escHtml(val(draft.imageUrl))}"></label>
      <div class="lbl">${escHtml(T('每 100ml 营养（可选，按包装营养成分表填写）'))}</div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin:4px 0 10px">
        <label style="flex:1;min-width:96px">${escHtml(T('热量 kcal'))}<input type="number" id="drinkFKcal" min="0" max="9000" step="1" inputmode="numeric" placeholder="0" value="${escHtml(val(per.kcal))}"></label>
        <label style="flex:1;min-width:96px">${escHtml(T('蛋白质 g'))}<input type="number" id="drinkFProtein" min="0" max="100" step="0.1" inputmode="decimal" placeholder="0" value="${escHtml(val(per.protein))}"></label>
        <label style="flex:1;min-width:96px">${escHtml(T('脂肪 g'))}<input type="number" id="drinkFFat" min="0" max="100" step="0.1" inputmode="decimal" placeholder="0" value="${escHtml(val(per.fat))}"></label>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin:0 0 10px">
        <label style="flex:1;min-width:96px">${escHtml(T('碳水 g'))}<input type="number" id="drinkFCarbs" min="0" max="100" step="0.1" inputmode="decimal" placeholder="0" value="${escHtml(val(per.carbs))}"></label>
        <label style="flex:1;min-width:96px">${escHtml(T('糖 g'))}<input type="number" id="drinkFSugar" min="0" max="100" step="0.1" inputmode="decimal" placeholder="0" value="${escHtml(val(per.sugar))}"></label>
        <label style="flex:1;min-width:96px">${escHtml(T('钠 mg'))}<input type="number" id="drinkFSodium" min="0" max="200000" step="1" inputmode="numeric" placeholder="0" value="${escHtml(val(per.sodiumMg))}"></label>
      </div>
      <label>${escHtml(T('配方 / 做法（自制饮料填写配料、比例、步骤；成品可留空）'))}<textarea id="drinkFRecipe" rows="3" maxlength="2000" placeholder="${escHtml(T('如 柠檬 1 个榨汁 + 气泡水 300ml + 蜂蜜 10g，加冰摇匀'))}">${escHtml(val(draft.recipe))}</textarea></label>
      <label>${escHtml(T('备注（可选）'))}<input type="text" id="drinkFNote" maxlength="500" autocomplete="off" placeholder="${escHtml(T('如 常买 / 咖啡因含量 / 购买渠道'))}" value="${escHtml(val(draft.note))}"></label>
      <div class="actions">
        <button class="btn" onclick="closeModal()" type="button">${escHtml(T('取消'))}</button>
        <button class="btn primary" id="drinkFSave" type="button">${escHtml(T('保存饮品'))}</button>
      </div>`);
    const saveBtn = $('#drinkFSave');
    if(saveBtn) saveBtn.onclick = saveDrinkEditor;
    const nameInput = $('#drinkFName');
    if(nameInput){ setTimeout(()=>{ try{ nameInput.focus(); }catch(e){ /* 聚焦失败忽略 */ } }, 60); }
    const lookupBtn = $('#drinkFLookup');
    if(lookupBtn) lookupBtn.onclick = async ()=>{
      const code = normalizeBarcode($('#drinkFBarcode') && $('#drinkFBarcode').value);
      if(!isValidBarcode(code)){ toast(T('请输入 8-14 位条形码')); return; }
      const oldText = lookupBtn.textContent;
      lookupBtn.disabled = true; lookupBtn.textContent = T('查询中…');
      try{
        const product = await lookupBarcode(code);
        if(product) fillEditorFromProduct(product);
        else setEditorHint(TF('Open Food Facts 未收录条码 {code}：请手动补全名称与营养信息后保存。', { code }));
      }catch(e){
        setEditorHint(TF('条码查询失败（{err}）：可手动填写后保存。', { err: (e && e.message) || e || '网络错误' }));
      }finally{
        lookupBtn.disabled = false;
        lookupBtn.textContent = oldText || T('查条码填充');
      }
    };
    const bcInput = $('#drinkFBarcode');
    if(bcInput) bcInput.onkeydown = e=>{ if(e.key === 'Enter'){ e.preventDefault(); if(lookupBtn) lookupBtn.click(); } };
  }

  /* ---------------- 条码查询 / 拍照识别 ---------------- */
  async function lookupBarcode(raw){
    const code = normalizeBarcode(raw);
    if(!isValidBarcode(code)) throw new Error(T('请输入 8-14 位条形码'));
    if(typeof window.lookupBarcodeProduct !== 'function') throw new Error(T('条码查询服务未加载'));
    return await window.lookupBarcodeProduct(code);
  }
  async function addByBarcode(raw){
    const code = normalizeBarcode(raw);
    if(!isValidBarcode(code)){
      toast(T('请输入 8-14 位条形码'));
      return { ok:false, reason:'invalid' };
    }
    ensureDrinksState();
    const existing = state.drinks.find(d=>normalizeBarcode(d.barcode) === code);
    if(existing){
      setScanStatus(TF('条形码 {code} 已在饮品库中：{name}，已打开编辑。', { code, name: existing.name }), false);
      openDrinkEditor({ id: existing.id, hint: T('该条形码已在饮品库中，可直接修改后保存。') });
      return { ok:true, existing:true, id: existing.id };
    }
    const btn = $('#drinkBarcodeAdd');
    const oldText = btn ? btn.textContent : '';
    if(btn){ btn.disabled = true; btn.textContent = T('查询中…'); }
    let product = null, hint = '';
    setScanStatus(TF('正在查询条形码 {code} …', { code }), false);
    try{
      product = await lookupBarcode(code);
      if(product){
        hint = TF('已从 Open Food Facts 按条形码 {code} 查询到「{name}」，已预填，请核对规格与营养后保存。', { code, name: product.name });
        if(product.per100Basis === '100g') hint += ' ' + T('营养为每 100g 数据（包装未提供每 100ml）');
      }else{
        hint = TF('Open Food Facts 未收录条码 {code}：已预填条形码，请手动补全名称与营养信息后保存。', { code });
      }
    }catch(e){
      hint = TF('条码查询失败（{err}）：已预填条形码，可直接手动填写后保存。', { err: (e && e.message) || e || '网络错误' });
    }finally{
      if(btn){ btn.disabled = false; btn.textContent = oldText || T('条码添加'); }
    }
    setScanStatus(hint, !product);
    const draft = Object.assign({ barcode: code, type: 'packaged' }, product || {});
    draft.barcode = code;
    openDrinkEditor({ draft, hint });
    return { ok: !!product, notFound: !product, code };
  }
  async function scanDrinkBarcodeFile(file){
    if(!file) return '';
    setScanStatus(T('正在识别条形码图片…'), false);
    let cvs = null, jpeg = '', hit = null;
    try{
      const dataUrl = await new Promise((resolve, reject)=>{
        const fr = new FileReader();
        fr.onload = ()=>resolve(String(fr.result || ''));
        fr.onerror = ()=>reject(new Error(T('读取图片失败')));
        fr.readAsDataURL(file);
      });
      const img = await new Promise((resolve, reject)=>{
        const im = new Image();
        im.onload = ()=>resolve(im);
        im.onerror = ()=>reject(new Error(T('图片无法解码')));
        im.src = dataUrl;
      });
      const w0 = img.naturalWidth || img.width || 1, h0 = img.naturalHeight || img.height || 1;
      const scale = Math.min(1, 1600 / Math.max(w0, h0));
      cvs = document.createElement('canvas');
      cvs.width = Math.max(1, Math.round(w0 * scale));
      cvs.height = Math.max(1, Math.round(h0 * scale));
      const ctx = cvs.getContext('2d');
      ctx.drawImage(img, 0, 0, cvs.width, cvs.height);
      try{ jpeg = cvs.toDataURL('image/jpeg', 0.85); }catch(e){ jpeg = ''; }
      hit = await detectBarcodeFromCanvas(cvs, jpeg);
    }catch(e){
      setScanStatus(TF('图片识别失败：{err}。请手动输入条码后点「条码添加」，或直接手动添加。', { err: (e && e.message) || e || T('未知错误') }), true);
      toast(T('图片识别失败，请手动输入条码'));
      return '';
    }
    if(hit && hit.unusable){
      setScanStatus(TF('识别到 {fmt} 码「{code}」：不是 8-14 位商品条码，请改用手动添加。', { fmt: hit.format || 'QR', code: String(hit.raw || '').slice(0, 60) }), true);
      toast(T('未识别到条形码，请手动输入'));
      return '';
    }
    if(!hit || !hit.code){
      scanFailCount++;
      setScanStatus(TF('未从图片中识别出条形码：请让条形码清晰、完整、竖直并尽量占满画面中部后重拍；已连续 {n} 次未识别，建议改用手动输入条码或手动添加。', { n: scanFailCount }), true);
      toast(T('未识别到条形码，请手动输入'));
      return '';
    }
    scanFailCount = 0;
    const code = hit.code;
    const input = $('#drinkBarcode');
    if(input) input.value = code;
    setScanStatus(TF('已识别条形码：{code}（{engine}），正在查询商品信息…', { code, engine: hit.engine || 'auto' }), false);
    await addByBarcode(code);
    return code;
  }

  /* ---------------- 喝一杯：饮品摄入记录 + 统计汇总 ---------------- */
  function startOfToday(){
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  }
  function logDrink(id, mlOverride){
    ensureDrinksState();
    const d = state.drinks.find(x=>x.id === id);
    if(!d){ toast(T('饮品不存在或已删除')); return null; }
    const presets = Number(d.volumeMl) > 0 ? Number(d.volumeMl) : 250;
    const ml = clampNumber(mlOverride != null ? mlOverride : presets, 1, 5000, 0);
    const per = normalizePer100(d.per100);
    const kcal = Math.round(per.kcal * ml / 100);
    const sugar = Math.round(per.sugar * ml / 100 * 10) / 10;
    const rec = { id: 'dl_' + uidSafe(), drinkId: d.id, name: d.name, ml, kcal, sugar, at: Date.now() };
    state.drinkLog.push(rec);
    if(state.drinkLog.length > MAX_LOG) state.drinkLog = state.drinkLog.slice(-MAX_LOG);
    persistDrinks();
    toast(TF('已记入饮品摄入：{name} {ml} ml（约 {kcal} kcal · 糖 {sugar} g）', { name: d.name, ml, kcal, sugar }));
    renderDrinkLibrary();
    renderDrinkIntakeSummary();
    return rec;
  }
  function renderDrinkIntakeSummary(){
    const el = $('#drinkIntakeSummary');
    if(!el) return null;
    if(!Array.isArray(state.drinkLog)) state.drinkLog = [];
    const logs = state.drinkLog;
    const t0 = startOfToday();
    const t7 = t0 - 6 * 86400000;
    const sum = { today:{ c:0, kcal:0, sugar:0 }, week:{ c:0, kcal:0, sugar:0 } };
    logs.forEach(e=>{
      const at = Number(e && e.at) || 0;
      if(at < t7) return;
      const kcal = Number(e.kcal) || 0, sugar = Number(e.sugar) || 0;
      sum.week.c++; sum.week.kcal += kcal; sum.week.sugar += sugar;
      if(at >= t0){ sum.today.c++; sum.today.kcal += kcal; sum.today.sugar += sugar; }
    });
    const r1 = v=> Math.round(v * 10) / 10;
    if(!logs.length){
      const text = T('饮品摄入：还没有「喝一杯」记录。在「菜品 → 饮品库」或三餐页「搭配饮品」点「喝一杯」后会在这里汇总今日与近 7 天的热量和糖分。');
      el.textContent = text;
      return { mode:'empty', text };
    }
    const text = TF('饮品摄入（来自饮品库「喝一杯」记录）：今日 {c} 杯 · {k} kcal · 糖 {s} g ｜ 近 7 天 {w} 杯 · {wk} kcal · 糖 {ws} g', {
      c: sum.today.c, k: Math.round(sum.today.kcal), s: r1(sum.today.sugar), w: sum.week.c, wk: Math.round(sum.week.kcal), ws: r1(sum.week.sugar)
    });
    el.textContent = text;
    return { mode:'summary', text, today: sum.today, week: sum.week };
  }

  /* ---------------- 三餐搭配饮品推荐（按时段关键词） ---------------- */
  const PLAN_KEYWORDS = {
    breakfast: ['奶','豆浆','咖啡','茶','果汁','燕麦','酸奶','米浆','椰'],
    lunch: ['茶','气泡','果汁','可乐','苏打','酸梅','柠檬','椰'],
    tea: ['茶','咖啡','果汁','酸奶','气泡','柠檬'],
    dinner: ['茶','气泡','果汁','酸奶','啤酒','果酒','柠檬','椰'],
    night: ['奶','豆浆','燕麦','酸奶','米浆']
  };
  const PLAN_PERIOD_LABEL = { breakfast:'早餐', lunch:'午餐', tea:'下午茶', dinner:'晚餐', night:'夜宵' };
  function planPeriod(hour){
    const h = Number.isFinite(Number(hour)) ? ((Number(hour) % 24) + 24) % 24 : new Date().getHours();
    if(h >= 5 && h < 10) return 'breakfast';
    if(h >= 10 && h < 14) return 'lunch';
    if(h >= 14 && h < 17) return 'tea';
    if(h >= 17 && h < 21) return 'dinner';
    return 'night';
  }
  function pickPlanDrink(period, step){
    const drinks = Array.isArray(state.drinks) ? state.drinks.filter(d=>d && d.id && d.name) : [];
    if(!drinks.length) return null;
    const kws = PLAN_KEYWORDS[period] || [];
    let pool = drinks.filter(d=>{
      const hay = String(d.name || '') + ' ' + String(d.brand || '') + ' ' + String(d.recipe || '');
      return kws.some(k=>hay.indexOf(k) >= 0);
    });
    if(!pool.length) pool = drinks;
    const idx = ((Number(step) || 0) % pool.length + pool.length) % pool.length;
    return pool[idx];
  }
  function renderPlanDrinkSuggestion(force){
    const box = $('#planDrinkPick');
    if(!box) return null;
    const drinks = Array.isArray(state.drinks) ? state.drinks.filter(d=>d && d.id && d.name) : [];
    if(!drinks.length){
      box.textContent = T('暂无饮品，先添加饮品后会按时段推荐搭配。');
      currentPlanDrinkId = '';
      return null;
    }
    if(force) planDrinkIndex = (planDrinkIndex + 1) % 10000;
    const period = planPeriod();
    const d = pickPlanDrink(period, planDrinkIndex);
    if(!d){ box.textContent = T('暂无饮品，先添加饮品后会按时段推荐搭配。'); currentPlanDrinkId = ''; return null; }
    currentPlanDrinkId = d.id;
    const desc = Number(d.volumeMl) > 0 ? TF('整瓶约 {n} kcal', { n: drinkTotalKcal(d) }) : (Number(d.per100 && d.per100.kcal) > 0 ? nutText(d.per100) : T('自定义饮品'));
    const text = TF('推荐：{name}（{type}）· {desc} · 适合{period}', { name: d.name, type: drinkTypeLabel(d), desc, period: T(PLAN_PERIOD_LABEL[period] || '早餐') });
    box.textContent = text;
    return { id: d.id, name: d.name, period, text };
  }

  /* ---------------- 加入购物清单 / 导出 JSON ---------------- */
  function addToShoppingList(id){
    ensureDrinksState();
    const d = state.drinks.find(x=>x.id === id);
    if(!d){ toast(T('饮品不存在或已删除')); return false; }
    const amount = Number(d.volumeMl) > 0 ? (Number(d.volumeMl) + ' ml') : T('1 瓶');
    if(window.mm3114Api && typeof window.mm3114Api.addCustomShopItem === 'function'){
      window.mm3114Api.addCustomShopItem(d.name, amount);
      return true;
    }
    if(!state.shop || typeof state.shop !== 'object') state.shop = { budget:0, prices:{} };
    if(!Array.isArray(state.shop.custom)) state.shop.custom = [];
    const found = state.shop.custom.find(x=>x && x.name === d.name);
    if(found) found.amount = amount;
    else state.shop.custom.push({ id: 'shop_' + uidSafe(), name: d.name, amount });
    try{ if(typeof window.save === 'function') window.save('shopping'); }catch(e){ /* 忽略持久化队列异常 */ }
    toast(TF('已加入购物清单：{name}', { name: d.name }));
    return true;
  }
  function exportDrinksJson(){
    try{
      ensureDrinksState();
      const date = (typeof TimeUtil !== 'undefined' && TimeUtil.today) ? TimeUtil.today() : new Date().toISOString().slice(0, 10);
      const payload = {
        app: 'MenuApp', kind: 'menu-drinks', version: 1, exportedAt: new Date().toISOString(), count: state.drinks.length,
        drinks: state.drinks.map(d=>({ name: d.name, type: d.type === 'homemade' ? 'homemade' : 'packaged', brand: d.brand || '', barcode: d.barcode || '', volumeMl: Number(d.volumeMl) || 0, per100: normalizePer100(d.per100), recipe: d.recipe || '', note: d.note || '', imageUrl: d.imageUrl || '' }))
      };
      const text = JSON.stringify(payload, null, 2);
      const name = 'menu-drinks-' + date + '.json';
      if(window.PlatformBridge && typeof PlatformBridge.canSaveFileEx === 'function' && PlatformBridge.canSaveFileEx()){
        PlatformBridge.saveFileEx(name, utf8ToBase64(text), 'drinks');
      }else{
        const blob = new Blob([text], { type:'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(()=>URL.revokeObjectURL(a.href), 1200);
      }
      toast(TF('已导出饮品库：{n} 款（{file}）', { n: state.drinks.length, file: name }));
      return { ok:true, count: state.drinks.length, name, text, payload };
    }catch(e){
      toast(TF('导出失败：{err}', { err: (e && e.message) || e }));
      return { ok:false, error: String((e && e.message) || e) };
    }
  }

  /* ---------------- 事件绑定 ---------------- */
  function bindDrinkEvents(){
    const bcAdd = $('#drinkBarcodeAdd');
    if(bcAdd) bcAdd.onclick = ()=> addByBarcode($('#drinkBarcode') && $('#drinkBarcode').value);
    const bcInput = $('#drinkBarcode');
    if(bcInput) bcInput.onkeydown = e=>{ if(e.key === 'Enter'){ e.preventDefault(); addByBarcode(bcInput.value); } };
    const scanBtn = $('#drinkScanPicBtn'), scanFile = $('#drinkScanFile');
    if(scanBtn && scanFile) scanBtn.onclick = ()=>{ try{ scanFile.click(); }catch(e){ /* 忽略文件选择器异常 */ } };
    if(scanFile) scanFile.onchange = ()=>{
      const file = scanFile.files && scanFile.files[0];
      try{ scanFile.value = ''; }catch(e){ /* 忽略重置异常 */ }
      if(file) scanDrinkBarcodeFile(file);
    };
    const nameBtn = $('#drinkNameSearchBtn');
    if(nameBtn) nameBtn.onclick = ()=> searchDrinksByName();
    const nameInput = $('#drinkNameQuery');
    if(nameInput) nameInput.onkeydown = e=>{ if(e.key === 'Enter'){ e.preventDefault(); searchDrinksByName(); } };
    const resBox = $('#drinkSearchResults');
    if(resBox) resBox.addEventListener('click', e=>{
      const target = e.target && e.target.closest ? e.target.closest('[data-drink-use]') : null;
      if(!target) return;
      const p = drinkSearchResults[Number(target.dataset.drinkUse)];
      if(!p) return;
      const hint = TF('已从 Open Food Facts 搜索「{q}」填入：请核对后保存。', { q: lastSearchQuery || p.name });
      openDrinkEditor({ draft: Object.assign({ type:'packaged', barcode: p.barcode || p.code || '' }, p), hint });
    });
    const manualBtn = $('#drinkManualAdd');
    if(manualBtn) manualBtn.onclick = ()=> openDrinkEditor({});
    const exportBtn = $('#drinkExport');
    if(exportBtn) exportBtn.onclick = ()=> exportDrinksJson();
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
      if(target.dataset.drinkDel){ deleteDrink(target.dataset.drinkDel); return; }
      if(target.dataset.drinkLog){ logDrink(target.dataset.drinkLog); return; }
      if(target.dataset.drinkShop){ addToShoppingList(target.dataset.drinkShop); }
    });
    const planRefresh = $('#planDrinkRefresh');
    if(planRefresh) planRefresh.onclick = ()=> renderPlanDrinkSuggestion(true);
    const planLog = $('#planDrinkLog');
    if(planLog) planLog.onclick = ()=>{ if(currentPlanDrinkId) logDrink(currentPlanDrinkId); else toast(T('暂无饮品，先添加饮品后会按时段推荐搭配。')); };
    const planGo = $('#planDrinkGo');
    if(planGo) planGo.onclick = ()=>{
      const nav = document.querySelector('[data-view="lib"]');
      if(nav instanceof HTMLElement) nav.click();
      const sub = document.querySelector('#v-lib .view-subnav [data-panel="drinkLibraryCard"]');
      if(sub instanceof HTMLElement) sub.click();
    };
    const analyticsRefresh = $('#analyticsRefresh');
    if(analyticsRefresh) analyticsRefresh.addEventListener('click', ()=>{ setTimeout(renderDrinkIntakeSummary, 0); });
  }

  window.MenuDrinks = {
    version: VERSION,
    ensureDrinksState: ensureDrinksState,
    renderDrinkLibrary: renderDrinkLibrary,
    renderDrinkIntakeSummary: renderDrinkIntakeSummary,
    renderPlanDrinkSuggestion: renderPlanDrinkSuggestion,
    pickPlanDrink: pickPlanDrink,
    planPeriod: planPeriod,
    openDrinkEditor: openDrinkEditor,
    addByBarcode: addByBarcode,
    lookupBarcode: lookupBarcode,
    deleteDrink: deleteDrink,
    logDrink: logDrink,
    addToShoppingList: addToShoppingList,
    exportDrinksJson: exportDrinksJson,
    searchDrinksByName: searchDrinksByName,
    scanDrinkBarcodeFile: scanDrinkBarcodeFile,
    detectBarcodeFromCanvas: detectBarcodeFromCanvas,
    normalizeBarcode: normalizeBarcode,
    isValidBarcode: isValidBarcode,
    validateBarcodeChecksum: validateBarcodeChecksum,
    parseVolumeMl: parseVolumeMl,
    decodeBarcodeFromCanvas: decodeBarcodeFromCanvas,
    decodeBarcodeFromImageData: decodeBarcodeFromImageData,
    decodeEanFromLine: decodeEanFromLine,
    _state: ()=>({ drinkFilter, drinkQuery, scanFailCount, searchCount: drinkSearchResults.length, currentPlanDrinkId })
  };

  if(typeof document !== 'undefined'){
    bindDrinkEvents();
    try{ renderDrinkLibrary(); renderDrinkIntakeSummary(); renderPlanDrinkSuggestion(); }catch(e){ /* 初始化渲染失败不阻塞启动 */ }
  }
})();