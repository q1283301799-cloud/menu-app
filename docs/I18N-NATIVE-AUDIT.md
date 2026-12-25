# Android 原生文案 i18n 审计（v3.162）

由 `python3 scripts/i18n_native_audit.py --write` 生成；CI 使用 `--check` 防止硬编码文案继续增加。

## 1. 资源字符串覆盖

- 默认资源 `res/values/strings.xml`：38 条
- 已补充语言目录：values-en, values-de, values-es, values-fr, values-ja, values-ko, values-ru
- 覆盖结果：全部语言 100% 覆盖

## 2. Java 硬编码中文清单统计

- 总计：595 条（仅作审计基线，不阻断现有代码；新增会触发 CI 失败）
- 分类：Dialog 24，Notification 7，Other 559，Toast 5

| 文件 | 条数 |
|---|---|
| MainActivity.java | 186 |
| NativeMigrationManager.java | 93 |
| NativeStorageLayout.java | 50 |
| MigrationZip.java | 44 |
| BaiduNetdiskClient.java | 27 |
| WebDavClient.java | 21 |
| NativeSensorManager.java | 18 |
| PlayerActivity.java | 17 |
| P2PManager.java | 14 |
| NativeBackupBridge.java | 13 |
| NativeP2PManager.java | 12 |
| PdfBookRenderer.java | 12 |
| NativeDownloadManager.java | 11 |
| LocalServer.java | 10 |
| NativeAlarmManager.java | 10 |
| P2PService.java | 10 |
| CrashReporter.java | 9 |
| FileTreeUtils.java | 7 |
| NativePdfManager.java | 5 |
| NativeBarcodeScanner.java | 4 |

## 3. 通知 / 弹窗 / 小组件 / Toast 优先校对清单

| 文件:行 | 类别 | 文案 |
|---|---|---|
| CrashReporter.java:107 | Dialog | 复制日志 |
| CrashReporter.java:113 | Toast | 日志已复制 |
| CrashReporter.java:117 | Dialog | 关闭 |
| MainActivity.java:294 | Dialog | 页面连续异常 |
| MainActivity.java:295 | Dialog | WebView 渲染进程多次异常。可以重启应用，或先清理缓存后再试。 |
| MainActivity.java:296 | Dialog | 重启应用 |
| MainActivity.java:302 | Dialog | 退出 |
| MainActivity.java:374 | Dialog | 无法启动本地数据服务 |
| MainActivity.java:375 | Dialog | 固定端口 18765 被占用，应用不会切换地址以免已保存的数据看似丢失。\n\n请关闭占用该端口的应用后点击“重试”；如仍失败可重启手机后再试。 |
| MainActivity.java:377 | Dialog | 重试 |
| MainActivity.java:380 | Dialog | 退出 |
| MainActivity.java:988 | Dialog | 导出成功 |
| MainActivity.java:990 | Dialog | 打开文件夹 |
| MainActivity.java:998 | Dialog | 路径已复制 |
| MainActivity.java:1001 | Dialog | 关闭 |
| MainActivity.java:1352 | Notification | P2P 服务正在启动，请稍后再试 |
| MainActivity.java:3108 | Dialog | 导入视频 |
| MainActivity.java:3108 | Dialog | 正在检查文件与存储空间… |
| MainActivity.java:3204 | Dialog | 视频已保存到手机： |
| MainActivity.java:3212 | Dialog | 导入视频失败： |
| NativeAlarmManager.java:157 | Dialog | 导入铃声 |
| NativeAlarmManager.java:157 | Dialog | 正在复制音频文件… |
| NativeAlarmManager.java:187 | Dialog | 铃声已设置： |
| NativeAlarmManager.java:194 | Dialog | 导入铃声失败： |
| NativePdfManager.java:42 | Dialog | 导入 PDF |
| NativePdfManager.java:42 | Dialog | 正在渲染页面… |
| P2PService.java:70 | Notification | 已取消 |
| P2PService.java:100 | Notification | 下载完成： |
| P2PService.java:105 | Notification | 下载失败： |
| P2PService.java:187 | Notification | 菜单 · P2P 下载 |
| P2PService.java:210 | Notification | P2P 下载 |
| P2PService.java:211 | Notification | P2P 下载进度与取消 |
| PlayerActivity.java:276 | Toast | 没有视频地址 |
| PlayerActivity.java:336 | Toast | 视频播放失败（ |
| PlayerActivity.java:343 | Toast | 无法打开视频： |
| PlayerActivity.java:364 | Toast | 播放控制失败： |

## 4. 后续建议

- 将上表高优先级文案迁移到 `res/values/strings.xml`，并在 7 个语言目录同步译校。
- 原生通知/小组件语言目前跟随 Android 系统 locale；WebView 内语言切换不影响系统组件，属于预期行为。
- 每次新增原生 UI 文案时同步更新基线并补对应语言资源。
