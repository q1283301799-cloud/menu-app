# Release APK

v3.17 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.17-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 7,722,855 | `cb659fbbbb85412ebf1667912ece8a6a9a71c22075834bcbd340274308cfcba7` |
| `menu-v3.17-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `16417ffa513f3ed0ecc3eaa3383fc75f2c82c57eda4bef63f7f9eabc414779be` |
| `menu-v3.17-universal.apk` | 不确定架构 / 兼容备用 | 13,146,036 | `1ed3e229fd7387f21f4f19069f9a3929641a702b718647e820b4adcd284cf33d` |

- 包名：`com.dsh.menu`
- 版本：3.17（versionCode 38）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.17-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。











