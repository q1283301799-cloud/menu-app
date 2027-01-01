#!/usr/bin/env node
// v3.184 回归：份量换算一致性（成本/营养/库存扣减/缺料汇总）、成本输入与草稿恢复健壮性、布尔成本清洗。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };

const ctx = { window: {}, console };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('android/app/assets/js/ingredient-editor.js'), ctx);
const E = ctx.MenuIngredientEditor || {};
ok('v3.184 成本输出校验拒绝布尔值/数组/十六进制等非金额输入，允许尾随小数点并保持两位小数',
  E.normalizeCost(false) === null && E.normalizeCost(true) === null && E.normalizeCost([]) === null && E.normalizeCost('0x10') === null &&
  E.normalizeCost('12.345') === 12.35 && E.parseCostText('12.').ok && E.parseCostText('12.').value === 12 &&
  !E.parseCostText('12.345').ok && !E.parseCostText('-1').ok, JSON.stringify({ f:E.normalizeCost(false), a:E.normalizeCost([]), t:E.parseCostText('12.') }));

vm.runInContext(read('android/app/assets/js/ingredient-parser.js'), ctx);
const P = ctx.MenuIngredientParser || {};
const pm = P.merge([{ name:'番茄', amount:'2个', cost:false }], [{ name:'盐', amount:'1克', cost:true }, { name:'糖', amount:'1克', cost:'2.50' }, { name:'油', amount:'1克', cost:'1e2' }], 50);
const by = Object.fromEntries(pm.list.map(x => [x.name, x]));
ok('v3.184 食材解析合并只保留数字/数字字符串成本，布尔 true/false 与科学计数法字符串不写入',
  !('cost' in (by['番茄'] || {})) && !('cost' in (by['盐'] || {})) && by['糖'] && by['糖'].cost === 2.5 && by['油'] && !('cost' in by['油']), JSON.stringify(pm.list));

const editor = read('android/app/assets/js/ingredient-editor.js');
const kitchen = ['kitchen-units.js','kitchen-allergens.js','kitchen-inventory-core.js','kitchen-shared.js','kitchen-cost.js','kitchen-cooking.js','kitchen-shopping.js','kitchen-expiry.js','kitchen-ui.js','kitchen-detail.js','kitchen-history.js','kitchen-dashboard.js','kitchen-weekmenu.js','kitchen-v4.js'].map(f => read('android/app/assets/js/' + f)).join('\n');
const migration = read('android/app/assets/js/state-migration.js');
const pack = read('android/app/assets/js/menu-pack.js');
const draft = read('android/app/assets/js/draft-extras.js');
ok('v3.184 成本输入改用文本+decimal 键盘，避免浏览器对 "12." 中间态清空 value 导致成本丢失',
  editor.includes('type="text" inputmode="decimal" autocomplete="off" data-ing-cost=') && !editor.includes('type="number" inputmode="decimal" min="0"'),
  'ingredient-editor input');
ok('v3.184 编辑台成本合计按表单基准份量计算，不因修改基准份数字段而错乘份数系数',
  editor.includes("inv.dishCost({ ingredients:list, servings:sv, defaultServings:sv }, sv)"), 'summary base');

const idxCost = kitchen.indexOf('function dishCost(dish, servings)');
const idxNut = kitchen.indexOf('function dishNutrition(dish, servings)');
const idxCook = kitchen.indexOf('function afterCook(dish, servings)');
const costBlock = kitchen.slice(idxCost, idxNut), nutBlock = kitchen.slice(idxNut, idxNut + 1500), cookBlock = kitchen.slice(idxCook, idxCook + 600);
ok('v3.184 dishCost 以菜谱基准份量 servings 为分母，支持 target/defaultServings 回退，手动成本随目标份量等比缩放',
  costBlock.includes("const base = Math.max(1, Number(dish.servings) || 2);") && costBlock.includes("const sv = Math.max(1, Number(servings) || Number(dish.defaultServings) || base);") && kitchen.includes('const manual = manualCostValue(ing && ing.cost);') && kitchen.includes('function manualCostValue(v)'), 'dishCost');
ok('v3.184 dishNutrition 以 servings 为基准并真正应用份数系数，切换目标份量后每份营养保持稳定',
  nutBlock.includes("const base = Math.max(1, Number(dish.servings) || 2);") && nutBlock.includes('p.grams * factor / 100'), 'dishNutrition');
ok('v3.184 库存扣减 afterCook 以 servings 为基准、目标份量回退 defaultServings，并按比例扣减食材',
  cookBlock.includes("const baseS = Math.max(1, Number(dish.servings) || 2);") && cookBlock.includes('Number(servings) || Number(dish.defaultServings) || baseS'), 'afterCook');
const detailBlock = kitchen.slice(kitchen.indexOf('function detailExtrasHtml(dish)'), kitchen.indexOf('let lastDetailDishId'));
ok('v3.184 详情成本/营养面板使用统一的当前份量，显示的人份与总成本、每份成本一致',
  detailBlock.includes('const sv = Math.max(1, Math.min(20, Number(dish.defaultServings) || Number(dish.servings) || 2));') && detailBlock.includes('dishCost(dish, sv)') && detailBlock.includes('dishNutrition(dish, sv)') && detailBlock.includes('${sv} 人份'), 'detailExtras');
const idxWeek = kitchen.indexOf('function weekShortage(dates)');
const weekBlock = kitchen.slice(idxWeek, kitchen.indexOf('function injectSmartWeekExtras()'));
ok('v3.184 周菜单缺料汇总按目标份量/基准份量缩放，并把克/千克/斤与毫升/升归一到 g/ml 后合并统计',
  weekBlock.includes('const factor = targetS / baseS;') && weekBlock.includes("'mass' ? 'g' : nu && nu.dim === 'vol' ? 'ml' : pa.unit") && weekBlock.includes('qty * factor'), 'weekShortage');
ok('v3.184 看板做菜成本使用历史份数并回退 defaultServings/servings，不再把缺省份量算错',
  kitchen.includes('dishCost(d, c.servings || d.defaultServings || d.servings || 2)'), 'boardStats');
ok('v3.184 状态校验与菜谱包清洗同步拒绝布尔/非数字字符串成本',
  migration.includes("/^\\d+(?:\\.\\d+)?$/.test(v.trim())") && migration.includes("typeof v === 'number'") &&
  pack.includes("typeof v === 'string' && /^\\d+(?:\\.\\d+)?$/.test(v.trim())"), 'cost cleaners');

ok('v3.184 自动保存草稿优先读取编辑台规范食材（含合法成本），并保存 editId 与磁盘视频引用',
  draft.includes('function draftIngredients()') && draft.includes("typeof tempIngredients !== 'undefined'") && draft.includes('window.MenuIngredientEditor.normalizeCost') &&
  draft.includes("editId:(typeof editId !== 'undefined' && editId) ? editId : ''") && draft.includes("const v = (typeof tempVideo !== 'undefined' && tempVideo && tempVideo.url)") &&
  draft.includes('originalVideoUrl:ov'), 'draft capture');
ok('v3.184 崩溃恢复提示按草稿 editId 以编辑模式打开菜品，不再另存为重复菜品',
  draft.includes('const dishId = s.payload.editId || null;') && draft.includes('MenuDish.openForm(dishId, s.payload)') && draft.includes('else openForm(dishId, s.payload)'), 'offerRecovery');

const runner = read('tests/run-headless-tests.mjs'), ci = read('.github/workflows/ci.yml'), rel = read('.github/workflows/release.yml');
ok('v3.184 新静态/浏览器回归接入无头测试入口、CI 与 Release 工作流',
  runner.includes('feat-v3171-3171.mjs') && ci.includes('node tests/feat-v3171-test.mjs') && rel.includes('node tests/feat-v3171-test.mjs'), 'wiring');

console.log(fail ? `FAILED ${fail}` : 'PASS all');
process.exit(fail ? 1 : 0);
