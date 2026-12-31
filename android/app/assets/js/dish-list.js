/* v3.155 菜品列表 / 筛选 / 卡片 / 详情域（从 dish-crud.js 拆出） */
/* v3.155 菜品 CRUD / 表单 / 渲染域（从 app-core.js 拆出，随 app-core 之后加载） */
/* =========================================================
   菜品库
   ========================================================= */
const savedDishFilters = (appCfg && appCfg.dishFilters && typeof appCfg.dishFilters === 'object') ? appCfg.dishFilters : {};
let filterCat = typeof savedDishFilters.cat === 'string' ? savedDishFilters.cat : '';
let filterFavOnly = !!savedDishFilters.favOnly;
let filterFamilySafe = !!savedDishFilters.familySafe;
let filterDietOnly = !!savedDishFilters.dietOnly;
let filterIngredient = typeof savedDishFilters.ingredient === 'string' ? savedDishFilters.ingredient : '';
function saveDishFilters(){
  appCfg.dishFilters = {
    cat: filterCat || '', favOnly: !!filterFavOnly, familySafe: !!filterFamilySafe, dietOnly: !!filterDietOnly,
    time: ($('#filterTime') && $('#filterTime').value) || '',
    difficulty: ($('#filterDifficulty') && $('#filterDifficulty').value) || '',
    rating: ($('#filterRating') && $('#filterRating').value) || '',
    ingredient: filterIngredient || ''
  };
  try{ saveCfg(); }catch(_e){ reportMenuError('dish-crud', _e); }
}

function renderFilterChips(){
  const el=$('#catChips');
  const cats=['', ...state.cats];
  el.innerHTML = cats.map(c=>{
    const on = filterCat===c ? 'on' : '';
    return `<button class="chip ${on}" data-cat="${esc(c)}">${c?esc(c):'全部'}</button>`;
  }).join('');
  $$('.chip', el).forEach(b=>{
    b.onclick=()=>{ filterCat=b.dataset.cat; dishRenderLimit=40; saveDishFilters(); renderFilterChips(); renderDishes(); };
  });
  const favChip = $('#favChip');
  if(favChip) favChip.classList.toggle('on', filterFavOnly);
  const familyChip = $('#familyChip');
  if(familyChip) familyChip.classList.toggle('on', filterFamilySafe);
  const dietChip = $('#dietChip');
  if(dietChip) dietChip.classList.toggle('on', filterDietOnly);
}
function hasVideo(d){ return !!(d.video && (d.video.data || d.video.url)); }

let dishRenderLimit = 40;
const SEARCH_ALIASES = Object.assign({}, window.MenuSearch ? window.MenuSearch.DEFAULT_ALIASES : {
  '土豆':['马铃薯','洋芋'], '马铃薯':['土豆','洋芋'], '番茄':['西红柿'], '西红柿':['番茄'], '香菜':['芫荽'], '芫荽':['香菜'], '鸡蛋':['蛋'], '辣椒':['辣']
}, appCfg.searchAliases && typeof appCfg.searchAliases === 'object' ? appCfg.searchAliases : {});
function searchTerms(kw){
  if(window.MenuSearch) return window.MenuSearch.expandTerms(kw, SEARCH_ALIASES);
  const out = new Set([kw]);
  Object.keys(SEARCH_ALIASES).forEach(k=>{ if(kw.includes(k)) (SEARCH_ALIASES[k] || []).forEach(a=>out.add(a)); });
  return Array.from(out);
}
function saveRecentDishSearch(kw){
  try{
    const q = String(kw || '').trim();
    if(!q) return;
    const merged = window.MenuSearch ? window.MenuSearch.mergeRecent(state.searchRecent, q, 8) : [q];
    state.searchRecent = merged;
    save('search');
  }catch(_e){ reportMenuError('dish-crud', _e); }
}
function renderSearchRecent(){
  const box = $('#searchRecentChips');
  if(!box) return;
  const list = Array.isArray(state.searchRecent) ? state.searchRecent : [];
  if(!list.length){ box.innerHTML = ''; return; }
  box.innerHTML = '<span class="hint" style="align-self:center">最近搜索：</span>' + list.map(q=>`<button class="chip" type="button" data-recent-search="${esc(q)}">${esc(q)}</button>`).join('');
  $$('[data-recent-search]', box).forEach(btn=>{
    btn.onclick = ()=>{ const inp = $('#search'); if(inp){ inp.value = btn.dataset.recentSearch || ''; dishRenderLimit = 40; renderDishes(); } };
  });
}

function dishCardHtml(d){
  return `<div class="dish" data-id="${esc(d.id)}">
        <div class="cover">
          ${ d.images && d.images[0]
              ? `<img src="${esc(d.images[0])}" alt="" loading="lazy" decoding="async">`
              : '<span>🍽</span>' }
          ${ hasVideo(d) ? '<span class="vbadge">▶ 视频</span>' : '' }
          ${ d.favorite ? '<span class="fav-badge">★</span>' : '' }
        </div>
        <h4>${esc(d.name)}</h4>
        ${dishDietHits(d).length ? `<span class="diet-warn">⚠ ${esc(dishDietHits(d).join('、'))}</span>` : ''}
        <p>
          <span>${esc(d.cat || '未分类')}</span>
          ${ d.rating ? `<span class="stars">${'★'.repeat(d.rating)}</span>` : '' }
          ${ d.cookMinutes ? `<span>${d.cookMinutes} 分钟</span>` : '' }
          <span>${d.difficulty==='medium'?'中等':d.difficulty==='hard'?'较难':'简单'}</span>
        </p>
      </div>`;
}
function dishFilterRenderKey(){
  return JSON.stringify([
    $('#search').value.trim().toLowerCase(),
    Number($('#filterTime')?.value) || 0, $('#filterDifficulty')?.value || '', Number($('#filterRating')?.value) || 0,
    (($('#filterIngredient') && $('#filterIngredient').value) || filterIngredient || '').trim().toLowerCase(),
    filterCat, filterFavOnly, filterFamilySafe, filterDietOnly
  ]);
}
function bindDishMoreObserver(grid){
  try{
    if(window.__dishMoreObserver) window.__dishMoreObserver.disconnect();
    const moreBtn = $('#dishMore');
    if(moreBtn && 'IntersectionObserver' in window){
      window.__dishMoreObserver = new IntersectionObserver(entries=>{
        if(entries.some(x=>x.isIntersecting) && typeof grid.__dishLoadMore === 'function') grid.__dishLoadMore();
      }, { rootMargin:'240px' });
      window.__dishMoreObserver.observe(moreBtn);
    }
  }catch(e){ /* ignore */ }
}
function renderDishes(){
  try{
    const kw = $('#search').value.trim().toLowerCase();
    const maxTime = Number($('#filterTime')?.value) || 0;
    const wantDiff = $('#filterDifficulty')?.value || '';
    const minRating = Number($('#filterRating')?.value) || 0;
    const ingKw = (($('#filterIngredient') && $('#filterIngredient').value) || filterIngredient || '').trim().toLowerCase();
    const terms = kw ? searchTerms(kw) : null;
    renderSearchRecent();
    const matches = state.dishes.filter(d=>{
      if(filterCat && d.cat!==filterCat) return false;
      if(filterFavOnly && !d.favorite) return false;
      if(filterFamilySafe && familyHits(d).length) return false;
      if(filterDietOnly && !dishDietHits(d).length && !familyHits(d).length) return false;
      if(maxTime && (!d.cookMinutes || d.cookMinutes > maxTime)) return false;
      if(wantDiff && (d.difficulty || 'easy') !== wantDiff) return false;
      if(minRating && (d.rating || 0) < minRating) return false;
      if(ingKw){
        const ingText = (d.ingredients || []).map(ing=>ing && ing.name || '').join(' ');
        const okIng = window.MenuSearch ? window.MenuSearch.matchText(ingText, ingKw, SEARCH_ALIASES) : ingText.toLowerCase().includes(ingKw);
        if(!okIng) return false;
      }
      if(!terms) return true;
      const searchText = [(d.name||''), (d.cat||''), d.bookName||'', (d.tags||[]).join(' '), (d.ingredients||[]).map(ing=>ing && ing.name || '').join(' ')].join(' ');
      if(window.MenuSearch) return window.MenuSearch.matchText(searchText, kw, SEARCH_ALIASES);
      return terms.some(term=>searchText.toLowerCase().includes(term));
    });
    const list = matches.slice(0, dishRenderLimit);
    const grid=$('#dishGrid');
    if(!matches.length){
      let msg = '还没有菜品，点右上角 ＋ 添加';
      if(state.dishes.length){
        msg = filterFavOnly ? '还没有收藏菜品' : '没有匹配的菜品';
      }
      grid.innerHTML = `<div class="empty">${msg}</div>`;
      return;
    }
    const filterKey = dishFilterRenderKey();
    window.__lastDishMatches = matches;
    window.__lastDishFilterKey = filterKey;
    window.__lastDishRendered = list.length;
    grid.dataset.filterKey = filterKey;
    grid.innerHTML = list.map(dishCardHtml).join('') + (matches.length > dishRenderLimit
        ? `<button class="btn block load-more" id="dishMore" type="button">加载更多（${matches.length - dishRenderLimit}）</button>`
        : '');
    /* v3.162 窗口化增量追加：加载更多只插入新增的 40 条，不重建已渲染节点，避免 1000+ 菜品时重复 DOM 解析 */
    grid.__dishLoadMore = ()=>{
      const cached = window.__lastDishMatches;
      if(!Array.isArray(cached) || grid.dataset.filterKey !== window.__lastDishFilterKey || window.__lastDishRendered >= cached.length){ renderDishes(); return; }
      const start = window.__lastDishRendered;
      const nextLimit = Math.min(cached.length, dishRenderLimit + 40);
      const slice = cached.slice(start, nextLimit);
      dishRenderLimit = nextLimit;
      window.__lastDishRendered = nextLimit;
      const oldMore = $('#dishMore');
      if(oldMore) oldMore.remove();
      grid.insertAdjacentHTML('beforeend', slice.map(dishCardHtml).join('') + (cached.length > nextLimit
        ? `<button class="btn block load-more" id="dishMore" type="button">加载更多（${cached.length - nextLimit}）</button>`
        : ''));
      bindDishMoreObserver(grid);
    };
    bindDishMoreObserver(grid);
    if(!grid.__dishClickBound){
      grid.__dishClickBound = true;
      grid.onclick = e=>{
        const more = e.target.closest('#dishMore');
        if(more){
          if(typeof grid.__dishLoadMore === 'function') grid.__dishLoadMore(); else { dishRenderLimit += 40; renderDishes(); }
          return;
        }
        const el = e.target.closest('.dish');
        if(!el) return;
        currentAction = '点击菜品: ' + (el.querySelector('h4')?.textContent || '');
        openDetail(el.dataset.id);
      };
    }
  }catch(e){
    log.error('渲染菜品库失败: ' + (e.message||e));
    $('#dishGrid').innerHTML = '<div class="empty">加载失败，请查看日志</div>';
  }
}
$('#search').addEventListener('input', debounce(()=>{ dishRenderLimit = 40; renderDishes(); }, 150));
$('#search').addEventListener('change', ()=>{ if($('#search').value.trim()) saveRecentDishSearch($('#search').value); });
$('#search').addEventListener('keydown', e=>{ if(e.key === 'Enter'){ saveRecentDishSearch($('#search').value); dishRenderLimit = 40; renderDishes(); } });
$('#filterTime').onchange = ()=>{ dishRenderLimit = 40; saveDishFilters(); renderDishes(); };
$('#filterDifficulty').onchange = ()=>{ dishRenderLimit = 40; saveDishFilters(); renderDishes(); };
$('#filterRating').onchange = ()=>{ dishRenderLimit = 40; saveDishFilters(); renderDishes(); };
$('#filterIngredient') && $('#filterIngredient').addEventListener('input', debounce(()=>{ filterIngredient = ($('#filterIngredient').value || '').trim(); dishRenderLimit = 40; saveDishFilters(); renderDishes(); }, 150));
$('#dietChip') && ($('#dietChip').onclick = ()=>{ filterDietOnly = !filterDietOnly; dishRenderLimit = 40; saveDishFilters(); renderFilterChips(); renderDishes(); });
(function initDishFilterControls(){
  try{
    const f = appCfg.dishFilters || {};
    if($('#filterTime')) $('#filterTime').value = f.time || '';
    if($('#filterDifficulty')) $('#filterDifficulty').value = f.difficulty || '';
    if($('#filterRating')) $('#filterRating').value = f.rating || '';
    if($('#filterIngredient')) $('#filterIngredient').value = f.ingredient || '';
  }catch(_e){ reportMenuError('dish-crud', _e); }
})();
$('#addBtn').onclick = ()=>openForm(null);
$('#dishDraftsBtn') && ($('#dishDraftsBtn').onclick = ()=>{ if(window.MenuDrafts) MenuDrafts.openLibrary('dish'); });
$('#favChip').onclick = ()=>{
  filterFavOnly = !filterFavOnly;
  dishRenderLimit = 40;
  saveDishFilters();
  renderFilterChips();
  renderDishes();
};
$('#familyChip') && ($('#familyChip').onclick = ()=>{
  filterFamilySafe = !filterFamilySafe;
  dishRenderLimit = 40;
  saveDishFilters();
  renderFilterChips();
  renderDishes();
});

/* =========================================================
   菜品详情
   ========================================================= */
function openDetail(id){
  const d = state.dishes.find(x=>x.id===id);
  if(!d){ toast('菜品不存在'); return; }
  const url = /^https?:\/\//i.test(d.url||'') ? d.url : '';
  const videoSrc = hasVideo(d) ? (d.video.url || d.video.data) : '';
  const dietHits = dishDietHits(d);
  const baseServings = Math.max(1, Number(d.servings) || 2);
  let targetServings = Math.max(1, Number(d.defaultServings) || baseServings);
  const detailIngHtml = ()=>{
    if(!(d.ingredients||[]).length) return '';
    const factor = targetServings / baseServings;
    return `<div style="margin-bottom:14px">
      <span class="lbl">食材</span>
      <div class="tags" id="dIngTags">
        ${d.ingredients.map(i=>`<span class="tag">${esc(i.name)}${i.amount?' · '+esc(normalizeAmount(i.amount, factor)):''}</span>`).join('')}
      </div>
    </div>`;
  };
  const metaHtml = `<div class="detail-servings">
    <span>份量</span>
    <button class="btn sm" id="dServingMinus" type="button">−</button>
    <b id="dServingText">${targetServings} 人份</b>
    <button class="btn sm" id="dServingPlus" type="button">+</button>
    <span class="sp"></span>
    <span class="hint">${d.cookMinutes ? '约 ' + d.cookMinutes + ' 分钟' : ''}${d.difficulty ? ' · ' + (d.difficulty==='easy'?'简单':d.difficulty==='medium'?'中等':'较难') : ''}</span>
  </div>`;
  const videoHtml = videoSrc ? `
    <div class="video-box">
      <video controls playsinline preload="metadata" src="${esc(videoSrc)}"></video>
    </div>
  ` : '';
  // v3.128: 做法步骤逐步展示；每步优先显示自己的配图，未单独配图时回退到原图文教程图
  const cookSteps = parseCookSteps(d);
  const hasRecipeContent = !!(String(d.steps||'').trim()) || (Array.isArray(d.images) && d.images.length > 1) || (Array.isArray(d.stepImages) && d.stepImages.some(Boolean));
  const usedStepImgs = new Set(cookSteps.map(s=>s.image).filter(Boolean));
  const extraTutorial = (Array.isArray(d.images) ? d.images.slice(1) : []).filter(u=>!usedStepImgs.has(u));
  const recipeHtml = hasRecipeContent ? `
    <span class="lbl" style="margin-top:8px">做法步骤<span class="hint">每步配图可点击查看原图</span></span>
    <div class="recipe-steps" id="detailRecipeSteps">
      ${cookSteps.map((s,i)=>`<div class="recipe-step" data-recipe-step="${i}">
        <span class="recipe-step-no">${i+1}</span>
        <div class="recipe-step-body">
          <div class="recipe-step-text">${esc(s.text)}</div>
          ${s.image ? `<div class="recipe-step-img"><a href="${esc(s.image)}" target="_blank" rel="noopener"><img src="${esc(s.image)}" alt="步骤 ${i+1} 配图" loading="lazy" decoding="async"></a></div>` : ''}
        </div>
      </div>`).join('')}
    </div>` : '';
  openModal(`
    ${d.images && d.images.length ? `<div class="detail-cover"><img src="${esc(d.images[0])}"></div>` : ''}
    <h3 style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
      ${esc(d.name)}
      ${d.favorite ? '<span style="color:var(--warn);font-size:16px">★</span>' : ''}
    </h3>
    <div class="tags">
      <span class="tag cat">${esc(d.cat||'未分类')}</span>
      ${(d.tags||[]).map(t=>{const p=String(t).split('/'); return `<span class="tag" title="${esc(p[0]||'标签')}">${p.length>1?`<small style="opacity:.7">${esc(p[0])}/</small>`:''}${esc(p.length>1?p.slice(1).join('/'):t)}</span>`}).join('')}
      <span class="tag">${d.servings||2} 人份</span>
    </div>
    ${dietHits.length ? `<p class="diet-warn" style="font-size:12px;margin:8px 0">⚠ 含你设置的忌口/过敏原：${esc(dietHits.join('、'))}</p>` : ''}
    ${familyHits(d).length ? `<p class="diet-warn" style="font-size:12px;margin:8px 0">⚠ ${familyHits(d).map(x=>esc(x.profile.name)+'：'+esc(x.hits.join('、'))).join('；')}</p>` : ''}
    ${d.cookCount ? `<p class="hint" style="margin:0 0 10px">做过 ${d.cookCount} 次${d.lastCookedAt ? ' · 最近 ' + esc(String(d.lastCookedAt).slice(0,10)) : ''}</p>` : ''}
    ${metaHtml}
    ${detailIngHtml()}
    ${videoHtml}
    ${extraTutorial.length
      ? `<span class="lbl" style="margin-top:8px">更多图文教程</span><div class="thumbs">${extraTutorial.map(u=>`<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" loading="lazy" decoding="async"></a>`).join('')}</div>`
      : ''}
    ${url ? `<a class="link" href="${esc(url)}" target="_blank" rel="noopener">打开教程链接 ↗</a>` : ''}
    ${recipeHtml}
    ${!url && !hasRecipeContent && !(d.images&&d.images.length) && !hasVideo(d)
      ? '<p class="empty" style="margin-bottom:6px">这道菜还没有教程内容</p>' : ''}
    <div class="actions" style="flex-wrap:wrap">
      <button class="btn primary" id="dCook">开始做饭</button>
      <button class="btn" id="dFav">${d.favorite ? '取消收藏' : '收藏'}</button>
      <button class="btn" id="dEdit">编辑</button>
      <button class="btn danger" id="dDel">删除</button>
    </div>
  `);
  $('#dCook').onclick = ()=>openCookMode(id);
  const updateDetailServings = ()=>{
    targetServings = Math.max(1, Math.min(20, targetServings));
    d.defaultServings = targetServings;
    save('dishes');
    const text = $('#dServingText');
    if(text) text.textContent = targetServings + ' 人份';
    const tags = $('#dIngTags');
    if(tags){
      const factor = targetServings / baseServings;
      tags.innerHTML = d.ingredients.map(i=>`<span class="tag">${esc(i.name)}${i.amount?' · '+esc(normalizeAmount(i.amount, factor)):''}</span>`).join('');
    }
  };
  $('#dServingMinus').onclick = ()=>{ targetServings--; updateDetailServings(); };
  $('#dServingPlus').onclick = ()=>{ targetServings++; updateDetailServings(); };
  $('#dFav').onclick = ()=>{
    d.favorite = !d.favorite;
    save('dishes'); closeModal(); renderDishes();
    toast(d.favorite ? '已收藏' : '已取消收藏');
    log.info((d.favorite?'收藏':'取消收藏') + '菜品: ' + d.name);
  };
  $('#dEdit').onclick = ()=>openForm(id);
  $('#dDel').onclick = async ()=>{
    let usageExtra = '';
    try{ if(window.MenuMediaExtras && MenuMediaExtras.remainingAfterDish){ const labels = MenuMediaExtras.remainingAfterDish(d); usageExtra = '；' + MenuMediaExtras.remainingText(labels); } }catch(_){ reportMenuError('dish-crud', _); }
    const ok = await confirmDanger('删除菜品', `确定删除「${d.name}」？菜品及其图片/视频会移入回收站，可在媒体中心恢复${usageExtra}。`, '删除');
    if(!ok) return;
    const remainingDishes = state.dishes.filter(x=>x.id!==id);
    if(window.MenuMediaExtras && MenuMediaExtras.trashDish){ try{ MenuMediaExtras.trashDish(d, remainingDishes); }catch(_){ cleanupDishMedia(d, remainingDishes); } }
    else cleanupDishMedia(d, remainingDishes);
    state.dishes = remainingDishes;
    Object.values(state.plans).forEach(p=>{
      ['breakfast','lunch','dinner'].forEach(k=>{
        if(p[k]) p[k] = p[k].filter(x=>x!==id);
      });
    });
    save('dishes'); closeModal(); renderFilterChips(); renderDishes(); renderMeals();
    toast('已永久删除');
    log.info('删除菜品: ' + d.name);
  };
}

