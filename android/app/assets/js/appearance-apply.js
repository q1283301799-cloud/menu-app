/* v3.180 拆分自 app-core.js：配置应用（主题/背景/动画） */
/* =========================================================
   配置应用（主题 / 背景 / 动画）
   ========================================================= */
function applyTheme(theme){
  document.documentElement.setAttribute('data-theme', theme);
  const toggle = $('#themeToggle');
  if(toggle) toggle.textContent = theme === 'dark' ? '☀️' : '🌙';
  const appearanceBtn = $('#appearanceTheme');
  if(appearanceBtn) appearanceBtn.textContent = theme === 'dark' ? '切换到浅色模式' : '切换到深色模式';
}
function applyAnim(){
  if(!appCfg.anim){
    document.documentElement.style.setProperty('--anim-duration','0s');
  }else{
    document.documentElement.style.removeProperty('--anim-duration');
  }
}
applyTheme(appCfg.theme || 'light');
applyAnim();
$('#themeToggle').onclick = ()=>{
  appCfg.theme = appCfg.theme === 'dark' ? 'light' : 'dark';
  saveCfg();
  applyTheme(appCfg.theme);
};
$('#appearanceTheme').onclick = ()=>$('#themeToggle').click();

/* 背景操作（使用配置持久化） */
$('#bgUploadBtn').onclick = ()=>$('#bgFile').click();
$('#bgFile').onchange = async e=>{
  const f = e.target.files[0];
  if(!f) return;
  await withLoading('处理背景图...', async ()=>{
    try{
      const data = await withTimeout(compressImage(f, 1200, 0.8), 15000, '图片压缩');
      appCfg.bg.image = data;
      saveCfg();
      applyBg();
      renderImageWall();
      toast('背景已更新');
      log.info('背景图已更新');
    }catch(err){
      log.error('背景图读取失败: ' + (err.message||err));
      toast('背景图读取失败');
    }
  });
  e.target.value = '';
};
$('#bgClearBtn').onclick = ()=>{
  appCfg.bg.image = '';
  saveCfg();
  applyBg();
  renderImageWall();
  toast('已移除背景图');
  log.info('背景图已移除');
};
$('#opacitySlider').oninput = throttle(()=>{
  appCfg.bg.opacity = +$('#opacitySlider').value / 100;
  saveCfg();
  applyBg();
}, 50);
$('#blurSlider').oninput = throttle(()=>{
  appCfg.bg.blur = +$('#blurSlider').value;
  saveCfg();
  applyBg();
}, 50);

let navHistory = [];
let backNavigating = false;
function goView(view){
  const btn=$$('.seg button').find(b=>b.dataset.view===view);
  if(!btn) return false;
  backNavigating = true;
  btn.click();
  backNavigating = false;
  return true;
}
$$('.seg button[data-view]').forEach(btn=>{
  btn.onclick=()=>{
    if(!backNavigating && currentPage && currentPage !== btn.dataset.view){
      navHistory.push(currentPage);
      if(navHistory.length > 20) navHistory.shift();
    }
    if(currentPage === 'tools' && btn.dataset.view !== 'tools'){
      stopCompass();
      stopAltimeter();
      if(toolsDetailId) closeToolPage({ silent:true });
    }
    if(typeof window.closeToolPanel==='function') window.closeToolPanel();
    $$('.view').forEach(v=>{ if(v.id !== 'v-'+btn.dataset.view && typeof window.mmResetViewSubpanel==='function') window.mmResetViewSubpanel(v.id.slice(2)); });
    if(typeof window.mmResetViewSubpanel==='function') window.mmResetViewSubpanel(btn.dataset.view);
    currentPage = btn.dataset.view;
    try{ if(window.MenuErrorReport) MenuErrorReport.addBreadcrumb('page', currentPage, currentPage, ''); }catch(_e){ /* ignore */ }
    $$('.seg button').forEach(b=>b.classList.toggle('on', b===btn));
    $$('.view').forEach(v=>v.classList.toggle('on', v.id==='v-'+btn.dataset.view));
    if(btn.dataset.view==='rand') renderRandChips();
    if(btn.dataset.view==='plan') renderMeals();
    if(btn.dataset.view==='week') renderWeek();
    if(btn.dataset.view==='shop') renderShopping();
    if(btn.dataset.view==='timer'){ if(typeof window.renderTimerList === 'function') window.renderTimerList(); if(typeof window.updateAlarmSoundName === 'function') window.updateAlarmSoundName(); }
    if(btn.dataset.view==='memo'){ updateMemoDirInfo(); renderMemos(); }
    if(btn.dataset.view==='diary' && typeof window.mmRenderDiary==='function') window.mmRenderDiary();
    if(btn.dataset.view==='wall' && typeof window.mmRenderWall==='function') window.mmRenderWall();
    if(btn.dataset.view==='tools'){
      refreshToolInfo();
      initToolsGroups();
      switchToolsTab(appCfg.toolsTab || 'all');
      const __toolDeep = toolsHashId();
      if(__toolDeep && toolsAllCards().some(c=> c.id === __toolDeep)) openToolPage(__toolDeep, { fromHistory:true });
      updateDownloadDirInfo();
      updateMusicDirInfo();
      updateBodyDirInfo();
      /* v3.146 OCR 改为进入工具页才懒加载；加载完成后重新注入卡片并应用当前分组筛选。 */
      if(!window.MenuOcr){
        ensureOcrModuleLoaded().then(mod=>{
          if(!mod) return;
          try{ initToolsGroups(); }catch(_e){ reportMenuError('app-core', _e); }
        });
      }
      /* v3.124：体重卡片含 Canvas，隐藏状态下切到工具页时立刻测量会触发整页强制回流（大 DOM 下 ~60ms）。
         改为先让工具页完成首帧绘制，再在下一帧的空闲任务里画图表。 */
      const paintBodyLater = ()=>{ setTimeout(()=>{ try{ renderBody(); }catch(e){ /* ignore */ } }, 0); };
      if(typeof requestAnimationFrame === 'function') requestAnimationFrame(paintBodyLater); else setTimeout(()=>{ try{ renderBody(); }catch(e){ /* ignore */ } }, 0);
    }
    log.debug('切换到页面: ' + btn.dataset.view);
  };
});

window.onAndroidBack = function(){
  try{
    if(window.__potatoGameOpen && window.closePotatoGame){ window.closePotatoGame(); return true; }
    if($('#modal') && $('#modal').classList.contains('show')){
      const cancel = $('#cdCancel'); if(cancel){ cancel.click(); } else closeModal();
      return true;
    }
    if($('#cookOverlay') && $('#cookOverlay').classList.contains('open')){ closeCookMode(); return true; }
    if($('#bookOverlay') && $('#bookOverlay').classList.contains('open')){ closeBookLibrary(); return true; }
    if($('#settingsOverlay') && $('#settingsOverlay').classList.contains('open')){
      try{
        if(window.MenuSettingsSubnav && MenuSettingsSubnav.current){
          const sub = MenuSettingsSubnav.current();
          if(sub && sub.target && typeof MenuSettingsSubnav.back === 'function'){ MenuSettingsSubnav.back(sub.tab); return true; }
        }
      }catch(e){ log.warn('subnav back failed: ' + (e.message||e)); }
      if(appCfg.settingsTab && appCfg.settingsTab !== 'general'){ switchSettingsTab('general'); return true; }
      closeSettings(); return true;
    }
    if(typeof window.closeToolPanel==='function' && window.closeToolPanel()) return true;
    if(window.memoTagFilter){ window.memoTagFilter = ''; if(typeof renderMemos==='function') renderMemos(); if(typeof window.mmRenderMemoTags==='function') window.mmRenderMemoTags(); return true; }
    if(currentPage === 'tools' && toolsDetailId){ closeToolPage(); return true; }
    if(currentPage === 'tools' && appCfg.toolsTab && appCfg.toolsTab !== 'all'){ switchToolsTab('all'); return true; }
    if(navHistory.length){ goView(navHistory.pop()); return true; }
    if(currentPage && currentPage !== 'lib'){ goView('lib'); return true; }
  }catch(e){ log.warn('返回处理失败: ' + (e.message||e)); }
  return false;
};


