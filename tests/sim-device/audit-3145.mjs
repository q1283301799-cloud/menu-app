// v3.157 回归：百度 token 设备级加密/旧明文迁移/清除、WebDAV HTTP 警示与远端轮转、P2P 每次确认、
// IndexedDB 回退记录、旧版 PBKDF2 120000 备份解密兼容、CrashReporter/PdfBookRenderer/BootId 门禁。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const port = Number(process.argv[2] || 9560);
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
await send('Page.navigate', { url: base + '/?audit3145=' + Date.now() });
await sleep(1500);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}

// 1. 百度 token 设备级加密 roundtrip（不落明文）
const tokEnc = await ev(`(async()=>{
  const ca = window.MenuCloudAdapters && MenuCloudAdapters.baidu;
  if(!ca) return { err: 'no MenuCloudAdapters' };
  const plain = 'baidu-token-secret-3145-中文';
  const pkg = await ca.encryptToken(plain);
  const dec = await ca.decryptToken(pkg);
  let tamper = false;
  try{ await ca.decryptToken({ ...pkg, data: pkg.data.slice(0, -4) + 'AAAA' }); }catch(_){ tamper = true; }
  return { magic: pkg && pkg.magic, iter: pkg && pkg.iterations, notPlain: !JSON.stringify(pkg).includes('secret-3145'), decOk: dec === plain, tamperRejected: tamper, hasSecret: !!localStorage.getItem('menu-device-secret-v1') };
})()`);
ok('baidu token encrypts with PBKDF2(250000)+AES-GCM and decrypts back, tamper rejected', tokEnc && tokEnc.magic === 'MENU_DEVICE_ENC_V1' && tokEnc.iter === 250000 && tokEnc.notPlain && tokEnc.decOk && tokEnc.tamperRejected && tokEnc.hasSecret, JSON.stringify(tokEnc));

// 2. 旧版明文 token 自动迁移并删除明文；点击清除按钮后本地无残留
const tokMig = await ev(`(async()=>{
  const c = appCfg; const ca = MenuCloudAdapters.baidu;
  const oldEnc = c.baiduTokenEnc, oldPlain = c.baiduAccessToken;
  delete c.baiduTokenEnc; c.baiduAccessToken = 'legacy-plain-token-3145';
  await ca.migrateLegacyToken();
  const migrated = { plainRemoved: !c.baiduAccessToken, hasEnc: !!(c.baiduTokenEnc && c.baiduTokenEnc.magic === 'MENU_DEVICE_ENC_V1'), notPlain: !JSON.stringify(c.baiduTokenEnc || {}).includes('legacy-plain-token'), dec: await ca.decryptToken(c.baiduTokenEnc), has: ca.hasSavedToken() };
  const btn = document.querySelector('#baiduTokenClear'); if(btn) btn.click();
  await new Promise(r=>setTimeout(r,30));
  const cleared = { enc: c.baiduTokenEnc, plain: c.baiduAccessToken, has: ca.hasSavedToken(), input: (document.querySelector('#baiduToken') || {}).value };
  if(oldEnc) c.baiduTokenEnc = oldEnc; else delete c.baiduTokenEnc;
  if(oldPlain) c.baiduAccessToken = oldPlain; else delete c.baiduAccessToken;
  if(typeof saveCfg === 'function') saveCfg();
  if(ca.refreshRemoteList) ca.refreshRemoteList(true).catch(()=>{});
  return { migrated, cleared };
})()`);
ok('legacy plaintext baidu token migrates to encrypted form and clear button removes both', tokMig && tokMig.migrated && tokMig.migrated.plainRemoved && tokMig.migrated.hasEnc && tokMig.migrated.notPlain && tokMig.migrated.dec === 'legacy-plain-token-3145' && tokMig.migrated.has && tokMig.cleared.enc === undefined && tokMig.cleared.plain === undefined && tokMig.cleared.has === false && tokMig.cleared.input === '', JSON.stringify(tokMig));

// 3. WebDAV HTTP 明文警示（红色警示条、危险分类、保存前二次确认、密码不进日志）
const wdHttp = await ev(`(()=>{
  const input = document.querySelector('#webdavUrl'), warn = document.querySelector('#webdavHttpWarn'), cb = document.querySelector('#webdavAllowHttp');
  if(!input || !warn) return { err: 'missing ui' };
  const oldAllow = cb.checked;
  cb.checked = false; input.value = 'http://192.168.1.50:5005/dav'; updateWebdavHttpWarn();
  const dangerShown = !warn.hidden && /凭据将以明文在局域网传输/.test(warn.textContent || '') && warn.classList.contains('http-danger');
  cb.checked = true; updateWebdavHttpWarn();
  const allowWarnShown = !warn.hidden && /已允许明文 HTTP/.test(warn.textContent || '') && input.classList.contains('http-danger-input');
  cb.checked = oldAllow;
  const dangerCheck = webdavHttpDanger('http://192.168.1.50:5005/dav') === true && webdavHttpDanger('https://nas.example.com/dav') === false && webdavHttpDanger('http://127.0.0.1:8080/dav') === false;
  input.value = 'https://nas.example.com/dav'; updateWebdavHttpWarn();
  const hiddenHttps = warn.hidden === true && !input.classList.contains('http-danger-input');
  return { dangerShown, allowWarnShown, dangerCheck, hiddenHttps };
})()`);
ok('WebDAV http:// shows red plaintext credential warning (and red input once allowed), https hides it', wdHttp && wdHttp.dangerShown && wdHttp.allowWarnShown && wdHttp.dangerCheck && wdHttp.hiddenHttps, JSON.stringify(wdHttp));

// 4. P2P 每次都要求确认，且文案包含 IP 可见、上传限速与停止做种
const p2p = await ev(`(async()=>{
  const orig = window.confirmDanger; const calls = [];
  window.confirmDanger = async (title, text, okLabel) => { calls.push({ title, text, okLabel }); return true; };
  try{ await ensureP2PWarning(); await ensureP2PWarning(); } finally { window.confirmDanger = orig; }
  return { n: calls.length, textOk: calls.every(c => /IP/.test(c.text) && /上传流量/.test(c.text) && /32 KB\\/s/.test(c.text) && /不做长期做种/.test(c.text)) };
})()`);
ok('P2P warning dialog shown on every start with IP/upload-limit/stop-seeding explanation', p2p && p2p.n === 2 && p2p.textOk, JSON.stringify(p2p));

// 5. IndexedDB 回退事件写入并在运行诊断显示
const idbRec = await ev(`(()=>{
  const old = localStorage.getItem('menu-idb-recovery-event-v1');
  recordIdbRecovery('chunk-integrity-fallback', 'self-test-3145');
  const evt = getIdbRecoveryEvent();
  const text = idbRecoveryText();
  if(typeof renderIdbRecoveryInfo === 'function') renderIdbRecoveryInfo();
  const el = document.querySelector('#idbRecoveryInfo');
  const shown = el && /最近恢复记录/.test(el.textContent || '') && /回退|已从/.test(el.textContent || '');
  if(old == null) localStorage.removeItem('menu-idb-recovery-event-v1'); else localStorage.setItem('menu-idb-recovery-event-v1', old);
  return { type: evt && evt.type, detail: evt && evt.detail, textOk: /回退|修复/.test(text || ''), shown: !!shown };
})()`);
ok('IndexedDB chunk fallback is recorded and visible in diagnostics card', idbRec && idbRec.type === 'chunk-integrity-fallback' && /self-test-3145/.test(idbRec.detail || '') && idbRec.textOk && idbRec.shown, JSON.stringify(idbRec));

// 6. 旧版 120000 次 PBKDF2 备份仍可解密；新版 250000 次加密写入参数
const legacyKdf = await ev(`(async()=>{
  const enc = new TextEncoder(); const salt = crypto.getRandomValues(new Uint8Array(16)); const iv = crypto.getRandomValues(new Uint8Array(12));
  const b64 = buf => { const u = new Uint8Array(buf); let s = ''; for(let i=0;i<u.length;i++) s += String.fromCharCode(u[i]); return btoa(s); };
  const material = await crypto.subtle.importKey('raw', enc.encode('pw-3145'), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name:'PBKDF2', salt, iterations:120000, hash:'SHA-256' }, material, { name:'AES-GCM', length:256 }, false, ['encrypt']);
  const cipher = await crypto.subtle.encrypt({ name:'AES-GCM', iv }, key, enc.encode('legacy-backup-payload-3145-中文'));
  const pkg = { magic:'MENU_WEBDAV_ENC_V1', salt:b64(salt.buffer), iv:b64(iv.buffer), data:b64(cipher) };
  const plain = await decryptTextWithPassword(pkg, 'pw-3145');
  const v2 = await encryptTextWithPassword('new-backup-payload-3145', 'pw-3145');
  const plain2 = await decryptTextWithPassword(v2, 'pw-3145');
  let wrong = false; try{ await decryptTextWithPassword(pkg, 'wrong-password'); }catch(_){ wrong = true; }
  return { plain, plain2, legacyNoIterParam: pkg.kdfIterations === undefined, v2Iter: v2.kdfIterations, v2fmt: v2.formatVersion, wrongRejected: wrong };
})()`);
ok('legacy 120000-iteration PBKDF2 backup decrypts on new version; new backup uses 250000 + formatVersion 2', legacyKdf && legacyKdf.plain === 'legacy-backup-payload-3145-中文' && legacyKdf.plain2 === 'new-backup-payload-3145' && legacyKdf.legacyNoIterParam && legacyKdf.v2Iter === 250000 && legacyKdf.v2fmt === 2 && legacyKdf.wrongRejected, JSON.stringify(legacyKdf));

// 7. 静态契约：远端轮转保留 3 份、原生 list/delete、拆分类、崩溃日志信息、任务 BOOT_ID、无密码日志、门禁脚本与 CI
const cloudSrc = read('android/app/assets/js/cloud-adapters.js');
const coreSrc = ['core-utils.js','app-core.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js','diagnostics.js','storage-overview.js','i18n-core.js','state-migration.js','backup-domain.js','file-migration.js','backup-webdav.js'].map(x => read('android/app/assets/js/' + x)).join('\n');
const mainSrc = read('android/app/src/com/dsh/menu/MainActivity.java');
const webdavSrc = read('android/app/src/com/dsh/menu/WebDavClient.java');
const baiduSrc = read('android/app/src/com/dsh/menu/BaiduNetdiskClient.java');
const taskSrc = read('android/app/src/com/dsh/menu/NativeTaskManager.java');
const crashSrc = read('android/app/src/com/dsh/menu/CrashReporter.java');
const pdfSrc = read('android/app/src/com/dsh/menu/PdfBookRenderer.java');
const nativePdfSrc = read('android/app/src/com/dsh/menu/NativePdfManager.java');
const ciSrc = read('.github/workflows/ci.yml');
ok('cloud adapters keep 3 remote snapshots and use timestamp names; native list/delete wired for WebDAV & Baidu',
  /REMOTE_KEEP = 3/.test(cloudSrc) && /function snapshotName/.test(cloudSrc) && /function pruneSnapshots/.test(cloudSrc) && /baiduNetdiskList/.test(mainSrc) && /baiduNetdiskDelete/.test(mainSrc) && /webdavList/.test(mainSrc) && /webdavDelete/.test(mainSrc) && /static String list/.test(webdavSrc) && /static String delete/.test(webdavSrc) && /list\(/.test(baiduSrc) && /delete\(/.test(baiduSrc));
ok('WebDAV rotation keeps 3 snapshots and never logs password', /pruneWebdavSnapshots/.test(coreSrc) && /webdavSnapshotName/.test(coreSrc) && !/log\.(info|warn|error)\([^\n]*\bpass\b/.test(coreSrc) && !/logInfo\([^\n]*password/i.test(cloudSrc));
ok('MainActivity split PdfBookRenderer/CrashReporter, CrashReporter records device/WebView/version/ABI, lines <= 6320',
  /NativePdfManager/.test(mainSrc) && /PdfBookRenderer/.test(nativePdfSrc) && /CrashReporter/.test(mainSrc) && /class PdfBookRenderer/.test(pdfSrc) && /class CrashReporter/.test(crashSrc) && /Build\.MODEL/.test(crashSrc) && /WebView|getDefaultUserAgent|webViewVersion/i.test(crashSrc) && /getAppVersion|versionName/i.test(crashSrc) && /ABI|SUPPORTED_ABIS/.test(crashSrc) && mainSrc.trimEnd().split(/\r?\n/).length <= 6320);
ok('NativeTaskManager task id includes per-process BOOT_ID and cleanup only removes finished running-safe tasks',
  /BOOT_ID/.test(taskSrc) && /SecureRandom/.test(taskSrc) && /newBootId/.test(taskSrc) && /nt_/.test(taskSrc) && /!\"running\"\.equals\(t\.state\)/.test(taskSrc) && /finishedAt > 0 && t\.finishedAt < cutoff/.test(taskSrc));
ok('blocking CI static gates wired (MainActivity budget / bare save / README sync / APK entries + 16KB)',
  /scripts\/check_static_gates\.py/.test(ciSrc) && /scripts\/sync_version\.py --check/.test(ciSrc) && /code_audit\.py --check/.test(ciSrc) && /no-backslash \+ 16KB alignment/.test(ciSrc));
ok('timer/accessibility + partial translation + desktop verified phase present',
  /prefers-reduced-motion/.test(read('android/app/assets/css/app.css')) && /prefers-contrast/.test(read('android/app/assets/css/app.css')) && /role="alert"/.test(read('android/app/assets/index.html')) && /部分翻译/.test(read('android/app/assets/index.html')) && /verified/.test(read('desktop/download.js')) && /SHA-256 校验通过/.test(coreSrc));

const failed = results.filter(r => !r.pass);
console.log(JSON.stringify({ suite: 'audit-3145.mjs', total: results.length, passed: results.length - failed.length, failed: failed.map(x => x.name) }, null, 2));
process.exit(failed.length ? 1 : 0);