# 仓库体积审计（v3.152）

> 由 `python scripts/repo_size_audit.py --write-doc` 生成。阈值：单文件 > 1MB 需在白名单内。

## 被 Git 跟踪的最大文件

| 字节 | 文件 | 是否白名单 |
|---|---|---|
| 6210960 | `android/libs/libtorrent4j-android-arm64-2.1.0-39.jar` | 是 |
| 5423797 | `android/libs/libtorrent4j-android-arm-2.1.0-39.jar` | 是 |
| 1729300 | `i18n/translation-cache.json` | 是 |
| 834465 | `android/libs/libtorrent4j-2.1.0-39.jar` | 是 |
| 607650 | `android/libs/zxing-core-3.5.3.jar` | 是 |
| 500006 | `android/app/assets/js/app-core.js` | - |
| 425732 | `android/app/assets/fonts/noto-sans-sc.woff2` | 是 |
| 368772 | `android/app/assets/fonts/lxgw-wen-kai.woff2` | 是 |
| 271614 | `android/app/assets/js/i18n-auto-ru.js` | - |
| 258582 | `docs/screenshots/terms.png` | 是 |
| 217129 | `android/app/assets/js/i18n-auto-ja.js` | - |
| 213398 | `android/app/src/com/dsh/menu/MainActivity.java` | - |
| 205389 | `android/app/assets/js/i18n-auto-es.js` | - |
| 202210 | `android/app/assets/js/i18n-auto-fr.js` | - |
| 196823 | `android/app/assets/js/i18n-auto-de.js` | - |

## 白名单说明

- `android/libs/libtorrent4j-*.jar`、`zxing-core-3.5.3.jar`：离线 P2P / 条码识别必需的原生/Java 依赖，不可移除。
- `i18n/translation-cache.json`：离线翻译缓存，保证自动字典可复现，纳入仓库避免生成漂移。
- `android/app/assets/fonts/*.woff2`：子集化字体（各 < 430KB）。
- `docs/screenshots/*.png`：文档截图。
- 发布 APK / EXE 不入库（`.gitignore` 忽略），仅在 Release 上传；源码包约 17MB 主要由上述 libtorrent jar 构成。

未登记的 >1MB 文件数：0；禁止入库的 APK/EXE 数：0。
