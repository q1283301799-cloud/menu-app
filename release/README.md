# Release APK

v3.11 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.11-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 8,234,791 | `eee80962530a181e3d73b2e863380762651366e1741d96994dc63821b0fa64af` |
| `menu-v3.11-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `bc3c4306957b8ac83bbbfba7434bade3492a2fd405565185468de820c6b149a4` |
| `menu-v3.11-universal.apk` | 不确定架构 / 兼容备用 | 13,657,972 | `ef23d1324165305da6435e2c3e460c31ef850b5bd61bd9fb7f02ee517e6ba36f` |

- 包名：`com.dsh.menu`
- 版本：3.11（versionCode 32）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.11-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。





