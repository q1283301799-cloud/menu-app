# Android 源码

这里是 App 的 Android 外壳和前端资源。

- `app/assets/index.html`：单文件前端
- `app/src/com/dsh/menu/`：Java 原生代码
- `app/res/`：图标与资源
- `build.ps1`：无 Gradle 构建脚本
- `build.cmd`：Windows 双击入口

构建说明见 [`../docs/BUILD.md`](../docs/BUILD.md)。

## 快速构建

```powershell
$env:ANDROID_HOME = "C:\Users\you\AppData\Local\Android\Sdk"
$env:JAVA_HOME = "C:\Program Files\Java\jdk-17"
powershell -NoProfile -ExecutionPolicy Bypass -File .\build.ps1 -VersionCode 81 -VersionName "3.60"
```

产物：`menu.apk`。

## 注意

- 不要提交 `keystore/`、`build/`、`menu.apk`
- Release APK 使用维护者签名，源码构建需要自己的 keystore
- 版本号变化后，应用会重新弹出使用守则





































































