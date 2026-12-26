'use strict';
/* v3.167 发布更新防篡改：Ed25519 验签（SHA256SUMS + .sig）。
   优先使用 WebCrypto Ed25519；旧版 WebView 不支持时回退到本地 vendor/tweetnacl.min.js。
   公钥固定在客户端内，攻击者即使篡改 GitHub Release 资产与 SHA256SUMS 也无法伪造签名。 */
(function(){
  'use strict';
  const PUBLIC_KEY_B64 = '8zgyHslRP/OMzs8YuVsoHO8O1sUGItzbOYqGIUQ+yiQ=';
  const SPKI_DER_B64 = 'MCowBQYDK2VwAyEA8zgyHslRP/OMzs8YuVsoHO8O1sUGItzbOYqGIUQ+yiQ=';
  function b64ToBytes(b64){
    const bin = atob(String(b64 || '').replace(/\s+/g, ''));
    const out = new Uint8Array(bin.length);
    for(let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesToUtf8(bytes){ return new TextDecoder().decode(bytes); }
  async function verifyWithWebCrypto(sig, msg){
    try{
      const subtle = window.crypto && window.crypto.subtle;
      if(!subtle || typeof subtle.importKey !== 'function') return null;
      const key = await subtle.importKey('spki', b64ToBytes(SPKI_DER_B64), { name:'Ed25519' }, false, ['verify']);
      return await subtle.verify({ name:'Ed25519' }, key, sig, msg);
    }catch(_e){ return null; }
  }
  function verifyWithNacl(sig, msg){
    try{
      const nacl = window.nacl;
      if(!nacl || !nacl.sign || !nacl.sign.detached || typeof nacl.sign.detached.verify !== 'function') return false;
      if(sig.length !== 64 || msg.length === 0) return false;
      return !!nacl.sign.detached.verify(msg, sig, b64ToBytes(PUBLIC_KEY_B64));
    }catch(_e){ return false; }
  }
  async function verifyDetached(sigBase64, text){
    try{
      const sig = b64ToBytes(sigBase64);
      if(sig.length !== 64) return false;
      const msg = new TextEncoder().encode(String(text == null ? '' : text));
      const wc = await verifyWithWebCrypto(sig, msg);
      if(wc !== null) return !!wc;
      return verifyWithNacl(sig, msg);
    }catch(_e){ return false; }
  }
  function parseSums(text){
    const map = Object.create(null);
    String(text || '').split(/\r?\n/).forEach(line=>{
      const m = line.match(/^\s*([0-9a-fA-F]{64})\s+\*?(.+?)\s*$/);
      if(m) map[m[2]] = m[1].toLowerCase();
    });
    return map;
  }
  function hashForAsset(sumsText, assetName){
    const name = String(assetName || '');
    const map = parseSums(sumsText);
    if(map[name]) return map[name];
    const lower = name.toLowerCase();
    const keys = Object.keys(map);
    for(const key of keys){
      const base = key.split(/[\\/]/).pop().toLowerCase();
      if(base === lower) return map[key];
    }
    return '';
  }
  async function fetchSignedSums(assets, fetchText){
    const list = Array.isArray(assets) ? assets : [];
    const sums = list.find(a=>/SHA256SUMS.*\.txt$/i.test(String(a && a.name || '')));
    const sig = list.find(a=>/SHA256SUMS.*\.txt\.sig$/i.test(String(a && a.name || ''))) || list.find(a=>/SHA256SUMS.*\.sig$/i.test(String(a && a.name || '')));
    if(!sums || !sums.browser_download_url) throw new Error('发布资产缺少 SHA256SUMS.txt，已拒绝更新');
    if(!sig || !sig.browser_download_url) throw new Error('发布资产缺少 Ed25519 签名文件（.sig），已拒绝更新');
    const [text, sigText] = await Promise.all([fetchText(sums.browser_download_url), fetchText(sig.browser_download_url)]);
    const ok = await verifyDetached(String(sigText || ''), String(text || ''));
    if(!ok) throw new Error('SHA256SUMS Ed25519 签名校验失败，发布资产可能被篡改，已拒绝更新');
    const map = parseSums(text);
    return { text:String(text || ''), sigText:String(sigText || ''), map, filename:String(sums.name || 'SHA256SUMS.txt'), signatureFile:String(sig.name || '') };
  }
  window.ReleaseSignature = {
    algorithm: 'Ed25519',
    publicKeyBase64: PUBLIC_KEY_B64,
    verifyDetached: verifyDetached,
    parseSums: parseSums,
    hashForAsset: hashForAsset,
    fetchSignedSums: fetchSignedSums,
    _bytesToUtf8: bytesToUtf8
  };
})();