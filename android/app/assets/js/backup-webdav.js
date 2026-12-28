/* v3.173 从 backup-domain.js 拆出：WebDAV 配置、明文 HTTP 警示、远端列表/上传/下载/恢复与会话密码清理（加载在 backup-domain 之后） */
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
