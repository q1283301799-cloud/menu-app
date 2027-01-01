/* 设置注册表：由 settings-registry-data.js 提供静态数据，本文件负责索引、别名解析、摘要与图标（v3.168 拆分） */
(function(){
  'use strict';
  const DATA = window.MenuSettingsRegistryData || { tabs: [], pages: [] };
  const TABS = DATA.tabs;
  const PAGES = DATA.pages;
  const BY_TAB = {};
  const BY_KEY = {};
  const ALIAS = {};
  PAGES.forEach(function(def){
    BY_TAB[def.tab] = BY_TAB[def.tab] || [];
    BY_TAB[def.tab].push(def);
    BY_KEY[def.tab + '/' + def.id] = def;
    (def.legacyIds || []).forEach(function(alias){ ALIAS[def.tab + '/' + alias] = def.id; });
    ALIAS[def.tab + '/' + def.id] = def.id;
  });
  function norm(s){ return String(s == null ? '' : s).trim().toLowerCase(); }
  function resolveId(tab, id){
    const raw = String(id == null ? '' : id).trim();
    if(!raw) return '';
    if(BY_KEY[tab + '/' + raw]) return raw;
    if(ALIAS[tab + '/' + raw]) return ALIAS[tab + '/' + raw];
    return '';
  }
  function get(tab, id){ return BY_KEY[tab + '/' + resolveId(tab, id)] || null; }
  function entries(tab){ return (BY_TAB[tab] || []).slice(); }
  function all(){ return PAGES.slice(); }
  function legacyIds(tab, id){
    const d = get(tab, id);
    return d ? (d.legacyIds || []).slice() : [];
  }
  function selectedText(id){
    const s = /** @type {HTMLSelectElement|null} */ (document.getElementById(id));
    if(!s) return '';
    const o = s.options ? s.options[s.selectedIndex] : null;
    return o ? String(o.textContent || '').trim() : '';
  }
  const SUMMARY = {
    language: function(){ return selectedText('settingsLang'); },
    background: function(){ try { return (window.appCfg && appCfg.bg && appCfg.bg.image) ? '已设置' : '未设置'; } catch(_) { return ''; } },
    backgroundEffects: function(){
      const a = document.getElementById('opacityVal'), b = document.getElementById('blurVal');
      return [a ? String(a.textContent || '').trim() : '', b ? String(b.textContent || '').trim() : ''].filter(Boolean).join(' · ');
    },
    navigation: function(){
      const b = document.querySelector('#layoutChoice .chip.on') || document.querySelector('#layoutChoice .chip[aria-pressed="true"]');
      return b ? String(b.textContent || '').trim() : '';
    },
    theme: function(){
      try { return document.documentElement.getAttribute('data-theme') === 'dark' ? '深色' : '浅色'; } catch(_) { return ''; }
    },
    performance: function(){ return selectedText('perfMode'); },
    launchMode: function(){ return selectedText('launchMode'); },
    fonts: function(){ return selectedText('fontFamily'); },
    autoBackup: function(){
      const c = document.getElementById('autoBackupToggle');
      return c ? (c.checked ? '已开启' : '已关闭') : '';
    }
  };
  function summary(tab, id){
    const d = get(tab, id);
    if(!d || !d.summary || !SUMMARY[d.summary]) return '';
    try { return String(SUMMARY[d.summary]() || '').trim(); } catch(_) { return ''; }
  }
  function iconFor(tab, id){
    const d = get(tab, id);
    if(!d) return '•';
    if(d.id === 'theme') return '◐';
    if(d.id === 'language') return '文';
    if(d.id === 'mediaHub') return '▦';
    if(d.id === 'webdav' || d.id === 'autoBackup') return '☁';
    if(d.id === 'apiCenter') return 'API';
    if(tab === 'appearance') return '◈';
    if(tab === 'data') return '▤';
    return '•';
  }
  window.MenuSettingsRegistry = {
    tabs: TABS,
    all: all,
    entries: entries,
    get: get,
    resolveId: resolveId,
    legacyIds: legacyIds,
    summary: summary,
    iconFor: iconFor
  };
})();
