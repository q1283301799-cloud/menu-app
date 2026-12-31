// Data migration package test (v3.110): JS <-> native contract, fflate ZIP roundtrip,
// custom folder manifest, integrity checks, cancel/error handling and restore after reload.
// Usage: node migration-test.mjs <cdp-port> <base-url> <artifact-dir>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const port = Number(process.argv[2] || 9535);
const base = process.argv[3] || 'http://127.0.0.1:18767';
const artifacts = process.argv[4] || path.join(__dirname, 'artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' | ' + String(detail).slice(0, 300)}`); };

const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = list.find(x => x.type === 'page');
if (!target) throw new Error('no page target');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map(); const errors = [];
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
const waitUntil = async (expr, timeoutMs = 6000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = await ev(expr);
    if (v) return v;
    await sleep(100);
  }
  return false;
};

await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__migrationMock = { exportCount: 0, commitCalls: [], cancelCount: 0, pickMode: 'ok' };
  function __migU8(s){ return new TextEncoder().encode(s); }
  async function __migSha(u8){ const d = await crypto.subtle.digest('SHA-256', u8); return Array.from(new Uint8Array(d)).map(b => b.toString(16).padStart(2, '0')).join(''); }
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; },
    vibrate(){ return true; },
    restoreImageFile(){ return true; },
    deleteImage(){},
    deleteMemo(){ return JSON.stringify({ ok:true, deleted:true }); },
    webdavUpload(){ return JSON.stringify({ ok:true }); },
    exportMigrationArchive(backupJson, metaJson){
      const mock = window.__migrationMock; mock.exportCount++;
      (async()=>{
        const fflate = window.fflate;
        if(!fflate) throw new Error('fflate unavailable');
        const meta = JSON.parse(metaJson || '{}');
        const files = {
          'backup.json': __migU8(backupJson),
          'files/media/images/mock-dish.jpg': new Uint8Array([1, 2, 3, 4, 5]),
          'files/memos/mock-memo.txt': __migU8('默认备忘文件'),
          'files/folders/memo/自定义备忘.txt': __migU8('自定义文件夹里的备忘'),
          'files/folders/books/sub/reading.txt': __migU8('自定义书库文件')
        };
        const list = []; let total = 0;
        for(const [p, u8] of Object.entries(files)){
          if(p === 'backup.json') continue;
          list.push({ path: p, size: u8.length, sha256: await __migSha(u8) }); total += u8.length;
        }
        const manifest = {
          magic: 'MENU_MIGRATION_ARCHIVE', formatVersion: 1, app: 'MenuApp',
          appVersion: meta.appVersion || 'unknown', versionCode: '0', platform: 'android',
          exportedAt: new Date().toISOString(), archiveName: meta.fileName || 'mock.zip', backupFile: 'backup.json',
          counts: { mediaFiles: 1, memoFiles: 1, folderFiles: 2, totalFiles: 4, totalBytes: total },
          folders: [
            { kind: 'memo', name: '我的备忘录', files: 1, bytes: 29, truncated: false, error: '' },
            { kind: 'books', name: '书库', files: 1, bytes: 24, truncated: false, error: '' }
          ],
          skippedCount: 0, skipped: [], files: list
        };
        files['manifest.json'] = __migU8(JSON.stringify(manifest));
        const zipped = fflate.zipSync(files, { level: 6 });
        mock.lastZip = zipped; mock.lastBackupJson = backupJson; mock.lastManifest = manifest; mock.lastMeta = meta;
        window.onMigrationArchiveExported && window.onMigrationArchiveExported(JSON.stringify({
          ok: true, name: meta.fileName || 'mock.zip', location: '模拟下载', size: zipped.length,
          counts: manifest.counts, skippedCount: 0, skipReason: ''
        }));
      })().catch(e => {
        window.onMigrationArchiveExported && window.onMigrationArchiveExported(JSON.stringify({ ok: false, error: String(e) }));
      });
    },
    pickMigrationArchive(){
      const mock = window.__migrationMock;
      (async()=>{
        if(mock.pickMode === 'cancel'){ window.onMigrationArchivePicked(JSON.stringify({ ok:false, cancelled:true }), ''); return; }
        if(mock.pickMode === 'invalid'){ window.onMigrationArchivePicked(JSON.stringify({ ok:false, error:'不是 MenuApp 数据迁移包（缺少 manifest.json / backup.json）' }), ''); return; }
        if(!mock.lastZip) throw new Error('no exported zip in mock');
        const z = window.fflate.unzipSync(mock.lastZip);
        const manifest = JSON.parse(new TextDecoder().decode(z['manifest.json']));
        let backupStr = new TextDecoder().decode(z['backup.json']);
        if(mock.pickMode === 'tamper'){
          const obj = JSON.parse(backupStr); obj.dishes = [{ id:'hacked', name:'被篡改菜' }]; backupStr = JSON.stringify(obj);
        }
        const token = 'tok-' + (mock.commitCalls.length + 1);
        mock.lastToken = token;
        mock.pickCount = (mock.pickCount || 0) + 1;
        const summary = { magic:manifest.magic, formatVersion:manifest.formatVersion, appVersion:manifest.appVersion, platform:manifest.platform, exportedAt:manifest.exportedAt, counts:manifest.counts, folders:manifest.folders, skippedCount:manifest.skippedCount };
        window.onMigrationArchivePicked(JSON.stringify({ ok:true, token, manifest:summary }), backupStr);
      })().catch(e => window.onMigrationArchivePicked(JSON.stringify({ ok:false, error:String(e) }), ''));
    },
    commitMigrationArchive(token){
      const mock = window.__migrationMock; mock.commitCalls.push(token); mock.committedToken = token;
      window.onMigrationArchiveCommitted(JSON.stringify({
        ok:true, restoredMedia:1, restoredMemos:1, restoredFolderFiles:2,
        restoredFolders:{ memo:1, books:1 }, fallbackFolders:[], errors:[]
      }));
    },
    cancelMigrationArchive(token){
      const mock = window.__migrationMock; mock.cancelCount++; mock.cancelledToken = token;
    }
  };
` });

await send('Page.navigate', { url: base + '/?mig=' + Date.now() });
await sleep(900);
await ev(`localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1900);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true})()`);
  await sleep(400);
}

const repoRoot = path.resolve(__dirname, '../..');
const indexSrc = fs.readFileSync(path.join(repoRoot, 'android/app/assets/index.html'), 'utf8') + '\n' + ['core-utils.js', 'app-core.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js', 'diagnostics.js', 'storage-overview.js', 'i18n-core.js', 'state-migration.js', 'backup-domain.js','file-migration.js'].map(f => fs.readFileSync(path.join(repoRoot, 'android/app/assets/js', f), 'utf8')).join('\n');
const javaSrc = fs.readFileSync(path.join(repoRoot, 'android/app/src/com/dsh/menu/MainActivity.java'), 'utf8') + '\n' + fs.readFileSync(path.join(repoRoot, 'android/app/src/com/dsh/menu/NativeMigrationManager.java'), 'utf8') + '\n' + fs.readFileSync(path.join(repoRoot, 'android/app/src/com/dsh/menu/NativeBackupBridge.java'), 'utf8');
const desktopSrc = ['main','ipc','backup','media','migration','download','update'].map(f => fs.readFileSync(path.join(repoRoot, 'desktop', f + '.js'), 'utf8')).join('\n');
const preloadSrc = fs.readFileSync(path.join(repoRoot, 'desktop/preload.js'), 'utf8');
ok('migration UI card and buttons exist', /id="migrationCard"/.test(indexSrc) && /id="migrationExport"/.test(indexSrc) && /id="migrationImport"/.test(indexSrc) && /id="migrationInfo"/.test(indexSrc));
ok('migration backup mode excludes embedded media base64', /async function buildFullBackupData\(opts\)/.test(indexSrc) && /opts\.migration/.test(indexSrc) && /data\.migration\s*=\s*\{\s*format:'MENU_MIGRATION_ARCHIVE', formatVersion:1\s*\}/.test(indexSrc) && /data\.scope = 'state\+books\+music\+photos\+memos\+all-files'/.test(indexSrc));
ok('android native migration bridge and zip format present', ['exportMigrationArchive','pickMigrationArchive','commitMigrationArchive','cancelMigrationArchive','MIGRATION_FORMAT = "MENU_MIGRATION_ARCHIVE"','ZipOutputStream','ZipInputStream','writeFileToTreeRel','files/folders/','files/media/','files/memos/','SHA-256 校验失败'].every(k => javaSrc.includes(k)));
ok('desktop native migration bridge and zip format present', ['export-migration-archive','pick-migration-archive','commit-migration-archive','cancel-migration-archive','MENU_MIGRATION_ARCHIVE','files/folders/','files/media/','files/memos/','desktopMigrationCommit','SHA-256 校验失败'].every(k => desktopSrc.includes(k)) && ['exportMigrationArchive','pickMigrationArchive','commitMigrationArchive','cancelMigrationArchive'].every(k => preloadSrc.includes(k)));

ok('app boots with migration bridge', await ev(`!!document.querySelector('#migrationExport') && migrationBridgeReady() === true && document.querySelector('#migrationCard').className.includes('settings-wide')`));

// Seed rich state + a book content entry.
const seeded = await ev(`(async()=>{
  state.dishes = [{ id:'mig-dish-1', name:'迁移测试菜', cat:'测试', tags:['迁移'], ingredients:[{name:'土豆',amount:'2',unit:'个'}], steps:'切 5分钟\\n炒 10分钟', images:[] }];
  state.memos = [{ id:'mig-memo-1', title:'迁移备忘', content:'应被迁移的正文', fileName:'mig-memo.txt', path:'/mock/mig-memo.txt', uri:'', createdAt:1, updatedAt:1, tags:[] }];
  state.books = [{ id:'mig-book-1', name:'迁移书', format:'txt', size:12 }];
  await putBookContent('mig-book-1', '迁移书正文内容', '迁移书');
  state.pantry = [{ id:'p1', name:'库存土豆', qty:3, unit:'个', expireAt:'' }];
  state.shop = { budget:123, prices:{ '土豆':4.5 } };
  state.cookHistory = [{ id:'h1', dishId:'mig-dish-1', dishName:'迁移测试菜', date:'2026-12-18', at:'2026-12-18T10:00:00.000Z', servings:2 }];
  appCfg.nickname = '迁移用户';
  save(); saveCfg();
  return { dishes: state.dishes.length, memos: state.memos.length, nickname: appCfg.nickname };
})()`);
ok('seed migration state', seeded && seeded.dishes === 1 && seeded.memos === 1 && seeded.nickname === '迁移用户', JSON.stringify(seeded));

await ev(`openSettings('data')`); await sleep(350);
await ev(`document.querySelector('#migrationExport').click()`);
const exported = await waitUntil(`/迁移包已生成|打包失败/.test(document.querySelector('#migrationInfo')?.textContent || '')`, 8000);
ok('export button completes and updates info', exported && /迁移包已生成/.test(String(await ev(`document.querySelector('#migrationInfo').textContent`))), await ev(`document.querySelector('#migrationInfo')?.textContent || ''`));

const exp = await ev(`(()=>{ const m = window.__migrationMock; if(!m.lastZip) return {err:'no zip'}; const keys=Object.keys(window.fflate.unzipSync(m.lastZip)); const b=JSON.parse(m.lastBackupJson); return { keys, manifest:m.lastManifest, meta:m.lastMeta, backup:b, info:document.querySelector('#migrationInfo').textContent }; })()`);
ok('mock archive contains backup + media + memos + custom folders', exp && exp.keys.includes('backup.json') && exp.keys.includes('manifest.json') && exp.keys.includes('files/media/images/mock-dish.jpg') && exp.keys.includes('files/memos/mock-memo.txt') && exp.keys.includes('files/folders/memo/自定义备忘.txt') && exp.keys.includes('files/folders/books/sub/reading.txt') && exp.manifest.files.length === 4 && exp.manifest.folders.some(f=>f.kind==='memo') && exp.manifest.folders.some(f=>f.kind==='books'), JSON.stringify(exp && { keys: exp.keys, files: exp.manifest && exp.manifest.files && exp.manifest.files.length }).slice(0, 400));
ok('migration backup JSON is complete and media-file-free', exp && exp.backup && exp.backup.type === 'menu-full-backup' && exp.backup.checksum && String(exp.backup.checksum).length === 64 && exp.backup.migration && exp.backup.migration.format === 'MENU_MIGRATION_ARCHIVE' && exp.backup.mediaFiles.length === 0 && exp.backup.photoFiles.length === 0 && String(exp.backup.scope).includes('memos') && String(exp.backup.scope).includes('all-files') && exp.backup.dishes.some(d=>d.id === 'mig-dish-1') && exp.backup.memos.some(m=>m.id === 'mig-memo-1') && exp.backup.booksContent.some(b=>b.id === 'mig-book-1' && /迁移书正文内容/.test(b.content)) && exp.backup.appCfg && exp.backup.appCfg.nickname === '迁移用户' && exp.backup.pantry && exp.backup.pantry.length === 1 && exp.backup.shop && exp.backup.shop.budget === 123 && Array.isArray(exp.backup.cookHistory) && exp.backup.cookHistory.length >= 1, JSON.stringify(exp && exp.backup && { type: exp.backup.type, media: exp.backup.mediaFiles && exp.backup.mediaFiles.length, scope: exp.backup.scope, books: exp.backup.booksContent && exp.backup.booksContent.length }).slice(0, 400));
const integrity = await ev(`(async()=>{ try{ const b=JSON.parse(window.__migrationMock.lastBackupJson); await verifyBackupIntegrity(b); return true; }catch(e){ return String(e); } })()`);
ok('migration backup checksum verifies', integrity === true, String(integrity));

// Cancel picker -> no commit/cancel issues.
await ev(`window.__migrationMock.pickMode='cancel'; document.querySelector('#migrationImport').click()`);
const cancelDone = await waitUntil(`/已取消选择迁移包/.test(document.querySelector('#migrationInfo')?.textContent || '')`, 4000);
ok('cancelled picker leaves state untouched', cancelDone && (await ev(`window.__migrationMock.commitCalls.length`)) === 0, await ev(`document.querySelector('#migrationInfo')?.textContent || ''`));

// Invalid archive -> clear error, no crash.
await ev(`window.__migrationMock.pickMode='invalid'; document.querySelector('#migrationImport').click()`);
const invalidDone = await waitUntil(`/导入失败：不是 MenuApp 数据迁移包/.test(document.querySelector('#migrationInfo')?.textContent || '')`, 4000);
ok('invalid migration archive is rejected cleanly', invalidDone && (await ev(`window.__migrationMock.commitCalls.length`)) === 0, await ev(`document.querySelector('#migrationInfo')?.textContent || ''`));

// Tampered backup -> checksum failure, staging cancelled.
const cancelBefore = await ev(`window.__migrationMock.cancelCount`);
await ev(`window.__migrationMock.pickMode='tamper'; document.querySelector('#migrationImport').click()`);
const tamperDone = await waitUntil(`/导入失败.*校验和/.test(document.querySelector('#migrationInfo')?.textContent || '')`, 4000);
const cancelAfter = await ev(`window.__migrationMock.cancelCount`);
ok('tampered backup rejected by checksum and staging cancelled', tamperDone && cancelAfter === cancelBefore + 1 && (await ev(`window.__migrationMock.commitCalls.length`)) === 0, JSON.stringify({ tamperDone, cancelBefore, cancelAfter, info: await ev(`document.querySelector('#migrationInfo')?.textContent || ''`) }));

// Dismissing the confirm dialog via backdrop must resolve confirmDanger(false), cancel staging and release busy lock.
const cancelBeforeBackdrop = await ev(`window.__migrationMock.cancelCount`);
await ev(`window.__migrationMock.pickMode='ok'; document.querySelector('#migrationImport').click()`);
const confirmShown = await waitUntil(`document.querySelector('#modal')?.classList.contains('show') && !!document.querySelector('#cdOk')`, 4000);
await ev(`document.querySelector('#modal').click()`);
const backdropDone = await waitUntil(`/已取消导入迁移包/.test(document.querySelector('#migrationInfo')?.textContent || '')`, 4000);
const backdropState = await ev(`({ cancelCount:window.__migrationMock.cancelCount, commitCalls:window.__migrationMock.commitCalls.length, busy:migrationBusy, exportDisabled:document.querySelector('#migrationExport').disabled, importDisabled:document.querySelector('#migrationImport').disabled, modalOpen:document.querySelector('#modal').classList.contains('show'), bodyLocked:document.body.classList.contains('modal-open') })`);
ok('backdrop dismiss during import confirm cancels cleanly and unlocks buttons', confirmShown && backdropDone && backdropState && backdropState.cancelCount === cancelBeforeBackdrop + 1 && backdropState.commitCalls === 0 && !backdropState.busy && !backdropState.exportDisabled && !backdropState.importDisabled && !backdropState.modalOpen && !backdropState.bodyLocked, JSON.stringify(backdropState));

// Successful import: mutate current state first, confirm, wait for applyFullBackup reload.
await ev(`(async()=>{
  state.dishes = [{ id:'distractor', name:'当前干扰菜', cat:'测试', tags:[], ingredients:[], steps:'', images:[] }];
  state.memos = [{ id:'distractor-memo', title:'干扰备忘', content:'x', fileName:'x.txt', path:'/x.txt', uri:'', createdAt:1, updatedAt:1, tags:[] }];
  state.books = [];
  appCfg.nickname = '被覆盖用户';
  save(); saveCfg();
  window.__origConfirmDanger = confirmDanger;
  confirmDanger = async ()=>true;
  window.__migrationMock.pickMode = 'ok';
  document.querySelector('#migrationImport').click();
  return true;
})()`);
await sleep(2800);
// App reloads via location.reload after applyFullBackup; wait until booted.
const booted = await waitUntil(`typeof runPropertyTests === 'function' && !!document.querySelector('.seg') && Array.isArray(state.dishes)`, 6000);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true})()`);
  await sleep(400);
}
const restored = await ev(`(async()=>{ const b=await getBookContent('mig-book-1'); return { dishes: state.dishes.map(d=>({id:d.id,name:d.name})), memos: state.memos.map(m=>({id:m.id,title:m.title})), books: state.books.map(x=>({id:x.id,name:x.name})), bookContent: b && b.content, nickname: appCfg.nickname, pantry: (state.pantry||[]).map(x=>x.name), budget: state.shop && state.shop.budget, cookHistory: (state.cookHistory||[]).length }; })()`);
ok('successful import restores full state after reload', booted && restored && restored.dishes.some(d=>d.id==='mig-dish-1' && d.name==='迁移测试菜') && !restored.dishes.some(d=>d.id==='distractor') && restored.memos.some(m=>m.id==='mig-memo-1') && restored.books.some(b=>b.id==='mig-book-1') && restored.bookContent === '迁移书正文内容' && restored.nickname === '迁移用户' && restored.budget === 123 && restored.pantry.includes('库存土豆') && restored.cookHistory >= 1, JSON.stringify(restored).slice(0, 400));

// Static desktop smoke later checks native zip; here verify no uncaught JS errors during migration flow (reload clears CDP error list? errors array in Node persists).
const fatal = errors.filter(e => !/mojo|Mojo|net::ERR|Execution context was destroyed/i.test(e));
ok('no runtime exceptions during migration flows', fatal.length === 0, fatal.join(' | ').slice(0, 400));

const report = { startedAt: new Date().toISOString(), results, runtimeErrors: fatal };
fs.writeFileSync(path.join(artifacts, 'migration-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass) }, null, 2));
ws.close();
process.exitCode = results.some(r => !r.pass) ? 1 : 0;