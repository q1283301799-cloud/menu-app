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
  let power = 0.55, coldWind = 0, coldUntil = 0;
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
        unlockedOven: Array.isArray(o.unlockedOven) && o.unlockedOven.length ? o.unlockedOven : ['clay']
      };
    }catch(e){
      return { coins:0, best:0, potatoSkin:'classic', ovenSkin:'clay', unlockedPotato:['classic'], unlockedOven:['clay'] };
    }
  }
  function persist(){
    try{ localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }catch(e){}
  }
  function potatoSkin(){ return POTATO_SKINS.find(s=>s.id===save.potatoSkin) || POTATO_SKINS[0]; }
  function ovenSkin(){ return OVEN_SKINS.find(s=>s.id===save.ovenSkin) || OVEN_SKINS[0]; }

  function sfx(kind){
    try{
      if(!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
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

  function resetSession(){
    session = {
      timeLeft: 60, score: 0, combo: 0, maxCombo: 0, served: 0,
      coinsEarned: 0, potato: newPotato(), cooling: 0, nextWind: 6 + Math.random() * 5,
      message: '', messageUntil: 0
    };
  }
  function newPotato(){
    const r = Math.random();
    const size = r < 0.28 ? 'small' : r < 0.82 ? 'medium' : 'large';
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
  const SIZE_LABEL = { small:'小土豆', medium:'中土豆', large:'大土豆' };
  const SIZE_FACTOR = { small:1.28, medium:1.0, large:0.72 };

  function targetTemp(){ return 110 + power * 230 - (coldWind > 0 ? 85 : 0); }

  function update(dt){
    if(screen !== 'play' || !session) return;
    session.timeLeft -= dt;
    if(coldWind > 0) coldWind = Math.max(0, coldWind - dt);
    session.nextWind -= dt;
    if(session.nextWind <= 0 && coldWind <= 0){
      coldWind = 2.2; session.nextWind = 8 + Math.random() * 6;
      setMessage('冷风来了！调大火力', 1.8); sfx('wind');
    }
    const p = session.potato;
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
    const gain = 10 + Math.min(20, (session.combo - 1) * 2);
    session.score += gain; session.coinsEarned += 2 + Math.floor(session.combo / 4);
    save.coins += 2 + Math.floor(session.combo / 4);
    setMessage('完美！+' + gain, 1.2); sfx('ready'); persist();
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

  function drawMenu(){
    hits = [];
    const g = ctx.createLinearGradient(0,0,0,H);
    g.addColorStop(0,'#2b1a12'); g.addColorStop(1,'#55301b');
    ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
    for(let i=0;i<7;i++){ ctx.fillStyle = 'rgba(255,190,90,' + (0.03+i*0.008) + ')'; ctx.beginPath(); ctx.arc(60+i*45, 110+((i*61)%90), 20+i*3, 0, Math.PI*2); ctx.fill(); }
    drawText('烧 土 豆', W/2, 120, 42, '#ffd98a');
    drawText('控温 · 防焦 · 收集', W/2, 165, 15, '#d8b88e');
    drawPotato(W/2, 280, 72, potatoSkin(), 'baking', Math.sin(performance.now()/600)*0.08);
    drawText('金币 ' + save.coins + '   ·   最高 ' + save.best, W/2, 380, 15, '#f4e0be');
    button('start','开始烤制',70,430,220,54,'#b55a28');
    button('shop','皮肤商店',70,500,220,48,'#4f6d5a');
    button('reset','清除存档',70,565,220,38,'#4a3930');
    drawText('连点底部菜单 5 次可随时打开', W/2, 620, 11, '#9f876d');
  }

  function drawGame(){
    const p = session.potato;
    hits = [];
    ctx.fillStyle = '#21150f'; ctx.fillRect(0,0,W,H);
    const grad = ctx.createRadialGradient(W/2,380,30,W/2,380,260);
    grad.addColorStop(0, coldWind>0 ? 'rgba(90,150,190,.28)' : 'rgba(255,140,40,.18)');
    grad.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle = grad; ctx.fillRect(0,0,W,H);

    drawText('烧土豆', 20, 30, 18, '#ffd08a', 'left');
    drawText('金币 ' + save.coins, W-20, 30, 15, '#ffe2a8', 'right');
    drawText('得分 ' + session.score, 20, 62, 14, '#f4e0be', 'left');
    drawText('连击 x' + session.combo, W-20, 62, 14, '#ffcf6a', 'right');
    drawText('时间 ' + Math.ceil(session.timeLeft) + 's', W/2, 30, 15, '#f4e0be');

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
    drawPotato(p.x, p.y + Math.sin(p.wobble)*2, p.size==='small'?48:p.size==='large'?68:58, potatoSkin(), p.state, Math.sin(p.wobble)*0.05);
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
    drawText('烤制结束', W/2, 120, 30, '#ffd98a');
    drawText('得分 ' + session.score, W/2, 190, 24, '#f4e0be');
    drawText('最高 ' + save.best, W/2, 230, 16, '#bda58b');
    drawText('烤熟 ' + session.served + ' 个 · 最高连击 ' + session.maxCombo, W/2, 270, 15, '#f0d6aa');
    drawText('本局金币 +' + session.coinsEarned, W/2, 305, 16, '#ffe2a8');
    drawPotato(W/2, 400, 60, potatoSkin(), 'perfect', 0);
    button('retry','再烤一局',70,470,220,50,'#b55a28');
    button('shop','皮肤商店',70,535,220,44,'#4f6d5a');
    button('menu','主菜单',70,590,220,34,'#4a3930');
  }

  function render(){
    if(screen === 'menu') drawMenu();
    else if(screen === 'play') drawGame();
    else if(screen === 'shop') drawShop();
    else drawResult();
  }
  function loop(ts){
    if(!running) return;
    if(!last) last = ts;
    const dt = Math.min(0.05, (ts-last)/1000);
    last = ts;
    update(dt);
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
          }, 160);
        });
      });
    };
    // 已在页面加载时预热绘制过菜单，这里只做一次最小绘制
    requestAnimationFrame(paintFirst);
  }
  function close(){
    if(loadingTimer){ clearTimeout(loadingTimer); loadingTimer = 0; }
    window.__potatoGameOpen = false;
    stopLoop();
    overlay.hidden = true;
    if(audio){ try{ audio.close(); }catch(e){} audio = null; }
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
  let drag = false;
  canvas.addEventListener('pointerdown', e=>{
    e.preventDefault();
    const p = pos(e);
    if(screen === 'play' && p.y > 585){
      drag = true; power = Math.max(0, Math.min(1, (p.x-30)/300));
      return;
    }
    for(const h of hits.slice().reverse()){
      if(p.x>=h.x && p.x<=h.x+h.w && p.y>=h.y && p.y<=h.y+h.h){ handle(h.id); return; }
    }
  });
  canvas.addEventListener('pointermove', e=>{
    if(!drag || screen !== 'play') return;
    const p = pos(e);
    power = Math.max(0, Math.min(1, (p.x-30)/300));
  });
  canvas.addEventListener('pointerup', ()=>{ drag = false; });
  canvas.addEventListener('pointercancel', ()=>{ drag = false; });

  function handle(id){
    clickSound();
    if(id === 'start'){ resetSession(); screen='play'; return; }
    if(id === 'end'){ if(screen === 'play') finish(); return; }
    if(id === 'retry'){ resetSession(); screen='play'; return; }
    if(id === 'menu'){ screen='menu'; return; }
    if(id === 'shop'){ screen='shop'; return; }
    if(id === 'reset'){
      if(confirm('清除烧土豆存档？金币、皮肤、最高分都会清空。')){
        save = { coins:0, best:0, potatoSkin:'classic', ovenSkin:'clay', unlockedPotato:['classic'], unlockedOven:['clay'] };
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


  // 连续点按底部菜单 5 次打开（pointerdown 比 click 更快，避免 WebView 双击抑制）
  (function(){
    let taps = [], lastPointer = 0;
    function hit(e){
      const el = e.target && e.target.closest ? e.target.closest('[data-view]') : null;
      if(!el) return;
      const now = Date.now();
      taps = taps.filter(t=>now - t < 3000);
      taps.push(now);
      if(taps.length >= 5){ taps = []; open(); }
    }
    document.addEventListener('pointerdown', e=>{ lastPointer = Date.now(); hit(e); }, true);
    document.addEventListener('click', e=>{ if(Date.now() - lastPointer < 700) return; if(e.target && e.target.closest('[data-view]')) hit(e); }, true);
  })();

  // 预热：页面加载后先在隐藏画布画好主菜单，打开时不必重新排版
  try{ screen = 'menu'; render(); window.__potatoWarmed = true; }catch(e){}

  // pause when app hidden
  document.addEventListener('visibilitychange', ()=>{
    if(document.hidden && running){ stopLoop(); }
    else if(!document.hidden && !overlay.hidden && !running){ startLoop(); }
  });
})();
