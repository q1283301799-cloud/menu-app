# Release APK

v3.21 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.21-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 9,128,131 | `a0535b051ef4f4f8a8aa8e23d0985da5162c0cbaac0b35f5f76c58a6ff9ccce6` |
| `menu-v3.21-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `1c880b46fd0fca492516d0655d34df96f30fd65c05b7bbdaec52ec049cebe356` |
| `menu-v3.21-universal.apk` | 不确定架构 / 兼容备用 | 14,551,312 | `2e4e1267eba22f07568bd19e2f845657243b92c2f59a9ba7f400c3a7e0a4f652` |

- 包名：`com.dsh.menu`
- 版本：3.21（versionCode 42）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.21-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。
















