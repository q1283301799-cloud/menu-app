// v3.126 新增「存储容量总览」回归测试。
// 覆盖：原生分类聚合/排序/合并、回退估算、大容量格式、DOM 渲染与刷新、同步与异步原生桥、Web 回退、移动端无横向溢出、英文词条。
// Usage: node storage-overview-3126.mjs <cdp-port> <base-url> <artifacts-dir>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const artifacts = process.argv[4] || path.join(__dirname, 'artifacts');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const errors = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail).slice(0, 500) });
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
  window.__so3126 = {
    data: {
      ok: true, source: 'desktop', total: ${1024 * 1024 ** 3}, free: ${409.6 * 1024 ** 3}, truncated: false,
      categories: [
        { key: 'videos', files: 2, bytes: ${60 * 1024 ** 3} },
        { key: 'images', files: 3, bytes: ${3 * 1024 ** 2} },
        { key: 'books', files: 1, bytes: ${100 * 1024 ** 3} },
        { key: 'folder:backup', files: 4, bytes: ${5 * 1024 ** 2} }
      ]
    }
  };
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; }, vibrate(){ return true; },
    scheduleReminder(){ return true; }, cancelAllReminders(){}, requestNotificationPermission(){ return true; }, testReminderNotification(){ return true; },
    updateWidget(){}, setKeepScreenOn(){}, saveFileEx(){ return true; },
    getStorageBreakdown(){ return JSON.stringify(window.__so3126.data); }
  };
` });
await send('Page.navigate', { url: base + '/?storageOverview=' + Date.now() });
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
    const merged = normalizeStorageBreakdown(JSON.stringify({ ok:true, source:'android', total:1000, free:250, truncated:true,
      categories:[{key:'images',files:2,bytes:100},{key:'images',files:1,bytes:200},{key:'videos',files:1,bytes:300},{key:'',files:1,bytes:5},{key:'bad',files:-2,bytes:-5},{key:null}] }));
    const invalid = normalizeStorageBreakdown('{oops');
    const fixtureState = {
      dishes:[{images:['a','b'],video:{url:'x'}},{images:['c']}],
      diary:[{photos:['p1','p2']}], wallImages:['w1'],
      books:[{},{}], memos:[{},{}], pantry:[{}], cookHistory:[{},{},{}]
    };
    const nativeInfo = {
      ok:true, source:'android', total:1024*GiB, free:409.6*GiB, truncated:false,
      categories:[
        {key:'videos',files:2,bytes:60*GiB},
        {key:'images',files:4,bytes:3*MiB},
        {key:'books',files:1,bytes:100*GiB},
        {key:'folder:backup',files:3,bytes:5*MiB},
        {key:'folder:image',files:1,bytes:1*MiB}
      ]
    };
    const built = buildStorageOverviewData(nativeInfo, fixtureState, { appdataBytes:12345 });
    const labels = built.categories.map(c=>c.key);
    const cat = k => built.categories.find(c=>c.key===k) || null;
    const fallback = buildStorageOverviewData(null, fixtureState, {});
    const fallbackCats = Object.fromEntries(fallback.categories.map(c=>[c.key,c]));
    const quota = buildStorageOverviewData(null, fixtureState, { appdataBytes:2048, webQuota:{ quota:500*GiB, usage:100*GiB } });
    return {
      merged, invalid, built, labels, catImages:cat('images'), catApps:cat('appdata'), catFolderBackup:cat('folder:backup'),
      fallback, fallbackCats, quota,
      expectedAppJsonBytes: utf8ByteLength(JSON.stringify(compactStateForStorage(fixtureState))),
      fmt: { gb100: fmtSize(100*GiB), tb1: fmtSize(1024*GiB), mb3: fmtSize(3*MiB) },
      enKeys: [EN['存储容量总览'], EN['业务数据（菜品/库存/备忘等）'], EN['图片（菜品/日记/成果墙）'], EN['自定义']].slice(0,3)
    };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);

if (!data || data.err) {
  ok('storage overview evaluation runs without exception', false, data && data.err);
} else {
  const GiB = 1024 ** 3, MiB = 1024 ** 2;
  ok('normalize merges duplicate category keys (images 2+1 files, 100+200 bytes)', data.merged.categories.find(c=>c.key==='images')?.files === 3 && data.merged.categories.find(c=>c.key==='images')?.bytes === 300, JSON.stringify(data.merged.categories));
  ok('normalize keeps truncated/total/free/source', data.merged.truncated === true && data.merged.total === 1000 && data.merged.free === 250 && data.merged.source === 'android', JSON.stringify(data.merged));
  ok('normalize rejects malformed JSON without throwing', data.invalid && data.invalid.categories.length === 0 && data.invalid.total === 0, JSON.stringify(data.invalid));
  ok('appdata row first with records counts and bytes', data.built.categories[0].key === 'appdata' && data.built.categories[0].bytes === 12345 && data.catApps.records.dishes === 2 && data.catApps.records.memos === 2 && data.catApps.records.pantry === 1 && data.catApps.records.history === 3, JSON.stringify(data.catApps));
  ok('categories sorted appdata/images/videos/books/folders', JSON.stringify(data.labels) === JSON.stringify(['appdata','images','videos','books','folder:backup','folder:image']), JSON.stringify(data.labels));
  ok('app total bytes sums appdata+native categories', data.built.appTotalBytes === 12345 + 60*GiB + 3*MiB + 100*GiB + 5*MiB + 1*MiB, String(data.built.appTotalBytes));
  ok('app total files sums native files only (11)', data.built.appTotalFiles === 11, String(data.built.appTotalFiles));
  ok('device capacity math: used 614.4GB, free 409.6GB, 60%', data.built.total === 1024*GiB && Math.abs(data.built.used - 614.4*GiB) < 1 && data.built.free === 409.6*GiB && data.built.usedPercent === 60, JSON.stringify({t:data.built.total,u:data.built.used,f:data.built.free,p:data.built.usedPercent}));
  ok('native source is marked not estimated and not truncated', data.built.source === 'android' && data.built.estimated === false && data.built.truncated === false, JSON.stringify({s:data.built.source,e:data.built.estimated,t:data.built.truncated}));
  ok('record counts derived from state (images 6, videos 1, books 2, memos 2)', data.built.recordCounts.images === 6 && data.built.recordCounts.videos === 1 && data.built.recordCounts.books === 2 && data.built.recordCounts.memos === 2, JSON.stringify(data.built.recordCounts));
  ok('folder label localized for backup', data.catFolderBackup.label === '自定义文件夹 · 备份', data.catFolderBackup.label);
  ok('fallback computes appdata from compact state JSON UTF-8 bytes', data.fallback.estimated === true && data.fallback.source === 'web' && data.fallback.categories[0].bytes === data.expectedAppJsonBytes && data.expectedAppJsonBytes > 0, JSON.stringify({bytes:data.fallback.categories[0].bytes, expected:data.expectedAppJsonBytes}));
  ok('fallback shows 4 unknown media categories with record counts', ['images','videos','books','memos'].every(k=>data.fallbackCats[k] && data.fallbackCats[k].unknownBytes === true && data.fallbackCats[k].bytes === 0) && data.fallbackCats.images.files === 6 && data.fallbackCats.videos.files === 1 && data.fallbackCats.books.files === 2 && data.fallbackCats.memos.files === 2, JSON.stringify(data.fallbackCats));
  ok('web quota fallback computes total/free/percent (500GB, 100GB used, 20%)', data.quota.total === 500*GiB && data.quota.used === 100*GiB && data.quota.free === 400*GiB && data.quota.usedPercent === 20, JSON.stringify({t:data.quota.total,u:data.quota.used,f:data.quota.free,p:data.quota.usedPercent}));
  ok('fmtSize formats 100GB/1TB/3MB as expected', data.fmt.gb100 === '100.00 GB' && data.fmt.tb1 === '1.00 TB' && data.fmt.mb3 === '3.0 MB', JSON.stringify(data.fmt));
  ok('EN dictionary contains storage overview translations', data.enKeys[0] === 'Storage overview' && /^App data/.test(data.enKeys[1]) && /^Images/.test(data.enKeys[2]), JSON.stringify(data.enKeys));
}

// ---- DOM render via sync native bridge ----
await ev(`openSettings('data'); true`);
await sleep(500);
const dom1 = await ev(`(async()=>{
  try{
    renderStorageOverview(true);
    await new Promise(r=>setTimeout(r,120));
    const q = s => document.querySelector(s);
    const row = k =>{ const el=q('.storage-cap-row[data-storage-key="'+k+'"]'); return el ? el.innerText.replace(/\\s+/g,' ').trim() : ''; };
    const card = q('#storageOverviewCard'), list = q('#storageOverviewList');
    const cr = card ? card.getBoundingClientRect() : null;
    return {
      summary: q('#storageOverviewSummary')?.textContent || '',
      note: q('#storageOverviewNote')?.textContent || '',
      rows: { appdata: row('appdata'), images: row('images'), videos: row('videos'), books: row('books'), backup: row('folder:backup') },
      width: document.querySelector('#storageOverviewBar')?.style.width || '',
      classes: q('#storageOverviewBarWrap')?.className || '',
      data: window.__storageOverviewData ? { source: window.__storageOverviewData.source, estimated: window.__storageOverviewData.estimated, count: window.__storageOverviewData.categories.length, total: window.__storageOverviewData.total } : null,
      overflow: { docW: document.documentElement.scrollWidth, vw: innerWidth, listScroll: list ? list.scrollWidth : 0, listClient: list ? list.clientWidth : 0, cardRight: cr ? cr.right : 0, cardLeft: cr ? cr.left : 0, cardW: cr ? cr.width : 0 }
    };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
if (!dom1 || dom1.err) ok('DOM initial render runs without exception', false, dom1 && dom1.err);
else {
  ok('summary shows app data size and device total 1.00 TB / used 60%', /应用数据占用/.test(dom1.summary) && /总容量 1\.00 TB/.test(dom1.summary) && /已用 60%/.test(dom1.summary) && /可用 409\.60 GB/.test(dom1.summary), dom1.summary);
  ok('summary shows 10 files', /文件 10 个/.test(dom1.summary), dom1.summary);
  ok('images row shows 3.0 MB + 3 files, videos 60.00 GB, books 100.00 GB', /3\.0 MB/.test(dom1.rows.images) && /3 个文件/.test(dom1.rows.images) && /60\.00 GB/.test(dom1.rows.videos) && /100\.00 GB/.test(dom1.rows.books), JSON.stringify(dom1.rows));
  ok('folder row shows label + 5.0 MB', /自定义文件夹 · 备份/.test(dom1.rows.backup) && /5\.0 MB/.test(dom1.rows.backup) && /4 个文件/.test(dom1.rows.backup), dom1.rows.backup);
  ok('appdata row shows record meta counts', /业务数据/.test(dom1.rows.appdata) && /库存批次/.test(dom1.rows.appdata), dom1.rows.appdata);
  ok('progress bar width 60% and not danger at 60%', dom1.width === '60%' && !/danger/.test(dom1.classes) && !/warn/.test(dom1.classes), JSON.stringify({w:dom1.width,c:dom1.classes}));
  ok('note explains app data totals when native data present', /不含系统缓存和其他应用/.test(dom1.note), dom1.note);
  ok('sync bridge data source desktop and not estimated', dom1.data && dom1.data.source === 'desktop' && dom1.data.estimated === false && dom1.data.total === 1024*1024**3, JSON.stringify(dom1.data));
  ok('mobile layout no horizontal overflow on storage card/list', dom1.overflow.docW <= dom1.overflow.vw + 1 && dom1.overflow.listScroll <= dom1.overflow.listClient + 1 && dom1.overflow.cardRight <= dom1.overflow.vw + 1 && dom1.overflow.cardLeft >= -1 && dom1.overflow.cardW > 200, JSON.stringify(dom1.overflow));
}

// ---- refresh click updates data + danger class ----
const dom2 = await ev(`(async()=>{
  try{
    window.__so3126.data = { ok:true, source:'desktop', total:${1024 * 1024 ** 3}, free:${51.2 * 1024 ** 3}, truncated:true,
      categories:[{key:'images',files:5,bytes:${5 * 1024 ** 2}},{key:'videos',files:2,bytes:${60 * 1024 ** 3}}] };
    document.querySelector('#storageOverviewRefresh').click();
    await new Promise(r=>setTimeout(r,160));
    const row = k =>{ const el=document.querySelector('.storage-cap-row[data-storage-key="'+k+'"]'); return el ? el.innerText.replace(/\\s+/g,' ').trim() : ''; };
    return { summary: document.querySelector('#storageOverviewSummary').textContent, images: row('images'), classes: document.querySelector('#storageOverviewBarWrap').className, width: document.querySelector('#storageOverviewBar').style.width, note: document.querySelector('#storageOverviewNote').textContent };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
if (!dom2 || dom2.err) ok('refresh click runs without exception', false, dom2 && dom2.err);
else {
  ok('refresh updates summary to 95% used and danger state', /已用 95%/.test(dom2.summary) && /danger/.test(dom2.classes) && dom2.width === '95%', JSON.stringify({s:dom2.summary,c:dom2.classes,w:dom2.width}));
  ok('refresh updates images row to 5.0 MB and removes stale rows', /5\.0 MB/.test(dom2.images) && /5 个文件/.test(dom2.images), dom2.images);
  ok('refresh shows truncation note when native truncated', /超过统计上限/.test(dom2.note), dom2.note);
}

// ---- async Android bridge path ----
await ev(`window.AndroidBridge.requestStorageBreakdown = function(){ setTimeout(function(){ window.onStorageBreakdown(JSON.stringify({ ok:true, source:'android', total:${500 * 1024 ** 3}, free:${250 * 1024 ** 3}, truncated:false, categories:[{key:'images',files:7,bytes:${7 * 1024 ** 2}},{key:'folder:download',files:2,bytes:${2 * 1024 ** 2}}] })); }, 40); }; true`);
const dom3 = await ev(`(async()=>{
  try{
    renderStorageOverview(true);
    await new Promise(r=>setTimeout(r,180));
    const row = k =>{ const el=document.querySelector('.storage-cap-row[data-storage-key="'+k+'"]'); return el ? el.innerText.replace(/\\s+/g,' ').trim() : ''; };
    return { summary: document.querySelector('#storageOverviewSummary').textContent, images: row('images'), folder: row('folder:download'), data: window.__storageOverviewData ? { source: window.__storageOverviewData.source, estimated: window.__storageOverviewData.estimated, total: window.__storageOverviewData.total, percent: window.__storageOverviewData.usedPercent } : null };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
if (!dom3 || dom3.err) ok('async Android bridge render runs without exception', false, dom3 && dom3.err);
else {
  ok('async Android callback updates summary to 500.00 GB / 50%', /总容量 500\.00 GB/.test(dom3.summary) && /已用 50%/.test(dom3.summary) && dom3.data && dom3.data.source === 'android' && dom3.data.estimated === false && dom3.data.total === 500*1024**3 && dom3.data.percent === 50, JSON.stringify({s:dom3.summary,d:dom3.data}));
  ok('async Android data renders images 7.0 MB and custom download folder 2.0 MB', /7\.0 MB/.test(dom3.images) && /7 个文件/.test(dom3.images) && /自定义文件夹 · 下载/.test(dom3.folder) && /2\.0 MB/.test(dom3.folder), JSON.stringify({i:dom3.images,f:dom3.folder}));
}

// ---- browser fallback path (no native breakdown) ----
await ev(`delete window.AndroidBridge.requestStorageBreakdown; delete window.AndroidBridge.getStorageBreakdown; true`);
const dom4 = await ev(`(async()=>{
  try{
    renderStorageOverview(true);
    await new Promise(r=>setTimeout(r,250));
    const q = s => document.querySelector(s);
    const row = k =>{ const el=q('.storage-cap-row[data-storage-key="'+k+'"]'); return el ? el.innerText.replace(/\\s+/g,' ').trim() : ''; };
    return { summary: q('#storageOverviewSummary').textContent, note: q('#storageOverviewNote').textContent, images: row('images'), videos: row('videos'), appdata: row('appdata'), data: window.__storageOverviewData ? { source: window.__storageOverviewData.source, estimated: window.__storageOverviewData.estimated, keys: window.__storageOverviewData.categories.map(c=>c.key) } : null };
  }catch(e){ return { err: String(e && e.stack || e) }; }
})()`);
if (!dom4 || dom4.err) ok('web fallback render runs without exception', false, dom4 && dom4.err);
else {
  ok('web fallback marks data estimated with web source', dom4.data && dom4.data.estimated === true && dom4.data.source === 'web' && dom4.data.keys.includes('appdata') && dom4.data.keys.includes('images'), JSON.stringify(dom4.data));
  ok('web fallback note explains native-only media stats', /未获取到原生目录统计/.test(dom4.note), dom4.note);
  ok('web fallback rows show 未统计 for media categories', /未统计/.test(dom4.images) && /未统计/.test(dom4.videos), JSON.stringify({i:dom4.images,v:dom4.videos}));
  ok('web fallback summary still shows appdata size', /应用数据占用/.test(dom4.summary), dom4.summary);
}

ok('no runtime exceptions during storage overview checks', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
await ev(`localStorage.clear()`).catch(()=>{});

fs.mkdirSync(artifacts, { recursive: true });
fs.writeFileSync(path.join(artifacts, 'storage-overview-3126-report.json'), JSON.stringify({ when: new Date().toISOString(), results }, null, 2));
console.log(JSON.stringify({ suite: 'storage-overview-3126.mjs', total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass) }, null, 2));
ws.close();
process.exit(results.every(r => r.pass) ? 0 : 1);