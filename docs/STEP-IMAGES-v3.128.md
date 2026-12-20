# 菜品步骤配图（图文教程逐步配图）v3.128

## 1. 需求与现状

需求：在「添加 / 编辑菜品」的图文教程里，每一步可以单独添加图片教程。

v3.127 现状：
- `dish.images[0]` 是封面，`dish.images.slice(1)` 被当作图文教程图；`parseCookSteps(d)` 已能把步骤文本拆成 `{text, image}`，做饭模式的 `#cookStepImage` 已经能显示步骤图片。
- 但编辑表单只有一个「菜品图片 / 图文教程」上传器，没有按步骤配图的界面，也不能把某一页图片绑定到具体步骤；菜品详情只是整段 `<pre>` 展示步骤文本，再单独展示教程图库。

## 2. v3.128 实现

### 数据模型
- 新增 `dish.stepImages: string[]`，与 `parseTutorialStepTexts(d.steps)` 解析出的步骤序号一一对应；空字符串表示该步未单独配图（保留占位避免步骤错位），尾部空值保存/校验时去除。
- 最多 30 步；`validateDish` 只允许 `data:image/` 与 `http(s)://` 地址，其他内容置空，超长截断到 30。
- 完全兼容旧数据：没有 `stepImages` 的旧菜谱继续按 `images.slice(1)[i]` 顺序把教程图配给第 i 步。

### 解析
- 新增 `parseTutorialStepTexts(raw)`：按换行及 `1.` / `1、` / `1)` 编号拆分步骤文本（与原 `parseCookSteps` 逻辑一致，独立出来供编辑区与展示共用）。
- `parseCookSteps(d)`：每步 `image = stepImages[i] || images.slice(1)[i] || ''`。专属步骤图优先，未配图时自动回退到顶部教程图。

### 编辑/新增界面
- 在「图文教程 / 步骤」文本框下方新增「步骤配图」区 `#stepImgBox`：随手输入步骤自动刷新，每步一行显示序号、步骤文本、当前配图缩略图（专属图或回退教程图）、操作按钮与状态说明。
- 操作：`添加图片` / `更换图片` / `移除`；未单独配图但存在回退教程图时按钮显示「添加专属图片」，状态说明「当前使用上方图文教程第 N 张，可添加专属图片覆盖」。
- 选图通道复用：
  - Android / Windows 桌面：`AndroidBridge.pickImage()`，回调 `window.onNativeImagePicked(name, url, size)` 检查 `pendingStepImageIndex >= 0` 且编辑弹窗存在时写入 `tempStepImages[idx]`；顶部上传器点击时清空待定索引。
  - 浏览器：隐藏 `<input type="file" id="stepImgFile">` + `compressImage()` 压缩为 dataURL。
  - 旧 dataURL 步骤图迁移复用 `AndroidBridge.importImageData(dishId, 1000 + index, dataUrl)`，`onNativeImageMigrated` 收到 `index >= 1000` 更新 `stepImages[index - 1000]`（旧图片迁移不受影响）。
- 顶部「菜品图片 / 图文教程」上传器保留原语义（第一张封面、其余教程图）；删图、改名、移动、设封面后同步刷新步骤区预览与 `stepImages` 引用。

### 保存与清理
- `saveDish`：按当前步骤数收集 `tempStepImages` 并对齐、去除尾部空值后写入 `data.stepImages`。
- 编辑保存：先快照旧菜品的 `images / stepImages / video`，保存后调用 `cleanupDishMedia(oldDish, state.dishes)` 删除不再被任何菜品（含 `stepImages`）引用的旧文件——换图、移除步骤图、删图、换视频都不会留下孤儿文件。
- 替换/移除刚选但尚未保存的步骤图立即回收旧文件；步骤文本被删短时同步回收被截掉的未保存步骤图；取消编辑回收本次新选且未被引用的步骤图，不影响原有已保存的步骤图。

### 展示
- 详情页：做法步骤逐条展示（序号圆标 + 步骤文本 + 可选配图，图片点击可看原图），替代原来的整段 `<pre>`；未用于步骤的顶部教程图单独显示在「更多图文教程」图库。
- 做饭模式 / 专注模式：通过 `parseCookSteps` 自动使用每步专属配图或回退教程图（`cookRenderStep` 原有逻辑）。
- 空状态判断兼容仅有 `stepImages` 的数据。

### 数据安全 / 备份 / 统计
- `backupMediaRefs()`：新增 `module: 'dish-step'`、`originalFolder: '图片/菜品步骤'`，完整备份会打包步骤配图原图。
- `normalizeMediaStateUrls()`：修正 `dish.stepImages` 的本机媒体地址（端口变化、恢复备份）。
- `cleanupDishMedia()`：引用集合与删除遍历同时包含 `images` 与 `stepImages`，跨菜品引用保护。
- `summarizeStateStorageCounts()` 与 `menu-modules.js`：图片计数、数据安全页统计、成果墙图片库候选纳入步骤配图；同一菜品内已在 `images` 中的 URL 不重复计数。
- `applyDishBundle` 合并时补齐缺失的 `stepImages`；`applyTextImport` 创建的菜品初始化 `stepImages: []`。
- 同步：`dishes` 实体对象整体合并，`stepImages` 随菜品对象同步；`STORE_COMPACT_ARRAYS` 非白名单不会丢弃非空 `stepImages`，空数组自动省略。

## 3. 测试与验证

- 新增 `tests/sim-device/dish-step-images-3128.mjs`（32 项）：步骤解析与回退、旧菜谱兼容、`validateDish` 清洗/截断、逐步添加/更换/移除、顶部教程图回退、320/1280px 无横向溢出、保存与 localStorage 写入、编辑回显与保存清理、取消回收、详情页逐步图文与更多图库、做饭模式、旧 dataURL 迁移通道、备份引用、删除清理、存储统计、URL 归一化、重载持久化、无运行时异常。
- 全量无头测试：`node tests/run-headless-tests.mjs` 全部套件通过（含 `dish-step-images-3128.mjs` 32/32；原 v3.127 的 `storage-overview-3127.mjs`、桌面存储总览 22 项、原子写入 5 项、100GiB 稀疏文件压力测试等均回归通过）。
- 其他无头/原生测试：`tests/desktop-migration-native-test.mjs` 32/32（JDK 17 加入 PATH）；`scripts/ci_check.py` PASS（版本一致性 3.128 (145)，JS 语法 5 inline + 3 modules + 2 desktop）。
- 桌面 EXE 冒烟：打包后的 `MenuApp-3.128.0-portable-x64.exe` 通过 CDP 执行 `tests/desktop-smoke.mjs`，15/15 PASS（桥版本 `3.128 (145) Desktop`、桌面布局、数据/存储总览异步桥、快速切换、备忘保存/删除、无运行时异常）。
- 产物校验：Android 三个 APK（universal / arm64 / armv7）`aapt2 dump badging` 均为 `versionCode='145' versionName='3.128'`，ABI 分别含两者 / 仅 arm64-v8a / 仅 armeabi-v7a；`apksigner` 验证三个 APK 证书 SHA-256 均为 `12844687c25f99a1822d46dac2282b60e248be693490985a4fdda50f6126c384`（v3.113 原证书）。
- 未验证：本轮无 Android 真机/模拟器实际点选系统图片选择器；Android 原生选图与回调链路沿用既有 `pickImage` / `onNativeImagePicked`，通过模拟桥测试覆盖。桌面 EXE 冒烟未自动点击系统文件选择框（同样由无头模拟桥覆盖选图回调）。

## 4. 版本
- Android v3.128（versionCode 145）；Windows 桌面 3.128.0；数据格式兼容，签名证书不变（继续使用 v3.113 原证书）。