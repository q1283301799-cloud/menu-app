#!/usr/bin/env node
// v3.184 回归：食材单项成本可编辑（含手动覆盖与持久化/草稿/分享保留）、厨房成本面板 Enter 重入修复、报错日志增强。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { readAutoI18nDicts } from './lib/i18n-auto.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const exists = p => fs.existsSync(path.join(root, p));
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };

const ctx = { window: {}, console };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('android/app/assets/js/ingredient-editor.js'), ctx);
const E = ctx.MenuIngredientEditor || {};
ok('v3.184 新增食材成本编辑模块并注册 window.MenuIngredientEditor',
  exists('android/app/assets/js/ingredient-editor.js') && typeof E.render === 'function' && typeof E.parseCostText === 'function' &&
  E.normalizeCost('12.345') === 12.35 && E.normalizeCost('') === null && E.normalizeCost(-1) === null && E.normalizeCost('abc') === null,
  JSON.stringify(Object.keys(E)));
const p1 = E.parseCostText('0'), p2 = E.parseCostText('12.5'), p3 = E.parseCostText('12.345'), p4 = E.parseCostText(''), p5 = E.parseCostText('-2');
ok('v3.184 成本文本校验：允许 0、整数与最多两位小数，空值为自动，非法/负数拒绝',
  p1.ok && p1.value === 0 && p2.ok && p2.value === 12.5 && !p3.ok && p4.ok && p4.value === null && !p5.ok, JSON.stringify([p1, p2, p3, p4, p5]));

vm.runInContext(read('android/app/assets/js/ingredient-parser.js'), ctx);
const P = ctx.MenuIngredientParser || {};
const pm = P.merge([{ name:'番茄', amount:'2个', cost:5.5 }], [{ name:'鸡蛋', amount:'2个' }], 50);
const pm2 = P.merge([], [{ name:'盐', amount:'少许', cost:0 }], 50);
ok('v3.184 食材解析合并保留已有/新入的合法 cost（含 0），缺省不注入 cost 字段',
  pm.list[0] && pm.list[0].cost === 5.5 && pm.list[0].amount === '2个' && pm.list[1] && !('cost' in pm.list[1]) && pm2.list[0] && pm2.list[0].cost === 0,
  JSON.stringify({ pm: pm.list, pm2: pm2.list }));

const index = read('android/app/assets/index.html');
const dish = ['dish-list.js','dish-form.js','dish-crud.js'].map(f => read('android/app/assets/js/' + f)).join('\n');
const kitchen = ['kitchen-units.js','kitchen-allergens.js','kitchen-inventory-core.js','kitchen-shared.js','kitchen-cost.js','kitchen-cooking.js','kitchen-shopping.js','kitchen-expiry.js','kitchen-ui.js','kitchen-detail.js','kitchen-history.js','kitchen-dashboard.js','kitchen-weekmenu.js','kitchen-v4.js'].map(f => read('android/app/assets/js/' + f)).join('\n');
const parser = read('android/app/assets/js/ingredient-parser.js');
const migration = read('android/app/assets/js/state-migration.js');
const pack = read('android/app/assets/js/menu-pack.js');
const drafts = read('android/app/assets/js/draft-extras.js');
const pi = index.indexOf('/js/ingredient-parser.js'), ei = index.indexOf('/js/ingredient-editor.js'), di = index.indexOf('/js/dish-crud.js');
ok('v3.184 ingredient-editor.js 在 ingredient-parser 之后、dish-crud 之前加载',
  pi > 0 && ei > pi && di > ei, JSON.stringify({ pi, ei, di }));
ok('v3.184 菜品编辑弹窗渲染每项成本输入与成本合计，并传入移除/校验/草稿回调',
  dish.includes('id="ingCostSummary"') && dish.includes('MenuIngredientEditor.render') && dish.includes("summary:$('#ingCostSummary')") &&
  dish.includes('onRemove:i=>{ tempIngredients.splice(i, 1); renderIngredientsInForm();') && dish.includes('onInvalid:msg=>{ toast(msg); }') &&
  dish.includes("$('#fServings').addEventListener('input'") && E.MAX_COST === 999999.99, 'dish-crud wiring');

ok('v3.184 厨房成本计算优先采用单项手动成本，并按份数比例换算',
  kitchen.includes('function manualCostValue(v)') && kitchen.includes('manual:true') && kitchen.includes('round2(manual * factor)') &&
  kitchen.includes('if(detailPriceApplying) return;') && kitchen.includes('if(detailExtrasRendering) return;') && kitchen.includes("sheet.querySelectorAll('#dKitchenExtras')") &&
  !kitchen.includes("const old = qs('#dKitchenExtras'); if(old) old.remove();"), 'kitchen-v4 cost/guard');

ok('v3.184 单项成本随解析合并、状态校验、菜谱包与自动保存草稿保留',
  parser.includes('function keepCost(row, raw)') && parser.includes('list.push(keepCost({ name, amount }, raw))') &&
  migration.includes('row.cost = Math.round(c * 100) / 100') && pack.includes('function cleanCost(x)') && pack.includes('o.cost = c') &&
  drafts.includes("host.querySelector('[data-ing-cost]')") && drafts.includes('o.cost = Math.round(cv * 100) / 100'), 'cost persistence');

const core = read('android/app/assets/js/core-utils.js');
const app = ['app-core.js','core-runtime.js','core-ui.js','core-state.js','appearance-apply.js','cooking-mode.js','core-directory.js','dish-library-config.js','menu-export-import.js','core-update.js','log-panel.js'].map(f=>read('android/app/assets/js/'+f)).join('\n');
ok('v3.184 reportMenuError 写入 error 级与错误历史，记录作用域/来源/页面/版本/重复次数/上下文且节流合并',
  core.includes('function __menuErrorSource(stack)') && core.includes('if (typeof log !== \'undefined\' && log && log.error) log.error(sc + \': \' + msg, detail);') &&
  core.includes("detail['ctx_' + k]") && core.includes('prev.suppressed') && core.includes('window.reportMenuError = reportMenuError;') &&
  !core.includes('window.reportError = reportError;') && core.includes("source: src.source, file: src.file, line: src.line, col: src.col"), 'reporter');
ok('v3.184 报错日志 UI 展示元信息标签与可展开详情，导出 JSON 包含 errorHistory/summary/perf',
  app.includes('function logMetaHtml(l)') && app.includes('function logDetailHtml(l)') && app.includes('<details class="log-details">') &&
  app.includes('appVersion: APP_VERSION_FALLBACK') && app.includes('schemaVersion: 3') &&
  app.includes('errorHistory,') && app.includes('summary: { logs: filtered.length, errors: errorOnly.length, errorHistory: errorHistory.length }') &&
  read('android/app/assets/css/app.css').includes('.log-details') && read('android/app/assets/css/app.css').includes('.ing-edit-cost'), 'log UI');

const audit = read('scripts/code_audit.py');
const tsconfig = read('tsconfig.core.checkjs.json');
const types = read('types/menu-globals-core.d.ts');
ok('v3.184 新模块纳入行数预算（170 行）、checkJs 与全局类型声明',
  audit.includes("'android/app/assets/js/ingredient-editor.js': 170") && tsconfig.includes('android/app/assets/js/ingredient-editor.js') &&
  types.includes('declare var MenuIngredientEditor: any;') && types.includes('reportMenuError(scope: string, err: any, userMessage?: string, context?: any)'), 'gates');

const manual = JSON.parse(read('i18n/manual-overrides.json')).overrides;
const keys = ['成本', '食材成本', '成本合计', '未定价', '单位不匹配', '份量不明', '成本需为 0～999999.99，最多两位小数', '作用域', '来源', '页面', '次数', '查看详情'];
ok('v3.184 新增成本与报错日志文案补齐 7 语言人工校对并重建自动字典',
  keys.every(k => manual[k] && ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'].every(l => manual[k][l])) &&
  (readAutoI18nDicts(root).en || {})['食材成本'] === 'Ingredient cost' && (readAutoI18nDicts(root).ja || {})['成本合计'] === 'コスト合計', 'i18n');

// v3.184 报错逻辑增强：错误分类/指纹/cause 链/面包屑/分组/Markdown 错误报告/安全策略与资源错误/原生崩溃归档
const er = read('android/app/assets/js/error-report.js');
const diag = read('android/app/assets/js/diagnostics.js');
const crash = read('android/app/src/com/dsh/menu/CrashReporter.java');
const mainJava = read('android/app/src/com/dsh/menu/MainActivity.java');
const deskErr = read('desktop/errors.js');
ok('v3.184 新增 error-report.js 结构化错误模块（分类/指纹/cause/面包屑/分组/报告文档）并纳入加载顺序/checkJs/类型/预算',
  exists('android/app/assets/js/error-report.js') && er.includes('window.MenuErrorReport =') &&
  er.includes('function classifyError') && er.includes('function fingerprintOf') && er.includes('function collectCauseChain') &&
  er.includes('function groupErrors') && er.includes('function buildErrorReportMarkdown') &&
  index.indexOf('/js/error-report.js') > 0 && index.indexOf('/js/error-report.js') < index.indexOf('/js/core-utils.js') &&
  tsconfig.includes('android/app/assets/js/error-report.js') && types.includes('declare var MenuErrorReport: any;') &&
  audit.includes("'android/app/assets/js/error-report.js': 360") && er.split('\n').length <= 360, 'v3179 module wiring');

ok('v3.184 reportMenuError 输出指纹/分类/级别/cause 链/面包屑，保留来源定位与节流重复计数',
  core.includes('MenuErrorReport') && core.includes('fingerprint: fp, category: cls.category, severity: cls.severity') &&
  core.includes('detail.causes') && core.includes('getBreadcrumbs(12)') && core.includes("addBreadcrumb('error'"), 'reporter enrichment');

ok('v3.184 全局错误覆盖资源加载失败、CSP 违规与 Promise 拒绝，错误历史展示分组统计并可展开原因/上下文/面包屑',
  app.includes("window.addEventListener('securitypolicyviolation'") && app.includes('function reportResourceError') &&
  app.includes("scope:'resource.error'") === false && app.includes("reportMenuError('resource.error'") &&
  app.includes("reportMenuError('securitypolicyviolation'") && app.includes('log-group-summary') &&
  app.includes('MenuErrorReport.summarize(errorHistory)') && app.includes('MenuErrorReport.buildErrorReportMarkdown'), 'global error coverage');

ok('v3.184 日志 JSON schema v3 含 errorSummary/errorGroups/breadcrumbs/environment/crashLog，Markdown 错误报告导出接入按钮与脱敏',
  app.includes('schemaVersion: 3') && app.includes('errorSummary,') && app.includes('errorGroups,') && app.includes('breadcrumbs,') &&
  app.includes('collectErrorReportData') && app.includes('errorReportDownload') && index.includes('id="errorReportDownload"') &&
  diag.includes('errorGroups') && diag.includes('reportMarkdown') && diag.includes('redactDiagDeep(data, 0)') &&
  read('android/app/assets/css/app.css').includes('.log-group-summary'), 'export schema');

ok('v3.184 Android 崩溃日志包含 schema/时间/进程内存/显示/cause 链/根因/历史归档，并记录 WebView 渲染崩溃',
  crash.includes('reportSchema=3') && crash.includes('timeIso=') && crash.includes('rootCause=') &&
  crash.includes('cause[') && crash.includes('heapMb=') && crash.includes('systemMemMb=') && crash.includes('display=') &&
  crash.includes('appendHistory') && crash.includes('crash-history.txt') && crash.includes('recordRendererCrash') &&
  mainJava.includes('CrashReporter.recordRendererCrash'), 'native crash enrichment');

ok('v3.184 桌面端错误上报增加分类/指纹/cause 链/脱敏与最近错误快照（预算 60 行内）',
  deskErr.includes('function classify') && deskErr.includes('function fingerprint') && deskErr.includes('causes') &&
  deskErr.includes('redact') && deskErr.includes('getRecentErrors') && deskErr.split('\n').length <= 60, 'desktop reporter');

console.log(fail ? `FAILED ${fail}` : 'PASS all');
process.exit(fail ? 1 : 0);