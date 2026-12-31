/* v3.157 工具信息 / 下载与 P2P 回调域（从 book-module.js 保留） */
function refreshToolInfo(){
  const set = (id, text)=>{ const el=$(id); if(el) el.textContent = text; };
  if(!window.AndroidBridge || !AndroidBridge.getMemoryInfo){
    ['#toolMemUsed','#toolMemAvail','#toolPss','#toolCache','#toolStorage','#toolHeap']
      .forEach(id=>set(id, '--'));
    return;
  }
  try{
    const info = JSON.parse(AndroidBridge.getMemoryInfo() || '{}');
    if(info.ok === false){ throw new Error(info.error || '读取失败'); }
    set('#toolMemUsed', fmtSize(info.used));
    set('#toolMemAvail', fmtSize(info.avail));
    set('#toolPss', fmtSize(info.pss));
    set('#toolCache', fmtSize(info.cache));
    set('#toolStorage', fmtSize(info.storageFree) + ' 可用');
    set('#toolHeap', Math.round((info.heapUsed || 0) / 1048576) + ' / ' + Math.round((info.heapMax || 0) / 1048576) + ' MB');
  }catch(e){
    ['#toolMemUsed','#toolMemAvail','#toolPss','#toolCache','#toolStorage','#toolHeap']
      .forEach(id=>set(id, '读取失败'));
    log.warn('读取内存信息失败: ' + (e.message||e));
  }
}

window.onNativeCacheCleared = function(beforeJson, afterJson){
  try{
    const before = JSON.parse(beforeJson || '{}');
    const after = JSON.parse(afterJson || '{}');
    refreshToolInfo();
    const freed = Math.max(0, (before.cache || 0) - (after.cache || 0));
    toast(freed > 0 ? '清理完成，释放约 ' + fmtSize(freed) : '清理完成');
    log.info('缓存清理完成，释放: ' + fmtSize(freed));
  }catch(e){
    refreshToolInfo();
    toast('缓存已清理');
  }
};

let dlLastDone = 0;
let dlLastTime = 0;

window.onNativeDownloadProgress = function(done, total, percent){
  const d = Number(done) || 0;
  const t = Number(total) || 0;
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  const bar = $('#dlProgressBar');
  const text = $('#dlProgressText');
  if(bar) bar.style.width = p + '%';
  const now = Date.now();
  let speed = 0;
  if(dlLastTime && now > dlLastTime){
    speed = Math.max(0, (d - dlLastDone) * 1000 / (now - dlLastTime));
  }
  dlLastDone = d;
  dlLastTime = now;
  if(text){
    text.textContent = p + '% · ' + fmtSize(d) + (t > 0 ? ' / ' + fmtSize(t) : '') +
      (speed > 0 ? ' · ' + fmtSize(speed) + '/s' : '');
  }
};

window.onNativeDownloadDone = function(ok, path, name, error){
  const btn = $('#dlStart');
  if(btn) btn.disabled = false;
  const cancelBtn = $('#dlCancel');
  if(cancelBtn) cancelBtn.style.display = 'none';
  const status = $('#dlStatus');
  if(ok === '1' || ok === 'true' || ok === true){
    const bar = $('#dlProgressBar');
    if(bar) bar.style.width = '100%';
    const text = '下载完成：' + (path || name || '');
    if(status) status.textContent = text;
    toast('下载完成：' + (name || ''));
    log.info('自定义下载完成: ' + text);
  }else if(/取消|cancel/i.test(error || '')){
    const bar = $('#dlProgressBar');
    if(bar) bar.style.width = '0%';
    if(status) status.textContent = '已取消';
    const progressText = $('#dlProgressText');
    if(progressText) progressText.textContent = '已取消';
    toast('已取消下载');
    log.info('自定义下载已取消');
  }else{
    const text = '下载失败：' + (error || '未知错误');
    if(status) status.textContent = text;
    toast(text);
    log.warn(text);
  }
};

function downloadFileNameFromUrl(raw){
  try{
    const u = new URL(raw);
    const name = decodeURIComponent((u.pathname.split('/').pop() || '').trim());
    return name || ('download_' + Date.now() + '.bin');
  }catch(e){
    return 'download_' + Date.now() + '.bin';
  }
}

$('#dlUrl').oninput = ()=>{
  if(!dlNameTouched){
    const name = downloadFileNameFromUrl($('#dlUrl').value.trim());
    $('#dlName').value = /^https?:\/\//.test($('#dlUrl').value.trim()) ? name : '';
  }
};
$('#dlName').oninput = ()=>{ dlNameTouched = true; };
$('#dlPickDir').onclick = ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('download'); }catch(e){ toast('无法打开文件夹选择器'); }
  }else{
    toast('当前环境不支持选择文件夹');
  }
};
$('#dlOpenDir').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.openDownloadFolder){
    try{ AndroidBridge.openDownloadFolder(); }catch(e){ toast('无法打开下载目录'); }
  }else{
    toast('当前环境不支持打开目录');
  }
};
$('#dlStart').onclick = ()=>{
  const url = $('#dlUrl').value.trim();
  if(!/^https?:\/\//i.test(url)){ toast('请输入有效的 http/https 下载地址'); return; }
  const name = $('#dlName').value.trim() || downloadFileNameFromUrl(url);
  const threads = Number($('#dlThreads').value) || 4;
  const status = $('#dlStatus');
  if(window.AndroidBridge && AndroidBridge.downloadFile){
    $('#dlStart').disabled = true;
    $('#dlCancel').style.display = 'block';
    $('#dlCancel').disabled = false;
    $('#dlProgressWrap').style.display = 'block';
    $('#dlProgressBar').style.width = '0%';
    $('#dlProgressText').textContent = '准备下载…';
    if(status) status.textContent = '下载中…';
    dlLastDone = 0;
    dlLastTime = 0;
    try{
      AndroidBridge.downloadFile(url, name, threads);
    }catch(e){
      $('#dlStart').disabled = false;
      $('#dlCancel').style.display = 'none';
      if(status) status.textContent = '下载失败：' + (e.message || e);
      toast('下载失败');
    }
  }else{
    try{
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      if(status) status.textContent = '已交给浏览器下载';
      toast('已交给浏览器下载');
    }catch(e){
      toast('下载失败');
    }
  }
};
$('#dlCancel').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.cancelDownload){
    try{
      AndroidBridge.cancelDownload();
      $('#dlCancel').disabled = true;
      $('#dlStatus').textContent = '取消中…';
    }catch(e){
      toast('取消失败');
    }
  }
};

function looksLikeMagnet(value){
  const v = String(value || '').trim();
  return /^magnet:\?/i.test(v) && /xt=urn:btih:[a-z0-9]{32,40}/i.test(v);
}

function resetP2PButtons(){
  const open = $('#btOpen');
  if(open) open.disabled = false;
  const cancel = $('#btCancel');
  if(cancel){
    cancel.style.display = 'none';
    cancel.disabled = false;
  }
}

function p2pFailed(message){
  const status = $('#btStatus');
  if(status) status.textContent = message || 'P2P 下载失败';
  resetP2PButtons();
  toast(message || 'P2P 下载失败');
}

window.onNativeP2PState = function(state){
  const status = $('#btStatus');
  if(status) status.textContent = state || 'P2P 下载中…';
  if(/已取消|已停止|取消/.test(String(state || ''))){
    resetP2PButtons();
    const cancel = $('#btCancel');
    if(cancel) cancel.disabled = false;
  }
};
window.onNativeP2PProgress = function(percent, done, total, rate, peers){
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  const bar = $('#p2pBar');
  if(bar) bar.style.width = p + '%';
  const text = $('#p2pText');
  if(text){
    text.textContent = p + '% · ' + fmtSize(Number(done)||0) +
      (Number(total)>0 ? ' / ' + fmtSize(Number(total)) : '') +
      (Number(rate)>0 ? ' · ' + fmtSize(Number(rate)) + '/s' : '') +
      (Number(peers)>0 ? ' · ' + peers + ' 连接' : '');
  }
};
window.onNativeP2PFinished = function(name, path){
  const bar = $('#p2pBar');
  if(bar) bar.style.width = '100%';
  const status = $('#btStatus');
  if(status) status.textContent = 'P2P 下载完成：' + (path || name || '');
  resetP2PButtons();
  toast('P2P 下载完成：' + (name || ''));
};
window.onNativeP2PError = function(message){
  p2pFailed(message);
};

async function ensureP2PWarning(){
  return await confirmDanger(
    'P2P 下载确认',
    'P2P 会连接 Tracker、DHT 和 Peer，你的 IP 可能对对方可见；请只下载你有权获取的内容。\n\n上传流量与带宽：下载期间会向其他节点上传分片（上传速率上限约 32 KB/s），因此会消耗上传流量；下载完成后自动停止任务、不做长期做种。P2P 使用前台服务保活，可切后台；强行停止 App 会中断。',
    '我已了解上传流量，继续下载'
  );
}
$('#btOpen').onclick = async ()=>{
  if(typeof apiEnabled === 'function' && !apiEnabled('p2p')){ toast('P2P 已在 API 管理中心停用'); if($('#btStatus')) $('#btStatus').textContent = 'P2P 已停用'; return; }
  const magnet = $('#btMagnet').value.trim();
  const status = $('#btStatus');
  if(!looksLikeMagnet(magnet)){
    toast('请输入有效的磁力链接');
    if(status) status.textContent = '磁力链接格式不正确';
    return;
  }
  if(!window.AndroidBridge || !AndroidBridge.startP2PMagnet){
    toast('当前环境不支持内置 P2P');
    return;
  }
  if(!(await ensureP2PWarning())) return;
  try{
    $('#btOpen').disabled = true;
    $('#btCancel').style.display = 'block';
    $('#p2pProgressWrap').style.display = 'block';
    $('#p2pBar').style.width = '0%';
    $('#p2pText').textContent = '正在启动 P2P 引擎…';
    if(status) status.textContent = '正在启动 P2P 引擎…';
    AndroidBridge.startP2PMagnet(magnet);
  }catch(e){
    p2pFailed('启动失败：' + (e.message||e));
  }
};
$('#btPick').onclick = async ()=>{
  if(typeof apiEnabled === 'function' && !apiEnabled('p2p')){ toast('P2P 已在 API 管理中心停用'); return; }
  if(window.AndroidBridge && AndroidBridge.pickTorrentP2P){
    if(!(await ensureP2PWarning())) return;
    try{
      $('#btOpen').disabled = true;
      $('#btCancel').style.display = 'block';
      $('#p2pProgressWrap').style.display = 'block';
      $('#p2pBar').style.width = '0%';
      $('#p2pText').textContent = '正在读取种子…';
      $('#btStatus').textContent = '请选择 .torrent 文件';
      AndroidBridge.pickTorrentP2P();
    }catch(e){
      p2pFailed('无法打开种子选择器');
    }
  }else{
    toast('当前环境不支持内置 P2P');
  }
};
$('#btCancel').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.cancelP2P){
    try{
      AndroidBridge.cancelP2P();
      $('#btCancel').disabled = true;
      $('#btStatus').textContent = '正在取消…';
    }catch(e){
      toast('取消失败');
    }
  }
};
$('#btMagnet').addEventListener('keydown', e=>{
  if(e.key === 'Enter'){ e.preventDefault(); $('#btOpen').click(); }
});
