'use strict';
/* v3.162 拆分自 app-core.js：体重与 BMI / 厨房单位换算 / 关于页属性测试 */
/* =========================================================
   体重与 BMI / 厨房单位换算
   ========================================================= */
function ensureBody(){
  state.body = validateBody(state.body);
  return state.body;
}
function bodyMemberList(){
  const list = [{ id:'self', name:'本人' }];
  (state.profiles || []).forEach(p=>{
    if(p && p.id && p.id !== 'self') list.push({ id:p.id, name:p.name || '成员' });
  });
  return list;
}
function bodyMemberName(id){
  const m = bodyMemberList().find(x=>x.id === id);
  return m ? m.name : '本人';
}
function bodyProfileFor(memberId){
  ensureBody();
  return state.body.profiles[memberId] || null;
}
function bodyRecords(memberId){
  ensureBody();
  return state.body.records.filter(r=>r.memberId === memberId).sort((a,b)=>a.date.localeCompare(b.date));
}
function bodyLatest(memberId){
  const list = bodyRecords(memberId);
  return list.length ? list[list.length-1] : null;
}
function bmiFor(weight, heightCm){
  const w = Number(weight), h = Number(heightCm);
  if(!isFinite(w) || !isFinite(h) || h <= 0) return null;
  return w / Math.pow(h / 100, 2);
}
function bmiCategory(bmi){
  if(bmi == null) return ['未计算',''];
  if(bmi < 18.5) return ['偏瘦','#2471a3'];
  if(bmi < 24) return ['正常','#1e8449'];
  if(bmi < 28) return ['超重','#c77a00'];
  return ['肥胖','#c0392b'];
}
function renderBodyMembers(){
  const sel = $('#bodyMember');
  if(!sel) return;
  const list = bodyMemberList();
  const current = list.some(x=>x.id === (appCfg.bodyMember || 'self')) ? (appCfg.bodyMember || 'self') : 'self';
  sel.innerHTML = list.map(m=>`<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
  sel.value = current;
  appCfg.bodyMember = current;
}
function updateBodyDirInfo(){
  const el = $('#bodyDirInfo');
  if(!el) return;
  el.textContent = nativeFolders.body
    ? '体重备份保存到：' + nativeFolders.body
    : '体重备份默认保存到 App 下载目录；可选择自定义文件夹';
}
function scheduleBodyBackup(){
  if(!appCfg.bodyAutoBackup) return;
  if(window.__bodyBackupTimer) clearTimeout(window.__bodyBackupTimer);
  window.__bodyBackupTimer = setTimeout(()=>{ exportBodyBackup(true); }, 1200);
}
function renderBodyChart(records, range){
  const canvas = $('#bodyChart');
  if(!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(240, canvas.clientWidth || 320);
  const height = 120;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if(!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  let list = records.slice();
  if(range !== 'all'){
    const days = Number(range) || 7;
    const cut = new Date();
    cut.setDate(cut.getDate() - days + 1);
    const cutStr = cut.toISOString().slice(0, 10);
    list = list.filter(r=>r.date >= cutStr);
  }
  if(list.length < 2){
    ctx.fillStyle = 'rgba(128,128,128,.45)';
    ctx.font = '12px sans-serif';
    ctx.fillText(list.length ? '数据不足，继续记录即可显示趋势' : '暂无体重记录', 12, height / 2);
    return;
  }
  if(list.length > 200){
    const step = Math.ceil(list.length / 200);
    list = list.filter((_,i)=>i % step === 0 || i === list.length - 1);
  }
  const weights = list.map(r=>r.weightKg);
  let min = Math.min(...weights), max = Math.max(...weights);
  if(max - min < 2){ const mid = (max + min) / 2; min = mid - 1; max = mid + 1; }
  const pad = 14;
  const plotW = width - pad * 2;
  const plotH = height - pad * 2 - 12;
  const xFor = i=>pad + (i / Math.max(1, list.length - 1)) * plotW;
  const yFor = v=>pad + 12 + (1 - (v - min) / (max - min)) * plotH;
  ctx.strokeStyle = 'rgba(128,128,128,.12)';
  ctx.lineWidth = 1;
  for(let i=0;i<=3;i++){
    const y = pad + 12 + plotH * i / 3;
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(width-pad, y); ctx.stroke();
  }
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#c77a00';
  ctx.beginPath();
  list.forEach((r,i)=>{ const x=xFor(i), y=yFor(r.weightKg); if(i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y); });
  ctx.strokeStyle = accent; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.beginPath();
  list.forEach((r,i)=>{
    const from = Math.max(0, i-6);
    let sum = 0, count = 0;
    for(let j=from;j<=i;j++){ sum += list[j].weightKg; count++; }
    const y = yFor(sum / count);
    if(i===0) ctx.moveTo(xFor(i), y); else ctx.lineTo(xFor(i), y);
  });
  ctx.strokeStyle = 'rgba(36,113,163,.75)'; ctx.lineWidth = 1.4; ctx.setLineDash([4,3]); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(128,128,128,.8)';
  ctx.font = '10px sans-serif';
  ctx.fillText(max.toFixed(1) + 'kg', 4, 11);
  ctx.fillText(min.toFixed(1) + 'kg', 4, height - 3);
}
function renderBodyHistory(records){
  const box = $('#bodyHistory');
  if(!box) return;
  if(!records.length){ box.innerHTML = '<p class="hint" style="margin:10px 0">还没有记录，点「＋ 记录」开始。</p>'; return; }
  box.innerHTML = records.slice().reverse().slice(0, 60).map(r=>{
    const bmi = bmiFor(r.weightKg, r.heightCm || (bodyProfileFor(r.memberId) || {}).heightCm);
    const cat = bmiCategory(bmi);
    return `<div class="body-row">
      <span>${esc(r.date)}</span>
      <b>${r.weightKg.toFixed(1)} kg</b>
      ${bmi != null ? `<span class="memo-meta">BMI ${bmi.toFixed(1)} · ${esc(cat[0])}</span>` : ''}
      ${r.note ? `<span class="memo-meta">${esc(r.note)}</span>` : ''}
      <span class="sp"></span>
      <button class="mini" data-body-edit="${esc(r.id)}" type="button">编辑</button>
      <button class="mini danger" data-body-del="${esc(r.id)}" type="button">删除</button>
    </div>`;
  }).join('');
}
function renderBody(){
  ensureBody();
  renderBodyMembers();
  const member = appCfg.bodyMember || 'self';
  const records = bodyRecords(member);
  const profile = bodyProfileFor(member) || {};
  const height = Number(profile.heightCm) || (records.length ? Number(records[records.length-1].heightCm) || null : null);
  const latest = records.length ? records[records.length-1] : null;
  const first = records.length ? records[0] : null;
  const weightEl = $('#bodyWeight'), bmiEl = $('#bodyBmi'), tagEl = $('#bodyBmiTag');
  if(weightEl) weightEl.textContent = latest ? latest.weightKg.toFixed(1) : '--';
  const bmi = latest ? bmiFor(latest.weightKg, height) : null;
  const cat = bmiCategory(bmi);
  if(bmiEl) bmiEl.textContent = bmi != null ? bmi.toFixed(1) : '--';
  if(tagEl){ tagEl.textContent = bmi != null ? cat[0] : '请先设置身高'; tagEl.style.color = cat[1] || 'var(--muted)'; }
  const hi = $('#bodyHeightInfo');
  if(hi) hi.textContent = height ? '身高 ' + height + ' cm' : '身高未设置';
  const deltaEl = $('#bodyDelta');
  if(deltaEl) deltaEl.textContent = (latest && first) ? ((latest.weightKg - first.weightKg) >= 0 ? '+' : '') + (latest.weightKg - first.weightKg).toFixed(1) + ' kg' : '--';
  const stats = $('#bodyStats');
  if(stats){
    if(!records.length) stats.textContent = '暂无数据';
    else{
      let max = -Infinity, min = Infinity;
      records.forEach(r=>{ max = Math.max(max, r.weightKg); min = Math.min(min, r.weightKg); });
      let week = '--';
      if(records.length >= 2){
        const last = records[records.length-1];
        const cutoff = new Date(); cutoff.setDate(cutoff.getDate()-7);
        const cut = cutoff.toISOString().slice(0,10);
        const old = records.filter(r=>r.date <= cut).slice(-1)[0];
        if(old) week = ((last.weightKg - old.weightKg) >= 0 ? '+' : '') + (last.weightKg - old.weightKg).toFixed(1) + ' kg/周';
      }
      stats.textContent = '最高 ' + max.toFixed(1) + ' · 最低 ' + min.toFixed(1) + ' · 周均 ' + week;
    }
  }
  renderBodyChart(records, appCfg.bodyRange || 7);
  renderBodyHistory(records);
  $$('#bodyCard [data-body-range]').forEach(btn=>btn.classList.toggle('on', String(btn.dataset.bodyRange) === String(appCfg.bodyRange || 7)));
}
function openHeightForm(){
  const member = appCfg.bodyMember || 'self';
  const profile = bodyProfileFor(member) || {};
  openModal(`<h3>设置身高</h3>
    <label>成员<input type="text" value="${esc(bodyMemberName(member))}" disabled></label>
    <label>身高（cm）<input type="number" id="bodyHeightInput" min="50" max="250" step="0.1" value="${profile.heightCm || ''}" placeholder="例如 175"></label>
    <p class="hint">身高会用于之后每次记录的 BMI；修改身高不会改写历史记录中已保存的身高。</p>
    <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="bodyHeightSave" type="button">保存</button></div>`);
  $('#bodyHeightSave').onclick = ()=>{
    const h = Number($('#bodyHeightInput').value);
    if(!isFinite(h) || h < 50 || h > 250){ toast('身高需在 50–250 cm'); return; }
    ensureBody();
    state.body.profiles[member] = { heightCm: Math.round(h*10)/10, heightUpdatedAt: new Date().toISOString() };
    save('body'); closeModal(); renderBody(); scheduleBodyBackup();
    toast('身高已保存');
  };
}
function openBodyForm(id){
  ensureBody();
  const member = appCfg.bodyMember || 'self';
  const existing = id ? state.body.records.find(r=>r.id === id) : null;
  const today = TimeUtil.today();
  openModal(`<h3>${existing ? '编辑' : '记录'}体重</h3>
    <label>日期<input type="date" id="bodyDate" value="${esc(existing ? existing.date : today)}"></label>
    <label>体重（kg）<input type="number" id="bodyWeightInput" min="20" max="300" step="0.1" value="${existing ? existing.weightKg : ''}" placeholder="例如 70.5"></label>
    <label>备注<input type="text" id="bodyNoteInput" maxlength="120" value="${esc(existing ? existing.note : '')}" placeholder="例如 晨起空腹"></label>
    <p class="hint">同一天只保留一条记录；未设置身高也可以记录，设置后自动计算 BMI。</p>
    <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="bodySave" type="button">保存</button></div>`);
  $('#bodySave').onclick = ()=>{
    const date = $('#bodyDate').value;
    const weight = Number($('#bodyWeightInput').value);
    const note = $('#bodyNoteInput').value.trim();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){ toast('请选择有效日期'); return; }
    if(!isFinite(weight) || weight < 20 || weight > 300){ toast('体重需在 20–300 kg'); return; }
    const same = state.body.records.find(r=>r.memberId === member && r.date === date && (!existing || r.id !== existing.id));
    if(same && !existing){
      if(!confirm('该日期已有记录，是否覆盖？')) return;
    }
    const height = (bodyProfileFor(member) || {}).heightCm || null;
    const nowIso = new Date().toISOString();
    if(existing){
      existing.date = date;
      existing.weightKg = Math.round(weight*10)/10;
      existing.note = note;
      existing.heightCm = height;
      existing.updatedAt = nowIso;
    }else{
      if(same){ same.weightKg = Math.round(weight*10)/10; same.note = note; same.heightCm = height; same.updatedAt = nowIso; }
      else state.body.records.push({ id:uid(), memberId:member, date, weightKg:Math.round(weight*10)/10, heightCm:height, note, createdAt:nowIso, updatedAt:nowIso });
    }
    state.body = validateBody(state.body);
    save('body'); closeModal(); renderBody(); scheduleBodyBackup();
    toast('体重记录已保存');
  };
}
function exportBodyBackup(silent){
  try{
    ensureBody();
    const today = TimeUtil.today();
    if(silent){
      const key = 'body-auto-backup-' + today;
      if(safeLS.get(key)) return false;
      safeLS.set(key, '1');
    }
    const payload = { type:'menu-body-backup', version:1, exportedAt:new Date().toISOString(), body:clone(state.body) };
    const text = JSON.stringify(payload, null, 2);
    const name = '体重数据_' + today + '.json';
    if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){
      PlatformBridge.saveFileEx(name, utf8ToBase64(text), 'body');
      if(!silent) toast('正在保存体重备份：' + name);
      return true;
    }
    const blob = new Blob([text], { type:'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href), 1200);
    if(!silent) toast('体重备份已下载');
    return true;
  }catch(e){
    if(!silent) toast('导出失败：' + (e.message || e));
    log.warn('导出体重备份失败: ' + (e.message || e));
    return false;
  }
}
async function importBodyBackup(file){
  try{
    const raw = JSON.parse(await readFileText(file));
    const incoming = validateBody(raw && raw.body ? raw.body : raw);
    const ok = await confirmDanger('导入体重数据', '将合并身高和体重记录；同日期记录以较新的数据为准。确定继续？', '合并导入');
    if(!ok) return;
    ensureBody();
    Object.keys(incoming.profiles).forEach(id=>{ state.body.profiles[id] = incoming.profiles[id]; });
    const map = new Map(state.body.records.map(r=>[r.memberId + '|' + r.date, r]));
    incoming.records.forEach(r=>{
      const key = r.memberId + '|' + r.date;
      const old = map.get(key);
      if(!old || String(r.updatedAt || '') >= String(old.updatedAt || '')) map.set(key, r);
    });
    state.body.records = Array.from(map.values());
    state.body = validateBody(state.body);
    save('body'); renderBody(); scheduleBodyBackup();
    toast('体重数据已导入');
    log.info('体重数据导入完成: ' + state.body.records.length + ' 条');
  }catch(e){
    toast('导入失败：' + (e.message || e));
    log.error('体重数据导入失败: ' + (e.message || e));
  }
}
$('#bodyAdd').onclick = ()=>openBodyForm(null);
$('#bodyHeightBtn').onclick = openHeightForm;
$('#bodyMember').onchange = ()=>{
  appCfg.bodyMember = $('#bodyMember').value || 'self';
  saveCfg(); renderBody();
};
$('#bodyCard').addEventListener('click', async e=>{
  const edit = e.target.closest('[data-body-edit]');
  if(edit){ openBodyForm(edit.dataset.bodyEdit); return; }
  const del = e.target.closest('[data-body-del]');
  if(del){
    const r = state.body.records.find(x=>x.id === del.dataset.bodyDel);
    if(!r) return;
    const ok = await confirmDanger('删除体重记录', `确定删除 ${r.date} 的 ${r.weightKg.toFixed(1)} kg 记录？`, '删除');
    if(!ok) return;
    state.body.records = state.body.records.filter(x=>x.id !== r.id);
    save('body'); renderBody(); scheduleBodyBackup(); toast('记录已删除');
  }
});
$('#bodyCard').addEventListener('click', e=>{
  const range = e.target.closest('[data-body-range]');
  if(range){ appCfg.bodyRange = range.dataset.bodyRange === 'all' ? 'all' : Number(range.dataset.bodyRange); saveCfg(); renderBody(); }
});
$('#bodyExport').onclick = ()=>exportBodyBackup(false);
$('#bodyImport').onclick = ()=>$('#bodyFile').click();
$('#bodyFile').onchange = e=>{
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if(f) importBodyBackup(f);
};
$('#bodyPickDir').onclick = ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('body'); }catch(e){ toast('无法打开文件夹选择器'); }
  }else toast('当前环境不支持选择文件夹');
};
$('#bodyAutoBackup').onchange = ()=>{
  appCfg.bodyAutoBackup = $('#bodyAutoBackup').checked;
  saveCfg();
  if(appCfg.bodyAutoBackup){ scheduleBodyBackup(); toast('已开启体重自动备份'); }
};
$('#bodyAutoBackup').checked = !!appCfg.bodyAutoBackup;

/* 厨房单位换算 */
const UNIT_DENSITY = { water:1, flour:0.53, sugar:0.85, oil:0.92, salt:1.2, rice:0.85, milk:1.03 };
const UNIT_NAMES = { g:'克 g', kg:'千克 kg', ml:'毫升 ml', l:'升 L', cup:'杯 cup', tbsp:'大匙 tbsp', tsp:'茶匙 tsp', oz:'盎司 oz' };
const UNIT_TO_ML = { ml:1, l:1000, cup:240, tbsp:15, tsp:5 };
function unitToGrams(value, unit, ingredient){
  const v = Number(value);
  if(!isFinite(v)) return NaN;
  if(unit === 'g') return v;
  if(unit === 'kg') return v * 1000;
  if(unit === 'oz') return v * 28.3495;
  if(UNIT_TO_ML[unit]) return v * UNIT_TO_ML[unit] * (UNIT_DENSITY[ingredient] || 1);
  return NaN;
}
function gramsToUnit(grams, unit, ingredient){
  const g = Number(grams);
  if(!isFinite(g)) return NaN;
  if(unit === 'g') return g;
  if(unit === 'kg') return g / 1000;
  if(unit === 'oz') return g / 28.3495;
  if(UNIT_TO_ML[unit]) return g / ((UNIT_DENSITY[ingredient] || 1) * UNIT_TO_ML[unit]);
  return NaN;
}
function updateUnitConverter(){
  const from = $('#unitFrom'), to = $('#unitTo');
  if(!from || !to) return;
  if(!from.options.length){
    Object.keys(UNIT_NAMES).forEach(k=>{
      from.insertAdjacentHTML('beforeend', `<option value="${k}">${UNIT_NAMES[k]}</option>`);
      to.insertAdjacentHTML('beforeend', `<option value="${k}">${UNIT_NAMES[k]}</option>`);
    });
    from.value = 'cup'; to.value = 'g';
  }
  const ingredient = $('#unitIngredient').value;
  const value = Number($('#unitValue').value);
  const grams = unitToGrams(value, from.value, ingredient);
  const result = gramsToUnit(grams, to.value, ingredient);
  const out = $('#unitResult'), label = $('#unitResultLabel');
  if(!isFinite(result)){ if(out) out.textContent='--'; if(label) label.textContent=''; return; }
  const decimals = Math.abs(result) >= 100 ? 0 : Math.abs(result) >= 10 ? 1 : 2;
  if(out) out.textContent = result.toFixed(decimals);
  if(label) label.textContent = UNIT_NAMES[to.value] + '（' + (appCfg.lang === 'en' ? 'approx.' : '约') + '）';
}
['#unitIngredient','#unitValue','#unitFrom','#unitTo'].forEach(sel=>{
  const el = $(sel); if(el){ el.oninput = updateUnitConverter; el.onchange = updateUnitConverter; }
});
updateUnitConverter();

