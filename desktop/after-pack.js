'use strict';
/* v3.176 Windows EXE 体积优化：打包后移除确定未使用的 Chromium 组件，不删业务资源与语言包。
   - dxcompiler.dll：仅用于 WebGPU/WebNN 的 D3D12 着色器编译；本项目未使用 WebGPU，删除后 WebGL 仍由
     ANGLE D3D11 + d3dcompiler_47.dll 硬件加速（真机实测 renderer 不变，--smoke-test 通过）。
   - resources/default_app.asar：Electron 在缺少 app.asar 时的默认欢迎页兜底，已打包的菜单应用不会加载。 */
const fs = require('fs');
const path = require('path');

module.exports = async function afterPack(context) {
  if (!context || context.electronPlatformName !== 'win32') return;
  const dir = context.appOutDir;
  if (!dir) return;
  const removable = ['dxcompiler.dll', path.join('resources', 'default_app.asar')];
  for (const rel of removable) {
    try { fs.rmSync(path.join(dir, rel), { force: true }); } catch (_e) { /* 不存在时忽略 */ }
  }
};