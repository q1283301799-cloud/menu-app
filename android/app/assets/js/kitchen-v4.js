/* =========================================================
     14. 初始化 & 挂载
     ========================================================= */
  function init(){
    if(!getState()) return;
    ensure();
    injectStyle();
    injectPantryExtras();
    /* 覆盖库存渲染与添加入口 */
    try{
      window.renderPantry = renderPantry;
      window.addPantryItem = myAddPantryItem;
      const ab = qs('#pantryAdd'); if(ab) ab.onclick = myAddPantryItem;
    }catch(e){}
    /* 包装 recordCook：先完成原记录，再做库存扣减和结果弹窗 */
    try{
      const origRecordCook = window.recordCook;
      if(typeof origRecordCook === 'function' && !(/** @type {any} */ (origRecordCook)).__kkWrapped){
        const wrapped = function(d, servings){
          const r = origRecordCook.apply(this, arguments);
          try{
            const inv = afterCook(d, servings);
            const ch = (getState().cookHistory || []).slice(-1)[0];
            if(inv && ch && ch.inventory === inv) openCookResult(d, ch, inv);
            renderCookInv();
            renderPantry();
          }catch(e){ try{ console && console.warn && console.warn('[kitchen] afterCook', e); }catch(_){} }
          return r;
        };
        wrapped.__kkWrapped = true;
        window.recordCook = wrapped;
      }
    }catch(e){}
    /* 包装 renderCookHistory 以追加撤销区 */
    try{
      const origHist = window.renderCookHistory;
      if(typeof origHist === 'function' && !(/** @type {any} */ (origHist)).__kkWrapped){
        const wh = function(){ const r = origHist.apply(this, arguments); try{ renderCookInv(); }catch(e){} return r; };
        wh.__kkWrapped = true;
        window.renderCookHistory = wh;
      }
    }catch(e){}
    /* 包装 openDetail 注入成本/营养/过敏原面板 */
    try{
      const origOpenDetail = window.openDetail;
      if(typeof origOpenDetail === 'function' && !(/** @type {any} */ (origOpenDetail)).__kkWrapped){
        const wo = function(id){
          const r = origOpenDetail.apply(this, arguments);
          try{ lastDetailDishId = id; const d = (getState().dishes || []).find(x => x.id === id); injectDetailExtras(d); }catch(e){}
          return r;
        };
        wo.__kkWrapped = true;
        window.openDetail = wo;
      }
    }catch(e){}
    /* 过敏原自动映射覆盖 */
    try{
      window.profileHits = profileHitsV2;
      window.dishDietHits = dishDietHitsV2;
      window.familyHits = familyHitsV2;
      if(typeof familyKeywords === 'function' && typeof safeHits === 'function'){ /* safeHits 使用上面的覆盖函数 */ }
    }catch(e){}
    /* 智能周菜单按钮 */
    try{ const sw = qs('#smartWeekGen'); if(sw) sw.onclick = smartGenerateWeekWithStock; }catch(e){}
    injectSmartWeekExtras();
    /* 看板包装 */
    try{
      const origAnalytics = window.mmRenderAnalytics;
      if(typeof origAnalytics === 'function' && !origAnalytics.__kkWrapped){
        const wa = function(){ const r = origAnalytics.apply(this, arguments); try{ renderBoard(); }catch(e){} return r; };
        wa.__kkWrapped = true;
        window.mmRenderAnalytics = wa;
      }
      const ar = qs('#analyticsRefresh'); if(ar) ar.addEventListener('click', () => setTimeout(renderBoard, 0));
    }catch(e){}
    /* 桌面小组件：在原有三餐基础上追加临期/剩菜提示（WIDGET-01），超长菜名截断 */
    try{ wrapSyncWidget(); }catch(e){}
    /* 渲染 */
    try{ renderPantry(); }catch(e){}
    try{ syncExpiryReminder(); }catch(e){}
    try{ renderCookInv(); }catch(e){}
    try{ renderBoard(); }catch(e){}
  }

  window.MenuInventory = {
    ensure, parseAmount, convert, normUnit, add, consume, revert, waste, removeBatch,
    list, findBatch, batchesOf, summary, groups, log: allLogs, logOf, isReverted,
    afterCook, addLeftover, addLeftoverToTonight, logLeftoverUse, leftoverReuseCount, purchaseSpend, expiryConsumeRate, shopCheckIn, shopCheckOut, shopKeyOf,
    syncExpiryReminder, expiryTitle, getUnitPrice, setUnitPrice, defaultPriceUnit,
    autoAllergens, dishAllergens, profileHits: profileHitsV2, dishDietHits: dishDietHitsV2, familyHits: familyHitsV2,
    dishCost, dishNutrition, boardStats, wasteStats, stockBonusForDish, weekShortage,
    smartGenerateWeek: smartGenerateWeekWithStock,
    renderPantry, renderCookInv, renderBoard, widgetPayloadExtra, buildWidgetPayload, _version: '3.135'
  };
  window.KitchenV4 = {
    version: '3.135',
    weeks: 0
  };

  if(document.readyState === 'complete') setTimeout(init, 0);
  else window.addEventListener('load', () => setTimeout(init, 0));
