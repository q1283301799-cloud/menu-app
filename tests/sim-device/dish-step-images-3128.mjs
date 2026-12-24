// v3.128 菜品步骤配图（图文教程逐步配图）回归测试。
// 覆盖：逐步添加/更换/移除配图、顶部教程图回退、保存与编辑清理、取消回收、详情页逐步图文、
// 做饭模式逐步图片、旧菜谱兼容、validateDish 清洗、备份引用、媒体 URL 归一化、删除清理、存储统计与重载持久化。
// Usage: node dish-step-images-3128.mjs <cdp-port> <base-url> <artifacts-dir>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const artifacts = process.argv[4] || path.join(__dirname, 'artifacts');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; const errors = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail).slice(0, 600) });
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
const _evalOk = async (label, expression) => {
  const r = await ev(expression);
  if (r && r.__error) { ok(label, false, r.__error); return null; }
  return r;
};
await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__v3128 = { picks: 0, deleted: [], pickStep: 0 };
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; }, vibrate(){ return true; },
    scheduleReminder(){ return true; }, cancelAllReminders(){}, requestNotificationPermission(){ return true; }, testReminderNotification(){ return true; },
    updateWidget(){}, setKeepScreenOn(){}, saveFileEx(){ return true; },
    pickImage(){ window.__v3128.picks++; window.__v3128.lastPickPending = (typeof pendingStepImageIndex !== 'undefined') ? pendingStepImageIndex : null; },
    deleteImage(url){ window.__v3128.deleted.push(String(url)); return JSON.stringify({ ok:true }); },
    deleteVideo(url){ return true; },
    importImageData(dishId, index, data){ (window.__v3128.mig || (window.__v3128.mig = [])).push([String(dishId), Number(index)]); return true; }
  };
` });
await send('Page.navigate', { url: base + '/?stepImages128=' + Date.now() });
await sleep(1000);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1800);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}

/* ---------- 1. 解析与旧数据兼容 ---------- */
const parseRes = await ev(`(()=>{
  try{
    const texts = parseTutorialStepTexts('1. 切番茄\\n2、打散鸡蛋 3) 下锅\\n\\n 4. 出锅 ');
    const d1 = { steps:'1. 切番茄\\n2. 炒蛋', images:['cover','tut1','tut2'], stepImages:['stepA',''] };
    const c1 = parseCookSteps(d1);
    const legacy = { steps:'切\\n炒', images:['cover','tut1','tut2'] };
    const c2 = parseCookSteps(legacy);
    const explicitAll = parseCookSteps({ steps:'一\\n二', images:['c','t1','t2'], stepImages:['own1','own2'] });
    const galleryOnly = parseCookSteps({ steps:'', images:['c','t1','t2'] });
    return { texts, c1, c2, explicitAll, galleryOnly };
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
if (!parseRes || parseRes.err) ok('parse helpers run', false, parseRes && parseRes.err);
else {
  ok('parseTutorialStepTexts splits numbered/multi-line steps', JSON.stringify(parseRes.texts) === JSON.stringify(['切番茄','打散鸡蛋','下锅','出锅']), JSON.stringify(parseRes.texts));
  ok('parseCookSteps prefers explicit stepImages, keeps gap fallback to tutorial', parseRes.c1.length === 2 && parseRes.c1[0].image === 'stepA' && parseRes.c1[1].image === 'tut2', JSON.stringify(parseRes.c1));
  ok('legacy dish without stepImages still uses images[1..] tutorial order', parseRes.c2[0].image === 'tut1' && parseRes.c2[1].image === 'tut2', JSON.stringify(parseRes.c2));
  ok('explicit stepImages override all tutorial slots when all filled', parseRes.explicitAll[0].image === 'own1' && parseRes.explicitAll[1].image === 'own2', JSON.stringify(parseRes.explicitAll));
  ok('steps empty still falls back to gallery-only behavior', parseRes.galleryOnly.length === 2 && parseRes.galleryOnly[0].image === 't1' && parseRes.galleryOnly[1].image === 't2' && /参考第 1 张/.test(parseRes.galleryOnly[0].text), JSON.stringify(parseRes.galleryOnly));
}

/* ---------- 2. validateDish 清洗 ---------- */
const valRes = await ev(`(()=>{
  try{
    const a = validateDish({ id:'v1', name:'测试', steps:'1. a\\n2. b', stepImages:['http://x/a.jpg','','data:image/jpeg;base64,AAA','javascript:alert(1)'] }).stepImages;
    const big = validateDish({ id:'v2', name:'测试2', stepImages:Array.from({length:35},(_,i)=> i===0 ? 'http://x/a.jpg' : '') }).stepImages;
    const bad = validateDish({ id:'v3', name:'测试3', stepImages:'http://x/a.jpg' }).stepImages;
    const legacy = validateDish({ id:'v4', name:'旧菜', steps:'1. 切\\n2. 炒', images:['data:image/jpeg;base64,AAA','http://x/t1.jpg','http://x/t2.jpg'] });
    return { a, big, bad, legacyStep: legacy.stepImages, legacyImgs: legacy.images.length };
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
if (!valRes || valRes.err) ok('validateDish runs', false, valRes && valRes.err);
else {
  ok('validateDish keeps valid stepImages and blanks unsafe/empty slots', JSON.stringify(valRes.a) === JSON.stringify(['http://x/a.jpg','','data:image/jpeg;base64,AAA']), JSON.stringify(valRes.a));
  ok('validateDish truncates stepImages to 30 and trims trailing blanks', Array.isArray(valRes.big) && valRes.big.length === 1 && valRes.big[0] === 'http://x/a.jpg', JSON.stringify(valRes.big));
  ok('validateDish non-array stepImages -> []', Array.isArray(valRes.bad) && valRes.bad.length === 0);
  ok('validateDish legacy dish stays compatible (stepImages empty, images kept)', valRes.legacyStep.length === 0 && valRes.legacyImgs === 3, JSON.stringify(valRes));
}

/* ---------- 3. 新增菜品：逐步添加/更换步骤配图 ---------- */
await ev(`(()=>{
  state.dishes = state.dishes.filter(d=>!/步骤图测试菜|旧菜对照/.test(d.name||''));
  if(!Array.isArray(state.cats) || !state.cats.length) state.cats = ['家常菜'];
  save(); renderDishes();
  openForm(null);
  document.querySelector('#fName').value = '步骤图测试菜';
  const ta = document.querySelector('#fSteps');
  ta.value = '1. 切番茄\\n2. 打散鸡蛋\\n3. 下锅翻炒';
  ta.dispatchEvent(new Event('input', { bubbles:true }));
  return true;
})()`);
await sleep(120);
const initialForm = await ev(`(()=>({
  rows: document.querySelectorAll('#stepImgBox .step-edit-row').length,
  texts: [...document.querySelectorAll('#stepImgBox .step-edit-text')].map(x=>x.textContent),
  pickLabels: [...document.querySelectorAll('#stepImgBox [data-step-pick]')].map(x=>x.textContent.trim()),
  thumbs: document.querySelectorAll('#stepImgBox .step-edit-thumb').length
}))()`);
ok('form renders one step-image row per parsed step with add buttons', initialForm.rows === 3 && JSON.stringify(initialForm.texts) === JSON.stringify(['切番茄','打散鸡蛋','下锅翻炒']) && initialForm.pickLabels.every(x=>x === '添加图片') && initialForm.thumbs === 0, JSON.stringify(initialForm));

// 步骤配图编辑区在 320px 与 1280px 宽度下不产生横向溢出
for (const [w, h, mobile] of [[320, 700, true], [1280, 800, false]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await sleep(160);
  const layout = await ev(`(()=>{
    const box = document.querySelector('#stepImgBox');
    const rows = [...box.querySelectorAll('.step-edit-row, [data-step-pick], #stepImgBox')];
    const maxRight = Math.max(...rows.map(r=>r.getBoundingClientRect().right));
    const maxLeft = Math.min(...rows.map(r=>r.getBoundingClientRect().left));
    return { iw: window.innerWidth, sw: document.documentElement.scrollWidth, maxRight, maxLeft, boxH: box.getBoundingClientRect().height };
  })()`);
  ok(`step-image editor fits without horizontal overflow at ${w}px`, layout && layout.sw <= layout.iw + 1 && layout.maxRight <= layout.iw + 0.5 && layout.maxLeft >= -0.5 && layout.boxH > 0, JSON.stringify(layout));
}
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await sleep(120);

// 第 1 步添加图片
await ev(`document.querySelector('#stepImgBox [data-step-pick="0"]').click(); true`);
const pick0 = await ev(`({ picks: window.__v3128.picks, pending: pendingStepImageIndex })`);
ok('clicking step add invokes AndroidBridge.pickImage with pending step index 0', pick0.picks === 1 && pick0.pending === 0, JSON.stringify(pick0));
await ev(`window.onNativeImagePicked('s1.jpg','http://127.0.0.1:1/media/images/steps/s1.jpg',1234); true`);
await sleep(80);
const afterStep0 = await ev(`(()=>{ const r=document.querySelector('#stepImgBox [data-step-row="0"]'); const img=r.querySelector('.step-edit-thumb'); return { src:img?img.getAttribute('src'):'', text:r.querySelector('.step-edit-tag').textContent, actions:[...r.querySelectorAll('button')].map(b=>b.textContent.trim()), rows:document.querySelectorAll('#stepImgBox .step-edit-row').length, row1Thumb:!!document.querySelector('#stepImgBox [data-step-row="1"] .step-edit-thumb'), pending:pendingStepImageIndex }; })()`);
ok('native picked step image fills row 0 only with replace/remove controls', afterStep0.src.endsWith('/steps/s1.jpg') && afterStep0.rows === 3 && afterStep0.row1Thumb === false && afterStep0.actions.includes('更换图片') && afterStep0.actions.includes('移除') && afterStep0.text === '已添加专属步骤图' && afterStep0.pending === -1, JSON.stringify(afterStep0));

// 第 2 步添加图片
await ev(`document.querySelector('#stepImgBox [data-step-pick="1"]').click(); window.onNativeImagePicked('s2.jpg','http://127.0.0.1:1/media/images/steps/s2.jpg',1234); true`);
await sleep(80);
// 更换第 1 步：旧临时图应回收
await ev(`document.querySelector('#stepImgBox [data-step-pick="0"]').click(); window.onNativeImagePicked('s1b.jpg','http://127.0.0.1:1/media/images/steps/s1b.jpg',2345); true`);
await sleep(80);
const afterReplace = await ev(`(()=>({ row0:document.querySelector('#stepImgBox [data-step-row="0"] .step-edit-thumb').getAttribute('src'), row1:document.querySelector('#stepImgBox [data-step-row="1"] .step-edit-thumb').getAttribute('src'), deleted:window.__v3128.deleted.slice() }))()`);
ok('replacing a newly-added step image updates row and deletes orphan temp image', afterReplace.row0.endsWith('/steps/s1b.jpg') && afterReplace.row1.endsWith('/steps/s2.jpg') && afterReplace.deleted.some(u=>u.endsWith('/steps/s1.jpg')) && !afterReplace.deleted.some(u=>u.endsWith('/steps/s1b.jpg')), JSON.stringify(afterReplace));

// 顶部上传器：封面 + 3 张教程图；步骤 3 应回退显示第 3 张教程图
await ev(`(()=>{
  const addTop = (name)=>document.querySelector('#upAdd').click() || window.onNativeImagePicked(name,'http://127.0.0.1:1/media/images/tut/'+name,1000);
  addTop('cover.jpg'); addTop('t1.jpg'); addTop('t2.jpg'); addTop('t3.jpg');
  return true;
})()`);
await sleep(120);
const afterTop = await ev(`(()=>{ const r2=document.querySelector('#stepImgBox [data-step-row="2"]'); return { topPicks:window.__v3128.picks, imgs:tempImages.slice(), thumb:r2.querySelector('.step-edit-thumb')?r2.querySelector('.step-edit-thumb').getAttribute('src'):'', label:r2.querySelector('[data-step-pick]').textContent.trim(), tag:r2.querySelector('.step-edit-tag').textContent }; })()`);
ok('top uploader adds gallery images without touching pending step target; step 3 previews tutorial fallback', afterTop.topPicks === 7 && afterTop.imgs.length === 4 && afterTop.thumb.endsWith('/tut/t3.jpg') && afterTop.label === '添加专属图片' && /第 3 张/.test(afterTop.tag), JSON.stringify(afterTop));

await ev(`document.querySelector('#fSave').click(); true`);
await sleep(450);
const saved = await ev(`(()=>{ const d=state.dishes.find(x=>x.name==='步骤图测试菜'); return d ? { id:d.id, stepImages:d.stepImages.slice(), images:d.images.slice(), steps:d.steps } : null; })()`);
ok('save persists stepImages aligned to steps and trims trailing blank (3 steps -> 2 images)', saved && JSON.stringify(saved.stepImages) === JSON.stringify(['http://127.0.0.1:1/media/images/steps/s1b.jpg','http://127.0.0.1:1/media/images/steps/s2.jpg']) && saved.images.length === 4 && saved.steps.includes('下锅翻炒'), JSON.stringify(saved));
const persistedRaw = await ev(`Object.keys(localStorage).some(k=>String(localStorage.getItem(k)||'').includes('steps/s1b.jpg'))`);
ok('localStorage write includes saved stepImages', persistedRaw === true, String(persistedRaw));

/* ---------- 4. 编辑：回显、移除已保存步骤图并清理 ---------- */
await ev(`openForm(${JSON.stringify(saved.id)}); true`);
await sleep(100);
const editForm = await ev(`(()=>({ rows:document.querySelectorAll('#stepImgBox .step-edit-row').length, row0:document.querySelector('#stepImgBox [data-step-row="0"] .step-edit-thumb').getAttribute('src'), row1:document.querySelector('#stepImgBox [data-step-row="1"] .step-edit-thumb').getAttribute('src'), row2:document.querySelector('#stepImgBox [data-step-row="2"] .step-edit-thumb').getAttribute('src'), row2tag:document.querySelector('#stepImgBox [data-step-row="2"] .step-edit-tag').textContent }))()`);
ok('edit form echoes own step images and tutorial fallback row', editForm.rows === 3 && editForm.row0.endsWith('/steps/s1b.jpg') && editForm.row1.endsWith('/steps/s2.jpg') && editForm.row2.endsWith('/tut/t3.jpg') && /第 3 张/.test(editForm.row2tag), JSON.stringify(editForm));
await ev(`window.__v3128.deleted = []; document.querySelector('#stepImgBox [data-step-rm="1"]').click(); true`);
await sleep(80);
const afterRemove = await ev(`(()=>({ row1thumb:document.querySelector('#stepImgBox [data-step-row="1"] .step-edit-thumb').getAttribute('src'), row1tag:document.querySelector('#stepImgBox [data-step-row="1"] .step-edit-tag').textContent, deleted:window.__v3128.deleted.slice(), temp:tempStepImages.slice() }))()`);
ok('removing saved step image falls back to tutorial and does not delete immediately', afterRemove.row1thumb.endsWith('/tut/t2.jpg') && /第 2 张/.test(afterRemove.row1tag) && afterRemove.deleted.length === 0 && afterRemove.temp[1] === '', JSON.stringify(afterRemove));
await ev(`document.querySelector('#fSave').click(); true`);
await sleep(450);
const edited = await ev(`(()=>{ const d=state.dishes.find(x=>x.name==='步骤图测试菜'); return { stepImages:d.stepImages.slice(), deleted:window.__v3128.deleted.slice() }; })()`);
ok('saving edit trims removed trailing step image and deletes old orphan file', JSON.stringify(edited.stepImages) === JSON.stringify(['http://127.0.0.1:1/media/images/steps/s1b.jpg']) && edited.deleted.some(u=>u.endsWith('/steps/s2.jpg')) && !edited.deleted.some(u=>u.endsWith('/steps/s1b.jpg')), JSON.stringify(edited));

/* ---------- 5. 取消编辑时回收新选步骤图，不动已保存图 ---------- */
await ev(`(()=>{ openForm(null); const ta=document.querySelector('#fSteps'); ta.value='1. 单独一步'; ta.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#fName').value='临时菜'; window.__v3128.deleted=[]; document.querySelector('#stepImgBox [data-step-pick="0"]').click(); window.onNativeImagePicked('cancel.jpg','http://127.0.0.1:1/media/images/steps/cancel.jpg',100); document.querySelector('#fCancel').click(); return true; })()`);
await sleep(100);
await ev(`(()=>{ const b=document.querySelector('[data-draft-choice="discard"]'); if(b) b.click(); return true; })()`);
await sleep(100);
const cancelRes = await ev(`({ deleted:window.__v3128.deleted.slice(), modal:!!document.querySelector('#modal.show'), rows:Array.isArray(state.dishes)&&state.dishes.some(d=>d.name==='临时菜') })`);
ok('cancel form deletes newly picked orphan step image and does not save dish', cancelRes.deleted.some(u=>u.endsWith('/steps/cancel.jpg')) && cancelRes.modal === false && cancelRes.rows === false, JSON.stringify(cancelRes));

/* ---------- 6. 详情页逐步图文 + 做饭模式 ---------- */
await ev(`openDetail(${JSON.stringify(saved.id)}); true`);
await sleep(100);
const detailRes = await ev(`(()=>{ const rows=[...document.querySelectorAll('#detailRecipeSteps .recipe-step')]; return { rows:rows.length, texts:rows.map(r=>r.querySelector('.recipe-step-text').textContent), imgs:rows.map(r=>{const i=r.querySelector('.recipe-step-img img'); return i?i.getAttribute('src'):'';}), extra:[...document.querySelectorAll('.thumbs img')].map(i=>i.getAttribute('src')), stepsPre:document.querySelectorAll('.steps').length }; })()`);
ok('detail page shows each step with own/fallback image and remaining tutorial gallery separately', detailRes.rows === 3 && JSON.stringify(detailRes.imgs) === JSON.stringify(['http://127.0.0.1:1/media/images/steps/s1b.jpg','http://127.0.0.1:1/media/images/tut/t2.jpg','http://127.0.0.1:1/media/images/tut/t3.jpg']) && JSON.stringify(detailRes.extra) === JSON.stringify(['http://127.0.0.1:1/media/images/tut/t1.jpg']) && detailRes.stepsPre === 0, JSON.stringify(detailRes));
await ev(`closeModal(); true`);
await ev(`openCookMode(${JSON.stringify(saved.id)}); true`);
await sleep(150);
const cook0 = await ev(`({ wrap:getComputedStyle(document.querySelector('#cookStepImageWrap')).display, src:document.querySelector('#cookStepImage').getAttribute('src'), meta:document.querySelector('#cookStepMeta').textContent })`);
await ev(`document.querySelector('#cookNext').click(); true`);
await sleep(80);
const cook1 = await ev(`({ src:document.querySelector('#cookStepImage').getAttribute('src'), meta:document.querySelector('#cookStepMeta').textContent })`);
ok('cooking mode shows own step image then fallback tutorial image on next step', cook0.wrap !== 'none' && cook0.src.endsWith('/steps/s1b.jpg') && /1 \/ 3/.test(cook0.meta) && cook1.src.endsWith('/tut/t2.jpg') && /2 \/ 3/.test(cook1.meta), JSON.stringify({ cook0, cook1 }));
await ev(`closeCookMode(); true`);
await sleep(80);

// 旧菜谱详情：无 stepImages，2 步回退到教程图，不显示额外图库
await ev(`(()=>{ state.dishes.push({ id:'legacy-step-128', name:'旧菜对照', cat:state.cats[0], tags:[], images:['http://127.0.0.1:1/media/images/tut/oldcover.jpg','http://127.0.0.1:1/media/images/tut/oldt1.jpg','http://127.0.0.1:1/media/images/tut/oldt2.jpg'], steps:'1. 切\\n2. 炒', url:'', video:null, rating:0, favorite:false, ingredients:[] }); openDetail('legacy-step-128'); return true; })()`);
await sleep(100);
const legacyDetail = await ev(`(()=>{ const rows=[...document.querySelectorAll('#detailRecipeSteps .recipe-step')]; return { rows:rows.length, imgs:rows.map(r=>{const i=r.querySelector('.recipe-step-img img'); return i?i.getAttribute('src'):'';}), thumbs:document.querySelectorAll('.thumbs img').length }; })()`);
ok('legacy dish detail renders tutorial images per step without extra gallery or crash', legacyDetail.rows === 2 && legacyDetail.imgs[0].endsWith('/oldt1.jpg') && legacyDetail.imgs[1].endsWith('/oldt2.jpg') && legacyDetail.thumbs === 0, JSON.stringify(legacyDetail));
await ev(`closeModal(); state.dishes = state.dishes.filter(d=>d.id !== 'legacy-step-128'); true`);

/* ---------- 7. 备份引用 / 删除清理 / 存储统计 / URL 归一化 ---------- */
const auxRes = await ev(`(()=>{
  try{
    const refs = backupMediaRefs();
    const stepRefs = refs.filter(r=>r.module === 'dish-step');
    const counts = summarizeStateStorageCounts({
      dishes:[
        { images:['a.jpg'], stepImages:['s1.jpg','s2.jpg',''] },
        { images:['a.jpg'], stepImages:['a.jpg'] }
      ],
      diary:[{ photos:['p.jpg'] }], wallImages:['w.jpg'], books:[], memos:[]
    });
    window.__v3128.deleted = [];
    cleanupDishMedia({ id:'x', images:[], stepImages:['http://127.0.0.1:1/media/images/steps/del-only.jpg'] }, []);
    const delOnly = window.__v3128.deleted.slice();
    const normDish = { id:'norm-step-128', name:'归一番', cat:'x', tags:[], images:[], stepImages:['http://127.0.0.1:59999/media/images/steps/n1.jpg','http://example.com/keep.jpg'], steps:'', url:'', video:null, rating:0, favorite:false, ingredients:[] };
    state.dishes.push(normDish);
    normalizeMediaStateUrls(null);
    const norm = state.dishes.find(d=>d.id==='norm-step-128').stepImages.slice();
    state.dishes = state.dishes.filter(d=>d.id !== 'norm-step-128');
    return { stepRefs, counts, delOnly, norm, origin: location.origin };
  }catch(e){ return { err:String(e && e.stack || e) }; }
})()`);
if (!auxRes || auxRes.err) ok('auxiliary integrations run', false, auxRes && auxRes.err);
else {
  ok('backupMediaRefs includes saved stepImages with dish-step module', auxRes.stepRefs.some(r=>r.url.endsWith('/steps/s1b.jpg')) && auxRes.stepRefs.some(r=>r.recordId === saved.id), JSON.stringify(auxRes.stepRefs));
  ok('summarizeStateStorageCounts counts unique dish step images', auxRes.counts.images === 6, JSON.stringify(auxRes.counts));
  ok('cleanupDishMedia deletes stepImages not referenced by remaining dishes', auxRes.delOnly.some(u=>u.endsWith('/steps/del-only.jpg')), JSON.stringify(auxRes.delOnly));
  ok('normalizeMediaStateUrls rewrites local stepImages origin and keeps external URLs', auxRes.norm[0] === auxRes.origin + '/media/images/steps/n1.jpg' && auxRes.norm[1] === 'http://example.com/keep.jpg', JSON.stringify(auxRes.norm));
}

/* ---------- 7b. 旧 dataURL 步骤配图迁移复用原生通道（index+1000） ---------- */
await ev(`(()=>{
  state.dishes.push({ id:'mig-step-128', name:'迁移对照', cat:state.cats[0], tags:[], images:['data:image/png;base64,BBB'], stepImages:['data:image/jpeg;base64,AAA',''], steps:'1. a\\n2. b', url:'', video:null, rating:0, favorite:false, ingredients:[] });
  window.__v3128.mig = [];
  migrateImagesToNative();
  return true;
})()`);
await sleep(280);
const migRes = await ev(`(()=>{
  const calls = (window.__v3128.mig || []).slice();
  window.onNativeImageMigrated('mig-step-128','1000','http://127.0.0.1:1/media/images/steps/mig1.jpg','mig1.jpg',10);
  const d = state.dishes.find(x=>x.id==='mig-step-128');
  const out = { calls, images0:d.images[0], step0:d.stepImages[0] };
  state.dishes = state.dishes.filter(x=>x.id !== 'mig-step-128');
  return out;
})()`);
ok('legacy dataURL stepImages migrate via importImageData index+1000 and callback updates step slot only', migRes && migRes.calls.some(c=>c[0]==='mig-step-128' && c[1]===1000) && migRes.calls.some(c=>c[0]==='mig-step-128' && c[1]===0) && migRes.step0.endsWith('/steps/mig1.jpg') && /^data:image\/png/.test(migRes.images0), JSON.stringify(migRes));

/* ---------- 8. 重载持久化 ---------- */
await sleep(350);
await send('Page.reload', { ignoreCache: true });
await sleep(1800);
const reloadRes = await ev(`(()=>{ const d=(state.dishes||[]).find(x=>x.name==='步骤图测试菜'); return d ? { stepImages:d.stepImages.slice(), images:d.images.slice(), steps:d.steps } : null; })()`);
ok('after reload dish stepImages survive storage compaction and validateDish', reloadRes && reloadRes.stepImages.length === 1 && reloadRes.stepImages[0].endsWith('/media/images/steps/s1b.jpg') && reloadRes.images.length === 4, JSON.stringify(reloadRes));

ok('no runtime exceptions during step-image suite', errors.length === 0, errors.join(' | ').slice(0, 500));

const passed = results.filter(r => r.pass).length;
const report = { suite: 'dish-step-images-3128', total: results.length, passed, failed: results.length - passed, results, errors };
fs.mkdirSync(artifacts, { recursive: true });
fs.writeFileSync(path.join(artifacts, 'dish-step-images-3128-report.json'), JSON.stringify(report, null, 2));
console.log(`[dish-step-images-3128] ${passed}/${results.length} passed`);
for (const r of results) if (!r.pass) console.log('  FAIL: ' + r.name + ' :: ' + r.detail);
if (passed !== results.length) process.exitCode = 1;
ws.close();