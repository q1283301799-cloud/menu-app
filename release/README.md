# Release v3.44

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.44-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 10,168,137 | `ab8862018cff98687fc98204ff7f4669575ef546846e8a5dd45177dabc04be98` |
| `menu-v3.44-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 9,381,707 | `1e1e1466002beda015fc3bdcb167f1975c443d77b286ce351f6761a9fa289189` |
| `menu-v3.44-universal.apk` | 不确定架构 / 兼容备用 | 15,591,318 | `d8d104644e5f0057b6a195843a7cbb25d7dc5f97df39495c7909869134b4ae51` |

- 包名：`com.dsh.menu`
- 版本：3.44（versionCode 65）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.44 稳定性测试与修复

### 修复 PDF 书籍备份问题
- 完整备份不再写入 PDF 图片书元数据
- 书库打包不再包含 PDF 图片书
- 书库包导入跳过 PDF 条目
- 恢复完整备份时过滤掉旧备份中的 PDF 图片书
- 避免恢复后出现只有书名、没有页面的坏书

### 稳定性压测
- 8 个页面连续切换 30 轮，共 240 次
- 设置面板外观/数据 20 轮
- 120 条备忘录渲染约 19ms
- 备忘录搜索、置顶、编辑保存
- 书籍导入 + 移除，原生删除回调
- PDF 图片阅读翻页
- 3MB 正文阅读器：28847 页切片，DOM 仅渲染 174 字符
- 损坏 localStorage 重载：自动恢复，零错误
- 计时器启动/归零
- 完整备份：PDF 被过滤，文字书和正文、置顶备忘保留
- 控制台零错误，PERF.errors = 0

### 精简
- 无新增依赖
- APK arm64 保持 10.17MB

未真机验证：Android SAF/MediaStore 删除、PdfRenderer 实际渲染。

> APK 使用维护者固定签名。
