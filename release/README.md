# Release APK

v3.19 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.19-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 7,722,855 | `9c694d0d7336136cf4a0e33f2bca2b47aea2ef8275ede6c140f0abaa28cbcbee` |
| `menu-v3.19-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `99cbf880c9969dd21f91fafec2743757221babf625e4c29ae81ec1fdbfa7ef7` |
| `menu-v3.19-universal.apk` | 不确定架构 / 兼容备用 | 13,146,036 | `5e56ccb5bcce052a52317cdeb1a65686122f9918b3d15ec0450274da1532cfd0` |

- 包名：`com.dsh.menu`
- 版本：3.19（versionCode 40）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.19-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。














