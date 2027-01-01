#!/usr/bin/env node
// v3.184 回归：阅读器分页前应用布局/底部安全区、大字体长书按行分块不裁切、滚动翻页模式与位置保持、字号放大锚点。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const lines = p => read(p).replace(/\r?\n$/, '').split(/\r?\n/).length;
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };

const reader = read('android/app/assets/js/book-reader.js');
const html = read('android/app/assets/index.html');
const css = read('android/app/assets/css/app.css');
const audit = read('scripts/code_audit.py');

ok('v3.184 分页前先应用阅读器设置并预留底部安全区（打开/滚动切分页/字号放大时页脚先占位）',
  reader.includes('function paginateReader(){\n  applyReaderSettings();') &&
  reader.includes('const READER_PAGE_BOTTOM_SAFETY = 8;') &&
  reader.includes('- pt - pb - READER_PAGE_BOTTOM_SAFETY') &&
  reader.includes('const fits = ()=>Math.max(pageEl.scrollHeight, pageEl.offsetHeight) <= metrics.height + 1;') &&
  reader.includes('line-height:\' + metrics.lineHeight') &&
  !reader.includes('Math.max(180, Math.floor(cpl'));

ok('v3.184 超大书按行预算分块（含标题/段落/大字）且按 chunkStarts 映射目录，不再用固定 char 估算裁切',
  reader.includes('function paginateReaderByChunks(content, metrics)') &&
  reader.includes('const maxLines = Math.max(4, Math.floor(metrics.height / lineH));') &&
  reader.includes('chunkStarts') &&
  reader.includes("if(readerState.chunked) return readerState.pageTexts[index] || '';") &&
  reader.includes("inner = readerState.pages[readerState.page] || '<div class=\"reader-chunk\"></div>';") &&
  !reader.includes('charsPerPage'));

ok('v3.184 滚动翻页入口与提示：分页模式显示「滚动翻页」、滚动模式显示「分页」，切换给出 toast 提示',
  reader.includes("$('#readerModeToggle').textContent = readerState.mode === 'page' ? '滚动翻页' : '分页';") &&
  reader.includes('已切换为滚动翻页：向下滑动连续阅读') &&
  reader.includes('已切换为分页阅读') &&
  html.includes('id="readerModeToggle" type="button">滚动翻页</button>') &&
  reader.includes("? '滚动翻页'") &&
  css.includes('.reader-chunk{white-space:pre-wrap;word-break:break-word}') &&
  css.includes('.reader:not(.page-mode) .reader-content{touch-action:pan-y;-webkit-overflow-scrolling:touch;padding-bottom:30px}') &&
  css.includes('.reader.page-mode .reader-content{overflow:hidden;touch-action:none}'));

ok('v3.184 字号放大保持阅读进度：分页按比例锚定原页，滚动模式保留 scrollTop；切回分页重置 scrollTop=0',
  reader.includes('const oldTop = box ? box.scrollTop : 0;') &&
  reader.includes('const oldRatio = oldCount > 1 ? readerState.page / (oldCount - 1) : 0;') &&
  reader.includes("if(readerState.mode === 'page' && readerPageCount() > 1) readerState.page = Math.round(oldRatio * (readerPageCount() - 1));") &&
  reader.includes("if(readerState.mode === 'scroll' && box) box.scrollTop = oldTop;") &&
  reader.includes('}else{\n    box.scrollTop = 0;\n  }'));

const manual = JSON.parse(read('i18n/manual-overrides.json')).overrides;
const langs = ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'];
const newKeys = ['滚动翻页', '分页', '已切换为滚动翻页：向下滑动连续阅读', '已切换为分页阅读'];
ok('v3.184 新增阅读器滚动翻页文案进入人工覆盖并覆盖 7 语言，自动字典检查通过',
  newKeys.every(k => manual[k] && langs.every(l => typeof manual[k][l] === 'string' && manual[k][l].trim())) &&
  read('docs/I18N-TODO.md').includes('3604/3604'));

const runner = read('tests/run-headless-tests.mjs'), ci = read('.github/workflows/ci.yml'), rel = read('.github/workflows/release.yml');
ok('v3.184 行数预算/checkJs 保持登记，静态与浏览器回归已接入无头测试入口、CI 与 Release 工作流',
  lines('android/app/assets/js/book-reader.js') <= 540 &&
  audit.includes("'android/app/assets/js/book-reader.js': 540") &&
  read('tsconfig.core.checkjs.json').includes('book-reader.js') &&
  runner.includes('feat-v3174-3174.mjs') && ci.includes('node tests/feat-v3174-test.mjs') && rel.includes('node tests/feat-v3174-test.mjs'));

console.log(fail ? `FAILED ${fail}` : 'PASS all');
process.exit(fail ? 1 : 0);
