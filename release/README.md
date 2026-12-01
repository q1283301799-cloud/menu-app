# Release v3.29

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.29-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 7,149,231 | `ff16743c4dd0a8c0c587ce4a31d12e743b32856bf2b62649b32208b719041ba5` |
| `menu-v3.29-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 6,362,801 | `d24f172694a62061d7b25c73deda7997763129c46f9094456dc60a0c619fab7a` |
| `menu-v3.29-universal.apk` | 不确定架构 / 兼容备用 | 12,572,412 | `98b2390d099e0478f9b909768e9dcfc3b11495debf09de77ef8a6422efedaf99` |

- 包名：`com.dsh.menu`
- 版本：3.29（versionCode 50）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.29 书籍格式

菜谱书阅读库新增：

- PDF：PDF.js 文字提取；扫描版需先 OCR
- DOCX：Word XML 解析
- EPUB：OPF/spine 顺序提取章节
- ODT：OpenDocument 正文解析
- RTF：基础 RTF 文本提取
- HTML/HTM：网页正文提取
- TXT / Markdown / JSON：保留

限制：

- 旧版 `.doc` 需另存为 `.docx`
- PDF 为图片扫描版时无法提取文字
- 单文件上限 20MB
- 二进制格式会保存提取后的 `.txt` 副本
- 解析全部离线完成，不上传文件

## 测试

- PDF 两页文字提取成功
- DOCX 中文菜谱提取成功
- EPUB 两章顺序提取成功
- ODT / RTF / HTML 提取成功
- 三种格式均能写入书库并读取正文
- 其他 v3.28 稳定性功能保留
- 控制台零错误；APK 编译/签名通过

未真机验证：Android WebView 下 PDF.js Worker、SAF 实际导入。

> APK 使用维护者固定签名。
