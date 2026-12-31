/* v3.180 拆分自 app-core.js：目录选择与文件读写桥 */
/* =========================================================
   目录选择
   ========================================================= */
const DIR_SUPPORTED = typeof window.showDirectoryPicker === 'function';
let backupDirHandle = null;
let exportDirHandle = null;
const nativeFolders = { backup:'', export:'', video:'', memo:'', download:'', books:'', music:'', image:'', font:'', body:'' };

function hasNativeFolderApi(){
  return !!(window.PlatformBridge && PlatformBridge.canPickFolder());
}
function readNativeFolderNames(){
  if(!hasNativeFolderApi()) return;
  ['backup','export','video','memo','download','books','music','image','font','body'].forEach(kind=>{
    try{ nativeFolders[kind] = AndroidBridge.getFolderName(kind) || ''; }catch(e){ /* ignore */ }
  });
}
window.onNativeFolderPicked = function(kind, name){
  nativeFolders[kind] = name || '';
  updateBackupDirInfo();
  updateExportDirInfo();
  updateVideoDirInfo();
  updateMemoDirInfo();
  updateDownloadDirInfo();
  updateBookDirInfo();
  if(typeof updateMusicDirInfo === 'function') updateMusicDirInfo();
  if(typeof updateImageWallDirInfo === 'function') updateImageWallDirInfo();
  if(typeof window.mmUpdateWallDirInfo === 'function') window.mmUpdateWallDirInfo();
  if(typeof updateFontDirInfo === 'function') updateFontDirInfo();
  if(typeof updateBodyDirInfo === 'function') updateBodyDirInfo();
  toast(name ? '已选择文件夹：' + name : '已取消文件夹选择');
  if(kind) log.info('选择文件夹(' + kind + '): ' + (name || '取消'));
};

function updateBackupDirInfo(){
  const el = $('#backupDirInfo');
  if(!el) return;
  el.classList.remove('err');
  if(hasNativeFolderApi()){
    el.textContent = nativeFolders.backup
      ? `已选择：${nativeFolders.backup}（自动备份会写入此文件夹）`
      : '未选择文件夹（会保存到系统下载目录）';
    return;
  }
  if(!DIR_SUPPORTED){
    el.textContent = '当前浏览器不支持选择文件夹，将下载到默认下载目录';
    el.classList.add('err');
    return;
  }
  el.textContent = backupDirHandle
    ? `已选择：${backupDirHandle.name}（自动备份会写入此文件夹）`
    : '未选择文件夹（将下载到默认下载目录）';
}
function updateExportDirInfo(){
  const el = $('#exportDirInfo');
  if(!el) return;
  el.classList.remove('err');
  if(hasNativeFolderApi()){
    el.textContent = nativeFolders.export
      ? `已选择：${nativeFolders.export}（导出会写入此文件夹）`
      : '未选择文件夹（会保存到系统下载目录）';
    return;
  }
  if(!DIR_SUPPORTED){
    el.textContent = '当前浏览器不支持选择文件夹，将下载到默认下载目录';
    el.classList.add('err');
    return;
  }
  el.textContent = exportDirHandle
    ? `已选择：${exportDirHandle.name}（导出会写入此文件夹）`
    : '未选择文件夹（将下载到默认下载目录）';
}
function updateVideoDirInfo(){
  const el = $('#videoDirInfo');
  if(!el) return;
  let appDir = '';
  let free = 0, total = 0;
  if(window.AndroidBridge && AndroidBridge.getVideoDir){
    try{ appDir = AndroidBridge.getVideoDir() || ''; }catch(e){ /* ignore */ }
  }
  if(window.AndroidBridge && AndroidBridge.getVideoStorageInfo){
    try{
      const info = JSON.parse(AndroidBridge.getVideoStorageInfo() || '{}');
      if(info && info.ok){ free = Number(info.free) || 0; total = Number(info.total) || 0; }
    }catch(e){ /* ignore */ }
  }
  const videos = (state.dishes || []).filter(d=>hasVideo(d));
  const used = videos.reduce((sum,d)=>sum + (Number(d.video && d.video.size) || 0), 0);
  const parts = [];
  if(appDir) parts.push('App 视频目录：' + appDir);
  parts.push('本地视频：' + videos.length + ' 个 · ' + fmtSize(used));
  if(free) parts.push('可用空间：' + fmtSize(free) + (total ? ' / ' + fmtSize(total) : ''));
  if(nativeFolders.video) parts.push('额外备份目录：' + nativeFolders.video);
  if(!appDir && !nativeFolders.video) parts.push('视频以文件形式保存，不占 localStorage');
  el.textContent = parts.join('\n');
}

$('#pickBackupDir').onclick = async ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('backup'); }catch(e){ toast('无法打开文件夹选择器'); }
    return;
  }
  if(!DIR_SUPPORTED){ toast('当前浏览器不支持选择文件夹，请用 Chrome / Edge'); return; }
  try{
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    backupDirHandle = handle;
    updateBackupDirInfo();
    toast('已选择备份文件夹：' + handle.name);
    log.info('选择备份文件夹: ' + handle.name);
  }catch(e){
    if(e.name !== 'AbortError'){
      log.error('选择备份文件夹失败: ' + (e.message||e));
      toast('选择文件夹失败');
    }
  }
};
$('#clearBackupDir').onclick = ()=>{
  backupDirHandle = null;
  if(hasNativeFolderApi()){ try{ AndroidBridge.clearFolder('backup'); }catch(e){ /* ignore */ } }
  nativeFolders.backup = '';
  updateBackupDirInfo();
  toast('已清除备份文件夹');
};

$('#pickExportDir').onclick = async ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('export'); }catch(e){ toast('无法打开文件夹选择器'); }
    return;
  }
  if(!DIR_SUPPORTED){ toast('当前浏览器不支持选择文件夹，请用 Chrome / Edge'); return; }
  try{
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    exportDirHandle = handle;
    updateExportDirInfo();
    toast('已选择导出文件夹：' + handle.name);
    log.info('选择导出文件夹: ' + handle.name);
  }catch(e){
    if(e.name !== 'AbortError'){
      log.error('选择导出文件夹失败: ' + (e.message||e));
      toast('选择文件夹失败');
    }
  }
};
$('#clearExportDir').onclick = ()=>{
  exportDirHandle = null;
  if(hasNativeFolderApi()){ try{ AndroidBridge.clearFolder('export'); }catch(e){ /* ignore */ } }
  nativeFolders.export = '';
  updateExportDirInfo();
  toast('已清除导出文件夹');
};

$('#pickVideoDir').onclick = ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('video'); }catch(e){ toast('无法打开文件夹选择器'); }
    return;
  }
  toast('当前环境不支持选择文件夹');
};
$('#clearVideoDir').onclick = ()=>{
  if(hasNativeFolderApi()){ try{ AndroidBridge.clearFolder('video'); }catch(e){ /* ignore */ } }
  nativeFolders.video = '';
  updateVideoDirInfo();
  toast('已清除视频备份目录');
};
$('#openVideoDir').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.openVideoDir){
    try{ AndroidBridge.openVideoDir(); }catch(e){ toast('无法打开视频目录'); }
  }else{
    toast('当前环境不支持');
  }
};

function toBase64Utf8(str){
  try{
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    const chunk = 0x8000;
    for(let i=0;i<bytes.length;i+=chunk){
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }catch(e){
    return btoa(unescape(encodeURIComponent(str)));
  }
}

async function writeFileSmart(fileName, json, dirHandle, kind){
  if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){
    try{
      PlatformBridge.saveFileEx(fileName, toBase64Utf8(json), kind || 'export');
      return { ok: true, mode: nativeFolders[kind] ? 'native' : 'native-download' };
    }catch(e){
      log.warn('原生保存失败，回退到下载: ' + (e.message||e));
    }
  }
  if(dirHandle && DIR_SUPPORTED){
    try{
      const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(json);
      await writable.close();
      return { ok: true, mode: 'dir' };
    }catch(e){
      log.warn('写入文件夹失败，回退到下载: ' + (e.message||e));
    }
  }
  try{
    const blob = new Blob([json], {type:'application/json'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href), 1500);
    return { ok: true, mode: 'download' };
  }catch(e){
    return { ok: false, error: e };
  }
}


