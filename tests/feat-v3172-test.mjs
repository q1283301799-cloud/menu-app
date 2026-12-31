#!/usr/bin/env node
// v3.182 回归：书库扫描分块读取/进度/上限/静默保存，PDF 导入防重入/取消与桌面渲染超时。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const lines = p => read(p).replace(/\r?\n$/, '').split(/\r?\n/).length;
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };

const scanner = read('android/app/src/com/dsh/menu/NativeBookScanner.java');
const mainJava = read('android/app/src/com/dsh/menu/MainActivity.java');
const scanJs = read('android/app/assets/js/book-scan.js');
const booksJs = read('desktop/books.js');
const preload = read('desktop/preload.js');
const ipc = read('desktop/ipc.js');
const bookMod = ['book-library.js','book-text-extract.js','book-module.js'].map(f => read('android/app/assets/js/' + f)).join('\n');
const platform = read('android/app/assets/js/platform-bridge.js');
const html = read('android/app/assets/index.html');

ok('v3.182 Android 扫描器新增 512KB 分块读取与全量兼容接口，单次桥接峰值不再整本 50MB 复制',
  scanner.includes('MAX_CHUNK = 512 * 1024') && scanner.includes('readChunk(int index, int offset, int length)') && scanner.includes('readRange(int index, int offset, int length)') && scanner.includes('readBase64(int index) { return readRange(index, 0, -1); }') && scanner.includes('return Base64.encodeToString(data, Base64.NO_WRAP);') && lines('android/app/src/com/dsh/menu/NativeBookScanner.java') <= 260, 'scanner=' + lines('android/app/src/com/dsh/menu/NativeBookScanner.java'));
ok('v3.182 Android 扫描器增加进度回调、5000 条目上限与 200 本上限后提前停止递归',
  scanner.includes('onNativeBookScanProgress') && scanner.includes('MAX_ENTRIES = 5000') && scanner.includes('if (stopWalk) break;') && scanner.includes('truncated = true; stopWalk = true') && scanner.includes('skipped[4]++; stopWalk = true') && scanner.includes('lastProgressAt'));
ok('v3.182 MainActivity 暴露 readBookScanChunk 与 saveFileQuiet，静默保存不弹已保存对话框',
  mainJava.includes('String readBookScanChunk(final int index, final int offset, final int length)') && mainJava.includes('public void saveFileQuiet(final String name, final String base64, final String kind)') && mainJava.includes('saveFileInternal(name, base64, kind, true)') && mainJava.includes('if (!quiet) runOnUiThread') && mainJava.includes('if (!quiet) runOnUiThread(new Runnable() {\n                            public void run() {\n                                toast('));
ok('v3.182 前端扫描优先使用 512KB 分块读取并保留旧桥整文件回退，大小不符/空块报错',
  scanJs.includes('BOOK_SCAN_CHUNK = 512 * 1024') && scanJs.includes('bridge.readBookScanChunk(index, offset, want)') && scanJs.includes('读取分块失败') && scanJs.includes('if(offset !== expected) throw new Error(\'读取暂存文件失败\');') && scanJs.includes('bridge.readBookScanFile(index)') && lines('android/app/assets/js/book-scan.js') <= 170);
ok('v3.182 扫描进度 UI 与超限/截断提示接入，扫描结束恢复按钮状态',
  scanJs.includes('onNativeBookScanProgress') && scanJs.includes('正在扫描文件夹… 已发现') && scanJs.includes('达到 200 本上限，其余文件未继续扫描') && scanJs.includes('文件夹条目过多，已提前停止扫描') && scanJs.includes('bookScanSkippedText(data.skipped, !!data.truncated)'));
ok('v3.182 桌面扫描新增分块读取 IPC/preload 接线、跳过符号链接、5000 条目上限与进度回调',
  booksJs.includes('readBookScanChunk(index, offset, length)') && booksJs.includes('MAX_ENTRIES = 5000') && booksJs.includes('ent.isSymbolicLink') && booksJs.includes('onNativeBookScanProgress') && preload.includes("readBookScanChunk: (index, offset, length) => invoke('read-book-scan-chunk'") && ipc.includes("case 'read-book-scan-chunk': return await ctx.readBookScanChunk"), 'desktop scan');
ok('v3.182 桌面 PDF 渲染增加 15 分钟超时保护，超时清理输出目录并回调明确错误',
  booksJs.includes('15 * 60 * 1000') && booksJs.includes('job.timedOut = true') && booksJs.includes('clearTimeout(job.timer)') && booksJs.includes('PDF 渲染超时，请尝试拆分或压缩 PDF 后重试') && lines('desktop/books.js') <= 260);
ok('v3.182 批量导入使用 saveFileQuiet 静默写入 books 目录，单本导入仍走 saveFileEx；后端提供桥接包装',
  bookMod.includes("const quietSave = !!opts.silent && window.PlatformBridge && PlatformBridge.hasMethod('saveFileQuiet');") && bookMod.includes('if(quietSave) PlatformBridge.saveFileQuiet(saveName, utf8ToBase64(text), \'books\'); else PlatformBridge.saveFileEx') && platform.includes('saveFileQuiet: function(name, base64, kind)') && lines('android/app/assets/js/book-module.js') <= 1300 && lines('android/app/assets/js/platform-bridge.js') <= 80);
ok('v3.182 PDF 导入前端增加进行中守卫与取消按钮，取消/错误回调释放按钮与提示',
  html.includes('id="pdfImportCancel"') && html.includes('取消 PDF 导入') && bookMod.includes('let pdfImportBusy = false, pdfImportRendering = false;') && bookMod.includes('show && pdfImportBusy && pdfImportRendering') && bookMod.includes('if(pdfImportBusy) return;') && bookMod.includes("btn.disabled = !!show") && bookMod.includes("AndroidBridge.cancelPdfImport") && bookMod.includes("AndroidBridge.cancelPdfBook") && bookMod.includes("if(!show){ pdfImportBusy = false; pdfImportRendering = false; }") && bookMod.includes('pdfImportRendering = true;'));
const manual = JSON.parse(read('i18n/manual-overrides.json')).overrides;
const langs = ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'];
const newKeys = ['取消 PDF 导入', '取消 PDF 导入失败:', '文件夹条目过多，已提前停止扫描', '正在扫描文件夹…', '正在扫描文件夹… 已发现', '读取分块失败', '达到 200 本上限，其余文件未继续扫描'];
ok('v3.182 新增扫描/取消文案均进入人工覆盖并覆盖 7 语言', newKeys.every(k => manual[k] && langs.every(l => typeof manual[k][l] === 'string' && manual[k][l].trim())));
const runner = read('tests/run-headless-tests.mjs'), ci = read('.github/workflows/ci.yml'), rel = read('.github/workflows/release.yml');
ok('v3.182 静态与浏览器回归已接入无头测试入口、CI 与 Release 工作流',
  runner.includes('feat-v3172-3172.mjs') && ci.includes('node tests/feat-v3172-test.mjs') && rel.includes('node tests/feat-v3172-test.mjs'), 'wiring');

/* 行为：桌面 books 模块真实读取分块、进度事件与边界校验 */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'menu3172-'));
try {
  const content = Buffer.alloc(600000); for (let i = 0; i < content.length; i++) content[i] = (i * 31) & 255;
  fs.writeFileSync(path.join(tmp, '分块测试.txt'), content);
  const events = [];
  const createBooks = require(path.join(root, 'desktop/books.js'));
  const mod = createBooks({ dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [tmp] }) }, notifyJs: (ch, args) => events.push({ ch, args }), crypto: require('crypto'), mediaRoot: () => tmp, app: { isPackaged: false } });
  const picked = await mod.pickBookFolder();
  const done = events.find(e => e.ch === 'onNativeBookFolderScanned');
  const progress = events.find(e => e.ch === 'onNativeBookScanProgress');
  const data = done ? JSON.parse(done.args[0]) : {};
  const b1 = Buffer.from(await mod.readBookScanChunk(0, 0, 400000), 'base64');
  const b2 = Buffer.from(await mod.readBookScanChunk(0, 400000, 400000), 'base64');
  const tooBig = await mod.readBookScanChunk(0, 0, 600000);
  const outOfRange = await mod.readBookScanChunk(0, 700000, 100);
  const joined = Buffer.concat([b1, b2]);
  ok('v3.182 桌面扫描行为：发现 1 本书并发出进度事件；分块读取拼接与原文件逐字节一致，超限/越界返回空串',
    picked === true && data.ok === true && data.files && data.files.length === 1 && data.files[0].name === '分块测试.txt' && data.files[0].size === 600000 &&
    data.skipped && data.truncated === false && !!progress && progress.args[0] === '1' && b1.length === 400000 && b2.length === 200000 && joined.equals(content) && tooBig === '' && outOfRange === '',
    JSON.stringify({ picked, files: data.files, hasProgress: !!progress, b1: b1.length, b2: b2.length, joined: joined.equals(content), tooBig: tooBig.length, outOfRange: outOfRange.length }));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(fail ? `FAILED ${fail}` : 'PASS all');
process.exit(fail ? 1 : 0);
