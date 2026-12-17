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
const localServerSrc = fs.readFileSync(path.join(repoRoot, 'android/app/src/com/dsh/menu/LocalServer.java'), 'utf8');
const apiSrc = fs.readFileSync(path.join(repoRoot, 'android/app/assets/js/api-center.js'), 'utf8');
const moduleSrc = fs.readFileSync(path.join(repoRoot, 'android/app/assets/js/menu-modules.js'), 'utf8');
ok('v3.104 update download cleanup + 2MB cap + resume install', /pendingUpdateInstall/.test(javaSrc) && /onResume\(\)/.test(javaSrc) && /更新信息响应过大/.test(javaSrc) && /fos = null/.test(javaSrc) && /out\.delete\(\)/.test(javaSrc));
ok('v3.104 LocalServer retry and plus-safe decoding', /for \(int attempt = 0; attempt < 5/.test(localServerSrc) && /path\.replace\("\+", "%2B"\)/.test(localServerSrc) && /端口被占用/.test(javaSrc));
ok('v3.104 remaining API gates and waiter queue', /apiEnabled\('webdav'\)/.test(indexSrc) && /apiEnabled\('p2p'\)/.test(indexSrc) && /apiEnabled\('lan'\)/.test(moduleSrc) && /externalWaiters\.get\(url\)\.push\(handler\)/.test(apiSrc) && /usedMode \|\| 'direct'/.test(indexSrc) && /已是最新 v/.test(indexSrc));
ok('update flow enforces SHA-256 and signature verification', /asset\.digest/.test(indexSrc) && /SHA-256/.test(indexSrc) && /downloadUpdate\(url, asset\.name \|\| 'menu-update\.apk', expectedSha\)/.test(indexSrc) && /verifyUpdateApkSignature/.test(javaSrc) && /SHA-256 校验失败/.test(javaSrc));
ok('API center + nutrition are wired', /id="settingsApiPane"/.test(indexSrc) && /api-center\.js/.test(indexSrc) && /id="nutritionCard"/.test(indexSrc) && /apiEnabled/.test(moduleSrc));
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

// BUG-004 compatibility: legacy diary modal (kept for old entry points) reads/writes unified entries.
await ev(`(()=>{ const d=state.diary.find(x=>x.title==='自动日记')||state.diary[state.diary.length-1]; if(d && typeof window.mmOpenDiary==='function') window.mmOpenDiary(d.id); return !!d; })()`); await sleep(300);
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

// Secondary panels: exported opener, recipe explorer, tag tools, and unified image wall.
const panelRes = await ev(`(()=>{ const nav=document.querySelector('[data-view="lib"]'); if(nav) nav.click(); const btn=document.querySelector('.view-subnav [data-panel="graphCard"]'); if(btn) btn.click(); const open=!document.querySelector('#toolPanelOverlay').hidden; const title=document.querySelector('#toolPanelTitle')?.textContent||''; const hasExplore=!!document.querySelector('#graphExplore'); document.querySelector('#toolPanelClose')?.click(); const tagBtn=document.querySelector('.view-subnav [data-panel="tagCard"]'); if(tagBtn) tagBtn.click(); const tagOpen=!document.querySelector('#toolPanelOverlay').hidden; const hasTag=!!document.querySelector('#tagGroupsBox'); document.querySelector('#toolPanelClose')?.click(); return {open,title,hasExplore,tagOpen,hasTag,exported:typeof window.openToolPanel==='function'}; })()`);
ok('recipe explorer and tag tools open in secondary panel', panelRes && panelRes.exported && panelRes.open && panelRes.title === '菜谱探索' && panelRes.hasExplore && panelRes.tagOpen && panelRes.hasTag, JSON.stringify(panelRes));

const wallTypes = await ev(`(()=>{ state.diary=[{id:'wd',title:'测试日记',date:'2026-12-18',photos:['data:image/svg+xml;base64,AA=='],completed:true}]; state.dishes=[{id:'wd1',name:'测试菜',images:['data:image/svg+xml;base64,BB==']}]; state.wallImages=['data:image/svg+xml;base64,CC==']; if(window.renderAll) window.renderAll(); const types=(window.mmCollectCookWall?window.mmCollectCookWall():[]).map(x=>x.type); const settings=(typeof collectWallImages==='function'?collectWallImages():[]).map(x=>x.type); return {types,settings}; })()`);
ok('image wall associations include diary, dish and uploaded images', wallTypes && wallTypes.types.includes('diary') && wallTypes.types.includes('dish') && wallTypes.types.includes('upload') && wallTypes.settings.includes('upload') && wallTypes.settings.includes('diary'), JSON.stringify(wallTypes));

await ev(`document.querySelector('[data-view="tools"]')?.click()`); await sleep(250);
await ev(`document.querySelector('#diaryCardNew')?.click()`); await sleep(500);
const cardNew = await ev(`({editor:!!document.querySelector('#diaryTitle'), view:!!document.querySelector('#v-diary')?.classList.contains('on')})`);
ok('tools diary card opens new diary editor', cardNew && cardNew.editor && cardNew.view, JSON.stringify(cardNew));
await ev(`document.querySelector('#diaryCancel')?.click()`); await sleep(350);
await ev(`document.querySelector('#diaryRows .diary-card')?.click()`); await sleep(350);
const cardDetail = await ev(`({text:document.querySelector('#v-diary')?.innerText?.slice(0,100)||'', hasEdit:!!document.querySelector('#diaryEdit')})`);
ok('diary list opens working detail page', cardDetail && cardDetail.hasEdit && /测试日记/.test(cardDetail.text), JSON.stringify(cardDetail));

// API management center: real status labels + honest unavailable services.
await ev(`openSettings('api')`); await sleep(300);
const apiText = await ev(`document.querySelector('#apiCenterList')?.innerText || ''`);
ok('API center lists services with honest status', /软件更新/.test(apiText) && /WebDAV/.test(apiText) && /食材营养/.test(apiText) && /百度网盘/.test(apiText) && /未接入/.test(apiText) && /菜谱数据库/.test(apiText), apiText.slice(0,300));
const toggleRes = await ev(`(()=>{const cb=document.querySelector('[data-api-toggle="nutrition"]'); if(!cb) return {no:true}; cb.checked=false; cb.dispatchEvent(new Event('change')); return {enabled: window.apiEnabled('nutrition')};})()`);
ok('API center can disable a service', toggleRes && toggleRes.enabled === false, JSON.stringify(toggleRes));
await ev(`(()=>{const cb=document.querySelector('[data-api-toggle="nutrition"]'); if(cb){cb.checked=true; cb.dispatchEvent(new Event('change'));} return true})()`);
await ev(`closeSettings()`); await sleep(200);

// Default: automatic WebDAV upload stays off unless explicitly enabled.
const autoRes = await ev(`({cfg: appCfg.syncAuto === true, checked: !!(document.querySelector('#syncAuto') && document.querySelector('#syncAuto').checked)})`);
ok('auto upload defaults off', autoRes && autoRes.cfg === false && autoRes.checked === false, JSON.stringify(autoRes));

// Nutrition: mocked Open Food Facts response -> results -> local library -> dish estimate.
await ev(`(()=>{ window.__origFetch = window.fetch; window.fetch = async (u,o)=>{ if(String(u).includes('openfoodfacts.org/cgi/search.pl')) return new Response(JSON.stringify({products:[{code:'1234567890123',product_name:'燕麦片',brands:'测试牌',nutriments:{'energy-kcal_100g':380,proteins_100g:13,fat_100g:7,carbohydrates_100g:65,fiber_100g:10,sodium_100g:0.01}}]}), {status:200,headers:{'content-type':'application/json'}}); return window.__origFetch(u,o); }; state.nutritionLibrary=[]; state.dishes=[{id:'oats',name:'燕麦粥',ingredients:[{name:'燕麦片',amount:'50',unit:'g'}]}]; return true; })()`);
await ev(`window.nutritionSearch('燕麦')`); await sleep(400);
const nutSearch = await ev(`({rows: document.querySelectorAll('#nutritionResults [data-nut-add]').length, text: document.querySelector('#nutritionResults')?.innerText||''})`);
ok('nutrition search returns parsed Open Food Facts result', nutSearch.rows === 1 && /燕麦片/.test(nutSearch.text) && /380 kcal/.test(nutSearch.text), JSON.stringify(nutSearch).slice(0,250));
await ev(`document.querySelector('#nutritionResults [data-nut-add]')?.click()`); await sleep(250);
const nutSaved = await ev(`({count: (state.nutritionLibrary||[]).length, name: (state.nutritionLibrary||[])[0]?.name, kcal: (state.nutritionLibrary||[])[0]?.per100?.kcal})`);
ok('nutrition result saves to local library', nutSaved.count === 1 && nutSaved.name === '燕麦片' && nutSaved.kcal === 380, JSON.stringify(nutSaved));
await ev(`(()=>{const sel=document.querySelector('#nutritionDish'); if(sel) sel.value='oats'; document.querySelector('#nutritionEstimate')?.click(); return true})()`); await sleep(250);
const nutEst = await ev(`document.querySelector('#nutritionEstimateResult')?.innerText || ''`);
ok('dish nutrition estimate uses local library', /估算结果/.test(nutEst) && /已匹配 1\/1/.test(nutEst) && /kcal/.test(nutEst), nutEst.slice(0,250));
await ev(`window.fetch = window.__origFetch || window.fetch;`);

// v3.104 patch checks: portion parsing, rounding, uncounted amounts, clamps, missing per100, backup.
const gramsRes = await ev(`(()=>{const p=window.__menuNutritionTest&&window.__menuNutritionTest.parseIngredientGrams; if(!p) return null; const cases={tomato:{name:'番茄',amount:'2',unit:'个'},egg:{name:'鸡蛋',amount:'3',unit:'个'},garlic:{name:'蒜',amount:'4',unit:'瓣'},rice:{name:'大米',amount:'2',unit:'杯'},scallion:{name:'葱',amount:'1',unit:'小把'},g500:{name:'肉',amount:'500',unit:'g'},jin:{name:'肉',amount:'1.5',unit:'斤'},ml:{name:'奶',amount:'250',unit:'ml'},vague:{name:'盐',amount:'适量'},people:{name:'面',amount:'2人份'}}; const out={}; for(const k in cases) out[k]=p(cases[k]); return out;})()`);
ok('portion parser: count units and fuzzy amounts', gramsRes && gramsRes.tomato.grams === 320 && gramsRes.egg.grams === 150 && gramsRes.garlic.grams === 20 && gramsRes.rice.grams === 400 && gramsRes.scallion.grams === 50 && gramsRes.g500.grams === 500 && gramsRes.jin.grams === 750 && gramsRes.ml.grams === 250 && gramsRes.vague.grams === null && gramsRes.people.grams === null, JSON.stringify(gramsRes));

// Estimate with 3 servings and 13.7g protein/100g * 150g = 20.55g -> 6.85 -> 6.9 (no float tail).
await ev(`(()=>{ state.nutritionLibrary=[{id:'egg',name:'鸡蛋',brand:'',per100:{kcal:143,protein:13.7,fat:9.5,carbs:1.1,fiber:0,sodiumMg:140}},{id:'salt',name:'盐',brand:'',per100:{kcal:0,protein:0,fat:0,carbs:0,fiber:0,sodiumMg:39000}}]; state.dishes=[{id:'eggdish',name:'炒蛋',ingredients:[{name:'鸡蛋',amount:'3',unit:'个'},{name:'盐',amount:'适量'}]}]; save(); document.querySelector('#nutritionRefresh')?.click(); const sel=document.querySelector('#nutritionDish'); if(sel) sel.value='eggdish'; const sv=document.querySelector('#nutritionServings'); if(sv) sv.value='3'; document.querySelector('#nutritionEstimate')?.click(); return true; })()`); await sleep(300);
const estRes = await ev(`document.querySelector('#nutritionEstimateResult')?.innerText || ''`);
ok('nutrition estimate rounds per-serving values', /蛋白质 6\.9g/.test(estRes) && !/\.\d{4,}/.test(estRes), estRes.slice(0,200));
ok('nutrition estimate lists uncounted fuzzy amounts', /份量未计入：盐（适量\/模糊份量）/.test(estRes) && /已匹配 1\/2/.test(estRes), estRes.slice(0,260));

// Missing per100 must not break library rendering.
await ev(`(()=>{ state.nutritionLibrary=[{id:'bad',name:'缺字段食材'}]; save(); document.querySelector('#nutritionRefresh')?.click(); return true; })()`); await sleep(250);
const missingPer100 = await ev(`(()=>{const x=state.nutritionLibrary[0]; return {has:!!(x&&x.per100), text:document.querySelector('#nutritionLibrary')?.innerText||''};})()`);
ok('missing per100 is repaired without breaking panel', missingPer100 && missingPer100.has && /缺字段食材/.test(missingPer100.text), JSON.stringify(missingPer100).slice(0,180));

// Manual entry clamps out-of-range values.
await ev(`document.querySelector('#nutritionManual')?.click()`); await sleep(250);
await ev(`(()=>{ const set=(id,v)=>{const e=document.querySelector(id); if(e) e.value=v;}; set('#nutmName','超限食材'); set('#nutmKcal','999'); set('#nutmProtein','-5'); set('#nutmFat','999'); set('#nutmCarbs','-1'); set('#nutmFiber','999'); set('#nutmSodium','999999'); document.querySelector('#nutmSave')?.click(); return true; })()`); await sleep(350);
const clampRes = await ev(`(()=>{const x=(state.nutritionLibrary||[]).find(y=>y.name==='超限食材'); return x?x.per100:null;})()`);
ok('manual nutrition entry clamps values', clampRes && clampRes.kcal === 900 && clampRes.protein === 0 && clampRes.fat === 100 && clampRes.carbs === 0 && clampRes.fiber === 100 && clampRes.sodiumMg === 200000, JSON.stringify(clampRes));

// Nutrition library is part of normal/full backup.
const nutBackup = await ev(`(async()=>{ const b=buildBackupData(); const f=await buildFullBackupData(); return {normal:Array.isArray(b.nutritionLibrary)&&b.nutritionLibrary.length, full:Array.isArray(f.nutritionLibrary)&&f.nutritionLibrary.length, name:(f.nutritionLibrary||[])[0]&&f.nutritionLibrary[0].name}; })()`);
ok('nutrition library is included in backups', nutBackup && nutBackup.normal >= 1 && nutBackup.full >= 1, JSON.stringify(nutBackup));

// WebDAV/LAN/P2P API switches are enforced at the remaining entry points.
await ev(`(()=>{ appCfg.apiEnabled=Object.assign({},appCfg.apiEnabled,{webdav:false}); saveCfg(); return true; })()`);
const gateRes = await ev(`(async()=>{ const r=await window.mmSyncUpload(); return r; })()`);
ok('WebDAV API disable blocks sync upload', gateRes && gateRes.ok === false && /停用/.test(String(gateRes.error||'')), JSON.stringify(gateRes));
await ev(`(()=>{ appCfg.apiEnabled=Object.assign({},appCfg.apiEnabled,{webdav:true}); saveCfg(); return true; })()`);

// ---------- v3.105: redirect whitelist, nutrition accuracy/cache, auto-upload hint, image wall count ----------
ok('v3.105 HTTP redirects are re-validated hop by hop', /openChecked\(url, true, 8000, 8000/.test(javaSrc) && /openChecked\(url, false, 9000, 12000/.test(javaSrc) && /openChecked\(url, true, 15000, 60000/.test(javaSrc) && /c\.setInstanceFollowRedirects\(false\)/.test(javaSrc) && !/c\.setInstanceFollowRedirects\(true\)/.test(javaSrc) && /release-assets\.githubusercontent\.com/.test(javaSrc) && /code == 308/.test(javaSrc));

const nut105 = await ev(`(()=>{ const t=window.__menuNutritionTest; if(!t || !t.per100FromProduct || !t.bestNutritionMatch) return null; const a=t.per100FromProduct({nutriments:{'energy_100g':1000,'salt_100g':2.5,proteins_100g:1}}); const b=t.per100FromProduct({nutriments:{'energy-kj_100g':418.4,'sodium_100g':0.5}}); const prev=state.nutritionLibrary; state.nutritionLibrary=[{id:'o',name:'油',per100:{kcal:899}},{id:'p',name:'花生',per100:{kcal:567}},{id:'ol',name:'橄榄油',per100:{kcal:884}},{id:'s',name:'盐',per100:{kcal:0,sodiumMg:39000}}]; const pick=n=>{const m=t.bestNutritionMatch(n); return m?m.name:null;}; const names={peanutOil:pick('花生油'),oliveOil:pick('橄榄油'),oil:pick('油'),salt:pick('食用盐'),none:pick('牛肉')}; state.nutritionLibrary=prev; return {a,b,names}; })()`);
ok('nutrition falls back to energy_100g (kJ) and salt_100g', nut105 && nut105.a && nut105.a.kcal === 239 && nut105.a.sodiumMg === 1000 && nut105.b && nut105.b.kcal === 100 && nut105.b.sodiumMg === 500, JSON.stringify(nut105 && {a:nut105.a,b:nut105.b}));
ok('nutrition name matcher prefers exact/suffix matches', nut105 && nut105.names.peanutOil === '油' && nut105.names.oliveOil === '橄榄油' && nut105.names.oil === '油' && nut105.names.salt === '盐' && nut105.names.none === null, JSON.stringify(nut105 && nut105.names));

const cacheRes = await ev(`(async()=>{ localStorage.removeItem('menu-off-cache-v1'); let calls=0; const orig=window.fetch; window.fetch=async (u,o)=>{ if(String(u).includes('openfoodfacts.org/cgi/search.pl')){ calls++; return new Response(JSON.stringify({products:[{code:'105',product_name:'缓存燕麦',nutriments:{'energy-kcal_100g':370}}]}), {status:200,headers:{'content-type':'application/json'}}); } return orig(u,o); }; try{ await window.nutritionSearch('缓存测试'); await window.nutritionSearch('缓存测试'); }finally{ window.fetch=orig; } return {calls, rows: document.querySelectorAll('#nutritionResults [data-nut-add]').length, cached: !!localStorage.getItem('menu-off-cache-v1')}; })()`);
ok('nutrition search caches OFF results and reuses them', cacheRes && cacheRes.calls === 1 && cacheRes.rows === 1 && cacheRes.cached === true, JSON.stringify(cacheRes));
await ev(`localStorage.removeItem('menu-off-cache-v1')`);

const autoWarn = await ev(`(()=>{ const st=document.querySelector('#syncStatus'); const old=st?st.textContent:''; const oldAuto=!!appCfg.syncAuto; if(st) st.textContent=''; appCfg.syncAuto=true; const p=document.querySelector('#webdavPass'); const oldPass=p?p.value:''; if(p) p.value=''; try{ if(window.mmSyncAutoUpload) window.mmSyncAutoUpload(); }catch(e){} const t=st?st.textContent:''; appCfg.syncAuto=oldAuto; if(p) p.value=oldPass; if(st) st.textContent=old; return t; })()`);
ok('auto upload warns when WebDAV password is missing', /WebDAV 密码尚未填写/.test(String(autoWarn||'')), String(autoWarn).slice(0,120));

const wallRes = await ev(`(()=>{ const old=state.wallImages; const arr=[]; for(let i=0;i<65;i++) arr.push('data:image/svg+xml;base64,'+btoa('P'+i)); state.wallImages=arr; renderImageWall(); const t=document.querySelector('#imageWallStatus')?.textContent||''; state.wallImages=old; renderImageWall(); return t; })()`);
const wallNums = (String(wallRes).match(/\d+/g) || []).map(Number);
ok('image wall status explains 60-item preview cap', /前 60 张/.test(String(wallRes)) && wallNums.length >= 3 && wallNums[0] > 60 && wallNums[0] === wallNums[wallNums.length-1], String(wallRes));

// ---------- v3.106: explore graph / two-level tags / cook wall / full cloud backup / scheduler ----------
const css106 = indexSrc.includes('.mini.on{') && indexSrc.includes('.tag-pick{') && indexSrc.includes('.tag-cell .tag-x{') && indexSrc.includes('.mini.danger{');
ok('v3.106 missing CSS states (.mini.on/.tag-pick/.tag-cell/.mini.danger) added', css106);
ok('v3.106 graph renderer no longer duplicated and uses canonical ingredients + bidirectional edges', (moduleSrc.match(/function renderGraphResult\s*\(/g) || []).length === 1 && /ING_CANON/.test(moduleSrc) && /toId/.test(moduleSrc) && /normIngName/.test(moduleSrc) && /graphQueryTerms/.test(moduleSrc) && !/function renderGraphResult\(list, title, d\)\{\s*const box=\$\('#graphResult'\); if\(!box\) return;/.test(moduleSrc.replace(/\s+/g,' ')));
ok('v3.106 graph bindings: dish select onchange + Enter key on ingredient input', /\$\('#graphDish'\)\.onchange = exploreGraph/.test(moduleSrc) && /addEventListener\('keydown', e=>\{ if\(e\.key === 'Enter'\)/.test(moduleSrc));
ok('v3.106 tag manager has selected highlight/toggle/delete handlers + legacy bare-tag compat', /tagHas\(/.test(moduleSrc) && /data-tag-toggle/.test(moduleSrc) && /data-tag-del-tag/.test(moduleSrc) && /data-tag-del-group/.test(moduleSrc) && /sel\.onchange = \(\)=>\{ renderTagManager\(\); \}/.test(moduleSrc));
ok('v3.106 cook wall: one-time filter binding, save-all guard/progress, exported dir updater', /window\.mmUpdateCookWallDir = updateCookWallDir/.test(moduleSrc) && /if\(btn && btn\.disabled\) return;/.test(moduleSrc) && /保存中 ' \+ \(i\+1\)/.test(moduleSrc) && /if\(added\)\{ cookWallFilter = 'upload'; \}/.test(moduleSrc) && /当前分类下没有图片/.test(moduleSrc));
ok('v3.106 index backup: root videos recognised, diet included, pdf pages, media restore + url normalization', /const m = u\.pathname\.match\(\/\\\/media\\\/\(\?:\(\?:images\|videos\|audio\|documents\)\\\/\)\?\(\[\^\/\?#\]\+\)\$\/\)/.test(indexSrc) && /diet: clone\(state\.diet \|\| \{ allergens:\[\], avoid:\[\] \}\)/.test(indexSrc) && /folder:'pdfbooks\//.test(indexSrc) && /async function restoreBackupMediaFiles\(/.test(indexSrc) && /function normalizeMediaStateUrls\(/.test(indexSrc) && /window\.__menuRestoreMediaFiles = restoreBackupMediaFiles/.test(indexSrc) && /try\{ normalizeMediaStateUrls\(null\); \}/.test(indexSrc) && /window\.__lastCloudSummary = data\.mediaSummary/.test(indexSrc));
ok('v3.106 java: restoreMediaFile allows pdfbooks/<id>, deleteVideo handles videos/ prefix, saveFile uses mimeFor', /pdfbooks\/\[A-Za-z0-9\._-\]\{1,64\}/.test(javaSrc) && /name\.startsWith\("videos\/"\)/.test(javaSrc) && /new File\(new File\(mediaDir, "videos"\), name\)/.test(javaSrc) && /isJson \? "application\/json" : mimeFor\(safe\)/.test(javaSrc));

const gRes = await ev(`(async()=>{
  const oldD=state.dishes, oldE=state.graphEdges, oldSel=document.querySelector('#graphDish')?.value;
  const out={};
  try{
    state.dishes=[
      {id:'gd1',name:'番茄炒蛋',cat:'家常',tags:['家常'],ingredients:['番茄','鸡蛋'],steps:['番茄切块 2 分钟','鸡蛋打散炒熟后合炒 3 分钟']},
      {id:'gd2',name:'酸辣土豆丝',cat:'家常',tags:['下饭'],ingredients:[{name:'马铃薯'},'醋'],steps:['土豆切丝 2 分钟','大火快炒 3 分钟']},
      {id:'gd3',name:'香菜牛肉',cat:'川菜',tags:['微辣'],ingredients:['香菜','牛肉'],steps:['牛肉切片炒熟 4 分钟']}
    ];
    state.graphEdges=[];
    openToolPanel('graphCard');
    const sel=document.querySelector('#graphDish');
    sel.value='gd2'; sel.dispatchEvent(new Event('change'));
    out.afterChangeVal=sel.value;
    out.relatedText=document.querySelector('#graphResult').textContent;
    const inp=document.querySelector('#graphIngredient');
    inp.value='西红柿'; document.querySelector('#graphSearch').click();
    out.syn=document.querySelector('#graphResult').textContent;
    out.synOpen=document.querySelectorAll('#graphResult [data-graph-open]').length;
    inp.value='番茄，鸡蛋'; inp.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    out.multi=document.querySelector('#graphResult').textContent;
    out.multiRows=document.querySelectorAll('#graphResult [data-graph-open]').length;
    inp.value='番茄 牛肉'; document.querySelector('#graphSearch').click();
    out.miss=document.querySelector('#graphResult').textContent;
    out.missRows=document.querySelectorAll('#graphResult [data-graph-open]').length;
    inp.value=''; document.querySelector('#graphSearch').click();
    out.empty=document.querySelector('#graphResult').textContent;
    sel.value='gd1'; sel.dispatchEvent(new Event('change'));
    document.querySelector('#graphAddRelation').click();
    document.querySelector('#graphRelTarget').value='香菜牛肉';
    document.querySelector('#graphRelSave').click();
    out.edge=state.graphEdges[0] ? {toId:state.graphEdges[0].toId} : null;
    sel.value='gd3'; sel.dispatchEvent(new Event('change'));
    out.reverse=document.querySelector('#graphResult').textContent;
    out.reverseOpen=document.querySelectorAll('#graphResult [data-graph-open]').length;
    const m=document.querySelector('#graphResult').textContent.match(/相关（([0-9]+) 道）/);
    out.reverseCount=m?Number(m[1]):-1;
  }catch(e){ out.err=String(e && e.stack || e); }
  finally{
    closeModal(); if(typeof window.closeToolPanel==='function') window.closeToolPanel();
    state.dishes=oldD; state.graphEdges=oldE;
    if(oldSel && document.querySelector('#graphDish')){ try{ document.querySelector('#graphDish').value=oldSel; }catch(e){} }
  }
  return out;
})()`);
ok('v3.106 graph: switching dish select keeps selection and refreshes relations', gRes && gRes.afterChangeVal === 'gd2' && /与「酸辣土豆丝」相关/.test(String(gRes.relatedText||'')) && /番茄炒蛋/.test(String(gRes.relatedText||'')), JSON.stringify({v:gRes&&gRes.afterChangeVal, err:gRes&&gRes.err}).slice(0,300));
ok('v3.106 graph: ingredient search understands synonyms (西红柿→番茄)', gRes && /含「西红柿」的菜品（1 道）/.test(String(gRes.syn||'')) && gRes.synOpen === 1 && /番茄炒蛋/.test(String(gRes.syn||'')), String(gRes&&gRes.syn).slice(0,120));
ok('v3.106 graph: multi-ingredient search via Enter requires all ingredients', gRes && gRes.multiRows === 1 && /番茄炒蛋/.test(String(gRes.multi||'')) && /含「番茄，鸡蛋」的菜品（1 道）/.test(String(gRes.multi||'')), String(gRes&&gRes.multi).slice(0,120));
ok('v3.106 graph: miss and empty searches show guidance instead of blank list', gRes && gRes.missRows === 0 && /没有含「番茄 牛肉」的菜品/.test(String(gRes.miss||'')) && /请输入食材名/.test(String(gRes.empty||'')), JSON.stringify({miss:String(gRes&&gRes.miss).slice(0,80),empty:String(gRes&&gRes.empty).slice(0,80)}));
ok('v3.106 graph: manual relation to an existing dish stores toId and appears bidirectionally', gRes && gRes.edge && gRes.edge.toId === 'gd3' && gRes.reverseCount === 1 && /番茄炒蛋/.test(String(gRes.reverse||'')) && gRes.reverseOpen >= 1, JSON.stringify({edge:gRes&&gRes.edge,count:gRes&&gRes.reverseCount,err:gRes&&gRes.err}).slice(0,300));

const tRes = await ev(`(async()=>{
  const oldD=state.dishes, oldG=state.tagGroups, oldSel=document.querySelector('#tagDish')?.value, oldConfirm=window.confirmDanger;
  const out={}; const wait=ms=>new Promise(r=>setTimeout(r,ms));
  try{
    state.dishes=[
      {id:'td1',name:'番茄炒蛋',cat:'家常',tags:['家常'],ingredients:['番茄','鸡蛋'],steps:['炒 2 分钟']},
      {id:'td2',name:'水煮肉片',cat:'川菜',tags:['口味/微辣'],ingredients:['牛肉'],steps:['煮 3 分钟']}
    ];
    state.tagGroups=[{id:'taste',name:'口味',tags:['清淡','微辣']},{id:'style',name:'风格',tags:['家常','下饭']}];
    openToolPanel('tagCard');
    const sel=document.querySelector('#tagDish');
    sel.value='td2'; sel.dispatchEvent(new Event('change'));
    out.selKept=document.querySelector('#tagDish').value;
    const btnOf=(key)=>Array.from(document.querySelectorAll('#tagGroupsBox [data-tag-toggle]')).find(b=>b.dataset.tagToggle===key);
    const mic=btnOf('口味/微辣');
    out.micOn=!!mic && mic.classList.contains('on') && mic.getAttribute('aria-pressed')==='true';
    sel.value='td1'; sel.dispatchEvent(new Event('change'));
    const home=btnOf('风格/家常');
    out.legacyOn=!!home && home.classList.contains('on');
    const qing=btnOf('口味/清淡'); qing.click();
    out.added=state.dishes.find(d=>d.id==='td1').tags.includes('口味/清淡');
    const qing2=btnOf('口味/清淡');
    out.rerenderOn=!!qing2 && qing2.classList.contains('on');
    qing2.click();
    out.removed=!state.dishes.find(d=>d.id==='td1').tags.includes('口味/清淡');
    window.confirmDanger=async()=>true;
    const delMic=document.querySelector('#tagGroupsBox [data-tag-del-tag="0|1"]'); delMic.click(); await wait(60);
    out.tagDeleted=state.tagGroups[0].tags.indexOf('微辣')<0;
    out.dishCleaned=!state.dishes.find(d=>d.id==='td2').tags.some(t=>t==='口味/微辣'||t==='微辣');
    const delGroup=document.querySelector('#tagGroupsBox [data-tag-del-group="1"]'); delGroup.click(); await wait(60);
    out.groupDeleted=state.tagGroups.length===1 && state.tagGroups[0].name==='口味';
    out.groupCleaned=!state.dishes.find(d=>d.id==='td1').tags.includes('家常') && !state.dishes.find(d=>d.id==='td1').tags.includes('风格/家常');
    document.querySelector('#tagGroupsBox [data-tag-add]').click();
    document.querySelector('#tagNewName').value='香辣';
    document.querySelector('#tagNewSave').click();
    out.tagAdded=state.tagGroups[0].tags.includes('香辣');
  }catch(e){ out.err=String(e && e.stack || e); }
  finally{
    window.confirmDanger=oldConfirm; closeModal(); if(typeof window.closeToolPanel==='function') window.closeToolPanel();
    state.dishes=oldD; state.tagGroups=oldG;
    if(oldSel && document.querySelector('#tagDish')){ try{ document.querySelector('#tagDish').value=oldSel; }catch(e){} }
  }
  return out;
})()`);
ok('v3.106 tags: switching dish keeps selection; keyed tag and legacy bare tag highlight as selected', tRes && tRes.selKept === 'td2' && tRes.micOn === true && tRes.legacyOn === true, JSON.stringify({sel:tRes&&tRes.selKept,mic:tRes&&tRes.micOn,legacy:tRes&&tRes.legacyOn,err:tRes&&tRes.err}).slice(0,300));
ok('v3.106 tags: toggle adds/removes and re-renders on state; delete tag/group cleans dishes; add tag works', tRes && tRes.added && tRes.rerenderOn && tRes.removed && tRes.tagDeleted && tRes.dishCleaned && tRes.groupDeleted && tRes.groupCleaned && tRes.tagAdded, JSON.stringify(tRes).slice(0,300));

const wRes = await ev(`(async()=>{
  const oldW=state.wallImages, oldD=state.dishes, oldDiary=state.diary, oldImgDir=nativeFolders.image, oldBridgeSave=window.AndroidBridge && window.AndroidBridge.saveFileEx, oldOnPick=window.onNativeFolderPicked;
  const out={}; const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  try{
    const png2='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    state.dishes=[]; state.diary=[]; state.wallImages=[];
    openToolPanel('cookWallCard');
    const upBtn=document.querySelector('#cookWallCard [data-cook-wall-filter="upload"]');
    out.emptyBefore=document.querySelector('#cookWallGrid').textContent;
    upBtn.click();
    out.filterOnEmpty=upBtn.classList.contains('on') && upBtn.getAttribute('aria-pressed')==='true';
    state.diary=[{id:'wd2',title:'日记成品',date:'2026-12-18',photos:['data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='],completed:true}];
    upBtn.click();
    out.emptyAfter=document.querySelector('#cookWallGrid').textContent;
    state.wallImages=[png,png2];
    const allBtn=document.querySelector('#cookWallCard [data-cook-wall-filter="all"]'); allBtn.click();
    out.gridCountAll=document.querySelectorAll('#cookWallGrid [data-cook-wall]').length;
    upBtn.click();
    out.gridCount=document.querySelectorAll('#cookWallGrid [data-cook-wall]').length;
    allBtn.click();
    out.filterOn=allBtn.classList.contains('on') && !upBtn.classList.contains('on');
    upBtn.click();
    window.onNativeFolderPicked('image','/sdcard/Pictures/CookWall');
    out.dirText=document.querySelector('#cookWallDirInfo').textContent;
    window.AndroidBridge.saveFileEx=(name,b64,type)=>{ window.__savedFiles=window.__savedFiles||[]; window.__savedFiles.push(name); };
    window.__savedFiles=[];
    document.querySelector('#cookWallSaveAll').click();
    for(let i=0;i<60 && (window.__savedFiles.length<2 || document.querySelector('#cookWallSaveAll').disabled); i++) await wait(50);
    await wait(80);
    const firstRun=(window.__savedFiles||[]).slice();
    document.querySelector('#cookWallSaveAll').click();
    for(let i=0;i<60 && (window.__savedFiles.length<4 || document.querySelector('#cookWallSaveAll').disabled); i++) await wait(50);
    await wait(80);
    out.firstRunCount=firstRun.length;
    out.saved=(window.__savedFiles||[]).slice();
    out.btnText=document.querySelector('#cookWallSaveAll').textContent;
    out.btnDisabled=document.querySelector('#cookWallSaveAll').disabled;
  }catch(e){ out.err=String(e && e.stack || e); }
  finally{
    if(window.AndroidBridge){ if(oldBridgeSave) window.AndroidBridge.saveFileEx=oldBridgeSave; else try{ delete window.AndroidBridge.saveFileEx; }catch(e){} }
    state.wallImages=oldW; state.dishes=oldD; state.diary=oldDiary;
    if(typeof window.closeToolPanel==='function') window.closeToolPanel();
    try{ if(oldImgDir===undefined) delete nativeFolders.image; else nativeFolders.image=oldImgDir; }catch(e){}
  }
  return out;
})()`);
ok('v3.106 wall: filter buttons work on an empty wall, highlight, and show distinct empty-state text', wRes && /还没有图片/.test(String(wRes.emptyBefore||'')) && wRes.filterOnEmpty === true && /当前分类下没有图片/.test(String(wRes.emptyAfter||'')) && wRes.gridCountAll === 3 && wRes.gridCount === 2 && wRes.filterOn === true, JSON.stringify({a:String(wRes&&wRes.emptyBefore).slice(0,30),b:String(wRes&&wRes.emptyAfter).slice(0,30),g:wRes&&wRes.gridCount,ga:wRes&&wRes.gridCountAll,fo:wRes&&wRes.filterOnEmpty,err:wRes&&wRes.err}).slice(0,400));
ok('v3.106 wall: folder picker callback refreshes cook wall dir label', wRes && /保存到：\/sdcard\/Pictures\/CookWall/.test(String(wRes.dirText||'')), String(wRes&&wRes.dirText));
const wSaved = (wRes && wRes.saved) || [];
ok('v3.106 wall: save-all guards double click and produces unique filenames across runs', wRes && wRes.firstRunCount === 2 && wSaved.length === 4 && new Set(wSaved).size === 4 && wRes.btnText === '全部保存' && wRes.btnDisabled === false, JSON.stringify({f:wRes&&wRes.firstRunCount,s:wSaved.length,u:new Set(wSaved).size,txt:wRes&&wRes.btnText,err:wRes&&wRes.err}).slice(0,300));

const sRes = await ev(`(async()=>{
  const oldS=state.cookingSession, oldD=state.dishes, oldDiary=state.diary;
  const out={}; const wait=ms=>new Promise(r=>setTimeout(r,ms));
  try{
    state.dishes=[
      {id:'sd1',name:'番茄炒蛋',cat:'家常',tags:[],ingredients:['番茄'],steps:['番茄切块 2 分钟']},
      {id:'sd2',name:'水煮肉片',cat:'川菜',tags:[],ingredients:['牛肉'],steps:['牛肉焯水 3 分钟']}
    ];
    state.cookingSession=null;
    window.mmSetScheduleDishes(['sd1','sd2']);
    out.info2=document.querySelector('#schedInfo')?.textContent||'';
    window.mmSetScheduleDishes(['sd1']);
    out.info1=document.querySelector('#schedInfo')?.textContent||'';
    window.mmSetScheduleDishes([]);
    out.info0=document.querySelector('#schedInfo')?.textContent||'';
    window.mmSetScheduleDishes(['sd1','sd2','gone-id']);
    out.pickCleaned=!document.querySelector('#schedDishPick [data-sched-dish="gone-id"]');
    document.querySelector('#schedGenerate').click();
    const btn=()=>document.querySelector('#schedStartPause');
    out.plannedStatus=state.cookingSession && state.cookingSession.status;
    out.plannedBtn=btn() && btn().textContent;
    out.plannedInfo=document.querySelector('#schedTimelineInfo')?.textContent||'';
    btn().click();
    out.runningStatus=state.cookingSession.status; out.runningBtn=btn().textContent;
    state.cookingSession.startAt=Date.now()-20000;
    btn().click(); // pause
    out.pausedStatus=state.cookingSession.status; out.pausedBtn=btn().textContent;
    out.pausedInfo=document.querySelector('#schedTimelineInfo')?.textContent||'';
    out.pausedRows=document.querySelectorAll('#schedTimeline .body-row').length;
    out.pausedHasPausedLabel=/已暂停|暂停 · 剩/.test(document.querySelector('#schedTimeline').textContent);
    // interception while an unfinished session exists
    const beforeId=state.cookingSession.id;
    out.oldInfo=document.querySelector('#schedInfo')?.textContent||'';
    window.mmBuildSchedule();
    out.blockedSame=state.cookingSession && state.cookingSession.id===beforeId;
    closeModal();
    // resume then let ticker finish
    window.mmOpenScheduler();
    document.querySelector('#schedStartPause').click();
    out.resumedStatus=state.cookingSession.status; out.resumedBtn=document.querySelector('#schedStartPause').textContent;
    state.cookingSession.startAt=Date.now()-(state.cookingSession.totalSeconds+2)*1000;
    for(let i=0;i<30 && state.cookingSession.status!=='done'; i++) await wait(100);
    out.doneStatus=state.cookingSession.status;
    out.doneBtn=document.querySelector('#schedStartPause')?.textContent||'';
    out.doneDisabled=document.querySelector('#schedStartPause')?.disabled;
    out.doneInfo=document.querySelector('#schedTimelineInfo')?.textContent||'';
    out.doneRowsDone=/完成/.test(document.querySelector('#schedTimeline')?.textContent||'');
  }catch(e){ out.err=String(e && e.stack || e); }
  finally{
    closeModal(); state.cookingSession=oldS; state.dishes=oldD; state.diary=oldDiary;
    if(typeof window.mmSetScheduleDishes==='function') window.mmSetScheduleDishes([]);
  }
  return out;
})()`);
ok('v3.106 scheduler: picker hint text, stale ids cleaned, unfinished session blocks overwrite', sRes && /已选 2 道菜，可点「生成调度」/.test(String(sRes.info2||'')) && /已选 1 道菜（至少再选 1 道）/.test(String(sRes.info1||'')) && /未选择菜品（请选择 2–8 道菜）/.test(String(sRes.info0||'')) && sRes.pickCleaned === true && sRes.blockedSame === true, JSON.stringify({i2:sRes&&sRes.info2,i1:sRes&&sRes.info1,i0:sRes&&sRes.info0,clean:sRes&&sRes.pickCleaned,block:sRes&&sRes.blockedSame,err:sRes&&sRes.err}).slice(0,300));
ok('v3.106 scheduler: planned→running→paused keeps elapsed progress and syncs button label', sRes && sRes.plannedStatus === 'planned' && sRes.plannedBtn === '开始' && sRes.runningStatus === 'running' && sRes.runningBtn === '暂停' && sRes.pausedStatus === 'paused' && sRes.pausedBtn === '继续' && /已暂停 · 已进行 0:2\d/.test(String(sRes.pausedInfo||'')) && sRes.pausedHasPausedLabel === true && sRes.resumedStatus === 'running' && sRes.resumedBtn === '暂停', JSON.stringify({pb:sRes&&sRes.plannedBtn,rb:sRes&&sRes.runningBtn,pb2:sRes&&sRes.pausedBtn,pi:sRes&&sRes.pausedInfo,err:sRes&&sRes.err}).slice(0,300));
ok('v3.106 scheduler: completion shows 完成 rows, 已完成 disabled button and done summary', sRes && sRes.doneStatus === 'done' && sRes.doneBtn === '已完成' && sRes.doneDisabled === true && /已完成（总时长/.test(String(sRes.doneInfo||'')) && sRes.doneRowsDone === true, JSON.stringify({s:sRes&&sRes.doneStatus,b:sRes&&sRes.doneBtn,d:sRes&&sRes.doneDisabled,err:sRes&&sRes.err}).slice(0,300));

const bRes = await ev(`(async()=>{
  const oldD=state.dishes, oldDiary=state.diary, oldW=state.wallImages, oldTrash=state.trash, oldBooks=state.books, oldDiet=state.diet, oldFetch=window.fetch, oldRB=window.AndroidBridge && window.AndroidBridge.restoreMediaFile;
  const out={};
  try{
    const vUrl=location.origin+'/media/v_test_123.mp4';
    const iUrl=location.origin+'/media/images/img_v106.jpg';
    state.dishes=[{id:'bd1',name:'视频菜',cat:'家常',tags:[],ingredients:['番茄'],steps:['炒 2 分钟'],images:[iUrl],video:{url:vUrl}}];
    state.diary=[{id:'dy1',title:'带照片日记',photos:[iUrl]}];
    state.wallImages=[]; 
    state.trash=[{id:'tr1',type:'diary',deletedAt:1,data:{photos:[iUrl],video:{url:location.origin+'/media/v_trash_9.mp4'}}}];
    state.books=[{id:'b-pdf',kind:'pdf-images',pdfId:'pdf1',name:'测试/书',pageCount:2,pageBase:'/media/pdfbooks/pdf1/page_'},{id:'b-txt',name:'文字书',format:'txt'}];
    state.diet={allergens:['花生'],avoid:['香菜']};
    window.fetch=async (u,o)=>{
      const s=String(u);
      if(s.indexOf('/media/v_test_123.mp4')>=0) return new Response(new Uint8Array(2048),{status:200,headers:{'content-type':'video/mp4'}});
      if(s.indexOf('/media/v_trash_9.mp4')>=0) return new Response(new Uint8Array(128),{status:200,headers:{'content-type':'video/mp4'}});
      if(s.indexOf('/media/pdfbooks/pdf1/')>=0) return new Response(new Uint8Array(256),{status:200,headers:{'content-type':'image/jpeg'}});
      if(s.indexOf('/media/images/img_v106.jpg')>=0) return new Response(new Uint8Array(64),{status:200,headers:{'content-type':'image/jpeg'}});
      return oldFetch(u,o);
    };
    const raw=await window.makeCloudBackupJson();
    const data=JSON.parse(raw);
    const mf=data.mediaFiles||[];
    const vid=mf.find(x=>x.name==='v_test_123.mp4');
    const trashVid=mf.find(x=>x.name==='v_trash_9.mp4');
    const pdfPage=mf.find(x=>x.folder==='pdfbooks/pdf1' && x.name==='page_0001.jpg');
    const pdfPage2=mf.find(x=>x.name==='page_0002.jpg');
    out.summary=data.mediaSummary;
    out.hasVideo=!!vid && vid.type==='video';
    out.hasTrashVideo=!!trashVid;
    out.hasPdf1=!!pdfPage && !!pdfPage2 && pdfPage.type==='image';
    out.manifestFolder=!!((((data.manifest||{}).files)||[]).find(x=>x.originalName==='page_0001.jpg')||{}).folder;
    out.booksKeepPdf=(data.books||[]).length===2 && !(data.booksContent||[]).some(x=>x.id==='b-pdf');
    out.diet=data.diet && Array.isArray(data.diet.allergens) && data.diet.allergens[0]==='花生';
    // restore path
    window.__restoreMedia=[]; window.__restorePdf=[];
    window.AndroidBridge.restoreMediaFile=(folder,name,b64)=>{ window.__restoreMedia.push(folder+'/'+name); return true; };
    const info=await window.__menuRestoreMediaFiles(mf);
    out.restored=info.restored; out.failed=info.failed;
    out.videoNames=info.videoNames;
    out.restoreCalls=window.__restoreMedia.slice();
    out.vidPath=(window.__restoreMedia||[]).indexOf('videos/v_test_123.mp4')>=0;
    out.pdfPath=(window.__restoreMedia||[]).indexOf('pdfbooks/pdf1/page_0001.jpg')>=0;
    // url normalization after restore: old port + root video → current origin + videos/
    state.dishes=[{id:'n1',name:'x',images:['http://127.0.0.1:9999/media/images/img_v106.jpg'],video:{url:'http://127.0.0.1:9999/media/v_test_123.mp4'},tags:[]}];
    state.diary=[{id:'d1',photos:['http://127.0.0.1:9999/media/images/img_v106.jpg'],tags:[]}];
    window.__menuNormalizeMediaUrls(new Set(info.videoNames));
    out.normImg=state.dishes[0].images[0];
    out.normVid=state.dishes[0].video.url;
    out.normDiary=state.diary[0].photos[0];
  }catch(e){ out.err=String(e && e.stack || e); }
  finally{
    window.fetch=oldFetch; state.dishes=oldD; state.diary=oldDiary; state.wallImages=oldW; state.trash=oldTrash; state.books=oldBooks; state.diet=oldDiet;
    if(window.AndroidBridge){ if(oldRB) window.AndroidBridge.restoreMediaFile=oldRB; else try{ delete window.AndroidBridge.restoreMediaFile; }catch(e){} }
  }
  return out;
})()`);
const summ = bRes && bRes.summary || {};
ok('v3.106 backup: root-layout videos + trash videos + pdf pages are packed, summary shows videos with no skips', bRes && bRes.hasVideo && bRes.hasTrashVideo && bRes.hasPdf1 && bRes.manifestFolder === true && summ.byType && summ.byType.video === 2 && summ.skipped === 0 && summ.included >= 5, JSON.stringify({vid:bRes&&bRes.hasVideo,tv:bRes&&bRes.hasTrashVideo,pdf:bRes&&bRes.hasPdf1,folder:bRes&&bRes.manifestFolder,sum:summ,err:bRes&&bRes.err}).slice(0,400));
ok('v3.106 backup: pdf-images books kept, booksContent skips pdf, diet included', bRes && bRes.booksKeepPdf === true && bRes.diet === true, JSON.stringify({books:bRes&&bRes.booksKeepPdf,diet:bRes&&bRes.diet}).slice(0,200));
ok('v3.106 restore: media written to videos/ and pdfbooks/<id>/ folders; videoNames tracked', bRes && bRes.failed === 0 && bRes.restored >= 5 && bRes.vidPath === true && bRes.pdfPath === true && (bRes.videoNames||[]).indexOf('v_test_123.mp4') >= 0, JSON.stringify({r:bRes&&bRes.restored,f:bRes&&bRes.failed,vp:bRes&&bRes.vidPath,pp:bRes&&bRes.pdfPath,vn:bRes&&bRes.videoNames,err:bRes&&bRes.err}).slice(0,400));
ok('v3.106 restore: url normalization rewrites old port/origin and maps restored root videos into videos/', bRes && bRes.normImg === base.replace(/\/$/, '') + '/media/images/img_v106.jpg' && bRes.normVid === base.replace(/\/$/, '') + '/media/videos/v_test_123.mp4' && bRes.normDiary === base.replace(/\/$/, '') + '/media/images/img_v106.jpg', JSON.stringify({img:bRes&&bRes.normImg,vid:bRes&&bRes.normVid,diary:bRes&&bRes.normDiary}).slice(0,300));
ok('v3.106 sync merge restores media files and re-normalizes media urls', /__menuRestoreMediaFiles/.test(moduleSrc) && /__menuNormalizeMediaUrls/.test(moduleSrc) && /'wallImages','cookHistory'/.test(moduleSrc) && /putBookContent/.test(moduleSrc));

ok('no runtime exceptions', errors.filter(e => !/mojo|net::ERR/i.test(e)).length === 0, errors.join(' | ').slice(0, 500));
const report = { startedAt: new Date().toISOString(), results, errors };
fs.writeFileSync(path.join(__dirname, 'artifacts', 'bugfix-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
const failed = results.filter(r => !r.pass);
process.exitCode = failed.length ? 1 : 0;
ws.close();
