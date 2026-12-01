# Release APK

v3.8 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.8-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 6,694,419 | `08b3280c678ae1e31880d9250de80ed8cd3a2db716e4b496596e628cedc3727e` |
| `menu-v3.8-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 5,907,989 | `ccce03ec372b1e80db0e62408bd709d174c19acfe9e27210b606db723a907630` |
| `menu-v3.8-universal.apk` | 不确定架构 / 兼容备用 | 12,117,600 | `c2308a102c36ff19e70afe26ce295420c53b1f79ab49da16aad9549405b611cc` |

- 包名：`com.dsh.menu`
- 版本：3.8（versionCode 29）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.8-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。


