# Gradle 构建（可选）

原项目使用 `build.ps1` 命令行构建，不需要 Android Studio。仓库同时提供可选的 Gradle 工程，便于用 Android Studio 打开。

## 要求

- JDK 17
- Android Studio Hedgehog 2023.1.1+ 或更新
- Android SDK Platform 35、Build-Tools 34.0.0
- 本地 `android/libs/` 下三个 libtorrent4j jar（仓库已包含）

## 打开

在 Android Studio 中选择 `Open`，目录选 `MenuApp/android`。

## 命令行

```bash
cd MenuApp/android
gradle :app:assembleDebug
```

或使用 Android Studio 的 Build APK。

## 说明

- `app/build.gradle` 的 `extractJniLibs` 任务会从 `
  libs/libtorrent4j-android-*.jar` 中解出 `libtorrent4j.so` 到生成的 jniLibs。
- Gradle 构建复用 `keystore.properties` 里的发布签名（不再是 debug 签名），`assembleRelease` 会把产物装到 `app/build/outputs/apk/release/`。密钥缺失时 release 任务会直接失败，详见 `SIGNING.md`。
- 版本号从 `AndroidManifest.xml` 读取，不要在 `build.gradle` 里另写一份。
- Gradle 构建与 `build.ps1` 产物结构一致，但不要同时运行两个构建。
