// v3.163 桌面端统一 menu-app 资源目录、旧目录迁移、manifest、文件浏览器与 ZIP 导出单测。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const createMediaModule = require('../desktop/media.js');
const results = [];
const add = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail).slice(0, 300) }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass ? '' : ' | ' + detail)); };
const put = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };

function makeModule(userData) {
  const atomicWriteFileSync = (fp, data, enc) => {
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    const tmp = fp + '.tmp';
    fs.writeFileSync(tmp, data, enc || 'utf8');
    fs.renameSync(tmp, fp);
  };
  const ctx = {
    app: { isPackaged: false, getPath: () => userData, getLocale: () => 'zh-CN' },
    fs, path, os, http, crypto, nativeImage: { createFromPath: () => null }, shell: {}, screen: {},
    atomicWriteFileSync, APP_VERSION: '3.163', VERSION_CODE: 180, localOrigin: 'http://127.0.0.1:19999',
    desktopState: { folders: { image: path.join(userData, 'external-image') } }
  };
  return createMediaModule(ctx);
}

const rootA = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-unified-3163a-'));
const userData = path.join(rootA, 'userdata');
put(path.join(userData, 'media', 'images', 'old.jpg'), 'legacy-image');
put(path.join(userData, 'media', 'videos', 'old.mp4'), 'legacy-video');
put(path.join(userData, 'media', '.thumbs', 'thumb1.jpg'), 'thumb');
put(path.join(userData, 'media', 'stray.png'), 'stray-image');
put(path.join(userData, 'memos', 'm1.txt'), 'legacy-memo');
put(path.join(userData, 'media', 'memos', 'm0.txt'), 'legacy-memo-2');
const media = makeModule(userData);
media.ensureDirs();
const rootDir = path.join(userData, 'menu-app');
add('desktop root unified to userData/menu-app', media.mediaRoot() === rootDir && media.imagesDir() === path.join(rootDir, 'images') && media.memosDefaultDir() === path.join(rootDir, 'memos') && media.downloadsDir() === path.join(rootDir, 'downloads'), media.mediaRoot());
const dirs = ['images/recipes', 'images/diary', 'images/wall', 'images/drafts', 'images/trash', 'images/thumbs', 'videos/recipes', 'videos/diary', 'videos/wall', 'videos/drafts', 'videos/trash', 'backups/auto', 'backups/manual', 'trash'];
add('second-level category dirs created', dirs.every(d => fs.existsSync(path.join(rootDir, d))));
const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.json'), 'utf8'));
add('manifest schemaVersion 2 / categories / subfolders / migration audit', manifest.schemaVersion === 2 && manifest.root === 'menu-app' && manifest.categories.includes('trash') && manifest.subfolders.includes('images/wall') && manifest.migration.moved >= 5 && manifest.migration.attempted === true, JSON.stringify(manifest));
add('legacy media files migrated into unified root', fs.existsSync(path.join(rootDir, 'images', 'old.jpg')) && fs.existsSync(path.join(rootDir, 'images', 'stray.png')) && fs.existsSync(path.join(rootDir, 'videos', 'old.mp4')) && fs.existsSync(path.join(rootDir, 'images', 'thumbs', 'thumb1.jpg')), 'missing migrated files');
add('legacy memos migrated to menu-app/memos', fs.existsSync(path.join(rootDir, 'memos', 'm1.txt')) && fs.existsSync(path.join(rootDir, 'memos', 'm0.txt')));
add('legacy empty dirs cleaned', !fs.existsSync(path.join(userData, 'media')) && !fs.existsSync(path.join(userData, 'memos')));
const locs = media.storageLocationsInfo();
add('storage locations all inside menu-app (custom folder no longer bypasses root)', locs.rootDir === rootDir && locs.locations.filter(l => l.kind === 'folder').every(l => l.path === rootDir || l.path.startsWith(rootDir + path.sep)), JSON.stringify(locs.locations.map(l => l.path)));
add('desktopFolderFor ignores custom override after unification', media.desktopFolderFor('images') === path.join(rootDir, 'images') && media.desktopFolderFor('trash') === path.join(rootDir, 'trash'));

// conflict migration: keep larger existing dest, leave src, manifest status partial
const rootB = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-unified-3163b-'));
const udB = path.join(rootB, 'userdata');
put(path.join(udB, 'menu-app', 'images', 'same.jpg'), 'existing-longer-content');
put(path.join(udB, 'media', 'images', 'same.jpg'), 'old');
const mediaB = makeModule(udB);
mediaB.ensureDirs();
const manifestB = JSON.parse(fs.readFileSync(path.join(udB, 'menu-app', 'manifest.json'), 'utf8'));
add('migration conflict keeps existing larger file and records partial status', fs.readFileSync(path.join(udB, 'menu-app', 'images', 'same.jpg'), 'utf8') === 'existing-longer-content' && manifestB.migration.conflicts === 1 && manifestB.migration.status === 'partial', JSON.stringify(manifestB.migration));

// file browser behavior
put(path.join(rootDir, 'images', 'wall', 'p1.jpg'), 'photo-1');
let browse = JSON.parse(media.browseAppFolder('images', 'wall'));
add('browseAppFolder returns path, breadcrumbs, media URL', browse.ok === true && browse.rel === 'wall' && browse.files.length === 1 && browse.files[0].kind === 'image' && browse.files[0].url === 'http://127.0.0.1:19999/media/images/wall/p1.jpg' && Array.isArray(browse.breadcrumbs) && browse.breadcrumbs.length === 2, JSON.stringify(browse));
let trav = JSON.parse(media.browseAppFolder('images', '../../etc'));
add('browseAppFolder rejects traversal', trav.ok === false, JSON.stringify(trav));
let badRename = JSON.parse(media.renameAppEntry('images', 'wall/p1.jpg', '../x.jpg'));
add('rename rejects illegal filename', badRename.ok === false);
let ren = JSON.parse(media.renameAppEntry('images', 'wall/p1.jpg', 'p2.jpg'));
add('rename works and returns new URL', ren.ok === true && ren.rel === 'wall/p2.jpg' && /\/media\/images\/wall\/p2\.jpg$/.test(ren.url || ''), JSON.stringify(ren));
let mov = JSON.parse(media.moveAppEntry('images', 'wall/p2.jpg', 'drafts'));
add('move works to nested drafts folder', mov.ok === true && mov.rel === 'drafts/p2.jpg' && fs.existsSync(path.join(rootDir, 'images', 'drafts', 'p2.jpg')), JSON.stringify(mov));
let del = JSON.parse(media.deleteAppEntry('images', 'drafts/p2.jpg'));
add('delete moves file into trash/<kind>', del.ok === true && del.trashRel.startsWith('trash/images/') && fs.existsSync(del.trashPath), JSON.stringify(del));
const list = JSON.parse(media.listMediaFiles());
add('listMediaFiles walks nested images and returns usable URL', list.files.some(f => f.url === 'http://127.0.0.1:19999/media/images/old.jpg') && list.files.some(f => f.url.includes('/media/videos/old.mp4')));
put(path.join(rootDir, 'images', 'wall', 'zip-test.jpg'), 'zip-payload');
const exp = JSON.parse(media.exportAppFolderZip('images'));
let zipOk = false;
try {
  const out = execFileSync('python3', ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); print("\\n".join(z.namelist())); z.testzip()', exp.path], { encoding: 'utf8' });
  zipOk = /wall\/zip-test\.jpg/.test(out);
} catch (_) { }
add('exportAppFolderZip creates valid ZIP in exports containing nested path', exp.ok === true && fs.existsSync(exp.path) && zipOk && exp.path.startsWith(path.join(rootDir, 'exports')), JSON.stringify(exp));

// migration archive scan excludes manifest/thumbs/memos duplicate
// use internal plan via exported helper if available; fallback static checks below are in feat-v3163
add('migration excludes temp/thumbs/manifest/memos via static rules', /isMigrationExcludedRel/.test(fs.readFileSync(path.join(process.cwd(), 'desktop/migration.js'), 'utf8')));

try { fs.rmSync(rootA, { recursive: true, force: true }); fs.rmSync(rootB, { recursive: true, force: true }); } catch (_) { }
const passed = results.filter(r => r.pass).length;
console.log(JSON.stringify({ suite: 'storage-unified-3163-test.mjs', total: results.length, passed, failed: results.filter(r => !r.pass) }, null, 2));
process.exit(passed === results.length ? 0 : 1);
