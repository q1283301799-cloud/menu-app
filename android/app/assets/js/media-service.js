/* Menu App v3.145 — MediaService
   统一媒体保存/回调等待队列与原生选图调度。v3.134 从 menu-modules.js 抽出成果墙/日记照片保存逻辑；
   v3.135 将共用原生 pickImage 调度（onNativeImagePickDone / __nativeImagePickSink）从 menu-modules.js 迁入，
   成果墙与烹饪日记拆出独立模块，回调名、串行队列、超时与失败快返行为保持不变。 */
(function(){
  'use strict';
  const VERSION = '3.160';

  function pb(){
    try{ return (typeof window !== 'undefined' && window.PlatformBridge) ? window.PlatformBridge : null; }
    catch(_){ return null; }
  }
  function hasBridgeMethod(name){
    const p = pb();
    try{ return !!(p && typeof p.hasMethod === 'function' && p.hasMethod(name)); }
    catch(_){ return false; }
  }
  function invokeBridge(name, args){
    const p = pb();
    if(!p || typeof p.invoke !== 'function') throw new Error('PlatformBridge 未加载');
    return p.invoke(name, args);
  }
  function warn(msg){
    try{
      if(typeof log !== 'undefined' && log && typeof log.warn === 'function') log.warn(msg);
      else if(typeof console !== 'undefined' && console.warn) console.warn(msg);
    }catch(_){ /* 日志失败不影响媒体保存 */ }
  }

  /* 每个业务域独立的保存队列与回调等待者，互不覆盖：
     - waiter 只接收下一条 onNative*Photo(url) 回调
     - 队列串行避免并发请求互相抢占回调
     - 异步桥返回失败对象 / false / null 时立即结束，不白等 15 秒
     - 超时后 5 秒内忽略迟到的旧回调，避免污染下一次保存 */
  function createPhotoChannel(callbackName, label){
    let waiter = null;
    let queue = Promise.resolve();
    let ignoreUntil = 0;
    function onNative(url){
      if(Date.now() < ignoreUntil) return;
      const w = waiter; waiter = null;
      if(w) w(url || '');
    }
    Object.assign(window, { [callbackName]: onNative });
    async function save(dataUrl, bridgeMethod){
      if(!hasBridgeMethod(bridgeMethod)) return dataUrl;
      const run = async ()=>{
        const taskMethod = bridgeMethod === 'saveWallPhoto' ? 'saveWallPhotoTask' : 'saveDiaryPhotoTask';
        const b = (typeof window !== 'undefined') ? window.AndroidBridge : null;
        const nt = (typeof window !== 'undefined') ? window.MenuNativeTasks : null;
        if(nt && typeof nt.available === 'function' && nt.available() && b && typeof b[taskMethod] === 'function'){
          try{
            const r = await nt.run(bridgeMethod === 'saveWallPhoto' ? 'wall-photo' : 'diary-photo', 15000, (taskId)=>b[taskMethod](taskId, dataUrl));
            return (r && r.payload) ? r.payload : '';
          }catch(e){
            warn(label + '原生任务失败: ' + ((e && e.message) || e || ''));
            return '';
          }
        }
        const wait = ignoreUntil - Date.now();
        if(wait > 0) await new Promise(r=>setTimeout(r, wait + 20));
        return await new Promise(resolve=>{
          let settled = false, timer = null;
          const finish = (url, timedOut)=>{
            if(settled) return;
            settled = true;
            if(timer) clearTimeout(timer);
            waiter = null;
            if(timedOut){ ignoreUntil = Date.now() + 5000; warn(label + '保存超时'); }
            resolve(url || '');
          };
          waiter = (url)=>finish(url, false);
          try{
            const ret = invokeBridge(bridgeMethod, [dataUrl]);
            if(ret && typeof ret.then === 'function') ret.then(res=>{
              if(res === false || res === null || (res && typeof res === 'object' && res.ok === false)) finish('', false);
            }, ()=>finish('', false));
          }catch(e){ finish('', false); }
          if(!settled) timer = setTimeout(()=>finish('', true), 15000);
        });
      };
      const p = queue.then(run, run);
      queue = p.catch(()=>{});
      return p;
    }
    return { save: save, onNative: onNative };
  }

  const wallChannel = createPhotoChannel('onNativeWallPhoto', '成果墙照片');
  const diaryChannel = createPhotoChannel('onNativeDiaryPhoto', '日记照片');

  function saveWallPhotoData(dataUrl){
    return wallChannel.save(dataUrl, 'saveWallPhoto');
  }
  function saveDiaryPhotoData(dataUrl){
    return diaryChannel.save(dataUrl, 'saveDiaryPhoto');
  }
  function savePhotoData(kind, dataUrl){
    if(kind === 'wall') return saveWallPhotoData(dataUrl);
    if(kind === 'diary') return saveDiaryPhotoData(dataUrl);
    return Promise.resolve(dataUrl);
  }

  /* 共用原生 pickImage 调度（菜品编辑 / 步骤配图 / 日记 / 旧版成果墙回退共用）。
     仍使用 onNativeImagePicked → window.__nativeImagePickSink 与 onNativeImagePickDone 回调契约。 */
  let nativePickJob = null;
  function nativeImagePickAvailable(){
    try{
      const p = pb();
      return !!(p && typeof p.canNativePickImage === 'function' && p.canNativePickImage());
    }catch(_){ return false; }
  }
  function hasNativeImagePickJob(){
    return !!nativePickJob;
  }
  function beginNativeImagePick(job){
    if(nativePickJob) return false;
    nativePickJob = job || {};
    window.__nativeImagePickSink = function(name, url, size){
      const cur = nativePickJob;
      if(!cur) return;
      if(typeof cur.onPicked === 'function') cur.onPicked(name || '', url || '', size || 0);
    };
    try{
      invokeBridge('pickImage', []);
      return true;
    }catch(e){
      nativePickJob = null;
      window.__nativeImagePickSink = null;
      if(job && typeof job.onError === 'function') job.onError(e);
      return false;
    }
  }
  window.onNativeImagePickDone = function(okCount, failCount, errorMsg){
    const job = nativePickJob;
    nativePickJob = null;
    window.__nativeImagePickSink = null;
    if(job && typeof job.onDone === 'function') job.onDone(Number(okCount) || 0, Number(failCount) || 0, String(errorMsg || ''));
  };

  window.MenuMedia = {
    version: VERSION,
    saveWallPhotoData: saveWallPhotoData,
    saveDiaryPhotoData: saveDiaryPhotoData,
    savePhotoData: savePhotoData,
    nativeImagePickAvailable: nativeImagePickAvailable,
    hasNativeImagePickJob: hasNativeImagePickJob,
    beginNativeImagePick: beginNativeImagePick
  };
})();