# Release 说明

发布页：<https://github.com/q1283301799-cloud/menu-app/releases>

## 当前仓库内保留的发布物

### v3.105（versionCode 126，已发布）

| 文件 | 适用设备 | 大小（字节） | SHA-256 |
|---|---|---:|---|
| `menu-v3.105-arm64.apk` | 现代 Android（arm64-v8a） | 8,890,589 | `384c4d9f3ba2a2b37b8c7dc1f3537185e807704d46f4bd4598d868cee13d49d8` |
| `menu-v3.105-armv7.apk` | 32 位老设备（armeabi-v7a） | 8,104,159 | `1662bce86eaa55889a22b699adfd1f5da8f6ceffd29a2d941c5a9d223184961e` |
| `menu-v3.105-universal.apk` | 兼容备用 | 14,313,770 | `631b69e95270ee65ef86807c24671a66ed6b76008461633db6b61c657c442a1e` |

### v3.104（versionCode 125，保留对照）

| 文件 | 适用设备 | 大小（字节） | SHA-256 |
|---|---|---:|---|
| `menu-v3.104-arm64.apk` | 现代 Android（arm64-v8a） | 8,890,589 | `46b2fa3932afebf069726a5ee1f49430d9f2ca020eb526fab974bd645e6ac1e0` |
| `menu-v3.104-armv7.apk` | 32 位老设备（armeabi-v7a） | 8,104,159 | `239e41d81427d3682813549242b8e09857f4755ff7a376537c9ebdfdb084ded1` |
| `menu-v3.104-universal.apk` | 兼容备用 | 14,313,770 | `ae4009f85416037fad49fc133c11b53c8b5967c86eb61c708a534d5c1e338486` |

- 当前源码版本为 **v3.106**（versionCode 127，尚未出包）：修复菜谱探索 / 两级标签 / 烹饪展示墙 / 网盘完整备份（含视频与 PDF 书页）/ 并行烹饪调度，详见 `CHANGELOG.md`；按 `docs/BUILD.md` 构建后把 v3.106 三个 APK 放入本目录，并同步更新 `SHA256SUMS.txt` 与 README
- 校验：`sha256sum -c SHA256SUMS.txt`（Windows 可用 `certutil -hashfile <文件> SHA256` 对照）
- 源码压缩包不包含本目录下的 APK、音乐包与测试产物；音乐包不再随仓库分发
- 已清理 v3.85 旧 APK、音乐包与测试截图/报告；历史版本请到 GitHub Releases 下载

> APK 使用维护者固定签名；不要重新生成签名密钥，否则无法覆盖安装旧版本。
