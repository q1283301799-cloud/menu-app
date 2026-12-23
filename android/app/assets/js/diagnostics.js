'use strict';
/* v3.152 拆分自 app-core.js：运行诊断 / 存储用量健康检查 / 崩溃归档读取 / 诊断导出脱敏（加载在 app-core 之前） */
/* =========================================================
   运行诊断 / 存储健康 / 长任务
   ========================================================= */
const PERF = {
  bootMs: 0, longTasks: 0, longTaskTotalMs: 0, maxLongTaskMs: 0,
  errors: 0, lastFps: 0, startedAt: performance.now()
};
try{
  if('PerformanceObserver' in window){
    new PerformanceObserver(list=>{
      list.getEntries().forEach(e=>{
        PERF.longTasks++;
        PERF.longTaskTotalMs += e.duration || 0;
        PERF.maxLongTaskMs = Math.max(PERF.maxLongTaskMs, e.duration || 0);
        if((e.duration || 0) > 1500 && !PERF.autoLowPerf){
          PERF.autoLowPerf = true;
          try{
            if(typeof appCfg !== 'undefined' && appCfg.perfMode === 'auto'){
              document.documentElement.dataset.perf = 'low';
              log.warn('检测到主线程长任务 ' + Math.round(e.duration) + 'ms，已自动切到流畅优先');
            }
          }catch(err){ /* ignore */ }
        }
      });
    }).observe({ entryTypes:['longtask'] });
  }
}catch(e){ /* ignore */ }
function measureFps(duration=600){
  return new Promise(resolve=>{
    let frames=0;
    const start=performance.now();
    function tick(now){
      frames++;
      if(now-start >= duration){
        PERF.lastFps = Math.round(frames * 1000 / (now-start));
        resolve(PERF.lastFps);
      }else{
        requestAnimationFrame(tick);
      }
    }
    requestAnimationFrame(tick);
  });
}
async function checkStorageHealth(showToast){
  const el = $('#storageHealth');
  try{
    let text = '';
    if(navigator.storage && navigator.storage.estimate){
      const est = await navigator.storage.estimate();
      const quota = est.quota || 0;
      const usage = est.usage || 0;
      const pct = quota ? Math.round(usage / quota * 100) : 0;
      text = `存储：已用 ${fmtSize(usage)} / 可用 ${fmtSize(quota)}（${pct}%）`;
      if(quota && usage / quota > 0.85){
        text += ' · 空间紧张，建议先备份并清理';
        if(showToast) toast('存储空间紧张，建议备份后清理');
      }
      if(navigator.storage.persist){
        try{
          let persisted = await navigator.storage.persisted();
          if(!persisted){
            persisted = await navigator.storage.persist();
          }
          text += persisted ? ' · 已持久化' : ' · 未持久化';
        }catch(e){ /* ignore */ }
      }
    }else{
      text = '当前环境不支持存储用量查询';
    }
    if(el) el.textContent = text;
    return text;
  }catch(e){
    if(el) el.textContent = '存储状态读取失败：' + (e.message||e);
    return '';
  }
}
async function renderDiag(){
  try{ renderIdbRecoveryInfo(); }catch(_){ /* ignore */ }
  const el = $('#diagStats');
  if(!el) return;
  try{
    await measureFps(400);
    const mem = performance.memory ? ` · JS堆 ${fmtSize(performance.memory.usedJSHeapSize)}` : '';
    const db = ('indexedDB' in window) ? '可用' : '不可用';
    el.textContent =
      `启动 ${Math.round(PERF.bootMs || performance.now())}ms · 长任务 ${PERF.longTasks} 次` +
      ` · 最长 ${Math.round(PERF.maxLongTaskMs)}ms · 采样FPS ${PERF.lastFps}` +
      ` · 错误 ${PERF.errors} · 保存 ${saveWriteCount} 次/失败 ${saveFailCount}` +
      (saveLastBytes ? ` · 最近保存 ${fmtSize(saveLastBytes)}/${saveLastDurationMs}ms` : '') +
      ` · 日志 ${logs.length} 条 · ${db}${mem}`;
    renderIdbRecoveryInfo();
  }catch(e){
    el.textContent = '诊断收集失败：' + (e.message||e);
  }
}
function redactDiagDeep(v, depth){
  if(depth > 6) return v;
  if(typeof v === 'string'){
    return v.replace(/((?:access_)?token|password|passwd|pwd|secret|authorization)(\s*[=:]\s*)("?)([^\s&"',;]+)/gi, '$1$2$3***')
      .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1***')
      .replace(/\/data\/(user|data|media|storage)\/[^\s"')]+/g, '/data/$1/***')
      .replace(/\/storage\/emulated\/0\/[^\s"')]+/g, '/storage/emulated/0/***');
  }
  if(Array.isArray(v)) return v.map(x=>redactDiagDeep(x, (depth||0)+1));
  if(v && typeof v === 'object'){
    const out = {};
    Object.keys(v).forEach(k=>{ out[k] = redactDiagDeep(v[k], (depth||0)+1); });
    return out;
  }
  return v;
}
function readDiagCrashLog(){
  try{
    if(window.AndroidBridge && AndroidBridge.getDiagnosticCrashLog) return String(AndroidBridge.getDiagnosticCrashLog() || '');
  }catch(e){ /* ignore */ }
  return '';
}
window.__menuRedactDiagnostics = redactDiagDeep;
async function exportDiagnostics(){
  try{
    await renderDiag();
    const data = {
      appVersion: getAppVersionKey(),
      generatedAt: new Date().toISOString(),
      perf: { ...PERF },
      device: {
        ua: navigator.userAgent, cores: navigator.hardwareConcurrency || 0,
        memory: navigator.deviceMemory || 0, online: navigator.onLine,
        screen: `${screen.width}x${screen.height}`, dpr: window.devicePixelRatio || 1
      },
      storage: { writes: saveWriteCount, fails: saveFailCount, lastError: safeLS.lastError || '', lastBytes: saveLastBytes, lastDurationMs: saveLastDurationMs, idbRecovery: (typeof getIdbRecoveryEvent === 'function' ? getIdbRecoveryEvent() : null) },
      idbRecoveryText: (typeof idbRecoveryText === 'function' ? idbRecoveryText() : ''),
      crashLog: readDiagCrashLog(),
      stateCounts: {
        dishes: state.dishes.length, memos: state.memos.length, logs: logs.length,
        books: (state.books||[]).length, music: (state.music||[]).length
      },
      errors: logs.filter(l=>l.level === 'error').slice(-20),
      recentLogs: logs.slice(-80)
    };
    const safeData = redactDiagDeep(data, 0);
    const res = await writeFileSmart('菜单诊断_' + TimeUtil.nowFull() + '.json', JSON.stringify(safeData, null, 2), null, 'download');
    if(!res.ok) throw new Error('导出失败');
    toast('诊断信息已导出');
  }catch(e){
    toast('诊断导出失败：' + (e.message||e));
    log.error('诊断导出失败: ' + (e.message||e));
  }
}
const _diagRefreshBtn = document.getElementById('diagRefresh'); if(_diagRefreshBtn) _diagRefreshBtn.onclick = ()=>renderDiag();
const _diagExportBtn = document.getElementById('diagExport'); if(_diagExportBtn) _diagExportBtn.onclick = ()=>exportDiagnostics();
