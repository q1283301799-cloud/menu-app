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

let editId = null;
let tempImages = [];
let tempVideo = null;
let originalVideoUrl = '';
let originalStepImages = [];
let currentDishDraftId = null;
let dishExitBusy = false;

function setVideoImportUI(show, text){
  const info = $('#videoImportInfo');
  const cancel = $('#vCancelImport');
  if(info){
    info.style.display = show ? 'block' : 'none';
    if(show && text) info.textContent = text;
  }
  if(cancel) cancel.style.display = show ? 'inline-block' : 'none';
}
window.onNativeVideoImportProgress = function(percent, done, total){
  if(!$('#videoImportInfo')) return;
  const p = Number(percent);
  setVideoImportUI(true, '正在导入：' + (p >= 0 ? p + '%' : fmtSize(Number(done) || 0)) +
    (Number(total) > 0 ? ' · ' + fmtSize(Number(done) || 0) + ' / ' + fmtSize(Number(total)) : ''));
};
window.onNativeVideoImportCancelled = function(){
  setVideoImportUI(false);
  toast('已取消视频导入');
  log.info('用户取消视频导入');
};
window.onNativeVideoImportNotice = function(msg){
  if(msg) toast(msg);
  log.info('视频导入提示: ' + msg);
};
let nativeVideoCompress = null;
window.onNativeVideoPicked = function(name, url, size){
  setVideoImportUI(false);
  if(!$('#vName')){
    if(window.AndroidBridge && AndroidBridge.deleteVideo){ try{ AndroidBridge.deleteVideo(url); }catch(e){ /* ignore */ } }
    return;
  }
  tempVideo = { name: name || '视频', size: Number(size) || 0, url };
  renderVideoBox();
  log.info('视频已存入' + ((window.AndroidBridge && AndroidBridge.isDesktop) ? '电脑: ' : '手机: ') + (name || url));
  if(!(window.MenuMediaLibrary && MenuMediaLibrary.compressVideoFile && window.AndroidBridge && AndroidBridge.importVideoData) || !/^http:\/\/127\.0\.0\.1:\d+\/media\/videos\//.test(String(url))){
    toast((window.AndroidBridge && AndroidBridge.isDesktop) ? '视频已保存到电脑' : '视频已保存到手机');
    return;
  }
  (async()=>{
    try{
      if(Number(size) > 80 * 1024 * 1024){ toast('视频已保存到手机'); return; }
      setVideoImportUI(true, '正在压缩视频到 720P…');
      const resp = await fetch(url);
      if(!resp.ok) throw new Error('读取视频失败');
      const blob = await resp.blob();
      const file = new File([blob], name || 'video.mp4', { type: blob.type || 'video/mp4' });
      const vres = await withTimeout(MenuMediaLibrary.compressVideoFile(file, { timeoutMs: 30000 }), 35000, '视频压缩');
      if(!vres || !vres.compressed || !vres.dataUrl){ setVideoImportUI(false); toast('视频已保存到手机'); return; }
      const outName = String(name || '视频').replace(/\.[a-z0-9]+$/i, '') + (/\.mp4$/i.test(vres.mime || '') ? '.mp4' : '.webm');
      nativeVideoCompress = { originalUrl:url, name:outName, width:vres.width, height:vres.height };
      AndroidBridge.importVideoData('__compress__', outName, vres.dataUrl);
    }catch(e){
      setVideoImportUI(false);
      toast('视频已保存到手机（720P 压缩不可用）');
      log.warn('原生视频压缩回退原文件: ' + ((e && e.message) || e));
    }
  })();
};
window.onNativeVideoMigrated = function(dishId, url, name, size){
  if(dishId === '__compress__'){
    const pending = nativeVideoCompress; nativeVideoCompress = null;
    setVideoImportUI(false);
    if(!$('#vName')){ try{ if(window.AndroidBridge && AndroidBridge.deleteVideo) AndroidBridge.deleteVideo(url); }catch(_){ reportMenuError('dish-crud', _); } return; }
    tempVideo = { name: name || (pending && pending.name) || '视频', size: Number(size) || 0, url };
    renderVideoBox();
    toast('视频已压缩到 720P');
    if(pending && pending.originalUrl && pending.originalUrl !== url){ try{ if(window.AndroidBridge && AndroidBridge.deleteVideo) AndroidBridge.deleteVideo(pending.originalUrl); }catch(_){ reportMenuError('dish-crud', _); } }
    return;
  }
  migratingVideoIds.delete(dishId);
  const d = state.dishes.find(x => x.id === dishId);
  if(!d) return;
  d.video = { name: name || '视频', size: Number(size) || 0, url };
  save('dishes');
  renderDishes();
  log.info('旧视频已迁移到手机文件: ' + d.name);
};

const migratingVideoIds = new Set();

function migrateVideosToNative(){
  if(!window.AndroidBridge || !AndroidBridge.importVideoData) return;
  const pending = state.dishes.filter(d => d.video && d.video.data && !d.video.url && !migratingVideoIds.has(d.id));
  if(!pending.length) return;
  let index = 0;
  const next = ()=>{
    if(index >= pending.length) return;
    const d = pending[index++];
    migratingVideoIds.add(d.id);
    try{
      AndroidBridge.importVideoData(d.id, d.video.name || '视频', d.video.data);
    }catch(e){
      migratingVideoIds.delete(d.id);
      log.warn('旧视频迁移调用失败: ' + (e.message || e));
    }
    setTimeout(next, 300);
  };
  next();
}
let tempRating = 0;
let tempFavorite = false;
let tempIngredients = [];
let tempStepImages = [];
let pendingStepImageIndex = -1;

function openForm(id, draftPayload, draftId){
  editId = (draftPayload && draftPayload.editId) || id || null;
  currentDishDraftId = draftId || null;
  const base = { name:'', cat:state.cats[0]||'', tags:[], images:[], stepImages:[], url:'', steps:'', video:null, rating:0, favorite:false, servings:2, cookMinutes:0, difficulty:'easy', ingredients:[] };
  let d;
  if(draftPayload){
    d = Object.assign({}, base, draftPayload, {
      images: Array.isArray(draftPayload.images) ? draftPayload.images.slice() : [],
      stepImages: Array.isArray(draftPayload.stepImages) ? draftPayload.stepImages.slice() : [],
      ingredients: Array.isArray(draftPayload.ingredients) ? clone(draftPayload.ingredients) : [],
      video: draftPayload.video ? { ...draftPayload.video } : null,
      rating: Number(draftPayload.rating) || 0,
      favorite: !!draftPayload.favorite
    });
  }else if(id){
    d = state.dishes.find(x=>x.id===id) || base;
  }else{
    d = base;
  }
  tempImages = [...(d.images||[])];
  tempStepImages = Array.isArray(d.stepImages) ? d.stepImages.slice(0,30).map(x=>typeof x === 'string' ? x : '') : [];
  originalStepImages = tempStepImages.slice();
  pendingStepImageIndex = -1;
  tempVideo  = d.video ? { ...d.video } : null;
  originalVideoUrl = (draftPayload && typeof draftPayload.originalVideoUrl === 'string') ? draftPayload.originalVideoUrl : ((d.video && d.video.url) ? d.video.url : '');
  if(draftPayload && Array.isArray(draftPayload.originalStepImages)) originalStepImages = draftPayload.originalStepImages.slice(0,30);
  tempRating = d.rating || 0;
  tempFavorite = !!d.favorite;
  tempIngredients = clone(d.ingredients || []);

  const catOpts = state.cats.map(c=>
    `<option value="${esc(c)}" ${c===d.cat?'selected':''}>${esc(c)}</option>`
  ).join('');

  openModal(`
    <h3>${id?'编辑菜品':'添加菜品'}</h3>
    <span class="lbl">菜品图片 / 图文教程<span class="hint">第一张作为封面，其余作为教程图（步骤未单独配图时按顺序使用）</span></span>
    <div class="uploader" id="upBox"></div>
    <input type="file" id="fileInput" accept="image/*" multiple hidden>
    <p class="hint" style="margin:-12px 0 16px">上传的图片保存到手机磁盘；点缩略图上的「改名 / 目录」可修改文件名和保存文件夹。</p>
    <span class="lbl">教程视频</span>
    <div class="video-edit">
      <div class="vname" id="vName"></div>
      <div class="vrow">
        <button class="btn sm" id="vPick" type="button">选择视频</button>
        <button class="btn sm danger" id="vClear" type="button" style="display:none">移除</button>
        <button class="btn sm danger" id="vCancelImport" type="button" style="display:none">取消导入</button>
      </div>
      <div class="backup-info" id="videoImportInfo" style="display:none;margin-top:8px"></div>
      <input type="file" id="vFile" accept="video/*" hidden>
    </div>
    <label>菜名
      <input type="text" id="fName" value="${esc(d.name)}" placeholder="例如 番茄炒蛋" maxlength="100">
      <span class="field-error" id="fNameError" hidden></span>
    </label>
    <label>分类
      <select id="fCat">
        ${catOpts}
        <option value="__new" ${state.cats.length?'':'selected'}>＋ 新建分类</option>
      </select>
    </label>
    <label id="newCatLabel" style="display:${state.cats.length?'none':'block'}">新分类名称
      <input type="text" id="fNewCat" placeholder="例如 甜点" maxlength="20">
    </label>
    <label>标签<span class="hint">用逗号分隔</span>
      <input type="text" id="fTags" value="${esc((d.tags||[]).join(','))}" placeholder="快手, 下饭">
    </label>
    <label>评分</label>
    <div class="star-row" id="formStars">
      ${[1,2,3,4,5].map(i=>`<span class="star ${i<=tempRating?'on':''}" data-star="${i}">★</span>`).join('')}
      <span style="font-size:13px;color:var(--muted);margin-left:8px" id="starText">${tempRating?tempRating+' 星':'未评分'}</span>
    </div>
    <label style="display:flex;align-items:center;gap:8px;font-size:14px;color:var(--text);cursor:pointer">
      <input type="checkbox" id="fFav" ${tempFavorite?'checked':''}> 收藏（摇菜时优先）
    </label>
    <label>基准份量<span class="hint">人份，做饭模式可换算</span>
      <input type="number" id="fServings" min="1" max="20" step="1" value="${d.servings||2}">
    </label>
    <label>耗时<span class="hint">分钟</span>
      <input type="number" id="fCookMinutes" min="0" max="600" step="1" value="${d.cookMinutes||0}">
    </label>
    <label>难度
      <select id="fDifficulty">
        <option value="easy" ${(!d.difficulty||d.difficulty==='easy')?'selected':''}>简单</option>
        <option value="medium" ${d.difficulty==='medium'?'selected':''}>中等</option>
        <option value="hard" ${d.difficulty==='hard'?'selected':''}>较难</option>
      </select>
    </label>
    <span class="lbl" style="margin-top:16px">食材<span class="hint">用于购物清单汇总</span></span>
    <div id="ingParseBox"></div>
    <div id="ingBox"></div>
    <div class="row" style="margin-top:6px">
      <input type="text" id="ingName" placeholder="食材名，如 番茄" style="flex:1" maxlength="50">
      <input type="text" id="ingAmount" placeholder="用量，如 2个" style="flex:0 0 110px" maxlength="30">
      <button class="btn sm" id="ingAdd" type="button">添加</button>
    </div>
    <label style="margin-top:16px">教程链接
      <input type="text" id="fUrl" value="${esc(d.url||'')}" placeholder="https://…" maxlength="2000">
      <span class="field-error" id="fUrlError" hidden></span>
    </label>
    <label>图文教程 / 步骤
      <textarea id="fSteps" rows="4" placeholder="1. 番茄切块&#10;2. 鸡蛋打散…" maxlength="10000">${esc(d.steps||'')}</textarea>
    </label>
    <span class="lbl">步骤配图<span class="hint">可选：为每一步单独添加图片教程，最多 30 步</span></span>
    <div id="stepImgBox" class="step-edit-list"></div>
    <input type="file" id="stepImgFile" accept="image/*" hidden>
    <div class="actions">
      <button class="btn" id="fCancel">取消</button>
      <button class="btn primary" id="fSave">保存</button>
    </div>
  `);
  renderUploader();
  renderVideoBox();
  renderIngredientsInForm();
  bindIngredientTextParser();
  renderStepImagesInForm();

  $('#fCat').onchange = ()=>{
    $('#newCatLabel').style.display = $('#fCat').value==='__new' ? 'block' : 'none';
    if($('#fCat').value==='__new') setTimeout(()=>$('#fNewCat').focus(),50);
  };
  $('#fileInput').onchange = async e=>{
    pendingStepImageIndex = -1;
    const files = [...e.target.files];
    await withLoading('处理图片...', async ()=>{
      for(const f of files){
        try {
          const cimg = window.MenuMediaLibrary && MenuMediaLibrary.compressImageFile ? await MenuMediaLibrary.compressImageFile(f) : { dataUrl: await compressImage(f) };
          tempImages.push(cimg.dataUrl);
        }
        catch(err){ log.error('图片读取失败: ' + (err.message||err)); toast('图片读取失败'); }
      }
      renderUploader();
      renderStepImagesInForm();
    });
    e.target.value = '';
  };
  $('#stepImgFile').onchange = async e=>{
    const f = e.target.files[0];
    const idx = pendingStepImageIndex;
    pendingStepImageIndex = -1;
    e.target.value = '';
    if(!f || idx < 0) return;
    const stepCount = parseTutorialStepTexts($('#fSteps') ? $('#fSteps').value : '').slice(0,30).length;
    if(idx >= stepCount){ toast('步骤已变化，请重新为当前步骤添加图片'); renderStepImagesInForm(); return; }
    await withLoading('处理步骤图片...', async ()=>{
      try{
        const data = (window.MenuMediaLibrary && MenuMediaLibrary.compressImageFile) ? (await withTimeout(MenuMediaLibrary.compressImageFile(f), 15000, '步骤图片压缩')).dataUrl : await withTimeout(compressImage(f), 15000, '步骤图片压缩');
        const old = tempStepImages[idx];
        tempStepImages[idx] = data;
        renderStepImagesInForm();
        if(old && old !== data && !originalStepImages.includes(old) && !isStepImageStillReferenced(old)) safeDeleteImage(old);
        toast('已添加步骤 ' + (idx + 1) + ' 配图');
        if(typeof scheduleDishDraft === 'function') scheduleDishDraft();
      }catch(err){
        log.error('步骤图片读取失败: ' + (err.message||err));
        toast('步骤图片读取失败');
      }
    });
  };
  $('#vPick').onclick = ()=>{
    if(window.AndroidBridge && AndroidBridge.pickVideo){
      setVideoImportUI(true, '请选择视频，正在检查存储空间…');
      try{ AndroidBridge.pickVideo(); }catch(e){ setVideoImportUI(false); toast('无法打开视频选择器'); }
      return;
    }
    $('#vFile').click();
  };
  $('#vCancelImport').onclick = ()=>{
    try{
      if(window.AndroidBridge && AndroidBridge.cancelVideoImport){
        AndroidBridge.cancelVideoImport();
        setVideoImportUI(true, '正在取消…');
      }
    }catch(e){ /* ignore */ }
  };
  $('#vFile').onchange = async e=>{
    const f = e.target.files[0];
    if(!f) return;
    if(f.size > 64*1024*1024){
      toast('浏览器模式最多读取 64MB 视频；大视频请用 Android App 的「选择视频」');
      e.target.value='';
      return;
    }
    if(f.size > 20*1024*1024){
      if(!confirm('视频约 ' + fmtSize(f.size) + '，浏览器模式需载入内存，可能较慢。仍要添加吗？')) {
        e.target.value=''; return;
      }
    }
    await withLoading('读取视频...', async ()=>{
      try{
        let vres = null;
        if(window.MenuMediaLibrary && MenuMediaLibrary.compressVideoFile){
          vres = await withTimeout(MenuMediaLibrary.compressVideoFile(f, { timeoutMs: 40000 }), 45000, '视频压缩');
        }
        const data = (vres && vres.dataUrl) ? vres.dataUrl : await withTimeout(readAsDataURL(f), 30000, '视频读取');
        const outName = (vres && vres.compressed) ? f.name.replace(/\.[a-z0-9]+$/i, '') + (/\.mp4$/i.test(vres.mime || '') ? '.mp4' : '.webm') : f.name;
        tempVideo = { name: outName, size: (vres && vres.compressed ? (vres.size || Math.round(data.length * 0.75)) : f.size), data, width: vres && vres.width, height: vres && vres.height, compressed: !!(vres && vres.compressed) };
        renderVideoBox();
        if(vres && vres.compressed) toast('视频已压缩到 ' + vres.width + '×' + vres.height + '（720P 上限）');
      }catch(err){ log.error('视频读取失败: ' + (err.message||err)); toast('视频读取失败'); }
    });
    e.target.value = '';
  };
  $('#vClear').onclick = ()=>{
    // 不在编辑中直接删文件：保存时清理旧视频，取消时按“草稿/直接退出”决定是否清理新视频
    tempVideo = null;
    renderVideoBox();
    if(typeof scheduleDishDraft === 'function') scheduleDishDraft();
  };
  $$('#formStars .star').forEach(st=>{
    st.onclick = ()=>{
      tempRating = +st.dataset.star;
      $$('#formStars .star').forEach(s=>s.classList.toggle('on', +s.dataset.star <= tempRating));
      $('#starText').textContent = tempRating + ' 星';
    };
  });
  $('#ingAdd').onclick = ()=>{
    const name = $('#ingName').value.trim();
    const amount = $('#ingAmount').value.trim();
    if(!name){ toast('请填写食材名'); return; }
    if(tempIngredients.length >= 50){ toast('食材最多 50 条'); return; }
    tempIngredients.push({ name: name.slice(0,50), amount: amount.slice(0,30) });
    $('#ingName').value = '';
    $('#ingAmount').value = '';
    $('#ingName').focus();
    renderIngredientsInForm();
    if(typeof scheduleDishDraft === 'function') scheduleDishDraft();
  };
  $('#ingName').addEventListener('keydown', e=>{
    if(e.key === 'Enter'){ e.preventDefault(); $('#ingAdd').click(); }
  });
  $('#ingAmount').addEventListener('keydown', e=>{
    if(e.key === 'Enter'){ e.preventDefault(); $('#ingAdd').click(); }
  });
  $('#fSteps').addEventListener('input', ()=>{
    renderStepImagesInForm();
    if(typeof scheduleDishDraft === 'function') scheduleDishDraft();
  });
  $('#fCancel').onclick = ()=>{ handleDishCancel(); };
  $('#fSave').onclick = saveDish;
  modalOnDismiss = ()=>{ if(!dishExitBusy) handleDishExitAfterClose(); };
  if(!editId && !draftPayload) restoreDishDraft();
}
const DISH_DRAFT_KEY = 'menu-dish-draft-v1';
let dishDraftTimer = null;
function collectDishDraft(){
  if(!$('#fName')) return null;
  return {
    name:$('#fName').value, cat:$('#fCat') ? $('#fCat').value : '',
    newCat:$('#fNewCat') ? $('#fNewCat').value : '',
    tags:$('#fTags') ? $('#fTags').value : '',
    url:$('#fUrl') ? $('#fUrl').value : '',
    steps:$('#fSteps') ? $('#fSteps').value : '',
    servings:$('#fServings') ? $('#fServings').value : 2,
    cookMinutes:$('#fCookMinutes') ? $('#fCookMinutes').value : 0,
    difficulty:$('#fDifficulty') ? $('#fDifficulty').value : 'easy',
    ingredients: clone(tempIngredients || []),
    updatedAt: Date.now()
  };
}
function scheduleDishDraft(){
  if(editId) return;
  if(dishDraftTimer) clearTimeout(dishDraftTimer);
  dishDraftTimer = setTimeout(()=>{
    try{ const draft = collectDishDraft(); if(draft && draft.name.trim()) safeLS.set(DISH_DRAFT_KEY, JSON.stringify(draft)); }catch(e){ /* ignore */ }
  }, 400);
}
function clearDishDraft(){
  if(dishDraftTimer){ clearTimeout(dishDraftTimer); dishDraftTimer = null; }
  try{ safeLS.remove(DISH_DRAFT_KEY); }catch(e){ /* ignore */ }
}
function restoreDishDraft(){
  try{
    const draft = safeParseJSON(safeLS.get(DISH_DRAFT_KEY), null);
    if(!draft || !draft.updatedAt) return;
    if(Date.now() - draft.updatedAt > 7 * 86400000){ clearDishDraft(); return; }
    if(!$('#fName') || $('#fName').value.trim()) return;
    const set=(sel,val)=>{ const el=$(sel); if(el && val != null) el.value = val; };
    set('#fName', draft.name); set('#fTags', draft.tags); set('#fUrl', draft.url);
    set('#fSteps', draft.steps); set('#fServings', draft.servings);
    set('#fCookMinutes', draft.cookMinutes); set('#fDifficulty', draft.difficulty);
    if(draft.cat) set('#fCat', draft.cat);
    if(Array.isArray(draft.ingredients) && draft.ingredients.length){
      tempIngredients = draft.ingredients; renderIngredientsInForm();
    }
    if(typeof renderStepImagesInForm === 'function') renderStepImagesInForm();
    toast('已恢复上次未保存的草稿');
    log.info('恢复菜品草稿');
  }catch(e){ log.warn('恢复草稿失败: ' + (e.message||e)); }
}

function validateDishForm(){
  const name = $('#fName').value.trim();
  if(!name) return { ok:false, msg:'请填写菜名', field:'fName', error:'fNameError' };
  if(name.length > 100) return { ok:false, msg:'菜名太长（最多 100 字）', field:'fName', error:'fNameError' };
  let cat = $('#fCat').value;
  if(cat === '__new'){
    cat = $('#fNewCat').value.trim();
    if(!cat) return { ok:false, msg:'请输入新分类名称', field:'fNewCat', error:'fCatError' };
    if(cat.length > 20) return { ok:false, msg:'分类名称太长', field:'fNewCat', error:'fCatError' };
  }
  const url = $('#fUrl').value.trim();
  if(url && !/^https?:\/\//i.test(url)) return { ok:false, msg:'教程链接需以 http:// 或 https:// 开头', field:'fUrl', error:'fUrlError' };
  return { ok:true, name, cat, url };
}

function bindIngredientTextParser(){
  if(!window.MenuIngredientParser || !MenuIngredientParser.bindDishEditor) return;
  MenuIngredientParser.bindDishEditor({
    box:$('#ingParseBox'), getList:()=>tempIngredients,
    setList:list=>{ tempIngredients = list; }, render:renderIngredientsInForm, toast:toast,
    onChanged:()=>{ if(typeof scheduleDishDraft === 'function') scheduleDishDraft(); }
  });
}
function renderIngredientsInForm(){
  const box = $('#ingBox');
  if(!box) return;
  if(!tempIngredients.length){
    box.innerHTML = '<p class="empty" style="margin-bottom:8px">还没有食材</p>';
    return;
  }
  box.innerHTML = tempIngredients.map((ing,i)=>`
    <div style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:var(--card);border:1px solid var(--line);border-radius:9px;margin-bottom:6px">
      <span style="flex:1;font-size:14px">${esc(ing.name)}</span>
      <span style="font-size:12px;color:var(--muted)">${esc(ing.amount||'')}</span>
      <button class="mini danger" data-rm-ing="${i}" style="border:0;background:none;color:var(--danger);cursor:pointer;font-size:13px">移除</button>
    </div>`).join('');
  $$('#ingBox [data-rm-ing]').forEach(b=>{
    b.onclick = ()=>{
      tempIngredients.splice(+b.dataset.rmIng, 1);
      renderIngredientsInForm();
    };
  });
}
function renderVideoBox(){
  const nameEl = $('#vName');
  const clearBtn = $('#vClear');
  if(!nameEl) return;
  if(tempVideo){
    nameEl.innerHTML = `<span>🎬 ${esc(tempVideo.name || '视频')}</span>
      <span style="color:var(--faint)"> · ${fmtSize(tempVideo.size)}</span>`;
    clearBtn.style.display = 'inline-block';
  }else{
    nameEl.innerHTML = '<span class="none">尚未添加视频</span>';
    clearBtn.style.display = 'none';
  }
}
function isNativeImageUrl(src){
  return typeof src === 'string' && /^http:\/\/127\.0\.0\.1:\d+\/media\/images\//.test(src);
}
function cleanupDishMedia(dish, remainingDishes){
  if(!dish) return;
  const remaining = Array.isArray(remainingDishes) ? remainingDishes : (state.dishes || []);
  const st = Object.assign({}, state, { dishes: remaining });
  const urls = [];
  (dish.images || []).forEach(u=>{ if(u) urls.push(u); });
  (dish.stepImages || []).forEach(u=>{ if(u) urls.push(u); });
  if(dish.video && dish.video.url) urls.push(dish.video.url);
  const lib = window.MenuMediaLibrary;
  const seen = new Set();
  urls.forEach(url=>{
    if(!url || seen.has(url)) return;
    seen.add(url);
    if(lib && typeof lib.deleteIfUnreferenced === 'function'){
      try{ lib.deleteIfUnreferenced(url, st); }catch(e){ log.warn('删除菜品媒体失败: ' + ((e && e.message) || e)); }
    }
  });
}
function imageNameFromUrl(src){
  try{ return decodeURIComponent(src.split('/').pop() || '图片'); }catch(e){ return '图片'; }
}
function imageFolderFromUrl(src){
  try{
    const parts = src.split('/media/images/')[1] || '';
    const bits = parts.split('/');
    bits.pop();
    return decodeURIComponent(bits.join('/'));
  }catch(e){ return ''; }
}
function bridgeImageCall(method, ...args){
  if(!window.AndroidBridge || typeof AndroidBridge[method] !== 'function'){
    return { ok:false, error:'当前环境不支持文件操作' };
  }
  try{
    const raw = AndroidBridge[method](...args);
    return raw ? JSON.parse(raw) : { ok:false, error:'空响应' };
  }catch(e){
    return { ok:false, error:e.message || String(e) };
  }
}
function safeDeleteImage(url){
  if(!url) return;
  if(window.MenuMediaLibrary && typeof MenuMediaLibrary.deleteIfUnreferenced === 'function'){
    try{ MenuMediaLibrary.deleteIfUnreferenced(url); return; }catch(e){ log.warn('删除图片失败: ' + ((e && e.message) || e)); }
  }
  if(!isNativeImageUrl(url)) return;
  if(window.PlatformBridge && PlatformBridge.canDeleteImage()){
    try{ PlatformBridge.deleteImage(url); }catch(e){ log.warn('删除图片失败: ' + (e.message||e)); }
  }
}
function safeDeleteVideo(url){
  if(!url) return;
  if(window.MenuMediaLibrary && typeof MenuMediaLibrary.deleteIfUnreferenced === 'function'){
    try{ MenuMediaLibrary.deleteIfUnreferenced(url); return; }catch(_){ reportMenuError('dish-crud', _); }
  }
  if(window.AndroidBridge && AndroidBridge.deleteVideo){
    try{ AndroidBridge.deleteVideo(url); }catch(_){ reportMenuError('dish-crud', _); }
  }
}
function isStepImageStillReferenced(url){
  if(!url) return false;
  if(tempImages.includes(url) || tempStepImages.includes(url)) return true;
  if(window.MenuMediaLibrary && typeof MenuMediaLibrary.isReferenced === 'function'){
    try{ return MenuMediaLibrary.isReferenced(url); }catch(_){ reportMenuError('dish-crud', _); }
  }
  return (state.dishes || []).some(d=>(d.images||[]).includes(url) || (d.stepImages||[]).includes(url));
}
function stepImageUrlsInForm(){
  return tempStepImages.filter(Boolean);
}
function renderStepImagesInForm(){
  const box = $('#stepImgBox');
  if(!box) return;
  const steps = parseTutorialStepTexts($('#fSteps') ? $('#fSteps').value : '').slice(0,30);
  if(!steps.length){
    box.innerHTML = '<p class="empty" style="margin:0">先在上方填写步骤（每行一步，或使用 1. 2. 编号），这里会按步骤显示配图按钮。</p>';
    return;
  }
  if(tempStepImages.length > steps.length){
    const dropped = tempStepImages.splice(steps.length);
    dropped.forEach(u=>{ if(u && !originalStepImages.includes(u) && !isStepImageStillReferenced(u)) safeDeleteImage(u); });
  }
  const tutorial = tempImages.slice(1);
  box.innerHTML = steps.map((text,i)=>{
    const own = (typeof tempStepImages[i] === 'string' && tempStepImages[i]) ? tempStepImages[i] : '';
    const fallback = own ? '' : (tutorial[i] || '');
    const img = own || fallback;
    return `<div class="step-edit-row" data-step-row="${i}">
      <span class="step-edit-no">${i+1}</span>
      <div class="step-edit-main">
        <div class="step-edit-text">${esc(text)}</div>
        <div class="step-edit-media">
          ${img ? `<img class="step-edit-thumb" src="${esc(img)}" alt="步骤 ${i+1} 配图" loading="lazy" decoding="async">` : ''}
          <div class="step-edit-actions">
            <button class="mini" type="button" data-step-pick="${i}" style="border:0;background:none;color:var(--accent-2);cursor:pointer;font-size:12.5px;padding:4px 2px">${own ? '更换图片' : (fallback ? '添加专属图片' : '添加图片')}</button>
            ${own ? `<button class="mini danger" type="button" data-step-rm="${i}" style="border:0;background:none;color:var(--danger);cursor:pointer;font-size:12.5px;padding:4px 2px">移除</button>` : ''}
          </div>
        </div>
        <div class="step-edit-tag">${own ? '已添加专属步骤图' : (fallback ? '当前使用上方图文教程第 ' + (i + 1) + ' 张，可添加专属图片覆盖' : '未添加配图')}</div>
      </div>
    </div>`;
  }).join('');
  $$('#stepImgBox [data-step-pick]').forEach(b=>{
    b.onclick = ()=> pickStepImage(+b.dataset.stepPick);
  });
  $$('#stepImgBox [data-step-rm]').forEach(b=>{
    b.onclick = ()=> removeStepImage(+b.dataset.stepRm);
  });
}
function pickStepImage(i){
  const box = $('#stepImgBox');
  if(!box) return;
  const steps = parseTutorialStepTexts($('#fSteps') ? $('#fSteps').value : '');
  if(!(i >= 0 && i < steps.length)){ toast('步骤已变化，请重新选择'); renderStepImagesInForm(); return; }
  pendingStepImageIndex = i;
  if(window.PlatformBridge && PlatformBridge.hasMethod('pickImage')){
    try{ PlatformBridge.pickImage(); }catch(e){ pendingStepImageIndex = -1; toast('无法打开图片选择器'); }
    return;
  }
  const inp = $('#stepImgFile');
  if(inp){ inp.value = ''; inp.click(); }
}
function removeStepImage(i){
  const old = tempStepImages[i];
  tempStepImages[i] = '';
  pendingStepImageIndex = -1;
  renderStepImagesInForm();
  if(old && !originalStepImages.includes(old) && !isStepImageStillReferenced(old)) safeDeleteImage(old);
  if(typeof scheduleDishDraft === 'function') scheduleDishDraft();
}
function replaceImageUrl(oldUrl, newUrl){
  if(!oldUrl || !newUrl) return;
  tempImages = tempImages.map(x=>x===oldUrl ? newUrl : x);
  tempStepImages = tempStepImages.map(x=>x===oldUrl ? newUrl : x);
  originalStepImages = originalStepImages.map(x=>x===oldUrl ? newUrl : x);
  state.dishes.forEach(d=>{
    if(Array.isArray(d.images)) d.images = d.images.map(x=>x===oldUrl ? newUrl : x);
    if(Array.isArray(d.stepImages)) d.stepImages = d.stepImages.map(x=>x===oldUrl ? newUrl : x);
  });
  save('dishes');
  renderDishes();
  renderUploader();
  renderStepImagesInForm();
}
function renameTempImage(index){
  const oldUrl = tempImages[index];
  if(!isNativeImageUrl(oldUrl)) return;
  openImageEditModal(index, 'rename');
}
function moveTempImage(index){
  const oldUrl = tempImages[index];
  if(!isNativeImageUrl(oldUrl)) return;
  openImageEditModal(index, 'move');
}
function openImageEditModal(index, mode){
  const oldUrl = tempImages[index];
  if(!isNativeImageUrl(oldUrl)) return;
  const isRename = mode === 'rename';
  const overlay = $('#imgEditOverlay');
  overlay.dataset.index = String(index);
  overlay.dataset.mode = mode;
  $('#imgEditTitle').textContent = isRename ? '修改图片文件名' : '修改图片保存目录';
  $('#imgEditLabel').textContent = isRename ? '文件名（可含扩展名）' : '子目录（留空表示 images 根目录）';
  $('#imgFieldInput').value = isRename ? imageNameFromUrl(oldUrl) : imageFolderFromUrl(oldUrl);
  $('#imgFieldInput').placeholder = isRename ? '例如 红烧肉.jpg' : '例如 2026-12';
  $('#imgEditHint').textContent = isRename
    ? '如果只写文件名，会自动保留原扩展名；所有菜品对这张图片的引用会同步更新。'
    : '目录是 App 图片目录下的子文件夹；移动后图片 URL 会自动更新。';
  overlay.hidden = false;
  setTimeout(()=>{ try{ $('#imgFieldInput').focus(); }catch(e){ /* ignore */ } }, 50);
}
$('#imgFieldCancel').onclick = ()=>{ $('#imgEditOverlay').hidden = true; };
$('#imgFieldSave').onclick = ()=>{
  const overlay = $('#imgEditOverlay');
  const index = Number(overlay.dataset.index);
  const mode = overlay.dataset.mode;
  const isRename = mode === 'rename';
  const oldUrl = tempImages[index];
  if(!isNativeImageUrl(oldUrl)){ overlay.hidden = true; return; }
  const next = $('#imgFieldInput').value.trim();
  if(isRename && !next){ toast('文件名不能为空'); return; }
  overlay.hidden = true;
  const result = isRename
    ? bridgeImageCall('renameImage', oldUrl, next)
    : bridgeImageCall('moveImage', oldUrl, next);
  if(!result.ok){ toast((isRename ? '重命名' : '移动') + '失败：' + (result.error || '')); return; }
  replaceImageUrl(oldUrl, result.url);
  toast(isRename ? '已重命名为：' + result.name : '已移动图片：' + result.path);
  log.info((isRename ? '图片重命名: ' : '图片移动: ') + result.path);
};
window.onNativeImagePicked = function(name, url, size){
  // v3.131: 成果墙/日记在 Android 上复用原生 SAF 选图（不经过 WebView 文件选择器），
  // 由 menu-modules 注册专用接收器；这里必须优先分流，不能因没有 #upBox 就把刚保存的图片删掉。
  if(typeof window.__nativeImagePickSink === 'function'){
    try{ window.__nativeImagePickSink(name || '', url || '', size); }
    catch(e){ try{ log.warn('原生图片回调处理失败: ' + (e && e.message || e)); }catch(_){ /* ignore */ } }
    return;
  }
  if(!$('#upBox')){
    safeDeleteImage(url);
    return;
  }
  const stepIdx = pendingStepImageIndex;
  pendingStepImageIndex = -1;
  if(stepIdx >= 0 && $('#stepImgBox')){
    const stepCount = parseTutorialStepTexts($('#fSteps') ? $('#fSteps').value : '').slice(0,30).length;
    if(stepIdx >= stepCount){
      safeDeleteImage(url);
      renderStepImagesInForm();
      toast('步骤已变化，请重新为当前步骤添加图片');
      return;
    }
    const old = tempStepImages[stepIdx];
    tempStepImages[stepIdx] = url;
    renderStepImagesInForm();
    if(old && old !== url && !originalStepImages.includes(old) && !isStepImageStillReferenced(old)) safeDeleteImage(old);
    toast(((window.AndroidBridge && AndroidBridge.isDesktop) ? '步骤图片已保存到电脑：' : '步骤图片已保存到手机：') + (name || ('步骤 ' + (stepIdx + 1))));
    log.info('步骤配图已存入' + ((window.AndroidBridge && AndroidBridge.isDesktop) ? '电脑: ' : '手机: ') + (name || url) + ' · ' + size + ' bytes');
    if(typeof scheduleDishDraft === 'function') scheduleDishDraft();
    return;
  }
  tempImages.push(url);
  renderUploader();
  renderStepImagesInForm();
  toast(((window.AndroidBridge && AndroidBridge.isDesktop) ? '图片已保存到电脑：' : '图片已保存到手机：') + (name || ''));
  log.info('图片已存入' + ((window.AndroidBridge && AndroidBridge.isDesktop) ? '电脑: ' : '手机: ') + (name || url) + ' · ' + size + ' bytes');
};
window.onNativeImageMigrated = function(dishId, index, url, name, size){
  const d = state.dishes.find(x=>x.id===dishId);
  const rawIdx = Number(index);
  const isStep = rawIdx >= 1000; // v3.128: 步骤配图用 index+1000 复用旧图片迁移通道
  const i = isStep ? rawIdx - 1000 : rawIdx;
  if(!d || !Number.isInteger(i) || i < 0) return;
  const list = isStep ? d.stepImages : d.images;
  if(!Array.isArray(list) || typeof list[i] !== 'string') return;
  if(!/^data:image\//i.test(list[i])) return;
  const oldUrl = list[i];
  list[i] = url;
  if(isStep){
    if(Array.isArray(tempStepImages) && tempStepImages[i] === oldUrl) tempStepImages[i] = url;
    if(Array.isArray(originalStepImages) && originalStepImages[i] === oldUrl) originalStepImages[i] = url;
    if($('#stepImgBox') && typeof renderStepImagesInForm === 'function') renderStepImagesInForm();
  }
  save('dishes');
  renderDishes();
  log.info((isStep ? '旧步骤配图' : '旧图片') + '已迁移到本机文件: ' + (name || url));
};
function migrateImagesToNative(){
  if(!window.AndroidBridge || !AndroidBridge.importImageData) return;
  const pending = [];
  state.dishes.forEach(d=>{
    (d.images || []).forEach((src, i)=>{
      if(typeof src === 'string' && /^data:image\//i.test(src)){
        pending.push({ dishId:d.id, index:i, data:src });
      }
    });
    (d.stepImages || []).forEach((src, i)=>{
      if(typeof src === 'string' && /^data:image\//i.test(src)){
        pending.push({ dishId:d.id, index:1000 + i, data:src });
      }
    });
  });
  if(!pending.length) return;
  let cursor = 0;
  const next = ()=>{
    if(cursor >= pending.length) return;
    const item = pending[cursor++];
    try{
      AndroidBridge.importImageData(item.dishId, item.index, item.data);
    }catch(e){
      log.warn('旧图片迁移调用失败: ' + (e.message || e));
    }
    setTimeout(next, 200);
  };
  next();
}

function renderUploader(){
  const box = $('#upBox');
  if(!box) return;
  box.innerHTML = tempImages.map((src,i)=>`
    <div class="up-item ${i===0?'':'setcover'}" data-idx="${i}">
      <img src="${esc(src)}" alt="">
      ${i===0 ? '<span class="up-flag">封面</span>' : ''}
      <button class="up-del" data-del="${i}">×</button>
      ${isNativeImageUrl(src) ? `<div class="up-tools">
        <button type="button" data-rename="${i}">改名</button>
        <button type="button" data-move="${i}">目录</button>
      </div>` : ''}
    </div>`).join('')
    + `<div class="up-add" id="upAdd">＋</div>`;
  $('#upAdd').onclick = ()=>{
    pendingStepImageIndex = -1;
    if(window.PlatformBridge && PlatformBridge.hasMethod('pickImage')){
      try{ PlatformBridge.pickImage(); }catch(e){ toast('无法打开图片选择器'); }
      return;
    }
    $('#fileInput').click();
  };
  $$('#upBox [data-del]').forEach(btn=>{
    btn.onclick = e=>{
      e.stopPropagation();
      const idx = +btn.dataset.del;
      const url = tempImages[idx];
      tempImages.splice(idx, 1);
      if(isNativeImageUrl(url) && window.PlatformBridge && PlatformBridge.canDeleteImage()){
        const referenced = state.dishes.some(d=>(d.images||[]).includes(url) || (d.stepImages||[]).includes(url))
          || tempStepImages.includes(url);
        if(!referenced){ try{ PlatformBridge.deleteImage(url); }catch(err){ /* ignore */ } }
      }
      renderUploader();
      renderStepImagesInForm();
    };
  });
  $$('#upBox [data-rename]').forEach(btn=>{
    btn.onclick = e=>{ e.stopPropagation(); renameTempImage(+btn.dataset.rename); };
  });
  $$('#upBox [data-move]').forEach(btn=>{
    btn.onclick = e=>{ e.stopPropagation(); moveTempImage(+btn.dataset.move); };
  });
  $$('#upBox .setcover').forEach(el=>{
    el.onclick = e=>{
      if(e.target.closest('[data-del]') || e.target.closest('[data-rename]') || e.target.closest('[data-move]')) return;
      const i = +el.dataset.idx;
      const [img] = tempImages.splice(i,1);
      tempImages.unshift(img);
      renderUploader();
      renderStepImagesInForm();
    };
  });
}
function saveDish(){
  const saveBtn = $('#fSave');
  if(saveBtn && saveBtn.disabled) return;
  if(saveBtn) saveBtn.disabled = true;
  const unlock = ()=>{ if(saveBtn) saveBtn.disabled = false; };

  const v = validateDishForm();
  if(!v.ok){
    ['fNameError','fUrlError'].forEach(id=>{ const el=document.getElementById(id); if(el){ el.hidden=true; el.textContent=''; } });
    if(v.error){
      let el = document.getElementById(v.error);
      if(!el && v.error === 'fCatError'){
        const input = $('#fNewCat');
        if(input && !input.parentNode.querySelector('.field-error')){
          const span = document.createElement('span'); span.className='field-error'; span.id='fCatError'; input.parentNode.appendChild(span);
        }
        el = document.getElementById('fCatError');
      }
      if(el){ el.hidden=false; el.textContent=v.msg; }
    }
    if(v.field && $('#'+v.field)){ $('#'+v.field).focus(); $('#'+v.field).style.borderColor='#c0392b'; }
    toast(v.msg); unlock(); return;
  }
  let cat = v.cat;
  if(cat === '__new'){
    cat = $('#fNewCat').value.trim();
    if(!state.cats.includes(cat)) state.cats.push(cat);
  }
  const tags = $('#fTags').value.split(/[,，、\s]+/).filter(Boolean).slice(0, 20);
  const stepsText = $('#fSteps').value.trim().slice(0, 10000);
  const stepCount = parseTutorialStepTexts(stepsText).slice(0, 30).length;
  const stepImgs = [];
  for(let i=0;i<stepCount;i++){
    const u = tempStepImages[i];
    stepImgs.push((typeof u === 'string' && /^(data:image\/|https?:\/\/)/i.test(u)) ? u : '');
  }
  while(stepImgs.length && !stepImgs[stepImgs.length - 1]) stepImgs.pop();
  const data = {
    name: v.name.slice(0,100),
    cat,
    tags,
    images: [...tempImages].slice(0, 20),
    stepImages: stepImgs,
    url: v.url,
    steps: stepsText,
    video: tempVideo ? { ...tempVideo } : null,
    rating: tempRating,
    favorite: $('#fFav').checked,
    servings: Math.max(1, Math.min(20, parseInt($('#fServings').value,10) || 2)),
    cookMinutes: Math.max(0, Math.min(600, parseInt($('#fCookMinutes').value,10) || 0)),
    difficulty: ['easy','medium','hard'].includes($('#fDifficulty').value) ? $('#fDifficulty').value : 'easy',
    ingredients: clone(tempIngredients).slice(0, 50)
  };
  let oldDish = null;
  if(editId){
    const target = state.dishes.find(x=>x.id===editId);
    if(target){
      oldDish = { id: target.id, images: [...(target.images||[])], stepImages: [...(target.stepImages||[])], video: target.video ? { ...target.video } : null };
      Object.assign(target, data);
    }else state.dishes.push({ id: editId, ...data });
  }else{
    state.dishes.push({ id: uid(), ...data });
  }
  pendingStepImageIndex = -1;
  save('dishes');
  modalOnDismiss = null;
  closeModal();
  if(currentDishDraftId && window.MenuDrafts){
    try{ MenuDrafts.remove(currentDishDraftId, { deleteMedia:false }); }catch(_){ reportMenuError('dish-crud', _); }
    currentDishDraftId = null;
  }
  if(oldDish) cleanupDishMedia(oldDish, state.dishes);
  tempStepImages = [];
  originalStepImages = [];
  clearDishDraft();
  if(originalVideoUrl && (!tempVideo || tempVideo.url !== originalVideoUrl)) safeDeleteVideo(originalVideoUrl);
  originalVideoUrl = '';
  tempVideo = null;
  tempImages = [];
  renderFilterChips(); renderDishes(); renderMeals(); renderWeek();
  try{ if(typeof MenuMediaLibrary !== 'undefined' && MenuMediaLibrary.renderSummary) MenuMediaLibrary.renderSummary(); }catch(_){ reportMenuError('dish-crud', _); }
  toast(editId ? '已保存' : '已添加');
  log.info((editId?'编辑':'新增') + '菜品: ' + data.name);
}
window.MenuDish = {
  openForm: openForm,
  openDetail: openDetail,
  openDraft: function(draft){
    if(!draft) return;
    const p = Object.assign({}, draft.payload || {});
    if(!p.editId && draft.sourceId) p.editId = draft.sourceId;
    openForm(p.editId || null, p, draft.id);
  }
};
