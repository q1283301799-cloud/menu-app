'use strict';
/* v3.180 拆分自 drinks-module.js：条形码校验/单位解析/纯 JS EAN-13·EAN-8·UPC-A 解码（纯函数，无 DOM/状态依赖）。 */
(function(){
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


  window.MenuDrinksBarcode = {
    normalizeBarcode, isValidBarcode, ean13ChecksumOk, ean8ChecksumOk, validateBarcodeChecksum, clampNumber, parseVolumeMl, decodeEanFromLine, decodeBarcodeFromImageData
  };
})();
