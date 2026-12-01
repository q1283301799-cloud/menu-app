# Release APK

v3.7 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.7-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 6,690,323 | `0d6c97c54a36cc51c49544c9e33b13fbaad7e8a1b24e492a9745e6bfda839969` |
| `menu-v3.7-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 5,899,797 | `2aa572bfbebc830d43b8795c223f33a76aedaaca72383df40b254536f493837f` |
| `menu-v3.7-universal.apk` | 不确定架构 / 兼容备用 | 12,113,504 | `1ca8d4f9439d9135a84a661eca9397e7ec81a8cf341aea8a9e53aa7f47c5de7a` |

- 包名：`com.dsh.menu`
- 版本：3.7（versionCode 28）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.7-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。

