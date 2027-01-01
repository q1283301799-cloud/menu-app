# 真机验收矩阵（v3.179）

> 本文档定义真机验收的设备档位、性能阈值、功能用例和留档方式。当前仓库/CI 环境没有真实 Android 设备与真实账号，**以下真机项尚未实测，状态均为“待真机”**；不得用无头浏览器或模拟器数据代替真机结论。

## 1. 设备档位

| 档位 | 设备要求 | 系统 | 用途 |
|---|---|---|---|
| 低端机 | 4GB RAM / 入门 SoC / 720P 屏 | Android 8–10 (API 26–29) | 冷启动、滑动 Jank、大字体、低内存压力 |
| 中端机 | 6–8GB RAM / 1080P 屏 | Android 12–14 (API 31–34) | 日常全流程、媒体压缩、SAF、后台下载 |
| 高端机 | 12GB+ RAM / 120Hz 屏 | Android 15 (API 35) | 高刷新率、1000+ 菜品大库、P2P |
| 模拟器 | KVM x86_64 / API 34 | Android 14 | CI 安装与 WebView origin smoke（不等同真机） |

## 2. 性能阈值（阻塞）

脚本：`pwsh -NoProfile -File scripts\adb-perf-baseline.ps1 -Apk android\menu-arm64.apk -ReportPath docs\real-device-reports\<device>.json`
冒烟：`pwsh -NoProfile -File scripts\adb-device-smoke.ps1 -Apk android\menu-arm64.apk -ReportPath docs\real-device-reports\<device>-smoke.json`

| 指标 | 采集方式 | 低端机 | 中/高端机 | 说明 |
|---|---|---|---|---|
| 冷启动 TotalTime | `am start -W` | ≤ 3500 ms | ≤ 2500 ms | 50 次中位数，或连续 5 次取中位数，报告 `coldStartMs` |
| 首帧 FirstFrameTime | `am start -W` | ≤ 2000 ms | ≤ 1200 ms | 报告 `firstFrameMs` |
| 内存峰值 PSS | `dumpsys meminfo` | ≤ 350 MB | ≤ 320 MB | 打开首屏 + 浏览大库后采样 |
| 列表滑动 Jank 率 | `dumpsys gfxinfo` | ≤ 8% | ≤ 5% | 连续 6 次上滑，报告 `scroll.jankRatePercent` |
| 1000+ 菜品搜索首结果 | JS 性能打点/人工计时 | ≤ 150 ms | ≤ 100 ms | 超出时先检查列表窗口化与缩略图缓存 |
| 大图片书库滚动 | gfxinfo + 内存 | 无明显 ANR | 无明显掉帧 | 200 张图片/4 张封面以上 |
| 素材压缩 | 应用内压缩队列 | 1080P 图片 / 720P 视频 | 同左 | 失败要可重试且不卡编辑页 |
| 存储占用 | 设置→数据→存储容量总览 | 与系统统计误差 ≤ 5% | 同左 | 统一目录 `menu-app` 下各分类可查 |

## 3. 功能验收用例（全部阻塞）

| # | 用例 | 步骤 | 通过标准 | 状态 |
|---|---|---|---|---|
| 1 | 覆盖安装 | 从上一版直接 `adb install -r` 新 APK | 签名校验通过、数据保留、无崩溃 | 待真机 |
| 2 | 统一资源目录 | 首次启动后查看 `Android/data/com.dsh.menu/files/Documents/menu-app/` | 存在 `images/videos/recipes/memos/downloads/backups/exports/fonts/books/music/pdfbooks`；旧 `menu-media` 视频/图片自动迁入 | 待真机 |
| 3 | 保存位置与快捷打开 | 设置→数据→文件保存位置 | 每类显示真实路径；“查看文件”在软件内列出文件；“打开文件夹”能定位或复制路径 | 待真机 |
| 4 | 菜品图片/视频归属 | 新增菜品图片+视频，删除菜品 | 图片/视频与自定义文件夹文件按规则同步清理；`images/` 与 `videos/` 文件数正确 | 待真机 |
| 5 | 草稿箱 | 编辑菜品/日记后退出并选保存草稿 | 对应草稿库出现草稿，删除草稿同步清理其媒体 | 待真机 |
| 6 | 媒体回收站 | 首页顶栏垃圾桶图标进入 | 列表/徽标/恢复/彻底删除正常，回收站为空隐藏徽标 | 待真机 |
| 7 | 备份恢复 | 完整备份→清空数据→恢复 | 菜品/日记/草稿/回收站/媒体引用/统一目录文件恢复，缺失文件可修复 | 待真机 |
| 8 | 三方合并同步 | 两台真机局域网/WebDAV 修改不同字段 | 非重叠字段自动融合；同字段冲突弹窗可选版本；同步基线记录 | 待真机 |
| 9 | 饮品库/成果墙/P2P | 条码/拍照、成果墙上传、P2P 下载 | 与桌面端行为一致，无静态占位 | 待真机 |
| 10 | 多语言 | 切换 en/ja/ko/es/fr/de/ru | WebView 文案全覆盖；通知/小组件跟随系统语言，无中文残留（除 ja 允许汉字） | 待真机 |
| 11 | 大字体/深色/TalkBack | 系统字体 200%、深色模式、TalkBack | 不截断关键按钮；对比度通过；可朗读主要控件 | 待真机 |
| 12 | 低电量/断网/后台 | 下载/压缩中切后台、断网、杀进程 | 任务可恢复或明确失败，不丢已保存数据 | 待真机 |
| 13 | 设置子页与深链 | 启动 `menuapp://settings/data/mediaHub`、`menuapp://settings/appearance/theme`；从通知/浏览器/桌面协议唤起；进程重建后重试 | 直达对应设置子页；返回键先回主标签根页；旧 `#settings/...` 链接与旧序号锚点仍可打开；无效目标回设置主页并提示；`onSettingsDeepLink` 热启动生效 | 待真机 |
| 14 | 设置搜索/未保存/无障碍 | 搜索中英文与拼音（theme/主题/zhuti）；编辑 WebDAV 后切子页取消/确认；TalkBack 读标题与返回焦点 | 搜索结果可键盘打开；未保存修改显示脏标记并可取消离开；焦点进入标题、返回恢复原 chip、live 区域播报 | 待真机 |
| 15 | 食材文字一键识别 | 新增菜品→食材区粘贴多行/粘连食材文字（含 `500g牛肉`、`两个番茄`、`葱、姜、蒜各适量`）→点「一键识别并添加」→保存 | 名称与用量正确入列、重复跳过、空用量补全、超过 50 条提示超限；中文输入法/粘贴/保存正常，重启后食材仍在 | 待真机 |

## 4. 证据留档

- 每台设备保存：`adb-perf-baseline.ps1` JSON 报告、`adb-device-smoke.ps1` JSON 报告、`adb logcat -d` 关键片段、设备型号/系统/WebView 版本截图，放入 `docs/real-device-reports/`（不提交个人隐私）。
- 发布前由验收人填写下表并附报告路径：

| 设备 | 档位 | 日期 | 冷启动/PSS/Jank | 失败项 | 报告 |
|---|---|---|---|---|---|
| （待真机） | | | | | |

## 5. 已自动化的部分（不等同真机）

- GitHub Actions：`ci.yml` 跑静态门禁、完整无头套件、Android emulator smoke、Gradle lint、桌面 smoke；`release.yml` 在干净 clone 上构建签名 APK/EXE 并输出 SHA-256。
- 无头性能：`tests/sim-device/perf-3124.mjs`、`perf-large-3158.mjs`（1200 菜品 / 4000 备忘 / 20000 历史 / 400 书）。
- 设置深链自动接线：`menuapp://settings/<tab>/<settingId>` 已接入 AndroidManifest VIEW / MainActivity 冷热启动、`NativeDeepLinks.java`（真实 javac 探针）、Electron `desktop/deep-link.js` + single-instance/open-url 与 `feat-v3165-test.mjs` 静态契约；无头 `feat-settings-enhance-3165.mjs` 覆盖 11 组设置交互，仍不等同真实设备/TalkBack 实测。
- 真机脚本已接入阈值，但必须在真实设备上执行后填写结果，当前无真机实测数据。


## v3.166 新增验收行（待真机执行）

| 用例 | Android 真机 | Windows 桌面 | 证据要求 |
|---|---|---|---|
| 内容深链 recipe/draft/trash 冷启动与热启动 | 待实测 | 待实测 | screenrecord + logcat，确认非法 query/多段被拒绝 |
| 设置搜索快捷键/高亮/分组/相近建议 | 待实测 | 待实测 | 截图 + TalkBack 录音 |
| 设置卡片 autosave 与 staged 未保存保护、字段级校验 | 待实测 | 待实测 | 操作录屏，含 beforeunload/返回键/刷新 |
| 原生 Dialog/通知/Toast/播放器文案 7 语言切换 | 待实测 | 不适用 | 各语言截图，确认无硬编码中文 |
| 选图与成果墙导入（拆分 NativeImageImportManager 后） | 待实测 | 不适用 | 多选/取消/失败/压缩后文件大小 |

## v3.167 新增验收行（待真机执行）

| 类别 | 真机验收项 | Android 真机 | Windows 真机 | 备注 |
|---|---|---|---|---|
| 发布验签 | Ed25519 `SHA256SUMS.txt.sig` 验签成功才允许更新；缺失/篡改拒绝 | 待测 | 待测 | Actions 签名与客户端公钥固定 |
| HTTPS App Links | `autoVerify` 通过 `assetlinks.json` 校验；recipe/draft/trash/settings 深链验证 | 待测 | 待测 | 需先发布 GitHub Pages `/.well-known/assetlinks.json` |
| 备份加密 | 完整备份/草稿/菜谱包密码加密导出与恢复前校验 | 待测 | 待测 | 错误密码/篡改必须拒绝 |
| 演练/健康趋势 | 恢复演练只读不改数据、健康趋势跨天记录与导出 | 待测 | 待测 | CI 仅无头/静态覆盖 |
| 性能基线 | 冷启动、1200 菜品重载、首屏/搜索、PSS/heap | 待测（模拟器 CI 基线已建） | 待测（CI smoke 已建） | 低端机仍需实测 |
| 启动 smoke | Windows 真实打包 EXE 启动并输出报告 | 不适用 | 待测（CI windows-latest 已建） | 无头/静态不能替代真机 |


## v3.168 新增验收行（待真机执行）

| 场景 | Android 真机 | Windows 真机 | 备注 |
| --- | --- | --- | --- |
| 设置子页与更新/权限/存储错误文案多语言 | 待测 | — | strings.xml 213 条、8 套语言全覆盖 |
| 关键路径结构化错误日志（媒体/草稿/备份/同步） | 待测 | 待测 | 空 catch 基线 213；桌面 0 |
| 托盘/开机自启/全局快捷键（shell.js 拆分后） | — | 待测 | 桌面 main 187 行 + shell 57 行 |
| v3.168 CI 固定 SHA Actions 构建 | 待测 | 待测 | CI/release 工作流 |


## v3.170 新增验收行（待真机执行）

| 场景 | Android 真机 | Windows 真机 | 备注 |
| --- | --- | --- | --- |
| 食材逐项手动成本（输入/校验/保存/草稿/菜谱包） | 待测 | 待测 | 留空=自动，0～999999.99 为整项覆盖 |
| 厨房成本面板 Enter 重入修复与份量切换 | 待测 | 待测 | 不允许 NotFoundError，只保留一个 #dKitchenExtras |
| 错误历史标签/可展开详情/复制与导出 JSON v2 | 待测 | 待测 | 包含来源 file:line:col、页面/操作/版本/重复次数 |
| v3.170 覆盖安装与 7 语言成本/日志标签 | 待测 | 待测 | versionCode 187 |

## v3.171 新增验收行（待真机执行）

| 场景 | Android 真机 | Windows 真机 | 备注 |
| --- | --- | --- | --- |
| 份量切换后总成本/每份成本/每份营养/库存扣减/周缺料一致 | 待测 | 待测 | 基准份量 servings，缺料归一并合并单位 |
| 成本输入 12. 中间态、非法值恢复、草稿编辑恢复不重复建菜品 | 待测 | 待测 | 保留规范成本、editId 与视频引用 |
| 书库文件夹扫描批量导入（含子目录/去重/跳过统计/取消/空目录） | 待测 | 待测 | SAF / Electron 目录选择，上限 8 层 200 本 50MB |
| Android PDF 菜谱导入与取消/错误回调 | 待测 | — | 请求码去重，PDF 1013 不再被恢复目录截胡 |
| Windows PDF 逐页渲染导入与取消清理 | — | 待测 | WinRT Windows.Data.Pdf + pdf-render.ps1（BOM） |
| v3.171 覆盖安装与 7 语言书库扫描/PDF 提示 | 待测 | 待测 | versionCode 188 |

## v3.174 新增验收行（待真机执行）

| 场景 | Android 真机 | Windows 真机 | 备注 |
| --- | --- | --- | --- |
| 保存 22 号大字重新打开普通书，首屏/翻页底部不裁切 | 待测 | 待测 | 分页前应用设置让页脚占位 + 8px 安全区 |
| 12 万字符以上超长书放大到 28 号字逐页完整显示 | 待测 | 待测 | 按行预算分块、pre-wrap 渲染、chunkStarts 目录 |
| 「滚动翻页」连续下滑阅读、放大保持位置、切回分页恢复页脚 | 待测 | 待测 | pan-y 原生滚动、底部 30px 留白 |
| v3.174 覆盖安装与 7 语言滚动翻页文案 | 待测 | 待测 | versionCode 191 |

## v3.173 新增验收行（待真机执行）

| 场景 | Android 真机 | Windows 真机 | 备注 |
| --- | --- | --- | --- |
| PDF 图片书籍阅读退出后重进不显示“没有正文/正文缺失” | 待测 | 待测 | 元数据保留 kind/pdfId/pageCount/pageBase，从上次页码继续 |
| 长文本真实排版分页无裁切、上下/左右滑动与滚轮/方向键翻页 | 待测 | 待测 | 每页 DOM 高度不超出阅读区域、合并全文不丢字 |
| 目录面板识别章节并跳到对应页、PDF 目录空态提示 | 待测 | 待测 | 支持 # 标题与“第X章/前言/序言/后记”等 |
| 每本书转换格式 TXT 并写入 books 目录、非法格式/PDF 拒绝 | 待测 | 待测 | 持久化 convertFormat/convertedAt，不覆盖原文件 |
| IndexedDB 1MB 分层与 500 本书库冷启动完整性 | 待测 | — | 单事务批量读取并行水合 |
| v3.173 覆盖安装与 7 语言新增文案/异常日志 | 待测 | 待测 | versionCode 190 |

## v3.179 新增验收行（待真机执行）

| 场景 | Android 真机 | Windows 真机 | 备注 |
| --- | --- | --- | --- |
| 控制台错误/资源加载失败/CSP 违规/Promise 拒绝进入结构化错误历史（分类/指纹/cause/面包屑） | 待测 | 待测 | 错误历史分组统计与详情展开 |
| 日志 JSON schema v3 与「导出」Markdown 错误报告脱敏导出 | 待测 | 待测 | errorSummary/errorGroups/breadcrumbs/environment/crashLog/reportMarkdown |
| 崩溃归档 reportSchema=3（内存/显示/WebView 包/根因/cause/历史）与 WebView 渲染崩溃归档 | 待测 | — | last-crash-archive.txt + crash-history.txt |
| 桌面 errors.js 分类/指纹/cause/脱敏/最近错误快照 | — | 待测 | 不新增权限/网络 |
| v3.179 覆盖安装与 7 语言新增文案（3604/3604） | 待测 | 待测 | versionCode 196 / desktop 3.179.0 |

## v3.178 新增验收行（待真机执行）

| 场景 | Android 真机 | Windows 真机 | 备注 |
| --- | --- | --- | --- |
| 启动器/设置页 WebP 图标显示（adaptive 前景 + legacy 图标） | 待测 | 待测 | 构建期由源 PNG 无损转 WebP，像素一致，资源名不变 |
| 文本注释等长空白剥离后全页面/7 语言加载与错误堆栈行列号 | 待测 | 待测 | acorn 精确识别、保留换行/列号/许可证注释 |
| Windows afterPack 剥离 `resources/assets` 注释后 EXE 启动/冒烟/WebGL | — | 待测 | 无 acorn 时自动跳过，不阻断构建 |
| i18n key 按英文译文分组排序后首屏/切换语言与译文完整性 | 待测 | 待测 | 集合与译文不变，仅索引重排 |
| v3.178 覆盖安装与版本号 195 | 待测 | 待测 | versionCode 195 / desktop 3.178.0 |

## v3.177 新增验收行（待真机执行）

| 场景 | Android 真机 | Windows 真机 | 备注 |
| --- | --- | --- | --- |
| 7 语言首屏共享 key 表 + 语言数组按序加载、切换语言与中文首屏懒加载 | 待测 | 待测 | document.write 首屏 / 动态 ensureKeys 切换 |
| 字体子集去 locl/liga 后横排中英文、标点与大字号阅读器显示 | 待测 | 待测 | cmap 仍覆盖全部界面文本，回退系统字体 |
| 原生库剥离符号节后启动、P2P/种子相关入口正常（无 UnsatisfiedLinkError） | 待测 | — | 仅删除非 ALLOC 的 .symtab/.strtab/.comment |
| v3.177 覆盖安装与版本号 194 | 待测 | 待测 | versionCode 194 / desktop 3.177.0 |

## v3.176 新增验收行（待真机执行）

| 场景 | Android 真机 | Windows 真机 | 备注 |
| --- | --- | --- | --- |
| Brotli 预压缩文本资源首次加载/刷新/语言懒加载与 `Content-Encoding: br` | 待测 | — | 无 `__brotli__` 标记的 CI APK 保持原内容 |
| 新食材分类：花椒/胡椒/酱料/黄油/牛油/鸡蛋/小米椒/鸡油菌等歧义与购物分组 | 待测 | 待测 | 分类器最长词优先 + 精确词表 + 后缀兜底 |
| 口味分类联动采购默认保质期（调料/干货 180 天、主食/蛋奶 14 天、蔬菜/水果 3 天、肉类/海鲜 2 天） | 待测 | 待测 | `MenuGrowth.shelfDaysFor` 复用 `shopCategory` |
| 字体子集裁剪后横排中英文、标点与字号显示正常 | 待测 | 待测 | 移除竖排/BASE 表，保留 kern/liga/locl/ccmp/mark/mkmk |
| Windows 移除 dxcompiler.dll 后 WebGL/Canvas/视频与界面正常 | — | 待测 | 保留 d3dcompiler_47/vk_swiftshader/ffmpeg |
| v3.176 覆盖安装与版本号 193 | 待测 | 待测 | versionCode 193 / desktop 3.176.0 |

## v3.175 新增验收行（待真机执行）

| 场景 | Android 真机 | Windows 真机 | 备注 |
| --- | --- | --- | --- |
| R8 收缩后 DEX 启动、桥接、ZXing 二维码/扫码与 enum 反射 | 待测 | — | 保留 com.dsh.menu/**、org.libtorrent4j/**、enum values/valueOf |
| 关闭 v1 签名的覆盖安装与升级（v3.174 → v3.175） | 待测 | — | minSdk 24，v2/v3 签名 |
| 仅 xxxhdpi + anydpi-v26 图标的桌面/启动器显示 | 待测 | — | 低密度 mipmap 已裁剪 |
| 9 个 Electron locale 界面与缺失语言回退英文 | — | 待测 | zh-CN/zh-TW/en-US/ja/ko/de/fr/es/ru |
| v3.175 覆盖安装与版本号 192 | 待测 | 待测 | versionCode 192 / desktop 3.175.0 |
## v3.172 新增验收行（待真机执行）

| 场景 | Android 真机 | Windows 真机 | 备注 |
| --- | --- | --- | --- |
| 书库文件夹扫描分块读取与 100+ 本批量静默入库 | 待测 | 待测 | 512KB 分块、150ms 进度、saveFileQuiet 不弹窗 |
| 5000 条目/200 本上限、符号链接跳过与超限提示 | 待测 | 待测 | 提前停止递归并清理暂存 |
| PDF 导入按钮防重入、渲染阶段取消与回调复位 | 待测 | 待测 | 取消按钮仅在渲染阶段显示 |
| Windows PDF 渲染 15 分钟超时保护与临时目录清理 | — | 待测 | 超时提示拆分/压缩后重试 |
| v3.172 覆盖安装与 7 语言扫描/取消提示 | 待测 | 待测 | versionCode 189 |

| v3.181 覆盖安装与更新验签 | 待测 | 待测 | versionCode 198，Ed25519 签名校验 |

| v3.182 覆盖安装与性能优化回归 | 待测 | 待测 | versionCode 199，搜索/库存/食材解析热路径优化 |

| v3.183 覆盖安装与搜索/备份回归 | 待测 | 待测 | versionCode 200，搜索缓存与备份结构化日志 |

| v3.184 覆盖安装、液态玻璃启动与 UI 美化 | 待测 | 待测 | versionCode 201，检查启动模式切换/预览/8 秒兜底、五档宽度浅色深色、低性能与减少动态效果 |
