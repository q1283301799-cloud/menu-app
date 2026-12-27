/* =========================================================
   Menu App · kitchen-v4.js  (v3.118)
   厨房业务闭环：库存批次 / 流水台账 / FIFO 扣减 / 采购入库 /
   缺料进采购 / 剩菜生成 / 临期提醒 / 撤销 / 丢弃浪费记录 /
   菜品成本与营养估算 / 过敏原自动映射 / 库存感知周菜单 / 厨房看板
   —— 全部通过挂载 window 提供测试接口：window.MenuInventory / window.KitchenV4
   ========================================================= */
(function(){
  'use strict';
  const qs = s => document.querySelector(s);
  const qsa = s => Array.from(document.querySelectorAll(s));
  const escH = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const pad2 = n => String(n).padStart(2, '0');
  const nowMs = () => Date.now();
  const getState = () => (typeof state !== 'undefined' ? state : null);
  function todayStr(){
    if(window.TimeUtil && TimeUtil.today) return TimeUtil.today();
    const d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function addDays(dateStr, n){
    if(window.TimeUtil && TimeUtil.addDays) return TimeUtil.addDays(dateStr, n);
    const d = new Date(dateStr + 'T00:00:00'); d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function uidK(prefix){ return (prefix || 'k') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  const round3 = n => Math.round((Number(n) || 0) * 1000) / 1000;
  const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const fmtQty = n => { const v = round3(n); return Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : String(v); };
  const fmtMoney = n => { const v = round2(n); return (Math.abs(v - Math.round(v)) < 1e-9) ? String(Math.round(v)) : v.toFixed(2).replace(/0$/, ''); };
  function normName(name){
    if(typeof pantryNormalize === 'function') return pantryNormalize(name);
    return String(name || '').toLowerCase().replace(/[\s（）()【】\[\]]/g, '');
  }
  function saveSafe(){
    try{ if(typeof save === 'function') save('kitchen'); else if(typeof saveNow === 'function') saveNow(); }catch(e){}
  }
  function toastSafe(msg){ try{ if(typeof toast === 'function') toast(msg); }catch(e){} }

  /* =========================================================
     1. 单位换算
     ========================================================= */
  const MASS = { mg:0.001, g:1, '克':1, kg:1000, '千克':1000, '公斤':1000, '斤':500, '两':50 };
  const VOL = { ml:1, '毫升':1, l:1000, '升':1000 };
  const COUNT_UNITS = ['个','只','颗','枚','根','条','把','棵','片','块','瓣','杯','碗','勺','大勺','小勺','汤匙','茶匙','滴','盒','袋','包','瓶','罐','头','穗','份','朵','粒','张','卷','板','听','桶','捆'];
  const UNIT_ALIAS = { '个':'个','只':'只','枚':'枚','颗':'颗' };
  function normUnit(u){
    const raw = String(u == null ? '' : u).trim();
    if(!raw) return null;
    const low = raw.toLowerCase();
    if(MASS[low] != null) return { dim:'mass', base:MASS[low], label: low };
    if(VOL[low] != null) return { dim:'vol', base:VOL[low], label: low };
    if(COUNT_UNITS.includes(raw)) return { dim:'count', base:0, label: raw };
    return null;
  }
  function convert(qty, from, to){
    const n = Number(qty);
    if(!isFinite(n)) return null;
    const a = normUnit(from), b = normUnit(to);
    if(!a || !b) return null;
    if(a.dim === b.dim && a.dim !== 'count') return round3(n * a.base / b.base);
    if(a.dim === 'count' && b.dim === 'count' && a.label === b.label) return round3(n);
    return null;
  }
  /* "6个"→{qty:6,unit:'个'}；"100 g"→{qty:100,unit:'g'}；"适量"→{qty:null,unit:'',loose:true} */
  function parseAmount(text){
    const s = String(text == null ? '' : text).trim();
    if(!s) return { qty:null, unit:'', loose:true };
    if(/适量|少许|少量|若干|随意|一点|些许|按需/.test(s)) return { qty:null, unit:'', loose:true };
    const m = /(\d+(?:\.\d+)?)\s*(kg|千克|公斤|mg|ml|毫升|汤匙|茶匙|大勺|小勺|g|克|斤|两|l|升|[个只颗粒枚根条把棵片块瓣杯碗勺滴盒袋包瓶罐头穗份朵粒张卷板听桶捆])?/i.exec(s);
    if(!m) return { qty:null, unit:'', loose:true };
    const qty = Number(m[1]);
    if(!isFinite(qty) || qty <= 0) return { qty:null, unit:'', loose:true };
    let unit = m[2] || '份';
    if(unit === 'L' || unit === 'l') unit = 'l';
    return { qty: round3(Math.min(100000, qty)), unit, loose:false };
  }
  function defaultPriceUnit(unit){
    const u = normUnit(unit);
    if(u && (u.dim === 'mass' || u.dim === 'vol')) return '斤';
    return unit || '份';
  }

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
    st.pantry = st.pantry.filter(p => p && typeof p === 'object');
    st.pantry.forEach(p => {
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
    st.pantry.push(b);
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
    st.pantry.splice(i, 1);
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

  /* =========================================================
     4. 过敏原自动映射 + 家庭忌口
     ========================================================= */
  const ALLERGEN_RULES = [
    { tag:'花生', re:/花生/ },
    { tag:'坚果', re:/核桃|腰果|杏仁|榛子|开心果|松子|夏威夷果|碧根果|坚果/ },
    { tag:'麸质', re:/面粉|面条|挂面|面包|吐司|馒头|饺子皮|馄饨皮|啤酒|大麦|小麦|黑麦|意面|通心粉|油条|饼干|蛋糕|低筋|高筋|中筋|面筋/ },
    { tag:'蛋', re:/鸡蛋|鸭蛋|鹌鹑蛋|咸蛋|皮蛋|蛋清|蛋黄|蛋白|蛋液|蛋糊|蛋皮/ },
    { tag:'奶', re:/牛奶|奶酪|芝士|黄油|奶油|淡奶油|炼乳|奶粉|酸奶|乳清/ },
    { tag:'大豆', re:/大豆|黄豆|豆浆|豆腐|豆干|腐竹|豆皮|毛豆|黑豆|酱油|味噌|豆瓣酱|豆豉|豆芽/ },
    { tag:'鱼', re:/鱼露|鱼片|鱼丸|鱼干|三文鱼|鲈鱼|鲫鱼|草鱼|鳕鱼|带鱼|黄鱼|沙丁鱼|金枪鱼|鱼/ },
    { tag:'甲壳类', re:/虾|蟹|龙虾|明虾|基围虾|小龙虾|皮皮虾|蟹柳/ },
    { tag:'芝麻', re:/芝麻|香油/ },
    { tag:'贝类', re:/蛤|蚝|牡蛎|扇贝|青口|花甲|鲍鱼|蛏/ }
  ];
  function autoAllergens(dish){
    const tags = new Set();
    if(!dish) return [];
    (Array.isArray(dish.ingredients) ? dish.ingredients : []).forEach(ing => {
      const n = String(ing && (ing.name || ing.ingredient) || '');
      if(!n) return;
      ALLERGEN_RULES.forEach(r => { if(r.re.test(n)) tags.add(r.tag); });
    });
    return Array.from(tags);
  }
  function dishAllergens(dish){
    const manual = dish && Array.isArray(dish.allergens) ? dish.allergens : (dish && typeof dish.allergens === 'string' ? dish.allergens.split(/[、,，\s]+/) : []);
    const set = new Set();
    manual.forEach(x => { const t = String(x || '').trim(); if(t) set.add(t); });
    autoAllergens(dish).forEach(t => set.add(t));
    return Array.from(set);
  }
  function kwList(obj){
    if(!obj) return [];
    const out = [];
    ['allergens','avoid'].forEach(k => { (Array.isArray(obj[k]) ? obj[k] : []).forEach(x => { const t = String(x || '').trim(); if(t && !out.includes(t)) out.push(t); }); });
    return out;
  }
  function allergenMatch(kw, dish){
    const tags = dishAllergens(dish);
    const names = (Array.isArray(dish && dish.ingredients) ? dish.ingredients : []).map(i => String(i && (i.name || i.ingredient) || '')).join(' ');
    if(names.includes(kw)) return true;
    return tags.some(t => t === kw || t.includes(kw) || kw.includes(t));
  }
  /* 覆盖 profileHits / dishDietHits：在原配料名匹配基础上叠加自动过敏原标签 */
  function profileHitsV2(profile, dish){
    if(!profile || !dish) return [];
    return kwList(profile).filter(k => allergenMatch(k, dish));
  }
  function dishDietHitsV2(dish){
    const st = getState();
    if(!st || !dish) return [];
    const diet = st.diet || {};
    const kws = kwList(diet);
    (Array.isArray(st.profiles) ? st.profiles : []).forEach(p => kwList(p).forEach(k => { if(!kws.includes(k)) kws.push(k); }));
    return kws.filter(k => allergenMatch(k, dish));
  }
  function familyHitsV2(dish){
    const st = getState();
    return (Array.isArray(st && st.profiles) ? st.profiles : []).map(p => ({ profile:p, hits: profileHitsV2(p, dish) })).filter(x => x.hits.length);
  }
  function safeHitsV2(dish){ return dishDietHitsV2(dish); }

  /* =========================================================
     5. 成本 & 营养
     ========================================================= */
  function manualCostValue(v){
    if(typeof v === 'number') return Number.isFinite(v) ? v : NaN;
    if(typeof v !== 'string' || !/^\d+(?:\.\d+)?$/.test(v.trim())) return NaN;
    return Number(v.trim());
  }
  function ingredientCost(ing, factor){
    const name = String(ing && (ing.name || ing.ingredient) || '').trim();
    const pa = parseAmount(ing && ing.amount);
    if(!name) return { known:false, reason:'no_name' };
    const manual = manualCostValue(ing && ing.cost);
    if(Number.isFinite(manual) && manual >= 0 && manual <= 999999.99){
      const knownQty = !pa.loose && pa.qty != null;
      return { known:true, manual:true, name, cost: round2(manual * factor), need: knownQty ? round3(pa.qty * factor) : null, unit: pa.unit || '', unitPrice: round2(manual), priceUnit: '' };
    }
    if(pa.loose || pa.qty == null) return { known:false, reason:'amount', name };
    const need = round3(pa.qty * factor);
    const price = getUnitPrice(name);
    if(!price) return { known:false, reason:'price', name, need, unit: pa.unit };
    const conv = convert(need, pa.unit, price.unit);
    if(conv == null) return { known:false, reason:'unit', name, need, unit: pa.unit, priceUnit: price.unit };
    return { known:true, name, cost: round2(conv * price.price), need, unit: pa.unit, unitPrice: price.price, priceUnit: price.unit };
  }
  function dishCost(dish, servings){
    if(!dish) return { total:0, perServing:0, complete:true, items:[], missingPrice:[], unknownAmount:[], unitMismatch:[] };
    const base = Math.max(1, Number(dish.servings) || 2);
    const sv = Math.max(1, Number(servings) || Number(dish.defaultServings) || base);
    const factor = sv / base;
    const out = { total:0, perServing:0, complete:true, items:[], missingPrice:[], unknownAmount:[], unitMismatch:[] };
    (Array.isArray(dish.ingredients) ? dish.ingredients : []).forEach(ing => {
      const name = String(ing && (ing.name || ing.ingredient) || '').trim();
      if(!name) return;
      const r = ingredientCost(ing, factor);
      if(r.known){ out.items.push(r); out.total = round2(out.total + r.cost); }
      else if(r.reason === 'price'){ if(!out.missingPrice.some(x => x.name === name)) out.missingPrice.push({ name, unit: r.unit, qty: r.need }); out.complete = false; }
      else if(r.reason === 'unit'){ if(!out.unitMismatch.includes(name)) out.unitMismatch.push(name); out.complete = false; }
      else if(r.reason === 'amount'){ if(!out.unknownAmount.includes(name)) out.unknownAmount.push(name); out.complete = false; }
    });
    out.perServing = round2(out.total / sv);
    return out;
  }
  function dishNutrition(dish, servings){
    const st = getState();
    const nt = window.__menuNutritionTest;
    const out = { kcal:0, protein:0, fat:0, carbs:0, fiber:0, sodiumMg:0, matched:0, total:0, unmatched:[], uncounted:[], available:false };
    if(!dish) return out;
    const base = Math.max(1, Number(dish.servings) || 2);
    const sv = Math.max(1, Number(servings) || Number(dish.defaultServings) || base);
    const factor = sv / base;
    if(!nt || !Array.isArray(st.nutritionLibrary) || !st.nutritionLibrary.length) return out;
    const ings = Array.isArray(dish.ingredients) ? dish.ingredients : [];
    ings.forEach(ing => {
      const iname = String(ing && (ing.name || ing.ingredient) || '').trim();
      if(!iname) return;
      out.total++;
      const lib = nt.bestNutritionMatch(iname);
      if(!lib){ out.unmatched.push(iname); return; }
      const p = nt.parseIngredientGrams(ing);
      if(p.grams == null){ out.uncounted.push(iname + '（' + p.reason + '）'); return; }
      out.matched++;
      const p100 = lib.per100 || {};
      ['kcal','protein','fat','carbs','fiber','sodiumMg'].forEach(k => { out[k] += (Number(p100[k]) || 0) * p.grams * factor / 100; });
    });
    ['kcal','protein','fat','carbs','fiber','sodiumMg'].forEach(k => { out[k] = out[k] / sv; });
    out.available = out.matched > 0;
    return out;
  }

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

  /* =========================================================
     8. 临期提醒（合成每天的聚合提醒）
     ========================================================= */
  const EXPIRY_REMINDER_ID = '__expiry__';
  let expiryTimer = 0;
  function queueExpirySync(){
    if(expiryTimer) return;
    expiryTimer = setTimeout(() => { expiryTimer = 0; try{ syncExpiryReminder(); }catch(e){} }, 80);
  }
  function nextAtTime(hhmm){
    const parts = String(hhmm || '09:00').split(':');
    const hh = Math.max(0, Math.min(23, Number(parts[0]) || 0));
    const mm = Math.max(0, Math.min(59, Number(parts[1]) || 0));
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
    if(d.getTime() <= now.getTime() + 30000) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  function expiryTitle(s){
    if(s.expired > 0 && s.soon > 0) return `有 ${s.expired + s.soon} 样食材临期，其中 ${s.expired} 样已过期`;
    if(s.expired > 0) return `有 ${s.expired} 样食材已过期，请尽快处理`;
    return `有 ${s.soon} 样食材 ${soonDays()} 天内到期`;
  }
  function syncExpiryReminder(){
    ensure();
    const st = getState();
    if(!st) return { changed:false };
    const s = summary();
    const due = s.expired + s.soon;
    const idx = st.reminders.findIndex(r => r && (r.id === EXPIRY_REMINDER_ID || r.auto === 'expiry'));
    let changed = false;
    if(!st.household.expiryReminder || due <= 0){
      if(idx >= 0){ st.reminders.splice(idx, 1); changed = true; }
    }else{
      const title = expiryTitle(s);
      const at = nextAtTime(st.household.expiryTime);
      const prev = idx >= 0 ? st.reminders[idx] : null;
      const entry = { id: EXPIRY_REMINDER_ID, title, at, repeat:'daily', enabled:true, auto:'expiry' };
      if(!prev){ st.reminders.push(entry); changed = true; }
      else if(prev.title !== title || prev.at !== at || prev.repeat !== 'daily' || prev.enabled !== true){
        st.reminders[idx] = Object.assign({}, prev, entry); changed = true;
      }
    }
    if(changed){
      saveSafe();
      try{ if(window.mm3114Api && mm3114Api.syncReminders) mm3114Api.syncReminders(); }catch(e){}
      try{ if(typeof renderReminders === 'function') renderReminders(); }catch(e){}
    }
    return { changed, due };
  }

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
})();
