#!/usr/bin/env node
// v3.160 桌面 / Android 行为级 parity：备份预览与重试策略、饮品库条码/容量解析、成果墙聚合在两种平台桥下输出一致；
// 并验证桌面端明确不暴露 Android-only P2P 桥接（降级为提示而非静默失败）。
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const js = f => fs.readFileSync(path.join(root, 'android/app/assets/js/' + f), 'utf8');
let fail = 0; const ok = (n, c, d='') => { console.log((c?'PASS ':'FAIL ')+n+(c?'':' :: '+d)); if(!c) fail++; };
function makeSandbox(kind) {
  const state = { dishes:[{ id:'d1', name:'番茄炒蛋', images:['/media/a.jpg','/media/a.jpg'], stepImages:['/media/s1.jpg'] }],
    diary:[{ id:'di1', title:'周末晚餐', content:'好吃', date:'2026-12-01', photos:['/media/d1.jpg','/media/a.jpg'] }],
    wallImages:[{ id:'w1', url:'/media/w1.jpg', name:'红烧肉', caption:'成功' }, '/media/w2.jpg'],
    drinks:[], drinkLog:[] };
  const win = { AndroidBridge: kind === 'android' ? { getDeviceAbi:()=> 'arm64-v8a', saveFileEx:()=>true, startP2PMagnet:()=>true, startP2PStream:()=>true } : undefined,
    desktopApi: kind === 'desktop' ? { saveBackupToDocument:async()=>({ok:true}), saveDiaryPhoto:async()=>({ok:true}), saveWallPhoto:async()=>({ok:true}) } : undefined };
  const doc = { readyState:'loading', addEventListener(){}, getElementById(){ return null; }, querySelector(){ return null; }, querySelectorAll(){ return []; } };
  const sb = { window:win, document:doc, state, console, setTimeout, clearTimeout, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map };
  sb.globalThis = sb; vm.createContext(sb);
  for (const f of ['backup-tools.js', 'drinks-module.js', 'wall-module.js']) vm.runInContext(js(f), sb, { filename:f });
  return sb;
}
const A = makeSandbox('android'), D = makeSandbox('desktop');
const run = sb => ({
  preview: (()=>{ try { return sb.window.MenuBackupTools.previewText(sb.window.MenuBackupTools.buildBackupPreview(
    { dishes:[1,2], diary:[1], wallImages:[1,2,3], books:[1], music:[], memos:[1], drinks:[1,2], drinkLog:[1], checksum:'abc', createdAt:'2026-12-24', manifest:{ appVersion:'3.160', backupVersion:'1' } },
    { dishes:[1], diary:[1,1], wallImages:[1], books:[], music:[1], memos:[1,2,3], drinks:[1], drinkLog:[] })); } catch(e){ return 'ERR:'+e.message; } })(),
  retry: [1,2,3,4,10].map(n => sb.window.MenuBackupTools.nextRetryDelay(n)),
  policy: [sb.window.MenuBackupTools.autoBackupPolicy({ auto:true, autoIntervalMin:30, lastAutoAt:1000 }, 1000+1800000).due,
           sb.window.MenuBackupTools.autoBackupPolicy({ auto:true, autoIntervalMin:30, lastAutoAt:1000 }, 1000+1000).due],
  barcode: [sb.window.MenuDrinks.normalizeBarcode('012345678905'), sb.window.MenuDrinks.isValidBarcode('6901234567892'), sb.window.MenuDrinks.isValidBarcode('123')],
  volume: [sb.window.MenuDrinks.parseVolumeMl('500ml'), sb.window.MenuDrinks.parseVolumeMl('1.5L'), sb.window.MenuDrinks.parseVolumeMl('330 毫升'), sb.window.MenuDrinks.parseVolumeMl('无')],
  wall: (()=>{ try { const items = sb.window.MenuWall.collectAchievementItems(); return { n:items.length, urls:items.map(x=>x.url), types:[...new Set(items.map(x=>x.type))].sort() }; } catch(e){ return { err:e.message }; } })()
});
const ra = run(A), rd = run(D);
ok('备份恢复预览（含菜品/日记/成果墙/饮品/校验和）两端输出一致', ra.preview === rd.preview && ra.preview.includes('饮品库：备份 2 款') && ra.preview.includes('成果墙：备份 3 个') && ra.preview.includes('SHA-256'), ra.preview);
ok('自动备份指数退避与策略判定两端一致', JSON.stringify(ra.retry) === JSON.stringify(rd.retry) && JSON.stringify(ra.retry) === '[30000,120000,480000,480000,480000]' && JSON.stringify(ra.policy) === '[true,false]', JSON.stringify({a:ra.retry,d:rd.retry,p:ra.policy}));
ok('饮品条码规范化/UPC-A 转 EAN-13/校验长度两端一致', JSON.stringify(ra.barcode) === JSON.stringify(rd.barcode) && ra.barcode[0] === '0012345678905' && ra.barcode[1] === true && ra.barcode[2] === false, JSON.stringify(ra.barcode));
ok('饮品牌容量解析（ml/L/毫升/无效）两端一致', JSON.stringify(ra.volume) === JSON.stringify(rd.volume) && JSON.stringify(ra.volume) === '[500,1500,330,0]', JSON.stringify(ra.volume));
ok('成果墙聚合去重（成果墙/日记/菜品/步骤）两端一致', JSON.stringify(ra.wall) === JSON.stringify(rd.wall) && ra.wall.n === 5 && ra.wall.types.join(',') === 'diary,dish,upload', JSON.stringify(ra.wall));
const preload = fs.readFileSync(path.join(root, 'desktop/preload.js'), 'utf8');
const main = fs.readFileSync(path.join(root, 'desktop/main.js'), 'utf8');
const index = fs.readFileSync(path.join(root, 'android/app/assets/index.html'), 'utf8');
ok('桌面 preload/main 不暴露 Android-only P2P 桥接', !/startP2PMagnet|startP2PStream|p2pStart/i.test(preload) && !/startP2PMagnet|startP2PStream/.test(main));
ok('Android 端加载成果墙/日记/饮品/备份工具共享模块', ['wall-module.js','diary-module.js','drinks-module.js','backup-tools.js'].every(f => index.includes('/js/' + f)));
process.exit(fail ? 1 : 0);
