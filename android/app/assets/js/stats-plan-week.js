/* v3.155 周计划 / 三餐 / 周设置域（从 stats-plan.js 拆出） */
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

