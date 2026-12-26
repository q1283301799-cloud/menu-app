'use strict';
/* v3.167 从 app-core.js 拆分：主计时器、多计时器队列、响铃/系统闹钟同步与持久化恢复 */
/* =========================================================
   计时器（含资源释放）
   ========================================================= */
let mainTimer = {
  total: 0, remaining: 0, running: false, done: false,
  name: '未命名', intervalId: null, endAt: 0
};
let multiTimers = [];
const TIMER_STORE_KEY = 'menu-active-timers';
function saveTimerState(){
  try{
    const snap = {
      main: { total:mainTimer.total, remaining:mainTimer.remaining, running:mainTimer.running, done:mainTimer.done, name:mainTimer.name, endAt:mainTimer.endAt },
      multi: multiTimers.map(t=>({ id:t.id, name:t.name, total:t.total, remaining:t.remaining, running:t.running, done:t.done, endAt:t.endAt }))
    };
    safeLS.set(TIMER_STORE_KEY, JSON.stringify(snap));
  }catch(e){ /* ignore */ }
}
function syncNativeTimers(){
  if(!window.AndroidBridge) return;
  try{
    const now = Date.now();
    const timers = [];
    if(mainTimer.running && mainTimer.endAt > now) timers.push({ name: mainTimer.name || '主计时器', endAt: mainTimer.endAt });
    multiTimers.forEach(t=>{ if(t.running && t.endAt > now) timers.push({ name: t.name || '计时器', endAt: t.endAt }); });
    if(timers.length && typeof AndroidBridge.startSimpleTimers === 'function'){
      AndroidBridge.startSimpleTimers(JSON.stringify({ timers }));
    }else if(typeof AndroidBridge.stopSimpleTimers === 'function'){
      AndroidBridge.stopSimpleTimers();
    }
    try{
      const nt = window.MenuNativeTasks;
      if(nt && typeof nt.available === 'function' && nt.available()){
        if(timers.length){
          if(!window.__nativeTimerTaskId) window.__nativeTimerTaskId = nt.start('timers', 24 * 3600 * 1000);
        }else if(window.__nativeTimerTaskId){
          nt.cancel(window.__nativeTimerTaskId);
          window.__nativeTimerTaskId = null;
        }
      }
    }catch(e){ /* ignore */ }
  }catch(e){ log.warn('同步原生计时器失败: ' + (e.message||e)); }
}

function fmtTime(sec){
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec/60);
  const s = sec % 60;
  return pad(m)+':'+pad(s);
}
function renderMainTimer(){
  $('#timerDisplay').textContent = fmtTime(mainTimer.remaining);
  $('#timerName').textContent = mainTimer.name || '未命名';
  const card = $('#timerCard');
  card.classList.toggle('timer-running', mainTimer.running);
  card.classList.toggle('timer-done', mainTimer.done);
}
function tickMain(){
  if(!mainTimer.running) return;
  mainTimer.remaining = Math.max(0, Math.ceil((mainTimer.endAt - Date.now()) / 1000));
  if(mainTimer.remaining <= 0){
    mainTimer.remaining = 0;
    mainTimer.running = false;
    mainTimer.done = true;
    mainTimer.endAt = 0;
    clearInterval(mainTimer.intervalId);
    mainTimer.intervalId = null;
    saveTimerState();
    syncNativeTimers();
    startRinging(mainTimer.name, 'main');
    log.info('计时结束: ' + mainTimer.name);
    toast('⏰ ' + mainTimer.name + ' 时间到！');
  }
  renderMainTimer();
}
function startMainTimer(sec, name){
  if(!Number.isFinite(sec) || sec <= 0){ toast('时长无效'); return; }
  if(sec > 24*3600){ toast('最长 24 小时'); return; }
  if(mainTimer.intervalId) clearInterval(mainTimer.intervalId);
  mainTimer.total = sec;
  mainTimer.remaining = sec;
  mainTimer.running = true;
  mainTimer.done = false;
  mainTimer.name = name || '未命名';
  mainTimer.endAt = Date.now() + sec * 1000;
  renderMainTimer();
  mainTimer.intervalId = setInterval(tickMain, 1000);
  saveTimerState(); syncNativeTimers();
  log.info('开始计时: ' + name + ' · ' + sec + '秒');
}
function pauseMainTimer(){
  if(mainTimer.running){
    mainTimer.remaining = Math.max(0, Math.ceil((mainTimer.endAt - Date.now()) / 1000));
  }
  mainTimer.running = false;
  mainTimer.endAt = 0;
  if(mainTimer.intervalId){ clearInterval(mainTimer.intervalId); mainTimer.intervalId = null; }
  saveTimerState(); syncNativeTimers();
  renderMainTimer();
}
function resetMainTimer(){
  if(mainTimer.intervalId) clearInterval(mainTimer.intervalId);
  mainTimer.intervalId = null;
  mainTimer.running = false;
  mainTimer.done = false;
  mainTimer.endAt = 0;
  mainTimer.remaining = mainTimer.total;
  if(ringingIds.includes('main')) stopRinging();
  saveTimerState(); syncNativeTimers();
  renderMainTimer();
}
function beep(){
  if(window.AndroidBridge && AndroidBridge.playAlarmSound){
    try{
      AndroidBridge.playAlarmSound();
      return;
    }catch(e){
      log.warn('原生铃声播放失败，使用网页提示音: ' + (e.message||e));
    }
  }
  try{
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.3, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    o.start(); o.stop(ctx.currentTime + 0.6);
  }catch(e){ log.warn('提示音播放失败: ' + (e.message||e)); }
}

/* 计时结束循环响铃：原生 MediaPlayer 循环，网页环境用 Web Audio 循环 */
let ringActive = false;
let ringingIds = [];
let ringWebInterval = null;
let ringWebCtx = null;

function updateRingModeHint(){
  const el = $('#ringHint');
  if(!el) return;
  el.textContent = '';
  try{
    if(window.AndroidBridge && typeof AndroidBridge.getAudioAlertState === 'function'){
      const st = JSON.parse(AndroidBridge.getAudioAlertState() || '{}') || {};
      if(st.silent || st.dnd) el.textContent = '当前为静音/勿扰模式：铃声可能被系统限制，横幅与振动仍会提示。';
    }
  }catch(_){ /* ignore */ }
}
function startRinging(name, id){
  const label = name || '计时器';
  if(id && !ringingIds.includes(id)) ringingIds.push(id);
  const text = $('#ringText');
  if(text){
    text.textContent = ringingIds.length > 1
      ? `⏰ ${ringingIds.length} 个计时器时间到：${label}`
      : `⏰ ${label} 时间到`;
  }
  updateRingModeHint();
  $('#ringBanner')?.classList.add('show');

  // 已经在响铃：只更新提示，不重复启动声音
  if(ringActive) return;
  ringActive = true;

  if(window.AndroidBridge && AndroidBridge.playAlarmSound){
    try{
      AndroidBridge.playAlarmSound();
      log.info('开始循环响铃: ' + label);
      return;
    }catch(e){
      log.warn('原生铃声播放失败，使用网页循环音: ' + (e.message||e));
    }
  }
  startWebRing();
  log.info('开始循环响铃(网页): ' + label);
}

function startWebRing(){
  stopWebRing();
  try{
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if(!Ctx) return;
    ringWebCtx = new Ctx();
    const play = ()=>{
      try{
        const o = ringWebCtx.createOscillator();
        const g = ringWebCtx.createGain();
        o.connect(g); g.connect(ringWebCtx.destination);
        o.frequency.value = 880;
        g.gain.setValueAtTime(0.3, ringWebCtx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ringWebCtx.currentTime + 0.6);
        o.start(); o.stop(ringWebCtx.currentTime + 0.6);
      }catch(e){ /* ignore */ }
    };
    play();
    ringWebInterval = setInterval(play, 1200);
  }catch(e){
    log.warn('网页循环音失败: ' + (e.message||e));
  }
}

function stopWebRing(){
  if(ringWebInterval){ clearInterval(ringWebInterval); ringWebInterval = null; }
  if(ringWebCtx){ try{ ringWebCtx.close(); }catch(e){ /* ignore */ } ringWebCtx = null; }
}

function stopRinging(){
  ringActive = false;
  ringingIds = [];
  $('#ringBanner')?.classList.remove('show');
  if(window.AndroidBridge && AndroidBridge.stopAlarmSound){
    try{ AndroidBridge.stopAlarmSound(); }catch(e){ /* ignore */ }
  }
  stopWebRing();
  log.info('用户停止响铃');
}

$('#stopRing').onclick = stopRinging;

function updateAlarmSoundName(){
  const el = $('#alarmSoundName');
  if(!el) return;
  let name = '系统默认闹钟';
  if(window.AndroidBridge && AndroidBridge.getAlarmSoundName){
    try{ name = AndroidBridge.getAlarmSoundName() || name; }catch(e){ /* ignore */ }
  }
  el.textContent = '铃声：' + name;
}
window.onAlarmSoundPicked = function(name){
  const el = $('#alarmSoundName');
  if(el) el.textContent = '铃声：' + (name || '系统默认闹钟');
  toast('铃声已设置：' + (name || '系统默认闹钟'));
};
$('#pickAlarmSystem').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.pickAlarmSound){
    try{ AndroidBridge.pickAlarmSound(); }catch(e){ toast('无法打开系统铃声选择器'); }
  }else{
    toast('当前环境不支持系统铃声选择');
  }
};
$('#pickAlarmFile').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.pickAlarmFile){
    try{ AndroidBridge.pickAlarmFile(); }catch(e){ toast('无法打开音频选择器'); }
  }else{
    toast('当前环境不支持选择音频文件');
  }
};
$('#testAlarm').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.playAlarmSound){
    try{
      AndroidBridge.playAlarmSound();
      toast('试听中…');
      setTimeout(()=>{
        if(window.AndroidBridge && AndroidBridge.stopAlarmSound){
          try{ AndroidBridge.stopAlarmSound(); }catch(e){ /* ignore */ }
        }
      }, 5000);
    }catch(e){ toast('试听失败'); }
  }else{
    beep();
  }
};
$('#resetAlarm').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.clearAlarmSound){
    try{ AndroidBridge.clearAlarmSound(); }catch(e){ /* ignore */ }
  }
  updateAlarmSoundName();
  toast('已恢复系统默认闹钟');
};
$$('.timer-presets .mini').forEach(b=>{
  b.onclick = ()=>{
    const sec = +b.dataset.preset;
    startMainTimer(sec, '预设 ' + (sec>=60 ? (sec/60)+' 分钟' : sec+' 秒'));
  };
});
$('#timerCustomStart').onclick = ()=>{
  const min = +$('#timerCustomMin').value;
  const name = $('#timerCustomName').value.trim() || '自定义计时';
  if(!Number.isFinite(min) || min <= 0){ toast('请输入有效分钟数'); return; }
  if(min > 1440){ toast('最长 24 小时'); return; }
  startMainTimer(min*60, name);
};
$('#timerStart').onclick = ()=>{
  if(mainTimer.remaining > 0 && !mainTimer.running){
    mainTimer.running = true;
    mainTimer.endAt = Date.now() + mainTimer.remaining * 1000;
    if(!mainTimer.intervalId) mainTimer.intervalId = setInterval(tickMain, 1000);
    renderMainTimer();
  }
};
$('#timerPause').onclick = pauseMainTimer;
$('#timerReset').onclick = resetMainTimer;

function startMultiTimer(t){
  if(!t || t.done) return;
  t.running = true;
  if(!t.endAt) t.endAt = Date.now() + Math.max(0, t.remaining) * 1000;
  if(t.intervalId) return;
  t.intervalId = setInterval(()=>{
    if(!t.running) return;
    t.remaining = Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000));
    if(t.remaining <= 0){
      t.remaining = 0;
      t.running = false;
      t.done = true;
      t.endAt = 0;
      clearInterval(t.intervalId);
      t.intervalId = null;
      saveTimerState(); syncNativeTimers();
      startRinging(t.name, t.id);
      log.info('计时结束: ' + t.name);
      toast('⏰ ' + t.name + ' 时间到！');
    }
    renderTimerList();
  }, 1000);
  saveTimerState(); syncNativeTimers();
}

function addMultiTimer(name, minutes){
  const min = Number(minutes);
  if(!Number.isFinite(min) || min <= 0){ toast('请输入有效的计时分钟数'); return null; }
  const sec = Math.round(min * 60);
  if(sec > 24 * 3600){ toast('最长 24 小时'); return null; }
  const t = {
    id: uid(),
    name: name || ('计时器 ' + (multiTimers.length + 1)),
    total: sec,
    remaining: sec,
    running: false,
    done: false,
    intervalId: null,
    endAt: 0
  };
  multiTimers.push(t);
  startMultiTimer(t);
  renderTimerList();
  toast(`已添加计时器：${t.name}（${min} 分钟）`);
  log.info(`添加多计时器: ${t.name} · ${sec}秒`);
  return t;
}

function renderTimerList(){
  const box = $('#timerList');
  if(!box) return;
  if(!multiTimers.length){
    box.innerHTML = '<p class="empty" style="text-align:center;padding:16px 0">还没有额外计时器</p>';
    return;
  }
  box.innerHTML = multiTimers.map(t=>`
    <div class="timer-item">
      <span class="ti-name">${esc(t.name)}</span>
      <span class="ti-time ${t.running?'run':t.done?'done':''}">${fmtTime(t.remaining)}</span>
      <button class="mini" data-mt-start="${t.id}" ${t.done?'disabled':''}>${t.done?'已完成':t.running?'暂停':'继续'}</button>
      <button class="mini danger" data-mt-del="${t.id}">删除</button>
    </div>`).join('');
  $$('#timerList [data-mt-start]').forEach(b=>{
    b.onclick = ()=>{
      const t = multiTimers.find(x=>x.id===b.dataset.mtStart);
      if(!t || t.done) return;
      if(t.running){
        t.running = false;
        t.endAt = 0;
        if(t.intervalId) clearInterval(t.intervalId);
        t.intervalId = null;
      }else{
        startMultiTimer(t);
      }
      saveTimerState(); syncNativeTimers();
      renderTimerList();
    };
  });
  $$('#timerList [data-mt-del]').forEach(b=>{
    b.onclick = ()=>{
      const t = multiTimers.find(x=>x.id===b.dataset.mtDel);
      if(t && t.intervalId) clearInterval(t.intervalId);
      multiTimers = multiTimers.filter(x=>x.id!==b.dataset.mtDel);
      if(t && ringingIds.includes(t.id)){
        ringingIds = ringingIds.filter(x=>x!==t.id);
        if(!ringingIds.length) stopRinging();
      }
      saveTimerState(); syncNativeTimers();
      renderTimerList();
    };
  });
}

$('#multiAdd').onclick = ()=>{
  const name = $('#multiName').value.trim();
  const raw = $('#multiMin').value;
  const min = Number(raw);
  if(raw === '' || !Number.isFinite(min) || min <= 0){
    toast('请输入有效分钟数');
    return;
  }
  if(min > 1440){ toast('最长 24 小时'); return; }
  if(addMultiTimer(name, min)){
    $('#multiName').value = '';
    $('#multiMin').value = '';
  }
};
renderMainTimer();
renderTimerList();
/* v3.140 重启恢复 + 原生前台服务同步：App 被系统回收后计时继续，重新打开能恢复剩余时间 */
(function restorePersistedTimers(){
  try{
    const raw = safeParseJSON(safeLS.get(TIMER_STORE_KEY), null);
    if(!raw) return;
    const now = Date.now();
    if(raw.main && raw.main.running){
      const m = Object.assign({}, raw.main, { intervalId: null, endAt: Number(raw.main.endAt) || 0 });
      if(m.endAt > now){
        mainTimer.total = Number(m.total) || 0;
        mainTimer.name = m.name || '未命名';
        mainTimer.running = true; mainTimer.done = false; mainTimer.endAt = m.endAt;
        mainTimer.remaining = Math.max(1, Math.ceil((m.endAt - now) / 1000));
        mainTimer.intervalId = setInterval(tickMain, 1000);
      }else{
        mainTimer.total = Number(m.total) || 0;
        mainTimer.name = m.name || '未命名';
        mainTimer.running = false; mainTimer.done = true; mainTimer.endAt = 0; mainTimer.remaining = 0;
        setTimeout(()=>{ startRinging(mainTimer.name, 'main'); toast('⏰ ' + mainTimer.name + ' 时间到！'); }, 300);
      }
    }else if(raw.main && (raw.main.remaining > 0 || raw.main.paused)){
      mainTimer.total = Number(raw.main.total) || 0;
      mainTimer.remaining = Math.max(0, Math.ceil(Number(raw.main.remaining) || 0));
      mainTimer.name = raw.main.name || '未命名';
      mainTimer.running = false; mainTimer.done = false; mainTimer.endAt = 0;
    }
    (Array.isArray(raw.multi) ? raw.multi : []).forEach(x=>{
      if(!x || !x.running) return;
      const endAt = Number(x.endAt) || 0;
      if(endAt > now){
        const t = { id: x.id || uid(), name: x.name || '计时器', total: Number(x.total) || 0, remaining: Math.max(1, Math.ceil((endAt - now) / 1000)), running: false, done: false, intervalId: null, endAt };
        multiTimers.push(t);
        startMultiTimer(t);
      }else{
        const t = { id: x.id || uid(), name: x.name || '计时器', total: Number(x.total) || 0, remaining: 0, running: false, done: true, intervalId: null, endAt: 0 };
        multiTimers.push(t);
        setTimeout(()=>{ startRinging(t.name, t.id); }, 300);
      }
    });
    renderMainTimer(); renderTimerList(); syncNativeTimers();
    if(mainTimer.done || mainTimer.running || multiTimers.length) log.info('已恢复上次计时状态');
  }catch(e){ log.warn('恢复计时器失败: ' + (e.message||e)); }
})();

function pauseTimerIntervals(){
  if(mainTimer.intervalId){ clearInterval(mainTimer.intervalId); mainTimer.intervalId = null; }
  multiTimers.forEach(t=>{ if(t.intervalId){ clearInterval(t.intervalId); t.intervalId = null; } });
}
function resumeTimerIntervals(){
  if(mainTimer.running && !mainTimer.intervalId){ mainTimer.intervalId = setInterval(tickMain, 1000); tickMain(); }
  multiTimers.forEach(t=>{ if(t.running && !t.intervalId){ startMultiTimer(t); } });
}

/* 资源释放：页面卸载时清理所有定时器 */
window.addEventListener('pagehide', ()=>{
  if(mainTimer.intervalId){ clearInterval(mainTimer.intervalId); mainTimer.intervalId = null; }
  multiTimers.forEach(t=>{ if(t.intervalId) clearInterval(t.intervalId); });
});
