/* v3.151 多语言按需加载器（离线）：不再一次性加载 7 语言 1.6MB 字典。
   首屏仅用 document.write 同步加载当前语言 i18n-auto-keys.js + i18n-auto-<lang>.js；切换语言或进入新语言时
   通过 window.__menuLoadAutoI18n(lang, callback) 动态注入脚本并缓存已加载语言。
   自动字典为本地离线翻译模型生成的机器翻译初稿，人工术语表见 i18n/glossary.json。 */
(function(){
  var LANGS = ['en','ja','ko','es','fr','de','ru'];
  var loaded = {};
  var pending = {};
  var keysLoading = false;
  var keysWaiters = [];
  window.__menuAutoI18nLoaded = loaded;
  function norm(tag){
    var s = String(tag || '').toLowerCase().replace('_','-');
    if(s.indexOf('zh') === 0) return 'zh-CN';
    for(var i=0;i<LANGS.length;i++){ if(s === LANGS[i] || s.indexOf(LANGS[i] + '-') === 0) return LANGS[i]; }
    return '';
  }
  function detectInitial(){
    var lang = '';
    try{
      var chosen = localStorage.getItem('menu-locale-chosen') === '1';
      var follow = localStorage.getItem('menu-locale-follow') === '1';
      var saved = norm(localStorage.getItem('menu-locale-value'));
      if(chosen && !follow && saved) return saved;
      if(chosen && follow) saved = '';
      else if(saved) lang = saved;
    }catch(e){ /* ignore */ }
    if(!lang){
      try{ if(typeof appCfg !== 'undefined' && appCfg.lang) lang = norm(appCfg.lang); }catch(e){ /* ignore */ }
    }
    if(!lang){
      try{
        var list = navigator.languages || [navigator.language || 'zh-CN'];
        for(var i=0;i<list.length;i++){ var n = norm(list[i]); if(n){ lang = n; break; } }
      }catch(e){ /* ignore */ }
    }
    return lang || 'zh-CN';
  }
  function scriptVersion(){
    var v = '';
    try{ v = typeof APP_VERSION !== 'undefined' ? APP_VERSION : (typeof APP_VERSION_FALLBACK !== 'undefined' ? APP_VERSION_FALLBACK : ''); }catch(e){ /* ignore */ }
    return v || '3.151';
  }
  function keysUrl(){ return '/js/i18n-auto-keys.js?v=' + scriptVersion(); }
  function scriptUrl(lang){ return '/js/i18n-auto-' + lang + '.js?v=' + scriptVersion(); }
  window.__menuAutoI18nValues = function(lang, vals){
    var ks = window.__menuAutoI18nKeys || [];
    var d = {};
    for(var i=0;i<ks.length;i++){ var v = vals && vals[i]; if(v !== null && v !== undefined) d[ks[i]] = v; }
    if(window.__menuMergeI18n){ var o = {}; o[lang] = d; window.__menuMergeI18n(o); }
  };
  function ensureKeys(cb){
    if(window.__menuAutoI18nKeys){ cb(); return; }
    keysWaiters.push(cb);
    if(keysLoading) return;
    keysLoading = true;
    var s = document.createElement('script');
    s.src = keysUrl();
    s.async = false;
    s.onload = s.onerror = function(){
      keysLoading = false;
      if(!window.__menuAutoI18nKeys) window.__menuAutoI18nKeys = [];
      var q = keysWaiters;
      keysWaiters = [];
      for(var i=0;i<q.length;i++){ try{ q[i](); }catch(e){ /* ignore */ } }
    };
    (document.head || document.documentElement).appendChild(s);
  }
  window.__menuLoadAutoI18n = function(lang, cb){
    var l = norm(lang);
    if(!l || l === 'zh-CN' || LANGS.indexOf(l) < 0 || loaded[l]){
      if(typeof cb === 'function') cb(l || 'zh-CN');
      return;
    }
    if(pending[l]){ if(typeof cb === 'function') pending[l].push(cb); return; }
    pending[l] = (typeof cb === 'function') ? [cb] : [];
    ensureKeys(function(){
      var s = document.createElement('script');
      s.src = scriptUrl(l);
      s.async = false;
      s.onload = function(){
        loaded[l] = true;
        var q = pending[l] || [];
        delete pending[l];
        for(var i=0;i<q.length;i++){ try{ q[i](l); }catch(e){ /* ignore */ } }
      };
      s.onerror = function(){
        loaded[l] = true;
        var q = pending[l] || [];
        delete pending[l];
        for(var i=0;i<q.length;i++){ try{ q[i](l); }catch(e){ /* ignore */ } }
      };
      (document.head || document.documentElement).appendChild(s);
    });
  };
  var initial = detectInitial();
  if(initial !== 'zh-CN' && LANGS.indexOf(initial) >= 0){
    document.write('<script src="' + keysUrl() + '"><\/script><script src="' + scriptUrl(initial) + '"><\/script>');
    loaded[initial] = true;
  }
})();
