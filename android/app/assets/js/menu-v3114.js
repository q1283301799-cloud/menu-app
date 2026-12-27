/* Menu App v3.114 additions:
   smart week menu, manual shopping items & recurring list, spend ledger,
   reminders, family sharing/filter, banquet prep timeline, monthly report,
   recipe paste/JSON import, printable exports, portion scaling hooks. */
(function(){
  'use strict';
  const qs = s => document.querySelector(s);
  const qsa = s => Array.from(document.querySelectorAll(s));
  const H = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const uidLocal = () => (typeof uid === 'function' ? uid() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
  const todayStr = () => (window.TimeUtil && TimeUtil.today) ? TimeUtil.today() : new Date().toLocaleDateString('sv-SE');
  const pad2 = n => String(n).padStart(2, '0');
  const fmtLocalDate = d => { const x = d instanceof Date ? d : new Date(d); return x.getFullYear() + '-' + pad2(x.getMonth()+1) + '-' + pad2(x.getDate()); };
  const clampNum = (v, lo, hi, dflt) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt; };
  const dishById = id => (state.dishes || []).find(d => d.id === id);
  const safeHits = d => { try { return typeof familyHits === 'function' ? familyHits(d) : []; } catch(e) { return []; } };

  function ensure(){
    if(!Array.isArray(state.reminders)) state.reminders = [];
    if(!Array.isArray(state.expenses)) state.expenses = [];
    if(!Array.isArray(state.banquets)) state.banquets = [];
    if(!state.shop || typeof state.shop !== 'object') state.shop = { budget:0, prices:{} };
    if(!Array.isArray(state.shop.recurring)) state.shop.recurring = [];
    if(!Array.isArray(state.shop.custom)) state.shop.custom = [];
  }

  /* ================= styles ================= */
  const style = document.createElement('style');
  style.textContent = `
    .v3114-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
    .v3114-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
    .v3114-line{display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--line);font-size:13px}
    .v3114-line:last-child{border-bottom:0}
    .v3114-line .t{font-weight:600}
    .v3114-line .m{color:var(--muted);font-size:12px}
    .v3114-chip{display:inline-flex;align-items:center;gap:5px;margin:4px 6px 0 0;padding:5px 10px;border-radius:999px;background:var(--line);font-size:12px}
    .v3114-chip button{border:0;background:transparent;color:var(--muted);cursor:pointer;padding:0 2px}
    .v3114-timeline{border-left:2px solid var(--accent);margin:8px 0 0 8px;padding-left:14px}
    .v3114-timeline .item{position:relative;padding:0 0 12px;font-size:13px}
    .v3114-timeline .item:before{content:'';position:absolute;left:-20px;top:5px;width:10px;height:10px;border-radius:50%;background:var(--accent)}
    .v3114-timeline .tm{font-weight:700;margin-right:8px}
    #printArea{display:none}
    @media print{
      body > *:not(#printArea){display:none !important}
      #printArea{display:block !important;padding:18px;color:#111;background:#fff;font:14px/1.7 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
      #printArea h1{font-size:24px;margin:0 0 8px}
      #printArea h2{font-size:18px;margin:18px 0 6px;border-bottom:1px solid #ddd;padding-bottom:4px}
      #printArea h3{font-size:16px;margin:14px 0 6px}
      #printArea .meta{color:#555;font-size:12px;margin-bottom:10px}
      #printArea .sec{white-space:pre-wrap;margin:6px 0 10px}
      #printArea .dish-block{page-break-inside:avoid;margin-bottom:16px}
      #printArea ul{margin:6px 0 8px 18px;padding:0}
    }`;
  document.head.appendChild(style);
  if(!qs('#printArea')){ const d=document.createElement('div'); d.id='printArea'; document.body.appendChild(d); }

  /* ================= smart weekly menu ================= */
  function injectSmartWeek(){
    const grid = qs('#weekGrid');
    if(!grid || qs('#smartWeekCard')) return;
    grid.insertAdjacentHTML('beforebegin', `
      <div class="card" id="smartWeekCard" style="margin-bottom:12px">
        <div class="row" style="margin:0 0 8px">
          <h4 style="margin:0;font-size:16px">智能周菜单</h4>
          <span class="sp"></span>
          <button class="btn sm primary" id="smartWeekGen" type="button">智能生成</button>
        </div>
        <p class="hint" style="margin:0 0 8px">按耗时上限、家人忌口和整周不重复自动排三餐，用上面的三餐数量。</p>
        <div class="v3114-grid">
          <label style="margin:0">单餐最长 <span style="display:inline-flex;align-items:center;gap:4px"> <input type="number" id="smartMaxMin" min="0" max="600" step="5" value="60" style="width:72px"> 分钟</span></label>
          <label style="margin:0;display:flex;align-items:center;gap:6px"><input type="checkbox" id="smartNoRepeat" checked> 整周不重复</label>
          <label style="margin:0;display:flex;align-items:center;gap:6px"><input type="checkbox" id="smartFamilySafe" checked> 避开家人忌口</label>
        </div>
        <div class="backup-info" id="smartWeekInfo" style="margin-top:8px"></div>
      </div>`);
    const btn = qs('#smartWeekGen');
    if(btn) btn.onclick = smartGenerateWeek;
  }
  function pickWeighted(list, exclude){
    const pool = list.filter(d => !exclude.has(d.id));
    const use = pool.length ? pool : list;
    if(!use.length) return null;
    let total = 0;
    const scored = use.map(d => {
      const w = 1 + (d.favorite ? 1.6 : 0) + (Number(d.rating) || 0) * 0.35 + (Number(d.cookCount) || 0) * 0.05;
      total += w;
      return { d, w };
    });
    let r = Math.random() * total;
    for(const it of scored){ r -= it.w; if(r <= 0) return it.d; }
    return scored[scored.length - 1].d;
  }
  function smartGenerateWeek(){
    ensure();
    const all = state.dishes || [];
    if(!all.length){ toast('还没有菜品，先添加或导入菜谱'); return; }
    const maxMin = Number(qs('#smartMaxMin') && qs('#smartMaxMin').value) || 0;
    const noRepeat = !!(qs('#smartNoRepeat') && qs('#smartNoRepeat').checked);
    const familySafe = !!(qs('#smartFamilySafe') && qs('#smartFamilySafe').checked);
    let excludedFamily = 0, excludedTime = 0;
    const pool = all.filter(d => {
      if(familySafe && safeHits(d).length){ excludedFamily++; return false; }
      if(maxMin > 0 && Number(d.cookMinutes) > maxMin){ excludedTime++; return false; }
      return true;
    });
    if(!pool.length){ toast('筛选后没有可用菜品，请放宽耗时或忌口条件'); return; }
    const breakfastPool = pool.filter(d => {
      const t = [d.name, d.cat, ...(d.tags || [])].join(' ');
      return /早餐|早饭|粥|面|粉|包|馒头|吐司|蛋|牛奶|豆浆|饼|三明治|燕麦/.test(t) || (Number(d.cookMinutes) > 0 && Number(d.cookMinutes) <= 15);
    });
    const counts = {
      breakfast: clampNum(qs('#weekB') && qs('#weekB').value, 0, 10, 1),
      lunch: clampNum(qs('#weekL') && qs('#weekL').value, 0, 10, 2),
      dinner: clampNum(qs('#weekD') && qs('#weekD').value, 0, 10, 2)
    };
    const start = (typeof weekStart !== 'undefined' && weekStart) ? weekStart : TimeUtil.today();
    const usedWeek = new Set();
    let total = 0;
    for(let i = 0; i < 7; i++){
      const date = TimeUtil.addDays(start, i);
      const day = { breakfast: [], lunch: [], dinner: [] };
      ['breakfast','lunch','dinner'].forEach(meal => {
        const need = counts[meal];
        const base = (meal === 'breakfast' && breakfastPool.length) ? breakfastPool : pool;
        const usedToday = new Set();
        for(let k = 0; k < need; k++){
          let d = pickWeighted(base, noRepeat ? new Set([...usedWeek, ...usedToday]) : usedToday);
          if(!d) d = pickWeighted(base, usedToday);
          if(!d) break;
          day[meal].push(d.id);
          usedToday.add(d.id);
          if(noRepeat) usedWeek.add(d.id);
          total++;
        }
      });
      state.plans[date] = day;
    }
    save('plans');
    if(typeof renderWeek === 'function') renderWeek();
    if(typeof renderMeals === 'function') renderMeals();
    if(typeof renderShopping === 'function') renderShopping();
    const info = qs('#smartWeekInfo');
    if(info) info.textContent = `已生成 7 天共 ${total} 道菜 · 可用 ${pool.length}/${all.length} 道` + (excludedFamily ? ` · 忌口排除 ${excludedFamily} 道` : '') + (excludedTime ? ` · 耗时排除 ${excludedTime} 道` : '');
    toast('智能周菜单已生成');
    syncWidget();
  }

  /* ================= shopping plus: custom + recurring + spend ================= */
  function injectShopPlus(){
    const sub = qs('#v-shop .view-subnav');
    if(!sub || qs('#shopPlusCard')) return;
    const anchor = sub.nextElementSibling;
    const html = `
      <div class="card" id="shopPlusCard" style="margin-bottom:14px">
        <h4 style="margin:0 0 8px">常买清单 · 手动加项 · 实际花费</h4>
        <div class="v3114-row">
          <input type="text" id="shopRecurName" placeholder="常买食材，如 鸡蛋" maxlength="50" style="flex:1;min-width:130px">
          <input type="text" id="shopCustomAmount" placeholder="数量（可空）" maxlength="30" style="flex:0 0 110px">
          <button class="btn sm primary" id="shopCustomAdd" type="button">加入本次清单</button>
        </div>
        <div id="shopCustomList" style="margin-top:6px"></div>
        <div class="row" style="margin:10px 0 0;gap:8px">
          <span class="lbl" style="margin:0">常买</span>
          <span class="sp"></span>
          <button class="btn sm" id="shopRecurAdd" type="button">保存当前食材为常买</button>
        </div>
        <div id="shopRecurList"></div>
        <div class="v3114-row" style="margin-top:12px">
          <input type="number" id="shopSpendAmount" min="0" step="0.01" inputmode="decimal" placeholder="实际花费 ¥" style="flex:1;min-width:100px">
          <select id="shopSpendCat" style="flex:0 0 100px"><option>食材</option><option>零食</option><option>日用品</option><option>其他</option></select>
          <input type="text" id="shopSpendNote" placeholder="备注（可空）" maxlength="40" style="flex:1;min-width:100px">
          <button class="btn sm" id="shopSpendSave" type="button">记一笔</button>
          <button class="btn sm" id="shopSpendFromTotal" type="button">取清单合计</button>
        </div>
        <div class="backup-info" id="shopSpendInfo" style="margin-top:8px"></div>
      </div>`;
    if(anchor) anchor.insertAdjacentHTML('afterend', html);
    qs('#shopCustomAdd').onclick = () => {
      const name = (qs('#shopRecurName').value || '').trim();
      if(!name){ toast('请输入食材名'); return; }
      addCustomShopItem(name, (qs('#shopCustomAmount').value || '').trim());
      qs('#shopRecurName').value = ''; qs('#shopCustomAmount').value = '';
    };
    qs('#shopRecurAdd').onclick = () => {
      const names = currentShoppingNames();
      if(!names.length){ toast('当前清单没有食材'); return; }
      let added = 0;
      names.forEach(n => { if(addRecurring(n)) added++; });
      save('shopping'); renderRecurring(); toast(added ? `已添加 ${added} 个常买食材` : '这些食材已在常买清单里');
    };
    qs('#shopSpendSave').onclick = () => {
      const amount = Number(qs('#shopSpendAmount').value);
      if(!Number.isFinite(amount) || amount <= 0){ toast('请输入正确的花费金额'); return; }
      state.expenses.push({ id: uidLocal(), date: todayStr(), amount: Math.round(amount*100)/100, category: qs('#shopSpendCat').value || '食材', note: (qs('#shopSpendNote').value || '').trim().slice(0,80) });
      if(state.expenses.length > 5000) state.expenses = state.expenses.slice(-5000);
      save('expenses');
      qs('#shopSpendAmount').value = ''; qs('#shopSpendNote').value = '';
      renderShopSpend(); renderMonthly();
      toast('已记入花费账本');
    };
    qs('#shopSpendFromTotal').onclick = () => {
      const names = currentShoppingNames();
      let total = 0;
      const prices = state.shop && state.shop.prices || {};
      names.forEach(n => { total += Number(prices[n]) || 0; });
      if(!(total > 0)){ toast('清单里还没有填写价格'); return; }
      qs('#shopSpendAmount').value = total.toFixed(2);
      toast('已填入清单估算合计');
    };
    renderCustom();
    renderRecurring();
    renderShopSpend();
  }
  function currentShoppingNames(){
    try{
      const dates = typeof getShoppingRange === 'function' ? getShoppingRange() : [todayStr()];
      const map = collectIngredients(dates);
      return Object.keys(map);
    }catch(e){ return []; }
  }
  function addCustomShopItem(name, amount){
    ensure();
    const n = String(name || '').trim().slice(0,50);
    if(!n) return;
    const found = state.shop.custom.find(x => x.name === n);
    if(found){ if(amount) found.amount = amount.slice(0,30); }
    else state.shop.custom.push({ id: uidLocal(), name: n, amount: String(amount || '').slice(0,30) });
    save('shopping');
    renderCustom();
    if(typeof renderShopping === 'function') renderShopping();
    toast('已加入本次购物清单：' + n);
  }
  function addRecurring(name){
    ensure();
    const n = String(name || '').trim().slice(0,50);
    if(!n || state.shop.recurring.includes(n)) return false;
    state.shop.recurring.push(n);
    if(state.shop.recurring.length > 100) state.shop.recurring = state.shop.recurring.slice(-100);
    return true;
  }
  function renderCustom(){
    const box = qs('#shopCustomList');
    if(!box) return;
    ensure();
    if(!state.shop.custom.length){ box.innerHTML = ''; return; }
    box.innerHTML = state.shop.custom.map(it => `<span class="v3114-chip">${H(it.name)}${it.amount ? ' · ' + H(it.amount) : ''}<button type="button" data-shop-custom-del="${H(it.id)}" aria-label="移除">×</button></span>`).join('');
    qsa('#shopCustomList [data-shop-custom-del]').forEach(b => b.onclick = () => {
      state.shop.custom = state.shop.custom.filter(x => x.id !== b.dataset.shopCustomDel);
      save('shopping'); renderCustom(); if(typeof renderShopping === 'function') renderShopping();
    });
  }
  function renderRecurring(){
    const box = qs('#shopRecurList');
    if(!box) return;
    ensure();
    if(!state.shop.recurring.length){ box.innerHTML = '<span class="hint">还没有常买食材。填写上面的常买名称点「保存当前食材为常买」。</span>'; return; }
    box.innerHTML = state.shop.recurring.map(n => `<span class="v3114-chip">${H(n)}<button type="button" data-shop-recur-add="${H(n)}" title="加入清单">＋</button><button type="button" data-shop-recur-del="${H(n)}" title="删除">×</button></span>`).join('');
    qsa('#shopRecurList [data-shop-recur-add]').forEach(b => b.onclick = () => addCustomShopItem(b.dataset.shopRecurAdd, ''));
    qsa('#shopRecurList [data-shop-recur-del]').forEach(b => b.onclick = () => {
      state.shop.recurring = state.shop.recurring.filter(x => x !== b.dataset.shopRecurDel);
      save('shopping'); renderRecurring();
    });
  }
  function renderShopSpend(){
    const el = qs('#shopSpendInfo');
    if(!el) return;
    ensure();
    const ym = todayStr().slice(0,7);
    const exp = state.expenses.filter(e => String(e.date || '').startsWith(ym));
    const total = exp.reduce((s,e) => s + (Number(e.amount) || 0), 0);
    const events = (state.dietEvents || []).filter(e => e.type === 'purchase' && String(new Date(e.timestamp).toLocaleDateString('sv-SE')).startsWith(ym));
    const evTotal = events.reduce((s,e) => s + (Number(e.cost) || 0), 0);
    el.textContent = `本月账本支出 ¥${total.toFixed(2)}（${exp.length} 笔）` + (evTotal > 0 ? ` · 食材采购事件 ¥${evTotal.toFixed(2)}` : '');
  }

  /* ================= reminders ================= */
  let webReminderTimers = {};
  function defaultReminderTime(){
    const d = new Date(Date.now() + 3600000);
    d.setMinutes(0, 0, 0);
    return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
  function fmtRem(ms){
    const d = new Date(ms);
    if(isNaN(d.getTime())) return '';
    return `${d.getMonth()+1}月${d.getDate()}日 ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
  function injectReminderCard(){
    const rec = qs('#recommendCard');
    if(!rec || qs('#reminderCard')) return;
    rec.insertAdjacentHTML('beforebegin', `
      <div class="card tools-card" data-tool-group="utility" id="reminderCard" style="margin-top:12px">
        <div class="row" style="margin:0 0 8px">
          <h4 style="margin:0;font-size:16px">系统提醒</h4>
          <span class="sp"></span>
          <button class="mini" id="remPerm" type="button">开启通知权限</button>
          <button class="mini" id="remTest" type="button">测试通知</button>
        </div>
        <p class="hint" style="margin:0 0 8px">通知权限只用于到点提醒、计时器结束和后台计时，不用于推送广告；拒绝后仍可手动查看提醒，可随时在系统设置中开启。</p>
        <div class="v3114-row">
          <input type="text" id="remTitle" placeholder="提醒内容，如 解冻排骨 / 吃药 / 发面" maxlength="80" style="flex:1;min-width:160px">
        </div>
        <div class="v3114-row" style="margin-top:8px">
          <input type="datetime-local" id="remTime" style="flex:1;min-width:170px" value="${defaultReminderTime()}">
          <select id="remRepeat" style="flex:0 0 100px"><option value="once">仅一次</option><option value="daily">每天</option><option value="weekly">每周</option></select>
          <button class="btn sm primary" id="remAdd" type="button">添加提醒</button>
        </div>
        <div id="remList" style="margin-top:8px"></div>
        <div class="backup-info" id="remInfo" style="margin-top:6px"></div>
        <p class="hint" style="margin:6px 0 0">手机端用系统闹钟服务，退出 App 也能通知；桌面端用系统通知，需保持程序运行。主屏幕小组件会显示今日三餐。</p>
      </div>`);
    qs('#remAdd').onclick = addReminderFromForm;
    qs('#remPerm').onclick = requestRemPerm;
    qs('#remTest').onclick = () => testNotification('菜单提醒测试', '通知渠道正常，做饭别忘关火。');
    renderReminders();
  }
  function addReminderFromForm(){
    ensure();
    const title = (qs('#remTitle').value || '').trim().slice(0,80);
    const val = qs('#remTime').value;
    if(!title){ toast('请输入提醒内容'); return; }
    const at = new Date(val).getTime();
    if(!Number.isFinite(at)){ toast('请选择提醒时间'); return; }
    state.reminders.push({ id: uidLocal(), title, at, repeat: qs('#remRepeat').value || 'once', enabled: true });
    if(state.reminders.length > 200) state.reminders = state.reminders.slice(-200);
    save('reminders');
    qs('#remTitle').value = '';
    qs('#remTime').value = defaultReminderTime();
    syncReminders(); renderReminders();
    toast('提醒已添加');
  }
  function renderReminders(){
    const box = qs('#remList');
    if(!box) return;
    ensure();
    const list = state.reminders.slice().sort((a,b) => (Number(a.at)||0) - (Number(b.at)||0));
    if(!list.length){ box.innerHTML = '<p class="hint" style="margin:6px 0">还没有提醒。时间到会通过系统通知提醒你。</p>'; }
    else {
      const repLabel = r => r === 'daily' ? '每天' : r === 'weekly' ? '每周' : '仅一次';
      box.innerHTML = list.map(r => `<div class="v3114-line">
        <span class="t">${H(r.title)}</span>
        <span class="m">${H(fmtRem(r.at))} · ${repLabel(r.repeat)}${r.enabled === false ? ' · 已停用' : ''}</span>
        <span class="sp"></span>
        <button class="mini" type="button" data-rem-toggle="${H(r.id)}">${r.enabled === false ? '启用' : '停用'}</button>
        <button class="mini danger" type="button" data-rem-del="${H(r.id)}">删除</button>
      </div>`).join('');
      qsa('#remList [data-rem-toggle]').forEach(b => b.onclick = () => {
        const r = state.reminders.find(x => x.id === b.dataset.remToggle);
        if(!r) return;
        r.enabled = r.enabled === false;
        save('reminders'); syncReminders(); renderReminders();
      });
      qsa('#remList [data-rem-del]').forEach(b => b.onclick = () => {
        state.reminders = state.reminders.filter(x => x.id !== b.dataset.remDel);
        save('reminders'); syncReminders(); renderReminders();
      });
    }
    const info = qs('#remInfo');
    if(info){
      let mode = '浏览器通知（页面打开时生效）';
      if(window.AndroidBridge && typeof AndroidBridge.scheduleReminder === 'function') mode = '手机系统通知（后台也生效）';
      else if(window.AndroidBridge && AndroidBridge.isDesktop) mode = '桌面系统通知（程序运行时生效）';
      let perm = '';
      if(typeof Notification !== 'undefined' && Notification.permission) perm = ' · 权限：' + Notification.permission;
      info.textContent = '通知方式：' + mode + perm + ' · 共 ' + state.reminders.length + ' 条';
    }
  }
  function scheduleReminderData(r){
    const raw = Number(r.at) || 0;
    // 历史/导入数据可能缺 at 或写成非法值：直接跳过，避免从 1970 年一路补算。
    if(!raw || raw <= 0) return null;
    const repeat = ['once','daily','weekly'].includes(r.repeat) ? r.repeat : 'once';
    let at = raw;
    if(repeat !== 'once' && at < Date.now() - 1000){
      // 用取整除法一次算到未来，避免逐日 while 循环在极端数据下退化成几十万次迭代。
      const step = repeat === 'weekly' ? 7*86400000 : 86400000;
      at += Math.ceil((Date.now() - at) / step) * step;
    }
    return { id:r.id, title:r.title, body:'菜单提醒：' + r.title, at, repeat, enabled:r.enabled !== false };
  }
  let reminderSignature = '';
  function remindersSignature(){
    return (state.reminders || []).map(r => [r.id, r.at, r.repeat, r.enabled === false ? 0 : 1, r.title].join('~')).join('|');
  }
  function syncRemindersIfChanged(){
    const sig = remindersSignature();
    if(sig === reminderSignature) return false;
    reminderSignature = sig;
    syncReminders();
    return true;
  }
  function syncReminders(){
    ensure();
    reminderSignature = remindersSignature();
    Object.values(webReminderTimers).forEach(t => clearTimeout(t));
    webReminderTimers = {};
    if(window.AndroidBridge && typeof AndroidBridge.cancelAllReminders === 'function'){
      try{ AndroidBridge.cancelAllReminders(); }catch(e){ reportMenuError('menu-v3114', e); }
    }
    const active = state.reminders.filter(r => r.enabled !== false).map(scheduleReminderData).filter(Boolean);
    if(window.AndroidBridge && typeof AndroidBridge.scheduleReminder === 'function'){
      try{ active.forEach(r => AndroidBridge.scheduleReminder(JSON.stringify(r))); return; }catch(e){ reportMenuError('menu-v3114', e); }
    }
    if(window.AndroidBridge && AndroidBridge.isDesktop){
      try{ AndroidBridge.cancelAllReminders && AndroidBridge.cancelAllReminders(); }catch(e){ reportMenuError('menu-v3114', e); }
      try{ active.forEach(r => AndroidBridge.scheduleReminder(JSON.stringify(r))); return; }catch(e){ reportMenuError('menu-v3114', e); }
    }
    active.forEach(r => {
      const delay = r.at - Date.now();
      if(delay <= 0) return;
      if(delay > 2147483000) return;
      webReminderTimers[r.id] = setTimeout(() => {
        notifyWeb(r.title, r.body);
        if(r.repeat !== 'once'){
          const idx = state.reminders.findIndex(x => x.id === r.id);
          if(idx >= 0){
            state.reminders[idx].at = r.at + (r.repeat === 'weekly' ? 7*86400000 : 86400000);
            save('reminders'); syncReminders(); renderReminders();
          }
        }
      }, delay);
    });
  }
  function notifyWeb(title, body){
    try{
      if(typeof Notification !== 'undefined' && Notification.permission === 'granted'){
        new Notification(title || '菜单提醒', { body: body || '' });
      } else {
        toast(title || '菜单提醒');
      }
    }catch(e){ toast(title || '菜单提醒'); }
  }
  function requestRemPerm(){
    if(window.AndroidBridge && typeof AndroidBridge.requestNotificationPermission === 'function'){
      try{ AndroidBridge.requestNotificationPermission(); toast('已请求通知权限，请在系统弹窗中允许'); return; }catch(e){ reportMenuError('menu-v3114', e); }
    }
    if(typeof Notification !== 'undefined' && Notification.requestPermission){
      Notification.requestPermission().then(() => { renderReminders(); toast(Notification.permission === 'granted' ? '通知权限已开启' : '通知权限未开启'); }).catch(()=>{});
      return;
    }
    toast('当前环境不支持系统通知');
  }
  function testNotification(title, body){
    if(window.AndroidBridge && typeof AndroidBridge.testReminderNotification === 'function'){
      try{ AndroidBridge.testReminderNotification(title, body); toast('已发送测试通知'); return; }catch(e){ reportMenuError('menu-v3114', e); }
    }
    if(window.AndroidBridge && typeof AndroidBridge.testNotification === 'function'){
      try{ AndroidBridge.testNotification(title, body); toast('已发送测试通知'); return; }catch(e){ reportMenuError('menu-v3114', e); }
    }
    if(typeof Notification !== 'undefined' && Notification.permission === 'granted'){
      new Notification(title || '菜单', { body: body || '' }); toast('已发送测试通知'); return;
    }
    toast(title + '：' + body);
  }

  /* ================= family share ================= */
  function injectFamilyShare(){
    const box = qs('#profileList');
    if(!box || qs('#familyShareRow')) return;
    const card = box.closest('.card');
    if(!card) return;
    card.insertAdjacentHTML('beforeend', `
      <div class="v3114-row" id="familyShareRow" style="margin-top:10px">
        <button class="btn sm" id="familyExport" type="button">导出家庭档案</button>
        <button class="btn sm" id="familyImport" type="button">导入家庭档案</button>
      </div>`);
    qs('#familyExport').onclick = async () => {
      const pack = { type:'menu-family', version:1, exportedAt:new Date().toISOString(), profiles:state.profiles || [], diet:state.diet || {allergens:[],avoid:[]} };
      const text = JSON.stringify(pack);
      const ok = await copyText(text);
      toast(ok ? '家庭档案已复制，可发给家人导入' : '复制失败');
    };
    qs('#familyImport').onclick = () => {
      openModal(`<h3>导入家庭档案</h3>
        <p class="hint" style="margin:0 0 8px">粘贴从其他设备「导出家庭档案」复制的文本；同名成员会更新忌口。</p>
        <textarea id="familyImportText" rows="6" placeholder="粘贴家庭档案 JSON"></textarea>
        <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="familyImportGo" type="button">导入</button></div>`);
      qs('#familyImportGo').onclick = () => {
        try{
          const obj = JSON.parse(qs('#familyImportText').value || '');
          if(!obj || obj.type !== 'menu-family' || !Array.isArray(obj.profiles)) throw new Error('格式不是菜单家庭档案');
          const clean = list => Array.isArray(list) ? [...new Set(list.map(x=>String(x||'').trim()).filter(Boolean))].slice(0,20) : [];
          obj.profiles.slice(0,20).forEach(p => {
            const name = String(p && p.name || '').trim().slice(0,30);
            if(!name) return;
            const rec = { id: uidLocal(), name, allergens: clean(p.allergens), avoid: clean(p.avoid) };
            const idx = (state.profiles || []).findIndex(x => x.name === name);
            if(idx >= 0) state.profiles[idx] = Object.assign({}, state.profiles[idx], { allergens:rec.allergens, avoid:rec.avoid });
            else state.profiles.push(rec);
          });
          if(obj.diet && typeof obj.diet === 'object'){
            state.diet = { allergens: clean(obj.diet.allergens), avoid: clean(obj.diet.avoid) };
          }
          save('diet'); closeModal();
          if(typeof renderProfiles === 'function') renderProfiles();
          if(typeof renderDishes === 'function') renderDishes();
          if(typeof renderShopping === 'function') renderShopping();
          toast('家庭档案已导入');
        }catch(e){ toast('导入失败：' + (e.message || e)); }
      };
    };
  }

  /* ================= banquet timeline ================= */
  let banqSelected = new Set();
  function injectBanquet(){
    const rec = qs('#recommendCard');
    if(!rec || qs('#banquetCard')) return;
    rec.insertAdjacentHTML('beforebegin', `
      <div class="card tools-card" data-tool-group="utility" id="banquetCard" style="margin-top:12px">
        <div class="row" style="margin:0 0 8px">
          <h4 style="margin:0;font-size:16px">宴客 / 备菜时间线</h4>
          <span class="sp"></span>
          <button class="mini" id="banqClearSel" type="button">清空选择</button>
        </div>
        <div class="v3114-grid">
          <label style="margin:0">宴客名称 <input type="text" id="banqName" placeholder="如 年夜饭 / 朋友聚餐" maxlength="60"></label>
          <label style="margin:0">日期 <input type="date" id="banqDate"></label>
          <label style="margin:0">开饭时间 <input type="time" id="banqTime" value="18:00"></label>
        </div>
        <div class="lbl" style="margin:10px 0 4px">选择菜品（点选，最多 20 道）</div>
        <div id="banqDishPick" style="max-height:132px;overflow:auto;padding:6px;border:1px solid var(--line);border-radius:10px"></div>
        <div class="row" style="margin:10px 0 0">
          <button class="btn primary" id="banqGen" type="button">生成倒推时间线</button>
          <span class="sp"></span>
          <span class="hint" id="banqHint"></span>
        </div>
        <div id="banqTimeline"></div>
        <div class="lbl" style="margin:12px 0 4px">已保存的宴客计划</div>
        <div id="banqSaved"></div>
      </div>`);
    const d = new Date(Date.now() + 86400000 * 3);
    qs('#banqDate').value = fmtLocalDate(d);
    qs('#banqClearSel').onclick = () => { banqSelected.clear(); renderBanqPicker(); };
    qs('#banqGen').onclick = generateBanquet;
    renderBanqPicker();
    renderSavedBanquets();
  }
  function renderBanqPicker(){
    const box = qs('#banqDishPick');
    if(!box) return;
    const dishes = state.dishes || [];
    if(!dishes.length){ box.innerHTML = '<span class="hint">还没有菜品</span>'; return; }
    box.innerHTML = dishes.slice(0,120).map(d => `<button type="button" class="mini ${banqSelected.has(d.id)?'on':''}" data-banq-dish="${H(d.id)}">${H(d.name)}${d.cookMinutes ? ' · ' + d.cookMinutes + '分' : ''}</button>`).join(' ');
    qsa('#banqDishPick [data-banq-dish]').forEach(b => b.onclick = () => {
      const id = b.dataset.banqDish;
      if(banqSelected.has(id)) banqSelected.delete(id);
      else if(banqSelected.size < 20) banqSelected.add(id);
      else toast('最多选择 20 道菜');
      renderBanqPicker();
    });
    const hint = qs('#banqHint');
    if(hint) hint.textContent = banqSelected.size + ' 道菜';
  }
  function buildBanquetTimeline(name, date, time, dishIds){
    const eventAt = new Date(`${date}T${time}:00`).getTime();
    if(!Number.isFinite(eventAt)) return null;
    const items = [];
    const dishes = dishIds.map(dishById).filter(Boolean);
    if(!dishes.length) return null;
    let earliest = eventAt;
    dishes.forEach(d => {
      const cook = clampNum(d.cookMinutes, 5, 600, 30);
      const prep = Math.max(10, Math.round(cook * 0.3 / 5) * 5);
      const cookStart = eventAt - cook * 60000;
      const prepStart = cookStart - prep * 60000;
      earliest = Math.min(earliest, prepStart);
      items.push({ t:prepStart, text:`开始备菜「${d.name}」：洗切/腌制，约 ${prep} 分钟` });
      items.push({ t:cookStart, text:`开火烹饪「${d.name}」：约 ${cook} 分钟` });
    });
    const prepNight = earliest - 12 * 3600000;
    items.unshift({ t:prepNight, text:'提前一晚：解冻肉类、腌制入味、泡发干货（按菜品需要）' });
    items.push({ t:eventAt - 5 * 60000, text:'最后检查：装盘、摆桌、准备餐具和饮品' });
    items.push({ t:eventAt, text:`准点上菜：「${name}」共 ${dishes.length} 道` });
    items.sort((a,b) => a.t - b.t);
    return { eventAt, items };
  }
  function renderTimelineHtml(tl){
    const now = new Date();
    return `<div class="v3114-timeline">` + tl.items.map(it => {
      const d = new Date(it.t);
      const sameDay = fmtLocalDate(d) === fmtLocalDate(new Date(tl.eventAt));
      const dayLabel = sameDay ? '' : (fmtLocalDate(d) < fmtLocalDate(new Date(tl.eventAt)) ? '前一天 ' : fmtLocalDate(d) + ' ');
      return `<div class="item"><span class="tm">${dayLabel}${pad2(d.getHours())}:${pad2(d.getMinutes())}</span>${H(it.text)}</div>`;
    }).join('') + `</div>`;
  }
  function generateBanquet(){
    ensure();
    const name = (qs('#banqName').value || '').trim().slice(0,60) || '家宴';
    const date = qs('#banqDate').value;
    const time = qs('#banqTime').value || '18:00';
    if(!date){ toast('请选择日期'); return; }
    const ids = Array.from(banqSelected).slice(0,20);
    if(!ids.length){ toast('请先选择至少一道菜'); return; }
    const tl = buildBanquetTimeline(name, date, time, ids);
    if(!tl){ toast('时间无效'); return; }
    qs('#banqTimeline').innerHTML = `<div class="lbl" style="margin-top:10px">备菜时间线 · ${H(name)} ${H(date)} ${H(time)}</div>` + renderTimelineHtml(tl);
    state.banquets.push({ id:uidLocal(), name, date, time, dishIds:ids, createdAt:Date.now() });
    if(state.banquets.length > 100) state.banquets = state.banquets.slice(-100);
    save('banquets');
    renderSavedBanquets();
    toast('宴客时间线已保存');
  }
  function renderSavedBanquets(){
    const box = qs('#banqSaved');
    if(!box) return;
    ensure();
    const list = state.banquets.slice().sort((a,b) => (b.createdAt||0) - (a.createdAt||0)).slice(0,10);
    if(!list.length){ box.innerHTML = '<p class="hint" style="margin:4px 0">还没有保存的宴客计划。</p>'; return; }
    box.innerHTML = list.map(b => `<div class="v3114-line">
      <span class="t">${H(b.name)}</span><span class="m">${H(b.date)} ${H(b.time)} · ${b.dishIds.length} 道</span>
      <span class="sp"></span>
      <button class="mini" type="button" data-banq-view="${H(b.id)}">查看</button>
      <button class="mini" type="button" data-banq-sched="${H(b.id)}">并行调度</button>
      <button class="mini danger" type="button" data-banq-del="${H(b.id)}">删除</button>
    </div>`).join('');
    qsa('#banqSaved [data-banq-view]').forEach(btn => btn.onclick = () => {
      const b = state.banquets.find(x => x.id === btn.dataset.banqView);
      if(!b) return;
      const tl = buildBanquetTimeline(b.name, b.date, b.time, b.dishIds);
      if(tl) qs('#banqTimeline').innerHTML = `<div class="lbl" style="margin-top:10px">备菜时间线 · ${H(b.name)} ${H(b.date)} ${H(b.time)}</div>` + renderTimelineHtml(tl);
    });
    qsa('#banqSaved [data-banq-sched]').forEach(btn => btn.onclick = () => {
      const b = state.banquets.find(x => x.id === btn.dataset.banqSched);
      if(!b) return;
      if(window.mmSetScheduleDishes) window.mmSetScheduleDishes(b.dishIds.slice(0,8));
      if(window.mmOpenScheduler) window.mmOpenScheduler();
      else toast('已载入并行调度选择');
    });
    qsa('#banqSaved [data-banq-del]').forEach(btn => btn.onclick = () => {
      state.banquets = state.banquets.filter(x => x.id !== btn.dataset.banqDel);
      save('banquets'); renderSavedBanquets();
    });
  }

  /* ================= monthly report & ledger ================= */
  function currentMonth(){ return todayStr().slice(0,7); }
  function injectMonthly(){
    const rec = qs('#recommendCard');
    if(!rec || qs('#monthlyCard')) return;
    rec.insertAdjacentHTML('beforebegin', `
      <div class="card tools-card" data-tool-group="utility" id="monthlyCard" style="margin-top:12px">
        <div class="row" style="margin:0 0 8px">
          <h4 style="margin:0;font-size:16px">做饭月报与花费账本</h4>
          <span class="sp"></span>
          <input type="month" id="monthPick" style="width:140px">
          <button class="mini" id="monthPrint" type="button">打印月报</button>
        </div>
        <div class="body-summary" id="monthSummary"></div>
        <div id="monthTop" class="backup-info" style="margin-top:8px"></div>
        <div class="lbl" style="margin:12px 0 4px">记一笔花费</div>
        <div class="v3114-row">
          <input type="date" id="expDate" style="flex:0 0 135px">
          <input type="number" id="expAmount" min="0" step="0.01" inputmode="decimal" placeholder="金额 ¥" style="flex:0 0 100px">
          <select id="expCat" style="flex:0 0 90px"><option>食材</option><option>零食</option><option>日用品</option><option>外食</option><option>其他</option></select>
          <input type="text" id="expNote" placeholder="备注" maxlength="60" style="flex:1;min-width:90px">
          <button class="btn sm primary" id="expAdd" type="button">添加</button>
        </div>
        <div id="expList" style="margin-top:8px"></div>
      </div>`);
    if(qs('#monthPick')){
      qs('#monthPick').value = currentMonth();
      qs('#monthPick').onchange = renderMonthly;
    }
    if(qs('#expDate')) qs('#expDate').value = todayStr();
    qs('#expAdd').onclick = () => {
      ensure();
      const amount = Number(qs('#expAmount').value);
      if(!Number.isFinite(amount) || amount <= 0){ toast('请输入金额'); return; }
      const date = qs('#expDate').value || todayStr();
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){ toast('日期格式不正确'); return; }
      state.expenses.push({ id:uidLocal(), date, amount:Math.round(amount*100)/100, category:qs('#expCat').value || '食材', note:(qs('#expNote').value || '').trim().slice(0,80) });
      if(state.expenses.length > 5000) state.expenses = state.expenses.slice(-5000);
      save('expenses');
      qs('#expAmount').value = ''; qs('#expNote').value = '';
      renderMonthly(); renderShopSpend();
      toast('已记账');
    };
    qs('#monthPrint').onclick = () => printMonthlyReport();
    renderMonthly();
  }
  function monthData(ym){
    ensure();
    const cooks = (state.cookHistory || []).filter(c => String(c.date || '').startsWith(ym));
    const exp = state.expenses.filter(e => String(e.date || '').startsWith(ym)).sort((a,b) => String(b.date).localeCompare(String(a.date)));
    const events = (state.dietEvents || []).filter(e => fmtLocalDate(e.timestamp).startsWith(ym));
    const byDish = {};
    cooks.forEach(c => { byDish[c.dishName] = (byDish[c.dishName] || 0) + 1; });
    const top = Object.entries(byDish).sort((a,b) => b[1]-a[1]).slice(0,5);
    const byCat = {};
    exp.forEach(e => { byCat[e.category] = (byCat[e.category] || 0) + (Number(e.amount) || 0); });
    const expTotal = exp.reduce((s,e) => s + (Number(e.amount) || 0), 0);
    const purchase = events.filter(e => e.type === 'purchase').reduce((s,e) => s + (Number(e.cost) || 0), 0);
    const waste = events.filter(e => e.type === 'discard').reduce((s,e) => s + (Number(e.cost) || 0), 0);
    return { ym, cooks, exp, top, byCat, expTotal, purchase, waste, days:new Set(cooks.map(c => c.date)).size, dishes:new Set(cooks.map(c => c.dishId)).size };
  }
  function renderMonthly(){
    const pick = qs('#monthPick');
    if(!pick) return;
    const ym = pick.value || currentMonth();
    const m = monthData(ym);
    const sum = qs('#monthSummary');
    if(sum){
      sum.innerHTML = `<div><b>${m.cooks.length}</b><small>做饭次数</small></div>
        <div><b>${m.days}</b><small>下厨天数</small></div>
        <div><b>${m.dishes}</b><small>做过的菜</small></div>
        <div><b>¥${m.expTotal.toFixed(0)}</b><small>账本支出</small></div>`;
    }
    const top = qs('#monthTop');
    if(top){
      const cats = Object.entries(m.byCat).sort((a,b) => b[1]-a[1]).map(x => `${x[0]} ¥${x[1].toFixed(0)}`).join(' · ') || '--';
      top.textContent = `常做：${m.top.map(x => x[0] + '×' + x[1]).join('、') || '--'} · 分类花费：${cats}` + (m.purchase || m.waste ? ` · 采购事件 ¥${m.purchase.toFixed(0)} / 丢弃 ¥${m.waste.toFixed(0)}` : '');
    }
    const box = qs('#expList');
    if(!box) return;
    if(!m.exp.length){ box.innerHTML = '<p class="hint" style="margin:4px 0">这个月还没有花费记录。</p>'; return; }
    box.innerHTML = m.exp.slice(0,50).map(e => `<div class="v3114-line">
      <span class="m">${H(e.date.slice(5))}</span><span class="t">¥${(Number(e.amount)||0).toFixed(2)}</span>
      <span class="m">${H(e.category)}${e.note ? ' · ' + H(e.note) : ''}</span>
      <span class="sp"></span><button class="mini danger" type="button" data-exp-del="${H(e.id)}">删除</button>
    </div>`).join('');
    qsa('#expList [data-exp-del]').forEach(b => b.onclick = () => {
      state.expenses = state.expenses.filter(x => x.id !== b.dataset.expDel);
      save('expenses'); renderMonthly(); renderShopSpend();
    });
  }
  function printMonthlyReport(){
    const pick = qs('#monthPick');
    const ym = (pick && pick.value) || currentMonth();
    const m = monthData(ym);
    const rows = m.exp.map(e => `<li>${H(e.date)} · ${H(e.category)} · ¥${(Number(e.amount)||0).toFixed(2)}${e.note ? ' · ' + H(e.note) : ''}</li>`).join('');
    const html = `<h1>做饭月报 · ${H(ym)}</h1>
      <div class="meta">生成时间：${H(new Date().toLocaleString('zh-CN'))}</div>
      <h2>概览</h2>
      <p>做饭 ${m.cooks.length} 次 · 下厨 ${m.days} 天 · 做过的菜 ${m.dishes} 道 · 账本支出 ¥${m.expTotal.toFixed(2)}</p>
      <h2>常做菜品</h2><p>${m.top.map(x => H(x[0]) + ' × ' + x[1]).join('、') || '暂无记录'}</p>
      <h2>花费明细（${m.exp.length} 笔）</h2><ul>${rows || '<li>暂无花费记录</li>'}</ul>`;
    showPrint(html);
  }

  /* ================= recipe import ================= */
  let impDraft = null;
  function injectRecipeImport(){
    const rec = qs('#recommendCard');
    if(!rec || qs('#recipeImportCard')) return;
    rec.insertAdjacentHTML('beforebegin', `
      <div class="card tools-card" data-tool-group="utility" id="recipeImportCard" style="margin-top:12px">
        <div class="row" style="margin:0 0 8px">
          <h4 style="margin:0;font-size:16px">菜谱导入增强</h4>
          <span class="sp"></span>
          <button class="mini" id="impJsonBtn" type="button">导入 JSON 菜谱</button>
        </div>
        <p class="hint" style="margin:0 0 8px">粘贴菜谱文字自动识别菜名、食材和步骤；也可导入 JSON 文件（单个菜品或菜品数组）。</p>
        <textarea id="impText" rows="6" placeholder="示例：&#10;番茄炒蛋&#10;食材：番茄 2个，鸡蛋 3个，盐 2g&#10;步骤：&#10;1. 番茄切块，鸡蛋打散&#10;2. 热锅下油炒鸡蛋盛出&#10;3. 炒番茄后倒回鸡蛋，加盐出锅"></textarea>
        <div class="v3114-row" style="margin-top:8px">
          <input type="text" id="impUrl" placeholder="原教程链接（可选）" style="flex:1;min-width:160px" maxlength="500">
          <input type="text" id="impCat" placeholder="分类（默认 未分类）" style="flex:0 0 130px" maxlength="20">
          <button class="btn sm primary" id="impParse" type="button">解析预览</button>
        </div>
        <div id="impPreview" style="margin-top:10px"></div>
        <input type="file" id="impJsonFile" accept=".json,application/json" hidden>
      </div>`);
    qs('#impParse').onclick = parseImportText;
    qs('#impJsonBtn').onclick = () => qs('#impJsonFile').click();
    qs('#impJsonFile').onchange = async e => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if(!f) return;
      try{
        const raw = JSON.parse(await f.text());
        const arr = Array.isArray(raw) ? raw : (Array.isArray(raw.dishes) ? raw.dishes : [raw]);
        let added = 0;
        arr.slice(0,500).forEach(item => {
          if(!item || typeof item !== 'object') return;
          const d = normalizeImportedDish(item);
          if(!d) return;
          state.dishes.push(d); added++;
        });
        if(!added){ toast('没有识别到有效菜品（需含 name/菜名）'); return; }
        save('dishes');
        if(typeof renderDishes === 'function') renderDishes();
        if(typeof renderFilterChips === 'function') renderFilterChips();
        toast(`已导入 ${added} 道菜`);
      }catch(err){ toast('JSON 导入失败：' + (err.message || err)); }
    };
  }
  function normalizeImportedDish(item){
    const name = String(item.name || item['菜名'] || item.title || '').trim().slice(0,100);
    if(!name) return null;
    const ingRaw = item.ingredients || item['食材'] || item['用料'] || [];
    let ingredients = [];
    if(Array.isArray(ingRaw)){
      ingredients = ingRaw.map(x => {
        if(typeof x === 'string'){
          const m = x.trim().match(/^(.+?)(?:\s+([0-9][0-9\s./~～a-zA-Z\u4e00-\u9fa5]*))?$/);
          return { name:(m ? m[1] : x).trim().slice(0,50), amount:(m && m[2] ? m[2].trim() : '').slice(0,30) };
        }
        if(x && typeof x === 'object') return { name:String(x.name || x['名称'] || '').trim().slice(0,50), amount:String(x.amount || x['用量'] || '').trim().slice(0,30) };
        return null;
      }).filter(x => x && x.name).slice(0,60);
    } else if(typeof ingRaw === 'string'){
      ingredients = parseIngredientText(ingRaw);
    }
    let steps = item.steps || item['步骤'] || item['做法'] || '';
    if(Array.isArray(steps)) steps = steps.map((s,i) => (i+1) + '. ' + String(s || '').trim()).join('\n');
    steps = String(steps || '').trim().slice(0,10000);
    const tags = Array.isArray(item.tags) ? item.tags.map(x => String(x || '').trim().slice(0,20)).filter(Boolean).slice(0,20) : [];
    const url = /^https?:\/\//i.test(String(item.url || item.sourceUrl || '')) ? String(item.url || item.sourceUrl).slice(0,2000) : '';
    return {
      id: uidLocal(), name, cat: String(item.cat || item['分类'] || '未分类').trim().slice(0,20) || '未分类',
      tags: tags.length ? tags : ['导入'], images: [], stepImages: [], url, steps,
      ingredients, video:null, favorite:!!item.favorite,
      cookMinutes: Math.max(0, Number(item.cookMinutes || item.time || 0) || 0),
      difficulty: ['easy','medium','hard'].includes(item.difficulty) ? item.difficulty : 'easy',
      rating: Math.max(0, Math.min(5, Number(item.rating) || 0)), servings: Math.max(1, Math.min(20, Number(item.servings) || 2))
    };
  }
  function parseIngredientText(text){
    if(window.MenuIngredientParser && typeof MenuIngredientParser.parse === 'function') return MenuIngredientParser.parse(text, { limit: 60 });
    const parts = String(text || '').split(/[\n,，;；]+/).map(s => s.trim()).filter(Boolean);
    return parts.map(p => {
      const m = p.match(/^(.+?)\s+([0-9][0-9\s./~～a-zA-Z\u4e00-\u9fa5]*)$/);
      if(m) return { name:m[1].trim().slice(0,50), amount:m[2].trim().slice(0,30) };
      const m2 = p.match(/^(.+?)[：:]\s*(.+)$/);
      if(m2) return { name:m2[1].trim().slice(0,50), amount:m2[2].trim().slice(0,30) };
      return { name:p.slice(0,50), amount:'' };
    }).filter(x => x.name).slice(0,60);
  }
  function parseRecipeText(raw){
    const lines = String(raw || '').replace(/\r/g, '').split('\n').map(s => s.trim()).filter(Boolean);
    if(!lines.length) return null;
    let name = '';
    let cat = (qs('#impCat') && qs('#impCat').value || '').trim() || '未分类';
    const ingredients = [];
    const stepLines = [];
    let section = '';
    lines.forEach((line, idx) => {
      const nm = line.match(/^(?:菜名|名称|标题)\s*[:：]\s*(.+)$/);
      if(nm && !name){ name = nm[1].trim().slice(0,100); return; }
      const cm = line.match(/^(?:分类|菜系)\s*[:：]\s*(.+)$/);
      if(cm){ cat = cm[1].trim().slice(0,20); return; }
      const im = line.match(/^(?:食材|用料|配料|原料)\s*[:：]?\s*(.*)$/);
      if(im){ section = 'ing'; if(im[1]) parseIngredientText(im[1]).forEach(x => ingredients.push(x)); return; }
      const sm = line.match(/^(?:步骤|做法|制作方法|烹饪步骤)\s*[:：]?\s*(.*)$/);
      if(sm){ section = 'step'; if(sm[1]) stepLines.push(sm[1].trim()); return; }
      if(/^\d+\s*[.、)）]/.test(line)){
        section = 'step';
        stepLines.push(line.replace(/^\d+\s*[.、)）]\s*/, ''));
        return;
      }
      if(idx === 0 && !name){ name = line.replace(/^(?:菜名|名称|标题)\s*[:：]\s*/, '').slice(0,100); return; }
      if(section === 'ing'){
        if(/^[-*•·]\s*/.test(line)) parseIngredientText(line.replace(/^[-*•·]\s*/, '')).forEach(x => ingredients.push(x));
        else parseIngredientText(line).forEach(x => ingredients.push(x));
      } else if(section === 'step'){
        stepLines.push(line.replace(/^[-*•·]\s*/, ''));
      } else {
        if(/^[-*•·]\s*/.test(line)) parseIngredientText(line.replace(/^[-*•·]\s*/, '')).forEach(x => ingredients.push(x));
        else stepLines.push(line);
      }
    });
    if(!name) return null;
    return {
      name, cat,
      ingredients: ingredients.slice(0,60),
      steps: stepLines.filter(Boolean).map((s,i) => (i+1) + '. ' + s).join('\n').slice(0,10000)
    };
  }
  function parseImportText(){
    const raw = qs('#impText').value || '';
    if(!raw.trim()){ toast('请先粘贴菜谱文字'); return; }
    const p = parseRecipeText(raw);
    if(!p || !p.name){ toast('没有识别到菜名'); return; }
    impDraft = p;
    const box = qs('#impPreview');
    box.innerHTML = `<div class="card" style="margin:0">
      <label>菜名 <input type="text" id="impName" value="${H(p.name)}" maxlength="100"></label>
      <label style="margin-top:6px">分类 <input type="text" id="impCat2" value="${H(p.cat)}" maxlength="20"></label>
      <div class="lbl" style="margin-top:8px">食材（${p.ingredients.length}）</div>
      <div class="tags">${p.ingredients.map(i => `<span class="tag">${H(i.name)}${i.amount ? ' · ' + H(i.amount) : ''}</span>`).join('') || '<span class="hint">未识别到食材</span>'}</div>
      <div class="lbl" style="margin-top:8px">步骤（${p.steps ? p.steps.split('\n').length : 0} 步）</div>
      <pre class="steps" style="max-height:140px;overflow:auto">${H(p.steps || '未识别到步骤')}</pre>
      <div class="actions"><button class="btn primary" id="impSave" type="button">导入到菜品库</button></div>
    </div>`;
    qs('#impSave').onclick = () => {
      const name = (qs('#impName').value || '').trim().slice(0,100);
      if(!name){ toast('菜名不能为空'); return; }
      const url = (qs('#impUrl').value || '').trim();
      const d = normalizeImportedDish({
        name, cat:(qs('#impCat2').value || '').trim() || '未分类',
        ingredients:impDraft.ingredients, steps:impDraft.steps,
        url:/^https?:\/\//i.test(url) ? url : '', tags:['导入']
      });
      if(!d){ toast('导入数据无效'); return; }
      state.dishes.push(d);
      save('dishes');
      if(typeof renderDishes === 'function') renderDishes();
      if(typeof renderFilterChips === 'function') renderFilterChips();
      impDraft = null;
      box.innerHTML = '';
      qs('#impText').value = ''; qs('#impUrl').value = '';
      toast('已导入菜品：' + d.name);
    };
  }

  /* ================= export & print ================= */
  function injectExportPrint(){
    const row = qs('#exportCard .row');
    if(!row || qs('#printExportRow')) return;
    row.insertAdjacentHTML('afterend', `
      <div class="row" id="printExportRow" style="flex-wrap:wrap;gap:8px;margin-top:8px">
        <button class="btn sm primary" id="printWeekBtn" type="button">打印本周菜单</button>
        <button class="btn sm" id="htmlWeekBtn" type="button">导出本周菜单 HTML</button>
        <button class="btn sm" id="printRecipesBtn" type="button">打印全部菜谱</button>
        <button class="btn sm" id="htmlRecipesBtn" type="button">导出菜谱 HTML</button>
        <button class="btn sm" id="printShopBtn" type="button">打印购物清单</button>
      </div>`);
    qs('#printWeekBtn').onclick = () => showPrint(buildWeekHtml());
    qs('#htmlWeekBtn').onclick = () => downloadHtml('本周菜单_' + todayStr() + '.html', buildWeekHtml());
    qs('#printRecipesBtn').onclick = () => showPrint(buildRecipesHtml());
    qs('#htmlRecipesBtn').onclick = () => downloadHtml('菜谱库_' + todayStr() + '.html', buildRecipesHtml());
    qs('#printShopBtn').onclick = () => showPrint(buildShopHtml());
  }
  function buildRecipesHtml(){
    const dishes = (state.dishes || []).slice(0,300);
    const blocks = dishes.map(d => {
      const ings = (d.ingredients || []).map(i => `<li>${H(i.name)}${i.amount ? ' · ' + H(i.amount) : ''}</li>`).join('');
      return `<div class="dish-block"><h3>${H(d.name)}</h3>
        <div class="meta">${H(d.cat || '未分类')} · ${Number(d.servings) || 2} 人份${d.cookMinutes ? ' · ' + d.cookMinutes + ' 分钟' : ''}${d.tags && d.tags.length ? ' · ' + H(d.tags.join('、')) : ''}</div>
        ${ings ? '<b>食材</b><ul>' + ings + '</ul>' : ''}
        ${d.steps ? '<b>步骤</b><div class="sec">' + H(d.steps) + '</div>' : ''}</div>`;
    }).join('');
    return `<h1>菜谱库</h1><div class="meta">共 ${dishes.length} 道 · 导出时间 ${H(new Date().toLocaleString('zh-CN'))}</div>${blocks || '<p>暂无菜品</p>'}`;
  }
  function buildWeekHtml(){
    const start = (typeof weekStart !== 'undefined' && weekStart) ? weekStart : (TimeUtil.mondayOf ? TimeUtil.mondayOf(TimeUtil.today()) : TimeUtil.today());
    const dates = [];
    for(let i = 0; i < 7; i++) dates.push(TimeUtil.addDays(start, i));
    const mealName = { breakfast:'早餐', lunch:'午餐', dinner:'晚餐' };
    const daysHtml = dates.map(date => {
      const p = state.plans[date];
      const parts = [];
      ['breakfast','lunch','dinner'].forEach(k => {
        const names = ((p && p[k]) || []).map(id => { const d = dishById(id); return d ? d.name + (d.cookMinutes ? '（' + d.cookMinutes + '分钟）' : '') : ''; }).filter(Boolean);
        if(names.length) parts.push(`<b>${mealName[k]}</b>：${H(names.join('、'))}`);
      });
      return `<h3>${H(date)} 周${['日','一','二','三','四','五','六'][new Date(date + 'T00:00:00').getDay()]}</h3>` + (parts.length ? `<div class="sec">${parts.join('\n')}</div>` : '<div class="meta">未安排</div>');
    }).join('');
    let shopHtml = '';
    try{
      const map = collectIngredients(dates);
      const names = Object.keys(map).sort((a,b) => a.localeCompare(b, 'zh'));
      if(names.length){
        shopHtml = '<h2>本周购物清单</h2><ul>' + names.map(n => {
          const am = [...map[n].amounts].join(' + ');
          return `<li>☐ ${H(n)}${am ? ' · ' + H(am) : ''}</li>`;
        }).join('') + '</ul>';
      }
    }catch(e){ reportMenuError('menu-v3114', e); }
    return `<h1>本周菜单</h1><div class="meta">${H(dates[0])} ~ ${H(dates[6])} · 导出时间 ${H(new Date().toLocaleString('zh-CN'))}</div>${daysHtml}${shopHtml}`;
  }
  function buildShopHtml(){
    let names = [], map = {};
    try{
      const dates = typeof getShoppingRange === 'function' ? getShoppingRange() : [todayStr()];
      map = collectIngredients(dates);
      names = Object.keys(map).sort((a,b) => a.localeCompare(b, 'zh'));
    }catch(e){ reportMenuError('menu-v3114', e); }
    const budget = Number(state.shop && state.shop.budget) || 0;
    const prices = state.shop && state.shop.prices || {};
    let total = 0;
    const items = names.map(n => {
      const p = Number(prices[n]) || 0; total += p;
      const am = [...map[n].amounts].join(' + ');
      return `<li>☐ ${H(n)}${am ? ' · ' + H(am) : ''}${p ? ' · ¥' + p.toFixed(2) : ''}</li>`;
    }).join('');
    return `<h1>购物清单</h1><div class="meta">${H(todayStr())} · 共 ${names.length} 种食材${budget ? ' · 预算 ¥' + budget.toFixed(2) : ''}${total ? ' · 估算 ¥' + total.toFixed(2) : ''}</div><ul>${items || '<li>清单是空的</li>'}</ul>`;
  }
  function showPrint(inner){
    const area = qs('#printArea');
    if(!area){ toast('打印区域不可用'); return; }
    area.innerHTML = inner;
    try{
      if(window.AndroidBridge && AndroidBridge.isDesktop){
        window.print();
        return;
      }
      if(window.AndroidBridge && !AndroidBridge.isDesktop){
        const title = (inner.match(/<h1>(.*?)<\/h1>/) || [,'打印页'])[1].replace(/<[^>]+>/g,'');
        downloadHtml(title + '_' + todayStr() + '.html', inner);
        toast('已导出打印版 HTML，可在浏览器打开后打印为 PDF');
        return;
      }
      window.print();
    }catch(e){ toast('当前环境不支持直接打印，请使用导出 HTML'); }
  }
  function downloadHtml(name, inner){
    const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${H(name.replace(/\.html$/,''))}</title><style>body{font:15px/1.8 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#222;max-width:860px;margin:24px auto;padding:0 16px}h1{font-size:26px;margin:0 0 10px}h2{font-size:20px;border-bottom:1px solid #ddd;padding-bottom:4px;margin-top:22px}h3{font-size:17px;margin:16px 0 4px}.meta{color:#666;font-size:13px}.sec{white-space:pre-wrap}.dish-block{page-break-inside:avoid;margin-bottom:18px}ul{margin:6px 0 8px 18px}@media print{body{margin:0;padding:14px}}</style></head><body>${inner}</body></html>`;
    try{
      if(window.AndroidBridge && AndroidBridge.saveFileEx && typeof utf8ToBase64 === 'function'){
        AndroidBridge.saveFileEx(name, utf8ToBase64(html), 'download');
      } else {
        const blob = new Blob([html], { type:'text/html;charset=utf-8' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 1200);
      }
      toast('已导出：' + name);
    }catch(e){ toast('导出失败：' + (e.message || e)); }
  }

  /* ================= widget & cook enhancement ================= */
  function syncWidget(){
    try{
      if(!window.AndroidBridge || typeof AndroidBridge.updateWidget !== 'function') return;
      const date = todayStr();
      const p = state.plans && state.plans[date] || {};
      const clipName = s => { s = String(s || '').trim(); return s.length > 12 ? s.slice(0, 11) + '…' : s; };
      const names = k => (p[k] || []).map(id => { const d = dishById(id); return d ? clipName(d.name) : ''; }).filter(Boolean).slice(0,3).join('、') || '—';
      const payload = {
        title: `今日菜单 ${date.slice(5)}`,
        line1: '早：' + names('breakfast'),
        line2: '午：' + names('lunch'),
        line3: '晚：' + names('dinner')
      };
      /* v3.123 WIDGET-01：追加临期/过期数量 + 剩菜份数（由 kitchen-v4 提供，未加载时自动跳过） */
      try{ if(window.MenuInventory && typeof window.MenuInventory.widgetPayloadExtra === 'function') Object.assign(payload, window.MenuInventory.widgetPayloadExtra()); }catch(e){ reportMenuError('menu-v3114', e); }
      AndroidBridge.updateWidget(JSON.stringify(payload));
    }catch(e){ reportMenuError('menu-v3114', e); }
  }
  function enhanceCook(){
    if(window.__mmCookTimerHooked) return;
    const orig = window.cookRenderStep;
    if(typeof orig === 'function'){
      window.cookRenderStep = function(){
        const r = orig.apply(this, arguments);
        try{
          if(typeof cookState !== 'undefined' && cookState && cookState.steps && cookState.steps[cookState.stepIndex]){
            const text = String(cookState.steps[cookState.stepIndex].text || '');
            const mh = text.match(/(\d+(?:\.\d+)?)\s*(?:小时|h)/i);
            const mm = text.match(/(\d+(?:\.\d+)?)\s*(?:分钟|分|min)/i);
            let sec = 0;
            if(mh) sec = Math.round(parseFloat(mh[1]) * 3600);
            else if(mm) sec = Math.round(parseFloat(mm[1]) * 60);
            if(sec > 0 && sec <= 7200 && typeof cookResetTimer === 'function') cookResetTimer(sec);
          }
        }catch(e){ reportMenuError('menu-v3114', e); }
        return r;
      };
    }
    window.__mmCookTimerHooked = true;
  }

  /* ================= refresh & init ================= */
  function refreshAll(){
    ensure();
    renderCustom();
    renderRecurring();
    renderShopSpend();
    renderReminders();
    syncRemindersIfChanged();
    renderMonthly();
    renderBanqPicker();
    renderSavedBanquets();
    renderShopSpend();
    syncWidget();
  }
  window.mm3114Refresh = refreshAll;
  window.mm3114Api = {
    renderMonthly, monthData, buildRecipesHtml, buildWeekHtml, buildShopHtml,
    syncReminders, syncRemindersIfChanged, scheduleReminderData, buildBanquetTimeline,
    parseRecipeText, normalizeImportedDish, addCustomShopItem, currentMonth
  };

  function init(){
    ensure();
    injectSmartWeek();
    injectShopPlus();
    injectReminderCard();
    injectFamilyShare();
    injectBanquet();
    injectMonthly();
    injectRecipeImport();
    injectExportPrint();
    enhanceCook();
    refreshAll();
    syncReminders();
    const m = qs('#monthPick');
    if(m && !m.value) m.value = currentMonth();
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else setTimeout(init, 0);
})();
