# 存储容量总览（v3.126）

## 功能

设置 → 数据 → 顶部「存储容量总览」按数据类型显示总占用容量：

| key | 说明 | 来源 |
|---|---|---|
| `appdata` | 业务数据（菜品/库存/备忘/历史） | JS `compactStateForStorage(state)` 的 UTF-8 JSON 字节数 |
| `images` | 图片（菜品/日记/成果墙） | 桌面/Android 原生扫描 `media/images`、`media/pdfbooks` 按前缀归 books；其他目录按扩展名分类 |
| `videos` | 视频 | `media/videos` 及扩展名 |
| `books` | 书籍 / PDF | `media/pdfbooks` 与 pdf/epub/mobi/azw3 |
| `memos` | 备忘录文件 | 默认备忘目录 |
| `audio` | 音乐 / 音频 | `media/imported-music` 及扩展名 |
| `fonts` | 字体 | `media/fonts` 及扩展名 |
| `documents` | 文档 | doc/docx/xls/xlsx/ppt/pptx/txt/md/csv/json/rtf/odt |
| `migrated` | 迁移回退文件 | `media/migrated-folders` |
| `other` | 其他文件 | 其余文件 |
| `folder:<kind>` | 自定义文件夹 | 已选择的备份/导出/视频/图片/备忘/下载/书籍/音乐/字体/身体/恢复文件夹（SAF 或桌面路径） |

头部同时显示：应用数据合计（含文件总数）、设备已用/总容量/可用空间/已用百分比、进度条（≥80% warn，≥90% danger）；原生标记 truncated 时提示部分目录超过 20 万文件上限。

## 原生接口

- Android：`@JavascriptInterface public void requestStorageBreakdown()` → 后台线程 `buildStorageBreakdownJson()` → `notifyJsOnUi("onStorageBreakdown", json)`，JSON：`{ok,source:"android",total,free,truncated,categories:[{key,files,bytes}]}`。扫描 `mediaDir`、`memoDir` 及 `folder_<kind>` 的 SAF tree（递归 ≤8，`seen` 防环，预算 200000 文件）。`total/free` 来自 `StatFs(mediaDir)`。
- 桌面：`preload.js` `AndroidBridge.getStorageBreakdown()` → `ipcRenderer.sendSync('get-storage-breakdown')` → `desktop/main.js storageBreakdownInfo()` 同步扫描 `mediaRoot()`、`memosDefaultDir()`、`desktopState.folders` 各类路径；`seen` 去重并跳过被媒体目录包含的自定义文件夹；`total/free` 来自 `fs.statfsSync(userDataDir())`。
- 浏览器回退：无原生桥时（或 45 秒未回调）`buildStorageOverviewData(null, state, {webQuota})`，业务数据按实际 JSON 字节计算，媒体类别标 `unknownBytes:true` 显示「未统计」，设备容量用 `navigator.storage.estimate()`。

## 测试

- `tests/sim-device/storage-overview-3126.mjs`：35 项（见运行报告 `tests/sim-device/artifacts/storage-overview-3126-report.json`）。
- `tests/desktop-storage-overview-test.mjs`：16 项（真实临时目录；去重、跳过媒体内自定义文件夹并验证归属媒体分类、各分类文件数与字节数、总字节精确等于夹具）。
