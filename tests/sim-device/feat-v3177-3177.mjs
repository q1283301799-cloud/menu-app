// v3.184 无头回归：非中文首次进入时 document.write 顺序加载 i18n-auto-keys.js + 语言数组文件，运行时正确合并 LANG_DICTS。
const port = Number(process.argv[2] || 9580);
const base = process.argv[3] || 'http://127.0.0.1:18780';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + detail}`); };
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => { const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), new Promise(res => setTimeout(() => res({ exceptionDetails: { text: 'evaluate timeout' } }), 20000))]); if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text }; return r.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: base + '/?v3177=' + Date.now() });
await sleep(1000);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','en'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(2400);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}
const en = await ev(`({ keys: Array.isArray(window.__menuAutoI18nKeys) ? window.__menuAutoI18nKeys.length : 0, loaded: !!(window.__menuAutoI18nLoaded && window.__menuAutoI18nLoaded.en), batch: LANG_DICTS.en && LANG_DICTS.en['批量删除'], search: LANG_DICTS.en && LANG_DICTS.en['搜索设置项…'], lang: typeof appCfg !== 'undefined' ? appCfg.lang : '' })`);
ok('首次英文进入：keys 表与 en 译文脚本按序加载并合并到 LANG_DICTS', en && en.keys > 3000 && en.loaded && en.batch === 'Batch delete' && !!en.search, JSON.stringify(en));
const ja = await ev(`(async()=>{ await new Promise(r=>window.__menuLoadAutoI18n('ja', r)); return { loaded: !!(window.__menuAutoI18nLoaded && window.__menuAutoI18nLoaded.ja), fail: LANG_DICTS.ja && LANG_DICTS.ja['网络失败'], keys: window.__menuAutoI18nKeys.length }; })()`);
ok('已加载 keys 后再切换日语只注入语言数组脚本并合并正确', ja && ja.loaded && ja.fail === 'ネットワークエラー' && ja.keys === en.keys, JSON.stringify(ja));
await ev(`(async()=>{ try{ if(typeof saveLocaleChoice==='function') saveLocaleChoice('zh-CN', false); }catch(e){} try{ appCfg.lang='zh-CN'; if(typeof saveCfg==='function') saveCfg(); }catch(e){} localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-follow','0'); localStorage.setItem('menu-locale-value','zh-CN'); return true; })()`);
await sleep(700);
await send('Page.reload', { ignoreCache: true });
await sleep(1800);
const zhRes = await ev(`({ hasKeys: Array.isArray(window.__menuAutoI18nKeys), hasEn: !!(window.__menuAutoI18nLoaded && window.__menuAutoI18nLoaded.en), lang: typeof appCfg !== 'undefined' ? appCfg.lang : '', val: localStorage.getItem('menu-locale-value'), scripts: [...document.querySelectorAll('script[src*=\"i18n-auto\"]')].map(s=>s.getAttribute('src')) })`);
ok('中文首屏不额外加载共享 key 表（懒加载保持）', zhRes && !zhRes.hasKeys && !zhRes.hasEn && zhRes.lang === 'zh-CN', JSON.stringify(zhRes));
const failed = results.filter(r => !r.pass);
console.log(`\n${failed.length ? 'FAILED' : 'ALL PASSED'} ${results.length - failed.length}/${results.length}`);
if (failed.length) process.exit(1);
ws.close();
process.exit(0);
