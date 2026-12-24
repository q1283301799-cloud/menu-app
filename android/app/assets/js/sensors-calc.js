/* v3.157 拆分：指南针 / 高度仪 / 计算器独立模块（app-core 减行） */
/* =========================================================
   工具：指南针 / 高度仪 / 计算器
   ========================================================= */
let compassOn = false;
let compassHasData = false;
let compassFallback = null;
let compassTimeout = null;

function compassDirection(deg){
  const dirs = ['北','东北','东','东南','南','西南','西','西北'];
  return dirs[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}
function setCompass(deg){
  const value = ((Number(deg) % 360) + 360) % 360;
  if(!isFinite(value)) return;
  compassHasData = true;
  const needle = $('#compassNeedle');
  const degEl = $('#compassDeg');
  const dirEl = $('#compassDir');
  if(needle) needle.style.transform = `translate(-50%,-100%) rotate(${-value}deg)`;
  if(degEl) degEl.textContent = Math.round(value) + '°';
  if(dirEl) dirEl.textContent = compassDirection(value) + ' · 手机朝向 ' + Math.round(value) + '°';
}
window.onNativeCompass = function(deg, pitch, roll){
  setCompass(deg);
};
window.onNativeCompassError = function(message){
  toast(message || '指南针不可用');
  stopCompass();
};
window.onNativeCompassAccuracy = function(accuracy){
  const dir = $('#compassDir');
  if(!dir) return;
  if(Number(accuracy) <= 1){
    dir.textContent = '磁力计精度低 · 请拿手机画 8 字校准';
  }
};
window.onNativeSensorsPaused = function(){
  compassOn = false;
  altimeterOn = false;
  const c = $('#compassToggle'); if(c) c.textContent = '开启指南针';
  const a = $('#altitudeToggle'); if(a) a.textContent = '开启定位';
  const cd = $('#compassDir'); if(cd) cd.textContent = '切到后台，指南针已暂停';
  const am = $('#altitudeMeta'); if(am) am.textContent = '切到后台，定位已暂停';
  if(typeof stopAltitudeTicker === 'function') stopAltitudeTicker();
  setAltitudeProgress(0, '定位已暂停');
};
function stopCompass(){
  const toggle = $('#compassToggle');
  if(compassFallback){
    window.removeEventListener('deviceorientationabsolute', compassFallback, true);
    window.removeEventListener('deviceorientation', compassFallback, true);
    compassFallback = null;
  }
  if(compassTimeout){ clearTimeout(compassTimeout); compassTimeout = null; }
  if(compassOn && window.AndroidBridge && AndroidBridge.stopCompass){
    try{ AndroidBridge.stopCompass(); }catch(e){ /* ignore */ }
  }
  compassOn = false;
  compassHasData = false;
  if(toggle) toggle.textContent = '开启指南针';
  const degEl = $('#compassDeg'); if(degEl) degEl.textContent = '--';
  const dirEl = $('#compassDir'); if(dirEl) dirEl.textContent = '磁力计已关闭';
  const needle = $('#compassNeedle'); if(needle) needle.style.transform = 'translate(-50%,-100%) rotate(0deg)';
}
function startCompass(){
  const toggle = $('#compassToggle');
  if(compassOn){ stopCompass(); return; }
  compassOn = true;
  compassHasData = false;
  if(toggle) toggle.textContent = '关闭指南针';
  const dirEl = $('#compassDir'); if(dirEl) dirEl.textContent = '正在读取磁力计…';
  if(window.AndroidBridge && AndroidBridge.startCompass){
    try{
      AndroidBridge.startCompass();
    }catch(e){
      toast('指南针启动失败');
      stopCompass();
    }
    return;
  }
  if(window.DeviceOrientationEvent){
    compassFallback = function(e){
      let deg = (typeof e.webkitCompassHeading === 'number') ? e.webkitCompassHeading : e.alpha;
      if(deg == null) return;
      setCompass(deg);
    };
    window.addEventListener('deviceorientationabsolute', compassFallback, true);
    window.addEventListener('deviceorientation', compassFallback, true);
    compassTimeout = setTimeout(()=>{
      if(!compassHasData){
        toast('设备没有可用的方向传感器');
        stopCompass();
      }
    }, 2200);
  }else{
    toast('当前环境不支持指南针');
    stopCompass();
  }
}
$('#compassToggle').onclick = startCompass;

let altimeterOn = false;
let altimeterWatch = null;
let altitudeTickerTimer = null;
let altitudeStartAt = 0;
let altitudeFixed = false;
let altitudeSamples = [];
let altGain = 0;
let altLoss = 0;
let altCalcLast = null;
let altSampleLastAt = 0;
let altBaroOffset = null;
let altBaroHpa = 0;
let altGpsAlt = null;
let altBaroAvailable = false;
let altLastLoc = null;
let altChartTimer = null;

function pressureToAltitude(hpa){
  const p = Number(hpa);
  if(!isFinite(p) || p <= 0) return null;
  return 44330 * (1 - Math.pow(p / 1013.25, 1 / 5.255));
}
function updateAltitudeStats(){
  const el = $('#altitudeStats');
  if(!el) return;
  el.textContent = '爬升 ' + Math.round(altGain) + ' m · 下降 ' + Math.round(altLoss) + ' m · ' +
    (altBaroAvailable ? '气压计已连接' : '无气压计，仅 GPS') + ' · 样本 ' + altitudeSamples.length;
}

function setAltitudeProgress(percent, text){
  const bar = $('#altitudeBar');
  if(bar) bar.style.width = Math.max(0, Math.min(100, percent)) + '%';
  const eta = $('#altitudeEta');
  if(eta && text != null) eta.textContent = text;
}
function stopAltitudeTicker(){
  if(altitudeTickerTimer){ clearInterval(altitudeTickerTimer); altitudeTickerTimer = null; }
}
function startAltitudeTicker(etaMin, etaMax, prefix){
  stopAltitudeTicker();
  altitudeStartAt = Date.now();
  const tick = ()=>{
    if(!altimeterOn || altitudeFixed) return;
    const elapsed = Math.max(0, Math.floor((Date.now() - altitudeStartAt) / 1000));
    const pct = Math.min(90, 6 + (elapsed / Math.max(1, etaMax)) * 84);
    setAltitudeProgress(pct, (prefix || '正在定位') + ' · 已等待 ' + elapsed + ' 秒 · 预计 ' + etaMin + '–' + etaMax + ' 秒');
  };
  tick();
  altitudeTickerTimer = setInterval(tick, 1000);
}

function recordAltitudeSample(alt, source){
  if(!altimeterOn) return;
  const value = Number(alt);
  if(!isFinite(value)) return;
  const now = Date.now();
  if(now - altSampleLastAt < 900) return;
  altSampleLastAt = now;
  if(altCalcLast != null){
    const delta = value - altCalcLast;
    if(Math.abs(delta) >= 1){
      if(delta > 0) altGain += delta; else altLoss += -delta;
      altCalcLast = value;
    }
  }else{
    altCalcLast = value;
  }
  altitudeSamples.push({
    t: now,
    alt: value,
    source: source || '',
    lat: altLastLoc && isFinite(altLastLoc.lat) ? altLastLoc.lat : null,
    lon: altLastLoc && isFinite(altLastLoc.lon) ? altLastLoc.lon : null
  });
  if(altitudeSamples.length > 7200) altitudeSamples = altitudeSamples.slice(-7200);
  updateAltitudeStats();
  if(!altChartTimer){
    altChartTimer = setTimeout(()=>{ altChartTimer = null; renderAltitudeChart(); }, 300);
  }
}
function renderAltitudeChart(){
  const canvas = $('#altitudeChart');
  if(!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(220, canvas.clientWidth || 300);
  const height = 96;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if(!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const data = altitudeSamples.slice(-180);
  if(data.length < 2){
    ctx.fillStyle = 'rgba(128,128,128,.35)';
    ctx.font = '12px sans-serif';
    ctx.fillText('海拔曲线：等待数据…', 12, height / 2);
    return;
  }
  let min = Infinity, max = -Infinity;
  data.forEach(p=>{ if(p.alt < min) min = p.alt; if(p.alt > max) max = p.alt; });
  if(max - min < 4){ const mid = (max + min) / 2; min = mid - 2; max = mid + 2; }
  const pad = 10;
  const plotW = width - pad * 2;
  const plotH = height - pad * 2;
  ctx.beginPath();
  data.forEach((p, i)=>{
    const x = pad + (i / (data.length - 1)) * plotW;
    const y = pad + (1 - (p.alt - min) / (max - min)) * plotH;
    if(i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#c77a00';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.fillStyle = 'rgba(128,128,128,.7)';
  ctx.font = '10px sans-serif';
  ctx.fillText(Math.round(max) + 'm', 6, 12);
  ctx.fillText(Math.round(min) + 'm', 6, height - 6);
}
function updateLocationInfo(lat, lon, speed){
  const coord = $('#altitudeCoord');
  const sp = $('#altitudeSpeed');
  if(coord){
    coord.textContent = (isFinite(lat) && isFinite(lon))
      ? Number(lat).toFixed(5) + ', ' + Number(lon).toFixed(5)
      : '坐标 --';
  }
  if(sp){
    sp.textContent = (isFinite(speed) && speed >= 0) ? (Number(speed) * 3.6).toFixed(1) + ' km/h' : '-- km/h';
  }
  if(isFinite(lat) && isFinite(lon)) altLastLoc = { lat:Number(lat), lon:Number(lon) };
}

function setAltitude(value, accuracy, provider, timestamp){
  const val = Number(value);
  const valueEl = $('#altitudeValue');
  const metaEl = $('#altitudeMeta');
  if(value == null || !isFinite(val)){
    if(valueEl) valueEl.textContent = '--';
    if(metaEl) metaEl.textContent = '没有海拔数据，请到室外等待 GPS';
    return;
  }
  altGpsAlt = val;
  const baroAbs = pressureToAltitude(altBaroHpa);
  if(baroAbs != null){
    const delta = val - baroAbs;
    altBaroOffset = altBaroOffset == null ? delta : altBaroOffset * 0.85 + delta * 0.15;
  }
  altitudeFixed = true;
  stopAltitudeTicker();
  if(valueEl) valueEl.innerHTML = Math.round(val) + ' <small>m</small>';
  setAltitudeProgress(100, '已锁定海拔');
  if(metaEl){
    let text = (provider || 'GPS') + ' 海拔';
    if(accuracy !== '' && accuracy != null && isFinite(Number(accuracy))) text += ' · 精度 ±' + Math.round(Number(accuracy)) + ' m';
    const ts = Number(timestamp);
    if(isFinite(ts) && ts > 0){
      const d = new Date(ts);
      text += ' · ' + String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0') + ':' + String(d.getSeconds()).padStart(2,'0');
    }
    metaEl.textContent = text;
  }
  recordAltitudeSample(val, 'GPS');
}
window.onNativeAltitude = function(value, accuracy, provider, timestamp){
  setAltitude(value, accuracy, provider, timestamp);
};
window.onNativePressure = function(hpa, timestamp){
  try{
    const p = Number(hpa);
    if(!isFinite(p) || p <= 0) return;
    altBaroHpa = p;
    altBaroAvailable = true;
    const abs = pressureToAltitude(p);
    if(abs != null && altBaroOffset != null && altGpsAlt != null){
      const fused = abs + altBaroOffset;
      const valueEl = $('#altitudeValue');
      if(valueEl) valueEl.innerHTML = Math.round(fused) + ' <small>m</small>';
      const metaEl = $('#altitudeMeta');
      if(metaEl) metaEl.textContent = '气压计 + GPS 融合海拔 · 气压 ' + p.toFixed(1) + ' hPa';
      setAltitudeProgress(100, '已锁定海拔（气压计融合）');
      altitudeFixed = true;
      recordAltitudeSample(fused, 'BARO');
    }else{
      updateAltitudeStats();
    }
  }catch(e){ /* ignore */ }
};
window.onNativeBarometerStatus = function(available){
  altBaroAvailable = String(available) === '1';
  updateAltitudeStats();
  if(!altBaroAvailable && altGpsAlt == null){
    const metaEl = $('#altitudeMeta');
    if(metaEl && altimeterOn) metaEl.textContent = '设备无气压计，使用 GPS 海拔';
  }
};
window.onNativeLocationInfo = function(json){
  try{
    const s = typeof json === 'string' ? JSON.parse(json) : (json || {});
    updateLocationInfo(s.lat, s.lon, s.speed);
  }catch(e){ /* ignore */ }
};
window.onNativeAltitudeStatus = function(json){
  try{
    const s = typeof json === 'string' ? JSON.parse(json) : (json || {});
    if(s.state === 'fixed'){ altitudeFixed = true; stopAltitudeTicker(); setAltitudeProgress(100, '已锁定海拔 · 卫星 ' + (s.sats || 0) + ' 颗'); return; }
    const pct = Math.min(90, 6 + (Number(s.elapsed) || 0) / Math.max(1, Number(s.etaMax) || 30) * 84);
    const eta = Number(s.etaMin) >= 0 ? (s.etaMin + '–' + s.etaMax + ' 秒') : '计算中';
    setAltitudeProgress(pct, (s.hint || '正在定位') + ' · 已等待 ' + (Number(s.elapsed) || 0) + ' 秒 · 预计 ' + eta + (s.sats ? ' · 卫星 ' + s.sats + ' 颗' : ''));
  }catch(e){ /* ignore */ }
};
window.onNativeAltitudeError = function(message){
  toast(message || '定位失败');
  stopAltimeter();
};
function stopAltimeter(){
  const toggle = $('#altitudeToggle');
  if(altimeterWatch != null && navigator.geolocation){
    try{ navigator.geolocation.clearWatch(altimeterWatch); }catch(e){ /* ignore */ }
    altimeterWatch = null;
  }
  if(altimeterOn && window.AndroidBridge && AndroidBridge.stopAltimeter){
    try{ AndroidBridge.stopAltimeter(); }catch(e){ /* ignore */ }
  }
  altimeterOn = false;
  altitudeFixed = false;
  stopAltitudeTicker();
  setAltitudeProgress(0, '定位已关闭');
  if(toggle) toggle.textContent = '开启定位';
  const metaEl = $('#altitudeMeta'); if(metaEl) metaEl.textContent = 'GPS 海拔已关闭';
}
function startAltimeter(){
  const toggle = $('#altitudeToggle');
  if(altimeterOn){ stopAltimeter(); return; }
  altimeterOn = true;
  altitudeFixed = false;
  altitudeSamples = [];
  altGain = 0;
  altLoss = 0;
  altCalcLast = null;
  altSampleLastAt = 0;
  altBaroOffset = null;
  altBaroHpa = 0;
  altGpsAlt = null;
  altLastLoc = null;
  updateAltitudeStats();
  renderAltitudeChart();
  updateLocationInfo(NaN, NaN, NaN);
  if(toggle) toggle.textContent = '关闭定位';
  const metaEl = $('#altitudeMeta'); if(metaEl) metaEl.textContent = '正在获取 GPS 海拔…';
  setAltitudeProgress(6, '正在启动定位 · 预计 15–60 秒');
  if(window.AndroidBridge && AndroidBridge.startAltimeter){
    try{
      AndroidBridge.startAltimeter();
    }catch(e){
      toast('高度仪启动失败');
      stopAltimeter();
    }
    return;
  }
  if(navigator.geolocation){
    startAltitudeTicker(3, 15, '浏览器定位');
    altimeterWatch = navigator.geolocation.watchPosition(pos=>{
      const c = pos.coords;
      updateLocationInfo(c.latitude, c.longitude, c.speed);
      setAltitude(c.altitude, c.altitudeAccuracy, 'GPS', pos.timestamp);
    }, err=>{
      toast('定位失败：' + (err.message || '权限或信号不可用'));
      stopAltimeter();
    }, { enableHighAccuracy:true, maximumAge:0, timeout:20000 });
  }else{
    toast('当前环境不支持定位');
    stopAltimeter();
  }
}
$('#altitudeToggle').onclick = startAltimeter;
$('#altitudeRefresh').onclick = ()=>{
  if(!altimeterOn){ startAltimeter(); return; }
  if(window.AndroidBridge && AndroidBridge.refreshAltitude){
    try{ AndroidBridge.refreshAltitude(); setAltitudeProgress(8, '正在刷新 GPS 海拔…'); toast('正在刷新海拔'); }catch(e){ /* ignore */ }
  }else if(altimeterWatch != null){
    toast('正在使用当前定位');
  }else{
    startAltimeter();
  }
};
function altitudeGpxText(){
  const xmlEsc = s=>String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const pts = altitudeSamples.filter(p=>isFinite(p.lat) && isFinite(p.lon) && isFinite(p.alt));
  if(pts.length < 2) return '';
  let out = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<gpx version="1.1" creator="MenuApp" xmlns="http://www.topografix.com/GPX/1/1">\n' +
    '<trk><name>MenuApp 高度轨迹</name><trkseg>\n';
  for(const p of pts){
    out += '<trkpt lat="' + Number(p.lat).toFixed(6) + '" lon="' + Number(p.lon).toFixed(6) + '">';
    out += '<ele>' + Number(p.alt).toFixed(1) + '</ele>';
    out += '<time>' + new Date(p.t).toISOString() + '</time></trkpt>\n';
  }
  out += '</trkseg></trk></gpx>\n';
  return out;
}
async function exportAltitudeGpx(){
  const xml = altitudeGpxText();
  if(!xml){ toast('轨迹点不足，需要至少 2 个带坐标的海拔点'); return; }
  const d = new Date();
  const pad = n=>String(n).padStart(2,'0');
  const name = '高度轨迹_' + d.getFullYear() + pad(d.getMonth()+1) + pad(d.getDate()) + '_' + pad(d.getHours()) + pad(d.getMinutes()) + '.gpx';
  try{
    if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){
      PlatformBridge.saveFileEx(name, utf8ToBase64(xml), 'download');
      toast('已提交保存 GPX');
    }else{
      const blob = new Blob([xml], { type:'application/gpx+xml' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(()=>URL.revokeObjectURL(a.href), 1500);
      toast('GPX 已下载');
    }
    log.info('导出高度轨迹 GPX: ' + altitudeSamples.length + ' 个样本');
  }catch(e){
    toast('GPX 导出失败：' + (e.message || e));
  }
}
$('#altitudeExport').onclick = ()=>exportAltitudeGpx();
$('#altitudeReset').onclick = ()=>{
  altitudeSamples = [];
  altGain = 0;
  altLoss = 0;
  altCalcLast = null;
  altSampleLastAt = 0;
  altBaroOffset = null;
  altGpsAlt = null;
  renderAltitudeChart();
  updateAltitudeStats();
  toast('高度记录已重置');
};

let calcExpr = '';
let calcJustEvaluated = false;

function calcFormat(value){
  if(!isFinite(value)) throw new Error('结果无效');
  let out = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(10)));
  if(out.length > 14) out = value.toExponential(8);
  return out;
}
function calcTokens(expr){
  const tokens = [];
  let i = 0;
  while(i < expr.length){
    const ch = expr[i];
    if(/\s/.test(ch)){ i++; continue; }
    if(/[0-9.]/.test(ch)){
      let j = i;
      while(j < expr.length && /[0-9.]/.test(expr[j])) j++;
      const text = expr.slice(i, j);
      if((text.match(/\./g) || []).length > 1) throw new Error('小数点格式错误');
      const num = Number(text);
      if(!isFinite(num)) throw new Error('数字无效');
      tokens.push({ type:'num', value:num });
      i = j;
    }else if('+-*/()'.includes(ch)){
      tokens.push({ type:ch });
      i++;
    }else{
      throw new Error('不支持的字符');
    }
  }
  return tokens;
}
function calcEvaluate(expr){
  const tokens = calcTokens(expr);
  let pos = 0;
  const peek = ()=>tokens[pos];
  function primary(){
    const tok = peek();
    if(!tok) throw new Error('表达式不完整');
    if(tok.type === 'num'){ pos++; return tok.value; }
    if(tok.type === '('){
      pos++;
      const v = expression();
      if(!peek() || peek().type !== ')') throw new Error('括号未闭合');
      pos++;
      return v;
    }
    if(tok.type === '-'){ pos++; return -primary(); }
    if(tok.type === '+'){ pos++; return primary(); }
    throw new Error('表达式错误');
  }
  function term(){
    let v = primary();
    while(peek() && (peek().type === '*' || peek().type === '/')){
      const op = peek().type; pos++;
      const r = primary();
      if(op === '/' && r === 0) throw new Error('不能除以 0');
      v = op === '*' ? v * r : v / r;
    }
    return v;
  }
  function expression(){
    let v = term();
    while(peek() && (peek().type === '+' || peek().type === '-')){
      const op = peek().type; pos++;
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  const result = expression();
  if(pos !== tokens.length) throw new Error('表达式错误');
  return result;
}
function calcRender(){
  const display = $('#calcDisplay');
  if(display) display.textContent = calcExpr || '0';
}
function calcPress(key){
  if(key === 'C'){
    calcExpr = '';
    calcJustEvaluated = false;
    calcRender();
    return;
  }
  if(key === 'back'){
    calcExpr = calcExpr.slice(0, -1);
    calcJustEvaluated = false;
    calcRender();
    return;
  }
  if(key === '='){
    if(!calcExpr.trim()) return;
    try{
      const result = calcFormat(calcEvaluate(calcExpr));
      calcExpr = result;
      calcJustEvaluated = true;
      calcRender();
    }catch(e){
      toast('计算失败：' + (e.message || e));
    }
    return;
  }
  if(calcJustEvaluated && /^[0-9.]$/.test(key)){
    calcExpr = '';
  }
  calcJustEvaluated = false;
  if(calcExpr.length >= 60){
    toast('表达式太长');
    return;
  }
  calcExpr += key;
  calcRender();
}
$$('#calcKeys [data-calc]').forEach(btn=>{
  btn.onclick = ()=>calcPress(btn.dataset.calc);
});
