/* v3.152 数据迁移打包 / 恢复导入域（从 backup-domain.js 拆出） */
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
    if(typeof reportMenuError === 'function') reportMenuError('migration', e);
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

