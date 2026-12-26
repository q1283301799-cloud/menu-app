// v3.166 首页顶部回收站垃圾桶图标入口回归
import fs from 'node:fs';
import path from 'node:path';
const port = Number(process.argv[2] || 9561);
const base = process.argv[3] || 'http://127.0.0.1:18767';
const artifacts = process.argv[4] || path.resolve('artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const add = (n, p, d = '') => { results.push({ name:n, pass:!!p, detail:String(d).slice(0,700) }); console.log((p ? 'PASS ' : 'FAIL ') + n + (p ? '' : ' :: ' + d)); };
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
  window.__deletedMedia = [];
  try { localStorage.removeItem('menu-media-trash-v1'); localStorage.removeItem('menu-media-audit-v1'); localStorage.removeItem('menu-media-meta-v1'); } catch (_e) {}
  window.AndroidBridge = {
    isDesktop:false, getDeviceAbi(){return 'arm64-v8a';}, vibrate(){return true;},
    setKeepScreenOn(){}, updateWidget(){}, scheduleReminder(){return true;}, cancelAllReminders(){},
    requestNotificationPermission(){}, testReminderNotification(){}, saveFileEx(){return true;},
    deleteImage(url){ window.__deletedMedia.push(String(url)); },
    deleteVideo(url){ window.__deletedMedia.push(String(url)); }
  };
` });
await send('Page.navigate', { url: base + '/?hometrash=' + Date.now() });
await sleep(1600);
for (let i = 0; i < 80; i++) {
  const r = await ev(`document.readyState==='complete' && typeof MenuMediaLibrary!=='undefined' && typeof MenuMediaExtras!=='undefined' && typeof openModal==='function'`, 1);
  if (r === true) break; await sleep(120);
}
await ev(`(()=>{ const g=document.querySelector('#termsGate'); if(g && !g.hidden){ const c=document.querySelector('#termsAgree'); if(c&&!c.checked)c.click(); const b=document.querySelector('#termsAccept'); if(b&&!b.disabled)b.click(); return true; } return false; })()`);
await sleep(1000);
await ev(`localStorage.removeItem('menu-media-trash-v1'); localStorage.removeItem('menu-media-audit-v1'); localStorage.removeItem('menu-media-meta-v1'); state.dishes=[]; state.diary=[]; state.wallImages=[]; save('dishes'); save('diary'); save('wall'); window.__deletedMedia.length=0;`);
await sleep(100);

const layout = await ev(`(()=>{
  const btn=document.querySelector('#homeTrashBtn');
  if(!btn) return { exists:false };
  const header=document.querySelector('header');
  const r=btn.getBoundingClientRect(), hr=header.getBoundingClientRect();
  const badge=document.querySelector('#homeTrashBadge');
  const svg=btn.querySelector('svg');
  const primary=[...header.querySelectorAll(':scope > .header-actions > button, :scope > .header-actions > details > summary')].filter(el=>{ const b=el.getBoundingClientRect(); return b.width>0 && b.height>0 && getComputedStyle(el).display!=='none'; });
  return { exists:true, inHeader:header.contains(btn), inActions:btn.parentElement.classList.contains('header-actions'), visible:r.width>=32 && r.height>=32, top:Math.round(r.top), headerTop:Math.round(hr.top), headerBottom:Math.round(hr.bottom), insideHeader:r.top>=hr.top-1 && r.bottom<=hr.bottom+1, rightSide:r.left>hr.width/2, label:btn.getAttribute('aria-label'), title:btn.getAttribute('title'), hasSvg:!!svg, iconPaths:svg?svg.querySelectorAll('path').length:0, badgeHidden:!!badge && badge.hidden, primary:primary.length, ids:primary.map(e=>e.id||e.parentElement.id) };
})()`);
add('首页顶部 header 有可见垃圾桶图标按钮，带无障碍标签与空徽标', layout && layout.exists && layout.inHeader && layout.inActions && layout.visible && layout.insideHeader && layout.rightSide && layout.label==='回收站' && layout.title==='回收站' && layout.hasSvg && layout.iconPaths===4 && layout.badgeHidden && layout.primary===4 && layout.ids[0]==='homeTrashBtn', JSON.stringify(layout));

const flow = await ev(`(async()=>{
  const M=MenuMediaExtras, u='http://127.0.0.1:9/media/images/home-trash-3161.jpg';
  const badge=document.querySelector('#homeTrashBadge');
  state.dishes=[{id:'ht1',name:'首页回收站测试菜',images:[u],stepImages:[]}]; state.diary=[]; state.wallImages=[]; save('dishes');
  M.moveToTrash([u],{name:'home-trash-3161.jpg',size:2048});
  await new Promise(r=>setTimeout(r,30));
  const afterAdd={ badgeHidden:badge.hidden, badgeText:badge.textContent, imgLeft:state.dishes[0].images.length, trash:M.listTrash().length };
  document.querySelector('#homeTrashBtn').click();
  await new Promise(r=>setTimeout(r,80));
  const sheet=document.querySelector('#sheet');
  const opened={ modal:document.querySelector('#modal').classList.contains('show'), title:(sheet.querySelector('h3')||{}).textContent||'', text:sheet.innerText||'', summary:(document.querySelector('#mediaMgrSummary')||{}).textContent||'', restoreBtn:!!sheet.querySelector('[data-trash-restore]') };
  const restore=sheet.querySelector('[data-trash-restore]'); if(restore) restore.click();
  await new Promise(r=>setTimeout(r,80));
  const afterRestore={ badgeHidden:badge.hidden, badgeText:badge.textContent, imgLeft:state.dishes[0].images.length, trash:M.listTrash().length, emptyText:(document.querySelector('#mediaMgrList')||{}).innerText||'' };
  document.querySelector('#mediaMgrClose').click();
  await new Promise(r=>setTimeout(r,40));
  const closed=!document.querySelector('#modal').classList.contains('show');
  // 再测菜品级删除更新徽标计数（2 项）与清空后隐藏
  state.dishes=[{id:'ht2',name:'菜品甲',images:['http://127.0.0.1:9/media/images/a.jpg']},{id:'ht3',name:'菜品乙',images:['http://127.0.0.1:9/media/images/b.jpg']}];
  M.trashDish(state.dishes[0],[state.dishes[1]]); M.trashDish(state.dishes[1],[]);
  const afterTwo={ badgeHidden:badge.hidden, badgeText:badge.textContent, count:M.listTrash().length };
  M.emptyTrash(); M.renderPanel && M.renderPanel();
  const afterEmpty={ badgeHidden:badge.hidden, badgeText:badge.textContent, count:M.listTrash().length };
  return { afterAdd, opened, afterRestore, closed, afterTwo, afterEmpty };
})()`);
add('移入回收站后首页图标显示数量徽标，点击打开媒体回收站并可恢复', flow && flow.afterAdd && flow.afterAdd.badgeHidden===false && flow.afterAdd.badgeText==='1' && flow.afterAdd.imgLeft===0 && flow.afterAdd.trash===1 && flow.opened && flow.opened.modal && flow.opened.title==='媒体回收站' && flow.opened.text.includes('home-trash-3161.jpg') && flow.opened.summary.includes('1') && flow.opened.restoreBtn && flow.afterRestore && flow.afterRestore.badgeHidden===true && flow.afterRestore.badgeText==='' && flow.afterRestore.imgLeft===1 && flow.afterRestore.trash===0 && flow.afterRestore.emptyText.includes('回收站是空的') && flow.closed, JSON.stringify(flow));
add('回收站多项时徽标显示实时数量，清空后徽标隐藏', flow && flow.afterTwo && flow.afterTwo.badgeHidden===false && flow.afterTwo.badgeText==='2' && flow.afterTwo.count===2 && flow.afterEmpty && flow.afterEmpty.badgeHidden===true && flow.afterEmpty.badgeText==='' && flow.afterEmpty.count===0, JSON.stringify(flow && { afterTwo:flow.afterTwo, afterEmpty:flow.afterEmpty }));

const report = { total:results.length, passed:results.filter(r=>r.pass).length, failed:results.filter(r=>!r.pass), errors };
fs.writeFileSync(path.join(artifacts,'feat-home-trash-3161-report.json'), JSON.stringify(report,null,2));
console.log(JSON.stringify({ total:report.total, passed:report.passed, failed:report.failed, errors },null,2));
ws.close();
process.exit(report.passed===report.total ? 0 : 1);