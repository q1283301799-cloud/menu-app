# Menu · 菜单

一个**本地优先**的 Android 菜品、菜单、采购和烹饪计时应用。界面是一个单文件 WebView 应用，外层使用原生 `WebView + LocalServer`，视频播放、SAF 文件夹选择、自定义铃声等能力通过 `AndroidBridge` 调用原生实现。

- 无需登录，不依赖云端
- 菜品、菜单、图片、视频和设置默认保存在本机
- 不接入广告 SDK、统计 SDK
- 纯原生 Android 外壳，无 AndroidX / Media3 / Gradle 依赖
- 支持 Android 7.0+（API 24），目标 Android 14（API 34）

> 当前版本：**2.1**（versionCode 12）
>
> Release APK：[`release/menu-v2.1.apk`](release/menu-v2.1.apk)
>
> SHA-256：`f23b746d893a559f67b0be922a1513abdbb64cec41e3b793763949b240ff7e36`

## 截图

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/home.png" width="220" alt="菜品首页"><br><sub>菜品</sub></td>
    <td align="center"><img src="docs/screenshots/timer.png" width="220" alt="多计时器"><br><sub>计时 / 多计时器</sub></td>
    <td align="center"><img src="docs/screenshots/data.png" width="220" alt="数据与备份"><br><sub>数据 / 备份</sub></td>
    <td align="center"><img src="docs/screenshots/terms.png" width="220" alt="使用守则"><br><sub>首次安装 / 更新同意</sub></td>
  </tr>
</table>

## 功能

### 菜品与菜单
- 菜品增删改查、分类、标签、评分、收藏、图片、步骤、食材
- 三餐计划、周计划、购物清单
- 菜品库 JSON 导入/导出、菜单导出
- 本地日志、数据统计、旧数据自动迁移

### 随机菜单
- 自定义**总餐品数**（1–20 道）
- 每个分类可设置**权重**（0–100），按权重分配分类配额
- 分类菜品不足时自动补到其他分类，最后从全池补足总道数
- 生成结果可一键加入早餐/午餐/晚餐，加入时自动去重

### 多计时器 + 循环响铃
- 主计时器之外可添加多个额外计时器，同时运行
- 每个计时器可单独暂停、继续、删除
- 到点后底部出现响铃条，循环播放，直到用户点「停止铃声」
- 多个计时器先后结束会合并显示
- 支持系统闹钟铃声或自定义音频文件（MP3 / OGG / WAV / M4A 等）

### 视频与备份
- 视频通过系统选择器导入，以文件形式保存在 App 私有外部目录，不占 localStorage
- 页面只保存视频 URL；本地 HTTP 服务支持 Range，可拖动进度
- 导出/备份可选择 SAF 文件夹，结果持久化
- 可额外选择视频备份文件夹，导入视频时复制一份

### 使用守则门禁
- 首次安装和每次版本更新后弹出《使用守则与隐私声明》
- 必须勾选并同意后才能初始化应用
- 不同意可通过原生 `exitApp()` 退出

## 下载安装

1. 下载 [`release/menu-v2.1.apk`](release/menu-v2.1.apk)
2. Android 7.0 及以上，允许「安装未知来源应用」
3. 首次打开会显示使用守则，同意后进入
4. 如果之前安装的是同一签名的旧版本，可直接覆盖升级；如果安装的是自行构建的版本，签名不同，需要先卸载

> Release APK 使用项目维护者的固定签名。仓库**不包含签名私钥**，因此自己构建的 APK 与 Release APK 不能互相覆盖升级。

## 从源码构建

### 环境要求
- Windows 10/11
- JDK 17
- Android SDK：`build-tools` 34+、`platforms/android-35`（或 34）
- 不需要 Gradle，不需要 Android Studio

### 构建

```powershell
$env:ANDROID_HOME = "C:\Users\you\AppData\Local\Android\Sdk"
$env:JAVA_HOME = "C:\Program Files\Java\jdk-17"

powershell -NoProfile -ExecutionPolicy Bypass -File .\android\build.ps1 `
  -VersionCode 12 `
  -VersionName "2.1"
```

或双击 `android\build.cmd`。

脚本会依次执行：`aapt2 compile` → `aapt2 link` → `javac` → `d8` → `zipalign` → `apksigner`，产物为 `android\menu.apk`。

首次构建如果没有 keystore，会自动生成一个**本地调试 keystore** 到 `android\keystore\menu.jks`，密码为 `android`。这个目录已被 `.gitignore` 忽略，**不要提交**。

正式签名：

```powershell
$env:MENU_STORE_PASS = "your-store-pass"
$env:MENU_KEY_PASS = "your-key-pass"

powershell -NoProfile -ExecutionPolicy Bypass -File .\android\build.ps1 `
  -Keystore "D:\keys\menu-release.jks" `
  -KeyAlias "menu" `
  -VersionCode 12 `
  -VersionName "2.1"
```

更多参数、签名和排错见 [`docs/BUILD.md`](docs/BUILD.md)。

## 项目结构

```text
.
├─ android/
│  ├─ app/
│  │  ├─ assets/index.html          # 单文件前端（菜单/随机/计时/备份/守则）
│  │  ├─ res/                       # 图标与资源
│  │  ├─ src/com/dsh/menu/
│  │  │  ├─ MainActivity.java       # WebView、Bridge、SAF、铃声
│  │  │  ├─ LocalServer.java        # 127.0.0.1 本地 HTTP + Range
│  │  │  └─ PlayerActivity.java     # 原生 MediaPlayer 播放器
│  │  └─ AndroidManifest.xml
│  ├─ build.ps1
│  └─ build.cmd
├─ docs/
│  ├─ ARCHITECTURE.md
│  ├─ BUILD.md
│  ├─ FAQ.md
│  ├─ GITHUB_UPLOAD.md
│  ├─ PRIVACY.md
│  ├─ TERMS.md
│  ├─ RELEASE_CHECKLIST.md
│  └─ screenshots/
├─ release/
│  ├─ menu-v2.1.apk
│  ├─ README.md
│  └─ SHA256SUMS.txt
├─ CHANGELOG.md
├─ CODE_OF_CONDUCT.md
├─ CONTRIBUTING.md
├─ SECURITY.md
└─ LICENSE
```

## 技术实现

- **前端**：单文件 `index.html`，原生 JS，无框架；`localStorage` 保存状态
- **外壳**：`MainActivity` 启动固定端口 `127.0.0.1:18765` 的 `ServerSocket`，从 `assets` 提供页面，保证 WebView origin 稳定，localStorage 不丢
- **本地视频**：`LocalServer` 支持 `Range` / `206 Partial Content`；`PlayerActivity` 用系统 `MediaPlayer` 播放
- **SAF**：`ACTION_OPEN_DOCUMENT_TREE` 选择备份/导出/视频备份目录，`DocumentsContract` 写入
- **视频导入**：`ACTION_OPEN_DOCUMENT` + 流式复制到 `getExternalFilesDir(Movies)/menu-media`
- **铃声**：`RingtoneManager` 选择系统闹钟，或 `ACTION_OPEN_DOCUMENT` 选择音频并复制；`MediaPlayer` 以 `USAGE_ALARM` 循环播放
- **版本门禁**：原生 `getAppVersion()` 返回 versionName + versionCode，前端按「版本 + 守则版本」记录同意状态

更多设计说明见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)。

## 数据与隐私

- 数据默认保存在本机，不主动上传开发者服务器
- 不接入广告/统计 SDK，不申请通讯录、定位、相机、麦克风权限
- 仅申请 `INTERNET` 权限，用于 `127.0.0.1` 本地页面和视频服务
- 备份/导出仅写入用户通过 SAF 选择的目录
- 卸载或清除应用数据会删除本地数据，请自行备份
- 系统级 Android Auto Backup 是否启用取决于设备和系统设置

完整说明见 [`docs/PRIVACY.md`](docs/PRIVACY.md) 和 [`docs/TERMS.md`](docs/TERMS.md)。

## 已知限制

- 多计时器是页面级计时，App 被系统杀掉后不会继续；锁屏/深度休眠时 WebView 定时器可能被节流
- 图片仍以压缩 base64 存在 localStorage（约 5MB 配额）；视频已经是磁盘文件，不占该配额
- 导出的菜品库 JSON 包含视频 URL，不包含视频文件本身；换设备需同时迁移视频目录
- 当前仓库主要在无真机环境下完成编译、浏览器和桥接流程验证；真机安装、SAF、铃声听感欢迎通过 Issue 反馈
- 不包含视频压缩、通知进度、Media3/ExoPlayer、原生 AlarmManager

## 版本记录

见 [`CHANGELOG.md`](CHANGELOG.md)。

## 贡献 / 安全 / 许可证

- 贡献指南：[`CONTRIBUTING.md`](CONTRIBUTING.md)
- 安全问题：[`SECURITY.md`](SECURITY.md)
- 许可证：[MIT](LICENSE)

> 本项目按现状提供，不构成食品安全、医疗或营养建议。烹饪安全、食材过敏原和计时结果请自行判断。

