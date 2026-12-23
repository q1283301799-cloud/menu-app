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
  function normalize(text){
    return String(text == null ? '' : text).toLowerCase()
      .replace(/[\s\u3000]+/g, ' ')
      .replace(/[，,。.;；:：!！?？、"“”'‘’()（）\[\]【】]/g, ' ')
      .trim();
  }
  function initials(text){
    const s = normalize(text);
    let out = '';
    for(let i=0;i<s.length;i++){
      const ch = s[i];
      if(/[a-z0-9]/.test(ch)){ out += ch; continue; }
      const two = s.slice(i, i+2);
      if(two.length === 2 && PINYIN_INITIAL[two]){ out += PINYIN_INITIAL[two]; i++; continue; }
      if(PINYIN_INITIAL[ch]) out += PINYIN_INITIAL[ch];
    }
    return out;
  }
  function isSubsequence(needle, hay){
    if(!needle) return true;
    let j = 0;
    for(let i=0;i<hay.length && j<needle.length;i++){
      if(hay[i] === needle[j]) j++;
    }
    return j === needle.length;
  }
  function typoDistance(a, b){
    a = String(a || ''); b = String(b || '');
    const m = a.length, n = b.length;
    if(!m) return n; if(!n) return m;
    let prev = Array.from({length:n+1}, (_,i)=>i);
    for(let i=1;i<=m;i++){
      const cur = [i];
      for(let j=1;j<=n;j++){
        cur[j] = Math.min(prev[j]+1, cur[j-1]+1, prev[j-1] + (a[i-1] === b[j-1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }
  function expandTerms(query, aliases){
    const q = normalize(query);
    if(!q) return [];
    const set = new Set([q]);
    const merged = Object.assign({}, DEFAULT_ALIASES, aliases || {});
    Object.keys(merged).forEach(k=>{
      if(q.includes(k)) (merged[k] || []).forEach(a=>{ const v = normalize(a); if(v) set.add(v); });
    });
    const ini = initials(q);
    if(ini && ini !== q) set.add(ini);
    return Array.from(set).slice(0, 12);
  }
  function matchOne(text, term){
    const t = normalize(text);
    const q = normalize(term);
    if(!q) return true;
    if(t.includes(q)) return true;
    if(initials(t).includes(q) && /^[a-z]+$/.test(q)) return true;
    if(q.length >= 3 && isSubsequence(q, t)) return true;
    if(q.length >= 4){
      const tokens = t.split(' ').filter(Boolean);
      const maxDist = q.length >= 8 ? 2 : 1;
      if(tokens.some(tok=>tok.length >= 2 && typoDistance(q, tok) <= maxDist)) return true;
    }
    return false;
  }
  function matchText(text, query, aliases){
    const terms = expandTerms(query, aliases);
    if(!terms.length) return true;
    return terms.some(term=>matchOne(text, term));
  }
  function scoreText(text, query, aliases){
    const q = normalize(query);
    if(!q) return 0;
    const t = normalize(text);
    if(t.includes(q)) return 100;
    if(initials(t).includes(q) && /^[a-z]+$/.test(q)) return 80;
    const terms = expandTerms(query, aliases);
    for(const term of terms){ if(t.includes(term)) return 70; }
    if(terms.some(term=>matchOne(t, term))) return 40;
    return 0;
  }
  function mergeRecent(list, query, max){
    const q = String(query || '').trim();
    const arr = Array.isArray(list) ? list.filter(Boolean) : [];
    if(!q) return arr.slice(0, Math.max(1, Number(max) || 8));
    return [q].concat(arr.filter(x=>x !== q)).slice(0, Math.max(1, Number(max) || 8));
  }
  window.MenuSearch = {
    PINYIN_INITIAL: PINYIN_INITIAL,
    DEFAULT_ALIASES: DEFAULT_ALIASES,
    normalize: normalize,
    initials: initials,
    expandTerms: expandTerms,
    matchText: matchText,
    scoreText: scoreText,
    typoDistance: typoDistance,
    mergeRecent: mergeRecent
  };
})();
