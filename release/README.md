# Release v3.50

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.50-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 10,192,713 | `39eee63bd533785edd583ed02264a1f4f5f486e4a482d11b7f54dfcb4a03b9a9` |
| `menu-v3.50-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 9,406,283 | `dc71efa3255fca47cc03122e7fa624492168afdd47b17f489664afa11a87fd08` |
| `menu-v3.50-universal.apk` | 不确定架构 / 兼容备用 | 15,615,894 | `3cabc18dbeae23b0a4d94b2de3ab92a28361f9eb24089b82fe84382de06272b4` |

- 包名：`com.dsh.menu`
- 版本：3.50（versionCode 71）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.50 视频首帧修复

- 播放器在 Surface 就绪后才开始播放
- 如果 MediaPlayer 先 prepared、Surface 后创建，会等待 Surface 再起播
- 监听 `MEDIA_INFO_VIDEO_RENDERING_START`，首帧渲染后隐藏缓冲圈
- 全屏/旋转 Surface 重建时重新绑定
- 避免首帧黑屏或有声音无画面

## 测试

- 编译/签名通过
- 播放器逻辑静态检查
- 属性测试 472 项继续通过

未真机验证：Android Surface 首帧和旋转重建。

> APK 使用维护者固定签名。
