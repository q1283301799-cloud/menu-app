// v3.166 内容总管理识别自定义文件夹 + 设置页子标签回归
import fs from 'node:fs';
import path from 'node:path';
const port = Number(process.argv[2] || 9541);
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
  const customVid = 'http://127.0.0.1:9/custom-media/video/Y3VzdG9tL3ZpZGVvL2NsaXAubXA0/custom-clip.mp4';
  const customImg = 'http://127.0.0.1:9/custom-media/image/Y3VzdG9tL3BpY3MvcGljLmpwZw/custom-pic.jpg';
  window.__mockCustom = [
    { name:'custom-clip.mp4', url:customVid, type:'video', size:4096, mtime:Date.now()-1000, source:'custom', folderKind:'video', folder:'我的视频' },
    { name:'custom-pic.jpg', url:customImg, type:'image', size:2048, mtime:Date.now()-2000, source:'custom', folderKind:'image', folder:'我的图片' }
  ];
  window.AndroidBridge = {
    isDesktop:false, getDeviceAbi(){return 'arm64-v8a';}, vibrate(){return true;},
    setKeepScreenOn(){}, updateWidget(){}, scheduleReminder(){return true;}, cancelAllReminders(){},
    requestNotificationPermission(){}, testReminderNotification(){}, saveFileEx(){return true;},
    listMediaFiles(){ return JSON.stringify({ ok:true, files:window.__mockCustom.slice() }); },
    deleteImage(url){ window.__deletedMedia.push(String(url)); window.__mockCustom = window.__mockCustom.filter(f=>f.url!==url); },
    deleteVideo(url){ window.__deletedMedia.push(String(url)); window.__mockCustom = window.__mockCustom.filter(f=>f.url!==url); }
  };
` });
await send('Page.navigate', { url: base + '/?settingscustom=' + Date.now() });
await sleep(1500);
for (let i = 0; i < 80; i++) {
  const r = await ev(`document.readyState==='complete' && typeof MenuMediaExtras!=='undefined' && typeof MenuSettingsSubnav!=='undefined' && typeof openSettings==='function'`, 1);
  if (r === true) break; await sleep(120);
}
await ev(`(()=>{ const g=document.querySelector('#termsGate'); if(g && !g.hidden){ const c=document.querySelector('#termsAgree'); if(c&&!c.checked)c.click(); const b=document.querySelector('#termsAccept'); if(b&&!b.disabled)b.click(); return true; } return false; })()`);
await sleep(1000);
await ev(`state.dishes=[]; state.diary=[]; state.wallImages=[]; save('dishes'); save('diary'); save('wall'); localStorage.removeItem('menu-media-trash-v1'); localStorage.removeItem('menu-media-audit-v1'); window.confirmDanger = async()=>true;`);

// 1. 内容总管理识别自定义文件夹视频/图片，并显示来源
const hub = await ev(`(async()=>{
  openSettings('data'); await new Promise(r=>setTimeout(r,360));
  const summary=(document.querySelector('#dataMediaSummary')||{}).textContent||'';
  const vTab=(document.querySelector('#dataHubTabVideo')||{}).textContent||'';
  const iTab=(document.querySelector('#dataHubTabImage')||{}).textContent||'';
  const vText=(document.querySelector('#dataMediaList')||{}).innerText||'';
  const openBtn=document.querySelector('#dataMediaList [data-dh-open]'); if(openBtn) openBtn.click();
  await new Promise(r=>setTimeout(r,50));
  const player=document.querySelector('#hubOpenVideo'); const src=player&&player.getAttribute('src');
  const h3=(document.querySelector('#sheet h3')||{}).textContent||'';
  const modalText=(document.querySelector('#sheet')||{}).innerText||'';
  const close=document.querySelector('#hubOpenClose'); if(close) close.click();
  return { summary, vTab, iTab, vText, src, h3, modalText };
})()`);
add('内容总管理列出自定义文件夹视频：计入汇总、标签显示来源、可打开预览', hub && hub.summary.includes('视频 1') && hub.vTab.includes('视频 (1)') && hub.vText.includes('custom-clip.mp4') && hub.vText.includes('自定义文件夹') && hub.vText.includes('我的视频') && hub.src === 'http://127.0.0.1:9/custom-media/video/Y3VzdG9tL3ZpZGVvL2NsaXAubXA0/custom-clip.mp4' && hub.modalText.includes('我的视频'), JSON.stringify(hub));

const imgHub = await ev(`(async()=>{
  const t=document.querySelector('[data-datahub-tab="image"]'); if(t) t.click(); await new Promise(r=>setTimeout(r,180));
  const text=(document.querySelector('#dataMediaList')||{}).innerText||'';
  const iTab=(document.querySelector('#dataHubTabImage')||{}).textContent||'';
  return { text, iTab };
})()`);
add('内容总管理列出自定义文件夹图片并显示文件夹名', imgHub && imgHub.text.includes('custom-pic.jpg') && imgHub.text.includes('我的图片') && imgHub.iTab.includes('图片 (1)'), JSON.stringify(imgHub));

// 1b. 自定义内容的归属：跨端口/主机名的引用可匹配，使用地图展示来源文件夹；无引用时不再误报“可安全清理”
const customUsage = await ev(`(async()=>{
  const picUrl='http://127.0.0.1:9/custom-media/image/Y3VzdG9tL3BpY3MvcGljLmpwZw/custom-pic.jpg';
  const altUrl='http://localhost:18765/custom-media/image/Y3VzdG9tL3BpY3MvcGljLmpwZw/custom-pic.jpg';
  state.dishes=[{ id:'d-custom-usage', name:'自定义归属菜', images:[altUrl], stepImages:[], video:null }];
  state.diary=[{ id:'dy-custom-usage', title:'自定义归属日记', photos:[altUrl] }];
  state.wallImages=[{ id:'w-custom-usage', name:'自定义归属成果', url:altUrl }];
  localStorage.setItem('menu-drafts-v1', JSON.stringify([{ id:'dr-custom-usage', type:'dish', title:'自定义归属草稿', media:[altUrl], payload:{ images:[altUrl] } }]));
  save('dishes'); save('diary'); save('wall');
  const imgTab=document.querySelector('[data-datahub-tab="image"]'); if(imgTab) imgTab.click(); await new Promise(r=>setTimeout(r,260));
  const rows=Array.from(document.querySelectorAll('#dataMediaList .data-hub-row'));
  const row=rows.find(r=>r.innerText.includes('custom-pic.jpg'));
  const rowText=row?row.innerText:'';
  const btn=row&&row.querySelector('[data-dh-usage]'); if(btn) btn.click(); await new Promise(r=>setTimeout(r,80));
  const usageText=(document.querySelector('#sheet')||{}).innerText||'';
  const sourceEl=document.querySelector('#usageMapSource');
  const jumps=document.querySelectorAll('[data-usage-jump]').length;
  const close=document.querySelector('#usageMapClose'); if(close) close.click();
  const vt=document.querySelector('[data-datahub-tab="video"]'); if(vt) vt.click(); await new Promise(r=>setTimeout(r,220));
  const vrow=Array.from(document.querySelectorAll('#dataMediaList .data-hub-row')).find(r=>r.innerText.includes('custom-clip.mp4'));
  const vbtn=vrow&&vrow.querySelector('[data-dh-usage]'); if(vbtn) vbtn.click(); await new Promise(r=>setTimeout(r,80));
  const usageV=(document.querySelector('#sheet')||{}).innerText||'';
  const close2=document.querySelector('#usageMapClose'); if(close2) close2.click();
  state.dishes=[]; state.diary=[]; state.wallImages=[]; localStorage.removeItem('menu-drafts-v1');
  save('dishes'); save('diary'); save('wall');
  const it=document.querySelector('[data-datahub-tab="image"]'); if(it) it.click(); await new Promise(r=>setTimeout(r,180));
  return { rowCount:rows.length, rowText, usageText, sourceText:sourceEl&&sourceEl.textContent, jumps, usageV };
})()`);
add('自定义内容归属：跨端口引用匹配菜品/日记/成果墙/草稿，使用地图显示来源文件夹，无引用不误报可安全清理', customUsage && customUsage.rowCount===1 && customUsage.rowText.includes('归属：自定义文件夹') && customUsage.rowText.includes('我的图片') && customUsage.rowText.includes('引用 4 处') && customUsage.usageText.includes('媒体使用地图') && customUsage.usageText.includes('自定义归属菜') && customUsage.usageText.includes('自定义归属日记') && customUsage.usageText.includes('自定义归属成果') && customUsage.usageText.includes('自定义归属草稿') && customUsage.jumps===5 && customUsage.sourceText && customUsage.sourceText.includes('归属：') && customUsage.sourceText.includes('自定义文件夹') && customUsage.sourceText.includes('我的图片') && customUsage.usageV.includes('归属：') && customUsage.usageV.includes('我的视频') && !customUsage.usageV.includes('可安全清理') && customUsage.usageV.includes('移入媒体回收站'), JSON.stringify(customUsage));

// 2. 删除自定义视频进入回收站，恢复后回到列表；彻底删除才调用原生删除并移除
const delFlow = await ev(`(async()=>{
  const videoUrl='http://127.0.0.1:9/custom-media/video/Y3VzdG9tL3ZpZGVvL2NsaXAubXA0/custom-clip.mp4';
  const t=document.querySelector('[data-datahub-tab="video"]'); if(t) t.click(); await new Promise(r=>setTimeout(r,160));
  const del=document.querySelector('#dataMediaList [data-dh-del]'); if(del) del.click(); await new Promise(r=>setTimeout(r,220));
  const afterDel={ rowText:(document.querySelector('#dataMediaList')||{}).innerText||'', trash:MenuMediaExtras.listTrash().map(x=>({id:x.id,url:x.url,kind:x.kind})) };
  const rec=MenuMediaExtras.listTrash().find(x=>x.url===videoUrl);
  const restored=rec?MenuMediaExtras.restoreTrash(rec.id):false; await new Promise(r=>setTimeout(r,260));
  const afterRestore={ rowText:(document.querySelector('#dataMediaList')||{}).innerText||'', deleted:window.__deletedMedia.slice() };
  const del2=document.querySelector('#dataMediaList [data-dh-del]'); if(del2) del2.click(); await new Promise(r=>setTimeout(r,200));
  const rec2=MenuMediaExtras.listTrash().find(x=>x.url===videoUrl);
  if(rec2) MenuMediaExtras.purgeTrash(rec2.id); await new Promise(r=>setTimeout(r,260));
  return { afterDel, restored, afterRestore, recFound:!!rec, rec2Found:!!rec2, afterPurge:{ rowText:(document.querySelector('#dataMediaList')||{}).innerText||'', deleted:window.__deletedMedia.slice(), mock:window.__mockCustom.map(f=>f.name), trash:MenuMediaExtras.listTrash().length } };
})()`);
add('自定义视频删除进入回收站、可恢复，彻底删除后调用原生删除并刷新列表', delFlow && delFlow.recFound && !delFlow.afterDel.rowText.includes('custom-clip.mp4') && delFlow.afterDel.trash.some(x=>x.url==='http://127.0.0.1:9/custom-media/video/Y3VzdG9tL3ZpZGVvL2NsaXAubXA0/custom-clip.mp4') && delFlow.restored && delFlow.afterRestore.rowText.includes('custom-clip.mp4') && delFlow.afterRestore.deleted.length===0 && delFlow.rec2Found && delFlow.afterPurge.deleted.includes('http://127.0.0.1:9/custom-media/video/Y3VzdG9tL3ZpZGVvL2NsaXAubXA0/custom-clip.mp4') && !delFlow.afterPurge.rowText.includes('custom-clip.mp4') && !delFlow.afterPurge.mock.includes('custom-clip.mp4'), JSON.stringify(delFlow));

// 3. 媒体中心包含自定义文件夹条目，筛选“自定义文件夹”只剩自定义项，并可创建 URL 精确删除
const panel = await ev(`(async()=>{
  const imgUrl='http://127.0.0.1:9/custom-media/image/Y3VzdG9tL3BpY3MvcGljLmpwZw/custom-pic.jpg';
  const open=document.querySelector('#dataMediaOpenCenter'); if(open) open.click(); await new Promise(r=>setTimeout(r,280));
  const allText=(document.querySelector('#mediaMgrList')||{}).innerText||'';
  const hasOpt=!!document.querySelector('#meFilter option[value="custom"]');
  const f=document.querySelector('#meFilter'); if(f){ f.value='custom'; f.dispatchEvent(new Event('change')); } await new Promise(r=>setTimeout(r,80));
  const customRows=document.querySelectorAll('#mediaMgrList .media-row').length;
  const customText=(document.querySelector('#mediaMgrList')||{}).innerText||'';
  const del=document.querySelector('#mediaMgrList [data-media-del]'); if(del) del.click(); await new Promise(r=>setTimeout(r,220));
  const afterDel={ rows:document.querySelectorAll('#mediaMgrList .media-row').length, trash:MenuMediaExtras.listTrash().map(x=>x.url) };
  const rec=MenuMediaExtras.listTrash().find(x=>x.url===imgUrl);
  if(rec) MenuMediaExtras.purgeTrash(rec.id); await new Promise(r=>setTimeout(r,80));
  const c=document.querySelector('#mediaMgrClose'); if(c) c.click();
  return { allText, hasOpt, customRows, customText, afterDel, recFound:!!rec, deleted:window.__deletedMedia.slice(), mock:window.__mockCustom.map(f=>f.name) };
})()`);
add('媒体中心展示自定义文件夹媒体、支持按自定义文件夹筛选并按 URL 删除', panel && panel.allText.includes('custom-pic.jpg') && panel.hasOpt && panel.customRows===1 && panel.customText.includes('自定义文件夹') && panel.customText.includes('我的图片') && panel.afterDel.rows===0 && panel.recFound && panel.deleted.includes('http://127.0.0.1:9/custom-media/image/Y3VzdG9tL3BpY3MvcGljLmpwZw/custom-pic.jpg') && !panel.mock.includes('custom-pic.jpg'), JSON.stringify(panel));

// 4. 孤立媒体扫描排除自定义文件夹，避免一键清理误删用户目录文件
const orphan = await ev(`(async()=>{
  const r=await MenuMediaExtras.scanOrphans([
    { name:'custom-pic.jpg', url:'http://127.0.0.1:9/custom-media/image/Y3VzdG9tL3BpY3MvcGljLmpwZw/custom-pic.jpg', type:'image', size:2048 },
    { name:'app-orphan.jpg', url:'http://127.0.0.1:9/media/images/app-orphan.jpg', type:'image', size:100 }
  ]);
  return { supported:r.supported, names:r.files.map(f=>f.name), total:r.totalBytes };
})()`);
add('孤立媒体扫描排除自定义文件夹（保留原有应用内孤立清理范围）', orphan && orphan.supported && orphan.names.includes('app-orphan.jpg') && !orphan.names.includes('custom-pic.jpg') && orphan.total===100, JSON.stringify(orphan));

// 5. 设置各主标签页均生成子标签，点击 chip 进入独立子页（hash/仅显示目标项/返回栏）
const nav = await ev(`(async()=>{
  const out={};
  const panes={ general:'#settingsGeneralPane', appearance:'#settingsAppearanceHost', data:'#settingsDataHost', api:'#settingsApiPane', about:'#settingsAboutPane' };
  for(const tab of ['general','appearance','data','api','about']){
    const btn=document.querySelector('#settingsTabs [data-settings-tab="'+tab+'"]'); if(btn) btn.click(); await new Promise(r=>setTimeout(r,70));
    const pane=document.querySelector(panes[tab]);
    const navs=pane?pane.querySelectorAll('.settings-subnav'):[];
    const chips=navs[0]?Array.from(navs[0].querySelectorAll('.settings-subnav-chip')):[];
    out[tab]={ navCount:navs.length, chips:chips.length, titles:chips.map(c=>c.textContent.trim()), allTargets:chips.every(c=>{ const el=document.getElementById(c.dataset.subnavTarget); return !!(el && el.classList.contains('settings-subnav-target')); }), active:chips.filter(c=>c.classList.contains('on')).length };
  }
  const dataTab=document.querySelector('#settingsTabs [data-settings-tab="data"]'); if(dataTab) dataTab.click(); await new Promise(r=>setTimeout(r,100));
  const dataChips=Array.from(document.querySelectorAll('#settingsDataHost .settings-subnav-chip'));
  const body=document.querySelector('#settingsOverlay .settings-body');
  const chip=dataChips.find(c=>c.textContent.includes('内容总管理'));
  const last=dataChips[dataChips.length-1]; if(last) last.click(); await new Promise(r=>setTimeout(r,140));
  const afterLast={ hash:location.hash, lastTarget:last&&last.dataset.subnavTarget, lastKey:last&&last.dataset.subnavKey, subpageMode:!!document.querySelector('#settingsDataHost.settings-subpage-mode') };
  if(chip) chip.click(); await new Promise(r=>setTimeout(r,140));
  const target=chip?document.getElementById(chip.dataset.subnavTarget):null;
  const targets=Array.from(document.querySelectorAll('#settingsDataHost .settings-subnav-target'));
  const othersHidden=targets.filter(el=>el!==target).every(el=>getComputedStyle(el).display==='none');
  const bar=document.querySelector('#settingsDataHost .settings-subpage-bar');
  const crumb=bar?bar.querySelector('.settings-subpage-crumb'):null;
  const activeVisible=target?getComputedStyle(target).display!=='none':false;
  out.dataClick={ found:!!chip, targetId:target&&target.id, targetOn:!!(chip&&chip.classList.contains('on')), navSticky:!!document.querySelector('#settingsDataHost .settings-subnav'), hash:location.hash, subpageMode:!!document.querySelector('#settingsDataHost.settings-subpage-mode'), activeVisible, othersHidden, barVisible:!!(bar && !bar.hidden), crumb:crumb?String(crumb.textContent||'').trim():'', afterLast, scrollTop:body?body.scrollTop:-1 };
  const backBtn=bar&&bar.querySelector('.settings-subpage-back'); if(backBtn) backBtn.click(); await new Promise(r=>setTimeout(r,100));
  const backTargets=Array.from(document.querySelectorAll('#settingsDataHost .settings-subnav-target'));
  out.afterBack={ hash:location.hash, subpageMode:!!document.querySelector('#settingsDataHost.settings-subpage-mode'), barHidden:!!(bar && bar.hidden), allVisible:backTargets.length>0 && backTargets.every(el=>getComputedStyle(el).display!=='none') };
  return out;
})()`);
const navOk = nav && ['general','appearance','data','api','about'].every(t=>nav[t] && nav[t].navCount===1 && nav[t].chips>=2 && nav[t].allTargets && nav[t].active===1) && nav.general.titles.includes('界面语言') && nav.general.titles.includes('GitHub 项目') && nav.data.chips>=15 && nav.data.titles.includes('存储容量总览') && nav.data.titles.includes('内容总管理') && nav.api.titles.includes('API 管理中心') && nav.about.titles.includes('检查更新') && nav.dataClick.found && nav.dataClick.targetId==='dataMediaHubCard' && nav.dataClick.targetOn && nav.dataClick.navSticky && nav.dataClick.hash==='#settings/data/mediaHub' && nav.dataClick.subpageMode && nav.dataClick.activeVisible && nav.dataClick.othersHidden && nav.dataClick.barVisible && nav.dataClick.crumb.includes('内容总管理') && nav.dataClick.afterLast.hash==='#settings/data/'+nav.dataClick.afterLast.lastKey && nav.dataClick.afterLast.subpageMode && nav.afterBack.hash==='#settings/data' && !nav.afterBack.subpageMode && nav.afterBack.barHidden && nav.afterBack.allVisible;
add('设置 5 个主标签均生成子标签导航，点击 chip 进入内容总管理独立子页并可返回', navOk, JSON.stringify(nav));

const report = { total:results.length, passed:results.filter(r=>r.pass).length, failed:results.filter(r=>!r.pass), errors };
fs.writeFileSync(path.join(artifacts,'feat-settings-custom-3159-report.json'), JSON.stringify(report,null,2));
console.log(JSON.stringify({ total:report.total, passed:report.passed, failed:report.failed, errors },null,2));
ws.close();
process.exit(report.passed===report.total ? 0 : 1);
