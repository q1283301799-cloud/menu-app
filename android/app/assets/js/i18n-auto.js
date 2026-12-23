/* v3.151 多语言按需加载器（离线）：不再一次性加载 7 语言 1.6MB 字典。
   首屏仅用 document.write 同步加载当前语言 i18n-auto-<lang>.js；切换语言或进入新语言时
   通过 window.__menuLoadAutoI18n(lang, callback) 动态注入脚本并缓存已加载语言。
   自动字典为本地离线翻译模型生成的机器翻译初稿，人工术语表见 i18n/glossary.json。 */
(function(){
  var LANGS = ['en','ja','ko','es','fr','de','ru'];
  var loaded = {};
  var pending = {};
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
  function scriptUrl(lang){
    var v = '';
    try{ v = typeof APP_VERSION !== 'undefined' ? APP_VERSION : (typeof APP_VERSION_FALLBACK !== 'undefined' ? APP_VERSION_FALLBACK : ''); }catch(e){ /* ignore */ }
    return '/js/i18n-auto-' + lang + '.js?v=' + (v || '3.151');
  }
  window.__menuLoadAutoI18n = function(lang, cb){
    var l = norm(lang);
    if(!l || l === 'zh-CN' || LANGS.indexOf(l) < 0 || loaded[l]){
      if(typeof cb === 'function') cb(l || 'zh-CN');
      return;
    }
    if(pending[l]){ if(typeof cb === 'function') pending[l].push(cb); return; }
    pending[l] = (typeof cb === 'function') ? [cb] : [];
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
  };
  var initial = detectInitial();
  if(initial !== 'zh-CN' && LANGS.indexOf(initial) >= 0){
    document.write('<script src="' + scriptUrl(initial) + '"><\/script>');
    loaded[initial] = true;
  }
})();
