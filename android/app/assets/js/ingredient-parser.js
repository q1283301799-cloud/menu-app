/* v3.169 食材文字一键识别：从粘贴文字中提取「食材名称 + 用量」，批量合并到菜品食材列表。
   纯解析函数同时供菜品编辑弹窗、菜谱文字导入与通用格式导入复用。 */
(function(){
  'use strict';
  const VERSION = '3.183';
  const MAX_ITEMS = 50;
  const MAX_NAME = 50;
  const MAX_AMOUNT = 30;
  const MAX_TEXT = 4000;

  // 单位按「长单位优先」排列，避免「千克」被「克」、「汤匙」被「匙」截断。
  const UNIT = '(?:\u5343\u514b|\u516c\u65a4|\u6beb\u514b|\u6beb\u5347|\u6c64\u5319|\u8336\u5319|\u5927\u52fa|\u5c0f\u52fa|\u4eba\u4efd|\u514b|\u65a4|\u4e24|\u5347|\u4e2a|\u53ea|\u9897|\u7c92|\u679a|\u6839|\u6761|\u7247|\u5757|\u6bb5|\u74e3|\u6735|\u628a|\u68f5|\u682a|\u5934|\u5c3e|\u5f20|\u76d2|\u888b|\u5305|\u74f6|\u7f50|\u542c|\u6346|\u4e32|\u4efd|\u64ae|\u6ef4|\u7897|\u676f|\u52fa|kg|mg|ml|lb|oz|g|l|tbsp|tsp)';
  const NUM_CORE = '(?:\\d+\\s+\\d+\\s*\\/\\s*\\d+|\\d+\\s*\\/\\s*\\d+|\\d+(?:\\.\\d+)?|[\u00bd\u00bc\u00be\u2153\u2154\u215b\u215c\u215d\u215e])';
  const RANGE = NUM_CORE + '(?:\\s*[-~\uff5e\u2014\u2013\u81f3\u5230]\\s*' + NUM_CORE + ')?';
  const CN_NUM = '[\u96f6\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\u534a\u51e0]+';
  const APPROX = '(?:\u5927\u7ea6|\u5927\u6982|\u7ea6|\u8fd1)?\\s*';
  const ABSTRACT = '(?:\u9002\u91cf|\u5c11\u8bb8|\u5c11\u91cf|\u82e5\u5e72|\u4e00\u70b9|\u4e9b\u8bb8|\u914c\u91cf|\u968f\u610f|\u6309\u9700|to\\s*taste)';
  const SHARED = '(?:\u5404|\u5747|\u5206\u522b)?\\s*';
  const DIGIT_QTY = APPROX + RANGE + '(?:\\s*' + UNIT + '(?:\u534a)?)?';
  const CN_QTY = APPROX + CN_NUM + '\\s*' + UNIT + '(?:\u534a)?';
  const FULL_QTY = SHARED + '(?:' + DIGIT_QTY + '|' + CN_QTY + '|' + ABSTRACT + ')';
  const AMOUNT_ONLY_RE = new RegExp('^' + FULL_QTY + '$', 'i');
  const SUFFIX_RE = new RegExp('^(.*?)\\s+?(' + FULL_QTY + ')$', 'i');
  const ATTACHED_SUFFIX_RE = new RegExp('^(.+?)(' + SHARED + APPROX + '(?:' + RANGE + '\\s*' + UNIT + '(?:\u534a)?|' + CN_NUM + '\\s*' + UNIT + '(?:\u534a)?|' + ABSTRACT + '))$', 'i');
  const PREFIX_UNIT_RE = new RegExp('^(' + APPROX + '(?:' + RANGE + '|' + CN_NUM + ')|' + SHARED + APPROX + '(?:' + RANGE + '|' + CN_NUM + ')' + ')\\s*(' + UNIT + '(?:\u534a)?)\\s*(.+)$', 'i');
  const PREFIX_DIGIT_RE = new RegExp('^(' + APPROX + RANGE + ')\\s+?(.+)$', 'i');
  const PREFIX_ABSTRACT_RE = new RegExp('^(' + SHARED + ABSTRACT + ')\\s*(.+)$', 'i');
  const HEAD_RE = /^(?:食材准备|食材清单|食材|用料|原料|配料|辅料|调料|调味料|主料|配料表|ingredients?)\s*[:：]?\s*/i;
  const META_LINE_RE = /^(?:菜名|名称|标题|分类|菜系|步骤|做法|制作方法|烹饪步骤|制作步骤|小贴士|提示|说明|备注|贴士|技巧|火候)\s*[:：]/;
  const NOTE_HEAD_RE = /^(?:菜名|名称|标题|分类|菜系|步骤|做法|制作方法|烹饪步骤|制作步骤|小贴士|提示|说明|备注|贴士|技巧|火候|时间)$/;
  const BULLET_RE = /^\s*(?:[-*•·▪▫▶►●○◆◇]+|\d+\s*[.)、）](?!\d)|[（(]\s*\d+\s*[)）]|[①-⑳]|[一二三四五六七八九十]+[、.)）])\s*/;
  const PREP_END_RE = /\s+(?:切块|切丁|切片|切丝|切末|切碎|切段|剁碎|拍碎|打散|去皮|洗净|备用|沥干|浸泡|解冻|室温软化)$/;
  const STEP_VERB_RE = /(?:放入|加入|倒入|翻炒|捞出|沥干|腌制|搅拌|油热|下锅|出锅|盛出|煮开|小火|中火|打散|装盘|切块|切丁|切片|切丝|切段|切末|切碎|剁碎|拍碎)/;
  const STEP_LINE_RE = /^(?:第\s*[0-9一二三四五六七八九十百]+\s*步|(?:锅里|锅中|油锅|热锅|把锅|将锅|锅内)|\d+\s*[.、)）](?!\d)\s*(?:把|将|在|加入|放入|热锅|锅里|锅中|油热))/;
  const LEAD_QTY_RE = new RegExp('^(' + FULL_QTY + ')(?:\\s|[，,;；]|$)', 'i');
  const UNIT_START_RE = new RegExp('^' + UNIT, 'i');

  function T(zh){
    try{ return (typeof window !== 'undefined' && typeof window.i18nText === 'function') ? window.i18nText(zh) : zh; }
    catch(_e){ return zh; }
  }
  function Tf(zh, vars){
    let out = T(zh);
    Object.keys(vars || {}).forEach(k => { out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k])); });
    return out;
  }
  function trimStr(v){ return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  function truncate(v, n){ return String(v || '').trim().slice(0, n); }
  function normalizeInput(text){
    return String(text == null ? '' : text).slice(0, MAX_TEXT)
      .replace(/[\u200b-\u200d\ufeff]/g, '')
      .replace(/\r\n?/g, '\n')
      .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .replace(/．/g, '.')
      .replace(/／/g, '/');
  }
  function amountOnly(v){
    const s = trimStr(v).replace(/^[各均分别]\s*/, '');
    return s && AMOUNT_ONLY_RE.test(s) ? truncate(s, MAX_AMOUNT) : '';
  }
  function cleanName(v){
    let s = trimStr(v)
      .replace(/^[\s,，、;；:：\-—–·•*]+/, '')
      .replace(/[\s,，、;；:：\-—–·•*]+$/, '')
      .replace(/^的+/, '');
    if(!s) return '';
    if(HEAD_RE.test(s) && !s.replace(HEAD_RE, '').trim()) return '';
    if(!/[\u4e00-\u9fffA-Za-z0-9]/.test(s)) return '';
    return truncate(s, MAX_NAME);
  }
  function looksLikeStep(s){
    return s.length > 5 && STEP_VERB_RE.test(s) && !/\d\s*(?:克|g|kg|毫升|ml|个|只|颗|根|片|勺|杯|碗)/i.test(s);
  }
  function stripParenNotes(input){
    const notes = [];
    let out = input.replace(/[（(]([^（）()]*)[）)]/g, (_m, inner) => { notes.push(String(inner || '')); return ' '; });
    out = out.replace(/\s+/g, ' ').trim();
    return { base: out, notes };
  }
  function amountFromNotes(notes){
    for(let i = notes.length - 1; i >= 0; i--){
      const n = trimStr(notes[i]).replace(/[，,;；]/g, ' ').trim();
      const a = amountOnly(n);
      if(a) return a;
      const lead = LEAD_QTY_RE.exec(n);
      if(lead && amountOnly(lead[1])) return amountOnly(lead[1]);
    }
    return '';
  }
  function parseCore(raw){
    const original = trimStr(raw).replace(/\*\*|__/g, '');
    if(STEP_LINE_RE.test(original)) return null;
    if(/^(?:加入|放入|倒入|再加|下入|撒入|淋入|将|把)/.test(original) && STEP_VERB_RE.test(original)) return null;
    const stepLike = STEP_VERB_RE.test(original);
    let s = original.replace(BULLET_RE, '').replace(PREP_END_RE, '').trim();
    if(!s) return null;
    const head = HEAD_RE.exec(s);
    if(head){
      s = s.slice(head[0].length).trim();
      if(!s) return null;
      s = s.replace(BULLET_RE, '').trim();
    }
    s = s.replace(/[，,;；|｜]+$/g, '').trim();
    if(!s) return null;
    const pp = stripParenNotes(s);
    s = pp.base;
    if(!s) return null;
    let name = '';
    let amount = '';
    const cm = /^([^:：]{1,40})[:：]\s*(.+)$/.exec(s);
    if(cm){
      const left = cleanName(cm[1]);
      const right = trimStr(cm[2]);
      if(left && NOTE_HEAD_RE.test(left)) return null;
      if(left){
        name = left;
        amount = amountOnly(right) || amountFromNotes([right]) || amountFromNotes(pp.notes);
        if(!amount && !/[（(]/.test(right)){
          const lead = LEAD_QTY_RE.exec(right);
          if(lead) amount = amountOnly(lead[1]);
        }
        if(name && !looksLikeStep(cleanName(cm[1]) + ' ' + right)) return { name, amount };
      }
    }
    if(!amount){
      // 优先匹配末尾用量：番茄 2个 / 番茄 2个（切块）/ 盐少许 / 500克 土豆不匹配此处。
      const m = SUFFIX_RE.exec(s) || ATTACHED_SUFFIX_RE.exec(s);
      if(m){
        const n = cleanName(m[1]);
        const a = amountOnly(m[2]);
        if(n && a && !looksLikeStep(n)){ name = n; amount = a; }
      }
    }
    if(!name){
      // 再匹配开头用量：2个鸡蛋 / 500g牛肉 / 两个番茄 / 适量盐。
      const pm = PREFIX_UNIT_RE.exec(s);
      if(pm){
        const a = amountOnly(pm[1] + pm[2]);
        const n = cleanName(pm[3]);
        if(a && n && !looksLikeStep(n)){ name = n; amount = a; }
      }
    }
    if(!name){
      const pd = PREFIX_DIGIT_RE.exec(s);
      if(pd && /^[\u4e00-\u9fffA-Za-z]/.test(pd[2]) && !UNIT_START_RE.test(pd[2])){
        const a = amountOnly(pd[1]);
        const n = cleanName(pd[2]);
        if(a && n && !looksLikeStep(n)){ name = n; amount = a; }
      }
    }
    if(!name){
      const pa = PREFIX_ABSTRACT_RE.exec(s);
      if(pa){ const a = amountOnly(pa[1]); const n = cleanName(pa[2]); if(a && n && !looksLikeStep(n)){ name = n; amount = a; } }
    }
    if(!name){
      // 其余情况：整段作为食材名；去掉括号备注，若备注里带用量则补齐。
      const n = cleanName(s);
      if(!n || looksLikeStep(n)) return null;
      name = n;
      amount = amountFromNotes(pp.notes);
    }
    if(!name) return null;
    if(!amount && stepLike) return null;
    return { name: truncate(name, MAX_NAME), amount: truncate(amount, MAX_AMOUNT) };
  }
  function splitNames(part){
    return part.split(/[、\/和及与]/).map(x => trimStr(x).replace(/^[各均分别]+/, '')).filter(Boolean);
  }
  function expandShared(clause){
    // 葱、姜、蒜各适量 / 盐和胡椒各少许 / 鸡蛋、番茄各2个
    const m = /^(.{2,80}?)\s*(?:各|均|分别)\s*(.+)$/.exec(clause);
    if(!m) return null;
    const amt = amountOnly(m[2]);
    if(!amt) return null;
    const names = splitNames(m[1]);
    if(names.length < 2) return null;
    const items = names.map(cleanName).filter(Boolean);
    if(items.length < 2 || items.some(n => looksLikeStep(n))) return null;
    return items.map(n => ({ name: n, amount: amt }));
  }
  function parseClause(clause){
    const shared = expandShared(clause);
    if(shared) return shared;
    const parts = clause.split('、').map(x => trimStr(x)).filter(Boolean);
    if(parts.length <= 1){
      const one = parseCore(clause);
      return one ? [one] : [];
    }
    const parsed = parts.map(parseCore).filter(Boolean);
    if(!parsed.length) return [];
    // 「番茄、鸡蛋 2个」「葱、姜、蒜 适量」：只有最后一项带用量时，视为共享用量。
    const last = parsed[parsed.length - 1];
    if(last && last.amount && parsed.length > 1 && parsed.slice(0, -1).every(x => !x.amount && x.name.length <= 10)){
      return parsed.map(x => ({ name: x.name, amount: x.amount || last.amount }));
    }
    return parsed;
  }
  function parse(text, opts){
    const limit = Math.max(1, Math.min(200, Number(opts && opts.limit) || 200));
    const src = normalizeInput(text);
    if(!src.trim()) return [];
    const clauses = [];
    src.split(/\n+|[，,;；|｜]+/).forEach(line => {
      let s = trimStr(line);
      if(!s || META_LINE_RE.test(s)) return;
      s = s.replace(BULLET_RE, '').replace(PREP_END_RE, '').trim();
      if(!s) return;
      const h = HEAD_RE.exec(s);
      if(h){ s = s.slice(h[0].length).trim(); if(!s) return; s = s.replace(BULLET_RE, '').trim(); }
      if(s) clauses.push(s);
    });
    const out = [];
    const seen = new Map();
    for(const clause of clauses){
      const items = parseClause(clause);
      for(const it of items){
        if(!it || !it.name) continue;
        const key = it.name.toLowerCase().replace(/\s+/g, '');
        if(seen.has(key)){
          const prev = seen.get(key);
          if(!prev.amount && it.amount) prev.amount = it.amount;
          continue;
        }
        const row = { name: it.name, amount: it.amount || '' };
        seen.set(key, row);
        out.push(row);
        if(out.length >= limit) return out;
      }
    }
    return out;
  }
  function keepCost(row, raw){
    const v = raw && typeof raw === 'object' ? raw.cost : null;
    const c = typeof v === 'number' ? v : (typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : NaN);
    if(Number.isFinite(c) && c >= 0 && c <= 999999.99) row.cost = Math.round(c * 100) / 100;
    return row;
  }
  function merge(existing, incoming, limit){
    const max = Math.max(1, Math.min(MAX_ITEMS, Number(limit) || MAX_ITEMS));
    const list = (Array.isArray(existing) ? existing : []).map(x => keepCost({ name: trimStr(x && x.name).slice(0, MAX_NAME), amount: trimStr(x && x.amount).slice(0, MAX_AMOUNT) }, x)).filter(x => x.name);
    const index = new Map();
    list.forEach((x, i) => { const k = x.name.toLowerCase().replace(/\s+/g, ''); if(!index.has(k)) index.set(k, i); });
    let added = 0, updated = 0, skipped = 0, truncated = 0;
    (Array.isArray(incoming) ? incoming : []).forEach(raw => {
      const name = trimStr(raw && raw.name).slice(0, MAX_NAME);
      const amount = trimStr(raw && raw.amount).slice(0, MAX_AMOUNT);
      if(!name) return;
      const key = name.toLowerCase().replace(/\s+/g, '');
      if(index.has(key)){
        const row = list[index.get(key)];
        if(!row.amount && amount){ row.amount = amount; updated++; }
        else skipped++;
        return;
      }
      if(list.length >= max){ truncated++; return; }
      index.set(key, list.length);
      list.push(keepCost({ name, amount }, raw));
      added++;
    });
    return { list, added, updated, skipped, truncated };
  }
  function buildBox(box){
    box.innerHTML = `<div style="border:1px dashed var(--line);border-radius:10px;padding:10px;margin-bottom:8px;background:var(--card)">
      <textarea id="ingPasteText" rows="2" maxlength="${MAX_TEXT}" style="font-size:13px;margin:0 0 6px" placeholder="${esc(T('粘贴含食材的文字，如：番茄2个，鸡蛋3个；或每行一条'))}"></textarea>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <button class="btn sm" id="ingParseBtn" type="button">${esc(T('一键识别并添加'))}</button>
        <span class="hint" style="margin:0;flex:1;min-width:120px">${esc(T('自动识别食材名称和数量，支持克、个、勺、毫升等常用单位'))}</span>
      </div>
    </div>`;
  }
  function bindDishEditor(opts){
    try{
      const cfg = opts || {};
      const box = cfg.box;
      if(!box) return false;
      buildBox(box);
      const ta = box.querySelector('#ingPasteText');
      const btn = box.querySelector('#ingParseBtn');
      if(!ta || !btn) return false;
      const run = () => {
        const text = String(ta.value || '').trim();
        if(!text){ if(typeof cfg.toast === 'function') cfg.toast(T('请先粘贴或输入食材文字')); ta.focus(); return; }
        const items = parse(text);
        if(!items.length){ if(typeof cfg.toast === 'function') cfg.toast(T('没有识别到食材，请检查文字格式')); return; }
        const res = merge(typeof cfg.getList === 'function' ? cfg.getList() : [], items, MAX_ITEMS);
        if(typeof cfg.setList === 'function') cfg.setList(res.list);
        if(typeof cfg.render === 'function') cfg.render();
        if(typeof cfg.onChanged === 'function') cfg.onChanged();
        ta.value = '';
        if(typeof cfg.toast === 'function'){
          cfg.toast(Tf('识别完成：新增 {added} 条，补全 {updated} 条，跳过 {skipped} 条，超限 {truncated} 条', {
            added: res.added, updated: res.updated, skipped: res.skipped, truncated: res.truncated
          }));
        }
      };
      btn.onclick = run;
      ta.addEventListener('keydown', e => {
        if((e.ctrlKey || e.metaKey) && e.key === 'Enter'){ e.preventDefault(); run(); }
      });
      return true;
    }catch(e){
      if(typeof window.reportMenuError === 'function') window.reportMenuError('ingredient-parser', e);
      return false;
    }
  }
  window.MenuIngredientParser = {
    VERSION, MAX_ITEMS, MAX_NAME, MAX_AMOUNT, MAX_TEXT,
    parse, merge, bindDishEditor
  };
})();
