'use strict';
/* Menu App v3.154 库存净需求与临期食材推荐（从 app-core 拆出，加载于 app-core 之后、启动初始化之前） */
function shopNetPantryEnabled(){ return !!(appCfg && appCfg.shopNetPantry); }
function pantryStockForName(name){
  const list = Array.isArray(state.pantry) ? state.pantry : [];
  const key = pantryNormalize(name);
  return list.filter(p=>p && pantryNormalize(p.name) === key && Number(p.qty) > 0.0005);
}
function computePantryNetAmounts(name, amounts){
  const k = window.MenuInventory;
  if(!k || typeof k.parseAmount !== 'function' || typeof k.convert !== 'function') return { net:[], covered:false };
  const batches = pantryStockForName(name);
  if(!batches.length) return { net:Array.from(amounts || []), covered:false };
  const byUnit = new Map();
  const loose = [];
  Array.from(amounts || []).forEach(a=>{
    const pa = k.parseAmount(a);
    if(!pa || pa.loose || pa.qty == null || !pa.unit){ loose.push(a); return; }
    const u = String(pa.unit);
    byUnit.set(u, (byUnit.get(u) || 0) + Number(pa.qty));
  });
  const net = loose.slice();
  let anyNeed = false, anyRemain = false;
  byUnit.forEach((need, unit)=>{
    anyNeed = true;
    let have = 0;
    batches.forEach(b=>{
      const c = k.convert(Number(b.qty) || 0, String(b.unit || ''), unit);
      if(c != null) have += c;
    });
    const rem = Math.max(0, Math.round((need - have) * 1000) / 1000);
    if(rem > 0.001){ net.push(rem + unit); anyRemain = true; }
  });
  return { net, covered: anyNeed && !anyRemain && !loose.length };
}
async function recommendExpiringDishes(){
  const names = expiringPantryNames((state.household && state.household.soonDays) || 3);
  if(!names.length){ toast('当前没有临期或过期库存食材'); return []; }
  const candidates = state.dishes.filter(d=>dishMatchesPantry(d, names)).slice(0, 12);
  if(!candidates.length){ toast('没有找到匹配临期食材的菜品'); return []; }
  const k = window.MenuInventory;
  const lacks = new Map();
  candidates.forEach(d=>{
    const factor = 1;
    (d.ingredients || []).forEach(ing=>{
      const name = String(ing && ing.name || '').trim(); if(!name) return;
      if(!k || typeof k.parseAmount !== 'function') return;
      const pa = k.parseAmount(ing.amount ? normalizeAmount(ing.amount, factor) : '');
      if(pa.loose || pa.qty == null) return;
      const haveBatches = pantryStockForName(name);
      let have = 0;
      haveBatches.forEach(b=>{ const c = k.convert(Number(b.qty) || 0, String(b.unit || ''), pa.unit); if(c != null) have += c; });
      const rem = Math.round((pa.qty - have) * 1000) / 1000;
      if(rem > 0.001){
        const key = pantryNormalize(name) + '|' + pa.unit;
        if(!lacks.has(key)) lacks.set(key, { name, qty: rem, unit: pa.unit });
      }
    });
  });
  const lackList = Array.from(lacks.values());
  try{
    openModal(`<h3>临期食材推荐菜</h3>
      <p class="hint" style="margin:0 0 8px">临期/过期食材：${esc(names.slice(0,8).join('、'))}${names.length>8?' 等':''}。点击菜品可加入今日晚餐，并可把缺料加入购物清单。</p>
      <div class="picklist">${candidates.map(d=>`<button class="pick" type="button" data-exp-pick="${esc(d.id)}"><span class="pick-info"><span class="pick-name">${esc(d.name)}</span><em>${esc(d.cat||'未分类')} · ${esc((d.ingredients||[]).map(x=>x.name).filter(Boolean).slice(0,4).join('、'))}</em></span></button>`).join('')}</div>
      <div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap">
        <button class="btn sm" id="expAddLacks" type="button">把缺料加入购物清单${lackList.length ? '（' + lackList.length + ' 项）' : ''}</button>
        <span class="hint" id="expLackInfo">${lackList.length ? esc(lackList.slice(0,5).map(x=>x.name + ' ' + x.qty + x.unit).join('、')) : '库存足够'}</span>
      </div>
      <div class="actions"><button class="btn" type="button" onclick="closeModal()">关闭</button></div>`);
  }catch(e){ log.warn('打开临期推荐失败: ' + (e.message || e)); }
  $$('#sheet [data-exp-pick]').forEach(btn=>{
    btn.onclick = ()=>{
      const d = state.dishes.find(x=>x.id === btn.dataset.expPick);
      if(!d) return;
      const date = TimeUtil.today();
      if(isPlanLocked(date)){ toast('今天已锁定，请先解锁'); return; }
      const p = getPlan(date);
      const added = addToPlan(p, 'dinner', [d.id]);
      save('plans'); renderMeals(); renderWeek(); closeModal();
      toast(added ? '已把「' + d.name + '」加入今日晚餐' : '今日晚餐已有「' + d.name + '」');
    };
  });
  const addLacksBtn = $('#expAddLacks');
  if(addLacksBtn) addLacksBtn.onclick = ()=>{
    if(!lackList.length){ toast('这些菜的食材库存都够'); return; }
    if(!(window.mm3114Api && typeof window.mm3114Api.addCustomShopItem === 'function')){ toast('购物清单模块未就绪'); return; }
    lackList.forEach(x=>{ try{ window.mm3114Api.addCustomShopItem(x.name, x.qty + x.unit); }catch(_e){ reportMenuError('pantry-extras', _e); } });
    if($('#expLackInfo')) $('#expLackInfo').textContent = '已加入 ' + lackList.length + ' 项缺料';
    toast('已把 ' + lackList.length + ' 项缺料加入购物清单');
  };
  if(typeof log !== 'undefined') log.info('临期食材推荐: ' + names.join('、') + ' · 匹配 ' + candidates.length + ' 道');
  return candidates;
}
