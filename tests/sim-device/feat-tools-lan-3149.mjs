import { APP_VERSION } from '../_version.mjs';
// v3.157 新增回归：工具中心→独立工具子页（磁贴/返回/返回键/深链/懒加载重建）+ 局域网自动发现与扫码配对静态契约 +
// CrashReporter 迁出与 MainActivity 预算下调 + CSP 收紧。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const port = Number(process.argv[2] || 9564);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 800) }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + detail}`); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = rel => fs.existsSync(path.join(root, rel));

/* ---------------- 静态结构检查 ---------------- */
const indexSrc = read('android/app/assets/index.html');
const coreSrc = ['core-utils.js','storage-layer.js','app-core.js','tools-hub.js', 'settings-theme.js', 'dish-list.js','dish-form.js','dish-crud.js', 'stats-random.js','stats-plan-week.js','stats-plan.js', 'book-library.js','book-text-extract.js','book-module.js','diagnostics.js','storage-overview.js','i18n-core.js','state-migration.js','backup-domain.js','file-migration.js'].map(x => read('android/app/assets/js/' + x)).join('\n');
const modulesSrc = read('android/app/assets/js/menu-modules.js');
const lanSrc = read('android/app/assets/js/menu-lan.js');
const cssSrc = read('android/app/assets/css/app.css');
const mainSrc = read('android/app/src/com/dsh/menu/MainActivity.java');
const crashSrc = read('android/app/src/com/dsh/menu/CrashReporter.java');
const discoverySrc = exists('android/app/src/com/dsh/menu/LanDiscovery.java') ? read('android/app/src/com/dsh/menu/LanDiscovery.java') : '';
const pairingSrc = exists('android/app/src/com/dsh/menu/LanPairing.java') ? read('android/app/src/com/dsh/menu/LanPairing.java') : '';
const gatesSrc = read('scripts/check_static_gates.py');
const auditSrc = read('scripts/code_audit.py');
const changelog = read('CHANGELOG.md');

ok('static: tools hub + detail head + back button in index.html, old subrow hidden, CSS styles present',
  indexSrc.includes('id="toolsHub"') && indexSrc.includes('id="toolsHubGrid"') && indexSrc.includes('id="toolsDetailHead"') && indexSrc.includes('id="toolsBack"') &&
  /id="toolsSubRow"[^>]*hidden/.test(indexSrc) && cssSrc.includes('.tool-tile') && cssSrc.includes('.tools-detail-head') && cssSrc.includes('#v-tools > .tools-hub'),
  'tools hub markers missing');
ok('static: app-core has openToolPage/closeToolPage + #tools/<id> deep link + MutationObserver + Android back handling',
  coreSrc.includes('function openToolPage(') && coreSrc.includes('function closeToolPage(') && coreSrc.includes("'#tools/'") &&
  coreSrc.includes('MutationObserver') && coreSrc.includes("menu-tool-open") && coreSrc.includes('if(currentPage === \'tools\' && toolsDetailId)'),
  'tool routing JS missing');
ok('static: LAN discovery + QR pairing Java classes and bridge methods wired',
  discoverySrc.includes('class LanDiscovery') && discoverySrc.includes('MENUAPP_LAN_DISCOVER_V1') && discoverySrc.includes('public static String discover(') &&
  pairingSrc.includes('class LanPairing') && pairingSrc.includes('menuapp-lan://pair') && pairingSrc.includes('qrDataUrl(') &&
  mainSrc.includes('LanDiscovery.startAnnounce') && mainSrc.includes('LanPairing.qrDataUrl') && mainSrc.includes('public String lanDiscoverHosts(') && mainSrc.includes('public String lanParsePair(') &&
  modulesSrc.includes('LanDiscovery') === false && lanSrc.includes('lanDiscoverHosts') && lanSrc.includes('lanParsePair') && lanSrc.includes('scanBarcodeBase64') && indexSrc.includes('/js/menu-lan.js?v=' + APP_VERSION),
  'LAN java/bridge markers missing');
ok('static: LAN UI controls present and QR hidden by default',
  indexSrc.includes('id="lanQrBox" hidden') && indexSrc.includes('id="lanQrImg"') && indexSrc.includes('id="lanPairUri"') && indexSrc.includes('id="lanDiscoverBtn"') && indexSrc.includes('id="lanQrScanBtn"') && indexSrc.includes('id="lanQrFile"'),
  'LAN UI markers missing');
ok('static: crash handling moved to CrashReporter and MainActivity budget lowered to 3750',
  crashSrc.includes('public static synchronized void install(') && crashSrc.includes('showLastCrashIfAny(') && mainSrc.includes('CrashReporter.install(this)') && mainSrc.includes('CrashReporter.showLastCrashIfAny(') &&
  !mainSrc.includes('lastCrashFile') && !mainSrc.includes('installCrashHandler') && !mainSrc.includes('private void showLastCrashIfAny') &&
  /MAIN_BUDGET = 3750/.test(gatesSrc) && /MainActivity\.java': 3750/.test(auditSrc),
  'crash split markers missing');
ok('static: CSP tightened with object-src/base-uri none and APP_VERSION matches CHANGELOG',
  /object-src 'none'/.test(indexSrc) && /base-uri 'none'/.test(indexSrc) && APP_VERSION === APP_VERSION && changelog.includes('## v' + APP_VERSION),
  JSON.stringify({ v: APP_VERSION, obj: /object-src 'none'/.test(indexSrc), base: /base-uri 'none'/.test(indexSrc) }));

/* ---------------- 连接页面 ---------------- */
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => { const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), new Promise(res => setTimeout(() => res({ exceptionDetails: { text: 'evaluate timeout (15s)' } }), 15000))]); if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text }; return r.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: base + '/?feattools=' + Date.now() });
await sleep(1000);
await ev(`localStorage.clear(); localStorage.setItem('menu-locale-chosen','1'); localStorage.setItem('menu-locale-value','zh-CN');`);
await send('Page.reload', { ignoreCache: true });
await sleep(1800);
if (await ev(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`)) {
  await ev(`(()=>{ const b=document.querySelector('#termsAccept,#termsAgree,#termsOk'); if(b) b.click(); })()`);
  await sleep(300);
}

/* ---------------- 1. 工具中心 / 独立子页交互 ---------------- */
const route = await ev(`(async()=>{
  const wait = ms => new Promise(r=>setTimeout(r, ms));
  try{
    document.querySelector('[data-view="tools"]').click();
    await wait(260);
    const tiles = ()=>Array.from(document.querySelectorAll('#toolsHubGrid .tool-tile')).map(b=>b.dataset.toolOpen);
    const allTiles = tiles();
    // 打开 计算器 子页
    const tile = document.querySelector('#toolsHubGrid [data-tool-open="calculatorCard"]');
    if (tile) tile.click();
    await wait(120);
    const opened = {
      hash: location.hash, hubHidden: document.getElementById('toolsHub').hidden, headShown: !document.getElementById('toolsDetailHead').hidden,
      title: (document.getElementById('toolsDetailTitle')||{}).textContent||'',
      visible: Array.from(document.querySelectorAll('#v-tools > .card')).filter(c=>!c.hidden).map(c=>c.id),
      backVisible: !!(document.getElementById('toolsBack') && document.getElementById('toolsBack').offsetParent !== null)
    };
    // 返回键 -> 工具中心
    const backRet = window.onAndroidBack ? window.onAndroidBack() : null;
    await wait(100);
    const afterBack = { hash: location.hash, hubVisible: !document.getElementById('toolsHub').hidden, detailHidden: document.getElementById('toolsDetailHead').hidden, visibleCards: Array.from(document.querySelectorAll('#v-tools > .card')).filter(c=>!c.hidden).length, tiles: tiles().length };
    // 打开 背景音乐 子页并用返回按钮
    const musicTile = document.querySelector('#toolsHubGrid [data-tool-open="musicCard"]');
    if (musicTile) musicTile.click();
    await wait(100);
    const musicOpened = { title: (document.getElementById('toolsDetailTitle')||{}).textContent||'', visible: Array.from(document.querySelectorAll('#v-tools > .card')).filter(c=>!c.hidden).map(c=>c.id), hash: location.hash };
    const b = document.getElementById('toolsBack'); if (b) b.click();
    await wait(100);
    const musicAfterBack = { hubVisible: !document.getElementById('toolsHub').hidden, hash: location.hash };
    // 深链直接进入
    const okDeep = typeof window.openToolPage === 'function' ? window.openToolPage('hardwareCard', { fromHistory:true }) : false;
    await wait(80);
    const deep = { okDeep, title: (document.getElementById('toolsDetailTitle')||{}).textContent||'', hash: location.hash, visible: Array.from(document.querySelectorAll('#v-tools > .card')).filter(c=>!c.hidden).map(c=>c.id) };
    if (window.onAndroidBack) window.onAndroidBack();
    await wait(60);
    return { allTiles, opened, backRet, afterBack, musicOpened, musicAfterBack, deep, finalHub: !document.getElementById('toolsHub').hidden };
  }catch(e){ return { __error: String(e && e.stack || e) }; }
})()`);
ok('tools center: tiles list all tools, clicking opens standalone subpage with title/hash/return button',
  route && !route.__error && route.allTiles.length >= 10 && route.opened.hash === '#tools/calculatorCard' && route.opened.hubHidden && route.opened.headShown &&
  route.opened.title === '计算器' && route.opened.visible.join('|') === 'calculatorCard' && route.opened.backVisible, JSON.stringify(route && (route.__error || route.opened)));
ok('tools subpage: Android back and 返回工具 return to hub and clear hash; deep link opens target only',
  route && route.backRet === true && route.afterBack.hubVisible && route.afterBack.detailHidden && route.afterBack.visibleCards === 0 &&
  route.afterBack.tiles >= 10 && route.afterBack.hash.indexOf('#tools/') < 0 &&
  route.musicOpened.title === '背景音乐' && route.musicOpened.visible.join('|') === 'musicCard' && route.musicAfterBack.hubVisible && route.musicAfterBack.hash.indexOf('#tools/') < 0 &&
  route.deep.okDeep === true && route.deep.title === '本机硬件信息' && route.deep.hash === '#tools/hardwareCard' && route.deep.visible.join('|') === 'hardwareCard' && route.finalHub,
  JSON.stringify(route && (route.__error || { back: route.afterBack, music: route.musicOpened, deep: route.deep })));

/* ---------------- 2. 局域网 UI：模拟 AndroidBridge ---------------- */
const lan = await ev(`(async()=>{
  const wait = ms => new Promise(r=>setTimeout(r, ms));
  try{
    window.AndroidBridge = window.AndroidBridge || {};
    AndroidBridge.updateLanSyncData = ()=>{};
    AndroidBridge.stopLanSync = ()=>{};
    AndroidBridge.lanDiscoverHosts = ()=>JSON.stringify({ ok:true, hosts:[{ name:'Pixel-Test', ip:'192.168.1.50', port:4321 }] });
    AndroidBridge.lanParsePair = raw => JSON.stringify(String(raw).startsWith('menuapp-lan://pair?') ? { ok:true, ip:'10.0.0.8', port:5555, token:'abcdef123456', name:'HostX' } : { ok:false, error:'not_pair_code' });
    AndroidBridge.scanBarcodeBase64 = ()=>JSON.stringify({ code:'menuapp-lan://pair?ip=10.0.0.8&port=5555&token=abcdef123456', format:'QR_CODE' });
    AndroidBridge.startLanSync = ()=>JSON.stringify({ ok:true, ip:'192.168.1.9', port:4444, token:'abcdef123456', pairUri:'menuapp-lan://pair?ip=192.168.1.9&port=4444&token=abcdef123456', qr:'data:image/png;base64,iVBORw0KGgo=' });
    // 切到设置的数据面板（设备同步卡片）
    document.querySelector('[data-view="settings"]') && document.querySelector('[data-view="settings"]').click();
    await wait(150);
    if (typeof window.openSettings === 'function') { try{ openSettings('data'); }catch(e){} }
    await wait(250);
    // 发现主机
    const hostRowBefore = document.querySelectorAll('#lanDiscoverList .lan-host-row').length;
    const dBtn = document.getElementById('lanDiscoverBtn'); if (dBtn) dBtn.click();
    await wait(250);
    const rows = Array.from(document.querySelectorAll('#lanDiscoverList .lan-host-row'));
    if (rows.length) { const use = rows[0].querySelector('[data-lan-use]'); if (use) use.click(); }
    await wait(60);
    const discovered = { hostRowBefore, rows: rows.length, text: rows.map(r=>r.textContent).join(' '), ip: (document.getElementById('lanHostIp')||{}).value||'', port: (document.getElementById('lanHostPort')||{}).value||'' };
    // 扫码回填：伪造文件选择
    let scanErr = '';
    try{
      const fileInput = document.getElementById('lanQrFile');
      const file = new File([new Uint8Array([255,216,255,224,0,16,74,70,73,70,0,1,1,0])], 'qr.jpg', { type:'image/jpeg' });
      const dt = new DataTransfer(); dt.items.add(file); fileInput.files = dt.files;
      fileInput.dispatchEvent(new Event('change', { bubbles:true }));
    }catch(e){ scanErr = String(e && e.message || e); }
    await wait(500);
    const scanned = { ip: (document.getElementById('lanHostIp')||{}).value||'', port: (document.getElementById('lanHostPort')||{}).value||'', token: (document.getElementById('lanToken')||{}).value||'', scanErr, info: (document.getElementById('lanInfo')||{}).textContent||'' };
    // 开启主机 -> 二维码显示；停止 -> 隐藏
    const sBtn = document.getElementById('lanStart'); if (sBtn) sBtn.click();
    await wait(150);
    const qrBox = document.getElementById('lanQrBox');
    const started = { hidden: qrBox ? qrBox.hidden : null, src: ((document.getElementById('lanQrImg')||{}).src||'').slice(0,30), uri: (document.getElementById('lanPairUri')||{}).textContent||'' };
    const stopBtn = document.getElementById('lanStop'); if (stopBtn) stopBtn.click();
    await wait(80);
    const stopped = { hidden: qrBox ? qrBox.hidden : null };
    return { discovered, scanned, started, stopped };
  }catch(e){ return { __error: String(e && e.stack || e) }; }
})()`);
ok('LAN UI: discover renders host rows and fills IP/port, QR scan file fills IP/port/token (mock bridge)',
  lan && !lan.__error && lan.discovered.rows === 1 && /Pixel-Test/.test(lan.discovered.text) && lan.discovered.ip === '192.168.1.50' && lan.discovered.port === '4321' &&
  lan.scanned.ip === '10.0.0.8' && lan.scanned.port === '5555' && lan.scanned.token === 'abcdef123456' && /已从二维码填入/.test(lan.scanned.info),
  JSON.stringify(lan && (lan.__error || lan)));
ok('LAN UI: host start shows pairing QR box and stop hides it (mock bridge)',
  lan && !lan.__error && lan.started.hidden === false && lan.started.src.startsWith('data:image/png;base64') && /menuapp-lan:\/\/pair\?ip=192\.168\.1\.9&port=4444/.test(lan.started.uri) && lan.stopped.hidden === true,
  JSON.stringify(lan && (lan.__error || { started: lan.started, stopped: lan.stopped })));

const failed = results.filter(r => !r.pass);
console.log(`\n[feat-tools-lan-3149] ${results.length - failed.length}/${results.length} passed`);
ws.close();
process.exit(failed.length ? 1 : 0);