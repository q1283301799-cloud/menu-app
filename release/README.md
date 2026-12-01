# Release APK

v3.24 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.24-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 9,124,035 | `2ec3e8cf7331cecaae14362882490d80997478e809334621df96e3286c8555b7` |
| `menu-v3.24-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `fa574e302c46eb0ae4875939f9ee8f277fa6eb3af896e76b6f84dbe4a8471e09` |
| `menu-v3.24-universal.apk` | 不确定架构 / 兼容备用 | 14,547,216 | `cb929cdfe79d7d641b93d3dc123bd48a821dca166d2906b39aad76173178d3be` |

- 包名：`com.dsh.menu`
- 版本：3.24（versionCode 45）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.24-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。



















