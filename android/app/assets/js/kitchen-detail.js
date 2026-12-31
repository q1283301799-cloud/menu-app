/* =========================================================
     10. 菜品详情：成本 / 营养 / 过敏原 扩展面板
     ========================================================= */
  function detailExtrasHtml(dish){
    const sv = Math.max(1, Math.min(20, Number(dish.defaultServings) || Number(dish.servings) || 2));
    const cost = dishCost(dish, sv);
    const nut = dishNutrition(dish, sv);
    const algs = dishAllergens(dish);
    let costLine = cost.items.length ? `¥${fmtMoney(cost.total)}（${sv} 人份 · 每份 ¥${fmtMoney(cost.perServing)}）` : '尚未定价';
    if(cost.missingPrice.length){
      costLine += `<div class="kk-price-missing">未定价食材（填单价即可算成本）：` + cost.missingPrice.map(m => {
        const key = escH(m.name);
        return `<span class="kk-price-in">${key} ¥<input type="number" min="0" step="0.01" data-kk-price="${key}" data-kk-punit="${escH(m.unit || '份')}" data-kk-pdefault="${escH(defaultPriceUnit(m.unit))}" placeholder="元/${escH(defaultPriceUnit(m.unit))}"></span>`;
      }).join('') + '</div>';
    }
    if(cost.unknownAmount.length) costLine += `<span class="kk-dim"> · 份量不明：${escH(cost.unknownAmount.join('、'))}</span>`;
    if(cost.unitMismatch.length) costLine += `<span class="kk-warn"> · 单价单位不匹配：${escH(cost.unitMismatch.join('、'))}</span>`;
    let nutLine;
    if(!nut.available) nutLine = '<span class="kk-dim">营养库暂无匹配数据</span>';
    else nutLine = `每份约 ${Math.round(nut.kcal)} 千卡 · 蛋白质 ${nut.protein.toFixed(1)}g · 脂肪 ${nut.fat.toFixed(1)}g · 碳水 ${nut.carbs.toFixed(1)}g · 钠 ${Math.round(nut.sodiumMg)}mg` + (nut.unmatched.length ? `<span class="kk-dim"> · 未匹配：${escH(nut.unmatched.join('、'))}</span>` : '') + (nut.uncounted.length ? `<span class="kk-dim"> · 份量未计：${escH(nut.uncounted.join('、'))}</span>` : '');
    const st = getState();
    const hits = [];
    (Array.isArray(st.profiles) ? st.profiles : []).forEach(p => { const h = profileHitsV2(p, dish); if(h.length) hits.push(`${p.name}忌口命中：${h.join('、')}`); });
    const dh = dishDietHitsV2(dish);
    if(dh.length) hits.push('家庭饮食设置命中：' + dh.join('、'));
    const algLine = (algs.length ? '含：' + escH(algs.join('、')) : '<span class="kk-dim">未识别到常见过敏原</span>') + (hits.length ? ` · <span class="kk-warn">${escH(hits.join('；'))}</span>` : '');
    return `<div class="kk-detail" id="dKitchenExtras">
      <div class="kk-line"><b>成本</b>：${costLine}</div>
      <div class="kk-line"><b>营养</b>：${nutLine}</div>
      <div class="kk-line"><b>过敏原</b>：${algLine}</div>
    </div>`;
  }
  let lastDetailDishId = null;
  let detailPriceApplying = false;
  let detailExtrasRendering = false;
  document.addEventListener('click', e => {
    const t = e.target;
    if(!t || !t.closest) return;
    if(t.closest('#dServingMinus') || t.closest('#dServingPlus')){
      setTimeout(() => { try{ const d = (getState().dishes || []).find(x => x.id === lastDetailDishId); if(d && qs('#dKitchenExtras')) injectDetailExtras(d); }catch(err){} }, 0);
    }
  });
  function injectDetailExtras(dish){
    if(detailExtrasRendering) return;
    detailExtrasRendering = true;
    try{
    const sheet = qs('#sheet'); if(!sheet || !dish) return;
    sheet.querySelectorAll('#dKitchenExtras').forEach(el => { if(el.parentNode) el.parentNode.removeChild(el); });
    const html = detailExtrasHtml(dish);
    const actions = sheet.querySelector('.actions');
    if(actions) actions.insertAdjacentHTML('beforebegin', html);
    else sheet.insertAdjacentHTML('beforeend', html);
    const box = qs('#dKitchenExtras');
    if(!box) return;
    box.querySelectorAll('input[data-kk-price]').forEach(inp => {
      const apply = () => {
        if(detailPriceApplying) return;
        const v = Number(inp.value);
        if(!isFinite(v) || v <= 0) return;
        const pname = inp.getAttribute('data-kk-price');
        const punit = inp.getAttribute('data-kk-pdefault') || '份';
        detailPriceApplying = true;
        try{
          setUnitPrice(pname, v, punit);
          saveSafe();
          injectDetailExtras(dish);
          toastSafe('已记录单价 ' + pname + ' ¥' + fmtMoney(v) + '/' + punit);
        }catch(e){
          reportMenuError('kitchen-v4.price', e);
        }finally{
          detailPriceApplying = false;
        }
      };
      inp.onchange = apply;
      inp.onkeydown = e => { if(e.key === 'Enter'){ e.preventDefault(); apply(); } };
    });
    }finally{ detailExtrasRendering = false; }
  }
