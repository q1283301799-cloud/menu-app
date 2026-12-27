/* Menu App 4.0 modules: scheduler, analytics, manual sync.
   Loaded after index.html main script. Uses existing global state/helpers. */
(function(){
  const $ = s=>document.querySelector(s);
  const $$ = s=>Array.from(document.querySelectorAll(s));
  const localDateStr = d=>{ const x = d instanceof Date ? d : new Date(d == null ? Date.now() : d); if(isNaN(x.getTime())) return ''; return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0'); };
  const today = ()=> (window.TimeUtil && TimeUtil.today) ? TimeUtil.today() : localDateStr();
  const safe = v=>String(v == null ? '' : v);
  const uidSafe = ()=> (typeof uid === 'function' ? uid() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2,7));

  function ensureState(){
    if(!Array.isArray(state.dietEvents)) state.dietEvents = [];
    if(!state.cookingSession) state.cookingSession = null;
  }

  /* ---------------- multi-dish scheduler ---------------- */


  let schedSelected = new Set();
  let schedTicker = null;
  function stepDuration(text){
    const s = String(text || '');
    const m = s.match(/(\d+(?:\.\d+)?)\s*(分钟|分|min)/i);
    if(m) return Math.min(3600, Math.max(10, Math.round(Number(m[1]) * 60)));
    const sec = s.match(/(\d+)\s*(秒|sec)/i);
    if(sec) return Math.min(3600, Math.max(5, Number(sec[1])));
    return 60;
  }
  function renderSchedPicker(){
    const box = $('#schedDishPick');
    if(!box) return;
    const dishes = state.dishes || [];
    if(schedSelected.size){
      const validIds = new Set(dishes.map(d=>d.id));
      Array.from(schedSelected).forEach(id=>{ if(!validIds.has(id)) schedSelected.delete(id); });
    }
    box.innerHTML = dishes.slice(0,80).map(d=>`<button type="button" class="mini ${schedSelected.has(d.id)?'on':''}" data-sched-dish="${esc(d.id)}" aria-pressed="${schedSelected.has(d.id)?'true':'false'}">${esc(d.name)}</button>`).join('') || '<span class="hint" style="margin:0">还没有菜品</span>';
    $$('#schedDishPick [data-sched-dish]').forEach(b=>b.onclick = ()=>{
      const id = b.dataset.schedDish;
      if(schedSelected.has(id)) schedSelected.delete(id);
      else{
        if(schedSelected.size >= 8){ toast('最多选择 8 道菜'); return; }
        schedSelected.add(id);
      }
      renderSchedPicker();
      syncSchedInfo();
    });
    syncSchedInfo();
  }
  function syncSchedInfo(){
    const info = $('#schedInfo'); if(!info) return;
    const n = schedSelected.size;
    info.textContent = n === 0 ? '未选择菜品（请选择 2–8 道菜）' : n === 1 ? '已选 1 道菜（至少再选 1 道）' : '已选 ' + n + ' 道菜，可点「生成调度」';
  }
  function buildSchedule(){
    if(schedSelected.size < 2){ toast('至少选择 2 道菜'); return; }
    const curSession = state.cookingSession;
    if(curSession && curSession.status !== 'done'){ toast('已有进行中的调度，请先打开「调度台」完成或取消'); openScheduler(); return; }
    const dishes = Array.from(schedSelected).map(id=>state.dishes.find(d=>d.id===id)).filter(Boolean);
    if(dishes.length < 2){ toast('有效菜品不足 2 道，请重新选择'); return; }
    // BUG-003: never create a zero-second schedule from dishes without usable steps.
    const prepared = dishes.map(d=>{
      const raw = (typeof parseCookSteps === 'function' ? parseCookSteps(d) : []);
      const steps = raw.map(x=>String((x && x.text) || x || '').trim()).filter(Boolean);
      return { dish:d, steps };
    });
    const missing = prepared.filter(x=>!x.steps.length);
    if(missing.length){
      toast('无法创建调度：' + missing.map(x=>x.dish.name || '未命名菜品').join('、') + ' 没有有效步骤');
      return;
    }
    const lanes = [0,0];
    const tasks = [];
    prepared.forEach(({dish:d, steps})=>{
      let prev = 0;
      steps.forEach((text, idx)=>{
        const duration = Math.max(1, Number(stepDuration(text)) || 60);
        let lane = lanes[0] <= lanes[1] ? 0 : 1;
        const start = Math.max(lanes[lane], prev);
        const end = start + duration;
        tasks.push({ id:uidSafe(), dishId:d.id, dishName:d.name, stepIndex:idx, text, duration, lane, offset:start, endOffset:end, status:'pending' });
        lanes[lane] = end;
        prev = end;
      });
    });
    const total = Math.max(0, ...lanes);
    if(!tasks.length || !Number.isFinite(total) || total <= 0){
      toast('没有可计算的烹饪步骤，无法创建调度'); return;
    }
    state.cookingSession = {
      id:uidSafe(), status:'planned', createdAt:Date.now(), startAt:0,
      tasks, totalSeconds:total, dishIds:dishes.map(d=>d.id)
    };
    save('cooking');
    openScheduler();
  }
  function schedElapsed(s, now){
    if(!s) return 0;
    if(s.status === 'running') return Math.max(0, Math.floor((now - s.startAt) / 1000));
    if(s.status === 'paused') return Math.max(0, Math.floor(((s.pausedAt || now) - s.startAt) / 1000));
    if(s.status === 'done') return Math.max(0, Number(s.totalSeconds) || 0);
    return 0;
  }
  function scheduleTaskState(t, now){
    const s = state.cookingSession;
    if(!s) return t.status || 'pending';
    if(s.status === 'planned') return 'pending';
    const elapsed = schedElapsed(s, now);
    if(elapsed >= t.endOffset) return 'done';
    if(elapsed >= t.offset) return 'running';
    return 'pending';
  }
  function renderSchedulerModal(){
    const s = state.cookingSession;
    const box = $('#schedTimeline');
    if(!s || !box) return;
    const now = Date.now();
    const elapsed = schedElapsed(s, now);
    const ordered = s.tasks.slice().sort((a, b)=>(a.offset - b.offset) || (a.lane - b.lane));
    box.innerHTML = ordered.map(t=>{
      const stateText = scheduleTaskState(t, now);
      const label = stateText === 'done' ? '完成' : stateText === 'running' ? (s.status === 'paused' ? '已暂停' : '进行中') : '等待';
      const remain = stateText === 'running' ? Math.max(0, t.endOffset - elapsed) : 0;
      return `<div class="body-row" style="${stateText==='running'?'border-radius:10px;padding-left:6px;background:var(--accent-soft)':stateText==='done'?'opacity:.62':''}">
        <span class="tag">${t.lane+1}号灶</span>
        <b>${esc(t.dishName)}</b>
        <span class="memo-meta">步骤 ${t.stepIndex+1} · ${Math.round(t.duration/60*10)/10} 分</span>
        <span class="sp"></span>
        <span class="memo-meta">${stateText==='running' ? (s.status === 'paused' ? '暂停 · 剩 ' + fmtSchedule(remain) : '剩 ' + fmtSchedule(remain)) : label}</span>
      </div>`;
    }).join('');
    const info = $('#schedTimelineInfo');
    if(info) info.textContent = s.status === 'running'
      ? '已进行 ' + fmtSchedule(elapsed) + ' / 预计 ' + fmtSchedule(s.totalSeconds)
      : s.status === 'paused' ? '已暂停 · 已进行 ' + fmtSchedule(elapsed) + ' / 预计 ' + fmtSchedule(s.totalSeconds)
      : s.status === 'done' ? '已完成（总时长 ' + fmtSchedule(s.totalSeconds) + '）'
      : '预计总时长 ' + fmtSchedule(s.totalSeconds) + '；点「开始」开始计时';
    const btn = $('#schedStartPause');
    if(btn){
      btn.textContent = s.status === 'running' ? '暂停' : s.status === 'paused' ? '继续' : s.status === 'done' ? '已完成' : '开始';
      btn.disabled = s.status === 'done';
    }
  }
  function fmtSchedule(sec){
    const s = Math.max(0, Math.round(Number(sec) || 0));
    return Math.floor(s/60) + ':' + String(s%60).padStart(2,'0');
  }
  function openScheduler(){
    const s = state.cookingSession;
    if(!s || typeof s !== 'object' || !Array.isArray(s.tasks) || !s.tasks.length){
      const n = schedSelected.size;
      openModal(`<h3>厨房调度台</h3>
        <div class="backup-info">当前还没有调度任务${n ? '（已选择 ' + n + ' 道菜）' : ''}。</div>
        <p class="hint" style="line-height:1.8;margin:10px 0">在「并行烹饪调度」里选择 2–8 道菜后点「生成调度」，这里会出现多灶并行时间轴、开始/暂停和取消控制。</p>
        <div class="actions">
          <button class="btn" id="schedEmptyClose" type="button">关闭</button>
          <button class="btn primary" id="schedEmptyPick" type="button">去选择菜品</button>
        </div>`);
      $('#schedEmptyClose').onclick = closeModal;
      $('#schedEmptyPick').onclick = ()=>{
        closeModal();
        const card = document.getElementById('schedCard');
        try{ if(card) card.scrollIntoView({ block:'center', behavior:'smooth' }); }catch(e){ reportMenuError('menu-modules', e); }
        const first = document.querySelector('#schedDishPick [data-sched-dish]');
        if(first) setTimeout(()=>{ try{ first.focus(); }catch(e){ reportMenuError('menu-modules', e); } }, 260);
        toast('请选择 2–8 道菜，再点「生成调度」');
      };
      return;
    }
    const running = s.status === 'running';
    openModal(`<h3>厨房调度台</h3>
      <div class="backup-info" id="schedTimelineInfo"></div>
      <div id="schedTimeline" class="body-history" style="max-height:48vh"></div>
      <div class="actions">
        <button class="btn danger" id="schedDiscard" type="button">取消调度</button>
        <button class="btn primary" id="schedStartPause" type="button">${running ? '暂停' : s.status === 'done' ? '已完成' : '开始'}</button>
      </div>`);
    $('#schedStartPause').onclick = ()=>{
      if(s.status === 'done') return;
      if(s.status === 'planned'){
        s.status = 'running'; s.startAt = Date.now();
        save('cooking'); startSchedTicker(); syncCookingAlarm(); renderSchedulerModal();
      }else if(s.status === 'running'){
        s.status = 'paused';
        s.pausedAt = Date.now();
        save('cooking'); stopSchedTicker(); syncCookingAlarm(); renderSchedulerModal();
      }else if(s.status === 'paused'){
        const paused = Date.now() - (s.pausedAt || Date.now());
        s.startAt += paused; s.pausedAt = 0; s.status = 'running';
        save('cooking'); startSchedTicker(); syncCookingAlarm(); renderSchedulerModal();
      }
    };
    $('#schedDiscard').onclick = async ()=>{
      const ok = await confirmDanger('取消调度', '会清除当前调度任务。', '取消调度');
      if(!ok) return;
      stopSchedTicker(); state.cookingSession = null; syncCookingAlarm(); save('cooking'); closeModal(); renderSchedPicker(); toast('已取消调度');
    };
    renderSchedulerModal();
    if(s.status === 'running'){ startSchedTicker(); syncCookingAlarm(); }
  }

  function syncCookingAlarm(){
    try{
      const s = state.cookingSession;
      if(window.AndroidBridge && AndroidBridge.setKeepScreenOn) AndroidBridge.setKeepScreenOn(!!s && s.status === 'running');
      if(!s || s.status !== 'running' || !window.AndroidBridge || !AndroidBridge.startCookingAlarm){
        if(window.AndroidBridge && AndroidBridge.stopCookingAlarm){ try{ AndroidBridge.stopCookingAlarm(); }catch(e){ reportMenuError('menu-modules', e); } }
        return;
      }
      AndroidBridge.startCookingAlarm(JSON.stringify({
        sessionId: s.id, startAt: s.startAt, totalSeconds: s.totalSeconds,
        tasks: (s.tasks||[]).map(t=>({dishName:t.dishName, endOffset:t.endOffset, text:t.text}))
      }));
    }catch(e){ reportMenuError('menu-modules', e); }
  }

  function startSchedTicker(){
    stopSchedTicker();
    schedTicker = setInterval(()=>{
      const s = state.cookingSession;
      if(!s || s.status !== 'running'){ stopSchedTicker(); return; }
      renderSchedulerModal();
      if(Date.now() - s.startAt >= s.totalSeconds * 1000){
        s.status = 'done'; s.finishedAt = new Date().toISOString(); save('cooking'); stopSchedTicker(); syncCookingAlarm();
        const doneAt = new Date();
        const date = today();
        if(!Array.isArray(state.cookHistory)) state.cookHistory = [];
        s.dishIds.forEach(id=>{
          const d = (state.dishes || []).find(x=>x.id===id);
          if(!d) return;
          d.cookCount = (Number(d.cookCount) || 0) + 1;
          d.lastCookedAt = date;
          state.cookHistory.push({ id:uidSafe(), dishId:d.id, dishName:d.name, date, at:doneAt.toISOString(), servings:2 });
          if(window.MenuDiary && typeof MenuDiary.createDiaryDraft === 'function'){ try{ MenuDiary.createDiaryDraft(d, s.id); }catch(e){ reportMenuError('menu-modules', e); } }
        });
        if(state.cookHistory.length > 300) state.cookHistory = state.cookHistory.slice(-300);
        save('history');
        renderSchedulerModal(); renderAnalytics(); toast('并行烹饪完成，已生成日记草稿');
      }
    }, 1000);
  }
  function stopSchedTicker(){ if(schedTicker){ clearInterval(schedTicker); schedTicker = null; } }
  window.mmResumeScheduler = function(){
    if(state.cookingSession && state.cookingSession.status === 'running'){ startSchedTicker(); syncCookingAlarm(); }
  };
  $('#schedGenerate') && ($('#schedGenerate').onclick = buildSchedule);
  $('#schedOpen') && ($('#schedOpen').onclick = openScheduler);
  $('#schedCancel') && ($('#schedCancel').onclick = ()=>{
    if(!state.cookingSession){ toast('没有进行中的调度'); return; }
    openScheduler();
  });

  /* ---------------- diet analytics ---------------- */
  function rangeStart(kind){
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if(kind === 'week') d.setDate(d.getDate() - 6);
    else if(kind === 'month') d.setDate(1);
    else if(kind === 'quarter') d.setMonth(d.getMonth() - 2, 1);
    else if(kind === 'year') d.setMonth(0, 1);
    else return null;
    return localDateStr(d);
  }
  function renderAnalytics(){
    const kind = ($('#analyticsRange') && $('#analyticsRange').value) || 'month';
    const start = rangeStart(kind);
    const cooks = (state.cookHistory || []).filter(c=>!start || String(c.date) >= start);
    const summary = $('#analyticsSummary');
    if(summary){
      const rated = (state.dishes || []).filter(d=>(Number(d.rating) || 0) > 0);
      const avgTaste = rated.length ? (rated.reduce((s,d)=>s+(Number(d.rating)||0),0) / rated.length).toFixed(1) : '--';
      const expiring = (state.pantry || []).filter(p=>p.expiry && p.expiry >= today() && p.expiry <= localDateStr(Date.now()+3*86400000)).length;
      const events = (state.dietEvents || []).filter(e=>!start || localDateStr(e.timestamp) >= start);
      const purchaseCost = events.filter(e=>e.type==='purchase').reduce((s,e)=>s+(Number(e.cost)||0),0);
      const wasteCost = events.filter(e=>e.type==='discard').reduce((s,e)=>s+(Number(e.cost)||0),0);
      summary.innerHTML = `<div><b>${cooks.length}</b><small>做饭次数</small></div>
        <div><b>${new Set(cooks.map(c=>c.dishId)).size}</b><small>菜品数</small></div>
        <div><b>${avgTaste}</b><small>菜品均分</small></div>
        <div><b>${expiring}</b><small>3 天内临期</small></div>
        <div><b>¥${purchaseCost.toFixed(0)}</b><small>采购</small></div>
        <div><b>¥${wasteCost.toFixed(0)}</b><small>丢弃</small></div>`;
    }
    const byDay = {};
    cooks.forEach(c=>{ byDay[c.date] = (byDay[c.date] || 0) + 1; });
    const days = Object.keys(byDay).sort();
    const canvas = $('#analyticsChart');
    if(canvas){
      const dpr = window.devicePixelRatio || 1, width = Math.max(240, canvas.clientWidth || 320), height = 110;
      canvas.width = Math.round(width*dpr); canvas.height = Math.round(height*dpr);
      const ctx = canvas.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,width,height);
      if(!days.length){ ctx.fillStyle='rgba(128,128,128,.4)'; ctx.font='12px sans-serif'; ctx.fillText('当前范围暂无做饭记录', 12, height/2); }
      else{
        const max = Math.max(...Object.values(byDay));
        const pad = 10, w = (width-pad*2)/days.length;
        ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#c77a00';
        days.forEach((day,i)=>{
          const h = (byDay[day]/max) * (height-30);
          ctx.fillRect(pad+i*w+2, height-pad-h, Math.max(2,w-4), h);
        });
        ctx.fillStyle='rgba(128,128,128,.7)'; ctx.font='10px sans-serif';
        ctx.fillText(days[0], pad, height-1);
        ctx.fillText(days[days.length-1], width-50, height-1);
      }
    }
    const top = $('#analyticsTop');
    if(top){
      const counts = {};
      cooks.forEach(c=>{ counts[c.dishName] = (counts[c.dishName] || 0) + 1; });
      const ranked = Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,5);
      const cats = {};
      cooks.forEach(c=>{ const d = (state.dishes||[]).find(x=>x.id===c.dishId); const cat = d ? d.cat : '未分类'; cats[cat] = (cats[cat]||0)+1; });
      top.textContent = '常做：' + (ranked.map(x=>x[0]+'×'+x[1]).join('、') || '--') + ' · 菜系：' + (Object.entries(cats).map(x=>x[0]+'×'+x[1]).join('、') || '--');
    }
  }
  function exportAnalyticsCsv(){
    const kind = ($('#analyticsRange') && $('#analyticsRange').value) || 'month';
    const start = rangeStart(kind);
    const rows = [['日期','菜品','份数']].concat((state.cookHistory||[]).filter(c=>!start || String(c.date)>=start).map(c=>[c.date,c.dishName,c.servings||'']));
    const csv = '\ufeff' + rows.map(r=>r.map(v=>'"' + String(v == null ? '' : v).replace(/"/g,'""') + '"').join(',')).join('\r\n');
    const name = '饮食统计_' + today() + '.csv';
    try{
      if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){ PlatformBridge.saveFileEx(name, utf8ToBase64(csv), 'download'); toast('已提交保存 CSV'); }
      else{
        const blob = new Blob([csv], { type:'text/csv;charset=utf-8' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 1200);
      }
    }catch(e){ toast('导出失败：' + (e.message||e)); }
  }
  $('#analyticsRefresh') && ($('#analyticsRefresh').onclick = renderAnalytics);
  $('#analyticsRange') && ($('#analyticsRange').onchange = renderAnalytics);
  $('#analyticsExport') && ($('#analyticsExport').onclick = exportAnalyticsCsv);
  $('#dietEventBtn') && ($('#dietEventBtn').onclick = openDietEventForm);

  /* ---------------- manual device sync ---------------- */
  function deviceId(){
    if(!appCfg.syncDeviceId){
      appCfg.syncDeviceId = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,8);
      saveCfg();
    }
    return appCfg.syncDeviceId;
  }
  let syncUploading = false;
  let syncAutoWarned = false;
  function syncAutoMissingPass(){
    if(syncAutoWarned) return;
    syncAutoWarned = true;
    const st = $('#syncStatus');
    if(st) st.textContent = '自动上传已开启，但 WebDAV 密码尚未填写（密码不保存，重启后需重填）；填好密码后每 5 分钟会自动上传快照。';
  }
  function syncAutoUpload(){
    try{
      if(syncUploading) return;
      if(!appCfg.syncAuto) return;
      const pass = $('#webdavPass') && $('#webdavPass').value || '';
      if(pass.length < 6){ syncAutoMissingPass(); return; }
      syncAutoWarned = false;
      syncUpload({ auto:true });
    }catch(e){ reportMenuError('menu-modules', e); }
  }

  /* ---------------- LAN sync + tombstones ---------------- */
  /* v3.146：SYNC_ENTITIES新增 drinks（饮品库），在末尾追加以保持已有同步包字段顺序不变 */
  const SYNC_ENTITIES = ['dishes','memos','diary','wallImages','pantry','pantryLog','leftovers','profiles','cookHistory','dietEvents','drinks','drinkLog'];
  function ensureSyncState(){
    ensureState();
    if(!state.sync || typeof state.sync !== 'object') state.sync = { deviceId:'', tombstones:[] };
    if(!state.sync.deviceId){
      state.sync.deviceId = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,8);
    }
    if(!Array.isArray(state.sync.tombstones)) state.sync.tombstones = [];
    if(!Array.isArray(state.sync.conflicts)) state.sync.conflicts = [];
    else state.sync.conflicts = window.MenuSyncSafety.normalizeConflictList(state.sync.conflicts);
  }
  const SYNC_BASE_KEY = 'menu-sync-base-v1';
  function loadSyncBase(){
    try{ const raw = safeLS.get(SYNC_BASE_KEY); const obj = raw ? JSON.parse(raw) : null; return obj && typeof obj === 'object' ? obj : {}; }catch(e){ return {}; }
  }
  function saveSyncBase(){
    try{
      const out = {};
      SYNC_ENTITIES.forEach(key=>{
        if(!Array.isArray(state[key])) return;
        out[key] = state[key].filter(x=>x && x.id).slice(-800).map(x=>JSON.parse(JSON.stringify(x)));
      });
      safeLS.set(SYNC_BASE_KEY, JSON.stringify(out));
    }catch(e){ /* 基线写入失败不阻断同步 */ }
  }
  function entityMap(list){
    const map = {};
    (Array.isArray(list) ? list : []).forEach(x=>{ if(x && x.id) map[x.id] = JSON.stringify(x); });
    return map;
  }
  /* v3.124：快照只保留内容指纹（64 位散列 + 长度），不再为每条记录长期保留一份 JSON 字符串副本，
     内存占用约减半，且每条记录只序列化一次（原先比较 + 存快照各序列化一次）。 */
  function syncItemSig(item){
    const json = JSON.stringify(item);
    let h1 = 0x811c9dc5, h2 = 0x9747b28c;
    for(let i=0;i<json.length;i++){
      const c = json.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619);
      h2 = Math.imul(h2 ^ c, 2246822519);
    }
    return (h1>>>0).toString(36) + ':' + (h2>>>0).toString(36) + ':' + json.length;
  }
  window.trackSyncChanges = function(){
    try{
      ensureSyncState();
      const now = Date.now();
      if(window.__lastSyncTrack && now - window.__lastSyncTrack < 1200){
        /* 节流窗口内的连续修改不能丢：安排一次尾随跟踪，保证 syncAt 覆盖最后一次改动 */
        if(!window.__syncTrackTail){
          window.__syncTrackTail = setTimeout(()=>{
            window.__syncTrackTail = 0;
            try{ window.trackSyncChanges(); }catch(e){ reportMenuError('menu-modules', e); }
          }, Math.max(50, 1220 - (now - window.__lastSyncTrack)));
        }
        return;
      }
      window.__lastSyncTrack = now;
      const cur = {};
      SYNC_ENTITIES.forEach(key=>{
        if(!Array.isArray(state[key])) state[key] = [];
        const oldMap = window.__syncSnap && window.__syncSnap[key] ? window.__syncSnap[key] : {};
        const newMap = {};
        state[key].forEach(item=>{
          if(!item || !item.id) return;
          const old = oldMap[item.id];
          const sig = syncItemSig(item);
          if(!old || old !== sig){
            item.syncAt = now;
            item.syncDevice = state.sync.deviceId;
          }
          newMap[item.id] = sig;
        });
        if(window.__syncSnap){
          Object.keys(oldMap).forEach(id=>{
            if(!newMap[id]){
              state.sync.tombstones.push({ entity:key, id, at:now, deviceId:state.sync.deviceId });
            }
          });
        }
        cur[key] = newMap;
      });
      if(state.sync.tombstones.length > 5000) state.sync.tombstones = state.sync.tombstones.slice(-5000);
      window.__syncSnap = cur;
      if(window.AndroidBridge && appCfg.lanHost && AndroidBridge.updateLanSyncData){
        if(window.__lanHostTimer) clearTimeout(window.__lanHostTimer);
        window.__lanHostTimer = setTimeout(()=>{ try{ AndroidBridge.updateLanSyncData(JSON.stringify(buildSyncPackage(0))); }catch(e){ reportMenuError('menu-modules', e); } }, 800);
      }
    }catch(e){ reportMenuError('menu-modules', e); }
  };
  function buildSyncPackage(since){
    ensureSyncState();
    const sinceNum = Number(since) || 0;
    const pkg = { type:'menu-lan-sync', version:1, deviceId:state.sync.deviceId, sentAt:Date.now(), batchId:'b_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,10), since:sinceNum, entities:{}, tombstones:(state.sync.tombstones||[]).filter(t=>!sinceNum || Number(t.at)>sinceNum).slice(-5000) };
    SYNC_ENTITIES.forEach(key=>{
      pkg.entities[key] = (state[key] || []).filter(x=>!sinceNum || Number(x.syncAt||0)>sinceNum).map(x=>Object.assign({}, x));
    });
    if(!sinceNum){
      pkg.settings = {
        cats: state.cats, plans: state.plans, shop: state.shop, diet: state.diet,
        body: state.body, bodyCfg: { bodyMember:appCfg.bodyMember, bodyRange:appCfg.bodyRange }
      };
    }
    return pkg;
  }
  let mergeConflicts = [];
  const CONFLICT_MAX_UNRESOLVED = 200, CONFLICT_MAX_RESOLVED = 30, CONFLICT_MAX_BYTES = 1536 * 1024;
  function pruneSyncConflicts(){
    try{
      if(!state.sync) return 0;
      const list = Array.isArray(state.sync.conflicts) ? state.sync.conflicts : [];
      const unresolved = list.filter(c=>c && !c.resolved).slice(-CONFLICT_MAX_UNRESOLVED);
      const resolved = list.filter(c=>c && c.resolved).slice(-CONFLICT_MAX_RESOLVED);
      let out = unresolved.concat(resolved);
      let dropped = 0;
      while(out.length && JSON.stringify(out).length > CONFLICT_MAX_BYTES && out.length > 1){ out.shift(); dropped++; }
      state.sync.conflicts = out;
      return dropped;
    }catch(_e){ return 0; }
  }
  function clearResolvedConflicts(){
    if(!state.sync || !Array.isArray(state.sync.conflicts)) return 0;
    const before = state.sync.conflicts.length;
    state.sync.conflicts = state.sync.conflicts.filter(c=>c && !c.resolved);
    return before - state.sync.conflicts.length;
  }
  function exportSyncConflicts(){
    const list = (state.sync && Array.isArray(state.sync.conflicts)) ? state.sync.conflicts : [];
    return JSON.stringify({ type:'menu-sync-conflicts', version:1, exportedAt:new Date().toISOString(), count:list.length, conflicts:list }, null, 2);
  }
  function pushSyncConflict(entity, local, remote, kept){
    try{
      ensureSyncState();
      if(!Array.isArray(state.sync.conflicts)) state.sync.conflicts = [];
      state.sync.conflicts.push({
        id: uidSafe(), entity, origId: (kept === 'remote' ? remote : local).id, at: Date.now(), kept, resolved:false,
        local: JSON.parse(JSON.stringify(local)), remote: JSON.parse(JSON.stringify(remote)),
        remoteSyncAt: Number(remote.syncAt)||0, localSyncAt: Number(local.syncAt)||0,
        remoteDevice: String(remote.syncDevice||''), localDevice: String(local.syncDevice||'')
      });
      pruneSyncConflicts();
    }catch(e){ if(typeof log!=='undefined') log.warn('同步冲突副本保存失败: ' + (e.message||e)); }
  }
  /* v3.139 同步冲突协议：同 ID 双方都改过时按 syncAt 新者胜出，同时完整保留双方版本为冲突副本；
     本机较新也不静默忽略远端（记录 kept:'local'）；时间戳相同的不同设备修改保留本机并记录冲突。 */
  function mergeArrayBySync(key, remoteList, clockSkewMs, baseList){
    if(!Array.isArray(remoteList)) return 0;
    if(!Array.isArray(state[key])) state[key] = [];
    const map = new Map(state[key].map(x=>[x && x.id, x]));
    const baseMap = new Map((Array.isArray(baseList) ? baseList : []).filter(x=>x && x.id).map(x=>[x.id, x]));
    const skew = Number(clockSkewMs) || 0;
    let n = 0;
    remoteList.forEach(r=>{
      if(!r || !r.id) return;
      const local = map.get(r.id);
      if(!local){ const copy = Object.assign({}, r); if(skew) copy.syncAt = window.MenuSyncSafety.adjustSyncAt(r.syncAt, skew); state[key].push(copy); n++; return; }
      const rs = window.MenuSyncSafety.adjustSyncAt(r.syncAt, skew), ls = Number(local.syncAt)||0;
      const bothDevices = local.syncDevice && r.syncDevice && local.syncDevice !== r.syncDevice;
      /* v3.162：存在上次同步基线时，先做条目级字段级三方合并；非重叠字段自动融合，不产生冲突副本 */
      const base = baseMap.get(r.id);
      if(base && bothDevices && rs !== ls){
        try{
          const remoteAdj = Object.assign({}, r, { syncAt: rs || r.syncAt });
          const res = window.MenuSyncSafety.threeWayMergeRecord(base, local, remoteAdj);
          if(!res.conflict && res.changedFields && res.changedFields.length){
            const mergedObj = Object.assign({}, res.merged, { syncAt: Math.max(rs, ls), syncDevice: (rs > ls ? r.syncDevice : local.syncDevice) || local.syncDevice || '' });
            Object.assign(local, mergedObj);
            map.set(local.id, local); n++; return;
          }
        }catch(_e){ /* 回退到原有新者胜出逻辑 */ }
      }
      if(rs > ls){
        if(bothDevices){ mergeConflicts.push({entity:key,id:r.id}); pushSyncConflict(key, local, r, 'remote'); }
        const adjusted = Object.assign({}, r, { syncAt: rs || r.syncAt });
        Object.assign(local, adjusted); n++;
      } else if(bothDevices && (rs > 0 || ls > 0)){
        let differs = rs !== ls;
        if(!differs){ try{ differs = JSON.stringify(local) !== JSON.stringify(r); }catch(e){ differs = true; } }
        if(differs){ mergeConflicts.push({entity:key,id:r.id}); pushSyncConflict(key, local, r, rs === ls ? 'local-tie' : 'local'); }
      }
    });
    return n;
  }
  function mergeSyncPackage(pkg){
    if(!pkg || pkg.type !== 'menu-lan-sync') throw new Error('不是局域网同步数据');
    ensureSyncState();
    const clockSkewMs = window.MenuSyncSafety.computeClockSkew(pkg.sentAt, Date.now());
    state.sync.lastClockSkewMs = clockSkewMs;
    let removed = 0, added = 0;
    mergeConflicts = [];
    const syncBase = loadSyncBase();
    try{ if(typeof pushSnapshot === 'function') pushSnapshot('同步合并前'); }catch(_e){ reportMenuError('menu-modules', _e); }
    (pkg.tombstones || []).forEach(t=>{
      const list = state[t.entity];
      if(!Array.isArray(list)) return;
      const item = list.find(x=>x && x.id === t.id);
      if(item && (Number(item.syncAt)||0) <= Number(t.at)){
        state[t.entity] = list.filter(x=>x.id !== t.id);
        removed++; return;
      }
      if(!state.sync.tombstones.some(x=>x.entity===t.entity && x.id===t.id && x.at===t.at)){
        state.sync.tombstones.push(t);
      }
    });
    SYNC_ENTITIES.forEach(key=>{
      const remote = (pkg.entities && pkg.entities[key]) || [];
      const filtered = remote.filter(r=>{
        const t = (state.sync.tombstones || []).concat(pkg.tombstones || []).find(x=>x.entity === key && x.id === r.id);
        return !t || (Number(r.syncAt)||0) > Number(t.at);
      });
      added += mergeArrayBySync(key, filtered, clockSkewMs, syncBase[key]);
    });
    if(pkg.settings){
      if(pkg.settings.body && state.body){
        const keys = new Set((state.body.records||[]).map(r=>r.memberId+'|'+r.date));
        (pkg.settings.body.records||[]).forEach(r=>{ const k=r.memberId+'|'+r.date; if(!keys.has(k)){ state.body.records.push(r); keys.add(k); added++; } });
        Object.keys(pkg.settings.body.profiles||{}).forEach(k=>{ if(!state.body.profiles[k]) state.body.profiles[k]=pkg.settings.body.profiles[k]; });
      }
      if(!state.cats || !state.cats.length) state.cats = pkg.settings.cats || state.cats;
      if(pkg.settings.plans) state.plans = Object.assign({}, pkg.settings.plans, state.plans);
      if(pkg.settings.shop && !state.shop?.budget) state.shop = pkg.settings.shop;
    }
    save('import');
    saveSyncBase();
    try{ if(typeof renderDishes==='function') renderDishes(); if(typeof renderMemos==='function') renderMemos(); if(typeof renderBody==='function') renderBody(); }catch(e){ reportMenuError('menu-modules', e); }
    try{ if(window.MenuDrinks && MenuDrinks.renderDrinkLibrary) MenuDrinks.renderDrinkLibrary(); }catch(e){ reportMenuError('menu-modules', e); }
    return { added, removed, conflicts: mergeConflicts.length };
  }
  window.__menuSync = {
    entities: SYNC_ENTITIES,
    buildPackage: buildSyncPackage,
    mergePackage: mergeSyncPackage,
    mergeArray: mergeArrayBySync,
    ensure: ensureSyncState,
    conflicts: ()=>(state.sync && state.sync.conflicts) ? state.sync.conflicts.slice() : [],
    lastClockSkewMs: ()=>Number(state.sync && state.sync.lastClockSkewMs) || 0,
    resolveConflict: resolveSyncConflict,
    restorePreMergeSnapshot: restorePreMergeSnapshot
  };
  function renderSyncConflicts(){
    const box = document.getElementById('syncConflictList');
    if(!box) return;
    const list = (state.sync && Array.isArray(state.sync.conflicts)) ? state.sync.conflicts : [];
    const pending = list.filter(c=>c && !c.resolved);
    if(!pending.length){
      box.textContent = '冲突副本：暂无未解决项' + (list.length ? '（已解决 ' + list.length + ' 条）' : '');
      return;
    }
    const entityLabel = { dishes:'菜品', memos:'备忘', pantry:'库存', profiles:'家庭档案', books:'书库', music:'音乐', cookHistory:'做饭历史', leftovers:'剩菜', nutritionLibrary:'营养库', diary:'日记', wallImages:'成果墙', drinks:'饮品', drinkLog:'饮用记录' };
    box.innerHTML = `<div style="margin-bottom:6px"><b>冲突副本 ${pending.length} 条</b><span class="hint"> · 可逐条保留本机/远端版本，或回滚合并前快照</span></div>` + pending.slice(-20).reverse().map(c=>{
      const l = c.local || {}, r = c.remote || {};
      const name = l.name || r.name || l.title || r.title || c.origId || c.id;
      const when = c.at ? new Date(c.at).toLocaleString('zh-CN',{hour12:false}) : '';
      return `<div class="conflict-item" data-conflict-id="${esc(c.id)}" style="border-top:1px solid var(--line);padding:6px 0">
        <div><b>${esc(entityLabel[c.entity] || c.entity || '记录')} · ${esc(name)}</b><span class="hint"> · 按${c.kept === 'remote' ? '远端' : '本机'}合并 · ${esc(when)}</span></div>
        <div class="row" style="gap:6px;margin-top:4px;flex-wrap:wrap">
          <button class="mini" type="button" data-conflict-keep="local" data-conflict-target="${esc(c.id)}">保留本机版本</button>
          <button class="mini" type="button" data-conflict-keep="remote" data-conflict-target="${esc(c.id)}">保留远端版本</button>
        </div>
      </div>`;
    }).join('') + `<div class="row" style="margin-top:8px"><button class="btn sm" id="syncConflictRollback" type="button">回滚到合并前快照</button></div>`;
    const rollback = box.querySelector('#syncConflictRollback');
    if(rollback) rollback.onclick = ()=>restorePreMergeSnapshot();
    box.querySelectorAll('[data-conflict-keep]').forEach(btn=>{
      btn.onclick = ()=>resolveSyncConflict(btn.getAttribute('data-conflict-target'), btn.getAttribute('data-conflict-keep'));
    });
  }
  async function resolveSyncConflict(id, choice){
    const c = (state.sync && state.sync.conflicts || []).find(x=>x && x.id === id);
    if(!c){ toast('冲突副本不存在'); return false; }
    const picked = window.MenuSyncSafety.pickConflictVersion(c, choice);
    if(!picked){ toast('所选冲突版本不可用'); return false; }
    const ok = await confirmDanger('恢复冲突副本', '将用「' + (choice === 'remote' ? '远端' : '本机') + '」版本覆盖当前这条记录，并保留合并前快照，确定继续？', '恢复');
    if(!ok) return false;
    const targetId = c.origId || picked.id;
    const entity = c.entity;
    if(!Array.isArray(state[entity])) state[entity] = [];
    const idx = state[entity].findIndex(x=>x && x.id === targetId);
    picked.id = targetId || picked.id;
    if(idx >= 0) state[entity][idx] = Object.assign({}, state[entity][idx], picked);
    else state[entity].push(picked);
    c.resolved = true; c.resolvedAt = Date.now(); c.chosen = choice === 'remote' ? 'remote' : 'local';
    save('import');
    try{ if(typeof renderAll === 'function') renderAll(); else { if(typeof renderDishes==='function') renderDishes(); if(typeof renderMemos==='function') renderMemos(); } }catch(_e){ reportMenuError('menu-modules', _e); }
    renderSyncConflicts();
    toast('已恢复冲突副本（' + (choice === 'remote' ? '远端' : '本机') + '），并标记冲突已解决');
    log.info('恢复同步冲突副本: ' + entity + ' · ' + targetId + ' · ' + choice);
    return true;
  }
  async function restorePreMergeSnapshot(){
    if(typeof readSnapshots !== 'function'){ toast('当前环境不支持快照回滚'); return false; }
    const arr = readSnapshots();
    const idx = arr.findIndex(s=>s && typeof (s.tag || '') === 'string' && s.tag.indexOf('同步合并前') >= 0);
    if(idx < 0){ toast('暂无合并前快照'); return false; }
    const snap = arr[idx];
    const ok = await confirmDanger('回滚到合并前快照', '将把数据恢复到「' + (snap.tag || '同步合并前') + '」的状态（当前数据先保存为快照），确定继续？', '确认回滚');
    if(!ok) return false;
    try{
      const current = { t: Date.now(), tag: '回滚前', state: clone(state), cfg: clone(appCfg) };
      const rest = [current].concat(arr.slice(0, Math.max(1, (typeof SNAPSHOT_MAX !== 'undefined' ? SNAPSHOT_MAX : 3) - 1)));
      safeLS.set(SNAPSHOT_KEY, JSON.stringify(rest));
      state = clone(snap.state);
      appCfg = Object.assign({}, appCfg, clone(snap.cfg || {}));
      saveCfg(); save('restore');
      if(typeof flushSave === 'function') flushSave();
      toast('已回滚到同步合并前，正在重新加载…');
      setTimeout(()=>location.reload(), 500);
      return true;
    }catch(e){ toast('回滚失败：' + (e.message || e)); return false; }
  }
  window.__menuSyncConflicts = { render: renderSyncConflicts, resolve: resolveSyncConflict, rollback: restorePreMergeSnapshot, prune: pruneSyncConflicts, clearResolved: clearResolvedConflicts, exportJson: exportSyncConflicts };
  const _syncConflictClearBtn = document.getElementById('syncConflictClear');
  if(_syncConflictClearBtn) _syncConflictClearBtn.onclick = async ()=>{
    const n = clearResolvedConflicts();
    if(n > 0){ save('import'); renderSyncConflicts(); toast('已清理 ' + n + ' 条已解决冲突副本'); }
    else toast('暂无已解决的冲突副本');
  };
  const _syncConflictExportBtn = document.getElementById('syncConflictExport');
  if(_syncConflictExportBtn) _syncConflictExportBtn.onclick = async ()=>{
    try{
      const text = exportSyncConflicts();
      if(typeof writeFileSmart === 'function'){
        const wr = await writeFileSmart('同步冲突副本_' + new Date().toISOString().slice(0,19).replace(/[:T]/g,'-') + '.json', text, null, 'download');
        if(wr && wr.ok){ toast('冲突副本已导出'); return; }
      }
      toast('导出冲突副本失败');
    }catch(e){ toast('导出失败：' + (e.message || e)); }
  };
  function syncInfo(){
    try{ renderSyncConflicts(); }catch(_e){ reportMenuError('menu-modules', _e); }
    const el = $('#syncDeviceInfo');
    if(el) el.textContent = '设备 ID：' + deviceId() + (appCfg.syncLastAt ? ' · 上次同步 ' + new Date(appCfg.syncLastAt).toLocaleString('zh-CN',{hour12:false}) : ' · 尚未同步') + (appCfg.syncAuto ? ' · 自动上传开' : '');
  }
  async function syncUpload(options){
    const auto = !!(options && options.auto);
    if(syncUploading){ if(!auto) toast('同步上传进行中，请稍候'); return { ok:false, busy:true }; }
    syncUploading = true;
    const btn = $('#syncUpload');
    if(btn) btn.disabled = true;
    try{
      if(typeof apiEnabled === 'function' && !apiEnabled('webdav')) throw new Error('WebDAV API 已停用，可在 API 管理中心启用');
      const pass = $('#webdavPass') && $('#webdavPass').value || '';
      if(pass.length < 6) throw new Error('请先填写 WebDAV 密码（至少 6 位）');
      if(!window.AndroidBridge || !AndroidBridge.webdavUpload) throw new Error('当前环境不支持 WebDAV');
      const data = await buildFullBackupData();
      data.syncDeviceId = deviceId();
      const pkg = await encryptTextWithPassword(JSON.stringify(data), pass);
      const b64 = arrayBufferToBase64(new TextEncoder().encode(JSON.stringify(pkg)).buffer);
      const url = $('#webdavUrl').value, user = $('#webdavUser').value, authPass = pass;
      const res = await webdavNativeWithRetry('同步上传', ()=>AndroidBridge.webdavUpload(url, user, authPass, b64));
      if(!res.ok) throw new Error(res.message || '上传失败');
      appCfg.syncLastAt = Date.now(); saveCfg(); syncInfo(); saveSyncBase();
      if(typeof apiRecord === 'function') apiRecord('webdav', true, '同步上传成功');
      if(!auto) toast('同步快照已上传');
      return { ok:true };
    }catch(e){ if(typeof apiRecord === 'function') apiRecord('webdav', false, e.message||'同步上传失败'); if(!auto) toast('同步上传失败：' + (e.message||e)); else log.warn('自动同步失败: ' + (e.message||e)); return { ok:false, error:String(e.message||e) }; }
    finally{ syncUploading = false; if(btn) btn.disabled = false; }
  }
  async function syncMerge(){
    try{
      const pass = $('#webdavPass') && $('#webdavPass').value || '';
      if(pass.length < 6) throw new Error('请先填写 WebDAV 密码（至少 6 位）');
      if(!window.AndroidBridge || !AndroidBridge.webdavDownload) throw new Error('当前环境不支持 WebDAV');
      const url = $('#webdavUrl').value, user = $('#webdavUser').value, authPass = pass;
      const res = await webdavNativeWithRetry('同步下载', ()=>AndroidBridge.webdavDownload(url, user, authPass));
      if(!res.ok || !res.data) throw new Error(res.message || '下载失败');
      const text = new TextDecoder().decode(base64ToArrayBuffer(res.data));
      const remote = JSON.parse(await decryptTextWithPassword(JSON.parse(text), pass));
      await verifyBackupIntegrity(remote);
      const mediaCount = Array.isArray(remote.mediaFiles) ? remote.mediaFiles.length : 0;
      const ok = await confirmDanger('合并同步', '将按修改时间合并云端记录；同 ID 双方都改过时会保留双方版本为冲突副本' + (mediaCount ? '；并恢复云端打包的 ' + mediaCount + ' 个媒体（图片/视频等）' : '') + '。确定继续？', '合并');
      if(!ok) return;
      let added = 0;
      let mediaInfo = null;
      if(mediaCount && typeof window.__menuRestoreMediaFiles === 'function'){
        toast('正在恢复云端媒体（' + mediaCount + ' 个）…');
        try{ mediaInfo = await window.__menuRestoreMediaFiles(remote.mediaFiles); }catch(e){ log.warn('恢复云端媒体失败: ' + (e.message||e)); }
      }
      if(Array.isArray(remote.booksContent)){
        for(const b of remote.booksContent){ try{ if(b && b.id && typeof window.putBookContent === 'function') await window.putBookContent(b.id, b.content, b.name); }catch(e){ reportMenuError('menu-modules', e); } }
      }
      if(Array.isArray(remote.musicContent)){
        for(const m of remote.musicContent){ try{ if(m && m.id && typeof window.putMusicData === 'function') await window.putMusicData(m.id, window.base64ToArrayBuffer(m.data), m.name); }catch(e){ reportMenuError('menu-modules', e); } }
      }
      /* v3.154：合并前先创建快照，并按远端快照时间修正时钟漂移 */
      try{ if(typeof pushSnapshot === 'function') pushSnapshot('同步合并前'); }catch(_e){ reportMenuError('menu-modules', _e); }
      const remoteSentAt = Date.parse(remote.createdAt || remote.exportedAt || '') || Number(remote.syncSentAt) || 0;
      const clockSkewMs = window.MenuSyncSafety.computeClockSkew(remoteSentAt, Date.now());
      state.sync.lastClockSkewMs = clockSkewMs;
      mergeConflicts = [];
      const mergeBase = loadSyncBase();
      ['dishes','memos','pantry','profiles','books','music','cookHistory','leftovers','nutritionLibrary','diary','wallImages','drinks','drinkLog'].forEach(k=>{
        added += mergeArrayBySync(k, remote[k], clockSkewMs, mergeBase[k]);
      });
      if(remote.body && remote.body.records && state.body){
        const keys = new Set((state.body.records||[]).map(r=>r.memberId+'|'+r.date));
        (remote.body.records||[]).forEach(r=>{ const k=r.memberId+'|'+r.date; if(!keys.has(k)){ state.body.records.push(r); keys.add(k); added++; } });
      }
      if(typeof window.__menuNormalizeMediaUrls === 'function') window.__menuNormalizeMediaUrls(new Set((mediaInfo && mediaInfo.videoNames) || []));
      save('import'); saveSyncBase(); if(typeof renderDishes==='function') renderDishes(); if(typeof renderMemos==='function') renderMemos(); if(typeof renderBody==='function') renderBody();
      try{ if(typeof renderAll === 'function') renderAll(); }catch(e){ reportMenuError('menu-modules', e); }
      appCfg.syncLastAt = Date.now(); saveCfg(); syncInfo();
      toast('合并完成：合并更新 ' + added + ' 条记录，冲突副本 ' + mergeConflicts.length + ' 条' + (mediaInfo ? '，恢复媒体 ' + mediaInfo.restored + ' 个' + (mediaInfo.failed ? '（失败 ' + mediaInfo.failed + '）' : '') : ''));
    }catch(e){ toast('合并同步失败：' + (e.message||e)); }
  }
  $('#syncUpload') && ($('#syncUpload').onclick = syncUpload);
  if($('#syncAuto')){
    $('#syncAuto').checked = !!appCfg.syncAuto;
    $('#syncAuto').onchange = ()=>{
      appCfg.syncAuto = $('#syncAuto').checked; saveCfg(); syncInfo();
      if(appCfg.syncAuto && ($('#webdavPass') && $('#webdavPass').value || '').length < 6){
        toast('自动上传已开启：请先填写 WebDAV 密码，否则不会自动上传');
      }
    };
    setInterval(syncAutoUpload, 300000);
  }
  $('#syncMerge') && ($('#syncMerge').onclick = syncMerge);


  /* ---------------- cross-device restore destination + cloud adapter status ---------------- */
  function updateRestoreTreeUI(){
    const info = document.getElementById('restoreTreeInfo');
    const clearBtn = document.getElementById('restoreTreeClear');
    const chk = document.getElementById('restorePublicCopy');
    let name = '';
    try{ if(window.AndroidBridge && AndroidBridge.getRestoreTreeName) name = AndroidBridge.getRestoreTreeName() || ''; }catch(e){ reportMenuError('menu-modules', e); }
    if(info) info.textContent = name ? ('公共恢复目录：' + name + '（恢复时按分类复制媒体）') : '未选择公共目录：恢复时只写回应用内目录。';
    if(clearBtn) clearBtn.disabled = !name;
    if(chk) chk.checked = appCfg.restorePublicCopy !== false;
  }
  window.onRestoreTreePicked = function(name){
    if(name) toast('已选择公共恢复目录：' + name); else toast('未选择公共恢复目录');
    updateRestoreTreeUI();
  };
  const restorePick = document.getElementById('restoreTreePick');
  if(restorePick) restorePick.onclick = ()=>{
    if(window.AndroidBridge && AndroidBridge.chooseRestoreTree) AndroidBridge.chooseRestoreTree();
    else toast('当前环境不支持公共目录选择');
  };
  const restoreClear = document.getElementById('restoreTreeClear');
  if(restoreClear) restoreClear.onclick = ()=>{
    try{ if(window.AndroidBridge && AndroidBridge.clearRestoreTree) AndroidBridge.clearRestoreTree(); }catch(e){ reportMenuError('menu-modules', e); }
    updateRestoreTreeUI(); toast('已清除公共恢复目录');
  };
  const restoreCopy = document.getElementById('restorePublicCopy');
  if(restoreCopy) restoreCopy.onchange = ()=>{ appCfg.restorePublicCopy = !!restoreCopy.checked; saveCfg(); };
  const baiduInfo = document.getElementById('baiduInfo');
  if(baiduInfo) baiduInfo.onclick = ()=>{
    openModal(`<h3>百度网盘接入条件</h3>
      <div class="backup-info" style="line-height:1.8">当前状态：<b>API 适配器已接入代码</b>，需用户自行配置官方 OAuth 获得的 access_token；未完成真实账号上传下载验收。</div>
      <p style="font-size:13px;line-height:1.75">接入说明：</p>
      <ol style="font-size:13px;line-height:1.75;padding-left:20px">
        <li>在百度网盘开放平台创建应用并获得官方授权，获取 access_token（由用户自行填写，仅保存在本机设置）。</li>
        <li>填写远端目录（默认 /apps/MenuApp），Android 通过原生 PCS 上传/下载，其他平台尝试 fetch（可能受浏览器 CORS 限制）。</li>
        <li>接口错误、token 过期或权限不足时会明确提示失败，不会伪造上传成功。</li>
        <li>正式长期使用建议接入 Refresh Token 与分片上传，并通过真实账号完成上传/恢复验收。</li>
      </ol>
      <p class="hint">未配置真实凭据前，本应用不会伪造百度网盘授权、上传进度或“上传成功”。仍可使用系统网盘/分享保存备份文件。</p>
      <div class="actions"><button class="btn primary" onclick="closeModal()" type="button">知道了</button></div>`);
  };
  updateRestoreTreeUI();
  if(typeof updateBackupHistoryUI === 'function') updateBackupHistoryUI();

  /* ---------------- boot ---------------- */
  function renderAll(){
    ensureState(); renderSchedPicker(); renderAnalytics(); renderMemoTodos(); renderMemoTags(); renderLeftovers(); if(window.MenuDiary && MenuDiary.renderDiaryPage) MenuDiary.renderDiaryPage(); if(window.MenuWall && MenuWall.renderAchievementWall) MenuWall.renderAchievementWall(); if(window.MenuDrinks && MenuDrinks.renderDrinkLibrary) MenuDrinks.renderDrinkLibrary(); try{ if(window.MenuDrinks){ if(MenuDrinks.renderDrinkIntakeSummary) MenuDrinks.renderDrinkIntakeSummary(); if(MenuDrinks.renderPlanDrinkSuggestion) MenuDrinks.renderPlanDrinkSuggestion(); } }catch(e){ log.warn('drinks summary render: ' + (e && e.message)); } renderDataSafety(); syncInfo(); if(typeof updateBackupHistoryUI === 'function') updateBackupHistoryUI(); if(typeof window.mm3114Refresh === 'function'){ try{ window.mm3114Refresh(); }catch(e){ reportMenuError('menu-modules', e); } }
  }

  /* ---------------- restored UI modules ---------------- */
  function renderMemoTodos(){
    const box=$('#memoTodoList'); if(!box) return;
    const items=[];
    (state.memos||[]).forEach(m=>{ String(m.content||'').split('\n').forEach((line,idx)=>{
      const mt=line.match(/^\s*-\s*\[([ xX])\]\s*(.+)$/); if(mt) items.push({memoId:m.id,idx,text:mt[2],done:mt[1].toLowerCase()==='x',title:m.title||'备忘'});
    }); });
    const count=$('#memoTodoCount'); if(count) count.textContent=items.length?items.filter(x=>!x.done).length+' 项未完成 / '+items.length:'';
    if(!items.length){ box.innerHTML='<p class="hint" style="margin:10px 0">备忘录里还没有 - [ ] 待办。</p>'; return; }
    box.innerHTML=items.map((t,i)=>`<div class="body-row"><label style="display:flex;align-items:center;gap:7px;flex:1"><input type="checkbox" ${t.done?'checked':''} data-memo-todo="${i}" style="width:auto"><span style="${t.done?'text-decoration:line-through;opacity:.6':''}">${esc(t.text)}</span></label><span class="memo-meta">${esc(t.title)}</span></div>`).join('');
    box.querySelectorAll('[data-memo-todo]').forEach(cb=>cb.onchange=()=>{
      const t=items[Number(cb.dataset.memoTodo)]; const m=(state.memos||[]).find(x=>x.id===t.memoId); if(!m) return;
      const lines=String(m.content||'').split('\n'); if(lines[t.idx]==null) return;
      lines[t.idx]=lines[t.idx].replace(/-\s*\[[ xX]\]/, cb.checked?'- [x]':'- [ ]'); m.content=lines.join('\n'); m.updatedAt=Date.now();
      save('memos'); renderMemoTodos(); if(typeof renderMemos==='function') renderMemos();
    });
  }
  function renderMemoTags(){
    const memoView=document.querySelector('#v-memo')||document.querySelector('[data-view="memo"]')?.closest('section'); if(!memoView) return;
    const list=memoView.querySelector('#memoList'); if(!list) return;
    let bar=memoView.querySelector('#memoTagBar');
    if(!bar){ bar=document.createElement('div'); bar.id='memoTagBar'; bar.className='row'; bar.style.cssText='margin:8px 0;flex-wrap:wrap;gap:6px'; list.parentNode.insertBefore(bar,list); }
    const tags=Array.from(new Set((state.memos||[]).flatMap(m=>Array.isArray(m.tags)?m.tags:[])));
    const active=window.memoTagFilter||'';
    bar.innerHTML=`<button class="mini ${active?'':'on'}" data-memo-tag="" type="button">全部</button>`+tags.map(t=>`<button class="mini ${active===t?'on':''}" data-memo-tag="${esc(t)}" type="button">${esc(t)}</button>`).join('');
    bar.querySelectorAll('[data-memo-tag]').forEach(b=>b.onclick=()=>{ window.memoTagFilter=b.dataset.memoTag||''; renderMemoTags(); if(typeof renderMemos==='function') renderMemos(); });
  }

  function openDietEventForm(){
    openModal(`<h3>记录采购 / 丢弃</h3>
      <label>类型<select id="dietEventType"><option value="purchase">采购</option><option value="discard">丢弃</option></select></label>
      <label>食材<input type="text" id="dietEventIngredient" maxlength="50" placeholder="例如 番茄"></label>
      <label>数量<input type="text" id="dietEventAmount" maxlength="30" placeholder="例如 2 斤"></label>
      <label>金额（元）<input type="number" id="dietEventCost" min="0" step="0.01" placeholder="可选"></label>
      <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="dietEventSave" type="button">保存</button></div>`);
    $('#dietEventSave').onclick=()=>{ ensureState(); state.dietEvents.push({id:uidSafe(),type:$('#dietEventType').value,timestamp:Date.now(),ingredient:$('#dietEventIngredient').value.trim().slice(0,50),amount:$('#dietEventAmount').value.trim().slice(0,30),cost:Math.max(0,Number($('#dietEventCost').value)||0),memberId:null,sourceId:''}); if(state.dietEvents.length>2000) state.dietEvents=state.dietEvents.slice(-2000); save('diet'); closeModal(); renderAnalytics(); toast('已记录'); };
  }


  /* ---------------- leftovers / export ---------------- */
  function ensureLifecycle(){
    ensureState();
    if(!Array.isArray(state.leftovers)) state.leftovers = [];
  }
  function renderLeftovers(){
    const box=$('#leftoverList'); if(!box) return; ensureLifecycle();
    const list=state.leftovers.slice().sort((a,b)=>String(a.expiry).localeCompare(String(b.expiry)));
    if(!list.length){ box.innerHTML='<p class="hint" style="margin:10px 0">还没有剩菜/备餐记录。</p>'; return; }
    const todayKey = today();
    box.innerHTML=list.map(l=>{ const expired=l.expiry && l.expiry < today(); const planned = l.planDate === todayKey; return `<div class="body-row">
      <b>${esc(l.dishName)}</b><span class="memo-meta">${l.portions||1} 份 · ${esc(l.expiry||'未设期限')}${expired?' · 已过期':''}${planned?' · 今晚已排':''}</span>
      <span class="sp"></span><button class="mini" data-left-tonight="${esc(l.id)}" type="button" ${planned?'disabled':''}>${planned?'已在今晚':'加入今晚'}</button><button class="mini" data-left-eat="${esc(l.id)}" type="button">吃掉一份</button><button class="mini danger" data-left-del="${esc(l.id)}" type="button">删除</button>
    </div>`; }).join('');
    box.querySelectorAll('[data-left-eat]').forEach(b=>b.onclick=()=>{ const l=state.leftovers.find(x=>x.id===b.dataset.leftEat); if(!l)return; const used=Math.min(1, Number(l.portions)||1); l.portions=Math.max(0,(l.portions||1)-1); if(typeof window.MenuInventory!=='undefined' && window.MenuInventory && typeof window.MenuInventory.logLeftoverUse==='function'){ try{ window.MenuInventory.logLeftoverUse(l,'eat',used); }catch(e){ reportMenuError('menu-modules', e); } } if(l.portions<=0) state.leftovers=state.leftovers.filter(x=>x.id!==l.id); save('leftovers'); renderLeftovers(); });
    box.querySelectorAll('[data-left-tonight]').forEach(b=>b.onclick=()=>{ const id=b.dataset.leftTonight; let r=null; if(window.MenuInventory && typeof window.MenuInventory.addLeftoverToTonight==='function'){ try{ r=window.MenuInventory.addLeftoverToTonight(id); }catch(e){ toast('加入今晚失败：'+(e.message||e)); return; } } if(r && r.ok){ toast(r.idempotent ? '这道剩菜今晚已经安排过了' : '已加入今晚菜单'); save('leftovers'); renderLeftovers(); } else if(r && r.reason==='no_dish'){ toast('这条剩菜没有关联菜品，无法加入今晚'); } });
    box.querySelectorAll('[data-left-del]').forEach(b=>b.onclick=()=>{ state.leftovers=state.leftovers.filter(x=>x.id!==b.dataset.leftDel); save('leftovers'); renderLeftovers(); });
  }
  window.renderLeftovers = renderLeftovers;
  window.openLeftoverForm = openLeftoverForm;
  function openLeftoverForm(){
    ensureLifecycle();
    openModal(`<h3>记录剩菜/备餐</h3>
      <label>菜品<select id="leftDish">${(state.dishes||[]).map(d=>`<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('')}</select></label>
      <label>份数<input type="number" id="leftPortions" min="1" max="20" value="2"></label>
      <label>保质到<input type="date" id="leftExpiry" value="${localDateStr(Date.now()+2*86400000)}"></label>
      <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="leftSave" type="button">保存</button></div>`);
    $('#leftSave').onclick=()=>{ const d=(state.dishes||[]).find(x=>x.id===$('#leftDish').value); if(!d)return; state.leftovers.push({id:uidSafe(),dishId:d.id,dishName:d.name,portions:Math.max(1,Number($('#leftPortions').value)||1),expiry:$('#leftExpiry').value,createdAt:Date.now()}); save('leftovers'); closeModal(); renderLeftovers(); toast('已记录'); };
  }
  function exportText(name,text,kind){
    try{
      if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){ PlatformBridge.saveFileEx(name, utf8ToBase64(text), kind||'download'); }
      else{ const blob=new Blob([text],{type:'text/plain;charset=utf-8'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),1000); }
      toast('已提交导出：'+name);
    }catch(e){ toast('导出失败：'+(e.message||e)); }
  }
  function exportRecipesCsv(){
    const rows=[['菜名','分类','标签','耗时','难度','评分','收藏','食材']].concat((state.dishes||[]).map(d=>[d.name,d.cat,(d.tags||[]).join('|'),d.cookMinutes||'',d.difficulty||'',d.rating||'',d.favorite?'是':'',(d.ingredients||[]).map(i=>i.name+(i.amount?' '+i.amount:'')).join(';')]));
    exportText('菜谱_'+today()+'.csv','\ufeff'+rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n'),'download');
  }
  function exportShoppingTxt(){
    const map={}; (state.dishes||[]).forEach(d=>(d.ingredients||[]).forEach(i=>{ const n=String(i.name||'').trim(); if(!n)return; map[n]=map[n]||[]; if(i.amount)map[n].push(i.amount); }));
    const text='购物清单\n\n'+Object.keys(map).sort().map(n=>'- [ ] '+n+(map[n].length?' · '+map[n].join(' + '):'')).join('\n');
    exportText('购物清单_'+today()+'.txt',text,'download');
  }
  function exportDiagnostics(){
    let crashLog='';
    try{ if(window.AndroidBridge && AndroidBridge.getDiagnosticCrashLog) crashLog = String(AndroidBridge.getDiagnosticCrashLog()||''); }catch(e){ /* ignore */ }
    const diag={version:(typeof APP_VERSION_FALLBACK!=='undefined'?APP_VERSION_FALLBACK:''),generatedAt:new Date().toISOString(),counts:{dishes:(state.dishes||[]).length,memos:(state.memos||[]).length},idbRecovery:(typeof window.__menuIdbRecoveryInfo==='function'?window.__menuIdbRecoveryInfo():null),crashLog,errors:(typeof errorHistory!=='undefined'?errorHistory:[]).slice(-50),ua:navigator.userAgent};
    const safe = (typeof window.__menuRedactDiagnostics==='function') ? window.__menuRedactDiagnostics(diag,0) : diag;
    exportText('诊断包_'+today()+'.json',JSON.stringify(safe,null,2),'download');
  }
  async function copyIdbRecoveryRecord(){
    const text = (typeof idbRecoveryText === 'function') ? idbRecoveryText() : '本次启动未触发 IndexedDB 回退或修复。';
    let ok = false;
    try{ ok = (typeof copyText === 'function') ? await copyText(text) : false; }catch(e){ ok = false; }
    if(typeof toast === 'function') toast(ok ? '恢复记录已复制' : '复制失败，请手动复制');
  }
  function renderDataSafety(){
    const el=$('#dataSafetyInfo'); if(!el) return; ensureLifecycle();
    const images=(state.dishes||[]).reduce((n,d)=>{
      const imgs=d.images||[]; const seen=new Set(imgs);
      const stepImgs=(d.stepImages||[]).filter(u=>u && !seen.has(u));
      return n+imgs.length+stepImgs.length;
    },0);
    const diaryPhotos=(state.diary||[]).reduce((n,d)=>n+((d.photos||[]).length),0);
    const wall=(state.wallImages||[]).length;
    el.textContent='日记 '+state.diary.length+' 篇（照片 '+diaryPhotos+' 张） · 成果墙上传 '+wall+' 张 · 菜品图片 '+images+' 张 · 剩菜 '+state.leftovers.length+' 条。媒体文件保存在本机图片目录；完整备份会打包本地照片原图，立即备份/自动快照不含原图。';
    const rec = $('#dataSafetyRecovery');
    if(rec) rec.textContent = (typeof idbRecoveryText === 'function') ? idbRecoveryText() : '本次启动未触发 IndexedDB 回退或修复。';
  }
  $('#leftoverAdd') && ($('#leftoverAdd').onclick=openLeftoverForm);
  $('#exportRecipes') && ($('#exportRecipes').onclick=exportRecipesCsv);
  $('#exportShopping') && ($('#exportShopping').onclick=exportShoppingTxt);
  $('#exportDiag') && ($('#exportDiag').onclick=exportDiagnostics);
  $('#dataSafetyRefresh') && ($('#dataSafetyRefresh').onclick=renderDataSafety);
  $('#copyIdbRecovery') && ($('#copyIdbRecovery').onclick=copyIdbRecoveryRecord);


  window.onNativeShortcut = function(kind){
    try{
      if(kind === 'shop'){
        const b=[...document.querySelectorAll('[data-view]')].find(x=>x.dataset.view==='shop'); if(b) b.click();
      }else if(kind === 'cook'){
        const b=[...document.querySelectorAll('[data-view]')].find(x=>x.dataset.view==='lib'); if(b) b.click();
        const dish=(state.dishes||[])[0];
        if(dish && typeof openCookMode==='function') setTimeout(()=>openCookMode(dish.id), 250);
        else toast('还没有菜品');
      }
    }catch(e){ reportMenuError('menu-modules', e); }
  };


  function relocateCard(id, viewId, title){
    const card=document.getElementById(id); const view=document.getElementById(viewId);
    if(!card || !view) return;
    card.classList.remove('tools-card'); card.removeAttribute('data-tool-group'); card.hidden=false;
    card.classList.add('subpanel-card');
    card.style.marginTop='12px';
    if(title && !card.dataset.relocatedTitle){ card.dataset.relocatedTitle='1'; }
    if(!view.contains(card)) view.appendChild(card);
  }
  function relocateToolCards(){
    relocateCard('schedCard','v-timer');
    relocateCard('memoTodoCard','v-memo');
    relocateCard('leftoverCard','v-shop');
  }

  let toolPanelHome = null;
  function renderPanelFeature(id){
    try{
      if(id==='schedCard') renderSchedPicker();
      if(id==='memoTodoCard') renderMemoTodos();
      if(id==='leftoverCard') renderLeftovers();
      if(id==='drinkLibraryCard' && window.MenuDrinks && MenuDrinks.renderDrinkLibrary) MenuDrinks.renderDrinkLibrary();
    }catch(e){ reportMenuError('menu-modules', e); }
  }
  function openToolPanel(id){
    const card=document.getElementById(id);
    const overlay=document.getElementById('toolPanelOverlay');
    const body=document.getElementById('toolPanelBody');
    if(!card || !overlay || !body){ toast('这个功能暂不可用'); return; }
    restoreToolPanel();
    toolPanelHome={ card, parent:card.parentElement, next:card.nextSibling };
    card.hidden=false; card.classList.remove('tools-card'); card.style.display='block'; card.style.margin='0';
    body.innerHTML=''; body.appendChild(card);
    const title=document.getElementById('toolPanelTitle');
    if(title){ const h=card.querySelector('h4'); title.textContent=h?h.textContent.trim():'工具'; }
    overlay.hidden=false;
    renderPanelFeature(id);
    body.scrollTop=0;
  }
  function restoreToolPanel(){
    if(!toolPanelHome) return;
    const h=toolPanelHome; toolPanelHome=null;
    try{
      if(h.next && h.next.parentNode===h.parent) h.parent.insertBefore(h.card,h.next);
      else h.parent.appendChild(h.card);
      h.card.style.margin='';
    }catch(e){ reportMenuError('menu-modules', e); }
  }
  function closeToolPanel(){
    const overlay=document.getElementById('toolPanelOverlay');
    if(!overlay || overlay.hidden) return false;
    overlay.hidden=true;
    restoreToolPanel();
    return true;
  }
  window.closeToolPanel=closeToolPanel;
  window.openToolPanel=openToolPanel;
  window.restoreToolPanel=restoreToolPanel;
  function resetViewSubpanel(viewId){
    const id = String(viewId || '').replace(/^v-/, '');
    const view = document.getElementById('v-' + id);
    if(!view) return;
    view.classList.remove('subpanel-on');
    const bar = view.querySelector('.view-subnav');
    if(bar){
      bar.querySelectorAll('button').forEach((b, i)=>{
        const on = i === 0;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    view.querySelectorAll(':scope > .subpanel-card').forEach(c=>{ c.hidden = false; });
  }
  function initViewSubnavs(){
    const close=document.getElementById('toolPanelClose');
    if(close) close.onclick=()=>{ closeToolPanel(); };
    document.querySelectorAll('.view-subnav [data-panel]').forEach(btn=>{
      btn.onclick=()=>{
        const bar=btn.parentElement;
        const view=btn.closest('.view');
        bar.querySelectorAll('button').forEach(b=>{
          b.classList.toggle('on', b===btn);
          b.setAttribute('aria-pressed', b===btn ? 'true' : 'false');
        });
        const id=String(btn.dataset.panel||'').trim();
        closeToolPanel();
        if(!view) return;
        if(!id){
          view.classList.remove('subpanel-on');
          view.querySelectorAll(':scope > .subpanel-card').forEach(c=>{ c.hidden = false; });
          return;
        }
        const card=document.getElementById(id);
        if(!card){ toast('这个功能暂不可用'); return; }
        view.querySelectorAll(':scope > .subpanel-card').forEach(c=>{ c.hidden = c !== card; });
        card.hidden=false;
        view.classList.add('subpanel-on');
        renderPanelFeature(id);
        try{ view.scrollIntoView({ block:'start', behavior:'smooth' }); }catch(e){ reportMenuError('menu-modules', e); }
      };
    });
    document.querySelectorAll('.view-subnav').forEach(bar=>{
      bar.querySelectorAll('button').forEach((b, i)=> b.setAttribute('aria-pressed', i === 0 ? 'true' : 'false'));
    });
  }
  /* @deprecated v3.145: legacy window.mm* bridge aliases kept for compatibility; evaluate removal in next major (v4). Prefer Menu* module exports. */
  window.mmResetViewSubpanel = resetViewSubpanel;

  window.mmRenderAll = renderAll;
  window.mmSyncUpload = syncUpload;
  window.mmGetSyncUploading = ()=>syncUploading;
  window.mmSyncAutoUpload = syncAutoUpload;
  window.mmBuildSchedule = buildSchedule;
  window.mmRenderMemoTags = renderMemoTags;
  window.mmSyncPackage = buildSyncPackage;
  window.mmMergeSync = mergeSyncPackage;
  window.mmBuildSchedule = buildSchedule;
  window.mmSetScheduleDishes = ids=>{ schedSelected = new Set(Array.isArray(ids) ? ids.slice(0,8) : []); renderSchedPicker(); };
  window.mmOpenScheduler = openScheduler;
  window.mmRenderAnalytics = renderAnalytics;
  if(state.cookingSession && state.cookingSession.status === 'running'){ startSchedTicker(); syncCookingAlarm(); }
  try{ window.trackSyncChanges(); }catch(e){ reportMenuError('menu-modules', e); }
  document.querySelectorAll('[data-view="tools"]').forEach(el=>el.addEventListener('click', ()=>setTimeout(renderAll, 60)));
  document.querySelector('[data-settings-tab="data"]')?.addEventListener('click', ()=>setTimeout(syncInfo, 60));
  try{ relocateToolCards(); }catch(e){ try{ log.error('整理功能卡片失败: '+(e.message||e)); }catch(_){ reportMenuError('menu-modules', _); } }
  try{ initViewSubnavs(); window.__toolPanelsBound=true; }catch(e){ try{ log.error('工具二级菜单初始化失败: '+(e.message||e)); }catch(_){ reportMenuError('menu-modules', _); } }
  try{ renderAll(); }catch(e){ try{ console.error('模块渲染失败', e); }catch(_){ reportMenuError('menu-modules', _); } try{ log.error('模块渲染失败: '+(e.message||e)); }catch(_){ reportMenuError('menu-modules', _); } }

  try{ if(document.readyState !== 'loading') renderSyncConflicts(); }catch(_e){ reportMenuError('menu-modules', _e); }
})();
