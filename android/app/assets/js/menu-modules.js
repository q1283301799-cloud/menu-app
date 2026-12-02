/* Menu App 4.0 modules: diary, scheduler, graph, analytics, manual sync.
   Loaded after index.html main script. Uses existing global state/helpers. */
(function(){
  const $ = s=>document.querySelector(s);
  const $$ = s=>Array.from(document.querySelectorAll(s));
  const today = ()=> (window.TimeUtil && TimeUtil.today) ? TimeUtil.today() : new Date().toISOString().slice(0,10);
  const safe = v=>String(v == null ? '' : v);
  const uidSafe = ()=> (typeof uid === 'function' ? uid() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2,7));

  function ensureState(){
    if(!Array.isArray(state.diary)) state.diary = [];
    if(!Array.isArray(state.dietEvents)) state.dietEvents = [];
    if(!state.cookingSession) state.cookingSession = null;
  }
  function getDiary(){
    ensureState();
    return state.diary;
  }

  /* ---------------- cooking diary ---------------- */
  function diaryById(id){ return getDiary().find(d=>d.id === id) || null; }
  function createDiaryDraft(dish, servings, sessionId){
    if(!dish || !dish.id) return null;
    ensureState();
    if(sessionId && state.diary.some(x=>x.sourceSession === sessionId && x.dishId === dish.id)) return null;
    if(!sessionId && state.diary.some(x=>x.dishId === dish.id && x.date === today() && !x.completed)) return null;
    const now = new Date().toISOString();
    const entry = {
      id: uidSafe(), dishId: dish.id, dishName: dish.name || '菜品',
      date: today(), startedAt: now, finishedAt: '', actualMinutes: 0,
      tasteRating: 0, lookRating: 0, difficultyRating: 0,
      photos: [], notes: '', familyRatings: [],
      ingredientsSnapshot: JSON.parse(JSON.stringify(dish.ingredients || [])),
      stepsSnapshot: typeof parseCookSteps === 'function' ? parseCookSteps(dish).map(s=>s.text) : [],
      completed: false, sourceSession: sessionId || '',
      createdAt: now, updatedAt: now
    };
    state.diary.push(entry);
    if(state.diary.length > 2000) state.diary = state.diary.slice(-2000);
    save();
    renderDiary();
    return entry;
  }
  window.createDiaryDraft = createDiaryDraft;

  function renderDiary(){
    const box = $('#diaryList');
    if(!box) return;
    const list = getDiary().slice().sort((a,b)=>String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt)));
    const count = $('#diaryCount');
    if(count) count.textContent = list.length ? list.length + ' 条' : '';
    if(!list.length){ box.innerHTML = '<p class="hint" style="margin:10px 0">完成一次做饭后会自动生成日记草稿。</p>'; return; }
    box.innerHTML = list.slice(0,30).map(d=>`<div class="body-row">
      <span>${esc(d.date)}</span><b>${esc(d.dishName)}</b>
      <span class="memo-meta">${d.tasteRating ? '味道 ' + d.tasteRating + '/5' : '未评分'}${d.photos && d.photos.length ? ' · ' + d.photos.length + ' 张' : ''}</span>
      <span class="sp"></span>
      <button class="mini" data-diary-open="${esc(d.id)}" type="button">查看/编辑</button>
    </div>`).join('');
    $$('#diaryList [data-diary-open]').forEach(b=>b.onclick = ()=>openDiary(b.dataset.diaryOpen));
  }
  function openDiary(id){
    const d = diaryById(id);
    if(!d) return;
    const history = getDiary().filter(x=>x.dishId === d.dishId && x.id !== d.id).slice(-5).reverse();
    openModal(`<h3>烹饪日记</h3>
      <label>菜品<input type="text" value="${esc(d.dishName)}" disabled></label>
      <label>日期<input type="date" id="diaryDate" value="${esc(d.date)}"></label>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        ${['tasteRating','lookRating','difficultyRating'].map((k,i)=>`<label style="flex:1;min-width:110px">${['味道','外观','难度'][i]}<select id="${k}">${[0,1,2,3,4,5].map(n=>`<option value="${n}" ${d[k]===n?'selected':''}>${n?n+'/5':'未评分'}</option>`).join('')}</select></label>`).join('')}
      </div>
      <label>实际耗时（分钟）<input type="number" id="diaryActual" min="0" max="1440" value="${d.actualMinutes || ''}" placeholder="可选"></label>
      <label>心得<textarea id="diaryNotes" rows="4" maxlength="5000" placeholder="这次的味道、火候、下次改进…">${esc(d.notes || '')}</textarea></label>
      <label style="display:block;margin-top:8px">照片（最多 4 张，本地保存）
        <input type="file" id="diaryPhotoFile" accept="image/*" multiple style="margin-top:6px">
      </label>
      <div id="diaryPhotoPreview" class="thumbs">${(d.photos||[]).map(u=>`<img src="${esc(u)}" alt="成品照片">`).join('')}</div>
      ${history.length ? `<p class="hint" style="margin:10px 0 0">同一道菜最近记录：${history.map(x=>esc(x.date)+' '+(x.tasteRating||'-')+'/5').join('、')}</p>` : ''}
      <div class="actions" style="flex-wrap:wrap">
        <button class="btn danger" id="diaryDelete" type="button">删除日记</button>
        <button class="btn" onclick="closeModal()" type="button">关闭</button>
        <button class="btn primary" id="diarySave" type="button">保存</button>
      </div>`);
    const draftPhotos = Array.isArray(d.photos) ? d.photos.slice() : [];
    const preview = $('#diaryPhotoPreview');
    const paint = ()=>{ if(preview) preview.innerHTML = draftPhotos.map(u=>`<img src="${esc(u)}" alt="成品照片">`).join(''); };
    $('#diaryPhotoFile').onchange = async e=>{
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      for(const file of files){
        if(draftPhotos.length >= 4) break;
        try{ draftPhotos.push(await compressImage(file)); }catch(err){ log.warn('日记照片压缩失败: ' + (err.message||err)); }
      }
      paint();
    };
    $('#diarySave').onclick = ()=>{
      d.date = $('#diaryDate').value || d.date;
      d.tasteRating = Number($('#tasteRating').value) || 0;
      d.lookRating = Number($('#lookRating').value) || 0;
      d.difficultyRating = Number($('#difficultyRating').value) || 0;
      d.actualMinutes = Math.max(0, Number($('#diaryActual').value) || 0);
      d.notes = $('#diaryNotes').value.slice(0,5000);
      d.photos = draftPhotos.slice(0,4);
      d.completed = true;
      d.finishedAt = d.finishedAt || new Date().toISOString();
      d.updatedAt = new Date().toISOString();
      save(); closeModal(); renderDiary(); toast('日记已保存');
    };
    $('#diaryDelete').onclick = async ()=>{
      const ok = await confirmDanger('删除日记', '删除后无法恢复，确定继续？', '删除');
      if(!ok) return;
      state.diary = getDiary().filter(x=>x.id !== id);
      save(); closeModal(); renderDiary(); toast('日记已删除');
    };
  }
  function compressImage(file){
    return new Promise((resolve,reject)=>{
      if(!file || !/^image\//.test(file.type || '')) return reject(new Error('不是图片'));
      const reader = new FileReader();
      reader.onload = ()=>{
        const img = new Image();
        img.onload = ()=>{
          try{
            const max = 1000;
            const scale = Math.min(1, max / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.72));
          }catch(e){ reject(e); }
        };
        img.onerror = ()=>reject(new Error('图片解析失败'));
        img.src = String(reader.result || '');
      };
      reader.onerror = ()=>reject(new Error('读取失败'));
      reader.readAsDataURL(file);
    });
  }
  $('#diaryCard') && $('#diaryCard').addEventListener('click', e=>{
    const edit = e.target.closest('[data-diary-edit]');
    if(edit) openDiary(edit.dataset.diaryEdit);
  });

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
    box.innerHTML = dishes.slice(0,80).map(d=>`<button type="button" class="mini ${schedSelected.has(d.id)?'on':''}" data-sched-dish="${esc(d.id)}">${esc(d.name)}</button>`).join('') || '<span class="hint">还没有菜品</span>';
    $$('#schedDishPick [data-sched-dish]').forEach(b=>b.onclick = ()=>{
      const id = b.dataset.schedDish;
      if(schedSelected.has(id)) schedSelected.delete(id);
      else{
        if(schedSelected.size >= 8){ toast('最多选择 8 道菜'); return; }
        schedSelected.add(id);
      }
      renderSchedPicker();
      const info = $('#schedInfo'); if(info) info.textContent = schedSelected.size ? '已选 ' + schedSelected.size + ' 道菜' : '未选择菜品';
    });
    const info = $('#schedInfo'); if(info) info.textContent = schedSelected.size ? '已选 ' + schedSelected.size + ' 道菜' : '未选择菜品';
  }
  function buildSchedule(){
    if(schedSelected.size < 2){ toast('至少选择 2 道菜'); return; }
    const dishes = Array.from(schedSelected).map(id=>state.dishes.find(d=>d.id===id)).filter(Boolean);
    const lanes = [0,0];
    const tasks = [];
    dishes.forEach(d=>{
      const steps = (typeof parseCookSteps === 'function' ? parseCookSteps(d) : []).map(s=>s.text);
      let prev = 0;
      steps.forEach((text, idx)=>{
        const duration = stepDuration(text);
        let lane = lanes[0] <= lanes[1] ? 0 : 1;
        const start = Math.max(lanes[lane], prev);
        const end = start + duration;
        tasks.push({ id:uidSafe(), dishId:d.id, dishName:d.name, stepIndex:idx, text, duration, lane, offset:start, endOffset:end, status:'pending' });
        lanes[lane] = end;
        prev = end;
      });
    });
    const total = Math.max(...lanes);
    state.cookingSession = {
      id:uidSafe(), status:'planned', createdAt:Date.now(), startAt:0,
      tasks, totalSeconds:total, dishIds:dishes.map(d=>d.id)
    };
    save();
    openScheduler();
  }
  function scheduleTaskState(t, now){
    if(state.cookingSession.status !== 'running') return t.status;
    const elapsed = Math.max(0, Math.floor((now - state.cookingSession.startAt) / 1000));
    if(elapsed >= t.endOffset) return 'done';
    if(elapsed >= t.offset) return 'running';
    return 'pending';
  }
  function renderSchedulerModal(){
    const s = state.cookingSession;
    const box = $('#schedTimeline');
    if(!s || !box) return;
    const now = Date.now();
    const elapsed = s.status === 'running' ? Math.max(0, Math.floor((now - s.startAt) / 1000)) : 0;
    box.innerHTML = s.tasks.map(t=>{
      const stateText = scheduleTaskState(t, now);
      const label = stateText === 'done' ? '完成' : stateText === 'running' ? '进行中' : '等待';
      const remain = stateText === 'running' ? Math.max(0, t.endOffset - elapsed) : 0;
      return `<div class="body-row">
        <span class="tag">${t.lane+1}号灶</span>
        <b>${esc(t.dishName)}</b>
        <span class="memo-meta">步骤 ${t.stepIndex+1} · ${Math.round(t.duration/60*10)/10} 分</span>
        <span class="sp"></span>
        <span class="memo-meta">${stateText==='running' ? '剩 ' + fmtSchedule(remain) : label}</span>
      </div>`;
    }).join('');
    const info = $('#schedTimelineInfo');
    if(info) info.textContent = s.status === 'running'
      ? '已进行 ' + fmtSchedule(elapsed) + ' / 预计 ' + fmtSchedule(s.totalSeconds)
      : s.status === 'done' ? '已完成，日记草稿已生成' : '预计总时长 ' + fmtSchedule(s.totalSeconds);
  }
  function fmtSchedule(sec){
    const s = Math.max(0, Math.round(Number(sec) || 0));
    return Math.floor(s/60) + ':' + String(s%60).padStart(2,'0');
  }
  function openScheduler(){
    const s = state.cookingSession;
    if(!s){ toast('还没有调度任务'); return; }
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
        save(); startSchedTicker(); renderSchedulerModal();
      }else if(s.status === 'running'){
        s.status = 'paused';
        s.pausedAt = Date.now();
        save(); stopSchedTicker(); renderSchedulerModal();
      }else if(s.status === 'paused'){
        const paused = Date.now() - (s.pausedAt || Date.now());
        s.startAt += paused; s.pausedAt = 0; s.status = 'running';
        save(); startSchedTicker(); renderSchedulerModal();
      }
    };
    $('#schedDiscard').onclick = async ()=>{
      const ok = await confirmDanger('取消调度', '会清除当前调度任务，已生成的日记草稿不会删除。', '取消调度');
      if(!ok) return;
      stopSchedTicker(); state.cookingSession = null; save(); closeModal(); renderSchedPicker(); toast('已取消调度');
    };
    renderSchedulerModal();
    if(s.status === 'running') startSchedTicker();
  }
  function startSchedTicker(){
    stopSchedTicker();
    schedTicker = setInterval(()=>{
      const s = state.cookingSession;
      if(!s || s.status !== 'running'){ stopSchedTicker(); return; }
      renderSchedulerModal();
      if(Date.now() - s.startAt >= s.totalSeconds * 1000){
        s.status = 'done'; s.finishedAt = new Date().toISOString(); save(); stopSchedTicker();
        s.dishIds.forEach(id=>{
          const d = state.dishes.find(x=>x.id===id);
          if(d) createDiaryDraft(d, 2, s.id);
        });
        renderSchedulerModal(); renderDiary(); toast('并行烹饪完成，已生成日记草稿');
      }
    }, 1000);
  }
  function stopSchedTicker(){ if(schedTicker){ clearInterval(schedTicker); schedTicker = null; } }
  window.mmResumeScheduler = function(){
    if(state.cookingSession && state.cookingSession.status === 'running') startSchedTicker();
  };
  $('#schedGenerate') && ($('#schedGenerate').onclick = buildSchedule);
  $('#schedOpen') && ($('#schedOpen').onclick = openScheduler);
  $('#schedCancel') && ($('#schedCancel').onclick = ()=>{
    if(!state.cookingSession){ toast('没有进行中的调度'); return; }
    openScheduler();
  });

  /* ---------------- recipe graph / explore ---------------- */
  function jaccard(a,b){
    const A = new Set(a), B = new Set(b);
    if(!A.size && !B.size) return 0;
    let inter = 0;
    A.forEach(x=>{ if(B.has(x)) inter++; });
    return inter / (A.size + B.size - inter);
  }
  function dishIngredients(d){ return (d.ingredients || []).map(i=>String(i.name || '').trim()).filter(Boolean); }
  function dishTags(d){ return (d.tags || []).map(String); }
  function similarity(a,b){
    const ing = jaccard(dishIngredients(a), dishIngredients(b));
    const tag = jaccard(dishTags(a), dishTags(b));
    const cat = a.cat && a.cat === b.cat ? 1 : 0;
    return 0.5 * ing + 0.3 * tag + 0.2 * cat;
  }
  function renderGraphSelect(){
    const sel = $('#graphDish');
    if(!sel) return;
    sel.innerHTML = (state.dishes || []).map(d=>`<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('');
  }
  function renderGraphResult(list, title){
    const box = $('#graphResult');
    if(!box) return;
    if(!list.length){ box.innerHTML = '<p class="hint" style="margin:10px 0">没有找到关联菜品</p>'; return; }
    box.innerHTML = (title ? `<div class="backup-info">${esc(title)}</div>` : '') + list.map(x=>`<div class="body-row">
      <b>${esc(x.name)}</b><span class="memo-meta">${esc(x.cat || '')}${x.score != null ? ' · 相似度 ' + Math.round(x.score*100) + '%' : ''}</span>
      <span class="sp"></span>
      <button class="mini" data-graph-open="${esc(x.id)}" type="button">查看</button>
    </div>`).join('');
    $$('#graphResult [data-graph-open]').forEach(b=>b.onclick = ()=>{ if(typeof openDetail === 'function') openDetail(b.dataset.graphOpen); });
  }
  function exploreGraph(){
    const id = $('#graphDish') && $('#graphDish').value;
    const d = (state.dishes || []).find(x=>x.id===id);
    if(!d) return;
    const list = (state.dishes || []).filter(x=>x.id !== d.id).map(x=>({ ...x, score:similarity(d,x) })).filter(x=>x.score > 0.12).sort((a,b)=>b.score-a.score).slice(0,10);
    renderGraphResult(list, '与「' + d.name + '」相关');
  }
  function searchGraphIngredient(){
    const q = ($('#graphIngredient') && $('#graphIngredient').value || '').trim().toLowerCase();
    if(!q){ renderGraphResult([], ''); return; }
    const list = (state.dishes || []).filter(d=>dishIngredients(d).some(n=>n.toLowerCase().includes(q)));
    renderGraphResult(list, '含「' + q + '」的菜品');
  }
  $('#graphExplore') && ($('#graphExplore').onclick = exploreGraph);
  $('#graphSearch') && ($('#graphSearch').onclick = searchGraphIngredient);

  /* ---------------- diet analytics ---------------- */
  function rangeStart(kind){
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if(kind === 'week') d.setDate(d.getDate() - 6);
    else if(kind === 'month') d.setDate(1);
    else if(kind === 'quarter') d.setMonth(d.getMonth() - 2, 1);
    else if(kind === 'year') d.setMonth(0, 1);
    else return null;
    return d.toISOString().slice(0,10);
  }
  function renderAnalytics(){
    const kind = ($('#analyticsRange') && $('#analyticsRange').value) || 'month';
    const start = rangeStart(kind);
    const cooks = (state.cookHistory || []).filter(c=>!start || String(c.date) >= start);
    const diary = getDiary().filter(d=>!start || String(d.date) >= start);
    const summary = $('#analyticsSummary');
    if(summary){
      const avgTaste = diary.filter(d=>d.tasteRating).length ? (diary.filter(d=>d.tasteRating).reduce((s,d)=>s+d.tasteRating,0) / diary.filter(d=>d.tasteRating).length).toFixed(1) : '--';
      const expiring = (state.pantry || []).filter(p=>p.expiry && p.expiry >= today() && p.expiry <= new Date(Date.now()+3*86400000).toISOString().slice(0,10)).length;
      summary.innerHTML = `<div><b>${cooks.length}</b><small>做饭次数</small></div>
        <div><b>${new Set(cooks.map(c=>c.dishId)).size}</b><small>菜品数</small></div>
        <div><b>${avgTaste}</b><small>日记均分</small></div>
        <div><b>${expiring}</b><small>3 天内临期</small></div>`;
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

  /* ---------------- manual device sync ---------------- */
  function deviceId(){
    if(!appCfg.syncDeviceId){
      appCfg.syncDeviceId = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,8);
      saveCfg();
    }
    return appCfg.syncDeviceId;
  }
  function syncInfo(){
    const el = $('#syncDeviceInfo');
    if(el) el.textContent = '设备 ID：' + deviceId() + (appCfg.syncLastAt ? ' · 上次同步 ' + new Date(appCfg.syncLastAt).toLocaleString('zh-CN',{hour12:false}) : ' · 尚未同步');
  }
  async function syncUpload(){
    try{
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
      toast('同步快照已上传');
    }catch(e){ toast('同步上传失败：' + (e.message||e)); }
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
      const ok = await confirmDanger('合并同步', '将把云端中本机不存在的记录合并进来，同 ID 冲突时保留本机版本。确定继续？', '合并');
      if(!ok) return;
      let added = 0;
      const mergeList = (key, remoteList)=>{
        if(!Array.isArray(remoteList)) return;
        if(!Array.isArray(state[key])) state[key] = [];
        const ids = new Set(state[key].map(x=>x && x.id).filter(Boolean));
        remoteList.forEach(x=>{ if(x && x.id && !ids.has(x.id)){ state[key].push(x); ids.add(x.id); added++; } });
      };
      ['dishes','memos','diary','pantry','profiles','books','music'].forEach(k=>mergeList(k, remote[k]));
      if(remote.body && remote.body.records && state.body){
        const keys = new Set((state.body.records||[]).map(r=>r.memberId+'|'+r.date));
        (remote.body.records||[]).forEach(r=>{ const k=r.memberId+'|'+r.date; if(!keys.has(k)){ state.body.records.push(r); keys.add(k); added++; } });
      }
      save(); if(typeof renderDishes==='function') renderDishes(); if(typeof renderMemos==='function') renderMemos(); if(typeof renderBody==='function') renderBody(); renderDiary();
      appCfg.syncLastAt = Date.now(); saveCfg(); syncInfo();
      toast('合并完成：新增 ' + added + ' 条记录');
    }catch(e){ toast('合并同步失败：' + (e.message||e)); }
  }
  $('#syncUpload') && ($('#syncUpload').onclick = syncUpload);
  $('#syncMerge') && ($('#syncMerge').onclick = syncMerge);

  /* ---------------- boot ---------------- */
  function renderAll(){
    ensureState(); renderDiary(); renderSchedPicker(); renderGraphSelect(); renderAnalytics(); syncInfo();
  }
  window.mmRenderAll = renderAll;
  window.mmOpenDiary = openDiary;
  window.mmBuildSchedule = buildSchedule;
  window.mmSetScheduleDishes = ids=>{ schedSelected = new Set(Array.isArray(ids) ? ids.slice(0,8) : []); renderSchedPicker(); };
  window.mmOpenScheduler = openScheduler;
  window.mmRenderGraph = ()=>{ renderGraphSelect(); exploreGraph(); };
  window.mmRenderAnalytics = renderAnalytics;
  if(state.cookingSession && state.cookingSession.status === 'running') startSchedTicker();
  document.querySelectorAll('[data-view="tools"]').forEach(el=>el.addEventListener('click', ()=>setTimeout(renderAll, 60)));
  document.querySelector('[data-settings-tab="data"]')?.addEventListener('click', ()=>setTimeout(syncInfo, 60));
  renderAll();
})();
