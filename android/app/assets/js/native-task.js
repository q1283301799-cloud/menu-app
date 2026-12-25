/* Menu App v3.145 — NativeTask
   统一 JS 侧原生异步任务协议：任务 ID 由 Android NativeTaskManager 生成（nt_*），
   支持完成/失败/取消/超时与快照；旧桥没有任务 API 时自动回退为不可用。 */
(function(){
  'use strict';
  const VERSION = '3.160';
  const tasks = new Map();
  function bridge(){ try{ return (typeof window !== 'undefined' && window.AndroidBridge) ? window.AndroidBridge : null; }catch(_){ return null; } }
  function available(){
    const b = bridge();
    return !!(b && typeof b.createNativeTask === 'function' && typeof b.completeNativeTask === 'function' && typeof b.cancelNativeTask === 'function');
  }
  function decodeOk(v){ return v === true || v === 1 || v === '1' || v === 'true'; }
  function settle(id, ok, payload){
    const rec = tasks.get(id);
    if(!rec || rec.done) return false;
    rec.done = true;
    if(rec.localTimer){ clearTimeout(rec.localTimer); rec.localTimer = null; }
    const value = { id: id, ok: !!ok, payload: payload == null ? '' : String(payload) };
    rec.result = value;
    if(ok) rec.resolve(value); else rec.reject(Object.assign(new Error(value.payload || '原生任务失败'), { task: value }));
    return true;
  }
  window.onNativeTaskDone = function(id, type, ok, payload){
    const normalized = String(id || '');
    settle(normalized, decodeOk(ok), payload);
  };
  function start(type, timeoutMs){
    const b = bridge();
    if(!available()) throw new Error('原生任务管理器不可用');
    const id = String(b.createNativeTask(String(type || 'task'), Math.max(0, Number(timeoutMs) || 0)) || '');
    if(!id) throw new Error('原生任务创建失败');
    return id;
  }
  function track(id, timeoutMs){
    if(tasks.has(id)) return tasks.get(id).promise;
    let resolve, reject;
    const promise = new Promise((res, rej)=>{ resolve = res; reject = rej; });
    const rec = { id: id, done: false, resolve: resolve, reject: reject, promise: promise, localTimer: null };
    const t = Math.max(0, Number(timeoutMs) || 0);
    if(t > 0){
      rec.localTimer = setTimeout(function(){
        try{ bridge() && bridge().cancelNativeTask && bridge().cancelNativeTask(id); }catch(_){ /* ignore */ }
        settle(id, false, '本地等待超时');
      }, t + 1500);
    }
    promise.catch(function(){ /* ignore */ });
    tasks.set(id, rec);
    return promise;
  }
  function complete(id, ok, payload){
    const b = bridge();
    try{ if(b && typeof b.completeNativeTask === 'function') b.completeNativeTask(String(id || ''), !!ok, payload == null ? '' : String(payload)); }catch(_){ /* ignore */ }
    return settle(String(id || ''), !!ok, payload);
  }
  function fail(id, message){
    const b = bridge();
    try{ if(b && typeof b.failNativeTask === 'function') b.failNativeTask(String(id || ''), message == null ? '' : String(message)); }catch(_){ /* ignore */ }
    return settle(String(id || ''), false, message || 'failed');
  }
  function cancel(id){
    const key = String(id || '');
    try{ const b = bridge(); if(b && typeof b.cancelNativeTask === 'function') b.cancelNativeTask(key); }catch(_){ /* ignore */ }
    return settle(key, false, 'cancelled');
  }
  function run(type, timeoutMs, starter){
    let id;
    try{ id = start(type, timeoutMs); }catch(e){ return Promise.reject(e); }
    const p = track(id, timeoutMs);
    try{
      const ret = typeof starter === 'function' ? starter(id) : null;
      if(ret === false || ret === null) fail(id, '启动失败');
      else if(ret && typeof ret.then === 'function') ret.then(function(v){
        if(v === false) fail(id, '启动失败');
      }, function(err){ fail(id, err && err.message ? err.message : String(err || '启动失败')); });
    }catch(e){ fail(id, e && e.message ? e.message : String(e || '启动失败')); }
    return p;
  }
  function stats(){
    const b = bridge();
    try{ return b && typeof b.getNativeTaskStats === 'function' ? JSON.parse(b.getNativeTaskStats() || '{}') : {}; }catch(_){ return {}; }
  }
  function task(id){
    const b = bridge();
    try{ return b && typeof b.getNativeTask === 'function' ? JSON.parse(b.getNativeTask(String(id || '')) || '{}') : {}; }catch(_){ return {}; }
  }
  window.MenuNativeTasks = {
    version: VERSION,
    available: available,
    start: start,
    track: track,
    complete: complete,
    fail: fail,
    cancel: cancel,
    run: run,
    stats: stats,
    task: task
  };
})();