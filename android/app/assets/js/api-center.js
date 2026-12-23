/* Menu App 3.114: unified API management center + Open Food Facts nutrition lookup.
   Real requests only; planned/unconfigured services are explicitly labelled. */
(function(){
  const $ = s=>document.querySelector(s);
  const escHtml = s=>String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  /* 同一 URL 可能被连续点击并发请求：每个请求独立排队，超时只清理自己，避免互相覆盖/误删 */
  const externalWaiters = new Map(); // url -> [handler, ...]
  window.onNativeExternalJson = function(url, ok, body){
    const q = externalWaiters.get(url);
    if(!q || !q.length) return;
    const w = q.shift();
    if(!q.length) externalWaiters.delete(url);
    if(w) w(ok === '1', body);
  };
  function externalFetchJson(url, timeoutMs){
    return new Promise((resolve, reject)=>{
      const timeout = timeoutMs || 13000;
      if(window.AndroidBridge && AndroidBridge.fetchExternalJson){
        let done = false;
        let handler = null;
        const removeSelf = ()=>{
          const q = externalWaiters.get(url); if(!q) return;
          const i = q.indexOf(handler); if(i >= 0) q.splice(i, 1);
          if(!q.length) externalWaiters.delete(url);
        };
        const timer = setTimeout(()=>{ if(!done){ done=true; removeSelf(); reject(new Error('请求超时')); } }, timeout);
        handler = (ok, body)=>{
          if(done) return; done = true; clearTimeout(timer);
          if(!ok) return reject(new Error(String(body || '网络失败').slice(0,120)));
          try{ resolve(JSON.parse(body)); }catch(e){ reject(new Error('返回数据不是有效 JSON')); }
        };
        if(!externalWaiters.has(url)) externalWaiters.set(url, []);
        externalWaiters.get(url).push(handler);
        try{ AndroidBridge.fetchExternalJson(url); }catch(e){ if(!done){ done=true; clearTimeout(timer); removeSelf(); reject(e); } }
        return;
      }
      const ctrl = new AbortController();
      const t = setTimeout(()=>{ try{ ctrl.abort(); }catch(e){} reject(new Error('请求超时')); }, timeout);
      fetch(url, { signal:ctrl.signal, cache:'no-store' })
        .then(r=>{ if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(j=>{ clearTimeout(t); resolve(j); })
        .catch(e=>{ clearTimeout(t); reject(e); });
    });
  }
  function apiEnabled(id){ return !(appCfg.apiEnabled && appCfg.apiEnabled[id] === false); }
  function apiStats(id){ return (appCfg.apiStats && appCfg.apiStats[id]) || { ok:0, fail:0, lastAt:0, lastError:'' }; }
  function apiLogs(){ return Array.isArray(appCfg.apiLogs) ? appCfg.apiLogs : []; }
  function redactSensitive(v){
    return String(v == null ? '' : v)
      .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
      .replace(/(token|password|passwd|secret)=[^&\s]+/gi, '$1=[REDACTED]')
      .replace(/("?(?:token|password|passwd|secret)"?\s*[:=]\s*)"[^"]*"/gi, '$1"[REDACTED]"');
  }
  function apiRecord(id, ok, message){
    try{
      const stats = Object.assign({ ok:0, fail:0, lastAt:0, lastError:'' }, (appCfg.apiStats && appCfg.apiStats[id]) || {});
      if(ok){ stats.ok++; stats.lastError=''; } else { stats.fail++; stats.lastError=redactSensitive(message||'失败').slice(0,160); }
      stats.lastAt = Date.now();
      appCfg.apiStats = Object.assign({}, appCfg.apiStats || {}, { [id]: stats });
      const logs = apiLogs().slice(-49);
      logs.push({ at:Date.now(), id, ok:!!ok, message:redactSensitive(message||'').slice(0,160) });
      appCfg.apiLogs = logs;
      saveCfg();
      if($('#apiCenterList') && $('#settingsApiPane')?.classList.contains('on')) renderApiCenter();
    }catch(e){}
  }
  window.apiEnabled = apiEnabled;
  window.apiRecord = apiRecord;

  /* ---------------- API management center ---------------- */
  const SERVICES = [
    { id:'update', name:'软件更新', type:'GitHub Release API', group:'软件更新', test:'检查更新',
      configured:()=>true,
      status:()=>{ const s=apiStats('update'); return s.lastAt ? ((s.ok?'最近检查成功':'最近检查失败') + ' · ' + new Date(s.lastAt).toLocaleString('zh-CN',{hour12:false})) : '可手动检查'; },
      action:()=>{ if(typeof checkAppUpdate === 'function') checkAppUpdate(); } },
    { id:'webdav', name:'WebDAV 云端备份', type:'自建/第三方 WebDAV', group:'云端备份',
      configured:()=>!!(appCfg.webdavUrl && appCfg.webdavUser),
      status:()=>appCfg.webdavUrl ? ('地址已配置 · ' + (appCfg.syncLastAt ? '上次同步 ' + new Date(appCfg.syncLastAt).toLocaleString('zh-CN',{hour12:false}) : '尚未同步')) : '未配置',
      action:()=>{ if(typeof openSettings === 'function') openSettings('data'); } },
    { id:'lan', name:'局域网设备迁移', type:'本机 HTTP + 配对 Token', group:'局域网通信',
      configured:()=>!!(window.AndroidBridge && AndroidBridge.startLanSync),
      status:()=>window.AndroidBridge && AndroidBridge.startLanSync ? '可启动（需同一 Wi-Fi）' : '当前环境不支持',
      action:()=>{ const b=[...document.querySelectorAll('[data-view="tools"]')][0]; if(b) b.click(); } },
    { id:'p2p', name:'P2P / Torrent 下载', type:'libtorrent4j 原生引擎', group:'P2P 下载',
      configured:()=>!!(window.AndroidBridge && AndroidBridge.startP2PMagnet),
      status:()=>window.AndroidBridge && AndroidBridge.startP2PMagnet ? '引擎入口可用（仅限授权内容）' : '当前环境不支持',
      action:()=>{ const b=[...document.querySelectorAll('[data-view="tools"]')][0]; if(b) b.click(); } },
    { id:'nutrition', name:'食材营养查询', type:'Open Food Facts', group:'营养数据',
      configured:()=>true, test:'测试查询',
      status:()=>apiEnabled('nutrition') ? '可查询（公开 API，无需密钥）' : '已停用',
      action:()=>{ if(apiEnabled('nutrition')){ const q=$('#nutritionQuery'); if(q){ q.value='燕麦'; q.scrollIntoView({block:'center'}); } if(typeof window.nutritionSearch === 'function') window.nutritionSearch('燕麦'); } } },
    { id:'recipe', name:'菜谱数据库', type:'外部菜谱 API（计划）', group:'菜谱数据',
      configured:()=>false, status:()=>'计划中：本版未接入，不显示假数据' },
    { id:'ai', name:'AI 菜谱助手', type:'用户密钥或服务端代理', group:'AI 助手',
      configured:()=>false, status:()=>'未配置：不发送日记/私人数据，未接入前不显示生成结果' },
    { id:'baidu', name:'百度网盘', type:'官方开放平台 OAuth', group:'云端备份',
      configured:()=>false, status:()=>'未接入：缺少 AppKey/Secret 与审核授权' }
  ];
  function renderApiCenter(){
    const box = $('#apiCenterList'); if(!box) return;
    box.innerHTML = SERVICES.map(s=>{
      const enabled = s.id==='recipe' || s.id==='ai' || s.id==='baidu' ? false : apiEnabled(s.id);
      const st = apiStats(s.id);
      const configured = s.configured();
      const badge = !configured ? '未配置/未接入' : enabled ? '已启用' : '已停用';
      return `<div class="body-row" style="align-items:flex-start;flex-wrap:wrap;gap:6px">
        <div style="min-width:150px;flex:1">
          <b>${escHtml(s.name)}</b>
          <span class="memo-meta">${escHtml(s.type)} · ${escHtml(s.group)}</span>
          <div class="memo-meta">${escHtml(s.status())}</div>
          <div class="memo-meta">成功 ${st.ok} · 失败 ${st.fail}${st.lastError ? ' · ' + escHtml(st.lastError) : ''}</div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          ${s.id==='recipe'||s.id==='ai'||s.id==='baidu' ? '' : `<label style="display:flex;gap:4px;align-items:center;font-size:12px;color:var(--muted)"><input type="checkbox" data-api-toggle="${s.id}" ${enabled?'checked':''} style="width:auto">启用</label>`}
          <span class="tag">${badge}</span>
          ${s.action ? `<button class="btn sm" data-api-action="${s.id}" type="button">${escHtml(s.test || '打开')}</button>` : ''}
        </div>
      </div>`;
    }).join('');
    box.querySelectorAll('[data-api-toggle]').forEach(cb=>{
      cb.onchange = ()=>{
        appCfg.apiEnabled = Object.assign({}, appCfg.apiEnabled || {}, { [cb.dataset.apiToggle]: !!cb.checked });
        saveCfg(); renderApiCenter();
      };
    });
    box.querySelectorAll('[data-api-action]').forEach(btn=>{
      btn.onclick = ()=>{ const s = SERVICES.find(x=>x.id===btn.dataset.apiAction); if(s && s.action) try{ s.action(); }catch(e){ toast('操作失败：' + (e.message||e)); } };
    });
    const logs = apiLogs().slice().reverse().slice(0,20);
    const logEl = $('#apiCenterLogs');
    if(logEl) logEl.innerHTML = logs.length ? logs.map(l=>`<div class="memo-meta">${new Date(l.at).toLocaleString('zh-CN',{hour12:false})} · ${escHtml(l.id)} · ${l.ok?'成功':'失败'} · ${escHtml(l.message)}</div>`).join('') : '<span class="hint">暂无 API 调用记录</span>';
  }
  window.renderApiCenter = renderApiCenter;
  const apiRefresh = $('#apiCenterRefresh');
  if(apiRefresh) apiRefresh.onclick = renderApiCenter;
  const apiClear = $('#apiCenterClearLogs');
  if(apiClear) apiClear.onclick = ()=>{ appCfg.apiLogs = []; saveCfg(); renderApiCenter(); toast('API 日志已清空'); };

  /* ---------------- nutrition (Open Food Facts) ---------------- */
  function ensureNutrition(){
    if(!Array.isArray(state.nutritionLibrary)) state.nutritionLibrary = [];
    state.nutritionLibrary = state.nutritionLibrary
      .filter(x=>x && typeof x === 'object')
      .map(x=>{
        if(!x.per100 || typeof x.per100 !== 'object') x.per100 = { kcal:0, protein:0, fat:0, carbs:0, fiber:0, sodiumMg:0 };
        return x;
      })
      .slice(-300);
  }
  function num(v){ const n = Number(v); return Number.isFinite(n) ? n : 0; }
  function per100FromProduct(p){
    const n = (p && p.nutriments) || {};
    let kcal = num(n['energy-kcal_100g']);
    if(!kcal) kcal = num(n['energy-kj_100g']) / 4.184;
    /* 部分商品只填了 energy_100g（Open Food Facts 约定单位为 kJ） */
    if(!kcal) kcal = num(n['energy_100g']) / 4.184;
    /* 部分商品只填 salt_100g：钠(g) ≈ 盐(g) / 2.5 */
    let sodium = num(n.sodium_100g);
    if(!sodium) sodium = num(n.salt_100g) / 2.5;
    return {
      kcal: Math.round(kcal),
      protein: Math.round(num(n.proteins_100g) * 10) / 10,
      fat: Math.round(num(n.fat_100g) * 10) / 10,
      carbs: Math.round(num(n.carbohydrates_100g) * 10) / 10,
      fiber: Math.round(num(n.fiber_100g) * 10) / 10,
      sodiumMg: Math.round(sodium * 1000)
    };
  }
  /* v3.147 饮品营养换算：优先读取 Open Food Facts 的每 100ml 字段（*_100ml），缺失时回退每 100g 字段；
     新增糖（sugars）字段用于饮品摄入统计。返回 { per100, basis }，basis 标明数据来自 100ml 还是 100g。 */
  function drinkPer100FromProduct(p){
    const n = (p && p.nutriments) || {};
    const hasVal = k=> n[k] !== undefined && n[k] !== null && n[k] !== '' && Number.isFinite(Number(n[k]));
    const pick = base=>{
      if(hasVal(base + '_100ml')) return Number(n[base + '_100ml']);
      if(hasVal(base + '_100g')) return Number(n[base + '_100g']);
      return 0;
    };
    const has100ml = ['energy-kcal_100ml','energy-kj_100ml','energy_100ml','proteins_100ml','fat_100ml','carbohydrates_100ml','sugars_100ml','sodium_100ml','salt_100ml'].some(hasVal);
    let kcal = pick('energy-kcal');
    if(!kcal) kcal = pick('energy-kj') / 4.184;
    if(!kcal) kcal = pick('energy') / 4.184;
    let sodium = pick('sodium');
    if(!sodium) sodium = pick('salt') / 2.5;
    const per100 = {
      kcal: Math.round(kcal),
      protein: Math.round(pick('proteins') * 10) / 10,
      fat: Math.round(pick('fat') * 10) / 10,
      carbs: Math.round(pick('carbohydrates') * 10) / 10,
      sugar: Math.round(pick('sugars') * 10) / 10,
      sodiumMg: Math.round(sodium * 1000)
    };
    return { per100, basis: has100ml ? '100ml' : '100g' };
  }
  function drinkImageUrl(p){
    const raw = String((p && (p.image_front_small_url || p.image_front_url || p.image_small_url || p.image_url)) || '').trim();
    return /^https?:\/\/[^\s]+$/i.test(raw) ? raw.slice(0, 500) : '';
  }
  function mapDrinkProduct(p){
    p = p || {};
    const name = String(p.product_name_zh || p.product_name || '').trim();
    const nut = drinkPer100FromProduct(p);
    let code = String(p.code || '').replace(/\D/g, '');
    if(code.length === 12) code = '0' + code;
    return {
      code: /^\d{8,14}$/.test(code) ? code : '',
      name: name.slice(0, 60),
      brand: String(p.brands || '').trim().slice(0, 60),
      quantity: String(p.quantity || '').trim().slice(0, 40),
      per100: nut.per100,
      per100Basis: nut.basis,
      imageUrl: drinkImageUrl(p),
      source: 'openfoodfacts'
    };
  }
  /* Open Food Facts 查询结果缓存（localStorage，7 天有效，最多 40 条）：减少重复的外部请求与超时 */
  const OFF_CACHE_KEY = 'menu-off-cache-v1';
  const OFF_CACHE_TTL = 7 * 24 * 3600 * 1000;
  const OFF_CACHE_MAX = 40;
  function offCacheGet(url){
    try{
      const raw = localStorage.getItem(OFF_CACHE_KEY);
      if(!raw) return null;
      const obj = JSON.parse(raw) || {};
      const hit = obj[url];
      if(!hit || !hit.at || Date.now() - hit.at > OFF_CACHE_TTL || !hit.data) return null;
      return hit.data;
    }catch(e){ return null; }
  }
  function offCacheSet(url, data){
    try{
      const raw = localStorage.getItem(OFF_CACHE_KEY);
      let obj = raw ? (JSON.parse(raw) || {}) : {};
      obj[url] = { at:Date.now(), data };
      const keys = Object.keys(obj);
      if(keys.length > OFF_CACHE_MAX){
        keys.sort((a, b)=>(obj[a].at || 0) - (obj[b].at || 0));
        keys.slice(0, keys.length - OFF_CACHE_MAX).forEach(k=>{ delete obj[k]; });
      }
      localStorage.setItem(OFF_CACHE_KEY, JSON.stringify(obj));
    }catch(e){}
  }
  let nutritionCandidates = [];
  function renderNutritionResults(){
    const box = $('#nutritionResults'); if(!box) return;
    if(!nutritionCandidates.length){ box.innerHTML = '<span class="hint">输入食材名称或条码后查询；无结果时可手动录入。</span>'; return; }
    box.innerHTML = nutritionCandidates.map((p,i)=>{
      const nut = p.per100 || per100FromProduct(p.raw || p);
      return `<div class="body-row" style="align-items:flex-start;gap:8px">
        <div style="flex:1;min-width:0">
          <b>${escHtml(p.name || '未命名')}</b> <span class="memo-meta">${escHtml(p.brand || '')} ${p.code ? '· ' + escHtml(p.code) : ''}</span>
          <div class="memo-meta">每100g：${nut.kcal} kcal · 蛋白 ${nut.protein}g · 脂肪 ${nut.fat}g · 碳水 ${nut.carbs}g · 钠 ${nut.sodiumMg}mg</div>
        </div>
        <button class="btn sm" data-nut-add="${i}" type="button">保存到食材库</button>
      </div>`;
    }).join('');
    box.querySelectorAll('[data-nut-add]').forEach(btn=>btn.onclick = ()=>{
      const i = Number(btn.dataset.nutAdd); const p = nutritionCandidates[i]; if(!p) return;
      ensureNutrition();
      const nut = p.per100 || per100FromProduct(p.raw || p);
      const item = { id:'nut_' + Date.now().toString(36) + Math.random().toString(36).slice(2,6), name:p.name || '未命名食材', brand:p.brand || '', code:p.code || '', per100:nut, source:'openfoodfacts', updatedAt:Date.now() };
      const idx = state.nutritionLibrary.findIndex(x=>(item.code && x.code===item.code) || x.name===item.name);
      if(idx >= 0) state.nutritionLibrary[idx] = item; else state.nutritionLibrary.push(item);
      state.nutritionLibrary = state.nutritionLibrary.slice(-300);
      save('nutrition'); renderNutritionLibrary(); toast('已保存到本地食材营养库');
    });
  }
  function renderNutritionLibrary(){
    ensureNutrition();
    const box = $('#nutritionLibrary'); if(!box) return;
    const count = $('#nutritionLibCount'); if(count) count.textContent = state.nutritionLibrary.length + ' 条';
    if(!state.nutritionLibrary.length){ box.innerHTML = '<span class="hint">还没有本地食材；查询后点「保存到食材库」或手动录入。</span>'; }
    else box.innerHTML = state.nutritionLibrary.slice().reverse().map(x=>{
      const p = x.per100 || {};
      return `<div class="body-row">
      <div style="flex:1;min-width:0"><b>${escHtml(x.name)}</b> <span class="memo-meta">${escHtml(x.brand||'')}</span>
      <div class="memo-meta">每100g：${num(p.kcal)} kcal · 蛋白 ${num(p.protein)}g · 脂肪 ${num(p.fat)}g · 碳水 ${num(p.carbs)}g · 钠 ${num(p.sodiumMg)}mg</div></div>
      <button class="mini" data-nut-del="${escHtml(x.id)}" type="button">删除</button>
    </div>`;
    }).join('');
    box.querySelectorAll('[data-nut-del]').forEach(btn=>btn.onclick=()=>{
      ensureNutrition(); state.nutritionLibrary = state.nutritionLibrary.filter(x=>x.id!==btn.dataset.nutDel); save('nutrition'); renderNutritionLibrary(); renderNutritionDishSelect();
    });
    renderNutritionDishSelect();
  }
  function renderNutritionDishSelect(){
    const sel = $('#nutritionDish'); if(!sel) return;
    const cur = sel.value;
    const dishes = Array.isArray(state.dishes) ? state.dishes : [];
    sel.innerHTML = '<option value="">选择菜品估算</option>' + dishes.map(d=>`<option value="${escHtml(d.id)}">${escHtml(d.name || '未命名')}</option>`).join('');
    if(cur && dishes.some(d=>d.id===cur)) sel.value = cur;
  }
  function mapProduct(p){
    return { name:String(p.product_name || p.product_name_zh || '').trim() || '未命名', brand:String(p.brands || '').trim(), code:String(p.code || '').trim(), per100:per100FromProduct(p), raw:p };
  }
  async function nutritionSearch(term){
    term = String(term || '').trim();
    if(!term){ toast('请输入食材名称'); return; }
    if(!apiEnabled('nutrition')){ toast('食材营养 API 已停用，可在 API 管理中心启用'); return; }
    const box = $('#nutritionResults'); if(box) box.innerHTML = '<span class="hint">正在查询 Open Food Facts…</span>';
    try{
      const url = 'https://world.openfoodfacts.org/cgi/search.pl?search_terms=' + encodeURIComponent(term) + '&search_simple=1&action=process&json=1&page_size=8&fields=code,product_name,product_name_zh,brands,nutriments';
      let data = offCacheGet(url), fromCache = !!data;
      if(!data){
        /* 原生端连接 9s + 读取 12s，JS 超时放宽到 25s，避免原生还在重试 JS 已提前判超时 */
        data = await externalFetchJson(url, 25000);
        offCacheSet(url, data);
      }
      const products = Array.isArray(data.products) ? data.products : [];
      nutritionCandidates = products.map(mapProduct).filter(p=>p.name && p.name !== '未命名');
      apiRecord('nutrition', true, '搜索：' + term + '（' + nutritionCandidates.length + ' 条' + (fromCache ? '，缓存' : '') + '）');
      renderNutritionResults();
      if(!nutritionCandidates.length) toast('未找到结果，可尝试换关键词或手动录入');
    }catch(e){
      apiRecord('nutrition', false, e.message || '查询失败');
      if(box) box.innerHTML = '<span class="hint">查询失败：' + escHtml(e.message || e) + '。可重试或手动录入。</span>';
      toast('营养查询失败：' + (e.message || e));
    }
  }
  window.nutritionSearch = nutritionSearch;
  /* v3.146 饮品库条码查询：复用 Open Food Facts 查询、7 天缓存与调用记录；返回结构化结果供饮品库预填，
     未收录返回 null，停用或网络失败抛出带原因的错误由调用方提示并回退手动填写。12 位 UPC-A 补 0 转 EAN-13。 */
  async function lookupBarcodeProduct(code){
    code = String(code || '').replace(/\D/g, '');
    if(code.length === 12) code = '0' + code;
    if(!/^\d{8,14}$/.test(code)) throw new Error('请输入 8-14 位条形码');
    if(!apiEnabled('nutrition')) throw new Error('食材营养 API 已停用，可在 API 管理中心启用');
    const url = 'https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(code) + '.json?fields=code,product_name,product_name_zh,brands,nutriments,quantity,image_front_small_url,image_front_url,image_small_url,image_url';
    let data = offCacheGet(url), fromCache = !!data;
    if(!data){
      data = await externalFetchJson(url, 25000);
      if(data && Number(data.status) === 1 && data.product) offCacheSet(url, data);
    }
    if(!data || Number(data.status) !== 1 || !data.product){
      apiRecord('nutrition', true, '条码未收录：' + code);
      return null;
    }
    const p = data.product || {};
    const mapped = mapDrinkProduct(p);
    const name = mapped.name || '未命名饮品';
    apiRecord('nutrition', true, '饮品条码：' + code + (fromCache ? '（缓存）' : ''));
    return {
      code,
      name: name.slice(0, 60),
      brand: mapped.brand,
      quantity: mapped.quantity,
      per100: mapped.per100,
      per100Basis: mapped.per100Basis,
      imageUrl: mapped.imageUrl
    };
  }
  window.lookupBarcodeProduct = lookupBarcodeProduct;
  /* v3.147 按名称搜索成品饮料（Open Food Facts）：返回与条码查询同结构的候选列表；失败抛出带原因的异常。 */
  async function searchDrinkProducts(term){
    term = String(term || '').trim();
    if(!term) throw new Error('请输入饮品名称');
    if(!apiEnabled('nutrition')) throw new Error('食材营养 API 已停用，可在 API 管理中心启用');
    const url = 'https://world.openfoodfacts.org/cgi/search.pl?search_terms=' + encodeURIComponent(term) + '&search_simple=1&action=process&json=1&page_size=12&fields=code,product_name,product_name_zh,brands,nutriments,quantity,image_front_small_url,image_front_url';
    let data = offCacheGet(url), fromCache = !!data;
    if(!data){
      data = await externalFetchJson(url, 25000);
      if(data) offCacheSet(url, data);
    }
    const products = (Array.isArray(data && data.products) ? data.products : []).map(mapDrinkProduct).filter(x=>x.name);
    apiRecord('nutrition', true, '饮品搜索：' + term + '（' + products.length + ' 条' + (fromCache ? '，缓存' : '') + '）');
    return products;
  }
  window.searchDrinkProducts = searchDrinkProducts;
  async function nutritionBarcode(code){
    code = String(code || '').trim();
    if(!/^\d{6,14}$/.test(code)){ toast('请输入 6-14 位条码'); return; }
    if(!apiEnabled('nutrition')){ toast('食材营养 API 已停用'); return; }
    const box = $('#nutritionResults'); if(box) box.innerHTML = '<span class="hint">正在查询条码…</span>';
    try{
      const url = 'https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(code) + '.json?fields=code,product_name,product_name_zh,brands,nutriments';
      let data = offCacheGet(url);
      if(!data){
        data = await externalFetchJson(url, 25000);
        if(data && Number(data.status) === 1 && data.product) offCacheSet(url, data);
      }
      if(!data || Number(data.status) !== 1 || !data.product) throw new Error('未找到该条码');
      nutritionCandidates = [mapProduct(data.product)];
      apiRecord('nutrition', true, '条码：' + code);
      renderNutritionResults();
    }catch(e){
      apiRecord('nutrition', false, e.message || '条码查询失败');
      if(box) box.innerHTML = '<span class="hint">条码查询失败：' + escHtml(e.message || e) + '。可改用手动录入。</span>';
    }
  }
  function openNutritionManual(){
    openModal(`<h3>手动录入食材营养</h3>
      <label>食材名称<input type="text" id="nutmName" maxlength="60" placeholder="如 燕麦片"></label>
      <label>品牌（可选）<input type="text" id="nutmBrand" maxlength="60"></label>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <label style="flex:1;min-width:100px">热量 kcal/100g<input type="number" id="nutmKcal" min="0" max="9000"></label>
        <label style="flex:1;min-width:100px">蛋白质 g<input type="number" id="nutmProtein" min="0" max="100" step="0.1"></label>
        <label style="flex:1;min-width:100px">脂肪 g<input type="number" id="nutmFat" min="0" max="100" step="0.1"></label>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <label style="flex:1;min-width:100px">碳水 g<input type="number" id="nutmCarbs" min="0" max="100" step="0.1"></label>
        <label style="flex:1;min-width:100px">膳食纤维 g<input type="number" id="nutmFiber" min="0" max="100" step="0.1"></label>
        <label style="flex:1;min-width:100px">钠 mg<input type="number" id="nutmSodium" min="0" max="200000"></label>
      </div>
      <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="nutmSave" type="button">保存到食材库</button></div>`);
    $('#nutmSave').onclick = ()=>{
      const name = $('#nutmName').value.trim(); if(!name){ toast('请输入食材名称'); return; }
      const clampNum = (v, max)=>{ const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0; };
      ensureNutrition();
      state.nutritionLibrary.push({ id:'nut_' + Date.now().toString(36) + Math.random().toString(36).slice(2,6), name, brand:$('#nutmBrand').value.trim(), code:'', per100:{ kcal:Math.round(clampNum($('#nutmKcal').value, 900)), protein:clampNum($('#nutmProtein').value, 100), fat:clampNum($('#nutmFat').value, 100), carbs:clampNum($('#nutmCarbs').value, 100), fiber:clampNum($('#nutmFiber').value, 100), sodiumMg:clampNum($('#nutmSodium').value, 200000) }, source:'manual', updatedAt:Date.now() });
      state.nutritionLibrary = state.nutritionLibrary.slice(-300); save('nutrition'); closeModal(); renderNutritionLibrary(); toast('已保存到本地食材营养库');
    };
  }
  /* 份量解析：只把明确重量单位换算成克；个/只/杯/把等按常见份量估算；适量/几滴不参与估算并提示 */
  const COUNT_GRAMS = { '个':150, '只':150, '根':80, '条':150, '瓣':5, '片':15, '块':30, '棵':200, '颗':10, '枚':50, '把':100, '小把':50, '杯':200, '碗':250, '勺':15, '大勺':15, '小勺':5, '汤匙':15, '茶匙':5, '滴':0.05 };
  const NAME_UNIT_GRAMS = [
    [/蛋/, 50], [/蒜/, 5], [/姜/, 20], [/辣椒|小米辣/, 8],
    [/馒头|包子|饼/, 100], [/番茄|西红柿/, 160], [/土豆/, 200],
    [/洋葱/, 180], [/青椒|彩椒/, 120], [/黄瓜/, 200], [/茄子/, 250],
    [/苹果|梨|橙|橘/, 180], [/香蕉/, 120]
  ];
  function countUnitGrams(name, unit){
    if(unit === '个' || unit === '只'){
      for(const [re, g] of NAME_UNIT_GRAMS){ if(re instanceof RegExp && re.test(String(name || ''))) return g; }
    }
    return COUNT_GRAMS[unit] || 100;
  }
  function parseIngredientGrams(ing){
    const amt = [ing && ing.amount, ing && ing.unit].filter(Boolean).join(' ').trim();
    if(!amt) return { grams:null, reason:'未写份量' };
    if(/适量|少许|少量|若干|随意|几滴|数滴/.test(amt)) return { grams:null, reason:'适量/模糊份量' };
    const m = String(amt).match(/(\d+(?:\.\d+)?)\s*(kg|千克|公斤|g|克|斤|两|ml|毫升|小把|小勺|大勺|汤匙|茶匙|个|只|根|条|瓣|片|块|棵|颗|枚|把|杯|碗|勺|滴)?/i);
    if(!m) return { grams:null, reason:'无法识别份量' };
    const n = Number(m[1]) || 0;
    const u = String(m[2] || '').toLowerCase();
    if(!u){
      return /^\d+(?:\.\d+)?$/.test(amt) ? { grams:n } : { grams:null, reason:'单位不明' };
    }
    if(u === 'kg' || u === '千克' || u === '公斤') return { grams:n * 1000 };
    if(u === '斤') return { grams:n * 500 };
    if(u === '两') return { grams:n * 50 };
    if(u === 'ml' || u === '毫升') return { grams:n };
    if(COUNT_GRAMS[u] != null){
      return { grams:Math.round(n * countUnitGrams(ing && ing.name, u) * 10) / 10, estimated:true, unit:u };
    }
    return { grams:n };
  }
  /* 食材名匹配本地营养库：精确同名最优先；其次「食材包含库名」按库名更长、多余字符更少优先；再其次「库名包含食材」 */
  function bestNutritionMatch(iname){
    const norm = s=>String(s||'').toLowerCase().replace(/\s+/g,'');
    const b = norm(iname); if(!b) return null;
    let best = null, bestScore = 0;
    for(const x of state.nutritionLibrary){
      const a = norm(x && x.name); if(!a) continue;
      let score = 0;
      if(a === b) score = 100000;
      else if(b.includes(a)){
        /* 库名出现在食材名里：词根越界越少越好；处于词尾（花生|油）比词头（鸡|蛋清）更可信 */
        score = 2000 + a.length * 100 - (b.length - a.length);
        if(b.endsWith(a)) score += 1500;
        else if(b.startsWith(a)) score += 800;
      }else if(a.includes(b)){
        score = 500 + b.length * 100 - (a.length - b.length);
        if(a.endsWith(b)) score += 200;
      }
      if(score > bestScore){ bestScore = score; best = x; }
    }
    return best;
  }
  window.__menuNutritionTest = { parseIngredientGrams, countUnitGrams, ensureNutrition, per100FromProduct, bestNutritionMatch };
  function estimateDish(){
    ensureNutrition();
    const dishId = $('#nutritionDish') && $('#nutritionDish').value;
    const dish = (state.dishes || []).find(d=>d.id===dishId);
    const out = $('#nutritionEstimateResult');
    if(!dish){ toast('请先选择菜品'); return; }
    const servings = Math.max(1, Math.min(20, Number($('#nutritionServings') && $('#nutritionServings').value) || 1));
    const ings = Array.isArray(dish.ingredients) ? dish.ingredients : [];
    const total = { kcal:0, protein:0, fat:0, carbs:0, fiber:0, sodiumMg:0 };
    let matched = 0; const unmatched = []; const uncounted = [];
    for(const ing of ings){
      const iname = String(ing && (ing.name || ing.ingredient) || '').trim();
      if(!iname) continue;
      const lib = bestNutritionMatch(iname);
      if(!lib){ unmatched.push(iname); continue; }
      const p = parseIngredientGrams(ing);
      if(p.grams == null){ uncounted.push(iname + '（' + p.reason + '）'); continue; }
      matched++;
      const p100 = lib.per100 || {};
      ['kcal','protein','fat','carbs','fiber','sodiumMg'].forEach(k=>{ total[k] += num(p100[k]) * p.grams / 100; });
    }
    const per = k=>Math.round(total[k] / servings * 10) / 10;
    if(out) out.innerHTML = `<b>估算结果（每份，共 ${servings} 份）</b>
      <div class="memo-meta">热量 ${Math.round(total.kcal/servings)} kcal · 蛋白质 ${per('protein')}g · 脂肪 ${per('fat')}g · 碳水 ${per('carbs')}g · 膳食纤维 ${per('fiber')}g · 钠 ${Math.round(total.sodiumMg/servings)}mg</div>
      <div class="memo-meta">已匹配 ${matched}/${ings.length} 种食材${unmatched.length ? '；未匹配：' + escHtml(unmatched.join('、')) : ''}${uncounted.length ? '；份量未计入：' + escHtml(uncounted.join('、')) : ''}。结果为估算值，仅供参考。</div>
      <div class="memo-meta">按「个/只/杯/把/勺」计量的食材已按常见份量折算，改成克数会更准确。</div>`;
    toast('营养估算完成');
  }
  const ns = $('#nutritionSearch'); if(ns) ns.onclick = ()=>nutritionSearch($('#nutritionQuery')?.value);
  const nq = $('#nutritionQuery'); if(nq) nq.onkeydown = e=>{ if(e.key==='Enter'){ e.preventDefault(); nutritionSearch(nq.value); } };
  const nb = $('#nutritionBarcodeSearch'); if(nb) nb.onclick = ()=>nutritionBarcode($('#nutritionBarcode')?.value);
  const nm = $('#nutritionManual'); if(nm) nm.onclick = openNutritionManual;
  const ne = $('#nutritionEstimate'); if(ne) ne.onclick = estimateDish;
  const nr = $('#nutritionRefresh'); if(nr) nr.onclick = ()=>{ renderNutritionLibrary(); renderNutritionResults(); };
  document.addEventListener('click', e=>{ if(e.target && e.target.id==='nutritionCard'){ renderNutritionLibrary(); } });
  ensureNutrition(); renderNutritionResults(); renderNutritionLibrary();
})();
