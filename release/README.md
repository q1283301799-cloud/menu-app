# Release APK

`menu-v2.1.apk` 是当前仓库对应的已签名安装包。

- 包名：`com.dsh.menu`
- 版本：2.1（versionCode 12）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 大小：153,032 字节
- SHA-256：`f23b746d893a559f67b0be922a1513abdbb64cec41e3b793763949b240ff7e36`

校验：

```powershell
Get-FileHash .\menu-v2.1.apk -Algorithm SHA256
```

> 该 APK 使用维护者的固定签名。仓库不包含签名私钥；如果你用源码自行构建，签名不同，无法直接覆盖安装本 APK。
