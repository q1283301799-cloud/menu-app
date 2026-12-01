# Release v3.39

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.39-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 10,557,477 | `292f391eac0c9b7e07e7a9cc295474e462d6fa01aa9fdd1a0a17e82dda3a04c5` |
| `menu-v3.39-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 9,771,047 | `4e0d5b497b56eea3bb19cd866a6aa1ffe7882bdbe66b157211874e5506578a32` |
| `menu-v3.39-universal.apk` | 不确定架构 / 兼容备用 | 15,980,658 | `b31c6bcb68f1fef753a9a8a2e68fc79b77ccb4a5a3229af03e18c41e4a0bcb5f` |

- 包名：`com.dsh.menu`
- 版本：3.39（versionCode 60）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.39 PDF 加载修复 + 500MB

### PDF 解析库加载失败修复
- PDF.js 从 3.11 换回兼容性更好的 2.16 legacy
- 新增原生资源回退：
  - 如果 `vendor/pdf.min.js` 直连失败，通过 `AndroidBridge.getAssetBase64` 从 APK 读取
  - 用 Blob URL 执行主库
  - PDF worker 也用 Blob URL，绕过本地服务路径/MIME 问题
- 错误信息会带具体失败原因
- 浏览器实测：直连加载、原生回退加载都能解析 PDF

### 书籍上限 500MB
- 单文件上限 300MB → **500MB**
- 超过 200MB 导入前二次确认
- 解析后正文超过 500MB 拒绝
- 存储配额检查、分页切片阅读保持不变

## 测试

- PDF.js 2.16 直连解析两页 PDF：通过
- 模拟原生资源回退：主库 + worker Blob 加载，PDF 解析通过
- 501MB 假文件：正确拒绝
- 3 款字体、书库、8 个页面、删除清理
- 控制台零错误；APK 编译/签名通过

未真机验证：Android WebView 下 PDF.js 直连/原生回退实际效果。

> APK 使用维护者固定签名。
