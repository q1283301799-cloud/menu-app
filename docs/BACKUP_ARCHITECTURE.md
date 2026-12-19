# 备份、网盘与跨设备恢复（v3.101）

> 对应需求：`百度网盘优先_全量备份与跨设备恢复_完整开发需求.txt`
> 日期：2026-12-18

## 1. 现状审计

### 业务数据

全部业务数据位于 WebView `localStorage` 的 `state` / `appCfg` 中，完整备份包含：

- 菜品、分类、菜单计划、标签、图谱边、收藏、历史、剩菜
- 烹饪日记（v3.100 起统一新旧字段）
- 身体记录、饮食事件、采购/丢弃记录
- 库存、购物、家庭档案、店铺/游戏配置
- 书库正文（IndexedDB `bookContent`）与自定义音乐数据（IndexedDB `musicData`）

### 媒体文件

| 媒体 | 位置 | 业务关联 |
|---|---|---|
| 日记照片 | 应用私有 `menu-media/images/<name>`，经 `/media/images/` 暴露 | `diary[].photos[]` |
| 菜品图片 | 同上 | `dishes[].images[]` |
| 图片墙 | 同上 | `wallImages[]` |
| 本地菜品视频 | `menu-media/videos/<name>`（若存在本地 URL） | `dishes[].video.url` |
| 书籍正文 | IndexedDB | `books[].id` |
| 音乐数据 | IndexedDB | `music[].id` |

## 2. 已实现（v3.101）

### 2.1 文件清单与备份格式 v5

完整备份（`menu-full-backup`）新增：

- `mediaFiles[]`：`{name, mime, type, relativePath, module, recordId, data}`，原文件 Base64。
- `manifest`：
  - `schemaVersion`
  - `backupVersion`（`v<应用版本>-<时间戳>`）
  - `files[]`：`fileId / originalName / fileType / mimeType / module / recordId / originalFolder / relativePath / fileSize / sha256 / encryptedObject / backupVersion / status`
- `mediaSummary`：总引用、已包含、跳过、字节数、按类型统计。
- 旧字段 `photoFiles` / `photoSummary` 继续写入，兼容 v3.100 恢复逻辑。
- 每个文件 `fileId` 由 `module + recordId + relativePath` 稳定哈希生成；SHA-256 为文件字节哈希。
- 媒体上限：单个 12MB，单次备份总量 80MB；超限写入 `skippedReasons`，不静默丢弃。

### 2.2 恢复与业务关联

`applyFullBackup()`：

1. 校验 checksum / 文件清单。
2. 媒体先写回应用内目录：`restoreMediaFile(folder, name, base64)`，按 images/videos/audio/documents 分类。
3. 可选复制到用户选择的公共目录（SAF 目录树），路径保持 `图片|视频|音频|文档 / 原始分类 / 文件名`。
4. 再恢复 IndexedDB 书库/音乐、`state`、`appCfg`。
5. 失败时回滚内存 state/appCfg；媒体写入失败会统计并提示需处理数量。

业务 URL 仍指向应用内 `/media/...`，恢复后菜品、日记、图片墙关联自动恢复；公共目录是供系统文件管理器访问的额外副本。

### 2.3 公共目录（SAF）

Android 原生新增：

- `chooseRestoreTree()`：`ACTION_OPEN_DOCUMENT_TREE`，持久化读写权限。
- `getRestoreTreeName()` / `getRestoreTreeUri()` / `clearRestoreTree()`。
- `saveRestoreFile(relativePath, base64)`：按相对路径自动创建目录并写入文件。
- `restoreMediaFile(folder, name, base64)`：写回应用内媒体目录。

WebView 设置 → 数据 → 跨设备恢复选项：

- 选择/清除公共恢复目录。
- 「恢复时同时复制媒体到公共目录」开关。
- 未选择公共目录时仅恢复应用内数据。
- 恢复前明确提示会替换当前数据；恢复前自动快照。

### 2.4 备份版本与历史

- 每次完整备份生成 `manifest.backupVersion`。
- `appCfg.backupHistory` 保存最近 10 条完整备份记录：时间、文件名、大小、媒体数量、跳过数量、书库/音乐数量。
- 设置页展示最近一次完整备份摘要（仅记录，不保存备份文件本体）。
- 云备份/WebDAV 上传复用同一 `manifest` 和 `mediaFiles`。

### 2.5 网盘状态（如实说明）

| 网盘 | 状态 | 说明 |
|---|---|---|
| 百度网盘 | **未接入** | 缺少开放平台 AppKey/Secret、开发者审核与 OAuth 权限；未实现真实 API 授权/上传/下载，不显示虚假成功。 |
| 夸克网盘 | 系统分享方式可用 | 通过系统分享/文件选择器保存完整备份，非官方 API。 |
| WebDAV | 可用 | 保留原有 AES-GCM + PBKDF2 加密备份/恢复；上传带 JS 互斥锁。 |
| 本地文件/SAF | 可用 | 完整备份 JSON 导出与恢复。 |

「网盘管理」卡片提供「接入条件」弹窗，列出百度开放平台所需步骤；在配置真实凭据前不会启用虚假百度上传按钮。

## 3. 百度网盘正式接入前置条件

1. 在百度网盘开放平台创建应用，获得 AppKey / SecretKey，并完成开发者认证与应用审核。
2. 申请文件读写、上传、下载、列表、删除等实际权限，确认账号可用能力与配额。
3. 配置官方 OAuth 回调；Access Token / Refresh Token 由 Android 原生层安全存储。
4. 核实并实现：授权、刷新、用户信息、创建目录、文件列表/信息、简单上传、分片上传、下载授权、删除、限流与错误码。
5. 通过真实账号上传、下载、跨设备恢复验收后，才能标记为「已接入」。

禁止：模拟登录、抓取网页私有接口、盗用 Cookie、保存明文密码、用模拟进度冒充上传。

## 4. 已知限制

- 百度网盘官方 API 尚未接入（无凭据/未审核）。
- 云端备份版本列表、分片上传、断点续传、后台任务未实现；当前完整备份为单 JSON 文件。
- 增量去重未实现；每次完整备份包含全部媒体。单文件 12MB、单次 80MB 上限。
- 视频仅打包本地 `/media/videos/` URL；外链视频不会下载进备份（记录为跳过）。
- 音频通过 IndexedDB `musicData` 备份；书库通过 `bookContent` 备份。
- 公共目录恢复依赖 Android SAF；不同厂商文件管理器行为可能不同。
- 恢复期间需保持应用前台；大备份可能耗时较长。
- 完整备份本地导出不加密；WebDAV 上传使用原有加密。建议把含照片的备份保存到可信位置。
- 未在真实设备上完成 SAF 写入与跨设备恢复验收；当前通过模拟测试、Java 编译、静态检查验证。

## 5. 测试

- `tests/sim-device/sim-test.mjs`：23 项通过
- `tests/sim-device/bugfix-regression.mjs`：18 项通过（含 manifest、媒体打包、恢复接口静态检查）
- `scripts/selfcheck.ps1`：通过

## 6. 数据迁移打包（v3.110 新增）

「完整备份（JSON）」与「数据迁移（ZIP）」是两套互补能力：

- 完整备份 JSON：单文件，媒体以 Base64 内嵌（受单文件 12MB/总量 80MB 限制），适合小体量云端/WebDAV 备份。
- 数据迁移 ZIP：标准 ZIP，业务数据在 `backup.json`（不含媒体 Base64），所有文件以原始字节存放在：
  - `files/media/...`：应用媒体根目录全部文件（图片/视频/音频/文档/PDF书页/字体/迁移文件夹等）；
  - `files/memos/...`：默认备忘录目录；
  - `files/folders/<kind>/...`：所有已选择的自定义文件夹（`backup/export/video/image/memo/download/books/music/font/body/restore`）。
  - `manifest.json`：`MENU_MIGRATION_ARCHIVE`、formatVersion 1、导出平台/版本/时间、`counts`、`folders`、`skipped`、`files[{path,size,sha256}]`。
- 上限（v3.125 起）：单文件 100GiB、总原始 120GiB、最多 50000 个文件（跳过超限项并写入 `skipped`）；自动跳过已有迁移包/临时文件避免递归打包。三端常量一致：JS `STORAGE_MIGRATION_MAX_FILE/TOTAL/FILES`、桌面 `main.js`、Android `MainActivity`。
- 大容量格式（v3.125 起）：写入端在单文件/偏移超过 4GiB、或条目数超过 65535 / 中央目录超过 4GiB 时自动使用 ZIP64（本地头 0xFFFFFFFF + 0x0001 extra、24B 数据描述符、ZIP64 中央目录 extra、ZIP64 EOCD + locator）；≤8MiB 条目用 DEFLATE(8)，>8MiB 用 STORED(0)。读取端支持 classic + ZIP64，DEFLATE 仅用于 `csize ≤ 64MiB && usize ≤ 256MiB` 防 ZIP 炸弹，大条目一律 4MiB 分块流式 STORED 读写。
- 导入（v3.125 起）：原生选择 ZIP → 只读中央目录/manifest/backup 并流式全量校验大小/CRC32/SHA-256（桌面零暂存目录；Android 基于 `FileChannel` 随机读源 URI，不复制整包、不落 100GB 临时副本）→ 前端二次确认 + `verifyBackupIntegrity` 校验 `backup.json` 校验和 → 逐文件流式写回（桌面先写目标目录 `.part` 再校验后原子 rename；Android 自定义文件夹直接流式写入 SAF URI，失败才回退内部迁移目录）。
- 空间预检：桌面导出前校验目标目录可用空间 ≥ `总大小 + max(256MiB, min(2GiB, 0.5%))`；桌面恢复对每个目标目录检查 `expected + 32MiB`、Android 对内部媒体/默认备忘目录检查 `expected + 32MiB`，不足时提前报中文错误，不会写到一半失败。
- 进度与超时（v3.125 起）：原生每 400–500ms 回传 `onMigrationArchiveProgress {phase:'export'|'verify'|'restore', done, total, current}`；JS `migrationWaitOnce()` 空闲超时 15 分钟，每次收到进度都会重置计时器，并实时显示百分比与当前文件。
- 互认：Android 与 Windows 共用标准 ZIP/ZIP64（UTF-8 文件名、deflate/stored、数据描述符），可双向导入；不兼容加密 ZIP 或分卷 ZIP。
- 失败清理：Android 取消/失败关闭随机读源并删除回退缓存临时文件与 `.part`；桌面取消/提交/超时只清会话（`dir` 为空，无 raw 暂存目录），超过 2 小时的旧会话自动清理。
- v3.111 修复：导入前的二次确认弹窗点击遮罩或按 Esc 关闭时，现会正确按“取消”处理并调用 `cancelMigrationArchive(token)`、恢复按钮和 `migrationBusy`，不再出现界面永久锁死；回归测试覆盖于 `tests/sim-device/migration-test.mjs`。
- v3.112 修复：`migrateAndValidate()` 的 `memos` 截断上限由 200 提升到 50000，消除大规模数据（如 16000 条备忘）导入/重载后大部分备忘丢失的问题；全量备份/迁移校验保留完整备忘并在测试中验证 16000 条往返一致。归档上限仍为 2GiB/单文件、约 3.8GiB 总量、6000 文件，前端 `summaryStorageLibrary()` 仅用于迁移前预判与提示，实际打包与校验仍以原生 ZIP 层为准。
- v3.113 补充：`buildBackupData()` / `applyFullBackup()` 与迁移备份纳入 `diary`（烹饪日记）和 `wallImages`（成果墙上传记录）；`backupMediaRefs()` 分别从日记照片（`图片/日记`）与成果墙图片（`图片/成果墙`）收集待打包媒体；`normalizeMediaStateUrls()` 同步修复这两类媒体 URL。
