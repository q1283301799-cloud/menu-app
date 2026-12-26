#!/usr/bin/env node
// v3.167 Release Ed25519 签名/验签工具（Node 22 内置 crypto，无额外依赖）
// 用法：
//   node scripts/release_signature.mjs keygen --out-private key.pem --out-public pub.json
//   node scripts/release_signature.mjs sign --key-file key.pem --in SHA256SUMS.txt --out SHA256SUMS.txt.sig
//   node scripts/release_signature.mjs sign --key-env RELEASE_SIGNING_KEY --in SHA256SUMS.txt --out SHA256SUMS.txt.sig
//   node scripts/release_signature.mjs verify --in SHA256SUMS.txt --sig SHA256SUMS.txt.sig [--pub-key-b64 ...]
import fs from 'node:fs';
import crypto from 'node:crypto';

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : (fallback || '');
}
function readPrivateKey(file, envName) {
  let raw = file ? fs.readFileSync(file, 'utf8') : String(process.env[envName || 'RELEASE_SIGNING_KEY'] || '');
  raw = raw.trim();
  if (!raw) throw new Error('missing private key (' + (file || envName || 'RELEASE_SIGNING_KEY') + ')');
  if (!raw.includes('BEGIN PRIVATE KEY')) {
    try { raw = Buffer.from(raw, 'base64').toString('utf8').trim(); } catch (_) { /* ignore */ }
  }
  return crypto.createPrivateKey(raw);
}
function publicRawB64(publicKey) { // eslint-disable-line no-unused-vars
  const der = publicKey.export({ type: 'spki', format: 'der' });
  return der.subarray(der.length - 32).toString('base64');
}
function main() {
  const cmd = process.argv[2] || '';
  if (cmd === 'keygen') {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const privPath = arg('--out-private', 'menuapp-ed25519.pem');
    const pubPath = arg('--out-public', 'menuapp-ed25519.pub.json');
    const priv = privateKey.export({ type: 'pkcs8', format: 'pem' });
    fs.writeFileSync(privPath, priv, { mode: 0o600 });
    const der = publicKey.export({ type: 'spki', format: 'der' });
    const raw = der.subarray(der.length - 32);
    const pub = { algorithm: 'Ed25519', spki_der_base64: der.toString('base64'), raw_public_key_base64: raw.toString('base64'), raw_public_key_hex: raw.toString('hex') };
    fs.writeFileSync(pubPath, JSON.stringify(pub, null, 2) + '\n');
    console.log('Ed25519 keypair written: ' + privPath + ' / ' + pubPath + ' (raw_public_key_base64=' + pub.raw_public_key_base64 + ')');
    return;
  }
  if (cmd === 'sign') {
    const key = readPrivateKey(arg('--key-file'), arg('--key-env', 'RELEASE_SIGNING_KEY'));
    const inFile = arg('--in');
    const outFile = arg('--out', inFile + '.sig');
    if (!inFile) throw new Error('missing --in');
    const data = fs.readFileSync(inFile);
    const sig = crypto.sign(null, data, key);
    fs.writeFileSync(outFile, sig.toString('base64') + '\n');
    console.log('signed ' + inFile + ' -> ' + outFile + ' (ed25519 sha256=' + crypto.createHash('sha256').update(data).digest('hex') + ')');
    return;
  }
  if (cmd === 'verify') {
    const inFile = arg('--in');
    const sigFile = arg('--sig', inFile + '.sig');
    if (!inFile) throw new Error('missing --in');
    let pubB64 = arg('--pub-key-b64', '');
    if (!pubB64) {
      const js = fs.readFileSync(new URL('../android/app/assets/js/release-signature.js', import.meta.url), 'utf8');
      const m = js.match(/PUBLIC_KEY_B64\s*=\s*'([^']+)'/);
      if (!m) throw new Error('cannot read embedded public key');
      pubB64 = m[1];
    }
    const spki = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pubB64, 'base64')]);
    const pub = crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' });
    const sig = Buffer.from(fs.readFileSync(sigFile, 'utf8').trim(), 'base64');
    const ok = crypto.verify(null, fs.readFileSync(inFile), pub, sig);
    if (!ok) { console.error('SIGNATURE INVALID'); process.exit(1); }
    console.log('SIGNATURE VALID (Ed25519)');
    return;
  }
  console.error('usage: release_signature.mjs keygen|sign|verify ...');
  process.exit(2);
}
try { main(); } catch (e) { console.error('release_signature FAILED:', e.message || e); process.exit(1); }