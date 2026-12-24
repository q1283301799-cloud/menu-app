# Android 原生文案 i18n 审计（v3.158）

由 `python3 scripts/i18n_native_audit.py --write` 生成；CI 使用 `--check` 防止硬编码文案继续增加。

## 1. 资源字符串覆盖

- 默认资源 `res/values/strings.xml`：7 条
- 已补充语言目录：values-en, values-de, values-es, values-fr, values-ja, values-ko, values-ru
- 覆盖结果：全部语言 100% 覆盖

## 2. Java 硬编码中文清单统计

- 总计：580 条（仅作审计基线，不阻断现有代码；新增会触发 CI 失败）
- 分类：Dialog 24，Notification 24，Other 516，Toast 5，Widget 11

| 文件 | 条数 |
|---|---|
| MainActivity.java | 202 |
| NativeMigrationManager.java | 92 |
| MigrationZip.java | 44 |
| BaiduNetdiskClient.java | 27 |
| WebDavClient.java | 21 |
| PlayerActivity.java | 17 |
| P2PManager.java | 14 |
| NativeBackupBridge.java | 13 |
| NativeP2PManager.java | 12 |
| PdfBookRenderer.java | 12 |
| SimpleTimerService.java | 12 |
| MenuWidgetProvider.java | 11 |
| NativeDownloadManager.java | 11 |
| NativeAlarmManager.java | 10 |
| P2PService.java | 10 |
| CrashReporter.java | 9 |
| CookingTimerService.java | 8 |
| LocalServer.java | 8 |
| FileTreeUtils.java | 7 |
| DownloadService.java | 6 |

## 3. 通知 / 弹窗 / 小组件 / Toast 优先校对清单

| 文件:行 | 类别 | 文案 |
|---|---|---|
| CookingTimerService.java:89 | Notification | 厨房调度进行中 |
| CookingTimerService.java:93 | Notification | 停止 |
| CookingTimerService.java:130 | Notification | 所有菜已完成 |
| CookingTimerService.java:149 | Notification | 厨房调度 |
| CookingTimerService.java:150 | Notification | 并行烹饪剩余时间和完成提醒 |
| CrashReporter.java:107 | Dialog | 复制日志 |
| CrashReporter.java:113 | Toast | 日志已复制 |
| CrashReporter.java:117 | Dialog | 关闭 |
| DownloadService.java:50 | Notification | 后台下载中 |
| DownloadService.java:68 | Notification | 后台下载 |
| DownloadService.java:69 | Notification | 多线程下载进度 |
| MainActivity.java:321 | Dialog | 页面连续异常 |
| MainActivity.java:322 | Dialog | WebView 渲染进程多次异常。可以重启应用，或先清理缓存后再试。 |
| MainActivity.java:323 | Dialog | 重启应用 |
| MainActivity.java:329 | Dialog | 退出 |
| MainActivity.java:406 | Dialog | 无法启动本地数据服务 |
| MainActivity.java:407 | Dialog | 固定端口 18765 被占用，应用不会切换地址以免已保存的数据看似丢失。\n\n请关闭占用该端口的应用后点击“重试”；如仍失败可重启手机后再试。 |
| MainActivity.java:409 | Dialog | 重试 |
| MainActivity.java:412 | Dialog | 退出 |
| MainActivity.java:1323 | Dialog | 导出成功 |
| MainActivity.java:1325 | Dialog | 打开文件夹 |
| MainActivity.java:1333 | Dialog | 路径已复制 |
| MainActivity.java:1336 | Dialog | 关闭 |
| MainActivity.java:1689 | Notification | P2P 服务正在启动，请稍后再试 |
| MainActivity.java:3398 | Dialog | 导入视频 |
| MainActivity.java:3398 | Dialog | 正在检查文件与存储空间… |
| MainActivity.java:3493 | Dialog | 视频已保存到手机： |
| MainActivity.java:3501 | Dialog | 导入视频失败： |
| MenuWidgetProvider.java:40 | Widget | 今日菜单 |
| MenuWidgetProvider.java:41 | Widget | 早：— |
| MenuWidgetProvider.java:42 | Widget | 午：— |
| MenuWidgetProvider.java:43 | Widget | 晚：— |
| MenuWidgetProvider.java:56 | Widget | 过期  |
| MenuWidgetProvider.java:56 | Widget |  样 ·  |
| MenuWidgetProvider.java:56 | Widget | 临期  |
| MenuWidgetProvider.java:56 | Widget |  样 ·  |
| MenuWidgetProvider.java:57 | Widget | 剩菜  |
| MenuWidgetProvider.java:57 | Widget |  份 |
| MenuWidgetProvider.java:74 | Widget | 点按打开菜单 App |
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
| ReminderScheduler.java:130 | Notification | 菜单提醒 |
| ReminderScheduler.java:131 | Notification | 做饭、備菜、计时等提醒 |
| ReminderScheduler.java:142 | Notification | 菜单提醒 |
| SimpleTimerService.java:64 | Notification | 厨房计时器 |
| SimpleTimerService.java:65 | Notification | 主计时器与多计时器倒计时、完成提醒 |
| SimpleTimerService.java:162 | Notification | 计时进行中 |
| SimpleTimerService.java:188 | Notification | 计时完成 |
| SimpleTimerService.java:189 | Notification |  时间到 |
| SimpleTimerService.java:189 | Notification | 计时时间到 |

## 4. 后续建议

- 将上表高优先级文案迁移到 `res/values/strings.xml`，并在 7 个语言目录同步译校。
- 原生通知/小组件语言目前跟随 Android 系统 locale；WebView 内语言切换不影响系统组件，属于预期行为。
- 每次新增原生 UI 文案时同步更新基线并补对应语言资源。
