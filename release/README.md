# Release v3.41

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.41-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 10,164,041 | `c25fa0288f9552a9ebbb79d2d20676c2bac27a89332bc97881e27b27217a4210` |
| `menu-v3.41-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 9,377,611 | `737e42c2aa1651851071f5a240779654136c50210f8c1c698bd4737f9a0967c3` |
| `menu-v3.41-universal.apk` | 不确定架构 / 兼容备用 | 15,587,222 | `710a1d0bc7645d93f5e393abe2dc41b3b1270b9b5b7eca8495014d89d75da955` |

- 包名：`com.dsh.menu`
- 版本：3.41（versionCode 62）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.41 正确集成 PDF / ZIP

### PDF：参考 Legado，改用 Android 原生 PdfRenderer
- 不再从 PDF 提取文字，避免中文乱码
- 「添加 PDF（图片阅读）」调用原生文件选择器
- 原生 `PdfRenderer` 逐页渲染为 JPEG（最大宽 1600，质量 82）
- 页面图片保存在 App 私有目录，通过本地媒体服务读取
- 阅读器支持 PDF 图片翻页，保存上次页码
- 支持进度、取消、删除书籍时清理页面图片
- PDF 上限 500MB，最多渲染 1000 页
- 每 10 页检查剩余存储，低于 100MB 自动停止

### ZIP：fflate 直接内联进 HTML
- 不再依赖 asset 路径、script 动态加载或原生桥
- DOCX / EPUB / ODT 解析前直接使用内置 fflate
- 彻底消除“ZIP 解压库不可用”和“安装包内 ZIP 库缺失”

### PDF.js 已移除
- 删除 PDF.js 主库、worker 和相关动态加载代码
- APK 从 10.56MB 降到 10.16MB

## 测试

- 内联 fflate：DOCX / EPUB / ODT 全部解析成功
- 模拟原生 PDF 回调：书库新增 PDF，阅读器显示 `/media/pdfbooks/.../page_0001.jpg`，翻页到第 2 页
- 导入 PDF 不新增菜品
- 501MB 文件正确拒绝
- 错误历史仍保留最近 50 条
- 控制台零错误；APK 编译/签名通过

未真机验证：Android PdfRenderer 实际渲染、SAF PDF 文件读取。

> APK 使用维护者固定签名。
