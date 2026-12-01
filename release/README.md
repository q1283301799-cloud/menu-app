# Release APK

v3.18 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.18-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 7,722,855 | `6b71917c58f8b26509f77db6aede57e90b8bfa0eccc4a337684e68eeaac6b2b3` |
| `menu-v3.18-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `cc8fd2deff7f6c95d4b9601730ef1eb9625c1abf6adb6618057cd5f1e0d2c504` |
| `menu-v3.18-universal.apk` | 不确定架构 / 兼容备用 | 13,146,036 | `7aeeb03af5ae85b3e739019e0d2795f82c7cdf2f62f72e783c575ab08253c31d` |

- 包名：`com.dsh.menu`
- 版本：3.18（versionCode 39）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.18-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。












