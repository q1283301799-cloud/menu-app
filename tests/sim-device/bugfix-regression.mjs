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

ok('no runtime exceptions', errors.filter(e => !/mojo|net::ERR/i.test(e)).length === 0, errors.join(' | ').slice(0, 500));
const report = { startedAt: new Date().toISOString(), results, errors };
fs.writeFileSync(path.join(__dirname, 'artifacts', 'bugfix-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
const failed = results.filter(r => !r.pass);
process.exitCode = failed.length ? 1 : 0;
ws.close();
