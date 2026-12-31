/* v3.180 拆分自 app-core.js：状态校验/操作前快照/数据健康检查 */
/* =========================================================
   状态 + 数据校验 + 版本迁移
   ========================================================= */
const KEY = 'menu-app-v6';
const KEY_BACKUP = KEY + '.bak';
const KEY_CORRUPT = KEY + '.corrupt';
const BG_KEY = 'menu-app-bg'; // 兼容旧版
const THEME_KEY = 'menu-app-theme'; // 兼容旧版
const BACKUP_KEY = 'menu-app-backup-config';
const EXPORT_CFG_KEY = 'menu-app-export-config';
const SHOP_CHECK_KEY = 'menu-app-shop-checked';
const DATA_VERSION = 4; /* v3.140：schema v4（显式 schemaVersion 与备份格式对齐） */

const DEF = {
  version: DATA_VERSION,
  cats:['汤类','主食类','菜类'],
  dishes:[],
  plans:{},
  memos:[],
  diary:[],
  wallImages:[],
  books:[],
  diet:{ allergens:[], avoid:[] },
  body:{ profiles:{}, records:[] },
  dietEvents:[],
  sync:{deviceId:'',tombstones:[]},
  leftovers:[],
  cookingSession:null,
  music:[],
  pantry:[],
  pantryLog:[],
  leftoverLog:[],
  household:{ leftoverDays:2, expiryReminder:true, expiryTime:'09:00', soonDays:3 },
  cookHistory:[],
  profiles:[],
  reminders:[],
  expenses:[],
  banquets:[],
  drinks:[],
  drinkLog:[],
  priceHistory:{},
  bookBookmarks:{},
  shop:{ budget:0, prices:{} }
};

let state;
let loadError = false;
let dataLoaded = false;
let bootLayerMarker = null;
try{
  let raw = safeLS.get(KEY);
  if(!raw){
    // 兼容旧版菜单 App 的数据键，避免升级后菜品全部消失
    for(const legacyKey of ['menu-app-v5','menu-app-v4','menu-app-v3']){
      const legacy = safeLS.get(legacyKey);
      if(legacy){
        raw = legacy;
        log.info('发现旧版数据，迁移自 ' + legacyKey);
        break;
      }
    }
  }
  dataLoaded = !!raw;
  try{
    const pre = raw ? safeParseJSON(raw, null) : null;
    if(pre && pre.__idbLayered && pre.__idbLayered.version === 1 && Array.isArray(pre.__idbLayered.domains)) bootLayerMarker = pre.__idbLayered;
  }catch(e){ bootLayerMarker = null; }
  state = migrateAndValidate(raw);
  // 旧版背景/主题单独存放，顺带迁移
  try{
    if(!appCfg.bg.image){
      const oldBg = safeParseJSON(safeLS.get(BG_KEY), null);
      if(oldBg && oldBg.image){
        appCfg.bg = Object.assign({}, appCfg.bg, oldBg);
        saveCfg();
        log.info('已迁移旧版背景设置');
      }
    }
    if(appCfg.theme === 'light'){
      const oldTheme = safeLS.get(THEME_KEY);
      if(oldTheme === 'dark' || oldTheme === 'light'){
        appCfg.theme = oldTheme;
        saveCfg();
      }
    }
  }catch(e){ log.warn('旧版外观迁移失败: ' + (e.message||e)); }
}catch(e){
  log.error('加载数据异常，使用默认数据: ' + (e.message||e));
  state = clone(DEF);
  loadError = true;
}
try{ normalizeMediaStateUrls(null); }catch(e){ /* ignore */ }

/* v3.158：IndexedDB 恢复层、分层写入与按域保存队列已拆到 storage-layer.js（加载在 app-core.js 之后） */

/* =========================================================
   操作前快照：最多保留 3 份，用于误操作/坏备份回滚
   ========================================================= */
const SNAPSHOT_KEY = 'menu-app-snapshots';
const SNAPSHOT_MAX = 3;
function readSnapshots(){
  try{
    const arr = JSON.parse(safeLS.get(SNAPSHOT_KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  }catch(e){ return []; }
}
function writeSnapshots(arr){
  try{ safeLS.set(SNAPSHOT_KEY, JSON.stringify(arr.slice(0, SNAPSHOT_MAX))); }catch(e){ /* ignore */ }
  renderSnapshotInfo();
}
function pushSnapshot(tag){
  try{
    const snap = {
      t: Date.now(),
      tag: String(tag || '操作前').slice(0, 40),
      state: clone(state),
      cfg: clone(appCfg)
    };
    let arr = readSnapshots();
    arr.unshift(snap);
    arr = arr.slice(0, SNAPSHOT_MAX);
    let json = JSON.stringify(arr);
    if(json.length > 2.5 * 1024 * 1024){
      arr = arr.slice(0, 1);
      json = JSON.stringify(arr);
    }
    if(json.length > 4 * 1024 * 1024){
      log.warn('数据过大，跳过自动快照: ' + tag);
      return false;
    }
    safeLS.set(SNAPSHOT_KEY, json);
    renderSnapshotInfo();
    log.info('已创建操作前快照: ' + tag);
    return true;
  }catch(e){
    log.warn('创建快照失败: ' + (e.message || e));
    return false;
  }
}
function renderSnapshotInfo(){
  const el = $('#snapshotInfo');
  if(!el) return;
  const arr = readSnapshots();
  if(!arr.length){ el.textContent = '暂无操作前快照'; return; }
  const latest = arr[0];
  el.textContent = '最近快照：' + (latest.tag || '') + ' · ' + memoTimeText(latest.t) + ' · 共 ' + arr.length + ' 份';
}
async function restoreLatestSnapshot(){
  const arr = readSnapshots();
  if(!arr.length){ toast('暂无可用快照'); return; }
  const snap = arr[0];
  const ok = await confirmDanger('回滚最近快照',
    `将回到「${snap.tag || '操作前'}」（${memoTimeText(snap.t)}）的数据状态。当前数据会先保存为一份新快照。`,
    '确认回滚');
  if(!ok) return;
  try{
    const current = {
      t: Date.now(),
      tag: '回滚前',
      state: clone(state),
      cfg: clone(appCfg)
    };
    const rest = [current].concat(arr.slice(0, SNAPSHOT_MAX - 1));
    safeLS.set(SNAPSHOT_KEY, JSON.stringify(rest));
    state = clone(snap.state);
    appCfg = Object.assign({}, appCfg, clone(snap.cfg || {}));
    saveCfg();
    save('restore');
    if(typeof flushSave === 'function') flushSave();
    log.info('已回滚到快照: ' + (snap.tag || ''));
    toast('已回滚，正在重新加载…');
    setTimeout(()=>location.reload(), 500);
  }catch(e){
    toast('回滚失败：' + (e.message || e));
    log.error('快照回滚失败: ' + (e.message || e));
  }
}
$('#snapshotRestore').onclick = ()=>restoreLatestSnapshot();
$('#snapshotClear').onclick = async ()=>{
  const ok = await confirmDanger('清除自动快照', '将删除全部操作前快照，确定继续？', '清除');
  if(!ok) return;
  safeLS.remove(SNAPSHOT_KEY);
  renderSnapshotInfo();
  toast('快照已清除');
};

/* =========================================================
   数据健康检查：书库正文缺失、孤立正文、存储用量
   ========================================================= */
let lastHealthReport = null;
function localStorageBytes(){
  let total = 0;
  try{
    for(let i=0;i<localStorage.length;i++){
      const k = localStorage.key(i);
      total += (k ? k.length : 0) + String(localStorage.getItem(k) || '').length;
    }
  }catch(e){ /* ignore */ }
  return total * 2;
}
async function runHealthCheck(silent){
  const info = $('#healthInfo');
  try{
    const keys = await bookContentKeys();
    const textBooks = (state.books || []).filter(b=>b && b.kind !== 'pdf-images');
    const ids = new Set(textBooks.map(b=>b.id));
    const keySet = new Set(keys);
    const missing = [...ids].filter(id=>!keySet.has(id));
    const orphan = keys.filter(k=>!ids.has(k));
    const today = TimeUtil.today();
    const bodyBad = ((state.body && state.body.records) || []).filter(r=>
      !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || r.date > today || !(r.weightKg >= 20 && r.weightKg <= 300)
    ).length;
    const bodyTotal = ((state.body && state.body.records) || []).length;
    let quota = 0, usage = 0;
    try{
      if(navigator.storage && navigator.storage.estimate){
        const est = await navigator.storage.estimate();
        quota = est.quota || 0; usage = est.usage || 0;
      }
    }catch(e){ /* ignore */ }
    lastHealthReport = { missing, orphan, bodyBad, quota, usage, checkedAt:Date.now() };
    if(info){
      info.textContent = [
        '书库文字书：' + textBooks.length + ' 本',
        '正文缺失：' + missing.length + ' 本' + (missing.length ? '（' + missing.slice(0,3).map(id=>{const b=textBooks.find(x=>x.id===id); return b ? b.name : id;}).join('、') + '）' : ''),
        '孤立正文：' + orphan.length + ' 条',
        '体重记录：' + bodyTotal + ' 条' + (bodyBad ? '（异常 ' + bodyBad + ' 条）' : ''),
        'localStorage：' + fmtSize(localStorageBytes()),
        quota ? ('浏览器配额已用：' + fmtSize(usage) + ' / ' + fmtSize(quota)) : '浏览器配额：不可读',
        '错误历史：' + errorHistory.length + ' / 50',
        '自动快照：' + readSnapshots().length + ' / 3'
      ].join('\n');
    }
    if(!silent && (missing.length || orphan.length)){
      log.warn('数据自检发现问题：正文缺失 ' + missing.length + '，孤立正文 ' + orphan.length);
    }
    return lastHealthReport;
  }catch(e){
    if(info) info.textContent = '自检失败：' + (e.message || e);
    log.warn('数据自检失败: ' + (e.message || e));
    return null;
  }
}
async function repairHealth(){
  const report = lastHealthReport || await runHealthCheck(true);
  if(!report){ toast('请先运行自检'); return; }
  if(!report.missing.length && !report.orphan.length){ toast('没有需要修复的问题'); return; }
  const ok = await confirmDanger('修复数据', `将删除 ${report.orphan.length} 条孤立正文，并标记 ${report.missing.length} 本正文缺失的书。确定继续？`, '开始修复');
  if(!ok) return;
  let removed = 0;
  for(const key of report.orphan){
    try{ await deleteBookContent(key); removed++; }catch(e){ log.warn('删除孤立正文失败: ' + key); }
  }
  for(const id of report.missing){
    const book = (state.books || []).find(b=>b.id===id);
    if(book) book.missingContent = true;
  }
  save('books');
  renderBooks();
  await runHealthCheck(false);
  toast('修复完成：删除孤立正文 ' + removed + ' 条');
  log.info('数据修复完成：孤立正文 ' + removed + '，缺失标记 ' + report.missing.length);
}
$('#healthRun').onclick = ()=>runHealthCheck(false);
$('#healthRepair').onclick = ()=>repairHealth();
setTimeout(()=>{ runHealthCheck(true).catch(()=>{}); }, 2500);

