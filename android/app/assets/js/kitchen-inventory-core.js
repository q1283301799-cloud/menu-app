/* Menu App · kitchen-inventory-core.js（从 kitchen-v4.js 拆出：库存状态、批次、FIFO 扣减、撤销、丢弃、统计） */
(function(){
  'use strict';
  const { normName, round3, round2, fmtQty, fmtMoney, parseAmount, convert, nowMs, todayStr, saveSafe, getState } = window.KitchenUnits;
  const uidK = (...a) => window.KitchenUnits.uidK(...a);
  const pantryEnsured = new WeakMap();
  const queueExpirySync = () => { try{ if(window.KitchenRuntime && window.KitchenRuntime.queueExpirySync) return window.KitchenRuntime.queueExpirySync(); }catch(_e){ if(typeof reportMenuError === 'function') reportMenuError('kitchen-inventory-core', _e); } };
  /* =========================================================
     2. 状态与迁移
     ========================================================= */
  function ensure(){
    const st = getState();
    if(!st) return null;
    if(!Array.isArray(st.pantry)) st.pantry = [];
    if(!Array.isArray(st.pantryLog)) st.pantryLog = [];
    if(!Array.isArray(st.leftoverLog)) st.leftoverLog = [];
    if(st.leftoverLog.length > 2000) st.leftoverLog = st.leftoverLog.slice(-2000);
    if(!st.household || typeof st.household !== 'object') st.household = {};
    const hh = st.household;
    const ld = Number(hh.leftoverDays), sd = Number(hh.soonDays);
    hh.leftoverDays = isFinite(ld) ? Math.max(1, Math.min(14, Math.round(ld))) : 2;
    hh.soonDays = isFinite(sd) ? Math.max(1, Math.min(14, Math.round(sd))) : 3;
    hh.expiryReminder = hh.expiryReminder !== false;
    hh.expiryTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(hh.expiryTime || '') ? hh.expiryTime : '09:00';
    if(!st.shop || typeof st.shop !== 'object') st.shop = { budget:0, prices:{} };
    if(!st.shop.unitPrices || typeof st.shop.unitPrices !== 'object') st.shop.unitPrices = {};
    if(!Array.isArray(st.reminders)) st.reminders = [];
    /* 旧数据迁移：只有 amount 字符串的库存条目补出 qty/unit/boughtAt */
    if(pantryEnsured.get(st.pantry) === st.pantry.length) return;
    const validPantry = st.pantry.filter(p => p && typeof p === 'object');
    if(validPantry.length !== st.pantry.length) st.pantry = validPantry;
    const pantry = st.pantry;
    pantry.forEach(p => {
      let qty = Number(p.qty);
      let unit = String(p.unit || '').trim();
      if(!isFinite(qty) || qty <= 0 || !unit){
        const pa = parseAmount(p.amount != null ? p.amount : '');
        if(pa.loose || pa.qty == null){
          /* 兼容纯数字（旧版“数量”输入框） */
          const n = Number(String(p.amount || '').trim());
          if(String(p.amount || '').trim() !== '' && isFinite(n) && n > 0){ qty = n; unit = '份'; p.loose = false; }
          else { qty = 1; unit = '份'; p.loose = true; }
        }else{ qty = pa.qty; unit = pa.unit; p.loose = false; }
        p.qty = round3(qty); p.unit = unit;
      }
      if(!p.amount) p.amount = fmtQty(p.qty) + p.unit;
      if(!p.id) p.id = uidK('pn');
      if(!isFinite(Number(p.price)) || Number(p.price) < 0) p.price = 0;
      if(!p.priceUnit) p.priceUnit = p.unit;
      if(!Number(p.boughtAt)) p.boughtAt = Date.parse(p.addedAt || '') || Date.parse(p.createdAt || '') || 0;
      if(!p.source) p.source = 'manual';
    });
    pantryEnsured.set(pantry, pantry.length);
  }
  function daysLeft(expiry){
    if(!expiry || !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) return null;
    if(typeof pantryDaysLeft === 'function') return pantryDaysLeft(expiry);
    const t = new Date(todayStr() + 'T00:00:00').getTime();
    const e = new Date(expiry + 'T00:00:00').getTime();
    return Math.round((e - t) / 86400000);
  }
  function soonDays(){ const st = getState(); return (st && st.household && st.household.soonDays) || 3; }

  /* =========================================================
     3. 库存 API
     ========================================================= */
  function pruneLog(){
    const st = getState();
    if(st.pantryLog.length > 5000) st.pantryLog = st.pantryLog.slice(-5000);
  }
  function pushLog(entry){
    const st = getState();
    const e = Object.assign({
      id: uidK('pl'), txId:'', type:'adjust', at: nowMs(), name:'', qty:0, unit:'份',
      batchId:'', expiry:'', price:0, cost:0, dishId:'', dishName:'', cookHistoryId:'', refId:'', source:''
    }, entry);
    st.pantryLog.push(e);
    pruneLog();
    return e;
  }
  function list(){ ensure(); return (getState().pantry || []).slice(); }
  function findBatch(id){ ensure(); return getState().pantry.find(b => b.id === id) || null; }
  function batchesOf(name, includeExpired){
    ensure();
    const key = normName(name);
    return getState().pantry.filter(b => b && normName(b.name) === key && Number(b.qty) > 0.0005 && (includeExpired !== false || true));
  }
  function setUnitPrice(name, price, unit){
    ensure();
    const key = normName(name); const p = Number(price);
    if(!key || !isFinite(p) || p <= 0) return;
    getState().shop.unitPrices[key] = { price: round2(p), unit: unit || '份' };
  }
  function getUnitPrice(name){ ensure(); return getState().shop.unitPrices[normName(name)] || null; }

  /* 新增一批库存并写入 in 流水 */
  function add(o){
    ensure(); o = o || {};
    const st = getState();
    const name = String(o.name || '').trim().slice(0, 50);
    if(!name) return null;
    let qty = Number(o.qty);
    if(!isFinite(qty) || qty <= 0){
      const pa = parseAmount(o.amount != null ? o.amount : '');
      if(pa.qty == null) return null;
      qty = pa.qty; o.unit = o.unit || pa.unit;
    }
    const unit = String(o.unit || '份').trim().slice(0, 10) || '份';
    const expiry = /^\d{4}-\d{2}-\d{2}$/.test(o.expiry || '') ? o.expiry : '';
    const price = Math.max(0, Math.min(100000, Number(o.price) || 0));
    const t = nowMs();
    if(st.pantry.length >= 500){ return { full:true, error:'pantry_full' }; }
    const b = {
      id: o.id || uidK('pn'),
      name, qty: round3(Math.min(100000, qty)), unit,
      amount: fmtQty(Math.min(100000, qty)) + unit,
      expiry,
      price: round2(price),
      priceUnit: String(o.priceUnit || unit).slice(0, 10) || unit,
      source: ['manual','shopping','migration','share'].includes(o.source) ? o.source : 'manual',
      shopKey: String(o.shopKey || '').slice(0, 80),
      loose: o.loose === true,
      boughtAt: Number(o.boughtAt) > 0 ? Number(o.boughtAt) : t,
      createdAt: t, updatedAt: t,
      addedAt: new Date(t).toISOString(),
      syncAt: 0, syncDevice: ''
    };
    st.pantry.push(b); pantryEnsured.set(st.pantry, st.pantry.length);
    if(b.price > 0) setUnitPrice(name, b.price, b.priceUnit);
    let inCost = 0;
    if(b.price > 0){
      const pu = b.priceUnit || b.unit;
      const cv = (pu && pu !== b.unit) ? convert(b.qty, b.unit, pu) : b.qty;
      inCost = round2(b.price * (cv != null ? cv : b.qty));
    }
    pushLog({ txId:'in_' + b.id, type:'in', name:b.name, qty:b.qty, unit:b.unit, batchId:b.id, expiry:b.expiry, price:b.price, cost:inCost, source:b.source });
    queueExpirySync();
    return b;
  }

  /* FIFO 扣减：跳过已过期批次，未过期按到期日升序 → 入库时间升序 */
  function consume(name, qty, unit, opts){
    ensure(); opts = opts || {};
    const st = getState();
    const key = normName(name);
    const reqQty = Number(qty);
    const reqUnit = String(unit || '').trim() || '份';
    const base = { txId: opts.txId || uidK('tx'), ok:false, deducted:0, unit:reqUnit, shortage:0, expiredSkipped:[], mismatch:[], details:[], deduplicated:false };
    if(!key || !isFinite(reqQty) || reqQty <= 0) return Object.assign(base, { reason:'invalid' });
    if(opts.cookHistoryId){
      const dup = st.pantryLog.some(e => e && e.type === 'out' && e.cookHistoryId === opts.cookHistoryId && normName(e.name) === key);
      if(dup) return Object.assign(base, { ok:true, deduplicated:true, txId: opts.txId || '' });
    }
    const all = st.pantry.filter(b => b && normName(b.name) === key && Number(b.qty) > 0.0005);
    const expiredSkipped = [], cands = [];
    all.forEach(b => {
      const d = daysLeft(b.expiry);
      if(d !== null && d < 0) expiredSkipped.push({ id:b.id, name:b.name, qty:b.qty, unit:b.unit, expiry:b.expiry, days:d });
      else cands.push(b);
    });
    cands.sort((a, b) => {
      const ea = a.expiry || '9999-12-31', eb = b.expiry || '9999-12-31';
      if(ea !== eb) return ea < eb ? -1 : 1;
      const ba = Number(a.boughtAt) || 0, bb = Number(b.boughtAt) || 0;
      if(ba !== bb) return ba - bb;
      return (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);
    });
    let remaining = round3(reqQty), deducted = 0;
    const details = [], mismatch = [], logEntries = [];
    const txId = base.txId;
    for(const b of cands){
      if(remaining <= 1e-9) break;
      const per = convert(1, reqUnit, b.unit);
      if(per == null){
        if(!mismatch.some(m => m.unit === b.unit)) mismatch.push({ name:b.name, unit:b.unit, requestUnit:reqUnit });
        continue;
      }
      const needInBatch = round3(remaining * per);
      const take = Math.min(b.qty, needInBatch);
      if(take <= 1e-9) continue;
      const takeInReq = per === 1 ? take : round3(take / per);
      b.qty = round3(b.qty - take);
      b.updatedAt = nowMs();
      b.amount = fmtQty(Math.max(0, b.qty)) + b.unit;
      if(opts.cookHistoryId) { b.syncAt = Date.now(); }
      logEntries.push({ txId, type:'out', name:b.name, qty:take, unit:b.unit, batchId:b.id, expiry:b.expiry || '', price: Number(b.price) || 0,
        dishId: opts.dishId || '', dishName: opts.dishName || '', cookHistoryId: opts.cookHistoryId || '', refId: opts.refId || '', source:'cook' });
      details.push({ batchId:b.id, qty:take, unit:b.unit, name:b.name });
      deducted = round3(deducted + takeInReq);
      remaining = round3(remaining - takeInReq);
    }
    /* 移除已用尽的批次 */
    st.pantry = st.pantry.filter(b => !(Number(b.qty) <= 0.0005));
    if(deducted > 0) logEntries.forEach(pushLog);
    queueExpirySync();
    const res = Object.assign(base, {
      txId, ok: deducted > 0, deducted, shortage: Math.max(0, round3(remaining)),
      expiredSkipped, mismatch, details
    });
    if(deducted <= 0) res.reason = (all.length === 0 ? 'not_found' : (mismatch.length ? 'unit_mismatch' : 'out_of_stock'));
    return res;
  }

  /* 撤销一次扣减（按 txId 冲正，重复调用只生效一次） */
  function revert(txId){
    ensure();
    const st = getState();
    const outs = st.pantryLog.filter(e => e && e.txId === txId && e.type === 'out');
    if(!outs.length) return { ok:false, reason:'not_found', reverted:0, deduplicated:false };
    const already = st.pantryLog.some(e => e && e.txId === txId && e.type === 'revert');
    if(already) return { ok:true, reverted:0, deduplicated:true };
    let reverted = 0; const t = nowMs();
    outs.forEach(e => {
      let b = st.pantry.find(x => x.id === e.batchId);
      if(b){
        b.qty = round3(Number(b.qty) + Number(e.qty));
        b.amount = fmtQty(b.qty) + b.unit;
        b.updatedAt = t; b.syncAt = t;
      }else{
        b = {
          id: e.batchId || uidK('pn'), name: e.name, qty: round3(e.qty), unit: e.unit, amount: fmtQty(e.qty) + e.unit,
          expiry: e.expiry || '', price: Number(e.price) || 0, priceUnit: e.unit, source:'manual', shopKey:'', loose:false,
          boughtAt: t, createdAt: t, updatedAt: t, addedAt: new Date(t).toISOString(), syncAt: t, syncDevice: (st.sync && st.sync.deviceId) || ''
        };
        st.pantry.push(b);
      }
      pushLog({ txId, type:'revert', name:e.name, qty:e.qty, unit:e.unit, batchId:b.id, expiry:e.expiry || '', price:e.price || 0, dishId:e.dishId || '', dishName:e.dishName || '', cookHistoryId:e.cookHistoryId || '', refId:e.id });
      reverted++;
    });
    queueExpirySync();
    return { ok:true, reverted, deduplicated:false };
  }

  /* 丢弃（浪费）一批：记录 waste 流水并移除 */
  function waste(batchId, note){
    ensure();
    const st = getState();
    const i = st.pantry.findIndex(b => b.id === batchId);
    if(i < 0) return { ok:false, reason:'not_found', cost:0 };
    const b = st.pantry[i];
    let cost = 0;
    if(Number(b.price) > 0){
      const conv = convert(b.qty, b.unit, b.priceUnit || b.unit);
      if(conv != null) cost = round2(conv * Number(b.price));
    }
    st.pantry.splice(i, 1); pantryEnsured.set(st.pantry, st.pantry.length);
    pushLog({ txId:'waste_' + b.id, type:'waste', name:b.name, qty:b.qty, unit:b.unit, batchId:b.id, expiry:b.expiry || '', price: cost / (b.qty || 1), refId: b.id, source:'waste', dishName: note || '' });
    const entry = st.pantryLog[st.pantryLog.length - 1];
    if(entry) entry.cost = cost;
    queueExpirySync();
    return { ok:true, cost, name:b.name, qty:b.qty, unit:b.unit };
  }
  /* 删除批次（不计浪费，仅记 adjust 审计） */
  function removeBatch(batchId, note){
    ensure();
    const st = getState();
    const i = st.pantry.findIndex(b => b.id === batchId);
    if(i < 0) return false;
    const b = st.pantry[i];
    st.pantry.splice(i, 1);
    pushLog({ txId:'adjust_' + b.id, type:'adjust', name:b.name, qty:b.qty, unit:b.unit, batchId:b.id, expiry:b.expiry || '', note: note || '删除批次' });
    queueExpirySync();
    return true;
  }

  function summary(){
    ensure();
    const st = getState();
    const sd = soonDays();
    let expired = 0, soon = 0, batches = 0;
    const names = new Set();
    const listSoon = [];
    st.pantry.forEach(b => {
      if(!(Number(b.qty) > 0.0005)) return;
      batches++; names.add(normName(b.name));
      const d = daysLeft(b.expiry);
      if(d === null) return;
      if(d < 0){ expired++; listSoon.push({ name:b.name, qty:b.qty, unit:b.unit, expiry:b.expiry, days:d, expired:true }); }
      else if(d <= sd){ soon++; listSoon.push({ name:b.name, qty:b.qty, unit:b.unit, expiry:b.expiry, days:d, expired:false }); }
    });
    return { names: names.size, batches, expired, soon, expiring: expired + soon, list: listSoon };
  }
  /* 按名称分组，最早到期的排前面 */
  function groups(){
    ensure();
    const st = getState();
    const sd = soonDays();
    const map = new Map();
    st.pantry.forEach(b => {
      if(!(Number(b.qty) > 0.0005)) return;
      const key = normName(b.name);
      if(!map.has(key)) map.set(key, { key, name: b.name, batches: [], totals: [], expired:0, soon:0 });
      const g = map.get(key);
      g.batches.push(b);
      const t = g.totals.find(x => x.unit === b.unit);
      if(t) t.qty = round3(t.qty + Number(b.qty)); else g.totals.push({ unit: b.unit, qty: round3(Number(b.qty)) });
    });
    const out = [];
    map.forEach(g => {
      g.batches.sort((a, b) => { const ea = a.expiry || '9999-12-31', eb = b.expiry || '9999-12-31'; return ea < eb ? -1 : ea > eb ? 1 : (Number(a.boughtAt) || 0) - (Number(b.boughtAt) || 0); });
      g.batches.forEach(b => {
        const d = daysLeft(b.expiry);
        if(d === null) return;
        if(d < 0) g.expired++; else if(d <= sd) g.soon++;
      });
      g.batchCount = g.batches.length;
      g.sortKey = g.expired ? -2 : g.soon ? -1 : 0;
      g.earliest = g.batches[0].expiry || '9999-12-31';
      out.push(g);
    });
    out.sort((a, b) => { if(a.sortKey !== b.sortKey) return a.sortKey - b.sortKey; if(a.earliest !== b.earliest) return a.earliest < b.earliest ? -1 : 1; return a.name.localeCompare(b.name, 'zh'); });
    return out;
  }
  function logOf(txId){ ensure(); return getState().pantryLog.filter(e => e && e.txId === txId); }
  function allLogs(){ ensure(); return getState().pantryLog.slice(); }
  function isReverted(txId){ ensure(); return getState().pantryLog.some(e => e && e.txId === txId && e.type === 'revert'); }

  window.KitchenInventoryCore = { ensure, daysLeft, soonDays, pruneLog, pushLog, list, findBatch, batchesOf, setUnitPrice, getUnitPrice, add, consume, revert, waste, removeBatch, summary, groups, logOf, allLogs, isReverted };
})();
