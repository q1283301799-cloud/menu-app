// v3.143 CI emulator gate: installs/launches APK, attaches to WebView via CDP and verifies
// that the fixed-origin local server, all JS modules, CSS and CSP are actually present.
import { execFileSync } from 'node:child_process';

const pkg = 'com.dsh.menu';
const adb = process.env.ADB || 'adb';
const expectVersion = process.argv.includes('--expect-version')
  ? process.argv[process.argv.indexOf('--expect-version') + 1]
  : '';
const apk = process.argv.slice(2).find(a => a.toLowerCase().endsWith('.apk')) || '';
const port = 19223 + (process.pid % 200);

function sh(args, opts = {}) {
  return execFileSync(adb, args, { encoding: 'utf8', timeout: opts.timeout || 30000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const expr = `(async()=>{
  const out = {
    href: location.href, ready: document.readyState,
    ver: (window.AndroidBridge && AndroidBridge.getAppVersion) ? String(AndroidBridge.getAppVersion()) : '',
    mods: { PlatformBridge: typeof window.PlatformBridge, MenuMedia: typeof window.MenuMedia, MenuDiary: typeof window.MenuDiary, MenuWall: typeof window.MenuWall, KitchenV4: typeof window.KitchenV4 },
    bridgeSaveWall: !!(window.AndroidBridge && AndroidBridge.saveWallPhoto),
    csp: !!document.querySelector('meta[http-equiv="Content-Security-Policy"]'),
    views: document.querySelectorAll('[data-view]').length,
    sheets: document.styleSheets.length
  };
  try { const r = await fetch('/js/wall-module.js?ci=' + Date.now()); out.wallStatus = r.status; out.wallLen = (await r.text()).length; } catch(e) { out.wallErr = String(e); }
  try { const r = await fetch('/css/app.css?ci=' + Date.now()); out.cssStatus = r.status; out.cssLen = (await r.text()).length; } catch(e) { out.cssErr = String(e); }
  return JSON.stringify(out);
})()`;

// A fresh WebView can reload once during first-run IndexedDB recovery, which destroys the
// execution context and may close the CDP websocket. Every probe therefore opens its own
// short-lived connection and tolerates disconnect/reload until the page reports ready.
async function probeOnce() {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = list.find(t => t.type === 'page' && /127\.0\.0\.1:18765/.test(t.url)) || list.find(t => t.type === 'page' && /18765/.test(t.url));
  if (!target) throw new Error('no page target on fixed origin http://127.0.0.1:18765');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP websocket open timeout')), 5000);
      ws.onopen = () => { clearTimeout(timer); resolve(); };
      ws.onerror = () => { clearTimeout(timer); reject(new Error('CDP websocket failed')); };
    });
    const r = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP evaluate timeout')), 12000);
      ws.onmessage = ev => {
        try {
          const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
          if (msg.id === 1) {
            clearTimeout(timer);
            if (msg.error) reject(new Error('Runtime.evaluate: ' + msg.error.message));
            else resolve(msg.result);
          }
        } catch (e) { clearTimeout(timer); reject(e); }
      };
      ws.onclose = () => { clearTimeout(timer); reject(new Error('CDP closed during reload')); };
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true } }));
    });
    if (r.exceptionDetails) throw new Error('page evaluate failed: ' + JSON.stringify(r.exceptionDetails).slice(0, 300));
    return { target, data: JSON.parse(r.result.value) };
  } finally {
    try { ws.close(); } catch (_) { }
  }
}

async function main() {
  if (apk) {
    console.log('installing', apk);
    console.log(sh(['install', '-r', apk], { timeout: 120000 }));
  }
  try { sh(['shell', 'am', 'force-stop', pkg]); } catch (_) { }
  sh(['shell', 'am', 'start', '-W', '-n', pkg + '/.MainActivity', '--ez', 'debug_webview', 'true'], { timeout: 60000 });
  let pid = '';
  for (let i = 0; i < 40; i++) {
    try { pid = sh(['shell', 'pidof', pkg]).split(/\s+/)[0]; } catch (_) { }
    if (pid) break;
    await sleep(500);
  }
  if (!pid) throw new Error('app process did not start');

  let sock = '';
  for (let i = 0; i < 40; i++) {
    try {
      const net = sh(['shell', 'cat', '/proc/net/unix']);
      const line = net.split(/\r?\n/).find(l => l.includes('webview_devtools_remote'));
      if (line) sock = line.trim().split(/\s+/).pop().replace(/^@/, '');
    } catch (_) { }
    if (sock) break;
    await sleep(500);
  }
  if (!sock) throw new Error('WebView devtools socket not found');
  sh(['forward', `tcp:${port}`, `localabstract:${sock}`]);
  const cleanup = () => { try { sh(['forward', '--remove', `tcp:${port}`]); } catch (_) { } };
  try {
    let last = null, lastError = '';
    for (let i = 0; i < 80; i++) {
      try {
        const { target, data } = await probeOnce();
        last = data; lastError = '';
        if (i < 3 || i % 10 === 0) console.log('probe', target.url, JSON.stringify(data));
        const modsOk = ['PlatformBridge', 'MenuMedia', 'MenuDiary', 'MenuWall', 'KitchenV4'].every(k => data.mods[k] === 'object');
        if (modsOk && (!expectVersion || data.ver === expectVersion || data.ver.startsWith(expectVersion + ' ')) && data.cssStatus === 200) break;
      } catch (e) {
        lastError = String(e && e.message || e);
      }
      await sleep(500);
    }
    if (!last) throw new Error('page probe did not complete: ' + (lastError || 'no response'));
    const errs = [];
    if (!/^http:\/\/127\.0\.0\.1:18765\//.test(last.href)) errs.push('unexpected origin: ' + last.href);
    if (expectVersion && last.ver !== expectVersion && !last.ver.startsWith(expectVersion + ' ')) errs.push(`version ${last.ver} != ${expectVersion}`);
    for (const [k, v] of Object.entries(last.mods)) if (v !== 'object') errs.push(`${k} missing (${v})`);
    if (!last.bridgeSaveWall) errs.push('AndroidBridge.saveWallPhoto missing');
    if (last.wallStatus !== 200 || !(last.wallLen > 1000)) errs.push('wall-module.js not served');
    if (last.cssStatus !== 200 || !(last.cssLen > 10000)) errs.push('app.css not served');
    if (!last.csp) errs.push('CSP meta missing');
    if (!(last.views > 3)) errs.push('main navigation not rendered');
    if (errs.length) throw new Error(errs.join('; '));
    console.log('ANDROID EMULATOR SMOKE PASSED');
  } finally {
    cleanup();
  }
}

main().catch(err => { console.error('ANDROID EMULATOR SMOKE FAILED:', err.message || err); process.exit(1); });