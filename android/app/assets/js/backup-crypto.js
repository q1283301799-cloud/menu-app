'use strict';
/* v3.167 本地备份 / 分享包可选密码加密（PBKDF2-SHA256 250k + AES-GCM 256）
   与 WebDAV 加密兼容：外层 JSON 可被独立识别、解密并在恢复前进行完整性校验。 */
(function(){
  'use strict';
  const MAGIC = 'MENU_BACKUP_ENC_V1';
  const KDF_ITERATIONS = 250000;
  const PACKAGE_TYPES = ['menu-encrypted-backup', 'menu-encrypted-package'];
  function bytesToBase64(bytes){
    let bin = '';
    for(let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function base64ToBytes(b64){
    const bin = atob(String(b64 || '').replace(/\s+/g, ''));
    const out = new Uint8Array(bin.length);
    for(let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function sha256Hex(text){
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
    return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2, '0')).join('');
  }
  async function deriveKey(password, salt, iterations){
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(password)), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name:'PBKDF2', salt, iterations, hash:'SHA-256' }, material, { name:'AES-GCM', length:256 }, false, ['encrypt', 'decrypt']);
  }
  function validatePassword(password){
    const p = String(password || '');
    if(p.length < 8) throw new Error('密码至少需要 8 位');
    if(p.length > 256) throw new Error('密码过长（最多 256 位）');
    return p;
  }
  async function encryptEnvelope(text, password, opts){
    opts = opts || {};
    const pass = validatePassword(password);
    const plain = String(text == null ? '' : text);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(pass, salt, KDF_ITERATIONS);
    const cipher = await crypto.subtle.encrypt({ name:'AES-GCM', iv }, key, new TextEncoder().encode(plain));
    return {
      type: opts.type || 'menu-encrypted-package',
      formatVersion: 1,
      purpose: String(opts.purpose || 'share'),
      magic: MAGIC,
      encryptionVersion: 'AES-GCM-256',
      kdf: 'PBKDF2-SHA256',
      kdfIterations: KDF_ITERATIONS,
      cipher: 'AES-GCM',
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      data: bytesToBase64(new Uint8Array(cipher)),
      plainSha256: await sha256Hex(plain),
      createdAt: new Date().toISOString()
    };
  }
  function isEncryptedObject(obj){
    return !!(obj && typeof obj === 'object' && PACKAGE_TYPES.indexOf(obj.type) >= 0 && obj.magic === MAGIC);
  }
  function isEncryptedText(text){
    try{ return isEncryptedObject(JSON.parse(String(text || ''))); }catch(_e){ return false; }
  }
  async function decryptEnvelope(env, password){
    if(!isEncryptedObject(env)) throw new Error('不是有效的加密备份或分享包');
    const salt = base64ToBytes(env.salt);
    const iv = base64ToBytes(env.iv);
    if(salt.length !== 16 || iv.length !== 12) throw new Error('加密包参数损坏');
    const iter = Number(env.kdfIterations) || 0;
    if(iter < 100000 || iter > 1000000) throw new Error('加密包 KDF 参数不受支持');
    if(typeof env.data !== 'string' || env.data.length > 160 * 1024 * 1024) throw new Error('加密包体积异常');
    let cipher;
    try{ cipher = base64ToBytes(env.data); }catch(_e){ throw new Error('加密包数据损坏'); }
    if(cipher.length < 16) throw new Error('加密包数据损坏');
    const key = await deriveKey(String(password || ''), salt, iter);
    let plainBuf;
    try{ plainBuf = await crypto.subtle.decrypt({ name:'AES-GCM', iv }, key, cipher); }
    catch(_e){ throw new Error('密码错误或加密包已损坏'); }
    const plain = new TextDecoder().decode(plainBuf);
    if(env.plainSha256 && await sha256Hex(plain) !== String(env.plainSha256).toLowerCase()) throw new Error('解密后完整性校验失败');
    return plain;
  }
  function escHtml(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])); }
  function askPassword(opts){
    opts = opts || {};
    return new Promise(resolve=>{
      let done = false;
      const finish = v=>{ if(done) return; done = true; resolve(v); };
      if(typeof openModal !== 'function'){
        finish(null); return;
      }
      openModal(`<h3>${escHtml(opts.title || '输入密码')}</h3>
        <div class="backup-info" style="margin-bottom:10px">${escHtml(opts.hint || '请输入用于加密/解密的密码（至少 8 位，不会上传或保存）')}</div>
        <label>密码
          <input type="password" id="backupPassPrompt" maxlength="256" autocomplete="off" aria-label="备份密码">
        </label>
        <div class="actions"><button class="btn" id="backupPassCancel" type="button">取消</button><button class="btn primary" id="backupPassOk" type="button">确认</button></div>`);
      try{ if(typeof modalOnDismiss !== 'undefined') modalOnDismiss = ()=>finish(null); }catch(_e){ /* ignore */ }
      const input = document.getElementById('backupPassPrompt');
      const ok = ()=>{
        const v = input ? String(input.value || '') : '';
        if(opts.minLength && v.length < opts.minLength){ if(typeof toast === 'function') toast('密码至少需要 ' + opts.minLength + ' 位'); return; }
        closeModal();
        finish(v);
      };
      const cancel = ()=>{ closeModal(); finish(null); };
      if(input){ setTimeout(()=>{ try{ input.focus(); }catch(_e){ /* ignore */ } }, 50); input.onkeydown = e=>{ if(e.key === 'Enter'){ e.preventDefault(); ok(); } }; }
      const okBtn = document.getElementById('backupPassOk'); if(okBtn) okBtn.onclick = ok;
      const cancelBtn = document.getElementById('backupPassCancel'); if(cancelBtn) cancelBtn.onclick = cancel;
    });
  }
  async function encryptBackupData(data, password){
    const text = JSON.stringify(data);
    return encryptEnvelope(text, password, { type:'menu-encrypted-backup', purpose:'full-backup' });
  }
  async function encryptShareText(text, password, purpose){
    return JSON.stringify(await encryptEnvelope(text, password, { type:'menu-encrypted-package', purpose: purpose || 'share' }));
  }
  function shareEncryptEnabled(){
    const cb = document.getElementById('sharePackEncrypt');
    return !!(cb && cb.checked);
  }
  async function encryptForShareIfEnabled(text, purpose, opts){
    if(!shareEncryptEnabled()) return { text:String(text), encrypted:false };
    opts = opts || {};
    const pass = await askPassword({ title: opts.title || '设置分享包密码', hint: opts.hint || '当前已开启分享包加密；请输入至少 8 位密码，接收方导入时需要输入相同密码。', minLength:8 });
    if(pass === null) return null;
    return { text: await encryptShareText(text, pass, purpose), encrypted:true };
  }
  window.MenuBackupCrypto = {
    MAGIC, KDF_ITERATIONS, PACKAGE_TYPES,
    encryptEnvelope, encryptBackupData, encryptShareText,
    decryptEnvelope, isEncryptedObject, isEncryptedText,
    askPassword, encryptForShareIfEnabled, shareEncryptEnabled, sha256Hex
  };
})();