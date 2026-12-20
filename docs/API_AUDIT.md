# API 接口审计与功能扩展（v3.102）

> 对应需求：`现有软件_API接口审计与功能扩展_完整工作流.txt`
> 日期：2026-12-18
> 说明：以下为当前源码审计与本次实现范围；标注“待真机验收/计划中”的能力不视为已可用。

## 1. 审计方法

- 重新检查当前 `D:\菜单\MenuApp` 源码、`MainActivity.java`、`index.html`、`menu-modules.js`、`api-center.js`。
- 自动提取 `@JavascriptInterface` 方法 92 个。
- 检查主脚本中的外部 URL、原生桥接入口、定时器、P2P 入口、WebDAV、局域网同步、更新流程。
- 本次审计为静态源码审查；未做完整 DEX 反编译与真机端到端验收。

## 2. AndroidBridge 方法清单（按能力分组）

### 文件与媒体
`saveFile`、`saveFileEx`、`openExportFolder`、`openDownloadFolder`、`getDownloadDir`、`pickFolder`、`getFolderName`、`clearFolder`、`pickImage`、`getImageDir`、`getVideoDir`、`openVideo`、`openVideoDir`、`getVideoStorageInfo`、`pickVideo`、`importVideoData`、`deleteVideo`、`cancelVideoImport`、`importImageData`、`renameImage`、`moveImage`、`deleteImage`、`saveWallPhoto`、`saveDiaryPhoto`、`restoreImageFile`、`restoreMediaFile`、`chooseRestoreTree`、`getRestoreTreeName`、`getRestoreTreeUri`、`clearRestoreTree`、`saveRestoreFile`、`pickPdfBook`、`cancelPdfImport`、`deletePdfBook`、`deleteBookFile`、`pickMusicFolder`、`deleteImportedMusic`、`cancelMusicImport`、`pickFontFolder`、`refreshFontFolder`、`listImportedFonts`、`pickAlarmSound`、`pickAlarmFile`、`getAlarmSoundName`、`clearAlarmSound`。

### 网络、同步与备份
`webdavUpload`、`webdavDownload`、`startLanSync`、`stopLanSync`、`updateLanSyncData`、`getLanSyncPending`、`startP2PMagnet`、`pickTorrentP2P`、`pickTorrentFile`、`openMagnet`、`cancelP2P`、`getP2PDir`、`downloadFile`、`cancelDownload`、`saveBackupToDocument`、`shareBackupToCloud`。

### 更新
`fetchUpdateJson`（受限白名单）、`fetchExternalJson`（新增，受限白名单）、`downloadUpdate`（新增 SHA-256 期望值参数）、`installUpdateApk`、`getAppVersion`、`getDeviceAbi`。

### 设备与系统
`getHardwareInfo`、`getMemoryInfo`、`clearCache`、`getLocaleState`、`setAppLocale`、`getMediaVolume`、`setMediaVolume`、`adjustMediaVolume`、`vibrate`、`speakText`、`stopSpeakText`、`setKeepScreenOn`、`startCookingAlarm`、`stopCookingAlarm`、`playAlarmSound`、`stopAlarmSound`、`startCompass`、`stopCompass`、`startAltimeter`、`stopAltimeter`、`refreshAltitude`、`exitApp`、`saveMemo`、`deleteMemo`、`getMemoDir`。

## 3. 外部域名与用途

| 域名 | 用途 | 凭证 |
|---|---|---|
| `api.github.com` | Release 更新检查 | 无（公开 API） |
| `github.com` / `objects.githubusercontent.com` | Release APK 与 SHA256SUMS 下载 | 无 |
| `gh-proxy.com` / `ghproxy.net` / `gh-poxy.net` / `ghfast.top` / `github.moeyy.xyz` | 更新下载备用镜像 | 无 |
| `world.openfoodfacts.org` | 食材搜索、条码查询（新增） | 无；遵守 ODbL 与使用条款 |
| 用户配置的 WebDAV 地址 | 加密备份上传/下载 | 密码仅存内存输入框，不写入普通配置/日志 |
| 局域网设备地址 | 手动迁移/同步 | 配对 Token，仅局域网 |
| `www.themealdb.com`（白名单预留） | 未来菜谱 API | 本版未调用 |

## 4. 凭证与安全检查

- 未发现硬编码的 API Key、Token 或密码。
- WebDAV 密码不写入 `appCfg`；只从输入框读取，用于当次请求；日志不记录密码或 Base64 数据。
- 更新仅允许 HTTPS 白名单主机；新增 SHA-256 校验与 APK 签名/包名/版本校验，失败拒绝安装。
- 外部营养请求仅允许白名单 HTTPS 域名；不发送日记、备份、设备标识等私人数据。
- `syncAuto` 默认关闭；只有用户勾选后才每 5 分钟自动上传，且可在 API 管理中心停用 WebDAV。
- P2P 仅用于用户有权内容；界面提示 IP 暴露风险；不用于日记/备份传播。
- 未接入百度 OAuth；无模拟登录、Cookie 盗用或私有接口抓取。

## 5. 功能分类：已实现 / 待验证 / 计划中

### A. 代码已实现并可定位

- GitHub Release 检查、更新日志展示、ABI 选择、镜像回退、下载进度、安装入口。
- 本次新增：更新资产 SHA-256 强制校验、APK 签名与包名/版本校验、校验失败拒绝安装。
- WebDAV 加密上传/下载/恢复、上传互斥锁、完整性 checksum。
- 局域网 HTTP 数据交换、增量实体与删除标记、手动同步。
- P2P 磁力/种子文件入口与下载任务（原生 libtorrent4j）。
- 备份/恢复：媒体清单、照片原文件、SAF 公共目录恢复（v3.101）。
- 本次新增：独立“API 管理中心”、每服务启停与调用统计/日志、真实状态展示。
- 本次新增：Open Food Facts 食材搜索、条码查询、本地营养库、手动录入、菜品营养估算（明确标记估算）。
- 本次新增：外部请求超时、错误处理、失败降级；营养 API 失败不阻断菜品管理。

### B. 有入口但需真机验证

- 更新下载后的签名校验与系统安装流程（编译通过，待真机）。
- 公共目录 SAF 恢复与跨设备恢复。
- WebDAV 与镜像网络在真实网络环境下的稳定性。
- 局域网媒体文件传输、二维码配对、冲突预览：现有能力以文字数据为主，媒体未完整覆盖。
- P2P 下载速度/节点/暂停恢复等细节取决于 libtorrent4j 实际回调。

### C. 尚未实现 / 计划中

- 百度网盘官方 OAuth 与上传下载（无 AppKey/Secret/审核权限）。
- 菜谱数据库 API 与一键导入（TheMealDB 白名单已预留，本版未调用）。
- AI 菜谱助手（无用户密钥/服务端代理；不伪造成果）。
- 统一 ApiManager 的完整接口（当前 API 管理中心 + 各功能调用封装；未做请求队列/断点续传/取消令牌）。
- WebDAV 分片上传、断点续传、云端版本列表（单 JSON 上传 + 本地备份历史）。
- 局域网二维码配对、媒体分块传输、冲突可视化。
- P2P 资源包导入格式、主题/字体/菜谱包导入。
- 稳定版/测试版更新通道切换（当前 `/releases/latest` 稳定版）。

## 6. API 管理中心

设置 → **API** 标签页：

- 列出 8 个服务：软件更新、WebDAV、局域网、P2P、食材营养、菜谱数据库、AI 助手、百度网盘。
- 每个服务显示：名称、类型、分组、真实状态、成功/失败次数、最近错误。
- 可停用/启用：软件更新、WebDAV、局域网、P2P、食材营养；计划中/未接入服务不可启用。
- 测试/打开按钮：执行真实检查或打开对应管理位置；未接入服务不提供假测试。
- 调用日志：仅服务名、成功/失败、简短错误，最多 50 条，不记录密码/Token/备份内容。
- 停用更新后，检查更新被阻止；停用 WebDAV 后同步上传被阻止；停用营养后查询被阻止。
- 单服务失败不会阻塞菜品、日记、游戏、本地备份等核心功能。

## 7. 营养查询说明

- 数据源：Open Food Facts 公开 API（`/cgi/search.pl`、`/api/v2/product/{code}.json`）。
- 字段：每 100g 热量、蛋白质、脂肪、碳水、膳食纤维、钠。
- 支持保存到 `state.nutritionLibrary`（最多 300 条），参与完整备份。
- 菜品估算：按菜品食材名匹配本地食材库，解析克数/千克/斤/两/ml，按份数折算；未匹配会列出。结果为估算值。
- 离线/失败：提示错误，可重试或手动录入；不影响菜品管理。

## 8. 已知限制

- 上述 B/C 类未完成项未声称已可用。
- 营养数据库数值来自用户查询结果与手动录入；不同品牌/加工方式差异较大，估算不构成营养建议。
- 更新签名校验使用 `GET_SIGNATURES` 兼容路径，待真机验证；如未来发布签名变更，需提供迁移说明。
- 更新通道仅稳定版；不支持预发布通道。
- API 日志仅保存在本机 `appCfg`，未上报。
- 未实现全局请求取消、断点续传；同一 URL 的并发查询已在 v3.104 用回调队列串行化。

## 9. 测试结果（v3.102）

- 模拟实机：23 项通过
- 回归/API 测试：26 项通过
- selfcheck：PASS
- APK：versionCode 123 / versionName 3.102

## 10. v3.104 合并修复

- 营养份量解析（个/只/杯/把/勺/滴与单件重量）；适量/几滴单列未计入；每份取整
- 营养库备份/恢复清洗、手动录入 clamp、缺 per100 容错
- WebDAV 手动上传/下载、局域网、P2P 入口均受 API 开关控制；更新已是最新记录统计；auto 下载沿用成功线路
- 更新响应 2MB 上限；下载流清理与半截 APK 删除；授权返回自动继续安装
- LocalServer 端口重试与 + 号安全解码；file:// 回退明确提示
- 同 URL 外部查询并发队列
- 测试：40 项回归 + 23 项模拟实机通过

## 11. v3.105 加固与精简

- 更新/外部查询：`openChecked` 手动跟随 HTTPS 重定向（≤5 跳），每跳复验协议与主机白名单；不再使用不校验跳转目标的 `setInstanceFollowRedirects(true)`
- 更新白名单补全 `release-assets.githubusercontent.com`；外部查询 UA 升到 `MenuApp/3.105`
- 营养查询：本地缓存 7 天/40 条（key `menu-off-cache-v1`）；JS 超时 25s 对齐原生 9s 连接 + 12s 读取；`energy_100g`(kJ) 与 `salt_100g` 回退换算
- 营养估算匹配：精确同名 > 词尾包含 > 词头包含 > 普通包含 的评分规则
- 设备同步：勾选自动上传但缺 WebDAV 密码时给出明确提示
- 图片墙：>60 张时说明预览区仅显示前 60 张、保存全部为全部图片
- 构建/发版：build.ps1 同时同步 `menu-modules.js` 与 `api-center.js` 的 `?v=`；新增 `scripts/ci_check.py` 与 `.github/workflows/ci.yml`
- 测试：sim-test 23 项 + bugfix-regression 全部通过（见 tests/sim-device/README.md）

## 12. v3.106 五大功能修复

- 菜谱探索：按食材找菜品支持同义词规范化（番茄/西红柿、土豆/马铃薯/洋芋、香菜/芫荽）与多食材（全部命中）；回车即搜；`#graphDish` 绑定 onchange 且保留选中；手动关联写入 `toId` 并双向展示/删除；空态与无命中给出明确提示；相似度按规范化食材计算
- 两级标签：补齐 `.mini.on` 等样式使已选态可见；切换菜品保留选择；`组/标签` 与旧版裸标签互通；新增删除标签/删除标签组（确认后清理全部菜品）；新增标签校验格式与重名
- 烹饪展示墙：筛选按钮在模块加载时一次性绑定（空墙也能点）；上传成功自动切到「我上传的」；「全部保存」禁点防连发并显示 `保存中 i/N`，文件名追加序号防同秒重名；选目录后刷新 `#cookWallDirInfo`；空态区分「当前分类无图」与「还没有图片」
- 网盘/完整备份：`backupPhotoName` 识别根目录视频 `/media/v_xxx.mp4`；单文件上限提升到 32MB（总量 80MB）；备份摘要（含视频数/跳过原因）回显到网盘页；PDF 图片书逐页（≤500 页）纳入媒体清单并在恢复时写回 `pdfbooks/<pdfId>/`；不再丢弃 `pdf-images` 书籍、不再截断书籍正文；补全 `diet` 与回收站照片/视频；恢复后视频重写到 `/media/videos/` 并归一化本机媒体 URL 到当前 origin；WebDAV 合并模式恢复媒体/书库/音乐与扩展列表
- 并行烹饪调度：新增 `schedElapsed` 统一计算进度（暂停不再归零、完成态所有任务显示完成）；时间轴按 start offset 排序并高亮进行中；按钮文字/禁用随状态同步；存在未完成调度时阻止覆盖；选菜提示与残留选择清理
- Java：`restoreMediaFile` 支持 `pdfbooks/<id>` 子目录；`deleteVideo` 兼容 `videos/` 前缀；`saveFile` 的 MediaStore MIME 改用 `mimeFor`
- 测试：sim-test 23 项 + bugfix-regression 71 项（新增 19 项 v3.106 断言）全部通过；ci_check PASS

## 13. v3.107 功能精简：移除菜谱探索与两级标签

- 菜品页移除「菜谱探索」「标签工具」两个二级入口及对应卡片（相似菜品/关系图/按食材找菜/手动关系与替代食材；两级标签组与标签管理）
- `menu-modules.js` 移除 recipe graph 与 tag manager 整段逻辑、事件绑定、二级面板渲染分支、卡片迁移、导出钩子；同步实体 `SYNC_ENTITIES` 与 WebDAV 合并列表移除 `tagGroups`/`graphEdges`
- `index.html` 移除 `#graphCard`/`#tagCard` 等 DOM、仅这两项使用的 `.tag-cell/.tag-x` 样式；`DEF`、数据归一化、自动备份/完整备份读写、恢复与同步字段移除 `graphEdges`、`tagGroups`（旧数据/旧备份中残留字段自动忽略）
- 保留菜品普通标签 `dish.tags`（逗号分隔或历史「组/标签」文本原样显示）以及菜品/日记搜索、筛选等既有能力
- 版本升至 v3.107（versionCode 128），测试改为验证「已移除且基础标签保留」；ci_check 通过

## 14. v3.108 功能精简 + Windows 桌面版

- 删除「烹饪展示照片墙」：工具页 `cookWallCard`、`#wallShortcut`、`state.wallImages`、`collectCookWall/renderCookWall/updateCookWallDir`、原生 `saveWallPhoto/onNativeWallPhoto`；外观页「图片墙」保留但只收集菜品图片与背景图
- 删除「烹饪日记」：顶部日记页与 `#diaryCard`、`state.diary`、日记模型/草稿/照片/渲染/完整日记页、`saveDiaryPhoto/onNativeDiaryPhoto`、回收站日记条目、同步实体 `diary` 与备份字段；旧数据/旧备份中的日记与 `wallImages` 自动忽略
- 并行调度完成改为直接写入 `state.cookHistory` 并更新菜品 `cookCount/lastCookedAt`；统计页平均分改为菜品评分均分
- 新增 `desktop/`：Electron 主进程在 `127.0.0.1` 随机端口托管 `android/app/assets` 与 `userData/media`（支持 Range），`preload.js` 注入 `window.AndroidBridge`（`isDesktop:true`）
- 桌面桥接实现：设备/目录/存储与硬件信息、文件夹选择回调、图片选择/迁移/改名/移动/删除、视频选择/迁移/删除/打开、文件保存（系统下载或自选目录）、完整备份另存/网盘目录另存、媒体恢复与恢复目录、备忘录保存/删除、WebDAV 上传/下载（复用系统 `curl`，仅 http/https，100MB 上限）、GitHub 更新与 Open Food Facts/MealDB 白名单请求（`net.fetch`，限制重定向白名单与 2MB 响应）、缓存清理、语言状态、全局外链拦截与单实例锁
- 桌面端未实现 Android 专属能力（应用内 APK 更新安装、局域网/ P2P、指南针/海拔、系统铃声、原生音乐/字体/PDF 选择器）；前端检查到方法不存在时走既有降级提示或网页提示音/语音合成
- 更新检查：桌面版发现新版本时弹出发布说明并提供「前往下载」打开 EXE/Release 页面；构建信息与硬件信息展示 Windows 桌面版信息
- CI 增加 `desktop/main.js`、`desktop/preload.js` 语法检查和桌面版本一致性校验

## 15. v3.109 功能精简 + 页面美化 + 桌面排版

- 删除「回收站」：移除 `#trashCard`、`state.trash`、`mmTrashPut/renderTrash`、恢复/清空事件、备份/完整备份/同步合并字段、诊断统计与数据安全计数。
- 删除「菜谱版本历史」：移除 `#versionCard`、`state.dishVersions`、`mmSaveDishVersion/renderVersions`、保存版本快照。
- 删除行为改为永久删除：菜品删除确认后调用 `cleanupDishMedia` 清理未被引用的本机图片/视频并从所有菜单移除；备忘删除确认后先调用原生 `deleteMemo`，失败则保留记录并提示，成功后再移除本地记录。
- 旧数据/旧备份兼容：`migrateAndValidate` 不再输出 `trash/dishVersions`，旧字段自动丢弃；备份与恢复流程不再读写这些字段。
- 桌面排版：新增 `@media (min-width:900px)` 响应式布局规则与设置面板 `settings-wide` 跨列标记；桌面端 1260px 容器、单行吸顶导航、工具双列、三餐三列、设置居中大面板与分栏面板。

## 16. v3.110 数据迁移打包（手机/电脑通用 ZIP）

- 新增前端数据设置「数据迁移」卡片：`#migrationCard`、`#migrationExport`、`#migrationImport`、`#migrationInfo`；`buildFullBackupData({migration:true})` 生成不含媒体 Base64 的完整 `backup.json`（`migration.format = MENU_MIGRATION_ARCHIVE`，仍带 checksum），`applyFullBackup(data,{mediaAlreadyRestored:true,restoredFiles})` 在原生文件恢复后应用业务数据。
- 统一 ZIP 结构：`backup.json` + `files/media/...` + `files/memos/...` + `files/folders/<kind>/...` + `manifest.json`（`magic/formatVersion/appVersion/versionCode/platform/exportedAt/archiveName/backupFile/counts/folders/skipped/files[path,size,sha256]`）；`kind` 覆盖 backup/export/video/image/memo/download/books/music/font/body/restore。
- AndroidBridge 新方法：`exportMigrationArchive(backupJson, metaJson)` → `onMigrationArchiveExported`；`pickMigrationArchive()` → `onMigrationArchivePicked(summaryJson, backupJson)`；`commitMigrationArchive(token)` → `onMigrationArchiveCommitted(resultJson)`；`cancelMigrationArchive(token)`。Android 与桌面 `preload.js` 均实现同名方法。
- Android 原生：`ZipOutputStream` 导出到备份 SAF 目录或 `Download/MenuMigration`（MediaStore Q+ / 外部下载旧版）；`ZipInputStream` 解压到缓存，校验 `manifest.json`、`backup.json`、路径安全、清单完整性、文件大小与 SHA-256；提交时覆盖写回应用媒体、默认备忘录与自定义文件夹，目标未配置对应文件夹时回退 `media/migrated-folders/<kind>`（memo 回退默认 memoDir）；清理过期暂存目录。
- Windows 桌面原生：Node + zlib 实现标准 ZIP 写入/读取（数据描述符、UTF-8 文件名、CRC32、SHA-256）；保存对话框先写 `.part` 再替换；打开对话框解压到 `userData/temp/migration-import-<token>`，拒绝 ZIP64/未知路径/重复清单/清单外文件/越界路径；提交后通过 `notifyJs('onMigrationArchiveCommitted', ...)` 通知前端并清理暂存。
- 上限（v3.125 起）：单文件 100GiB / 总原始 120GiB / 50000 文件（三端一致）；导入无整包解压上限，改为逐条流式校验并检查目标磁盘可用空间；超过上限跳过并在 manifest `skipped`（最多列 300 条）与界面提示。
- 测试：`tests/sim-device/migration-test.mjs`（15 项）、`tests/desktop-migration-native-test.mjs`（v3.125 扩至 32 项，含 ZIP64 头字段、Python force_zip64 跨端恢复、Java `MigrationZipRoundtrip` 经典/强制 ZIP64/损坏检测单测）、`tests/sim-device/storage100-3125.mjs`（22 项），另见 `docs/STORAGE-100GB-v3.125.md`。

## 17. v3.111 弹窗可靠性与跨平台测试流程

- 修复 `openModal()/closeModal()/confirmDanger()`：新增 `modalOnDismiss` 回调，点击遮罩、按 Esc 或触发关闭时若存在该回调会先调用（确认弹窗因此 resolve `false`），避免迁移导入等异步操作永久停留在 busy 状态；打开弹窗时给 `body` 加 `modal-open` 锁定背景滚动，关闭时移除。
- Esc 关闭优先级：`#modal`（触发确认取消）→ 设置面板 → 书库；迁移导入确认弹窗被遮罩/Esc 取消时同步调用 `cancelMigrationArchive(token)` 并恢复按钮。
- 可访问性：`#addBtn/#minus/#plus/#musicPrev/#musicNext` 增加 `aria-label` 与 `title`；语言选择首次提示改为中性 `.lang-note`。
- 响应式排版：移动端/平板导航 `repeat(5,minmax(0,1fr))` 形成 5×2 均衡网格，`>=900px` 保持单行 8 项；`.rand-fields` 在移动端为 2×2、桌面端为 4 列网格。
- 自动化：新增 `tests/run-headless-tests.mjs`（跨平台总运行器）与 `tests/sim-device/ui-audit.mjs`（12 项 UI/排版/无障碍/弹窗审计）；`migration-test.mjs`、`stress-test.mjs` 各扩至 16 项；`.github/workflows/ci.yml` 纳入无头浏览器与桌面原生迁移测试。

## 18. v3.112 大规模数据与存储稳定性

- `MEMO_PAGE_SIZE = 60`：`renderMemos()` 分页渲染 `.memo-card`，新增 `.memo-list-summary`（共 N 条/已显示 M 条）与 `.memo-more-bar`（`#memoLoadMore`，显示剩余条数）；筛选/搜索键变化重置 `memoRenderLimit`；新增 `[data-memo-more]` 点击加载下一批 60 条。
- 修复 `migrateAndValidate()` 备忘截断上限 `slice(0, 200)` → `slice(0, 50000)`；16000 条备忘可完整备份、恢复、重载并保持总数。
- `saveNow()` 记录 `saveLastBytes` / `saveLastDurationMs`；应急精简路径（safeLS 配额失败后裁剪 `cookHistory ≤ 300`、`dietEvents ≤ 500`）写入成功时同样累计 writeCount / lastBytes / lastDuration；诊断面板与 `exportDiagnostics()` 新增“最近保存 X/Yms”。
- 新增 `STORAGE_MIGRATION_MAX_FILE = 2GiB`、`STORAGE_MIGRATION_MAX_TOTAL = 3.8GiB`、`STORAGE_MIGRATION_MAX_FILES = 6000`；`storageEntryKind(entry)` 区分 video / document / other；`summarizeStorageLibrary(entries)` 返回分类数量与字节、超大文件列表、迁移 eligible/skipped 预测；`storageBudgetCheck(requiredBytes, freeBytes)` 返回 `sufficient / deficit / freePercent / message`。
- 测试：`tests/sim-device/stress-test.mjs` 重写为 160 项（16000 备忘、6000 次保存+序列化、6000 轮确认弹窗、60GB 视频 + 20GB 文档虚拟库 80GiB、配额耗尽与应急精简、桌面/移动端 UI 稳定性）；新增 `tests/storage-sparse-test.mjs` 10 项真实 60GiB+20GiB 稀疏文件存储测试并接入 `run-headless-tests.mjs`。

## 19. v3.113 手机端二级面板 / 烹饪日记 / 菜品成果展示墙

- 二级面板：移除 `view-subnav` 按钮的内联 `onclick="openToolPanel(...)"`；`relocateCard()` 将 `memoTodoCard` / `schedCard` / `leftoverCard` 移入对应视图并加 `.subpanel-card`；CSS 以 `.view > .subpanel-card{display:none}`、`.view.subpanel-on > .subpanel-card{display:block}`、`.view.subpanel-on > *:not(.view-subnav):not(.subpanel-card){display:none}` 控制内联切换；`initViewSubnavs()` 切换 `.subpanel-on` + `aria-pressed`；新增 `window.mmResetViewSubpanel(viewId)`，顶部主 tab 点击时重置其他视图与目标视图。
- 调控台：`openScheduler()` 在 `state.cookingSession` 无任务时打开 `#modal` 空态（说明 + 关闭 `#schedEmptyClose` + 去选择菜品 `#schedEmptyPick`），去选择时滚到 `#schedCard` 并聚焦首个菜品按钮；有任务保持原时间轴弹窗。
- 烹饪日记：`state.diary` 条目 `{id,date,title,dishId,dishName,cookTime,rating,content,photos[≤9],draft,sourceSessionId,createdAt,updatedAt}`；`#v-diary` 提供 `#diaryStats`、`#diarySearch`、`#diaryFilter`、`#diaryNew`、`#diaryList`；`openDiaryEditor(id)` 编辑器、`createDiaryDraft(dish, sessionId)` 调度完成草稿去重；照片经 `compressImage(f,1000,0.8)` 后走 `AndroidBridge.saveDiaryPhoto` → `window.onNativeDiaryPhoto(url)`，无桥接回退 dataURL。
- 成果墙：`state.wallImages` 对象 `{id,url,name,caption,date,dishId,dishName,createdAt}`（兼容旧字符串）；`collectAchievementItems()` 汇总 `upload/diary/dish`；`#v-wall` 提供 `#wallUploadBtn/#wallFile/#wallPickDir/#wallSaveAll/#wallDirInfo/#wallSearch/#wallFilter/#wallGrid`；上传经 `saveWallPhoto` 原生桥，选定 `nativeFolders.image` 时立即 `archiveWallItem` 另存并由 `saveFileEx(name,b64,'image')` 写入自定义目录；支持编辑、确认删除、预览与全部保存。
- 原生桥：Android `MainActivity.saveWallPhoto/saveDiaryPhoto` 写入 `images/` 前缀 `wall_`/`diary_` 并 `notifyJs("onNativeWallPhoto"/"onNativeDiaryPhoto", url)`；桌面 `main.js` 新增 `saveNativePhotoDataUrl` 与 `save-wall-photo`/`save-diary-photo` case，`preload.js` 暴露 `saveWallPhoto/saveDiaryPhoto`。
- 数据/同步：`DEF`、`migrateAndValidate()`、`buildBackupData()`、`applyFullBackup()`、`backupMediaRefs`（`图片/日记`、`图片/成果墙`）、`normalizeMediaStateUrls()`、配额精简、`renderDataSafety()` 均覆盖 `diary`/`wallImages`；`SYNC_ENTITIES` 与 `mergeSyncPackage` 合并列表加入 `diary`、`wallImages`。
- 测试：新增 `tests/sim-device/v3113-features.mjs` 26 项并接入 `run-headless-tests.mjs`（全套无头 160+10+... 通过，运行时异常 0）。

## v3.126 新增接口（存储容量总览）

- AndroidBridge：`requestStorageBreakdown()`（无参；异步回调 JS `window.onStorageBreakdown(json)`，json 为 `{ok,source:"android",total,free,truncated,categories:[{key,files,bytes}]}`，仅 Android 提供）。
- 桌面桥：`getStorageBreakdown()`（同步返回 JSON 字符串，`source:"desktop"`，桌面端及 Android 均实现；桌面 `preload.js` 映射 `get-storage-breakdown` sync IPC）。

## v3.127 接口变更（存储容量总览：异步/可取消/防过时结果）

- `AndroidBridge.requestStorageBreakdown(requestId)`：Android 与桌面均实现，传入字符串请求号；桌面 `preload.js` 映射异步 IPC `storage-breakdown`，主进程 `startDesktopStorageBreakdown(requestId)` 分块扫描完成后 `notifyJs('onStorageBreakdown', [json])`。回调 JSON 新增可选 `requestId`（原样带回）；旧实现不返回该字段时前端仍接受。
- 多次请求：旧扫描会被取消或丢弃；只有最新一次结果生效。前端 `window.__storageOverviewCache` 缓存原生结果 60 秒（`force` 刷新绕过），`window.__storageOverviewCache` 不保存 Web 回退结果。
- 桌面端保留 `getStorageBreakdown()` 同步接口用于兼容与单测（`storageBreakdownInfo()`），但预加载桥优先使用异步 `requestStorageBreakdown`。
- 桌面端新增 `atomicWriteFileSync(filePath, data, encoding)`：同目录临时文件 + `fsync` + `rename` 原子替换；用于桌面状态、备忘、导入媒体/照片、备份导出与迁移恢复。
- 扫描去重口径：桌面端 `desktopStorageScanPlan()`（媒体 → 默认备忘 → 自定义文件夹按 `DESKTOP_STORAGE_FOLDER_KINDS` 顺序；已被包含的目录跳过，父目录排除已接受子目录）；Android 端跨 SAF 文件夹共享 `scannedDirs` / `countedDocs`（键为 `authority|documentId`）。

## v3.128 新增/变更接口（菜品步骤配图）

- 数据字段：`dish.stepImages: string[]`，与 `parseTutorialStepTexts(d.steps)` 解析出的步骤序号对齐；空字符串表示该步未单独配图。`validateDish()` 允许 `data:image/` 与 `http(s)://`，最多 30 项，去除尾部空值；旧菜谱无此字段时按 `images.slice(1)` 顺序回退。
- 解析：新增 `parseTutorialStepTexts(raw)`（按换行与 `1.` / `1、` / `1)` 编号拆分步骤文本）；`parseCookSteps(d)` 改为每步 `image = stepImages[i] || images.slice(1)[i] || ''`，供详情、做饭/专注模式与厨房模块共用。
- 原生桥复用（无新增原生方法）：
  - 步骤选图仍调用 `AndroidBridge.pickImage()`，回调 `window.onNativeImagePicked(name, url, size)` 在 `pendingStepImageIndex >= 0` 且编辑弹窗存在时写入 `tempStepImages[idx]`，否则维持原顶部图片上传逻辑。
  - 旧 dataURL 步骤图迁移复用 `AndroidBridge.importImageData(dishId, 1000 + index, dataUrl)`；`window.onNativeImageMigrated(dishId, index, url, name, size)` 收到 `index >= 1000` 时更新 `dish.stepImages[index - 1000]`。
- 备份/恢复：`backupMediaRefs()` 新增 `module: 'dish-step'`、`originalFolder: '图片/菜品步骤'`；`normalizeMediaStateUrls()` 同时修正 `dish.stepImages` 本机媒体地址；`applyDishBundle` 合并时补齐缺失的 `stepImages`；`summarizeStateStorageCounts()` 与 `menu-modules.js` 的图片计数/图片库候选纳入步骤配图（同菜品内已出现在 `images` 的不重复计数）。
- 清理：`cleanupDishMedia(dish, remainingDishes)` 的引用集合与删除遍历同时包含 `images` 与 `stepImages`（跨菜品引用保护）；顶部上传器删图检查步骤图引用；`replaceImageUrl()` 同步映射 `stepImages`、`tempStepImages` 与 `originalStepImages`。



## v3.129 (2026-12-20)
- desktop preload 中 `saveWallPhoto` / `saveDiaryPhoto` 走异步 IPC `bridge-async`，此前 `desktop/main.js handleAsync()` 缺少 `save-wall-photo` / `save-diary-photo` 分支，导致桌面端成果墙与日记照片保存 15 秒超时失败；已在 `handleAsync()` 补齐并复用 `saveNativePhotoDataUrl()`。
- 已用脚本比对 preload 全部 `invoke(...)` 操作与 `handleAsync` 的 case 列表，无其他缺失；`desktop-smoke.mjs` 增加对应回归项。

## v3.130 (2026-12-20)
- `scanDesktopStorageDirAsync` 改用 64 文件一批的 `fs.promises.stat` 异步读取大小，并预计算扩展名分类 Map；不再每文件 `fs.statSync`。
- 前端 `saveWallPhotoData/saveDiaryPhotoData` 检查异步桥返回值并在失败时立即结束；成果墙/日记搜索输入 80ms 防抖。
- 回归：`desktop-storage-overview-test.mjs` 25 项、新增 `wall-optimize-3130.mjs`。

## v3.131 (2026-12-20)
- Android 成果墙 `#wallUploadBtn` 与日记 `#diaryAddPhoto` 在原生 Android 环境改走 `AndroidBridge.pickImage()`（SAF `ACTION_OPEN_DOCUMENT`，支持多选），不再依赖 WebView 隐藏 `<input type="file">.click()`；桌面/浏览器保持原路径。
- `window.onNativeImagePicked` 优先分流到 `window.__nativeImagePickSink`，避免成果墙无 `#upBox` 时误删刚导入图片；新增 `window.onNativeImagePickDone(ok, fail, errorMsg)` 统一复位按钮并提示结果/失败原因。
- 原生 `pickImageInternal()` 增加 `ACTION_GET_CONTENT` 回退与启动失败回调；`REQ_IMAGE` 取消/空结果回调 `cancelled`；`importPickedImages()` 改为 `.part` 临时文件原子改名，并逐张统计成功/失败、回传错误信息。
- 回归：新增 `tests/sim-device/android-wall-upload-3131.mjs`（9 项，无头模拟桥接测试，非真机验收）。

## v3.132 (2026-12-20)
- `Bridge` 新增 `@JavascriptInterface pickWallImages()`；新增独立请求码 `REQ_WALL_IMAGE = 1021`（`1007` 已被 `REQ_TORRENT` 占用），`onActivityResult` 独立处理 `REQ_WALL_IMAGE`。
- 新增 `pickWallImagesInternal()`、`importWallImages()`、`importSingleWallImage()`、`saveCompressedWallImage()`：SAF 多选、`ACTION_GET_CONTENT` 回退、JPEG 最长边 1200（质量 82）压缩、失败回退原图、`.part` 原子重命名、`Log.e/Log.w` 记录异常。
- 新增专用回调 `onNativeWallImagePicked(name,url,size)` 与 `onNativeWallImagePickDone(status,okCount,failCount,errorMsg)`；成果墙按钮优先 `pickWallImages`，保留 `#wallFile` 与旧 `pickImage` 兼容分支；菜品编辑/步骤配图/日记回调不变。
- 回归：新增 `tests/sim-device/android-wall-picker-3132.mjs`（10 项）与 `tests/wall-native-3132-test.mjs`（11 项静态契约）；无头测试，非真机验收。

## v3.133 (2026-12-20)
- 工程治理基线（无业务功能变更）：新增 `AI_DEVELOPMENT_RULES.md`、`docs/API-CONTRACTS.md`、`docs/DATABASE-SCHEMA.md`、`docs/REGRESSION-CHECKLIST.md`、`docs/CODE_AUDIT-v3.133.md`，并补充 `docs/ARCHITECTURE.md` 当前模块边界与渐进目标结构。
- 新增 `scripts/code_audit.py` 并接入 `scripts/ci_check.py`：核心文件行数预算、空 catch 基线只减不增、禁止回收站/菜谱版本历史/两级标签/菜谱探索回流、治理文档与关键回归测试存在性检查。
- 新增 `tests/governance-3133-test.mjs`（20 项）；版本 3.133 / versionCode 150 / 桌面 3.133.0；Android 真机仍未验收。