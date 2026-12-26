'use strict';
/* v3.167 备份恢复演练 + 存储健康趋势报告（只读校验，不改动当前数据）
   依赖：backup-domain.js 的 buildFullBackupData / verifyBackupIntegrity / sha256Hex 等；
   media-extras.js 的 scanOrphans / scanMissing / findDuplicates / listTrash。 */
(function(){
  'use strict';
  const DRILL_LIMIT = 20;
  const HEALTH_LIMIT = 60;
  const DRILL_INTERVAL_MS = 7 * 86400000;
  const HEALTH_INTERVAL_MS = 86400000;
  function cfg(){ return typeof appCfg === 'object' && appCfg ? appCfg : (window.appCfg = window.appCfg || {}); }
  function persist(){ try{ if(typeof saveCfg === 'function') saveCfg(); }catch(_e){ /* ignore */ } }
  function tr(key, vars){
    let s = key;
    try{ if(typeof window.i18nText === 'function') s = window.i18nText(key); }catch(_e){ /* ignore */ }
    if(vars) s = s.replace(/\{(\w+)\}/g, (m, k)=> vars[k] == null ? '' : String(vars[k]));
    return s;
  }
  function fmtTime(t){ try{ return new Date(Number(t) || 0).toLocaleString('zh-CN', { hour12:false }); }catch(_e){ return String(t || ''); } }
  function fmtBytes(n){
    const v = Math.max(0, Number(n) || 0);
    if(typeof fmtSize === 'function') return fmtSize(v);
    if(v < 1024) return v + ' B';
    if(v < 1048576) return (v / 1024).toFixed(1) + ' KB';
    if(v < 1073741824) return (v / 1048576).toFixed(1) + ' MB';
    return (v / 1073741824).toFixed(2) + ' GB';
  }
  function cloneJson(v){ return JSON.parse(JSON.stringify(v)); }
  function dateKey(t){
    const d = new Date(Number(t) || Date.now()), p = n=>String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  /* ---------------- 备份恢复演练 ---------------- */
  const DRILL_COUNT_KEYS = ['dishes', 'diary', 'wallImages', 'memos', 'books', 'music', 'reminders', 'expenses', 'banquets', 'drinks', 'drinkLog', 'drafts', 'mediaTrash', 'pantry', 'pantryLog', 'cookHistory', 'leftoverLog', 'dietEvents'];
  function drillCounts(data){
    const out = {};
    DRILL_COUNT_KEYS.forEach(k=>{
      const v = data ? data[k] : undefined;
      if(Array.isArray(v)) out[k] = v.length;
      else if(v && typeof v === 'object' && Array.isArray(v.records)) out[k] = v.records.length;
      else if(v && typeof v === 'object') out[k] = Object.keys(v).length;
      else out[k] = 0;
    });
    return out;
  }
  async function buildSampledFullBackup(){
    const data = await buildFullBackupData({ migration:true });
    delete data.migration;
    data.scope = 'state+books+music+sampled-media';
    const mediaFiles = [];
    const manifest = [];
    const seen = new Set();
    const refs = (typeof backupMediaRefs === 'function') ? backupMediaRefs() : [];
    for(const ref of refs){
      if(mediaFiles.length >= 3) break;
      const url = ref && ref.url;
      const name = ref && (ref.name || (typeof backupPhotoName === 'function' ? backupPhotoName(url) : ''));
      if(!url || !name) continue;
      const dedupeKey = (ref.folder || '') + '/' + name;
      if(seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      try{
        const res = await fetch(url, { cache:'force-cache' });
        if(!res.ok) continue;
        const buf = await res.arrayBuffer();
        if(buf.byteLength <= 0 || buf.byteLength > 512 * 1024) continue;
        const mime = res.headers.get('content-type') || (/\.png$/i.test(name) ? 'image/png' : /\.mp4$/i.test(name) ? 'video/mp4' : 'image/jpeg');
        const type = mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : mime === 'application/pdf' ? 'document' : 'image';
        const relativePath = (ref.originalFolder || (type === 'image' ? '图片' : type === 'video' ? '视频' : '文档')) + '/' + name;
        const sha = await sha256BytesHex(buf);
        const entry = { name, mime, type, relativePath, module:ref.module || 'drill', recordId:ref.recordId || '', data:arrayBufferToBase64(buf) };
        if(ref.folder) entry.folder = ref.folder;
        mediaFiles.push(entry);
        const mf = { fileId:backupStableId([entry.module, entry.recordId, relativePath].join('|')), originalName:name, fileType:type, mimeType:mime, module:entry.module, recordId:entry.recordId, originalFolder:ref.originalFolder || '', relativePath, fileSize:buf.byteLength, sha256:sha, encryptedObject:'', modifiedAt:new Date().toISOString(), encryptionVersion:'none', backupVersion:data.manifest && data.manifest.backupVersion || '', status:'included' };
        if(ref.folder) mf.folder = ref.folder;
        manifest.push(mf);
      }catch(_e){ /* 跳过不可读取的媒体样本 */ }
    }
    const totalBytes = mediaFiles.reduce((n,m)=> n + Math.floor(String(m.data || '').length * 0.75), 0);
    const summary = { totalRefs:refs.length, included:mediaFiles.length, skipped:Math.max(0, refs.length - mediaFiles.length), bytes:totalBytes, skippedReasons:[], byType:{} };
    mediaFiles.forEach(m=>{ summary.byType[m.type] = (summary.byType[m.type] || 0) + 1; });
    data.mediaFiles = mediaFiles;
    data.photoFiles = mediaFiles.filter(m=>m.type === 'image');
    data.mediaSummary = summary;
    data.photoSummary = summary;
    data.manifest = { schemaVersion:1, backupVersion:data.manifest && data.manifest.backupVersion || '', createdAt:data.createdAt || new Date().toISOString(), files:manifest, summary:{ totalRefs:summary.totalRefs, included:summary.included, skipped:summary.skipped, bytes:summary.bytes, byType:summary.byType } };
    delete data.checksum;
    data.checksum = await sha256Hex(JSON.stringify(data));
    return data;
  }
  async function runBackupDrill(opts){
    opts = opts || {};
    const started = Date.now();
    const report = { at:started, date:dateKey(started), durationMs:0, ok:false, mode:'readonly-sample', auto:!!opts.auto, errors:[], checksumOk:false, mediaManifestOk:false, tamperDetected:'skipped', entries:{ total:0, compared:0, mismatches:[] }, media:{ sampled:0, bytes:0, checked:0, sha256Verified:0 }, counts:{} };
    try{
      if(typeof buildFullBackupData !== 'function' || typeof verifyBackupIntegrity !== 'function') throw new Error('备份模块尚未加载');
      const baselineData = await buildFullBackupData({ migration:true });
      const baselineCounts = drillCounts(baselineData);
      const sample = await buildSampledFullBackup();
      const roundtrip = JSON.parse(JSON.stringify(sample));
      report.checksumOk = await verifyBackupIntegrity(roundtrip);
      const counts = drillCounts(roundtrip);
      report.counts = counts;
      for(const key of DRILL_COUNT_KEYS){
        report.entries.compared++;
        report.entries.total += Number(counts[key]) || 0;
        if(counts[key] !== baselineCounts[key]) report.entries.mismatches.push(key + ': ' + baselineCounts[key] + '→' + counts[key]);
      }
      if(report.entries.mismatches.length) throw new Error('演练条目数量不一致：' + report.entries.mismatches.join(', '));
      const manifestFiles = Array.isArray(roundtrip.manifest && roundtrip.manifest.files) ? roundtrip.manifest.files : [];
      const media = Array.isArray(roundtrip.mediaFiles) ? roundtrip.mediaFiles : [];
      if(manifestFiles.length !== media.length) throw new Error('演练媒体清单与媒体数量不一致');
      report.media.sampled = media.length;
      report.media.bytes = media.reduce((n,m)=> n + Math.floor(String(m.data || '').length * 0.75), 0);
      for(const m of media){
        const actual = await sha256BytesHex(base64ToArrayBuffer(m.data));
        const entry = manifestFiles.find(f=>f.relativePath === m.relativePath);
        if(!entry || String(entry.sha256).toLowerCase() !== actual) throw new Error('演练媒体 SHA-256 不一致：' + m.name);
        report.media.checked++;
        report.media.sha256Verified++;
      }
      report.mediaManifestOk = true;
      if(media.length){
        const tampered = cloneJson(roundtrip);
        const m = tampered.mediaFiles[0];
        const raw = base64ToArrayBuffer(m.data);
        const bytes = new Uint8Array(raw); bytes[0] = bytes[0] ^ 0xff;
        m.data = arrayBufferToBase64(bytes.buffer);
        delete tampered.checksum;
        tampered.checksum = await sha256Hex(JSON.stringify(tampered));
        let rejected = false;
        try{ await verifyBackupIntegrity(tampered); }catch(_e){ rejected = true; }
        report.tamperDetected = rejected ? 'yes' : 'no';
        if(rejected) report.tamperDetected = 'yes'; // 诊断：签名/哈希校验拒绝被篡改的媒体
      }
      report.ok = true;
    }catch(e){
      report.errors.push(String(e && e.message || e));
    }
    report.durationMs = Date.now() - started;
    const hist = Array.isArray(cfg().backupDrillHistory) ? cfg().backupDrillHistory.slice(-(DRILL_LIMIT - 1)) : [];
    hist.push(report);
    cfg().backupDrillHistory = hist.slice(-DRILL_LIMIT);
    persist();
    renderDrillUI();
    if(!opts.silent){
      if(typeof toast === 'function') toast(report.ok ? tr('恢复演练通过：{entries} 条 / {media} 个媒体样本', { entries:report.entries.total, media:report.media.checked }) : tr('恢复演练失败：{msg}', { msg:(report.errors[0] || tr('未知错误')) }));
    }
    return report;
  }
  function renderDrillUI(){
    const list = Array.isArray(cfg().backupDrillHistory) ? cfg().backupDrillHistory : [];
    const info = document.getElementById('backupDrillInfo');
    const histEl = document.getElementById('backupDrillHistory');
    const last = list[list.length - 1];
    if(info){
      if(last){
        const tail = (last.ok ? tr(' · 核对 {entries} 条数据 / {media} 个媒体样本（SHA-256 全部一致）', { entries:last.entries.total, media:last.media.checked }) : '')
          + (last.tamperDetected === 'yes' ? tr(' · 篡改检测正常') : '')
          + (last.errors && last.errors.length ? tr(' · 错误：{msg}', { msg:last.errors.join('；') }) : '');
        info.textContent = (last.ok
          ? tr('最近演练通过 · {time} · 用时 {ms} ms', { time:fmtTime(last.at), ms:last.durationMs })
          : tr('最近演练失败 · {time} · 用时 {ms} ms', { time:fmtTime(last.at), ms:last.durationMs })) + tail;
      }else{
        info.textContent = tr('尚未执行恢复演练：将采样导出并校验校验和、条目数量、媒体清单与 SHA-256，不会改动当前数据。');
      }
    }
    if(histEl){
      if(!list.length){ histEl.textContent = tr('演练历史：暂无记录'); }
      else{
        const okCount = list.filter(x=>x.ok).length;
        histEl.textContent = tr('演练历史：共 {total} 次，成功 {ok} 次，失败 {fail} 次 · 最近：{time}（只读采样，不改当前数据）', { total:list.length, ok:okCount, fail:list.length - okCount, time:fmtTime(last.at) });
      }
    }
  }
  function exportDrillReport(){
    const list = Array.isArray(cfg().backupDrillHistory) ? cfg().backupDrillHistory : [];
    const report = { format:'menu-backup-drill-report', version:1, generatedAt:new Date().toISOString(), appVersion: (typeof APP_VERSION_FALLBACK !== 'undefined' ? APP_VERSION_FALLBACK : ''), latest:list[list.length - 1] || null, history:list };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type:'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = tr('备份恢复演练报告_') + dateKey(Date.now()) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>{ try{ URL.revokeObjectURL(a.href); }catch(_e){ /* ignore */ } }, 2000);
    if(typeof toast === 'function') toast(tr('演练报告已导出'));
    return report;
  }

  /* ---------------- 存储健康趋势 ---------------- */
  function currentOverview(){
    let data = window.__storageOverviewData;
    if(!data && typeof buildStorageOverviewData === 'function'){
      try{ data = buildStorageOverviewData({}, state, {}); }catch(_e){ data = null; }
    }
    const cats = data && Array.isArray(data.categories) ? data.categories : [];
    let usedBytes = 0, files = 0;
    cats.forEach(c=>{ usedBytes += Number(c.bytes) || 0; files += Number(c.files) || 0; });
    return { usedBytes, files, freeBytes:Number(data && data.free) || 0, totalBytes:Number(data && data.total) || 0, categories:(data && data.categories) || [] };
  }
  function healthScore(s){
    let score = 100;
    if(s.orphans.count > 0) score -= 10;
    if(s.missing.count > 0) score -= 20;
    if(s.duplicates.groups > 0) score -= 10;
    if(s.trash.bytes > 0 && s.usedBytes > 0 && s.trash.bytes / s.usedBytes > 0.1) score -= 10;
    return Math.max(0, Math.min(100, score));
  }
  async function collectHealthSample(){
    const ov = currentOverview();
    const me = window.MenuMediaExtras;
    const safe = async fn=>{ try{ return await fn(); }catch(_e){ return null; } };
    const [orphR, missR, dupR] = await Promise.all([
      me && typeof me.scanOrphans === 'function' ? safe(()=>me.scanOrphans()) : null,
      me && typeof me.scanMissing === 'function' ? safe(()=>me.scanMissing()) : null,
      me && typeof me.findDuplicates === 'function' ? safe(()=>me.findDuplicates()) : null
    ]);
    let trash = [];
    try{ trash = me && typeof me.listTrash === 'function' ? (me.listTrash() || []) : []; }catch(_e){ trash = []; }
    const orphanFiles = orphR && Array.isArray(orphR.files) ? orphR.files : [];
    const missingList = missR && Array.isArray(missR.missing) ? missR.missing : [];
    const dupGroups = Array.isArray(dupR) ? dupR : [];
    const sample = {
      at: Date.now(),
      date: dateKey(Date.now()),
      usedBytes: ov.usedBytes,
      files: ov.files,
      freeBytes: ov.freeBytes,
      totalBytes: ov.totalBytes,
      orphans: { count:orphanFiles.length, bytes:Number(orphR && orphR.totalBytes) || 0, supported:!!(orphR && orphR.supported) },
      missing: { count:missingList.length, supported:!!(missR && missR.supported) },
      duplicates: { groups:dupGroups.length, bytes:dupGroups.reduce((n,g)=> n + (Number(g.size) || 0) * Math.max(0, (g.items ? g.items.length : 1) - 1), 0) },
      trash: { count:trash.length, bytes:trash.reduce((n,t)=> n + (Number(t && t.size) || 0), 0) },
      categories: ov.categories.map(c=>({ key:String(c.key || ''), files:Number(c.files) || 0, bytes:Number(c.bytes) || 0 }))
    };
    sample.score = healthScore(sample);
    return sample;
  }
  async function captureStorageHealth(opts){
    opts = opts || {};
    const sample = await collectHealthSample();
    const hist = Array.isArray(cfg().storageHealthHistory) ? cfg().storageHealthHistory.slice() : [];
    const today = sample.date;
    const idx = hist.findIndex(x=>x && x.date === today);
    if(idx >= 0) hist[idx] = Object.assign({}, sample, { replaced:true });
    else hist.push(sample);
    cfg().storageHealthHistory = hist.slice(-HEALTH_LIMIT);
    persist();
    renderStorageHealth();
    if(!opts.silent && typeof toast === 'function') toast(tr('存储健康已记录：健康分 {score} · 孤立 {orphans} · 缺失 {missing} · 重复组 {dups}', { score:sample.score, orphans:sample.orphans.count, missing:sample.missing.count, dups:sample.duplicates.groups }));
    return sample;
  }
  function renderStorageHealth(){
    const hist = Array.isArray(cfg().storageHealthHistory) ? cfg().storageHealthHistory : [];
    const sum = document.getElementById('storageHealthSummary');
    const trend = document.getElementById('storageHealthTrend');
    if(!hist.length){
      if(sum) sum.textContent = tr('暂无存储健康趋势记录');
      if(trend) trend.textContent = '';
      return;
    }
    const last = hist[hist.length - 1];
    const prev = hist.length > 1 ? hist[hist.length - 2] : null;
    const delta = (a, b)=> (prev ? (Number(a) - Number(b)) : 0);
    const sign = n => (n > 0 ? '+' : '') + n;
    if(sum){
      let text = tr('最近体检 {time} · 健康分 {score} / 100 · 已用 {used}（{files} 个文件） · 孤立 {orphans} 个（{orphanBytes}） · 缺失 {missing} 个 · 重复 {dups} 组（约 {dupBytes}） · 回收站 {trash} 项（{trashBytes}）', {
        time:fmtTime(last.at), score:last.score, used:fmtBytes(last.usedBytes), files:last.files,
        orphans:last.orphans.count, orphanBytes:fmtBytes(last.orphans.bytes), missing:last.missing.count,
        dups:last.duplicates.groups, dupBytes:fmtBytes(last.duplicates.bytes), trash:last.trash.count, trashBytes:fmtBytes(last.trash.bytes)
      });
      if(prev) text += tr(' · 较上次：空间 {dUsed} B / 孤立 {dOrphan} / 缺失 {dMiss} / 回收站 {dTrash}', { dUsed:sign(delta(last.usedBytes, prev.usedBytes)), dOrphan:sign(delta(last.orphans.count, prev.orphans.count)), dMiss:sign(delta(last.missing.count, prev.missing.count)), dTrash:sign(delta(last.trash.count, prev.trash.count)) });
      sum.textContent = text;
    }
    if(trend){
      const recent = hist.slice(-14);
      const maxUsed = Math.max(1, ...recent.map(x=>Number(x.usedBytes) || 0));
      const blocks = '▁▂▃▄▅▆▇█';
      const spark = recent.map(x=>{ const r = (Number(x.usedBytes) || 0) / maxUsed; return blocks[Math.min(blocks.length - 1, Math.floor(r * blocks.length))]; }).join('');
      const rowKey = '{date} · 健康 {score} · 空间 {used} · 孤立 {orphans} / 缺失 {missing} / 重复 {dups} 组 / 回收站 {trash} 项';
      const rows = recent.slice(-6).reverse().map(x=> tr(rowKey, { date:x.date, score:x.score, used:fmtBytes(x.usedBytes), orphans:x.orphans.count, missing:x.missing.count, dups:x.duplicates.groups, trash:x.trash.count })).join('\n');
      trend.textContent = tr('空间趋势（近 {n} 条）：{spark}', { n:recent.length, spark }) + '\n' + rows;
      trend.style.whiteSpace = 'pre-wrap';
    }
  }
  function exportStorageHealthReport(){
    const hist = Array.isArray(cfg().storageHealthHistory) ? cfg().storageHealthHistory : [];
    const report = { format:'menu-storage-health-trend', version:1, generatedAt:new Date().toISOString(), appVersion:(typeof APP_VERSION_FALLBACK !== 'undefined' ? APP_VERSION_FALLBACK : ''), latest:hist[hist.length - 1] || null, history:hist };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type:'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = tr('存储健康趋势报告_') + dateKey(Date.now()) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>{ try{ URL.revokeObjectURL(a.href); }catch(_e){ /* ignore */ } }, 2000);
    if(typeof toast === 'function') toast(tr('存储健康趋势报告已导出'));
    return report;
  }
  function clearStorageHealth(){
    cfg().storageHealthHistory = [];
    persist();
    renderStorageHealth();
    if(typeof toast === 'function') toast(tr('存储健康趋势已清空'));
  }

  function bindUI(){
    const drillRun = document.getElementById('backupDrillRun');
    if(drillRun) drillRun.onclick = async ()=>{
      drillRun.disabled = true;
      try{ await runBackupDrill(); }catch(_e){ /* handled */ } finally { drillRun.disabled = false; }
    };
    const drillExport = document.getElementById('backupDrillExport');
    if(drillExport) drillExport.onclick = exportDrillReport;
    const healthRun = document.getElementById('storageHealthRun');
    if(healthRun) healthRun.onclick = async ()=>{
      healthRun.disabled = true;
      try{ await captureStorageHealth(); }catch(e){ if(typeof toast === 'function') toast(tr('存储体检失败：{msg}', { msg:(e.message || e) })); } finally { healthRun.disabled = false; }
    };
    const healthExport = document.getElementById('storageHealthExport');
    if(healthExport) healthExport.onclick = exportStorageHealthReport;
    const healthClear = document.getElementById('storageHealthClear');
    if(healthClear) healthClear.onclick = async ()=>{
      if(typeof confirmDanger === 'function'){
        const ok = await confirmDanger('清空趋势记录', '将清空本地保存的存储健康趋势记录（不影响文件与数据），确定继续？', '清空');
        if(!ok) return;
      }
      clearStorageHealth();
    };
    renderDrillUI();
    renderStorageHealth();
  }
  function autoSchedule(){
    setTimeout(async ()=>{
      try{
        const drill = Array.isArray(cfg().backupDrillHistory) ? cfg().backupDrillHistory.slice(-1)[0] : null;
        if(!drill || Date.now() - Number(drill.at || 0) > DRILL_INTERVAL_MS) await runBackupDrill({ auto:true, silent:true });
      }catch(_e){ /* ignore */ }
    }, 20000);
    setTimeout(async ()=>{
      try{
        const h = Array.isArray(cfg().storageHealthHistory) ? cfg().storageHealthHistory.slice(-1)[0] : null;
        if(!h || Date.now() - Number(h.at || 0) > HEALTH_INTERVAL_MS) await captureStorageHealth({ silent:true });
      }catch(_e){ /* ignore */ }
    }, 28000);
  }
  window.MenuDataHealth = {
    version: '3.167',
    runBackupDrill, renderDrillUI, exportDrillReport,
    collectHealthSample, captureStorageHealth, renderStorageHealth, exportStorageHealthReport, clearStorageHealth,
    _buildSampledFullBackup: buildSampledFullBackup, _drillCounts: drillCounts, _healthScore: healthScore
  };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ()=>{ bindUI(); autoSchedule(); }, { once:true });
  else { bindUI(); autoSchedule(); }
})();