# v3.145 真机验收清单（未执行项）

> 说明：2026-12-21 本轮在 Windows 构建机 + Android 模拟器 + 无头 Chromium/Edge 上完成：静态检查、无头回归（含新增 `audit-3145.mjs`）、模拟器 smoke、桌面 smoke。**当前环境没有实体 Android 手机，以下真机项全部保持未勾选**，不得把模拟器/无头测试当作真机结果。请按本清单逐项实测后勾选。

## 一、升级覆盖与基础冒烟

- [ ] 用 v3.144 真机安装包覆盖安装 v3.145（保留数据，不卸载），核对：菜品/日记/成果墙/计时器/库存/书库/音乐均在
- [ ] 覆盖安装后 versionName=3.145、versionCode=162；设置→关于与更新日志显示 v3.145
- [ ] 覆盖安装不重复弹首次语言选择/守则（requireReConsent=false）
- [ ] 全新安装：首次语言框 → 守则勾选 → 首页加载，无白屏/无 JS 报错
- [ ] 多语言提示显示“非中文为部分翻译 Beta”
- [ ] 桌面端覆盖安装：旧用户数据保留，版本显示 3.145 (162) Desktop

## 二、百度网盘（需要真实 OAuth access_token）

- [ ] 设置→数据→百度网盘粘贴 access_token 并保存，提示“已加密保存 access_token（PBKDF2 + AES-GCM，仅本机）”
- [ ] 检查本机存储（`localStorage`/导出配置）不含明文 access_token；`appCfg.baiduTokenEnc` 存在且 `baiduAccessToken` 不存在
- [ ] 旧版 v3.144 明文 token 升级到 v3.145 后自动迁移为密文并删除明文字段；上传仍成功
- [ ] 点击“清除已保存 token”→ token 输入框清空、本机密文删除、再次上传明确报错要求填写 token
- [ ] 上传完整备份→文件名自动带时间戳→再次上传两次→“刷新远端列表”显示 3 份→第 4 次上传后旧快照被清理，仍保留最近 3 份
- [ ] 点击远端列表某一旧快照→确认恢复→核对菜品/日记照片/成果墙图片/书库/音乐数据及媒体文件数量、字节数
- [ ] 弱网/断网/错误 token 时提示明确失败，不显示成功、不破坏本机现有数据

## 三、WebDAV（HTTPS 与 HTTP 两种）

- [ ] 输入 `https://` 地址：无明文警告，上传/恢复/刷新列表/轮转最近 3 份正常
- [ ] 输入 `http://局域网IP/...`：立即出现红色“凭据将以明文在局域网传输”警示条；未勾选允许 HTTP 时保存/连接被拦截
- [ ] 勾选允许明文 HTTP 弹二次确认；取消则保持未勾选；确认后输入框红色高亮，保存前再次确认
- [ ] 日志/诊断导出中搜索不到 WebDAV 密码；重启后密码不被回填、不落盘
- [ ] WebDAV 远端列表刷新、点选旧备份恢复、第 4 次上传清理旧快照且保留最近 3 份
- [ ] WebDAV 保存配置/连接/上传失败时有可读错误提示，不静默失败

## 四、P2P / 磁力下载

- [ ] 每次点击开始磁力下载都弹出“P2P 下载确认”（即使上次已确认），文案含 IP 可见、上传流量约 32 KB/s 上限、下载完成停止任务/不做长期做种
- [ ] 点取消不启动下载；点确认开始并显示进度；下载完成后任务自动停止，不再持续上传
- [ ] 测试一个有合法授权的小磁力/种子，记录上传流量上限表现；取消下载后前台服务通知消失

## 五、数据可靠性与备份恢复端到端演练

- [ ] 准备数据：至少 3 道带步骤图的菜品、5 篇带照片日记、8 张成果墙图片、10 本含 PDF/EPUB 书库、3 首音乐
- [ ] 记录：每个媒体文件数量、总字节数、书库文件 SHA-256（可用文件管理器/电脑核对）
- [ ] 设置备份密码（250000 次 PBKDF2）→ 导出本地完整备份 → 保存备份包与密码
- [ ] 卸载 App（或换一台干净设备）→ 重新安装 → 选择备份包 + 密码恢复
- [ ] 核对：菜品/日记/成果墙/书库/音乐数量与字节数一致；书库文件 SHA-256 与恢复前一致；日记照片/成果墙图片可打开且清晰
- [ ] 用旧版 v3.142 导出的 120000 次 PBKDF2 备份包在 v3.145 上恢复成功；恢复后重新导出使用 250000 次
- [ ] 错误密码恢复：提示错误且不覆盖/不破坏本机现有数据
- [ ] 恢复过程中杀后台/断电模拟：重启后自动恢复或回滚（NativeMediaRestore journal），不残留 `.part` 临时文件、不出现半备份覆盖
- [ ] 手动破坏 IndexedDB chunk（或模拟 localStorage 缺失）后启动：数据自动回退恢复；设置→数据→运行诊断显示“最近恢复记录：……”；导出的诊断 JSON 含 `storage.idbRecovery`
- [ ] 备份/恢复加密包同时核对 `verifyBackupIntegrity` 校验和与媒体清单通过

## 六、桌面端（Windows EXE）

- [ ] 未签名 EXE 首次运行 SmartScreen 提示与 Release 正文“未签名”说明一致
- [ ] 用 `Get-FileHash -Algorithm SHA256` 计算 EXE 哈希，与 Release 正文/SHA256SUMS.txt 一致
- [ ] 检查更新下载新版：进度到 100% 后先显示“SHA-256 校验通过，正在准备校验结果…”，再提示就绪/安装
- [ ] 人为替换/篡改下载缓存（或指向错误哈希）时校验失败、删除文件、不提示安装
- [ ] 桌面端成果墙/日记照片/任务/计时器与 Android 行为一致；桌面备份恢复含图片/文件

## 七、无障碍与计时器

- [ ] 计时器到点：亮屏下横幅显示、响铃/振动；`role="alert"` 可被 TalkBack 读出
- [ ] 系统静音/勿扰模式下计时器到点：显示“当前为静音/勿扰模式：铃声可能被系统限制，横幅与振动仍会提示。”
- [ ] 深色模式查看成果墙/日记图片与计时器响铃横幅对比度可辨认
- [ ] 系统放大字体（最大字号）下导航、按钮、卡片不重叠；触控目标不小于 40px

## 八、发布与签名（工程项）

- [ ] Release 资产齐全：arm64 APK、armv7 APK、universal APK、Windows 便携 EXE（未签名需标注）、source zip、SHA256SUMS.txt、release-notes.md；正文列出每个文件用途与 SHA-256
- [ ] GitHub Actions 分支与 tag 的 source-check / browser-tests / android-gate 均通过；阻塞门禁含 MainActivity 行数、无参 save、README 版本同步、APK 条目无反斜杠、16KB 对齐
- [ ] 如需正式消除 SmartScreen：购买代码签名证书，按 `desktop/SIGNING.md` 设置 `CSC_LINK`/`CSC_KEY_PASSWORD` 重新构建并验证 `Get-AuthenticodeSignature` 为 Valid（当前发布未签名）
- [ ] 核对 CHANGELOG、APP_CHANGELOG、README 版本区、AndroidManifest、desktop package.json 版本一致（`python scripts/check_static_gates.py` 已在本机通过）

## 自动化已覆盖（不等同真机）

- `tests/sim-device/audit-3145.mjs`：百度 token AES-GCM 加密/篡改拒绝/旧明文迁移/清除按钮、WebDAV HTTP 红色警告与二次确认、P2P 每次确认文案、IndexedDB 回退记录显示、旧 120000 次 PBKDF2 备份兼容、MainActivity 拆分类/行数、CrashReporter/PdfBookRenderer/BootId、CI 门禁静态契约
- `python scripts/check_static_gates.py`、`scripts/code_audit.py --check`、`scripts/ci_check.py`
- `node tests/android-emulator-smoke.mjs --expect-version 3.145 android/menu.apk`（模拟器）
- `node tests/desktop-smoke.mjs`（打包 EXE + 调试端口）
## v3.146 追加勾选

- [ ] 真机恢复前预览：本地完整备份 / WebDAV / 百度网盘 三条路径均在选择后显示数量与增减摘要，取消确认后不修改数据。
- [ ] 远端保留数量切到 5/10 后上传新快照，核对远端实际保留数量与列表时间/大小/校验状态（恢复成功后显示“已验证”）。
- [ ] 本地定时自动备份：开启后等待一个间隔（可先用 15 分钟），确认生成新快照且修改防抖备份仍正常；模拟备份目录不可写时确认设置页红色错误提示。
- [ ] WebDAV 定时自动备份：不输入密码或重启后未重新输入时触发，确认设置页明确报错且不会静默跳过；输入密码后运行成功并清理旧快照。
- [ ] 懒加载：冷启动后进入工具页才加载 OCR 卡片（无明显卡顿）；首次点烧土豆能正常动态加载；弱网/离线时确认加载失败提示。
- [ ] 大字体、深色模式图片墙/响铃横幅对比度、TalkBack 朗读顺序、移动端 40px 触控区域（模拟器/无头测试不能替代真机）。
- [ ] 升级覆盖安装 v3.146 后检查备份、照片、书库、音乐、P2P 下载入口与原生桥功能正常。
