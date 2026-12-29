#!/usr/bin/env node
// v3.178 APK 文本体积优化：构建期把 JS 注释替换为等长空白（保留换行/列号与 token 间隔），
// 便于 pack_apk.py 的 Brotli 预压缩获得更小的字节数；不改仓库源码、不改运行语义。
// 输入（stdin）：JSON 数组 [{ "name": "assets/js/x.js", "text": "..." }]
// 输出（stdout）：JSON 对象 { "assets/js/x.js": "stripped text" }
// 若某文件解析失败或不是合法 UTF-8 文本，原样返回；包含版权/许可证字样的注释保守保留。
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const acorn = require('acorn');

const { stripJavaScript } = require('./strip_comments_lib.cjs');

function stripOne(src) {
  return stripJavaScript(src, acorn);
}

let raw = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) raw += chunk;
let items = [];
try { items = JSON.parse(raw); } catch (e) {
  console.error('strip_js_comments: invalid JSON input: ' + e.message);
  process.exit(1);
}
if (!Array.isArray(items)) {
  console.error('strip_js_comments: input must be a JSON array');
  process.exit(1);
}
const result = {};
for (const item of items) {
  if (!item || typeof item.name !== 'string' || typeof item.text !== 'string') continue;
  try { result[item.name] = stripOne(item.text); } catch (_e) { result[item.name] = item.text; }
}
process.stdout.write(JSON.stringify(result));