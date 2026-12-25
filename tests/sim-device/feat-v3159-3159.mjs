// v3.160 媒体统一管理 / 媒体随菜品与草稿删除 / 通用草稿箱 / 上传压缩
import fs from 'node:fs';
import path from 'node:path';
const port = Number(process.argv[2] || 9538);
const base = process.argv[3] || 'http://127.0.0.1:18767';
const artifacts = process.argv[4] || path.resolve('artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const add = (n, p, d = '') => { results.push({ name: n, pass: !!p, detail: String(d).slice(0, 400) }); console.log((p ? 'PASS ' : 'FAIL ') + n + (p ? '' : ' :: ' + d)); };
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.error ? { __cdpError: m.error } : (m.result ?? {})); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || 'exception');
});
const send = (method, params = {}) => new Promise(r => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression, tries = 4) => {
  let last = '';
  for (let a = 0; a < tries; a++) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (!r) { last = 'empty'; await sleep(250); continue; }
    if (r.__cdpError) { last = r.__cdpError.message || 'cdp'; if (!/context|navigat|target|destroy|closed/i.test(last)) return { __error: last }; await sleep(300); continue; }
    if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
    return r.result?.value;
  }
  return { __error: last };
};
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__deletedMedia = [];
  window.AndroidBridge = {
    isDesktop:false, getDeviceAbi(){return 'arm64-v8a';}, vibrate(){return true;},
    setKeepScreenOn(){}, updateWidget(){}, scheduleReminder(){return true;}, cancelAllReminders(){},
    requestNotificationPermission(){}, testReminderNotification(){}, saveFileEx(){return true;},
    deleteImage(url){ window.__deletedMedia.push(String(url)); },
    deleteVideo(url){ window.__deletedMedia.push(String(url)); }
  };
` });
await send('Page.navigate', { url: base + '/?v3159=' + Date.now() });
await sleep(1500);
for (let i = 0; i < 80; i++) {
  const r = await ev(`document.readyState==='complete' && typeof MenuMediaLibrary!=='undefined' && typeof MenuDrafts!=='undefined' && typeof openForm==='function'`, 1);
  if (r === true) break;
  await sleep(120);
}
await ev(`(()=>{ const g=document.querySelector('#termsGate'); if(g && !g.hidden){ const c=document.querySelector('#termsAgree'); if(c&&!c.checked)c.click(); const b=document.querySelector('#termsAccept'); if(b&&!b.disabled)b.click(); return true; } return false; })()`);
await sleep(1400);
for (let i = 0; i < 60; i++) { const r = await ev(`document.readyState==='complete' && typeof MenuMediaLibrary!=='undefined' && typeof MenuDrafts!=='undefined' && typeof openForm==='function'`, 1); if (r === true) break; await sleep(120); }

const lib = await ev(`({ has:!!window.MenuMediaLibrary, hasDrafts:!!window.MenuDrafts, hasEditor:typeof window.handleDishCancel==='function' && typeof window.handleDiaryCancel==='function' && typeof window.handleMemoCancel==='function', iw:MenuMediaLibrary.IMAGE_MAX_WIDTH, ih:MenuMediaLibrary.IMAGE_MAX_HEIGHT, vw:MenuMediaLibrary.VIDEO_MAX_WIDTH, vh:MenuMediaLibrary.VIDEO_MAX_HEIGHT })`);
add('媒体库/草稿箱/编辑器退出桥接脚本已加载且压缩上限为1080P/720P', lib && lib.has && lib.hasDrafts && lib.hasEditor && lib.iw === 1920 && lib.ih === 1080 && lib.vw === 1280 && lib.vh === 720, JSON.stringify(lib));

const img = await ev(`(async()=>{
  const mk=async(w,h)=>{ const c=document.createElement('canvas'); c.width=w; c.height=h; const g=c.getContext('2d'); g.fillStyle='#c33'; g.fillRect(0,0,w,h); const blob=await new Promise(r=>c.toBlob(r,'image/png')); const f=new File([blob],'x.png',{type:'image/png'}); return await MenuMediaLibrary.compressImageFile(f); };
  const land=await mk(3840,2160); const port=await mk(2160,3840);
  return { lw:land.width, lh:land.height, pw:port.width, ph:port.height };
})()`);
add('图片上传压缩：横屏 3840×2160 → 1920×1080，竖屏 2160×3840 → 1080×1920', img && img.lw === 1920 && img.lh === 1080 && img.pw === 1080 && img.ph === 1920, JSON.stringify(img));

const del = await ev(`(()=>{
  window.__deletedMedia.length=0;
  state.dishes=[]; state.diary=[]; state.wallImages=[];
  const d={ id:'d1', name:'媒体测试菜', images:['http://127.0.0.1:9/media/images/a.jpg','http://127.0.0.1:9/media/images/shared.jpg'], stepImages:['http://127.0.0.1:9/media/images/step.jpg'], video:{name:'v.mp4',url:'http://127.0.0.1:9/media/videos/d1.mp4'} };
  state.dishes=[d]; state.diary=[{id:'dd',photos:['http://127.0.0.1:9/media/images/diary.jpg']}];
  const rem=[];
  const oldDish=d; const remaining=[]; state.dishes=remaining;
  cleanupDishMedia(oldDish, remaining);
  return { deleted:window.__deletedMedia.slice(), images:d.images.length, video:!!d.video };
})()`);
add('删除菜品时同步删除应用内图片/步骤图/视频文件', del && del.deleted.includes('http://127.0.0.1:9/media/images/a.jpg') && del.deleted.includes('http://127.0.0.1:9/media/images/step.jpg') && del.deleted.includes('http://127.0.0.1:9/media/videos/d1.mp4') && !del.deleted.includes('http://127.0.0.1:9/media/images/diary.jpg'), JSON.stringify(del));

const mgr = await ev(`(()=>{
  window.__deletedMedia.length=0;
  const img='http://127.0.0.1:9/media/images/m1.jpg', vid='http://127.0.0.1:9/media/videos/m1.mp4';
  state.dishes=[{id:'md1',name:'管理测试',images:[img],stepImages:[],video:{name:'v.mp4',url:vid}}];
  const r1=MenuMediaLibrary.removeMediaEverywhere(img);
  const r2=MenuMediaLibrary.removeMediaEverywhere(vid);
  return { deleted:window.__deletedMedia.slice(), r1, r2, images:state.dishes[0].images.length, video:state.dishes[0].video };
})()`);
add('统一媒体管理删除会移除引用并删除文件', mgr && mgr.r1.deleted && mgr.r2.deleted && mgr.images === 0 && mgr.video === null && mgr.deleted.includes('http://127.0.0.1:9/media/images/m1.jpg') && mgr.deleted.includes('http://127.0.0.1:9/media/videos/m1.mp4'), JSON.stringify(mgr));

const mgrUI = await ev(`(async()=>{
  window.__deletedMedia.length=0;
  const img='http://127.0.0.1:9/media/images/ui-manage.jpg', vid='http://127.0.0.1:9/media/videos/ui-manage.mp4';
  localStorage.removeItem('menu-drafts-v1'); state.diary=[]; state.wallImages=[];
  state.dishes=[{id:'ui1',name:'UI管理测试',images:[img],stepImages:[],video:{name:'ui.mp4',url:vid}}];
  save('dishes');
  MenuMediaLibrary.renderSummary();
  openSettings('data');
  await new Promise(r=>setTimeout(r,80));
  document.querySelector('#mediaManagerOpen').click();
  await new Promise(r=>setTimeout(r,80));
  const text=(document.querySelector('#sheet')||{}).innerText||'';
  const rows0=document.querySelectorAll('#mediaMgrList [data-media-del]').length;
  for(let k=0;k<2;k++){
    const delBtn=document.querySelector('#mediaMgrList [data-media-del]');
    if(!delBtn) break;
    delBtn.click();
    await new Promise(r=>setTimeout(r,80));
    const ok=document.querySelector('#cdOk'); if(ok) ok.click();
    await new Promise(r=>setTimeout(r,150));
  }
  const trashed=MenuMediaExtras.listTrash().map(t=>t.url);
  // 彻底删除回收站项后才物理删除文件
  const trashTab=document.querySelector('[data-me-tab="trash"]'); if(trashTab) trashTab.click();
  await new Promise(r=>setTimeout(r,60));
  for(let k=0;k<3;k++){
    const pb=document.querySelector('[data-trash-purge]'); if(!pb) break;
    pb.click(); await new Promise(r=>setTimeout(r,50));
    const ok=document.querySelector('#cdOk'); if(ok) ok.click();
    await new Promise(r=>setTimeout(r,120));
  }
  const close=document.querySelector('#mediaMgrClose'); if(close) close.click();
  return { opened:text.includes('媒体管理')&&text.includes('ui-manage')&&text.includes('视频'), rows0, trashed, deleted:window.__deletedMedia.slice(), hasImg:state.dishes[0].images.length, hasVideo:!!state.dishes[0].video };
})()`);
add('统一媒体管理弹窗列出图片/视频，移入回收站后彻底删除可清理引用及文件', mgrUI && mgrUI.opened && mgrUI.rows0 === 2 && mgrUI.hasImg === 0 && mgrUI.hasVideo === false && mgrUI.trashed.includes('http://127.0.0.1:9/media/images/ui-manage.jpg') && mgrUI.trashed.includes('http://127.0.0.1:9/media/videos/ui-manage.mp4') && mgrUI.deleted.includes('http://127.0.0.1:9/media/images/ui-manage.jpg') && mgrUI.deleted.includes('http://127.0.0.1:9/media/videos/ui-manage.mp4'), JSON.stringify(mgrUI));

const draft = await ev(`(async()=>{
  localStorage.removeItem('menu-drafts-v1'); window.__deletedMedia.length=0;
  state.dishes=[];
  openForm(null);
  document.querySelector('#fName').value='草稿菜品';
  document.querySelector('#fSteps').value='1. 测试';
  tempImages.push('http://127.0.0.1:9/media/images/draft-dish.jpg');
  document.querySelector('#fCancel').click();
  await new Promise(r=>setTimeout(r,80));
  const prompt=!!document.querySelector('#draftExitPrompt');
  const saveBtn=document.querySelector('[data-draft-choice="draft"]');
  if(saveBtn) saveBtn.click();
  await new Promise(r=>setTimeout(r,120));
  const list=MenuDrafts.list('dish');
  const libBtn=document.querySelector('#dishDraftsBtn');
  libBtn.click();
  await new Promise(r=>setTimeout(r,50));
  const modalText=(document.querySelector('#sheet')||{}).innerText||'';
  const close=document.querySelector('#draftLibClose'); if(close) close.click();
  return { prompt, count:list.length, name:list[0]&&list[0].title, media:list[0]&&list[0].media, modalHas:modalText.includes('草稿菜品')&&modalText.includes('继续编辑'), deleted:window.__deletedMedia.slice() };
})()`);
add('菜品编辑取消可选择保存到草稿箱，菜品页草稿箱可打开并展示草稿', draft && draft.prompt && draft.count === 1 && draft.name === '草稿菜品' && draft.media && draft.media.includes('http://127.0.0.1:9/media/images/draft-dish.jpg') && draft.modalHas && draft.deleted.length === 0, JSON.stringify(draft));

const resumeDish = await ev(`(async()=>{
  document.querySelector('#dishDraftsBtn').click();
  await new Promise(r=>setTimeout(r,50));
  const b=document.querySelector('[data-draft-resume]'); if(b) b.click();
  await new Promise(r=>setTimeout(r,80));
  const name=(document.querySelector('#fName')||{}).value||'';
  const imgs=typeof tempImages!=='undefined' ? tempImages.slice() : [];
  document.querySelector('#fCancel').click();
  await new Promise(r=>setTimeout(r,60));
  const save=document.querySelector('[data-draft-choice="draft"]'); if(save) save.click();
  await new Promise(r=>setTimeout(r,100));
  return { name, imgs, count:MenuDrafts.list('dish').length };
})()`);
add('菜品草稿箱点击继续编辑可恢复草稿文字与图片', resumeDish && resumeDish.name === '草稿菜品' && resumeDish.imgs.includes('http://127.0.0.1:9/media/images/draft-dish.jpg') && resumeDish.count === 1, JSON.stringify(resumeDish));

const draftDel = await ev(`(async()=>{
  window.__deletedMedia.length=0;
  document.querySelector('#dishDraftsBtn').click();
  await new Promise(r=>setTimeout(r,50));
  const delBtn=document.querySelector('[data-draft-del]');
  if(delBtn) delBtn.click();
  await new Promise(r=>setTimeout(r,60));
  const ok=document.querySelector('#cdOk'); if(ok) ok.click(); else { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('删除')); if(b) b.click(); }
  await new Promise(r=>setTimeout(r,150));
  const close=document.querySelector('#draftLibClose'); if(close) close.click();
  const trashed=MenuMediaExtras.listTrash().filter(t=>t.kind==='draft'||t.kind==='media').map(t=>[t.kind,t.title,t.url].join('|'));
  // 彻底删除回收站草稿后媒体文件随之清理
  MenuMediaExtras.listTrash().filter(t=>t.kind==='draft').forEach(t=>MenuMediaExtras.purgeTrash(t.id));
  return { left:MenuDrafts.list('dish').length, trashed, deleted:window.__deletedMedia.slice() };
})()`);
add('删除菜品草稿时进入回收站，彻底删除后清理草稿媒体与记录', draftDel && draftDel.left === 0 && draftDel.trashed.some(x=>x.includes('草稿')) && draftDel.deleted.includes('http://127.0.0.1:9/media/images/draft-dish.jpg'), JSON.stringify(draftDel));

const diaryDraft = await ev(`(async()=>{
  state.diary=[{id:'ddraft1',date:'2026-12-24',title:'日记草稿一',dishName:'',cookTime:0,rating:0,content:'草稿文字',photos:['http://127.0.0.1:9/media/images/diary-draft.jpg'],draft:true,createdAt:Date.now(),updatedAt:Date.now()}];
  window.__deletedMedia.length=0;
  const btn=document.querySelector('#diaryDraftsBtn'); btn.click();
  await new Promise(r=>setTimeout(r,50));
  const text=(document.querySelector('#sheet')||{}).innerText||'';
  const delBtn=document.querySelector('[data-draft-del]');
  if(delBtn) delBtn.click();
  await new Promise(r=>setTimeout(r,60));
  const ok=document.querySelector('#cdOk'); if(ok) ok.click();
  await new Promise(r=>setTimeout(r,150));
  const close=document.querySelector('#draftLibClose'); if(close) close.click();
  const trashed=MenuMediaExtras.listTrash().filter(t=>t.kind==='diary'||t.kind==='draft').map(t=>t.title);
  MenuMediaExtras.listTrash().filter(t=>t.kind==='diary'||t.kind==='draft').forEach(t=>MenuMediaExtras.purgeTrash(t.id));
  return { shown:text.includes('日记草稿一')&&text.includes('继续编辑'), count:(state.diary||[]).filter(x=>x.draft).length, trashed, deleted:window.__deletedMedia.slice() };
})()`);
add('日记页草稿箱可打开；删除日记草稿进入回收站后彻底删除文字与照片', diaryDraft && diaryDraft.shown && diaryDraft.count === 0 && diaryDraft.trashed.length>=1 && diaryDraft.deleted.includes('http://127.0.0.1:9/media/images/diary-draft.jpg'), JSON.stringify(diaryDraft));

const memoDraft = await ev(`(async()=>{
  localStorage.removeItem('menu-drafts-v1');
  document.querySelector('#memoNew').click();
  await new Promise(r=>setTimeout(r,50));
  document.querySelector('#memoTitle').value='备忘草稿';
  document.querySelector('#memoContent').value='备忘正文';
  document.querySelector('#memoCancel').click();
  await new Promise(r=>setTimeout(r,60));
  const b=document.querySelector('[data-draft-choice="draft"]'); if(b) b.click();
  await new Promise(r=>setTimeout(r,100));
  const list=MenuDrafts.list('memo');
  document.querySelector('#memoDraftsBtn').click();
  await new Promise(r=>setTimeout(r,50));
  const text=(document.querySelector('#sheet')||{}).innerText||'';
  const close=document.querySelector('#draftLibClose'); if(close) close.click();
  return { count:list.length, title:list[0]&&list[0].title, content:list[0]&&list[0].payload&&list[0].payload.content, shown:text.includes('备忘草稿') };
})()`);
add('备忘编辑取消可选择保存草稿，备忘页草稿箱可打开恢复', memoDraft && memoDraft.count === 1 && memoDraft.title === '备忘草稿' && memoDraft.content === '备忘正文' && memoDraft.shown, JSON.stringify(memoDraft));

const report = { total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass), errors };
fs.writeFileSync(path.join(artifacts, 'feat-v3159-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ total: report.total, passed: report.passed, failed: report.failed, errors }, null, 2));
ws.close();
process.exit(report.passed === report.total ? 0 : 1);
