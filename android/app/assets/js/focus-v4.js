/* Menu App v3.123 — 烹饪专注模式 / 多步计时队列 / 语音指令（软匹配）
   依赖 index.html 的全局 cookState / openCookMode / closeCookMode / cookRenderStep / cookBeep。
   设计要点：
   - state.cookingSession 全量持久化 {dishId, stepIndex, startedAt, targetServings, focus, voice, timers:[{id,stepIndex,seq,label,totalSec,endsAt,state,remainingSec}]}
   - 计时统一用绝对时间 endsAt（Date.now()），后台/重载回来 tickTimers() 立即校正；同一分钟内多个计时按前一个 endsAt 顺延（不漂移）
   - 语音输入仅在 Android Bridge 暴露 SpeechRecognizer 能力时显示；桌面端/不可用一律隐藏并只 toast 一次
*/
(function(){
  'use strict';
  const qs = s => document.querySelector(s);
  const LS_DENIED = 'menu_voice_denied_v1';
  const TICK_MS = 250;
  let tickTimer = null;
  let pendingRestore = null;
  let voiceListening = false;
  let voiceListenTimeout = null;
  let lastVoiceToastAt = 0;
  let feedbackHighlightTimer = null;

  function ST(){ try{ return state; }catch(e){ return null; } }
  function persist(){ try{ if(typeof save === 'function') save('focus'); }catch(e){} }
  function toastSafe(msg){ try{ if(typeof toast === 'function') toast(msg); }catch(e){} }
  function nowMs(){ return Date.now(); }
  function uid(prefix){ return (prefix || 'f') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ---------------- 步骤时长解析：一步可多个计时 ---------------- */
  const DUR_RE = /(\d+(?:\.\d+)?)\s*(小时|分钟|秒钟|h|min|sec|s|分|秒)(?![a-z])/gi;
  function parseStepDurations(text){
    const out = [];
    const raw = String(text || '');
    DUR_RE.lastIndex = 0;
    let m;
    while((m = DUR_RE.exec(raw))){
      const n = parseFloat(m[1]);
      if(!isFinite(n) || n <= 0) continue;
      const u = m[2].toLowerCase();
      let sec = 0;
      if(u === '小时' || u === 'h') sec = Math.round(n * 3600);
      else if(u === '分钟' || u === 'min' || u === '分') sec = Math.round(n * 60);
      else sec = Math.round(n);
      if(sec < 1 || sec > 14400) continue;
      out.push({ totalSec: sec, text: m[0].trim(), at: m.index });
    }
    return out;
  }
  function buildTimersFromSteps(steps){
    const timers = [];
    (steps || []).forEach((s, i) => {
      const txt = String((s && s.text) || '');
      const durs = parseStepDurations(txt);
      durs.forEach((d, k) => {
        timers.push({
          id: uid('ft'), stepIndex: i, seq: k,
          label: '第' + (i + 1) + '步 · ' + fmtDur(d.totalSec),
          totalSec: d.totalSec, endsAt: 0, remainingSec: d.totalSec,
          state: 'pending', doneAt: 0
        });
      });
    });
    return timers;
  }
  function fmtDur(sec){
    sec = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  /* ---------------- 会话读写 ---------------- */
  function getSession(){
    const st = ST();
    if(!st || !st.cookingSession || typeof st.cookingSession !== 'object') return null;
    const s = st.cookingSession;
    if(!Array.isArray(s.timers)) s.timers = [];
    return s;
  }
  function isFocusOn(){ return document.body && document.body.classList.contains('cook-focus-on'); }

  /* ---------------- 计时状态机 ---------------- */
  function startTimer(t, baseMs){
    if(!t || t.state === 'done' || t.state === 'running') return false;
    const base = (typeof baseMs === 'number' && isFinite(baseMs)) ? baseMs : nowMs();
    const remain = Number(t.remainingSec);
    const sec = (isFinite(remain) && remain > 0) ? remain : Number(t.totalSec);
    t.endsAt = base + sec * 1000;
    t.state = 'running';
    t.remainingSec = 0;
    return true;
  }
  function pauseTimer(t){
    if(!t || t.state !== 'running') return false;
    t.remainingSec = Math.max(0, Math.round((t.endsAt - nowMs()) / 1000));
    t.endsAt = 0;
    t.state = 'paused';
    return true;
  }
  function markDone(t, atMs){
    if(!t || t.state === 'done') return false;
    t.state = 'done';
    if(atMs) t.endsAt = atMs;
    t.remainingSec = 0;
    t.doneAt = nowMs();
    return true;
  }
  /* 开始会话：所有步骤的首个计时立即 running（多计时同步：seq 0 运行，其余 pending 等前一个结束自动接力） */
  function startSessionFor(dishId){
    const st = ST();
    if(!st) return null;
    const cs = (typeof cookState !== 'undefined') ? cookState : null;
    const timers = buildTimersFromSteps(cs && cs.steps);
    const t0 = nowMs();
    timers.forEach(t => { if(t.seq === 0) startTimer(t, t0); });
    const session = {
      dishId: dishId || (cs && cs.dish && cs.dish.id) || '',
      stepIndex: cs ? (cs.stepIndex || 0) : 0,
      startedAt: t0,
      targetServings: cs ? cs.targetServings : 2,
      focus: false, voice: false, active: true,
      timers
    };
    st.cookingSession = session;
    persist();
    return session;
  }
  function restoreSessionIntoState(session){
    const cs = (typeof cookState !== 'undefined') ? cookState : null;
    if(!cs) return;
    cs.stepIndex = Math.max(0, Math.min(cs.steps.length - 1, Number(session.stepIndex) || 0));
    if(session.targetServings) cs.targetServings = Math.max(1, Number(session.targetServings) || cs.targetServings);
    try{ const st = qs('#cookServingText'); if(st) st.textContent = cs.targetServings + ' 人份'; }catch(e){}
    if(!Array.isArray(session.timers) || !session.timers.length){
      session.timers = buildTimersFromSteps(cs.steps);
      const t0 = nowMs();
      session.timers.forEach(t => { if(t.seq === 0) startTimer(t, t0); });
    }
    if(typeof cookRenderStep === 'function') cookRenderStep();
    if(typeof cookRenderIngredients === 'function') cookRenderIngredients();
  }

  /* ---------------- 到点反馈：1 次震动 + 提示音 + 步骤高亮 ---------------- */
  function feedback(stepIndex){
    try{
      if(window.AndroidBridge && typeof AndroidBridge.vibrate === 'function') AndroidBridge.vibrate(300);
      else if(navigator.vibrate) navigator.vibrate(300);
    }catch(e){}
    try{ if(typeof cookBeep === 'function') cookBeep(); }catch(e){}
    try{
      const meta = qs('#cookStepMeta');
      const cur = (typeof cookState !== 'undefined' && cookState) ? cookState.stepIndex : -1;
      const targets = [];
      if(meta) targets.push(meta);
      const chip = qs('#focusTimerList [data-ft-step="' + stepIndex + '"]');
      if(chip) targets.push(chip);
      targets.forEach(el => {
        el.classList.add('focus-step-highlight');
        setTimeout(() => { try{ el.classList.remove('focus-step-highlight'); }catch(e){} }, 4000);
      });
      if(stepIndex === cur){
        const tx = qs('#cookStepText');
        if(tx){ tx.classList.add('focus-step-highlight'); setTimeout(() => { try{ tx.classList.remove('focus-step-highlight'); }catch(e){} }, 4000); }
      }
    }catch(e){}
  }
  /* 单次 tick：标 done、接力链式计时、反馈一次、渲染 */
  function tickTimers(nowArg){
    const now = (typeof nowArg === 'number' && isFinite(nowArg)) ? nowArg : nowMs();
    const s = getSession();
    if(!s){ return { ok:false }; }
    let changed = false;
    const endedSteps = [];
    let guard = 0;
    /* 先跑多轮：running 到点 → done，同一步的 pending 依据前一个 endsAt 接力，再接力的可能也已过期 */
    while(guard++ < 6){
      let roundChanged = false;
      s.timers.forEach(t => {
        if(t.state === 'running' && t.endsAt && now >= t.endsAt){
          markDone(t);
          endedSteps.push(t.stepIndex);
          roundChanged = true; changed = true;
        }
      });
      if(!roundChanged) break;
    }
    /* 同一 step 内 seq 链：前一个完成 → 启动下一个（起点沿用前一个 endsAt，不丢时间） */
    s.timers.slice().sort((a, b) => (a.stepIndex - b.stepIndex) || (a.seq - b.seq)).forEach(t => {
      if(t.state !== 'pending' || (t.seq || 0) <= 0) return;
      const prev = s.timers.find(x => x.stepIndex === t.stepIndex && x.seq === (t.seq - 1));
      if(prev && prev.state === 'done'){
        const base = prev.endsAt ? Math.max(0, prev.endsAt) : now;
        if(startTimer(t, base)){ changed = true; }
        if(t.state === 'running' && t.endsAt && now >= t.endsAt){ markDone(t); endedSteps.push(t.stepIndex); changed = true; }
      }
    });
    if(endedSteps.length){
      const uniq = Array.from(new Set(endedSteps));
      feedback(uniq[0]);
      const steps = (typeof cookState !== 'undefined' && cookState && cookState.steps) || [];
      const stName = steps[uniq[0]] ? ('「' + String(steps[uniq[0]].text || '').slice(0, 16) + '」') : '';
      toastSafe('⏰ 第 ' + (uniq[0] + 1) + ' 步计时结束' + stName);
    }
    if(changed){ persist(); renderTimerList(); }
    return { ok:true, changed, ended: endedSteps.length };
  }
  function ensureTicker(){
    if(tickTimer) return;
    tickTimer = setInterval(() => { try{ tickTimers(); }catch(e){} }, TICK_MS);
  }
  function stopTicker(){ if(tickTimer){ clearInterval(tickTimer); tickTimer = null; } }

  /* ---------------- 计时队列 UI ---------------- */
  function timerStateText(t){
    if(t.state === 'running') return '进行中 ' + fmtDur(Math.max(0, Math.round(((t.endsAt || nowMs()) - nowMs()) / 1000)));
    if(t.state === 'paused') return '已暂停 ' + fmtDur(t.remainingSec);
    if(t.state === 'done') return '已完成';
    return '等待';
  }
  function renderTimerList(){
    const box = qs('#focusTimerList');
    if(!box) return;
    const s = getSession();
    const timers = (s && Array.isArray(s.timers)) ? s.timers : [];
    if(!timers.length){ box.innerHTML = '<span class="hint">本菜谱步骤里没有识别到计时（例如“煮 5 分钟”）</span>'; return; }
    box.innerHTML = timers.map(t => `<button type="button" class="ft-chip ${t.state}" data-ft="${t.id}" data-ft-step="${t.stepIndex}">
      <b>${t.stepIndex === (cookState && cookState.stepIndex) ? '▶ ' : ''}${t.label}</b><small>${timerStateText(t)}</small></button>`).join('');
    box.querySelectorAll('[data-ft]').forEach(btn => {
      btn.onclick = () => {
        const ss = getSession(); if(!ss) return;
        const t = ss.timers.find(x => x.id === btn.dataset.ft); if(!t) return;
        if(t.state === 'running') pauseTimer(t);
        else if(t.state === 'paused') startTimer(t);
        persist(); renderTimerList(); tickTimers();
      };
    });
  }
  /* 防止界面倒计时不刷新：每 1 秒仅重绘进行中的时间文本 */
  setInterval(() => { try{ if(document.body.classList.contains('cook-focus-on') || (qs('#cookOverlay') && qs('#cookOverlay').classList.contains('open'))) renderTimerList(); }catch(e){} }, 1000);

  /* ---------------- 专注模式 ---------------- */
  function enterFocus(){
    if(typeof cookState === 'undefined' || !cookState) return false;
    document.body.classList.add('cook-focus-on');
    try{ if(window.AndroidBridge && AndroidBridge.setKeepScreenOn) AndroidBridge.setKeepScreenOn(true); }catch(e){}
    const s = getSession(); if(s){ s.focus = true; s.active = true; persist(); }
    syncFocusUi();
    ensureTicker();
    try{ tickTimers(); }catch(e){}
    return true;
  }
  function exitFocus(){
    document.body.classList.remove('cook-focus-on');
    try{ if(window.AndroidBridge && AndroidBridge.setKeepScreenOn) AndroidBridge.setKeepScreenOn(false); }catch(e){}
    const s = getSession(); if(s){ s.focus = false; persist(); }
    syncFocusUi();
    return true;
  }
  function syncFocusUi(){
    const btn = qs('#focusToggle');
    if(!btn) return;
    const on = isFocusOn();
    btn.textContent = on ? '退出专注' : '专注模式';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.classList.toggle('on', on);
  }
  function toggleFocus(){ return isFocusOn() ? exitFocus() : enterFocus(); }

  /* ---------------- 语音（Android SpeechRecognizer 桥接） ---------------- */
  function ttsAvailable(){
    try{
      if(!window.AndroidBridge || typeof AndroidBridge.speakText !== 'function') return false;
      if(typeof AndroidBridge.hasTtsEngine === 'function') return AndroidBridge.hasTtsEngine() !== false;
      return true;
    }catch(e){ return false; }
  }
  function voiceAvailable(){
    try{
      if(!window.AndroidBridge || typeof AndroidBridge.startVoiceCommand !== 'function' || typeof AndroidBridge.isVoiceInputAvailable !== 'function') return false;
      try{ if(localStorage.getItem(LS_DENIED) === '1') return false; }catch(e){}
      return AndroidBridge.isVoiceInputAvailable() !== false;
    }catch(e){ return false; }
  }
  function syncVoiceChrome(){
    const sp = qs('#cookSpeak'), spStop = qs('#cookSpeakStop');
    const hasTts = ttsAvailable();
    if(sp) sp.style.display = hasTts ? '' : 'none';
    if(spStop) spStop.style.display = hasTts ? '' : 'none';
    const vb = qs('#focusVoiceBtn');
    if(vb){
      const ok = voiceAvailable();
      vb.style.display = ok ? '' : 'none';
      vb.disabled = !ok;
      if(!voiceListening) vb.textContent = '🎤 语音指令';
    }
  }
  function disableVoiceWithToast(msg){
    try{ localStorage.setItem(LS_DENIED, '1'); }catch(e){}
    voiceListening = false;
    syncVoiceChrome();
    const now = nowMs();
    if(now - lastVoiceToastAt > 15000){ lastVoiceToastAt = now; toastSafe(msg || '语音识别不可用或未授权，请用屏幕按钮操作'); }
  }
  function startVoice(){
    if(!voiceAvailable()){ disableVoiceWithToast(); return false; }
    if(voiceListening) return true;
    try{
      if(window.AndroidBridge && typeof AndroidBridge.stopSpeakText === 'function') AndroidBridge.stopSpeakText();
    }catch(e){}
    try{
      voiceListening = true;
      const vb = qs('#focusVoiceBtn'); if(vb) vb.textContent = '🎤 正在听…（点此取消）';
      const s = getSession(); if(s){ s.voice = true; persist(); }
      AndroidBridge.startVoiceCommand();
      clearTimeout(voiceListenTimeout);
      voiceListenTimeout = setTimeout(() => { if(voiceListening){ voiceListening = false; try{ AndroidBridge.stopVoiceCommand && AndroidBridge.stopVoiceCommand(); }catch(e){} const b = qs('#focusVoiceBtn'); if(b) b.textContent = '🎤 语音指令'; } }, 7000);
      return true;
    }catch(e){
      disableVoiceWithToast('语音识别启动失败，请用屏幕按钮操作');
      return false;
    }
  }
  function stopVoice(){ try{ if(voiceListening && window.AndroidBridge && AndroidBridge.stopVoiceCommand) AndroidBridge.stopVoiceCommand(); }catch(e){} voiceListening = false; const vb = qs('#focusVoiceBtn'); if(vb) vb.textContent = '🎤 语音指令'; }
  window.__onVoiceResult = function(text){
    voiceListening = false;
    clearTimeout(voiceListenTimeout);
    const vb = qs('#focusVoiceBtn'); if(vb) vb.textContent = '🎤 语音指令';
    const s = getSession(); if(s){ s.voice = false; persist(); }
    const r = handleVoiceText(text);
    if(!r.ok) toastSafe('没听清“' + String(text || '').slice(0, 20) + '”，可说：下一步 / 上一步 / 开始 / 暂停 / 好了');
    return r;
  };
  window.__onVoiceError = function(reason){
    voiceListening = false;
    clearTimeout(voiceListenTimeout);
    const rs = String(reason || '');
    if(/denied|unavailable/i.test(rs)) disableVoiceWithToast('语音识别不可用或权限被拒绝，已关闭语音按钮，可继续用屏幕按钮操作');
    else { const vb = qs('#focusVoiceBtn'); if(vb) vb.textContent = '🎤 语音指令'; }
  };

  /* ---------------- 语音指令软匹配 ---------------- */
  const VOICE_RULES = [
    { act:'next', keys:['下一步','下一部','下一步骤','下一个','下一段'] },
    { act:'prev', keys:['上一步','上一部','上一个','上一段','回退','后退'] },
    { act:'toggle', keys:['开始计时','暂停计时','继续计时','开始','暂停','计时'] },
    { act:'done', keys:['好了','完成这一步','完成','结束了','结束'] }
  ];
  const VOICE_KEYS = VOICE_RULES.reduce((acc, r) => { r.keys.forEach(k => acc.push({ k, act:r.act })); return acc; }, []).sort((a, b) => b.k.length - a.k.length);
  function normVoice(t){ return String(t || '').replace(/[\s，。,.!！?？、~～…"'“”‘’：:;；]/g, '').toLowerCase(); }
  function matchVoice(text){
    const n = normVoice(text);
    if(!n) return null;
    for(const item of VOICE_KEYS){ if(n.indexOf(item.k) >= 0) return item.act; }
    return null;
  }
  function curStepIndex(){ return (typeof cookState !== 'undefined' && cookState) ? (Number(cookState.stepIndex) || 0) : 0; }
  function endCurrentStep(){
    const s = getSession(); if(!s) return false;
    const idx = curStepIndex();
    let any = false;
    s.timers.forEach(t => { if(t.stepIndex === idx && t.state !== 'done'){ markDone(t); any = true; } });
    persist(); renderTimerList();
    try{ feedback(idx); }catch(e){}
    toastSafe('第 ' + (idx + 1) + ' 步已完成');
    return any;
  }
  function toggleTimers(){
    const s = getSession(); if(!s) return { action:'none' };
    const running = s.timers.filter(t => t.state === 'running');
    if(running.length){ running.forEach(pauseTimer); persist(); renderTimerList(); toastSafe('计时已暂停'); return { action:'pause', n:running.length }; }
    const paused = s.timers.filter(t => t.state === 'paused');
    let started = 0;
    if(paused.length){ paused.forEach(t => { if(startTimer(t)) started++; }); }
    else{
      const idx = curStepIndex();
      const pend = s.timers.filter(t => t.stepIndex === idx && t.state === 'pending').sort((a, b) => a.seq - b.seq)[0];
      if(pend && startTimer(pend)) started++;
    }
    persist(); renderTimerList();
    if(started){ tickTimers(); toastSafe('计时已开始'); return { action:'start', n:started }; }
    return { action:'none' };
  }
  function handleVoiceText(text){
    const act = matchVoice(text);
    if(!act) return { ok:false, act:'' };
    if(typeof cookState === 'undefined' || !cookState) return { ok:false, act, reason:'no_cook' };
    if(act === 'next'){
      const before = curStepIndex();
      const btn = qs('#cookNext'); if(btn) btn.click();
      return { ok:true, act, before, after: (typeof cookState !== 'undefined' && cookState) ? curStepIndex() : before + 1 };
    }
    if(act === 'prev'){
      const before = curStepIndex();
      const btn = qs('#cookPrev'); if(btn) btn.click();
      return { ok:true, act, before, after: curStepIndex() };
    }
    if(act === 'toggle'){ const r = toggleTimers(); return { ok:true, act, result:r }; }
    if(act === 'done'){ const any = endCurrentStep(); return { ok:true, act, ended:any }; }
    return { ok:false, act };
  }

  /* ---------------- 步骤朗读（去序号/markdown） ---------------- */
  function plainStepText(){
    if(typeof cookState === 'undefined' || !cookState || !cookState.steps) return '';
    const step = cookState.steps[cookState.stepIndex];
    if(!step) return '';
    return String(step.text || '')
      .replace(/^\s*(\d+|[一二三四五六七八九十]+)\s*[.、)．:：]\s*/, '')
      .replace(/\*\*|__|~~|`+/g, '')
      .replace(/^\s*[-*•]\s+/, '')
      .replace(/^#{1,6}\s*/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function speakCurrentStep(){
    const txt = plainStepText();
    if(!txt) return false;
    try{
      if(window.AndroidBridge && typeof AndroidBridge.speakText === 'function'){ AndroidBridge.speakText(txt); return true; }
    }catch(e){}
    toastSafe(txt);
    return false;
  }

  /* ---------------- 步骤切换钩子 ---------------- */
  function afterNav(before, dir){
    if(typeof cookState === 'undefined' || !cookState) return;
    const after = cookState.stepIndex;
    if(after === before) return;
    const s = getSession(); if(!s) return;
    if(dir === 'next'){
      /* 推进步骤 → 刚完成的那一步的计时全部结束（其它步骤的计时不受影响） */
      s.timers.forEach(t => { if(t.stepIndex === before && t.state !== 'done'){ markDone(t); } });
    }
    s.stepIndex = after;
    persist();
    renderTimerList();
    tickTimers();
  }

  /* ---------------- UI 注入 ---------------- */
  function injectStyle(){
    if(qs('#focusStyle')) return;
    const st = document.createElement('style');
    st.id = 'focusStyle';
    st.textContent = `
body.cook-focus-on header, body.cook-focus-on #appNav{display:none !important}
body.cook-focus-on .cook-step-text{font-size:22px;line-height:1.85;font-weight:600}
body.cook-focus-on .cook-step-meta{font-size:13px}
.cook-head-tools{display:flex;align-items:center;gap:8px;flex:0 0 auto}
.focus-toggle{width:auto !important;padding:0 12px;border-radius:999px !important;font-size:13px !important;height:36px;white-space:nowrap}
.focus-toggle.on{background:var(--text);color:var(--bg);border-color:var(--text)}
.focus-timers{display:flex;flex-wrap:wrap;gap:8px;margin:2px 0 6px}
.ft-chip{display:flex;flex-direction:column;align-items:flex-start;gap:1px;padding:6px 10px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--text);cursor:pointer;font:inherit;text-align:left}
.ft-chip b{font-size:12.5px}
.ft-chip small{font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums}
.ft-chip.running{border-color:#2f7d32;background:rgba(47,125,50,.12)}
.ft-chip.running small{color:#2f7d32}
.ft-chip.paused{border-color:#c8860a;background:rgba(200,134,10,.12)}
.ft-chip.done{opacity:.65;border-style:dashed}
.focus-step-highlight{outline:3px solid #e0a100;outline-offset:3px;border-radius:10px;background:rgba(224,161,0,.14);transition:background .3s}
@media (max-width:420px){body.cook-focus-on .cook-step-text{font-size:20.5px}}
`;
    document.head.appendChild(st);
  }
  function injectChrome(){
    injectStyle();
    const overlay = qs('#cookOverlay');
    if(!overlay) return;
    if(!qs('#focusToggle')){
      const close = qs('#cookClose');
      if(close && close.parentNode){
        const wrap = document.createElement('div');
        wrap.className = 'cook-head-tools';
        const btn = document.createElement('button');
        btn.id = 'focusToggle'; btn.type = 'button'; btn.className = 'cook-close focus-toggle';
        btn.title = '专注模式：隐藏导航、放大步骤文字、保持屏幕常亮'; btn.textContent = '专注模式';
        btn.onclick = () => { try{ toggleFocus(); }catch(e){} };
        close.parentNode.insertBefore(wrap, close);
        wrap.appendChild(btn);
        wrap.appendChild(close);
      }
    }
    if(!qs('#focusVoiceBtn')){
      const sp = qs('#cookSpeak');
      if(sp && sp.parentNode){
        const vb = document.createElement('button');
        vb.id = 'focusVoiceBtn'; vb.type = 'button'; vb.className = 'btn sm'; vb.textContent = '🎤 语音指令';
        vb.onclick = () => {
          if(voiceListening){ stopVoice(); return; }
          if(!voiceAvailable()){ disableVoiceWithToast(); return; }
          startVoice();
        };
        sp.parentNode.appendChild(vb);
      }
    }
    if(!qs('#focusTimerList')){
      const tb = qs('#cookOverlay .cook-timer');
      if(tb){
        const box = document.createElement('div');
        box.id = 'focusTimerList'; box.className = 'focus-timers';
        tb.insertAdjacentElement('afterend', box);
      }
    }
    /* 朗读：纯文本 + 只调用 1 次；不可用时隐藏 */
    const spBtn = qs('#cookSpeak');
    if(spBtn) spBtn.onclick = () => { speakCurrentStep(); };
    const spStop = qs('#cookSpeakStop');
    if(spStop) spStop.onclick = () => { try{ if(window.AndroidBridge && AndroidBridge.stopSpeakText) AndroidBridge.stopSpeakText(); }catch(e){} };
  }

  /* ---------------- 初始化 & 包装 ---------------- */
  function hookCookOps(){
    if(window.__focusHooked) return;
    const origOpen = window.openCookMode;
    if(typeof origOpen === 'function'){
      window.openCookMode = async function(id){
        const restoring = !!(pendingRestore && pendingRestore.dishId === id);
        const rs = restoring ? pendingRestore : null;
        pendingRestore = null;
        let r;
        try{ r = await origOpen.apply(this, arguments); }catch(e){ try{ console.warn('[focus]', e); }catch(_){} }
        try{
          if(typeof cookState !== 'undefined' && cookState && cookState.dish && cookState.dish.id === id){
            if(rs){
              restoreSessionIntoState(rs);
              if(rs.focus) enterFocus();
              else { document.body.classList.remove('cook-focus-on'); syncFocusUi(); }
              toastSafe('已恢复到上次的烹饪进度');
            }else{
              document.body.classList.remove('cook-focus-on');
              startSessionFor(id);
              syncFocusUi();
            }
            syncVoiceChrome();
            renderTimerList();
            ensureTicker();
            tickTimers();
          }
        }catch(e){ try{ console.warn('[focus] after open', e); }catch(_){} }
        return r;
      };
    }
    const origClose = window.closeCookMode;
    if(typeof origClose === 'function'){
      const wrappedClose = function(){
        let r;
        try{ r = origClose.apply(this, arguments); }catch(e){}
        try{
          document.body.classList.remove('cook-focus-on');
          stopTicker();
          stopVoice();
          const st = ST(); if(st) st.cookingSession = null;
          persist();
        }catch(e){}
        return r;
      };
      window.closeCookMode = wrappedClose;
      const cc = qs('#cookClose'); if(cc) cc.onclick = wrappedClose;
    }
    const nextBtn = qs('#cookNext');
    if(nextBtn && typeof nextBtn.onclick === 'function' && !nextBtn.__focusHooked){
      const origNext = nextBtn.onclick;
      nextBtn.onclick = function(){
        const before = (typeof cookState !== 'undefined' && cookState) ? cookState.stepIndex : -1;
        const hadDish = !!(typeof cookState !== 'undefined' && cookState);
        const r = origNext.apply(this, arguments);
        try{ if(hadDish) afterNav(before, 'next'); }catch(e){}
        return r;
      };
      nextBtn.__focusHooked = true;
    }
    const prevBtn = qs('#cookPrev');
    if(prevBtn && typeof prevBtn.onclick === 'function' && !prevBtn.__focusHooked){
      const origPrev = prevBtn.onclick;
      prevBtn.onclick = function(){
        const before = (typeof cookState !== 'undefined' && cookState) ? cookState.stepIndex : -1;
        const r = origPrev.apply(this, arguments);
        try{ afterNav(before, 'prev'); }catch(e){}
        return r;
      };
      prevBtn.__focusHooked = true;
    }
    window.__focusHooked = true;
  }

  function tryRestoreOnLoad(){
    const st = ST(); if(!st) return false;
    const cs = st.cookingSession;
    if(!cs || typeof cs !== 'object' || cs.active === false || !cs.dishId) return false;
    const dish = (st.dishes || []).find(d => d && d.id === cs.dishId);
    if(!dish){ st.cookingSession = null; persist(); return false; }
    pendingRestore = cs;
    try{ window.openCookMode(cs.dishId); }catch(e){ pendingRestore = null; }
    return true;
  }

  function init(){
    if(!ST()) return;
    injectChrome();
    hookCookOps();
    syncVoiceChrome();
    document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible'){ try{ tickTimers(); }catch(e){} } });
    window.addEventListener('focus', () => { try{ tickTimers(); }catch(e){} });
    tryRestoreOnLoad();
  }

  window.MenuFocus = {
    version: '3.135',
    enterFocus, exitFocus, toggleFocus, isFocus: isFocusOn,
    tickTimers, renderTimerList, handleVoiceText, matchVoice,
    startVoice, stopVoice, voiceAvailable, ttsAvailable, refreshChrome: syncVoiceChrome,
    plainStepText, speakCurrentStep, parseStepDurations, buildTimersFromSteps,
    getSession, endCurrentStep, toggleTimers, _LS_DENIED: LS_DENIED
  };

  if(document.readyState === 'complete') setTimeout(init, 30);
  else window.addEventListener('load', () => setTimeout(init, 30));
})();