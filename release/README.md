# Release v3.31

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.31-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 7,153,327 | `dd5d54e85a21991a05bec54a7e2df53473f8923dc2531cd803907ca65a4a58b0` |
| `menu-v3.31-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 6,366,897 | `84dcf15b93a88f7ed19c24d7dd1c203d8c7ff4849ff545df73821b39699fe8c2` |
| `menu-v3.31-universal.apk` | 不确定架构 / 兼容备用 | 12,576,508 | `895f8aa0515c7d1fcb8d52d931f087026b4a9fed2c4daaf7a7e8c6910dce6691` |

- 包名：`com.dsh.menu`
- 版本：3.31（versionCode 52）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.31 图片墙

- 设置 → 外观新增「图片墙」
- 自动收集菜品图片和背景图
- 三列缩略图，懒加载
- 点图片可预览
- 单张保存到自定义文件夹
- 全部保存
- 支持自定义 SAF 保存目录（folder_image）
- 未选择目录时保存到系统下载目录
- 图片不会上传

## 测试

- 图片墙缩略图/空状态
- 图片预览弹窗层级正常
- data URL 图片转 PNG 保存成功
- 保存到 image 文件夹类型
- 控制台零错误；APK 编译/签名通过

未真机验证：Android SAF 实际目录、WebView 下大图保存。

> APK 使用维护者固定签名。
