/* Menu App · kitchen-allergens.js（从 kitchen-v4.js 拆出：过敏原规则与家庭忌口匹配） */
(function(){
  'use strict';
  const getState = () => (typeof state !== 'undefined' ? state : null);
  const ALLERGEN_RULES = [
    { tag:'花生', re:/花生/ },
    { tag:'坚果', re:/核桃|腰果|杏仁|榛子|开心果|松子|夏威夷果|碧根果|坚果/ },
    { tag:'麸质', re:/面粉|面条|挂面|面包|吐司|馒头|饺子皮|馄饨皮|啤酒|大麦|小麦|黑麦|意面|通心粉|油条|饼干|蛋糕|低筋|高筋|中筋|面筋/ },
    { tag:'蛋', re:/鸡蛋|鸭蛋|鹌鹑蛋|咸蛋|皮蛋|蛋清|蛋黄|蛋白|蛋液|蛋糊|蛋皮/ },
    { tag:'奶', re:/牛奶|奶酪|芝士|黄油|奶油|淡奶油|炼乳|奶粉|酸奶|乳清/ },
    { tag:'大豆', re:/大豆|黄豆|豆浆|豆腐|豆干|腐竹|豆皮|毛豆|黑豆|酱油|味噌|豆瓣酱|豆豉|豆芽/ },
    { tag:'鱼', re:/鱼露|鱼片|鱼丸|鱼干|三文鱼|鲈鱼|鲫鱼|草鱼|鳕鱼|带鱼|黄鱼|沙丁鱼|金枪鱼|鱼/ },
    { tag:'甲壳类', re:/虾|蟹|龙虾|明虾|基围虾|小龙虾|皮皮虾|蟹柳/ },
    { tag:'芝麻', re:/芝麻|香油/ },
    { tag:'贝类', re:/蛤|蚝|牡蛎|扇贝|青口|花甲|鲍鱼|蛏/ }
  ];
  function autoAllergens(dish){
    const tags = new Set();
    if(!dish) return [];
    (Array.isArray(dish.ingredients) ? dish.ingredients : []).forEach(ing => {
      const n = String(ing && (ing.name || ing.ingredient) || '');
      if(!n) return;
      ALLERGEN_RULES.forEach(r => { if(r.re.test(n)) tags.add(r.tag); });
    });
    return Array.from(tags);
  }
  function dishAllergens(dish){
    const manual = dish && Array.isArray(dish.allergens) ? dish.allergens : (dish && typeof dish.allergens === 'string' ? dish.allergens.split(/[、,，\s]+/) : []);
    const set = new Set();
    manual.forEach(x => { const t = String(x || '').trim(); if(t) set.add(t); });
    autoAllergens(dish).forEach(t => set.add(t));
    return Array.from(set);
  }
  function kwList(obj){
    if(!obj) return [];
    const out = [];
    ['allergens','avoid'].forEach(k => { (Array.isArray(obj[k]) ? obj[k] : []).forEach(x => { const t = String(x || '').trim(); if(t && !out.includes(t)) out.push(t); }); });
    return out;
  }
  function allergenMatch(kw, dish){
    const tags = dishAllergens(dish);
    const names = (Array.isArray(dish && dish.ingredients) ? dish.ingredients : []).map(i => String(i && (i.name || i.ingredient) || '')).join(' ');
    if(names.includes(kw)) return true;
    return tags.some(t => t === kw || t.includes(kw) || kw.includes(t));
  }
  /* 覆盖 profileHits / dishDietHits：在原配料名匹配基础上叠加自动过敏原标签 */
  function profileHitsV2(profile, dish){
    if(!profile || !dish) return [];
    return kwList(profile).filter(k => allergenMatch(k, dish));
  }
  function dishDietHitsV2(dish){
    const st = getState();
    if(!st || !dish) return [];
    const diet = st.diet || {};
    const kws = kwList(diet);
    (Array.isArray(st.profiles) ? st.profiles : []).forEach(p => kwList(p).forEach(k => { if(!kws.includes(k)) kws.push(k); }));
    return kws.filter(k => allergenMatch(k, dish));
  }
  function familyHitsV2(dish){
    const st = getState();
    return (Array.isArray(st && st.profiles) ? st.profiles : []).map(p => ({ profile:p, hits: profileHitsV2(p, dish) })).filter(x => x.hits.length);
  }
  function safeHitsV2(dish){ return dishDietHitsV2(dish); }

  window.KitchenAllergens = { ALLERGEN_RULES, autoAllergens, dishAllergens, kwList, allergenMatch, profileHitsV2, dishDietHitsV2, familyHitsV2, safeHitsV2 };
})();
