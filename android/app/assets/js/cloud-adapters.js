/* Menu App v3.144 — CloudAdapters
   百度网盘开放平台适配器：用户自行填写 access_token 与远端目录，
   Android 走原生 BaiduNetdiskClient（PCS upload/download），其他平台回退 fetch。
   不伪造授权；未填写 token 或接口返回错误时明确失败。 */
(function(){
  'use strict';
  const VERSION = '3.144';
  const PCS = 'https://d.pcs.baidu.com/rest/2.0/pcs/file';
  function bridge(){ try{ return (typeof window !== 'undefined' && window.AndroidBridge) ? window.AndroidBridge : null; }catch(_){ return null; } }
  function cfg(){ try{ return (typeof appCfg !== 'undefined' && appCfg) ? appCfg : {}; }catch(_){ return {}; } }
  function $(id){ try{ return document.getElementById(id); }catch(_){ return null; } }
  function normalizeDir(raw){
    let d = String(raw == null ? '' : raw).trim();
    if(!d) d = '/apps/MenuApp';
    if(!d.startsWith('/')) d = '/' + d;
    d = d.replace(/\/+$/, '');
    if(!/^\/[A-Za-z0-9._\-\/\u4e00-\u9fa5]{1,200}$/.test(d) || d.indexOf('..') >= 0 || d.indexOf('\\') >= 0) throw new Error('百度网盘目录不合法（需以 / 开头且不含 ..）');
    return d;
  }
  function safeName(name){
    const s = String(name || '').replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
    if(!s) throw new Error('文件名不能为空');
    return s;
  }
  function remotePath(fileName){
    const c = cfg();
    const dir = normalizeDir(c.baiduRemoteDir);
    return dir + '/' + safeName(fileName);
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
  function parseJsonSafe(s){ try{ return JSON.parse(s || '{}'); }catch(_){ return {}; } }
  async function upload(text, fileName, tokenOverride){
    const c = cfg();
    const token = String(tokenOverride != null ? tokenOverride : (c.baiduAccessToken || '')).trim();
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
    const c = cfg();
    const token = String(tokenOverride != null ? tokenOverride : (c.baiduAccessToken || '')).trim();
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
  function loadUI(){
    const tok = $('baiduToken'); const dir = $('baiduDir'); const info = $('baiduApiInfo'); const row = $('baiduApiState');
    const c = cfg();
    if(tok) tok.value = c.baiduAccessToken || '';
    if(dir) dir.value = c.baiduRemoteDir || '/apps/MenuApp';
    const ready = !!(String(c.baiduAccessToken || '').trim());
    if(row) row.textContent = ready ? 'API 适配器已配置（token 本地保存）' : 'API 适配器可按需配置 access_token';
    if(info) info.textContent = ready ? '已配置百度网盘 API，可上传/恢复完整备份（实际可用性取决于 token 权限）。' : '未配置 access_token：应用不会伪造授权或上传成功；仍可使用下方系统分享保存。';
  }
  function bind(){
    const saveBtn = $('baiduApiSave');
    if(saveBtn) saveBtn.onclick = ()=>{
      const c = cfg();
      try{
        c.baiduAccessToken = String(($('baiduToken') || {}).value || '').trim();
        c.baiduRemoteDir = normalizeDir(($('baiduDir') || {}).value || '/apps/MenuApp');
        if(typeof saveCfg === 'function') saveCfg();
        loadUI();
        if(typeof toast === 'function') toast('百度网盘适配器配置已保存（仅本机）');
      }catch(e){ if(typeof toast === 'function') toast(e.message || String(e)); }
    };
    const upBtn = $('baiduApiBackup');
    if(upBtn) upBtn.onclick = async ()=>{
      const info = $('baiduApiInfo');
      if(typeof makeCloudBackupJson !== 'function') { if(typeof toast === 'function') toast('备份模块未加载'); return; }
      upBtn.disabled = true;
      try{
        if(info) info.textContent = '正在打包并上传到百度网盘…';
        const json = await makeCloudBackupJson();
        const name = (typeof cloudBackupFileName === 'function' ? cloudBackupFileName() : ('菜单完整备份_' + Date.now() + '.json'));
        const res = await upload(json, name);
        if(info) info.textContent = '已上传到百度网盘：' + res.path + ' · ' + res.size + ' 字节';
        if(typeof toast === 'function') toast('百度网盘备份已上传');
        if(typeof log === 'object' && log && typeof log.info === 'function') log.info('百度网盘 API 上传成功: ' + res.path);
      }catch(e){
        if(info) info.textContent = '上传失败：' + (e.message || e);
        if(typeof toast === 'function') toast('百度网盘上传失败：' + (e.message || e));
      }finally{ upBtn.disabled = false; }
    };
    const downBtn = $('baiduApiRestore');
    if(downBtn) downBtn.onclick = async ()=>{
      const info = $('baiduApiInfo');
      downBtn.disabled = true;
      try{
        if(info) info.textContent = '正在从百度网盘下载备份…';
        const name = (typeof cloudBackupFileName === 'function' ? cloudBackupFileName() : 'menu-backup.json');
        const res = await download(name);
        const data = JSON.parse(res.text);
        if(!data || data.type !== 'menu-full-backup') throw new Error('网盘文件不是 MenuApp 完整备份');
        if(typeof verifyBackupIntegrity === 'function') await verifyBackupIntegrity(data);
        if(typeof confirmDanger === 'function'){
          const ok = await confirmDanger('从百度网盘恢复', '将用网盘备份替换当前数据，失败时回滚；建议先导出本机备份。', '确认恢复');
          if(!ok) { if(info) info.textContent = '已取消恢复'; return; }
        }
        if(typeof withLoading === 'function') await withLoading('正在恢复百度网盘备份…', async ()=>{ await applyFullBackup(data); });
        else await applyFullBackup(data);
        if(info) info.textContent = '百度网盘备份已恢复';
      }catch(e){
        if(info) info.textContent = '恢复失败：' + (e.message || e);
        if(typeof toast === 'function') toast('百度网盘恢复失败：' + (e.message || e));
      }finally{ downBtn.disabled = false; }
    };
    loadUI();
  }
  window.MenuCloudAdapters = {
    version: VERSION,
    baidu: { upload: upload, download: download, remotePath: remotePath, normalizeDir: normalizeDir, loadUI: loadUI }
  };
  bind();
  setTimeout(loadUI, 0);
})();