/* =========================================================
     13. 库存感知的智能周菜单
     ========================================================= */
  function stockBonusForDish(d){
    const st = getState();
    const pantry = st.pantry || [];
    const ings = Array.isArray(d.ingredients) ? d.ingredients : [];
    if(!pantry.length || !ings.length) return { bonus:0, soon:0, have:0, total:ings.length };
    const sd = soonDays();
    let have = 0, soon = 0;
    ings.forEach(ing => {
      const key = normName(ing && ing.name);
      if(!key) return;
      const bs = pantry.filter(b => normName(b.name) === key && Number(b.qty) > 0.0005);
      if(bs.length){ have++; if(bs.some(b => { const dl = daysLeft(b.expiry); return dl !== null && dl >= 0 && dl <= sd; })) soon++; }
    });
    let bonus = (have / ings.length) * 2;
    if(have === ings.length) bonus += 2;
    if(soon > 0) bonus += Math.min(4, soon * 2.5);
    return { bonus, soon, have, total: ings.length };
  }
  function pickWeightedStock(list, exclude){
    const pool = list.filter(d => !exclude.has(d.id));
    const use = pool.length ? pool : list;
    if(!use.length) return null;
    let total = 0;
    const scored = use.map(d => {
      let w = 1 + (d.favorite ? 1.6 : 0) + (Number(d.rating) || 0) * 0.35 + (Number(d.cookCount) || 0) * 0.05;
      try{ w += stockBonusForDish(d).bonus; }catch(e){}
      total += w;
      return { d, w };
    });
    let r = Math.random() * total;
    for(const it of scored){ r -= it.w; if(r <= 0) return it.d; }
    return scored[scored.length - 1].d;
  }
  function smartGenerateWeekWithStock(){
    ensure();
    const st = getState();
    const all = st.dishes || [];
    if(!all.length){ toastSafe('还没有菜品，先添加或导入菜谱'); return; }
    const maxMin = Number(qs('#smartMaxMin') && qs('#smartMaxMin').value) || 0;
    const noRepeat = !!(qs('#smartNoRepeat') && qs('#smartNoRepeat').checked);
    const familySafe = !!(qs('#smartFamilySafe') && qs('#smartFamilySafe').checked);
    let excludedFamily = 0, excludedTime = 0;
    const pool = all.filter(d => {
      if(familySafe && safeHitsV2(d).length){ excludedFamily++; return false; }
      if(maxMin > 0 && Number(d.cookMinutes) > maxMin){ excludedTime++; return false; }
      return true;
    });
    if(!pool.length){ toastSafe('筛选后没有可用菜品，请放宽耗时或忌口条件'); return null; }
    const breakfastPool = pool.filter(d => {
      const t = [d.name, d.cat, ...(d.tags || [])].join(' ');
      return /早餐|早饭|粥|面|粉|包|馒头|吐司|蛋|牛奶|豆浆|饼|三明治|燕麦/.test(t) || (Number(d.cookMinutes) > 0 && Number(d.cookMinutes) <= 15);
    });
    const clampNum = (v, lo, hi, dft) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dft; };
    const counts = {
      breakfast: clampNum(qs('#weekB') && qs('#weekB').value, 0, 10, 1),
      lunch: clampNum(qs('#weekL') && qs('#weekL').value, 0, 10, 2),
      dinner: clampNum(qs('#weekD') && qs('#weekD').value, 0, 10, 2)
    };
    let start = todayStr();
    try{ if(typeof weekStart !== 'undefined' && weekStart) start = weekStart; else if(typeof window.weekStart === 'string' && window.weekStart) start = window.weekStart; }catch(e){}
    const usedWeek = new Set();
    let total = 0, soonPicks = 0;
    const picked = [];
    for(let i = 0; i < 7; i++){
      const date = addDays(start, i);
      const day = { breakfast: [], lunch: [], dinner: [] };
      ['breakfast','lunch','dinner'].forEach(meal => {
        const need = counts[meal];
        const base = (meal === 'breakfast' && breakfastPool.length) ? breakfastPool : pool;
        const usedToday = new Set();
        for(let k = 0; k < need; k++){
          let d = pickWeightedStock(base, noRepeat ? new Set([...usedWeek, ...usedToday]) : usedToday);
          if(!d) d = pickWeightedStock(base, usedToday);
          if(!d) break;
          day[meal].push(d.id); picked.push(d);
          usedToday.add(d.id);
          if(noRepeat) usedWeek.add(d.id);
          total++;
        }
      });
      st.plans[date] = day;
    }
    picked.forEach(d => { try{ if(stockBonusForDish(d).soon > 0) soonPicks++; }catch(e){} });
    saveSafe();
    try{ if(typeof renderWeek === 'function') renderWeek(); }catch(e){}
    try{ if(typeof renderMeals === 'function') renderMeals(); }catch(e){}
    try{ if(typeof renderShopping === 'function') renderShopping(); }catch(e){}
    const info = qs('#smartWeekInfo');
    if(info) info.textContent = `已生成 7 天共 ${total} 道菜 · 可用 ${pool.length}/${all.length} 道` + (excludedFamily ? ` · 忌口排除 ${excludedFamily} 道` : '') + (excludedTime ? ` · 耗时排除 ${excludedTime} 道` : '') + (soonPicks ? ` · 临期优先 ${soonPicks} 道` : '');
    toastSafe('智能周菜单已生成');
    try{ if(typeof syncWidget === 'function') syncWidget(); }catch(e){}
    return { total, soonPicks };
  }
  /* 计算本周菜单的缺料汇总 → 一键加入购物清单 */
  function weekShortage(dates){
    ensure();
    const st = getState();
    const list = dates || Array.from({ length: 7 }, (_, i) => addDays(todayStr(), i));
    const need = new Map();
    list.forEach(date => {
      const p = st.plans && st.plans[date]; if(!p) return;
      ['breakfast','lunch','dinner'].forEach(k => {
        (p[k] || []).forEach(id => {
          const d = (st.dishes || []).find(x => x.id === id); if(!d) return;
          const baseS = Math.max(1, Number(d.servings) || 2);
          const targetS = Math.max(1, Number(d.defaultServings) || baseS);
          const factor = targetS / baseS;
          (Array.isArray(d.ingredients) ? d.ingredients : []).forEach(ing => {
            const name = String(ing && ing.name || '').trim(); if(!name) return;
            const pa = parseAmount(ing.amount); if(pa.loose || pa.qty == null) return;
            const nu = normUnit(pa.unit);
            const unit = nu && nu.dim === 'mass' ? 'g' : nu && nu.dim === 'vol' ? 'ml' : pa.unit;
            const qty = nu && (nu.dim === 'mass' || nu.dim === 'vol') ? round3(pa.qty * nu.base) : pa.qty;
            const key = normName(name) + '|' + unit;
            if(!need.has(key)) need.set(key, { name, unit, qty: 0, needQty: round3(qty * factor) });
            need.get(key).qty = round3(need.get(key).qty + qty * factor);
          });
        });
      });
    });
    const out = [];
    need.forEach(v => {
      const have = st.pantry.filter(b => normName(b.name) === normName(v.name) && Number(b.qty) > 0.0005);
      let haveInUnit = 0;
      have.forEach(b => { const c = convert(b.qty, b.unit, v.unit); if(c != null) haveInUnit += c; });
      const lack = round3(v.qty - haveInUnit);
      if(lack > 0.001) out.push({ name: v.name, qty: lack, unit: v.unit });
    });
    return out;
  }
  function injectSmartWeekExtras(){
    const info = qs('#smartWeekInfo');
    if(!info || !info.parentElement || qs('#kkWeekFill')) return;
    const wrap = document.createElement('div');
    wrap.className = 'row'; wrap.style.marginTop = '8px';
    wrap.innerHTML = `<button class="btn sm" id="kkWeekFill" type="button">把本周缺料加入购物清单</button><span class="hint" id="kkWeekFillInfo"></span>`;
    info.insertAdjacentElement('afterend', wrap);
    const btn = qs('#kkWeekFill');
    btn.onclick = () => {
      const lacks = weekShortage();
      if(!lacks.length){ toastSafe('本周菜单的食材库存都够，无需补货'); if(qs('#kkWeekFillInfo')) qs('#kkWeekFillInfo').textContent = '库存充足'; return; }
      if(!(window.mm3114Api && mm3114Api.addCustomShopItem)){ toastSafe('购物清单模块未就绪'); return; }
      lacks.forEach(x => { try{ mm3114Api.addCustomShopItem(x.name, fmtQty(x.qty) + x.unit); }catch(e){} });
      if(qs('#kkWeekFillInfo')) qs('#kkWeekFillInfo').textContent = `已加入 ${lacks.length} 样缺料`;
      toastSafe('已把 ' + lacks.length + ' 样缺料加入购物清单');
    };
  }

  function widgetClip(s, max){
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    const m = Math.max(2, max || 10);
    return s.length > m ? s.slice(0, m - 1) + '…' : s;
  }
  function widgetSummaryLine(){
    ensure();
    const sm = summary();
    const expiringSoon = Number(sm.soon || 0) || 0;
    const expired = Number(sm.expired || 0) || 0;
    const portions = (getState().leftovers || []).reduce((a, l) => a + Math.max(0, Number(l.portions) || 0), 0);
    const parts = [];
    if(expired > 0) parts.push('过期 ' + expired + ' 样');
    if(expiringSoon > 0) parts.push('临期 ' + expiringSoon + ' 样');
    parts.push('剩菜 ' + (Math.round(portions * 10) / 10) + ' 份');
    return parts.join(' · ');
  }
  function widgetPayloadExtra(){
    ensure();
    const st = getState();
    const sm = summary();
    const portions = Math.round((st.leftovers || []).reduce((a, l) => a + Math.max(0, Number(l.portions) || 0), 0) * 10) / 10;
    const line4 = widgetSummaryLine();
    return { line4, badge: line4, expiring: Number(sm.soon || 0) || 0, expired: Number(sm.expired || 0) || 0, leftovers: portions };
  }
  function buildWidgetPayload(){
    const st = getState();
    const date = todayStr();
    const p = (st.plans && st.plans[date]) || {};
    const names = k => (p[k] || []).map(id => { const d = (st.dishes || []).find(x => x && x.id === id); return d ? widgetClip(d.name, 12) : ''; }).filter(Boolean).slice(0, 3).join('、') || '—';
    return Object.assign({
      title: '今日菜单 ' + date.slice(5),
      line1: '早：' + names('breakfast'),
      line2: '午：' + names('lunch'),
      line3: '晚：' + names('dinner')
    }, widgetPayloadExtra());
  }
  function wrapSyncWidget(){
    if(window.__kkWidgetWrapped) return;
    const orig = window.syncWidget;
    if(typeof orig !== 'function') return;
    const wrapped = function(){
      let r;
      try{ r = orig.apply(this, arguments); }catch(e){}
      try{
        if(window.AndroidBridge && typeof AndroidBridge.updateWidget === 'function'){
          AndroidBridge.updateWidget(JSON.stringify(buildWidgetPayload()));
        }
      }catch(e){}
      return r;
    };
    wrapped.__kkWidgetWrapped = true;
    window.__kkWidgetWrapped = true;
    window.syncWidget = wrapped;
    try{ window.mm3114Refresh = (function(of){ return function(){ const x = of.apply(this, arguments); try{ if(window.AndroidBridge && typeof AndroidBridge.updateWidget === 'function') AndroidBridge.updateWidget(JSON.stringify(buildWidgetPayload())); }catch(e){} return x; }; })(window.mm3114Refresh || function(){}); }catch(e){}
  }
