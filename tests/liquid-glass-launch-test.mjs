#!/usr/bin/env node
// v3.184 回归：液态玻璃启动模式（启动/淡出/预览/兜底/减少动态效果）、设置项接线与静态契约。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
let fail = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };

const index = read('android/app/assets/index.html');
const css = read('android/app/assets/css/app.css');
const bootSrc = read('android/app/assets/js/liquid-glass-boot.js');
const runtime = read('android/app/assets/js/core-runtime.js');
const appCore = read('android/app/assets/js/app-core.js');
const theme = read('android/app/assets/js/settings-theme.js');
const registryData = read('android/app/assets/js/settings-registry-data.js');
const registry = read('android/app/assets/js/settings-registry.js');
const audit = read('scripts/code_audit.py');
const tsconfig = read('tsconfig.core.checkjs.json');
const types = read('types/menu-globals-core.d.ts');

ok('默认配置保持经典模式，非法值回退经典，不改变既有用户默认行为',
  runtime.includes("launchMode: 'classic'") &&
  theme.includes("appCfg.launchMode === 'liquidGlass' ? 'liquidGlass' : 'classic'") &&
  theme.includes('function applyLaunchMode()') && theme.includes('applyLaunchMode();') &&
  bootSrc.includes("appCfg.launchMode === 'liquidGlass') ? 'liquidGlass' : 'classic'"));
ok('index 首屏提前读取本地配置并设置 data-launch-mode，避免经典/液态玻璃切换闪烁',
  /<link rel="stylesheet" href="\/css\/app\.css\?v=[^"]+">\s*<script>[\s\S]*?menu-app-config[\s\S]*?launchMode==='liquidGlass'[\s\S]*?data-launch-mode[\s\S]*?<\/script>\s*<script>\s*!function\(f\)/.test(index) &&
  index.indexOf('data-launch-mode') < index.indexOf('<body>'));
ok('index 提供液态玻璃启动层语义结构（光斑/玻璃卡片/高光/图标/标题/进度条），aria-hidden 装饰层不干扰读屏',
  ['id="liquidGlassBoot"', 'aria-hidden="true"', 'class="lgb-orb lgb-orb-a"', 'class="lgb-orb lgb-orb-b"', 'class="lgb-orb lgb-orb-c"',
   'class="lgb-glass"', 'class="lgb-sheen"', 'class="lgb-mark"', 'class="lgb-title"', 'class="lgb-sub"', 'class="lgb-progress"'].every(k => index.includes(k)));
ok('CSS 液态玻璃视觉完整：玻璃模糊/饱和度、渐变高光、流动光斑、形态动画、深色主题适配',
  ['.liquid-glass-boot{', 'html[data-launch-mode="liquidGlass"] .liquid-glass-boot{display:flex}', 'backdrop-filter:blur(24px) saturate(180%)',
   'linear-gradient(112deg', '@keyframes lgb-orb-a', '@keyframes lgb-shine', '@keyframes lgb-morph', '@keyframes lgb-load',
   '[data-theme="dark"] .lgb-glass'].every(k => css.includes(k)));
ok('CSS 性能与无障碍降级：流畅优先关闭模糊/光斑/流光动画，prefers-reduced-motion 降低动效',
  css.includes('html[data-perf="low"] .liquid-glass-boot .lgb-glass{animation:none;backdrop-filter:none') &&
  css.includes('html[data-perf="low"] .liquid-glass-boot .lgb-sheen{display:none}') &&
  css.includes('@media (prefers-reduced-motion: reduce)') && css.includes('.liquid-glass-boot .lgb-progress i{animation:none!important}'));
ok('设置页新增「启动模式」卡片、下拉项与预览按钮，并注册到设置索引/摘要/搜索',
  index.includes('data-setting-id="launchMode"') && index.includes('id="launchMode"') &&
  index.includes('value="classic"') && index.includes('value="liquidGlass"') && index.includes('id="launchModePreview"') &&
  registryData.includes("id:'launchMode'") && registryData.includes('launchMode') &&
  registry.includes("launchMode: function(){ return selectedText('launchMode'); }") &&
  theme.includes("$('#launchMode').onchange") && theme.includes("$('#launchModePreview').onclick") &&
  read('android/app/assets/js/tools-hub.js').includes('applyPerfMode(); applyLaunchMode();'));
ok('启动生命周期接线：脚本在 app-core 前加载，boot 完成/水合完成/同意守则分支均会收起，模块自带 8 秒兜底防止卡死',
  index.indexOf('/js/liquid-glass-boot.js?v=') > 0 && index.indexOf('/js/liquid-glass-boot.js?v=') < index.indexOf('/js/app-core.js?v=') &&
  appCore.includes('function finishLiquidGlassBoot()') && (appCore.match(/finishLiquidGlassBoot\(\)/g) || []).length >= 3 &&
  appCore.includes("log.warn('启动画面收起失败: '") &&
  bootSrc.includes('FAILSAFE_MS = 8000') && bootSrc.includes('MIN_VISIBLE_MS = 620') && bootSrc.includes('FADE_MS = 420'));
ok('新模块纳入行数预算与 checkJs，类型声明齐全',
  audit.includes("'android/app/assets/js/liquid-glass-boot.js': 180") &&
  tsconfig.includes('android/app/assets/js/liquid-glass-boot.js') && types.includes('declare var MenuLiquidGlassBoot: any;'));

// 行为测试：虚拟时钟 + 轻量 DOM 桩，验证启动、最短展示、淡出、兜底、预览回退、减少动态效果
function classList() {
  const set = new Set();
  return { add: c => set.add(c), remove: c => set.delete(c), contains: c => set.has(c) };
}
function makeEnv() {
  let nowMs = 0;
  let seq = 0;
  const timers = [];
  const el = { hidden: true, offsetWidth: 1, classList: classList() };
  const htmlAttrs = {};
  const html = { attrs: htmlAttrs, classList: classList(), setAttribute(k, v) { htmlAttrs[k] = String(v); }, getAttribute(k) { return htmlAttrs[k] || ''; } };
  let reduce = false;
  const ctx = {
    console,
    Date,
    document: { getElementById: id => (id === 'liquidGlassBoot' ? el : null), documentElement: html },
    performance: { now: () => nowMs },
    matchMedia: () => ({ matches: reduce }),
    setTimeout(fn, ms) { const t = { id: ++seq, at: nowMs + Math.max(0, Number(ms) || 0), fn }; timers.push(t); return t.id; },
    clearTimeout(id) { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); }
  };
  ctx.window = ctx;
  ctx.appCfg = { launchMode: 'classic' };
  return {
    ctx, el, html, timers,
    setReduce(v) { reduce = !!v; },
    advance(ms) {
      const end = nowMs + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at || a.id - b.id);
        const t = timers[0];
        if (!t || t.at > end) break;
        timers.shift();
        nowMs = t.at;
        t.fn();
      }
      nowMs = end;
    }
  };
}
const env = makeEnv();
vm.createContext(env.ctx);
vm.runInContext(bootSrc, env.ctx);
const LGB = env.ctx.MenuLiquidGlassBoot;
ok('行为：经典模式自动启动为空操作，不展示遮罩、不改 data-launch-mode',
  !!LGB && LGB.start() === false && env.el.hidden === true && env.html.getAttribute('data-launch-mode') === 'classic' &&
  !env.el.classList.contains('show') && env.timers.length === 0);
env.ctx.appCfg.launchMode = 'liquidGlass';
const started = LGB.start();
ok('行为：液态玻璃启动展示遮罩并设置玻璃样式标记，挂载 8 秒兜底计时器',
  started === true && env.el.hidden === false && env.el.classList.contains('show') && !env.el.classList.contains('leaving') &&
  env.html.getAttribute('data-launch-mode') === 'liquidGlass' && env.html.classList.contains('boot-liquid-glass') &&
  LGB.isActive() === true && env.timers.some(t => t.at === 8000));
env.advance(300);
const finished = LGB.finish();
ok('行为：应用就绪后至少展示 620ms 再淡出（300ms 时调用 finish 仍保留 320ms）',
  finished === true && LGB.finish() === false && env.el.classList.contains('show') === true && env.el.classList.contains('leaving') === false);
env.advance(319);
ok('行为：最短展示时间未到前不会提前进入淡出', env.el.classList.contains('show') === true && env.el.classList.contains('leaving') === false && env.el.hidden === false);
env.advance(1);
ok('行为：达到最短展示后进入淡出，立即停止拦截交互',
  env.el.classList.contains('show') === false && env.el.classList.contains('leaving') === true && !env.html.classList.contains('boot-liquid-glass'));
env.advance(420);
ok('行为：淡出结束后隐藏遮罩并清理状态，液态玻璃配置下模式属性保持',
  env.el.hidden === true && !env.el.classList.contains('leaving') && env.html.getAttribute('data-launch-mode') === 'liquidGlass' && LGB.isActive() === false);
LGB.start();
env.advance(8000);
ok('行为：boot 完成回调异常时 8 秒兜底自动收起，不会永久卡在启动画面', env.el.classList.contains('leaving') === true || env.el.hidden === true);
env.advance(420);
ok('行为：兜底收起淡出后遮罩隐藏', env.el.hidden === true && LGB.isActive() === false);

env.ctx.appCfg.launchMode = 'classic';
LGB.applyMode();
ok('行为：切换回经典后属性立即回退 classic，预览仅在预览期间临时展示液态玻璃',
  env.html.getAttribute('data-launch-mode') === 'classic' && LGB.preview() === true &&
  env.html.getAttribute('data-launch-mode') === 'liquidGlass' && env.el.hidden === false && LGB.preview() === false);
env.advance(1900);
env.advance(420);
ok('行为：预览 1.9 秒后自动淡出并恢复经典属性，不改变用户配置', env.el.hidden === true && env.html.getAttribute('data-launch-mode') === 'classic' && env.ctx.appCfg.launchMode === 'classic');

env.ctx.appCfg.launchMode = 'liquidGlass';
env.setReduce(true);
LGB.start();
env.advance(700);
LGB.finish();
env.advance(0);
env.advance(0);
ok('行为：系统减少动态效果时淡出延迟为 0，立即隐藏且不残留动画状态', env.el.hidden === true && !env.el.classList.contains('leaving'));

// 首屏内联脚本行为：读取 localStorage 配置并容错
const headMatch = index.match(/<link rel="stylesheet"[^>]*>\s*(<script>[\s\S]*?<\/script>)/);
const headCode = headMatch ? headMatch[1].replace(/^<script>/, '').replace(/<\/script>$/, '') : '';
function runHead(config, throws) {
  const attrs = {};
  const ctx = {
    document: { documentElement: { setAttribute(k, v) { attrs[k] = v; } } },
    localStorage: { getItem() { if (throws) throw new Error('blocked'); return config; } }
  };
  vm.createContext(ctx);
  vm.runInContext(headCode, ctx);
  return attrs['data-launch-mode'];
}
ok('行为：首屏内联脚本正确解析液态玻璃/经典/损坏配置/存储被禁用四种情况',
  headCode.length > 20 &&
  runHead('{"launchMode":"liquidGlass"}', false) === 'liquidGlass' &&
  runHead('{"launchMode":"classic"}', false) === 'classic' &&
  runHead('{broken', false) === 'classic' &&
  runHead(null, true) === 'classic');

if (fail) { console.error(`FAIL liquid-glass-launch (${fail} failures)`); process.exit(1); }
console.log('PASS liquid-glass-launch all checks');
