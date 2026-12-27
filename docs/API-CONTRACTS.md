# 平台接口与模块契约（v3.138）

> 本文件记录跨模块/跨平台必须保持稳定的接口。修改任何公共接口前先搜索全部调用方，并同步更新本文件与回归测试。

## 1. 平台桥总则

- 业务页通过 `window.AndroidBridge` 访问 Android 与 Windows Electron 能力；桌面桥由 `desktop/preload.js` 注入，并带 `isDesktop: true`，业务代码不得把桌面桥当作 Android 原生。
- 普通浏览器没有 `AndroidBridge`，必须保留 `input[type=file]`、`FileReader`、下载等 Web 路径。
- 原生回调统一挂在 `window.onNative*`；不同流程必须使用不同回调名或先注册分流器，禁止多个流程共用同一回调而互相覆盖。
- 异步桥返回 Promise 时，失败/空结果必须尽快结束等待，不得让前端空等超时。

## 1.1 前端平台桥与媒体服务（v3.135 Stage 3）

- `js/platform-bridge.js` 在 `head` 中提前加载（`init()` 内联脚本执行前即存在），暴露 `window.PlatformBridge`：`isDesktop()`、`hasMethod(name)`、`invoke(name,args)`、`canNativePickImage()`、`canPickWallImages()`、`hasFolderApi()`、`canSaveFileEx()`、`canDeleteImage()`、`canPickFolder()`，以及语义方法 `pickImage()`、`pickWallImages()`、`saveWallPhoto(dataUrl)`、`saveDiaryPhoto(dataUrl)`、`saveFileEx(name,base64,kind)`、`deleteImage(url)`、`pickFolder(kind)`。动态读取 `window.AndroidBridge`，测试或桌面注入桥后可立即生效；原生方法不存在时 `invoke` 抛错，由调用方按原逻辑降级/提示。
- `js/media-service.js` 加载顺序紧随 `PlatformBridge`，暴露 `window.MenuMedia`：`saveWallPhotoData(dataUrl)`、`saveDiaryPhotoData(dataUrl)`、`savePhotoData(kind,dataUrl)`、`nativeImagePickAvailable()`、`hasNativeImagePickJob()`、`beginNativeImagePick(job)`；安装 `window.onNativeWallPhoto`、`window.onNativeDiaryPhoto` 与 `window.onNativeImagePickDone`（回调名与旧版一致，禁止再在业务模块覆盖）。
- `MenuMedia` 为成果墙与日记分别维护独立串行队列和等待者：无对应桥方法时直接返回原 `dataUrl`；异步桥返回 `false` / `null` / `{ok:false}` 或 Promise reject/同步抛错时立即返回空串；15 秒未回调按超时返回空串并记录 warn，随后 5 秒内忽略迟到回调；队列内下一项会等待忽略窗口结束再发起，避免旧回调污染新请求。
- `MenuMedia` 的 `beginNativeImagePick(job)` 负责任务防重入：任务进行中返回 `false`；通过 `window.__nativeImagePickSink` 分流 `onNativeImagePicked(name,url,size)` 到 `job.onPicked`；`onNativeImagePickDone(ok,fail,err)` 清理任务并回调 `job.onDone`；`invoke('pickImage')` 抛错时清理任务并回调 `job.onError`。
- 模块加载顺序固定为 `platform-bridge.js → media-service.js → diary-module.js → wall-module.js → menu-modules.js`（全部使用 `?v=<版本>` 缓存参数）。`diary-module.js` / `wall-module.js` 只通过 `PlatformBridge` / `MenuMedia` 调媒体；`menu-modules.js` 通过 `window.MenuDiary` / `window.MenuWall` 调用并渲染；`index.html` 内联脚本的 `saveFileEx` / `pickFolder` / `deleteImage` / `pickImage` 已全部改为 `PlatformBridge` 语义调用。
- `window.mmRenderDiary` / `mmOpenDiary` / `mmCreateDiaryDraft` / `mmDiaryPhoto`、`window.mmRenderWall` / `mmUpdateWallDirInfo` / `mmWallPhoto` 全部保留，委托给 `MenuDiary` / `MenuWall` 与 `MenuMedia`。


## 1.2 Android 本地入口缓存契约（v3.136）

- `MainActivity` 加载入口固定为 `http://127.0.0.1:<port>/index.html?v=<versionName>&launch=<毫秒时间戳>`；禁止退回无版本入口 URL，避免覆盖安装后 WebView 复用旧 `index.html`。
- `LocalServer` 对 `.html` / `.js` / `.css` 返回 `Cache-Control: no-store, no-cache, must-revalidate, max-age=0`、`Pragma: no-cache`、`Expires: 0`；媒体文件继续保留 1 小时缓存。
- `android/build.ps1` 负责把 `index.html` 中全部 `/js/*.js?v=` 统一改写为当前 `versionName`，并校验匹配数不少于 10、版本一致且磁盘文件存在；任何一项失败必须中止构建。
- 回归守卫：`tests/android-cache-3136-test.mjs`；升级路径真机验收见 `docs/REGRESSION-CHECKLIST.md` 第 3 节第 11 项。

## 1.3 Android APK 资源路径契约（v3.138）

- Windows 上 `aapt2 link -A` 会把嵌套资源条目名写成 `assets/js\xxx.js`（反斜杠）；Android `AssetManager` 与 Java `ZipFile` 只按正斜杠查找，必须由打包脚本规范化，禁止信任 Python `zipfile.namelist()` 的路径归一化结果。
- `android/build.ps1` 在 `aapt2 link` 后、追加 dex/签名前，把未签名 APK 的全部 ZIP 条目名统一重写为正斜杠；原本未压缩的条目（`resources.arsc`）必须使用 `NoCompression` 存储，满足 Android R+ 安装要求。
- `Assert-ApkAssets` 必须在未签名 APK、主 APK 与 arm64/armv7 签名分包上逐一运行：不得存在反斜杠资源条目，所有磁盘 `assets/**` 文件必须存在，`resources.arsc` 必须未压缩；失败即中止构建。
- `LocalServer` 保留按 `assets/<path>` 正斜杠条目直接读取已安装 APK 的兜底；回归守卫为 `tests/android-assets-3137-test.mjs` 与 `tests/verify-apk-raw-assets.mjs`。

## 2. AndroidBridge 主要接口分组

Android 端方法定义在 `MainActivity.java` 的 `Bridge` 类（`@JavascriptInterface`），当前共约 110 个。核心分组：

| 分组 | 方法示例 | 说明 |
| --- | --- | --- |
| 版本/设备 | `getAppVersion`、`getDeviceAbi`、`getHardwareInfo`、`getMemoryInfo` | 只读信息；版本格式需与桌面冒烟测试匹配 |
| 图片 | `pickImage`、`pickWallImages`、`saveWallPhoto`、`saveDiaryPhoto`、`deleteImage`、`renameImage`、`moveImage`、`getImageDir` | 图片写入应用私有图片目录；保存类先 `.part` 再原子重命名 |
| 视频 | `pickVideo`、`deleteVideo`、`openVideo`、`getVideoDir`、`cancelVideoImport` | 视频目录独立，迁移/删除需幂等 |
| 文件/文件夹 | `saveFile`、`saveFileEx`、`pickFolder`、`getFolderName`、`clearFolder`、`openExportFolder`、`openDownloadFolder` | SAF 目录授权；写失败返回明确错误 |
| 备忘录 | `saveMemo`、`deleteMemo`、`getMemoDir` | 列表在 state，文件在 SAF 或应用目录 |
| 备份/迁移 | `saveBackupToDocument`、`shareBackupToCloud`、`exportMigrationArchive`（桌面）、`pickMigrationArchive`、`commitMigrationArchive`、`cancelMigrationArchive` | ZIP64 流式；恢复前校验，失败可回退 |
| 同步/网络 | `webdavUpload`、`webdavDownload`、`startLanSync`、`stopLanSync`、`updateLanSyncData`、`getLanSyncPending` | 同步必须幂等；密码不落盘 |
| 更新 | `fetchUpdateJson`、`fetchExternalJson`、`downloadUpdate`、`installUpdateApk` | 域名白名单 + SHA-256 + 签名/包名校验 |
| 系统/传感器 | `vibrate`、`speakText`、`setKeepScreenOn`、`startCompass`、`startAltimeter`、`scheduleReminder` | 权限申请与不可用降级由原生处理 |

## 3. 图片选择与保存契约

### 3.1 菜品编辑 / 步骤配图 / 烹饪日记：`pickImage()`

- 请求码：`REQ_IMAGE`；支持多选。
- 图片回调：`window.onNativeImagePicked(name, url, size)`；`index.html` 中已有 `window.__nativeImagePickSink` 时优先转交（日记与旧版成果墙回退由 `MenuMedia` 注册），否则走菜品编辑/步骤配图逻辑。
- 完成回调：`window.onNativeImagePickDone(okCount, failCount, errorMsg)`（`MenuMedia` 统一安装）；`cancel` / 空结果不应报错；前端负责恢复按钮。
- 日记 `#diaryAddPhoto` 与成果墙旧桥回退通过 `MenuMedia.beginNativeImagePick(...)` 使用同一链路，日记最多 9 张。

### 3.2 菜品成果墙：`pickWallImages()`（v3.132+ 专用链路）

- 请求码：`REQ_WALL_IMAGE = 1021`（`1007` 已被 `REQ_TORRENT` 占用，禁止复用）。
- 启动：优先 `ACTION_OPEN_DOCUMENT` + `CATEGORY_OPENABLE` + `image/*` + `EXTRA_ALLOW_MULTIPLE=true`；失败回退 `ACTION_GET_CONTENT`；两者都失败回调 `onNativeWallImagePickDone("error","0","1",原因)`。
- 逐张回调：`window.onNativeWallImagePicked(name, url, size)`；前端 `addNativeWallItem` 入库（上限 500 张），每张成功才删除/保留对应文件，异常才 `safeDeleteImage`。
- 完成回调：`window.onNativeWallImagePickDone(status, okCount, failCount, errorMsg)`；`status ∈ done | cancel | empty | error`；单张失败不阻断其他图片。
- 图片处理：解码 bounds，`inSampleSize` + 等比缩放保证最长边 ≤1200，JPEG 质量 82；解码失败回退原图复制；两种路径均先写 `.part` 后 `renameTo`，失败清理临时文件。
- 桌面/浏览器回退：无 `pickWallImages` 时兼容 v3.131 的 `pickImage`，再回退 `#wallFile.click()`；桌面与浏览器仍以 `#wallFile` 为主。

### 3.3 成果墙/日记桌面保存桥

- `AndroidBridge.saveWallPhoto(dataUrl)` / `saveDiaryPhoto(dataUrl)`：Android 原生与桌面 Electron 均实现。
- 回调：`window.onNativeWallPhoto(url)`、`window.onNativeDiaryPhoto(url)`；前端各自有等待队列、超时与忽略窗口，失败对象 `{ok:false}` / `false` / `null` 立即结束。
- 自定义图片文件夹另存：`AndroidBridge.saveFileEx(fileName, base64, 'image')`，仅在 `nativeFolders.image` 存在时触发，不影响主流程。

## 4. 前端模块公开接口

| 模块 | 公开对象/函数 | 主要职责 | 依赖/约束 |
| --- | --- | --- | --- |
| `index.html` 主脚本 | `state`、`save()`、`renderDishes()`、`openModal()`、`toast()`、`safeDeleteImage()`、`compressImage()`、`imageUrlToPayload()` | 主状态、基础 UI、持久化与迁移 | 其他模块依赖这些全局函数；修改签名需全量回归 |
| `js/platform-bridge.js` | `window.PlatformBridge` | Android/Windows/Web 能力检测与桥调用统一封装 | 不保存业务状态；不直接读写 `state`；新增桥方法先在此登记契约 |
| `js/media-service.js` | `window.MenuMedia`、`window.onNativeWallPhoto`、`window.onNativeDiaryPhoto`、`window.onNativeImagePickDone` | 成果墙/日记照片保存队列、超时与迟到回调隔离、共用原生 `pickImage` 调度 | 回调名与队列语义必须与 v3.132 兼容；选图任务防重入、出错清理；不得在业务模块重复定义同名回调 |
| `js/native-task.js` | `window.MenuNativeTasks`（available/start/track/complete/fail/cancel/run/stats/task） | 原生任务 ID 协议（`nt_<seq>_<hex>`）、超时兜底与 `onNativeTaskDone` 回调分发 | 无桥时明确不可用；不得伪造成功；失败 reject |
| `js/cloud-adapters.js` | `window.MenuCloudAdapters.baidu`（upload/download/remotePath/normalizeDir/loadUI） | 百度网盘 PCS 适配（Android 走 `BaiduNetdiskClient`，其他平台 fetch）；上传备份与恢复前校验 | 未填 token 必须报错；下载必须验证 `menu-full-backup`、完整性并确认后恢复 |
| `js/diary-module.js` | `window.MenuDiary`、兼容 `mmRenderDiary` / `mmOpenDiary` / `mmCreateDiaryDraft` / `mmDiaryPhoto` | 烹饪日记列表、统计、编辑器、照片草稿与原生选图接入 | 依赖 `state`、`save()`、`esc()`、`toast()` 等主脚本全局；媒体操作只经 `MenuMedia`；不直接调用 `AndroidBridge` |
| `js/wall-module.js` | `window.MenuWall`、兼容 `mmRenderWall` / `mmUpdateWallDirInfo` / `mmWallPhoto`、`onNativeWallImagePicked/Done` | 菜品成果墙收集、展示、筛选、上传与归档另存 | 成果墙专用链路仍走 `PlatformBridge.pickWallImages()` 与 `MenuWall` 回调；旧 `pickImage` 回退经 `MenuMedia`；不直接调用 `AndroidBridge` |
| `js/menu-modules.js` | `window.MenuInventory` 之外的菜单扩展、`window.mmRenderAll` 等、同步扩展 | 周菜单/同步/分析/备份扩展（日记、成果墙已拆出） | 依赖 `state`、`save()`、`esc()`、`toast()` 等主脚本全局；通过 `MenuDiary` / `MenuWall` 调用；媒体桥只经 `PlatformBridge` / `MenuMedia` |
| `js/kitchen-v4.js` | `window.MenuInventory`、`window.KitchenV4`（`_version`） | 库存批次、FIFO、剩菜、看板、成本营养、过敏原 | 不直接操作原生界面（除保存/迁移桥按既有实现） |
| `js/menu-v3114.js` | `window.mm3114Api` 等 | 智能周菜单、账本、提醒、宴客、导入导出 | 依赖主脚本全局 |
| `js/ingredient-parser.js` | `window.MenuIngredientParser`（`parse(text,{limit})`、`merge(existing,incoming,limit)`、`bindDishEditor(opts)`） | 食材文字解析为 `{name,amount}`：支持前后缀数量、分数/范围/中文数字、中英文单位、括号备注、列表序号、共享用量与步骤行过滤；合并同名补全空用量、保留合法 `cost` 并限制 50 条 | 必须在 `dish-crud.js` 与导入模块之前加载；`parse` 纯函数不写状态；`bindDishEditor` 只操作传入容器，经 `getList/setList/render/onChanged` 回调接入 |
| `js/ingredient-editor.js` | `window.MenuIngredientEditor`（`render(cfg)`、`refreshSummary(el,list)`、`normalizeCost(v)`、`parseCostText(raw)`、`costSummary(list)`、`MAX_COST`） | 菜品编辑每个食材行渲染成本输入；空值=自动，合法 `cost` 为 0～999999.99 的整项成本（最多两位小数）；`render` 通过 `box/summary/list/servings?` 与 `onRemove/onChanged/onInvalid` 回调工作 | 必须在 `ingredient-parser.js` 后、`dish-crud.js` 前加载；非法输入不写入对象，`change` 时恢复原值并回调提示；与 `MenuInventory.dishCost` 的手动成本语义一致 |
| `js/core-utils.js` | `window.reportMenuError(scope, err, userMessage?, context?)` | 写入 error 级日志（含 `extra`）+ 错误历史 + `PERF.errors`；`extra` 含 `scope/name/message/stack/source/file/line/col/page/action/hash/appVersion/repeat/at` 与标量 `ctx_*`；返回值同 `extra`（节流时返回 `null`） | 2.5 秒同 `scope+name+message` 节流并累计抑制次数；日志失败不抛出；不得记录密码/令牌/用户输入 |
| `js/focus-v4.js` | `window.MenuFocus`（`version`） | 专注模式、多步计时、语音指令（能力检测） | 语音能力不可用时隐藏入口 |
| `js/ocr-import.js` | `window.MenuOcr`（`version`） | OCR 导入草稿、纠错、降级 | 草稿不自动入库；在线接口默认关闭 |
| `js/api-center.js` | `window.renderApiCenter`、`window.apiEnabled`、营养搜索 | API 中心、调用统计、Open Food Facts | 外部请求必须 HTTPS 白名单 |
| `js/potato-game.js` | `window.openPotatoGame` | 小游戏回退实现 | 不影响主数据 |

模块版本字段（`version` / `_version`）必须与 `APP_VERSION_FALLBACK` 一致，相关无头测试会校验。

### v3.143 新增/拆分桥与原生契约

| 类别 | 方法/入口 | 说明 |
| --- | --- | --- |
| 媒体恢复事务 | `beginMediaRestore`、`commitMediaRestore`、`rollbackMediaRestore`、`getMediaRestoreStatus` | `NativeMediaRestore` 临时目录事务；恢复失败必须回滚 |
| 统一任务 | `createNativeTask`、`completeNativeTask`、`failNativeTask`、`cancelNativeTask`、`getNativeTask`、`getNativeTaskStats`、`saveWallPhotoTask`、`saveDiaryPhotoTask` | `NativeTaskManager`，ID 以 `nt_` 开头；完成回调 `notifyJsOnUi("onNativeTaskDone", ...)` |
| WebDAV/Baidu | `webdavUpload`、`webdavDownload`、`baiduNetdiskUpload`、`baiduNetdiskDownload` | 分别委托 `WebDavClient`、`BaiduNetdiskClient`（PCS `method=upload/download`，100MB 限制） |
| `save(domain)` | 业务域字符串如 `dishes`/`plans`/`memos`/`diary`/`wall`/`books`/`music`/`body` | 旧无参 `save()` 已逐一迁移；不得再新增无参调用 |

## 5. 桌面 Electron 接口

- `desktop/preload.js` 通过 `contextBridge` 暴露 `window.AndroidBridge`：`isDesktop: true`、`getAppVersion`、`getDeviceAbi`、`pickImage`、`saveWallPhoto`、`saveDiaryPhoto`、`pickFolder`、迁移相关方法等；`version` 返回 `<APP_VERSION> (<VERSION_CODE>) Desktop`。
- `desktop/main.js` 负责 IPC handler、文件对话框、流式 ZIP64 迁移、存储总览扫描与窗口生命周期；业务状态仍由页面 `state` 管理。
- 桌面端与 Android 端共用 `android/app/assets`，因此前端改动必须同时通过桌面冒烟与 Android 构建。

## 6. 迁移与备份契约

- 迁移归档格式标识：`MENU_MIGRATION_ARCHIVE`；包含 `backup.json`、媒体清单、备忘录、自定义文件夹文件。
- 恢复前必须检查：ZIP 魔数、CRC/SHA、路径穿越（`..` / 绝对路径）、未登记文件、归档内缺少 `backup.json`。
- 取消/失败必须清理临时 staging，不破坏现有数据；恢复成功后才替换目标文件。
- 迁移相关代码：`MainActivity.java`、`MigrationZip.java`、`desktop/main.js`、`scripts/verify-release.ps1` 及迁移测试。

## 7. 接口变更检查清单

修改公共接口前确认：

1. 所有调用方已搜索：`rg "接口名"` / `Select-String`。
2. 三端路径（Android / Windows / 浏览器）都有结论。
3. 新增/修改回调有失败、取消、去重、超时处理。
4. 相关静态契约测试与无头模拟回归已更新。
5. 本文件、`docs/ARCHITECTURE.md` 与 `CHANGELOG.md` 已同步。