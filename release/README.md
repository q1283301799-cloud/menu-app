# Release APK

v3.16 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.16-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 7,980,903 | `2677c207aa68dea3d7eb90d2d4e29eedc37ae719a073057d36e3e8f4e815051c` |
| `menu-v3.16-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `0cbbefd0e671c2644451378671985e5843a495f8aea88e5136e1d4149cfaebf4` |
| `menu-v3.16-universal.apk` | 不确定架构 / 兼容备用 | 13,404,084 | `d7ea4516f5ae222bbca159eef9d3aaff282fd98bdc8a78bf7676eefc13c4c389` |

- 包名：`com.dsh.menu`
- 版本：3.16（versionCode 37）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.16-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。










