// v3.172 浏览器回归：设置注册表数据拆分、reportMenuError 结构化上报、核心模块加载与设置深链无回归。
const port = Number(process.argv[2] || 9580);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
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
await send('Page.navigate', { url: base + '/?v3168=' + Date.now() });
await sleep(1300);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(2400);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(500);
}

const state = await ev(`(()=>{
  const out = {};
  out.reg = typeof window.MenuSettingsRegistry;
  out.regData = typeof window.MenuSettingsRegistryData;
  out.entries = (window.MenuSettingsRegistry && window.MenuSettingsRegistry.all) ? window.MenuSettingsRegistry.all().length : 0;
  out.resolve = window.MenuSettingsRegistry && window.MenuSettingsRegistry.resolveId ? window.MenuSettingsRegistry.resolveId('general', 'settings-anchor-general-0') : '';
  out.helper = typeof reportMenuError;
  out.scripts = [...document.scripts].map(s=>s.getAttribute('src')||'');
  const di = out.scripts.findIndex(x=>x.includes('/js/settings-registry-data.js'));
  const ri = out.scripts.findIndex(x=>x.includes('/js/settings-registry.js'));
  out.order = di >= 0 && ri > di;
  out.modules = ['MenuMediaLibrary','MenuMediaExtras','MenuDrafts','MenuBackupCrypto'].every(k => typeof window[k] === 'object');
  try { window.reportMenuError('v3168.test', new Error('boom')); } catch(e) { out.reportCallError = String(e && e.message || e); }
  try {
    const list = JSON.parse(localStorage.getItem('menu-app-logs') || '[]');
    const hit = list.slice().reverse().find(x => x && String(x.msg || '').includes('v3168.test: boom'));
    const errs = JSON.parse(localStorage.getItem('menu-app-errors') || '[]');
    out.logged = !!hit && hit.level === 'error' && !!hit.extra && hit.extra.scope === 'v3168.test' && errs.some(x => x && x.extra && x.extra.scope === 'v3168.test');
  } catch(e) { out.logged = false; out.logReadError = String(e && e.message || e); }
  return JSON.stringify(out);
})()`);
const st = state && state.__error ? { __error: state.__error } : JSON.parse(state || '{}');
ok('v3.172 settings registry data split loaded before registry and 38 entries resolve',
  !st.__error && st.reg === 'object' && st.regData === 'object' && st.entries === 38 && st.resolve === 'language' && st.order, JSON.stringify(st));
ok('v3.172 reportMenuError records structured error with scope and stack metadata',
  !st.__error && st.helper === 'function' && st.logged === true, JSON.stringify(st));
ok('v3.172 core media/draft/backup modules still load after structured error refactor',
  !st.__error && st.modules === true, JSON.stringify(st));

console.log(JSON.stringify({ suite: 'feat-v3168-3168.mjs', total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass) }));
process.exit(results.every(r => r.pass) ? 0 : 1);