/* v3.166 设置搜索 / 最近访问 / 常用收藏 / 全局快捷键（由 settings-subnav.js 注入上下文） */
(function(){
  'use strict';
  const RECENT_KEY = 'menu_settings_recent_v1';
  const FAV_KEY = 'menu_settings_fav_v1';
  let ctx = null;
  let uiBound = false;
  let shortcutBound = false;

  function T(s){
    try{ if(typeof window.i18nText === 'function') return window.i18nText(s); }catch(_e){ /* ignore */ }
    return s;
  }
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, c=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])); }
  function mark(text, q){
    const raw = String(text == null ? '' : text);
    const query = String(q || '').trim();
    if(!query) return esc(raw);
    const terms = query.split(/\s+/).map(t=>t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean);
    if(!terms.length) return esc(raw);
    let re;
    try{ re = new RegExp('(' + terms.join('|') + ')', 'ig'); }catch(_e){ return esc(raw); }
    let out = '', last = 0, m;
    while((m = re.exec(raw))){
      if(!m[0].length){ re.lastIndex++; continue; }
      out += esc(raw.slice(last, m.index)) + '<mark class="settings-search-mark">' + esc(m[0]) + '</mark>';
      last = m.index + m[0].length;
    }
    return out + esc(raw.slice(last));
  }
  function editDistance(a, b){
    const s = Array.from(String(a || '')), t = Array.from(String(b || ''));
    const dp = new Array(t.length + 1);
    for(let j = 0; j <= t.length; j++) dp[j] = j;
    for(let i = 1; i <= s.length; i++){
      let prev = dp[0]; dp[0] = i;
      for(let j = 1; j <= t.length; j++){
        const tmp = dp[j];
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (s[i - 1] === t[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return dp[t.length];
  }
  function readList(key){
    try{
      const arr = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(arr) ? arr.filter(x=>typeof x === 'string' && x.indexOf('/') > 0) : [];
    }catch(_e){ return []; }
  }
  function writeList(key, list){ try{ localStorage.setItem(key, JSON.stringify(list)); }catch(_e){ /* ignore */ } }
  function loadRecent(){ return readList(RECENT_KEY); }
  function loadFavs(){ return readList(FAV_KEY); }
  function validEntry(entry){
    const parts = String(entry || '').split('/');
    const tab = parts[0], raw = parts.slice(1).join('/');
    if(!ctx || !ctx.tabs.includes(tab) || !raw) return null;
    const key = ctx.resolveTarget(tab, raw);
    return key ? { tab, key } : null;
  }
  function isFav(tab, key){ return loadFavs().includes(tab + '/' + key); }
  function recordRecent(tab, key){
    if(!tab || !key) return;
    const token = tab + '/' + key;
    const list = loadRecent().filter(x=>x !== token);
    list.unshift(token);
    writeList(RECENT_KEY, list.slice(0, 6));
  }
  function toggleFav(tab, key){
    const token = tab + '/' + key;
    let list = loadFavs();
    if(list.includes(token)) list = list.filter(x=>x !== token);
    else list.unshift(token);
    writeList(FAV_KEY, list.slice(0, 8));
  }
  function renderQuick(){
    const row = document.getElementById('settingsQuickRow');
    if(!row || !ctx) return;
    const input = document.getElementById('settingsSearch');
    if(input && String(input.value || '').trim()){ row.hidden = true; return; }
    const rec = loadRecent().map(validEntry).filter(Boolean);
    const favs = loadFavs().map(validEntry).filter(Boolean);
    const chipHtml = (x, cls)=>{
      const it = ctx.itemByKey(x.tab, x.key);
      const title = it ? ctx.itemTitle(it) : x.key;
      return `<button type="button" class="settings-quick-chip ${cls}" data-quick-tab="${esc(x.tab)}" data-quick-key="${esc(x.key)}" title="${esc(ctx.tabTitle(x.tab) + ' / ' + title)}">${esc(title)}</button>`;
    };
    let html = '';
    if(rec.length){
      html += '<div class="settings-quick-group"><span class="settings-quick-label">' + esc(T('最近访问')) + '</span>' +
        rec.map(x=>chipHtml(x, 'recent')).join('') +
        '<button type="button" class="settings-quick-clear">' + esc(T('清除最近记录')) + '</button></div>';
    }
    if(favs.length){
      html += '<div class="settings-quick-group"><span class="settings-quick-label">' + esc(T('常用设置')) + '</span>' +
        favs.map(x=>chipHtml(x, 'fav')).join('') + '</div>';
    }
    row.innerHTML = html;
    row.hidden = !html;
  }
  function refreshSummary(){
    if(!ctx) return;
    const REG = window.MenuSettingsRegistry || null;
    ctx.tabs.forEach(tab=>{
      const nav = ctx.navFor(tab);
      if(!nav) return;
      nav.querySelectorAll('.settings-subnav-chip').forEach(chip=>{
        const key = chip.dataset.subnavKey || '';
        const raw = REG ? REG.summary(tab, key) : '';
        const sum = raw ? T(raw) : '';
        if(sum) chip.dataset.summary = sum; else chip.removeAttribute('data-summary');
        chip.classList.toggle('fav', isFav(tab, key));
      });
    });
  }
  function searchIndex(){
    if(!ctx) return [];
    if(!ctx.isBuilt()) ctx.build();
    const REG = window.MenuSettingsRegistry || null;
    const out = [];
    ctx.tabs.forEach(tab=>{
      (ctx.itemsForTab(tab) || []).forEach((it, idx)=>{
        const def = it.def || {};
        const title = ctx.itemTitle(it);
        const summary = REG ? T(REG.summary(tab, it.key) || '') : '';
        const hay = [title, def.title || '', T(def.title || ''), ctx.tabTitle(tab), it.key, def.id || '', (def.keywords || []).join(' '), summary, it.el.id].join(' ');
        out.push({ tab, key:it.key, title, tabTitle:ctx.tabTitle(tab), summary, hay, idx });
      });
    });
    return out;
  }
  function searchHits(query){
    const q = String(query || '').trim();
    if(!q) return [];
    const norm = q.toLowerCase();
    const hits = [];
    searchIndex().forEach(entry=>{
      let score = 0;
      try{
        if(window.MenuSearch && typeof window.MenuSearch.scoreText === 'function') score = Number(window.MenuSearch.scoreText(entry.hay, q)) || 0;
      }catch(_e){ score = 0; }
      if(!score && entry.hay.toLowerCase().includes(norm)) score = 60;
      if(score > 0) hits.push({ entry, score });
    });
    hits.sort((a, b)=> (b.score - a.score) || (a.entry.idx - b.entry.idx));
    return hits.map(h=>h.entry);
  }
  function suggestions(query){
    const norm = String(query || '').trim().toLowerCase().replace(/\s+/g, '');
    if(!norm) return [];
    const chars = Array.from(new Set(norm));
    return searchIndex().map(e=>{
      const hay = e.hay.toLowerCase();
      const title = e.title.toLowerCase().replace(/\s+/g, '');
      let common = 0;
      chars.forEach(ch=>{ if(hay.includes(ch)) common++; });
      let s = (common / Math.max(1, chars.length)) * 40;
      if(hay.includes(norm)) s += 60;
      if(title.includes(norm)) s += 20;
      s += Math.max(0, 28 - editDistance(norm, title) * 3);
      return { e, s };
    }).filter(x=>x.s >= 18).sort((a, b)=> (b.s - a.s) || (a.e.idx - b.e.idx)).slice(0, 3).map(x=>x.e);
  }
  function clearSearch(focusInput){
    const input = document.getElementById('settingsSearch');
    const results = document.getElementById('settingsSearchResults');
    const panel = document.querySelector('.settings-panel');
    const clearBtn = document.getElementById('settingsSearchClear');
    if(input) input.value = '';
    if(results){ results.hidden = true; results.innerHTML = ''; }
    if(panel) panel.classList.remove('settings-searching');
    if(clearBtn) clearBtn.hidden = true;
    renderQuick();
    if(focusInput && input){ try{ input.focus(); }catch(_e){ /* ignore */ } }
  }
  function openSearchHit(tab, key){
    if(!ctx) return;
    ctx.guardLeave(()=>{
      clearSearch(false);
      ctx.openSetting(tab, key);
    });
  }
  function renderSearch(){
    const input = document.getElementById('settingsSearch');
    const results = document.getElementById('settingsSearchResults');
    const panel = document.querySelector('.settings-panel');
    const clearBtn = document.getElementById('settingsSearchClear');
    if(!input || !results || !panel || !ctx) return;
    const q = String(input.value || '').trim();
    if(clearBtn) clearBtn.hidden = !q;
    panel.classList.toggle('settings-searching', !!q);
    if(!q){
      results.hidden = true;
      results.innerHTML = '';
      renderQuick();
      return;
    }
    renderQuick();
    const hits = searchHits(q);
    results.hidden = false;
    if(!hits.length){
      const near = suggestions(q);
      let html = '<div class="settings-search-empty">' + esc(T('无匹配设置项')) + '</div>';
      if(near.length){
        html += '<div class="settings-search-suggest"><span class="settings-search-suggest-label">' + esc(T('猜你想找')) + '</span>' +
          near.map(e=>`<button type="button" class="settings-search-suggestion" data-suggest-tab="${esc(e.tab)}" data-suggest-key="${esc(e.key)}">${esc(e.title)}</button>`).join('') +
          '</div>';
      }
      results.innerHTML = html;
      return;
    }
    const groups = {};
    hits.forEach(e=>{ (groups[e.tab] = groups[e.tab] || []).push(e); });
    let html = '';
    ctx.tabs.forEach(tab=>{
      const list = groups[tab];
      if(!list || !list.length) return;
      const gid = 'settingsSearchGroup-' + tab;
      html += `<div class="settings-search-group" role="group" aria-labelledby="${gid}">` +
        `<div class="settings-search-group-title" id="${gid}">${esc(ctx.tabTitle(tab))} <span class="settings-search-group-count">${list.length}</span></div>` +
        list.map(e=>
          `<button type="button" class="settings-search-result" role="option" data-search-tab="${esc(e.tab)}" data-search-key="${esc(e.key)}">` +
          `<span class="settings-search-tab">${esc(e.tabTitle)}</span><span class="settings-search-title">${mark(e.title, q)}</span>` +
          (e.summary ? `<span class="settings-search-summary">${esc(e.summary)}</span>` : '') + '</button>'
        ).join('') + '</div>';
    });
    results.innerHTML = html;
  }
  function openShortcut(){
    const gate = document.querySelector('#termsGate');
    if(gate && !gate.hidden) return;
    const overlay = document.querySelector('#settingsOverlay');
    const isOpen = !!(overlay && overlay.classList.contains('open'));
    if(!isOpen){
      if(typeof window.openSettings !== 'function') return;
      let tab = 'general';
      try{ if(typeof appCfg !== 'undefined' && appCfg && appCfg.settingsTab) tab = appCfg.settingsTab; }catch(_e){ /* ignore */ }
      window.openSettings(tab, '', { urlMode:'none' });
    }
    setTimeout(()=>{
      const input = /** @type {HTMLInputElement | null} */ (document.getElementById('settingsSearch'));
      if(input){ try{ input.focus(); input.select(); }catch(_e){ /* ignore */ } }
    }, 30);
  }
  function bindShortcut(){
    if(shortcutBound) return;
    shortcutBound = true;
    document.addEventListener('keydown', e=>{
      if(!e || e.defaultPrevented) return;
      const key = String(e.key || '');
      const target = /** @type {HTMLElement | null} */ (e.target);
      const tag = target && target.tagName ? target.tagName : '';
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!(target && target.isContentEditable);
      if((e.ctrlKey || e.metaKey) && !e.altKey && key.toLowerCase() === 'k'){
        e.preventDefault();
        openShortcut();
        return;
      }
      if(key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !typing){
        e.preventDefault();
        openShortcut();
      }
    });
  }
  function bindUi(){
    if(uiBound) return;
    const overlay = document.querySelector('#settingsOverlay');
    const input = document.getElementById('settingsSearch');
    const clearBtn = document.getElementById('settingsSearchClear');
    const results = document.getElementById('settingsSearchResults');
    const quick = document.getElementById('settingsQuickRow');
    if(input){
      uiBound = true;
      refreshLabels();
      input.addEventListener('input', renderSearch);
      input.addEventListener('keydown', e=>{
        if(e.key === 'Escape'){ e.preventDefault(); clearSearch(true); return; }
        if(e.key === 'ArrowDown'){
          const first = results && results.querySelector('.settings-search-result');
          if(first){ e.preventDefault(); first.focus(); }
          return;
        }
        if(e.key === 'Enter'){
          const first = results && results.querySelector('.settings-search-result, .settings-search-suggestion');
          if(first){ e.preventDefault(); first.click(); }
        }
      });
      if(clearBtn) clearBtn.addEventListener('click', ()=>clearSearch(true));
      if(results) results.addEventListener('click', e=>{
        const btn = e.target.closest('.settings-search-result');
        if(btn){ openSearchHit(btn.dataset.searchTab, btn.dataset.searchKey); return; }
        const sug = e.target.closest('.settings-search-suggestion');
        if(sug) openSearchHit(sug.dataset.suggestTab, sug.dataset.suggestKey);
      });
      if(results) results.addEventListener('keydown', e=>{
        const btns = Array.from(results.querySelectorAll('.settings-search-result, .settings-search-suggestion'));
        const idx = btns.indexOf(document.activeElement);
        if(e.key === 'ArrowDown' && idx >= 0){ e.preventDefault(); if(btns[Math.min(btns.length - 1, idx + 1)]) btns[Math.min(btns.length - 1, idx + 1)].focus(); }
        if(e.key === 'ArrowUp' && idx >= 0){ e.preventDefault(); if(idx > 0) btns[idx - 1].focus(); else if(input) input.focus(); }
        if(e.key === 'Escape'){ e.preventDefault(); clearSearch(true); }
      });
      if(quick) quick.addEventListener('click', e=>{
        const clear = e.target.closest('.settings-quick-clear');
        if(clear){ writeList(RECENT_KEY, []); renderQuick(); return; }
        const chip = e.target.closest('[data-quick-key]');
        if(!chip || !ctx) return;
        const tab = chip.dataset.quickTab, key = chip.dataset.quickKey;
        ctx.guardLeave(()=>ctx.openSetting(tab, key));
      });
      clearBtn && (clearBtn.hidden = !input.value.trim());
      renderQuick();
    }
    if(overlay) bindShortcut();
  }
  function refreshLabels(){
    const input = document.getElementById('settingsSearch');
    const results = document.getElementById('settingsSearchResults');
    if(input){ try{ input.setAttribute('placeholder', T('搜索设置项…')); input.setAttribute('aria-label', T('搜索设置项…')); }catch(_e){ /* ignore */ } }
    if(results){ try{ results.setAttribute('aria-label', T('设置搜索结果')); }catch(_e){ /* ignore */ } }
    const kbd = document.getElementById('settingsSearchKbd');
    if(kbd){ try{ kbd.setAttribute('title', T('按 Ctrl+K 或 / 快速搜索')); kbd.setAttribute('aria-label', T('按 Ctrl+K 或 / 快速搜索')); }catch(_e){ /* ignore */ } }
  }
  function configure(c){
    ctx = c;
    return API;
  }
  const API = {
    configure, isFav, recordRecent, toggleFav, renderQuick, refreshSummary,
    searchIndex, searchHits, suggestions, clearSearch, openSearchHit, renderSearch,
    bindUi, refreshLabels, openShortcut
  };
  window.MenuSettingsSearch = API;
})();