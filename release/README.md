# Release APK

v3.22 按 ABI 拆分，优先下载与手机架构匹配的包：

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.22-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 9,124,035 | `2eaa70eaf8e75ff41e6224ead2e26fa82bc4d9202362f31824b1c30f64abedf3` |
| `menu-v3.22-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 7,448,361 | `518648b32808db4428f279d67362ea41ffe561681096c817ad00b7dc77444128` |
| `menu-v3.22-universal.apk` | 不确定架构 / 兼容备用 | 14,547,216 | `78a5220f5e1014501a60c549149d526e108c2958fc34b8d5921d1f796919b9ab` |

- 包名：`com.dsh.menu`
- 版本：3.22（versionCode 43）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

校验：

```powershell
Get-FileHash .\menu-v3.22-arm64.apk -Algorithm SHA256
```

> 仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。

















