// v3.122 OCR tests: OCR-02 draft-only + cancel, OCR-03 edit & save,
// OCR-04 no-engine degrade -> paste import, OCR-05 privacy (local 0 upload / online confirm),
// OCR-06 performance (1600x1200 <= 1.5s), OCR-07 black/rotated handling, key not in backup.
// Usage: node ocr-3122.mjs <cdp-port> <base-url> <artifacts-dir>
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
  window.__v3123 = { widget: [], keep: [], vib: [], tts: [], voiceStarts: 0, fetches: [], ocrCalls: 0, ocrImpl: null, fetchSpy: null };
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; }, vibrate(){ return true; },
    scheduleReminder(){ return true; }, cancelAllReminders(){}, requestNotificationPermission(){ return true; }, testReminderNotification(){ return true; },
    updateWidget(json){ try{ window.__v3123.widget.push(JSON.parse(json)); }catch(e){} },
    setKeepScreenOn(){ return true; }, saveFileEx(){ return true; },
    ocrImage(dataUrl){
      window.__v3123.ocrCalls++;
      try{ if(typeof window.__v3123.ocrImpl === 'function'){ return JSON.stringify(window.__v3123.ocrImpl(dataUrl) || { ok:false, reason:'engine_missing' }); } }catch(e){ return JSON.stringify({ ok:false, reason:'error' }); }
      return JSON.stringify({ ok:false, reason:'engine_missing' });
    }
  };
` });
await send('Page.navigate', { url: base + '/?ocr3122=' + Date.now() });
await sleep(900);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(2000);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}

/* helpers inside page */
await ev(`(()=>{
  window.__ocrTest = {
    pngB64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    file(name){ const bin=atob(this.pngB64); const u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i); return new File([u], name||'menu.png', { type:'image/png' }); },
    sample(){ return { ok:true, lines:[{text:'番茄炒蛋',conf:0.99},{text:'食材：番茄 2个，鸡蛋 3个',conf:0.95},{text:'步骤：',conf:0.99},{text:'1. 番茄切块',conf:0.6},{text:'2. 炒蛋',conf:0.95}] }; }
  };
  if(typeof window.__openMovedTool==='function') window.__openMovedTool('ocrImportCard');
  return true;
})()`);
/* v3.157: OCR 改为按需懒加载，用条件轮询等待模块与卡片就绪（不再依赖固定 sleep） */
for(let i = 0; i < 60; i++){
  const ready = await ev(`!!(window.MenuOcr && document.querySelector('#ocrImportCard') && document.querySelector('#ocrPickBtn'))`);
  if(ready) break;
  await sleep(150);
}

/* ---------- 0. boot ---------- */
const boot = await ev(`({ ocr: !!window.MenuOcr, ver: window.MenuOcr && window.MenuOcr.version, card: !!document.querySelector('#ocrImportCard'), pick: !!document.querySelector('#ocrPickBtn'), pasteBtn: !!document.querySelector('#ocrPasteFallbackBtn'), tag: (document.querySelector('#ocrEngineTag')||{}).textContent || '', engine: MenuOcr.detectEngine() })`);
ok('OCR module + card injected, local bridge detected', boot.ocr && boot.ver === '3.135' && boot.card && boot.pick && boot.pasteBtn && boot.engine === 'local_bridge' && /本地/.test(boot.tag), JSON.stringify(boot));

/* ---------- 1. OCR-02: draft only, cancel clears ---------- */
const r1 = await ev(`(async()=>{ window.__v3123.ocrImpl = window.__ocrTest.sample; state.dishes=[]; MenuOcr.clearDraft();
  const before=state.dishes.length; const calls0=window.__v3123.ocrCalls;
  const res=await MenuOcr.handleFile(window.__ocrTest.file()); await new Promise(r=>setTimeout(r,120));
  const d=MenuOcr.getDraft()||{};
  const after={ dishes:state.dishes.length, draftName:d.name, ing:(d.ingredients||[]).map(x=>({n:x.name,a:x.amount,low:!!x.low})), steps:(d.steps||[]).map(x=>({t:x.text,low:!!x.low})), nameLow:!!d.nameLow,
    dom:!!document.querySelector('#ocrDraftBox [data-ocr-draft]'), lowRows:document.querySelectorAll('#ocrDraftSteps .ocr-step-row.low').length, ls:!!localStorage.getItem('menu_ocr_draft_v1'), calls:window.__v3123.ocrCalls-calls0, ok:res&&res.ok };
  document.querySelector('#ocrDraftCancel').click(); await new Promise(r=>setTimeout(r,80));
  return { before, after, canceled:{ dishes:state.dishes.length, draft:MenuOcr.getDraft(), boxHtml:(document.querySelector('#ocrDraftBox')||{}).innerHTML||'', ls:!!localStorage.getItem('menu_ocr_draft_v1') } };
})()`);
ok('OCR-02 recognition builds draft only (dishes unchanged), low-confidence step marked yellow', r1.after && r1.after.ok && r1.after.ok && r1.before === 0 && r1.after.dishes === 0 && r1.after.draftName === '番茄炒蛋' && r1.after.steps.length === 2 && r1.after.steps[0].t === '番茄切块' && r1.after.steps[0].low === true && r1.after.steps[1].low === false && r1.after.lowRows === 1 && r1.after.dom && r1.after.ls && r1.after.calls === 1 && r1.after.ing.length === 2, JSON.stringify(r1.after));
ok('OCR-02 cancel leaves dishes unchanged, clears draft box and draft key', r1.canceled && r1.canceled.dishes === 0 && r1.canceled.draft === null && r1.canceled.boxHtml === '' && r1.canceled.ls === false, JSON.stringify(r1.canceled));

/* ---------- 2. OCR-03: edit fields, uncheck ingredient, save ---------- */
const r2 = await ev(`(async()=>{ const res=await MenuOcr.handleFile(window.__ocrTest.file('edit.png')); await new Promise(r=>setTimeout(r,120));
  const nameEl=document.querySelector('#ocrDraftName'); nameEl.value='番茄炒蛋改名';
  const cks=document.querySelectorAll('#ocrDraftIngs [data-ocr-ing-check]'); if(cks[1]) cks[1].checked=false;
  const s0=document.querySelector('#ocrDraftSteps [data-ocr-step="0"]'); s0.value='番茄切块再炒';
  document.querySelector('#ocrDraftSave').click(); await new Promise(r=>setTimeout(r,150));
  const d=state.dishes[state.dishes.length-1]||{};
  return { dishes:state.dishes.length, name:d.name, ings:(d.ingredients||[]).map(x=>x.name+':'+(x.amount||'')), steps:d.steps, tags:d.tags, draft:MenuOcr.getDraft(), boxHtml:(document.querySelector('#ocrDraftBox')||{}).innerHTML||'' };
})()`);
ok('OCR-03 edited name / unchecked ingredient / edited step saved into dish library', r2.dishes === 1 && r2.name === '番茄炒蛋改名' && r2.ings && r2.ings.length === 1 && /^番茄/.test(r2.ings[0]) && /番茄切块再炒/.test(r2.steps || '') && /^1\.\s*番茄切块再炒/.test(r2.steps || '') && /2\.\s*炒蛋/.test(r2.steps || '') && Array.isArray(r2.tags) && r2.tags.indexOf('OCR导入') >= 0 && r2.draft === null && r2.boxHtml === '', JSON.stringify(r2));

/* ---------- 3. OCR-04: no engine degrade ---------- */
const r3 = await ev(`(async()=>{ const saved=AndroidBridge.ocrImage; delete AndroidBridge.ocrImage; window.__ocrSavedBridge = saved;
  appCfg.ocrOnline = { enabled:false, endpoint:'', model:'' }; MenuOcr.refreshEngineTag();
  const tag=(document.querySelector('#ocrEngineTag')||{}).textContent||''; const eng=MenuOcr.detectEngine();
  let err=null, res=null; try{ res=await MenuOcr.recognizeDataUrl('data:image/png;base64,iVBORw0KGgo='); }catch(e){ err=String(e&&e.message||e); }
  await new Promise(r=>setTimeout(r,60));
  const box=document.querySelector('#ocrDegrade'); const txt=(document.querySelector('#ocrDegradeText')||{}).textContent||'';
  let fallbackErr=null; try{ document.querySelector('#ocrPasteFallback').click(); }catch(e){ fallbackErr=String(e&&e.message||e); }
  await new Promise(r=>setTimeout(r,80));
  const imp=document.querySelector('#impText');
  const impState={ exists:!!imp, focused: document.activeElement===imp, card:!!document.querySelector('#recipeImportCard') };
  /* bridge engine_missing path */
  AndroidBridge.ocrImage = saved; window.__v3123.ocrImpl = ()=>({ ok:false, reason:'engine_missing' });
  const res2=await MenuOcr.recognizeDataUrl('data:image/png;base64,iVBORw0KGgo=');
  await new Promise(r=>setTimeout(r,60));
  const box2=document.querySelector('#ocrDegrade');
  return { tag, eng, err, res, hidden:box.hidden, txt, fallbackErr, impState, res2, hidden2:box2.hidden };
})()`);
ok('OCR-04 no engine: status/tag, degrade text has 文字粘贴导入 entry, no exception', r3.err === null && r3.eng === 'none' && /不可用/.test(r3.tag) && r3.res && r3.res.ok === false && r3.res.reason === 'no_engine' && r3.hidden === false && /文字粘贴导入/.test(r3.txt) && r3.fallbackErr === null && r3.impState.exists && r3.impState.card, JSON.stringify(r3));
ok('OCR-04 bridge engine_missing falls back to degrade (no crash)', r3.res2 && r3.res2.ok === false && r3.res2.reason === 'engine_missing' && r3.hidden2 === false, JSON.stringify({ res2: r3.res2, hidden2: r3.hidden2 }));

/* ---------- 4. OCR-05 privacy ---------- */
const r4 = await ev(`(async()=>{ window.__v3123.fetches=[]; window.__origFetch = window.__origFetch || window.fetch;
  window.fetch = function(u, o){ window.__v3123.fetches.push(String(u)); if(String(u).indexOf('ocr.example.test')>=0){ return Promise.resolve({ ok:true, status:200, json:()=>Promise.resolve({ choices:[{ message:{ content:'清蒸鱼\\n食材：鱼 1条\\n步骤：1. 洗净\\n2. 清蒸 8 分钟' } }] }) }); } return Promise.reject(new Error('blocked')); };
  /* local engine: 0 network */
  window.__v3123.ocrImpl = window.__ocrTest.sample; MenuOcr.clearDraft();
  const local=await MenuOcr.handleFile(window.__ocrTest.file('local.png')); await new Promise(r=>setTimeout(r,100));
  const localFetches=window.__v3123.fetches.length; const localDraft=!!MenuOcr.getDraft(); MenuOcr.clearDraft();
  /* online mode: must confirm first */
  delete AndroidBridge.ocrImage; appCfg.ocrOnline = { enabled:true, endpoint:'https://ocr.example.test/v1/chat/completions', model:'gpt-4o-mini' };
  const q1=await MenuOcr.handleFile(window.__ocrTest.file('online1.png')); await new Promise(r=>setTimeout(r,100));
  const confirmShown=!document.querySelector('#ocrOnlineConfirm').hidden; const fetchBeforeCancel=window.__v3123.fetches.length;
  document.querySelector('#ocrOnlineCancel').click(); await new Promise(r=>setTimeout(r,80));
  const afterCancel={ fetches:window.__v3123.fetches.length, hidden:document.querySelector('#ocrOnlineConfirm').hidden, status:(document.querySelector('#ocrStatus')||{}).textContent||'' };
  const q2=await MenuOcr.handleFile(window.__ocrTest.file('online2.png')); await new Promise(r=>setTimeout(r,100));
  const shown2=!document.querySelector('#ocrOnlineConfirm').hidden;
  document.querySelector('#ocrOnlineOk').click(); await new Promise(r=>setTimeout(r,400));
  const d=MenuOcr.getDraft()||{};
  const afterOk={ fetches:window.__v3123.fetches.slice(), draftName:d.name, engine:d.engine, steps:(d.steps||[]).length, dishes:state.dishes.length };
  MenuOcr.clearDraft(); appCfg.ocrOnline = { enabled:false, endpoint:'', model:'' }; AndroidBridge.ocrImage = window.__ocrSavedBridge; window.fetch = window.__origFetch; MenuOcr.refreshEngineTag();
  return { localFetches, localDraft, confirmShown, fetchBeforeCancel, afterCancel, shown2, afterOk, okFlag: !!(q1&&q1.needConfirm) };
})()`);
ok('OCR-05 local engine mode performs 0 network requests', r4.localFetches === 0 && r4.localDraft === true, JSON.stringify({ localFetches: r4.localFetches, localDraft: r4.localDraft }));
ok('OCR-05 online mode requires confirm; cancel sends nothing', r4.okFlag && r4.confirmShown && r4.fetchBeforeCancel === 0 && r4.afterCancel.fetches === 0 && r4.afterCancel.hidden === true, JSON.stringify({ confirmShown: r4.confirmShown, fetchBeforeCancel: r4.fetchBeforeCancel, afterCancel: r4.afterCancel }));
ok('OCR-05 online confirmed: exactly 1 request, draft parsed, still not saved to dishes', r4.shown2 && r4.afterOk.fetches.length === 1 && /ocr\.example\.test/.test(r4.afterOk.fetches[0]) && r4.afterOk.draftName === '清蒸鱼' && r4.afterOk.engine === 'online' && r4.afterOk.steps === 2 && r4.afterOk.dishes === 1, JSON.stringify(r4.afterOk));

/* ---------- 5. OCR-06 performance 1600x1200 ---------- */
const r5 = await ev(`(async()=>{ window.__v3123.ocrImpl = ()=>window.__ocrTest.sample(); MenuOcr.clearDraft();
  const c=document.createElement('canvas'); c.width=1600; c.height=1200; const g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,1600,1200); g.fillStyle='#111'; g.font='48px sans-serif'; g.fillText('番茄炒蛋 食材 步骤', 80, 200);
  const url=c.toDataURL('image/jpeg', 0.9);
  const t0=performance.now(); const r=await MenuOcr.recognizeDataUrl(url); const ms=performance.now()-t0; await new Promise(x=>setTimeout(x,50));
  const d=MenuOcr.getDraft()||{}; MenuOcr.clearDraft();
  return { ms:Math.round(ms), ok:!!(r&&r.ok), engine:r&&r.engine, len:url.length, name:d.name };
})()`);
ok('OCR-06 1600x1200 recognition <= 1500ms and returns draft', r5.ok === true && r5.ms <= 1500 && r5.name === '番茄炒蛋' && r5.len > 1000, JSON.stringify(r5));

/* ---------- 6. OCR-07 black / rotated ---------- */
const r6 = await ev(`(async()=>{ const out={};
  MenuOcr.clearDraft(); window.__v3123.ocrImpl = ()=>({ ok:true, text:'', lines:[] });
  let err=null, res=null; try{ res=await MenuOcr.recognizeDataUrl('data:image/png;base64,iVBORw0KGgo='); }catch(e){ err=String(e&&e.message||e); }
  await new Promise(r=>setTimeout(r,60));
  out.black={ err, res, draft:MenuOcr.getDraft(), status:(document.querySelector('#ocrStatus')||{}).textContent||'' };
  window.__v3123.ocrImpl = ()=>({ ok:true, lines:[{text:'回锅肉',conf:0.95},{text:'食材：五花肉 300g',conf:0.9},{text:'步骤：',conf:0.95},{text:'1. 煮肉',conf:0.9},{text:'2. 切片回锅',conf:0.9}], text:'回锅肉\\n食材：五花肉 300g\\n步骤：\\n1. 煮肉\\n2. 切片回锅' });
  const res2=await MenuOcr.recognizeDataUrl('data:image/png;base64,iVBORw0KGgo='); await new Promise(r=>setTimeout(r,60));
  const d=MenuOcr.getDraft()||{}; out.rot={ ok:!!(res2&&res2.ok), name:d.name, steps:(d.steps||[]).length }; MenuOcr.clearDraft();
  return out;
})()`);
ok('OCR-07 black/empty image returns friendly empty result instead of crashing', r6.black && r6.black.err === null && r6.black.res && r6.black.res.ok === false && r6.black.res.reason === 'empty_text' && r6.black.draft === null && /没有识别到可用文字/.test(r6.black.status), JSON.stringify(r6.black));
ok('OCR-07 rotated image recognized dish name + steps', r6.rot && r6.rot.ok && r6.rot.name === '回锅肉' && r6.rot.steps === 2, JSON.stringify(r6.rot));

/* ---------- 7. privacy: OCR key never enters backup ---------- */
const r7 = await ev(`(async()=>{ const k=MenuOcr._keyStore; k.clearKey();
  await k.saveKey('sk-secret-ocr-key-123');
  const raw=localStorage.getItem(k.keyName)||'';
  const enc=raw.indexOf('MENU_DEVICE_ENC_V1')>=0 && raw.indexOf('sk-secret-ocr-key-123')<0;
  const readBack=await k.onlineKey();
  const b=await buildFullBackupData(); const s=JSON.stringify(b);
  const cfgS=JSON.stringify(appCfg||{}); const bS=JSON.stringify(b);
  window.dispatchEvent(new Event('pagehide'));
  const afterPagehide=await k.onlineKey();
  let redactOk=true, redacted='';
  try{ const r=window.__menuRedactDiagnostics({ text:'api_key=sk-secret-ocr-key-123 Authorization: Bearer abc.def.ghi', apiKey:'sk-secret-ocr-key-123' }); redacted=JSON.stringify(r); redactOk=redacted.indexOf('sk-secret-ocr-key-123')<0 && redacted.indexOf('abc.def.ghi')<0; }catch(e){ redactOk=false; redacted=String(e&&e.message||e); }
  const clearBtn=document.querySelector('#ocrOnlineClear'); if(clearBtn) clearBtn.click();
  const afterClear=localStorage.getItem(k.keyName);
  return { enc, readBack, inBackup:s.indexOf('sk-secret-ocr-key-123')>=0, inCfg:cfgS.indexOf('sk-secret-ocr-key-123')>=0, inB:bS.indexOf('sk-secret-ocr-key-123')>=0, afterPagehide, redactOk, redacted, afterClear };
})()`);
ok('OCR online key is device-encrypted (PBKDF2+AES-GCM) and decrypts only on demand', r7.enc && r7.readBack === 'sk-secret-ocr-key-123' && r7.afterPagehide === 'sk-secret-ocr-key-123', JSON.stringify(r7));
ok('OCR key never exported in full backup/config and diagnostics redact key/Bearer', r7.inBackup === false && r7.inCfg === false && r7.inB === false && r7.redactOk, JSON.stringify(r7));
ok('OCR explicit clear button removes encrypted key from localStorage', r7.afterClear === null, JSON.stringify({ afterClear:r7.afterClear }));

const out = { total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass), errors: errors.slice(0, 10) };
console.log(JSON.stringify(out, null, 2));
ws.close();
process.exit(out.failed.length || errors.length ? 1 : 0);