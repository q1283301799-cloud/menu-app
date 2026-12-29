'use strict';
/* v3.176 Windows EXE 体积优化：打包后移除确定未使用的 Chromium 组件，不删业务资源与语言包。
   - dxcompiler.dll：仅用于 WebGPU/WebNN 的 D3D12 着色器编译；本项目未使用 WebGPU，删除后 WebGL 仍由
     ANGLE D3D11 + d3dcompiler_47.dll 硬件加速（真机实测 renderer 不变，--smoke-test 通过）。
   - resources/default_app.asar：Electron 在缺少 app.asar 时的默认欢迎页兜底，已打包的菜单应用不会加载。
   v3.178：在便携 EXE 7z 压缩前把 resources/assets 下 JS/CSS/HTML 注释替换为等长空白（保留行列号/许可证注释），
   与 APK 的 Brotli 预压缩优化同源；缺少 acorn 时静默跳过，不影响构建。 */
const fs = require('fs');
const path = require('path');

function stripAssetComments(dir) {
  let stripJavaScript, stripCssHtml;
  try {
    ({ stripJavaScript, stripCssHtml } = require('../scripts/strip_comments_lib.cjs'));
  } catch (_e) {
    return;
  }
  const assetsDir = path.join(dir, 'resources', 'assets');
  if (!fs.existsSync(assetsDir)) return;
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) { walk(full); continue; }
      const low = ent.name.toLowerCase();
      try {
        if (low.endsWith('.js') || low.endsWith('.css') || low.endsWith('.html')) {
          const raw = fs.readFileSync(full, 'utf8');
          const out = low.endsWith('.js')
            ? stripJavaScript(raw)
            : stripCssHtml(raw, low.endsWith('.css') ? 'css' : 'html');
          if (out !== raw) fs.writeFileSync(full, out, 'utf8');
        }
      } catch (_e) { /* 单文件失败保持原样 */ }
    }
  };
  try { walk(assetsDir); } catch (_e) { /* 资源目录异常时不阻断打包 */ }
}

module.exports = async function afterPack(context) {
  if (!context || context.electronPlatformName !== 'win32') return;
  const dir = context.appOutDir;
  if (!dir) return;
  const removable = ['dxcompiler.dll', path.join('resources', 'default_app.asar')];
  for (const rel of removable) {
    try { fs.rmSync(path.join(dir, rel), { force: true }); } catch (_e) { /* 不存在时忽略 */ }
  }
  stripAssetComments(dir);
};
