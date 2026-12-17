/* Menu App 4.0 modules: diary, scheduler, graph, analytics, manual sync.
   Loaded after index.html main script. Uses existing global state/helpers. */
(function(){
  const $ = s=>document.querySelector(s);
  const $$ = s=>Array.from(document.querySelectorAll(s));
  const localDateStr = d=>{ const x = d instanceof Date ? d : new Date(d == null ? Date.now() : d); if(isNaN(x.getTime())) return ''; return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0'); };
  const today = ()=> (window.TimeUtil && TimeUtil.today) ? TimeUtil.today() : localDateStr();
  const safe = v=>String(v == null ? '' : v);
  const uidSafe = ()=> (typeof uid === 'function' ? uid() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2,7));

  // Unified diary model: canonical fields are prepTime/cookTime/taste/difficulty/appearance/
  // actualIngredients/stepsLog/notes{good,problem,next}; legacy fields are kept mirrored so old
  // records, old readers and backups stay compatible. BUG-004.
  function normalizeDiaryEntry(d){
    if(!d || typeof d !== 'object') return d;
    if(!Array.isArray(d.photos)) d.photos = [];
    if(!Array.isArray(d.tags)) d.tags = [];
    if(!Array.isArray(d.familyRatings)) d.familyRatings = [];
    if(!d.date) d.date = d.createdAt ? localDateStr(d.createdAt) : today();
    if(!d.title) d.title = d.dishName || '烹饪日记';
    const num = (v, fallback=0)=>{ const n = Number(v); return Number.isFinite(n) ? n : fallback; };
    const hasNewTimes = d.prepTime !== undefined || d.cookTime !== undefined;
    let prep = hasNewTimes ? num(d.prepTime, 0) : num(d.actualMinutes, 0);
    let cook = hasNewTimes ? num(d.cookTime, 0) : 0;
    const actual = d.actualMinutes !== undefined && d.actualMinutes !== null && d.actualMinutes !== '' ? num(d.actualMinutes, prep + cook) : prep + cook;
    d.prepTime = prep; d.cookTime = cook;
    d.actualMinutes = hasNewTimes && !(d.actualMinutes !== undefined && d.actualMinutes !== null && d.actualMinutes !== '') ? prep + cook : actual;
    if(hasNewTimes) d.actualMinutes = prep + cook;
    const taste = d.taste !== undefined ? num(d.taste) : num(d.tasteRating);
    const appearance = d.appearance !== undefined ? num(d.appearance) : num(d.lookRating);
    const difficulty = d.difficulty !== undefined ? num(d.difficulty) : num(d.difficultyRating);
    d.taste = taste; d.tasteRating = taste;
    d.appearance = appearance; d.lookRating = appearance;
    d.difficulty = difficulty; d.difficultyRating = difficulty;
    if(!d.actualIngredients){
      if(Array.isArray(d.ingredientsSnapshot)){
        d.actualIngredients = d.ingredientsSnapshot.map(x=>{
          if(typeof x === 'string') return x;
          if(!x || typeof x !== 'object') return '';
          return [x.name || x.ingredient || '', x.amount || x.quantity || '', x.unit || ''].filter(Boolean).join(' ');
        }).filter(Boolean).join('\n');
      } else d.actualIngredients = '';
    }
    if(!Array.isArray(d.stepsSnapshot)) d.stepsSnapshot = String(d.stepsLog || '').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    if(!d.stepsLog) d.stepsLog = d.stepsSnapshot.join('\n');
    if(!d.notes || typeof d.notes !== 'object'){
      const text = typeof d.notes === 'string' ? d.notes : (d.notesText || '');
      d.notes = { good:text, problem:'', next:'' };
    } else {
      d.notes = { good:String(d.notes.good || ''), problem:String(d.notes.problem || ''), next:String(d.notes.next || '') };
    }
    d.notesText = [d.notes.good, d.notes.problem, d.notes.next].filter(Boolean).join('\n');
    if(d.completed === undefined) d.completed = true;
    return d;
  }
  function normalizeAllDiaries(){
    ensureState();
    let changed = 0;
    for(const d of state.diary){ if(normalizeDiaryEntry(d)) changed++; }
    if(changed) save();
    return changed;
  }
  function diaryNotesText(d){ return (d && d.notes && typeof d.notes === 'object') ? [d.notes.good,d.notes.problem,d.notes.next].filter(Boolean).join('\n') : String((d && (d.notesText || d.notes)) || ''); }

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
    const stepsSnapshot = typeof parseCookSteps === 'function' ? parseCookSteps(dish).map(s=>s.text).filter(Boolean) : [];
    const ingsSnapshot = JSON.parse(JSON.stringify(dish.ingredients || []));
    const entry = normalizeDiaryEntry({
      id: uidSafe(), dishId: dish.id, dishName: dish.name || '菜品', title: dish.name || '菜品',
      date: today(), startedAt: now, finishedAt: '', prepTime: 0, cookTime: 0, actualMinutes: 0,
      taste: 0, appearance: 0, difficulty: 0, tasteRating: 0, lookRating: 0, difficultyRating: 0,
      photos: [], notes: { good:'', problem:'', next:'' }, notesText: '', familyRatings: [],
      actualIngredients: ingsSnapshot.map(x=>{
        if(typeof x === 'string') return x;
        if(!x || typeof x !== 'object') return '';
        return [x.name || x.ingredient || '', x.amount || x.quantity || '', x.unit || ''].filter(Boolean).join(' ');
      }).filter(Boolean).join('\n'),
      stepsLog: stepsSnapshot.join('\n'),
      ingredientsSnapshot: ingsSnapshot,
      stepsSnapshot: stepsSnapshot,
      tags: [], completed: false, sourceSession: sessionId || '',
      createdAt: now, updatedAt: now
    });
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


  // BUG-008: native photo saves are serialized; a failed/timed-out save never falls
  // back to Base64 in app data. Browser/no-bridge mode still uses data URLs by design.
  let diaryPhotoWaiter = null;
  let diaryPhotoQueue = Promise.resolve();
  let diaryPhotoIgnoreUntil = 0;
  window.onNativeDiaryPhoto = function(url){
    if(Date.now() < diaryPhotoIgnoreUntil) return;
    const w = diaryPhotoWaiter; diaryPhotoWaiter = null;
    if(w) w(url || '');
  };
  function saveDiaryPhotoData(dataUrl){
    if(!(window.AndroidBridge && AndroidBridge.saveDiaryPhoto)) return Promise.resolve(dataUrl);
    const run = async ()=>{
      const wait = diaryPhotoIgnoreUntil - Date.now();
      if(wait > 0) await new Promise(r=>setTimeout(r, wait + 20));
      return await new Promise(resolve=>{
        let settled = false;
        const finish = (url, timedOut)=>{
          if(settled) return; settled = true;
          clearTimeout(timer);
          diaryPhotoWaiter = null;
          if(timedOut){ diaryPhotoIgnoreUntil = Date.now() + 5000; try{ log.error('日记照片保存超时，未写入 Base64，请重试'); }catch(e){} }
          resolve(url || '');
        };
        diaryPhotoWaiter = (url)=>finish(url, false);
        try{ AndroidBridge.saveDiaryPhoto(dataUrl); }
        catch(e){ finish('', false); }
        const timer = setTimeout(()=>finish('', true), 15000);
      });
    };
    const p = diaryPhotoQueue.then(run, run);
    diaryPhotoQueue = p.catch(()=>{});
    return p;
  }
  async function migrateDiaryPhotos(){
    if(!window.AndroidBridge || !AndroidBridge.saveDiaryPhoto) return;
    let changed = 0;
    for(const d of getDiary()){
      if(!Array.isArray(d.photos)) continue;
      for(let i=0;i<d.photos.length && changed<20;i++){
        if(String(d.photos[i]).startsWith('data:image/')){
          const url = await saveDiaryPhotoData(d.photos[i]);
          if(url && url !== d.photos[i]){ d.photos[i] = url; changed++; }
          else if(!url){ log.warn('日记照片迁移失败，已保留原数据等待重试'); }
        }
      }
      if(changed >= 20) break;
    }
    if(changed){ save(); renderDiary(); log.info('日记照片迁移到本地文件: ' + changed); }
  }

  function renderDiary(){
    const box = $('#diaryList');
    if(!box) return;
    const list = getDiary().slice().sort((a,b)=>String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt)));
    const count = $('#diaryCount');
    if(count) count.textContent = list.length ? list.length + ' 条' : '';
    if(!list.length){ box.innerHTML = '<p class="hint" style="margin:10px 0">还没有日记。点上方「＋ 写日记」或完成一次做饭后自动生成草稿。</p>'; return; }
    box.innerHTML = list.slice(0,30).map(d=>`<div class="body-row">
      <span>${esc(d.date)}</span><b>${esc(d.title || d.dishName || '烹饪日记')}</b>
      <span class="memo-meta">${(d.taste || d.tasteRating) ? '味道 ' + (d.taste || d.tasteRating) + '/5' : '未评分'}${d.photos && d.photos.length ? ' · ' + d.photos.length + ' 张' : ''}</span>
      <span class="sp"></span>
      <button class="mini" data-diary-open="${esc(d.id)}" type="button">查看/编辑</button>
    </div>`).join('');
    $$('#diaryList [data-diary-open]').forEach(b=>b.onclick = ()=>openDiaryDetailFromCard(b.dataset.diaryOpen));
  }
  function openDiary(id){
    const d = diaryById(id);
    if(!d) return;
    const history = getDiary().filter(x=>x.dishId === d.dishId && x.id !== d.id).slice(-5).reverse();
    openModal(`<h3>烹饪日记</h3>
      <label>菜品<input type="text" value="${esc(d.dishName || d.title || '自由烹饪')}" disabled></label>
      <label>日期<input type="date" id="diaryDate" value="${esc(d.date)}"></label>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        ${['taste','appearance','difficulty'].map((k,i)=>`<label style="flex:1;min-width:110px">${['味道','外观','难度'][i]}<select id="${k}">${[0,1,2,3,4,5].map(n=>`<option value="${n}" ${Number(d[k] || 0)===n?'selected':''}>${n?n+'/5':'未评分'}</option>`).join('')}</select></label>`).join('')}
      </div>
      <label>实际耗时（分钟）<input type="number" id="diaryActual" min="0" max="1440" value="${d.actualMinutes || ''}" placeholder="可选"></label>
      <label>心得<textarea id="diaryNotes" rows="4" maxlength="5000" placeholder="这次的味道、火候、下次改进…">${esc(diaryNotesText(d))}</textarea></label>
      <label style="display:block;margin-top:8px">照片（最多 4 张，本地保存）
        <input type="file" id="diaryPhotoFile" accept="image/*" multiple style="margin-top:6px">
      </label>
      <div id="diaryPhotoPreview" class="thumbs">${(d.photos||[]).map(u=>`<img src="${esc(u)}" alt="成品照片">`).join('')}</div>
      ${history.length ? `<p class="hint" style="margin:10px 0 0">同一道菜最近记录：${history.map(x=>esc(x.date)+' '+((x.taste||x.tasteRating)||'-')+'/5').join('、')}</p>` : ''}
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
        try{ const data = await compressImage(file); const url = await saveDiaryPhotoData(data); if(url) draftPhotos.push(url); else toast('照片保存失败，请重试'); }catch(err){ log.warn('日记照片压缩失败: ' + (err.message||err)); }
      }
      paint();
    };
    $('#diarySave').onclick = ()=>{
      d.date = $('#diaryDate').value || d.date;
      const actualMinutes = Math.max(0, Number($('#diaryActual').value) || 0);
      d.prepTime = actualMinutes; d.cookTime = 0; d.actualMinutes = actualMinutes;
      d.taste = Number($('#taste').value) || 0; d.appearance = Number($('#appearance').value) || 0; d.difficulty = Number($('#difficulty').value) || 0;
      d.tasteRating = d.taste; d.lookRating = d.appearance; d.difficultyRating = d.difficulty;
      const noteText = $('#diaryNotes').value.slice(0,5000);
      d.notes = { good:noteText, problem:'', next:'' }; d.notesText = noteText;
      d.photos = draftPhotos.slice(0,4);
      d.completed = true;
      d.finishedAt = d.finishedAt || new Date().toISOString();
      d.updatedAt = new Date().toISOString();
      normalizeDiaryEntry(d);
      save(); closeModal(); renderDiary(); renderCookDiaryPage?.(); toast('日记已保存');
    };
    $('#diaryDelete').onclick = async ()=>{
      const ok = await confirmDanger('删除日记', '日记会移入回收站，可在工具页恢复。', '删除');
      if(!ok) return;
      try{ window.mmTrashPut('diary', d); }catch(e){}
      state.diary = getDiary().filter(x=>x.id !== id);
      save(); closeModal(); renderDiary(); toast('日记已移入回收站');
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
  function openDiaryDetailFromCard(id){
    diaryEditingId = id; diaryMode = 'detail'; diarySearch = '';
    const nav = document.querySelector('[data-view="diary"]');
    if(nav) nav.click(); else if(typeof renderCookDiaryPage === 'function') renderCookDiaryPage();
    window.scrollTo({top:0, behavior:'smooth'});
  }
  $('#diaryCardNew') && ($('#diaryCardNew').onclick=()=>{
    const nav=document.querySelector('[data-view="diary"]'); if(nav) nav.click();
    setTimeout(()=>{ const n=document.getElementById('diaryNew'); if(n) n.click(); else openDiaryEditor(null); }, 80);
  });
  $('#diaryCardAll') && ($('#diaryCardAll').onclick=()=>{ const nav=document.querySelector('[data-view="diary"]'); if(nav) nav.click(); });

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
      : s.status === 'done' ? '已完成（总时长 ' + fmtSchedule(s.totalSeconds) + '），日记草稿已生成'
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
  const ING_CANON = { '西红柿':'番茄', '马铃薯':'土豆', '洋芋':'土豆', '芫荽':'香菜' };
  function normIngName(name){
    const v = String(name == null ? '' : name).trim().toLowerCase().replace(/\s+/g, '');
    return ING_CANON[v] || v;
  }
  function dishIngredients(d){
    return (Array.isArray(d && d.ingredients) ? d.ingredients : []).map(i=>{
      if(typeof i === 'string') return i.trim();
      if(i && typeof i === 'object') return String(i.name || i.ingredient || i.food || '').trim();
      return '';
    }).filter(Boolean);
  }
  function dishTags(d){ return (d.tags || []).map(String); }
  function jaccard(a,b){
    const A = new Set(a), B = new Set(b);
    if(!A.size && !B.size) return 0;
    let inter = 0;
    A.forEach(x=>{ if(B.has(x)) inter++; });
    return inter / (A.size + B.size - inter);
  }
  function similarity(a,b){
    const ing = jaccard(dishIngredients(a).map(normIngName), dishIngredients(b).map(normIngName));
    const tag = jaccard(dishTags(a), dishTags(b));
    const cat = a.cat && a.cat === b.cat ? 1 : 0;
    return 0.5 * ing + 0.3 * tag + 0.2 * cat;
  }
  function renderGraphSelect(){
    const sel = $('#graphDish');
    if(!sel) return;
    const prev = sel.value || '';
    sel.innerHTML = (state.dishes || []).map(d=>`<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('');
    if(prev && (state.dishes || []).some(d=>d.id === prev)) sel.value = prev;
  }
  function graphOpenDish(id){ if(typeof openDetail === 'function') openDetail(id); }
  function renderGraphResult(list, title, d, emptyHint){
    const box = $('#graphResult');
    if(!box) return;
    const edges = (state.graphEdges || []).filter(e=>{
      if(!d || !e) return false;
      if(e.from === d.id) return true;
      return !!e.toId && e.toId === d.id;
    });
    let html = '';
    if(title) html += `<div class="backup-info">${esc(title)}</div>`;
    let rows = 0;
    rows += edges.length;
    if(edges.length){
      html += edges.map(e=>{
        const isReverse = e.from !== d.id;
        const openBtn = e.toId ? `<button class="mini" data-graph-open="${esc(e.toId)}" type="button">查看</button>` : '';
        return `<div class="body-row"><span class="tag">${esc(isReverse ? (e.relation || '关联') + '（反向）' : (e.relation || '关联'))}</span><b>${esc(e.label || e.to || '')}</b><span class="sp"></span>${openBtn}<button class="mini danger" data-graph-del="${esc(e.id)}" type="button">删除</button></div>`;
      }).join('');
    }
    if(list && list.length){
      rows += list.length;
      html += list.map(x=>{
        const hit = x.__hit ? `<span class="memo-meta">命中：${esc(x.__hit)}</span>` : '';
        const similar = x.score != null ? ' · 相似度 ' + Math.round(x.score*100) + '%' : '';
        return `<div class="body-row">
          <b>${esc(x.name)}</b><span class="memo-meta">${esc(x.cat || '')}${similar}</span>${hit}
          <span class="sp"></span>
          <button class="mini" data-graph-open="${esc(x.id)}" type="button">查看</button>
        </div>`;
      }).join('');
    }
    if(!rows) html += `<p class="hint" style="margin:10px 0">${esc(emptyHint || '没有找到关联菜品')}</p>`;
    box.innerHTML = html;
    $$('#graphResult [data-graph-open]').forEach(b=>b.onclick = ()=>graphOpenDish(b.dataset.graphOpen));
    $$('#graphResult [data-graph-del]').forEach(b=>b.onclick = ()=>{
      state.graphEdges = (state.graphEdges || []).filter(e=>e.id !== b.dataset.graphDel);
      save(); exploreGraph(); toast('关系已删除');
    });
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
  function openGraphRelation(){
    const id = $('#graphDish') && $('#graphDish').value;
    const d = (state.dishes || []).find(x=>x.id===id);
    if(!d){ toast('请先选择菜品'); return; }
    openModal(`<h3>添加菜品关系</h3>
      <label>当前菜品<input type="text" value="${esc(d.name)}" disabled></label>
      <label>关系类型<select id="graphRelType">
        <option value="使用食材">使用食材</option><option value="替代食材">替代食材</option>
        <option value="相似菜品">相似菜品</option><option value="同菜系">同菜系</option><option value="同技法">同技法</option>
      </select></label>
      <label>目标<input type="text" id="graphRelTarget" maxlength="50" placeholder="食材/菜品/技法名称；填已有菜名会自动双向关联"></label>
      <p class="hint">手动关系只用于本机探索，不会改变菜品原始食材数据。</p>
      <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="graphRelSave" type="button">保存</button></div>`);
    $('#graphRelSave').onclick = ()=>{
      const label = $('#graphRelTarget').value.trim();
      if(!label){ toast('请输入目标'); return; }
      state.graphEdges = state.graphEdges || [];
      const relation = $('#graphRelType').value;
      const target = (state.dishes || []).find(x=>x.id !== d.id && String(x.name || '').trim().toLowerCase() === label.toLowerCase());
      const dup = state.graphEdges.some(e=>e && e.from === d.id && ((target && e.toId === target.id) || (!target && String(e.label || '').toLowerCase() === label.toLowerCase() && e.relation === relation)));
      if(dup){ toast('这条关系已经存在'); return; }
      state.graphEdges.push({ id:uidSafe(), from:d.id, to:label, label: target ? target.name : label, relation, toId: target ? target.id : '', createdAt:Date.now() });
      if(state.graphEdges.length > 1000) state.graphEdges = state.graphEdges.slice(-1000);
      save(); closeModal(); exploreGraph(); toast(target ? ('已关联「' + target.name + '」（双向）') : '关系已添加');
    };
  }

  function exploreGraph(){
    const id = $('#graphDish') && $('#graphDish').value;
    const d = (state.dishes || []).find(x=>x.id===id);
    if(!d){ renderGraphResult([], '', null, '还没有菜品，先去添加菜品吧'); return; }
    const linked = new Set((state.graphEdges || []).filter(e=>e && ((e.from === d.id && e.toId) || e.toId === d.id)).map(e=>e.from === d.id ? e.toId : e.from));
    const list = (state.dishes || []).filter(x=>x.id !== d.id).map(x=>({ ...x, score:similarity(d,x) })).filter(x=>x.score > 0.12 || linked.has(x.id)).sort((a,b)=>b.score-a.score).slice(0,10);
    renderGraphResult(list, '与「' + d.name + '」相关（' + list.length + ' 道）', d, '暂无相似菜品：可在菜品里补充食材/标签，或点下方「添加关系」手动关联');
    renderGraphCanvas(d, list.slice(0,6));
  }
  function graphQueryTerms(q){
    const parts = String(q || '').toLowerCase().replace(/[，,、;；\/]+/g,' ').split(/\s+/).map(x=>x.trim()).filter(Boolean);
    const out = [];
    parts.forEach(p=>{
      let set = [p];
      try{ if(typeof searchTerms === 'function') set = set.concat(searchTerms(p)); }catch(e){}
      out.push(Array.from(new Set(set.map(x=>String(x).toLowerCase()))));
    });
    return out;
  }
  function searchGraphIngredient(){
    const raw = String(($('#graphIngredient') && $('#graphIngredient').value) || '').trim();
    const terms = graphQueryTerms(raw);
    if(!terms.length){
      renderGraphResult([], '按食材找菜品', null, '请输入食材名，例如：番茄、鸡蛋、土豆（多个食材用空格分开）');
      return;
    }
    const list = [];
    (state.dishes || []).forEach(d=>{
      const ings = dishIngredients(d);
      const norm = ings.map(normIngName);
      const hits = [];
      const allMatch = terms.every(aliases=>{
        const idx = norm.findIndex(n=>aliases.some(a=>n.includes(a)));
        if(idx >= 0){ if(!hits.includes(ings[idx])) hits.push(ings[idx]); return true; }
        return false;
      });
      if(allMatch) list.push({ ...d, __hit: hits.join('、') });
    });
    renderGraphResult(list, '含「' + raw + '」的菜品（' + list.length + ' 道）', null,
      '没有含「' + raw + '」的菜品。可检查菜品的食材写法，或换同义词试试（番茄/西红柿、土豆/马铃薯、香菜/芫荽）。');
  }
  $('#graphExplore') && ($('#graphExplore').onclick = exploreGraph);
  $('#graphDish') && ($('#graphDish').onchange = exploreGraph);
  $('#graphSearch') && ($('#graphSearch').onclick = searchGraphIngredient);
  $('#graphIngredient') && $('#graphIngredient').addEventListener('keydown', e=>{ if(e.key === 'Enter'){ e.preventDefault(); searchGraphIngredient(); } });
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
    return localDateStr(d);
  }
  function renderAnalytics(){
    const kind = ($('#analyticsRange') && $('#analyticsRange').value) || 'month';
    const start = rangeStart(kind);
    const cooks = (state.cookHistory || []).filter(c=>!start || String(c.date) >= start);
    const diary = getDiary().filter(d=>!start || String(d.date) >= start);
    const summary = $('#analyticsSummary');
    if(summary){
      const avgTaste = diary.filter(d=>d.tasteRating).length ? (diary.filter(d=>d.tasteRating).reduce((s,d)=>s+d.tasteRating,0) / diary.filter(d=>d.tasteRating).length).toFixed(1) : '--';
      const expiring = (state.pantry || []).filter(p=>p.expiry && p.expiry >= today() && p.expiry <= localDateStr(Date.now()+3*86400000)).length;
      const events = (state.dietEvents || []).filter(e=>!start || localDateStr(e.timestamp) >= start);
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
        if(local.syncDevice && r.syncDevice && local.syncDevice !== r.syncDevice) mergeConflicts.push({entity:key,id:r.id});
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
    try{ if(typeof renderDishes==='function') renderDishes(); if(typeof renderMemos==='function') renderMemos(); if(typeof renderBody==='function') renderBody(); renderDiary(); renderTagManager(); }catch(e){}
    return { added, removed, conflicts: mergeConflicts.length };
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
      ['dishes','memos','diary','pantry','profiles','books','music','wallImages','cookHistory','leftovers','nutritionLibrary','tagGroups','graphEdges'].forEach(k=>mergeList(k, remote[k]));
      if(remote.body && remote.body.records && state.body){
        const keys = new Set((state.body.records||[]).map(r=>r.memberId+'|'+r.date));
        (remote.body.records||[]).forEach(r=>{ const k=r.memberId+'|'+r.date; if(!keys.has(k)){ state.body.records.push(r); keys.add(k); added++; } });
      }
      if(typeof window.__menuNormalizeMediaUrls === 'function') window.__menuNormalizeMediaUrls(new Set((mediaInfo && mediaInfo.videoNames) || []));
      save(); if(typeof renderDishes==='function') renderDishes(); if(typeof renderMemos==='function') renderMemos(); if(typeof renderBody==='function') renderBody(); renderDiary();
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
    ensureState(); normalizeAllDiaries(); renderDiary(); renderSchedPicker(); renderGraphSelect(); renderAnalytics(); renderCookWall(); updateCookWallDir(); renderTagManager(); renderMemoTodos(); renderMemoTags(); renderTrash(); renderLeftovers(); renderVersions(); renderDataSafety(); syncInfo(); if(typeof updateBackupHistoryUI === 'function') updateBackupHistoryUI();
  }

  /* ---------------- restored UI modules ---------------- */
  function tagHas(dish, key, t){
    if(!dish || !Array.isArray(dish.tags)) return false;
    return dish.tags.includes(key) || dish.tags.includes(t);
  }
  function renderTagManager(){
    const box = $('#tagGroupsBox');
    if(!box) return;
    if(!Array.isArray(state.tagGroups)) state.tagGroups = [];
    if(!state.tagGroups.length){
      state.tagGroups = [
        { id:'taste', name:'口味', tags:['清淡','微辣','香辣','酸甜'] },
        { id:'scene', name:'场景', tags:['快手','下饭','宴客','早餐'] },
        { id:'style', name:'风格', tags:['家常','川味','粤式','西式'] }
      ];
      save();
    }
    const sel = $('#tagDish');
    const prev = sel ? (sel.value || '') : '';
    if(sel){
      sel.innerHTML = (state.dishes||[]).map(d=>`<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('');
      if(prev && (state.dishes||[]).some(d=>d.id === prev)) sel.value = prev;
      sel.onchange = ()=>{ renderTagManager(); };
    }
    if(!(state.dishes||[]).length){
      box.innerHTML = '<p class="hint" style="margin:10px 0">还没有菜品，请先到「菜品库」添加菜品后再打标签。</p>';
      return;
    }
    const dish = (state.dishes||[]).find(d=>d.id === (sel && sel.value));
    box.innerHTML = state.tagGroups.map((g, gIdx)=>`<div class="body-row" style="align-items:flex-start;flex-wrap:wrap;gap:8px;margin:10px 0">
      <b style="min-width:48px;padding-top:6px">${esc(g.name)}</b>
      <div class="tag-pick" style="flex:1;min-width:0">
        ${(g.tags||[]).map((t, tIdx)=>{ const key=g.name+'/'+t; const on=dish && tagHas(dish, key, t);
          return `<span class="tag-cell"><button class="mini ${on?'on':''}" data-tag-toggle="${esc(key)}" data-tag-name="${esc(t)}" type="button" aria-pressed="${on?'true':'false'}">${esc(t)}</button><button class="tag-x" data-tag-del-tag="${gIdx}|${tIdx}" type="button" aria-label="删除标签 ${esc(t)}">×</button></span>`; }).join('') || '<span class="hint" style="margin:0;padding-top:6px">暂无标签</span>'}
        <button class="mini" data-tag-add="${esc(g.id)}" type="button">＋标签</button>
      </div>
      <button class="mini danger" data-tag-del-group="${gIdx}" type="button">删组</button>
    </div>`).join('') +
      `<div class="row" style="margin-top:6px"><button class="mini" id="tagManageDish" type="button">编辑所选菜品标签</button>${dish ? `<span class="memo-meta">当前：${esc(dish.name)}</span>` : ''}</div>`;
    box.querySelectorAll('[data-tag-toggle]').forEach(b=>b.onclick = ()=>{
      const d=(state.dishes||[]).find(x=>x.id===(sel&&sel.value)); if(!d){ toast('请先选择菜品'); return; }
      if(!Array.isArray(d.tags)) d.tags=[];
      const key=b.dataset.tagToggle, t=b.dataset.tagName || key.split('/').pop();
      const wasOn = d.tags.includes(key) || d.tags.includes(t);
      d.tags = d.tags.filter(x=>x !== key && x !== t);
      if(!wasOn) d.tags.push(key);
      save(); renderTagManager(); if(typeof renderDishes==='function') renderDishes();
      toast((wasOn ? '已移除：' : '已添加：') + key);
    });
    box.querySelectorAll('[data-tag-add]').forEach(b=>b.onclick = ()=>{
      const g=state.tagGroups.find(x=>x.id===b.dataset.tagAdd); if(!g) return;
      openModal(`<h3>添加标签 · ${esc(g.name)}</h3><label>标签名<input type="text" id="tagNewName" maxlength="12" placeholder="例如 微辣"></label>
        <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="tagNewSave" type="button">添加</button></div>`);
      $('#tagNewSave').onclick=()=>{ const name=$('#tagNewName').value.trim(); if(!name){toast('请输入标签名');return;} if(name.includes('/')){toast('标签名不能包含 /');return;} if(g.tags.includes(name)){toast('标签已存在');return;} g.tags.push(name); save(); closeModal(); renderTagManager(); toast('标签已添加'); };
    });
    box.querySelectorAll('[data-tag-del-tag]').forEach(b=>b.onclick = async ()=>{
      const [gi, ti] = String(b.dataset.tagDelTag).split('|').map(Number);
      const g = state.tagGroups[gi]; if(!g) return;
      const t = g.tags[ti]; if(t == null) return;
      const key = g.name + '/' + t;
      const sure = await confirmDanger('删除标签', '将删除标签「' + key + '」，并同时从所有菜品中移除。确定继续？', '删除');
      if(!sure) return;
      g.tags.splice(ti, 1);
      (state.dishes||[]).forEach(d=>{ if(d && Array.isArray(d.tags)) d.tags = d.tags.filter(x=>x !== key && x !== t); });
      save(); renderTagManager(); if(typeof renderDishes==='function') renderDishes(); toast('标签已删除');
    });
    box.querySelectorAll('[data-tag-del-group]').forEach(b=>b.onclick = async ()=>{
      const gi = Number(b.dataset.tagDelGroup);
      const g = state.tagGroups[gi]; if(!g) return;
      const sure = await confirmDanger('删除标签组', '将删除「' + g.name + '」组及其 ' + (g.tags||[]).length + ' 个标签，并同步从菜品中移除对应标签。确定继续？', '删除');
      if(!sure) return;
      const keys = new Set((g.tags||[]).map(t=>g.name + '/' + t));
      const bare = new Set(g.tags||[]);
      (state.dishes||[]).forEach(d=>{ if(d && Array.isArray(d.tags)) d.tags = d.tags.filter(x=>!keys.has(x) && !bare.has(x)); });
      state.tagGroups.splice(gi, 1);
      save(); renderTagManager(); if(typeof renderDishes==='function') renderDishes(); toast('标签组已删除');
    });
    const manage=$('#tagManageDish');
    if(manage) manage.onclick=()=>{
      const d=(state.dishes||[]).find(x=>x.id===(sel&&sel.value)); if(!d) return;
      openModal(`<h3>编辑标签 · ${esc(d.name)}</h3><label>标签（逗号分隔，支持 组/标签）<input type="text" id="tagDishInput" maxlength="300" value="${esc((d.tags||[]).join(','))}"></label>
        <p class="hint">示例：口味/微辣, 场景/下饭, 家常</p>
        <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="tagDishSave" type="button">保存</button></div>`);
      $('#tagDishSave').onclick=()=>{ d.tags=$('#tagDishInput').value.split(/[,，、\s]+/).map(x=>x.trim()).filter(Boolean).slice(0,20); save(); closeModal(); renderTagManager(); if(typeof renderDishes==='function') renderDishes(); toast('标签已保存'); };
    };
  }
  $('#tagAddGroup') && ($('#tagAddGroup').onclick = ()=>{
    openModal(`<h3>新建标签组</h3><label>组名<input type="text" id="tagGroupName" maxlength="12" placeholder="例如 辣度"></label>
      <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="tagGroupSave" type="button">创建</button></div>`);
    $('#tagGroupSave').onclick=()=>{ const name=$('#tagGroupName').value.trim(); if(!name){toast('请输入组名');return;} if(name.includes('/')){toast('组名不能包含 /');return;} if(state.tagGroups.some(g=>g.name===name)){toast('该标签组已存在');return;} state.tagGroups.push({id:uidSafe(),name,tags:[]}); save(); closeModal(); renderTagManager(); toast('标签组已创建'); };
  });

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

  function collectCookWall(){
    const out=[], seen=new Set(); const push=(url,name,type)=>{ if(!url||seen.has(url))return; seen.add(url); out.push({url,name,type}); };
    getDiary().forEach(d=>(d.photos||[]).forEach((u,i)=>push(u,(d.title||d.dishName||'烹饪')+' 成品 '+(i+1),'diary')));
    (state.dishes||[]).forEach(d=>(d.images||[]).forEach((u,i)=>push(u,(d.name||'菜品')+' 图片 '+(i+1),'dish')));
    (state.wallImages||[]).forEach((u,i)=>push(u,'我上传的 '+(i+1),'upload'));
    return out;
  }
  window.mmCollectCookWall = collectCookWall;
  let cookWallFilter='all';

  let wallPhotoWaiter = null, wallPhotoQueue = Promise.resolve(), wallPhotoIgnoreUntil = 0;
  window.onNativeWallPhoto = function(url){
    if(Date.now() < wallPhotoIgnoreUntil) return;
    const w=wallPhotoWaiter; wallPhotoWaiter=null; if(w) w(url||'');
  };
  function saveWallPhotoData(dataUrl){
    if(!(window.AndroidBridge && AndroidBridge.saveWallPhoto)) return Promise.resolve(dataUrl);
    const run = async ()=>{
      const wait = wallPhotoIgnoreUntil - Date.now();
      if(wait > 0) await new Promise(r=>setTimeout(r, wait + 20));
      return await new Promise(resolve=>{
        let settled=false;
        const finish=(url, timedOut)=>{
          if(settled) return; settled=true; clearTimeout(timer); wallPhotoWaiter=null;
          if(timedOut){ wallPhotoIgnoreUntil=Date.now()+5000; try{ log.error('图片墙照片保存超时，未写入 Base64，请重试'); }catch(e){} }
          resolve(url||'');
        };
        wallPhotoWaiter=(url)=>finish(url,false);
        try{ AndroidBridge.saveWallPhoto(dataUrl); }catch(e){ finish('',false); }
        const timer=setTimeout(()=>finish('',true), 15000);
      });
    };
    const p = wallPhotoQueue.then(run, run);
    wallPhotoQueue = p.catch(()=>{});
    return p;
  }

  function renderCookWall(){
    const grid=$('#cookWallGrid'); if(!grid) return;
    const all=collectCookWall(); const list=cookWallFilter==='all'?all:all.filter(x=>x.type===cookWallFilter);
    $$('#cookWallCard [data-cook-wall-filter]').forEach(b=>{ const on=b.dataset.cookWallFilter===cookWallFilter; b.classList.toggle('on',on); b.setAttribute('aria-pressed', on?'true':'false'); });
    const count=$('#cookWallCount'); if(count) count.textContent=list.length?list.length+' 张':'';
    if(!list.length){
      const emptyText = all.length ? '当前分类下没有图片，点「全部」查看其它图片。' : '还没有图片。可在日记里添加成品照片、给菜品添加图片，或点右上角「上传图片」。';
      grid.innerHTML='<div class="cook-wall-empty">'+emptyText+'</div>'; return;
    }
    grid.innerHTML=list.map((item,i)=>`<button type="button" data-cook-wall="${i}" title="${esc(item.name)}"><img src="${esc(item.url)}" alt="${esc(item.name)}" loading="lazy" decoding="async"></button>`).join('');
    grid.querySelectorAll('[data-cook-wall]').forEach(b=>b.onclick=()=>{ const item=list[Number(b.dataset.cookWall)]; if(item&&typeof previewWallImage==='function') previewWallImage(item); });
  }
  function updateCookWallDir(){ const el=$('#cookWallDirInfo'); if(el) el.textContent=nativeFolders.image?'保存到：'+nativeFolders.image:'未选择保存文件夹（将保存到系统下载目录）'; }
  window.mmUpdateCookWallDir = updateCookWallDir;
  $$('#cookWallCard [data-cook-wall-filter]').forEach(b=>b.onclick=()=>{ cookWallFilter=b.dataset.cookWallFilter; renderCookWall(); });
  $('#cookWallPick') && ($('#cookWallPick').onclick=()=>{ if(typeof hasNativeFolderApi==='function'&&hasNativeFolderApi()){try{AndroidBridge.pickFolder('image');}catch(e){toast('无法选择文件夹');}}else toast('当前环境不支持选择文件夹'); });
  $('#cookWallSaveAll') && ($('#cookWallSaveAll').onclick=async()=>{
    const btn = $('#cookWallSaveAll'); if(btn && btn.disabled) return;
    const list=collectCookWall().filter(x=>cookWallFilter==='all'||x.type===cookWallFilter);
    if(!list.length){toast('没有可保存的照片');return;}
    if(btn) btn.disabled = true;
    let ok=0;
    try{
      for(let i=0;i<list.length;i++){
        if(btn) btn.textContent = '保存中 ' + (i+1) + '/' + list.length;
        try{ if(await saveWallImage(list[i],true)) ok++; }catch(e){}
      }
    }finally{ if(btn){ btn.disabled=false; btn.textContent='全部保存'; } }
    toast('已保存 '+ok+' / '+list.length+' 张');
  });


  $('#wallUpload') && ($('#wallUpload').onclick=()=>{ const f=$('#wallFile'); if(f) f.click(); });
  $('#wallFile') && ($('#wallFile').onchange=async e=>{
    const files=Array.from(e.target.files||[]); e.target.value='';
    if(!files.length) return;
    if(!Array.isArray(state.wallImages)) state.wallImages=[];
    let added=0, failed=0;
    for(const f of files){
      try{ const data=await compressImage(f); const url=await saveWallPhotoData(data); if(url){ state.wallImages.push(url); added++; } else failed++; }
      catch(err){ failed++; log.warn('图片墙上传失败: '+(err.message||err)); }
    }
    if(state.wallImages.length>200) state.wallImages=state.wallImages.slice(-200);
    if(added){ cookWallFilter = 'upload'; }
    save(); renderCookWall(); renderDataSafety();
    if(typeof renderImageWall==='function') renderImageWall();
    toast(added ? ('已加入图片墙 ' + added + ' 张' + (failed ? '，失败 ' + failed + ' 张' : '')) : '图片保存失败，请重试');
  });

  function openDietEventForm(){
    openModal(`<h3>记录采购 / 丢弃</h3>
      <label>类型<select id="dietEventType"><option value="purchase">采购</option><option value="discard">丢弃</option></select></label>
      <label>食材<input type="text" id="dietEventIngredient" maxlength="50" placeholder="例如 番茄"></label>
      <label>数量<input type="text" id="dietEventAmount" maxlength="30" placeholder="例如 2 斤"></label>
      <label>金额（元）<input type="number" id="dietEventCost" min="0" step="0.01" placeholder="可选"></label>
      <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="dietEventSave" type="button">保存</button></div>`);
    $('#dietEventSave').onclick=()=>{ ensureState(); state.dietEvents.push({id:uidSafe(),type:$('#dietEventType').value,timestamp:Date.now(),ingredient:$('#dietEventIngredient').value.trim().slice(0,50),amount:$('#dietEventAmount').value.trim().slice(0,30),cost:Math.max(0,Number($('#dietEventCost').value)||0),memberId:null,sourceId:''}); if(state.dietEvents.length>2000) state.dietEvents=state.dietEvents.slice(-2000); save(); closeModal(); renderAnalytics(); toast('已记录'); };
  }


  /* ---------------- recycle bin / leftovers / versions / export ---------------- */
  function ensureLifecycle(){
    ensureState();
    if(!Array.isArray(state.trash)) state.trash = [];
    if(!state.dishVersions || typeof state.dishVersions !== 'object') state.dishVersions = {};
    if(!Array.isArray(state.leftovers)) state.leftovers = [];
  }
  window.mmTrashPut = function(type, data){
    ensureLifecycle();
    if(!data) return;
    state.trash.push({ id:uidSafe(), type, data:JSON.parse(JSON.stringify(data)), deletedAt:Date.now() });
    if(state.trash.length > 200) state.trash = state.trash.slice(-200);
    save(); renderTrash();
  };
  window.mmSaveDishVersion = function(dish){
    ensureLifecycle();
    if(!dish || !dish.id) return;
    const list = state.dishVersions[dish.id] || [];
    list.push({ at:Date.now(), data:JSON.parse(JSON.stringify(dish)) });
    state.dishVersions[dish.id] = list.slice(-5);
    save();
  };
  function renderTrash(){
    const box=$('#trashList'); if(!box) return; ensureLifecycle();
    const count=$('#trashCount'); if(count) count.textContent=state.trash.length?state.trash.length+' 项':'';
    if(!state.trash.length){ box.innerHTML='<p class="hint" style="margin:10px 0">回收站是空的。</p>'; return; }
    const label={dish:'菜品',memo:'备忘',diary:'日记'};
    box.innerHTML=state.trash.slice().reverse().map(t=>`<div class="body-row">
      <span class="tag">${esc(label[t.type]||t.type)}</span><b>${esc((t.data&&(t.data.name||t.data.title||t.data.dishName))||'未命名')}</b>
      <span class="memo-meta">${new Date(t.deletedAt).toLocaleDateString('zh-CN')}</span><span class="sp"></span>
      <button class="mini" data-trash-restore="${esc(t.id)}" type="button">恢复</button>
      <button class="mini danger" data-trash-del="${esc(t.id)}" type="button">彻底删除</button>
    </div>`).join('');
    box.querySelectorAll('[data-trash-restore]').forEach(b=>b.onclick=()=>{
      const t=state.trash.find(x=>x.id===b.dataset.trashRestore); if(!t) return;
      const d=t.data;
      if(t.type==='dish' && !state.dishes.some(x=>x.id===d.id)) state.dishes.push(d);
      if(t.type==='memo' && !state.memos.some(x=>x.id===d.id)) state.memos.push(d);
      if(t.type==='diary' && !state.diary.some(x=>x.id===d.id)) state.diary.push(d);
      state.trash=state.trash.filter(x=>x.id!==t.id); save(); renderTrash(); if(typeof renderDishes==='function') renderDishes(); if(typeof renderMemos==='function') renderMemos(); renderDiary(); toast('已恢复');
    });
    box.querySelectorAll('[data-trash-del]').forEach(b=>b.onclick=()=>{
      const t=state.trash.find(x=>x.id===b.dataset.trashDel);
      try{
        if(t && t.type==='dish' && typeof cleanupDishMedia==='function') cleanupDishMedia(t.data, state.dishes||[]);
        if(t && t.type==='memo' && t.data && (t.data.path||t.data.uri) && window.AndroidBridge && AndroidBridge.deleteMemo){ AndroidBridge.deleteMemo(t.data.uri||'', t.data.path||'', t.data.fileName||''); }
      }catch(e){}
      state.trash=state.trash.filter(x=>x.id!==b.dataset.trashDel); save(); renderTrash(); toast('已彻底删除');
    });
  }
  function renderLeftovers(){
    const box=$('#leftoverList'); if(!box) return; ensureLifecycle();
    const list=state.leftovers.slice().sort((a,b)=>String(a.expiry).localeCompare(String(b.expiry)));
    if(!list.length){ box.innerHTML='<p class="hint" style="margin:10px 0">还没有剩菜/备餐记录。</p>'; return; }
    box.innerHTML=list.map(l=>{ const expired=l.expiry && l.expiry < today(); return `<div class="body-row">
      <b>${esc(l.dishName)}</b><span class="memo-meta">${l.portions||1} 份 · ${esc(l.expiry||'未设期限')}${expired?' · 已过期':''}</span>
      <span class="sp"></span><button class="mini" data-left-eat="${esc(l.id)}" type="button">吃掉一份</button><button class="mini danger" data-left-del="${esc(l.id)}" type="button">删除</button>
    </div>`; }).join('');
    box.querySelectorAll('[data-left-eat]').forEach(b=>b.onclick=()=>{ const l=state.leftovers.find(x=>x.id===b.dataset.leftEat); if(!l)return; l.portions=Math.max(0,(l.portions||1)-1); if(l.portions<=0) state.leftovers=state.leftovers.filter(x=>x.id!==l.id); save(); renderLeftovers(); });
    box.querySelectorAll('[data-left-del]').forEach(b=>b.onclick=()=>{ state.leftovers=state.leftovers.filter(x=>x.id!==b.dataset.leftDel); save(); renderLeftovers(); });
  }
  function openLeftoverForm(){
    ensureLifecycle();
    openModal(`<h3>记录剩菜/备餐</h3>
      <label>菜品<select id="leftDish">${(state.dishes||[]).map(d=>`<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('')}</select></label>
      <label>份数<input type="number" id="leftPortions" min="1" max="20" value="2"></label>
      <label>保质到<input type="date" id="leftExpiry" value="${localDateStr(Date.now()+2*86400000)}"></label>
      <div class="actions"><button class="btn" onclick="closeModal()" type="button">取消</button><button class="btn primary" id="leftSave" type="button">保存</button></div>`);
    $('#leftSave').onclick=()=>{ const d=(state.dishes||[]).find(x=>x.id===$('#leftDish').value); if(!d)return; state.leftovers.push({id:uidSafe(),dishId:d.id,dishName:d.name,portions:Math.max(1,Number($('#leftPortions').value)||1),expiry:$('#leftExpiry').value,createdAt:Date.now()}); save(); closeModal(); renderLeftovers(); toast('已记录'); };
  }
  function renderVersions(){
    const sel=$('#versionDish'); const box=$('#versionList'); if(!sel||!box) return; ensureLifecycle();
    sel.innerHTML=(state.dishes||[]).map(d=>`<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('');
    const id=sel.value; const list=state.dishVersions[id]||[];
    if(!list.length){ box.innerHTML='<p class="hint" style="margin:10px 0">还没有历史版本；编辑菜品后自动保留最近 5 个。</p>'; return; }
    box.innerHTML=list.slice().reverse().map((v,i)=>`<div class="body-row"><b>${new Date(v.at).toLocaleString('zh-CN',{hour12:false})}</b><span class="memo-meta">${esc((v.data.name||'')+' · '+(v.data.ingredients||[]).length+' 种食材')}</span><span class="sp"></span><button class="mini" data-ver-restore="${i}" type="button">恢复</button></div>`).join('');
    box.querySelectorAll('[data-ver-restore]').forEach(b=>b.onclick=()=>{ const v=list[Number(b.dataset.verRestore)]; const d=state.dishes.find(x=>x.id===id); if(!v||!d)return; Object.assign(d, JSON.parse(JSON.stringify(v.data))); save(); renderVersions(); if(typeof renderDishes==='function') renderDishes(); toast('已恢复历史版本'); });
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
    const diag={version:(typeof APP_VERSION_FALLBACK!=='undefined'?APP_VERSION_FALLBACK:''),generatedAt:new Date().toISOString(),counts:{dishes:(state.dishes||[]).length,memos:(state.memos||[]).length,diary:(state.diary||[]).length,trash:(state.trash||[]).length},errors:(typeof errorHistory!=='undefined'?errorHistory:[]).slice(-50),ua:navigator.userAgent};
    exportText('诊断包_'+today()+'.json',JSON.stringify(diag,null,2),'download');
  }
  function renderDataSafety(){
    const el=$('#dataSafetyInfo'); if(!el) return; ensureLifecycle();
    const photos=(state.diary||[]).reduce((n,d)=>n+((d.photos||[]).length),0);
    const images=(state.dishes||[]).reduce((n,d)=>n+((d.images||[]).length),0);
    const wall=(state.wallImages||[]).length;
    el.textContent='日记照片 '+photos+' 张 · 菜品图片 '+images+' 张 · 图片墙 '+wall+' 张 · 回收站 '+state.trash.length+' 项 · 剩菜 '+state.leftovers.length+' 条。媒体文件保存在本机图片目录；完整备份会打包本地照片原图，立即备份/自动快照不含原图。';
  }
  $('#leftoverAdd') && ($('#leftoverAdd').onclick=openLeftoverForm);
  $('#exportRecipes') && ($('#exportRecipes').onclick=exportRecipesCsv);
  $('#exportShopping') && ($('#exportShopping').onclick=exportShoppingTxt);
  $('#exportDiag') && ($('#exportDiag').onclick=exportDiagnostics);
  $('#dataSafetyRefresh') && ($('#dataSafetyRefresh').onclick=renderDataSafety);
  $('#versionDish') && ($('#versionDish').onchange=renderVersions);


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


  /* ---------------- 一级菜单：完整烹饪日记 ---------------- */
  let diaryMode = 'list';
  let diaryEditingId = null;
  let diaryDraftPhotos = [];
  const DIARY_DRAFT_KEY = 'menu-cook-diary-draft-v1';
  function diaryEsc(v){ return esc(String(v == null ? '' : v)); }
  function diaryDate(){ return today(); }
  function diaryList(){
    ensureState();
    return state.diary.slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')) || String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
  }
  function diaryStats(){
    const list=diaryList();
    const avg = list.length ? Math.round(list.reduce((s,d)=>s+(Number(d.cookTime)||0),0)/list.length) : 0;
    const dishCount={}; list.forEach(d=>{ if(d.dishName) dishCount[d.dishName]=(dishCount[d.dishName]||0)+1; });
    const top=Object.keys(dishCount).sort((a,b)=>dishCount[b]-dishCount[a])[0]||'—';
    return {total:list.length, avg, top};
  }
  function renderCookDiaryPage(){
    const host=document.getElementById('diaryApp'); if(!host) return;
    if(diaryMode==='editor') renderDiaryEditor(host);
    else if(diaryMode==='detail') renderDiaryDetail(host);
    else renderDiaryHome(host);
  }
  function renderDiaryHome(host){
    const st=diaryStats();
    const rows=diaryList();
    host.innerHTML = `<div class="card" style="margin-bottom:12px">
      <div class="row" style="margin:0 0 8px"><h4 style="margin:0;font-size:18px">烹饪日记</h4><span class="sp"></span><button class="btn primary" id="diaryNew" type="button">＋ 新建</button></div>
      <div class="body-summary" style="grid-template-columns:repeat(3,1fr)"><div><b>${st.total}</b><small>篇日记</small></div><div><b>${st.avg}</b><small>平均分钟</small></div><div><b style="font-size:15px">${diaryEsc(st.top)}</b><small>最常做</small></div></div>
      <input type="search" id="diarySearch" placeholder="搜索标题、菜名、标签" style="margin-top:10px" value="${diaryEsc(diarySearch)}">
    </div>
    <div id="diaryRows">${diaryRowsHtml(rows)}</div>`;
    const q=document.getElementById('diarySearch');
    if(q){ q.oninput=()=>{ diarySearch=q.value; const box=document.getElementById('diaryRows'); if(box) box.innerHTML=diaryRowsHtml(diaryList()); bindDiaryRows(); }; }
    document.getElementById('diaryNew').onclick=()=>openDiaryEditor(null);
    bindDiaryRows();
  }
  let diarySearch='';
  function diaryRowsHtml(rows){
    const q=(diarySearch||'').toLowerCase();
    const list=rows.filter(d=>!q || [d.title,d.dishName,d.notes&&d.notes.good,d.tags&&d.tags.join(' ')].join(' ').toLowerCase().includes(q));
    if(!list.length) return '<div class="empty">还没有日记，点右上角「＋ 新建」记录第一次下厨。</div>';
    return list.map(d=>{
      const tags=(d.tags||[]).slice(0,4).map(t=>`<span class="pill">${diaryEsc(t)}</span>`).join('');
      return `<div class="card diary-card" data-diary-id="${diaryEsc(d.id)}" style="margin-bottom:10px;cursor:pointer">
        <div class="row" style="margin:0 0 4px"><b style="font-size:15px">${diaryEsc(d.title||d.dishName||'未命名日记')}</b><span class="sp"></span><span class="memo-meta">${diaryEsc(d.date||'')}</span></div>
        <div class="memo-meta">${d.dishName?'菜品：'+diaryEsc(d.dishName):'自由烹饪'} · 耗时 ${(Number(d.prepTime)||0)+(Number(d.cookTime)||0)} 分钟 · 口味 ${Number(d.taste)||0}/5</div>
        ${d.notes&&(d.notes.good||d.notes.problem)?`<div style="margin-top:6px;font-size:12px;color:var(--muted)">${diaryEsc((d.notes.good||'')+(d.notes.problem?' · 问题：'+d.notes.problem:''))}</div>`:''}
        <div class="row" style="margin-top:6px">${tags}<span class="sp"></span>${(d.photos&&d.photos.length)?`<span class="memo-meta">📷 ${d.photos.length}</span>`:''}</div>
      </div>`;
    }).join('');
  }
  function bindDiaryRows(){
    document.querySelectorAll('[data-diary-id]').forEach(el=>{ el.onclick=()=>{ diaryEditingId=el.dataset.diaryId; diaryMode='detail'; renderCookDiaryPage(); }; });
  }
  function openDiaryEditor(id){
    diaryEditingId=id||null;
    diaryMode='editor';
    diaryDraftPhotos = [];
    if(id){
      const d=diaryList().find(x=>x.id===id);
      if(d) diaryDraftPhotos=(d.photos||[]).slice();
    }else{
      let draft=null; try{ draft=JSON.parse(localStorage.getItem(DIARY_DRAFT_KEY)||'null'); }catch(e){}
      if(draft && draft.savedAt && Date.now()-draft.savedAt < 7*86400000){ setTimeout(()=>toast('已恢复上次未保存的日记草稿'),300); }
    }
    renderCookDiaryPage();
  }
  function diaryField(id,label,value,type,extra){
    return `<label>${label}${type==='textarea'?`<textarea id="${id}" rows="3">${diaryEsc(value)}</textarea>`:`<input id="${id}" type="${type||'text'}" value="${diaryEsc(value)}" ${extra||''}>`}</label>`;
  }
  function renderDiaryEditor(host){
    let d = diaryEditingId ? (diaryList().find(x=>x.id===diaryEditingId)||{}) : {};
    let draft=null; try{ draft=JSON.parse(localStorage.getItem(DIARY_DRAFT_KEY)||'null'); }catch(e){}
    if(!diaryEditingId && draft && draft.data && typeof draft.data === 'object' && Date.now()-(Number(draft.savedAt)||0)<7*86400000){
      d = Object.assign({}, draft.data);
      d.photos = Array.isArray(d.photos) ? d.photos : [];
    }
    if(!diaryEditingId) diaryDraftPhotos=(Array.isArray(d.photos)?d.photos:[]).slice();
    const dishes=state.dishes||[];
    const options=dishes.map(x=>`<option value="${diaryEsc(x.id)}" ${d.dishId===x.id?'selected':''}>${diaryEsc(x.name)}</option>`).join('');
    const notes=d.notes||{};
    host.innerHTML = `<div class="card">
      <div class="row" style="margin:0 0 10px"><h4 style="margin:0">${diaryEditingId?'编辑日记':'新建烹饪日记'}</h4><span class="sp"></span><button class="btn sm" id="diaryCancel" type="button">取消</button></div>
      ${diaryField('diaryTitle','标题',d.title||'', 'text')}
      <div class="row" style="gap:8px"><label style="flex:1">日期<input type="date" id="diaryDate" value="${diaryEsc(d.date||diaryDate())}"></label><label style="flex:1">时段<input id="diaryMeal" value="${diaryEsc(d.meal||'晚餐')}" placeholder="早/午/晚餐"></label></div>
      <div class="row" style="gap:8px"><label style="flex:1">地点<input id="diaryLocation" value="${diaryEsc(d.location||'')}" placeholder="家/厨房"></label><label style="flex:0 0 92px">份数<input type="number" id="diaryServings" min="1" max="20" value="${Number(d.servings)||2}"></label></div>
      <div class="row" style="gap:8px"><label style="flex:1">准备分钟<input type="number" id="diaryPrep" min="0" value="${Number(d.prepTime)||0}"></label><label style="flex:1">烹制分钟<input type="number" id="diaryCook" min="0" value="${Number(d.cookTime)||0}"></label></div>
      <label>绑定菜谱（可选）<select id="diaryDish"><option value="">不绑定，自由日记</option>${options}</select></label>
      <div class="row" style="gap:8px"><label style="flex:1">口味 (0-5)<input type="number" id="diaryTaste" min="0" max="5" value="${Number(d.taste)||0}"></label><label style="flex:1">难度<input type="number" id="diaryDifficulty" min="0" max="5" value="${Number(d.difficulty)||0}"></label><label style="flex:1">卖相<input type="number" id="diaryAppearance" min="0" max="5" value="${Number(d.appearance)||0}"></label></div>
      <label>本次实际用料（每行一种）<textarea id="diaryIngredients" rows="4">${diaryEsc(d.actualIngredients||'')}</textarea></label>
      <label>分步过程（每行一步，可写火候/调整）<textarea id="diarySteps" rows="5">${diaryEsc(d.stepsLog||'')}</textarea></label>
      <label>成功点<textarea id="diaryGood" rows="2">${diaryEsc(notes.good||'')}</textarea></label>
      <label>翻车问题<textarea id="diaryProblem" rows="2">${diaryEsc(notes.problem||'')}</textarea></label>
      <label>下次改进<textarea id="diaryNext" rows="2">${diaryEsc(notes.next||'')}</textarea></label>
      <label>标签（逗号分隔）<input id="diaryTags" value="${diaryEsc((d.tags||[]).join(','))}"></label>
      <div class="lbl">照片</div>
      <div id="diaryPhotoBox" class="thumbs"></div>
      <input type="file" id="diaryPhotoFile" accept="image/*" multiple hidden>
      <div class="row" style="margin:8px 0"><button class="btn sm" id="diaryPhotoAdd" type="button">添加照片</button><span class="hint">最多 6 张</span></div>
      <div class="row" style="margin-top:10px"><button class="btn" id="diarySaveDraft" type="button">存草稿</button><span class="sp"></span><button class="btn primary" id="diarySave" type="button">保存日记</button></div>
      <p class="hint">草稿会自动保存；至少填写标题或添加照片才能保存。</p>
    </div>`;
    renderDiaryPhotoBox();
    document.getElementById('diaryCancel').onclick=()=>{ diaryMode='list'; diaryEditingId=null; renderCookDiaryPage(); };
    document.getElementById('diaryPhotoAdd').onclick=()=>document.getElementById('diaryPhotoFile').click();
    document.getElementById('diaryPhotoFile').onchange=async e=>{
      const files=Array.from(e.target.files||[]); e.target.value='';
      for(const f of files.slice(0, Math.max(0,6-diaryDraftPhotos.length))){
        try{ const data=await compressImage(f); const url=await saveDiaryPhotoData(data); if(url) diaryDraftPhotos.push(url); else toast('照片保存失败，请重试'); }catch(err){ log.warn('日记照片失败: '+(err.message||err)); toast('照片保存失败，请重试'); }
      }
      renderDiaryPhotoBox(); saveDiaryDraft(true);
    };
    ['diaryTitle','diaryDate','diaryMeal','diaryLocation','diaryServings','diaryPrep','diaryCook','diaryDish','diaryTaste','diaryDifficulty','diaryAppearance','diaryIngredients','diarySteps','diaryGood','diaryProblem','diaryNext','diaryTags'].forEach(id=>{ const el=document.getElementById(id); if(el) el.addEventListener('input',()=>saveDiaryDraft(false)); });
    document.getElementById('diarySaveDraft').onclick=()=>{ saveDiaryDraft(true); toast('草稿已保存'); };
    document.getElementById('diarySave').onclick=saveDiaryEntry;
  }
  function renderDiaryPhotoBox(){
    const box=document.getElementById('diaryPhotoBox'); if(!box) return;
    box.innerHTML = diaryDraftPhotos.map((u,i)=>`<div style="position:relative"><img src="${diaryEsc(u)}" loading="lazy"><button class="mini" data-diary-photo-del="${i}" type="button" style="position:absolute;top:2px;right:2px">✕</button></div>`).join('') || '<span class="hint">还没有照片，可添加备菜、过程或成品图。</span>';
    box.querySelectorAll('[data-diary-photo-del]').forEach(b=>b.onclick=()=>{ diaryDraftPhotos.splice(Number(b.dataset.diaryPhotoDel),1); renderDiaryPhotoBox(); saveDiaryDraft(true); });
  }
  function collectDiaryForm(){
    const val=id=>{ const el=document.getElementById(id); return el?el.value.trim():''; };
    return {
      title: val('diaryTitle'), date: val('diaryDate')||diaryDate(), meal:val('diaryMeal'), location:val('diaryLocation'),
      servings:Number(val('diaryServings'))||1, prepTime:Number(val('diaryPrep'))||0, cookTime:Number(val('diaryCook'))||0,
      dishId: val('diaryDish'), dishName:(state.dishes.find(x=>x.id===val('diaryDish'))||{}).name||'',
      taste:Number(val('diaryTaste'))||0, difficulty:Number(val('diaryDifficulty'))||0, appearance:Number(val('diaryAppearance'))||0,
      actualIngredients:val('diaryIngredients'), stepsLog:val('diarySteps'),
      notes:{good:val('diaryGood'),problem:val('diaryProblem'),next:val('diaryNext')},
      notesText:[val('diaryGood'),val('diaryProblem'),val('diaryNext')].filter(Boolean).join('\n'),
      tasteRating:Number(val('diaryTaste'))||0, lookRating:Number(val('diaryAppearance'))||0, difficultyRating:Number(val('diaryDifficulty'))||0,
      actualMinutes:(Number(val('diaryPrep'))||0)+(Number(val('diaryCook'))||0),
      ingredientsSnapshot:String(val('diaryIngredients')||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),
      stepsSnapshot:String(val('diarySteps')||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),
      tags:val('diaryTags').split(',').map(x=>x.trim()).filter(Boolean).slice(0,12),
      photos:diaryDraftPhotos.slice(0,6)
    };
  }
  function saveDiaryDraft(manual){
    try{
      const data=collectDiaryForm();
      localStorage.setItem(DIARY_DRAFT_KEY, JSON.stringify({savedAt:Date.now(),data}));
      if(manual) log.info('日记草稿已保存');
    }catch(e){}
  }
  function saveDiaryEntry(){
    const data=collectDiaryForm();
    if(!data.title && !data.photos.length){ toast('至少填写标题或添加照片'); return; }
    ensureState();
    if(diaryEditingId){
      const d=state.diary.find(x=>x.id===diaryEditingId);
      if(d) Object.assign(d,data,{updatedAt:new Date().toISOString(),completed:true}), normalizeDiaryEntry(d);
    }else{
      state.diary.push(normalizeDiaryEntry(Object.assign({id:uidSafe(),createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),completed:true},data)));
    }
    if(state.diary.length>2000) state.diary=state.diary.slice(-2000);
    save(); localStorage.removeItem(DIARY_DRAFT_KEY);
    try{ renderDiary(); }catch(e){}
    diaryEditingId=null; diaryMode='list'; renderCookDiaryPage(); toast('日记已保存');
  }
  function renderDiaryDetail(host){
    const d=diaryList().find(x=>x.id===diaryEditingId);
    if(!d){ diaryMode='list'; renderDiaryHome(host); return; }
    host.innerHTML=`<div class="card">
      <div class="row" style="margin:0 0 8px"><h4 style="margin:0">${diaryEsc(d.title||'烹饪日记')}</h4><span class="sp"></span><button class="mini" id="diaryDetailBack" type="button">返回</button></div>
      <div class="memo-meta">${diaryEsc(d.date||'')} · ${diaryEsc(d.meal||'')} · ${diaryEsc(d.location||'')} · ${Number(d.servings)||1} 人份</div>
      <div class="memo-meta">菜品：${diaryEsc(d.dishName||'自由烹饪')} · 耗时 ${(Number(d.prepTime)||0)+(Number(d.cookTime)||0)} 分钟 · 口味 ${Number(d.taste)||0}/5 · 难度 ${Number(d.difficulty)||0}/5 · 卖相 ${Number(d.appearance)||0}/5</div>
      ${(d.photos&&d.photos.length)?`<div class="thumbs" style="margin-top:10px">${d.photos.map(u=>`<img src="${diaryEsc(u)}" loading="lazy">`).join('')}</div>`:''}
      ${d.actualIngredients?`<h5>实际用料</h5><pre style="white-space:pre-wrap;font-family:inherit">${diaryEsc(d.actualIngredients)}</pre>`:''}
      ${d.stepsLog?`<h5>分步过程</h5><pre style="white-space:pre-wrap;font-family:inherit">${diaryEsc(d.stepsLog)}</pre>`:''}
      ${(d.notes&&(d.notes.good||d.notes.problem||d.notes.next))?`<h5>复盘</h5><div style="font-size:13px;line-height:1.6">${d.notes.good?'<b>成功：</b>'+diaryEsc(d.notes.good)+'<br>':''}${d.notes.problem?'<b>问题：</b>'+diaryEsc(d.notes.problem)+'<br>':''}${d.notes.next?'<b>下次：</b>'+diaryEsc(d.notes.next):''}</div>`:''}
      ${(d.tags&&d.tags.length)?`<div class="row" style="margin-top:8px">${d.tags.map(t=>`<span class="pill">${diaryEsc(t)}</span>`).join('')}</div>`:''}
      <div class="row" style="margin-top:12px"><button class="btn" id="diaryEdit" type="button">编辑</button><button class="btn" id="diaryShare" type="button">分享</button><span class="sp"></span><button class="btn danger" id="diaryDelete" type="button">删除</button></div>
    </div>`;
    document.getElementById('diaryDetailBack').onclick=()=>{ diaryMode='list'; renderCookDiaryPage(); };
    document.getElementById('diaryEdit').onclick=()=>{ diaryMode='editor'; diaryDraftPhotos=(d.photos||[]).slice(); renderCookDiaryPage(); };
    document.getElementById('diaryShare').onclick=async()=>{
      const text=[d.title||'烹饪日记',d.date,d.dishName,'耗时 '+((Number(d.prepTime)||0)+(Number(d.cookTime)||0))+' 分钟',d.notes&&d.notes.good?'成功：'+d.notes.good:''].filter(Boolean).join('\n');
      try{ if(navigator.share) await navigator.share({title:d.title||'烹饪日记',text}); else { await copyText(text); toast('日记文本已复制'); } }catch(e){}
    };
    document.getElementById('diaryDelete').onclick=()=>{
      if(!confirm('删除这篇烹饪日记？')) return;
      state.diary=state.diary.filter(x=>x.id!==d.id); save(); try{ renderDiary(); }catch(e){}
      diaryMode='list'; diaryEditingId=null; renderCookDiaryPage(); toast('已删除');
    };
  }
  window.renderCookDiaryPage=renderCookDiaryPage;
  window.cookDiaryBack=function(){
    if(diaryMode==='editor' || diaryMode==='detail'){ diaryMode='list'; diaryEditingId=null; renderCookDiaryPage(); return true; }
    return false;
  };


  function relocateCard(id, viewId, title){
    const card=document.getElementById(id); const view=document.getElementById(viewId);
    if(!card || !view || view.contains(card)) return;
    card.classList.remove('tools-card'); card.removeAttribute('data-tool-group'); card.hidden=false;
    card.style.marginTop='12px';
    if(title && !card.dataset.relocatedTitle){ card.dataset.relocatedTitle='1'; }
    view.appendChild(card);
  }
  function relocateDiaryCards(){
    relocateCard('schedCard','v-timer');
    relocateCard('graphCard','v-lib');
    relocateCard('tagCard','v-lib');
    relocateCard('memoTodoCard','v-memo');
    relocateCard('leftoverCard','v-shop');
  }

  let toolPanelHome = null;
  function renderPanelFeature(id){
    try{
      if(id==='schedCard') renderSchedPicker();
      if(id==='graphCard'){ renderGraphSelect(); if(typeof window.mmRenderGraph==='function') window.mmRenderGraph(); }
      if(id==='tagCard') renderTagManager();
      if(id==='memoTodoCard') renderMemoTodos();
      if(id==='leftoverCard') renderLeftovers();
      if(id==='cookWallCard') renderCookWall();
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
  function initViewSubnavs(){
    const close=document.getElementById('toolPanelClose');
    if(close) close.onclick=()=>{ closeToolPanel(); };
    document.querySelectorAll('.view-subnav [data-panel]').forEach(btn=>{
      btn.onclick=()=>{
        const bar=btn.parentElement;
        bar.querySelectorAll('button').forEach(b=>b.classList.toggle('on', b===btn));
        const id=String(btn.dataset.panel||'').trim();
        if(!id){ closeToolPanel(); toast('已返回完整页面'); return; }
        openToolPanel(id);
      };
    });
  }

  window.mmRenderAll = renderAll;
  window.mmSyncUpload = syncUpload;
  window.mmGetSyncUploading = ()=>syncUploading;
  window.mmSyncAutoUpload = syncAutoUpload;
  window.mmNormalizeDiaryEntry = normalizeDiaryEntry;
  window.mmBuildSchedule = buildSchedule;
  window.mmSaveDiaryPhotoData = saveDiaryPhotoData;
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
  try{ relocateDiaryCards(); }catch(e){ try{ log.error('整理功能卡片失败: '+(e.message||e)); }catch(_){} }
  try{ initViewSubnavs(); window.__toolPanelsBound=true; }catch(e){ try{ log.error('工具二级菜单初始化失败: '+(e.message||e)); }catch(_){} }
  try{ renderAll(); }catch(e){ try{ console.error('模块渲染失败', e); }catch(_){} try{ log.error('模块渲染失败: '+(e.message||e)); }catch(_){} }
  setTimeout(()=>{ migrateDiaryPhotos().catch(()=>{}); }, 1500);
})();
