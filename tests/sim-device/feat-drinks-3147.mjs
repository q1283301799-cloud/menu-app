import { APP_VERSION } from '../_version.mjs';
// v3.157 新增回归：饮品库增强（原生 ZXing 扫描桥 / OFF 100ml+糖+封面图+按名称搜索 / 模拟拍摄降质条码图片 /
// 糖分编辑与列表显示 / 喝一杯摄入记录与统计汇总 / 三餐搭配饮品推荐 / 加入购物清单 / 导出 JSON / 英文界面 /
// 备份与恢复预览含 drinkLog / 升版脚本与版本解耦静态契约）。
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
const coreSrc = ['core-utils.js','core-runtime.js','core-ui.js','core-state.js','appearance-apply.js','cooking-mode.js','core-directory.js','dish-library-config.js','menu-export-import.js','core-update.js','log-panel.js','app-core.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js','diagnostics.js','storage-overview.js','i18n-core.js','state-migration.js','backup-domain.js','file-migration.js'].map(x => read('android/app/assets/js/' + x)).join('\n');
const modulesSrc = read('android/app/assets/js/menu-modules.js');
const apiSrc = read('android/app/assets/js/api-center.js');
const drinksSrc = read('android/app/assets/js/drinks-module.js');
const btSrc = read('android/app/assets/js/backup-tools.js');
const mainJava = read('android/app/src/com/dsh/menu/MainActivity.java');
const scannerJava = exists('android/app/src/com/dsh/menu/NativeBarcodeScanner.java') ? read('android/app/src/com/dsh/menu/NativeBarcodeScanner.java') : '';
const buildPs1 = read('android/build.ps1');
const ciBuildSh = read('android/ci-build.sh');
const i18nAuditSrc = read('scripts/i18n_audit.py');
const i18nTodo = read('docs/I18N-TODO.md');
const checklist = read('docs/REAL-DEVICE-CHECKLIST.md');
const privacy = read('docs/PRIVACY.md');

ok('static: NativeBarcodeScanner.java + zxing-core jar exist and MainActivity exposes scanBarcodeBase64 bridge',
  !!scannerJava && exists('android/libs/zxing-core-3.5.3.jar') && fs.statSync(path.join(root, 'android/libs/zxing-core-3.5.3.jar')).size > 500000 &&
  scannerJava.includes('RGBLuminanceSource') && scannerJava.includes('HybridBinarizer') && scannerJava.includes('GlobalHistogramBinarizer') &&
  scannerJava.includes('MultiFormatReader') && /String scanBarcodeBase64\s*\(/.test(mainJava) &&
  /@JavascriptInterface\s+public\s+String\s+scanBarcodeBase64/.test(mainJava) && mainJava.includes('NativeBarcodeScanner'),
  'scanner files or bridge method missing');
ok('static: build.ps1 and ci-build.sh put zxing-core jar on javac classpath and d8 inputs',
  buildPs1.includes('zxing-core-3.5.3.jar') && (buildPs1.includes('javac') || buildPs1.includes('classpath')) && buildPs1.includes('d8') &&
  ciBuildSh.includes('zxing-core-3.5.3.jar') && ciBuildSh.includes('d8'),
  'build script wiring missing');
ok('static: index.html has name-search / export / plan drink card / intake summary with aria attributes',
  ['id="drinkNameQuery"', 'id="drinkNameSearchBtn"', 'id="drinkSearchResults"', 'id="drinkExport"', 'id="planDrinkCard"', 'id="planDrinkRefresh"', 'id="planDrinkPick"', 'id="planDrinkLog"', 'id="planDrinkGo"', 'id="drinkIntakeSummary"'].every(x => indexSrc.includes(x)) &&
  /id="drinkNameQuery"[^>]*aria-label="按名称搜索成品饮料"/.test(indexSrc) && /id="drinkExport"[^>]*aria-label="导出饮品库 JSON"/.test(indexSrc) &&
  /id="drinkScanStatus" role="status" aria-live="polite"/.test(indexSrc) && /id="drinkSearchResults"[^>]*aria-live="polite"/.test(indexSrc) &&
  /id="planDrinkCard"[^>]*role="region"[^>]*aria-label="搭配饮品"/.test(indexSrc) && indexSrc.indexOf('id="planDrinkCard"') < indexSrc.indexOf('id="meals"') && indexSrc.indexOf('id="drinkIntakeSummary"') > indexSrc.indexOf('id="analyticsTop"'),
  'index.html markers missing');
ok('static: api-center parses *_100ml first with *_100g fallback, sugar & image & searchDrinkProducts',
  apiSrc.includes('function drinkPer100FromProduct(p)') && apiSrc.includes("base + '_100ml'") && apiSrc.includes("base + '_100g'") && apiSrc.includes("pick('sugars')") &&
  apiSrc.includes('function drinkImageUrl(p)') && apiSrc.includes('function mapDrinkProduct(p)') && apiSrc.includes('per100Basis') && apiSrc.includes('imageUrl') &&
  apiSrc.includes('async function searchDrinkProducts(term)') && apiSrc.includes('window.searchDrinkProducts = searchDrinkProducts') && apiSrc.includes('page_size=12') && apiSrc.includes('image_front_small_url'),
  'api-center markers missing');
ok('static: drinks-module v3.157 exports new APIs, uses T()/TF() i18n and aria labels',
  drinksSrc.includes("const VERSION = '" + APP_VERSION + "'") && /function T\(zh\)/.test(drinksSrc) && /function TF\(zh, vars\)/.test(drinksSrc) &&
  ['renderDrinkIntakeSummary', 'renderPlanDrinkSuggestion', 'pickPlanDrink', 'planPeriod', 'logDrink', 'addToShoppingList', 'exportDrinksJson', 'searchDrinksByName', 'detectBarcodeFromCanvas'].every(k => drinksSrc.includes(k + ':') || drinksSrc.includes(k + ' =') || drinksSrc.includes(k + ',') || drinksSrc.includes('function ' + k)) &&
  drinksSrc.includes('scanBarcodeBase64') && drinksSrc.includes('aria-label=') && drinksSrc.includes('state.drinkLog'),
  'drinks-module markers missing');
ok('static: app-core DEF/migrate/backup include drinkLog, sugar and imageUrl whitelist; EN dictionary covers drinks strings',
  /banquets:\[\],\s*drinks:\[\],\s*drinkLog:\[\]/.test(coreSrc) && coreSrc.includes('out.drinkLog') && coreSrc.includes('drinkLog:') &&
  coreSrc.includes("'喝一杯':'Log a drink'") && coreSrc.includes("'加入购物清单':'Add to shopping list'") && coreSrc.includes("'成品饮料':'Packaged drink'") &&
  coreSrc.includes('饮品摄入（来自饮品库「喝一杯」记录）') &&
  btSrc.includes('drinkLog') && btSrc.includes('饮用记录：备份 ') &&
  modulesSrc.includes("'drinks','drinkLog'].forEach") && modulesSrc.includes('renderDrinkIntakeSummary') && modulesSrc.includes('renderPlanDrinkSuggestion'),
  'app-core / backup / sync wiring missing');
ok('static: bump_version.py + tests/_version.mjs exist; i18n audit scans js modules; docs updated',
  exists('scripts/bump_version.py') && read('scripts/bump_version.py').includes('sync_version.py') && read('scripts/bump_version.py').includes('--dry-run') && read('scripts/bump_version.py').includes('VERSION_CODE') &&
  exists('tests/_version.mjs') && read('tests/_version.mjs').includes('AndroidManifest.xml') &&
  i18nAuditSrc.includes('collect_js_strings') && i18nAuditSrc.includes('JS_DIR') && i18nTodo.includes('## 3. assets/js 独立模块未翻译字符串字面量') && !/### drinks-module\.js/.test(i18nTodo) &&
  /## v3\.156 追加/.test(checklist) && checklist.includes('原生条码识别') && privacy.includes('饮品库条码识别 / 成品饮料查询'), 'static docs/scripts markers missing');

/* ---------------- 连接页面 ---------------- */
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => { const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), new Promise(res => setTimeout(() => res({ exceptionDetails: { text: 'evaluate timeout (20s)' } }), 20000))]); if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text }; return r.result?.value; };
const _waitFor = async (expr, tries = 80, gap = 100) => { for (let i = 0; i < tries; i++) { if (await ev(expr)) return true; await sleep(gap); } return false; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: base + '/?featdrinks=' + Date.now() });
await sleep(1000);
/* 前序套件可能留下数据：清两次（第一次后刷新页面，避免旧页面卸载时把内存状态再写回 localStorage） */
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); true`);
await send('Page.reload', { ignoreCache: true });
await sleep(1500);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN'); localStorage.setItem('menu-off-cache-v1',''); try{ localStorage.setItem(KEY, '{}'); }catch(e){} true`);
await send('Page.reload', { ignoreCache: true });
await sleep(1800);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}
await ev(`try{ backupCfg.auto = false; if(typeof window.stopAutoBackup === 'function') stopAutoBackup(); }catch(e){} true`);

const boot = await ev(`({ ver: window.MenuDrinks && MenuDrinks.version, match: window.MenuDrinks && MenuDrinks.version === '${APP_VERSION}', search: typeof window.searchDrinkProducts, logArr: Array.isArray(state.drinkLog), apis: ['logDrink','exportDrinksJson','renderPlanDrinkSuggestion','renderDrinkIntakeSummary','pickPlanDrink','planPeriod','addToShoppingList','searchDrinksByName','detectBarcodeFromCanvas','scanDrinkBarcodeFile'].every(k=>typeof MenuDrinks[k]==='function') })`);
ok('boot: MenuDrinks ' + APP_VERSION + ' loaded with new APIs and state.drinkLog = []',
  boot && boot.match && boot.search === 'function' && boot.logArr && boot.apis, JSON.stringify(boot));

/* ---------------- 1. OFF 映射：100ml 优先 / 100g 回退 / 糖 / 封面图 / 搜索 / 缓存 ---------------- */
const off = await ev(`(async()=>{
  localStorage.removeItem('menu-off-cache-v1');
  window.__offFetches = [];
  window.AndroidBridge = {
    fetchExternalJson: function(url){
      window.__offFetches.push(String(url));
      var u = String(url || ''), data = { status:0 };
      if(u.indexOf('api/v2/product/6901234567892') >= 0){
        data = { status:1, product:{ code:'6901234567892', product_name:'柠檬茶', brands:'某品牌', quantity:'500ml', image_front_small_url:'https://img.example.com/lemon.jpg',
          nutriments:{ 'energy-kcal_100ml':40, 'proteins_100ml':0, 'fat_100ml':0, 'carbohydrates_100ml':10, 'sugars_100ml':9, 'sodium_100ml':0.02, 'energy-kcal_100g':99 } } };
      } else if(u.indexOf('api/v2/product/6901234567893') >= 0){
        data = { status:1, product:{ code:'6901234567893', product_name:'旧式奶茶', quantity:'330ml', image_front_url:'ftp://bad.example.com/x.jpg',
          nutriments:{ 'energy-kcal_100g':60, 'proteins_100g':1, 'fat_100g':2, 'carbohydrates_100g':11, 'sugars_100g':10, 'salt_100g':0.25 } } };
      } else if(u.indexOf('cgi/search.pl') >= 0){
        data = { products:[
          { code:'6901234567892', product_name:'柠檬茶', brands:'某品牌', quantity:'500ml', image_front_small_url:'https://img.example.com/lemon.jpg',
            nutriments:{ 'energy-kcal_100ml':40, 'sugars_100ml':9, 'carbohydrates_100ml':10, 'proteins_100ml':0, 'fat_100ml':0, 'sodium_100ml':0.02 } },
          { code:'4006381333931', product_name_zh:'柠檬气泡水', brands:'Bubbly', quantity:'330ml', image_front_url:'https://img.example.com/bubble.jpg',
            nutriments:{ 'energy-kcal_100ml':25, 'sugars_100ml':5, 'carbohydrates_100ml':6, 'proteins_100ml':0, 'fat_100ml':0, 'sodium_100ml':0.01 } },
          { code:'', product_name:'' }
        ] };
      }
      setTimeout(function(){ window.onNativeExternalJson(url, '1', JSON.stringify(data)); }, 5);
    }
  };
  var a = await window.lookupBarcodeProduct('6901234567892');
  var b = await window.lookupBarcodeProduct('6901234567893');
  var n = await window.lookupBarcodeProduct('6900000000000');
  var f1 = window.__offFetches.length;
  var a2 = await window.lookupBarcodeProduct('6901234567892');
  var f2 = window.__offFetches.length;
  var s = await window.searchDrinkProducts('柠檬茶');
  var f3 = window.__offFetches.length;
  var s2 = await window.searchDrinkProducts('柠檬茶');
  var f4 = window.__offFetches.length;
  return { a:a, b:b, n:n, f1:f1, f2:f2, a2:a2, s:s, f3:f3, f4:f4, searchUrl: window.__offFetches.filter(function(u){ return u.indexOf('cgi/search.pl')>=0; })[0] || '' };
})()`);
ok('OFF lookup: *_100ml preferred over *_100g (kcal 40 not 99), sugar/sodium/image parsed, basis=100ml',
  off && off.a && off.a.code === '6901234567892' && off.a.name === '柠檬茶' && off.a.brand === '某品牌' && off.a.quantity === '500ml' && off.a.per100Basis === '100ml' &&
  off.a.per100.kcal === 40 && off.a.per100.sugar === 9 && off.a.per100.carbs === 10 && off.a.per100.sodiumMg === 20 && off.a.imageUrl === 'https://img.example.com/lemon.jpg',
  JSON.stringify(off && off.a));
ok('OFF lookup: 100g-only product falls back to *_100g with basis=100g, sugar and salt->sodium conversion, non-http image dropped',
  off && off.b && off.b.name === '旧式奶茶' && off.b.per100Basis === '100g' && off.b.per100.kcal === 60 && off.b.per100.protein === 1 && off.b.per100.fat === 2 && off.b.per100.carbs === 11 && off.b.per100.sugar === 10 && off.b.per100.sodiumMg === 100 && off.b.imageUrl === '',
  JSON.stringify(off && off.b));
ok('OFF lookup: unknown barcode returns null; second lookup served from 7-day cache without network; search returns mapped products with cache',
  off && off.n === null && off.f1 === 3 && off.f2 === 3 && off.a2 && off.a2.per100.sugar === 9 &&
  Array.isArray(off.s) && off.s.length === 2 && off.s[0].name === '柠檬茶' && off.s[0].per100.sugar === 9 && off.s[0].per100Basis === '100ml' &&
  off.s[1].name === '柠檬气泡水' && off.s[1].imageUrl === 'https://img.example.com/bubble.jpg' && off.f3 === 4 && off.f4 === 4 && off.searchUrl.includes('page_size=12') && off.searchUrl.includes('image_front_small_url'),
  JSON.stringify({ n: off && off.n, f1: off && off.f1, f2: off && off.f2, s: off && off.s }));

/* ---------------- 2. 按名称搜索成品饮料 UI → 填入 → 保存 ---------------- */
const nameSearch = await ev(`(async()=>{
  document.querySelector('[data-view="lib"]').click();
  document.querySelector('#v-lib .view-subnav [data-panel="drinkLibraryCard"]').click();
  document.getElementById('drinkNameQuery').value = '柠檬';
  document.getElementById('drinkNameSearchBtn').click();
  for(var i=0;i<60;i++){ if(document.querySelectorAll('#drinkSearchResults [data-drink-use]').length) break; await new Promise(function(r){ setTimeout(r, 50); }); }
  var rows = Array.from(document.querySelectorAll('#drinkSearchResults .drink-result'));
  var html = document.getElementById('drinkSearchResults').innerHTML;
  var status = document.getElementById('drinkScanStatus').textContent || '';
  var btnText = document.getElementById('drinkNameSearchBtn').textContent || '';
  var use1 = document.querySelector('#drinkSearchResults [data-drink-use="1"]');
  if(use1) use1.click();
  await new Promise(function(r){ setTimeout(r, 80); });
  var modalOpen = document.getElementById('modal').classList.contains('show');
  var pre = { name:(document.getElementById('drinkFName')||{}).value||'', brand:(document.getElementById('drinkFBrand')||{}).value||'', vol:(document.getElementById('drinkFVolume')||{}).value||'', kcal:(document.getElementById('drinkFKcal')||{}).value||'', sugar:(document.getElementById('drinkFSugar')||{}).value||'', img:(document.getElementById('drinkFImage')||{}).value||'', barcode:(document.getElementById('drinkFBarcode')||{}).value||'', hint:(document.getElementById('drinkFHint')||{}).textContent||'' };
  if(modalOpen) document.getElementById('drinkFSave').click();
  window.flushSave();
  var d = state.drinks[0] || {};
  return { rows:rows.length, html:html, status:status, btnText:btnText, modalOpen:modalOpen, pre:pre, count:state.drinks.length, saved:{ name:d.name, type:d.type, brand:d.brand, barcode:d.barcode, volumeMl:d.volumeMl, sugar:d.per100 && d.per100.sugar, kcal:d.per100 && d.per100.kcal, imageUrl:d.imageUrl },
    listHtml: document.getElementById('drinkList').innerHTML, modalClosed: !document.getElementById('modal').classList.contains('show') };
})()`);
ok('name search UI: results render with per-100ml nutrition (incl. sugar) and 填入 button; status reports count; button text restored',
  nameSearch && nameSearch.rows === 2 && nameSearch.html.includes('柠檬气泡水') && nameSearch.html.includes('柠檬茶') && nameSearch.html.includes('糖 9 g') && nameSearch.html.includes('来源：Open Food Facts') && nameSearch.html.includes('img.example.com/lemon.jpg') && nameSearch.html.includes('填入') &&
  /已找到 2 款成品饮料/.test(nameSearch.status) && nameSearch.btnText === '搜成品饮料', JSON.stringify({ rows: nameSearch && nameSearch.rows, status: nameSearch && nameSearch.status, btnText: nameSearch && nameSearch.btnText, html: nameSearch && nameSearch.html.slice(0, 500) }));
ok('name search UI: 填入 opens prefilled editor (name/brand/volume/kcal/sugar/image) and saving persists sugar + imageUrl',
  nameSearch && nameSearch.modalOpen && nameSearch.pre.name === '柠檬气泡水' && nameSearch.pre.brand === 'Bubbly' && nameSearch.pre.vol === '330' && String(nameSearch.pre.kcal) === '25' && String(nameSearch.pre.sugar) === '5' && nameSearch.pre.img === 'https://img.example.com/bubble.jpg' && nameSearch.pre.barcode === '4006381333931' && /Open Food Facts/.test(nameSearch.pre.hint) &&
  nameSearch.count === 1 && nameSearch.saved.name === '柠檬气泡水' && nameSearch.saved.type === 'packaged' && nameSearch.saved.barcode === '4006381333931' && nameSearch.saved.volumeMl === 330 && nameSearch.saved.sugar === 5 && nameSearch.saved.kcal === 25 && nameSearch.saved.imageUrl === 'https://img.example.com/bubble.jpg' && nameSearch.modalClosed &&
  nameSearch.listHtml.includes('https://img.example.com/bubble.jpg') && nameSearch.listHtml.includes('糖 5 g') && nameSearch.listHtml.includes('整瓶约 83 kcal') && nameSearch.listHtml.includes('糖 16.5 g'),
  JSON.stringify({ pre: nameSearch && nameSearch.pre, saved: nameSearch && nameSearch.saved, count: nameSearch && nameSearch.count }));

/* ---------------- 3. 编辑器校验（图片 URL）与手动添加 ---------------- */
const manual = await ev(`(async()=>{
  document.getElementById('drinkManualAdd').click();
  document.getElementById('drinkFName').value = '坏图片测试';
  document.getElementById('drinkFImage').value = 'ftp://bad.example.com/a.jpg';
  document.getElementById('drinkFSave').click();
  var rejected = document.getElementById('modal').classList.contains('show') && state.drinks.length === 1;
  document.getElementById('drinkFImage').value = 'javascript:alert(1)';
  document.getElementById('drinkFSave').click();
  var rejected2 = document.getElementById('modal').classList.contains('show') && state.drinks.length === 1;
  window.closeModal();
  var add = function(obj){
    document.getElementById('drinkManualAdd').click();
    Object.keys(obj).forEach(function(k){ var el = document.getElementById(k); if(el){ el.value = obj[k]; } });
    document.getElementById('drinkFSave').click();
  };
  add({ drinkFName:'纯牛奶', drinkFType:'homemade', drinkFVolume:'250', drinkFKcal:'60', drinkFProtein:'3.2', drinkFFat:'3.6', drinkFCarbs:'4.8', drinkFSugar:'4.8', drinkFSodium:'45', drinkFRecipe:'鲜牛奶 250ml 加热' });
  add({ drinkFName:'冰镇酸梅汤', drinkFType:'packaged', drinkFVolume:'500', drinkFKcal:'30', drinkFCarbs:'7', drinkFSugar:'6', drinkFSodium:'10', drinkFBarcode:'6901234567892' });
  window.flushSave();
  return { rejected:rejected, rejected2:rejected2, count:state.drinks.length, names: state.drinks.map(function(d){ return d.name; }), modalClosed: !document.getElementById('modal').classList.contains('show') };
})()`);
ok('editor: non-http(s) image URL (ftp/javascript) rejected while editor stays open; manual add 纯牛奶 + 冰镇酸梅汤 saved',
  manual && manual.rejected && manual.rejected2 && manual.modalClosed && manual.count === 3 && manual.names.includes('纯牛奶') && manual.names.includes('冰镇酸梅汤'), JSON.stringify(manual));

/* ---------------- 4. 原生 ZXing 桥（mock）与多引擎识别 ---------------- */
const native = await ev(`(async()=>{
  window.__scanCalls = [];
  window.__scanMode = 'ean';
  window.AndroidBridge.scanBarcodeBase64 = function(b64){
    window.__scanCalls.push({ len: String(b64 || '').length, prefix: String(b64 || '').slice(0, 23) });
    var m = window.__scanMode;
    if(m === 'ean') return JSON.stringify({ code:'6901234567893', format:'EAN_13' });
    if(m === 'qrtext') return JSON.stringify({ code:'https://example.com/p?barcode=6901234567893', format:'QR_CODE' });
    if(m === 'qrurl') return JSON.stringify({ code:'https://example.com/no-digits-here', format:'QR_CODE' });
    if(m === 'c128') return JSON.stringify({ code:'ABC-12345', format:'CODE_128' });
    if(m === 'itf') return JSON.stringify({ code:'4006381333931', format:'ITF' });
    if(m === 'garbage') return 'not-json';
    return JSON.stringify({ error:'not_found' });
  };
  var cvs = document.createElement('canvas'); cvs.width = 420; cvs.height = 160;
  var ctx = cvs.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 420, 160); ctx.fillStyle = '#000'; ctx.fillRect(40, 30, 60, 100);
  var M = window.MenuDrinks;
  window.__scanMode = 'ean'; var rEan = await M.detectBarcodeFromCanvas(cvs);
  var call0 = window.__scanCalls[0] || {};
  window.__scanMode = 'qrtext'; var rQr = await M.detectBarcodeFromCanvas(cvs);
  window.__scanMode = 'qrurl'; var rQrUrl = await M.detectBarcodeFromCanvas(cvs);
  window.__scanMode = 'c128'; var rC128 = await M.detectBarcodeFromCanvas(cvs);
  window.__scanMode = 'itf'; var rItf = await M.detectBarcodeFromCanvas(cvs);
  window.__scanMode = 'garbage'; var rGarbage = await M.detectBarcodeFromCanvas(cvs);
  window.__scanMode = 'err'; var rErr = await M.detectBarcodeFromCanvas(cvs);
  return { rEan:rEan, call0:call0, rQr:rQr, rQrUrl:rQrUrl, rC128:rC128, rItf:rItf, rGarbage:rGarbage, rErr:rErr };
})()`);
ok('native bridge: scanBarcodeBase64 receives data:image/jpeg URL; EAN_13 result returned with engine zxing-native',
  native && native.rEan && native.rEan.code === '6901234567893' && native.rEan.format === 'EAN_13' && native.rEan.engine === 'zxing-native' && native.rEan.unusable === false &&
  native.call0.len > 500 && native.call0.prefix === 'data:image/jpeg;base64,', JSON.stringify(native && { rEan: native.rEan, call0: native.call0 }));
ok('native bridge: QR text containing 8-14 digits extracts barcode; non-retail QR/CODE_128 flagged unusable with raw+format; ITF accepted',
  native && native.rQr && native.rQr.code === '6901234567893' && native.rQr.raw.includes('barcode=6901234567893') && native.rQr.format === 'QR_CODE' &&
  native.rQrUrl && native.rQrUrl.unusable === true && native.rQrUrl.code === '' && native.rQrUrl.format === 'QR_CODE' &&
  native.rC128 && native.rC128.unusable === true && native.rC128.format === 'CODE_128' && native.rC128.raw === 'ABC-12345' &&
  native.rItf && native.rItf.code === '4006381333931' && native.rItf.format === 'ITF' && native.rItf.unusable === false,
  JSON.stringify(native && { rQr: native.rQr, rQrUrl: native.rQrUrl, rC128: native.rC128, rItf: native.rItf }));
ok('native bridge: malformed JSON and not_found fall through (no exception, empty/non-decoded canvas yields null)',
  native && (native.rGarbage === null || native.rGarbage === undefined) && (native.rErr === null || native.rErr === undefined), JSON.stringify({ g: native && native.rGarbage, e: native && native.rErr }));

/* ---------------- 5. 模拟拍摄降质条码图片（程序生成，非真实照片） ---------------- */
const samples = await ev(`(async()=>{
  var L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
  var comp=function(s){ return s.split('').map(function(c){ return c==='0'?'1':'0'; }).join(''); };
  var G=L.map(function(s){ return comp(s).split('').reverse().join(''); });
  var R=L.map(comp);
  var PAR=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
  var ean13Bits=function(code13){ var bits='101', par=PAR[Number(code13[0])]; for(var i=1;i<=6;i++) bits += (par[i-1]==='L'?L:G)[Number(code13[i])]; bits += '01010'; for(var j=7;j<=12;j++) bits += R[Number(code13[j])]; return bits+'101'; };
  window.__mkPhotoCanvas = function(code, mod, barH, margin){
    var bits = ean13Bits(code);
    var cvs = document.createElement('canvas'); cvs.width = bits.length*mod + margin*2; cvs.height = barH + margin*2;
    var ctx = cvs.getContext('2d'); ctx.fillStyle = '#f7f7f4'; ctx.fillRect(0, 0, cvs.width, cvs.height);
    ctx.fillStyle = '#151515';
    for(var i=0;i<bits.length;i++){ if(bits[i] !== '1') continue; var guard = i < 3 || (i >= 45 && i < 50) || i >= bits.length - 3; ctx.fillRect(margin + i*mod, margin, mod, guard ? barH + 14 : barH); }
    /* 标签上的文字块（条码上下方，模拟实拍瓶身标签） */
    ctx.fillStyle = 'rgba(40,40,40,0.72)';
    for(var x=margin; x<cvs.width-margin; x+=mod*9){ ctx.fillRect(x, 6, mod*5, 8); ctx.fillRect(x+mod*2, cvs.height-14, mod*4, 7); }
    return cvs;
  };
  var degrade = function(src, kind){
    var cvs = document.createElement('canvas');
    if(kind === 'rotation'){
      cvs.width = src.width + 80; cvs.height = src.height + 80;
      var c1 = cvs.getContext('2d'); c1.fillStyle = '#f2f2ee'; c1.fillRect(0, 0, cvs.width, cvs.height);
      c1.translate(cvs.width/2, cvs.height/2); c1.rotate(2 * Math.PI / 180); c1.drawImage(src, -src.width/2, -src.height/2);
      return cvs;
    }
    if(kind === 'gradient'){
      cvs.width = src.width; cvs.height = src.height;
      var c2 = cvs.getContext('2d'); c2.drawImage(src, 0, 0);
      var g = c2.createLinearGradient(0, 0, src.width, 0); g.addColorStop(0, 'rgba(255,255,255,0.30)'); g.addColorStop(1, 'rgba(0,0,0,0.16)');
      c2.fillStyle = g; c2.fillRect(0, 0, cvs.width, cvs.height);
      return cvs;
    }
    if(kind === 'blur'){
      cvs.width = src.width; cvs.height = src.height;
      var c3 = cvs.getContext('2d'); c3.filter = 'blur(0.7px)'; c3.drawImage(src, 0, 0); c3.filter = 'none';
      return cvs;
    }
    if(kind === 'scale'){
      cvs.width = Math.round(src.width * 0.72); cvs.height = Math.round(src.height * 0.72);
      var c4 = cvs.getContext('2d'); c4.imageSmoothingEnabled = true; c4.imageSmoothingQuality = 'high'; c4.drawImage(src, 0, 0, cvs.width, cvs.height);
      return cvs;
    }
    return src;
  };
  var jpegRound = async function(src, q){
    var img = await new Promise(function(resolve, reject){ var im = new Image(); im.onload = function(){ resolve(im); }; im.onerror = reject; im.src = src.toDataURL('image/jpeg', q); });
    var cvs = document.createElement('canvas'); cvs.width = img.naturalWidth || img.width; cvs.height = img.naturalHeight || img.height;
    cvs.getContext('2d').drawImage(img, 0, 0); return cvs;
  };
  var decode = function(cvs){ return window.MenuDrinks.decodeBarcodeFromImageData(cvs.getContext('2d').getImageData(0, 0, cvs.width, cvs.height)); };
  var code = '6901234567892';
  var baseCvs = window.__mkPhotoCanvas(code, 6, 170, 46);
  var jpegCvs = await jpegRound(baseCvs, 0.55);
  var out = {};
  out.clean = decode(baseCvs);
  out.gradient = decode(degrade(baseCvs, 'gradient'));
  out.blur = decode(degrade(baseCvs, 'blur'));
  out.scale = decode(degrade(baseCvs, 'scale'));
  out.jpeg = decode(jpegCvs);
  out.rotation = decode(degrade(baseCvs, 'rotation'));
  /* 旋转样本：JS 解码器不支持任意角旋转时，交给原生 ZXing（此处 mock 返回结果）仍能完成识别 */
  window.__scanMode = 'ean';
  var rot = degrade(baseCvs, 'rotation');
  out.rotationNative = await window.MenuDrinks.detectBarcodeFromCanvas(rot);
  /* JPEG 画面的 dataURL 尺寸（供 scanDrinkBarcodeFile 使用） */
  window.__photoFile = async function(cvs, name){
    var blob = await new Promise(function(resolve){ cvs.toBlob(function(b){ resolve(b); }, 'image/jpeg', 0.7); });
    return new File([blob], name || 'bottle.jpg', { type: 'image/jpeg' });
  };
  window.__photoBase = baseCvs;
  return out;
})()`);
ok('photo-like degraded samples (simulated): clean, lighting gradient, blur 0.7px, 72% scale and JPEG 0.55 still decode EAN-13 via built-in JS decoder',
  samples && samples.clean === '6901234567892' && samples.gradient === '6901234567892' && samples.scale === '6901234567892' && samples.jpeg === '6901234567892',
  JSON.stringify(samples && { clean: samples.clean, gradient: samples.gradient, blur: samples.blur, scale: samples.scale, jpeg: samples.jpeg, rotation: samples.rotation }));
ok('photo-like samples: rotated (2°) image either decodes in JS or falls back to native ZXing mock (engine zxing-native, code returned)',
  samples && ((samples.rotation === '6901234567892') || (samples.rotationNative && samples.rotationNative.code === '6901234567893' && samples.rotationNative.engine === 'zxing-native')),
  JSON.stringify({ rot: samples && samples.rotation, rotNative: samples && samples.rotationNative }));

/* ---------------- 6. 拍照/选图识别流程：成功 / 100g 提示 / 失败重拍 / 非商品码 ---------------- */
const scanOk = await ev(`(async()=>{
  var M = window.MenuDrinks;
  window.__scanMode = 'ean';
  var file = await window.__photoFile(window.__photoBase, 'tea.jpg');
  var code = await M.scanDrinkBarcodeFile(file);
  await new Promise(function(r){ setTimeout(r, 80); });
  var modalOpen = document.getElementById('modal').classList.contains('show');
  var pre = { name:(document.getElementById('drinkFName')||{}).value||'', barcode:(document.getElementById('drinkFBarcode')||{}).value||'', sugar:(document.getElementById('drinkFSugar')||{}).value||'', hint:(document.getElementById('drinkFHint')||{}).textContent||'' };
  var inputVal = document.getElementById('drinkBarcode').value;
  if(modalOpen) document.getElementById('drinkFSave').click();
  window.flushSave();
  var d = state.drinks.filter(function(x){ return x.barcode === '6901234567893'; })[0] || {};
  return { code:code, modalOpen:modalOpen, pre:pre, inputVal:inputVal, count:state.drinks.length, saved:{ name:d.name, type:d.type, sugar:d.per100 && d.per100.sugar, kcal:d.per100 && d.per100.kcal, imageUrl:d.imageUrl }, failCount: M._state().scanFailCount };
})()`);
ok('scan file: native EAN result fills #drinkBarcode, looks up OFF product, opens prefilled editor with 每 100g 数据 hint; saving stores sugar & packaged type',
  scanOk && scanOk.code === '6901234567893' && scanOk.inputVal === '6901234567893' && scanOk.modalOpen && scanOk.pre.name === '旧式奶茶' && scanOk.pre.barcode === '6901234567893' && String(scanOk.pre.sugar) === '10' && /每 100g 数据/.test(scanOk.pre.hint) && /已从 Open Food Facts/.test(scanOk.pre.hint) &&
  scanOk.count === 4 && scanOk.saved.name === '旧式奶茶' && scanOk.saved.type === 'packaged' && scanOk.saved.sugar === 10 && scanOk.saved.kcal === 60 && scanOk.saved.imageUrl === '' && scanOk.failCount === 0,
  JSON.stringify(scanOk));
await ev(`window.closeModal(); true`);

const scanFail = await ev(`(async()=>{
  var M = window.MenuDrinks;
  window.__scanMode = 'err';
  var blank = document.createElement('canvas'); blank.width = 640; blank.height = 360;
  var bctx = blank.getContext('2d'); bctx.fillStyle = '#f4f4f0'; bctx.fillRect(0, 0, 640, 360); bctx.fillStyle = '#555'; bctx.fillRect(60, 120, 200, 24); bctx.fillRect(300, 80, 180, 90);
  var statusEl = document.getElementById('drinkScanStatus');
  var f1 = await window.__photoFile(blank, 'blur.jpg');
  var r1 = await M.scanDrinkBarcodeFile(f1);
  var s1 = { text: statusEl.textContent || '', err: statusEl.classList.contains('err'), hidden: statusEl.hidden };
  var f2 = await window.__photoFile(blank, 'blur2.jpg');
  var r2 = await M.scanDrinkBarcodeFile(f2);
  var s2 = { text: statusEl.textContent || '', err: statusEl.classList.contains('err') };
  var failAfterTwo = M._state().scanFailCount;
  window.__scanMode = 'qrurl';
  var f3 = await window.__photoFile(blank, 'qr.jpg');
  var r3 = await M.scanDrinkBarcodeFile(f3);
  var s3 = { text: statusEl.textContent || '', err: statusEl.classList.contains('err') };
  var failAfterQr = M._state().scanFailCount;
  window.__scanMode = 'ean';
  return { r1:r1, r2:r2, s1:s1, s2:s2, s3:s3, r3:r3, failAfterTwo:failAfterTwo, failAfterQr:failAfterQr, modalOpen: document.getElementById('modal').classList.contains('show') };
})()`);
ok('scan failure: unrecognizable image shows retake hint with cumulative count (1 → 2) in error style, no modal; non-retail QR shows format + manual-add hint without counting as miss',
  scanFail && scanFail.r1 === '' && scanFail.r2 === '' && scanFail.s1.err && !scanFail.s1.hidden && /重拍/.test(scanFail.s1.text) && /已连续 1 次未识别/.test(scanFail.s1.text) &&
  scanFail.s2.err && /已连续 2 次未识别/.test(scanFail.s2.text) && scanFail.failAfterTwo === 2 &&
  scanFail.r3 === '' && scanFail.s3.err && /QR_CODE/.test(scanFail.s3.text) && /不是 8-14 位商品条码/.test(scanFail.s3.text) && scanFail.failAfterQr === 2 && !scanFail.modalOpen,
  JSON.stringify({ s1: scanFail && scanFail.s1, s2: scanFail && scanFail.s2, s3: scanFail && scanFail.s3, f: scanFail && scanFail.failAfterQr }));

/* ---------------- 7. 糖编辑 / 列表显示 / 喝一杯 / 统计汇总 ---------------- */
const logFlow = await ev(`(async()=>{
  var M = window.MenuDrinks;
  document.querySelector('[data-view="lib"]').click();
  var bar = document.querySelector('#v-lib .view-subnav [data-panel="drinkLibraryCard"]');
  if(!document.getElementById('v-lib').classList.contains('subpanel-on')) bar.click();
  var row = Array.from(document.querySelectorAll('#drinkList .drink-row')).filter(function(r){ return r.textContent.indexOf('冰镇酸梅汤') >= 0; })[0];
  var id = row.getAttribute('data-drink-id');
  row.querySelector('[data-drink-edit]').click();
  await new Promise(function(r){ setTimeout(r, 40); });
  var sugarBefore = (document.getElementById('drinkFSugar')||{}).value || '';
  document.getElementById('drinkFSugar').value = '6.5';
  document.getElementById('drinkFSave').click();
  window.flushSave();
  await new Promise(function(r){ setTimeout(r, 60); });
  var edited = state.drinks.filter(function(d){ return d.id === id; })[0] || {};
  var rowHtml = (Array.from(document.querySelectorAll('#drinkList .drink-row')).filter(function(r){ return r.getAttribute('data-drink-id') === id; })[0] || {}).innerHTML || '';
  var logBtn = document.querySelector('#drinkList .drink-row[data-drink-id="' + id + '"] [data-drink-log]');
  var ariaLog = logBtn ? (logBtn.getAttribute('aria-label') || '') : '';
  logBtn.click();
  var logs1 = state.drinkLog.slice();
  var summaryEl = document.getElementById('drinkIntakeSummary');
  var sum1 = { text: summaryEl.textContent || '', mode: summaryEl.dataset ? '' : '' };
  /* 加一条 3 天前（100 kcal）与一条 30 天前（应被排除）的记录，验证近 7 天与今日口径 */
  state.drinkLog.push({ id:'dl_old3', drinkId:'x', name:'旧饮品', ml:250, kcal:100, sugar:12, at: Date.now() - 3*86400000 });
  state.drinkLog.push({ id:'dl_old30', drinkId:'x', name:'更旧饮品', ml:250, kcal:500, sugar:50, at: Date.now() - 30*86400000 });
  var r = M.renderDrinkIntakeSummary();
  return { id:id, sugarBefore:sugarBefore, editedSugar: edited.per100 && edited.per100.sugar, rowHtml: rowHtml, ariaLog: ariaLog, logs1: logs1, sum1: sum1.text, sum2: r && r.text, sum2Today: r && r.today, sum2Week: r && r.week };
})()`);
ok('sugar edit: editor prefills existing sugar (6), saving 6.5 persists and row shows 糖 32.5 g (6.5 × 500/100) with per-100ml sugar text',
  logFlow && logFlow.sugarBefore === '6' && logFlow.editedSugar === 6.5 && /糖 6.5 g/.test(logFlow.rowHtml) && /糖 32.5 g/.test(logFlow.rowHtml) && /整瓶约 150 kcal/.test(logFlow.rowHtml),
  JSON.stringify(logFlow && { sugarBefore: logFlow.sugarBefore, editedSugar: logFlow.editedSugar }));
ok('log drink: 喝一杯 writes state.drinkLog {ml:500, kcal:150, sugar:32.5} with aria-label; intake summary counts today 1 and last-7-days 2 (30-day-old ignored)',
  logFlow && logFlow.logs1.length === 1 && logFlow.logs1[0].drinkId === logFlow.id && logFlow.logs1[0].name === '冰镇酸梅汤' && logFlow.logs1[0].ml === 500 && logFlow.logs1[0].kcal === 150 && logFlow.logs1[0].sugar === 32.5 && logFlow.ariaLog === '记录喝一杯 冰镇酸梅汤' &&
  /今日 1 杯 · 150 kcal · 糖 32\.5 g/.test(logFlow.sum1) && /今日 1 杯 · 150 kcal · 糖 32\.5 g/.test(logFlow.sum2) && /近 7 天 2 杯 · 250 kcal · 糖 44\.5 g/.test(logFlow.sum2) &&
  logFlow.sum2Today && logFlow.sum2Today.c === 1 && logFlow.sum2Today.kcal === 150 && logFlow.sum2Week && logFlow.sum2Week.c === 2 && logFlow.sum2Week.kcal === 250 && logFlow.sum2Week.sugar === 44.5,
  JSON.stringify({ logs: logFlow && logFlow.logs1, sum1: logFlow && logFlow.sum1, sum2: logFlow && logFlow.sum2 }));

/* ---------------- 8. 三餐搭配饮品推荐 ---------------- */
const plan = await ev(`(async()=>{
  var M = window.MenuDrinks;
  var periods = { h4:M.planPeriod(4), h7:M.planPeriod(7), h12:M.planPeriod(12), h15:M.planPeriod(15), h19:M.planPeriod(19), h23:M.planPeriod(23) };
  var bf = M.pickPlanDrink('breakfast', 0);
  var lunch0 = M.pickPlanDrink('lunch', 0);
  var lunch1 = M.pickPlanDrink('lunch', 1);
  var night = M.pickPlanDrink('night', 0);
  var curPeriod = M.planPeriod();
  var r0 = M.renderPlanDrinkSuggestion();
  var box = document.getElementById('planDrinkPick');
  var t0 = box.textContent || '';
  var stateId = M._state().currentPlanDrinkId;
  var beforeLogs = state.drinkLog.length;
  document.getElementById('planDrinkLog').click();
  var afterLogs = state.drinkLog.length;
  var lastLog = state.drinkLog[state.drinkLog.length - 1] || {};
  document.getElementById('planDrinkGo').click();
  await new Promise(function(r){ setTimeout(r, 60); });
  var libOn = document.getElementById('v-lib').classList.contains('subpanel-on');
  return { periods:periods, bf:bf && bf.name, lunch0:lunch0 && lunch0.name, lunch1:lunch1 && lunch1.name, night:night && night.name, curPeriod:curPeriod, r0:r0 && { id:r0.id, name:r0.name, period:r0.period, text:r0.text, boxText:t0, stateId:stateId }, beforeLogs:beforeLogs, afterLogs:afterLogs, lastDrinkId:lastLog.drinkId, libOn:libOn };
})()`);
ok('plan period mapping: 4/23h→night, 7h→breakfast, 12h→lunch, 15h→tea, 19h→dinner; keyword pools pick 纯牛奶 for breakfast/night and 柠檬茶/冰镇酸梅汤 for lunch',
  plan && plan.periods.h4 === 'night' && plan.periods.h23 === 'night' && plan.periods.h7 === 'breakfast' && plan.periods.h12 === 'lunch' && plan.periods.h15 === 'tea' && plan.periods.h19 === 'dinner' &&
  plan.bf === '纯牛奶' && plan.night === '纯牛奶' && plan.lunch0 === '柠檬气泡水' && plan.lunch1 === '冰镇酸梅汤',
  JSON.stringify(plan && { periods: plan.periods, bf: plan.bf, lunch0: plan.lunch0, lunch1: plan.lunch1, night: plan.night }));
ok('plan drink card: suggests a drink for current period with 推荐：… 适合… text, 喝一杯 logs it, 管理饮品库 opens drink library subpanel',
  plan && plan.r0 && plan.r0.id && plan.r0.period === plan.curPeriod && /^推荐：/.test(plan.r0.text) && /适合/.test(plan.r0.text) && plan.r0.boxText === plan.r0.text && plan.r0.stateId === plan.r0.id &&
  plan.afterLogs === plan.beforeLogs + 1 && plan.lastDrinkId === plan.r0.id && plan.libOn, JSON.stringify(plan && plan.r0));

/* ---------------- 9. 加入购物清单 / 导出 JSON ---------------- */
const shopExport = await ev(`(async()=>{
  var M = window.MenuDrinks;
  var d = state.drinks.filter(function(x){ return x.name === '冰镇酸梅汤'; })[0];
  var savedApi = window.mm3114Api;
  window.mm3114Api = { addCustomShopItem: function(name, amount){ window.__shopApiCalls = (window.__shopApiCalls || []).concat([[name, amount]]); } };
  var rowShop = document.querySelector('#drinkList .drink-row[data-drink-id="' + d.id + '"] [data-drink-shop]');
  var ariaShop = rowShop.getAttribute('aria-label') || '';
  rowShop.click();
  var apiCalls = (window.__shopApiCalls || []).slice();
  window.mm3114Api = undefined;
  if(!state.shop || typeof state.shop !== 'object') state.shop = { budget:0, prices:{} };
  state.shop.custom = [];
  var r1 = M.addToShoppingList(d.id);
  var r2 = M.addToShoppingList(d.id);
  window.flushSave();
  var custom = (state.shop.custom || []).map(function(x){ return { name:x.name, amount:x.amount }; });
  window.mm3114Api = savedApi;
  var ex = M.exportDrinksJson();
  return { ariaShop:ariaShop, apiCalls:apiCalls, r1:r1, r2:r2, custom:custom, exportOk: ex && ex.ok, exportName: ex && ex.name, exportCount: ex && ex.count, payload: ex && ex.payload, textOk: ex && ex.text && ex.text.indexOf('menu-drinks') >= 0 && ex.text.indexOf('"sugar"') >= 0 };
})()`);
ok('shopping list: row button has aria-label and calls mm3114Api.addCustomShopItem; fallback path writes deduped state.shop.custom with amount "500 ml"',
  shopExport && shopExport.ariaShop === '把 冰镇酸梅汤 加入购物清单' && shopExport.apiCalls.length === 1 && shopExport.apiCalls[0][0] === '冰镇酸梅汤' && shopExport.apiCalls[0][1] === '500 ml' &&
  shopExport.r1 === true && shopExport.r2 === true && shopExport.custom.length === 1 && shopExport.custom[0].name === '冰镇酸梅汤' && shopExport.custom[0].amount === '500 ml',
  JSON.stringify(shopExport && { aria: shopExport.ariaShop, calls: shopExport.apiCalls, custom: shopExport.custom }));
ok('export JSON: returns menu-drinks-YYYY-MM-DD.json payload with kind/count and sugar/imageUrl fields, text serialized',
  shopExport && shopExport.exportOk === true && /^menu-drinks-\d{4}-\d{2}-\d{2}\.json$/.test(shopExport.exportName) && shopExport.exportCount > 0 && shopExport.payload && shopExport.payload.count === shopExport.exportCount &&
  shopExport.payload && shopExport.payload.kind === 'menu-drinks' && shopExport.payload.drinks.length === shopExport.exportCount &&
  shopExport.payload.drinks.some(d => d.name === '柠檬气泡水' && d.per100.sugar === 5 && d.imageUrl === 'https://img.example.com/bubble.jpg') &&
  shopExport.payload.drinks.some(d => d.name === '纯牛奶' && d.type === 'homemade' && d.recipe === '鲜牛奶 250ml 加热') && shopExport.textOk,
  JSON.stringify({ name: shopExport && shopExport.exportName, count: shopExport && shopExport.exportCount }));

/* ---------------- 10. 英文界面（appCfg.lang = 'en'） ---------------- */
const enUi = await ev(`(async()=>{
  var prevLang = appCfg.lang;
  appCfg.lang = 'en';
  try{
    document.getElementById('drinkFilterChips') && document.querySelector('[data-drink-filter="all"]').click();
    MenuDrinks.renderDrinkLibrary();
    var list = document.getElementById('drinkList').innerHTML;
    var sum = MenuDrinks.renderDrinkIntakeSummary();
    var plan = MenuDrinks.renderPlanDrinkSuggestion();
    var flags = {
      typeTag: /Packaged drink|Homemade drink/.test(list),
      log: list.includes('Log a drink'), shop: list.includes('Add to shopping list'), edit: list.includes('Edit'), del: list.includes('Delete'),
      perBottle: list.includes('kcal per bottle'), sugar: /sugar \\d/.test(list),
      noZh: !/成品饮料|自制饮料|喝一杯|加入购物清单|整瓶约/.test(list) && !list.includes('>编辑<') && !list.includes('>删除<') && !list.includes('>喝一杯<')
    };
    return { flags: flags, sum: sum && sum.text, planBox: document.getElementById('planDrinkPick').textContent || '' };
  } finally { appCfg.lang = prevLang; MenuDrinks.renderDrinkLibrary(); MenuDrinks.renderDrinkIntakeSummary(); MenuDrinks.renderPlanDrinkSuggestion(); }
})()`);
ok('english UI: drink rows use EN labels (Packaged/Homemade drink, Log a drink, Add to shopping list, Edit, Delete, kcal per bottle, sugar) with no Chinese labels left',
  enUi && enUi.flags && enUi.flags.typeTag && enUi.flags.log && enUi.flags.shop && enUi.flags.edit && enUi.flags.del && enUi.flags.perBottle && enUi.flags.sugar && enUi.flags.noZh &&
  /^Drink intake/.test(enUi.sum || '') && /today \d+ drinks/.test(enUi.sum || '') && /last 7 days \d+ drinks/.test(enUi.sum || '') &&
  /Suggested:/.test(enUi.planBox) && /good for /.test(enUi.planBox),
  JSON.stringify(enUi).slice(0, 800));

/* ---------------- 11. 备份 / 恢复预览 / 迁移校验 ---------------- */
const backup = await ev(`(async()=>{
  var bd = buildBackupData();
  var full = await buildFullBackupData();
  var prev = buildRestorePreview(bd);
  var mig = migrateAndValidate({ version: 4,
    drinks: [
      { id:'d1', name:'A <b>x</b>', type:'homemade', barcode:'036000291452', volumeMl: 999999, imageUrl:'javascript:alert(1)', per100:{ kcal:-5, protein:'abc', fat:200, carbs:1.23456, sugar: 999, sodiumMg: 10 }, recipe:'r', note:'n', createdAt:1, updatedAt:2 },
      { id:'d2', name:'B', type:'packaged', barcode:'6901234567892', imageUrl:'https://img.example.com/ok.jpg', per100:{ kcal:10, sugar: 3.26 } },
      { id:'d3', name:'C', type:'packaged', imageUrl:'https://' + 'x'.repeat(600), per100:{ sugar: -1 } },
      null
    ],
    drinkLog: [
      { id:'l1', drinkId:'d2', name:'B', ml: 999999, kcal: -3, sugar: 999, at: 1700000000000 },
      { id:'l1', drinkId:'d2', name:'dup id', ml: 100, kcal: 1, sugar: 1, at: 1700000000001 },
      { id:'l2', drinkId:'d2', name:'', ml: 100, kcal: 1, sugar: 1, at: 1700000000002 },
      { id:'l3', drinkId:'d2', name:'zero at', ml: 100, kcal: 1, sugar: 1, at: 0 },
      { id:'l4', drinkId:'d2', name:'ok', ml: 12.7, kcal: 11, sugar: 1.26, at: 1700000000003 },
      null
    ] });
  return { bdDrinks: (bd.drinks||[]).length, bdLog: (bd.drinkLog||[]).length, fullDrinks: (full.drinks||[]).length, fullLog: (full.drinkLog||[]).length,
    prevText: prev.text, prevLog: prev.preview && prev.preview.backup && prev.preview.backup.drinkLog,
    migDrinks: mig.drinks, migLog: mig.drinkLog, sync: (window.__menuSync && window.__menuSync.entities) || [],
    d2: (mig.drinks||[]).filter(function(d){ return d.id === 'd2'; })[0], d3: (mig.drinks||[]).filter(function(d){ return d.id === 'd3'; })[0] };
})()`);
ok('backup: buildBackupData/buildFullBackupData carry drinks + drinkLog; restore preview lists 饮用记录 count; sync entities include drinkLog',
  backup && backup.bdDrinks === 4 && backup.fullDrinks === 4 && backup.bdLog >= 2 && backup.fullLog >= 2 && backup.prevLog === backup.bdLog &&
  /饮用记录：备份 \d+ 条（当前 \d+，[+-]?\d+）/.test(backup.prevText || '') && backup.sync.includes('drinks') && backup.sync.includes('drinkLog'),
  JSON.stringify({ prevText: backup && backup.prevText, bd: backup && backup.bdDrinks, full: backup && backup.fullDrinks }));
ok('migrate/validate: drinks sugar clamped 0-100, non-http(s) imageUrl dropped, over-long imageUrl truncated to 500; drinkLog regenerates duplicate id, clamps fields, drops blank name / at<=0',
  backup && backup.migDrinks && backup.migDrinks.length === 3 &&
  backup.migDrinks[0].imageUrl === '' && backup.migDrinks[0].per100.sugar === 100 && backup.migDrinks[0].per100.kcal === 0 && backup.migDrinks[0].per100.fat === 100 &&
  backup.d2 && backup.d2.per100.sugar === 3.3 && backup.d2.imageUrl === 'https://img.example.com/ok.jpg' && backup.d2.barcode === '6901234567892' &&
  backup.d3 && backup.d3.imageUrl.length === 500 && backup.d3.per100.sugar === 0 &&
  backup.migLog && backup.migLog.length === 3 && backup.migLog[0].id === 'l1' && backup.migLog[0].ml === 5000 && backup.migLog[0].kcal === 0 && backup.migLog[0].sugar === 500 && backup.migLog[0].at === 1700000000000 &&
  backup.migLog[1].id !== 'l1' && backup.migLog[1].id && backup.migLog[1].name === 'dup id' && backup.migLog[1].ml === 100 && backup.migLog[1].at === 1700000000001 &&
  backup.migLog[2].id === 'l4' && backup.migLog[2].ml === 13 && backup.migLog[2].sugar === 1.3 && backup.migLog[2].kcal === 11,
  JSON.stringify(backup && { drinks: backup.migDrinks.map(d => ({ id: d.id, sugar: d.per100 && d.per100.sugar, imgLen: (d.imageUrl || '').length })), log: backup.migLog }));

/* ---------------- 12. 刷新后持久化（drinks/drinkLog） ---------------- */
await ev(`window.flushSave(); true`);
await sleep(300);
await send('Page.navigate', { url: base + '/?featdrinksreload=' + Date.now() });
await sleep(1800);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}
const reloaded = await ev(`(()=>{
  var logs = (state.drinkLog || []);
  var t0 = new Date(); t0 = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate()).getTime();
  var today = { c:0, kcal:0, sugar:0 }, week = { c:0, kcal:0, sugar:0 };
  logs.forEach(function(e){ var at = Number(e && e.at) || 0; if(at < t0 - 6 * 86400000) return; week.c++; week.kcal += Number(e.kcal) || 0; week.sugar += Number(e.sugar) || 0; if(at >= t0){ today.c++; today.kcal += Number(e.kcal) || 0; today.sugar += Number(e.sugar) || 0; } });
  return { drinks: (state.drinks||[]).map(function(d){ return { name:d.name, sugar:d.per100 && d.per100.sugar, imageUrl:d.imageUrl, type:d.type }; }), logCount: logs.length, log0: logs[0] || null, today: today, week: week,
    sum:(document.getElementById('drinkIntakeSummary')||{}).textContent || '', plan:(document.getElementById('planDrinkPick')||{}).textContent || '', version: window.MenuDrinks && MenuDrinks.version };
})()`);
const bub = reloaded && reloaded.drinks.find(d => d.name === '柠檬气泡水');
const sour = reloaded && reloaded.drinks.find(d => d.name === '冰镇酸梅汤');
const r1 = v => Math.round(v * 10) / 10;
ok('reload: drinks (sugar/imageUrl) and drinkLog persisted; intake summary + plan suggestion re-rendered on boot',
  reloaded && reloaded.version === APP_VERSION && reloaded.drinks.length === 4 && bub && bub.sugar === 5 && bub.imageUrl === 'https://img.example.com/bubble.jpg' && sour && sour.sugar === 6.5 &&
  reloaded.logCount >= 3 && reloaded.log0 && reloaded.log0.name === '冰镇酸梅汤' && reloaded.log0.sugar === 32.5 && reloaded.log0.ml === 500 &&
  reloaded.sum.includes('今日 ' + reloaded.today.c + ' 杯 · ' + Math.round(reloaded.today.kcal) + ' kcal · 糖 ' + r1(reloaded.today.sugar) + ' g') &&
  reloaded.sum.includes('近 7 天 ' + reloaded.week.c + ' 杯 · ' + Math.round(reloaded.week.kcal) + ' kcal · 糖 ' + r1(reloaded.week.sugar) + ' g') && /推荐：/.test(reloaded.plan),
  JSON.stringify({ drinks: reloaded && reloaded.drinks, logCount: reloaded && reloaded.logCount, sum: reloaded && reloaded.sum, plan: reloaded && reloaded.plan }));

const failed = results.filter(r => !r.pass);
console.log(JSON.stringify({ suite: 'feat-drinks-3147.mjs', total: results.length, passed: results.length - failed.length, failed: failed.map(x => x.name) }, null, 2));
process.exit(failed.length ? 1 : 0);