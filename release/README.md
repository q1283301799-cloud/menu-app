# Release v3.30

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.30-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 7,149,231 | `68b5adba32a66a273cd0c0f85927853df18d8ea6a27bc70adb3eb782ae0ab1ad` |
| `menu-v3.30-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 6,362,801 | `4c54769828d7bf66a62f0d0ed507774c85c8b9f996260f81bf45f525a7819116` |
| `menu-v3.30-universal.apk` | 不确定架构 / 兼容备用 | 12,576,508 | `beba0dd75059a6a51aaa1e0858b29cf289af9eb92e30894ad255607746e727ed` |

- 包名：`com.dsh.menu`
- 版本：3.30（versionCode 51）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.30 书库快捷入口

- 菜品首页新增独立「菜谱书库」快捷卡片
- 卡片显示已导入书籍数量和最近一本书
- 点击打开全屏书库，不再进入设置数据页
- 书库内保留导入、PDF/DOCX/EPUB 解析、阅读、打包导出、导入菜谱包
- 数据设置页保留「打开菜谱书库」入口
- 阅读器层级调整，可从书库直接打开阅读并返回

## 测试

- 首页快捷卡片显示与空书库文案
- 点击打开书库、关闭返回
- 导入书籍后快捷卡片数量更新
- 从书库打开阅读器、返回书库
- 数据设置页入口打开书库
- 控制台零错误；APK 编译/签名通过

未真机验证：Android WebView 下 PDF.js Worker、SAF 实际导入。

> APK 使用维护者固定签名。
