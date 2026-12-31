import { APP_VERSION } from '../_version.mjs';
// v3.143 遗留项回归：原生媒体恢复事务 / IndexedDB 分层迁移 / 原生任务 ID / WebDAV HTTP UI / 百度网盘适配器 / save(domain)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 500) }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + detail}`); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text }; return r.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: base + '/?audit3143=' + Date.now() });
await sleep(1500);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}

// 1. 模块与版本
const boot = await ev(`({ ver: typeof APP_VERSION_FALLBACK!=='undefined' ? APP_VERSION_FALLBACK : (window.APP_VERSION||''), nt: !!(window.MenuNativeTasks && typeof MenuNativeTasks.start==='function' && typeof MenuNativeTasks.available==='function'), ca: !!(window.MenuCloudAdapters && MenuCloudAdapters.baidu && typeof MenuCloudAdapters.baidu.upload==='function' && typeof MenuCloudAdapters.baidu.download==='function'), tasksAvail: !!(window.MenuNativeTasks && MenuNativeTasks.available()), info: window.__menuIdbLayerInfo ? window.__menuIdbLayerInfo() : null, checkbox: !!document.querySelector('#webdavAllowHttp'), baiduBtn: !!document.querySelector('#baiduApiBackup') && !!document.querySelector('#baiduApiRestore') && !!document.querySelector('#baiduToken') })`);
ok('v3.143 loads native-task/cloud-adapters modules and new UI controls', boot && boot.ver === APP_VERSION && boot.nt && boot.ca && boot.checkbox && boot.baiduBtn, JSON.stringify(boot));

// 2. IndexedDB 完整分层迁移：大数据 saveNow 写 chunks+轻量 localStorage，reload 后水合恢复
const layerRes = await ev(`(async()=>{
  const oldMemos = state.memos;
  const bigText = 'LAYER3143-' + 'Z'.repeat(18000);
  state.memos = [0,1,2,3,4].map(i=>({ id:'layer3143-memo'+i, title:'分层'+i, content:bigText, createdAt:Date.now(), updatedAt:Date.now() }));
  window.__menuIdbLayerThreshold = 1000;
  save('memos'); saveNow();
  await window.__menuFlushIdbLayer();
  await new Promise(r=>setTimeout(r,120));
  const rawKey = JSON.parse(safeLS.get(KEY) || '{}');
  const marker = rawKey.__idbLayered || null;
  const db = await idbConn();
  const get = (store,key) => new Promise((res,rej)=>{ const tx=db.transaction(store,'readonly'); const rq=tx.objectStore(store).get(key); rq.onsuccess=()=>res(rq.result); rq.onerror=()=>rej(rq.error); });
  const chunkRec = await get(IDB_CHUNK_STORE, 'domain:memos');
  const meta = await get(IDB_STORE, 'layer-meta');
  const shadow = await get(IDB_STORE, IDB_KEY);
  state.memos = oldMemos;
  return { active: window.__menuIdbLayerActive(), marker, hasBigInLight: !!(rawKey.memos), lightBytes:(safeLS.get(KEY)||'').length, chunkOk: !!(chunkRec && chunkRec.generation===meta.generation && chunkRec.checksum===idbChecksum(chunkRec.json) && JSON.parse(chunkRec.json)[0].id==='layer3143-memo0' && JSON.parse(chunkRec.json).length===5), shadowFull: !!(shadow && shadow.json && shadow.json.includes('LAYER3143-')), metaDomains: meta && meta.domains };
})()`);
ok('IndexedDB layered save splits large memos domain into checksummed chunks and light localStorage', layerRes && layerRes.active && layerRes.marker && layerRes.marker.version === 1 && layerRes.marker.domains.includes('memos') && !layerRes.hasBigInLight && layerRes.lightBytes < 20000 && layerRes.chunkOk && layerRes.shadowFull, JSON.stringify({ ...layerRes, marker: layerRes && layerRes.marker && { ...layerRes.marker }, lightBytes: layerRes && layerRes.lightBytes }));

// reload to verify boot hydration from chunks + light marker
await send('Page.reload');
let hydrated = null;
for (let i = 0; i < 40; i++) {
  await sleep(250);
  hydrated = await ev(`(()=>{ try{ const m = state.memos && state.memos[0]; const info = window.__menuIdbLayerInfo ? window.__menuIdbLayerInfo() : null; return { memoId:m && m.id, len:m && m.content && m.content.length, count: state.memos && state.memos.length, active: info && info.active, hydrating: info && info.hydrating, failed: info && info.failed, gate: !!document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden }; }catch(e){ return { err:String(e&&e.message||e) }; } })()`);
  if (hydrated && hydrated.memoId === 'layer3143-memo0' && hydrated.count === 5 && hydrated.hydrating === false) break;
}
if (hydrated && hydrated.gate) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); })()`);
  await sleep(500);
  hydrated = await ev(`({ memoId: state.memos && state.memos[0] && state.memos[0].id, len: state.memos && state.memos[0] && state.memos[0].content && state.memos[0].content.length, count: state.memos && state.memos.length, active: window.__menuIdbLayerActive(), failed: window.__menuIdbLayerInfo().failed })`);
}
ok('layered state hydrates after reload from IndexedDB chunks without full localStorage', hydrated && hydrated.memoId === 'layer3143-memo0' && hydrated.len > 18000 && hydrated.count === 5 && hydrated.active === true && hydrated.failed === false, JSON.stringify({ ...hydrated, len: hydrated && hydrated.len }));

// 3. 分层 chunk 损坏时回退完整镜像
const fallbackRes = await ev(`(async()=>{
  const raw = JSON.parse(safeLS.get(KEY) || '{}');
  const marker = raw.__idbLayered;
  const db = await idbConn();
  await new Promise((res,rej)=>{ const timer=setTimeout(()=>rej(new Error('chunk tamper tx timeout')),2500); const tx=db.transaction(IDB_CHUNK_STORE,'readwrite'); const st=tx.objectStore(IDB_CHUNK_STORE); const rq=st.get('domain:memos'); rq.onsuccess=()=>{ try{ const rec=rq.result; if(!rec){ clearTimeout(timer); rej(new Error('chunk missing')); return; } rec.checksum='bad-checksum'; st.put(rec, 'domain:memos'); }catch(e){ clearTimeout(timer); rej(e); } }; rq.onerror=()=>{ clearTimeout(timer); rej(rq.error||new Error('chunk read error')); }; tx.oncomplete=()=>{ clearTimeout(timer); res(); }; tx.onerror=()=>{ clearTimeout(timer); rej(tx.error||new Error('tx error')); }; tx.onabort=()=>{ clearTimeout(timer); rej(tx.error||new Error('tx abort')); }; });
  state.memos = [{ id:'erased', content:'x' }];
  const okHydrate = await window.__menuHydrateIdbLayer(marker);
  const res = { okHydrate, memoId: state.memos && state.memos[0] && state.memos[0].id, len: state.memos && state.memos[0] && state.memos[0].content && state.memos[0].content.length, count: state.memos && state.memos.length, active: window.__menuIdbLayerActive(), failed: window.__menuIdbLayerInfo().failed };
  return res;
})()`);
ok('corrupted layered chunk falls back to full IndexedDB shadow', fallbackRes && fallbackRes.okHydrate === true && fallbackRes.memoId === 'layer3143-memo0' && fallbackRes.len > 18000 && fallbackRes.count === 5 && fallbackRes.active === false, JSON.stringify({ ...fallbackRes, len: fallbackRes && fallbackRes.len }));

// 4. WebDAV HTTP checkbox confirm flow (cancel keeps unchecked)
const httpRes = await ev(`(async()=>{
  const cb = document.querySelector('#webdavAllowHttp');
  const oldCfg = appCfg.webdavAllowHttp;
  appCfg.webdavAllowHttp = false; loadWebdavUI();
  const origConfirm = window.confirm; let asked = 0;
  window.confirm = ()=>{ asked++; return false; };
  try{ cb.checked = true; cb.dispatchEvent(new Event('change')); } finally { window.confirm = origConfirm; }
  const afterCancel = { checked: cb.checked, cfg: !!appCfg.webdavAllowHttp, asked, hint: /允许明文 HTTP/.test(document.body.textContent || '') };
  appCfg.webdavAllowHttp = oldCfg; loadWebdavUI();
  return afterCancel;
})()`);
ok('WebDAV allow-HTTP checkbox requires explicit confirmation and cancels safely', httpRes && httpRes.asked >= 1 && httpRes.checked === false && httpRes.cfg === false && httpRes.hint, JSON.stringify(httpRes));

// 5. static contract: native transaction, task protocol, split classes, baidu adapter, save domains
const mainSrc = read('android/app/src/com/dsh/menu/MainActivity.java');
const restoreSrc = read('android/app/src/com/dsh/menu/NativeMediaRestore.java');
const taskSrc = read('android/app/src/com/dsh/menu/NativeTaskManager.java');
const webdavSrc = read('android/app/src/com/dsh/menu/WebDavClient.java');
const baiduSrc = read('android/app/src/com/dsh/menu/BaiduNetdiskClient.java');
const coreSrc = ['core-utils.js','app-core.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js','diagnostics.js','storage-overview.js','i18n-core.js','state-migration.js','backup-domain.js','file-migration.js'].map(x => read('android/app/assets/js/' + x)).join('\n');
const mediaSrc = read('android/app/assets/js/media-service.js');
const nativeTaskSrc = read('android/app/assets/js/native-task.js');
const cloudSrc = read('android/app/assets/js/cloud-adapters.js');
const indexSrc = read('android/app/assets/index.html');
const allJs = fs.readdirSync(path.join(root, 'android/app/assets/js')).filter(f => f.endsWith('.js')).map(f => { const t = read('android/app/assets/js/' + f); return ['app-core.js','about-module.js','settings-theme.js','dish-list.js','dish-form.js','dish-crud.js','stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js'].includes(f) ? t.split('const APP_CHANGELOG')[0] : t; }).join('\n');
ok('NativeMediaRestore implements staging/journal/commit/rollback/recoverPending and is wired into MainActivity', /class NativeMediaRestore/.test(restoreSrc) && /begin\(/.test(restoreSrc) && /commit\(/.test(restoreSrc) && /rollback\(/.test(restoreSrc) && /recoverPending\(/.test(restoreSrc) && /journal\.json/.test(restoreSrc) && /beginMediaRestore/.test(mainSrc) && /commitMediaRestore/.test(mainSrc) && /rollbackMediaRestore/.test(mainSrc) && /new NativeMediaRestore\(mediaDir\)/.test(mainSrc));
ok('JS backup restore uses native media transaction with preflight and commit-gated public copy', /beginMediaRestore/.test(coreSrc) && /commitMediaRestore/.test(coreSrc) && /rollbackMediaRestore/.test(coreSrc) && /nativeTransaction/.test(coreSrc));
ok('NativeTaskManager + native-task.js implement nt_* task id protocol and timeout/cleanup', /class NativeTaskManager/.test(taskSrc) && /"nt_"|nt_/.test(taskSrc) && /startTask/.test(taskSrc) && /complete/.test(taskSrc) && /cancel/.test(taskSrc) && /cleanup|PRUNE|10 \* 60/.test(taskSrc) && /createNativeTask/.test(mainSrc) && /saveWallPhotoTask/.test(mainSrc) && /saveDiaryPhotoTask/.test(mainSrc) && /MenuNativeTasks/.test(nativeTaskSrc) && /wall-photo/.test(mediaSrc) && /diary-photo/.test(mediaSrc) && /saveWallPhotoTask/.test(mediaSrc) && /saveDiaryPhotoTask/.test(mediaSrc));
ok('MainActivity split delegates WebDAV/Baidu/media restore and keeps line budget', /WebDavClient/.test(mainSrc) && /BaiduNetdiskClient/.test(mainSrc) && /NativeMediaRestore/.test(mainSrc) && /NativeTaskManager/.test(mainSrc) && /static String upload\(/.test(webdavSrc) && /static String download\(/.test(webdavSrc) && /method=upload/.test(baiduSrc) && /method=download/.test(baiduSrc) && /baiduNetdiskUpload/.test(mainSrc) && /baiduNetdiskDownload/.test(mainSrc) && mainSrc.trimEnd().split(/\r?\n/).length <= 6400);
ok('Baidu adapter reads config, uploads backup, validates+verifies download and never fakes success', /MenuCloudAdapters/.test(cloudSrc) && /baiduAccessToken/.test(cloudSrc) && /baiduRemoteDir/.test(cloudSrc) && /verifyBackupIntegrity/.test(cloudSrc) && /makeCloudBackupJson/.test(cloudSrc) && /applyFullBackup/.test(cloudSrc) && /baiduAccessToken/.test(cloudSrc) && /id="baiduApiBackup"/.test(indexSrc) && /id="baiduApiRestore"/.test(indexSrc) && /id="baiduToken"/.test(indexSrc) && /id="webdavAllowHttp"/.test(indexSrc));
const saveDomainCount = (allJs.match(/save\('/g) || []).length;
ok('no bare save() calls remain; save(domain) is used across modules', !/(?<![\w.])save\(\)/.test(allJs) && saveDomainCount >= 90, String(saveDomainCount));

const failed = results.filter(r => !r.pass);
console.log(JSON.stringify({ suite: 'audit-3143.mjs', total: results.length, passed: results.length - failed.length, failed: failed.map(x => x.name) }, null, 2));
process.exit(failed.length ? 1 : 0);
