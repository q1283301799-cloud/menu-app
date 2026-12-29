'use strict';
// v3.178 共享注释剥离库：构建 APK（pack_apk.py 调 strip_js_comments.mjs）与 Windows afterPack 复用。
// 注释替换为等长空白（保留换行与列号，保留版权/许可证注释），不改变运行时语义与堆栈行列号。
const LICENSE_RE = /copyright|license|licence|spdx|@license|\(c\)|mit license|apache license/i;

function stripJavaScript(src, acorn) {
  if (typeof src !== 'string' || !src) return src;
  if (!acorn) acorn = require('acorn');
  let comments = [];
  let ok = false;
  for (const sourceType of ['script', 'module']) {
    const ranges = [];
    try {
      acorn.parse(src, {
        ecmaVersion: 'latest',
        sourceType,
        locations: false,
        allowHashBang: true,
        onComment: (_block, _text, start, end) => { ranges.push([start, end]); },
      });
      comments = ranges;
      ok = true;
      break;
    } catch { /* try next sourceType */ }
  }
  if (!ok || !comments.length) return src;
  let out = '';
  let pos = 0;
  for (const [start, end] of comments) {
    if (start < pos || end > src.length || start >= end) return src;
    const seg = src.slice(start, end);
    out += src.slice(pos, start);
    out += LICENSE_RE.test(seg) ? seg : seg.replace(/[^\r\n]/g, ' ');
    pos = end;
  }
  out += src.slice(pos);
  return out;
}

function stripCssHtml(text, kind) {
  if (typeof text !== 'string' || !text) return text;
  const re = kind === 'css' ? /\/\*[\s\S]*?\*\//g : (kind === 'html' ? /<!--[\s\S]*?-->/g : null);
  if (!re) return text;
  return text.replace(re, (seg) => (LICENSE_RE.test(seg) ? seg : seg.replace(/[^\r\n]/g, ' ')));
}

module.exports = { stripJavaScript, stripCssHtml, LICENSE_RE };
