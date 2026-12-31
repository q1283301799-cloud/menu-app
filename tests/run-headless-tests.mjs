// Cross-platform headless test runner (Windows Edge / Chrome or Linux Chrome/Chromium).
// Starts a local static server + headless browser and runs all simulated-device suites in order.
// Usage: node tests/run-headless-tests.mjs
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const assetsDir = path.resolve(process.env.APP_ASSETS || path.join(repoRoot, 'android', 'app', 'assets'));
const artifactsDir = path.resolve(process.env.ARTIFACTS_DIR || path.join(__dirname, 'sim-device', 'artifacts'));
const simDir = path.join(__dirname, 'sim-device');
const sleep = ms => new Promise(r => setTimeout(r, ms));

function findPython() {
  const candidates = process.env.PYTHON_EXE ? [process.env.PYTHON_EXE] : (process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python']);
  for (const exe of candidates) {
    const r = spawnSync(exe, ['--version'], { encoding: 'utf8' });
    if (!r.error && r.status === 0) return exe;
  }
  throw new Error('Python not found (set PYTHON_EXE)');
}
function findBrowser() {
  const candidates = [];
  if (process.env.BROWSER_EXE) candidates.push(process.env.BROWSER_EXE);
  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
    );
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
  } else {
    candidates.push('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser');
  }
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  // Fall back to PATH lookup (Linux CI images usually provide google-chrome / chromium).
  const lookup = process.platform === 'win32' ? ['where'] : ['which'];
  for (const name of ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge', 'msedge']) {
    const r = spawnSync(lookup[0], [name], { encoding: 'utf8' });
    const hit = String(r.stdout || '').trim().split(/\r?\n/)[0];
    if (!r.error && r.status === 0 && hit && fs.existsSync(hit)) return hit;
  }
  throw new Error('Headless browser not found (set BROWSER_EXE)');
}
function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}
async function waitUrl(url, timeoutMs = 20000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (r.ok) return true;
    } catch (_) { }
    await sleep(150);
  }
  throw new Error('Timed out waiting for ' + url);
}
function stopProcess(proc, name) {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    else { try { proc.kill('SIGKILL'); } catch (_) { } }
  } catch (_) { }
}

if (!fs.existsSync(assetsDir)) throw new Error('App assets not found: ' + assetsDir);
const python = findPython();
const browserExe = findBrowser();
fs.mkdirSync(artifactsDir, { recursive: true });
const httpPort = Number(process.env.HTTP_PORT) || await freePort();
const server = spawn(python, ['-m', 'http.server', String(httpPort), '--bind', '127.0.0.1', '--directory', assetsDir], { stdio: 'ignore', windowsHide: true });

// v3.182 测试隔离：每个 suite 使用独立浏览器进程、独立 CDP 端口与全新 profile 目录，
// 彻底隔离 localStorage / IndexedDB / Cache Storage / Service Worker，避免执行顺序污染。
async function startIsolatedBrowser() {
  const cdpPort = await freePort();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-headless-'));
  const browserArgs = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--remote-debugging-port=' + cdpPort, '--user-data-dir=' + profileDir, '--window-size=390,844'
  ];
  if (process.platform !== 'win32') browserArgs.push('--no-sandbox', '--disable-dev-shm-usage');
  browserArgs.push('about:blank');
  const browser = spawn(browserExe, browserArgs, { stdio: 'ignore', windowsHide: true });
  let pageReady = false;
  for (let i = 0; i < 100 && !pageReady; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${cdpPort}/json/list`, { signal: AbortSignal.timeout(1000) });
      const list = await r.json();
      pageReady = Array.isArray(list) && list.some(x => x.type === 'page');
    } catch (_) { /* retry */ }
    if (!pageReady) await sleep(150);
  }
  if (!pageReady) {
    stopProcess(browser, 'browser');
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (_) { }
    throw new Error('Headless browser page target not ready on port ' + cdpPort);
  }
  return { browser, cdpPort, profileDir };
}
async function stopIsolatedBrowser(ctx) {
  if (!ctx) return;
  stopProcess(ctx.browser, 'browser');
  await sleep(250);
  try { fs.rmSync(ctx.profileDir, { recursive: true, force: true }); } catch (_) { }
}
const onlySuites = (process.env.HEADLESS_ONLY || '').split(',').map(x => x.trim()).filter(Boolean);
const scripts = [
  ['sim-test.mjs', '模拟设备完整功能'],
  ['bugfix-regression.mjs', '历史 BUG 回归'],
  ['stress-test.mjs', '压力/暴力测试'],
  ['stress-3114.mjs', 'v3.114 暴力压测（数据规模/新功能链路/配额/XSS/内存）'],
  ['soak-3114.mjs', 'v3.114 UI 浸泡与 Monkey 稳定性'],
  ['torture-3114.mjs', 'v3.115 崩溃恢复/数据损坏/配额耗尽稳定性'],
  ['migration-test.mjs', '数据迁移专项'],
  ['v3113-features.mjs', 'v3.113 新功能（日记/成果墙/手机跳转）'],
  ['v3114-features.mjs', 'v3.114 新功能（智能周菜单/提醒/账本/导入导出/宴客时间线）'],
  ['layout-3117.mjs', 'v3.117 侧边栏（平板/桌面）布局切换'],
  ['ui-audit.mjs', 'UI/排版/无障碍审计'],
  ['kitchen-3118.mjs', 'v3.118 厨房闭环（批次/FIFO/流水/采购/剩菜/提醒/成本营养/过敏原/同步）']
,
  ['v3123.mjs', 'v3.123 剩菜回填/6项看板指标/小组件增强'],
  ['focus-voice-3122.mjs', 'v3.122 专注模式/多步计时队列/语音指令与朗读'],
  ['ocr-3122.mjs', 'v3.122 OCR 菜谱导入（草稿/纠错/降级/隐私/性能）'],
  ['perf-3124.mjs', 'v3.124 性能基线（冷启动/首屏/搜索/切页/保存/内存）'],
  ['perf-large-3158.mjs', 'v3.166 大规模性能基线（1200 菜品/4000 备忘/20000 历史/400 书）'],
  ['search-import-ux-3156.mjs', 'v3.157 浏览器真实操作（搜索全拼/别名/错别字 + CSV 字段映射/重复策略/失败行报告）'],
  ['storage100-3125.mjs', 'v3.125 100GB 容量汇总/迁移上限/进度心跳/TB 显示'],
  ['storage-overview-3126.mjs', 'v3.126 存储容量总览（分类总量/设备容量/刷新/原生桥/回退）'],
  ['storage-overview-3127.mjs', 'v3.127 存储总览优化（异步扫描/跨文件夹去重/60 秒缓存/UTF-8 字节统计/乱序丢弃）'],
  ['dish-step-images-3128.mjs', 'v3.128 菜品步骤配图（逐步配图/回退教程图/编辑清理/详情与做饭模式/备份统计）'],
  ['wall-optimize-3130.mjs', 'v3.130 成果墙/日记优化（异步桥失败快返/搜索防抖/筛选即时）'],
  ['android-wall-upload-3131.mjs', 'v3.131 Android 成果墙/日记原生 SAF 选图（多选回调/取消/失败提示/连续上传）'],
  ['android-wall-picker-3132.mjs', 'v3.132 Android 成果墙专用原生选图（独立回调/防重入/部分失败/日记隔离）'],
  ['android-services-3134.mjs', 'v3.134 Android PlatformBridge / MediaService 统一平台桥回归（模拟桥，非真机）'],
  ['android-modules-3135.mjs', 'v3.135 工程治理 Stage 3 日记/成果墙独立模块与内联媒体桥迁移回归（模拟桥，非真机）'],
  ['v3139-optimizations.mjs', 'v3.143 IndexedDB v2 校验和/schema v4/同步冲突双方快照协议'],
  ['potato-corpse-3140.mjs', 'v3.143 烧土豆夜间赶尸系统（任务/道具/小游戏/奖励/NPC/存档）'],
  ['audit-3142.mjs', 'v3.143 深度审计 P0（日记照片/备份轮转/媒体 SHA/同步/WebDAV）'],
  ['audit-3143.mjs', 'v3.143 遗留项（原生媒体恢复事务/IndexedDB 分层/任务ID/百度网盘/HTTP UI/save domain）'],
  ['audit-3145.mjs', 'v3.145 安全与可靠性（百度 token 加密/远端轮转/WebDAV 警示/P2P 确认/IDB 回退/旧 KDF 兼容/静态门禁）'],
  ['audit-3146.mjs', 'v3.146 备份预览/远端保留 3-5-10/定时自动备份/OCR 懒加载/MainActivity 第二批拆分/错误分类与静态门禁'],
  ['feat-drinks-3146.mjs', 'v3.146 饮品库子选项（条码/拍照识别/手动/成品自制/备份同步）与工具页分组修正'],
  ['feat-drinks-3147.mjs', 'v3.157 饮品库增强（原生 ZXing/OFF 100ml+糖+图片+名称搜索/摄入统计/搭配饮品/购物清单/导出/i18n/降质图片/版本解耦）'],
  ['feat-growth-3148.mjs', 'v3.157 营养饮水总览/购物入库闭环/价格历史/临期优先/长图分享/书库搜索书签摘录/桌面托盘自启快捷键'],
  ['feat-tools-lan-3149.mjs', 'v3.157 工具中心→独立工具子页/返回与深链/局域网自动发现与扫码配对/CrashReporter 迁出与 CSP'],
  ['feat-v3150-3150.mjs', 'v3.157 ESLint+checkJs 门禁/增长数据强制 IndexedDB 分层/字体子集/全语言自动字典/EXE 自签名脚本与文档'],
  ['feat-v3151-3151.mjs', 'v3.157 按需多语言/术语表/核心 checkJs/FileTreeUtils 拆分/诊断脱敏与恢复记录复制/发布门禁与 CI 桌面 smoke'],
  ['feat-v3152-3152.mjs', 'v3.157 app-core 四域拆分/行数预算/多语言质量与伪本地化/CI 全量日志与 Gradle/桌面启动 smoke/发布审计与无障碍'],
  ['feat-v3154-3154.mjs', 'v3.157 备份重试/冲突回滚/迁移步骤/净化/拼音搜索/周计划锁定/净库存采购/菜谱包与通用导入/性能与发布门禁'],
  ['feat-v3159-3159.mjs', 'v3.166 媒体统一管理/菜品与草稿媒体删除/通用草稿箱/1080P图片与720P视频压缩'],
  ['feat-media-extras-3159.mjs', 'v3.166 媒体回收站/孤立与重复与缺失扫描/草稿自动保存冲突/压缩预设队列/审计'],
  ['feat-settings-custom-3159.mjs', 'v3.166 内容总管理识别自定义文件夹 + 设置子标签快速定位'],
  ['feat-home-trash-3161.mjs', 'v3.166 首页顶部垃圾桶图标打开回收站 + 数量徽标回归'],
  ['feat-storage-files-3163.mjs', 'v3.166 软件内资源文件浏览器：面包屑/搜索/排序/预览/重命名/移动/批量删除/导出ZIP/媒体定位'],
  ['feat-settings-subpage-3164.mjs', 'v3.166 设置各子项独立子页：hash 路由/深链/返回/复制链接/历史同步/Android 返回键'],
  ['feat-settings-enhance-3165.mjs', 'v3.166 设置增强：稳定ID/搜索/最近常用/摘要/历史栈/焦点无障碍/未保存提醒/深链分享二维码'],
  ['feat-settings-guard-deeplink-3166.mjs', 'v3.166 设置搜索快捷键/分组建议/字段校验/未保存守卫/内容深链'],
  ['feat-v3167-3167.mjs', 'v3.182 备份加密/Ed25519 验签/恢复演练/存储健康趋势']
  ,['feat-v3168-3168.mjs', 'v3.182 设置注册表数据拆分/结构化错误上报/核心模块加载回归']
  ,['feat-v3169-3169.mjs', 'v3.182 菜品编辑弹窗粘贴食材文字一键识别名称+用量、合并去重与保存']
  ,['feat-v3170-3170.mjs', 'v3.182 食材逐项成本编辑/保存/份量换算、厨房成本面板 Enter 重入修复、详细报错日志与错误历史']
  ,['feat-v3171-3171.mjs', 'v3.182 份量换算一致性/成本输入与草稿恢复/书库文件夹扫描/PDF 导入回调']
  ,['feat-v3172-3172.mjs', 'v3.182 书库文件夹扫描分块读取/进度/静默保存与 PDF 导入防重入/取消']
  ,['feat-v3173-3173.mjs', 'v3.182 PDF 元数据保存/真实排版分页/目录/滑动翻页/每书 TXT 转换格式']
  ,['feat-v3174-3174.mjs', 'v3.182 阅读器底部裁切/大字体长书/滚动翻页/字号位置保持']
  ,['feat-v3176-3176.mjs', 'v3.182 食材分类器（歧义修正/分组/保质期联动）']
  ,['feat-v3177-3177.mjs', 'v3.182 多语言共享 key 表首屏/切换懒加载运行时回归']
].filter(([script]) => !onlySuites.length || onlySuites.includes(script));
let failed = null;
let activeBrowser = null;
try {
  await waitUrl(`http://127.0.0.1:${httpPort}/?ping=1`, 15000);
  const base = `http://127.0.0.1:${httpPort}`;
  console.log(`[headless] browser=${browserExe} http=${httpPort} isolation=per-suite-profile`);
  for (const [script, label] of scripts) {
    console.log(`\n[headless] >>> ${label} (${script}) [isolated profile]`);
    activeBrowser = await startIsolatedBrowser();
    const args = script === 'bugfix-regression.mjs'
      ? [path.join(simDir, script), String(activeBrowser.cdpPort), base]
      : [path.join(simDir, script), String(activeBrowser.cdpPort), base, artifactsDir];
    const r = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env });
    await stopIsolatedBrowser(activeBrowser);
    activeBrowser = null;
    if (r.status !== 0) { failed = script; break; }
  }
  if (!failed) {
    console.log('\n[headless] >>> 100GiB 稀疏文件存储压力测试（70GiB 视频 + 30GiB 文档） (storage-sparse-test.mjs)');
    const r = spawnSync(process.execPath, [path.join(__dirname, 'storage-sparse-test.mjs')], { stdio: 'inherit', env: process.env });
    if (r.status !== 0) failed = 'storage-sparse-test.mjs';
  }
  if (!failed) {
    console.log('\n[headless] >>> 桌面存储容量总览原生扫描单测 (desktop-storage-overview-test.mjs)');
    const r = spawnSync(process.execPath, [path.join(__dirname, 'desktop-storage-overview-test.mjs')], { stdio: 'inherit', env: process.env });
    if (r.status !== 0) failed = 'desktop-storage-overview-test.mjs';
  }
  if (!failed) {
    console.log('\n[headless] >>> 桌面自定义文件夹媒体枚举/边界/读取/删除单测 (desktop-custom-media-test.mjs)');
    const r = spawnSync(process.execPath, [path.join(__dirname, 'desktop-custom-media-test.mjs')], { stdio: 'inherit' });
    if (r.status !== 0) failed = 'desktop-custom-media-test.mjs';
  }
  if (!failed) {
    console.log('\n[headless] >>> 桌面端原子写入单测 (desktop-atomic-write-test.mjs)');
    const r = spawnSync(process.execPath, [path.join(__dirname, 'desktop-atomic-write-test.mjs')], { stdio: 'inherit', env: process.env });
    if (r.status !== 0) failed = 'desktop-atomic-write-test.mjs';
  }
  if (!failed) {
    console.log('\n[headless] >>> 成果墙原生选图静态契约测试 (wall-native-3132-test.mjs)');
    const r = spawnSync(process.execPath, [path.join(__dirname, 'wall-native-3132-test.mjs')], { stdio: 'inherit', env: process.env });
    if (r.status !== 0) failed = 'wall-native-3132-test.mjs';
  }
  if (!failed) {
    console.log('\n[headless] >>> v3.134 平台桥/媒体服务单测（能力检测/队列/超时/失败快返） (services-3134-test.mjs)');
    const r = spawnSync(process.execPath, [path.join(__dirname, 'services-3134-test.mjs')], { stdio: 'inherit', env: process.env });
    if (r.status !== 0) failed = 'services-3134-test.mjs';
  }
  if (!failed) {
    console.log('\n[headless] >>> v3.135 工程治理 Stage 3 单测（模块拆分/选图调度/内联媒体桥迁移） (modules-3135-test.mjs)');
    const r = spawnSync(process.execPath, [path.join(__dirname, 'modules-3135-test.mjs')], { stdio: 'inherit' });
    if (r.status !== 0) failed = 'modules-3135-test.mjs';
  }
  if (!failed) {
    console.log('\n[headless] >>> v3.136 Android 升级入口缓存守卫（入口版本/no-store/全部脚本版本） (android-cache-3136-test.mjs)');
    const r = spawnSync(process.execPath, [path.join(__dirname, 'android-cache-3136-test.mjs')], { stdio: 'inherit' });
    if (r.status !== 0) failed = 'android-cache-3136-test.mjs';
  }
  if (!failed) {
    console.log('\n[headless] >>> v3.137 Android APK 资源路径守卫（反斜杠规范/未压缩 resources.arsc/全量 assets 校验） (android-assets-3137-test.mjs)');
    const r = spawnSync(process.execPath, [path.join(__dirname, 'android-assets-3137-test.mjs')], { stdio: 'inherit' });
    if (r.status !== 0) failed = 'android-assets-3137-test.mjs';
  }
  if (!failed) {
    console.log('\n[headless] >>> v3.143 安全/隐私/CSP/端口/模拟器门禁/现代化静态回归 (android-security-3138-test.mjs)');
    const r = spawnSync(process.execPath, [path.join(__dirname, 'android-security-3138-test.mjs')], { stdio: 'inherit' });
    if (r.status !== 0) failed = 'android-security-3138-test.mjs';
  }
  if (!failed) {
    console.log('\n[headless] >>> v3.133 工程治理基线（规范/文档/审计脚本/回归清单） (governance-3133-test.mjs)');
    const r = spawnSync(process.execPath, [path.join(__dirname, 'governance-3133-test.mjs')], { stdio: 'inherit', env: process.env });
    if (r.status !== 0) failed = 'governance-3133-test.mjs';
  }
} finally {
  await stopIsolatedBrowser(activeBrowser);
  stopProcess(server, 'server');
  await sleep(300);
}
if (failed) {
  console.error(`\n[headless] FAILED: ${failed}`);
  process.exit(1);
}
console.log('\n[headless] ALL SUITES PASSED');