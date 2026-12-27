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

/* =========================================================
   一日三餐
   ========================================================= */
const MEALS = [['breakfast','早餐'],['lunch','午餐'],['dinner','晚餐']];

function addToPlan(plan, key, ids){
  let added = 0;
  (ids || []).forEach(id=>{
    if(!plan[key].includes(id)){ plan[key].push(id); added++; }
  });
  return added;
}

function getPlan(date){
  if(!state.plans[date]) state.plans[date] = { breakfast:[], lunch:[], dinner:[] };
  const p = state.plans[date];
  p.breakfast = [...new Set(p.breakfast || [])];
  p.lunch     = [...new Set(p.lunch     || [])];
  p.dinner    = [...new Set(p.dinner    || [])];
  return p;
}
const RANDOM_MEAL_DEFAULTS = { total: 5, breakfast: 1, lunch: 2, dinner: 2 };

function ensureRandomSettings(){
  ['mealRandom', 'weekRandom'].forEach(key=>{
    if(!appCfg[key] || typeof appCfg[key] !== 'object') appCfg[key] = { ...RANDOM_MEAL_DEFAULTS };
    ['total', 'breakfast', 'lunch', 'dinner'].forEach(field=>{
      if(!Number.isFinite(Number(appCfg[key][field]))) appCfg[key][field] = RANDOM_MEAL_DEFAULTS[field];
    });
  });
}

function readRandomSettings(prefix){
  ensureRandomSettings();
  const raw = appCfg[prefix];
  return {
    total: Math.max(1, Math.min(20, Math.round(Number(raw.total) || 5))),
    breakfast: Math.max(0, Math.min(20, Math.round(Number(raw.breakfast) || 0))),
    lunch: Math.max(0, Math.min(20, Math.round(Number(raw.lunch) || 0))),
    dinner: Math.max(0, Math.min(20, Math.round(Number(raw.dinner) || 0)))
  };
}

function validRandomSettings(prefix){
  const s = readRandomSettings(prefix);
  if(s.breakfast + s.lunch + s.dinner !== s.total){
    toast('早餐 + 午餐 + 晚餐必须等于总数');
    return null;
  }
  return s;
}

function updateRandomSum(prefix, ids){
  const total = Number($(ids.total).value) || 0;
  const b = Number($(ids.breakfast).value) || 0;
  const l = Number($(ids.lunch).value) || 0;
  const d = Number($(ids.dinner).value) || 0;
  const sum = b + l + d;
  const hint = $(ids.hint);
  if(hint){
    const label = prefix === 'mealRandom' ? '总数' : '单日总数';
    hint.textContent = `三餐合计 ${sum} 道 / ${label} ${total} 道`;
    hint.classList.toggle('err', sum !== total);
  }
}

function bindRandomSettings(prefix, ids){
  ensureRandomSettings();
  const cfg = appCfg[prefix];
  const fields = [
    ['total', ids.total],
    ['breakfast', ids.breakfast],
    ['lunch', ids.lunch],
    ['dinner', ids.dinner]
  ];
  fields.forEach(([key, id])=>{
    const input = $(id);
    if(input) input.value = cfg[key];
  });
  const save = ()=>{
    fields.forEach(([key, id])=>{
      const input = $(id);
      if(!input) return;
      const value = Math.round(Number(input.value));
      if(!Number.isFinite(value)) return;
      const min = key === 'total' ? 1 : 0;
      cfg[key] = Math.max(min, Math.min(20, value));
      input.value = cfg[key];
    });
    saveCfg();
    updateRandomSum(prefix, ids);
  };
  fields.forEach(([key, id])=>{
    const input = $(id);
    if(!input) return;
    input.oninput = ()=>updateRandomSum(prefix, ids);
    input.onchange = save;
  });
  updateRandomSum(prefix, ids);
}

function initRandomSettings(){
  bindRandomSettings('mealRandom', {
    total: '#mealTotal', breakfast: '#mealB', lunch: '#mealL', dinner: '#mealD',
    hint: '#mealSumHint'
  });
  bindRandomSettings('weekRandom', {
    total: '#weekTotal', breakfast: '#weekB', lunch: '#weekL', dinner: '#weekD',
    hint: '#weekSumHint'
  });
}

function renderMealSettings(){
  renderCatWeightBox('mealWeightBox');
}

function renderWeekSettings(){
  renderCatWeightBox('weekWeightBox');
}

/* v3.148 临期食材优先：返回快过期/已过期库存的归一化名称，用来优先安排含这些食材的菜 */
function expiringPantryNames(soonDays){
  const limit = Number.isFinite(Number(soonDays)) ? Number(soonDays) : 3;
  return (state.pantry || []).filter(p=>{
    const d = pantryDaysLeft(p && p.expiry);
    return d !== null && d <= limit;
  }).map(p=>pantryNormalize(p && p.name)).filter(Boolean);
}
function dishMatchesPantry(d, names){
  if(!d || !Array.isArray(d.ingredients) || !names || !names.length) return false;
  return d.ingredients.some(ing=>{
    const n = pantryNormalize(ing && ing.name);
    if(!n) return false;
    return names.some(pn=> n === pn || n.includes(pn) || pn.includes(n));
  });
}
function generateDayPlan(date, settings){
  const plan = { breakfast: [], lunch: [], dinner: [] };
  const used = new Set();
  let actual = 0;
  const preferExpiring = !!(appCfg && appCfg.preferExpiring);
  const expNames = preferExpiring ? expiringPantryNames((state.household && state.household.soonDays) || 3) : [];
  [['breakfast', settings.breakfast], ['lunch', settings.lunch], ['dinner', settings.dinner]]
    .forEach(([key, count])=>{
      if(count <= 0) return;
      const pool = state.dishes.filter(d=>!used.has(d.id));
      if(!pool.length) return;
      let chosen = [];
      if(expNames.length){
        const expPool = shuffle(pool.filter(d=>dishMatchesPantry(d, expNames)));
        chosen = expPool.slice(0, count);
      }
      if(chosen.length < count){
        const taken = new Set(chosen.map(d=>d.id));
        const restPool = pool.filter(d=>!taken.has(d.id));
        if(restPool.length){
          chosen = chosen.concat(pickWeightedMenu(restPool, count - chosen.length, appCfg.catWeights || {}));
        }
      }
      plan[key] = chosen.map(d=>d.id);
      chosen.forEach(d=>used.add(d.id));
      actual += chosen.length;
    });
  return { plan, actual };
}

function applyDayPlan(date, plan){
  const p = getPlan(date);
  p.breakfast = plan.breakfast;
  p.lunch = plan.lunch;
  p.dinner = plan.dinner;
}

function randomToday(){
  currentAction = '随机三餐';
  if(!state.dishes.length){ toast('菜品库是空的'); return; }
  const settings = validRandomSettings('mealRandom');
  if(!settings) return;
  const date = $('#date').value || TimeUtil.today();
  if(isPlanLocked(date)){ toast(date + ' 已锁定，请先解锁再随机'); return; }
  const { plan, actual } = generateDayPlan(date, settings);
  applyDayPlan(date, plan);
  save('plans'); renderMeals(); renderWeek();
  if(actual < settings.total) toast(`菜品不足，已生成 ${actual} 道`);
  else toast(`已生成当日 ${actual} 道菜单`);
  log.info(`随机三餐: ${date} · ${actual} 道`);
}

async function randomWeek(){
  currentAction = '整周随机生成';
  if(!state.dishes.length){ toast('菜品库是空的'); return; }
  const settings = validRandomSettings('weekRandom');
  if(!settings) return;
  const start = weekStart;
  const lockedDays = Array.from({length:7}, (_,i)=>TimeUtil.addDays(start, i)).filter(isPlanLocked);
  const unlockedCount = 7 - lockedDays.length;
  if(!unlockedCount){ toast('本周所有日期都已锁定，请先解锁'); return; }
  const ok = await confirmDanger('整周随机生成', '会覆盖本周未锁定的 ' + unlockedCount + ' 天菜单' + (lockedDays.length ? '（已锁定 ' + lockedDays.length + ' 天将跳过）' : '') + '，确定继续？', '生成');
  if(!ok) return;
  let total = 0;
  for(let i=0;i<7;i++){
    const date = TimeUtil.addDays(start, i);
    if(isPlanLocked(date)) continue;
    const { plan, actual } = generateDayPlan(date, settings);
    applyDayPlan(date, plan);
    total += actual;
  }
  save('plans'); renderWeek(); renderMeals();
  if(total < settings.total * unlockedCount) toast(`部分日期菜品不足，共生成 ${total} 道` + (lockedDays.length ? '（跳过锁定 ' + lockedDays.length + ' 天）' : ''));
  else toast('已生成整周菜单' + (lockedDays.length ? '（跳过锁定 ' + lockedDays.length + ' 天）' : ''));
  log.info(`整周随机生成: ${start} 起 · ${total} 道`);
}

function renderMeals(){
  try{
    renderMealSettings();
    const date = $('#date').value || TimeUtil.today();
    $('#date').value = date;
    const p = getPlan(date);
    $('#meals').innerHTML = MEALS.map(([k,label])=>{
      const ids = p[k];
      const items = ids.length
        ? ids.map((id,i)=>{
            const d = state.dishes.find(x=>x.id===id);
            if(!d) return '';
            return `<span class="pill" data-detail="${id}">
              ${esc(d.name)}${d.favorite?' ★':''}
              <button class="x" data-rm="${k}:${i}">×</button>
            </span>`;
          }).join('')
        : '<span class="empty">未安排</span>';
      return `<div class="meal">
        <div class="meal-head">
          <b>${label}</b>
          <span class="sp"></span>
          <button class="mini" data-shake="${k}">摇一道</button>
          <button class="mini" data-pick="${k}">＋ 点菜</button>
        </div>
        <div class="pills">${items}</div>
      </div>`;
    }).join('');
  }catch(e){
    log.error('渲染三餐失败: ' + (e.message||e));
    $('#meals').innerHTML = '<p class="empty">加载失败，请查看日志</p>';
  }
}
$('#date').onchange = ()=>{ renderMeals(); renderWeek(); };
$('#meals').addEventListener('click', e=>{
  const rm = e.target.closest('[data-rm]');
  if(rm){
    e.stopPropagation();
    const [k, i] = rm.dataset.rm.split(':');
    const p = getPlan($('#date').value || TimeUtil.today());
    p[k].splice(+i, 1);
    save('plans'); renderMeals(); renderWeek();
    log.info('移除菜单项: ' + k + ' 第 ' + (i+1) + ' 项');
    return;
  }
  const sh = e.target.closest('[data-shake]');
  if(sh){
    if(!state.dishes.length){ toast('菜品库是空的'); return; }
    const d = state.dishes[Math.floor(Math.random()*state.dishes.length)];
    const p = getPlan($('#date').value || TimeUtil.today());
    const added = addToPlan(p, sh.dataset.shake, [d.id]);
    save('plans'); renderMeals(); renderWeek();
    toast(added ? '摇到：' + d.name : '已经在里面了');
    log.info('单餐摇到: ' + d.name);
    return;
  }
  const pk = e.target.closest('[data-pick]');
  if(pk){ openPicker(pk.dataset.pick); return; }
  const dt = e.target.closest('[data-detail]');
  if(dt){ openDetail(dt.dataset.detail); }
});
function openPicker(mealKey){
  const label = MEALS.find(m=>m[0]===mealKey)[1];
  if(!state.dishes.length){
    openModal(`<h3>加入${label}</h3><p class="empty">菜品库还是空的</p>
      <div class="actions"><button class="btn" onclick="closeModal()">关闭</button></div>`);
    return;
  }
  const sorted = [...state.dishes].sort((a,b)=>{
    if(a.favorite !== b.favorite) return b.favorite - a.favorite;
    return (b.rating||0) - (a.rating||0);
  });
  openModal(`
    <h3>加入${label}</h3>
    <div class="picklist">
      ${sorted.map(d=>`
        <button class="pick" data-id="${d.id}">
          <span class="pick-info">
            <span class="pick-name">
              ${esc(d.name)}
              ${d.favorite ? '<span class="fav-mark">★</span>' : ''}
            </span>
          </span>
          <em>${esc(d.cat||'未分类')}${d.rating ? ' · ' + '★'.repeat(d.rating) : ''}</em>
        </button>`).join('')}
    </div>
    <div class="actions">
      <button class="btn" onclick="closeModal()">关闭</button>
    </div>
  `);
  $$('#sheet .pick').forEach(b=>{
    b.onclick = ()=>{
      const p = getPlan($('#date').value || TimeUtil.today());
      const added = addToPlan(p, mealKey, [b.dataset.id]);
      save('plans'); renderMeals(); renderWeek(); closeModal();
      toast(added ? '已加入' + label : '已经在里面了');
      log.info('点菜加入: ' + label + ' · ' + b.dataset.id);
    };
  });
}
$('#autoBtn').onclick = randomToday;
$('#mealRandomBtn').onclick = randomToday;
/* =========================================================
   一周计划
   ========================================================= */
let weekStart = TimeUtil.mondayOf(TimeUtil.today());
let weekDragDate = '';
function planLocks(){ if(!Array.isArray(state.planLocks)) state.planLocks = []; return state.planLocks; }
function isPlanLocked(date){ return planLocks().includes(date); }
function togglePlanLock(date){
  if(!date) return false;
  const locks = planLocks();
  const idx = locks.indexOf(date);
  if(idx >= 0){ locks.splice(idx, 1); save('plans'); toast('已解锁 ' + date); return false; }
  locks.push(date);
  if(locks.length > 60) state.planLocks = locks.slice(-60);
  save('plans'); toast('已锁定 ' + date + '（整周随机生成会跳过）'); return true;
}
function swapWeekDays(fromDate, toDate){
  if(!fromDate || !toDate || fromDate === toDate) return false;
  if(isPlanLocked(fromDate) || isPlanLocked(toDate)){ toast('已锁定的日期不能交换，请先解锁'); return false; }
  pushSnapshot('交换周计划前');
  const a = state.plans[fromDate] ? clone(state.plans[fromDate]) : { breakfast:[], lunch:[], dinner:[] };
  const b = state.plans[toDate] ? clone(state.plans[toDate]) : { breakfast:[], lunch:[], dinner:[] };
  state.plans[fromDate] = b; state.plans[toDate] = a;
  save('plans'); renderWeek(); renderMeals();
  toast('已交换 ' + fromDate.slice(5) + ' 与 ' + toDate.slice(5) + ' 的菜单');
  log.info('交换周计划: ' + fromDate + ' <-> ' + toDate);
  return true;
}
function renderWeek(){
  try{
    renderWeekSettings();
    const start = weekStart;
    const days = [];
    for(let i=0;i<7;i++){
      const date = TimeUtil.addDays(start, i);
      const p = state.plans[date] || { breakfast:[], lunch:[], dinner:[] };
      const count = (p.breakfast||[]).length + (p.lunch||[]).length + (p.dinner||[]).length;
      days.push({ date, count, wd: TimeUtil.weekday(date) });
    }
    const todayStr = TimeUtil.today();
    const locks = planLocks();
    $('#weekGrid').innerHTML = days.map(day=>{
      const locked = locks.includes(day.date);
      return `
      <div class="week-day ${day.date===todayStr?'today':''} ${day.count>0?'has-plan':''} ${locked?'plan-locked':''}" data-date="${day.date}" draggable="true" title="拖动到另一天可交换整日菜单">
        <div class="wd-name">周${day.wd}<button class="mini week-lock" type="button" data-week-lock="${day.date}" aria-label="${locked?'解锁':'锁定'}${day.date}" title="${locked?'已锁定：随机不覆盖':'锁定该日'}">${locked?'🔒':'🔓'}</button></div>
        <div class="wd-date">${day.date.slice(5)}</div>
        <div class="wd-count">${day.count ? day.count+'道' : '—'}${locked?' · 锁定':''}</div>
      </div>`;
    }).join('');
    $$('#weekGrid .week-day').forEach(el=>{
      el.onclick = (e)=>{
        const lockBtn = e.target.closest('[data-week-lock]');
        if(lockBtn){ e.stopPropagation(); togglePlanLock(lockBtn.dataset.weekLock); renderWeek(); return; }
        const date = el.dataset.date;
        $('#date').value = date;
        currentPage = 'plan';
        $$('.seg button').forEach(b=>b.classList.toggle('on', b.dataset.view==='plan'));
        $$('.view').forEach(v=>v.classList.toggle('on', v.id==='v-plan'));
        renderMeals();
      };
      el.ondragstart = e=>{
        const date = el.dataset.date;
        if(isPlanLocked(date)){ e.preventDefault(); toast('该日期已锁定，不能拖动'); return; }
        weekDragDate = date;
        try{ e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', date); }catch(_e){ reportMenuError('stats-plan', _e); }
        el.classList.add('dragging');
      };
      el.ondragover = e=>{
        if(weekDragDate && weekDragDate !== el.dataset.date){ e.preventDefault(); el.classList.add('drag-over'); }
      };
      el.ondragleave = ()=>el.classList.remove('drag-over');
      el.ondrop = e=>{
        e.preventDefault(); el.classList.remove('drag-over');
        const from = weekDragDate || (e.dataTransfer && e.dataTransfer.getData('text/plain'));
        weekDragDate = '';
        if(from && from !== el.dataset.date) swapWeekDays(from, el.dataset.date);
      };
      el.ondragend = ()=>{ weekDragDate=''; el.classList.remove('dragging'); };
    });
    const summary = days.map(day=>{
      const p = state.plans[day.date];
      if(!p) return '';
      const names = [];
      ['breakfast','lunch','dinner'].forEach(k=>{
        (p[k]||[]).forEach(id=>{
          const d = state.dishes.find(x=>x.id===id);
          if(d) names.push(d.name);
        });
      });
      if(!names.length) return '';
      return `<div class="meal" style="margin-bottom:8px">
        <div class="meal-head" style="margin-bottom:6px">
          <b>周${day.wd} ${day.date.slice(5)}</b>
          <span class="sp"></span>
          <span style="font-size:12px;color:var(--muted)">${names.length} 道</span>
        </div>
        <div class="pills">
          ${names.map(n=>`<span class="pill" style="cursor:default;padding:5px 10px">${esc(n)}</span>`).join('')}
        </div>
      </div>`;
    }).filter(Boolean).join('');
    $('#weekDetail').innerHTML = summary
      ? `<div class="lbl" style="margin:16px 0 8px">本周菜单摘要</div>${summary}`
      : `<p class="empty" style="margin-top:20px;text-align:center">本周还没有安排菜单<br>点上方「整周随机生成」试试</p>`;
  }catch(e){
    log.error('渲染周计划失败: ' + (e.message||e));
    $('#weekGrid').innerHTML = '<p class="empty">加载失败，请查看日志</p>';
  }
}
$('#weekPrev').onclick = ()=>{ weekStart = TimeUtil.addDays(weekStart, -7); renderWeek(); };
$('#weekNext').onclick = ()=>{ weekStart = TimeUtil.addDays(weekStart, 7); renderWeek(); };
$('#weekToday').onclick = ()=>{ weekStart = TimeUtil.mondayOf(TimeUtil.today()); renderWeek(); };
$('#weekRandom').onclick = randomWeek;
$('#weekRandomPanel').onclick = randomWeek;
$('#weekClear').onclick = async ()=>{
  currentAction = '清空本周';
  const ok = await confirmDanger('清空本周菜单', '会清空本周所有三餐安排，确定继续？', '清空');
  if(!ok) return;
  const start = weekStart;
  for(let i=0;i<7;i++){
    const date = TimeUtil.addDays(start, i);
    state.plans[date] = { breakfast:[], lunch:[], dinner:[] };
  }
  save('plans'); renderWeek(); renderMeals();
  toast('已清空本周');
  log.info('清空本周菜单: ' + start + ' 起');
};

/* =========================================================
   购物清单
   ========================================================= */
let shopChecked = {};
try { shopChecked = safeParseJSON(safeLS.get(SHOP_CHECK_KEY), {}); }catch(e){ shopChecked = {}; }
function saveShopChecked(){
  safeLS.set(SHOP_CHECK_KEY, JSON.stringify(shopChecked));
}
function getShoppingRange(){
  const range = $('#shopRange').value;
  const dates = [];
  if(range === 'today'){
    dates.push(TimeUtil.today());
  }else if(range === 'week'){
    const start = TimeUtil.mondayOf(TimeUtil.today());
    for(let i=0;i<7;i++) dates.push(TimeUtil.addDays(start, i));
  }else if(range === 'next7'){
    for(let i=0;i<7;i++) dates.push(TimeUtil.addDays(TimeUtil.today(), i));
  }
  return dates;
}
function collectIngredients(dates){
  const map = {};
  const dishById = new Map((state.dishes||[]).map(d=>[d.id, d]));
  dates.forEach(date=>{
    const p = state.plans[date];
    if(!p) return;
    ['breakfast','lunch','dinner'].forEach(k=>{
      (p[k]||[]).forEach(id=>{
        const d = dishById.get(id);
        if(!d || !d.ingredients) return;
        const baseS = Math.max(1, Number(d.servings) || 2);
        const targetS = Math.max(1, Number(d.defaultServings) || baseS);
        const factor = targetS / baseS;
        d.ingredients.forEach(ing=>{
          const name = (ing.name||'').trim();
          if(!name) return;
          if(!map[name]) map[name] = { amounts: new Set(), dishes: new Set() };
          const amt = ing.amount ? (factor !== 1 ? normalizeAmount(ing.amount, factor) : ing.amount) : '';
          if(amt) map[name].amounts.add(amt);
          map[name].dishes.add(d.name);
        });
      });
    });
  });
  const manual = (state.shop && Array.isArray(state.shop.custom)) ? state.shop.custom : [];
  manual.forEach(it=>{
    if(!it || typeof it !== 'object') return;
    const name = String(it.name || '').trim();
    if(!name) return;
    if(!map[name]) map[name] = { amounts: new Set(), dishes: new Set(), manual: true };
    if(it.amount) map[name].amounts.add(String(it.amount).trim());
    map[name].dishes.add('手动添加');
  });
  return map;
}

function dietSettings(){
  if(!state.diet || typeof state.diet !== 'object') state.diet = { allergens:[], avoid:[] };
  if(!Array.isArray(state.diet.allergens)) state.diet.allergens = [];
  if(!Array.isArray(state.diet.avoid)) state.diet.avoid = [];
  return state.diet;
}
let _dietKwCache = { sig:'', list:[] };
function dietKeywords(){
  const diet = dietSettings();
  const sig = diet.allergens.join(',') + '|' + diet.avoid.join(',');
  if(_dietKwCache.sig === sig) return _dietKwCache.list;
  const list = [...new Set([...diet.allergens, ...diet.avoid].map(x=>String(x||'').trim()).filter(Boolean))];
  _dietKwCache = { sig, list };
  return list;
}
function dishDietHits(d){
  const kws = dietKeywords();
  if(!kws.length) return [];
  if(!d || !Array.isArray(d.ingredients)) return [];
  const text = d.ingredients.map(i=>String(i.name||'')).join(' ');
  if(!text) return [];
  return kws.filter(k=>text.includes(k)).slice(0, 6);
}
function plannedDishes(dates){
  const seen = new Set();
  const out = [];
  dates.forEach(date=>{
    const p = state.plans[date];
    if(!p) return;
    ['breakfast','lunch','dinner'].forEach(k=>{
      (p[k]||[]).forEach(id=>{
        if(seen.has(id)) return;
        const d = state.dishes.find(x=>x.id===id);
        if(d){ seen.add(id); out.push(d); }
      });
    });
  });
  return out;
}
function renderShoppingSafety(dates){
  const box = $('#shopSafety');
  if(!box) return;
  const keywords = dietKeywords();
  const hasProfiles = (state.profiles||[]).length > 0;
  if(!keywords.length && !hasProfiles){
    box.innerHTML = '';
    return;
  }
  const hits = [];
  const family = [];
  plannedDishes(dates).forEach(d=>{
    const matched = dishDietHits(d);
    if(matched.length) hits.push({ dish:d.name, matched });
    familyHits(d).forEach(x=>family.push({ dish:d.name, profile:x.profile.name, matched:x.hits }));
  });
  const settingText = [
    keywords.length ? '我的忌口：' + keywords.join('、') : '',
    hasProfiles ? '家庭档案：' + (state.profiles||[]).map(p=>p.name).join('、') : ''
  ].filter(Boolean).join('；');
  if(!hits.length && !family.length){
    box.innerHTML = `<div class="card safety-card" style="margin-bottom:12px">
      <b style="font-size:13px">✓ 本次菜单未命中已设置的忌口/过敏原</b>
      <p class="hint" style="margin:6px 0 0">${esc(settingText)}。仅按食材名称匹配，仍请自行核对配料表。</p>
    </div>`;
    return;
  }
  const lines = [];
  hits.forEach(h=>lines.push(esc(h.dish) + '：含 <b>' + esc(h.matched.join('、')) + '</b>'));
  family.forEach(h=>lines.push(esc(h.dish) + ' → ' + esc(h.profile) + '：含 <b>' + esc(h.matched.join('、')) + '</b>'));
  box.innerHTML = `<div class="card safety-card" style="margin-bottom:12px">
    <b style="font-size:13px">⚠ 忌口 / 过敏原提醒</b>
    <div class="safety-list">${lines.join('<br>')}</div>
    <p class="hint" style="margin:6px 0 0">只按食材名称匹配，不能替代配料表/医生建议。</p>
  </div>`;
}
function loadDietUI(){
  const diet = dietSettings();
  const a = $('#dietAllergens');
  const b = $('#dietAvoid');
  if(a) a.value = diet.allergens.join(', ');
  if(b) b.value = diet.avoid.join(', ');
}
function parseDietInput(value){
  return [...new Set(String(value||'').split(/[,，、\s]+/).map(x=>x.trim()).filter(Boolean))].slice(0, 30);
}
$('#dietSave').onclick = ()=>{
  const a = parseDietInput($('#dietAllergens').value);
  const b = parseDietInput($('#dietAvoid').value);
  state.diet = { allergens:a, avoid:b };
  save('diet');
  loadDietUI();
  renderDishes();
  renderShopping();
  toast('忌口/过敏原设置已保存');
};
$$('#dietQuick [data-diet-quick]').forEach(btn=>{
  btn.onclick = ()=>{
    const value = btn.dataset.dietQuick;
    const input = $('#dietAllergens');
    const list = parseDietInput(input.value);
    if(!list.includes(value)) list.push(value);
    input.value = list.join(', ');
  };
});

function pantryNormalize(name){
  return String(name||'').toLowerCase().replace(/\s+/g,'').replace(/[（(].*?[)）]/g,'').trim();
}
function pantryMatch(name){
  const n = pantryNormalize(name);
  if(!n) return false;
  return (state.pantry||[]).some(p=>{
    const pn = pantryNormalize(p.name);
    return pn && pn === n;
  });
}
function pantryDaysLeft(expiry){
  if(!expiry || !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) return null;
  const today = new Date(TimeUtil.today() + 'T00:00:00');
  const target = new Date(expiry + 'T00:00:00');
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}
function renderPantry(){
  const box = $('#pantryList');
  if(!box) return;
  const list = (state.pantry || []).slice().sort((a,b)=>{
    if(!a.expiry && !b.expiry) return a.name.localeCompare(b.name,'zh');
    if(!a.expiry) return 1;
    if(!b.expiry) return -1;
    return a.expiry.localeCompare(b.expiry);
  });
  const expired = list.filter(p=>{const d=pantryDaysLeft(p.expiry); return d!==null&&d<0;}).length;
  const soon = list.filter(p=>{const d=pantryDaysLeft(p.expiry); return d!==null&&d>=0&&d<=3;}).length;
  const summary = $('#pantrySummary');
  if(summary) summary.textContent = list.length ? (list.length + ' 项' + (expired?' · 过期 '+expired:'') + (soon?' · 临期 '+soon:'')) : '';
  if(!list.length){
    box.innerHTML = '<p class="hint">还没有库存。添加后购物清单会标注「家中已有」。</p>';
    return;
  }
  box.innerHTML = list.map(p=>{
    const days = pantryDaysLeft(p.expiry);
    let badge = '';
    if(days !== null){
      if(days < 0) badge = '<span class="pantry-badge expired">已过期</span>';
      else if(days <= 3) badge = '<span class="pantry-badge soon">剩 '+days+' 天</span>';
      else badge = '<span class="pantry-badge ok">'+days+' 天</span>';
    }
    return `<div class="pantry-item">
      <div><b>${esc(p.name)}</b><span class="pantry-amount">${esc(p.amount||'')}</span>${badge}</div>
      <span style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
        <button class="btn sm" data-pantry-use="${esc(p.id)}" type="button" aria-label="用掉一份库存">用掉</button>
        <button class="btn sm danger" data-pantry-del="${esc(p.id)}" type="button">删除</button>
      </span>
    </div>`;
  }).join('');
  $$('#pantryList [data-pantry-use]').forEach(btn=>{
    btn.onclick = ()=>{
      if(window.MenuGrowth && typeof window.MenuGrowth.consumePantry === 'function'){
        window.MenuGrowth.consumePantry(btn.dataset.pantryUse);
      }
    };
  });
  $$('#pantryList [data-pantry-del]').forEach(btn=>{
    btn.onclick = ()=>{
      state.pantry = (state.pantry||[]).filter(p=>p.id!==btn.dataset.pantryDel);
      save('pantry');
      renderPantry();
      renderShopping();
    };
  });
}
function addPantryItem(){
  const name = $('#pantryName').value.trim();
  const amount = $('#pantryAmount').value.trim();
  const expiry = $('#pantryExpiry').value;
  if(!name){ toast('请输入食材名'); return; }
  state.pantry = Array.isArray(state.pantry) ? state.pantry : [];
  if(state.pantry.length >= 300){ toast('库存最多 300 项'); return; }
  if(expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)){ toast('保质期格式不正确'); return; }
  state.pantry.push({
    id: uid(), name: name.slice(0,50), amount: amount.slice(0,30),
    expiry: expiry || '', addedAt: new Date().toISOString()
  });
  save('pantry');
  $('#pantryName').value = '';
  $('#pantryAmount').value = '';
  $('#pantryExpiry').value = '';
  renderPantry();
  renderShopping();
  toast('已添加库存：' + name);
}
$('#pantryAdd').onclick = addPantryItem;
$('#pantryName').addEventListener('keydown', e=>{ if(e.key==='Enter') addPantryItem(); });


/* 家庭档案：每个成员独立的过敏原/忌口 */
function profileKeywords(profile){
  return [...new Set([...(profile.allergens||[]), ...(profile.avoid||[])].map(x=>String(x||'').trim()).filter(Boolean))];
}
function profileHits(profile, dish){
  if(!profile || !dish || !Array.isArray(dish.ingredients)) return [];
  const text = dish.ingredients.map(i=>String(i.name||'')).join(' ');
  return profileKeywords(profile).filter(k=>text.includes(k));
}
function familyHits(dish){
  return (state.profiles||[]).map(p=>({ profile:p, hits:profileHits(p,dish) })).filter(x=>x.hits.length);
}
function renderProfiles(){
  const box = $('#profileList');
  if(!box) return;
  const list = state.profiles||[];
  if(!list.length){
    box.innerHTML = '<p class="hint">还没有家庭档案成员。</p>';
    return;
  }
  box.innerHTML = list.map(p=>`<div class="shopping-item" style="cursor:default">
    <span class="si-name">${esc(p.name)}</span>
    <span class="si-amount">${esc([...(p.allergens||[]),...(p.avoid||[])].join('、') || '未设置')}</span>
    <button class="btn sm" data-profile-edit="${esc(p.id)}" type="button">编辑</button>
    <button class="btn sm danger" data-profile-del="${esc(p.id)}" type="button">删除</button>
  </div>`).join('');
  $$('#profileList [data-profile-edit]').forEach(btn=>btn.onclick=()=>openProfileEditor(btn.dataset.profileEdit));
  $$('#profileList [data-profile-del]').forEach(btn=>btn.onclick=async()=>{
    const p = (state.profiles||[]).find(x=>x.id===btn.dataset.profileDel);
    if(!p) return;
    const ok = await confirmDanger('删除家庭档案', '确定删除成员「' + p.name + '」？', '删除');
    if(!ok) return;
    state.profiles = (state.profiles||[]).filter(x=>x.id!==p.id);
    save('profiles'); renderProfiles(); renderDishes(); renderShopping();
    toast('已删除成员');
  });
}
function parseProfileList(value){
  return [...new Set(String(value||'').split(/[,，、\s]+/).map(x=>x.trim()).filter(Boolean))].slice(0,20);
}
function openProfileEditor(id){
  const p = (state.profiles||[]).find(x=>x.id===id) || null;
  openModal(`<h3>${p?'编辑成员':'添加家庭成员'}</h3>
    <label>称呼<input type="text" id="profName" maxlength="30" value="${esc(p?p.name:'')}" placeholder="爸爸 / 妈妈 / 孩子"></label>
    <label>过敏原<span class="hint">逗号分隔</span><input type="text" id="profAllergens" maxlength="300" value="${esc(p?(p.allergens||[]).join(', '):'')}" placeholder="花生, 海鲜"></label>
    <label>忌口 / 不吃<span class="hint">逗号分隔</span><input type="text" id="profAvoid" maxlength="300" value="${esc(p?(p.avoid||[]).join(', '):'')}" placeholder="香菜, 辣"></label>
    <p class="hint">仅按食材名称匹配，不替代医生建议。</p>
    <div class="actions"><button class="btn" onclick="closeModal()">取消</button><button class="btn primary" id="profSave">保存</button></div>`);
  $('#profSave').onclick = ()=>{
    const name = $('#profName').value.trim();
    if(!name){ toast('请输入称呼'); return; }
    const data = {
      name: name.slice(0,30),
      allergens: parseProfileList($('#profAllergens').value),
      avoid: parseProfileList($('#profAvoid').value)
    };
    if(p) Object.assign(p, data);
    else state.profiles.push({ id:uid(), ...data });
    state.profiles = state.profiles.slice(0,20);
    save('profiles'); closeModal(); renderProfiles(); renderDishes(); renderShopping();
    toast('家庭档案已保存');
  };
}
$('#profileAdd').onclick = ()=>openProfileEditor(null);

const SHOP_GROUPS = [
  { key:'vegetable', name:'蔬菜 / 水果', words:['菜','葱','姜','蒜','椒','瓜','茄','豆','菇','萝卜','番茄','土豆','洋葱','芹','韭','菠菜','生菜','白菜','水果','苹果','香蕉','柠檬','橙','梨','莓','菇'] },
  { key:'meat', name:'肉类 / 海鲜', words:['鸡肉','鸭肉','牛','羊','猪','肉','鱼','虾','蟹','贝','排骨','培根','香肠','火腿','鱿鱼'] },
  { key:'seasoning', name:'调料 / 干货', words:['盐','糖','酱','醋','油','料酒','生抽','老抽','蚝油','胡椒','花椒','八角','桂皮','香叶','味精','鸡精','淀粉','面粉','香料','干'] },
  { key:'staple', name:'主食 / 蛋奶', words:['米','面','馒头','面包','粉','蛋','鸡','奶','芝士','黄油','酸奶'] }
];
function shopCategory(name){
  const n = String(name||'');
  for(const g of SHOP_GROUPS){ if(g.words.some(w=>n.includes(w))) return g.key; }
  return 'other';
}
function shopGroupName(key){
  const g = SHOP_GROUPS.find(x=>x.key===key);
  return g ? g.name : '其他';
}
function shopPrice(name){
  const prices = (state.shop && state.shop.prices) || {};
  const v = Number(prices[name]);
  return isFinite(v) && v > 0 ? v : 0;
}
function shopSumPrices(names){
  return (names||[]).reduce((sum,n)=>sum+shopPrice(n),0);
}
function updateShopTotal(total, budget){
  const el = $('#shopTotal');
  if(!el) return;
  const b = Number(budget) || 0;
  el.textContent = '合计 ¥' + total.toFixed(2) + (b ? ' / 预算 ¥' + b.toFixed(2) : '');
  el.style.color = b && total > b ? 'var(--danger)' : '';
}
function renderShopping(){
  try{
    const dates = getShoppingRange();
    const map = collectIngredients(dates);
    const netOn = shopNetPantryEnabled();
    const netCheckbox = $('#shopNetPantry'); if(netCheckbox) netCheckbox.checked = netOn;
    const pantrySet = new Set((state.pantry||[]).map(p=>pantryNormalize(p.name)).filter(Boolean));
    const coveredNames = new Set();
    if(netOn){
      Object.keys(map).forEach(name=>{
        const info = map[name];
        if(info.manual){ info.netText = [...info.amounts].map(a=>normalizeAmount(a,1)).join(' + '); return; }
        const res = computePantryNetAmounts(name, info.amounts);
        info.netText = res.net.length ? res.net.join(' + ') : '';
        if(res.covered) coveredNames.add(name);
      });
    }
    renderPantry();
    renderShoppingSafety(dates);
    const box = $('#shoppingList');
    const allNames = Object.keys(map).sort((a,b)=>a.localeCompare(b,'zh'));
    const names = netOn ? allNames.filter(n=>!coveredNames.has(n)) : allNames;
    const budget = Number(state.shop && state.shop.budget) || 0;
    const budgetInput = $('#shopBudget');
    if(budgetInput) budgetInput.value = budget || '';
    if(!names.length){
      if(box) box.innerHTML = `<div class="card" style="text-align:center;padding:40px 20px">
        <p class="empty">${allNames.length && coveredNames.size ? '库存已覆盖全部所需食材，无需采购' : '所选范围内还没有菜品食材'}</p>
        <p class="hint" style="margin-top:8px">${allNames.length && coveredNames.size ? '已按库存净需求扣除 ' + coveredNames.size + ' 种食材' : '先在菜品编辑里添加「食材」，再往菜单里加入菜品'}</p>
      </div>`;
      updateShopTotal(0, budget);
      return;
    }
    const groups = {};
    names.forEach(name=>{
      const cat = shopCategory(name);
      if(!groups[cat]) groups[cat] = [];
      groups[cat].push(name);
    });
    const order = ['vegetable','meat','seasoning','staple','other'];
    const total = shopSumPrices(names);
    let html = `<div class="card">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px">
        <b style="font-size:15px">共 ${names.length} 种食材</b>
        <span class="sp"></span>
        <span style="font-size:12px;color:var(--muted)">${dates.length} 天范围</span>
      </div>`;
    order.forEach(cat=>{
      const list = groups[cat];
      if(!list || !list.length) return;
      const catSubtotal = list.reduce((s,n)=>s+shopPrice(n),0);
      html += `<div class="shop-group"><div class="shop-group-title">${shopGroupName(cat)}${catSubtotal > 0 ? ' · 小计 ¥' + catSubtotal.toFixed(2) : ''}</div>`;
      html += list.map(name=>{
        const info = map[name];
        const checked = !!shopChecked[name];
        const amountStr = netOn ? (info.netText || '') : [...info.amounts].map(a=>normalizeAmount(a,1)).join(' + ');
        const price = shopPrice(name);
        return `<div class="shopping-item ${checked?'checked':''}" data-name="${esc(name)}">
          <input type="checkbox" ${checked?'checked':''} data-check="${esc(name)}">
          <span class="si-name">${esc(name)}${pantrySet.has(pantryNormalize(name)) ? '<span class="pantry-have">家中已有</span>' : ''}</span>
          <span class="si-amount">${amountStr ? esc(amountStr) : ''}</span>
          <input class="si-price" type="number" min="0" step="0.01" inputmode="decimal" data-price="${esc(name)}" value="${price || ''}" placeholder="价格">
        </div>`;
      }).join('');
      html += '</div>';
    });
    html += '</div>';
    if(budget > 0 && total > budget){ html = `<div class="card safety-card" style="margin-bottom:10px;color:var(--danger)">⚠ 已超出预算：合计 ¥${total.toFixed(2)}，超出 ¥${(total-budget).toFixed(2)}</div>` + html; }
    box.innerHTML = html;
    const bw = $('#shopBudgetWarn'); if(bw) bw.textContent = coveredNames.size ? ('已按库存净需求扣除 ' + coveredNames.size + ' 种食材') : '';
    $$('#shoppingList .shopping-item').forEach(el=>{
      const name = el.dataset.name;
      const cb = el.querySelector('input[type=checkbox]');
      if(cb){
        cb.onchange = ()=>{
          shopChecked[name] = cb.checked;
          saveShopChecked();
          el.classList.toggle('checked', cb.checked);
          try{
            if(window.MenuGrowth && typeof window.MenuGrowth.onShopItemChecked === 'function'){
              window.MenuGrowth.onShopItemChecked(name, cb.checked);
            }
          }catch(err){ log.warn('购物入库/价格历史处理失败: ' + (err.message||err)); }
        };
      }
      el.onclick = (e)=>{
        if(e.target === cb || (e.target && e.target.matches('input'))) return;
        if(!cb) return;
        cb.checked = !cb.checked;
        cb.onchange();
      };
    });
    $$('#shoppingList .si-price').forEach(input=>{
      input.onclick = e=>e.stopPropagation();
      input.oninput = ()=>{
        const name = input.dataset.price;
        if(!state.shop) state.shop = { budget:0, prices:{} };
        if(!state.shop.prices) state.shop.prices = {};
        const v = Number(input.value);
        if(input.value === '' || !isFinite(v) || v <= 0) delete state.shop.prices[name];
        else state.shop.prices[name] = Math.round(v * 100) / 100;
        save('shopping');
        updateShopTotal(shopSumPrices(names), Number(state.shop.budget) || 0);
      };
    });
    updateShopTotal(total, budget);
  }catch(e){
    log.error('渲染购物清单失败: ' + (e.message||e));
    const box = $('#shoppingList');
    if(box) box.innerHTML = '<p class="empty">加载失败，请查看日志</p>';
  }
}
$('#shopNetPantry') && ($('#shopNetPantry').onchange = ()=>{ appCfg.shopNetPantry = !!$('#shopNetPantry').checked; saveCfg(); renderShopping(); });
$('#pantryExpiringBtn') && ($('#pantryExpiringBtn').onclick = ()=>recommendExpiringDishes());
$('#shopRefresh').onclick = renderShopping;
$('#shopRange').onchange = renderShopping;
function shoppingShareText(){
  const dates = getShoppingRange();
  const map = collectIngredients(dates);
  const netOn = shopNetPantryEnabled();
  const covered = new Set();
  if(netOn){
    Object.keys(map).forEach(name=>{
      const inf = map[name];
      if(inf.manual) return;
      const res = computePantryNetAmounts(name, inf.amounts);
      inf.netText = res.net.length ? res.net.join(' + ') : '';
      if(res.covered) covered.add(name);
    });
  }
  const names = Object.keys(map).filter(n=>!(netOn && covered.has(n))).sort((a,b)=>a.localeCompare(b,'zh'));
  if(!names.length) return '';
  const groups = {};
  names.forEach(name=>{
    const cat = shopCategory(name);
    (groups[cat] = groups[cat] || []).push(name);
  });
  const lines = [`【购物清单】${dates[0]}${dates.length>1?' ~ '+dates[dates.length-1]:''}`];
  ['vegetable','meat','seasoning','staple','other'].forEach(cat=>{
    const list = groups[cat];
    if(!list || !list.length) return;
    lines.push('', '【' + shopGroupName(cat) + '】');
    list.forEach(name=>{
      const info = map[name];
      const amountStr = netOn ? (info.netText || '') : [...info.amounts].map(a=>normalizeAmount(a,1)).join(' + ');
      const price = shopPrice(name);
      lines.push('- ' + name + (amountStr?'：'+amountStr:'') + (price?'  ¥'+price.toFixed(2):''));
    });
  });
  const total = shopSumPrices(names);
  const budget = Number(state.shop && state.shop.budget) || 0;
  if(total > 0) lines.push('', '合计：¥' + total.toFixed(2) + (budget?' / 预算：¥'+budget.toFixed(2):''));
  return lines.join('\n');
}
async function shareShoppingText(){
  const text = shoppingShareText();
  if(!text){ toast('购物清单是空的'); return; }
  if(navigator.share){
    try{ await navigator.share({ title:'购物清单', text }); return; }catch(e){ if(e && e.name === 'AbortError') return; }
  }
  const ok = await copyText(text);
  toast(ok ? '购物清单已复制，可粘贴分享' : '分享失败');
}
$('#shopCopy').onclick = async ()=>{
  await safeRun('复制购物清单', async ()=>{
    const text = shoppingShareText();
    if(!text){ toast('购物清单是空的'); return; }
    const ok = await copyText(text);
    toast(ok ? '购物清单已复制' : '复制失败');
  });
};
$('#shopShare').onclick = ()=>safeRun('分享购物清单', shareShoppingText);
$('#shopBudget').oninput = ()=>{
  if(!state.shop) state.shop = { budget:0, prices:{} };
  state.shop.budget = Math.max(0, Number($('#shopBudget').value) || 0);
  save('shopping');
  const dates = getShoppingRange();
  const map = collectIngredients(dates);
  let sumNames = Object.keys(map);
  if(shopNetPantryEnabled()){
    sumNames = sumNames.filter(name=>{
      const inf = map[name];
      if(inf.manual) return true;
      return !computePantryNetAmounts(name, inf.amounts).covered;
    });
  }
  updateShopTotal(shopSumPrices(sumNames), state.shop.budget);
};
$('#shopClearChecked').onclick = ()=>{
  const dates = getShoppingRange();
  const map = collectIngredients(dates);
  Object.keys(map).forEach(name=>{
    if(shopChecked[name]) delete shopChecked[name];
  });
  saveShopChecked();
  renderShopping();
  toast('已清除勾选状态');
  log.debug('清除购物清单勾选');
};
