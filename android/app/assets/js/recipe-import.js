'use strict';
/* Menu App v3.154 通用格式导入：CSV / Markdown / JSON 菜谱，带字段映射预览、重复检测、失败行报告 */
(function(){
  'use strict';
  const HEADER_MAP = {
    name: ['name','菜名','名称','菜品','title','dish'], cat: ['cat','category','分类','类别'], tags: ['tags','tag','标签'],
    ingredients: ['ingredients','ingredient','食材','配料','原料'], steps: ['steps','step','做法','步骤','烹饪步骤','制作方法'],
    cookMinutes: ['cookminutes','cook_minutes','time','耗时','时间','分钟','烹饪时间'], difficulty: ['difficulty','难度'],
    servings: ['servings','serving','份量','分量','人数'], url: ['url','link','链接','来源链接']
  };
  let pending = null;
  let lastReport = null;
  function info(text){
    const el = document.getElementById('bulkImportInfo');
    if(el) el.textContent = text;
  }
  function toastSafe(text){ if(typeof toast === 'function') toast(text); else info(text); }
  function S(){ return window.MenuSanitize || { truncate:(s,n)=>String(s||'').slice(0,n||200), escapeHtml:s=>String(s||'') }; }
  function normalizeHeader(h){ return String(h || '').trim().toLowerCase().replace(/[\s_-]+/g, ''); }
  function mapHeader(h){
    const n = normalizeHeader(h);
    for(const key of Object.keys(HEADER_MAP)){
      if(HEADER_MAP[key].some(x=>normalizeHeader(x) === n)) return key;
    }
    return '';
  }
  function parseCsvRows(text){
    const src = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const rows = []; let row = []; let cur = ''; let inQuote = false;
    for(let i=0;i<src.length;i++){
      const ch = src[i];
      if(inQuote){
        if(ch === '"'){
          if(src[i+1] === '"'){ cur += '"'; i++; }
          else inQuote = false;
        }else cur += ch;
      }else{
        if(ch === '"'){ inQuote = true; }
        else if(ch === ','){ row.push(cur); cur = ''; }
        else if(ch === '\n'){ row.push(cur); cur = ''; if(row.some(x=>String(x).trim() !== '')) rows.push(row); row = []; }
        else cur += ch;
      }
    }
    if(cur.length || row.length){ row.push(cur); if(row.some(x=>String(x).trim() !== '')) rows.push(row); }
    return rows;
  }
  function splitList(value){
    return String(value || '').split(/[|｜;；\n]+/).map(x=>String(x).trim()).filter(Boolean);
  }
  function parseIngredients(value){
    return splitList(value).map(part=>{
      const s = String(part || '').trim();
      if(!s) return null;
      const m = /^(.{1,50}?)(?:\s+|[:：]\s*)(.{1,30})$/.exec(s);
      if(m) return { name: S().truncate(m[1], 50), amount: S().truncate(m[2], 30) };
      return { name: S().truncate(s, 50), amount: '' };
    }).filter(Boolean).slice(0, 50);
  }
  function parseCsv(text){
    const rows = parseCsvRows(text);
    if(rows.length < 2) throw new Error('CSV 至少需要表头和一行数据');
    const headers = rows[0];
    const mapping = headers.map(mapHeader);
    if(mapping.indexOf('name') < 0) throw new Error('CSV 缺少菜名列（name / 菜名 / 名称）');
    const dishes = []; const errors = []; const samples = [];
    for(let r=1;r<rows.length;r++){
      const row = rows[r];
      const rec = {};
      mapping.forEach((key, i)=>{ if(key) rec[key] = row[i] != null ? String(row[i]).trim() : ''; });
      if(!rec.name){ errors.push({ row: r + 1, reason: '缺少菜名' }); continue; }
      const dish = normalizeDishRecord(rec);
      if(!dish){ errors.push({ row: r + 1, reason: '菜名无效' }); continue; }
      dishes.push(dish);
      if(samples.length < 3) samples.push(dish);
    }
    return { format:'csv', mapping: headers.map((h,i)=>({ column:h || ('列' + (i+1)), field: mapping[i] || '忽略' })), dishes, errors, samples };
  }
  function parseMarkdown(text){
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    const sections = [];
    let cur = null;
    const hasDeep = lines.some(l=>/^\s{0,3}#{2,3}\s+/.test(l));
    const SUB_RE = /^(食材|配料|原料|ingredients?|做法|步骤|制作方法|steps?|备注|说明)\s*[:：]?$/i;
    lines.forEach(line=>{
      const h = /^\s{0,3}(#{1,3})\s+(.+?)\s*#*\s*$/.exec(line);
      if(h){
        const level = h[1].length, title = h[2].trim();
        if(SUB_RE.test(title)){
          if(cur) cur.lines.push(title);
          return;
        }
        if(level === 1 && hasDeep) return; /* 文档标题，不是菜品 */
        if(level >= 2 && cur && SUB_RE.test(String(cur.name || ''))){ cur.lines.push(line); return; }
        if(cur) sections.push(cur);
        cur = { name:title, lines:[] };
      }else if(cur){ cur.lines.push(line); }
    });
    if(cur) sections.push(cur);
    if(!sections.length){
      const first = lines.map(x=>x.trim()).find(Boolean);
      if(first) sections.push({ name:first.replace(/^#+\s*/, '').slice(0, 100), lines: lines.filter(l=>l.trim() !== first) });
    }
    const dishes = []; const errors = []; const samples = [];
    sections.forEach((sec, idx)=>{
      const rec = { name: sec.name };
      let mode = '';
      const ing = []; const step = [];
      sec.lines.forEach(raw=>{
        const line = raw.trim();
        if(!line) return;
        const meta = /^[-*]\s*(分类|类别|cat|标签|tags?|耗时|时间|cookMinutes|难度|difficulty|份量|servings|人数|链接|url|来源|来源链接)\s*[:：]\s*(.+)$/i.exec(line);
        if(meta){
          const k = mapHeader(meta[1]); if(k && k !== 'ingredients' && k !== 'steps') rec[k] = meta[2].trim();
          return;
        }
        if(/^(食材|配料|原料|ingredients?)\s*[:：]?\s*$/i.test(line)){ mode = 'ing'; return; }
        if(/^(做法|步骤|制作方法|steps?)\s*[:：]?\s*$/i.test(line)){ mode = 'step'; return; }
        if(/^[-*]\s+/.test(line) && mode !== 'step'){ ing.push(line.replace(/^[-*]\s+/, '')); return; }
        if(/^[-*]\s+/.test(line) || /^\d+[.、)]\s*/.test(line)){ step.push(line.replace(/^[-*]\s+|^\d+[.、)]\s*/, '')); return; }
        if(mode === 'step') step.push(line);
        else if(mode === 'ing') ing.push(line);
        else if(!rec.steps) step.push(line);
      });
      if(ing.length) rec.ingredients = ing.join('|');
      if(step.length) rec.steps = step.join('\n');
      if(!rec.steps && !rec.ingredients && rec.name){
        errors.push({ row: idx + 1, reason:'缺少食材或做法内容' });
        return;
      }
      const dish = normalizeDishRecord(rec);
      if(!dish){ errors.push({ row: idx + 1, reason:'菜名无效' }); return; }
      dishes.push(dish);
      if(samples.length < 3) samples.push(dish);
    });
    return { format:'markdown', mapping: [{ column:'标题 / #/##/###', field:'name' },{ column:'- 分类/标签/耗时/难度/份量/链接', field:'元数据' },{ column:'食材/配料列表', field:'ingredients' },{ column:'做法/步骤/编号列表', field:'steps' }], dishes, errors, samples };
  }
  function parseJsonRecipes(text){
    let data;
    try{ data = JSON.parse(String(text || '')); }catch(_e){ throw new Error('JSON 内容无法解析'); }
    let list = [];
    if(Array.isArray(data)) list = data;
    else if(data && Array.isArray(data.dishes)) list = data.dishes;
    else if(data && typeof data === 'object' && data.name) list = [data];
    if(!list.length) throw new Error('JSON 中没有找到菜品数组或菜谱对象');
    const dishes = []; const errors = []; const samples = [];
    list.forEach((raw, idx)=>{
      if(!raw || typeof raw !== 'object'){ errors.push({ row: idx + 1, reason:'不是菜谱对象' }); return; }
      const rec = {
        name: raw.name || raw.title || raw['菜名'] || raw['名称'] || '',
        cat: raw.cat || raw.category || raw['分类'] || '',
        tags: Array.isArray(raw.tags) ? raw.tags.join('|') : (raw.tags || raw['标签'] || ''),
        ingredients: Array.isArray(raw.ingredients) ? raw.ingredients.map(x=>typeof x === 'string' ? x : ((x && x.name || '') + (x && x.amount ? ' ' + x.amount : ''))).join('|') : (raw.ingredients || raw['食材'] || ''),
        steps: Array.isArray(raw.steps) ? raw.steps.join('\n') : (raw.steps || raw['做法'] || ''),
        cookMinutes: raw.cookMinutes || raw.time || raw['耗时'] || '',
        difficulty: raw.difficulty || raw['难度'] || '',
        servings: raw.servings || raw['份量'] || '',
        url: raw.url || raw.link || raw['链接'] || ''
      };
      const dish = normalizeDishRecord(rec);
      if(!dish){ errors.push({ row: idx + 1, reason:'缺少有效菜名' }); return; }
      dishes.push(dish);
      if(samples.length < 3) samples.push(dish);
    });
    return { format:'json', mapping: [{ column:'name / title / 菜名', field:'name' },{ column:'cat / category / 分类', field:'cat' },{ column:'tags / 标签', field:'tags' },{ column:'ingredients / 食材', field:'ingredients' },{ column:'steps / 做法', field:'steps' },{ column:'cookMinutes / 耗时', field:'cookMinutes' }], dishes, errors, samples };
  }
  function parseDifficulty(v){
    const s = String(v || '').trim().toLowerCase();
    if(/hard|难|复杂/.test(s)) return 'hard';
    if(/medium|中|一般/.test(s)) return 'medium';
    return 'easy';
  }
  function parseMinutes(v){
    const m = /(\d+(?:\.\d+)?)/.exec(String(v || ''));
    return m ? Math.max(0, Math.min(600, Math.round(Number(m[1]) || 0))) : 0;
  }
  function normalizeDishRecord(rec){
    const name = S().truncate(rec.name || '', 100).trim();
    if(!name) return null;
    return {
      name,
      cat: S().truncate(rec.cat || '未分类', 20).trim() || '未分类',
      tags: String(rec.tags || '').split(/[|｜,，、;；\s]+/).map(x=>S().truncate(x, 20).trim()).filter(Boolean).slice(0, 20),
      ingredients: Array.isArray(rec.ingredients) ? rec.ingredients : parseIngredients(rec.ingredients || ''),
      steps: S().truncate(rec.steps || '', 10000),
      cookMinutes: parseMinutes(rec.cookMinutes),
      difficulty: parseDifficulty(rec.difficulty),
      servings: Math.max(1, Math.min(20, Math.round(Number(String(rec.servings || '').replace(/[^\d.]/g, '')) || 2))),
      url: /^https?:\/\//i.test(String(rec.url || '').trim()) ? S().truncate(rec.url, 2000) : ''
    };
  }
  function detectFormat(fileName, text){
    const ext = String(fileName || '').toLowerCase().split('.').pop();
    if(ext === 'csv') return 'csv';
    if(ext === 'json') return 'json';
    if(ext === 'md' || ext === 'markdown') return 'markdown';
    const t = String(text || '').trim();
    if(t.startsWith('{') || t.startsWith('[')) return 'json';
    if(/^\s{0,3}#{1,3}\s+/.test(t)) return 'markdown';
    return 'csv';
  }
  function previewText(text, fileName){
    const format = detectFormat(fileName, text);
    let parsed;
    if(format === 'csv') parsed = parseCsv(text);
    else if(format === 'json') parsed = parseJsonRecipes(text);
    else parsed = parseMarkdown(text);
    parsed.fileName = fileName || '';
    parsed.mappingText = parsed.mapping.map(m=>`${m.column} → ${m.field}`).join('；');
    return parsed;
  }
  function importParsed(parsed, opts){
    opts = opts || {};
    if(!parsed || !Array.isArray(parsed.dishes)) throw new Error('没有可导入的菜谱');
    if(opts.dryRun) return { added: parsed.dishes.length, skipped: 0, failed: parsed.errors ? parsed.errors.length : 0, skippedItems: [], failedItems: parsed.errors || [] };
    if(!Array.isArray(state.dishes)) state.dishes = [];
    const existing = new Set(state.dishes.map(d=>String(d && d.name || '').trim().toLowerCase()).filter(Boolean));
    const added = []; const skipped = []; const failed = (parsed.errors || []).slice();
    let idx = 0;
    parsed.dishes.forEach(d=>{
      idx++;
      const key = String(d.name || '').trim().toLowerCase();
      if(!key){ failed.push({ row: idx, reason:'缺少菜名' }); return; }
      if(existing.has(key)){ skipped.push({ row: idx, name: d.name, reason:'已存在同名菜品' }); return; }
      const base = Object.assign({ id: 'imp_' + (typeof uid === 'function' ? uid() : Date.now().toString(36)) + '_' + idx, rating:0, favorite:false, cookCount:0, lastCookedAt:'', images:[], stepImages:[], bookId:'', bookName:'' }, d);
      let fixed = base;
      if(typeof validateDish === 'function'){
        try{ fixed = validateDish(base) || base; }catch(_e){ fixed = base; }
      }
      fixed.id = base.id;
      state.dishes.push(fixed); existing.add(key); added.push(fixed);
    });
    if(added.length){
      if(typeof save === 'function') save('import');
      try{ if(typeof renderDishes === 'function') renderDishes(); }catch(_e){}
    }
    lastReport = { added: added.length, skipped: skipped.length, failed: failed.length, skippedItems: skipped, failedItems: failed, fileName: parsed.fileName || '', format: parsed.format };
    return lastReport;
  }
  async function handleFile(file){
    if(!file) return null;
    if(file.size > 16 * 1024 * 1024) throw new Error('导入文件超过 16MB，请拆分后导入');
    const text = await (typeof readFileText === 'function' ? readFileText(file) : file.text());
    const parsed = previewText(text, file.name);
    pending = parsed;
    const confirmBtn = document.getElementById('bulkImportConfirm');
    if(confirmBtn) confirmBtn.disabled = !parsed.dishes.length;
    info(`格式：${parsed.format.toUpperCase()} · 识别 ${parsed.dishes.length} 道，失败 ${parsed.errors.length} 行，映射：${parsed.mappingText} · 示例：${parsed.samples.map(x=>x.name).join('、') || '无'}` + (parsed.errors.length ? ' · 失败原因：' + parsed.errors.slice(0,3).map(e=>`第 ${e.row} 行 ${e.reason}`).join('；') : ''));
    if(typeof log !== 'undefined') log.info('通用导入预览: ' + parsed.format + ' · ' + parsed.dishes.length + ' 道 · 失败 ' + parsed.errors.length);
    return parsed;
  }
  async function confirmImport(){
    if(!pending || !pending.dishes.length){ toastSafe('请先选择文件并预览'); return null; }
    const ok = await confirmDanger('导入通用格式菜谱', `将导入 ${pending.dishes.length} 道菜（${pending.format.toUpperCase()}）。同名菜品会跳过，无效行会列入报告。确定继续？`, '确认导入');
    if(!ok) return null;
    const res = importParsed(pending, { dryRun:false });
    pending = null;
    const btn = document.getElementById('bulkImportConfirm'); if(btn) btn.disabled = true;
    info(`导入完成：新增 ${res.added} 道，跳过重复 ${res.skipped} 道，失败 ${res.failed} 行` + (res.failedItems.length ? ' · 报告：' + res.failedItems.slice(0,5).map(e=>`第 ${e.row || e.index || '?'} 行 ${e.reason}`).join('；') : ''));
    toastSafe('已导入 ' + res.added + ' 道菜');
    return res;
  }
  function bindUI(){
    const pick = document.getElementById('bulkImportPick');
    const file = /** @type {HTMLInputElement} */ (document.getElementById('bulkImportFile'));
    const confirmBtn = document.getElementById('bulkImportConfirm');
    if(pick && file) pick.onclick = ()=>file.click();
    if(file) file.onchange = async ()=>{
      const f = file.files && file.files[0];
      file.value = '';
      if(!f) return;
      try{ await handleFile(f); }catch(e){ pending = null; const b = document.getElementById('bulkImportConfirm'); if(b) b.disabled = true; info('预览失败：' + (e.message || e)); toastSafe('导入预览失败：' + (e.message || e)); }
    };
    if(confirmBtn) confirmBtn.onclick = ()=>confirmImport().catch(e=>info('导入失败：' + (e.message || e)));
  }
  window.MenuRecipeImport = { parseCsv, parseMarkdown, parseJson: parseJsonRecipes, detectFormat, previewText, importParsed, handleFile, confirmImport, bindUI, lastReport:()=>lastReport };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindUI);
  else bindUI();
})();
