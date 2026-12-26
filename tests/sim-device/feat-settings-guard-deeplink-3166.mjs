// v3.166 设置搜索快捷键/高亮/分组/建议 + 字段校验 + 未保存守卫 + 内容深链回归
import fs from 'node:fs';
import path from 'node:path';
const port = Number(process.argv[2] || 9568);
const base = process.argv[3] || 'http://127.0.0.1:18767';
const artifacts = process.argv[4] || path.resolve('artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const add = (n, p, d = '') => { results.push({ name:n, pass:!!p, detail:String(d).slice(0,900) }); console.log((p ? 'PASS ' : 'FAIL ') + n + (p ? '' : ' :: ' + d)); };
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once:true }); ws.addEventListener('error', rej, { once:true }); });
let seq = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.error ? { __cdpError:m.error } : (m.result ?? {})); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || 'exception');
});
const send = (method, params = {}) => new Promise(r => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression, tries = 4) => {
  let last = '';
  for (let a = 0; a < tries; a++) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise:true, returnByValue:true });
    if (!r) { last = 'empty'; await sleep(250); continue; }
    if (r.__cdpError) { last = r.__cdpError.message || 'cdp'; if (!/context|navigat|target|destroy|closed/i.test(last)) return { __error:last }; await sleep(300); continue; }
    if (r.exceptionDetails) return { __error:r.exceptionDetails.exception?.description || r.exceptionDetails.text };
    return r.result?.value;
  }
  return { __error:last };
};
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:2, mobile:true });
await send('Page.addScriptToEvaluateOnNewDocument', { source:`
  window.AndroidBridge = {
    isDesktop:false, getDeviceAbi(){return 'arm64-v8a';}, vibrate(){return true;},
    setKeepScreenOn(){}, updateWidget(){}, scheduleReminder(){return true;}, cancelAllReminders(){},
    requestNotificationPermission(){}, testReminderNotification(){}, saveFileEx(){return true;},
    deleteImage(){}, deleteVideo(){}, listMediaFiles(){ return JSON.stringify({ ok:true, files:[] }); }
  };
` });
await send('Page.navigate', { url: base + '/?settingsguard=' + Date.now() });
await sleep(1500);
for (let i = 0; i < 80; i++) {
  const r = await ev(`document.readyState==='complete' && typeof MenuSettingsSubnav!=='undefined' && typeof MenuSettingsSearch!=='undefined' && typeof MenuSettingsDirtyGuard!=='undefined' && typeof MenuAppDeepLinks!=='undefined' && typeof openSettings==='function' && typeof closeSettings==='function'`, 1);
  if (r === true) break; await sleep(120);
}
await ev(`(()=>{ const g=document.querySelector('#termsGate'); if(g && !g.hidden){ const c=document.querySelector('#termsAgree'); if(c&&!c.checked)c.click(); const b=document.querySelector('#termsAccept'); if(b&&!b.disabled)b.click(); return true; } return false; })()`);
await sleep(800);
await ev(`(()=>{ try{ sessionStorage.removeItem('menu_settings_unload_mark_v1'); }catch(_e){} window.__origConfirmDanger = window.confirmDanger; return true; })()`);

// 1. Ctrl+K opens settings and focuses search
const shortcut = await ev(`(async()=>{
  try{ closeSettings({fromHistory:true}); }catch(_e){} await new Promise(r=>setTimeout(r,80));
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'k', ctrlKey:true, bubbles:true, cancelable:true }));
  await new Promise(r=>setTimeout(r,260));
  const overlay=document.querySelector('#settingsOverlay');
  const input=document.querySelector('#settingsSearch');
  const out={ open:!!(overlay&&overlay.classList.contains('open')), focused:!!input && document.activeElement===input };
  return out;
})()`);
add('全局快捷键 Ctrl+K 打开设置并聚焦设置搜索框', shortcut && shortcut.open && shortcut.focused, JSON.stringify(shortcut));

// 2. grouped search results + highlight marks
const grouped = await ev(`(async()=>{
  const input=document.querySelector('#settingsSearch'); const results=document.querySelector('#settingsSearchResults');
  input.value='备份'; input.dispatchEvent(new Event('input',{bubbles:true}));
  await new Promise(r=>setTimeout(r,120));
  const out={ groups:results.querySelectorAll('.settings-search-group').length, marks:results.querySelectorAll('mark.settings-search-mark').length, titles:Array.from(results.querySelectorAll('.settings-search-group-title')).map(x=>x.textContent.trim()), val:input.value, hidden:results.hidden, hits:(window.MenuSettingsSearch.searchHits('备份')||[]).length };
  return out;
})()`);
add('设置搜索结果按主标签分组并用 mark 高亮匹配词', grouped && grouped.groups >= 1 && grouped.marks >= 1 && grouped.titles.length >= 1, JSON.stringify(grouped));

// 3. no-result suggestions -> click opens target subpage
const suggest = await ev(`(async()=>{
  const input=document.querySelector('#settingsSearch'); const results=document.querySelector('#settingsSearchResults');
  input.value='主题'; input.dispatchEvent(new Event('input',{bubbles:true}));
  await new Promise(r=>setTimeout(r,120));
  const empty=results.querySelector('.settings-search-empty');
  const btns=Array.from(results.querySelectorAll('.settings-search-suggestion'));
  const labels=btns.map(b=>b.textContent.trim()+'/'+b.dataset.suggestKey);
  const themeBtn=btns.find(b=>b.dataset.suggestKey==='theme') || btns[0];
  if(themeBtn) themeBtn.click();
  await new Promise(r=>setTimeout(r,220));
  const out={ empty:!!empty, count:btns.length, labels, hash:location.hash, active:Array.from(document.querySelectorAll('.settings-subpage-active')).map(e=>e.id) };
  return out;
})()`);
add('无匹配时给出“猜你想找”相近设置建议，点击直达稳定子页', suggest && suggest.empty && suggest.count >= 1 && suggest.count <= 3 && /^#settings\/[a-z]+\/[A-Za-z0-9_-]+$/.test(suggest.hash || '') && suggest.active.length === 1, JSON.stringify(suggest));

// 4. field-level validation on deviceSync port
const validation = await ev(`(async()=>{
  try{ closeSettings({fromHistory:true}); }catch(_e){}
  openSettings('data','deviceSync'); await new Promise(r=>setTimeout(r,240));
  const port=document.querySelector('#lanHostPort');
  if(!port) return { missing:true };
  port.value='99999'; port.dispatchEvent(new Event('input',{bubbles:true})); port.dispatchEvent(new Event('change',{bubbles:true}));
  const badOk=MenuSettingsDirtyGuard.validateInput(port);
  const errText=(port.closest('.settings-field-wrap,label,div')||document.body).textContent;
  const card=port.closest('[data-settings-dirty-guard]');
  const bad={ ok:badOk, invalid:port.getAttribute('aria-invalid'), hasErr:!!(card && card.querySelector('.settings-field-error')), msg:(card && card.querySelector('.settings-field-error') ? card.querySelector('.settings-field-error').textContent : ''), hasClass:port.classList.contains('settings-field-invalid') };
  port.value='8765'; port.dispatchEvent(new Event('input',{bubbles:true})); port.dispatchEvent(new Event('change',{bubbles:true}));
  const goodOk=MenuSettingsDirtyGuard.validateInput(port);
  const good={ ok:goodOk, invalid:port.getAttribute('aria-invalid'), hasErr:!!(card && card.querySelector('.settings-field-error')) };
  return { bad, good };
})()`);
add('字段级校验拦截非法端口并显示行内错误，修正后清除错误', validation && validation.bad && validation.bad.ok===false && validation.bad.invalid==='true' && validation.bad.hasErr && validation.bad.hasClass && /端口应为 1-65535 的整数/.test(validation.bad.msg) && validation.good.ok===true && validation.good.invalid!=='true' && validation.good.hasErr===false, JSON.stringify(validation));

// 5. staged dirty guard: pagehide mark, beforeunload, guardLeave confirm
const dirty = await ev(`(async()=>{
  const ip=document.querySelector('#lanHostIp'); if(!ip) return { missing:true };
  const orig=ip.value;
  ip.value='192.168.50.10'; ip.dispatchEvent(new Event('input',{bubbles:true})); ip.dispatchEvent(new Event('change',{bubbles:true}));
  await new Promise(r=>setTimeout(r,40));
  const isDirty=MenuSettingsDirtyGuard.isDirty();
  const badge=!!document.querySelector('.settings-dirty-badge:not([hidden])');
  window.dispatchEvent(new Event('pagehide'));
  const mark=sessionStorage.getItem('menu_settings_unload_mark_v1') || '';
  const bu=new Event('beforeunload',{cancelable:true}); window.dispatchEvent(bu);
  const prevented=bu.defaultPrevented;
  let cancelledCb=false; window.confirmDanger=()=>Promise.resolve(false);
  MenuSettingsDirtyGuard.guardLeave(()=>{ cancelledCb=true; });
  await new Promise(r=>setTimeout(r,60));
  let allowedCb=false; window.confirmDanger=()=>Promise.resolve(true);
  MenuSettingsDirtyGuard.guardLeave(()=>{ allowedCb=true; });
  await new Promise(r=>setTimeout(r,80));
  sessionStorage.removeItem('menu_settings_unload_mark_v1');
  window.confirmDanger=window.__origConfirmDanger;
  return { isDirty, badge, mark:!!mark, prevented, cancelledCb, allowedCb, stillOpen:!!document.querySelector('#settingsOverlay.open') };
})()`);
add('staged 脏守卫：脏徽标 + pagehide 留痕 + beforeunload 拦截 + 离开确认取消/确认', dirty && dirty.isDirty && dirty.badge && dirty.mark && dirty.prevented && dirty.cancelledCb===false && dirty.allowedCb===true && dirty.stillOpen, JSON.stringify(dirty));

// 6. autosave guard re-captures after change
const autosave = await ev(`(async()=>{
  try{ closeSettings({fromHistory:true}); }catch(_e){}
  openSettings('data','preferences'); await new Promise(r=>setTimeout(r,240));
  const card=document.querySelector('#settingsPreferencesCard, [data-setting-id="preferences"]') || document.querySelector('[data-settings-dirty-guard="autosave"]');
  const input=card ? Array.from(card.querySelectorAll('input,select,textarea')).find(el=>!el.disabled && el.type!=='file' && el.type!=='hidden' && !el.hasAttribute('data-dirty-ignore')) : null;
  if(!input) return { missing:true };
  const before=input.value;
  input.value = input.tagName==='SELECT' ? (input.options[input.options.length-1]||input).value : (input.type==='checkbox' ? before : before + 'x');
  input.dispatchEvent(new Event('input',{bubbles:true})); input.dispatchEvent(new Event('change',{bubbles:true}));
  const immediate=MenuSettingsDirtyGuard.isDirty();
  await new Promise(r=>setTimeout(r,80));
  const after=MenuSettingsDirtyGuard.isDirty();
  input.value=before; input.dispatchEvent(new Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,40));
  return { immediate, after, id:input.id || input.tagName };
})()`);
add('autosave 卡片通过校验并完成即时保存后自动重拍快照，不误报未保存', autosave && !autosave.missing && autosave.after===false, JSON.stringify(autosave));

// 7. content deep links: strict rejection, recipe opens detail, trash opens panel
const deep = await ev(`(async()=>{
  try{ closeSettings({fromHistory:true}); }catch(_e){}
  try{ closeModal(); }catch(_e){}
  const bad=[];
  for(const u of ['menuapp://recipe/a?token=1','menuapp://recipe/../x','menuapp://recipe/..%2Fx','menuapp://recipe/a/b','menuapp://draft/a#frag','menuapp://trash/x','https://recipe/a','menuapp://settings/data/x?y=1']){
    bad.push([u, MenuAppDeepLinks.openAppLink(u)]);
  }
  const rejects=bad.every(x=>x[1]===false);
  state.dishes.push({ id:'v3166recipe', name:'深链测试菜品', ingredients:[], steps:[], createdAt:Date.now() });
  const rOpen=MenuAppDeepLinks.openAppLink('menuapp://recipe/v3166recipe');
  await new Promise(r=>setTimeout(r,140));
  const recipeOpen={ ret:rOpen, modal:document.querySelector('#modal').classList.contains('show'), text:document.querySelector('#sheet').textContent.includes('深链测试菜品') };
  try{ closeModal(); }catch(_e){}
  state.dishes=state.dishes.filter(d=>d.id!=='v3166recipe');
  const tOpen=openAppDeepLink('#trash');
  await new Promise(r=>setTimeout(r,180));
  const trashOpen={ ret:tOpen, modal:document.querySelector('#modal').classList.contains('show'), text:(document.querySelector('#sheet').textContent||'').slice(0,4000) };
  try{ closeModal(); }catch(_e){}
  return { rejects, bad, recipeOpen, trashOpen };
})()`);
add('内容深链拒绝查询参数/多段/越界与 HTTPS，recipe 打开菜品详情，trash 打开回收站面板', deep && deep.rejects && deep.recipeOpen.ret===true && deep.recipeOpen.modal && deep.recipeOpen.text && deep.trashOpen.ret===true && deep.trashOpen.modal, JSON.stringify(deep));

const report = { total:results.length, passed:results.filter(r=>r.pass).length, failed:results.filter(r=>!r.pass), errors };
fs.writeFileSync(path.join(artifacts,'feat-settings-guard-deeplink-3166-report.json'), JSON.stringify(report,null,2));
console.log(JSON.stringify({ total:report.total, passed:report.passed, failed:report.failed, errors },null,2));
ws.close();
process.exit(report.passed===report.total && errors.length===0 ? 0 : 1);