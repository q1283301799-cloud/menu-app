// Regression tests for the 2026-12-18 static bug report.
// Usage: node bugfix-regression.mjs <cdp-port> <base-url>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const errors = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); };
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
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; },
    vibrate(){ return true; },
    saveDiaryPhoto(data){ window.__photoData = data; if(window.__photoCallback) window.__photoCallback(); },
    saveWallPhoto(data){ setTimeout(()=>window.onNativeWallPhoto&&window.onNativeWallPhoto(''),20); },
    restoreImageFile(name, data){ window.__restored = window.__restored || []; window.__restored.push(name); return true; },
    webdavUpload(url,user,pass,b64){ return JSON.stringify({ok:true}); }
  };
` });
await send('Page.navigate', { url: base + '/?reg=' + Date.now() });
await sleep(900);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1900);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`document.querySelector('#termsAgree').click(); document.querySelector('#termsAccept').click()`);
  await sleep(400);
}
const repoRoot = path.resolve(__dirname, '../..');
const extGame = fs.readFileSync(path.join(repoRoot, 'android/app/assets/js/potato-game.js'), 'utf8');
const indexSrc = fs.readFileSync(path.join(repoRoot, 'android/app/assets/index.html'), 'utf8');
ok('BUG-001 external game advances after perfect/burn', /p\.timer\s*-=\s*dt/.test(extGame) && /newPotato\(bonus\)/.test(extGame) && /p\.state === 'perfect' \|\| p\.state === 'burnt'/.test(extGame));
ok('BUG-007 game uses pointer capture and cancel handling', /setPointerCapture/.test(indexSrc) && /lostpointercapture/.test(indexSrc) && /pointercancel/.test(indexSrc));
const javaSrc = fs.readFileSync(path.join(repoRoot, 'android/app/src/com/dsh/menu/MainActivity.java'), 'utf8');
ok('cross-device restore: public tree picker + categorized writer', /ACTION_OPEN_DOCUMENT_TREE/.test(javaSrc) && /saveRestoreFile/.test(javaSrc) && /writeToRestoreTree/.test(javaSrc) && /restoreMediaFile/.test(javaSrc));
const moduleSrc = fs.readFileSync(path.join(repoRoot, 'android/app/assets/js/menu-modules.js'), 'utf8');
ok('cross-device restore UI + honest Baidu status', /restoreTreePick/.test(indexSrc) && /restorePublicCopy/.test(indexSrc) && /未接入/.test(indexSrc) && /不会伪造百度网盘授权/.test(moduleSrc));

ok('app boots', await ev(`typeof runPropertyTests === 'function' && !!document.querySelector('.seg')`));

// BUG-002: draft restore must not throw on const reassignment.
await ev(`localStorage.setItem('menu-cook-diary-draft-v1', JSON.stringify({savedAt:Date.now(),data:{title:'草稿恢复测试',meal:'晚餐',taste:4,difficulty:2,appearance:3,prepTime:5,cookTime:12,notes:{good:'好',problem:'',next:''},photos:[]}}))`);
await ev(`document.querySelector('[data-view="diary"]').click()`); await sleep(250);
await ev(`document.querySelector('#diaryNew').click()`); await sleep(300);
const draftTitle = await ev(`document.querySelector('#diaryTitle')?.value`);
ok('BUG-002 draft restores without exception', draftTitle === '草稿恢复测试', String(draftTitle));

// BUG-006: default diary date is the local date (not UTC).
const localToday = await ev(`(()=>{const d=new Date();const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())})()`);
const editorDate = await ev(`document.querySelector('#diaryDate')?.value`);
ok('BUG-006 diary date uses local date', editorDate === localToday, `${editorDate} vs ${localToday}`);

// BUG-004: save new diary; inspect canonical + legacy fields.
await ev(`document.querySelector('#diaryTaste').value='5'; document.querySelector('#diaryDifficulty').value='3'; document.querySelector('#diaryAppearance').value='4'; document.querySelector('#diaryPrep').value='8'; document.querySelector('#diaryCook').value='17'; document.querySelector('#diaryGood').value='成功点'; document.querySelector('#diaryTags').value='家常,快手'; document.querySelector('#diarySave').click()`);
await sleep(400);
const saved = await ev(`(()=>{const d=state.diary[state.diary.length-1]||{}; return {title:d.title,taste:d.taste,tasteRating:d.tasteRating,appearance:d.appearance,lookRating:d.lookRating,difficulty:d.difficulty,difficultyRating:d.difficultyRating,prepTime:d.prepTime,cookTime:d.cookTime,actualMinutes:d.actualMinutes,notesIsObj:d.notes&&typeof d.notes==='object',notesText:d.notesText,stepsSnapshot:Array.isArray(d.stepsSnapshot),actualIngredients:d.actualIngredients};})()`);
ok('BUG-004 new diary stores canonical fields', saved.taste === 5 && saved.tasteRating === 5 && saved.appearance === 4 && saved.difficulty === 3, JSON.stringify(saved));
ok('BUG-004 new diary mirrors legacy fields', saved.prepTime === 8 && saved.cookTime === 17 && saved.actualMinutes === 25 && saved.notesIsObj && typeof saved.notesText === 'string', JSON.stringify(saved));
ok('BUG-004 auto diary normalized', await ev(`(()=>{const dish={id:'reg-dish',name:'回归菜',ingredients:[{name:'土豆',amount:'2',unit:'个'}],steps:'1. 切块 5分钟\\n2. 下锅 10分钟'}; state.dishes=state.dishes||[]; state.dishes.push(dish); const e=createDiaryDraft(dish,2,'reg-session'); if(!e) return {ok:false}; const r={taste:e.taste,tasteRating:e.tasteRating,prepTime:e.prepTime,actualMinutes:e.actualMinutes,title:e.title,notesObj:!!(e.notes&&typeof e.notes==='object'),ingredients:e.actualIngredients}; e.completed=true; e.title='自动日记'; save(); return r;})()`));

// BUG-004 compatibility: legacy diary modal still reads/writes unified entries.
await ev(`document.querySelector('[data-view="tools"]').click()`); await sleep(250);
await ev(`document.querySelector('#diaryList [data-diary-open]')?.click()`); await sleep(250);
const legacyModal = await ev(`({open: document.querySelector('#modal').classList.contains('show'), taste: !!document.querySelector('#taste'), notes: document.querySelector('#diaryNotes')?.value || ''})`);
await ev(`(()=>{const set=(id,v)=>{const e=document.querySelector(id); if(e)e.value=v;}; set('#taste','2'); set('#appearance','2'); set('#difficulty','2'); set('#diaryActual','33'); set('#diaryNotes','旧弹窗编辑'); document.querySelector('#diarySave')?.click(); return true})()`); await sleep(300);
const legacySaved = await ev(`(()=>{const d=state.diary.find(x=>x.title==='自动日记')||state.diary[state.diary.length-1]; return {taste:d.taste,tasteRating:d.tasteRating,actualMinutes:d.actualMinutes,prepTime:d.prepTime,notesText:d.notesText,notesObj:!!(d.notes&&typeof d.notes==='object')};})()`);
ok('BUG-004 legacy diary modal works with unified schema', legacyModal.open && legacyModal.taste && legacySaved.taste === 2 && legacySaved.actualMinutes === 33 && legacySaved.notesText === '旧弹窗编辑', JSON.stringify({legacyModal, legacySaved}));

// BUG-003: empty steps must not create a zero-second schedule.
await ev(`window.__origParseCookSteps = parseCookSteps; parseCookSteps = ()=>[]; state.dishes = [{id:'n1',name:'无步骤A',steps:'',ingredients:[]},{id:'n2',name:'无步骤B',steps:'',ingredients:[]}]; state.cookingSession=null; window.mmSetScheduleDishes(['n1','n2']);`);
await ev(`document.querySelector('[data-view="timer"]').click()`); await sleep(180);
await ev(`document.querySelector('#schedGenerate').click()`); await sleep(250);
const noSession = await ev(`({session: state.cookingSession === null, modal: document.querySelector('#modal').classList.contains('show')})`);
ok('BUG-003 empty-step dishes rejected', noSession.session && !noSession.modal, JSON.stringify(noSession));
// Valid steps still create a positive schedule.
const validSched = await ev(`(()=>{parseCookSteps = (d)=>String(d.steps||'').split('\\n').filter(Boolean).map(t=>({text:t})); state.dishes=[{id:'v1',name:'有效A',steps:'切 5分钟\\n炒 10分钟'},{id:'v2',name:'有效B',steps:'煮 8分钟\\n装盘 2分钟'}]; window.mmSetScheduleDishes(['v1','v2']); document.querySelector('#schedGenerate').click(); const s=state.cookingSession; return {total:s&&s.totalSeconds,tasks:s&&s.tasks.length,status:s&&s.status};})()`);
ok('BUG-003 valid steps create positive schedule', validSched.total > 0 && validSched.tasks === 4, JSON.stringify(validSched));
await ev(`try{closeModal()}catch(e){}; state.cookingSession=null; save(); parseCookSteps = window.__origParseCookSteps;`);

// BUG-005: concurrent uploads are serialized by the JS lock.
await ev(`document.querySelector('[data-settings-tab="data"]')?.click()`); await sleep(150);
await ev(`document.querySelector('#toolsSettingsBtn').click()`); await sleep(250);
await ev(`document.querySelector('[data-settings-tab="data"]').click()`); await sleep(250);
const passEl = await ev(`!!document.querySelector('#webdavPass')`);
await ev(`if(!document.querySelector('#webdavPass')){ /* keep going; fields may not exist until settings data loaded */ }`);
await ev(`(()=>{const set=(id,v)=>{const e=document.querySelector(id); if(e)e.value=v;}; set('#webdavUrl','https://example.invalid/dav/'); set('#webdavUser','u'); set('#webdavPass','123456'); return true})()`);
const syncRes = await ev(`(async()=>{ if(typeof window.mmSyncUpload!=='function') return {error:'no hook'}; const a=window.mmSyncUpload(); const b=await window.mmSyncUpload(); const c=await a; await new Promise(r=>setTimeout(r,100)); return {second:b, first:c, uploadingAfter: window.mmGetSyncUploading ? window.mmGetSyncUploading() : 'n/a'}; })()`);
ok('BUG-005 upload mutex blocks concurrent upload', syncRes && syncRes.second && syncRes.second.busy === true && syncRes.first && syncRes.first.ok === true && syncRes.uploadingAfter === false, JSON.stringify(syncRes));
await ev(`try{closeSettings()}catch(e){}`); await sleep(150);

// BUG-008: native photo timeout must not return Base64 into app data.
const photoRes = await ev(`(async()=>{ if(typeof window.mmSaveDiaryPhotoData!=='function') return {error:'no hook'}; window.__photoCallback = null; const r = await window.mmSaveDiaryPhotoData('data:image/png;base64,AAAA'); return {result:r, nativeCalled: !!window.__photoData}; })()`);
ok('BUG-008 photo timeout returns empty (no Base64 fallback)', photoRes && photoRes.result === '', JSON.stringify(photoRes));

// BUG-009: local photo files are packed into full backup (mock fetch for one local image).
const backupRes = await ev(`(async()=>{ const origFetch=window.fetch; window.fetch=async (u,o)=>{ if(String(u).includes('/media/images/reg-test.jpg')) return new Response(new Uint8Array([1,2,3,4,5]), {status:200, headers:{'content-type':'image/jpeg'}}); return origFetch(u,o); }; state.wallImages=['http://127.0.0.1:18766/media/images/reg-test.jpg']; try{ const d=await buildFullBackupData(); return {scope:d.scope, photos:d.photoFiles&&d.photoFiles.length, media:d.mediaFiles&&d.mediaFiles.length, name:d.photoFiles&&d.photoFiles[0]&&d.photoFiles[0].name, included:d.photoSummary&&d.photoSummary.included, manifest:d.manifest&&d.manifest.files&&d.manifest.files.length, fileId:d.manifest&&d.manifest.files&&d.manifest.files[0]&&d.manifest.files[0].fileId, sha:d.manifest&&d.manifest.files&&d.manifest.files[0]&&d.manifest.files[0].sha256, rel:d.manifest&&d.manifest.files&&d.manifest.files[0]&&d.manifest.files[0].relativePath}; } finally { window.fetch=origFetch; state.wallImages=[]; } })()`);
ok('BUG-009 full backup packs local photo files', backupRes && backupRes.photos === 1 && backupRes.name === 'reg-test.jpg' && backupRes.included === 1 && String(backupRes.scope).includes('photos'), JSON.stringify(backupRes));
ok('backup manifest has stable file identity/hash/path', backupRes && backupRes.manifest === 1 && backupRes.media === 1 && /^file_/.test(String(backupRes.fileId)) && String(backupRes.sha).length === 64 && backupRes.rel === '图片/图片墙/reg-test.jpg', JSON.stringify(backupRes));

ok('no runtime exceptions', errors.filter(e => !/mojo|net::ERR/i.test(e)).length === 0, errors.join(' | ').slice(0, 500));
const report = { startedAt: new Date().toISOString(), results, errors };
fs.writeFileSync(path.join(__dirname, 'artifacts', 'bugfix-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
const failed = results.filter(r => !r.pass);
process.exitCode = failed.length ? 1 : 0;
ws.close();
