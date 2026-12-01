# Release v3.33

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.33-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 13,408,293 | `b057371e0854a35e0c4207c87efbe807e17a7936f488eecaf349e70cb0bd74b7` |
| `menu-v3.33-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 12,621,863 | `782d93b9f98c059cb5b3c366970c642ce9022d23dc56b62ce08486d4e43e11a1` |
| `menu-v3.33-universal.apk` | 不确定架构 / 兼容备用 | 18,831,474 | `d5d569da44480a3fa9e012740b0290b243be16780301971f6b528f7445611c5a` |

- 包名：`com.dsh.menu`
- 版本：3.33（versionCode 54）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- APK 变大是因为内置 3 款中文字体（约 6.2MB）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.33 字体

### 内置免费商用字体
- 思源黑体 Noto Sans SC
- 思源宋体 Noto Serif SC
- 霞鹜文楷 LXGW WenKai
- 均为 SIL Open Font License 1.1
- 已做 GB2312 常用字 + 界面文案子集化，缺失字符回退系统字体

### 自定义字体
- 设置 → 外观 → 字体
- 选择字体文件夹（SAF）
- 自动读取 TTF / OTF / WOFF / WOFF2
- 单个上限 40MB，最多 100 个
- 复制到 App 私有目录供 WebView 使用
- 打开外观页时每 6 秒自动刷新文件夹，也可手动刷新
- 选中的字体写入本地配置，重启保留
- 字体不上传

## 测试

- 3 款内置字体 `document.fonts.check` 均通过
- 系统默认字体 CSS 变量正常
- 自定义字体回调、选项、应用均正常
- 文件夹名与保存目录提示正常
- 控制台零错误；APK 编译/签名通过

未真机验证：Android SAF 字体文件夹实际读取、WebView 下大字体加载。

> APK 使用维护者固定签名。
