/* Menu App v3.148 — 营养总览 / 采购入库闭环 / 临期优先 / 价格历史 / 长图分享 / 书库增强 / 桌面常驻
   入口全部由本模块注入或在既有按钮上挂接，不新增后端依赖：
   ① 每日营养与饮水总览（统计页，读取 state.drinkLog 与 state.body.records 最近体重，33ml/kg 估算饮水目标）；
   ② 购物勾选购买 → 记录采购价（state.priceHistory）；入库/撤回沿用 kitchen-v4 的采购批次链路（shopCheckIn 已补默认分类保质期），
      这里负责「用掉」按钮（按批次数值扣减并写入统一 pantryLog 出库流水）与刷新 kitchen-v4 的每日聚合到期提醒（__expiry__，受 household.expiryReminder/expiryTime/soonDays 控制，并清理旧的 pantry_* 逐项提醒）；
   ③ 三餐/周计划「优先用临期库存食材」开关（appCfg.preferExpiring，由 app-core generateDayPlan 读取）；
   ④ 购物清单 / 当日菜单 / 本周菜单生成长图（Canvas → 预览弹窗 → 原生 saveFile 或浏览器下载）；
   ⑤ 菜谱书库：书名+正文搜索、阅读器书签（state.bookBookmarks）、当前页摘录存为备忘；
   ⑥ 桌面端（Electron）：托盘常驻 / 关闭最小化到托盘 / 开机自启 / 全局快捷键由主进程提供，桥接方法见 platform-bridge。 */
(function(){
  'use strict';
  const VERSION = '3.160';
  const $ = (sel, root)=> (root || document).querySelector(sel);
  const $$ = (sel, root)=> Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const escHtml = (v)=> String(v == null ? '' : v).replace(/[&<>"']/g, c=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const uidSafe = ()=> (typeof uid === 'function' ? uid() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
  const todayStr = ()=> (typeof TimeUtil !== 'undefined' && TimeUtil.today ? TimeUtil.today() : new Date().toISOString().slice(0, 10));
  const addDaysIso = (base, days)=>{
    if(typeof TimeUtil !== 'undefined' && TimeUtil.addDays) return TimeUtil.addDays(base, days);
    const d = new Date(base + 'T00:00:00'); d.setDate(d.getDate() + days);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  function isZhLang(){
    try{ return !(typeof appCfg !== 'undefined' && appCfg && appCfg.lang && appCfg.lang !== 'zh-CN'); }catch(e){ return true; }
  }
  function T(zh){
    if(isZhLang()) return zh;
    try{
      const lang = (typeof appCfg !== 'undefined' && appCfg && appCfg.lang) || 'en';
      const dict = (typeof LANG_DICTS !== 'undefined' && LANG_DICTS[lang]) || null;
      if(dict && typeof dict[zh] === 'string') return dict[zh];
      if(typeof EN !== 'undefined' && EN && typeof EN[zh] === 'string') return EN[zh];
    }catch(e){ /* 回退中文 */ }
    return zh;
  }
  function saveDomain(domain){
    try{ if(typeof window.save === 'function') window.save(domain); }catch(e){ console.warn('保存失败', e); }
  }

  /* ================= ① 每日营养 / 饮水总览 ================= */
  function dayKey(ts){
    const d = new Date(Number(ts) || 0);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function latestWeightKg(){
    const recs = (state.body && Array.isArray(state.body.records)) ? state.body.records : [];
    const valid = recs.filter(r=> r && Number.isFinite(Number(r.weightKg)) && Number(r.weightKg) >= 20 && Number(r.weightKg) <= 300);
    if(!valid.length) return 0;
    const sorted = valid.slice().sort((a, b)=> String(a.date || '').localeCompare(String(b.date || '')) || (Number(a.syncAt) || 0) - (Number(b.syncAt) || 0));
    return Number(sorted[sorted.length - 1].weightKg);
  }
  function nutritionSummary(nowTs){
    const today = todayStr();
    const start7 = addDaysIso(today, -6);
    const log = Array.isArray(state.drinkLog) ? state.drinkLog : [];
    const res = {
      todayCups: 0, todayMl: 0, todayKcal: 0, todaySugar: 0,
      weekCups: 0, weekMl: 0, weekKcal: 0, weekSugar: 0,
      weightKg: latestWeightKg(), goalMl: 1800, pct: 0
    };
    log.forEach(e=>{
      if(!e || typeof e !== 'object') return;
      const k = dayKey(e.at);
      if(k === today){
        res.todayCups++;
        res.todayMl += Number(e.ml) || 0;
        res.todayKcal += Number(e.kcal) || 0;
        res.todaySugar += Number(e.sugar) || 0;
      }
      if(k >= start7 && k <= today){
        res.weekCups++;
        res.weekMl += Number(e.ml) || 0;
        res.weekKcal += Number(e.kcal) || 0;
        res.weekSugar += Number(e.sugar) || 0;
      }
    });
    if(res.weightKg) res.goalMl = Math.round(Math.min(4000, Math.max(1200, res.weightKg * 33)) / 50) * 50;
    res.pct = Math.min(200, Math.round(res.todayMl / res.goalMl * 100));
    res.todayKcal = Math.round(res.todayKcal);
    res.todaySugar = Math.round(res.todaySugar * 10) / 10;
    res.weekKcal = Math.round(res.weekKcal);
    res.weekSugar = Math.round(res.weekSugar * 10) / 10;
    return res;
  }
  function ensureNutritionBox(){
    let box = $('#nutritionOverview');
    if(box) return box;
    const anchor = $('#drinkIntakeSummary');
    if(!anchor) return null;
    box = document.createElement('div');
    box.id = 'nutritionOverview';
    box.className = 'backup-info';
    box.setAttribute('aria-live', 'polite');
    box.style.marginTop = '6px';
    anchor.insertAdjacentElement('afterend', box);
    return box;
  }
  function renderNutritionOverview(){
    const box = ensureNutritionBox();
    if(!box) return;
    const s = nutritionSummary();
    const goalNote = s.weightKg ? ('按最近体重 ' + s.weightKg + ' kg × 33 ml/kg 估算') : ('未记录体重，按默认 1800 ml');
    const done = s.todayMl >= s.goalMl;
    box.innerHTML = '<div style="font-weight:600;margin-bottom:2px">' + escHtml(T('今日营养与饮水')) + '</div>' +
      '<div>' + escHtml(T('饮品')) + ' ' + s.todayCups + ' ' + escHtml(T('杯')) + ' · ' + s.todayMl + ' ml / ' + escHtml(T('目标')) + ' ' + s.goalMl + ' ml（' + s.pct + '%）' +
      (done ? ' ✓ ' + escHtml(T('已达标')) : ' · ' + escHtml(T('还差')) + ' ' + Math.max(0, s.goalMl - s.todayMl) + ' ml') + '</div>' +
      '<progress max="100" value="' + Math.min(100, s.pct) + '" style="width:100%;height:8px" aria-label="' + escHtml(T('今日饮水进度')) + '"></progress>' +
      '<div>' + escHtml(T('今日饮品热量')) + ' ' + s.todayKcal + ' kcal · ' + escHtml(T('糖')) + ' ' + s.todaySugar + ' g' +
      ' ｜ ' + escHtml(T('近 7 天')) + '：' + s.weekCups + ' ' + escHtml(T('杯')) + ' · ' + s.weekMl + ' ml · ' + s.weekKcal + ' kcal · ' + escHtml(T('糖')) + ' ' + s.weekSugar + ' g</div>' +
      '<div class="hint" style="margin-top:2px">' + escHtml(goalNote) + '；' + escHtml(T('仅统计饮品库「喝一杯」记录，不替代医生或营养师建议')) + '</div>';
  }

  /* ================= ② 购物 → 库存 → 提醒闭环 + 采购价格历史 ================= */
  const SHELF_DAYS = { vegetable: 3, meat: 2, seasoning: 180, staple: 14, other: 7 };
  function shelfDaysFor(name){
    const cat = (typeof shopCategory === 'function') ? shopCategory(name) : 'other';
    return SHELF_DAYS[cat] || 7;
  }
  function topPriceInfo(name){
    const hist = (state.priceHistory && state.priceHistory[name]) || [];
    if(!hist.length) return null;
    const last = hist[hist.length - 1];
    const prev = hist.length > 1 ? hist[hist.length - 2] : null;
    const avg = hist.reduce((sum, it)=> sum + (Number(it.price) || 0), 0) / hist.length;
    return { last: last.price, date: last.date, prev: prev ? prev.price : 0, avg: Math.round(avg * 100) / 100, count: hist.length };
  }
  function recordShopPrice(name){
    const price = (typeof shopPrice === 'function') ? shopPrice(name) : Number(state.shop && state.shop.prices && state.shop.prices[name]);
    if(!name || !Number.isFinite(price) || price <= 0) return null;
    if(!state.priceHistory || typeof state.priceHistory !== 'object' || Array.isArray(state.priceHistory)) state.priceHistory = {};
    const list = Array.isArray(state.priceHistory[name]) ? state.priceHistory[name].slice() : [];
    const today = todayStr();
    const entry = { date: today, price: Math.round(price * 100) / 100, at: Date.now() };
    if(list.length && list[list.length - 1].date === today) list[list.length - 1] = entry;
    else list.push(entry);
    state.priceHistory[name] = list.slice(-30);
    saveDomain('shopping');
    return entry;
  }
  /* v3.148：真正的入库/撤回由 kitchen-v4 的购物勾选监听（window.MenuInventory.shopCheckIn / shopCheckOut）完成，
     并已补上按分类默认保质期；这里只负责采购价格记录，避免同一勾选被两条链路重复入库。 */
  function onShopItemChecked(name, checked){
    if(!name) return;
    if(checked){
      const price = recordShopPrice(name);
      if(price && typeof toast === 'function') toast(T('已记录采购价：') + name + ' ¥' + price.price.toFixed(2));
      if(typeof window.renderPantry === 'function'){ try{ window.renderPantry(); }catch(e){ console.warn(e); } }
    }
    syncPantryReminders();
    renderPriceHistory();
    setTimeout(()=>{ try{ if(typeof renderShopping === 'function') renderShopping(); }catch(e){ console.warn(e); } }, 0);
  }
  /* 库存「用掉」：兼容 kitchen-v4 批次结构（qty/unit/boughtAt）与旧的 amount 字符串，写入统一 pantryLog 流水 */
  function consumePantry(id){
    if(!id || !Array.isArray(state.pantry)) return false;
    const idx = state.pantry.findIndex(p=> p && p.id === id);
    if(idx < 0) return false;
    const item = state.pantry[idx];
    const unit = String(item.unit || '').trim();
    const hasQty = Number.isFinite(Number(item.qty)) && Number(item.qty) > 0;
    let dec = 1;
    let removed = false;
    let leftText = '';
    if(hasQty && unit){
      dec = Math.min(1, Number(item.qty));
      const left = Math.round((Number(item.qty) - dec) * 1000) / 1000;
      if(left <= 0.0005){
        state.pantry.splice(idx, 1);
        removed = true;
      }else{
        item.qty = left;
        item.amount = String(left) + unit;
        item.updatedAt = Date.now();
        leftText = item.amount;
      }
    }else{
      const raw = String(item.amount || '').trim();
      const m = /^(\d+(?:\.\d+)?)(.*)$/.exec(raw);
      if(m && Number(m[1]) > 1){
        const next = Math.round((Number(m[1]) - 1) * 100) / 100;
        item.amount = String(next) + (m[2] || '');
        leftText = item.amount;
      }else{
        state.pantry.splice(idx, 1);
        removed = true;
      }
    }
    const log = Array.isArray(state.pantryLog) ? state.pantryLog : [];
    log.push({ id: uidSafe(), txId: 'use_' + uidSafe(), type: 'out', name: item.name, qty: dec, unit: unit || '份', batchId: item.id, expiry: item.expiry || '', price: Number(item.price) || 0, cost: 0, at: Date.now(), source: 'manual-use' });
    if(log.length > 3000) state.pantryLog = log.slice(-3000);
    else state.pantryLog = log;
    saveDomain('pantry');
    syncPantryReminders();
    if(typeof window.renderPantry === 'function'){ try{ window.renderPantry(); }catch(e){ console.warn(e); } }
    setTimeout(()=>{ try{ if(typeof renderShopping === 'function') renderShopping(); }catch(e){ console.warn(e); } }, 0);
    if(typeof toast === 'function') toast(removed ? (T('已用掉库存：') + item.name) : (T('已用掉一份：') + item.name + '（' + T('剩余') + ' ' + leftText + '）'));
    return true;
  }
  /* 库存保质期 → 提醒：复用 kitchen-v4 的每日聚合提醒（id=__expiry__、auto=expiry，随 household.expiryReminder/expiryTime/soonDays 与库存变化自动增删），避免逐项提醒与聚合提醒重复打扰；同时清理早期草稿可能遗留的 pantry_* 逐项提醒。 */
  let _pantrySyncTimer = null;
  function schedulePantrySync(){
    if(_pantrySyncTimer) clearTimeout(_pantrySyncTimer);
    _pantrySyncTimer = setTimeout(()=>{ _pantrySyncTimer = null; syncPantryReminders(); }, 350);
  }
  function syncPantryReminders(){
    let changed = false;
    if(Array.isArray(state.reminders)){
      const legacy = state.reminders.some(r=> r && /^pantry_/.test(String(r.id || '')));
      if(legacy){
        state.reminders = state.reminders.filter(r=> !(r && /^pantry_/.test(String(r.id || ''))));
        changed = true;
      }
    }
    try{
      const inv = window.MenuInventory;
      if(inv && typeof inv.syncExpiryReminder === 'function'){
        const r = inv.syncExpiryReminder();
        if(r && r.changed) changed = true;
      }
    }catch(e){ console.warn('同步库存到期提醒失败', e); }
    if(changed){
      if(Array.isArray(state.reminders) && state.reminders.length > 200) state.reminders = state.reminders.slice(-200);
      saveDomain('reminders');
      try{
        const api = window.mm3114Api;
        if(api && typeof api.syncRemindersIfChanged === 'function') api.syncRemindersIfChanged();
        else if(typeof window.mm3114Refresh === 'function') window.mm3114Refresh();
      }catch(e){ console.warn('同步提醒调度失败', e); }
    }
    return changed;
  }
  function ensurePriceCard(){
    let card = $('#priceHistoryCard');
    if(card) return card;
    const anchor = $('#shoppingList');
    if(!anchor) return null;
    card = document.createElement('div');
    card.id = 'priceHistoryCard';
    card.className = 'card';
    card.style.marginTop = '12px';
    card.setAttribute('aria-live', 'polite');
    anchor.insertAdjacentElement('afterend', card);
    return card;
  }
  function renderPriceHistory(){
    const card = ensurePriceCard();
    if(!card) return;
    const hist = (state.priceHistory && typeof state.priceHistory === 'object') ? state.priceHistory : {};
    const names = Object.keys(hist).filter(n=> Array.isArray(hist[n]) && hist[n].length).sort((a, b)=> a.localeCompare(b, 'zh'));
    if(!names.length){
      card.innerHTML = '<div class="row" style="margin:0 0 4px"><h4 style="margin:0;font-size:16px">' + escHtml(T('采购价格记录')) + '</h4></div>' +
        '<p class="hint" style="margin:0">' + escHtml(T('填写价格并勾选「已购买」后，会记录每次采购价并显示涨跌；数据只保存在本机并随备份保存。')) + '</p>';
      return;
    }
    const rows = names.slice(0, 40).map(name=>{
      const info = topPriceInfo(name);
      if(!info) return '';
      let trend = '';
      let color = '';
      if(info.prev > 0 && info.last !== info.prev){
        const up = info.last > info.prev;
        trend = up ? ' ↑' : ' ↓';
        color = up ? 'var(--danger)' : 'var(--ok, #2e7d32)';
      }
      return '<div class="body-row" style="align-items:center;gap:6px">' +
        '<b style="min-width:80px">' + escHtml(name) + '</b>' +
        '<span>' + escHtml(T('最近')) + ' ¥' + info.last.toFixed(2) + '<span style="color:' + color + '">' + trend + '</span></span>' +
        '<span class="memo-meta">' + escHtml(T('均价')) + ' ¥' + info.avg.toFixed(2) + ' · ' + info.count + ' ' + escHtml(T('次')) + ' · ' + escHtml(info.date) + '</span>' +
        '</div>';
    }).join('');
    card.innerHTML = '<div class="row" style="margin:0 0 6px"><h4 style="margin:0;font-size:16px">' + escHtml(T('采购价格记录')) + '</h4><span class="sp"></span><span class="memo-meta">' + names.length + ' ' + escHtml(T('种食材')) + '</span></div>' + rows;
  }

  /* ================= ③ 临期优先开关 ================= */
  function initPreferExpiring(){
    const boxes = [$('#mealPreferExpiring'), $('#weekPreferExpiring')].filter(Boolean);
    const sync = ()=>{
      const on = !!(appCfg && appCfg.preferExpiring);
      boxes.forEach(b=>{ b.checked = on; });
    };
    boxes.forEach(b=>{
      b.addEventListener('change', ()=>{
        appCfg.preferExpiring = boxes.some(x=> x.checked);
        try{ if(typeof saveCfg === 'function') saveCfg(); }catch(e){ console.warn(e); }
        sync();
        const names = (typeof expiringPantryNames === 'function') ? expiringPantryNames((state.household && state.household.soonDays) || 3) : [];
        if(appCfg.preferExpiring && typeof toast === 'function') toast(names.length ? (T('已开启临期优先，可匹配 ') + names.length + ' ' + T('种临期食材')) : T('已开启临期优先（当前没有临期库存）'));
      });
    });
    sync();
  }

  /* ================= ④ 长图分享 ================= */
  const SHEET_FONT = '"Microsoft YaHei","PingFang SC","Noto Sans CJK SC","Source Han Sans SC",sans-serif';
  function wrapCanvasText(ctx, text, maxWidth){
    const out = [];
    let cur = '';
    String(text == null ? '' : text).split('\n').forEach(para=>{
      cur = '';
      for(const ch of para){
        const test = cur + ch;
        if(cur && ctx.measureText(test).width > maxWidth){ out.push(cur); cur = ch; } else cur = test;
      }
      out.push(cur);
    });
    return out.length ? out : [''];
  }
  function buildShareCanvas(model){
    const W = 900, PAD = 52, INNER = W - PAD * 2;
    const meter = document.createElement('canvas').getContext('2d');
    const ops = [];
    let y = PAD;
    const pushText = (text, x, font, color, gap)=>{ ops.push({ t: 'text', x, y: y + gap, text, font, color }); y += gap + 12; };
    pushText(model.title || 'Menu', PAD, 'bold 46px ' + SHEET_FONT, '#1f2937', 50);
    if(model.meta) pushText(model.meta, PAD, '24px ' + SHEET_FONT, '#6b7280', 30);
    y += 6; ops.push({ t: 'line', y, color: '#e5e7eb' }); y += 26;
    (model.sections || []).forEach(sec=>{
      if(sec.heading && sec.heading !== '__plain') pushText(sec.heading, PAD, 'bold 30px ' + SHEET_FONT, '#b45309', 36);
      (sec.items || []).forEach(it=>{
        meter.font = '26px ' + SHEET_FONT;
        const right = it.right ? '   ' + it.right : '';
        const lines = wrapCanvasText(meter, String(it.text || '') + right, INNER - 44);
        lines.forEach((ln, i)=>{
          const yy = y + 26;
          ops.push({ t: 'text', x: PAD + 44, y: yy, text: ln, font: '26px ' + SHEET_FONT, color: it.checked ? '#9ca3af' : '#111827' });
          if(it.checked && i === lines.length - 1) ops.push({ t: 'strike', x: PAD + 44, y: yy - 9, w: meter.measureText(ln).width });
          y += 36;
        });
        if(it.sub){
          meter.font = '22px ' + SHEET_FONT;
          wrapCanvasText(meter, it.sub, INNER - 94).forEach(ln=>{
            ops.push({ t: 'text', x: PAD + 94, y: y + 20, text: ln, font: '22px ' + SHEET_FONT, color: '#6b7280' });
            y += 28;
          });
        }
        y += 6;
      });
      y += 14;
    });
    if(model.footer){
      ops.push({ t: 'line', y, color: '#e5e7eb' }); y += 22;
      meter.font = 'bold 28px ' + SHEET_FONT;
      wrapCanvasText(meter, model.footer, INNER).forEach(ln=>{
        ops.push({ t: 'text', x: PAD, y: y + 28, text: ln, font: 'bold 28px ' + SHEET_FONT, color: '#1f2937' });
        y += 40;
      });
    }
    y += PAD;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = Math.max(200, Math.ceil(y));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fffdf8'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ops.forEach(op=>{
      if(op.t === 'text'){ ctx.font = op.font; ctx.fillStyle = op.color; ctx.textBaseline = 'alphabetic'; ctx.fillText(op.text, op.x, op.y); }
      else if(op.t === 'line'){ ctx.strokeStyle = op.color; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(PAD, op.y); ctx.lineTo(W - PAD, op.y); ctx.stroke(); }
      else if(op.t === 'strike'){ ctx.strokeStyle = '#9ca3af'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(op.x, op.y); ctx.lineTo(op.x + op.w, op.y); ctx.stroke(); }
    });
    return canvas;
  }
  function showShareSheet(model, filename){
    const canvas = buildShareCanvas(model);
    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.split(',')[1] || '';
    if(typeof openModal !== 'function'){
      const a = document.createElement('a'); a.href = dataUrl; a.download = filename; a.click();
      return;
    }
    openModal('<h3>' + escHtml(T('分享长图')) + '</h3>' +
      '<p class="hint" style="margin:0 0 8px">' + escHtml(T('可长按图片保存，或点击「保存图片」写入下载目录。')) + '</p>' +
      '<div style="text-align:center;max-height:56vh;overflow:auto"><img src="' + dataUrl + '" alt="' + escHtml(T('分享长图预览')) + '" style="max-width:100%;border-radius:12px;border:1px solid #eee"></div>' +
      '<div class="actions"><button class="btn" onclick="closeModal()" type="button">' + escHtml(T('关闭')) + '</button><button class="btn primary" id="shareImgSave" type="button">' + escHtml(T('保存图片')) + '</button></div>');
    const btn = $('#shareImgSave');
    if(btn) btn.onclick = ()=>{
      try{
        if(window.AndroidBridge && typeof AndroidBridge.saveFile === 'function'){
          const r = AndroidBridge.saveFile(filename, base64);
          if(typeof toast === 'function') toast(r ? (T('已保存：') + r) : T('已保存图片'));
          return;
        }
        const a = document.createElement('a'); a.href = dataUrl; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        if(typeof toast === 'function') toast(T('已开始下载图片'));
      }catch(e){ if(typeof toast === 'function') toast(T('保存失败：') + (e.message || e)); }
    };
  }
  function buildShoppingModel(){
    const dates = (typeof getShoppingRange === 'function') ? getShoppingRange() : [todayStr()];
    const map = (typeof collectIngredients === 'function') ? collectIngredients(dates) : {};
    const rangeEl = $('#shopRange');
    const rangeLabel = rangeEl && rangeEl.options && rangeEl.selectedIndex >= 0 ? rangeEl.options[rangeEl.selectedIndex].textContent : '';
    const order = ['vegetable', 'meat', 'seasoning', 'staple', 'other'];
    const sections = order.map(cat=>{
      const names = Object.keys(map).filter(n=> (typeof shopCategory === 'function' ? shopCategory(n) : 'other') === cat).sort((a, b)=> a.localeCompare(b, 'zh'));
      if(!names.length) return null;
      return {
        heading: (typeof shopGroupName === 'function' ? shopGroupName(cat) : cat),
        items: names.map(name=>{
          const info = map[name];
          const amt = (info && info.amounts) ? Array.from(info.amounts).map(a=> (typeof normalizeAmount === 'function' ? normalizeAmount(a, 1) : a)).join(' + ') : '';
          const price = (typeof shopPrice === 'function') ? shopPrice(name) : 0;
          const checked = !!(typeof shopChecked !== 'undefined' && shopChecked && shopChecked[name]);
          return { text: name, sub: amt || '', right: price ? ('¥' + price.toFixed(2)) : '', checked };
        })
      };
    }).filter(Boolean);
    const names = Object.keys(map);
    const total = (typeof shopSumPrices === 'function') ? shopSumPrices(names) : 0;
    const budget = Number(state.shop && state.shop.budget) || 0;
    return {
      title: T('购物清单'),
      meta: (rangeLabel || T('统计范围')) + ' · ' + dates[0] + (dates.length > 1 ? ' ~ ' + dates[dates.length - 1] : '') + ' · ' + new Date().toLocaleString('zh-CN', { hour12: false }),
      sections,
      footer: T('合计') + ' ¥' + total.toFixed(2) + (budget ? (' / ' + T('预算') + ' ¥' + budget.toFixed(2)) : '') + ' · ' + names.length + ' ' + T('种食材')
    };
  }
  function buildDayMenuModel(date){
    const d = date || ($('#date') && $('#date').value) || todayStr();
    const plan = (state.plans && state.plans[d]) || { breakfast: [], lunch: [], dinner: [] };
    const meals = [['breakfast', '早餐'], ['lunch', '午餐'], ['dinner', '晚餐']];
    let count = 0;
    const sections = meals.map(([k, label])=>{
      const items = (plan[k] || []).map(id=>{
        const dish = (state.dishes || []).find(x=> x.id === id);
        return dish ? { text: dish.name, sub: dish.cat || '' } : null;
      }).filter(Boolean);
      count += items.length;
      return { heading: T(label) + '（' + items.length + ' ' + T('道') + '）', items: items.length ? items : [{ text: T('未安排'), sub: '' }] };
    });
    return { title: T('今日菜单'), meta: d + ' · ' + new Date().toLocaleString('zh-CN', { hour12: false }), sections, footer: T('共') + ' ' + count + ' ' + T('道菜') };
  }
  function buildWeekMenuModel(){
    const start = (typeof weekStart !== 'undefined' && weekStart) ? weekStart : todayStr();
    const meals = [['breakfast', '早餐'], ['lunch', '午餐'], ['dinner', '晚餐']];
    const wdNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    let count = 0;
    const sections = [];
    for(let i = 0; i < 7; i++){
      const date = addDaysIso(start, i);
      const plan = (state.plans && state.plans[date]) || {};
      const items = [];
      meals.forEach(([k, label])=>{
        (plan[k] || []).forEach(id=>{
          const dish = (state.dishes || []).find(x=> x.id === id);
          if(dish){ items.push({ text: dish.name, sub: T(label) }); count++; }
        });
      });
      let wd = 0;
      try{ wd = new Date(date + 'T00:00:00').getDay(); }catch(e){ wd = 0; }
      sections.push({ heading: (wdNames[wd] || '') + ' ' + date.slice(5) + '（' + items.length + ' ' + T('道') + '）', items: items.length ? items : [{ text: T('未安排'), sub: '' }] });
    }
    return { title: T('本周菜单'), meta: start + ' ~ ' + addDaysIso(start, 6) + ' · ' + new Date().toLocaleString('zh-CN', { hour12: false }), sections, footer: T('共') + ' ' + count + ' ' + T('道菜') };
  }
  function exportShoppingImage(){
    const model = buildShoppingModel();
    if(!model.sections.length){ if(typeof toast === 'function') toast(T('购物清单是空的')); return; }
    showShareSheet(model, '购物清单-' + todayStr() + '.png');
  }
  function exportDayMenuImage(){
    showShareSheet(buildDayMenuModel(), '菜单-' + todayStr() + '.png');
  }
  function exportWeekMenuImage(){
    showShareSheet(buildWeekMenuModel(), '本周菜单-' + ((typeof weekStart !== 'undefined' && weekStart) ? weekStart : todayStr()) + '.png');
  }
  function initShareButtons(){
    const shopRow = $('#shopShare');
    if(shopRow && !$('#shopImage')){
      const btn = document.createElement('button');
      btn.id = 'shopImage'; btn.className = 'btn'; btn.type = 'button'; btn.textContent = T('生成图片');
      btn.setAttribute('aria-label', T('把购物清单生成长图并保存或分享'));
      btn.onclick = exportShoppingImage;
      shopRow.insertAdjacentElement('afterend', btn);
    }
    const exportRow = $('#exportBtn');
    if(exportRow && !$('#mealImage')){
      const btn = document.createElement('button');
      btn.id = 'mealImage'; btn.className = 'btn'; btn.type = 'button'; btn.textContent = T('菜单长图');
      btn.setAttribute('aria-label', T('把当天三餐菜单生成长图'));
      btn.style.flex = '1';
      btn.onclick = exportDayMenuImage;
      exportRow.insertAdjacentElement('afterend', btn);
    }
    const weekToday = $('#weekToday');
    if(weekToday && !$('#weekImage')){
      const btn = document.createElement('button');
      btn.id = 'weekImage'; btn.className = 'btn'; btn.type = 'button'; btn.textContent = T('本周长图');
      btn.setAttribute('aria-label', T('把本周菜单生成长图'));
      btn.style.flex = '1';
      btn.onclick = exportWeekMenuImage;
      weekToday.insertAdjacentElement('afterend', btn);
    }
  }

  /* ================= ⑤ 菜谱书库：搜索 / 书签 / 摘录 ================= */
  let bookSearchTimer = null;
  function bookmarkListOf(bookId){
    const all = (state.bookBookmarks && typeof state.bookBookmarks === 'object') ? state.bookBookmarks : {};
    return Array.isArray(all[bookId]) ? all[bookId] : [];
  }
  function renderBookmarkList(){
    const box = $('#bookBookmarksInfo');
    if(!box) return;
    const all = (state.bookBookmarks && typeof state.bookBookmarks === 'object') ? state.bookBookmarks : {};
    const parts = [];
    Object.keys(all).forEach(bookId=>{
      const list = Array.isArray(all[bookId]) ? all[bookId] : [];
      if(!list.length) return;
      const book = (state.books || []).find(b=> b.id === bookId);
      if(!book) return;
      const chips = list.map((bm, idx)=>'<button class="btn sm" type="button" data-bm-open="' + escHtml(bookId) + ':' + idx + '">' + escHtml(T('第')) + ' ' + (Number(bm.page) + 1) + ' ' + escHtml(T('页')) + '</button>' +
        '<button class="btn sm danger" type="button" data-bm-del="' + escHtml(bookId) + ':' + idx + '" aria-label="' + escHtml(T('删除书签')) + '">×</button>').join(' ');
      parts.push('<div class="body-row" style="flex-wrap:wrap;gap:6px"><b>' + escHtml(book.name) + '</b>' + chips + '</div>');
    });
    box.innerHTML = parts.length ? ('<div class="lbl" style="margin:6px 0 4px">' + escHtml(T('阅读书签')) + '</div>' + parts.join('')) : '';
    $$('#bookBookmarksInfo [data-bm-open]').forEach(btn=>{
      btn.onclick = ()=>{
        const [bookId, idx] = btn.dataset.bmOpen.split(':');
        const book = (state.books || []).find(b=> b.id === bookId);
        const bm = bookmarkListOf(bookId)[Number(idx)];
        if(!book || !bm) return;
        book.lastPage = Math.max(0, Number(bm.page) || 0);
        if(Number(bm.scroll) > 0) book.lastScroll = Number(bm.scroll);
        saveDomain('books');
        if(typeof openReader === 'function') openReader(bookId);
      };
    });
    $$('#bookBookmarksInfo [data-bm-del]').forEach(btn=>{
      btn.onclick = ()=>{
        const [bookId, idx] = btn.dataset.bmDel.split(':');
        const list = bookmarkListOf(bookId).slice();
        list.splice(Number(idx), 1);
        if(list.length) state.bookBookmarks[bookId] = list; else delete state.bookBookmarks[bookId];
        saveDomain('books'); renderBookmarkList();
        if(typeof toast === 'function') toast(T('已删除书签'));
      };
    });
  }
  function addBookmark(){
    try{
      if(typeof readerState === 'undefined' || !readerState || !readerState.open || !readerState.book){
        if(typeof toast === 'function') toast(T('请先打开一本书再添加书签'));
        return false;
      }
      const book = readerState.book;
      const bookId = book.id;
      if(!state.bookBookmarks || typeof state.bookBookmarks !== 'object') state.bookBookmarks = {};
      const list = bookmarkListOf(bookId).slice();
      const scroll = Math.max(0, Math.round(($('#readerContent') && $('#readerContent').scrollTop) || 0));
      const entry = { page: Math.max(0, Number(readerState.page) || 0), scroll, at: Date.now() };
      const same = list.findIndex(bm=> bm.page === entry.page && (readerState.mode !== 'scroll' || Math.abs((bm.scroll || 0) - scroll) < 40));
      if(same >= 0) list[same] = entry; else list.push(entry);
      state.bookBookmarks[bookId] = list.slice(-50);
      saveDomain('books');
      renderBookmarkList();
      if(typeof toast === 'function') toast(T('已添加书签：第') + ' ' + (entry.page + 1) + ' ' + T('页'));
      return true;
    }catch(e){ if(typeof toast === 'function') toast(T('添加书签失败：') + (e.message || e)); return false; }
  }
  function excerptToMemo(){
    try{
      if(typeof readerState === 'undefined' || !readerState || !readerState.open || !readerState.book){
        if(typeof toast === 'function') toast(T('请先打开一本书'));
        return false;
      }
      const book = readerState.book;
      let text = '';
      if(readerState.pdfBook){
        text = '[PDF ' + T('第') + ' ' + (readerState.page + 1) + ' ' + T('页') + ']';
      }else if(readerState.mode === 'scroll'){
        const box = $('#readerContent');
        const content = String(readerState.content || '');
        const ratio = box && box.scrollHeight > 0 ? Math.min(1, Math.max(0, box.scrollTop / box.scrollHeight)) : 0;
        const start = Math.floor(ratio * content.length);
        text = content.slice(start, start + 800);
      }else if(typeof readerPageText === 'function'){
        text = readerPageText(readerState.page);
      }
      text = String(text || '').replace(/\r/g, '').trim().slice(0, 1200);
      if(!text){ if(typeof toast === 'function') toast(T('当前页没有可保存的文字')); return false; }
      if(!Array.isArray(state.memos)) state.memos = [];
      const title = ('《' + String(book.name || '菜谱书').slice(0, 30) + '》摘录').slice(0, 40);
      const fileName = (typeof defaultMemoFileName === 'function') ? defaultMemoFileName(title) : (title.replace(/[\\/:*?"<>|]/g, '_') + '.md');
      const memo = { id: uidSafe(), title, content: text, fileName, path: '', location: '', uri: '', fontSize: 'normal', color: 'default', tags: ['摘录'], createdAt: Date.now(), updatedAt: Date.now() };
      state.memos.push(memo);
      saveDomain('memos');
      try{ if(typeof saveMemoToDisk === 'function') saveMemoToDisk(memo); }catch(e){ console.warn('书库摘录写入备忘文件失败', e); }
      saveDomain('memos');
      try{ if(typeof renderMemos === 'function') renderMemos(); }catch(e){ console.warn(e); }
      if(typeof toast === 'function') toast(T('已存为备忘：') + title);
      return true;
    }catch(e){ if(typeof toast === 'function') toast(T('存为备忘失败：') + (e.message || e)); return false; }
  }
  function initReaderButtons(){
    const tools = $('.reader-tools');
    if(tools && !$('#readerBookmark')){
      const bm = document.createElement('button');
      bm.id = 'readerBookmark'; bm.type = 'button'; bm.textContent = T('书签'); bm.setAttribute('aria-label', T('为当前页添加书签'));
      bm.onclick = addBookmark;
      const memoBtn = document.createElement('button');
      memoBtn.id = 'readerToMemo'; memoBtn.type = 'button'; memoBtn.textContent = T('存为备忘'); memoBtn.setAttribute('aria-label', T('把当前页文字存为备忘'));
      memoBtn.onclick = excerptToMemo;
      const divider = document.createElement('span'); divider.className = 'reader-divider';
      tools.appendChild(divider); tools.appendChild(bm); tools.appendChild(memoBtn);
    }
  }
  function renderBookSearchResults(rows, query){
    const box = $('#bookSearchResults');
    if(!box) return;
    if(!query){ box.innerHTML = ''; return; }
    if(!rows.length){ box.innerHTML = '<div class="hint">' + escHtml(T('没有找到包含')) + '「' + escHtml(query) + '」' + escHtml(T('的书')) + '</div>'; return; }
    box.innerHTML = '<div class="lbl" style="margin:4px 0">' + escHtml(T('搜索结果')) + '（' + rows.length + '）</div>' + rows.slice(0, 20).map(r=>{
      return '<div class="body-row" style="align-items:flex-start;gap:8px;flex-wrap:wrap">' +
        '<div style="flex:1;min-width:160px"><b>' + escHtml(r.name) + '</b>' +
        (r.snippet ? '<div class="memo-meta">…' + escHtml(r.snippet) + '…</div>' : '<div class="memo-meta">' + escHtml(T('书名匹配')) + '</div>') + '</div>' +
        '<button class="mini" type="button" data-book-search-open="' + escHtml(r.id) + '">' + escHtml(T('阅读')) + '</button></div>';
    }).join('');
    $$('#bookSearchResults [data-book-search-open]').forEach(btn=>{
      btn.onclick = ()=>{ if(typeof openReader === 'function') openReader(btn.dataset.bookSearchOpen); };
    });
  }
  async function runBookSearch(query){
    const q = String(query || '').trim();
    if(!q){ renderBookSearchResults([], ''); return []; }
    const lower = q.toLowerCase();
    const terms = window.MenuSearch ? window.MenuSearch.expandTerms(q, {}) : [lower];
    const books = Array.isArray(state.books) ? state.books : [];
    const rows = [];
    for(const b of books){
      if(!b || !b.id) continue;
      const nameText = String(b.name || '');
      const nameHit = window.MenuSearch ? window.MenuSearch.matchText(nameText, q, {}) : nameText.toLowerCase().includes(lower);
      let snippet = '';
      if(b.kind !== 'pdf-images' && typeof getBookContent === 'function'){
        try{
          const rec = await getBookContent(b.id);
          const content = String((rec && rec.content) || '');
          const hay = content.toLowerCase();
          let found = -1;
          for(const term of terms){ const idx = hay.indexOf(String(term).toLowerCase()); if(idx >= 0){ found = idx; break; } }
          const pinyinHit = found < 0 && window.MenuSearch && window.MenuSearch.matchText(nameText, q, {});
          if(found >= 0) snippet = content.slice(Math.max(0, found - 18), found + q.length + 42).replace(/\s+/g, ' ').trim();
          else if(pinyinHit) snippet = content.slice(0, 80).replace(/\s+/g, ' ').trim();
        }catch(e){ console.warn('搜索书库正文失败', e); }
      }
      if(nameHit || snippet) rows.push({ id: b.id, name: b.name, snippet });
      if(rows.length >= 40) break;
    }
    renderBookSearchResults(rows, q);
    return rows;
  }
  function initBookTools(){
    const card = $('#bookLibraryCard');
    const dirInfo = $('#bookDirInfo');
    if(!card || !dirInfo || $('#bookSearchInput')) return;
    const wrap = document.createElement('div');
    wrap.id = 'bookTools';
    wrap.style.margin = '10px 0 4px';
    wrap.innerHTML = '<div class="row" style="margin:0 0 6px;gap:6px">' +
      '<input type="search" id="bookSearchInput" maxlength="60" placeholder="' + escHtml(T('搜索书名或正文，如：红烧')) + '" aria-label="' + escHtml(T('搜索菜谱书')) + '" style="flex:1;min-width:140px">' +
      '<button class="btn sm" id="bookSearchClear" type="button">' + escHtml(T('清空')) + '</button></div>' +
      '<div id="bookSearchResults" class="backup-info" aria-live="polite"></div>' +
      '<div id="bookBookmarksInfo"></div>';
    dirInfo.insertAdjacentElement('afterend', wrap);
    const input = $('#bookSearchInput');
    input.addEventListener('input', ()=>{
      if(bookSearchTimer) clearTimeout(bookSearchTimer);
      const q = input.value;
      bookSearchTimer = setTimeout(()=>{ bookSearchTimer = null; runBookSearch(q); }, 320);
    });
    const clear = $('#bookSearchClear');
    if(clear) clear.onclick = ()=>{ input.value = ''; renderBookSearchResults([], ''); input.focus(); };
    renderBookmarkList();
  }

  /* ================= ⑥ 桌面端常驻设置 ================= */
  function initDesktopShell(){
    const bridge = window.AndroidBridge;
    if(!bridge || !bridge.isDesktop || typeof bridge.getDesktopShellPrefs !== 'function') return;
    const pane = $('#settingsGeneralPane');
    if(!pane || $('#desktopShellCard')) return;
    let prefs = { closeToTray: true, autoStart: false };
    try{
      const raw = bridge.getDesktopShellPrefs();
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if(parsed && typeof parsed === 'object') prefs = Object.assign(prefs, parsed);
    }catch(e){ console.warn('读取桌面常驻设置失败', e); }
    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'desktopShellCard';
    card.style.marginTop = '12px';
    card.innerHTML = '<h4 style="margin:0 0 8px">' + escHtml(T('桌面端常驻与快捷键')) + '</h4>' +
      '<label style="display:flex;align-items:center;gap:8px;font-size:14px;cursor:pointer"><input type="checkbox" id="deskTrayClose" style="width:auto"> ' + escHtml(T('关闭窗口时最小化到系统托盘')) + '</label>' +
      '<label style="display:flex;align-items:center;gap:8px;font-size:14px;cursor:pointer;margin-top:6px"><input type="checkbox" id="deskAutoStart" style="width:auto"> ' + escHtml(T('开机自动启动')) + '</label>' +
      '<p class="hint" style="margin:6px 0 0">' + escHtml(T('全局快捷键 Ctrl+Alt+M（macOS 为 ⌘+Alt+M）显示或隐藏主窗口；托盘图标右键可退出程序。')) + '</p>';
    pane.appendChild(card);
    const trayEl = $('#deskTrayClose');
    const autoEl = $('#deskAutoStart');
    if(trayEl) trayEl.checked = prefs.closeToTray !== false;
    if(autoEl) autoEl.checked = !!prefs.autoStart;
    const setPref = (key, val)=>{
      try{ if(typeof bridge.setDesktopShellPref === 'function') bridge.setDesktopShellPref(key, !!val); }catch(e){ console.warn('保存桌面常驻设置失败', e); }
    };
    if(trayEl) trayEl.onchange = ()=> setPref('closeToTray', trayEl.checked);
    if(autoEl) autoEl.onchange = ()=> setPref('autoStart', autoEl.checked);
  }

  /* ================= 初始化 ================= */
  let _booted = false;
  function init(){
    if(_booted) return;
    _booted = true;
    try{ renderNutritionOverview(); }catch(e){ console.warn('营养总览初始化失败', e); }
    try{ initPreferExpiring(); }catch(e){ console.warn('临期优先初始化失败', e); }
    try{ renderPriceHistory(); }catch(e){ console.warn('价格历史初始化失败', e); }
    try{ initShareButtons(); }catch(e){ console.warn('长图按钮初始化失败', e); }
    try{ initReaderButtons(); }catch(e){ console.warn('阅读器按钮初始化失败', e); }
    try{ initBookTools(); }catch(e){ console.warn('书库工具初始化失败', e); }
    try{ initDesktopShell(); }catch(e){ console.warn('桌面设置初始化失败', e); }
    try{ syncPantryReminders(); }catch(e){ console.warn('库存提醒初始化失败', e); }
    const analyticsRefresh = $('#analyticsRefresh');
    if(analyticsRefresh) analyticsRefresh.addEventListener('click', ()=>{ setTimeout(()=>{ try{ renderNutritionOverview(); }catch(e){ console.warn(e); } }, 0); });
    const shopRefresh = $('#shopRefresh');
    if(shopRefresh) shopRefresh.addEventListener('click', ()=>{ setTimeout(()=>{ try{ renderPriceHistory(); }catch(e){ console.warn(e); } }, 0); });
    try{
      if(typeof MutationObserver === 'function'){
        const sum = $('#drinkIntakeSummary');
        if(sum) new MutationObserver(()=>{ try{ renderNutritionOverview(); }catch(e){ console.warn(e); } }).observe(sum, { childList: true, characterData: true, subtree: true });
        const pantryList = $('#pantryList');
        if(pantryList) new MutationObserver(schedulePantrySync).observe(pantryList, { childList: true });
        const bookList = $('#bookList');
        if(bookList) new MutationObserver(()=>{ try{ renderBookmarkList(); }catch(e){ console.warn(e); } }).observe(bookList, { childList: true });
      }
    }catch(e){ console.warn('观察器初始化失败', e); }
    try{ window.dispatchEvent(new CustomEvent('menu-growth-ready')); }catch(e){ console.warn(e); }
  }

  window.MenuGrowth = {
    version: VERSION,
    dayKey, nutritionSummary, renderNutritionOverview,
    shelfDaysFor, topPriceInfo, onShopItemChecked, consumePantry, syncPantryReminders, renderPriceHistory,
    buildShareCanvas, showShareSheet, buildShoppingModel, buildDayMenuModel, buildWeekMenuModel,
    exportShoppingImage, exportDayMenuImage, exportWeekMenuImage,
    addBookmark, renderBookmarkList, excerptToMemo, runBookSearch,
    renderBookmarks: renderBookmarkList
  };

  if(typeof document !== 'undefined'){
    if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ()=> setTimeout(init, 0));
    else setTimeout(init, 0);
  }
  window.addEventListener('load', ()=>{ setTimeout(()=>{ try{ renderNutritionOverview(); renderPriceHistory(); renderBookmarkList(); }catch(e){ console.warn(e); } }, 60); });
})();