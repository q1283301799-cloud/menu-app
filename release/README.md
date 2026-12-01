# Release APK

v3.20 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.20-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 9,128,131 | `27cb2bd44b6491287b6550a06c90dc79c71f5c9bad640894425b768a8d497513` |
| `menu-v3.20-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `2763e58be5f42a24b56c297335217d7e4935bd35af6546e53800834ec83d41ef` |
| `menu-v3.20-universal.apk` | 不确定架构 / 兼容备用 | 14,551,312 | `65a9b7d66e01064114e2f6ee83d04b3ca48785244584e954c3f47af394c46163` |

- 包名：`com.dsh.menu`
- 版本：3.20（versionCode 41）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.20-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。















