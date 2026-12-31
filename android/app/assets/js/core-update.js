/* v3.180 拆分自 app-core.js：手动检查更新（GitHub/国内镜像） */
/* =========================================================
   手动检查更新（GitHub / 国内镜像）
   ========================================================= */
const UPDATE_REPO = 'q1283301799-cloud/menu-app';
const UPDATE_DIRECT_API = 'https://api.github.com/repos/' + UPDATE_REPO + '/releases/latest';
let updateFetchWaiters = new Map();
function updateApiUrls(){
  const mode = ($('#updateMirror') && $('#updateMirror').value) || 'auto';
  const list = [];
  if(mode === 'auto' || mode === 'direct') list.push({ mode:'direct', url:UPDATE_DIRECT_API });
  if(mode === 'auto' || mode === 'ghproxy') list.push({ mode:'ghproxy', url:'https://gh-proxy.com/' + UPDATE_DIRECT_API });
  if(mode === 'auto' || mode === 'ghproxy_net') list.push({ mode:'ghproxy_net', url:'https://ghproxy.net/' + UPDATE_DIRECT_API });
  return list;
}
function nativeFetchUpdate(url){
  return new Promise((resolve,reject)=>{
    if(window.AndroidBridge && AndroidBridge.fetchUpdateJson){
      let done = false;
      const timer = setTimeout(()=>{ if(!done){ done=true; updateFetchWaiters.delete(url); reject(new Error('更新检查超时')); } }, 12000);
      updateFetchWaiters.set(url, (ok,body)=>{ if(done)return; done=true; clearTimeout(timer); updateFetchWaiters.delete(url); if(ok) resolve(body); else reject(new Error(body||'网络失败')); });
      try{ AndroidBridge.fetchUpdateJson(url); }catch(e){ if(!done){done=true; clearTimeout(timer); updateFetchWaiters.delete(url); reject(e);} }
      return;
    }
    fetch(url,{cache:'no-store'}).then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.text(); }).then(resolve).catch(reject);
  });
}
window.onNativeUpdateJson = function(url, ok, body){
  const w = updateFetchWaiters.get(url);
  if(w) w(ok === '1', body);
};
function compareVersion(a,b){
  const pa = String(a||'0').replace(/[^0-9.]/g,'').split('.').map(Number);
  const pb = String(b||'0').replace(/[^0-9.]/g,'').split('.').map(Number);
  const n = Math.max(pa.length,pb.length);
  for(let i=0;i<n;i++){ const x=pa[i]||0,y=pb[i]||0; if(x>y)return 1; if(x<y)return -1; }
  return 0;
}
function updateStatus(text){ const el=$('#updateStatus'); if(el) el.textContent=text; }
async function checkAppUpdate(){
  if(typeof apiEnabled === 'function' && !apiEnabled('update')){ updateStatus('软件更新 API 已在 API 管理中心停用'); toast('更新 API 已停用'); return; }
  const btn=$('#updateCheck'); if(btn) btn.disabled=true;
  updateStatus('正在连接更新服务器…');
  try{
    const candidates = updateApiUrls();
    let lastErr = null, release = null, usedMode = '';
    for(const c of candidates){
      try{
        const text = await nativeFetchUpdate(c.url);
        const data = JSON.parse(text);
        if(data && data.tag_name){ release=data; usedMode=c.mode; break; }
      }catch(e){ lastErr=e; }
    }
    if(!release) throw new Error(lastErr ? lastErr.message : '无法获取版本信息');
    const latest = String(release.tag_name || '').replace(/^v/i,'');
    const current = String((typeof APP_VERSION_FALLBACK!=='undefined') ? APP_VERSION_FALLBACK : (window.AndroidBridge && AndroidBridge.getAppVersion ? AndroidBridge.getAppVersion() : '0'));
    if(compareVersion(latest, current) <= 0){ updateStatus('已是最新版本：v' + current); toast('已是最新版本'); if(typeof apiRecord === 'function') apiRecord('update', true, '已是最新 v' + latest); return; }
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const rs = window.ReleaseSignature;
    if(!rs || typeof rs.fetchSignedSums !== 'function') throw new Error('当前版本缺少发布验签模块，已拒绝更新');
    let signedSums = null;
    try{ signedSums = await rs.fetchSignedSums(assets, nativeFetchUpdate); }
    catch(e){ throw new Error(e.message || '发布签名校验失败，已拒绝更新'); }
    if(window.AndroidBridge && AndroidBridge.isDesktop){
      const exeAsset = assets.find(a=>/\.exe$/i.test(a.name || ''));
      const relUrl = (exeAsset && exeAsset.browser_download_url) || release.html_url || ('https://github.com/' + UPDATE_REPO + '/releases');
      updateStatus('发现新版本 v' + latest + '（桌面版请下载新版 EXE）');
      openModal(`<h3>发现新版本 v${esc(latest)}</h3>
        <div class="backup-info">当前 v${esc(current)} · Windows 桌面版（EXE 便携版）</div>
        <div class="backup-info" style="margin-top:6px">发布校验：SHA256SUMS Ed25519 签名验证通过</div>
        <div class="memo-rendered" style="max-height:180px;overflow:auto;margin-top:10px">${renderMemoMarkdown(String(release.body || '').slice(0,4000))}</div>
        <p class="hint" style="margin-top:8px">桌面便携版不会在运行中自我覆盖：可让应用下载新版到“下载/MenuApp-Updates”（自动校验 SHA-256 与 Ed25519 签名），退出后替换旧 EXE 即可，数据保存在用户目录不会丢失。</p>
        <div class="actions"><button class="btn" onclick="closeModal()" type="button">稍后</button><button class="btn primary" id="updateOpenRelease" type="button">前往下载</button></div>`);
      const expectedDesktopSha = exeAsset ? rs.hashForAsset(signedSums.text, exeAsset.name) : '';
      const canAutoDl = !!(exeAsset && exeAsset.browser_download_url && expectedDesktopSha && window.AndroidBridge && typeof AndroidBridge.downloadDesktopUpdate === 'function');
      if(canAutoDl){
        const dlBtn = $('#updateOpenRelease');
        dlBtn.textContent = '下载新版 EXE';
        dlBtn.onclick = ()=>{
          closeModal(); updateStatus('正在下载桌面新版…');
          try{ AndroidBridge.downloadDesktopUpdate(exeAsset.browser_download_url, exeAsset.name || 'MenuApp-update.exe', expectedDesktopSha); }
          catch(e){ updateStatus('下载启动失败：' + (e.message||e)); }
        };
      }else{
        $('#updateOpenRelease').onclick = ()=>{ closeModal(); try{ window.open(relUrl, '_blank'); }catch(e){ try{ location.href = relUrl; }catch(_){ /* ignore */ } } };
      }
      if(typeof apiRecord === 'function') apiRecord('update', true, '发现 v' + latest);
      return;
    }
    let abi='';
    try{ if(window.AndroidBridge && AndroidBridge.getDeviceAbi) abi = String(AndroidBridge.getDeviceAbi()||''); }catch(e){ /* ignore */ }
    let asset = null;
    if(abi.indexOf('arm64') >= 0) asset = assets.find(a=>/arm64/i.test(a.name));
    else if(abi.indexOf('armv7') >= 0 || abi.indexOf('armeabi') >= 0) asset = assets.find(a=>/armv7|armeabi/i.test(a.name));
    if(!asset) asset = assets.find(a=>/universal/i.test(a.name)) || assets.find(a=>/arm64/i.test(a.name)) || assets[0];
    if(!asset) throw new Error('Release 中没有 APK');
    const expectedSha = rs.hashForAsset(signedSums.text, asset.name || '');
    if(!/^[0-9a-f]{64}$/.test(expectedSha)) throw new Error('已验签的 SHA256SUMS 中缺少该安装包哈希，已拒绝更新（请联系发布者）');
    openModal(`<h3>发现新版本 v${esc(latest)}</h3>
      <div class="backup-info">当前 v${esc(current)} · ${fmtSize(asset.size||0)} · 线路：${esc(usedMode)}</div>
      <div class="backup-info" style="margin-top:6px">发布校验：SHA256SUMS Ed25519 签名验证通过</div>
      <div class="backup-info" style="margin-top:6px;word-break:break-all">SHA-256：${esc(expectedSha)}</div>
      <div class="memo-rendered" style="max-height:180px;overflow:auto;margin-top:10px">${renderMemoMarkdown(String(release.body||'') .slice(0,4000))}</div>
      <p class="hint" style="margin-top:8px">下载后会校验 SHA-256、APK 签名与当前应用一致，且版本号更高，校验失败将拒绝安装。</p>
      <div class="actions"><button class="btn" onclick="closeModal()" type="button">稍后</button><button class="btn primary" id="updateDownload" type="button">下载并安装</button></div>`);
    $('#updateDownload').onclick = ()=>{
      const picked = ($('#updateMirror') && $('#updateMirror').value) || 'auto';
      /* auto 模式：沿用实际取到版本信息的线路，避免"镜像查到的版本却走直链下载" */
      const mode = picked === 'auto' ? (usedMode || 'direct') : picked;
      let url = asset.browser_download_url || '';
      if(!url) return toast('下载地址缺失');
      if(mode === 'ghproxy') url = 'https://gh-proxy.com/' + url;
      else if(mode === 'ghproxy_net') url = 'https://ghproxy.net/' + url;
      closeModal();
      updateStatus('正在下载安装包…');
      try{
        if(window.AndroidBridge && AndroidBridge.downloadUpdate) AndroidBridge.downloadUpdate(url, asset.name || 'menu-update.apk', expectedSha);
        else updateStatus('当前环境不支持自动安装，请手动下载并核对 SHA-256：' + url);
      }catch(e){ updateStatus('下载失败：' + (e.message||e)); }
    };
    updateStatus('发现新版本 v' + latest + '（线路 ' + usedMode + '）');
    if(typeof apiRecord === 'function') apiRecord('update', true, '发现 v' + latest);
  }catch(e){ updateStatus('检查失败：' + (e.message||e)); toast('检查更新失败'); if(typeof apiRecord === 'function') apiRecord('update', false, e.message||'检查失败'); }
  finally{ if(btn) btn.disabled=false; }
}
window.onNativeUpdateProgress = function(pct, done, total, phase){
  if(phase === 'verified'){ updateStatus('安装包下载完成，SHA-256 校验通过，正在准备校验结果…'); return; }
  const p = Number(pct); updateStatus('正在下载安装包：' + (p >= 0 ? p + '%' : fmtSize(Number(done)||0)) + '（完成后校验 SHA-256）');
};
window.onNativeDesktopUpdateReady = function(file, name){
  updateStatus('桌面新版已下载：' + (name || '') + '（已校验 SHA-256）');
  toast('新版已下载，退出应用后替换旧 EXE 即可');
  try{ if(window.AndroidBridge && AndroidBridge.openDownloadFolder) AndroidBridge.openDownloadFolder(); }catch(e){ /* ignore */ }
};
window.onNativeUpdateError = function(msg){
  updateStatus('更新失败：' + (msg||'未知错误'));
  toast('更新失败：' + (msg||''));
};
if($('#updateCheck')) $('#updateCheck').onclick = checkAppUpdate;
setTimeout(function initUpdateUI(){
  const el=$('#updateCurrent');
  if(el) el.textContent='当前版本：v' + APP_VERSION_FALLBACK;
}, 0);

