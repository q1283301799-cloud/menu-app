import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 直接读取 ZIP 中央目录中的原始文件名（不经过 Python zipfile 的路径归一化），
// 用于发布前确认 APK 内不存在反斜杠资源条目、所有 assets 文件齐全、resources.arsc 未压缩。
function readRawCentralDirectory(buf) {
  const min = Math.max(0, buf.length - 22 - 65535);
  let eocd = -1;
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ZIP EOCD not found');
  let total = buf.readUInt16LE(eocd + 10);
  let cdSize = buf.readUInt32LE(eocd + 12);
  let cdOffset = buf.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new Error('ZIP64 APK is not supported by this lightweight verifier');
  }
  const entries = [];
  let pos = cdOffset;
  for (let i = 0; i < total; i++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) throw new Error(`bad central directory header at ${pos}`);
    const method = buf.readUInt16LE(pos + 10);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const uncompressedSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    entries.push({ name, method, compressedSize, uncompressedSize });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function listAssets(dir, base = dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) listAssets(full, base, out);
    else out.push('assets/' + path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

export function verifyApk(apkPath) {
  const entries = readRawCentralDirectory(fs.readFileSync(apkPath));
  const names = new Set(entries.map(e => e.name));
  const assetsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'android/app/assets');
  const expected = listAssets(assetsRoot);
  const backslash = entries.filter(e => e.name.includes('\\')).map(e => e.name);
  const missing = expected.filter(n => !names.has(n));
  const arsc = entries.find(e => e.name === 'resources.arsc');
  const jsCount = entries.filter(e => /^assets\/js\/.*\.js$/.test(e.name)).length;
  const errors = [];
  if (backslash.length) errors.push(`反斜杠条目 ${backslash.length} 个: ${backslash.slice(0, 3).join(', ')}`);
  if (missing.length) errors.push(`缺失 assets 文件 ${missing.length} 个: ${missing.slice(0, 3).join(', ')}`);
  if (!arsc) errors.push('缺少 resources.arsc');
  else if (arsc.method !== 0 || arsc.compressedSize !== arsc.uncompressedSize) errors.push('resources.arsc 被压缩存储');
  if (jsCount < 10) errors.push(`assets/js/*.js 仅 ${jsCount} 个`);
  if (errors.length) throw new Error(`${apkPath}: ${errors.join('; ')}`);
  return { apkPath, entries: entries.length, assets: expected.length, jsCount, arscStored: arsc.method === 0 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error('用法: node tests/verify-apk-raw-assets.mjs <apk> [apk...]');
    process.exit(2);
  }
  let bad = 0;
  for (const f of files) {
    try {
      const r = verifyApk(f);
      console.log(`PASS raw APK assets: ${path.basename(f)} entries=${r.entries} assets=${r.assets} js=${r.jsCount} resources.arsc=stored`);
    } catch (e) {
      bad++;
      console.error('FAIL ' + e.message);
    }
  }
  process.exit(bad ? 1 : 0);
}
