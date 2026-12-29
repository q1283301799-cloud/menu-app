'use strict';
/* v3.179 结构化错误报告：错误分类 / 稳定指纹 / cause 链 / 面包屑 / 分组统计 / Markdown 报错文档生成。
   独立模块，不依赖 DOM 与业务状态；所有入口均容错，报告逻辑自身绝不抛错。 */
(function(){
  const SCHEMA_VERSION = 3;
  const BREADCRUMB_KEY = 'menu-app-error-breadcrumbs';
  const BREADCRUMB_MAX = 30;
  const MAX_LEN = 1600;
  let crumbs = null;

  function str(v, max){
    try{ return String(v == null ? '' : v).slice(0, max || 500); }catch(_e){ return ''; }
  }
  function nowIso(){ return new Date().toISOString(); }

  function errorMessageOf(err, fallback){
    if(err == null) return str(fallback || '', 500);
    if(typeof err === 'string') return str(err, 500);
    if(typeof err === 'object' && err.message) return str(err.message, 500);
    return str(err, 500);
  }
  function errorNameOf(err){
    if(err && typeof err === 'object' && err.name) return str(err.name, 60);
    if(typeof err === 'string') return 'Error';
    return 'Error';
  }
  function errorCodeOf(err){
    if(!err || typeof err !== 'object') return '';
    const c = err.code != null ? err.code : (err.status != null ? err.status : err.statusCode);
    return c == null ? '' : str(c, 60);
  }

  function collectCauseChain(err, maxDepth){
    const out = [];
    const seen = [];
    let cur = err && typeof err === 'object' && err.cause !== undefined ? err.cause : null;
    if(!cur && err && typeof err === 'object' && Array.isArray(err.errors)) cur = err.errors[0];
    const limit = Math.max(0, Math.min(4, maxDepth == null ? 4 : maxDepth));
    function pushOne(e, depth){
      if(!e || depth > limit) return;
      if(typeof e === 'object'){
        if(seen.indexOf(e) >= 0) return;
        seen.push(e);
        out.push({
          name: errorNameOf(e), message: errorMessageOf(e, ''), code: errorCodeOf(e),
          stack: str(e.stack || '', 900), depth
        });
        if(e.cause !== undefined && e.cause !== null) pushOne(e.cause, depth + 1);
        else if(Array.isArray(e.errors) && e.errors.length) pushOne(e.errors[0], depth + 1);
      }else{
        out.push({ name:'Error', message:str(e, 400), code:'', stack:'', depth });
      }
    }
    if(cur) pushOne(cur, 1);
    return out;
  }

  function normalizeError(err, fallbackMessage){
    const name = errorNameOf(err);
    const message = errorMessageOf(err, fallbackMessage || '');
    const stack = str((err && typeof err === 'object' && err.stack) || '', MAX_LEN);
    const causes = collectCauseChain(err, 4);
    const extraErrors = [];
    if(err && typeof err === 'object' && Array.isArray(err.errors)){
      err.errors.slice(0, 3).forEach(function(x){ extraErrors.push({ name:errorNameOf(x), message:errorMessageOf(x, '') }); });
    }
    return { name, message, stack, code:errorCodeOf(err), causes, aggregate:extraErrors };
  }

  const CATEGORY_RULES = /** @type {[string, RegExp][]} */ ([
    ['storage', /indexeddb|quota|storage|localstorage|disk full|空间不足|存储|enospc/i],
    ['backup', /backup|webdav|restore|restore|zip|加密|解密|备份|恢复|快照|snapshot/i],
    ['network', /fetch|network|timeout|offline|enotfound|econn|http\s*[45]\d\d|abort|xhr|socket|网络|超时|连接/i],
    ['sync', /sync|conflict|merge|remote|cloud|lan|p2p|同步|冲突/i],
    ['media', /image|photo|video|audio|camera|thumbnail|blob|media|图片|视频|音频|缩略图/i],
    ['book', /book|pdf|epub|reader|toc|page|book|书籍|正文|目录|翻页/i],
    ['import', /parse|import|export|csv|ocr|recipe|ingredient|parse|解析|导入|识别/i],
    ['permission', /permission|denied|forbidden|unauthorized|401|403|权限|拒绝/i],
    ['ui', /notfound|remove|appendchild|dom|element|null is not|undefined is not|cannot read|渲染|节点/i],
    ['crypto', /crypto|decrypt|encrypt|signature|verify|sha|aes|密钥|签名|校验/i]
  ]);
  function classifyError(scope, name, message){
    const sc = str(scope, 60), nm = str(name, 60), msg = str(message, 500);
    const hay = sc + ' ' + nm + ' ' + msg;
    let category = 'runtime';
    for(let i = 0; i < CATEGORY_RULES.length; i++){
      if(CATEGORY_RULES[i][1].test(hay)){ category = CATEGORY_RULES[i][0]; break; }
    }
    let severity = 'error';
    if(/^(window\.onerror|unhandledrejection|android\.crash|crash)$/i.test(sc)) severity = 'fatal';
    else if(/^(AbortError)$/i.test(nm) || /abort|timeout/i.test(nm) && /network/i.test(category)) severity = 'warn';
    else if(/warning|warn/i.test(nm)) severity = 'warn';
    return { category, severity };
  }

  function fnv1a(s){
    let h = 0x811c9dc5;
    for(let i = 0; i < s.length; i++){
      h ^= s.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ('00000000' + h.toString(16).toUpperCase()).slice(-8);
  }
  function normalizeMessageForFingerprint(message){
    return str(message, 500)
      .replace(/https?:\/\/[^\s)"']+/gi, '<url>')
      .replace(/\b[0-9a-f]{8,}\b/gi, '<hex>')
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>')
      .replace(/\b\d+(?:\.\d+)?(?:ms|s|px|%)?\b/g, '<n>')
      .replace(/["'`][^"'`]{0,80}["'`]/g, '<str>')
      .replace(/\s+/g, ' ').trim().slice(0, 220);
  }
  function fingerprintOf(scope, name, message, file){
    let f = str(file || '', 220).replace(/^https?:\/\/[^/]+/i, '').replace(/[?#].*$/, '');
    const base = str(scope, 60) + '|' + str(name, 60) + '|' + normalizeMessageForFingerprint(message) + '|' + f;
    return 'ERR-' + fnv1a(base);
  }

  function loadCrumbs(){
    if(crumbs) return crumbs;
    crumbs = [];
    try{
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(BREADCRUMB_KEY) : '';
      const arr = raw ? JSON.parse(raw) : [];
      if(Array.isArray(arr)) crumbs = arr.slice(-BREADCRUMB_MAX);
    }catch(_e){ crumbs = []; }
    return crumbs;
  }
  function saveCrumbs(){
    try{ if(typeof localStorage !== 'undefined') localStorage.setItem(BREADCRUMB_KEY, JSON.stringify(crumbs || [])); }catch(_e){ /* ignore */ }
  }
  function addBreadcrumb(type, detail, page, action){
    try{
      const list = loadCrumbs();
      const item = {
        t: Date.now(), type: str(type || 'event', 30),
        detail: str(detail || '', 180),
        page: str(page || '', 30), action: str(action || '', 80)
      };
      list.push(item);
      if(list.length > BREADCRUMB_MAX) list.splice(0, list.length - BREADCRUMB_MAX);
      crumbs = list;
      if(type === 'error') saveCrumbs();
      return item;
    }catch(_e){ return null; }
  }
  function getBreadcrumbs(limit){
    const list = loadCrumbs().slice();
    const n = Math.max(0, Math.min(BREADCRUMB_MAX, Number(limit) || BREADCRUMB_MAX));
    return n ? list.slice(-n) : list;
  }
  function clearBreadcrumbs(){
    crumbs = [];
    try{ if(typeof localStorage !== 'undefined') localStorage.removeItem(BREADCRUMB_KEY); }catch(_e){ /* ignore */ }
  }

  function entryFingerprint(e){
    const x = e && e.extra ? e.extra : {};
    if(x.fingerprint) return String(x.fingerprint);
    return fingerprintOf(x.scope || '', x.name || 'Error', x.message || (e && e.msg) || '', x.file || '');
  }
  function groupErrors(history){
    const map = new Map();
    (Array.isArray(history) ? history : []).forEach(function(e){
      if(!e) return;
      const x = e.extra || {};
      const fp = entryFingerprint(e);
      const scope = str(x.scope || '', 60), name = str(x.name || 'Error', 60), message = str(x.message || e.msg || '', 300);
      const cls = classifyError(scope, name, message);
      const at = str(x.at || e.t || '', 40);
      let g = map.get(fp);
      if(!g){
        g = {
          fingerprint: fp, category: x.category || cls.category, severity: x.severity || cls.severity,
          scope, name, message, count: 0, events: 0, firstSeen: at, lastSeen: at,
          source: str(x.source || x.file || '', 220), pages: [], actions: [], latestStack: str(x.stack || '', 900)
        };
        map.set(fp, g);
      }
      const occ = Math.max(1, Number(x.repeat) || 1) + (Number(x.suppressed) || 0);
      g.count += occ;
      g.events += 1;
      if(at && (!g.firstSeen || at < g.firstSeen)) g.firstSeen = at;
      if(at && (!g.lastSeen || at >= g.lastSeen)) g.lastSeen = at;
      if(x.source || x.file) g.source = str(x.source || x.file, 220);
      if(x.stack) g.latestStack = str(x.stack, 900);
      if(x.page && g.pages.indexOf(x.page) < 0 && g.pages.length < 6) g.pages.push(String(x.page));
      if(x.action && g.actions.indexOf(x.action) < 0 && g.actions.length < 6) g.actions.push(String(x.action));
    });
    return Array.from(map.values()).sort(function(a, b){ return String(b.lastSeen).localeCompare(String(a.lastSeen)); });
  }
  function summarize(history){
    const list = Array.isArray(history) ? history : [];
    const groups = groupErrors(list);
    const byCategory = {}, byScope = {}, bySeverity = {};
    let totalOccurrences = 0, last24h = 0;
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    list.forEach(function(e){
      const x = (e && e.extra) || {};
      const cls = classifyError(x.scope || '', x.name || 'Error', x.message || (e && e.msg) || '');
      const cat = x.category || cls.category, sev = x.severity || cls.severity, sc = x.scope || 'unknown';
      byCategory[cat] = (byCategory[cat] || 0) + 1;
      byScope[sc] = (byScope[sc] || 0) + 1;
      bySeverity[sev] = (bySeverity[sev] || 0) + 1;
      totalOccurrences += Math.max(1, Number(x.repeat) || 1) + (Number(x.suppressed) || 0);
      const ts = Date.parse(x.at || e.t || '');
      if(!isNaN(ts) && ts >= cutoff) last24h++;
    });
    return { events: list.length, occurrences: totalOccurrences, groups: groups.length, last24h, byCategory, byScope, bySeverity };
  }

  function fence(v, max){
    return str(v, max || 1800).replace(/```/g, '``\\`');
  }
  function mdInline(v, max){ return str(v, max || 300).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|'); }
  function buildErrorReportMarkdown(payload){
    const p = payload || {};
    const hist = Array.isArray(p.errorHistory) ? p.errorHistory : [];
    const groups = Array.isArray(p.errorGroups) ? p.errorGroups : groupErrors(hist);
    const sum = p.errorSummary || summarize(hist);
    const env = p.environment || {};
    const lines = [];
    lines.push(`# MenuApp 错误报告`);
    lines.push('');
    lines.push(`- 生成时间：${mdInline(p.generatedAt || nowIso(), 40)}`);
    lines.push(`- 应用版本：v${mdInline(p.appVersion || '', 30)}`);
    lines.push(`- 报告格式：schema v${SCHEMA_VERSION}`);
    lines.push(`- 环境摘要：${mdInline(p.environmentSummary || '', 300)}`);
    lines.push(`- 错误事件：${sum.events || 0} 条 / 发生 ${sum.occurrences || 0} 次 / 去重分组 ${sum.groups || 0} 个 / 最近 24h ${sum.last24h || 0} 条`);
    lines.push(`- 分类统计：${mdInline(JSON.stringify(sum.byCategory || {}), 400)}`);
    lines.push(`- 作用域统计：${mdInline(JSON.stringify(sum.byScope || {}), 400)}`);
    lines.push('');
    lines.push('## 环境');
    lines.push('');
    Object.keys(env).forEach(function(k){ lines.push(`- ${k}: ${mdInline(env[k], 200)}`); });
    if(p.perf){
      lines.push(`- perf: bootMs=${p.perf.bootMs || 0}, longTasks=${p.perf.longTasks || 0}, maxLongTaskMs=${p.perf.maxLongTaskMs || 0}, lastFps=${p.perf.lastFps || 0}, errors=${p.perf.errors || 0}`);
    }
    if(p.storage){
      lines.push(`- storage: writes=${p.storage.writes || 0}, fails=${p.storage.fails || 0}, lastError=${mdInline(p.storage.lastError || '-', 120)}, lastBytes=${p.storage.lastBytes || 0}`);
    }
    if(p.stateCounts){
      lines.push(`- stateCounts: ${mdInline(JSON.stringify(p.stateCounts), 300)}`);
    }
    lines.push('');
    lines.push('## 错误分组');
    lines.push('');
    if(!groups.length){
      lines.push('暂无错误记录。');
    }else{
      groups.slice(0, 20).forEach(function(g, idx){
        lines.push(`### ${idx + 1}. [${g.fingerprint}] [${g.category}/${g.severity}] ${mdInline(g.name || 'Error', 80)}: ${mdInline(g.message || '', 300)}`);
        lines.push('');
        lines.push(`- 次数：${g.count || 0} 次（记录 ${g.events || 0} 条）`);
        lines.push(`- 首次：${mdInline(g.firstSeen || '-', 40)} / 最近：${mdInline(g.lastSeen || '-', 40)}`);
        lines.push(`- 作用域：${mdInline(g.scope || '-', 60)} / 来源：${mdInline(g.source || '-', 220)}`);
        lines.push(`- 页面：${mdInline((g.pages || []).join(', ') || '-', 160)} / 操作：${mdInline((g.actions || []).join(', ') || '-', 160)}`);
        if(g.latestStack){
          lines.push('');
          lines.push('```text');
          lines.push(fence(g.latestStack, 1200));
          lines.push('```');
        }
        lines.push('');
      });
    }
    lines.push('## 最近错误详情');
    lines.push('');
    const recent = hist.slice(-15).reverse();
    if(!recent.length) lines.push('暂无错误历史。');
    recent.forEach(function(e){
      const x = e.extra || {};
      lines.push(`- [${mdInline(e.t || x.at || '', 40)}] ${mdInline(x.scope || 'app', 60)} ${mdInline(x.category || '', 30)}/${mdInline(x.severity || '', 20)} ${mdInline(x.name || 'Error', 60)}: ${mdInline(e.msg || x.message || '', 300)}`);
      if(x.fingerprint) lines.push(`  - fingerprint: ${x.fingerprint}; repeat: ${x.repeat || 1}; source: ${mdInline(x.source || x.file || '-', 220)}; page: ${mdInline(x.page || '-', 40)}; action: ${mdInline(x.action || '-', 80)}`);
      if(x.causes && x.causes.length){
        x.causes.forEach(function(c){ lines.push(`  - cause: ${mdInline(c.name || 'Error', 60)}: ${mdInline(c.message || '', 240)}`); });
      }
    });
    lines.push('');
    lines.push('## 面包屑（最近操作）');
    lines.push('');
    const bc = Array.isArray(p.breadcrumbs) ? p.breadcrumbs : [];
    if(!bc.length) lines.push('暂无面包屑。');
    bc.slice(-25).forEach(function(b){ lines.push(`- ${mdInline(new Date(b.t || Date.now()).toISOString(), 40)} [${mdInline(b.type || 'event', 30)}] page=${mdInline(b.page || '-', 30)} action=${mdInline(b.action || '-', 80)} ${mdInline(b.detail || '', 180)}`); });
    lines.push('');
    lines.push('## 最近日志');
    lines.push('');
    const recentLogs = Array.isArray(p.recentLogs) ? p.recentLogs.slice(-40) : [];
    if(!recentLogs.length) lines.push('暂无日志。');
    recentLogs.forEach(function(l){
      const x = l.extra || {};
      lines.push(`- [${mdInline(l.t || '', 40)}] [${mdInline(l.level || 'info', 10)}] [${mdInline(l.page || '-', 20)}] ${mdInline(l.msg || '', 300)}${x.scope ? ' @ ' + mdInline(x.scope, 60) : ''}`);
    });
    lines.push('');
    lines.push('## 原生崩溃日志');
    lines.push('');
    lines.push('```text');
    lines.push(fence(p.crashLog || '（无）', 4000));
    lines.push('```');
    lines.push('');
    return lines.join('\n');
  }

  function decorateDetail(detail, err, opts){
    try{
      const norm = normalizeError(err, detail && detail.message);
      const x = detail || {};
      x.fingerprint = x.fingerprint || fingerprintOf(x.scope || '', norm.name || x.name || 'Error', x.message || norm.message || '', x.file || '');
      const cls = classifyError(x.scope || '', norm.name || x.name || 'Error', x.message || norm.message || '');
      x.category = x.category || cls.category;
      x.severity = x.severity || cls.severity;
      if(!x.name) x.name = norm.name;
      if(!x.message) x.message = norm.message;
      if(!x.stack && norm.stack) x.stack = norm.stack;
      if(norm.code) x.code = norm.code;
      if(norm.causes && norm.causes.length){
        x.causes = norm.causes.map(function(c){ return { name:c.name, message:c.message, code:c.code || '', at:c.depth }; });
      }
      if(norm.aggregate && norm.aggregate.length) x.aggregateErrors = norm.aggregate;
      return x;
    }catch(_e){ return detail; }
  }

  window.MenuErrorReport = {
    SCHEMA_VERSION,
    BREADCRUMB_KEY,
    BREADCRUMB_MAX,
    normalizeError,
    collectCauseChain,
    classifyError,
    fingerprintOf,
    normalizeMessageForFingerprint,
    groupErrors,
    summarize,
    addBreadcrumb,
    getBreadcrumbs,
    clearBreadcrumbs,
    decorateDetail,
    buildErrorReportMarkdown,
    fnv1a
  };
})();
