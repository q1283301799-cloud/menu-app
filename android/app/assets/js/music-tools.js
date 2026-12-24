/* v3.157 拆分：背景音乐工具独立模块（app-core 减行） */
/* =========================================================
   背景音乐：10 首程序生成氛围音 + 自定义本地音频
   ========================================================= */
/* 内置音乐已移除；用户通过音乐包手动导入文件夹 */
const BUILTIN_MUSIC = [];

let musicDBPromise = null;
let musicAudio = null;
let musicUrl = null;
let musicLoadedKey = '';
let musicPlaying = false;
let musicMode = 'builtin';
let musicIndex = 0;
function currentMusicKey(){
  return musicMode === 'builtin' ? ('builtin:' + musicIndex) : ('custom:' + musicCurrentId());
}

function openMusicDB(){
  if(!window.indexedDB) return Promise.reject(new Error('当前环境不支持 IndexedDB'));
  if(musicDBPromise) return musicDBPromise;
  musicDBPromise = withTimeout(new Promise((resolve, reject)=>{
    const req = indexedDB.open('menu-music-library', 1);
    req.onupgradeneeded = ()=>{
      const db = req.result;
      if(!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath:'id' });
    };
    req.onsuccess = ()=>resolve(req.result);
    req.onerror = ()=>reject(req.error || new Error('无法打开音乐库'));
  }), 8000, '打开音乐库').catch(e=>{ musicDBPromise = null; throw e; });
  return musicDBPromise;
}
async function putMusicData(id, data, name){
  const db = await openMusicDB();
  const tx = db.transaction('tracks', 'readwrite');
  tx.objectStore('tracks').put({ id, data, name, addedAt:new Date().toISOString() });
  await new Promise((resolve, reject)=>{
    tx.oncomplete = resolve;
    tx.onerror = ()=>reject(tx.error || new Error('保存音乐失败'));
  });
}
async function getMusicData(id){
  const db = await openMusicDB();
  const tx = db.transaction('tracks', 'readonly');
  return new Promise((resolve, reject)=>{
    const req = tx.objectStore('tracks').get(id);
    req.onsuccess = ()=>resolve(req.result || null);
    req.onerror = ()=>reject(req.error || new Error('读取音乐失败'));
  });
}
async function deleteMusicData(id){
  try{
    const db = await openMusicDB();
    const tx = db.transaction('tracks', 'readwrite');
    tx.objectStore('tracks').delete(id);
    await new Promise((resolve, reject)=>{
      tx.oncomplete = resolve;
      tx.onerror = ()=>reject(tx.error || new Error('删除音乐失败'));
    });
  }catch(e){ log.warn('删除本地音乐数据失败: ' + (e.message||e)); }
}
function stopMusicSource(){
  musicPlaying = false;
  if(musicAudio){
    try{ musicAudio.pause(); }catch(e){ /* ignore */ }
    musicAudio = null;
  }
  if(musicUrl){
    try{ if(String(musicUrl).startsWith('blob:')) URL.revokeObjectURL(musicUrl); }catch(e){ /* ignore */ }
    musicUrl = null;
  }
  musicLoadedKey = '';
}
function musicMetaText(){
  if(musicMode === 'builtin') return '未内置音乐，请导入';
  const track = (state.music||[]).find(m=>m.id===musicCurrentId());
  return track ? ('本地音频 · ' + (track.format||'audio').toUpperCase() + ' · ' + fmtSize(track.size)) : '本地音频';
}
function musicCurrentId(){
  const list = state.music || [];
  return list[musicIndex] ? list[musicIndex].id : '';
}
function musicCurrentName(){
  if(musicMode === 'builtin') return BUILTIN_MUSIC[musicIndex] ? BUILTIN_MUSIC[musicIndex].name : '未选择音乐';
  const track = (state.music||[])[musicIndex];
  return track ? track.name : '本地音乐';
}
function updateMusicUI(){
  const title = $('#musicTitle');
  const meta = $('#musicMeta');
  const play = $('#musicPlay');
  if(title) title.textContent = musicCurrentName();
  if(meta) meta.textContent = musicMetaText();
  if(play) play.textContent = musicPlaying ? '⏸ 暂停' : '▶ 播放';
  renderMusicList();
  updateMusicFloat();
  if(typeof updateMediaSession === 'function') updateMediaSession();
  updateMusicLoopUI();
}
function renderMusicList(){
  const box = $('#musicList');
  if(!box) return;
  const order = musicOrder();
  if(!order.length){
    box.innerHTML = '<p class="hint">内置音乐已移除。下载音乐包后，点「选择音乐文件夹」导入即可播放。</p>';
    return;
  }
  box.innerHTML = order.map((t,i)=>{
    const pinned = (appCfg.musicPinned||[]).includes(t.key);
    return `<div class="music-item ${musicMode===t.mode&&musicIndex===t.index?'on':''}" data-music-mode="${esc(t.mode)}" data-music-index="${t.index}" data-music-key="${esc(t.key)}">
      <b>${pinned?'📌 ':''}${i+1}. ${esc(t.name)}</b><span>${t.mode==='builtin'?'内置':'本地'}</span>
    </div>`;
  }).join('');
  order.forEach((t,idx)=>{
    const el = box.children[idx];
    if(!el) return;
    el.onclick = ()=>{
      if(el._swipeMoved){ el._swipeMoved = false; return; }
      selectMusic(t.mode, t.index, true);
    };
    initMusicSwipe(el, t);
  });
}
function initMusicSwipe(el, track){
  let startX = 0, startY = 0, dx = 0, active = false;
  el.addEventListener('pointerdown', e=>{
    if(e.target.closest('button')) return;
    active = true; startX = e.clientX; startY = e.clientY; dx = 0;
    el.style.transition = 'none';
    try{ el.setPointerCapture(e.pointerId); }catch(err){ /* ignore */ }
  });
  el.addEventListener('pointermove', e=>{
    if(!active) return;
    dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if(Math.abs(dy) > Math.abs(dx) + 8){ active = false; el.style.transform = ''; el.style.transition = ''; return; }
    if(dx < 0) el.style.transform = 'translateX(' + Math.max(-64, dx) + 'px)';
  });
  const finish = ()=>{
    if(!active) return;
    active = false;
    el.style.transition = '';
    el.style.transform = '';
    if(dx < -45){
      el._swipeMoved = true;
      if(typeof navigator.vibrate === 'function') try{ navigator.vibrate(10); }catch(e){ /* ignore */ }
      openMusicActions(track);
      setTimeout(()=>{ el._swipeMoved = false; }, 400);
    }
    dx = 0;
  };
  el.addEventListener('pointerup', finish);
  el.addEventListener('pointercancel', finish);
}
function openMusicActions(track){
  const pinned = (appCfg.musicPinned||[]).includes(track.key);
  const isBuiltin = track.mode === 'builtin';
  openModal(`<h3>${esc(track.name)}</h3>
    <p class="hint" style="margin:0 0 12px">${isBuiltin?'内置曲目不能删除。':'本地曲目可删除。'}左划列表可再次打开此菜单。</p>
    <div class="actions" style="flex-wrap:wrap">
      <button class="btn" id="musicPinAction">${pinned?'取消置顶':'置顶'}</button>
      <button class="btn danger" id="musicDelAction" ${isBuiltin?'disabled':''}>删除</button>
      <button class="btn" onclick="closeModal()">取消</button>
    </div>`);
  $('#musicPinAction').onclick = ()=>{
    let list = Array.isArray(appCfg.musicPinned) ? appCfg.musicPinned.slice() : [];
    if(list.includes(track.key)) list = list.filter(k=>k!==track.key);
    else list = [track.key, ...list].slice(0,100);
    appCfg.musicPinned = list;
    saveCfg(); closeModal(); renderMusicList();
    toast(list.includes(track.key) ? '已置顶' : '已取消置顶');
  };
  $('#musicDelAction').onclick = async ()=>{
    if(isBuiltin){ toast('内置曲目不能删除'); return; }
    const item = (state.music||[])[track.index];
    if(!item){ toast('曲目不存在'); return; }
    const ok = await confirmDanger('删除音乐', '确定删除「' + item.name + '」？本地音频数据也会删除。', '删除');
    if(!ok) return;
    const wasCurrent = musicMode === 'custom' && musicCurrentId() === item.id;
    if(wasCurrent) stopMusicSource();
    state.music.splice(track.index, 1);
    appCfg.musicPinned = (appCfg.musicPinned||[]).filter(k=>k!==track.key);
    if(wasCurrent){ musicMode='builtin'; musicIndex=0; musicLoadedKey=''; }
    else if(musicMode==='custom' && musicIndex > track.index) musicIndex--;
    if(item.url && window.AndroidBridge && AndroidBridge.deleteImportedMusic){
      try{ AndroidBridge.deleteImportedMusic(item.url); }catch(e){ /* ignore */ }
    }
    await deleteMusicData(item.id);
    saveCfg(); save('music'); closeModal(); updateMusicUI(); renderMusicList();
    toast('已删除音乐');
  };
}
async function playMusic(){
  if(!BUILTIN_MUSIC.length && musicMode === 'builtin'){
    if((state.music||[]).length){ musicMode = 'custom'; musicIndex = 0; }
    else { toast('内置音乐已移除，请先选择音乐文件夹导入'); return; }
  }
  const key = currentMusicKey();
  if(musicAudio && musicLoadedKey === key){
    try{
      await musicAudio.play();
      musicPlaying = true;
      updateMusicUI();
      return;
    }catch(e){
      stopMusicSource();
    }
  }
  const track = BUILTIN_MUSIC[musicIndex];
  stopMusicSource();
  musicPlaying = false;
  try{
    if(musicMode === 'custom'){
      const item = (state.music||[])[musicIndex];
      if(!item) throw new Error('音乐不存在');
      if(item.url){
        musicUrl = new URL(item.url, location.href).href;
        musicAudio = new Audio(musicUrl);
      }else{
        const rec = await getMusicData(item.id);
        if(!rec || !rec.data) throw new Error('找不到本地音频数据，请重新添加');
        const mime = item.format === 'mp3' ? 'audio/mpeg' : item.format === 'wav' ? 'audio/wav' : item.format === 'm4a' ? 'audio/mp4' : 'audio/mpeg';
        const blob = new Blob([rec.data], { type:mime });
        musicUrl = URL.createObjectURL(blob);
        musicAudio = new Audio(musicUrl);
      }
    }else{
      if(!track || !track.file) throw new Error('内置音频不存在');
      try{
        musicUrl = new URL(track.file, location.href).href;
        if(String(musicUrl).startsWith('http')) musicUrl += '?v=' + encodeURIComponent(APP_VERSION_FALLBACK);
      }catch(e){
        musicUrl = track.file;
      }
      musicAudio = new Audio(musicUrl);
    }
    const audioEl = musicAudio;
    audioEl.preload = 'auto';
    audioEl.loop = (appCfg.musicLoopMode || 'list') === 'single';
    audioEl.volume = (+$('#musicVolume')?.value || 55) / 100;
    audioEl.onerror = ()=>{
      if(musicAudio !== audioEl) return;
      musicPlaying = false;
      updateMusicUI();
      toast('音频加载失败');
    };
    audioEl.onpause = ()=>{
      if(musicAudio !== audioEl) return;
      if(musicPlaying){
        musicPlaying = false;
        updateMusicUI();
      }
    };
    audioEl.onplay = ()=>{
      if(musicAudio !== audioEl) return;
      musicPlaying = true;
      updateMusicUI();
    };
    audioEl.onended = ()=>{
      if(musicAudio !== audioEl) return;
      if((appCfg.musicLoopMode || 'list') === 'list') stepMusic(1, true);
    };
    audioEl.load();
    await audioEl.play();
    musicLoadedKey = key;
    musicPlaying = true;
    updateMusicUI();
  }catch(e){
    toast('播放失败：' + (e.message || e));
    log.warn('音乐播放失败: ' + (e.message || e));
    stopMusicSource();
    updateMusicUI();
  }
}
function pauseMusic(){
  if(musicAudio){ try{ musicAudio.pause(); }catch(e){ /* ignore */ } }
  musicPlaying = false;
  updateMusicUI();
}
function selectMusic(mode, index, autoplay){
  musicMode = mode;
  musicIndex = Math.max(0, index);
  stopMusicSource();
  updateMusicUI();
  if(autoplay) playMusic();
}
$('#musicPlay').onclick = ()=>{
  if(musicPlaying) pauseMusic();
  else playMusic();
};
let musicShuffleHistory = [];
function musicKeyOf(mode, index){ return mode + ':' + index; }
function allMusicTracks(){
  const list = BUILTIN_MUSIC.map((t,i)=>({ mode:'builtin', index:i, name:t.name, key:'builtin:'+i }));
  (state.music||[]).forEach((m,i)=>list.push({ mode:'custom', index:i, name:m.name, key:'custom:'+m.id }));
  return list;
}
function musicOrder(){
  const all = allMusicTracks();
  const pinned = Array.isArray(appCfg.musicPinned) ? appCfg.musicPinned : [];
  const pinPos = new Map(pinned.map((k,i)=>[k,i]));
  const basePos = new Map(all.map((t,i)=>[t.key,i]));
  return all.slice().sort((a,b)=>{
    const pa = pinPos.has(a.key) ? pinPos.get(a.key) : 99999;
    const pb = pinPos.has(b.key) ? pinPos.get(b.key) : 99999;
    if(pa !== pb) return pa - pb;
    return basePos.get(a.key) - basePos.get(b.key);
  });
}
function updateMusicLoopUI(){
  const sel = $('#musicLoopMode');
  if(sel) sel.value = (appCfg.musicLoopMode || 'list') === 'single' ? 'single' : 'list';
}
$('#musicLoopMode').onchange = ()=>{
  appCfg.musicLoopMode = $('#musicLoopMode').value === 'single' ? 'single' : 'list';
  if(musicAudio) musicAudio.loop = appCfg.musicLoopMode === 'single';
  saveCfg();
  toast(appCfg.musicLoopMode === 'single' ? '已切换单曲循环' : '已切换列表循环');
};
function updateMusicShuffleUI(){
  const btn = $('#musicShuffle');
  if(!btn) return;
  btn.textContent = '随机播放：' + (appCfg.musicShuffle ? '开' : '关');
  btn.classList.toggle('primary', !!appCfg.musicShuffle);
}
function randomMusicTrack(){
  const list = allMusicTracks();
  if(list.length <= 1) return list[0] || null;
  const current = musicKeyOf(musicMode, musicIndex);
  const pool = list.filter(t=>musicKeyOf(t.mode,t.index) !== current);
  return pool[Math.floor(Math.random()*pool.length)] || list[0];
}
function stepMusic(direction, forcePlay){
  const autoplay = forcePlay === true ? true : musicPlaying;
  if(!appCfg.musicShuffle){
    const order = musicOrder();
    if(!order.length) return;
    let pos = order.findIndex(t=>t.mode===musicMode && t.index===musicIndex);
    if(pos < 0) pos = 0;
    pos = (pos + direction + order.length) % order.length;
    selectMusic(order[pos].mode, order[pos].index, autoplay);
    return;
  }
  let pick = null;
  if(direction < 0 && musicShuffleHistory.length){
    pick = musicShuffleHistory.pop();
  }
  if(!pick){
    if(direction > 0) musicShuffleHistory.push({ mode:musicMode, index:musicIndex });
    pick = randomMusicTrack();
  }
  if(!pick) return;
  musicMode = pick.mode;
  musicIndex = pick.index;
  if(musicShuffleHistory.length > 60) musicShuffleHistory = musicShuffleHistory.slice(-60);
  selectMusic(musicMode, musicIndex, autoplay);
}
$('#musicPrev').onclick = ()=>stepMusic(-1);
$('#musicNext').onclick = ()=>stepMusic(1);
$('#musicShuffle').onclick = ()=>{
  appCfg.musicShuffle = !appCfg.musicShuffle;
  musicShuffleHistory = [];
  saveCfg();
  updateMusicShuffleUI();
  toast(appCfg.musicShuffle ? '已开启随机播放' : '已关闭随机播放');
};
$('#musicVolume').oninput = ()=>{
  const percent = Math.max(0, Math.min(100, +$('#musicVolume').value || 0));
  if(musicAudio) musicAudio.volume = percent / 100;
  const info = $('#musicVolumeInfo');
  if(info) info.textContent = '软件内音量 ' + percent + '%';
};
// 系统音量变化不再回写歌曲音量；歌曲使用独立音量。
window.onNativeVolumeChanged = function(){};
let musicSleepTimer = null;
let musicMediaSessionReady = false;
function setMusicSleep(minutes){
  if(musicSleepTimer){ clearTimeout(musicSleepTimer); musicSleepTimer = null; }
  const info = $('#musicSleepInfo');
  if(!minutes){
    if(info) info.textContent = '';
    return;
  }
  if(info) info.textContent = '将在 ' + minutes + ' 分钟后暂停音乐';
  musicSleepTimer = setTimeout(()=>{
    musicSleepTimer = null;
    pauseMusic();
    if(info) info.textContent = '睡眠定时已暂停音乐';
    toast('睡眠定时：音乐已暂停');
  }, minutes * 60 * 1000);
}
$('#musicSleep').onchange = ()=>setMusicSleep(Number($('#musicSleep').value) || 0);
function updateMediaSession(){
  try{
    if(!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: musicCurrentName(),
      artist: '原创编曲',
      album: '菜单'
    });
    navigator.mediaSession.playbackState = musicPlaying ? 'playing' : 'paused';
    if(!musicMediaSessionReady){
      musicMediaSessionReady = true;
      navigator.mediaSession.setActionHandler('play', ()=>playMusic());
      navigator.mediaSession.setActionHandler('pause', ()=>pauseMusic());
      navigator.mediaSession.setActionHandler('previoustrack', ()=>$('#musicPrev').click());
      navigator.mediaSession.setActionHandler('nexttrack', ()=>$('#musicNext').click());
      navigator.mediaSession.setActionHandler('stop', ()=>pauseMusic());
    }
  }catch(e){ /* ignore */ }
}
function readAsArrayBuffer(file){
  return new Promise((resolve, reject)=>{
    const reader = new FileReader();
    reader.onload = ()=>resolve(reader.result);
    reader.onerror = ()=>reject(new Error('读取音频失败'));
    reader.readAsArrayBuffer(file);
  });
}
function arrayBufferToBase64(buffer){
  const bytes = new Uint8Array(buffer);
  let bin = '';
  const chunk = 0x8000;
  for(let i=0;i<bytes.length;i+=chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i+chunk));
  return btoa(bin);
}
async function addMusicFile(file){
  if(file.size > 20 * 1024 * 1024) throw new Error('单个音频不能超过 20MB');
  const buffer = await readAsArrayBuffer(file);
  const id = uid();
  await putMusicData(id, buffer, file.name);
  const ext = (file.name.split('.').pop() || 'audio').toLowerCase();
  const meta = {
    id, name:file.name, format:ext, size:file.size,
    path:nativeFolders.music ? nativeFolders.music + '/' + file.name : '系统下载/' + file.name,
    addedAt:new Date().toISOString()
  };
  state.music = state.music || [];
  state.music.push(meta);
  save('music');
  if(window.PlatformBridge && PlatformBridge.canSaveFileEx()){
    try{ PlatformBridge.saveFileEx(file.name, arrayBufferToBase64(buffer), 'music'); }catch(e){ log.warn('保存音乐文件失败: '+(e.message||e)); }
  }
  musicMode = 'custom';
  musicIndex = state.music.length - 1;
  stopMusicSource();
  updateMusicUI();
  toast('已添加音乐：' + file.name);
}
function setMusicImportUI(show, text){
  const btn = $('#musicCancelImport');
  const status = $('#musicImportStatus');
  if(btn) btn.style.display = show ? 'block' : 'none';
  if(status){
    status.style.display = show ? 'block' : 'none';
    if(show) status.textContent = text || '正在读取…';
  }
}
$('#musicFolder').onclick = ()=>{
  if(window.AndroidBridge && AndroidBridge.pickMusicFolder){
    setMusicImportUI(true, '正在选择文件夹…');
    toast('请选择音乐文件夹，正在读取…');
    try{ AndroidBridge.pickMusicFolder(); }catch(e){ setMusicImportUI(false); toast('无法打开文件夹选择器'); }
  }else{
    toast('当前环境不支持文件夹读取');
  }
};
$('#musicCancelImport').onclick = ()=>{
  try{
    if(window.AndroidBridge && AndroidBridge.cancelMusicImport){
      AndroidBridge.cancelMusicImport();
      setMusicImportUI(true, '正在取消…');
    }
  }catch(e){ /* ignore */ }
};
window.onNativeMusicImportProgress = function(count, name){
  setMusicImportUI(true, '正在导入第 ' + (Number(count) + 1) + ' 首' + (name ? '：' + name : '') + '…');
};
window.onNativeMusicImportCancelled = function(){
  setMusicImportUI(false);
  toast('已取消音乐导入');
  log.info('用户取消音乐文件夹导入');
};
window.onNativeMusicFolderImported = function(json){
  setMusicImportUI(false);
  try{
    const files = JSON.parse(json || '[]');
    if(!Array.isArray(files) || !files.length){
      toast('文件夹里没有找到音频文件');
      return;
    }
    state.music = Array.isArray(state.music) ? state.music : [];
    let added = 0;
    files.forEach(f=>{
      if(!f || !f.url) return;
      const name = String(f.name || '导入音乐').slice(0,120);
      const size = Number(f.size) || 0;
      if(state.music.some(m=>m.url===f.url || (m.name===name && Number(m.size)===size))) return;
      if(state.music.length >= 100) return;
      state.music.push({
        id:uid(), name, format:String(f.format||'mp3').slice(0,12),
        size, path:String(f.url), url:String(f.url), addedAt:new Date().toISOString()
      });
      added++;
    });
    save('music');
    if(added){
      musicMode = 'custom';
      musicIndex = state.music.length - added;
      stopMusicSource();
      updateMusicUI();
      toast('已导入 ' + added + ' 首音乐');
      log.info('从文件夹导入音乐: ' + added + ' 首');
    }else{
      toast('没有新增音乐（可能已在列表中）');
    }
  }catch(e){
    toast('音乐文件夹导入失败');
    log.error('音乐文件夹导入失败: ' + (e.message||e));
  }
};
$('#musicAdd').onclick = ()=>$('#musicFile').click();
$('#musicFile').onchange = async e=>{
  const files = [...(e.target.files || [])];
  e.target.value = '';
  for(const f of files){
    try{ await addMusicFile(f); }
    catch(err){ toast('添加失败：' + (err.message || err)); }
  }
};
function updateMusicDirInfo(){
  const el = $('#musicDirInfo');
  if(el){
    el.textContent = nativeFolders.music
      ? '音乐原文件保存到：' + nativeFolders.music
      : '未选择保存目录：音乐原文件保存到系统下载目录';
  }
}
$('#musicPickDir').onclick = ()=>{
  if(hasNativeFolderApi()){
    try{ PlatformBridge.pickFolder('music'); }catch(e){ toast('无法打开文件夹选择器'); }
  }else{
    toast('当前环境不支持选择文件夹');
  }
};

/* 浮动唱片播放器：拖动、点击播放/暂停、位置持久化 */
let musicFloatMoved = false;
let musicFloatDrag = null;

function musicFloatClamp(x, y){
  const w = 68, h = 86;
  return {
    x: Math.max(4, Math.min(window.innerWidth - w - 4, x)),
    y: Math.max(8, Math.min(window.innerHeight - h - 8, y))
  };
}
function updateMusicFloat(){
  const box = $('#musicFloat');
  if(!box) return;
  const hasTracks = BUILTIN_MUSIC.length > 0 || (state.music || []).length > 0;
  if(!hasTracks){
    box.style.display = 'none';
    return;
  }
  box.style.display = appCfg.musicFloatVisible === false ? 'none' : 'flex';
  box.classList.toggle('playing', !!musicPlaying);
  const icon = $('#musicFloatIcon');
  if(icon) icon.textContent = musicPlaying ? '⏸' : '▶';
  const label = $('#musicFloatTitle');
  if(label) label.textContent = musicCurrentName();
  const show = $('#musicFloatShow');
  if(show) show.style.display = appCfg.musicFloatVisible === false ? 'block' : 'none';
  const pos = appCfg.musicFloatPos;
  if(pos && isFinite(pos.x) && isFinite(pos.y)){
    const c = musicFloatClamp(Number(pos.x), Number(pos.y));
    box.style.left = c.x + 'px';
    box.style.top = c.y + 'px';
  }else if(!box.style.left){
    const c = musicFloatClamp(window.innerWidth - 86, window.innerHeight - 170);
    box.style.left = c.x + 'px';
    box.style.top = c.y + 'px';
  }
}
function hideMusicFloat(){
  appCfg.musicFloatVisible = false;
  saveCfg();
  updateMusicFloat();
}
$('#musicFloatClose').onclick = (e)=>{
  e.stopPropagation();
  hideMusicFloat();
};
$('#musicFloatShow').onclick = ()=>{
  appCfg.musicFloatVisible = true;
  saveCfg();
  updateMusicFloat();
};
$('#musicFloat').addEventListener('click', (e)=>{
  if(e.target && e.target.closest && e.target.closest('#musicFloatClose')) return;
  if(musicFloatMoved){ musicFloatMoved = false; return; }
  if(musicPlaying) pauseMusic();
  else playMusic();
});
(function initMusicFloatDrag(){
  const box = $('#musicFloat');
  if(!box) return;
  updateMusicFloat();
  box.addEventListener('pointerdown', e=>{
    if(e.target && e.target.closest && e.target.closest('#musicFloatClose')) return;
    musicFloatMoved = false;
    const rect = box.getBoundingClientRect();
    musicFloatDrag = { id:e.pointerId, dx:e.clientX - rect.left, dy:e.clientY - rect.top, sx:e.clientX, sy:e.clientY, moved:false };
    try{ box.setPointerCapture(e.pointerId); }catch(err){ /* ignore */ }
    box.style.cursor = 'grabbing';
  });
  box.addEventListener('pointermove', e=>{
    if(!musicFloatDrag || musicFloatDrag.id !== e.pointerId) return;
    const dx = Math.abs(e.clientX - musicFloatDrag.sx);
    const dy = Math.abs(e.clientY - musicFloatDrag.sy);
    if(dx > 5 || dy > 5) musicFloatDrag.moved = true;
    if(!musicFloatDrag.moved) return;
    musicFloatMoved = true;
    const c = musicFloatClamp(e.clientX - musicFloatDrag.dx, e.clientY - musicFloatDrag.dy);
    box.style.left = c.x + 'px';
    box.style.top = c.y + 'px';
  });
  function finish(e){
    if(!musicFloatDrag) return;
    if(musicFloatDrag.moved){
      const rect = box.getBoundingClientRect();
      appCfg.musicFloatPos = { x:rect.left, y:rect.top };
      saveCfg();
      setTimeout(()=>{ musicFloatMoved = false; }, 350);
    }
    musicFloatDrag = null;
    box.style.cursor = 'grab';
    try{ box.releasePointerCapture(e.pointerId); }catch(err){ /* ignore */ }
  }
  box.addEventListener('pointerup', finish);
  box.addEventListener('pointercancel', finish);
  window.addEventListener('resize', ()=>{
    if(appCfg.musicFloatVisible === false) return;
    const rect = box.getBoundingClientRect();
    const c = musicFloatClamp(rect.left, rect.top);
    box.style.left = c.x + 'px';
    box.style.top = c.y + 'px';
  });
})();
