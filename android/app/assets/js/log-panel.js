/* v3.180 拆分自 app-core.js：日志渲染与导出 */
/* =========================================================
   日志渲染与操作
   ========================================================= */
function logT(key){ try{ return (typeof i18nText === 'function') ? i18nText(key) : key; }catch(_e){ return key; } }
function logMetaHtml(l){
  const x = l.extra || {};
  const tags = [];
  if(x.scope) tags.push(`<span class="log-tag"><b>${esc(logT('作用域'))}</b> ${esc(x.scope)}</span>`);
  if(x.source) tags.push(`<span class="log-tag"><b>${esc(logT('来源'))}</b> ${esc(x.source)}</span>`);
  if(x.page) tags.push(`<span class="log-tag"><b>${esc(logT('页面'))}</b> ${esc(x.page)}</span>`);
  if(x.action) tags.push(`<span class="log-tag"><b>${esc(logT('操作'))}</b> ${esc(x.action)}</span>`);
  if(Number(x.repeat) > 1) tags.push(`<span class="log-tag"><b>${esc(logT('次数'))}</b> ×${esc(String(x.repeat))}</span>`);
  return tags.length ? `<div class="log-meta">${tags.join('')}</div>` : '';
}
function logDetailHtml(l){
  const x = l.extra || {};
  const meta = [];
  if(x.name) meta.push(esc(x.name));
  if(x.category) meta.push(esc(x.category + '/' + (x.severity || 'error')));
  if(x.fingerprint) meta.push(esc(x.fingerprint));
  if(x.code) meta.push('code=' + esc(x.code));
  if(x.appVersion) meta.push('v' + esc(x.appVersion));
  if(x.hash) meta.push(esc(x.hash));
  if(x.at) meta.push(esc(x.at));
  const head = meta.length ? `<div class="log-detail-meta">${meta.join(' · ')}</div>` : '';
  const stack = x.stack ? `<div class="log-stack">${esc(x.stack)}</div>` : '';
  let causes = '';
  if(Array.isArray(x.causes) && x.causes.length){
    causes = `<div class="log-stack">${x.causes.map(c=>`<div>cause[${esc(c.at || '')}] ${esc(c.name || 'Error')}: ${esc(c.message || '')}${c.code ? ' (code=' + esc(c.code) + ')' : ''}</div>`).join('')}</div>`;
  }
  let ctxs = '';
  const ctxPairs = Object.keys(x).filter(k=>k.indexOf('ctx_') === 0).slice(0, 12);
  if(ctxPairs.length) ctxs = `<div class="log-detail-meta">${ctxPairs.map(k=>esc(k.slice(4)) + '=' + esc(x[k])).join(' · ')}</div>`;
  let crumbs = '';
  if(Array.isArray(x.breadcrumbs) && x.breadcrumbs.length){
    crumbs = `<div class="log-stack">${x.breadcrumbs.slice(-6).map(b=>`<div>${esc(b.type || 'event')} · ${esc(new Date(b.t || Date.now()).toISOString())} · ${esc(b.page || '-')} · ${esc(b.action || '-')} · ${esc(b.detail || '')}</div>`).join('')}</div>`;
  }
  if(!head && !stack && !causes && !ctxs && !crumbs) return '';
  return `<details class="log-details"><summary>${esc(logT('查看详情'))}</summary>${head}${stack}${causes}${ctxs}${crumbs}</details>`;
}
function renderLogs(){
  const box = $('#logBox');
  if(!box) return;
  const filtered = logs.filter(l=>{
    if(l.level === 'debug' && !appCfg.debugLog) return false;
    return true;
  });
  if(!filtered.length){ box.innerHTML = '暂无日志'; $('#logCount').textContent = '0 条'; renderErrorHistory(); return; }
  $('#logCount').textContent = filtered.length + ' 条';
  box.innerHTML = filtered.slice().reverse().map(l=>`
    <div class="log-line">
      <span class="log-time">${esc(l.t)}</span>
      <span class="log-type ${esc(l.level)}">${esc((l.level||'').toUpperCase())}</span>
      <span class="log-msg">${esc(l.msg)}</span>
      ${logMetaHtml(l)}
      ${l.extra && l.extra.stack ? `<div class="log-stack">${esc(l.extra.stack)}</div>` : ''}
    </div>`).join('');
  renderErrorHistory();
}
function renderErrorHistory(){
  const box = $('#errorHistoryBox');
  const info = $('#errorHistoryInfo');
  if(!box) return;
  if(info) info.textContent = '错误历史：' + errorHistory.length + ' / ' + ERROR_HISTORY_MAX + '（独立保存）';
  if(!errorHistory.length){
    box.innerHTML = '暂无错误';
    return;
  }
  let groupHead = '';
  try{
    if(window.MenuErrorReport){
      const sum = MenuErrorReport.summarize(errorHistory);
      const catText = Object.keys(sum.byCategory || {}).map(k=>k + ':' + sum.byCategory[k]).join(' · ') || '-';
      groupHead = `<div class="log-group-summary">${esc(`分组 ${sum.groups} · 发生 ${sum.occurrences} 次 · 最近24h ${sum.last24h} 条 · ${catText}`)}</div>`;
    }
  }catch(_e){ groupHead = ''; }
  box.innerHTML = groupHead + errorHistory.slice().reverse().map(l=>`
    <div class="log-line log-error-item">
      <span class="log-time">${esc(l.t)}</span>
      <span class="log-type error">ERROR</span>
      <span class="log-msg">${esc(l.msg)}</span>
      ${logMetaHtml(l)}
      ${logDetailHtml(l)}
    </div>`).join('');
}
$('#logRefresh').onclick = renderLogs;
$('#logClear').onclick = async ()=>{
  const ok = await confirmDanger('清空日志', '会清空所有已记录的日志，确定继续？', '清空');
  if(!ok) return;
  logs = [];
  errorHistory = [];
  safeLS.remove(LOG_KEY);
  safeLS.remove(ERROR_LOG_KEY);
  try{ if(window.MenuErrorReport) MenuErrorReport.clearBreadcrumbs(); }catch(_e){ /* ignore */ }
  renderLogs();
  toast('日志和错误历史已清空');
};
$('#logCopy').onclick = async ()=>{
  const filtered = logs.filter(l=>l.level !== 'debug' || appCfg.debugLog);
  if(!filtered.length){ toast('没有日志可复制'); return; }
  const txt = filtered.map(l=>{
    const x = l.extra || {};
    let line = `[${l.t}] [${l.level}] [${l.page || '-'}]` + (x.scope ? ` [${x.scope}]` : '') + ' ' + l.msg;
    if(x.source) line += ' @ ' + x.source;
    if(Number(x.repeat) > 1) line += ' ×' + x.repeat;
    if(x.stack) line += '\n' + x.stack;
    return line;
  }).join('\n');
  const ok = await copyText(txt);
  toast(ok ? '日志已复制' : '复制失败');
};
function collectErrorReportData(logList){
  const filtered = Array.isArray(logList) ? logList : logs.filter(l=>l.level !== 'debug' || appCfg.debugLog);
  const errorOnly = filtered.filter(l=>l.level === 'error');
  let envInfo = { environment:{}, environmentSummary:'' };
  try{ if(typeof collectEnvironmentSummary === 'function') envInfo = collectEnvironmentSummary(); }catch(_e){ envInfo = { environment:{}, environmentSummary:'' }; }
  let errorSummary = null, errorGroups = [], breadcrumbs = [];
  try{
    if(window.MenuErrorReport){
      errorSummary = MenuErrorReport.summarize(errorHistory);
      errorGroups = MenuErrorReport.groupErrors(errorHistory);
      breadcrumbs = MenuErrorReport.getBreadcrumbs(30);
    }
  }catch(_e){ /* ignore */ }
  let crashLog = '';
  try{ if(typeof readDiagCrashLog === 'function') crashLog = readDiagCrashLog(); }catch(_e){ crashLog = ''; }
  return {
    schemaVersion: 3,
    exportedAt: new Date().toISOString(),
    appVersion: APP_VERSION_FALLBACK,
    dataVersion: DATA_VERSION,
    debug: appCfg.debugLog,
    device: DEVICE_INFO,
    environment: envInfo.environment || {},
    environmentSummary: envInfo.environmentSummary || '',
    summary: { logs: filtered.length, errors: errorOnly.length, errorHistory: errorHistory.length },
    errorSummary,
    errorGroups,
    breadcrumbs,
    perf: { bootMs: PERF.bootMs, longTasks: PERF.longTasks, maxLongTaskMs: PERF.maxLongTaskMs, lastFps: PERF.lastFps, errors: PERF.errors },
    storage: { writes: (typeof saveWriteCount !== 'undefined' ? saveWriteCount : 0), fails: (typeof saveFailCount !== 'undefined' ? saveFailCount : 0), lastError: (typeof safeLS !== 'undefined' && safeLS.lastError) || '', lastBytes: (typeof saveLastBytes !== 'undefined' ? saveLastBytes : 0), lastDurationMs: (typeof saveLastDurationMs !== 'undefined' ? saveLastDurationMs : 0) },
    stateCounts: { dishes: (typeof state !== 'undefined' && state.dishes ? state.dishes.length : 0), memos: (typeof state !== 'undefined' && state.memos ? state.memos.length : 0), logs: logs.length, books: (typeof state !== 'undefined' && state.books ? state.books.length : 0), music: (typeof state !== 'undefined' && state.music ? state.music.length : 0) },
    crashLog,
    errorHistory,
    logs: filtered
  };
}
$('#logDownload').onclick = async ()=>{
  const filtered = logs.filter(l=>l.level !== 'debug' || appCfg.debugLog);
  if(!filtered.length && !errorHistory.length){ toast('没有日志可导出'); return; }
  await withLoading('导出日志...', async ()=>{
    const json = JSON.stringify(collectErrorReportData(filtered), null, 2);
    const fileName = `日志_${TimeUtil.nowFull()}.json`;
    const res = await withTimeout(
      writeFileSmart(fileName, json, exportDirHandle, 'export'),
      30000, '日志导出'
    ).catch(e=>({ ok:false, error: e }));
    if(!res.ok){ toast('日志导出失败'); return; }
    toast('日志已导出');
  });
};
const __errorReportBtn = $('#errorReportDownload');
if(__errorReportBtn) __errorReportBtn.onclick = async ()=>{
  if(!logs.length && !errorHistory.length){ toast('没有日志可导出'); return; }
  await withLoading('导出日志...', async ()=>{
    try{
      const data = collectErrorReportData(logs.filter(l=>l.level !== 'debug' || appCfg.debugLog));
      const safeData = (typeof redactDiagDeep === 'function') ? redactDiagDeep(data, 0) : data;
      let md = '';
      if(window.MenuErrorReport) md = MenuErrorReport.buildErrorReportMarkdown(safeData);
      else md = JSON.stringify(safeData, null, 2);
      const fileName = `错误报告_${TimeUtil.nowFull()}.md`;
      const res = await withTimeout(writeFileSmart(fileName, md, exportDirHandle, 'export'), 30000, '错误报告导出').catch(e=>({ ok:false, error: e }));
      toast(res.ok ? '日志已导出' : '日志导出失败');
    }catch(e){ toast('日志导出失败'); }
  });
};

