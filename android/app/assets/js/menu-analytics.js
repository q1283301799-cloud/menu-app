/* v3.155 统计图表与 CSV 导出域（从 menu-modules.js 拆出） */
(function(){
  const $ = s=>document.querySelector(s);
  const localDateStr = d=>{ const x = d instanceof Date ? d : new Date(d == null ? Date.now() : d); if(isNaN(x.getTime())) return ''; return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0'); };
  const today = ()=> (window.TimeUtil && TimeUtil.today) ? TimeUtil.today() : localDateStr();
  const safe = v=>String(v == null ? '' : v);
  function rangeStart(kind){
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if(kind === 'week') d.setDate(d.getDate() - 6);
    else if(kind === 'month') d.setDate(1);
    else if(kind === 'quarter') d.setMonth(d.getMonth() - 2, 1);
    else if(kind === 'year') d.setMonth(0, 1);
    else return null;
    return localDateStr(d);
  }
  function renderAnalytics(){
    const kind = ($('#analyticsRange') && $('#analyticsRange').value) || 'month';
    const start = rangeStart(kind);
    const cooks = (state.cookHistory || []).filter(c=>!start || String(c.date) >= start);
    const summary = $('#analyticsSummary');
    if(summary){
      const rated = (state.dishes || []).filter(d=>(Number(d.rating) || 0) > 0);
      const avgTaste = rated.length ? (rated.reduce((s,d)=>s+(Number(d.rating)||0),0) / rated.length).toFixed(1) : '--';
      const expiring = (state.pantry || []).filter(p=>p.expiry && p.expiry >= today() && p.expiry <= localDateStr(Date.now()+3*86400000)).length;
      const events = (state.dietEvents || []).filter(e=>!start || localDateStr(e.timestamp) >= start);
      const purchaseCost = events.filter(e=>e.type==='purchase').reduce((s,e)=>s+(Number(e.cost)||0),0);
      const wasteCost = events.filter(e=>e.type==='discard').reduce((s,e)=>s+(Number(e.cost)||0),0);
      summary.innerHTML = `<div><b>${cooks.length}</b><small>做饭次数</small></div>
        <div><b>${new Set(cooks.map(c=>c.dishId)).size}</b><small>菜品数</small></div>
        <div><b>${avgTaste}</b><small>菜品均分</small></div>
        <div><b>${expiring}</b><small>3 天内临期</small></div>
        <div><b>¥${purchaseCost.toFixed(0)}</b><small>采购</small></div>
        <div><b>¥${wasteCost.toFixed(0)}</b><small>丢弃</small></div>`;
    }
    const byDay = {};
    cooks.forEach(c=>{ byDay[c.date] = (byDay[c.date] || 0) + 1; });
    const days = Object.keys(byDay).sort();
    const canvas = $('#analyticsChart');
    if(canvas){
      const dpr = window.devicePixelRatio || 1, width = Math.max(240, canvas.clientWidth || 320), height = 110;
      canvas.width = Math.round(width*dpr); canvas.height = Math.round(height*dpr);
      const ctx = canvas.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,width,height);
      if(!days.length){ ctx.fillStyle='rgba(128,128,128,.4)'; ctx.font='12px sans-serif'; ctx.fillText('当前范围暂无做饭记录', 12, height/2); }
      else{
        const max = Math.max(...Object.values(byDay));
        const pad = 10, w = (width-pad*2)/days.length;
        ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#c77a00';
        days.forEach((day,i)=>{
          const h = (byDay[day]/max) * (height-30);
          ctx.fillRect(pad+i*w+2, height-pad-h, Math.max(2,w-4), h);
        });
        ctx.fillStyle='rgba(128,128,128,.7)'; ctx.font='10px sans-serif';
        ctx.fillText(days[0], pad, height-1);
        ctx.fillText(days[days.length-1], width-50, height-1);
      }
    }
    const top = $('#analyticsTop');
    if(top){
      const counts = {};
      cooks.forEach(c=>{ counts[c.dishName] = (counts[c.dishName] || 0) + 1; });
      const ranked = Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,5);
      const cats = {};
      cooks.forEach(c=>{ const d = (state.dishes||[]).find(x=>x.id===c.dishId); const cat = d ? d.cat : '未分类'; cats[cat] = (cats[cat]||0)+1; });
      top.textContent = '常做：' + (ranked.map(x=>x[0]+'×'+x[1]).join('、') || '--') + ' · 菜系：' + (Object.entries(cats).map(x=>x[0]+'×'+x[1]).join('、') || '--');
    }
  }
  function exportAnalyticsCsv(){
    const kind = ($('#analyticsRange') && $('#analyticsRange').value) || 'month';
    const start = rangeStart(kind);
    const rows = [['日期','菜品','份数']].concat((state.cookHistory||[]).filter(c=>!start || String(c.date)>=start).map(c=>[c.date,c.dishName,c.servings||'']));
    const csv = '\ufeff' + rows.map(r=>r.map(v=>'"' + String(v == null ? '' : v).replace(/"/g,'""') + '"').join(',')).join('\r\n');
    const name = '饮食统计_' + today() + '.csv';
    try{
      if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){ PlatformBridge.saveFileEx(name, utf8ToBase64(csv), 'download'); toast('已提交保存 CSV'); }
      else{
        const blob = new Blob([csv], { type:'text/csv;charset=utf-8' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 1200);
      }
    }catch(e){ toast('导出失败：' + (e.message||e)); }
  }
  $('#analyticsRefresh') && ($('#analyticsRefresh').onclick = renderAnalytics);
  $('#analyticsRange') && ($('#analyticsRange').onchange = renderAnalytics);
  $('#analyticsExport') && ($('#analyticsExport').onclick = exportAnalyticsCsv);
  $('#dietEventBtn') && ($('#dietEventBtn').onclick = (e)=>{ if(typeof window.openDietEventForm==='function') window.openDietEventForm(); });

  /* ---------------- manual device sync ---------------- */

  window.MenuAnalytics = { renderAnalytics, exportAnalyticsCsv };
})();
