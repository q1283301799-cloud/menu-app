/* v3.180 拆分自 app-core.js：菜单导出/导入 */
/* =========================================================
   菜单导出 / 导入
   ========================================================= */
function planToText(date, withCat){
  const p = getPlan(date);
  const lines = [`【菜单】${date}`];
  MEALS.forEach(([k,label])=>{
    const names = p[k].map(id=>{
      const d = state.dishes.find(x=>x.id===id);
      if(!d) return null;
      return (withCat && d.cat) ? `${d.name}(${d.cat})` : d.name;
    }).filter(Boolean);
    lines.push(`${label}：${names.length ? names.join('、') : '—'}`);
  });
  return lines.join('\n');
}
const MEAL_ALIAS = [
  ['早餐','breakfast'],['早饭','breakfast'],['早上','breakfast'],['早','breakfast'],
  ['午餐','lunch'],['午饭','lunch'],['中餐','lunch'],['中午','lunch'],['中','lunch'],
  ['晚餐','dinner'],['晚饭','dinner'],['晚上','dinner'],['晚','dinner']
].sort((a,b)=>b[0].length-a[0].length);
function parseDishToken(tok){
  tok = tok.trim();
  let m = tok.match(/^(.+?)\s*[（(]\s*([^）)]+)\s*[）)]$/);
  if(m) return { name:m[1].trim(), cat:m[2].trim() };
  m = tok.match(/^\[\s*([^\]]+)\s*\]\s*(.+)$/);
  if(m) return { name:m[2].trim(), cat:m[1].trim() };
  return { name:tok, cat:'' };
}
function pushTokens(arr, s){
  s.split(/[、,，\/;；]+/).forEach(t=>{
    t = t.trim();
    if(!t || t==='—' || t==='-' || t==='无') return;
    const { name, cat } = parseDishToken(t);
    if(name) arr.push({ name, cat });
  });
}
function parsePlanText(text){
  const out = { breakfast:[], lunch:[], dinner:[] };
  let current = null;
  for(const raw of String(text||'').split(/\r?\n/)){
    const line = raw.trim();
    if(!line) continue;
    if(/^【菜单】/.test(line)) continue;
    if(/^#{1,6}\s/.test(line)) continue;
    if(/^[-=]{3,}$/.test(line)) continue;
    if(/^\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?\s*$/.test(line)) continue;

    if(!/[：:]/.test(line)){
      const bareKey = MEAL_ALIAS.find(([alias])=>{
        const clean = line.replace(/[^\u4e00-\u9fa5]/g,'');
        return clean === alias || (clean.length <= 3 && clean.endsWith(alias));
      });
      if(bareKey){ current = bareKey[1]; continue; }
      pushTokens(out[current || 'lunch'], line);
      continue;
    }

    const idx = line.search(/[：:]/);
    if(idx > 0 && idx <= 6){
      const head = line.slice(0, idx).replace(/[^\u4e00-\u9fa5]/g, '');
      let matched = false;
      for(const [alias, key] of MEAL_ALIAS){
        if(head === alias || head.endsWith(alias)){
          current = key;
          pushTokens(out[key], line.slice(idx + 1).trim());
          matched = true;
          break;
        }
      }
      if(matched) continue;
    }
    pushTokens(out[current || 'lunch'], line);
  }
  return out;
}
function applyTextImport(parsed, date, mode){
  const p = getPlan(date);
  const keys = ['breakfast','lunch','dinner'];
  if(mode === 'replace') keys.forEach(k=>p[k]=[]);
  let added = 0, created = 0;
  keys.forEach(k=>{
    (parsed[k]||[]).forEach(item=>{
      const norm = s=>String(s||'').replace(/\s/g,'');
      let d = state.dishes.find(x=>norm(x.name) === norm(item.name));
      if(!d){
        const cat = item.cat || '未分类';
        if(!state.cats.includes(cat)) state.cats.push(cat);
        d = { id: uid(), name: item.name.slice(0,100), cat, tags:[], images:[], stepImages:[], url:'', steps:'', video:null, rating:0, favorite:false, ingredients:[] };
        state.dishes.push(d);
        created++;
      }
      if(!p[k].includes(d.id)){
        p[k].push(d.id);
        added++;
      }
    });
  });
  save('plans');
  return { added, created };
}
function buildMenuBundle(date){
  const p = getPlan(date);
  const ids = new Set([...p.breakfast, ...p.lunch, ...p.dinner]);
  return {
    type: 'menu-plan-bundle',
    version: DATA_VERSION,
    exportedAt: new Date().toISOString(),
    date,
    plan: {
      breakfast: [...p.breakfast],
      lunch: [...p.lunch],
      dinner: [...p.dinner]
    },
    dishes: state.dishes.filter(d=>ids.has(d.id)).map(d=>clone(d))
  };
}
function applyMenuBundle(obj, date, mode){
  const idMap = {};
  let created = 0;
  (obj.dishes||[]).forEach(d=>{
    const fixed = validateDish(d);
    if(!fixed) return;
    let exist = state.dishes.find(x=>x.id===fixed.id)
             || state.dishes.find(x=>x.name===fixed.name && (x.cat||'')===(fixed.cat||''));
    if(exist){
      idMap[fixed.id] = exist.id;
    }else{
      const nid = uid();
      state.dishes.push({ ...clone(fixed), id: nid });
      if(fixed.cat && !state.cats.includes(fixed.cat)) state.cats.push(fixed.cat);
      idMap[fixed.id] = nid;
      created++;
    }
  });
  const src = obj.plan || {};
  const dst = getPlan(date);
  const keys = ['breakfast','lunch','dinner'];
  if(mode === 'replace') keys.forEach(k=>dst[k]=[]);
  let added = 0;
  keys.forEach(k=>{
    (src[k]||[]).forEach(id=>{
      const nid = idMap[id];
      if(nid && !dst[k].includes(nid)){ dst[k].push(nid); added++; }
    });
  });
  save('plans');
  return { added, created };
}

$('#exportBtn').onclick = ()=>{
  const date = $('#date').value || TimeUtil.today();
  const p = getPlan(date);
  if(!p.breakfast.length && !p.lunch.length && !p.dinner.length){
    toast('这天还没有菜单'); return;
  }
  openModal(`
    <h3>导出菜单</h3>
    <p class="lbl" style="margin-bottom:8px">${date}</p>
    <textarea id="expText" rows="6" style="font-family:inherit"></textarea>
    <label style="display:flex;align-items:center;gap:8px;font-size:14px;color:var(--text);margin:12px 0 0">
      <input type="checkbox" id="expWithCat"> 文本附带分类
    </label>
    <div class="actions">
      <button class="btn" id="expCopy">复制文本</button>
      <button class="btn" id="expShare">系统分享</button>
    </div>
    <p class="lbl" style="margin:22px 0 8px">或导出完整数据（含菜品图片、视频、教程）</p>
    <button class="btn primary block" id="expJson">下载 JSON 文件</button>
    <div class="actions"><button class="btn" onclick="closeModal()">关闭</button></div>
  `);
  const ta = $('#expText');
  const fill = ()=> ta.value = planToText(date, $('#expWithCat').checked);
  fill();
  $('#expWithCat').onchange = fill;
  $('#expCopy').onclick = async ()=>{
    const ok = await copyText(ta.value);
    toast(ok ? '已复制到剪贴板' : '复制失败，请长按手动复制');
  };
  $('#expShare').onclick = async ()=>{
    const text = ta.value;
    if(navigator.share){
      try{ await navigator.share({ title:'今日菜单', text }); return; }
      catch(e){ if(e && e.name === 'AbortError') return; }
    }
    const ok = await copyText(text);
    toast(ok ? '已复制，可粘贴到任意 App' : '分享不可用，请手动复制');
  };
  $('#expJson').onclick = async ()=>{
    await withLoading('导出中...', async ()=>{
      await safeRun('导出菜单', async ()=>{
        const bundle = buildMenuBundle(date);
        const json = JSON.stringify(bundle, null, 2);
        const fileName = `菜单_${date}.json`;
        const res = await withTimeout(
          writeFileSmart(fileName, json, exportDirHandle, 'export'),
          30000, '菜单导出'
        ).catch(e=>({ ok:false, error: e }));
        if(!res.ok){ toast('导出失败，请查看日志'); log.error('菜单导出失败: ' + (res.error && res.error.message || '')); return; }
        toast(res.mode === 'dir' || res.mode === 'native' ? '已写入所选文件夹' : '已下载 JSON 文件');
      });
    });
  };
};

$('#importBtn').onclick = ()=>{
  openModal(`
    <h3>导入菜单</h3>
    <p class="lbl" style="margin-bottom:8px">粘贴文本（如“早餐：番茄炒蛋”）</p>
    <textarea id="impText" rows="6" placeholder="早餐：番茄炒蛋&#10;午餐：紫菜蛋花汤、米饭&#10;晚餐：红烧肉(菜类)"></textarea>
    <label style="margin-top:14px">导入到日期
      <input type="date" id="impDate" value="${$('#date').value || TimeUtil.today()}">
    </label>
    <label>导入方式
      <select id="impMode">
        <option value="merge">合并（追加到当天已有菜单）</option>
        <option value="replace">替换（覆盖当天菜单）</option>
      </select>
    </label>
    <div class="actions">
      <button class="btn" id="impFileBtn">选 JSON 文件</button>
      <button class="btn primary" id="impGo">导入文本</button>
    </div>
    <input type="file" id="impFileInput" accept=".json,application/json" hidden>
    <div class="actions"><button class="btn" onclick="closeModal()">关闭</button></div>
  `);
  const afterImport = (msg)=>{
    renderFilterChips(); renderDishes(); renderRandChips(); renderMeals(); renderWeek();
    closeModal(); toast(msg);
    log.info(msg);
  };
  const finishBundle = (obj)=>{
    const date = $('#impDate').value || TimeUtil.today();
    const mode = $('#impMode').value;
    const r = applyMenuBundle(obj, date, mode);
    afterImport(`已导入 ${r.added} 道菜${r.created ? '，新建 ' + r.created + ' 种' : ''}`);
  };
  $('#impGo').onclick = async ()=>{
    await safeRun('导入菜单文本', async ()=>{
      const txt = $('#impText').value.trim();
      if(!txt){ toast('请先粘贴菜单文本'); return; }
      if(txt.startsWith('{') && txt.endsWith('}')){
        const obj = safeParseJSON(txt, null);
        if(obj && (obj.type === 'menu-plan-bundle' || obj.plan)){
          finishBundle(obj); return;
        }
      }
      const parsed = parsePlanText(txt);
      const total = parsed.breakfast.length + parsed.lunch.length + parsed.dinner.length;
      if(!total){ toast('没有识别到菜品，请检查格式'); return; }
      const date = $('#impDate').value || TimeUtil.today();
      const mode = $('#impMode').value;
      const r = applyTextImport(parsed, date, mode);
      afterImport(`已导入 ${r.added} 道菜${r.created ? '，新建 ' + r.created + ' 种' : ''}`);
    });
  };
  $('#impFileBtn').onclick = ()=>$('#impFileInput').click();
  $('#impFileInput').onchange = async e=>{
    const f = e.target.files[0];
    if(!f) return;
    await withLoading('导入中...', async ()=>{
      await safeRun('导入菜单文件', async ()=>{
        const text = await withTimeout(readFileAsText(f), 15000, '读取文件');
        const obj = safeParseJSON(text, null);
        if(obj && (obj.type === 'menu-plan-bundle' || (obj.plan && obj.dishes))){
          finishBundle(obj);
        }else{
          toast('无法识别的文件格式');
        }
      });
    });
    e.target.value = '';
  };
};


