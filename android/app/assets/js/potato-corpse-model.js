/* v3.142 烧土豆夜间赶尸数据模型（从 potato-game.js 拆出） */
(function(){
  const CORPSE_TYPES = {
    normal: { name:'普通亡客', reward:100, color:'#b9c2d0', desc:'等太久灵魂出窍的顾客' },
    rich: { name:'富贵亡客', reward:250, color:'#ffd86b', desc:'吃撑了也要体面离开' },
    lost: { name:'迷路亡客', reward:250, color:'#8fd7ff', desc:'在夜路里找不到方向' },
    special: { name:'特殊亡客', reward:500, color:'#e7a6ff', desc:'夜间剧情任务，奖励稀有材料' }
  };
  const CORPSE_ITEMS = {
    talisman: { name:'镇尸符', price:20, color:'#ffd86b', desc:'防止亡客失控' },
    bell: { name:'赶尸铃', price:35, color:'#e8c47a', desc:'控制队伍前进' },
    lantern: { name:'引魂灯', price:30, color:'#8fd7ff', desc:'照亮夜路防迷路' },
    rope: { name:'赶尸绳', price:25, color:'#d39b62', desc:'额外保险，抵消一次失控' }
  };
  const CORPSE_ACH = {
    first_escort: '第一次赶尸',
    streak5: '连续成功 5 次',
    no_rope: '不用赶尸绳完成',
    all_types: '完成全部四种亡客',
    hidden_escort: '解锁隐藏赶尸人',
    night_master: '夜行大师'
  };
  function defaultCorpse(){
    return { version:1, inventory:{talisman:0,bell:0,lantern:0,rope:0}, tasks:[], seq:1, active:null, result:null,
      achievements:{}, completed:0, streak:0, specialDone:0, types:{}, npc:{hired:false,cd:0}, unlockedNpc:false, title:'', refreshed:0 };
  }
  function normalizeCorpse(raw){
    const d = defaultCorpse();
    if(!raw || typeof raw !== 'object') return d;
    const inv = raw.inventory && typeof raw.inventory === 'object' ? raw.inventory : {};
    Object.keys(d.inventory).forEach(k=>{ d.inventory[k] = Math.max(0, Math.min(9999, Math.floor(Number(inv[k])||0))); });
    d.seq = Math.max(1, Math.floor(Number(raw.seq)||1));
    d.completed = Math.max(0, Math.floor(Number(raw.completed)||0));
    d.streak = Math.max(0, Math.floor(Number(raw.streak)||0));
    d.specialDone = Math.max(0, Math.floor(Number(raw.specialDone)||0));
    d.unlockedNpc = !!raw.unlockedNpc;
    d.title = typeof raw.title === 'string' ? raw.title.slice(0, 40) : '';
    d.achievements = raw.achievements && typeof raw.achievements === 'object' ? raw.achievements : {};
    d.types = raw.types && typeof raw.types === 'object' ? raw.types : {};
    d.npc = { hired: !!(raw.npc && raw.npc.hired), cd: Math.max(0, Math.min(120, Number(raw.npc && raw.npc.cd)||0)) };
    d.tasks = Array.isArray(raw.tasks) ? raw.tasks.filter(x=>x && x.id && CORPSE_TYPES[x.type]).slice(-6).map(x=>({
      id:String(x.id).slice(0,40), type:x.type, status:['pending','ready','escorting','delivered','failed'].includes(x.status)?x.status:'pending',
      created:Number(x.created)||Date.now(), source:String(x.source||'事件').slice(0,20), notified:!!x.notified
    })) : [];
    d.active = raw.active && typeof raw.active === 'object' && raw.active.taskId ? raw.active : null;
    if(d.active){
      d.active = { taskId:String(d.active.taskId), progress:Math.max(0,Math.min(99,Number(d.active.progress)||0)), timeLeft:Math.max(1,Math.min(60,Number(d.active.timeLeft)||45)),
        control:Math.max(1,Math.min(3,Math.floor(Number(d.active.control)||3))), event:d.active.event && typeof d.active.event==='object' ? d.active.event : null,
        nextEvent:Math.max(1,Math.min(12,Number(d.active.nextEvent)||5)), bellBoost:0, bellCd:0, usedRope:!!d.active.usedRope,
        ropeGuard:!!d.active.ropeGuard, charges:d.active.charges && typeof d.active.charges==='object' ? d.active.charges : {talisman:1,bell:2,lantern:1},
        taps:Math.max(0,Number(d.active.taps)||0), events:Math.max(0,Number(d.active.events)||0), savedAt:Number(d.active.savedAt)||Date.now() };
    }
    d.result = raw.result && typeof raw.result === 'object' ? raw.result : null;
    return d;
  }
  window.PotatoCorpseModel = { CORPSE_TYPES, CORPSE_ITEMS, CORPSE_ACH, defaultCorpse, normalizeCorpse };
})();
