#!/usr/bin/env node
// v3.183 回归：食材文字一键识别（名称+数量解析、合并去重、菜品编辑弹窗接入、导入解析复用、i18n）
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
vm.runInContext(read('android/app/assets/js/ingredient-parser.js'), ctx);
const P = ctx.MenuIngredientParser || {};
const parse = (s, o) => (typeof P.parse === 'function' ? P.parse(s, o) : []);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

ok('v3.183 共享食材解析模块存在并注册到 window.MenuIngredientParser',
  exists('android/app/assets/js/ingredient-parser.js') && typeof P.parse === 'function' && typeof P.merge === 'function' && typeof P.bindDishEditor === 'function' &&
  P.MAX_ITEMS === 50 && P.MAX_NAME === 50 && P.MAX_AMOUNT === 30 && P.MAX_TEXT === 4000, JSON.stringify(Object.keys(P)));

const basic = parse('番茄2个，鸡蛋3个；盐少许\n- 葱姜蒜 适量\n生抽：1勺\n老抽: 适量');
ok('v3.183 换行/逗号/顿号/分号、项目符号、冒号与粘连格式均可识别名称和用量',
  eq(basic, [
    { name: '番茄', amount: '2个' }, { name: '鸡蛋', amount: '3个' }, { name: '盐', amount: '少许' },
    { name: '葱姜蒜', amount: '适量' }, { name: '生抽', amount: '1勺' }, { name: '老抽', amount: '适量' }
  ]), JSON.stringify(basic));

const units = parse('500g牛肉\n2个鸡蛋\n1/2个洋葱\n半个柠檬\n2-3根葱\n两个番茄\n三文鱼 200克\n五花肉 500g\n牛奶 250ml\n油 1 1/2杯\n盐 1个半\n盐 一小勺');
ok('v3.183 支持前后缀用量、分数/范围/中文数字/半单位及常见中英文单位',
  units.some(x => x.name === '牛肉' && x.amount === '500g') && units.some(x => x.name === '鸡蛋' && x.amount === '2个') &&
  units.some(x => x.name === '洋葱' && x.amount === '1/2个') && units.some(x => x.name === '柠檬' && x.amount === '半个') &&
  units.some(x => x.name === '葱' && x.amount === '2-3根') && units.some(x => x.name === '番茄' && x.amount === '两个') &&
  units.some(x => x.name === '三文鱼' && x.amount === '200克') && units.some(x => x.name === '五花肉' && x.amount === '500g') &&
  units.some(x => x.name === '牛奶' && x.amount === '250ml') && units.some(x => x.name === '油' && x.amount === '1 1/2杯') &&
  units.some(x => x.name === '盐' && x.amount === '1个半'), JSON.stringify(units));

const shared = parse('葱、姜、蒜各适量\n盐和胡椒各少许\n鸡蛋、番茄各2个\n土豆、胡萝卜 2个\n西红柿、茄子 适量');
ok('v3.183 支持「各/和/顿号」共享用量拆成多条食材',
  eq(shared, [
    { name: '葱', amount: '适量' }, { name: '姜', amount: '适量' }, { name: '蒜', amount: '适量' },
    { name: '盐', amount: '少许' }, { name: '胡椒', amount: '少许' },
    { name: '鸡蛋', amount: '2个' }, { name: '番茄', amount: '2个' },
    { name: '土豆', amount: '2个' }, { name: '胡萝卜', amount: '2个' },
    { name: '西红柿', amount: '适量' }, { name: '茄子', amount: '适量' }
  ]), JSON.stringify(shared));

const notes = parse('番茄（去皮切块）2个\n鸡胸肉（约200克）\n鸡蛋（2个）\n八角（大料）2个\n番茄 2个（切块）\n1. 土豆 200g\n2、青椒 1个\n① 盐 少许\n主料：番茄2个');
ok('v3.183 括号备注/列表序号/分组标题容错，且主料前缀被剥离',
  eq(notes, [
    { name: '番茄', amount: '2个' }, { name: '鸡胸肉', amount: '约200克' }, { name: '鸡蛋', amount: '2个' },
    { name: '八角', amount: '2个' }, { name: '土豆', amount: '200g' }, { name: '青椒', amount: '1个' }, { name: '盐', amount: '少许' }
  ]), JSON.stringify(notes));

const steps = parse('第1步 番茄切块\n油热后加入鸡蛋翻炒\n1. 番茄切块，鸡蛋打散\n锅里放油\n炒面 200g\n番茄 2个');
ok('v3.183 粘贴整段做法时跳过步骤口令，不把步骤误识别为食材；带明确用量的「炒面」保留',
  eq(steps, [{ name: '炒面', amount: '200g' }, { name: '番茄', amount: '2个' }]), JSON.stringify(steps));

const meta = parse('菜名：番茄炒蛋\n分类：家常菜\n食材：番茄2个\n步骤：番茄切块，鸡蛋打散\n小贴士：少放盐\n鸡蛋 3个');
ok('v3.183 整段菜谱粘贴时跳过菜名/分类/步骤/小贴士等元信息行，只提取食材',
  eq(meta, [{ name: '番茄', amount: '2个' }, { name: '鸡蛋', amount: '3个' }]), JSON.stringify(meta));

const dedupe = parse('鸡蛋 2个\n鸡蛋 3个\n番茄\n番茄 2个\n牛奶 适量');
ok('v3.183 解析结果按名称去重并优先保留已识别出的用量',
  eq(dedupe, [{ name: '鸡蛋', amount: '2个' }, { name: '番茄', amount: '2个' }, { name: '牛奶', amount: '适量' }]), JSON.stringify(dedupe));

const m1 = P.merge([{ name: '番茄', amount: '' }, { name: '鸡蛋', amount: '2个' }], [{ name: '番茄', amount: '3个' }, { name: '鸡蛋', amount: '4个' }, { name: '盐', amount: '少许' }], 50);
ok('v3.183 合并逻辑：空用量补全、同名重复跳过、新食材追加，不修改原数组',
  m1.added === 1 && m1.updated === 1 && m1.skipped === 1 && m1.truncated === 0 &&
  eq(m1.list, [{ name: '番茄', amount: '3个' }, { name: '鸡蛋', amount: '2个' }, { name: '盐', amount: '少许' }]), JSON.stringify(m1));

const many = Array.from({ length: 55 }, (_, i) => '食材' + String.fromCharCode(0x4e00 + i) + ' ' + (i + 1) + '个').join('\n');
const parsedMany = parse(many);
const m2 = P.merge([], parsedMany, 50);
ok('v3.183 超出 50 条上限时截断并统计 truncated，名称/用量分别限制 50/30 字',
  parsedMany.length === 55 && m2.added === 50 && m2.truncated === 5 && m2.list.length === 50 &&
  parse('超长食材名称'.repeat(20) + ' 2个')[0].name.length === 50, JSON.stringify({ parsed: parsedMany.length, added: m2.added, truncated: m2.truncated }));

const empty = parse('油热后加入鸡蛋翻炒\n锅里放油');
ok('v3.183 空白/纯步骤文字返回空数组而不抛错',
  Array.isArray(parse('')) && parse('').length === 0 && parse('   \n\n').length === 0 && empty.length === 0, JSON.stringify(empty));

const index = read('android/app/assets/index.html');
const dish = ['dish-list.js','dish-form.js','dish-crud.js'].map(f => read('android/app/assets/js/' + f)).join('\n');
const recipeImport = read('android/app/assets/js/recipe-import.js');
const menuV3114 = read('android/app/assets/js/menu-v3114.js');
const ipos = index.indexOf('/js/ingredient-parser.js');
ok('v3.183 菜品编辑弹窗接入多行文本框+一键识别按钮，脚本在 dish-crud 及导入模块之前加载',
  ipos > 0 && index.indexOf('/js/dish-crud.js') > ipos && index.indexOf('/js/recipe-import.js') > ipos && index.indexOf('/js/menu-v3114.js') > ipos &&
  dish.includes('id="ingParseBox"') && dish.includes('bindIngredientTextParser()') &&
  dish.includes('MenuIngredientParser.bindDishEditor') && dish.includes('setList:list=>{ tempIngredients = list; }') &&
  recipeImport.includes('MenuIngredientParser.parse') && menuV3114.includes('MenuIngredientParser.parse') &&
  !recipeImport.includes('function parseIngredients(value){\n    return splitList(value).map'), 'wiring');

const manual = JSON.parse(read('i18n/manual-overrides.json'));
const keys = ['一键识别并添加', '请先粘贴或输入食材文字', '没有识别到食材，请检查文字格式', '识别完成：新增 {added} 条，补全 {updated} 条，跳过 {skipped} 条，超限 {truncated} 条'];
ok('v3.183 新增界面与提示文案均已补齐 7 语言人工校对',
  keys.every(k => manual.overrides[k] && ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'].every(l => manual.overrides[k][l])) &&
  (readAutoI18nDicts(root).en || {})['一键识别并添加'] === 'Recognize & Add All', 'i18n');

const audit = read('scripts/code_audit.py');
const tsconfig = read('tsconfig.core.checkjs.json');
ok('v3.183 新模块纳入行数预算（360 行）与 checkJs 类型检查门禁',
  audit.includes("'android/app/assets/js/ingredient-parser.js': 360") && tsconfig.includes('android/app/assets/js/ingredient-parser.js') &&
  read('types/menu-globals-core.d.ts').includes('declare var MenuIngredientParser: any;'), 'gates');

console.log(fail ? `FAILED ${fail}` : 'PASS all');
process.exit(fail ? 1 : 0);
