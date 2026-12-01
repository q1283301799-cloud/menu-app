# Release APK

v3.14 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.14-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 8,247,079 | `c81463714ee2fdefaa8dfb57baefc05cb77d101d9c806f0a9e97a8a850e8b9f3` |
| `menu-v3.14-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `068e880a063709b40af8e1a9a48e7d6a51a648188568da47d244b347f4661331` |
| `menu-v3.14-universal.apk` | 不确定架构 / 兼容备用 | 13,670,260 | `37747d6acccdc4342aa04b51531e72b9227782bb9cc38e014312a85d660e81ae0` |

- 包名：`com.dsh.menu`
- 版本：3.14（versionCode 35）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.14-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。








