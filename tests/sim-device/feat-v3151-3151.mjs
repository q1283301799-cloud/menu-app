import { APP_VERSION } from '../_version.mjs';
// v3.157 回归：多语言按语言懒加载 + 术语表/缓存入库 + 核心 5 文件 checkJs + FileTreeUtils 拆分 +
// 数据安全卡片 IDB 恢复记录复制 + 诊断脱敏 + 发布门禁/CI 桌面打包 smoke。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const port = Number(process.argv[2] || 9566);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 900) }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + detail}`); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = rel => fs.existsSync(path.join(root, rel));
const size = rel => exists(rel) ? fs.statSync(path.join(root, rel)).size : 0;

const indexSrc = read('android/app/assets/index.html');
const loaderSrc = read('android/app/assets/js/i18n-auto.js');
const coreSrc = ['core-utils.js','storage-layer.js','app-core.js','tools-hub.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js','diagnostics.js','storage-overview.js','i18n-core.js','state-migration.js','backup-domain.js','file-migration.js'].map(x => read('android/app/assets/js/' + x)).join('\n');
const modulesSrc = read('android/app/assets/js/menu-modules.js');
const publishSrc = read('scripts/publish_release.ps1');
const ciYml = read('.github/workflows/ci.yml');
const crashSrc = read('android/app/src/com/dsh/menu/CrashReporter.java');
const mainSrc = read('android/app/src/com/dsh/menu/MainActivity.java');

ok('static v3.157: split i18n loader + 7 per-language files + glossary/cache + checks',
  size('android/app/assets/js/i18n-auto.js') < 200 * 1024 && loaderSrc.includes('__menuLoadAutoI18n') &&
  ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'].every(l => exists('android/app/assets/js/i18n-auto-' + l + '.js')) &&
  exists('android/app/assets/js/i18n-auto-keys.js') &&
  exists('i18n/glossary.json') && exists('i18n/translation-cache.json') && exists('scripts/build_i18n_auto.py') &&
  read('scripts/build_i18n_auto.py').includes("'--check'"),
  JSON.stringify({ loader: size('android/app/assets/js/i18n-auto.js') }));
ok('static v3.157: core checkJs config + zero warning lint gate covers 5 core files',
  exists('tsconfig.core.checkjs.json') && exists('types/menu-globals-core.d.ts') &&
  ['app-core.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js', 'kitchen-v4.js', 'menu-modules.js', 'cloud-adapters.js', 'api-center.js'].every(f => read('tsconfig.core.checkjs.json').includes(f)) &&
  read('package.json').includes('tsconfig.core.checkjs.json'),
  'core checkjs config missing');
ok('static v3.157: FileTreeUtils split + MainActivity budget lowered + CI javac fallback/desktop smoke',
  exists('android/app/src/com/dsh/menu/FileTreeUtils.java') && mainSrc.includes('FileTreeUtils.writeToTree') &&
  read('scripts/check_static_gates.py').includes('MAIN_BUDGET = 3750') &&
  exists('scripts/JavaSyntaxCheck.java') && exists('requirements-dev.txt') &&
  read('scripts/ci_check.py').includes('_javac_parse_check') && !read('scripts/ci_check.py').includes('javalang not installed, skipped') &&
  ciYml.includes('desktop-package-smoke') && ciYml.includes('dist-smoke/linux-unpacked/resources/assets/index.html') &&
  ciYml.includes('build_i18n_auto.py --from-cache --check'),
  'architecture/CI markers missing');
ok('static v3.157: publish blocking signature gate + data page recovery copy + diagnostic redaction',
  publishSrc.includes('$expectedExeThumbs') && publishSrc.includes('BA3893E5EFA4E44FB651B71EAB4503E75104D92D') &&
  publishSrc.includes('发布阻塞') && publishSrc.includes('push origin HEAD:main') && !publishSrc.includes('push_via_api.py') &&
  indexSrc.includes('id="dataSafetyRecovery"') && indexSrc.includes('id="copyIdbRecovery"') &&
  modulesSrc.includes('copyIdbRecoveryRecord') && (coreSrc + read('android/app/assets/js/diagnostics.js')).includes('function redactDiagDeep') &&
  crashSrc.includes('readArchive') && crashSrc.includes('sanitize(') &&
  mainSrc.includes('getDiagnosticCrashLog') && !!APP_VERSION,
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
await send('Page.navigate', { url: base + '/?v3151=' + Date.now() });
await sleep(1200);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(2200);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}
await ev(`try{ backupCfg.auto = false; if(typeof window.stopAutoBackup === 'function') stopAutoBackup(); }catch(e){} true`);

const lazy = await ev(`(async()=>{
  const initialDe = Object.keys(LANG_DICTS.de || {}).length;
  const initialLoaded = Object.keys(window.__menuAutoI18nLoaded || {});
  await new Promise(res => window.__menuLoadAutoI18n('de', res));
  const loadedDe = Object.keys(LANG_DICTS.de || {}).length;
  const terms = { edit: LANG_DICTS.de['编辑'], export: LANG_DICTS.de['导出'], clear: LANG_DICTS.de['清空'], copyRec: LANG_DICTS.de['复制恢复记录'] };
  const loadedAfter = Object.keys(window.__menuAutoI18nLoaded || {});
  return { initialDe, initialLoaded, loadedDe, terms, loadedAfter };
})()`);
ok('runtime v3.157: non-current language not loaded initially, then loads on demand and applies glossary terms',
  lazy && lazy.initialDe < 600 && lazy.loadedDe >= 2500 && lazy.terms && lazy.terms.edit === 'Bearbeiten' &&
  lazy.terms.export === 'Exportieren' && lazy.terms.clear === 'Leeren' && !!lazy.terms.copyRec && lazy.loadedAfter && lazy.loadedAfter.includes('de'),
  JSON.stringify(lazy));

const switchLang = await ev(`(async()=>{
  const old = appCfg.lang;
  appCfg.lang = 'ru';
  applyLanguage();
  for(let i=0;i<40;i++){ await new Promise(r=>setTimeout(r,100)); if(window.__menuAutoI18nLoaded && window.__menuAutoI18nLoaded.ru) break; }
  await new Promise(r=>setTimeout(r,60));
  const res = { loadedRu: !!(window.__menuAutoI18nLoaded && window.__menuAutoI18nLoaded.ru), exportRu: LANG_DICTS.ru && LANG_DICTS.ru['导出'], editRu: LANG_DICTS.ru && LANG_DICTS.ru['编辑'] };
  appCfg.lang = old || 'zh-CN'; try{ applyLanguage(); }catch(e){}
  return res;
})()`);
ok('runtime v3.157: switching appCfg.lang + applyLanguage auto-loads that language dictionary',
  switchLang && switchLang.loadedRu && switchLang.exportRu === 'Экспорт' && switchLang.editRu === 'Изменить', JSON.stringify(switchLang));

const diag = await ev(`(()=>{
  const rec = document.querySelector('#dataSafetyRecovery');
  const copyBtn = document.querySelector('#copyIdbRecovery');
  const red = window.__menuRedactDiagnostics({ a:'token=secret123&x=1', b:'Bearer abc.def.ghi', c:'/data/user/0/com.dsh.menu/files/secret.txt', d:'password=p@ss' }, 0);
  return { recText: rec ? rec.textContent : '', hasCopy: !!(copyBtn && typeof copyBtn.onclick === 'function'), red };
})()`);
ok('runtime v3.157: data safety page shows IDB recovery record with copy button; diagnostics redact token/Bearer/paths',
  diag && diag.recText && diag.hasCopy && diag.red && !JSON.stringify(diag.red).includes('secret123') &&
  !JSON.stringify(diag.red).includes('abc.def.ghi') && !JSON.stringify(diag.red).includes('/files/secret.txt') &&
  !JSON.stringify(diag.red).includes('p@ss'), JSON.stringify(diag));

const failed = results.filter(r => !r.pass);
console.log(`\n${failed.length ? 'FAILED' : 'ALL PASSED'} ${results.length - failed.length}/${results.length}`);
if (failed.length) { console.error('FAILED:', failed.map(f => f.name).join(' | ')); process.exit(1); }
ws.close();
process.exit(0);