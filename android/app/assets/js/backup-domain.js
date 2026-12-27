'use strict';
/* v3.152 拆分自 app-core.js：备份配置/完整备份/WebDAV 加密与快照轮转/云备份/恢复与媒体回填/定时自动备份（加载在 app-core 之后、启动初始化之前） */
/* =========================================================
   备份配置
   ========================================================= */
let backupCfg = { auto:false, prefix:'菜品库备份', keep:5, includeMenu:true, autoIntervalMin:30, autoTarget:'local', lastAutoAt:0, attemptLog:[], retryCount:0, nextRetryAt:0, lastAutoError:'' };
try {
  const raw = safeLS.get(BACKUP_KEY);
  if(raw) backupCfg = Object.assign(backupCfg, safeParseJSON(raw, {}));
}catch(e){ /* ignore */ }
const BackupTools = window.MenuBackupTools || {
  remoteKeep: ()=>3,
  autoBackupPolicy: (c)=>({ enabled:!!c.auto, intervalMin:c.autoIntervalMin||30, target:c.autoTarget==='webdav'?'webdav':'local', due:false }),
  buildBackupPreview: ()=>({current:{},backup:{},delta:{}}),
  previewText: ()=>'备份内容无法预览',
  remoteChecksumLabel: (v,n)=> v && v===n ? '校验：已验证' : '校验：恢复时验证'
};
function remoteBackupKeep(){
  return BackupTools.remoteKeep(appCfg);
}
function setAutoBackupStatus(text, isError){
  const el = $('#autoBackupStatus');
  if(el){
    el.textContent = text;
    el.classList.toggle('backup-error', !!isError);
    el.style.color = isError ? '#d93025' : '';
    el.setAttribute('role', isError ? 'alert' : 'status');
  }
  if(isError) log.error('自动备份状态：' + text);
}
function saveBackupCfg(){
  safeLS.set(BACKUP_KEY, JSON.stringify(backupCfg));
}
function loadBackupConfigUI(){
  if(!$('#autoBackupToggle')) return;
  $('#autoBackupToggle').checked = !!backupCfg.auto;
  $('#backupPrefix').value = backupCfg.prefix || '菜品库备份';
  $('#backupKeep').value = backupCfg.keep || 5;
  $('#backupIncludeMenu').checked = !!backupCfg.includeMenu;
  const iv = $('#autoBackupInterval'); if(iv) iv.value = String(Number(backupCfg.autoIntervalMin) || 30);
  const tg = $('#autoBackupTarget'); if(tg) tg.value = backupCfg.autoTarget === 'webdav' ? 'webdav' : 'local';
  if(backupCfg.lastAutoAt) setAutoBackupStatus('定时自动备份：上次成功 ' + new Date(Number(backupCfg.lastAutoAt)).toLocaleString() + ' · 目标：' + (backupCfg.autoTarget === 'webdav' ? 'WebDAV' : '本机'), false);
  updateBackupDirInfo();
  updateBackupAttemptUI();
}
function updateBackupAttemptUI(){
  const el = document.getElementById('backupAttemptInfo');
  if(!el) return;
  const logList = Array.isArray(backupCfg.attemptLog) ? backupCfg.attemptLog : [];
  if(!logList.length){ el.textContent = '自动备份记录：暂无记录'; return; }
  const lines = logList.slice(-5).reverse().map(it=>{
    const when = it.at ? new Date(it.at).toLocaleString('zh-CN',{hour12:false}) : '';
    const target = it.target === 'webdav' ? 'WebDAV' : '本机';
    return (it.ok ? '成功' : '失败') + ' · ' + when + ' · ' + target + (it.attempt ? ' · 第 ' + it.attempt + ' 次尝试' : '') + (!it.ok && it.reason ? ' · ' + String(it.reason).slice(0,160) : '');
  });
  const lastOk = BackupTools.latestAttempt(logList, true);
  const head = lastOk ? '最近成功：' + new Date(lastOk.at).toLocaleString('zh-CN',{hour12:false}) + ' · ' : '';
  el.textContent = head + lines.join(' | ');
}
function recordBackupAttempt(ok, target, reason, attempt, nextRetryAt){
  try{
    const entry = { at: Date.now(), ok: !!ok, target: target === 'webdav' ? 'webdav' : 'local', reason: reason ? String(reason).slice(0,240) : '', attempt: Number(attempt) || 0, nextRetryAt: Number(nextRetryAt) || 0 };
    backupCfg.attemptLog = BackupTools.appendAttemptLog ? BackupTools.appendAttemptLog(backupCfg.attemptLog, entry, 20) : (Array.isArray(backupCfg.attemptLog) ? backupCfg.attemptLog.concat(entry).slice(-20) : [entry]);
    if(!entry.ok){
      backupCfg.retryCount = Math.max(Number(backupCfg.retryCount) || 0, entry.attempt || 0);
      if(entry.nextRetryAt) backupCfg.nextRetryAt = entry.nextRetryAt;
      backupCfg.lastAutoError = entry.reason || backupCfg.lastAutoError || '';
    }
    saveBackupCfg();
    updateBackupAttemptUI();
    return entry;
  }catch(e){ log.warn('记录自动备份尝试失败: ' + (e.message||e)); return null; }
}
function updateBackupInfo(){
  try{
    const raw = safeLS.get('menu-app-backup-history');
    const hist = raw ? safeParseJSON(raw, []) : [];
    if(!Array.isArray(hist) || !hist.length){ $('#backupInfo').textContent = '尚未备份'; return; }
    const last = hist[hist.length-1];
    $('#backupInfo').textContent = `已备份 ${hist.length} 个版本 · 最近：${last.time} · ${last.count} 道菜`;
  }catch(e){ /* ignore */ }
}
$('#autoBackupToggle').onchange = ()=>{
  backupCfg.auto = $('#autoBackupToggle').checked;
  saveBackupCfg();
  setAutoBackupStatus(backupCfg.auto ? '自动备份已开启：修改后防抖写入，并每 ' + (Number(backupCfg.autoIntervalMin)||30) + ' 分钟生成一次定时快照' : '自动备份已关闭', false);
  log.info('自动备份: ' + (backupCfg.auto ? '已开启' : '已关闭'));
};
$('#autoBackupInterval') && ($('#autoBackupInterval').onchange = ()=>{
  const v = Number($('#autoBackupInterval').value) || 30;
  backupCfg.autoIntervalMin = [15,30,60,240].indexOf(v) >= 0 ? v : 30;
  saveBackupCfg();
  setAutoBackupStatus('定时自动备份间隔已设为 ' + backupCfg.autoIntervalMin + ' 分钟', false);
});
$('#autoBackupTarget') && ($('#autoBackupTarget').onchange = ()=>{
  backupCfg.autoTarget = $('#autoBackupTarget').value === 'webdav' ? 'webdav' : 'local';
  saveBackupCfg();
  if(backupCfg.autoTarget === 'webdav') setAutoBackupStatus('定时自动备份目标：WebDAV（密码不会保存，需本次会话先在 WebDAV 卡片输入密码；缺少密码时定时备份会失败并在此提示）', false);
  else setAutoBackupStatus('定时自动备份目标：本机备份目录', false);
});
$('#backupPrefix').onchange = ()=>{ backupCfg.prefix = $('#backupPrefix').value.trim() || '菜品库备份'; saveBackupCfg(); };
$('#backupKeep').onchange = ()=>{ backupCfg.keep = Math.max(1, Math.min(50, +$('#backupKeep').value || 5)); saveBackupCfg(); };
$('#backupIncludeMenu').onchange = ()=>{ backupCfg.includeMenu = $('#backupIncludeMenu').checked; saveBackupCfg(); };
function buildRestorePreview(data){
  const p = BackupTools.buildBackupPreview(data || {}, state);
  const text = BackupTools.previewText(p);
  const el = $('#backupPreviewInfo');
  if(el) el.textContent = text;
  return { preview: p, text: text };
}
window.buildRestorePreview = buildRestorePreview;
function showRestorePreviewConfirm(data, title, action){
  const r = buildRestorePreview(data);
  return confirmDanger(title || '恢复备份', r.text + '\n\n' + (action || '将用备份内容替换当前同名数据，确定继续？'), '确认恢复');
}
function backupReadDrafts(){
  try{ const a = JSON.parse(localStorage.getItem('menu-drafts-v1') || '[]'); return Array.isArray(a) ? a.slice(0, 200) : []; }catch(_){ return []; }
}
function backupReadMediaTrash(){
  try{ const a = JSON.parse(localStorage.getItem('menu-media-trash-v1') || '[]'); return Array.isArray(a) ? a.slice(0, 300) : []; }catch(_){ return []; }
}
function buildBackupData(){
  const data = {
    type: 'menu-auto-backup',
    version: DATA_VERSION,
    exportedAt: new Date().toISOString(),
    cats: clone(state.cats),
    dishes: clone(state.dishes),
    memos: clone(state.memos || []),
    diary: clone(state.diary || []),
    wallImages: clone(state.wallImages || []),
    body: clone(state.body || { profiles:{}, records:[] }),
    dietEvents: clone(state.dietEvents || []),
    sync: clone(state.sync || { deviceId:'', tombstones:[] }),
    leftovers: clone(state.leftovers || []),
    nutritionLibrary: clone(state.nutritionLibrary || []),
    reminders: clone(state.reminders || []),
    expenses: clone(state.expenses || []),
    banquets: clone(state.banquets || []),
    drinks: clone(state.drinks || []),
    drinkLog: clone(state.drinkLog || []),
    priceHistory: clone(state.priceHistory || {}),
    bookBookmarks: clone(state.bookBookmarks || {}),
    diet: clone(state.diet || { allergens:[], avoid:[] }),
    drafts: backupReadDrafts(),
    mediaTrash: backupReadMediaTrash()
  };
  if(backupCfg.includeMenu) data.plans = clone(state.plans);
  return data;
}

function base64ToArrayBuffer(b64){
  const bin = atob(String(b64||''));
  const bytes = new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}
async function sha256Hex(text){
  if(window.crypto && crypto.subtle){
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
  }
  let h = 2166136261;
  for(let i=0;i<text.length;i++){ h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 'fnv1a-' + (h >>> 0).toString(16);
}
function backupMediaRefs(){
  const seen = new Set(); const out = [];
  const add = (list, module, recordId, folder)=>{ if(!Array.isArray(list)) return; list.forEach(url=>{ if(typeof url !== 'string' || !url || seen.has(url)) return; seen.add(url); out.push({url, module, recordId:recordId || '', originalFolder:folder}); }); };
  (state.dishes || []).forEach(d=>add(d && d.images, 'dish', d && d.id, '图片/菜品'));
  (state.dishes || []).forEach(d=>add(d && d.stepImages, 'dish-step', d && d.id, '图片/菜品步骤'));
  (state.dishes || []).forEach(d=>{ if(d && d.video && typeof d.video === 'object') add([d.video.url], 'dish-video', d.id, '视频/菜品'); });
  (state.diary || []).forEach(d=>add(d && d.photos, 'diary-photo', d && d.id, '图片/日记'));
  (state.wallImages || []).forEach(w=>add(w && typeof w === 'object' ? [w.url] : [w], 'wall-photo', w && w.id, '图片/成果墙'));
  backupReadDrafts().forEach(dr=>{ if(dr){ add(dr.media, 'draft', dr.id, '草稿'); add((dr.payload || {}).images, 'draft', dr.id, '草稿'); add((dr.payload || {}).stepImages, 'draft', dr.id, '草稿'); if(dr.payload && dr.payload.video) add([dr.payload.video.url], 'draft', dr.id, '草稿'); } });
  backupReadMediaTrash().forEach(t=>{ if(t){ if(t.url) add([t.url], 'trash', t.id, '回收站'); add(t.urls, 'trash', t.id, '回收站'); } });
  /* PDF 图片书的每一页也纳入完整备份（恢复时写回 media/pdfbooks/<pdfId>/） */
  (state.books || []).forEach(b=>{
    if(!b || b.kind !== 'pdf-images' || !b.pdfId) return;
    const base = b.pageBase || ('/media/pdfbooks/' + encodeURIComponent(b.pdfId) + '/page_');
    const pages = Math.min(Math.max(0, Number(b.pageCount) || 0), 500);
    const safeBookName = String(b.name || 'PDF').replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);
    for(let pg = 1; pg <= pages; pg++){
      const padded = String(pg).padStart(4, '0');
      const pageName = 'page_' + padded + '.jpg';
      const url = location.origin + base + padded + '.jpg';
      if(seen.has(url)) continue;
      seen.add(url);
      out.push({ url, module:'book-pdf', recordId:b.id, originalFolder:'文档/PDF书籍/' + safeBookName, name:pageName, folder:'pdfbooks/' + String(b.pdfId).replace(/[^A-Za-z0-9._-]/g, '_') });
    }
  });
  return out;
}
function backupPhotoRefs(){ return backupMediaRefs().map(x=>x.url); }
function backupStableId(text){ let h = 2166136261; const s = String(text || ''); for(let i=0;i<s.length;i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return 'file_' + (h >>> 0).toString(16).padStart(8,'0'); }
async function sha256BytesHex(buf){
  if(window.crypto && crypto.subtle){ const d = await crypto.subtle.digest('SHA-256', buf); return Array.from(new Uint8Array(d)).map(b=>b.toString(16).padStart(2,'0')).join(''); }
  return sha256Hex(Array.from(new Uint8Array(buf)).join(','));
}
function backupPhotoName(url){
  try{
    const u = new URL(url, location.href);
    if(u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') return '';
    const m = u.pathname.match(/\/media\/(?:(?:images|videos|audio|documents)\/)?([^/?#]+)$/);
    return m ? decodeURIComponent(m[1]) : '';
  }catch(e){ return ''; }
}
function updateBackupHistoryUI(){
  const el = document.getElementById('backupHistoryInfo');
  if(!el) return;
  const list = Array.isArray(appCfg.backupHistory) ? appCfg.backupHistory : [];
  if(!list.length){ el.textContent = '最近完整备份：暂无记录'; return; }
  const last = list[list.length-1];
  el.textContent = '最近完整备份：' + new Date(last.at).toLocaleString('zh-CN',{hour12:false}) + ' · ' + fmtSize(last.size) + ' · 媒体 ' + (last.media||0) + ' 个' + (last.mediaSkipped ? '（跳过 ' + last.mediaSkipped + '）' : '') + ' · 共 ' + list.length + ' 条记录';
}
async function buildFullBackupData(opts){
  opts = opts || {};
  const data = buildBackupData();
  data.type = 'menu-full-backup';
  data.schemaVersion = 4;
  data.createdAt = new Date().toISOString();
  data.scope = 'state+books+music+photos';
  data.appCfg = clone(appCfg);
  data.books = clone(state.books || []);
  data.body = clone(state.body || { profiles:{}, records:[] });
  data.dietEvents = clone(state.dietEvents || []);
  data.sync = clone(state.sync || { deviceId:'', tombstones:[] });
  data.leftovers = clone(state.leftovers || []);
  data.cookingSession = clone(state.cookingSession || null);
  data.music = clone(state.music || []);
  data.pantry = clone(state.pantry || []);
  data.pantryLog = clone(state.pantryLog || []);
  data.leftoverLog = clone(state.leftoverLog || []);
  data.household = clone(state.household || { leftoverDays:2, expiryReminder:true, expiryTime:'09:00', soonDays:3 });
  data.cookHistory = clone(state.cookHistory || []);
  data.profiles = clone(state.profiles || []);
  data.nutritionLibrary = clone(state.nutritionLibrary || []);
  data.shop = clone(state.shop || { budget:0, prices:{} });
  data.reminders = clone(state.reminders || []);
  data.expenses = clone(state.expenses || []);
  data.banquets = clone(state.banquets || []);
  data.drinks = clone(state.drinks || []);
  data.drinkLog = clone(state.drinkLog || []);
  data.priceHistory = clone(state.priceHistory || {});
  data.bookBookmarks = clone(state.bookBookmarks || {});
  data.booksContent = [];
  for(const b of (state.books||[])){
    if(!b || b.kind === 'pdf-images') continue;
    try{
      const rec = await getBookContent(b.id);
      if(rec && typeof rec.content === 'string'){
        data.booksContent.push({ id:b.id, name:b.name, format:b.format, content:rec.content });
      }
    }catch(e){ log.warn('读取书库正文失败: ' + b.name); }
  }
  data.musicContent = [];
  for(const m of (state.music||[])){
    try{
      const rec = await getMusicData(m.id);
      if(rec && rec.data){
        data.musicContent.push({ id:m.id, name:m.name, format:m.format, data:arrayBufferToBase64(rec.data) });
      }
    }catch(e){ log.warn('读取音乐数据失败: ' + m.name); }
  }
  // 数据迁移包：状态/书库/音乐写入 backup.json，原始媒体与自定义文件夹由原生层直接写入 ZIP。
  const backupVersion = 'v' + (typeof APP_VERSION_FALLBACK !== 'undefined' ? APP_VERSION_FALLBACK : '0') + '-' + Date.now();
  if(opts.migration){
    data.mediaFiles = [];
    data.photoFiles = [];
    const emptySummary = { totalRefs:0, included:0, skipped:0, bytes:0, skippedReasons:[], byType:{} };
    data.mediaSummary = emptySummary;
    data.photoSummary = JSON.parse(JSON.stringify(emptySummary));
    data.manifest = { schemaVersion:1, backupVersion, createdAt:data.createdAt, files:[], summary:{ totalRefs:0, included:0, skipped:0, bytes:0, byType:{} } };
    data.scope = 'state+books+music+photos+memos+all-files';
    data.migration = { format:'MENU_MIGRATION_ARCHIVE', formatVersion:1 };
    data.checksum = await sha256Hex(JSON.stringify(data));
    return data;
  }
  // BUG-009 + manifest: include original local media files and a stable file manifest.
  data.photoFiles = [];
  data.mediaFiles = [];
  const mediaSummary = { totalRefs: 0, included: 0, skipped: 0, bytes: 0, skippedReasons: [], byType:{} };
  const mediaManifest = [];
  const seenMediaNames = new Set();
  const MEDIA_MAX_FILE = 32 * 1024 * 1024;
  const MEDIA_MAX_TOTAL = 80 * 1024 * 1024;
  let mediaBudget = MEDIA_MAX_TOTAL;
  for(const ref of backupMediaRefs()){
    mediaSummary.totalRefs++;
    const url = ref.url; const name = ref.name || backupPhotoName(url);
    if(!name){ mediaSummary.skipped++; if(mediaSummary.skippedReasons.length < 5) mediaSummary.skippedReasons.push('非本地媒体：' + String(url).slice(0,80)); continue; }
    const dedupeKey = (ref.folder ? ref.folder + '/' : '') + name;
    if(seenMediaNames.has(dedupeKey)){ continue; }
    seenMediaNames.add(dedupeKey);
    try{
      const res = await fetch(url, { cache:'force-cache' });
      if(!res.ok) throw new Error('HTTP ' + res.status);
      const buf = await res.arrayBuffer();
      if(buf.byteLength > MEDIA_MAX_FILE) throw new Error('单个媒体超过 ' + Math.round(MEDIA_MAX_FILE/1048576) + 'MB');
      if(buf.byteLength > mediaBudget) throw new Error('媒体备份总量超过 ' + Math.round(MEDIA_MAX_TOTAL/1048576) + 'MB 上限');
      mediaBudget -= buf.byteLength;
      const mime = res.headers.get('content-type') || (/\.png$/i.test(name) ? 'image/png' : /\.mp4$/i.test(name) ? 'video/mp4' : /\.(mp3|m4a|wav|ogg)$/i.test(name) ? 'audio/mpeg' : 'image/jpeg');
      const type = mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : mime === 'application/pdf' ? 'document' : 'image';
      const relativePath = (ref.originalFolder || (type === 'image' ? '图片' : type === 'video' ? '视频' : type === 'audio' ? '音频' : '文档')) + '/' + name;
      const sha = await sha256BytesHex(buf);
      const fileId = backupStableId([ref.module, ref.recordId, relativePath].join('|'));
      const entry = { name, mime, type, relativePath, module:ref.module, recordId:ref.recordId, data: arrayBufferToBase64(buf) };
      if(ref.folder) entry.folder = ref.folder;
      data.mediaFiles.push(entry);
      if(type === 'image') data.photoFiles.push(entry);
      const manifestEntry = { fileId, originalName:name, fileType:type, mimeType:mime, module:ref.module, recordId:ref.recordId, originalFolder:ref.originalFolder, relativePath, fileSize:buf.byteLength, sha256:sha, encryptedObject:'', modifiedAt:new Date().toISOString(), encryptionVersion:'none', backupVersion, status:'included' };
      if(ref.folder) manifestEntry.folder = ref.folder;
      mediaManifest.push(manifestEntry);
      mediaSummary.included++; mediaSummary.bytes += buf.byteLength; mediaSummary.byType[type] = (mediaSummary.byType[type]||0)+1;
    }catch(e){ mediaSummary.skipped++; if(mediaSummary.skippedReasons.length < 5) mediaSummary.skippedReasons.push(name + '：' + (e.message||e)); }
  }
  data.mediaSummary = mediaSummary;
  data.photoSummary = mediaSummary;
  data.manifest = { schemaVersion:1, backupVersion, createdAt:data.createdAt, files:mediaManifest, summary:{ totalRefs:mediaSummary.totalRefs, included:mediaSummary.included, skipped:mediaSummary.skipped, bytes:mediaSummary.bytes, byType:mediaSummary.byType } };
  data.checksum = await sha256Hex(JSON.stringify(data));
  return data;
}
async function verifyBackupMediaManifest(data){
  const manifest = data && data.manifest && Array.isArray(data.manifest.files) ? data.manifest.files : [];
  const media = Array.isArray(data && data.mediaFiles) ? data.mediaFiles : [];
  if(!manifest.length && !media.length) return { ok:true, checked:0, files:[] };
  if(!manifest.length && media.length){
    // 旧版备份没有 manifest：仍逐条检查文件名与 Base64 可解码，保持旧备份可恢复
    for(const m of media){
      if(!m || !m.name || !/^[A-Za-z0-9._-]+$/.test(String(m.name)) || typeof m.data !== 'string' || !m.data) throw new Error('旧版备份媒体条目损坏');
      const b = base64ToArrayBuffer(m.data);
      if(!b || b.byteLength <= 0) throw new Error('旧版备份媒体数据损坏: ' + m.name);
    }
    return { ok:true, legacy:true, checked:media.length, files:[] };
  }
  if(manifest.length !== media.length) throw new Error('备份媒体数量与清单不一致');
  const byRel = new Map();
  const seenIds = new Set();
  for(const m of media){
    if(!m || !m.name || typeof m.data !== 'string' || !m.data) throw new Error('备份媒体条目缺少名称或数据');
    const rel = String(m.relativePath || '').replace(/\\/g, '/');
    if(!rel || byRel.has(rel)) throw new Error('备份媒体相对路径重复或为空: ' + rel);
    if(rel.split('/').some(x=>!x || x === '.' || x === '..')) throw new Error('备份媒体路径不合法: ' + rel);
    byRel.set(rel, m);
  }
  const report = [];
  for(const f of manifest){
    if(!f || !f.fileId || !f.relativePath || !f.originalName || !Number.isFinite(Number(f.fileSize)) || !f.sha256) throw new Error('备份媒体清单字段不完整');
    if(seenIds.has(f.fileId)) throw new Error('备份媒体 fileId 重复: ' + f.fileId);
    seenIds.add(f.fileId);
    const rel = String(f.relativePath).replace(/\\/g, '/');
    const m = byRel.get(rel);
    if(!m) throw new Error('清单中的媒体缺失: ' + rel);
    const expectedId = backupStableId([f.module || m.module || '', f.recordId || m.recordId || '', rel].join('|'));
    if(expectedId !== f.fileId) throw new Error('媒体 fileId 与路径不匹配: ' + rel);
    if(String(m.name) !== String(f.originalName)) throw new Error('媒体文件名与清单不一致: ' + rel);
    let buf;
    try{ buf = base64ToArrayBuffer(m.data); }catch(e){ throw new Error('媒体 Base64 数据损坏: ' + rel); }
    if(buf.byteLength !== Number(f.fileSize)) throw new Error('媒体大小与清单不一致: ' + rel);
    const actualSha = await sha256BytesHex(buf);
    if(actualSha !== String(f.sha256).toLowerCase()) throw new Error('媒体 SHA-256 校验失败: ' + rel);
    report.push({ fileId:f.fileId, relativePath:rel, bytes:buf.byteLength, ok:true });
  }
  return { ok:true, checked:report.length, files:report };
}
window.__menuVerifyMediaManifest = verifyBackupMediaManifest;
async function verifyBackupIntegrity(data){
  if(!data || data.type !== 'menu-full-backup') throw new Error('不是完整备份');
  if(!data.checksum){
    log.warn('备份没有校验和，按旧版兼容处理');
    return true;
  }
  const copy = JSON.parse(JSON.stringify(data));
  delete copy.checksum;
  const actual = await sha256Hex(JSON.stringify(copy));
  if(actual !== data.checksum) throw new Error('备份校验和不匹配，文件可能损坏');
  await verifyBackupMediaManifest(data);
  return true;
}
let selectedWebdavFile = '';
function webdavHttpDanger(url){
  const u = String(url || '').trim();
  return /^http:\/\//i.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/i.test(u);
}
function updateWebdavHttpWarn(){
  const warn = $('#webdavHttpWarn');
  const url = $('#webdavUrl') ? $('#webdavUrl').value : (appCfg.webdavUrl || '');
  const allow = $('#webdavAllowHttp') ? $('#webdavAllowHttp').checked : appCfg.webdavAllowHttp === true;
  const danger = webdavHttpDanger(url);
  if(warn){
    warn.hidden = !danger;
    warn.textContent = danger
      ? (allow ? '⚠ 已允许明文 HTTP：凭据将以明文在局域网传输，备份内容也可能被窃听或篡改，请只在完全可信的局域网使用。' : '⚠ 当前为 http:// 地址：凭据将以明文在局域网传输。请改用 HTTPS；若坚持使用，必须勾选下方允许明文 HTTP。')
      : '';
  }
  const input = $('#webdavUrl');
  if(input) input.classList.toggle('http-danger-input', danger && allow);
}
let webdavSessionPass = '';
function clearWebdavSessionSecret(){
  webdavSessionPass = '';
  webdavVerifiedFile = '';
  if($('#webdavPass')) $('#webdavPass').value = '';
  const info = $('#webdavInfo'); if(info && appCfg.webdavUrl) info.textContent = '已清除本次会话 WebDAV 密码；自动备份到 WebDAV 需重新输入密码。';
}
let webdavVerifiedFile = '';
let webdavLastItems = [];
function loadWebdavUI(){
  const url = $('#webdavUrl');
  const user = $('#webdavUser');
  const allowHttp = $('#webdavAllowHttp');
  if(url) url.value = appCfg.webdavUrl || '';
  if(user) user.value = appCfg.webdavUser || '';
  if(allowHttp) allowHttp.checked = appCfg.webdavAllowHttp === true;
  const keepSel = $('#remoteBackupKeep');
  const keep = remoteBackupKeep();
  if(keepSel) keepSel.value = String(keep);
  const keepHint = $('#webdavKeepHint');
  if(keepHint) keepHint.textContent = '自动保留最近 ' + keep + ' 份快照，点击列表选择要恢复的版本';
  const info = $('#webdavInfo');
  if(info) info.textContent = (appCfg.webdavUrl ? '已配置：' + appCfg.webdavUrl : '未配置 WebDAV。') + ' 密码只用于本次上传/恢复，不会保存。' + (appCfg.webdavAllowHttp === true ? ' 已开启明文 HTTP（不安全）。' : '');
  updateWebdavHttpWarn();
}
$('#remoteBackupKeep') && ($('#remoteBackupKeep').onchange = ()=>{
  const v = Number($('#remoteBackupKeep').value);
  appCfg.remoteBackupKeep = [3,5,10].indexOf(v) >= 0 ? v : 3;
  saveCfg();
  loadWebdavUI();
  if(typeof window.MenuCloudAdapters !== 'undefined' && MenuCloudAdapters.baidu && MenuCloudAdapters.baidu.loadUI) { try{ MenuCloudAdapters.baidu.loadUI(); }catch(_e){ reportMenuError('backup-domain', _e); } }
  if(webdavLastItems.length) renderWebdavRemoteList(webdavLastItems);
  toast('远端快照保留数量已设为最近 ' + appCfg.remoteBackupKeep + ' 份');
});
$('#webdavPass') && $('#webdavPass').addEventListener('input', ()=>{ webdavSessionPass = $('#webdavPass').value || ''; });
$('#webdavClearSession') && ($('#webdavClearSession').onclick = ()=>{ clearWebdavSessionSecret(); if(window.MenuCloudAdapters && MenuCloudAdapters.baidu && MenuCloudAdapters.baidu.clearTokenMemory) MenuCloudAdapters.baidu.clearTokenMemory(); if(typeof toast==='function') toast('已清除会话凭据'); });
window.addEventListener('pagehide', ()=>{ clearWebdavSessionSecret(); if(window.MenuCloudAdapters && MenuCloudAdapters.baidu && MenuCloudAdapters.baidu.clearTokenMemory) MenuCloudAdapters.baidu.clearTokenMemory(); });
$('#webdavAllowHttp') && ($('#webdavAllowHttp').onchange = ()=>{
  if($('#webdavAllowHttp').checked && !confirm('明文 HTTP 会让 WebDAV 密码和备份内容在局域网中明文传输，确定允许吗？')) {
    $('#webdavAllowHttp').checked = false;
  }
  appCfg.webdavAllowHttp = !!$('#webdavAllowHttp').checked;
  saveCfg();
  loadWebdavUI();
});
$('#webdavUrl') && $('#webdavUrl').addEventListener('input', updateWebdavHttpWarn);
const WEBDAV_KDF_ITERATIONS = 250000;
const WEBDAV_KDF_LEGACY_ITERATIONS = 120000;
async function deriveWebdavKey(password, salt, iterations){
  const enc = new TextEncoder();
  const iter = Number(iterations) || WEBDAV_KDF_ITERATIONS;
  const material = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name:'PBKDF2', salt, iterations:iter, hash:'SHA-256' },
    material, { name:'AES-GCM', length:256 }, false, ['encrypt','decrypt']
  );
}
async function encryptTextWithPassword(text, password){
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveWebdavKey(password, salt, WEBDAV_KDF_ITERATIONS);
  const cipher = await crypto.subtle.encrypt({ name:'AES-GCM', iv }, key, enc.encode(text));
  return {
    magic:'MENU_WEBDAV_ENC_V1',
    formatVersion:2,
    kdf:'PBKDF2',
    kdfIterations:WEBDAV_KDF_ITERATIONS,
    cipher:'AES-GCM',
    salt:arrayBufferToBase64(salt.buffer),
    iv:arrayBufferToBase64(iv.buffer),
    data:arrayBufferToBase64(cipher)
  };
}
async function decryptTextWithPassword(pkg, password){
  if(!pkg || pkg.magic !== 'MENU_WEBDAV_ENC_V1') throw new Error('不是有效的加密备份');
  const salt = new Uint8Array(base64ToArrayBuffer(pkg.salt));
  const iv = new Uint8Array(base64ToArrayBuffer(pkg.iv));
  if(salt.length !== 16 || iv.length !== 12) throw new Error('加密备份参数损坏');
  if(typeof pkg.data !== 'string' || pkg.data.length > 64 * 1024 * 1024) throw new Error('加密备份体积异常');
  const iter = pkg.kdfIterations ? Number(pkg.kdfIterations) : WEBDAV_KDF_LEGACY_ITERATIONS;
  if(!Number.isFinite(iter) || iter < 100000 || iter > 1000000) throw new Error('加密备份 KDF 参数不受支持');
  let cipherBuf;
  try{ cipherBuf = base64ToArrayBuffer(pkg.data); }catch(e){ throw new Error('加密备份数据损坏'); }
  if(!cipherBuf || cipherBuf.byteLength < 16) throw new Error('加密备份数据损坏');
  const key = await deriveWebdavKey(password, salt, iter);
  try{
    const plain = await crypto.subtle.decrypt({ name:'AES-GCM', iv }, key, cipherBuf);
    return new TextDecoder().decode(plain);
  }catch(e){ throw new Error('密码错误或加密备份损坏'); }
}
function webdavBaseUrl(){
  const base = ($('#webdavUrl').value || '').trim();
  if(!/^https?:\/\//i.test(base)) throw new Error('请输入 https WebDAV 地址');
  const isLocal = /^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/i.test(base);
  if(/^http:\/\//i.test(base) && !isLocal && appCfg.webdavAllowHttp !== true) throw new Error('请使用 HTTPS 连接 WebDAV（HTTP 仅允许本机调试）');
  return base.replace(/\/?$/,'/');
}
function webdavSnapshotName(){
  const d = new Date();
  const p = n => String(n).padStart(2,'0');
  return 'menu-backup-' + d.getFullYear() + p(d.getMonth()+1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.enc.json';
}
function webdavTargetUrl(fileName){
  const base = webdavBaseUrl();
  const raw = fileName || ($('#webdavRemote') && $('#webdavRemote').value || '').trim() || 'menu-backup.enc.json';
  const name = (window.MenuSanitize && window.MenuSanitize.safeFileName) ? window.MenuSanitize.safeFileName(raw, 'menu-backup.enc.json') : String(raw).replace(/[\\/:*?"<>|]/g,'_');
  return base + encodeURIComponent(name);
}
function webdavParams(){
  const url = ($('#webdavUrl').value || '').trim();
  const user = ($('#webdavUser').value || '').trim();
  const pass = $('#webdavPass').value || '';
  if(!/^https?:\/\//i.test(url)) throw new Error('请输入 http/https WebDAV 地址');
  if(!user) throw new Error('请输入 WebDAV 用户名');
  if(!pass) throw new Error('请输入 WebDAV 密码');
  if(webdavHttpDanger(url)){
    if(appCfg.webdavAllowHttp !== true) throw new Error('HTTP 地址需要先勾选允许明文 HTTP');
    if(!confirm('凭据将以明文在局域网传输（HTTP 不安全）\n用户名、密码和备份内容都可能被同网设备截获，确定继续保存并连接吗？')) throw new Error('已取消：未确认 HTTP 明文传输风险');
  }
  appCfg.webdavUrl = url;
  appCfg.webdavUser = user;
  webdavSessionPass = pass;
  saveCfg();
  loadWebdavUI();
  return { base: webdavBaseUrl(), url: webdavTargetUrl(), user, pass };
}
function renderWebdavRemoteList(items){
  const box = $('#webdavRemoteList');
  if(!box) return;
  const keep = remoteBackupKeep();
  webdavLastItems = Array.isArray(items) ? items : [];
  if(!webdavLastItems.length){ box.textContent = '远端暂无可恢复的加密备份（上传后自动保留最近 ' + keep + ' 份）。'; return; }
  box.innerHTML = webdavLastItems.map((it, i) => {
    const name = String(it.name || '');
    const esc = name.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const tm = it.mtime ? String(it.mtime) : (it.mtimeMs ? new Date(it.mtimeMs).toLocaleString() : '时间未知');
    return '<div class="remote-item' + (selectedWebdavFile === name ? ' on' : '') + '" data-webdav-remote="' + esc + '"><b>' + esc + '</b><span>' + tm + (it.size ? ' · ' + fmtSize(Number(it.size)) : ' · 大小未知') + ' · ' + BackupTools.remoteChecksumLabel(webdavVerifiedFile, name) + (i === 0 ? ' · 最新' : '') + '</span></div>';
  }).join('');
  box.querySelectorAll('[data-webdav-remote]').forEach(el=>{
    el.onclick = ()=>{ selectedWebdavFile = el.getAttribute('data-webdav-remote') || ''; if($('#webdavRemote')) $('#webdavRemote').value = selectedWebdavFile; renderWebdavRemoteList(webdavLastItems); };
  });
}
async function refreshWebdavList(params, silent){
  const info = $('#webdavInfo');
  try{
    const p = params || webdavParams();
    if(!window.AndroidBridge || typeof AndroidBridge.webdavList !== 'function') throw new Error('当前环境不支持读取 WebDAV 列表');
    const res = await webdavNativeWithRetry('WebDAV 列表', ()=>AndroidBridge.webdavList(p.base, p.user, p.pass));
    if(!res.ok) throw new Error(res.message || '列表读取失败');
    const items = (Array.isArray(res.items) ? res.items : [])
      .filter(it => it && /^menu-backup.*\.enc\.json$/i.test(String(it.name || '')))
      .sort((a,b)=> String(b.name).localeCompare(String(a.name)));
    if(selectedWebdavFile && !items.some(it => it.name === selectedWebdavFile)) selectedWebdavFile = '';
    renderWebdavRemoteList(items);
    if(!silent && info) info.textContent = '远端共有 ' + items.length + ' 份加密备份（按名称时间倒序，保留最近 ' + remoteBackupKeep() + ' 份）。';
    return items;
  }catch(e){
    if(!silent && info) info.textContent = '读取远端列表失败：' + (e.message || e);
    renderWebdavRemoteList([]);
    return [];
  }
}
async function pruneWebdavSnapshots(params, keepCount){
  try{
    const keep = Math.max(1, Number(keepCount) || remoteBackupKeep());
    const items = await refreshWebdavList(params, true);
    const old = items.slice(keep);
    let deleted = 0;
    for(const it of old){
      try{
        const r = await webdavNativeWithRetry('WebDAV 清理', ()=>AndroidBridge.webdavDelete(params.base + encodeURIComponent(it.name), params.user, params.pass));
        if(r && r.ok) deleted++;
      }catch(_){ /* 单个旧快照清理失败不阻断上传 */ }
    }
    if(deleted) log.info('WebDAV 旧备份轮转清理 ' + deleted + ' 份，保留最近 ' + keep + ' 份');
    else await refreshWebdavList(params, true);
    return deleted;
  }catch(_){ return 0; }
}
function sleepMs(ms){ return new Promise(r=>setTimeout(r,ms)); }
function classifyWebdavFailure(label, status, message){
  if(status === 401) return label + '失败：认证失败（HTTP 401），用户名或密码错误，已停止重试';
  if(status === 403) return label + '失败：无权限（HTTP 403），服务器拒绝访问，已停止重试';
  if(status === 404) return label + '失败：地址或文件不存在（HTTP 404），请检查 WebDAV 目录地址，已停止重试';
  if(status === 409) return label + '失败：目标目录不存在或冲突（HTTP 409），请检查目录是否已创建';
  if(status >= 500) return label + '失败：服务器错误（HTTP ' + status + '），可稍后重试';
  return label + '失败：' + (message || (status ? 'HTTP ' + status : '网络异常，请检查网络或服务器地址'));
}
async function webdavNativeWithRetry(label, fn){
  let last = null;
  for(let attempt=1; attempt<=3; attempt++){
    try{
      const res = JSON.parse(fn() || '{}');
      if(res.ok) return res;
      const status = Number(res.status) || 0;
      if(label.indexOf('清理') >= 0 && status === 404) return { ok:true, status:404, missing:true };
      if(status === 401 || status === 403 || status === 404 || status === 409){
        throw new Error(classifyWebdavFailure(label, status, res.message));
      }
      last = new Error(classifyWebdavFailure(label, status, res.message));
    }catch(e){
      last = e;
      if(/HTTP (401|403|404|409)/.test(e.message || '')) throw e;
    }
    if(attempt < 3){
      const wait = 400 * Math.pow(2, attempt - 1);
      log.warn(`${label}失败，${wait}ms 后重试（${attempt}/3）: ` + (last.message || last));
      await sleepMs(wait);
    }
  }
  throw last || new Error(label + '失败');
}
$('#webdavUploadBtn').onclick = async ()=>{
  await withLoading('正在加密并上传 WebDAV…', async ()=>{
    try{
      if(typeof apiEnabled === 'function' && !apiEnabled('webdav')) throw new Error('WebDAV API 已停用，可在 API 管理中心启用');
      const pass = $('#webdavPass').value || '';
      if(pass.length < 6) throw new Error('备份密码至少 6 位');
      const params = webdavParams();
      const authPass = params.pass;
      if(!window.AndroidBridge || !AndroidBridge.webdavUpload) throw new Error('当前环境不支持 WebDAV 上传');
      const customName = ($('#webdavRemote').value || '').trim().replace(/[\\/:*?"<>|]/g,'_');
      const name = customName || webdavSnapshotName();
      const url = params.base + encodeURIComponent(name);
      const data = await buildFullBackupData();
      const pkg = await encryptTextWithPassword(JSON.stringify(data), pass);
      const bytes = new TextEncoder().encode(JSON.stringify(pkg));
      const b64 = arrayBufferToBase64(bytes.buffer);
      const res = await webdavNativeWithRetry('WebDAV 上传', ()=>AndroidBridge.webdavUpload(url, params.user, authPass, b64));
      if(!res.ok) throw new Error(res.message || '上传失败');
      let rotateNote = '';
      const keep = remoteBackupKeep();
      if(/^menu-backup.*\.enc\.json$/i.test(name)) rotateNote = ' · 已清理旧快照 ' + (await pruneWebdavSnapshots(params, keep)) + ' 份';
      const info = $('#webdavInfo');
      if(info) info.textContent = '已上传加密备份：' + name + ' · ' + fmtSize(bytes.length) + rotateNote + '（远端保留最近 ' + keep + ' 份）';
      toast('WebDAV 加密备份已上传');
      log.info('WebDAV 加密备份上传成功 · ' + name + ' · ' + fmtSize(bytes.length));
      try{ await refreshWebdavList(params, true); }catch(_e){ /* 列表刷新失败不影响上传结果 */ }
    }catch(e){
      toast('WebDAV 上传失败：' + (e.message || e));
      const info = $('#webdavInfo');
      if(info) info.textContent = '上传失败：' + (e.message || e);
      log.error('WebDAV 上传失败: ' + (e.message || e));
    }
  });
};
$('#webdavDownloadBtn').onclick = async ()=>{
  try{
    if(typeof apiEnabled === 'function' && !apiEnabled('webdav')) throw new Error('WebDAV API 已停用，可在 API 管理中心启用');
    const pass = $('#webdavPass').value || '';
    if(pass.length < 6) throw new Error('请输入备份密码（至少 6 位）');
    const params = webdavParams();
    const authPass = params.pass;
    if(!window.AndroidBridge || !AndroidBridge.webdavDownload) throw new Error('当前环境不支持 WebDAV 下载');
    let targetName = selectedWebdavFile || ($('#webdavRemote').value || '').trim();
    if(!targetName){
      const items = await refreshWebdavList(params, true);
      if(items.length) targetName = items[0].name;
    }
    if(!targetName) targetName = 'menu-backup.enc.json';
    const url = params.base + encodeURIComponent(targetName);
    const res = await webdavNativeWithRetry('WebDAV 下载', ()=>AndroidBridge.webdavDownload(url, params.user, authPass));
    if(!res.ok || !res.data) throw new Error(res.message || '下载失败');
    const text = new TextDecoder().decode(base64ToArrayBuffer(res.data));
    const data = JSON.parse(await decryptTextWithPassword(JSON.parse(text), pass));
    await verifyBackupIntegrity(data);
    const preview = buildRestorePreview(data);
    const ok = await confirmDanger('从 WebDAV 恢复', '将用远端备份 ' + targetName + ' 替换当前数据。\n' + preview.text + '\n\n确定继续？', '确认恢复');
    if(!ok) return;
    await withLoading('正在恢复 WebDAV 备份…', async ()=>{ await applyFullBackup(data); });
    webdavVerifiedFile = targetName;
    renderWebdavRemoteList(webdavLastItems);
    const info = $('#webdavInfo'); if(info) info.textContent = '已从 WebDAV 恢复并通过完整性校验：' + targetName;
  }catch(e){
    toast('WebDAV 恢复失败：' + (e.message || e));
    log.error('WebDAV 恢复失败: ' + (e.message || e));
  }
};
$('#webdavListBtn') && ($('#webdavListBtn').onclick = async ()=>{
  const btn = $('#webdavListBtn');
  btn.disabled = true;
  try{ await refreshWebdavList(null, false); }catch(e){ toast('读取 WebDAV 列表失败：' + (e.message || e)); }
  finally{ btn.disabled = false; }
});


function cloudBackupFileName(){ return '菜单完整备份_' + TimeUtil.today() + '.json'; }
async function makeCloudBackupJson(){
  const data = await buildFullBackupData();
  data.type = 'menu-full-backup';
  data.createdAt = new Date().toISOString();
  data.cloudTarget = 'baidu-quark';
  try{ window.__lastCloudSummary = data.mediaSummary || null; }catch(e){ /* ignore */ }
  return JSON.stringify(data);
}
function cloudMediaNote(){
  const sum = window.__lastCloudSummary;
  if(!sum) return '';
  const parts = ['图片/视频等媒体 ' + (sum.included||0) + ' 个'];
  if(sum.byType && sum.byType.video) parts.push('含视频 ' + sum.byType.video + ' 个');
  if(sum.skipped){ const why = ((sum.skippedReasons||[]).slice(0,2).join('；')) || '原因见日志'; parts.push('跳过 ' + sum.skipped + ' 个（' + why + '）'); }
  return parts.join('，');
}
function setCloudInfo(t){ const el=$('#cloudBackupInfo'); if(el) el.textContent=t; }
window.onCloudBackupSaved = function(name){
  const note = cloudMediaNote();
  setCloudInfo(name ? ('已保存到所选网盘目录：' + name + (note ? '（' + note + '）' : '')) : '已取消保存');
  toast(name ? '云盘备份已保存' : '已取消');
};
window.onCloudBackupError = function(msg){ setCloudInfo('备份失败：' + (msg||'未知错误')); toast('网盘备份失败'); };
window.onCloudBackupShared = function(target){
  const note = cloudMediaNote();
  setCloudInfo((target === 'chooser' ? '已打开分享面板，请选择百度网盘/夸克保存' : '已调用网盘 App 保存') + (note ? '（' + note + '）' : ''));
};
async function cloudBackup(mode){
  const buttons=['#cloudSaf','#cloudBaidu','#cloudQuark'].map(x=>$(x)).filter(Boolean);
  buttons.forEach(b=>b.disabled=true); setCloudInfo('正在打包完整备份…');
  try{
    const json=await makeCloudBackupJson();
    const name=cloudBackupFileName();
    const earlyNote = cloudMediaNote();
    if(window.AndroidBridge && AndroidBridge.saveBackupToDocument){
      if(mode==='saf'){ AndroidBridge.saveBackupToDocument(json,name); setCloudInfo('请在文件选择器中选择百度网盘/夸克目录' + (earlyNote ? '（' + earlyNote + '）' : '')); }
      else if(window.AndroidBridge.shareBackupToCloud){ AndroidBridge.shareBackupToCloud(json,name,mode); setCloudInfo('正在调用网盘分享…' + (earlyNote ? '（' + earlyNote + '）' : '')); }
      else throw new Error('当前版本不支持分享到网盘');
    }else{
      const blob=new Blob([json],{type:'application/json'});
      const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),5000);
      setCloudInfo('浏览器环境已下载备份文件，可手动上传到网盘');
    }
  }catch(e){ window.onCloudBackupError(e.message||e); }
  finally{ setTimeout(()=>buttons.forEach(b=>b.disabled=false),800); }
}
$('#cloudSaf') && ($('#cloudSaf').onclick=()=>cloudBackup('saf'));
$('#cloudBaidu') && ($('#cloudBaidu').onclick=()=>cloudBackup('baidu'));
$('#cloudQuark') && ($('#cloudQuark').onclick=()=>cloudBackup('quark'));

$('#fullBackup').onclick = async ()=>{
  const encCb = /** @type {HTMLInputElement|null} */ (document.getElementById('fullBackupEncrypt'));
  const wantEncrypt = !!(encCb && encCb.checked);
  let encPass = '';
  if(wantEncrypt){
    const passEl = /** @type {HTMLInputElement|null} */ (document.getElementById('fullBackupPass'));
    const pass2El = /** @type {HTMLInputElement|null} */ (document.getElementById('fullBackupPassConfirm'));
    encPass = passEl ? String(passEl.value || '') : '';
    const encPass2 = pass2El ? String(pass2El.value || '') : '';
    if(encPass.length < 8){ toast('备份密码至少需要 8 位'); return; }
    if(encPass !== encPass2){ toast('两次输入的备份密码不一致'); return; }
  }
  await withLoading(wantEncrypt ? '正在加密并打包完整备份…' : '正在打包完整备份…', async ()=>{
    await safeRun('完整备份', async ()=>{
      const data = await buildFullBackupData();
      let json = JSON.stringify(data);
      if(wantEncrypt){
        if(!window.MenuBackupCrypto) throw new Error('当前版本缺少备份加密模块');
        json = JSON.stringify(await window.MenuBackupCrypto.encryptBackupData(data, encPass));
      }
      const fileName = '菜单完整备份_' + TimeUtil.today() + (wantEncrypt ? '_加密' : '') + '.json';
      const res = await writeFileSmart(fileName, json, backupDirHandle, 'backup');
      if(!res.ok) throw new Error('备份写入失败');
      const info = $('#fullBackupInfo');
      const ps = data.photoSummary || { included: 0, skipped: 0 };
      if(info) info.textContent = '完整备份完成：' + fileName + ' · ' + fmtSize(json.length) + ' · ' + data.booksContent.length + ' 本书 / ' + data.musicContent.length + ' 首音乐 / ' + ps.included + ' 张照片' + (ps.skipped ? '（跳过 ' + ps.skipped + ' 张，详见日志）' : '') + (wantEncrypt ? ' · AES-GCM 已加密' : ' · 明文（未加密）');
      try{
        const hist = Array.isArray(appCfg.backupHistory) ? appCfg.backupHistory.slice(-9) : [];
        hist.push({ at:Date.now(), fileName, size:json.length, version:String(data.manifest && data.manifest.backupVersion || ''), media:ps.included, mediaSkipped:ps.skipped, books:data.booksContent.length, music:data.musicContent.length, encrypted:wantEncrypt });
        appCfg.backupHistory = hist.slice(-10); saveCfg(); updateBackupHistoryUI();
      }catch(e){ /* ignore */ }
      toast(wantEncrypt ? '加密完整备份已导出' : '完整备份已导出');
      log.info('完整备份完成: ' + fileName + (wantEncrypt ? ' (AES-GCM)' : ''));
    });
  });
};
$('#fullRestore').onclick = ()=>$('#fullRestoreFile').click();
async function restoreBackupMediaFiles(mediaList){
  let restored = 0, failed = 0, publicRestored = 0, publicFailed = 0;
  const videoNames = new Set();
  const publicMode = appCfg.restorePublicCopy !== false;
  const bridge = window.AndroidBridge;
  const txnSupported = !!(bridge && typeof bridge.beginMediaRestore === 'function' && typeof bridge.commitMediaRestore === 'function' && typeof bridge.rollbackMediaRestore === 'function');
  // 预检：先校验所有媒体路径与 Base64，再开始写入，避免半途发现损坏已写一半
  for(const mf of (Array.isArray(mediaList) ? mediaList : [])){
    if(!mf || !mf.name){ throw new Error('备份媒体缺少文件名'); }
    if(!/^[A-Za-z0-9._-]+$/.test(String(mf.name))) throw new Error('备份媒体文件名不合法: ' + mf.name);
    if(!mf.data || typeof mf.data !== 'string') throw new Error('备份媒体缺少数据: ' + mf.name);
    let pre;
    try{ pre = base64ToArrayBuffer(mf.data); }catch(e){ throw new Error('备份媒体 Base64 损坏: ' + mf.name); }
    if(!pre || pre.byteLength <= 0 || pre.byteLength > 64 * 1024 * 1024) throw new Error('备份媒体大小异常: ' + mf.name);
  }
  let txnBegun = false;
  if(txnSupported){
    try{ txnBegun = !!bridge.beginMediaRestore(); }catch(e){ txnBegun = false; }
    if(!txnBegun) throw new Error('原生媒体恢复事务启动失败');
  }
  const publicQueue = [];
  try{
    for(const mf of (Array.isArray(mediaList) ? mediaList : [])){
      try{
        if(!mf || !mf.name || !mf.data){ failed++; continue; }
        const folder = (typeof mf.folder === 'string' && /^pdfbooks\/[A-Za-z0-9._-]{1,64}$/.test(mf.folder)) ? mf.folder
          : mf.type === 'video' ? 'videos' : mf.type === 'audio' ? 'audio' : mf.type === 'document' ? 'documents' : 'images';
        let ok = false;
        if(window.AndroidBridge && AndroidBridge.restoreMediaFile) ok = AndroidBridge.restoreMediaFile(folder, mf.name, mf.data);
        else if(folder === 'images' && window.AndroidBridge && AndroidBridge.restoreImageFile) ok = AndroidBridge.restoreImageFile(mf.name, mf.data);
        if(ok){ restored++; if(folder === 'videos') videoNames.add(mf.name); } else failed++;
        if(publicMode && window.AndroidBridge && AndroidBridge.getRestoreTreeUri && AndroidBridge.getRestoreTreeUri() && AndroidBridge.saveRestoreFile){
          const rel = mf.relativePath || ((folder === 'images' ? '图片' : folder === 'videos' ? '视频' : folder === 'audio' ? '音频' : '文档') + '/' + mf.name);
          publicQueue.push({ rel, data: mf.data });
        }
      }catch(e){ failed++; }
    }
    if(txnBegun){
      if(failed > 0) throw new Error('有 ' + failed + ' 个媒体写入临时目录失败');
      if(!bridge.commitMediaRestore()) throw new Error('原生媒体恢复提交失败，已回滚原有媒体');
    }
    for(const job of publicQueue){
      try{ if(AndroidBridge.saveRestoreFile(job.rel, job.data)) publicRestored++; else publicFailed++; }catch(e){ publicFailed++; }
    }
    return { restored, failed, publicRestored, publicFailed, videoNames: Array.from(videoNames), nativeTransaction: txnBegun };
  }catch(e){
    if(txnBegun){
      try{ bridge.rollbackMediaRestore(); }catch(re){ log.warn('原生媒体回滚失败: ' + (re.message||re)); }
    }
    throw e;
  }
}
function rewriteLocalMediaUrl(u, videoNames){
  if(typeof u !== 'string' || (u.indexOf('/media/') < 0 && u.indexOf('/custom-media/') < 0)) return u;
  try{
    const url = new URL(u, location.href);
    if(url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') return u;
    let path = url.pathname;
    const m = path.match(/^\/media\/([^/]+)$/);
    if(m && videoNames && videoNames.has(m[1])) path = '/media/videos/' + m[1];
    return location.origin + path + (url.search || '') + (url.hash || '');
  }catch(e){ return u; }
}
/* 统一修正本机媒体地址：1) 端口变化时改回当前 origin（含 /custom-media/ 自定义文件夹媒体）；2) 恢复备份后把视频指向 /media/videos/<name> */
function normalizeMediaStateUrls(videoNames){
  if(!state) return state;
  const fixList = list=>{ if(Array.isArray(list)){ for(let i=0;i<list.length;i++){ if(typeof list[i] === 'string') list[i] = rewriteLocalMediaUrl(list[i], videoNames); } } };
  const fixObj = o=>{ if(!o || typeof o !== 'object') return; fixList(o.images); fixList(o.stepImages); fixList(o.photos); if(o.video && typeof o.video === 'object' && o.video.url) o.video.url = rewriteLocalMediaUrl(o.video.url, videoNames); };
  (state.dishes || []).forEach(fixObj);
  (state.diary || []).forEach(fixObj);
  (state.wallImages || []).forEach(w=>{ if(w && typeof w === 'object' && w.url) w.url = rewriteLocalMediaUrl(w.url, videoNames); });
  return state;
}
window.__menuRestoreMediaFiles = restoreBackupMediaFiles;
window.__menuNormalizeMediaUrls = normalizeMediaStateUrls;
window.normalizeMediaStateUrls = normalizeMediaStateUrls;

async function applyFullBackup(data, opts){
  opts = opts || {};
  await verifyBackupIntegrity(data);
  pushSnapshot('恢复备份前');
  const snapshotState = JSON.stringify(state);
  const snapshotCfg = JSON.stringify(appCfg);
  const bookSnapshots = new Map();
  const musicSnapshots = new Map();
  const touchedBooks = [];
  const touchedMusic = [];
  try{
    const visibleMusic = new Set((state.music||[]).map(m=>m && m.id).filter(Boolean));
    for(const b of (data.booksContent||[])){
      const old = await getBookContent(b.id).catch(()=>null);
      bookSnapshots.set(b.id, old || null);
      await putBookContent(b.id, b.content, b.name);
      touchedBooks.push(b.id);
    }
    for(const m of (data.musicContent||[])){
      const old = await getMusicData(m.id).catch(()=>null);
      musicSnapshots.set(m.id, old || null);
      await putMusicData(m.id, base64ToArrayBuffer(m.data), m.name);
      touchedMusic.push(m.id);
    }
    const mediaList = opts.mediaAlreadyRestored ? [] : (Array.isArray(data.mediaFiles) ? data.mediaFiles : (Array.isArray(data.photoFiles) ? data.photoFiles : []));
    if(!opts.mediaAlreadyRestored) await verifyBackupMediaManifest(Object.assign({}, data, { manifest:{ files: (data.manifest&&data.manifest.files)||[] }, mediaFiles: mediaList }));
    const mediaInfo = await restoreBackupMediaFiles(mediaList);
    const restoredPhotos = mediaInfo.restored, failedPhotos = mediaInfo.failed, publicRestored = mediaInfo.publicRestored, publicFailed = mediaInfo.publicFailed;
    if(failedPhotos > 0) throw new Error('有 ' + failedPhotos + ' 个媒体写入失败，已回滚未提交数据');
    if(failedPhotos) log.warn('恢复备份时有 ' + failedPhotos + ' 个媒体未能写入应用目录');
    if(publicFailed) log.warn('恢复备份时有 ' + publicFailed + ' 个媒体未能写入公共目录');
    if(Array.isArray(data.cats)) state.cats = data.cats;
    if(Array.isArray(data.dishes)) state.dishes = data.dishes;
    if(data.plans && typeof data.plans === 'object') state.plans = data.plans;
    if(data.body) state.body = validateBody(data.body);
    if(Array.isArray(data.dietEvents)) state.dietEvents = data.dietEvents;
    if(data.sync && typeof data.sync === 'object') state.sync = data.sync;
    if(Array.isArray(data.leftovers)) state.leftovers = data.leftovers;
    if(data.cookingSession) state.cookingSession = data.cookingSession;
    if(Array.isArray(data.memos)) state.memos = data.memos;
    if(Array.isArray(data.diary)) state.diary = data.diary;
    if(Array.isArray(data.wallImages)) state.wallImages = data.wallImages;
    if(Array.isArray(data.books)) state.books = data.books.filter(Boolean);
    if(data.diet && typeof data.diet === 'object') state.diet = data.diet;
    if(Array.isArray(data.music)) state.music = data.music;
    if(Array.isArray(data.pantry)) state.pantry = data.pantry;
    if(Array.isArray(data.pantryLog)) state.pantryLog = data.pantryLog;
    if(Array.isArray(data.leftoverLog)) state.leftoverLog = data.leftoverLog.slice(-2000);
    if(data.household && typeof data.household === 'object') state.household = data.household;
    if(Array.isArray(data.cookHistory)) state.cookHistory = data.cookHistory;
    if(Array.isArray(data.profiles)) state.profiles = data.profiles;
    if(Array.isArray(data.reminders)) state.reminders = data.reminders;
    if(Array.isArray(data.expenses)) state.expenses = data.expenses;
    if(Array.isArray(data.banquets)) state.banquets = data.banquets;
    if(Array.isArray(data.drinks)) state.drinks = data.drinks.filter(x=>x && typeof x === 'object' && x.id && x.name).slice(0, 2000);
    if(Array.isArray(data.drinkLog)) state.drinkLog = data.drinkLog.filter(x=>x && typeof x === 'object' && x.id && x.name && Number.isFinite(Number(x.at))).slice(-3000);
    if(data.priceHistory && typeof data.priceHistory === 'object' && !Array.isArray(data.priceHistory)) state.priceHistory = data.priceHistory;
    if(data.bookBookmarks && typeof data.bookBookmarks === 'object' && !Array.isArray(data.bookBookmarks)) state.bookBookmarks = data.bookBookmarks;
    if(Array.isArray(data.nutritionLibrary)){
      const num = v=>{ const n = Number(v); return Number.isFinite(n) ? Math.max(0, n) : 0; };
      state.nutritionLibrary = data.nutritionLibrary
        .filter(x=>x && typeof x === 'object')
        .map(x=>{
          const p = (x.per100 && typeof x.per100 === 'object') ? x.per100 : {};
          return Object.assign({}, x, { per100:{ kcal:Math.round(num(p.kcal)), protein:num(p.protein), fat:num(p.fat), carbs:num(p.carbs), fiber:num(p.fiber), sodiumMg:num(p.sodiumMg) } });
        })
        .slice(-300);
    }
    if(data.shop && typeof data.shop === 'object') state.shop = data.shop;
    if(data.appCfg && typeof data.appCfg === 'object') appCfg = Object.assign({}, appCfg, data.appCfg);
    try{
      if(Array.isArray(data.drafts)) localStorage.setItem('menu-drafts-v1', JSON.stringify(data.drafts.slice(0, 200)));
      if(Array.isArray(data.mediaTrash)) localStorage.setItem('menu-media-trash-v1', JSON.stringify(data.mediaTrash.slice(0, 300)));
    }catch(_){ reportMenuError('backup-domain', _); }
    normalizeMediaStateUrls(new Set(mediaInfo.videoNames || []));
    saveCfg();
    flushSave();
    try{
      if(window.MenuMediaExtras && MenuMediaExtras.scanMissing){
        MenuMediaExtras.audit('restore', '恢复备份：草稿 ' + (Array.isArray(data.drafts) ? data.drafts.length : 0) + ' 条，回收站 ' + (Array.isArray(data.mediaTrash) ? data.mediaTrash.length : 0) + ' 项');
        setTimeout(()=>{ MenuMediaExtras.scanMissing().then(r=>{ if(r && r.missing && r.missing.length && typeof log === 'object') log.warn('恢复后发现 ' + r.missing.length + ' 个媒体缺失，可在媒体中心→缺失修复处理'); }).catch(()=>{}); }, 800);
      }
    }catch(_){ reportMenuError('backup-domain', _); }
    toast('恢复完成' + (restoredPhotos ? '，已恢复 ' + restoredPhotos + ' 个媒体' : '') + (opts.mediaAlreadyRestored ? '，已迁移 ' + (opts.restoredFiles || 0) + ' 个文件' : '') + (publicRestored ? '，公共目录 ' + publicRestored + ' 个' : '') + ((failedPhotos || publicFailed) ? '，' + (failedPhotos + publicFailed) + ' 个需处理' : '') + '，正在重新加载…');
    setTimeout(()=>location.reload(), (failedPhotos || publicFailed) ? 2800 : 700);
  }catch(e){
    try{
      for(const id of touchedBooks){
        const old = bookSnapshots.get(id);
        if(old) await putBookContent(old.id, old.content, old.name || ''); else await deleteBookContent(id);
      }
      for(const id of touchedMusic){
        const old = musicSnapshots.get(id);
        if(old) await putMusicData(old.id, old.data, old.name || ''); else await deleteMusicData(id);
      }
    }catch(re){ log.error('恢复回滚 IndexedDB 失败: ' + (re.message||re)); }
    try{
      state = JSON.parse(snapshotState);
      appCfg = JSON.parse(snapshotCfg);
      saveCfg();
      save('restore');
      log.error('恢复失败，已回滚内存状态与已写入的书籍/音乐: ' + (e.message||e));
    }catch(re){
      log.error('恢复回滚失败: ' + (re.message||re));
    }
    throw e;
  }
}
async function decodeRestoreBackupJson(text){
  let data = JSON.parse(text);
  const bc = window.MenuBackupCrypto;
  if(data && data.type === 'menu-encrypted-backup'){
    if(!bc) throw new Error('当前版本缺少备份解密模块');
    const pass = await bc.askPassword({ title:'输入备份密码', hint:'该完整备份已使用 AES-GCM 加密，请输入备份时设置的密码进行解密和完整性校验。', minLength:1 });
    if(pass === null) return null;
    const plain = await bc.decryptEnvelope(data, pass);
    data = JSON.parse(plain);
  }
  if(!data || data.type !== 'menu-full-backup') throw new Error('不是完整备份文件');
  return data;
}
window.__menuDecodeRestoreBackupJson = decodeRestoreBackupJson;
$('#fullRestoreFile').onchange = async e=>{
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if(!file) return;
  try{
    const text = await file.text();
    const data = await decodeRestoreBackupJson(text);
    if(!data) return;
    await verifyBackupIntegrity(data);
    const preview = buildRestorePreview(data);
    const ok = await confirmDanger(
      '恢复完整备份（预览与差异摘要）',
      preview.text + '\n\n将用备份中的菜品、菜单、书库、音乐、本地照片、库存和做饭历史替换当前数据；失败时回滚内存与事务，建议先备份当前数据。',
      '确认恢复'
    );
    if(!ok) return;
    await withLoading('正在恢复完整备份…', async ()=>{ await applyFullBackup(data); });
  }catch(err){
    toast('恢复失败：' + (err.message || err));
    log.error('恢复完整备份失败: ' + (err.message || err));
  }
};

/* =========================================================
   数据迁移打包（电脑/手机通用 ZIP：全部数据 + 媒体 + 备忘 + 自定义文件夹）
   ========================================================= */
let migrationBusy = false;
function migrationBridgeReady(){
  return !!(window.AndroidBridge
    && typeof AndroidBridge.exportMigrationArchive === 'function'
    && typeof AndroidBridge.pickMigrationArchive === 'function'
    && typeof AndroidBridge.commitMigrationArchive === 'function'
    && typeof AndroidBridge.cancelMigrationArchive === 'function');
}
function migrationSetInfo(text){ const el=$('#migrationInfo'); if(el) el.textContent = text; }
function migrationSetBusy(busy){
  migrationBusy = !!busy;
  ['#migrationExport','#migrationImport'].forEach(sel=>{ const b=$(sel); if(b) b.disabled = migrationBusy; });
}
function migrationWaitOnce(cbName, timeoutMs, label, progressName, onProgress){
  return new Promise((resolve, reject)=>{
    let finished = false;
    let timer = null;
    const cleanup = ()=>{
      if(timer){ clearTimeout(timer); timer = null; }
      try{ delete window[cbName]; }catch(e){ window[cbName] = undefined; }
      if(progressName){ try{ delete window[progressName]; }catch(e){ window[progressName] = undefined; } }
    };
    const arm = ()=>{
      if(timer) clearTimeout(timer);
      timer = setTimeout(()=>{
        if(finished) return; finished = true; cleanup();
        reject(new Error((label || '操作') + '超时（长时间没有进度），请检查文件是否过大或存储空间不足'));
      }, timeoutMs);
    };
    arm();
    if(progressName && typeof onProgress === 'function'){
      /** @type {any} */ (window)[progressName] = (...args)=>{
        if(finished) return;
        arm();
        try{
          let p = args && args[0];
          if(typeof p === 'string'){ try{ p = JSON.parse(p); }catch(e){ p = null; } }
          if(p) onProgress(p);
        }catch(e){ /* ignore */ }
      };
    }
    /** @type {any} */ (window)[cbName] = (...args)=>{
      if(finished) return; finished = true; cleanup();
      resolve(args);
    };
  });
}
function migrationProgressText(p, prefix){
  if(!p) return prefix;
  const done = Number(p.done) || 0, total = Number(p.total) || 0;
  let s = prefix;
  if(total > 0) s += '：已处理 ' + fmtSize(done) + ' / ' + fmtSize(total) + '（' + Math.min(100, Math.floor(done * 100 / total)) + '%）';
  else if(done > 0) s += '：已处理 ' + fmtSize(done);
  if(p.current) s += ' · ' + String(p.current).slice(0, 80);
  return s;
}
function migrationStamp(){
  const d = new Date(), p = n=>String(n).padStart(2,'0');
  return d.getFullYear() + p(d.getMonth()+1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}
function cancelMigrationStaged(token){
  try{ if(token && window.AndroidBridge && AndroidBridge.cancelMigrationArchive) AndroidBridge.cancelMigrationArchive(token); }catch(e){ /* ignore */ }
}
$('#migrationExport') && ($('#migrationExport').onclick = async ()=>{
  if(migrationBusy) return;
  if(!migrationBridgeReady()){
    toast('当前版本不支持数据迁移打包');
    migrationSetInfo('当前环境不支持原生 ZIP 打包（请使用最新版 Android APK 或 Windows 桌面版）。');
    return;
  }
  migrationSetBusy(true);
  try{
    migrationSetInfo('正在整理全部数据（菜品、菜单、库存、备忘、书库、音乐、设置）…');
    const data = await buildFullBackupData({ migration:true });
    const json = JSON.stringify(data);
    const meta = { appVersion: (typeof APP_VERSION_FALLBACK !== 'undefined' ? APP_VERSION_FALLBACK : '0'), fileName: '菜单数据迁移_' + migrationStamp() + '.zip' };
    const wait = migrationWaitOnce('onMigrationArchiveExported', 15 * 60 * 1000, '打包', 'onMigrationArchiveProgress', p=>{
      migrationSetInfo(migrationProgressText(p, p && p.phase === 'scan' ? '正在扫描文件' : '正在写入迁移包'));
    });
    AndroidBridge.exportMigrationArchive(json, JSON.stringify(meta));
    const args = await wait;
    const res = safeParseJSON((args && args[0]) || '{}', {});
    if(!res.ok){
      if(res.cancelled){ migrationSetInfo('已取消保存迁移包'); toast('已取消打包'); return; }
      throw new Error(res.error || '打包失败');
    }
    const c = res.counts || {};
    let text = '迁移包已生成：' + (res.name || '') + ' · ' + fmtSize(res.size || 0)
      + ' · 应用媒体 ' + (c.mediaFiles || 0) + ' 个 / 默认备忘 ' + (c.memoFiles || 0) + ' 个 / 自定义文件夹文件 ' + (c.folderFiles || 0) + ' 个（共 ' + (c.totalFiles || 0) + ' 个文件）';
    if(res.location) text += ' · 位置：' + res.location;
    if(res.skippedCount) text += ' · 跳过 ' + res.skippedCount + ' 个（' + (res.skipReason || '超出大小或数量限制') + '，详见日志）';
    migrationSetInfo(text);
    toast('数据迁移包已生成');
    log.info('数据迁移包生成: ' + (res.name || '') + ' · ' + fmtSize(res.size || 0) + ' · 共 ' + (c.totalFiles || 0) + ' 个文件' + (res.skippedCount ? '，跳过 ' + res.skippedCount + ' 个' : ''));
  }catch(e){
    migrationSetInfo('打包失败：' + (e.message || e));
    toast('打包失败：' + (e.message || e));
    log.error('数据迁移打包失败: ' + (e.message || e));
  }finally{ migrationSetBusy(false); }
});
$('#migrationImport') && ($('#migrationImport').onclick = async ()=>{
  if(migrationBusy) return;
  if(!migrationBridgeReady()){
    toast('当前版本不支持数据迁移导入');
    migrationSetInfo('当前环境不支持原生 ZIP 解包（请使用最新版 Android APK 或 Windows 桌面版）。');
    return;
  }
  migrationSetBusy(true);
  let token = '';
  try{
    migrationSetInfo('请选择 .zip 数据迁移包…');
    const waitPick = migrationWaitOnce('onMigrationArchivePicked', 15 * 60 * 1000, '读取迁移包', 'onMigrationArchiveProgress', p=>{
      migrationSetInfo(migrationProgressText(p, '正在校验迁移包'));
    });
    AndroidBridge.pickMigrationArchive();
    const pickedArgs = await waitPick;
    const picked = safeParseJSON((pickedArgs && pickedArgs[0]) || '{}', {});
    const backupJson = (pickedArgs && pickedArgs[1]) || '';
    if(!picked.ok){
      if(picked.cancelled){ migrationSetInfo('已取消选择迁移包'); return; }
      throw new Error(picked.error || '读取迁移包失败');
    }
    token = picked.token || '';
    let data;
    try{ data = JSON.parse(backupJson || '{}'); }catch(e){ throw new Error('迁移包内的 backup.json 损坏'); }
    if(!data || data.type !== 'menu-full-backup' || !Array.isArray(data.dishes)) throw new Error('不是有效的数据迁移包（缺少完整备份数据）');
    await verifyBackupIntegrity(data);
    const m = picked.manifest || {};
    const c = m.counts || {};
    const folderNames = (Array.isArray(m.folders) ? m.folders : []).filter(f=>f && f.files > 0)
      .map(f=>`${f.name || f.kind}(${f.files})`).slice(0, 12).join('、');
    const when = m.exportedAt ? new Date(m.exportedAt).toLocaleString('zh-CN', { hour12:false }) : '未知时间';
    const ok = await confirmDanger(
      '导入数据迁移包',
      `迁移包导出于 ${when}（${m.platform === 'desktop' ? 'Windows 桌面版' : 'Android'}，v${m.appVersion || '?'}）。将用其中的全部数据覆盖当前数据，并恢复 ${c.mediaFiles || 0} 个应用媒体、${c.memoFiles || 0} 个默认备忘录文件、${c.folderFiles || 0} 个自定义文件夹文件${folderNames ? '（' + folderNames + '）' : ''}。当前数据会先自动保存一份快照；目标设备已选择的同名自定义文件夹会优先写入，未选择的写入 App 数据目录。确定继续？`,
      '确认导入'
    );
    if(!ok){ cancelMigrationStaged(token); token = ''; migrationSetInfo('已取消导入迁移包'); return; }
    migrationSetInfo('正在写入迁移文件（媒体、备忘录、自定义文件夹）…');
    const waitCommit = migrationWaitOnce('onMigrationArchiveCommitted', 15 * 60 * 1000, '恢复迁移文件', 'onMigrationArchiveProgress', p=>{
      migrationSetInfo(migrationProgressText(p, '正在恢复文件'));
    });
    AndroidBridge.commitMigrationArchive(token);
    const commitArgs = await waitCommit;
    const res = safeParseJSON((commitArgs && commitArgs[0]) || '{}', {});
    token = '';
    if(!res.ok) throw new Error(res.error || '写入迁移文件失败');
    if(Array.isArray(res.errors) && res.errors.length) log.warn('迁移部分文件未写入: ' + res.errors.slice(0, 5).join('；'));
    const restoredFiles = (res.restoredMedia || 0) + (res.restoredMemos || 0) + (res.restoredFolderFiles || 0);
    migrationSetInfo('正在应用迁移数据（文件 ' + restoredFiles + ' 个，错误 ' + ((res.errors || []).length) + ' 个）…');
    await applyFullBackup(data, { mediaAlreadyRestored:true, restoredFiles });
  }catch(e){
    if(token) cancelMigrationStaged(token);
    migrationSetInfo('导入失败：' + (e.message || e));
    toast('导入失败：' + (e.message || e));
    log.error('数据迁移导入失败: ' + (e.message || e));
  }finally{ migrationSetBusy(false); }
});

async function autoBackup(opts){
  opts = opts || {};
  if(!backupCfg.auto && !opts.force) return false;
  const data = buildBackupData();
  const json = JSON.stringify(data, null, 2);
  const prefix = backupCfg.prefix || '菜品库备份';
  const fileName = `${prefix}_${TimeUtil.today()}.json`;

  const res = await withTimeout(
    writeFileSmart(fileName, json, backupDirHandle, 'backup'),
    30000, '备份写入'
  ).catch(e=>({ ok:false, error: e }));

  if(!res.ok){
    const msg = '自动备份失败（本机）：' + ((res.error && res.error.message) || '未知错误') + ' · 文件 ' + fileName;
    backupCfg.lastAutoError = msg; saveBackupCfg();
    setAutoBackupStatus(msg, true);
    if(!opts.silent) toast(msg);
    log.error(msg);
    return false;
  }
  try{
    const raw = safeLS.get('menu-app-backup-history');
    let hist = raw ? safeParseJSON(raw, []) : [];
    if(!Array.isArray(hist)) hist = [];
    hist.push({ time: TimeUtil.nowShort(), file: fileName, count: state.dishes.length, mode: res.mode });
    if(hist.length > backupCfg.keep) hist = hist.slice(-backupCfg.keep);
    safeLS.set('menu-app-backup-history', JSON.stringify(hist));
    updateBackupInfo();
  }catch(e){
    log.warn('备份历史记录失败: ' + (e.message||e));
  }
  const okMsg = `自动备份完成（${res.mode === 'dir' || res.mode === 'native' ? '已写入所选文件夹' : '已下载'}）: ${fileName}`;
  backupCfg.lastAutoError = ''; saveBackupCfg();
  setAutoBackupStatus('定时自动备份：上次成功 ' + new Date().toLocaleString() + ' · 目标：本机 · ' + fileName, false);
  log.info(okMsg);
  return true;
}
function webdavParamsForAuto(){
  const url = ($('#webdavUrl').value || appCfg.webdavUrl || '').trim();
  const user = ($('#webdavUser').value || appCfg.webdavUser || '').trim();
  const pass = ($('#webdavPass') && $('#webdavPass').value) || webdavSessionPass || '';
  if(!/^https?:\/\//i.test(url)) throw new Error('自动备份到 WebDAV 失败：未配置 WebDAV 地址');
  if(!user) throw new Error('自动备份到 WebDAV 失败：未配置 WebDAV 用户名');
  if(!pass) throw new Error('自动备份到 WebDAV 失败：本次会话未输入 WebDAV 密码（密码不落盘，请在 WebDAV 卡片输入后再等待/触发定时备份）');
  const isLocal = /^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/i.test(url);
  if(/^http:\/\//i.test(url) && !isLocal && appCfg.webdavAllowHttp !== true) throw new Error('自动备份到 WebDAV 失败：HTTP 地址未允许明文传输');
  if(!window.AndroidBridge || typeof AndroidBridge.webdavUpload !== 'function') throw new Error('自动备份到 WebDAV 失败：当前环境不支持原生 WebDAV 上传');
  return { base: url.replace(/\/?$/,'/'), user, pass };
}
async function autoBackupToWebdav(){
  const params = webdavParamsForAuto();
  const name = webdavSnapshotName();
  const url = params.base + encodeURIComponent(name);
  const data = await buildFullBackupData();
  const pkg = await encryptTextWithPassword(JSON.stringify(data), params.pass);
  const bytes = new TextEncoder().encode(JSON.stringify(pkg));
  const b64 = arrayBufferToBase64(bytes.buffer);
  const res = await webdavNativeWithRetry('WebDAV 自动备份上传', ()=>AndroidBridge.webdavUpload(url, params.user, params.pass, b64));
  if(!res.ok) throw new Error(res.message || '上传失败');
  const keep = remoteBackupKeep();
  let rotated = 0;
  try{ rotated = await pruneWebdavSnapshots(params, keep); }catch(_e){ rotated = 0; }
  const info = $('#webdavInfo');
  if(info) info.textContent = '定时自动备份已上传：' + name + ' · ' + fmtSize(bytes.length) + ' · 已清理旧快照 ' + rotated + ' 份（远端保留最近 ' + keep + ' 份）';
  backupCfg.lastAutoError = ''; saveBackupCfg();
  setAutoBackupStatus('定时自动备份：上次成功 ' + new Date().toLocaleString() + ' · 目标：WebDAV · ' + name, false);
  log.info('WebDAV 定时自动备份成功 · ' + name + ' · ' + fmtSize(bytes.length));
  return true;
}
window.MenuAutoBackup = {
  runScheduled: (force)=>runScheduledAutoBackup(force),
  policy: ()=>BackupTools.autoBackupPolicy(backupCfg, Date.now()),
  toWebdav: autoBackupToWebdav,
  history: ()=>Array.isArray(backupCfg.attemptLog) ? backupCfg.attemptLog.slice() : [],
  retryState: ()=>({ retryCount:Number(backupCfg.retryCount)||0, nextRetryAt:Number(backupCfg.nextRetryAt)||0, lastAutoError:String(backupCfg.lastAutoError||'') }),
  retryNow: ()=>{
    if(!backupCfg.auto) return Promise.resolve(false);
    clearAutoBackupRetry();
    backupCfg.retryCount = 0; backupCfg.nextRetryAt = 0; saveBackupCfg();
    return runScheduledAutoBackup(true, { retryAttempt: 1 });
  },
  lastFailureReason: ()=>{
    if(backupCfg.lastAutoError) return String(backupCfg.lastAutoError);
    const list = Array.isArray(backupCfg.attemptLog) ? backupCfg.attemptLog : [];
    const lastFail = list.slice().reverse().find(x=>x && !x.ok);
    return lastFail ? String(lastFail.reason || '自动备份失败') : '';
  },
  _recordAttempt: recordBackupAttempt
};
function clearAutoBackupRetry(){
  if(window.__menuAutoBackupRetryTimer){ clearTimeout(window.__menuAutoBackupRetryTimer); window.__menuAutoBackupRetryTimer = 0; }
  backupCfg.nextRetryAt = 0;
  backupCfg.retryCount = 0;
}
function scheduleAutoBackupRetry(delayMs, attempt){
  if(window.__menuAutoBackupRetryTimer) clearTimeout(window.__menuAutoBackupRetryTimer);
  window.__menuAutoBackupRetryTimer = setTimeout(()=>{
    window.__menuAutoBackupRetryTimer = 0;
    runScheduledAutoBackup(false, { retryAttempt: attempt }).catch(()=>{});
  }, Math.max(1000, Number(delayMs) || 30000));
}
async function runScheduledAutoBackup(force, opts){
  opts = opts || {};
  const pol = BackupTools.autoBackupPolicy(backupCfg, Date.now());
  if(!pol.enabled) return false;
  const isRetry = !!opts.retryAttempt;
  if(!force && !isRetry && !pol.due) return false;
  if(force && !isRetry && pol.lastAutoAt && Date.now() - pol.lastAutoAt < 10000) return false; /* 防止重复触发 */
  try{
    let ok = false;
    if(pol.target === 'webdav') ok = await autoBackupToWebdav();
    else ok = await autoBackup({ force:true, silent:true });
    if(!ok) throw new Error(backupCfg.lastAutoError || '本机自动备份失败');
    backupCfg.lastAutoAt = Date.now();
    clearAutoBackupRetry();
    backupCfg.lastAutoError = '';
    saveBackupCfg();
    const st = $('#autoBackupStatus'); if(st) st.classList.remove('backup-error');
    recordBackupAttempt(true, pol.target, '', isRetry ? Number(opts.retryAttempt) || 0 : 0, 0);
    updateBackupAttemptUI();
    return true;
  }catch(e){
    const targetLabel = pol.target === 'webdav' ? 'WebDAV' : '本机';
    const rawMsg = (e && e.message) ? e.message : String(e);
    const msg = rawMsg.indexOf('定时自动备份失败') === 0 ? rawMsg : ('定时自动备份失败（' + targetLabel + '）：' + rawMsg);
    const prev = Number(backupCfg.retryCount) || 0;
    const attempt = prev + 1;
    const delay = BackupTools.nextRetryDelay ? BackupTools.nextRetryDelay(attempt) : 30000;
    const canRetry = attempt <= ((BackupTools.RETRY_DELAYS_MS && BackupTools.RETRY_DELAYS_MS.length) || 3);
    backupCfg.lastAutoError = rawMsg;
    backupCfg.retryCount = canRetry ? attempt : 0;
    backupCfg.nextRetryAt = canRetry ? Date.now() + delay : 0;
    saveBackupCfg();
    recordBackupAttempt(false, pol.target, rawMsg, attempt, backupCfg.nextRetryAt);
    updateBackupAttemptUI();
    const suffix = canRetry ? (' · ' + Math.round(delay / 1000) + ' 秒后自动重试（第 ' + attempt + ' 次）') : ' · 已停止自动重试，请检查配置';
    setAutoBackupStatus(msg + suffix, true);
    toast(msg + suffix);
    const info = $('#webdavInfo'); if(info && pol.target === 'webdav') info.textContent = msg + suffix;
    if(canRetry) scheduleAutoBackupRetry(delay, attempt);
    else if(window.__menuAutoBackupRetryTimer){ clearTimeout(window.__menuAutoBackupRetryTimer); window.__menuAutoBackupRetryTimer = 0; }
    return false;
  }
}
function startAutoBackupScheduler(){
  if(window.__menuAutoBackupTimer) clearInterval(window.__menuAutoBackupTimer);
  window.__menuAutoBackupTimer = setInterval(()=>{ runScheduledAutoBackup(false).catch(()=>{}); }, 60000);
  if(backupCfg.auto) setTimeout(()=>{ runScheduledAutoBackup(false).catch(()=>{}); }, 5000);
}
startAutoBackupScheduler();
const _backupRetryNowBtn = document.getElementById('backupRetryNow');
if(_backupRetryNowBtn) _backupRetryNowBtn.onclick = async ()=>{
  if(!backupCfg.auto){ toast('请先开启自动备份'); return; }
  const oldText = _backupRetryNowBtn.textContent;
  _backupRetryNowBtn.disabled = true; _backupRetryNowBtn.textContent = '重试中…';
  try{
    const ok = await window.MenuAutoBackup.retryNow();
    toast(ok ? '自动备份重试成功' : '重试失败：' + window.MenuAutoBackup.lastFailureReason());
  }finally{ _backupRetryNowBtn.disabled = false; _backupRetryNowBtn.textContent = oldText; updateBackupAttemptUI(); }
};
const _backupCopyErrorBtn = document.getElementById('backupCopyError');
if(_backupCopyErrorBtn) _backupCopyErrorBtn.onclick = async ()=>{
  const reason = window.MenuAutoBackup.lastFailureReason();
  if(!reason){ toast('暂无自动备份失败原因'); return; }
  try{ if(typeof copyText === 'function') await copyText(reason); else await navigator.clipboard.writeText(reason); toast('已复制失败原因'); }
  catch(e){ toast('复制失败：' + (e.message || e)); }
};

$('#backupNow').onclick = async ()=>{
  await withLoading('备份中...', async ()=>{
    await safeRun('手动备份', async ()=>{
      const old = backupCfg.auto;
      backupCfg.auto = true;
      const ok = await autoBackup({ force:true });
      backupCfg.auto = old;
      if(ok) toast('已手动备份'); else toast('手动备份失败，请查看备份状态');
    });
  });
};
$('#backupShowList').onclick = ()=>{
  try{
    const raw = safeLS.get('menu-app-backup-history');
    const hist = raw ? safeParseJSON(raw, []) : [];
    if(!Array.isArray(hist) || !hist.length){
      openModal(`<h3>备份版本</h3><p class="empty">还没有备份记录</p>
        <div class="actions"><button class="btn" onclick="closeModal()">关闭</button></div>`);
      return;
    }
    openModal(`<h3>备份版本（${hist.length}）</h3>
      <div class="picklist">
        ${hist.slice().reverse().map(h=>`
          <div class="pick" style="cursor:default">
            <span class="pick-info">
              <span class="pick-name">${esc(h.file)}</span>
            </span>
            <em>${esc(h.time)} · ${h.count} 道 · ${h.mode === 'dir' || h.mode === 'native' ? '文件夹' : '下载'}</em>
          </div>`).join('')}
      </div>
      <div class="actions"><button class="btn" onclick="closeModal()">关闭</button></div>
    `);
  }catch(e){ log.error('读取备份历史失败: ' + (e.message||e)); }
};
