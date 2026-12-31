import { APP_VERSION } from '../_version.mjs';
// v3.157 回归：app-core 域拆分（diagnostics/storage-overview/i18n-core/backup-domain）+ 行数预算；
// i18n 质量门禁（术语表/占位符/噪声）、运行时缺失 key 回退/伪本地化/移动端截断审计；
// CI 全量无头日志、Gradle assembleDebug+lint、桌面便携包启动 smoke、依赖漏洞定期扫描；
// 发布前 release_audit / repo_size_audit / clean_clone_verify；运行时可观测与无障碍自动审计。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const port = Number(process.argv[2] || 9567);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 1200) }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + detail}`); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = rel => fs.existsSync(path.join(root, rel));

const indexSrc = read('android/app/assets/index.html');
const coreSrc = read('android/app/assets/js/app-core.js');
const diagSrc = read('android/app/assets/js/diagnostics.js');
const storSrc = read('android/app/assets/js/storage-overview.js');
const i18nSrc = read('android/app/assets/js/i18n-core.js');
const backupSrc = read('android/app/assets/js/backup-domain.js');
const ciYml = read('.github/workflows/ci.yml');
const desktopMain = ['main','ipc','backup','media','migration','download','update','smoke'].map(f=>read('desktop/'+f+'.js')).join('\n');
const publishSrc = read('scripts/publish_release.ps1');

const order = ['diagnostics.js', 'storage-overview.js', 'i18n-core.js', 'state-migration.js', 'app-core.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js', 'backup-domain.js','file-migration.js'].map(f => indexSrc.indexOf('/js/' + f));
ok('static v3.157: app-core split into diagnostics/storage-overview/i18n-core/backup-domain with load order and budgets',
  order.every(x => x > 0) && order.every((x, i) => i === 0 || x > order[i - 1]) &&
  diagSrc.includes('function redactDiagDeep') && i18nSrc.includes('function applyLanguage') &&
  storSrc.includes('function summarizeStorageLibrary') && backupSrc.includes('async function applyFullBackup') && read('android/app/assets/js/state-migration.js').includes('function migrateAndValidate') &&
  coreSrc.split('\n').length <= 3000 && read('scripts/check_static_gates.py').includes('APP_CORE_BUDGET = 3000') &&
  ['diagnostics.js', 'storage-overview.js', 'i18n-core.js', 'state-migration.js', 'backup-domain.js','file-migration.js'].every(f => read('tsconfig.core.checkjs.json').includes(f)) &&
  read('package.json').includes('tsconfig.core.checkjs.json'),
  JSON.stringify({ order, coreLines: coreSrc.split('\n').length }));

ok('static v3.157: i18n quality/release/repo/clean-clone gates wired into CI and publish',
  exists('scripts/i18n_quality.py') && exists('scripts/release_audit.py') && exists('scripts/repo_size_audit.py') && exists('scripts/clean_clone_verify.ps1') &&
  exists('docs/REPO-SIZE.md') && exists('.nvmrc') && read('package.json').includes('"engines"') &&
  ciYml.includes('i18n_quality.py') && ciYml.includes('release_audit.py') && ciYml.includes('repo_size_audit.py --check') &&
  ciYml.includes('headless-tests-log') && /actions\/upload-artifact@[0-9a-f]{40}/.test(ciYml) &&
  ciYml.includes('assembleDebug lintDebug') && ciYml.includes("! -name 'chrome-*'") && exists('android/settings.gradle') && ciYml.includes('verify_apk_permissions.py') && ciYml.includes('DESKTOP_SMOKE_OK') && ciYml.includes('dependency-audit') &&
  ciYml.includes('pip-audit') && ciYml.includes('npm audit') && ciYml.includes('--audit-level=high') &&
  desktopMain.includes('--smoke-test') && desktopMain.includes('DESKTOP_SMOKE_OK') &&
  publishSrc.includes('clean_clone_verify.ps1') && publishSrc.includes('i18n_quality.py') &&
  read('i18n/glossary.json').includes('深色模式') && read('i18n/glossary.json').includes('检查更新') &&
  !!APP_VERSION,
  JSON.stringify({ ver: APP_VERSION }));

/* ---------------- 连接页面 ---------------- */
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => { const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), new Promise(res => setTimeout(() => res({ exceptionDetails: { text: 'evaluate timeout (20s)' } }), 20000))]); if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text }; return r.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: base + '/?v3152=' + Date.now() });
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
  hasFns: ['redactDiagDeep','renderDiag','exportDiagnostics','summarizeStorageLibrary','renderStorageOverview','applyLanguage','buildFullBackupData','applyFullBackup','cloudBackup'].every(n=>typeof window[n] === 'function' || typeof eval(n) !== 'undefined'),
  perf: (typeof PERF !== 'undefined') ? { bootMs: Math.round(PERF.bootMs||0), longTasks: PERF.longTasks||0, maxLongTaskMs: Math.round(PERF.maxLongTaskMs||0) } : null,
  domNodes: document.querySelectorAll('*').length,
  cssBytes: [...document.querySelectorAll('link[rel=stylesheet]')].reduce((a,l)=>a+1,0)
}))()`);
console.log('[v3152-perf]', JSON.stringify(boot && { perf: boot.perf, domNodes: boot.domNodes, scripts: boot.scripts.filter(x=>x.includes('/js/')).length }));
ok('runtime v3.157: split modules loaded in order and core APIs available; startup performance sampled',
  boot && boot.scripts.some(s => s.includes('/js/diagnostics.js')) && boot.scripts.some(s => s.includes('/js/backup-domain.js')) &&
  boot.hasFns && boot.perf && boot.perf.bootMs > 0 && boot.perf.bootMs < 6000 && boot.domNodes > 100,
  JSON.stringify(boot));

// 运行时 i18n：缺失 key 回退中文、伪本地化、7 语言移动端文本截断审计
const i18nRun = await ev(`(async()=>{
  const missing = (function(){
    const orig = document.createElement('div'); orig.textContent = '不存在的界面键XYZ';
    document.body.appendChild(orig);
    const old = appCfg.lang; appCfg.lang = 'de'; applyLanguage();
    const out = orig.textContent;
    appCfg.lang = old; applyLanguage(); orig.remove();
    return out;
  })();
  const pseudo = (async()=>{
    const old = appCfg.lang; const prev = LANG_DICTS.pseudo;
    LANG_DICTS.pseudo = {};
    Object.keys(EN).forEach(k => { LANG_DICTS.pseudo[k] = '⟦' + EN[k] + '⟧'; }); LANG_DICTS.pseudo['编辑'] = '⟦Edit⟧';
    const el = document.createElement('button'); el.textContent = '编辑'; el.id = 'pseudoProbe'; document.body.appendChild(el);
    appCfg.lang = 'pseudo'; applyLanguage();
    const text = el.textContent;
    appCfg.lang = old || 'zh-CN'; if(prev === undefined) delete LANG_DICTS.pseudo; else LANG_DICTS.pseudo = prev; applyLanguage(); el.remove();
    return text;
  })();
  const overflow = {};
  const oldLang = appCfg.lang;
  for(const lang of ['en','ja','ko','es','fr','de','ru']){
    if(typeof window.__menuLoadAutoI18n === 'function' && !(window.__menuAutoI18nLoaded && window.__menuAutoI18nLoaded[lang])){
      await new Promise(res => window.__menuLoadAutoI18n(lang, res));
    }
    appCfg.lang = lang; applyLanguage();
    await new Promise(r=>setTimeout(r,80));
    const bad = [];
    const els = document.querySelectorAll('button, .btn, nav button, [role=button], label, h1, h2, .nav-btn');
    for(const el of els){
      const cs = getComputedStyle(el);
      if(cs.display === 'none' || cs.visibility === 'hidden' || !el.getClientRects().length) continue;
      const txt = (el.textContent || '').trim();
      if(!txt || txt.length < 2) continue;
      let anc = el.parentElement, ancScroll = false;
      while(anc && anc !== document.body){ const acs = getComputedStyle(anc); if(acs.overflowX === 'auto' || acs.overflowX === 'scroll' || acs.overflowX === 'hidden'){ ancScroll = true; break; } anc = anc.parentElement; }
      if(ancScroll) continue;
      if((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && el.scrollWidth > el.clientWidth) continue;
      if(el.scrollWidth > el.clientWidth + 2 && cs.whiteSpace !== 'nowrap') bad.push(txt.slice(0, 24));
      else if(el.scrollHeight > el.clientHeight + 4 && cs.overflowY === 'hidden') bad.push('V:' + txt.slice(0, 24));
      if(bad.length >= 8) break;
    }
    overflow[lang] = bad;
  }
  appCfg.lang = oldLang || 'zh-CN'; applyLanguage();
  const a11y = (function(){
    const missingName = [];
    document.querySelectorAll('button, [role=button], a[href]').forEach(el=>{
      const cs = getComputedStyle(el);
      if(cs.display === 'none' || cs.visibility === 'hidden' || !el.getClientRects().length) return;
      const name = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim();
      if(!name) missingName.push(el.id || el.className || el.tagName);
    });
    const inputs = [...document.querySelectorAll('input:not([type=hidden]), select, textarea')].filter(el => el.getClientRects().length && getComputedStyle(el).display !== 'none');
    const unlabeled = inputs.filter(el => {
      if(el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder')) return false;
      if(el.id && document.querySelector('label[for="' + el.id.replace(/"/g,'') + '"]')) return false;
      if(el.closest('label')) return false;
      return true;
    }).map(el => el.id || el.name || el.type || el.tagName);
    return { missingName: missingName.slice(0,10), unlabeled: unlabeled.slice(0,10), lang: document.documentElement.lang };
  })();
  return { missing, pseudo: await pseudo, overflow, a11y };
})()`);
ok('runtime v3.157: missing key falls back to zh text; pseudo localization translates and restores; mobile 7-lang truncation + a11y audit',
  i18nRun && !i18nRun.__error && i18nRun.missing === '不存在的界面键XYZ' &&
  typeof i18nRun.pseudo === 'string' && i18nRun.pseudo.startsWith('⟦') && i18nRun.overflow &&
  i18nRun.a11y && i18nRun.a11y.missingName.length === 0 && i18nRun.a11y.unlabeled.length === 0,
  JSON.stringify(i18nRun));

// 截断结果单独记录（不因个别历史深层页面截断阻塞发布，但要求无大面积溢出）
const overflowTotal = i18nRun && i18nRun.overflow ? Object.values(i18nRun.overflow).reduce((a, b) => a + b.length, 0) : 999;
ok('runtime v3.157: 7-language mobile button/label overflow stays within budget (<= 12 total)', overflowTotal <= 12,
  JSON.stringify(i18nRun && i18nRun.overflow));

const failed = results.filter(r => !r.pass);
console.log(`\n${failed.length ? 'FAILED' : 'ALL PASSED'} ${results.length - failed.length}/${results.length}`);
if (failed.length) { console.error('FAILED:', failed.map(f => f.name).join(' | ')); process.exit(1); }
ws.close();
process.exit(0);