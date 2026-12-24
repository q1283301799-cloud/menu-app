#!/usr/bin/env node
// v3.156 搜索与导入增强回归：全拼/别名/错别字容错 + 字段映射 + 重复策略 + 失败行报告
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const js = rel => fs.readFileSync(path.join(root, 'android/app/assets/js', rel), 'utf8');
let fail = 0; const ok = (n,c,d='') => { console.log((c?'PASS ':'FAIL ')+n+(c?'':' :: '+d)); if(!c) fail++; };

const sc = { window: {} }; vm.createContext(sc); vm.runInContext(js('search-utils.js'), sc);
const S = sc.window.MenuSearch;
ok('全拼匹配：土豆炖牛肉 ← tudou', S.scoreText('土豆炖牛肉','tudou') === S.scoreDetailed('土豆炖牛肉','tudou').score && S.scoreText('土豆炖牛肉','tudou') > 0, String(S.scoreText('土豆炖牛肉','tudou')));
ok('别名匹配：番茄炒蛋 ← 西红柿', S.scoreText('番茄炒蛋','西红柿') >= 90, String(S.scoreText('番茄炒蛋','西红柿')));
ok('错别字容错：糖醋排骨 ← 糖错排骨', S.scoreText('糖醋排骨','糖错排骨') > 0, String(S.scoreText('糖醋排骨','糖错排骨')));
ok('全拼/别名权重低于精确匹配', S.scoreText('番茄炒蛋','番茄炒蛋') > S.scoreText('番茄炒蛋','西红柿') && S.scoreText('番茄炒蛋','西红柿') > S.scoreText('糖醋排骨','糖错排骨'));

const ctx = { window: {}, document: { getElementById: () => null }, console,
  state: { dishes: [{ id:'d1', name:'番茄炒蛋', rating:4, favorite:true, cookCount:2 }] },
  uid: () => 'x', validateDish: d => d, esc: s => String(s) };
vm.createContext(ctx); vm.runInContext(js('recipe-import.js'), ctx);
const I = ctx.window.MenuRecipeImport;
ok('导入模块导出字段映射/重复策略/失败报告', !!I && Array.isArray(I.DUPLICATE_POLICIES) && I.DUPLICATE_POLICIES.includes('overwrite') && !!I.FIELD_LABELS);
const csv = '菜名,分类,食材,耗时,难度,份量,链接,标签,做法\n番茄炒蛋,家常,鸡蛋;番茄,10,1,2,,快手,炒\n土豆炖牛肉,肉菜,牛肉;土豆,60,2,4,,,炖\n';
const parsed = I.parseCsv(csv, {});
ok('CSV 正常解析 2 条并自动映射字段', parsed.dishes.length === 2 && parsed.dishes[0].name === '番茄炒蛋' && parsed.dishes[0].cookMinutes === 10, JSON.stringify(parsed.dishes[0]));
const parsedOverride = I.parseCsv('标题,类别,原料\n番茄炒蛋,家常,鸡蛋;番茄\n', { name: '标题', cat: '类别' });
ok('字段映射覆盖生效（标题→菜名，类别→分类）', parsedOverride.dishes.length === 1 && parsedOverride.dishes[0].name === '番茄炒蛋' && parsedOverride.dishes[0].cat === '家常', JSON.stringify(parsedOverride.dishes[0]));
let r = I.importParsed(parsed, { duplicatePolicy: 'skip' });
ok('重复策略 skip 跳过同名', r.skipped === 1 && r.added === 1, JSON.stringify(r));
ctx.state.dishes = [{ id:'d1', name:'番茄炒蛋', rating:4, favorite:true, cookCount:2 }];
r = I.importParsed(parsed, { duplicatePolicy: 'overwrite' });
ok('重复策略 overwrite 保留 id/评分并覆盖', ctx.state.dishes.length === 2 && ctx.state.dishes.some(d=>d.id==='d1' && d.rating===4 && d.cookMinutes===10), JSON.stringify(r));
ctx.state.dishes = [{ id:'d1', name:'番茄炒蛋', rating:4, favorite:true, cookCount:2 }];
r = I.importParsed(parsed, { duplicatePolicy: 'rename' });
ok('重复策略 rename 生成 (导入2)', ctx.state.dishes.some(d=>d.name === '番茄炒蛋 (导入2)'), JSON.stringify(ctx.state.dishes.map(d=>d.name)));
const badParsed = { dishes: [], failedItems: [{ row: 3, name: '', reason: '缺少菜名' }] };
ok('失败行报告可导出 CSV 文本', I.failedReportText(badParsed).includes('缺少菜名') && I.failedReportText(badParsed).includes('"3"'), I.failedReportText(badParsed));
if (fail) { console.error('search/import tests failed: ' + fail); process.exit(1); }
console.log('PASS search/import enhancement (' + 10 + ' checks)');
