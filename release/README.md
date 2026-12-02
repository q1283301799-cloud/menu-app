# Release v3.47

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.47-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 10,176,329 | `c13b71697ed3bd2eef7962cef6a495a15e868f93f97b6d52a983833c5f00890f` |
| `menu-v3.47-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 9,389,899 | `2895079d891d0242aec6ffada69b024f4727113821c034c739a8f5a33bc8da9b` |
| `menu-v3.47-universal.apk` | 不确定架构 / 兼容备用 | 15,599,510 | `bcfa8164514a1fd8613e9320044fbe4b5b1679239bc3b83dc01a760d63f0b8bd` |

- 包名：`com.dsh.menu`
- 版本：3.47（versionCode 68）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.47 设置里加入构建信息

设置 → 数据 → 构建信息，显示：

- 应用版本（含 versionCode）
- 包名 `com.dsh.menu`
- 编译 SDK：API 35（Android 15）
- targetSdk：34（Android 14）
- minSdk：24（Android 7.0）
- Build-Tools：34.0.0
- aapt2：2.19-10229193
- JDK：OpenJDK 17.0.2
- Android Studio：未使用（命令行构建）
- Gradle：未使用
- 构建链：aapt2 → javac → d8 → zipalign → apksigner
- 支持架构：arm64-v8a / armeabi-v7a / universal

说明：本应用不是 Android Studio 工程，没有 Gradle 文件，使用固定 JDK/SDK 命令行打包。

## 测试

- 构建信息渲染正常
- 版本号读取原生 `getAppVersion`
- 设置数据页加载不报错
- 控制台零错误；编译/签名通过

未真机验证：无（仅 UI 信息展示）。

> APK 使用维护者固定签名。
