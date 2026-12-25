// v3.160 桌面自定义文件夹媒体枚举/路径边界/受控读取/删除 单测
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const createCustomMediaModule = require('../desktop/custom-media.js');
let fail = 0;
const ok = (name, cond, detail='') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dcm-'));
const vidRoot = path.join(tmp, '我的视频');
const imgRoot = path.join(tmp, '我的图片');
const outside = path.join(tmp, 'outside.mp4');
fs.mkdirSync(path.join(vidRoot, 'sub'), { recursive: true });
fs.mkdirSync(imgRoot, { recursive: true });
fs.writeFileSync(path.join(vidRoot, 'sub', 'clip.mp4'), Buffer.alloc(1024, 7));
fs.writeFileSync(path.join(vidRoot, 'note.txt'), 'not media');
fs.writeFileSync(path.join(imgRoot, 'pic.jpg'), Buffer.alloc(512, 3));
fs.writeFileSync(outside, Buffer.alloc(64, 1));
try { fs.symlinkSync(outside, path.join(imgRoot, 'link.mp4')); } catch (_) { }
const isInside = (base, target) => { const b = path.resolve(base), t = path.resolve(target); return t === b || t.startsWith(b + path.sep); };
let served = '';
const ctx = {
  fs, path, localOrigin: 'http://127.0.0.1:19999',
  desktopState: { folders: { video: vidRoot, image: imgRoot, memo: path.join(tmp, 'missing') } },
  isInside,
  serveFile(file, req, res) { served = file; res.writeHead(200); res.end(); },
  ensureDesktopThumb() { return ''; }
};
const mod = createCustomMediaModule(ctx);
const files = mod.customMediaListFiles();
const clip = files.find(f => f.name === 'clip.mp4');
const pic = files.find(f => f.name === 'pic.jpg');
ok('枚举自定义视频与图片，跳过非媒体/符号链接/不存在目录', files.length === 2 && !!clip && !!pic && !files.some(f => f.name === 'note.txt' || f.name === 'link.mp4'), JSON.stringify(files.map(f => f.name)));
ok('自定义媒体带 source/folderKind/folder 字段与 /custom-media/ URL', clip && clip.type === 'video' && clip.source === 'custom' && clip.folderKind === 'video' && clip.folder === '我的视频' && clip.url.includes('/custom-media/video/') && pic.type === 'image' && pic.folderKind === 'image' && pic.folder === '我的图片', JSON.stringify({ clip, pic }));
ok('resolveUrl 还原到真实文件路径', mod.customMediaResolveUrl(clip.url) === path.join(vidRoot, 'sub', 'clip.mp4') && mod.customMediaResolveUrl(pic.url) === path.join(imgRoot, 'pic.jpg'), String(mod.customMediaResolveUrl(clip.url)));
const pathOf = (url) => { const u = new URL(url); return decodeURIComponent(u.pathname); };
const res = { code: 0, writeHead(c) { this.code = c; }, end() { } };
served = '';
const okServe = mod.customMediaServe(pathOf(clip.url), { url: clip.url, method: 'GET' }, res);
ok('自定义路由 serve 调用底层 serveFile 且不返回 404', okServe && res.code === 200 && served === path.join(vidRoot, 'sub', 'clip.mp4'), JSON.stringify({ served, code: res.code }));
const badRes = { code: 0, writeHead(c) { this.code = c; }, end() { } };
mod.customMediaServe('/custom-media/video/../../outside.mp4', { url: '/' }, badRes);
ok('畸形/越界令牌返回 404', badRes.code === 404, String(badRes.code));
ok('未知 kind 或空令牌不解析', !mod.customMediaResolveUrl('http://127.0.0.1:19999/custom-media/foo/YQ/x.jpg') && !mod.customMediaResolveUrl('http://127.0.0.1:19999/custom-media/image//x.jpg'));
const forged = 'http://127.0.0.1:19999/custom-media/image/' + Buffer.from('../outside.mp4').toString('base64url') + '/outside.mp4';
ok('含 .. 的伪造路径被拒绝', mod.customMediaResolveUrl(forged) === '' && mod.customMediaDeleteUrl(forged) === false && fs.existsSync(outside), mod.customMediaResolveUrl(forged));
ok('deleteUrl 删除自定义文件夹内文件', mod.customMediaDeleteUrl(clip.url) === true && !fs.existsSync(path.join(vidRoot, 'sub', 'clip.mp4')), clip.url);
ok('删除后列表只剩图片，边界外文件仍存在', mod.customMediaListFiles().length === 1 && fs.existsSync(outside) && fs.existsSync(path.join(imgRoot, 'pic.jpg')));
fs.rmSync(tmp, { recursive: true, force: true });
if (fail) { console.error('desktop custom media tests failed: ' + fail); process.exit(1); }
console.log('PASS Desktop custom media behavior');
