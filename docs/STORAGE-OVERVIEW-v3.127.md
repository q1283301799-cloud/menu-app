# 存储容量总览 v3.127：去重、异步与数据安全修复

本版只集中处理一类问题：**容量统计的正确性、扫描不阻塞、结果不过时，以及桌面端关键文件写入的原子性**。不改动存储键名、备份格式、同步协议与用户数据结构。

## 1. 审查发现的问题（v3.126）

| # | 问题 | 影响 |
|---|---|---|
| 1 | Windows 桌面端 `preload.js` 的 `getStorageBreakdown()` 走 `ipcRenderer.sendSync('get-storage-breakdown')`，主进程同步递归 20 万文件 | 扫描期间渲染进程与主进程一起卡住；20,000 文件时实测阻塞事件循环 917 ms，20 万文件按线性推算约 9 s（未做 20 万文件实测） |
| 2 | 桌面端只对「自定义文件夹 vs 媒体/备忘」和完全相同路径去重；两个自定义文件夹互相嵌套（父/子）会重复统计；比较使用区分大小写的字符串，Windows 上同一路径大小写不同会绕过去重 | 总占用偏高、重复统计 |
| 3 | Android 端 SAF 自定义文件夹没有任何跨类型去重：同一 SAF 文件夹选到「备份」和「导出」会被统计两次；嵌套 SAF 文件夹同样重复 | 总占用偏高 |
| 4 | Android 端连续点击刷新会启动多个并发扫描线程，旧线程的结果晚到后会被最新 `onStorageBreakdown` 回调接收并覆盖 | 界面显示旧数据、额外磁盘 I/O |
| 5 | 前端 `renderStorageOverview()` 每次进入数据设置页都重新触发全盘扫描；`utf8ByteLength()` 用 `TextEncoder` 为整段 JSON 额外分配一份编码缓冲区 | 反复扫描造成耗时与 I/O；大状态时多一份瞬时内存 |
| 6 | 桌面端 `statfsSync` 固定查 `userDataDir()` 所在盘；媒体/自定义文件夹在其它盘时「设备容量/可用空间」显示的是系统盘 | 容量预警依据错误 |
| 7 | 桌面端 `desktop-state.json`、备忘录、备份导出、导入图片/视频/照片使用 `fs.writeFileSync` 直接覆盖；`desktop-state.json` 损坏后启动静默重置；迁移恢复 `extractToDest()` 先 `unlinkSync(dest)` 再 `renameSync(tmp, dest)` | 断电/退出/磁盘满可能留下半截文件或丢失原文件；rename 失败时旧文件已被删除 |

## 2. v3.127 修改

### 2.1 去重规则（桌面端与 Android 端统一口径）

- 扫描目标顺序：媒体目录 → 默认备忘目录 → 已选自定义文件夹（`backup/export/video/image/memo/download/books/music/font/body/restore`）。
- 同一目录只统计一次；**后加入的目录若位于已接受目录之内则整体跳过**（已归入更早类别）。
- **后加入的目录若是已接受目录的父目录**：只扫描未被已接受子目录覆盖的部分，其余文件计入当前类别（子目录保持原类别）。
- 路径先 `realpath` 解析符号链接/实际大小写，Windows 下统一小写比较，去掉末尾分隔符。
- 默认备忘目录落在媒体目录内：先按 `memos` 统计备忘目录，扫描媒体时排除该子目录，避免同一文件同时进入 `memos` 与 `documents`。媒体目录落在备忘目录内：只按媒体扫描，不再单独重复统计备忘目录。
- Android SAF：跨所有自定义文件夹共享 `scannedDirs` 与 `countedDocs`，键为 `authority|documentId`。同一文件夹被多个类型选中、子文件夹已被父文件夹扫过、父文件夹晚于子文件夹扫描（遇到已扫子目录直接跳过）均不会重复计数；`scannedDirs` 同时承担防环。
- 扫描预算：文件 200,000 个、目录项 400,000 个（文件与目录都计数），超限标记 `truncated`，界面提示「实际占用可能更大」。

### 2.2 异步、可取消、防过时结果

- 桌面端新增 `storageBreakdownInfoAsync(isCancelled)`：`fs.promises.opendir` 流式逐项读取，每 256 项 `setImmediate` 让出事件循环；每处理一项检查取消标记。
- 桌面端 `preload.js` 新增 `requestStorageBreakdown(requestId)` → 异步 IPC `storage-breakdown` → 主进程 `startDesktopStorageBreakdown(requestId)`；完成后 `notifyJs('onStorageBreakdown', [json])`，结果带 `requestId`。保留同步 `getStorageBreakdown()` 仅作兼容/单测，不再被预加载桥优先路径使用。
- 新请求使旧桌面扫描序号失效并返回 `null`（不发送结果）；Android 端 `storageBreakdownSeq` 递增，旧线程在循环中检查序号后尽快退出，并且只回调最新序号结果。
- 前端 `requestId = 'so-' + seq + '-' + 时间戳`；回调若带 `requestId` 且与当前不一致则直接丢弃（旧版原生不带该字段时仍接受）。
- 前端原生结果缓存 60 秒：60 秒内重新进入数据设置页不触发原生扫描，但业务数据行仍用当前 `state` 重新计算；「刷新统计」按钮传 `force=true` 绕过缓存。Web 回退结果不缓存。
- `utf8ByteLength()` 改为逐字符计数（正确处理 1/2/3 字节与代理对 4 字节、孤立代理项按 3 字节），不再分配编码缓冲区。

### 2.3 磁盘容量与数据安全

- 桌面端 `desktopStorageCapacity(plan)` 优先对扫描计划第一个根目录（媒体目录）做 `statfsSync`，媒体在非系统盘时显示其所在盘容量。
- `atomicWriteFileSync()`：同目录临时文件 → 写入 → `fsync` → `rename`；rename 覆盖不被允许时，先把旧文件改名为 `.old-*.tmp` 备份，再放新文件，成功后删除备份；任一步失败恢复旧文件并清理临时文件，**不会先删除唯一一份旧数据**。
- 使用位置：`desktop-state.json`、`save-memo`、`save-file`、`save-file-ex`、`save-backup-document`、`share-backup-cloud`、`restore-media-file`、`restore-image-file`、`save-restore-file`、`saveNativePhotoDataUrl`（日记/成果墙）、`import-image-data`、`import-video-data`、视频临时文件。
- `saveDesktopState()` 保存前把上一份 `desktop-state.json` 复制为 `.bak`；`loadDesktopState()` 主文件解析失败时回退 `.bak`。
- 迁移恢复 `extractToDest()`：校验大小/SHA-256 后直接 `renameSync(tmp, dest)`；若 rename 失败，先把旧目标改名为 `.menu-old-*.tmp`、再放新文件，失败恢复旧文件，成功后删除备份。

## 3. 实测数据

环境：Windows，Node v22.23.2，Intel i5-12490F；临时目录生成 200 个目录 / 20,000 个 1KiB 文件 + 3 个其他文件（共 20,003 个 / 20,483,072 字节），包含自定义文件夹嵌套（`backup=<custom>`、`export=<custom>/nested`）。数据来自 `tests/storage-scan-bench.mjs`，报告写入 `tests/sim-device/artifacts/storage-scan-bench-3127.json`。

| 指标 | 同步扫描 `storageBreakdownInfo()` | 异步扫描 `storageBreakdownInfoAsync()` |
|---|---:|---:|
| 总耗时 | 917 ms | 1024 ms |
| 扫描期间事件循环最大停顿 | 917 ms（定时器 0ms 被推迟 917ms） | 1.6 ms（10ms 定时器共触发 101 次） |
| 统计结果 | 20,003 文件 / 20,483,072 字节 / 3 类 | 完全一致 |
| 扫描后 JS 堆 | 8.9 MB | 8.9 MB |

结论：异步扫描比同步扫描总耗时多约 12%（逐目录 `opendir` 与让出事件循环的开销），换来主线程最大停顿从约 0.9 秒降到约 16 毫秒级以下（200 个目录；单目录含 10 万文件时每 256 项让出一次，单次停顿取决于 256 次 `statSync`）。此前 `sendSync` 会把这段同步耗时同时转嫁给渲染进程；现在渲染进程只等待异步回调。

## 4. 测试

- `tests/desktop-storage-overview-test.mjs`：22 项通过（真实临时目录；新增嵌套自定义文件夹去重、父目录排除已归类子目录、异步与同步结果完全一致、取消返回 null）。
- `tests/sim-device/storage-overview-3127.mjs`：9 项通过（UTF-8 字节数 11 组样本与 `TextEncoder` 一致；桌面异步桥；60 秒缓存不重扫；缓存命中按当前状态重算；刷新强制重扫；过时 `requestId` 丢弃；Web 回退不缓存；无运行时异常）。
- `tests/desktop-atomic-write-test.mjs`：5 项通过（写入失败/rename 失败时原文件保持完整、临时文件清理）。
- `tests/desktop-migration-native-test.mjs`：32 项通过（需把内置 JDK `android/tools/jdk_tmp/jdk-17.0.2/bin` 加入 PATH）。
- `tests/sim-device/storage-overview-3126.mjs`：35 项通过（回归）。
- `scripts/ci_check.py`：PASS（JS 语法、版本一致性 3.127 (144)、桌面包装检查等）。
- 全量无头回归：22 个套件全部通过（`ALL SUITES PASSED`，无失败套件；其中 19 个输出汇总的套件合计 481/481 项通过）。
- 打包后的 Windows 便携 EXE 冒烟（`tests/desktop-smoke.mjs`，15/15 通过）：在隔离用户数据目录中验证 `AndroidBridge.requestStorageBreakdown` 异步桥可用、首次进入数据设置页能拿到 `source:'desktop'` 的原生统计并写入 60 秒缓存、无运行时异常。小屏构建机上用 1440×900 桌面视口验收；全新配置下桌面默认自动侧边栏（10 项纵向、`wrap` 最大 1180px）已纳入冒烟断言（原断言默认顶部选项卡单行，属于旧布局预期）。
- Android 三个 APK 已构建并用 v3.113 同一证书签名校验通过；`aapt2 dump badging` 确认 `versionCode='144' versionName='3.127'`。

## 5. 未验证 / 限制

- 未做真实 100 GB 媒体扫描实测，也未跑 20 万文件上限的真实耗时；上述为 2 万文件合成数据，20 万文件耗时/内存不能按线性精确外推。
- Android 端仅完成 Java 编译与 APK 构建/签名校验，没有真机或模拟器运行；SAF 去重逻辑（`scannedDirs`/`countedDocs`）没有在设备上做真实 SAF 验证。
- 桌面异步扫描使用 Electron 主进程单线程分块，不是独立 Worker；单目录内每 256 次 `statSync` 约停顿数毫秒（合成环境最大 1.6 ms）。
- 稀疏文件、无头测试均不等同于真机安装、媒体播放、通知、OCR、语音与实际 SAF 授权验收。