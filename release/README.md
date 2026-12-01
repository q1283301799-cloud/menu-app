# Release v3.42

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.42-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 10,164,041 | `7e38074d623313aefc04cfb2d6efecbd9789f7728c57900ccee89e717f291bb2` |
| `menu-v3.42-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 9,377,611 | `237d704d6fadc96c3375fa05bfb931e5bf26ce91206d3fd323d2408578f9e29e` |
| `menu-v3.42-universal.apk` | 不确定架构 / 兼容备用 | 15,591,318 | `3d2b89c33afd5982eb6cb729a8540f975e91c5449481044f2560eddf5235331d` |

- 包名：`com.dsh.menu`
- 版本：3.42（versionCode 63）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.42 书籍格式自查与优化

### WORD / EPUB / ODT / RTF / TXT
- DOCX 段落、表格、制表符、换行解析通过
- EPUB 嵌套路径、GBK 编码章节、HTML 实体解析通过
- ODT 多空格（`text:s text:c`）、制表、换行解析通过
- RTF 按 `\ansicpg` 解码，GBK 中文不再乱码
- TXT 自动识别 UTF-8 / UTF-16 BOM / GBK / Big5，不再固定按 UTF-8 读
- EPUB 提取去掉 O(n²) 的重复拼接，改累计长度
- ZIP 解压增加 1.5GB 解压上限，防止压缩炸弹
- 损坏 ZIP 提示更明确

### 实测
| 格式 | 结果 |
|---|---|
| DOCX | 标题、段落、表格均读出 |
| EPUB | 两章 + GBK 章节正常 |
| ODT | 3 空格、制表、换行正常 |
| RTF | “中文：菜谱 / 第二行”正常 |
| GBK TXT | 中文正常 |
| UTF-16 TXT | 中文正常 |
| 损坏 DOCX | 提示 ZIP 解析失败 |
| 5MB 级 DOCX | 约 976ms，读出 1.9MB 文本 |
| 上传流程 | 4 种格式书库 +4，菜品数不变 |

### 精简
- 无新增依赖，fflate 仍内联
- APK arm64 保持 10.16MB，通用包微调

未真机验证：Android SAF 文件读取。

> APK 使用维护者固定签名。
