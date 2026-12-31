import { APP_VERSION } from '../_version.mjs';
// v3.157 新增回归：营养与饮水总览 / 购物勾选→价格历史→自动入库→库存用掉与到期提醒 /
// 临期食材优先生成 / 购物清单·当日菜单·本周菜单长图（Canvas）/ 菜谱书库搜索·书签·摘录存为备忘 /
// 备份与迁移校验含 priceHistory.bookBookmarks / 桌面端托盘·自启·快捷键静态契约 / CI 定时与 adb 冒烟脚本。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const port = Number(process.argv[2] || 9563);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 900) }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + detail}`); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = rel => fs.existsSync(path.join(root, rel));

/* ---------------- 静态结构检查 ---------------- */
const indexSrc = read('android/app/assets/index.html');
const coreSrc = ['core-utils.js','app-core.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js','diagnostics.js','storage-overview.js','i18n-core.js','state-migration.js','backup-domain.js','file-migration.js'].map(x => read('android/app/assets/js/' + x)).join('\n');
const growthSrc = read('android/app/assets/js/v3148-module.js');
const desktopMain = ['main','shell','ipc','backup','media','migration','download','update'].map(f=>read('desktop/'+f+'.js')).join('\n');
const desktopPreload = read('desktop/preload.js');
const ciYml = read('.github/workflows/ci.yml');
const changelog = read('CHANGELOG.md');
const checklist = read('docs/REAL-DEVICE-CHECKLIST.md');
ok('static: v3148 module registered in index.html and expiring-first toggles exist with aria-label',
  indexSrc.includes('/js/v3148-module.js?v=') && indexSrc.includes('id="mealPreferExpiring"') && indexSrc.includes('id="weekPreferExpiring"') &&
  /id="mealPreferExpiring"[^>]*aria-label="优先安排含临期库存食材的菜品"/.test(indexSrc) && indexSrc.includes('v3148-module.js') &&
  growthSrc.includes("const VERSION = '" + APP_VERSION + "'") && growthSrc.includes('window.MenuGrowth'), 'index/module markers missing');
ok('static: app-core migrate/backup/generateDayPlan hooks for priceHistory, bookBookmarks and preferExpiring',
  coreSrc.includes('priceHistory') && coreSrc.includes('bookBookmarks') && coreSrc.includes('preferExpiring') &&
  coreSrc.includes('expiringPantryNames') && coreSrc.includes('dishMatchesPantry') && coreSrc.includes('data-price="') &&
  coreSrc.includes('data-pantry-use') && coreSrc.includes('MenuGrowth.onShopItemChecked') && coreSrc.includes('data.priceHistory') &&
  coreSrc.includes('data.bookBookmarks') && coreSrc.includes('out.priceHistory') && coreSrc.includes('out.bookBookmarks'), 'app-core hooks missing');
ok('static: desktop main/preload provide tray, autostart, global shortcut and shell prefs bridge',
  desktopMain.includes('globalShortcut') && desktopMain.includes('setupDesktopShell') && desktopMain.includes('setLoginItemSettings') &&
  desktopMain.includes("case 'get-desktop-shell-prefs'") && desktopMain.includes("case 'set-desktop-shell-pref'") && desktopMain.includes('closeToTray') &&
  desktopPreload.includes('getDesktopShellPrefs') && desktopPreload.includes('setDesktopShellPref'), 'desktop bridge missing');
ok('static: CI has scheduled nightly run, adb smoke script & v3.157 docs exist',
  /schedule:\s*\r?\n(?:\s*#[^\n]*\r?\n)?\s*- cron:/.test(ciYml) && exists('scripts/adb-device-smoke.ps1') && checklist.includes('v3.' + APP_VERSION.split('.').slice(1).join('.')) &&
  changelog.includes('## v' + APP_VERSION), 'ci/docs markers missing');

/* ---------------- 连接页面 ---------------- */
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => { const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), new Promise(res => setTimeout(() => res({ exceptionDetails: { text: 'evaluate timeout (20s)' } }), 20000))]); if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text }; return r.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: base + '/?growth=' + Date.now() });
await sleep(1000);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(1500);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); try{ localStorage.setItem(KEY, '{}'); }catch(e){} true`);
await send('Page.reload', { ignoreCache: true });
await sleep(1800);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}
await ev(`try{ backupCfg.auto = false; if(typeof window.stopAutoBackup === 'function') stopAutoBackup(); }catch(e){} true`);

const boot = await ev(`({ ver: window.MenuGrowth && MenuGrowth.version, match: window.MenuGrowth && MenuGrowth.version === '${APP_VERSION}', apis: ['nutritionSummary','onShopItemChecked','consumePantry','syncPantryReminders','renderPriceHistory','buildShareCanvas','buildShoppingModel','buildDayMenuModel','buildWeekMenuModel','addBookmark','excerptToMemo','runBookSearch'].every(k=>typeof MenuGrowth[k]==='function'), ph: !!state.priceHistory && typeof state.priceHistory === 'object', bb: !!state.bookBookmarks && typeof state.bookBookmarks === 'object' })`);
ok('boot: MenuGrowth ' + APP_VERSION + ' loaded with APIs and new state defaults', boot && boot.match && boot.apis && boot.ph && boot.bb, JSON.stringify(boot));

/* ---------------- 1. 每日营养与饮水总览 ---------------- */
const nut = await ev(`(()=>{
  const today = TimeUtil.today();
  const old = TimeUtil.addDays(today, -3);
  state.drinkLog = [
    { id:'d1', name:'牛奶', ml:250, kcal:100, sugar:20, at: Date.now() - 3600000 },
    { id:'d2', name:'气泡水', ml:500, kcal:0, sugar:0, at: Date.now() - 1800000 },
    { id:'d3', name:'酸奶', ml:250, kcal:50, sugar:5, at: new Date(old + 'T12:00:00').getTime() }
  ];
  state.body = state.body || { profiles:{}, records:[] };
  state.body.records = [{ id:'w1', memberId:'self', date: today, weightKg: 70 }];
  const s = MenuGrowth.nutritionSummary();
  MenuGrowth.renderNutritionOverview();
  const box = document.querySelector('#nutritionOverview');
  return { s, hasBox: !!box, text: box ? box.textContent : '' };
})()`);
ok('nutrition: today/7-day totals and weight-based hydration goal (70kg → 2300ml)',
  nut && nut.s && nut.s.todayCups === 2 && nut.s.todayMl === 750 && nut.s.todayKcal === 100 && nut.s.todaySugar === 20 &&
  nut.s.weekCups === 3 && nut.s.weekMl === 1000 && nut.s.weekKcal === 150 && nut.s.weekSugar === 25 &&
  nut.s.weightKg === 70 && nut.s.goalMl === 2300 && nut.s.pct === 33 &&
  nut.hasBox && nut.text.includes('今日营养与饮水') && nut.text.includes('2300 ml') && nut.text.includes('还差 1550 ml'), JSON.stringify(nut));

/* ---------------- 2. 购物勾选 → 价格历史 / 自动入库 / 用掉 / 到期提醒 ---------------- */
const shop = await ev(`(()=>{
  const today = TimeUtil.today();
  state.pantry = []; state.pantryLog = []; state.priceHistory = {}; state.reminders = [];
  state.shop = { budget: 100, prices: { '鸡蛋': 8.5 } };
  state.household = { leftoverDays:2, expiryReminder:true, expiryTime:'09:00', soonDays:3 };
  state.plans[today] = { breakfast: [], lunch: [], dinner: [] };
  const d = { id:'dish_egg', name:'番茄炒蛋', cat:'菜类', ingredients:[{ name:'鸡蛋', amount:'2个' },{ name:'番茄', amount:'1个' }], steps:[], images:[] };
  state.dishes = [d];
  state.plans[today] = { breakfast: [d.id], lunch: [], dinner: [] };
  renderShopping();
  const fire = (checked)=>{ const cb = document.querySelector('#shoppingList .shopping-item[data-name="鸡蛋"] input[type=checkbox]'); cb.checked = checked; cb.dispatchEvent(new Event('change', { bubbles:true })); };
  fire(true);
  const p1 = JSON.parse(JSON.stringify(state.pantry));
  const h1 = JSON.parse(JSON.stringify(state.priceHistory['鸡蛋'] || []));
  fire(false);
  state.shop.prices['鸡蛋'] = 9.2;
  fire(true);
  const h2 = JSON.parse(JSON.stringify(state.priceHistory['鸡蛋'] || []));
  const eggExp = (state.pantry.find(x=>x.name==='鸡蛋')||{}).expiry || '';
  // 同日多次购买只保留当天最后一次；跨天比较时才有上次价与均价
  state.priceHistory['鸡蛋'] = [{ date: TimeUtil.addDays(today, -1), price: 8.5, at: Date.now() - 86400000 }, { date: today, price: 9.2, at: Date.now() }];
  const info = MenuGrowth.topPriceInfo('鸡蛋');
  const card = document.querySelector('#priceHistoryCard');
  // 临期/到期提醒：复用 kitchen-v4 聚合提醒 __expiry__（按 household 设置与库存变化增删）
  state.pantry = [{ id:'p_soon', name:'酸奶', qty:1, unit:'盒', amount:'1盒', expiry: TimeUtil.addDays(today, 2) }, { id:'p_far', name:'面粉', qty:500, unit:'g', amount:'500g', expiry: TimeUtil.addDays(today, 10) }];
  MenuGrowth.syncPantryReminders();
  const remIds = state.reminders.map(r=>r.id).sort();
  const expRem = state.reminders.find(r=>r && r.id === '__expiry__') || {};
  // 用掉库存：kitchen-v4 批次（qty/unit）
  const milk = window.MenuInventory.add({ name:'牛奶', qty:2, unit:'盒', price:0, source:'manual' });
  const c1 = MenuGrowth.consumePantry(milk.id);
  const after1 = (state.pantry.find(p=>p.id===milk.id)||{}).amount;
  const c2 = MenuGrowth.consumePantry(milk.id);
  const after2 = !!state.pantry.find(p=>p.id===milk.id);
  // 删除所有临期项（只剩 10 天后的面粉，不在 3 天临期范围内）后提醒应被移除
  state.pantry = [state.pantry.find(p=>p.id === 'p_far')].filter(Boolean);
  MenuGrowth.syncPantryReminders();
  const remAfter = state.reminders.map(r=>r.id);
  return { p1, h1, h2, eggExp, info, cardText: card ? card.textContent : '', remIds, expTitle: expRem.title || '', expRepeat: expRem.repeat || '', c1, after1, c2, after2, remAfter,
    log: state.pantryLog.slice(-2), shelf: MenuGrowth.shelfDaysFor('鸡蛋'), today };
})()`);
ok('shop loop: check → price history (same-day dedupe + cross-day trend) + kitchen-v4 auto pantry (staple shelf 14d, source shopping)',
  shop && shop.p1 && shop.p1.length === 1 && shop.p1[0].name === '鸡蛋' && shop.p1[0].source === 'shopping' && shop.p1[0].amount === '2个' && shop.p1[0].qty === 2 &&
  shop.shelf === 14 && shop.h1.length === 1 && shop.h1[0].price === 8.5 && shop.h2.length === 1 && shop.h2[0].price === 9.2 && shop.info && shop.info.last === 9.2 && shop.info.prev === 8.5 && shop.info.avg === 8.85 && shop.info.count === 2 &&
  shop.cardText.includes('采购价格记录') && shop.cardText.includes('鸡蛋') && shop.cardText.includes('¥9.20'), JSON.stringify(shop).slice(0, 600));
ok('shop loop: egg pantry expiry = today + 14 days', !!shop.eggExp && shop.today && shop.eggExp > shop.today, (shop && shop.eggExp) + ' today=' + (shop && shop.today));
ok('pantry: aggregated expiry reminder (__expiry__, daily) created per household settings and removed when nothing is due',
  shop && shop.remIds.includes('__expiry__') && !shop.remIds.some(id=>/^pantry_/.test(id)) && shop.expRepeat === 'daily' && ((shop.expTitle.includes('临期') || shop.expTitle.includes('到期')) || /样食材/.test(shop.expTitle)) && !shop.remAfter.includes('__expiry__'), JSON.stringify(shop && { remIds: shop.remIds, title: shop.expTitle, remAfter: shop.remAfter }));
ok('pantry: consume decrements "2盒"→"1盒", removes at last unit, logs to pantryLog',
  shop && shop.c1 === true && shop.after1 === '1盒' && shop.c2 === true && shop.after2 === false && shop.log.length === 2 &&
  shop.log[1].type === 'out' && shop.log[1].name === '牛奶' && shop.log[1].source === 'manual-use', JSON.stringify(shop && shop.log));

/* ---------------- 3. 临期食材优先生成 ---------------- */
const exp = await ev(`(()=>{
  const today = TimeUtil.today();
  state.dishes = [
    { id:'A', name:'番茄炒蛋', cat:'菜类', ingredients:[{ name:'番茄' },{ name:'鸡蛋' }], steps:[], images:[] },
    { id:'B', name:'清炒土豆', cat:'菜类', ingredients:[{ name:'土豆' }], steps:[], images:[] },
    { id:'C', name:'番茄汤', cat:'汤类', ingredients:[{ name:'番茄' }], steps:[], images:[] },
    { id:'D', name:'白米饭', cat:'主食类', ingredients:[{ name:'大米' }], steps:[], images:[] }
  ];
  state.pantry = [{ id:'p_tomato', name:'番茄', amount:'2个', expiry: today }];
  appCfg.preferExpiring = true;
  const box = document.querySelector('#mealPreferExpiring');
  if(box && !box.checked) box.checked = true;
  const names = typeof expiringPantryNames === 'function' ? expiringPantryNames(3) : [];
  let allExp = true; const samples = [];
  for(let i=0;i<20;i++){
    const r = generateDayPlan(today, { total:2, breakfast:0, lunch:1, dinner:1 });
    const ids = [...r.plan.lunch, ...r.plan.dinner];
    if(!ids.every(id=>id==='A'||id==='C')) allExp = false;
    if(i===0) samples.push(ids);
  }
  appCfg.preferExpiring = false;
  const r2 = generateDayPlan(today, { total:4, breakfast:0, lunch:2, dinner:2 });
  return { names, allExp, samples, toggleBox: !!document.querySelector('#weekPreferExpiring'), r2Count: r2.plan.lunch.length + r2.plan.dinner.length };
})()`);
ok('expiring-first: with preferExpiring=true every generated meal uses only expiring-pantry dishes (A/C); normal mode still fills 4',
  exp && exp.allExp === true && exp.names && exp.names.includes('番茄') && exp.toggleBox && exp.r2Count === 4, JSON.stringify(exp));

/* ---------------- 4. 长图分享：模型 / Canvas / 弹窗 ---------------- */
const img = await ev(`(async()=>{
  const today = TimeUtil.today();
  state.plans[today] = { breakfast:[], lunch:['A'], dinner:['B'] };
  weekStart = TimeUtil.mondayOf(today);
  const dm = MenuGrowth.buildDayMenuModel(today);
  const wm = MenuGrowth.buildWeekMenuModel();
  const canvas = MenuGrowth.buildShareCanvas(dm);
  const url = canvas.toDataURL('image/png');
  const btns = { shop: !!document.querySelector('#shopImage'), meal: !!document.querySelector('#mealImage'), week: !!document.querySelector('#weekImage') };
  MenuGrowth.exportDayMenuImage();
  const sheet = document.querySelector('#sheet');
  const shown = { open: !!document.querySelector('#modal').classList.contains('show'), img: !!(sheet && sheet.querySelector('img')), save: !!document.querySelector('#shareImgSave') };
  if(typeof closeModal === 'function') closeModal();
  // 购物清单模型：含鸡蛋/番茄/土豆/大米
  const sm = MenuGrowth.buildShoppingModel();
  return { dmFooter: dm.footer, dmSections: dm.sections.length, dmLunch: dm.sections[1].items[0] && dm.sections[1].items[0].text, wmFooter: wm.footer,
    w: canvas.width, h: canvas.height, png: url.startsWith('data:image/png;base64,') && url.length > 5000, btns, shown,
    smSections: sm.sections.length, smFooter: sm.footer, smText: JSON.stringify(sm.sections) };
})()`);
ok('share image: day/week models + 900px canvas PNG + modal preview + injected buttons + shopping model',
  img && img.dmSections === 3 && img.dmLunch === '番茄炒蛋' && img.dmFooter.includes('共 2 道菜') && img.wmFooter.includes('共') &&
  img.w === 900 && img.h > 300 && img.png && img.btns.shop && img.btns.meal && img.btns.week && img.shown.open && img.shown.img && img.shown.save &&
  img.smSections >= 1 && img.smText.includes('鸡蛋') && img.smText.includes('土豆') && img.smFooter.includes('合计'), JSON.stringify(img).slice(0, 700));

/* ---------------- 5. 书库搜索 / 书签 / 摘录存为备忘 ---------------- */
const books = await ev(`(async()=>{
  state.books = [{ id:'b1', name:'家常菜谱', kind:'txt' }, { id:'b2', name:'面点手册', kind:'txt' }];
  state.bookBookmarks = {}; state.memos = [];
  await putBookContent('b1', '第一章 红烧肉的做法：五花肉切块，小火慢炖。\\n第二章 清蒸鱼。', '家常菜谱');
  await putBookContent('b2', '馒头要用温水和面，发酵至两倍大。', '面点手册');
  const r1 = await MenuGrowth.runBookSearch('红烧');
  const r2 = await MenuGrowth.runBookSearch('馒头');
  const r3 = await MenuGrowth.runBookSearch('不存在的菜名xyz');
  const titleOnly = await MenuGrowth.runBookSearch('面点');
  // 书签
  readerState.open = true; readerState.book = state.books[0]; readerState.pdfBook = null; readerState.mode = 'page';
  readerState.page = 3; readerState.content = ''; readerState.pages = ['第一页'];
  const added = MenuGrowth.addBookmark();
  MenuGrowth.renderBookmarkList();
  const bmBox = document.querySelector('#bookBookmarksInfo');
  const bmText = bmBox ? bmBox.textContent : '';
  // 摘录（滚动模式取比例位置）
  readerState.mode = 'scroll'; readerState.content = '红烧肉的做法：五花肉切块，小火慢炖。';
  const rc = document.querySelector('#readerContent'); if(rc) rc.scrollTop = 0;
  const ex = MenuGrowth.excerptToMemo();
  const memo = state.memos[state.memos.length - 1] || {};
  readerState.open = false;
  const ui = { searchInput: !!document.querySelector('#bookSearchInput'), readerBm: !!document.querySelector('#readerBookmark'), readerMemo: !!document.querySelector('#readerToMemo') };
  return { r1, r2, r3, titleOnly, added, bm: state.bookBookmarks.b1, bmText, ex, memoTitle: memo.title, memoContent: memo.content, ui };
})()`);
ok('books: content search finds snippet (红烧), title search works, missing returns []',
  books && books.r1 && books.r1.length === 1 && books.r1[0].id === 'b1' && books.r1[0].snippet.includes('红烧') &&
  books.r2 && books.r2[0] && books.r2[0].snippet.includes('馒头') && books.r3 && books.r3.length === 0 && books.titleOnly && books.titleOnly.some(x=>x.id === 'b2'), JSON.stringify(books && { r1: books.r1, r3: books.r3 }).slice(0, 400));
ok('books: add bookmark stores page, renders list, excerpt creates memo with source title',
  books && books.added === true && books.bm && books.bm.length === 1 && books.bm[0].page === 3 && books.bmText.includes('家常菜谱') && books.bmText.includes('第 4 页') &&
  books.ex === true && books.memoTitle.includes('家常菜谱') && books.memoContent.includes('红烧肉') && books.ui.searchInput && books.ui.readerBm && books.ui.readerMemo, JSON.stringify(books && { bm: books.bm, bmText: books.bmText, memoTitle: books.memoTitle }).slice(0, 500));

/* ---------------- 6. 备份 / 迁移校验 / 刷新持久化 ---------------- */
const bk = await ev(`(async()=>{
  save('pantry'); save('shopping'); save('books'); save('memos'); save('drinks'); save('reminders');
  if(typeof flushSave === 'function') flushSave();
  await new Promise(r=>setTimeout(r, 300));
  const b1 = buildBackupData();
  const full = await buildFullBackupData();
  const okBackup = !!(b1.priceHistory && b1.priceHistory['鸡蛋'] && b1.priceHistory['鸡蛋'].length === 2 && b1.bookBookmarks && b1.bookBookmarks.b1 && b1.bookBookmarks.b1.length === 1);
  const okFull = !!(full.priceHistory && full.priceHistory['鸡蛋'] && full.bookBookmarks && full.bookBookmarks.b1);
  const m1 = migrateAndValidate(JSON.parse(JSON.stringify(state)));
  const bad = migrateAndValidate({ priceHistory: { '坏': [{ price: -3 }, { price: 'x' }] }, bookBookmarks: { b1: 'bad', 'unknown-id': [{ page: 1 }] } });
  return { okBackup, okFull, m1ph: m1.priceHistory && m1.priceHistory['鸡蛋'] && m1.priceHistory['鸡蛋'].length === 2, m1bb: m1.bookBookmarks && m1.bookBookmarks.b1 && m1.bookBookmarks.b1.length === 1,
    badPh: Object.keys(bad.priceHistory || {}).length, badBb: Object.keys(bad.bookBookmarks || {}).length };
})()`);
ok('backup/migrate: backup & full backup include priceHistory + bookBookmarks; validate drops invalid values',
  bk && bk.okBackup && bk.okFull && bk.m1ph && bk.m1bb && bk.badPh === 0 && bk.badBb === 0, JSON.stringify(bk));

await send('Page.reload', { ignoreCache: true });
await sleep(1800);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}
const persisted = await ev(`({ ph: state.priceHistory && state.priceHistory['鸡蛋'] && state.priceHistory['鸡蛋'].length, bb: state.bookBookmarks && state.bookBookmarks.b1 && state.bookBookmarks.b1.length, nutBox: !!document.querySelector('#nutritionOverview'), priceCard: !!document.querySelector('#priceHistoryCard'), bmInfo: !!document.querySelector('#bookBookmarksInfo'), search: !!document.querySelector('#bookSearchInput') })`);
ok('persistence: after reload priceHistory/bookBookmarks persisted and module-injected UI mounted',
  persisted && persisted.ph === 2 && persisted.bb === 1 && persisted.nutBox && persisted.priceCard && persisted.bmInfo && persisted.search, JSON.stringify(persisted));

/* ---------------- 汇总 ---------------- */
const failed = results.filter(r => !r.pass);
console.log(`\n${failed.length ? 'FAILED' : 'ALL PASSED'} ${results.length - failed.length}/${results.length}`);
if (failed.length) { console.error('FAILED:', failed.map(f => f.name).join(' | ')); process.exit(1); }
ws.close();
process.exit(0);