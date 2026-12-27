# 架构说明

## 总览

```
┌──────────────────────────────────────────────┐
│ Android App (com.dsh.menu)                   │
│                                              │
│  MainActivity                                │
│   ├─ WebView ── loadUrl(http://127.0.0.1)    │
│   ├─ AndroidBridge (@JavascriptInterface)    │
│   ├─ SAF / Ringtone / MediaPlayer 控制        │
│   └─ LocalServer (ServerSocket :18765)       │
│         ├─ /            → assets/index.html  │
│         ├─ /media/<f>   → 视频文件 + Range    │
│         └─ 静态资源                          │
│                                              │
│  PlayerActivity                              │
│   └─ SurfaceView + MediaPlayer               │
└──────────────────────────────────────────────┘
```

- 前端是 `android/app/assets/index.html` 单文件应用，原生 JS，无框架、无远程资源。
- 原生层不依赖 AndroidX、Media3、Gradle；只使用 Android SDK 自带 API。
- `AndroidManifest.xml` 只声明 `INTERNET` 权限。

## 为什么用本地 HTTP 服务

如果直接用 `file://` 加载页面：

- WebView 的 origin 可能变化，localStorage 不稳定
- `<video>` 对 `file://`/`content://` 的支持因系统而异
- 无法方便地支持 HTTP Range 拖动

`LocalServer` 固定监听 `127.0.0.1:18765`，页面 origin 固定为 `http://127.0.0.1:18765`，localStorage 可持久保存。端口冲突时 `MainActivity` 有兜底逻辑（回退到 `file://`），但会牺牲 localStorage 稳定性。

## 关键模块

### MainActivity

- 创建 `WebView`、启用 JS/DOM Storage
- 注册 `AndroidBridge`
- 启动 `LocalServer`
- 处理文件选择、SAF 目录、视频导入、铃声选择的结果
- 生命周期：`onDestroy()` 停止本地服务、释放 MediaPlayer

### AndroidBridge

| 方法 | 用途 |
|---|---|
| `saveFile(name, base64)` | 保存到系统下载目录（旧路径） |
| `saveFileEx(name, base64, kind)` | 保存到 SAF 目录；无目录时回退下载 |
| `pickFolder(kind)` | 选择备份/导出/视频备份目录 |
| `getFolderName(kind)` / `clearFolder(kind)` | 读取/清除已选目录 |
| `openExportFolder()` | 打开导出目录 |
| `pickVideo()` | 系统视频选择器 |
| `importVideoData(dishId, name, dataUrl)` | 旧 base64 视频迁移 |
| `deleteVideo(url)` | 删除视频文件 |
| `getVideoDir()` / `openVideoDir()` | 视频目录信息 |
| `openVideo(name, source)` | 交给原生播放器 |
| `pickImage()` | 系统图片选择器（支持多选） |
| `renameImage(url, newName)` / `moveImage(url, folder)` | 修改图片文件名/子目录，返回新 URL |
| `deleteImage(url)` | 删除图片文件 |
| `importImageData(dishId, index, dataUrl)` | 旧 base64 图片迁移 |
| `getImageDir()` | 图片目录 |
| `saveMemo(name, content)` | 保存备忘文本到 SAF/App 备忘录目录 |
| `getMemoDir()` | App 默认备忘录目录 |
| `pickAlarmSound()` / `pickAlarmFile()` | 选择系统铃声/音频文件 |
| `playAlarmSound()` / `stopAlarmSound()` | 循环响铃/停止 |
| `getAlarmSoundName()` / `clearAlarmSound()` | 铃声状态 |
| `getAppVersion()` | versionName + versionCode |
| `exitApp()` | 不同意守则时退出 |
| `getMemoryInfo()` | 内存 / 堆 / 缓存 / 存储 JSON |
| `clearCache()` | 清理 App 与 WebView 缓存，回调 `onNativeCacheCleared` |
| `downloadFile(url, name)` | 下载到 SAF/App Downloads，回调 `onNativeDownloadDone` |
| `getDownloadDir()` / `openDownloadFolder()` | 下载目录信息/打开 |

### LocalServer

- 固定端口、`setReuseAddress(true)`
- 从 `assets` 读取页面和静态资源
- `/media/<name>` 支持子目录（如 `images/foo.jpg`），用 canonical path 防止路径穿越
- 支持 `Range`：返回 `206`、`Content-Range`、`Accept-Ranges`
- 支持 `HEAD`
- 单线程顺序处理请求，足够页面和单路视频使用

### PlayerActivity

- 程序化构建 `SurfaceView` + 控制栏，无 XML 布局
- 支持 HTTP/HTTPS、`file://`、`content://`、`data:video`
- `WindowInsets` 安全区、全屏、返回优先退出全屏
- `onStop()` 自动暂停
- Manifest 配置 `configChanges`，旋转不重建

## 数据与存储

| 数据 | 位置 |
|---|---|
| 菜品/菜单/设置 | WebView `localStorage`（`menu-app-v6`、`menu-app-config` 等） |
| 旧版本数据 | 启动时从 v3/v4/v5 迁移 |
| 图片 | `menu-media/images/` 磁盘文件，页面只存 URL；旧 base64 启动迁移 |
| 视频 | `getExternalFilesDir(Movies)/menu-media`，页面只存 URL |
| 备忘录 | 列表在 localStorage；文件写入 SAF 或 `menu-memos/` |
| 下载文件 | SAF 目录或 `menu-downloads/` |
| 菜谱书 | SAF `folder_books` 或系统下载 |
| 菜谱书包 | `.json`，保存到菜谱书目录/下载 |
| 备份/导出 | 用户选择的 SAF 目录 |
| 日志 | localStorage，按保留天数清理 |
| 铃声文件 | `getFilesDir()/alarm-sound.*` |
| 同意记录 | localStorage，key 含版本号和守则版本 |

## 随机三餐 / 周计划

- 设置保存在 `menu-app-config.mealRandom` / `weekRandom`：总数 + 早餐/午餐/晚餐数量
- 权重共用 `catWeights`
- 每一餐用 `pickWeightedMenu` 按权重取菜，已用菜品从池中移除，避免三餐重复
- 周计划对当前周 7 天逐日生成，生成前二次确认
- 总数与三餐数量不一致时拒绝生成
- 菜品不足时按实际数量生成并提示

## 备忘录

- 备忘保存在 `state.memos`，随应用数据存 localStorage
- 每条备忘有独立 `fileName`，默认 `.md`，也支持 `.txt`
- 全局可选 SAF 目录 `folder_memo`；未选时写入 `getExternalFilesDir(Documents)/menu-memos`
- 保存时通过 `saveMemo(name, content)` 同步写文件，返回 `{name,path,location,uri}`
- `fontSize` / `color` 控制卡片与阅读视图的排版；正文保存为 Markdown
- 删除需两次确认，调用 `deleteMemo(uri,path,name)` 删除磁盘文件；失败则保留备忘

## 内存清理 / 下载 / 语言

- `getMemoryInfo()` 使用 `ActivityManager.MemoryInfo`、`getProcessMemoryInfo`、`StatFs` 和缓存目录大小
- `clearCache()` 只清 `cacheDir`、`externalCacheDir` 和 WebView 缓存，不碰用户数据
- Android 不允许安全清理其他 App 的 RAM；UI 明确说明
- `downloadFile(url,name,threads)` 先探测 Content-Length / Content-Range，再按 1–8 段并发 Range 写入临时文件；失败回退单线程
- 下载完成后复制到 SAF 或 `menu-downloads`，进度/速度/取消通过回调通知页面
- 语言：`appCfg.lang` 为 `zh-CN` / `en`；English Beta 用文本字典 + MutationObserver 覆盖页面与新渲染节点

## 稳定性与恢复

- 前端 `window.error` / `unhandledrejection` 捕获后显示恢复面板，支持重新加载或清缓存重启
- 每次保存前把当前有效 JSON 写入 `menu-app-v6.bak`（小于 2MB）
- 主数据 JSON 损坏时自动读取 `.bak` 恢复；损坏原文写入 `.corrupt`
- 原生 `Thread.setDefaultUncaughtExceptionHandler` 写入 `files/last-crash.txt`，下次启动弹窗查看/复制
- `WebViewClient.onRenderProcessGone` 自动 `recreate()`；60 秒内连续 3 次则提示重启/退出
- `d8` 使用 argfile，避免类增多后命令行超长

## 菜谱书阅读库

- 页面 `<input type=file>` 读取 TXT/MD/JSON，只保存原文，不再拆分成菜品
- 正文写入 IndexedDB `menu-books-library/books`，`state.books` 只保存书名、格式、路径、正文大小和阅读进度
- 原始文件通过 `saveFileEx(name, base64, "books")` 保存到 SAF 或系统下载
- 阅读器支持字号、纸白/米黄/夜间背景、翻页/滚动模式
- 翻页模式按阅读区高度和字号估算分页，支持按钮、滑动和键盘翻页
- 菜谱书库包为 JSON：`{type:"menu-book-library-package",version:2,books:[{...content}]}`，导入只合并书库，不生成菜品
- 旧版 `recipe-book-package` 只导入书籍元数据；旧版拆出的菜品保留

## 随机菜单算法

1. 按选中分类过滤菜品池
2. 按权重计算各分类配额（最大余数法）
3. 分类内随机取不重复菜品
4. 分类容量不足时，把缺口补给其他分类
5. 仍不足时从全池补足
6. 最终打乱顺序

权重保存在 `menu-app-config.catWeights`。

## 计时与响铃

- 主计时器和多个额外计时器都由 JS `setInterval` 驱动
- 计时结束调用 `startRinging(name, id)`
- 原生 `MediaPlayer` 使用 `AudioAttributes.USAGE_ALARM`、`setLooping(true)`
- 页面底部显示响铃条，用户点「停止铃声」才停止
- 多个计时器先后结束会合并显示
- App 销毁时 `onDestroy()` 释放播放器

> 计时器是页面级实现，不是系统 `AlarmManager`；App 被杀或深度休眠时可能不触发。

## 使用守则门禁

- `init()` 第一行调用 `ensureTermsConsent()`
- 未同意：只显示全屏门禁，不创建示例数据、不渲染业务页面、不执行自动备份
- 同意：写入 localStorage，`location.reload()` 后完整初始化
- key：`menu-terms-accepted:<versionName (versionCode)>:v<TERMS_VERSION>`
- 版本更新 → key 变化 → 再次弹出
- 修改守则正文 → 递增 `TERMS_VERSION` → 再次弹出
- 拒绝 → `AndroidBridge.exitApp()` → `finishAffinity()`

## 构建

无 Gradle，步骤：

1. `aapt2 compile` 资源
2. `aapt2 link` 生成未签名 APK
3. `javac` 编译 Java
4. `d8` 生成 `classes.dex`
5. 将 dex 写入 APK
6. `zipalign`
7. `apksigner` 签名

详见 [`BUILD.md`](BUILD.md)。














## P2P / BT 磁力

- 内置 libtorrent4j 2.1.0-39，核心 jar + arm64-v8a / armeabi-v7a `libtorrent4j.so`
- `P2PManager` 单任务运行，`SessionManager` + Tracker/DHT + Peer 连接
- 磁力：解析 `xt=urn:btih:` 十六进制/base32 infohash，调用 `download(magnet, saveDir, flags)`
- 种子：`ACTION_OPEN_DOCUMENT` 复制到 cache，构造 `TorrentInfo` 后下载
- 文件保存到 `getExternalFilesDir(Downloads)/menu-p2p`
- UI 回调：`onNativeP2PState/Progress/Finished/Error`
- 取消时 pause + 停止 session；Activity 销毁时后台停止 session
- 不提供前台服务；App 被系统回收时 P2P 中断
- 原生库加载失败会通过 `onError` 回传，不影响 App 其他功能





## 顶部导航与工具

- 导航支持收起、图钉 sticky 固定、长按拖动排序；顺序/状态存 appCfg
- 指南针：SensorManager 加速度计 + 磁力计，getRotationMatrix/getOrientation
- 高度仪：LocationManager GPS/Network，运行时定位权限，海拔/垂直精度回调
- 计算器：递归下降解析器，不使用 eval；限制表达式长度
- 离开工具页停止传感器和定位




## P2P 前台服务

- P2PService 持有 P2PManager，bound + started 双重生命周期
- P2P 开始时 startForeground，通知栏显示百分比/速度/连接/取消
- Activity 销毁时 unbind，服务继续；任务完成/取消自动 stopSelf
- 通知取消 PendingIntent 调用 LocalBinder.cancel
- 仍使用 PARTIAL_WAKE_LOCK，最长 6 小时

---

# v3.138 当前结构、模块边界与治理进度

> 本节记录实际现状与渐进改造边界；目标结构是方向，不是一次性搬迁指令。

## 当前源码地图

| 路径 | 行数量级 | 职责 | 边界要求 |
| --- | ---: | --- | --- |
| `android/app/assets/index.html` | ~1.58 万行 | 主界面、`state` 状态机、保存/校验/迁移、菜品/计划/购物/设置/工具页 | 不再新增大型功能块；公共全局函数签名变更必须全量回归 |
| `android/app/assets/js/platform-bridge.js` | ~70 行 | `window.PlatformBridge`：Android/桌面/浏览器能力检测与桥调用统一封装 | 放在 `head` 提前加载，保证内联 `init()` 可用；新代码不得绕过它直接判断 `AndroidBridge` 方法；不承载业务状态 |
| `android/app/assets/js/media-service.js` | ~140 行 | `window.MenuMedia`：成果墙/日记照片保存队列、回调等待、共用 `pickImage` 调度（onNativeImagePickDone / __nativeImagePickSink） | 保持 `onNativeWallPhoto` / `onNativeDiaryPhoto` 回调名和超时/失败快返语义；选图防重入与失败清理不可回退 |
| `android/app/assets/js/diary-module.js` | ~250 行 | `window.MenuDiary`：烹饪日记状态补齐、统计、编辑器、照片草稿与原生选图接入 | 只通过 `MenuMedia` 保存照片/调度选图；保留 `mmRenderDiary` 等旧别名 |
| `android/app/assets/js/wall-module.js` | ~310 行 | `window.MenuWall`：成果墙收集、渲染、上传/编辑/归档另存与专用选图回调 | 只通过 `PlatformBridge` / `MenuMedia` 调媒体；保留旧回调名与 `mmRenderWall` 等旧别名 |
| `android/app/assets/js/menu-modules.js` | ~1.0 千行 | 周菜单/分析/手动同步扩展、备份/数据安全 UI（日记、成果墙已拆出） | 通过 `MenuDiary` / `MenuWall` 调用已拆模块；媒体桥仅走 `PlatformBridge` / `MenuMedia` |
| `android/app/assets/js/kitchen-v4.js` | ~1.5 千行 | 库存批次、FIFO、流水、剩菜、看板、成本/营养、过敏原、库存感知周菜单 | 通过 `window.MenuInventory` / `window.KitchenV4` 暴露；业务不直接操作界面 |
| `android/app/assets/js/menu-v3114.js` | ~1 千行 | 智能周菜单、账本、提醒、家庭共享、宴客、月度报告、导入导出 | 依赖主脚本全局，不改原生桥协议 |
| `android/app/assets/js/ingredient-parser.js` | ~300 行 | `window.MenuIngredientParser`：食材文字解析名称+用量、共享用量拆解、去重合并与菜品编辑弹窗一键识别绑定 | 纯解析不读写状态；弹窗绑定经回调更新 `tempIngredients` 并触发草稿保存；`recipe-import.js` / `menu-v3114.js` 复用同一解析器 |
| `android/app/assets/js/ingredient-editor.js` | ~140 行 | `window.MenuIngredientEditor`：菜品编辑食材行渲染（名称/用量/移除/逐项成本）、成本校验 `normalizeCost`/`parseCostText` 与合计刷新 | 只操作传入容器与 `list`；成本留空=自动，0～999999.99 为整项手动覆盖；经 `onRemove/onChanged/onInvalid` 回调与 `dish-crud.js` 协作，`MenuInventory.dishCost` 优先使用手动成本并随份量换算 |
| `android/app/assets/js/focus-v4.js` | ~600 行 | 烹饪专注模式、多步计时、语音指令（能力检测、可降级） | 语音不可用时不显示入口，不影响普通计时 |
| `android/app/assets/js/ocr-import.js` | ~500 行 | OCR 草稿、纠错、在线/本地引擎选择、降级 | 草稿独立 key，不自动写入 `state.dishes` |
| `android/app/assets/js/api-center.js` | ~400 行 | API 管理中心、调用记录、Open Food Facts | 外部请求白名单，不泄露本地数据 |
| `android/app/assets/js/potato-game.js` | ~1000 行 | 小游戏回退实现 | 与主数据隔离 |
| `android/app/src/com/dsh/menu/MainActivity.java` | ~6.3 千行 | WebView、`AndroidBridge`、LocalServer 启动、SAF/媒体/迁移/同步/更新桥 | 已超 6000 行；新原生能力优先独立类/文件，回调必须防重入、可取消、带日志 |
| `android/app/src/com/dsh/menu/*.java` | 小模块 | LocalServer、PlayerActivity、MigrationZip、P2PManager/Service、LanSyncServer、ReminderScheduler、CookingTimerService、Widget、DownloadService 等 | 单一职责；迁移/网络/媒体各自可单测 |
| `desktop/main.js` / `preload.js` | ~2.1 千行 / 百余行 | Electron 窗口、IPC、文件对话框、ZIP64 迁移、存储扫描、桌面桥注入 | 业务规则留在前端；桥接口与页面契约一致 |
| `tests/` | 多套 | 无头模拟、压力/浸泡/损坏、迁移、原生契约、桌面冒烟、治理守卫 | 每个历史修复都有对应断言；产物不入库 |
| `scripts/` | 构建/CI/发布校验 | `ci_check.py`、`code_audit.py`、构建与签名校验 | CI 必须执行治理审计；发布脚本校验 6 项资产 |

## 运行与数据流

```text
Android WebView / Windows Electron / 浏览器
   │  http://127.0.0.1:18765 或 file/local server
   ▼
index.html（state + save + 校验/迁移 + 基础 UI）
   │ 全局函数 / CustomEvent / window 回调
   ├── js/platform-bridge.js（head 提前加载）→ js/media-service.js（统一平台桥、媒体保存队列与选图调度）
   ├── js/diary-module.js（MenuDiary 烹饪日记）→ js/wall-module.js（MenuWall 菜品成果墙）
   ├── js/menu-modules.js（周菜单、分析、同步、备份扩展；调用 MenuDiary / MenuWall）
   ├── js/kitchen-v4.js（库存/厨房闭环）
   ├── js/menu-v3114.js（周菜单/账本/提醒/导入导出）
   ├── js/focus-v4.js / ocr-import.js / api-center.js
   ▼
window.AndroidBridge ── Android: MainActivity + 独立 Java 类
                     └─ Windows: preload.js → main.js IPC → 文件系统
状态：localStorage menu-app-v6（主数据）+ 应用私有媒体目录（图片/视频）
备份：应用内 JSON 备份 / 迁移 ZIP64 / WebDAV 加密备份 / 局域网同步
```

## 模块边界规则

| 模块 | 应负责 | 不应负责 |
| --- | --- | --- |
| 成果墙 | 展示、筛选、记录编辑、调用图片选择服务 | 直接实现底层图片编解码/文件原子写入；直接操作 Android Activity |
| 烹饪日记 | 日记内容、评分、照片 URL 列表（≤9） | 自己实现一套原生存储；自动删除仍被其他模块引用的媒体 |
| 菜品管理 | 菜品字段、步骤、步骤配图 URL、基础标签 | 直接改日记/库存状态；恢复两级标签 |
| 媒体/文件 | 选择、压缩、保存、删除、迁移、引用检查 | 决定成果墙如何展示 |
| 库存/厨房 | 批次、FIFO、流水、剩菜、成本营养、过敏原 | 扩展为完整冰箱/冷链管理 |
| 备份/迁移 | 清单、校验、恢复、版本兼容 | 修改业务规则；无校验覆盖现有数据 |
| 平台桥 | Android/Windows/Web 能力差异封装 | 承载业务状态机与 UI 逻辑 |

**v3.136 运行时补充**：Android 覆盖安装升级后，WebView 可能复用旧 `index.html`，导致拆出的 `diary-module.js` / `wall-module.js` 未加载、写日记添加照片和成果墙上传按钮点击无响应。`MainActivity` 现以 `/index.html?v=<versionName>&launch=<时间戳>` 加载入口，`LocalServer` 对 HTML/JS/CSS 禁止落盘缓存，`build.ps1` 统一刷新并校验全部前端脚本版本参数；媒体缓存策略不变。

**v3.138 运行时补充**：Android 端所有外部 JS 模块 404 的真正根因是 Windows `aapt2` 生成的嵌套资源条目名使用反斜杠（`assets/js\xxx.js`），`AssetManager.open` 找不到文件。`build.ps1` 现在签名前把所有 APK 资源条目规范为正斜杠并保留 `resources.arsc` 未压缩存储，签名后逐项校验所有 assets 文件与条目名；`LocalServer` 保留从已安装 APK 的 `assets/` 直接读取的兜底。

**核心原则**：业务模块通过公开接口交互，不读取/改写其他模块内部变量；同一个能力不得在多个模块各自实现一套。v3.135 已完成 Stage 3：`diary-module.js` / `wall-module.js` 从 `menu-modules.js` 拆出，共用选图调度迁入 `MediaService`，`index.html` 内联脚本的媒体/文件桥调用已迁到 `PlatformBridge`；`StorageService / BackupService / ErrorService` 与菜品编辑等剩余模块尚未拆分，迁移清单见 `docs/CODE_AUDIT-v3.135.md` 与 `docs/API-CONTRACTS.md`；任何新代码优先复用现有服务并遵守边界，不得另起炉灶。

## 渐进目标结构（不一次性搬迁）

```text
src/modules/{dishes,wall,diary,memo,tags,backup,media}/
src/shared/          # 通用工具
src/storage/         # 状态读写、校验、迁移
src/services/        # MediaService / BackupService / ErrorService
platform/{android,desktop,web}/
tests/{unit,integration,e2e,regression}/
docs/{ARCHITECTURE,API-CONTRACTS,DATABASE-SCHEMA,DEVELOPMENT-RULES,REGRESSION-CHECKLIST,CHANGELOG}
```

实施顺序：先统一平台桥/媒体服务并保持行为不变 → 拆成果墙/日记 → 拆菜品/备忘/标签 → 统一数据模型与备份校验 → 扩展真机与自动化测试。当前阶段禁止为了目录好看而复制第二套实现。

## 构建、审计与治理

- 规范入口：`AI_DEVELOPMENT_RULES.md`
- 体检工具：`python scripts/code_audit.py --report docs/CODE_AUDIT-v3.135.md`（v3.133 基线报告保留为历史快照）；CI 执行 `python scripts/code_audit.py --check`
- CI 自检：`python scripts/ci_check.py`；全量回归：`node tests/run-headless-tests.mjs`
- 版本基线备份：`D:\菜单\_backup\menu-app-v3.132-stable-source.zip`（SHA-256 `BF0F747C3823C78170A09DE744BCAA6233209EFE3EFD87DC5AA700515F009C1D`）与 `menu-app-v3.132.bundle`（`0005FF02EBC5F889302850447AFB0BB2071B2763FB82D630246F09937A9934E2`），另有 git tag `v3.132` / GitHub Release。























































## v3.139 结构更新
- 首页主逻辑拆分为 `android/app/assets/js/app-core.js`，`index.html` 保留页面骨架与模块加载顺序。
- Android 数据模型与断点校验拆入 `MigrationModels.java`；`MainActivity.java` 保持 6400 行预算内。
- IndexedDB 镜像升级到 v2（kv + chunks 预留），写入 schemaVersion 与校验和；同步冲突协议统一用于局域网与 WebDAV。
- 桌面本地服务器提供 `?thumb=1` 360px JPEG 缩略图缓存。

## v3.143 结构更新
- Android 原生媒体恢复抽到 `NativeMediaRestore.java`：`menu-restore-txn/{staging,backup,journal.json}` 临时目录事务，支持 begin/commit/rollback 与启动恢复未提交日志；JS 恢复预检全部媒体后再进入事务，失败不污染公共目录。
- IndexedDB 完整分层：大字段按域写入 `chunks` store（`domain:<name>`，带 generation/checksum），`kv` 保留完整 shadow 与 `layer-meta`；localStorage 仅保留轻量元数据与 `__idbLayered` 标记；启动异步水合失败回退完整镜像。
- 统一原生任务：`NativeTaskManager.java` + `native-task.js`（`nt_*` 任务 ID、超时、回调、10 分钟清理）；成果墙/日记照片保存优先任务 ID 协议，旧桥保持回退。
- `MainActivity.java` 继续拆分出 `WebDavClient.java`、`BaiduNetdiskClient.java`、`NativeMediaRestore.java`、`NativeTaskManager.java`，并保持 6400 行预算。
- 新增 `cloud-adapters.js`（百度网盘 PCS 适配）与 WebDAV 明文 HTTP 显式确认开关；旧 `save()` 调用点全部传入业务 domain。
