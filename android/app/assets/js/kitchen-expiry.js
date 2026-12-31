/* =========================================================
     8. 临期提醒（合成每天的聚合提醒）
     ========================================================= */
  const EXPIRY_REMINDER_ID = '__expiry__';
  let expiryTimer = 0;
  function queueExpirySync(){
    if(expiryTimer) return;
    expiryTimer = setTimeout(() => { expiryTimer = 0; try{ syncExpiryReminder(); }catch(e){} }, 80);
  }
  window.KitchenRuntime = window.KitchenRuntime || {}; window.KitchenRuntime.queueExpirySync = queueExpirySync;
  function nextAtTime(hhmm){
    const parts = String(hhmm || '09:00').split(':');
    const hh = Math.max(0, Math.min(23, Number(parts[0]) || 0));
    const mm = Math.max(0, Math.min(59, Number(parts[1]) || 0));
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
    if(d.getTime() <= now.getTime() + 30000) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  function expiryTitle(s){
    if(s.expired > 0 && s.soon > 0) return `有 ${s.expired + s.soon} 样食材临期，其中 ${s.expired} 样已过期`;
    if(s.expired > 0) return `有 ${s.expired} 样食材已过期，请尽快处理`;
    return `有 ${s.soon} 样食材 ${soonDays()} 天内到期`;
  }
  function syncExpiryReminder(){
    ensure();
    const st = getState();
    if(!st) return { changed:false };
    const s = summary();
    const due = s.expired + s.soon;
    const idx = st.reminders.findIndex(r => r && (r.id === EXPIRY_REMINDER_ID || r.auto === 'expiry'));
    let changed = false;
    if(!st.household.expiryReminder || due <= 0){
      if(idx >= 0){ st.reminders.splice(idx, 1); changed = true; }
    }else{
      const title = expiryTitle(s);
      const at = nextAtTime(st.household.expiryTime);
      const prev = idx >= 0 ? st.reminders[idx] : null;
      const entry = { id: EXPIRY_REMINDER_ID, title, at, repeat:'daily', enabled:true, auto:'expiry' };
      if(!prev){ st.reminders.push(entry); changed = true; }
      else if(prev.title !== title || prev.at !== at || prev.repeat !== 'daily' || prev.enabled !== true){
        st.reminders[idx] = Object.assign({}, prev, entry); changed = true;
      }
    }
    if(changed){
      saveSafe();
      try{ if(window.mm3114Api && mm3114Api.syncReminders) mm3114Api.syncReminders(); }catch(e){}
      try{ if(typeof renderReminders === 'function') renderReminders(); }catch(e){}
    }
    return { changed, due };
  }
