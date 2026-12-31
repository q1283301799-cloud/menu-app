/* v3.155 随机摇菜 / 权重 / 今日随机域（从 stats-plan.js 拆出） */
/* v3.155 随机 / 计划 / 周计划 / 购物 / 库存域（从 app-core.js 拆出，随 app-core 之后加载） */
/* =========================================================
   随机摇菜（防抖，避免疯狂点击）
   ========================================================= */
let randNum = 5;
let pickedIds = [];

function renderRandChips(){
  const el = $('#randChips');
  const checked = new Set($$('.chip.on', el).map(b=>b.dataset.cat));
  el.innerHTML = state.cats.length
    ? state.cats.map(c=>`<button class="chip ${checked.has(c)?'on':''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')
    : '<span class="empty">暂无分类</span>';
  $$('.chip', el).forEach(b=>{
    b.onclick = ()=>b.classList.toggle('on');
  });
  renderWeights();
}

function renderWeights(){
  const box = $('#weightBox');
  if(!box) return;
  if(!appCfg.catWeights || typeof appCfg.catWeights !== 'object') appCfg.catWeights = {};
  if(!state.cats.length){
    box.innerHTML = '<span class="empty">暂无分类</span>';
    return;
  }
  box.innerHTML = state.cats.map(cat=>{
    if(!Number.isFinite(Number(appCfg.catWeights[cat]))) appCfg.catWeights[cat] = 1;
    return `<div class="weight-row">
      <span class="wname">${esc(cat)}</span>
      <input type="number" min="0" max="100" step="1" data-weight="${esc(cat)}" value="${Number(appCfg.catWeights[cat])}">
    </div>`;
  }).join('');
  $$('#weightBox input[data-weight]').forEach(input=>{
    input.onchange = ()=>{
      const result = validateNumberInput(input.value, {
        min: 0, max: 100, allowEmpty: false, fieldName: '权重'
      });
      if(!result.ok){
        toast(result.msg);
        input.value = appCfg.catWeights[input.dataset.weight] ?? 1;
        return;
      }
      appCfg.catWeights[input.dataset.weight] = result.value;
      saveCfg();
      syncWeightInputs();
    };
  });
}

function renderCatWeightBox(boxId){
  const selector = boxId.startsWith('#') ? boxId : '#' + boxId;
  const box = $(selector);
  if(!box) return;
  if(!appCfg.catWeights || typeof appCfg.catWeights !== 'object') appCfg.catWeights = {};
  if(!state.cats.length){
    box.innerHTML = '<span class="empty">暂无分类</span>';
    return;
  }
  box.innerHTML = state.cats.map(cat=>{
    if(!Number.isFinite(Number(appCfg.catWeights[cat]))) appCfg.catWeights[cat] = 1;
    return `<div class="weight-row">
      <span class="wname">${esc(cat)}</span>
      <input type="number" min="0" max="100" step="1" data-cat-weight="${esc(cat)}" value="${Number(appCfg.catWeights[cat])}">
    </div>`;
  }).join('');
  $$(`${selector} input[data-cat-weight]`).forEach(input=>{
    input.onchange = ()=>{
      const result = validateNumberInput(input.value, {
        min: 0, max: 100, allowEmpty: false, fieldName: '权重'
      });
      if(!result.ok){
        toast(result.msg);
        input.value = appCfg.catWeights[input.dataset.catWeight] ?? 1;
        return;
      }
      appCfg.catWeights[input.dataset.catWeight] = result.value;
      saveCfg();
      syncWeightInputs();
    };
  });
}

function syncWeightInputs(){
  if(!appCfg.catWeights) return;
  $$('input[data-weight],input[data-cat-weight]').forEach(input=>{
    const cat = input.dataset.catWeight || input.dataset.weight;
    const value = appCfg.catWeights[cat] ?? 1;
    if(String(input.value) !== String(value)) input.value = value;
  });
}

function resetAllWeights(){
  appCfg.catWeights = {};
  state.cats.forEach(cat=>{ appCfg.catWeights[cat] = 1; });
  saveCfg();
  syncWeightInputs();
  renderWeights();
  renderCatWeightBox('mealWeightBox');
  renderCatWeightBox('weekWeightBox');
}

$('#resetWeights').onclick = ()=>{
  resetAllWeights();
  toast('已恢复平均权重');
};
$('#mealWeightsReset').onclick = ()=>{
  resetAllWeights();
  toast('已恢复平均权重');
};
$('#weekWeightsReset').onclick = ()=>{
  resetAllWeights();
  toast('已恢复平均权重');
};

$('#minus').onclick = ()=>{ randNum=Math.max(1,randNum-1); $('#randNum').textContent=randNum; };
$('#plus').onclick  = ()=>{ randNum=Math.min(20,randNum+1); $('#randNum').textContent=randNum; };

/**
 * 按品类权重分配总餐品数：
 * 1. 先按权重算出各分类配额（最大余数法）；
 * 2. 分类菜品不足时，把缺口按剩余容量补给其他分类；
 * 3. 仍有缺口则从全池补足，保证总道数。
 */
function pickWeightedMenu(pool, total, weights){
  const wanted = Math.floor(Number(total) || 0);
  if(wanted <= 0) return [];
  const target = Math.min(wanted, pool.length);
  if(!target) return [];
  const groups = {};
  pool.forEach(d=>{
    const cat = d.cat || '未分类';
    (groups[cat] = groups[cat] || []).push(d);
  });
  const cats = Object.keys(groups).filter(cat=>groups[cat].length);
  if(!cats.length) return [];

  let active = cats.map(cat=>({
    cat,
    weight: Math.max(0, Number(weights[cat]) || 0)
  }));
  let sum = active.reduce((s,e)=>s + e.weight, 0);
  if(sum <= 0){
    active = active.map(e=>({ ...e, weight: 1 }));
    sum = active.length;
  }

  const exact = active.map(e=>target * e.weight / sum);
  const quotas = exact.map(v=>Math.floor(v));
  let assigned = quotas.reduce((s,v)=>s+v, 0);
  const remainders = exact.map((v,i)=>({ i, frac: v - quotas[i] }))
    .sort((a,b)=>b.frac - a.frac);
  let k = 0;
  while(assigned < target && remainders.length){
    quotas[remainders[k % remainders.length].i]++;
    assigned++;
    k++;
  }

  const picked = [];
  let leftover = 0;
  active.forEach((entry, i)=>{
    const group = shuffle(groups[entry.cat]);
    const take = Math.min(quotas[i], group.length);
    picked.push(...group.slice(0, take));
    leftover += quotas[i] - take;
  });

  while(leftover > 0){
    const used = new Set(picked.map(d=>d.id));
    const candidates = [];
    active.forEach(entry=>{
      const remaining = groups[entry.cat].filter(d=>!used.has(d.id));
      if(remaining.length) candidates.push(remaining);
    });
    if(!candidates.length) break;
    const remaining = candidates[Math.floor(Math.random() * candidates.length)];
    picked.push(remaining[Math.floor(Math.random() * remaining.length)]);
    leftover--;
  }

  // 权重分类容量不够或 0 权重太多时，从全池补足总道数
  if(picked.length < target){
    const used = new Set(picked.map(d=>d.id));
    const rest = shuffle(pool.filter(d=>!used.has(d.id)));
    picked.push(...rest.slice(0, target - picked.length));
  }
  return shuffle(picked).slice(0, target);
}

function getRecentDishIds(days=3){
  const ids = new Set();
  try{
    for(let i=0;i<days;i++){
      const date = TimeUtil.addDays(TimeUtil.today(), -i);
      const p = state.plans[date];
      if(!p) continue;
      ['breakfast','lunch','dinner'].forEach(k=>{
        (p[k]||[]).forEach(id=>ids.add(id));
      });
    }
  }catch(e){ log.warn('获取最近菜品失败: ' + (e.message||e)); }
  return ids;
}

const shakeBtnHandler = async ()=>{
  currentAction = '生成随机菜单';
  await safeRun('生成随机菜单', async ()=>{
    const cats = $$('#randChips .chip.on').map(b=>b.dataset.cat);
    const favOnly = $('#randFavOnly').checked;
    const avoidRecent = $('#randAvoidRecent').checked;
    const recentIds = avoidRecent ? getRecentDishIds(3) : new Set();

    let pool = state.dishes.filter(d=>{
      if(cats.length && !cats.includes(d.cat)) return false;
      if(favOnly && !d.favorite) return false;
      return true;
    });
    if(avoidRecent && pool.length > 1){
      const filtered = pool.filter(d=>!recentIds.has(d.id));
      if(filtered.length) pool = filtered;
    }
    if(!pool.length){ toast('没有可摇的菜'); log.warn('摇菜池为空'); return; }

    const chosen = pickWeightedMenu(pool, randNum, appCfg.catWeights || {});
    if(!chosen.length){ toast('没有可摇的菜'); return; }
    pickedIds = chosen.map(d=>d.id);

    const res = $('#result');
    $('#addRow').style.display = 'none';
    let ticks = 0;
    const timer = setInterval(()=>{
      try{
        const r = pool[Math.floor(Math.random()*pool.length)];
        res.innerHTML = `<div class="rcard roll">${esc(r.name)}</div>`;
        if(++ticks > 10){
          clearInterval(timer);
          res.innerHTML = chosen.map(d=>`
            <div class="rcard">
              <b>${esc(d.name)}</b>
              <span>${esc(d.cat||'未分类')}${d.favorite?' ★':''}</span>
            </div>`).join('');
          $('#addRow').style.display = 'flex';
          if(chosen.length < randNum) toast(`菜品不足，已生成 ${chosen.length} 道`);
          log.info(`随机菜单（${chosen.length} 道）: ` + chosen.map(d=>d.name).join('、'));
        }
      }catch(e){
        clearInterval(timer);
        log.error('摇菜动画异常: ' + (e.message||e));
        showCrashFallback(e);
      }
    }, 70);
  });
};
$('#shakeBtn').onclick = throttle(shakeBtnHandler, 800);

$('#addRow').addEventListener('click', e=>{
  const b = e.target.closest('[data-add]');
  if(!b || !pickedIds.length) return;
  const date = $('#date').value || TimeUtil.today();
  const p = getPlan(date);
  const added = addToPlan(p, b.dataset.add, pickedIds);
  save('plans'); renderMeals(); renderWeek();
  toast(added ? '已加入' + MEALS.find(m=>m[0]===b.dataset.add)[1] : '已经在里面了');
  log.info('加入菜单: ' + b.dataset.add + ' · ' + added + ' 道');
});

