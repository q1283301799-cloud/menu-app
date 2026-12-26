// v3.167 浏览器回归：本地备份/分享包加密、Ed25519 验签模块、备份恢复演练、存储健康趋势。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixtureDir = path.resolve(__dirname, '../../android/app/assets/media');
const fixtureFile = path.join(fixtureDir, '__drill_fixture.png');
const port = Number(process.argv[2] || 9580);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const errors = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 800) }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass ? '' : ' :: ' + String(detail).slice(0, 400))); };

const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => {
  const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), new Promise(res => setTimeout(() => res({ exceptionDetails: { text: 'evaluate timeout (30s)' } }), 30000))]);
  if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value;
};
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: base + '/?v3167=' + Date.now() });
await sleep(1300);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(2500);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}
await ev(`try{ backupCfg.auto = false; if(typeof window.stopAutoBackup === 'function') stopAutoBackup(); }catch(e){} true`);

const mods = await ev(`JSON.stringify({
  crypto: typeof window.MenuBackupCrypto, sig: typeof window.ReleaseSignature, health: typeof window.MenuDataHealth,
  nacl: typeof window.nacl, scripts: [...document.scripts].map(s=>s.getAttribute('src')||'').filter(x=>/tweetnacl|release-signature|backup-crypto|data-health|timer-core|settings-subnav-dom/.test(x))
})`);
const m = JSON.parse(mods);
ok('v3.167 modules loaded in app page', m.crypto === 'object' && m.sig === 'object' && m.health === 'object' && m.nacl === 'object' && m.scripts.length >= 6, mods);

const crypto = await ev(`(async()=>{
  const C = window.MenuBackupCrypto;
  const out = {};
  const plain = JSON.stringify({ hello:'世界', n:42 });
  const env = await C.encryptEnvelope(plain, 'correct-horse-8', { type:'menu-encrypted-backup', purpose:'full-backup' });
  out.encryptedFlag = C.isEncryptedText(JSON.stringify(env));
  out.noPlainLeak = JSON.stringify(env).indexOf('世界') < 0;
  out.roundtrip = (await C.decryptEnvelope(env, 'correct-horse-8')) === plain;
  out.iterations = env.kdfIterations === 250000 && env.kdf === 'PBKDF2-SHA256' && env.cipher === 'AES-GCM';
  let wrong = false; try{ await C.decryptEnvelope(env, 'wrong-password-9'); }catch(e){ wrong = /密码错误|损坏/.test(e.message); }
  out.wrongPasswordRejected = wrong;
  const tampered = JSON.parse(JSON.stringify(env));
  tampered.data = tampered.data.slice(0, -4) + (tampered.data.slice(-4) === 'AAAA' ? 'BBBB' : 'AAAA');
  let tamperedRej = false; try{ await C.decryptEnvelope(tampered, 'correct-horse-8'); }catch(e){ tamperedRej = true; }
  out.tamperedRejected = tamperedRej;
  let shortRej = false; try{ await C.encryptEnvelope(plain, 'short'); }catch(e){ shortRej = /8/.test(e.message); }
  out.shortPasswordRejected = shortRej;
  const share = await C.encryptShareText(JSON.stringify({ type:'menu-recipe-pack' }), 'share-pass-123', 'menu-pack');
  const shareObj = JSON.parse(share);
  out.shareEnvelope = shareObj.type === 'menu-encrypted-package' && shareObj.purpose === 'menu-pack' && C.isEncryptedObject(shareObj);
  out.shareRoundtrip = JSON.parse(await C.decryptEnvelope(shareObj, 'share-pass-123')).type === 'menu-recipe-pack';
  const cb = document.getElementById('sharePackEncrypt'); if(cb) cb.checked = false;
  const plainRes = await C.encryptForShareIfEnabled('plain-text', 'draft');
  out.shareEncryptOff = plainRes && plainRes.encrypted === false && plainRes.text === 'plain-text';
  return JSON.stringify(out);
})()`);
const c = crypto && crypto.__error ? { __error: crypto.__error } : JSON.parse(crypto || '{}');
ok('v3.167 backup/share encryption AES-GCM roundtrip, wrong password and tamper rejection',
  !c.__error && c.encryptedFlag && c.noPlainLeak && c.roundtrip && c.iterations && c.wrongPasswordRejected && c.tamperedRejected && c.shortPasswordRejected && c.shareEnvelope && c.shareRoundtrip && c.shareEncryptOff, JSON.stringify(c));

const sig = await ev(`(async()=>{
  const R = window.ReleaseSignature;
  const out = {};
  out.alg = R.algorithm === 'Ed25519';
  out.pub = R.publicKeyBase64 === '8zgyHslRP/OMzs8YuVsoHO8O1sUGItzbOYqGIUQ+yiQ=';
  const sums = 'a'.repeat(64) + '  menu-universal.apk\\n' + 'b'.repeat(64) + '  MenuApp-3.167.0-portable-x64.exe\\n';
  const map = R.parseSums(sums);
  out.parse = map['menu-universal.apk'] === 'a'.repeat(64) && map['MenuApp-3.167.0-portable-x64.exe'] === 'b'.repeat(64);
  out.assetLookup = R.hashForAsset(sums, 'menu-universal.apk') === 'a'.repeat(64) && R.hashForAsset(sums, 'missing.apk') === '';
  out.bogusRejected = (await R.verifyDetached(btoa(String.fromCharCode(...new Uint8Array(64))), sums)) === false;
  let missingSig = false;
  try{ await R.fetchSignedSums([{ name:'SHA256SUMS.txt', browser_download_url:'http://x/sums' }, { name:'menu-universal.apk', browser_download_url:'http://x/apk' }], async()=>sums); }
  catch(e){ missingSig = /签名文件|\.sig/.test(e.message); }
  out.missingSigRejected = missingSig;
  let emptyAssets = false;
  try{ await R.fetchSignedSums([], async()=>''); }catch(e){ emptyAssets = /SHA256SUMS/.test(e.message); }
  out.emptyAssetsRejected = emptyAssets;
  return JSON.stringify(out);
})()`);
const s = sig && sig.__error ? { __error: sig.__error } : JSON.parse(sig || '{}');
ok('v3.167 release signature parsing and fail-closed fetch without .sig',
  !s.__error && s.alg && s.pub && s.parse && s.assetLookup && s.bogusRejected && s.missingSigRejected && s.emptyAssetsRejected, JSON.stringify(s));

fs.mkdirSync(fixtureDir, { recursive: true });
fs.writeFileSync(fixtureFile, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
await ev(`(()=>{ if(!Array.isArray(state.dishes) || !state.dishes.length) throw new Error('no dish'); window.__drillOrigImages = state.dishes[0].images || []; state.dishes[0].images = ['/media/__drill_fixture.png']; return true; })()`);
let drillRaw;
try{ drillRaw = await ev(`(async()=>{
  const H = window.MenuDataHealth;
  const before = JSON.stringify(state.dishes);
  const report = await H.runBackupDrill({ silent:true });
  const hist = Array.isArray(appCfg.backupDrillHistory) ? appCfg.backupDrillHistory : [];
  const after = JSON.stringify(state.dishes);
  const ui = document.getElementById('backupDrillInfo') ? document.getElementById('backupDrillInfo').textContent : '';
  return JSON.stringify({
    ok: report.ok === true, errors: report.errors, checksumOk: report.checksumOk === true, mediaManifestOk: report.mediaManifestOk === true,
    tamper: report.tamperDetected, compared: report.entries.compared, mismatches: report.entries.mismatches, total: report.entries.total,
    histLen: hist.length, histLastOk: hist.length ? hist[hist.length - 1].ok : false, dataUnchanged: before === after, uiHasResult: /演练|通过|9|10|条/.test(ui)
  });
})()`); } finally {
  await ev(`(()=>{ try{ if(window.__drillOrigImages && state.dishes[0]) state.dishes[0].images = window.__drillOrigImages; delete window.__drillOrigImages; }catch(_e){} return true; })()`);
  try { fs.unlinkSync(fixtureFile); } catch (_e) { }
}
const d = drillRaw && drillRaw.__error ? { __error: drillRaw.__error } : JSON.parse(drillRaw || '{}');
ok('v3.167 backup restore drill (readonly sample, counts, checksum, media hash, tamper rejection, history)',
  !d.__error && d.ok && d.checksumOk && d.mediaManifestOk && d.tamper === 'yes' && d.compared >= 18 && Array.isArray(d.mismatches) && d.mismatches.length === 0 && d.histLen === 1 && d.histLastOk && d.dataUnchanged, JSON.stringify(d));

const health = await ev(`(async()=>{
  const H = window.MenuDataHealth;
  appCfg.storageHealthHistory = [];
  const sample = await H.captureStorageHealth({ silent:true });
  const hist1 = (appCfg.storageHealthHistory || []).length;
  await H.captureStorageHealth({ silent:true });
  const hist2 = (appCfg.storageHealthHistory || []).length;
  const sum = document.getElementById('storageHealthSummary');
  const trend = document.getElementById('storageHealthTrend');
  const out = {
    score: sample.score, hist1, hist2, hasFields: ['usedBytes','files','orphans','missing','duplicates','trash','categories'].every(k=>k in sample),
    sameDayReplaced: hist2 === 1, summary: sum ? sum.textContent : '', trend: trend ? trend.textContent : ''
  };
  H.clearStorageHealth();
  out.cleared = (appCfg.storageHealthHistory || []).length === 0;
  return JSON.stringify(out);
})()`);
const h = health && health.__error ? { __error: health.__error } : JSON.parse(health || '{}');
ok('v3.167 storage health sample + trend dedupe same day + render + clear',
  !h.__error && typeof h.score === 'number' && h.score >= 0 && h.score <= 100 && h.hist1 === 1 && h.sameDayReplaced && h.hasFields && /健康分/.test(h.summary) && h.cleared, JSON.stringify(h));

errors.push(...results.filter(r => !r.pass));
console.log(`\n[v3167 browser] ${results.filter(r => r.pass).length}/${results.length} passed`);
try { ws.close(); } catch (_e) { }
if (errors.length) { console.error('FAILED: ' + errors.map(e => e.name).join('; ')); process.exit(1); }
process.exit(0);