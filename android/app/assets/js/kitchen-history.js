/* =========================================================
     11. 做饭历史：撤销扣减
     ========================================================= */
  function renderCookInv(){
    const listEl = qs('#cookHistoryList');
    if(!listEl || !listEl.parentElement) return;
    let box = qs('#kkCookInv');
    if(!box){ box = document.createElement('div'); box.id = 'kkCookInv'; box.style.cssText = 'margin-top:8px'; listEl.parentElement.appendChild(box); }
    ensure();
    const st = getState();
    const items = (st.cookHistory || []).slice(-6).reverse().filter(c => c && c.inventory && Array.isArray(c.inventory.deducted) && c.inventory.deducted.length);
    if(!items.length){ box.innerHTML = ''; return; }
    box.innerHTML = '<div class="hint" style="margin-bottom:4px">最近做菜扣减（可一键撤销冲正）</div>' + items.map(c => {
      const inv = c.inventory;
      const done = isReverted(inv.txId);
      return `<div class="kk-inv-row"><span>${escH(c.date || '')} ${escH(c.dishName || '')}</span><span class="kk-dim">扣：${escH(inv.deducted.map(x => x.name + ' ' + fmtQty(x.qty) + x.unit).join('、'))}</span><span class="sp"></span>${done ? '<span class="pantry-badge ok">已撤销</span>' : `<button class="btn sm" data-kk-undo="${escH(inv.txId)}" type="button">撤销扣减</button>`}</div>`;
    }).join('');
  }
  document.addEventListener('click', e => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-kk-undo]') : null;
    if(!btn) return;
    const txId = btn.getAttribute('data-kk-undo');
    const r = revert(txId);
    if(r.ok && r.reverted > 0){
      saveSafe(); toastSafe('已撤销并恢复库存'); renderPantry(); renderCookInv();
      try{ if(typeof renderShopping === 'function') renderShopping(); }catch(err){}
    }else if(r.deduplicated){ toastSafe('该次扣减已经撤销过'); renderCookInv(); }
  });
