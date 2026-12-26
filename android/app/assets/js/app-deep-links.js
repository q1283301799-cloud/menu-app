/* v3.166 应用深链路由：settings 交给 MenuSettingsSubnav；recipe / draft / trash 走本机内容，不接受查询参数与令牌。 */
(function(){
  'use strict';
  const ID_RE = /^[A-Za-z0-9._-]{1,80}$/;
  const APP_LINK_HOST = 'q1283301799-cloud.github.io';
  const APP_LINK_PREFIX = '/menu/';
  function T(s){
    try{ if(typeof window.i18nText === 'function') return window.i18nText(s); }catch(_e){ /* ignore */ }
    return s;
  }
  function validId(id){
    return ID_RE.test(String(id || '')) && String(id).indexOf('..') < 0 && String(id).charAt(0) !== '.';
  }
  function closeSettingsForContent(){
    const overlay = document.querySelector('#settingsOverlay'); if(!overlay || !overlay.classList.contains('open')) return;
    try{
      if(typeof window.closeSettings === 'function') window.closeSettings({ fromHistory:true });
      else if(window.MenuSettingsSubnav && MenuSettingsSubnav.onClose) MenuSettingsSubnav.onClose({ fromHistory:true });
    }catch(_e){ /* ignore */ }
  }
  function openRecipe(id){
    closeSettingsForContent();
    const dishes = (typeof state !== 'undefined' && state && Array.isArray(state.dishes)) ? state.dishes : [];
    const dish = dishes.find(x=>x && x.id === id);
    if(!dish){ if(typeof window.toast === 'function') window.toast(T('未找到该菜品')); return true; }
    if(typeof window.openDetail === 'function') window.openDetail(id);
    else if(window.MenuDish && typeof window.MenuDish.openDetail === 'function') window.MenuDish.openDetail(id);
    else if(typeof window.toast === 'function') window.toast(T('当前环境不支持打开菜品详情'));
    return true;
  }
  function openDraft(id){
    closeSettingsForContent();
    const draft = (window.MenuDrafts && typeof window.MenuDrafts.get === 'function') ? window.MenuDrafts.get(id) : null;
    if(draft){
      if(window.MenuDraftExtras && typeof window.MenuDraftExtras.resumeDraft === 'function'){
        window.MenuDraftExtras.resumeDraft(draft, draft.type || 'dish');
        return true;
      }
      const type = draft.type || 'dish';
        if(type === 'dish' && window.MenuDish && typeof window.MenuDish.openDraft === 'function'){ window.MenuDish.openDraft(draft); return true; }
      if(type === 'memo' && typeof window.openMemoDraft === 'function'){ window.openMemoDraft(draft); return true; }
      if(typeof window.toast === 'function') window.toast(T('暂不支持恢复该类型草稿'));
      return true;
    }
    const diary = (typeof state !== 'undefined' && state && Array.isArray(state.diary)) ? state.diary : [];
    const entry = diary.find(x=>x && x.id === id && x.draft);
    if(entry){
      if(window.MenuDraftExtras && typeof window.MenuDraftExtras.resumeDraft === 'function') window.MenuDraftExtras.resumeDraft(entry, 'diary');
      else if(window.MenuDiary && typeof window.MenuDiary.openDiaryEditor === 'function') window.MenuDiary.openDiaryEditor(id);
      else if(typeof window.toast === 'function') window.toast(T('暂不支持恢复该类型草稿'));
      return true;
    }
    if(typeof window.toast === 'function') window.toast(T('未找到该草稿'));
    return true;
  }
  function openTrash(){
    closeSettingsForContent();
    if(window.MenuMediaExtras && typeof window.MenuMediaExtras.openPanel === 'function'){ window.MenuMediaExtras.openPanel('trash'); return true; }
    if(typeof window.toast === 'function') window.toast(T('媒体回收站不可用'));
    return true;
  }
  function openHash(hash){
    const raw = String(hash || '').trim();
    if(!raw) return false;
    const h = raw.charAt(0) === '#' ? raw : ('#' + raw);
    if(h.indexOf('#settings') === 0){ try{ return !!(window.MenuSettingsSubnav && typeof window.MenuSettingsSubnav.openHash === 'function' && window.MenuSettingsSubnav.openHash(h)); }catch(_e){ return false; } }
    const gate = document.querySelector('#termsGate'); if(gate && !gate.hidden) return false;
    let m = /^#recipe\/([^/?#]+)$/.exec(h);
    if(m){
      let id = '';
      try{ id = decodeURIComponent(m[1]); }catch(_e){ return false; }
      return validId(id) ? openRecipe(id) : false;
    }
    m = /^#draft\/([^/?#]+)$/.exec(h);
    if(m){
      let id = '';
      try{ id = decodeURIComponent(m[1]); }catch(_e){ return false; }
      return validId(id) ? openDraft(id) : false;
    }
    if(h === '#trash' || h === '#trash/') return openTrash();
    return false;
  }
  function httpsAppLinkHash(uri){
    let u;
    try{ u = new URL(String(uri || '').trim()); }catch(_e){ return ''; }
    if(u.protocol !== 'https:') return '';
    if(String(u.hostname || '').toLowerCase() !== APP_LINK_HOST) return '';
    if(u.port || u.username || u.password || u.search || u.hash) return '';
    if(!u.pathname.startsWith(APP_LINK_PREFIX)) return '';
    let parts;
    try{ parts = u.pathname.slice(APP_LINK_PREFIX.length).split('/').filter(Boolean).map(x=>decodeURIComponent(x)); }catch(_e){ return ''; }
    if(!parts.length) return '';
    if(parts[0] === 'trash' && parts.length === 1) return '#trash';
    if((parts[0] === 'recipe' || parts[0] === 'draft') && parts.length === 2 && validId(parts[1])) return '#' + parts[0] + '/' + parts[1];
    if(parts[0] === 'settings'){
      const tab = String(parts[1] || 'general');
      if(['general','appearance','data','api','about'].indexOf(tab) < 0) return '';
      if(parts.length > 3) return '';
      if(parts[2] && !validId(parts[2])) return '';
      return '#settings/' + tab + (parts[2] ? '/' + parts[2] : '');
    }
    return '';
  }
  function openAppLink(uri){
    const s = String(uri || '').trim();
    if(!s) return false;
    if(s.charAt(0) === '#') return openHash(s);
    if(/^https:\/\//i.test(s)){
      const hash = httpsAppLinkHash(s);
      return hash ? openHash(hash) : false;
    }
    if(/^menuapp:\/\/settings(?:\/|$)/i.test(s)){
      try{ return !!(window.MenuSettingsSubnav && typeof window.MenuSettingsSubnav.openAppLink === 'function' && window.MenuSettingsSubnav.openAppLink(s)); }catch(_e){ return false; }
    }
    if(/^menuapp:\/\/trash\/?$/i.test(s)) return openHash('#trash');
    const m = /^menuapp:\/\/(recipe|draft)\/([^/?#]+)\/?$/i.exec(s);
    if(!m) return false;
    let id = '';
    try{ id = decodeURIComponent(m[2]); }catch(_e){ return false; }
    if(!validId(id)) return false;
    return openHash('#' + m[1].toLowerCase() + '/' + encodeURIComponent(id));
  }
  window.openAppDeepLink = function(hash){ try{ return openHash(hash); }catch(_e){ return false; } };
  window.onAppDeepLink = function(hash){ try{ return openHash(hash); }catch(_e){ return false; } };
  window.addEventListener('hashchange', ()=>{ const h = String(location.hash || ''); if(/^#(?:recipe|draft|trash)(?:\/|$)/.test(h)){ try{ openHash(h); }catch(_e){ /* ignore */ } } });
  window.MenuAppDeepLinks = { openHash, openAppLink, httpsAppLinkHash, validId, APP_LINK_HOST, APP_LINK_PREFIX };
})();
