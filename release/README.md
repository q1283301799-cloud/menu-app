# Release v3.48

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.48-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 10,184,521 | `73744c184a9f4366342fe7c5a5515f0b3dd0b19351eb0ecb91546919828374a0` |
| `menu-v3.48-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 9,393,995 | `e842b08c9fead54bda6c2b9254d4a272dba4dbc16d703b2657853375e2574166` |
| `menu-v3.48-universal.apk` | 不确定架构 / 兼容备用 | 15,607,702 | `6859dea195f584b8bfb6b476e5abf4a559023dd1d15b5171a94a0184b38de800` |

- 包名：`com.dsh.menu`
- 版本：3.48（versionCode 69）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.48 首次语言选择 / 守则更新日志 / 属性测试

### 首次安装语言选择
- 只在全新安装、从未保存语言时弹出
- 原生读取系统语言列表，匹配支持语种并标记「推荐」
- 点击语言即时预览界面
- 支持「跟随系统」
- 选择写入 Android SharedPreferences，后续启动不重复弹窗
- Android 13+ 同步 `LocaleManager.setApplicationLocales`
- 已有数据的升级用户不重复弹首次语言框
- 设置 → 通用 → 界面语言增加「跟随系统」

### 守则与更新日志
- 同意守则弹窗内展示本版本更新摘要
- 新增设置「关于」页
- 「用户守则」随时查看，不强制重新同意
- 「完整更新日志」按版本倒序查看
- `APP_CHANGELOG` 与 CHANGELOG.md 同步维护
- 新增 `scripts/verify-release.ps1` 构建前一致性校验

### 属性测试
- 设置 → 关于 → 属性测试
- 把历史 BUG 固化为可运行不变量
- 实测 **463 项通过，2.9ms**
- 覆盖：XSS、备忘校验、文件名、语言归一、PDF 页码、气压单调性、UTF-8/GBK、GPX、版本日志等
- 本地运行，不上传数据
- 新增 `docs/INVARIANTS.md`

## 测试

- 全新安装：语言弹窗显示，守则隐藏
- 切换日本語：弹窗文字即时预览
- 确认后：守则弹窗出现，更新摘要正确
- 同意后进入主页
- 设置 → 关于 → 属性测试：463 项通过
- 更新日志弹窗正常
- 控制台零错误；编译/签名通过

未真机验证：Android 13 LocaleManager 实际应用语言同步。

> APK 使用维护者固定签名。
