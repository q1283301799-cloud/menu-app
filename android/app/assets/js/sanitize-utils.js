'use strict';
/* Menu App v3.154 统一净化工具：文件名、目录、HTML 转义、截断、控制字符（纯函数） */
(function(){
  const MAX_FILE_BASE = 80;
  function stripControl(input){
    return String(input == null ? '' : input).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  }
  function truncate(input, maxLen){
    const s = stripControl(input);
    const n = Math.max(1, Math.floor(Number(maxLen) || 120));
    return s.length > n ? s.slice(0, n) : s;
  }
  function normalizeNewlines(input){
    return stripControl(input).replace(/\r\n?/g, '\n');
  }
  function safeFileName(name, fallback){
    let s = stripControl(name == null ? '' : name).trim();
    s = s.replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_');
    s = s.replace(/^\.+/, '').replace(/[. ]+$/g, '');
    if(!s) s = String(fallback || 'file');
    if(s.length > MAX_FILE_BASE){
      const dot = s.lastIndexOf('.');
      const ext = dot > 0 ? s.slice(dot) : '';
      s = s.slice(0, Math.max(1, MAX_FILE_BASE - ext.length)) + ext;
    }
    return s || 'file';
  }
  function safeDirName(name, fallback){
    const s = safeFileName(name, fallback || 'folder').replace(/\./g, '_');
    return s === '.' || s === '..' ? String(fallback || 'folder') : s;
  }
  function safeRelativePath(rel, fallback){
    const parts = normalizeNewlines(rel).replace(/\\/g, '/').split('/').map(x=>x.trim()).filter(Boolean);
    if(!parts.length) return String(fallback || '');
    if(parts.some(x=>x === '..' || x === '.')) return String(fallback || '');
    return parts.map(x=>safeDirName(x)).join('/');
  }
  function escapeHtml(input){
    return String(input == null ? '' : input).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function normalizeSearchText(input){
    return stripControl(input).toLowerCase().replace(/\s+/g, ' ').trim();
  }
  window.MenuSanitize = {
    MAX_FILE_BASE: MAX_FILE_BASE,
    stripControl: stripControl,
    truncate: truncate,
    normalizeNewlines: normalizeNewlines,
    safeFileName: safeFileName,
    safeDirName: safeDirName,
    safeRelativePath: safeRelativePath,
    escapeHtml: escapeHtml,
    normalizeSearchText: normalizeSearchText
  };
})();
