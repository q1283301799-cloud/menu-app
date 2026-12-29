/* Menu App Desktop structured error reporter (v3.168 拆出，v3.179 增加分类/指纹/cause/脱敏/最近错误快照). */
'use strict';
const RECENT = []; const RECENT_MAX = 50;
function redact(v) {
  return String(v == null ? '' : v).replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1***')
    .replace(/((?:token|password|passwd|pwd|secret|authorization|api[_-]?key)\s*[=:]\s*)("?)[^\s&"',;]+/gi, '$1$2***')
    .replace(/\bsk-[A-Za-z0-9._-]{8,}\b/g, 'sk-***').replace(/magnet:\?[^\s"')]+/gi, 'magnet:?***')
    .replace(/([A-Za-z]:\\Users\\[^\\\s"']+\\)[^\s"']*/g, '$1***').replace(/\/(?:home|Users|root)\/[^\s"')]+/g, '/***');
}
function classify(scope, msg) {
  const h = String(scope || '') + ' ' + String(msg || '');
  /** @type {[RegExp, string][]} */
  const rules = [[/indexeddb|quota|storage|enospc|disk|space/i, 'storage'], [/backup|webdav|restore|zip|encrypt|decrypt|snapshot/i, 'backup'], [/fetch|network|timeout|offline|econn|socket|abort/i, 'network'], [/sync|conflict|remote|cloud|lan|p2p/i, 'sync'], [/image|photo|video|audio|media|thumbnail|blob/i, 'media'], [/book|pdf|epub|reader/i, 'book'], [/parse|import|export|csv|ocr/i, 'import'], [/permission|denied|forbidden|401|403/i, 'permission'], [/crypto|signature|verify|aes|sha/i, 'crypto']];
  for (const [re, cat] of rules) { if (re.test(h)) return cat; }
  return 'runtime';
}
function fnv(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return ('00000000' + h.toString(16).toUpperCase()).slice(-8);
}
function fingerprint(scope, name, msg, stack) {
  const norm = String(msg || '').replace(/https?:\/\/\S+/gi, '<url>').replace(/\b\d+(?:\.\d+)?\b/g, '<n>').replace(/["'`][^"'`]{0,80}["'`]/g, '<str>').slice(0, 200);
  const top = String(stack || '').split('\n').find(x => /\bat\b/.test(x)) || '';
  return 'ERR-' + fnv(String(scope || '') + '|' + String(name || 'Error') + '|' + norm + '|' + top.replace(/\d+/g, ''));
}
function formatError(err) {
  const rawName = (err && err.name) || 'Error', rawMsg = (err && err.message) ? String(err.message) : String(err || '未知错误');
  const rawStack = (err && err.stack) ? String(err.stack) : '', fullStack = redact(rawStack.split('\n').slice(0, 8).join('\n').slice(0, 1600));
  const causes = [];
  let cur = err && err.cause, guard = 0;
  while (cur && guard++ < 4) { causes.push({ name: cur.name || 'Error', msg: redact(cur.message || cur).slice(0, 300), stack: redact(String(cur.stack || '').split('\n').slice(0, 3).join(' | ').slice(0, 600)) }); cur = cur.cause; }
  return { name: String(rawName).slice(0, 60), msg: redact(rawMsg).slice(0, 500), stack: fullStack.split('\n').slice(0, 4).join(' | '), code: (err && (err.code || err.status)) ? String(err.code || err.status).slice(0, 60) : '', causes, fullStack };
}
function makeRecord(sc, f, category, fp, now) {
  const record = { scope: sc, name: f.name, message: f.msg, code: f.code, category, severity: 'error', fingerprint: fp, source: String(f.fullStack).split('\n')[1] || '', stack: f.fullStack, causes: f.causes, repeat: 1, suppressed: 0, at: new Date(now).toISOString(), pid: process.pid, platform: process.platform, node: process.version };
  RECENT.push(record); if (RECENT.length > RECENT_MAX) RECENT.shift();
  return record;
}
function attachReporter(ctx) {
  const seen = new Map();
  function reportMenuError(scope, err, userMessage) {
    try {
      const sc = String(scope || 'desktop').slice(0, 60), f = formatError(err), now = Date.now(), key = sc + '|' + f.name + '|' + f.msg;
      const prev = seen.get(key), category = classify(sc, f.msg), fp = fingerprint(sc, f.name, f.msg, f.fullStack);
      if (prev && now - prev.t < 2500) { prev.suppressed = (prev.suppressed || 0) + 1; return null; }
      let record = null;
      if (prev && now - prev.t < 60000) { const rep = (prev.repeat || 1) + 1 + (prev.suppressed || 0); seen.set(key, { t: now, repeat: rep, suppressed: 0 }); record = makeRecord(sc, f, category, fp, now); record.repeat = rep; }
      else { seen.set(key, { t: now, repeat: 1, suppressed: 0 }); if (seen.size > 120) seen.delete(seen.keys().next().value); record = makeRecord(sc, f, category, fp, now); }
      console.warn('[menu-app][' + sc + '] [' + category + '] ' + fp + ' ' + f.name + ': ' + f.msg + (record.repeat > 1 ? ' x' + record.repeat : '') + (f.stack ? ' @ ' + f.stack : '') + (f.causes.length ? ' <- cause: ' + f.causes.map(x => x.name + ': ' + x.msg).join(' <- ') : ''));
      if (userMessage && ctx && typeof ctx.notifyJs === 'function') ctx.notifyJs('toast', String(userMessage));
    } catch (_) { /* reporting must never throw */ }
    return null;
  }
  reportMenuError.getRecentErrors = () => RECENT.slice();
  return reportMenuError;
}
module.exports = { formatError, attachReporter, getRecentErrors: () => RECENT.slice(), classify, fingerprint };
