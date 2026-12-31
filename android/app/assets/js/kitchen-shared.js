/* Menu App · kitchen-shared.js（公共查询/转义与已拆模块的解构桥接） */
/* =========================================================
   Menu App · kitchen-v4.js  (v3.118)
   厨房业务闭环：库存批次 / 流水台账 / FIFO 扣减 / 采购入库 /
   缺料进采购 / 剩菜生成 / 临期提醒 / 撤销 / 丢弃浪费记录 /
   菜品成本与营养估算 / 过敏原自动映射 / 库存感知周菜单 / 厨房看板
   —— 全部通过挂载 window 提供测试接口：window.MenuInventory / window.KitchenV4
   ========================================================= */
  const qs = s => document.querySelector(s);
  const qsa = s => Array.from(document.querySelectorAll(s));
  const escH = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const { pad2, nowMs, getState, todayStr, addDays, uidK, round3, round2, fmtQty, fmtMoney, normName, saveSafe, toastSafe, MASS, VOL, COUNT_UNITS, UNIT_ALIAS, normUnit, convert, parseAmount, defaultPriceUnit } = window.KitchenUnits;
  const { ALLERGEN_RULES, autoAllergens, dishAllergens, kwList, allergenMatch, profileHitsV2, dishDietHitsV2, familyHitsV2, safeHitsV2 } = window.KitchenAllergens;
  const { ensure, daysLeft, soonDays, pruneLog, pushLog, list, findBatch, batchesOf, setUnitPrice, getUnitPrice, add, consume, revert, waste, removeBatch, summary, groups, logOf, allLogs, isReverted } = window.KitchenInventoryCore;
