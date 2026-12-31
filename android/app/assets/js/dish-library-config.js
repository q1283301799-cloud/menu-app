/* v3.180 拆分自 app-core.js：菜品库导出配置 */
/* =========================================================
   菜品库导出配置
   ========================================================= */
let exportCfg = { name:'菜品库_backup' };
try {
  const raw = safeLS.get(EXPORT_CFG_KEY);
  if(raw) exportCfg = Object.assign(exportCfg, safeParseJSON(raw, {}));
}catch(e){ /* ignore */ }
function saveExportCfg(){
  safeLS.set(EXPORT_CFG_KEY, JSON.stringify(exportCfg));
}
function loadExportConfigUI(){
  if(!$('#exportName')) return;
  $('#exportName').value = exportCfg.name || '菜品库_backup';
  updateExportDirInfo();
}
$('#exportName').onchange = ()=>{ exportCfg.name = $('#exportName').value.trim() || '菜品库_backup'; saveExportCfg(); };

function buildDishBundle(){
  return {
    type: 'menu-dish-library',
    version: DATA_VERSION,
    exportedAt: new Date().toISOString(),
    cats: [...state.cats],
    dishes: state.dishes.map(d=>clone(d))
  };
}
function applyDishBundle(obj, mode){
  if(!obj || !Array.isArray(obj.dishes)) throw new Error('bad format');
  (obj.cats || []).forEach(c=>{
    if(c && typeof c === 'string' && !state.cats.includes(c)) state.cats.push(c);
  });
  let created = 0, updated = 0;
  obj.dishes.forEach(d=>{
    const fixed = validateDish(d);
    if(!fixed) return;
    const exist = state.dishes.find(x=>x.name===fixed.name && (x.cat||'')===(fixed.cat||''));
    if(exist){
      if(mode === 'replace'){
        Object.assign(exist, clone(fixed), { id: exist.id });
        updated++;
      }else{
        if(!exist.video && fixed.video) exist.video = clone(fixed.video);
        if((!exist.images || !exist.images.length) && fixed.images && fixed.images.length){
          exist.images = clone(fixed.images);
        }
        if(!Array.isArray(exist.stepImages) || !exist.stepImages.some(Boolean)){
          if(fixed.stepImages && fixed.stepImages.some(Boolean)) exist.stepImages = clone(fixed.stepImages);
        }
        if(!exist.steps && fixed.steps) exist.steps = fixed.steps;
        if(!exist.url && fixed.url) exist.url = fixed.url;
        if((!exist.tags || !exist.tags.length) && fixed.tags && fixed.tags.length){
          exist.tags = clone(fixed.tags);
        }
        if((!exist.ingredients || !exist.ingredients.length) && fixed.ingredients && fixed.ingredients.length){
          exist.ingredients = clone(fixed.ingredients);
        }
        if(!exist.rating && fixed.rating) exist.rating = fixed.rating;
        if(!exist.favorite && fixed.favorite) exist.favorite = fixed.favorite;
        updated++;
      }
    }else{
      state.dishes.push({ ...clone(fixed), id: uid() });
      created++;
    }
  });
  save('dishes');
  return { created, updated, total: state.dishes.length };
}

$('#exportWithSettings').onclick = async ()=>{
  await withLoading('导出中...', async ()=>{
    await safeRun('导出菜品库', async ()=>{
      if(!state.dishes.length){ toast('菜品库还是空的'); return; }
      const bundle = buildDishBundle();
      const json = JSON.stringify(bundle, null, 2);
      const name = (exportCfg.name || '菜品库_backup').replace(/[\\/:*?"<>|]/g, '_');
      const fileName = name.endsWith('.json') ? name : name + '.json';

      const res = await withTimeout(
        writeFileSmart(fileName, json, exportDirHandle, 'export'),
        30000, '导出写入'
      ).catch(e=>({ ok:false, error: e }));

      if(!res.ok){
        log.error('导出失败: ' + (res.error && res.error.message || ''));
        toast('导出失败，请查看日志');
        return;
      }
      const copied = await copyText(json);
      const where = res.mode === 'dir' || res.mode === 'native' ? '已写入所选文件夹' : '已下载到默认下载目录';
      toast(copied
        ? `已导出 ${state.dishes.length} 道菜（${where}），并复制到剪贴板`
        : `已导出 ${state.dishes.length} 道菜（${where}）`);
      log.info('导出菜品库: ' + fileName + ' · ' + where);
    });
  });
};

$('#importDishesBtn').onclick = ()=>{
  openModal(`
    <h3>导入菜品</h3>
    <p class="lbl" style="margin-bottom:10px">选择之前导出的菜品库 JSON 文件。</p>
    <label>导入方式
      <select id="dishMode">
        <option value="merge">合并（同名同分类补齐缺失内容）</option>
        <option value="replace">替换（同名同分类被文件覆盖）</option>
      </select>
    </label>
    <div class="actions">
      <button class="btn primary" id="dishPick">选择文件并导入</button>
    </div>
    <div class="actions"><button class="btn" onclick="closeModal()">取消</button></div>
    <input type="file" id="dishFile" accept=".json,application/json" hidden>
  `);
  $('#dishPick').onclick = ()=>$('#dishFile').click();
  $('#dishFile').onchange = async e=>{
    const f = e.target.files[0];
    if(!f) return;
    await withLoading('导入中...', async ()=>{
      await safeRun('导入菜品库', async ()=>{
        const text = await withTimeout(readFileAsText(f), 15000, '读取文件');
        const obj = safeParseJSON(text, null);
        if(!obj || (obj.type !== 'menu-dish-library' && !Array.isArray(obj.dishes))){
          toast('不是菜品库文件'); return;
        }
        const mode = $('#dishMode').value;
        const r = applyDishBundle(obj, mode);
        renderFilterChips(); renderDishes(); renderRandChips(); renderMeals(); renderWeek();
        closeModal();
        toast(`导入完成：新增 ${r.created} 道，更新 ${r.updated} 道`);
        log.info(`导入菜品库：新增 ${r.created} 道，更新 ${r.updated} 道`);
      });
    });
    e.target.value = '';
  };
};

