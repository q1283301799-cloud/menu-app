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
    save();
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
        try{ if(card) card.scrollIntoView({ block:'center', behavior:'smooth' }); }catch(e){}
        const first = document.querySelector('#schedDishPick [data-sched-dish]');
        if(first) setTimeout(()=>{ try{ first.focus(); }catch(e){} }, 260);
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
        save(); startSchedTicker(); syncCookingAlarm(); renderSchedulerModal();
      }else if(s.status === 'running'){
        s.status = 'paused';
        s.pausedAt = Date.now();
        save(); stopSchedTicker(); syncCookingAlarm(); renderSchedulerModal();
      }else if(s.status === 'paused'){
        const paused = Date.now() - (s.pausedAt || Date.now());
        s.startAt += paused; s.pausedAt = 0; s.status = 'running';
        save(); startSchedTicker(); syncCookingAlarm(); renderSchedulerModal();
      }
    };
    $('#schedDiscard').onclick = async ()=>{
      const ok = await confirmDanger('取消调度', '会清除当前调度任务。', '取消调度');
      if(!ok) return;
      stopSchedTicker(); state.cookingSession = null; syncCookingAlarm(); save(); closeModal(); renderSchedPicker(); toast('已取消调度');
    };
    renderSchedulerModal();
    if(s.status === 'running'){ startSchedTicker(); syncCookingAlarm(); }
  }

  function syncCookingAlarm(){
    try{
      const s = state.cookingSession;
      if(window.AndroidBridge && AndroidBridge.setKeepScreenOn) AndroidBridge.setKeepScreenOn(!!s && s.status === 'running');
      if(!s || s.status !== 'running' || !window.AndroidBridge || !AndroidBridge.startCookingAlarm){
        if(window.AndroidBridge && AndroidBridge.stopCookingAlarm){ try{ AndroidBridge.stopCookingAlarm(); }catch(e){} }
        return;
      }
      AndroidBridge.startCookingAlarm(JSON.stringify({
        sessionId: s.id, startAt: s.startAt, totalSeconds: s.totalSeconds,
        tasks: (s.tasks||[]).map(t=>({dishName:t.dishName, endOffset:t.endOffset, text:t.text}))
      }));
    }catch(e){}
  }

  function startSchedTicker(){
    stopSchedTicker();
    schedTicker = setInterval(()=>{
      const s = state.cookingSession;
      if(!s || s.status !== 'running'){ stopSchedTicker(); return; }
      renderSchedulerModal();
      if(Date.now() - s.startAt >= s.totalSeconds * 1000){
        s.status = 'done'; s.finishedAt = new Date().toISOString(); save(); stopSchedTicker(); syncCookingAlarm();
        const doneAt = new Date();
        const date = today();
        if(!Array.isArray(state.cookHistory)) state.cookHistory = [];
        s.dishIds.forEach(id=>{
          const d = (state.dishes || []).find(x=>x.id===id);
          if(!d) return;
          d.cookCount = (Number(d.cookCount) || 0) + 1;
          d.lastCookedAt = date;
          state.cookHistory.push({ id:uidSafe(), dishId:d.id, dishName:d.name, date, at:doneAt.toISOString(), servings:2 });
          if(typeof createDiaryDraft === 'function'){ try{ createDiaryDraft(d, s.id); }catch(e){} }
        });
        if(state.cookHistory.length > 300) state.cookHistory = state.cookHistory.slice(-300);
        save();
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
      if(window.AndroidBridge && AndroidBridge.saveFileEx){ AndroidBridge.saveFileEx(name, utf8ToBase64(csv), 'download'); toast('已提交保存 CSV'); }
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
    }catch(e){}
  }

  /* ---------------- LAN sync + tombstones ---------------- */
  const SYNC_ENTITIES = ['dishes','memos','diary','wallImages','pantry','pantryLog','leftovers','profiles','cookHistory','dietEvents'];
  function ensureSyncState(){
    ensureState();
    if(!state.sync || typeof state.sync !== 'object') state.sync = { deviceId:'', tombstones:[] };
    if(!state.sync.deviceId){
      state.sync.deviceId = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,8);
    }
    if(!Array.isArray(state.sync.tombstones)) state.sync.tombstones = [];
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
            try{ window.trackSyncChanges(); }catch(e){}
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
      if(state.sync.tombstones.length > 2000) state.sync.tombstones = state.sync.tombstones.slice(-2000);
      window.__syncSnap = cur;
      if(window.AndroidBridge && appCfg.lanHost && AndroidBridge.updateLanSyncData){
        if(window.__lanHostTimer) clearTimeout(window.__lanHostTimer);
        window.__lanHostTimer = setTimeout(()=>{ try{ AndroidBridge.updateLanSyncData(JSON.stringify(buildSyncPackage(0))); }catch(e){} }, 800);
      }
    }catch(e){}
  };
  function buildSyncPackage(since){
    ensureSyncState();
    const sinceNum = Number(since) || 0;
    const pkg = { type:'menu-lan-sync', version:1, deviceId:state.sync.deviceId, sentAt:Date.now(), since:sinceNum, entities:{}, tombstones:(state.sync.tombstones||[]).filter(t=>!sinceNum || Number(t.at)>sinceNum).slice(-2000) };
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
  function mergeArrayBySync(key, remoteList){
    if(!Array.isArray(remoteList)) return 0;
    if(!Array.isArray(state[key])) state[key] = [];
    const map = new Map(state[key].map(x=>[x && x.id, x]));
    let n = 0;
    remoteList.forEach(r=>{
      if(!r || !r.id) return;
      const local = map.get(r.id);
      if(!local){ state[key].push(Object.assign({}, r)); n++; return; }
      if((Number(r.syncAt)||0) > (Number(local.syncAt)||0)){
        if(local.syncDevice && r.syncDevice && local.syncDevice !== r.syncDevice){
          mergeConflicts.push({entity:key,id:r.id});
          /* 双方都改过：覆盖前把本机版本另存为冲突副本，绝不静默丢数据 */
          try{
            ensureSyncState();
            if(!Array.isArray(state.sync.conflicts)) state.sync.conflicts = [];
            state.sync.conflicts.push({ id: uidSafe(), entity:key, origId:r.id, at: Date.now(), kept:'remote', local: JSON.parse(JSON.stringify(local)), remoteSyncAt: Number(r.syncAt)||0, localSyncAt: Number(local.syncAt)||0 });
            if(state.sync.conflicts.length > 50) state.sync.conflicts = state.sync.conflicts.slice(-50);
          }catch(e){}
        }
        Object.assign(local, r); n++;
      }
    });
    return n;
  }
  function mergeSyncPackage(pkg){
    if(!pkg || pkg.type !== 'menu-lan-sync') throw new Error('不是局域网同步数据');
    ensureSyncState();
    let removed = 0, added = 0;
    mergeConflicts = [];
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
      added += mergeArrayBySync(key, filtered);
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
    save();
    try{ if(typeof renderDishes==='function') renderDishes(); if(typeof renderMemos==='function') renderMemos(); if(typeof renderBody==='function') renderBody(); }catch(e){}
    return { added, removed, conflicts: mergeConflicts.length };
  }
  window.__menuSync = {
    entities: SYNC_ENTITIES,
    buildPackage: buildSyncPackage,
    mergePackage: mergeSyncPackage,
    mergeArray: mergeArrayBySync,
    ensure: ensureSyncState
  };
  function lanInfoText(txt){
    const el = $('#lanInfo'); if(el) el.textContent = txt;
  }
  function lanParams(){
    const ip = ($('#lanHostIp') && $('#lanHostIp').value || '').trim();
    const port = Number($('#lanHostPort') && $('#lanHostPort').value) || 0;
    const token = ($('#lanToken') && $('#lanToken').value || '').trim();
    if(!ip || !port || !token) throw new Error('请填写主机 IP、端口和配对码');
    return { ip, port, token };
  }
  $('#lanStart') && ($('#lanStart').onclick = ()=>{
    try{
      if(typeof apiEnabled === 'function' && !apiEnabled('lan')) throw new Error('局域网服务已在 API 管理中心停用');
      if(!window.AndroidBridge || !AndroidBridge.startLanSync){ toast('当前环境不支持局域网主机'); return; }
      const info = JSON.parse(AndroidBridge.startLanSync());
      if(!info.ok){ toast('启动失败：' + (info.error||'')); return; }
      AndroidBridge.updateLanSyncData(JSON.stringify(buildSyncPackage(0)));
      appCfg.lanHost = info; saveCfg();
      $('#lanHostIp').value = info.ip; $('#lanHostPort').value = info.port; $('#lanToken').value = info.token;
      lanInfoText('主机已开启：' + info.ip + ':' + info.port + ' · 配对码 ' + info.token.slice(0,8) + '…');
      toast('局域网主机已开启');
    }catch(e){ toast('开启失败：' + (e.message||e)); }
  });
  $('#lanStop') && ($('#lanStop').onclick = ()=>{
    try{ AndroidBridge && AndroidBridge.stopLanSync && AndroidBridge.stopLanSync(); }catch(e){}
    appCfg.lanHost = null; saveCfg();
    lanInfoText('局域网主机已停止');
  });
  $('#lanConnect') && ($('#lanConnect').onclick = async ()=>{
    try{
      if(typeof apiEnabled === 'function' && !apiEnabled('lan')) throw new Error('局域网服务已在 API 管理中心停用');
      const { ip, port, token } = lanParams();
      const sinceKey = 'lanSince:' + ip + ':' + port;
      const since = Number(appCfg[sinceKey] || 0);
      const url = `http://${ip}:${port}/sync?token=${encodeURIComponent(token)}&since=${since}`;
      lanInfoText('正在连接 ' + ip + ':' + port + '…');
      const ac = new AbortController();
      const timer = setTimeout(()=>ac.abort(), 8000);
      const res = await fetch(url, { cache:'no-store', signal:ac.signal }).finally(()=>clearTimeout(timer));
      const pkg = await res.json();
      if(!pkg || !pkg.entities) throw new Error(pkg.error || '主机返回数据无效');
      const merged = mergeSyncPackage(pkg);
      appCfg[sinceKey] = pkg.sentAt || Date.now();
      appCfg.lanHost = { ip, port, token }; saveCfg();
      const pushKey = 'lanPushSince:' + ip + ':' + port;
      const pushSince = Number(appCfg[pushKey] || 0);
      const localPkg = buildSyncPackage(pushSince);
      const ac2 = new AbortController();
      const t2 = setTimeout(()=>ac2.abort(), 10000);
      await fetch(`http://${ip}:${port}/sync?token=${encodeURIComponent(token)}`, {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(localPkg), signal:ac2.signal
      }).finally(()=>clearTimeout(t2));
      appCfg[pushKey] = localPkg.sentAt; saveCfg();
      lanInfoText('同步完成：合并 ' + merged.added + ' 条，删除 ' + merged.removed + ' 条，冲突 ' + (merged.conflicts||0) + ' 条；已增量推送本机数据');
      toast('局域网同步完成');
    }catch(e){ lanInfoText('同步失败：' + (e.message||e)); toast('局域网同步失败'); }
  });
  $('#lanApplyPending') && ($('#lanApplyPending').onclick = ()=>{
    try{
      if(!window.AndroidBridge || !AndroidBridge.getLanSyncPending){ toast('当前环境不支持'); return; }
      const text = AndroidBridge.getLanSyncPending();
      if(!text || text === '{"ok":true,"empty":true}'){ toast('没有待应用的数据'); return; }
      const pkg = JSON.parse(text);
      const merged = mergeSyncPackage(pkg);
      if(window.AndroidBridge.updateLanSyncData) AndroidBridge.updateLanSyncData(JSON.stringify(buildSyncPackage(0)));
      toast('已应用：合并 ' + merged.added + ' 条，删除 ' + merged.removed + ' 条');
    }catch(e){ toast('应用失败：' + (e.message||e)); }
  });

  function syncInfo(){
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
      appCfg.syncLastAt = Date.now(); saveCfg(); syncInfo();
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
      const ok = await confirmDanger('合并同步', '将把云端中本机不存在的记录合并进来，同 ID 冲突时保留本机版本' + (mediaCount ? '；并恢复云端打包的 ' + mediaCount + ' 个媒体（图片/视频等）' : '') + '。确定继续？', '合并');
      if(!ok) return;
      let added = 0;
      let mediaInfo = null;
      if(mediaCount && typeof window.__menuRestoreMediaFiles === 'function'){
        toast('正在恢复云端媒体（' + mediaCount + ' 个）…');
        try{ mediaInfo = await window.__menuRestoreMediaFiles(remote.mediaFiles); }catch(e){ log.warn('恢复云端媒体失败: ' + (e.message||e)); }
      }
      if(Array.isArray(remote.booksContent)){
        for(const b of remote.booksContent){ try{ if(b && b.id && typeof window.putBookContent === 'function') await window.putBookContent(b.id, b.content, b.name); }catch(e){} }
      }
      if(Array.isArray(remote.musicContent)){
        for(const m of remote.musicContent){ try{ if(m && m.id && typeof window.putMusicData === 'function') await window.putMusicData(m.id, window.base64ToArrayBuffer(m.data), m.name); }catch(e){} }
      }
      const mergeList = (key, remoteList)=>{
        if(!Array.isArray(remoteList)) return;
        if(!Array.isArray(state[key])) state[key] = [];
        const ids = new Set(state[key].map(x=>x && x.id).filter(Boolean));
        remoteList.forEach(x=>{ if(x && x.id && !ids.has(x.id)){ state[key].push(x); ids.add(x.id); added++; } });
      };
      ['dishes','memos','pantry','profiles','books','music','cookHistory','leftovers','nutritionLibrary','diary','wallImages'].forEach(k=>mergeList(k, remote[k]));
      if(remote.body && remote.body.records && state.body){
        const keys = new Set((state.body.records||[]).map(r=>r.memberId+'|'+r.date));
        (remote.body.records||[]).forEach(r=>{ const k=r.memberId+'|'+r.date; if(!keys.has(k)){ state.body.records.push(r); keys.add(k); added++; } });
      }
      if(typeof window.__menuNormalizeMediaUrls === 'function') window.__menuNormalizeMediaUrls(new Set((mediaInfo && mediaInfo.videoNames) || []));
      save(); if(typeof renderDishes==='function') renderDishes(); if(typeof renderMemos==='function') renderMemos(); if(typeof renderBody==='function') renderBody();
      try{ if(typeof renderAll === 'function') renderAll(); }catch(e){}
      appCfg.syncLastAt = Date.now(); saveCfg(); syncInfo();
      toast('合并完成：新增 ' + added + ' 条记录' + (mediaInfo ? '，恢复媒体 ' + mediaInfo.restored + ' 个' + (mediaInfo.failed ? '（失败 ' + mediaInfo.failed + '）' : '') : ''));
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
    try{ if(window.AndroidBridge && AndroidBridge.getRestoreTreeName) name = AndroidBridge.getRestoreTreeName() || ''; }catch(e){}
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
    try{ if(window.AndroidBridge && AndroidBridge.clearRestoreTree) AndroidBridge.clearRestoreTree(); }catch(e){}
    updateRestoreTreeUI(); toast('已清除公共恢复目录');
  };
  const restoreCopy = document.getElementById('restorePublicCopy');
  if(restoreCopy) restoreCopy.onchange = ()=>{ appCfg.restorePublicCopy = !!restoreCopy.checked; saveCfg(); };
  const baiduInfo = document.getElementById('baiduInfo');
  if(baiduInfo) baiduInfo.onclick = ()=>{
    openModal(`<h3>百度网盘接入条件</h3>
      <div class="backup-info" style="line-height:1.8">当前状态：<b>未接入</b>，未完成真实授权与上传下载验收。</div>
      <p style="font-size:13px;line-height:1.75">正式接入需要：</p>
      <ol style="font-size:13px;line-height:1.75;padding-left:20px">
        <li>在百度网盘开放平台创建应用，获得 AppKey / SecretKey，并完成开发者认证与审核。</li>
        <li>申请网盘文件读写、上传、下载、列表、删除等实际权限，确认当前账号可用的接口与配额。</li>
        <li>配置官方 OAuth 回调地址，由 Android 原生层安全保存 Access Token / Refresh Token。</li>
        <li>按官方 API 完成授权、刷新、分片上传、下载授权、错误码与限流处理。</li>
        <li>通过真实账号上传下载与跨设备恢复验收后，才能标记为可用。</li>
      </ol>
      <p class="hint">未配置真实凭据前，本应用不会伪造百度网盘授权、上传进度或“上传成功”。当前可用方案：完整备份文件通过系统网盘/分享保存，再在新设备恢复。</p>
      <div class="actions"><button class="btn primary" onclick="closeModal()" type="button">知道了</button></div>`);
  };
  updateRestoreTreeUI();
  if(typeof updateBackupHistoryUI === 'function') updateBackupHistoryUI();

  /* ---------------- boot ---------------- */
  function renderAll(){
    ensureState(); renderSchedPicker(); renderAnalytics(); renderMemoTodos(); renderMemoTags(); renderLeftovers(); renderDiaryPage(); renderAchievementWall(); renderDataSafety(); syncInfo(); if(typeof updateBackupHistoryUI === 'function') updateBackupHistoryUI(); if(typeof window.mm3114Refresh === 'function'){ try{ window.mm3114Refresh(); }catch(e){} }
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
      save(); renderMemoTodos(); if(typeof renderMemos==='function') renderMemos();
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
    $('#dietEventSave').onclick=()=>{ ensureState(); state.dietEvents.push({id:uidSafe(),type:$('#dietEventType').value,timestamp:Date.now(),ingredient:$('#dietEventIngredient').value.trim().slice(0,50),amount:$('#dietEventAmount').value.trim().slice(0,30),cost:Math.max(0,Number($('#dietEventCost').value)||0),memberId:null,sourceId:''}); if(state.dietEvents.length>2000) state.dietEvents=state.dietEvents.slice(-2000); save(); closeModal(); renderAnalytics(); toast('已记录'); };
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
    box.querySelectorAll('[data-left-eat]').forEach(b=>b.onclick=()=>{ const l=state.leftovers.find(x=>x.id===b.dataset.leftEat); if(!l)return; const used=Math.min(1, Number(l.portions)||1); l.portions=Math.max(0,(l.portions||1)-1); if(typeof window.MenuInventory!=='undefined' && window.MenuInventory && typeof window.MenuInventory.logLeftoverUse==='function'){ try{ window.MenuInventory.logLeftoverUse(l,'eat',used); }catch(e){} } if(l.portions<=0) state.leftovers=state.leftovers.filter(x=>x.id!==l.id); save(); renderLeftovers(); });
    box.querySelectorAll('[data-left-tonight]').forEach(b=>b.onclick=()=>{ const id=b.dataset.leftTonight; let r=null; if(window.MenuInventory && typeof window.MenuInventory.addLeftoverToTonight==='function'){ try{ r=window.MenuInventory.addLeftoverToTonight(id); }catch(e){ toast('加入今晚失败：'+(e.message||e)); return; } } if(r && r.ok){ toast(r.idempotent ? '这道剩菜今晚已经安排过了' : '已加入今晚菜单'); save(); renderLeftovers(); } else if(r && r.reason==='no_dish'){ toast('这条剩菜没有关联菜品，无法加入今晚'); } });
    box.querySelectorAll('[data-left-del]').forEach(b=>b.onclick=()=>{ state.leftovers=state.leftovers.filter(x=>x.id!==b.dataset.leftDel); save(); renderLeftovers(); });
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
    $('#leftSave').onclick=()=>{ const d=(state.dishes||[]).find(x=>x.id===$('#leftDish').value); if(!d)return; state.leftovers.push({id:uidSafe(),dishId:d.id,dishName:d.name,portions:Math.max(1,Number($('#leftPortions').value)||1),expiry:$('#leftExpiry').value,createdAt:Date.now()}); save(); closeModal(); renderLeftovers(); toast('已记录'); };
  }
  function exportText(name,text,kind){
    try{
      if(window.AndroidBridge && AndroidBridge.saveFileEx){ AndroidBridge.saveFileEx(name, utf8ToBase64(text), kind||'download'); }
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
    const diag={version:(typeof APP_VERSION_FALLBACK!=='undefined'?APP_VERSION_FALLBACK:''),generatedAt:new Date().toISOString(),counts:{dishes:(state.dishes||[]).length,memos:(state.memos||[]).length},errors:(typeof errorHistory!=='undefined'?errorHistory:[]).slice(-50),ua:navigator.userAgent};
    exportText('诊断包_'+today()+'.json',JSON.stringify(diag,null,2),'download');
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
  }
  $('#leftoverAdd') && ($('#leftoverAdd').onclick=openLeftoverForm);
  $('#exportRecipes') && ($('#exportRecipes').onclick=exportRecipesCsv);
  $('#exportShopping') && ($('#exportShopping').onclick=exportShoppingTxt);
  $('#exportDiag') && ($('#exportDiag').onclick=exportDiagnostics);
  $('#dataSafetyRefresh') && ($('#dataSafetyRefresh').onclick=renderDataSafety);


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
    }catch(e){}
  };


  /* ---------------- v3.113 烹饪日记 ---------------- */
  function ensureDiaryState(){
    if(!Array.isArray(state.diary)) state.diary = [];
    if(!Array.isArray(state.wallImages)) state.wallImages = [];
    if(!state.diary.every(d=>d && typeof d === 'object' && d.id)) state.diary = state.diary.map(d=>d && typeof d === 'object' && d.id ? d : { id:uidSafe(), date:today(), title:'烹饪日记', dishName:'', cookTime:0, rating:0, content:'', photos:[], createdAt:Date.now(), updatedAt:Date.now() });
  }
  let diaryDraftPhotos = [];
  let diaryPhotoWaiter = null, diaryPhotoQueue = Promise.resolve(), diaryPhotoIgnoreUntil = 0;
  // v3.131: Android 原生 SAF 选图统一调度（成果墙/烹饪日记共用；桌面端仍走既有文件输入/桌面桥）
  let nativeImagePickJob = null;
  function nativeImagePickAvailable(){
    return !!(window.AndroidBridge && AndroidBridge.isDesktop !== true && typeof AndroidBridge.pickImage === 'function');
  }
  function beginNativeImagePick(job){
    if(nativeImagePickJob) return false;
    nativeImagePickJob = job || {};
    window.__nativeImagePickSink = function(name, url, size){
      const cur = nativeImagePickJob;
      if(!cur) return;
      if(typeof cur.onPicked === 'function') cur.onPicked(name || '', url || '', size || 0);
    };
    try{
      AndroidBridge.pickImage();
      return true;
    }catch(e){
      nativeImagePickJob = null;
      window.__nativeImagePickSink = null;
      if(job && typeof job.onError === 'function') job.onError(e);
      return false;
    }
  }
  window.onNativeImagePickDone = function(okCount, failCount, errorMsg){
    const job = nativeImagePickJob;
    nativeImagePickJob = null;
    window.__nativeImagePickSink = null;
    if(job && typeof job.onDone === 'function') job.onDone(Number(okCount) || 0, Number(failCount) || 0, String(errorMsg || ''));
  };
  window.onNativeDiaryPhoto = function(url){
    if(Date.now() < diaryPhotoIgnoreUntil) return;
    const w = diaryPhotoWaiter; diaryPhotoWaiter = null; if(w) w(url || '');
  };
  function saveDiaryPhotoData(dataUrl){
    if(!(window.AndroidBridge && AndroidBridge.saveDiaryPhoto)) return Promise.resolve(dataUrl);
    const run = async ()=>{
      const wait = diaryPhotoIgnoreUntil - Date.now();
      if(wait > 0) await new Promise(r=>setTimeout(r, wait + 20));
      return await new Promise(resolve=>{
        let settled = false, timer = null;
        const finish = (url, timedOut)=>{
          if(settled) return; settled = true; if(timer) clearTimeout(timer); diaryPhotoWaiter = null;
          if(timedOut){ diaryPhotoIgnoreUntil = Date.now() + 5000; try{ log.warn('日记照片保存超时'); }catch(e){} }
          resolve(url || '');
        };
        diaryPhotoWaiter = (url)=>finish(url, false);
        try{
          const ret = AndroidBridge.saveDiaryPhoto(dataUrl);
          // v3.130: 异步桥返回失败对象/抛错时立即结束，不再白等 15 秒超时
          if(ret && typeof ret.then === 'function') ret.then(res=>{
            if(res === false || res === null || (res && typeof res === 'object' && res.ok === false)) finish('', false);
          }, ()=>finish('', false));
        }catch(e){ finish('', false); }
        if(!settled) timer = setTimeout(()=>finish('', true), 15000);
      });
    };
    const p = diaryPhotoQueue.then(run, run);
    diaryPhotoQueue = p.catch(()=>{});
    return p;
  }
  function diaryListSorted(){
    ensureDiaryState();
    return (state.diary || []).slice().sort((a,b)=>String(b.date || '').localeCompare(String(a.date || '')) || (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
  }
  function diaryStatsCompute(){
    const list = diaryListSorted();
    const avg = list.length ? (list.reduce((s,d)=>s + (Number(d.rating) || 0), 0) / list.filter(d=>Number(d.rating) > 0).length || 0) : 0;
    const rated = list.filter(d=>Number(d.rating) > 0);
    const avgTaste = rated.length ? (rated.reduce((s,d)=>s + Number(d.rating), 0) / rated.length).toFixed(1) : '--';
    const dishCount = {};
    list.forEach(d=>{ const n = String(d.dishName || '').trim(); if(n) dishCount[n] = (dishCount[n] || 0) + 1; });
    const top = Object.keys(dishCount).sort((a,b)=>dishCount[b] - dishCount[a])[0] || '—';
    return { total:list.length, photos:list.reduce((n,d)=>n + ((d.photos || []).length), 0), avgTaste, top, minutes:list.reduce((s,d)=>s + (Number(d.cookTime) || 0), 0) };
  }
  function renderDiaryEditorPhotos(){
    const box = $('#diaryEditorPhotos'); if(!box) return;
    if(!diaryDraftPhotos.length){ box.innerHTML = '<span class="hint" style="margin:0">还没有照片，点上方「添加照片」</span>'; return; }
    box.innerHTML = diaryDraftPhotos.map((url, i)=>`<div class="diary-editor-photo"><img src="${esc(url)}" alt="日记照片 ${i+1}"><button type="button" data-diary-photo-del="${i}" aria-label="删除照片 ${i+1}">×</button></div>`).join('');
    box.querySelectorAll('[data-diary-photo-del]').forEach(b=>b.onclick=()=>{ diaryDraftPhotos.splice(Number(b.dataset.diaryPhotoDel), 1); renderDiaryEditorPhotos(); });
  }
  function openDiaryEditor(id){
    ensureDiaryState();
    const d = id ? state.diary.find(x=>x.id === id) : null;
    diaryDraftPhotos = d && Array.isArray(d.photos) ? d.photos.slice(0, 9) : [];
    const dishes = state.dishes || [];
    const dishOptions = '<option value="">自定义 / 暂不关联菜品</option>' + dishes.map(x=>`<option value="${esc(x.id)}" ${d && d.dishId === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
    openModal(`<h3>${d ? '编辑日记' : '写烹饪日记'}</h3>
      <label>日期<input type="date" id="diaryDate" value="${esc((d && d.date) || today())}"></label>
      <label>标题<input type="text" id="diaryTitle" maxlength="100" value="${esc((d && d.title) || '')}" placeholder="例如：周末红烧肉"></label>
      <label>关联菜品<select id="diaryDish">${dishOptions}</select></label>
      <label>菜名（未关联菜品时填写）<input type="text" id="diaryDishName" maxlength="100" value="${esc((d && d.dishName) || '')}" placeholder="例如：红烧肉"></label>
      <div class="rand-fields" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">
        <label>耗时（分钟）<input type="number" id="diaryCookTime" min="0" max="1440" step="1" value="${Number(d && d.cookTime) || 0}"></label>
        <label>评分（0–5 星）<input type="number" id="diaryRating" min="0" max="5" step="1" value="${Number(d && d.rating) || 0}"></label>
      </div>
      <label>心得 / 做法记录<textarea id="diaryContent" rows="4" maxlength="5000" placeholder="今天做得怎么样？火候、调味、下次改进…">${esc((d && d.content) || '')}</textarea></label>
      <div class="row" style="margin:8px 0 0"><span class="lbl" style="margin:0">成品照片</span><span class="sp"></span><button class="btn sm" id="diaryAddPhoto" type="button">＋ 添加照片</button><input type="file" id="diaryPhotoFile" accept="image/*" multiple hidden></div>
      <div class="diary-editor-photos" id="diaryEditorPhotos"></div>
      <div class="actions"><button class="btn" id="diaryCancelBtn" type="button">取消</button><button class="btn primary" id="diarySaveBtn" type="button">保存日记</button></div>`);
    renderDiaryEditorPhotos();
    $('#diaryCancelBtn').onclick = closeModal;
    $('#diaryAddPhoto').onclick = ()=>{
      // v3.131: Android 端改走原生 SAF 选图（pickImage 支持多选，取消/失败有明确回调），不再依赖 WebView 文件输入
      if(nativeImagePickAvailable()){
        if(nativeImagePickJob) return;
        const btn = $('#diaryAddPhoto'); if(btn){ btn.disabled = true; btn.textContent = '选择图片中…'; }
        beginNativeImagePick({
          type: 'diary',
          onPicked: (name, url)=>{
            if(!url) return;
            if(!$('#diaryEditorPhotos')){ if(typeof safeDeleteImage === 'function') safeDeleteImage(url); return; }
            if(diaryDraftPhotos.length >= 9){
              toast('每篇日记最多 9 张照片');
              if(typeof safeDeleteImage === 'function') safeDeleteImage(url);
              return;
            }
            diaryDraftPhotos.push(url);
            renderDiaryEditorPhotos();
          },
          onDone: (ok, fail, err)=>{
            const b = $('#diaryAddPhoto'); if(b){ b.disabled = false; b.textContent = '＋ 添加照片'; }
            if($('#diaryEditorPhotos')) renderDiaryEditorPhotos();
            if(ok > 0) toast('已添加照片 ' + ok + ' 张' + (fail ? '，失败 ' + fail + ' 张' : ''));
            else if(fail > 0 || (err && err !== 'cancelled' && err !== 'empty')) toast('照片保存失败：' + (err || '请重试'));
          },
          onError: (e)=>{
            const b = $('#diaryAddPhoto'); if(b){ b.disabled = false; b.textContent = '＋ 添加照片'; }
            toast('无法打开图片选择器：' + ((e && e.message) || e || '未知错误'));
          }
        });
        return;
      }
      $('#diaryPhotoFile').click();
    };
    $('#diaryPhotoFile').onchange = async e=>{
      const files = Array.from(e.target.files || []); e.target.value = '';
      if(!files.length) return;
      const btn = $('#diaryAddPhoto'); if(btn){ btn.disabled = true; btn.textContent = '处理中…'; }
      let ok = 0, failed = 0;
      try{
        for(const f of files){
          if(diaryDraftPhotos.length >= 9){ toast('每篇日记最多 9 张照片'); break; }
          try{
            const data = await compressImage(f, 1000, 0.8);
            const url = await saveDiaryPhotoData(data);
            if(url){ diaryDraftPhotos.push(url); ok++; } else failed++;
          }catch(err){ failed++; }
        }
      }finally{ if(btn){ btn.disabled = false; btn.textContent = '＋ 添加照片'; } }
      renderDiaryEditorPhotos();
      if(ok) toast('已添加照片 ' + ok + ' 张' + (failed ? '，失败 ' + failed + ' 张' : ''));
      else if(failed) toast('照片保存失败，请重试');
    };
    $('#diarySaveBtn').onclick = ()=>{
      const sel = $('#diaryDish');
      const dish = dishes.find(x=>x.id === sel.value) || null;
      const dishName = dish ? dish.name : $('#diaryDishName').value.trim().slice(0, 100);
      const date = /^\d{4}-\d{2}-\d{2}$/.test($('#diaryDate').value) ? $('#diaryDate').value : today();
      const title = $('#diaryTitle').value.trim().slice(0, 100) || (dishName ? dishName + ' 烹饪日记' : '烹饪日记');
      const entry = {
        id: d ? d.id : uidSafe(),
        date, title,
        dishId: dish ? dish.id : '',
        dishName,
        cookTime: Math.max(0, Math.min(1440, Math.round(Number($('#diaryCookTime').value) || 0))),
        rating: Math.max(0, Math.min(5, Math.round(Number($('#diaryRating').value) || 0))),
        content: $('#diaryContent').value.slice(0, 5000),
        photos: diaryDraftPhotos.slice(0, 9),
        draft: false,
        sourceSessionId: (d && d.sourceSessionId) || '',
        createdAt: (d && d.createdAt) || Date.now(),
        updatedAt: Date.now()
      };
      if(d) Object.assign(d, entry); else state.diary.push(entry);
      if(state.diary.length > 2000) state.diary = state.diary.slice(-2000);
      save(); closeModal(); renderDiaryPage();
      toast('日记已保存');
    };
  }
  function createDiaryDraft(d, sessionId){
    if(!d || !d.id) return null;
    ensureDiaryState();
    if(sessionId && state.diary.some(x=>x.sourceSessionId === sessionId && x.dishId === d.id)) return null;
    const entry = {
      id:uidSafe(), date:today(), title:(d.name || '菜品') + ' 烹饪日记',
      dishId:d.id, dishName:d.name || '', cookTime:Number(d.cookMinutes) || 0, rating:0,
      content:'通过并行烹饪调度完成，点击「编辑」补充今天的火候、调味和心得。',
      photos:[], draft:true, sourceSessionId:sessionId || '', createdAt:Date.now(), updatedAt:Date.now()
    };
    state.diary.push(entry);
    if(state.diary.length > 2000) state.diary = state.diary.slice(-2000);
    save();
    if(typeof renderDiaryPage === 'function') renderDiaryPage();
    return entry;
  }
  function renderDiaryPage(){
    ensureDiaryState();
    const stats = diaryStatsCompute();
    const statsBox = $('#diaryStats');
    if(statsBox){
      statsBox.innerHTML = `<div class="diary-stat"><b>${stats.total}</b><small>日记篇数</small></div>
        <div class="diary-stat"><b>${stats.photos}</b><small>成品照片</small></div>
        <div class="diary-stat"><b>${stats.avgTaste}</b><small>平均评分</small></div>
        <div class="diary-stat"><b>${esc(stats.top).slice(0, 12)}</b><small>最常做</small></div>`;
    }
    const box = $('#diaryList'); if(!box) return;
    const q = String(($('#diarySearch') && $('#diarySearch').value) || '').trim().toLowerCase();
    const filter = ($('#diaryFilter') && $('#diaryFilter').value) || 'all';
    let list = diaryListSorted();
    if(filter === 'withPhotos') list = list.filter(d=>Array.isArray(d.photos) && d.photos.length);
    if(filter === 'highRated') list = list.filter(d=>(Number(d.rating) || 0) >= 4);
    if(q) list = list.filter(d=>[d.title, d.dishName, d.content, d.date].some(v=>String(v || '').toLowerCase().includes(q)));
    if(!list.length){
      box.innerHTML = '<div class="diary-empty">' + (state.diary.length ? '没有匹配的日记' : '还没有烹饪日记。点「＋ 写日记」记录今天的菜品、照片和心得。') + '</div>';
      return;
    }
    box.innerHTML = list.map(d=>{
      const stars = d.rating ? '★'.repeat(Math.max(0, Math.min(5, Number(d.rating)))) + '☆'.repeat(5 - Math.max(0, Math.min(5, Number(d.rating)))) : '';
      const photos = Array.isArray(d.photos) ? d.photos.slice(0, 6) : [];
      return `<article class="diary-card" data-diary-id="${esc(d.id)}">
        <div class="diary-card-head"><h4>${esc(d.title || '烹饪日记')}</h4><span class="diary-date">${esc(d.date || '')}</span></div>
        <div class="wall-meta" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:11px;color:var(--faint)">
          ${d.dishName ? `<span class="wall-badge">${esc(d.dishName)}</span>` : ''}
          ${d.cookTime ? `<span>耗时 ${Number(d.cookTime)} 分钟</span>` : ''}
          ${stars ? `<span class="diary-stars" aria-label="${Number(d.rating)} 星">${stars}</span>` : ''}
          ${d.draft ? '<span class="wall-badge">草稿</span>' : ''}
        </div>
        ${photos.length ? `<div class="diary-photos">${photos.map((u, i)=>`<img src="${esc(u)}" alt="${esc(d.title || '日记')} 照片 ${i+1}" loading="lazy" decoding="async" data-diary-photo="${i}" data-diary-open="${esc(d.id)}">`).join('')}</div>` : ''}
        ${d.content ? `<div class="diary-content">${esc(d.content)}</div>` : ''}
        <div class="diary-actions">
          <button class="mini" type="button" data-diary-edit="${esc(d.id)}">编辑</button>
          <button class="mini danger" type="button" data-diary-del="${esc(d.id)}">删除</button>
        </div>
      </article>`;
    }).join('');
    box.querySelectorAll('[data-diary-edit]').forEach(b=>b.onclick=()=>openDiaryEditor(b.dataset.diaryEdit));
    box.querySelectorAll('[data-diary-del]').forEach(b=>b.onclick=async()=>{
      const entry = state.diary.find(x=>x.id === b.dataset.diaryDel); if(!entry) return;
      const ok = await confirmDanger('删除日记', '将删除《' + (entry.title || '烹饪日记') + '》，不会自动保留。', '删除');
      if(!ok) return;
      state.diary = state.diary.filter(x=>x.id !== entry.id);
      save(); renderDiaryPage(); if(typeof renderAchievementWall === 'function') renderAchievementWall();
      toast('已删除日记');
    });
    box.querySelectorAll('[data-diary-open]').forEach(img=>img.onclick=()=>{
      const entry = state.diary.find(x=>x.id === img.dataset.diaryOpen); if(!entry) return;
      const idx = Number(img.dataset.diaryPhoto) || 0;
      const url = (entry.photos || [])[idx]; if(!url) return;
      if(typeof previewWallImage === 'function') previewWallImage({ url, name:(entry.title || '日记') + ' 照片 ' + (idx + 1), type:'diary' });
    });
  }
  $('#diaryNew') && ($('#diaryNew').onclick = ()=>openDiaryEditor(null));
  // v3.130: 搜索输入防抖 80ms，连续输入不再每次按键都整表重排（筛选下拉立即生效）
  let diarySearchTimer = null;
  $('#diarySearch') && ($('#diarySearch').oninput = ()=>{ if(diarySearchTimer) clearTimeout(diarySearchTimer); diarySearchTimer = setTimeout(()=>{ diarySearchTimer = null; renderDiaryPage(); }, 80); });
  $('#diaryFilter') && ($('#diaryFilter').onchange = ()=>renderDiaryPage());

  /* ---------------- v3.113 菜品成果展示墙 ---------------- */
  let wallPhotoWaiter = null, wallPhotoQueue = Promise.resolve(), wallPhotoIgnoreUntil = 0;
  window.onNativeWallPhoto = function(url){
    if(Date.now() < wallPhotoIgnoreUntil) return;
    const w = wallPhotoWaiter; wallPhotoWaiter = null; if(w) w(url || '');
  };
  function saveWallPhotoData(dataUrl){
    if(!(window.AndroidBridge && AndroidBridge.saveWallPhoto)) return Promise.resolve(dataUrl);
    const run = async ()=>{
      const wait = wallPhotoIgnoreUntil - Date.now();
      if(wait > 0) await new Promise(r=>setTimeout(r, wait + 20));
      return await new Promise(resolve=>{
        let settled = false, timer = null;
        const finish = (url, timedOut)=>{
          if(settled) return; settled = true; if(timer) clearTimeout(timer); wallPhotoWaiter = null;
          if(timedOut){ wallPhotoIgnoreUntil = Date.now() + 5000; try{ log.warn('成果墙照片保存超时'); }catch(e){} }
          resolve(url || '');
        };
        wallPhotoWaiter = (url)=>finish(url, false);
        try{
          const ret = AndroidBridge.saveWallPhoto(dataUrl);
          // v3.130: 异步桥返回失败对象/抛错时立即结束，不再白等 15 秒超时（桌面桥未知操作、磁盘写入失败等）
          if(ret && typeof ret.then === 'function') ret.then(res=>{
            if(res === false || res === null || (res && typeof res === 'object' && res.ok === false)) finish('', false);
          }, ()=>finish('', false));
        }catch(e){ finish('', false); }
        if(!settled) timer = setTimeout(()=>finish('', true), 15000);
      });
    };
    const p = wallPhotoQueue.then(run, run);
    wallPhotoQueue = p.catch(()=>{});
    return p;
  }
  function collectAchievementItems(){
    ensureDiaryState();
    const out = [], seen = new Set();
    const push = (item)=>{ if(!item || !item.url || seen.has(item.url)) return; seen.add(item.url); out.push(item); };
    state.wallImages.forEach((w, i)=>{
      const obj = typeof w === 'string' ? { id:'', url:w, name:'菜品成果', caption:'', date:'', dishId:'', dishName:'' } : w;
      push({ id:obj.id || '', url:obj.url, name:obj.name || '菜品成果', type:'upload', caption:obj.caption || '', date:obj.date || '', dishId:obj.dishId || '', dishName:obj.dishName || '' });
    });
    (state.diary || []).forEach(d=>(d.photos || []).forEach((u, i)=>push({ id:d.id, url:u, name:(d.title || d.dishName || '烹饪') + ' 成品 ' + (i + 1), type:'diary', caption:d.content || '', date:d.date || '', dishId:d.dishId || '', dishName:d.dishName || '' })));
    (state.dishes || []).forEach(d=>(d.images || []).forEach((u, i)=>push({ id:d.id, url:u, name:(d.name || '菜品') + ' 图片 ' + (i + 1), type:'dish', caption:'', date:'', dishId:d.id, dishName:d.name || '' })));
    (state.dishes || []).forEach(d=>(d.stepImages || []).forEach((u, i)=>{ if(u) push({ id:d.id, url:u, name:(d.name || '菜品') + ' 步骤 ' + (i + 1) + ' 配图', type:'dish', caption:'', date:'', dishId:d.id, dishName:d.name || '' }); }));
    return out;
  }
  function updateWallDirInfo(){
    const el = $('#wallDirInfo'); if(!el) return;
    const has = (typeof hasNativeFolderApi === 'function') && hasNativeFolderApi();
    el.textContent = has
      ? ((nativeFolders && nativeFolders.image) ? '保存到自定义文件夹：' + nativeFolders.image + '（上传的成果图会自动另存一份）' : '未选择保存文件夹：上传后会保存到应用图片目录，可点「选择保存文件夹」指定自定义目录')
      : '当前环境不支持选择文件夹：上传后保存在本机图片目录，可直接保存/下载到系统默认下载目录';
  }
  async function archiveWallItem(item, quiet){
    if(!item || !item.url) return false;
    if(!(window.AndroidBridge && AndroidBridge.saveFileEx)) return false;
    if(!(nativeFolders && nativeFolders.image)) return false;
    try{
      if(typeof imageUrlToPayload !== 'function' || typeof safeImageName !== 'function') return false;
      const payload = await imageUrlToPayload(item.url, item.name);
      const seq = (window.__wallSaveSeq = (window.__wallSaveSeq || 0) + 1);
      const fileName = safeImageName(item.name) + '_' + TimeUtil.nowFull() + '_' + seq + '.' + payload.ext;
      await AndroidBridge.saveFileEx(fileName, payload.base64, 'image');
      if(!quiet) toast('已保存到文件夹：' + fileName);
      return true;
    }catch(e){ if(!quiet) toast('保存失败：' + (e.message || e)); return false; }
  }
  function openWallEdit(id){
    ensureDiaryState();
    const item = state.wallImages.find(w=>w && typeof w === 'object' && w.id === id);
    if(!item){ toast('找不到这条记录'); return; }
    openModal(`<h3>编辑菜品成果</h3>
      <label>菜名<input type="text" id="wallEditName" maxlength="80" value="${esc(item.name || '')}"></label>
      <label>日期<input type="date" id="wallEditDate" value="${esc(item.date || today())}"></label>
      <label>心得 / 备注<textarea id="wallEditCaption" rows="3" maxlength="500" placeholder="味道怎么样？下次怎么改进…">${esc(item.caption || '')}</textarea></label>
      <div class="actions"><button class="btn" id="wallEditCancel" type="button">取消</button><button class="btn primary" id="wallEditSave" type="button">保存</button></div>`);
    $('#wallEditCancel').onclick = closeModal;
    $('#wallEditSave').onclick = ()=>{
      item.name = $('#wallEditName').value.trim().slice(0, 80) || '菜品成果';
      item.caption = $('#wallEditCaption').value.slice(0, 500);
      item.date = /^\d{4}-\d{2}-\d{2}$/.test($('#wallEditDate').value) ? $('#wallEditDate').value : today();
      item.updatedAt = Date.now();
      save(); closeModal(); renderAchievementWall(); toast('已更新');
    };
  }
  function renderAchievementWall(){
    ensureDiaryState();
    const grid = $('#wallGrid'); if(!grid) return;
    updateWallDirInfo();
    const q = String(($('#wallSearch') && $('#wallSearch').value) || '').trim().toLowerCase();
    const filter = ($('#wallFilter') && $('#wallFilter').value) || 'all';
    const all = collectAchievementItems();
    let list = filter === 'all' ? all : all.filter(x=>x.type === filter);
    if(q) list = list.filter(x=>[x.name, x.caption, x.dishName, x.date].some(v=>String(v || '').toLowerCase().includes(q)));
    const countEl = $('#wallCount'); if(countEl) countEl.textContent = list.length ? (list.length + ' 张') : '';
    if(!list.length){
      grid.innerHTML = '<div class="wall-empty">' + (all.length ? '当前筛选下没有照片，换个分类或清空搜索试试。' : '还没有菜品成果照片。<br>点「＋ 上传菜品成果」上传成品图，也可以先写一篇带照片的烹饪日记。') + '</div>';
      return;
    }
    const badge = { upload:'我上传的', diary:'日记成品', dish:'菜品图片' };
    grid.innerHTML = list.map((item, i)=>{
      const editable = item.type === 'upload' && item.id;
      return `<article class="wall-tile">
        <img src="${esc(item.url)}" alt="${esc(item.name)}" loading="lazy" decoding="async" data-wall-open="${i}">
        <div class="wall-tile-body">
          <div class="wall-meta"><span class="wall-badge">${badge[item.type] || '照片'}</span>${item.date ? `<span>${esc(item.date)}</span>` : ''}</div>
          <b>${esc(item.name)}</b>
          ${item.caption ? `<div class="wall-caption">${esc(String(item.caption).slice(0, 140))}</div>` : ''}
          <div class="wall-actions">
            <button class="mini" type="button" data-wall-save="${i}">保存</button>
            ${editable ? `<button class="mini" type="button" data-wall-edit="${esc(item.id)}">编辑</button><button class="mini danger" type="button" data-wall-del="${esc(item.id)}">删除</button>` : ''}
          </div>
        </div>
      </article>`;
    }).join('');
    grid.querySelectorAll('[data-wall-open]').forEach(img=>img.onclick=()=>{
      const item = list[Number(img.dataset.wallOpen)]; if(!item) return;
      if(typeof previewWallImage === 'function') previewWallImage(item);
    });
    grid.querySelectorAll('[data-wall-save]').forEach(b=>b.onclick=async()=>{
      const item = list[Number(b.dataset.wallSave)]; if(!item) return;
      if(nativeFolders && nativeFolders.image && window.AndroidBridge && AndroidBridge.saveFileEx) await archiveWallItem(item);
      else if(typeof saveWallImage === 'function') await saveWallImage(item);
    });
    grid.querySelectorAll('[data-wall-edit]').forEach(b=>b.onclick=()=>openWallEdit(b.dataset.wallEdit));
    grid.querySelectorAll('[data-wall-del]').forEach(b=>b.onclick=async()=>{
      const item = state.wallImages.find(w=>w && typeof w === 'object' && w.id === b.dataset.wallDel); if(!item) return;
      const ok = await confirmDanger('删除成果图', '将从成果墙移除这张照片（不会删除图片目录里的原文件）。', '删除');
      if(!ok) return;
      state.wallImages = state.wallImages.filter(w=>!w || typeof w !== 'object' || w.id !== item.id);
      save(); renderAchievementWall(); renderDiaryPage(); if(typeof renderImageWall === 'function') renderImageWall(); toast('已删除');
    });
  }
  // v3.132: 成果墙专用的原生选图链路（独立 pickWallImages / onNativeWallImagePicked / onNativeWallImagePickDone），
  // 与菜品编辑、步骤配图、日记使用的 pickImage / onNativeImagePicked 完全分离，互不覆盖回调。
  function addNativeWallItem(name, url){
    if(!url) return false;
    try{
      ensureDiaryState();
      const item = {
        id: uidSafe(), url,
        name: String(name || '菜品成果').replace(/\.[a-z0-9]{2,6}$/i, '').slice(0, 80) || '菜品成果',
        caption: '', date: today(), dishId: '', dishName: '', createdAt: Date.now()
      };
      state.wallImages.push(item);
      if(state.wallImages.length > 500) state.wallImages = state.wallImages.slice(-500);
      const filterSel = $('#wallFilter'); if(filterSel) filterSel.value = 'upload';
      save(); renderAchievementWall(); renderDiaryPage(); if(typeof renderImageWall === 'function') renderImageWall();
      if(nativeFolders && nativeFolders.image){
        try{ const p = archiveWallItem(item, true); if(p && typeof p.catch === 'function') p.catch(()=>{}); }catch(e){}
      }
      return true;
    }catch(e){
      try{ log.warn('成果墙原生选图入库失败: ' + ((e && e.message) || e)); }catch(_){}
      if(typeof safeDeleteImage === 'function' && url) safeDeleteImage(url);
      return false;
    }
  }
  let wallNativePickActive = false, wallNativePickAdded = 0, wallNativePickFailed = 0;
  function resetWallNativePickBtn(){
    const b = $('#wallUploadBtn'); if(b){ b.disabled = false; b.textContent = '＋ 上传菜品成果'; }
  }
  window.onNativeWallImagePicked = function(name, url, size){
    if(!url){
      wallNativePickFailed++;
      try{ log.warn('成果墙图片导入失败：原生回调地址为空'); }catch(_){}
      return;
    }
    if(addNativeWallItem(name, url)) wallNativePickAdded++;
    else wallNativePickFailed++;
  };
  window.onNativeWallImagePickDone = function(status, okCount, failCount, errorMsg){
    const st = String(status || 'done');
    const ok = Math.max(Number(okCount) || 0, wallNativePickAdded);
    const fail = Math.max(Number(failCount) || 0, wallNativePickFailed);
    wallNativePickActive = false;
    resetWallNativePickBtn();
    if(st === 'cancel' || st === 'empty'){
      wallNativePickAdded = 0; wallNativePickFailed = 0;
      try{ log.info('用户取消成果墙图片选择'); }catch(_){}
      return;
    }
    if(ok > 0){
      save(); renderAchievementWall(); renderDiaryPage(); if(typeof renderImageWall === 'function') renderImageWall();
      toast('已加入成果墙 ' + ok + ' 张' + (fail ? '，失败 ' + fail + ' 张' + (errorMsg ? '（' + errorMsg + '）' : '') : (nativeFolders && nativeFolders.image ? '，已另存到自定义文件夹' : '')));
    }else if(st === 'error'){
      toast('无法打开图片选择器：' + (errorMsg || '未知错误'));
    }else if(fail > 0 || errorMsg){
      toast('图片保存失败：' + (errorMsg || '请重试'));
    }
    wallNativePickAdded = 0; wallNativePickFailed = 0;
  };
  $('#wallUploadBtn') && ($('#wallUploadBtn').onclick = ()=>{
    const btn = $('#wallUploadBtn');
    if(window.AndroidBridge && typeof AndroidBridge.pickWallImages === 'function'){
      if(wallNativePickActive) return;
      wallNativePickActive = true; wallNativePickAdded = 0; wallNativePickFailed = 0;
      if(btn){ btn.disabled = true; btn.textContent = '选择图片中…'; }
      try{
        AndroidBridge.pickWallImages();
      }catch(e){
        wallNativePickActive = false; resetWallNativePickBtn();
        toast('无法打开图片选择器：' + ((e && e.message) || e || '未知错误'));
      }
      return;
    }
    // 兼容 v3.131 及更早的原生桥（只有 pickImage、没有 pickWallImages）
    if(nativeImagePickAvailable()){
      if(nativeImagePickJob) return;
      if(btn){ btn.disabled = true; btn.textContent = '选择图片中…'; }
      let added = 0, failed = 0;
      beginNativeImagePick({
        type: 'wall',
        onPicked: (name, url)=>{ if(addNativeWallItem(name, url)) added++; else failed++; },
        onDone: (ok, fail, err)=>{
          resetWallNativePickBtn();
          const total = added || ok;
          if(total > 0){
            save(); renderAchievementWall(); renderDiaryPage(); if(typeof renderImageWall === 'function') renderImageWall();
            toast('已加入成果墙 ' + total + ' 张' + ((fail || failed) ? '，失败 ' + (fail || failed) + ' 张' : (nativeFolders && nativeFolders.image ? '，已另存到自定义文件夹' : '')));
          }else if(fail > 0 || failed > 0 || (err && err !== 'cancelled' && err !== 'empty')){
            toast('图片保存失败：' + (err || '请重试'));
          }
        },
        onError: (e)=>{
          resetWallNativePickBtn();
          toast('无法打开图片选择器：' + ((e && e.message) || e || '未知错误'));
        }
      });
      return;
    }
    const f = $('#wallFile'); if(f) f.click();
  });
  $('#wallFile') && ($('#wallFile').onchange = async e=>{
    const files = Array.from(e.target.files || []); e.target.value = '';
    if(!files.length) return;
    ensureDiaryState();
    const btn = $('#wallUploadBtn'); if(btn){ btn.disabled = true; btn.textContent = '上传处理中…'; }
    let added = 0, failed = 0;
    try{
      for(const f of files){
        try{
          const data = await compressImage(f, 1200, 0.82);
          const url = await saveWallPhotoData(data);
          if(!url){ failed++; continue; }
          const item = { id:uidSafe(), url, name:String(f.name || '菜品成果').replace(/\.[a-z0-9]{2,6}$/i, '').slice(0, 80) || '菜品成果', caption:'', date:today(), dishId:'', dishName:'', createdAt:Date.now() };
          state.wallImages.push(item);
          added++;
          if(nativeFolders && nativeFolders.image) await archiveWallItem(item, true);
        }catch(err){ failed++; log.warn('成果墙上传失败: ' + (err && err.message || err)); }
      }
      if(state.wallImages.length > 500) state.wallImages = state.wallImages.slice(-500);
    }finally{ if(btn){ btn.disabled = false; btn.textContent = '＋ 上传菜品成果'; } }
    save();
    const filterSel = $('#wallFilter'); if(filterSel) filterSel.value = 'upload';
    renderAchievementWall(); renderDiaryPage();
    if(typeof renderImageWall === 'function') renderImageWall();
    toast(added ? ('已加入成果墙 ' + added + ' 张' + (failed ? '，失败 ' + failed + ' 张' : (nativeFolders && nativeFolders.image ? '，已另存到自定义文件夹' : ''))) : '图片保存失败，请重试');
  });
  $('#wallPickDir') && ($('#wallPickDir').onclick = ()=>{
    if(typeof hasNativeFolderApi === 'function' && hasNativeFolderApi()){
      try{
        if(window.AndroidBridge.pickFolder) AndroidBridge.pickFolder('image');
        return;
      }catch(e){}
    }
    if(typeof showDirectoryPicker === 'function'){ toast('浏览器环境请在系统下载中查看保存结果'); return; }
    toast('当前环境不支持选择文件夹');
  });
  $('#wallSaveAll') && ($('#wallSaveAll').onclick = async ()=>{
    const btn = $('#wallSaveAll'); if(btn && btn.disabled) return;
    const filter = ($('#wallFilter') && $('#wallFilter').value) || 'all';
    const q = String(($('#wallSearch') && $('#wallSearch').value) || '').trim().toLowerCase();
    let list = collectAchievementItems();
    if(filter !== 'all') list = list.filter(x=>x.type === filter);
    if(q) list = list.filter(x=>[x.name, x.caption, x.dishName, x.date].some(v=>String(v || '').toLowerCase().includes(q)));
    if(!list.length){ toast('没有可保存的照片'); return; }
    if(btn){ btn.disabled = true; btn.textContent = '保存中 0/' + list.length; }
    let ok = 0;
    try{
      for(let i=0; i<list.length; i++){
        if(btn) btn.textContent = '保存中 ' + (i + 1) + '/' + list.length;
        try{
          if(nativeFolders && nativeFolders.image && window.AndroidBridge && AndroidBridge.saveFileEx) await archiveWallItem(list[i], true);
          else if(typeof saveWallImage === 'function') await saveWallImage(list[i], true);
          ok++;
        }catch(e){}
      }
    }finally{ if(btn){ btn.disabled = false; btn.textContent = '全部保存到文件夹'; } }
    toast('已保存 ' + ok + ' / ' + list.length + ' 张' + (nativeFolders && nativeFolders.image ? '到 ' + nativeFolders.image : ''));
    if(typeof renderAchievementWall === 'function') renderAchievementWall();
  });
  // v3.130: 搜索输入防抖 80ms，成果墙/日记大量图片时连续输入不再频繁整块重建 DOM
  let wallSearchTimer = null;
  $('#wallSearch') && ($('#wallSearch').oninput = ()=>{ if(wallSearchTimer) clearTimeout(wallSearchTimer); wallSearchTimer = setTimeout(()=>{ wallSearchTimer = null; renderAchievementWall(); }, 80); });
  $('#wallFilter') && ($('#wallFilter').onchange = ()=>renderAchievementWall());
  window.mmRenderDiary = renderDiaryPage;
  window.mmRenderWall = renderAchievementWall;
  window.mmUpdateWallDirInfo = updateWallDirInfo;
  window.mmOpenDiary = openDiaryEditor;
  window.mmCreateDiaryDraft = createDiaryDraft;
  window.mmDiaryPhoto = saveDiaryPhotoData;
  window.mmWallPhoto = saveWallPhotoData;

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
    }catch(e){}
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
    }catch(e){}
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
        try{ view.scrollIntoView({ block:'start', behavior:'smooth' }); }catch(e){}
      };
    });
    document.querySelectorAll('.view-subnav').forEach(bar=>{
      bar.querySelectorAll('button').forEach((b, i)=> b.setAttribute('aria-pressed', i === 0 ? 'true' : 'false'));
    });
  }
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
  try{ window.trackSyncChanges(); }catch(e){}
  document.querySelectorAll('[data-view="tools"]').forEach(el=>el.addEventListener('click', ()=>setTimeout(renderAll, 60)));
  document.querySelector('[data-settings-tab="data"]')?.addEventListener('click', ()=>setTimeout(syncInfo, 60));
  try{ relocateToolCards(); }catch(e){ try{ log.error('整理功能卡片失败: '+(e.message||e)); }catch(_){} }
  try{ initViewSubnavs(); window.__toolPanelsBound=true; }catch(e){ try{ log.error('工具二级菜单初始化失败: '+(e.message||e)); }catch(_){} }
  try{ renderAll(); }catch(e){ try{ console.error('模块渲染失败', e); }catch(_){} try{ log.error('模块渲染失败: '+(e.message||e)); }catch(_){} }
})();
