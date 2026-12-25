# Menu · 菜单

一个**本地优先**的 Android / Windows 桌面双端菜品、菜单、采购和烹饪计时应用。界面是一个单文件 WebView 应用，外层使用原生 `WebView + LocalServer`，视频播放、SAF 文件夹选择、自定义铃声等能力通过 `AndroidBridge` 调用原生实现。

- 无需登录，不依赖云端
- 菜品、菜单、图片、视频和设置默认保存在本机
- 不接入广告 SDK、统计 SDK
- 纯原生 Android 外壳，无 AndroidX / Media3 / Gradle 依赖
- 支持 Android 7.0+（API 24），目标 Android 15（API 35）

> 当前源码版本：**3.163**（Android versionCode 180；Windows 桌面版 3.163.0）
>
> Release 安装包：[GitHub Releases](https://github.com/q1283301799-cloud/menu-app/releases)（v3.163：arm64 / armv7 / universal APK + Windows 便携 EXE + 源码包 + SHA-256 清单 + Release 说明）
>
> v3.163 升级：桌面端统一资源根目录：所有资源从 userData/media、userData/memos、系统下载目录统一迁入 userData/menu-app（images / videos / recipes / memos / downloads / backups / exports / fonts / books / music / pdfbooks / trash），首次启动自动迁移旧目录并保留冲突源文件；不再让自定义文件夹绕过根目录保存；二级分类目录：images 下分 recipes / diary / wall / drafts / trash / thumbs，videos 下分 recipes / diary / wall / drafts / trash，backups 下分 auto / manual；Android 成果墙/日记新图片写入 images/wall 与 images/diary，视频与图片目录统一由软件管理；manifest.json 与迁移审计：Android 与桌面均在 menu-app 根目录原子写入 schemaVersion=2 manifest（分类、二级目录、迁移 moved/conflicts/status），旧目录迁移计数与冲突记录可追溯，路径校验拒绝越界与非法文件名；软件内文件浏览器增强：设置 → 文件保存位置升级为可进入子目录的面包屑浏览器，支持搜索、按名称/大小/时间排序、图片/视频预览、重命名、移动、批量删除、复制路径、系统文件夹快捷打开、导出 ZIP；重命名/移动媒体自动同步菜品、步骤、日记、成果墙与草稿引用；统一回收站与清理中心：媒体管理新增“查看文件”定位与“大文件 Top 10”，文件浏览器删除媒体走媒体回收站并移除引用，其他文件移入 menu-app/trash/<分类>/ 并保留路径记录；删除前显示文件数与空间提示；Android 公共目录导出：新增 exportAppFolderZip 桥，可在软件内一键把任一分类或全部资源打包导出到 exports 并复制到公共“下载/MenuApp”目录（Android 10+ 走 MediaStore），同时保留软件内浏览兜底；备份/恢复结构增强：Android 与桌面迁移包 manifest 增加 storageManifest 与文件 SHA-256 校验，排除 .tmp/.part、.thumbs、images/thumbs、根 manifest 与重复 memos 子树；保留文件夹结构与旧目录兼容；存储位置信息升级：容量总览补充实际根目录、最后扫描时间、manifest 版本与迁移完成状态，各分类展示文件数与占用；新增桌面统一目录行为测试、无头文件浏览器回归与 Java 探针测试。
>
> 最新安装包与 SHA-256 见 GitHub Release v3.163；历史版本哈希见历史 Release 与 `release/README.md`。
## 截图

Windows 桌面版（宽屏排版）：

![Windows 桌面版](docs/screenshots/desktop-tools.png)

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/home.png" width="220" alt="菜品首页"><br><sub>菜品</sub></td>
    <td align="center"><img src="docs/screenshots/meals.png" width="220" alt="随机三餐"><br><sub>随机三餐</sub></td>
    <td align="center"><img src="docs/screenshots/week.png" width="220" alt="随机周计划"><br><sub>周计划</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/timer.png" width="220" alt="多计时器"><br><sub>计时 / 多计时器</sub></td>
    <td align="center"><img src="docs/screenshots/memo.png" width="220" alt="备忘录"><br><sub>备忘录</sub></td>
    <td align="center"><img src="docs/screenshots/data.png" width="220" alt="数据与备份"><br><sub>数据 / 备份</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/tools.png" width="220" alt="工具"><br><sub>工具 / 多线程下载</sub></td>
    <td align="center" colspan="2"><img src="docs/screenshots/terms.png" width="220" alt="使用守则"><br><sub>首次安装 / 更新同意</sub></td>
  </tr>
</table>

## 功能

### 菜品与菜单
- 菜品增删改查、分类、标签、评分、收藏、图片、步骤、食材
- **饮品库**（菜品页子选项）：输入 8–14 位条形码或拍照识别条码，经 Open Food Facts 自动填充名称/品牌/规格/每 100 mL 营养；也可手动添加，分「成品饮料」「自制饮料」（自制可记配方），支持搜索、筛选、整瓶热量换算，并纳入备份与局域网/WebDAV 同步
- 三餐计划、周计划、购物清单
- 菜品库 JSON 导入/导出、菜单导出
- 本地日志、数据统计、旧数据自动迁移

### 随机菜单
- 自定义**总餐品数**（1–20 道）
- 每个分类可设置**权重**（0–100），按权重分配分类配额
- 分类菜品不足时自动补到其他分类，最后从全池补足总道数
- 生成结果可一键加入早餐/午餐/晚餐，加入时自动去重

### 随机三餐与周计划
- 三餐页可设置**今日总数**，以及早餐/午餐/晚餐各自数量
- 周计划页可设置**单日总数**，以及每天三餐各自数量
- 两处都可以调整分类权重；总数必须等于三餐数量之和
- 生成时同一顿饭内不重复，三餐之间也尽量避免重复
- 周计划按当前周（周一至周日）生成，覆盖前会确认

### 图片磁盘存储 / 图片教程
- 图片通过系统选择器上传，直接保存到 App 私有图片目录
- 页面只保存图片 URL，不把大图 base64 塞进 localStorage
- 菜品可上传多张图片：第一张作为封面，其余在详情中作为**图文教程**
- 缩略图上的「改名」可修改文件名
- 缩略图上的「目录」可修改图片保存文件夹（图片地址随 URL 更新）
- 旧版 base64 图片启动时自动迁移到磁盘

### 忌口与过敏原
- 数据页可设置过敏原和忌口/不吃清单
- 菜品含匹配食材时，菜品卡和详情显示 ⚠ 提示
- 购物页顶部汇总本次菜单命中的忌口/过敏原
- 仅按食材名称做文本匹配，不能替代配料表或医生建议

### 家庭档案
- 数据页可添加爸爸/妈妈/孩子等成员
- 每个成员独立设置过敏原与忌口
- 菜品详情、做饭模式、购物清单分别按成员提醒
- 只按食材名称匹配，不替代医生建议

### 做饭模式 / 做饭历史
- 菜品详情点「开始做饭」进入全屏逐步模式
- 步骤支持配图、上一步/下一步、份量 1–20 人份换算
- 详情页可直接把 2 人份改 4 人份，食材自动翻倍
- 单位统一：1000g→1kg、1000ml→1L，保留个/勺/适量
- 每步可启动 1/3/5/10 分钟计时，结束震动/提示音
- 尽量保持屏幕常亮
- 完成后自动增加做饭次数、最近做饭日期，并写入历史
- 数据页可查看/清空最近 300 条做饭历史

### 备忘录
- 新建/编辑/预览/删除备忘，列表按更新时间排序
- 支持标题/正文实时搜索，输入后 150ms 过滤
- 支持置顶（📌），置顶备忘排在最前
- 卡片预览只渲染前 800 字，长备忘列表更流畅
- 每条备忘可自定义**文件名**（默认 `.md`，也支持 `.txt`）
- 可选择系统 SAF 文件夹作为**保存地址**，保存结果路径显示在卡片上
- 工具栏：加粗、斜体、H1/H2、列表、待办、引用、分割线
- 文字大小：小字 / 标准 / 大字 / 特大；六种文字颜色
- 支持 Markdown 快捷语法，编辑时实时预览
- 短按备忘内容可打开完整阅读视图
- **删除需要两次确认**，同时删除已写入磁盘的文件；磁盘删除失败时不会移除备忘
- 支持复制已保存地址

### 数据健康检查
- 自动检查书库正文缺失、孤立正文、存储用量、配额和错误历史
- 一键修复：删除孤立正文、标记缺失正文书籍
- 启动后静默自检

### 稳定性保护
- 恢复备份、移除书籍、导入书库包、删除备忘前自动创建快照，最多 3 份
- 设置 → 数据可「回滚最近快照」
- Android 内存压力（onTrimMemory/onLowMemory）时立即保存并切流畅优先
- PDF 单页渲染失败生成占位图，不整本中止
- 导入前检查 ZIP 文件头、存储配额，小书籍写入后校验正文
- 主线程长任务超过 1.5 秒自动切流畅优先

### 构建信息
- 设置 → 数据 → 构建信息显示版本、包名、SDK、Build-Tools、JDK
- 明确标注不使用 Android Studio / Gradle，使用 aapt2 → javac → d8 → zipalign → apksigner 命令行构建

### 首次安装语言选择
- 只在全新安装且未保存语言时弹出
- 自动读取系统语言并推荐
- 点击语言即时预览，确认后保存，后续启动不再弹窗
- 支持跟随系统；设置 → 通用仍可修改
- Android 13+ 同步 LocaleManager 应用语言

### 守则与更新日志
- 守则弹窗内展示当前版本更新摘要
- 设置 → 关于：独立查看用户守则和完整更新日志
- 守则与更新日志随 APK 内嵌，不依赖云端
- `scripts/verify-release.ps1` 校验版本/CHANGELOG/APP_CHANGELOG/入口一致性

### 属性测试
- 设置 → 关于 → 属性测试
- 历史 BUG 固化为 463 项不变量，本地毫秒级运行
- 覆盖 XSS、编码、文件名、PDF 页码、气压、GPX、版本日志等
- 文档：`docs/INVARIANTS.md`

### 体重与 BMI
- 按家庭成员记录身高、体重
- 中国成人 BMI 分类
- 7 天 / 30 天 / 全部趋势图 + 7 日滑动平均
- 累计变化、周均、最高/最低
- 独立 JSON 导出/导入、自定义保存文件夹、自动备份
- BMI 仅作参考，不替代医疗建议

### 厨房计量换算
- 水、面粉、糖、油、盐、大米、牛奶
- 克/千克/毫升/升/杯/大匙/茶匙/盎司互转

### 并行调度 / 饮食统计
- 2–8 道菜双灶并行时间轴，切后台后按绝对时间恢复
- 完成后自动写入做饭历史并累计菜品做饭次数
- 周/月/季/年饮食统计和 CSV 导出

### Windows 桌面版（Electron）
- 源码位于 `desktop/`，与 Android 端共用同一套 `android/app/assets` 界面
- 使用 Electron `portable` 打包为单文件便携 EXE（x64，Windows 10/11）
- 图片、视频、备份、备忘录、WebDAV、硬件信息、多语言与检查更新等通过桌面桥接实现
- 数据保存在 `%APPDATA%\menu-app-desktop`（便携版由 Electron 按产品名管理用户目录）

### 设备同步
- 设备 ID + WebDAV 快照上传/合并下载
- 加密复用 PBKDF2 + AES-GCM
- 当前为手动快照合并，不含局域网自动同步

### 内存与缓存 / 自定义下载
- 显示已用/可用内存、本 App 占用、App 堆、缓存和可用存储
- 清理本 App 缓存、WebView 缓存和临时视频/下载缓存
- **不会删除**菜品、图片原文件、视频原文件、备忘录或备份
- Android 不允许安全强制清理其他 App 的 RAM，页面会明确说明限制
- 自定义下载：URL + 自定义文件名 + 可选 SAF 保存目录
- **多线程分段下载**：可选 1/2/4/6/8 线程，基于 HTTP Range 并发拉取
- 自动探测 `Content-Length` / `Content-Range`；服务器不支持分段时自动回退单线程
- 实时进度、速度、取消下载；分段失败自动回退
- 未选目录时保存到 App 的 `Downloads/menu-downloads`，支持打开目录
- 多线程不保证一定更快，取决于服务器限速和网络质量
- **内置 P2P 下载引擎**：libtorrent4j 2.1.0-39
- 支持磁力链接和 `.torrent` 种子
- 通过 Tracker / DHT 获取 Peer，下载文件保存到 App 的 `Downloads/menu-p2p`
- 显示百分比、速度、连接数、已下载/总大小
- 支持取消 P2P 任务
- 支持 arm64-v8a 和 armeabi-v7a
- P2P 使用前台服务和通知栏进度，切后台/锁屏时尽量保持任务
- 通知栏支持查看进度和取消；Activity 被系统回收时服务仍可继续
- P2P 首次使用会显示 IP/合法性提示
- P2P 期间会与 Peer/Tracker 建立连接，可能上传少量分片；请只下载你有权获取的内容

### 菜谱书阅读库
- 菜品首页有独立「菜谱书库」快捷卡片，显示已导入数量和最近一本书
- 点击卡片打开全屏书库，不进入设置数据页
- 数据页「菜谱书」导入 TXT / Markdown / JSON / DOCX / EPUB / ODT / RTF / HTML
- PDF 使用独立「添加 PDF（图片阅读）」：Android 原生 PdfRenderer 逐页渲染为图片，中文不会乱码，也不需要 OCR
- **只保存提取后的正文 / PDF 页面图片供本地阅读，不再自动拆分成菜品**
- 旧版 `.doc` 请先另存为 `.docx`
- 二进制格式（DOCX/EPUB 等）会保存提取后的 `.txt` 副本，PDF 保存逐页 JPEG，原文件不写入书库
- 移除书籍时同步删除 SAF 文件夹/下载目录中的 `.txt` 副本；PDF 额外删除页面图片
- 正文存放在 IndexedDB，书籍列表和大文本不占用 localStorage
- 支持字号 14–28、纸白 / 米黄 / 夜间阅读背景
- 支持「翻页」和「滚动」两种阅读模式
- 翻页模式支持上一页 / 下一页、左右滑动和键盘方向键
- 可选择 SAF 文件夹作为菜谱书原文存放位置
- 未选择时保存到系统下载目录
- 「打包导出」把书籍元数据和正文写成 `.json` 菜谱书库包
- 「导入菜谱书库」合并书籍正文，不自动生成菜品
- 旧版拆出的菜品会保留，不会自动删除
- PDF 走原生 PdfRenderer 图片阅读；EPUB/DOCX/ODT 使用内置 ZIP + XML 解析，全部离线处理

### 顶部导航 / 设置
- 主导航 8 项：菜品、摇菜、三餐、周计划、购物、计时、备忘、工具
- 数据、外观已集成到全局右上角齿轮设置，不再占主导航
- 手机自适应多行网格，宽屏单行
- 顶部可收起/展开，收起后保留当前页面内容
- 图钉按钮开启后，选项卡固定在顶部（sticky）
- 长按选项卡约 0.5 秒可拖动排序
- 排序、收起和固定状态持久化，重新打开 App 后恢复
- 页面滚动超过 360px 显示「返回顶部」按钮
- 设置分为「通用 / 外观 / 数据」三个标签

### 工具二级标签 / 设置 / 硬件信息
- 工具页顶部固定标签：全部、设备、网络、实用、音乐
- 全局右上角齿轮打开设置
- 设置内包含「通用 / 外观 / 数据」，原来的数据页和外观页已迁移
- 「设备」标签新增本机硬件信息：厂商、型号、Android 版本、ABI、CPU 核数、内存、存储、屏幕、电池、WebView、传感器
- 硬件信息只在本机读取，不上传
- 设置中包含直达本项目的 GitHub 图标链接

### 工具：指南针 / 高度仪 / 计算器
- 指南针使用加速度计 + 磁力计，显示方位角、方向和指针
- 高度仪使用 GPS 海拔，同时请求 GPS + 网络定位、最近定位和 A-GPS 辅助，加快首次出结果
- 显示海拔、精度、定位来源、卫星数量、预计等待时间和进度条
- 根据卫星数动态估算 3–60 秒等待范围
- 室内没有数据会提示，离开工具页或切后台自动停止定位
- 计算器支持加减乘除、括号、退格和清空
- 计算器使用自写解析器，不使用 eval，除零/格式错误会提示
- 离开工具页或 App 切后台会自动停止指南针和定位，减少耗电
- 指南针在磁力计精度低时提示画 8 字校准
- 高度仪显示定位时间戳，首次出结果后进度条到 100%，避免误读旧数据

### 背景音乐播放器
- 内置音乐已从 APK 移除，避免安装包过大
- 音乐包 `MenuApp-Music-10Tracks.zip` 单独下载，解压后用「选择音乐文件夹」导入
- 10 首原创编曲：晨光、炊烟、山雨、归途、星夜、春风、夏日、秋叶、冬雪、长夜
- 40 秒、44.1kHz/48kbps MP3，10 首合计约 2.4MB
- 音频为项目原创合成，不使用《舌尖上的中国》或任何第三方版权音乐
- 支持上一首/下一首、播放/暂停、音量
- 左划曲目可置顶或删除；内置曲目不可删除，本地曲目会同时删除音频数据
- 置顶顺序持久化，顺序/随机播放都遵循列表顺序
- 支持顺序播放 / 随机播放；随机模式避免连续重复
- 支持单曲循环 / 列表循环，列表循环最后一首后回到第一首
- Android 内置音乐优先使用原生 MediaPlayer 播放，失败时回退 WebView HTMLAudio
- 原生播放支持播放/暂停/继续、音量、循环，减少 WebView 音频兼容问题
- 支持添加本地 MP3 / M4A / WAV 等音频
- 支持选择音乐文件夹，自动扫描并导入 MP3/M4A/AAC/WAV/OGG/FLAC
- 导入文件复制到 App 私有目录，通过本地媒体服务播放
- 不经过第三方服务器；超过 30MB 的单个文件会跳过
- 可选择 SAF 文件夹作为音乐原文件保存目录
- 自定义音频数据保存在 IndexedDB，metadata 保存在本机
- 用于生成内置曲目的脚本在 `tools/compose_music.py`
- 全局悬浮唱片：可拖动、点击暂停/播放，播放时唱片旋转，位置会保存
- 悬浮唱片可隐藏，工具页可重新显示
- 支持 15/30/60/90 分钟睡眠定时，到点自动暂停
- 支持 MediaSession 元数据和锁屏/通知栏播放控制（取决于系统 WebView）
- 不是后台服务，App 被系统回收时播放会停止

### 家庭库存与保质期
- 购物页可添加食材库存、数量和保质期
- 显示已过期、临期（3 天内）和正常状态
- 购物清单会标注「家中已有」，不会自动删除
- 库存数据只保存在本机

### 购物分组、预算与搜索
- 购物清单按蔬菜/水果、肉类/海鲜、调料/干货、主食/蛋奶分组
- 每项可填价格，自动计算合计并与预算比较
- 支持复制/系统分享分组购物文本
- 菜品库支持按食材、耗时、难度、评分、收藏筛选

### 背景与外观
- 独立选项卡：背景图、透明度、模糊度、深色/浅色
- 背景图只保存在本机，不上传
- 外观设置持久化，重新打开 App 后恢复
- 外观页「图片墙」收集菜品图片和背景图，可预览、单张保存、全部保存
- 图片墙可自定义 SAF 保存文件夹；未选择时保存到系统下载目录
- 字体：内置思源黑体、思源宋体、霞鹜文楷（SIL OFL 免费商用）
- 支持选择字体文件夹，自动读取 TTF/OTF/WOFF/WOFF2，打开外观页时每 6 秒刷新
- 自定义字体复制到 App 私有目录，选择后重启保留
- 字体许可证见 [`docs/FONTS.md`](docs/FONTS.md)

### 语言切换
- 语言入口已迁移到工具页右上角齿轮设置
- 可选：简体中文、English、日本語、한국어、Español、Français、Deutsch、Русский
- 语言切换会立即恢复/应用主要界面文案
- 非中文语言目前覆盖导航、工具、设置和硬件信息标题；深层页面仍会保留部分中文
- 数据内容（菜名、备忘正文）不会被翻译

### 稳定性与崩溃防护
- 前端全局 `error` / `unhandledrejection` 兜底，异常时显示恢复面板
- 恢复面板支持重新加载、清理缓存重启、查看日志
- localStorage 滚动备份 `menu-app-v6.bak`，主数据损坏时自动恢复
- 损坏的原始数据保留在 `menu-app-v6.corrupt`，不会被静默覆盖
- 原生未捕获异常写入 `last-crash.txt`，下次启动显示崩溃日志并可复制
- WebView 渲染进程崩溃自动重建；连续异常时提示重启或退出
- 下载分段失败自动回退单线程，取消时主动断开连接

### 多计时器 + 循环响铃
- 主计时器之外可添加多个额外计时器，同时运行
- 每个计时器可单独暂停、继续、删除
- 到点后底部出现响铃条，循环播放，直到用户点「停止铃声」
- 多个计时器先后结束会合并显示
- 支持系统闹钟铃声或自定义音频文件（MP3 / OGG / WAV / M4A 等）

### 视频、图片与备份
- 视频/图片通过系统选择器导入，以文件形式保存在 App 私有外部目录，不占 localStorage
- 大视频导入前检查剩余空间，流式复制并显示进度，可取消；复制后校验字节数
- 视频存储信息显示数量、总大小和可用空间
- 大于 1GB 的视频跳过额外备份目录，避免双倍占用
- 切后台自动暂停视频
- 数据页支持「完整备份（含书库/音乐）」，包含菜品、菜单、备忘、书库正文、自定义音乐、忌口、库存和做饭历史
- 完整备份可恢复；恢复前会二次确认，恢复完成后自动重新加载
- 完整备份不包含 P2P 下载文件和视频原文件

### WebDAV 加密备份
- 在数据页填写自己的 WebDAV 目录、用户名和密码
- 备份在本地用 PBKDF2 + AES-GCM 密码加密后上传
- 密码不保存；忘记密码无法恢复
- 上传/下载通过原生 HTTP，不经过第三方服务器
- 恢复前二次确认，恢复后重新加载
- 支持合并到完整备份中的菜品、书库、音乐、库存、家庭档案等
- 页面只保存媒体 URL；本地 HTTP 服务支持 Range，可拖动视频进度
- 图片可改文件名、改保存子目录
- 导出/备份可选择 SAF 文件夹，结果持久化
- 可额外选择视频备份文件夹，导入视频时复制一份

### 使用守则门禁
- 首次安装和每次版本更新后弹出《使用守则与隐私声明》
- 必须勾选并同意后才能初始化应用
- 不同意可通过原生 `exitApp()` 退出

## 下载安装

1. 下载 [GitHub Releases](https://github.com/q1283301799-cloud/menu-app/releases) 中的 `menu-v*-arm64.apk` / `MenuApp-*-portable-x64.exe`（或 `release/` 目录内的同版安装包）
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
  -VersionCode 26 `
  -VersionName "3.5"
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
  -VersionCode 26 `
  -VersionName "3.5"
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
│  ├─ menu-v3.104-arm64.apk / armv7 / universal（随 Release 发布，源码包不含）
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

- 数据默认保存在本机，不主动上传开发者服务器；不接入广告/统计/崩溃上报 SDK
- 不申请通讯录、相机、读取全部照片/视频/文件的存储权限；相册优先使用 Android 13+ 系统 Photo Picker，文件由 SAF 选择
- 权限按功能最小化声明并仅在对应功能触发时请求：`INTERNET`（127.0.0.1 本地页面、局域网同步、用户主动触发的 WebDAV/更新检查）、`ACCESS_FINE_LOCATION`/`ACCESS_COARSE_LOCATION`（海拔工具，可选）、`RECORD_AUDIO`（语音操作，可选）、`POST_NOTIFICATIONS`（计时器/提醒通知）、`FOREGROUND_SERVICE` 相关（厨房调度、P2P 传输与原生计时器）、`REQUEST_INSTALL_PACKAGES`（仅 APK 更新安装）、`RECEIVE_BOOT_COMPLETED`（重启后恢复提醒）
- 已关闭 Android 系统云备份与设备迁移（`allowBackup="false"` + `dataExtractionRules`），OCR 密钥等本机数据不会进入系统云备份；备份/迁移请使用应用内导出
- 为兼容局域网 WebDAV/同步与本地 HTTP 服务，允许明文 HTTP；仅建议在可信局域网使用
- 备份/导出仅写入用户通过 SAF 选择的目录；卸载或清除应用数据会删除本地数据，请自行备份

完整说明见 [`docs/PRIVACY.md`](docs/PRIVACY.md) 和 [`docs/TERMS.md`](docs/TERMS.md)。

## 已知限制

- 主计时器与多计时器已同步到原生前台计时服务并持久化，进程被杀后通知仍继续计时，重新打开会恢复剩余时间；完成提示音依赖系统通知权限与 WebView 在前台/后台的实际行为
- App 内图片和视频默认保存到磁盘，localStorage 只保存 URL；浏览器环境仍可能使用 base64 图片
- 旧版 base64 图片/视频会在启动时迁移到 App 私有目录
- 导出的菜品库 JSON 包含图片/视频 URL，不包含媒体文件本身；换设备需同时迁移媒体目录
- 随机三餐/周计划使用同一套分类权重，分类菜品不足时会少于设定总数并提示
- 当前仓库主要在无真机环境下完成编译、浏览器和桥接流程验证；真机安装、SAF、图片/铃声听感欢迎通过 Issue 反馈
- 不包含图片压缩、视频压缩、通知进度、Media3/ExoPlayer、原生 AlarmManager

## 版本记录

见 [`CHANGELOG.md`](CHANGELOG.md)。

## 贡献 / 安全 / 许可证

- 贡献指南：[`CONTRIBUTING.md`](CONTRIBUTING.md)
- 安全问题：[`SECURITY.md`](SECURITY.md)
- 许可证：[MIT](LICENSE)

> 本项目按现状提供，不构成食品安全、医疗或营养建议。烹饪安全、食材过敏原和计时结果请自行判断。




































































































































