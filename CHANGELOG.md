# 更新记录

## v3.184 — 2027-01-01

- **液态玻璃启动模式**：设置 → 外观 → 启动模式新增「经典 / 液态玻璃」选项与即时预览；启动时展示玻璃卡片、流动光斑、高光扫过和进度条，应用初始化或 IndexedDB 水合完成后淡出；内置最短展示 620ms、淡出 420ms 与 8 秒兜底收起，避免异常时卡在启动遮罩。
- **启动模式体验与降级**：首屏提前读取本地配置避免经典/液态玻璃模式闪烁；深色主题同步适配，性能模式「流畅优先」关闭模糊/流光动画，遵循 `prefers-reduced-motion`，新增文案保持本地设置不改变备份格式。
- **全局 UI 美化**：统一暖陶纸感背景、卡片/按钮/输入框/胶囊标签/弹窗/提示条/设置页标签的圆角、描边、阴影、内高光和焦点环；重做菜谱书库入口与菜品封面占位层次；移动端筛选栏从被挤压的 18px 下拉修复为可读三列（390px 宽实测 116px/项），桌面端筛选合并为单行四列。
- **回归与质量核查**：新增 `tests/liquid-glass-launch-test.mjs`（20 项静态与行为断言）覆盖启动、最短展示、淡出、8 秒兜底、预览回退、减少动态效果与首屏配置容错；Chromium 本地静态服务实测 360/390/430/768/1280 五档宽度浅色/深色均无横向溢出，低性能模式阴影与毛玻璃按预期关闭；属性测试 6/6 套件 23,523 条断言、`code_audit.py --check`、`ci_check.py` 与版本相关回归全部通过。版本 3.184（versionCode 201）。

## v3.183 — 2026-12-31

- **搜索热路径二次优化**：`search-utils.js` 为 `expandTerms()` 的默认别名扩展结果增加有界缓存（2000 条上限，命中时返回副本保持调用方隔离），避免无命中查询重复构造集合、合并默认别名并反复归一化；性能基线 `search.score(1000 菜品 × 7 查询)` 从 v3.182 的约 92ms 再降至约 58ms。
- **稳定性与诊断**：`backup-domain.js` 中备份配置读取、备份历史更新、完整备份历史写入、恢复后媒体缺失扫描 4 处静默失败改为 `reportMenuError('backup-domain', error)` 结构化错误日志，保留原有降级行为不中断备份/恢复流程。
- **回归与质量核查**：属性测试新增 `expandTerms` 缓存结果隔离/自定义别名断言与库存 `ensure()` 外部替换数组、追加原始条目、同长度新数组迁移断言，当前 6/6 套件共 23,523 条断言通过；`code_audit.py --check` 与 `ci_check.py` 通过；复核现有 APK/EXE 体积优化链继续生效且未发现可安全删除的额外组件。版本 3.183（versionCode 200）。

## v3.182 — 2026-12-31

- **搜索性能优化**：为归一化、拼音首字母/全拼与默认别名规则增加有界缓存（2000 条上限），按查询词预筛选别名规则；中文模糊匹配改为带提前退出的有界编辑距离计算，补充同长单字符容差与单字符增删快速路径，并去除重复模糊匹配调用。基准 `search.score(1000 菜品 × 7 查询)` 由 653.63ms 降至约 90ms（约 7 倍提升）。
- **库存与食材解析优化**：库存 `ensure()` 增加数组长度迁移标记，避免每次查询/增删都全量扫描并重建库存数组，`inventory.add(1000 batches)` 由 1470.21ms 降至约 288ms（约 5 倍提升）；食材解析合并空白归一化步骤、缓存高频正则并去除重复 trim，`ingredient.parse(1000 lines)` 由 54.5ms 降至约 49ms，`ingredient.merge(1000 items)` 由 24.39ms 降至约 21ms。
- **回归与基线**：属性测试扩展到 6 个套件（共享同步安全/备份加密/单位换算/食材解析/库存 FIFO/搜索工具，共 23,518 条断言）并加入性能基线脚本与结果文件；`code_audit.py --check` 通过。版本 3.182（versionCode 199）。

## v3.181 — 2026-12-31

- **修复用量解析负数缺陷**：`kitchen-units.js` 的 `parseAmount()` 此前会把 `-1 g` 解析为 `1 g`，现拒绝负号开头的输入并返回散装/无效结果，避免负库存与错误扣减。
- **属性测试体系**：新增 5 个属性测试套件（同步安全/备份加密/食材解析/单位换算/库存 FIFO），覆盖时钟偏移边界、加解密往返与篡改拒绝、解析上限与去重、单位换算往返、FIFO 过期跳过与撤销幂等，共 15,650 条断言全部通过；新增 `tests/run-property-tests.mjs` 统一入口。

## v3.180 — 2026-12-30

- **模块化深度拆分**：`app-core.js` 拆为 10 个核心模块，`MainActivity` 拆出更新与语言辅助类，`stats-plan.js`、`dish-crud.js`、`backup-domain.js`、`book-module.js`、`menu-modules.js`、`potato-game.js`、`kitchen-v4.js`、`LocalServer.java`、`PlayerActivity.java`、`NativeMigrationManager.java` 均按职责拆分为独立模块，并同步更新预算、checkJs 与回归测试聚合读取。
- **运行与回归校验**：完成 typecheck、静态门禁与无头回归修复，保持 `ci_check.py`、`code_audit.py --check`、`check_static_gates.py` 与原生 i18n 审计通过。

## v3.179 — 2026-12-29

- **结构化错误模型与报错文档**：新增 `android/app/assets/js/error-report.js`（预算 360 行，纳入 checkJs/类型声明/首页加载），提供错误分类（storage/backup/network/sync/media/book/import/permission/ui/crypto/runtime）、严重级别、稳定指纹 `ERR-xxxxxxxx`、cause/AggregateError 链归一化、30 条持久化面包屑、按指纹去重分组与统计；`core-utils.js` 的 `reportMenuError` 输出指纹/分类/级别/错误码/原因链/面包屑并改进堆栈来源解析（优先取 `at` 帧 URL，避免消息内 URL 误判），保留 2.5 秒节流与来源定位。
- **全局错误覆盖更全面**：`app-core.js` 的资源加载错误改为 `resource.error`（记录标签/URL/来源定位），新增 `securitypolicyviolation`（CSP 拦截）监听，`window.onerror`/`unhandledrejection` 统一走结构化上报；`safeRun` 先记录操作面包屑并在 finally 恢复 currentAction；普通日志/页面切换也写入面包屑。
- **错误日志 UI 与导出**：错误历史面板顶部展示「分组 / 发生次数 / 最近 24h / 分类统计」，详情可展开分类与级别、指纹、错误码、cause 链、上下文 `ctx_*` 与最近 6 条面包屑；日志 JSON 导出升级 `schemaVersion: 3`，增加 `environment/environmentSummary/errorSummary/errorGroups/breadcrumbs/crashLog/storage/stateCounts`；新增「导出」按钮生成脱敏 Markdown 错误报告（错误分组、最近错误详情、面包屑、最近日志、原生崩溃日志），`diagnostics.js` 同步加入 errorHistory/errorGroups/markdown 报告。
- **Android 崩溃归档增强**：`CrashReporter.java` 写入 `reportSchema=3`、ISO 时间、时区/语言、进程与系统内存、显示信息、WebView 包版本、异常/根因/cause/suppressed 链与 32KB 上限；新增 `crash-history.txt` 多次崩溃摘要归档并合并到诊断导出，`sanitize` 补充 sk-/api-key/magnet/Windows 与 Android 路径脱敏；`MainActivity` 将 WebView 渲染进程崩溃写入归档（`recordRendererCrash`）。
- **桌面端错误上报增强**：`desktop/errors.js` 增加错误分类、稳定指纹、cause 链、敏感信息脱敏与最近 50 条错误快照（`getRecentErrors`），保持节流与 toast 通知不变；行数预算由 45 调整为 60 并同步测试。
- **本机构建实测**：Android universal APK 13,294,458 B（较 v3.178 +12,359 B / +0.09%）、arm64 8,071,981 B（+8,263 B）、armv7 7,301,935 B（+8,263 B），均已通过 v2/v3 签名、zipalign 与 `verify-apk-raw-assets.mjs` 85 个 assets 校验；体积增量来自结构化错误模块、i18n 新增 14 条 7 语言文案与错误报告 Markdown 生成逻辑，无重复打包资源。
- **i18n 与回归**：新增 14 条错误报告/日志文案 7 语言人工校对并重建自动字典（manual-overrides 1092，自动字典 3604/3604，Brotli 合计仍低于 317KB）；`tests/feat-v3170-test.mjs` 与 `tests/sim-device/feat-v3170-3170.mjs` 增加 v3.179 静态/无头回归（模块接线、分类/指纹/cause/Markdown/CSP/原生崩溃/桌面上报）；更新真机验收清单/矩阵/隐私说明；版本 3.179（versionCode 196）。

## v3.178 — 2026-12-29

- **APK/EXE 文本资源注释剥离（功能/语义/行列号不变）**：`scripts/pack_apk.py` 在 Brotli quality=11 预压缩前把 `assets/` 下 JS/CSS/HTML 注释替换为等长空白（保留 `\r/\n`，堆栈行号与列号不变、token 间距不变），保留含 copyright/license/spdx 等字样的许可证注释；JS 由 `scripts/strip_comments_lib.cjs` + `scripts/strip_js_comments.mjs` 使用 `acorn 8.19.2` 精确解析 script/module 注释区间，解析失败/Node 或 acorn 缺失/`MENU_APK_STRIP_COMMENTS=0` 时自动保持原样，不阻断构建；CSS `/* */` 与 HTML `<!-- -->` 使用保守正则等长替换；77 个 JS 资源中 76 个成功剥离并通过逐文件 token 流一致校验，APK 文本资源 Brotli 合计再省约 24.4KB（JS 23.5KB + CSS 0.8KB + HTML 0.1KB）。Windows `desktop/after-pack.js` 在便携 EXE 7z 压缩前同步处理 `resources/assets` 下 JS/CSS/HTML，缺少 acorn 时静默跳过；Release 的 apk、apk-repro、desktop 任务新增根目录 `npm ci` 以固定安装 Node 依赖。
- **构建期 PNG 无损转 WebP**：新增 `scripts/prepare_webp_res.py`（Pillow 13.0.0，`lossless=True, quality=100, method=6, exact=True`），`android/build-linux.sh` 与 `android/ci-build.sh` 在 aapt2 compile 前把源 `android/app/res/mipmap-xxxhdpi/ic_launcher.png`、`ic_launcher_foreground.png`（22,326 B）无损转成临时 res 目录中的 `.webp`（9,694 B，-12,632 B / -56.6%，RGBA 逐像素一致），源 PNG 保留在仓库供直接查看与 Gradle 构建；`AndroidManifest.xml` 与 `mipmap-anydpi-v26/ic_launcher.xml` 资源名和 adaptive 引用不变，低密度目录仍保持裁剪；Release apk/apk-repro 与 CI android-gate 固定安装 Pillow 13.0.0。
- **i18n 共享 key 表分组排序**：`scripts/build_i18n_auto.py` 将 union keys 由 `(len, key)` 改为按 `(英文译文, key)` 分组排序（key 集合与 3592×7 译文内容不变，仅索引重排），8 个 i18n 文件 Brotli 合计 318,171→314,211 B（-3,960 B），其中 en -1,886 B、es -633 B、de -696 B、fr -509 B、ru -409 B。
- **Zopfli 迭代提升**：`scripts/pack_apk.py` 默认 `MENU_APK_ZOPFLI_ITER` 由 3 提至 8（仍可由环境变量覆盖），确定性构建不变，APK 压缩再省约 4KB（含 dex/native lib 等）。
- **实测与验收**：本机 v3.178 构建 APK universal 13,282,099 B（较 v3.177 13,327,153 B 减少 45,054 B / -0.34%）、arm64 8,063,718 B（-40,958 B / -0.51%）、armv7 7,293,672 B（-40,958 B / -0.56%）；v2/v3 签名、zipalign、`verify-apk-raw-assets.mjs`、权限审计与 81 个 Brotli 文本资源解压校验通过；剥离后 77 个 JS 逐文件 token 流一致、行数一致，CSS/HTML 行数一致。Windows 便携 EXE 由 Actions 干净构建并在打包时剥离资源注释，体积以 Release 页 `SHA256SUMS.txt` 记录为准。
- **回归与文档**：新增 `tests/feat-v3178-test.mjs`（构建期 WebP 转换脚本与逐像素一致校验/源 PNG 保留、pack_apk 注释剥离接线与 acorn 依赖、注释剥离脚本等长布局/许可证保留/token 流行为、i18n 排序与 Brotli 阈值、Release 构建链/版本文档），接入 CI 与 Release；更新真机验收清单/矩阵/隐私说明；版本 3.178（versionCode 195）。

## v3.177 — 2026-12-29

- **多语言共享中文 key 表**：`scripts/build_i18n_auto.py` 生成 `android/app/assets/js/i18n-auto-keys.js`（3,574 个共享中文 key）与 7 个纯译文数组语言文件（`__menuAutoI18nValues`，缺失译文用 `null`），`i18n-auto.js` 首屏非中文用 `document.write` 先加载 keys 再加载对应语言数组、动态切换先 `ensureKeys` 再注入语言脚本并保持 `__menuLoadAutoI18n` API 兼容；`scripts/i18n_audit.py` 支持新格式并校验 keys 标记；同一 7 语言翻译经 Brotli q11 后 517,986→319,448 字节（-198,538 B，-38.3%），全语言键覆盖与人工校对条数不变。
- **字体子集二次裁剪**：`scripts/subset_fonts.py` 将 OpenType 布局特性收窄为 `kern,ccmp,mark,mkmk`（去掉会把各地区变体全部带入的 `locl` 与 `liga`），cmap 仍覆盖全部界面文本；`noto-sans-sc.woff2` 385,740→231,016 B（-40.1%），`lxgw-wen-kai.woff2` 344,072→342,740 B（-0.4%），合计 573,756 B，再省 156,056 B。
- **APK 原生库剥离非加载符号节**：`scripts/pack_apk.py` 新增 `strip_elf_symbols()`，仅删除非 ALLOC 且不在任何程序头文件范围内的 `.symtab`/`.strtab`/`.comment`，保留 PT_LOAD/PT_DYNAMIC/动态符号表/ARM 属性等，异常 ELF 原样回退；`libtorrent4j.so` arm64 15,883,152→15,840,832 B、armv7 13,734,884→13,702,244 B，Zopfli 后 universal 约再省 16.9KB；不改变 `.so` 运行内容与 JNI 行为。
- **实测与验收**：Android universal APK 13,695,720→13,327,153 B（-368,567 B，-2.69%），arm64 8,465,051→8,104,676 B（-360,375 B，-4.26%），armv7 7,699,101→7,334,630 B（-364,471 B，-4.73%）；Windows 便携 EXE 本机实测 98,970,866 B（较 v3.176 本地构建 99,179,716 B 减少 208,850 B / -0.21%，较 v3.176 发布版 99,174,769 B 减少 203,903 B）；APK v2/v3 签名、zipalign、`verify-apk-raw-assets.mjs`、权限审计与 81 个 Brotli 文本资源逐项解压比对全部通过，桌面 `win-unpacked` 与便携 EXE `--smoke-test` 均 `ok=true`（v3.177，未改业务逻辑/权限）。
- **回归与文档**：新增 `tests/feat-v3177-test.mjs`（共享 key 表/审计/字体体积阈值/ELF 符号剥离/版本文档与 CI 接线）与 `tests/sim-device/feat-v3177-3177.mjs`（英文首屏 keys+译文顺序加载、已加载 keys 后切日语、中文首屏不加载 keys），接入 `tests/run-headless-tests.mjs`、CI 与 Release；同步更新 `tests/lib/i18n-auto.mjs` 与 v3.164–v3.176 相关 i18n 断言；更新真机验收清单/矩阵/隐私说明；版本 3.177（versionCode 194）。

## v3.176 — 2026-12-28

- **优化食材分类逻辑**：新增 `android/app/assets/js/ingredient-classifier.js`（预算 180 行，纳入 checkJs/类型声明/首页加载），由旧版按组顺序 `includes` 改为“最长词优先 + 精确词表 + 后缀兜底 + 统一归一化”。修正 `花椒/胡椒/花椒粉/胡椒粉` 被归蔬菜、`黄油/奶油/奶酪` 被归肉类、`牛油` 与 `牛油果` 混淆、`番茄酱/辣椒酱/辣椒油/蚝油/鱼露` 被归蔬菜或肉类、`小米椒` 被小米截胡、`鸡油菌/羊肚菌` 被鸡/羊截胡、`紫菜/海带/腐竹/木耳/红枣/枸杞` 干货保质期过短等问题；`stats-plan.js` 的 `shopCategory`/`shopGroupName` 委托分类器，购物清单分组、库存采购默认保质期（`MenuGrowth.shelfDaysFor`）与价格历史分组同步受益。
- **Android APK Brotli 文本资源预压缩**：`scripts/pack_apk.py` 对 `assets/` 下 `.html/.js/.css/.json/.txt/.svg` 逐项以 Brotli quality=11 预压缩并改为 stored（仅当小于原 ZIP 压缩大小时替换），写入 `assets/__brotli__` 标记；`LocalServer.java` 首次请求缓存标记检测结果，仅对标记存在且匹配扩展名的资源返回 `Content-Encoding: br` 与 `Vary: Accept-Encoding`，无标记（如 `ci-build.sh` 的 CI APK）或不支持的条目仍返回原内容；Release apk/apk-repro 作业同步安装 `brotli==1.2.1`。
- **字体子集二次裁剪**：`scripts/subset_fonts.py` 跳过只含内部词表的 `ingredient-classifier.js`（避免约 166 个未显示字形撑大字体），OpenType 特性限定为横排常用的 `kern,liga,locl,ccmp,mark,mkmk` 并移除未使用的 `BASE/VORG/vhea/vmtx` 表；`noto-sans-sc.woff2` 425,732→385,740 字节，`lxgw-wen-kai.woff2` 368,772→344,072 字节，合计 -64,692 字节（-8.1%），字体渲染保持横排中英文与标点特性。
- **Windows EXE 去除未用组件**：新增 `desktop/after-pack.js` 并配置 `build.afterPack`，Windows 打包完成后删除仅用于 WebGPU/WebNN D3D12 着色器编译的 `dxcompiler.dll`（win-unpacked 约 24.6MB）以及无 `app.asar` 时才兜底的 `resources/default_app.asar`；实测删除后 WebGL 仍为 `ANGLE (NVIDIA ... Direct3D11 vs_5_0 ps_5_0, D3D11)` 硬件渲染、`--smoke-test` 通过；9 个界面语言包、业务资源、`vk_swiftshader` 软件回退与许可证文件不删。
- **回归与文档**：新增 `tests/feat-v3176-test.mjs`（分类器 100+ 样例/歧义修正/兜底层级/打包与字体/afterPack/版本文档断言）与 `tests/sim-device/feat-v3176-3176.mjs`（浏览器内分类与保质期联动），接入 `tests/run-headless-tests.mjs`、CI 与 Release；更新真机验收清单/矩阵/隐私说明；版本 3.176（versionCode 193）。

## v3.175 — 2026-12-28

- **APK 极限体积优化（行为/资源零删减）**：Android 新增 `android/r8.pro`，`build-linux.sh`/`build.ps1`/`ci-build.sh` 优先调用 build-tools 自带 R8 收缩未使用类并保留 `SourceFile,LineNumberTable`、`RuntimeVisibleAnnotations,AnnotationDefault,Signature,Exceptions,InnerClasses,EnclosingMethod`、`com.dsh.menu.**`、`org.libtorrent4j.**`、`com.google.zxing.**` names、`@JavascriptInterface` 方法注解与 enum `values()/valueOf()`（修复 R8 下 ZXing `EnumMap` 反射 NPE），无 R8 环境回退 d8；新增 `scripts/pack_apk.py` 固定 1980-01-01 时间戳并用 Zopfli（无 zopfli 自动回退 zlib 9）确定性重压缩 dex/so/assets/stored 条目；`apksigner` 关闭 v1 签名（minSdk 24 使用 v2/v3，删除 3 个 `META-INF` 条目）；启动图标仅保留 `mipmap-xxxhdpi` 与 `mipmap-anydpi-v26`；实测 arm64 APK 9,182,597→约8.68MB（-5.50%）、armv7 8,392,071→约7.91MB（-5.77%）、universal 14,605,778→约13.91MB（-4.77%）。
- **Windows EXE 体积优化**：`desktop/package.json` 设置 `compression: "maximum"` 与 `electronLanguages` 白名单（zh-CN/zh-TW/en-US/ja/ko/de/fr/es/ru），移除 46 个未使用的 Chromium locale 资源，功能/语言与业务资源不变；实测 EXE 112,229,101→约105.5MB（本地实测 105,493,794，约 -6.00%）。
- **构建与发布一致性**：`requirements-dev.txt` 固定 `zopfli==0.4.3`，`.github/workflows/release.yml` 的 apk/apk-repro 作业安装同一版本保证本地/CI 可复现字节一致；新增 `tests/feat-v3175-test.mjs` 守卫 R8/打包/签名/语言清单配置并接入 CI/Release；版本 3.175（versionCode 192）。

## v3.174 — 2026-12-28

- **修复阅读器放大/翻页底部遮挡**：`book-reader.js` 的 `paginateReader()` 先调用 `applyReaderSettings()` 让 `.page-mode` 与页脚先占位，再读取 `#readerContent` 可用高度；`readerUsableMetrics()` 预留 `READER_PAGE_BOTTOM_SAFETY = 8px` 底部安全区，DOM 测量元素同步使用实际 `font-family`/`line-height`；覆盖保存大字打开、滚动切分页、翻页/窗口变化等场景。
- **超长书按行分块不裁切**：删除固定字符估算（此前 28 号字会被 `Math.max(180, …)` 强制塞入 180 字导致溢出），新增 `paginateReaderByChunks()` 以实际可用行数与全角保守列宽逐页切分原始文本，`.reader-chunk` 使用 `white-space:pre-wrap` 平铺渲染；`chunkStarts` 映射目录跳页，`pageTexts` 保留原文可拼接完整校验；支持 14–28 号字不裁切。
- **滚动翻页模式**：分页/滚动切换按钮文案改为「滚动翻页 / 分页」，切换时 toast 提示；滚动模式使用原生纵向滑动（`touch-action:pan-y`、`-webkit-overflow-scrolling:touch`、底部 30px 留白），放大字号保留 `scrollTop`，分页模式放大按比例锚定原页，切回分页 `scrollTop=0` 且页脚恢复；新增 4 条文案 7 语言人工校对（manual-overrides 1076，自动字典 3622/3622）。
- **回归与发布**：新增 `tests/feat-v3174-test.mjs` 与 `tests/sim-device/feat-v3174-3174.mjs`（5 项：超大书 18/28 号采样不裁切、目录跳页、22 号小书不裁切、滚动模式位置保持与切回分页）并接入 `tests/run-headless-tests.mjs`、CI 与 Release；版本 3.174（versionCode 191）。

## v3.173 — 2026-12-28

- **修复 PDF 阅读后退出提示“没有正文/正文缺失”**：`state-migration.js` 的 `migrateAndValidate()` 每次启动/水合重建 `books` 时只保留旧的 11 个字段，丢失 `kind/pdfId/pageCount/failedPages/pageBase/saveName/extracted/readOnly/missingContent/convertFormat/convertedAt`，导致 PDF 图片书籍重载后被当成文本书；现按 `kind === 'pdf-images'` 且 `pdfId` 合法保留 PDF 类型、规范化 `pageBase`/`pageCount`（上限 5000）/`failedPages` 并清除旧的 `missingContent`，同时保留文本 `saveName`、`convertFormat`、`convertedAt`；`books` 保留上限由 100 提升到 500（与扫描文件夹 200 本上限兼容），`capHydratedState()` 同步。
- **阅读器显示不全修复 + 目录 + 滑动翻页**：阅读器从 `book-module.js` 拆到 `book-reader.js`（505/540 行）；文本分页改为 `paginateReaderByDom()` 隐藏 `.reader-content` 按真实容器宽度/字体/行高逐块测量，超长块二分查找最大可容纳字符，保存 `pages` HTML 与 `pageTexts` 纯文本，确保每页不溢出且全文不丢字（超 12 万字符才退回保守分块）；新增 `extractBookToc()` 识别 Markdown `#/##/###` 与“第X章/节/回/卷/篇/集、序言/前言/后记/附录、Chapter N”章节行，阅读器工具栏新增「目录」按钮与目录面板，`jumpToToc()` 可跳到对应页并自动关闭；`readerHandleSwipe(dx,dy)` 支持上/下滑（|dy|>55）与左/右滑（|dx|>55）翻页，`wheel` 支持上下滚轮翻页（320ms 节流），方向键/PageUp/PageDown/空格/Escape 均可操作，PDF 图片书籍目录显示明确空态。
- **每本书单独设置存储转换格式（TXT 纯文本）**：`book-module.js` 新增 `BOOK_CONVERT_FORMATS`、`normalizeBookConvertFormat()`、`convertBookStorageFormat()`、`promptBookConvertFormat()`；书库每本非 PDF 书新增「转换格式」按钮，按书名输入 `txt` 后将正文规范换行并写入 `books` 目录（`PlatformBridge.saveFileQuiet`/`saveFileEx`），持久化 `convertFormat:'txt'`、`convertedAt`、`contentSize` 与 `saveName`；不支持的格式与 PDF 图片书籍明确拒绝并提示；导入书籍时同步写入 `convertFormat:'txt'`。
- **冷启动性能与模块拆分**：`storage-layer.js` 的 IndexedDB 分层阈值由 3MB 下调到 1MB，新增 `idbGetRecords()` 在单个 readonly 事务批量取回全部 domain chunk 后再并行校验水合，减少冷启动逐个往返；`TimeUtil` 从 `core-utils.js` 拆到 `time-utils.js`（55/80 行，core-utils 207/220），WebDAV 段从 `backup-domain.js` 拆到 `backup-webdav.js`（305/360 行，backup-domain 1056/1100），`types/menu-globals-core.d.ts`、`tsconfig.core.checkjs.json`、`scripts/code_audit.py`、`scripts/release_audit.py` 同步；新增 8 条文案 7 语言人工校对并重建自动字典（manual-overrides 1072，自动字典 3621/3621）；新增 `tests/feat-v3173-test.mjs` 与 `tests/sim-device/feat-v3173-3173.mjs`（10/10）并接入 CI/Release；版本 3.173（versionCode 190）。

## v3.172 — 2026-12-28

- **书库文件夹扫描性能与内存优化（Android + Windows）**：Android `NativeBookScanner` 新增 512KB 分块读取 `readChunk` 与 `MainActivity.readBookScanChunk` 桥接，前端 `book-scan.js` 按块读取并逐块拼接（每块让出事件循环、校验 offset/大小），单本 50MB 不再整本 base64 复制，旧 `readBookScanFile` 保留回退；桌面 `desktop/books.js` 新增 `readBookScanChunk`（fs.promises 定位读取、512KB 上限、越界返回空串）并经 preload/ipc 接线。
- **扫描进度、提前停止与静默入库**：Android 扫描器与桌面目录遍历统一加入 5000 条目上限、200 本上限后提前停止递归、跳过符号链接、150ms 节流进度回调 `onNativeBookScanProgress`，扫描按钮实时显示「正在扫描文件夹… N 本」；超限/条目过多给出明确提示并清理暂存。Android 新增 `saveFileQuiet` 桥接与 `PlatformBridge.saveFileQuiet` 包装，批量扫描 silent 导入不再逐本弹出“已保存”对话框，单本导入仍走 `saveFileEx`。
- **PDF 导入防重入、取消与超时保护**：书库页 PDF 导入按钮导入中禁用并加守卫，渲染阶段显示「取消 PDF 导入」按钮调用原生取消；桌面端 PDF 渲染子进程增加 15 分钟超时保护并清理输出目录、回调明确错误；取消/错误回调统一释放按钮与进度提示。
- **多语言、门禁与回归**：新增 7 条文案（manual-overrides 1044→1051，7 语言全覆盖，自动字典 3604/3604）；新增 `tests/feat-v3172-test.mjs` 与 `tests/sim-device/feat-v3172-3172.mjs` 并接入 CI/Release 工作流；版本 3.172（versionCode 189）。

## v3.171 — 2026-12-27

- **份量换算一致性修复**：`kitchen-v4.js` 的 `dishCost`、`dishNutrition`、`afterCook` 统一以菜谱基准份量 `dish.servings` 为分母，`defaultServings` 仅作为目标份量回退；修正调整份量后总成本不缩放、每份营养被摊薄、库存按错误份数扣减的问题；`weekShortage` 按份数比例缩放并把克/千克/斤与毫升/升归一到 g/ml 后合并扣减库存。
- **成本输入与草稿恢复健壮性**：成本输入改为文本 + decimal 键盘，接受 `12.` 中间态并在失焦时校验恢复；`normalizeCost`/`keepCost`/`validateDish`/`cleanCost` 拒绝布尔值、数组、十六进制与科学计数法；编辑台成本合计按表单基准份量计算；自动保存草稿优先读取编辑台规范成本，并保存 `editId` 与磁盘视频引用，崩溃恢复以编辑模式打开原菜品，避免丢失成本或另存为重复菜品。
- **扫描文件夹添加书籍（Android + Windows）**：Android 新增 `NativeBookScanner.java`（SAF 选目录、递归 8 层、最多 200 本、单本 50MB，支持 TXT/MD/JSON/DOCX/EPUB/ODT/RTF/HTML，PDF 单独计数提示）；桌面新增 `desktop/books.js` 与 IPC/preload 方法实现同协议扫描；前端新增 `book-scan.js` 与书库页「扫描文件夹添加书籍」按钮，逐本读取、去重并复用现有导入器，汇总新增/重复/失败及跳过原因。
- **修复 Android 无法添加 PDF 菜谱**：`MainActivity` 的 `onActivityResult` 请求码冲突导致 PDF 选择结果被恢复目录分支截胡，现分配唯一请求码（PDF 1013、云备份 1014、通知 1023、文件夹扫描 1022）；PDF 选择失败/取消补齐 `onNativePdfImportError` / `onNativePdfImportCancelled` 回调，前端关闭进度提示并提示原因。
- **Windows 桌面端 PDF 逐页渲染导入**：新增 `desktop/pdf-render.ps1`（Windows PowerShell 5.1 + WinRT `Windows.Data.Pdf` 逐页输出 JPEG，UTF-8 BOM）并纳入 extraResources；`books.js` 负责选择、进度、取消、失败清理与完成回调。
- **多语言、门禁与回归**：新增 59 条文案 7 语言人工校对（manual-overrides 985→1044，自动字典 3598/3598）；新增 6 条原生文案迁入 8 套 `strings.xml`，原生硬编码保持 314；新文件纳入行数预算（`book-scan.js` 170、`NativeBookScanner.java` 260、`desktop/books.js` 260）；新增 `tests/feat-v3171-test.mjs` 与 `tests/sim-device/feat-v3171-3171.mjs` 并接入 CI/Release 工作流；版本 3.171（versionCode 188）。

## v3.170 — 2026-12-27

- **修复厨房成本面板重入崩溃**：`kitchen-v4.js` 的 `injectDetailExtras` 在输入单价后按 Enter 会移除当前聚焦输入框，触发 blur/change 二次进入并抛 `NotFoundError: remove ... no longer a child`；现改为安全清理全部旧 `#dKitchenExtras`（检查 `parentNode`）并加 `detailPriceApplying` 重入保护，移除期间二次回调直接忽略，异常走 `reportMenuError`，重绘后只保留一个面板。
- **菜品编辑逐项食材成本**：新增 `ingredient-editor.js`（预算 170 行，纳入 checkJs/预算门禁），编辑弹窗每个食材行提供「成本 ¥」数字输入与“自动”占位（留空沿用库存单价自动计算，填写 0～999999.99 按整项覆盖，最多两位小数）；实时刷新 `#ingCostSummary` 合计/未定价/单位不匹配/份量不明，非法值失焦恢复并 toast，输入变更进入草稿自动保存；`MenuInventory.dishCost` 优先使用手动成本并按份量比例换算。
- **成本字段全链路保留**：`ingredient-parser.js` 合并时保留已有 `cost`，`state-migration.js` 校验 0～999999.99，`menu-pack.js` 导出/导入保留，`draft-extras.js` 草稿抓取新行 DOM 时读取成本；`dish-crud.js` 食材行渲染委托新模块，移除食材也进入草稿保存。
- **报错日志逻辑与详情增强**：`reportMenuError` 改为写入 `error` 级日志与错误历史（同时更新 `PERF.errors`），新增来源位置解析（file:line:col）、错误名/消息/1600 字堆栈、页面、操作、hash、版本、ISO 时间、重复次数（2.5 秒节流并统计抑制次数）与可选上下文 `context`（`ctx_*`）；修正错误的 `window.reportError = reportError` 自引用为 `window.reportMenuError`；全局 `window.onerror` / `unhandledrejection` 同样记录完整字段。
- **报错日志 UI 与导出**：数据页错误历史每条显示作用域/来源/页面/操作/次数标签和「查看详情」折叠区（错误名、版本、hash、ISO 时间、堆栈）；普通日志同步显示标签；复制日志附带 scope/source/重复次数/堆栈，JSON 导出升级 schemaVersion 2 并包含 summary、perf、完整 errorHistory。
- **i18n 与回归**：新增 12 条成本/错误日志文案的 7 语言人工校对（manual-overrides 973→985），自动字典覆盖 3566/3566；新增 `tests/feat-v3170-test.mjs` 与 `tests/sim-device/feat-v3170-3170.mjs`（食材成本编辑/校验/保存/份量换算、Enter 重入回归、详细错误日志与面板渲染），接入 CI 与发布工作流；版本 3.170（versionCode 187）。

## v3.169 — 2026-12-27

- **食材文字一键识别并添加**：菜品编辑弹窗食材区新增多行文本框与「一键识别并添加」按钮（支持 Ctrl/Cmd+Enter）；粘贴菜谱食材段或多行文字后自动拆分出食材名称与数量，渲染到当前食材列表，并随菜品一起保存；已存在同名食材且用量为空时自动补全，重复项跳过，最多 50 条并提示超限数量。
- **共享解析器**：新增 `android/app/assets/js/ingredient-parser.js`（298 行，纳入 360 行预算与 checkJs），支持换行/逗号/顿号/分号/竖线/列表序号/项目符号、冒号、括号备注、前后缀用量（如 `500g牛肉`、`2个鸡蛋`）、分数/范围/中文数字/半单位、常见中英文单位与「葱、姜、蒜各适量 / 盐和胡椒各少许 / 番茄、鸡蛋各2个」共享用量；自动跳过纯步骤行并去除分组标题；`recipe-import.js` 与 `menu-v3114.js`（含 OCR 菜谱导入）复用同一解析器。
- **多语言**：新增 6 条界面与 toast 文案的 7 语言人工校对（`manual-overrides.json` 967→973），重建自动字典覆盖 3554/3554 keys，质量门禁 0 回退。
- **预算说明**：`about-module.js` 因 `APP_CHANGELOG` 追加 v3.169 条目为 763 行，预算由 760 调整至 800（仅版本日志数据增长，无业务逻辑）。
- **回归与发布**：新增 `tests/feat-v3169-test.mjs`（纯解析/合并/接线/i18n/门禁契约）与 `tests/sim-device/feat-v3169-3169.mjs`（弹窗真实交互与保存落库 7 项），接入 CI 与发布工作流；版本 3.169（versionCode 186）。

## v3.168 — 2026-12-27

- **GitHub Actions 升级并固定 SHA**：`actions/checkout` 升 v7、`setup-node` v7、`setup-python` v7、`upload-artifact` v7、`setup-java` v6、`download-artifact` v8、`gradle/actions/setup-gradle` v6.5.0、`android-emulator-runner` v2.9.0，全部固定 40 位 commit SHA，消除 Node 20 弃用警告；`tests/sim-device/feat-v3152-3152.mjs` 同步改为校验固定 SHA。
- **桌面依赖 moderate 告警清零**：保留 `tar: 8.2.1`，新增定向 override `minimatch@9`/`minimatch@10` → `11.0.28` 与 `app-builder-lib.semver` → `7.8.6`；`npm audit` 0/0/0/0/0，且 `glob@7`/`dir-compare` 仍用 minimatch 3.1.5 避免破坏兼容性。
- **空 catch 治理**：新增 `reportMenuError(scope, err, userMessage)`（结构化日志 + 2.5 秒节流 + 可选 toast）与 `desktop/errors.js`；关键媒体/草稿/OCR/备份/局域网/存储/下载模块 181 处 JS 空 catch 改为上报，桌面 73 处全部上报，Android 31 处关键路径改为 `Log.w`；空 catch 基线 498→213（JS 96 / Android 117 / 桌面 0）。
- **i18n 收尾**：`strings.xml` 新增 77 条（136→213，默认 + 7 语言全覆盖），迁移 MainActivity 更新/安装包校验/文件与图片错误、NativeStorageLayout 目录与保存位置标签、NativeImageImportManager、NativeBackupBridge、NativeDownloadManager、NativeAlarmManager、NativeMediaActions、NativeP2PManager；原生硬编码 419→314；WebView `manual-overrides.json` 917→967 条（新增 50 条高频按钮/错误/媒体/备份/同步/搜索文案 7 语言），自动字典重建覆盖 3548/3548。
- **预算文件拆分**：`settings-registry.js` 129→86 行（预算 160→100），静态 TABS/PAGES 拆入 `settings-registry-data.js`（51 行，预算 80）并保持在 registry 前加载；`desktop/main.js` 221→187 行（预算 260→200），托盘/开机自启/全局快捷键拆入 `desktop/shell.js`（56 行，预算 70），结构化错误上报拆入 `desktop/errors.js`（预算 45），两文件加入打包清单与 `ci_check`。
- **回归**：新增 `tests/feat-v3168-test.mjs` 与 `tests/sim-device/feat-v3168-3168.mjs`，接入 CI 与发布工作流；版本 3.168（versionCode 185）。

## v3.167 — 2026-12-26

- **发布防篡改**：`release.yml` 在发布前用 Ed25519 对 `SHA256SUMS.txt` 签名生成 `SHA256SUMS.txt.sig` 并验签，缺失 `RELEASE_SIGNING_KEY` 直接失败；客户端 `release-signature.js` 内置公钥验签（WebCrypto 优先、TweetNaCl 回退），无签名/验签失败/哈希缺失拒绝更新。
- **字节级可复现构建**：`build-linux.sh` 对追加的 `classes.dex` 与 `libtorrent4j.so` 固定 1980-01-01 时间戳；`release.yml` 新增独立 `apk-repro` 任务从第二个干净 checkout 重建并逐字节比对 SHA-256（`repro-check`）。
- **备份/分享包加密**：新增 `backup-crypto.js`（PBKDF2-SHA256 250k + AES-GCM-256），完整备份、草稿导出/分享、菜谱包导出支持密码加密；恢复/导入前校验密码与 `plainSha256`，错误密码/篡改/短密码拒绝。
- **演练与健康趋势**：新增 `data-health.js`，只读备份恢复演练（条目计数、校验和、媒体 SHA-256、篡改拒绝，最多 20 条历史）；存储健康采样（孤立/缺失/重复/回收站/分类占用、健康分、60 天趋势）支持渲染、导出与清空。
- **HTTPS App Links**：`AndroidManifest.xml` 注册 `autoVerify` HTTPS intent-filter；`NativeDeepLinks`、`app-deep-links.js`、`desktop/deep-link.js` 同步支持 `https://q1283301799-cloud.github.io/menu/...` 并拒绝 query/fragment/userinfo/非443端口/越界 ID；新增 `android/app-links/assetlinks.json` 与 Pages 跳转页。
- **测试隔离与真实基线**：无头 runner 每个 suite 独立浏览器进程 + 独立 profile + 新 CDP 端口；CI 新增 Windows 真实启动 smoke（`desktop/smoke.js` + `desktop-windows-smoke`）与 Android 模拟器性能基线 `tests/android-emulator-perf.mjs`（冷启动、1200 菜品重载、首屏/搜索、JS heap、PSS）。
- **继续拆分**：`timer-core.js`（463 行）从 `app-core.js` 拆出，`app-core.js` 2464/3000；`settings-subnav-dom.js`（139 行）从 `settings-subnav.js` 拆出，主文件 446/600；`NativeStorageBreakdown.java`（231 行）从 `MainActivity.java` 拆出，主类 3484/3750；新模块与 `settings-registry.js` 纳入行数预算/checkJs。
- **i18n 收尾**：补充 v3.167 文案 7 语言人工覆盖，原生可见提示与目录标签迁移到 `strings.xml`，重建自动字典与审计基线。
- **回归**：新增 `tests/sim-device/feat-v3167-3167.mjs` 与 `tests/feat-v3167-test.mjs`，接入 CI/发布工作流。

## v3.166 — 2026-12-26

- **设置模块拆分与预算**：`settings-subnav.js` 934→565 行（预算 600），拆出 `settings-search.js`、`settings-dirty-guard.js`、`settings-share.js`；四个设置模块与 `settings-registry.js` 均登记行数预算并纳入 `tsconfig.core.checkjs.json`。
- **继续拆分大文件**：`app-core.js` 拆出 `appearance-core.js`（图片墙/字体），3260→2930 行，预算 3400→3000；`MainActivity.java` 拆出 `NativeImageImportManager.java`（选图/成果墙导入与压缩），3944→3677 行，预算 4000→3750；`wall-native-3132`、`android-security-3138` 静态测试与 `native-media-actions` javac 探针同步更新。
- **未保存保护与字段校验**：偏好设置、自动备份、媒体管理、导出卡片使用 `autosave` 脏守卫，设备同步/网盘使用 staged 守卫；主机 IP、端口、远端目录字段提供语义化行内错误、`aria-invalid`、错误清除与聚焦；`beforeunload` 拦截、`pagehide` 留痕、下次打开提示上次未保存修改。
- **原生 i18n**：`strings.xml` 38→90 条（新增 52 条，8 套语言 100% 覆盖），迁移所有原生 Dialog/Toast/Notification 与 Player 控件及权限拒绝提示；审计脚本修复跨行误报，硬编码告警 Dialog/Toast/Notification/Widget 归零，剩余 470 条为 Other 类（主要为内部日志与异常文本，非 Dialog/Toast/Notification/Widget）；报告与基线重建。
- **WebView 人工校对**：`manual-overrides.json` 670→720 条（新增 50 条高频按钮、错误提示、媒体/草稿/压缩文案 7 语言），自动字典重建 3467/3467 全语言覆盖。
- **深链扩展**：`menuapp://recipe/<id>`、`menuapp://draft/<id>`、`menuapp://trash` 接入前端（`app-deep-links.js`）、Android（`NativeDeepLinks.java` 严格解析、Manifest host、`MainActivity` 冷/热启动）与桌面（`desktop/deep-link.js`/`main.js`）；拒绝查询参数、fragment、userinfo、多段与越界 ID。
- **设置搜索增强**：`Ctrl/Cmd+K` 与 `/` 全局快捷键、结果按主标签分组、`<mark>` 高亮、无结果“猜你想找”相近建议；新增无头 `feat-settings-guard-deeplink-3166.mjs`（7 项）与静态 `feat-v3166-test.mjs` 并接入 CI/发布工作流。

## v3.165 — 2026-12-25

- **设置注册表与稳定 ID**：新增 `settings-registry.js` 统一登记 37 个设置项（`language`、`theme`、`mediaHub`、`webdav` 等稳定 key）、标题关键词、状态摘要函数与旧 `settings-anchor-*` / 旧卡片 id 别名。子页路由改为 `#settings/<tab>/<稳定key>`；旧链接自动映射并替换为规范 hash，DOM 顺序变化后旧锚点仍可打开；无效 target 回到主标签根页并提示。
- **设置搜索、最近访问与常用置顶**：设置顶部新增搜索框与结果列表，支持中文标题、英文/拼音关键词检索（`theme` / `主题` / `zhuti`）、Enter 打开首条、Esc 清除与无匹配提示；新增最近访问（最多 6 条）与收藏常用置顶（`★`/`常用设置`），支持清除最近记录，保存在 `localStorage` 的 `menu_settings_recent_v1` / `menu_settings_fav_v1`。
- **跨设备深链与分享**：子页返回栏新增收藏、复制应用内链接（`menuapp://settings/<tab>/<key>`）、复制本机链接、系统分享、二维码弹层与在本机打开。Android `AndroidManifest.xml` 注册 `menuapp://settings` VIEW；`MainActivity` 冷启动把解析出的 hash 拼到 `loadUrl`，`onNewIntent` 通知 `onSettingsDeepLink`；新增 `NativeDeepLinks.java` 解析/校验与 `AndroidBridge.shareText` 系统分享。桌面新增 `desktop/deep-link.js`，`main.js` 注册 `menuapp` 协议并处理 `second-instance` / `open-url` 深链转发，打包文件清单已纳入 `deep-link.js`。
- **历史栈与无障碍**：主标签根页→子页 `pushState`，同主标签子页切换 `replaceState`，浏览器返回直接回根页；进入子页焦点移至标题，返回恢复原 chip，chip 支持左右方向键移动焦点，新增 `aria-live="polite"` 区域播报；面包屑“设置”回通用根页、“当前主标签”回本标签根页且均可键盘聚焦。
- **状态摘要与未保存提醒**：chip 通过 `data-summary` 与 CSS `::after` 展示语言、背景图、背景效果、导航布局、明暗模式、性能模式、字体、自动备份当前值摘要；忌口与 WebDAV 卡片增加脏状态检测、“有未保存修改”徽标，切换子页/主标签或关闭设置前通过 `confirmDanger` 确认，取消停留在原页。
- **i18n 与回归**：`i18n/manual-overrides.json` 新增 30 条设置相关文案 7 语言人工译文（640→670 条），自动字典 3445 key 全覆盖；新增无头 `feat-settings-enhance-3165.mjs`（11 项）与静态 `feat-v3165-test.mjs`，`native-media-actions-test.mjs` 增加 `NativeDeepLinks` 真实 javac 探针，`desktop/deep-link.js` Node 单测纳入静态回归；CI 与 release 工作流加入 v3.165 阻塞项；`docs/REAL-DEVICE-MATRIX.md` 补充设置深链/无障碍真机用例（真机与 TalkBack 仍待实测）。

## v3.164 — 2026-12-25

- **设置子项独立子页**：`settings-subnav.js` 从锚点滚动升级为独立子页路由。点击任一设置子标签 chip 后仅展示目标卡片/项目，其他设置项隐藏；子页顶部显示返回按钮、面包屑（设置 / 主标签 / 子项）与“复制子页链接”按钮。
- **Hash 路由与深链**：支持 `#settings/<tab>` 主标签根页与 `#settings/<tab>/<targetId>` 子页（如 `#settings/data/dataMediaHubCard`）。首次加载/刷新/分享链接可直接打开设置并进入对应子页；无效目标回退到主标签根页。
- **历史与返回键**：子页切换、主标签切换使用 `history.pushState`，浏览器前进/后退通过 `popstate` 同步子页显隐与 hash；关闭设置时恢复打开前的地址 hash，打开设置期间跳过工具中心 `#tools/<id>` 的 popstate 处理。Android 返回键按“子页 → 主标签根页 → 通用 → 关闭设置”逐级返回。
- **布局与文案**：子页模式单列展示目标项，主标签根页保持桌面端双列栅格；`i18n/manual-overrides.json` 新增“复制子页链接 / 已复制子页链接”7 语言人工译文，重新生成 7 个自动字典文件。
- **回归**：新增 `tests/sim-device/feat-settings-subpage-3164.mjs`（10 项：根路由、子页显隐/面包屑、切换与复制链接、返回按钮、popstate 后退前进、主标签切换、关闭清理 hash、Android 返回键、非卡片项目、深链直达与后退重开）与 `tests/feat-v3164-test.mjs`；更新 `feat-settings-custom-3159.mjs` 子标签断言为独立子页行为。

## v3.163 — 2026-12-25

- **桌面端统一资源根目录**：`desktop/media.js` 将 `mediaRoot()` / `memosDefaultDir()` / `downloadsDir()` 全部归集到 `userData/menu-app`，新增 `desktop/storage-files.js` 负责旧 `userData/media`、`userData/memos` 自动迁移（保留冲突源文件、记录 moved/conflicts）、`manifest.json`（schemaVersion=2）原子写入与迁移审计；保存/打开位置不再被自定义文件夹绕过。
- **二级分类目录**：Android `NativeStorageLayout` 与桌面统一创建 `images/{recipes,diary,wall,drafts,trash,thumbs}`、`videos/{recipes,diary,wall,drafts,trash}`、`backups/{auto,manual}`、`trash`；Android 成果墙与日记新上传图片分别写入 `images/wall`、`images/diary`（含备份桥任务与成果墙选图），URL 兼容嵌套路径。
- **manifest 与路径安全**：Android 新增 `NativeStorageBrowser.java`，与桌面同构输出 `schemaVersion=2` manifest（categories/subfolders/migration 状态）；双端文件操作校验相对路径，拒绝 `..`、越界、非法字符与同名覆盖。
- **软件内文件浏览器**：新增前端模块 `storage-files.js`，设置 → 文件保存位置（媒体中心/内容总管理/媒体使用地图/大文件 Top 10 的“查看文件”）可打开增强浏览器：面包屑、搜索、按名称/大小/时间排序、图片/视频预览、重命名、移动、批量删除、复制路径、打开系统文件夹、导出 ZIP；重命名/移动媒体会自动同步菜品/步骤/日记/成果墙/草稿引用。
- **统一回收站与清理中心**：文件浏览器删除媒体走现有媒体回收站并清理引用，删除其他文件移入 `menu-app/trash/<kind>/<时间>_<文件名>`；保留删除前文件数/空间提示、大文件 Top 10、孤立/重复/缺失扫描与 7/30 天保留策略。
- **Android 导出公共目录**：`MainActivity` 增加 `browseAppFolder` / `renameAppEntry` / `moveAppEntry` / `deleteAppEntry` / `exportAppFolderZip` 桥；总览“导出全部资源”和浏览器“导出为 ZIP”把目录打包到 `exports/`，Android 10+ 同步复制到公共 `下载/MenuApp/`。
- **备份/恢复增强**：Android 与桌面迁移包 manifest 新增 `storageManifest`；扫描跳过 `.tmp/.part`、`.thumbs`、`images/thumbs`、根 `manifest.json` 与重复的 `memos/` 子树（memos 仍单独在 `files/memos/`），恢复继续校验 SHA-256 并保留目录结构。
- **存储信息与回归**：容量总览显示根目录、最后扫描时间、manifest 版本与迁移状态；新增 `tests/storage-unified-3163-test.mjs`（18 项）、扩展 `native-media-actions-test.mjs`（Java 编译/二级目录/manifest/路径校验）、新增无头 `feat-storage-files-3163.mjs` 与 `feat-v3163-test.mjs`；桌面/Android 分类统计同步支持 memos/books/trash/documents。

## v3.162 — 2026-12-25

- **统一资源目录**：Android 端 `NativeStorageLayout` 将应用资源集中到 `menu-app` 根目录，按英文分类文件夹存放：`images`、`videos`、`recipes`、`memos`、`downloads`（含 `p2p`）、`backups`、`exports`、`fonts`、`books`、`music`、`pdfbooks`；首次启动自动迁移旧 `menu-media`、`menu-memos` 内容，`LocalServer` 兼容旧视频根目录与 `imported-music/` URL。
- **文件保存位置**：设置 → 数据新增「文件保存位置」卡片，展示业务数据、各分类文件夹与已选自定义文件夹真实路径；「查看文件」在软件内列出文件大小/目录，支持打开系统文件夹与复制路径；桌面端新增 `storageLocationsInfo` / `listAppFolder` / `openAppFolder` 与 `get-paths` 同步桥。
- **继续拆分大文件**：`app-core.js` 拆出 `memo-module.js`、`body-module.js`、`about-module.js`，主文件 3237 行（预算 4900 → 3400）；`MainActivity.java` 拆出 `NativeSensorManager.java` 与 `NativeStorageLayout.java`，主类 3890 行（预算 4220 → 4000）；新模块纳入 checkJs 与行数预算，真实 `javac` 行为测试覆盖目录迁移与传感器管理。
- **同步与恢复闭环**：`sync-safety.js` 新增 `threeWayMergeRecord` 字段级三方合并，`menu-modules.js` 持久化同步基线并在合并时自动融合非重叠字段、仅同字段差异生成冲突；保留备份恢复草稿/回收站/媒体引用扫描与自动备份退避历史。
- **性能与真机基线**：菜品列表加载更多改为增量窗口追加（不重建已渲染节点），缩略图缓存保留 LRU 上限；新增 `scripts/adb-perf-baseline.ps1`（冷启动、PSS、滑动 Jank 率阈值 + JSON 报告）与 `docs/REAL-DEVICE-MATRIX.md`（设备档位、阈值、验收用例；**真机尚未实测**）。
- **多语言人工校对**：`i18n/manual-overrides.json` 453 → 593 条；7 语言自动字典重新生成后覆盖 3385/3385；原生小组件、通知、计时器、提醒 31 条文案迁移到 `res/values*/strings.xml`（8 语言），通知硬编码 24 → 7、小组件 11 → 0，原生审计基线更新为 595。
- **torture 稳定性**：`torture-3114.mjs` 堆断言改为预热 3 次 + 多次强制 GC + 中位数/末次双阈值（64MB 与基线+16MB），减少共享 runner 假阳性。
- **可复现发布**：新增 `.github/workflows/release.yml`，支持 `v*` tag 与手动触发；干净 clone 上跑静态门禁后构建固定签名 APK（校验指纹/权限/16KB 对齐）与 Windows EXE（可选 PFX 签名），生成源码包、`build-env-manifest.json` 与 `SHA256SUMS.txt`，并创建/更新 GitHub Release。
- **回归与验证**：新增 `tests/feat-v3162-test.mjs`；`native-media-actions-test.mjs` 扩展目录迁移/传感器管理断言；`npm run typecheck`、`i18n_quality`、`i18n_audit`、`i18n_native_audit` 与定向无头套件通过。


## v3.161 — 2026-12-25

- **首页顶栏回收站入口**：`index.html` 顶栏操作区最左侧新增垃圾桶图标按钮（`#homeTrashBtn`，内联 SVG，`title`/`aria-label` 为已有 i18n 词条“回收站”），点击直接打开媒体管理的「媒体回收站」标签页，可恢复或彻底删除已删除的媒体、菜品、日记、成果墙与草稿。
- **回收站数量徽标**：图标右上角新增 `#homeTrashBadge`，有内容时显示数量（超过 99 显示 `99+`），移入、恢复、彻底删除、清空、到期清理后通过 `writeTrash()` 实时更新，为空时隐藏。
- **回归**：新增 `tests/sim-device/feat-home-trash-3161.mjs`（3 项断言：顶栏位置/图标/无障碍标签、点击打开与恢复、数量徽标更新与隐藏），并将 `ui-audit.mjs` 顶栏主控件断言更新为 4 个。

## v3.160 — 2026-12-25

- **修复自定义内容归属**：设置 → 数据 → 内容总管理点击自定义文件夹条目的「归属」时，使用地图顶部新增“归属：自定义文件夹 · 文件夹名（类型）”，无引用时明确说明文件位于自定义文件夹、删除会进入回收站并从文件夹移除，不再误报“当前没有引用，可安全清理”。行内信息也显示 `归属：…` 与单条引用摘要。
- **跨端口引用匹配**：自定义文件夹媒体 URL 带本机 origin/端口（桌面端每次启动端口会变化），现在引用匹配按 `/custom-media/...` 路径归并、忽略端口与 `localhost/127.0.0.1` 差异；菜品、步骤、日记、成果墙、草稿及回收站清理/恢复/重复合并/缺失检查统一使用同一引用键。桌面端启动与备份恢复时 `rewriteLocalMediaUrl` 同步改写自定义媒体旧端口，列表对同一文件去重并优先展示当前文件夹 URL。
- **回归**：`feat-settings-custom-3159.mjs` 扩至 7 项，新增跨端口菜品/日记/成果墙/草稿引用匹配、来源文件夹显示与无引用提示断言；`code_audit --check`、`i18n_audit --check`、`i18n_quality` 通过。

## v3.159 — 2026-12-25

- **内容总管理识别自定义文件夹**：设置 → 数据 → 内容总管理现在会读取用户通过“选择文件夹”绑定的自定义文件夹（Android SAF `folder_<kind>`、桌面端 `desktopState.folders`）里的图片/视频；列表显示“自定义文件夹 · 文件夹名”，支持打开预览、归属地图、批量移入回收站、恢复与彻底删除，媒体中心也支持按“自定义文件夹”筛选。Android 新增 `NativeCustomMedia.java` 负责递归枚举/删除与 `/custom-media/` 令牌解析，`LocalServer` 通过 SAF 流式提供 Range 读取；桌面新增 `desktop/custom-media.js` 与 `/custom-media/` 受控路由（校验路径不越出所选目录）；孤立媒体扫描继续排除自定义文件夹，避免一键清理误删用户目录文件。
- **设置页子标签导航**：新增 `settings-subnav.js`，为 通用 / 外观 / 数据 / API / 关于 5 个主标签页自动生成吸顶子标签条，覆盖界面语言、GitHub 项目及全部设置卡片；支持横向滚动、点击平滑定位与当前项高亮，桌面端横跨双列栅格。
- **修复桌面端打包清单**：`desktop/package.json` 的 `files` 补全 `backup.js`、`media.js`、`custom-media.js`、`migration.js`、`download.js`、`update.js`、`ipc.js`，避免 portable EXE 只带 `main.js`/`preload.js` 导致启动缺模块。
- **存储稳定性修复**：IndexedDB 分层水合后补走 `migrateAndValidate`，避免绕过提醒/宴席等数组容量上限；异步 `.bak` 备份轮转增加“备份槽已更新”检测，避免过期轮转覆盖刚写入的本地备份（修复 `stress-3114.mjs` 与 `torture-3114.mjs` 失败）。
- **回归**：新增无头套件 `feat-settings-custom-3159.mjs` 覆盖自定义文件夹视频/图片展示、预览、回收站恢复、彻底删除、媒体中心筛选、孤立扫描排除与 5 页设置子标签定位；`stress-3114.mjs` 16/16、`torture-3114.mjs` 23/23 复验通过。

## v3.158 — 2026-12-24

- **媒体与草稿增强（13 项）**：新增 `media-extras.js` / `draft-extras.js`，实现媒体回收站（7/30 天到期自动清理、恢复、彻底删除、保留非引用文件）、孤立媒体扫描清理、SHA-256 重复媒体识别合并、缺失媒体检查与占位图/重新关联/移除引用、媒体使用地图、草稿自动保存恢复、草稿冲突字段对比、草稿搜索/类型筛选/置顶/批量删除/导出分享、压缩预设与低分辨率跳过、压缩预览与任务队列、视频首帧封面与时长/分辨率元信息、备份恢复纳入草稿与媒体回收站、操作审计日志；`feat-media-extras-3159.mjs` 16 项通过。
- **设置 → 数据 → 内容总管理**：在存储容量总览下方新增视频/图片/日记总管理，支持汇总数量与占用、逐项打开预览/跳转引用、批量删除；与媒体使用地图结合展示菜品/步骤/日记/成果墙/草稿引用及“删除后仍被哪些位置保留引用”，并补充“仅 Wi-Fi 压缩上传”“低电量暂停压缩”开关。
- **i18n 同步**：7 语言覆盖补齐至 3292/3292 key，新增媒体/草稿/总管理文案全部纳入按需字典，质量门禁通过。
- **在线 OCR APIKEY 安全加固**：`ocr-import.js` 使用设备密钥 + PBKDF2(250000) + AES-256-GCM 加密存储 `menu_ocr_key_v1`（`MENU_DEVICE_ENC_V1` 密文信封），兼容旧明文自动迁移；输入框不再回填明文，`pagehide`/`beforeunload` 清理内存缓存，新增 `#ocrOnlineClear` 显式清除按钮与 `#ocrKeyState` 状态；`diagnostics.js` 脱敏规则补充 `api[_-]?key`/`apikey`/`access_key`/`secret_key`/`private_key`、`sk-...`、`Authorization: Bearer`；新增 `scripts/secret_scan.py` 扫描 tracked/未跟踪文件并接入 CI 与发布门禁。
- **继续拆分大文件**：`app-core.js` 抽出 `storage-layer.js`（550 行：IndexedDB 分层写入/恢复/按域保存队列）与 `tools-hub.js`（497 行：工具中心子页/覆盖层/烧土豆入口/硬件信息），主文件 4775/4900 行；`MainActivity.java` 抽出 `NativeFontManager.java`（156 行：字体文件夹导入、扫描、列表），主类 4179/4220 行；三个新模块纳入 checkJs/预算门禁，`tsc --noEmit` 与真实 `javac` 编译行为测试通过。
- **性能基线与真机门禁**：新增 `tests/sim-device/perf-large-3158.mjs`（1200 菜品 / 600 批次 / 4000 备忘 / 20000 历史 / 400 书），固定大列表冷启动、搜索、切页、堆占用阈值；`scripts/adb-device-smoke.ps1` 增加 `am start -W` 冷启动 `TotalTime`、`dumpsys meminfo` PSS 采集与阈值失败，可输出 JSON 报告。
- **Android 原生 i18n 审计**：新增 `scripts/i18n_native_audit.py`（`--write`/`--check`）盘点上文 Java 中通知/弹窗/小组件/Toast 硬编码中文并设基线门禁；`res/values-en/de/es/fr/ja/ko/ru/strings.xml` 补齐 7 条核心资源字符串；输出 `docs/I18N-NATIVE-AUDIT.md`。当前硬编码基线 580 条（Notification 24 / Dialog 24 / Widget 11 / Toast 5 / Other 516），后续新增会被 CI 阻断。
- **行为级 parity 回归**：新增 `tests/parity-behavior-3158.mjs` 覆盖桌面/Android 备份恢复预览、自动备份退避策略、饮品条码规范化/容量解析、成果墙聚合去重，以及桌面不暴露 Android-only P2P 桥接；`ocr-3122.mjs` 补充加密存储、清除按钮、pagehide、诊断脱敏回归。
- **如实说明**：真机 ADB 性能采集与完整无头套件需在对应设备/环境执行；Windows 构建与 GitHub Release 如环境不可用则未执行。

## v3.157 — 2026-12-24

- **购物页性能压到 100ms 内**：`stats-plan.js` 的 `collectIngredients` 用 `Map` 建立菜品索引，`renderShopping` 预构造 `pantrySet` 替代逐项 `pantryMatch` 扫描；`.pantry-item,.shopping-item` 与 `.pantry-group` 增加 `content-visibility:auto` 与 `contain-intrinsic-size`；`perf-3124.mjs` 切页硬阈值恢复为 100ms，单跑购物页 36.1ms，完整无头套件内 25.2ms（sync 14.6 / layout 10.6）。
- **i18n 长句人工校对归零**：`i18n/manual-overrides.json` 307 → 452 条，针对 148 个中文 key / 439 条截断风险逐语言补写人工译文；`build_i18n_auto.py --from-cache` 重建后 7 语言 2913/2913 覆盖，占位符不一致 0、CJK 泄漏 0、空译文 0、截断风险 0；`i18n_quality.py` 截断风险阈值由 450 收紧为 0。
- **app-core 继续拆分**：抽出 `sensors-calc.js`（563 行：指南针/高度仪/计算器）与 `music-tools.js`（649 行：背景音乐与浮动唱片播放器），`app-core.js` 7020 → 5814 行；`index.html` 按序加载，两个模块纳入 `tsconfig.core.checkjs.json`，`tsc --noEmit` 通过；行数预算 `7100 → 5900`（`check_static_gates.py` / `code_audit.py` / 相关测试同步）。
- **验证**：`perf-3124.mjs` 单套件通过；完整无头套件 50 个入口全部通过（`ALL SUITES PASSED`，EXIT 0，日志含 500 菜品/2000 备忘/10000 烹饪历史压测）；`check_static_gates.py`、`i18n_quality.py`、`i18n_audit.py`、`code_audit.py --check`、`tsc -p tsconfig.core.checkjs.json --noEmit` 全部通过。
- **如实说明**：`MainActivity.java` 仍为 4276/4320 行，本轮未继续拆 Java 域；真实 Android 真机 / 真实 WebDAV 与百度网盘账号验收仍未执行；Windows EXE 仍为本地自签名，未购买商业代码签名证书。

## v3.156 — 2026-12-24

- **继续拆分 app-core / MainActivity**：抽出 `book-module.js`（1234 行：菜谱书导入/拆分/存放/打包与 TXT/MD/JSON/PDF/DOCX/EPUB/ODT/RTF/HTML 多格式解析），`app-core.js` 8246 → 7020 行，预算 7100；抽出 `NativePdfManager.java`（PDF 选择/渲染/取消/删除），`MainActivity.java` 4334 → 4276 行，预算 4380 → 4320；新增 `tests/native-media-actions-test.mjs` 真实 javac 编译并验证 NativeMediaActions 15 项行为（含 `../` 越界拒绝）。
- **修复拆分引入的运行时回归**：`app-core.js` 顶层 `#toolMemRefresh.onclick = refreshToolInfo` 在 `book-module.js` 加载前触发 ReferenceError，连带导致 `APP_VERSION_FALLBACK` 未初始化；改为加载后安全委托。由新增浏览器真实操作回归发现。
- **多语言与无障碍**：`i18n_audit.py` 排除 `search-utils.js` 拼音数据与 HTML/模板片段噪声；人工校对人高频错误/设置/权限/备份/PDF/迁移条目，`manual-overrides.json` 174 → 307 条，7 语言 2913/2913 全覆盖，截断风险 471 → 439，阈值收紧到 450，占位符/假名泄漏/换行/空译文 0。
- **自动化与发布门禁**：新增浏览器真实操作回归 `tests/sim-device/search-import-ux-3156.mjs`（全拼/别名/错别字搜索、CSV 上传、字段映射编辑、重复策略 rename、失败行报告）；`perf-3124.mjs` 增加 6000 次连续保存与堆增长硬阈值（总耗时 ≤120s、平均 ≤20ms、堆增长 ≤30MB）；新增 `tests/parity-behavior-3156.mjs` 桌面/Android 行为级 parity；新增 `tests/dependency-gate-test.mjs` 并固定 CI npmjs 源，`dependency_gate.py` high/critical 阻塞保留；`clean_clone_verify.ps1 -RebuildArtifacts` 失败输出字节数/哈希/环境/清单诊断 JSON；`publish_release.ps1` 接入 `a11y_audit.py`、`subset_fonts.py`、`build_env_manifest.py` 并上传 `build-env-manifest.json`；新增 NativeMedia/parity/dependency 回归进入 CI。
- **如实说明**：仍为本地自签名，未购买商业代码签名证书；真实 Android 真机 / 真实 WebDAV 与百度网盘账号验收仍未执行；桌面/Android 行为级 parity 覆盖共享纯函数与关键桥接契约，不等同于真机端到端；本轮未在 Windows 实际重建 APK/EXE，也未推送 GitHub Release。

## v3.155 — 2026-12-23

- **桌面拆分为 6 个模块**：`desktop/main.js` 2285 → 183 行，仅保留装配与生命周期；拆出 `ipc.js`（同步/异步 IPC 分发与提醒）、`backup.js`、`media.js`、`migration.js`、`download.js`、`update.js`，使用工厂注入共享上下文；新增 `types/desktop-globals.d.ts` 与 `tsconfig.desktop.checkjs.json`，桌面全部 JS 纳入 checkJs 并加入 `npm run qa`；桌面原子写入/存储概览/迁移/parity 测试同步改为读取新模块，迁移测试 32/32（含 JDK javac，本机需 JDK 在 PATH）。
- **Android 继续迁移**：抽出 `NativeMediaActions.java`（286 行）与 `NativeVoiceManager.java`（76 行），`MainActivity.java` 4643 → 4334 行；全部 34 个 Java 源文件用 JDK 17 + android-35 `android.jar` + libs 实际 javac 编译通过；行数预算 MainActivity 4680 → 4380，并在 `code_audit.py` 增加两个新类的行数预算。
- **app-core 再拆三域**：抽出 `settings-theme.js`（316 行）、`dish-crud.js`（1116 行）、`stats-plan.js`（1256 行），`app-core.js` 10928 → 8246 行；三个模块加入 `index.html` 与 `tsconfig.core.checkjs.json`，预算 10960 → 8300，全部测试的核心源码聚合列表同步加入新模块。
- **搜索与导入增强**：`search-utils.js` 新增 `PINYIN_FULL/fullPinyin/scoreDetailed/cjkFuzzyHit`，支持全拼、别名权重（95）、全拼（88）、首字母（80）、子序列（55）与错别字容错（45）评分；`recipe-import.js` 增加字段映射下拉编辑、重复策略 `skip/overwrite/rename`（覆盖保留原 id/评分/收藏/图片）、失败行 CSV 导出；新增 `tests/search-import-enhancement-test.mjs`（10 项通过）。
- **多语言质量**：7 语言按需字典保持 loader 约 3KB、单语言文件拆分；`i18n/manual-overrides.json` 扩至 174 条，修复 29 个含占位符 key 的译文（含复数/长句与 ja/ko 缺失）；重新生成后 7 语言 2886/2886 全覆盖，占位符不一致 0、CJK/假名泄漏 0、空译文 0；新增 `tests/i18n-quality-regression.mjs` 覆盖按需加载、占位符一致、换行/假名、人工校对数量与缺失 key 回退。
- **无障碍**：`index.html` 补 60 个控件 `aria-label`；`a11y_audit.py` 增加焦点顺序（无正 tabindex）、动态字号（rem/clamp/text-size-adjust）、对比度（prefers-contrast）与 reduced-motion 维度审计；`app.css` 补 `text-size-adjust: 100%`；当前 0 critical / 0 warning，四维度全部 ok。
- **数据安全与可观测性**：`backup-domain.js` 增加自动备份立即重试与失败原因复制；`menu-modules.js` 增加同步冲突快照容量裁剪（未解决 200 / 已解决 30 / 总 1.5MB）、清理与导出；`state-migration.js` 增加迁移快照信息、导出与清理；`diagnostics.js` 增加深度脱敏（token/password/secret/magnet、WebDAV/Bearer、Windows/Unix/Android 路径）与环境摘要并写入诊断导出。
- **发布与门禁**：`code_audit.py`/`check_static_gates.py` 预算与 `ci_check.py` 桌面聚合源码检查同步更新，`npm run qa` 0 error / 0 warning 且三类 tsc 均通过；CI 新增 i18n 与搜索/导入回归步骤。已保留依赖漏洞阈值、构建环境清单、干净 clone 源包/SHA256SUMS 校验、未签名/指纹不符阻塞等门禁。
- **如实说明**：真实 Android 手机/真实 WebDAV、百度网盘账号的真机验收仍未执行；Windows EXE 仍为本地自签名，商业代码签名证书未购买；长句机翻仍需继续人工校对；本轮未在 Windows 环境重建 APK/EXE，也未推送 GitHub Release。

## v3.154 — 2026-12-23

- **P0 数据安全**：自动备份失败增加 30s / 2min / 8min 指数退避重试、最近 20 条尝试历史与下次重试时间（数据安全页可见）；同步合并前自动快照，冲突列表支持逐条选择本机/远端并一键回滚到合并前；设备时钟漂移超过 10 分钟时钳制远端时间戳；迁移改为可回放版本步骤链（v2 同步安全 / v3 锁定与最近搜索 / v4 只读菜谱包与无障碍）并保存迁移前后快照（>2MB 跳过）和历史。
- **P0 发布与依赖**：`dependency-audit` 每次 push/PR/定时运行，新增 `dependency_gate.py` 对 npm/pip high+critical 阻塞；新增 `build_env_manifest.py` 记录 Node/Python/JDK/Android build-tools 与锁文件 SHA-256 并上传 CI artifact；`a11y_audit.py` 接入 CI；真机/真实账号清单与代码签名现状在文档中如实标注（商业证书仍缺、真机项未勾选）。
- **P1 架构与维护**：`app-core.js` 再拆出 `core-utils.js` 与 `pantry-extras.js`，行数 10980 → 约 10900，预算下调至 10960（`state-migration.js` 850）；7 个新模块（core-utils/sanitize-utils/search-utils/sync-safety/pantry-extras/menu-pack/recipe-import）纳入 `tsconfig.core.checkjs.json`；MainActivity 新增离线二维码桥接 `generateQrDataUrl`（4643/4680 行）；统一净化工具 `MenuSanitize` 接管云适配器文件名转义，WebDAV 会话密码与百度 token 内存缓存支持显式清除和 pagehide 清理。
- **P1 性能与搜索**：缩略图缓存加 240 个 / 24MB LRU 淘汰；Android 下载改为复用线程池（顶层 2 并发、分段 4 并发）；菜品/备忘/日记沿用 `content-visibility:auto` 窗口化渲染；菜品/书库搜索支持拼音首字母、别名、错别字容错、最近搜索，菜品筛选条件持久化（食材/忌口/收藏/耗时/难度/评分）。
- **P2 功能**：只读 `.menu-pack` 导出/导入与 Android 二维码生成/扫描导入（不含库存/日记/成果墙/备份）；CSV / Markdown / JSON 通用导入与字段映射预览、重复跳过、失败行报告；周计划拖拽换菜与每日锁定；采购清单按库存净需求扣除、分类小计、超预算警示、分享文本同步，临期食材推荐并把缺料加入购物清单；采购勾选后自动更新库存与价格历史、一键清库存按临期推荐；新增多语言键按 7 语言补齐生成；家庭看板/桌面增强沿用现有能力并补充说明。
- **仍待完成/客观限制**：真机与真实账号验收（全量备份恢复/SHA-256、真实 WebDAV/百度网盘、双机局域网/P2P、TalkBack/大字体/深色/计时器静音）未实测；商业代码签名证书未购买，自签名不消除 SmartScreen；`MainActivity` 与 `desktop/main.js` 尚未继续迁移剩余域；手动人工校对长句机翻仍需逐条进行。

## v3.153 — 2026-12-23

- **修复 v3.152 CI 两个失败作业**：补齐 `android/settings.gradle`（pluginManagement/dependencyResolutionManagement 仓库 + include ':app'），使真实 Gradle `assembleDebug lintDebug` 可以定位工程；桌面 Linux 打包启动 smoke 改为排除 `chrome-*`/`chrome_*`/`*.so*` 后选取真实应用可执行文件，并已在本地 `xvfb-run` 实测输出 `DESKTOP_SMOKE_OK`（exit 0）。
- **继续拆分 app-core（迁移域）**：`safeParseJSON`、`isRealDateStr`、`validateDish`、`validateMemo`、`validateBody`、`migrateAndValidate` 迁出到 `state-migration.js`（加载在 app-core 之前、纳入 checkJs）；app-core 11703 → 10980 行、约 488KB，预算由 11800 下调到 11100，state-migration 预算 800。
- **真实 APK 权限审计**：新增 `scripts/verify_apk_permissions.py`，CI `android-gate` 用 `aapt2 dump permissions` 解析实际构建的 `ci-debug.apk` 并逐项核对写入 `docs/PRIVACY.md`；移动端截断审计改为忽略位于横向滚动容器内的导航元素，避免把可滚动导航误报为截断。
- **如实说明**：真机/真实账号验收与商业代码签名证书仍未完成；`android-gradle-lint` 与桌面 smoke 的修复需等待本次推送后的 GitHub Actions 实际运行确认；486 条机翻回退仍待人工逐条翻译。

## v3.152 — 2026-12-23

- **app-core 四域拆分**：`app-core.js` 拆出 `diagnostics.js`、`storage-overview.js`、`i18n-core.js`、`backup-domain.js`（加载顺序：diagnostics → storage-overview → i18n-core → app-core → backup-domain）；app-core 13783 → 11703 行、519KB，新增 11800 行门禁（`check_static_gates.py` + `code_audit.py`）；4 个拆分文件全部纳入 `tsconfig.core.checkjs.json`，启动初始化延后到拆分脚本加载完成之后。
- **多语言质量门禁**：`i18n/glossary.json` 扩充到 61 条高频 UI 术语（深色模式/权限/通知/检查更新/局域网同步/配对码/错误提示等 7 语言）；`build_i18n_auto.py` 清理机翻连续点号、统一占位符大小写，占位符不一致/空译文回退中文原文（当前占位符不一致 0、异常点号 0、超长 0、回退 486/520）；新增 `scripts/i18n_quality.py` 并接入 CI 与发布门禁；运行时回归增加缺失 key 回退、伪本地化、7 语言移动端文本截断预算（当前 7 处，预算 ≤12）与无障碍自动审计（按钮可访问名称、输入标签）。
- **CI 与自动化验证**：固定 `.nvmrc`（22.14.0）与 `engines`；完整无头套件日志保存为 `headless-tests-log` artifact；新增 `android-gradle-lint` 作业运行真实 Gradle `assembleDebug lintDebug`；新增 `dependency-audit` 每日/手动 `npm audit`（根 + desktop）与 `pip-audit` 并留存 JSON 报告；`desktop-package-smoke` 增加 `xvfb-run` 启动打包应用并断言 `DESKTOP_SMOKE_OK`；新增 `tests/desktop-parity-test.mjs` 校验 preload invoke 与 main 处理器一一对应及备份/日记/成果墙/迁移/媒体/更新桥接与 P2P 桌面降级。
- **发布治理**：新增 `scripts/release_audit.py`（依赖精确锁定、Manifest 13 项权限逐项进隐私文档、Open Food Facts 联网说明、不接统计 SDK、崩溃日志/诊断脱敏与 WebDAV 明文警示标记）与 `scripts/repo_size_audit.py`（Top 大文件、>1MB 白名单、禁止 APK/EXE 入库），生成 `docs/REPO-SIZE.md`；新增 `scripts/clean_clone_verify.ps1` 干净 clone 后重跑门禁、重建 source.zip 比对 SHA-256 并核对 SHA256SUMS，已接入 `publish_release.ps1` Step 3b。
- **真实环境说明**：首屏性能在无头桌面浏览器实测 boot 43ms / 0 长任务 / 1651 DOM 节点（见 `docs/PERF-v3.152.md`），真机 WebView 首屏/内存/大书库滚动与真实账号验收仍需按 `docs/REAL-DEVICE-CHECKLIST.md` 实测；商业代码签名证书仍缺（当前自签名不消除 SmartScreen）；机器翻译长句未逐条人工复核。

## v3.151 — 2026-12-23

- **多语言按语言按需加载**：`i18n-auto.js` 改为约 3KB 的加载器，7 种语言拆为 `i18n-auto-<lang>.js`（单文件 180–285KB）；首屏只同步加载当前语言，切换语言时调用 `window.__menuLoadAutoI18n(lang, cb)` 再应用翻译；新增 `i18n/glossary.json` 人工术语表（30 个高频 UI 词覆盖 7 语言）与 `i18n/translation-cache.json` 离线翻译缓存入库；`build_i18n_auto.py --check`、`i18n_audit.py --check` 校验生成一致性与 7 语言 2644/2644 key 覆盖并接入 CI。
- **checkJs / ESLint 收紧**：新增 `tsconfig.core.checkjs.json` 与 `types/menu-globals-core.d.ts`，把 `app-core.js`、`kitchen-v4.js`、`menu-modules.js`、`cloud-adapters.js`、`api-center.js` 5 个核心文件纳入 checkJs 并修复类型问题；清零 11 条 ESLint warning（`npm run qa` 0 errors / 0 warnings）。
- **仓库与发布工程**：6 个历史 `release/*.apk` 移出 Git 跟踪（GitHub Releases 仍保留历史包），源码包不再包含约 60MB 旧 APK；CI `source-check` 固定 Python 依赖 `requirements-dev.txt`，缺 `javalang` 时用 JDK `javac` 语法 parse 兜底不再静默跳过；新增 `desktop-package-smoke` 作业验证 electron-builder 打包与 `extraResources` 资产；`subset_fonts.py --check` 阈值收紧到 700KB；`publish_release.ps1` 增加 EXE 必须已签名且证书指纹在预期白名单的发布阻塞门禁，并改用 `git push` + `gh` 发布，不再依赖失效的 `D:\Android\push_via_api.py`。
- **架构拆分**：MainActivity 的 SAF 目录树/文件工具（`writeToTree`、`copyFileToTree`、Base64 解码、视频缓存清理、MIME/文件名处理等）迁出到 `FileTreeUtils.java`，MainActivity 行数 4809 → 4628，预算由 4850 下调到 4680（`check_static_gates.py` 与 `code_audit.py` 同步收紧）。
- **可观测性与安全细节**：数据安全卡片显示本次启动是否触发 IndexedDB 回退/修复并提供“复制恢复记录”按钮；崩溃日志新增脱敏（token/密码/Bearer/内部路径）并在弹窗读取后保留脱敏归档，新增 `AndroidBridge.getDiagnosticCrashLog()`；两个“导出诊断包/导出诊断”入口统一附带 `idbRecovery`、崩溃归档与设备信息并递归脱敏；补强回归断言覆盖旧版 120000 次 PBKDF2 解密与 WebDAV HTTP 明文日志不含密码。
- **如实说明**：真机端到端备份/恢复、真实 WebDAV/百度网盘账号、真实双机局域网/P2P 与真机多语言逐页验收仍未实测；商业代码签名证书仍缺（当前仅自签名，不会消除 SmartScreen）；`app-core.js` 备份/同步/存储迁移等域的进一步拆分仍属后续迭代；机器翻译自动字典仍为初稿，高频术语已校对但长句未逐条人工复核。

## v3.150 — 2026-12-23

- **ESLint + checkJs 门禁**：新增 `package.json`（`npm run qa` = `lint` + `typecheck`）、`eslint.config.mjs`（flat config，0 errors 门禁）、`tsconfig.checkjs.json` 与 `types/menu-globals.d.ts`；checkJs 先覆盖 12 个独立前端模块（menu-lan / platform-bridge / native-task / media-service / backup-tools / drinks / v3148 / diary / wall / ocr-import / potato-game 等），并修复校验发现的真实问题（函数重赋值、canvas 类型、多余参数、window 动态回调赋值等）。CI `source-check` 增跑 `npm ci` + `npm run qa`。
- **增长/历史数据强制分层到 IndexedDB**：`priceHistory`、`bookBookmarks`、`drinkLog`、`pantryLog`、`cookHistory`、`dietEvents`、`body`、`expenses`、`reminders` 只要有数据就写入 IndexedDB chunks，不再等达到字节阈值；localStorage 只保留轻量 `__idbLayered` 元数据；IndexedDB 不可用或写入失败仍自动回退完整快照。
- **字体子集化**：新增 `scripts/subset_fonts.py`，扫描页面/JS/CSS 实际字符（含自动多语言字典与拉丁补充）后用 fontTools 生成精简 woff2（`noto-sans-sc.woff2`、`lxgw-wen-kai.woff2`）；未覆盖的字符（用户自输生僻字、emoji、日/韩/俄字形）回退系统字体。CI 增加字体存在与 2MB 门禁检查。
- **完整多语言字典（机器翻译初稿）**：新增 `scripts/build_i18n_auto.py` 与运行时 `js/i18n-auto.js`，覆盖 en / es / fr / de / ru / ja / ko 七种语言的界面中文文案（运行时仅补缺失 key，EN 与内置基础字典优先）；`drinks-module`、`v3148-module` 与 toast 均接入自动字典；`scripts/i18n_audit.py` 纳入自动字典统计并刷新 `docs/I18N-TODO.md`。**说明：自动字典由本地离线模型翻译生成，属于机器翻译初稿，个别短词/长句较生硬，需人工校对后迭代；不接入任何在线翻译服务或统计 SDK。**
- **Windows EXE 自签名**：当前环境无商业代码签名证书，新增 `scripts/sign_windows_exe.ps1` 与 `docs/CODE-SIGNING.md`，对便携版 EXE 使用自签名证书（SHA-1 指纹 `BA3893E5EFA4E44FB651B71EAB4503E75104D92D`，公钥证书 `docs/menuapp-codesign-public.cer`）做 Authenticode 签名并校验签名者指纹。**自签名不会消除 SmartScreen 拦截，只提供完整性/指纹校验；要消除拦截仍需购买商业代码签名证书，私钥不进入仓库。**
- **测试与文档**：新增 `tests/sim-device/feat-v3150-3150.mjs`（ESLint/TS/CI 门禁、IDB 强制域写入与重载恢复、多语言字典、字体大小、签名脚本与文档）并注册到无头测试；`docs/PRIVACY.md` 与 `docs/REAL-DEVICE-CHECKLIST.md` 追加 v3.150 说明与验收项。真机完整备份端到端演练、真实双机局域网与真机多语言逐页抽查仍未实测。

## v3.149 — 2026-12-23

- **工具中心 → 独立工具子页**：「使用工具」页改为磁贴式工具中心（`#toolsHubGrid`），分组标签只筛选磁贴；点击工具磁贴进入独立子页，仅显示该工具卡片，顶部出现「← 返回工具」返回栏（`#toolsDetailHead`），`#tools/<卡片id>` 写入地址栏支持深链与浏览器前进/后退，Android 返回键优先回到工具中心。旧二级滚动条保留空容器兼容。
- **工具按需初始化**：硬件信息、数据概览、体重图表在子页打开时才调用刷新；OCR 模块懒加载完成后通过 MutationObserver 自动重建磁贴，不再重置用户所在子页。
- **局域网自动发现 + 扫码配对**：新增 `LanDiscovery.java`（UDP 47821 广播探测/主机应答，只交换设备名/IP/端口）与 `LanPairing.java`（ZXing 生成 PNG 二维码、解析 `menuapp-lan://pair?ip=&port=&token=&name=` 配对口令）；主机开启同步时返回二维码 dataURL 并展示，停止时关闭广播与二维码；客户端设置页新增「发现附近主机」「扫描配对码」按钮与主机列表（复用原生 `scanBarcodeBase64`，照片自动缩放至 1600px 内再识别）。
- **MainActivity 继续拆分**：崩溃处理器安装与上次崩溃弹窗迁入 `CrashReporter.install()` / `CrashReporter.showLastCrashIfAny()`，MainActivity 由 4863 行降至 4838 行，行数预算由 4900 下调为 4850（`check_static_gates.py` / `code_audit.py` / `audit-3146.mjs` 同步）。
- **安全收紧**：index.html 的 CSP 增加 `object-src 'none'; base-uri 'none'`。
- **测试更新**：`feat-drinks-3146.mjs` 工具分组断言改写为工具中心/独立子页/返回行为；`desktop-smoke.mjs` 改为校验工具磁贴网格。新增 `feat-tools-lan-3149.mjs` 覆盖工具子页路由、i18n 与 LAN 静态契约。
- **未完成/未验证**：EXE 仍未代码签名（无证书）；ESLint/checkJs、增长数据全面迁 IndexedDB、字体子集、完整多语言未在本版完成；LAN 自动发现与二维码扫码在真实双机上的连通性未实测。

## v3.148 — 2026-12-22

- **营养与饮水总览**：统计页新增「今日营养与饮水」（`js/v3148-module.js`）：汇总 `state.drinkLog` 今日/近 7 天杯数、饮水量、热量与糖分；按 `state.body.records` 最近体重 × 33 ml/kg 估算每日饮水目标（1200–4000 ml，未记录体重默认 1800 ml），显示进度条与剩余量。
- **购物 → 库存 → 保质期闭环**：购物清单勾选购买时把当前价格记入 `state.priceHistory`（同一食材同一天去重，保留最近 30 条）；沿用并增强 kitchen-v4 的采购入库链路——勾选后按购物清单份量与价格加入 `state.pantry` 批次，并按分类保质期（蔬菜 3 天 / 肉海鲜 2 天 / 调料干货 180 天 / 主食蛋奶 14 天 / 其他 7 天）写入默认到期日（取消勾选仍自动撤回）；库存新增「用掉」按钮（数量减一，写完自动移除，写入 `state.pantryLog` 出库流水）；到期/临期提醒复用 `household.expiryReminder/expiryTime/soonDays` 控制并随库存变化自动增删。购物页新增「采购价格记录」显示最近价、均价、次数与涨跌。
- **临期食材优先**：三餐与周计划面板新增「优先用临期库存食材」开关（`appCfg.preferExpiring`），`generateDayPlan` 先按临期/过期库存匹配菜品，再按分类权重补足。
- **长图分享**：购物清单新增「生成图片」、三餐页新增「菜单长图」、周计划新增「本周长图」，Canvas 绘制后弹窗预览，可通过原生 `AndroidBridge.saveFile` 或浏览器下载保存 PNG。
- **菜谱书库增强**：书库新增书名/正文搜索（命中片段与一键阅读）；阅读器新增「书签」（`state.bookBookmarks`，每本最多 50 个，书库卡片可跳转/删除）与「存为备忘」（当前页摘录写入 `state.memos`）。
- **桌面端常驻**：Electron 主进程新增系统托盘（显示/退出）、关闭窗口最小化到托盘、开机自启、全局快捷键 `Ctrl/Cmd+Alt+M` 显示或隐藏主窗口；设置 → 通用新增桌面端常驻与快捷键开关（`shell-prefs.json`，桥接 `getDesktopShellPrefs`/`setDesktopShellPref`）。
- **数据兼容**：`priceHistory`、`bookBookmarks` 纳入 DEF/migrate 校验、自动备份、完整备份与恢复。
- **工程与验证**：新增 `scripts/adb-device-smoke.ps1` 真机冒烟脚本；CI 增加每日定时任务；新增 `tests/sim-device/feat-growth-3148.mjs` 回归。**真实 Android 手机与桌面托盘/开机自启/快捷键未实测**，仍需按 `docs/REAL-DEVICE-CHECKLIST.md` 真机勾选。

## v3.147 — 2026-12-22

- **饮品库增强**：Android 原生条码识别接入 ZXing（`android/libs/zxing-core-3.5.3.jar`，SHA-1 `ca1349214a356cd7958651b2d5a0e1f3811a9c4b` 与 Maven Central 校验一致；新增 `NativeBarcodeScanner.java`，桥方法 `scanBarcodeBase64`），优先于 WebView `BarcodeDetector` 与内置纯 JS EAN 解码器，支持 EAN-13/EAN-8/UPC-A/UPC-E、QR、CODE_128、CODE_39/93、ITF、CODABAR；QR 文本里含 8-14 位数字时提取为条码；连续识别失败提示“重拍”，扫到非商品码提示手动添加。Open Food Facts 解析优先 `*_100ml` 字段（无则回退 `*_100g` 并提示近似），新增糖（sugar）与封面图，新增按名称搜索成品饮料（`searchDrinkProducts`）。饮品新增“喝一杯”摄入记录（`state.drinkLog`，纳入校验/完整备份/同步/恢复预览），统计页显示今日与近 7 天杯数/热量/糖分汇总，支持“加入购物清单”和“导出 JSON”；三餐页新增“搭配饮品”卡片按时段推荐。
- **多语言与无障碍**：`scripts/i18n_audit.py` 扩展扫描 `android/app/assets/js/*.js` 独立模块，并改为 JS 词法扫描（跳过注释、普通/模板字符串文本，保留 `${}` 内字符串），`docs/I18N-TODO.md` 重新生成；饮品库全部文案、列表按钮和新增控件补齐 aria-label / role / aria-live，英文界面走 EN 基础字典。
- **版本工程**：新增 `scripts/bump_version.py`（`python scripts/bump_version.py 3.147 164 [--dry-run]`）一条命令同步 AndroidManifest、desktop package.json/package-lock、desktop/main.js、各 JS 模块 VERSION/APP_VERSION_FALLBACK、index.html `?v=` 缓存串、ci_check 兜底版本与 tests 残留字面量，并调用 `sync_version.py` 刷新 README 版本区；新增 `tests/_version.mjs`，测试改为从 manifest / desktop package.json 读取版本，不再硬编码。
- **版本与验收**：Android versionName 3.147 / versionCode 164，桌面 3.147.0；新增 `tests/sim-device/feat-drinks-3147.mjs` 回归（原生扫描桥 mock、降质模拟图片、OFF 100ml/糖/图片/搜索、摄入统计、搭配推荐、购物清单、导出 JSON、英文界面、备份含 drinkLog、bump 脚本存在）。`docs/REAL-DEVICE-CHECKLIST.md` 补充真实瓶身拍照条码、二维码/Code128、原生 ZXing 与备份恢复演练项；`docs/PRIVACY.md` 补充条码识别离线说明。**真实手机拍摄瓶身条码仍未实测**，本版本降质样本是程序模拟（旋转/透视/模糊/反光/JPEG 压缩），非真实照片。

## v3.146 — 2026-12-22

- **备份可靠性**：恢复完整备份 / WebDAV / 百度网盘前先生成“恢复预览与差异摘要”（菜品、日记、成果墙、书库、音乐、本地媒体、备忘的备份数量/当前数量/增减），确认后才执行；远端快照保留数量可在设置页选择 3/5/10 份，WebDAV/百度列表显示时间、大小与校验状态（恢复通过后标为“已验证”）；新增本地目录或 WebDAV 定时自动备份（15/30/60/240 分钟），WebDAV 密码不落盘，缺少本次会话密码或写入失败会在设置页以 `role="alert"` 红色状态和 toast 明确提示，不静默跳过。
- **代码架构**：MainActivity 第二批拆分 `NativeMigrationManager`（数据迁移 ZIP，约 1090 行）、`NativeDownloadManager`（分段/单线程下载与取消，约 360 行）、`NativeMusicManager`（音乐导入扫描，约 220 行）、`NativeP2PManager`（磁力/种子入口，约 190 行）、`NativeBackupBridge`（备份/恢复/照片任务/原生任务桥，约 380 行）、`NativeAlarmManager`（铃声导入/播放，约 300 行）；主类从约 6311 行降至约 4837 行，门禁从 6320 收紧至 4900，新辅助类预算 1500 行并接入 `code_audit.py`。`app-core.js` 备份纯逻辑拆出 `js/backup-tools.js`；烧土豆与 OCR 脚本从 index 静态标签移除，OCR 进入工具页或打开 OCR 卡片时按需加载，烧土豆首次打开时加载。
- **测试与工程质量**：WebDAV 原生/JS 客户端对 401/403/404/409/429/5xx/网络异常做错误分类与是否可重试提示，清理时 404 视为已不存在；百度网盘原生/JS 客户端增加 errno/HTTP 分类、`errorCategory`/`retryable` 字段与可重试临时错误最多 3 次退避重试（认证/权限/不存在不重试）；新增 `scripts/security_scan.py`（Electron/libtorrent4j/Android SDK/WebView 配置基线）与 `docs/SECURITY-SCAN.md`；新增 `scripts/i18n_audit.py` 扫描 index.html 与 app-core.js 未命中 EN 基础字典的中文条目并生成 `docs/I18N-TODO.md`（保留“部分翻译 Beta”标注）；OCR 测试改为条件轮询等待懒加载，不依赖固定 sleep。WebView 显式启用 Safe Browsing（API 26+），混合内容由兼容模式收紧为 `MIXED_CONTENT_NEVER_ALLOW`，外链导航仅放行 http/https/mailto/tel/geo/intent scheme；安全扫描基线同步改为对照 NEVER 与 Safe Browsing 显式开启，提醒项清零。
- **发布工程**：新增 `scripts/publish_release.ps1`，把源码门禁/安全扫描/i18n 检查、可选 Android/桌面构建、资产 staging、源码包重生成、SHA256SUMS、Release 正文（资产用途/哈希/SHA256SUMS 自身哈希/签名状态/真机未测声明）、API 推送、tag 与 `gh release create/edit/upload` 串成一条发布流程；通过 `Get-AuthenticodeSignature` 检测 EXE 实际签名状态，未配置 `CSC_LINK` 时明确输出“未签名 + SHA-256 指纹校验”，不伪造受信任签名；`desktop/SIGNING.md` 更新到 v3.146 并说明发布脚本签名流程。
- **版本与验收**：Android versionName 3.146 / versionCode 163，桌面 3.146.0；新增 `tests/sim-device/audit-3146.mjs` 回归并注册到无头/模拟器测试清单；本版本无真实 Android 手机实测，大字体/深色对比/TalkBack、升级覆盖、百度网盘真实 OAuth 与恢复事务仍需按 `docs/REAL-DEVICE-CHECKLIST.md` 真机确认。
- **饮品库与工具分组**：菜品页新增子选项「饮品库」（`js/drinks-module.js`），支持手动输入 8-14 位条形码或拍照识别条码（优先系统 BarcodeDetector，否则内置纯 JS EAN-13/EAN-8/UPC-A 解码）后经 Open Food Facts 自动填充名称/品牌/规格/每 100 mL 营养（7 天缓存、失败或未收录回退手动填写），也可手动添加；分「成品饮料」「自制饮料」两类（自制可记配方），支持搜索、分类筛选、编辑、删除确认与整瓶热量换算；`state.drinks` 纳入 DEF/migrate 白名单校验、完整备份与恢复预览、局域网与 WebDAV 同步实体。工具页改为每张卡片显式声明 `data-tool-group`（`initToolsGroups` 不再用位置索引数组，缺省兜底 `utility`）：背景音乐→「背景音乐」子选项（标签改名）、计算器→「实用」、P2P 下载与自定义下载→「网络」、硬件信息与内存与缓存→「设备」。新增 `tests/sim-device/feat-drinks-3146.mjs` 回归；真机拍照识别与相机文件选择未实测，真实低质量照片可能识别失败并回退手动输入；Open Food Facts 营养为每 100 g 数据近似每 100 mL。

## v3.145 — 2026-12-21

- **安全与隐私**：百度网盘 access_token 改为 PBKDF2(250000)+AES-GCM 设备密文存储（旧明文自动迁移并删除），设置页可“清除已保存 token”；WebDAV 密码仍不落盘、不进日志，`http://` 非本机地址显示红色“凭据将以明文在局域网传输”警示并在保存/连接前二次确认；P2P/磁力下载每次都弹确认框，说明 Tracker/DHT/Peer 可见 IP、上传流量约 32 KB/s 上限、下载完成停止任务且不做长期做种；`docs/PRIVACY.md` 新增联网行为逐项用途表（百度网盘/WebDAV/局域网/定位高度仪/P2P/更新检查/OCR），README 与 Release 补充未签名 EXE 的 SmartScreen 说明和 SHA-256 指纹校验方法；`desktop/SIGNING.md` 增加自签名内测方案与正式证书流程。
- **数据可靠性**：百度网盘/WebDAV 备份改为时间戳自动命名，远端保留最近 3 份快照并支持列表查看、点选恢复版本与刷新；WebDAV 原生客户端新增 PROPFIND 列表与 DELETE，删除旧快照；IndexedDB chunk 校验失败、完整镜像回退、localStorage 缺失修复等事件记录在 `menu-idb-recovery-event-v1` 并在“数据 → 运行诊断”显示，诊断导出包含 `storage.idbRecovery`；新增旧版 120000 次 PBKDF2 备份解密回归测试。
- **代码架构**：PDF 渲染从 MainActivity 拆出 `PdfBookRenderer.java`；崩溃处理器拆出 `CrashReporter.java`，`last-crash.txt` 记录设备型号、Android/SDK、ABI、应用版本/versionCode、WebView UA/版本、线程与堆栈；`NativeTaskManager` 任务 ID 加入每进程随机 `BOOT_ID`，10 分钟清理仅删已结束任务，不误杀大文件上传/P2P 长任务；旧 `window.mm*` 别名标注 `@deprecated v3.145`；新增 `scripts/check_static_gates.py`（禁止无参 `save()`/`scheduleSave()`、MainActivity 行数门禁 6320、CHANGELOG/README 版本一致、废弃别名标注）与 `scripts/sync_version.py`（自动同步 README 版本区），并作为阻塞步骤接入 `.github/workflows/ci.yml`。
- **体验与功能**：设置语言页标注“非中文为部分翻译 Beta，深层页面仍保留中文”；桌面更新下载在 SHA-256 校验成功后显示“校验通过，正在准备校验结果…”再提示安装；计时器响铃在静音/勿扰模式下显示可能受系统限制的提示，横幅 `role="alert"`，CSS 增加高对比 `prefers-contrast` 与 `prefers-reduced-motion` 适配。
- **发布工程**：版本 3.145（Android versionCode 162 / 桌面 3.145.0）；CI 阻塞门禁加入 MainActivity 行数、无参 save、README 版本同步、APK 条目无反斜杠与 16KB 对齐；新增 `docs/REAL-DEVICE-CHECKLIST.md` 真机验收勾选清单与端到端备份恢复演练步骤；Release 正文固定列出安装包/源码包/SHA256SUMS/说明文件用途与 SHA-256。当前环境无真机，真机链路与 Windows 正式签名需按清单人工复核，本版本不声称已完成真机实测。

## v3.144 — 2026-12-21

### 排版精简
- **顶栏收束**：主界面只保留主题切换、布局切换（桌面）、“更多”和设置；游戏、推荐游戏、选项卡固定/收起、侧栏收起文字统一收进“更多”下拉菜单，移动端头部从 8 个按钮降为 3 个。
- **视觉层级统一**：下调标题、导航、卡片、输入框、按钮的圆角与留白，统一暖色/暗色阴影和分隔线；移动端保留 40px 导航触控高度。
- **菜品页瘦身**：分类与“只看收藏 / 全家都能吃”合并为单行横向滑动；菜谱书库入口改为紧凑横幅，筛选下拉进一步压低高度。
- **工具与设置紧凑化**：工具标签、统计块、备份信息、日记/备忘卡片统一收紧内边距，桌面端同步调整多列间距，功能入口与既有布局模式保持不变。

## v3.143 — 2026-12-21

### 遗留项收口
- **原生媒体恢复事务**：新增 `NativeMediaRestore.java`（begin/stage/commit/rollback/journal + 启动恢复未提交事务），JS 恢复流程预检全部媒体后走临时目录事务，任一失败回滚并不污染公共目录。
- **IndexedDB 分层迁移**：`app-core.js` 大状态按域拆分写入 `chunks` store（每域校验和+generation），`kv` 保存完整 shadow 与 layer-meta，localStorage 仅留轻量元数据；启动异步水合，失败自动回退完整镜像。
- **统一原生任务协议**：新增 `NativeTaskManager.java` 与 `native-task.js`（`nt_*` 任务 ID、超时、回调、清理）；成果墙/日记照片保存优先走任务 ID 协议，旧桥保持兼容；原生计时器同步登记统一任务。
- **MainActivity 继续拆分**：抽出 `WebDavClient.java`、`BaiduNetdiskClient.java`、`NativeMediaRestore.java`、`NativeTaskManager.java`。
- **WebDAV 明文 HTTP 设置 UI**：显式勾选并二次确认后才允许 HTTP，默认仍要求 HTTPS。
- **百度网盘 Adapter**：新增 PCS 上传/下载客户端与 `cloud-adapters.js`，支持配置 token/目录、API 上传备份与校验恢复，未配置时明确报错不伪造成功。
- **save() 调用点全部传入 domain**：约 99 处旧 `save()` 调用点逐一改为 `save('dishes'|'plans'|'memos'|'diary'|'wall'|...)`，减少无关域重复序列化。

## v3.142 — 2026-12-21

### 深度审计 P0 修复
- **日记照片不再被应急保存删除**：存储不足精简路径只裁剪历史事件快照，不删除 `data:image` 照片、不回写内存状态；照片与当前数据保持完整。
- **备份轮转升级**：抓取保存前的旧 JSON，不再因延迟读取到新数据而失效；完整数据写入 IndexedDB `state-backup` 槽并带校验和，移除 2MB 限制（小数据仍同步写 localStorage 兼容槽并检查结果）；轮转进行中再次保存时新快照排队写入而不是丢弃，避免备份停留在旧快照。
- **媒体逐文件校验**：完整备份恢复前校验 manifest 与 mediaFiles 数量、fileId、路径、文件名、字节大小、SHA-256、重复项；旧版无 manifest 备份做兼容检查。
- **恢复回滚增强**：媒体写入前预检文件名与 Base64；失败时回滚内存状态、appCfg 以及本次已写入/覆盖的 IndexedDB 书籍正文与音乐；媒体原生写入失败会中止提交。
- **同步可靠性**：局域网 GET/POST 检查 HTTP 状态与业务确认，只有服务端 `ok:true` 提交确认后才推进 `lanPushSince`；Token 改由 `X-Menu-Token` 请求头传递（URL 不再携带）；服务端校验包类型、batchId 幂等并返回 committed；冲突副本未解决项不再自动丢弃，墓碑上限提高到 5000。
- **WebDAV 与日志安全**：加密升级为 PBKDF2 250000 次并写入 formatVersion/kdfIterations（兼容旧 120000 次解密）；密码错误与数据损坏区分提示；默认要求 HTTPS（仅本机调试允许 HTTP）；API 日志对 Bearer/token/password 脱敏。
- **原生与模块版本**：Android 恢复媒体增加 canonical 目录边界校验；`platform-bridge.js`、`media-service.js`、`diary-module.js`、`wall-module.js` 版本对齐 3.142；新增 `audit-3142.mjs` 回归（12 项）。

## v3.141 — 2026-12-21

### 修复与补齐
- **按域保存队列实际接线**：`save(domain)` / `scheduleSave(domain)` 合并同域脏标记，关键域 120ms、重数据域 700ms、默认 300ms 防抖，保留 1.5s 最大等待；`window.__saveQueueStats()` 可查看 queued/lastSaved/lastBytes/lastDurationMs。当前仍是整包写 localStorage + IndexedDB v2 镜像，队列只负责合并调度与诊断。
- **CI 保存性能基线稳定化**：单次保存计时前增加 3 次 JIT 预热，预算从 15ms 调整为 18ms，避免共享 GitHub runner 偶发 15.68ms 抖动误报；新增按域队列回归断言。
- **修正版本历史**：移除 v3.140 误插入产生的重复 v3.139 条目，并如实标注按域队列在 v3.141 才实际接线。

## v3.140 — 2026-12-21

### 烧土豆传奇 · 夜间赶尸系统
- **亡客任务**：顾客等太久/夜间随机事件会生成普通、富贵、迷路、特殊四种亡客，最多 6 个待处理，独立 ID 与状态队列。
- **统一道具与商店**：镇尸符、赶尸铃、引魂灯、赶尸绳全部用餐厅金币购买并进入统一库存；出发扣道具与 10 金币召集费，失败只退回基础消耗一次。
- **赶尸小游戏**：横向夜路 50 秒，点铃铛推进；迷路/灯灭点引魂灯、符纸失效点镇尸符；失控 3 次或超时失败，支持暂停退出后继续。
- **奖励与成长**：普通 100 / 富贵 250 / 迷路 250 / 特殊 500，第五连击 800；6 项成就、连续 3 次特殊任务解锁隐藏赶尸人与“夜行大师”，完成 3 次可雇 NPC 自动处理普通亡客。
- **存档兼容**：烧土豆存档升级 v2，旧存档自动补齐赶尸默认状态；任务、道具、成就、进行中进度全部持久化。
- **代码外置**：烧土豆主脚本从 `index.html` 整体移到 `js/potato-game.js`，首页进一步降到约 1575 行。

### 上轮遗留项
- **列表分页**：成果墙由一次性渲染改为每次 60 张“加载更多”（备忘/菜品此前已有分页）。
- **按域保存接口预留**：v3.140 仅预留保存域记录变量，实际按域队列在 v3.141 补齐。
- **真机矩阵**：验收清单见 `docs/REAL-DEVICE-MATRIX.md`，仍需实际 Android 真机执行，模拟器/无头测试不替代真机结论。

## v3.139 — 2026-12-21


### 架构拆分与性能
- **拆分首页主脚本**：`index.html` 内的 1.24 万行核心逻辑迁移为 `android/app/assets/js/app-core.js`，首页从 15,070 行降到 2,612 行；沿用经典脚本加载顺序，函数/全局事件绑定与离线运行方式不变。
- **拆分 Android 主类辅助模型**：`DownloadProbe`、`MigrationTreeFile`、`MigrationTask`、`MigrationSession` 及断点校验器移入 `MigrationModels.java`，`MainActivity.java` 降到 6,400 行预算内。
- **桌面缩略图统一**：Electron 本地服务器支持 `/media/**?thumb=1`，按与 Android 相同的 360px JPEG/72 质量与 `.thumbs` 缓存规则提供缩略图，点开仍加载原图。

### 数据安全与同步
- **IndexedDB 镜像 v2**：保留 v1 数据并自动升级，新增 `chunks` 预留分区；影子记录写入 `schemaVersion` 与校验和，恢复前验证内容完整性；数据 schema 升到 v4（显式 `schemaVersion`）。
- **同步冲突协议**：局域网与 WebDAV 合并共用统一规则：按 `syncAt` 新者胜出；不同设备双方都修改（含时间戳相同）时保留 `local` / `remote` 两份快照为冲突副本，本机较新也记录远端，不再静默忽略。
- **迁移磁盘预检与断点幂等**：Android 导入迁移包时先检查目标盘总空间（清单总大小 + 64MB 余量）；恢复时目标文件若已存在且 SHA-256 匹配则跳过，重复导入/中断后重试不会重复写入或损坏。

### 体验与门禁
- **权限提醒文案**：系统提醒卡片明确说明通知权限只用于到点提醒、计时器结束和后台计时，不用于广告，拒绝后仍可手动查看。
- **CI 模拟器门禁修复**：GitHub Actions 增加 KVM udev 规则步骤（`/dev/kvm` 0666），解决 ubuntu-22.04 runner 上用户不在 kvm 组导致 x86_64 模拟器无法启动的问题。
## v3.138 — 2026-12-21

### 安全、隐私与平台门禁
- **权限 / 隐私对齐**：`AndroidManifest.xml` 关闭系统云备份与设备迁移（`allowBackup="false"`、`fullBackupContent="false"`、`res/xml/data_extraction_rules.xml`）；README 与 `docs/PRIVACY.md` 逐项说明 `INTERNET`、定位（海拔工具可选）、录音（语音操作可选）、通知、前台服务、安装更新、重启恢复提醒等权限的实际用途，不再声称“只申请 INTERNET”。
- **Electron 隔离与 CSP**：桌面端 `BrowserWindow` 启用 `contextIsolation: true`、`sandbox: true`，preload 改用 `contextBridge.exposeInMainWorld` 暴露 `AndroidBridge`；主进程回调改为在页面主世界执行；`index.html` 与 `LocalServer` HTML 响应新增 CSP（禁止外部脚本，限制媒体/连接来源）和 `X-Content-Type-Options: nosniff`。
- **固定端口失败禁止静默回退**：本地服务绑定 `127.0.0.1:18765` 失败时不再加载 `file:///android_asset/index.html`（origin 变化会让 localStorage 看似丢失），改为阻断页 + “重试/退出”对话框，数据保留在原 origin。
- **CI Android 门禁**：新增 `android/ci-build.sh`（CI 临时调试签名，仅用于安装测试，绝不用于 Release）、`tests/android-emulator-smoke.mjs` 与 `.github/workflows/ci.yml` 的 `android-gate` job：构建 APK → 原始 ZIP 条目校验 → 16KB `zipalign -c -P 16 4` 校验 → API 34 模拟器安装并通过 CDP 校验固定 origin、四个核心模块、页面版本、CSP 与静态资源。

### Android 现代化与体验
- **targetSdk 35 + 16KB 页面**：`targetSdkVersion` 升至 35，Android 15 强制 edge-to-edge 时给 WebView 增加系统栏/输入法内边距；`zipalign` 改为 `-P 16 4` 并在构建脚本保留校验。
- **Photo Picker**：Android 13+ 菜品选图与成果墙上传优先调起系统 Photo Picker（无需存储权限，最多 20 张），旧系统自动回退 SAF/GET_CONTENT。
- **缩略图缓存**：`LocalServer` 新增 `.thumbs` 360px JPEG 缩略图缓存（按原图路径/大小/修改时间 SHA-256 复用），成果墙与日记列表加载原图时附加 `?thumb=1`，点开仍看原图。
- **统一原生计时器**：新增 `SimpleTimerService` 前台服务，主计时器与多计时器状态持久化到 `menu-active-timers` 并同步原生服务；进程被回收后通知继续倒计时，重新打开恢复剩余时间，完成时发出带提示音的完成通知。
- **分享入口**：Manifest 注册 `ACTION_SEND`（text/plain、image/*）；分享文本自动新建备忘并跳到备忘页，分享图片自动导入菜品成果墙。
- **小组件增强**：`MenuWidgetProvider` 在未提供 `line4` 时根据 payload 的过期/临期/剩菜字段自动合成汇总行。

### 架构分期
- **IndexedDB 第 1 阶段**：保持 localStorage 同步主存不变，保存时异步镜像完整压缩 JSON 到同源 IndexedDB；localStorage 缺失时启动自动从镜像恢复并重载，配额不足提示已写镜像。
- **index.html 拆分第 1 阶段**：约 930 行内联样式外置为 `android/app/assets/css/app.css`（字体 URL 修正为 `../fonts/`）；非核心模块 `potato-game.js` 保持按需注入，OCR/专注/厨房等仍在启动后加载，后续继续拆主内联业务脚本。
- **桌面签名 / 自动更新**：桌面检查到新版后可下载 EXE 到 `下载/MenuApp-Updates`，强制校验 Release 的 SHA-256，失败即删除；便携 EXE 不运行中自覆盖。代码签名通过 `CSC_LINK`/`CSC_KEY_PASSWORD` 配置，无证书时明确为未签名，绝不伪造证书；新增 `desktop/SIGNING.md`。

### 本版验证（2026-12-21，模拟器/无头，不等同真机）
- 无头回归 `node tests/run-headless-tests.mjs` 全部通过（`ALL SUITES PASSED`）；`python scripts/ci_check.py` 与 `python scripts/code_audit.py --check` 通过。
- Android 发布 APK：universal / arm64 / armv7 均沿用 v3.113 原始证书（SHA-256 `12844687…c384`）；`aapt2 dump badging` 为 3.138 / 155 / targetSdk 35；原始 ZIP 条目与全部 assets 校验通过；`zipalign -c -P 16 4` 通过；arm64 `libtorrent4j.so` LOAD 对齐 16384。
- Android 模拟器（API 34 `menu_api34`，x86_64 无头，**非真机**）：固定 origin `http://127.0.0.1:18765` 页面版本 3.138 (155)，四个核心模块、`/css/app.css`、CSP、导航渲染全部通过；授予通知权限后 `SimpleTimerService` 前台通知实际显示“冒烟计时 · 00:29”，停止后服务退出；系统分享纯文本生成了备忘；`pickWallImages` 拉起系统 `PhotoPickerActivity`。
- CI 脚本：`android/ci-build.sh` 在本地 Git Bash + build-tools 35.0.0 实测生成 `ci-debug.apk`（临时调试签名，仅门禁），原始条目与 16KB 对齐校验通过，并在 x86_64 模拟器通过 `android-emulator-smoke.mjs`。云端 GitHub Actions 结果以推送后的运行记录为准。
- Windows 便携 EXE `MenuApp-3.138.0-portable-x64.exe`：本地打包成功，**未签名**（未配置证书，没有伪造）；`desktop-smoke.mjs` 16/16 通过；实测 `window.require` / `window.process` 为 undefined（隔离生效）、CSP meta 存在、`/css/app.css` 200 且带 `nosniff`、非 https 更新地址被拒绝。已签名的 EXE 与在线新版 EXE 实际下载未验证。

- 版本：Android 3.138 / versionCode 155，桌面 3.138.0；APK 沿用 v3.113 原始发布签名。模拟器与无头回归不等同真机验收。

## v3.137 — 2026-12-20

### 修复 Android 真机/模拟器外部脚本全部 404，导致写日记添加照片 / 成果墙上传点击无响应
- **真正根因**（模拟器 + ADB + logcat + CDP 实测）：v3.136 的缓存假设不是实际原因。Windows 上 `aapt2 link -A` 把 APK 内嵌套资源条目的目录与文件名分隔符写成了反斜杠（如 `assets/js\platform-bridge.js`）；Python `zipfile` 会把它显示成正常路径，但 Android `AssetManager.open("js/...")` 与 Java `ZipFile` 按正斜杠查找全部失败，`LocalServer` 返回 404，`PlatformBridge / MenuMedia / MenuDiary / MenuWall` 均为 `undefined`，所以日记与成果墙等按钮的事件从未绑定。
- **修复**：`android/build.ps1` 在 `aapt2 link` 之后、追加 dex 与签名之前，把未签名 APK 的全部条目名重写为正斜杠路径；对原本未压缩的条目（尤其 `resources.arsc`）保持 `NoCompression` 存储，避免 Android R+ 安装校验失败；然后才追加 dex / native 库、zipalign、apksigner。
- **构建门禁**：新增 `Assert-ApkAssets`，对未签名 APK、主 APK、arm64/armv7 签名分包逐一检查：无任何反斜杠资源条目、磁盘上每个 `assets/**` 文件都能按正斜杠精确找到、`resources.arsc` 存在且未压缩；任一失败立即中止构建。
- **兜底**：`LocalServer` 在 `AssetManager.open` 失败时按正斜杠路径直接从已安装 APK 的 `assets/` 条目读取；`MainActivity` 仍保留版本号与启动时间戳入口、HTML/JS/CSS `no-store` 响应。
- **验证**（Android 模拟器 API 34，`menu_api34`，WebView 113，非真机验收）：10 个 `/js/*.js` 响应全部 200；`PlatformBridge/MenuMedia/MenuDiary/MenuWall` 均为 object；点击「＋ 写日记」弹出日记编辑框；点击「＋ 添加照片」拉起系统 DocumentsUI 选择器；成果墙点击「＋ 上传菜品成果」同样拉起选择器。另新增 `tests/android-assets-3137-test.mjs` 静态回归与原始 ZIP 路径校验脚本。
- 版本升级为 Android 3.137 / versionCode 154、Windows 桌面 3.137.0；数据结构不变，APK 继续沿用 v3.113 原始签名，可直接覆盖安装。**Android 真机仍未验收**，需用户在手机上覆盖安装确认日记添加照片、成果墙上传以及旧数据保留。

## v3.136 — 2026-12-20

### 修复 Android 升级后写日记添加照片 / 菜品成果墙上传点击无响应
- **原因**：v3.135 把日记与成果墙的处理函数从 `menu-modules.js` 拆到 `diary-module.js` / `wall-module.js`。Android 应用升级覆盖安装后，WebView 可能继续复用升级前缓存的旧 `index.html`；旧页面没有引用两个新模块，却加载了已移除对应处理函数的 `menu-modules.js`，因此“＋ 写日记”“＋ 上传菜品成果”等点击没有任何反应，其他功能正常。
- **修复**：`MainActivity` 加载本地入口时追加 `v=<versionName>&launch=<时间戳>`，确保每次启动和每次升级都请求新的入口文档；`LocalServer` 对 `.html/.js/.css` 返回 `Cache-Control: no-store, no-cache, must-revalidate, max-age=0`、`Pragma: no-cache`、`Expires: 0`，媒体文件缓存策略保持不变。
- **构建防护**：`android/build.ps1` 把 `index.html` 中全部 `/js/*.js?v=` 统一改写为当前 `versionName`，并校验匹配数量和磁盘文件存在，防止未来版本部分脚本仍使用旧缓存参数。
- 新增 `tests/android-cache-3136-test.mjs` 静态回归；版本升级为 Android 3.136 / versionCode 153、Windows 桌面 3.136.0。
- **Android 真机仍未验收**：本版通过无头浏览器、模拟桥和 APK 静态校验；需用户覆盖安装到原 v3.135 手机上，分别确认“写日记 → 添加照片”和“成果墙 → 上传菜品成果”能打开系统图片选择器。

## v3.135 — 2026-12-20

### 工程治理 Stage 3：拆分烹饪日记 / 菜品成果墙模块，完成前端媒体桥迁移（不新增用户功能）
- 新增 `android/app/assets/js/diary-module.js`：从 `menu-modules.js` 拆出烹饪日记状态补齐、统计/排序、编辑器、照片草稿、原生选图接入、列表渲染与 `#diaryNew/#diarySearch/#diaryFilter` 绑定；对外暴露 `window.MenuDiary`，并保留 `window.mmRenderDiary` / `mmOpenDiary` / `mmCreateDiaryDraft` / `mmDiaryPhoto` 兼容别名。
- 新增 `android/app/assets/js/wall-module.js`：从 `menu-modules.js` 拆出成果墙收集、目录信息、归档另存、编辑、渲染、上传按钮与 `#wallUploadBtn/#wallFile/#wallPickDir/#wallSaveAll/#wallSearch/#wallFilter` 绑定；暴露 `window.MenuWall`，保留 `window.mmRenderWall` / `mmUpdateWallDirInfo` / `mmWallPhoto` 兼容别名；成果墙专用 `pickWallImages` 链路与旧 `pickImage` 回退均保持不变。
- `media-service.js` 接收共用原生选图调度（`nativeImagePickAvailable()` / `hasNativeImagePickJob()` / `beginNativeImagePick(job)` 与 `window.onNativeImagePickDone`），仍经 `window.__nativeImagePickSink` 分流 `onNativeImagePicked`，保持防重入、失败清理与回调契约；`menu-modules.js` 行数由约 1485 行降到约 970 行，仅保留周菜单/分析/同步/备份等扩展并通过 `MenuDiary` / `MenuWall` 调用。
- `index.html` 内联脚本中的媒体/文件桥调用迁移为 `PlatformBridge`：`saveFileEx`（成果墙归档、导出、书库、GPX、音乐、体重）、`pickFolder`（图片/备份/导出/视频/备忘录/书库/下载/音乐/体重目录）、`deleteImage` 与 `pickImage`；`PlatformBridge.canDeleteImage()` / `canPickFolder()` 补齐能力查询；`platform-bridge.js` 移至 `head` 提前加载，保证内联 `init()` 阶段桥已可用；脚本加载顺序为 `platform-bridge.js → media-service.js → diary-module.js → wall-module.js → menu-modules.js`。
- 本版不修改 `MainActivity.java`、`desktop/main.js` 桥实现、数据结构与用户功能；历史 `APP_CHANGELOG` 记录保持原样，版本号统一升级为 Android 3.135 / versionCode 152、Windows 桌面 3.135.0。
- 测试：新增 `tests/modules-3135-test.mjs`（模块拆分静态契约、MediaService 选图调度行为，11 项）与 `tests/sim-device/android-modules-3135.mjs`（无头浏览器 + 模拟 AndroidBridge，验证页面加载顺序、日记/成果墙跨模块集成、日记原生选图、成果墙 pickImage 回退、内联媒体/文件桥迁移，6 项）；同步更新 `services-3134-test.mjs`、`wall-native-3132-test.mjs`、`bugfix-regression.mjs`、`android-services-3134.mjs`、CI 脚本、审计预算与文档。
- **Android 真机仍未验收**（无真机/模拟器，不能把模拟桥/无头浏览器测试当成真机验收）。

## v3.134 — 2026-12-20

### 工程治理 Stage 2：统一 PlatformBridge / MediaService（不新增用户功能）
- 新增 `android/app/assets/js/platform-bridge.js`：统一封装 `window.AndroidBridge` 能力检测与语义调用（`canNativePickImage` / `canPickWallImages` / `canSaveFileEx` / `hasFolderApi` / `pickImage` / `pickWallImages` / `saveWallPhoto` / `saveDiaryPhoto` / `saveFileEx` / `deleteImage` / `pickFolder`），业务模块不再自行判断 `isDesktop` 或 `typeof AndroidBridge.xxx`。
- 新增 `android/app/assets/js/media-service.js`：从 `menu-modules.js` 抽出成果墙与烹饪日记照片保存逻辑，保留 `onNativeWallPhoto` / `onNativeDiaryPhoto` 回调名、各自独立的串行队列、15 秒超时、超时后 5 秒忽略迟到回调、异步桥失败/抛错立即结束等待等既有行为。`index.html` 在 `menu-modules.js` 之前加载这两个模块，并用 `?v=3.134` 刷新缓存。
- `menu-modules.js` 的成果墙/日记原生选图、照片保存、成果墙图片归档另存、CSV/文本导出改为调用 `PlatformBridge` / `MenuMedia`；保留 `window.mmWallPhoto` / `window.mmDiaryPhoto` 对外接口；`menu-modules.js` 行数由约 1540 行降到约 1485 行。
- 本版不修改 `MainActivity.java`、`desktop/main.js` 桥实现与数据结构；`index.html` 内联脚本中的媒体桥调用保留现有行为，留待 Stage 3 随模块拆分迁移。
- 测试：新增 `tests/services-3134-test.mjs`（PlatformBridge / MediaService 单测，覆盖能力检测、回调隔离、并发队列、超时与迟到回调忽略、失败快返、无桥降级）与 `tests/sim-device/android-services-3134.mjs`（无头 Android 模拟链路回归）；更新 `scripts/ci_check.py` 校验全部 `assets/js/*.js` 语法与脚本加载顺序；更新治理审计预算和 `tests/governance-3133-test.mjs` 兼容的静态契约（`tests/wall-native-3132-test.mjs` 改为验证 PlatformBridge 语义）。
- 版本：Android 3.134 / versionCode 151；Windows 桌面 3.134.0。**Android 真机仍未验收**（无真机/模拟器，不能把模拟桥/桌面冒烟当成真机验收）。

## v3.133 — 2026-12-20

### 工程治理基线（不改用户功能，不加新功能）
- 按长期治理方案建立第一阶段基础：**完整备份 v3.132 稳定源码/Git 历史、建立 develop 与重构分支、固化 AI 开发规范、补齐架构/接口/数据/回归文档、加入可执行代码审计与 CI 守卫**；不进行一次性大重构。
- 新增 `AI_DEVELOPMENT_RULES.md`：明确数据安全、模块边界、异常处理、测试底线、Git 分支、发布流程、回滚方式与交付格式；再次明确禁止恢复回收站、菜谱版本历史、两级标签、菜谱探索，库存批次不得扩成完整冰箱管理，APK 必须沿用 v3.113 原签名。
- 新增 `scripts/code_audit.py`：扫描源码规模、超大文件行数预算、空 catch 基线（只减不增）、重复顶层函数、window 全局导出、`AndroidBridge` 直接调用清单、localStorage 使用点、高风险模式计数，并守卫已移除功能不得重新出现；`--check` 已接入 `scripts/ci_check.py`。
- 新增文档：`docs/API-CONTRACTS.md`（Android/桌面桥与回调契约）、`docs/DATABASE-SCHEMA.md`（`menu-app-v6` 状态字段、媒体规则、备份迁移约束）、`docs/REGRESSION-CHECKLIST.md`（12 项永久功能回归 + Android 真机 10 项 + 压力底线）；`docs/ARCHITECTURE.md` 补充当前模块边界与渐进目标结构；`docs/CODE_AUDIT-v3.133.md` 为本次体检报告。
- 新增 `tests/governance-3133-test.mjs`（20 项静态治理测试）并挂入无头回归 runner；本版不修改页面业务逻辑与数据结构。
- 备份与分支：`main` 稳定 tag `v3.132`；本地稳定备份 `D:\菜单\_backup\menu-app-v3.132-stable-source.zip` 与 `menu-app-v3.132.bundle`；远程新增 `develop` 分支；本版改动在 `refactor/v3.133-governance` 分支完成。
- 版本：Android 3.133 / versionCode 150；Windows 桌面 3.133.0。**Android 真机仍未验收**（无真机/模拟器，v3.132 的 10 项真机清单继续保持待测，不能用无头测试替代）。

## v3.132 — 2026-12-20

### Android 成果墙专用原生选图（独立入口 / 独立回调 / 原生压缩）
- **背景**：v3.131 让成果墙复用了通用的 `AndroidBridge.pickImage()` 与 `onNativeImagePicked/onNativeImagePickDone`，虽已避开隐藏 file input，但与菜品编辑、步骤配图、日记共用同一套回调，存在未来互相覆盖回调的风险，也没有在原生层压缩大图。本版按专项方案为成果墙建立独立原生选图链路。
- **请求码修正**：方案建议 `REQ_WALL_IMAGE = 1007`，但 `MainActivity.java` 中 `REQ_TORRENT = 1007` 已占用，直接使用会与种子导入结果混淆；本版改用未使用的 **`REQ_WALL_IMAGE = 1021`**。
- **修改前（v3.131 关键代码）**：
  ```javascript
  // menu-modules.js
  if (nativeImagePickAvailable()) { // 与菜品/日记共用 pickImage + onNativeImagePickDone
    beginNativeImagePick({ type: 'wall', onPicked: ..., onDone: ... });
    return;
  }
  ```
  ```java
  // MainActivity.java
  private static final int REQ_IMAGE = 1006; // 菜品、步骤、日记、成果墙共用
  ```
- **修改后（v3.132 关键代码）**：
  ```javascript
  // menu-modules.js
  if (window.AndroidBridge && typeof AndroidBridge.pickWallImages === 'function') {
    if (wallNativePickActive) return;
    wallNativePickActive = true; wallNativePickAdded = 0; wallNativePickFailed = 0;
    AndroidBridge.pickWallImages();
    return;
  }
  window.onNativeWallImagePicked = function(name, url, size) { ... };
  window.onNativeWallImagePickDone = function(status, okCount, failCount, errorMsg) { ... };
  ```
  ```java
  // MainActivity.java
  private static final int REQ_WALL_IMAGE = 1021;
  @JavascriptInterface public void pickWallImages() { runOnUiThread(... pickWallImagesInternal()); }
  ```
- **Android 原生（MainActivity.java）**：
  - 新增 `Bridge.pickWallImages()`、`pickWallImagesInternal()`、`importWallImages()`、`importSingleWallImage()`、`saveCompressedWallImage()`。
  - `pickWallImagesInternal()` 优先 SAF `ACTION_OPEN_DOCUMENT`（`image/*`、`EXTRA_ALLOW_MULTIPLE=true`、`FLAG_GRANT_READ_URI_PERMISSION`），失败回退 `ACTION_GET_CONTENT`；启动异常写入 `Log.e` 并回调 `onNativeWallImagePickDone("error","0","1",原因)`。
  - `onActivityResult` 的 `REQ_WALL_IMAGE`：成功调用 `importWallImages(data)`；取消/空结果回调 `onNativeWallImagePickDone("cancel","0","0","")`。
  - `importWallImages()`：支持 `ClipData` 多选与单张 `data`；逐张导入并回调 `onNativeWallImagePicked(name,url,size)`；单张失败不影响其他图片，结束后回调 `onNativeWallImagePickDone("done",ok,fail,lastError)`；真实异常写入 `Log.e("MenuApp", "成果墙图片导入失败 uri=...", e)`。
  - `saveCompressedWallImage()`：`BitmapFactory` 先读尺寸再按 `inSampleSize` 采样解码，最长边限制 1200，缩放后写 JPEG（质量 82）；内存不足/解码失败时记录 `Log.w` 并回退原图原子复制。
  - 所有写入先写 `*.part` 临时文件，成功后 `renameTo` 目标文件；失败/异常删除不完整临时文件。
- **前端（menu-modules.js / index.html）**：
  - 新增独立状态 `wallNativePickActive / wallNativePickAdded / wallNativePickFailed`，点击上传时防止重复启动选择器；按钮文字显示“选择图片中…”。
  - 新增 `window.onNativeWallImagePicked` 与 `window.onNativeWallImagePickDone`：逐张写入 `state.wallImages` 并立即保存/渲染，最多 500 张，筛选切到“我上传的”，自定义文件夹存在时异步另存；完成时恢复按钮并提示“已加入成果墙 N 张”，部分失败附带失败数量与原因；取消/空结果静默恢复；启动错误显示“无法打开图片选择器：原因”；保存失败显示“图片保存失败：原因”。
  - 保留 `window.onNativeImagePicked`（`index.html` 菜品编辑/步骤配图接收器与 v3.131 日记接收器分流）不改动；保留 `#wallFile` 回退给 Windows 桌面/浏览器，以及仅有 `pickImage` 的旧桥兼容分支。
- **测试**：
  - 新增 `tests/sim-device/android-wall-picker-3132.mjs`（10 项：专用入口调用与防重入、多选逐张渲染、完成复位与数量提示、取消、启动错误、部分失败、启动抛错恢复、连续 10 次、日记 `pickImage` 隔离、无运行时异常）。
  - 新增 `tests/wall-native-3132-test.mjs`（11 项静态契约：请求码 1021 且不与 REQ_TORRENT 1007 冲突、Bridge/内部方法/onActivityResult、JPEG 1200 压缩、`.part` 原子写入、异常日志、JS 专用回调与回退、Manifest 不新增存储权限）。
  - 既有 v3.131 9 项模拟回归保持通过；以上均为无头模拟桥接/静态测试，**不是 Android 真机验收**。
- 版本：Android v3.132（versionCode 149）；桌面版 3.132.0。数据格式与签名证书兼容，可直接覆盖升级。

## v3.131 — 2026-12-20

### 修复：Android 端菜品成果墙上传入口无法启用
- **根因**：Android 成果墙的「＋ 上传菜品成果」按钮此前只会触发隐藏的 `<input type="file">.click()`，依赖 WebView 的 `onShowFileChooser` 回调；项目里已经为菜品编辑/步骤配图实现了原生 `AndroidBridge.pickImage()`（SAF `ACTION_OPEN_DOCUMENT` + 复制到应用私有目录 + 回调前端），但成果墙和日记没有接入，导致部分机型点击后无法正常拉起系统图片选择器，看起来“上传入口没反应”。
- **Android 前端**：`menu-modules.js` 在 `window.AndroidBridge && AndroidBridge.isDesktop !== true && typeof AndroidBridge.pickImage === 'function'` 时，让 `#wallUploadBtn` 与日记 `#diaryAddPhoto` 调用原生选图；桌面版、浏览器继续使用原有隐藏文件输入/桌面桥，不影响 v3.129/v3.130 已有上传路径。`index.html` 的 `window.onNativeImagePicked` 增加全局接收器分流，避免成果墙没有 `#upBox` 时把刚导入的图片误删。
- **多选与状态**：原生回调逐张触发时立即写入 `state.wallImages`、保存状态并渲染成果墙（筛选自动切到“我上传的”），日记逐张加入草稿并限制最多 9 张；新增 `window.onNativeImagePickDone(ok, fail, errorMsg)` 统一恢复按钮文字/可用状态并提示“已加入成果墙 N 张”或明确失败原因，取消选择不报错、不新增图片。
- **Android 原生（MainActivity.java）**：`pickImageInternal()` 在没有 `ACTION_OPEN_DOCUMENT` 处理器的设备上回退 `ACTION_GET_CONTENT + image/* + EXTRA_ALLOW_MULTIPLE`，全部失败时提示并回传 `onNativeImagePickDone(0,1,原因)`；`REQ_IMAGE` 取消/空结果回调 `cancelled`；`importPickedImages()` 先写 `.part` 临时文件再原子改名，逐张统计成功/失败数量并把最后错误信息回传前端，同时保留每张成功的 `onNativeImagePicked(name,url,size)` 兼容既有菜品/步骤配图流程。
- **测试**：新增 `tests/sim-device/android-wall-upload-3131.mjs`（9 项：Android 点击调 `AndroidBridge.pickImage` 且不触发隐藏 file input、多图逐张入库并立即渲染、完成回调恢复按钮与数量提示、取消不报错、保存失败显示明确原因、启动抛错恢复、连续 10 次上传不失效、日记原生添加照片、无运行时异常）。**以上为无头模拟 AndroidBridge 的前端链路测试，不是 Android 真机验收**；真机 8 项（相机/相册打开、单张、多选、取消、大图、重启保留、连续 10 次、Android 7/10/13+）仍需在真机执行。
- 版本：Android v3.131（versionCode 148）；桌面版 3.131.0。数据格式与签名证书兼容，可直接覆盖升级。

## v3.130 — 2026-12-20

### 大容量扫描与交互稳定性优化
- **桌面端存储容量扫描不再逐文件同步 stat**：`desktop/main.js` 的 `scanDesktopStorageDirAsync()` 此前在每个文件上调用 `fs.statSync()`（同步阻塞主进程），现在改为每 64 个文件一批 `fs.promises.stat()` 并发读取、异步统计大小；文件分类与目录预算/排除/取消逻辑不变，取消时立即停止且不返回部分结果。扩展名分类由逐个遍历 6 个 Set 改为预计算 `DESKTOP_STORAGE_EXT_MAP`（O(1) 查表）。
- **成果墙/日记照片保存失败快返**：`menu-modules.js` 的 `saveWallPhotoData()` / `saveDiaryPhotoData()` 会检查异步桥返回值（Promise 解析为失败对象 `{ok:false}`、`false`、`null` 或 Promise 拒绝）并立即以空串结束，不再让用户等满 15 秒超时；失败不设置 `wallPhotoIgnoreUntil`，不会误伤紧接着的下一次上传。成功回调路径与 Android 同步桥保持不变。
- **搜索输入防抖**：成果墙 `#wallSearch` 与日记 `#diarySearch` 输入后 80ms 再整表渲染，连续按键只执行最后一次；筛选下拉、清空/筛选变更仍即时渲染。
- **测试**：`tests/desktop-storage-overview-test.mjs` 扩至 25 项（新增异步 `fs.promises.stat` 调用断言、同步 `statSync` 调用上限、180 文件分批并发统计精确字节数）；新增 `tests/sim-device/wall-optimize-3130.mjs`（11 项：失败对象/null/Promise 拒绝/同步抛错均在 300ms 内返回空串、成功回调、失败不污染下次上传、成果墙/日记搜索防抖与筛选即时、无运行时异常）。
- 版本：Android v3.130（versionCode 147）；桌面版 3.130.0。数据格式与签名证书兼容，可直接覆盖升级。

## v3.129 — 2026-12-20

### 修复：Windows 桌面端菜品成果墙上传无反应
- **根因**：`desktop/preload.js` 中 `saveWallPhoto / saveDiaryPhoto` 通过 `ipcRenderer.invoke('bridge-async')` 调用异步桥，但 `desktop/main.js` 的 `handleAsync()` 未注册 `save-wall-photo`、`save-diary-photo` 两个操作（仅存在于同步 `handleBridge()`），异步调用直接抛出“未知桌面桥接操作”，Promise 返回 `{ok:false}` 且不再触发 `onNativeWallPhoto` 回调；前端 `saveWallPhotoData` 等待 15 秒超时并 resolve 空串，成果墙停在“上传处理中…”后失败，表现为没有反应。
- **修复**：在 `handleAsync()` 补齐 `save-wall-photo` 与 `save-diary-photo`，复用既有 `saveNativePhotoDataUrl()`（原子写入图片目录并通过 `onNativeWallPhoto / onNativeDiaryPhoto` 回调本机地址）；同时审计 preload 中全部异步桥接操作，确认无其他缺失项。
- **影响**：成果墙添加成品图（压缩 → 桌面保存 → 写入 `state.wallImages` → 渲染图块 → 提示）恢复正常；烹饪日记保存照片同步恢复。Android 端原有 `MainActivity.saveWallPhoto / saveDiaryPhoto` 未改动。
- **测试**：`tests/desktop-smoke.mjs` 新增回归项：在打包 EXE 内验证 `AndroidBridge.saveWallPhoto` 与 `saveDiaryPhoto` 回调返回 `/media/images/wall_*`、`diary_*` 地址，并通过成果墙隐藏文件输入投递真实图片，确认 `state.wallImages` 增加且 `#wallGrid` 渲染出图块；冒烟项由 15 项增至 16 项。
- 版本：Android v3.129（versionCode 146）；桌面版 3.129.0。数据格式与签名证书兼容，可直接覆盖升级。

## v3.128 — 2026-12-20

### 菜品步骤配图（图文教程逐步配图）
- **编辑/新增菜品**：填写「图文教程 / 步骤」后，下方按步骤列出每一行（序号 + 步骤文本 + 当前配图缩略图），每步可单独「添加图片 / 更换图片 / 移除」，最多 30 步。原生端（Android / Windows 桌面）走现有 `AndroidBridge.pickImage()`，选图回调通过 `pendingStepImageIndex` 写入对应步骤；浏览器端用独立隐藏文件输入并压缩。顶部的「菜品图片 / 图文教程」上传器保持不变：第一张封面、其余作为教程图，步骤未单独配图或移除专属图后自动按原顺序回退展示（完全兼容旧菜谱）。
- **数据模型**：新增 `dish.stepImages` 字符串数组，与解析后的步骤序号对齐（空字符串表示该步未单独配图）；保存时按当前步骤数对齐并去除尾部空值；`validateDish` 只保留 `data:image/` 与 `http(s)` 地址、截断到 30 项并去掉尾部空值。
- **展示**：菜品详情页把做法步骤逐条渲染（序号、文本、可选配图，点击看原图），不再用整段 `<pre>`；未用于步骤的顶部教程图单独列在「更多图文教程」；做饭模式原本已有 `#cookStepImage`，通过 `parseCookSteps` 优先取该步专属图、缺省回退教程图；空步骤判断兼容仅有 `stepImages` 的情况。
- **数据安全与清理**：编辑保存时对比旧菜品的 `images / stepImages / video`，由 `cleanupDishMedia` 统一删除不再被任何菜品（含步骤图）引用的旧文件；替换/移除刚选但未保存的步骤图会立即回收；取消编辑会回收本次新选且未被引用的步骤图；顶部删图/改名/移动会同步更新步骤区预览，`replaceImageUrl` 同步映射 `stepImages`。
- **备份/恢复/同步/统计**：`backupMediaRefs` 增加 `module: 'dish-step'`（原图纳入完整备份）；`normalizeMediaStateUrls` 归一化 `stepImages` 本机地址；`summarizeStateStorageCounts` 与 `menu-modules.js` 的图片计数、图片库候选、`applyDishBundle` 合并、文本导入创建均兼容步骤图；旧 dataURL 步骤图复用 `AndroidBridge.importImageData(dishId, 1000 + index, data)` 与原回调 `onNativeImageMigrated`（index ≥ 1000 视为步骤图）迁移到本机文件。
- **测试**：新增 `tests/sim-device/dish-step-images-3128.mjs`（32 项）：解析与回退、`validateDish` 清洗、逐步添加/替换/移除、顶部教程图回退、保存持久化、编辑回收、取消回收、详情页、做饭模式、旧菜谱兼容、备份引用、删除清理、存储统计、URL 归一化、旧 dataURL 迁移回调与重载持久化。`tests/run-headless-tests.mjs` 已纳入。
- 版本：Android v3.128（versionCode 145）；桌面版 3.128.0。数据格式与签名证书兼容，可直接覆盖升级。

## v3.127 — 2026-12-20

### 存储容量统计：正确性、异步与去重
- **重复统计修复**：Windows 桌面端与 Android 端统一按「媒体目录、默认备忘目录、已选自定义文件夹」规划扫描目标；同一目录选到多个类型、自定义文件夹互相嵌套（子目录在父目录内、父目录包含已归类子目录）、Windows 路径大小写不同时，同一文件只统计一次。父目录只统计未被已归类子目录覆盖的部分；默认备忘目录落在媒体目录内时先按备忘录归类再扫描媒体并跳过该子目录。Android 端跨自定义 SAF 文件夹共享已扫描目录与已统计文件（按 authority + documentId），同一 SAF 文件夹被选到备份/导出等多个类型不再重复计数；递归防环同时用于跨文件夹跳过已归属子目录。
- **桌面端扫描异步化**：`desktop/main.js` 新增 `storageBreakdownInfoAsync()`（`fs.promises.opendir` 流式读取 + 每 256 项 `setImmediate` 让出事件循环）与 `startDesktopStorageBreakdown(requestId)`；`preload.js` 新增 `AndroidBridge.requestStorageBreakdown()`，通过异步 IPC 触发，结果经 `onStorageBreakdown` 回调返回，不再使用 `ipcRenderer.sendSync` 阻塞渲染进程。连续刷新/重复点击会递增扫描序号并尽快取消旧扫描，只有最新结果会回传。
- **Android 端可取消 + 最新结果优先**：`requestStorageBreakdown(requestId)` 每次递增 `storageBreakdownSeq`，后台线程在目录/SAF 遍历中检查序号并尽早退出；只有最新一次扫描会回调。回传 JSON 带 `requestId`。
- **前端防过时结果 + 缓存**：请求携带 `requestId`，回调中的 `requestId` 与当前请求不一致时丢弃；原生结果缓存 60 秒，60 秒内重新进入数据设置页复用上次结果且不重新扫描（业务数据行仍按当前 `state` 重算），点击「刷新统计」强制重新扫描；浏览器回退结果不缓存。`utf8ByteLength()` 改为直接遍历字符计数，不再为整段 JSON 额外分配一份 `TextEncoder` 缓冲区。
- **设备容量按媒体目录所在磁盘统计**：桌面端 `statfsSync` 从固定用户目录改为优先使用媒体目录/扫描根目录所在磁盘（媒体放在非系统盘时容量与可用空间正确）；Android 端原本已按 `mediaDir` 统计，保持不变。
- **扫描预算**：桌面/Android 同步增加目录项预算（40 万项），避免大量空目录导致扫描时间不可控；文件上限仍为 20 万，超出后标记 `truncated` 并提示统计不完整。

### 数据安全：桌面端原子写入
- 新增 `atomicWriteFileSync()`（同目录临时文件 → 写入 → `fsync` → `rename` 原子替换；rename 不被允许时先把旧文件改名备份、放入新文件后再删除备份，失败则恢复旧文件，绝不先删除唯一一份旧数据）。
- 应用范围：`desktop-state.json`（文件夹/恢复目录/语言配置）、备忘录、JSON 备份导出/网盘保存、恢复媒体/图片文件、**所有导入的图片、视频、日记照片与成果墙照片**、视频临时文件。
- `desktop-state.json` 每次保存前保留上一份有效文件为 `.bak`；启动读取失败/主文件损坏时自动回退 `.bak`，避免静默重置文件夹配置。
- 迁移恢复 `extractToDest()` 不再先删除目标文件再 rename：直接原子替换，rename 失败时保留原文件并回滚。

### 测试
- `tests/desktop-storage-overview-test.mjs` 扩至 22 项：新增嵌套自定义文件夹去重、父目录排除已归类子目录、异步扫描结果与同步扫描逐项一致、取消返回 null。
- 新增 `tests/sim-device/storage-overview-3127.mjs`（9 项）：UTF-8 字节数与 `TextEncoder` 在 ASCII/中文/emoji/孤立代理项/控制字符下一致、原生结果 60 秒缓存不再调用原生、缓存命中仍按当前状态重算业务数据、刷新按钮强制重扫、过时 requestId 回调被丢弃、Web 回退不写缓存、无运行时异常。
- 新增 `tests/desktop-atomic-write-test.mjs`（5 项）：新文件、覆盖更短内容无残留、二进制嵌套目录、写入失败/rename 失败时原文件完整且临时文件清理。
- 版本：Android v3.127（versionCode 144）；桌面版 3.127.0。数据格式兼容，签名证书不变，可直接覆盖升级。

## v3.126 — 2026-12-19

### 存储容量总览
- 设置 → 数据页顶部新增「存储容量总览」卡片：按数据类型分别显示总占用容量——业务数据（菜品/库存/备忘/历史等本地数据库）、图片（菜品/日记/成果墙）、视频、书籍 / PDF、备忘录文件、音乐 / 音频、字体、文档、迁移回退文件、其他文件，以及备份/导出/视频/图片/备忘/下载/书籍/音乐/字体/身体/恢复等已选择的自定义文件夹。
- 总览头部显示应用数据合计（含文件数量）与设备已用 / 总容量 / 可用空间 / 已用百分比和进度条；≥80% 变黄、≥90% 变红。截断时提示实际占用可能更大。
- Windows 桌面端：`desktop/main.js` 新增 `storageBreakdownInfo()`（扫描媒体目录、默认备忘目录、已选择的自定义文件夹，按路径/扩展名归类，路径去重并跳过已被媒体目录覆盖的子目录，最多 20 万文件）；`preload.js` 暴露 `AndroidBridge.getStorageBreakdown()`，同步走 `get-storage-breakdown` IPC；容量取自 `fs.statfsSync`。
- Android 端：`MainActivity` 新增 `AndroidBridge.requestStorageBreakdown()` 后台线程扫描（`onStorageBreakdown` 回调），统计应用媒体目录、默认备忘目录和已选 SAF 自定义文件夹（递归深度 ≤8、`seen` 防环、最多 20 万文件，容量取自 `StatFs`），不阻塞界面；45 秒超时或桥接不可用时回退浏览器统计。
- 浏览器 / 无原生环境回退：业务数据按 `compactStateForStorage(state)` 的 UTF-8 JSON 字节数计算，媒体类别显示记录/文件数并标「未统计」，同时用 `navigator.storage.estimate()` 显示浏览器配额；45 秒超时回退。
- 支持「刷新统计」按钮与每次切换到数据设置页时自动刷新；并发刷新用 `__storageOverviewSeq` 防乱序覆盖。中英文词条同步。
- 测试：新增 `tests/sim-device/storage-overview-3126.mjs`（分类归一化/合并、容量与百分比、排序、原生同步/异步桥、刷新与危险阈值、Web 回退、移动端无溢出）与 `tests/desktop-storage-overview-test.mjs`（真实临时目录扫描、去重、跳过媒体内子目录、总字节精确匹配）。
- 版本：Android v3.126（versionCode 143）；桌面版 3.126.0。数据格式兼容，签名证书不变，可直接覆盖升级。

## v3.125 — 2026-12-19

### 100GB 级大容量存储稳定性
- 迁移上限全面提升：单文件 100GiB、总原始 120GiB、最多 50000 个文件（JS 预检、Windows 桌面原生、Android 原生三端常量一致）；`fmtSize()` 增加 TB 档位（≥1024GiB 显示 `xx.xx TB`）。
- 桌面端迁移 ZIP 重写为流式 ZIP64 写入：单文件/偏移超过 4GiB 自动写 ZIP64 本地头（0xFFFFFFFF + 0x0001 扩展）与 24 字节数据描述符、ZIP64 中央目录扩展字段；条目数 ≥65535 或中央目录偏移/大小超过 4GiB 时写 ZIP64 EOCD + locator。≤8MiB 条目仍用 DEFLATE(8)，>8MiB 直接用 STORED(0)，避免对视频/大文件做无效压缩。
- 桌面端迁移导入改为**零暂存目录**：只读 ZIP 中央目录与 `manifest.json`/`backup.json`，按 4MiB 分块流式校验每个文件的 SHA-256/CRC32，不再把整包解到临时目录；提交时逐文件流式解到目标路径的 `.menu-migrating-*.part` 临时文件，校验大小/SHA-256 后原子 rename 覆盖。导出前与提交时按目标磁盘逐一用 `fs.statfsSync` 预检可用空间（导出需 `总大小 + max(256MiB, min(2GiB, 0.5%))`，恢复按每个目标目录校验 `expected + 32MiB`），空间不足在开始前给出明确中文错误。
- 桌面端导入读取支持 classic + ZIP64：解析 ZIP64 locator/EOCD、中央目录 0xFFFFFFFF 字段从 0x0001 extra 读取；DEFLATE 小条目限制 `csize ≤ 64MiB`、`usize ≤ 256MiB` 防 ZIP 炸弹；所有条目校验大小/CRC/SHA-256 后才允许恢复。
- Android 端新增纯 Java `MigrationZip.java`：顺序 `RandomAccessFile` 写入（STORED + 流式 CRC32/SHA-256，写后回填本地头 CRC；单文件/偏移超 4GiB 自动 ZIP64 头与扩展、结尾自动 ZIP64 EOCD/locator）；读取端基于 `FileChannel` 随机读中央目录，4MiB 分块流式校验/恢复；自定义 SAF 文件夹直接流式写出到目标 URI（`DocumentsContract.createDocument` / `openOutputStream("wt")`），不再先落一份 100GB 本地临时副本；仅在来源 URI 不可 seek 时回退缓存临时文件。
- Android 迁移导出改由 `MigrationZip.Writer` 边读边算 SHA-256/CRC32 写入（`addStream`），导出前检查缓存目录可用空间；清单上限 50000 文件 / 100GiB 单文件 / 120GiB 总量。
- 迁移进度心跳与超时：JS `migrationWaitOnce()` 每次收到 `onMigrationArchiveProgress` 都会重置空闲超时（15 分钟），原生在导出/校验/恢复阶段每 400–500ms 回传 `{phase,done,total,current}`；界面实时显示 `已处理 / 总量 / 百分比 / 当前文件`，100GB 慢速读写不再误报超时。
- 稳定性测试：`tests/storage-sparse-test.mjs` 升级为 70GiB 视频 + 30GiB 文档 = 100GiB 稀疏文件压力；新增 `tests/sim-device/storage100-3125.mjs`（100GiB 库汇总、单文件 100GiB 边界、120GiB 总量边界、50000 文件上限、TB 显示、进度文本与心跳重置超时）；`tests/desktop-migration-native-test.mjs` 扩至 32 项（新增 ZIP64 头字段断言、Python `force_zip64` 包跨端恢复、Java `MigrationZipRoundtrip` 经典/强制 ZIP64/损坏检测单测）；另完成真 4.2GB 单文件 ZIP64 双向读写实测（桌面 Node 写入/读取 + Java 写入/读取 + Python `zipfile` 校验）。
- 版本：Android v3.125（versionCode 142）；桌面版 3.125.0。签名证书不变，数据格式兼容，可直接覆盖升级。

## v3.124 — 2026-12-19

### 性能与内存
- 落盘瘦身：`saveNow()` 写入的副本去掉空值/默认值字段与 `syncAt/syncDevice`（读取时由 `migrateAndValidate` 补齐，数据零丢失）；1.3MB 状态 → 830KB（-36%），相同夹具单次保存 25.5ms → 13.4ms。
- 保存主路径减负：`trackSyncChanges()` 与 60 秒滚动备份改为空闲时执行，不再在保存时扫描/序列化全部实体。
- 同步快照 `__syncSnap` 改为 64 位双散列指纹，不再为每条记录常驻 JSON 字符串副本。
- 切页优化：工具页先绘制首帧，下一空闲帧再渲染体重图表，去掉隐藏 Canvas 触发的整页强制回流；切页主线程耗时全部 ≤72ms。
- 搜索别名只算一次；忌口关键词按签名缓存。
- 新增性能回归套件 `tests/sim-device/perf-3124.mjs`（10 项断言，夹具：500 菜 / 300 批次 / 2000 备忘 / 10000 历史）与 `docs/PERF-v3.124.md` 实测记录。

### 兼容
- 版本：Android v3.124（versionCode 141）；桌面版 3.124.0。存储键名与数据格式不变，签名证书不变，可直接覆盖升级。

## v3.123 — 2026-12-19
- 剩菜闭环：剩菜卡片新增「加入今晚」（同一剩菜当天重复点击幂等，只生成 1 条晚餐引用）；吃掉一份/加入今晚写入剩菜复用流水（`state.leftoverLog`，随备份/恢复/迁移一起走）
- 厨房看板 6 项指标：采购支出、菜品成本、浪费率（金额口径 / 缺价时按次数估算）、临期消耗率、做饭次数、剩菜复用次数；空数据显示 0 / —；旧看板信息折叠保留
- 桌面小组件：payload 增加 `line4/badge`（临期数、过期数、剩菜份数），Java 端截断超长菜名并显示第 4 行
- 烹饪专注模式（`js/focus-v4.js`）：隐藏顶栏与 `#appNav`、步骤字号 22px、保持屏幕常亮；`state.cookingSession` 全量持久化，重载自动恢复进度与专注状态
- 多步计时队列：一步可识别多个时长（如“煮 5 分钟再焖 2 分钟”），链式计时用绝对 `endsAt` 不漂移；推进步骤结束该步计时、其它步计时不受影响；后台回来立即校正；到点震动 + 提示音 + 步骤高亮
- 语音：Android 桥接 `SpeechRecognizer`（`isVoiceInputAvailable/startVoiceCommand/stopVoiceCommand/hasTtsEngine`），软匹配 下一步/上一步/开始/暂停/好了（含“下一部”错字）；不可用或拒绝授权只 toast 一次并隐藏按钮；桌面端隐藏；朗读去掉序号/markdown 且只读 1 次
- 拍图识字导入（OCR，`js/ocr-import.js`）：本地桥接优先（`AndroidBridge.ocrImage`，无模型时返回 engine_missing 并引导「文字粘贴导入」）；在线 OCR 接口默认关闭、上传前必须确认、密钥存本机不进备份；识别只生成草稿（独立 localStorage key），低置信字段黄色标记、配料可勾选、字段可改，点保存才写入菜品库
- 隐私与文档：新增 `docs/PRIVACY.md`；Android 增加 `RECORD_AUDIO` 权限（仅语音指令使用）
- 版本：Android v3.123（versionCode 140）；桌面版 3.123.0。签名证书保持不变，可直接覆盖升级。

## v3.118 — 2026-12-19

### 新增
- 库存批次管理：每条库存即一批，记录数量 / 单位 / 到期日 / 单价（元/单位）/ 来源（手动 / 采购 / 同步）；旧版「6个」「2 份」这类 amount 自动迁移为 qty + unit。
- 出入库流水台账（`pantryLog`，上限 5000 条）：入库、做菜出库、丢弃浪费、撤销冲正、删除调整全部留痕，库存卡片可展开查看近 80 条。
- 做菜闭环：完成做饭自动按「本次份数 ÷ 菜品默认份数」缩放配料并 FIFO 扣减库存；弹窗列出已扣减、缺料（一键加入购物清单）、单位不一致 / 过期跳过 / 未写份量未扣；可填「实际吃了几份」按家庭设置的剩菜天数生成剩菜。
- 采购闭环：购物清单勾选食材即按数量入库（带购物清单里填的价格），取消勾选自动撤回；库存卡片提供临期提醒开关、每日提醒时间、提前天数、剩菜默认保存天数。
- 撤销扣减：做饭历史下方列出最近 6 次带扣减的记录，可一键冲正恢复库存（按 txId 幂等，重复只生效一次）。
- 丢弃浪费：丢弃批次时计入浪费金额（按批次单价），并写入浪费流水反馈到分析页与厨房看板。
- 临期提醒：每日聚合的合成提醒（如「有 2 样食材临期，其中 1 样已过期」），存于提醒列表并走原生调度，无临期食材时自动移除。
- 菜品详情扩展：成本估算（按已记录单价的元/斤、元/个自动换算，缺价可现场补填）、每份营养估算（复用本地营养库）、过敏原自动识别（花生 / 坚果 / 麸质 / 蛋 / 奶 / 大豆 / 鱼 / 甲壳类 / 芝麻 / 贝类），家庭忌口按自动标签命中。
- 库存感知的智能周菜单：已有食材越多、越临期的菜品权重越高（不硬排除），生成信息追加「临期优先 N 道」；新增「把本周缺料加入购物清单」。
- 厨房看板（分析页下方）：库存周转（入库 / 出库笔数）、浪费统计（次数 / 金额 / 最多丢弃）、消耗最多食材排行、已定价菜品做菜成本估算。

### 修复与稳定性
- 修复多设备同步 `trackSyncChanges` 1200ms 节流窗口内的连续保存被直接丢弃、导致最后一次改动不同步的问题，改为补充尾随跟踪。
- `pantryLog`、`leftovers` 纳入局域网同步实体；同步覆盖远端版本前把本机版本另存到 `state.sync.conflicts`（最多 50 条），不再静默丢数据；导出 `window.__menuSync` 供工具与测试使用。
- 完整备份 / 恢复新增 `pantryLog`、`household`；`cookHistory.inventory` 等新字段经过数据清洗后保留，重载不丢。

### 兼容
- 版本：Android v3.118（versionCode 139）；桌面版 3.118.0。签名证书保持不变，可直接覆盖升级。
- 新增测试 `tests/sim-device/kitchen-3118.mjs`（35 项），无网络依赖。

## v3.117 — 2026-12-18

### 新增
- 平板 / 电脑专用侧边栏导航：左栏竖排导航 + 左上常驻标题，内容区右移，宽屏不再与顶栏抢空间。
- 一键切换布局：顶栏 `☰` 按钮在「顶部选项卡 / 侧边栏」间即时切换；设置 → 外观 → 导航布局提供「自动 / 顶部选项卡 / 侧边栏」三档，自动档在 ≥800px 时启用侧栏。
- 侧边栏可收起为 78px 纯图标模式（`«` / `»`），布局与收起状态写入配置，重启后保持。

### 修复
- 平板宽度（640–899px）下导航条被 `max-width:560px` 夹成居中窄条、与内容不对齐的错位问题。
- 卡片网格列宽改为随内容区自适应：手机 2 列、平板 3 列、电脑 5 列，避免宽屏单卡过大留白。
- 竖向侧栏模式下不再弹出「长按顶部选项卡可拖动排序」提示。

### 兼容
- 窄屏（<760px）维持顶部选项卡并隐藏布局按钮。
- 版本：Android v3.117（versionCode 138）；桌面版 3.117.0。签名证书保持不变，可直接覆盖升级。

## v3.116 — 2026-12-18

修复签名不一致导致新版本无法覆盖安装：

- 根因：Linux 侧 `build-linux.sh` 在 `android/tools/keystore/menu.jks` 不存在时会自动 `keytool -genkeypair` 生成一张同 DN、同密码的新密钥；该文件同时被 `.gitignore` 排除。于是在新的构建环境里打出的包换了证书（SHA-256 `CD:43:60…F2:DF`），与历史版本（`12:84:46…C3:84`）不同名不同身份，用户覆盖安装被系统拒绝（`INSTALL_FAILED_UPDATE_INCOMPATIBLE`）。
- 修复：签名密钥统一由 `android/keystore.properties` 声明，`build-linux.sh`、`build.ps1`、Gradle 三处共用；密钥缺失时直接报错并提示从备份恢复，**不再自动生成新密钥**。
- 修复：签名前后都校验证书指纹，实际指纹与 `certSha256` 不一致立即中止构建；三个 APK 产物逐个用 `apksigner verify --print-certs` 自检。
- 修复：`build.ps1` 原先硬编码 `C:\Users\Administrator\Documents\deepseek-harness\...` 的密钥绝对路径，现改为项目内相对路径，可用 `MENU_KEYSTORE` 覆盖。
- 修复：Gradle 构建此前使用 debug 签名（`README-GRADLE.md` 也如此说明），现接入 `signingConfigs.release`，与命令行构建产物同证书；版本号改为从 `AndroidManifest.xml` 读取，不再写死。
- 新增 `scripts/verify-apk-signature.sh`：批量校验 `release/` 下任意 APK 是否与锁定指纹一致，可用于发布前或 CI。
- 新增构建期版本号保护：`versionCode` 低于 `release/` 已发布包时中止构建，避免降级包装不上。
- 版本：Android v3.116（versionCode 137）；桌面版 3.116.0。
- 兼容说明：v3.46 ~ v3.105 可正常覆盖升级到 v3.116。已安装 v3.114 / v3.115（错签版本）的设备需卸载重装一次，之后再无影响。

## v3.115 — 2026-12-18

稳定性修复与崩溃恢复测试：

- 修复 `validateDish()` 丢弃 `defaultServings` 的问题：此前重载、导入或恢复备份后菜品份量默认值丢失，购物清单按份量换算会退回 1 人份；现按 1–20 校验并持久保留。
- 修复日期/时间校验只做正则的问题：宴客计划可写入 `2026-02-30`、`99:99` 等假值；新增 `isRealDateStr()` 回环校验（年/月/日必须匹配），宴客时间改为解析后校验并自动补零，账本日期同样收紧。
- 提醒改为签名式重排：新增 `remindersSignature()` 与 `syncRemindersIfChanged()`，`refreshAll()` 时比对签名，恢复备份/导入/批量修改后自动重新调度，签名未变则不重复调用系统闹钟服务。
- 修复提醒补算性能陷阱：`scheduleReminderData()` 原先用逐日 `while` 补算过期重复提醒，缺失 `at` 时会从 1970 年一路循环（2000 条可卡 50s 以上）；改为常数时间取整补算，非法/缺失时间直接跳过，`none` 等未知重复值按 `once` 处理。
- 测试框架修复：CDP 返回错误响应（页面重载瞬间的 `Execution context was destroyed`）时旧代码把 `undefined` 当成功结果，抛 `TypeError` 让整套测试误报崩溃；现显式识别 `error` 字段、对上下文类错误重试，并在重载后轮询 `readyState` 再继续。
- 新增 `tests/sim-device/torture-3114.mjs`（23 项）：6 类损坏 localStorage 冷启动恢复、`.bak` 回落、配额打满优雅降级与腾空后重存、3000 备忘 20 次连续重载（强制 GC 后堆稳定在 ~6MB）、去抖窗口与 `flushSave` 落盘、300 次改数据+切页+弹窗混合操作、3000 条提醒调度去重与非法时间跳过。
- 全套无头测试 375 项通过（sim 25 / 回归 66 / 压力 161 / v3.114 压测 16 / 浸泡 6 / 崩溃恢复 23 / 迁移 16 / v3.113 26 / v3.114 14 / UI 审计 12 / 稀疏存储 10）。
- 版本：Android v3.115（versionCode 136）；桌面版 3.115.0。

## v3.114 — 2026-12-18

新功能（实现建议清单第 2–11 项，未扩展第 1 项冰箱库存）：

- 厨房模式增强：在已有大字步骤、语音朗读、屏幕常亮、份量换算基础上，做饭模式自动识别当前步骤里的「X 分钟 / X 小时」并预填计时器。
- 系统提醒与小组件：新增 `state.reminders` 与提醒卡片，支持一次/每天/每周；Android 通过 `AlarmManager` + `ReminderReceiver` 后台通知并在开机后恢复，桌面端通过 Electron `Notification` 定时通知；主屏幕小组件改为显示今日早/午/晚餐。
- 智能周菜单：按单餐最长耗时、避开家人过敏原/忌口、整周尽量不重复自动生成 7 天三餐；菜品不足时自动重复并提示可用数量。
- 购物清单升级：支持手动添加食材到本次清单、常买清单保存/一键加入、按清单估算一键填入实际花费并记入账本；`collectIngredients()` 会按菜品 `defaultServings / servings` 换算食材用量。
- 份量换算联动：菜品详情页的份量选择会保存为 `defaultServings`，购物清单与做饭模式默认沿用。
- 家庭共享与多成员口味：家庭档案支持导出/导入 JSON 分享；菜品库新增「全家都能吃」筛选，智能周菜单自动避开家人忌口。
- 宴客 / 备菜时间线：按开饭时间与每道菜耗时倒推备菜、开火、装盘时间，保存宴客计划并可一键载入并行调度。
- 做饭月报与花费账本：新增 `state.expenses` 与月报卡片，统计做饭次数、下厨天数、常做菜、分类花费、采购/丢弃事件，支持打印月报。
- 菜谱导入增强：粘贴菜名/食材/步骤文字自动解析预览并导入；支持 JSON 单菜谱或数组批量导入。
- 导出与打印：新增本周菜单、菜谱库的打印版与 HTML 导出，以及购物清单和月报打印版。
- 数据兼容：`reminders`、`expenses`、`banquets`、`shop.custom`、`shop.recurring` 纳入迁移校验、自动备份、完整备份与恢复。
- 测试：新增 `tests/sim-device/v3114-features.mjs`（14 项）；无头测试全套通过，160 项压力测试保持 160/160。
- 版本：Android v3.114（versionCode 135）；桌面版 3.114.0。


## v3.113 — 2026-12-18

手机端交互修复 + 重新加入烹饪日记与菜品成果展示墙：

- 修复手机端「待办总览」点击跳转错误和「调控台」点击无响应：`#memoTodoCard`、`#schedCard`、`#leftoverCard` 改为内联二级面板（`.subpanel-on` + `.subpanel-card`），不再被 `openToolPanel()` 搬运到底部弹层；切换顶部主选项卡时自动复位所有视图的二级面板与 `.on` 状态；`openScheduler()` 在无调度任务时也始终打开「厨房调度台」弹窗，提供空态说明、关闭和「去选择菜品」引导。
- 重新加入烹饪日记：`state.diary` 与 `#v-diary`，支持日期、标题、关联菜品、自定义菜名、耗时、0–5 星评分、心得、最多 9 张成品照片；支持搜索、`全部 / 有照片 / 4 星以上` 筛选、编辑、确认删除（无回收站）；并行调度完成时按 `sourceSessionId + dishId` 去重自动生成日记草稿。
- 重新加入菜品成果展示墙：`state.wallImages` 与 `#v-wall`，可一次上传多张成品图（压缩后写入应用图片目录，Android `saveWallPhoto` / 桌面 `save-wall-photo` 原生桥），支持编辑菜名/日期/心得、删除、预览、搜索和 `全部 / 我上传的 / 日记成品 / 菜品图片` 筛选；支持「选择保存文件夹」自定义目录，上传时自动另存一份，并支持「全部保存到文件夹」。
- 数据库与同步：完整备份、数据迁移、WebDAV 同步实体与合并恢复、数据安全统计均已纳入 `diary` 与 `wallImages`；旧版字符串形式 `wallImages` 自动迁移为对象；照片桥接在 Android `MainActivity` 与桌面 `main.js` / `preload.js` 同步实现。
- 布局：10 个顶部导航项手机/平板维持 5 列 × 2 行；固定/收起辅助按钮移到顶栏成为小图标（窄屏可用、桌面隐藏）；桌面端 `>=900px` 单行 10 项。
- 测试：新增 `tests/sim-device/v3113-features.mjs`（26 项，日记增删改查/照片桥/搜索筛选/成果墙上传/自定义文件夹/编辑/删除/保存全部/备份/手机面板跳转/空调度台）；更新 `sim-test`、`bugfix-regression`、`ui-audit`、`desktop-smoke` 与迁移版本断言；160 项压力测试与 10 项稀疏文件存储测试保持全绿。
- 版本：Android v3.113（versionCode 134）；桌面版 3.113.0。

## v3.112 — 2026-12-18

稳定性 / 大数据 / 存储压力测试与优化：

- 修复持久化截断 BUG：`migrateAndValidate()` 原先把 `memos` 截断为 `slice(0, 200)`，导入/重载 16000 条备忘后仅剩 200 条；现提升上限至 50000 条，16000 条备忘重载与全量备份校验通过。
- 备忘录分页渲染：`renderMemos()` 每次仅渲染 60 张 `.memo-card`，新增「共 N 条 / 已显示 M 条」摘要与“加载更多（剩余 N 条）”按钮，每次追加 60 条；搜索/筛选变化自动重置分页；16000 条备忘下列表、搜索、打开编辑、固定置顶保持流畅。
- 保存稳定性与诊断：`saveNow()` 记录最近保存字节数与耗时（`saveLastBytes/saveLastDurationMs`）；localStorage 配额不足触发应急精简（`cookHistory ≤ 300`、`dietEvents ≤ 500`）重试成功时同步累加写入计数并更新诊断面板与导出诊断信息。
- 存储预算工具：新增 `summaryStorageLibrary()`（媒体/文档/其他分类计数与字节、超大文件、单文件 2GiB / 总量 3.8GiB / 6000 文件迁移上限预判）与 `storageBudgetCheck()`（返回 sufficient / deficit / freePercent / “空间不足，还差 X”）。
- 压力测试扩至 160 项（`tests/sim-device/stress-test.mjs`）：16000 备忘、6000 次连续保存+序列化（每 100 次写入、每 1000 次解析校验）、6000 轮确认弹窗遮罩/Esc/取消/确定压力、60GB 视频（120×512MiB）+ 20GB 文档（256×80MiB）容量统计/上限/配额耗尽/应急精简恢复、桌面与 390px 移动端无溢出验证；全部 160/160 通过，运行时异常 0。
- 新增 `tests/storage-sparse-test.mjs`（10 项，已接入 `run-headless-tests.mjs`）：真实创建 60GiB 视频与 20GiB 文档稀疏文件（Windows `fsutil sparse`；Linux/macOS `ftruncate`），校验逻辑大小、首尾零读取、物理占用 < 1GiB、扫描可见与清理。
- 版本：Android v3.112（versionCode 133）；桌面版 3.112.0
- 验证结果：无头测试全部通过（160/160 压测 + 10/10 稀疏文件 + 原有功能/回归/迁移/UI 套件）；桌面原生迁移测试 25/25；打包后的 Windows EXE 冒烟测试 14/14。

## v3.111 — 2026-12-18

BUG 修复 + 排版美化 + 暴力测试 + 测试/CI 流程优化：

- 修复严重交互 BUG：`confirmDanger` 确认弹窗点遮罩/Esc 关闭时 Promise 永不 resolve，导致迁移导入等异步流程永久卡在 busy 状态、按钮无法再点击；现在点遮罩、按 Esc、取消均返回 `false`，并自动取消暂存与释放按钮；弹窗打开时锁定背景滚动。
- 弹窗交互增强：Esc 可依次关闭普通弹窗、设置面板、书库浮层；确认弹窗按钮仍分别返回 `false/true`。
- 移动端/平板排版：底部 10 个导航项改为均衡的 **5 列 × 2 行** 网格（原 6 列第二行留空），窄屏不截断标签；随机三餐/周计划的参数输入由零散换行改为移动端 2×2、桌面端 4 列对齐网格。
- 视觉与无障碍：语言选择首次提示改为中性灰色说明（不再误用红色报错样式）；为添加菜品、加减餐品数、上一首/下一首等图标按钮补充 `aria-label`/`title`。
- 测试流程升级：新增跨平台无头测试运行器 `tests/run-headless-tests.mjs`（自动查找 Edge/Chrome/Chromium、Python，自动分配端口并依次运行 5 个套件），`run-sim-tests.ps1` 改为委托它执行；`desktop-migration-native-test.mjs` 支持 Windows/Linux/macOS 自动选择 Python 命令。
- 新增 `tests/sim-device/ui-audit.mjs`（12 项）：多视口（320/360/390/768/899/900/1280）全视图无横向溢出、移动端 5×2 导航对称不截断、桌面单行导航、点击区域高度、按钮可访问名称、确认弹窗遮罩/Esc 回归、随机计划参数网格对齐。
- 扩展 `stress-test.mjs`（16 项）：400 道菜/160 条备忘/60 次连续保存+序列化、搜索命中/无结果/清空、60 轮确认弹窗点遮罩压力测试，全部通过。
- 扩展 `migration-test.mjs`（16 项）：导入确认弹窗点遮罩后必须取消暂存、释放 busy 状态且不提交导入。
- CI 流程：GitHub Actions 新增桌面原生迁移测试任务与无头浏览器完整测试任务；`scripts/ci_check.py` 增加测试脚本语法、工作流配置与 UI 防回归静态检查。
- 版本：Android v3.111（versionCode 132）；桌面版 3.111.0
- 验证结果：CI 检查通过；无头套件全部通过（模拟设备完整功能 + 历史 BUG 回归 + 压力测试 16/16 + 迁移专项 16/16 + UI 审计 12/12）；桌面原生迁移测试 25/25；打包后的 Windows EXE 冒烟测试 14/14 通过。

## v3.110 — 2026-12-18

新增手机/电脑通用的数据迁移打包功能：

- 数据设置页新增「数据迁移」卡片：
  - 「打包全部数据（.zip）」：把完整业务数据（菜品、菜单、三餐/周计划、库存、购物、备忘、书库、音乐、身体记录、饮食事件、做饭历史、设置等）写入 `backup.json`，并把应用媒体目录全部文件（图片/视频/音频/文档/PDF书页/字体/历史迁移文件夹等）、默认备忘录目录全部文件、以及全部已选择的自定义文件夹（备份、导出、视频、图片、备忘、下载、书库、音乐、字体、身体、恢复目录）内容一起打包为标准 ZIP。
  - 「导入迁移包」：选择手机或电脑导出的迁移 ZIP，先校验格式/清单/路径安全/文件大小与 SHA-256，再由用户确认覆盖，恢复文件后再恢复全部业务数据并自动保存导入前快照。
- 统一迁移包格式 `MENU_MIGRATION_ARCHIVE`（formatVersion 1）：
  - `backup.json`：完整备份 JSON（迁移模式下不再把媒体 Base64 塞进 JSON，避免重复膨胀）；
  - `files/media/...`、`files/memos/...`、`files/folders/<类型>/...`：实际文件内容；
  - `manifest.json`：版本/平台/导出时间、各类文件数量与字节数、每个文件的路径/大小/SHA-256、自定义文件夹清单、跳过明细。
  - 自动跳过已有迁移包/临时文件避免递归打包；单文件上限 2GB、总原始大小约 3.8GB、最多 6000 个文件（超限会在 manifest 与界面提示）。
- Android 原生（`MainActivity.java`）：新增 `exportMigrationArchive / pickMigrationArchive / commitMigrationArchive / cancelMigrationArchive` 桥接；导出优先写入已选「备份」文件夹（SAF），失败或无则写入下载目录 `MenuMigration`；导入用 `ZipInputStream` 安全解压到缓存、校验后写回媒体/默认备忘/自定义文件夹（缺失则回退到 App 数据目录）；`.zip` MIME 识别。
- Windows 桌面版（`desktop/main.js` + `preload.js`）：新增对应的 4 个桥接与纯 Node 标准 ZIP 读写器（流式 deflate + CRC32 + SHA-256）；导出用系统保存对话框（先写 `.part` 再原子替换），导入选择 ZIP 后安全解压到用户临时目录并校验（含 CRC 与 SHA-256），支持同名自定义文件夹优先写入与回退；修复了 ZIP 中央目录缺少文件名、`writeZipFileEntry` 未返回结果、`archiveName` 写成 `.part`、提交后未回调 JS 等问题。
- 跨平台验证：Android/Windows 共用标准 ZIP；Java `ZipOutputStream`（模拟 Android 导出）生成的包可被桌面版导入，桌面版导出的包可被 Java `ZipInputStream`（Android 导入 API）完整读取（含中文文件名/嵌套目录/数据描述符）。
- 测试：新增 `tests/sim-device/migration-test.mjs`（前端迁移 UI、fflate ZIP 往返、取消/非法包/篡改校验和、导入后重启恢复）与 `tests/desktop-migration-native-test.mjs`（桌面原生导出/导入/自定义文件夹/回退/安全校验/Java+Python 交叉验证）；同步升级桌面 EXE 冒烟与 CI 检查。
- 版本：Android v3.110（versionCode 131）；桌面版 3.110.0
- 验证结果：CI 检查通过；模拟设备完整流程通过（迁移专项 15/15，压力测试 14/14）；桌面原生迁移测试 25/25（含 Java/Python 跨平台 ZIP 交叉校验）；打包后的 EXE 冒烟测试 14/14 通过（桌面宽屏排版、设置页迁移卡片、迁移桥接方法齐全）。

## v3.109 — 2026-12-18

功能精简 + 页面美化 + Windows 桌面排版适配：

- 移除「回收站」：删除工具页回收站卡片、`state.trash`、`mmTrashPut/renderTrash`、回收站恢复/清空、备份与同步字段及诊断统计；删除菜品/备忘改为确认后永久删除并立即清理图片、视频、备忘文件
- 移除「菜谱版本历史」：删除工具页版本历史卡片、`state.dishVersions`、`mmSaveDishVersion/renderVersions` 及菜品保存时的版本快照；旧数据/旧备份中的回收站与版本历史字段加载时自动忽略
- 页面美化：优化按钮、输入聚焦、卡片悬停、筛选区与详情弹窗视觉；统一圆角、阴影与间距
- Windows 桌面排版：宽屏容器（1260px）、单行吸顶导航、工具卡片双列网格、三餐三列、备忘双列、居中宽屏设置弹窗、外观/数据双栏设置面板、API/关于双列布局、弹窗加宽与图片墙多列
- 稳定性与测试：新增模拟设备移动端/桌面端暴力压力测试（大数据集、快速切换导航/设置/工具、旧数据迁移、永久删除与备份往返、无横向溢出检查）
- 版本：Android v3.109（versionCode 130）；桌面版 3.109.0

## v3.108 — 2026-12-18

功能精简 + Windows 桌面版：

- 移除「烹饪展示照片墙」：删除工具页展示墙卡片、图片上传/分类/保存全部逻辑、`state.wallImages` 字段、原生 `saveWallPhoto/onNativeWallPhoto`、同步与备份字段；旧数据与旧备份中残留字段自动忽略
- 移除「烹饪日记」：删除日记页、日记入口、日记卡片、`createDiaryDraft/normalizeAllDiaries` 等前端脚本、`state.diary` 字段、回收站日记恢复与备份/同步/合并字段、原生 `saveDiaryPhoto/onNativeDiaryPhoto`；并行烹饪完成后改为直接写入做饭历史并累计菜品做饭次数
- 保留外观页「图片墙」并简化为仅聚合「菜品图片 + 背景图」，可预览与保存图片
- 数据与统计：旧回收站中的日记条目在加载/恢复时自动过滤；统计页改为显示菜品平均评分（不再显示日记均分）；存储不足时只裁剪做饭历史与饮食事件
- 修复与精简：删除已无调用的 `compressImage` 等死代码；`menu-modules.js`、`MainActivity.java` 同步清理
- 新增 Windows 桌面版：`desktop/` 使用 Electron + electron-builder 封装为便携 EXE，共享同一套 `android/app/assets` 界面与数据模型，通过本地回环 HTTP 服务与 `preload` 注入的 `AndroidBridge` 桌面实现兼容图片/视频/备份/备忘录/WebDAV/硬件信息/多语言/检查更新等能力；支持文件选择器、系统浏览器外链、F12 开发者工具
- 桌面端适配：硬件信息与构建信息识别 Windows 桌面版；检查更新改为打开新版 EXE 下载页；图片/视频保存提示按平台显示「电脑/手机」
- 测试与 CI：回归测试改为验证展示墙/日记已彻底移除、菜品图片与图片墙保留；CI 增加桌面版脚本语法与版本一致性检查
- 版本：Android v3.108（versionCode 129）；桌面版 3.108.0

## v3.107 — 2026-12-18

功能精简：移除「菜谱探索」与「两级标签」两套工具：

- 移除菜品页的「菜谱探索」入口、二级面板与卡片（相似菜品、关系图、手动关系/替代食材、按食材找菜品、同义词与多食材检索）
- 移除菜品页的「标签工具」入口、二级面板与卡片（两级标签组管理、标签增删、菜品按组勾选标签）
- 清理对应的前端脚本（`menu-modules.js` 中 recipe graph/tag manager 逻辑、绑定与导出钩子）、仅这两项使用的 `.tag-cell/.tag-x` 样式、同步实体与云端合并键
- 数据结构精简：`state.graphEdges`、`state.tagGroups` 字段及本地/完整备份读写字段一并移除；旧数据/旧备份里残留字段加载时自动忽略；菜品自身的普通标签（`dish.tags`，逗号分隔文本）和日记标签保持不变
- 回归测试同步清理并按「功能已移除 + 基础标签保留」重写断言

## v3.106 — 2026-12-18

五大功能修复（菜谱探索 / 两级标签 / 烹饪展示墙 / 网盘完整备份 / 并行烹饪调度）：

- 菜谱探索：重写按食材找菜品（同义词规范化：番茄≈西红柿、土豆≈马铃薯/洋芋、香菜≈芫荽；空格/逗号分隔多食材需全部命中；回车即搜；空查询与无命中给提示）；手动关联存入 `toId` 自动建立双向关系并可查看/删除；`#graphDish` 换菜即刷新且保留选中；相似度按规范化食材名计算
- 两级标签：已选标签 `.mini.on` 高亮（此前 CSS 缺失导致看不出是否选中）；切换菜品保留选择；`组/标签` 与旧版裸标签互通；新增删除单个标签/删除整组（二次确认并从所有菜品清理）；新增标签校验 `组/标签` 格式与重名
- 烹饪展示墙：筛选按钮改为顶层一次性绑定（空墙时也能点）；上传后自动切到"我上传的"；「全部保存」防连点并显示进度，文件名加序号防重名；选目录后同步刷新展示墙目录提示；空态区分"当前分类无图"与"还没有图片"
- 网盘/完整备份：
  - 修复原生视频（`/media/v_xxx.mp4`）不被 `backupPhotoName` 识别导致被跳过的问题，备份真正包含视频
  - 单文件上限 12MB→32MB（让 20MB 级短视频可入包），总预算仍为 80MB；备份结果在网盘页提示媒体数量、视频数量与跳过原因
  - 恢复时视频写回 `videos/` 并自动把节目里的 `/media/v_xxx.mp4` 改为 `/media/videos/v_xxx.mp4`；所有本机媒体 URL 统一改写到当前 origin，修复端口回退后全部媒体 404
  - PDF 图片书纳入完整备份（每本最多 500 页，`pdfbooks/<id>/page_XXXX.jpg`），恢复时写回对应目录；不再丢弃 `pdf-images` 书籍；书籍正文不再截断 5M 字符
  - 备份补全 `diet`（过敏/忌口）、书库正文不含 pdf 图片书、回收站内的照片与视频也纳入媒体收集
  - WebDAV 合并模式同步恢复媒体文件、书籍/音乐正文及 wallImages/cookHistory 等列表，并归一化媒体 URL
  - Java：`restoreMediaFile` 支持 `pdfbooks/<id>` 子目录；`deleteVideo` 兼容 `videos/` 前缀；另存文件按扩展名写正确 MIME
- 并行烹饪调度：暂停/继续时进度不再归零；时间轴按开始偏移排序并高亮进行中任务；完成态显示"完成"且按钮为"已完成"禁用；按钮文字随状态同步（开始/暂停/继续/已完成）；有未完成调度时拦截覆盖并提示；选菜提示"至少 2 道/可点生成调度"，自动清理已删除菜品的残留选择
- 样式：补齐 `.mini.on` / `.mini.danger` / `.mini:disabled` / `.tag-pick` / `.tag-cell` 等缺失样式
- 回归测试追加 v3.106 断言

## v3.105 — 2026-12-18

稳定性与精简（在 v3.104 基础上继续加固，源码包交付）：

- 更新/外部请求：新增 `openChecked` 手动跟随 HTTPS 重定向（最多 5 跳），每一跳都复验协议与主机白名单，堵住 302 跳出白名单的缺口
- GitHub 下载白名单补全 `release-assets.githubusercontent.com`（新版 Release 资源 302 目标域名），避免合法下载被拦截
- 营养查询：结果本地缓存 7 天（最多 40 条）；JS 超时 13s→25s，与原生连接 9s + 读取 12s 对齐；仅填 `energy_100g`(kJ) 或 `salt_100g` 的商品自动换算热量与钠
- 菜品营养估算：食材名匹配改为「精确同名 > 词尾/词头包含 > 普通包含」评分，修复「油」误配到「橄榄油」、「花生油」误配到「花生」等歧义
- 自动上传：勾选后未填写 WebDAV 密码时在设备同步区给出明确提示，不再静默跳过
- 图片墙：超过 60 张时标注「预览区显示前 60 张，保存全部会保存全部 N 张」，与保存范围一致
- 版本与缓存：`api-center.js` 缓存版本号之前停留在 3.102、`menu-modules.js` 停留在 3.99，现由 build.ps1 统一同步为版本号；文档/发布说明中的旧版 APK 链接更新为 GitHub Releases
- 精简：移除 release 目录下 v3.85 三个旧 APK（约 31MB）和测试产物截图/报告（约 1MB），新增 `.gitignore` 规则；源码包不含 `.git` 与 APK/音乐包等二进制附件
- 新增 GitHub Actions CI（`.github/workflows/ci.yml`）：JS 语法、Java 源码解析、版本一致性校验
- 回归测试追加 v3.105 断言（重定向白名单、营养换算/匹配、缓存命中、自动上传提示、图片墙计数）

## v3.104 — 2026-12-18

合并并验证 14 项修复（基于 v3.102 修复清单，适配 v3.103）：

- 营养估算：份量解析支持 个/只/瓣/杯/把/勺/滴 与常见单件重量；适量/几滴/单位不明单列「份量未计入」；每份结果先除份数再取 1 位小数
- 营养库：手动录入 clamp；缺 per100 自动补零不崩；营养库纳入立即备份/完整备份/恢复清洗
- API 管理中心：WebDAV 手动上传/下载、局域网主机/连接、P2P 磁力/种子入口全部受开关控制；更新「已是最新」记录成功
- 更新：auto 模式沿用实际成功线路下载；fetchUpdateJson 2MB 上限；下载流/连接清理、失败删除半截 APK；授权返回自动继续安装
- LocalServer：固定端口重试 5×200ms，失败回退 file:// 时明确提示；路径 + 号不再被解码为空格
- 外部查询：同 URL 并发请求改为回调队列，超时只移除自己

## v3.103 — 2026-12-18

- 修复二级面板入口：`openToolPanel` 正式导出，子导航内联入口不再依赖未导出函数；即使其他模块渲染异常，菜谱探索/标签工具/剩菜/调度/待办面板仍可打开
- 菜谱探索：修复入口无响应；保留关联查询、食材搜索、手动关系添加/删除、查看菜品
- 两级标签：修复入口与面板按钮；支持建组、加标签、给菜品切换标签
- 图片墙统一归属：日记成品、菜品图片、我上传的图片、背景图统一收集；工具页「我上传的」筛选不再为空；设置→外观图片墙同步显示全部；成功/失败数量提示
- 图片墙上传：原生保存超时不再回退 Base64，串行保存并提示重试；保存全部包含上传图片
- 日记：工具页日记卡片新增「＋ 写日记」「查看全部」；条目跳转新版详情页；编辑/分享/删除可用
- 初始化顺序加固：先绑定二级面板，再渲染模块；错误记录日志而不阻断入口
- 回归测试扩展到 30 项

## v3.102 — 2026-12-18

- 新增设置 → API 管理中心：8 类服务真实状态、启停开关、成功/失败统计、调用日志；未接入服务如实标注
- GitHub 更新强制 SHA-256 校验（优先 asset.digest，回退 SHA256SUMS），下载时验证；安装前校验 APK 签名、包名和版本号，失败拒绝安装
- 新增 Open Food Facts 食材营养查询、条码查询、本地营养库、手动录入、菜品营养估算（标记估算，附来源）
- 新增受限外部请求白名单与超时/失败降级；营养失败不影响菜品管理
- 检查 WebDAV 自动上传：默认关闭，仅用户勾选后每 5 分钟执行；API 管理中心可停用 WebDAV/更新/营养
- 文档：docs/API_AUDIT.md（92 个 AndroidBridge 方法清单、外部域名、凭证安全、已实现/待验证/计划中）
- 回归测试扩展：API 管理中心、营养查询/保存/估算、自动上传默认关闭、更新校验静态检查

## v3.101 — 2026-12-18

- 完整备份升级到格式 v5：新增媒体文件清单、稳定 fileId、SHA-256、原始分类路径与媒体摘要
- 跨设备恢复：选择公共恢复目录（SAF），媒体按 图片/视频/音频/文档 分类复制；应用内关联同时重建
- 恢复时可选择是否复制到公共目录；恢复失败统计与提示，恢复前自动快照
- 备份历史记录最近 10 次完整备份摘要（时间/大小/媒体数/跳过数）
- 新增网盘管理卡片，如实标注百度网盘未接入及接入条件；系统分享/文件选择器方案与官方 API 明确区分
- 视频/图片本地媒体纳入打包；书库/音乐继续随完整备份恢复
- 文档：docs/BACKUP_ARCHITECTURE.md（审计、清单格式、原生接口、已知限制）
- 回归测试扩展到 18 项

## v3.100 — 2026-12-18

- 按 Bug 检测报告修复 BUG-001 ~ BUG-009
- 日记草稿恢复不再触发 const 重新赋值异常
- 自动日记与新版日记统一字段并保留旧字段兼容
- 并行调度校验有效步骤，禁止零秒任务
- WebDAV 上传增加 JS 互斥锁，自动/手动上传不并发
- 日记默认日期改用本地日期
- 游戏火力滑块增加 pointer capture / cancel / lostpointercapture
- 原生照片保存超时不再回退 Base64，提示重试
- 完整备份打包本地照片原图，恢复时写回应用图片目录；自动快照仍不含原图
- 新增 Bug 回归测试 tests/sim-device/bugfix-regression.mjs

## v3.71 — 2026-12-02

- 烧土豆脚本内联，彻底避免 js 加载失败
- 关闭键兜底

## v3.70 — 2026-12-02

- 设置→关于新增手动检查更新：GitHub/国内镜像、下载并安装
- 修复烧土豆脚本加载失败，增加错误日志、重试和绝对路径
- 修复更新初始化 TDZ 导致主脚本中断

## v3.68 — 2026-12-02

- 修复烧土豆打不开/无进度条：入口兜底、动态补载、脚本缓存版本号

## v3.67 — 2026-12-02

- 烧土豆打开进度条
- 主菜单预热、去除 Canvas emoji，提高打开速度

## v3.66 — 2026-12-02

- 歌曲音量回退为软件内独立控制
- 多线程下载新增前台服务，支持后台下载
- P2P 前台服务说明更新

## v3.65 — 2026-12-02

- 菜单栏新增神秘土豆入口
- 返回键：二级标签一键回大标签，清除备忘标签筛选

## v3.64 — 2026-12-02

- 音量同步系统媒体音量：滑杆调系统，音量键/外部变化回显

## v3.63 — 2026-12-02

- 修复烧土豆触发：pointerdown + click 去重，连续点底部菜单 5 次
- 工具页新增烧土豆直接入口

## v3.62 — 2026-12-02

- 系统返回键按层级返回：弹窗→做饭→书库→设置→工具子页→上一主页面→首页→退出

## v3.61 — 2026-12-02

- 修复回收站恢复/彻底删除链路
- 修复诊断包错误历史读取
- 再次自检与构建复核

## v3.60 — 2026-12-02

- 回收站、剩菜/备餐、菜谱版本历史
- 导出菜谱 CSV/购物清单/诊断包
- 做饭语音朗读、搜索别名
- 桌面快捷方式与小组件

## v3.59 — 2026-12-02

- 存储配额不足时自动精简旧照片/历史并重试
- 网络/取消请求不再触发崩溃兜底
- 局域网并发连接上限，降低异常请求风险
- 新增 selfcheck.ps1 发布自检脚本

## v3.58 — 2026-12-02

- 日记照片改为原生文件，旧 data URL 自动迁移
- LAN 推送增量 + 冲突条数
- 列表 content-visibility 屏外跳过渲染

## v3.57 — 2026-12-02

- 表单行内错误、菜品草稿自动恢复
- 列表滚动自动加载、教程图片懒加载
- 移动端 44px 触控高度
- 静态资源 1 小时缓存，入口 HTML no-cache

## v3.56 — 2026-12-02

- 烧土豆小游戏完整版：控温、连击、冷风、土豆大小、皮肤商店、本地存档
- 移除可选思源宋体，arm64/armv7 安装包低于 10MB
- 修复做饭计时漂移、LAN 游标/超时、syncAt 校验丢失
- 做饭/调度原生常亮，教程图片懒加载

## v3.55 — 2026-12-02

- 修复做饭计时漂移、服务完成后常驻、LAN 游标/超时
- 修复 syncAt 经校验丢失导致增量退化
- 做饭/调度原生常亮，退出释放
- 教程图片懒加载、同步跟踪节流

## v3.54 — 2026-12-02

- 局域网直连同步：IP + 端口 + 随机配对码
- 增量同步 + 墓碑删除：syncAt、tombstones、since 过滤
- Memo 4.0：标签、标签筛选、跨备忘录待办总览

## v3.53 — 2026-12-02

- 两级标签：组/标签管理、菜品标签按组添加/移除、详情分组显示
- Memo 4.0：采购清单/周菜单/待办/做饭复盘模板
- 设备同步：打开 App 时每 5 分钟自动上传快照

## v3.52 — 2026-12-02

- 烹饪展示照片墙：日记成品 + 菜品图片、筛选、预览、保存
- 连点主页菜单标签 5 次触发烧土豆小游戏
- 并行调度新增原生前台计时服务，进程被杀后继续通知
- 饮食统计新增采购/丢弃事件和金额
- 菜谱探索新增关系图、手动关系、替代食材

## v3.51 — 2026-12-02

- 烹饪日记：自动草稿、评分、照片、心得、历史对比
- 2–8 道菜并行调度：双灶时间轴、暂停/恢复、完成后生成日记
- 菜谱探索：相似菜品、按食材找菜
- 家庭饮食统计：次数/菜品/评分/临期、趋势图、CSV 导出
- 手动设备同步：设备 ID、WebDAV 快照上传与合并下载
- DATA_VERSION 3，完整备份包含日记

## v3.50 — 2026-12-02

- 视频播放器等待 Surface 就绪再起播
- 首帧渲染回调隐藏缓冲圈
- 全屏/旋转 Surface 重建重新绑定

## v3.49 — 2026-12-02

- 新增体重 / BMI：身高、体重、趋势图、统计、家庭成员
- 体重数据独立导出/导入、自定义保存文件夹、自动备份
- 新增厨房计量换算器（水/面粉/糖/油/盐/大米/牛奶）
- LocalServer 改为 6 线程池，视频 Range/并发不再串行
- P2PService 适配 API34 serviceType，通知 onlyAlertOnce
- 视频 base64 流式解码，上限 80MB，缓存按时间/容量清理
- 新增可选 Gradle 工程 + jniLibs 自动提取
- 属性测试扩到 472 项，覆盖 BMI/体重/单位换算
- APK arm64 10.19MB

## v3.48 — 2026-12-02

- 首次安装新增语言选择弹窗
- 自动读取系统语言并标记推荐，可跟随系统
- 语言选择保存到原生 SharedPreferences，后续启动不再弹窗
- Android 13+ 同步 LocaleManager 应用语言
- 设置 → 通用支持「跟随系统」选项
- 守则弹窗显示本版本更新摘要
- 设置新增「关于」标签：用户守则、完整更新日志、属性测试
- 新增 463 项历史 BUG 不变量属性测试，2.9ms 本地运行
- 新增 docs/INVARIANTS.md 与 scripts/verify-release.ps1
- APK arm64 10.18MB

## v3.47 — 2026-12-02

- 设置 → 数据新增「构建信息」
- 显示版本、版本号、包名
- 显示编译 SDK API 35、targetSdk 34、minSdk 24
- 显示 Build-Tools 34.0.0、aapt2 2.19-10229193、JDK 17.0.2
- 明确标注 Android Studio / Gradle 未使用
- 显示命令行构建链和支持架构
- APK arm64 10.18MB，无新增依赖

## v3.46 — 2026-12-01

- 高度仪同时请求 GPS + 网络、最近定位、A-GPS 辅助
- API 30+ 单次 getCurrentLocation，旧版 requestSingleUpdate
- 定位更新间隔 1000ms → 0ms
- GNSS 卫星数实时统计
- 新增预计等待时间 3–8 / 8–20 / 15–40 / 15–60 秒和进度条
- 新增气压计 TYPE_PRESSURE，GPS 校准 + EMA 融合
- 新增高度曲线、爬升/下降统计、经纬度、速度
- 新增 GPX 轨迹导出（本地生成）
- 新增重置记录
- 无气压计时自动只用 GPS
- 测试：搜索/锁定/气压融合/坐标速度/GPX/重置
- APK arm64 10.18MB

## v3.45 — 2026-12-01

- 新增操作前自动快照（最多 3 份）+ 设置页回滚
- 新增数据健康检查：正文缺失、孤立正文、配额、错误历史
- 启动后静默自检，一键修复孤立正文
- 原生 onTrimMemory/onLowMemory 联动：立刻保存、切流畅优先
- PDF 单页失败生成占位图，不再整本中止
- 导入预检 ZIP 文件头、存储配额，小书籍写后校验
- 主线程长任务 >1.5 秒自动低性能
- 测试：快照回滚、健康检查、坏 DOCX 预检、PDF failed、损坏存储恢复
- 无新增依赖，APK arm64 10.17MB

## v3.44 — 2026-12-01

- 修复 PDF 图片书进入完整备份/书库包导致恢复后坏书
- 完整备份过滤 PDF 图片书，书库包导出/导入同样过滤
- 恢复旧备份时过滤 PDF 图片书元数据
- 稳定性压测：8 页面 240 次切换、设置 20 轮、120 条备忘 19ms
- 损坏 localStorage 重载自动恢复
- 计时器、扣子项、PDF 回调、书籍删除、3MB 阅读器
- 控制台零错误，PERF.errors=0
- 无新增依赖，APK 保持 10.17MB

## v3.43 — 2026-12-01

- 移除书籍时同步删除 SAF/下载目录中的 `.txt` 副本
- 新增原生 `deleteBookFile`，按保存文件名删除
- 新增 `saveName` 和 `book_files` 记录，兼容旧书籍路径
- PDF 移除继续删除页面图片
- 备忘录新增搜索、置顶
- 卡片预览限制 800 字，长列表更流畅
- 删除确认文案明确会删除文件夹文本
- 测试：搜索/置顶/书籍删除回调
- APK arm64 10.17MB，无新增依赖

## v3.42 — 2026-12-01

- 书籍上传格式自查：DOCX / EPUB / ODT / RTF / TXT
- TXT 自动识别 UTF-8 / UTF-16 BOM / GBK / Big5
- DOCX / EPUB / ODT 按 XML 声明和 BOM 解码
- EPUB GBK 章节正常
- RTF 按 `\ansicpg` 解码 GBK 中文
- ODT `text:s text:c` 多空格正确
- EPUB 去掉 O(n²) 长度计算
- ZIP 增加 1.5GB 解压上限，损坏包提示明确
- 实测 4 种格式上传书库 +4、菜品不变；5MB 级 DOCX 约 976ms
- APK arm64 保持 10.16MB

## v3.41 — 2026-12-01

- 参考 Legado 本地书实现，PDF 改为 Android 原生 PdfRenderer 图片阅读
- 新增「添加 PDF（图片阅读，推荐）」按钮
- PDF 逐页渲染 JPEG，支持进度/取消/删除清理/上次页码
- 彻底解决 PDF 中文乱码和 PDF.js 加载失败
- 移除 PDF.js 主库、worker 和动态加载代码
- fflate 直接内联进 HTML，彻底解决 ZIP 解压库不可用
- DOCX / EPUB / ODT 解析稳定
- APK 10.56MB → 10.16MB
- PDF 上限 500MB，最多 1000 页

## v3.40 — 2026-12-01

- 修复“ZIP 解压库不可用”
- ZIP 库改为按需加载，直连失败用原生 getAssetBase64 + Blob URL 回退
- DOCX / EPUB / ODT 解析前确保 ZIP 库就绪
- PDF.js 2.16 直连/原生 Blob 回退保留
- 新增独立错误历史：最多 50 条，不受普通日志轮转影响
- 数据页显示「错误历史：N / 50」，清空日志同时清空历史
- 书籍上限 300MB → 500MB，200MB 以上二次确认
- 测试：DOCX/EPUB/ODT 直连与原生回退、PDF 直连/回退、错误历史 60→50、501MB 拒绝
- 控制台零错误；APK 编译/签名通过

## v3.39 — 2026-12-01

- 修复 PDF 解析库加载失败
- PDF.js 3.11 → 2.16 legacy，兼容更多 Android WebView
- 直连加载失败时通过原生 `getAssetBase64` 读取 APK 内 PDF.js
- 主库和 worker 使用 Blob URL，绕过本地服务路径/MIME 问题
- 错误信息带具体失败原因
- 书籍文件上限 300MB → 500MB
- 超过 200MB 导入前二次确认
- 解析正文超过 500MB 拒绝
- 测试：PDF.js 直连解析、原生回退解析、501MB 拒绝、字体/页面/书库
- 控制台零错误；APK 编译/签名通过

## v3.38 — 2026-12-01

- 稳定性压测：8 页面 ×20 轮、设置 25 轮、书库 10 轮、40 道菜增删
- 阅读器 3MB 正文 5770 页切片，DOM 仅渲染当前页
- 切回前台只重绘当前页面，减少无效渲染
- 阅读器 resize 改为 150ms 防抖
- 关闭设置停止字体轮询，减少后台定时器
- 移除 8 个未使用函数/变量和废弃的旧菜谱包导入
- HTML 从约 448KB 降到约 407KB
- 控制台零错误；APK 编译/签名通过
- 原有功能保持不变

## v3.37 — 2026-12-01

- 书籍单文件上限 20MB → 300MB
- 超过 100MB 导入前二次确认
- 解析后正文超过 300MB 拒绝
- 保存前检查存储配额
- 超过 100MB 跳过额外 extracted.txt，避免双倍占用
- 大正文（>2MB 字符）改为分页切片读取，不生成全部页面
- 大正文强制翻页模式，禁止滚动一次渲染整本书
- 阅读器只渲染当前页
- 测试：3.5MB 导入、3MB 正文 6899 页切片、301MB 拒绝、滚动阻止
- 控制台零错误；APK 编译/签名通过

## v3.36 — 2026-12-01

- 三款内置字体重新子集化：GB2312 一级常用字 3755 + 界面文案
- 字体体积从约 6.2MB 降到约 3.4MB
- arm64 主包从 13.40MB 降到 10.57MB，减少约 2.83MB（21%）
- 字体选择、自定义字体文件夹、书库、图片墙、PDF 等功能全部保留
- 生僻字自动回退系统字体
- 测试：3 款字体加载、字体切换、8 个页面、书库、删除清理
- 控制台零错误；APK 编译/签名通过

## v3.35 — 2026-12-01

- 书籍导入改为「添加书籍（仅阅读）」
- 明确不导入菜品目录、不生成菜品
- 书籍元数据增加 readOnly:true、recipeCount:0
- 书籍列表显示「仅阅读」徽章
- 导入完成提示明确“未导入菜品目录”
- 菜谱数据包按钮改名并提示会加菜品
- 测试：导入前 3 道菜，导入后仍 3 道；书库 +1；正文可读
- 控制台零错误；APK 编译/签名通过

## v3.34 — 2026-12-01

- 删除菜品时同步删除上传的图片和视频原文件
- 菜品文字内容（步骤、食材、标签）随菜品一起移除
- 共享图片/视频做引用检查，最后一道引用删除时才清理文件
- 移除整本菜谱书时逐道菜清理上传媒体
- 删除旧版菜谱书预览导入死代码和重复事件绑定
- 移除未使用的 renderBooksLegacy / updateBookDirInfoLegacy
- 主包比 v3.33 减少约 4KB
- 测试：视频删除、共享图片保留、最后引用删除、文字移除、8 页面、书库、字体
- 控制台零错误；APK 编译/签名通过

## v3.33 — 2026-12-01

- 内置 3 款 SIL OFL 免费商用中文字体：思源黑体、思源宋体、霞鹜文楷
- 字体子集化（GB2312 + 界面文案），未覆盖字符自动回退系统字体
- 设置 → 外观新增字体选择
- 自定义字体文件夹：SAF 选择，自动读取 TTF/OTF/WOFF/WOFF2
- 单文件 40MB、最多 100 个，复制到 App 私有目录
- 打开外观页每 6 秒自动刷新字体文件夹，也可手动刷新
- 自定义字体选择持久化，重启保留
- 字体许可证说明 docs/FONTS.md
- 修复系统默认字体 CSS 变量为 undefined 的问题
- 测试：3 款内置字体加载、自定义回调、字体切换、控制台零错误

## v3.32 — 2026-12-01

- 大视频导入前检查剩余空间，预留 300MB
- 原生视频流式复制（1MB 缓冲），不把整片读入内存
- 导入进度回调（约每 1% 一次）和取消按钮
- 取消/失败时自动删除半截文件
- 复制完成校验字节数，不一致则删除
- 大于 1GB 的视频跳过额外备份目录，避免双倍占用
- 视频目录信息显示数量、总大小、可用/总空间
- 浏览器回退模式限制 64MB，大视频走 Android 原生导入
- 切后台自动暂停视频
- 测试：模拟 20GB 视频进度/取消/存储信息，控制台零错误

## v3.31 — 2026-12-01

- 设置 → 外观新增「图片墙」
- 自动收集菜品图片和背景图，三列缩略图懒加载
- 图片可预览、单张保存、全部保存
- 新增 image 类型 SAF 保存目录，可自定义图片保存位置
- 未选择目录时保存到系统下载目录
- 图片全部本地处理，不上传
- 修复弹窗层级低于设置面板的问题
- 测试：空/非空图片墙、预览弹窗、data URL 转 PNG、保存目录类型
- 控制台零错误；APK 编译/签名通过

## v3.30 — 2026-12-01

- 菜品首页新增独立「菜谱书库」快捷卡片
- 快捷卡片显示已导入数量、最近一本书，点击打开全屏书库
- 书库从设置数据页独立出来，导入/阅读/打包/菜谱包都在独立面板
- 设置数据页保留「打开菜谱书库」入口
- 阅读器 z-index 提升，可从书库直接打开并返回
- 书库面板支持关闭按钮、点击遮罩关闭、Esc 关闭
- 测试：空书库、快捷卡片、导入后数量更新、阅读返回、设置入口
- 控制台零错误；APK 编译/签名通过

## v3.29 — 2026-12-01

- 菜谱书阅读库支持 PDF / DOCX / EPUB / ODT / RTF / HTML
- PDF 通过 PDF.js 离线提取文字（扫描版需 OCR）
- DOCX 解析 word/document.xml 段落和文字
- EPUB 按 OPF spine 顺序提取章节
- ODT 解析 content.xml；RTF/HTML 基础文本提取
- 二进制格式保存提取后的 .txt 副本，不再把文本伪装成原扩展名
- 文件上限 8MB → 20MB
- 测试：PDF 两页、DOCX 中文、EPUB 两章、ODT/RTF/HTML 提取与书库读取
- APK 增加约 0.43MB（PDF.js + fflate 压缩后）

## v3.28 — 2026-12-01

### 稳定性
- 状态写入调度：300ms 防抖、1.5s 最大等待、切后台强制 flush
- 全局错误隔离、错误计数、诊断面板与诊断 JSON 导出
- 存储健康检查、配额提示、持久化申请
- 前后台生命周期：暂停/恢复音频、定时器、动画
- 主计时器/多计时器改为墙钟时间，切后台不再漂移
- IndexedDB 打开超时与失败恢复
- 完整备份增加 schemaVersion、SHA-256 校验、恢复前验证和内存回滚
- WebDAV 上传/下载失败自动重试 3 次，指数退避
- 音乐文件夹导入显示进度，支持取消
- 修复音乐文件夹选择桥接丢失、导入文件删除桥接缺失

### 流畅性
- 启动延迟初始化：非首屏页面按需渲染
- 菜品库分段渲染（40 条/批）和“加载更多”
- 搜索防抖 150ms、图片懒加载
- 性能模式：自动/高质量/流畅优先；低端机关闭毛玻璃、阴影、动画
- 菜品列表使用事件委托，减少逐项监听

### 测试
- 8 个页面、设置面板、90 条菜品分页
- 备份校验和篡改拒绝、保存 flush、WebDAV 重试
- 计时器切后台/回前台、单曲/列表循环
- 导入进度/取消 UI、390px 无横向溢出、控制台零错误

## v3.27 — 2026-12-01

- UI 重做暖色主题：陶土棕强调色、柔和渐变背景、圆角卡片和统一阴影
- 主导航改为 4 列，8 个入口两行对齐
- 按钮、输入框、分类标签、设置标签统一强调色和焦点样式
- 当前播放曲目高亮；无音乐时隐藏悬浮唱片；空列表提示
- 深色模式同步调整，保证对比度
- 移除已无用的原生内置音乐 MediaPlayer 代码
- 页面切换增加轻量淡入动画，并支持减少动态效果
- 测试：8 个页面、设置开关 12 次、空音乐、文件夹导入、880px 正常
- 控制台零错误；APK 编译/签名通过

## v3.26 — 2026-12-01

- 新增播放模式：单曲循环 / 列表循环
- 单曲循环：当前曲目结束后从头重播
- 列表循环：结束后自动下一首，最后一首后回到第一首
- 列表循环可与随机播放组合
- 修复列表循环切换后不自动播放的问题
- 设置持久化，重新打开 App 保留播放模式
- 测试：列表循环自动切到下一首并继续播放；单曲循环保持当前曲目
- APK 仍约 6.72MB，不包含内置音乐

## v3.25 — 2026-12-01

- 从 APK 移除全部内置音乐，安装包精简到约 6.72MB
- 10 首原创 MP3 改为独立音乐包 `MenuApp-Music-10Tracks.zip`
- 音乐面板提示用户下载音乐包后选择文件夹导入
- 无音乐时播放按钮提示先导入，不再报加载错误
- 保留「选择音乐文件夹」自动扫描导入
- 音乐文件与 GitHub Release 音乐包资产同源
- 测试：空音乐列表提示、文件夹回调导入、10 首音乐包完整性
- 未真机验证：SAF 导入和实际播放

## v3.24 — 2026-12-01

- 使用提供的 10 首 MP3 原文件替换内置音乐目录
- 删除原有音乐文件，仅保留这 10 首
- 10 首音频哈希与导出文件一致
- 删除未使用的 favicon.ico
- 移除已无入口的 data 页面旧切换分支
- arm64 主包从 9,128,131 精简到 9,123,971 字节
- 测试：10 首列表、播放、设置面板、控制台零错误

## v3.23 — 2026-12-01

- 音乐卡片新增「选择音乐文件夹（自动读取）」
- 原生 SAF 文件夹扫描：支持嵌套目录、MP3/M4A/AAC/WAV/OGG/FLAC
- 自动复制到 App 私有媒体目录并生成本地播放 URL
- 导入去重：相同 URL 或同名同大小不会重复添加
- 删除导入音乐时同时删除私有文件
- 文件夹选择结果通过原生回调返回 JS
- 测试：文件夹回调导入 2 首、列表 10→12、重复导入去重
- 未真机验证：SAF 嵌套目录扫描、实际音频播放

## v3.22 — 2026-12-01

- 找到音乐加载失败根因：MP3 实际输出为 22050Hz MPEG-2，部分 Android 解码器不支持
- LAME 增加 `set_out_sample_rate(44100)`，10 首 MP3 全部为 44.1kHz MPEG-1 Layer III
- 原生缓存升级为 `builtin_v5_`，避免旧 22050Hz 缓存
- HTMLAudio 版本查询参数升级，避开旧缓存
- 修复删除音乐 `currentMusicId` 未定义
- 测试：10 首列表、播放、切歌、删除、控制台零错误
- 未真机验证：Android 扬声器/耳机输出

## v3.21 — 2026-12-01

- 修复删除本地音乐时 `currentMusicId is not defined` 的未捕获 Promise 错误
- 修正为 `musicCurrentId()`，删除流程不再抛异常
- 补充测试：本地音乐删除、确认弹窗、列表刷新
- 保留原生 MediaPlayer、10 首音乐、设置集成和左划操作
- 控制台零错误；APK 编译/签名通过

## v3.20 — 2026-12-01

- 修复内置音乐 `Failed to load because no supported source was found`
- 原生 MediaPlayer 增加 USAGE_MEDIA / CONTENT_TYPE_MUSIC 音频属性
- 缓存文件升级为 `builtin_v4_`，避免旧版本缓存的损坏音频
- 内置 MP3 统一为 44.1kHz、48kbps，提高 Android 兼容性
- HTMLAudio 回退增加 preload、load() 和版本查询参数，避开旧缓存
- 新增 5 首原创音乐：春风、夏日、秋叶、冬雪、长夜
- 内置音乐总数 10 首，约 2.4MB
- 测试：10 首列表、播放、切歌、设置面板、控制台零错误
- 未真机验证：Android MediaPlayer 扬声器/耳机输出

## v3.19 — 2026-12-01

- 数据页和外观页集成到全局右上角设置
- 主导航从 10 项减为 8 项：菜品、摇菜、三餐、周计划、购物、计时、备忘、工具
- 设置新增「通用 / 外观 / 数据」三个标签
- 数据/外观原有功能、控件和保存逻辑保留
- 打开数据标签时自动刷新日志、统计、备份、饮食、做饭历史、家庭档案、WebDAV
- 语言设置迁移到设置通用标签，切换立即生效
- 测试：8 项导航、设置打开/关闭 20 次、外观/数据切换、语言切换与恢复
- 控制台零错误；APK 编译/签名通过

## v3.18 — 2026-12-01

- 内置音乐增加 Android 原生 MediaPlayer 播放路径，解决 WebView 音频无法播放
- 原生路径支持播放/暂停/继续/停止、音量、循环
- 原生播放失败自动回退 WebView HTMLAudio
- 内置音频先复制到缓存再交给 MediaPlayer，避免压缩资源问题
- 保留左划置顶/删除、置顶排序、5 首 40 秒 40kbps 音乐
- 测试：原生播放器 mock、暂停/继续、回退 HTMLAudio、5 首切换、80 次暴力切歌
- 未真机验证：MediaPlayer 实际扬声器输出

## v3.17 — 2026-12-01

- 音乐列表支持左划：置顶 / 删除
- 内置曲目只能置顶，本地曲目可删除并清理 IndexedDB
- 置顶顺序持久化，顺序播放遵循置顶列表
- 重新编码 5 首音乐为 40 秒、40kbps
- 音乐资源从约 1.26MB 降到约 1.0MB
- arm64 主包从 7.98MB 降到 7.72MB
- 暴力测试：80 次随机切歌、20 次左右切换、置顶/删除流程
- 未真机验证：左划手势与真机扬声器

## v3.16 — 2026-12-01

- 设置齿轮从工具页迁移到总体页面右上角，任意页面可打开
- 删除旧 4 首内置音乐，重新生成 5 首原创编曲：晨光、炊烟、山雨、归途、星夜
- 新曲目 42 秒、48kbps，5 首合计约 1.26MB
- 内置音乐从 1.54MB 降至 1.26MB，arm64 主包降至约 7.98MB
- 保留顺序/随机播放、悬浮唱片、睡眠定时
- 测试：5 首加载、播放、随机切歌、全局齿轮设置
- 未真机验证：Android 扬声器与耳机播放

## v3.15 — 2026-12-01

- 份量换算扩展到菜品详情：2 人份可直接改 4 人份，食材自动翻倍
- 单位统一：g/kg、ml/L 自动换算，保留个/勺/适量
- 购物清单按蔬菜/肉类/调料/主食分组
- 购物清单支持每项价格、预算、合计超预算提示
- 购物清单支持复制和系统分享分组文本
- 菜品搜索新增耗时、难度、评分筛选，食材搜索继续保留
- 新增家庭档案：成员独立过敏原/忌口，菜品、做饭、购物分别提醒
- 新增 WebDAV 加密备份：PBKDF2 + AES-GCM，本地加密后上传
- 新增原生 WebDAV PUT/GET，避免浏览器 CORS
- 完整备份包含家庭档案和购物预算/价格
- 测试：2→4 份量、单位换算、耗时/难度筛选、分组/预算/价格、家庭提醒、加密解密
- 未真机验证：WebDAV 实际服务器、Android 网络权限/证书

## v3.14 — 2026-12-01

- 修复内置音乐播放后状态被旧音频 onpause 事件覆盖的问题
- 内置音乐 URL 改为基于当前页面解析，避免相对路径异常
- Android WebView 增加媒体播放设置，本地资源支持 Range/206
- 新增随机播放开关，顺序/随机可切换
- 随机播放避免连续重复，上一首使用随机历史
- 修复音乐暂停/继续与随机切歌状态同步
- 测试：4 首内置音乐加载、播放/暂停/继续、随机切歌
- 未真机验证：Android 真机扬声器播放与耳机中断

## v3.13 — 2026-12-01

- 工具页新增二级标签：全部 / 设备 / 网络 / 实用 / 音乐
- 工具页顶部新增固定齿轮设置按钮
- 新增本机硬件信息：厂商型号、Android、ABI、CPU、内存、存储、屏幕、电池、WebView、传感器
- 语言功能从数据页迁移到工具页齿轮设置
- 语言选项扩展到 8 种：简中、English、日本語、한국어、Español、Français、Deutsch、Русский
- 修复切换回中文时无法恢复原文的问题；改为保存原文后恢复/重译
- 设置中新增 GitHub 项目图标和直达链接
- 工具标签选择持久化
- 测试：工具标签过滤、硬件信息回退、8 种语言选项、GitHub 链接、语言切换恢复
- 未真机验证：原生硬件信息读取、不同系统语言字体

## v3.12 — 2026-12-01

- 新增做饭模式：全屏步骤、教程配图、上一步/下一步
- 新增份量换算：1–20 人份，食材用量按比例显示
- 新增步骤计时：1/3/5/10 分钟，结束提示音与震动
- 做饭模式尽量保持屏幕常亮
- 新增做饭次数、最近做饭日期和最近 300 条做饭历史
- 新增家庭库存与保质期：过期/临期提醒
- 购物清单标注「家中已有」
- 新增完整备份/恢复：菜品、菜单、备忘、书库正文、音乐、忌口、库存、做饭历史
- 新增音乐睡眠定时 15/30/60/90 分钟
- 新增 MediaSession 元数据和播放控制
- 测试覆盖做饭流程、库存、完整备份、睡眠定时
- 未真机验证：屏幕常亮、震动、锁屏媒体控制

## v3.11 — 2026-12-01

- 修复音乐暂停后继续播放会从头开始的问题，现在从暂停位置继续
- 修复悬浮唱片点击区域，点击整张唱片都能播放/暂停
- 修复拖动后下一次点击被误吞的问题
- 修复 P2P 任务完成后延迟停止会误杀紧接着启动的新任务
- 增加 Android 13+ 通知权限请求，提高前台服务通知可见性
- 音频被系统暂停时同步更新播放状态
- 删除已废弃的 WebAudio 合成代码
- 稳定性测试覆盖 10 个页面、音乐暂停/继续、忌口、购物、计算器、导航固定/收起
- 损坏 localStorage 自动回退测试通过
- 原生库 16KB page size 检查通过
- 未真机验证 P2P 下载与触摸拖动

## v3.10 — 2026-12-01

- 新增全局悬浮唱片播放器
- 唱片可拖动，播放时旋转，暂停时停止
- 点击唱片播放/暂停
- 悬浮位置持久化，重新打开 App 后保持
- 可隐藏悬浮唱片，工具页可重新显示
- 阅读器打开时自动隐藏，避免遮挡
- 保持 4 首原创内置音乐与本地音频导入

## v3.9 — 2026-12-01

- 用 4 首原创编曲替换原来的程序生成 10 首内置曲
- 曲目：晨雾、灶火、归舟、星野
- 64kbps MP3，共约 1.54MB
- 不使用《舌尖上的中国》或 B 站视频音频
- 生成脚本：`tools/compose_music.py`
- 播放器支持内置原创曲目与本地自定义音频

## v3.8 — 2026-12-01

- P2P 改为前台服务，通知栏显示进度/连接/速度并支持取消
- Activity 销毁后 P2P 服务可继续运行
- P2P 首次使用显示 IP/合法性提示
- App 切后台自动暂停指南针和定位
- 指南针低精度 8 字校准提示
- 高度仪显示定位时间戳
- 保持 ABI 拆分和 P2P WakeLock

## v3.7 — 2026-12-01

- 菜品图片支持多图：第一张封面，其余作为图文教程展示
- 新增忌口与过敏原设置，菜品卡/详情警告
- 购物页新增忌口/过敏原命中汇总
- 工具页新增背景音乐播放器
- 内置 10 首程序生成的五声音阶氛围音（非版权音乐）
- 支持添加本地音频、选择 SAF 音乐保存目录
- 自定义音频保存在 IndexedDB，metadata 保存本机
- 新增音乐上一首/下一首、播放/暂停、音量
- 修正文档版本与释放包说明

## v3.6 — 2026-12-01

- APK 按 ABI 拆分：arm64 6.68MB、armv7 5.90MB、universal 12.1MB
- 主安装包体积相比 v3.5 的 12.1MB 降低约 45%
- P2P 期间持有 PARTIAL_WAKE_LOCK（最长 6 小时），完成/取消自动释放
- 新增安装包 ABI 选择说明和独立 SHA-256
- 保留 v3.5 的导航、工具、P2P 功能
- 修复 d8/P2P 核心清单和构建流程，三包签名一致

## v3.5 — 2026-12-01

- 顶部新增图钉按钮，开启后选项卡 sticky 固定在顶部
- 新增一键返回顶部浮动按钮
- 工具页新增指南针：加速度计 + 磁力计
- 工具页新增高度仪：GPS 海拔、精度、定位来源
- 工具页新增计算器：四则运算、括号、退格、清空
- 计算器使用自写解析器，不使用 eval
- 离开工具页自动停止指南针和定位
- 定位权限申请与拒绝兜底

## v3.4 — 2026-12-01

- 顶部选项卡支持收起/展开
- 长按选项卡拖动排序
- 排序与收起状态持久化
- 拖动结束后抑制误触点击
- 增加指针取消/离开清理，避免拖动态卡住
- 与内置 P2P 引擎一起更新，逐页/导航/P2P UI 测试通过

## v3.3 — 2026-12-01

- 内置 libtorrent4j 2.1.0-39 P2P 引擎
- 支持磁力链接和 `.torrent` 种子下载
- 支持 Tracker / DHT、Peer 连接与实时进度
- 支持取消 P2P、错误提示和完成状态
- 下载目录：App 的 `Downloads/menu-p2p`
- 打包 arm64-v8a / armeabi-v7a 原生库
- 修复 d8 处理 libtorrent4j 时 MethodParameters 空参数名崩溃
- 增加 P2P 原生库加载失败兜底
- 注意：P2P 需要 App 前台，锁屏/后台可能中断

## v3.2 — 2026-12-01

- 自定义下载新增 BT / 磁力入口
- 磁力链接格式校验，避免无效 Intent
- 支持选择 .torrent 并交给系统 BT 下载器
- 没有 BT 下载器时复制磁力链接
- 不内置 BT 协议引擎，避免引入不可控的 P2P 运行时
- 测试有效/无效磁力、种子选择入口
- 修复工具页卡片嵌套结构

## v3.1 — 2026-12-01

- 「背景与外观」拆成独立选项卡
- 新增外观页深色/浅色切换
- 背景图、透明度、模糊度设置持久化
- 顶部导航调整为 10 项：手机 5×2，宽屏 10 列
- 为外观 DOM 增加空值保护，避免元素缺失时抛错
- 逐页切换、外观持久化、无控制台错误

## v3.0 — 2026-12-01

- 菜谱书改为本地阅读库，不再自动拆分成菜品
- 书籍正文存入 IndexedDB，避免大文本占用 localStorage
- 新增全屏阅读器：14–28 字号
- 新增纸白 / 米黄 / 夜间阅读背景
- 新增翻页 / 滚动两种模式
- 翻页支持上一页、下一页、左右滑动、键盘方向键
- 阅读进度按书记录，下次打开恢复
- 菜谱书包包含正文，可完整迁移书库
- 保留旧版已拆分的菜品，不会自动删除

## v2.9 — 2026-12-01

- 新增菜谱书导入：TXT / Markdown / JSON
- 自动拆分菜名、食材、步骤，导入前预览并选择分类
- 菜谱书支持自定义 SAF 存放位置
- 新增菜谱书包打包导出/导入（`.json`）
- 导入的菜品关联书籍，可整本移除
- 顶部导航改为手机 5×2 网格，宽屏 9 列，不再挤成一行
- 新增菜谱书 UI、空状态和导入结果提示

## v2.8 — 2026-12-01

- 新增原生未捕获异常日志，下次启动可查看/复制
- 新增 WebView 渲染进程崩溃自动恢复与连续异常提示
- 新增 localStorage 滚动备份，主数据损坏时自动从 `.bak` 恢复
- 损坏原始数据保留到 `.corrupt`，避免静默丢失
- 前端异常面板新增「重新加载」「清理缓存重启」
- 构建脚本改用 d8 argfile，避免类数量增多导致命令行过长
- 完成损坏数据、JS 异常、Promise 异常、Markdown XSS 测试

## v2.7 — 2026-12-01

- 美化工具页、表单和统计卡片排版
- 修复工具页下载地址/文件名输入框与标签挤在一行的问题
- 顶部副标题补齐「备忘 · 工具」
- Toast 长文本自动换行，适配底部安全区，不再出现黑色长条截断
- 存储/内存格式化支持 B / KB / MB / GB
- App 堆内存改为紧凑显示，避免两列卡片截断
- 下载取消状态改为「已取消」，不再显示成下载失败
- 补充工具页截图和英文下载标签

## v2.6 — 2026-12-01

- 自定义下载升级为多线程分段下载
- 支持 1/2/4/6/8 个并发 Range 连接
- 自动探测文件大小和 `Accept-Ranges`
- 分段下载失败/服务器不支持时自动回退单线程
- 新增实时进度、速度、取消下载
- 临时文件分段写入后合并，再保存到 SAF/App Downloads

## v2.5 — 2026-12-01

- 新增「工具」页：内存/缓存信息与清理
- 清理仅限本 App 缓存、WebView 缓存和临时文件；不会删除菜品、原图、原视频、备忘或备份
- 明确 Android 无法安全强制清理其他 App 的 RAM
- 新增自定义下载：URL、文件名、SAF 保存目录、打开目录
- 新增界面语言切换：简体中文 / English (Beta)
- English Beta 覆盖导航、工具、备忘、设置、使用守则和主要按钮

## v2.4 — 2026-12-01

- 备忘录工具栏：加粗、斜体、H1/H2、列表、待办、引用、分割线
- 支持 Markdown 快捷语法与实时预览
- 每条备忘可设置文字大小（小/标准/大/特大）和六种文字颜色
- 卡片和阅读视图按设置的字体大小/颜色渲染
- 删除备忘改为**两次确认**
- 删除备忘时同步删除磁盘文件；磁盘删除失败则保留备忘
- 新建备忘默认文件名改为 `.md`

## v2.3 — 2026-12-01

- 新增「备忘」页：新建、编辑、删除、按更新时间排序
- 每条备忘可自定义文件名，默认 `.txt`，支持 `.md`
- 可选择 SAF 文件夹作为备忘录保存地址
- 保存后显示文件路径，支持复制地址
- 备忘录内容随应用数据保存到 localStorage，文件同步写入磁盘
- 删除备忘只删除列表，不删除磁盘文件

## v2.2 — 2026-12-01

- 三餐页新增随机设置：今日总数 + 早餐/午餐/晚餐数量 + 分类权重
- 周计划页新增随机设置：单日总数 + 三餐数量 + 分类权重
- 随机三餐/周计划按权重生成，同一顿饭内不重复，三餐之间尽量避免重复
- 分类菜品不足时自动补足，仍不足时提示实际生成数量
- 图片改为磁盘存储：上传后写入 App 图片目录，页面只保存 URL
- 图片支持改名、修改保存子目录，所有菜品引用同步更新
- 旧版 base64 图片启动时迁移到磁盘
- 图片本地服务支持子目录与路径安全校验

## v2.1 — 2026-12-01

- 新增首次安装 / 每次版本更新的《使用守则与隐私声明》门禁
- 未同意前不初始化应用、不创建示例数据、不执行自动备份
- 新增强制退出：不同意时调用原生 `exitApp()`
- 同意状态按 versionName + versionCode + 守则版本记录
- 守则版本更新为 v2，移除与 MIT 许可冲突的“非商业”限制表述
- 新增原生 `getAppVersion()` / `exitApp()` Bridge

## v2.0 — 2026-12-01

- 新增多个额外计时器：添加、暂停、继续、删除
- 到点循环响铃，底部响铃条显示单个/多个计时器结束
- 响铃持续到用户点「停止铃声」，不再 30 秒自动停止
- 主计时器与多计时器共用铃声设置
- 修复计时器完成后按钮仍显示「继续」的问题

## v1.9 — 2026-12-01

- 随机菜单支持总餐品数（1–20）
- 新增品类权重（0–100），按最大余数法分配配额
- 分类菜品不足时自动补足，保证总道数
- 权重保存到 `menu-app-config`
- 生成结果加入三餐自动去重

## v1.8 — 2026-12-01

- 新增自定义计时器铃声
- 支持系统闹钟铃声和自定义音频文件
- 原生 `MediaPlayer` 使用 `USAGE_ALARM` 播放
- 新增试听、恢复默认
- 视频导入增加进度框

## v1.7 — 2026-12-01

- 修复备份/导出文件夹「点了没反应」：改用原生 SAF 目录选择器并切回 UI 线程
- 备份/导出目录持久化，自动备份写入所选目录
- 修复「菜品库备份_日期」被误覆盖成 `菜品库.json`

## v1.6 — 2026-12-01

- 视频改为磁盘文件，页面仅保存 URL，不再占 localStorage 5MB 配额
- 本地 HTTP 服务支持 Range，可拖动视频进度
- 旧版 base64 视频启动时自动迁移
- 新增视频备份文件夹

## v1.5 — 2026-12-01

- 原生 `MediaPlayer` 播放器：全屏、安全区、横竖屏、后台暂停
- 修复 HTML 数据迁移覆盖旧数据、重复菜单项、随机/解析等问题
- 修复 `Script error.` 和下载钩子错误
- 固定本地端口 `18765`，避免 localStorage 丢失

## 更早

- 初始单文件菜单应用：菜品、三餐、周计划、购物清单、计时、日志、备份






















































