/* v3.184 液态玻璃启动模式（独立模块）：启动时展示玻璃卡片与流动光斑，应用就绪后淡出；经典模式保持原行为。 */
(function(){
  'use strict';
  const MIN_VISIBLE_MS = 620;
  const FADE_MS = 420;
  const PREVIEW_MS = 1900;
  const FAILSAFE_MS = 8000;
  let shownAt = 0;
  let activeSource = '';
  let finishing = false;
  let failsafeTimer = 0;
  let finishTimer = 0;
  let hideTimer = 0;
  let previewTimer = 0;

  function now(){
    return (window.performance && typeof performance.now === 'function') ? performance.now() : Date.now();
  }
  function bootEl(){ return document.getElementById('liquidGlassBoot'); }
  function configuredMode(){
    try{ return (window.appCfg && appCfg.launchMode === 'liquidGlass') ? 'liquidGlass' : 'classic'; }
    catch(_e){ return 'classic'; }
  }
  function setModeAttr(mode){
    try{ document.documentElement.setAttribute('data-launch-mode', mode === 'liquidGlass' ? 'liquidGlass' : 'classic'); }
    catch(_e){ return; }
  }
  function prefersReducedMotion(){
    try{ return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch(_e){ return false; }
  }
  function clearTimers(){
    if(failsafeTimer){ clearTimeout(failsafeTimer); failsafeTimer = 0; }
    if(finishTimer){ clearTimeout(finishTimer); finishTimer = 0; }
    if(hideTimer){ clearTimeout(hideTimer); hideTimer = 0; }
    if(previewTimer){ clearTimeout(previewTimer); previewTimer = 0; }
  }
  function isActive(){
    const el = bootEl();
    return !!(el && !el.hidden && el.classList.contains('show'));
  }
  function show(source){
    const el = bootEl();
    if(!el) return false;
    clearTimers();
    finishing = false;
    shownAt = now();
    activeSource = source;
    setModeAttr('liquidGlass');
    el.hidden = false;
    el.classList.remove('leaving');
    el.classList.add('show');
    void el.offsetWidth;
    document.documentElement.classList.add('boot-liquid-glass');
    if(source === 'boot'){
      failsafeTimer = setTimeout(()=>{
        failsafeTimer = 0;
        if(activeSource === 'boot') finish();
      }, FAILSAFE_MS);
    }else if(source === 'preview'){
      previewTimer = setTimeout(()=>{
        previewTimer = 0;
        finish();
      }, PREVIEW_MS);
    }
    return true;
  }
  function hide(){
    const el = bootEl();
    hideTimer = 0;
    finishing = false;
    activeSource = '';
    document.documentElement.classList.remove('boot-liquid-glass');
    if(!el){ setModeAttr(configuredMode()); return; }
    el.classList.remove('show');
    el.classList.add('leaving');
    const delay = prefersReducedMotion() ? 0 : FADE_MS;
    hideTimer = setTimeout(()=>{
      hideTimer = 0;
      el.hidden = true;
      el.classList.remove('leaving');
      setModeAttr(configuredMode());
    }, delay);
  }
  function finish(){
    if(!activeSource || finishing) return false;
    finishing = true;
    if(failsafeTimer){ clearTimeout(failsafeTimer); failsafeTimer = 0; }
    if(previewTimer){ clearTimeout(previewTimer); previewTimer = 0; }
    const elapsed = now() - shownAt;
    const wait = activeSource === 'preview' ? 0 : Math.max(0, MIN_VISIBLE_MS - elapsed);
    finishTimer = setTimeout(()=>{
      finishTimer = 0;
      hide();
    }, wait);
    return true;
  }
  function start(){
    if(configuredMode() !== 'liquidGlass'){
      setModeAttr('classic');
      return false;
    }
    return show('boot');
  }
  function preview(){
    if(activeSource === 'boot' || isActive()) return false;
    return show('preview');
  }
  function applyMode(){
    const mode = configuredMode();
    if(!activeSource) setModeAttr(mode);
    return mode;
  }

  window.MenuLiquidGlassBoot = {
    start: start,
    finish: finish,
    preview: preview,
    applyMode: applyMode,
    isActive: isActive
  };
  start();
})();
