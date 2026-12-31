'use strict';
/* Menu App v3.154 搜索工具：别名、拼音首字母、错别字容错与最近搜索（纯函数） */
(function(){
  /* 常用食材/菜品汉字到拼音首字母的轻量映射；未收录字符回退为原字符，避免引入大字典 */
  const PINYIN_INITIAL = {
    '鸡':'j','蛋':'d','鸭':'y','鹅':'e','猪':'z','肉':'r','牛':'n','羊':'y','鱼':'y','虾':'x','蟹':'x','贝':'b',
    '土豆':'td','马':'m','铃':'l','薯':'s','番':'f','茄':'q','西':'x','红':'h','柿':'s','青':'q','椒':'j','辣':'l',
    '菜':'c','白':'b','菠':'b','芹':'q','蒜':'s','葱':'c','姜':'j','豆':'d','腐':'f','米':'m','面':'m',
    '饭':'f','粥':'z','汤':'t','炒':'c','蒸':'z','煮':'z','炖':'d','烤':'k','炸':'z','煎':'j','拌':'b','凉':'l',
    '甜':'t','酸':'s','苦':'k','咸':'x','香':'x','鲜':'x','麻':'m','油':'y','盐':'y','糖':'t','醋':'c','酱':'j',
    '水':'s','果':'g','蔬':'s','花':'h','生':'s','熟':'s','小':'x','大':'d','丝':'s','片':'p','块':'k','条':'t',
    '圆':'y','饺':'j','包':'b','馒':'m','头':'t','饼':'b','糕':'g','茶':'c','奶':'n','咖':'k','啡':'f',
    '汁':'z','酒':'j','饮':'y','料':'l','冰':'b','热':'r','冬':'d','瓜':'g','南':'n','北':'b','胡':'h','萝':'l',
    '卜':'b','藕':'o','菇':'g','蘑':'m','海':'h','带':'d','紫':'z','蓝':'l','草':'c','莓':'m','桃':'t','梨':'l',
    '苹':'p','橙':'c','橘':'j','柠':'n','檬':'m','蕉':'j','葡':'p','萄':'t','核':'h','仁':'r'
  };
  const DEFAULT_ALIASES = {
    '土豆':['马铃薯','洋芋'], '马铃薯':['土豆','洋芋'], '番茄':['西红柿'], '西红柿':['番茄'],
    '香菜':['芫荽'], '芫荽':['香菜'], '鸡蛋':['蛋'], '辣椒':['辣'], '包菜':['卷心菜','甘蓝'],
    '红薯':['地瓜'], '地瓜':['红薯'], '玉米':['苞米'], '花生':['落花生'], '酸奶':['优格']
  };
  /* 常用字/词全拼映射（轻量、可离线；未收录时回退首字母或原字符） */
  const PINYIN_FULL = {
    '土豆':'tudou','马铃薯':'malingshu','洋芋':'yangyu','番茄':'fanqie','西红柿':'xihongshi','鸡蛋':'jidan',
    '鸡':'ji','蛋':'dan','鸭':'ya','鹅':'e','猪':'zhu','肉':'rou','牛':'niu','羊':'yang','鱼':'yu','虾':'xia','蟹':'xie','贝':'bei',
    '马':'ma','铃':'ling','薯':'shu','番':'fan','茄':'qie','西':'xi','红':'hong','柿':'shi','青':'qing','椒':'jiao','辣':'la',
    '菜':'cai','白':'bai','菠':'bo','芹':'qin','蒜':'suan','葱':'cong','姜':'jiang','豆':'dou','腐':'fu','米':'mi','面':'mian',
    '饭':'fan','粥':'zhou','汤':'tang','炒':'chao','蒸':'zheng','煮':'zhu','炖':'dun','烤':'kao','炸':'zha','煎':'jian','拌':'ban','凉':'liang',
    '甜':'tian','酸':'suan','苦':'ku','咸':'xian','香':'xiang','鲜':'xian','麻':'ma','油':'you','盐':'yan','糖':'tang','醋':'cu','酱':'jiang',
    '水':'shui','果':'guo','蔬':'shu','花':'hua','生':'sheng','熟':'shu','小':'xiao','大':'da','丝':'si','片':'pian','块':'kuai','条':'tiao',
    '圆':'yuan','饺':'jiao','包':'bao','馒':'man','头':'tou','饼':'bing','糕':'gao','茶':'cha','奶':'nai','咖':'ka','啡':'fei',
    '汁':'zhi','酒':'jiu','饮':'yin','料':'liao','冰':'bing','热':'re','冬':'dong','瓜':'gua','南':'nan','北':'bei','胡':'hu','萝':'luo',
    '卜':'bu','藕':'ou','菇':'gu','蘑':'mo','海':'hai','带':'dai','紫':'zi','蓝':'lan','草':'cao','莓':'mei','桃':'tao','梨':'li',
    '苹':'ping','橙':'cheng','橘':'ju','柠':'ning','檬':'meng','蕉':'jiao','葡':'pu','萄':'tao','核':'he','仁':'ren',
    '香菜':'xiangcai','芫荽':'yansui','辣椒':'lajiao','包菜':'baocai','卷心菜':'juanxincai','甘蓝':'ganlan','红薯':'hongshu','地瓜':'digua',
    '玉米':'yumi','苞米':'baomi','花生':'huasheng','落花生':'luohuasheng','酸奶':'suannai','优格':'youge','牛肉':'niurou','猪肉':'zhurou',
    '鸡肉':'jirou','排骨':'paigu','豆腐':'doufu','蘑菇':'mogu','米饭':'mifan','炒饭':'chaofan','面条':'miantiao','包子':'baozi','饺子':'jiaozi'
  };
  const ALIAS_WEIGHT = 95, FULL_PINYIN_WEIGHT = 88, INITIAL_WEIGHT = 80, SUBSEQ_WEIGHT = 55, TYPO_WEIGHT = 45;
  const normCache = new Map(), initCache = new Map(), fullCache = new Map();
  function memo(cache, key, fn){
    if(cache.has(key)) return cache.get(key);
    const val = fn(); if(cache.size >= 2000) cache.clear(); cache.set(key, val);
    return val;
  }
  function normalize(text){
    const raw = String(text == null ? '' : text);
    return memo(normCache, raw, () => raw.toLowerCase()
      .replace(/[\s\u3000]+/g, ' ')
      .replace(/[，,。.;；:：!！?？、"“”'‘’()（）\[\]【】]/g, ' ')
      .trim());
  }
  function initials(text){
    const s = normalize(text);
    return memo(initCache, s, () => { let out = '';
      for(let i=0;i<s.length;i++){
        const ch = s[i];
        if(/[a-z0-9]/.test(ch)){ out += ch; continue; }
        const two = s.slice(i, i+2);
        if(two.length === 2 && PINYIN_INITIAL[two]){ out += PINYIN_INITIAL[two]; i++; continue; }
        if(PINYIN_INITIAL[ch]) out += PINYIN_INITIAL[ch];
      }
      return out;
    });
  }
  function fullPinyin(text){
    const s = normalize(text);
    return memo(fullCache, s, () => { let out = '';
      for(let i=0;i<s.length;i++){
        const ch = s[i];
        if(/[a-z0-9]/.test(ch)){ out += ch; continue; }
        const tri = s.slice(i, i+3);
        if(tri.length >= 2 && PINYIN_FULL[tri]){ out += PINYIN_FULL[tri]; i += 2; continue; }
        const two = s.slice(i, i+2);
        if(two.length === 2 && PINYIN_FULL[two]){ out += PINYIN_FULL[two]; i++; continue; }
        if(PINYIN_FULL[ch]) out += PINYIN_FULL[ch];
        else if(PINYIN_INITIAL[ch]) out += PINYIN_INITIAL[ch];
      }
      return out;
    });
  }
  const DEFAULT_ALIAS_PAIRS = Object.keys(DEFAULT_ALIASES).map(k => [k, (DEFAULT_ALIASES[k] || []).map(a => normalize(a))]);
  const aliasRuleCache = new Map();
  function aliasRulesForQuery(q){
    return memo(aliasRuleCache, q, () => DEFAULT_ALIAS_PAIRS.filter(pair => q.includes(pair[0]) || pair[1].includes(q)));
  }
  function isSubsequence(needle, hay){
    if(!needle) return true;
    let j = 0; for(let i=0;i<hay.length && j<needle.length;i++) if(hay[i] === needle[j]) j++;
    return j === needle.length;
  }
  function typoDistance(a, b){
    a = String(a || ''); b = String(b || ''); const m = a.length, n = b.length;
    if(!m) return n; if(!n) return m;
    let prev = Array.from({length:n+1}, (_,i)=>i);
    for(let i=1;i<=m;i++){ const cur = [i]; for(let j=1;j<=n;j++) cur[j] = Math.min(prev[j]+1, cur[j-1]+1, prev[j-1] + (a[i-1] === b[j-1] ? 0 : 1)); prev = cur; }
    return prev[n];
  }
  function withinDistance(a, b, maxDist){
    const m = a.length, n = b.length, d = m - n; if(d > maxDist || -d > maxDist) return false;
    if(maxDist === 1){
      if(m === n){ let c = 0; for(let i=0;i<m;i++) if(a[i] !== b[i] && ++c > 1) return false; return true; }
      let i = 0; while(i < Math.min(m, n) && a[i] === b[i]) i++;
      return (m > n ? a.slice(i+1) : a.slice(i)) === (m > n ? b.slice(i) : b.slice(i+1));
    }
    let prev = new Array(n + 1); for(let j=0;j<=n;j++) prev[j] = j;
    for(let i=1;i<=m;i++){ const cur = [i]; let min = i; for(let j=1;j<=n;j++){ const v = Math.min(prev[j]+1, cur[j-1]+1, prev[j-1] + (a[i-1] === b[j-1] ? 0 : 1)); cur[j] = v; if(v < min) min = v; } if(min > maxDist) return false; prev = cur; }
    return prev[n] <= maxDist;
  }
  const termCache = new Map();
  function expandTerms(query, aliases){
    const q = normalize(query); if(!q) return [];
    const cached = !aliases || !Object.keys(aliases).length;
    if(cached && termCache.has(q)) return termCache.get(q).slice();
    const set = new Set([q]);
    const merged = Object.assign({}, DEFAULT_ALIASES, aliases || {});
    Object.keys(merged).forEach(k=>{
      if(q.includes(k)) (merged[k] || []).forEach(a=>{ const v = normalize(a); if(v) set.add(v); });
    });
    const fp = fullPinyin(q);
    if(fp && fp !== q) set.add(fp);
    const ini = initials(q);
    if(ini && ini !== q) set.add(ini);
    const out = Array.from(set).slice(0, 16);
    if(cached){ if(termCache.size >= 2000) termCache.clear(); termCache.set(q, out); }
    return out;
  }
  function cjkFuzzyHit(text, query){
    if(!/^[\u4e00-\u9fa5]{2,}$/.test(query) || query.length > 8) return false;
    const t = normalize(text).replace(/ /g, '');
    if(t.length < query.length) return false;
    const maxDist = query.length >= 5 ? 2 : 1, qlen = query.length;
    for(let i=0;i<=t.length-qlen;i++) if(withinDistance(query, t.slice(i, i+qlen), maxDist)) return true;
    return false;
  }
  function matchOne(text, term, originalQuery){
    const t = normalize(text);
    const q = normalize(term);
    if(!q) return true;
    if(t.includes(q)) return true;
    const fp = fullPinyin(t);
    if(/^[a-z0-9]+$/.test(q) && (fp.includes(q) || initials(t).includes(q))) return true;
    if(q.length >= 3 && isSubsequence(q, t)) return true;
    if(q.length >= 4){
      const tokens = t.split(' ').filter(Boolean);
      const maxDist = q.length >= 8 ? 2 : 1;
      if(tokens.some(tok=>tok.length >= 2 && withinDistance(q, tok, maxDist))) return true;
    }
    if(cjkFuzzyHit(t, q) || (originalQuery && originalQuery !== q && cjkFuzzyHit(t, originalQuery))) return true;
    return false;
  }
  function matchText(text, query, aliases){
    const q = normalize(query);
    const terms = expandTerms(query, aliases);
    if(!terms.length) return true;
    return terms.some(term=>matchOne(text, term, q));
  }
  function scoreDetailed(text, query, aliases){
    const q = normalize(query); if(!q) return { score: 0, reason: 'empty' };
    const t = normalize(text); if(!t) return { score: 0, reason: 'none' };
    if(t === q) return { score: 130, reason: 'exact' };
    if(t.startsWith(q)) return { score: 120, reason: 'prefix' };
    if(t.includes(q)) return { score: 110, reason: 'contains' };
    /* 别名权重：手动/默认别名命中低于直接匹配，高于拼音与容错 */
    const hasCustomAliases = aliases && typeof aliases === 'object' && Object.keys(aliases).length > 0;
    if(!hasCustomAliases){
      for(const pair of aliasRulesForQuery(q)){
        const k = pair[0], avs = pair[1];
        if(q.includes(k)){
          for(const av of avs){ if(av && (t === av || t.includes(av))) return { score: ALIAS_WEIGHT, reason: 'alias' }; }
        }
        if(t.includes(k) && avs.some(av => av === q)) return { score: ALIAS_WEIGHT, reason: 'alias' };
      }
    }else{
      const merged = Object.assign({}, DEFAULT_ALIASES, aliases || {});
      for(const k of Object.keys(merged)){
        if(q.includes(k)){
          for(const a of (merged[k] || [])){
            const av = normalize(a);
            if(av && (t === av || t.includes(av))) return { score: ALIAS_WEIGHT, reason: 'alias' };
          }
        }
        if(t.includes(k) && merged[k] && merged[k].some(a=>normalize(a) === q)) return { score: ALIAS_WEIGHT, reason: 'alias' };
      }
    }
    const fp = fullPinyin(t);
    if(/^[a-z0-9]+$/.test(q) && fp.includes(q)) return { score: t.startsWith(q) ? 100 : FULL_PINYIN_WEIGHT, reason: 'pinyin-full' };
    if(/^[a-z]+$/.test(q) && initials(t).includes(q)) return { score: INITIAL_WEIGHT, reason: 'pinyin-initial' };
    const terms = expandTerms(query, aliases);
    for(const term of terms){ if(term !== q && t.includes(term)) return { score: 75, reason: 'expanded' }; }
    if(q.length >= 3 && t.length >= q.length && isSubsequence(q, t)) return { score: SUBSEQ_WEIGHT, reason: 'subsequence' };
    if(matchOne(t, q, q)) return { score: TYPO_WEIGHT, reason: 'fuzzy' };
    return { score: 0, reason: 'none' };
  }
  function scoreText(text, query, aliases){
    return scoreDetailed(text, query, aliases).score;
  }
  function mergeRecent(list, query, max){
    const q = String(query || '').trim();
    const raw = Array.isArray(list) ? list.filter(Boolean) : [];
    const arr = [], seen = new Set();
    raw.forEach(x => { const k = String(x); if(!seen.has(k)){ seen.add(k); arr.push(x); } });
    if(!q) return arr.slice(0, Math.max(1, Number(max) || 8));
    return [q].concat(arr.filter(x=>x !== q)).slice(0, Math.max(1, Number(max) || 8));
  }
  window.MenuSearch = {
    PINYIN_INITIAL: PINYIN_INITIAL,
    DEFAULT_ALIASES: DEFAULT_ALIASES,
    normalize: normalize,
    initials: initials,
    fullPinyin: fullPinyin,
    scoreDetailed: scoreDetailed,
    cjkFuzzyHit: cjkFuzzyHit,
    expandTerms: expandTerms,
    matchText: matchText,
    scoreText: scoreText,
    typoDistance: typoDistance,
    mergeRecent: mergeRecent
  };
})();
