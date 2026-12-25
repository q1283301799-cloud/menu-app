/* v3.163 软件内资源文件浏览器：面包屑 / 搜索 / 排序 / 预览 / 重命名 / 移动 / 批量删除 / 导出 ZIP / 从内容定位文件。 */
(function(){
  'use strict';
  const VERSION = '3.163';
  const MAX_ROWS = 500;
  const state = { kind:'root', label:'', knownPath:'', rel:'', highlight:'', info:null, query:'', sort:'name', order:'asc', selected:new Set(), preview:null, loading:false };
  const $ = (s)=>document.querySelector(s);
  const escH = (s)=> (typeof window.esc === 'function' ? window.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])));
  const fmtB = (n)=> (typeof window.fmtSize === 'function' ? window.fmtSize(n || 0) : ((Number(n) || 0) + ' B'));
  const fmtT = (ms)=> { try{ return ms ? new Date(Number(ms)).toLocaleString() : ''; }catch(_){ return ''; } };
  const notify = (m)=>{ try{ if(typeof window.toast === 'function') window.toast(m); }catch(_){ void _; } };
  const bridge = ()=> window.AndroidBridge || null;
  const hasBridge = (name)=> !!(bridge() && typeof bridge()[name] === 'function');
  function parseJson(raw){ try{ return typeof raw === 'string' ? JSON.parse(raw) : raw; }catch(_){ return null; } }
  const ERR_TEXT = { invalid_path:'路径不合法', invalid_name:'文件名不合法', path_outside:'路径越界', dir_not_found:'目录不存在', not_found:'文件不存在', name_exists:'同名文件已存在', rename_failed:'重命名失败', target_not_dir:'目标不是文件夹', move_into_self:'不能移动到自身目录', target_exists:'目标位置已有同名文件', move_failed:'移动失败', trash_failed:'移入回收站失败', downloads_create_failed:'无法在下载目录创建文件', downloads_write_failed:'无法写入下载目录', downloads_mkdir_failed:'无法创建下载目录', mkdir_failed:'无法创建目录', browse_failed:'无法读取文件夹', export_failed:'导出失败' };
  const errText = (code)=> ERR_TEXT[String(code || '')] || String(code || '未知错误');

  function parseMediaUrl(url){
    try{
      const u = new URL(String(url || ''), location.origin);
      const p = decodeURIComponent(u.pathname || '');
      let m = /^\/media\/images\/(.+)$/.exec(p);
      if(m){ const rel = m[1]; const cut = rel.lastIndexOf('/'); return { kind:'images', rel, parentRel: cut >= 0 ? rel.slice(0, cut) : '', name: cut >= 0 ? rel.slice(cut + 1) : rel }; }
      m = /^\/media\/videos\/(.+)$/.exec(p);
      if(m){ const rel = m[1]; const cut = rel.lastIndexOf('/'); return { kind:'videos', rel, parentRel: cut >= 0 ? rel.slice(0, cut) : '', name: cut >= 0 ? rel.slice(cut + 1) : rel }; }
      m = /^\/media\/([^/]+\.(mp4|webm|mov|mkv|m4v))$/i.exec(p);
      if(m) return { kind:'videos', rel:m[1], parentRel:'', name:m[1] };
    }catch(_){ void _; }
    return null;
  }

  function open(kind, label, knownPath, rel, highlight){
    if(!hasBridge('browseAppFolder') && !hasBridge('listAppFolder')){
      notify('当前环境暂不支持浏览该文件夹，可复制路径后在文件管理器查看');
      return;
    }
    state.kind = kind || 'root'; state.label = label || '应用资源文件'; state.knownPath = knownPath || '';
    state.rel = rel || ''; state.highlight = highlight || ''; state.query = ''; state.sort = 'name'; state.order = 'asc';
    state.selected = new Set(); state.preview = null;
    load();
  }

  function fetchList(rel){
    let info = null;
    try{
      if(hasBridge('browseAppFolder')) info = parseJson(bridge().browseAppFolder(state.kind, rel || ''));
      else info = parseJson(bridge().listAppFolder(state.kind));
    }catch(e){ info = { ok:false, error:String((e && e.message) || e), files:[] }; }
    return info;
  }

  function load(rel){
    if(typeof rel === 'string') state.rel = rel;
    state.loading = true; state.selected = new Set(); state.preview = null;
    let info = fetchList(state.rel);
    state.loading = false;
    if(!info || info.ok === false){
      notify('无法打开文件夹：' + errText(info && info.error));
      info = { ok:true, key:state.kind, rel:state.rel, path:state.knownPath, files:[], breadcrumbs:[{ name:state.label || '根目录', rel:'' }], count:0, totalBytes:0 };
    }
    state.info = info;
    state.rel = info.rel || '';
    if(state.highlight){
      const hit = (info.files || []).find(f=>f.name === state.highlight || (f.rel && f.rel.endsWith('/' + state.highlight)));
      if(hit) state.preview = hit;
    }
    render();
  }

  function visibleFiles(){
    const files = Array.isArray(state.info && state.info.files) ? state.info.files.slice(0, MAX_ROWS) : [];
    const q = state.query.trim().toLowerCase();
    let out = q ? files.filter(f=>String(f.name || '').toLowerCase().includes(q)) : files;
    out.sort((a, b)=>{
      if(a.dir !== b.dir) return a.dir ? -1 : 1;
      let cmp = 0;
      if(state.sort === 'size') cmp = (Number(a.size) || 0) - (Number(b.size) || 0);
      else if(state.sort === 'mtime') cmp = (Number(a.mtime) || 0) - (Number(b.mtime) || 0);
      else cmp = String(a.name || '').toLowerCase().localeCompare(String(b.name || '').toLowerCase());
      return state.order === 'desc' ? -cmp : cmp;
    });
    return out;
  }

  function previewHtml(){
    const f = state.preview;
    if(!f) return '<p class="hint" style="margin:0">点击文件可预览；勾选后可批量删除。重命名/移动图片或视频会自动更新菜品、日记、成果墙和草稿中的引用。</p>';
    let media = '';
    if(f.url && f.kind === 'image') media = `<img src="${escH(f.url)}" alt="" style="max-width:100%;max-height:26vh;border-radius:8px;object-fit:contain;background:#000">`;
    else if(f.url && f.kind === 'video') media = `<video src="${escH(f.url)}" controls playsinline style="max-width:100%;max-height:26vh;border-radius:8px;background:#000"></video>`;
    else media = `<div style="font-size:32px">${f.dir ? '📁' : '📄'}</div>`;
    return `<div style="display:flex;gap:10px;align-items:flex-start">${media}<div style="min-width:0;flex:1"><div style="font-size:13px;font-weight:600;word-break:break-all">${escH(f.name)}</div>
      <div class="hint" style="margin:2px 0;word-break:break-all">${escH(f.path || f.rel || '')}</div>
      <div class="hint" style="margin:0">${f.dir ? '文件夹' : fmtB(f.size)}${f.mtime ? ' · ' + fmtT(f.mtime) : ''}</div></div></div>`;
  }

  function render(){
    const info = state.info || { files:[], breadcrumbs:[] };
    const crumbs = Array.isArray(info.breadcrumbs) && info.breadcrumbs.length ? info.breadcrumbs : [{ name:'根目录', rel:'' }];
    const rows = visibleFiles();
    const allChecked = rows.length > 0 && rows.every(f=>state.selected.has(f.rel));
    const listHtml = rows.length ? rows.map(f=>{
      const key = f.rel || f.name;
      const checked = state.selected.has(key) ? ' checked' : '';
      const hi = state.highlight && (f.name === state.highlight || (f.rel || '').endsWith('/' + state.highlight));
      const thumb = f.dir ? '<span style="font-size:20px">📁</span>'
        : (f.kind === 'image' && f.url ? `<img src="${escH(f.url + '?thumb=1')}" alt="" loading="lazy" style="width:40px;height:40px;object-fit:cover;border-radius:6px;background:#111" onerror="this.replaceWith(document.createTextNode('🖼️'))">`
        : (f.kind === 'video' ? '<span style="font-size:20px">🎬</span>' : '<span style="font-size:20px">📄</span>'));
      return `<div class="sf-row" data-sf-row="${escH(key)}" style="display:flex;align-items:center;gap:7px;padding:7px 4px;border-bottom:1px solid var(--line);${hi ? 'background:rgba(255,180,0,.12);border-radius:8px' : ''}">
        <input type="checkbox" data-sf-check="${escH(key)}"${checked} aria-label="选择 ${escH(f.name)}">
        ${thumb}
        <button type="button" data-sf-open="${escH(key)}" style="flex:1;min-width:0;text-align:left;background:none;border:0;color:inherit;padding:0;cursor:pointer">
          <div style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escH(f.name)}</div>
          <div class="hint" style="margin:0;font-size:11px">${f.dir ? '文件夹' : fmtB(f.size)}${f.mtime ? ' · ' + fmtT(f.mtime) : ''}${f.kind === 'image' || f.kind === 'video' ? ' · 使用中可定位' : ''}</div>
        </button>
        <button class="mini" type="button" data-sf-rename="${escH(key)}" title="重命名">改名</button>
        <button class="mini" type="button" data-sf-move="${escH(key)}" title="移动到子文件夹">移动</button>
        <button class="btn sm danger" type="button" data-sf-del="${escH(key)}">删除</button>
      </div>`;
    }).join('') : '<p class="empty">该文件夹为空或没有匹配的文件</p>';
    const html = `<h3>${escH(state.label || '应用资源文件')}</h3>
      <div class="hint" style="word-break:break-all;margin:0 0 4px">${escH(info.path || state.knownPath || '')}</div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin:0 0 6px">${crumbs.map((c, i)=>`<button class="mini" type="button" data-sf-crumb="${escH(c.rel || '')}">${escH(c.name || '根目录')}${i < crumbs.length - 1 ? ' /' : ''}</button>`).join('')}</div>
      <div class="hint" style="margin:0 0 6px">共 ${Number(info.count != null ? info.count : rows.length)} 项 · ${fmtB(info.totalBytes || 0)}${info.truncated ? ' · 仅显示前 ' + MAX_ROWS + ' 项' : ''} · 已选 <span id="sfSelectedCount">${state.selected.size}</span> 项</div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin:0 0 6px">
        <input id="sfSearch" type="search" placeholder="搜索当前文件夹…" aria-label="搜索当前文件夹" value="${escH(state.query)}" style="flex:1;min-width:120px">
        <select id="sfSort" aria-label="排序方式">
          <option value="name"${state.sort === 'name' ? ' selected' : ''}>按名称</option>
          <option value="size"${state.sort === 'size' ? ' selected' : ''}>按大小</option>
          <option value="mtime"${state.sort === 'mtime' ? ' selected' : ''}>按时间</option>
        </select>
        <button class="mini" type="button" id="sfOrder">${state.order === 'asc' ? '升序 ↑' : '降序 ↓'}</button>
      </div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin:0 0 6px">
        <button class="mini" type="button" id="sfUp">上一级</button>
        <button class="mini" type="button" id="sfRefresh">刷新</button>
        <button class="mini" type="button" id="sfCopy">复制路径</button>
        <button class="mini" type="button" id="sfOpenNative">打开系统文件夹</button>
        ${hasBridge('exportAppFolderZip') ? '<button class="mini" type="button" id="sfExport">导出为 ZIP</button>' : ''}
        <label class="hint" style="display:flex;align-items:center;gap:4px"><input type="checkbox" id="sfCheckAll"${allChecked ? ' checked' : ''}>全选</label>
        <button class="btn sm danger" type="button" id="sfBatchDel">批量删除</button>
      </div>
      <div id="sfList" style="max-height:40vh;overflow:auto;margin:0 0 6px">${listHtml}</div>
      <div id="sfPreview" class="backup-info" style="margin:0 0 6px">${previewHtml()}</div>
      <div class="actions"><button class="btn" type="button" id="sfClose">关闭</button></div>`;
    if(typeof window.openModal === 'function') window.openModal(html);
    else { const old = $('#modal'); if(old) old.innerHTML = html; }
    bind();
  }

  function findFile(key){
    const files = (state.info && state.info.files) || [];
    return files.find(f=>(f.rel || f.name) === key) || null;
  }

  function updateRefsIfNeeded(item, res){
    if(!item || !item.url || !res || !res.url || item.url === res.url) return;
    let n = 0;
    try{ if(window.MenuMediaExtras && typeof MenuMediaExtras.replaceAllRefs === 'function') n = MenuMediaExtras.replaceAllRefs(item.url, res.url); }catch(_){ void _; }
    if(n > 0) notify('已同步更新 ' + n + ' 处引用');
  }

  async function confirmBox(title, msg, okText){
    try{ if(typeof window.confirmDanger === 'function') return await window.confirmDanger(title, msg, okText || '确定'); }catch(_){ void _; }
    return window.confirm(msg || title);
  }

  async function deleteItems(items){
    if(!items.length){ notify('请先勾选要删除的文件'); return; }
    const total = items.reduce((s, f)=>s + (Number(f.size) || 0), 0);
    const ok = await confirmBox('移入回收站', `将删除 ${items.length} 个文件，约 ${fmtB(total)}。图片/视频走媒体回收站并移除引用；其他文件移入应用 trash 文件夹。确定继续？`, '移入回收站');
    if(!ok) return;
    let done = 0, failed = 0;
    for(const f of items){
      const key = f.rel || f.name;
      if(f.url && window.MenuMediaExtras && typeof MenuMediaExtras.moveToTrash === 'function'){
        try{ MenuMediaExtras.moveToTrash([f.url], { name:f.name, size:Number(f.size) || 0 }); done++; }catch(_){ failed++; }
      } else if(hasBridge('deleteAppEntry')){
        const r = parseJson(bridge().deleteAppEntry(state.kind, key));
        if(r && r.ok) done++; else failed++;
      } else failed++;
    }
    notify('已处理 ' + done + ' 项' + (failed ? '，失败 ' + failed + ' 项' : ''));
    state.highlight = ''; load();
  }

  function bind(){
    const root = $('#modal') || document;
    root.querySelectorAll('[data-sf-crumb]').forEach(b=>{ b.onclick = ()=> load(b.dataset.sfCrumb || ''); });
    root.querySelectorAll('[data-sf-row]').forEach(row=>{
      row.onclick = (e)=>{
        if(e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON')) return;
        const f = findFile(row.dataset.sfRow); if(f){ state.preview = f; const box = $('#sfPreview'); if(box) box.innerHTML = previewHtml(); }
      };
    });
    root.querySelectorAll('[data-sf-check]').forEach(c=>{
      c.onchange = ()=>{ if(c.checked) state.selected.add(c.dataset.sfCheck); else state.selected.delete(c.dataset.sfCheck); const n = $('#sfSelectedCount'); if(n) n.textContent = String(state.selected.size); };
    });
    root.querySelectorAll('[data-sf-open]').forEach(b=>{
      b.onclick = ()=>{ const f = findFile(b.dataset.sfOpen); if(!f) return; if(f.dir) load(f.rel); else { state.preview = f; state.highlight = f.name; render(); } };
    });
    root.querySelectorAll('[data-sf-rename]').forEach(b=>{
      b.onclick = ()=>{
        const f = findFile(b.dataset.sfRename); if(!f) return;
        const nn = window.prompt('输入新文件名（保留扩展名）', f.name); if(nn == null || !String(nn).trim() || nn === f.name) return;
        const r = parseJson(bridge().renameAppEntry(state.kind, f.rel || f.name, String(nn).trim()));
        if(r && r.ok){ updateRefsIfNeeded(f, r); notify('已重命名'); load(); } else notify('重命名失败：' + errText(r && r.error));
      };
    });
    root.querySelectorAll('[data-sf-move]').forEach(b=>{
      b.onclick = ()=>{
        const f = findFile(b.dataset.sfMove); if(!f) return;
        const dest = window.prompt('输入目标文件夹（相对当前分类根目录，如 wall 或 drafts；留空表示根目录）', ''); if(dest == null) return;
        const r = parseJson(bridge().moveAppEntry(state.kind, f.rel || f.name, String(dest).trim()));
        if(r && r.ok){ updateRefsIfNeeded(f, r); notify('已移动'); load(); } else notify('移动失败：' + errText(r && r.error));
      };
    });
    root.querySelectorAll('[data-sf-del]').forEach(b=>{ b.onclick = ()=>{ const f = findFile(b.dataset.sfDel); if(f) deleteItems([f]); }; });
    const search = $('#sfSearch'); if(search){
      search.oninput = ()=>{ state.query = search.value; render(); const next = $('#sfSearch'); if(next){ next.focus(); try{ next.setSelectionRange(next.value.length, next.value.length); }catch(_){ void _; } } };
    }
    const sort = $('#sfSort'); if(sort) sort.onchange = ()=>{ state.sort = sort.value; render(); };
    const orderBtn = $('#sfOrder'); if(orderBtn) orderBtn.onclick = ()=>{ state.order = state.order === 'asc' ? 'desc' : 'asc'; render(); };
    const up = $('#sfUp'); if(up) up.onclick = ()=> load((state.info && state.info.parentRel) || '');
    const refresh = $('#sfRefresh'); if(refresh) refresh.onclick = ()=> load();
    const copy = $('#sfCopy'); if(copy) copy.onclick = async ()=>{
      const p = (state.info && state.info.path) || state.knownPath || '';
      try{ if(typeof window.copyText === 'function') await window.copyText(p); else await navigator.clipboard.writeText(p); notify('已复制路径'); }catch(_){ notify('复制失败：' + p); }
    };
    const openNative = $('#sfOpenNative'); if(openNative) openNative.onclick = ()=>{
      try{ if(hasBridge('openAppFolder')) bridge().openAppFolder(state.kind); else notify('当前环境不支持打开系统文件夹'); }catch(_){ notify('无法打开文件夹'); }
    };
    const exp = $('#sfExport'); if(exp) exp.onclick = ()=>{
      exp.disabled = true; exp.textContent = '正在打包…';
      try{
        const r = parseJson(bridge().exportAppFolderZip(state.kind));
        if(r && r.ok) notify('已导出 ' + r.name + '（' + fmtB(r.size || 0) + '，' + (r.files || 0) + ' 个文件）' + (r.downloads ? ' → ' + r.downloads : (r.path ? ' → ' + r.path : '')));
        else notify('导出失败：' + errText(r && r.error));
      }catch(e){ notify('导出失败'); }
      exp.disabled = false; exp.textContent = '导出为 ZIP';
    };
    const all = $('#sfCheckAll'); if(all) all.onchange = ()=>{
      const rows = visibleFiles();
      state.selected = new Set(all.checked ? rows.map(f=>f.rel || f.name) : []);
      render();
    };
    const batch = $('#sfBatchDel'); if(batch) batch.onclick = ()=>{
      const items = Array.from(state.selected).map(findFile).filter(Boolean);
      deleteItems(items);
    };
    const close = $('#sfClose'); if(close) close.onclick = ()=>{ if(typeof window.closeModal === 'function') window.closeModal(); };
  }

  function locateUrl(url, label){
    const p = parseMediaUrl(url);
    if(!p){ notify('仅支持定位应用内图片或视频文件'); return; }
    const kindLabel = p.kind === 'images' ? '图片' : '视频';
    open(p.kind, (label ? label + ' · ' : '') + kindLabel + '文件', '', p.parentRel, p.name);
  }

  window.openStorageLocationBrowser = function(key, label, knownPath){
    open(key || 'root', label || '应用资源文件', knownPath || '');
  };
  window.MenuStorageFiles = { version: VERSION, open, locateUrl, parseMediaUrl };
})();
