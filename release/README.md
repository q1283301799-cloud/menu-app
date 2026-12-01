# Release APK

v3.6 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.6-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 6,682,131 | `c088878d235640f51e68904a123ce8b9bbb835d2b4d1bfb0f3718b9200ba2489` |
| `menu-v3.6-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 5,895,701 | `902e34117f0d3f588d67180d078393d60bfb35ba6f3586263018cb1fcdce1cff` |
| `menu-v3.6-universal.apk` | 不确定架构 / 兼容备用 | 12,105,312 | `fbe0f3c39aa8092c0385e17f5e3e3b01d6792a873ee92c0ced4d402d9cbb90be` |

- 包名：`com.dsh.menu`
- 版本：3.6（versionCode 27）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.6-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。
