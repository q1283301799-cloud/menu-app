# v3.152 性能采样

## 无头桌面浏览器基线（自动化）

- 环境：本机 Edge headless（CDP），视口 360×740 @2x，本地 `127.0.0.1` 静态服务；`tests/sim-device/feat-v3152-3152.mjs` 启动采样。
- 采样：`PERF.bootMs = 43ms`，长任务 `0` 个（最大 0ms），DOM 节点 `1651`，加载脚本 `21` 个（含拆分后的 diagnostics/storage-overview/i18n-core/backup-domain）。
- 说明：该数值仅代表桌面无头浏览器 + 本地回环，不等同于 Android WebView 真机冷启动；真机数值需按下方表格补测。

## 真机测量表（待实测后填写）

| 设备 / Android / WebView | 冷启动 bootMs | 长任务数 | 首屏 JS 堆内存 | 大书库滚动 FPS | 搜索耗时(1000 条) |
|---|---|---|---|---|---|
| 待补 | - | - | - | - | - |

测量入口：打开“设置 → 运行诊断”查看 `PERF.bootMs` / 长任务统计；Chrome DevTools `chrome://inspect` 连接 WebView 查看 Memory 与 Performance。