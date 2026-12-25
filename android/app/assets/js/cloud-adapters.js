/* Menu App v3.145 — CloudAdapters
   百度网盘开放平台适配器：access_token 仅以设备级 PBKDF2(250000)+AES-GCM 密文保存，
   不再写入 localStorage 明文；支持“清除已保存 token”、远端快照列表与保留最近 3 份轮转。
   不伪造授权；未填写 token 或接口返回错误时明确失败。 */
(function(){
  'use strict';
  const VERSION = '3.160';
  const PCS = 'https://d.pcs.baidu.com/rest/2.0/pcs/file';
  const XPAN = 'https://pan.baidu.com/rest/2.0/xpan/file';
  const DEVICE_SECRET_KEY = 'menu-device-secret-v1';
  const TOKEN_KDF_ITERATIONS = 250000;
  const REMOTE_KEEP = 3;
  const REMOTE_KEEP_OPTIONS = [3, 5, 10];
  const SNAPSHOT_RE = /^菜单完整备份_\d{8}-\d{6}(?:_\d+)?\.json$/;
  let tokenCache = '';
  let selectedRemoteFile = '';
  let lastList = [];
  let verifiedRemoteFile = '';
  function remoteKeep(){
    const v = Math.floor(Number(cfg().remoteBackupKeep));
    return REMOTE_KEEP_OPTIONS.indexOf(v) >= 0 ? v : REMOTE_KEEP;
  }
  function classifyBaiduError(label, raw){
    const s = String(raw || '').replace(/access_token=[^&\s]+/gi, 'access_token=[REDACTED]');
    if(/HTTP\s*401|errno\s*[:=]?\s*-6\b|invalid.?token|expired|未授权|token/i.test(s)) return label + '失败：认证失败或 access_token 无效/过期，请重新获取并保存 token（不自动重试）';
    if(/HTTP\s*403|permission|无权限|forbidden/i.test(s)) return label + '失败：无权限访问，请检查 token 权限与目录（不自动重试）';
    if(/HTTP\s*404|errno\s*[:=]?\s*(-9|31066)\b|not.?found|不存在/i.test(s)) return label + '失败：远端文件或目录不存在（不自动重试）';
    if(/HTTP\s*429|rate.?limit|频繁|限流/i.test(s)) return label + '失败：请求过于频繁被限流，请稍后重试';
    if(/HTTP\s*5\d\d|timeout|timed out|网络|network|连接/i.test(s)) return label + '失败：网络或服务端暂时不可用，可稍后重试（' + s + '）';
    return label + '失败：' + (s || '未知错误');
  }
  function sleep(ms){ return new Promise(r => setTimeout(r, ms)); }
  async function withBaiduRetry(label, fn){
    let last = null;
    for(let attempt = 1; attempt <= 3; attempt++){
      try{
        return await fn();
      }catch(e){
        const msg = String((e && e.message) || e || '');
        last = e;
        if(/HTTP\s*(401|403|404)|errno\s*[:=]?\s*(-6|-9|31066)\b|未授权|无权限|不存在|access_token/i.test(msg)) throw new Error(classifyBaiduError(label, msg));
        if(attempt < 3){
          const wait = 400 * Math.pow(2, attempt - 1);
          logInfo(label + '失败，' + wait + 'ms 后重试（' + attempt + '/3）：' + msg);
          await sleep(wait);
        }
      }
    }
    throw new Error(classifyBaiduError(label, (last && last.message) || last));
  }

  function bridge(){ try{ return (typeof window !== 'undefined' && window.AndroidBridge) ? window.AndroidBridge : null; }catch(_){ return null; } }
  function cfg(){ try{ return (typeof appCfg !== 'undefined' && appCfg) ? appCfg : {}; }catch(_){ return {}; } }
  function $(id){ try{ return document.getElementById(id); }catch(_){ return null; } }
  function emit(){ try{ if(typeof saveCfg === 'function') saveCfg(); }catch(_){ /* ignore */ } }
  function normalizeDir(raw){
    let d = String(raw == null ? '' : raw).trim();
    if(!d) d = '/apps/MenuApp';
    if(!d.startsWith('/')) d = '/' + d;
    d = d.replace(/\/+$/, '');
    if(!/^\/[A-Za-z0-9._\-\/\u4e00-\u9fa5]{1,200}$/.test(d) || d.indexOf('..') >= 0 || d.indexOf('\\') >= 0) throw new Error('百度网盘目录不合法（需以 / 开头且不含 ..）');
    return d;
  }
  function safeName(name){
    const s = (window.MenuSanitize && window.MenuSanitize.safeFileName) ? window.MenuSanitize.safeFileName(name, '') : String(name || '').replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
    if(!s) throw new Error('文件名不能为空');
    return s;
  }
  function clearTokenMemory(){ tokenCache = ''; }
  function remotePath(fileName){
    const c = cfg();
    return normalizeDir(c.baiduRemoteDir) + '/' + safeName(fileName);
  }
  function pad(n){ return String(n).padStart(2, '0'); }
  function snapshotName(){
    const d = new Date();
    return '菜单完整备份_' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + '.json';
  }
  function isSnapshotName(name){ return SNAPSHOT_RE.test(String(name || '')); }
  function sortItems(items){
    return (Array.isArray(items) ? items.slice() : []).sort((a, b) => {
      const ta = String(a.name || ''), tb = String(b.name || '');
      if(ta !== tb) return ta < tb ? 1 : -1;
      return Number(b.mtime || 0) - Number(a.mtime || 0);
    });
  }
  function pickRestoreName(){
    if(selectedRemoteFile) return selectedRemoteFile;
    if(lastList.length) return lastList[0].name;
    const d = new Date();
    return '菜单完整备份_' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.json';
  }
  function utf8ToBase64(text){
    const bytes = new TextEncoder().encode(String(text == null ? '' : text));
    let bin = '';
    const chunk = 0x8000;
    for(let i = 0; i < bytes.length; i += chunk){
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }
  function base64ToUtf8(b64){
    const bin = atob(String(b64 || ''));
    const bytes = new Uint8Array(bin.length);
    for(let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }
  function bytesToBase64(bytes){
    let bin = '';
    for(let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function base64ToBytes(b64){
    const bin = atob(String(b64 || ''));
    const out = new Uint8Array(bin.length);
    for(let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function parseJsonSafe(s){ try{ return JSON.parse(s || '{}'); }catch(_){ return {}; } }
  function logInfo(msg){ try{ if(typeof log === 'object' && log && typeof log.info === 'function') log.info(msg); }catch(_){ /* ignore */ } }

  /* ---------- 设备级静态加密：复用 PBKDF2(250000) + AES-256-GCM ---------- */
  function deviceSecret(){
    if(!window.crypto || !crypto.subtle) throw new Error('当前环境不支持 WebCrypto，无法安全保存 token');
    let sec = '';
    try{ sec = localStorage.getItem(DEVICE_SECRET_KEY) || ''; }catch(_){ /* ignore */ }
    if(!sec){
      const rnd = crypto.getRandomValues(new Uint8Array(32));
      sec = bytesToBase64(rnd);
      try{ localStorage.setItem(DEVICE_SECRET_KEY, sec); }catch(_){ throw new Error('无法写入本机密钥存储'); }
    }
    return sec;
  }
  async function deriveDeviceKey(salt){
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(deviceSecret()), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name:'PBKDF2', salt, iterations:TOKEN_KDF_ITERATIONS, hash:'SHA-256' },
      material, { name:'AES-GCM', length:256 }, false, ['encrypt','decrypt']
    );
  }
  async function encryptDeviceText(plain){
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveDeviceKey(salt);
    const cipher = await crypto.subtle.encrypt({ name:'AES-GCM', iv }, key, new TextEncoder().encode(String(plain == null ? '' : plain)));
    return {
      magic:'MENU_DEVICE_ENC_V1', kdf:'PBKDF2', iterations:TOKEN_KDF_ITERATIONS, cipher:'AES-GCM',
      salt:bytesToBase64(salt), iv:bytesToBase64(iv), data:bytesToBase64(new Uint8Array(cipher))
    };
  }
  async function decryptDeviceText(pkg){
    if(!pkg || pkg.magic !== 'MENU_DEVICE_ENC_V1') throw new Error('token 密文格式无效');
    if(Number(pkg.iterations) !== TOKEN_KDF_ITERATIONS) throw new Error('token 密文 KDF 参数无效');
    const key = await deriveDeviceKey(base64ToBytes(pkg.salt));
    const plain = await crypto.subtle.decrypt({ name:'AES-GCM', iv:base64ToBytes(pkg.iv) }, key, base64ToBytes(pkg.data));
    return new TextDecoder().decode(plain);
  }
  async function getToken(tokenOverride){
    if(tokenOverride != null) return String(tokenOverride).trim();
    const c = cfg();
    if(c.baiduTokenEnc){
      const tok = String(await decryptDeviceText(c.baiduTokenEnc) || '').trim();
      tokenCache = ''; /* 每次操作解密临时使用，不长期驻留内存 */
      return tok;
    }
    return String(c.baiduAccessToken || '').trim();
  }
  function hasSavedToken(){
    const c = cfg();
    return !!(c.baiduTokenEnc || String(c.baiduAccessToken || '').trim());
  }
  async function migrateLegacyToken(){
    const c = cfg();
    if(!c.baiduAccessToken) return;
    const plain = String(c.baiduAccessToken || '').trim();
    if(plain){
      c.baiduTokenEnc = await encryptDeviceText(plain);
      tokenCache = '';
    }
    delete c.baiduAccessToken;
    emit();
  }

  async function upload(text, fileName, tokenOverride){
    const token = await getToken(tokenOverride);
    if(!token) throw new Error('请先填写百度网盘 access_token（由官方 OAuth 获取）');
    const path = remotePath(fileName);
    const b = bridge();
    if(b && typeof b.baiduNetdiskUpload === 'function'){
      const res = parseJsonSafe(b.baiduNetdiskUpload(token, path, utf8ToBase64(text)));
      if(!res || !res.ok) throw new Error('百度网盘上传失败：' + ((res && res.message) || '未知错误'));
      return { ok: true, path: res.path || path, size: res.size || String(text || '').length, transport: 'android-native' };
    }
    const blob = new Blob([String(text || '')], { type: 'application/json' });
    const fd = new FormData();
    fd.append('file', blob, safeName(fileName));
    const url = PCS + '?method=upload&access_token=' + encodeURIComponent(token) + '&path=' + encodeURIComponent(path) + '&ondup=overwrite';
    const resp = await fetch(url, { method: 'POST', body: fd });
    const data = parseJsonSafe(await resp.text());
    if(!resp.ok || data.error_code) throw new Error('百度网盘上传失败：' + (data.error_msg || ('HTTP ' + resp.status)));
    return { ok: true, path: data.path || path, size: data.size || blob.size, transport: 'fetch' };
  }
  async function download(fileName, tokenOverride){
    const token = await getToken(tokenOverride);
    if(!token) throw new Error('请先填写百度网盘 access_token（由官方 OAuth 获取）');
    const path = remotePath(fileName);
    const b = bridge();
    if(b && typeof b.baiduNetdiskDownload === 'function'){
      const res = parseJsonSafe(b.baiduNetdiskDownload(token, path));
      if(!res || !res.ok) throw new Error('百度网盘下载失败：' + ((res && res.message) || '未知错误'));
      return { ok: true, path: res.path || path, text: base64ToUtf8(res.data || ''), transport: 'android-native' };
    }
    const url = PCS + '?method=download&access_token=' + encodeURIComponent(token) + '&path=' + encodeURIComponent(path);
    const resp = await fetch(url, { method: 'GET' });
    if(!resp.ok) throw new Error('百度网盘下载失败：HTTP ' + resp.status);
    const text = await resp.text();
    const maybeErr = parseJsonSafe(text);
    if(maybeErr && maybeErr.error_code) throw new Error('百度网盘下载失败：' + (maybeErr.error_msg || ('错误码 ' + maybeErr.error_code)));
    return { ok: true, path, text, transport: 'fetch' };
  }
  async function list(tokenOverride){
    return withBaiduRetry('读取百度网盘备份列表', async ()=>{
      const token = await getToken(tokenOverride);
      if(!token) throw new Error('请先填写百度网盘 access_token（由官方 OAuth 获取）');
      const dir = normalizeDir(cfg().baiduRemoteDir);
      const b = bridge();
      let items = [];
      if(b && typeof b.baiduNetdiskList === 'function'){
        const res = parseJsonSafe(b.baiduNetdiskList(token, dir));
        if(!res || !res.ok) throw new Error((res && res.message) || '未知错误');
        items = Array.isArray(res.items) ? res.items : [];
      }else{
        const url = XPAN + '?method=list&access_token=' + encodeURIComponent(token) + '&dir=' + encodeURIComponent(dir) + '&order=time&start=0&limit=100';
        const resp = await fetch(url, { method: 'GET' });
        const data = parseJsonSafe(await resp.text());
        if(!resp.ok || (data.errno && data.errno !== 0)) throw new Error((data.errmsg || ('HTTP ' + resp.status)) + (data.errno ? ' errno ' + data.errno : ''));
        items = (Array.isArray(data.list) ? data.list : []).map(f => ({ name:f.server_filename, size:f.size, mtime:Number(f.server_mtime || 0) * 1000, path:f.path }));
      }
      items = sortItems(items.filter(it => it && (isSnapshotName(it.name) || /^菜单完整备份_/.test(String(it.name || '')))));
      lastList = items;
      return items;
    });
  }
  async function deleteFile(fileName, tokenOverride){
    return withBaiduRetry('删除旧备份', async ()=>{
      const token = await getToken(tokenOverride);
      if(!token) throw new Error('请先填写百度网盘 access_token（由官方 OAuth 获取）');
      const path = /^\//.test(String(fileName || '')) ? String(fileName) : remotePath(fileName);
      const b = bridge();
      if(b && typeof b.baiduNetdiskDelete === 'function'){
        const res = parseJsonSafe(b.baiduNetdiskDelete(token, path));
        if(!res || !res.ok) throw new Error((res && res.message) || '未知错误');
        return true;
      }
      const resp = await fetch(XPAN + '?method=delete&access_token=' + encodeURIComponent(token), {
        method: 'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded; charset=utf-8' }, body:'path=' + encodeURIComponent(path)
      });
      const data = parseJsonSafe(await resp.text());
      if(!resp.ok || (data.errno && data.errno !== 0 && data.errno !== -9 && data.errno !== 31066)) throw new Error((data.errmsg || ('HTTP ' + resp.status)) + (data.errno ? ' errno ' + data.errno : ''));
      return true;
    });
  }
  async function pruneSnapshots(keepCount){
    const keep = keepCount == null ? remoteKeep() : Math.max(1, Number(keepCount) || remoteKeep());
    const items = await list();
    const old = items.slice(keep);
    const deleted = [];
    for(const it of old){
      try{ await deleteFile(it.name); deleted.push(it.name); }catch(_){ /* 单个旧快照清理失败不阻断上传结果 */ }
    }
    if(deleted.length){
      lastList = items.filter(it => deleted.indexOf(it.name) < 0);
      logInfo('百度网盘旧备份轮转清理 ' + deleted.length + ' 份，保留最近 ' + keep + ' 份');
    }
    return { kept: lastList.slice(0, keep), deleted };
  }

  function fmtTime(v){
    if(typeof v === 'string' && v) return v;
    const ms = Number(v || 0);
    if(!ms) return '';
    try{ return new Date(ms).toLocaleString(); }catch(_){ return String(ms); }
  }
  function renderRemoteList(items){
    const box = $('baiduRemoteList');
    if(!box) return;
    lastList = Array.isArray(items) ? items : [];
    if(!lastList.length){ box.textContent = '远端暂无备份快照（上传后自动保留最近 ' + remoteKeep() + ' 份）。'; return; }
    box.innerHTML = lastList.map((it, i) => {
      const sel = selectedRemoteFile === it.name ? ' on' : '';
      const checksum = (verifiedRemoteFile && verifiedRemoteFile === it.name) ? '校验：已验证' : '校验：恢复时验证';
      return '<div class="remote-item' + sel + '" data-baidu-remote="' + String(it.name).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])) + '">'
        + '<b>' + String(it.name).replace(/[&<>]/g, c => c === '&' ? '&amp;' : '&lt;') + '</b>'
        + '<span>' + (fmtTime(it.mtime) || '时间未知') + (it.size ? ' · ' + (typeof fmtSize === 'function' ? fmtSize(Number(it.size)) : it.size + ' B') : ' · 大小未知') + ' · ' + checksum + (i === 0 ? ' · 最新' : '') + '</span></div>';
    }).join('');
    box.querySelectorAll('[data-baidu-remote]').forEach(el=>{
      el.onclick = ()=>{ selectedRemoteFile = el.getAttribute('data-baidu-remote') || ''; renderRemoteList(lastList); };
    });
  }
  async function refreshRemoteList(silent){
    const info = $('baiduApiInfo');
    try{
      if(!hasSavedToken()) throw new Error('未配置 access_token');
      const items = await list();
      if(selectedRemoteFile && !items.some(it => it.name === selectedRemoteFile)) selectedRemoteFile = '';
      renderRemoteList(items);
      if(!silent && info) info.textContent = '远端共有 ' + items.length + ' 份备份快照（按时间倒序，保留最近 ' + remoteKeep() + ' 份）。';
      return items;
    }catch(e){
      if(!silent && info) info.textContent = '读取远端列表失败：' + (e.message || e);
      renderRemoteList([]);
      return [];
    }
  }

  function sanitizeStatusText(s){ return String(s || '').replace(/access_token=[^&\s]+/gi, 'access_token=[REDACTED]'); }
  function loadUI(){
    const tok = $('baiduToken'); const dir = $('baiduDir'); const info = $('baiduApiInfo'); const row = $('baiduApiState');
    const c = cfg();
    if(tok) tok.value = '';
    if(dir) dir.value = c.baiduRemoteDir || '/apps/MenuApp';
    const ready = hasSavedToken();
    if(row) row.textContent = ready ? 'API 适配器已配置（token 已加密保存）' : 'API 适配器可按需配置 access_token';
    if(info) info.textContent = ready
      ? '已加密保存 access_token（PBKDF2 + AES-GCM，仅本机）；可上传/恢复完整备份并自动保留最近 ' + remoteKeep() + ' 份（设置页可改为 3/5/10）。'
      : '未配置 access_token：应用不会伪造授权或上传成功；仍可使用下方系统分享保存。';
    if(!ready) renderRemoteList([]);
  }
  function bind(){
    const saveBtn = $('baiduApiSave');
    if(saveBtn) saveBtn.onclick = async ()=>{
      const c = cfg();
      try{
        const raw = String(($('baiduToken') || {}).value || '').trim();
        c.baiduRemoteDir = normalizeDir(($('baiduDir') || {}).value || '/apps/MenuApp');
        if(raw){
          c.baiduTokenEnc = await encryptDeviceText(raw);
          tokenCache = '';
          delete c.baiduAccessToken;
        }
        if(!c.baiduTokenEnc && c.baiduAccessToken){
          c.baiduTokenEnc = await encryptDeviceText(String(c.baiduAccessToken).trim());
          delete c.baiduAccessToken;
        }
        emit();
        loadUI();
        if(typeof toast === 'function') toast(raw ? '百度网盘 token 已加密保存（仅本机）' : '百度网盘目录已保存（token 未改动）');
      }catch(e){
        if(typeof toast === 'function') toast(e.message || String(e));
        const info = $('baiduApiInfo'); if(info) info.textContent = '保存失败：' + (e.message || e);
      }
    };
    const clearBtn = $('baiduTokenClear');
    if(clearBtn) clearBtn.onclick = ()=>{
      const c = cfg();
      delete c.baiduTokenEnc;
      delete c.baiduAccessToken;
      tokenCache = '';
      selectedRemoteFile = '';
      lastList = [];
      emit();
      const tok = $('baiduToken'); if(tok) tok.value = '';
      renderRemoteList([]);
      loadUI();
      if(typeof toast === 'function') toast('已清除本机保存的百度网盘 token');
    };
    const listBtn = $('baiduApiList');
    if(listBtn) listBtn.onclick = async ()=>{
      listBtn.disabled = true;
      try{ await refreshRemoteList(false); } finally { listBtn.disabled = false; }
    };
    const upBtn = $('baiduApiBackup');
    if(upBtn) upBtn.onclick = async ()=>{
      const info = $('baiduApiInfo');
      if(typeof makeCloudBackupJson !== 'function') { if(typeof toast === 'function') toast('备份模块未加载'); return; }
      upBtn.disabled = true;
      try{
        if(info) info.textContent = '正在打包并上传到百度网盘…';
        const json = await makeCloudBackupJson();
        const name = snapshotName();
        const res = await upload(json, name);
        let rotateNote = '';
        try{ const rot = await pruneSnapshots(remoteKeep()); rotateNote = ' · 已清理旧快照 ' + rot.deleted.length + ' 份'; }catch(_){ rotateNote = ' · 旧快照清理稍后可重试'; }
        if(info) info.textContent = '已上传到百度网盘：' + res.path + ' · ' + res.size + ' 字节' + rotateNote;
        if(typeof toast === 'function') toast('百度网盘备份已上传');
        logInfo('百度网盘 API 上传成功: ' + sanitizeStatusText(res.path));
        await refreshRemoteList(true);
      }catch(e){
        if(info) info.textContent = '上传失败：' + sanitizeStatusText(e.message || e);
        if(typeof toast === 'function') toast('百度网盘上传失败：' + (e.message || e));
      }finally{ upBtn.disabled = false; }
    };
    const downBtn = $('baiduApiRestore');
    if(downBtn) downBtn.onclick = async ()=>{
      const info = $('baiduApiInfo');
      downBtn.disabled = true;
      try{
        if(info) info.textContent = '正在从百度网盘下载备份…';
        if(!lastList.length){ try{ await refreshRemoteList(true); }catch(_){ /* fallback below */ } }
        const name = pickRestoreName();
        const res = await download(name);
        const data = JSON.parse(res.text);
        if(!data || data.type !== 'menu-full-backup') throw new Error('网盘文件不是 MenuApp 完整备份');
        if(typeof verifyBackupIntegrity === 'function') await verifyBackupIntegrity(data);
        if(typeof buildRestorePreview === 'function') buildRestorePreview(data);
        if(typeof confirmDanger === 'function'){
          const previewText = (typeof window.buildRestorePreview === 'function') ? window.buildRestorePreview(data).text : '';
          const ok = await confirmDanger('从百度网盘恢复', (previewText ? previewText + '\n\n' : '') + '将用网盘备份 ' + name + ' 替换当前数据，失败时回滚；建议先导出本机备份。', '确认恢复');
          if(!ok) { if(info) info.textContent = '已取消恢复'; return; }
        }
        if(typeof withLoading === 'function') await withLoading('正在恢复百度网盘备份…', async ()=>{ await applyFullBackup(data); });
        else await applyFullBackup(data);
        verifiedRemoteFile = name;
        renderRemoteList(lastList);
        if(info) info.textContent = '百度网盘备份已恢复并通过完整性校验：' + name;
      }catch(e){
        if(info) info.textContent = '恢复失败：' + sanitizeStatusText(e.message || e);
        if(typeof toast === 'function') toast('百度网盘恢复失败：' + (e.message || e));
      }finally{ downBtn.disabled = false; }
    };
    loadUI();
  }
  window.MenuCloudAdapters = {
    version: VERSION,
    baidu: {
      upload, download, list, delete: deleteFile, prune: pruneSnapshots,
      snapshotName, isSnapshotName, remotePath, normalizeDir, loadUI, remoteKeep,
      encryptToken: encryptDeviceText, decryptToken: decryptDeviceText,
      hasSavedToken, refreshRemoteList, migrateLegacyToken, clearTokenMemory
    }
  };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, { once:true });
  else bind();
  migrateLegacyToken().catch(()=>{ /* 旧明文迁移失败时保留原值，由用户重新保存或清除 */ }).finally(()=>setTimeout(loadUI, 0));
  setTimeout(loadUI, 0);
})();