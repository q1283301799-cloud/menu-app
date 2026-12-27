/* v3.149 局域网同步界面：发现主机、扫码回填、主机配对二维码。独立于 menu-modules，避免主模块超行数预算。 */
(function(){
  const $ = s=>document.querySelector(s);
  function lanInfoText(txt){
    const el = $('#lanInfo'); if(el) el.textContent = txt;
  }
  function lanParams(){
    const ip = ($('#lanHostIp') && $('#lanHostIp').value || '').trim();
    const port = Number($('#lanHostPort') && $('#lanHostPort').value) || 0;
    const token = ($('#lanToken') && $('#lanToken').value || '').trim();
    if(!ip || !port || !token) throw new Error('请填写主机 IP、端口和配对码');
    return { ip, port, token };
  }
  function lanShowQr(info){
    const box = $('#lanQrBox'), img = $('#lanQrImg'), uri = $('#lanPairUri');
    if(!box) return;
    if(info && info.qr && img){
      img.src = info.qr;
      if(uri) uri.textContent = info.pairUri || '';
      box.hidden = false;
    }else{
      box.hidden = true;
      if(img) img.removeAttribute('src');
      if(uri) uri.textContent = '';
    }
  }
  function lanHideQr(){ lanShowQr(null); }
  function lanFillHost(ip, port, token){
    const a = $('#lanHostIp'), b = $('#lanHostPort'), c = $('#lanToken');
    if(a) a.value = ip || '';
    if(b) b.value = port || '';
    if(c && token) c.value = token;
  }
  function lanParsePairText(text){
    try{
      if(window.AndroidBridge && AndroidBridge.lanParsePair){
        const r = JSON.parse(AndroidBridge.lanParsePair(String(text || '')));
        if(r && r.ok) return r;
        return { ok:false, error:(r && r.error) || 'bad_pair_code' };
      }
    }catch(e){ /* 落回 JS 解析 */ }
    try{
      const s = String(text || '').trim();
      if(s.startsWith('{')){
        const o = JSON.parse(s);
        if(o && o.ip && Number(o.port) > 0 && String(o.token || '').length >= 8) return { ok:true, ip:String(o.ip), port:Number(o.port), token:String(o.token), name:o.name || '' };
      }
      const m = /^menuapp-lan:\/\/pair\?(.*)$/i.exec(s);
      if(m){
        const q = {};
        m[1].split('&').forEach(p=>{ const i = p.indexOf('='); if(i > 0) q[decodeURIComponent(p.slice(0,i))] = decodeURIComponent(p.slice(i+1)); });
        if(q.ip && Number(q.port) > 0 && q.token && q.token.length >= 8) return { ok:true, ip:q.ip, port:Number(q.port), token:q.token, name:q.name || '' };
      }
    }catch(e){ reportMenuError('menu-lan', e); }
    return { ok:false, error:'not_pair_code' };
  }
  function lanPairErrorText(code){
    const map = { empty:'没有读到内容', not_pair_code:'不是 MenuApp 的局域网配对二维码', bad_ip:'二维码里的主机地址无效', bad_port:'二维码里的端口无效', bad_token:'二维码里的配对码无效', bad_pair_code:'二维码格式损坏' };
    return map[code] || ('无法识别：' + (code || '未知错误'));
  }
  function lanApplyPairText(text, sourceLabel){
    const r = lanParsePairText(text);
    if(!r || !r.ok){ toast('配对码无效：' + lanPairErrorText(r && r.error)); return false; }
    lanFillHost(r.ip, r.port, r.token);
    lanInfoText('已从' + (sourceLabel || '二维码') + '填入主机 ' + r.ip + ':' + r.port + (r.name ? '（' + r.name + '）' : '') + '，点击「连接并同步」开始同步。');
    toast('已填入配对信息');
    return true;
  }
  function lanRenderHosts(hosts){
    const list = $('#lanDiscoverList'); if(!list) return;
    if(!hosts || !hosts.length){ list.innerHTML = '<p class="hint" style="margin:6px 0 0">没有发现主机。请确认两台设备在同一 Wi-Fi、主机已点「开启本机为主机」，并允许本机局域网访问。</p>'; return; }
    list.innerHTML = hosts.map((h, i)=>`<div class="lan-host-row" data-lan-host="${i}">
      <span class="lan-host-name">${esc(h.name || 'Android')}</span>
      <span class="hint" style="margin:0">${esc(h.ip)}:${Number(h.port) || ''}</span>
      <span class="sp"></span>
      <button class="btn sm" type="button" data-lan-use="${i}">填入地址</button>
    </div>`).join('');
    list.querySelectorAll('[data-lan-use]').forEach(btn=>{
      btn.onclick = ()=>{
        const h = hosts[Number(btn.dataset.lanUse)]; if(!h) return;
        lanFillHost(h.ip, h.port, '');
        const tk = $('#lanToken'); if(tk) tk.focus();
        lanInfoText('已填入 ' + h.name + '（' + h.ip + ':' + h.port + '），请再输入主机上显示的配对码，或直接扫主机二维码。');
      };
    });
  }
  $('#lanDiscoverBtn') && ($('#lanDiscoverBtn').onclick = ()=>{
    if(!window.AndroidBridge || !AndroidBridge.lanDiscoverHosts){ toast('当前环境不支持自动发现，请手动填写主机 IP 与端口'); return; }
    const btn = $('#lanDiscoverBtn');
    if(btn){ btn.disabled = true; btn.textContent = '正在发现…'; }
    const list = $('#lanDiscoverList'); if(list) list.innerHTML = '';
    setTimeout(()=>{
      try{
        const r = JSON.parse(AndroidBridge.lanDiscoverHosts(1800));
        if(!r || !r.ok) throw new Error((r && r.error) || '发现失败');
        lanRenderHosts(r.hosts || []);
        if(!r.hosts || !r.hosts.length) toast('未发现局域网主机');
      }catch(e){ lanInfoText('发现失败：' + (e.message || e)); toast('自动发现失败'); }
      finally{ if(btn){ btn.disabled = false; btn.textContent = '发现附近主机'; } }
    }, 30);
  });
  function lanScanDataUrl(dataUrl){
    try{
      if(!window.AndroidBridge || !AndroidBridge.scanBarcodeBase64){ toast('当前环境不支持扫码，请手动输入 IP、端口和配对码'); return; }
      const r = JSON.parse(AndroidBridge.scanBarcodeBase64(dataUrl));
      if(!r || r.error || !r.code){ toast('未识别到二维码：' + ((r && r.error) || '未找到')); return; }
      lanApplyPairText(r.code, '二维码');
    }catch(e){ toast('扫码失败：' + (e.message || e)); }
  }
  function lanReadScanFile(file){
    if(!file) return;
    const reader = new FileReader();
    reader.onerror = ()=>toast('读取图片失败');
    reader.onload = ()=>{
      const raw = String(reader.result || '');
      try{
        const img = new Image();
        img.onload = ()=>{
          try{
            const max = 1600;
            const scale = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
            if(scale >= 1){ lanScanDataUrl(raw); return; }
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(img.naturalWidth * scale));
            c.height = Math.max(1, Math.round(img.naturalHeight * scale));
            const g = c.getContext('2d');
            g.drawImage(img, 0, 0, c.width, c.height);
            lanScanDataUrl(c.toDataURL('image/jpeg', 0.92));
          }catch(e){ lanScanDataUrl(raw); }
        };
        img.onerror = ()=>lanScanDataUrl(raw);
        img.src = raw;
      }catch(e){ lanScanDataUrl(raw); }
    };
    reader.readAsDataURL(file);
  }
  $('#lanQrScanBtn') && ($('#lanQrScanBtn').onclick = ()=>{
    const f = $('#lanQrFile'); if(!f){ toast('当前环境不支持扫码'); return; }
    try{ f.value = ''; f.click(); }catch(e){ toast('无法打开相机或相册'); }
  });
  $('#lanQrFile') && ($('#lanQrFile').onchange = e=>{
    const file = e.target.files && e.target.files[0];
    if(file) lanReadScanFile(file);
  });
  $('#lanStart') && ($('#lanStart').onclick = ()=>{
    try{
      if(typeof apiEnabled === 'function' && !apiEnabled('lan')) throw new Error('局域网服务已在 API 管理中心停用');
      if(!window.AndroidBridge || !AndroidBridge.startLanSync){ toast('当前环境不支持局域网主机'); return; }
      const info = JSON.parse(AndroidBridge.startLanSync());
      if(!info.ok){ toast('启动失败：' + (info.error||'')); return; }
      AndroidBridge.updateLanSyncData(JSON.stringify(window.mmSyncPackage(0)));
      appCfg.lanHost = { ip: info.ip, port: info.port, token: info.token }; saveCfg();
      $('#lanHostIp').value = info.ip; $('#lanHostPort').value = info.port; $('#lanToken').value = info.token;
      lanShowQr(info);
      lanInfoText('主机已开启：' + info.ip + ':' + info.port + ' · 配对码 ' + info.token.slice(0,8) + '… · 已广播可被发现');
      toast('局域网主机已开启');
    }catch(e){ toast('开启失败：' + (e.message||e)); }
  });
  $('#lanStop') && ($('#lanStop').onclick = ()=>{
    try{ AndroidBridge && AndroidBridge.stopLanSync && AndroidBridge.stopLanSync(); }catch(e){ reportMenuError('menu-lan', e); }
    appCfg.lanHost = null; saveCfg();
    lanHideQr();
    const dl = $('#lanDiscoverList'); if(dl) dl.innerHTML = '';
    lanInfoText('局域网主机已停止');
  });
  $('#lanConnect') && ($('#lanConnect').onclick = async ()=>{
    try{
      if(typeof apiEnabled === 'function' && !apiEnabled('lan')) throw new Error('局域网服务已在 API 管理中心停用');
      const { ip, port, token } = lanParams();
      const sinceKey = 'lanSince:' + ip + ':' + port;
      const since = Number(appCfg[sinceKey] || 0);
      const url = `http://${ip}:${port}/sync?since=${since}`;
      const authHeaders = { 'X-Menu-Token': token };
      lanInfoText('正在连接 ' + ip + ':' + port + '…');
      const ac = new AbortController();
      const timer = setTimeout(()=>ac.abort(), 8000);
      const res = await fetch(url, { cache:'no-store', signal:ac.signal, headers:authHeaders }).finally(()=>clearTimeout(timer));
      if(!res.ok) throw new Error('同步拉取失败：HTTP ' + res.status);
      const pkg = await res.json();
      if(!pkg || pkg.ok === false || !pkg.entities) throw new Error(pkg.error || '主机返回数据无效');
      const merged = window.mmMergeSync(pkg);
      appCfg[sinceKey] = pkg.sentAt || Date.now();
      appCfg.lanHost = { ip, port, token }; saveCfg();
      const pushKey = 'lanPushSince:' + ip + ':' + port;
      const pushSince = Number(appCfg[pushKey] || 0);
      const localPkg = window.mmSyncPackage(pushSince);
      const ac2 = new AbortController();
      const t2 = setTimeout(()=>ac2.abort(), 10000);
      const pushRes = await fetch(`http://${ip}:${port}/sync`, {
        method:'POST', headers:Object.assign({ 'Content-Type':'application/json' }, authHeaders), body:JSON.stringify(localPkg), signal:ac2.signal
      }).finally(()=>clearTimeout(t2));
      if(!pushRes.ok) throw new Error('同步推送失败：HTTP ' + pushRes.status);
      let pushAck = null;
      try{ pushAck = await pushRes.json(); }catch(e){ throw new Error('同步确认响应损坏'); }
      if(!pushAck || pushAck.ok !== true) throw new Error('服务器未确认同步提交');
      // 只有服务端明确确认提交后才推进增量推送游标
      appCfg[pushKey] = localPkg.sentAt; saveCfg();
      lanInfoText('同步完成：合并 ' + merged.added + ' 条，删除 ' + merged.removed + ' 条，冲突 ' + (merged.conflicts||0) + ' 条；已增量推送本机数据');
      toast('局域网同步完成');
    }catch(e){ lanInfoText('同步失败：' + (e.message||e)); toast('局域网同步失败'); }
  });
  $('#lanApplyPending') && ($('#lanApplyPending').onclick = ()=>{
    try{
      if(!window.AndroidBridge || !AndroidBridge.getLanSyncPending){ toast('当前环境不支持'); return; }
      const text = AndroidBridge.getLanSyncPending();
      if(!text || text === '{"ok":true,"empty":true}'){ toast('没有待应用的数据'); return; }
      const pkg = JSON.parse(text);
      const merged = window.mmMergeSync(pkg);
      if(window.AndroidBridge.updateLanSyncData) AndroidBridge.updateLanSyncData(JSON.stringify(window.mmSyncPackage(0)));
      toast('已应用：合并 ' + merged.added + ' 条，删除 ' + merged.removed + ' 条');
    }catch(e){ toast('应用失败：' + (e.message||e)); }
  });

})();
