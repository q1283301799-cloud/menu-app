/* v3.170 菜品编辑食材行：展示名称/用量/移除，并为每一项提供可手动修改的成本（元）。
   成本留空表示沿用库存单价自动计算；填写 0～999999.99 表示按整项覆盖，随菜品保存。 */
(function(){
  'use strict';
  const VERSION = '3.183';
  const MAX_COST = 999999.99;

  function T(zh){
    try{ return (typeof window !== 'undefined' && typeof window.i18nText === 'function') ? window.i18nText(zh) : zh; }
    catch(_e){ return zh; }
  }
  function escHtml(v){
    return String(v == null ? '' : v).replace(/[&<>"']/g, c=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  }
  function normalizeCost(v){
    let n = NaN;
    if(typeof v === 'number') n = v;
    else if(typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v.trim())) n = Number(v.trim());
    if(!Number.isFinite(n) || n < 0 || n > MAX_COST) return null;
    return Math.round(n * 100) / 100;
  }
  function parseCostText(raw){
    const s = String(raw == null ? '' : raw).trim();
    if(!s) return { ok:true, value:null };
    if(!/^\d+(?:\.\d{0,2})?$/.test(s)) return { ok:false, value:null };
    const n = Number(s);
    if(!Number.isFinite(n) || n > MAX_COST) return { ok:false, value:null };
    return { ok:true, value: Math.round(n * 100) / 100 };
  }
  function costSummary(list){
    if(!Array.isArray(list) || !list.length) return '';
    const inv = window.MenuInventory;
    if(inv && typeof inv.dishCost === 'function'){
      const sv = Math.max(1, Number((typeof document !== 'undefined' ? (document.querySelector('#fServings') || {}).value : 0)) || 2);
      const cost = inv.dishCost({ ingredients:list, servings:sv, defaultServings:sv }, sv);
      const bits = [];
      if(cost.items.length) bits.push(T('成本合计') + ' ¥' + Number(cost.total || 0).toFixed(2));
      if(cost.missingPrice.length) bits.push(T('未定价') + '：' + cost.missingPrice.map(x=>x.name).join('、'));
      if(cost.unitMismatch.length) bits.push(T('单位不匹配') + '：' + cost.unitMismatch.join('、'));
      if(cost.unknownAmount.length) bits.push(T('份量不明') + '：' + cost.unknownAmount.join('、'));
      return bits.join(' · ');
    }
    let sum = 0;
    list.forEach(x => { const c = normalizeCost(x && x.cost); if(c != null) sum += c; });
    return T('成本合计') + ' ¥' + sum.toFixed(2);
  }
  function refreshSummary(el, list){
    if(!el) return;
    const text = costSummary(list);
    el.textContent = text;
    el.style.display = text ? 'block' : 'none';
  }
  function render(cfg){
    const o = cfg || {};
    const box = o.box;
    if(!box) return;
    const list = Array.isArray(o.list) ? o.list : [];
    if(!list.length){
      box.innerHTML = '<p class="empty" style="margin-bottom:8px">还没有食材</p>';
      refreshSummary(o.summary, list);
      return;
    }
    box.innerHTML = list.map((ing, i)=>{
      const item = ing || {};
      const cost = normalizeCost(item.cost);
      return `<div class="ing-edit-row" data-ing-row="${i}">
        <div class="ing-edit-main">
          <span class="ing-edit-name" data-ing-name="${i}">${escHtml(item.name)}</span>
          <span class="ing-edit-amt" data-ing-amount="${i}">${escHtml(item.amount || '')}</span>
          <button class="mini danger ing-edit-rm" type="button" data-rm-ing="${i}">移除</button>
        </div>
        <label class="ing-edit-cost">
          <span>${escHtml(T('成本'))} ¥</span>
          <input type="text" inputmode="decimal" autocomplete="off" data-ing-cost="${i}"
            value="${cost != null ? escHtml(cost) : ''}" placeholder="${escHtml(T('自动'))}"
            aria-label="${escHtml(T('食材成本'))} ${escHtml(item.name)}">
        </label>
      </div>`;
    }).join('');
    refreshSummary(o.summary, list);
    const commit = (inp, showError) => {
      const i = Number(inp.getAttribute('data-ing-cost'));
      const row = list[i];
      if(!row) return;
      const parsed = parseCostText(inp.value);
      if(!parsed.ok){
        inp.classList.add('is-invalid');
        if(showError && typeof o.onInvalid === 'function') o.onInvalid(T('成本需为 0～999999.99，最多两位小数'));
        if(showError){
          const old = normalizeCost(row.cost);
          inp.value = old != null ? String(old) : '';
          inp.classList.remove('is-invalid');
        }
        return;
      }
      inp.classList.remove('is-invalid');
      if(parsed.value == null) delete row.cost;
      else row.cost = parsed.value;
      if(showError) inp.value = parsed.value == null ? '' : String(parsed.value);
      refreshSummary(o.summary, list);
      if(typeof o.onChanged === 'function') o.onChanged();
    };
    box.querySelectorAll('input[data-ing-cost]').forEach(inp=>{
      inp.addEventListener('input', ()=>commit(inp, false));
      inp.addEventListener('change', ()=>commit(inp, true));
    });
    box.querySelectorAll('[data-rm-ing]').forEach(btn=>{
      btn.addEventListener('click', ()=>{
        const i = Number(btn.getAttribute('data-rm-ing'));
        if(typeof o.onRemove === 'function') o.onRemove(i);
      });
    });
  }
  window.MenuIngredientEditor = {
    VERSION, MAX_COST, normalizeCost, parseCostText, render, refreshSummary, costSummary
  };
})();