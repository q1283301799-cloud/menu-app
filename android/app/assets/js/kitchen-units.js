/* Menu App · kitchen-units.js（从 kitchen-v4.js 拆出：单位换算 / 日期 / 格式化基础工具） */
(function(){
  'use strict';
  const pad2 = n => String(n).padStart(2, '0');
  const nowMs = () => Date.now();
  const getState = () => (typeof state !== 'undefined' ? state : null);
  function todayStr(){
    if(window.TimeUtil && TimeUtil.today) return TimeUtil.today();
    const d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function addDays(dateStr, n){
    if(window.TimeUtil && TimeUtil.addDays) return TimeUtil.addDays(dateStr, n);
    const d = new Date(dateStr + 'T00:00:00'); d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function uidK(prefix){ return (prefix || 'k') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  const round3 = n => Math.round((Number(n) || 0) * 1000) / 1000;
  const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const fmtQty = n => { const v = round3(n); return Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : String(v); };
  const fmtMoney = n => { const v = round2(n); return (Math.abs(v - Math.round(v)) < 1e-9) ? String(Math.round(v)) : v.toFixed(2).replace(/0$/, ''); };
  function normName(name){
    if(typeof pantryNormalize === 'function') return pantryNormalize(name);
    return String(name || '').toLowerCase().replace(/[\s（）()【】\[\]]/g, '');
  }
  function saveSafe(){
    try{ if(typeof save === 'function') save('kitchen'); else if(typeof saveNow === 'function') saveNow(); }catch(e){}
  }
  function toastSafe(msg){ try{ if(typeof toast === 'function') toast(msg); }catch(e){} }

  /* =========================================================
     1. 单位换算
     ========================================================= */
  const MASS = { mg:0.001, g:1, '克':1, kg:1000, '千克':1000, '公斤':1000, '斤':500, '两':50 };
  const VOL = { ml:1, '毫升':1, l:1000, '升':1000 };
  const COUNT_UNITS = ['个','只','颗','枚','根','条','把','棵','片','块','瓣','杯','碗','勺','大勺','小勺','汤匙','茶匙','滴','盒','袋','包','瓶','罐','头','穗','份','朵','粒','张','卷','板','听','桶','捆'];
  const UNIT_ALIAS = { '个':'个','只':'只','枚':'枚','颗':'颗' };
  function normUnit(u){
    const raw = String(u == null ? '' : u).trim();
    if(!raw) return null;
    const low = raw.toLowerCase();
    if(MASS[low] != null) return { dim:'mass', base:MASS[low], label: low };
    if(VOL[low] != null) return { dim:'vol', base:VOL[low], label: low };
    if(COUNT_UNITS.includes(raw)) return { dim:'count', base:0, label: raw };
    return null;
  }
  function convert(qty, from, to){
    const n = Number(qty);
    if(!isFinite(n)) return null;
    const a = normUnit(from), b = normUnit(to);
    if(!a || !b) return null;
    if(a.dim === b.dim && a.dim !== 'count') return round3(n * a.base / b.base);
    if(a.dim === 'count' && b.dim === 'count' && a.label === b.label) return round3(n);
    return null;
  }
  /* "6个"→{qty:6,unit:'个'}；"100 g"→{qty:100,unit:'g'}；"适量"→{qty:null,unit:'',loose:true} */
  function parseAmount(text){
    const s = String(text == null ? '' : text).trim();
    if(!s) return { qty:null, unit:'', loose:true };
    if(/^[-−]/.test(s)) return { qty:null, unit:'', loose:true };
    if(/适量|少许|少量|若干|随意|一点|些许|按需/.test(s)) return { qty:null, unit:'', loose:true };
    const m = /(\d+(?:\.\d+)?)\s*(kg|千克|公斤|mg|ml|毫升|汤匙|茶匙|大勺|小勺|g|克|斤|两|l|升|[个只颗粒枚根条把棵片块瓣杯碗勺滴盒袋包瓶罐头穗份朵粒张卷板听桶捆])?/i.exec(s);
    if(!m) return { qty:null, unit:'', loose:true };
    const qty = Number(m[1]);
    if(!isFinite(qty) || qty <= 0) return { qty:null, unit:'', loose:true };
    let unit = m[2] || '份';
    if(unit === 'L' || unit === 'l') unit = 'l';
    return { qty: round3(Math.min(100000, qty)), unit, loose:false };
  }
  function defaultPriceUnit(unit){
    const u = normUnit(unit);
    if(u && (u.dim === 'mass' || u.dim === 'vol')) return '斤';
    return unit || '份';
  }
  window.KitchenUnits = { pad2, nowMs, getState, todayStr, addDays, uidK, round3, round2, fmtQty, fmtMoney, normName, saveSafe, toastSafe, MASS, VOL, COUNT_UNITS, UNIT_ALIAS, normUnit, convert, parseAmount, defaultPriceUnit };
})();
