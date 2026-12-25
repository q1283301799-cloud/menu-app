'use strict';
/* Menu App v3.154 同步安全工具：时钟漂移修正、冲突副本解析与回滚辅助（纯函数，便于单测） */
(function(){
  const MAX_CLOCK_SKEW_MS = 10 * 60 * 1000;
  function clampSkew(ms, maxSkew){
    const limit = Number.isFinite(Number(maxSkew)) ? Math.max(0, Number(maxSkew)) : MAX_CLOCK_SKEW_MS;
    const n = Number(ms) || 0;
    return Math.max(-limit, Math.min(limit, n));
  }
  /* 远端时间戳比本机慢时，将远端 syncAt 向上修正；远端快则向下修正，最多 10 分钟 */
  function computeClockSkew(remoteSentAt, localNow, maxSkew){
    const remote = Number(remoteSentAt) || 0;
    const local = Number(localNow) || Date.now();
    if(!remote || remote <= 0) return 0;
    return clampSkew(local - remote, maxSkew);
  }
  function adjustSyncAt(rawSyncAt, skewMs){
    const base = Number(rawSyncAt) || 0;
    if(base <= 0) return 0;
    return Math.max(0, Math.round(base + clampSkew(skewMs)));
  }
  function normalizeConflictList(list){
    if(!Array.isArray(list)) return [];
    return list.filter(x=>x && typeof x === 'object' && x.id).map(x=>Object.assign({}, x, {
      resolved: !!x.resolved,
      kept: String(x.kept || 'local'),
      local: x.local && typeof x.local === 'object' ? x.local : null,
      remote: x.remote && typeof x.remote === 'object' ? x.remote : null
    }));
  }
  function pickConflictVersion(conflict, choice){
    if(!conflict || typeof conflict !== 'object') return null;
    const side = choice === 'remote' ? 'remote' : 'local';
    const picked = conflict[side];
    if(!picked || typeof picked !== 'object') return null;
    const copy = JSON.parse(JSON.stringify(picked));
    copy.syncAt = Date.now();
    copy.syncDevice = 'conflict_resolution';
    return copy;
  }
  function sameValue(a, b){
    if(a === b) return true;
    try{ return JSON.stringify(a) === JSON.stringify(b); }catch(e){ return false; }
  }
  /* v3.162 条目级三方合并：base=上次同步基线，local=本机，remote=远端。
     非重叠字段修改自动合并；仅当同一字段双方改成不同值才标记冲突（返回 conflictFields）。 */
  function threeWayMergeRecord(base, local, remote){
    base = (base && typeof base === 'object') ? base : null;
    local = (local && typeof local === 'object') ? local : {};
    remote = (remote && typeof remote === 'object') ? remote : {};
    const merged = {};
    const conflictFields = [];
    const changedFields = [];
    const skip = { syncAt:1, syncDevice:1 };
    const keys = new Set([].concat(Object.keys(base || {}), Object.keys(local), Object.keys(remote)));
    keys.forEach(k=>{
      if(skip[k]) return;
      const bv = base ? base[k] : undefined, lv = local[k], rv = remote[k];
      const lChanged = !base ? (lv !== undefined && !sameValue(lv, rv)) : !sameValue(lv, bv);
      const rChanged = !base ? (rv !== undefined && !sameValue(rv, lv)) : !sameValue(rv, bv);
      if(!base){
        if(lv !== undefined && rv !== undefined && !sameValue(lv, rv)){ conflictFields.push(k); merged[k] = rv; }
        else if(rv !== undefined) merged[k] = rv;
        else if(lv !== undefined) merged[k] = lv;
        return;
      }
      if(lChanged && !rChanged) merged[k] = lv;
      else if(!lChanged && rChanged) merged[k] = rv;
      else if(lChanged && rChanged && !sameValue(lv, rv)){ conflictFields.push(k); merged[k] = rv; }
      else merged[k] = lv !== undefined ? lv : rv;
      if(merged[k] !== undefined && !sameValue(merged[k], bv)) changedFields.push(k);
    });
    if(local.id !== undefined) merged.id = local.id;
    else if(remote.id !== undefined) merged.id = remote.id;
    else if(base && base.id !== undefined) merged.id = base.id;
    return { merged, conflictFields, conflict: conflictFields.length > 0, changedFields };
  }
  window.MenuSyncSafety = {
    MAX_CLOCK_SKEW_MS: MAX_CLOCK_SKEW_MS,
    computeClockSkew: computeClockSkew,
    adjustSyncAt: adjustSyncAt,
    normalizeConflictList: normalizeConflictList,
    pickConflictVersion: pickConflictVersion,
    threeWayMergeRecord: threeWayMergeRecord,
    sameValue: sameValue
  };
})();
