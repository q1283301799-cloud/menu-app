# 构建与签名

本项目不使用 Gradle。`android/build.ps1` 直接调用 Android SDK 的 `aapt2`、`d8`、`zipalign`、`apksigner` 完成打包。

## 1. 环境

- Windows 10 / 11
- JDK 17（需要 `javac.exe`、`keytool.exe`）
- Android SDK：
  - `build-tools/34.0.0` 或更高（需要 `aapt2`、`d8.bat`、`zipalign`、`apksigner`）
  - `platforms/android-35` 或 `android-34`（需要 `android.jar`）

设置环境变量：

```powershell
$env:ANDROID_HOME = "C:\Users\you\AppData\Local\Android\Sdk"
$env:JAVA_HOME = "C:\Program Files\Java\jdk-17"
```

也可以显式传参：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\android\build.ps1 `
  -AndroidSdk "D:\Android\Sdk" `
  -JdkHome "D:\Java\jdk-17" `
  -BuildTools "34.0.0" `
  -Platform "android-35"
```

不传 `-BuildTools` / `-Platform` 时，脚本会自动选择目录名最大的版本。

## 2. 构建

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\android\build.ps1 -VersionCode 130 -VersionName "3.109"
```

或双击 `android\build.cmd`。

产物：

```
android\menu.apk
```

中间文件在 `android\build\`，可随时删除。

## 3. 版本号

每次发布请同时递增：

- `-VersionCode`（整数，必须递增）
- `-VersionName`（用户可见版本）
- `android/app/AndroidManifest.xml` 内的 `android:versionCode` / `android:versionName`

`aapt2 link` 使用命令行参数，Manifest 中的值用于源码可读性；两处应保持一致。

## 4. 签名

### 自动生成调试 keystore

如果 `android\keystore\menu.jks` 不存在，构建脚本会自动生成：

- 路径：`android\keystore\menu.jks`
- alias：`menu`
- store/key 密码：`android`

该目录已被 `.gitignore` 忽略。**不要提交，也不要用它发布正式版本。**

### 使用自己的 keystore

```powershell
$env:MENU_STORE_PASS = "your-store-pass"
$env:MENU_KEY_PASS = "your-key-pass"

powershell -NoProfile -ExecutionPolicy Bypass -File .\android\build.ps1 `
  -Keystore "D:\keys\menu-release.jks" `
  -KeyAlias "menu" `
  -VersionCode 130 `
  -VersionName "3.109"
```

也可以直接传 `-StorePass` / `-KeyPass`，但不建议写在命令历史里。

### 覆盖升级

Android 只允许**同一包名 + 同一签名**的 APK 覆盖安装。请妥善备份 keystore；丢失后只能卸载重装，本地数据会丢失。

## 5. 验证 APK

```powershell
# 版本信息
& "$env:ANDROID_HOME\build-tools\34.0.0\aapt2.exe" dump badging .\android\menu.apk

# 签名
& "$env:ANDROID_HOME\build-tools\34.0.0\apksigner.bat" verify --print-certs .\android\menu.apk

# 哈希
Get-FileHash .\android\menu.apk -Algorithm SHA256
```

预期包名：`com.dsh.menu`。

## 6. 安装

```powershell
adb install -r .\android\menu.apk
```

或在手机上打开 APK，允许「安装未知来源应用」。

## 7. 构建 Windows 桌面版（EXE）

桌面版位于 `desktop/`，使用 Electron + electron-builder，复用 `android/app/assets` 中的同一套 H5 资源。

环境：Windows 10/11 x64、Node.js 22+。首次构建会下载 Electron 与打包工具，国内可设置镜像。

```powershell
cd desktop
npm install
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR = "https://npmmirror.com/mirrors/electron-builder-binaries/"
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
npm run dist
```

产物：

```
dist-desktop\MenuApp-3.109.0-portable-x64.exe
```

- 应用 ID：`com.dsh.menu.desktop`，便携版单文件，无需安装
- 主进程在 `127.0.0.1` 随机端口启动本地静态服务，托管界面资源与用户媒体目录
- 开发调试：`cd desktop && npm start`，按 F12 打开开发者工具
- 用户数据（图片/视频/备忘录/桌面状态）保存在 Electron 的 `userData` 目录，不会因替换 EXE 丢失

## 8. 常见问题

### `Android SDK not found`

检查 `ANDROID_HOME` 是否指向包含 `build-tools` 和 `platforms` 的目录。

### `aapt2.exe` / `d8.bat` 找不到

`-BuildTools` 指定的目录不存在，或 SDK 未安装 build-tools。运行：

```powershell
sdkmanager "build-tools;34.0.0" "platforms;android-35"
```

### `javac` 版本不对

需要 JDK 17。`java -version` 和 `$env:JAVA_HOME` 必须一致。

### 签名后无法覆盖安装

新旧 APK 签名不同。请使用同一个 keystore 重新构建，或卸载旧版本（会清除本地数据）。

### PowerShell 执行策略

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\android\build.ps1
```








































































