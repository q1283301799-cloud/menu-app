/* Menu App Desktop structured error reporter (v3.168 拆出，供主进程模块与 preload 共用).
 * 把原先静默吞掉的异常写入控制台（带 scope/stack 与节流），可选通知渲染层 toast。 */
'use strict';

function formatError(err) {
  const name = (err && err.name) || 'Error';
  const msg = (err && err.message) ? String(err.message) : String(err || '未知错误');
  const stack = (err && err.stack) ? String(err.stack).split('\n').slice(0, 4).join(' | ') : '';
  return { name, msg, stack };
}

function attachReporter(ctx) {
  const seen = new Map();
  return function reportMenuError(scope, err, userMessage) {
    try {
      const f = formatError(err);
      const key = String(scope || 'desktop') + '|' + f.msg;
      const now = Date.now();
      if (now - (seen.get(key) || 0) >= 2500) {
        seen.set(key, now);
        if (seen.size > 120) seen.delete(seen.keys().next().value);
        console.warn('[menu-app][' + String(scope || 'desktop') + '] ' + f.name + ': ' + f.msg + (f.stack ? ' @ ' + f.stack : ''));
      }
      if (userMessage && ctx && typeof ctx.notifyJs === 'function') ctx.notifyJs('toast', String(userMessage));
    } catch (_) { /* reporting must never throw */ }
    return null;
  };
}

module.exports = { formatError, attachReporter };