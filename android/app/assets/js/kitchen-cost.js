/* =========================================================
     5. 成本 & 营养
     ========================================================= */
  function manualCostValue(v){
    if(typeof v === 'number') return Number.isFinite(v) ? v : NaN;
    if(typeof v !== 'string' || !/^\d+(?:\.\d+)?$/.test(v.trim())) return NaN;
    return Number(v.trim());
  }
  function ingredientCost(ing, factor){
    const name = String(ing && (ing.name || ing.ingredient) || '').trim();
    const pa = parseAmount(ing && ing.amount);
    if(!name) return { known:false, reason:'no_name' };
    const manual = manualCostValue(ing && ing.cost);
    if(Number.isFinite(manual) && manual >= 0 && manual <= 999999.99){
      const knownQty = !pa.loose && pa.qty != null;
      return { known:true, manual:true, name, cost: round2(manual * factor), need: knownQty ? round3(pa.qty * factor) : null, unit: pa.unit || '', unitPrice: round2(manual), priceUnit: '' };
    }
    if(pa.loose || pa.qty == null) return { known:false, reason:'amount', name };
    const need = round3(pa.qty * factor);
    const price = getUnitPrice(name);
    if(!price) return { known:false, reason:'price', name, need, unit: pa.unit };
    const conv = convert(need, pa.unit, price.unit);
    if(conv == null) return { known:false, reason:'unit', name, need, unit: pa.unit, priceUnit: price.unit };
    return { known:true, name, cost: round2(conv * price.price), need, unit: pa.unit, unitPrice: price.price, priceUnit: price.unit };
  }
  function dishCost(dish, servings){
    if(!dish) return { total:0, perServing:0, complete:true, items:[], missingPrice:[], unknownAmount:[], unitMismatch:[] };
    const base = Math.max(1, Number(dish.servings) || 2);
    const sv = Math.max(1, Number(servings) || Number(dish.defaultServings) || base);
    const factor = sv / base;
    const out = { total:0, perServing:0, complete:true, items:[], missingPrice:[], unknownAmount:[], unitMismatch:[] };
    (Array.isArray(dish.ingredients) ? dish.ingredients : []).forEach(ing => {
      const name = String(ing && (ing.name || ing.ingredient) || '').trim();
      if(!name) return;
      const r = ingredientCost(ing, factor);
      if(r.known){ out.items.push(r); out.total = round2(out.total + r.cost); }
      else if(r.reason === 'price'){ if(!out.missingPrice.some(x => x.name === name)) out.missingPrice.push({ name, unit: r.unit, qty: r.need }); out.complete = false; }
      else if(r.reason === 'unit'){ if(!out.unitMismatch.includes(name)) out.unitMismatch.push(name); out.complete = false; }
      else if(r.reason === 'amount'){ if(!out.unknownAmount.includes(name)) out.unknownAmount.push(name); out.complete = false; }
    });
    out.perServing = round2(out.total / sv);
    return out;
  }
  function dishNutrition(dish, servings){
    const st = getState();
    const nt = window.__menuNutritionTest;
    const out = { kcal:0, protein:0, fat:0, carbs:0, fiber:0, sodiumMg:0, matched:0, total:0, unmatched:[], uncounted:[], available:false };
    if(!dish) return out;
    const base = Math.max(1, Number(dish.servings) || 2);
    const sv = Math.max(1, Number(servings) || Number(dish.defaultServings) || base);
    const factor = sv / base;
    if(!nt || !Array.isArray(st.nutritionLibrary) || !st.nutritionLibrary.length) return out;
    const ings = Array.isArray(dish.ingredients) ? dish.ingredients : [];
    ings.forEach(ing => {
      const iname = String(ing && (ing.name || ing.ingredient) || '').trim();
      if(!iname) return;
      out.total++;
      const lib = nt.bestNutritionMatch(iname);
      if(!lib){ out.unmatched.push(iname); return; }
      const p = nt.parseIngredientGrams(ing);
      if(p.grams == null){ out.uncounted.push(iname + '（' + p.reason + '）'); return; }
      out.matched++;
      const p100 = lib.per100 || {};
      ['kcal','protein','fat','carbs','fiber','sodiumMg'].forEach(k => { out[k] += (Number(p100[k]) || 0) * p.grams * factor / 100; });
    });
    ['kcal','protein','fat','carbs','fiber','sodiumMg'].forEach(k => { out[k] = out[k] / sv; });
    out.available = out.matched > 0;
    return out;
  }
