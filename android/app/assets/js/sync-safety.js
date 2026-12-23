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
  window.MenuSyncSafety = {
    MAX_CLOCK_SKEW_MS: MAX_CLOCK_SKEW_MS,
    computeClockSkew: computeClockSkew,
    adjustSyncAt: adjustSyncAt,
    normalizeConflictList: normalizeConflictList,
    pickConflictVersion: pickConflictVersion
  };
})();
