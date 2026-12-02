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





















































