import { APP_VERSION } from '../_version.mjs';
// v3.157 回归：自动备份退避/历史、同步冲突与时钟漂移、迁移步骤链、净化工具、拼音/别名搜索、
// 周计划锁定/拖拽、采购净需求/临期推荐、只读菜谱包 dryRun/二维码、CSV/Markdown 导入预览、
// core-utils/pantry-extras 拆分、缩略图 LRU、下载线程池、a11y/依赖/构建清单门禁。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const port = Number(process.argv[2] || 9570);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 1400) }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + detail}`); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const indexSrc = read('android/app/assets/index.html');
const coreSrc = read('android/app/assets/js/app-core.js');
const ciYml = read('.github/workflows/ci.yml');

const order = ['core-utils.js', 'diagnostics.js', 'storage-overview.js', 'i18n-core.js', 'sanitize-utils.js', 'search-utils.js', 'state-migration.js', 'app-core.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js', 'backup-domain.js','file-migration.js', 'pantry-extras.js', 'menu-pack.js', 'recipe-import.js'].map(f => indexSrc.indexOf('/js/' + f));
ok('static v3.157: core-utils/pantry-extras split, budgets lowered, new modules in checkJs and index order',
  order.every(x => x > 0) && order.every((x, i) => i === 0 || x > order[i - 1]) &&
  coreSrc.split('\n').length <= 3000 && read('scripts/check_static_gates.py').includes('APP_CORE_BUDGET = 3000') &&
  read('tsconfig.core.checkjs.json').includes('sync-safety.js') && read('tsconfig.core.checkjs.json').includes('menu-pack.js') && read('tsconfig.core.checkjs.json').includes('recipe-import.js') &&
  read('tsconfig.core.checkjs.json').includes('core-utils.js') && read('tsconfig.core.checkjs.json').includes('search-utils.js') &&
  read('android/app/assets/js/menu-modules.js').includes('window.MenuSyncSafety') && read('android/app/assets/js/state-migration.js').includes('MIGRATION_STEPS'),
  JSON.stringify({ order, lines: coreSrc.split('\n').length }));

ok('static v3.157: security/deps/a11y/reproducible-build/packaging gates wired',
  ciYml.includes('dependency_gate.py') && ciYml.includes('a11y_audit.py') && ciYml.includes('build_env_manifest.py') &&
  !/dependency-audit[\s\S]{0,200}continue-on-error/.test(ciYml) &&
  read('scripts/check_static_gates.py').includes('APP_CORE_BUDGET = 3000') &&
  (read('android/app/src/com/dsh/menu/LocalServer.java') + read('android/app/src/com/dsh/menu/ThumbCache.java')).includes('THUMB_MAX_FILES') && (read('android/app/src/com/dsh/menu/LocalServer.java') + read('android/app/src/com/dsh/menu/ThumbCache.java')).includes('pruneThumbs') &&
  read('android/app/src/com/dsh/menu/NativeDownloadManager.java').includes('DOWNLOAD_POOL') && read('android/app/src/com/dsh/menu/NativeDownloadManager.java').includes('SEGMENT_POOL') &&
  read('android/app/src/com/dsh/menu/MainActivity.java').includes('generateQrDataUrl') &&
  read('android/app/assets/js/cloud-adapters.js').includes('clearTokenMemory') && read('android/app/assets/js/backup-webdav.js').includes('clearWebdavSessionSecret') &&
  read('docs/REPRODUCIBLE-BUILDS.md').includes('build-env-manifest') && /## v3\.156 追加/.test(read('docs/REAL-DEVICE-CHECKLIST.md')) &&
  read('docs/CODE-SIGNING.md').includes('没有商业代码签名证书') && !!APP_VERSION,
  JSON.stringify({ ver: APP_VERSION }));

const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => { const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), new Promise(res => setTimeout(() => res({ exceptionDetails: { text: 'evaluate timeout (20s)' } }), 20000))]); if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text }; return r.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: base + '/?v3154=' + Date.now() });
await sleep(1400);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(2400);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}
await ev(`try{ backupCfg.auto = false; if(typeof window.stopAutoBackup === 'function') stopAutoBackup(); }catch(e){} true`);

const boot = await ev(`(()=>({
  scripts: [...document.scripts].map(s=>s.getAttribute('src')||'').filter(Boolean),
  mods: ['MenuSanitize','MenuSearch','MenuSyncSafety','MenuPack','MenuRecipeImport'].map(k=>[k, typeof window[k]]),
  auto: window.MenuAutoBackup ? { hist: Array.isArray(MenuAutoBackup.history()), retry: MenuAutoBackup.retryState() } : null
}))()`);
ok('runtime v3.157: all new modules loaded without startup exceptions',
  boot && boot.mods.every(x => x[1] === 'object') && boot.auto && boot.auto.hist === true &&
  boot.scripts.some(s => s.includes('/js/core-utils.js')) && boot.scripts.some(s => s.includes('/js/pantry-extras.js')) && errors.length === 0,
  JSON.stringify({ boot, errors }));

const pure = await ev(`(()=>{
  const S = window.MenuSanitize, Q = window.MenuSearch, Y = window.MenuSyncSafety;
  const san = S.safeFileName('a/b:c?.txt', 'x') === 'a_b_c_.txt' && !S.safeDirName('../x').includes('..') && S.safeRelativePath('../x', '') === '' && S.escapeHtml('<b>') === '&lt;b&gt;' && S.normalizeNewlines('a'+String.fromCharCode(13)+'b') === 'a'+String.fromCharCode(10)+'b';
  const search = Q.initials('土豆炖肉') === 'tddr' && Q.matchText('西红柿炒蛋', '番茄') === true && Q.matchText('红烧土豆', 'td') === true && Q.typoDistance('番茄', '番前') <= 1;
  const skew = Y.computeClockSkew(Date.now() + 60*60*1000, Date.now(), 10*60*1000) === -10*60*1000;
  const adjRaw = Y.adjustSyncAt(1798020000000, -10*60*1000); const adj = adjRaw === 1798020000000 - 600000;
  const conf = Y.normalizeConflictList([{ id:'c1', local:{name:'A'}, remote:{name:'B'} }]);
  const picked = Y.pickConflictVersion(conf[0], 'remote');
  return { san, search, skew, adj, confLen: conf.length, picked: picked && picked.name };
})()`);
ok('runtime v3.157: sanitize/search/sync-safety pure functions work (pinyin, alias, typo, clock skew)',
  pure && pure.san && pure.search && pure.skew && pure.adj && pure.confLen === 1 && pure.picked === 'B', JSON.stringify(pure));

const pack = await ev(`(async()=>{
  const before = state.dishes.length;
  const pkg = await MenuPack.buildPack([{ name:'只读测试菜', cat:'测试', tags:['家常'], ingredients:[{name:'土豆',amount:'1个'}], steps:'1. 切块\\n2. 炒熟', cookMinutes:10, difficulty:'easy', servings:2, images:[] }], '测试包');
  const dry = MenuPack.importPack(pkg, { dryRun:true });
  const afterDry = state.dishes.length;
  const compact = MenuPack.buildCompactQrPack(pkg.dishes, 1800);
  const text = JSON.stringify(compact);
  const parsed = MenuPack.parsePackText(text);
  const real = MenuPack.importPack(parsed, { dryRun:false });
  const added = state.dishes.find(d => d.name === '只读测试菜');
  const rollback = ()=>{ const i = state.dishes.findIndex(d=>d.name==='只读测试菜'); if(i>=0) state.dishes.splice(i,1); if(typeof save==='function') save('test'); };
  rollback();
  const csv = MenuRecipeImport.previewText('name,cat,ingredients,steps\\nCSV测试菜,家常,"土豆|1个","切块;炒熟"', 'test.csv');
  const md = MenuRecipeImport.previewText('# 标题\\n\\n## MD测试菜\\n\\n- 分类：家常\\n\\n### 食材\\n- 土豆 1个\\n\\n### 做法\\n1. 炒熟', 'test.md');
  return { before, dryAdded:dry.added, afterDry, compactLen:text.length, parsedType:parsed.type, realAdded:real.added, readOnly: !!(added && added.readOnlySource && added.readOnlySource.readOnly), csv: csv.dishes && csv.dishes.length, md: md.dishes && md.dishes.length, csvErr: csv.errors };
})()`);
ok('runtime v3.157: read-only menu-pack dryRun does not mutate; import marks readOnlySource; compact QR fits; CSV/MD preview works',
  pack && pack.dryAdded === 1 && pack.afterDry === pack.before && pack.parsedType === 'menu-pack' && pack.realAdded === 1 && pack.readOnly && pack.compactLen < 1900 && pack.csv === 1 && pack.md === 1,
  JSON.stringify(pack));

const ops = await ev(`(()=>{
  const today = TimeUtil.today();
  state.planLocks = [today];
  const blocked = isPlanLocked(today) === true;
  togglePlanLock(today);
  const unlocked = isPlanLocked(today) === false;
  state.dishes = [{ id:'d1', name:'土豆菜', cat:'家常', tags:[], ingredients:[{name:'土豆',amount:'2个'},{name:'牛肉',amount:'100g'}], steps:'炒', cookMinutes:10, difficulty:'easy', servings:2 }];
  state.pantry = [{ id:'p1', name:'土豆', qty:2, unit:'个', expireAt: TimeUtil.addDays ? TimeUtil.addDays(TimeUtil.today(), 2) : TimeUtil.today() }];
  appCfg.shopNetPantry = true;
  const net = computePantryNetAmounts('土豆', ['2个']);
  const rec = recommendExpiringDishes ? true : false;
  const att = MenuAutoBackup._recordAttempt(false, 'local', '测试失败', 1, Date.now()+30000);
  const hist = MenuAutoBackup.history();
  const retry = MenuAutoBackup.retryState();
  try{ clearAutoBackupRetry(); }catch(e){}
  backupCfg.attemptLog = []; backupCfg.lastAutoError = ''; try{ saveBackupCfg && saveBackupCfg(); }catch(e){}
  return { blocked, unlocked, covered: net.covered, net: net.net, rec, att, histLen: hist.length, lastOk: hist[hist.length-1] && hist[hist.length-1].ok, retryCount: retry.retryCount };
})()`);
ok('runtime v3.157: plan lock toggles; pantry net deduction covers stock; backup attempt history/retry state recorded',
  ops && ops.blocked && ops.unlocked && ops.covered === true && Array.isArray(ops.net) && ops.rec && ops.histLen >= 1 && ops.lastOk === false && ops.retryCount === 1,
  JSON.stringify(ops));

// 清理测试改动，避免影响后续 UI 套件
await ev(`(()=>{ try{ state.planLocks=[]; appCfg.shopNetPantry=false; if(typeof save==='function') save('test'); }catch(e){} return true; })()`);
ok('runtime v3.157: no uncaught exceptions during suite', errors.length === 0, JSON.stringify(errors));
const failed = results.filter(r => !r.pass);
if (failed.length) { console.error('FAILED:', failed.map(x => x.name + ' :: ' + x.detail).join('\n')); process.exit(1); }
console.log(`\nfeat-v3154: ${results.length} checks passed`);

process.exit(0);
