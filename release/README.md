# Release v3.40

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.40-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 10,557,477 | `36966f3ea9867d20e606c0329e71f8b5cca54672e3924004aaa762c8f63da193` |
| `menu-v3.40-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 9,771,047 | `04f5a6db7d372bb4d18b84daed841c87ddf6c7dfccf5d7cd51125e6339c63294` |
| `menu-v3.40-universal.apk` | 不确定架构 / 兼容备用 | 15,980,658 | `9e57691d53016d695d6fdd97bc18182b497c8909ee5989ab1e87ecf36b29b5d8` |

- 包名：`com.dsh.menu`
- 版本：3.40（versionCode 61）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.40 修复与日志

### ZIP 解压库不可用修复
- ZIP 模块改为按需加载
- 直连 `vendor/fflate.umd.js` 失败时，通过 `AndroidBridge.getAssetBase64` 读取 APK 内 fflate
- 使用 Blob URL 执行，绕过路径/MIME 问题
- DOCX / EPUB / ODT 解析前自动确保 ZIP 库就绪
- 实测：直连解析、模拟直连失败后的原生回退解析都通过

### PDF 加载修复
- PDF.js 使用 2.16 legacy
- 直连失败时原生资源 + Blob URL 回退
- 主库和 worker 都支持原生回退

### 报错历史 50 条
- 新增独立错误历史存储：`menu-app-errors`
- 最多保留最近 **50 条**错误
- 不受普通日志 300 条 / 7 天轮转影响
- 设置 → 数据 → 报错日志下方显示「错误历史：N / 50」
- 清空日志时同时清空错误历史
- 普通日志仍保留原有 300 条上限

### 书籍上限 500MB
- 书籍单文件上限 **500MB**
- 超过 200MB 二次确认
- 解析正文超过 500MB 拒绝
- 分页切片阅读保持不变

## 测试

- DOCX / EPUB / ODT 正常解析
- 强制直连失败后 fflate 原生回退解析成功
- PDF.js 2.16 直连解析
- PDF.js 原生资源回退 + Blob worker 解析
- 错误历史 60 条写入后只保留 50 条
- 501MB 假文件正确拒绝
- 控制台零错误；APK 编译/签名通过

未真机验证：Android WebView 下 PDF.js/ZIP 原生回退实际效果。

> APK 使用维护者固定签名。
