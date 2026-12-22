import { APP_VERSION } from '../_version.mjs';
// v3.147 回归：备份工具拆分/恢复预览差异、远端保留 3/5/10 与校验标签、定时自动备份失败可见、
// OCR 懒加载（进入工具页/按需加载）、MainActivity 第二批拆分与门禁、云客户端错误分类、i18n/安全扫描清单。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const port = Number(process.argv[2] || 9561);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 600) }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + detail}`); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const lineCount = rel => read(rel).trimEnd().split(/\r?\n/).length;

const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text }; return r.result?.value; };
const waitFor = async (expr, tries = 80, gap = 100) => { for (let i = 0; i < tries; i++) { if (await ev(expr)) return true; await sleep(gap); } return false; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: base + '/?audit3146=' + Date.now() });
await sleep(1500);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}

// 1. 首屏不加载 Potato/OCR 静态脚本（懒加载）
const bootLazy = await ev(`({
  toolsLoaded: !!window.MenuOcr, potatoLoaded: typeof window.openPotatoGame === 'function',
  lazyTags: document.querySelectorAll('script[data-lazy-module]').length,
  backupTools: window.MenuBackupTools && window.MenuBackupTools.version
})`);
const indexSrc = read('android/app/assets/index.html');
ok('first paint loads BackupTools split module and does not statically load potato/OCR',
  bootLazy && !bootLazy.toolsLoaded && !bootLazy.potatoLoaded && bootLazy.lazyTags === 0 && bootLazy.backupTools === APP_VERSION && !/js\/potato-game\.js\?v=/.test(indexSrc) && !/js\/ocr-import\.js\?v=/.test(indexSrc) && /backup-tools\.js\?v=/.test(indexSrc) && indexSrc.indexOf('backup-tools.js') < indexSrc.indexOf('app-core.js'), JSON.stringify(bootLazy));

// 2. 备份预览/差异摘要（纯逻辑 + DOM 状态）
const prev = await ev(`(()=>{
  const p = window.MenuBackupTools.buildBackupPreview({
    dishes:[1,2,3], diary:[1], wallImages:[1,2], books:[1], music:[1,2], memos:[1,2,3,4],
    mediaFiles:[1,2,3,4], booksContent:[1,2], musicContent:[1], checksum:'abc', createdAt:'2026-12-22T00:00:00Z',
    manifest:{ appVersion:'3.147', backupVersion:2 }
  }, { dishes:[1], diary:[1,1], wallImages:[], books:[1,1], music:[], memos:[] });
  const text = window.MenuBackupTools.previewText(p);
  const r = buildRestorePreview({ dishes:[1,2], diary:[], mediaFiles:[1], checksum:'x' });
  const dom = (document.querySelector('#backupPreviewInfo')||{}).textContent || '';
  return { delta: p.delta, bak: p.backup, hasChecksum: p.hasChecksum, text, dom, signedPlus: /菜品：备份 3 道（当前 1，\\+2）/.test(text), deltaOk: p.delta.dishes===2 && p.delta.diary===-1 && p.delta.wall===2 && p.delta.memos===4 && p.backup.media===4, domUpdated: /完整性：校验和存在/.test(dom) && /菜品：备份 2 道/.test(dom) && r.preview.backup.dishes===2 };
})()`);
ok('restore preview computes counts/deltas and updates DOM summary before confirm', prev && prev.hasChecksum && prev.signedPlus && prev.deltaOk && prev.domUpdated, JSON.stringify(prev));

// 3. 远端保留数量 3/5/10 可配置 + 列表显示时间/大小/校验状态
const keepTest = await ev(`(()=>{
  const sel = document.querySelector('#remoteBackupKeep'); const cloud = window.MenuCloudAdapters && window.MenuCloudAdapters.baidu;
  if(!sel || !cloud) return { err:'missing ui/cloud' };
  const old = appCfg.remoteBackupKeep;
  sel.value = '5'; sel.dispatchEvent(new Event('change'));
  const k5 = cloud.remoteKeep(); const hint5 = (document.querySelector('#webdavKeepHint')||{}).textContent || '';
  sel.value = '10'; sel.dispatchEvent(new Event('change'));
  const k10 = cloud.remoteKeep();
  sel.value = '3'; sel.dispatchEvent(new Event('change'));
  const k3 = cloud.remoteKeep();
  const items = [{ name:'menu-backup-20261222-101010.enc.json', size:2048, mtime:'2026-12-22 10:10:10' }, { name:'menu-backup-20261221-101010.enc.json', size:1024, mtime:'2026-12-21 10:10:10' }];
  renderWebdavRemoteList(items);
  const html = (document.querySelector('#webdavRemoteList')||{}).innerHTML || '';
  if(old === undefined) delete appCfg.remoteBackupKeep; else appCfg.remoteBackupKeep = old;
  renderWebdavRemoteList([]);
  return { k3, k5, k10, hint5, htmlOk: /2\\.0 KB|2 KB|2\\.00 KB|2048/.test(html) && /2026-12-22 10:10:10/.test(html) && /校验：恢复时验证/.test(html) && /最新/.test(html) };
})()`);
const btSrc = read('android/app/assets/js/backup-tools.js');
ok('remote snapshot keep is configurable 3/5/10 and list shows time/size/checksum state', keepTest && keepTest.k3===3 && keepTest.k5===5 && keepTest.k10===10 && /最近 5 份/.test(keepTest.hint5 || '') && keepTest.htmlOk && /校验：已验证/.test(btSrc), JSON.stringify(keepTest));

// 4. 定时自动备份策略与失败可见（WebDAV 无会话密码 -> 明确失败且 UI 状态变红/role=alert）
const autoTest = await ev(`(async()=>{
  const oldAuto = backupCfg.auto, oldTarget = backupCfg.autoTarget, oldLast = backupCfg.lastAutoAt, oldPass = webdavSessionPass;
  const p1 = MenuBackupTools.autoBackupPolicy({ auto:true, autoIntervalMin:30, lastAutoAt: 1000 }, 1000 + 30*60000);
  const p2 = MenuBackupTools.autoBackupPolicy({ auto:true, autoIntervalMin:30, lastAutoAt: 1000 }, 1000 + 29*60000);
  backupCfg.auto = true; backupCfg.autoTarget = 'webdav'; backupCfg.lastAutoAt = 0;
  const pw = document.querySelector('#webdavPass'); if(pw) pw.value = '';
  const oldUrl = (document.querySelector('#webdavUrl')||{}).value || '', oldUser = (document.querySelector('#webdavUser')||{}).value || '';
  if(document.querySelector('#webdavUrl')) document.querySelector('#webdavUrl').value = 'https://nas.example.com/dav/';
  if(document.querySelector('#webdavUser')) document.querySelector('#webdavUser').value = 'tester';
  webdavSessionPass = '';
  const res = await window.MenuAutoBackup.runScheduled(true);
  if(document.querySelector('#webdavUrl')) document.querySelector('#webdavUrl').value = oldUrl;
  if(document.querySelector('#webdavUser')) document.querySelector('#webdavUser').value = oldUser;
  const st = document.querySelector('#autoBackupStatus');
  const out = { due: p1.due, notDue: !p2.due, interval: p1.intervalMin, target: p1.target, res, text: st ? st.textContent : '', role: st ? st.getAttribute('role') : '', cls: st ? st.className : '' };
  backupCfg.auto = oldAuto; backupCfg.autoTarget = oldTarget; backupCfg.lastAutoAt = oldLast; webdavSessionPass = oldPass;
  if(typeof saveBackupCfg === 'function') saveBackupCfg();
  return out;
})()`);
ok('scheduled auto-backup policy is due-aware and WebDAV missing-session-password failure is visible via alert status',
  autoTest && autoTest.due && autoTest.notDue && autoTest.interval===30 && autoTest.res===false && /WebDAV/.test(autoTest.text) && /密码/.test(autoTest.text) && autoTest.role==='alert', JSON.stringify(autoTest));

// 5. OCR 按需懒加载：调用 loader 后脚本注入并完成卡片注入
await ev(`window.loadMenuLazyModule('ocr')`);
const ocrReady = await waitFor(`!!(window.MenuOcr && document.querySelector('#ocrImportCard') && document.querySelector('#ocrPickBtn'))`, 80, 100);
ok('OCR module is lazily injected on demand and card appears after load', ocrReady);

// 6. 云客户端错误分类/重试提示（WebDAV JS + 原生占位类）
const errCls = await ev(`(async()=>{
  const a = classifyWebdavFailure('WebDAV 上传', 401, ''); const b = classifyWebdavFailure('WebDAV 列表', 404, ''); const c = classifyWebdavFailure('WebDAV 下载', 503, '');
  return { a, b, c, aNoRetry:/停止重试/.test(a) && /认证/.test(a), bNoRetry:/不存在/.test(b) && /停止重试/.test(b), cRetry:/稍后重试/.test(c) };
})()`);
const webdavJava = read('android/app/src/com/dsh/menu/WebDavClient.java');
const baiduJava = read('android/app/src/com/dsh/menu/BaiduNetdiskClient.java');
const cloudJs = read('android/app/assets/js/cloud-adapters.js');
ok('WebDAV/Baidu clients classify auth/not-found/retryable errors with user-facing retry hints',
  errCls && errCls.aNoRetry && errCls.bNoRetry && errCls.cRetry && /errorCategory/.test(webdavJava) && /retryable/.test(webdavJava) && /friendlyHttp/.test(webdavJava) && /errorCategory/.test(baiduJava) && /retryable/.test(baiduJava) && /withBaiduRetry/.test(cloudJs) && /classifyBaiduError/.test(cloudJs), JSON.stringify(errCls));

// 7. MainActivity 第二批拆分：辅助类存在且预算收紧，桥接方法仍保留
const mainSrc = read('android/app/src/com/dsh/menu/MainActivity.java');
const splits = {
  migration: lineCount('android/app/src/com/dsh/menu/NativeMigrationManager.java'),
  download: lineCount('android/app/src/com/dsh/menu/NativeDownloadManager.java'),
  music: lineCount('android/app/src/com/dsh/menu/NativeMusicManager.java'),
  p2p: lineCount('android/app/src/com/dsh/menu/NativeP2PManager.java'),
  backup: lineCount('android/app/src/com/dsh/menu/NativeBackupBridge.java'),
  alarm: lineCount('android/app/src/com/dsh/menu/NativeAlarmManager.java'),
  main: lineCount('android/app/src/com/dsh/menu/MainActivity.java'),
};
const helperSrc = ['NativeMigrationManager','NativeDownloadManager','NativeMusicManager','NativeP2PManager','NativeBackupBridge','NativeAlarmManager'].map(n => read(`android/app/src/com/dsh/menu/${n}.java`)).join('\n');
ok('MainActivity batch-2 split keeps main <= 4900 and each helper < 1500 with bridge methods intact',
  splits.main <= 4900 && splits.migration < 1500 && splits.download < 1500 && splits.music < 1500 && splits.p2p < 1500 && splits.backup < 1500 && splits.alarm < 1500 && /@JavascriptInterface\s+public void saveBackupToDocument/.test(mainSrc) && /@JavascriptInterface\s+public void saveWallPhotoTask/.test(mainSrc) && /@JavascriptInterface\s+public void downloadFile/.test(mainSrc) && /@JavascriptInterface\s+public void startP2PMagnet/.test(mainSrc) && /class NativeMigrationManager/.test(helperSrc) && /class NativeDownloadManager/.test(helperSrc) && /class NativeMusicManager/.test(helperSrc) && /class NativeP2PManager/.test(helperSrc) && /class NativeBackupBridge/.test(helperSrc) && /class NativeAlarmManager/.test(helperSrc), JSON.stringify(splits));

// 8. 静态门禁、i18n 清单、安全扫描、发布自动化/签名文档
const gates = read('scripts/check_static_gates.py');
const audit = read('scripts/code_audit.py');
const ci = read('.github/workflows/ci.yml');
const i18nDoc = fs.existsSync(path.join(root, 'docs/I18N-TODO.md')) ? read('docs/I18N-TODO.md') : '';
const secDoc = fs.existsSync(path.join(root, 'docs/SECURITY-SCAN.md')) ? read('docs/SECURITY-SCAN.md') : '';
const releaseScript = fs.existsSync(path.join(root, 'scripts/publish_release.ps1')) ? read('scripts/publish_release.ps1') : '';
ok('static gates lower MainActivity budget to 4900, helper budgets wired, i18n/security docs exist',
  /MAIN_BUDGET = 4900/.test(gates) && /MainActivity\.java': 4900/.test(audit) && /NativeMigrationManager\.java': 1500/.test(audit) && /部分翻译/.test(i18nDoc) && /未覆盖可见中文条目/.test(i18nDoc) && /依赖与安全扫描报告/.test(secDoc) && /Electron/.test(secDoc) && /libtorrent4j/.test(secDoc) && fs.existsSync(path.join(root, 'scripts/i18n_audit.py')) && fs.existsSync(path.join(root, 'scripts/security_scan.py')), JSON.stringify({ gates: /MAIN_BUDGET = 4900/.test(gates), i18n: i18nDoc.length, sec: secDoc.length }));

ok('release automation + signed-build documentation scripts present', /publish_release\.ps1/.test(releaseScript) || fs.existsSync(path.join(root, 'scripts/publish_release.ps1')), releaseScript.length);

const failed = results.filter(r => !r.pass);
console.log(JSON.stringify({ suite: 'audit-3146.mjs', total: results.length, passed: results.length - failed.length, failed: failed.map(x => x.name) }, null, 2));
process.exit(failed.length ? 1 : 0);