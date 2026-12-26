# Android 原生文案 i18n 审计（v3.158）

由 `python3 scripts/i18n_native_audit.py --write` 生成；CI 使用 `--check` 防止硬编码文案继续增加。

## 1. 资源字符串覆盖

- 默认资源 `res/values/strings.xml`：136 条
- 已补充语言目录：values-en, values-de, values-es, values-fr, values-ja, values-ko, values-ru
- 覆盖结果：全部语言 100% 覆盖

## 2. Java 硬编码中文清单统计

- 总计：419 条（仅作审计基线，不阻断现有代码；新增会触发 CI 失败）
- 分类：Exception 174，Log 8，Other 237

| 文件 | 条数 |
|---|---|
| NativeMigrationManager.java | 90 |
| MainActivity.java | 74 |
| MigrationZip.java | 44 |
| NativeStorageLayout.java | 41 |
| NativeImageImportManager.java | 29 |
| BaiduNetdiskClient.java | 26 |
| WebDavClient.java | 21 |
| NativeSensorManager.java | 14 |
| P2PManager.java | 14 |
| NativeBackupBridge.java | 13 |
| NativeDownloadManager.java | 11 |
| PdfBookRenderer.java | 11 |
| FileTreeUtils.java | 7 |
| NativeP2PManager.java | 6 |
| NativeMediaActions.java | 4 |
| NativeAlarmManager.java | 3 |
| NativeFontManager.java | 3 |
| P2PService.java | 3 |
| NativeMusicManager.java | 2 |
| LocalServer.java | 1 |

## 3. 通知 / 弹窗 / 小组件 / Toast 优先校对清单

| 文件:行 | 类别 | 文案 |
|---|---|---|

## 4. 后续建议

- 将上表高优先级文案迁移到 `res/values/strings.xml`，并在 7 个语言目录同步译校。
- 原生通知/小组件语言目前跟随 Android 系统 locale；WebView 内语言切换不影响系统组件，属于预期行为。
- 每次新增原生 UI 文案时同步更新基线并补对应语言资源。
