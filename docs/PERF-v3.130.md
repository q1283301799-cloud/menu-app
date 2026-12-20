# v3.130 优化说明（桌面扫描 / 照片桥接 / 搜索防抖）

## 1. 桌面端存储容量扫描：异步批量 stat
- **问题**：`desktop/main.js` 的 `scanDesktopStorageDirAsync()` 虽然用 `fs.promises.opendir` 流式遍历并在每 256 项让出事件循环，但每个文件仍调用同步 `fs.statSync()` 读取大小；大量文件时主进程会被逐文件同步 I/O 阻塞。
- **修改**：
  - 文件大小收集到 `pending` 队列，每 64 个一批用 `Promise.all` 调用 `fs.promises.stat()` 并发读取，批次完成后再写入分类桶；目录结束时冲刷剩余批次。取消检查保留在循环与每个批次前后，取消返回 `false` 且不返回部分结果。
  - 扩展名分类由逐个遍历 6 个 `Set` 改为预计算 `DESKTOP_STORAGE_EXT_MAP`，每个文件 O(1) 查表。
  - 目录/文件预算（40 万目录项 / 20 万文件）、嵌套排除与截断标记逻辑保持不变。
- **本地基准**（`D:\菜单\_bench3130.mjs`，3000 个 10 字节小文件，临时目录）：
  - 同步扫描 `storageBreakdownInfo()`：137 ms
  - 新异步扫描 `storageBreakdownInfoAsync()`：64 ms，逐字节结果一致（30000 bytes）
  - 扫描期间 5 ms 定时器触发 12 次，最大事件循环滞后 0 ms
  - 说明：这是 3000 个小文件的本地微基准，不等同于 100GB 真实媒体实测。

## 2. 成果墙 / 日记照片保存失败快返
- **问题**：`saveWallPhotoData()` / `saveDiaryPhotoData()` 只等原生 `onNativeWallPhoto` / `onNativeDiaryPhoto` 回调；若异步桥返回 `{ok:false}`、`null`、`false` 或 Promise 拒绝，会一直等到 15 秒超时才失败；同步桥抛错时 `finish()` 还在 `timer` 初始化之前访问 `timer`（TDZ），会抛 `ReferenceError`。
- **修改**：
  - 检查 `AndroidBridge.saveWallPhoto/saveDiaryPhoto` 返回值：Promise 解析为失败对象 / `null` / `false` 或拒绝时立即以空串结束，不设置 `wallPhotoIgnoreUntil`，不影响下一次上传。
  - `timer` 改为先声明 `null`，仅在尚未结束时注册，修复同步抛错的 TDZ；超时兜底仍为 15 秒。
- **测试**（`tests/sim-device/wall-optimize-3130.mjs`，11 项）：失败对象/null/Promise 拒绝/同步抛错均在 300ms 内返回空串、成功回调、失败不污染下次上传、成果墙/日记搜索防抖与筛选即时、无运行时异常。

## 3. 成果墙 / 日记搜索输入防抖
- `#wallSearch` 与 `#diarySearch` 的 `input` 事件改为 80ms 防抖后再整表渲染；连续按键只重建最后一次 DOM。
- 分类筛选下拉 `change` 事件保持同步立即渲染；测试覆盖防抖期间 DOM 不重建、80ms 后正确筛选与清空恢复。

## 版本
- Android v3.130（versionCode 147）；Windows 桌面 3.130.0；签名证书与数据格式不变。