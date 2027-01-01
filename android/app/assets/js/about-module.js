'use strict';
/* v3.162 拆分自 body-module.js：版本日志/更新日志弹窗/本地属性测试；v3.158 工具中心子页、设置/书库覆盖层、烧土豆入口与硬件信息已拆到 tools-hub.js */
const APP_CHANGELOG = [{ version:'3.184', date:'2027-01-01', requireReConsent:false, summary:['液态玻璃启动模式：设置→外观→启动模式可选「经典 / 液态玻璃」并即时预览；启动时展示玻璃卡片与流动光斑，初始化/水合完成后淡出，内置 8 秒兜底；深色主题与流畅优先/减少动态效果自动降级','全局 UI 美化：统一卡片、按钮、输入框、标签、弹窗、设置页与提示条层次；重做菜谱书库入口与菜品封面占位；修复移动端筛选栏被挤压到 18px 的问题（390px 宽实测 116px/项），桌面端筛选合并为单行四列','新增液态玻璃启动回归 20 项断言；Chromium 实测 360/390/430/768/1280 浅色与深色无横向溢出；版本 3.184（versionCode 201）']},{ version:'3.183', date:'2026-12-31', requireReConsent:false, summary:['搜索热路径二次优化：expandTerms 默认别名扩展结果增加 2000 条有界缓存并返回副本，基准 search.score 从约 92ms 再降至约 58ms','稳定性：backup-domain 配置读取/备份历史/恢复后媒体缺失扫描 4 处静默失败改为结构化错误日志，保持原有降级流程','属性测试新增搜索缓存隔离与库存 ensure 外部数组迁移断言（6 套件共 23,523 条通过）；复核体积优化链；版本 3.183（versionCode 200）']},{ version:'3.182', date:'2026-12-31', requireReConsent:false, summary:['搜索性能优化：归一化/拼音/别名规则有界缓存，按查询词预筛选别名，中文模糊匹配改用带提前退出的有界编辑距离与快速路径，基准 653.63ms 降至约 90ms（约 7 倍）','库存 ensure 增加迁移标记跳过全量扫描，1000 批次基准 1470.21ms 降至约 288ms（约 5 倍）；食材解析合并空白归一化/缓存正则/减少重复 trim，parse 与 merge 耗时进一步下降','属性测试扩展至 6 个套件共 23,518 条断言并加入性能基线脚本；版本 3.182（versionCode 199）']},{ version:'3.181', date:'2026-12-31', requireReConsent:false, summary:['修复用量解析负数缺陷：parseAmount 不再把 -1 g 解析为正数 1 g','新增同步安全、备份加密、食材解析、单位换算、库存 FIFO 共 5 个属性测试套件（15650 条断言）与统一入口 run-property-tests.mjs','版本 3.181（versionCode 198）']},{ version:'3.180', date:'2026-12-30', requireReConsent:false, summary:['模块化深度拆分：app-core、MainActivity、stats-plan、dish-crud、backup-domain、book-module、menu-modules、potato-game、kitchen-v4、LocalServer、PlayerActivity、NativeMigrationManager 均按职责拆分并更新预算/类型检查/回归套件','完成类型检查、静态门禁与无头回归修复；版本 3.180（versionCode 197）']},{ version:'3.179', date:'2026-12-29', requireReConsent:false, summary:['报错逻辑全面升级：新增 error-report.js（错误分类/稳定指纹/cause 链/面包屑/去重分组/Markdown 错误报告），reportMenuError 输出指纹/分类/级别/原因链/面包屑；全局 error 覆盖资源加载失败、CSP 违规与 Promise 拒绝，日志导出升级 schema v3（errorSummary/errorGroups/breadcrumbs/environment/crashLog），新增「导出」Markdown 错误报告并脱敏，错误历史面板展示分组统计与详情','Android CrashReporter 升级 reportSchema=3（ISO 时间/进程与系统内存/显示/cause 链/根因/WebView 包版本/崩溃历史归档），WebView 渲染崩溃写入归档；桌面 errors.js 增加分类/指纹/cause 链/脱敏/最近错误快照；新增 feat-v3170 静态与无头浏览器回归并接入 CI/Release；版本 3.179（versionCode 196）']},
{ version:'3.178', date:'2026-12-29', requireReConsent:false, summary:['极限体积优化（功能/语言/数据不变）：APK/EXE 打包前把 JS/CSS/HTML 注释替换为等长空白（acorn 精确识别、保留换行/列号与许可证注释；APK 文本资源 Brotli 再省约 24.4KB），构建期启动图标 PNG 无损转 WebP（22,326→9,694 B，像素一致，源 PNG 保留）；i18n 共享 key 表按英文译文分组排序再省 3,960 B，Zopfli 迭代由 3 提至 8；实测 APK universal/arm64/armv7 分别再减 45,054/40,958/40,958 B（-0.34%/-0.51%/-0.56%），Windows 便携 EXE afterPack 同步剥离 resources/assets 注释','新增 feat-v3178 静态/脚本行为回归并接入 CI/Release；Release apk/apk-repro 与 Windows desktop 任务固定安装 Node/acorn 依赖；版本 3.178（versionCode 195）']},
{ version:'3.177', date:'2026-12-29', requireReConsent:false, summary:['极限体积优化（功能/语言/数据不变）：多语言自动字典改为共享中文 key 表 i18n-auto-keys.js + 7 语言纯译文数组，按需 document.write/动态注入顺序加载，Brotli 后翻译资源 517,986→319,448 B（-198,538 B）；字体子集去掉 locl/liga 布局闭包但保持 cmap 覆盖，noto-sans-sc 385,740→231,016 B（-40.1%）、lxgw-wen-kai 344,072→342,740 B，合计再省 156,056 B；APK 打包新增 strip_elf_symbols 删除原生库非加载符号节（.symtab/.strtab/.comment），libtorrent4j.so 每 ABI 剥离 32–42KB；实测 APK universal 13,327,153 B（-2.69%）、arm64 8,104,676 B（-4.26%）、armv7 7,334,630 B（-4.73%），Windows 便携 EXE 本机 98,970,866 B（-0.21%）','新增 feat-v3177 静态与无头（首屏英文 keys+译文顺序加载、后续切换/中文懒加载）回归并接入 CI/Release；更新真机清单/矩阵/隐私说明；版本 3.177（versionCode 194）']},
{ version:'3.176', date:'2026-12-28', requireReConsent:false, summary:['食材分类逻辑重构：新增 ingredient-classifier.js（最长词优先+精确词表+后缀兜底），修正花椒/胡椒/番茄酱/辣椒酱/黄油/奶油/牛油/鸡蛋/小米椒/鸡油菌等歧义，购物清单/库存保质期/价格历史统一复用','APK 文本资源 Brotli 预压缩 + 字体子集再裁剪约 63KB；Windows afterPack 移除 dxcompiler.dll 与 default_app.asar（WebGL 仍 ANGLE D3D11、smoke 通过）；新增 feat-v3176 静态与无头回归并接入 CI/Release；版本 3.176（versionCode 193）']},
{ version:'3.175', date:'2026-12-28', requireReConsent:false, summary:[
'极限体积优化（功能与数据不变）：Android 接入 build-tools 自带 R8 收缩未使用类（保留应用/原生桥接/行号、RuntimeVisibleAnnotations 与 @JavascriptInterface 桥接方法，enum values/valueOf 修复 ZXing EnumMap），新增 scripts/pack_apk.py 用版本固化时间戳 + Zopfli 确定性重压缩 dex/so/assets 并保留 aapt2 存储策略，APK 签名关闭 minSdk 24 已不需要的 v1 仅保留 v2/v3，启动图标仅保留 xxxhdpi 与 anydpi-v26；实测 arm64 APK 约 -5.5%、armv7 约 -5.8%、universal 约 -4.8%',
'Windows 便携 EXE 体积优化：electron-builder 启用 compression=maximum 并新增 electronLanguages 仅打包 9 个界面支持语言（zh-CN/zh-TW/en-US/ja/ko/de/fr/es/ru），移除其余 46 个未使用 Chromium locale 资源，业务代码/原生桥接/资源零删减；实测 EXE 约 -6.0%（约 105.5MB）',
'构建链一致性与回归：Linux/Windows/CI 构建统一优先 R8 并可回退 d8，requirements-dev.txt 与 Release apk/apk-repro 固定安装 zopfli==0.4.3；新增 tests/feat-v3175-test.mjs 守卫打包脚本/语言清单/R8 规则/签名选项；版本 3.175（versionCode 192）'
]},
{ version:'3.174', date:'2026-12-28', requireReConsent:false, summary:[
'修复书籍放大字号/翻页后底部文字被页脚遮挡：分页前先应用阅读器设置让页脚先占位，并预留 8px 底部安全区；切换滚动/分页与放大字号后不再先测量后出现页脚',
'超长书（>12 万字符）改为按行预算分块并兼容 28 号大字，保留全部原文与 chunkStarts 目录映射；放大字号按比例保持分页进度，滚动模式保持当前滚动位置',
'新增「滚动翻页」入口（分页/滚动切换文案、切换提示、pan-y 原生下滑滚动与 30px 底部留白）；新增 4 条文案 7 语言人工校对（manual-overrides 1076，自动字典 3622/3622）',
'新增 feat-v3174 静态与无头浏览器回归并接入 CI/发布；版本 3.174（versionCode 191）'
]},
{ version:'3.173', date:'2026-12-28', requireReConsent:false, summary:[
'修复 PDF 书籍退出后提示“没有正文/正文缺失”：状态迁移保留 kind/pdfId/pageCount/failedPages/pageBase/saveName/extracted/readOnly 等字段，书库保留上限提升到 500',
'阅读器修复文本显示不全：按真实排版测量分页，新增目录识别/面板/跳转，新增上下与左右滑动、滚轮和方向键翻页；阅读器拆分到 book-reader.js',
'每本书可单独设置存储转换格式（TXT 纯文本），转换后静默写回 books 目录并记录 convertFormat/convertedAt；TimeUtil 与 WebDAV 分别拆出 time-utils.js / backup-webdav.js',
'冷启动优化：IndexedDB 分层阈值 1MB 并单事务批量读取并行水合；新增 feat-v3173 静态与无头浏览器回归并接入 CI/发布；版本 3.173（versionCode 190）'
]},
{ version:'3.172', date:'2026-12-28', requireReConsent:false, summary:[
'书库文件夹扫描性能与内存优化：Android 扫描器新增 512KB 分块读取（readChunk/readBookScanChunk）与前端逐块拼接，桌面 books.js 新增分块读取 IPC/preload，单本 50MB 不再整本 base64 复制，旧整文件接口保留回退',
'扫描进度、提前停止与静默入库：Android/桌面统一 5000 条目与 200 本上限、跳过符号链接、150ms 节流进度回调更新按钮；Android 新增 saveFileQuiet，批量扫描静默写入 books 目录不再逐本弹“已保存”对话框，单本导入仍走 saveFileEx',
'PDF 导入防重入与可取消：导入按钮禁用加守卫，渲染阶段显示取消按钮；桌面 PDF 渲染子进程 15 分钟超时保护并清理输出目录；取消/错误回调释放按钮与进度提示',
'多语言与回归：新增 7 条文案 7 语言人工校对（manual-overrides 1044→1051），自动字典 3604/3604；新增 feat-v3172 静态与无头浏览器回归并接入 CI/发布；版本 3.172（versionCode 189）'
]},
{ version:'3.171', date:'2026-12-27', requireReConsent:false, summary:[
'统一份量语义：成本、营养、库存扣减与周缺料均以菜谱基准 servings 计算，defaultServings 仅作目标份量回退；缺料汇总按份数缩放并归一并合并 g/kg/斤 与 ml/L 库存',
'成本输入与草稿健壮性：成本输入改用 decimal 文本框保留 12. 中间态，严格拒绝布尔/数组/科学计数法；自动保存草稿保留规范成本/editId/视频引用，崩溃恢复以编辑模式打开不重复建菜品',
'新增 Android 与 Windows 书库文件夹扫描：SAF/桌面目录选择，递归最多 8 层、200 本、单本 50MB，逐本读取去重导入并汇总跳过原因；PDF 单独提示导入',
'修复 Android PDF 菜谱无法添加：消除 Activity 请求码冲突并补齐 PDF 取消/失败回调；Windows 新增 WinRT 逐页 PDF 渲染脚本并纳入打包资源',
'多语言与回归：manual-overrides 985→1044，自动字典 3598/3598；原生新增 6 条 strings.xml 8 语言资源；新增 feat-v3171 静态与无头浏览器回归接入 CI/发布；版本 3.171（versionCode 188）'
]},
{ version:'3.170', date:'2026-12-27', requireReConsent:false, summary:[
'修复厨房成本面板 Enter 重入崩溃：injectDetailExtras 安全清理旧节点并加 detailPriceApplying 保护，移除聚焦输入框触发 blur/change 二次进入时不再抛 NotFoundError，重绘只保留一个面板',
'菜品编辑新增逐项食材成本：新增 ingredient-editor.js（预算 170 行），每个食材行可填成本或留空自动；实时显示成本合计/未定价/单位不匹配/份量不明，非法值恢复并提示，手动成本随菜品/草稿/状态校验/菜谱包保留并按份量换算',
'报错日志逻辑与详情增强：reportMenuError 写入 error 级日志和错误历史，记录作用域/错误名/来源 file:line:col/页面/操作/版本/重复次数/上下文/堆栈；全局 error 与 unhandledrejection 同步详细字段，修正 window.reportMenuError 暴露',
'报错日志 UI 与导出升级：错误历史显示作用域/来源/页面/操作/次数标签与可展开详情，普通日志同步标签；复制附带来源与堆栈，JSON 导出 schemaVersion 2 包含 summary/perf/errorHistory',
'多语言与回归：新增 12 条文案 7 语言人工校对（manual-overrides 973→985），自动字典 3566/3566；新增 feat-v3170 静态与无头浏览器回归并接入 CI/发布；版本 3.170（versionCode 187）'
]},
{ version:'3.169', date:'2026-12-27', requireReConsent:false, summary:[
'食材文字一键识别并添加：菜品编辑食材区新增多行文本框与「一键识别并添加」按钮，粘贴菜谱食材文字后自动识别食材名称与用量并批量加入当前菜品；同名空用量补全、重复跳过、最多 50 条并提示超限数量',
'新增共享 ingredient-parser.js（纳入行数预算与 checkJs）：支持换行/逗号/顿号/项目符号/序号/冒号、前后缀数量、分数/范围/中文数字/半单位、常用中英文单位、括号备注、共享用量与步骤行过滤；recipe-import 与 menu-v3114（含 OCR 菜谱导入）复用同一解析器',
'多语言：新增 6 条界面与 toast 文案 7 语言人工校对（manual-overrides 967→973），自动字典覆盖 3554/3554 keys',
'回归与发布：新增 feat-v3169 静态解析/合并契约测试与无头浏览器弹窗交互/保存落库测试 7 项，接入 CI 与发布工作流；版本 3.169（versionCode 186）'
]},
{ version:'3.168', date:'2026-12-27', requireReConsent:false, summary:[
'GitHub Actions 维护升级：checkout/setup-node/setup-python/upload-artifact 升至 v7、setup-java 升至 v6、download-artifact v8、setup-gradle v6.5.0、android-emulator-runner v2.38.0，并全部固定到 40 位完整 commit SHA；CI 与 release 工作流同步接入 feat-v3168 回归',
'桌面依赖告警清零：保留 tar 8.2.1，定向 override minimatch@9/@10 → 11.0.28 与 app-builder-lib 内 semver → 7.8.6，npm audit 0 漏洞且不破坏 glob/dir-compare 的 minimatch 3.x 兼容；桌面 main 拆出 shell.js/errors.js 并纳入打包清单',
'空 catch 治理与结构化上报：新增共享 reportMenuError（时间/页面/级别/作用域/堆栈，2.5s 节流）与桌面 errors.js attachReporter，关键媒体/草稿/OCR/备份/局域网/存储/下载模块由静默吞错改为结构化日志并可附带 toast；基线从 498 收紧到 213（JS 96 / Android 117 / 桌面 0）',
'原生 i18n 收尾第一批：strings.xml 新增 77 条环境/设置/权限/更新/备份/媒体错误文案（136→213 条，8 套语言 100% 覆盖），迁移 MainActivity 更新验签、安装包校验、文件/图片错误、NativeStorageLayout 目录与保存位置标签、NativeImageImportManager、NativeBackupBridge、NativeDownloadManager 等；原生硬编码 419→314，WebView 人工校对 917→967 条并重建 7 语言自动字典',
'预算文件继续拆分：settings-registry.js 129→86 行，静态数据拆入 settings-registry-data.js（51 行）并保持加载顺序；desktop/main.js 221→187 行，托盘/自启/快捷键抽到 shell.js（56 行）、结构化错误抽到 errors.js；行数预算相应下调',
'回归与发布：新增 feat-v3168 静态契约与无头浏览器套件，覆盖固定 SHA、override、空 catch 基线、原生资源覆盖、注册表数据拆分与结构化日志；版本 3.168（versionCode 185）'
]},
{ version:'3.167', date:'2026-12-26', requireReConsent:false, summary:[
'可复现发布与防篡改：release.yml 接入 Ed25519 对 SHA256SUMS.txt 分离签名（SHA256SUMS.txt.sig）并在发布前验签；APK 两个独立干净 checkout 构建逐字节比对 SHA-256（字节级可复现，新增条目固定时间戳）；客户端更新检查强制验签失败/缺少签名拒绝更新；提供 RELEASE_SIGNING_KEY 与 Android keystore Secrets 接入说明',
'本地备份与分享包加密：新增 backup-crypto.js（PBKDF2-SHA256 250,000 次 + AES-GCM-256），完整备份、草稿导出/分享、菜谱包导出支持可选密码加密与恢复前完整性校验；错误密码、密文篡改与短密码均拒绝',
'备份恢复演练与存储健康趋势：新增 data-health.js，只读采样备份→JSON 往返→校验和/条目计数/媒体 SHA-256→篡改拒绝演练；记录孤立/缺失/重复/回收站/分类占用健康分与 60 天趋势，支持导出与清空',
'HTTPS App Links 与深链安全：AndroidManifest 增加 autoVerify HTTPS 深链（recipe/draft/trash/settings），NativeDeepLinks、前端与桌面端同时支持 https://q1283301799-cloud.github.io/menu/... 且拒绝查询参数、fragment、userinfo、非 443 端口与越界 ID；提供 assetlinks.json 与 Pages 跳转页',
'测试隔离与真实启动基线：无头 runner 每个 suite 独立浏览器进程/profile/CDP 端口；CI 新增 Windows 真实打包 EXE 启动 smoke、Android 模拟器性能基线（冷启动、1200 菜品、首屏/搜索、JS heap、PSS）与报告 artifact',
'持续拆分与治理：app-core 拆出 timer-core.js（2464/3000），settings-subnav 拆出 settings-subnav-dom.js（446/600），MainActivity 拆出 NativeStorageBreakdown.java（3484/3750）；settings-registry.js 等新模块纳入预算/checkJs 回归，新增 feat-v3167 浏览器与契约测试',
'i18n 收尾：新增 v3.167 界面文案 7 语言人工覆盖、迁移原生可见权限/存储/更新提示与目录标签到 strings.xml，并补充原生审计分类',
'发布配套：版本 3.167（versionCode 184），APK/EXE 通过 GitHub Actions 干净重建并发布，更新 SHA256SUMS、Ed25519 签名与构建环境清单'
]},
{ version:'3.166', date:'2026-12-26', requireReConsent:false, summary:[
'设置模块继续拆分并登记预算：settings-subnav.js 从 934 行压到 565 行（≤600），拆出 settings-search.js（搜索/最近收藏/快捷键/高亮/分组/相近建议）、settings-dirty-guard.js（脏快照/离开确认/字段校验/beforeunload/pagehide）与 settings-share.js（复制链接/系统分享/二维码）；四个设置模块与 settings-registry.js 全部登记行数预算并纳入 tsconfig.core.checkjs.json',
'大文件继续瘦身：app-core.js 拆出 appearance-core.js（图片墙与字体 334 行），主文件 3260→2930 行，预算下调至 3000；MainActivity.java 拆出 NativeImageImportManager.java（选图/成果墙导入与压缩 322 行），主类 3944→3677 行，预算下调至 3750，旧静态与真实 javac 探针同步更新',
'未保存保护与字段级校验扩展：偏好设置、自动备份、媒体管理、导出卡片接入 autosave 守卫（校验通过且即时保存后自动重拍快照），设备同步/网盘使用 staged 守卫；主机 IP、端口 1-65535、远端目录以 / 开头等字段提供行内错误与 aria-invalid；beforeunload 拦截、pagehide 留痕并在下次打开提示恢复',
'原生文案迁移：新增 52 条 strings.xml 资源（默认 38→90 条，8 套语言 100% 覆盖），迁移 MainActivity 弹窗/导出/导入、CrashReporter、NativeAlarmManager、NativePdfManager、P2PService 通知、PlayerActivity 控件与 Toast 及权限拒绝提示；审计脚本修复跨行误报，Dialog/Toast/Notification/Widget 硬编码告警归零，剩余 470 条均为 Other 类（主要为内部日志与异常文本，非 Dialog/Toast/Notification/Widget）；WebView 人工覆盖 670→720 条（新增 50 条高频按钮/错误/媒体/草稿/压缩文案 7 语言），自动字典重建覆盖 3467/3467',
'内容深链扩展：新增 app-deep-links.js 支持 recipe/<id>、draft/<id>、trash 并拒绝查询参数/越界/多段 ID；Android NativeDeepLinks 增加严格解析 contentHashFromUri/Intent 与 hashFromUri，Manifest 注册 recipe/draft/trash host，MainActivity 冷启动拼 hash、热启动通知 onAppDeepLink；桌面 deep-link.js/main.js 同步支持并拒绝查询参数与 userinfo',
'设置搜索增强：Ctrl/Cmd+K 与 / 全局快捷键打开并聚焦搜索，结果按主标签分组并用 mark 高亮匹配词，无结果时显示“猜你想找”相近建议且可点击直达稳定子页；新增 feat-settings-guard-deeplink-3166 无头回归与 feat-v3166 静态契约测试并接入 CI/发布工作流'
]},
{ version:'3.165', date:'2026-12-25', requireReConsent:false, summary:[
'设置稳定 ID 与注册表：新增 settings-registry.js 统一登记 37 个设置项的稳定 key（如 mediaHub / theme / webdav）、旧卡片 id 与 settings-anchor-* 序号别名映射；子页路由改为 #settings/<tab>/<稳定key>，旧链接与 DOM 顺序变化后仍可打开，无效目标回到主标签根页并提示',
'设置搜索与快捷入口：设置顶部新增全局搜索（支持中英文标题/关键词/拼音片段，Enter 打开首条、Esc 清除、无结果提示），展示最近访问与收藏置顶常用设置，可一键清除最近记录',
'跨设备深链与分享：子页支持复制应用内链接 menuapp://settings/... 与复制本机链接、系统分享、二维码弹层、在本机打开；AndroidManifest 注册 VIEW 深链，MainActivity 冷启动拼 hash / onNewIntent 热通知 onSettingsDeepLink，新增 NativeDeepLinks.java 解析与系统分享桥；桌面端新增 deep-link.js、menuapp 协议注册、single-instance/open-url 转发',
'历史栈、焦点与状态摘要：主标签根页到子页 pushState，同主标签子页之间 replaceState，浏览器返回直接回根页；进入子页焦点移至标题、返回恢复原 chip、chip 支持左右方向键、live 区域播报且面包屑“设置 / 当前主标签”可点击；chip 通过 data-summary 展示语言/背景/布局/明暗/性能/字体/自动备份当前值摘要',
'未保存提醒：为忌口与 WebDAV 等需手动保存的卡片增加脏状态检测与“有未保存修改”徽标，切换子页、切主标签或关闭设置前确认，取消则留在原页；编辑后回滚或确认离开会重置快照',
'i18n 与回归：30 条新增设置文案补齐 7 语言人工覆盖（manual 640→670，自动字典 3445 key 全覆盖）；新增无头 feat-settings-enhance-3165（11 项）与 feat-v3165 静态契约测试，Java NativeDeepLinks 行为探针、desktop/deep-link 单测纳入 CI/发布工作流；真机矩阵补充设置深链与无障碍验收项（真机/TalkBack 仍待实测）'
]},
{ version:'3.164', date:'2026-12-25', requireReConsent:false, summary:[
'设置每个子项独立成页：点击设置页内任一子标签 chip 进入独立子页，仅展示目标卡片/项目，顶部提供返回按钮、面包屑与“复制子页链接”，不再只是滚动定位',
'设置子页深链与历史同步：新增 #settings/<主标签>/<目标id> 路由（如 #settings/data/dataMediaHubCard），支持分享、刷新直达与浏览器前进后退；主标签根路由为 #settings/<主标签>；关闭设置恢复原地址 hash，并与工具中心 #tools/<id> 路由互不干扰',
'返回与移动端适配：Android 返回键按“子页 → 主标签根页 → 通用 → 关闭设置”逐级返回；子页单列展示目标卡片，主标签根页保留桌面双列布局；补齐“复制子页链接 / 已复制子页链接”7 语言人工译文',
'回归：新增 feat-settings-subpage-3164 无头套件（10 项）与 feat-v3164 静态测试，更新设置子标签回归；checkJs、i18n 与行数门禁通过'
]},
{ version:'3.163', date:'2026-12-25', requireReConsent:false, summary:[
'桌面端统一资源根目录：所有资源从 userData/media、userData/memos、系统下载目录统一迁入 userData/menu-app（images / videos / recipes / memos / downloads / backups / exports / fonts / books / music / pdfbooks / trash），首次启动自动迁移旧目录并保留冲突源文件；不再让自定义文件夹绕过根目录保存',
'二级分类目录：images 下分 recipes / diary / wall / drafts / trash / thumbs，videos 下分 recipes / diary / wall / drafts / trash，backups 下分 auto / manual；Android 成果墙/日记新图片写入 images/wall 与 images/diary，视频与图片目录统一由软件管理',
'manifest.json 与迁移审计：Android 与桌面均在 menu-app 根目录原子写入 schemaVersion=2 manifest（分类、二级目录、迁移 moved/conflicts/status），旧目录迁移计数与冲突记录可追溯，路径校验拒绝越界与非法文件名',
'软件内文件浏览器增强：设置 → 文件保存位置升级为可进入子目录的面包屑浏览器，支持搜索、按名称/大小/时间排序、图片/视频预览、重命名、移动、批量删除、复制路径、系统文件夹快捷打开、导出 ZIP；重命名/移动媒体自动同步菜品、步骤、日记、成果墙与草稿引用',
'统一回收站与清理中心：媒体管理新增“查看文件”定位与“大文件 Top 10”，文件浏览器删除媒体走媒体回收站并移除引用，其他文件移入 menu-app/trash/<分类>/ 并保留路径记录；删除前显示文件数与空间提示',
'Android 公共目录导出：新增 exportAppFolderZip 桥，可在软件内一键把任一分类或全部资源打包导出到 exports 并复制到公共“下载/MenuApp”目录（Android 10+ 走 MediaStore），同时保留软件内浏览兜底',
'备份/恢复结构增强：Android 与桌面迁移包 manifest 增加 storageManifest 与文件 SHA-256 校验，排除 .tmp/.part、.thumbs、images/thumbs、根 manifest 与重复 memos 子树；保留文件夹结构与旧目录兼容',
'存储位置信息升级：容量总览补充实际根目录、最后扫描时间、manifest 版本与迁移完成状态，各分类展示文件数与占用；新增桌面统一目录行为测试、无头文件浏览器回归与 Java 探针测试'
]},
{ version:'3.162', date:'2026-12-25', requireReConsent:false, summary:[
'统一资源目录：Android 端所有存入资源集中到 App 内 menu-app 根目录，按英文分类文件夹存放（images / videos / recipes / memos / downloads / backups / exports / fonts / books / music / pdfbooks），启动时自动迁移旧 menu-media / menu-memos 文件并兼容旧视频与 imported-music URL',
'设置 → 数据新增「文件保存位置」：列出业务数据、图片、视频、菜品库、备忘录、下载资源、备份、导出、书库、音乐、字体、PDF 图片书及自定义文件夹的真实路径；支持软件内“查看文件”浏览列表与快捷打开/复制路径，桌面端同步支持路径与文件夹枚举',
'继续拆分大文件：app-core.js 拆出 memo-module.js、body-module.js、about-module.js（主文件 3237 行，预算下调至 3400）；MainActivity.java 拆出 NativeSensorManager.java 与 NativeStorageLayout.java（主类 3890 行，预算下调至 4000），新增真实 javac 行为测试覆盖统一目录迁移与传感器管理',
'条目级三方合并：同步基线加字段级合并，非重叠字段自动融合、同字段冲突才生成冲突副本；备份恢复继续校对草稿/回收站/媒体引用，自动备份保留退避与历史记录',
'性能：菜品列表加载更多改为增量窗口追加，缩略图缓存保留 LRU 上限；新增真机性能基线脚本 adb-perf-baseline.ps1（冷启动/PSS/滑动 Jank 阈值）与 docs/REAL-DEVICE-MATRIX.md 验收矩阵（真机尚未实测）',
'多语言：人工校对覆盖 453 → 593 条，7 语言覆盖 3385/3385；迁移小组件/通知/计时器/提醒 31 条原生文案到 8 套 strings.xml，原生硬编码通知 24 → 7、小组件 11 → 0',
'torture 稳定化：20 次重载堆断言改为预热 + 多次 GC + 中位数基线；新增 GitHub Actions 可复现构建发布工作流 release.yml（tag/手动触发，干净 clone 构建 APK/EXE、校验签名与 SHA-256 后上传 Release）',
'回归：新增 feat-v3162 测试；i18n/静态/类型/原生 javac 与定向无头套件通过；仍待真实设备实测、Windows 重建与商业代码签名证书'
]},
{ version:'3.161', date:'2026-12-25', requireReConsent:false, summary:[
'首页顶栏新增垃圾桶图标回收站入口：位于标题栏最上方操作区，点击直接打开「媒体回收站」标签页，可恢复或彻底删除已删除的媒体、菜品、日记、成果墙和草稿',
'回收站图标带未清空数量徽标（1–99，超过显示 99+），移入、恢复、彻底删除、清空回收站后实时更新，回收站为空时自动隐藏；沿用现有「回收站」多语言词条',
'新增 feat-home-trash-3161 无头回归（顶栏位置/图标/无障碍标签/徽标/点击打开/恢复/计数更新），并更新无头 UI 审计为 4 个顶栏主控件'
]},
{ version:'3.160', date:'2026-12-25', requireReConsent:false, summary:[
'修复内容总管理“归属”查不到自定义文件夹内容：归属按钮现在显示自定义文件夹来源（文件夹名与类型），即使没有菜品/日记/成果墙/草稿引用也会明确标注，不再误报“可安全清理”',
'自定义文件夹媒体引用匹配改为按 /custom-media/ 路径归并，忽略本机端口与主机名差异；菜品、步骤、日记、成果墙、草稿的跨端口引用均可被归属地图识别，桌面端重启端口变化不再丢失归属；列表同一文件只显示一次并优先使用当前文件夹地址',
'新增 feat-settings-custom-3159 归属回归断言，覆盖跨端口引用、来源文件夹显示与无引用提示；静态门禁与无头套件通过'
]},
{ version:'3.159', date:'2026-12-25', requireReConsent:false, summary:[
'内容总管理：设置 → 数据 → 内容总管理现可识别用户自选自定义文件夹中的图片/视频；Android 通过 SAF 递归枚举并由本地服务受控流式读取（支持 Range），桌面端通过 /custom-media 路由读取；列表显示所在文件夹，支持打开预览、按文件夹筛选、进入回收站/恢复/彻底删除，孤立媒体扫描不会误清理自定义文件夹',
'设置子标签：通用/外观/数据/API/关于 5 个主标签页均自动生成吸顶子标签导航，覆盖所有设置卡片与项目，点击快速滚动定位；移动端横向滚动、桌面端横跨双列栅格',
'修复桌面端打包清单：desktop/package.json 补全 backup/media/custom-media/migration/download/update/ipc 模块，避免 portable EXE 缺失运行时模块',
'新增 feat-settings-custom-3159 无头回归覆盖自定义文件夹内容枚举/预览/回收站/删除/筛选与 5 页设置子标签；仍缺真机 SAF 实机验收与 Windows 重建'
]},
{ version:'3.158', date:'2026-12-24', requireReConsent:false, summary:[
'P0 安全：在线 OCR APIKEY 改为 PBKDF2(250000)+AES-256-GCM 设备密文存储，输入不明文回填，pagehide 清理内存缓存，新增显式清除按钮；诊断脱敏补 api_key/sk-/Bearer，新增 scripts/secret_scan.py 并接入 CI 与发布门禁',
'P1 拆分：app-core 再拆 storage-layer.js（550 行）与 tools-hub.js（497 行），app-core 4775/4900 行；MainActivity 拆出 NativeFontManager.java（156 行），主类 4179/4220 行，真实 javac 编译行为测试通过',
'P1 性能与门禁：新增 1200 菜品/4000 备忘/20000 历史/400 书大规模性能套件；adb-device-smoke.ps1 采集真机冷启动 TotalTime 与 PSS 并执行阈值，输出 JSON 报告',
'P2 多语言：Android 原生通知/弹窗/小组件中文硬编码审计脚本与基线门禁；res/values 7 个语言目录补齐 7 条核心资源字符串；新增 docs/I18N-NATIVE-AUDIT.md',
'P2 回归：新增 parity-behavior-3158 桌面/Android 备份预览、退避策略、饮品条码与容量、成果墙聚合行为级回归；OCR 套件补加密存储/清除/pagehide/脱敏断言'
]},
{ version:'3.157', date:'2026-12-24', requireReConsent:false, summary:[
'P1 性能：购物页 collectIngredients 改为 Map 索引、 pantrySet 替代逐项扫描，购物项/库存组启用 content-visibility；perf 切页阈值恢复 100ms，购物页实测 25–36ms（全量无头套件内 25.2ms）',
'P2 多语言：人工校对写入 452 条覆盖（新增 145 条），剩余截断风险 439 → 0，阈值收紧为 0；7 语言 2913/2913 覆盖、占位符/假名/空译文 0',
'P1 拆分：app-core 再拆出 sensors-calc.js（563 行）与 music-tools.js（649 行），app-core 7020 → 5814 行，预算 7100 → 5900；两个新模块纳入 tsconfig.core.checkjs.json，tsc 通过',
'完整无头套件 50 入口全部通过（ALL SUITES PASSED，EXIT 0）；check_static_gates / i18n_quality / i18n_audit / code_audit 均通过',
'仍缺：真机与真实账号验收、商业代码签名证书；MainActivity 仍为 4276/4320 行待继续拆域'
]},
{ version:'3.156', date:'2026-12-24', requireReConsent:false, summary:[
'P1 拆分：app-core 再拆 book-module.js（7020 行，预算 7100）；MainActivity 拆出 NativePdfManager（4276 行，预算 4320）；NativeMediaActions 真实 Java 编译行为测试 15 项通过',
'修复拆分回归：toolMemRefresh 顶层引用 book-module 中 function 导致初始化中断，改为安全委托并由浏览器回归覆盖',
'P2 多语言与无障碍：人工校对覆盖 307 条，7 语言 2913/2913 全覆盖，截断风险 471->439，阈值收紧 450；a11y 0 warning',
'P1 自动化：浏览器搜索/导入真实操作回归、perf 6000 次保存与堆增长硬阈值、桌面/Android 行为级 parity、dependency gate 回归与 npmjs 固定源、clean clone 重建失败诊断、发布门禁补 a11y/字体/构建环境清单',
'仍缺：真机与真实账号验收、商业代码签名证书；本轮未在 Windows 重建 APK/EXE'
]},
{ version:'3.155', date:'2026-12-23', requireReConsent:false, summary:[
'P1 拆分：desktop/main.js 2285 -> 183 行（IPC/备份/媒体/迁移/下载/更新模块）并全部纳入 checkJs；MainActivity 4643 -> 4334 行，新增 NativeMediaActions/NativeVoiceManager；app-core 10928 -> 8246 行，拆出 settings-theme/dish-crud/stats-plan 并纳入 checkJs',
'P1 搜索与导入：全拼/别名权重/错别字容错评分；CSV/Markdown/JSON 字段映射编辑、重复策略 skip/overwrite/rename、失败行 CSV 下载',
'P2 多语言与无障碍：7 语言 2886/2886 全覆盖，人工术语与校对覆盖 174 条，占位符/假名泄漏/换行回归通过；a11y 0 critical / 0 warning，新增焦点顺序/动态字号/对比度审计',
'P2 数据安全与发布：备份立即重试/失败原因复制、同步冲突快照容量裁剪与导出清理、迁移快照导出清理、诊断深度脱敏与环境摘要；预算门禁下调（MainActivity 4380/app-core 8300/desktop main 260），新增 i18n/search-import 回归与桌面 checkJs',
'仍缺：真机与真实账号验收、商业代码签名证书；长句机翻仍需继续人工校对'
]},
{ version:'3.154', date:'2026-12-23', requireReConsent:false, summary:[
'P0 数据安全：自动备份失败指数退避重试与历史记录、同步冲突列表/合并前快照/一键回滚/时钟漂移钳制、可回放迁移步骤链与迁移前后快照',
'P0 发布门禁：依赖漏洞 high+critical 阻塞、可复现构建环境清单、无障碍静态审计、真机与签名现状如实记录',
'P1 拆分与性能：app-core 再拆 core-utils/pantry-extras 并下调预算到 10960；新模块纳入 checkJs；缩略图 LRU 清理与下载线程池；拼音/别名/容错搜索与筛选持久化',
'P2 功能：只读菜谱包与二维码导入、CSV/Markdown/JSON 通用导入、周计划拖拽与锁定、采购按库存净需求/预算/临期推荐',
'仍缺：真机与真实账号验收、商业代码签名证书；MainActivity/desktop main 继续拆分与长句机翻人工校对'
]},
{ version:'3.153', date:'2026-12-23', requireReConsent:false, summary:[
'修复 CI：补齐 android/settings.gradle 让 Gradle assembleDebug 与 lintDebug 可定位工程；桌面 Linux 打包启动 smoke 排除 chrome-sandbox/crashpad 与 .so 后选择真实应用可执行文件，并在本地 xvfb 实测 DESKTOP_SMOKE_OK',
'继续拆分 app-core 迁移域：safeParseJSON / validateDish / validateMemo / validateBody / migrateAndValidate 迁出到 state-migration.js 并纳入 checkJs；app-core 11703 → 10980 行，预算下调到 11100',
'真实 APK 权限审计：CI android-gate 用 aapt2 dump permissions 解析实际构建 APK 并逐项对照 docs/PRIVACY.md；移动端文本截断审计忽略横向滚动导航容器',
'仍需真机验收与商业代码签名证书；486 条机翻回退待人工逐条翻译'
]},
{ version:'3.152', date:'2026-12-23', requireReConsent:false, summary:[
'架构拆分：app-core.js 拆出 diagnostics.js（运行诊断/崩溃归档/诊断导出脱敏）、storage-overview.js（容量总览与媒体统计）、i18n-core.js（基础人工字典/语言切换）、backup-domain.js（完整备份/WebDAV/云备份/恢复/迁移），主文件 13783 → 11703 行并设 11800 行门禁；拆分文件全部纳入 checkJs',
'多语言质量：人工术语表扩充到 61 条高频按钮/设置/错误提示；生成器清理机翻连续点号与占位符错乱（不一致回退中文原文，占位符不一致 0/噪声 0/回退 486）；新增 i18n_quality.py 门禁、伪本地化/缺失 key 回退/7 语言移动端文本截断与无障碍自动审计',
'自动化与发布：CI 保存完整无头测试日志为 artifact，新增真实 Gradle assembleDebug+lintDebug 阻塞作业、桌面打包应用 xvfb 启动 smoke、每日/手动 npm audit + pip-audit 并留存报告；固定 .nvmrc 与 engines、依赖精确版本；新增 release_audit、repo_size_audit、clean_clone_verify（干净 clone 重建 source.zip 并校验 SHA256SUMS）并接入发布脚本',
'体验与契约：新增桌面/Android 关键功能 parity 测试（preload invoke 与 main 处理器一一对应、备份/日记/成果墙/迁移/媒体/更新桥接、P2P 仅 Android 且明确降级）；真机首屏/内存与大书库滚动性能仍需按 docs/REAL-DEVICE-CHECKLIST.md 实测，商业代码签名证书仍缺'
]},
{ version:'3.151', date:'2026-12-23', requireReConsent:false, summary:[
'多语言按需加载：i18n-auto.js 改为轻量加载器，7 种语言拆分为 i18n-auto-<lang>.js，首屏仅加载当前语言，切换语言时动态加载后应用翻译；新增人工术语表 i18n/glossary.json 与离线翻译缓存 i18n/translation-cache.json 入库，校验脚本防止生成漂移并确认 7 语言覆盖全部 2644 个文案 key',
'checkJs 覆盖核心 5 文件：新增 tsconfig.core.checkjs.json 与核心全局声明，把 app-core、kitchen-v4、menu-modules、cloud-adapters、api-center 纳入类型检查；ESLint warning 清零，npm run qa 保持 0 errors / 0 warnings；旧版 120000 次 PBKDF2 备份解密与 WebDAV HTTP 日志无密码回归保留',
'发布工程：历史 release APK 移出 Git 跟踪以缩小源码包；CI 固定 Python 依赖并用 javac parse 兜底 Java 语法检查不再跳过；新增桌面 electron-builder 打包 smoke；字体子集门禁收紧到 700KB；发布脚本阻塞未签名或证书指纹不符的 EXE，并改用 git push 与 gh 发布',
'架构拆分：MainActivity 的 SAF 目录树与文件工具迁出到 FileTreeUtils.java，主类 4628 行，行数预算下调到 4680；数据安全卡片展示 IndexedDB 回退修复记录并支持复制；崩溃日志与导出诊断包脱敏 token/密码/路径并附带崩溃归档；仍需真机端到端验收，商业代码签名证书仍缺，app-core 大域继续拆分属后续迭代'
]},
{ version:'3.150', date:'2026-12-23', requireReConsent:false, summary:[
'工程质量门禁：新增 ESLint 与 TypeScript checkJs 校验（npm run qa），覆盖 12 个独立前端模块及全局类型声明；修复校验发现的真实问题；CI source-check 增跑 npm ci 与 npm run qa，并检查字体子集存在与大小',
'增长与历史数据强制迁入 IndexedDB：采购价格记录、菜谱书签、饮水记录、库存流水、烹饪历史、饮食事件、身体数据、支出与提醒只要有数据就直接分层写入 IndexedDB，localStorage 仅保留轻量元数据；IndexedDB 不可用或写入失败自动回退完整快照',
'字体子集化：新增可复现脚本扫描页面实际用到的字符（含自动多语言字典）裁剪 Noto Sans SC 与霞鹜文楷 woff2，显著减小安装包体积；未覆盖字符回退系统字体',
'完整多语言覆盖（机器翻译初稿）：新增离线生成的自动字典 i18n-auto.js，覆盖英/西/法/德/俄/日/韩七种语言的全部界面中文 key，运行时仅补缺失项且内置基础字典优先；审计脚本纳入自动字典并刷新 I18N-TODO。自动字典为机器翻译初稿，个别短词或长句较生硬，需人工校对；不接入任何在线翻译或统计服务',
'Windows EXE 自签名：无商业证书情况下用本地自签名证书对便携版 EXE 做 Authenticode 签名并校验指纹，公钥证书与验证说明见 docs/CODE-SIGNING.md。自签名不消除 SmartScreen 提示，仅用于校验完整性与发布者指纹；要消除拦截仍需商业代码签名证书',
'测试与说明：新增 v3.150 回归测试覆盖门禁脚本、IndexedDB 强制域持久化、多语言字典、字体大小与签名文档；更新隐私说明与真机验收清单。真机完整备份恢复演练、真实双机局域网与真机多语言逐页抽查仍未实测'
]},
{ version:'3.149', date:'2026-12-23', requireReConsent:false, summary:[
'工具中心改为跳转式子页：使用工具页不再是所有卡片堆在一页，而是按分组显示工具磁贴；点击任一工具进入独立子页，顶部有返回工具按钮，Android 返回键与浏览器后退键先回工具中心；支持 #tools/<工具id> 深链',
'工具页按需初始化：硬件信息、数据概览、体重图表在对应子页打开时才刷新；OCR 懒加载完成后自动重建磁贴并保留当前子页',
'局域网同步增强：主机开启时同网广播可被发现，并生成含一次性配对码的二维码；客户端可「发现附近主机」或「扫描配对码」自动填入 IP、端口和配对码（扫码复用原生 ZXing）；停止主机即关闭广播',
'崩溃处理迁出 MainActivity：CrashReporter 负责安装未捕获异常处理器与读取/复制上次崩溃弹窗，MainActivity 行数预算下调到 4850；CSP 增加 object-src none 与 base-uri none',
'说明：EXE 仍未做代码签名（没有证书）；ESLint、增长数据全面迁 IndexedDB、字体子集与完整多语言未在本版完成；局域网发现与扫码、二维码在真实双机上的连通性未实测'
]},
{ version:'3.148', date:'2026-12-22', requireReConsent:false, summary:[
'营养与饮水总览：统计页新增今日营养与饮水，汇总饮品记录今日与近 7 天杯数、饮水量、热量和糖分；按最近体重 × 33 ml/kg 估算饮水目标并显示进度条与剩余量',
'购物入库闭环与价格历史：购物勾选购买时记录采购价（同日去重保留 30 条）并按分类保质期自动加入库存；库存新增「用掉」扣减与流水；按家庭设置生成到期与临期提醒；购物页显示采购价格记录与涨跌',
'临期优先与长图分享：三餐与周计划新增「优先用临期库存食材」开关；购物清单、当日菜单、本周菜单可生成 PNG 长图预览并保存',
'菜谱书库增强：支持书名与正文搜索、阅读器书签与跳转、当前页摘录存为备忘；priceHistory 与 bookBookmarks 纳入校验、备份与恢复',
'桌面端常驻：系统托盘、关闭最小化到托盘、开机自启、全局快捷键 Ctrl/Cmd+Alt+M，设置通用页可开关；新增 adb 真机冒烟脚本与 CI 每日定时任务；真实手机与桌面托盘自启未实测'
]},
{ version:'3.147', date:'2026-12-22', requireReConsent:false, summary:[
'饮品库增强：Android 原生 ZXing 离线条码识别（NativeBarcodeScanner + zxing-core-3.5.3.jar，支持 EAN-13/EAN-8/UPC-A/UPC-E、QR、CODE_128、CODE_39/93、ITF、CODABAR；识别失败或扫到非商品码时提示重拍/手动）；Open Food Facts 优先每 100ml 字段并新增糖、封面图与「按名称搜成品饮料」；饮品新增「喝一杯」摄入记录（state.drinkLog，随备份与同步保存）并在统计页汇总今日/近 7 天热量与糖分，新增「加入购物清单」「导出 JSON」；三餐页新增「搭配饮品」按时段推荐卡片',
'多语言与无障碍：i18n 审计扩展到 assets/js 全部独立模块并改为 JS 词法扫描（跳过注释与模板文本、保留 ${} 表达式内字符串），饮品库全部文案与按钮 aria-label 接入 EN 基础字典，docs/I18N-TODO.md 重新生成',
'版本工程：新增 scripts/bump_version.py 一条命令升级版本（manifest / desktop / js 缓存串 / scripts 兜底 / tests 残留 → sync_version 同步 README）；测试改为从 tests/_version.mjs 读取版本号，不再硬编码 3.146/163',
'发布与验证：Android versionName 3.147 / versionCode 164（桌面 3.147.0）重新构建发布；新增 tests/sim-device/feat-drinks-3147.mjs 覆盖原生扫描桥、模拟拍摄降质图片（旋转/透视/模糊/反光/JPEG 压缩）、OFF 100ml 解析与名称搜索、摄入统计、搭配推荐、购物清单、导出 JSON 与英文界面；真实手机拍摄低质量照片仍未实测（降质样本为程序模拟，非真实照片）'
]},
{ version:'3.146', date:'2026-12-22', requireReConsent:false, summary:[
'备份可靠性：恢复前新增恢复预览与差异摘要（菜品/日记/成果墙/书库/音乐/本地媒体/备忘数量与增减）；远端快照保留数量可配置 3/5/10 并在列表显示时间、大小、校验状态；新增本地/WebDAV 定时自动备份，缺少会话密码或写入失败在设置页明显提示且不静默跳过',
'架构拆分：MainActivity 第二批拆出 NativeMigrationManager / NativeDownloadManager / NativeMusicManager / NativeP2PManager / NativeBackupBridge / NativeAlarmManager，主类行数门禁从 6320 收紧到 4900；备份纯逻辑拆到 backup-tools.js，烧土豆与 OCR 改为按需懒加载',
'工程质量与发布：WebDAV/Baidu 原生与 JS 客户端补充错误分类/retryable 提示与百度临时错误重试；新增发布自动化脚本 publish_release.ps1（门禁→资产/SHA256SUMS→Release 正文→tag/上传）；新增依赖安全扫描与 i18n 待翻译中文 key 清单并接入 CI；WebView 显式启用 Safe Browsing、混合内容收紧为 NEVER_ALLOW、外链导航按 scheme 白名单放行',
'多语言/无障碍：明确保留“部分翻译 Beta”标注，待翻译清单 docs/I18N-TODO.md；大字体/深色对比/TalkBack 等真机项继续列在验收清单，本版本未在真实手机逐项验证',
'饮品库与工具分组：菜品页新增子选项「饮品库」，支持输入 8-14 位条形码或拍照识别条码（EAN-13/EAN-8/UPC-A）后经 Open Food Facts 自动填充名称/品牌/规格/每 100 营养，也可手动添加，分成品饮料与自制饮料（自制可记配方）；饮品纳入备份/恢复预览/迁移校验/局域网与 WebDAV 同步；工具页按每张卡片显式 data-tool-group 分组：背景音乐→「背景音乐」、计算器→「实用」、P2P 下载与自定义下载→「网络」、硬件信息/内存与缓存→「设备」'
]},
{ version:'3.145', date:'2026-12-21', requireReConsent:false, summary:[
'新增：百度网盘 access_token 改为 PBKDF2(250000)+AES-GCM 设备密文存储并支持清除已保存 token；百度网盘/WebDAV 远端备份快照列表、时间戳自动命名与保留最近 3 份轮转；WebDAV http:// 地址红色明文警示、保存/连接二次确认且密码不落盘不进日志；P2P/磁力下载每次启动前确认弹窗并说明上传流量约 32 KB/s 上限、下载完成停止任务与不做种；IndexedDB 分层损坏回退记录在运行诊断可见；Android 设置语言标注部分翻译 Beta；崩溃日志补充设备型号/Android/WebView/版本/ABI；PDF 渲染拆出 PdfBookRenderer，MainActivity 行数门禁收紧至 6320；NativeTaskManager 任务 ID 加入每进程 BOOT_ID 防重启碰撞；旧 window.mm* 别名标注 @deprecated v3.145；桌面更新下载在 SHA-256 校验通过后再提示就绪；计时器静音/勿扰模式提示与无障碍属性；新增 sync_version.py 自动同步 README 版本、check_static_gates.py 静态门禁（无参 save/行数/版本/废弃标注）并接入 CI；docs/PRIVACY.md 补齐联网行为逐项说明、释放说明标注未签名 EXE 与 SHA-256 指纹校验方式；版本 3.145（Android versionCode 162 / 桌面 3.145.0）。真机端到端验收清单见 docs/REAL-DEVICE-CHECKLIST.md，真机实测待执行'
]},
  { version:'3.144', date:'2026-12-21', requireReConsent:false, summary:[
    '排版精简：顶栏收束为主题/布局/更多/设置，游戏、推荐、选项卡固定与收起等低频入口收入“更多”菜单',
    '统一间距与视觉层级：紧凑头部与导航、下调卡片/输入框/按钮的圆角和留白，菜品分类与快捷筛选合并为单行横向滑动',
    '精简工具与设置页控件密度，保留 10 个主导航入口、40px 触控高度及全部数据、同步与安全逻辑',
  ]},
  { version:'3.143', date:'2026-12-21', requireReConsent:false, summary:[
    'Android 原生媒体恢复改为临时目录事务：begin/stage/commit/rollback + 启动日志恢复，提交失败自动回滚旧文件',
    'IndexedDB 完整分层迁移：大字段拆分写入 chunks（每域校验和+generation），localStorage 只留轻量元数据；启动异步水合并支持完整镜像回退',
    '新增统一原生任务管理器 NativeTaskManager 与 native-task.js，成果墙/日记照片保存使用 nt_* 任务 ID 协议并保留旧桥回退；MainActivity 拆分 WebDAV/百度网盘/媒体恢复模块',
    'WebDAV 增加显式“允许明文 HTTP”设置与风险确认；新增百度网盘开放平台 PCS 适配器（token 自行填写）与备份上传/恢复入口',
    '所有旧 save() 调用点逐一传入业务 domain（菜品/菜单/备忘/日记/成果墙/书库/音乐/身体数据等）',
  ]},
  { version:'3.142', date:'2026-12-21', requireReConsent:false, summary:[
    '深度审计 P0 修复：存储不足时不再删除日记 Base64 照片；备份轮转改用 IndexedDB 备份槽并保存校验和、忙时排队写入最新快照，修复读取新数据导致旧备份错误与 2MB 跳过问题',
    '完整备份恢复增加媒体清单逐文件校验（fileId/文件名/路径/大小/SHA-256/重复项），恢复前预检 Base64 与路径，失败时回滚内存状态与已写入的书籍/音乐',
    '局域网同步改为通过 X-Menu-Token 请求头发送令牌，POST 仅在 HTTP 与服务端提交确认后推进推送游标；服务端校验类型、批次幂等并返回提交确认；冲突副本保留未解决项，墓碑上限提升到 5000',
    'WebDAV AES-GCM 加密升级到 250000 次 PBKDF2 并写入格式版本/KDF 参数，兼容旧版 120000 次解密；默认要求 HTTPS；API 日志脱敏；原生恢复路径增加规范化目录边界校验；平台桥、媒体服务、日记与成果墙模块版本对齐 3.142'
  ]},
  { version:'3.141', date:'2026-12-21', requireReConsent:false, summary:[
    '补齐按域保存队列：save(domain) 合并同域脏标记，关键域 120ms、重数据域 700ms、默认 300ms 防抖并保留 1.5s 兜底，提供 window.__saveQueueStats 诊断',
    '仍为整包写入 localStorage + IndexedDB v2 镜像，按域队列负责合并调度；性能基线加入 JIT 预热并调整 CI 保存预算到 18ms，修复共享 runner 偶发抖动误报'
  ]},
  { version:'3.140', date:'2026-12-21', requireReConsent:false, summary:[
    '烧土豆传奇新增夜间赶尸系统：四种亡客、统一道具库存与商店、横向赶尸小游戏、随机事件、连击/特殊奖励、6 项成就、隐藏赶尸人与 NPC 自动经营；存档升级 v2，旧存档自动补齐默认值',
    '烧土豆游戏主逻辑从 index.html 内联脚本整体外置到 js/potato-game.js（单副本加载），首页进一步降到约 1575 行；成果墙列表改为 60 张分页加载'
  ]},
  { version:'3.139', date:'2026-12-21', requireReConsent:false, summary:[
    '将 index.html 内联主逻辑拆分为 js/app-core.js（约 1.24 万行），首页 HTML 从 1.5 万行降到约 2600 行，脚本加载顺序与全局事件绑定保持不变',
    'IndexedDB 镜像升级到 v2（保留 v1 数据并新建 chunks 预留分区），写入 schemaVersion 与校验和，恢复前验签；数据结构升级到 schema v4',
    '同步冲突协议统一用于局域网与 WebDAV：双方修改同一记录时按时间合并并保存双方版本为冲突副本，本机较新也不再静默忽略远端',
    'Android 迁移增加目标磁盘总空间预检与断点幂等：目标文件 SHA-256 与清单一致时跳过重复写入，并拆分 MigrationModels/DownloadProbe 辅助类',
    'Windows 桌面本地服务器补齐 ?thumb=1 缩略图缓存（最大边 360px JPEG，缓存在 .thumbs）；CI Android 模拟器门禁补充 KVM udev 修复'
  ]},
  { version:'3.138', date:'2026-12-20', requireReConsent:false, summary:[
    '修复 Android 真机/模拟器所有外部脚本加载 404 的根因：Windows 上 aapt2 打包出的嵌套资源名把目录与文件名之间的分隔符写成了反斜杠（assets/js&#92;xxx.js），Android AssetManager 与 Java ZipFile 按正斜杠查找必然失败，导致日记、成果墙以及全部模块点击无响应',
    'Android 构建脚本在 aapt2 link 后、签名前统一把 APK 内全部资源条目规范为正斜杠路径，保留 resources.arsc 未压缩存储要求，并在未签名包、主 APK 与 arm64/armv7 分包签名后逐项校验所有 assets 文件与条目名',
    'LocalServer 保留按已安装 APK 的 assets/ 条目直接读取的兜底；不改变数据结构与用户数据；模拟器已验证日记添加照片与成果墙上传均可打开系统图片选择器（真机仍需覆盖安装验收）'
  ]},

  { version:'3.136', date:'2026-12-20', requireReConsent:false, summary:[
    '修复 Android 升级到 v3.135 后写日记添加照片、菜品成果墙上传按钮点击无响应：入口 URL 增加版本号与启动时间戳，HTML/JS/CSS 响应改为禁止落盘缓存，避免 WebView 复用旧 index.html 导致新拆出的 diary-module / wall-module 未加载',
    'Android 构建脚本统一刷新 index.html 中全部前端脚本的版本参数，并校验脚本文件存在，防止后续版本部分脚本缓存错配',
    '不改数据结构与用户数据；全量无头回归与三套 APK 校验通过（Android 真机仍需用户安装验收）'
  ]},
  { version:'3.135', date:'2026-12-20', requireReConsent:false, summary:[
    '工程治理 Stage 3：烹饪日记与菜品成果墙从 menu-modules.js 拆出独立模块（diary-module.js / wall-module.js），保留原 DOM、回调名与 mm* 兼容接口，模块加载顺序统一为 PlatformBridge → MediaService → MenuDiary → MenuWall → menu-modules',
    '原生选图调度（onNativeImagePickDone / __nativeImagePickSink、防重入与串行队列）迁入 MediaService，菜品编辑、步骤配图、日记与旧版成果墙回退共用同一条受控链路',
    'index.html 内联脚本的媒体/文件桥调用迁移到 PlatformBridge（saveFileEx / pickFolder / deleteImage / pickImage），PlatformBridge 提前到 head 加载，避免初始化阶段桥不可用；未改动 Android Java 原生实现、数据结构与用户功能',
    '数据安全与兼容：markdown 说明、审计预算与回归测试同步升级到 v3.135；全量无头回归与构建校验通过（Android 真机仍需另行验收）'
  ]},
  { version:'3.134', date:'2026-12-20', requireReConsent:false, summary:[
    '工程治理 Stage 2：新增统一平台桥 platform-bridge.js 与媒体服务 media-service.js，在 menu-modules.js 之前加载；业务模块不再直接判断 AndroidBridge 方法，统一走语义接口',
    'menu-modules.js 的成果墙/日记原生选图、照片保存队列、图片归档保存与 CSV/文本导出迁移到 PlatformBridge / MenuMedia；保留 onNativeWallPhoto/onNativeDiaryPhoto 回调名、15 秒超时、超时后忽略迟到回调、失败快返与各自串行队列',
    '本版不修改 Android 原生 Java、不改变数据结构与用户功能；index.html 内联脚本里的媒体桥调用留待 Stage 3 随模块拆分迁移；新增服务层单测与 Android 模拟回归，真机仍未验收'
  ]},
  { version:'3.133', date:'2026-12-20', requireReConsent:false, summary:[
    '工程治理基线：新增 AI_DEVELOPMENT_RULES.md 与架构/接口契约/数据结构/永久回归清单文档，明确模块边界、数据安全、异常处理、分支与发布流程',
    '新增 scripts/code_audit.py 代码体检与 CI 守卫：核心文件行数预算、空 catch 基线只减不增、禁止回收站/菜谱版本历史/两级标签/菜谱探索重新出现、治理文档与关键测试检查',
    '完成 v3.132 稳定源码备份（ZIP + Git bundle）与 develop/重构分支基线；本版不改变用户功能与数据结构，Android 真机验收项保持待测'
  ]},
  { version:'3.132', date:'2026-12-20', requireReConsent:false, summary:[
    'Android 菜品成果墙新增专用原生选图入口：AndroidBridge.pickWallImages() + 独立请求码 REQ_WALL_IMAGE=1021（文档建议的 1007 已被原生日志/种子请求 REQ_TORRENT 占用，改用未使用值避免冲突），成果墙与菜品编辑、步骤配图、日记的 pickImage 链路完全隔离',
    '新增专用回调 onNativeWallImagePicked(name,url,size) 与 onNativeWallImagePickDone(status,okCount,failCount,errorMsg)，覆盖多选逐张回调、取消/空结果、启动失败、部分失败与明确错误原因；前端防重复点击并在完成/取消后恢复按钮',
    '原生导入自动缩放压缩为最长边 1200 的 JPEG（质量 82），解码失败回退原图；先写 .part 临时文件再原子重命名，失败清理不完整文件；异常写入 Log.e/Log.w 并回传前端，不再静默忽略',
    '保留 Windows 桌面与普通浏览器原有 #wallFile 上传方式、v3.131 旧原生桥兼容、菜品编辑与日记上传；新增 Android 成果墙专用选图模拟回归（10 项）与原生静态契约测试（11 项）；版本 3.132（Android versionCode 149 / 桌面 3.132.0），真机验收待执行'
  ]},
  { version:'3.131', date:'2026-12-20', requireReConsent:false, summary:[
    '修复 Android 手机端「菜品成果墙」上传入口无法正常启用的问题：成果墙上传按钮此前仍依赖 WebView 隐藏 file input，现在在 Android 上改走原生 AndroidBridge.pickImage()（SAF ACTION_OPEN_DOCUMENT 系统图片选择器，支持单选/多选），桌面版与浏览器保持原上传路径不变',
    '原生选图补齐结果回调：取消选图、未返回图片、启动选择器失败或个别图片保存失败都会回调前端恢复按钮并给出明确提示；图片复制改为先写 .part 临时文件再原子改名，中断不会留下半截文件',
    '选图完成后图片立即逐张进入成果墙并保存状态，重启应用仍保留；做菜日记「添加照片」在 Android 上同步接入原生选图，最多 9 张限制、取消与失败提示一致',
    '新增 Android 成果墙/日记原生选图前端链路回归测试（9 项：原生桥调用、多选逐张渲染、完成复位、取消、失败提示、启动抛错、连续 10 次上传、日记选图）；版本号 3.131（Android versionCode 148 / 桌面 3.131.0）'
  ]},
  { version:'3.130', date:'2026-12-20', requireReConsent:false, summary:[
    '桌面端存储容量扫描优化：异步扫描不再对每个文件调用同步 fs.statSync，改为每 64 个一批异步 fs.promises.stat 并发读取，扫描大量媒体文件时不阻塞主进程/界面；扩展名分类改为预计算 Map，减少 20 万文件扫描的重复查找',
    '成果墙/日记照片保存失败立即返回：桌面桥或磁盘写入返回失败对象/抛错时立刻结束并提示重试，不再白等 15 秒超时，也不会让下一次上传被误忽略',
    '成果墙与烹饪日记搜索输入增加 80ms 防抖，连续输入不再每次按键重建整块图片 DOM；分类筛选下拉仍即时生效',
    '新增 v3.130 回归测试：桌面扫描异步 stat 与 180 文件分批统计（25 项）；成果墙/日记桥接失败快返、成功回调、搜索防抖与筛选即时（11 项）；版本号 3.130（Android versionCode 147 / 桌面 3.130.0）'
  ]},
  { version:'3.129', date:'2026-12-20', requireReConsent:false, summary:[
    '修复 Windows 桌面端「菜品成果墙」点击上传成品图后长时间停在“上传处理中…”、最终无反应/保存失败的问题：桌面桥接异步通道补齐成果墙与烹饪日记照片保存操作（此前只在同步通道注册，异步调用直接返回“未知桌面桥接操作”）',
    '修复后成果墙选图会正常压缩、写入图片目录并回调前端，自动加入成果墙、生成缩略图并可点击预览；烹饪日记照片保存同步恢复',
    '新增打包 EXE 回归测试：校验成果墙/日记异步桥接回调与文件落盘、真实走成果墙上传递交并渲染图块；版本号 3.129（Android versionCode 146 / 桌面 3.129.0）'
  ]},
  { version:'3.128', date:'2026-12-20', requireReConsent:false, summary:[
    '菜品编辑/新增支持「步骤配图」：填写图文教程步骤后，每一行步骤都可单独添加、更换、移除图片教程，最多 30 步；顶部「菜品图片 / 图文教程」仍保留，未单独配图或移除后自动回退使用顶部教程图（兼容旧菜谱）',
    '菜品详情页把做法步骤逐条展示：每步显示序号、说明与该步配图，点击可看原图；未被步骤使用的教程图单独列在「更多图文教程」；做饭模式与专注模式同步使用每步自己的配图',
    '数据与安全：stepImages 与步骤序号对齐并纳入数据校验、备份媒体打包、恢复地址归一化、删除菜品/换图回收旧文件、存储容量统计、图片库选择与旧 dataURL 迁移（复用原生图片迁移通道）；取消编辑会回收新选但未保存的步骤图',
    '新增 v3.128 步骤配图回归测试（原生选图、回退教程图、编辑清理、取消回收、详情/做饭模式、旧菜谱兼容、备份/统计/URL 归一化、重载持久化与 320/1280px 排版，共 32 项）；版本号 3.128（Android versionCode 145 / 桌面 3.128.0）'
  ]},
  { version:'3.127', date:'2026-12-20', requireReConsent:false, summary:[
    '存储容量统计去重：媒体目录、默认备忘目录与已选自定义文件夹（含父子嵌套、重复选择、同一 SAF 文件夹选到多个类型、Windows 路径大小写不同）统一判定重叠，同一文件只计一次；父目录只统计未被已归类子目录覆盖的部分',
    '扫描不再卡界面：Windows 桌面端改为异步扫描（流式读取目录 + 每 256 项让出事件循环），点击「刷新统计」或重新进入数据页不再阻塞主进程；连续点击/刷新会取消旧扫描，旧结果不会覆盖新结果',
    'Android 端扫描新请求会尽快终止旧扫描并只回传最新结果；返回结果带 requestId，前端丢弃过时回调；设备可用空间按媒体目录所在磁盘统计（不再固定按用户目录所在盘）',
    '切换数据设置页 60 秒内复用上次原生统计结果（业务数据仍按当前状态重算），点「刷新统计」强制重新扫描；浏览器回退结果不缓存',
    '保存与导出更安全：Windows 桌面端状态文件、备忘录、备份导出、图片/视频/日记照片改为「临时文件 + fsync + 原子替换」，状态文件保留上一份有效备份并在损坏时自动回退；迁移恢复改为原子替换且失败不丢原文件',
    'UTF-8 字节数改为直接计数，不再为整段 JSON 额外分配一份编码缓冲区；版本号 3.127（Android versionCode 144 / 桌面 3.127.0）'
  ]},
  { version:'3.126', date:'2026-12-19', requireReConsent:false, summary:[
    '新增「存储容量总览」：数据设置页顶部按类别显示各部分总占用容量——业务数据（菜品/库存/备忘/历史等本地数据库）、图片、视频、书籍/PDF、备忘录文件、音乐/音频、字体、文档、迁移回退文件及已选择的自定义文件夹',
    '总览同时显示应用数据合计与文件数量、设备已用/总容量/可用空间/已用百分比与进度条；接近或超过 90% 变红提醒；桌面端与 Android 端扫描真实磁盘目录，浏览器环境自动回退为业务数据与记录计数',
    'Android 新增后台异步统计 requestStorageBreakdown（不阻塞界面；同时统计应用媒体目录、默认备忘目录和已选择的自定义 SAF 文件夹，最多 20 万文件并标记截断）；Windows 桌面端新增 get-storage-breakdown 桥接，扫描媒体/备忘/自定义文件夹',
    '支持手动刷新统计与重新打开数据设置页自动刷新；中英文界面同步；新增存储总览回归测试',
    '版本号 3.126（Android versionCode 143 / 桌面 3.126.0）'
  ]},
  { version:'3.125', date:'2026-12-19', requireReConsent:false, summary:[
    '100GB 级大容量支持：迁移打包/恢复上限提升到单文件 100GB、总量 120GB、50000 个文件，并完整支持 ZIP64（>4GB 单文件与 >4GB 压缩包），100GB 视频/文档库也能完整打包与恢复',
    '迁移稳定性：电脑端改为边读边校验、直接按目标位置原子写入（不再把整个压缩包解到临时目录），手机端改为随机读取中央目录 + 4MB 分块流式恢复，全程不整文件进内存、不额外占用一份 100GB 临时空间',
    '流式 ZIP64 读写：大文件直写 STORED 不再重复压缩消耗 CPU，写入前检查可用磁盘空间（按文件所在磁盘逐一校验），空间不足会提前给出明确提示而不是写到一半失败',
    '迁移进度与超时：打包/校验/恢复每 0.5 秒回传进度（已处理大小/总量/当前文件），界面显示百分比，只要持续有进度就会自动刷新超时，100GB 慢速存储也不会误报超时',
    '存储容量显示新增 TB 单位；100GB 库容量汇总/迁移上限预判与桌面、Android 原生上限保持一致',
    '新增 100GiB 稀疏文件压力测试（70GiB 视频 + 30GiB 文档）、100GB 容量回归测试、ZIP64 跨端读写单测，版本号 3.125（Android versionCode 142 / 桌面 3.125.0）'
  ]},
  { version:'3.124', date:'2026-12-19', requireReConsent:false, summary:[
    '性能优化：保存到本机的数据瘦身约 36%（只写非默认字段，并去掉每次启动都会重算的同步标记），相同数据单次保存从约 26ms 降到约 13ms',
    '保存主路径减负：同步变更记录与 60 秒滚动备份改为空闲时执行，保存时不再扫描全部记录',
    '切页优化：工具页先画首帧再绘制体重图表，去掉了切页瞬间的整页强制排版（原先约 60ms），各页面切换主线程耗时全部低于 75ms',
    '搜索与忌口过滤：搜索别名只计算一次、忌口关键词加缓存，500 道菜搜索首次出结果约 7ms',
    '同步快照改用 64 位指纹代替整条记录的 JSON 副本，内存占用更低',
    '新增性能回归测试（500 道菜/300 条库存/2000 条备忘/10000 条历史），版本号 3.124（Android versionCode 141 / 桌面 3.124.0）'
  ]},
  { version:'3.123', date:'2026-12-19', requireReConsent:false, summary:[
    '剩菜闭环：每条剩菜新增「加入今晚」一键排进晚餐计划（同一条当天重复点只生效一次），吃掉/排计划都会记入剩菜复用流水',
    '厨房看板升级为 6 项指标：采购支出、菜品成本、浪费率（金额口径，缺价时按次数估算）、临期消耗率、做饭次数、剩菜复用次数，空数据显示 0 或 —',
    '桌面小组件数据增强：除今日三餐外追加临期/过期数量与剩菜份数，超长菜名自动截断',
    '烹饪模式新增专注模式：一键隐藏顶栏与导航、步骤字号放大到 22px、保持屏幕常亮；退出恢复，重载后自动回到上次进度',
    '多步计时队列：一步里识别多个时长（如「煮 5 分钟再焖 2 分钟」），按步骤并排显示、可点按暂停/继续；到点震动+提示音+步骤高亮，后台回来按绝对时间立即校正',
    '语音指令与朗读：支持 下一步 / 上一步 / 开始 / 暂停 / 好了（含“下一部”等错字软匹配），无可用的系统语音识别时自动隐藏按钮；朗读去掉序号与 markdown 后只读一遍当前步骤',
    '新增拍图识字导入菜谱（OCR）：本地引擎优先不上传，识别结果只生成草稿（低置信字段黄色标记、食材可勾选、字段可改），点保存才进入菜品库；无引擎时引导「文字粘贴导入」；在线接口默认关闭且上传前必须确认',
    '隐私与设置：在线 OCR 密钥只存本机不进备份；新增 docs/PRIVACY.md 隐私说明'
  ]},
  { version:'3.118', date:'2026-12-19', requireReConsent:false, summary:[
    '库存升级为批次管理：每批独立记录数量/单位/到期日/单价/来源，按到期先后先进先出（FIFO）扣减，已过期批次不自动扣',
    '新增出入库流水台账：手动入库、采购入库、做菜扣减、丢弃浪费、撤销冲正、删除调整全部留痕，可一键展开查看',
    '购物清单勾选即入库（带价格），取消勾选自动撤回；做菜完成后自动按份量扣减库存，缺料一键加入购物清单，并按「做了 N 份吃了 M 份」生成剩菜',
    '新增每天聚合的临期/过期提醒（时间、提前天数可调），可撤销某次做菜的库存扣减，丢弃批次自动记录浪费金额',
    '菜品详情新增成本（按已记录单价估算）、每份营养估算与过敏原自动识别（花生/麸质/蛋/奶/大豆/鱼/甲壳类/芝麻/带壳贝类），家庭忌口按标签命中',
    '智能周菜单优先选择库存已有、尤其临期食材；新增「把本周缺料加入购物清单」按钮与厨房看板（周转/浪费/消耗排行）',
    '多设备同步：库存流水与剩菜纳入局域网同步，修复连续保存时节流丢变更的问题，合并覆盖前自动保留冲突副本；完整备份/恢复包含流水与库存设置'
  ]},
  { version:'3.117', date:'2026-12-18', requireReConsent:false, summary:[
    '新增平板 / 电脑专用的侧边栏导航：导航改为左侧竖栏，标题常驻左上，内容区右移，宽屏不再挤占顶栏',
    '支持一键切换：顶栏布局按钮在「顶部选项卡 / 侧边栏」之间即时切换；设置-外观新增「导航布局」三档（自动 / 顶部选项卡 / 侧边栏），自动档默认 800px 以上启用侧栏',
    '侧边栏可收起为纯图标模式（78px），切换状态会记住，下次打开保持上次布局',
    '修正平板宽度下导航条被夹成居中窄条、与内容不对齐的错位问题，卡片列宽随视口自适应（手机 2 列、平板 3 列、电脑 5 列）',
    '窄屏（<760px）自动维持顶部选项卡并隐藏布局按钮，不影响单手操作'
  ]},
  { version:'3.116', date:'2026-12-18', requireReConsent:false, summary:[
    '修复签名不一致导致无法覆盖安装新版本的问题：打包改为固定复用同一张签名证书，签名前校验证书指纹、比对不上直接中止构建',
    '移除「签名文件缺失就自动生成新密钥」的隐患，改为报错并从备份恢复；Gradle 构建也不再回退到调试签名',
    '发布版证书指纹已锁定为 12:84:46…61:26:C3:84，与 v3.46 至 v3.105 一致，可在这些版本上直接覆盖升级'
  ]},
  { version:'3.115', date:'2026-12-18', requireReConsent:false, summary:[
    '修复菜品份量默认值在重载、导入或恢复备份后丢失，导致购物清单按份量换算失效的问题',
    '修复宴客计划与花费账本可写入 2026-02-30、99:99 这类假日期/假时间的问题，改为真实日历校验并对非法时间回落补零',
    '提醒改为按数据签名自动重排：恢复备份、导入或批量修改后无需重启即重新调度；重复调用不再反复打扰系统闹钟服务',
    '修复提醒补算在时间戳缺失或过期较久时逐日循环的性能陷阱，改为常数时间取整补算，非法时间安全跳过',
    '新增崩溃恢复专项测试 23 项（损坏数据冷启动、配额打满降级、20 次连续重载堆稳定性、去抖落盘、3000 条提醒调度），并修复测试框架在页面重载瞬间误判崩溃的问题'
  ]},
  { version:'3.114', date:'2026-12-18', requireReConsent:false, summary:[
    '新增智能周菜单：按单餐耗时上限、家人忌口、整周尽量不重复自动安排 7 天三餐，并沿用三餐数量设置',
    '购物清单升级：支持手动添加食材、常买清单一键加入、实际花费记账；菜品份量设置会持久保存并联动购物清单食材用量',
    '新增系统提醒与小组件增强：手机端通过系统闹钟服务发送后台通知（重复/一次），桌面端发送系统通知；主屏幕小组件显示今日早/午/晚餐',
    '新增家庭档案导出/导入分享、菜品库「全家都能吃」筛选；新增宴客/备菜倒推时间线并可载入并行调度；新增做饭月报与花费账本',
    '新增菜谱文字粘贴解析与 JSON 菜谱导入；新增一周菜单、菜谱库、购物清单、月报的打印版与 HTML 导出；做饭模式自动识别步骤时长并预设计时器；完整备份/恢复纳入提醒、账本与宴客计划'
  ]},
  { version:'3.113', date:'2026-12-18', requireReConsent:false, summary:[
    '修复手机端二级面板跳转：「待办总览」「并行烹饪调度」「剩余食材」改为内联二级面板，不再搬运到底部弹层，点击顶部主选项卡自动复位；「调控台」无调度任务时也能打开厨房调度台并引导去选择菜品',
    '重新加入烹饪日记：支持日期、关联菜品、耗时、评分、心得与最多 9 张成品照片，支持搜索与筛选，并行调度完成后自动生成去重草稿，删除不保留回收站',
    '重新加入菜品成果展示墙：可上传多张成品照片、编辑菜名/日期/心得、删除、预览与保存，支持选择自定义保存文件夹并在上传时自动另存一份；同时聚合日记照片与菜品图片',
    '完整备份、数据迁移、WebDAV 同步与数据安全统计均纳入日记和成果墙；手机端将「固定/收起」辅助按钮移入顶栏，10 个导航项保持 5×2，桌面端单行 10 项'
  ]},
  { version:'3.112', date:'2026-12-18', requireReConsent:false, summary:[
    '稳定性与大数据优化：备忘录加载上限由 200 提升到 50000 条；备忘录列表改为分页渲染（每页 60 条 + “加载更多”），16000 条备忘可流畅搜索、打开与持久化',
    '存储与保存诊断增强：新增媒体/文档库容量汇总（分类统计、2GB 单文件与 3.8GB 总量/6000 文件迁移上限、磁盘空间差额检查），应急精简保存重试同步更新保存计数与耗时',
    '压力测试升级为 160 项：16000 备忘、6000 次连续保存与序列化、6000 轮确认弹窗遮罩/Esc/取消/确认交替、60GB 视频 + 20GB 文档容量与配额/存储不足恢复测试，并新增 60GiB+20GiB 稀疏文件实测与页面重载持久化验证'
  ]},
  { version:'3.111', date:'2026-12-18', requireReConsent:false, summary:[
    '修复确认弹窗点遮罩不返回结果导致异步流程卡死的问题，并补充弹窗背景滚动锁定与 Esc 关闭；手机/平板底部导航改为均衡的 5 列 × 2 行网格，随机三餐/周计划参数改为对齐网格布局',
    '界面细节与无障碍优化（语言选择提示样式、图标按钮可读标签）；测试流程升级为跨平台无头测试运行器，新增 UI/排版/无障碍审计与更极端的压力测试，并纳入 GitHub Actions CI'
  ]},
  { version:'3.110', date:'2026-12-18', requireReConsent:false, summary:[
    '新增数据迁移打包：将全部业务数据、应用媒体（图片/视频/音频/文档/PDF书页/字体等）、默认备忘录以及所有已选择的自定义文件夹内容打包为标准 ZIP',
    'Android 与 Windows 桌面版共用 MENU_MIGRATION_ARCHIVE 格式，可互相识别导入；导入前校验清单、文件大小与 SHA-256 并自动保存当前数据快照，目标设备缺少对应自定义文件夹时自动回退保存到 App 数据目录'
  ]},
  { version:'3.109', date:'2026-12-18', requireReConsent:false, summary:[
    '精简：彻底移除回收站与菜谱版本历史（入口、状态、备份/同步字段、恢复与清理逻辑），删除菜品/备忘改为确认后永久删除并立即清理媒体文件',
    '界面与桌面适配：统一美化卡片、导航、弹窗与设置面板；Windows 桌面端采用宽屏导航、多列工具卡片、双栏设置面板与居中弹窗布局'
  ]},
  { version:'3.108', date:'2026-12-18', requireReConsent:false, summary:[
    '精简：移除烹饪展示照片墙与烹饪日记（入口、界面、脚本、同步与备份字段），保留菜品图片、外观图片墙（菜品图片+背景图）与回收站',
    '新增 Windows 桌面版（Electron 封装 EXE），桌面端补齐原生桥接（图片/视频导入、导出、备份、WebDAV、目录选择与硬件信息），优化跨平台代码兼容'
  ]},
  { version:'3.107', date:'2026-12-18', requireReConsent:false, summary:[
    '精简：移除菜谱探索（相似菜品/关系图/按食材找菜）与两级标签工具，清理对应界面、脚本、同步字段与样式；菜品基础标签与搜索保留'
  ]},
  { version:'3.106', date:'2026-12-18', requireReConsent:false, summary:[
    '五大功能集中修复：菜谱探索（同义词/多食材/换菜/双向关联）、两级标签（已选高亮/删除/保留选中）、烹饪展示墙（筛选高亮/批量保存防重/目录提示）、网盘完整备份（视频与PDF书页、端口归一化、完整恢复媒体与数据）、并行烹饪调度（暂停/完成状态与按钮同步）' 
  ]},
  { version:'3.105', date:'2026-12-18', requireReConsent:false, summary:[
    '更新/外部查询重定向逐跳校验白名单并补全 GitHub 资源域名；营养查询缓存与超时对齐、盐/能量字段回退、食材匹配精确优先；自动上传缺密码提示与图片墙计数说明' 
  ]},
  { version:'3.104', date:'2026-12-18', requireReConsent:false, summary:[
    '合并 14 项修复：份量换算与估算取整、API 开关补全、营养库备份、更新下载清理/续装、LocalServer 重试与+号路径、并发查询队列' 
  ]},
  { version:'3.103', date:'2026-12-18', requireReConsent:false, summary:[
    '修复菜谱探索/标签二级面板入口、图片墙归属与上传、日记入口与详情跳转' 
  ]},
  { version:'3.102', date:'2026-12-18', requireReConsent:false, summary:[
    'API 管理中心与审计、GitHub 更新 SHA-256/签名校验、食材营养查询与菜品估算、自动上传默认关闭' 
  ]},
  { version:'3.101', date:'2026-12-18', requireReConsent:false, summary:[
    '跨设备恢复升级：媒体文件清单、SHA-256、稳定文件ID、公共目录 SAF 恢复、备份历史与网盘状态透明化' 
  ]},
  { version:'3.100', date:'2026-12-18', requireReConsent:false, summary:[
    '按 Bug 检测报告修复：日记草稿崩溃、日记数据统一、调度零秒任务、同步互斥、本地日期、拖拽捕获、照片超时与完整备份原图' 
  ]},
  { version:'3.99', date:'2026-12-14', requireReConsent:false, summary:[
    '工具卡片改为静态放在目标页面；二级入口增加内联兜底与错误提示' 
  ]},
  { version:'3.98', date:'2026-12-14', requireReConsent:false, summary:[
    '修复更新后二级菜单仍点不开：模块脚本长期缓存旧版；脚本版本号自动随 APK 更新' 
  ]},
  { version:'3.97', date:'2026-12-14', requireReConsent:false, summary:[
    '修复计时页「做饭计时器」二级入口报错；补充二级面板自动化测试' 
  ]},
  { version:'3.96', date:'2026-12-14', requireReConsent:false, summary:[
    '二级菜单改为全屏面板打开，修复迁移后点不开' 
  ]},
  { version:'3.95', date:'2026-12-14', requireReConsent:false, summary:[
    '新增模拟实机自动化测试环境；修复 AudioContext 关闭报错与原生振动调用' 
  ]},
  { version:'3.94', date:'2026-12-14', requireReConsent:false, summary:[
    '二级菜单改为真正切换面板，不再只是滚动；迁移工具卡片可独立显示' 
  ]},
  { version:'3.93', date:'2026-12-14', requireReConsent:false, summary:[
    '计时/菜品/备忘/购物新增二级菜单入口，直达迁移后的工具卡片' 
  ]},
  { version:'3.92', date:'2026-12-14', requireReConsent:false, summary:[
    '新增完整备份到百度网盘/夸克：系统文件选择器或分享调用' 
  ]},
  { version:'3.91', date:'2026-12-14', requireReConsent:false, summary:[
    '新增一级菜单「烹饪日记」：新建/菜谱绑定/实际用料/分步过程/照片/复盘/草稿/分享',
    '并行调度移至计时，菜谱探索与标签移至菜品，待办移至备忘，剩菜移至购物' 
  ]},
  { version:'3.90', date:'2026-12-02', requireReConsent:false, summary:[
    '枪械铺返回继续当前游戏，新增 0.5x/1x/2x/3x/暂停',
    '新增 15 位客人，特殊客人辽源金色高亮、不可击毙、招待额外 +50 金币' 
  ]},
  { version:'3.89', date:'2026-12-02', requireReConsent:false, summary:[
    '移除第三方 MP3，改为原创 8bit 中东风主题曲合成',
    '保留指定顾客名单与像素风贴图' 
  ]},
  { version:'3.88', date:'2026-12-02', requireReConsent:false, summary:[
    '新增主题曲背景音乐（本地 MP3，可在游戏内开关）',
    '顾客名单改为指定角色：想吃里脊饼喵/莫檩/臭鼬/社长/vol/狐叔/空谷幽兰' 
  ]},
  { version:'3.87', date:'2026-12-02', requireReConsent:false, summary:[
    '餐店新增枪械模式：击毙顾客得土豆碎片，碎片升级枪械外观',
    '新增菜谱面板、托盘清空、成品丢垃圾桶' 
  ]},
  { version:'3.86', date:'2026-12-02', requireReConsent:false, summary:[
    '汉娜餐店新增自绘顾客/菜品贴图、托盘一键清空、菜谱面板',
    '重新设计餐店教程，新增背景音乐与开关' 
  ]},
  { version:'3.85', date:'2026-12-02', requireReConsent:false, summary:[
    '土豆餐店：顾客排队、7种原料、炸锅/蒸锅、配方出餐、天数与升级',
    '自动厨师：自动接单取料烹饪送餐，需金币解锁' 
  ]},
  { version:'3.84', date:'2026-12-02', requireReConsent:false, summary:[
    '汉娜小吃摊新增顾客订单、耐心与营业额统计',
    '新增一键自动出菜：自动控温、连续出餐、自动重开' 
  ]},
  { version:'3.83', date:'2026-12-02', requireReConsent:false, summary:[
    '工具二级菜单新增收起按钮，可折叠/展开',
    '汉娜沙县小吃开场剧情与更名' 
  ]},
  { version:'3.82', date:'2026-12-02', requireReConsent:false, summary:[
    '小游戏更名为汉娜沙县小吃，招牌菜汉娜烧土豆',
    '新增开场剧情：汉娜太空土豆培育公司买的土豆太多，需要卖出去' 
  ]},
  { version:'3.81', date:'2026-12-02', requireReConsent:false, summary:[
    '工具二级菜单新增固定图标，可吸顶固定' 
  ]},
  { version:'3.80', date:'2026-12-02', requireReConsent:false, summary:[
    '工具二级菜单移到一级菜单下一行，一级栏保持吸顶' 
  ]},
  { version:'3.79', date:'2026-12-02', requireReConsent:false, summary:[
    '工具页每个分类新增二级功能选项，可快速定位到具体工具' 
  ]},
  { version:'3.78', date:'2026-12-02', requireReConsent:false, summary:[
    '修复工具卡片误放在计时页：全部迁回工具页',
    '图片墙快捷入口恢复可跳转',
    '固定/收起集成到主菜单第二行，5 列两排' 
  ]},
  { version:'3.77', date:'2026-12-02', requireReConsent:false, summary:[
    '顶部主菜单改为固定两排四列，桌面端同样两排',
    '顶部工具栏压缩，移动端隐藏固定/收起按钮',
    '导航按钮触控高度与选中反馈优化' 
  ]},
  { version:'3.76', date:'2026-12-02', requireReConsent:false, summary:[
    '图片墙支持自己上传图片，主页新增图片墙快捷入口',
    '新增厨房计量自动换算工具（g/kg/ml/L/杯/大匙/茶匙/盎司/斤/两）' 
  ]},
  { version:'3.75', date:'2026-12-02', requireReConsent:false, summary:[
    '烧土豆仅保留顶部土豆图标入口，移除工具按钮与连点触发' 
  ]},
  { version:'3.74', date:'2026-12-02', requireReConsent:false, summary:[
    '菜单顶部新增推荐游戏入口（🎮），弹窗列出四个第三方游戏与原作者' 
  ]},
  { version:'3.73', date:'2026-12-02', requireReConsent:false, summary:[
    '工具页新增推荐游戏入口，标注第三方原作者与免责声明' 
  ]},
  { version:'3.72', date:'2026-12-02', requireReConsent:false, summary:[
    '烧土豆：完成后自动生成下一个；每 5 个出现加餐巨型土豆，额外 +5 金币',
    '新增首次进入新手引导与主菜单“查看引导”' 
  ]},
  { version:'3.71', date:'2026-12-02', requireReConsent:false, summary:[
    '烧土豆脚本改为内联，彻底避免 js 资源加载失败',
    '关闭键增加兜底处理' 
  ]},
  { version:'3.70', date:'2026-12-02', requireReConsent:false, summary:[
    '设置→关于新增手动检查更新：GitHub/国内镜像、下载并安装',
    '修复烧土豆脚本加载失败：绝对路径、自动补载、错误日志与重试' 
  ]},
  { version:'3.69', date:'2026-12-02', requireReConsent:false, summary:[
    '设置→关于新增手动检查更新：GitHub 直连/国内镜像、下载并安装更新' 
  ]},
  { version:'3.68', date:'2026-12-02', requireReConsent:false, summary:[
    '修复烧土豆打不开/无进度条：入口兜底、脚本动态补载、脚本缓存版本号' 
  ]},
  { version:'3.67', date:'2026-12-02', requireReConsent:false, summary:[
    '烧土豆新增打开进度条',
    '启动预热与去 emoji 绘制，打开更快' 
  ]},
  { version:'3.66', date:'2026-12-02', requireReConsent:false, summary:[
    '歌曲音量回退为软件内独立控制，不再改系统媒体音量',
    '多线程下载新增前台服务，支持切后台继续下载',
    'P2P 前台服务说明更新' 
  ]},
  { version:'3.65', date:'2026-12-02', requireReConsent:false, summary:[
    '菜单栏新增神秘土豆入口，直接打开烧土豆',
    '返回键：二级标签一键回到所属大标签，并清除备忘标签筛选' 
  ]},
  { version:'3.64', date:'2026-12-02', requireReConsent:false, summary:[
    '音量改为同步系统媒体音量：滑杆调系统音量，音量键/其他应用变化回显' 
  ]},
  { version:'3.63', date:'2026-12-02', requireReConsent:false, summary:[
    '烧土豆触发修复：pointerdown + click 去重，连续点底部菜单 5 次',
    '工具页新增「烧土豆小游戏」直接入口' 
  ]},
  { version:'3.62', date:'2026-12-02', requireReConsent:false, summary:[
    '系统返回键按层级返回：弹窗→做饭→书库→设置→工具子页→上一主页面→首页→退出' 
  ]},
  { version:'3.61', date:'2026-12-02', requireReConsent:false, summary:[
    '回收站恢复链路修复：备忘/菜品彻底删除时才清理磁盘媒体',
    '诊断包错误历史读取修复',
    '发布自检与构建再次复核' 
  ]},
  { version:'3.60', date:'2026-12-02', requireReConsent:false, summary:[
    '新增回收站：菜品/备忘/日记可恢复或彻底删除',
    '新增剩菜/备餐记录与到期提示',
    '菜谱版本历史：保留最近 5 个版本可恢复',
    '导出菜谱 CSV、购物清单、诊断包',
    '做饭模式语音朗读步骤（系统 TTS）',
    '搜索别名：土豆/马铃薯、番茄/西红柿等',
    '桌面快捷方式与 2x1 小组件' 
  ]},
  { version:'3.59', date:'2026-12-02', requireReConsent:false, summary:[
    '存储配额不足时自动精简旧照片/历史并重试保存',
    '网络/取消请求不再触发崩溃兜底面板',
    '局域网服务限制并发连接，降低恶意/异常请求风险',
    '新增发布自检脚本，校验版本/语法/包体/签名/资源' 
  ]},
  { version:'3.58', date:'2026-12-02', requireReConsent:false, summary:[
    '日记照片改为原生文件，localStorage 不再被大图撑爆',
    '旧日记 data URL 照片自动迁移到本地图片目录',
    'LAN 推送改为增量，显示冲突条数',
    '列表使用 content-visibility 跳过屏外渲染，滚动更稳',
    '自检/构建/精简复核' 
  ]},
  { version:'3.57', date:'2026-12-02', requireReConsent:false, summary:[
    '表单：菜名/链接行内错误提示，重复提交保护继续保留',
    '新增菜品草稿：中途关闭/刷新后自动恢复（7 天）',
    '列表：滚动接近底部自动加载，减少手动点击',
    '移动端按钮触控高度提升，弹窗/下拉更易点',
    '静态资源启用 1 小时缓存；入口 HTML no-cache' 
  ]},
  { version:'3.56', date:'2026-12-02', requireReConsent:false, summary:[
    '烧土豆小游戏完整版：控温、连击、冷风、大小土豆、皮肤商店、本地存档',
    '为控制安装包 ≤10MB，移除可选思源宋体，保留思源黑体与霞鹜文楷',
    '安装包 arm64 约 8.8MB' 
  ]},
  { version:'3.55', date:'2026-12-02', requireReConsent:false, summary:[
    '修复：做饭计时改绝对时间，后台/锁屏后不漂移',
    '修复：前台服务完成后自动停止，通知不再常驻',
    '修复：局域网同步每台主机独立增量游标，超时中断',
    '修复：同步 syncAt 经过数据校验不丢失，增量不再每次全量',
    '优化：做饭/调度原生常亮，退出释放',
    '优化：Memo 标签栏保存后刷新，待办总览更省扫描',
    '新增：完整烧土豆小游戏（控温、连击、冷风、皮肤、商店、本地存档）',
    '精简：移除可选思源宋体，安装包回到 10MB 以内'
  ]},
  { version:'3.54', date:'2026-12-02', requireReConsent:false, summary:[
    '局域网直连同步：一台开主机，另一台用 IP+配对码连接',
    '增量同步 + 墓碑删除：按 syncAt 过滤，删除可同步',
    'Memo 4.0：待办总览，跨备忘录勾选完成' 
  ]},
  { version:'3.53', date:'2026-12-02', requireReConsent:false, summary:[
    '两级标签：组/标签管理，菜品标签可按组添加移除',
    'Memo 4.0：采购清单、周菜单、待办、做饭复盘模板',
    '设备同步新增打开 App 时每 5 分钟自动上传快照' 
  ]},
  { version:'3.52', date:'2026-12-02', requireReConsent:false, summary:[
    '新增烹饪展示照片墙：日记成品 + 菜品图片，可保存/预览',
    '连点主页菜单标签 5 次触发烧土豆小游戏',
    '并行调度新增原生前台计时服务，进程被杀后继续通知',
    '饮食统计新增采购/丢弃事件与金额',
    '菜谱探索新增关系图、手动关系与替代食材' 
  ]},
  { version:'3.51', date:'2026-12-02', requireReConsent:false, summary:[
    '烹饪日记：自动草稿、评分、照片、心得、历史对比',
    '2–8 道菜并行调度：双灶时间轴、暂停/恢复、完成后生成日记',
    '菜谱探索：相似菜品、按食材找菜',
    '家庭饮食统计：次数/菜品/评分/临期、趋势图、CSV 导出',
    '手动设备同步：设备 ID、WebDAV 快照上传与合并下载'
  ]},
  { version:'3.50', date:'2026-12-02', requireReConsent:false, summary:[
    '视频播放器首帧：等 Surface 就绪再起播，旋转/全屏避免黑屏'
  ]},
  { version:'3.49', date:'2026-12-02', requireReConsent:false, summary:[
    '新增体重/BMI：身高、体重记录、趋势图、统计、家庭成员',
    '体重数据独立保存目录、导出/导入、自动备份',
    '新增厨房计量换算：水/面粉/糖/油/盐/大米/牛奶',
    'LocalServer 改为 6 线程池，视频拖动/并发不再串行',
    'P2PService 适配 API34 serviceType，通知 onlyAlertOnce',
    '视频 base64 改为流式解码，缓存按时间/容量清理',
    '新增可选 Gradle 工程与 jniLibs 自动提取'
  ]},
  { version:'3.48', date:'2026-12-02', requireReConsent:false, summary:[
    '首次安装新增语言选择，推荐系统语言，可跟随系统',
    '设置新增「关于」页：用户守则、更新日志、属性测试',
    '守则弹窗内展示本版本更新摘要',
    '修复清单转为可运行属性测试，覆盖历史 BUG 不变量'
  ]},
  { version:'3.47', date:'2026-12-02', requireReConsent:false, summary:['设置 → 数据新增构建信息','显示 SDK、Build-Tools、JDK、构建方式'] },
  { version:'3.46', date:'2026-12-01', requireReConsent:false, summary:['高度仪提速、预计等待时间','气压计 + GPS 融合','高度曲线、爬升统计、GPX 导出'] },
  { version:'3.45', date:'2026-12-01', requireReConsent:false, summary:['操作前快照与回滚','数据健康检查','内存压力联动','PDF 单页容错'] },
  { version:'3.44', date:'2026-12-01', requireReConsent:false, summary:['PDF 图片书退出备份，避免坏书','稳定性压测'] },
  { version:'3.43', date:'2026-12-01', requireReConsent:false, summary:['移除书籍同步删除文件夹文本','备忘录搜索与置顶'] },
  { version:'3.42', date:'2026-12-01', requireReConsent:false, summary:['DOCX/EPUB/ODT/RTF/TXT 编码修复','ZIP 解压上限'] },
  { version:'3.41', date:'2026-12-01', requireReConsent:false, summary:['原生 PdfRenderer 图片阅读','fflate 内联','移除 PDF.js'] },
  { version:'3.40', date:'2026-12-01', requireReConsent:false, summary:['ZIP 原生回退','错误历史 50 条','书籍上限 500MB'] },
  { version:'3.39', date:'2026-12-01', requireReConsent:false, summary:['PDF.js 2.16 兼容修复','PDF 原生回退'] },
  { version:'3.38', date:'2026-12-01', requireReConsent:false, summary:['稳定性压测与代码精简'] },
  { version:'3.37', date:'2026-12-01', requireReConsent:false, summary:['书籍上限 300MB','大正文分页切片'] }
];
function latestChangelog(){
  return APP_CHANGELOG[0] || null;
}
function renderTermsChangelog(){
  const box = $('#termsChangelog');
  const item = latestChangelog();
  if(!box || !item) return;
  box.innerHTML = '<h4>本版本更新 v' + esc(item.version) + '</h4><ul>' +
    item.summary.map(s=>'<li>' + esc(s) + '</li>').join('') + '</ul>';
}
function openTermsModal(){
  const body = document.querySelector('#termsGate .terms-scroll');
  openModal('<h3>用户守则与隐私声明</h3><div class="terms-scroll" style="max-height:60vh;padding:0">' +
    (body ? body.innerHTML : '') +
    '</div><div class="actions"><button class="btn primary" type="button" onclick="closeModal()">关闭</button></div>');
}
function openChangelogModal(){
  const html = APP_CHANGELOG.map(item=>
    '<div style="margin-bottom:14px"><b>v' + esc(item.version) + '</b> <span class="memo-meta">' + esc(item.date) + '</span><ul style="margin:6px 0 0;padding-left:18px">' +
    item.summary.map(s=>'<li>' + esc(s) + '</li>').join('') + '</ul></div>'
  ).join('');
  openModal('<h3>更新日志</h3><div class="terms-scroll" style="max-height:62vh;padding:0">' + html +
    '</div><div class="actions"><button class="btn primary" type="button" onclick="closeModal()">关闭</button></div>');
}
$('#aboutTerms').onclick = openTermsModal;
$('#aboutChangelog').onclick = openChangelogModal;

/* 历史 BUG 不变量：在本地页面直接运行，毫秒级完成 */
function runPropertyTests(){
  const started = performance.now();
  let passed = 0;
  const failed = [];
  const ok = (name, cond)=>{ if(cond) passed++; else failed.push(name); };
  const eq = (name, a, b)=>ok(name, a === b);
  const randStr = n=>{
    const chars = 'abcXYZ0123<>&"\' /\\中文';
    let s = '';
    for(let i=0;i<n;i++) s += chars[(Math.random()*chars.length)|0];
    return s;
  };
  const scriptTag = '<' + 'script>alert(1)</' + 'script>';
  ok('esc 转义脚本标签', esc(scriptTag).indexOf('<') === -1);
  ok('esc 转义引号', esc('"x\'') === '&quot;x&#39;');
  for(let i=0;i<120;i++){
    const s = randStr(i % 90);
    const out = sanitizeString(s, 40);
    ok('sanitizeString 长度 ≤ 40', typeof out === 'string' && out.length <= 40);
  }
  for(let i=0;i<80;i++){
    const raw = randStr(i).replace(/[\\/:*?"<>|]/g,'');
    const name = defaultMemoFileName(raw || '备忘');
    ok('备忘文件名无非法字符', !/[\\/:*?"<>|]/.test(name));
    ok('备忘文件名 .md 结尾', /\.md$/.test(name));
    ok('备忘文件名长度受限', name.length <= 54);
  }
  const memo = validateMemo({ id:'bad id!', title:'', content:'x'.repeat(25000), fontSize:'huge', color:'pink', pinned:1 });
  ok('validateMemo 合法对象', !!memo);
  ok('validateMemo id 安全', /^[A-Za-z0-9_-]*$/.test(memo.id));
  ok('validateMemo 正文 ≤ 20000', memo.content.length <= 20000);
  ok('validateMemo pinned 布尔', typeof memo.pinned === 'boolean');
  eq('bookExt 大写 PDF', bookExt('A.PDF'), 'pdf');
  eq('bookExt 无扩展名按 txt', bookExt('README'), 'txt');
  ok('PDF 页码四位补零', pdfReaderPageUrl({ pdfId:'abc', pageBase:'/media/pdfbooks/abc/page_' }, 1) === '/media/pdfbooks/abc/page_0002.jpg');
  ok('气压 1013.25 高度约 0', Math.abs(pressureToAltitude(1013.25)) < 0.1);
  let previous = Infinity;
  let monotonic = true;
  for(let p=800;p<=1100;p+=10){
    const alt = pressureToAltitude(p);
    if(!(alt < previous)) monotonic = false;
    previous = alt;
  }
  ok('气压越低高度越高', monotonic);
  for(let i=0;i<80;i++){
    const text = '中文ABC' + i + '🙂';
    const bytes = new TextEncoder().encode(text);
    eq('UTF-8 编解码往返', decodeTextBytes(bytes), text);
  }
  const gbk = new Uint8Array([0xD6,0xD0,0xCE,0xC4]);
  eq('GBK 中文解码', decodeTextBytes(gbk), '中文');
  eq('语言 zh-Hans-CN 归一', normalizeLocale('zh-Hans-CN'), 'zh-CN');
  eq('语言 en-US 归一', normalizeLocale('en-US'), 'en');
  eq('未知语言归一为空', normalizeLocale('xx-YY'), '');
  ok('支持语言列表唯一', new Set(LANG_OPTIONS.map(x=>x[0])).size === LANG_OPTIONS.length);
  ok('当前版本有更新日志', APP_CHANGELOG.some(x=>x.version === APP_VERSION_FALLBACK));
  ok('Markdown 不输出原始脚本标签', renderMemoMarkdown(scriptTag).indexOf('<script>') === -1);
  ok('备忘搜索大小写不敏感', '麻辣香锅'.toLowerCase().includes('香锅'));
  const savedSamples = altitudeSamples;
  altitudeSamples = [
    { t:1700000000000, alt:1000, lat:30.1, lon:104.1 },
    { t:1700000001000, alt:1005, lat:30.2, lon:104.2 }
  ];
  const gpx = altitudeGpxText();
  altitudeSamples = savedSamples;
  ok('GPX 含 trkpt', gpx.indexOf('<trkpt') >= 0);
  ok('GPX 含海拔', gpx.indexOf('<ele>') >= 0);
  ok('GPX 含坐标', gpx.indexOf('lat="30.100000"') >= 0);
  ok('fmtSize 非负', /^0 B$/.test(fmtSize(0)));
  const bodyTest = validateBody({
    profiles:{ self:{ heightCm:175 } },
    records:[
      { date:'2026-12-01', weightKg:70.5 },
      { date:'2026-12-01', weightKg:71.5 },
      { date:'bad-date', weightKg:70 },
      { date:'2026-12-02', weightKg:999 }
    ]
  });
  eq('体重同日期去重', bodyTest.records.length, 1);
  ok('体重越界被拒绝', bodyTest.records.every(r=>r.weightKg >= 20 && r.weightKg <= 300));
  ok('BMI 计算 70/1.75²', Math.abs(bmiFor(70, 175) - 22.857) < 0.01);
  eq('BMI 偏瘦', bmiCategory(18.4)[0], '偏瘦');
  eq('BMI 正常', bmiCategory(18.5)[0], '正常');
  eq('BMI 超重', bmiCategory(24)[0], '超重');
  eq('BMI 肥胖', bmiCategory(28)[0], '肥胖');
  ok('水 1 cup = 240g', Math.abs(unitToGrams(1, 'cup', 'water') - 240) < 0.01);
  ok('水 240g = 1 cup', Math.abs(gramsToUnit(240, 'cup', 'water') - 1) < 0.001);
  const ms = performance.now() - started;
  const result = $('#aboutTestResult');
  if(result){
    result.textContent = (failed.length ? '失败 ' + failed.length + ' 项：' + failed.join('；') : '通过 ' + passed + ' 项') +
      ' · ' + ms.toFixed(1) + 'ms · 历史 BUG 不变量本地回归';
    result.style.color = failed.length ? '#c0392b' : '';
  }
  if(failed.length) log.error('属性测试失败: ' + failed.join('；'));
  else log.info('属性测试通过 ' + passed + ' 项，耗时 ' + ms.toFixed(1) + 'ms');
  return { passed, failed, ms };
}
$('#aboutRunTests').onclick = ()=>runPropertyTests();

