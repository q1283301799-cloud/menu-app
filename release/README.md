# Release APK

v3.23 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.23-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 9,124,035 | `c24c3648af4c1715bbd8cad87a6ff1608e43bdb1c844b40208820a59293303d9` |
| `menu-v3.23-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `d5dd9837df649c8df8a1ca8e787145c8ab65af69a69f1d444da4f5265fd9a7db` |
| `menu-v3.23-universal.apk` | 不确定架构 / 兼容备用 | 14,547,216 | `3c3c23f64a045d291863c1253eaed98059a3816bb20851aefcceddcc985a0a1f` |

- 包名：`com.dsh.menu`
- 版本：3.23（versionCode 44）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.23-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。


















