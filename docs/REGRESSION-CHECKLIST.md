# 永久回归测试清单（v3.138）

> 每次修复 Bug 或改动共享逻辑，都必须对照本清单补充/运行对应测试。自动化通过不等于真机通过；真机项目必须手工勾选。

## 1. 分层测试

| 层级 | 执行方式 | 负责检查 |
| --- | --- | --- |
| 源码/契约静态检查 | `python scripts/ci_check.py`（含 `python scripts/code_audit.py --check`） | JS/Java 语法、版本一致性、资源体积、桌面配置、治理预算、禁用功能、关键文档/测试 |
| 无头浏览器模拟 | `node tests/run-headless-tests.mjs` | 模拟设备完整功能、历史 BUG、压力/浸泡/损坏、迁移、UI 排版、厨房闭环、OCR/专注、存储 100GB、成果墙、Android 原生桥模拟 |
| 原生单测（Node/Python/Java） | `node tests/desktop-migration-native-test.mjs` 等 | ZIP64、迁移校验、原子写入、稀疏文件、桌面存储扫描 |
| 桌面打包冒烟 | 启动 `MenuApp-<ver>-portable-x64.exe` 后 `node tests/desktop-smoke.mjs <port> <dir>` | 打包 EXE 内桥版本、导航、设置、存储、成果墙/日记保存、运行时异常 |
| Android 构建校验 | `android/build.ps1` + `aapt2` + `apksigner` + 资源哈希 | versionCode/Name、v3.113 原证书、APK 内前端资源与源码一致 |
| Android 真机 | 见第 3 节 | 系统选择器、URI 权限、文件落盘、重启保留等真机行为 |

## 2. 永久功能回归清单

| # | 功能 | 自动化覆盖 | 手工/真机补充 |
| --- | --- | --- | --- |
| 1 | 菜品新增、编辑、删除 | `sim-test.mjs`、`stress-test.mjs`、`bugfix-regression.mjs` | 删除后图片文件清理符合预期 |
| 2 | 菜品标签新增/修改/删除 | `sim-test.mjs`、`bugfix-regression.mjs` | 不再出现两级标签入口 |
| 3 | 菜品步骤配图上传 | `dish-step-images-3128.mjs` | Android 选图/桌面选图、删除步骤清理 |
| 4 | 成果墙上传单张 | `wall-optimize-3130.mjs`、`android-wall-picker-3132.mjs`、`android-modules-3135.mjs` | Android 真机第 3 节 #1/#2 |
| 5 | 成果墙上传多张 | `android-wall-picker-3132.mjs`、`android-wall-upload-3131.mjs`、`android-modules-3135.mjs` | Android 真机第 3 节 #3 |
| 6 | 日记添加照片 | `android-wall-upload-3131.mjs`、`android-wall-picker-3132.mjs`（回调隔离）、`android-modules-3135.mjs` | Android 真机第 3 节 #10 |
| 7 | 备忘录保存/编辑/删除 | `stress-3114.mjs`（16000 条）、`sim-test.mjs`、`bugfix-regression.mjs` | 磁盘文件与本地记录一致 |
| 8 | 图片删除后文件处理 | `sim-test.mjs`、`dish-step-images-3128.mjs` | 成果墙删除只删记录不删原文件 |
| 9 | 视频播放/导入/删除 | `sim-test.mjs`、`storage100-3125.mjs`、`stress-3114.mjs` | Android 原生播放器、桌面映射 |
| 10 | 数据备份和恢复 | `v3114-features.mjs`、`migration-test.mjs`、`desktop-migration-native-test.mjs` | 跨设备恢复后媒体/日记/成果墙可见 |
| 11 | 更换手机后的数据恢复 | `migration-test.mjs`、`desktop-migration-native-test.mjs` | 手机↔电脑双向迁移 |
| 12 | 应用升级后旧数据兼容 | `migration-test.mjs`、`torture-3114.mjs`、`bugfix-regression.mjs` | 覆盖 v3/v4/v5→v6 与 `.bak`/`.corrupt` 恢复 |
| 13 | 菜品编辑：粘贴食材文字一键识别并添加 | `feat-v3169-test.mjs`、`feat-v3169-3169.mjs` | 验证名称/数量解析、共享用量、步骤行过滤、补全空用量、重复跳过、50 条截断与保存落库 |
| 14 | 菜品编辑：逐项食材成本可修改 | `feat-v3170-test.mjs`、`feat-v3170-3170.mjs` | 验证成本输入/自动占位、0～999999.99 校验与非法恢复、合计/未定价实时刷新、保存与份量换算、草稿/菜谱包保留 |
| 15 | 厨房成本面板 Enter 重入修复与详细报错日志 | `feat-v3170-test.mjs`、`feat-v3170-3170.mjs`、`feat-v3168-3168.mjs` | 验证单价 Enter 触发 change 重入不抛 NotFoundError、只保留单一面板；错误历史含来源/页面/操作/版本/重复次数/堆栈并可展开查看 |

### 2.1 压力与异常底线（自动化必须覆盖）

- 16000 条备忘：`tests/sim-device/stress-3114.mjs`
- 6000 次连续保存、6000 轮弹窗：`stress-3114.mjs` / soak 套件
- 60GB 视频 + 20GB 文档、100GB 级稀疏存储：`storage-sparse-test.mjs`、`storage100-3125.mjs`
- 空间不足 / 保存失败 / 精简重试：`stress-3114.mjs`、`torture-3114.mjs`
- 文件损坏 / JSON 损坏 / 旧数据恢复：`torture-3114.mjs`、`bugfix-regression.mjs`
- 取消迁移 / 重复同步 / 路径穿越 / CRC 篡改：`migration-test.mjs`、`desktop-migration-native-test.mjs`
- 320–1280px 排版与导航：`layout-3117.mjs`、`ui-audit.mjs`、桌面冒烟布局检查
- 重复同步 / 多端合并幂等：`kitchen-3118.mjs`、`v3123.mjs`
- 模块拆分与前端媒体桥迁移：`modules-3135-test.mjs`、`android-modules-3135.mjs`（脚本加载顺序、选图调度防重入/失败清理、日记/成果墙跨模块渲染、内联 `saveFileEx/pickFolder/deleteImage/pickImage`）
- 升级后入口缓存与全部脚本版本：`android-cache-3136-test.mjs`（入口 URL 带版本/启动时间戳、HTML/JS/CSS `no-store`、`build.ps1` 统一改写并校验全部 `/js/*.js?v=`）
- APK 原始 ZIP 路径与资源完整性：`android-assets-3137-test.mjs`（`build.ps1` 规范化反斜杠条目、保留 `resources.arsc` 未压缩、签名后全量校验 assets）、`verify-apk-raw-assets.mjs`（发布前直接解析 ZIP 中央目录原始文件名）

## 3. Android 真机验收清单（v3.132 专用成果墙链路）

以下 10 项在 v3.132 发布时**尚未在真机验收**；v3.134/v3.135/v3.136/v3.138 仍未进行 Android 真机验收（无头浏览器/模拟桥不能替代；v3.138 已用 API 34 模拟器 + ADB + CDP 实测，但仍不等于真机），后续真机测试必须逐项确认：

1. 点击「＋ 上传菜品成果」能拉起系统图片选择器；
2. 单张选择成功并立即出现在成果墙；
3. 一次多选多张逐张显示、全部成功；
4. 取消选择后按钮恢复且无报错；
5. 大尺寸照片压缩后清晰、方向正常；
6. 系统相册与文件管理器两种入口均可选取；
7. 强制停止并重启应用后成果墙图片仍保留；
8. 菜品编辑页上传图片仍正常（共用 `pickImage` 未受影响）；
9. 步骤配图上传仍正常；
10. 烹饪日记上传照片仍正常；
11. 从 v3.135 直接覆盖安装 v3.136（不要卸载或清数据）后，首次启动点「写日记 → ＋ 添加照片」和「成果墙 → ＋ 上传菜品成果」均能打开系统图片选择器，旧数据仍在。
12. 从 v3.136 直接覆盖安装 v3.138（不要卸载或清数据）后，首页与日记/成果墙所有外部模块正常加载，点「写日记 → ＋ 添加照片」和「成果墙 → ＋ 上传菜品成果」均能打开系统图片选择器，旧数据仍在。

通用真机补充项：

- 存储空间不足时保存失败提示明确，不产生半截图片文件；
- 选图后锁屏/切后台再回来不重复入库；
- 卸载重装前导出的迁移包可完整恢复；
- Android 7.0 / 10 / 13+ 至少各一台或覆盖目标用户主力系统。

## 4. Windows 桌面验收清单

- 启动 `MenuApp-<ver>-portable-x64.exe` 无控制台报错；
- `tests/desktop-smoke.mjs` 16 项全过（版本、桥、导航、设置、存储、成果墙/日记保存）；
- `node tests/desktop-migration-native-test.mjs` 32 项全过；
- 桌面图片保存、文件夹选择、导出目录、迁移 ZIP64 实际可用；
- 打包内 `assets` 版本与 release tag 一致。

## 5. 新增回归的规则

- 每个修复的 Bug 至少增加一条自动化断言；无法自动化的，必须在本清单新增手工条目并写明步骤/预期。
- 新功能必须同时补充：正常路径、取消/失败路径、旧数据/迁移影响（如有）、跨端影响。
- 修改 `AndroidBridge` 回调必须增加静态契约测试与模拟桥测试；修改原生请求码必须检查全文件冲突。
- 测试通过日志写入 `tests/sim-device/artifacts/`，不提交到源码；Release 说明中记录摘要与任何未验收项。