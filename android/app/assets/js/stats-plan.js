/* v3.155 购物清单 / 忌口 / 库存临期 / 家庭档案域（从 stats-plan.js 保留） */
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

/* v3.176 食材分类统一交给 ingredient-classifier.js（最长词优先 + 精确词表 + 后缀兜底），
   避免旧版按组顺序 includes 把花椒/胡椒归蔬菜、黄油/牛油归肉类、辣椒酱/番茄酱归蔬菜。 */
const SHOP_GROUP_FALLBACK = { vegetable:'蔬菜 / 水果', meat:'肉类 / 海鲜', seasoning:'调料 / 干货', staple:'主食 / 蛋奶', other:'其他' };
function shopCategory(name){
  if(typeof window !== 'undefined' && window.MenuIngredientClassifier && typeof window.MenuIngredientClassifier.classify === 'function'){
    return window.MenuIngredientClassifier.classify(name);
  }
  return 'other';
}
function shopGroupName(key){
  if(typeof window !== 'undefined' && window.MenuIngredientClassifier && typeof window.MenuIngredientClassifier.groupName === 'function'){
    return window.MenuIngredientClassifier.groupName(key);
  }
  return SHOP_GROUP_FALLBACK[key] || '其他';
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
