/* v3.166 设置子页分享：menuapp 深链、本机链接、系统分享与本地二维码（由 settings-subnav.js 注入上下文） */
(function(){
  'use strict';
  let ctx = null;
  let qrLink = '';
  let bound = false;

  function T(s){
    try{ if(typeof window.i18nText === 'function') return window.i18nText(s); }catch(_e){ /* ignore */ }
    return s;
  }
  function appLink(tab, target){
    return 'menuapp://settings/' + tab + (target ? '/' + encodeURIComponent(target) : '');
  }
  function localLink(tab, target){
    return location.href.split('#')[0] + ctx.routeHash(tab, target);
  }
  function copyTextRaw(text, okMsg, failPrefix){
    const done = ok=>{ if(typeof window.toast === 'function') window.toast(ok ? okMsg : ((failPrefix || '复制失败：') + text)); };
    const copyFn = window.copyText;
    if(typeof copyFn === 'function'){
      try{ Promise.resolve(copyFn(text)).then(done).catch(()=>done(false)); return; }catch(_e){ /* ignore */ }
    }
    try{
      if(navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(text).then(()=>done(true),()=>done(false));
        return;
      }
    }catch(_e){ /* ignore */ }
    done(false);
  }
  function routeFor(tab){
    if(tab && ctx.activeTab && tab !== ctx.activeTab()) return { tab, target:'' };
    const r = ctx.currentRoute();
    return { tab:r.tab, target:r.target };
  }
  function copyLink(tab){
    const r = routeFor(tab);
    if(!r.target && ctx.currentRoute().tab === r.tab) r.target = ctx.currentRoute().target;
    if(!r.target) return;
    copyTextRaw(appLink(r.tab, r.target), '已复制应用内链接', '复制失败：');
  }
  function copyLocalLink(tab){
    const r = routeFor(tab);
    if(!r.target && ctx.currentRoute().tab === r.tab) r.target = ctx.currentRoute().target;
    if(!r.target) return;
    copyTextRaw(localLink(r.tab, r.target), '已复制本机链接', '复制失败：');
  }
  function shareTarget(tab){
    const r = routeFor(tab);
    if(!r.target) return Promise.resolve(false);
    const url = appLink(r.tab, r.target);
    const it = ctx.itemByKey(r.tab, r.target);
    const title = it ? it.title : ctx.tabTitle(r.tab);
    const fallback = ()=>{
      copyTextRaw(url, '已复制应用内链接', '复制失败：');
      return true;
    };
    try{
      if(window.AndroidBridge && typeof window.AndroidBridge.shareText === 'function'){
        window.AndroidBridge.shareText(url);
        if(typeof window.toast === 'function') window.toast('已打开分享');
        return Promise.resolve(true);
      }
    }catch(_e){ /* ignore */ }
    if(navigator.share){
      return Promise.resolve(navigator.share({ title:title, text:url })).then(()=>{
        if(typeof window.toast === 'function') window.toast('已打开分享');
        return true;
      }).catch(e=>{ if(e && e.name === 'AbortError') return false; return fallback(); });
    }
    return Promise.resolve(fallback());
  }
  function openLocalLink(tab){
    const r = routeFor(tab);
    if(!r.target) return false;
    const url = localLink(r.tab, r.target);
    try{ window.open(url, '_blank', 'noopener'); return true; }catch(_e){ return false; }
  }
  function ensureQrModal(){
    let modal = document.getElementById('settingsQrModal');
    if(modal) return modal;
    modal = document.createElement('div');
    modal.id = 'settingsQrModal';
    modal.className = 'settings-qr-modal';
    modal.hidden = true;
    modal.innerHTML = '<div class="settings-qr-panel" role="dialog" aria-modal="true" aria-labelledby="settingsQrTitle">' +
      '<div class="settings-qr-head"><strong id="settingsQrTitle">' + T('设置项二维码') + '</strong><button type="button" class="mini" data-qr-close>' + T('关闭') + '</button></div>' +
      '<div class="settings-qr-body"><img id="settingsQrImg" alt="' + T('设置项二维码') + '" hidden><div class="settings-qr-fallback" id="settingsQrFallback" hidden></div><input id="settingsQrLink" readonly aria-label="' + T('复制应用内链接') + '"></div>' +
      '<div class="settings-qr-actions"><button type="button" class="btn primary" data-qr-copy>' + T('复制应用内链接') + '</button></div></div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', e=>{
      if(e.target === modal || e.target.closest('[data-qr-close]')){ closeQr(); return; }
      const cp = e.target.closest('[data-qr-copy]');
      if(cp && qrLink) copyTextRaw(qrLink, '已复制应用内链接', '复制失败：');
    });
    return modal;
  }
  function closeQr(){
    const modal = document.getElementById('settingsQrModal');
    if(modal) modal.hidden = true;
  }
  function showQr(tab){
    const r = routeFor(tab);
    if(!r.target) return false;
    qrLink = appLink(r.tab, r.target);
    const modal = ensureQrModal();
    const img = modal.querySelector('#settingsQrImg');
    const fb = modal.querySelector('#settingsQrFallback');
    const linkInput = modal.querySelector('#settingsQrLink');
    const titleEl = modal.querySelector('#settingsQrTitle');
    const closeEl = modal.querySelector('[data-qr-close]');
    if(closeEl) closeEl.textContent = T('关闭');
    if(titleEl) titleEl.textContent = T('设置项二维码');
    if(linkInput){ linkInput.setAttribute('aria-label', T('复制应用内链接')); }
    const copyBtn = modal.querySelector('[data-qr-copy]');
    if(copyBtn) copyBtn.textContent = T('复制应用内链接');
    const it = ctx.itemByKey(r.tab, r.target);
    if(titleEl) titleEl.textContent = it ? (it.title + ' · ' + T('设置项二维码')) : T('设置项二维码');
    if(linkInput) linkInput.value = qrLink;
    let dataUrl = '';
    try{
      if(window.AndroidBridge && typeof window.AndroidBridge.generateQrDataUrl === 'function'){
        dataUrl = String(window.AndroidBridge.generateQrDataUrl(qrLink, 240) || '');
      }
    }catch(_e){ dataUrl = ''; }
    if(img){
      img.alt = T('设置项二维码');
      img.hidden = !dataUrl;
      if(dataUrl) img.src = dataUrl; else img.removeAttribute('src');
    }
    if(fb) fb.hidden = !!dataUrl;
    if(!dataUrl){
      const msg = '当前环境不支持二维码，已复制应用内链接';
      if(fb) fb.textContent = T(msg);
      copyTextRaw(qrLink, msg, '复制失败：');
    }
    modal.hidden = false;
    return true;
  }
  function bind(){
    if(bound) return;
    bound = true;
    document.addEventListener('keydown', e=>{
      if(e.key === 'Escape'){
        const modal = document.getElementById('settingsQrModal');
        if(modal && !modal.hidden){ closeQr(); }
      }
    });
  }
  function configure(c){ ctx = c; return API; }
  const API = { configure, appLink, localLink, copyLink, copyLocalLink, shareTarget, openLocalLink, showQr, closeQr, bind };
  window.MenuSettingsShare = API;
})();