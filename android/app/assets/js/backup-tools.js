/* Menu App v3.146 — BackupTools
   从 app-core.js 拆出的纯逻辑备份工具：远端保留策略、恢复预览/差异摘要、定时自动备份策略、远端快照校验标签。
   不直接读写 DOM/网络，便于单测与 app-core 复用。 */
(function(){
  'use strict';
  const VERSION = '3.160';
  const REMOTE_KEEP_OPTIONS = [3, 5, 10];
  const AUTO_INTERVAL_OPTIONS = [15, 30, 60, 240];

  function remoteKeep(cfg){
    const v = Math.floor(Number(cfg && cfg.remoteBackupKeep));
    return REMOTE_KEEP_OPTIONS.indexOf(v) >= 0 ? v : 3;
  }

  function autoBackupPolicy(cfg, nowMs){
    cfg = cfg || {};
    const intervalMin = Math.max(1, Number(cfg.autoIntervalMin) || 30);
    const target = cfg.autoTarget === 'webdav' ? 'webdav' : 'local';
    const last = Number(cfg.lastAutoAt) || 0;
    const now = Number(nowMs) || Date.now();
    return {
      enabled: !!cfg.auto,
      intervalMin,
      target,
      lastAutoAt: last,
      due: !!cfg.auto && (now - last >= intervalMin * 60000)
    };
  }


  const RETRY_DELAYS_MS = [30000, 120000, 480000];
  function nextRetryDelay(attempt){
    const n = Math.max(1, Math.floor(Number(attempt) || 1));
    return RETRY_DELAYS_MS[Math.min(n - 1, RETRY_DELAYS_MS.length - 1)];
  }
  function appendAttemptLog(log, entry, max){
    const list = Array.isArray(log) ? log.slice() : [];
    list.push(entry || {});
    const cap = Math.max(1, Math.floor(Number(max) || 20));
    return list.slice(-cap);
  }
  function latestAttempt(log, okOnly){
    const list = Array.isArray(log) ? log : [];
    for(let i=list.length-1;i>=0;i--){
      if(!okOnly || list[i].ok) return list[i];
    }
    return null;
  }

  function countMedia(data){
    if(Array.isArray(data.mediaFiles)) return data.mediaFiles.length;
    if(Array.isArray(data.photoFiles)) return data.photoFiles.length;
    return 0;
  }

  function buildBackupPreview(data, current){
    current = current || {};
    data = data || {};
    const cur = {
      dishes: (current.dishes || []).length,
      diary: (current.diary || []).length,
      wall: (current.wallImages || []).length,
      books: (current.books || []).length,
      music: (current.music || []).length,
      memos: (current.memos || []).length,
      drinks: (current.drinks || []).length,
      drinkLog: (current.drinkLog || []).length
    };
    const bak = {
      dishes: (data.dishes || []).length,
      diary: (data.diary || []).length,
      wall: (data.wallImages || []).length,
      books: (data.books || []).length,
      music: (data.music || []).length,
      memos: (data.memos || []).length,
      drinks: (data.drinks || []).length,
      drinkLog: (data.drinkLog || []).length,
      media: countMedia(data),
      booksContent: (data.booksContent || []).length,
      musicContent: (data.musicContent || []).length
    };
    const delta = {};
    Object.keys(cur).forEach(k => { delta[k] = bak[k] - cur[k]; });
    return {
      current: cur,
      backup: bak,
      delta,
      checksum: data.checksum ? String(data.checksum) : '',
      hasChecksum: !!data.checksum,
      createdAt: data.createdAt || '',
      appVersion: (data.manifest && data.manifest.appVersion) || '',
      backupVersion: (data.manifest && data.manifest.backupVersion) || ''
    };
  }

  function signed(n){ return n > 0 ? '+' + n : String(n); }

  function previewText(p){
    if(!p || !p.current || !p.backup) return '备份内容无法预览';
    const lines = [];
    lines.push('完整性：' + (p.hasChecksum ? '校验和存在，恢复前将验证 SHA-256' : '无校验和（旧版备份兼容，无法校验完整性）'));
    if(p.createdAt) lines.push('备份时间：' + p.createdAt);
    if(p.appVersion || p.backupVersion) lines.push('备份版本：' + [p.appVersion, p.backupVersion].filter(Boolean).join(' / '));
    lines.push('菜品：备份 ' + p.backup.dishes + ' 道（当前 ' + p.current.dishes + '，' + signed(p.delta.dishes) + '）');
    lines.push('日记：备份 ' + p.backup.diary + ' 篇（当前 ' + p.current.diary + '，' + signed(p.delta.diary) + '）');
    lines.push('成果墙：备份 ' + p.backup.wall + ' 个（当前 ' + p.current.wall + '，' + signed(p.delta.wall) + '）');
    lines.push('书库：备份 ' + p.backup.books + ' 本，正文 ' + p.backup.booksContent + ' 份（当前 ' + p.current.books + ' 本）');
    lines.push('音乐：备份 ' + p.backup.music + ' 首，数据 ' + p.backup.musicContent + ' 份（当前 ' + p.current.music + ' 首）');
    lines.push('本地媒体：' + p.backup.media + ' 个文件将被恢复');
    lines.push('备忘：备份 ' + p.backup.memos + ' 条（当前 ' + p.current.memos + '，' + signed(p.delta.memos) + '）');
    lines.push('饮品库：备份 ' + p.backup.drinks + ' 款（当前 ' + p.current.drinks + '，' + signed(p.delta.drinks) + '）');
    lines.push('饮用记录：备份 ' + p.backup.drinkLog + ' 条（当前 ' + p.current.drinkLog + '，' + signed(p.delta.drinkLog) + '）');
    lines.push('恢复会覆盖当前同名字段；失败时回滚内存状态与已写入的书籍/音乐/媒体事务。');
    return lines.join('\n');
  }

  function remoteChecksumLabel(verified, name){
    return verified && verified === name ? '校验：已验证' : '校验：恢复时验证';
  }

  window.MenuBackupTools = {
    version: VERSION,
    REMOTE_KEEP_OPTIONS: REMOTE_KEEP_OPTIONS,
    AUTO_INTERVAL_OPTIONS: AUTO_INTERVAL_OPTIONS,
    remoteKeep: remoteKeep,
    autoBackupPolicy: autoBackupPolicy,
    buildBackupPreview: buildBackupPreview,
    previewText: previewText,
    remoteChecksumLabel: remoteChecksumLabel,
    RETRY_DELAYS_MS: RETRY_DELAYS_MS,
    nextRetryDelay: nextRetryDelay,
    appendAttemptLog: appendAttemptLog,
    latestAttempt: latestAttempt
  };
})();