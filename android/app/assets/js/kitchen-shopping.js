/* =========================================================
     7. 购物清单勾选 ↔ 库存
     ========================================================= */
  function shopKeyOf(name){ return 'shk_' + normName(name) + '_' + todayStr(); }
  function shopCheckIn(name, row){
    ensure();
    const st = getState();
    const key = shopKeyOf(name);
    const existed = st.pantry.find(b => b.shopKey === key);
    if(existed){ return existed; }
    let amtText = '';
    try{ amtText = ((row && row.querySelector('.si-amount')) || {}).textContent || ''; }catch(e){}
    amtText = String(amtText).split('+')[0].trim();
    const pa = parseAmount(amtText);
    let qty = 1, unit = '份', loose = false;
    if(!pa.loose && pa.qty != null){ qty = pa.qty; unit = pa.unit; }
    else {
      const n = Number(amtText);
      if(amtText && isFinite(n) && n > 0){ qty = n; unit = '份'; }
      else { qty = 1; unit = '份'; loose = true; }
    }
    let price = 0;
    try{ if(typeof shopPrice === 'function') price = Number(shopPrice(name)) || 0; }catch(e){}
    /* v3.148：采购入库时按食材分类给出默认保质期，供临期优先与到期提醒使用（可手动改） */
    let expiry = '';
    try{
      const days = (window.MenuGrowth && typeof MenuGrowth.shelfDaysFor === 'function') ? MenuGrowth.shelfDaysFor(name) : 7;
      if(typeof TimeUtil !== 'undefined' && TimeUtil && typeof TimeUtil.addDays === 'function') expiry = TimeUtil.addDays(todayStr(), days);
    }catch(e){ console.warn('计算采购保质期失败', e); }
    const b = add({ name, qty, unit, price, priceUnit: defaultPriceUnit(unit), source:'shopping', shopKey:key, loose, expiry });
    if(!b || b.full) return null;
    saveSafe();
    toastSafe('已入库：' + name + ' ' + fmtQty(b.qty) + b.unit);
    renderPantry();
    try{ if(typeof renderShopping === 'function') renderShopping(); }catch(e){}
    return b;
  }
  function shopCheckOut(name){
    ensure();
    const st = getState();
    const key = shopKeyOf(name);
    const i = st.pantry.findIndex(b => b.shopKey === key);
    if(i < 0) return false;
    const b = st.pantry[i];
    st.pantry.splice(i, 1);
    /* 同时移除该批次的 in 流水（未消耗的自动入库，取消勾选即撤回） */
    st.pantryLog = st.pantryLog.filter(e => !(e && e.batchId === b.id && e.type === 'in'));
    saveSafe();
    renderPantry();
    try{ if(typeof renderShopping === 'function') renderShopping(); }catch(e){}
    return true;
  }
  document.addEventListener('change', e => {
    const t = e.target;
    if(!t || !t.matches || !t.matches('#shoppingList input[data-check]')) return;
    try{
      const row = t.closest('.shopping-item');
      const name = row && row.dataset ? row.dataset.name : '';
      if(!name) return;
      if(t.checked) shopCheckIn(name, row); else shopCheckOut(name);
    }catch(err){}
  });
