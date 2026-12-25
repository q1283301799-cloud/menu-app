// v3.160 媒体/草稿增强 13 项行为回归
import fs from 'node:fs';
import path from 'node:path';
const port = Number(process.argv[2] || 9541);
const base = process.argv[3] || 'http://127.0.0.1:18767';
const artifacts = process.argv[4] || path.resolve('artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const add = (n, p, d = '') => { results.push({ name:n, pass:!!p, detail:String(d).slice(0,500) }); console.log((p ? 'PASS ' : 'FAIL ') + n + (p ? '' : ' :: ' + d)); };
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
  window.AndroidBridge = {
    isDesktop:false, getDeviceAbi(){return 'arm64-v8a';}, vibrate(){return true;},
    setKeepScreenOn(){}, updateWidget(){}, scheduleReminder(){return true;}, cancelAllReminders(){},
    requestNotificationPermission(){}, testReminderNotification(){}, saveFileEx(){return true;},
    deleteImage(url){ window.__deletedMedia.push(String(url)); },
    deleteVideo(url){ window.__deletedMedia.push(String(url)); }
  };
` });
await send('Page.navigate', { url: base + '/?mediaextras=' + Date.now() });
await sleep(1600);
for (let i = 0; i < 80; i++) {
  const r = await ev(`document.readyState==='complete' && typeof MenuMediaLibrary!=='undefined' && typeof MenuMediaExtras!=='undefined' && typeof MenuDraftExtras!=='undefined' && typeof MenuDrafts!=='undefined' && typeof openForm==='function'`, 1);
  if (r === true) break; await sleep(120);
}
await ev(`(()=>{ const g=document.querySelector('#termsGate'); if(g && !g.hidden){ const c=document.querySelector('#termsAgree'); if(c&&!c.checked)c.click(); const b=document.querySelector('#termsAccept'); if(b&&!b.disabled)b.click(); return true; } return false; })()`);
await sleep(1200);
await ev(`localStorage.removeItem('menu-media-trash-v1'); localStorage.removeItem('menu-media-audit-v1'); localStorage.removeItem('menu-media-meta-v1'); localStorage.removeItem('menu-drafts-v1'); localStorage.removeItem('menu-draft-autosave-v1'); state.dishes=[]; state.diary=[]; state.wallImages=[]; save('dishes'); save('diary'); save('wall');`);

// 1. 媒体回收站：移入(保留文件/移除引用) -> 恢复 -> 再移入 -> 彻底删除
const trash1 = await ev(`(async()=>{
  const M=MenuMediaExtras, L=MenuMediaLibrary, u='http://127.0.0.1:9/media/images/tr1.jpg';
  window.__deletedMedia.length=0; state.dishes=[{id:'trd',name:'回收测试',images:[u],stepImages:[]}]; state.diary=[]; state.wallImages=[];
  const moved=M.moveToTrash([u],{name:'tr1.jpg',size:1234});
  const afterMove={img:state.dishes[0].images.length,deleted:window.__deletedMedia.slice(),trash:M.listTrash().map(t=>t.kind+':'+t.url)};
  const rec=M.listTrash().find(t=>t.kind==='media'&&t.url===u);
  const restored=rec?M.restoreTrash(rec.id):false;
  const afterRestore={img:state.dishes[0].images.slice(),trash:M.listTrash().length};
  M.moveToTrash([u],{name:'tr1.jpg',size:1234});
  const rec2=M.listTrash().find(t=>t.kind==='media'&&t.url===u);
  if(rec2) M.purgeTrash(rec2.id);
  return { moved, afterMove, restored, afterRestore, afterPurge:{deleted:window.__deletedMedia.slice(),trash:M.listTrash().length} };
})()`);
add('媒体回收站：移入保留文件并移除引用，可恢复引用，彻底删除才清理文件', trash1 && trash1.moved && trash1.moved.length===1 && trash1.afterMove.img===0 && trash1.afterMove.deleted.length===0 && trash1.restored && trash1.afterRestore.img.includes('http://127.0.0.1:9/media/images/tr1.jpg') && trash1.afterPurge.deleted.includes('http://127.0.0.1:9/media/images/tr1.jpg') && trash1.afterPurge.trash===0, JSON.stringify(trash1));

// 2. 回收站到期自动清理
const expiry = await ev(`(()=>{
  const M=MenuMediaExtras, u='http://127.0.0.1:9/media/images/expired.jpg';
  window.__deletedMedia.length=0; state.dishes=[{id:'ex',name:'过期',images:[u]}]; save('dishes');
  M.moveToTrash([u],{name:'expired.jpg'});
  const a=JSON.parse(localStorage.getItem('menu-media-trash-v1')||'[]'); a.forEach(t=>{ if(t.url===u) t.expiresAt=Date.now()-1000; }); localStorage.setItem('menu-media-trash-v1',JSON.stringify(a));
  const n=M.cleanupExpiredTrash(true);
  return { n, left:M.listTrash().filter(t=>t.url===u).length, deleted:window.__deletedMedia.slice() };
})()`);
add('回收站到期自动清理过期项并删除文件', expiry && expiry.n>=1 && expiry.left===0 && expiry.deleted.includes('http://127.0.0.1:9/media/images/expired.jpg'), JSON.stringify(expiry));

// 3. 孤立媒体扫描与清理
const orphan = await ev(`(async()=>{
  window.__deletedMedia.length=0; const M=MenuMediaExtras;
  const used='http://127.0.0.1:9/media/images/used.jpg', free='http://127.0.0.1:9/media/images/orphan.jpg';
  state.dishes=[{id:'o1',name:'有引用',images:[used]}]; state.diary=[]; state.wallImages=[]; save('dishes');
  M.mockDiskFiles=[{url:used,name:'used.jpg',type:'image',size:100},{url:free,name:'orphan.jpg',type:'image',size:5000}];
  const r=await M.scanOrphans();
  const c=await M.cleanupOrphans(r.files);
  return { supported:r.supported, names:r.files.map(f=>f.name), total:r.totalBytes, c, deleted:window.__deletedMedia.slice() };
})()`);
add('孤立媒体扫描只报告无引用文件，并可一键清理', orphan && orphan.supported && orphan.names.length===1 && orphan.names[0]==='orphan.jpg' && orphan.total===5000 && orphan.c.deleted===1 && orphan.deleted.includes('http://127.0.0.1:9/media/images/orphan.jpg'), JSON.stringify(orphan));

// 4. 重复媒体识别(哈希)与合并引用
const dup = await ev(`(async()=>{
  const M=MenuMediaExtras; const a='http://127.0.0.1:9/media/images/dupA.jpg', b='http://127.0.0.1:9/media/images/dupB.jpg';
  state.dishes=[{id:'du1',name:'A',images:[a]},{id:'du2',name:'B',images:[b]}]; state.diary=[]; state.wallImages=[];
  const oldFetch=window.fetch;
  window.fetch=async(url,opts)=>{ if(String(url).includes('/media/images/dup')) return new Response(new Uint8Array([1,2,3,4,5,6,7,8]),{status:200}); return oldFetch(url,opts); };
  let gs=[]; try{ gs=await M.findDuplicates(); }finally{ window.fetch=oldFetch; }
  const g=gs[0]||{items:[]}; const keep=g.items[0]&&g.items[0].url; const other=g.items[1]&&g.items[1].url;
  const res=keep&&other?M.mergeDuplicates(keep,[other]):null;
  return { groups:gs.length, size:g.items.length, keep, other, res, imgs:state.dishes.map(d=>d.images[0]), trashed:M.listTrash().map(t=>t.url) };
})()`);
add('重复媒体按 SHA-256 分组，合并后引用指向保留项且副本进回收站', dup && dup.groups>=1 && dup.size===2 && dup.res && dup.res.replaced>=1 && dup.imgs.every(u=>u===dup.keep) && dup.trashed.includes(dup.other), JSON.stringify(dup));

// 5. 媒体批量操作 UI + 筛选/排序
const batch = await ev(`(async()=>{
  const M=MenuMediaExtras; window.confirmDanger=async()=>true; window.__deletedMedia.length=0;
  localStorage.removeItem('menu-media-trash-v1');
  const i1='http://127.0.0.1:9/media/images/batch1.jpg', v1='http://127.0.0.1:9/media/videos/batch1.mp4';
  state.dishes=[{id:'b1',name:'批量',images:[i1],video:{name:'batch1.mp4',url:v1}}]; state.diary=[]; state.wallImages=[]; save('dishes');
  openSettings('data'); await new Promise(r=>setTimeout(r,80));
  document.querySelector('#mediaManagerOpen').click(); await new Promise(r=>setTimeout(r,100));
  const hasFilter=!!document.querySelector('#meFilter'), hasSort=!!document.querySelector('#meSort');
  const f=document.querySelector('#meFilter'); f.value='video'; f.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,50));
  const videoRows=document.querySelectorAll('#mediaMgrList .media-row').length;
  const cks=document.querySelectorAll('.me-check'); if(cks[0]) cks[0].click();
  document.querySelector('#meBatchDel').click(); await new Promise(r=>setTimeout(r,120));
  const res={hasFilter,hasSort,videoRows,trash:M.listTrash().map(t=>t.url),left:state.dishes[0].video};
  const c=document.querySelector('#mediaMgrClose'); if(c) c.click(); return res;
})()`);
add('媒体中心支持筛选/排序/勾选批量移入回收站', batch && batch.hasFilter && batch.hasSort && batch.videoRows===1 && batch.trash.includes('http://127.0.0.1:9/media/videos/batch1.mp4') && batch.left===null, JSON.stringify(batch));

// 6. 压缩预设/低分辨率跳过/预览/队列
const comp = await ev(`(async()=>{
  const M=MenuMediaExtras, L=MenuMediaLibrary;
  const saver=L.resolvePreset({preset:'saver'}), balance=L.resolvePreset({preset:'balance'}), quality=L.resolvePreset({preset:'quality'});
  const c=document.createElement('canvas'); c.width=640; c.height=480; const g=c.getContext('2d'); g.fillStyle='#09f'; g.fillRect(0,0,640,480);
  const blob=await new Promise(r=>c.toBlob(r,'image/png')); const file=new File([blob],'small.png',{type:'image/png'});
  const pv=await M.previewCompression(file,'image',{preset:'balance'});
  const qid=M.enqueueCompression({name:'q.png',type:'image',fn:async()=>{ await new Promise(r=>setTimeout(r,30)); return {compressed:true,size:10}; }});
  await new Promise(r=>setTimeout(r,120));
  const t=M.queue.tasks.find(x=>x.id===qid);
  return { saver,balance,quality,pv:{skipped:pv.skipped,width:pv.width,height:pv.height,compressed:pv.compressed,originalSize:pv.originalSize,afterSize:pv.afterSize},q:t&&t.status };
})()`);
add('压缩预设/预览/队列：低于目标分辨率跳过，队列任务完成', comp && comp.saver.imageW===1280 && comp.saver.videoW===854 && comp.balance.imageW===1920 && comp.balance.videoW===1280 && comp.quality.imageW===2560 && comp.quality.videoH===1080 && comp.pv.skipped===true && comp.pv.width===640 && comp.pv.compressed===false && comp.q==='done', JSON.stringify(comp));

// 7. 视频封面与媒体信息(预览返回 poster/时长/原始分辨率) + 元数据落库
const vmeta = await ev(`(async()=>{
  const M=MenuMediaExtras, L=MenuMediaLibrary; const old=L.compressVideoFile;
  L.compressVideoFile=async()=>({compressed:true,width:1280,height:720,originalWidth:1920,originalHeight:1080,duration:3.2,poster:'data:image/png;base64,AAAA',size:1000,originalSize:5000,savedBytes:4000,preset:'balance'});
  let pv; try{ pv=await M.previewCompression({name:'v.mp4',type:'video/mp4',size:5000},'video'); }finally{ L.compressVideoFile=old; }
  M.recordMeta('http://127.0.0.1:9/media/videos/meta.mp4',{width:1280,height:720,duration:3.2,poster:pv.poster,size:1000});
  const meta=M.getMeta('http://127.0.0.1:9/media/videos/meta.mp4');
  return { pv:{poster:pv.poster,duration:pv.duration,width:pv.width,height:pv.height,originalWidth:pv.originalWidth,savedBytes:pv.savedBytes}, meta };
})()`);
add('视频预览产出首帧封面/时长/原始分辨率，并可记录媒体信息', vmeta && vmeta.pv.poster && vmeta.pv.duration===3.2 && vmeta.pv.originalWidth===1920 && vmeta.pv.width===1280 && vmeta.meta && vmeta.meta.duration===3.2 && vmeta.meta.poster, JSON.stringify(vmeta));

// 8. 媒体使用地图
const usage = await ev(`(()=>{
  const M=MenuMediaExtras, u='http://127.0.0.1:9/media/images/map.jpg';
  state.dishes=[{id:'m1',name:'地图菜',images:[u],stepImages:[u]}]; state.diary=[{id:'md',title:'地图日记',photos:[u]}]; state.wallImages=[];
  localStorage.setItem('menu-drafts-v1',JSON.stringify([{id:'mdr',type:'dish',title:'地图草稿',media:[u],payload:{images:[u]}}]));
  const refs=M.usageOf(u); M.openUsageMap(u);
  const text=(document.querySelector('#sheet')||{}).innerText||'';
  const jumps=document.querySelectorAll('[data-usage-jump]').length;
  window.closeModal();
  return { refs:refs.map(r=>r.label), text:text.includes('媒体使用地图')&&text.includes('地图菜')&&text.includes('地图日记')&&text.includes('地图草稿'), jumps };
})()`);
add('媒体使用地图列出菜品/步骤/日记/草稿引用并可跳转', usage && usage.refs.length>=4 && usage.text && usage.jumps===usage.refs.length, JSON.stringify(usage));

// 9. 备份包含草稿与回收站
const backup = await ev(`(()=>{
  const M=MenuMediaExtras;
  localStorage.setItem('menu-drafts-v1',JSON.stringify([{id:'bd1',type:'dish',title:'备份草稿',media:['http://127.0.0.1:9/media/images/bd.jpg'],payload:{images:['http://127.0.0.1:9/media/images/bd.jpg']}}]));
  state.dishes=[{id:'bk',name:'备份菜',images:['http://127.0.0.1:9/media/images/bk.jpg']}]; save('dishes');
  M.moveToTrash(['http://127.0.0.1:9/media/images/bk.jpg'],{name:'bk.jpg'});
  const d=buildBackupData();
  const refs=(typeof backupMediaRefs==='function'?backupMediaRefs(d):[]).map(r=>r.url||r);
  return { hasDrafts:Array.isArray(d.drafts)&&d.drafts.some(x=>x.id==='bd1'), hasTrash:Array.isArray(d.mediaTrash)&&d.mediaTrash.some(x=>x.kind==='media'), refsHasDraft:refs.some(u=>String(u).includes('bd.jpg')), refsHasTrash:refs.some(u=>String(u).includes('bk.jpg')) };
})()`);
add('备份数据包含草稿与媒体回收站，媒体引用覆盖两者', backup && backup.hasDrafts && backup.hasTrash && backup.refsHasDraft && backup.refsHasTrash, JSON.stringify(backup));

// 10. 缺失媒体修复（占位图/重新关联/移除引用）
const missing = await ev(`(async()=>{
  const M=MenuMediaExtras; const u1='http://127.0.0.1:9/media/images/miss1.jpg', u2='http://127.0.0.1:9/media/images/miss2.jpg', u3='http://127.0.0.1:9/media/images/miss3.jpg', newU='http://127.0.0.1:9/media/images/new.jpg';
  state.dishes=[{id:'ms',name:'缺失',images:[u1,u2,u3]}]; state.diary=[]; state.wallImages=[]; save('dishes');
  M.mockDiskFiles=[];
  const r=await M.scanMissing();
  const p=M.repairMissing(u1,'placeholder'); const rl=M.repairMissing(u2,'relink',newU); const rm=M.repairMissing(u3,'remove');
  return { supported:r.supported, n:r.missing.length, p, rl, rm, imgs:state.dishes[0].images };
})()`);
add('缺失媒体扫描与修复：占位图/重新关联/移除失效引用', missing && missing.supported && missing.n>=3 && missing.p.ok && missing.rl.ok && missing.rl.changed>=1 && missing.imgs[0].startsWith('data:image/svg+xml') && missing.imgs[1]==='http://127.0.0.1:9/media/images/new.jpg' && missing.imgs.length===2, JSON.stringify(missing));

// 11. 草稿库搜索/筛选/置顶/批量删除
const draftUI = await ev(`(async()=>{
  window.confirmDanger=async()=>true; localStorage.removeItem('menu-drafts-v1'); localStorage.removeItem('menu-media-trash-v1');
  MenuDrafts.save('dish',{title:'番茄炒蛋',subtitle:'菜品草稿',payload:{name:'番茄炒蛋'},media:['http://127.0.0.1:9/media/images/dr1.jpg']});
  MenuDrafts.save('memo',{title:'购物备忘',subtitle:'备忘草稿',payload:{title:'购物备忘',content:'买鸡蛋'}});
  MenuDrafts.save('dish',{title:'红烧肉',subtitle:'菜品草稿',payload:{name:'红烧肉'}});
  MenuDrafts.openLibrary('all'); await new Promise(r=>setTimeout(r,60));
  const texts0=(document.querySelector('#sheet')||{}).innerText||'';
  const search=document.querySelector('#draftSearch'); search.value='番茄'; search.dispatchEvent(new Event('input')); await new Promise(r=>setTimeout(r,60));
  const filtered=document.querySelectorAll('#draftLibList .draft-card').length;
  const pin=document.querySelector('[data-draft-pin]'); if(pin) pin.click(); await new Promise(r=>setTimeout(r,50));
  const pinned=MenuDrafts.list('dish').find(d=>d.title==='番茄炒蛋').pinned===true;
  const s2=document.querySelector('#draftSearch'); if(s2){ s2.value=''; s2.dispatchEvent(new Event('input')); }
  document.querySelector('#draftTypeFilter').value='dish'; document.querySelector('#draftTypeFilter').dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,50));
  const cks=document.querySelectorAll('.draft-check'); let checked=0; cks.forEach(c=>{ c.click(); checked++; });
  document.querySelector('#draftBatchDel').click(); await new Promise(r=>setTimeout(r,150));
  const c=document.querySelector('#draftLibClose'); if(c) c.click();
  return { texts0:texts0.includes('全部草稿')&&texts0.includes('番茄炒蛋')&&texts0.includes('购物备忘'), filtered, pinned, checked, left:MenuDrafts.list().length, trash:MenuMediaExtras.listTrash().length };
})()`);
add('草稿库支持全部总览/搜索/类型筛选/置顶/批量删除', draftUI && draftUI.texts0 && draftUI.filtered===1 && draftUI.pinned && draftUI.checked>=1 && draftUI.left<3 && draftUI.trash>=1, JSON.stringify(draftUI));

// 12. 草稿自动保存捕获与恢复提示
const autos = await ev(`(async()=>{
  localStorage.removeItem('menu-draft-autosave-v1'); closeModal(); openForm(null); await new Promise(r=>setTimeout(r,60));
  document.querySelector('#fName').value='自动保存测试菜'; document.querySelector('#fSteps').value='步骤一';
  MenuDraftExtras.tick(); const snap=MenuDraftExtras.readSnap();
  document.querySelector('#fCancel').click(); await new Promise(r=>setTimeout(r,60));
  const p=document.querySelector('[data-draft-choice="draft"]'); if(p){ /* keep snapshot for crash simulation */ const c=document.querySelector('[data-draft-choice="cancel"]'); if(c) c.click(); }
  localStorage.setItem('menu-draft-autosave-v1',JSON.stringify(snap));
  MenuDraftExtras.offerRecovery(); await new Promise(r=>setTimeout(r,60));
  const modalText=(document.querySelector('#sheet')||{}).innerText||''; const btn=!!document.querySelector('#autosaveRecover');
  const rec=document.querySelector('#autosaveRecover'); if(rec) rec.click(); await new Promise(r=>setTimeout(r,80));
  const name=(document.querySelector('#fName')||{}).value||'';
  closeModal(); MenuDraftExtras.clearSnap();
  return { kind:snap&&snap.kind, name:name, modalHas:modalText.includes('自动保存'), btn };
})()`);
add('草稿自动保存捕获编辑内容，重启后可恢复', autos && autos.kind==='dish' && autos.modalHas && autos.btn && autos.name==='自动保存测试菜', JSON.stringify(autos));

// 13. 草稿冲突对比与处理选择
const conflict = await ev(`(async()=>{
  state.dishes=[{id:'orig1',name:'原名',steps:'旧步骤',images:[]}]; save('dishes');
  const d={id:'drc1',type:'dish',title:'冲突草稿',sourceId:'orig1',payload:{editId:'orig1',name:'新名',steps:'新步骤',images:[]}};
  MenuDraftExtras.resumeDraft(d,'dish'); await new Promise(r=>setTimeout(r,60));
  const text=(document.querySelector('#sheet')||{}).innerText||'';
  const hasBtns=!!document.querySelector('#draftOverwrite')&&!!document.querySelector('#draftSaveNew')&&!!document.querySelector('#draftDrop');
  const diff=MenuDraftExtras.diffDraft(d,state.dishes[0]).map(x=>x.field);
  window.closeModal();
  // 原内容已删除时的提示
  state.dishes=[]; save('dishes'); MenuDraftExtras.resumeDraft(Object.assign({},d,{sourceId:'missing',payload:{editId:'missing',name:'孤儿草稿',steps:''}}),'dish'); await new Promise(r=>setTimeout(r,50));
  const goneText=(document.querySelector('#sheet')||{}).innerText||''; const noOverwrite=!document.querySelector('#draftOverwrite');
  window.closeModal();
  // 放弃草稿进入回收站且保留媒体
  window.confirmDanger=async()=>true; localStorage.removeItem('menu-media-trash-v1');
  const dd=MenuDrafts.save('dish',{title:'待放弃',payload:{name:'待放弃',images:['http://127.0.0.1:9/media/images/drop.jpg']}});
  window.__deletedMedia.length=0; MenuDraftExtras.dropDraft(dd,'dish');
  return { text:text.includes('草稿冲突处理')&&text.includes('原名')&&text.includes('新名'), hasBtns, diff, gone:goneText.includes('原内容已删除')&&noOverwrite, dropLeft:MenuDrafts.get(dd.id), trashHas:MenuMediaExtras.listTrash().some(t=>t.kind==='draft'), fileKept:!window.__deletedMedia.includes('http://127.0.0.1:9/media/images/drop.jpg') };
})()`);
add('草稿冲突弹窗展示字段差异与原内容缺失提示；放弃草稿进入回收站', conflict && conflict.text && conflict.hasBtns && conflict.diff.includes('name') && conflict.diff.includes('steps') && conflict.gone && conflict.dropLeft===null && conflict.trashHas && conflict.fileKept, JSON.stringify(conflict));

// 14. 审计日志与导出
const audit = await ev(`(()=>{
  const M=MenuMediaExtras; const logs=M.listAudit(); const before=logs.length;
  M.audit('test','回归测试记录');
  const after=M.listAudit(); const exported=M.exportReport('audit-test.json',{logs:after});
  return { before, has:after.some(l=>l.action==='test'&&l.detail==='回归测试记录'), exported };
})()`);
add('媒体删除/清理/修复等操作写入审计日志并可导出', audit && audit.has && audit.exported===true, JSON.stringify(audit));


// 15. 数据页内容总管理：存储总览下方查看视频/图片/日记，打开视频并删除，批量删除
const datahub = await ev(`(async()=>{
  window.__hubConfirmMsgs=[]; window.confirmDanger = async(t,m)=>{ window.__hubConfirmMsgs.push(String(m||'')); return true; };
  localStorage.removeItem('menu-media-trash-v1');
  const vid='http://127.0.0.1:9/media/videos/datahub.mp4', img='http://127.0.0.1:9/media/images/datahub.jpg';
  state.dishes=[{id:'dh1',name:'总管理菜',images:[img],stepImages:[],video:{name:'datahub.mp4',url:vid}}];
  state.diary=[{id:'dhdr1',date:'2026-12-25',title:'总管理日记一',content:'日记正文',photos:[img]},{id:'dhdr2',date:'2026-12-24',title:'总管理日记二',content:'另一篇',photos:[]}];
  state.wallImages=[]; save('dishes'); save('diary');
  MenuMediaExtras.recordMeta(vid,{size:2048,duration:2,width:1280,height:720});
  localStorage.removeItem('menu-drafts-v1');
  openSettings('data'); await new Promise(r=>setTimeout(r,300));
  const card=document.querySelector('#dataMediaHubCard');
  const pos=document.querySelector('#storageOverviewCard') && document.querySelector('#storageOverviewCard').nextElementSibling===card;
  const summary=(document.querySelector('#dataMediaSummary')||{}).textContent||'';
  const videoRows=document.querySelectorAll('#dataMediaList .data-hub-row').length;
  const videoText=(document.querySelector('#dataMediaList')||{}).innerText||'';
  // 打开视频预览并删除
  const openBtn=document.querySelector('#dataMediaList [data-dh-open]'); if(openBtn) openBtn.click();
  await new Promise(r=>setTimeout(r,60));
  const player=document.querySelector('#hubOpenVideo');
  const playerSrc=player && player.getAttribute('src');
  const delInPreview=document.querySelector('#hubOpenDel'); if(delInPreview) delInPreview.click();
  await new Promise(r=>setTimeout(r,180));
  // 图片：列出多处引用并打开归属地图
  const imgTab=document.querySelector('[data-datahub-tab="image"]'); if(imgTab) imgTab.click(); await new Promise(r=>setTimeout(r,60));
  const imgRows=document.querySelectorAll('#dataMediaList .data-hub-row').length;
  const imgText=(document.querySelector('#dataMediaList')||{}).innerText||'';
  const usageBtn=document.querySelector('#dataMediaList [data-dh-usage]'); if(usageBtn) usageBtn.click(); await new Promise(r=>setTimeout(r,60));
  const usageText=(document.querySelector('#sheet')||{}).innerText||'';
  const usageJumps=document.querySelectorAll('[data-usage-jump]').length;
  const uClose=document.querySelector('#usageMapClose'); if(uClose) uClose.click(); await new Promise(r=>setTimeout(r,40));
  const selAll=document.querySelector('#dataHubSelectAll'); if(selAll){ selAll.click(); selAll.dispatchEvent(new Event('change')); }
  const hint=(document.querySelector('#dataHubSelectedHint')||{}).textContent||'';
  const batch=document.querySelector('#dataHubBatchDel'); if(batch) batch.click(); await new Promise(r=>setTimeout(r,180));
  // 日记批量删除
  const diaryTab=document.querySelector('[data-datahub-tab="diary"]'); if(diaryTab) diaryTab.click(); await new Promise(r=>setTimeout(r,60));
  const diaryRows=document.querySelectorAll('#dataMediaList .data-hub-row').length;
  const selAll2=document.querySelector('#dataHubSelectAll'); if(selAll2){ selAll2.click(); selAll2.dispatchEvent(new Event('change')); }
  const batch2=document.querySelector('#dataHubBatchDel'); if(batch2) batch2.click(); await new Promise(r=>setTimeout(r,180));
  const out={ card:!!card, pos, summary, videoRows, videoText, playerSrc, imgText, usageText, usageJumps, confirms:window.__hubConfirmMsgs, hint, imgRows, diaryRows, imgs:state.dishes[0].images.length, video:state.dishes[0].video, diaries:(state.diary||[]).length, trash:MenuMediaExtras.listTrash().map(t=>t.kind+':'+(t.url||t.title)) };
  closeModal(); closeSettings(); return out;
})()`);
add('数据页存储总览下方提供内容总管理，可查看视频并打开删除，批量删除图片与日记', datahub && datahub.card && datahub.pos && datahub.summary.includes('视频 1') && datahub.summary.includes('图片 1') && datahub.summary.includes('日记 2') && datahub.videoRows===1 && datahub.videoText.includes('datahub.mp4') && datahub.playerSrc==='http://127.0.0.1:9/media/videos/datahub.mp4' && datahub.hint.includes('1') && datahub.imgRows===1 && datahub.diaryRows===2 && datahub.imgs===0 && datahub.video===null && datahub.diaries===0 && datahub.trash.some(x=>x.includes('datahub.mp4')) && datahub.trash.some(x=>x.includes('datahub.jpg')) && datahub.trash.some(x=>x.includes('diary')||x.includes('日记')), JSON.stringify(datahub));
add('内容总管理结合媒体使用地图：列出菜品/日记引用、支持跳转，删除提示保留引用情况', datahub && datahub.imgText.includes('引用 2 处') && datahub.imgText.includes('总管理菜') && datahub.imgText.includes('总管理日记一') && datahub.usageText.includes('媒体使用地图') && datahub.usageText.includes('总管理菜') && datahub.usageText.includes('总管理日记一') && datahub.usageJumps===2 && datahub.confirms.some(m=>m.includes('当前引用')&&m.includes('删除后没有其他位置保留引用')) && datahub.confirms.some(m=>m.includes('删除后将移除以上全部引用')), JSON.stringify({imgText:datahub&&datahub.imgText,usageText:datahub&&datahub.usageText,usageJumps:datahub&&datahub.usageJumps,confirms:datahub&&datahub.confirms}));

const report = { total:results.length, passed:results.filter(r=>r.pass).length, failed:results.filter(r=>!r.pass), errors };
fs.writeFileSync(path.join(artifacts,'feat-media-extras-report.json'), JSON.stringify(report,null,2));
console.log(JSON.stringify({ total:report.total, passed:report.passed, failed:report.failed, errors },null,2));
ws.close();
process.exit(report.passed===report.total ? 0 : 1);
