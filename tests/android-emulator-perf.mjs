// v3.167 Android 模拟器真实 WebView 性能基线：冷启动、1200 菜品冷重载、首屏渲染、搜索首结果、内存 PSS/JS Heap。
// 由 CI emulator job 在 smoke 之后运行，结果写入 --perf-out 指定的 JSON 供 artifact 长期对比。
// 说明：这是 Android 14 x86_64 模拟器基线；低端真机矩阵仍需真机复测，不把模拟器结果冒充真机。
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const pkg = 'com.dsh.menu';
const adb = process.env.ADB || 'adb';
const outArg = process.argv.indexOf('--perf-out');
const outFile = outArg >= 0 ? process.argv[outArg + 1] : (process.env.ANDROID_PERF_OUT || 'android-perf-report.json');
const port = 19400 + (process.pid % 150);
const sleep = ms => new Promise(r => setTimeout(r, ms));
function sh(args, opts = {}) {
  return execFileSync(adb, args, { encoding: 'utf8', timeout: opts.timeout || 30000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
async function probeOnce(expression) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = list.find(t => t.type === 'page' && /127\.0\.0\.1:18765/.test(t.url)) || list.find(t => t.type === 'page' && /18765/.test(t.url)) || list.find(t => t.type === 'page');
  if (!target) throw new Error('no webview page target');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP open timeout')), 5000);
      ws.onopen = () => { clearTimeout(timer); resolve(); };
      ws.onerror = () => { clearTimeout(timer); reject(new Error('CDP failed')); };
    });
    const r = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP eval timeout')), 20000);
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
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    });
    if (r.exceptionDetails) throw new Error('page evaluate failed: ' + JSON.stringify(r.exceptionDetails).slice(0, 300));
    return r.result && r.result.value;
  } finally { try { ws.close(); } catch (_) { } }
}
async function findSocket() {
  let sock = '';
  for (let i = 0; i < 80; i++) {
    try {
      const net = sh(['shell', 'cat', '/proc/net/unix']);
      const line = net.split(/\r?\n/).find(l => l.includes('webview_devtools_remote'));
      if (line) sock = line.trim().split(/\s+/).pop().replace(/^@/, '');
    } catch (_) { }
    if (sock) break;
    await sleep(500);
  }
  if (!sock) throw new Error('WebView devtools socket not found');
  return sock;
}
async function main() {
  const report = { at: new Date().toISOString(), platform: 'android-emulator', device: {}, coldStart: {}, initial: {}, largeData: {}, memory: {}, thresholds: {}, errors: [] };
  try { report.device.model = sh(['shell', 'getprop', 'ro.product.model']); } catch (_) { }
  try { report.device.api = sh(['shell', 'getprop', 'ro.build.version.sdk']); } catch (_) { }
  try { sh(['shell', 'am', 'force-stop', pkg]); } catch (_) { }
  const startOut = sh(['shell', 'am', 'start', '-W', '-n', pkg + '/.MainActivity', '--ez', 'debug_webview', 'true'], { timeout: 60000 });
  const totalM = startOut.match(/TotalTime:\s*(\d+)/); const waitM = startOut.match(/WaitTime:\s*(\d+)/);
  report.coldStart.totalTimeMs = totalM ? Number(totalM[1]) : null;
  report.coldStart.waitTimeMs = waitM ? Number(waitM[1]) : null;
  const sock = await findSocket();
  sh(['forward', `tcp:${port}`, `localabstract:${sock}`]);
  try {
    let ready = null;
    for (let i = 0; i < 80; i++) {
      try {
        const raw = await probeOnce(`JSON.stringify({ ready:document.readyState, href:location.href, bootMs:Math.round(performance.now()), mods:{ MenuMedia:typeof window.MenuMedia, MenuDataHealth:typeof window.MenuDataHealth, ReleaseSignature:typeof window.ReleaseSignature }, dishes:(typeof state==='object'&&state&&Array.isArray(state.dishes))?state.dishes.length:-1 })`);
        const p = JSON.parse(raw);
        if (p.ready === 'complete' && p.mods && p.mods.MenuMedia === 'object' && p.mods.MenuDataHealth === 'object' && p.mods.ReleaseSignature === 'object') { ready = p; break; }
      } catch (_) { }
      await sleep(500);
    }
    if (!ready) throw new Error('app page not ready');
    report.initial = ready;
    try {
      await probeOnce(`(()=>{ const g=document.querySelector('#termsGate'); if(g && !g.hidden){ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); } return true; })()`);
    } catch (_) { }
    // WebView CDP 不暴露页面顶层 const DEF；在 Node 侧构造等价默认状态再写入 localStorage。
    const pad = n => String(n).padStart(4, '0');
    const cats = ['家常', '汤类', '主食', '凉菜', '烘焙', '素菜'];
    const ingPool = ['番茄', '鸡蛋', '土豆', '牛肉', '青椒', '洋葱', '豆腐', '鸡胸肉', '胡萝卜', '西兰花', '花生', '虾仁', '牛奶', '面粉', '香菇', '排骨'];
    const fixtureState = {
      version: 4, cats, dishes: Array.from({ length: 1200 }, (_, i) => ({
        id: 'perf_' + i, name: '性能菜品' + pad(i) + (i % 9 === 0 ? ' 番茄' : ''), cat: cats[i % cats.length], tags: ['家常', '快手'], images: [], url: '',
        steps: '1. 洗净切块\n2. 下锅翻炒 5 分钟\n3. 加盐调味出锅', video: null, rating: (i % 5) + 1, favorite: i % 11 === 0, servings: 2, defaultServings: 2,
        cookMinutes: 10 + (i % 60), difficulty: ['easy', 'medium', 'hard'][i % 3], cookCount: i % 25, lastCookedAt: '',
        ingredients: Array.from({ length: 8 }, (_, j) => ({ name: ingPool[(i + j) % ingPool.length], amount: (40 + j * 20) + 'g' })), syncAt: 0, syncDevice: ''
      })),
      plans: {}, memos: [], diary: [], wallImages: [], books: [], diet: { allergens: [], avoid: [] }, body: { profiles: {}, records: [] }, dietEvents: [],
      sync: { deviceId: '', tombstones: [] }, leftovers: [], cookingSession: null, music: [], pantry: [], pantryLog: [], leftoverLog: [],
      household: { leftoverDays: 2, expiryReminder: true, expiryTime: '09:00', soonDays: 3 }, cookHistory: [], profiles: [], reminders: [], expenses: [],
      banquets: [], drinks: [], drinkLog: [], priceHistory: {}, bookBookmarks: {}, shop: { budget: 0, prices: {} }
    };
    const fixtureJson = JSON.stringify(fixtureState);
    const seeded = await probeOnce(`(()=>{ localStorage.setItem('menu-app-v6', ${JSON.stringify(fixtureJson)}); return '${fixtureJson.length}'; })()`);
    report.largeData.fixture = { dishes: 1200, bytes: Number(seeded) };
    const reloadAt = Date.now();
    try { await probeOnce(`location.reload(); true`); } catch (_) { /* reload 会断开当前执行上下文 */ }
    let loaded = null;
    for (let i = 0; i < 120; i++) {
      try {
        const raw = await probeOnce(`JSON.stringify({ ready:document.readyState, dishes:(()=>{try{const s=JSON.parse(localStorage.getItem('menu-app-v6')||'{}');return Array.isArray(s.dishes)?s.dishes.length:-1;}catch(e){return -2;}})(), cards:document.querySelectorAll('#dishGrid .dish').length, hasRender:typeof window.renderDishes==='function', bootMs:Math.round(performance.now()), nav:(()=>{ const n=performance.getEntriesByType('navigation')[0]; return n?{ dcl:Math.round(n.domContentLoadedEventEnd), load:Math.round(n.loadEventEnd) }:{ dcl:0, load:0 }; })(), fcp:(()=>{ const p=(performance.getEntriesByType('paint')||[]).find(x=>x.name==='first-contentful-paint'); return p?Math.round(p.startTime):null; })() })`);
        const p = JSON.parse(raw);
        if (p.ready === 'complete' && p.dishes === 1200 && p.cards > 0 && p.hasRender) { loaded = p; break; }
      } catch (_) { }
      await sleep(500);
    }
    report.largeData.reloadWallMs = Date.now() - reloadAt;
    if (!loaded) throw new Error('large fixture did not load 1200 dishes');
    report.largeData.loaded = loaded;
    try {
      await probeOnce(`(()=>{ const g=document.querySelector('#termsGate'); if(g && !g.hidden){ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); } return true; })()`);
    } catch (_) { }
    const perfRaw = await probeOnce(`(()=>{
      const el = document.querySelector('#search');
      const renderTimes = [];
      if(typeof window.renderDishes === 'function'){
        for(let i=0;i<3;i++){ const t0=performance.now(); window.renderDishes(); const grid=document.querySelector('#dishGrid'); if(grid) grid.offsetHeight; renderTimes.push(Math.round((performance.now()-t0)*10)/10); }
      }
      let firstSearch = 0, searchHits = 0, uniqueHits = 0;
      if(el && typeof window.renderDishes === 'function'){
        el.value='性能菜品0000'; const t0=performance.now(); window.renderDishes(); const grid=document.querySelector('#dishGrid'); if(grid) grid.offsetHeight; firstSearch=Math.round((performance.now()-t0)*10)/10; searchHits=document.querySelectorAll('#dishGrid .dish').length;
        el.value='性能菜品1199'; window.renderDishes(); uniqueHits=document.querySelectorAll('#dishGrid .dish').length;
        el.value=''; window.renderDishes();
      }
      return JSON.stringify({ renderMs:renderTimes, firstSearchMs:firstSearch, searchHits, uniqueHits, cards:document.querySelectorAll('#dishGrid .dish').length, hasRender:typeof window.renderDishes === 'function', heapMB:(performance.memory && performance.memory.usedJSHeapSize)?Math.round(performance.memory.usedJSHeapSize/1048576*10)/10:-1 });
    })()`);
    Object.assign(report.largeData, JSON.parse(perfRaw));
    let meminfo = '';
    try { meminfo = sh(['shell', 'dumpsys', 'meminfo', pkg], { timeout: 20000 }); } catch (_) { }
    const pss = meminfo.match(/TOTAL PSS:\s+(\d+)/); const rss = meminfo.match(/TOTAL RSS:\s+(\d+)/);
    report.memory = { pssKb: pss ? Number(pss[1]) : null, rssKb: rss ? Number(rss[1]) : null, jsHeapMB: report.largeData.heapMB };
    report.thresholds = {
      coldStartTotalMs: 20000,
      largeReloadWallMs: 60000,
      firstRenderMs: 1500,
      firstSearchMs: 1500,
      pssKb: 1500000
    };
    const errs = [];
    if (!(report.coldStart.totalTimeMs > 0)) errs.push('cold start TotalTime missing');
    if (!report.largeData.fixture || report.largeData.fixture.dishes !== 1200) errs.push('fixture not 1200');
    if (!loaded || loaded.dishes !== 1200 || !loaded.hasRender) errs.push('1200 dishes not loaded');
    if (!(report.largeData.reloadWallMs <= report.thresholds.largeReloadWallMs)) errs.push('large reload wall > threshold: ' + report.largeData.reloadWallMs);
    if (!report.largeData.hasRender || !report.largeData.uniqueHits) errs.push('last fixture dish not searchable (renderDishes missing or fixture incomplete)');
    if (!report.largeData.renderMs || !report.largeData.renderMs.length || Math.max(...report.largeData.renderMs) > report.thresholds.firstRenderMs) errs.push('first render > threshold');
    if (!(report.largeData.firstSearchMs > 0 && report.largeData.firstSearchMs <= report.thresholds.firstSearchMs)) errs.push('first search > threshold: ' + report.largeData.firstSearchMs);
    if (!(report.memory.pssKb && report.memory.pssKb <= report.thresholds.pssKb)) errs.push('PSS > threshold: ' + report.memory.pssKb);
    report.ok = errs.length === 0;
    report.errors = errs;
  } finally {
    try { sh(['forward', '--remove', `tcp:${port}`]); } catch (_) { }
  }
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) { console.error('ANDROID PERF BASELINE FAILED: ' + report.errors.join('; ')); process.exit(1); }
  console.log('ANDROID PERF BASELINE PASSED -> ' + outFile);
}
main().catch(err => { console.error('ANDROID PERF BASELINE ERROR:', err.message || err); process.exit(1); });