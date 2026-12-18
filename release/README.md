# Release 说明

发布页：<https://github.com/q1283301799-cloud/menu-app/releases>

## 当前仓库内保留的发布物

### v3.108（versionCode 129，已发布，GitHub Releases 资产）

| 文件 | 适用平台 | 大小（字节） | SHA-256 |
|---|---|---:|---|
| `menu-v3.108-arm64.apk` | 现代 Android（arm64-v8a） | 8,878,301 | `fdadae0e22b8f54a1411266f7af7a97e08836cfebaabe31fc6caf718140bd57b` |
| `menu-v3.108-armv7.apk` | 32 位老设备（armeabi-v7a） | 8,091,871 | `258feef16cd66b61a5f9be43311bcfcfaf6b5801cb7fcfaf03332fd4fd940c72` |
| `menu-v3.108-universal.apk` | 兼容备用 | 14,301,482 | `8f877e0f0d6061cf285cc895e1be25303bb6d08b08f13ee008fed0e0db24e3c2` |
| `MenuApp-3.108.0-portable-x64.exe` | Windows 10/11 x64 便携版 | 112,733,728 | `e0c4db980b4cda53b6f6c259c0c3517cf154320b1ab64cb97a42bea9ced0eeed` |

> v3.108 的 APK（约 31MB）与 EXE（约 107MB）作为 GitHub Releases 资产发布，不提交进 Git 仓库以控制仓库体积。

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

- 当前源码版本为 **v3.108**（Android versionCode 129；桌面版 3.108.0）：移除烹饪展示照片墙与烹饪日记，保留菜品图片与外观图片墙（菜品图片+背景图）；新增 Windows Electron 便携 EXE；详见 `CHANGELOG.md` 与 GitHub Releases 资产
- 桌面版：`MenuApp-3.108.0-portable-x64.exe`（Windows 10/11 x64 便携版，数据保存于用户目录）
- 校验：`sha256sum -c SHA256SUMS.txt`（Windows 可用 `certutil -hashfile <文件> SHA256` 对照）
- 源码压缩包不包含本目录下的 APK、音乐包与测试产物；音乐包不再随仓库分发
- 已清理 v3.85 旧 APK、音乐包与测试截图/报告；历史版本请到 GitHub Releases 下载

> APK 使用维护者固定签名；不要重新生成签名密钥，否则无法覆盖安装旧版本。
