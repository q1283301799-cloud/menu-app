/* =========================================================
     9. 库存 UI
     ========================================================= */
  function injectStyle(){
    if(qs('#kkStyle')) return;
    const stEl = document.createElement('style'); stEl.id = 'kkStyle';
    stEl.textContent = `
.pantry-group{border:1px solid var(--line,rgba(128,128,128,.25));border-radius:12px;padding:8px 10px;margin-bottom:8px;background:var(--card,#fff);content-visibility:auto;contain-intrinsic-size:auto 96px}
.pantry-group .pantry-item{border:0;padding:0 0 4px;margin:0;background:transparent}
.pantry-batchcount{font-size:12px;color:var(--muted,#888)}
.pantry-batches{margin-top:4px;display:flex;flex-direction:column;gap:4px}
.pantry-batch{display:flex;align-items:center;gap:6px;flex-wrap:nowrap;font-size:12.5px;padding:5px 6px 5px 8px;border-radius:8px;background:rgba(128,128,128,.08)}
.pantry-batch .pb-main{flex:1 1 auto;min-width:0;display:flex;flex-wrap:wrap;align-items:center;gap:3px 6px}
.pantry-batch .pb-actions{flex:0 0 auto;display:flex;align-items:center;gap:4px}
.pantry-batch .pb-qty{font-weight:600}
.pantry-batch .pb-exp{color:var(--muted,#888)}
.pantry-batch .pb-price{color:var(--muted,#888)}
.pantry-batch .pb-src{font-size:11px;padding:0 5px;border-radius:6px;background:rgba(46,125,50,.14);color:#2e7d32}
.pantry-badge{font-size:11.5px;padding:1px 6px;border-radius:999px;white-space:nowrap}
.pantry-badge.expired{background:rgba(211,47,47,.16);color:#c62828}
.pantry-badge.soon{background:rgba(245,124,0,.16);color:#e65100}
.pantry-badge.ok{background:rgba(128,128,128,.12);color:var(--muted,#888)}
.pantry-group .badge-agg{margin-left:6px}
.pantry-group .pantry-item>div{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.pantry-batch .sp{flex:1 1 8px}
.pantry-batch button.mini{flex:0 0 auto;width:auto;height:auto;min-height:0;min-width:0;padding:3px 10px;font-size:12px;line-height:1.4;border-radius:8px;border:1px solid var(--line2,rgba(128,128,128,.3));background:var(--card,#fff);color:var(--muted,#888);cursor:pointer;font-family:inherit;white-space:nowrap;box-shadow:none;transform:none}
.pantry-batch button.mini:hover{border-color:var(--accent,#a95535);color:var(--accent,#a95535)}
.pantry-batch button.mini.danger{color:#c62828}
.kk-cfg input[type=checkbox]{width:auto;min-height:0}
.kk-cfg input[type=number],.kk-cfg input[type=time]{min-height:0;padding:4px 6px;height:30px}
.kk-cfg button.btn{width:auto;min-height:30px;height:auto;padding:5px 12px;font-size:12.5px}
.kk-logbox{max-height:220px;overflow:auto;font-size:12.5px;margin-top:8px;border-top:1px dashed var(--line,rgba(128,128,128,.3));padding-top:8px}
.kk-logrow{display:flex;gap:6px;align-items:center;padding:2px 0}
.kk-logrow .kk-ty{font-size:11px;padding:0 5px;border-radius:6px}
.kk-ty.in{background:rgba(46,125,50,.14);color:#2e7d32}.kk-ty.out{background:rgba(21,101,192,.14);color:#1565c0}.kk-ty.waste{background:rgba(211,47,47,.14);color:#c62828}.kk-ty.revert{background:rgba(245,124,0,.16);color:#e65100}.kk-ty.adjust{background:rgba(128,128,128,.14);color:#777}
.kk-cfg{display:flex;gap:8px 12px;flex-wrap:wrap;align-items:center;margin-top:8px;font-size:12.5px}
.kk-cfg label{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.kk-cfg input[type=number]{width:54px}
.kk-cfg input[type=time]{width:104px}
.kk-detail{margin-top:10px;padding:8px 10px;border-radius:10px;background:rgba(128,128,128,.07);font-size:13px;line-height:1.7}
.kk-detail .kk-line b{font-weight:600}
.kk-detail .kk-warn{color:#c62828}.kk-detail .kk-dim{color:var(--muted,#888)}
.kk-detail .kk-price-in{display:inline-flex;align-items:center;gap:4px;margin:2px 8px 2px 0}
.kk-detail .kk-price-in input{width:70px}
.kk-result{font-size:13.5px;line-height:1.8;margin-bottom:8px}
.kk-result .kk-warn{color:#c62828}.kk-result .kk-dim{color:var(--muted,#888)}
.kk-leftover{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0}
.kk-board{margin-top:8px;font-size:13px;line-height:1.8}
.kk-board .kk-cols{display:flex;gap:12px;flex-wrap:wrap}
.kk-board .kk-col{flex:1 1 140px;background:rgba(128,128,128,.07);border-radius:10px;padding:8px 10px}
.kk-board .kk-col small{display:block;color:var(--muted,#888);font-size:11.5px}
.kk-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.kk-metric{background:rgba(128,128,128,.07);border-radius:10px;padding:8px 10px;min-width:0;display:flex;flex-direction:column;gap:2px}
.kk-metric small{color:var(--muted,#888);font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kk-metric b{font-size:19px;line-height:1.2;font-variant-numeric:tabular-nums}
@media (max-width:420px){.kk-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
.kk-inv-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:4px 0;font-size:12.5px;border-bottom:1px dashed var(--line,rgba(128,128,128,.25))}
`;
    document.head.appendChild(stEl);
  }

  function injectPantryExtras(){
    if(qs('#pantryPrice')) return;
    const addBtn = qs('#pantryAdd');
    if(addBtn && addBtn.parentElement){
      const price = document.createElement('input');
      price.id = 'pantryPrice'; price.type = 'number'; price.min = '0'; price.step = '0.01'; price.placeholder = '单价(元/斤等)';
      price.style.cssText = 'width:132px';
      addBtn.parentElement.insertBefore(price, addBtn);
    }
    const card = qs('#pantryList') ? qs('#pantryList').closest('.card') : null;
    if(card && !qs('#kkPantryFoot')){
      const foot = document.createElement('div');
      foot.id = 'kkPantryFoot';
      foot.innerHTML = `
        <div class="kk-cfg">
          <label>临期提醒 <input id="kkExpOn" type="checkbox" checked></label>
          <label>每天 <input id="kkExpTime" type="time" value="09:00"></label>
          <label>提前 <input id="kkSoonDays" type="number" min="1" max="14" value="3"> 天</label>
          <label>剩菜默认保存 <input id="kkLeftDays" type="number" min="1" max="14" value="2"> 天</label>
          <span class="sp"></span>
          <button class="btn sm" id="pantryLogToggle" type="button">出入库流水</button>
        </div>
        <div id="pantryLogBox" class="kk-logbox" hidden></div>
        <div id="pantryLogSummary" class="hint" style="margin-top:6px"></div>`;
      card.appendChild(foot);
      const bind = () => {
        const st = getState(); if(!st) return;
        ensure();
        qs('#kkExpOn').onchange = e => { st.household.expiryReminder = !!e.target.checked; saveSafe(); syncExpiryReminder(); syncHouseholdInputs(); };
        qs('#kkExpTime').onchange = e => { st.household.expiryTime = /^\d{2}:\d{2}$/.test(e.target.value || '') ? e.target.value : '09:00'; saveSafe(); syncExpiryReminder(); };
        qs('#kkSoonDays').onchange = e => { st.household.soonDays = Math.max(1, Math.min(14, Number(e.target.value) || 3)); saveSafe(); renderPantry(); syncExpiryReminder(); };
        qs('#kkLeftDays').onchange = e => { st.household.leftoverDays = Math.max(1, Math.min(14, Number(e.target.value) || 2)); saveSafe(); syncHouseholdInputs(); };
        qs('#pantryLogToggle').onclick = () => {
          const box = qs('#pantryLogBox'); if(!box) return;
          box.hidden = !box.hidden;
          if(!box.hidden) renderPantryLog();
        };
      };
      bind();
      syncHouseholdInputs();
    }
  }
  function syncHouseholdInputs(){
    const st = getState(); if(!st) return; ensure();
    const hh = st.household;
    if(qs('#kkExpOn')) qs('#kkExpOn').checked = hh.expiryReminder !== false;
    if(qs('#kkExpTime')) qs('#kkExpTime').value = hh.expiryTime || '09:00';
    if(qs('#kkSoonDays')) qs('#kkSoonDays').value = hh.soonDays || 3;
    if(qs('#kkLeftDays')) qs('#kkLeftDays').value = hh.leftoverDays || 2;
  }
  const LOG_TYPE_LABEL = { in:'入库', out:'出库', waste:'丢弃', revert:'撤销', adjust:'调整' };
  function logRowHtml(e){
    const t = new Date(Number(e.at) || Date.now());
    const ts = pad2(t.getMonth() + 1) + '-' + pad2(t.getDate()) + ' ' + pad2(t.getHours()) + ':' + pad2(t.getMinutes());
    const extra = [];
    if(e.type === 'out') extra.push(e.dishName ? '做「' + e.dishName + '」' : '做菜扣减');
    if(e.type === 'waste'){ const wc = Number(e.cost != null ? e.cost : (Number(e.price) > 0 ? Number(e.price) * Number(e.qty || 1) : 0)); extra.push('浪费' + (wc > 0 ? ' ¥' + fmtMoney(wc) : '')); }
    if(e.type === 'in') extra.push(e.source === 'shopping' ? '采购入库' : e.source === 'share' ? '同步入库' : '手动入库');
    if(e.type === 'revert') extra.push('撤销扣减');
    return `<div class="kk-logrow"><span>${ts}</span><span class="kk-ty ${escH(e.type)}">${LOG_TYPE_LABEL[e.type] || e.type}</span><span><b>${escH(e.name)}</b> ${escH(fmtQty(e.qty) + (e.unit || ''))}</span><span class="sp"></span><span class="kk-dim">${escH(extra.join(' · '))}</span></div>`;
  }
  function renderPantryLog(){
    const box = qs('#pantryLogBox'); if(!box) return;
    ensure();
    const logs = allLogs();
    const sum = qs('#pantryLogSummary');
    if(sum){
      const t0 = Date.now() - 30 * 86400000;
      const recent = logs.filter(e => Number(e.at) >= t0);
      const c = { in:0, out:0, waste:0 };
      recent.forEach(e => { if(c[e.type] != null) c[e.type]++; });
      sum.textContent = `近 30 天：入库 ${c.in} 笔 · 出库 ${c.out} 笔 · 丢弃 ${c.waste} 笔 · 共 ${logs.length} 条流水`;
    }
    if(box.hidden) return;
    if(!logs.length){ box.innerHTML = '<div class="kk-dim">暂无流水。添加库存、勾选采购或做菜后会自动记录。</div>'; return; }
    box.innerHTML = logs.slice(-80).reverse().map(logRowHtml).join('');
  }

  function renderPantry(){
    ensure();
    const box = qs('#pantryList'); if(!box) return;
    const s = summary();
    const sumEl = qs('#pantrySummary');
    if(sumEl){
      const parts = [];
      if(s.batches) parts.push(`${s.names} 种 · ${s.batches} 批`);
      if(s.expired) parts.push(`已过期 ${s.expired}`);
      if(s.soon) parts.push(`${soonDays()} 天内到期 ${s.soon}`);
      sumEl.textContent = parts.join(' · ');
    }
    if(!s.batches){
      box.innerHTML = '<p class="hint">还没有库存。添加后购物清单会标注「家中已有」，做菜时按到期先后自动扣减。</p>';
      renderPantryLog();
      return;
    }
    const sd = soonDays();
    box.innerHTML = groups().map(g => {
      const totals = g.totals.map(t => fmtQty(t.qty) + t.unit).join(' + ');
      const agg = (g.expired ? `<span class="pantry-badge expired badge-agg">含过期 ${g.expired}</span>` : '') + (g.soon ? `<span class="pantry-badge soon badge-agg">临期 ${g.soon}</span>` : '');
      const rows = g.batches.map(b => {
        const d = daysLeft(b.expiry);
        let badge = '';
        if(d !== null) badge = d < 0 ? `<span class="pantry-badge expired">已过期 ${-d} 天</span>` : d === 0 ? '<span class="pantry-badge soon">今天到期</span>' : d <= sd ? `<span class="pantry-badge soon">剩 ${d} 天</span>` : `<span class="pantry-badge ok">剩 ${d} 天</span>`;
        const priceTxt = Number(b.price) > 0 ? `<span class="pb-price">¥${escH(fmtMoney(b.price))}/${escH(b.priceUnit || b.unit)}</span>` : '';
        return `<div class="pantry-batch" data-batch="${escH(b.id)}">
          <div class="pb-main">
            <span class="pb-qty">${escH(fmtQty(b.qty) + b.unit)}</span>
            ${b.expiry ? `<span class="pb-exp">${escH(b.expiry)}</span>` : ''}${badge}${priceTxt}
            ${b.source === 'shopping' ? '<span class="pb-src">采购</span>' : ''}
          </div>
          <div class="pb-actions">
            <button class="mini" data-pantry-use="${escH(b.id)}" type="button" title="用掉 1 ${escH(b.unit)}">用掉</button>
            <button class="mini" data-pantry-waste="${escH(b.id)}" type="button">丢弃</button>
            <button class="mini" data-pantry-del="${escH(b.id)}" type="button">删除</button>
          </div>
        </div>`;
      }).join('');
      return `<div class="pantry-group"><div class="pantry-item"><div><b>${escH(g.name)}</b><span class="pantry-amount">${escH(totals)}</span>${agg}</div>${g.batchCount > 1 ? `<span class="pantry-batchcount">${g.batchCount} 批</span>` : ''}</div><div class="pantry-batches">${rows}</div></div>`;
    }).join('');
    renderPantryLog();
  }
  /* 库存卡片按钮事件委托（内容重绘后依然有效） */
  document.addEventListener('click', e => {
    const t = e.target;
    if(!t || !t.closest) return;
    const useBtn = t.closest('[data-pantry-use]');
    if(useBtn){
      const id = useBtn.getAttribute('data-pantry-use');
      if(window.MenuGrowth && typeof MenuGrowth.consumePantry === 'function') MenuGrowth.consumePantry(id);
      return;
    }
    const wasteBtn = t.closest('[data-pantry-waste]');
    if(wasteBtn){
      const id = wasteBtn.getAttribute('data-pantry-waste');
      const r = waste(id);
      if(r.ok){ saveSafe(); toastSafe('已丢弃：' + r.name + ' ' + fmtQty(r.qty) + r.unit + (r.cost > 0 ? '（浪费 ¥' + fmtMoney(r.cost) + '）' : '')); renderPantry(); try{ if(typeof renderShopping === 'function') renderShopping(); }catch(err){} }
      return;
    }
    const delBtn = t.closest('[data-pantry-del]');
    if(delBtn){
      const id = delBtn.getAttribute('data-pantry-del');
      if(removeBatch(id)){ saveSafe(); renderPantry(); try{ if(typeof renderShopping === 'function') renderShopping(); }catch(err){} toastSafe('已删除该批次'); }
    }
  });

  function myAddPantryItem(){
    ensure();
    const nameEl = qs('#pantryName'), amtEl = qs('#pantryAmount'), expEl = qs('#pantryExpiry'), priceEl = qs('#pantryPrice');
    if(!nameEl) return;
    const name = String(nameEl.value || '').trim().slice(0, 50);
    if(!name){ toastSafe('请输入食材名称'); return; }
    const amtText = String((amtEl && amtEl.value) || '').trim();
    const pa = parseAmount(amtText);
    let qty = 1, unit = '份', loose = false;
    if(!pa.loose && pa.qty != null){ qty = pa.qty; unit = pa.unit; }
    else if(amtText && isFinite(Number(amtText)) && Number(amtText) > 0){ qty = Number(amtText); unit = '份'; }
    else if(amtText){ toastSafe('份量请写成「2个」「500g」「1斤」这样的格式'); return; }
    const expiry = String((expEl && expEl.value) || '').trim();
    const price = Number((priceEl && priceEl.value) || '');
    const priceUnit = defaultPriceUnit(unit);
    const b = add({ name, qty, unit, expiry, price: isFinite(price) && price > 0 ? price : 0, priceUnit, source:'manual', loose });
    if(!b || b.full){ toastSafe('添加失败：库存已达上限或数据不合法'); return; }
    if(isFinite(price) && price > 0) setUnitPrice(name, price, priceUnit);
    nameEl.value = ''; if(amtEl) amtEl.value = ''; if(expEl) expEl.value = ''; if(priceEl) priceEl.value = '';
    saveSafe();
    renderPantry();
    try{ if(typeof renderShopping === 'function') renderShopping(); }catch(err){}
    toastSafe('已入库：' + name + ' ' + fmtQty(b.qty) + b.unit + (b.expiry ? '（' + b.expiry + ' 到期）' : ''));
  }
