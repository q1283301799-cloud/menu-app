/* v3.166 设置未保存守卫：脏快照、离开确认、字段级校验、beforeunload/pagehide 兜底（由 settings-subnav.js 注入上下文） */
(function(){
  'use strict';
  const UNLOAD_KEY = 'menu_settings_unload_mark_v1';
  let ctx = null;
  let snapshot = null;
  let dirtyRoute = '';
  let uiBound = false;
  let unloadBound = false;

  function T(s){
    try{ if(typeof window.i18nText === 'function') return window.i18nText(s); }catch(_e){ /* ignore */ }
    return s;
  }
  function itemEl(tab, key){
    const it = ctx ? ctx.itemByKey(tab, key) : null;
    return it ? it.el : null;
  }
  function serializeItem(el){
    if(!el) return '';
    return Array.from(el.querySelectorAll('input,select,textarea')).filter(inp=>{
      if(inp.dataset && inp.dataset.dirtyIgnore) return false;
      const type = String(inp.type || '').toLowerCase();
      return type !== 'file' && type !== 'hidden';
    }).map(inp=>{
      const type = String(inp.type || '').toLowerCase();
      const val = (type === 'checkbox' || type === 'radio') ? String(!!inp.checked) : String(inp.value == null ? '' : inp.value);
      return (inp.id || inp.name || inp.tagName) + ':' + val;
    }).join('\n');
  }
  function clear(){
    snapshot = null;
    dirtyRoute = '';
  }
  function capture(tab, key){
    const el = itemEl(tab, key);
    if(el && el.hasAttribute('data-settings-dirty-guard')){
      dirtyRoute = tab + '/' + key;
      snapshot = serializeItem(el);
    }else{
      clear();
    }
    syncVisual();
  }
  function isDirty(){
    if(!ctx || !dirtyRoute || dirtyRoute !== ctx.activeTab() + '/' + ctx.activeSub()) return false;
    const el = itemEl(ctx.activeTab(), ctx.activeSub());
    if(!el) return false;
    return serializeItem(el) !== snapshot;
  }
  function fieldErrorEl(inp){
    const next = inp.nextElementSibling;
    return next && next.classList && next.classList.contains('settings-field-error') ? next : null;
  }
  function setFieldError(inp, msg){
    let err = fieldErrorEl(inp);
    if(msg){
      inp.setAttribute('aria-invalid', 'true');
      inp.classList.add('settings-field-invalid');
      if(!err){
        err = document.createElement('span');
        err.className = 'settings-field-error';
        err.setAttribute('role', 'alert');
        inp.insertAdjacentElement('afterend', err);
      }
      err.textContent = msg;
    }else{
      inp.removeAttribute('aria-invalid');
      inp.classList.remove('settings-field-invalid');
      if(err) err.remove();
    }
  }
  function validateInput(inp){
    if(!inp || !inp.matches) return true;
    const type = String(inp.type || '').toLowerCase();
    if(inp.disabled || type === 'hidden' || type === 'file' || inp.dataset.dirtyIgnore) return true;
    let msg = '';
    const raw = String(inp.value == null ? '' : inp.value).trim();
    const required = inp.hasAttribute('required');
    // 带 data-validate 的字段优先给出语义化提示（例如端口越界提示 1-65535 范围）
    if(raw){
      const rule = inp.dataset ? inp.dataset.validate : '';
      if(rule === 'port'){
        const n = Number(raw);
        if(!/^\d+$/.test(raw) || !Number.isInteger(n) || n < 1 || n > 65535) msg = T('端口应为 1-65535 的整数');
      }else if(rule === 'host'){
        if(raw.length > 253 || !/^[A-Za-z0-9](?:[A-Za-z0-9._:-]*[A-Za-z0-9])?$/.test(raw)) msg = T('请输入有效的主机地址');
      }else if(rule === 'remote-path'){
        if(raw.charAt(0) !== '/' || /[\u0000-\u001f]/.test(raw)) msg = T('远端目录应以 / 开头');
      }
    }
    if(!msg){
      if(required && !inp.checked && !raw){
        msg = T('请填写必填项');
      }else if(raw && type === 'number'){
        const num = Number(raw);
        const min = inp.getAttribute('min'), max = inp.getAttribute('max');
        if(!Number.isFinite(num)) msg = T('请输入有效数值');
        else if((min !== null && num < Number(min)) || (max !== null && num > Number(max))) msg = T('数值超出允许范围');
      }else if(raw && type === 'url'){
        if(!/^https?:\/\/[^\s]+$/i.test(raw)) msg = T('请输入有效网址');
      }else if(raw && inp.pattern){
        try{ if(!(new RegExp('^(?:' + inp.pattern + ')$')).test(raw)) msg = T('输入格式不正确'); }catch(_e){ /* ignore bad pattern */ }
      }
    }
    setFieldError(inp, msg);
    return !msg;
  }
  function invalidFieldIn(el, onlyTouched){
    if(!el) return null;
    const list = Array.from(el.querySelectorAll('input,select,textarea'));
    for(const inp of list){
      const type = String(inp.type || '').toLowerCase();
      if(inp.disabled || type === 'hidden' || type === 'file' || (inp.dataset && inp.dataset.dirtyIgnore)) continue;
      if(onlyTouched && !inp.dataset.touched) continue;
      if(!validateInput(inp)) return inp;
    }
    return null;
  }
  function hasInvalid(){
    const el = itemEl(ctx.activeTab(), ctx.activeSub());
    return !!invalidFieldIn(el, true);
  }
  function syncVisual(){
    if(!ctx) return;
    const tab = ctx.activeTab(), sub = ctx.activeSub();
    const dirty = isDirty();
    const bar = ctx.barFor(tab);
    if(bar){
      const badge = bar.querySelector('.settings-dirty-badge');
      if(badge) badge.hidden = !dirty;
    }
    const nav = ctx.navFor(tab);
    if(nav){
      nav.querySelectorAll('.settings-subnav-chip').forEach(b=>{
        b.classList.toggle('dirty', dirty && b.dataset.subnavKey === sub);
      });
    }
  }
  function guardLeave(cb){
    if(!ctx){ cb(); return; }
    const invalid = invalidFieldIn(itemEl(ctx.activeTab(), ctx.activeSub()), true);
    if(invalid){
      try{ invalid.focus({ preventScroll:false }); }catch(_e){ try{ invalid.focus(); }catch(_e2){ /* ignore */ } }
      if(typeof window.toast === 'function') window.toast(T('存在无效输入，请先修正'));
      if(ctx.announce) ctx.announce(T('存在无效输入，请先修正'));
      return;
    }
    if(!isDirty()){ cb(); return; }
    let settled = false;
    const finish = ok=>{
      if(settled) return;
      settled = true;
      if(!ok) return;
      clear();
      syncVisual();
      cb();
    };
    try{
      if(typeof window.confirmDanger === 'function'){
        Promise.resolve(window.confirmDanger('有未保存修改', '当前设置项有未保存的修改，确定离开吗？', '离开')).then(finish, ()=>{});
        return;
      }
      if(typeof window.confirm === 'function'){ finish(!!window.confirm('当前设置项有未保存的修改，确定离开吗？')); return; }
    }catch(_e){ /* fall through */ }
    finish(true);
  }
  function recapture(){
    if(!ctx || !dirtyRoute || dirtyRoute !== ctx.activeTab() + '/' + ctx.activeSub()) return;
    const el = itemEl(ctx.activeTab(), ctx.activeSub());
    if(el && el.hasAttribute('data-settings-dirty-guard')){
      snapshot = serializeItem(el);
      syncVisual();
    }
  }
  function isGuardControl(target){
    if(!target || !target.closest) return false;
    if(target.closest('.settings-search-row') || target.closest('#settingsQuickRow')) return false;
    return true;
  }
  function onChange(e){
    const inp = e.target;
    if(!inp || !inp.matches || !inp.matches('input,select,textarea') || !isGuardControl(inp)) return;
    const card = inp.closest('[data-settings-dirty-guard]');
    if(!card) return;
    inp.dataset.touched = '1';
    const ok = validateInput(inp);
    const mode = card.getAttribute('data-settings-dirty-guard') || '';
    if(ok && mode === 'autosave'){
      setTimeout(()=>{
        recapture();
        invalidFieldIn(card, false);
        if(ctx) ctx.refreshSummary();
      }, 0);
    }
    if(ctx) ctx.refreshSummary();
    syncVisual();
  }
  function onInput(e){
    const inp = e.target;
    if(!inp || !inp.matches || !inp.matches('input,select,textarea') || !isGuardControl(inp)) return;
    const card = inp.closest('[data-settings-dirty-guard]');
    if(!card) return;
    inp.dataset.touched = '1';
    validateInput(inp);
    if(ctx) ctx.refreshSummary();
    syncVisual();
  }
  function onClick(e){
    if(!e.target || !e.target.closest) return;
    const save = e.target.closest('#dietSave, #baiduApiSave');
    setTimeout(()=>{
      if(save){
        const el = itemEl(ctx.activeTab(), ctx.activeSub());
        const bad = invalidFieldIn(el, false);
        if(!bad) recapture();
        else if(bad && typeof window.toast === 'function') window.toast(T('存在无效输入，请先修正'));
      }
      if(ctx) ctx.refreshSummary();
      syncVisual();
    }, 0);
  }
  function consumeUnloadMark(){
    try{
      const raw = sessionStorage.getItem(UNLOAD_KEY);
      if(!raw) return null;
      sessionStorage.removeItem(UNLOAD_KEY);
      const o = JSON.parse(raw);
      if(!o || Date.now() - Number(o.ts || 0) > 10 * 60 * 1000) return null;
      return o;
    }catch(_e){ return null; }
  }
  function bindUnload(){
    if(unloadBound) return;
    unloadBound = true;
    window.addEventListener('beforeunload', e=>{
      if(!isDirty()) return;
      e.preventDefault();
      e.returnValue = '';
      return '';
    });
    window.addEventListener('pagehide', ()=>{
      if(!isDirty()) return;
      try{ sessionStorage.setItem(UNLOAD_KEY, JSON.stringify({ route:ctx.routeKey(), ts:Date.now() })); }catch(_e){ /* ignore */ }
    });
  }
  function bind(){
    if(uiBound) return;
    const overlay = document.querySelector('#settingsOverlay');
    if(!overlay) return;
    uiBound = true;
    overlay.addEventListener('input', onInput);
    overlay.addEventListener('change', onChange);
    overlay.addEventListener('click', onClick);
    bindUnload();
    const mark = consumeUnloadMark();
    if(mark && typeof window.toast === 'function'){
      setTimeout(()=>{ try{ window.toast(T('检测到上次离开设置时有未保存修改')); }catch(_e){ /* ignore */ } }, 900);
    }
  }
  function configure(c){ ctx = c; return API; }
  const API = { configure, capture, clear, isDirty, hasInvalid, validateInput, validateCard:(el, only)=>{ const bad = invalidFieldIn(el, !!only); return !bad; }, syncVisual, guardLeave, recapture, bind, consumeUnloadMark };
  window.MenuSettingsDirtyGuard = API;
})();