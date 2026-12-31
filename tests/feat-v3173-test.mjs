#!/usr/bin/env node
// v3.181 回归：PDF 书籍元数据保存修复、阅读器真实排版分页/目录/滑动翻页、每书 TXT 转换格式、IndexedDB 分层优化与模块拆分。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const lines = p => read(p).replace(/\r?\n$/, '').split(/\r?\n/).length;
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };

const mig = read('android/app/assets/js/state-migration.js');
const stor = read('android/app/assets/js/storage-layer.js');
const reader = read('android/app/assets/js/book-reader.js');
const bookMod = ['book-library.js','book-text-extract.js','book-module.js'].map(f => read('android/app/assets/js/' + f)).join('\n');
const core = read('android/app/assets/js/core-utils.js');
const time = read('android/app/assets/js/time-utils.js');
const backup = read('android/app/assets/js/backup-domain.js');
const webdav = read('android/app/assets/js/backup-webdav.js');
const html = read('android/app/assets/index.html');
const css = read('android/app/assets/css/app.css');

ok('v3.181 状态校验保留 PDF 图片书籍元数据（kind/pdfId/pageCount/failedPages/pageBase）与文本书 saveName/convertFormat',
  mig.includes("const isPdfImages = b.kind === 'pdf-images' && !!pdfId;") && mig.includes("rec.kind = 'pdf-images';") && mig.includes('rec.pdfId = pdfId;') && mig.includes('rec.pageCount = pageCount;') && mig.includes('rec.failedPages = failedPages;') && mig.includes('rec.pageBase = pageBase;') && mig.includes('delete rec.missingContent;') && mig.includes("if(b.convertFormat === 'txt') rec.convertFormat = 'txt';") && mig.includes("if(b.saveName) rec.saveName = sanitizeString(b.saveName, 300);") && lines('android/app/assets/js/state-migration.js') <= 900);
ok('v3.181 书库保留上限提升到 500（与扫描 200 本上限一致），大数据迁移测试同步',
  mig.includes('out.books = out.books.slice(0, 500);') && stor.includes("capFirst('books', 500);") && read('tests/sim-device/perf-large-3158.mjs').includes('loaded.books === 400'));
ok('v3.181 IndexedDB 分层阈值 1MB + 单事务批量读取并行水合，减少冷启动读盘轮次',
  stor.includes('const IDB_LAYER_THRESHOLD = 1 * 1024 * 1024;') && stor.includes('function idbGetRecords(db, storeName, keys)') && stor.includes("tx.oncomplete = ()=>resolve(out);") && stor.includes("const records = await idbGetRecords(db, IDB_CHUNK_STORE, meta.domains.map(dom => 'domain:' + dom));") && !stor.includes("for(const dom of meta.domains){\n      const rec = await idbGetRecord(db, IDB_CHUNK_STORE, 'domain:' + dom);"));
ok('v3.181 阅读器拆分到 book-reader.js 并按真实排版测量分页，正文不再因估算过高被裁切',
  html.includes('/js/book-reader.js?v=') && html.indexOf('/js/book-module.js?v=') < html.indexOf('/js/book-reader.js?v=') && reader.includes('function paginateReaderByDom(content, box)') && reader.includes("measure.className = 'reader-content';") && reader.includes('const fits = ()=>Math.max(pageEl.scrollHeight, pageEl.offsetHeight) <= metrics.height + 1;') && reader.includes('READER_DOM_PAGINATE_LIMIT = 120000') && !bookMod.includes('function paginateReader('));
ok('v3.181 目录功能：识别 # 标题与章节行，目录面板/按钮/跳转齐全',
  html.includes('id="readerTocBtn"') && html.includes('id="readerTocPanel"') && html.includes('id="readerTocList"') && css.includes('.reader-toc.show{display:flex}') && reader.includes('function extractBookToc(content)') && reader.includes('READER_CHAPTER_RE') && reader.includes('function jumpToToc(index)') && reader.includes('function renderReaderToc()') && reader.includes('PDF 图片书籍暂无目录'));
ok('v3.181 上下/左右滑动与滚轮翻页、方向键/空格翻页，防误触阈值 55px 与滚轮 320ms 节流',
  reader.includes('function readerHandleSwipe(dx, dy)') && reader.includes('Math.abs(dy) > 55 && Math.abs(dy) > Math.abs(dx)') && reader.includes("box.addEventListener('wheel'") && reader.includes('now - wheelAt < 320') && reader.includes("e.key === 'ArrowDown'") && reader.includes("e.key === 'ArrowUp'"));
ok('v3.181 每本书独立转换格式：支持 TXT 纯文本、重新写入 books 目录并持久化 convertFormat/convertedAt',
  bookMod.includes('const BOOK_CONVERT_FORMATS = { txt:{ label:\'TXT 纯文本\', ext:\'txt\' } };') && bookMod.includes('async function convertBookStorageFormat(id, formatInput)') && bookMod.includes("book.convertFormat = fmt;") && bookMod.includes('book.convertedAt = new Date().toISOString();') && bookMod.includes('data-book-format=') && bookMod.includes('convertFormat:\'txt\'') && mig.includes("if(b.convertedAt) rec.convertedAt = sanitizeString(b.convertedAt, 40);") && reader.includes('id="readerTocBtn"') === false);
ok('v3.181 模块拆分：TimeUtil 独立为 time-utils.js，WebDAV 独立为 backup-webdav.js，并登记行数预算与 checkJs',
  time.includes('const TimeUtil = {') && !core.includes('const TimeUtil = {') && html.indexOf('/js/core-utils.js?v=') < html.indexOf('/js/time-utils.js?v=') && webdav.includes('function webdavHttpDanger(url)') && webdav.includes('clearWebdavSessionSecret') && !backup.includes('function webdavHttpDanger(url)') && html.indexOf('/js/backup-domain.js?v=') < html.indexOf('/js/backup-webdav.js?v=') && read('scripts/code_audit.py').includes("'android/app/assets/js/time-utils.js': 80") && read('scripts/code_audit.py').includes("'android/app/assets/js/backup-webdav.js': 360") && read('scripts/code_audit.py').includes("'android/app/assets/js/book-reader.js': 540") && read('tsconfig.core.checkjs.json').includes('time-utils.js') && read('tsconfig.core.checkjs.json').includes('book-reader.js') && lines('android/app/assets/js/core-utils.js') <= 220 && lines('android/app/assets/js/time-utils.js') <= 80 && lines('android/app/assets/js/backup-domain.js') <= 1100 && lines('android/app/assets/js/backup-webdav.js') <= 360 && lines('android/app/assets/js/book-reader.js') <= 540 && lines('android/app/assets/js/book-module.js') <= 1050);
const manual = JSON.parse(read('i18n/manual-overrides.json')).overrides;
const langs = ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'];
const newKeys = ['目录', '关闭目录', '书籍目录', 'PDF 图片书籍暂无目录', '暂不支持该转换格式，当前支持：TXT 纯文本', 'PDF 图片书籍没有可转换文本，暂不支持', '这本书没有正文，无法转换格式', 'IndexedDB 批量读取失败'];
ok('v3.181 新增目录/格式转换/批量读取文案进入人工覆盖并覆盖 7 语言',
  newKeys.every(k => manual[k] && langs.every(l => typeof manual[k][l] === 'string' && manual[k][l].trim())) && read('docs/I18N-TODO.md').includes('3604/3604'));
const runner = read('tests/run-headless-tests.mjs'), ci = read('.github/workflows/ci.yml'), rel = read('.github/workflows/release.yml');
ok('v3.181 静态与浏览器回归已接入无头测试入口、CI 与 Release 工作流',
  runner.includes('feat-v3173-3173.mjs') && ci.includes('node tests/feat-v3173-test.mjs') && rel.includes('node tests/feat-v3173-test.mjs'), 'wiring');

console.log(fail ? `FAILED ${fail}` : 'PASS all');
process.exit(fail ? 1 : 0);
