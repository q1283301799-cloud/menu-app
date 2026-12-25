// v3.163 软件内资源文件浏览器：面包屑/搜索/排序/预览/改名/移动/批量删除/导出 ZIP/从媒体定位/引用同步
import fs from 'node:fs';
import path from 'node:path';
const port = Number(process.argv[2] || 9561);
const base = process.argv[3] || 'http://127.0.0.1:18767';
const artifacts = process.argv[4] || path.resolve('artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const add = (n, p, d = '') => { results.push({ name:n, pass:!!p, detail:String(d).slice(0,800) }); console.log((p ? 'PASS ' : 'FAIL ') + n + (p ? '' : ' :: ' + d)); };
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once:true }); ws.addEventListener('error', rej, { once:true }); });
let seq = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.error ? { __cdpError:m.error } : (m.result ?? {})); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || 'exception');
});
const send = (method, params = {}) => new Promise(r => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression, tries = 4) => {
  let last = '';
  for (let a = 0; a < tries; a++) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise:true, returnByValue:true });
    if (!r) { last = 'empty'; await sleep(250); continue; }
    if (r.__cdpError) { last = r.__cdpError.message || 'cdp'; if (!/context|navigat|target|destroy|closed/i.test(last)) return { __error:last }; await sleep(300); continue; }
    if (r.exceptionDetails) return { __error:r.exceptionDetails.exception?.description || r.exceptionDetails.text };
    return r.result?.value;
  }
  return { __error:last };
};
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:2, mobile:true });
await send('Page.addScriptToEvaluateOnNewDocument', { source:`
  window.__sf = { calls:[], files: {
    '': [
      { name:'wall', dir:true, size:0, mtime:1700000000000, rel:'wall', path:'/menu-app/images/wall' },
      { name:'root.jpg', dir:false, size:2048, mtime:1700000001000, rel:'root.jpg', path:'/menu-app/images/root.jpg', kind:'image', url:location.origin + '/media/images/root.jpg' }
    ],
    'wall': [
      { name:'p1.jpg', dir:false, size:5000, mtime:1700000002000, rel:'wall/p1.jpg', path:'/menu-app/images/wall/p1.jpg', kind:'image', url:location.origin + '/media/images/wall/p1.jpg' },
      { name:'b.jpg', dir:false, size:1200, mtime:1700000003000, rel:'wall/b.jpg', path:'/menu-app/images/wall/b.jpg', kind:'image', url:location.origin + '/media/images/wall/b.jpg' }
    ],
    'drafts': [
      { name:'d1.jpg', dir:false, size:900, mtime:1700000004000, rel:'drafts/d1.jpg', path:'/menu-app/images/drafts/d1.jpg', kind:'image', url:location.origin + '/media/images/drafts/d1.jpg' }
    ]
  } };
  function sfInfo(kind, rel){
    const key = String(rel || '');
    const files = (window.__sf.files[key] || []).map(f => Object.assign({}, f));
    const crumbs = [{ name:'menu-app', rel:'' }, { name:kind, rel:'' }];
    if(key) crumbs.push({ name:key, rel:key });
    return { ok:true, key:kind, rel:key, path:(key ? '/menu-app/' + kind + '/' + key : '/menu-app/' + kind), parentRel:key === 'wall' || key === 'drafts' ? '' : '', breadcrumbs:crumbs, files, count:files.length, totalBytes:files.reduce((s,f)=>s + f.size, 0), truncated:false };
  }
  window.AndroidBridge = {
    isDesktop:false, getDeviceAbi(){return 'arm64-v8a';}, vibrate(){return true;},
    setKeepScreenOn(){}, updateWidget(){}, scheduleReminder(){return true;}, cancelAllReminders(){},
    requestNotificationPermission(){}, testReminderNotification(){}, saveFileEx(){return true;},
    deleteImage(){}, deleteVideo(){},
    listAppFolder(kind){ return JSON.stringify(sfInfo(kind, '')); },
    browseAppFolder(kind, rel){ window.__sf.calls.push(['browse', kind, rel || '']); return JSON.stringify(sfInfo(kind, rel || '')); },
    renameAppEntry(kind, rel, nn){ window.__sf.calls.push(['rename', kind, rel, nn]); return JSON.stringify({ ok:true, kind, rel:String(rel).replace(/[^/]+$/, nn), url:location.origin + '/media/' + kind + '/' + String(rel).replace(/[^/]+$/, nn) }); },
    moveAppEntry(kind, rel, dest){ window.__sf.calls.push(['move', kind, rel, dest]); return JSON.stringify({ ok:true, kind, rel:(dest ? dest + '/' : '') + String(rel).split('/').pop(), url:location.origin + '/media/' + kind + '/' + (dest ? dest + '/' : '') + String(rel).split('/').pop() }); },
    deleteAppEntry(kind, rel){ window.__sf.calls.push(['delete', kind, rel]); return JSON.stringify({ ok:true, trashRel:'trash/' + kind + '/x_' + String(rel).split('/').pop() }); },
    exportAppFolderZip(kind){ window.__sf.calls.push(['export', kind]); return JSON.stringify({ ok:true, name:'menu-app-' + kind + '.zip', size:4096, files:3, downloads:'下载/MenuApp/menu-app-' + kind + '.zip' }); }
  };
` });
await send('Page.navigate', { url: base + '/?storagefiles=' + Date.now() });
await sleep(1400);
for (let i = 0; i < 80; i++) {
  const r = await ev(`document.readyState==='complete' && typeof MenuStorageFiles!=='undefined' && typeof MenuMediaExtras!=='undefined' && typeof openModal==='function'`, 1);
  if (r === true) break; await sleep(120);
}
await ev(`(()=>{ const g=document.querySelector('#termsGate'); if(g && !g.hidden){ const c=document.querySelector('#termsAgree'); if(c&&!c.checked)c.click(); const b=document.querySelector('#termsAccept'); if(b&&!b.disabled)b.click(); return true; } return false; })()`);
await sleep(800);
await ev(`localStorage.removeItem('menu-media-trash-v1'); localStorage.removeItem('menu-media-audit-v1'); localStorage.removeItem('menu-media-meta-v1');
  state.dishes=[{ id:'sf1', name:'文件浏览器测试菜', images:[location.origin + '/media/images/wall/p1.jpg'], stepImages:[] }]; state.diary=[]; state.wallImages=[]; save('dishes'); window.__sf.calls.length=0;`);

const opened = await ev(`(async()=>{
  MenuStorageFiles.open('images', '图片文件', '', '', '');
  await new Promise(r=>setTimeout(r,60));
  const sheet = document.querySelector('#sheet');
  const modal = document.querySelector('#modal');
  const rootRows = [...sheet.querySelectorAll('[data-sf-row]')].map(x=>x.getAttribute('data-sf-row'));
  const crumbs = [...sheet.querySelectorAll('[data-sf-crumb]')].map(x=>x.textContent.trim());
  const hasExport = !!sheet.querySelector('#sfExport');
  const hasPreview = !!sheet.querySelector('#sfPreview');
  // 进入 wall 子目录
  sheet.querySelector('[data-sf-open="wall"]').click();
  await new Promise(r=>setTimeout(r,60));
  const wallRows = [...document.querySelector('#sheet').querySelectorAll('[data-sf-row]')].map(x=>x.getAttribute('data-sf-row'));
  const wallPath = (document.querySelector('#sheet .hint')||{}).textContent||'';
  return { show:modal.classList.contains('show'), title:(sheet.querySelector('h3')||{}).textContent||'', rootRows, crumbs, hasExport, hasPreview, wallRows, wallPath, calls:window.__sf.calls.slice() };
})()`);
add('打开资源文件浏览器：标题、面包屑、根目录文件与导出按钮', opened && opened.show && opened.title==='图片文件' && opened.rootRows.includes('wall') && opened.rootRows.includes('root.jpg') && opened.crumbs.length >= 2 && opened.hasExport && opened.hasPreview, JSON.stringify(opened));
add('点击文件夹进入二级目录并显示文件与路径', opened && opened.wallRows.length === 2 && opened.wallRows.includes('wall/p1.jpg') && opened.wallPath.includes('/menu-app/images/wall') && opened.calls.some(c=>c[0]==='browse' && c[2]==='wall'), JSON.stringify(opened));

const interact = await ev(`(async()=>{
  const sheet = document.querySelector('#sheet');
  // 搜索
  const search = document.querySelector('#sfSearch'); search.value = 'b.jpg'; search.dispatchEvent(new Event('input', { bubbles:true }));
  await new Promise(r=>setTimeout(r,30));
  const searchRows = [...document.querySelector('#sheet').querySelectorAll('[data-sf-row]')].map(x=>x.getAttribute('data-sf-row'));
  // 清空搜索 + 按大小排序
  const search2 = document.querySelector('#sfSearch'); search2.value = ''; search2.dispatchEvent(new Event('input', { bubbles:true }));
  await new Promise(r=>setTimeout(r,30));
  const sort = document.querySelector('#sfSort'); sort.value = 'size'; sort.onchange();
  await new Promise(r=>setTimeout(r,30));
  const sizeRows = [...document.querySelector('#sheet').querySelectorAll('[data-sf-row]')].map(x=>x.getAttribute('data-sf-row'));
  // 预览图片
  document.querySelector('[data-sf-open="wall/p1.jpg"]').click();
  await new Promise(r=>setTimeout(r,40));
  const previewHtml = (document.querySelector('#sfPreview')||{}).innerHTML || '';
  // 重命名 -> 应同步更新菜品引用
  window.prompt = ()=> 'p2.jpg';
  document.querySelector('[data-sf-rename="wall/p1.jpg"]').click();
  await new Promise(r=>setTimeout(r,50));
  const dishImages = (state.dishes[0] && state.dishes[0].images) || [];
  // 重新进入 wall 触发 mock 列表之外仍返回旧列表；再测试移动
  MenuStorageFiles.open('images', '图片文件', '', 'wall', 'p1.jpg');
  await new Promise(r=>setTimeout(r,50));
  window.prompt = ()=> 'drafts';
  document.querySelector('[data-sf-move="wall/b.jpg"]').click();
  await new Promise(r=>setTimeout(r,50));
  // 返回 wall 批量删除两个文件（媒体走回收站，mock 会收到 moveToTrash / 删除引用）
  state.dishes.push({ id:'sf3', name:'批量删除测试', images:[location.origin + '/media/images/wall/b.jpg'], stepImages:[] }); save('dishes');
  MenuStorageFiles.open('images', '图片文件', '', 'wall', '');
  await new Promise(r=>setTimeout(r,50));
  document.querySelectorAll('#sheet [data-sf-check]').forEach(c=>{ c.checked = true; c.onchange(); });
  window.confirmDanger = async ()=> true;
  document.querySelector('#sfBatchDel').click();
  await new Promise(r=>setTimeout(r,80));
  const trashCount = MenuMediaExtras.listTrash().length;
  const secondImages = (state.dishes.find(x=>x.id==='sf3') || {}).images || [];
  // 导出按钮
  MenuStorageFiles.open('images', '图片文件', '', '', '');
  await new Promise(r=>setTimeout(r,50));
  document.querySelector('#sfExport').click();
  await new Promise(r=>setTimeout(r,30));
  return { searchRows, sizeRows, previewHtml, dishImages, trashCount, secondImages, calls:window.__sf.calls.slice() };
})()`);
add('搜索与按大小排序生效', interact && interact.searchRows.length === 1 && interact.searchRows[0] === 'wall/b.jpg' && interact.sizeRows[0] === 'wall/b.jpg' && interact.sizeRows[1] === 'wall/p1.jpg', JSON.stringify(interact && { searchRows:interact.searchRows, sizeRows:interact.sizeRows }));
add('点击图片显示预览', interact && /<img/i.test(interact.previewHtml) && interact.previewHtml.includes('/media/images/wall/p1.jpg'), interact && interact.previewHtml);
add('重命名调用原生桥并同步更新菜品引用', interact && interact.calls.some(c=>c[0]==='rename' && c[1]==='images' && c[2]==='wall/p1.jpg' && c[3]==='p2.jpg') && interact.dishImages[0] && interact.dishImages[0].includes('/media/images/wall/p2.jpg'), JSON.stringify(interact && { calls:interact.calls, dishImages:interact.dishImages }));
add('移动文件调用原生桥并提交目标目录', interact && interact.calls.some(c=>c[0]==='move' && c[2]==='wall/b.jpg' && c[3]==='drafts'), JSON.stringify(interact && interact.calls));
add('批量删除图片走媒体回收站并清理引用', interact && interact.trashCount >= 1 && interact.secondImages && interact.secondImages.length === 0, JSON.stringify(interact && { trashCount:interact.trashCount, secondImages:interact.secondImages }));
add('导出 ZIP 调用 exportAppFolderZip 并带分类', interact && interact.calls.some(c=>c[0]==='export' && c[1]==='images'), JSON.stringify(interact && interact.calls));

const locate = await ev(`(async()=>{
  MenuStorageFiles.locateUrl(location.origin + '/media/images/wall/p1.jpg', '媒体管理');
  await new Promise(r=>setTimeout(r,60));
  const sheet = document.querySelector('#sheet');
  const title = (sheet.querySelector('h3')||{}).textContent || '';
  const highlighted = [...sheet.querySelectorAll('[data-sf-row]')].filter(x=>getComputedStyle(x).backgroundColor !== 'rgba(0, 0, 0, 0)' && getComputedStyle(x).backgroundColor !== 'transparent').map(x=>x.getAttribute('data-sf-row'));
  const preview = (document.querySelector('#sfPreview')||{}).textContent || '';
  const badUrl = MenuStorageFiles.parseMediaUrl('https://example.com/other.jpg');
  const parsed = MenuStorageFiles.parseMediaUrl(location.origin + '/media/videos/recipes/v1.mp4');
  // 媒体管理面板中应有「查看文件」按钮
  state.dishes=[{ id:'sf2', name:'菜品', images:[location.origin + '/media/images/root.jpg'], stepImages:[] }]; save('dishes');
  if(window.MenuMediaExtras && MenuMediaExtras.openPanel){ MenuMediaExtras.openPanel('all'); await new Promise(r=>setTimeout(r,80)); }
  const hasLocateBtn = !!document.querySelector('#sheet [data-media-locate]');
  // 从总览导出全部按钮
  window.__sf.calls.length = 0;
  const expAll = document.querySelector('#storageExportAllBtn');
  const expVisible = !!expAll && !expAll.hidden;
  if(expAll) expAll.click();
  await new Promise(r=>setTimeout(r,30));
  return { title, highlighted, preview, badUrl, parsed, hasLocateBtn, expVisible, calls:window.__sf.calls.slice(), closeText:!!document.querySelector('#sfClose') };
})()`);
add('从媒体 URL 定位文件：进入父目录并高亮/预览目标', locate && locate.title.includes('媒体管理') && locate.highlighted.includes('wall/p1.jpg') && locate.preview.includes('p1.jpg'), JSON.stringify(locate));
add('parseMediaUrl 支持图片/视频子目录并拒绝外部 URL', locate && locate.badUrl === null && locate.parsed && locate.parsed.kind === 'videos' && locate.parsed.parentRel === 'recipes' && locate.parsed.name === 'v1.mp4', JSON.stringify(locate && { badUrl:locate.badUrl, parsed:locate.parsed }));
add('媒体管理列表/总览导出按钮接入 + 导出全部资源可用', locate && locate.hasLocateBtn && locate.expVisible && locate.calls.some(c=>c[0]==='export' && c[1]==='root'), JSON.stringify(locate && { hasLocateBtn:locate.hasLocateBtn, expVisible:locate.expVisible, calls:locate.calls }));

const report = { total:results.length, passed:results.filter(r=>r.pass).length, failed:results.filter(r=>!r.pass), errors };
fs.writeFileSync(path.join(artifacts, 'feat-storage-files-3163-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ total:report.total, passed:report.passed, failed:report.failed, errors }, null, 2));
ws.close();
process.exit(report.passed===report.total ? 0 : 1);
