/* v3.155 设置 / 主题 / 布局域（从 app-core.js 拆出，随 app-core 之后加载） */
function isLowEndDevice(){
  try{
    const cores = navigator.hardwareConcurrency || 8;
    const mem = navigator.deviceMemory || 8;
    const saveData = !!(navigator.connection && navigator.connection.saveData);
    return cores <= 4 || mem <= 4 || saveData;
  }catch(e){ return false; }
}
function applyLaunchMode(){
  const mode = appCfg.launchMode === 'liquidGlass' ? 'liquidGlass' : 'classic';
  const sel = $('#launchMode');
  if(sel) sel.value = mode;
  if(window.MenuLiquidGlassBoot) MenuLiquidGlassBoot.applyMode();
  return mode;
}
$('#launchMode').onchange = ()=>{
  appCfg.launchMode = $('#launchMode').value === 'liquidGlass' ? 'liquidGlass' : 'classic';
  saveCfg();
  applyLaunchMode();
  toast(appCfg.launchMode === 'liquidGlass' ? '已开启液态玻璃启动模式' : '已切换为经典启动模式');
};
$('#launchModePreview').onclick = ()=>{
  if(window.MenuLiquidGlassBoot && MenuLiquidGlassBoot.preview()){
    toast('正在预览启动画面');
  }else{
    toast('启动预览暂不可用');
  }
};
applyLaunchMode();

function applyPerfMode(){
  const mode = appCfg.perfMode || 'auto';
  const low = mode === 'low' || (mode === 'auto' && isLowEndDevice());
  document.documentElement.setAttribute('data-perf', low ? 'low' : 'high');
  const sel = $('#perfMode');
  if(sel) sel.value = mode;
  const info = $('#perfInfo');
  if(info) info.textContent = low ? '当前：流畅优先（已关闭毛玻璃/阴影/动画）' : '当前：高质量';
  return low;
}
$('#perfMode').onchange = ()=>{
  appCfg.perfMode = $('#perfMode').value || 'auto';
  saveCfg();
  applyPerfMode();
  toast('已切换性能模式');
};
function applyBg(){
  const bg = appCfg.bg || { image:'', opacity:0.25, blur:18 };
  const layer = $('#bgLayer');
  const opacityVal = $('#opacityVal');
  const blurVal = $('#blurVal');
  const preview = $('#bgPreview');
  if(!layer || !opacityVal || !blurVal || !preview) return;
  if(bg.image){
    layer.style.backgroundImage = `url("${bg.image}")`;
    layer.style.opacity = bg.opacity;
    preview.style.backgroundImage = `url("${bg.image}")`;
    preview.textContent = '';
  }else{
    layer.style.backgroundImage = '';
    layer.style.opacity = 0;
    preview.style.backgroundImage = '';
    preview.textContent = '尚未设置背景图';
    preview.style.color = 'var(--faint)';
  }
  document.documentElement.style.setProperty('--bg-opacity', bg.opacity);
  document.documentElement.style.setProperty('--bg-blur', bg.blur + 'px');

  opacityVal.textContent = Math.round(bg.opacity * 100) + '%';
  blurVal.textContent = bg.blur + 'px';
  $('#opacitySlider').value = Math.round(bg.opacity * 100);
  $('#blurSlider').value = bg.blur;
}

/* 顶部选项卡：收起 / 展开 / 长按拖动排序 */
function navButtonList(){
  return Array.from(document.querySelectorAll('.seg button[data-view]'));
}
function applyNavOrder(){
  const nav = document.querySelector('.seg');
  if(!nav) return;
  const buttons = navButtonList();
  const known = new Set(buttons.map(b=>b.dataset.view));
  const saved = Array.isArray(appCfg.navOrder) ? appCfg.navOrder : [];
  const order = saved.filter(id=>known.has(id));
  buttons.forEach(b=>{ if(!order.includes(b.dataset.view)) order.push(b.dataset.view); });
  order.forEach(id=>{
    const btn = buttons.find(b=>b.dataset.view===id);
    if(btn) nav.appendChild(btn);
  });
  nav.querySelectorAll('.seg-action').forEach(a=>{ try{ a.remove(); }catch(e){ /* ignore */ } });
}
function applyNavCollapsed(){
  const nav = document.querySelector('.seg');
  const toggle = $('#navToggle');
  if(!nav) return;
  const railOn = document.body.classList.contains('layout-rail');
  nav.classList.toggle('nav-collapsed', !!appCfg.navCollapsed && !railOn);
  if(toggle){
    toggle.textContent = (appCfg.navCollapsed && !railOn) ? '☰' : '▴';
    toggle.title = appCfg.navCollapsed ? '展开选项卡' : '收起选项卡';
    toggle.setAttribute('aria-label', toggle.title);
  }
}
function applyNavPinned(){
  const nav = document.querySelector('.seg');
  const pin = $('#navPin');
  if(!nav) return;
  nav.classList.toggle('pinned', !!appCfg.navPinned);
  if(pin){
    pin.classList.toggle('on', !!appCfg.navPinned);
    pin.title = appCfg.navPinned ? '取消固定选项卡' : '固定选项卡';
    pin.setAttribute('aria-label', pin.title);
  }
}
$('#navToggle').onclick = ()=>{
  appCfg.navCollapsed = !appCfg.navCollapsed;
  saveCfg();
  applyNavCollapsed();
};
$('#navPin').onclick = ()=>{
  appCfg.navPinned = !appCfg.navPinned;
  saveCfg();
  applyNavPinned();
};

/* 导航布局：自动 / 顶部选项卡 / 侧边栏（平板与电脑） */
const RAIL_QUERY = window.matchMedia ? window.matchMedia('(min-width:800px)') : null;
function railWanted(){
  const mode = appCfg.layoutMode || 'auto';
  if(mode === 'rail') return true;
  if(mode === 'tabs') return false;
  return !!(RAIL_QUERY && RAIL_QUERY.matches);
}
function syncLayoutChoice(){
  const rail = document.body.classList.contains('layout-rail');
  const mode = appCfg.layoutMode || 'auto';
  $$('#layoutChoice .chip').forEach(b=>{
    b.classList.toggle('on', b.dataset.layout === mode);
    b.setAttribute('aria-pressed', b.dataset.layout === mode ? 'true' : 'false');
  });
  const mini = $('#railMiniCfg');
  if(mini) mini.checked = !!appCfg.railMini;
  const t = $('#layoutToggle');
  if(t){
    t.textContent = '☰';
    t.title = rail ? '切换到顶部选项卡' : '切换到侧边栏布局';
    t.setAttribute('aria-label', t.title);
    t.classList.toggle('rail-on', rail);
  }
  const c = $('#railCollapse');
  if(c){
    c.textContent = appCfg.railMini ? '»' : '«';
    c.title = appCfg.railMini ? '展开侧边栏文字' : '收起侧边栏文字';
    c.setAttribute('aria-label', c.title);
  }
}
function applyLayoutMode(){
  const rail = railWanted();
  document.body.classList.toggle('layout-rail', rail);
  document.body.classList.toggle('rail-mini', rail && !!appCfg.railMini);
  syncLayoutChoice();
  applyNavCollapsed();
  const hint = $('#navHint');
  if(hint) hint.hidden = rail || hint.hidden;
}
$('#layoutToggle').onclick = ()=>{
  const rail = document.body.classList.contains('layout-rail');
  appCfg.layoutMode = rail ? 'tabs' : 'rail';
  if(!rail) appCfg.navCollapsed = false;
  saveCfg();
  applyLayoutMode();
  toast(rail ? '已切回顶部选项卡' : '已切到侧边栏布局');
};
$('#railCollapse').onclick = ()=>{
  appCfg.railMini = !appCfg.railMini;
  saveCfg();
  applyLayoutMode();
};
$$('#layoutChoice .chip').forEach(b=>{
  b.onclick = ()=>{
    appCfg.layoutMode = b.dataset.layout || 'auto';
    if(appCfg.layoutMode === 'rail') appCfg.navCollapsed = false;
    saveCfg();
    applyLayoutMode();
  };
});
(function(){
  const mini = $('#railMiniCfg');
  if(mini) mini.onchange = ()=>{ appCfg.railMini = !!mini.checked; saveCfg(); applyLayoutMode(); };
})();
(function watchRail(){
  if(!RAIL_QUERY) return;
  const onChange = ()=>{ if((appCfg.layoutMode||'auto') === 'auto') applyLayoutMode(); };
  if(RAIL_QUERY.addEventListener) RAIL_QUERY.addEventListener('change', onChange);
  else if(RAIL_QUERY.addListener) RAIL_QUERY.addListener(onChange);
})();

(function initNavDrag(){
  const nav = document.querySelector('.seg');
  if(!nav) return;
  let pressTimer = null;
  let pressEl = null;
  let startX = 0, startY = 0;
  let active = false;
  let dragEl = null;
  let ghost = null;
  let suppressClick = false;

  function cleanup(){
    if(pressTimer){ clearTimeout(pressTimer); pressTimer = null; }
    document.removeEventListener('pointermove', onMove, true);
    document.removeEventListener('pointerup', onUp, true);
    document.removeEventListener('pointercancel', onCancel, true);
    if(ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
    ghost = null;
    if(dragEl) dragEl.classList.remove('dragging');
    dragEl = null;
    nav.classList.remove('dragging-nav');
    active = false;
    pressEl = null;
  }

  function positionGhost(x, y){
    if(!ghost) return;
    ghost.style.left = (x - 24) + 'px';
    ghost.style.top = (y - 18) + 'px';
  }

  function beginDrag(btn, x, y){
    if(!btn || !nav.contains(btn)) return;
    active = true;
    dragEl = btn;
    nav.classList.add('dragging-nav');
    btn.classList.add('dragging');
    const rect = btn.getBoundingClientRect();
    ghost = btn.cloneNode(true);
    ghost.className = 'nav-ghost';
    ghost.style.width = rect.width + 'px';
    ghost.style.height = rect.height + 'px';
    document.body.appendChild(ghost);
    positionGhost(x, y);
    if(navigator.vibrate) { try { navigator.vibrate(12); } catch(e){ /* ignore */ } }
  }

  function onMove(e){
    if(!pressEl && !active) return;
    if(!active){
      if(Math.abs(e.clientX - startX) > 8 || Math.abs(e.clientY - startY) > 8){
        if(pressTimer){ clearTimeout(pressTimer); pressTimer = null; }
      }
      return;
    }
    if(e.cancelable) e.preventDefault();
    positionGhost(e.clientX, e.clientY);
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const target = hit && hit.closest ? hit.closest('.seg button[data-view]') : null;
    if(target && target !== dragEl && nav.contains(target)){
      const r = target.getBoundingClientRect();
      nav.insertBefore(dragEl, e.clientX < r.left + r.width / 2 ? target : target.nextSibling);
    }
  }

  function onUp(){
    if(active){
      appCfg.navOrder = navButtonList().map(b=>b.dataset.view);
      saveCfg();
      suppressClick = true;
      setTimeout(()=>{ suppressClick = false; }, 400);
      cleanup();
    }else{
      cleanup();
    }
  }

  function onCancel(){ cleanup(); }

  nav.addEventListener('pointerdown', e=>{
    if(e.button !== undefined && e.button !== 0) return;
    if(nav.classList.contains('nav-collapsed')) return;
    const btn = e.target && e.target.closest ? e.target.closest('button[data-view]') : null;
    if(!btn) return;
    cleanup();
    pressEl = btn;
    startX = e.clientX;
    startY = e.clientY;
    pressTimer = setTimeout(()=>{
      if(pressEl === btn) beginDrag(btn, startX, startY);
    }, 470);
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerup', onUp, true);
    document.addEventListener('pointercancel', onCancel, true);
  });

  nav.addEventListener('click', e=>{
    if(suppressClick){
      e.preventDefault();
      e.stopPropagation();
      suppressClick = false;
    }
  }, true);
})();

/* 无拖动的替代操作：Alt+左右方向键移动当前选项卡 */
document.addEventListener('keydown', e=>{
  if(!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  const active = document.querySelector('.seg button.on');
  if(!active) return;
  const parent = active.parentNode;
  if(e.key === 'ArrowLeft' && active.previousElementSibling){
    parent.insertBefore(active, active.previousElementSibling);
  }else if(e.key === 'ArrowRight' && active.nextElementSibling){
    parent.insertBefore(active.nextElementSibling, active);
  }else{
    return;
  }
  appCfg.navOrder = navButtonList().map(b=>b.dataset.view);
  saveCfg();
  toast('已移动选项卡');
  e.preventDefault();
});

(function initBackTop(){
  const btn = $('#backTop');
  if(!btn) return;
  let queued = false;
  function update(){
    queued = false;
    btn.classList.toggle('show', window.scrollY > 360);
  }
  window.addEventListener('scroll', ()=>{
    if(!queued){ queued = true; requestAnimationFrame(update); }
  }, { passive:true });
  btn.onclick = ()=>window.scrollTo({ top:0, behavior:'smooth' });
  update();
})();

