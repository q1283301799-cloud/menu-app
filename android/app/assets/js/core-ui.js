/* v3.180 拆分自 app-core.js：toast/弹窗/复制/图片压缩/敏感输入/环境检测 */
/* =========================================================
   toast / 弹窗 / 复制
   ========================================================= */
/* v3.150：非中文界面把精确匹配的提示文案转成当前语言字典（未命中保留原文，不中断功能） */
function i18nText(text){
  try{
    const lang = (typeof appCfg !== 'undefined' && appCfg && appCfg.lang) || 'zh-CN';
    if(lang === 'zh-CN') return text;
    const dict = (typeof LANG_DICTS !== 'undefined' && LANG_DICTS[lang]) || (typeof EN !== 'undefined' ? EN : null);
    if(dict && typeof dict[text] === 'string') return dict[text];
  }catch(e){ /* 回退原文 */ }
  return text;
}
function toast(msg){
  document.querySelectorAll('.toast').forEach(el=>el.remove());
  const el=document.createElement('div');
  el.className='toast'; el.textContent=i18nText(msg);
  document.body.appendChild(el);
  setTimeout(()=>el.remove(),1800);
}
let modalOnDismiss = null;
function openModal(html){
  $('#sheet').innerHTML=html;
  $('#modal').classList.add('show');
  document.body.classList.add('modal-open');
  modalOnDismiss = null;
}
function closeModal(dismissed){
  const wasOpen = $('#modal').classList.contains('show');
  $('#modal').classList.remove('show');
  document.body.classList.remove('modal-open');
  if(wasOpen && dismissed === true && modalOnDismiss){
    const fn = modalOnDismiss;
    modalOnDismiss = null;
    try{ fn(); }catch(e){ /* ignore */ }
  }
}
$('#modal').addEventListener('click', e=>{ if(e.target.id==='modal') closeModal(true); });
$('#modal').addEventListener('input', e=>{
  if($('#fName') && !editId) scheduleDishDraft();
});
$('#modal').addEventListener('change', e=>{
  if($('#fName') && !editId) scheduleDishDraft();
});

async function copyText(t){
  try{
    if(navigator.clipboard && window.isSecureContext){
      await navigator.clipboard.writeText(t);
      return true;
    }
  }catch(e){ /* ignore */ }
  try{
    const ta = document.createElement('textarea');
    ta.value = t;
    ta.setAttribute('readonly','');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }catch(e){ return false; }
}

/* 二次确认工具 */
function confirmDanger(title, msg, okText){
  if(!appCfg.confirmDanger) return Promise.resolve(true);
  return new Promise(resolve=>{
    openModal(`
      <h3>${esc(title)}</h3>
      <p style="font-size:14px;color:var(--muted);margin-bottom:8px;line-height:1.6">${esc(msg)}</p>
      <div class="actions">
        <button class="btn" id="cdCancel">取消</button>
        <button class="btn danger" id="cdOk">${esc(okText || '确定')}</button>
      </div>
    `);
    modalOnDismiss = ()=>resolve(false);
    $('#cdCancel').onclick = ()=>{ modalOnDismiss = null; closeModal(); resolve(false); };
    $('#cdOk').onclick = ()=>{ modalOnDismiss = null; closeModal(); resolve(true); };
  });
}

/* =========================================================
   图片压缩 / 读取
   ========================================================= */
function compressImage(file, max=700, q=0.78){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=e=>{
      const img=new Image();
      img.onload=()=>{
        let {width:w, height:h}=img;
        const s=Math.min(1, max/Math.max(w,h));
        w=Math.round(w*s); h=Math.round(h*s);
        const c=document.createElement('canvas');
        c.width=w; c.height=h;
        c.getContext('2d').drawImage(img,0,0,w,h);
        resolve(c.toDataURL('image/jpeg',q));
      };
      img.onerror=reject;
      img.src=typeof e.target.result === 'string' ? e.target.result : '';
    };
    reader.onerror=reject;
    reader.readAsDataURL(file);
  });
}
function readAsDataURL(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload = e=>resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function readFileAsText(file){
  return new Promise((resolve,reject)=>{
    const reader = new FileReader();
    reader.onload = e=>resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsText(file);
  });
}
function fmtSize(bytes){
  if(!bytes && bytes!==0) return '';
  if(bytes < 1024) return Math.round(bytes) + ' B';
  if(bytes < 1024*1024) return (bytes/1024).toFixed(0)+' KB';
  if(bytes < 1024*1024*1024) return (bytes/1024/1024).toFixed(1)+' MB';
  if(bytes < 1024*1024*1024*1024) return (bytes/1024/1024/1024).toFixed(2)+' GB';
  return (bytes/1024/1024/1024/1024).toFixed(2)+' TB';
}

/* =========================================================
   敏感输入过滤（导入 JSON 时清洗）
   ========================================================= */
function sanitizeString(s, maxLen){
  if(typeof s !== 'string') return '';
  maxLen = maxLen || 10000;
  return s
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .slice(0, maxLen);
}
/* =========================================================
   环境检测
   ========================================================= */
(function checkEnv(){
  const warn = $('#envWarn');
  if(!warn) return;
  if(!safeLS.available){
    warn.innerHTML = `<div class="env-warn">
      ⚠️ 当前环境禁止访问 localStorage（常见于聊天窗口预览沙箱）。<br>
      数据无法保存，刷新后会丢失。请把代码保存为 <code>菜单.html</code> 用浏览器打开，或部署到 <code>https://</code> 环境后使用。
    </div>`;
    log.warn('localStorage 不可用，降级为内存模式');
  }
})();

