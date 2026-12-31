/* =========================================================
     6. 烹饪扣减 + 结果弹窗 + 剩菜
     ========================================================= */
  function afterCook(dish, servings){
    ensure();
    const st = getState();
    if(!dish || !Array.isArray(dish.ingredients)) return null;
    const ch = (st.cookHistory || []).slice(-1)[0];
    if(!ch || ch.dishId !== dish.id) return null;
    if(ch.inventory && ch.inventory.txId) return ch.inventory;
    const baseS = Math.max(1, Number(dish.servings) || 2);
    const sv = Math.max(1, Math.min(30, Number(servings) || Number(dish.defaultServings) || baseS));
    const factor = Math.max(0.1, Math.min(20, sv / baseS));
    const txId = 'cook_' + ch.id;
    const inv = { txId, at: nowMs(), deducted:[], shortages:[], skipped:[], manual:[], mismatched:[] };
    dish.ingredients.forEach(ing => {
      const name = String(ing && (ing.name || ing.ingredient) || '').trim();
      if(!name) return;
      const pa = parseAmount(ing.amount);
      if(pa.loose || pa.qty == null){ inv.manual.push(name); return; }
      const need = round3(pa.qty * factor);
      if(need <= 0) return;
      const r = consume(name, need, pa.unit, { dishId: dish.id, dishName: dish.name || '', cookHistoryId: ch.id, txId });
      if(r.deducted > 0) inv.deducted.push({ name, qty: r.deducted, unit: pa.unit });
      if(r.shortage > 0) inv.shortages.push({ name, qty: r.shortage, unit: pa.unit });
      (r.expiredSkipped || []).forEach(x => { if(!inv.skipped.includes(x.name)) inv.skipped.push(x.name); });
      (r.mismatch || []).forEach(() => { if(!inv.mismatched.includes(name)) inv.mismatched.push(name); });
    });
    ch.inventory = inv;
    ch.served = sv;
    saveSafe();
    queueExpirySync();
    return inv;
  }

  function openCookResult(dish, ch, inv){
    if(!inv) return;
    const hasAny = inv.deducted.length || inv.shortages.length || inv.manual.length || inv.mismatched.length;
    if(!hasAny) return;
    const st = getState();
    const sv = ch.served || ch.servings || 1;
    const ld = (st.household && st.household.leftoverDays) || 2;
    const lines = [];
    if(inv.deducted.length) lines.push(`<div class="kk-line"><b>已从库存扣减</b>：${escH(inv.deducted.map(x => x.name + ' ' + fmtQty(x.qty) + x.unit).join('、'))}</div>`);
    if(inv.shortages.length) lines.push(`<div class="kk-line"><b>缺料</b>：${escH(inv.shortages.map(x => x.name + ' ' + fmtQty(x.qty) + x.unit).join('、'))} <button class="btn sm" id="kkAddShop" type="button">加入购物清单</button></div>`);
    if(inv.mismatched.length) lines.push(`<div class="kk-line kk-warn"><b>单位不一致未扣</b>：${escH(inv.mismatched.join('、'))}（库存单位与菜谱单位无法换算）</div>`);
    if(inv.skipped.length) lines.push(`<div class="kk-line kk-warn">已跳过过期批次：${escH(inv.skipped.join('、'))}（请先丢弃）</div>`);
    if(inv.manual.length) lines.push(`<div class="kk-line kk-dim">未写份量未扣减：${escH(inv.manual.join('、'))}</div>`);
    const html = `
      <h3>库存已更新</h3>
      <p class="hint" style="margin:0 0 8px">「${escH(dish.name)}」按 ${sv} 人份结算库存。</p>
      <div class="kk-result">${lines.join('')}</div>
      <div class="kk-leftover">
        <label style="font-size:13px">做了 ${sv} 份，实际吃了 <input id="kkEatNum" type="number" min="0" max="${sv}" step="0.5" value="${sv}" style="width:64px"> 份</label>
        <button class="btn sm primary" id="kkMakeLeftover" type="button">记剩菜并完成</button>
        <button class="btn sm" id="kkDone" type="button">完成</button>
      </div>
      <p class="hint" style="margin:6px 0 0">剩菜按默认 ${ld} 天保存期记录，可在 库存 卡片里修改。</p>`;
    if(typeof openModal === 'function'){
      openModal(html);
      const shopBtn = qs('#kkAddShop');
      if(shopBtn) shopBtn.onclick = () => {
        if(!(window.mm3114Api && mm3114Api.addCustomShopItem)){ toastSafe('购物清单模块未就绪'); return; }
        inv.shortages.forEach(x => { try{ mm3114Api.addCustomShopItem(x.name, fmtQty(x.qty) + x.unit); }catch(e){} });
        inv.shortages = [];
        toastSafe('已加入购物清单');
        closeModalSafe();
      };
      const done = qs('#kkDone'); if(done) done.onclick = () => closeModalSafe();
      const mk = qs('#kkMakeLeftover');
      if(mk) mk.onclick = () => {
        const left = addLeftover(dish, ch, sv, Number(qs('#kkEatNum') && qs('#kkEatNum').value));
        closeModalSafe();
        toastSafe(left ? ('已记录剩菜 ' + fmtQty(left.portions) + ' 份') : '没有剩余，未记剩菜');
      };
    }
  }
  function closeModalSafe(){ try{ if(typeof closeModal === 'function') closeModal(); }catch(e){} }
  function addLeftover(dish, ch, cookedServings, eatenServings){
    ensure();
    const st = getState();
    const cooked = Math.max(0, Number(cookedServings) || 0);
    let eaten = Number(eatenServings);
    if(!isFinite(eaten) || eaten < 0) eaten = cooked;
    const portions = Math.round((cooked - eaten) * 2) / 2;
    if(portions <= 0) return null;
    if(!Array.isArray(st.leftovers)) st.leftovers = [];
    const ld = (st.household && st.household.leftoverDays) || 2;
    const item = {
      id: uidK('lo'), dishId: dish.id || '', dishName: dish.name || '',
      portions, expiry: addDays(todayStr(), ld), createdAt: Date.now()
    };
    st.leftovers.push(item);
    saveSafe();
    if(typeof window.renderLeftovers === 'function'){ try{ window.renderLeftovers(); }catch(e){} }
    else if(typeof renderLeftovers === 'function'){ try{ renderLeftovers(); }catch(e){} }
    try{ if(typeof window.refreshAll === 'function') window.refreshAll(); else if(typeof refreshAll === 'function') refreshAll(); }catch(e){}
    return item;
  }
  /* v3.123：剩菜使用流水（复用次数统计），独立于 leftovers 数组，剩菜删掉后统计仍保留 */
  function ensureLeftoverLog(){
    const st = getState();
    if(!Array.isArray(st.leftoverLog)) st.leftoverLog = [];
    return st.leftoverLog;
  }
  function logLeftoverUse(lo, action, portions){
    if(!lo) return null;
    ensure();
    const st = getState();
    const log = ensureLeftoverLog();
    const e = {
      id: uidK('ll'), at: Date.now(), leftoverId: lo.id || '', dishId: lo.dishId || '', dishName: lo.dishName || '',
      action: action === 'eat' ? 'eat' : 'plan', portions: Number(portions) || 1, date: todayStr()
    };
    log.push(e);
    if(log.length > 2000) st.leftoverLog = log.slice(-2000);
    return e;
  }
  /* 「加入今晚」：把剩菜对应的菜排进今天的晚餐，幂等（同一条剩菜当天重复点击只生效 1 次） */
  function addLeftoverToTonight(id){
    ensure();
    const st = getState();
    const lo = (st.leftovers || []).find(x => x && x.id === id);
    if(!lo) return { ok:false, reason:'not_found' };
    if(!lo.dishId) return { ok:false, reason:'no_dish' };
    const date = todayStr();
    if(!st.plans || typeof st.plans !== 'object') st.plans = {};
    if(!st.plans[date] || typeof st.plans[date] !== 'object') st.plans[date] = { breakfast:[], lunch:[], dinner:[] };
    const p = st.plans[date];
    if(!Array.isArray(p.dinner)) p.dinner = [];
    if(lo.planDate === date) return { ok:true, idempotent:true, date, dishId:lo.dishId, dinner:p.dinner.slice() };
    const dishExists = (st.dishes || []).some(d => d && d.id === lo.dishId);
    if(dishExists && !p.dinner.includes(lo.dishId)) p.dinner.push(lo.dishId);
    lo.planDate = date;
    lo.plannedAt = Date.now();
    lo.updatedAt = Date.now();
    logLeftoverUse(lo, 'plan', lo.portions || 1);
    saveSafe();
    try{ if(typeof window.renderPlans === 'function') window.renderPlans(); else if(typeof renderPlans === 'function') renderPlans(); }catch(e){}
    try{ if(typeof window.renderPlanMeals === 'function') window.renderPlanMeals(); }catch(e){}
    try{ if(typeof window.renderDishes === 'function') window.renderDishes(); }catch(e){}
    return { ok:true, idempotent:false, date, dishId:lo.dishId, dinner:p.dinner.slice() };
  }
