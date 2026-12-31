#!/usr/bin/env node
// v3.166 回归：统一资源目录 / 保存位置浏览 / 三方合并 / 列表增量窗口 / 真机基线脚本 / 发布工作流 / 多语言人工复核 / torture 稳定化
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };

/* 1. 条目级三方合并（真实执行 sync-safety.js） */
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(read('android/app/assets/js/sync-safety.js'), sandbox);
const safety = sandbox.window.MenuSyncSafety;
const base = { id: 'd1', name: '番茄炒蛋', rating: 3, note: '旧备注' };
const local = { id: 'd1', name: '番茄炒蛋', rating: 5, note: '旧备注', syncAt: 100, syncDevice: 'A' };
const remote = { id: 'd1', name: '番茄炒蛋（新版）', rating: 3, note: '旧备注', syncAt: 120, syncDevice: 'B' };
const auto = safety.threeWayMergeRecord(base, local, remote);
ok('三方合并：非重叠字段自动融合且不冲突', auto.conflict === false && auto.merged.name === '番茄炒蛋（新版）' && auto.merged.rating === 5, JSON.stringify(auto));
const remoteConflict = { id: 'd1', name: '番茄炒蛋', rating: 2, note: '旧备注', syncAt: 120, syncDevice: 'B' };
const conflict = safety.threeWayMergeRecord(base, local, remoteConflict);
ok('三方合并：同一字段双方改成不同值标记冲突', conflict.conflict === true && conflict.conflictFields.includes('rating') && conflict.merged.rating === 2, JSON.stringify(conflict));
const same = safety.threeWayMergeRecord(base, local, { ...local, syncAt: 130, syncDevice: 'B' });
ok('三方合并：双方相同修改不冲突', same.conflict === false && same.merged.rating === 5, JSON.stringify(same));

/* 2. 统一资源目录与保存位置 */
const layout = read('android/app/src/com/dsh/menu/NativeStorageLayout.java');
ok('NativeStorageLayout 统一根目录 menu-app 且按英文分类', /"menu-app"/.test(layout) && ['images','videos','recipes','memos','downloads','backups','exports','fonts','books','music','pdfbooks'].every(k => layout.includes('sub("' + k + '")')));
ok('旧版 menu-media / menu-memos 自动迁移', layout.includes('moveDir(legacyMedia') && layout.includes('migrateLegacy') && layout.includes('menu-media') && layout.includes('menu-memos'));
ok('NativeStorageLayout 提供位置 JSON 与文件夹浏览', layout.includes('locationsJson') && layout.includes('listFolderJson') && layout.includes('openFolder('));
const mainJava = read('android/app/src/com/dsh/menu/MainActivity.java');
ok('MainActivity 使用统一目录并暴露文件夹浏览桥', mainJava.includes('NativeStorageLayout.create(this)') && mainJava.includes('listAppFolder') && mainJava.includes('openAppFolder') && mainJava.includes('storage.videosDir') && mainJava.includes('storage.downloadsDir'));
ok('MainActivity 拆出传感器管理与体积预算', fs.existsSync(path.join(root, 'android/app/src/com/dsh/menu/NativeSensorManager.java')) && mainJava.split('\n').length <= 4000);
const localServer = (read('android/app/src/com/dsh/menu/LocalServer.java') + read('android/app/src/com/dsh/menu/ThumbCache.java'));
ok('LocalServer 兼容 videos/music 子目录与旧 imported-music URL', localServer.includes('resolveMediaFile') && localServer.includes('"videos/" + rel') && localServer.includes('"imported-music/"'));
const storageJs = read('android/app/assets/js/storage-overview.js');
const indexHtml = read('android/app/assets/index.html');
ok('设置→数据新增文件保存位置卡片与软件内浏览', indexHtml.includes('storageLocationsCard') && indexHtml.includes('storageLocationsList') && storageJs.includes('renderStorageLocations') && storageJs.includes('openStorageLocationBrowser') && storageJs.includes('listAppFolder'));
const ipc = read('desktop/ipc.js');
const preload = read('desktop/preload.js');
ok('桌面端暴露 listAppFolder/openAppFolder 与路径位置', ipc.includes("case 'list-app-folder'") && ipc.includes("case 'get-paths'") && preload.includes('listAppFolder') && preload.includes('openAppFolder') && read('desktop/media.js').includes('storageLocationsInfo'));

/* 3. 大文件拆分与预算 */
const core = read('android/app/assets/js/app-core.js');
ok('app-core 拆分后 ≤3400 行且注册新模块', core.split('\n').length <= 3400 && indexHtml.includes('/js/memo-module.js?v=') && indexHtml.includes('/js/body-module.js?v=') && indexHtml.includes('/js/about-module.js?v='));
ok('新模块纳入 checkJs', read('tsconfig.core.checkjs.json').includes('memo-module.js') && read('tsconfig.core.checkjs.json').includes('body-module.js') && read('tsconfig.core.checkjs.json').includes('about-module.js'));
const dishCrud = ['dish-list.js','dish-form.js','dish-crud.js'].map(f => read('android/app/assets/js/' + f)).join('\n');
ok('菜品列表加载更多为增量窗口追加', dishCrud.includes('__dishLoadMore') && dishCrud.includes('grid.insertAdjacentHTML(\'beforeend\'') && dishCrud.includes('dishCardHtml'));
ok('缩略图缓存保留 LRU 淘汰上限', (read('android/app/src/com/dsh/menu/LocalServer.java') + read('android/app/src/com/dsh/menu/ThumbCache.java')).includes('pruneThumbs') && (read('android/app/src/com/dsh/menu/LocalServer.java') + read('android/app/src/com/dsh/menu/ThumbCache.java')).includes('THUMB_MAX_FILES'));

/* 4. 备份恢复引用校对 + 同步基线 */
const backup = read('android/app/assets/js/backup-domain.js');
ok('备份恢复写入草稿/回收站并触发媒体引用校对', backup.includes("localStorage.setItem('menu-drafts-v1'") && backup.includes("localStorage.setItem('menu-media-trash-v1'") && backup.includes('MenuMediaExtras.scanMissing') && backup.includes("MenuMediaExtras.audit('restore'"));
const menuModules = read('android/app/assets/js/menu-modules.js');
ok('同步接入三方合并与同步基线持久化', menuModules.includes('threeWayMergeRecord') && menuModules.includes('loadSyncBase') && menuModules.includes('saveSyncBase') && menuModules.includes('mergeArrayBySync(key, filtered, clockSkewMs, syncBase[key])'));

/* 5. torture 稳定性与性能基线 */
const torture = read('tests/sim-device/torture-3114.mjs');
ok('torture 采用预热 + 多次 GC + 中位数基线', torture.includes('sampleHeapStable') && torture.includes('warmSamples') && torture.includes('medianHeap') && torture.includes('heapGrowthAllowance'));
ok('真机性能基线脚本覆盖冷启动/PSS/滚动 Jank 阈值', fs.existsSync(path.join(root, 'scripts/adb-perf-baseline.ps1')) && read('scripts/adb-perf-baseline.ps1').includes('ColdStartLimitMs') && read('scripts/adb-perf-baseline.ps1').includes('Janky frames') && read('scripts/adb-perf-baseline.ps1').includes('ReportPath'));
ok('真机验收矩阵文档包含阈值与留档要求', fs.existsSync(path.join(root, 'docs/REAL-DEVICE-MATRIX.md')) && /Jank|PSS|冷启动/.test(read('docs/REAL-DEVICE-MATRIX.md')) && /未实测|待真机/.test(read('docs/REAL-DEVICE-MATRIX.md')));

/* 6. 可复现发布工作流 */
const releaseYml = read('.github/workflows/release.yml');
ok('GitHub Actions 可复现发布工作流：tag + 手动 + 干净 clone + 校验和', /tags:\s*\['v\*'\]|refs\/tags\/v/.test(releaseYml) && releaseYml.includes('workflow_dispatch') && releaseYml.includes('build-linux.sh') && releaseYml.includes('npm run dist') && releaseYml.includes('SHA256SUMS.txt') && releaseYml.includes('gh release upload'));
ok('发布工作流固定签名指纹构建与 secret 注入', releaseYml.includes('ANDROID_KEYSTORE_BASE64') && releaseYml.includes('MENU_KEYSTORE_PASS') && releaseYml.includes('verify-apk-signature') || releaseYml.includes('verify-apk-raw-assets'));

/* 7. i18n 人工复核与原生字符串迁移 */
const manual = JSON.parse(read('i18n/manual-overrides.json')).overrides;
ok('人工校对覆盖达到 590+ 条', Object.keys(manual).length >= 590, String(Object.keys(manual).length));
const baseStrings = read('android/app/res/values/strings.xml');
const keys = [...baseStrings.matchAll(/<string name="([^"]+)"/g)].map(m => m[1]);
ok('原生通知/小组件/计时器文案迁移到 7 语言 strings.xml', ['widget_today_menu','widget_leftovers','cooking_title','download_running','timer_done_title','reminder_channel_title'].every(k => keys.includes(k)) && ['en','de','es','fr','ja','ko','ru'].every(l => keys.every(k => new RegExp('<string name="' + k + '"').test(read(`android/app/res/values-${l}/strings.xml`)))));
ok('原生审计基线已更新且无新增资源缺失', JSON.parse(read('scripts/i18n_native_baseline.json')).total <= 600 && read('docs/I18N-NATIVE-AUDIT.md').includes('全部语言 100% 覆盖'));
import { execFileSync } from 'node:child_process';
let qualityOut = '';
try { qualityOut = execFileSync('python3', ['scripts/i18n_quality.py'], { cwd: root, encoding: 'utf8' }); } catch (e) { qualityOut = String(e.stdout || e); }
ok('i18n 质量门禁：占位符/截断/回退均为 0', /placeholder_mismatch=0/.test(qualityOut) && /truncation_risk=0/.test(qualityOut) && /fallback=0\/20/.test(qualityOut) && /PASS i18n quality gate/.test(qualityOut), qualityOut.split('\n').slice(-2).join(' '));

if (fail) { console.error(`FAIL feat-v3162 (${fail} failures)`); process.exit(1); }
console.log('PASS feat-v3162 all checks');
