// v3.143 优化回归：IndexedDB v2 校验和 / schema v4 / 同步冲突双方快照协议。
// Usage: node v3139-optimizations.mjs <cdp-port> <base-url> <artifacts-dir>
import path from 'node:path';
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map(); const results = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text }; return r.result?.value; };
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 300) }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + detail}`); };
await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: base + '/?v3139=' + Date.now() });
await sleep(1500);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}
await ev(`scheduleSave(); saveNow(); true`);
await sleep(500);
const idb = await ev(`(async()=>{
  try{
    const db = await idbConn();
    const rec = await new Promise((res, rej)=>{ const tx=db.transaction(IDB_STORE,'readonly'); const rq=tx.objectStore(IDB_STORE).get(IDB_KEY); rq.onsuccess=()=>res(rq.result); rq.onerror=()=>rej(rq.error); });
    return { version: db.version, stores: Array.from(db.objectStoreNames), hasChecksum: !!(rec && rec.checksum), checksumOk: !!(rec && rec.checksum === idbChecksum(rec.json)), schema: rec && rec.schemaVersion, versionConst: DATA_VERSION };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('IndexedDB v2 stores (kv + chunks) and schema v4', idb && !idb.err && idb.version === 2 && idb.stores.includes('kv') && idb.stores.includes('chunks') && idb.schema === 4 && idb.versionConst === 4, JSON.stringify(idb));
ok('IndexedDB shadow checksum verifies', idb && !idb.err && idb.hasChecksum && idb.checksumOk, JSON.stringify(idb));
const sync = await ev(`(()=>{
  try{
    window.__menuSync.ensure();
    const orig = state.sync.conflicts ? state.sync.conflicts.slice() : [];
    state.sync.conflicts = [];
    state.memos = [{ id:'conf_remote_win', text:'local-old', syncAt:100, syncDevice:'dev_local' }];
    window.__menuSync.mergeArray('memos', [{ id:'conf_remote_win', text:'remote-new', syncAt:200, syncDevice:'dev_remote' }]);
    const a = { text: state.memos.find(x=>x.id==='conf_remote_win').text, c: state.sync.conflicts[state.sync.conflicts.length-1] };
    state.memos = [{ id:'conf_local_win', text:'local-new', syncAt:300, syncDevice:'dev_local' }];
    window.__menuSync.mergeArray('memos', [{ id:'conf_local_win', text:'remote-old', syncAt:250, syncDevice:'dev_remote' }]);
    const b = { text: state.memos.find(x=>x.id==='conf_local_win').text, c: state.sync.conflicts[state.sync.conflicts.length-1] };
    state.memos = [{ id:'conf_tie', text:'local-tie', syncAt:400, syncDevice:'dev_local' }];
    window.__menuSync.mergeArray('memos', [{ id:'conf_tie', text:'remote-tie', syncAt:400, syncDevice:'dev_remote' }]);
    const c = { text: state.memos.find(x=>x.id==='conf_tie').text, c: state.sync.conflicts[state.sync.conflicts.length-1] };
    state.memos = []; state.sync.conflicts = orig;
    return { a, b, c };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
ok('sync conflict remote newer wins and saves both snapshots', sync && !sync.err && sync.a.text === 'remote-new' && sync.a.c.kept === 'remote' && sync.a.c.local.text === 'local-old' && sync.a.c.remote.text === 'remote-new', JSON.stringify(sync));
ok('sync conflict local newer kept and remote snapshot recorded', sync && !sync.err && sync.b.text === 'local-new' && sync.b.c.kept === 'local' && sync.b.c.remote.text === 'remote-old', JSON.stringify(sync && sync.b));
ok('sync conflict tie keeps local and marks local-tie', sync && !sync.err && sync.c.text === 'local-tie' && sync.c.c.kept === 'local-tie' && sync.c.c.remote.text === 'remote-tie', JSON.stringify(sync && sync.c));
const queue = await ev(`(async()=>{
  const delayHeavy = saveDomainDelay(['history']);
  const delayCrit = saveDomainDelay(['memos']);
  const delayDefault = saveDomainDelay(['other']);
  save('wall'); save('history');
  const s1 = window.__saveQueueStats();
  save('memos');
  const s2 = window.__saveQueueStats();
  await new Promise(r=>setTimeout(r, 260));
  const s3 = window.__saveQueueStats();
  return { delayHeavy, delayCrit, delayDefault, s1, s2, s3 };
})()`);
ok('save domain queue merges domains and picks debounce priority', queue && queue.delayHeavy === 700 && queue.delayCrit === 120 && queue.delayDefault === 300 && queue.s1.queued.includes('wall') && queue.s1.queued.includes('history') && queue.s2.queued.includes('memos'), JSON.stringify(queue));
ok('save domain queue flushes and records last saved domains', queue && queue.s3.pending === false && queue.s3.queued.length === 0 && queue.s3.lastSaved.includes('wall') && queue.s3.lastSaved.includes('history') && queue.s3.lastSaved.includes('memos'), JSON.stringify(queue && queue.s3));
const failed = results.filter(r => !r.pass);
console.log(JSON.stringify({ suite: 'v3139-optimizations.mjs', total: results.length, passed: results.length - failed.length, failed }, null, 2));
ws.close();
process.exit(failed.length ? 1 : 0);