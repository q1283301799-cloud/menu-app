import { APP_VERSION } from '../_version.mjs';
// v3.142 深度审计 P0 回归：日记照片不删 / 备份轮转 IDB / 媒体逐文件 SHA-256 / WebDAV 新 KDF / 局域网 token 与游标校验。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 400) }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + detail}`); };

const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text }; return r.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: base + '/?audit3142=' + Date.now() });
await sleep(1500);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}

// 1. D01: 存储不足应急路径不再删除日记 Base64 照片，也不覆盖内存状态
const diaryRes = await ev(`(async()=>{
  const photo = 'data:image/png;base64,' + 'A'.repeat(64);
  state.diary = [{ id:'audit_d1', text:'keep', photos:[photo] }];
  const orig = safeLS.set.bind(safeLS); let calls = 0;
  safeLS.set = (k, v)=>{ if(k === KEY && calls++ === 0) return false; return orig(k, v); };
  try{
    save(); saveNow();
  } finally { safeLS.set = orig; }
  const saved = JSON.parse(safeLS.get(KEY) || '{}');
  return { memPhoto: state.diary && state.diary[0] && state.diary[0].photos && state.diary[0].photos[0], savedPhoto: saved.diary && saved.diary[0] && saved.diary[0].photos && saved.diary[0].photos[0] };
})()`);
ok('quota fallback preserves diary photo in memory and saved snapshot', diaryRes && diaryRes.memPhoto === 'data:image/png;base64,' + 'A'.repeat(64) && diaryRes.savedPhoto === diaryRes.memPhoto, JSON.stringify(diaryRes));

// 2. D02: 备份轮转不依赖 2MB 限制，写入 IndexedDB 备份槽并可校验
const backupRes = await ev(`(async()=>{
  const payload = JSON.stringify({ notes:'big-backup-test', pad:'x'.repeat(1024) });
  saveLastBackupAt = 0;
  await rotateBackupDeferred(payload);
  await new Promise(r=>setTimeout(r, 50));
  const db = await idbConn();
  const rec = await new Promise((res, rej)=>{ const tx=db.transaction(IDB_STORE,'readonly'); const rq=tx.objectStore(IDB_STORE).get(IDB_BACKUP_KEY); rq.onsuccess=()=>res(rq.result); rq.onerror=()=>rej(rq.error); });
  return { ok: !!(rec && rec.json === payload), checksumOk: !!(rec && rec.checksum === idbChecksum(rec.json)), bytes: rec && rec.bytes };
})()`);
ok('backup rotation writes checksummed IndexedDB slot without 2MB skip', backupRes && backupRes.ok && backupRes.checksumOk, JSON.stringify(backupRes));
// 2b. D02b: 轮转忙时再次传入新快照必须排队写入，不能直接丢弃导致备份一直停留在旧快照
const backupQueueRes = await ev(`(async()=>{
  const p1 = JSON.stringify({ notes:'older-backup', pad:'a'.repeat(512) });
  const p2 = JSON.stringify({ notes:'newest-backup', pad:'b'.repeat(512) });
  const r1 = rotateBackupDeferred(p1);
  const r2 = rotateBackupDeferred(p2);
  await Promise.all([r1, r2]);
  await new Promise(r=>setTimeout(r, 30));
  const db = await idbConn();
  const rec = await new Promise((res, rej)=>{ const tx=db.transaction(IDB_STORE,'readonly'); const rq=tx.objectStore(IDB_STORE).get(IDB_BACKUP_KEY); rq.onsuccess=()=>res(rq.result); rq.onerror=()=>rej(rq.error); });
  return { ok: !!(rec && rec.json === p2 && rec.checksum === idbChecksum(p2)), note: rec && rec.json && JSON.parse(rec.json).notes };
})()`);
ok('backup rotation queues newest snapshot while busy', backupQueueRes && backupQueueRes.ok, JSON.stringify(backupQueueRes));

// 3. D03: 媒体清单逐文件 SHA-256/大小/文件名/fileId 校验
const mediaRes = await ev(`(async()=>{
  const raw = 'audit-media-bytes';
  const buf = new TextEncoder().encode(raw).buffer;
  const data = arrayBufferToBase64(buf);
  const sha = await sha256BytesHex(buf);
  const rel = '图片/a.jpg';
  const fid = backupStableId(['diary','d1',rel].join('|'));
  const good = {
    manifest:{ files:[{ fileId:fid, originalName:'a.jpg', relativePath:rel, module:'diary', recordId:'d1', fileSize:buf.byteLength, sha256:sha }] },
    mediaFiles:[{ name:'a.jpg', relativePath:rel, module:'diary', recordId:'d1', data }]
  };
  const check = async obj => { try{ await window.__menuVerifyMediaManifest(obj); return 'ok'; }catch(e){ return String(e.message||e); } };
  const r = { good: await check(good) };
  const clone = o => JSON.parse(JSON.stringify(o));
  let bad = clone(good); bad.mediaFiles[0].data = bad.mediaFiles[0].data.slice(0,-2) + 'AA'; r.tamper = await check(bad);
  bad = clone(good); bad.mediaFiles[0].name = 'b.jpg'; r.name = await check(bad);
  bad = clone(good); bad.mediaFiles = []; r.missing = await check(bad);
  bad = clone(good); bad.manifest.files[0].fileSize = 999; r.size = await check(bad);
  bad = clone(good); bad.manifest.files[0].sha256 = '0'.repeat(64); r.sha = await check(bad);
  bad = clone(good); bad.mediaFiles.push(clone(bad.mediaFiles[0])); bad.manifest.files.push(clone(bad.manifest.files[0])); r.dup = await check(bad);
  return r;
})()`);
ok('media manifest verifies matching file', mediaRes && mediaRes.good === 'ok', JSON.stringify(mediaRes));
ok('media manifest rejects tampered data/name/missing/size/sha/duplicate', mediaRes && ['tamper','name','missing','size','sha','dup'].every(k => mediaRes[k] && mediaRes[k] !== 'ok'), JSON.stringify(mediaRes));

// 4. WebDAV AES-GCM v2 KDF + legacy compatibility metadata
const cryptoRes = await ev(`(async()=>{
  const enc = await encryptTextWithPassword('hello-audit', 'pw');
  const dec = await decryptTextWithPassword(enc, 'pw');
  let wrong = '';
  try{ await decryptTextWithPassword(enc, 'bad'); }catch(e){ wrong = String(e.message||e); }
  const tampered = JSON.parse(JSON.stringify(enc)); tampered.data = (tampered.data[0] === 'A' ? 'B' : 'A') + tampered.data.slice(1);
  let corrupt = '';
  try{ await decryptTextWithPassword(tampered, 'pw'); }catch(e){ corrupt = String(e.message||e); }
  return { dec, version: enc.formatVersion, iterations: enc.kdfIterations, saltLen: new Uint8Array(base64ToArrayBuffer(enc.salt)).length, ivLen: new Uint8Array(base64ToArrayBuffer(enc.iv)).length, wrong, corrupt };
})()`);
ok('WebDAV encryption roundtrip uses v2 KDF parameters', cryptoRes && cryptoRes.dec === 'hello-audit' && cryptoRes.version === 2 && cryptoRes.iterations === 250000 && cryptoRes.saltLen === 16 && cryptoRes.ivLen === 12, JSON.stringify(cryptoRes));
ok('WebDAV wrong password and tampered ciphertext fail distinctly', cryptoRes && /密码错误|损坏/.test(cryptoRes.wrong) && /密码错误|损坏/.test(cryptoRes.corrupt), JSON.stringify(cryptoRes));

// 5. static checks for sync token/cursor, conflict retention, redaction, versions
const modSrc = fs.readFileSync(path.join(root, 'android/app/assets/js/menu-modules.js'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'android/app/assets/js/menu-lan.js'), 'utf8');
ok('LAN sync sends token via header and checks HTTP/business ack before cursor', !/\/sync\?token=/.test(modSrc) && /X-Menu-Token/.test(modSrc) && /if\(!pushRes\.ok\) throw/.test(modSrc) && /pushAck\.ok !== true/.test(modSrc));
const javaSrc = fs.readFileSync(path.join(root, 'android/app/src/com/dsh/menu/LanSyncServer.java'), 'utf8');
ok('LAN server reads X-Menu-Token header, validates type/batchId and returns commit ack', /X-Menu-Token/.test(javaSrc) && /lastBatchId/.test(javaSrc) && /put\(\"committed\", true\)/.test(javaSrc) && /menu-lan-sync/.test(javaSrc));
ok('sync conflicts keep unresolved records and tombstones cap raised', /resolved:false/.test(modSrc) && /unresolved\.concat\(resolved\)/.test(modSrc) && /slice\(-5000\)/.test(modSrc));
const apiSrc = fs.readFileSync(path.join(root, 'android/app/assets/js/api-center.js'), 'utf8');
ok('API logs redact bearer/token/password values', /function redactSensitive/.test(apiSrc) && /Bearer \[REDACTED\]/.test(apiSrc) && /redactSensitive\(message/.test(apiSrc));
const pbSrc = fs.readFileSync(path.join(root, 'android/app/assets/js/platform-bridge.js'), 'utf8');
const msSrc = fs.readFileSync(path.join(root, 'android/app/assets/js/media-service.js'), 'utf8');
ok('module versions align with current app version', pbSrc.includes("const VERSION = '" + APP_VERSION + "'") && msSrc.includes("const VERSION = '" + APP_VERSION + "'"));

const failed = results.filter(r => !r.pass);
console.log(JSON.stringify({ suite: 'audit-3142.mjs', total: results.length, passed: results.length - failed.length, failed }, null, 2));
ws.close();
process.exit(failed.length ? 1 : 0);