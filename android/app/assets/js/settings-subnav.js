/* v3.159 设置子标签：为设置各主标签页的每个卡片/项目生成锚点条，快速滚动定位。 */
(function(){
  'use strict';
  const TABS = ['general', 'appearance', 'data', 'api', 'about'];
  const activeTarget = {};
  let built = false;

  function paneFor(tab){
    if(tab === 'general') return document.querySelector('#settingsGeneralPane');
    if(tab === 'appearance') return document.querySelector('#settingsAppearanceHost');
    if(tab === 'data') return document.querySelector('#settingsDataHost');
    if(tab === 'api') return document.querySelector('#settingsApiPane');
    if(tab === 'about') return document.querySelector('#settingsAboutPane');
    return null;
  }
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, c=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])); }
  function itemsFor(tab, pane){
    const out = [];
    if(tab === 'general'){
      const lang = pane.querySelector('label');
      const git = pane.querySelector('.settings-github');
      if(lang) out.push({ el:lang, title:'界面语言' });
      if(git) out.push({ el:git, title:'GitHub 项目' });
      return out;
    }
    const cards = Array.from(pane.querySelectorAll('.card')).filter(c=>!c.parentElement || !c.parentElement.closest('.card'));
    cards.forEach((card, i)=>{
      const h = card.querySelector('h4');
      const title = h ? String(h.textContent || '').trim() : '';
      if(title) out.push({ el:card, title });
      else if(card.id) out.push({ el:card, title:card.id });
    });
    return out;
  }
  function scrollToItem(tab, nav, target){
    const body = target.closest('.settings-body');
    nav.querySelectorAll('.settings-subnav-chip').forEach(b=>b.classList.toggle('on', b.dataset.subnavTarget === target.id));
    activeTarget[tab] = target.id;
    if(body){
      const top = Math.max(0, target.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - nav.offsetHeight - 10);
      const behavior = Math.abs(top - body.scrollTop) > 1500 ? 'auto' : 'smooth';
      try{ body.scrollTo({ top, behavior }); }
      catch(_){ body.scrollTop = top; }
    }else{
      try{ target.scrollIntoView({ behavior:'smooth', block:'start' }); }catch(_){ target.scrollIntoView(); }
    }
  }
  function buildTab(tab){
    const pane = paneFor(tab);
    if(!pane) return;
    pane.querySelectorAll('.settings-subnav').forEach(n=>n.remove());
    const items = itemsFor(tab, pane);
    if(items.length < 2) return;
    const container = (tab === 'appearance' || tab === 'data') ? (pane.querySelector('section') || pane) : pane;
    items.forEach((it, idx)=>{
      if(!it.el.id) it.el.id = 'settings-anchor-' + tab + '-' + idx;
      it.el.classList.add('settings-subnav-target');
    });
    const nav = document.createElement('div');
    nav.className = 'settings-subnav';
    nav.dataset.subnavTab = tab;
    nav.setAttribute('role', 'navigation');
    nav.setAttribute('aria-label', '设置');
    nav.innerHTML = items.map(it=>`<button type="button" class="settings-subnav-chip" data-subnav-target="${esc(it.el.id)}">${esc(it.title)}</button>`).join('');
    nav.addEventListener('click', e=>{
      const chip = e.target.closest('[data-subnav-target]');
      if(!chip) return;
      const target = document.getElementById(chip.dataset.subnavTarget);
      if(target) scrollToItem(tab, nav, target);
    });
    if(container === pane) pane.insertBefore(nav, pane.firstChild);
    else container.insertBefore(nav, container.firstChild);
    const saved = activeTarget[tab];
    const active = saved && items.some(it=>it.el.id === saved) ? saved : items[0].el.id;
    activeTarget[tab] = active;
    nav.querySelectorAll('.settings-subnav-chip').forEach(b=>b.classList.toggle('on', b.dataset.subnavTarget === active));
  }
  function build(){ TABS.forEach(buildTab); built = true; }
  function activate(tab){
    if(!TABS.includes(tab)) return;
    if(!built) build();
    const pane = paneFor(tab);
    if(pane && !pane.querySelector('.settings-subnav')) buildTab(tab);
  }
  window.MenuSettingsSubnav = { build, activate };
})();
