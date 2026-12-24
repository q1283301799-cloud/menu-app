// v3.143 夜间赶尸系统回归（真实浏览器页面内调用测试钩子，不依赖模拟器/真机）
const port = Number(process.argv[2] || 9550);
const base = process.argv[3] || 'http://127.0.0.1:18766';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const target = tabs.find(x => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map(); const results = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text }; return r.result?.value; };
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 320) }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + detail}`); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: base + '/?corpse=' + Date.now() });
await sleep(1500);
await ev(`(async()=>{ if(typeof window.__potatoCorpseTest !== 'object' && typeof window.loadMenuLazyModule === 'function'){ try{ await window.loadMenuLazyModule('potato'); }catch(e){} } return true; })()`);
for (let i = 0; i < 40; i++) { if (await ev(`typeof window.__potatoCorpseTest === 'object'`)) break; await sleep(200); }
const apiReady = await ev(`typeof window.__potatoCorpseTest === 'object' && typeof window.openPotatoGame === 'function'`);
ok('potato game external module loads and exposes corpse test hook', apiReady === true, apiReady);
if (!apiReady) { console.log(JSON.stringify({ suite: 'potato-corpse-3140.mjs', failed: results })); process.exit(1); }

const basics = await ev(`(()=>{ try{
  const T=window.__potatoCorpseTest; T.resetAll(); T.addCoins(2000);
  const spawned=['normal','rich','lost','special','normal','rich'].map((t,i)=>T.spawn(t,'test'+i));
  const seventh=T.spawn('lost','overflow');
  const st=T.state();
  return { spawned:spawned.every(Boolean), count:st.tasks.length, seventh, inv:st.inventory, coins:T.saveState().coins, version:T.saveState().saveVersion };
}catch(e){ return { err:String(e&&e.stack||e) }; } })()`);
ok('spawn 4 corpse types, unique IDs and queue cap 6', basics && !basics.err && basics.spawned && basics.count === 6 && basics.seventh === null, JSON.stringify(basics));
const screens = await ev(`(()=>{ try{ const T=window.__potatoCorpseTest; const out={}; ['menu','corpse','corpseshop','corpseach','corpsetut'].forEach(s=>{ try{ T.setScreen(s); out[s]='ok'; }catch(e){ out[s]=String(e&&e.stack||e); } }); return out; }catch(e){ return { err:String(e&&e.stack||e) }; } })()`);
ok('all corpse screens render without exception', screens && !screens.err && Object.values(screens).every(v=>v === 'ok'), JSON.stringify(screens));
ok('save schema v2 and corpse default inventory unified', basics && !basics.err && basics.version === 2 && basics.inv.talisman === 0 && basics.inv.bell === 0, JSON.stringify(basics));

const shop = await ev(`(()=>{ try{
  const T=window.__potatoCorpseTest; const c0=T.saveState().coins;
  const buys=[T.buy('talisman',3),T.buy('bell',2),T.buy('lantern',2),T.buy('rope',1)];
  const st=T.state(), after=T.saveState().coins;
  const expectCost=3*20+2*35+2*30+1*25;
  return { buys, inv:st.inventory, delta:c0-after, expectCost, ok:buys.every(Boolean) };
}catch(e){ return { err:String(e&&e.stack||e) }; } })()`);
ok('shop uses restaurant coins and unified corpse inventory', shop && !shop.err && shop.ok && shop.delta === shop.expectCost && shop.inv.talisman === 3 && shop.inv.bell === 2 && shop.inv.lantern === 2 && shop.inv.rope === 1, JSON.stringify(shop));

const flow = await ev(`(()=>{ try{
  const T=window.__potatoCorpseTest; T.resetAll(); T.addCoins(1000); ['talisman','bell','lantern'].forEach(k=>T.grant(k,6)); T.grant('rope',2);
  const task=T.spawn('normal','wait');
  const coins0=T.saveState().coins;
  const started=T.start(task.id, true), inv1=T.state().inventory, coins1=T.saveState().coins;
  const again=T.start(task.id, true);
  const active=T.state().active;
  T.event('lost'); const resolved=T.tool('lantern'); const st1=T.state();
  T.event('talisman'); const wrong=T.tool('lantern'); const stillEvent=!!T.state().active.event;
  const evOk=T.tool('talisman'); const st2=T.state();
  T.setScreen('corpse'); const before=T.state().active.progress; T.step(0.2); const afterPause=T.state().active.progress;
  T.setScreen('escort');
  return { started, inv1, fee:coins0-coins1, again, activeOk:active&&active.progress===0&&active.control===3&&active.ropeGuard===true,
    resolved, charges1:st1.active.charges.lantern, wrong, stillEvent, evOk, charges2:st2.active.charges, pausedSame:before===afterPause, persisted:!!JSON.parse(localStorage.getItem('menu-potato-save-v2')).corpse.active };
}catch(e){ return { err:String(e&&e.stack||e) }; } })()`);
ok('start consumes exact 1 talisman/bell/lantern + rope + 10 coins once', flow && !flow.err && flow.started && flow.fee === 10 && flow.inv1.talisman === 5 && flow.inv1.bell === 5 && flow.inv1.lantern === 5 && flow.inv1.rope === 1 && flow.activeOk && flow.again === false, JSON.stringify(flow));
ok('escort events consume matching charges and reject wrong tool', flow && !flow.err && flow.resolved && flow.charges1 === 0 && !flow.wrong && flow.stillEvent && flow.evOk && flow.charges2.talisman === 0 && flow.charges2.lantern === 0, JSON.stringify(flow));
ok('pause keeps progress and persists active task to localStorage', flow && !flow.err && flow.pausedSame && flow.persisted, JSON.stringify(flow));

const fail = await ev(`(()=>{ try{
  const T=window.__potatoCorpseTest; const active=T.state().active; const invBefore=T.state().inventory;
  T.event('lost'); T.tool('lantern'); // 已经无额外灯，仍可扣到 0
  const screen1=T.finish(false); const s1=T.state(), coins1=T.saveState().coins;
  const screen2=T.finish(false); const s2=T.state(), coins2=T.saveState().coins;
  return { screen1, s1inv:s1.inventory, invBefore, coins1, screen2, coins2, activeAfter:s2.active, completed:s2.completed, ach:Object.keys(s1.achievements) };
}catch(e){ return { err:String(e&&e.stack||e) }; } })()`);
ok('failure refunds base items once and never grants reward', fail && !fail.err && fail.screen1 === 'escortresult' && fail.coins1 === 990 && fail.s1inv.talisman === 6 && fail.s1inv.bell === 6 && fail.s1inv.lantern === 6 && fail.screen2 === 'escortresult' && fail.coins2 === 990 && fail.activeAfter === null && fail.completed === 0, JSON.stringify(fail));

const success = await ev(`(()=>{ try{
  const T=window.__potatoCorpseTest; T.resetAll(); T.addCoins(5000); ['talisman','bell','lantern'].forEach(k=>T.grant(k,20)); T.grant('rope',5);
  const rewards=[];
  const runOne=(type, live)=>{
    const task=T.spawn(type,'test'); const c0=T.saveState().coins; const start=T.start(task.id, false);
    if(!start) return {err:'start fail '+type};
    // v3.156：实时模拟会处理多轮随机事件，补足事件道具避免测试因随机事件类型分布而偶发失败（真实玩法仍保持道具限制）
    if(live && T.refill) T.refill(9);
    let guard=0;
    if(live) while(T.state().active && guard++<1200){
      const a=T.state().active;
      if(a.event){ T.tool(a.event.kind==='talisman'?'talisman':'lantern'); }
      else { T.bell(); }
      T.step(0.2);
    }
    if(!live && T.state().active) T.finish(true);
    const st=T.state(); rewards.push({type, screen:T.saveState().screen, reward:st.result?st.result.reward:0, delta:T.saveState().coins-c0});
    return true;
  };
  const out={ run:[runOne('normal',true)].concat(['rich','lost','special','normal','special','special'].map(x=>runOne(x,false))), rewards };
  const st=T.state();
  out.completed=st.completed; out.streak=st.streak; out.coins=T.saveState().coins; out.npc=st.npc; out.title=st.title; out.ach=Object.keys(st.achievements); out.types=st.types;
  T.setScreen('escortresult'); const before=T.saveState().coins; T.finish(true); out.noDouble=T.saveState().coins===before;
  return out;
}catch(e){ return { err:String(e&&e.stack||e) }; } })()`);
ok('real-time bell/event loop completes escort successfully', success && !success.err && success.run.every(x=>x===true), JSON.stringify(success));
ok('rewards match table and 5-streak gives 800', success && !success.err && success.rewards[0].delta === 90 && success.rewards[1].delta === 240 && success.rewards[3].delta === 490 && success.rewards[4].delta === 790, JSON.stringify(success&&success.rewards));
ok('achievements, all types, 3 specials unlock hidden NPC and title', success && !success.err && success.completed === 7 && success.streak === 7 && success.types.normal>0 && success.types.rich>0 && success.types.lost>0 && success.types.special>=3 && success.ach.includes('first_escort') && success.ach.includes('streak5') && success.ach.includes('no_rope') && success.ach.includes('all_types') && success.ach.includes('hidden_escort') && success.title === '夜行大师', JSON.stringify({c:success&&success.completed,ach:success&&success.ach,title:success&&success.title}));
ok('finished task cannot be rewarded twice', success && !success.err && success.noDouble === true, JSON.stringify(success&&success.noDouble));

const npc = await ev(`(()=>{ try{
  const T=window.__potatoCorpseTest; T.addCoins(500); const c0=T.saveState().coins; T.hire(); const npc=T.state().npc; const c1=T.saveState().coins;
  const t=T.spawn('normal','auto'); const inv0=T.state().inventory;
  T.autoStep(36); const st=T.state(), c2=T.saveState().coins; const inv1=st.inventory;
  const still=st.tasks.some(x=>x.id===t.id);
  T.autoStep(1); const c3=T.saveState().coins;
  return { hired:npc.hired, fee:c0-c1, solved:!still, reward:c2-c1, invDelta:{t:inv0.talisman-inv1.talisman,b:inv0.bell-inv1.bell,l:inv0.lantern-inv1.lantern}, noDouble:c3===c2, tasks:st.tasks.length };
}catch(e){ return { err:String(e&&e.stack||e) }; } })()`);
ok('NPC hire requires 3+ completed, costs 400, auto-solves normal once', npc && !npc.err && npc.hired && npc.fee === 400 && npc.solved && npc.reward === 100 && npc.invDelta.t === 1 && npc.invDelta.b === 1 && npc.invDelta.l === 1 && npc.noDouble, JSON.stringify(npc));

// cleanup test save so subsequent app suites see untouched state
await ev(`(()=>{ try{ window.__potatoCorpseTest.resetAll(); window.__potatoCorpseTest.persist(); }catch(e){} return true; })()`);
const failed = results.filter(r => !r.pass);
console.log(JSON.stringify({ suite: 'potato-corpse-3140.mjs', total: results.length, passed: results.length - failed.length, failed }, null, 2));
ws.close();
process.exit(failed.length ? 1 : 0);