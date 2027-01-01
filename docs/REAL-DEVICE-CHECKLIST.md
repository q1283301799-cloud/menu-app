## v3.179 真机验收补充（未执行）

> 以下为报错/诊断体系增强版本的验收项：仅增强本地错误记录、脱敏导出与原生崩溃归档，不新增权限、不联网、不接入统计/崩溃上报 SDK。

- [ ] Android：用 v3.179（versionCode 196）覆盖安装 v3.178，确认旧菜品/食材/购物清单/库存/图片/视频/书库/设置完整，冷启动正常无白屏/JS 语法错误。
- [ ] Android：在设置-数据页触发一次可控错误（如 `reportMenuError('test','demo')`），确认错误历史顶部显示分组/发生次数/最近24h/分类统计，详情可展开指纹、分类、级别、cause 链、上下文与面包屑；点击新增「导出」按钮生成本地 `错误报告_*.md`，内容含错误分组/最近错误详情/面包屑/最近日志/原生崩溃日志且 token/路径已脱敏。
- [ ] Android：点击日志「下载」确认 JSON 为 schemaVersion 3，含 errorSummary/errorGroups/breadcrumbs/environment/crashLog；点击诊断「导出诊断」确认含 reportMarkdown 与 errorHistory。
- [ ] Android：触发一次 WebView 渲染进程异常（或构造 CrashReporter 归档）后导出诊断，确认 `last-crash-archive.txt`/`crash-history.txt` 含 reportSchema=3、timeIso、device/android/abi/app/webview、heapMb/systemMemMb/display、exception/rootCause/cause 链与脱敏路径；再次崩溃确认历史保留最近摘要。
- [ ] Windows：运行 `MenuApp-3.179.0-portable-x64.exe` 验证启动/设置/日志导出正常，桌面 `errors.js` 控制台错误带分类/指纹/cause 且无敏感 token 泄漏，`--smoke-test` 报告 `ok=true`。
- [ ] 多语言：切换 English/日本語/한국어/Español/Français/Deutsch/Русский 检查新增错误报告/导出文案无占位键/无中文残留；核对 7 语言人工校对覆盖 3604/3604。

## v3.178 真机验收补充（未执行）

> 以下为第四轮极限瘦身版本的验收项：功能/语言/数据/权限不变，仅构建期剥离文本注释与无损转 WebP 图标、i18n key 重排与 APK 压缩迭代提升，需覆盖安装与真实启动留档。

- [ ] Android：用 v3.178（versionCode 195）覆盖安装 v3.177，确认旧菜品/食材/购物清单/库存/图片/视频/书库/设置完整，冷启动正常无白屏/JS 语法错误/字体缺字。
- [ ] Android：桌面启动器与设置页图标显示正常（构建期由源 PNG 无损转 WebP，adaptive foreground/legacy 资源名保持不变、透明背景正常）；各界面页面（含日志/设置/阅读器）加载与交互正常。
- [ ] Android：确认 WebView 从 APK 读取的 JS/CSS/HTML 为 Brotli 解压后的等长空白注释剥离版本，运行无语法错误、7 语言切换与错误日志堆栈行列号可定位；许可证/版权注释仍保留（可核对构建产物解压文本）。
- [ ] Windows：运行 `MenuApp-3.178.0-portable-x64.exe` 覆盖启动并完成 `--smoke-test`，确认 afterPack 剥离 `resources/assets` 注释后界面/书库/播放器/WebGL/9 语言正常，`--smoke-test` 报告 `ok=true`。
- [ ] 体积与发布校验：记录 v3.178 本地构建 universal APK 13,282,099 B、arm64 8,063,718 B、armv7 7,293,672 B（相对 v3.177 分别 -45,054/-40,958/-40,958 B），并核对 Release CI 的 APK/EXE 大小、SHA-256 与 `SHA256SUMS.txt` 一致。

## v3.177 真机验收补充（未执行）

> 以下为第三轮极限瘦身版本的验收项：功能/语言覆盖/数据格式不变，仅多语言资源组织、字体布局特性与 APK 原生库符号段有变化，需覆盖安装与真实启动留档。

- [ ] Android：用 v3.177（versionCode 194）覆盖安装 v3.176，确认旧菜品/食材/购物清单/库存/图片/视频/书库/设置完整，冷启动正常无字体缺字/白屏/JS 错误。
- [ ] Android：分别以简体中文与 English/日本語/한국어/Deutsch/Français/Español/Русский 首次启动，确认首屏自动字典加载（i18n-auto-keys.js + 对应语言数组）顺序正确、界面无中文残留/占位键、切换语言后即时刷新；中文首屏不额外加载共享 key 表。
- [ ] Android：验证字体子集去 locl/liga 后横排中英文、数字、标点、大字号阅读器/表格显示正常，无缺字方框或断行异常。
- [ ] Windows：运行 `MenuApp-3.177.0-portable-x64.exe` 覆盖启动并完成 `--smoke-test`，确认 9 个界面语言可切换、书库/播放器/WebGL 正常且无 locale 报错。
- [ ] 体积与冒烟基线：记录 v3.177 本地构建 universal APK 13,327,153 B、arm64 8,104,676 B、armv7 7,334,630 B、Windows 便携 EXE 98,970,866 B 与 v3.176 的差值，并核对 Release CI 复现产物大小/SHA-256 与本机差异说明。
- [ ] 发布校验：apk / apk-repro 产物 SHA-256 一致，`verify-apk-raw-assets.mjs` 与 Brotli 资源解压校验通过，v2/v3 签名通过；记录 v3.177 APK/EXE 相对 v3.176 的体积变化，并抽检 APK 原生库可正常加载（启动、P2P/种子相关入口无 UnsatisfiedLinkError）。

## v3.176 真机验收补充（未执行）

> 以下为食材分类重构与第二轮极限瘦身版本的验收项：功能/数据/权限不变，分类结果与 APK 资源传输/字体特性/Windows GPU 组件有变化，需覆盖安装与真实启动留档。

- [ ] Android：用 v3.176（versionCode 193）覆盖安装 v3.175，确认旧菜品/食材/购物清单/库存/图片/视频/书库/设置完整，冷启动正常且无 DEX/资源/字体错误。
- [ ] Android：验证 APK 内文本资源 Brotli 预压缩后 WebView 首次加载/刷新/跳转各页面均正常（含相对路径图片、字体、i18n 懒加载语言切换），无乱码或白屏；确认 `assets/__brotli__` 标记存在且 `LocalServer` 响应带 `Content-Encoding: br`。
- [ ] Android：核验食材分类与默认保质期：购物清单中 花椒/胡椒 归「调料 / 干货」、黄油/奶油/鸡蛋 归「主食 / 蛋奶」、番茄酱/辣椒酱/蚝油 归「调料 / 干货」、小米椒/鸡油菌/牛油果 归「蔬菜 / 水果」；勾选采购入库后的默认过期天数与分类一致。
- [ ] Windows：运行 `MenuApp-3.176.0-portable-x64.exe` 覆盖启动并完成 `--smoke-test`，确认移除 dxcompiler.dll 后 WebGL/Canvas 分享图/视频播放/界面显示正常，9 个界面语言可切换且无 locale 报错。
- [ ] 发布校验：apk / apk-repro 产物 SHA-256 一致，`verify-apk-raw-assets.mjs` 与 Brotli 资源解压校验通过，v2/v3 签名通过；记录 v3.176 APK/EXE 相对 v3.175 的体积变化。

## v3.175 真机验收补充（未执行）

> 以下为体积优化版本的安装与发布验收项：功能与数据格式不变，但打包压缩/签名/语言资源有变化，需覆盖安装与真实启动留档。

- [ ] Android：用 v3.175（versionCode 192）覆盖安装 v3.174，确认应用图标正常（仅 xxxhdpi + anydpi-v26 自适应图标）、旧菜品/图片/视频/书库/设置完整，冷启动无 DEX 校验错误或 ZXing 相关崩溃。
- [ ] Android：验证相机/相册/权限弹窗/二维码/分享/设置页/书库/厨房等高频流程正常，确认 R8 收缩未误删任何桥接或反射类（含 ZXing 条码扫描与二维码生成）。
- [ ] Windows：运行 `MenuApp-3.175.0-portable-x64.exe` 覆盖启动并完成 `--smoke-test`，确认简体中文/繁體中文/English/日本語/한국어/Deutsch/Français/Español/Русский 界面语言可切换，其他语言回退英文，无缺失 locale 报错。
- [ ] 发布校验：apk / apk-repro 产物 SHA-256 一致，apk v2/v3 签名验证通过且 v1 关闭（minSdk 24），`verify-apk-raw-assets.mjs` 与权限审计通过，release SHA256SUMS 与本地 Windows 构建产物字节/哈希记录归档。
## v3.166 真机验收补充（未执行）

> 以下为 v3.166 拆分、未保存保护、原生 i18n 与内容深链新增项，需在真实 Android 与 Windows 桌面验收留档；无头/静态探针不能替代真机。

- [ ] Android 真机验证 `adb shell am start -a android.intent.action.VIEW -d "menuapp://recipe/<真实菜品ID>"` 冷/热启动均打开对应菜品详情；`menuapp://draft/<草稿ID>` 打开草稿，`menuapp://trash` 打开媒体回收站
- [ ] 含 `?token=1`、fragment、多段或越界 ID 的深链被拒绝且不外泄；桌面端重复启动参数 `menuapp://recipe/<id>`、`menuapp://trash` 正常唤起并路由
- [ ] 设置搜索按 `Ctrl+K` 与 `/` 聚焦、结果按主标签分组与高亮、无结果时相近建议可点击；真实中文输入法与 TalkBack 朗读正常
- [ ] 偏好/自动备份/媒体管理/导出修改后即时保存不误报脏；设备同步/网盘修改后切换标签/关闭/刷新/Android 返回键弹出确认；非法端口/IP/远端目录显示行内错误并聚焦
- [ ] 系统语言切换英文/日文/韩文等后，重启/导入视频/铃声/PDF、P2P 通知、视频播放器控件与权限拒绝提示来自 `strings.xml` 无中文残留
- [ ] 成果墙与普通选图（Photo Picker 与旧系统 SAF 回退）压缩、原子写入、取消与错误提示行为与 v3.165 一致

## v3.165 真机验收补充（未执行）

> 以下为 v3.165 设置增强新增项，需在真实 Android 设备与 Windows 桌面环境验收并留档；无头/静态探针不能替代真机。

- [ ] 覆盖安装 v3.165（182）后旧数据保留，设置子页旧链接 `#settings/general/settings-anchor-general-0`、`#settings/data/dataMediaHubCard` 仍能打开并落到稳定路由
- [ ] Android 冷启动 `adb shell am start -a android.intent.action.VIEW -d "menuapp://settings/data/mediaHub"`、热启动同命令及浏览器唤起均可直达对应设置子页
- [ ] 设置子页返回键按“子页 → 主标签根页 → 通用 → 关闭设置”逐级返回；桌面端 `menuapp://settings/appearance/theme` 二次启动可唤起并切到明暗模式
- [ ] 设置搜索（中文/英文/拼音）、最近访问、收藏常用置顶与清除最近记录在重启后保持；TalkBack 朗读标题/返回 chip 焦点与 live 播报
- [ ] WebDAV 编辑后切换子页/关闭设置弹出“有未保存修改”，取消停留且徽标不消失；确认离开后重置脏状态
- [ ] 复制应用内/本机链接、系统分享面板、二维码弹层（Android 离线生成）与桌面端“在本机打开”行为正确

## v3.163 真机验收补充（未执行）

> 以下为 v3.163 新增项，需在真实 Android 设备与 Windows 桌面环境验收并留档 JSON/截图；无头测试不能替代真机。

- [ ] 覆盖安装 v3.163（180）后旧 `menu-media` / `menu-memos` 自动迁移，`menu-app/manifest.json` 生成且 `schemaVersion=2`、migration 状态正确
- [ ] 检查 `menu-app/images/{recipes,diary,wall,drafts,trash,thumbs}`、`videos/{recipes,diary,wall,drafts,trash}`、`backups/{auto,manual}`、`trash` 已创建
- [ ] 成果墙选图/拍照与日记拍照保存后文件实际落在 `images/wall`、`images/diary`，列表预览与旧根目录图片兼容
- [ ] 设置 → 数据 → 文件保存位置：查看文件浏览器可进入二级目录、搜索、排序、预览、改名/移动/删除、导出 ZIP
- [ ] 重命名/移动被菜品/日记/草稿引用的图片后，引用 URL 同步更新，重新进入编辑页仍正常显示
- [ ] 浏览器删除被引用图片进入媒体回收站，恢复后引用与文件可用；删除非媒体文件进入 `trash/<分类>/`
- [ ] “导出全部资源”生成 ZIP 并出现在系统“下载/MenuApp”目录（Android 10+），Android 11+ 文件管理器可见
- [ ] Windows 桌面端首次启动将 `userData/media`、`userData/memos` 迁入 `userData/menu-app`，冲突文件保留、manifest 生成，设置页路径全部位于 menu-app
- [ ] 迁移包导出/恢复：manifest 含 `storageManifest`，不含 `.thumbs`/`images/thumbs`/根 manifest，恢复后目录结构与 SHA-256 校验通过

# v3.145 真机验收清单（未执行项）

## v3.162 真机验收补充（未执行）

> 说明：详版见 `docs/REAL-DEVICE-MATRIX.md`。本轮新增统一资源目录 `menu-app`、设置→数据「文件保存位置」、字段级三方合并、原生通知/小组件 7 语言字符串迁移与真机性能基线脚本；以下真机项仍未实测：
> - [ ] 覆盖安装 v3.162（179）后旧 `menu-media` 图片/视频/音乐/备忘录自动迁移到 `menu-app` 分类目录
> - [ ] 设置→数据→文件保存位置：逐类查看真实路径、软件内文件列表、快捷打开文件夹
> - [ ] `scripts/adb-perf-baseline.ps1` 采集冷启动/PSS/滑动 Jank 并达到 `docs/REAL-DEVICE-MATRIX.md` 阈值
> - [ ] 系统语言切换后小组件/下载通知/计时器通知无硬编码中文残留
> - [ ] 两台真机同步修改不同字段自动融合、同字段冲突保留双方快照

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

## v3.147 追加勾选（条码 / 饮品库 / 版本）

- [ ] Android 原生条码识别：在饮品库点“条码添加”对真实瓶身 EAN-13/8、UPC-A 拍照或选图，确认走原生 ZXing（`scanBarcodeBase64`）返回码值并能从 Open Food Facts 预填；QR 码与 CODE_128 码确认给出“非商品条码，请手动添加”提示而不是静默失败。
- [ ] 低质量照片：逆光/反光/瓶身曲面/轻微倾斜/模糊时确认连续失败累计显示“已连续 N 次未识别…重拍”提示，回退手动输入不受阻断。
- [ ] OFF 100ml 字段：扫一瓶带 `*_100ml` 数据的饮料，确认营养按每 100ml 展示、糖分有值、封面图可显示；仅有 100g 数据时确认提示为近似值（`per100Basis === 'g'`）。
- [ ] 按名称搜索成品饮料 → 点“选用”能填入编辑器并可保存；编辑器里糖和图片 URL（仅 http/https）保存后列表可见。
- [ ] 喝一杯 → 统计页“饮品摄入”今日/近 7 天杯数、热量、糖分随记录变化；加入购物清单后早餐页/购物清单能看到；导出 JSON 文件可保存并包含饮品与 `drinkLog`。
- [ ] 三餐页“搭配饮品”按时段给出推荐，“换一款”可切换，“记录一杯”会计入统计。
- [ ] 英文界面（设置语言 → English）：饮品库标题、提示、按钮、占位符无残留中文（动态名称与用户输入除外）。
- [ ] 备份/恢复端到端演练：做一次完整备份 → 卸载重装 → 恢复，核对饮品库、`drinkLog` 条数、文件数量与 SHA-256；恢复预览显示“饮用记录：备份 N 条（当前 M，±K）”。
- [ ] `python scripts/bump_version.py 3.147 164 --dry-run` 输出与实际改动一致；升版后 `python scripts/sync_version.py --check` 通过。
- [ ] 升级覆盖安装 v3.147 后旧饮品库数据、备份与同步包兼容（`per100.sugar`/`imageUrl`/`drinkLog` 缺失时按默认值处理）。

## v3.148 追加勾选（营养总览 / 购物入库闭环 / 临期优先 / 长图 / 书库 / 桌面常驻）

- [ ] 统计页「今日营养与饮水」：喝一杯后今日/近 7 天杯数、ml、热量、糖分即时变化；在体重页记录体重后饮水目标按 ×33 ml/kg 重算，进度条与“还差 N ml/已达标”一致。
- [ ] 购物勾选闭环：勾选一项已填价格的食材 → 提示“已购买并入库”，库存列表出现同名项且保质期按分类（蔬菜 3 天/肉海鲜 2 天/调料 180 天/主食蛋奶 14 天/其他 7 天）；取消再勾选不会重复入库；“采购价格记录”显示最近价、均价、次数与涨跌。
- [ ] 库存「用掉」：`2盒` 点一次变 `1盒`，再点移除并写入 `pantryLog`；含到期/临期日期的库存能在系统通知里收到对应提醒，删除库存后提醒消失。
- [ ] 临期优先：库存放一项明天到期的食材，开启「优先用临期库存食材」后随机三餐/周计划优先出现含该食材的菜；关闭后恢复按权重随机。
- [ ] 长图分享：购物清单「生成图片」、三餐页「菜单长图」、周计划「本周长图」均能预览并点「保存图片」保存到下载目录（系统权限允许时）；中文与价格/勾选划线正常显示。
- [ ] 菜谱书库：搜索书名或正文关键词能列出命中片段并点击阅读；阅读器「书签」后在书库卡片出现“第 N 页”可跳转/删除；「存为备忘」后在备忘录看到摘录且重启仍在。
- [ ] 桌面端（Windows EXE）：关闭窗口后最小化到托盘且计时/后台不退出，托盘单击恢复、右键退出；设置 → 通用可开关“关闭窗口最小化到托盘/开机自启”；`Ctrl+Alt+M` 全局显示/隐藏窗口；重启后开关状态保持（%APPDATA% 下 `shell-prefs.json`）。
- [ ] 备份恢复：完整备份/恢复后 `priceHistory`、`bookBookmarks`、库存提醒保持；旧备份缺少这两个字段时恢复不报错。
- [ ] `scripts/adb-device-smoke.ps1 -Apk android\menu-arm64.apk` 在连接真机时能安装、启动、存活检查并拉取崩溃日志（无真机时仅做静态检查）。

## v3.149 追加勾选（工具中心子页 / 局域网发现与扫码）

- [ ] 工具中心：进入「使用工具」只看到磁贴列表；点分组标签（设备/网络/实用/背景音乐）只筛选磁贴；点击任一工具进入独立子页，顶部有「← 返回工具」，页面只显示该工具；Android 返回键先回到工具中心，再返回才切换底部导航。
- [ ] 工具深链：地址栏带 `#tools/calculatorCard` 刷新/重新打开后直接进入该工具子页；浏览器后退能回到工具中心。
- [ ] 工具懒加载：硬件信息/数据概览/体重图表仅在进入各自子页后刷新；OCR 模块懒加载完成后磁贴列表自动出现 OCR 工具且不把用户踢回工具中心。
- [ ] 局域网发现：两台设备同一 Wi-Fi，主机点「开启本机为主机」后显示二维码；另一台点「发现附近主机」能看到主机名称与 IP:端口，点「填入地址」自动填好 IP/端口。
- [ ] 扫码配对：主机设置页二维码可被另一台设备「扫描配对码」识别并自动填入 IP/端口/配对码，点「连接并同步」成功；主机点「停止」后二维码隐藏、广播停止。
- [ ] 双机连通性（真机验证）：以上自动发现与扫码在真实双机、路由器隔离/AP 隔离环境下是否可用需按本清单实测（模拟测试使用模拟桥）。
- [ ] 崩溃日志：崩溃后重启弹出「上次异常退出」，日志包含设备型号/Android 版本/WebView 版本/App 版本，点「复制日志」可复制完整文本。

## v3.150 追加勾选（ESLint/checkJs / 增长数据 IndexedDB / 字体子集 / 全语言字典 / EXE 自签名）

- [ ] 多语言抽查：设置切换到 English / 日本語 / 한국어 / Español / Français / Deutsch / Русский，逐页打开饮品库、菜谱书库、使用工具子页、设置、备份/恢复等深层页面，确认自动翻译字典生效且不再大段残留中文；机器翻译初稿如有个别生硬译法，记录到 `docs/I18N-TODO.md` 迭代校对（含 `${...}` 的动态拼接文案仍需人工校对）。
- [ ] 增长数据强制 IndexedDB：添加采购价格记录、菜谱书签、饮水记录后等待保存，重启 App 确认数据仍在；开发者工具查看 `localStorage` 中 `menu-app-v6` 只剩 `__idbLayered` 元数据，数据域位于 IndexedDB；禁用 IndexedDB/模拟写入失败时确认自动回退完整快照且不丢数据。
- [ ] 字体子集：中文、英文、日文、韩文、俄文界面数字/标点/标题无方块；在菜品名、备注中输入生僻字或 emoji，确认由系统字体回退正常显示。
- [ ] EXE 签名：运行 `Get-AuthenticodeSignature .\MenuApp-3.150.0-portable-x64.exe`，确认 `SignerCertificate` 存在且指纹为 `BA3893E5EFA4E44FB651B71EAB4503E75104D92D`（状态为自签名不受信任的 `UnknownError`）；用 `docs/menuapp-codesign-public.cer` 校验指纹一致；确认 SmartScreen 仍可能提示“更多信息 → 仍要运行”（自签名不能消除拦截，需商业证书，详见 `docs/CODE-SIGNING.md`）。
- [ ] 完整备份端到端演练（遗留项）：真机做一次完整备份（含书库、音乐、日记照片、成果墙、饮品库/饮水记录）→ 卸载重装 → 恢复，核对文件数量、SHA-256、图片字节数一致，并确认增长数据从 IndexedDB 正常恢复。
- [ ] CI 门禁：推送后 GitHub Actions `source-check` 中 `npm run qa`（ESLint + TypeScript checkJs）、`subset_fonts.py --check`、`ci_check.py`、`code_audit.py --check`、`check_static_gates.py`、`sync_version.py --check`、`security_scan.py --check`、`i18n_audit.py --check` 全部通过。

## v3.151 追加勾选（按需多语言 / 核心 checkJs / 发布门禁 / 文件工具拆分 / 诊断脱敏）

- [ ] 多语言按需加载：首次启动中文界面不加载其他语言字典；设置切换日本語/English/Deutsch 后对应 `i18n-auto-<lang>.js` 请求成功并立即翻译当前页面；断网时切换语言仍可用（字典随包分发）。
- [ ] 术语表抽查：日本語「编辑/返回/完成/导出/恢复」显示为 編集/戻る/完了/エクスポート/復元；Deutsch「添加/导出/清空」显示为 Hinzufügen/Exportieren/Leeren。
- [ ] 数据安全卡片：进入设置 → 数据，「导出与数据安全」显示“最近恢复记录/本次启动未触发…”；点击「复制恢复记录」提示复制成功；导出的诊断 JSON 包含 `idbRecovery` 与 `crashLog`，且 token/password/Bearer/内部文件路径字段为 `***`。
- [ ] 崩溃日志脱敏：模拟异常后查看 `last-crash.txt` 与崩溃弹窗，日志含设备型号/Android/WebView/App 版本，且异常文本中的 token/password/Bearer 与 `/data/...` 路径已替换为 `***`；崩溃归档可在「导出诊断包」中看到。
- [ ] 发布门禁：本地运行 `scripts/publish_release.ps1 -Version 3.151 -SkipBuild -SkipPublish` 可在未签名 EXE 上直接失败；签名后指纹为 `BA3893E5EFA4E44FB651B71EAB4503E75104D92D` 才放行；`subset_fonts.py --check` 与 `build_i18n_auto.py --from-cache --check` 均为 0。
- [ ] 真机待办（沿用）：完整备份→卸载重装→恢复端到端、真实 WebDAV/百度网盘账号上传/恢复/保留最近 3 份、真实双机局域网发现/扫码配对、P2P 长任务与 10 分钟清理、真机多语言逐页/大字体/深色对比/talkback/静音与勿扰计时器仍未实测。


## v3.152 追加勾选（app-core 拆分 / i18n 质量 / CI 与发布治理 / 性能与无障碍）

- [ ] 首屏性能真机实测：冷启动记录 `PERF.bootMs`、长任务数量、WebView 内存占用；无头桌面基线为 boot 43ms / 0 长任务 / 1651 DOM 节点（见 `docs/PERF-v3.152.md`），真机数值记录到该文档表格；大书库（≥1000 条）滚动与搜索、饮品库/成果墙大图列表滚动是否卡顿。
- [ ] 大字体/深色/无障碍：Android 系统字体调到最大与 200% 显示，检查导航按钮/表单标签是否截断；TalkBack 抽查主要按钮可访问名称；深色模式检查计时响铃条与图片墙对比度。
- [ ] app-core 拆分后功能回归（真机）：完整备份/恢复、WebDAV/百度网盘、自动备份定时器、容量总览、运行诊断/导出诊断包、切换 7 种语言均正常；拆分脚本 `diagnostics.js`/`storage-overview.js`/`i18n-core.js`/`backup-domain.js` 均加载成功。
- [ ] i18n 质量：德/俄/法长句无连续点号噪声与花括号错乱；术语表新增词（深色模式/权限/检查更新/配对码等）逐语言抽查；缺失 key 显示中文回退而非 `undefined`。
- [ ] 发布演练：`pwsh scripts/publish_release.ps1 -Version 3.152 -SkipBuild -SkipPublish` 通过（含 clean clone 重建 source.zip 哈希一致、SHA256SUMS 全匹配）；GitHub Actions 中 `android-gradle-lint`（assembleDebug + lintDebug）、桌面 `--smoke-test` 启动、`headless-tests-log` 上传成功；手动触发 `dependency-audit` 查看 npm audit / pip-audit 报告并处理高危项。
- [ ] 桌面端 parity：Windows 便携版实测完整备份保存、日记照片/成果墙照片写入与恢复、迁移包导入导出、图片/视频导入、更新 SHA-256 校验；P2P 在桌面端明确提示不支持（仅 Android 原生引擎）。


## v3.153 追加勾选（CI 修复 / 迁移域拆分 / APK 权限审计）

- [ ] 推送后 GitHub Actions 确认 `android-gradle-lint`（assembleDebug + lintDebug）与 `desktop-package-smoke`（xvfb 启动 `DESKTOP_SMOKE_OK`）均通过；手动触发 `dependency-audit` 查看 npm audit / pip-audit 报告。
- [ ] 迁移回归（真机）：旧版本备份/状态数据升级后菜品、日记、饮品、价格历史等字段正常保留；`state-migration.js` 加载成功，无 `migrateAndValidate is not defined`。
- [ ] APK 权限审计：CI `android-gate` 的 `verify_apk_permissions.py` 通过，真实 APK 权限与 `docs/PRIVACY.md` 表格一致。

## v3.154 追加勾选（真机 / 真实账号项仍待实测）

> 2026-12-23 v3.154 自动化已完成：无头回归、静态门禁、i18n 一致性、checkJs/ESLint、a11y 静态审计。**以下真机与真实账号项在当前云构建环境没有实体设备/真实账号，保持未勾选，发布说明必须如实标注。**

### 一、v3.154 新功能真机验收
- [ ] 菜品筛选：食材、忌口、收藏、时间/难度/评分组合筛选，退出重进后条件保留；搜索支持拼音首字母（如 `td` → 土豆）、别名（西红柿→番茄）、错别字容错与最近搜索
- [ ] 周计划：拖拽交换两天菜单；锁定某天后拖拽/随机今日/整周随机都不覆盖该日；刷新后锁定状态保留
- [ ] 采购清单：开启「按库存净需求扣除」后已有库存从清单消失，合计与分享文本同步；超预算显示红色提示；临期食材推荐可一键把缺料加入购物清单
- [ ] 数据安全：自动备份失败后按 30s / 2min / 8min 退避重试，数据页可看到最近尝试历史与下次重试时间；点击「清除本次会话 WebDAV 密码」后自动备份提示需要重新输入密码
- [ ] 同步冲突：模拟两机冲突后显示冲突列表，可逐条选择本机/远端，页面显示合并前快照并可一键回滚；慢时钟设备时间戳被钳制
- [ ] 只读菜谱包：导出 `.menu-pack` → 另一台设备导入 → 仅新增菜品并标记只读来源，不含库存/日记/成果墙/饮品；Android 生成二维码并用另一台扫描导入（>1.8KB 自动截取可放入菜品）；桌面端复制二维码文本到 Android 粘贴导入
- [ ] 通用导入：CSV / Markdown / JSON 分别预览字段映射、重复菜名跳过并显示失败行报告
- [ ] 数据库迁移：旧版本数据升级后保留 `menu-migration-snapshot-pre/post` 与 `menu-migration-history`，超 2MB 时跳过快照并提示

### 二、v3.154 性能与发布验收
- [ ] 500 道菜搜索/保存/冷启动无头性能门禁（`perf-3124.mjs`）通过；真机实测首屏时间、WebView 内存、大书库/大图片滚动与搜索耗时
- [ ] Android 缩略图 `.thumbs` 超过 240 个或 24MB 时最旧缩略图被清理、常用缩略图保持温热
- [ ] 下载大文件：顶层下载最多 2 个并发，分段 worker 最多 4 个并发，取消后线程释放正常
- [ ] 真实 WebDAV / 百度网盘：上传 / 列表 / 保留最近 N 份轮转 / 恢复；日志与诊断包搜索不到密码或 token
- [ ] 两台真机局域网发现 / 扫码配对；P2P 长任务与 10 分钟清理策略
- [ ] 真机多语言逐页抽查、生僻字/emoji 系统回退、TalkBack、大字体、深色对比度、计时器静音/勿扰
- [ ] 自签名 EXE 在另一台电脑上的 SmartScreen 表现；正式消除 SmartScreen 仍需购买商业代码签名证书，当前只能保持本地自签名与指纹白名单校验

### 三、自动化已覆盖（不等于真机）
- `tests/sim-device/feat-v3154-3154.mjs`：新模块语法/导出/纯函数、菜谱包 dryRun、CSV/Markdown 导入预览、同步冲突与时钟漂移、自动备份历史、净化工具与凭据清理、a11y/i18n/预算门禁静态契约
- `python scripts/a11y_audit.py --check`：按钮/链接可访问名称、图片 alt、重复 id、html lang、viewport、表单标签警告
- `python scripts/dependency_gate.py`：npm / pip audit high+critical 阻塞
- `python scripts/build_env_manifest.py`：记录 Node/Python/JDK/Android build-tools 与锁文件 SHA-256
- `python scripts/build_i18n_auto.py --from-cache --check` + `i18n_quality.py`：7 语言覆盖、占位符、术语表与脏数据
## v3.155 追加勾选（真机项仍待实测）

> 2026-12-23 v3.155 自动化已完成：Java 34 文件 javac 编译通过、桌面 checkJs/ESLint 0 warning、i18n 2886/2886 与回归测试、a11y 0 warning、搜索/导入回归。以下真机/真实账号项未实测，保持未勾选。

- [ ] 全量备份（照片/日记/成果墙/饮品）→ 卸载重装 → 恢复，核对文件数、SHA-256 与图片字节
- [ ] 真实 WebDAV / 百度网盘上传、列表、轮转与恢复
- [ ] 双机局域网发现、扫码配对、P2P 长任务与清理策略
- [ ] 真机 7 语言逐页抽查、TalkBack、大字体、深色对比度、计时器静音/勿扰
- [ ] 另一台电脑上自签名 EXE 的 SmartScreen 实测


## v3.156 追加说明（真机项仍未实测）

> 2026-12-24 v3.156 自动化：book-module 拆分与 checkJs、MainActivity 再拆 NativePdfManager、NativeMediaActions 真实 Java 编译行为测试 15 项；浏览器搜索/导入真实操作 9 项；perf 6000 次保存与堆增长硬阈值；桌面/Android 行为级 parity 8 项；依赖门禁回归 7 项；a11y 0 warning、i18n 2913/2913、截断风险 439（阈值 450）。下面真机/真实账号/商业签名项仍未验证，保持未勾选。

## v3.157 追加说明（真机项仍未实测）

> 2026-12-24 v3.157 自动化：购物页性能优化后切页主线程 100ms 硬阈值恢复（全量套件内 25.2ms / 单跑 36.1ms）；i18n 人工覆盖扩到 452 条、截断风险 439→0 且阈值收紧为 0；app-core 再拆 sensors-calc.js（563 行）与 music-tools.js（649 行）至 5814 行并纳入 checkJs，预算 5900。下面真机/真实账号/商业签名项仍未验证，保持未勾选。

## v3.158 追加说明（真机性能采集脚本 / 原生 i18n / 安全回归）

> 2026-12-24 v3.158 自动化：OCR APIKEY 设备加密（PBKDF2 250000 + AES-256-GCM）、清除按钮、pagehide 清理、诊断脱敏与 `scripts/secret_scan.py`；`app-core.js` 拆出 `storage-layer.js` / `tools-hub.js` 至 4775/4900 行，`MainActivity.java` 拆出 `NativeFontManager.java` 至 4179/4220 行；新增大规模无头性能套件 `perf-large-3158.mjs`（1200 菜品 / 4000 备忘 / 20000 历史 / 400 书）；新增 `scripts/i18n_native_audit.py` 与 `res/values-xx` 7 语言核心字符串；新增 `tests/parity-behavior-3158.mjs`。以下真机项仍需连接设备后逐项实测并勾选。

- [ ] 真机性能采集：`pwsh -NoProfile -File scripts\adb-device-smoke.ps1 -Apk android\menu-arm64.apk -ColdStartLimitMs 2500 -PssLimitMb 300 -ReportPath tests\sim-device\artifacts\device-perf.json`，记录冷启动 `TotalTime`、PSS、Android 版本/机型/WebView 版本；超过阈值直接失败。
- [ ] 真机大库实测：导入 ≥1000 道菜谱与大图片书库，记录冷启动、搜索首结果、滚动帧率与内存峰值；与无头 `perf-large-3158-report.json` 对照。
- [ ] 原生文案抽查：`docs/I18N-NATIVE-AUDIT.md` 中 Notification / Dialog / Widget / Toast 清单在高频路径逐条确认（中文系统 + 英文系统各一次）；硬编码新增会被 `i18n_native_audit.py --check` 阻断。

## v3.159 追加说明（真机项仍未实测）

> 2026-12-25 v3.159 自动化：设置 → 数据 → 内容总管理接入自定义文件夹图片/视频（Android SAF 递归枚举/删除 + `LocalServer /custom-media/` 流式读取，桌面 `desktop/custom-media.js` 受控目录扫描）；设置页 5 个主标签新增吸顶子标签导航；`feat-settings-custom-3159.mjs` 6/6、`feat-media-extras-3159.mjs` 16/16、`feat-v3159-3159.mjs` 10/10、`stress-3114.mjs` 16/16、`torture-3114.mjs` 23/23、`desktop-custom-media-test.mjs` 全部通过；修复 IndexedDB 分层水合容量上限与过期 `.bak` 轮转覆盖。以下真机项仍需连接设备后逐项实测并勾选：

- [ ] 真机通过 SAF 选择图片/视频文件夹后，设置 → 数据 → 内容总管理可看到“自定义文件夹 · 文件夹名”项，预览可播放/显示，删除后原目录文件被移除
- [ ] 真机设置页 5 个主标签均显示子标签条，点击可定位到对应卡片；小屏横向可滚动、无障碍焦点可到达
- [ ] 真机覆盖安装 v3.159（versionCode 176）后旧数据完整，自定义文件夹授权保持有效

## v3.167 真机验收补充（未执行）

> 以下为 v3.167 发布验签、备份加密、演练/健康趋势、HTTPS App Links、Windows 启动 smoke 与 Android 性能基线新增项，仍需在真实 Android 与 Windows 设备验收留档；模拟器与 CI 构建不能替代真机结果。

- [ ] Android：安装 Actions 重建的签名 APK，确认版本 3.167（versionCode 184）可覆盖升级，证书 SHA-256 为 12844687…6C384。
- [ ] Android：确认发布更新在 `SHA256SUMS.txt.sig` 缺失/被篡改时拒绝更新并显示验签失败提示；正常发布时显示“Ed25519 签名验证通过”。
- [ ] Android：通过 `https://q1283301799-cloud.github.io/menu/recipe/<id>`、`/menu/draft/<id>`、`/menu/trash`、`/menu/settings/data/...` 打开 App 对应页面；查询参数/越界路径被拒绝。
- [ ] Android：完整备份开启密码加密后导出 `.json`，错误密码/篡改密文恢复被拒绝；正确密码可恢复并通过完整性校验。
- [ ] Android：设置 → 数据执行“备份恢复演练”和“存储健康体检”，重启后历史保留，导出 JSON 可打开。
- [ ] Windows：从 Release 下载便携 EXE，启动 `--smoke-test` 或正常启动，确认版本 3.167 与核心模块加载；未做商业代码签名时 SmartScreen 仍提示。


## v3.168 真机验收补充（未执行）

- [ ] Android：安装 v3.168（versionCode 185）覆盖升级，确认设置子页、权限/更新/存储错误文案随系统语言切换且无硬编码中文残留。
- [ ] Android：断网/降级/校验失败场景触发更新提示，核对 `strings.xml` 更新、安装包校验与文件错误文案；检查媒体导入与备份失败提示可见。
- [ ] Windows：更新桌面端后通过托盘、开机自启与 Ctrl+Alt+M 快捷键验证 `desktop/shell.js` 行为；触发一次备份/媒体错误确认日志带 `[menu-app][scope]` 且不弹崩溃。
- [ ] 双端：完成 v3.168 Actions 构建后核对安装包/EXE 版本号与 SHA256SUMS 一致。


## v3.169 真机验收补充（未执行）

> 以下为菜品编辑「食材文字一键识别并添加」新增项，无头浏览器回归已通过（`feat-v3169-3169.mjs` 7/7、`feat-v3169-test.mjs` 15/15），真机仍需逐项实测留档。

- [ ] Android：安装 v3.169（versionCode 186）覆盖升级，打开菜品编辑→食材区可见多行文本框与「一键识别并添加」按钮，软键盘弹出/收起不遮挡按钮。
- [ ] Android：粘贴含换行、逗号、顿号、序号的食材文字（如 `番茄2个，鸡蛋3个；盐少许\n葱、姜、蒜各适量\n500g牛肉`），点击后名称与数量正确渲染到食材列表，toast 汇总新增/补全/跳过/超限数量。
- [ ] Android：手动添加同名空用量食材后再一键识别，确认只补全用量不重复；再次识别相同文字全部跳过；超过 50 条时只保留 50 条并提示。
- [ ] Android：中文/英文/日文/韩文等语言下按钮、占位符、提示与 toast 跟随界面语言；Ctrl/Cmd+Enter 或外接键盘快捷触发不冲突。
- [ ] Android/Windows：保存菜品后退出并重启，食材名称与数量仍在；编辑草稿退出/恢复后食材列表同步。

## v3.170 真机验收补充（未执行）

> 以下为菜品逐项食材成本、厨房成本面板重入修复与详细报错日志新增项，无头浏览器回归已通过（`feat-v3170-3170.mjs` 7/7、`feat-v3170-test.mjs` 12/12），真机仍需逐项实测留档。

- [ ] Android/Windows：安装 v3.170（versionCode 187）覆盖升级，打开菜品编辑→食材区每行可见「成本 ¥」输入与“自动”占位，填写 5.5/2 后合计显示 ¥7.50，非法值失焦恢复并提示，重启后成本保留。
- [ ] Android/Windows：详情页成本面板中给未定价食材填写单价后按 Enter，不再出现 `NotFoundError: remove ... no longer a child`，面板只保留一个且合计更新；切换份量后仍正常刷新。
- [ ] Android/Windows：设置→数据→错误历史出现作用域/来源/页面/操作/次数标签，点「查看详情」可展开错误名、版本、ISO 时间与完整堆栈；复制日志与导出 JSON 包含 errorHistory、summary、perf。
- [ ] Android/Windows：触发一次真实抛错（如控制台 Promise reject 或脚本异常），核对错误历史页数与时间、`PERF.errors` 递增，重复 2.5 秒内同错误被节流合并并显示次数。
- [ ] Android/Windows：风味菜谱导出/导入与草稿自动保存后，食材 `cost` 字段保留；切换 7 种界面语言时成本、错误详情标签无中文残留。

## v3.174 真机验收补充（未执行）

> 以下为阅读器底部裁切/大字体长书/滚动翻页修复新增项，无头浏览器回归已通过（`feat-v3174-3174.mjs` 5/5、`feat-v3174-test.mjs`），真机仍需逐项实测留档。

- [ ] Android：安装 v3.174（versionCode 191）覆盖升级，确认版本号、签名证书 SHA-256 为 12844687…6C384，原有菜品/草稿/书库数据完整。
- [ ] Android/Windows：普通书籍保存 22 号字重新打开，确认第一页与之后所有页最后一行文字完整显示，底部页脚不遮挡；连续翻页到末页无裁切、不丢字。
- [ ] Android/Windows：导入 12 万字符以上超长书籍，放大到 28 号字逐页翻页，确认每页底部不越界、无半行遮挡，目录点击章节仍能跳到对应页。
- [ ] Android/Windows：阅读器点击「滚动翻页」切换为连续下滑模式，确认页脚隐藏、手指上下滑动顺畅、底部有留白；放大字号后停在原阅读位置，点击「分页」切回后回到顶部且页脚恢复。
- [ ] Android：系统返回键关闭阅读器后重新进入，确认上次分页/滚动模式与字号保留，滚动模式恢复上次滚动位置。

## v3.173 真机验收补充（未执行）

> 以下为 PDF 书籍元数据保存修复、阅读器真实排版分页/目录/滑动翻页、每书 TXT 转换格式与冷启动分层优化新增项，无头浏览器回归已通过（`feat-v3173-3173.mjs` 10/10、`feat-v3173-test.mjs`），真机仍需逐项实测留档。

- [ ] Android：安装 v3.173（versionCode 190）覆盖升级，确认版本号、签名证书 SHA-256 为 12844687…6C384，原有菜品/草稿/书库数据完整。
- [ ] Android/Windows：导入含多页图片的 PDF 书籍，翻到第 5 页后返回书库再重新进入阅读器，确认书库仍显示页数、不出现「正文缺失」或「这本书没有正文，请重新导入」，且能继续从上次页码阅读。
- [ ] Android/Windows：导入长 TXT/MD 书籍打开阅读，确认每页文字完整显示无截断、下滑/上滑与左右滑动可翻页、滚轮/方向键/空格可翻页；点击「目录」能看到章节列表，点击章节跳到对应页并自动关闭目录；PDF 图片书籍点击目录显示「PDF 图片书籍暂无目录」。
- [ ] Android/Windows：在书库对非 PDF 书籍点击「转换格式」输入 `txt`，确认提示成功、书籍元数据出现「转换格式：TXT」，应用私有 books 目录生成同名 `.txt` 文件且可再次打开；输入 `epub` 或对 PDF 图片书点击转换时明确提示不支持且不写文件。
- [ ] Android：准备 400+ 本书与多层 IndexedDB 状态（>1MB）冷启动，确认书库完整保留至 500 本、原有书籍与阅读进度不丢失、启动无异常日志。

## v3.172 真机验收补充（未执行）

> 以下为书库扫描分块读取与静默入库、PDF 导入防重入/取消/超时保护新增项，无头浏览器回归已通过（`feat-v3172-3172.mjs` 8/8、`feat-v3172-test.mjs` 12/12），真机仍需逐项实测留档。

- [ ] Android：安装 v3.172（versionCode 189）覆盖升级，确认版本号、签名证书 SHA-256 为 12844687…6C384，原有菜品/草稿/书库数据完整。
- [ ] Android：选择含 100 本以上 TXT/MD 的目录执行扫描，按钮显示「正在扫描文件夹… N 本」进度，扫描完成后汇总新增/重复/失败并恢复按钮可点击；全程不逐本弹出“已保存”对话框，书库列表出现书籍可阅读。
- [ ] Android/Windows：扫描含子目录、符号链接或超过 5000 条目的目录，确认提前停止并提示「文件夹条目过多，已提前停止扫描」或「达到 200 本上限，其余文件未继续扫描」，应用不卡死、内存无异常峰值。
- [ ] Android/Windows：选择 PDF 导入后按钮禁用，重复点击不会再次打开选择器；渲染阶段出现「取消 PDF 导入」，点击后进度提示关闭、按钮恢复、临时文件清理；再次导入正常。
- [ ] Windows：导入超大/复杂 PDF 验证 15 分钟超时保护（或模拟超时）能终止渲染进程、清理临时目录并提示「PDF 渲染超时，请尝试拆分或压缩 PDF 后重试」。

## v3.171 真机验收补充（未执行）

> 以下为份量换算一致性、成本输入/草稿恢复、书库文件夹扫描（Android/Windows）与 PDF 菜谱导入修复新增项，无头浏览器回归已通过（`feat-v3171-3171.mjs` 13/13、`feat-v3171-test.mjs`），真机仍需逐项实测留档。

- [ ] Android：安装 v3.171（versionCode 188）覆盖升级，确认版本号、签名证书 SHA-256 为 12844687…6C384，原有菜品/草稿/书库数据完整。
- [ ] Android/Windows：打开 4 人份菜谱详情记录总成本/每份成本/每份营养，切换到 5 人份后总成本按 5/4 放大、每份成本与每份营养保持不变；按 3/2 份做饭后核对库存扣减按比例扣减。
- [ ] Android/Windows：菜品编辑成本输入 `12.` 中间态不丢失，保存后为 12；输入非法 `12.345` 失焦恢复并提示；编辑已有菜品时强制结束应用再恢复草稿，确认以编辑模式打开原菜品且成本保留、不新增重复菜品。
- [ ] Android：书库页点击「扫描文件夹添加书籍」，通过系统目录选择器选择含 TXT/MD/DOCX/EPUB 等文件的文件夹（含子目录），确认逐本导入并提示新增/重复/失败数量，PDF/超大文件/不支持格式计入跳过说明；取消选择与空目录有明确提示。
- [ ] Android：书库页点击「添加 PDF」选择 PDF，确认进度条显示、完成后 PDF 进入书库且可翻页阅读；中途取消或选择损坏 PDF 时进度提示关闭并显示原因，不再出现无响应或把 PDF 当作恢复目录保存。
- [ ] Windows：便携 EXE 书库页完成同样的文件夹扫描与 PDF 导入流程，确认 `resources/pdf-render.ps1` 存在、PDF 逐页生成 JPEG 并可翻页、取消后临时目录被清理。


- [ ] Android：v3.181（versionCode 198）覆盖升级后检查更新可成功验签并下载，确认版本号与数据完整。
- [ ] Android：v3.182（versionCode 199）覆盖升级，确认版本号、原有菜品/书库/库存数据完整，搜索、库存添加与食材文字识别功能正常。
- [ ] Android：v3.183（versionCode 200）覆盖升级，确认搜索、备份/恢复流程正常且版本号与原有数据完整。

## v3.184 真机验收补充（未执行）

> 以下为液态玻璃启动模式与全局 UI 美化新增项，Chromium 本地静态服务已完成五档宽度浅色/深色布局检查，真机与桌面端仍需逐项实测留档。

- [ ] Android：安装 v3.184（versionCode 201）覆盖升级，确认版本号、签名证书与原有菜品/库存/书库/设置数据完整，默认启动模式仍为经典模式。
- [ ] Android：设置 → 外观 → 启动模式选择「液态玻璃」并点击「预览启动画面」，确认玻璃卡片、光斑、进度条与淡出动画正常；退出并冷启动应用，确认启动时展示液态玻璃画面并在初始化完成后淡出、不阻塞操作。
- [ ] Android：切换系统「减少动态效果」或将性能模式设为「流畅优先」，确认液态玻璃启动画面关闭模糊/流光动画但仍正常显示和收起；强杀或模拟启动异常时确认最长 8 秒自动收起。
- [ ] Android：浅色/深色主题下检查 360–430px 宽度首页、筛选栏（三个下拉标签完整可读）、菜品卡片、设置外观页与弹窗，确认无横向滚动、无白块或低对比度文字。
- [ ] Windows：便携 EXE 冷启动与内置浏览器窗口检查首页顶栏、侧边栏、筛选单行四列、菜谱书库入口、设置面板与深色模式，确认长菜名单行省略且无布局溢出。
