# Release APK

v3.9 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.9-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 8,230,695 | `2556490fd4308b8778cdd2b891c9095eb87c6501df4fe5610060f7f207726de7` |
| `menu-v3.9-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,444,265 | `214505f91acf37e427303e7f2fb075db783d136eccede4a62a3ed3d0c94b372f` |
| `menu-v3.9-universal.apk` | 不确定架构 / 兼容备用 | 13,653,876 | `eb2fde13ca64bf7efd5a09334ac1356cb9015e4569ecfcfc924e854ea4c1e9d9` |

- 包名：`com.dsh.menu`
- 版本：3.9（versionCode 30）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.9-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。



