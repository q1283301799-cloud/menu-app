/* v3.166 设置子页主控：稳定 ID/别名、路由与历史栈、无障碍焦点、状态摘要；搜索/脏守卫/分享已拆分为独立模块。 */
(function(){
  'use strict';
  const TABS = ['general', 'appearance', 'data', 'api', 'about'];
  const REG = window.MenuSettingsRegistry || null;
  const search = window.MenuSettingsSearch || null;
  const dirty = window.MenuSettingsDirtyGuard || null;
  const share = window.MenuSettingsShare || null;
  const itemsByTab = {};
  let built = false;
  let activeTab = '';
  let activeSub = '';
  let returnHash = '';
  let popBound = false;
  let lastChipId = {};

  function T(s){
    try{ if(typeof window.i18nText === 'function') return window.i18nText(s); }catch(_e){ /* ignore */ }
    return s;
  }
  function TF(tpl, vars){
    return String(T(tpl)).replace(/\{(\w+)\}/g, (m, k)=> (vars && vars[k] != null ? String(vars[k]) : ''));
  }
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, c=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])); }
  function paneFor(tab){
    if(tab === 'general') return document.querySelector('#settingsGeneralPane');
    if(tab === 'appearance') return document.querySelector('#settingsAppearanceHost');
    if(tab === 'data') return document.querySelector('#settingsDataHost');
    if(tab === 'api') return document.querySelector('#settingsApiPane');
    if(tab === 'about') return document.querySelector('#settingsAboutPane');
    return null;
  }
  function tabTitle(tab){
    const btn = document.querySelector('#settingsTabs [data-settings-tab="' + tab + '"]');
    const t = btn ? String(btn.textContent || '').trim() : '';
    return t || '设置';
  }
  function routeHash(tab, target){
    return '#settings/' + tab + (target ? '/' + encodeURIComponent(target) : '');
  }
  function parseHash(hash){
    const raw = String(hash || '');
    if(raw === '#settings' || raw === '#settings/') return { tab:'general', target:'' };
    const m = /^#settings\/([^/?#]+)(?:\/([^/?#]+))?\/?$/.exec(raw);
    if(!m) return null;
    let tab = '', target = '';
    try{
      tab = decodeURIComponent(m[1]);
      if(m[2]) target = decodeURIComponent(m[2]);
    }catch(_e){ return null; }
    if(!TABS.includes(tab)) return null;
    return { tab, target };
  }
  function itemTitle(it){
    if(!it || !it.el) return '';
    if(it.key === 'language') return '界面语言';
    if(it.key === 'github') return 'GitHub 项目';
    const h = it.el.querySelector('h4');
    const t = h ? String(h.textContent || '').trim() : '';
    if(t) return t;
    return it.def ? T(it.def.title) : (it.el.id || '');
  }
  function itemsFor(tab, pane){
    const out = [];
    const nodes = tab === 'general'
      ? Array.from(pane.querySelectorAll('[data-setting-id]'))
      : Array.from(pane.querySelectorAll('.card')).filter(c=>!c.parentElement || !c.parentElement.closest('.card'));
    if(!nodes.length){
      if(tab === 'general'){
        const lang = pane.querySelector('label'); if(lang) nodes.push(lang);
        const git = pane.querySelector('.settings-github'); if(git) nodes.push(git);
      } else {
        Array.from(pane.querySelectorAll('.card')).filter(c=>!c.parentElement || !c.parentElement.closest('.card')).forEach(c=>nodes.push(c));
      }
    }
    nodes.forEach((el, idx)=>{
      const rawKey = el.dataset.settingId || '';
      let key = rawKey && REG ? REG.resolveId(tab, rawKey) : '';
      if(!key && el.id && REG) key = REG.resolveId(tab, el.id);
      if(!key) key = rawKey || el.id || ('card-' + idx);
      const def = (REG && REG.get(tab, key)) || { tab, id:key, title:(el.querySelector('h4') ? String(el.querySelector('h4').textContent || '').trim() : key), legacyIds:[], keywords:[] };
      if(!el.id){
        const legacy = (def.legacyIds || []).find(x=>x.indexOf('settings-anchor-') === 0);
        el.id = legacy || ('settings-anchor-' + tab + '-' + idx);
      }
      el.dataset.settingKey = key;
      out.push({ key, el, def, title:itemTitle({ key, el, def }) });
    });
    return out;
  }
  function navFor(tab){ const pane = paneFor(tab); return pane ? pane.querySelector('.settings-subnav') : null; }
  function barFor(tab){ const pane = paneFor(tab); return pane ? pane.querySelector('.settings-subpage-bar') : null; }
  function itemByKey(tab, key){ return (itemsByTab[tab] || []).find(it=>it.key === key) || null; }
  function resolveTarget(tab, target){
    if(!target) return '';
    const items = itemsByTab[tab] || [];
    let key = REG ? REG.resolveId(tab, target) : '';
    if(!key){
      const byEl = items.find(it=>it.el.id === target);
      if(byEl) key = byEl.key;
    }
    return key && items.some(it=>it.key === key) ? key : '';
  }
  function focusTitle(tab){
    const bar = barFor(tab);
    if(!bar) return;
    const title = bar.querySelector('[data-subpage-title]');
    const backBtn = bar.querySelector('.settings-subpage-back');
    const el = title || backBtn;
    if(el){
      try{ el.focus({ preventScroll:true }); }catch(_e){ try{ el.focus(); }catch(_e2){ /* ignore */ } }
    }
  }
  function restoreChipFocus(tab){
    const nav = navFor(tab);
    if(!nav) return;
    const targetId = lastChipId[tab] || '';
    const chips = Array.from(nav.querySelectorAll('.settings-subnav-chip'));
    const chip = chips.find(b=>b.dataset.subnavTarget === targetId) || chips[0];
    if(chip){ try{ chip.focus({ preventScroll:true }); }catch(_e){ try{ chip.focus(); }catch(_e2){ /* ignore */ } } }
  }
  function announce(text){
    const live = document.getElementById('settingsSubpageLive');
    if(!live) return;
    live.textContent = '';
    setTimeout(()=>{ live.textContent = text || ''; }, 20);
  }
  function syncFavButton(tab){
    const bar = barFor(tab);
    if(!bar) return;
    const btn = bar.querySelector('.settings-subpage-fav');
    if(!btn) return;
    const fav = !!(search && search.isFav(tab, activeSub));
    btn.textContent = T(fav ? '已收藏' : '收藏');
    btn.classList.toggle('on', fav);
    btn.setAttribute('aria-pressed', fav ? 'true' : 'false');
  }
  function renderTabFocus(tab, target){
    const pane = paneFor(tab);
    const items = itemsByTab[tab] || [];
    const valid = resolveTarget(tab, target);
    if(!pane) return '';
    pane.classList.toggle('settings-subpage-mode', !!valid);
    pane.dataset.settingsSubpage = valid;
    items.forEach(it=>{ it.el.classList.toggle('settings-subpage-active', !!valid && it.key === valid); });
    const nav = navFor(tab);
    if(nav){
      const highlighted = valid || (items[0] ? items[0].key : '');
      nav.querySelectorAll('.settings-subnav-chip').forEach(b=>{
        const on = b.dataset.subnavKey === highlighted;
        b.classList.toggle('on', on);
        if(on && valid) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      });
    }
    const bar = barFor(tab);
    if(bar){
      bar.hidden = !valid;
      if(valid){
        const item = items.find(it=>it.key === valid);
        const tabEl = bar.querySelector('[data-subpage-tab]');
        const titleEl = bar.querySelector('[data-subpage-title]');
        if(tabEl) tabEl.textContent = tabTitle(tab);
        if(titleEl) titleEl.textContent = item ? itemTitle(item) : valid;
        syncFavButton(tab);
      }
    }
    return valid;
  }
  function apply(tab, target, opts){
    const prevTab = activeTab, prevSub = activeSub;
    TABS.forEach(other=>{
      if(other === tab) return;
      const p = paneFor(other);
      if(p && p.classList.contains('settings-subpage-mode')) renderTabFocus(other, '');
    });
    const valid = renderTabFocus(tab, target || '');
    activeTab = tab;
    activeSub = valid;
    if(tab !== prevTab || valid !== prevSub){
      if(valid){
        if(dirty) dirty.capture(tab, valid);
        if(search) search.recordRecent(tab, valid);
      }else if(dirty){
        dirty.clear();
      }
    }
    if(valid && opts && opts.focusTitle) focusTitle(tab);
    if(search) search.refreshSummary();
    if(dirty) dirty.syncVisual();
    if(search) search.renderQuick();
    return valid;
  }
  function writeHash(tab, target, opts){
    const mode = (opts && opts.urlMode) || 'push';
    if(mode === 'none') return;
    const hash = routeHash(tab, target || '');
    const state = { settingsTab:tab, settingsSub:target || '' };
    try{
      if(location.hash === hash || mode === 'replace') history.replaceState(state, '', hash);
      else history.pushState(state, '', hash);
    }catch(_e){
      try{ location.hash = hash; }catch(_e2){ /* ignore */ }
    }
  }
  function scrollBodyTop(){
    const body = document.querySelector('#settingsOverlay .settings-body');
    if(!body) return;
    try{ body.scrollTo({ top:0, behavior:'auto' }); }catch(_e){ body.scrollTop = 0; }
  }
  function buildTab(tab){
    const pane = paneFor(tab);
    if(!pane) return;
    pane.querySelectorAll('.settings-subnav,.settings-subpage-bar').forEach(n=>n.remove());
    pane.classList.remove('settings-subpage-mode');
    pane.dataset.settingsSubpage = '';
    pane.querySelectorAll('.settings-subnav-target,.settings-subpage-active').forEach(el=>{
      el.classList.remove('settings-subnav-target');
      el.classList.remove('settings-subpage-active');
      el.classList.remove('settings-wide-subpage-anchor');
    });
    const items = itemsFor(tab, pane);
    itemsByTab[tab] = items;
    if(items.length < 2) return;
    const container = (tab === 'appearance' || tab === 'data') ? (pane.querySelector('section') || pane) : pane;
    items.forEach(it=>{
      it.el.classList.add('settings-subnav-target');
      const chipSummary = REG ? REG.summary(tab, it.key) : '';
      it.def = it.def || {};
      it.def._summary = chipSummary;
    });
    const nav = document.createElement('div');
    nav.className = 'settings-subnav';
    nav.dataset.subnavTab = tab;
    nav.setAttribute('role', 'navigation');
    nav.setAttribute('aria-label', '设置');
    nav.innerHTML = items.map(it=>{
      const sum = REG ? T(REG.summary(tab, it.key) || '') : '';
      const summaryAttr = sum ? ` data-summary="${esc(sum)}"` : '';
      return `<button type="button" class="settings-subnav-chip" data-subnav-target="${esc(it.el.id)}" data-subnav-key="${esc(it.key)}" data-subnav-route="${esc(routeHash(tab, it.key))}"${summaryAttr} aria-label="${esc(it.title)}">${esc(it.title)}</button>`;
    }).join('');
    nav.addEventListener('click', e=>{
      const chip = e.target.closest('[data-subnav-target]');
      if(!chip) return;
      lastChipId[tab] = chip.dataset.subnavTarget;
      focus(tab, chip.dataset.subnavKey || chip.dataset.subnavTarget);
    });
    nav.addEventListener('keydown', e=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
      const chips = Array.from(nav.querySelectorAll('.settings-subnav-chip'));
      const idx = chips.indexOf(document.activeElement);
      if(idx < 0) return;
      let next = idx;
      if(e.key === 'ArrowLeft') next = (idx - 1 + chips.length) % chips.length;
      if(e.key === 'ArrowRight') next = (idx + 1) % chips.length;
      if(e.key === 'Home') next = 0;
      if(e.key === 'End') next = chips.length - 1;
      e.preventDefault();
      if(chips[next]) chips[next].focus();
    });
    const bar = document.createElement('div');
    bar.className = 'settings-subpage-bar';
    bar.hidden = true;
    bar.innerHTML = '<button type="button" class="settings-subpage-back"><span aria-hidden="true">←</span> <span>返回</span></button>' +
      '<span class="settings-subpage-crumb"><button type="button" class="settings-crumb-link" data-crumb-root>设置</button><span class="settings-subpage-sep" aria-hidden="true">/</span><button type="button" class="settings-crumb-link" data-subpage-tab></button><span class="settings-subpage-sep" aria-hidden="true">/</span><span data-subpage-title tabindex="-1"></span></span>' +
      '<span class="settings-dirty-badge" hidden>' + esc(T('有未保存修改')) + '</span>' +
      '<button type="button" class="settings-subpage-fav" aria-pressed="false">' + esc(T('收藏')) + '</button>' +
      '<button type="button" class="settings-subpage-copy">' + esc(T('复制应用内链接')) + '</button>' +
      '<button type="button" class="settings-subpage-copy-local">' + esc(T('复制本机链接')) + '</button>' +
      '<button type="button" class="settings-subpage-share">' + esc(T('分享')) + '</button>' +
      '<button type="button" class="settings-subpage-qr">' + esc(T('二维码')) + '</button>' +
      '<button type="button" class="settings-subpage-open-local">' + esc(T('在本机打开')) + '</button>';
    const backBtn = bar.querySelector('.settings-subpage-back');
    if(backBtn) backBtn.addEventListener('click', ()=>back(tab));
    const rootCrumb = bar.querySelector('[data-crumb-root]');
    if(rootCrumb) rootCrumb.addEventListener('click', ()=>goGeneralRoot());
    const tabCrumb = bar.querySelector('[data-subpage-tab]');
    if(tabCrumb) tabCrumb.addEventListener('click', ()=>goTabRoot(tab));
    const favBtn = bar.querySelector('.settings-subpage-fav');
    if(favBtn) favBtn.addEventListener('click', ()=>{
      if(!activeSub || !search) return;
      search.toggleFav(tab, activeSub);
      syncFavButton(tab);
      search.renderQuick();
    });
    const copyBtn = bar.querySelector('.settings-subpage-copy');
    if(copyBtn) copyBtn.addEventListener('click', ()=>copyLink(tab));
    const copyLocalBtn = bar.querySelector('.settings-subpage-copy-local');
    if(copyLocalBtn) copyLocalBtn.addEventListener('click', ()=>copyLocalLink(tab));
    const shareBtn = bar.querySelector('.settings-subpage-share');
    if(shareBtn) shareBtn.addEventListener('click', ()=>shareTarget(tab));
    const qrBtn = bar.querySelector('.settings-subpage-qr');
    if(qrBtn) qrBtn.addEventListener('click', ()=>showQr(tab));
    const openLocalBtn = bar.querySelector('.settings-subpage-open-local');
    if(openLocalBtn) openLocalBtn.addEventListener('click', ()=>openLocalLink(tab));
    container.insertBefore(nav, container.firstChild);
    container.insertBefore(bar, nav.nextSibling);
    renderTabFocus(tab, tab === activeTab ? activeSub : '');
  }
  function build(){
    const prevTab = activeTab, prevSub = activeSub;
    TABS.forEach(buildTab);
    built = true;
    bindUi();
    if(prevTab && TABS.includes(prevTab)) renderTabFocus(prevTab, prevSub);
    if(search) search.refreshSummary();
  }
  function openSettingKey(tab, key){
    const sameSub = activeTab === tab && activeSub;
    if(typeof window.openSettings === 'function') window.openSettings(tab, key, { urlMode: sameSub ? 'replace' : 'push' });
    else{
      apply(tab, key, { focusTitle:true });
      writeHash(tab, key, { urlMode: sameSub ? 'replace' : 'push' });
      focusTitle(tab);
    }
  }
  function activate(tab, target, opts){
    if(!TABS.includes(tab)) return '';
    if(!built) build();
    const pane = paneFor(tab);
    if(pane && !pane.querySelector('.settings-subnav')) buildTab(tab);
    const raw = String(target || '');
    const valid = resolveTarget(tab, raw);
    if(raw && !valid){
      apply(tab, '');
      try{ writeHash(tab, '', { urlMode:'replace' }); }catch(_e){ /* ignore */ }
      if(typeof window.toast === 'function') window.toast('未找到该设置项，已返回设置主页');
      announce('未找到该设置项，已返回设置主页');
      return '';
    }
    const applied = apply(tab, valid, { focusTitle: !!valid });
    if(valid){
      const route = parseHash(location.hash);
      const canonical = route && route.tab === tab && route.target && route.target !== valid;
      if(opts && opts.urlMode === 'none' && canonical) writeHash(tab, valid, { urlMode:'replace' });
      else writeHash(tab, applied, opts || {});
    }else{
      writeHash(tab, '', opts || {});
    }
    if(applied){
      const it = itemByKey(tab, applied);
      announce(TF('已打开设置项：{name}', { name:it ? it.title : applied }));
    }
    return applied;
  }
  function focus(tab, target){
    if(!TABS.includes(tab)) return false;
    if(!built) build();
    const key = resolveTarget(tab, target);
    if(!key) return false;
    const it = itemByKey(tab, key);
    lastChipId[tab] = it ? it.el.id : lastChipId[tab];
    const run = ()=>{
      const same = activeTab === tab && activeSub === key;
      const mode = (activeTab === tab && activeSub) ? 'replace' : 'push';
      apply(tab, key, { focusTitle:true });
      if(!same) writeHash(tab, key, { urlMode:mode });
      scrollBodyTop();
      focusTitle(tab);
      announce(TF('已打开设置项：{name}', { name:it ? it.title : key }));
      return true;
    };
    if(activeSub && (activeTab !== tab || activeSub !== key)){
      guardLeave(run);
      return true;
    }
    return run();
  }
  function leaveToRoot(t){
    if(dirty) dirty.clear();
    if(t === activeTab) activeSub = '';
    renderTabFocus(t, '');
    writeHash(t, '', { urlMode:'replace' });
    scrollBodyTop();
    restoreChipFocus(t);
    if(search) search.refreshSummary();
    if(dirty) dirty.syncVisual();
    if(search) search.renderQuick();
  }
  function back(tab){
    const t = TABS.includes(tab) ? tab : activeTab;
    if(!TABS.includes(t)) return false;
    if(t === activeTab && !activeSub) return false;
    if(t === activeTab && isDirty()){
      guardLeave(()=>leaveToRoot(t));
      return true;
    }
    leaveToRoot(t);
    return true;
  }
  function goTabRoot(tab){
    const t = TABS.includes(tab) ? tab : activeTab;
    if(t === activeTab){
      if(activeSub) return back(t);
      renderTabFocus(t, '');
      return true;
    }
    guardLeave(()=>{
      if(typeof window.switchSettingsTab === 'function') window.switchSettingsTab(t, { target:'', urlMode:'push' });
      else leaveToRoot(t);
    });
    return true;
  }
  function goGeneralRoot(){
    guardLeave(()=>{
      const overlay = document.querySelector('#settingsOverlay');
      if(!overlay || !overlay.classList.contains('open')) return;
      if(typeof window.switchSettingsTab === 'function') window.switchSettingsTab('general', { target:'', urlMode:'push' });
      else leaveToRoot('general');
    });
  }
  function currentRoute(){
    const tab = TABS.includes(activeTab) ? activeTab : 'general';
    const pane = paneFor(tab);
    const target = pane && pane.dataset.settingsSubpage ? pane.dataset.settingsSubpage : (tab === activeTab ? activeSub : '');
    return { tab, target:target || '' };
  }
  function prepareOpen(){
    const h = String(location.hash || '');
    returnHash = parseHash(h) ? '' : h;
  }
  function onClose(){
    if(dirty) dirty.clear();
    if(share) share.closeQr();
    if(search) search.clearSearch(false);
    TABS.forEach(tab=>{
      const pane = paneFor(tab);
      if(!pane) return;
      pane.classList.remove('settings-subpage-mode');
      pane.dataset.settingsSubpage = '';
      pane.querySelectorAll('.settings-subpage-active').forEach(el=>el.classList.remove('settings-subpage-active'));
      const bar = pane.querySelector('.settings-subpage-bar');
      if(bar) bar.hidden = true;
    });
    activeSub = '';
    if(arguments[0] && arguments[0].fromHistory) return;
    const hadRoute = !!parseHash(location.hash);
    if(!hadRoute) return;
    const targetUrl = returnHash || (location.pathname + location.search);
    returnHash = '';
    try{ history.pushState({}, '', targetUrl); }catch(_e){ try{ location.hash = ''; }catch(_e2){ /* ignore */ } }
  }
  function syncFromHistory(){
    const route = parseHash(location.hash);
    const overlay = document.querySelector('#settingsOverlay');
    const isOpen = !!(overlay && overlay.classList.contains('open'));
    if(route){
      if(!isOpen){
        if(typeof window.openSettings === 'function') window.openSettings(route.tab, route.target, { fromHistory:true, urlMode:'none' });
      }else if(typeof window.switchSettingsTab === 'function'){
        window.switchSettingsTab(route.tab, { target:route.target, fromHistory:true, urlMode:'none' });
      }else{
        apply(route.tab, route.target);
      }
      return;
    }
    if(isOpen && typeof window.closeSettings === 'function'){
      window.closeSettings({ fromHistory:true });
      try{
        if(location.hash.indexOf('#tools/') === 0 && typeof window.openToolPage === 'function'){
          const m = /^#tools\/([^/?#]+)$/.exec(location.hash);
          if(m) window.openToolPage(decodeURIComponent(m[1]), { fromHistory:true });
        }
      }catch(_e){ /* ignore */ }
    }
  }
  function openFromHash(){
    const route = parseHash(location.hash);
    if(!route) return false;
    const gate = document.querySelector('#termsGate');
    if(gate && !gate.hidden) return false;
    if(typeof window.openSettings !== 'function') return false;
    window.openSettings(route.tab, route.target, { fromHistory:true, urlMode:'none' });
    return true;
  }
  function openHash(hash){
    const raw = String(hash || '').trim();
    if(!raw) return false;
    const normalized = raw.charAt(0) === '#' ? raw : ('#' + raw);
    const route = parseHash(normalized);
    if(!route) return false;
    const gate = document.querySelector('#termsGate');
    if(gate && !gate.hidden) return false;
    if(typeof window.openSettings !== 'function') return false;
    const sameSub = activeTab === route.tab && activeSub;
    window.openSettings(route.tab, route.target, { urlMode: sameSub ? 'replace' : 'push' });
    return true;
  }
  function openAppLink(uri){
    const s = String(uri || '').trim();
    if(!s) return false;
    if(s.indexOf('#settings') === 0) return openHash(s);
    const m = /^menuapp:\/\/settings(?:\/([^/?#]+))?(?:\/([^/?#]+))?\/?$/i.exec(s);
    if(!m) return false;
    let tab = 'general', target = '';
    try{
      if(m[1]) tab = decodeURIComponent(m[1]);
      if(m[2]) target = decodeURIComponent(m[2]);
    }catch(_e){ return false; }
    if(!TABS.includes(tab)) return false;
    return openHash('#settings/' + tab + (target ? '/' + encodeURIComponent(target) : ''));
  }
  function bindPopState(){
    if(popBound) return;
    popBound = true;
    window.addEventListener('popstate', syncFromHistory);
  }
  function current(){ return { tab:activeTab, target:activeSub }; }
  function refresh(){
    if(!built) return;
    if(search){ search.refreshLabels(); search.refreshSummary(); search.renderQuick(); }
    if(dirty) dirty.syncVisual();
    syncFavButton(activeTab);
  }
  /* 以下薄封装保持 MenuSettingsSubnav 对外 API 与旧测试契约；未保存确认由 dirty 模块使用 confirmDanger 处理；分享文案如 已复制应用内链接 / 已复制本机链接 位于 settings-share.js。 */
  function guardLeave(cb){ if(dirty) dirty.guardLeave(cb); else cb(); }
  function isDirty(){ return !!(dirty && dirty.isDirty()); }
  function recaptureDirty(){ if(dirty) dirty.recapture(); }
  function renderQuick(){ if(search) search.renderQuick(); }
  function refreshSummary(){ if(search) search.refreshSummary(); }
  function clearSearch(focusInput){ if(search) search.clearSearch(focusInput); }
  function searchHits(q){ return search ? search.searchHits(q) : []; }
  function openSearchHit(tab, key){ if(search) search.openSearchHit(tab, key); }
  function appLink(tab, target){ return share ? share.appLink(tab, target) : ('menuapp://settings/' + tab + (target ? '/' + encodeURIComponent(target) : '')); }
  function localLink(tab, target){ return share ? share.localLink(tab, target) : (location.href.split('#')[0] + routeHash(tab, target)); }
  function copyLink(tab){ if(share) share.copyLink(tab); }
  function copyLocalLink(tab){ if(share) share.copyLocalLink(tab); }
  function shareTarget(tab){ return share ? share.shareTarget(tab) : Promise.resolve(false); }
  function openLocalLink(tab){ return share ? share.openLocalLink(tab) : false; }
  function showQr(tab){ return share ? share.showQr(tab) : false; }
  function closeQr(){ if(share) share.closeQr(); }
  let modulesConfigured = false, uiBound = false;
  function configureModules(){
    if(modulesConfigured) return;
    modulesConfigured = true;
    if(search) search.configure({
      tabs:TABS, build, isBuilt:()=>built, itemsForTab:(tab)=>itemsByTab[tab] || [], navFor, itemByKey, itemTitle, tabTitle,
      resolveTarget, currentRoute, guardLeave, openSetting:openSettingKey
    });
    if(dirty) dirty.configure({
      tabs:TABS, itemByKey, barFor, navFor, announce,
      activeTab:()=>activeTab, activeSub:()=>activeSub, routeKey:()=>activeTab + '/' + activeSub,
      refreshSummary:()=>{ if(search) search.refreshSummary(); }
    });
    if(share) share.configure({ tabs:TABS, currentRoute, itemByKey, tabTitle, routeHash, activeTab:()=>activeTab });
  }
  function bindUi(){
    if(uiBound) return;
    uiBound = true;
    configureModules();
    if(search) search.bindUi();
    if(dirty) dirty.bind();
    if(share) share.bind();
  }
  window.onSettingsDeepLink = function(hash){
    try{ return window.MenuSettingsSubnav && window.MenuSettingsSubnav.openHash(hash); }catch(_e){ return false; }
  };
  window.MenuSettingsSubnav = {
    build, activate, focus, back, copyLink, copyLocalLink, shareTarget, openLocalLink, showQr, closeQr,
    prepareOpen, onClose, openFromHash, openHash, openAppLink, parseHash, current, routeHash,
    guardLeave, isDirty, recaptureDirty, refresh, refreshSummary, renderQuick, clearSearch, searchHits, openSearchHit,
    appLink, localLink
  };
  configureModules();
  bindPopState();
  try{ bindUi(); }catch(_e){ /* ignore */ }
})();