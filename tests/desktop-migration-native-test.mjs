// Native Desktop data-migration ZIP roundtrip test (v3.112).
// Extracts the production migration block from desktop/main.js and runs it in a Node vm
// with minimal Electron/path stubs, then validates archives with Python's zipfile too.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
function runPython(args, options = {}) {
  const exes = process.env.PYTHON_EXE ? [process.env.PYTHON_EXE] : (process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python']);
  let last = null;
  for (const exe of exes) {
    const r = spawnSync(exe, args, { encoding: 'utf8', ...options });
    last = r;
    if (!r.error) return r;
  }
  return last;
}
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const mainSrc = fs.readFileSync(path.join(repoRoot, 'desktop/main.js'), 'utf8');
const startMarker = '/* ===================== Data migration ZIP (desktop) ===================== */';
const endMarker = '\nfunction copyFileToImages(';
const sIdx = mainSrc.indexOf(startMarker);
const eIdx = mainSrc.indexOf(endMarker, sIdx);
if (sIdx < 0 || eIdx < 0) throw new Error('desktop migration segment markers not found');
const migrationBlock = mainSrc.slice(sIdx, eIdx);
const results = [];
const check = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' | ' + String(detail).slice(0, 400)}`); };
const sha256 = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const waitEvent = (events, pred, timeoutMs = 8000) => new Promise((resolve, reject) => {
  const t0 = Date.now();
  const tick = () => {
    const found = events.find(pred);
    if (found) return resolve(found);
    if (Date.now() - t0 > timeoutMs) return reject(new Error('timeout waiting for notify event'));
    setTimeout(tick, 15);
  };
  tick();
});

const rootA = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-desktop-migA-'));
const rootB = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-desktop-migB-'));
const STATE = { root: rootA };
const events = [];
const dialogState = { savePath: '', openPath: '', cancelSave: false, cancelOpen: false };
const sandbox = {
  console, fs, path, zlib, crypto, Buffer, os, URL, TextDecoder, TextEncoder,
  APP_VERSION: '3.142.0', VERSION_CODE: 159, STATE, events, dialogState, mainWindow: {},
  setTimeout, clearTimeout, setInterval, clearInterval,
  desktopState: { folders: {}, restoreTree: '' },
  ensureDir(dir) { try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { } },
  safeName(name, fallback = 'file') {
    let n = String(name == null ? '' : name).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '').trim();
    if (!n) n = fallback;
    if (n.length > 120) { const ext = path.extname(n).slice(0, 12); n = n.slice(0, 120 - ext.length) + ext; }
    return n;
  },
  safeRelPath(rel, fallback = '') {
    const parts = String(rel == null ? '' : rel).replace(/\\/g, '/').split('/').filter(Boolean);
    if (!parts.length || parts.length > 8) return fallback;
    const cleaned = [];
    for (const part of parts) {
      if (part === '.' || part === '..') return fallback;
      if (!part || /[\\/:*?"<>|\x00-\x1f]/.test(part) || /^\.+/.test(part)) return fallback;
      cleaned.push(part);
    }
    return cleaned.join(path.sep);
  },
  isInside(base, target) {
    const b = path.resolve(base), t = path.resolve(target);
    return t === b || t.startsWith(b + path.sep);
  },
  mediaRoot: () => path.join(STATE.root, 'media'),
  memosDefaultDir: () => path.join(STATE.root, 'memos'),
  downloadsDir: () => path.join(STATE.root, 'downloads'),
  userDataDir: () => path.join(STATE.root, 'userdata'),
  notifyJs(name, args) { events.push({ name, args }); },
  dialog: {
    async showSaveDialog() {
      if (dialogState.cancelSave) return { canceled: true, filePath: '' };
      return { canceled: false, filePath: dialogState.savePath };
    },
    async showOpenDialog() {
      if (dialogState.cancelOpen) return { canceled: true, filePaths: [] };
      return { canceled: false, filePaths: [dialogState.openPath] };
    }
  }
};
const ctx = vm.createContext(sandbox);
vm.runInContext(migrationBlock, ctx, { filename: 'desktop-main-migration-block.js' });
const run = (code) => vm.runInContext(code, ctx);
const setState = (st) => { sandbox.desktopState = st; };

function writeFile(p, content) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content); return p; }
const mk = (name, data) => writeFile(path.join(rootA, name), data);
// Source files
mk('media/images/菜品 图1.jpg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(2048)]));
mk('media/videos/clip 1.mp4', crypto.randomBytes(5000));
mk('media/documents/说明.pdf', Buffer.from('%PDF-1.4\n中文PDF内容\n'));
mk('media/migrated-folders/old/keep.txt', '旧迁移文件');
mk('media/菜单数据迁移_old.zip', 'should-be-skipped');
mk('memos/默认 备忘.txt', '默认备忘录内容');
mk('custom/我的备份/备份说明.txt', '备份文件夹内容');
mk('custom/我的备份/子目录/data.bin', crypto.randomBytes(777));
mk('custom/我的备份/菜单数据迁移_20261218.zip', 'skip-archive-1');
mk('custom/我的备份/menu-migration-old.zip', 'skip-archive-2');
mk('custom/书库/章节 1.txt', '书库文本内容');

const backupObj = {
  type: 'menu-full-backup', schemaVersion: 4, appVersion: '3.115',
  dishes: [{ id: 'd1', name: '迁移菜', ingredients: [], steps: '' }],
  memos: [{ id: 'm1', title: '迁移备忘', content: '正文' }],
  books: [{ id: 'b1', name: '迁移书' }], mediaFiles: [], photoFiles: [],
  migration: { format: 'MENU_MIGRATION_ARCHIVE', formatVersion: 1 }
};
const backupJson = JSON.stringify(backupObj);

const origFolders = {
  backup: path.join(rootA, 'custom/我的备份'),
  books: path.join(rootA, 'custom/书库'),
  video: path.join(rootA, 'custom/不存在')
};
setState({ folders: origFolders, restoreTree: '' });
const destZip = path.join(rootA, 'downloads', '菜单数据迁移_20261218_120000.zip');
fs.mkdirSync(path.dirname(destZip), { recursive: true });
dialogState.savePath = destZip.replace(/\.zip$/, ''); // test auto .zip append
await run(`desktopMigrationExport(${JSON.stringify(backupJson)}, ${JSON.stringify(JSON.stringify({ appVersion: '3.142.0', fileName: '菜单数据迁移_20261218_120000.zip' }))})`);
const exportEv = await waitEvent(events, e => e.name === 'onMigrationArchiveExported');
const exportRes = JSON.parse(exportEv.args[0] || '{}');
check('desktop export succeeds and appends .zip', exportRes.ok === true && fs.existsSync(destZip) && !fs.existsSync(destZip + '.part') && exportRes.name === path.basename(destZip), JSON.stringify(exportRes));
check('desktop export counts media/memo/custom folder files', exportRes.counts && exportRes.counts.mediaFiles === 4 && exportRes.counts.memoFiles === 1 && exportRes.counts.folderFiles === 3 && exportRes.counts.totalFiles === 8 && exportRes.counts.totalBytes > 7000, JSON.stringify(exportRes.counts));

// Inspect with production reader and Python zipfile
const zipInfo = run(`(()=>{ const z = readZipCentral(${JSON.stringify(destZip)}); try { const names = z.entries.map(e=>e.name); const m = JSON.parse(readZipEntryBuffer(z, z.entries.find(e=>e.name==='manifest.json'), 32*1024*1024).toString('utf8')); const b = readZipEntryBuffer(z, z.entries.find(e=>e.name==='backup.json'), 256*1024*1024).toString('utf8'); return { names, manifest:m, backupOk: JSON.parse(b).type==='menu-full-backup' }; } finally { fs.closeSync(z.fd); } })()`);
const mf = zipInfo.manifest;
check('manifest metadata, archiveName and backup digest correct', mf && mf.magic === 'MENU_MIGRATION_ARCHIVE' && mf.formatVersion === 1 && mf.platform === 'desktop' && mf.archiveName === path.basename(destZip) && !/\.part$/.test(mf.archiveName) && mf.backupFile === 'backup.json' && mf.backup && mf.backup.sha256 === crypto.createHash('sha256').update(Buffer.from(backupJson, 'utf8')).digest('hex') && mf.files.length === 8 && zipInfo.backupOk, JSON.stringify({ archiveName: mf && mf.archiveName, files: mf && mf.files && mf.files.length }).slice(0, 400));
check('archive entries use UTF-8 Chinese names and include all file groups', zipInfo && ['backup.json', 'manifest.json', 'files/media/images/菜品 图1.jpg', 'files/media/videos/clip 1.mp4', 'files/media/documents/说明.pdf', 'files/media/migrated-folders/old/keep.txt', 'files/memos/默认 备忘.txt', 'files/folders/backup/备份说明.txt', 'files/folders/backup/子目录/data.bin', 'files/folders/books/章节 1.txt'].every(n => zipInfo.names.includes(n)) && !zipInfo.names.some(n => /menu-migration|菜单数据迁移_20261218\.zip|菜单数据迁移_old\.zip/.test(n)), JSON.stringify(zipInfo && zipInfo.names));
const customFolders = (mf.folders || []).map(f => ({ kind: f.kind, files: f.files, error: f.error }));
check('folders manifest reports counts, skipped archives and missing folder', customFolders.some(f => f.kind === 'backup' && f.files === 2 && !f.error) && customFolders.some(f => f.kind === 'books' && f.files === 1 && !f.error) && customFolders.some(f => f.kind === 'video' && f.error) && mf.skippedCount === 0, JSON.stringify({ customFolders, skipped: mf.skippedCount }));

const pyCheck = runPython(['-c', 'import sys,json,zipfile; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps({"bad":z.testzip(),"names":z.namelist()}, ensure_ascii=False))', destZip], { encoding: 'utf8' });
let pyRes = null;
try { pyRes = JSON.parse(pyCheck.stdout || '{}'); } catch (_) { }
check('independent Python zipfile validation passes', pyRes && pyRes.bad === null && pyRes.names.includes('files/folders/books/章节 1.txt') && pyRes.names.includes('manifest.json'), (pyCheck.stderr || '') + pyCheck.stdout);

// --- Phase 2: import into fresh target root (custom books exists, backup unset -> fallback) ---
STATE.root = rootB;
fs.mkdirSync(path.join(rootB, 'media/images'), { recursive: true });
fs.mkdirSync(path.join(rootB, 'memos'), { recursive: true });
const targetBooks = path.join(rootB, 'custom/目标书库');
fs.mkdirSync(targetBooks, { recursive: true });
setState({ folders: { books: targetBooks }, restoreTree: '' });
dialogState.openPath = destZip;
events.length = 0;
await run(`desktopMigrationPick()`);
const pickEv = await waitEvent(events, e => e.name === 'onMigrationArchivePicked');
const pickRes = JSON.parse(pickEv.args[0] || '{}');
const pickBackup = pickEv.args[1];
check('desktop pick stages archive and returns manifest + backupJson', pickRes.ok === true && pickRes.token && pickRes.manifest && pickRes.manifest.counts && pickRes.manifest.counts.totalFiles === 8 && pickRes.manifest.appVersion === '3.142.0' && pickBackup === backupJson, JSON.stringify({ token: pickRes.token, counts: pickRes.manifest && pickRes.manifest.counts, err: pickRes.error }).slice(0, 400));
const token = pickRes.token;
const stagedInfo = run(`(()=>{ const s=migrationSessions.get(${JSON.stringify(token)}); return s ? {dir:s.dir, zipPath:s.zipPath, totalBytes:s.totalBytes} : null; })()`);
check('pick validates archive in place without extracting temp staging', stagedInfo && stagedInfo.dir === '' && stagedInfo.zipPath === destZip && stagedInfo.totalBytes > 0 && !fs.existsSync(path.join(rootB, 'userdata/temp')), JSON.stringify(stagedInfo));

events.length = 0;
const commitRes = run(`desktopMigrationCommit(${JSON.stringify(token)})`);
check('desktop commit restores media, default memos, custom books and backup fallback', commitRes.ok === true && commitRes.restoredMedia === 4 && commitRes.restoredMemos === 1 && commitRes.restoredFolderFiles === 3 && commitRes.restoredFolders.books === 1 && commitRes.restoredFolders.backup === 2 && commitRes.fallbackFolders.includes('backup') && commitRes.errors.length === 0, JSON.stringify(commitRes).slice(0, 500));
const cmp = (relA, absB) => fs.existsSync(absB) && sha256(path.join(rootA, relA)) === sha256(absB);
check('restored file bytes match source', cmp('media/images/菜品 图1.jpg', path.join(rootB, 'media/images/菜品 图1.jpg')) && cmp('media/videos/clip 1.mp4', path.join(rootB, 'media/videos/clip 1.mp4')) && cmp('media/documents/说明.pdf', path.join(rootB, 'media/documents/说明.pdf')) && cmp('memos/默认 备忘.txt', path.join(rootB, 'memos/默认 备忘.txt')) && cmp('custom/书库/章节 1.txt', path.join(targetBooks, '章节 1.txt')) && cmp('custom/我的备份/子目录/data.bin', path.join(rootB, 'media/migrated-folders/backup/子目录/data.bin')), 'some restored file mismatch');
check('commit cleans migration session and leaks no temp files', run(`migrationSessions.has(${JSON.stringify(token)})`) === false && !fs.existsSync(path.join(rootB, 'userdata/temp')));
check('commit on expired token reports error', (() => { const r = run(`desktopMigrationCommit('deadbeefdeadbeefdeadbeef')`); return r && r.ok === false && /失效/.test(r.error || ''); })());

// Cancel picker
dialogState.cancelOpen = true; events.length = 0;
await run(`desktopMigrationPick()`);
const cancelPickEv = await waitEvent(events, e => e.name === 'onMigrationArchivePicked');
check('cancel picker notifies JS with cancelled result', JSON.parse(cancelPickEv.args[0]).cancelled === true, cancelPickEv.args[0]);
dialogState.cancelOpen = false;

// Cancel staged session cleans temp dir
events.length = 0; dialogState.openPath = destZip;
await run(`desktopMigrationPick()`);
const pick2 = JSON.parse((await waitEvent(events, e => e.name === 'onMigrationArchivePicked')).args[0]);
const dir2 = run(`(()=>{ const s=migrationSessions.get(${JSON.stringify(pick2.token)}); return s ? s.dir : null; })()`);
run(`desktopMigrationCancel(${JSON.stringify(pick2.token)})`);
check('cancel staged import clears session without temp directory', dir2 === '' && run(`migrationSessions.has(${JSON.stringify(pick2.token)})`) === false);

// --- Phase 3: invalid/corrupted archives ---
const tmpBad = path.join(rootB, 'bad.zip');
fs.writeFileSync(tmpBad, 'not a zip');
try { await run(`stageDesktopMigrationArchive(${JSON.stringify(tmpBad)})`); check('invalid zip rejected', false, 'no throw'); } catch (e) { check('invalid zip rejected', /有效的 ZIP|ZIP/i.test(e.message), e.message); }

// Tamper one byte in a data entry -> CRC / SHA failure
const tampered = path.join(rootB, 'tampered.zip');
fs.copyFileSync(destZip, tampered);
const tamperPos = run(`(()=>{ const z=readZipCentral(${JSON.stringify(tampered)}); try{ const e=z.entries.find(x=>x.name==='files/memos/默认 备忘.txt'); const lh=Buffer.alloc(30); fs.readSync(z.fd, lh, 0, 30, e.localOffset); return e.localOffset + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28) + 5; } finally { fs.closeSync(z.fd); } })()`);
const fdT = fs.openSync(tampered, 'r+'); const b1 = Buffer.alloc(1); fs.readSync(fdT, b1, 0, 1, tamperPos); b1[0] ^= 0xff; fs.writeSync(fdT, b1, 0, 1, tamperPos); fs.closeSync(fdT);
let tamperErr = '';
try { await run(`stageDesktopMigrationArchive(${JSON.stringify(tampered)})`); } catch (e) { tamperErr = e.message || String(e); }
check('tampered archive entry rejected by CRC/SHA checks', /CRC|SHA-256|解压|校验/.test(tamperErr), tamperErr);

// Build malicious archives with Python: (a) missing backup, (b) magic wrong, (c) unsafe path + listed entry
const pyBuild = (script, args) => runPython(['-c', script, ...args], { encoding: 'utf8' });
const badNoBackup = path.join(rootB, 'nobackup.zip');
pyBuild('import sys,zipfile,json; z=zipfile.ZipFile(sys.argv[1],"w"); z.writestr("manifest.json", json.dumps({"magic":"MENU_MIGRATION_ARCHIVE","formatVersion":1,"files":[]})); z.close()', [badNoBackup]);
let e1 = ''; try { await run(`stageDesktopMigrationArchive(${JSON.stringify(badNoBackup)})`); } catch (e) { e1 = e.message; }
check('archive missing backup.json rejected', /缺少 manifest\.json \/ backup\.json/.test(e1), e1);

const badMagic = path.join(rootB, 'badmagic.zip');
pyBuild('import sys,zipfile,json; z=zipfile.ZipFile(sys.argv[1],"w"); z.writestr("manifest.json", json.dumps({"magic":"OTHER","formatVersion":1,"files":[]})); z.writestr("backup.json", json.dumps({"type":"menu-full-backup","dishes":[]})); z.close()', [badMagic]);
let e2 = ''; try { await run(`stageDesktopMigrationArchive(${JSON.stringify(badMagic)})`); } catch (e) { e2 = e.message; }
check('archive with wrong magic rejected', /格式版本不受支持/.test(e2), e2);

const badPath = path.join(rootB, 'badpath.zip');
pyBuild('import sys,zipfile,json,hashlib; d=b"evil"; name="files/media/../evil.txt"; z=zipfile.ZipFile(sys.argv[1],"w"); z.writestr("manifest.json", json.dumps({"magic":"MENU_MIGRATION_ARCHIVE","formatVersion":1,"files":[{"path":name,"size":len(d),"sha256":hashlib.sha256(d).hexdigest()}]})); z.writestr("backup.json", json.dumps({"type":"menu-full-backup","dishes":[]})); z.writestr(name, d); z.close()', [badPath]);
let e3 = ''; try { await run(`stageDesktopMigrationArchive(${JSON.stringify(badPath)})`); } catch (e) { e3 = e.message; }
check('path traversal entry rejected', /不安全或未知路径/.test(e3), e3);

// Reject archive containing unlisted file
const unlisted = path.join(rootB, 'unlisted.zip');
pyBuild('import sys,zipfile,json; z=zipfile.ZipFile(sys.argv[1],"w"); z.writestr("manifest.json", json.dumps({"magic":"MENU_MIGRATION_ARCHIVE","formatVersion":1,"files":[]})); z.writestr("backup.json", json.dumps({"type":"menu-full-backup","dishes":[]})); z.writestr("files/media/extra.txt", b"x"); z.close()', [unlisted]);
let e4 = ''; try { await run(`stageDesktopMigrationArchive(${JSON.stringify(unlisted)})`); } catch (e) { e4 = e.message; }
check('unlisted file inside archive rejected', /清单外文件/.test(e4), e4);

// Static check: handleAsync commit sends callback; JS waits for callback
check('desktop handleAsync commit-migration-archive notifies JS callback', /case 'commit-migration-archive':\s*\{\s*const result = desktopMigrationCommit\(String\(args\[0\] \|\| ''\)\);\s*notifyJs\('onMigrationArchiveCommitted',\s*\[JSON\.stringify\(result\)\]\);\s*return true;\s*\}/.test(mainSrc));

// --- Phase 4: real Java ZipInputStream / ZipOutputStream cross-compatibility ---
const javaBin = fs.existsSync(path.join(repoRoot, 'android/tools/jdk_tmp/jdk-17.0.2/bin/java.exe'))
  ? path.join(repoRoot, 'android/tools/jdk_tmp/jdk-17.0.2/bin/java.exe') : 'java';
const javaTool = path.join(repoRoot, 'tests/java/MigrationZipTool.java');
const runJava = (args) => spawnSync(javaBin, [javaTool, ...args], { encoding: 'utf8' });

// 4a. Java ZipInputStream (Android import API) reads desktop-exported ZIP with data descriptors + Chinese names.
const javaRead = runJava(['read', destZip]);
const javaLines = String(javaRead.stdout || '').trim().split(/\r?\n/).filter(Boolean);
const javaMap = new Map();
let javaCount = -1;
for (const line of javaLines) {
  const parts = line.split('\t');
  if (parts[0] === '__COUNT__') { javaCount = Number(parts[1]); continue; }
  javaMap.set(parts[0], { size: Number(parts[1]), sha256: parts[2] });
}
let allHashesMatch = true;
for (const f of (mf.files || [])) {
  const j = javaMap.get(f.path);
  if (!j || j.size !== f.size || j.sha256 !== f.sha256) { allHashesMatch = false; break; }
}
const jBackup = javaMap.get('backup.json');
const jManifest = javaMap.get('manifest.json');
check('Java ZipInputStream (Android API) reads desktop ZIP entries, UTF-8 names and hashes', javaRead.status === 0 && javaCount === zipInfo.names.length && javaMap.size === zipInfo.names.length && allHashesMatch && jBackup && jBackup.sha256 === mf.backup.sha256 && jManifest && javaMap.has('files/folders/books/章节 1.txt') && javaMap.has('files/memos/默认 备忘.txt'), JSON.stringify({ status: javaRead.status, count: javaCount, expected: zipInfo.names.length, stderr: String(javaRead.stderr || '').slice(0, 300) }).slice(0, 500));

// Save a sample for inspection/artifacts
const artDir = path.join(__dirname, 'sim-device/artifacts');
fs.mkdirSync(artDir, { recursive: true });
try { fs.copyFileSync(destZip, path.join(artDir, 'desktop-migration-sample.zip')); } catch (_) { }

// 4b. Java ZipOutputStream (Android export API) creates an archive that desktop production code stages and commits.
const rootC = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-desktop-migC-'));
const stageDir = path.join(rootB, 'androidStage');
const payloadMedia = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), crypto.randomBytes(1234)]);
const payloadMemo = Buffer.from('手机默认备忘内容', 'utf8');
const payloadBook = Buffer.from('安卓书库里的章节文本', 'utf8');
writeFile(path.join(stageDir, 'files/media/images/安卓 图.jpg'), payloadMedia);
writeFile(path.join(stageDir, 'files/memos/手机 备忘.txt'), payloadMemo);
writeFile(path.join(stageDir, 'files/folders/books/目录 一/安卓书.txt'), payloadBook);
const androidBackup = JSON.stringify({ type: 'menu-full-backup', schemaVersion: 4, dishes: [{ id: 'android-dish', name: '安卓迁移菜', ingredients: [], steps: '' }], memos: [], books: [], mediaFiles: [], photoFiles: [], appCfg: { nickname: '手机用户' }, migration: { format: 'MENU_MIGRATION_ARCHIVE', formatVersion: 1 } });
writeFile(path.join(stageDir, 'backup.json'), androidBackup);
const hashes = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const androidManifest = {
  magic: 'MENU_MIGRATION_ARCHIVE', formatVersion: 1, app: 'MenuApp', appVersion: '3.135', versionCode: '152', platform: 'android',
  exportedAt: new Date().toISOString(), archiveName: '菜单数据迁移_android.zip', backupFile: 'backup.json',
  counts: { mediaFiles: 1, memoFiles: 1, folderFiles: 1, totalFiles: 3, totalBytes: payloadMedia.length + payloadMemo.length + payloadBook.length },
  folders: [{ kind: 'books', name: '安卓书库', files: 1, bytes: payloadBook.length, truncated: false, error: '' }],
  skippedCount: 0, skipped: [], files: [
    { path: 'files/media/images/安卓 图.jpg', size: payloadMedia.length, sha256: hashes(payloadMedia) },
    { path: 'files/folders/books/目录 一/安卓书.txt', size: payloadBook.length, sha256: hashes(payloadBook) },
    { path: 'files/memos/手机 备忘.txt', size: payloadMemo.length, sha256: hashes(payloadMemo) }
  ]
};
writeFile(path.join(stageDir, 'manifest.json'), JSON.stringify(androidManifest));
const androidZip = path.join(rootB, 'android-sim.zip');
const javaWrite = runJava(['write', androidZip, stageDir]);
const javaWrote = /__WROTE__\t(\d+)\t(\d+)/.exec(String(javaWrite.stdout || ''));
const pyAndroid = runPython(['-c', 'import sys,json,zipfile; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps({"bad":z.testzip(),"count":len(z.namelist())}, ensure_ascii=False))', androidZip], { encoding: 'utf8' });
let pyAndroidRes = null; try { pyAndroidRes = JSON.parse(pyAndroid.stdout || '{}'); } catch (_) { }
check('Java ZipOutputStream (Android API) writes valid ZIP readable by Python', javaWrite.status === 0 && javaWrote && Number(javaWrote[1]) === 5 && pyAndroidRes && pyAndroidRes.bad === null && pyAndroidRes.count === 5, String(javaWrite.stderr || '').slice(0, 300) + ' | ' + String(javaWrite.stdout || ''));

STATE.root = rootC;
fs.mkdirSync(path.join(rootC, 'media/images'), { recursive: true });
fs.mkdirSync(path.join(rootC, 'memos'), { recursive: true });
const targetBooksC = path.join(rootC, 'custom/安卓书库');
fs.mkdirSync(targetBooksC, { recursive: true });
setState({ folders: { books: targetBooksC }, restoreTree: '' });
let stagedAndroid = null, stageAndroidErr = '';
try { stagedAndroid = await run(`stageDesktopMigrationArchive(${JSON.stringify(androidZip)})`); } catch (e) { stageAndroidErr = e.message || String(e); }
check('desktop stages Android-API-created archive and reads backup.json', stagedAndroid && stagedAndroid.token && stagedAndroid.backupJson === androidBackup && stagedAndroid.summary && stagedAndroid.summary.platform === 'android' && stagedAndroid.summary.counts.totalFiles === 3, stageAndroidErr || JSON.stringify(stagedAndroid && { token: stagedAndroid.token, summary: stagedAndroid.summary }).slice(0, 400));
let commitAndroid = null;
if (stagedAndroid && stagedAndroid.token) commitAndroid = run(`desktopMigrationCommit(${JSON.stringify(stagedAndroid.token)})`);
const bytesEq = (p, buf) => fs.existsSync(p) && Buffer.compare(fs.readFileSync(p), buf) === 0;
check('desktop commits Android-created archive into media, memos and custom folder', commitAndroid && commitAndroid.ok === true && commitAndroid.restoredMedia === 1 && commitAndroid.restoredMemos === 1 && commitAndroid.restoredFolderFiles === 1 && commitAndroid.restoredFolders.books === 1 && commitAndroid.errors.length === 0 && commitAndroid.fallbackFolders.length === 0 && bytesEq(path.join(rootC, 'media/images/安卓 图.jpg'), payloadMedia) && bytesEq(path.join(rootC, 'memos/手机 备忘.txt'), payloadMemo) && bytesEq(path.join(targetBooksC, '目录 一/安卓书.txt'), payloadBook), JSON.stringify(commitAndroid || {}).slice(0, 500));


// --- Phase 5: ZIP64 compatibility (v3.125) ---
const z64hdr = run(`(()=>{ const nb=Buffer.from('files/big.bin','utf8'); const h=zipCentralHeader(nb,0x0808,0,0,ZIP64_LIMIT, ZIP64_LIMIT, 0, 0, ZIP64_LIMIT); const l=zipLocalHeader(nb,0x0808,0,0,ZIP64_LIMIT,ZIP64_LIMIT,0,0,true); const ex=46+nb.length; return { elen:h.readUInt16LE(30), total:h.length, extraId:h.readUInt16LE(ex), extraSize:h.readUInt16LE(ex+2), usize64:Number(h.readBigUInt64LE(ex+4)), csize64:Number(h.readBigUInt64LE(ex+12)), loff64:Number(h.readBigUInt64LE(ex+20)), lextra:l.readUInt16LE(28), ltotal:l.length, nbytes:nb.length }; })()`);
check('ZIP64 central/local headers encode extra length and 64-bit sizes', z64hdr && z64hdr.elen === 28 && z64hdr.extraId === 0x0001 && z64hdr.extraSize === 24 && z64hdr.usize64 === 0xFFFFFFFF && z64hdr.csize64 === 0xFFFFFFFF && z64hdr.loff64 === 0xFFFFFFFF && z64hdr.total === 46 + z64hdr.nbytes + 28 && z64hdr.lextra === 20 && z64hdr.ltotal === 30 + z64hdr.nbytes + 20, JSON.stringify(z64hdr));

// 5a. Python force_zip64 生成的小迁移包（ZIP64 本地头/扩展字段）可被桌面端读取并恢复
const rootD = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-desktop-migD-'));
STATE.root = rootD;
fs.mkdirSync(path.join(rootD, 'media/images'), { recursive: true });
fs.mkdirSync(path.join(rootD, 'memos'), { recursive: true });
setState({ folders: {}, restoreTree: '' });
const zip64Small = path.join(rootD, 'py-zip64.zip');
const zip64Payload = Buffer.from('ZIP64 本地头测试内容');
const zip64Script = 'import sys,zipfile,json,hashlib\n' +
  'p=sys.argv[1]; data=' + JSON.stringify(zip64Payload.toString('utf8')) + '.encode("utf-8")\n' +
  'backup={"type":"menu-full-backup","schemaVersion":4,"appVersion":"3.125","dishes":[],"memos":[],"books":[],"mediaFiles":[],"photoFiles":[],"migration":{"format":"MENU_MIGRATION_ARCHIVE","formatVersion":1}}\n' +
  'h=hashlib.sha256(data).hexdigest()\n' +
  'manifest={"magic":"MENU_MIGRATION_ARCHIVE","formatVersion":1,"app":"MenuApp","appVersion":"3.125","versionCode":"142","platform":"desktop","exportedAt":"2026-12-19T00:00:00.000Z","archiveName":"py-zip64.zip","backupFile":"backup.json","counts":{"mediaFiles":1,"memoFiles":0,"folderFiles":0,"totalFiles":1,"totalBytes":len(data)},"folders":[],"skippedCount":0,"skipped":[],"files":[{"path":"files/media/zip64.txt","size":len(data),"sha256":h}]}\n' +
  'z=zipfile.ZipFile(p,"w",zipfile.ZIP_DEFLATED)\n' +
  'with z.open("backup.json","w",force_zip64=True) as f: f.write(json.dumps(backup,ensure_ascii=False).encode("utf-8"))\n' +
  'with z.open("files/media/zip64.txt","w",force_zip64=True) as f: f.write(data)\n' +
  'with z.open("manifest.json","w",force_zip64=True) as f: f.write(json.dumps(manifest,ensure_ascii=False).encode("utf-8"))\n' +
  'z.close()\n';
const py64 = pyBuild(zip64Script, [zip64Small]);
check('Python force_zip64 archive created', py64.status === 0 && fs.existsSync(zip64Small), (py64.stderr || '') + (py64.stdout || ''));
let staged64 = null, err64 = '';
try { staged64 = await run(`stageDesktopMigrationArchive(${JSON.stringify(zip64Small)})`); } catch (e) { err64 = e.message || String(e); }
check('desktop stages Python force_zip64 archive', staged64 && staged64.token && staged64.summary && staged64.summary.counts && staged64.summary.counts.totalFiles === 1, err64 || JSON.stringify(staged64 && { token: !!staged64.token, summary: staged64.summary }).slice(0, 300));
let commit64 = null;
if (staged64 && staged64.token) commit64 = run(`desktopMigrationCommit(${JSON.stringify(staged64.token)})`);
const restored64 = path.join(rootD, 'media', 'zip64.txt');
check('desktop restores file from ZIP64 local-header archive', commit64 && commit64.ok === true && commit64.restoredMedia === 1 && fs.existsSync(restored64) && Buffer.compare(fs.readFileSync(restored64), zip64Payload) === 0, JSON.stringify(commit64 || {}));

// 5b. Java MigrationZip 写入经典/强制 ZIP64 包，内部校验 + Python zipfile 双重验证
const javacBin = fs.existsSync(path.join(repoRoot, 'android/tools/jdk_tmp/jdk-17.0.2/bin/javac'))
  ? path.join(repoRoot, 'android/tools/jdk_tmp/jdk-17.0.2/bin/javac') : 'javac';
const mzRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-migrationzip-test-'));
const mzClasses = path.join(mzRoot, 'classes');
const mzOut = path.join(mzRoot, 'out');
fs.mkdirSync(mzClasses, { recursive: true });
fs.mkdirSync(mzOut, { recursive: true });
const jc = spawnSync(javacBin, ['-encoding', 'UTF-8', '--release', '11', '-d', mzClasses,
  path.join(repoRoot, 'android/app/src/com/dsh/menu/MigrationZip.java'),
  path.join(repoRoot, 'tests/java/MigrationZipRoundtrip.java')], { encoding: 'utf8' });
check('MigrationZip Java sources compile on JDK', jc.status === 0, (jc.stderr || jc.stdout || '').slice(0, 400));
const javaBin2 = fs.existsSync(path.join(repoRoot, 'android/tools/jdk_tmp/jdk-17.0.2/bin/java'))
  ? path.join(repoRoot, 'android/tools/jdk_tmp/jdk-17.0.2/bin/java') : 'java';
const jr = spawnSync(javaBin2, ['-cp', mzClasses, 'com.dsh.menu.MigrationZipRoundtrip', mzOut], { encoding: 'utf8' });
const jSummary = /__SUMMARY__\t(\d+)\t(\d+)/.exec(String(jr.stdout || ''));
check('MigrationZip Java roundtrip (classic + forced ZIP64 + corruption) all pass', jr.status === 0 && jSummary && Number(jSummary[1]) >= 11 && Number(jSummary[2]) === 0 && /PASS zip64 extract big entry matches bytes/.test(jr.stdout || ''), (jr.stderr || jr.stdout || '').slice(0, 500));
const pyMz = runPython(['-c', 'import sys,json,zipfile; r={};\nfor p in sys.argv[1:]:\n z=zipfile.ZipFile(p); r[p]={"bad":z.testzip(),"count":len(z.namelist()),"names":z.namelist()}\nprint(json.dumps(r,ensure_ascii=False))', path.join(mzOut, 'classic.zip'), path.join(mzOut, 'zip64.zip')], { encoding: 'utf8' });
let pyMzRes = null; try { pyMzRes = JSON.parse(pyMz.stdout || '{}'); } catch (_) { }
check('Python zipfile validates Java classic + ZIP64 archives', pyMzRes && pyMzRes[path.join(mzOut, 'classic.zip')] && pyMzRes[path.join(mzOut, 'zip64.zip')] && pyMzRes[path.join(mzOut, 'classic.zip')].bad === null && pyMzRes[path.join(mzOut, 'zip64.zip')].bad === null && pyMzRes[path.join(mzOut, 'zip64.zip')].count === 4, (pyMz.stderr || pyMz.stdout || '').slice(0, 400));
try { fs.rmSync(mzRoot, { recursive: true, force: true }); } catch (_) { }
try { fs.rmSync(rootD, { recursive: true, force: true }); } catch (_) { }

try { fs.rmSync(rootC, { recursive: true, force: true }); } catch (_) { }
try { fs.rmSync(rootA, { recursive: true, force: true }); } catch (_) { }
try { fs.rmSync(rootB, { recursive: true, force: true }); } catch (_) { }
const report = { startedAt: new Date().toISOString(), results };
fs.mkdirSync(path.join(__dirname, 'sim-device/artifacts'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'sim-device/artifacts/desktop-migration-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass).map(r => r.name) }, null, 2));
process.exitCode = results.some(r => !r.pass) ? 1 : 0;