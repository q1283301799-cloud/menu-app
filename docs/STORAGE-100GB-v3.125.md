# v3.125 — 100GB 级内容存储与迁移稳定性

目标：在设备/电脑上存储与迁移 100GB 级内容（视频、文档、自定义文件夹、备份压缩包）时，不爆内存、不复制整份 100GB 临时文件、不误报超时、不因 ZIP 的 4GB 上限损坏归档，并在空间不足时提前给出明确提示。

## 1. 新上限（三端一致）

| 项目 | v3.124 | v3.125 |
| --- | --- | --- |
| 单文件 | 2GiB | **100GiB** |
| 迁移总原始大小 | 3.8GiB | **120GiB** |
| 文件数 | 6000 | **50000** |
| 读取格式 | classic ZIP | **classic + ZIP64（读写）** |
| 导入临时空间 | 整包解压到暂存目录（≈ 2× 体积） | **零暂存目录 / 零整包复制**（仅逐文件 `.part` 或 SAF 直写） |
| 迁移等待超时 | 固定 5/8 分钟 | **15 分钟空闲超时，进度事件自动续期** |
| 容量显示 | B / KB / MB / GB | 增加 **TB** 档位 |
| 空间预检 | 无 | 导出前 + 恢复每个目标目录前检查可用空间 |

## 2. 架构改动

### 2.1 前端（`android/app/assets/index.html`）
- `STORAGE_MIGRATION_MAX_FILE = 100GiB`、`STORAGE_MIGRATION_MAX_TOTAL = 120GiB`、`STORAGE_MIGRATION_MAX_FILES = 50000`。
- `fmtSize()` 增加 TB。
- `migrationWaitOnce(cbName, timeoutMs, label, progressName, onProgress)`：每次收到 `onMigrationArchiveProgress` 都重置空闲超时（默认 15 分钟），并回调进度；结束/超时清理两个 `window` 回调。
- `migrationProgressText(p, prefix)`：显示 `已处理 X / Y（N%）· 当前文件`，未知总量时只显示已处理大小。

### 2.2 Windows 桌面端（`desktop/main.js`）
- **ZIP64 写入**：`zipLocalHeader/zipCentralHeader/zipExtraZip64/writeMigrationZip`。
  - 单文件 `>= 4GiB` 或本地头偏移 `>= 4GiB` → ZIP64 本地头（版本 45、`0xFFFFFFFF` 尺寸、`0x0001` extra 16B）+ 24B 数据描述符（8B sizes）；中央目录 `0x0001` extra 28B（usize/csize/localOffset）；条目数 `>= 65535` 或中央目录偏移/大小 `>= 4GiB` 时写 ZIP64 EOCD(56B)+locator(20B)。
  - `<= 8MiB` 条目 DEFLATE(8)（流式 `createDeflateRaw`）；`> 8MiB` 直接用 STORED(0) 流式写盘，避免对视频做无效压缩。
  - 导出前 `migrationEnsureFree()` 用 `fs.statfsSync` 校验目标目录可用空间 ≥ `totalBytes + max(256MiB, min(2GiB, 0.5%))`。
- **ZIP64 读取**：`readZipCentral()` 解析 classic EOCD 与 ZIP64 locator/EOCD；中央目录 `0xFFFFFFFF` 字段按顺序从 `0x0001` extra 读取；返回 `{fd, entries, fileSize, zip64}`。
- **零暂存导入**：`stageDesktopMigrationArchive()` 不再解压 raw 目录，只读取中央目录/manifest/backup 并流式全量校验（大小、CRC32、SHA-256），会话保存 `{token, dir:'', zipPath, manifest, listed, ...}`。
- **直接原子恢复**：`desktopMigrationCommit()` 按清单逐条从 ZIP 流式提取到目标路径的 `.menu-migrating-<token8>.part` → 校验大小/SHA → `fs.fsyncSync` → 原子 `renameSync`；每个目标目录前检查可用空间 `expected + 32MiB`；自定义文件夹失败/不存在时保留原回退 `migrated-folders/<kind>` 与 `fallbackFolders` 记录。
- **大条目防爆**：DEFLATE 仅允许 `csize <= 64MiB && usize <= 256MiB`；STORED 按 4MiB 分块随机读；所有条目先校验后恢复。
- **进度**：导出/校验/恢复节流 `~400ms` 回传 `onMigrationArchiveProgress`。

### 2.3 Android 端（`MigrationZip.java` + `MainActivity.java`）
- 新增纯 Java `MigrationZip.java`：
  - `Writer`：`RandomAccessFile` 顺序写 STORED，流式计算 CRC32 + SHA-256，写完 seek 回填本地头 CRC；自动 ZIP64 本地头/中央目录/结尾；`addBytes/addFile/addStream`。
  - 读取：`RandomSource`（`ChannelSource` 基于 `FileChannel` 随机读；`RafSource` 回退）；`readCentral` 解析 classic/ZIP64；`verifyEntry`/`extractEntry` 使用 `processEntry` 按 4MiB 分块流式 STORED（DEFLATE 仅小条目且限 `csize <= 64MiB`、输出 `<= 256MiB`），返回 SHA-256；支持进度字节回调。
- `MainActivity.java`：
  - 导出：`exportMigrationArchiveInternal` 扫描媒体/默认备忘/全部 SAF 自定义文件夹（上限 50000 文件 / 单文件 100GiB / 总 120GiB），检查缓存目录可用空间，使用 `MigrationZip.Writer` 写 `backup.json → 文件 → manifest.json`。
  - 导入：`pickAndStageMigrationArchive(Uri)` 优先 `openFileDescriptor + dup + FileChannel` 随机读源 URI（不复制整包、不落临时目录），仅不可 seek 时回退缓存临时文件；随后读中央目录/manifest/backup、校验路径安全/清单完整性/大小上限，并逐条 `verifyEntry` 流式校验 SHA-256/CRC32。
  - 恢复：`commitMigrationArchiveInternal(token)` 逐文件恢复；内部 media/memo 写 `.menu-migrating-*.part` 并校验后 rename；自定义 SAF 文件夹通过 `openTreeFileStream` 直接流式写目标 URI（零本地临时副本），失败回退内部迁移目录。
  - 进度：`sendMigrationProgress(phase, done, total, current)` 经 `notifyJsOnUi` 回传 `onMigrationArchiveProgress`。

## 3. 本次压力与回归验证

- `tests/storage-sparse-test.mjs`：真实稀疏文件 70GiB 视频 + 30GiB 文档 = **100GiB**，验证逻辑大小、头尾读取、物理占用 <1GiB、目录扫描与清理。
- `tests/sim-device/storage100-3125.mjs`：22 项（100GiB 库汇总、单文件 100GiB / 100GiB+1B 边界、120GiB 总量边界、50000 文件上限、空间预算、TB 格式、进度文本与 `migrationWaitOnce` 心跳重置超时）。
- `tests/desktop-migration-native-test.mjs`：32 项（新增 ZIP64 头字段断言、Python `force_zip64` 归档跨端恢复、强制 ZIP64 阈值 Java `MigrationZipRoundtrip` 单测 + Python 校验）。
- 真 **4.2GB 单文件 ZIP64** 实测：
  - 桌面 Node 写入 → Node 读取校验 SHA-256 → Python `zipfile` 读中央目录并完整读取 4.2GB；
  - Java `MigrationZip.Writer` 写入 → Java 读取校验 SHA-256 → Python `zipfile.testzip()` 全包 CRC 校验。

## 4. 复现命令

```bash
# 前端 100GiB 容量/心跳回归（需要无头 Chromium，由总运行器启动）
HEADLESS_ONLY=x.mjs node tests/run-headless-tests.mjs
# 或只跑新套件
HEADLESS_ONLY=storage100-3125.mjs node tests/run-headless-tests.mjs

# 100GiB 稀疏文件压力（总运行器最后也会自动执行）
node tests/storage-sparse-test.mjs

# 桌面迁移 + ZIP64 跨端单测
node tests/desktop-migration-native-test.mjs
```