/* v3.167 从 settings-subnav.js 拆出的设置子导航/子页工具条 DOM 构建（无业务状态） */
(function(){
  'use strict';
  function buildNav(opts){
    const tab = opts.tab, items = opts.items || [], routeHash = opts.routeHash, esc = opts.esc, T = opts.T;
    const nav = document.createElement('div');
    nav.className = 'settings-subnav';
    nav.dataset.subnavTab = tab;
    nav.setAttribute('role', 'navigation');
    nav.setAttribute('aria-label', T('设置'));
    nav.innerHTML = items.map(it=>{
      const sum = opts.summaryFor ? opts.summaryFor(tab, it.key) : '';
      const summaryAttr = sum ? ` data-summary="${esc(sum)}"` : '';
      return `<button type="button" class="settings-subnav-chip" data-subnav-target="${esc(it.el.id)}" data-subnav-key="${esc(it.key)}" data-subnav-route="${esc(routeHash(tab, it.key))}"${summaryAttr} aria-label="${esc(it.title)}">${esc(it.title)}</button>`;
    }).join('');
    nav.addEventListener('click', e=>{
      const chip = e.target.closest('[data-subnav-target]');
      if(!chip) return;
      if(typeof opts.onChipClick === 'function') opts.onChipClick(chip);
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
    return nav;
  }
  function buildBar(opts){
    const esc = opts.esc, T = opts.T;
    const bar = document.createElement('div');
    bar.className = 'settings-subpage-bar';
    bar.hidden = true;
    bar.innerHTML = '<button type="button" class="settings-subpage-back"><span aria-hidden="true">←</span> <span>' + esc(T('返回')) + '</span></button>' +
      '<span class="settings-subpage-crumb"><button type="button" class="settings-crumb-link" data-crumb-root>' + esc(T('设置')) + '</button><span class="settings-subpage-sep" aria-hidden="true">/</span><button type="button" class="settings-crumb-link" data-subpage-tab></button><span class="settings-subpage-sep" aria-hidden="true">/</span><span data-subpage-title tabindex="-1"></span></span>' +
      '<span class="settings-dirty-badge" hidden>' + esc(T('有未保存修改')) + '</span>' +
      '<button type="button" class="settings-subpage-fav" aria-pressed="false">' + esc(T('收藏')) + '</button>' +
      '<button type="button" class="settings-subpage-copy">' + esc(T('复制应用内链接')) + '</button>' +
      '<button type="button" class="settings-subpage-copy-local">' + esc(T('复制本机链接')) + '</button>' +
      '<button type="button" class="settings-subpage-share">' + esc(T('分享')) + '</button>' +
      '<button type="button" class="settings-subpage-qr">' + esc(T('二维码')) + '</button>' +
      '<button type="button" class="settings-subpage-open-local">' + esc(T('在本机打开')) + '</button>';
    const bind = (sel, fn)=>{ const el = bar.querySelector(sel); if(el && typeof fn === 'function') el.addEventListener('click', fn); };
    bind('.settings-subpage-back', opts.onBack);
    bind('[data-crumb-root]', opts.onRoot);
    bind('[data-subpage-tab]', opts.onTab);
    bind('.settings-subpage-fav', opts.onFav);
    bind('.settings-subpage-copy', opts.onCopy);
    bind('.settings-subpage-copy-local', opts.onCopyLocal);
    bind('.settings-subpage-share', opts.onShare);
    bind('.settings-subpage-qr', opts.onQr);
    bind('.settings-subpage-open-local', opts.onOpenLocal);
    return bar;
  }

  function itemTitle(it, T){
    if(!it || !it.el) return '';
    if(it.key === 'language') return '界面语言';
    if(it.key === 'github') return 'GitHub 项目';
    const h = it.el.querySelector('h4');
    const t = h ? String(h.textContent || '').trim() : '';
    if(t) return t;
    return it.def ? T(it.def.title) : (it.el.id || '');
  }
  function itemsFor(tab, pane, REG, T){
    const out = [];
    const nodes = tab === 'general'
      ? Array.from(pane.querySelectorAll('[data-setting-id]'))
      : Array.from(pane.querySelectorAll('.card')).filter(c=>!c.parentElement || !c.parentElement.closest('.card'));
    if(!nodes.length){
      if(tab === 'general'){
        const lang = pane.querySelector('label'); if(lang) nodes.push(lang);
        const git = pane.querySelector('.settings-github'); if(git) nodes.push(git);
      } else {
        Array.from(pane.querySelectorAll('.card')).forEach(c=>nodes.push(c));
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
      out.push({ key, el, def, title:itemTitle({ key, el, def }, T) });
    });
    return out;
  }
  function resolveTarget(tab, target, items, REG){
    if(!target) return '';
    let key = REG ? REG.resolveId(tab, target) : '';
    if(!key){
      const byEl = (items || []).find(it=>it.el.id === target);
      if(byEl) key = byEl.key;
    }
    return key && (items || []).some(it=>it.key === key) ? key : '';
  }
  function focusTitle(bar){
    if(!bar) return;
    const title = bar.querySelector('[data-subpage-title]');
    const backBtn = bar.querySelector('.settings-subpage-back');
    const el = title || backBtn;
    if(el){
      try{ el.focus({ preventScroll:true }); }catch(_e){ try{ el.focus(); }catch(_e2){ /* ignore */ } }
    }
  }
  function restoreChipFocus(nav, targetId){
    if(!nav) return;
    const chips = Array.from(nav.querySelectorAll('.settings-subnav-chip'));
    const chip = chips.find(b=>b.dataset.subnavTarget === (targetId || '')) || chips[0];
    if(chip){ try{ chip.focus({ preventScroll:true }); }catch(_e){ try{ chip.focus(); }catch(_e2){ /* ignore */ } } }
  }
  function announce(text){
    const live = document.getElementById('settingsSubpageLive');
    if(!live) return;
    live.textContent = '';
    setTimeout(()=>{ live.textContent = text || ''; }, 20);
  }
  function syncFavButton(tab, bar, activeSub, search, T){
    if(!bar) return;
    const btn = bar.querySelector('.settings-subpage-fav');
    if(!btn) return;
    const fav = !!(search && search.isFav(tab, activeSub));
    btn.textContent = T(fav ? '已收藏' : '收藏');
    btn.classList.toggle('on', fav);
    btn.setAttribute('aria-pressed', fav ? 'true' : 'false');
  }
  window.MenuSettingsSubnavDom = { buildNav, buildBar, itemTitle, itemsFor, resolveTarget, focusTitle, restoreChipFocus, announce, syncFavButton };
})();