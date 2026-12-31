import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'android/app/assets/js/backup-crypto.js'), 'utf8');
const sandbox = { window: {}, crypto: webcrypto, TextEncoder, TextDecoder, Uint8Array, btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary'), console };
vm.createContext(sandbox); vm.runInContext(src, sandbox);
const C = sandbox.window.MenuBackupCrypto;
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.error('FAIL ' + n); } };
let seed = 99173;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const chars = Array.from('abcXYZ0123中文菜谱🍜\n\t"{}[]');
for (let i = 0; i < 8; i++) {
  let text = '';
  const len = Math.floor(rnd() * 120);
  for (let j = 0; j < len; j++) text += chars[Math.floor(rnd() * chars.length)];
  const password = 'pw-' + i + '-strong';
  const env = await C.encryptEnvelope(text, password, { purpose: 'backup' });
  ok('envelope marked encrypted', C.isEncryptedObject(env) && C.isEncryptedText(JSON.stringify(env)));
  ok('roundtrip preserves plaintext', await C.decryptEnvelope(env, password) === text);
  ok('ciphertext differs from plaintext', !String(env.data).includes(text) || text === '');
  let wrong = false; try { await C.decryptEnvelope(env, 'wrong-password'); } catch (e) { wrong = /密码错误|损坏/.test(e.message); }
  ok('wrong password rejected', wrong);
  const tampered = JSON.parse(JSON.stringify(env));
  const buf = Buffer.from(tampered.data, 'base64'); buf[Math.floor(rnd() * Math.min(8, buf.length))] ^= 1; tampered.data = buf.toString('base64');
  let tamperRejected = false; try { await C.decryptEnvelope(tampered, password); } catch (e) { tamperRejected = true; }
  ok('tampered ciphertext rejected', tamperRejected);
  const badSha = JSON.parse(JSON.stringify(env)); badSha.plainSha256 = '0'.repeat(64);
  let shaRejected = false; try { await C.decryptEnvelope(badSha, password); } catch (e) { shaRejected = /完整性/.test(e.message); }
  ok('plain hash mismatch rejected', shaRejected);
}
let shortRejected = false; try { C.validatePassword('1234567'); } catch (e) { shortRejected = true; }
ok('password shorter than 8 rejected', shortRejected);
let notEncrypted = false; try { await C.decryptEnvelope({ type: 'x' }, 'password123'); } catch (e) { notEncrypted = true; }
ok('non-envelope rejected', notEncrypted);
console.log(`property-backup-crypto: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
