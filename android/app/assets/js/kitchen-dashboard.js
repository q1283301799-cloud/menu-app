/* =========================================================
     12. 厨房看板（浪费 / 周转 / 成本）
     ========================================================= */
  function startOfRange(kind){
    const today = todayStr();
    const d = new Date(today + 'T00:00:00');
    if(kind === 'week'){ const day = d.getDay(); const diff = day === 0 ? -6 : 1 - day; d.setDate(d.getDate() + diff); return (window.TimeUtil && TimeUtil.format) ? TimeUtil.format(d) : today; }
    if(kind === 'month'){ d.setDate(1); return (window.TimeUtil && TimeUtil.format) ? TimeUtil.format(d) : today; }
    if(kind === 'quarter'){ d.setMonth(d.getMonth() - 3); return (window.TimeUtil && TimeUtil.format) ? TimeUtil.format(d) : today; }
    if(kind === 'year'){ d.setMonth(0); d.setDate(1); return (window.TimeUtil && TimeUtil.format) ? TimeUtil.format(d) : today; }
    return '';
  }
  function wasteStats(kind){
    ensure();
    const st = getState();
    const start = startOfRange(kind || 'month');
    const logs = st.pantryLog.filter(e => e && e.type === 'waste' && (!start || toDateStr(e.at) >= start));
    let cost = 0; const byName = {};
    logs.forEach(e => {
      const c = Number(e.cost != null ? e.cost : (Number(e.price) > 0 ? Number(e.price) * Number(e.qty || 1) : 0)) || 0;
      cost += c;
      const k = normName(e.name);
      if(!byName[k]) byName[k] = { name: e.name, count: 0, qty: 0, unit: e.unit, cost: 0 };
      byName[k].count++; byName[k].qty = round3(byName[k].qty + Number(e.qty || 0)); byName[k].cost = round2(byName[k].cost + c);
    });
    const top = Object.values(byName).sort((a, b) => b.count - a.count || b.cost - a.cost).slice(0, 3);
    return { count: logs.length, cost: round2(cost), top };
  }
  function toDateStr(ms){
    const t = new Date(Number(ms) || 0);
    return t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
  }
  function logCostOf(e){
    if(!e) return 0;
    const c = Number(e.cost);
    if(isFinite(c) && c > 0) return c;
    const p = Number(e.price);
    return (isFinite(p) && p > 0) ? p * Number(e.qty || 0) : 0;
  }
  /* 看板指标 1：采购支出（账本优先；账本为空时回退到带价入库流水） */
  function purchaseSpend(kind){
    const st = getState();
    const start = startOfRange(kind || 'month');
    let total = 0, count = 0;
    (st.expenses || []).forEach(e => {
      if(!e) return;
      const d = String(e.date || toDateStr(e.at || e.ts || 0));
      if(start && d < start) return;
      const amt = Number(e.amount);
      if(!isFinite(amt) || amt <= 0) return;
      total += amt; count++;
    });
    if(count === 0){
      (st.pantryLog || []).forEach(e => {
        if(!e || e.type !== 'in') return;
        if(start && toDateStr(e.at) < start) return;
        const c = logCostOf(e);
        if(c > 0){ total += c; count++; }
      });
    }
    return { total: round2(total), count, has: count > 0 };
  }
  /* 看板指标 4：临期消耗率 = 进入临期窗口(soonDays)后、到期前被消耗的批次 ÷ 有到期日的入库批次 */
  function expiryConsumeRate(kind){
    ensure();
    const st = getState();
    const start = startOfRange(kind || 'month');
    const sd = soonDays();
    const logs = st.pantryLog || [];
    const nowT = nowMs();
    /* 只看已经进入过临期窗口（到期日 - soonDays <= 现在）的批次；还早的批次不计入分母 */
    const inBatches = logs.filter(e => {
      if(!e || e.type !== 'in' || !e.expiry || !/^\d{4}-\d{2}-\d{2}$/.test(e.expiry) || !e.batchId) return false;
      if(start && toDateStr(e.at) < start) return false;
      const winStart = new Date(e.expiry + 'T00:00:00').getTime() - sd * 86400000;
      return winStart <= nowT;
    });
    if(!inBatches.length) return { rate:null, consumed:0, total:0, has:false };
    const outByBatch = {};
    logs.forEach(e => { if(e && e.type === 'out' && e.batchId){ (outByBatch[e.batchId] = outByBatch[e.batchId] || []).push(e); } });
    let consumed = 0;
    inBatches.forEach(b => {
      const expEnd = new Date(b.expiry + 'T23:59:59').getTime();
      const winStart = new Date(b.expiry + 'T00:00:00').getTime() - sd * 86400000;
      const outs = outByBatch[b.batchId] || [];
      if(outs.some(o => { const t = Number(o.at) || 0; return t >= winStart && t <= expEnd; })) consumed++;
    });
    return { rate: Math.round(consumed / inBatches.length * 1000) / 10, consumed, total: inBatches.length, has:true };
  }
  /* 看板指标 6：剩菜复用次数（加入今晚 + 吃掉一份） */
  function leftoverReuseCount(kind){
    const st = getState();
    const start = startOfRange(kind || 'month');
    return ensureLeftoverLog().filter(e => e && (!start || String(e.date || toDateStr(e.at)) >= start)).length;
  }
  function boardStats(kind){
    kind = kind || 'month';
    ensure();
    const st = getState();
    const start = startOfRange(kind);
    const logs = st.pantryLog.filter(e => e && (!start || toDateStr(e.at) >= start));
    const ins = logs.filter(e => e.type === 'in').length;
    const outs = logs.filter(e => e.type === 'out').length;
    const waste = wasteStats(kind);
    const cooks = (st.cookHistory || []).filter(c => !start || String(c.date || '') >= start);
    const outNames = {};
    logs.filter(e => e.type === 'out').forEach(e => { const k = normName(e.name); if(!outNames[k]) outNames[k] = { name: e.name, n: 0 }; outNames[k].n++; });
    const topUsed = Object.values(outNames).sort((a, b) => b.n - a.n).slice(0, 3);
    /* 做菜成本估算：按当前单价估算区间内做过的菜（仅已定价菜品） */
    let estCost = 0, estCooks = 0;
    cooks.forEach(c => {
      const d = (st.dishes || []).find(x => x.id === c.dishId);
      if(!d) return;
      const cc = dishCost(d, c.servings || d.defaultServings || d.servings || 2);
      if(cc.items.length){ estCost += cc.total; estCooks++; }
    });
    /* 浪费率：优先金额口径（浪费金额 ÷ 入库金额），无金额数据时退到次数口径 */
    let inCost = 0;
    logs.filter(e => e.type === 'in').forEach(e => { inCost += logCostOf(e); });
    let wasteRate = null, wasteBasis = 'none';
    if(inCost > 0){ wasteRate = Math.round(waste.cost / inCost * 1000) / 10; wasteBasis = 'money'; }
    else if(ins > 0 || waste.count > 0){ wasteRate = Math.round(waste.count / Math.max(1, ins + waste.count) * 1000) / 10; wasteBasis = 'count'; }
    const spend = purchaseSpend(kind);
    const expiry = expiryConsumeRate(kind);
    const leftoverReuse = leftoverReuseCount(kind);
    const expiredNow = summary().expired;
    return {
      ins, outs, waste, topUsed, cooks: cooks.length, estCost: round2(estCost), estCooks,
      expiredNow, spend, wasteRate, wasteBasis, inCost: round2(inCost), expiry, leftoverReuse,
      dishCostHas: estCooks > 0
    };
  }
  function renderBoard(){
    const topEl = qs('#analyticsTop');
    if(!topEl) return;
    const card = topEl.closest('.card');
    if(!card) return;
    let box = qs('#kkBoard'); if(!box){ box = document.createElement('div'); box.id = 'kkBoard'; box.className = 'card'; card.insertAdjacentElement('afterend', box); }
    const kind = (qs('#analyticsRange') && qs('#analyticsRange').value) || 'month';
    const b = boardStats(kind);
    const w = b.waste;
    const rangeTxt = kind === 'week' ? '本周' : kind === 'year' ? '今年' : !kind ? '全部' : kind === 'all' ? '全部' : kind === 'quarter' ? '近三月' : '本月';
    const dash = '—';
    const mSpend = b.spend.has ? '¥' + fmtMoney(b.spend.total) : '¥0.00';
    const mDish = b.dishCostHas ? '¥' + fmtMoney(b.estCost) : dash;
    const mWaste = b.wasteRate == null ? dash : b.wasteRate + '%';
    const mExpiry = b.expiry.has ? b.expiry.rate + '%' : dash;
    const mCook = String(b.cooks);
    const mLeft = String(b.leftoverReuse);
    box.innerHTML = `<h4 style="margin:0 0 8px;font-size:15px">厨房看板 <small class="memo-meta">${rangeTxt}</small></h4>
      <div class="kk-metrics">
        <div class="kk-metric" data-metric="spend"><small>采购支出</small><b data-val="${b.spend.has ? b.spend.total : 0}">${mSpend}</b><small>${b.spend.count} 笔</small></div>
        <div class="kk-metric" data-metric="dishcost"><small>菜品成本</small><b data-val="${b.dishCostHas ? b.estCost : -1}">${mDish}</b><small>${b.estCooks} 次已定价</small></div>
        <div class="kk-metric" data-metric="wasterate"><small>浪费率</small><b data-val="${b.wasteRate == null ? -1 : b.wasteRate}">${mWaste}</b><small>${b.wasteBasis === 'money' ? '¥' + fmtMoney(w.cost) + ' / 入库 ¥' + fmtMoney(b.inCost) : b.wasteBasis === 'count' ? '丢弃 ' + w.count + ' 次（按次估算）' : '暂无数据'}</small></div>
        <div class="kk-metric" data-metric="expiryrate"><small>临期消耗率</small><b data-val="${b.expiry.has ? b.expiry.rate : -1}">${mExpiry}</b><small>${b.expiry.has ? b.expiry.consumed + ' / ' + b.expiry.total + ' 批' : '暂无到期批次'}</small></div>
        <div class="kk-metric" data-metric="cooks"><small>做饭次数</small><b data-val="${b.cooks}">${mCook}</b><small>已过期 ${b.expiredNow} 样</small></div>
        <div class="kk-metric" data-metric="leftoverreuse"><small>剩菜复用次数</small><b data-val="${b.leftoverReuse}">${mLeft}</b><small>加入今晚 / 吃掉一份</small></div>
      </div>
      <div class="kk-cols" style="margin-top:8px">
        <div class="kk-col"><b>库存周转</b><small>入库 ${b.ins} 笔 · 出库 ${b.outs} 笔</small><small>${w.top.length ? '丢弃最多：' + escH(w.top.map(x => x.name + '×' + x.count).join('、')) : '暂无丢弃记录'}</small></div>
        <div class="kk-col"><b>消耗最多</b><small>${b.topUsed.length ? escH(b.topUsed.map(x => x.name + '×' + x.n).join('、')) : '暂无扣减记录'}</small><small>另有 ${Math.max(0, b.ins - 0)} 笔入库记录</small></div>
      </div>
      <div class="row" style="margin-top:8px"><button class="btn sm" id="kkBoardRefresh" type="button">刷新看板</button></div>`;
    const rf = qs('#kkBoardRefresh'); if(rf) rf.onclick = renderBoard;
  }
