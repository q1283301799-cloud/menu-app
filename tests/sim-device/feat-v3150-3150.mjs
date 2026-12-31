import { APP_VERSION } from '../_version.mjs';
// v3.157 新增回归：ESLint/checkJs 门禁、增长/历史数据始终分层写入 IndexedDB、字体子集、
// 8 语言自动补全字典（i18n-auto.js）与静态覆盖、EXE 自签名脚本与文档（如实说明自签名限制）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const port = Number(process.argv[2] || 9565);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 900) }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + detail}`); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = rel => fs.existsSync(path.join(root, rel));
const size = rel => exists(rel) ? fs.statSync(path.join(root, rel)).size : 0;

/* ---------------- 静态结构检查 ---------------- */
const indexSrc = read('android/app/assets/index.html');
const coreSrc = ['core-utils.js','storage-layer.js','app-core.js','tools-hub.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js','diagnostics.js','storage-overview.js','i18n-core.js','state-migration.js','backup-domain.js','file-migration.js'].map(x => read('android/app/assets/js/' + x)).join('\n');
const drinksSrc = read('android/app/assets/js/drinks-module.js');
const growthSrc = read('android/app/assets/js/v3148-module.js');
const ciYml = exists('.github/workflows/ci.yml') ? read('.github/workflows/ci.yml') : '';
const changelog = read('CHANGELOG.md');
const checklist = read('docs/REAL-DEVICE-CHECKLIST.md');
const privacy = read('docs/PRIVACY.md');
const pkg = exists('package.json') ? JSON.parse(read('package.json')) : {};
const autoPath = 'android/app/assets/js/i18n-auto.js';
const hasAuto = exists(autoPath);
const autoSrc = hasAuto ? read(autoPath) : '';
const splitSrc = (exists('android/app/assets/js/i18n-auto-keys.js') ? read('android/app/assets/js/i18n-auto-keys.js') : '') + '\n' + ['en','ja','ko','es','fr','de','ru'].map(l => exists('android/app/assets/js/i18n-auto-' + l + '.js') ? read('android/app/assets/js/i18n-auto-' + l + '.js') : '').join('\n');
ok('static: ESLint flat config + TypeScript checkJs config (含桌面) + npm qa scripts + CI gate',
  exists('eslint.config.mjs') && exists('tsconfig.checkjs.json') && exists('types/menu-globals.d.ts') &&
  pkg.scripts && pkg.scripts.lint === 'eslint .' && pkg.scripts.typecheck.includes('tsconfig.checkjs.json') && pkg.scripts.typecheck.includes('tsconfig.core.checkjs.json') && pkg.scripts.typecheck.includes('tsconfig.desktop.checkjs.json') && pkg.scripts.qa && exists('tsconfig.core.checkjs.json') && ['app-core.js','settings-theme.js','dish-list.js','dish-form.js','dish-crud.js','stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js'].every(x=>read('tsconfig.core.checkjs.json').includes(x)) &&
  !!pkg.devDependencies && pkg.devDependencies.eslint && pkg.devDependencies.typescript && exists('package-lock.json') &&
  ciYml.includes('npm ci') && ciYml.includes('npm run qa') && read('tsconfig.checkjs.json').includes('checkJs'),
  'lint/checkJs gate markers missing');
ok('static: forced growth IDB domains implemented in app-core; modules T() consult current LANG_DICTS first',
  coreSrc.includes('IDB_LAYER_FORCED_DOMAINS') && coreSrc.includes('idbHasForcedDomain') && coreSrc.includes('idbDomainHasData') &&
  coreSrc.includes("'priceHistory'") && coreSrc.includes("'drinkLog'") && coreSrc.includes("'pantryLog'") && coreSrc.includes("'cookHistory'") &&
  drinksSrc.includes('LANG_DICTS') && drinksSrc.includes('LANG_DICTS[lang]') && growthSrc.includes('LANG_DICTS[lang]') &&
  indexSrc.includes('/js/i18n-auto.js?v=' + APP_VERSION) && indexSrc.indexOf('/js/app-core.js?v=') < indexSrc.indexOf('/js/i18n-auto.js?v='),
  'IDB/i18n module markers missing');
ok('static: i18n-auto.js generated with all 7 target languages and offline note; subset fonts remain <= 2MB',
  hasAuto && autoSrc.includes('__menuLoadAutoI18n') && autoSrc.includes('离线') && size(autoPath) < 200 * 1024 &&
  ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'].every(l => exists('android/app/assets/js/i18n-auto-' + l + '.js')) && splitSrc.includes('__menuAutoI18nKeys') && splitSrc.includes('__menuAutoI18nValues') && splitSrc.includes('离线') &&
  exists('android/app/assets/fonts/noto-sans-sc.woff2') && exists('android/app/assets/fonts/lxgw-wen-kai.woff2') &&
  size('android/app/assets/fonts/noto-sans-sc.woff2') < 900 * 1024 && size('android/app/assets/fonts/lxgw-wen-kai.woff2') < 900 * 1024 &&
  exists('scripts/subset_fonts.py'),
  JSON.stringify({ auto: size(autoPath), noto: size('android/app/assets/fonts/noto-sans-sc.woff2'), lxgw: size('android/app/assets/fonts/lxgw-wen-kai.woff2') }));
ok('static: EXE self-sign script + public cert + CODE-SIGNING doc honestly state SmartScreen limitation',
  exists('scripts/sign_windows_exe.ps1') && exists('docs/menuapp-codesign-public.cer') && exists('docs/CODE-SIGNING.md') &&
  read('scripts/sign_windows_exe.ps1').includes('CreateSelfSigned') && read('docs/CODE-SIGNING.md').includes('自签名') &&
  read('docs/CODE-SIGNING.md').includes('不会消除 SmartScreen') && read('docs/CODE-SIGNING.md').includes('BA3893E5EFA4E44FB651B71EAB4503E75104D92D'),
  'code-signing artifacts missing');
ok('static: docs updated for current version (CHANGELOG / REAL-DEVICE-CHECKLIST / PRIVACY)',
  changelog.includes('## v' + APP_VERSION) && checklist.includes('## v' + APP_VERSION) && privacy.includes('v' + APP_VERSION) &&
  APP_VERSION === APP_VERSION, JSON.stringify({ ver: APP_VERSION }));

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
await send('Page.navigate', { url: base + '/?v3150=' + Date.now() });
await sleep(1200);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(2200);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}
await ev(`try{ backupCfg.auto = false; if(typeof window.stopAutoBackup === 'function') stopAutoBackup(); }catch(e){} true`);

const counts = await ev(`(async()=>{ const out={}; for(const l of ['en','ja','ko','es','fr','de','ru']){ await new Promise(res=>window.__menuLoadAutoI18n(l, res)); out[l] = LANG_DICTS[l] ? Object.keys(LANG_DICTS[l]).length : 0; } return { out, ver: typeof APP_VERSION !== 'undefined' ? APP_VERSION : (window.APP_VERSION_FALLBACK||'') }; })()`);
ok('boot: all 7 language dictionaries load on demand and merge with auto dictionary (>= 2500 keys each)',
  counts && counts.out && ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'].every(l => counts.out[l] >= 2500), JSON.stringify(counts));

/* ---------------- 1. 增长数据强制 IndexedDB 分层 ---------------- */
const lay = await ev(`(async()=>{
  state.priceHistory = { '测试食材': [{ date:'2026-12-23', price: 12.5, at: Date.now() }] };
  state.drinkLog = [{ id:'d3150', name:'测试饮品', ml:250, kcal:50, sugar:5, at: Date.now() }];
  state.bookBookmarks = { b1: [{ page:1, at: Date.now() }] };
  save('priceHistory');
  await new Promise(r=>setTimeout(r, 1000));
  if(typeof window.__menuFlushIdbLayer === 'function') await window.__menuFlushIdbLayer();
  await new Promise(r=>setTimeout(r, 500));
  const light = JSON.parse(localStorage.getItem(KEY) || '{}');
  return { layered: light.__idbLayered || null, hasPh: !!(light.priceHistory && light.priceHistory['测试食材']), hasDrink: Array.isArray(light.drinkLog) && light.drinkLog.length > 0, hasBook: !!(light.bookBookmarks && light.bookBookmarks.b1), info: typeof window.__menuIdbLayerInfo === 'function' ? window.__menuIdbLayerInfo() : null };
})()`);
ok('IDB growth: small growth/history domains are forced into IndexedDB chunks (localStorage keeps only metadata)',
  lay && lay.layered && Array.isArray(lay.layered.domains) && lay.layered.domains.includes('priceHistory') && lay.layered.domains.includes('drinkLog') &&
  lay.layered.domains.includes('bookBookmarks') && !lay.hasPh && !lay.hasDrink && !lay.hasBook && lay.info && lay.info.active === true,
  JSON.stringify(lay));

await send('Page.reload', { ignoreCache: true });
await sleep(2400);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}
const hydrated = await ev(`(()=>{ let ph=null, dl=null, bb=null; for(let i=0;i<20;i++){ try{ ph = state.priceHistory && state.priceHistory['测试食材'] && state.priceHistory['测试食材'][0] && state.priceHistory['测试食材'][0].price; dl = state.drinkLog && state.drinkLog.find(x=>x.id==='d3150'); bb = state.bookBookmarks && state.bookBookmarks.b1; }catch(e){} if(ph && dl && bb) break; } return { ph, dl: dl && dl.name, bb: !!(bb && bb.length), active: typeof window.__menuIdbLayerInfo==='function' ? window.__menuIdbLayerInfo() : null }; })()`);
ok('IDB growth: after reload growth data is hydrated back from IndexedDB unchanged',
  hydrated && hydrated.ph === 12.5 && hydrated.dl === '测试饮品' && hydrated.bb === true, JSON.stringify(hydrated));

/* ---------------- 2. 自动字典接入界面翻译 ---------------- */
const i18n = await ev(`(async()=>{
  await new Promise(res=>window.__menuLoadAutoI18n('es', res));
  const probeKey = Object.keys(LANG_DICTS.es).find(k => /[\\u4e00-\\u9fff]/.test(k) && LANG_DICTS.es[k] && LANG_DICTS.es[k] !== k);
  const probe = document.createElement('div'); probe.id = 'i18nProbe3150'; probe.textContent = probeKey; document.body.appendChild(probe);
  const old = appCfg.lang; appCfg.lang = 'es'; try{ applyLanguage(); }catch(e){}
  await new Promise(r=>setTimeout(r,30));
  const got = probe.textContent; probe.remove();
  const toastShown = (()=>{ try{ toast('保存'); const t=document.querySelector('.toast'); return t ? t.textContent : ''; }catch(e){ return ''; } })();
  appCfg.lang = old || 'zh-CN'; try{ applyLanguage(); }catch(e){}
  return { probeKey, expected: LANG_DICTS.es[probeKey], got, toastShown, esSave: LANG_DICTS.es['保存'] };
})()`);
ok('i18n runtime: applyLanguage translates arbitrary DOM text via merged dictionaries; toast uses current language',
  i18n && i18n.probeKey && i18n.got === i18n.expected && i18n.got !== i18n.probeKey && i18n.toastShown === i18n.esSave, JSON.stringify(i18n));

/* ---------------- 汇总 ---------------- */
const failed = results.filter(r => !r.pass);
console.log(`\n${failed.length ? 'FAILED' : 'ALL PASSED'} ${results.length - failed.length}/${results.length}`);
if (failed.length) { console.error('FAILED:', failed.map(f => f.name).join(' | ')); process.exit(1); }
ws.close();
process.exit(0);