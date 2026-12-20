# menu-app AI 开发与代码质量管理规范

> 版本：v3.135（2026-12-20）  
> 适用范围：本仓库全部 Android、Windows 桌面、Web 前端、测试与发布脚本。  
> 任何 AI/开发者开始修改前必须先阅读本文件，以及 `docs/ARCHITECTURE.md`、`docs/API-CONTRACTS.md`、`docs/DATABASE-SCHEMA.md`、`docs/REGRESSION-CHECKLIST.md`。

## 1. 总体原则

项目采用长期维护、模块化、低耦合、数据优先的开发原则。禁止为了快速完成需求而在单文件末尾堆叠代码。

所有修改必须按以下优先级取舍：

1. **数据不丢**：现有用户数据可迁移、可恢复、可回退。
2. **旧功能不坏**：修改前定位全部调用方，修改后跑全量回归测试。
3. **同步幂等**：重复上传、重复导入、重复回调不能产生重复数据。
4. **大容量不卡死**：100GB 级存储、上千条记录下不阻塞主线程。
5. **模块边界清晰**：新功能优先独立模块，通过明确接口交互。
6. **可以测试和回滚**：每个版本有 tag、源码包、安装包与 SHA-256。

明确禁止重新加入或恢复：**回收站、菜谱版本历史、两级标签、菜谱探索**。库存批次已经实现，但不得扩展成完整冰箱管理/冷链系统。

## 2. 修改前要求

AI 在修改代码前必须：

1. 阅读相关源文件，而不是只看函数名或搜索片段。
2. 搜索已有实现与全部调用方（HTML、JS、Java、桌面 `main.js` / `preload.js`）。
3. 分析 Android、Windows、普通浏览器三端差异。
4. 分析数据结构、localStorage / 文件 / 备份 / 同步 / 迁移影响。
5. 检查是否触碰明确禁止的功能或历史不变量。
6. 给出简短方案、影响文件、风险与回滚方式；高风险改动先确认。
7. 没有真机时不得把无头模拟测试说成真机验收。

## 3. 代码结构规范

- `android/app/assets/index.html`：主界面与核心状态机；**不再新增大型功能块**，只允许必要集成与修复。
- `android/app/assets/js/*.js`：按领域拆分的独立模块（平台桥 `platform-bridge.js`、媒体服务 `media-service.js`、烹饪日记 `diary-module.js`、成果墙 `wall-module.js`、库存/专注/OCR/API 中心等），通过 `window.Menu*` 或既有全局函数交互；拆出的模块不得反向直接调用 `AndroidBridge` 媒体/文件方法。
- `android/app/src/com/dsh/menu/*.java`：Android 原生与 `AndroidBridge`；`MainActivity.java` 已超过 6000 行，新增原生能力优先独立类或独立方法区，不继续无限扩张。
- `desktop/main.js`、`desktop/preload.js`：桌面平台桥与 IPC；业务规则不写进 Electron 主进程。
- `tests/`：自动化回归、静态契约、无头模拟、打包冒烟；测试脚本与源码同仓维护。

禁止事项：

- 禁止在未分析影响范围前大规模重写或全局替换。
- 禁止同一功能写多套独立实现；公共逻辑必须复用。
- 禁止业务模块直接读写其他模块内部变量；优先使用公开接口。
- 禁止复制旧函数再改一份，除非先记录拆分计划。
- 禁止创建没有调用方、没有测试的“预留兼容层”。
- 禁止无说明地修改公共接口；修改接口必须同步更新调用方、测试与 `docs/API-CONTRACTS.md`。

目标目录结构（渐进迁移，不一次性搬完）：`src/modules/{dishes,wall,diary,memo,tags,backup,media}`、`src/shared`、`src/storage`、`src/services`、`platform/{android,desktop,web}`。在迁移完成前，现有路径仍是唯一真实来源，禁止建立两套并行实现。

## 4. 数据安全规范

- 禁止随意改字段名/含义；数据结构变化必须评估 `state.version`（当前 `DATA_VERSION = 3`）与迁移路径。
- 禁止在没有兼容读取/迁移的情况下写入新结构。
- 成果墙、日记、菜品图片以 URL 字符串保存，底层文件在应用图片目录；**删除记录前必须确认没有其他模块引用同一 URL**（当前成果墙删除仅移除记录，不删磁盘文件）。
- 媒体写入必须临时文件 + 原子重命名；失败清理 `.part`。
- 备份/恢复必须校验清单、CRC/哈希与路径穿越；恢复失败不得破坏原数据。
- 旧数据（`menu-app-v3/v4/v5`、`menu-app-v6`、备份文件、迁移 ZIP）必须保持可读；可疑 JSON 走校验与备份恢复，不得直接覆盖。
- 存储不足时必须先尝试安全精简/提示用户，不得静默丢弃核心数据。

## 5. 异常处理规范

- 禁止新增空 `catch`；历史存量按 `scripts/code_audit.py --check` 基线只减不增。
- 禁止静默吞掉关键失败：原生选图、文件保存、删除、迁移、备份、同步失败必须有日志与明确用户提示。
- 异步任务必须有超时、失败回调与取消路径；避免重复回调与锁死不释放。
- 原生/桥异常使用 `Log.e` / `Log.w`（Android）或 `console.error` / `log.error`（前端/桌面）。
- 捕获异常要么处理、要么转换成明确错误向上返回，禁止捕获后什么都不做。

## 6. 测试规范

每次修改后必须执行：

1. `python scripts/ci_check.py`（含 `scripts/code_audit.py --check`）。
2. 定向相关测试；涉及共享逻辑时执行全量 `node tests/run-headless-tests.mjs`。
3. 桌面改动：`node tests/desktop-migration-native-test.mjs`，并打包 EXE 跑 `tests/desktop-smoke.mjs`。
4. Android 改动：`android/build.ps1` 构建三套 APK，校验版本、签名、APK 内资源哈希。
5. 数据/迁移/存储改动：必须覆盖取消、损坏、空间不足、重复执行、旧数据恢复、手机与电脑互导。
6. 涉及 Android 原生功能：必须列出真机未验收项；没有真机就明确写“真机未验收”，不得省略。

固定回归底线（详见 `docs/REGRESSION-CHECKLIST.md`）：16000 条备忘、6000 次连续保存/弹窗、60GB 视频 + 20GB 文档、100GB 级稀疏存储、空间不足、文件损坏、取消迁移、重复同步、旧数据恢复、320–1280px 排版。每修复一个 Bug，必须补对应回归用例或清单项。

## 7. Git 与分支规范

- `main`：稳定可发布版本，每个提交必须可构建、可回滚。
- `develop`：集成分支。
- 新功能/修复/重构使用 `feature/*`、`fix/*`、`refactor/*` 分支；完成后合并回 `main` 并打版本 tag。
- 每个任务尽量独立提交，提交信息包含版本号与一句话目的；禁止把测试日志、构建产物混进源码提交。
- 推送前确认 `git status` 只有预期源码改动；禁止 `git add .` 把未跟踪日志加入。
- 每个正式版本保留源码 ZIP、安装包、SHA-256 与 GitHub Release；不得覆盖或删除稳定 tag。
- 本地密钥/证书不写入仓库：APK 必须继续使用 v3.113 原签名证书（SHA-256 `12844687c25f99a1822d46dac2282b60e248be693490985a4fdda50f6126c384`）；密钥缺失时停止构建，禁止自动生成新证书。

## 8. 版本发布流程（Android + Windows）

1. 建立基线：`git status`、版本一致性检查、当前稳定 tag。
2. 定位问题并记录影响文件、数据与平台。
3. 修改必要文件，补测试与文档/CHANGELOG/README。
4. 运行 `scripts/ci_check.py`、定向测试、全量无头回归、桌面迁移测试。
5. 升级版本：Android `versionCode` +1、`versionName`；桌面 `package.json` / `package-lock.json` / `main.js`；更新 `index.html` 的 `APP_CHANGELOG`、README、CHANGELOG。
6. 构建 Android universal / arm64 / armv7 三套 APK，校验证书、版本与 APK 内资源哈希；构建 `MenuApp-<version>-portable-x64.exe` 并跑打包冒烟。
7. 提交并打 tag，推送 GitHub；生成源码 ZIP（排除 release 与测试产物）与 `SHA256SUMS.txt`。
8. 创建 GitHub Release，附 6 个资产：`menu-arm64.apk`、`menu-armv7.apk`、`menu-universal.apk`、`MenuApp-<version>-portable-x64.exe`、`menu-app-v<version>-source.zip`、`SHA256SUMS.txt`。
9. 发布说明必须包含修改前后差异、版本记录、验证结果、已知限制（尤其是真机未验收项）与回滚方式。

回滚方式：优先回退到上一稳定 tag 的源码与 Release 资产；用户数据恢复使用应用内备份/迁移包，不得要求用户手工改 JSON。

## 9. 每次任务交付格式

必须提供：

1. 修改目的。
2. 修改文件列表。
3. 修改前问题分析。
4. 修改后实现说明。
5. 接口变化（没有则写“无”）。
6. 潜在风险。
7. 测试结果（区分自动化、打包冒烟、真机）。
8. 未解决问题。
9. 回滚方式。

回复保持简洁直接，不写语文语法分析；涉及数值、哈希、版本、测试通过项时给出准确数据。

## 10. 最终质量目标

让功能持续增加时，已有核心文件不再同步膨胀；新能力通过模块边界、统一服务、数据规范与自动化回归接入。质量目标是数据安全、行为可验证、修改可回滚，而不是代码行数少或测试数量表面好看。