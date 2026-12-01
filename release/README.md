# Release APK

v3.12 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.12-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 8,238,887 | `4e27555cd906d021995bd7bb40845082408f38288c2979d392893a55fa94de1a` |
| `menu-v3.12-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `22b6cfe8bcba0e93c31581489f3701d5a4985224c9637e5896a83a42517b406f` |
| `menu-v3.12-universal.apk` | 不确定架构 / 兼容备用 | 13,662,068 | `799e76e9c3c8a6d668e33ed07d8d252dd2b239a5e9d45a0e316b698498ab828e` |

- 包名：`com.dsh.menu`
- 版本：3.12（versionCode 33）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.12-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。






