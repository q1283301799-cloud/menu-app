# Release APK

v3.10 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.10-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 8,234,791 | `5ae143816773d97648132bc343b9435d7d577dc48cac0eb6e90fddab17348b41` |
| `menu-v3.10-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `a698adf40fc47fedba4fb4fce83fc72a4d19100977bab934d87a88b73fc88609` |
| `menu-v3.10-universal.apk` | 不确定架构 / 兼容备用 | 13,657,972 | `7479bb890679d2986b1c22dae7d9557e475c4e2b12ae4d3176662cbc82ee135b` |

- 包名：`com.dsh.menu`
- 版本：3.10（versionCode 31）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.10-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。




