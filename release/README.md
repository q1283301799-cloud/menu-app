# Release APK

v3.13 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.13-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 8,247,079 | `d94b7674431fe57609160919e6cf404929087b8f58fbebcd29542459a9f39bc9` |
| `menu-v3.13-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `f4ac21cb72a6f9d66ca3ef35c0d852eaf75f65ddd01bc1a7965c7e80ac9c792d` |
| `menu-v3.13-universal.apk` | 不确定架构 / 兼容备用 | 13,670,260 | `7edd0c8028aeb09a483317ba0db525d441f8b5f2efbc8a57ce9eb1dc7ca4ca9f` |

- 包名：`com.dsh.menu`
- 版本：3.13（versionCode 34）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.13-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。







