# Release 说明

发布页：<https://github.com/q1283301799-cloud/menu-app/releases>

## 当前仓库内保留的发布物

### v3.113（versionCode 134，GitHub Releases 资产）

| 文件 | 适用平台 | 大小（字节） | SHA-256 |
|---|---|---:|---|
| `menu-v3.113-arm64.apk` | 现代 Android（arm64-v8a） | 8,906,973 | `fae0753f9453299b585c923278e959b091e2981b741efcfb4550b6f502b2bd15` |
| `menu-v3.113-armv7.apk` | 32 位老设备（armeabi-v7a） | 8,120,543 | `5dfc784ea6538f409c29253df595ebb1abb5b3cf649f0a4d54cbb246eec44158` |
| `menu-v3.113-universal.apk` | 兼容备用 | 14,330,154 | `c1c010e1933606b4cbe78516adc8f3d9b4fbf2f7a3c308d49f022df6fb2c68bf` |
| `MenuApp-3.113.0-portable-x64.exe` | Windows 10/11 x64 便携版 | 112,840,108 | `f917b76220a0a79b72dd12c354f91f6eec4a801845d4a6741e117b82bd8f93e9` |

> v3.113 主要变化：修复手机端「待办总览」跳转错误与「调控台」点击无响应（二级面板改为内联显示并自动复位，调度台无任务也打开空态弹窗）；重新加入烹饪日记（日期/菜品/耗时/评分/心得/最多 9 张照片/搜索筛选/调度草稿去重/确认删除）；重新加入菜品成果展示墙（多图上传、自定义保存文件夹并自动另存、编辑/删除/搜索筛选/全部保存、聚合日记与菜品图）；全量备份/迁移/WebDAV 同步纳入日记与成果墙；手机导航保持 10 项 5×2，桌面单行 10 项。

### v3.112（versionCode 133，已发布，GitHub Releases 资产）

| 文件 | 适用平台 | 大小（字节） | SHA-256 |
|---|---|---:|---|
| `menu-v3.112-arm64.apk` | 现代 Android（arm64-v8a） | 8,898,781 | `cb13d723c82e94a30ee7c58587540d5de1c3789553dfc714ccc8c15459ec96da` |
| `menu-v3.112-armv7.apk` | 32 位老设备（armeabi-v7a） | 8,108,255 | `8f7fcac602260ea9a57a6b83a18bb9e4d047b3cc5694be7566417ccc81671006` |
| `menu-v3.112-universal.apk` | 兼容备用 | 14,321,962 | `b6367d5436cea6bf415cccf6688098efeb6108c42aa71c36929d7bb7ccc0b14c` |
| `MenuApp-3.112.0-portable-x64.exe` | Windows 10/11 x64 便携版 | 112,833,591 | `0a318219ac1ddb9449937daf90b3d0dd45138437dcbf652113f4f73a7bd06c25` |

> v3.112 的 APK 与 EXE 作为 GitHub Releases 资产发布，不提交进 Git 仓库以控制仓库体积。主要变化：修复导入/重载备忘录截断上限（200→50000）；16000 条备忘分页渲染与“加载更多”；保存耗时/字节诊断与配额失败应急精简统计；媒体文档库容量预判与磁盘空间差额提示；压力测试扩至 160 项并新增真实 60GiB 视频+20GiB 文档稀疏文件存储测试。

### v3.111（versionCode 132，已发布，GitHub Releases 资产）

| 文件 | 适用平台 | 大小（字节） | SHA-256 |
|---|---|---:|---|
| `menu-v3.111-arm64.apk` | 现代 Android（arm64-v8a） | 8,894,685 | `ffe10199ebc26cfebd22aaef5922062e7fa3e7c404ec3e220cabb8e4f98b07e5` |
| `menu-v3.111-armv7.apk` | 32 位老设备（armeabi-v7a） | 8,108,255 | `b11109afdfafb7033a82af13ee9a142a95651fe7f12e9c2373a597b2375e6718` |
| `menu-v3.111-universal.apk` | 兼容备用 | 14,317,866 | `df05c28c9f721dc12df7f34e55b928a4be97581eff054819be0ff62d7364565f` |
| `MenuApp-3.111.0-portable-x64.exe` | Windows 10/11 x64 便携版 | 112,831,386 | `54ca29a53e631c24e33257a6707a1294c87a24465d30240fe1a2a62d03bc9400` |

> v3.111 的 APK 与 EXE 作为 GitHub Releases 资产发布，不提交进 Git 仓库以控制仓库体积。主要变化：修复确认弹窗遮罩/Esc 挂起 BUG；移动端 5×2 均衡导航与随机计划网格排版；测试流程升级为跨平台无头运行器并新增 UI 审计、极端压力测试与 CI 浏览器任务。

### v3.110（versionCode 131，历史版本）

| 文件 | 适用平台 | 大小（字节） | SHA-256 |
|---|---|---:|---|
| `menu-v3.110-arm64.apk` | 现代 Android（arm64-v8a） | 8,894,685 | `b5e08ec9638fe970fb7460adeee6844eb6e4efd9440edb551253d793d3adcadf` |
| `menu-v3.110-armv7.apk` | 32 位老设备（armeabi-v7a） | 8,108,255 | `510198bf4805c6c6ea6cf679c8087ae5f01cf78a17713b6dedb18546673ed6e4` |
| `menu-v3.110-universal.apk` | 兼容备用 | 14,317,866 | `8c7c596b6195b62a579c7e423c1663511cf8dc5a4bbe4e39862c42e3e92c7b16` |
| `MenuApp-3.110.0-portable-x64.exe` | Windows 10/11 x64 便携版 | 112,811,301 | `6556e08e7596b843a63961b0e7644a6770e6e55169cb8852031ab2b0dab1abc4` |

> v3.110 的 APK 与 EXE 作为 GitHub Releases 资产发布，不提交进 Git 仓库以控制仓库体积。主要变化：新增手机/电脑通用数据迁移打包与导入功能（标准 ZIP，包含全部业务数据、应用媒体、默认备忘录与全部已选择自定义文件夹）。

### v3.109（versionCode 130，历史版本）

| 文件 | 适用平台 | 大小（字节） | SHA-256 |
|---|---|---:|---|
| `menu-v3.109-arm64.apk` | 现代 Android（arm64-v8a） | 8,882,397 | `b00040824fb9a36da0d760ba49d05c87ac2ccb0bb7e0ffcf8bdde97dec264b3b` |
| `menu-v3.109-armv7.apk` | 32 位老设备（armeabi-v7a） | 8,091,871 | `f8b2e96b3abd40c47df01f6c94f31a67abfb49d56365355e9d27043169b96909` |
| `menu-v3.109-universal.apk` | 兼容备用 | 14,305,578 | `3cdd70bb3a1456c7426eb9faca47aa3910f14995785ed52da0f2e3fd5c2889d0` |
| `MenuApp-3.109.0-portable-x64.exe` | Windows 10/11 x64 便携版 | 112,742,634 | `686cae86bea1e3fdd4f907b7ee69b5604e6885b2170ef60fd51d979e4cd44f82` |

> v3.109 的 APK 与 EXE 作为 GitHub Releases 资产发布，不提交进 Git 仓库以控制仓库体积。主要变化：移除回收站与菜谱版本历史；Windows 桌面端宽屏排版（单行导航、工具双栏、设置双栏宽面板、菜品自适应网格）；页面美化；修复中文路径构建脚本。

### v3.108（versionCode 129，历史版本）

| 文件 | 适用平台 | 大小（字节） | SHA-256 |
|---|---|---:|---|
| `menu-v3.108-arm64.apk` | 现代 Android（arm64-v8a） | 8,878,301 | `fdadae0e22b8f54a1411266f7af7a97e08836cfebaabe31fc6caf718140bd57b` |
| `menu-v3.108-armv7.apk` | 32 位老设备（armeabi-v7a） | 8,091,871 | `258feef16cd66b61a5f9be43311bcfcfaf6b5801cb7fcfaf03332fd4fd940c72` |
| `menu-v3.108-universal.apk` | 兼容备用 | 14,301,482 | `8f877e0f0d6061cf285cc895e1be25303bb6d08b08f13ee008fed0e0db24e3c2` |
| `MenuApp-3.108.0-portable-x64.exe` | Windows 10/11 x64 便携版 | 112,733,728 | `e0c4db980b4cda53b6f6c259c0c3517cf154320b1ab64cb97a42bea9ced0eeed` |

> v3.108 的 APK（约 31MB）与 EXE（约 107MB）作为 GitHub Releases 资产发布，不提交进 Git 仓库以控制仓库体积。

### v3.105（versionCode 126，已发布）

| 文件 | 适用设备 | 大小（字节） | SHA-256 |
|---|---|---:|---|
| `menu-v3.105-arm64.apk` | 现代 Android（arm64-v8a） | 8,890,589 | `384c4d9f3ba2a2b37b8c7dc1f3537185e807704d46f4bd4598d868cee13d49d8` |
| `menu-v3.105-armv7.apk` | 32 位老设备（armeabi-v7a） | 8,104,159 | `1662bce86eaa55889a22b699adfd1f5da8f6ceffd29a2d941c5a9d223184961e` |
| `menu-v3.105-universal.apk` | 兼容备用 | 14,313,770 | `631b69e95270ee65ef86807c24671a66ed6b76008461633db6b61c657c442a1e` |

### v3.104（versionCode 125，保留对照）

| 文件 | 适用设备 | 大小（字节） | SHA-256 |
|---|---|---:|---|
| `menu-v3.104-arm64.apk` | 现代 Android（arm64-v8a） | 8,890,589 | `46b2fa3932afebf069726a5ee1f49430d9f2ca020eb526fab974bd645e6ac1e0` |
| `menu-v3.104-armv7.apk` | 32 位老设备（armeabi-v7a） | 8,104,159 | `239e41d81427d3682813549242b8e09857f4755ff7a376537c9ebdfdb084ded1` |
| `menu-v3.104-universal.apk` | 兼容备用 | 14,313,770 | `ae4009f85416037fad49fc133c11b53c8b5967c86eb61c708a534d5c1e338486` |

- 当前源码版本为 **v3.113**（Android versionCode 134；桌面版 3.113.0）：修复手机端二级面板/调度台并重新加入烹饪日记与菜品成果墙；详见 `CHANGELOG.md`
- 桌面版：`MenuApp-3.110.0-portable-x64.exe`（Windows 10/11 x64 便携版，数据保存于用户目录）
- 校验：`sha256sum -c SHA256SUMS.txt`（Windows 可用 `certutil -hashfile <文件> SHA256` 对照）
- 源码压缩包不包含本目录下的 APK、音乐包与测试产物；音乐包不再随仓库分发
- 已清理 v3.85 旧 APK、音乐包与测试截图/报告；历史版本请到 GitHub Releases 下载

> APK 使用维护者固定签名；不要重新生成签名密钥，否则无法覆盖安装旧版本。
