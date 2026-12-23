/* Synced from inline game in index.html (v3.99+). Kept as fallback for dynamic reload. */
/* 烧土豆 — 轻量 Canvas 小游戏（无外部图片/音频，本地存档） */
(function(){
  const overlay = document.getElementById('potatoGame');
  const canvas = /** @type {HTMLCanvasElement|null} */ (document.getElementById('potatoCanvas'));
  if(!overlay || !canvas) return;
  const ctx = canvas.getContext('2d');
  const W = 360, H = 640;
  const SAVE_KEY = 'menu-potato-save-v2';
  const POTATO_SKINS = [
    { id:'classic', name:'原味土豆', color:'#c98b4b', shade:'#9a6532', price:0 },
    { id:'gold', name:'黄金土豆', color:'#e6b84a', shade:'#b8841f', price:80 },
    { id:'purple', name:'紫薯土豆', color:'#8c5a9e', shade:'#65406f', price:150 }
  ];
  const OVEN_SKINS = [
    { id:'clay', name:'土灶', body:'#6d4a35', edge:'#4b3022', price:0 },
    { id:'iron', name:'铁炉', body:'#59636e', edge:'#343c45', price:120 },
    { id:'neon', name:'霓虹炉', body:'#245f5b', edge:'#123b39', price:200 }
  ];

  /* ===================== v3.142 夜间赶尸系统（亡客回收） ===================== */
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
  function ensureCorpse(){
    if(!save.corpse || typeof save.corpse !== 'object') save.corpse = defaultCorpse();
    if(!save.corpse.inventory) save.corpse.inventory = defaultCorpse().inventory;
    if(!Array.isArray(save.corpse.tasks)) save.corpse.tasks = [];
    if(!save.corpse.achievements) save.corpse.achievements = {};
    if(!save.corpse.types) save.corpse.types = {};
    if(!save.corpse.npc) save.corpse.npc = {hired:false,cd:0};
    return save.corpse;
  }

  let save = loadSave();
  let screen = 'menu';
  let running = false, raf = 0, last = 0;
  let audio = null;
  let hits = [];
  let power = 0.55, coldWind = 0, coldUntil = 0, autoMode = false;
  let session = null;
  let transition = 0;

  function loadDefaultSave(){ return { coins:0, best:0, potatoSkin:'classic', ovenSkin:'clay', unlockedPotato:['classic'], unlockedOven:['clay'], tutorialDone:false, storyDone:false, autoMode:false, autoServed:0, autoCoins:0, restUpgrades:{speed:0,tray:0,queue:0,patience:0,auto:false}, bgmOn:true, restTutorialDone:false, shards:0, gunLevel:0, saveVersion:2, corpse:defaultCorpse() }; }
  function loadSave(){
    try{
      const o = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
      return {
        coins: Math.max(0, Number(o.coins) || 0),
        best: Math.max(0, Number(o.best) || 0),
        potatoSkin: POTATO_SKINS.some(s=>s.id===o.potatoSkin) ? o.potatoSkin : 'classic',
        ovenSkin: OVEN_SKINS.some(s=>s.id===o.ovenSkin) ? o.ovenSkin : 'clay',
        unlockedPotato: Array.isArray(o.unlockedPotato) && o.unlockedPotato.length ? o.unlockedPotato : ['classic'],
        unlockedOven: Array.isArray(o.unlockedOven) && o.unlockedOven.length ? o.unlockedOven : ['clay'],
        tutorialDone: !!o.tutorialDone,
        storyDone: !!o.storyDone,
        autoMode: !!o.autoMode,
        autoServed: Math.max(0, Number(o.autoServed)||0),
        autoCoins: Math.max(0, Number(o.autoCoins)||0),
        restUpgrades: o.restUpgrades && typeof o.restUpgrades === 'object' ? o.restUpgrades : {speed:0,tray:0,queue:0,patience:0,auto:false},
        bgmOn: o.bgmOn !== false,
        restTutorialDone: !!o.restTutorialDone,
        shards: Math.max(0, Number(o.shards)||0),
        gunLevel: Math.max(0, Number(o.gunLevel)||0),
        saveVersion: 2,
        corpse: normalizeCorpse(o.corpse)
      };
    }catch(e){
      return { coins:0, best:0, potatoSkin:'classic', ovenSkin:'clay', unlockedPotato:['classic'], unlockedOven:['clay'], tutorialDone:false, storyDone:false, autoMode:false, autoServed:0, autoCoins:0, restUpgrades:{speed:0,tray:0,queue:0,patience:0,auto:false}, bgmOn:true, restTutorialDone:false, shards:0, gunLevel:0, saveVersion:2, corpse: defaultCorpse() };
    }
  }
  function persist(){
    try{ localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }catch(e){}
  }
  function potatoSkin(){ return POTATO_SKINS.find(s=>s.id===save.potatoSkin) || POTATO_SKINS[0]; }
  function ovenSkin(){ return OVEN_SKINS.find(s=>s.id===save.ovenSkin) || OVEN_SKINS[0]; }

  function sfx(kind){
    try{
      if(!audio || audio.state === 'closed') audio = new (window.AudioContext || window.webkitAudioContext)();
      if(audio.state === 'suspended') audio.resume();
      const map = {
        click:[520,0.05,'square',0.04], place:[280,0.08,'triangle',0.05],
        ready:[880,0.16,'sine',0.07], burn:[120,0.25,'sawtooth',0.06],
        coin:[1180,0.08,'square',0.04], wind:[220,0.2,'sine',0.05]
      };
      const cfg = map[kind] || map.click;
      const osc = audio.createOscillator(), gain = audio.createGain();
      osc.type = cfg[2]; osc.frequency.value = cfg[0];
      gain.gain.setValueAtTime(cfg[3], audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + cfg[1]);
      osc.connect(gain); gain.connect(audio.destination);
      osc.start(); osc.stop(audio.currentTime + cfg[1] + 0.02);
    }catch(e){}
  }



  let bgmTimer = null, bgmMaster = null, bgmIdx = 0;
  // 原创主题曲：中东音阶 + 8bit 旋律，参考沙威玛经营小游戏的欢快节奏，不复制原曲旋律。
  const BGM_MELODY = [293.66,369.99,440.00,392.00,369.99,311.13,293.66,220.00,
                      293.66,369.99,466.16,440.00,392.00,369.99,311.13,293.66,
                      220.00,293.66,369.99,392.00,440.00,466.16,523.25,440.00,
                      392.00,369.99,311.13,293.66,311.13,369.99,392.00,293.66];
  const BGM_BASS = [146.83,146.83,220.00,220.00,233.08,233.08,196.00,196.00];
  function startSynthBgm(){
    if(!save.bgmOn || bgmTimer) return;
    try{
      if(!audio || audio.state === 'closed') audio = new (window.AudioContext || window.webkitAudioContext)();
      if(audio.state === 'suspended') audio.resume();
      if(!bgmMaster){ bgmMaster = audio.createGain(); bgmMaster.gain.value = 0.05; bgmMaster.connect(audio.destination); }
      let noiseBuf = null;
      try{
        noiseBuf = audio.createBuffer(1, audio.sampleRate * 0.08, audio.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for(let i=0;i<d.length;i++) d[i] = Math.random()*2-1;
      }catch(e){}
      const tick = ()=>{
        if(!save.bgmOn || !audio || !bgmMaster) return;
        try{
          const t = audio.currentTime, step = bgmIdx % 32;
          const f = BGM_MELODY[step];
          const o = audio.createOscillator(), g = audio.createGain();
          o.type = step % 4 === 0 ? 'square' : 'triangle'; o.frequency.value = f;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(step % 4 === 0 ? 0.7 : 0.45, t + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
          o.connect(g); g.connect(bgmMaster); o.start(t); o.stop(t + 0.25);
          if(step % 4 === 0){
            const b = audio.createOscillator(), bg = audio.createGain();
            b.type = 'sine'; b.frequency.value = BGM_BASS[(step/4)|0];
            bg.gain.setValueAtTime(0.0001, t); bg.gain.exponentialRampToValueAtTime(0.6, t+0.03); bg.gain.exponentialRampToValueAtTime(0.0001,t+0.7);
            b.connect(bg); bg.connect(bgmMaster); b.start(t); b.stop(t+0.75);
          }
          if(step % 2 === 0){
            const k = audio.createOscillator(), kg = audio.createGain();
            k.type='sine'; k.frequency.setValueAtTime(120,t); k.frequency.exponentialRampToValueAtTime(50,t+0.12);
            kg.gain.setValueAtTime(0.55,t); kg.gain.exponentialRampToValueAtTime(0.0001,t+0.14);
            k.connect(kg); kg.connect(bgmMaster); k.start(t); k.stop(t+0.16);
          }
          if(noiseBuf && step % 2 === 1){
            const n = audio.createBufferSource(), ng = audio.createGain(), hp = audio.createBiquadFilter();
            n.buffer = noiseBuf; hp.type='highpass'; hp.frequency.value=5000;
            ng.gain.setValueAtTime(0.08,t); ng.gain.exponentialRampToValueAtTime(0.0001,t+0.06);
            n.connect(hp); hp.connect(ng); ng.connect(bgmMaster); n.start(t); n.stop(t+0.08);
          }
          bgmIdx++;
        }catch(e){}
      };
      tick();
      bgmTimer = setInterval(tick, 240);
    }catch(e){}
  }
  function startBgm(){
    if(!save.bgmOn) return;
    startSynthBgm();
  }
  function stopBgm(){
    if(bgmTimer){ clearInterval(bgmTimer); bgmTimer=null; }
    if(bgmMaster){ try{ bgmMaster.disconnect(); }catch(e){} bgmMaster=null; }
  }
  function updateBgmBtn(){
    const btn = document.getElementById('potatoBgmBtn');
    if(btn){ btn.classList.toggle('on', !!save.bgmOn); btn.title = save.bgmOn ? '关闭原创主题曲' : '开启原创主题曲'; btn.style.opacity = save.bgmOn ? '1' : '.45'; }
  }
  function toggleBgm(){
    save.bgmOn = !save.bgmOn; persist();
    if(save.bgmOn){ startBgm(); } else { stopBgm(); }
    updateBgmBtn();
  }
  document.getElementById('potatoBgmBtn') && (document.getElementById('potatoBgmBtn').onclick = toggleBgm);

  function makeOrder(){ return { name:['上班族','学生','外卖员','阿姨','摄影师'][Math.floor(Math.random()*5)], want:1 + Math.floor(Math.random()*3), left:0 }; }
  function newCustomer(){
    if(!session) return;
    session.order = makeOrder();
    session.order.left = session.order.want;
    session.patienceMax = Math.max(28, 46 - Math.floor(session.served/6)*3);
    session.patience = session.patienceMax;
    session.customers++;
  }
  function resetSession(){
    session = {
      timeLeft: 60, score: 0, combo: 0, maxCombo: 0, served: 0,
      coinsEarned: 0, potato: newPotato(), nextBonus:false, cooling: 0, nextWind: 6 + Math.random() * 5,
      message: '', messageUntil: 0,
      customers: 0, order: makeOrder(), patience: 42, patienceMax: 42
    };
    newCustomer();
  }
  function newPotato(bonus){
    const r = Math.random();
    const size = bonus ? 'xl' : (r < 0.28 ? 'small' : r < 0.82 ? 'medium' : 'large');
    return {
      size,
      x: W/2 + (Math.random()*18 - 9),
      y: 410,
      progress: 0,
      temp: 22,
      stress: 0,
      state: 'raw', // raw, baking, perfect, burnt
      timer: 0,
      wobble: Math.random() * Math.PI * 2
    };
  }
  const SIZE_LABEL = { small:'小土豆', medium:'中土豆', large:'大土豆', xl:'加餐巨型土豆' };
  const SIZE_FACTOR = { small:1.28, medium:1.0, large:0.72, xl:0.55 };

  function targetTemp(){ return 110 + power * 230 - (coldWind > 0 ? 85 : 0); }

  function update(dt){
    if(screen !== 'play' || !session) return;
    session.timeLeft -= dt;
    if(coldWind > 0) coldWind = Math.max(0, coldWind - dt);
    if(autoMode){
      const desired = 205;
      power = Math.max(0, Math.min(1, (desired - 110 + (coldWind > 0 ? 85 : 0)) / 230));
    }
    if(session.order){
      session.patience -= dt;
      if(session.patience <= 0){
        session.combo = 0; session.score = Math.max(0, session.score - 5);
        setMessage('顾客等太久走了…', 1.5);
        newCustomer();
      }
    }
    session.nextWind -= dt;
    if(session.nextWind <= 0 && coldWind <= 0){
      coldWind = 2.2; session.nextWind = 8 + Math.random() * 6;
      setMessage('冷风来了！调大火力', 1.8); sfx('wind');
    }
    let p = session.potato;
    if(p.state === 'perfect' || p.state === 'burnt'){
      p.timer -= dt;
      if(p.timer <= 0){
        const bonus = !!session.nextBonus; session.nextBonus = false;
        p = session.potato = newPotato(bonus);
        if(bonus) setMessage('加餐：巨型土豆 +5', 1.4);
      }
      if(session.timeLeft <= 0){ finish(); }
      return;
    }
    const target = targetTemp();
    p.temp += (target - p.temp) * Math.min(1, dt * 1.8);
    p.wobble += dt * 3;
    if(p.state === 'raw' || p.state === 'baking'){
      if(p.temp >= 150) p.state = 'baking';
      let rate = 0;
      if(p.temp >= 180 && p.temp <= 235) rate = 0.17;
      else if(p.temp > 235) rate = 0.28;
      else if(p.temp >= 150) rate = 0.045;
      p.progress += rate * SIZE_FACTOR[p.size] * dt;
      if(p.temp > 255) p.stress += dt;
      else p.stress = Math.max(0, p.stress - dt * 0.8);
      if(p.temp > 275) p.progress += 0.12 * dt;
      if(p.stress > 2.4 && p.progress < 1){ burn(); }
      else if(p.progress >= 1){ serve(); }
    }
    if(session.timeLeft <= 0){ finish(); }
  }
  function setMessage(text, sec){ if(session){ session.message = text; session.messageUntil = session.timeLeft - sec; } }
  function serve(){
    const p = session.potato;
    if(p.state === 'perfect' || p.state === 'burnt') return;
    p.state = 'perfect'; p.timer = 0.75;
    session.combo++; session.maxCombo = Math.max(session.maxCombo, session.combo);
    session.served++;
    if(session.order && session.order.left > 0){
      session.order.left--;
      if(session.order.left <= 0){ session.customers++; session.patience = session.patienceMax; session.order = makeOrder(); session.order.left = session.order.want; }
    }
    const isXL = p.size === 'xl';
    const gain = 10 + Math.min(20, (session.combo - 1) * 2) + (isXL ? 5 : 0);
    const coins = 2 + Math.floor(session.combo / 4) + (isXL ? 5 : 0);
    session.score += gain; session.coinsEarned += coins;
    save.coins += coins;
    if(autoMode){ save.autoServed = (save.autoServed||0) + 1; save.autoCoins = (save.autoCoins||0) + coins; }
    if(session.served % 5 === 0) session.nextBonus = true;
    setMessage((isXL ? '巨无霸汉娜烧土豆！' : '汉娜烧土豆卖出！') + '+' + gain, 1.2); sfx('ready'); persist();
  }
  function burn(){
    const p = session.potato;
    if(p.state === 'perfect' || p.state === 'burnt') return;
    p.state = 'burnt'; p.timer = 0.9;
    session.combo = 0; session.score = Math.max(0, session.score - 5);
    setMessage('烤焦了！', 1.5); sfx('burn');
  }
  function finish(){
    screen = 'result';
    if(session.score > save.best){ save.best = session.score; }
    persist();
    sfx('coin');
    if(autoMode){ setTimeout(()=>{ if(autoMode){ resetSession(); screen='play'; } }, 900); }
  }

  function clickSound(){ sfx('click'); }

  function drawText(text, x, y, size, color, align){
    ctx.fillStyle = color || '#f4e8d0';
    ctx.font = 'bold ' + size + 'px "Courier New", monospace';
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }
  function roundRect(x,y,w,h,r,fill,stroke){
    ctx.beginPath();
    ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r);
    ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath();
    if(fill){ ctx.fillStyle = fill; ctx.fill(); }
    if(stroke){ ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  }
  function button(id,label,x,y,w,h,color){
    roundRect(x,y,w,h,14,color || '#8a4b2a','#f4d9a6');
    drawText(label, x+w/2, y+h/2, 18, '#fff8e8');
    hits.push({ id, x, y, w, h });
  }
  function drawPotato(x,y,r,skin,state,rot){
    ctx.save(); ctx.translate(x,y); ctx.rotate(rot || 0);
    let color = skin.color;
    if(state === 'burnt') color = '#2c2622';
    else if(state === 'perfect') color = skin.id === 'gold' ? '#ffd86b' : '#d9a441';
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0,0,r,r*0.78,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle = state === 'burnt' ? '#161210' : 'rgba(0,0,0,.16)';
    ctx.beginPath(); ctx.arc(-r*0.32,-r*0.25,r*0.1,0,Math.PI*2); ctx.arc(r*0.28,-r*0.2,r*0.09,0,Math.PI*2); ctx.fill();
    if(state === 'burnt'){
      ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-r*.5,0); ctx.lineTo(r*.5,0); ctx.stroke();
    }else{
      ctx.fillStyle = '#3a2110'; ctx.beginPath(); ctx.arc(-r*.3,-r*.2,r*.07,0,Math.PI*2); ctx.arc(r*.25,-r*.18,r*.07,0,Math.PI*2); ctx.fill();
    }
    ctx.restore();
  }


  // ===== 汉娜土豆餐店：顾客 + 原料 + 炸锅/蒸锅 + 自动厨师 =====
  const REST_ING = [
    {id:'potato', name:'生土豆', color:'#c99a52'},
    {id:'oil', name:'食用油', color:'#e7c34e'},
    {id:'salt', name:'盐', color:'#e8e2d4'},
    {id:'cheese', name:'芝士', color:'#f2b93b'},
    {id:'ketchup', name:'番茄酱', color:'#cf4b3a'},
    {id:'onion', name:'洋葱碎', color:'#d8b3d6'},
    {id:'bacon', name:'培根片', color:'#b45b4c'}
  ];
  const REST_RECIPES = [
    {id:'fries', name:'原味炸薯条', need:['potato'], machine:'fryer', price:10, day:1},
    {id:'saltfries', name:'盐焗薯条', need:['potato','salt'], machine:'fryer', price:16, day:1},
    {id:'cheesefries', name:'芝士薯条', need:['potato','salt','cheese'], machine:'fryer', price:24, day:2},
    {id:'ketchupfries', name:'番茄酱薯条', need:['potato','ketchup'], machine:'fryer', price:20, day:2},
    {id:'baconmash', name:'培根土豆泥', need:['potato','bacon'], machine:'steamer', price:28, day:3},
    {id:'onionmash', name:'洋葱芝士土豆泥', need:['potato','onion','cheese'], machine:'steamer', price:36, day:4}
  ];
  let rest = null;
  function restUp(){ return save.restUpgrades || (save.restUpgrades = {speed:0, tray:0, queue:0, patience:0, auto:false}); }
  function restRecipe(id){ return REST_RECIPES.find(r=>r.id===id); }
  function restUnlocked(){ const d = rest ? rest.day : 1; return REST_RECIPES.filter(r=>r.day <= d); }
  function restTrayCap(){ return 2 + (restUp().tray||0); }
  function restQueueCap(){ return 2 + (restUp().queue||0); }
  function restCookTime(){ return Math.max(1.8, 4.2 - (restUp().speed||0)*0.55); }
  function restPatience(){ return 30 + (restUp().patience||0)*8; }
  function restStart(auto){
    rest = {day:1, served:0, customers:[], tray:[], ready:null,
      fryer:{busy:false,t:0,dish:null}, steamer:{busy:false,t:0,dish:null},
      auto:!!auto, autoCd:0.6, autoStep:'idle', paused:false, gunMode:false, gunCd:0, shardsFx:[], speed:1, lastSpeed:1, msg:'点击原料放到托盘，再点炸锅/蒸锅', msgT:4, nextCustomer:0};
    if(!save.restUpgrades) save.restUpgrades={speed:0,tray:0,queue:0,patience:0,auto:false};
    for(let i=0;i<2;i++) restSpawn();
    screen='rest';
    if(!save.restTutorialDone) setTimeout(()=>{ try{ showTutorial(false,'rest'); }catch(e){} }, 450);
  }
  const REST_NAMES = ['想吃里脊饼喵','莫檩','臭鼬','社长','vol','狐叔','空谷幽兰','优香','水夕','小草','邢豪','鸢语','伊诺','小莫','莳雨','牛奶','Fan','11','铃老师','木木','cc','沧月'];
  const REST_COLORS = ['#6f9bd1','#c76b5a','#6fa86f','#d1b05a'];
  function restSpawn(){
    if(!rest || rest.customers.length >= restQueueCap()) return;
    const pool = restUnlocked();
    const r = pool[Math.floor(Math.random()*pool.length)];
    const special = Math.random() < 0.12 && !rest.customers.some(c=>c.special);
    const name = special ? '辽源' : REST_NAMES[Math.floor(Math.random()*REST_NAMES.length)];
    rest.customers.push({recipe:r.id, patience:restPatience(), max:restPatience(), name, special, color:special?'#ffd86b':REST_COLORS[Math.floor(Math.random()*REST_COLORS.length)]});
  }
  function restMsg(t){ if(rest){ rest.msg=t; rest.msgT=2.2; } }
  function restAdd(id){
    if(!rest) return;
    if(rest.tray.length >= restTrayCap()) return restMsg('托盘满了');
    rest.tray.push(id); restMsg('放入托盘：' + (REST_ING.find(i=>i.id===id)||{}).name);
  }
  function restMatch(machine){
    const need = rest.tray.slice().sort().join(',');
    return restUnlocked().find(r=>r.machine===machine && r.need.slice().sort().join(',') === need) || null;
  }
  function restMachine(machineId){
    if(!rest) return;
    const m = rest[machineId];
    if(m.ready){ rest.ready = m.ready; m.ready=null; restMsg('已取出：' + restRecipe(rest.ready).name); return; }
    if(m.busy){ restMsg('还在烹饪…'); return; }
    const recipe = restMatch(machineId);
    if(!recipe){ restMsg('原料和这台机器不匹配'); return; }
    rest.tray=[]; m.busy=true; m.t=restCookTime(); m.dish=recipe.id; restMsg('开始制作：' + recipe.name);
  }
  function restServe(ci){
    if(!rest) return;
    if(!rest.ready) return restMsg('没有做好的餐品');
    const c = rest.customers[ci]; if(!c) return;
    const dish = restRecipe(rest.ready);
    if(c.recipe !== dish.id){ restMsg('不是这位顾客点的'); return; }
    const extra = c.special ? 50 : 0;
    save.coins += dish.price + extra; rest.served++; rest.ready=null;
    rest.customers.splice(ci,1);
    restMsg(c.special ? '辽源特殊订单！+' + (dish.price+extra) : '卖出 ' + dish.name + ' +' + dish.price);
    sfx('coin'); persist();
    if(rest.served >= 8){ rest.day++; rest.served=0; restMsg('第 ' + rest.day + ' 天，解锁更复杂餐品'); }
    restSpawn();
  }
  function restUpgradeBuy(kind){
    const u=restUp(); const cfg={speed:[120,150],tray:[100,130],queue:[140,180],patience:[120,150],auto:[300,300]};
    const lv = kind==='auto' ? (u.auto?1:0) : (u[kind]||0);
    if(kind==='auto' && u.auto) return restMsg('自动厨师已解锁');
    const price = kind==='auto' ? 300 : cfg[kind][Math.min(1,lv)];
    if(save.coins < price) return restMsg('金币不足，还差 ' + (price-save.coins));
    save.coins -= price;
    if(kind==='auto') u.auto=true; else u[kind]=lv+1;
    persist(); restMsg('升级成功'); sfx('coin');
  }
  function updateRestaurant(dt){
    if(!rest || rest.paused) return;
    if(!rest.speed) return;
    dt *= (rest.speed || 1);
    if(rest.msgT>0) rest.msgT-=dt;
    if(rest.gunCd>0) rest.gunCd-=dt;
    if(rest.shardsFx && rest.shardsFx.length){ rest.shardsFx.forEach(f=>{ f.x+=f.vx*dt; f.y+=f.vy*dt; f.vy+=260*dt; f.life-=dt; }); rest.shardsFx=rest.shardsFx.filter(f=>f.life>0); }
    ['fryer','steamer'].forEach(k=>{ const m=rest[k]; if(m.busy){ m.t-=dt; if(m.t<=0){ m.busy=false; m.ready=m.dish; m.dish=null; sfx('ready'); } } });
    rest.nextCustomer -= dt;
    if(rest.nextCustomer<=0){ rest.nextCustomer = 7 + Math.random()*5; restSpawn(); }
    rest.corpseCd = (rest.corpseCd == null ? 18 : rest.corpseCd) - dt;
    if(rest.corpseCd <= 0){ rest.corpseCd = 42 + Math.random()*18; if(spawnCorpse(Math.random()<0.22?'special':(Math.random()<0.5?'rich':'lost'), '夜间顾客')) restMsg('夜间出现亡客，去主菜单「夜间赶尸」处理'); }
    updateCorpseAuto(dt);
    for(let i=rest.customers.length-1;i>=0;i--){ const c=rest.customers[i]; c.patience-=dt; if(c.patience<=0){ rest.customers.splice(i,1); const t=maybeSpawnCorpse('wait'); restMsg(t ? '顾客等太久晕倒，变成'+CORPSE_TYPES[t.type].name : '顾客等太久走了'); } }
    if(rest.auto && restUp().auto){
      rest.autoCd -= dt;
      if(rest.autoCd<=0){
        rest.autoCd = 0.7;
        if(rest.ready){ const i = rest.customers.findIndex(c=>c.recipe===rest.ready); if(i>=0){ restServe(i); } }
        else if(rest.fryer.ready || rest.steamer.ready){ restMachine(rest.fryer.ready?'fryer':'steamer'); }
        else if(!rest.fryer.busy || !rest.steamer.busy){
          const c = rest.customers[0];
          if(c){ const r=restRecipe(c.recipe); if(r){ rest.tray = r.need.slice(); restMachine(r.machine); } }
        }
      }
    }
  }

  function drawDishIcon(id,x,y,s){
    const r=restRecipe(id)||{name:'?', machine:''};
    ctx.save(); ctx.translate(x,y); ctx.scale(s,s);
    ctx.fillStyle='#e8d2b2'; ctx.beginPath(); ctx.ellipse(0,6,18,6,0,0,Math.PI*2); ctx.fill();
    if(r.machine==='steamer'){
      ctx.fillStyle='#d9a441'; ctx.beginPath(); ctx.arc(0,-2,11,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='#b45b4c'; ctx.fillRect(-8,-8,16,3);
    }else{
      ctx.fillStyle='#e7b84b';
      for(let i=0;i<5;i++){ ctx.fillRect(-13+i*6,-8,4,16); }
      ctx.fillStyle='#cf4b3a'; ctx.fillRect(-14,-12,28,4);
    }
    ctx.restore();
  }
  function drawChefFace(x,y,s,color){
    ctx.save(); ctx.translate(x,y); ctx.scale(s,s);
    ctx.fillStyle=color||'#e8b98a'; ctx.beginPath(); ctx.arc(0,0,15,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#3a2110'; ctx.beginPath(); ctx.arc(-5,-3,2,0,Math.PI*2); ctx.arc(5,-3,2,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle='#3a2110'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(0,4,5,0.15,Math.PI-0.15); ctx.stroke();
    ctx.restore();
  }
  function showRecipes(){
    if(!rest) return;
    rest.paused=true;
    const list=document.getElementById('potatoRecipesList');
    const card=document.getElementById('potatoRecipes');
    if(!list||!card) return;
    list.innerHTML = REST_RECIPES.map(r=>{
      const open = r.day <= rest.day;
      const ings = r.need.map(id=>(REST_ING.find(i=>i.id===id)||{}).name).join(' + ');
      return `<div class="recipe-row ${open?'':'locked'}"><div style="flex:1"><b>${esc(r.name)}</b><div>${esc(ings)}</div><div style="color:#bda58b">${r.machine==='fryer'?'炸锅':'蒸锅'} · ${r.price} 金币</div></div><div>${open?'已解锁':'第 '+r.day+' 天解锁'}</div></div>`;
    }).join('');
    card.hidden=false;
  }
  function closeRecipes(){
    const card=document.getElementById('potatoRecipes'); if(card) card.hidden=true;
    if(rest) rest.paused=false;
  }
  document.getElementById('potatoRecipesClose') && (document.getElementById('potatoRecipesClose').onclick = closeRecipes);
  function drawRestCustomer(c,x,y,w,h,i){
    button('customer:'+i, '', x,y,w,h, '#3a2518');
    drawChefFace(x+18,y+20,0.8, c.color || '#e8b98a');
    drawText(c.name + (c.special?' ★':''), x+38, y+12, c.special?11:10, c.special?'#ffe887':'#ffcf6a', 'left');
    drawDishIcon(c.recipe, x+w-22, y+18, 0.7);
    drawText(restRecipe(c.recipe)?.name || '—', x+38, y+27, 10, '#f4e0be', 'left');
    roundRect(x+8,y+38,w-16,5,3,'#1b1210','#513724');
    roundRect(x+8,y+38,Math.max(0,(w-16)*c.patience/c.max),5,3,'#6fbf73','#6fbf73');
  }

  function restDrawCustomer(c,x,y,w,h,i){
    button('customer:'+i, '', x,y,w,h, c.special?'#5a451a':'#3a2518');
    if(c.special){ ctx.strokeStyle='#ffd86b'; ctx.lineWidth=2.5; ctx.strokeRect(x+1.5,y+1.5,w-3,h-3); }
    drawChefFace(x+18,y+20,0.8,'#e8b98a');
    drawText(c.name, x+38, y+12, 10, '#ffcf6a', 'left');
    drawDishIcon(c.recipe, x+w-22, y+18, 0.7);
    drawText(restRecipe(c.recipe)?.name || '—', x+38, y+27, 10, '#f4e0be', 'left');
    roundRect(x+8,y+38,w-16,5,3,'#1b1210','#513724');
    roundRect(x+8,y+38,Math.max(0,(w-16)*c.patience/c.max),5,3,'#6fbf73','#6fbf73');
  }

  const GUN_SKINS = [
    {name:'旧铁枪', body:'#6c5a4a', barrel:'#9a8a78', accent:'#c9a15c'},
    {name:'铜管土豆枪', body:'#8a5a2b', barrel:'#c98a3a', accent:'#ffd86b'},
    {name:'霓虹土豆炮', body:'#5a3a6a', barrel:'#8a5ac9', accent:'#7fe0ff'},
    {name:'黄金薯王炮', body:'#8a6a1a', barrel:'#ffd86b', accent:'#fff2b0'}
  ];
  function gunSkin(){ return GUN_SKINS[Math.min(3, save.gunLevel||0)]; }
  function drawGun(x,y,s,level){
    const g=GUN_SKINS[Math.min(3,level||0)];
    ctx.save(); ctx.translate(x,y); ctx.scale(s,s); ctx.rotate(-0.08);
    ctx.fillStyle=g.body; ctx.fillRect(-38,-12,76,24);
    ctx.fillStyle=g.barrel; ctx.fillRect(26,-7,34,14);
    ctx.fillStyle=g.accent; ctx.fillRect(-10,-20,22,10);
    ctx.fillStyle='#3a2a20'; ctx.beginPath(); ctx.moveTo(-28,10); ctx.lineTo(-10,10); ctx.lineTo(-18,36); ctx.lineTo(-34,36); ctx.closePath(); ctx.fill();
    ctx.fillStyle=g.accent; ctx.beginPath(); ctx.arc(-20,-4,4,0,Math.PI*2); ctx.fill();
    ctx.restore();
  }
  function shootCustomer(i){
    if(!rest) return;
    if(rest.gunCd>0) return restMsg('枪还在冷却');
    const c=rest.customers[i]; if(!c) return;
    if(c.special){ restMsg('辽源不能击毙！'); sfx('burn'); return; }
    rest.gunCd=0.65;
    if(!rest.shardsFx) rest.shardsFx=[];
    rest.customers.splice(i,1);
    const gain=1 + (Math.random()<0.3?1:0);
    save.shards=(save.shards||0)+gain; persist();
    for(let k=0;k<8;k++) rest.shardsFx.push({x:225+60, y:88+i*56+20, vx:(Math.random()-0.5)*160, vy:-Math.random()*120, life:0.7});
    restMsg('顾客变成土豆碎片 +'+gain);
    sfx('burn');
    try{ if(window.AndroidBridge && AndroidBridge.vibrate) AndroidBridge.vibrate(80); else if(navigator.vibrate) navigator.vibrate([35,25,65]); }catch(e){}
  }

  function drawRestaurant(){
    hits=[];
    ctx.fillStyle='#21150f'; ctx.fillRect(0,0,W,H);
    drawText('汉娜土豆餐店', 20, 28, 18, '#ffd08a', 'left');
    drawText('第 ' + rest.day + ' 天', W-20, 28, 13, '#f4e0be', 'right');
    drawText('金币 ' + save.coins, 20, 52, 13, '#ffe2a8', 'left');
    drawText('顾客 ' + rest.customers.length + '/' + restQueueCap(), W-20, 52, 12, '#bda58b', 'right');
    if(rest.auto) drawText('自动厨师运行中', W/2, 52, 11, '#7fe08a');
    drawText('碎片 ' + (save.shards||0) + ' · 枪 Lv.' + (save.gunLevel||0), 20, 70, 10, '#c9a15c', 'left');
    // customers right column
    drawText('顾客', 250, 76, 12, '#cf9a62', 'left');
    rest.customers.forEach((c,i)=>restDrawCustomer(c, 225, 88 + i*56, 120, 50, i));
    // machines
    drawText('加工设备', 20, 92, 12, '#cf9a62', 'left');
    [['fryer','炸锅'],['steamer','蒸锅']].forEach(([id,label],i)=>{
      const m=rest[id]; const x=20+i*104, y=104;
      button('machine:'+id, '', x,y,96,64, m.ready?'#4f6d4a':m.busy?'#5a3a24':'#33251b');
      drawText(label, x+10, y+16, 13, '#f4e0be', 'left');
      drawText(m.ready?'成品':m.busy?('烹饪 '+Math.ceil(m.t)+'s'):'空闲', x+10, y+36, 11, m.ready?'#7fe08a':'#bda58b', 'left');
      if(m.busy){ roundRect(x+10,y+48,76,6,3,'#1b1210','#513724'); roundRect(x+10,y+48,76*Math.max(0,1-m.t/restCookTime()),6,3,'#e08a3a','#e08a3a'); }
      if(m.ready) button('trashm:'+id,'丢弃',x+58,y+42,32,20,'#4a3930');
    });
    // ready plate
    if(rest.ready){ const r=restRecipe(rest.ready); roundRect(20,178,300,28,8,'#3a2518','#6d4c34'); drawDishIcon(rest.ready,42,192,0.7); drawText('出餐台：'+r.name+'（点顾客交付）', 66,192,10,'#ffcf6a','left'); button('trashready','丢弃',264,181,48,22,'#4a3930'); }
    // tray
    drawText('托盘（'+rest.tray.length+'/'+restTrayCap()+'）', 20, 218, 12, '#cf9a62', 'left');
    button('cleartray','清空',300,206,48,24,'#4a3930');
    REST_ING.forEach((ing,i)=>{
      const x=20+(i%4)*82, y=234+Math.floor(i/4)*46;
      button('ing:'+ing.id, ing.name, x,y,76,38,'#33251b');
    });
    // message
    if(rest.msgT>0){ drawText(rest.msg, W/2, 335, 11, '#e8d2b2'); }
    // upgrades button + auto
    button('restup','升级',20,350,80,30,'#4f6d5a');
    button('restauto', rest.auto?'关闭自动厨师':'自动厨师',110,350,120,30,'#b55a28');
    button('restmenu','返回',240,350,80,30,'#4a3930');
    button('resthelp','引导',20,392,70,26,'#33251b');
    button('recipes','菜谱',100,392,70,26,'#4f6d5a');
    button('gunmode', rest.gunMode?'收枪':'拔枪',190,392,70,26, rest.gunMode?'#8a2b2b':'#4a3930');
    button('gunup','枪械',270,392,70,26,'#5a3a6a');
    if(rest.gunMode){ drawGun(270,560,1.4,save.gunLevel||0); drawText('枪械模式：点顾客击毙', W/2, 500, 11, '#ffcf6a'); }
    (rest.shardsFx||[]).forEach(f=>{ ctx.fillStyle='rgba(255,210,110,'+f.life+')'; ctx.fillRect(f.x,f.y,4,4); });
    drawText('点原料→点机器→点顾客', W/2, 428, 10, '#9f876d');
    button('spd05','0.5x',20,446,52,24, rest.speed===0.5?'#b55a28':'#33251b');
    button('spd1','1x',78,446,52,24, rest.speed===1?'#b55a28':'#33251b');
    button('spd2','2x',136,446,52,24, rest.speed===2?'#b55a28':'#33251b');
    button('spd3','3x',194,446,52,24, rest.speed===3?'#b55a28':'#33251b');
    button('pausetoggle', rest.speed===0?'继续':'暂停',252,446,88,24, rest.speed===0?'#4f6d5a':'#4a3930');
    drawText(rest.speed===0?'已暂停':'当前速度 x'+rest.speed, W/2, 488, 10, '#bda58b');
  }


  function drawGunUpgrade(){
    hits=[];
    ctx.fillStyle='#21150f'; ctx.fillRect(0,0,W,H);
    drawText('土豆碎片枪械铺', W/2, 40, 22, '#ffd98a');
    drawText('碎片 ' + (save.shards||0), W/2, 72, 13, '#ffe2a8');
    const lv=save.gunLevel||0;
    drawGun(180,180,2.2,lv);
    drawText(GUN_SKINS[Math.min(3,lv)].name, W/2, 255, 18, '#ffcf6a');
    const costs=[3,8,15];
    if(lv<3){
      drawText('下一外观需要 ' + costs[lv] + ' 碎片', W/2, 290, 13, '#f4e0be');
      button('buygun','升级枪械外观',70,320,220,44,'#8a2b2b');
    } else {
      drawText('已满级：黄金薯王炮', W/2, 290, 14, '#ffd86b');
    }
    drawText('击毙不想接待的顾客可获得土豆碎片', W/2, 390, 10, '#bda58b');
    button('restback','返回餐店',70,430,220,38,'#4a3930');
  }

  function drawRestUpgrade(){
    hits=[];
    ctx.fillStyle='#21150f'; ctx.fillRect(0,0,W,H);
    drawText('汉娜餐店升级', W/2, 40, 24, '#ffd98a');
    drawText('金币 ' + save.coins, W/2, 72, 13, '#ffe2a8');
    const u=restUp();
    const rows=[
      ['speed','炸锅/蒸锅速度 +', u.speed, 150],
      ['tray','原料托盘 +1', u.tray, 130],
      ['queue','顾客上限 +1', u.queue, 180],
      ['patience','顾客耐心 +8s', u.patience, 150],
      ['auto','自动厨师解锁', u.auto?1:0, 300]
    ];
    rows.forEach((r,i)=>{
      const y=110+i*72;
      button('upgrade:'+r[0], '', 24,y,312,58,'#33251b');
      drawText(r[1], 40, y+18, 13, '#f4e0be','left');
      drawText(r[0]==='auto' ? (u.auto?'已解锁':'300 金币') : ('Lv.'+r[2]+' · '+r[3]+' 金币'), 40, y+40, 11, '#bda58b','left');
      drawText('购买', 280, y+29, 12, '#ffcf6a','center');
    });
    button('restback','返回餐店',70,500,220,42,'#4a3930');
    drawText('自动厨师：自动接单→取料→烹饪→送餐', W/2, 565, 10, '#9f876d');
  }


  /* ===================== v3.142 夜间赶尸：任务 / 商店 / 小游戏 ===================== */
  function corpseNeed(task){
    const ty = task && task.type;
    return { talisman: ty === 'rich' ? 2 : 1, bell: 1, lantern: ty === 'lost' ? 2 : 1 };
  }
  function corpsePendingCount(){
    const c = ensureCorpse();
    const active = c.tasks.filter(t=>t.status==='pending' || t.status==='ready' || t.status==='escorting').length;
    return active + (c.active ? 1 : 0);
  }
  function spawnCorpse(type, source){
    const c = ensureCorpse();
    if(!CORPSE_TYPES[type]) type = 'normal';
    if(corpsePendingCount() >= 6) return null;
    if(c.tasks.some(t=>t.status==='escorting') && c.active) return null;
    const t = { id:'c' + Date.now().toString(36) + (c.seq++).toString(36), type, status:'pending', created:Date.now(), source:String(source||'事件').slice(0,20), notified:false };
    c.tasks.push(t); c.tasks = c.tasks.slice(-6); persist(); sfx('wind'); return t;
  }
  function maybeSpawnCorpse(source){
    const c = ensureCorpse();
    if(corpsePendingCount() >= 6 || c.active) return null;
    if(Math.random() > 0.28) return null;
    const r = Math.random();
    const type = r < 0.08 ? 'special' : r < 0.3 ? 'rich' : r < 0.55 ? 'lost' : 'normal';
    return spawnCorpse(type, source);
  }
  function buyCorpseItem(item, qty){
    const c = ensureCorpse(), cfg = CORPSE_ITEMS[item];
    if(!cfg) return false;
    const n = Math.max(1, Math.min(5, Math.floor(Number(qty)||1)));
    const cost = cfg.price * n;
    if(save.coins < cost){ setToast('金币不足，还差 ' + (cost - save.coins)); return false; }
    save.coins -= cost; c.inventory[item] = Math.min(9999, (c.inventory[item]||0) + n); persist(); sfx('coin'); return true;
  }
  function startEscort(taskId, useRope){
    const c = ensureCorpse();
    if(c.active && c.tasks.some(t=>t.id===c.active.taskId && t.status==='escorting')) { screen='escort'; setToast('已有一支赶尸队伍在路上'); return false; }
    const task = c.tasks.find(t=>t.id===taskId && (t.status==='pending' || t.status==='ready'));
    if(!task){ setToast('亡客任务不存在'); return false; }
    const need = corpseNeed(task);
    if(c.inventory.talisman < need.talisman || c.inventory.bell < need.bell || c.inventory.lantern < need.lantern){ setToast('道具不足：需 ' + need.talisman + ' 符 / ' + need.bell + ' 铃 / ' + need.lantern + ' 灯'); return false; }
    if(save.coins < 10){ setToast('召集赶尸人需要 10 金币'); return false; }
    const ropeUse = !!useRope && c.inventory.rope > 0;
    c.inventory.talisman -= need.talisman; c.inventory.bell -= need.bell; c.inventory.lantern -= need.lantern;
    if(ropeUse) c.inventory.rope -= 1;
    save.coins -= 10;
    task.status = 'escorting';
    c.active = { taskId:task.id, progress:0, timeLeft:50, control:3, event:null, nextEvent:5 + Math.random()*2,
      bellBoost:0, bellCd:0, usedRope:ropeUse, ropeGuard:ropeUse, charges:{talisman:need.talisman, bell:2, lantern:need.lantern}, taps:0, events:0, savedAt:Date.now() };
    c.result = null; screen = 'escort'; persist(); sfx('place'); return true;
  }
  function escortEventResolve(){
    const c = ensureCorpse(), a = c.active;
    if(!a || !a.event){ setToast('现在没有需要处理的事件'); return false; }
    const kind = a.event.kind;
    const tool = kind === 'lost' || kind === 'flicker' ? 'lantern' : kind === 'talisman' ? 'talisman' : 'bell';
    if((a.charges[tool]||0) <= 0){ setToast(CORPSE_ITEMS[tool].name + '已耗尽，队伍失控'); escortLoseControl(); return false; }
    a.charges[tool] -= 1; a.event = null; a.events++; a.progress = Math.min(99, a.progress + 4); a.bellBoost = 0.6;
    setToast('事件解决：+' + CORPSE_ITEMS[tool].name + ' -1'); sfx('ready'); persist(); return true;
  }
  function escortLoseControl(){
    const c = ensureCorpse(), a = c.active; if(!a) return;
    if(a.ropeGuard){ a.ropeGuard = false; setToast('赶尸绳挡住了一次失控！'); sfx('wind'); return; }
    a.control -= 1; sfx('burn');
    if(a.control <= 0) finishEscort(false);
  }
  function escortTool(kind){
    const c = ensureCorpse(), a = c.active;
    if(!a) return false;
    if(kind === 'bell'){
      if(a.event){ setToast('先处理当前事件'); return false; }
      if(a.bellCd > 0) return false;
      a.bellCd = 0.28; a.bellBoost = 1.15; a.taps++; a.progress = Math.min(99, a.progress + 1.2); sfx('click'); return true;
    }
    if(kind === 'lantern' || kind === 'talisman'){
      if(a.event && ((kind === 'lantern' && (a.event.kind === 'lost' || a.event.kind === 'flicker')) || (kind === 'talisman' && a.event.kind === 'talisman'))) return escortEventResolve();
      setToast(CORPSE_ITEMS[kind].name + '留着应对对应事件'); return false;
    }
    if(kind === 'rope'){ setToast(a.usedRope ? (a.ropeGuard ? '赶尸绳正在保护队伍' : '赶尸绳已抵消过失控') : '本次未携带赶尸绳'); return false; }
    return false;
  }
  function updateEscort(dt){
    const c = ensureCorpse(), a = c.active;
    if(!a || screen !== 'escort') return;
    dt = Math.max(0, Math.min(0.2, Number(dt)||0));
    a.timeLeft -= dt; if(a.bellCd > 0) a.bellCd -= dt;
    if(a.bellBoost > 0){ a.bellBoost -= dt; a.progress += 4.8 * dt; }
    else a.progress -= 0.6 * dt;
    a.progress = Math.max(0, Math.min(100, a.progress));
    if(a.event){
      a.event.ttl -= dt;
      if(a.event.ttl <= 0){ a.event = null; setToast('事件超时：队伍失控'); escortLoseControl(); a.nextEvent = 4.5 + Math.random()*2; }
    } else {
      a.nextEvent -= dt;
      if(a.nextEvent <= 0){
        const kinds = ['lost','flicker','talisman'];
        a.event = { kind:kinds[Math.floor(Math.random()*kinds.length)], ttl:5 };
        a.nextEvent = 5.5 + Math.random()*2; setToast('夜间事件：' + (a.event.kind==='lost'?'队伍迷路，点引魂灯':a.event.kind==='flicker'?'灯火将灭，点引魂灯':'符纸松动，点镇尸符')); sfx('wind');
      }
    }
    a.savedAt = Date.now();
    if(a.progress >= 100){ finishEscort(true); return; }
    if(a.timeLeft <= 0){ finishEscort(false); return; }
    if(c.active !== a) return;
  }
  function unlockAch(c, key){
    if(c.achievements[key]) return;
    c.achievements[key] = Date.now();
    const list = (save.corpse && save.corpse._newAch) || (save.corpse._newAch = []);
    list.push(CORPSE_ACH[key]);
  }
  function finishEscort(success){
    const c = ensureCorpse(), a = c.active; if(!a) return;
    const task = c.tasks.find(t=>t.id===a.taskId);
    let reward = 0, extra = '';
    if(success){
      const base = (task && CORPSE_TYPES[task.type] ? CORPSE_TYPES[task.type].reward : 100);
      c.streak++;
      reward = (c.streak > 0 && c.streak % 5 === 0) ? 800 : base;
      if(a.usedRope && task && task.type === 'special') reward += 50;
      c.completed++; save.coins += reward;
      if(task){ task.status = 'delivered'; c.types[task.type] = (c.types[task.type]||0) + 1; if(task.type === 'special') c.specialDone++; }
      if(!a.usedRope) unlockAch(c, 'no_rope');
      if(c.completed >= 1) unlockAch(c, 'first_escort');
      if(c.streak >= 5) unlockAch(c, 'streak5');
      if(Object.keys(CORPSE_TYPES).every(k=>c.types[k] > 0)) unlockAch(c, 'all_types');
      if(c.specialDone >= 3){ c.unlockedNpc = true; unlockAch(c, 'hidden_escort'); if(!c.title) c.title = '夜行大师'; }
      if(c.completed >= 10) unlockAch(c, 'night_master');
      extra = c.streak % 5 === 0 ? ' · 五连护送大奖' : '';
    } else {
      c.streak = 0;
      if(task) task.status = 'failed';
      // 失败退回本次消耗的基础道具，避免玩家因失败双重损失
      c.inventory.talisman += 1; c.inventory.bell += 1; c.inventory.lantern += 1;
      reward = 0; extra = '道具已退回基础消耗';
    }
    c.tasks = c.tasks.filter(t=>t.status === 'pending' || t.status === 'ready');
    c.result = { success:!!success, taskId:a.taskId, type:task ? task.type : 'normal', name:task ? (CORPSE_TYPES[task.type]||{}).name : '亡客', reward, extra, at:Date.now() };
    c.active = null; screen = 'escortresult'; persist(); sfx(success ? 'coin' : 'burn');
  }
  function updateCorpseAuto(dt){
    const c = ensureCorpse();
    if(!c.npc || !c.npc.hired) return;
    c.npc.cd = Math.max(0, (c.npc.cd || 0) - dt);
    if(c.npc.cd > 0) return;
    const task = c.tasks.find(t=>t.status === 'pending' && t.type !== 'special');
    if(!task){ c.npc.cd = 1; return; }
    const need = corpseNeed(task);
    if(c.inventory.talisman < need.talisman || c.inventory.bell < need.bell || c.inventory.lantern < need.lantern){ c.npc.cd = 5; return; }
    c.inventory.talisman -= need.talisman; c.inventory.bell -= need.bell; c.inventory.lantern -= need.lantern;
    const base = CORPSE_TYPES[task.type].reward;
    c.completed++; c.streak++; c.types[task.type] = (c.types[task.type]||0) + 1;
    save.coins += base; c.tasks = c.tasks.filter(t=>t.id !== task.id); c.npc.cd = 35;
    if(c.completed >= 1) unlockAch(c, 'first_escort');
    if(c.streak >= 5) unlockAch(c, 'streak5');
    if(c.completed >= 10) unlockAch(c, 'night_master');
    persist(); setToast('NPC 赶尸人完成：' + CORPSE_TYPES[task.type].name + ' +' + base);
  }
  function hireCorpseNpc(){
    const c = ensureCorpse();
    if(c.npc.hired){ setToast('NPC 赶尸人已雇佣'); return; }
    if(c.completed < 3){ setToast('先完成 3 次赶尸，才有人愿意跟你干'); return; }
    if(save.coins < 400){ setToast('金币不足，还差 ' + (400 - save.coins)); return; }
    save.coins -= 400; c.npc.hired = true; c.npc.cd = 2; persist(); sfx('coin'); setToast('已雇佣 NPC 赶尸人：自动处理普通亡客');
  }
  function drawCorpseShop(){
    hits = [];
    ctx.fillStyle='#101821'; ctx.fillRect(0,0,W,H);
    drawText('夜间赶尸 · 道具铺', W/2, 34, 22, '#b9e3ff');
    drawText('金币 ' + save.coins + ' · 道具统一用餐厅金币购买', W/2, 66, 11, '#cfe0ef');
    Object.keys(CORPSE_ITEMS).forEach((k,i)=>{
      const it = CORPSE_ITEMS[k], y = 92 + i*108;
      roundRect(20,y,320,94,14,'#1b2835','#4e6a82');
      drawText(it.name, 38, y+24, 17, it.color, 'left');
      drawText('持有 ' + (ensureCorpse().inventory[k]||0), 326, y+24, 12, '#d6e8f5', 'right');
      drawText(it.desc, 38, y+50, 11, '#a8bfd3', 'left');
      drawText('单价 ' + it.price + ' 金币', 38, y+73, 12, '#ffd98a', 'left');
      button('corpsebuy:'+k, '买 1', 248, y+56, 74, 28, '#3f6a4d');
    });
    button('corpsehubback', '返回亡客面板', 80, 560, 200, 42, '#3a4c5e');
  }
  function drawCorpseHub(){
    hits = [];
    const g = ctx.createLinearGradient(0,0,0,H); g.addColorStop(0,'#0e1622'); g.addColorStop(1,'#1b2733');
    ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
    drawText('夜间赶尸 · 亡客回收', W/2, 32, 20, '#b9e3ff');
    drawText('金币 ' + save.coins + ' · 待处理 ' + corpsePendingCount() + '/6', W/2, 58, 12, '#cfe0ef');
    const c = ensureCorpse();
    if(c.active){
      const at = c.tasks.find(t=>t.id===c.active.taskId);
      roundRect(16,74,328,54,12,'#2a3d4d','#7fd7ff');
      drawText('进行中：' + (at ? CORPSE_TYPES[at.type].name : '亡客') + ' · ' + Math.round(c.active.progress) + '%', 28, 92, 12, '#e8f5ff', 'left');
      drawText('退出后会暂停，回来可继续', 28, 112, 10, '#a8bfd3', 'left');
      button('corpse:resume', '继续赶尸', 240, 86, 96, 30, '#2f7a56');
    } else {
      drawText('夜间随机出现亡客，准备道具后护送至安置点', W/2, 92, 11, '#a8bfd3');
    }
    drawText('道具库存（点击购买）', 18, 142, 12, '#8fb6d4', 'left');
    const invKeys = Object.keys(CORPSE_ITEMS);
    invKeys.forEach((k,i)=>{
      const x = 16 + (i%4)*83, y = 154;
      button('corpsebuyshort:'+k, CORPSE_ITEMS[k].name.slice(0,2) + '×' + (c.inventory[k]||0), x, y, 78, 34, '#223447');
    });
    drawText('亡客任务', 18, 208, 12, '#8fb6d4', 'left');
    const pending = c.tasks.filter(t=>t.status!=='delivered' && t.status!=='failed');
    if(!pending.length){
      roundRect(16,220,328,86,12,'#182531','#3a4f62');
      drawText('暂无亡客', W/2, 248, 15, '#dbe9f5'); drawText('去餐厅经营，等夜间事件出现', W/2, 274, 11, '#8fa9c0');
    }
    pending.slice(0,3).forEach((t,i)=>{
      const cfg = CORPSE_TYPES[t.type], y = 220 + i*64;
      roundRect(16,y,328,56,12,'#1b2c3a', t.status==='escorting'?'#7fd7ff':'#3a4f62');
      drawText(cfg.name, 30, y+19, 14, cfg.color, 'left');
      drawText(cfg.desc, 30, y+39, 9, '#b5c8d9', 'left');
      drawText('+' + cfg.reward, 232, y+20, 11, '#ffd98a', 'center');
      if(t.status !== 'escorting') button('corpse:start:'+t.id, '准备出发', 258, y+24, 76, 26, '#3f6a4d');
    });
    button('corpseshop', '道具铺', 16, 430, 100, 34, '#3c5870');
    button('corpseach', '成就 ' + Object.keys(c.achievements).length + '/' + Object.keys(CORPSE_ACH).length, 124, 430, 110, 34, '#4a5a7a');
    button('corpsehire', c.npc.hired ? 'NPC 已上岗' : '雇 NPC(400)', 242, 430, 102, 34, c.npc.hired ? '#3f6a4d' : '#6b4a7a');
    drawText(c.title ? ('称号：' + c.title) : ('已完成 ' + c.completed + ' 次 · 连续 ' + c.streak + ' 次'), W/2, 486, 11, '#8fa9c0');
    drawText(c.unlockedNpc ? '神秘赶尸人已解锁：特殊任务奖励提示' : '连续完成特殊任务可解锁隐藏赶尸人', W/2, 508, 10, '#7fa7c7');
    button('corpsetut', '玩法说明', 16, 532, 100, 34, '#3b4a5c');
    button('menu', '返回主菜单', 124, 532, 220, 34, '#4a3930');
    drawText('铃：推进 · 灯：迷路/灯灭 · 符：符纸失效 · 绳：挡一次失控', W/2, 594, 9, '#9fb5c8');
    drawText('P.S. 架空荒诞剧情，无真实暴力表现', W/2, 616, 9, '#6d879d');
  }
  function drawCorpseAch(){
    hits = [];
    ctx.fillStyle='#121a24'; ctx.fillRect(0,0,W,H);
    drawText('赶尸成就', W/2, 38, 24, '#b9e3ff');
    const c = ensureCorpse();
    Object.keys(CORPSE_ACH).forEach((k,i)=>{
      const y = 84 + i*66, got = !!c.achievements[k];
      roundRect(20,y,320,52,12,'#1b2835',got?'#7fd7ff':'#3a4f62');
      drawText((got?'✓ ':'○ ') + CORPSE_ACH[k], 38, y+26, 14, got?'#8fe3a9':'#8fa9c0', 'left');
    });
    drawText(c.npc.hired ? 'NPC 赶尸人：已雇佣（普通亡客自动结算）' : 'NPC 赶尸人：完成 3 次赶尸后可 400 金币雇佣', W/2, 500, 10, '#a8bfd3');
    button('corpsehubback', '返回亡客面板', 80, 548, 200, 42, '#3a4c5e');
  }
  function drawEscort(){
    hits = [];
    const c = ensureCorpse(), a = c.active; if(!a){ screen='corpse'; return; }
    const task = c.tasks.find(t=>t.id===a.taskId) || {type:'normal'};
    const cfg = CORPSE_TYPES[task.type] || CORPSE_TYPES.normal;
    const g = ctx.createLinearGradient(0,0,0,H); g.addColorStop(0,'#07111f'); g.addColorStop(1,'#182633');
    ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
    for(let i=0;i<24;i++){ ctx.fillStyle='rgba(210,235,255,'+(0.25+((i*7)%5)*0.08)+')'; ctx.beginPath(); ctx.arc((i*61)%W, 28+((i*37)%110), 1.3, 0, Math.PI*2); ctx.fill(); }
    ctx.fillStyle='rgba(180,215,255,.16)'; ctx.beginPath(); ctx.arc(292,72,26,0,Math.PI*2); ctx.fill();
    drawText('夜间赶尸 · ' + cfg.name, W/2, 28, 16, '#cfe9ff');
    drawText('时间 ' + Math.ceil(a.timeLeft) + 's   失控 ' + a.control + '/3   进度 ' + Math.round(a.progress) + '%', W/2, 54, 11, '#a8bfd3');
    // road
    roundRect(24,140,312,216,14,'#101b26','#3f5b72');
    roundRect(40,246,280,26,8,'#26384a','#506f88');
    const px = 44 + Math.max(0, Math.min(272, (a.progress/100)*272));
    // lantern glow
    ctx.fillStyle='rgba(255,210,110,.18)'; ctx.beginPath(); ctx.arc(px, 222, 38, 0, Math.PI*2); ctx.fill();
    // escort team
    [0,1,2].forEach(i=>{
      const x = px - i*16;
      ctx.fillStyle = i===0 ? '#d8c6a4' : cfg.color; ctx.fillRect(x-4, 232+ (i%2)*2, 8, 24);
      ctx.beginPath(); ctx.arc(x, 226+(i%2)*2, 5, 0, Math.PI*2); ctx.fill();
    });
    ctx.fillStyle='#ffcf6a'; ctx.fillRect(px+8, 206, 4, 12); ctx.fillStyle='#ffe8a8'; ctx.beginPath(); ctx.arc(px+10, 218, 5, 0, Math.PI*2); ctx.fill();
    drawText('起点', 54, 336, 10, '#8fa9c0'); drawText('安置点', 306, 336, 10, '#8fa9c0');
    // charges
    drawText('符 ' + (a.charges.talisman||0) + ' · 铃 ' + (a.charges.bell||0) + ' · 灯 ' + (a.charges.lantern||0) + (a.ropeGuard?' · 绳护盾':''), W/2, 374, 11, '#cfe0ef');
    // event
    if(a.event){
      const msg = a.event.kind==='lost' ? '队伍迷路！点【引魂灯】' : a.event.kind==='flicker' ? '灯火将灭！点【引魂灯】' : '符纸失效！点【镇尸符】';
      roundRect(24,396,312,54,12,'#4a2323','#ff9b7a');
      drawText(msg, W/2, 414, 14, '#ffd2b8');
      drawText('剩余 ' + Math.max(0,a.event.ttl).toFixed(1) + 's · 超时会失控', W/2, 434, 10, '#ffb59c');
    } else {
      roundRect(24,396,312,54,12,'#182b3b','#3c627e');
      drawText(a.bellBoost > 0 ? '赶尸队正在前进…' : '点击下方【赶尸铃】让队伍前进', W/2, 414, 13, '#d8ecff');
      drawText('连续点击铃铛，进度到 100% 即送达', W/2, 434, 10, '#93b2c9');
    }
    button('escort:bell', '赶尸铃 前进', 20, 478, 104, 56, '#8a5a24');
    button('escort:talisman', '镇尸符 驱邪', 134, 478, 104, 56, '#8a6a24');
    button('escort:lantern', '引魂灯 照路', 248, 478, 92, 56, '#2f5f7a');
    button('escort:rope', '赶尸绳', 20, 548, 100, 44, '#4a4a5c');
    button('escortpausemenu', '暂停并返回', 130, 548, 120, 44, '#4a3930');
    button('escortcheatref', '说明', 260, 548, 80, 44, '#2f4254');
    drawText('暂停后进度与道具保留，回来可继续', W/2, 616, 9, '#8fa9c0');
  }
  function drawEscortResult(){
    hits = [];
    const r = ensureCorpse().result || {success:false, name:'亡客', reward:0, extra:''};
    ctx.fillStyle = r.success ? '#14251f' : '#251a1c'; ctx.fillRect(0,0,W,H);
    drawText(r.success ? '护送成功' : '护送失败', W/2, 86, 28, r.success ? '#9ff0b8' : '#ff9b8a');
    drawText(r.name, W/2, 140, 18, '#e8f3ff');
    if(r.success){
      drawText('金币 +' + r.reward, W/2, 192, 24, '#ffd98a');
      drawText(r.extra || '亡客已安全送达安置点', W/2, 234, 12, '#b8d9c8');
      drawText('连续护送 ' + ensureCorpse().streak + ' 次 · 累计 ' + ensureCorpse().completed + ' 次', W/2, 264, 11, '#8fb8a2');
    } else {
      drawText('队伍失控 / 时间耗尽', W/2, 192, 16, '#ffb3a4');
      drawText(r.extra || '基础道具已退回，可重新准备再出发', W/2, 230, 12, '#d6b8b3');
    }
    const c = ensureCorpse();
    if(c.achievements && c._newAch && c._newAch.length){
      drawText('解锁成就：' + c._newAch[c._newAch.length-1], W/2, 310, 12, '#ffe2a8');
    }
    button('corpsehub', '返回亡客面板', 70, 370, 220, 46, '#3a6a56');
    button('menu', '返回主菜单', 70, 430, 220, 36, '#3b4654');
    drawText('P.S. 游戏内架空荒诞玩法，无真实伤害表现', W/2, 590, 9, '#8fa9c0');
  }
  function drawCorpseTut(){
    hits = [];
    ctx.fillStyle='#101821'; ctx.fillRect(0,0,W,H);
    drawText('夜间赶尸 · 玩法说明', W/2, 40, 22, '#b9e3ff');
    const lines = [
      '1. 餐厅顾客等太久或夜间会出现亡客任务，最多 6 个。',
      '2. 在道具铺用金币购买：镇尸符、赶尸铃、引魂灯、赶尸绳。',
      '3. 每次出发至少消耗 1 符 + 1 铃 + 1 灯；富贵亡客要 2 符，迷路亡客要 2 灯。',
      '4. 小游戏：点【赶尸铃】推进；迷路/灯灭点【引魂灯】；符纸失效点【镇尸符】。',
      '5. 失控 3 次或倒计时结束即失败；失败会退回基础符/铃/灯各 1 个。',
      '6. 成功得金币，5 连成功奖励 800；特殊亡客 3 次解锁隐藏 NPC。',
      '7. 完成 3 次后可雇 NPC 自动处理普通亡客，特殊亡客仍需手动。',
      '8. 中途退出会暂停并保存进度，回来可继续，不会重复发奖或扣道具。'
    ];
    lines.forEach((l,i)=>drawText(l, 20, 92 + i*50, 11, '#cfe0ef', 'left'));
    button('corpsehubback', '返回亡客面板', 80, 560, 200, 42, '#3a4c5e');
  }

  function drawMenu(){
    hits = [];
    const g = ctx.createLinearGradient(0,0,0,H);
    g.addColorStop(0,'#2b1a12'); g.addColorStop(1,'#55301b');
    ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
    for(let i=0;i<7;i++){ ctx.fillStyle = 'rgba(255,190,90,' + (0.03+i*0.008) + ')'; ctx.beginPath(); ctx.arc(60+i*45, 110+((i*61)%90), 20+i*3, 0, Math.PI*2); ctx.fill(); }
    drawText('汉娜沙县小吃', W/2, 108, 28, '#ffd98a');
    drawText('汉娜烧土豆 · 控温 · 防焦 · 出售', W/2, 148, 12, '#d8b88e');
    drawPotato(W/2, 280, 72, potatoSkin(), 'baking', Math.sin(performance.now()/600)*0.08);
    drawText('营业额 ' + save.coins + '   ·   最高 ' + save.best, W/2, 380, 15, '#f4e0be');
    button('start','土豆餐店 · 手动经营',70,386,220,36,'#b55a28');
    button('auto','一键自动出菜（自动厨师）',70,426,220,36,'#c47a24');
    button('corpse','夜间赶尸 · 亡客 ' + corpsePendingCount() + '/6',70,466,220,38,'#2f5f7a');
    button('shop','皮肤商店',70,508,220,30,'#4f6d5a');
    button('tutorial','查看引导',70,542,220,28,'#6d4a35');
    button('story','开场剧情',70,574,220,28,'#8a5a2b');
    button('reset','清除存档',70,606,220,22,'#4a3930');
    drawText('原创主题曲 · 中东8bit风格', W/2, 634, 8, '#9f876d');
  }

  function drawGame(){
    const p = session.potato;
    hits = [];
    ctx.fillStyle = '#21150f'; ctx.fillRect(0,0,W,H);
    const grad = ctx.createRadialGradient(W/2,380,30,W/2,380,260);
    grad.addColorStop(0, coldWind>0 ? 'rgba(90,150,190,.28)' : 'rgba(255,140,40,.18)');
    grad.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle = grad; ctx.fillRect(0,0,W,H);

    drawText('汉娜小吃摊', 20, 30, 16, '#ffd08a', 'left');
    drawText('营业额 ' + save.coins, W-20, 30, 14, '#ffe2a8', 'right');
    drawText('今日得分 ' + session.score, 20, 62, 13, '#f4e0be', 'left');
    drawText('连击 x' + session.combo, W-20, 62, 14, '#ffcf6a', 'right');
    drawText('时间 ' + Math.ceil(session.timeLeft) + 's', W/2, 30, 15, '#f4e0be');

    // 顾客订单
    roundRect(18,80,W-36,66,14,'#2d1d14','#6d4c34');
    drawText('顾客 ' + session.customers + ' · ' + (session.order ? session.order.name : '路人'), 30, 96, 12, '#ffcf6a', 'left');
    drawText('要 ' + (session.order ? session.order.want : 1) + ' 份汉娜烧土豆', 30, 115, 12, '#f4e0be', 'left');
    const pmax = session.patienceMax || 42;
    roundRect(30,126,190,7,4,'#1b1210','#513724');
    roundRect(30,126,Math.max(0,Math.min(190,190*session.patience/pmax)),7,4,'#6fbf73','#6fbf73');
    if(autoMode){ drawText('自动经营中', 252, 116, 11, '#7fe08a', 'left'); button('autooff','停止',270,126,62,22,'#7a3d1f'); }

    // oven
    const oven = ovenSkin();
    roundRect(55,180,250,300,26,oven.body,oven.edge);
    roundRect(75,200,210,250,20,'#1b1210',oven.edge);
    ctx.save(); ctx.beginPath(); ctx.rect(75,200,210,250); ctx.clip();
    const heat = Math.max(0, Math.min(1, (p.temp-100)/200));
    ctx.fillStyle = 'rgba(255,' + Math.round(90+heat*90) + ',30,' + (0.10+heat*0.25) + ')';
    ctx.fillRect(75,200,210,250);
    for(let i=0;i<10;i++){
      const fx = 90 + ((i*37 + performance.now()/120) % 180);
      const fh = 10 + (i%4)*8 + heat*18;
      ctx.fillStyle = 'rgba(255,' + (120+i*8) + ',40,' + (0.25+heat*0.4) + ')';
      ctx.beginPath(); ctx.moveTo(fx,450); ctx.lineTo(fx-7,450-fh); ctx.lineTo(fx+7,450-fh); ctx.closePath(); ctx.fill();
    }
    const pr = p.size==='xl'?82:p.size==='small'?48:p.size==='large'?68:58;
    drawPotato(p.x, p.y + Math.sin(p.wobble)*2, pr, potatoSkin(), p.state, Math.sin(p.wobble)*0.05);
    ctx.restore();

    // progress
    drawText('熟度', 20, 500, 13, '#f0d6aa', 'left');
    roundRect(70,490,250,18,9,'#35241a','#6d4c34');
    const prog = Math.max(0, Math.min(1, p.progress));
    const pg = ctx.createLinearGradient(70,0,320,0);
    pg.addColorStop(0,'#d89a3e'); pg.addColorStop(1,'#ffd86b');
    roundRect(70,490,250*prog,18,9,pg,null);
    drawText(Math.round(prog*100) + '%', W/2, 499, 11, '#2b1a12');

    // temp gauge
    drawText('温度', 20, 535, 13, '#f0d6aa', 'left');
    roundRect(70,526,250,18,9,'#35241a','#6d4c34');
    const t = Math.max(0, Math.min(1, (p.temp-50)/300));
    const tempColor = p.temp > 265 ? '#ff5a3c' : p.temp >= 180 && p.temp <= 235 ? '#62c46a' : '#e0a33c';
    roundRect(70,526,250*t,18,9,tempColor,null);
    ctx.fillStyle = 'rgba(98,196,106,.25)'; ctx.fillRect(70+250*((180-50)/300),526,250*((235-180)/300),18);
    drawText(Math.round(p.temp) + '°C', 320, 535, 11, tempColor, 'right');
    if(p.temp > 255){ drawText('温度过高', W/2, 575, 14, '#ff6b4a'); }
    if(coldWind > 0){ drawText('冷风 - 补火！', W/2, 575, 14, '#7fd7ff'); }
    else if(session.message && session.timeLeft > session.messageUntil){ drawText(session.message, W/2, 575, 14, '#ffd98a'); }

    // fire slider
    roundRect(30,596,300,16,8,'#3a281e','#6d4c34');
    roundRect(30,596,300*power,16,8,'#ff8a2a','#ffd08a');
    drawText('火力 ' + Math.round(power*100) + '%  · 按住滑动', W/2, 628, 11, '#bda58b');
    button('end','结束',W-72,18,52,30,'#4a3930');
  }

  function drawShop(){
    hits = [];
    ctx.fillStyle = '#1b1410'; ctx.fillRect(0,0,W,H);
    drawText('皮肤商店', W/2, 42, 28, '#ffd98a');
    drawText('金币 ' + save.coins, W/2, 78, 16, '#ffe2a8');
    drawText('土豆外观', 24, 116, 16, '#f0d6aa', 'left');
    POTATO_SKINS.forEach((s,i)=>{
      const y = 135 + i*80;
      roundRect(20,y,W-40,68,14,'#2c1f18','#6d4c34');
      drawPotato(70, y+34, 25, s, 'baking', 0);
      drawText(s.name, 125, y+23, 15, '#f4e0be', 'left');
      const owned = save.unlockedPotato.includes(s.id);
      const selected = save.potatoSkin === s.id;
      drawText(owned ? (selected?'使用中':'已解锁') : ('金币 ' + s.price), 125, y+46, 12, selected?'#7fe08a':owned?'#bca98e':'#ffd98a', 'left');
      button('potato:'+s.id, owned ? (selected?'使用中':'选择') : '购买', W-125, y+15, 88, 36, selected?'#3f6b47':owned?'#4f5d6a':'#8a5a24');
    });
    drawText('烤炉外观', 24, 390, 16, '#f0d6aa', 'left');
    OVEN_SKINS.forEach((s,i)=>{
      const y = 406 + i*52;
      roundRect(20,y,W-40,44,12,'#2c1f18','#6d4c34');
      roundRect(34,y+8,42,28,8,s.body,s.edge);
      drawText(s.name, 92, y+22, 14, '#f4e0be', 'left');
      const owned = save.unlockedOven.includes(s.id), selected = save.ovenSkin === s.id;
      button('oven:'+s.id, owned ? (selected?'使用中':'选择') : ('金币 '+s.price), W-125, y+6, 88, 32, selected?'#3f6b47':owned?'#4f5d6a':'#8a5a24');
    });
    button('menu','返回主菜单',70,575,220,34,'#4a3930');
  }

  function drawResult(){
    hits = [];
    ctx.fillStyle = '#1b1410'; ctx.fillRect(0,0,W,H);
    drawText('汉娜烧土豆 · 结算', W/2, 120, 24, '#ffd98a');
    drawText('得分 ' + session.score, W/2, 190, 24, '#f4e0be');
    drawText('最高 ' + save.best, W/2, 230, 16, '#bda58b');
    drawText('卖出 ' + session.served + ' 份 · 顾客 ' + session.customers + ' 位', W/2, 265, 14, '#f0d6aa');
    drawText('最高连击 ' + session.maxCombo + (autoMode ? ' · 自动经营中' : ''), W/2, 288, 12, '#bda58b');
    drawText('本局营业额 +' + session.coinsEarned, W/2, 315, 15, '#ffe2a8');
    drawPotato(W/2, 400, 60, potatoSkin(), 'perfect', 0);
    button('retry','再烤一局',70,470,220,50,'#b55a28');
    button('shop','皮肤商店',70,535,220,44,'#4f6d5a');
    button('menu','主菜单',70,590,220,34,'#4a3930');
  }

  function renderBase(){
    if(screen === 'menu') drawMenu();
    else if(screen === 'play') drawGame();
    else if(screen === 'rest') drawRestaurant();
    else if(screen === 'restup') drawRestUpgrade();
    else if(screen === 'gunup') drawGunUpgrade();
    else if(screen === 'shop') drawShop();
    else if(screen === 'corpse') drawCorpseHub();
    else if(screen === 'corpseshop') drawCorpseShop();
    else if(screen === 'corpseach') drawCorpseAch();
    else if(screen === 'escort') drawEscort();
    else if(screen === 'escortresult') drawEscortResult();
    else if(screen === 'corpsetut') drawCorpseTut();
    else drawResult();
  }
  function loop(ts){
    if(!running) return;
    if(!last) last = ts;
    const dt = Math.min(0.05, (ts-last)/1000);
    last = ts;
    if(screen === 'escort') updateEscort(dt); else if(screen === 'rest') updateRestaurant(dt); else update(dt);
    render();
    raf = requestAnimationFrame(loop);
  }
  function startLoop(){
    if(running) return;
    running = true; last = 0;
    raf = requestAnimationFrame(loop);
  }
  function stopLoop(){
    running = false;
    if(raf) cancelAnimationFrame(raf); raf = 0;
  }


  const STORY_LINES = [
    { who:'汉娜', text:'这是刚刚从汉娜太空土豆培育公司买的土豆。' },
    { who:'汉娜', text:'我买太多了，得卖出去才行。' },
    { who:'汉娜', text:'你来帮我烤汉娜烧土豆吧，客人马上就到！' }
  ];
  let storyStep = 0;
  let storyTimer = null;
  function renderStory(){
    const textEl = document.getElementById('potatoStoryText');
    const dots = document.getElementById('potatoStoryDots');
    const next = document.getElementById('potatoStoryNext');
    const line = STORY_LINES[storyStep] || STORY_LINES[0];
    if(dots) dots.innerHTML = STORY_LINES.map((_,i)=>`<span class="${i===storyStep?'on':''}"></span>`).join('');
    if(next) next.textContent = storyStep >= STORY_LINES.length - 1 ? '开始营业' : '继续';
    if(textEl){
      if(storyTimer) clearInterval(storyTimer);
      textEl.textContent = '';
      let i = 0;
      storyTimer = setInterval(()=>{
        i++;
        textEl.textContent = line.text.slice(0,i);
        if(i >= line.text.length){ clearInterval(storyTimer); storyTimer = null; }
      }, 42);
    }
  }
  function showStory(){
    const card = document.getElementById('potatoStory');
    if(!card) return;
    const tut = document.getElementById('potatoTutorial'); if(tut) tut.hidden = true;
    card.hidden = false;
    storyStep = 0;
    renderStory();
  }
  function finishStory(){
    const card = document.getElementById('potatoStory');
    if(card) card.hidden = true;
    if(storyTimer){ clearInterval(storyTimer); storyTimer = null; }
    save.storyDone = true; persist();
  }
  document.getElementById('potatoStoryNext') && (document.getElementById('potatoStoryNext').onclick = ()=>{
    if(storyStep >= STORY_LINES.length - 1) finishStory();
    else { storyStep++; renderStory(); }
  });
  document.getElementById('potatoStorySkip') && (document.getElementById('potatoStorySkip').onclick = finishStory);

  const TUTORIAL_STEPS = [
    { title:'顾客头顶是订单', text:'顾客右侧排队，头顶显示要的餐品和耐心条。耐心归零会走单，连击也会断。' },
    { title:'先点原料放托盘', text:'点左下的生土豆、盐、芝士等原料，原料会进入托盘。点「清空」可一键倒掉托盘。' },
    { title:'选对炸锅或蒸锅', text:'薯条进炸锅，土豆泥进蒸锅。托盘里的原料和配方完全一致时，点机器开始烹饪。' },
    { title:'成品点顾客交付', text:'机器做好后点机器取出成品，再点订单匹配的顾客。做错或送错都不会收钱。' },
    { title:'升级和自动厨师', text:'金币可在「升级」里提升速度、托盘、顾客上限与耐心；解锁自动厨师后可一键自动经营。' },
    { title:'随时查看菜谱', text:'点「菜谱」查看所有配方、所需原料、对应机器、售价和解锁天数。' }
  ];
  let tutorialMode = 'rest';
  let tutorialStep = 0;
  function renderTutorial(){
    const card = document.getElementById('potatoTutorial');
    if(!card) return;
    const step = TUTORIAL_STEPS[tutorialStep] || TUTORIAL_STEPS[0];
    const title = document.getElementById('potatoTutTitle');
    const text = document.getElementById('potatoTutText');
    const dots = document.getElementById('potatoTutDots');
    const next = document.getElementById('potatoTutNext');
    if(title) title.textContent = step.title;
    if(text) text.textContent = step.text;
    if(dots) dots.innerHTML = TUTORIAL_STEPS.map((_,i)=>`<span class="${i===tutorialStep?'on':''}"></span>`).join('');
    if(next) next.textContent = tutorialStep >= TUTORIAL_STEPS.length - 1 ? '开始烤制' : '下一步';
  }
  function showTutorial(force, mode){
    tutorialStep = 0;
    tutorialMode = mode || 'rest';
    if(tutorialMode === 'rest' && rest) rest.paused = true;
    const card = document.getElementById('potatoTutorial');
    if(!card) return;
    card.hidden = false;
    renderTutorial();
  }
  function finishTutorial(){
    const card = document.getElementById('potatoTutorial');
    if(card) card.hidden = true;
    if(tutorialMode === 'rest') save.restTutorialDone = true; else save.tutorialDone = true;
    persist();
    if(rest) rest.paused = false;
  }
  document.getElementById('potatoTutNext') && (document.getElementById('potatoTutNext').onclick = ()=>{
    if(tutorialStep >= TUTORIAL_STEPS.length - 1){ finishTutorial(); }
    else { tutorialStep++; renderTutorial(); }
  });
  document.getElementById('potatoTutSkip') && (document.getElementById('potatoTutSkip').onclick = finishTutorial);

  let loadingTimer = 0;
  function setLoading(pct){
    const bar = document.getElementById('potatoLoadingBar');
    const label = document.getElementById('potatoLoadingPct');
    if(bar) bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
    if(label) label.textContent = Math.round(Math.max(0, Math.min(100, pct))) + '%';
  }
  function open(){
    if(window.__potatoGameOpen) return;
    window.__potatoGameOpen = true;
    overlay.hidden = false;
    screen = 'menu';
    startBgm(); updateBgmBtn();
    const loading = document.getElementById('potatoLoading');
    if(loading){ loading.hidden = false; setLoading(8); }
    if(loadingTimer) clearTimeout(loadingTimer);
    const paintFirst = ()=>{
      setLoading(45);
      render();
      requestAnimationFrame(()=>{
        setLoading(82);
        requestAnimationFrame(()=>{
          setLoading(100);
          loadingTimer = setTimeout(()=>{
            if(overlay.hidden) return;
            if(loading) loading.hidden = true;
            render();
            startLoop();
            setTimeout(()=>{ try{ if(!save.storyDone) showStory(); }catch(e){} }, 180);
          }, 160);
        });
      });
    };
    // 已在页面加载时预热绘制过菜单，这里只做一次最小绘制
    requestAnimationFrame(paintFirst);
  }
  function close(){
    try{ if(ensureCorpse().active) persist(); }catch(e){}
    stopBgm();
    const tut=document.getElementById('potatoTutorial'); if(tut) tut.hidden=true;
    const story=document.getElementById('potatoStory'); if(story) story.hidden=true;
    if(storyTimer){ clearInterval(storyTimer); storyTimer=null; }
    if(loadingTimer){ clearTimeout(loadingTimer); loadingTimer = 0; }
    window.__potatoGameOpen = false;
    stopLoop();
    overlay.hidden = true;
    if(audio && audio.state !== 'closed'){ try{ audio.suspend(); }catch(e){} }
  }
  window.openPotatoGame = open;
  window.closePotatoGame = close;
  window.__potatoState = ()=>({ screen, power, coins:save.coins,
    timeLeft:session?session.timeLeft:0, score:session?session.score:0,
    combo:session?session.combo:0, served:session?session.served:0,
    temp:session?session.potato.temp:0, progress:session?session.potato.progress:0 });

  document.getElementById('potatoClose').onclick = close;
  overlay.addEventListener('click', e=>{ if(e.target === overlay) close(); });
  function pos(e){
    const r = canvas.getBoundingClientRect();
    return { x:(e.clientX-r.left)*(W/r.width), y:(e.clientY-r.top)*(H/r.height) };
  }
  let drag = false, dragPointerId = null;
  function endDrag(e){
    if(e && dragPointerId != null && e.pointerId !== dragPointerId) return;
    drag = false; dragPointerId = null;
    try{ if(e && canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); }catch(err){}
  }
  canvas.addEventListener('pointerdown', e=>{
    e.preventDefault();
    const p = pos(e);
    if(screen === 'play' && p.y > 585){
      drag = true; dragPointerId = e.pointerId;
      try{ canvas.setPointerCapture(e.pointerId); }catch(err){}
      power = Math.max(0, Math.min(1, (p.x-30)/300));
      return;
    }
    for(const h of hits.slice().reverse()){
      if(p.x>=h.x && p.x<=h.x+h.w && p.y>=h.y && p.y<=h.y+h.h){ handle(h.id); return; }
    }
  });
  canvas.addEventListener('pointermove', e=>{
    if(!drag || screen !== 'play') return;
    if(dragPointerId != null && e.pointerId !== dragPointerId) return;
    const p = pos(e);
    power = Math.max(0, Math.min(1, (p.x-30)/300));
  });
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('lostpointercapture', endDrag);
  window.addEventListener('blur', ()=>endDrag());
  document.addEventListener('visibilitychange', ()=>{ if(document.hidden) endDrag(); });

  function handle(id){
    clickSound();
    if(id === 'corpse'){ screen = 'corpse'; return; }
    if(id === 'corpseshop'){ screen = 'corpseshop'; return; }
    if(id === 'corpseach'){ screen = 'corpseach'; return; }
    if(id === 'corpsetut'){ screen = 'corpsetut'; return; }
    if(id === 'corpsehub' || id === 'corpsehubback'){ screen = 'corpse'; return; }
    if(id === 'corpsehire'){ hireCorpseNpc(); return; }
    if(id.startsWith('corpsebuy:')){ buyCorpseItem(id.slice(10), 1); return; }
    if(id.startsWith('corpsebuyshort:')){ buyCorpseItem(id.slice(15), 1); return; }
    if(id.startsWith('corpse:start:')){ startEscort(id.slice(13), ensureCorpse().inventory.rope > 0); return; }
    if(id === 'corpse:resume'){ if(ensureCorpse().active){ screen = 'escort'; } return; }
    if(id.startsWith('escort:')){ escortTool(id.slice(7)); return; }
    if(id === 'escortpausemenu'){ persist(); screen = 'corpse'; setToast('已暂停赶尸，可从亡客面板继续'); return; }
    if(id === 'escortcheatref'){ screen = 'corpsetut'; return; }
    if(id === 'start'){ restStart(false); return; }
    if(id === 'auto'){ if(!restUp().auto){ toast('请先在餐店升级里解锁自动厨师'); return; } restStart(true); return; }
    if(id === 'cleartray'){ if(rest){ rest.tray=[]; restMsg('托盘已清空'); } return; }
    if(id === 'trashready'){ if(rest && rest.ready){ rest.ready=null; restMsg('成品已丢进垃圾桶'); } return; }
    if(id.startsWith('trashm:')){ if(rest){ const m=rest[id.slice(7)]; if(m && m.ready){ m.ready=null; restMsg('成品已丢进垃圾桶'); } } return; }
    if(id === 'recipes'){ showRecipes(); return; }
    if(id === 'gunmode'){ if(rest){ rest.gunMode=!rest.gunMode; restMsg(rest.gunMode?'枪已上膛：点顾客击毙':'已收枪'); try{ if(window.AndroidBridge && AndroidBridge.vibrate) AndroidBridge.vibrate(25); else if(navigator.vibrate) navigator.vibrate(25); }catch(e){} } return; }
    if(id === 'gunup'){ screen='gunup'; return; }
    if(id === 'restback'){ screen = rest ? 'rest' : 'menu'; return; }
    if(id === 'spd05'){ if(rest){ rest.speed=0.5; rest.lastSpeed=0.5; } return; }
    if(id === 'spd1'){ if(rest){ rest.speed=1; rest.lastSpeed=1; } return; }
    if(id === 'spd2'){ if(rest){ rest.speed=2; rest.lastSpeed=2; } return; }
    if(id === 'spd3'){ if(rest){ rest.speed=3; rest.lastSpeed=3; } return; }
    if(id === 'pausetoggle'){ if(rest){ if(rest.speed===0){ rest.speed=rest.lastSpeed||1; } else { rest.lastSpeed=rest.speed; rest.speed=0; } } return; }
    if(id === 'buygun'){ const cost=[3,8,15][Math.min(2,save.gunLevel||0)]; if((save.gunLevel||0)>=3){ toast('枪械已满级'); return; } if((save.shards||0)<cost){ toast('碎片不足，还需 '+(cost-(save.shards||0))); return; } save.shards-=cost; save.gunLevel=(save.gunLevel||0)+1; persist(); toast('枪械外观升级：'+GUN_SKINS[save.gunLevel].name); return; }
    if(id === 'autooff'){ autoMode=false; save.autoMode=false; persist(); setMessage('已停止自动，可手动控温',1.5); return; }
    if(id === 'restmenu'){ screen='menu'; return; }
    if(id === 'restup'){ screen='restup'; return; }
    if(id === 'resthelp'){ showTutorial(true,'rest'); return; }
    if(id === 'restauto'){ if(!restUp().auto){ toast('自动厨师未解锁：先去升级商店'); screen='restup'; return; } rest.auto=!rest.auto; restMsg(rest.auto?'自动厨师已开启':'自动厨师已关闭'); return; }
    if(id.startsWith('ing:')){ restAdd(id.slice(4)); return; }
    if(id.startsWith('machine:')){ restMachine(id.slice(8)); return; }
    if(id.startsWith('customer:')){ const ci=Number(id.slice(9)); if(rest && rest.gunMode) shootCustomer(ci); else restServe(ci); return; }
    if(id.startsWith('upgrade:')){ restUpgradeBuy(id.slice(8)); return; }
    if(id === 'end'){ if(screen === 'play') finish(); return; }
    if(id === 'retry'){ resetSession(); screen='play'; return; }
    if(id === 'menu'){ screen='menu'; return; }
    if(id === 'shop'){ screen='shop'; return; }
    if(id === 'tutorial'){ showTutorial(true,'rest'); return; }
    if(id === 'story'){ showStory(); return; }
    if(id === 'reset'){
      if(confirm('清除烧土豆存档？金币、皮肤、最高分都会清空。')){
        save = Object.assign({}, loadDefaultSave(), { corpse: defaultCorpse(), saveVersion:2 });
        persist(); screen='menu';
      }
      return;
    }
    if(id.startsWith('potato:')){
      const skin = POTATO_SKINS.find(s=>s.id===id.slice(7)); if(!skin) return;
      if(save.unlockedPotato.includes(skin.id)){ save.potatoSkin = skin.id; persist(); return; }
      if(save.coins >= skin.price){ save.coins -= skin.price; save.unlockedPotato.push(skin.id); save.potatoSkin = skin.id; persist(); sfx('coin'); }
      else { setToast('金币不够'); }
      return;
    }
    if(id.startsWith('oven:')){
      const skin = OVEN_SKINS.find(s=>s.id===id.slice(5)); if(!skin) return;
      if(save.unlockedOven.includes(skin.id)){ save.ovenSkin = skin.id; persist(); return; }
      if(save.coins >= skin.price){ save.coins -= skin.price; save.unlockedOven.push(skin.id); save.ovenSkin = skin.id; persist(); sfx('coin'); }
      else { setToast('金币不够'); }
    }
  }
  let toastText = '', toastUntil = 0;
  function setToast(text){ toastText = text; toastUntil = performance.now() + 1400; }
  // draw toast overlay after render
  function render(){
    renderBase();
    if(toastText && performance.now() < toastUntil){
      roundRect(60, H/2-24, W-120, 48, 12, 'rgba(0,0,0,.78)', '#ffd98a');
      drawText(toastText, W/2, H/2, 15, '#ffe2a8');
    }
  }


  // v3.142 夜间赶尸测试钩子（仅内存/存档操作，不依赖真实点击）
  window.__potatoCorpseTest = {
    spawn:(type, source)=>spawnCorpse(type || 'normal', source || 'test'),
    state:()=>JSON.parse(JSON.stringify(ensureCorpse())),
    saveState:()=>JSON.parse(JSON.stringify(save)),
    buy:(item, qty)=>buyCorpseItem(item, qty || 1),
    grant:(item, n)=>{ const c=ensureCorpse(); c.inventory[item]=Math.max(0,(c.inventory[item]||0)+(Number(n)||1)); persist(); return c.inventory[item]; },
    start:(id, rope)=>startEscort(id, !!rope),
    step:(dt)=>{ const before=screen; updateEscort(dt); return { screen, active:ensureCorpse().active, result:ensureCorpse().result }; },
    refill:(n)=>{ const c=ensureCorpse(); if(c.active && c.active.charges){ ['talisman','bell','lantern'].forEach(k=>{ c.active.charges[k]=Number(n)||9; }); } return true; },
    bell:()=>escortTool('bell'),
    tool:(k)=>escortTool(k),
    event:(kind)=>{ const c=ensureCorpse(); if(c.active){ c.active.event={kind:kind||'lost', ttl:5}; } return c.active; },
    finish:(ok)=>{ finishEscort(!!ok); return screen; },
    setScreen:(s)=>{ screen=s; render(); return screen; },
    hire:()=>{ hireCorpseNpc(); return ensureCorpse().npc; },
    autoStep:(dt)=>{ updateCorpseAuto(dt); return ensureCorpse(); },
    listAchievements:()=>Object.keys(CORPSE_ACH),
    persist:()=>{ persist(); return true; },
    resetAll:()=>{ save = loadDefaultSave(); screen='menu'; hits=[]; return save; },
    addCoins:(n)=>{ save.coins = Math.max(0, (save.coins||0) + (Number(n)||0)); persist(); return save.coins; }
  };

  // 预热：页面加载后先在隐藏画布画好主菜单，打开时不必重新排版
  try{ screen = 'menu'; render(); window.__potatoWarmed = true; }catch(e){}

  // pause when app hidden
  document.addEventListener('visibilitychange', ()=>{
    if(document.hidden && running){ stopLoop(); }
    else if(!document.hidden && !overlay.hidden && !running){ startLoop(); }
  });
})();
