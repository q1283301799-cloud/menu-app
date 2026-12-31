/* v3.180 拆分自 app-core.js：做饭模式（步骤/份量换算/计时/完成记录） */
/* =========================================================
   做饭模式：步骤、份量换算、步骤计时、完成记录
   ========================================================= */
let cookState = null;
let cookTimerId = null;
let cookWakeLock = null;

function parseTutorialStepTexts(raw){
  const text = String(raw || '').replace(/\r/g,'').trim();
  const steps = [];
  if(!text) return steps;
  const lines = text.split(/\n+/).map(x=>x.trim()).filter(Boolean);
  lines.forEach(line=>{
    const parts = line.split(/(?=\d+\s*[.、)])/).map(x=>x.trim()).filter(Boolean);
    parts.forEach(part=>{
      const cleaned = part.replace(/^\d+\s*[.、)]\s*/,'').trim();
      if(cleaned) steps.push(cleaned);
    });
  });
  return steps;
}
function parseCookSteps(d){
  const parsed = parseTutorialStepTexts(d && d.steps);
  const tutorial = (d && Array.isArray(d.images) ? d.images : []).slice(1);
  const explicit = (d && Array.isArray(d.stepImages)) ? d.stepImages : [];
  let steps = parsed;
  if(!steps.length){
    steps = tutorial.length
      ? tutorial.map((_,i)=>'参考第 ' + (i+1) + ' 张图文教程')
      : ['准备好食材，按菜品详情开始制作。'];
  }
  // v3.128: 优先使用该步骤自己的配图；未单独配图时回退到原「图文教程」第 i 张（兼容旧菜谱）
  return steps.map((text,i)=>{
    const own = (typeof explicit[i] === 'string' && explicit[i]) ? explicit[i] : '';
    return { text, image: own || tutorial[i] || '' };
  });
}

function normalizeAmount(amount, factor=1){
  const s = String(amount || '').trim();
  if(!s) return '';
  const m = s.match(/^(\d+(?:\.\d+)?)(?:\s*[-~～]\s*(\d+(?:\.\d+)?))?\s*([a-zA-Z\u4e00-\u9fa5]+)?$/);
  if(!m) return s;
  const f = n => Number((Number(n) * factor).toFixed(2));
  const unitRaw = (m[3] || '').trim();
  const unit = unitRaw.toLowerCase();
  const grams = ['g','克','gram','grams'];
  const kilos = ['kg','千克','公斤'];
  const mills = ['ml','毫升'];
  const liters = ['l','升','公升'];
  let value = f(m[1]);
  const range = m[2] ? f(m[2]) : null;
  const fmt = n => String(Number(n.toFixed(2)));
  if(grams.includes(unit) || kilos.includes(unit)){
    if(kilos.includes(unit)) value *= 1000;
    if(range != null && kilos.includes(unit)) return s;
    if(value >= 1000) return fmt(value/1000) + 'kg' + (range ? '（原 ' + s + '）' : '');
    return fmt(value) + 'g';
  }
  if(mills.includes(unit) || liters.includes(unit)){
    if(liters.includes(unit)) value *= 1000;
    if(value >= 1000) return fmt(value/1000) + 'L';
    return fmt(value) + 'ml';
  }
  if(range != null) return fmt(value) + '-' + fmt(range) + (unitRaw ? unitRaw : '');
  return fmt(value) + (unitRaw ? unitRaw : '');
}
function scaleAmount(amount, factor){
  return normalizeAmount(amount, factor);
}

function cookFormatTime(sec){
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  return String(m).padStart(2,'0') + ':' + String(s % 60).padStart(2,'0');
}
function cookRenderTimer(){
  const el = $('#cookTimerText');
  if(el) el.textContent = cookFormatTime(cookState ? cookState.timerRemaining : 0);
  const btn = $('#cookTimerToggle');
  if(btn) btn.textContent = cookState && cookState.timerRunning ? '暂停计时' : '开始计时';
}
function cookStopTimer(){
  if(cookTimerId){ clearInterval(cookTimerId); cookTimerId = null; }
  if(cookState){
    if(cookState.timerRunning && cookState.timerEndAt > 0){
      cookState.timerRemaining = Math.max(0, Math.ceil((cookState.timerEndAt - Date.now()) / 1000));
    }
    cookState.timerRunning = false;
    cookState.timerEndAt = 0;
  }
}
function cookResetTimer(seconds){
  cookStopTimer();
  if(!cookState) return;
  cookState.timerRemaining = Number(seconds) || 0;
  cookState.timerEndAt = 0;
  cookRenderTimer();
}
function cookBeep(){
  try{
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if(!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.8);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.85);
    setTimeout(()=>{ try{ ctx.close(); }catch(e){ /* ignore */ } }, 1200);
  }catch(e){ /* ignore */ }
  try{ if(navigator.vibrate) navigator.vibrate([200,120,200]); }catch(e){ /* ignore */ }
}
function cookTimerToggle(){
  if(!cookState) return;
  if(cookState.timerRunning){
    cookStopTimer();
    cookRenderTimer();
    return;
  }
  if(cookState.timerRemaining <= 0) cookState.timerRemaining = 5 * 60;
  cookState.timerRunning = true;
  cookState.timerEndAt = Date.now() + cookState.timerRemaining * 1000;
  cookRenderTimer();
  cookTimerId = setInterval(()=>{
    if(!cookState) return;
    cookState.timerRemaining = Math.max(0, Math.ceil((cookState.timerEndAt - Date.now()) / 1000));
    cookRenderTimer();
    if(cookState.timerRemaining <= 0){
      cookStopTimer();
      cookBeep();
      toast('计时结束');
    }
  }, 500);
}
function cookRenderIngredients(){
  if(!cookState) return;
  const box = $('#cookIngredients');
  if(!box) return;
  const d = cookState.dish;
  const factor = cookState.targetServings / Math.max(1, cookState.baseServings);
  const list = d.ingredients || [];
  if(!list.length){
    box.innerHTML = '<p class="hint">这道菜还没有添加食材</p>';
    return;
  }
  box.innerHTML = list.map((ing,i)=>`
    <label class="cook-ingredient" data-ci="${i}">
      <input type="checkbox" data-cook-check="${i}">
      <span>${esc(ing.name)}</span>
      <span class="ci-amount">${esc(scaleAmount(ing.amount, factor))}${factor!==1 ? ' · ×' + (Math.round(factor*100)/100) : ''}</span>
    </label>
  `).join('');
  $$('#cookIngredients [data-cook-check]').forEach(cb=>{
    cb.onchange = ()=>{
      const row = cb.closest('.cook-ingredient');
      if(row) row.classList.toggle('checked', cb.checked);
    };
  });
}
function cookServing(delta){
  if(!cookState) return;
  cookState.targetServings = Math.max(1, Math.min(20, cookState.targetServings + delta));
  const text = $('#cookServingText');
  if(text) text.textContent = cookState.targetServings + ' 人份';
  cookRenderIngredients();
}
function cookRenderStep(){
  if(!cookState) return;
  const step = cookState.steps[cookState.stepIndex];
  const meta = $('#cookStepMeta');
  if(meta) meta.textContent = '步骤 ' + (cookState.stepIndex + 1) + ' / ' + cookState.steps.length;
  const text = $('#cookStepText');
  if(text) text.textContent = step ? step.text : '';
  const wrap = $('#cookStepImageWrap');
  const img = $('#cookStepImage');
  if(wrap && img){
    if(step && step.image){
      img.src = step.image;
      wrap.style.display = 'block';
    }else{
      img.removeAttribute('src');
      wrap.style.display = 'none';
    }
  }
  const bar = $('#cookBar');
  if(bar) bar.style.width = (((cookState.stepIndex + 1) / cookState.steps.length) * 100) + '%';
  const prev = $('#cookPrev');
  if(prev) prev.disabled = cookState.stepIndex === 0;
  const next = $('#cookNext');
  if(next) next.textContent = cookState.stepIndex >= cookState.steps.length - 1 ? '完成并记录' : '下一步';
  cookResetTimer(0);
}
function recordCook(d, servings){
  const now = new Date();
  const date = TimeUtil.today();
  d.cookCount = (Number(d.cookCount) || 0) + 1;
  d.lastCookedAt = date;
  state.cookHistory = Array.isArray(state.cookHistory) ? state.cookHistory : [];
  state.cookHistory.push({
    id: uid(), dishId:d.id, dishName:d.name, date,
    at: now.toISOString(), servings: Number(servings) || 2
  });
  if(state.cookHistory.length > 300) state.cookHistory = state.cookHistory.slice(-300);
  save('history');
  renderDishes();
  if(typeof renderCookHistory === 'function') renderCookHistory();
}
function renderCookHistory(){
  const box = $('#cookHistoryList');
  if(!box) return;
  const list = (state.cookHistory || []).slice(-30).reverse();
  if(!list.length){
    box.innerHTML = '<p class="hint">还没有做饭记录。在菜品详情点「开始做饭」，完成后自动记录。</p>';
    return;
  }
  box.innerHTML = list.map(h=>{
    const at = h.at ? new Date(h.at) : null;
    const time = at && !isNaN(at.getTime())
      ? String(at.getHours()).padStart(2,'0') + ':' + String(at.getMinutes()).padStart(2,'0')
      : '';
    return `<div class="shopping-item" data-cook-history-dish="${esc(h.dishId||'')}" style="cursor:pointer">
      <span class="si-name">${esc(h.dishName)}</span>
      <span class="si-amount">${esc(h.date)}${time ? ' ' + time : ''} · ${h.servings||2} 人份</span>
    </div>`;
  }).join('');
  $$('#cookHistoryList [data-cook-history-dish]').forEach(el=>{
    el.onclick = ()=>{
      const id = el.dataset.cookHistoryDish;
      if(id && state.dishes.some(d=>d.id===id)) openDetail(id);
      else toast('菜品已删除');
    };
  });
}
$('#cookHistoryClear').onclick = async ()=>{
  if(!(state.cookHistory||[]).length){ toast('做饭历史已经是空的'); return; }
  const ok = await confirmDanger('清空做饭历史', '只会清除历史记录，不会删除菜品。', '清空');
  if(!ok) return;
  state.cookHistory = [];
  save('history');
  renderCookHistory();
  toast('已清空做饭历史');
};

async function openCookMode(id){
  const d = state.dishes.find(x=>x.id===id);
  if(!d){ toast('菜品不存在'); return; }
  const steps = parseCookSteps(d);
  cookState = {
    dish:d, steps, stepIndex:0,
    baseServings:Math.max(1, Number(d.servings)||2),
    targetServings:Math.max(1, Number(d.defaultServings) || Number(d.servings)||2),
    timerRemaining:0, timerRunning:false, timerEndAt:0
  };
  closeModal();
  const overlay = $('#cookOverlay');
  const name = $('#cookDishName');
  if(name) name.textContent = d.name;
  const st = $('#cookServingText');
  if(st) st.textContent = cookState.targetServings + ' 人份';
  if(overlay) overlay.classList.add('open');
  try{ if(window.AndroidBridge && AndroidBridge.setKeepScreenOn) AndroidBridge.setKeepScreenOn(true); }catch(e){ /* ignore */ }
  const familyWarn = $('#cookFamilyWarn');
  if(familyWarn){
    const hits = familyHits(d);
    if(hits.length){
      familyWarn.style.display = 'block';
      familyWarn.textContent = '⚠ ' + hits.map(x=>x.profile.name + '：' + x.hits.join('、')).join('；');
    }else{
      familyWarn.style.display = 'none';
      familyWarn.textContent = '';
    }
  }
  cookRenderStep();
  cookRenderIngredients();
  cookRenderTimer();
  try{
    if(navigator.wakeLock && navigator.wakeLock.request){
      cookWakeLock = await navigator.wakeLock.request('screen');
    }
  }catch(e){ /* ignore */ }
  log.info('进入做饭模式: ' + d.name);
}
function closeCookMode(){
  cookStopTimer();
  if(cookWakeLock){ try{ cookWakeLock.release(); }catch(e){ /* ignore */ } cookWakeLock = null; }
  const overlay = $('#cookOverlay');
  if(overlay) overlay.classList.remove('open');
  try{ if(window.AndroidBridge && AndroidBridge.setKeepScreenOn) AndroidBridge.setKeepScreenOn(false); }catch(e){ /* ignore */ }
  cookState = null;
}
$('#cookClose').onclick = closeCookMode;
$('#cookPrev').onclick = ()=>{
  if(!cookState) return;
  if(cookState.stepIndex > 0){ cookState.stepIndex--; cookRenderStep(); }
};
$('#cookNext').onclick = ()=>{
  if(!cookState) return;
  if(cookState.stepIndex < cookState.steps.length - 1){
    cookState.stepIndex++;
    cookRenderStep();
    return;
  }
  const dish = cookState.dish;
  const servings = cookState.targetServings;
  recordCook(dish, servings);
  closeCookMode();
  toast('已完成并记录：' + dish.name);
};
$('#cookServingMinus').onclick = ()=>cookServing(-1);
$('#cookServingPlus').onclick = ()=>cookServing(1);
$('#cookTimerToggle').onclick = cookTimerToggle;
$('#cookTimerReset').onclick = ()=>{ cookResetTimer(0); };
$('#cookSpeak').onclick = ()=>{
  const step = cookState && cookState.steps[cookState.stepIndex];
  if(!step) return;
  try{ if(window.AndroidBridge && AndroidBridge.speakText) AndroidBridge.speakText(step.text); else toast(step.text); }catch(e){ toast('语音不可用'); }
};
$('#cookSpeakStop').onclick = ()=>{ try{ if(window.AndroidBridge && AndroidBridge.stopSpeakText) AndroidBridge.stopSpeakText(); }catch(e){ /* ignore */ } };
$$('#cookOverlay [data-cook-min]').forEach(btn=>{
  btn.onclick = ()=>{
    cookResetTimer((Number(btn.dataset.cookMin) || 5) * 60);
    cookTimerToggle();
  };
});



