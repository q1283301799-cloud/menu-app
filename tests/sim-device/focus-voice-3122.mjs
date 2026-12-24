// v3.122 tests: FOCUS-01..04 (focus mode / multi-step timer queue / background correction / feedback)
// and VOICE-01..03 (voice commands soft-match / degrade / TTS read once plain text).
// Usage: node focus-voice-3122.mjs <cdp-port> <base-url> <artifacts-dir>
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const errors = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail });
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value;
};
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__v3123 = { widget: [], keep: [], vib: [], tts: [], voiceStarts: 0, fetches: [], ocrCalls: 0, ocrImpl: null };
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; },
    vibrate(ms){ window.__v3123.vib.push(ms || 0); return true; },
    scheduleReminder(){ return true; }, cancelAllReminders(){}, requestNotificationPermission(){ return true; }, testReminderNotification(){ return true; },
    updateWidget(json){ try{ window.__v3123.widget.push(JSON.parse(json)); }catch(e){} },
    setKeepScreenOn(on){ window.__v3123.keep.push(!!on); },
    saveFileEx(){ return true; },
    speakText(t){ window.__v3123.tts.push(String(t == null ? '' : t)); },
    stopSpeakText(){},
    hasTtsEngine(){ return true; },
    isVoiceInputAvailable(){ return true; },
    startVoiceCommand(){ window.__v3123.voiceStarts = (window.__v3123.voiceStarts || 0) + 1; },
    stopVoiceCommand(){}
  };
` });
await send('Page.navigate', { url: base + '/?fv3122=' + Date.now() });
await sleep(900);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(2000);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}

/* ---------- 0. loaded & duration parsing ---------- */
const boot = await ev(`({ focus: !!window.MenuFocus, ver: window.MenuFocus && window.MenuFocus.version,
  d1: MenuFocus.parseStepDurations('煮 5 分钟再焖 2 分钟'), d2: MenuFocus.parseStepDurations('焯水 30 秒'), d3: MenuFocus.parseStepDurations('翻面一次') })`);
ok('v3.122 MenuFocus loaded and parses multiple durations per step', boot.focus && boot.ver === '3.135' && boot.d1.length === 2 && boot.d1[0].totalSec === 300 && boot.d1[1].totalSec === 120 && boot.d2.length === 1 && boot.d2[0].totalSec === 30 && boot.d3.length === 0, JSON.stringify(boot));

/* ---------- 1. FOCUS-02: multi-step timers ---------- */
const open1 = await ev(`(async()=>{ state.dishes=[{id:'focus1',name:'计时菜',cat:'家常',ingredients:[],steps:'1. 煮 5 分钟\\n2. 炒 2 分钟\\n3. 焖 1 分钟',tags:[],defaultServings:2,servings:2}];
  try{ closeCookMode(); }catch(e){}
  await openCookMode('focus1'); await new Promise(r=>setTimeout(r,200));
  const s=state.cookingSession||{}; const timers=s.timers||[];
  return { n:timers.length, states:timers.map(t=>t.state), totals:timers.map(t=>t.totalSec), step:s.stepIndex, hasOverlay:document.querySelector('#cookOverlay').classList.contains('open'), toggle:!!document.querySelector('#focusToggle'), tlist:(document.querySelectorAll('#focusTimerList .ft-chip')||[]).length };
})()`);
ok('FOCUS-02 3 timed steps => 3 timers (300/120/60s) all running, chips rendered', open1.n === 3 && open1.states.join(',') === 'running,running,running' && open1.totals.join(',') === '300,120,60' && open1.hasOverlay && open1.toggle && open1.tlist === 3, JSON.stringify(open1));

const nav = await ev(`(async()=>{ document.querySelector('#cookNext').click(); await new Promise(r=>setTimeout(r,120));
  const s=state.cookingSession||{}; const timers=s.timers||[];
  return { step:s.stepIndex, states:timers.map(t=>t.state), cstep: cookState && cookState.stepIndex };
})()`);
ok('FOCUS-02 advancing step ends only that step timer, others stay running', nav.step === 1 && nav.cstep === 1 && nav.states.join(',') === 'done,running,running', JSON.stringify(nav));

/* ---------- 2. FOCUS-01: focus mode enter/exit ---------- */
const f1 = await ev(`(async()=>{ const btn=document.querySelector('#focusToggle'); btn.click(); await new Promise(r=>setTimeout(r,60));
  const hdr=document.querySelector('header'); const navEl=document.querySelector('#appNav');
  const fs=getComputedStyle(document.querySelector('#cookStepText')).fontSize;
  const keep=window.__v3123.keep||[];
  const st1={ bodyCls:document.body.classList.contains('cook-focus-on'), hdr:getComputedStyle(hdr).display, nav:navEl?getComputedStyle(navEl).display:'missing', fs, keepLast:keep[keep.length-1], btnText:btn.textContent };
  btn.click(); await new Promise(r=>setTimeout(r,60));
  const keep2=window.__v3123.keep||[];
  return { st1, after:{ bodyCls:document.body.classList.contains('cook-focus-on'), keepLast:keep2[keep2.length-1], btnText:btn.textContent } };
})()`);
ok('FOCUS-01 enter hides header/#appNav, step font >=20px, keepScreenOn(true)', f1.st1 && f1.st1.bodyCls && f1.st1.hdr === 'none' && f1.st1.nav === 'none' && parseFloat(f1.st1.fs) >= 20 && f1.st1.keepLast === true, JSON.stringify(f1));
ok('FOCUS-01 exit restores chrome and calls keepScreenOn(false)', f1.after && f1.after.bodyCls === false && f1.after.keepLast === false && /专注模式/.test(f1.after.btnText || ''), JSON.stringify(f1.after));

/* ---------- 3. FOCUS-01 reload restore ---------- */
await ev(`(async()=>{ document.querySelector('#focusToggle').click(); await new Promise(r=>setTimeout(r,80)); save(); await new Promise(r=>setTimeout(r,120)); saveNow(); await new Promise(r=>setTimeout(r,300)); return true; })()`);
const beforeReload = await ev(`({ step: state.cookingSession && state.cookingSession.stepIndex, focus: state.cookingSession && state.cookingSession.focus, dishId: state.cookingSession && state.cookingSession.dishId })`);
await send('Page.reload', { ignoreCache: true });
await sleep(2500);
const restored = await ev(`({ open: !!(document.querySelector('#cookOverlay') && document.querySelector('#cookOverlay').classList.contains('open')), bodyCls: document.body.classList.contains('cook-focus-on'),
  keep: (window.__v3123.keep||[]).slice(), step: (typeof cookState!=='undefined' && cookState) ? cookState.stepIndex : -1,
  sess: state.cookingSession ? { dishId:state.cookingSession.dishId, step:state.cookingSession.stepIndex, focus:state.cookingSession.focus, timers:(state.cookingSession.timers||[]).length } : null })`);
ok('FOCUS-01 reload restores session, focus mode and keepScreenOn(true)', restored.open && restored.bodyCls && restored.keep.indexOf(true) >= 0 && restored.keep[restored.keep.length-1] === true && restored.step === beforeReload.step && restored.sess && restored.sess.dishId === 'focus1' && restored.sess.focus === true && restored.sess.timers === 3, JSON.stringify({ beforeReload, restored }));

/* ---------- 4. FOCUS-03 background correction + FOCUS-04 feedback ---------- */
const corr = await ev(`(async()=>{ const s=state.cookingSession; const t=s.timers.find(x=>x.state==='running'); if(!t) return { skip:true, states:s.timers.map(x=>x.state) };
  t.endsAt = Date.now() - 60000; const vib0=(window.__v3123.vib||[]).length;
  const r=MenuFocus.tickTimers(); await new Promise(x=>setTimeout(x,60));
  return { r, state:t.state, vib:(window.__v3123.vib||[]).length - vib0, hl:document.querySelector('#cookStepMeta').classList.contains('focus-step-highlight') };
})()`);
ok('FOCUS-03/FOCUS-04 overdue timer marked done immediately with 1 vibration + step highlight', corr && !corr.skip && corr.r && corr.r.ok && corr.r.ended >= 1 && corr.state === 'done' && corr.vib === 1 && corr.hl === true, JSON.stringify(corr));

const chain = await ev(`(async()=>{ state.dishes.push({id:'focus2',name:'链式计时菜',cat:'家常',ingredients:[],steps:'1. 煮 5 分钟再焖 2 分钟',tags:[],defaultServings:2});
  try{ closeCookMode(); }catch(e){}
  await openCookMode('focus2'); await new Promise(r=>setTimeout(r,200));
  const s=state.cookingSession; const A=s.timers[0], B=s.timers[1];
  const init={ n:s.timers.length, a:A.state, b:B.state, aSec:A.totalSec, bSec:B.totalSec };
  A.endsAt = Date.now() - 60000; const vib0=(window.__v3123.vib||[]).length;
  const r=MenuFocus.tickTimers(); await new Promise(x=>setTimeout(x,40));
  const diff = Math.abs(B.endsAt - (A.endsAt + 120000));
  return { init, r, a:A.state, b:B.state, diff, bEndsInFuture:B.endsAt > Date.now(), vib:(window.__v3123.vib||[]).length-vib0 };
})()`);
ok('FOCUS-02 extra timer in same step: 2 timers created, 2nd starts chained after 1st endsAt', chain.init && chain.init.n === 2 && chain.init.a === 'running' && chain.init.b === 'pending' && chain.init.aSec === 300 && chain.init.bSec === 120, JSON.stringify(chain.init));
ok('FOCUS-03 chained timer endsAt = prev.endsAt + totalSec (drift <=1s), becomes running after prev done', chain.a === 'done' && chain.b === 'running' && chain.diff <= 1000 && chain.bEndsInFuture, JSON.stringify(chain));

const noVib = await ev(`(async()=>{ const s=state.cookingSession; const B=s.timers[1]; const orig=AndroidBridge.vibrate; AndroidBridge.vibrate=()=>{ throw new Error('no vibrate permission'); };
  B.endsAt = Date.now()-1000; let err=null, r=null; try{ r=MenuFocus.tickTimers(); }catch(e){ err=String(e&&e.message||e); } AndroidBridge.vibrate=orig;
  return { err, r, b:B.state };
})()`);
ok('FOCUS-04 silent / no vibrate permission does not crash', noVib.err === null && noVib.r && noVib.r.ok === true && noVib.b === 'done', JSON.stringify(noVib));

/* ---------- 5. VOICE-01 soft match ---------- */
const voice1 = await ev(`(async()=>{ try{ closeCookMode(); }catch(e){} await openCookMode('focus1'); await new Promise(r=>setTimeout(r,200));
  const out={};
  out.r1=MenuFocus.handleVoiceText('下一步'); out.s1=cookState.stepIndex;
  out.r2=MenuFocus.handleVoiceText('下一部'); out.s2=cookState.stepIndex;
  out.r3=MenuFocus.handleVoiceText('上一步'); out.s3=cookState.stepIndex;
  out.r4=MenuFocus.handleVoiceText('上一步'); out.s4=cookState.stepIndex;
  out.r5=MenuFocus.handleVoiceText('上一步'); out.s5=cookState.stepIndex;
  const before=state.cookingSession.timers.map(t=>t.state);
  out.rp=MenuFocus.handleVoiceText('暂停'); const mid=state.cookingSession.timers.map(t=>t.state);
  out.rs=MenuFocus.handleVoiceText('开始'); const after=state.cookingSession.timers.map(t=>t.state);
  out.rm=MenuFocus.handleVoiceText('今天天气如何');
  try{ closeCookMode(); }catch(e){} await openCookMode('focus1'); await new Promise(r=>setTimeout(r,180));
  out.rd=MenuFocus.handleVoiceText('好了'); const done=state.cookingSession.timers.map(t=>t.state);
  out.rt=MenuFocus.handleVoiceText('开始计时');
  return { out, before, mid, after, done, s:[out.s1,out.s2,out.s3,out.s4,out.s5] };
})()`);
const vo = voice1.out || {};
ok('VOICE-01 下一步/下一部 move forward, 上一步 back and clamps at 0', voice1.s && voice1.s.join(',') === '1,2,1,0,0' && vo.r1.ok && vo.r2.ok && vo.r3.ok && vo.r4.ok, JSON.stringify(voice1.s));
ok('VOICE-01 暂停 pauses running timers, 开始 resumes, 好了 ends current step', vo.rp && vo.rp.result && vo.rp.result.action === 'pause' && voice1.mid.every(x => x === 'paused' || x === 'done') && vo.rs && vo.rs.result && vo.rs.result.action === 'start' && voice1.after.some(x => x === 'running') && vo.rd && vo.rd.ok && vo.rd.act === 'done' && voice1.done.join(',') === 'done,running,running', JSON.stringify({ before: voice1.before, mid: voice1.mid, after: voice1.after, done: voice1.done }));
ok('VOICE-01 unrelated speech rejected; 开始计时 matches toggle', vo.rm && vo.rm.ok === false && vo.rt && vo.rt.ok === true && vo.rt.act === 'toggle', JSON.stringify({ rm: vo.rm, rt: vo.rt }));

/* ---------- 6. VOICE-03 TTS read once with plain text ---------- */
const tts = await ev(`(async()=>{ state.dishes.push({id:'focus3',name:'朗读菜',cat:'家常',ingredients:[],steps:'1. **热锅**下油，煮 3 分钟',tags:[],defaultServings:2});
  try{ closeCookMode(); }catch(e){} await openCookMode('focus3'); await new Promise(r=>setTimeout(r,200));
  window.__v3123.tts.length=0; document.querySelector('#cookSpeak').click();
  return { plain: MenuFocus.plainStepText(), tts: window.__v3123.tts.slice(), verdict: MenuFocus.ttsAvailable() };
})()`);
ok('VOICE-03 speakText called once with plain step text (no markdown/numbering)', tts.tts && tts.tts.length === 1 && tts.tts[0] === '热锅下油，煮 3 分钟' && tts.plain === '热锅下油，煮 3 分钟', JSON.stringify(tts));

/* ---------- 7. VOICE-02 degrade paths ---------- */
const deg = await ev(`(async()=>{ const out={};
  const s0=AndroidBridge.speakText, h0=AndroidBridge.hasTtsEngine, iv0=AndroidBridge.isVoiceInputAvailable, sv0=AndroidBridge.startVoiceCommand, stv0=AndroidBridge.stopVoiceCommand;
  delete AndroidBridge.speakText; delete AndroidBridge.hasTtsEngine; MenuFocus.refreshChrome();
  out.noTts={ avail:MenuFocus.ttsAvailable(), speakDisp:document.querySelector('#cookSpeak').style.display, stopDisp:document.querySelector('#cookSpeakStop').style.display };
  AndroidBridge.isVoiceInputAvailable = ()=>false; MenuFocus.refreshChrome();
  const vb=document.querySelector('#focusVoiceBtn');
  out.noVoice={ avail:MenuFocus.voiceAvailable(), disp:vb.style.display, disabled:vb.disabled, startRet:MenuFocus.startVoice(), ls:localStorage.getItem('menu_voice_denied_v1') };
  AndroidBridge.isVoiceInputAvailable = iv0; AndroidBridge.speakText = s0; AndroidBridge.hasTtsEngine = h0; delete localStorage._; localStorage.removeItem('menu_voice_denied_v1');
  MenuFocus.refreshChrome();
  out.back={ avail:MenuFocus.voiceAvailable(), disp:vb.style.display, tts:MenuFocus.ttsAvailable() };
  window.__onVoiceError('denied');
  out.denied={ ls:localStorage.getItem('menu_voice_denied_v1'), disp:vb.style.display, disabled:vb.disabled, avail:MenuFocus.voiceAvailable() };
  localStorage.removeItem('menu_voice_denied_v1'); MenuFocus.refreshChrome();
  out.reset={ avail:MenuFocus.voiceAvailable(), disp:vb.style.display };
  return out;
})()`);
ok('VOICE-02 TTS missing => 朗读按钮 hidden', deg.noTts && deg.noTts.avail === false && deg.noTts.speakDisp === 'none' && deg.noTts.stopDisp === 'none', JSON.stringify(deg.noTts));
ok('VOICE-02 SpeechRecognizer unavailable => button hidden/disabled + deny flag (toast once)', deg.noVoice && deg.noVoice.avail === false && deg.noVoice.disp === 'none' && deg.noVoice.disabled === true && deg.noVoice.startRet === false && deg.noVoice.ls === '1', JSON.stringify(deg.noVoice));
ok('VOICE-02 permission denied callback disables voice until reset', deg.denied && deg.denied.ls === '1' && deg.denied.disp === 'none' && deg.denied.disabled === true && deg.denied.avail === false && deg.reset.avail === true && deg.reset.disp === '', JSON.stringify({ denied: deg.denied, reset: deg.reset }));

/* ---------- 8. voice button listens via bridge + result callback ---------- */
const listen = await ev(`(async()=>{ try{ closeCookMode(); }catch(e){} await openCookMode('focus1'); await new Promise(r=>setTimeout(r,200));
  const vb=document.querySelector('#focusVoiceBtn'); const before=window.__v3123.voiceStarts||0; vb.click(); await new Promise(r=>setTimeout(r,40));
  const during={ text:vb.textContent, starts:(window.__v3123.voiceStarts||0)-before, sessVoice: state.cookingSession && state.cookingSession.voice };
  const stepBefore=cookState.stepIndex; window.__onVoiceResult('下一部'); await new Promise(r=>setTimeout(r,80));
  return { during, stepBefore, stepAfter:cookState.stepIndex, btnAfter:vb.textContent };
})()`);
ok('voice button starts SpeechRecognizer via bridge and result drives step', listen.during && listen.during.starts === 1 && /正在听/.test(listen.during.text) && listen.during.sessVoice === true && listen.stepAfter === listen.stepBefore + 1 && listen.btnAfter === '🎤 语音指令', JSON.stringify(listen));

/* ---------- 9. desktop: no Android voice bridge => voice button hidden ---------- */
const desk = await ev(`(()=>{ const sv0=AndroidBridge.startVoiceCommand; delete AndroidBridge.startVoiceCommand; MenuFocus.refreshChrome();
  const vb=document.querySelector('#focusVoiceBtn'); const r={ avail:MenuFocus.voiceAvailable(), disp:vb.style.display };
  AndroidBridge.startVoiceCommand=sv0; MenuFocus.refreshChrome(); return r; })()`);
ok('VOICE-03/02 desktop (no voice bridge) hides voice button', desk && desk.avail === false && desk.disp === 'none', JSON.stringify(desk));

const java = await (async () => { const fs = await import('node:fs'); const dir=path.join(__dirname, '../../android/app/src/com/dsh/menu'); return fs.readdirSync(dir).filter(f=>f.endsWith('.java')).map(f=>fs.readFileSync(path.join(dir,f),'utf8')).join('\n'); })();
ok('Android bridge exposes isVoiceInputAvailable/startVoiceCommand/stopVoiceCommand/hasTtsEngine/ocrImage', /public boolean isVoiceInputAvailable\(\)/.test(java) && /public void startVoiceCommand\(\)/.test(java) && /public void stopVoiceCommand\(\)/.test(java) && /public boolean hasTtsEngine\(\)/.test(java) && /public String ocrImage\(/.test(java) && /RECORD_AUDIO/.test(java));

const out = { total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass), errors: errors.slice(0, 10) };
console.log(JSON.stringify(out, null, 2));
ws.close();
process.exit(out.failed.length || errors.length ? 1 : 0);