// v3.113 feature tests: mobile secondary-panel navigation, scheduler empty state,
// cooking diary (CRUD + photo bridge), achievement wall (upload/edit/delete/save folder),
// full backup fields, and desktop/mobile bridge source wiring.
// Usage: node v3113-features.mjs <cdp-port> <base-url> <artifacts-dir>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const artifacts = process.argv[4] || path.join(__dirname, 'artifacts');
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
const waitFor = async (expr, timeout = 5000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { if (await ev(expr)) return true; } catch (_) { }
    await sleep(100);
  }
  return false;
};
const shot = async name => {
  try {
    const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.mkdirSync(artifacts, { recursive: true });
    fs.writeFileSync(path.join(artifacts, name + '.png'), Buffer.from(data, 'base64'));
  } catch (_) { }
};

await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__v3113 = { diaryPhotos: 0, wallPhotos: 0, files: [], picked: [], folder: '' };
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; },
    vibrate(){ return true; },
    getFolderName(kind){ return kind === 'image' ? window.__v3113.folder : ''; },
    pickFolder(kind){ window.__v3113.picked.push(kind); window.__v3113.folder = '/storage/emulated/0/测试成果'; setTimeout(()=>{ try{ window.onNativeFolderPicked(kind, window.__v3113.folder); }catch(e){} }, 20); return true; },
    saveDiaryPhoto(data){ window.__v3113.diaryPhotos++; const url = String(data || ''); setTimeout(()=>{ try{ window.onNativeDiaryPhoto && window.onNativeDiaryPhoto(url); }catch(e){} }, 15); return true; },
    saveWallPhoto(data){ window.__v3113.wallPhotos++; const url = String(data || ''); setTimeout(()=>{ try{ window.onNativeWallPhoto && window.onNativeWallPhoto(url); }catch(e){} }, 15); return true; },
    saveFileEx(name, b64, kind){ window.__v3113.files.push({ name:String(name||''), kind:String(kind||''), bytes:String(b64||'').length }); return JSON.stringify({ ok:true, name:String(name||'') }); }
  };
` });
await send('Page.navigate', { url: base + '/?v3113=' + Date.now() });
await sleep(900);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1900);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const PNG3 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==';
const putFiles = async (selector, filesExpr) => ev(`(async()=>{ const dt=new DataTransfer(); ${filesExpr}; const input=document.querySelector(${JSON.stringify(selector)}); if(!input) return {err:'no input'}; const n=dt.files.length; input.files=dt.files; input.dispatchEvent(new Event('change',{bubbles:true})); return {count:n}; })()`);

/* ---------------- 1. mobile navigation bugfixes ---------------- */
await ev(`(()=>{ state.cookingSession=null; document.querySelector('[data-view="memo"]').click(); return true; })()`);
await sleep(150);
await ev(`document.querySelector('#v-memo [data-panel="memoTodoCard"]').click()`); await sleep(180);
const memoPanel = await ev(`(()=>{ const v=document.querySelector('#v-memo'); const c=document.querySelector('#memoTodoCard'); return { on:v.classList.contains('subpanel-on'), card:!!c && v.contains(c) && getComputedStyle(c).display !== 'none', listHidden:getComputedStyle(document.querySelector('#memoList')).display === 'none', overlayHidden:document.querySelector('#toolPanelOverlay').hidden }; })()`);
ok('v3.113 mobile 待办总览 opens inline below subnav without overlay', memoPanel && memoPanel.on && memoPanel.card && memoPanel.listHidden && memoPanel.overlayHidden, JSON.stringify(memoPanel));
await ev(`document.querySelector('[data-view="diary"]').click()`); await sleep(150);
const resetByTopTab = await ev(`({ memoOn:document.querySelector('#v-memo').classList.contains('subpanel-on'), diaryOn:document.querySelector('#v-diary').classList.contains('on') })`);
ok('v3.113 top tab click resets inline subpanel state', resetByTopTab && !resetByTopTab.memoOn && resetByTopTab.diaryOn, JSON.stringify(resetByTopTab));

await ev(`document.querySelector('[data-view="timer"]').click()`); await sleep(160);
await ev(`document.querySelector('#v-timer [data-panel="schedCard"]').click()`); await sleep(180);
const schedInline = await ev(`(()=>{ const c=document.querySelector('#schedCard'); const t=document.querySelector('#timerCard'); return { card:!!c && c.offsetParent !== null && getComputedStyle(c).display !== 'none', timerHidden:getComputedStyle(t).display === 'none' }; })()`);
ok('v3.113 并行烹饪调度 inline panel visible', schedInline && schedInline.card && schedInline.timerHidden, JSON.stringify(schedInline));
await ev(`document.querySelector('#schedOpen').click()`); await sleep(150);
const schedEmpty = await ev(`(()=>{ const m=document.querySelector('#modal'); return { show:m.classList.contains('show'), text:m.innerText, pick:!!document.querySelector('#schedEmptyPick'), close:!!document.querySelector('#schedEmptyClose') }; })()`);
ok('v3.113 调控台 click responds with empty-state scheduler modal', schedEmpty && schedEmpty.show && /厨房调度台/.test(schedEmpty.text) && /当前还没有调度任务/.test(schedEmpty.text) && schedEmpty.pick && schedEmpty.close, JSON.stringify(schedEmpty).slice(0, 300));
await ev(`document.querySelector('#schedEmptyPick').click()`); await sleep(240);
ok('v3.113 scheduler empty-state "去选择菜品" closes modal and keeps picker visible', await ev(`!document.querySelector('#modal').classList.contains('show') && document.querySelector('#schedCard').offsetParent !== null`));
await shot('v3113-mobile-scheduler-empty-before');

/* ---------------- 2. diary CRUD + photo bridge ---------------- */
await ev(`(()=>{ state.dishes=[{ id:'d-test', name:'红烧肉', cat:'家常', tags:[], ingredients:[], steps:['炖 40 分钟'], images:[] }]; state.diary=[]; window.mmRenderDiary(); document.querySelector('[data-view="diary"]').click(); return true; })()`);
await sleep(150);
await ev(`document.querySelector('#diaryNew').click()`); await sleep(150);
const diaryModal = await ev(`({ show:document.querySelector('#modal').classList.contains('show'), title:!!document.querySelector('#diaryTitle'), save:!!document.querySelector('#diarySaveBtn'), photo:!!document.querySelector('#diaryPhotoFile') })`);
ok('v3.113 diary editor modal opens', diaryModal && diaryModal.show && diaryModal.title && diaryModal.save && diaryModal.photo, JSON.stringify(diaryModal));
await ev(`(()=>{ document.querySelector('#diaryTitle').value='周末红烧肉'; document.querySelector('#diaryDish').value='d-test'; document.querySelector('#diaryCookTime').value='45'; document.querySelector('#diaryRating').value='5'; document.querySelector('#diaryContent').value='火候刚好，下次少放糖。'; return true; })()`);
const putDiary = await putFiles('#diaryPhotoFile', `const b=await (await fetch(${JSON.stringify(PNG)})).blob(); dt.items.add(new File([b], 'dish.png', {type:'image/png'}));`);
await waitFor(`window.__v3113.diaryPhotos >= 1 && document.querySelectorAll('#diaryEditorPhotos img').length >= 1`, 6000);
await sleep(200);
const diaryPhotoState = await ev(`({ calls:window.__v3113.diaryPhotos, previews:document.querySelectorAll('#diaryEditorPhotos img').length })`);
ok('v3.113 diary photo compressed through AndroidBridge.saveDiaryPhoto + callback preview', putDiary && putDiary.count === 1 && diaryPhotoState.calls === 1 && diaryPhotoState.previews === 1, JSON.stringify({ putDiary, diaryPhotoState }));
await ev(`document.querySelector('#diarySaveBtn').click()`); await sleep(200);
const diarySaved = await ev(`(()=>{ const d=state.diary[0]; return { len:state.diary.length, title:d&&d.title, dishName:d&&d.dishName, dishId:d&&d.dishId, cookTime:d&&d.cookTime, rating:d&&d.rating, content:d&&d.content, photos:d&&d.photos&&d.photos.length, photoUrl:d&&d.photos&&d.photos[0]&&String(d.photos[0]).slice(0,22), cards:document.querySelectorAll('#diaryList .diary-card').length, stats:document.querySelector('#diaryStats')?.innerText||'', modal:document.querySelector('#modal').classList.contains('show') }; })()`);
ok('v3.113 diary saved with details + photo and card rendered', diarySaved && diarySaved.len === 1 && diarySaved.title === '周末红烧肉' && diarySaved.dishName === '红烧肉' && diarySaved.cookTime === 45 && diarySaved.rating === 5 && /火候刚好/.test(diarySaved.content) && diarySaved.photos === 1 && /^data:image\//.test(diarySaved.photoUrl) && diarySaved.cards === 1 && /日记篇数/.test(diarySaved.stats) && !diarySaved.modal, JSON.stringify({ ...diarySaved, stats: String(diarySaved.stats).slice(0, 80) }));
await ev(`document.querySelector('#diaryList [data-diary-edit]').click()`); await sleep(150);
await ev(`(()=>{ document.querySelector('#diaryTitle').value='改良红烧肉'; document.querySelector('#diaryRating').value='4'; document.querySelector('#diarySaveBtn').click(); return true; })()`); await sleep(200);
const diaryEdited = await ev(`({ len:state.diary.length, title:state.diary[0]?.title, rating:state.diary[0]?.rating, photos:state.diary[0]?.photos?.length, cardTitle:document.querySelector('#diaryList .diary-card h4')?.textContent||'' })`);
ok('v3.113 diary edit updates record in place and keeps photos', diaryEdited && diaryEdited.len === 1 && diaryEdited.title === '改良红烧肉' && diaryEdited.rating === 4 && diaryEdited.photos === 1 && diaryEdited.cardTitle === '改良红烧肉', JSON.stringify(diaryEdited));
await ev(`(()=>{ const s=document.querySelector('#diarySearch'); s.value='改良'; s.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`); await sleep(120);
const dSearchHit = await ev(`document.querySelectorAll('#diaryList .diary-card').length`);
await ev(`(()=>{ const s=document.querySelector('#diarySearch'); s.value='不存在'; s.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`); await sleep(120);
const dSearchMiss = await ev(`({ cards:document.querySelectorAll('#diaryList .diary-card').length, text:document.querySelector('#diaryList')?.innerText||'' })`);
ok('v3.113 diary search filters and returns empty state', dSearchHit === 1 && dSearchMiss.cards === 0 && /没有匹配的日记/.test(dSearchMiss.text), JSON.stringify({ dSearchHit, dSearchMiss }));
await ev(`(()=>{ const s=document.querySelector('#diarySearch'); s.value=''; s.dispatchEvent(new Event('input',{bubbles:true})); const f=document.querySelector('#diaryFilter'); f.value='highRated'; f.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`); await sleep(120);
const dFilterHigh = await ev(`document.querySelectorAll('#diaryList .diary-card').length`);
await ev(`(()=>{ const f=document.querySelector('#diaryFilter'); f.value='withPhotos'; f.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`); await sleep(120);
const dFilterPhoto = await ev(`document.querySelectorAll('#diaryList .diary-card').length`);
ok('v3.113 diary filters work (highRated / withPhotos)', dFilterHigh === 1 && dFilterPhoto === 1, JSON.stringify({ dFilterHigh, dFilterPhoto }));
await ev(`(()=>{ const f=document.querySelector('#diaryFilter'); f.value='all'; f.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`); await sleep(100);
await ev(`document.querySelector('#diaryList [data-diary-del]').click()`); await sleep(180);
const dConfirm = await ev(`!!document.querySelector('#cdOk')`);
if (dConfirm) { await ev(`document.querySelector('#cdOk').click()`); await sleep(200); }
const diaryDeleted = await ev(`({ len:state.diary.length, cards:document.querySelectorAll('#diaryList .diary-card').length, empty:/还没有烹饪日记/.test(document.querySelector('#diaryList')?.innerText||'') })`);
ok('v3.113 diary delete removes record (no recycle bin, confirmation respected)', diaryDeleted && diaryDeleted.len === 0 && diaryDeleted.cards === 0 && diaryDeleted.empty, JSON.stringify({ dConfirm, diaryDeleted }));
await shot('v3113-diory-empty');

/* ---------------- 3. achievement wall: custom folder, upload, edit, save all, delete ---------------- */
await ev(`document.querySelector('[data-view="wall"]').click()`); await sleep(150);
await ev(`document.querySelector('#wallPickDir').click()`); await sleep(220);
const picked = await ev(`({ picked:window.__v3113.picked.slice(), info:document.querySelector('#wallDirInfo')?.innerText||'' })`);
ok('v3.113 achievement wall custom folder picker routes to native image folder', picked && picked.picked.includes('image') && /测试成果/.test(picked.info) && /自动另存/.test(picked.info), JSON.stringify(picked));
const putWall = await putFiles('#wallFile', `const b=await (await fetch(${JSON.stringify(PNG2)})).blob(); dt.items.add(new File([b], '成就A.png', {type:'image/png'})); const b2=await (await fetch(${JSON.stringify(PNG3)})).blob(); dt.items.add(new File([b2], '成就B.png', {type:'image/png'}));`);
await waitFor(`state.wallImages.length >= 2`, 8000); await sleep(300);
const wallUploaded = await ev(`(()=>{ const w=state.wallImages; return { len:w.length, names:w.map(x=>x.name), urlsOk:w.every(x=>/^data:image\\//.test(String(x.url))), bridgeCalls:window.__v3113.wallPhotos, savedFiles:window.__v3113.files.length, autoSaved:window.__v3113.files.every(f=>f.kind==='image'), filter:document.querySelector('#wallFilter')?.value, tiles:document.querySelectorAll('#wallGrid .wall-tile').length, btn:document.querySelector('#wallUploadBtn')?.textContent||'' }; })()`);
ok('v3.113 achievement wall uploads multiple photos via saveWallPhoto and auto-archives to custom folder', putWall && putWall.count === 2 && wallUploaded.len === 2 && wallUploaded.names.join(',').includes('成就A') && wallUploaded.names.join(',').includes('成就B') && wallUploaded.urlsOk && wallUploaded.bridgeCalls === 2 && wallUploaded.savedFiles === 2 && wallUploaded.autoSaved && wallUploaded.filter === 'upload' && wallUploaded.tiles === 2 && /上传菜品成果/.test(wallUploaded.btn), JSON.stringify(wallUploaded));
await shot('v3113-wall-uploaded');
await ev(`(()=>{ const dishImg='data:image/svg+xml;base64,'+btoa('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="green"/></svg>'); state.dishes=[{ id:'w-dish', name:'成果菜', cat:'家常', tags:[], ingredients:[], steps:[], images:[dishImg] }]; const f=document.querySelector('#wallFilter'); f.value='all'; f.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`); await sleep(150);
const wallAll = await ev(`(()=>{ const tiles=[...document.querySelectorAll('#wallGrid .wall-tile')]; return { tiles:tiles.length, badges:tiles.map(t=>t.querySelector('.wall-badge')?.textContent||''), count:document.querySelector('#wallCount')?.textContent||'' }; })()`);
ok('v3.113 achievement wall aggregates uploads + dish photos', wallAll && wallAll.tiles === 3 && wallAll.badges.filter(x=>x==='我上传的').length === 2 && wallAll.badges.includes('菜品图片') && /3 张/.test(wallAll.count), JSON.stringify(wallAll));
await ev(`(()=>{ const f=document.querySelector('#wallFilter'); f.value='dish'; f.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`); await sleep(120);
const wallDishFilter = await ev(`document.querySelectorAll('#wallGrid .wall-tile').length`);
await ev(`(()=>{ const f=document.querySelector('#wallFilter'); f.value='all'; f.dispatchEvent(new Event('change',{bubbles:true})); const s=document.querySelector('#wallSearch'); s.value='成就A'; s.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`); await sleep(120);
const wallSearch = await ev(`({ tiles:document.querySelectorAll('#wallGrid .wall-tile').length, text:document.querySelector('#wallGrid')?.innerText||'' })`);
ok('v3.113 achievement wall filter + search work', wallDishFilter === 1 && wallSearch.tiles === 1 && /成就A/.test(wallSearch.text), JSON.stringify({ wallDishFilter, wallSearch }));
await ev(`(()=>{ const s=document.querySelector('#wallSearch'); s.value=''; s.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`); await sleep(120);
await ev(`document.querySelector('#wallGrid [data-wall-edit]').click()`); await sleep(150);
await ev(`(()=>{ document.querySelector('#wallEditName').value='改造成果'; document.querySelector('#wallEditCaption').value='外酥里嫩'; document.querySelector('#wallEditSave').click(); return true; })()`); await sleep(180);
const wallEdited = await ev(`(()=>{ const w=state.wallImages[0]; return { name:w&&w.name, caption:w&&w.caption, tileText:document.querySelector('#wallGrid')?.innerText||'' }; })()`);
ok('v3.113 achievement wall edit persists name/caption and re-renders', wallEdited && wallEdited.name === '改造成果' && wallEdited.caption === '外酥里嫩' && /改造成果/.test(wallEdited.tileText) && /外酥里嫩/.test(wallEdited.tileText), JSON.stringify({ ...wallEdited, tileText: String(wallEdited.tileText).slice(0, 100) }));
const filesBeforeSaveAll = await ev(`window.__v3113.files.length`);
await ev(`document.querySelector('#wallSaveAll').click()`); await sleep(500);
const saveAll = await ev(`({ files:window.__v3113.files.length, btn:document.querySelector('#wallSaveAll')?.textContent||'', disabled:document.querySelector('#wallSaveAll')?.disabled })`);
ok('v3.113 achievement wall save-all writes every visible photo to custom folder', saveAll && saveAll.files === filesBeforeSaveAll + 3 && /全部保存到文件夹/.test(saveAll.btn) && saveAll.disabled === false, JSON.stringify({ filesBeforeSaveAll, saveAll }));
await ev(`document.querySelector('#wallGrid [data-wall-del]').click()`); await sleep(180);
const wConfirm = await ev(`!!document.querySelector('#cdOk')`);
if (wConfirm) { await ev(`document.querySelector('#cdOk').click()`); await sleep(200); }
const wallDeleted = await ev(`({ len:state.wallImages.length, names:state.wallImages.map(x=>x.name), tiles:document.querySelectorAll('#wallGrid .wall-tile').length })`);
ok('v3.113 achievement wall delete removes only the chosen upload', wallDeleted && wallDeleted.len === 1 && wallDeleted.names.join(',') === '成就B' && wallDeleted.tiles === 2, JSON.stringify({ wConfirm, wallDeleted }));
await shot('v3113-wall-after');

/* ---------------- 4. diary drafts, diary wall contribution, full backup ---------------- */
const draftRes = await ev(`(()=>{ const oldD=state.dishes; state.dishes=[{ id:'dr1', name:'番茄炒蛋', cookMinutes:12, steps:['炒 12 分钟'] }]; const n0=state.diary.length; const e=window.mmCreateDiaryDraft(state.dishes[0], 'sess-test-1'); const again=window.mmCreateDiaryDraft(state.dishes[0], 'sess-test-1'); state.dishes=oldD; return { added:state.diary.length-n0, draft:!!(e&&e.draft), source:e&&e.sourceSessionId, dedup:again===null }; })()`);
ok('v3.113 scheduler diary draft creation is deduplicated by session+dish', draftRes && draftRes.added === 1 && draftRes.draft && draftRes.source === 'sess-test-1' && draftRes.dedup, JSON.stringify(draftRes));

await ev(`(()=>{ state.diary=[{ id:'d-photo', date:'2026-12-18', title:'带图日记', dishId:'', dishName:'测试菜', cookTime:10, rating:5, content:'test', photos:[${JSON.stringify(PNG)}], createdAt:1, updatedAt:1 }]; window.mmRenderDiary(); const f=document.querySelector('#wallFilter'); f.value='all'; f.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`); await sleep(160);
const wallDiary = await ev(`(()=>{ const tiles=[...document.querySelectorAll('#wallGrid .wall-tile')]; return { hasDiaryBadge:tiles.some(t=>t.querySelector('.wall-badge')?.textContent==='日记成品'), count:tiles.length }; })()`);
ok('v3.113 achievement wall includes diary photos as 日记成品', wallDiary && wallDiary.hasDiaryBadge && wallDiary.count === 3, JSON.stringify(wallDiary));

const backupRes = await ev(`(async()=>{ try{ const raw=await makeCloudBackupJson(); const d=JSON.parse(raw); return { hasDiary:Array.isArray(d.diary), diaryLen:(d.diary||[]).length, hasWall:Array.isArray(d.wallImages), wallLen:(d.wallImages||[]).length, wallPhoto:d.wallImages&&d.wallImages[0]&&d.wallImages[0].url ? String(d.wallImages[0].url).slice(0,22) : '' }; }catch(e){ return {err:String(e&&e.stack||e)}; } })()`);
ok('v3.113 full backup JSON carries diary and achievement wall data', backupRes && backupRes.hasDiary && backupRes.diaryLen === 1 && backupRes.hasWall && backupRes.wallLen === 1 && /^data:image\//.test(backupRes.wallPhoto), JSON.stringify(backupRes));

/* ---------------- 5. source wiring checks ---------------- */
const javaSrc = fs.readFileSync(path.join(repoRoot, 'android/app/src/com/dsh/menu/MainActivity.java'), 'utf8');
const mainSrc = ['main','ipc','backup','media','migration','download','update'].map(f => fs.readFileSync(path.join(repoRoot, 'desktop', f + '.js'), 'utf8')).join('\n');
const preloadSrc = fs.readFileSync(path.join(repoRoot, 'desktop/preload.js'), 'utf8');
const indexSrc = fs.readFileSync(path.join(repoRoot, 'android/app/assets/index.html'), 'utf8') + '\n' + ['core-utils.js', 'app-core.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js', 'diagnostics.js', 'storage-overview.js', 'i18n-core.js', 'state-migration.js', 'backup-domain.js','file-migration.js'].map(f => fs.readFileSync(path.join(repoRoot, 'android/app/assets/js', f), 'utf8')).join('\n');
const cssSrcAll = indexSrc + '\n' + fs.readFileSync(path.join(repoRoot, 'android/app/assets/css/app.css'), 'utf8');
ok('v3.113 Android native saveWallPhoto/saveDiaryPhoto write images and notify JS', /public void saveWallPhoto/.test(javaSrc) && /public void saveDiaryPhoto/.test(javaSrc) && /notifyJs\("onNativeWallPhoto"/.test(javaSrc) && /notifyJs\("onNativeDiaryPhoto"/.test(javaSrc) && /"wall_"/.test(javaSrc) && /"diary_"/.test(javaSrc));
ok('v3.113 desktop IPC + preload expose saveWallPhoto/saveDiaryPhoto', /save-wall-photo/.test(mainSrc) && /save-diary-photo/.test(mainSrc) && /saveNativePhotoDataUrl/.test(mainSrc) && /saveWallPhoto/.test(preloadSrc) && /saveDiaryPhoto/.test(preloadSrc));
ok('v3.113 inline subpanel CSS replaces overlay relocation for secondary cards', /\.view\.subpanel-on\s*>\s*\.subpanel-card/.test(cssSrcAll) && /\.view\s*>\s*\.subpanel-card\s*\{\s*display\s*:\s*none/.test(cssSrcAll) && /mmResetViewSubpanel/.test(indexSrc));

const fatal = errors.filter(e => !/mojo|Mojo|net::ERR/i.test(e));
ok('no runtime console exceptions', fatal.length === 0, fatal.join(' | ').slice(0, 500));
const report = { startedAt: new Date().toISOString(), results, runtimeErrors: fatal };
fs.writeFileSync(path.join(artifacts, 'v3113-features-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass) }, null, 2));
ws.close();
process.exitCode = results.some(r => !r.pass) ? 1 : 0;