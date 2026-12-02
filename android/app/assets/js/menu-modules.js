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
    if(!Array.isArray(state.dietEvents)) state.dietEvents = [];
    state.dietEvents.push({ id:uidSafe(), type:'cook', timestamp:Date.now(), dishId:dish.id, dishName:dish.name, amount:0, cost:0, memberId:null, sourceId:entry.id });
    if(state.dietEvents.length > 2000) state.dietEvents = state.dietEvents.slice(-2000);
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
      const ok = await confirmDanger('取消调度', '会清除当前调度任务，已生成的日记草稿不会删除。', '取消调度');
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
    if(state.cookingSession && state.cookingSession.status === 'running'){ startSchedTicker(); syncCookingAlarm(); }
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

  function renderGraphCanvas(d, related){
    const canvas = $('#graphCanvas');
    if(!canvas || !d) return;
    const dpr = window.devicePixelRatio || 1, width = Math.max(260, canvas.clientWidth || 320), height = 150;
    canvas.width = Math.round(width*dpr); canvas.height = Math.round(height*dpr);
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,width,height);
    const cx = width/2, cy = height/2;
    const nodes = related.slice(0,6).map((x,i)=>{
      const angle = -Math.PI/2 + i * (Math.PI*2/Math.max(1, related.slice(0,6).length));
      return { x:cx + Math.cos(angle)*Math.min(width,height)*0.36, y:cy + Math.sin(angle)*Math.min(width,height)*0.36, label:x.name };
    });
    ctx.strokeStyle='rgba(128,128,128,.35)'; ctx.lineWidth=1;
    nodes.forEach(n=>{ ctx.beginPath(); ctx.moveTo(cx,cy); ctx.lineTo(n.x,n.y); ctx.stroke(); });
    ctx.fillStyle='rgba(199,122,0,.9)'; ctx.beginPath(); ctx.arc(cx,cy,16,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#fff'; ctx.font='10px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText('菜品',cx,cy);
    nodes.forEach(n=>{
      ctx.fillStyle='rgba(36,113,163,.85)'; ctx.beginPath(); ctx.arc(n.x,n.y,11,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='rgba(128,128,128,.95)'; ctx.font='9px sans-serif'; ctx.fillText(String(n.label).slice(0,8), n.x, n.y+18);
    });
  }
  function renderGraphResult(list, title, d){
    const box = $('#graphResult');
    if(!box) return;
    const manual = d ? (state.graphEdges || []).filter(e=>e.from === d.id) : [];
    let html = '';
    if(title) html += `<div class="backup-info">${esc(title)}</div>`;
    if(manual.length){
      html += manual.map(e=>`<div class="body-row"><span class="tag">${esc(e.relation)}</span><b>${esc(e.label)}</b><span class="sp"></span><button class="mini danger" data-graph-del="${esc(e.id)}" type="button">删除</button></div>`).join('');
    }
    if(!list.length && !manual.length){ html += '<p class="hint" style="margin:10px 0">没有找到关联菜品</p>'; }
    else{
      html += list.map(x=>`<div class="body-row">
        <b>${esc(x.name)}</b><span class="memo-meta">${esc(x.cat || '')}${x.score != null ? ' · 相似度 ' + Math.round(x.score*100) + '%' : ''}</span>
        <span class="sp"></span>
        <button class="mini" data-graph-open="${esc(x.id)}" type="button">查看</button>
      </div>`).join('');
    }
    box.innerHTML = html;
    $$('#graphResult [data-graph-open]').forEach(b=>b.onclick = ()=>{ if(typeof openDetail === 'function') openDetail(b.dataset.graphOpen); });
    $$('#graphResult [data-graph-del]').forEach(b=>b.onclick = ()=>{
      state.graphEdges = (state.graphEdges || []).filter(e=>e.id !== b.dataset.graphDel);
      save(); exploreGraph(); toast('关系已删除');
    });
  }
  function openGraphRelation(){
    const id = $('#graphDish') && $('#graphDish').value;
    const d = (state.dishes || []).find(x=>x.id===id);
    if(!d) return;
    openModal(`<h3>添加菜品关系</h3>
      <label>当前菜品<input type="text" value="${esc(d.name)}" disabled></label>
      <label>关系类型<select id="graphRelType">
        <option value="使用食材">使用食材</option><option value="替代食材">替代食材</option>
        <option value="相似菜品">相似菜品</option><option value="同菜系">同菜系</option><option value="同技法">同技法</option>
      </select></label>
      <label>目标<input type="text" id="graphRelTarget" maxlength="50" placeholder="食材/菜品/技法名称"></label>
      <p class="hint">手动关系只用于本机探索，不会改变菜品原始食材数据。</p>
      <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="graphRelSave" type="button">保存</button></div>`);
    $('#graphRelSave').onclick = ()=>{
      const label = $('#graphRelTarget').value.trim();
      if(!label){ toast('请输入目标'); return; }
      state.graphEdges = state.graphEdges || [];
      state.graphEdges.push({ id:uidSafe(), from:d.id, to:label, label, relation:$('#graphRelType').value, createdAt:Date.now() });
      if(state.graphEdges.length > 1000) state.graphEdges = state.graphEdges.slice(-1000);
      save(); closeModal(); exploreGraph(); toast('关系已添加');
    };
  }

  function exploreGraph(){
    const id = $('#graphDish') && $('#graphDish').value;
    const d = (state.dishes || []).find(x=>x.id===id);
    if(!d) return;
    const list = (state.dishes || []).filter(x=>x.id !== d.id).map(x=>({ ...x, score:similarity(d,x) })).filter(x=>x.score > 0.12).sort((a,b)=>b.score-a.score).slice(0,10);
    renderGraphResult(list, '与「' + d.name + '」相关', d);
    renderGraphCanvas(d, list);
  }
  function searchGraphIngredient(){
    const q = ($('#graphIngredient') && $('#graphIngredient').value || '').trim().toLowerCase();
    if(!q){ renderGraphResult([], ''); return; }
    const list = (state.dishes || []).filter(d=>dishIngredients(d).some(n=>n.toLowerCase().includes(q)));
    renderGraphResult(list, '含「' + q + '」的菜品', (state.dishes||[]).find(x=>x.id===$('#graphDish')?.value));
  }
  $('#graphExplore') && ($('#graphExplore').onclick = exploreGraph);
  $('#graphSearch') && ($('#graphSearch').onclick = searchGraphIngredient);
  $('#graphAddRelation') && ($('#graphAddRelation').onclick = openGraphRelation);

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
      const events = (state.dietEvents || []).filter(e=>!start || new Date(e.timestamp).toISOString().slice(0,10) >= start);
      const purchaseCost = events.filter(e=>e.type==='purchase').reduce((s,e)=>s+(Number(e.cost)||0),0);
      const wasteCost = events.filter(e=>e.type==='discard').reduce((s,e)=>s+(Number(e.cost)||0),0);
      summary.innerHTML = `<div><b>${cooks.length}</b><small>做饭次数</small></div>
        <div><b>${new Set(cooks.map(c=>c.dishId)).size}</b><small>菜品数</small></div>
        <div><b>${avgTaste}</b><small>日记均分</small></div>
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
  function syncAutoUpload(){
    try{
      const pass = $('#webdavPass') && $('#webdavPass').value || '';
      if(!appCfg.syncAuto || pass.length < 6) return;
      syncUpload();
    }catch(e){}
  }

  /* ---------------- LAN sync + tombstones ---------------- */
  const SYNC_ENTITIES = ['dishes','memos','diary','pantry','profiles','tagGroups','graphEdges','cookHistory','dietEvents'];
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
  window.trackSyncChanges = function(){
    try{
      ensureSyncState();
      const now = Date.now();
      if(window.__lastSyncTrack && now - window.__lastSyncTrack < 1200) return;
      window.__lastSyncTrack = now;
      const cur = {};
      SYNC_ENTITIES.forEach(key=>{
        if(!Array.isArray(state[key])) state[key] = [];
        const oldMap = window.__syncSnap && window.__syncSnap[key] ? window.__syncSnap[key] : {};
        const newMap = {};
        state[key].forEach(item=>{
          if(!item || !item.id) return;
          const json = JSON.stringify(item);
          const old = oldMap[item.id];
          if(!old || old !== json){
            item.syncAt = now;
            item.syncDevice = state.sync.deviceId;
          }
          newMap[item.id] = JSON.stringify(item);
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
    const pkg = { type:'menu-lan-sync', version:1, deviceId:state.sync.deviceId, sentAt:Date.now(), since:Number(since)||0, entities:{}, tombstones:(state.sync.tombstones||[]).slice(-2000) };
    SYNC_ENTITIES.forEach(key=>{ pkg.entities[key] = (state[key] || []).map(x=>Object.assign({}, x)); });
    pkg.settings = {
      cats: state.cats, plans: state.plans, shop: state.shop, diet: state.diet,
      body: state.body, bodyCfg: { bodyMember:appCfg.bodyMember, bodyRange:appCfg.bodyRange }
    };
    return pkg;
  }
  function mergeArrayBySync(key, remoteList){
    if(!Array.isArray(remoteList)) return 0;
    if(!Array.isArray(state[key])) state[key] = [];
    const map = new Map(state[key].map(x=>[x && x.id, x]));
    let n = 0;
    remoteList.forEach(r=>{
      if(!r || !r.id) return;
      const local = map.get(r.id);
      if(!local){ state[key].push(Object.assign({}, r)); n++; return; }
      if((Number(r.syncAt)||0) > (Number(local.syncAt)||0)){ Object.assign(local, r); n++; }
    });
    return n;
  }
  function mergeSyncPackage(pkg){
    if(!pkg || pkg.type !== 'menu-lan-sync') throw new Error('不是局域网同步数据');
    ensureSyncState();
    let removed = 0, added = 0;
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
    try{ if(typeof renderDishes==='function') renderDishes(); if(typeof renderMemos==='function') renderMemos(); if(typeof renderBody==='function') renderBody(); renderDiary(); renderTagManager(); }catch(e){}
    return { added, removed };
  }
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
      const localPkg = buildSyncPackage(0);
      const ac2 = new AbortController();
      const t2 = setTimeout(()=>ac2.abort(), 10000);
      await fetch(`http://${ip}:${port}/sync?token=${encodeURIComponent(token)}`, {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(localPkg), signal:ac2.signal
      }).finally(()=>clearTimeout(t2));
      lanInfoText('同步完成：合并 ' + merged.added + ' 条，删除 ' + merged.removed + ' 条；已把本机数据推送给主机');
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
  if($('#syncAuto')){
    $('#syncAuto').checked = !!appCfg.syncAuto;
    $('#syncAuto').onchange = ()=>{ appCfg.syncAuto = $('#syncAuto').checked; saveCfg(); syncInfo(); };
    setInterval(syncAutoUpload, 300000);
  }
  $('#syncMerge') && ($('#syncMerge').onclick = syncMerge);

  /* ---------------- boot ---------------- */
  function renderAll(){
    ensureState(); renderDiary(); renderSchedPicker(); renderGraphSelect(); renderAnalytics(); renderCookWall(); updateCookWallDir(); renderTagManager(); renderMemoTodos(); renderMemoTags(); syncInfo();
  }
  /* ---------------- tiny potato game: rapid nav-tab clicks ---------------- */
  (function(){
    const overlay = $('#potatoGame');
    if(!overlay) return;
    const canvas = $('#potatoCanvas');
    const ctx = canvas ? canvas.getContext('2d') : null;
    if(!ctx) return;
    const info = $('#potatoInfo');
    const scoreEl = $('#potatoScore');
    const bestEl = $('#potatoBest');
    let running = false, score = 0, startedAt = 0, raf = 0, spawnTimer = 0, potatoes = [], lastSpawn = 0;
    let clicks = [], clickTimer = 0;
    const duration = 20000;
    try{ bestEl.textContent = localStorage.getItem('menu-potato-best') || '0'; }catch(e){}
    function reset(){
      score = 0; potatoes = []; startedAt = performance.now(); lastSpawn = 0;
      if(scoreEl) scoreEl.textContent = '0';
      if(info) info.textContent = '20 秒内点中掉落的土豆，越小越快。';
    }
    function spawn(){
      const r = 18 + Math.random() * 16;
      potatoes.push({ x: r + Math.random() * (320 - r * 2), y: -r, vy: 55 + Math.random() * 55, r, spin:Math.random()*Math.PI });
    }
    function draw(now){
      ctx.clearRect(0, 0, 320, 380);
      ctx.font = '30px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      potatoes.forEach(p=>{
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.sin((now + p.spin) / 300) * 0.18);
        ctx.font = Math.round(p.r * 2) + 'px sans-serif';
        ctx.fillText('🥔', 0, 0);
        ctx.restore();
      });
      const left = Math.max(0, duration - (now - startedAt));
      if(info) info.textContent = '剩余 ' + Math.ceil(left / 1000) + ' 秒 · 连点主页标签可再次打开';
    }
    function tick(now){
      if(!running) return;
      if(now - lastSpawn > 650){ lastSpawn = now; spawn(); }
      potatoes.forEach(p=>{ p.y += p.vy / 60; });
      potatoes = potatoes.filter(p=>p.y < 400);
      draw(now);
      if(now - startedAt >= duration){ finish(); return; }
      raf = requestAnimationFrame(tick);
    }
    function finish(){
      running = false;
      if(raf) cancelAnimationFrame(raf); raf = 0;
      if(spawnTimer) clearInterval(spawnTimer); spawnTimer = 0;
      const best = Math.max(score, Number(localStorage.getItem('menu-potato-best') || 0));
      try{ localStorage.setItem('menu-potato-best', String(best)); }catch(e){}
      if(bestEl) bestEl.textContent = String(best);
      if(info) info.textContent = '结束：' + score + ' 分 · 最佳 ' + best + ' 分';
    }
    function start(){
      reset(); running = true;
      if(raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    }
    function close(){
      running = false;
      if(raf) cancelAnimationFrame(raf); raf = 0;
      if(spawnTimer) clearInterval(spawnTimer); spawnTimer = 0;
      overlay.hidden = true;
    }
    $('#potatoStart').onclick = start;
    $('#potatoClose').onclick = close;
    overlay.addEventListener('click', e=>{ if(e.target === overlay) close(); });
    canvas.addEventListener('pointerdown', e=>{
      if(!running) return;
      const rect = canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) * (320 / rect.width);
      const y = (e.clientY - rect.top) * (380 / rect.height);
      let best = -1, dist = Infinity;
      potatoes.forEach((p,i)=>{
        const d = Math.hypot(x - p.x, y - p.y);
        if(d < p.r + 18 && d < dist){ dist = d; best = i; }
      });
      if(best >= 0){
        potatoes.splice(best, 1);
        score += 10;
        if(scoreEl) scoreEl.textContent = String(score);
        try{ navigator.vibrate && navigator.vibrate(8); }catch(e){}
      }
    });
    function trigger(){
      overlay.hidden = false;
      if(scoreEl) scoreEl.textContent = '0';
      if(info) info.textContent = '点击「开始」，20 秒内点中掉落的土豆。';
      draw(performance.now());
    }
    document.addEventListener('click', e=>{
      const btn = e.target.closest('[data-view]');
      if(!btn) return;
      const now = Date.now();
      clicks = clicks.filter(t=>now - t < 2500);
      clicks.push(now);
      if(clickTimer) clearTimeout(clickTimer);
      clickTimer = setTimeout(()=>{ clicks = []; }, 2500);
      if(clicks.length >= 5){ clicks = []; trigger(); }
    }, true);
  })();


  /* ---------------- cooking display photo wall ---------------- */
  let cookWallFilter = 'all';
  function collectCookWall(){
    const out = [], seen = new Set();
    const push = (url, name, type)=>{
      if(!url || seen.has(url)) return;
      seen.add(url); out.push({ url, name, type });
    };
    getDiary().forEach(d=>(d.photos || []).forEach((u,i)=>push(u, (d.dishName || '烹饪') + ' 成品 ' + (i+1), 'diary')));
    (state.dishes || []).forEach(d=>(d.images || []).forEach((u,i)=>push(u, (d.name || '菜品') + ' 图片 ' + (i+1), 'dish')));
    return out;
  }
  function renderCookWall(){
    const grid = $('#cookWallGrid');
    if(!grid) return;
    const all = collectCookWall();
    const list = cookWallFilter === 'all' ? all : all.filter(x=>x.type === cookWallFilter);
    $$('#cookWallCard [data-cook-wall-filter]').forEach(b=>b.classList.toggle('on', b.dataset.cookWallFilter === cookWallFilter));
    const count = $('#cookWallCount');
    if(count) count.textContent = list.length ? list.length + ' 张' : '';
    if(!list.length){ grid.innerHTML = '<div class="cook-wall-empty">还没有成品照片。做饭完成后在日记里添加照片。</div>'; return; }
    grid.innerHTML = list.map((item,i)=>`<button type="button" data-cook-wall="${i}" title="${esc(item.name)}"><img src="${esc(item.url)}" alt="${esc(item.name)}" loading="lazy" decoding="async"></button>`).join('');
    $$('#cookWallGrid [data-cook-wall]').forEach(b=>b.onclick = ()=>{
      const item = list[Number(b.dataset.cookWall)];
      if(item && typeof previewWallImage === 'function') previewWallImage(item);
    });
    $$('#cookWallCard [data-cook-wall-filter]').forEach(b=>b.onclick = ()=>{ cookWallFilter = b.dataset.cookWallFilter; renderCookWall(); });
  }
  function updateCookWallDir(){
    const el = $('#cookWallDirInfo');
    if(el) el.textContent = nativeFolders.image ? '保存到：' + nativeFolders.image : '未选择保存文件夹（将保存到系统下载目录）';
  }
  $('#cookWallPick') && ($('#cookWallPick').onclick = ()=>{
    if(typeof hasNativeFolderApi === 'function' && hasNativeFolderApi()){ try{ AndroidBridge.pickFolder('image'); }catch(e){ toast('无法选择文件夹'); } }
    else toast('当前环境不支持选择文件夹');
  });
  $('#cookWallSaveAll') && ($('#cookWallSaveAll').onclick = async ()=>{
    const list = collectCookWall().filter(x=>cookWallFilter === 'all' || x.type === cookWallFilter);
    if(!list.length){ toast('没有可保存的照片'); return; }
    let ok = 0;
    for(const item of list){ try{ if(await saveWallImage(item, true)) ok++; }catch(e){} }
    toast('已保存 ' + ok + ' / ' + list.length + ' 张');
  });

  /* ---------------- diet purchase/discard events ---------------- */
  function openDietEventForm(){
    openModal(`<h3>记录采购 / 丢弃</h3>
      <label>类型<select id="dietEventType"><option value="purchase">采购</option><option value="discard">丢弃</option></select></label>
      <label>食材<input type="text" id="dietEventIngredient" maxlength="50" placeholder="例如 番茄"></label>
      <label>数量<input type="text" id="dietEventAmount" maxlength="30" placeholder="例如 2 斤"></label>
      <label>金额（元）<input type="number" id="dietEventCost" min="0" step="0.01" placeholder="可选"></label>
      <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="dietEventSave" type="button">保存</button></div>`);
    $('#dietEventSave').onclick = ()=>{
      ensureState();
      state.dietEvents.push({
        id:uidSafe(), type:$('#dietEventType').value, timestamp:Date.now(),
        ingredient:$('#dietEventIngredient').value.trim().slice(0,50),
        amount:$('#dietEventAmount').value.trim().slice(0,30),
        cost:Math.max(0, Number($('#dietEventCost').value) || 0),
        memberId:null, sourceId:''
      });
      if(state.dietEvents.length > 2000) state.dietEvents = state.dietEvents.slice(-2000);
      save(); closeModal(); renderAnalytics(); toast('已记录');
    };
  }


  /* ---------------- two-level tags ---------------- */
  function ensureTagGroups(){
    if(!Array.isArray(state.tagGroups)) state.tagGroups = [];
    if(!state.tagGroups.length){
      state.tagGroups = [
        { id:'taste', name:'口味', tags:['清淡','微辣','香辣','酸甜'] },
        { id:'scene', name:'场景', tags:['快手','下饭','宴客','早餐'] },
        { id:'style', name:'风格', tags:['家常','川味','粤式','西式'] }
      ];
    }
  }
  function renderTagManager(){
    if(!$('#tagGroupsBox')) return;
    ensureTagGroups();
    const sel = $('#tagDish');
    if(sel){
      sel.innerHTML = (state.dishes||[]).map(d=>`<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('');
    }
    const dish = (state.dishes||[]).find(d=>d.id === (sel && sel.value));
    const box = $('#tagGroupsBox');
    box.innerHTML = state.tagGroups.map(g=>`<div class="body-row" style="align-items:flex-start;flex-wrap:wrap">
      <b style="min-width:48px">${esc(g.name)}</b>
      ${g.tags.map(t=>{
        const key = g.name + '/' + t;
        const on = dish && (dish.tags||[]).includes(key);
        return `<button class="mini ${on?'on':''}" data-tag-toggle="${esc(key)}" type="button">${esc(t)}</button>`;
      }).join('')}
      <span class="sp"></span>
      <button class="mini" data-tag-add="${esc(g.id)}" type="button">＋标签</button>
    </div>`).join('') + '<div class="row" style="margin-top:6px"><button class="mini" id="tagManageDish" type="button">编辑所选菜品标签</button></div>';
    $$('#tagGroupsBox [data-tag-toggle]').forEach(b=>b.onclick = ()=>{
      const id = sel && sel.value;
      const d = (state.dishes||[]).find(x=>x.id===id);
      if(!d) return;
      if(!Array.isArray(d.tags)) d.tags = [];
      const key = b.dataset.tagToggle;
      if(d.tags.includes(key)) d.tags = d.tags.filter(x=>x!==key);
      else d.tags.push(key);
      save(); renderTagManager(); if(typeof renderDishes==='function') renderDishes();
    });
    $$('#tagGroupsBox [data-tag-add]').forEach(b=>b.onclick = ()=>{
      const g = state.tagGroups.find(x=>x.id===b.dataset.tagAdd);
      if(!g) return;
      openModal(`<h3>添加标签 · ${esc(g.name)}</h3><label>标签名<input type="text" id="tagNewName" maxlength="12" placeholder="例如 微辣"></label>
        <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="tagNewSave" type="button">添加</button></div>`);
      $('#tagNewSave').onclick = ()=>{
        const name = $('#tagNewName').value.trim();
        if(!name){ toast('请输入标签名'); return; }
        if(!g.tags.includes(name)) g.tags.push(name);
        save(); closeModal(); renderTagManager(); toast('标签已添加');
      };
    });
    const manage = $('#tagManageDish');
    if(manage) manage.onclick = ()=>{
      const id = sel && sel.value;
      if(!id){ toast('请先选择菜品'); return; }
      const d = (state.dishes||[]).find(x=>x.id===id);
      if(!d) return;
      openModal(`<h3>编辑标签 · ${esc(d.name)}</h3>
        <label>标签（逗号分隔，支持 组/标签）<input type="text" id="tagDishInput" maxlength="300" value="${esc((d.tags||[]).join(','))}"></label>
        <p class="hint">示例：口味/微辣, 场景/下饭, 家常</p>
        <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="tagDishSave" type="button">保存</button></div>`);
      $('#tagDishSave').onclick = ()=>{
        d.tags = $('#tagDishInput').value.split(/[,，、\s]+/).map(x=>x.trim()).filter(Boolean).slice(0,20);
        save(); closeModal(); renderTagManager(); if(typeof renderDishes==='function') renderDishes(); toast('标签已保存');
      };
    };
  }
  $('#tagAddGroup') && ($('#tagAddGroup').onclick = ()=>{
    openModal(`<h3>新建标签组</h3><label>组名<input type="text" id="tagGroupName" maxlength="12" placeholder="例如 辣度"></label>
      <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="tagGroupSave" type="button">创建</button></div>`);
    $('#tagGroupSave').onclick = ()=>{
      const name = $('#tagGroupName').value.trim();
      if(!name){ toast('请输入组名'); return; }
      ensureTagGroups();
      state.tagGroups.push({ id:uidSafe(), name, tags:[] });
      save(); closeModal(); renderTagManager(); toast('标签组已创建');
    };
  });


  /* ---------------- Memo 4.0: quick templates ---------------- */
  (function(){
    const memoView = document.querySelector('#v-memo') || document.querySelector('[data-view="memo"]')?.closest('section');
    if(!memoView) return;
    const list = memoView.querySelector('#memoList');
    if(!list || memoView.querySelector('#memoTemplates')) return;
    const templates = [
      ['采购清单','# 采购清单\n\n- [ ] 蔬菜\n- [ ] 肉类\n- [ ] 调料\n- [ ] 其他\n'],
      ['周菜单','# 本周菜单\n\n| 日期 | 午餐 | 晚餐 |\n|---|---|---|\n| 周一 |  |  |\n| 周二 |  |  |\n| 周三 |  |  |\n'],
      ['待办','# 待办\n\n- [ ] 第一件事\n- [ ] 第二件事\n'],
      ['做饭复盘','# 做饭复盘\n\n## 菜品\n\n## 火候/调味\n\n## 下次改进\n']
    ];
    const box = document.createElement('div');
    box.id = 'memoTemplates';
    box.className = 'row';
    box.style.cssText = 'margin:8px 0;flex-wrap:wrap';
    box.innerHTML = '<span class="hint" style="margin-right:4px">模板：</span>' + templates.map((t,i)=>`<button class="mini" data-memo-template="${i}" type="button">${t[0]}</button>`).join('');
    list.parentNode.insertBefore(box, list);
    box.querySelectorAll('[data-memo-template]').forEach(b=>b.onclick = ()=>{
      const t = templates[Number(b.dataset.memoTemplate)];
      if(!t || typeof openMemoForm !== 'function') return;
      openMemoForm();
      setTimeout(()=>{
        const title = document.querySelector('#memoTitle');
        const content = document.querySelector('#memoContent');
        if(title) title.value = t[0];
        if(content){ content.value = t[1]; content.dispatchEvent(new Event('input', { bubbles:true })); }
      }, 30);
    });
  })();


  /* ---------------- Memo 4.0 todo roll-up ---------------- */
  function renderMemoTodos(){
    const box = $('#memoTodoList');
    if(!box) return;
    const items = [];
    (state.memos || []).forEach(m=>{
      String(m.content || '').split('\n').forEach((line, idx)=>{
        const mt = line.match(/^\s*-\s*\[([ xX])\]\s*(.+)$/);
        if(mt) items.push({ memoId:m.id, idx, text:mt[2], done:mt[1].toLowerCase()==='x', title:m.title || '备忘' });
      });
    });
    const count = $('#memoTodoCount');
    if(count) count.textContent = items.length ? items.filter(x=>!x.done).length + ' 项未完成 / ' + items.length : '';
    if(!items.length){ box.innerHTML = '<p class="hint" style="margin:10px 0">备忘录里还没有 - [ ] 待办。</p>'; return; }
    box.innerHTML = items.map((t,i)=>`<div class="body-row">
      <label style="display:flex;align-items:center;gap:7px;flex:1"><input type="checkbox" ${t.done?'checked':''} data-memo-todo="${i}" style="width:auto">
      <span style="${t.done?'text-decoration:line-through;opacity:.6':''}">${esc(t.text)}</span></label>
      <span class="memo-meta">${esc(t.title)}</span>
    </div>`).join('');
    $$('#memoTodoList [data-memo-todo]').forEach(cb=>cb.onchange = ()=>{
      const t = items[Number(cb.dataset.memoTodo)];
      const m = (state.memos||[]).find(x=>x.id===t.memoId);
      if(!m) return;
      const lines = String(m.content || '').split('\n');
      if(lines[t.idx] == null) return;
      lines[t.idx] = lines[t.idx].replace(/-\s*\[[ xX]\]/, cb.checked ? '- [x]' : '- [ ]');
      m.content = lines.join('\n'); m.updatedAt = Date.now();
      save(); renderMemoTodos(); if(typeof renderMemos==='function') renderMemos();
    });
  }


  function renderMemoTags(){
    const memoView = document.querySelector('#v-memo') || document.querySelector('[data-view="memo"]')?.closest('section');
    if(!memoView) return;
    const list = memoView.querySelector('#memoList');
    if(!list) return;
    let bar = memoView.querySelector('#memoTagBar');
    if(!bar){
      bar = document.createElement('div');
      bar.id = 'memoTagBar';
      bar.className = 'row';
      bar.style.cssText = 'margin:8px 0;flex-wrap:wrap;gap:6px';
      list.parentNode.insertBefore(bar, list);
    }
    const tags = Array.from(new Set((state.memos || []).flatMap(m=>Array.isArray(m.tags) ? m.tags : [])));
    const active = window.memoTagFilter || '';
    bar.innerHTML = `<button class="mini ${active?'':'on'}" data-memo-tag="" type="button">全部</button>` +
      tags.map(t=>`<button class="mini ${active===t?'on':''}" data-memo-tag="${esc(t)}" type="button">${esc(t)}</button>`).join('');
    bar.querySelectorAll('[data-memo-tag]').forEach(b=>b.onclick = ()=>{
      window.memoTagFilter = b.dataset.memoTag || '';
      renderMemoTags();
      if(typeof renderMemos === 'function') renderMemos();
    });
  }

  window.mmRenderAll = renderAll;
  window.mmRenderMemoTags = renderMemoTags;
  window.mmSyncPackage = buildSyncPackage;
  window.mmMergeSync = mergeSyncPackage;
  window.mmOpenDiary = openDiary;
  window.mmBuildSchedule = buildSchedule;
  window.mmSetScheduleDishes = ids=>{ schedSelected = new Set(Array.isArray(ids) ? ids.slice(0,8) : []); renderSchedPicker(); };
  window.mmOpenScheduler = openScheduler;
  window.mmRenderGraph = ()=>{ renderGraphSelect(); exploreGraph(); };
  window.mmRenderAnalytics = renderAnalytics;
  if(state.cookingSession && state.cookingSession.status === 'running'){ startSchedTicker(); syncCookingAlarm(); }
  try{ window.trackSyncChanges(); }catch(e){}
  document.querySelectorAll('[data-view="tools"]').forEach(el=>el.addEventListener('click', ()=>setTimeout(renderAll, 60)));
  document.querySelector('[data-settings-tab="data"]')?.addEventListener('click', ()=>setTimeout(syncInfo, 60));
  renderAll();
})();
