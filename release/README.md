# Release APK

v3.15 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.15-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 8,255,271 | `446832b5890711d967d374cb4005c566b6e482823406ee332e387f45cdaccb5f` |
| `menu-v3.15-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `708a081ef8a5426b94d876ff136054a4ac30154416083543a571565c240d5264` |
| `menu-v3.15-universal.apk` | 不确定架构 / 兼容备用 | 13,678,452 | `9afa91cbd51fccf7936ba4b6526a61c928297fcac19df9720ef740a3f6c430ad` |

- 包名：`com.dsh.menu`
- 版本：3.15（versionCode 36）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.15-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。









