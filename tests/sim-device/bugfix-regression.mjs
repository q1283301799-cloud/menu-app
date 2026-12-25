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
const indexHtml = fs.readFileSync(path.join(repoRoot, 'android/app/assets/index.html'), 'utf8');
const indexSrc = indexHtml + '\n' + ['core-utils.js', 'app-core.js', 'settings-theme.js', 'dish-crud.js', 'stats-plan.js', 'book-module.js', 'diagnostics.js', 'storage-overview.js', 'i18n-core.js', 'state-migration.js', 'backup-domain.js'].map(f => fs.readFileSync(path.join(repoRoot, 'android/app/assets/js', f), 'utf8')).join('\n') + '\n' + extGame;
ok('BUG-001 external game advances after perfect/burn', /p\.timer\s*-=\s*dt/.test(extGame) && /newPotato\(bonus\)/.test(extGame) && /p\.state === 'perfect' \|\| p\.state === 'burnt'/.test(extGame));
ok('BUG-007 game uses pointer capture and cancel handling', /setPointerCapture/.test(indexSrc) && /lostpointercapture/.test(indexSrc) && /pointercancel/.test(indexSrc));
const javaSrc = ['MainActivity.java','NativeMediaRestore.java','WebDavClient.java','BaiduNetdiskClient.java'].map(f=>fs.readFileSync(path.join(repoRoot,'android/app/src/com/dsh/menu',f),'utf8')).join('\n');
ok('cross-device restore: public tree picker + categorized writer', /ACTION_OPEN_DOCUMENT_TREE/.test(javaSrc) && /saveRestoreFile/.test(javaSrc) && /writeToRestoreTree/.test(javaSrc) && /restoreMediaFile/.test(javaSrc));
const localServerSrc = fs.readFileSync(path.join(repoRoot, 'android/app/src/com/dsh/menu/LocalServer.java'), 'utf8');
const apiSrc = fs.readFileSync(path.join(repoRoot, 'android/app/assets/js/api-center.js'), 'utf8');
const moduleSrc = fs.readFileSync(path.join(repoRoot, 'android/app/assets/js/menu-modules.js'), 'utf8') + '\n' + fs.readFileSync(path.join(repoRoot, 'android/app/assets/js/menu-lan.js'), 'utf8');
const featureSrc = ['diary-module.js', 'wall-module.js', 'media-service.js'].map(f => fs.readFileSync(path.join(repoRoot, 'android/app/assets/js', f), 'utf8')).join('\n');
ok('v3.104 update download cleanup + 2MB cap + resume install', /pendingUpdateInstall/.test(javaSrc) && /onResume\(\)/.test(javaSrc) && /更新信息响应过大/.test(javaSrc) && /fos = null/.test(javaSrc) && /out\.delete\(\)/.test(javaSrc));
ok('v3.104 LocalServer retry and plus-safe decoding', /for \(int attempt = 0; attempt < 5/.test(localServerSrc) && /path\.replace\("\+", "%2B"\)/.test(localServerSrc) && /(端口被占用|固定端口 18765 被占用)/.test(javaSrc));
ok('v3.104 remaining API gates and waiter queue', /apiEnabled\('webdav'\)/.test(indexSrc) && /apiEnabled\('p2p'\)/.test(indexSrc) && /apiEnabled\('lan'\)/.test(moduleSrc) && /externalWaiters\.get\(url\)\.push\(handler\)/.test(apiSrc) && /usedMode \|\| 'direct'/.test(indexSrc) && /已是最新 v/.test(indexSrc));
ok('update flow enforces SHA-256 and signature verification', /asset\.digest/.test(indexSrc) && /SHA-256/.test(indexSrc) && /downloadUpdate\(url, asset\.name \|\| 'menu-update\.apk', expectedSha\)/.test(indexSrc) && /verifyUpdateApkSignature/.test(javaSrc) && /SHA-256 校验失败/.test(javaSrc));
ok('API center + nutrition are wired', /id="settingsApiPane"/.test(indexSrc) && /api-center\.js/.test(indexSrc) && /id="nutritionCard"/.test(indexSrc) && /apiEnabled/.test(moduleSrc));
ok('cross-device restore UI + honest Baidu status', /restoreTreePick/.test(indexSrc) && /restorePublicCopy/.test(indexSrc) && /未接入/.test(indexSrc) && /不会伪造百度网盘授权/.test(moduleSrc));

ok('app boots', await ev(`typeof runPropertyTests === 'function' && !!document.querySelector('.seg')`));

// v3.113: diary/wall fields are restored; trash/version-history fields must still be dropped during state migration.
const legacyMig = await ev(`(()=>{ try{ const n=migrateAndValidate({ dishes:[{id:'keep',name:'保留菜',ingredients:[],steps:[],images:[]}], diary:[{id:'oldd',title:'旧日记'}], wallImages:['data:image/png;base64,AA=='], trash:[{id:'td',type:'diary',deletedAt:1,data:{title:'旧'}},{id:'tx',type:'dish',deletedAt:2,data:{id:'trd',name:'回收菜'}}], dishVersions:{keep:[{at:1,data:{name:'旧版本'}}]} }); return { hasDiary:'diary' in n, diaryLen:(n.diary||[]).length, hasWall:'wallImages' in n, wallLen:(n.wallImages||[]).length, wallObject:!!(n.wallImages&&n.wallImages[0]&&n.wallImages[0].url), hasTrash:'trash' in n, hasVersions:'dishVersions' in n, dishes:(n.dishes||[]).length, keys:Object.keys(n) }; }catch(e){ return {err:String(e&&e.stack||e)}; } })()`);
ok('v3.113 diary/wall kept on load; trash/version fields dropped', legacyMig && legacyMig.hasDiary && legacyMig.diaryLen === 1 && legacyMig.hasWall && legacyMig.wallLen === 1 && legacyMig.wallObject && !legacyMig.hasTrash && !legacyMig.hasVersions && legacyMig.dishes===1, JSON.stringify(legacyMig).slice(0,300));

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
await ev(`!!document.querySelector('#webdavPass')`);
await ev(`if(!document.querySelector('#webdavPass')){ /* keep going; fields may not exist until settings data loaded */ }`);
await ev(`(()=>{const set=(id,v)=>{const e=document.querySelector(id); if(e)e.value=v;}; set('#webdavUrl','https://example.invalid/dav/'); set('#webdavUser','u'); set('#webdavPass','123456'); return true})()`);
const syncRes = await ev(`(async()=>{ if(typeof window.mmSyncUpload!=='function') return {error:'no hook'}; const a=window.mmSyncUpload(); const b=await window.mmSyncUpload(); const c=await a; await new Promise(r=>setTimeout(r,100)); return {second:b, first:c, uploadingAfter: window.mmGetSyncUploading ? window.mmGetSyncUploading() : 'n/a'}; })()`);
ok('BUG-005 upload mutex blocks concurrent upload', syncRes && syncRes.second && syncRes.second.busy === true && syncRes.first && syncRes.first.ok === true && syncRes.uploadingAfter === false, JSON.stringify(syncRes));
await ev(`try{closeSettings()}catch(e){}`); await sleep(150);

// v3.113: diary/wall photo bridge and JS helpers are restored (native + JS).
const photoRestored = await ev(`({ jsDiaryPhoto: typeof window.mmDiaryPhoto, jsWallPhoto: typeof window.mmWallPhoto, jsOpenDiary: typeof window.mmOpenDiary, renderDiary: typeof window.mmRenderDiary, renderWall: typeof window.mmRenderWall, createDraft: typeof window.mmCreateDiaryDraft })`);
ok('v3.113 diary/wall photo and diary page helpers restored in JS + native', photoRestored && photoRestored.jsDiaryPhoto === 'function' && photoRestored.jsWallPhoto === 'function' && photoRestored.jsOpenDiary === 'function' && photoRestored.renderDiary === 'function' && photoRestored.renderWall === 'function' && photoRestored.createDraft === 'function' && /saveWallPhoto/.test(javaSrc) && /saveDiaryPhoto/.test(javaSrc), JSON.stringify(photoRestored));

// BUG-009: local photo files are packed into full backup (mock fetch for one local image).
const backupRes = await ev(`(async()=>{ const origFetch=window.fetch; const oldDishes=state.dishes; window.fetch=async (u,o)=>{ if(String(u).includes('/media/images/reg-test.jpg')) return new Response(new Uint8Array([1,2,3,4,5]), {status:200, headers:{'content-type':'image/jpeg'}}); return origFetch(u,o); }; state.dishes=[{id:'reg-photo-dish',name:'回归菜品',cat:'家常',tags:[],ingredients:[],steps:[],images:['http://127.0.0.1:18766/media/images/reg-test.jpg']}]; try{ const d=await buildFullBackupData(); return {scope:d.scope, photos:d.photoFiles&&d.photoFiles.length, media:d.mediaFiles&&d.mediaFiles.length, name:d.photoFiles&&d.photoFiles[0]&&d.photoFiles[0].name, included:d.photoSummary&&d.photoSummary.included, manifest:d.manifest&&d.manifest.files&&d.manifest.files.length, fileId:d.manifest&&d.manifest.files&&d.manifest.files[0]&&d.manifest.files[0].fileId, sha:d.manifest&&d.manifest.files&&d.manifest.files[0]&&d.manifest.files[0].sha256, rel:d.manifest&&d.manifest.files&&d.manifest.files[0]&&d.manifest.files[0].relativePath}; } finally { window.fetch=origFetch; state.dishes=oldDishes; } })()`);
ok('BUG-009 full backup packs local dish photo files', backupRes && backupRes.photos === 1 && backupRes.name === 'reg-test.jpg' && backupRes.included === 1 && String(backupRes.scope).includes('photos'), JSON.stringify(backupRes));
ok('backup manifest has stable file identity/hash/path', backupRes && backupRes.manifest === 1 && backupRes.media === 1 && /^file_/.test(String(backupRes.fileId)) && String(backupRes.sha).length === 64 && backupRes.rel === '图片/菜品/reg-test.jpg', JSON.stringify(backupRes));

// Removed features: recipe explorer & two-level tag tool must be gone from DOM/state.
const removedUi = await ev(`(()=>{ const nav=document.querySelector('[data-view="lib"]'); if(nav) nav.click(); return { graphCard:!!document.querySelector('#graphCard'), tagCard:!!document.querySelector('#tagCard'), graphBtn:!!document.querySelector('.view-subnav [data-panel="graphCard"]'), tagBtn:!!document.querySelector('.view-subnav [data-panel="tagCard"]'), explore:!!document.querySelector('#graphExplore'), graphDish:!!document.querySelector('#graphDish'), tagBox:!!document.querySelector('#tagGroupsBox'), tagDish:!!document.querySelector('#tagDish'), openToolPanel: typeof window.openToolPanel==='function', stateFields: ('graphEdges' in state) || ('tagGroups' in state), libSubnav: !!document.querySelector('#v-lib .view-subnav'), libSubnavPanels: Array.from(document.querySelectorAll('#v-lib .view-subnav [data-panel]')).map(b=>b.dataset.panel || '') }; })()`);
ok('v3.107 recipe explorer removed from UI/state', removedUi && !removedUi.graphCard && !removedUi.graphBtn && !removedUi.explore && !removedUi.graphDish && !removedUi.stateFields, JSON.stringify(removedUi));
ok('v3.107 two-level tag tool removed from UI/state', removedUi && !removedUi.tagCard && !removedUi.tagBtn && !removedUi.tagBox && !removedUi.tagDish && !removedUi.stateFields, JSON.stringify(removedUi));
// v3.157：菜品页新增「菜品 / 饮品库」子选项导航；只允许这两个入口，已移除的图谱/标签子面板不得回归。
ok('v3.107 remaining secondary panel opener & lib view intact', removedUi && removedUi.openToolPanel && removedUi.libSubnav && Array.isArray(removedUi.libSubnavPanels) && removedUi.libSubnavPanels.length === 2 && removedUi.libSubnavPanels[0] === '' && removedUi.libSubnavPanels[1] === 'drinkLibraryCard', JSON.stringify(removedUi));

// v3.108: unified appearance image wall keeps dish images + background only; cook wall/diary gone.
const wallTypes = await ev(`(()=>{ const oldD=state.dishes, oldBg=appCfg.bg; try{ state.dishes=[{id:'wd1',name:'测试菜',images:['data:image/svg+xml;base64,BB==']}]; appCfg.bg={image:'data:image/svg+xml;base64,DD=='}; if(window.renderAll) window.renderAll(); try{renderImageWall();}catch(e){} const items=(typeof collectWallImages==='function'?collectWallImages():[]); return {types:items.map(x=>x.type), names:items.map(x=>x.name), html:(document.querySelector('#imageWall')||{}).innerHTML||'', status:(document.querySelector('#imageWallStatus')||{}).textContent||'', hasCookCollect: typeof window.mmCollectCookWall, hasCookDir: typeof window.mmUpdateCookWallDir}; } finally { state.dishes=oldD; appCfg.bg=oldBg; try{renderImageWall();}catch(e){} } })()`);
ok('v3.108 image wall only aggregates dish images + background', wallTypes && wallTypes.types.length===2 && wallTypes.types.includes('dish') && wallTypes.types.includes('bg') && !wallTypes.types.includes('upload') && !wallTypes.types.includes('diary') && /共 2 张图片/.test(wallTypes.status) && wallTypes.hasCookCollect==='undefined' && wallTypes.hasCookDir==='undefined', JSON.stringify({types:wallTypes&&wallTypes.types,status:wallTypes&&wallTypes.status,cc:wallTypes&&wallTypes.hasCookCollect,cd:wallTypes&&wallTypes.hasCookDir}).slice(0,300));

const restoredDom113 = await ev(`({ diaryPage:!!document.querySelector('#v-diary'), diaryTab:!!document.querySelector('[data-view="diary"]'), diaryNew:!!document.querySelector('#diaryNew'), diaryList:!!document.querySelector('#diaryList'), wallPage:!!document.querySelector('#v-wall'), wallTab:!!document.querySelector('[data-view="wall"]'), wallUpload:!!document.querySelector('#wallUploadBtn'), wallGrid:!!document.querySelector('#wallGrid'), wallPickDir:!!document.querySelector('#wallPickDir') })`);
ok('v3.113 diary and achievement wall entry points present in DOM', restoredDom113 && restoredDom113.diaryPage && restoredDom113.diaryTab && restoredDom113.diaryNew && restoredDom113.diaryList && restoredDom113.wallPage && restoredDom113.wallTab && restoredDom113.wallUpload && restoredDom113.wallGrid && restoredDom113.wallPickDir, JSON.stringify(restoredDom113));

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

const wallRes = await ev(`(()=>{ const oldD=state.dishes, oldBg=appCfg.bg; const arr=[]; for(let i=0;i<65;i++) arr.push('data:image/svg+xml;base64,'+btoa('P'+i)); state.dishes=[{id:'cap',name:'多图菜',images:arr}]; appCfg.bg={image:''}; renderImageWall(); const t=document.querySelector('#imageWallStatus')?.textContent||''; state.dishes=oldD; appCfg.bg=oldBg; renderImageWall(); return t; })()`);
const wallNums = (String(wallRes).match(/\d+/g) || []).map(Number);
ok('image wall status explains 60-item preview cap', /前 60 张/.test(String(wallRes)) && wallNums.length >= 3 && wallNums[0] > 60 && wallNums[0] === wallNums[wallNums.length-1], String(wallRes));

// ---------- v3.106/v3.107: cook wall / full cloud backup / scheduler; v3.107 removes explore graph & tag tool ----------
const cssAll = indexSrc + '\n' + fs.readFileSync(path.join(repoRoot, 'android/app/assets/css/app.css'), 'utf8');
const css107 = cssAll.includes('.mini.on{') && cssAll.includes('.tag-pick{') && cssAll.includes('.mini.danger{') && !cssAll.includes('.tag-cell .tag-x{');
ok('v3.107 removed tag-tool-only CSS but kept shared control states', css107);
ok('v3.107 removed recipe explorer and tag manager logic from module', !/renderGraphResult|exploreGraph|renderTagManager|tagHas\(|data-tag-toggle|graphDish|tagDish|graphEdges|tagGroups/.test(moduleSrc));
ok('v3.107 removed recipe explorer and tag manager markup and sync fields', !/id="graphCard"|id="tagCard"|id="graphGroupsBox"|id="tagGroupsBox"|id="graphExplore"|id="tagAddGroup"|graphEdges|tagGroups/.test(indexSrc));
ok('v3.113 diary and achievement wall logic restored in split modules', /renderDiaryPage|openDiaryEditor|createDiaryDraft|saveDiaryPhotoData|saveWallPhotoData|renderAchievementWall/.test(featureSrc) && /MenuDiary\.renderDiaryPage/.test(moduleSrc) && /MenuWall\.renderAchievementWall/.test(moduleSrc));
ok('v3.113 diary/achievement-wall markup present in index', /id="v-diary"|id="diaryNew"|id="diaryList"|id="v-wall"|id="wallUploadBtn"|id="wallGrid"|id="wallFile"/.test(indexSrc));
ok('v3.113 native + desktop wall/diary photo methods present', /saveWallPhoto|saveDiaryPhoto/.test(javaSrc) && /save-diary-photo|save-wall-photo/.test(['main.js','ipc.js','backup.js','media.js'].map(f=>fs.readFileSync(path.join(repoRoot, 'desktop', f), 'utf8')).join('\n')) && /saveDiaryPhoto|saveWallPhoto/.test(fs.readFileSync(path.join(repoRoot, 'desktop/preload.js'), 'utf8')));
ok('v3.106 index backup: root videos recognised, diet included, pdf pages, media restore + url normalization', /const m = u\.pathname\.match\(\/\\\/media\\\/\(\?:\(\?:images\|videos\|audio\|documents\)\\\/\)\?\(\[\^\/\?#\]\+\)\$\/\)/.test(indexSrc) && /diet: clone\(state\.diet \|\| \{ allergens:\[\], avoid:\[\] \}\)/.test(indexSrc) && /folder:'pdfbooks\//.test(indexSrc) && /async function restoreBackupMediaFiles\(/.test(indexSrc) && /function normalizeMediaStateUrls\(/.test(indexSrc) && /window\.__menuRestoreMediaFiles = restoreBackupMediaFiles/.test(indexSrc) && /try\{ normalizeMediaStateUrls\(null\); \}/.test(indexSrc) && /window\.__lastCloudSummary = data\.mediaSummary/.test(indexSrc));
ok('v3.106 java: restoreMediaFile allows pdfbooks/<id>, deleteVideo handles videos/ prefix, saveFile uses mimeFor', /pdfbooks\/\[A-Za-z0-9\._-\]\{1,64\}/.test(javaSrc) && /name\.startsWith\("videos\/"\)/.test(javaSrc) && /new File\(new File\(mediaDir, "videos"\), name\)/.test(javaSrc) && /isJson \? "application\/json" : mimeFor\(safe\)/.test(javaSrc));

const basicTagRes = await ev(`(()=>{ const old=state.dishes; const out={}; try{ state.dishes=[{id:'keep-tag',name:'基础标签菜',cat:'家常',tags:['家常','快手'],ingredients:[{name:'番茄',amount:'1',unit:'个'}],steps:['炒 2 分钟']}]; renderDishes(); const html=document.querySelector('#dishGrid')?document.querySelector('#dishGrid').innerHTML:''; out.shows=html.includes('基础标签菜'); out.tags=Array.isArray(state.dishes[0].tags)&&state.dishes[0].tags.join(',')==='家常,快手'; }catch(e){ out.err=String(e&&e.stack||e); } finally{ state.dishes=old; renderDishes(); } return out; })()`);
ok('v3.107 basic dish tags (non-hierarchical) remain intact', basicTagRes && basicTagRes.shows && basicTagRes.tags, JSON.stringify(basicTagRes));

const wRes = await ev(`(async()=>{
  const oldD=state.dishes, oldBg=appCfg.bg, oldSave=window.AndroidBridge && window.AndroidBridge.saveFileEx;
  const out={};
  try{
    const png1='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const png2='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    state.dishes=[{id:'wall-dish',name:'图片墙菜',images:[png1]}];
    appCfg.bg={image:png2};
    renderImageWall();
    const items=collectWallImages();
    out.count=items.length;
    out.types=items.map(x=>x.type);
    out.tiles=document.querySelectorAll('#imageWall [data-wall-index]').length;
    out.status=document.querySelector('#imageWallStatus')?.textContent||'';
    out.cookWallExists=!!document.querySelector('#cookWallCard');
    if(typeof window.openToolPanel==='function') window.openToolPanel('cookWallCard');
    out.cookPanelOpened=!!(document.querySelector('#toolPanelOverlay') && !document.querySelector('#toolPanelOverlay').hidden);
    window.__savedWall=[];
    window.AndroidBridge.saveFileEx=(name,b64,kind)=>{ window.__savedWall.push({name,kind}); };
    out.saved=await saveWallImage(items[0], true);
    out.savedFiles=window.__savedWall.slice();
  }catch(e){ out.err=String(e && e.stack || e); }
  finally{
    if(window.AndroidBridge){ if(oldSave) window.AndroidBridge.saveFileEx=oldSave; else try{ delete window.AndroidBridge.saveFileEx; }catch(e){} }
    state.dishes=oldD; appCfg.bg=oldBg;
    try{ renderImageWall(); }catch(e){}
    try{ if(typeof window.closeToolPanel==='function') window.closeToolPanel(); }catch(e){}
  }
  return out;
})()`);
ok('v3.108 appearance image wall previews and saves dish+bg images', wRes && wRes.count === 2 && (wRes.types||[]).join(',') === 'dish,bg' && wRes.tiles === 2 && /共 2 张图片/.test(String(wRes.status||'')) && wRes.saved === true && (wRes.savedFiles||[]).length === 1 && wRes.savedFiles[0].kind === 'image' && wRes.cookWallExists === false && !wRes.err, JSON.stringify(wRes).slice(0,400));

const sRes = await ev(`(async()=>{
  const oldS=state.cookingSession, oldD=state.dishes, oldH=state.cookHistory, oldDiary=state.diary;
  const out={}; const wait=ms=>new Promise(r=>setTimeout(r,ms));
  try{
    state.cookHistory=[]; if(!Array.isArray(state.diary)) state.diary=[]; state.diary=[];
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
    out.historyAfter=(state.cookHistory||[]).length;
    out.historyNames=(state.cookHistory||[]).map(x=>x.dishName);
    out.cookCounts=state.dishes.map(d=>Number(d.cookCount)||0);
    out.hasDiaryState=('diary' in state);
    out.createDiaryType=typeof window.mmCreateDiaryDraft;
    out.diaryAfter=(state.diary||[]).length;
    out.diaryDrafts=(state.diary||[]).filter(x=>x && x.draft).length;
    out.diaryDishes=(state.diary||[]).map(x=>x && x.dishName);
  }catch(e){ out.err=String(e && e.stack || e); }
  finally{
    closeModal(); state.cookingSession=oldS; state.dishes=oldD; state.cookHistory=oldH; state.diary=oldDiary;
    if(typeof window.mmSetScheduleDishes==='function') window.mmSetScheduleDishes([]);
  }
  return out;
})()`);
ok('v3.106 scheduler: picker hint text, stale ids cleaned, unfinished session blocks overwrite', sRes && /已选 2 道菜，可点「生成调度」/.test(String(sRes.info2||'')) && /已选 1 道菜（至少再选 1 道）/.test(String(sRes.info1||'')) && /未选择菜品（请选择 2–8 道菜）/.test(String(sRes.info0||'')) && sRes.pickCleaned === true && sRes.blockedSame === true, JSON.stringify({i2:sRes&&sRes.info2,i1:sRes&&sRes.info1,i0:sRes&&sRes.info0,clean:sRes&&sRes.pickCleaned,block:sRes&&sRes.blockedSame,err:sRes&&sRes.err}).slice(0,300));
ok('v3.106 scheduler: planned→running→paused keeps elapsed progress and syncs button label', sRes && sRes.plannedStatus === 'planned' && sRes.plannedBtn === '开始' && sRes.runningStatus === 'running' && sRes.runningBtn === '暂停' && sRes.pausedStatus === 'paused' && sRes.pausedBtn === '继续' && /已暂停 · 已进行 0:2\d/.test(String(sRes.pausedInfo||'')) && sRes.pausedHasPausedLabel === true && sRes.resumedStatus === 'running' && sRes.resumedBtn === '暂停', JSON.stringify({pb:sRes&&sRes.plannedBtn,rb:sRes&&sRes.runningBtn,pb2:sRes&&sRes.pausedBtn,pi:sRes&&sRes.pausedInfo,err:sRes&&sRes.err}).slice(0,300));
ok('v3.106 scheduler: completion shows 完成 rows, 已完成 disabled button and done summary', sRes && sRes.doneStatus === 'done' && sRes.doneBtn === '已完成' && sRes.doneDisabled === true && /已完成（总时长/.test(String(sRes.doneInfo||'')) && sRes.doneRowsDone === true, JSON.stringify({s:sRes&&sRes.doneStatus,b:sRes&&sRes.doneBtn,d:sRes&&sRes.doneDisabled,err:sRes&&sRes.err}).slice(0,300));
ok('v3.113 scheduler completion writes cook history and creates diary drafts', sRes && sRes.historyAfter === 2 && (sRes.historyNames||[]).join(',') === '番茄炒蛋,水煮肉片' && (sRes.cookCounts||[]).join(',') === '1,1' && sRes.hasDiaryState === true && sRes.createDiaryType === 'function' && sRes.diaryAfter === 2 && sRes.diaryDrafts === 2 && (sRes.diaryDishes||[]).join(',') === '番茄炒蛋,水煮肉片', JSON.stringify({h:sRes&&sRes.historyAfter,n:sRes&&sRes.historyNames,c:sRes&&sRes.cookCounts,d:sRes&&sRes.hasDiaryState,cd:sRes&&sRes.createDiaryType,da:sRes&&sRes.diaryAfter,dd:sRes&&sRes.diaryDrafts,dn:sRes&&sRes.diaryDishes,err:sRes&&sRes.err}).slice(0,400));

const bRes = await ev(`(async()=>{
  const oldD=state.dishes, oldBooks=state.books, oldDiet=state.diet, oldFetch=window.fetch, oldRB=window.AndroidBridge && window.AndroidBridge.restoreMediaFile;
  const out={};
  try{
    const vUrl=location.origin+'/media/v_test_123.mp4';
    const v2Url=location.origin+'/media/v_test_456.mp4';
    const iUrl=location.origin+'/media/images/img_v106.jpg';
    state.dishes=[
      {id:'bd1',name:'视频菜',cat:'家常',tags:[],ingredients:['番茄'],steps:['炒 2 分钟'],images:[iUrl],video:{url:vUrl}},
      {id:'bd2',name:'第二道视频菜',cat:'家常',tags:[],ingredients:['鸡蛋'],steps:['炒 3 分钟'],images:[],video:{url:v2Url}}
    ];
    state.books=[{id:'b-pdf',kind:'pdf-images',pdfId:'pdf1',name:'测试/书',pageCount:2,pageBase:'/media/pdfbooks/pdf1/page_'},{id:'b-txt',name:'文字书',format:'txt'}];
    state.diet={allergens:['花生'],avoid:['香菜']};
    window.fetch=async (u,o)=>{
      const s=String(u);
      if(s.indexOf('/media/v_test_123.mp4')>=0) return new Response(new Uint8Array(2048),{status:200,headers:{'content-type':'video/mp4'}});
      if(s.indexOf('/media/v_test_456.mp4')>=0) return new Response(new Uint8Array(128),{status:200,headers:{'content-type':'video/mp4'}});
      if(s.indexOf('/media/pdfbooks/pdf1/')>=0) return new Response(new Uint8Array(256),{status:200,headers:{'content-type':'image/jpeg'}});
      if(s.indexOf('/media/images/img_v106.jpg')>=0) return new Response(new Uint8Array(64),{status:200,headers:{'content-type':'image/jpeg'}});
      return oldFetch(u,o);
    };
    const raw=await window.makeCloudBackupJson();
    const data=JSON.parse(raw);
    const mf=data.mediaFiles||[];
    const vid=mf.find(x=>x.name==='v_test_123.mp4');
    const vid2=mf.find(x=>x.name==='v_test_456.mp4');
    const pdfPage=mf.find(x=>x.folder==='pdfbooks/pdf1' && x.name==='page_0001.jpg');
    const pdfPage2=mf.find(x=>x.name==='page_0002.jpg');
    out.summary=data.mediaSummary;
    out.hasVideo=!!vid && vid.type==='video';
    out.hasSecondVideo=!!vid2 && vid2.type==='video';
    out.noTrashKeys=!('trash' in data) && !('dishVersions' in data);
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
    out.vid2Path=(window.__restoreMedia||[]).indexOf('videos/v_test_456.mp4')>=0;
    out.pdfPath=(window.__restoreMedia||[]).indexOf('pdfbooks/pdf1/page_0001.jpg')>=0;
    // url normalization after restore: old port + root video → current origin + videos/
    state.dishes=[{id:'n1',name:'x',images:['http://127.0.0.1:9999/media/images/img_v106.jpg'],video:{url:'http://127.0.0.1:9999/media/v_test_123.mp4'},tags:[]}];
    window.__menuNormalizeMediaUrls(new Set(info.videoNames));
    out.normImg=state.dishes[0].images[0];
    out.normVid=state.dishes[0].video.url;
    out.hasDiaryState=('diary' in state);
  }catch(e){ out.err=String(e && e.stack || e); }
  finally{
    window.fetch=oldFetch; state.dishes=oldD; state.books=oldBooks; state.diet=oldDiet;
    if(window.AndroidBridge){ if(oldRB) window.AndroidBridge.restoreMediaFile=oldRB; else try{ delete window.AndroidBridge.restoreMediaFile; }catch(e){} }
  }
  return out;
})()`);
const summ = bRes && bRes.summary || {};
ok('v3.109 backup: root-layout videos (2) + pdf pages are packed, summary shows videos with no skips', bRes && bRes.hasVideo && bRes.hasSecondVideo && bRes.hasPdf1 && bRes.manifestFolder === true && summ.byType && summ.byType.video === 2 && summ.skipped === 0 && summ.included >= 5, JSON.stringify({vid:bRes&&bRes.hasVideo,v2:bRes&&bRes.hasSecondVideo,pdf:bRes&&bRes.hasPdf1,folder:bRes&&bRes.manifestFolder,sum:summ,err:bRes&&bRes.err}).slice(0,400));
ok('v3.109 backup: trash/version-history fields are not serialized', bRes && bRes.noTrashKeys === true, JSON.stringify({noTrash:bRes&&bRes.noTrashKeys,err:bRes&&bRes.err}).slice(0,200));
ok('v3.106 backup: pdf-images books kept, booksContent skips pdf, diet included', bRes && bRes.booksKeepPdf === true && bRes.diet === true, JSON.stringify({books:bRes&&bRes.booksKeepPdf,diet:bRes&&bRes.diet}).slice(0,200));
ok('v3.106 restore: media written to videos/ and pdfbooks/<id>/ folders; videoNames tracked', bRes && bRes.failed === 0 && bRes.restored >= 5 && bRes.vidPath === true && bRes.pdfPath === true && (bRes.videoNames||[]).indexOf('v_test_123.mp4') >= 0, JSON.stringify({r:bRes&&bRes.restored,f:bRes&&bRes.failed,vp:bRes&&bRes.vidPath,pp:bRes&&bRes.pdfPath,vn:bRes&&bRes.videoNames,err:bRes&&bRes.err}).slice(0,400));
ok('v3.106 restore: url normalization rewrites old port/origin and maps restored root videos into videos/', bRes && bRes.normImg === base.replace(/\/$/, '') + '/media/images/img_v106.jpg' && bRes.normVid === base.replace(/\/$/, '') + '/media/videos/v_test_123.mp4', JSON.stringify({img:bRes&&bRes.normImg,vid:bRes&&bRes.normVid,err:bRes&&bRes.err}).slice(0,300));
ok('v3.113 sync merge restores media files and carries diary/wall lists', /__menuRestoreMediaFiles/.test(moduleSrc) && /__menuNormalizeMediaUrls/.test(moduleSrc) && /'books','music','cookHistory','leftovers','nutritionLibrary'/.test(moduleSrc) && /const SYNC_ENTITIES = \['dishes','memos','diary','wallImages'/.test(moduleSrc) && /'books','music','cookHistory','leftovers','nutritionLibrary','diary','wallImages'/.test(moduleSrc) && /putBookContent/.test(moduleSrc));

// ---------- v3.109: recycle bin and recipe version history removed ----------
const removed109 = await ev(`({ trashCard:!!document.querySelector('#trashCard'), versionCard:!!document.querySelector('#versionCard'), versionDish:!!document.querySelector('#versionDish'), hasTrashState:('trash' in state), hasVersionState:('dishVersions' in state), mmTrash:typeof window.mmTrashPut, mmVersion:typeof window.mmSaveDishVersion, renderTrash:typeof window.renderTrash, renderVersions:typeof window.renderVersions })`);
ok('v3.109 trash/version-history UI and state fields removed', removed109 && !removed109.trashCard && !removed109.versionCard && !removed109.versionDish && removed109.hasTrashState === false && removed109.hasVersionState === false && removed109.mmTrash === 'undefined' && removed109.mmVersion === 'undefined' && removed109.renderTrash === 'undefined' && removed109.renderVersions === 'undefined', JSON.stringify(removed109).slice(0,400));
ok('v3.109 removed trash/version-history logic from source', !/mmTrashPut|mmSaveDishVersion|renderTrash|renderVersions|dishVersions|state\.trash/.test(moduleSrc) && !/id="trashCard"|id="versionCard"|id="versionDish"/.test(indexSrc) && !/回收站移|菜谱版本历史/.test(indexSrc.replace(/APP_CHANGELOG[\s\S]*?\];/, '')));

const delete109 = await ev(`(async()=>{
  const oldD=state.dishes, oldM=state.memos, oldConfirm=confirmDanger, oldDelImg=window.AndroidBridge && window.AndroidBridge.deleteImage, oldDelMemo=window.AndroidBridge && window.AndroidBridge.deleteMemo, oldSave=window.AndroidBridge && window.AndroidBridge.saveFileEx;
  const out={};
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  try{
    confirmDanger=async()=>true;
    window.__deletedImg=[]; window.__deletedMemo=[];
    if(window.AndroidBridge){
      window.AndroidBridge.deleteImage=(url)=>{ window.__deletedImg.push(url); };
      window.AndroidBridge.deleteMemo=(uri,path,name)=>{ window.__deletedMemo.push({uri,path,name}); return JSON.stringify({ok:true,deleted:true}); };
    }
    const img='http://127.0.0.1:9999/media/images/del109.jpg';
    state.dishes=[{id:'del109',name:'待永久删除菜',cat:'家常',tags:[],ingredients:[],steps:'',images:[img]}];
    save(); renderDishes(); openDetail('del109'); await wait(50);
    document.querySelector('#dDel').click(); await wait(90);
    out.dishGone=!(state.dishes||[]).some(d=>d.id==='del109');
    out.imgKept=!window.__deletedImg.includes(img);
    out.trashHas=window.MenuMediaExtras ? MenuMediaExtras.listTrash().some(t=>t.kind==='dish'&&t.payload&&t.payload.id==='del109') : false;
    if(window.MenuMediaExtras) MenuMediaExtras.listTrash().filter(t=>t.kind==='dish'&&t.payload&&t.payload.id==='del109').forEach(t=>MenuMediaExtras.purgeTrash(t.id));
    out.imgDeleted=window.__deletedImg.includes(img);
    out.noTrashField=!('trash' in state);
    closeModal();
    state.memos=[{id:'md109',title:'待永久删除备忘',content:'正文',fileName:'md109.txt',path:'C:/Users/test/md109.txt',uri:'',createdAt:1,updatedAt:1,tags:[]}];
    save(); renderMemos(); await wait(50);
    const btn=document.querySelector('[data-memo-del="md109"]');
    out.memoBtn=!!btn;
    if(btn){ btn.click(); await wait(120); }
    out.memoGone=!(state.memos||[]).some(m=>m.id==='md109');
    out.memoNative=window.__deletedMemo[0]||null;
    // native delete failure must keep memo record
    if(window.AndroidBridge){
      window.AndroidBridge.deleteMemo=()=>JSON.stringify({ok:false,error:'文件被占用'});
    }
    state.memos=[{id:'md110',title:'删除失败保留',content:'正文',fileName:'md110.txt',path:'C:/Users/test/md110.txt',uri:'',createdAt:1,updatedAt:1,tags:[]}];
    save(); renderMemos(); await wait(50);
    const btn2=document.querySelector('[data-memo-del="md110"]');
    if(btn2){ btn2.click(); await wait(120); }
    out.memoKeptOnFail=!!(state.memos||[]).some(m=>m.id==='md110');
  }catch(e){ out.err=String(e && e.stack || e); }
  finally{
    confirmDanger=oldConfirm; closeModal();
    state.dishes=oldD; state.memos=oldM; save(); try{renderDishes(); renderMemos();}catch(e){}
    if(window.AndroidBridge){
      if(oldDelImg) window.AndroidBridge.deleteImage=oldDelImg; else try{ delete window.AndroidBridge.deleteImage; }catch(e){}
      if(oldDelMemo) window.AndroidBridge.deleteMemo=oldDelMemo; else try{ delete window.AndroidBridge.deleteMemo; }catch(e){}
      if(oldSave) window.AndroidBridge.saveFileEx=oldSave; else try{ delete window.AndroidBridge.saveFileEx; }catch(e){}
    }
  }
  return out;
})()`);
ok('v3.160 dish delete enters media recycle bin; purge cleans unused image', delete109 && delete109.dishGone === true && delete109.trashHas === true && delete109.imgKept === true && delete109.imgDeleted === true && delete109.noTrashField === true && !delete109.err, JSON.stringify(delete109).slice(0,400));
ok('v3.109 memo delete calls native deleteMemo and keeps record on failure', delete109 && delete109.memoBtn === true && delete109.memoGone === true && delete109.memoNative && delete109.memoNative.name === 'md109.txt' && delete109.memoKeptOnFail === true && !delete109.err, JSON.stringify({gone:delete109&&delete109.memoGone,nat:delete109&&delete109.memoNative,kept:delete109&&delete109.memoKeptOnFail,err:delete109&&delete109.err}).slice(0,400));

ok('no runtime exceptions', errors.filter(e => !/mojo|net::ERR/i.test(e)).length === 0, errors.join(' | ').slice(0, 500));
const report = { startedAt: new Date().toISOString(), results, errors };
fs.writeFileSync(path.join(__dirname, 'artifacts', 'bugfix-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
const failed = results.filter(r => !r.pass);
process.exitCode = failed.length ? 1 : 0;
ws.close();
