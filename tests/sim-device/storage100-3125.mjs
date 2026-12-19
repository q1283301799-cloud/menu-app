// v3.125 大容量存储（100GB 级）前端能力与稳定性回归。
// 覆盖：100GiB 库容量汇总、100GB 单文件/120GB 总量/50000 文件上限、TB 显示、迁移进度心跳与超时重置。
// Usage: node storage100-3125.mjs <cdp-port> <base-url> <artifacts-dir>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const artifacts = process.argv[4] || path.join(__dirname, 'artifacts');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const errors = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail });
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value;
};
await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; }, vibrate(){ return true; },
    scheduleReminder(){ return true; }, cancelAllReminders(){}, requestNotificationPermission(){ return true; }, testReminderNotification(){ return true; },
    updateWidget(){}, setKeepScreenOn(){}, saveFileEx(){ return true; }
  };
` });
await send('Page.navigate', { url: base + '/?storage100=' + Date.now() });
await sleep(1200);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1800);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}

const data = await ev(`(async()=>{
  try{
    const GiB = 1024*1024*1024, MiB = 1024*1024;
    const limits = { file: STORAGE_MIGRATION_MAX_FILE, total: STORAGE_MIGRATION_MAX_TOTAL, files: STORAGE_MIGRATION_MAX_FILES };
    // 100GiB 媒体/文档库：120 个 512MiB 视频（60GiB）+ 256 个 160MiB 文档（40GiB）
    const videos = Array.from({length:120}, (_,i)=>({name:'video_'+i+'.mp4', type:'video', size:512*MiB}));
    const docs = Array.from({length:256}, (_,i)=>({name:'doc_'+i+'.pdf', type:'document', size:160*MiB}));
    const t0 = performance.now();
    const lib = summarizeStorageLibrary(videos.concat(docs));
    const libMs = performance.now() - t0;
    const single100 = summarizeStorageLibrary([{name:'huge.mp4', type:'video', size:100*GiB}]);
    const overSingle = summarizeStorageLibrary([{name:'over.mp4', type:'video', size:100*GiB + 1}]);
    const overTotal = summarizeStorageLibrary(Array.from({length:13}, (_,i)=>({name:'t'+i+'.mp4', type:'video', size:10*GiB})));
    const many = summarizeStorageLibrary(Array.from({length:50005}, (_,i)=>({name:'f'+i+'.txt', type:'document', size:1})));
    const budget = storageBudgetCheck(100*GiB, 150*GiB);
    const budgetLow = storageBudgetCheck(100*GiB, 60*GiB);
    const tb = summarizeStorageLibrary([{name:'a.pdf', type:'document', size:1024*GiB}]);
    const fmt = { g100: fmtSize(100*GiB), tb1: fmtSize(1024*GiB), g60: fmtSize(60*GiB) };
    const progressText = migrationProgressText({phase:'verify', done:50*GiB, total:100*GiB, current:'a.mp4'}, '正在校验迁移包');
    const progressNoTotal = migrationProgressText({phase:'export', done:5*MiB, total:0, current:'b.mp4'}, '正在写入迁移包');
    const prog = await (async()=>{
      const got = [];
      const p = migrationWaitOnce('__tDone3125', 160, '测试', '__tProg3125', x=>got.push(x));
      await new Promise(r=>setTimeout(r,100));
      window.__tProg3125(JSON.stringify({phase:'verify',done:10,total:100,current:'a'}));
      await new Promise(r=>setTimeout(r,100));
      window.__tProg3125(JSON.stringify({phase:'verify',done:50,total:100,current:'b'}));
      await new Promise(r=>setTimeout(r,100));
      window.__tDone3125('OK');
      const res = await p;
      return { res, events: got.length, cleaned: typeof window.__tProg3125 === 'undefined' };
    })();
    return { limits, lib, libMs, single100, overSingle, overTotal, many, budget, budgetLow, tb, fmt, progressText, progressNoTotal, prog, tbText: fmtSize(tb.totalBytes) };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);

if (!data || data.err) {
  ok('storage100 evaluation runs without exception', false, data && data.err);
} else {
  const GiB = 1024 ** 3;
  ok('migration single-file cap is 100GiB', data.limits.file === 100 * GiB, JSON.stringify(data.limits));
  ok('migration total cap is 120GiB', data.limits.total === 120 * GiB, JSON.stringify(data.limits));
  ok('migration file count cap is 50000', data.limits.files === 50000, JSON.stringify(data.limits));
  ok('100GiB library counts 376 files', data.lib.totalFiles === 376, JSON.stringify(data.lib));
  ok('100GiB library sums exactly 100GiB', data.lib.totalBytes === 100 * GiB, JSON.stringify(data.lib));
  ok('100GiB library splits 60GiB video + 40GiB document', data.lib.videoBytes === 60 * GiB && data.lib.documentBytes === 40 * GiB, JSON.stringify(data.lib));
  ok('100GiB library is fully migration-eligible (120GiB cap)', data.lib.migrationEligibleFiles === 376 && data.lib.migrationEligibleBytes === 100 * GiB && data.lib.migrationSkipped === 0, JSON.stringify(data.lib));
  ok('summarizing 100GiB library under 200ms', data.libMs < 200, `ms=${data.libMs}`);
  ok('single 100GiB file accepted at boundary', data.single100.migrationEligibleFiles === 1 && data.single100.oversizedFiles === 0 && data.single100.migrationSkipped === 0, JSON.stringify(data.single100));
  ok('single 100GiB+1 byte file skipped as oversized', data.overSingle.oversizedFiles === 1 && data.overSingle.migrationSkipped === 1 && data.overSingle.migrationEligibleFiles === 0, JSON.stringify(data.overSingle));
  ok('13×10GiB skips the 13th over 120GiB total', data.overTotal.migrationEligibleFiles === 12 && data.overTotal.migrationSkipped === 1 && data.overTotal.migrationEligibleBytes === 120 * GiB, JSON.stringify(data.overTotal));
  ok('50005 files caps eligibility at 50000 and skips 5', data.many.migrationEligibleFiles === 50000 && data.many.migrationSkipped === 5, JSON.stringify({ e: data.many.migrationEligibleFiles, s: data.many.migrationSkipped }));
  ok('budget check 100GiB need vs 150GiB free is sufficient at 150%', data.budget.sufficient === true && data.budget.freePercent === 150 && data.budget.deficitBytes === 0, JSON.stringify(data.budget));
  ok('budget check 100GiB need vs 60GiB free reports 40.00 GB deficit', data.budgetLow.sufficient === false && data.budgetLow.deficitBytes === 40 * GiB && /40\.00 GB/.test(data.budgetLow.message || ''), JSON.stringify(data.budgetLow));
  ok('fmtSize shows 100GiB as 100.00 GB', data.fmt.g100 === '100.00 GB', data.fmt.g100);
  ok('fmtSize promotes 1024GiB to 1.00 TB', data.fmt.tb1 === '1.00 TB', data.fmt.tb1);
  ok('fmtSize keeps 60GiB as 60.00 GB', data.fmt.g60 === '60.00 GB', data.fmt.g60);
  ok('TB library summary sums 1024GiB and formats 1.00 TB', data.tb.totalBytes === 1024 * GiB && data.tbText === '1.00 TB', JSON.stringify({ bytes: data.tb.totalBytes, text: data.tbText }));
  ok('migration progress text includes 50% and 50.00 GB / 100.00 GB', /50%/.test(data.progressText) && /50\.00 GB \/ 100\.00 GB/.test(data.progressText) && /a\.mp4/.test(data.progressText), data.progressText);
  ok('migration progress text handles unknown total', /已处理 5\.0 MB/.test(data.progressNoTotal) && /b\.mp4/.test(data.progressNoTotal), data.progressNoTotal);
  ok('migrationWaitOnce progress heartbeat resets idle timeout and cleans handlers', data.prog && Array.isArray(data.prog.res) && data.prog.res[0] === 'OK' && data.prog.events === 2 && data.prog.cleaned === true, JSON.stringify(data.prog));
  ok('no runtime exceptions during storage100 checks', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
  await ev(`localStorage.clear()`).catch(()=>{});
}

fs.mkdirSync(artifacts, { recursive: true });
fs.writeFileSync(path.join(artifacts, 'storage100-3125-report.json'), JSON.stringify({ when: new Date().toISOString(), results }, null, 2));
console.log(JSON.stringify({ suite: 'storage100-3125.mjs', total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass) }, null, 2));
ws.close();
process.exit(results.every(r => r.pass) ? 0 : 1);