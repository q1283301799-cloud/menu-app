# Release v3.38

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.38-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 10,569,765 | `61f459135eb87000e4548473bd2c1b1ec390ce39e7a6f0807697726e9c28d2eb` |
| `menu-v3.38-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 9,783,335 | `7fbc72488fdabf101d55015d076ea361587efcfdc7434cc098c000282f75029f` |
| `menu-v3.38-universal.apk` | 不确定架构 / 兼容备用 | 15,992,946 | `cd6073c8a5a4b0f458819539cdb048a28889cf1c766ccea169c378a42f7f8156` |

- 包名：`com.dsh.menu`
- 版本：3.38（versionCode 59）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.38 稳定性 / 流畅度 / 精简

### 稳定性压测

- 8 个页面连续切换 20 轮，共 160 次
- 设置面板「外观 / 数据」连续开关 25 轮
- 书库快捷入口连续开关 10 轮
- 40 道菜批量加入、渲染、删除，媒体引用清理
- 3MB 正文阅读器分页：5770 页，DOM 只渲染 208 字符
- 控制台零错误，PERF.errors = 0

### 流畅度优化

- 切回前台只重绘当前页面，不再同时重绘三餐 / 周计划 / 菜品
- 阅读器窗口尺寸变化改为 150ms 防抖
- 关闭设置时停止字体文件夹轮询，减少后台定时器
- 保留懒初始化、分段渲染、保存防抖、性能模式

### 精简

- 移除未使用的 `sanitizeDishInput`、`pickDishes`、`xmlTextOf`
- 移除未使用的 `i18nText`、`GITHUB_PROJECT_URL`、`IS_DEBUG`
- 移除已废弃的 `importBookPackageFile`、`updateCfg`
- 移除未使用的 `musicSwipeMoved`
- HTML 从约 448KB 降到约 407KB

### 未改变功能

- 菜品、菜单、周计划、购物、计时、备忘、工具
- 书籍阅读、PDF/DOCX/EPUB、300MB 大文件
- 字体、图片墙、音乐、P2P、WebDAV、备份
- 删除菜品同步清理媒体

未真机验证：Android WebView / SAF / PDF.js Worker。

> APK 使用维护者固定签名。
