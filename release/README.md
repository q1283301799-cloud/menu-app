# Release v3.25

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.25-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 6,718,931 | `2589c198fb0932a4341c0ef690280fe64768704da8c6b099203d7532b77e3ad2` |
| `menu-v3.25-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 5,932,501 | `47a7dc35bc107807211bc5866894563d6435d67707d3aa39af94f06847fb2f1e` |
| `menu-v3.25-universal.apk` | 不确定架构 / 兼容备用 | 12,142,112 | `c590df1b31088b86311bc61de2a224347609af3d95adee861e81e2d995bd4f25` |

- 包名：`com.dsh.menu`
- 版本：3.25（versionCode 46）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 三个包使用同一维护者签名

## 独立音乐包

内置音乐已从 APK 移除，音乐改为单独下载。

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-原创音乐10首.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

使用方式：

1. 下载并解压音乐包
2. 打开 App → 工具 → 音乐
3. 点「选择音乐文件夹」
4. 选择解压后的文件夹，自动导入

## 校验

```powershell
Get-FileHash .\menu-v3.25-arm64.apk -Algorithm SHA256
Get-FileHash .\MenuApp-原创音乐10首.zip -Algorithm SHA256
```

## 说明

- 音乐文件为项目原创编曲，不含《舌尖上的中国》或第三方版权音乐
- APK 不内置音乐，用户自行下载音乐包
