/* Synced from inline game in index.html (v3.99+). Kept as fallback for dynamic reload. */
/* 烧土豆 — 轻量 Canvas 小游戏（无外部图片/音频，本地存档） */
(function(){
  const overlay = document.getElementById('potatoGame');
  const canvas = document.getElementById('potatoCanvas');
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
  let save = loadSave();
  let screen = 'menu';
  let running = false, raf = 0, last = 0;
  let audio = null;
  let hits = [];
  let power = 0.55, coldWind = 0, coldUntil = 0, autoMode = false;
  let session = null;
  let transition = 0;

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
        gunLevel: Math.max(0, Number(o.gunLevel)||0)
      };
    }catch(e){
      return { coins:0, best:0, potatoSkin:'classic', ovenSkin:'clay', unlockedPotato:['classic'], unlockedOven:['clay'], tutorialDone:false, storyDone:false, autoMode:false, autoServed:0, autoCoins:0, restUpgrades:{speed:0,tray:0,queue:0,patience:0,auto:false}, bgmOn:true, restTutorialDone:false, shards:0, gunLevel:0 };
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
    const special = Math.random() < 0.12;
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
    for(let i=rest.customers.length-1;i>=0;i--){ const c=rest.customers[i]; c.patience-=dt; if(c.patience<=0){ rest.customers.splice(i,1); restMsg('顾客等太久走了'); } }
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
    const r=restRecipe(id)||{name:'?'};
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
      button('ing:'+ing.id, ing.name, x,y,76,38,'#33251b',ing.color);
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
    button('start','土豆餐店 · 手动经营',70,398,220,40,'#b55a28');
    button('auto','一键自动出菜（自动厨师）',70,442,220,40,'#c47a24');
    button('shop','皮肤商店',70,486,220,34,'#4f6d5a');
    button('tutorial','查看引导',70,524,220,32,'#6d4a35');
    button('story','开场剧情',70,560,220,32,'#8a5a2b');
    button('reset','清除存档',70,600,220,24,'#4a3930');
    drawText('原创主题曲 · 中东8bit风格', W/2, 632, 8, '#9f876d');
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

  function render(){
    if(screen === 'menu') drawMenu();
    else if(screen === 'play') drawGame();
    else if(screen === 'rest') drawRestaurant();
    else if(screen === 'restup') drawRestUpgrade();
    else if(screen === 'gunup') drawGunUpgrade();
    else if(screen === 'shop') drawShop();
    else drawResult();
  }
  function loop(ts){
    if(!running) return;
    if(!last) last = ts;
    const dt = Math.min(0.05, (ts-last)/1000);
    last = ts;
    if(screen === 'rest') updateRestaurant(dt); else update(dt);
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
        save = { coins:0, best:0, potatoSkin:'classic', ovenSkin:'clay', unlockedPotato:['classic'], unlockedOven:['clay'], tutorialDone:false, storyDone:false };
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
  const baseRender = render;
  render = function(){
    baseRender();
    if(toastText && performance.now() < toastUntil){
      roundRect(60, H/2-24, W-120, 48, 12, 'rgba(0,0,0,.78)', '#ffd98a');
      drawText(toastText, W/2, H/2, 15, '#ffe2a8');
    }
  };


  // 预热：页面加载后先在隐藏画布画好主菜单，打开时不必重新排版
  try{ screen = 'menu'; render(); window.__potatoWarmed = true; }catch(e){}

  // pause when app hidden
  document.addEventListener('visibilitychange', ()=>{
    if(document.hidden && running){ stopLoop(); }
    else if(!document.hidden && !overlay.hidden && !running){ startLoop(); }
  });
})();
