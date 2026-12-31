#!/usr/bin/env node
// v3.157 桌面 / Android 行为级 parity：同一共享纯函数在两种平台桥接下输出一致，且关键平台桥接能力存在
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const js = f => fs.readFileSync(path.join(root, 'android/app/assets/js/' + f), 'utf8');
let fail = 0; const ok = (n, c, d='') => { console.log((c?'PASS ':'FAIL ')+n+(c?'':' :: '+d)); if(!c) fail++; };
function makeSandbox(kind) {
  const win = { AndroidBridge: kind === 'android' ? { getDeviceAbi:()=> 'arm64-v8a', saveFileEx:()=>true, startP2PMagnet:()=>true } : undefined,
    desktopApi: kind === 'desktop' ? { saveBackupToDocument:async()=>({ok:true}), saveDiaryPhoto:async()=>({ok:true}), saveWallPhoto:async()=>({ok:true}) } : undefined };
  const doc = { readyState:'loading', addEventListener(){}, getElementById(){ return null; }, querySelector(){ return null; }, querySelectorAll(){ return []; } };
  const sb = { window:win, document:doc, console, setTimeout, clearTimeout, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error };
  sb.globalThis = sb; vm.createContext(sb);
  for (const f of ['sanitize-utils.js', 'search-utils.js', 'recipe-import.js']) vm.runInContext(js(f), sb, { filename:f });
  return sb;
}
const A = makeSandbox('android'), D = makeSandbox('desktop');
const run = sb => ({
  search: sb.window.MenuSearch.searchDishes ? null : null,
  score: [sb.window.MenuSearch.scoreText('土豆炖牛肉', 'tudou'), sb.window.MenuSearch.scoreText('番茄炒蛋', '西红柿'), sb.window.MenuSearch.scoreText('糖醋排骨', '糖错排骨')],
  match: [sb.window.MenuSearch.matchText('番茄炒蛋', '西红柿'), sb.window.MenuSearch.matchText('土豆炖牛肉', 'td')],
  sanitize: [sb.window.MenuSanitize.safeFileName('../a/b:c?.txt', 'x'), sb.window.MenuSanitize.safeRelativePath('../../etc/passwd'), sb.window.MenuSanitize.truncate('a\u0000b<c>', 20)],
  csv: (()=>{ try { const p = sb.window.MenuRecipeImport.parseCsv('菜名,分类,食材,耗时\n番茄炒蛋,家常,番茄;鸡蛋,10\n,家常,土豆,10'); return { n:p.dishes.length, names:p.dishes.map(x=>x.name), errs:p.errors.map(e=>e.row) }; } catch(e){ return { err:String(e.message) }; } })(),
  md: (()=>{ try { const p = sb.window.MenuRecipeImport.parseMarkdown('# 土豆炖牛肉\n分类：肉菜\n- 土豆 2个\n- 牛肉 500g\n做法：\n1. 炖煮 40 分钟'); return { n:p.dishes.length, name:p.dishes[0] && p.dishes[0].name }; } catch(e){ return { err:String(e.message) }; } })(),
  report: sb.window.MenuRecipeImport.failedReportText({ failedItems:[{ row:3, name:'坏行', reason:'耗时无效' }] }),
  policies: sb.window.MenuRecipeImport.DUPLICATE_POLICIES
});
const ra = run(A), rd = run(D);
ok('搜索评分/别名/全拼/错别字在桌面与 Android 行为一致且命中', JSON.stringify(ra.score) === JSON.stringify(rd.score) && ra.score[0] > 0 && ra.score[1] > 0 && ra.score[2] > 0, JSON.stringify({ a: ra.score, d: rd.score }));
ok('搜索匹配在桌面与 Android 行为一致', JSON.stringify(ra.match) === JSON.stringify(rd.match) && ra.match.every(Boolean), JSON.stringify(ra.match));
ok('净化工具在桌面与 Android 行为一致且拒绝越界路径/控制字符', JSON.stringify(ra.sanitize) === JSON.stringify(rd.sanitize) && ra.sanitize[1] === '' && !/[\u0000-\u001F]/.test(ra.sanitize[2]), JSON.stringify(ra.sanitize));
ok('CSV 解析（含失败行报告）在桌面与 Android 行为一致', JSON.stringify(ra.csv) === JSON.stringify(rd.csv) && ra.csv.n === 1 && ra.csv.errs.includes(3), JSON.stringify(ra.csv));
ok('Markdown 解析在桌面与 Android 行为一致', JSON.stringify(ra.md) === JSON.stringify(rd.md) && ra.md.n === 1 && ra.md.name === '土豆炖牛肉', JSON.stringify(ra.md));
ok('失败行 CSV 报告与重复策略一致', ra.report === rd.report && ra.report.includes('耗时无效') && JSON.stringify(ra.policies) === JSON.stringify(['skip','overwrite','rename']));
// 桌面桥与 Android 桥存在性（真实模块）
const preload = fs.readFileSync(path.join(root, 'desktop/preload.js'), 'utf8');
const index = fs.readFileSync(path.join(root, 'android/app/assets/index.html'), 'utf8');
ok('桌面端备份/日记/成果墙桥接存在', ['saveBackupToDocument','saveDiaryPhoto','saveWallPhoto'].every(n => preload.includes(n + ':')));
ok('Android 端共享模块与原生桥一致加载', ['backup-domain.js','file-migration.js','wall-module.js','diary-module.js','recipe-import.js','search-utils.js','sanitize-utils.js','book-library.js','book-text-extract.js','book-module.js'].every(f => index.includes('/js/' + f)));
process.exit(fail ? 1 : 0);
