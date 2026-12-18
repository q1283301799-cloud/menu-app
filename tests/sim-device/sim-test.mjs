// Simulated Android device test: Chromium mobile viewport + touch + mocked AndroidBridge.
// Usage: node sim-test.mjs <cdp-port> <base-url> <artifact-dir>
import fs from 'node:fs';
import path from 'node:path';

const port = Number(process.argv[2] || 9530);
const base = process.argv[3] || 'http://127.0.0.1:18765';
const artifacts = process.argv[4] || path.resolve('artifacts');
fs.mkdirSync(artifacts, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const results = [];
function ok(name, pass, detail = '') { results.push({ name, pass: !!pass, detail }); }

const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = list.find(x => x.type === 'page');
if (!target) throw new Error('No Chromium page target');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0;
const pending = new Map();
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    errors.push(d.exception?.description || d.text || 'unknown exception');
  }
});
const send = (method, params = {}) => new Promise(resolve => {
  const id = ++seq; pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params }));
});
const evalJs = async expression => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value;
};
const shot = async name => {
  const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  if (r?.data) fs.writeFileSync(path.join(artifacts, name + '.png'), Buffer.from(r.data, 'base64'));
};
async function clickNav(view) {
  return evalJs(`(()=>{const b=document.querySelector('[data-view="${view}"]'); if(!b) return false; b.click(); return true})()`);
}
async function canvasClick(x, y) {
  return evalJs(`(()=>{const c=document.querySelector('#potatoCanvas'); if(!c) return false; const r=c.getBoundingClientRect();
    const o={bubbles:true,clientX:r.left+r.width*(${x})/360,clientY:r.top+r.height*(${y})/640,pointerId:1,pointerType:'touch',isPrimary:true};
    c.dispatchEvent(new PointerEvent('pointerdown',o)); c.dispatchEvent(new PointerEvent('pointerup',o)); return true;})()`);
}
async function closeModalIfAny() {
  await evalJs(`(()=>{if(window.closeModal) try{closeModal()}catch(e){}; return true})()`);
  await sleep(120);
}

await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__simDevice = true;
  window.AndroidBridge = {
    getDeviceAbi(){ return 'arm64-v8a'; },
    getAppVersion(){ return 'sim-3.94'; },
    vibrate(){ window.__lastVibrate = Date.now(); return true; },
    saveBackupToDocument(){ window.__cloudNative = 'save'; },
    shareBackupToCloud(){ window.__cloudNative = 'share'; },
    getAppVersionName(){ return '3.94'; }
  };
` });

await send('Page.navigate', { url: base + '/?sim=' + Date.now() });
await sleep(900);
await evalJs(`localStorage.setItem('menu-terms-accepted:3.94:v2','yes');
  localStorage.setItem('menu-locale-chosen','1');
  localStorage.setItem('menu-locale-value','zh-CN');
  localStorage.setItem('menu-potato-save-v2', JSON.stringify({coins:500, restUpgrades:{auto:true}, storyDone:true, tutorialDone:true, restTutorialDone:true, shards:5, gunLevel:0, bgmOn:false}));`);
await send('Page.reload', { ignoreCache: true });
await sleep(1900);
// Accept the in-app terms gate if this is a fresh profile.
const gate = await evalJs(`document.querySelector('#termsGate') && !document.querySelector('#termsGate').hidden`);
if (gate) {
  await evalJs(`(()=>{const c=document.querySelector('#termsAgree'); if(c && !c.checked) c.click(); const b=document.querySelector('#termsAccept'); if(b && !b.disabled) b.click(); return true})()`);
  await sleep(500);
}

ok('app boots', await evalJs(`!!document.querySelector('.seg') && !!document.querySelector('#v-lib') && typeof runPropertyTests === 'function'`));
ok('mock AndroidBridge present', await evalJs(`window.AndroidBridge && AndroidBridge.getDeviceAbi() === 'arm64-v8a'`));
const nav = await evalJs(`(()=>{const seg=document.querySelector('.seg'); const btns=[...seg.querySelectorAll('button[data-view]')]; const rows=new Set(btns.map(b=>Math.round(b.getBoundingClientRect().top))); return {count:btns.length,rows:rows.size,hasDiary:!!seg.querySelector('[data-view=diary]'),hasWall:!!seg.querySelector('[data-view=wall]')}})()`);
ok('top navigation two rows / 10 tabs', nav.count === 10 && nav.rows === 2, JSON.stringify(nav));
ok('nav has diary and achievement wall tabs', nav.hasDiary && nav.hasWall, JSON.stringify(nav));
await shot('01-dashboard');


// secondary panels
const secondary = [
  ['timer', 'schedCard'],
  ['memo', 'memoTodoCard'],
  ['shop', 'leftoverCard']
];
for (const [view, cardId] of secondary) {
  await clickNav(view); await sleep(180);
  await evalJs(`document.querySelector('#v-${view} [data-panel="${cardId}"]').click()`);
  await sleep(220);
  const state = await evalJs(`(()=>{ const v=document.querySelector('#v-${view}'); const c=document.getElementById('${cardId}'); const cs=getComputedStyle(c); return {on:v.classList.contains('subpanel-on'), inline:v.contains(c) && c.offsetParent !== null && cs.display !== 'none', overlayHidden:document.querySelector('#toolPanelOverlay').hidden, primaryHidden:getComputedStyle(document.querySelector('#v-${view} > :not(.view-subnav):not(.subpanel-card)')).display === 'none'}; })()`);
  ok(`secondary panel ${view}/${cardId} inline`, state.on && state.inline && state.overlayHidden && state.primaryHidden, JSON.stringify(state));
  await evalJs(`document.querySelector('#v-${view} [data-panel=""]').click()`); await sleep(140);
  ok(`secondary panel ${view}/${cardId} resets to primary`, await evalJs(`!document.querySelector('#v-${view}').classList.contains('subpanel-on')`));
}
await clickNav('timer'); await sleep(180);
await evalJs(`document.querySelector('#v-timer [data-panel=""]').click()`); await sleep(120);
ok('timer primary subnav does not open tool panel', await evalJs(`document.querySelector('#toolPanelOverlay').hidden && !document.querySelector('#v-timer').classList.contains('subpanel-on')`));
await shot('05-secondary-panel-closed');

// settings data tab
await evalJs(`document.querySelector('#toolsSettingsBtn').click()`); await sleep(250);
await evalJs(`document.querySelector('[data-settings-tab="data"]').click()`); await sleep(300);
const settingsData = await evalJs(`({host:!!document.querySelector('#settingsDataHost')?.offsetParent, cloud:!!document.querySelector('#cloudSaf')?.offsetParent})`);
ok('settings data host visible', settingsData.host, JSON.stringify(settingsData));
ok('cloud backup visible', settingsData.cloud, JSON.stringify(settingsData));
await evalJs(`try{closeSettings()}catch(e){}`); await sleep(180);

// v3.113: diary and achievement wall restored; dish library remains
const restoredUi = await evalJs(`({diaryPage:!!document.querySelector('#v-diary'), diaryTab:!!document.querySelector('[data-view="diary"]'), diaryNew:!!document.querySelector('#diaryNew'), diaryList:!!document.querySelector('#diaryList')})`);
ok('v3.113 diary page and entry restored', restoredUi && restoredUi.diaryPage && restoredUi.diaryTab && restoredUi.diaryNew && restoredUi.diaryList, JSON.stringify(restoredUi));
const restoredWall = await evalJs(`({page:!!document.querySelector('#v-wall'), tab:!!document.querySelector('[data-view="wall"]'), upload:!!document.querySelector('#wallUploadBtn'), grid:!!document.querySelector('#wallGrid'), pickDir:!!document.querySelector('#wallPickDir'), state:Array.isArray(state.wallImages)})`);
ok('v3.113 achievement wall page and entry restored', restoredWall && restoredWall.page && restoredWall.tab && restoredWall.upload && restoredWall.grid && restoredWall.pickDir && restoredWall.state, JSON.stringify(restoredWall));
// v3.109: recycle bin and recipe version history fully removed
const removed109 = await evalJs(`({ trashCard:!!document.querySelector('#trashCard'), versionCard:!!document.querySelector('#versionCard'), trashState:('trash' in state), versionState:('dishVersions' in state), mmTrash:typeof window.mmTrashPut, mmVersion:typeof window.mmSaveDishVersion })`);
ok('v3.109 recycle bin & version history removed', removed109 && !removed109.trashCard && !removed109.versionCard && removed109.trashState === false && removed109.versionState === false && removed109.mmTrash === 'undefined' && removed109.mmVersion === 'undefined', JSON.stringify(removed109));
await clickNav('lib'); await sleep(250);
ok('dish library still renders', await evalJs(`!!document.querySelector('#v-lib') && !!document.querySelector('#v-lib .dish-card, #v-lib .empty, #v-lib`));
await shot('02-feature-removed');

// settings cloud backup
await evalJs(`document.querySelector('#toolsSettingsBtn').click()`); await sleep(300);
await evalJs(`(()=>{const b=document.querySelector('[data-settings-tab="data"]'); if(b) b.click(); return true})()`); await sleep(250);
ok('cloud backup card exists', await evalJs(`!!document.querySelector('#cloudSaf') && !!document.querySelector('#cloudBaidu') && !!document.querySelector('#cloudQuark')`));
await evalJs(`(()=>{try{closeSettings()}catch(e){} return true})()`); await sleep(200);

// game
await evalJs(`document.querySelector('#mysteryBtn').click()`); await sleep(500);
const story = await evalJs(`!document.querySelector('#potatoStory').hidden`);
if (story) { await evalJs(`document.querySelector('#potatoStorySkip').click()`); await sleep(300); }
const tut = await evalJs(`!document.querySelector('#potatoTutorial').hidden`);
if (tut) { await evalJs(`document.querySelector('#potatoTutSkip').click()`); await sleep(250); }
ok('game opens', await evalJs(`document.querySelector('#potatoGame').hidden === false`));
await shot('03-game-menu');
await canvasClick(180, 418); await sleep(600); // restaurant start
ok('restaurant screen starts', (await evalJs(`window.__potatoState()?.screen`)) === 'rest');
const shardsBefore = await evalJs(`JSON.parse(localStorage.getItem('menu-potato-save-v2')||'{}').shards`);
await canvasClick(225, 405); await sleep(150); // gun mode
await canvasClick(285, 110); await sleep(350); // shoot first customer
let shardsAfter = await evalJs(`JSON.parse(localStorage.getItem('menu-potato-save-v2')||'{}').shards`);
if (Number(shardsAfter) <= Number(shardsBefore)) {
  // First customer may randomly be the special "辽源" one that cannot be shot; try the second slot.
  await canvasClick(285, 166); await sleep(350);
  shardsAfter = await evalJs(`JSON.parse(localStorage.getItem('menu-potato-save-v2')||'{}').shards`);
}
ok('gun shoot drops shards', Number(shardsAfter) > Number(shardsBefore), `${shardsBefore} -> ${shardsAfter}`);
ok('gun haptic called', await evalJs(`!!window.__lastVibrate`));
await canvasClick(135, 405); await sleep(250); // recipe panel
ok('recipe panel opens', await evalJs(`document.querySelector('#potatoRecipes') && !document.querySelector('#potatoRecipes').hidden`));
await evalJs(`document.querySelector('#potatoRecipesClose').click()`); await sleep(150);
await shot('04-restaurant');
await evalJs(`(()=>{document.querySelector('#potatoClose').click(); return true})()`); await sleep(250);

// property tests
const prop = await evalJs(`(()=>{try{const r=runPropertyTests(); return {passed:r.passed, failed:r.failed}}catch(e){return {error:e.message}}})()`);
ok('property tests pass', prop && prop.failed && prop.failed.length === 0, JSON.stringify(prop));

const fatal = errors.filter(e => !/mojo|Mojo|net::ERR/i.test(e));
ok('no runtime console exceptions', fatal.length === 0, fatal.join(' | ').slice(0, 400));

const report = {
  device: 'Chromium headless 390x844 @2x touch (simulated Android WebView)',
  base,
  startedAt: new Date().toISOString(),
  results,
  runtimeErrors: fatal,
  screenshots: fs.readdirSync(artifacts).filter(f => f.endsWith('.png'))
};
fs.writeFileSync(path.join(artifacts, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
const failedSim = results.filter(r => !r.pass);
process.exitCode = failedSim.length ? 1 : 0;
ws.close();


