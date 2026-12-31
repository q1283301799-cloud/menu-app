import { APP_VERSION } from '../_version.mjs';
// v3.157 新增回归：菜品子选项「饮品库」（条形码查询/输入、拍照图片条码识别、手动添加/编辑/删除、成品/自制分类、
// 备份/恢复预览/迁移校验/局域网与 WebDAV 同步字段）+ 工具页分组修正（设备/网络/实用/背景音乐）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const port = Number(process.argv[2] || 9562);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 700) }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + detail}`); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

/* ---------------- 静态结构检查 ---------------- */
const indexSrc = read('android/app/assets/index.html');
const coreSrc = ['core-utils.js','storage-layer.js','app-core.js','tools-hub.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js','diagnostics.js','storage-overview.js','i18n-core.js','state-migration.js','backup-domain.js','file-migration.js'].map(x => read('android/app/assets/js/' + x)).join('\n');
const modulesSrc = read('android/app/assets/js/menu-modules.js');
const apiSrc = read('android/app/assets/js/api-center.js');
const drinksSrc = read('android/app/assets/js/drinks-module.js');
const btSrc = read('android/app/assets/js/backup-tools.js');

const libBlock = (() => { const a = indexSrc.indexOf('<section class="view on" id="v-lib">'); const b = indexSrc.indexOf('</section>', a); return indexSrc.slice(a, b); })();
ok('static: v-lib has 菜品/饮品库 subnav and drinkLibraryCard subpanel with barcode/manual/filter controls',
  /<div class="view-subnav">[\s\S]*?<button data-panel="" class="on"[^>]*>菜品<\/button>[\s\S]*?<button data-panel="drinkLibraryCard"[^>]*>饮品库<\/button>[\s\S]*?<\/div>/.test(libBlock) &&
  libBlock.includes('class="card subpanel-card" id="drinkLibraryCard"') &&
  ['id="drinkBarcode"', 'id="drinkBarcodeAdd"', 'id="drinkScanPicBtn"', 'id="drinkScanFile"', 'id="drinkSearch"', 'id="drinkManualAdd"', 'id="drinkFilterChips"', 'data-drink-filter="packaged"', 'data-drink-filter="homemade"', 'id="drinkList"', 'id="drinkCount"'].every(x => libBlock.includes(x)),
  'lib block markers missing');
ok('static: drinks-module.js loaded after api-center.js with current version cache-buster',
  indexSrc.includes('<script src="/js/drinks-module.js?v=' + APP_VERSION + '"></script>') && indexSrc.indexOf('api-center.js?v=' + APP_VERSION) < indexSrc.indexOf('drinks-module.js?v=' + APP_VERSION));
ok('static: tools tabs renamed to 背景音乐 and every tool card declares its own data-tool-group',
  indexSrc.includes('data-tools-tab="music">背景音乐</button>') &&
  indexSrc.includes('id="hardwareCard"') && /data-tool-group="device"[^>]*id="hardwareCard"|id="hardwareCard"[^>]*data-tool-group="device"/.test(indexSrc) &&
  /class="card tools-card" data-tool-group="device" id="memCard"/.test(indexSrc) &&
  /class="card tools-card" data-tool-group="network" id="customDownloadCard"/.test(indexSrc) &&
  /id="p2pCard"/.test(indexSrc) && /data-tool-group="network" id="p2pCard"/.test(indexSrc) &&
  /data-tool-group="utility" id="compassCard"/.test(indexSrc) && /data-tool-group="utility" id="altitudeCard"/.test(indexSrc) && /data-tool-group="utility" id="calculatorCard"/.test(indexSrc) &&
  /data-tool-group="music" id="musicCard"/.test(indexSrc));
ok('static: initToolsGroups no longer relies on positional index array and falls back to utility',
  !/const groups = \['device','device','network'/.test(coreSrc) && /if\(!card\.dataset\.toolGroup\) card\.dataset\.toolGroup = 'utility'/.test(coreSrc));
ok('static: drinks state wired into DEF/migrate/backup/full-backup/apply and backup preview + sync entities',
  /banquets:\[\],\s*drinks:\[\],/.test(coreSrc) &&
  coreSrc.includes('out.drinks.push(') && coreSrc.includes('out.drinks = out.drinks.slice(0, 2000)') &&
  coreSrc.includes('drinks: clone(state.drinks || [])') && coreSrc.includes('data.drinks = clone(state.drinks || [])') && coreSrc.includes('state.drinks = data.drinks.filter(') &&
  btSrc.includes('饮品库：备份 ') && btSrc.includes('drinks: (data.drinks || []).length') &&
  /SYNC_ENTITIES = \[[^\]]*'drinks'/.test(modulesSrc) && modulesSrc.includes("'wallImages','drinks'") &&
  modulesSrc.includes("id==='drinkLibraryCard'") && modulesSrc.includes('MenuDrinks.renderDrinkLibrary'));
ok('static: api-center exposes lookupBarcodeProduct reusing Open Food Facts cache & apiRecord; drinks module uses window.lookupBarcodeProduct + save(\'drinks\')',
  /window\.lookupBarcodeProduct = lookupBarcodeProduct/.test(apiSrc) && apiSrc.includes('offCacheGet(url)') && apiSrc.includes("apiRecord('nutrition'") &&
  drinksSrc.includes('window.lookupBarcodeProduct') && drinksSrc.includes("window.save('drinks')") && /window\.MenuDrinks\s*=\s*\{/.test(drinksSrc));

/* ---------------- 连接页面 ---------------- */
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => { const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), new Promise(res => setTimeout(() => res({ exceptionDetails: { text: 'evaluate timeout (15s)' } }), 15000))]); if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text }; return r.result?.value; };
const waitFor = async (expr, tries = 80, gap = 100) => { for (let i = 0; i < tries; i++) { if (await ev(expr)) return true; await sleep(gap); } return false; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: base + '/?featdrinks=' + Date.now() });
await sleep(1000);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1800);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}

const boot = await ev(`({ menuDrinks: !!(window.MenuDrinks && window.MenuDrinks.version === '${APP_VERSION}'), lookup: typeof window.lookupBarcodeProduct === 'function', drinksIsArray: Array.isArray(state.drinks), autoBackup: (typeof backupCfg !== 'undefined' && backupCfg.auto) })`);
ok('boot: MenuDrinks ' + APP_VERSION + ' + lookupBarcodeProduct loaded, state.drinks defaults to []', boot && boot.menuDrinks && boot.lookup && boot.drinksIsArray, JSON.stringify(boot));
await ev(`backupCfg.auto = false; if(typeof window.stopAutoBackup === 'function'){ try{ stopAutoBackup(); }catch(e){} } true`);

/* ---------------- 1. 工具页分组 + v3.157 工具中心/独立子页 ---------------- */
const grouping = await ev(`(async()=>{
  document.querySelector('[data-view="tools"]').click();
  const wait = ms => new Promise(r=>setTimeout(r, ms));
  const tab = id => { const b = document.querySelector('#toolsTabs [data-tools-tab="' + id + '"]'); if (b) b.click(); };
  const grp = id => { const el=document.getElementById(id); return el ? (el.dataset.toolGroup || '') : null; };
  const visibleCards = ()=>Array.from(document.querySelectorAll('#v-tools > .card')).filter(c=>!c.hidden).map(c=>c.id);
  const tiles = ()=>Array.from(document.querySelectorAll('#toolsHubGrid .tool-tile')).map(b=>({ id: b.dataset.toolOpen, name: ((b.querySelector('.tt-name')||{}).textContent||'').trim() }));
  try{
    await wait(80); for(let i=0;i<40;i++){ const oc=document.getElementById('ocrImportCard'); if(oc && oc.hidden) break; await wait(50); }
    const groups = {
      hardwareCard: grp('hardwareCard'), memCard: grp('memCard'), customDownloadCard: grp('customDownloadCard'), p2pCard: grp('p2pCard'),
      compassCard: grp('compassCard'), altitudeCard: grp('altitudeCard'), calculatorCard: grp('calculatorCard'), musicCard: grp('musicCard'),
      nutritionCard: grp('nutritionCard'), bodyCard: grp('bodyCard')
    };
    const tabLabel = ((document.querySelector('#toolsTabs [data-tools-tab="music"]')||{}).textContent || '').trim();
    const allHaveGroup = Array.from(document.querySelectorAll('#v-tools > .card')).every(c=>['device','network','utility','music'].includes(c.dataset.toolGroup));
    const hubVisible = !document.getElementById('toolsHub').hidden;
    const allTiles = tiles();
    const allVisibleCards = visibleCards();
    tab('music'); await wait(60);
    const musicTiles = tiles();
    const musicWhileHub = { hubVisible: !document.getElementById('toolsHub').hidden, visibleCards: visibleCards() };
    const musicTile = document.querySelector('#toolsHubGrid [data-tool-open="musicCard"]');
    if (musicTile) musicTile.click();
    await wait(80);
    const musicDetail = {
      hubHidden: document.getElementById('toolsHub').hidden, headShown: !document.getElementById('toolsDetailHead').hidden,
      title: (document.getElementById('toolsDetailTitle')||{}).textContent||'', visibleCards: visibleCards(), hash: location.hash
    };
    const backRet = window.onAndroidBack ? window.onAndroidBack() : null;
    await wait(60);
    const musicAfterBack = { hubVisible: !document.getElementById('toolsHub').hidden, visibleCards: visibleCards(), hash: location.hash, detailHidden: document.getElementById('toolsDetailHead').hidden };
    tab('network'); await wait(50); const networkTiles = tiles().map(t=>t.id);
    tab('utility'); await wait(50); const utilityTiles = tiles();
    const calcTile = document.querySelector('#toolsHubGrid [data-tool-open="calculatorCard"]');
    if (calcTile) calcTile.click();
    await wait(60);
    const calcDetail = { title: (document.getElementById('toolsDetailTitle')||{}).textContent||'', visibleCards: visibleCards(), hash: location.hash };
    const calcBackBtn = document.getElementById('toolsBack'); if (calcBackBtn) calcBackBtn.click();
    await wait(60);
    const calcAfterBack = { hubVisible: !document.getElementById('toolsHub').hidden, hash: location.hash };
    tab('device'); await wait(50); const deviceTiles = tiles().map(t=>t.id);
    tab('all'); await wait(50);
    return { groups, tabLabel, allHaveGroup, hubVisible, allTiles, allVisibleCards, musicTiles, musicWhileHub, musicDetail, backRet, musicAfterBack, networkTiles, utilityTiles, calcDetail, calcAfterBack, deviceTiles, subBarHiddenInAll: document.getElementById('toolsSubTabs').hidden, switchFn: typeof window.switchToolsTab };
  }catch(e){ return { __error: String(e && e.stack || e) }; }
})()`);
ok('tools grouping: hardware/memory -> device, custom download/P2P -> network, compass/altitude/calculator/nutrition/body -> utility, background music -> music',
  grouping && grouping.groups && grouping.groups.hardwareCard === 'device' && grouping.groups.memCard === 'device' &&
  grouping.groups.customDownloadCard === 'network' && grouping.groups.p2pCard === 'network' &&
  grouping.groups.compassCard === 'utility' && grouping.groups.altitudeCard === 'utility' && grouping.groups.calculatorCard === 'utility' && grouping.groups.nutritionCard === 'utility' && grouping.groups.bodyCard === 'utility' &&
  grouping.groups.musicCard === 'music' && grouping.allHaveGroup, JSON.stringify(grouping));
ok('tools hub v3.157: tiles only in hub, group tabs filter tiles, clicking a tile opens an isolated subpage and back returns to hub',
  grouping && grouping.hubVisible && grouping.allTiles.length >= 10 && grouping.allVisibleCards.length === 0 &&
  grouping.tabLabel === '背景音乐' && grouping.musicTiles.length === 1 && grouping.musicTiles[0].id === 'musicCard' && grouping.musicTiles[0].name === '背景音乐' &&
  grouping.musicWhileHub.hubVisible && grouping.musicWhileHub.visibleCards.length === 0 &&
  grouping.musicDetail.hubHidden && grouping.musicDetail.headShown && grouping.musicDetail.title === '背景音乐' && grouping.musicDetail.visibleCards.join('|') === 'musicCard' && /#tools\/musicCard$/.test(grouping.musicDetail.hash) &&
  grouping.backRet === true && grouping.musicAfterBack.hubVisible && grouping.musicAfterBack.visibleCards.length === 0 && grouping.musicAfterBack.hash.indexOf('#tools/') < 0 && grouping.musicAfterBack.detailHidden &&
  grouping.networkTiles.includes('customDownloadCard') && grouping.networkTiles.includes('p2pCard') && !grouping.networkTiles.includes('musicCard') &&
  grouping.utilityTiles.some(t=>t.id==='calculatorCard' && t.name==='计算器') && !grouping.utilityTiles.some(t=>t.id==='musicCard') &&
  grouping.calcDetail.title === '计算器' && grouping.calcDetail.visibleCards.join('|') === 'calculatorCard' && /#tools\/calculatorCard$/.test(grouping.calcDetail.hash) &&
  grouping.calcAfterBack.hubVisible && grouping.calcAfterBack.hash.indexOf('#tools/') < 0 &&
  grouping.deviceTiles.includes('hardwareCard') && grouping.deviceTiles.includes('memCard') && !grouping.deviceTiles.includes('calculatorCard') &&
  grouping.subBarHiddenInAll === true, JSON.stringify(grouping));

/* ---------------- 2. 菜品子选项切换 ---------------- */
const subnav = await ev(`(()=>{
  document.querySelector('[data-view="lib"]').click();
  const lib = document.getElementById('v-lib');
  const bar = lib.querySelector('.view-subnav');
  const drinkBtn = bar.querySelector('[data-panel="drinkLibraryCard"]');
  const dishBtn = bar.querySelector('[data-panel=""]');
  drinkBtn.click();
  const card = document.getElementById('drinkLibraryCard');
  const on = { subpanelOn: lib.classList.contains('subpanel-on'), cardVisible: card.getBoundingClientRect().width > 0 && card.getBoundingClientRect().height > 0, dishHidden: document.getElementById('dishGrid').getBoundingClientRect().width === 0, pressed: drinkBtn.getAttribute('aria-pressed'), cards: document.querySelectorAll('#drinkLibraryCard').length, isSubpanel: card.classList.contains('subpanel-card') };
  dishBtn.click();
  const back = { subpanelOn: lib.classList.contains('subpanel-on'), dishVisible: document.getElementById('dishGrid').getBoundingClientRect().width > 0, cardHidden: card.getBoundingClientRect().width === 0, pressed: dishBtn.getAttribute('aria-pressed') };
  drinkBtn.click();
  const again = lib.classList.contains('subpanel-on') && card.getBoundingClientRect().width > 0;
  const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
  return { on, back, again, overflow };
})()`);
ok('subnav: 饮品库 button opens drinkLibraryCard panel (hides dish grid) and 菜品 returns; no horizontal overflow',
  subnav && subnav.on && subnav.on.subpanelOn && subnav.on.cardVisible && subnav.on.dishHidden && subnav.on.pressed === 'true' && subnav.on.cards === 1 && subnav.on.isSubpanel && subnav.back && !subnav.back.subpanelOn && subnav.back.dishVisible && subnav.back.cardHidden && subnav.back.pressed === 'true' && subnav.again && !subnav.overflow, JSON.stringify(subnav));

/* ---------------- 3. 条形码工具与纯 JS 解码 ---------------- */
const codec = await ev(`(()=>{
  const M = window.MenuDrinks;
  return {
    norm12: M.normalizeBarcode('036000291452'), normSpaced: M.normalizeBarcode('690 1234-567892'), norm8: M.normalizeBarcode('96385074'), norm14: M.normalizeBarcode('12345678901234'),
    valid8: M.isValidBarcode('96385074'), invalidShort: M.isValidBarcode('1234567'), invalidLong: M.isValidBarcode('123456789012345'), invalidAlpha: M.isValidBarcode('abc'),
    chk13: M.validateBarcodeChecksum('6901234567892'), chk13bad: M.validateBarcodeChecksum('6901234567890'), chk8: M.validateBarcodeChecksum('96385074'), chk12: M.validateBarcodeChecksum('036000291452'),
    vol330: M.parseVolumeMl('330ml'), volL: M.parseVolumeMl('1.5 L'), volCn: M.parseVolumeMl('500 毫升'), volNone: M.parseVolumeMl('6 罐')
  };
})()`);
ok('codec helpers: normalize (UPC-A 12->13, strip non-digits), validity 8-14 digits, checksum, volume parse',
  codec && codec.norm12 === '0036000291452' && codec.normSpaced === '6901234567892' && codec.norm8 === '96385074' && codec.norm14 === '12345678901234' &&
  codec.valid8 === true && codec.invalidShort === false && codec.invalidLong === false && codec.invalidAlpha === false &&
  codec.chk13 === true && codec.chk13bad === false && codec.chk8 === true && codec.chk12 === true &&
  codec.vol330 === 330 && codec.volL === 1500 && codec.volCn === 500 && codec.volNone === 0, JSON.stringify(codec));

const decoded = await ev(`(async()=>{
  const L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
  const comp = s=>s.split('').map(c=>c==='0'?'1':'0').join('');
  const G=L.map(s=>comp(s).split('').reverse().join(''));
  const R=L.map(comp);
  const PAR=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
  function ean13Bits(code13){
    let bits='101'; const par=PAR[Number(code13[0])];
    for(let i=1;i<=6;i++) bits += (par[i-1]==='L'?L:G)[Number(code13[i])];
    bits += '01010';
    for(let i=7;i<=12;i++) bits += R[Number(code13[i])];
    return bits + '101';
  }
  function ean8Bits(code8){
    let bits='101';
    for(let i=0;i<4;i++) bits += L[Number(code8[i])];
    bits += '01010';
    for(let i=4;i<8;i++) bits += R[Number(code8[i])];
    return bits + '101';
  }
  function draw(bits, mod, height, margin, mode){
    const cvs=document.createElement('canvas');
    const bars = bits.length * mod + margin * 2;
    cvs.width = bars; cvs.height = height + 40;
    const ctx = cvs.getContext('2d');
    ctx.fillStyle='#ffffff'; ctx.fillRect(0,0,cvs.width,cvs.height);
    ctx.fillStyle='#111111';
    const midStart = bits.length === 95 ? 45 : 31;
    const midEnd = midStart + 5;
    for(let i=0;i<bits.length;i++){
      if(bits[i] !== '1') continue;
      const guard = i < 3 || (i >= midStart && i < midEnd) || i >= bits.length - 3;
      ctx.fillRect(margin + i * mod, 12, mod, guard ? height + 16 : height);
    }
    if(mode === 'noise'){
      // 轻微背景底纹，模拟实拍纸面
      ctx.fillStyle='rgba(160,160,160,0.25)';
      for(let x=0;x<cvs.width;x+=7) ctx.fillRect(x, 0, 2, 12);
    }
    return cvs;
  }
  const decodeCanvas = cvs => window.MenuDrinks.decodeBarcodeFromImageData(cvs.getContext('2d').getImageData(0,0,cvs.width,cvs.height));
  const c13 = draw(ean13Bits('6901234567892'), 3, 60, 18);
  const r13 = decodeCanvas(c13);
  const c13b = draw(ean13Bits('4006381333931'), 2, 50, 22);
  const r13b = decodeCanvas(c13b);
  const c8 = draw(ean8Bits('96385074'), 4, 52, 20);
  const r8 = decodeCanvas(c8);
  const cupc = draw(ean13Bits('0036000291452'), 3, 60, 16);
  const rUpc = decodeCanvas(cupc);
  const cnoise = draw(ean13Bits('6901234567892'), 3, 60, 18, 'noise');
  const rNoise = decodeCanvas(cnoise);
  // 90° 旋转后的图片：只能靠纵向扫描识别
  const rot = document.createElement('canvas'); rot.width = c13.height + 30; rot.height = c13.width + 30;
  const rctx = rot.getContext('2d'); rctx.fillStyle='#ffffff'; rctx.fillRect(0,0,rot.width,rot.height);
  rctx.translate(rot.width/2, rot.height/2); rctx.rotate(Math.PI/2); rctx.drawImage(c13, -c13.width/2, -c13.height/2);
  const rRot = window.MenuDrinks.decodeBarcodeFromImageData(rot.getContext('2d').getImageData(0,0,rot.width,rot.height));
  const rRotCanvas = await window.MenuDrinks.decodeBarcodeFromCanvas(rot);
  // 非条码图片（纯文字灰块）不应误识别
  const blank = document.createElement('canvas'); blank.width=360; blank.height=140;
  const bctx = blank.getContext('2d'); bctx.fillStyle='#ffffff'; bctx.fillRect(0,0,360,140); bctx.fillStyle='#222222'; bctx.fillRect(40,50,120,18); bctx.fillRect(190,40,90,40);
  const rBlank = decodeCanvas(blank);
  return { r13, r13b, r8, rUpc, rNoise, rRot, rRotCanvas, rBlank };
})()`);
ok('pure JS decoder reads EAN-13 (2 module widths, mild noise), EAN-8 and UPC-A from rendered images; rotated image works via column scan; non-barcode returns empty',
  decoded && decoded.r13 === '6901234567892' && decoded.r13b === '4006381333931' && decoded.r8 === '96385074' && decoded.rUpc === '0036000291452' && decoded.rNoise === '6901234567892' && decoded.rRot === '6901234567892' && decoded.rRotCanvas === '6901234567892' && decoded.rBlank === '', JSON.stringify(decoded));

/* ---------------- 4. 条码添加（Open Food Facts 查询结果预填，桩替换网络） ---------------- */
await ev(`window.__drinkLookups=[]; window.__origLookupProduct=window.lookupBarcodeProduct;
  window.lookupBarcodeProduct = async function(code){
    window.__drinkLookups.push(code);
    if(code === '6901234567892') return { code:'6901234567892', name:'可口可乐 零度', brand:'可口可乐', quantity:'330ml', per100:{ kcal:0, protein:0, fat:0, carbs:0, sodiumMg:120 } };
    return null;
  }; true`);
await ev(`(()=>{ const i=document.getElementById('drinkBarcode'); i.value='690 1234-567892'; document.getElementById('drinkBarcodeAdd').click(); return true; })()`);
const modalOpened = await waitFor(`!!document.getElementById('drinkFName') && document.getElementById('modal').classList.contains('show')`, 60, 100);
const prefill = await ev(`({ name:(document.getElementById('drinkFName')||{}).value||'', brand:(document.getElementById('drinkFBrand')||{}).value||'', vol:(document.getElementById('drinkFVolume')||{}).value||'', kcal:(document.getElementById('drinkFKcal')||{}).value||'', sodium:(document.getElementById('drinkFSodium')||{}).value||'', barcode:(document.getElementById('drinkFBarcode')||{}).value||'', type:(document.getElementById('drinkFType')||{}).value||'', hint:(document.getElementById('drinkFHint')||{}).textContent||'', lookups: window.__drinkLookups.slice(), status:(document.getElementById('drinkScanStatus')||{}).textContent||'' })`);
ok('barcode add: queries Open Food Facts with normalized EAN-13, prefills name/brand/volume/nutrition, keeps packaged type',
  modalOpened && prefill && prefill.name === '可口可乐 零度' && prefill.brand === '可口可乐' && prefill.vol === '330' && String(prefill.kcal) === '0' && String(prefill.sodium) === '120' && prefill.barcode === '6901234567892' && prefill.type === 'packaged' &&
  prefill.lookups.join(',') === '6901234567892' && /Open Food Facts/.test(prefill.hint) && /已从 Open Food Facts/.test(prefill.status), JSON.stringify(prefill));

await ev(`document.getElementById('drinkFSave').click(); window.flushSave(); true`);
await sleep(120);
const afterBarcode = await ev(`(()=>{
  const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
  const d = state.drinks[0] || {};
  const stats = window.__saveQueueStats ? window.__saveQueueStats() : {};
  return { count: state.drinks.length, name: d.name, type: d.type, barcode: d.barcode, vol: d.volumeMl, kcal: d.per100 && d.per100.kcal, sodium: d.per100 && d.per100.sodiumMg, stored: (raw.drinks || []).length,
    modalOpen: document.getElementById('modal').classList.contains('show'), countText: (document.getElementById('drinkCount')||{}).textContent || '', listHtml: document.getElementById('drinkList').innerHTML, lastSaved: stats.lastSaved || [] };
})()`);
ok('barcode add: saving writes state.drinks + localStorage via save(\'drinks\') and renders 成品饮料 row with 整瓶 kcal',
  afterBarcode && afterBarcode.count === 1 && afterBarcode.name === '可口可乐 零度' && afterBarcode.type === 'packaged' && afterBarcode.barcode === '6901234567892' && afterBarcode.vol === 330 && afterBarcode.kcal === 0 && afterBarcode.sodium === 120 &&
  afterBarcode.stored === 1 && afterBarcode.modalOpen === false && /共 1 款/.test(afterBarcode.countText) && afterBarcode.listHtml.includes('可口可乐 零度') && afterBarcode.listHtml.includes('成品饮料') && afterBarcode.listHtml.includes('330 ml') && afterBarcode.listHtml.includes('条码 6901234567892') && afterBarcode.listHtml.includes('整瓶约 0 kcal') &&
  afterBarcode.lastSaved.includes('drinks'), JSON.stringify(Object.assign({}, afterBarcode, { listHtml: afterBarcode && afterBarcode.listHtml ? afterBarcode.listHtml.slice(0, 300) : '' })));

/* 重复条码 → 直接打开已有饮品编辑，不再请求网络 */
const dup = await ev(`(async()=>{
  window.__drinkLookups.length = 0;
  document.getElementById('drinkBarcode').value = '6901234567892';
  document.getElementById('drinkBarcodeAdd').click();
  await new Promise(r=>setTimeout(r, 80));
  return { title: (document.querySelector('#sheet h3')||{}).textContent || '', name: (document.getElementById('drinkFName')||{}).value || '', lookups: window.__drinkLookups.length, hint: (document.getElementById('drinkFHint')||{}).textContent || '', status: (document.getElementById('drinkScanStatus')||{}).textContent || '', modalOpen: document.getElementById('modal').classList.contains('show') };
})()`);
ok('barcode add: existing barcode opens the saved drink for editing without a second lookup',
  dup && dup.title === '编辑饮品' && dup.name === '可口可乐 零度' && dup.lookups === 0 && dup.modalOpen && /已在饮品库中/.test(dup.hint) && /已在饮品库中/.test(dup.status), JSON.stringify(dup));
await ev(`window.closeModal(); true`);

/* 未收录条码 → 预填条码后手动补全 */
const notFound = await ev(`(async()=>{
  window.__drinkLookups.length = 0;
  document.getElementById('drinkBarcode').value = '6900000000000';
  document.getElementById('drinkBarcodeAdd').click();
  await new Promise(r=>setTimeout(r, 80));
  return { title: (document.querySelector('#sheet h3')||{}).textContent || '', name: (document.getElementById('drinkFName')||{}).value || '', barcode: (document.getElementById('drinkFBarcode')||{}).value || '', hint: (document.getElementById('drinkFHint')||{}).textContent || '', status: (document.getElementById('drinkScanStatus')||{}).textContent || '', statusErr: document.getElementById('drinkScanStatus').classList.contains('err'), lookups: window.__drinkLookups.slice(), btnText: (document.getElementById('drinkBarcodeAdd')||{}).textContent || '', btnDisabled: (document.getElementById('drinkBarcodeAdd')||{}).disabled };
})()`);
ok('barcode add: unknown code prefills barcode, shows 未收录 hint (warn style) and keeps manual entry available',
  notFound && notFound.title === '添加饮品' && notFound.name === '' && notFound.barcode === '6900000000000' && /未收录/.test(notFound.hint) && /未收录/.test(notFound.status) && notFound.statusErr === true && notFound.lookups.join(',') === '6900000000000' && notFound.btnText === '条码添加' && notFound.btnDisabled === false, JSON.stringify(notFound));
await ev(`window.closeModal(); true`);

/* 查询失败（例如 API 停用/断网）→ 打开手动填写并提示原因 */
const failCase = await ev(`(async()=>{
  window.lookupBarcodeProduct = async function(){ throw new Error('模拟网络失败'); };
  document.getElementById('drinkBarcode').value = '6909876543210';
  const r = await window.MenuDrinks.addByBarcode('6909876543210');
  const out = { r, hint: (document.getElementById('drinkFHint')||{}).textContent || '', barcode: (document.getElementById('drinkFBarcode')||{}).value || '', status: (document.getElementById('drinkScanStatus')||{}).textContent || '' };
  window.closeModal();
  return out;
})()`);
ok('barcode add: lookup failure falls back to manual form prefilled with barcode and the error reason',
  failCase && failCase.r && failCase.r.ok === false && failCase.r.notFound === true && failCase.barcode === '6909876543210' && /模拟网络失败/.test(failCase.hint) && /模拟网络失败/.test(failCase.status), JSON.stringify(failCase));

/* 非法条码：不弹窗不请求 */
const badInput = await ev(`(async()=>{
  const before = window.__drinkLookups.length;
  document.getElementById('drinkBarcode').value = '12ab';
  const r = await window.MenuDrinks.addByBarcode('12ab');
  return { r, modalOpen: document.getElementById('modal').classList.contains('show'), lookupsAdded: window.__drinkLookups.length - before };
})()`);
ok('barcode add: invalid input rejected without opening modal or sending request',
  badInput && badInput.r && badInput.r.ok === false && badInput.r.reason === 'invalid' && badInput.modalOpen === false && badInput.lookupsAdded === 0, JSON.stringify(badInput));

/* ---------------- 5. 手动添加自制饮料 ---------------- */
const manual = await ev(`(()=>{
  document.getElementById('drinkManualAdd').click();
  const set = (id, v)=>{ const el=document.getElementById(id); el.value = v; };
  set('drinkFName', '自制柠檬气泡水');
  set('drinkFType', 'homemade');
  set('drinkFBrand', '');
  set('drinkFVolume', '400');
  set('drinkFKcal', '25');
  set('drinkFProtein', '0.1');
  set('drinkFFat', '0');
  set('drinkFCarbs', '6.2');
  set('drinkFSodium', '5');
  set('drinkFRecipe', '柠檬汁 30ml + 气泡水 350ml + 蜂蜜 10g，加冰摇匀');
  set('drinkFNote', '夏天常做');
  document.getElementById('drinkFSave').click();
  window.flushSave();
  const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
  return { count: state.drinks.length, stored: (raw.drinks || []).length, modalOpen: document.getElementById('modal').classList.contains('show'), listHtml: document.getElementById('drinkList').innerHTML, second: state.drinks[1] || null, countText: (document.getElementById('drinkCount')||{}).textContent || '' };
})()`);
ok('manual add: 自制饮料 saved with recipe/notes/per100ml nutrition, row shows 自制饮料 tag, 配方 and full-bottle kcal (400ml * 25kcal/100ml = 100 kcal)',
  manual && manual.count === 2 && manual.stored === 2 && manual.modalOpen === false && manual.second && manual.second.type === 'homemade' && manual.second.name === '自制柠檬气泡水' && manual.second.volumeMl === 400 && manual.second.barcode === '' &&
  manual.second.per100 && manual.second.per100.kcal === 25 && manual.second.per100.protein === 0.1 && manual.second.per100.carbs === 6.2 && manual.second.per100.sodiumMg === 5 &&
  manual.second.recipe.indexOf('柠檬汁 30ml') === 0 && manual.second.note === '夏天常做' &&
  manual.listHtml.includes('自制柠檬气泡水') && manual.listHtml.includes('自制饮料') && manual.listHtml.includes('整瓶约 100 kcal') && manual.listHtml.includes('配方：柠檬汁 30ml') && manual.listHtml.includes('备注：夏天常做') &&
  /成品 1 · 自制 1/.test(manual.countText), JSON.stringify(Object.assign({}, manual, { listHtml: manual && manual.listHtml ? manual.listHtml.slice(0, 300) : '' })));

/* 必填/条码校验：不合法时不关闭弹窗、不新增记录 */
const invalidSave = await ev(`(()=>{
  document.getElementById('drinkManualAdd').click();
  document.getElementById('drinkFName').value = '';
  document.getElementById('drinkFSave').click();
  const stillOpenEmpty = document.getElementById('modal').classList.contains('show') && state.drinks.length === 2;
  document.getElementById('drinkFName').value = '坏条码测试';
  document.getElementById('drinkFBarcode').value = 'abc123';
  document.getElementById('drinkFSave').click();
  const stillOpenBadBc = document.getElementById('modal').classList.contains('show') && state.drinks.length === 2;
  window.closeModal();
  return { stillOpenEmpty, stillOpenBadBc, count: state.drinks.length };
})()`);
ok('manual add: empty name and invalid barcode are rejected while the editor stays open', invalidSave && invalidSave.stillOpenEmpty && invalidSave.stillOpenBadBc && invalidSave.count === 2, JSON.stringify(invalidSave));

/* ---------------- 6. 筛选 / 搜索 / 编辑 / 删除 ---------------- */
const filters = await ev(`(()=>{
  const rows = ()=>Array.from(document.querySelectorAll('#drinkList .drink-row'));
  const names = ()=>rows().map(r=>(r.querySelector('b')||{}).textContent || '');
  const click = f => document.querySelector('#drinkFilterChips [data-drink-filter="' + f + '"]').click();
  click('homemade'); const home = { n: rows().length, names: names(), pressed: document.querySelector('[data-drink-filter="homemade"]').getAttribute('aria-pressed'), allPressed: document.querySelector('[data-drink-filter="all"]').getAttribute('aria-pressed') };
  click('packaged'); const pack = { n: rows().length, names: names() };
  click('all'); const all = { n: rows().length };
  const s = document.getElementById('drinkSearch');
  s.value = '柠檬'; s.dispatchEvent(new Event('input', { bubbles: true }));
  const byName = { n: rows().length, names: names() };
  s.value = '可口可乐'; s.dispatchEvent(new Event('input', { bubbles: true }));
  const byBrand = { n: rows().length, names: names() };
  s.value = '6901234567892'; s.dispatchEvent(new Event('input', { bubbles: true }));
  const byBarcode = { n: rows().length, names: names() };
  s.value = '不存在的饮品xyz'; s.dispatchEvent(new Event('input', { bubbles: true }));
  const none = { n: rows().length, text: document.getElementById('drinkList').textContent };
  s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true }));
  return { home, pack, all, byName, byBrand, byBarcode, none, restored: rows().length };
})()`);
ok('filters/search: 自制/成品/全部 chips filter rows with aria-pressed; search matches name, brand and barcode; empty result message shown',
  filters && filters.home.n === 1 && filters.home.names[0] === '自制柠檬气泡水' && filters.home.pressed === 'true' && filters.home.allPressed === 'false' &&
  filters.pack.n === 1 && filters.pack.names[0] === '可口可乐 零度' && filters.all.n === 2 &&
  filters.byName.n === 1 && filters.byName.names[0] === '自制柠檬气泡水' && filters.byBrand.n === 1 && filters.byBrand.names[0] === '可口可乐 零度' && filters.byBarcode.n === 1 &&
  filters.none.n === 0 && /没有匹配的饮品/.test(filters.none.text) && filters.restored === 2, JSON.stringify(filters));

const edit = await ev(`(async()=>{
  const row = Array.from(document.querySelectorAll('#drinkList .drink-row')).find(r=>r.textContent.includes('自制柠檬气泡水'));
  const id = row.getAttribute('data-drink-id');
  const before = state.drinks.find(d=>d.id===id);
  row.querySelector('[data-drink-edit]').click();
  const pre = { title: (document.querySelector('#sheet h3')||{}).textContent || '', name: (document.getElementById('drinkFName')||{}).value || '', type: (document.getElementById('drinkFType')||{}).value || '', recipe: (document.getElementById('drinkFRecipe')||{}).value || '' };
  document.getElementById('drinkFVolume').value = '500';
  document.getElementById('drinkFNote').value = '更新备注';
  await new Promise(r=>setTimeout(r, 20));
  document.getElementById('drinkFSave').click();
  window.flushSave();
  const after = state.drinks.find(d=>d.id===id);
  return { id, pre, count: state.drinks.length, sameId: !!after, vol: after && after.volumeMl, note: after && after.note, name: after && after.name, type: after && after.type, recipeKept: after && after.recipe === before.recipe, sameCreatedAt: before && after && before.createdAt === after.createdAt, updatedAtGe: before && after && after.updatedAt >= before.updatedAt };
})()`);
ok('edit: prefilled editor updates existing record in place (volume/note), keeps id/type/recipe and does not add duplicates',
  edit && edit.pre.title === '编辑饮品' && edit.pre.name === '自制柠檬气泡水' && edit.pre.type === 'homemade' && edit.pre.recipe.includes('柠檬汁 30ml') &&
  edit.count === 2 && edit.sameId && edit.vol === 500 && edit.note === '更新备注' && edit.name === '自制柠檬气泡水' && edit.type === 'homemade' && edit.recipeKept && edit.sameCreatedAt && edit.updatedAtGe, JSON.stringify(edit));

const del = await ev(`(async()=>{
  appCfg.confirmDanger = true;
  const row = Array.from(document.querySelectorAll('#drinkList .drink-row')).find(r=>r.textContent.includes('自制柠檬气泡水'));
  const id = row.getAttribute('data-drink-id');
  row.querySelector('[data-drink-del]').click();
  await new Promise(r=>setTimeout(r, 60));
  const cd = { open: !!(document.getElementById('cdOk') && document.getElementById('modal').classList.contains('show')), title: (document.querySelector('#sheet h3')||{}).textContent || '', msg: (document.getElementById('sheet')||{}).textContent || '' };
  // 先取消：记录保留
  document.getElementById('cdCancel').click();
  await new Promise(r=>setTimeout(r, 40));
  const afterCancel = state.drinks.length;
  // 再删除：确认后移除并持久化
  Array.from(document.querySelectorAll('#drinkList .drink-row')).find(r=>r.textContent.includes('自制柠檬气泡水')).querySelector('[data-drink-del]').click();
  await new Promise(r=>setTimeout(r, 60));
  document.getElementById('cdOk').click();
  await new Promise(r=>setTimeout(r, 90));
  window.flushSave();
  const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
  const out = { cd, afterCancel, count: state.drinks.length, remained: state.drinks.some(d=>d.id===id), stored: (raw.drinks || []).length, storedName: (raw.drinks || [])[0] && raw.drinks[0].name, modalOpen: document.getElementById('modal').classList.contains('show'), countText: (document.getElementById('drinkCount')||{}).textContent || '' };
  appCfg.confirmDanger = false;
  return out;
})()`);
ok('delete: confirm dialog shown, cancel keeps record, confirm removes it and persists immediately',
  del && del.cd.open && del.cd.title === '删除饮品' && /自制柠檬气泡水/.test(del.cd.msg) && del.afterCancel === 2 && del.count === 1 && del.remained === false && del.stored === 1 && del.storedName === '可口可乐 零度' && del.modalOpen === false && /共 1 款/.test(del.countText), JSON.stringify(del));

/* 恢复 lookup 桩，供后续静态/备份分支使用 */
await ev(`window.lookupBarcodeProduct = window.__origLookupProduct; true`);

/* ---------------- 7. 备份 / 恢复预览 / 迁移校验 / 同步实体 ---------------- */
const backup = await ev(`(async()=>{
  const bd = buildBackupData();
  const full = await buildFullBackupData();
  const prev = buildRestorePreview(bd);
  const mig = migrateAndValidate({ version: 4, drinks: [
    { id: 'd1', name: 'A <b>x</b>', type: 'homemade', barcode: '036000291452', volumeMl: 999999, per100: { kcal: -5, protein: 'abc', fat: 200, carbs: 1.23456, sodiumMg: 10 }, recipe: 'r', note: 'n', createdAt: 1, updatedAt: 2 },
    { id: 'd1', name: 'dup', type: 'what', barcode: '123' },
    { name: 'no id', type: 'packaged' },
    { id: 'bad', name: '    ' },
    null
  ] });
  return {
    back: bd.drinks, full: full.drinks, prevText: prev.text, prevDrinks: prev.preview && prev.preview.backup && prev.preview.backup.drinks,
    mig: mig.drinks, sync: (window.__menuSync && window.__menuSync.entities) || [], version: window.MenuDrinks.version,
    bdHas: Array.isArray(bd.drinks) && bd.drinks.length === 1 && bd.drinks[0].name === '可口可乐 零度'
  };
})()`);
ok('backup: buildBackupData/buildFullBackupData carry drinks, restore preview lists 饮品库 count, __menuSync.entities includes drinks',
  backup && backup.bdHas && Array.isArray(backup.full) && backup.full.length === 1 && backup.full[0].barcode === '6901234567892' && backup.prevDrinks === 1 && /饮品库：备份 1 款（当前 1，0）/.test(backup.prevText) && backup.sync.includes('drinks') && backup.version === APP_VERSION, JSON.stringify(backup && { prevText: backup.prevText, prevDrinks: backup.prevDrinks, sync: backup.sync, bdHas: backup.bdHas }));
const migOk = backup && Array.isArray(backup.mig) && backup.mig.length === 3 &&
  backup.mig[0].id === 'd1' && backup.mig[0].name === 'A x' && backup.mig[0].type === 'homemade' && backup.mig[0].barcode === '0036000291452' && backup.mig[0].volumeMl === 5000 &&
  backup.mig[0].per100.kcal === 0 && backup.mig[0].per100.protein === 0 && backup.mig[0].per100.fat === 100 && backup.mig[0].per100.carbs === 1.2 && backup.mig[0].per100.sodiumMg === 10 &&
  backup.mig[1].id !== 'd1' && backup.mig[1].name === 'dup' && backup.mig[1].type === 'packaged' && backup.mig[1].barcode === '' &&
  backup.mig[2].id && backup.mig[2].name === 'no id' && backup.mig[2].type === 'packaged';
ok('migrate/validate: drinks whitelist sanitizes text, clamps numbers, normalizes 12-digit barcode, regenerates duplicate ids, drops nameless/blank entries',
  migOk, JSON.stringify(backup && backup.mig));

/* ---------------- 8. 刷新后持久化 ---------------- */
await ev(`window.flushSave(); true`);
await sleep(250);
await send('Page.navigate', { url: base + '/?featdrinksreload=' + Date.now() });
await sleep(1700);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true; })()`);
  await sleep(400);
}
const reloaded = await ev(`({ drinks: (state.drinks||[]).map(d=>({ name:d.name, type:d.type, barcode:d.barcode, vol:d.volumeMl, kcal:d.per100 && d.per100.kcal, sodium:d.per100 && d.per100.sodiumMg })), countText: (document.getElementById('drinkCount')||{}).textContent || '', listHtml: (document.getElementById('drinkList')||{}).innerHTML || '', menuDrinks: !!(window.MenuDrinks && MenuDrinks.version === '${APP_VERSION}') })`);
ok('reload: drinks persisted in localStorage and hydrated back into state.drinks + rendered list',
  reloaded && reloaded.menuDrinks && reloaded.drinks.length === 1 && reloaded.drinks[0].name === '可口可乐 零度' && reloaded.drinks[0].type === 'packaged' && reloaded.drinks[0].barcode === '6901234567892' && reloaded.drinks[0].vol === 330 && reloaded.drinks[0].sodium === 120 &&
  /共 1 款/.test(reloaded.countText) && reloaded.listHtml.includes('可口可乐 零度'), JSON.stringify(Object.assign({}, reloaded, { listHtml: reloaded && reloaded.listHtml ? reloaded.listHtml.slice(0, 200) : '' })));

const failed = results.filter(r => !r.pass);
console.log(JSON.stringify({ suite: 'feat-drinks-3146.mjs', total: results.length, passed: results.length - failed.length, failed: failed.map(x => x.name) }, null, 2));
process.exit(failed.length ? 1 : 0);