# Release v3.36

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.36-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 10,569,765 | `ea1f118676fb4b1b8bf4b16073932f8da23105ef262ce89c31e99d8dbd76fcb5` |
| `menu-v3.36-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 9,783,335 | `d29341e9422f1f62cf9d4019d20ca2e5586de8be971ffa3dc84e439acdb5c95d` |
| `menu-v3.36-universal.apk` | 不确定架构 / 兼容备用 | 15,997,042 | `0356b334aba0281ca39e4dc6ae1792f75babf0d852b69ee24cdd0f41b5f90105` |

- 包名：`com.dsh.menu`
- 版本：3.36（versionCode 57）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- 比 v3.35 缩小约 **2.83MB（约 21%）**

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.36 精简内容

- 三款内置字体重新子集化：
  - 原：GB2312 全量 + 界面文案，约 6.2MB
  - 现：GB2312 一级常用字（3755）+ 界面文案，约 3.4MB
  - 缺失生僻字自动回退系统字体
- 字体功能、选择、自定义字体文件夹全部保留
- 继续保留 PDF.js、fflate、P2P、书库、图片墙等全部功能
- 不含测试字体、测试图片和临时资源
- 删除的旧书库预览代码维持删除状态

## 测试

- 3 款内置字体 `document.fonts.check` 全部通过
- 界面字体切换正常
- 书库快捷入口、删除菜品清理、8 个页面
- 控制台零错误；APK 编译/签名通过

未真机验证：Android WebView 大字体加载、SAF 导入。

> APK 使用维护者固定签名。
