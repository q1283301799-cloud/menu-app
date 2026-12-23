'use strict';
/* v3.152 拆分自 app-core.js：基础人工字典 EN / 7 语言基础层 / 自动字典合并 / DOM 翻译与 applyLanguage（加载在 app-core 之前） */
/* =========================================================
   English (Beta) language layer
   ========================================================= */
const EN = {
  '存储容量总览':'Storage overview',
  '刷新统计':'Refresh',
  '按数据类型分别显示总占用容量；业务数据为本地数据库大小，图片/视频/文档等为磁盘实际文件大小。':'Shows total size by data type. App data is the local database size; media sizes are actual files on disk.',
  '正在统计…':'Calculating…',
  '业务数据（菜品/库存/备忘等）':'App data (dishes / pantry / memos)',
  '图片（菜品/日记/成果墙）':'Images (dishes / diary / wall)',
  '视频':'Video',
  '书籍 / PDF':'Books / PDF',
  '备忘录文件':'Memo files',
  '音乐 / 音频':'Music / Audio',
  '字体':'Fonts',
  '文档':'Documents',
  '迁移回退文件':'Migrated fallback files',
  '其他文件':'Other files',
  '菜单':'Menu',
  'MENU · 使用前必读':'MENU · PLEASE READ',
  '使用守则与隐私声明':'Terms of Use & Privacy',
  '当前版本':'Current version',
  '欢迎使用「菜单」。在开始使用前，请完整阅读并同意以下守则与声明。不同意将无法进入应用。':'Welcome to Menu. Please read and agree to these terms before using the app.',
  '一、使用守则':'1. Terms of Use',
  '本应用用于个人菜品、菜单、购物清单和烹饪计时的记录与管理。':'This app manages personal recipes, menus, shopping lists and cooking timers.',
  '不得利用本应用制作、存储、传播违法、侵权、暴力、色情、诈骗或其他不当内容。':'Do not use this app for illegal, infringing, violent, sexual or fraudulent content.',
  '你导入的图片、视频、文字和音频必须是你有权使用的素材；因素材侵权产生的责任由你自行承担。':'Only import media you have the right to use. You are responsible for infringement.',
  '不得对本应用进行逆向工程、破解、恶意篡改，或以自动化方式批量抓取、攻击本应用。':'Do not crack, maliciously modify or attack this app.',
  '请遵守你所在地区的法律法规以及所在平台的账号与内容规范。':'Follow local laws and platform rules.',
  '二、数据与隐私':'2. Data & Privacy',
  '菜品、菜单、图片、视频、计时器设置等数据默认保存在本机，不会主动上传到开发者服务器。':'Data is stored on this device and is not uploaded to the developer server.',
  '本应用不接入广告 SDK、统计 SDK，不收集通讯录、定位、相机或麦克风权限；图片/视频通过系统文件选择器由你主动授权。':'No ads or analytics SDKs. No contacts, location, camera or microphone access.',
  '视频保存在 App 的私有外部目录；备份和导出只会写入你手动选择的文件夹。':'Media is stored in the app private folder; backups go only to folders you choose.',
  '卸载 App、清除应用数据或清除 WebView 存储会删除本地菜品、图片、视频和设置，请自行保留备份。':'Uninstalling or clearing data removes local data. Keep your own backups.',
  '导出的 JSON 备份可能包含菜品文字和图片 base64；分享备份前请自行检查是否包含敏感信息。':'Exported JSON may contain text and image data. Check before sharing.',
  '三、免责声明':'3. Disclaimer',
  '菜品步骤、食材用量、营养信息和计时结果仅供参考，不构成医疗、营养或食品安全建议。':'Recipe information is for reference only, not medical, nutrition or food-safety advice.',
  '食材新鲜度、过敏原、生熟程度、用火用电安全由你自行判断并负责；烹饪时请勿完全依赖本应用。':'You are responsible for food safety and cooking safety. Do not rely solely on this app.',
  '计时器依赖系统、WebView 和当前运行环境，可能被省电策略、锁屏或后台限制延迟；重要烹饪请同时使用独立计时器。':'Timers may be delayed by system restrictions. Use a separate timer for important cooking.',
  '因误删、设备损坏、备份失败、系统升级、卸载或其他不可控原因造成的数据丢失或损失，开发者不承担间接或连带责任。':'The developer is not liable for data loss from deletion, device failure, updates or uninstalling.',
  '在法律允许的最大范围内，使用本应用产生的一切风险由使用者自行承担。':'To the maximum extent permitted by law, you use this app at your own risk.',
  '四、更新与同意':'4. Updates & Consent',
  '本守则可能随版本更新调整。首次安装以及每次版本更新后，应用都会再次展示本页，只有点击「同意并继续」后才能使用。点击「不同意并退出」将关闭应用。':'These terms may change. They are shown on first install and after each update. Agree to continue.',
  '我已阅读并同意《使用守则与隐私声明》，理解数据保存在本机、计时器可能受系统限制。':'I have read and agree to the Terms & Privacy. I understand data is local and timers may be restricted.',
  '必须同意本守则才能使用应用。你可以关闭应用后再次打开。':'You must agree to use the app. You can close and reopen it later.',
  '不同意并退出':'Decline & Exit',
  '同意并继续':'Agree & Continue',
  '菜品':'Recipes',
  '摇菜':'Random',
  '三餐':'Meals',
  '周计划':'Week',
  '购物':'Shopping',
  '计时':'Timer',
  '备忘':'Notes',
  '工具':'Tools',
  '数据':'Data',
  '分类（不选＝全部）':'Categories (none = all)',
  '总餐品数':'Total dishes',
  '1–20 道':'1–20 dishes',
  '品类权重':'Category weights',
  '平均':'Average',
  '只摇收藏':'Favorites only',
  '避开最近吃过':'Avoid recent dishes',
  '生成随机菜单':'Generate random menu',
  '随机一天':'Random day',
  '随机三餐':'Random meals',
  '生成今日':'Generate today',
  '今日总数':'Today total',
  '早餐':'Breakfast',
  '午餐':'Lunch',
  '晚餐':'Dinner',
  '随机周计划':'Random week plan',
  '生成整周':'Generate week',
  '单日总数':'Daily total',
  '开始':'Start',
  '暂停':'Pause',
  '重置':'Reset',
  '＋ 新建':'＋ New',
  '备忘录':'Notes',
  '选择保存目录':'Choose save folder',
  '清除':'Clear',
  '内存与缓存':'Memory & cache',
  '已用内存':'Used RAM',
  '可用内存':'Available RAM',
  '本应用占用':'App memory',
  '缓存 / 临时文件':'Cache / temp',
  '可用存储':'Free storage',
  'App 堆内存':'App heap',
  '清理缓存':'Clear cache',
  '自定义下载':'Custom download',
  '下载地址':'Download URL',
  '文件名':'File name',
  '打开目录':'Open folder',
  '开始下载':'Start download',
  '偏好设置':'Preferences',
  '开启动画效果':'Enable animations',
  '记录调试日志（debug/info）':'Enable debug logs',
  '日志保留天数':'Log retention (days)',
  '高危操作二次确认':'Confirm dangerous actions',
  '界面语言':'Language',
  '数据概览':'Overview',
  '自动备份':'Auto backup',
  '立即备份':'Backup now',
  '查看版本':'History',
  '尚未备份':'No backup yet',
  '菜品库导出':'Export recipes',
  '导出文件名':'Export filename',
  '导出目录':'Export folder',
  '导出菜品库':'Export recipes',
  '导入':'Import',
  '视频存储':'Video storage',
  '报错日志':'Logs',
  '复制':'Copy',
  '下载':'Download',
  '暂无日志':'No logs',
  '⏰ 计时结束':'⏰ Timer finished',
  '停止铃声':'Stop alarm',
  '修改图片':'Edit image',
  '取消':'Cancel',
  '保存':'Save',
  '编辑':'Edit',
  '删除':'Delete',
  '保存文件':'Save file',
  '预览':'Preview',
  '复制地址':'Copy path',
  '关闭':'Close',
  '刷新':'Refresh',
  '正在读取下载目录…':'Reading download folder…',
  '正在读取备忘录保存目录…':'Reading notes folder…',
  '正在读取视频目录…':'Reading video folder…',
  '菜品 · 摇菜 · 三餐 · 周计划 · 购物 · 计时 · 备忘 · 工具':'Recipes · Random · Meals · Week · Shopping · Timer · Notes · Tools',
  '菜谱书':'Recipe books',
  '导入书籍':'Import book',
  '打包导出':'Export package',
  '导入菜谱包':'Import package',
  '选择存放位置':'Choose storage',
  '还没有导入菜谱书':'No recipe books yet',
  '移除本书和菜品':'Remove book and recipes',
  '导入菜谱书':'Import recipe book',
  '默认分类（无法自动判断时）':'Default category (when auto-detect fails)',
  '自动判断':'Auto-detect',
  '下载线程':'Connections',
  '1 线程（兼容）':'1 connection (compatible)',
  '2 线程':'2 connections',
  '4 线程（推荐）':'4 connections (recommended)',
  '6 线程':'6 connections',
  '8 线程（最快）':'8 connections (fastest)',
  '取消下载':'Cancel download',
  '准备下载…':'Preparing…',
  '下载中…':'Downloading…',
  '取消中…':'Cancelling…',
  '未分类':'Uncategorized',
  /* v3.147 饮品库 / 搭配饮品 / 饮品摄入 EN 基础字典 */
  '每100ml：{kcal} kcal · 蛋白 {protein} g · 脂肪 {fat} g · 碳水 {carbs} g · 糖 {sugar} g · 钠 {sodium} mg':'Per 100 ml: {kcal} kcal · protein {protein} g · fat {fat} g · carbs {carbs} g · sugar {sugar} g · sodium {sodium} mg',
  '饮品摄入（来自饮品库「喝一杯」记录）：今日 {c} 杯 · {k} kcal · 糖 {s} g ｜ 近 7 天 {w} 杯 · {wk} kcal · 糖 {ws} g':'Drink intake (logged via "Log a drink"): today {c} drinks · {k} kcal · sugar {s} g | last 7 days {w} drinks · {wk} kcal · sugar {ws} g',
  '每100ml：{kcal} kcal · 蛋白 {protein} g · 脂肪 {fat} g · 碳水 {carbs} g · 钠 {sodium} mg':'Per 100 ml: {kcal} kcal · protein {protein} g · fat {fat} g · carbs {carbs} g · sodium {sodium} mg',
  '未从图片中识别出条形码：请让条形码清晰、完整、竖直并尽量占满画面中部后重拍；已连续 {n} 次未识别，建议改用手动输入条码或手动添加。':'No barcode found in the image. Keep the barcode clear, complete and upright, filling the middle of the frame, then retake. Failed {n} time(s) in a row — enter the barcode manually or add the drink by hand.',
  '饮品摄入：还没有「喝一杯」记录。在「菜品 → 饮品库」或三餐页「搭配饮品」点「喝一杯」后会在这里汇总今日与近 7 天的热量和糖分。':'Drink intake: no drinks logged yet. Tap "Log a drink" in Dishes → Drink library or on the Dishes plan card to see today and last-7-days energy and sugar here.',
  '已从 Open Food Facts 按条形码 {code} 查询到「{name}」，已预填，请核对规格与营养后保存。':'Found "{name}" on Open Food Facts for barcode {code}; prefilled. Check volume and nutrition, then save.',
  'Open Food Facts 未收录条码 {code}：已预填条形码，请手动补全名称与营养信息后保存。':'Open Food Facts has no entry for barcode {code}; barcode prefilled. Complete name and nutrition manually, then save.',
  '已从 Open Food Facts 填充：{info}。请核对包装规格与每 100ml 营养后保存。':'Prefilled from Open Food Facts: {info}. Check volume and nutrition per 100 ml, then save.',
  '已记入饮品摄入：{name} {ml} ml（约 {kcal} kcal · 糖 {sugar} g）':'Drink intake logged: {name} {ml} ml (≈ {kcal} kcal · sugar {sugar} g)',
  'Open Food Facts 未收录条码 {code}：请手动补全名称与营养信息后保存。':'Open Food Facts has no entry for barcode {code}: complete name and nutrition manually, then save.',
  '识别到 {fmt} 码「{code}」：不是 8-14 位商品条码，请改用手动添加。':'Detected a {fmt} code "{code}", which is not an 8-14 digit retail barcode. Please add the drink manually.',
  '饮品库还是空的：输入条形码后点「条码添加」或「拍照识别」，也可以点「＋ 手动添加」。':'Your drink library is empty. Enter a barcode and tap "Barcode add" or "Scan photo", or tap "+ Add manually".',
  '推荐：{name}（{type}）· {desc} · 适合{period}':'Suggested: {name} ({type}) · {desc} · good for {period}',
  '图片识别失败：{err}。请手动输入条码后点「条码添加」，或直接手动添加。':'Image recognition failed: {err}. Enter the barcode manually and tap "Barcode add", or add the drink by hand.',
  '如 柠檬 1 个榨汁 + 气泡水 300ml + 蜂蜜 10g，加冰摇匀':'e.g. juice of 1 lemon + 300 ml sparkling water + 10 g honey, stir with ice',
  '已从 Open Food Facts 搜索「{q}」填入：请核对后保存。':'Filled from the Open Food Facts search for "{q}": check the details, then save.',
  '已识别条形码：{code}（{engine}），正在查询商品信息…':'Barcode found: {code} ({engine}); looking up the product…',
  '条码查询失败（{err}）：已预填条形码，可直接手动填写后保存。':'Barcode lookup failed ({err}); the barcode is prefilled — fill in the rest manually and save.',
  '条形码 {code} 已在饮品库中：{name}，已打开编辑。':'Barcode {code} is already in your library: {name} — opened for editing.',
  '封面图片 URL 需以 http(s):// 开头（可留空）':'Cover image URL must start with http(s):// (or leave it empty)',
  '共 {n} 条，仅显示最近 {m} 条，请用搜索缩小范围。':'{n} items in total, showing the latest {m}. Use search to narrow down.',
  '带 * 为必填；条形码、规格与营养信息可按包装填写或留空。':'Fields marked * are required; barcode, volume and nutrition are optional.',
  '配方 / 做法（自制饮料填写配料、比例、步骤；成品可留空）':'Recipe / method (ingredients, ratios, steps for homemade drinks; optional for packaged)',
  '未找到「{q}」相关的成品饮料，可换个关键词或手动添加。':'No packaged drinks found for "{q}". Try another keyword or add manually.',
  '已找到 {n} 款成品饮料，点「填入」打开预填编辑器。':'Found {n} packaged drinks. Tap "Use" to open the prefilled editor.',
  '确定从饮品库删除「{name}」？删除后会立即保存。':'Delete "{name}" from the drink library? It is saved immediately.',
  '营养为每 100g 数据（包装未提供每 100ml）':'nutrition is per 100 g (package has no per-100 ml values)',
  '共 {n} 款 · 成品 {p} · 自制 {h}':'{n} drinks · {p} packaged · {h} homemade',
  '每 100ml 营养（可选，按包装营养成分表填写）':'Nutrition per 100 ml (optional, from the package label)',
  '条码查询失败（{err}）：可手动填写后保存。':'Barcode lookup failed ({err}); fill in manually and save.',
  '正在搜索 Open Food Facts…':'Searching Open Food Facts…',
  '已导出饮品库：{n} 款（{file}）':'Exported drink library: {n} drinks ({file})',
  '暂无饮品，先添加饮品后会按时段推荐搭配。':'No drinks yet. Add some drinks and a pairing will be suggested by time of day.',
  '该条形码已在饮品库中，可直接修改后保存。':'This barcode is already in your library; edit and save directly.',
  '如 常买 / 咖啡因含量 / 购买渠道':'e.g. usual buy / caffeine / where to buy',
  '条形码需为 8-14 位数字（可留空）':'Barcode must be 8-14 digits (or empty)',
  '来源：Open Food Facts':'Source: Open Food Facts',
  '正在查询条形码 {code} …':'Looking up barcode {code} …',
  '如 6901234567892':'e.g. 6901234567892',
  '如 无糖乌龙茶 / 柠檬气泡水':'e.g. unsweetened oolong tea / lemon sparkling water',
  '把 {name} 加入购物清单':'Add {name} to shopping list',
  '图片识别失败，请手动输入条码':'Recognition failed — enter the barcode manually',
  '已加入购物清单：{name}':'Added to shopping list: {name}',
  '已添加到饮品库：{name}':'Added to drink library: {name}',
  '条形码（8-14 位，可选）':'Barcode (8-14 digits, optional)',
  '未识别到条形码，请手动输入':'No barcode recognized — enter it manually',
  '请输入 8-14 位条形码':'Enter an 8-14 digit barcode',
  '封面图片 URL（可选）':'Cover image URL (optional)',
  '已删除饮品：{name}':'Drink deleted: {name}',
  '已更新饮品：{name}':'Drink updated: {name}',
  '整瓶约 {n} kcal':'≈ {n} kcal per bottle',
  '记录喝一杯 {name}':'Log a drink of {name}',
  '如 330 / 500':'e.g. 330 / 500',
  '糖 {sugar} g':'sugar {sugar} g',
  '请输入要搜索的饮品名称':'Enter a drink name to search',
  '导出失败：{err}':'Export failed: {err}',
  '搜索失败：{err}':'Search failed: {err}',
  '正在识别条形码图片…':'Reading the barcode image…',
  '删除 {name}':'Delete {name}',
  '填入 {name}':'Use {name}',
  '条码 {code}':'Barcode {code}',
  '条码查询服务未加载':'Barcode lookup service is not loaded',
  '编辑 {name}':'Edit {name}',
  '规格 ml（可选）':'Volume ml (optional)',
  '饮品不存在或已删除':'Drink not found or already deleted',
  '搜索服务未加载':'Search service is not loaded',
  '没有匹配的饮品':'No matching drinks',
  '热量 kcal':'Energy kcal',
  '请输入饮品名称':'Enter a drink name',
  '加入购物清单':'Add to shopping list',
  '品牌（可选）':'Brand (optional)',
  '图片无法解码':'Image could not be decoded',
  '备注（可选）':'Note (optional)',
  '备注：{n}':'Note: {n}',
  '如 农夫山泉':'e.g. Nongfu Spring',
  '读取图片失败':'Could not read the image',
  '配方：{r}':'Recipe: {r}',
  '饮品名称 *':'Drink name *',
  '搜成品饮料':'Search drinks',
  '查条码填充':'Fill from barcode',
  '自定义饮品':'Custom drink',
  '蛋白质 g':'Protein g',
  '保存饮品':'Save drink',
  '删除饮品':'Delete drink',
  '成品饮料':'Packaged drink',
  '搜索中…':'Searching…',
  '未知错误':'unknown error',
  '条码添加':'Barcode add',
  '查询中…':'Looking up…',
  '添加饮品':'Add drink',
  '碳水 g':'Carbs g',
  '编辑饮品':'Edit drink',
  '网络错误':'network error',
  '脂肪 g':'Fat g',
  '自制饮料':'Homemade drink',
  '钠 mg':'Sodium mg',
  '0 款':'0 drinks',
  '1 瓶':'1 bottle',
  '下午茶':'afternoon tea',
  '喝一杯':'Log a drink',
  '糖 g':'Sugar g',
  '可乐':'cola',
  '咖啡':'coffee',
  '啤酒':'beer',
  '填入':'Use',
  '夜宵':'late night',
  '果汁':'juice',
  '果酒':'fruit wine',
  '柠檬':'lemon',
  '气泡':'sparkling water',
  '燕麦':'oat',
  '米浆':'rice milk',
  '类型':'Type',
  '苏打':'soda',
  '豆浆':'soy milk',
  '酸奶':'yogurt',
  '酸梅':'plum drink'
};

Object.assign(EN, {
  '设置':'Settings','全部':'All','设备':'Device','网络':'Network','实用':'Utilities','音乐':'Music',
  '本机硬件信息':'Hardware info','GitHub 项目':'GitHub project','刷新':'Refresh','语言':'Language',
  '关闭':'Close','开始做饭':'Start cooking','做饭历史':'Cooking history','家庭库存与保质期':'Pantry & expiry',
  '完整备份':'Full backup','睡眠定时':'Sleep timer','添加库存':'Add pantry item',
  '内存与缓存':'Memory & cache','自定义下载':'Custom download','指南针':'Compass','高度仪':'Altimeter',
  '计算器':'Calculator','背景音乐':'Background music','数据概览':'Overview','自动备份':'Auto backup',
  '返回工具':'Back to tools','独立子页':'Standalone page','未找到该工具':'Tool not found','发现附近主机':'Discover nearby hosts',
  '扫描配对码':'Scan pairing code','正在发现…':'Discovering…','已填入配对信息':'Pairing info filled','开启本机为主机':'Start as host'
});
const LANG_OPTIONS = [
  ['zh-CN','简体中文'], ['en','English'], ['ja','日本語'], ['ko','한국어'],
  ['es','Español'], ['fr','Français'], ['de','Deutsch'], ['ru','Русский']
];
const LANG_DICTS = {
  en: EN,
  ja: {
    '菜品':'レシピ','摇菜':'ランダム','三餐':'食事','周计划':'週間','购物':'買い物','计时':'タイマー','备忘':'メモ','工具':'ツール','外观':'外観','数据':'データ',
    '全部':'すべて','设备':'端末','网络':'ネット','实用':'ツール','音乐':'音楽','设置':'設定','界面语言':'言語','本机硬件信息':'端末情報','刷新':'更新',
    '关闭':'閉じる','取消':'キャンセル','保存':'保存','开始做饭':'調理開始','做饭历史':'調理履歴','家庭库存与保质期':'在庫と賞味期限','完整备份':'完全バックアップ',
    'GitHub 项目':'GitHub プロジェクト','睡眠定时':'スリープタイマー','添加库存':'在庫を追加','内存与缓存':'メモリとキャッシュ','自定义下载':'ダウンロード',
    '指南针':'コンパス','高度仪':'高度計','计算器':'電卓','背景音乐':'BGM','数据概览':'概要','自动备份':'自動バックアップ'
  },
  ko: {
    '菜品':'레시피','摇菜':'랜덤','三餐':'식사','周计划':'주간 계획','购物':'장보기','计时':'타이머','备忘':'메모','工具':'도구','外观':'테마','数据':'데이터',
    '全部':'전체','设备':'기기','网络':'네트워크','实用':'도구','音乐':'음악','设置':'설정','界面语言':'언어','本机硬件信息':'기기 정보','刷新':'새로고침',
    '关闭':'닫기','取消':'취소','保存':'저장','开始做饭':'요리 시작','做饭历史':'요리 기록','家庭库存与保质期':'재고와 유통기한','完整备份':'전체 백업',
    'GitHub 项目':'GitHub 프로젝트','睡眠定时':'취침 타이머','添加库存':'재고 추가','内存与缓存':'메모리 및 캐시','自定义下载':'다운로드',
    '指南针':'나침반','高度仪':'고도계','计算器':'계산기','背景音乐':'배경 음악','数据概览':'개요','自动备份':'자동 백업'
  },
  es: {
    '菜品':'Recetas','摇菜':'Aleatorio','三餐':'Comidas','周计划':'Semana','购物':'Compras','计时':'Temporizador','备忘':'Notas','工具':'Herramientas','外观':'Apariencia','数据':'Datos',
    '全部':'Todo','设备':'Dispositivo','网络':'Red','实用':'Utilidades','音乐':'Música','设置':'Ajustes','界面语言':'Idioma','本机硬件信息':'Hardware','刷新':'Actualizar',
    '关闭':'Cerrar','取消':'Cancelar','保存':'Guardar','开始做饭':'Cocinar','做饭历史':'Historial','家庭库存与保质期':'Despensa','完整备份':'Copia completa',
    'GitHub 项目':'Proyecto GitHub','睡眠定时':'Temporizador de sueño','添加库存':'Añadir','内存与缓存':'Memoria y caché','自定义下载':'Descarga',
    '指南针':'Brújula','高度仪':'Altímetro','计算器':'Calculadora','背景音乐':'Música de fondo','数据概览':'Resumen','自动备份':'Copia automática'
  },
  fr: {
    '菜品':'Recettes','摇菜':'Aléatoire','三餐':'Repas','周计划':'Semaine','购物':'Courses','计时':'Minuteur','备忘':'Notes','工具':'Outils','外观':'Apparence','数据':'Données',
    '全部':'Tout','设备':'Appareil','网络':'Réseau','实用':'Utilitaires','音乐':'Musique','设置':'Paramètres','界面语言':'Langue','本机硬件信息':'Matériel','刷新':'Actualiser',
    '关闭':'Fermer','取消':'Annuler','保存':'Enregistrer','开始做饭':'Cuisiner','做饭历史':'Historique','家庭库存与保质期':'Garde-manger','完整备份':'Sauvegarde complète',
    'GitHub 项目':'Projet GitHub','睡眠定时':'Minuteur de sommeil','添加库存':'Ajouter','内存与缓存':'Mémoire et cache','自定义下载':'Téléchargement',
    '指南针':'Boussole','高度仪':'Altimètre','计算器':'Calculatrice','背景音乐':'Musique de fond','数据概览':'Aperçu','自动备份':'Sauvegarde auto'
  },
  de: {
    '菜品':'Rezepte','摇菜':'Zufall','三餐':'Mahlzeiten','周计划':'Woche','购物':'Einkauf','计时':'Timer','备忘':'Notizen','工具':'Werkzeuge','外观':'Aussehen','数据':'Daten',
    '全部':'Alle','设备':'Gerät','网络':'Netzwerk','实用':'Dienstprogramme','音乐':'Musik','设置':'Einstellungen','界面语言':'Sprache','本机硬件信息':'Hardware','刷新':'Aktualisieren',
    '关闭':'Schließen','取消':'Abbrechen','保存':'Speichern','开始做饭':'Kochen','做饭历史':'Kochverlauf','家庭库存与保质期':'Vorrat','完整备份':'Vollständige Sicherung',
    'GitHub 项目':'GitHub-Projekt','睡眠定时':'Schlaf-Timer','添加库存':'Hinzufügen','内存与缓存':'Speicher & Cache','自定义下载':'Download',
    '指南针':'Kompass','高度仪':'Höhenmesser','计算器':'Rechner','背景音乐':'Hintergrundmusik','数据概览':'Übersicht','自动备份':'Auto-Backup'
  },
  ru: {
    '菜品':'Рецепты','摇菜':'Случайно','三餐':'Питание','周计划':'Неделя','购物':'Покупки','计时':'Таймер','备忘':'Заметки','工具':'Инструменты','外观':'Вид','数据':'Данные',
    '全部':'Все','设备':'Устройство','网络':'Сеть','实用':'Утилиты','音乐':'Музыка','设置':'Настройки','界面语言':'Язык','本机硬件信息':'Оборудование','刷新':'Обновить',
    '关闭':'Закрыть','取消':'Отмена','保存':'Сохранить','开始做饭':'Готовить','做饭历史':'История готовки','家庭库存与保质期':'Запасы','完整备份':'Полная копия',
    'GitHub 项目':'Проект GitHub','睡眠定时':'Таймер сна','添加库存':'Добавить','内存与缓存':'Память и кэш','自定义下载':'Загрузка',
    '指南针':'Компас','高度仪':'Высотомер','计算器':'Калькулятор','背景音乐':'Фоновая музыка','数据概览':'Обзор','自动备份':'Автокопия'
  }
};

Object.assign(EN, {'通用':'General','外观':'Appearance','数据':'Data'});
Object.assign(LANG_DICTS.ja, {'通用':'一般'});
Object.assign(LANG_DICTS.ko, {'通用':'일반'});
Object.assign(LANG_DICTS.es, {'通用':'General'});
Object.assign(LANG_DICTS.fr, {'通用':'Général'});
Object.assign(LANG_DICTS.de, {'通用':'Allgemein'});
Object.assign(LANG_DICTS.ru, {'通用':'Общие'});
/* v3.150：接收 i18n-auto.js 的自动补全字典（只填基础字典缺失的 key，基础字典优先） */
window.__menuMergeI18n = function(map){
  if(!map || typeof map !== 'object') return;
  Object.keys(map).forEach(function(lang){
    const target = lang === 'en' ? EN : LANG_DICTS[lang];
    const src = map[lang];
    if(!target || !src || typeof src !== 'object') return;
    Object.keys(src).forEach(function(k){ if(!Object.prototype.hasOwnProperty.call(target, k)) target[k] = src[k]; });
  });
};
let langObserver = null;
let i18nOriginalNodes = [];
let i18nOriginalAttrs = [];

function shouldSkipI18n(el){
  if(!el) return true;
  return !!el.closest('script,style,textarea,input,code,pre,#dishGrid,#result,#weekDetail,#shoppingList,#logList,.memo-rendered,.memo-card h4,.pill,.tag,.picklist,.up-tools,#hardwareInfo,.github-link,#settingsLang');
}

function translateNodeText(node, dict){
  if(!node || !dict) return;
  const raw = node.nodeValue || '';
  const key = raw.trim();
  if(!key || !dict[key]) return;
  const leading = raw.match(/^\s*/)[0];
  const trailing = raw.match(/\s*$/)[0];
  i18nOriginalNodes.push({ node, text:node.nodeValue });
  node.nodeValue = leading + dict[key] + trailing;
}

function translateSubtree(root, dict){
  if(!root || !dict) return;
  if(root.nodeType === Node.TEXT_NODE){ translateNodeText(root, dict); return; }
  if(root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
  if(root.nodeType === Node.ELEMENT_NODE && shouldSkipI18n(root)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n;
  while((n = walker.nextNode())) translateNodeText(n, dict);
  if(root.nodeType === Node.ELEMENT_NODE){
    root.querySelectorAll('[placeholder],[title],[aria-label]').forEach(el=>{
      ['placeholder','title','aria-label'].forEach(attr=>{
        const value = el.getAttribute(attr);
        if(value && dict[value.trim()]){
          i18nOriginalAttrs.push({ el, attr, text:value });
          el.setAttribute(attr, dict[value.trim()]);
        }
      });
    });
  }
}

function restoreI18n(){
  for(let i=i18nOriginalNodes.length-1;i>=0;i--){
    const item = i18nOriginalNodes[i];
    try{ item.node.nodeValue = item.text; }catch(e){ /* ignore */ }
  }
  for(let i=i18nOriginalAttrs.length-1;i>=0;i--){
    const item = i18nOriginalAttrs[i];
    try{ item.el.setAttribute(item.attr, item.text); }catch(e){ /* ignore */ }
  }
  i18nOriginalNodes = [];
  i18nOriginalAttrs = [];
}

function applyLanguage(){
  /* v3.151：非中文自动字典按语言懒加载；未加载时先应用基础字典，加载完成后再自动应用完整字典 */
  const wantedLang = appCfg.lang || 'zh-CN';
  try{
    if(wantedLang !== 'zh-CN' && typeof window.__menuLoadAutoI18n === 'function' &&
       !(window.__menuAutoI18nLoaded && window.__menuAutoI18nLoaded[wantedLang])){
      window.__menuLoadAutoI18n(wantedLang, function(){ applyLanguage(); });
    }
  }catch(e){ /* ignore */ }
  restoreI18n();
  const lang = appCfg.lang || 'zh-CN';
  document.documentElement.lang = lang;
  const dict = LANG_DICTS[lang];
  if(!dict) return;
  translateSubtree(document.body, dict);
  if(!langObserver){
    langObserver = new MutationObserver(mutations=>{
      const current = LANG_DICTS[appCfg.lang];
      if(!current) return;
      mutations.forEach(m=>m.addedNodes.forEach(node=>translateSubtree(node, current)));
    });
    langObserver.observe(document.body, { childList:true, subtree:true });
  }
}
