'use strict';
/* v3.153 拆分自 app-core.js：状态 schema 校验与历史版本迁移（safeParseJSON / validateDish / validateMemo / validateBody / migrateAndValidate），加载在 app-core 之前 */
function safeParseJSON(raw, fallback){
  if(!raw) return fallback;
  try{
    return JSON.parse(raw);
  }catch(e){
    log.error('JSON 解析失败: ' + (e.message||e));
    return fallback;
  }
}

function isRealDateStr(v){
  if(typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const y = Number(v.slice(0,4)), m = Number(v.slice(5,7)), d = Number(v.slice(8,10));
  if(m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function validateDish(d){
  if(!d || typeof d !== 'object') return null;
  if(!d.name || typeof d.name !== 'string' || !d.name.trim()) return null;
  const fixed = {
    id: typeof d.id === 'string' ? d.id.replace(/[^a-zA-Z0-9_-]/g,'').slice(0,50) : uid(),
    name: sanitizeString(d.name, 100).trim(),
    cat: sanitizeString(d.cat || '未分类', 20).trim() || '未分类',
    bookId: typeof d.bookId === 'string' ? d.bookId.replace(/[^a-zA-Z0-9_-]/g,'').slice(0,50) : '',
    bookName: sanitizeString(d.bookName || '', 100).trim(),
    tags: Array.isArray(d.tags) ? d.tags.map(t=>sanitizeString(t,20)).filter(Boolean).slice(0, 20) : [],
    images: Array.isArray(d.images)
      ? d.images.filter(x=>typeof x === 'string' && /^(data:image\/|https?:\/\/)/i.test(x)).slice(0, 20)
      : [],
    /* v3.128: 与步骤序号一一对应的步骤配图（空字符串表示该步未单独配图；旧菜谱 images[1..] 仍作为回退） */
    stepImages: (()=>{
      if(!Array.isArray(d.stepImages)) return [];
      const arr = d.stepImages.slice(0, 30).map(x=>(typeof x === 'string' && /^(data:image\/|https?:\/\/)/i.test(x)) ? x : '');
      while(arr.length && !arr[arr.length - 1]) arr.pop();
      return arr;
    })(),
    url: typeof d.url === 'string' && /^https?:\/\//i.test(d.url) ? d.url.slice(0, 2000) : '',
    steps: sanitizeString(d.steps, 10000),
    video: (()=>{
      const v = d.video;
      if(!v || typeof v !== 'object') return null;
      const url = typeof v.url === 'string' && /^https?:\/\//i.test(v.url) ? v.url.slice(0, 2000) : '';
      const data = typeof v.data === 'string' && /^data:video\//i.test(v.data) ? v.data : '';
      if(!url && !data) return null;
      const out = { name: sanitizeString(v.name || '视频', 200), size: Number.isFinite(v.size) ? v.size : 0 };
      if(url) out.url = url;
      else out.data = data;
      return out;
    })(),
    rating: Number.isFinite(d.rating) ? Math.max(0, Math.min(5, Math.round(d.rating))) : 0,
    favorite: !!d.favorite,
    servings: Number.isFinite(d.servings) ? Math.max(1, Math.min(20, Math.round(d.servings))) : 2,
    defaultServings: Number.isFinite(d.defaultServings) ? Math.max(1, Math.min(20, Math.round(d.defaultServings))) : 0,
    cookMinutes: Number.isFinite(d.cookMinutes) ? Math.max(0, Math.min(600, Math.round(d.cookMinutes))) : 0,
    difficulty: ['easy','medium','hard'].includes(d.difficulty) ? d.difficulty : 'easy',
    cookCount: Number.isFinite(d.cookCount) ? Math.max(0, Math.round(d.cookCount)) : 0,
    lastCookedAt: sanitizeString(d.lastCookedAt || '', 40),
    ingredients: Array.isArray(d.ingredients)
      ? d.ingredients
          .filter(i=>i && typeof i.name === 'string' && i.name.trim())
          .map(i=>{ const row = { name: sanitizeString(i.name,50).trim(), amount: sanitizeString(i.amount || '',30).trim() }; const v = i.cost; const c = typeof v === 'number' ? v : (typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : NaN); if(Number.isFinite(c) && c >= 0 && c <= 999999.99) row.cost = Math.round(c * 100) / 100; return row; })
          .filter(i=>i.name)
          .slice(0, 50)
      : [],
    syncAt: Number.isFinite(Number(d.syncAt)) ? Number(d.syncAt) : 0,
    syncDevice: sanitizeString(d.syncDevice || '', 40)
  };
  if(d.readOnlySource && typeof d.readOnlySource === 'object'){
    fixed.readOnlySource = {
      type: sanitizeString(d.readOnlySource.type || 'menu-pack', 20),
      version: Number(d.readOnlySource.version) || 1,
      name: sanitizeString(d.readOnlySource.name || '', 80),
      exportedAt: sanitizeString(d.readOnlySource.exportedAt || '', 40),
      importedAt: Number(d.readOnlySource.importedAt) || 0,
      readOnly: true
    };
  }
  return fixed;
}

function validateMemo(n){
  if(!n || typeof n !== 'object') return null;
  const title = sanitizeString(n.title || '无标题', 80).trim() || '无标题';
  const content = sanitizeString(n.content || '', 20000);
  const fileName = sanitizeString(n.fileName || '', 120)
    .replace(/[\\/:*?"<>|]/g, '_').trim();
  const path = sanitizeString(n.path || '', 500);
  const location = sanitizeString(n.location || '', 200);
  const uri = sanitizeString(n.uri || '', 500);
  const fontSize = ['small','normal','large','xlarge'].includes(n.fontSize) ? n.fontSize : 'normal';
  const color = ['default','red','orange','green','blue','purple'].includes(n.color) ? n.color : 'default';
  const now = Date.now();
  return {
    id: typeof n.id === 'string' && n.id.replace(/[^a-zA-Z0-9_-]/g,'')
      ? n.id.replace(/[^a-zA-Z0-9_-]/g,'').slice(0,50) : uid(),
    title,
    content,
    fileName,
    path,
    location,
    uri,
    fontSize,
    color,
    pinned: !!n.pinned,
    tags: Array.isArray(n.tags) ? n.tags.map(t=>sanitizeString(t,20)).filter(Boolean).slice(0,12) : [],
    syncAt: Number.isFinite(Number(n.syncAt)) ? Number(n.syncAt) : 0,
    syncDevice: sanitizeString(n.syncDevice || '', 40),
    createdAt: Number.isFinite(Number(n.createdAt)) ? Number(n.createdAt) : now,
    updatedAt: Number.isFinite(Number(n.updatedAt)) ? Number(n.updatedAt) : now
  };
}

function validateBody(raw){
  const out = { profiles:{}, records:[] };
  const src = raw && typeof raw === 'object' ? raw : {};
  const addProfile = (id, obj)=>{
    if(!obj || typeof obj !== 'object') return;
    const h = Number(obj.heightCm);
    if(!Number.isFinite(h) || h < 50 || h > 250) return;
    const key = sanitizeString(id || 'self', 50).replace(/[^a-zA-Z0-9_-]/g,'') || 'self';
    out.profiles[key] = { heightCm: Math.round(h * 10) / 10, heightUpdatedAt: sanitizeString(obj.heightUpdatedAt || '', 40) };
  };
  if(src.profiles && typeof src.profiles === 'object'){
    Object.keys(src.profiles).forEach(key=>addProfile(key, src.profiles[key]));
  }
  if(src.profile && typeof src.profile === 'object') addProfile('self', src.profile);
  const seen = new Set();
  (Array.isArray(src.records) ? src.records : []).forEach(r=>{
    if(!r || typeof r !== 'object') return;
    const date = String(r.date || '');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const weight = Number(r.weightKg);
    if(!Number.isFinite(weight) || weight < 20 || weight > 300) return;
    const memberId = sanitizeString(r.memberId || 'self', 50).replace(/[^a-zA-Z0-9_-]/g,'') || 'self';
    const key = memberId + '|' + date;
    if(seen.has(key)) return;
    seen.add(key);
    let recordHeight = Number(r.heightCm);
    if(!Number.isFinite(recordHeight) || recordHeight < 50 || recordHeight > 250){
      recordHeight = out.profiles[memberId] ? out.profiles[memberId].heightCm : null;
    }
    out.records.push({
      id: sanitizeString(r.id || '', 50).replace(/[^a-zA-Z0-9_-]/g,'') || uid(),
      memberId,
      date,
      weightKg: Math.round(weight * 10) / 10,
      heightCm: recordHeight,
      note: sanitizeString(r.note || '', 120),
      createdAt: sanitizeString(r.createdAt || '', 40),
      updatedAt: sanitizeString(r.updatedAt || '', 40),
      syncAt: Number.isFinite(Number(r.syncAt)) ? Number(r.syncAt) : 0,
      syncDevice: sanitizeString(r.syncDevice || '', 40)
    });
  });
  out.records.sort((a,b)=>a.date.localeCompare(b.date));
  out.records = out.records.slice(-5000);
  return out;
}

const MIGRATION_HISTORY_KEY = 'menu-migration-history';
const MIGRATION_PRE_KEY = 'menu-migration-snapshot-pre';
const MIGRATION_POST_KEY = 'menu-migration-snapshot-post';
const MIGRATION_STEPS = [
  { version:2, name:'sync-conflicts-and-safety', apply(out, _data){
    if(!out.sync || typeof out.sync !== 'object') out.sync = { deviceId:'', tombstones:[], conflicts:[], lastClockSkewMs:0 };
    if(!Array.isArray(out.sync.tombstones)) out.sync.tombstones = [];
    if(!Array.isArray(out.sync.conflicts)) out.sync.conflicts = [];
    if(!Number.isFinite(Number(out.sync.lastClockSkewMs))) out.sync.lastClockSkewMs = 0;
  } },
  { version:3, name:'plan-locks-and-search-recent', apply(out, _data){
    if(!Array.isArray(out.planLocks)) out.planLocks = [];
    if(!Array.isArray(out.searchRecent)) out.searchRecent = [];
  } },
  { version:4, name:'read-only-pack-and-import-a11y', apply(out, _data){
    if(!Array.isArray(out.planLocks)) out.planLocks = [];
    if(!Array.isArray(out.searchRecent)) out.searchRecent = [];
  } }
];
function appendMigrationHistory(entry){
  try{
    let hist = safeParseJSON(safeLS.get(MIGRATION_HISTORY_KEY), []);
    if(!Array.isArray(hist)) hist = [];
    hist.push(entry);
    if(hist.length > 10) hist = hist.slice(-10);
    safeLS.set(MIGRATION_HISTORY_KEY, JSON.stringify(hist));
  }catch(e){ /* ignore */ }
}
function snapshotMigrationState(stageKey, data, fromVersion){
  try{
    const json = JSON.stringify(data);
    if(!json || json.length > 2 * 1024 * 1024){
      return { saved:false, reason:'数据超过 2MB，跳过迁移快照', bytes:json ? json.length : 0 };
    }
    const saved = safeLS.set(stageKey, JSON.stringify({ at:Date.now(), fromVersion:Number(fromVersion)||0, toVersion:DATA_VERSION, state:data }));
    return { saved:!!saved, reason:saved ? '' : (safeLS.lastError || '存储失败'), bytes:json.length };
  }catch(e){ return { saved:false, reason:e.message || String(e), bytes:0 }; }
}
function runMigrationSteps(data, fromVersion, out){
  const from = Number(fromVersion) || 0;
  const executed = [];
  for(const step of MIGRATION_STEPS){
    if(step.version > DATA_VERSION) continue;
    if(step.version <= from) continue;
    try{ step.apply(out, data); }catch(e){ log.warn('迁移步骤 ' + step.name + ' 失败: ' + (e.message || e)); }
    executed.push({ version:step.version, name:step.name, at:Date.now() });
  }
  return executed;
}
function migrateAndValidate(raw){
  let data;
  if(typeof raw === 'string'){
    data = safeParseJSON(raw, null);
  }else{
    data = raw;
  }
  if(!data || typeof data !== 'object'){
    if(typeof raw === 'string' && raw.trim()){
      try{
        const backupRaw = safeLS.get(KEY_BACKUP);
        const backup = safeParseJSON(backupRaw, null);
        if(backup && typeof backup === 'object'){
          safeLS.set(KEY_CORRUPT, raw);
          safeLS.set(KEY, backupRaw);
          log.warn('主数据损坏，已从本地滚备恢复');
          return migrateAndValidate(backupRaw);
        }
        safeLS.set(KEY_CORRUPT, raw);
        log.warn('主数据损坏，原始内容已保留在 ' + KEY_CORRUPT);
      }catch(e){
        log.warn('损坏数据备份失败: ' + (e.message||e));
      }
    }
    log.warn('数据为空或格式错误，使用默认数据');
    return clone(DEF);
  }

  const v = Number(data.version || data.schemaVersion || 0) || 0;
  log.debug('数据版本: ' + v + ' → ' + DATA_VERSION);
  const needsMigration = v !== DATA_VERSION;
  const preSnap = needsMigration ? snapshotMigrationState(MIGRATION_PRE_KEY, data, v) : null;

  const out = {
    version: DATA_VERSION,
    schemaVersion: DATA_VERSION,
    cats: Array.isArray(data.cats) && data.cats.length
      ? data.cats.filter(c=>typeof c === 'string' && c.trim()).map(c=>c.trim())
      : clone(DEF.cats),
    dishes: [],
    plans: {},
    planLocks: [],
    searchRecent: [],
    memos: [],
    diary: [],
    wallImages: [],
    books: [],
    diet: { allergens: [], avoid: [] },
    body: { profiles:{}, records:[] },
    dietEvents: [],
    sync: { deviceId:'', tombstones:[], conflicts:[], lastClockSkewMs:0 },
    leftovers: [],
    cookingSession: null,
    music: [],
    pantry: [],
    pantryLog: [],
    leftoverLog: [],
    household: { leftoverDays:2, expiryReminder:true, expiryTime:'09:00', soonDays:3 },
    cookHistory: [],
    profiles: [],
    reminders: [],
    expenses: [],
    banquets: [],
    drinks: [],
    drinkLog: [],
    priceHistory: {},
    bookBookmarks: {},
    shop: { budget:0, prices:{} }
  };

  if(Array.isArray(data.dishes)){
    data.dishes.forEach(d=>{
      const fixed = validateDish(d);
      if(fixed) out.dishes.push(fixed);
    });
  }

  if(data.plans && typeof data.plans === 'object'){
    Object.keys(data.plans).forEach(date=>{
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      const p = data.plans[date];
      if(!p || typeof p !== 'object') return;
      out.plans[date] = {
        breakfast: Array.isArray(p.breakfast) ? p.breakfast.filter(x=>typeof x === 'string') : [],
        lunch: Array.isArray(p.lunch) ? p.lunch.filter(x=>typeof x === 'string') : [],
        dinner: Array.isArray(p.dinner) ? p.dinner.filter(x=>typeof x === 'string') : []
      };
    });
  }

  const validIds = new Set(out.dishes.map(d=>d.id));
  Object.keys(out.plans).forEach(date=>{
    ['breakfast','lunch','dinner'].forEach(k=>{
      out.plans[date][k] = out.plans[date][k].filter(id=>validIds.has(id));
    });
  });

  if(Array.isArray(data.memos)){
    data.memos.forEach(n=>{
      const memo = validateMemo(n);
      if(memo) out.memos.push(memo);
    });
    out.memos = out.memos.slice(0, 50000);
  }

  if(Array.isArray(data.books)){
    const seen = new Set();
    data.books.forEach(b=>{
      if(!b || typeof b !== 'object') return;
      const id = sanitizeString(b.id || '', 50).replace(/[^a-zA-Z0-9_-]/g,'');
      const name = sanitizeString(b.name || '', 120).trim();
      if(!id || !name || seen.has(id)) return;
      seen.add(id);
      const pdfId = sanitizeString(b.pdfId || '', 80).replace(/[^a-zA-Z0-9_-]/g, '');
      const isPdfImages = b.kind === 'pdf-images' && !!pdfId;
      const pageBase = /^\/media\/pdfbooks\/[A-Za-z0-9_-]+\/page_$/.test(String(b.pageBase || '')) ? String(b.pageBase) : (isPdfImages ? '/media/pdfbooks/' + encodeURIComponent(pdfId) + '/page_' : '');
      const pageCount = Number.isFinite(Number(b.pageCount)) ? Math.min(5000, Math.max(0, Math.round(Number(b.pageCount)))) : 0;
      const failedPages = Number.isFinite(Number(b.failedPages)) ? Math.min(pageCount, Math.max(0, Math.round(Number(b.failedPages)))) : 0;
      const rec = {
        id,
        name,
        format: sanitizeString(b.format || 'txt', 12),
        path: sanitizeString(b.path || '', 500),
        size: Number.isFinite(b.size) ? Math.max(0, b.size) : 0,
        recipeCount: Number.isFinite(b.recipeCount) ? Math.max(0, Math.round(b.recipeCount)) : 0,
        contentSize: Number.isFinite(b.contentSize) ? Math.max(0, b.contentSize) : 0,
        lastPage: Number.isFinite(b.lastPage) ? Math.max(0, Math.round(b.lastPage)) : 0,
        lastScroll: Number.isFinite(b.lastScroll) ? Math.max(0, b.lastScroll) : 0,
        importedAt: sanitizeString(b.importedAt || '', 40)
      };
      if(b.saveName) rec.saveName = sanitizeString(b.saveName, 300);
      if(b.convertFormat === 'txt') rec.convertFormat = 'txt';
      if(b.convertedAt) rec.convertedAt = sanitizeString(b.convertedAt, 40);
      if(b.extracted === true) rec.extracted = true;
      if(b.readOnly === true) rec.readOnly = true;
      if(b.missingContent === true) rec.missingContent = true;
      if(isPdfImages){
        rec.kind = 'pdf-images';
        rec.pdfId = pdfId;
        rec.pageCount = pageCount;
        rec.failedPages = failedPages;
        rec.pageBase = pageBase;
        rec.format = 'pdf';
        rec.extracted = true;
        rec.readOnly = true;
        delete rec.missingContent;
      }
      out.books.push(rec);
    });
    out.books = out.books.slice(0, 500);
  }

  if(data.diet && typeof data.diet === 'object'){
    const cleanList = (list)=>Array.isArray(list)
      ? list.map(x=>sanitizeString(x, 20).trim()).filter(Boolean).slice(0, 30)
      : [];
    out.diet.allergens = cleanList(data.diet.allergens);
    out.diet.avoid = cleanList(data.diet.avoid);
  }

  if(Array.isArray(data.music)){
    const seen = new Set();
    data.music.forEach(m=>{
      if(!m || typeof m !== 'object') return;
      const id = sanitizeString(m.id || '', 50).replace(/[^a-zA-Z0-9_-]/g,'');
      const name = sanitizeString(m.name || '', 120).trim();
      if(!id || !name || seen.has(id)) return;
      seen.add(id);
      out.music.push({
        id, name,
        format: sanitizeString(m.format || 'audio', 12),
        size: Number.isFinite(m.size) ? Math.max(0, m.size) : 0,
        path: sanitizeString(m.path || '', 500),
        url: /^(\/media\/|https?:\/\/)/i.test(String(m.url || '')) ? sanitizeString(m.url, 500) : '',
        addedAt: sanitizeString(m.addedAt || '', 40)
      });
    });
    out.music = out.music.slice(0, 100);
  }

  if(Array.isArray(data.pantry)){
    const seen = new Set();
    data.pantry.forEach(p=>{
      if(!p || typeof p !== 'object') return;
      const name = sanitizeString(p.name || '', 50).trim();
      if(!name) return;
      let id = sanitizeString(p.id || '', 50).replace(/[^a-zA-Z0-9_-]/g,'');
      if(!id || seen.has(id)) id = uid();
      if(seen.has(id)) return;
      seen.add(id);
      const expiry = /^\d{4}-\d{2}-\d{2}$/.test(p.expiry || '') ? p.expiry : '';
      const amount = sanitizeString(p.amount || '', 30).trim();
      let qty = Number(p.qty);
      let unit = sanitizeString(p.unit || '', 10).trim();
      let loose = p.loose === true;
      if(!Number.isFinite(qty) || qty <= 0 || !unit){
        const m = /^(\d+(?:\.\d+)?)\s*([^\d\s]{0,4})/.exec(amount);
        if(m){
          qty = Math.min(100000, Math.round(Number(m[1]) * 1000) / 1000);
          unit = sanitizeString(m[2] || '份', 10) || '份';
          loose = false;
        }else{
          qty = 1; unit = '份'; loose = true;
        }
      }
      qty = Math.min(100000, Math.max(0, Math.round(qty * 1000) / 1000));
      const price = Number(p.price);
      const boughtAt = Number(p.boughtAt);
      const addedAt = sanitizeString(p.addedAt || '', 40);
      const boughtAtMs = Number.isFinite(boughtAt) && boughtAt > 0 ? boughtAt : (Date.parse(addedAt) || 0);
      out.pantry.push({
        id, name,
        qty: qty > 0 ? qty : 1,
        unit: unit.slice(0, 10) || '份',
        amount: amount || ((Math.round(qty * 1000) / 1000) + (unit || '份')),
        expiry,
        price: Number.isFinite(price) && price > 0 && price <= 100000 ? Math.round(price * 100) / 100 : 0,
        priceUnit: sanitizeString(p.priceUnit || '', 10) || unit || '份',
        source: ['manual','shopping','migration','share'].includes(p.source) ? p.source : 'manual',
        shopKey: sanitizeString(p.shopKey || '', 80),
        loose: loose === true,
        boughtAt: boughtAtMs,
        createdAt: Number.isFinite(Number(p.createdAt)) ? Number(p.createdAt) : 0,
        updatedAt: Number.isFinite(Number(p.updatedAt)) ? Number(p.updatedAt) : 0,
        addedAt,
        syncAt: Number.isFinite(Number(p.syncAt)) ? Number(p.syncAt) : 0,
        syncDevice: sanitizeString(p.syncDevice || '', 40)
      });
    });
    out.pantry = out.pantry.slice(0, 500);
  }

  if(Array.isArray(data.pantryLog)){
    const seenL = new Set();
    data.pantryLog.forEach(e=>{
      if(!e || typeof e !== 'object') return;
      const name = sanitizeString(e.name || '', 50).trim();
      const type = String(e.type || '');
      if(!name || !['in','out','waste','adjust','revert'].includes(type)) return;
      const qty = Number(e.qty);
      if(!Number.isFinite(qty) || qty <= 0) return;
      let id = sanitizeString(e.id || '', 50).replace(/[^a-zA-Z0-9_-]/g,'') || uid();
      if(seenL.has(id)) id = uid();
      seenL.add(id);
      out.pantryLog.push({
        id, txId: sanitizeString(e.txId || '', 60), type,
        at: Number.isFinite(Number(e.at)) ? Number(e.at) : 0,
        name, qty: Math.round(Math.min(100000, qty) * 1000) / 1000,
        unit: sanitizeString(e.unit || '份', 10) || '份',
        batchId: sanitizeString(e.batchId || '', 50),
        expiry: /^\d{4}-\d{2}-\d{2}$/.test(e.expiry || '') ? e.expiry : '',
        price: Number.isFinite(Number(e.price)) ? Number(e.price) : 0,
        cost: Number.isFinite(Number(e.cost)) ? Math.max(0, Math.min(10000000, Number(e.cost))) : 0,
        dishId: sanitizeString(e.dishId || '', 60),
        dishName: sanitizeString(e.dishName || '', 80),
        cookHistoryId: sanitizeString(e.cookHistoryId || '', 60),
        refId: sanitizeString(e.refId || '', 60),
        source: sanitizeString(e.source || '', 20),
        syncAt: Number.isFinite(Number(e.syncAt)) ? Number(e.syncAt) : 0,
        syncDevice: sanitizeString(e.syncDevice || '', 40)
      });
    });
    out.pantryLog = out.pantryLog.slice(-5000);
  }
  out.leftoverLog = [];
  if(Array.isArray(data.leftoverLog)){
    data.leftoverLog.forEach(e=>{
      if(!e || typeof e !== 'object') return;
      if(out.leftoverLog.length >= 2000) return;
      out.leftoverLog.push({
        id: sanitizeString(e.id || ('ll_' + out.leftoverLog.length), 60),
        at: Number.isFinite(Number(e.at)) ? Number(e.at) : 0,
        leftoverId: sanitizeString(e.leftoverId || '', 60),
        dishId: sanitizeString(e.dishId || '', 80),
        dishName: sanitizeString(e.dishName || '', 60),
        action: e.action === 'eat' ? 'eat' : 'plan',
        portions: Math.max(0, Math.min(1000, Number(e.portions) || 1)),
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || '')) ? e.date : ''
      });
    });
  }
  if(data.household && typeof data.household === 'object'){
    const hh = data.household;
    const ld = Number(hh.leftoverDays);
    const sd = Number(hh.soonDays);
    out.household = {
      leftoverDays: Number.isFinite(ld) ? Math.max(1, Math.min(14, Math.round(ld))) : 2,
      expiryReminder: hh.expiryReminder !== false,
      expiryTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(hh.expiryTime || '') ? hh.expiryTime : '09:00',
      soonDays: Number.isFinite(sd) ? Math.max(1, Math.min(14, Math.round(sd))) : 3
    };
  }

  if(Array.isArray(data.cookHistory)){
    data.cookHistory.forEach(h=>{
      if(!h || typeof h !== 'object') return;
      const dishName = sanitizeString(h.dishName || '', 100).trim();
      if(!dishName) return;
      const inv = h.inventory && typeof h.inventory === 'object' ? {
        txId: sanitizeString(h.inventory.txId || '', 60),
        at: Number.isFinite(Number(h.inventory.at)) ? Number(h.inventory.at) : 0,
        deducted: Array.isArray(h.inventory.deducted) ? h.inventory.deducted.slice(0, 30).map(x=>({ name: sanitizeString(x && x.name || '', 50), qty: Number(x && x.qty) || 0, unit: sanitizeString(x && x.unit || '', 10) })) : [],
        shortages: Array.isArray(h.inventory.shortages) ? h.inventory.shortages.slice(0, 30).map(x=>({ name: sanitizeString(x && x.name || '', 50), qty: Number(x && x.qty) || 0, unit: sanitizeString(x && x.unit || '', 10) })) : [],
        skipped: Array.isArray(h.inventory.skipped) ? h.inventory.skipped.slice(0, 30).map(x=>sanitizeString(x, 50)) : [],
        manual: Array.isArray(h.inventory.manual) ? h.inventory.manual.slice(0, 30).map(x=>sanitizeString(x, 50)) : [],
        mismatched: Array.isArray(h.inventory.mismatched) ? h.inventory.mismatched.slice(0, 30).map(x=>sanitizeString(x, 50)) : []
      } : undefined;
      out.cookHistory.push({
        id: sanitizeString(h.id || '', 50) || uid(),
        dishId: sanitizeString(h.dishId || '', 50),
        dishName,
        date: /^\d{4}-\d{2}-\d{2}$/.test(h.date || '') ? h.date : TimeUtil.today(),
        at: sanitizeString(h.at || '', 40),
        servings: Number.isFinite(h.servings) ? Math.max(1, Math.min(20, Math.round(h.servings))) : 2,
        inventory: inv && inv.txId ? inv : undefined
      });
    });
    out.cookHistory = out.cookHistory.slice(-300);
  }

  if(Array.isArray(data.profiles)){
    const seen = new Set();
    data.profiles.forEach(p=>{
      if(!p || typeof p !== 'object') return;
      const name = sanitizeString(p.name || '', 30).trim();
      if(!name || seen.has(name)) return;
      seen.add(name);
      const clean = list=>Array.isArray(list)
        ? [...new Set(list.map(x=>sanitizeString(x,20).trim()).filter(Boolean))].slice(0,20)
        : [];
      out.profiles.push({
        id: sanitizeString(p.id || '', 50) || uid(),
        name,
        allergens: clean(p.allergens),
        avoid: clean(p.avoid),
        syncAt: Number.isFinite(Number(p.syncAt)) ? Number(p.syncAt) : 0,
        syncDevice: sanitizeString(p.syncDevice || '', 40)
      });
    });
    out.profiles = out.profiles.slice(0, 20);
  }

  if(data.shop && typeof data.shop === 'object'){
    out.shop.budget = Number.isFinite(data.shop.budget) ? Math.max(0, Math.min(1000000, data.shop.budget)) : 0;
    if(data.shop.unitPrices && typeof data.shop.unitPrices === 'object'){
      out.shop.unitPrices = {};
      Object.keys(data.shop.unitPrices).slice(0, 500).forEach(k=>{
        const v = data.shop.unitPrices[k];
        const key = sanitizeString(k, 50).trim();
        const price = Number(v && v.price);
        const unit = sanitizeString(v && v.unit || '', 10).trim() || '份';
        if(key && Number.isFinite(price) && price > 0 && price <= 100000) out.shop.unitPrices[key] = { price: Math.round(price * 100) / 100, unit };
      });
    }
    if(data.shop.prices && typeof data.shop.prices === 'object'){
      Object.keys(data.shop.prices).slice(0,500).forEach(name=>{
        const n = sanitizeString(name, 50).trim();
        const v = data.shop.prices[name];
        if(n && Number.isFinite(v) && v >= 0 && v <= 1000000) out.shop.prices[n] = Math.round(v*100)/100;
      });
    }
    if(Array.isArray(data.shop.custom)){
      const seenC = new Set();
      out.shop.custom = [];
      data.shop.custom.forEach(it=>{
        if(!it || typeof it !== 'object') return;
        const name = sanitizeString(it.name || '', 50).trim();
        if(!name || seenC.has(name)) return;
        seenC.add(name);
        out.shop.custom.push({ id: sanitizeString(it.id || '', 50) || uid(), name, amount: sanitizeString(it.amount || '', 30).trim() });
      });
      out.shop.custom = out.shop.custom.slice(0, 200);
    }
    if(Array.isArray(data.shop.recurring)){
      out.shop.recurring = [...new Set(data.shop.recurring.map(x=>sanitizeString(x, 50).trim()).filter(Boolean))].slice(0, 100);
    }
  }

  if(Array.isArray(data.reminders)){
    const seenR = new Set();
    data.reminders.forEach(r=>{
      if(!r || typeof r !== 'object') return;
      const title = sanitizeString(r.title || '', 80).trim();
      const at = Number(r.at);
      if(!title || !Number.isFinite(at) || at <= 0) return;
      let id = sanitizeString(r.id || '', 50).replace(/[^a-zA-Z0-9_-]/g,'') || uid();
      if(seenR.has(id)) id = uid();
      seenR.add(id);
      out.reminders.push({ id, title, at, repeat: ['once','daily','weekly'].includes(r.repeat) ? r.repeat : 'once', enabled: r.enabled !== false });
    });
    out.reminders = out.reminders.slice(0, 200);
  }
  if(Array.isArray(data.expenses)){
    data.expenses.forEach(e=>{
      if(!e || typeof e !== 'object') return;
      const amount = Number(e.amount);
      if(!Number.isFinite(amount) || amount <= 0) return;
      out.expenses.push({
        id: sanitizeString(e.id || '', 50) || uid(),
        date: isRealDateStr(e.date) ? e.date : TimeUtil.today(),
        amount: Math.round(Math.min(amount, 1000000) * 100) / 100,
        category: sanitizeString(e.category || '食材', 20) || '食材',
        note: sanitizeString(e.note || '', 80)
      });
    });
    out.expenses = out.expenses.slice(-5000);
  }
  if(Array.isArray(data.banquets)){
    data.banquets.forEach(b=>{
      if(!b || typeof b !== 'object') return;
      const name = sanitizeString(b.name || '', 60).trim();
      if(!name || !isRealDateStr(b.date)) return;
      const tm = /^(\d{1,2}):(\d{2})$/.exec(b.time || '');
      const validTime = !!tm && Number(tm[1]) < 24 && Number(tm[2]) < 60;
      out.banquets.push({
        id: sanitizeString(b.id || '', 50) || uid(),
        name,
        date: b.date,
        time: validTime ? (String(Number(tm[1])).padStart(2,'0') + ':' + tm[2]) : '18:00',
        dishIds: Array.isArray(b.dishIds) ? b.dishIds.filter(id=>validIds.has(id)).slice(0,20) : [],
        createdAt: Number.isFinite(Number(b.createdAt)) ? Number(b.createdAt) : Date.now()
      });
    });
    out.banquets = out.banquets.slice(-100);
  }
  /* v3.146 饮品库：成品/自制饮料，支持条形码与每 100ml 营养；字段白名单 + 数值钳制 */
  if(Array.isArray(data.drinks)){
    const seenDrinks = new Set();
    const drinkDec = (value, max)=>{ const n = Number(value); return Number.isFinite(n) ? Math.round(Math.min(max, Math.max(0, n)) * 10) / 10 : 0; };
    data.drinks.forEach(d=>{
      if(!d || typeof d !== 'object') return;
      const name = sanitizeString(d.name || '', 60).trim();
      if(!name) return;
      let id = sanitizeString(d.id || '', 50).replace(/[^a-zA-Z0-9_-]/g,'');
      if(!id || seenDrinks.has(id)) id = uid();
      if(seenDrinks.has(id)) return;
      seenDrinks.add(id);
      const bc = String(d.barcode || '').replace(/\D/g,'');
      const p = (d.per100 && typeof d.per100 === 'object') ? d.per100 : {};
      out.drinks.push({
        id,
        name,
        type: d.type === 'homemade' ? 'homemade' : 'packaged',
        brand: sanitizeString(d.brand || '', 60).trim(),
        barcode: /^\d{8,14}$/.test(bc) ? (bc.length === 12 ? '0' + bc : bc) : '',
        volumeMl: Number.isFinite(Number(d.volumeMl)) ? Math.round(Math.min(5000, Math.max(0, Number(d.volumeMl)))) : 0,
        per100: {
          kcal: Number.isFinite(Number(p.kcal)) ? Math.round(Math.min(9000, Math.max(0, Number(p.kcal)))) : 0,
          protein: drinkDec(p.protein, 100),
          fat: drinkDec(p.fat, 100),
          carbs: drinkDec(p.carbs, 100),
          sugar: drinkDec(p.sugar, 100),
          sodiumMg: Number.isFinite(Number(p.sodiumMg)) ? Math.round(Math.min(200000, Math.max(0, Number(p.sodiumMg)))) : 0
        },
        recipe: sanitizeString(d.recipe || '', 2000),
        note: sanitizeString(d.note || '', 500),
        imageUrl: /^https?:\/\/[^\s]+$/i.test(String(d.imageUrl || '')) ? String(d.imageUrl).slice(0, 500) : '',
        createdAt: Number.isFinite(Number(d.createdAt)) ? Number(d.createdAt) : 0,
        updatedAt: Number.isFinite(Number(d.updatedAt)) ? Number(d.updatedAt) : 0,
        syncAt: Number.isFinite(Number(d.syncAt)) ? Number(d.syncAt) : 0,
        syncDevice: sanitizeString(d.syncDevice || '', 40)
      });
    });
    out.drinks = out.drinks.slice(0, 2000);
  }
  /* v3.147 饮品摄入记录（「喝一杯」）：{id, drinkId, name, ml, kcal, sugar, at}，随备份与同步保存 */
  if(Array.isArray(data.drinkLog)){
    const seenLog = new Set();
    data.drinkLog.forEach(e=>{
      if(!e || typeof e !== 'object') return;
      let lid = sanitizeString(e.id || '', 60).replace(/[^a-zA-Z0-9_-]/g,'');
      if(!lid || seenLog.has(lid)) lid = 'dl_' + uid();
      if(seenLog.has(lid)) return;
      seenLog.add(lid);
      const at = Number(e.at);
      if(!Number.isFinite(at) || at <= 0) return;
      const name = sanitizeString(e.name || '', 60).trim();
      if(!name) return;
      out.drinkLog.push({
        id: lid,
        drinkId: sanitizeString(e.drinkId || '', 60).slice(0, 60),
        name,
        ml: Number.isFinite(Number(e.ml)) ? Math.round(Math.min(5000, Math.max(1, Number(e.ml)))) : 250,
        kcal: Number.isFinite(Number(e.kcal)) ? Math.round(Math.min(9000, Math.max(0, Number(e.kcal)))) : 0,
        sugar: Number.isFinite(Number(e.sugar)) ? Math.round(Math.min(500, Math.max(0, Number(e.sugar))) * 10) / 10 : 0,
        at: Math.round(at)
      });
    });
    out.drinkLog = out.drinkLog.slice(-3000);
  }
  /* v3.148 采购价格历史：{ 食材名: [{date:'YYYY-MM-DD', price, at}] }，每个食材最多 30 条 */
  if(data.priceHistory && typeof data.priceHistory === 'object' && !Array.isArray(data.priceHistory)){
    Object.keys(data.priceHistory).slice(0, 200).forEach(rawName=>{
      const name = sanitizeString(rawName, 50).trim();
      const list = data.priceHistory[rawName];
      if(!name || !Array.isArray(list)) return;
      const cleaned = [];
      list.slice(-30).forEach(it=>{
        if(!it || typeof it !== 'object') return;
        const price = Number(it.price);
        if(!Number.isFinite(price) || price <= 0 || price > 1000000) return;
        const d = isRealDateStr(it.date) ? it.date : TimeUtil.today();
        cleaned.push({ date: d, price: Math.round(price * 100) / 100, at: Number.isFinite(Number(it.at)) ? Math.round(Number(it.at)) : 0 });
      });
      if(cleaned.length) out.priceHistory[name] = cleaned.slice(-30);
    });
  }
  /* v3.148 菜谱书签：{ bookId: [{page, at, scroll}] }，每本书最多 50 个书签 */
  if(data.bookBookmarks && typeof data.bookBookmarks === 'object' && !Array.isArray(data.bookBookmarks)){
    const bookIds = new Set((out.books || []).map(b=>b && b.id).filter(Boolean));
    Object.keys(data.bookBookmarks).slice(0, 500).forEach(rawId=>{
      const id = sanitizeString(rawId, 60).replace(/[^a-zA-Z0-9_-]/g, '');
      const list = data.bookBookmarks[rawId];
      if(!id || !bookIds.has(id) || !Array.isArray(list)) return;
      const outList = [];
      list.slice(0, 50).forEach(bm=>{
        if(!bm || typeof bm !== 'object') return;
        const page = Math.max(0, Math.round(Number(bm.page) || 0));
        const scroll = Math.max(0, Math.round(Number(bm.scroll) || 0));
        const at = Number.isFinite(Number(bm.at)) ? Math.round(Number(bm.at)) : Date.now();
        outList.push({ page, scroll, at });
      });
      if(outList.length) out.bookBookmarks[id] = outList;
    });
  }
  out.body = validateBody(data.body);
  out.dietEvents = Array.isArray(data.dietEvents) ? data.dietEvents.slice(-2000) : [];
  out.sync = data.sync && typeof data.sync === 'object' ? data.sync : { deviceId:'', tombstones:[] };
  out.leftovers = Array.isArray(data.leftovers) ? data.leftovers.slice(-200) : [];
  out.cookingSession = data.cookingSession && typeof data.cookingSession === 'object' ? data.cookingSession : null;

  if(Array.isArray(data.diary)){
    const seenDiary = new Set();
    data.diary.forEach(d=>{
      if(!d || typeof d !== 'object') return;
      let id = sanitizeString(d.id || '', 50).replace(/[^a-zA-Z0-9_-]/g,'');
      if(!id || seenDiary.has(id)) id = uid();
      if(seenDiary.has(id)) return;
      seenDiary.add(id);
      const title = sanitizeString(d.title || '烹饪日记', 100).trim() || '烹饪日记';
      const photos = Array.isArray(d.photos)
        ? d.photos.filter(x=>typeof x === 'string' && /^(data:image\/|https?:\/\/|\/media\/|media\/)/i.test(x)).slice(0, 12)
        : [];
      out.diary.push({
        id,
        date: /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : TimeUtil.today(),
        title,
        dishId: sanitizeString(d.dishId || '', 50),
        dishName: sanitizeString(d.dishName || '', 100),
        cookTime: Number.isFinite(Number(d.cookTime)) ? Math.max(0, Math.min(1440, Math.round(Number(d.cookTime)))) : 0,
        rating: Number.isFinite(Number(d.rating)) ? Math.max(0, Math.min(5, Math.round(Number(d.rating)))) : 0,
        content: sanitizeString(d.content || '', 5000),
        photos,
        draft: !!d.draft,
        sourceSessionId: sanitizeString(d.sourceSessionId || '', 80),
        createdAt: Number.isFinite(Number(d.createdAt)) ? Number(d.createdAt) : Date.now(),
        updatedAt: Number.isFinite(Number(d.updatedAt)) ? Number(d.updatedAt) : Date.now(),
        syncAt: Number.isFinite(Number(d.syncAt)) ? Number(d.syncAt) : 0,
        syncDevice: sanitizeString(d.syncDevice || '', 40)
      });
    });
    out.diary = out.diary.slice(-2000);
  }

  if(Array.isArray(data.wallImages)){
    const seenWall = new Set();
    const pickDate = v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : TimeUtil.today();
    data.wallImages.forEach(w=>{
      if(typeof w === 'string'){
        if(!/^(data:image\/|https?:\/\/|\/media\/|media\/)/i.test(w)) return;
        if(seenWall.has(w)) return; seenWall.add(w);
        out.wallImages.push({ id:uid(), url:w, name:'菜品成果', caption:'', date:pickDate(''), dishId:'', dishName:'', createdAt:Date.now(), syncAt:0, syncDevice:'' });
        return;
      }
      if(!w || typeof w !== 'object') return;
      const url = typeof w.url === 'string' ? w.url.trim() : '';
      if(!url || !/^(data:image\/|https?:\/\/|\/media\/|media\/)/i.test(url) || seenWall.has(url)) return;
      seenWall.add(url);
      let id = sanitizeString(w.id || '', 50).replace(/[^a-zA-Z0-9_-]/g,'');
      if(!id) id = uid();
      out.wallImages.push({
        id, url,
        name: sanitizeString(w.name || '菜品成果', 80).trim() || '菜品成果',
        caption: sanitizeString(w.caption || '', 500),
        date: pickDate(w.date),
        dishId: sanitizeString(w.dishId || '', 50),
        dishName: sanitizeString(w.dishName || '', 100),
        createdAt: Number.isFinite(Number(w.createdAt)) ? Number(w.createdAt) : Date.now(),
        syncAt: Number.isFinite(Number(w.syncAt)) ? Number(w.syncAt) : 0,
        syncDevice: sanitizeString(w.syncDevice || '', 40)
      });
    });
    out.wallImages = out.wallImages.slice(-500);
  }

  if(Array.isArray(data.planLocks)){
    out.planLocks = [...new Set(data.planLocks.filter(d=>typeof d === 'string' && isRealDateStr(d)).slice(0, 60))];
  }
  if(Array.isArray(data.searchRecent)){
    out.searchRecent = data.searchRecent.map(x=>sanitizeString(x, 60).trim()).filter(Boolean).slice(0, 8);
  }
  const executedSteps = runMigrationSteps(data, v, out);
  if(needsMigration){
    const postSnap = snapshotMigrationState(MIGRATION_POST_KEY, out, v);
    appendMigrationHistory({
      at: Date.now(), fromVersion: v, toVersion: DATA_VERSION,
      preSaved: !!(preSnap && preSnap.saved), preReason: preSnap ? preSnap.reason : '',
      postSaved: !!(postSnap && postSnap.saved), postReason: postSnap ? postSnap.reason : '',
      steps: executedSteps.map(x=>x.name), dishes: out.dishes.length
    });
  }
  try{ window.__menuMigrationInfo = { fromVersion:v, toVersion:DATA_VERSION, executedSteps:executedSteps.map(x=>x.version + ':' + x.name), preSaved: !!(preSnap && preSnap.saved), postSaved: needsMigration } }catch(_e){ reportMenuError('state-migration', _e); }
  log.info(`数据加载完成：${out.dishes.length} 道菜，${Object.keys(out.plans).length} 天菜单，${out.memos.length} 条备忘，${out.diary.length} 篇日记`);
  return out;
}

/* v3.155 迁移快照与历史：一键导出 / 清理 */
function migrationSnapshotsSummary(){
  const read = (k)=>{ try{ return safeParseJSON(safeLS.get(k), null); }catch(_e){ return null; } };
  const pre = read(MIGRATION_PRE_KEY), post = read(MIGRATION_POST_KEY);
  let hist = []; try{ hist = safeParseJSON(safeLS.get(MIGRATION_HISTORY_KEY), []); }catch(_e){ hist = []; }
  return { pre: pre, post: post, history: Array.isArray(hist) ? hist : [], bytes: [MIGRATION_PRE_KEY, MIGRATION_POST_KEY, MIGRATION_HISTORY_KEY].reduce((n,k)=>n + String(safeLS.get(k) || '').length, 0) };
}
function migrationSnapshotsExportText(){
  const s = migrationSnapshotsSummary();
  return JSON.stringify({ type:'menu-migration-snapshots', version:1, exportedAt:new Date().toISOString(), pre:s.pre, post:s.post, history:s.history }, null, 2);
}
function clearMigrationSnapshots(){
  [MIGRATION_PRE_KEY, MIGRATION_POST_KEY, MIGRATION_HISTORY_KEY].forEach(k=>{ try{ safeLS.remove(k); }catch(_e){ reportMenuError('state-migration', _e); } });
  renderMigrationSnapInfo();
}
function renderMigrationSnapInfo(){
  const el = document.getElementById('migrationSnapInfo');
  if(!el) return;
  const s = migrationSnapshotsSummary();
  if(!s.pre && !s.post && !s.history.length){ el.textContent = '迁移快照：暂无记录'; return; }
  el.textContent = '迁移快照：' + (s.pre ? '迁移前已保存' : '迁移前无') + ' · ' + (s.post ? '迁移后已保存' : '迁移后无') + ' · 历史 ' + s.history.length + ' 条 · 约 ' + Math.max(1, Math.round(s.bytes / 1024)) + 'KB';
}
async function migrationExportSnapshots(){
  try{
    const text = migrationSnapshotsExportText();
    const name = '迁移快照_' + new Date().toISOString().slice(0,19).replace(/[:T]/g,'-') + '.json';
    if(typeof writeFileSmart === 'function'){
      const wr = await writeFileSmart(name, text, null, 'download');
      if(wr && wr.ok){ if(typeof toast === 'function') toast('迁移快照与历史已导出'); return true; }
    }
    const blob = new Blob([text], { type:'application/json;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href), 1000);
    if(typeof toast === 'function') toast('迁移快照与历史已导出');
    return true;
  }catch(e){ if(typeof toast === 'function') toast('导出迁移快照失败：' + (e.message || e)); return false; }
}
async function migrationClearSnapshotsConfirm(){
  const s = migrationSnapshotsSummary();
  if(!s.pre && !s.post && !s.history.length){ if(typeof toast === 'function') toast('暂无可清理的迁移快照'); return false; }
  let ok = true;
  if(typeof confirmDanger === 'function') ok = await confirmDanger('清理迁移快照与历史', '将删除迁移前后的自动快照与迁移历史记录（不影响当前菜品数据），确定继续？', '清理');
  if(!ok) return false;
  clearMigrationSnapshots();
  if(typeof toast === 'function') toast('迁移快照与历史已清理');
  return true;
}
window.MenuMigrationSnapshots = { summary: migrationSnapshotsSummary, exportText: migrationSnapshotsExportText, exportJson: migrationExportSnapshots, clear: clearMigrationSnapshots, clearWithConfirm: migrationClearSnapshotsConfirm, renderInfo: renderMigrationSnapInfo };
(function bindMigrationSnapshotUI(){
  const bind = ()=>{
    const ex = document.getElementById('migrationSnapExport');
    if(ex) ex.onclick = ()=>migrationExportSnapshots();
    const cl = document.getElementById('migrationSnapClear');
    if(cl) cl.onclick = ()=>migrationClearSnapshotsConfirm();
    renderMigrationSnapInfo();
  };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
})();
