# v3.131 Android 菜品成果墙上传入口修复说明

> 日期：2026-12-20  
> 范围：Android 手机端菜品成果墙「＋ 上传菜品成果」与烹饪日记「＋ 添加照片」  
> 版本：Android v3.131（versionCode 148）；Windows 桌面 3.131.0

## 问题定位

- 修复前，成果墙按钮 `#wallUploadBtn` 的点击逻辑是 `document.querySelector('#wallFile').click()`，依赖 WebView 的 `WebChromeClient.onShowFileChooser` 弹出文件选择器。
- 项目已有原生 `AndroidBridge.pickImage()`：`MainActivity.pickImageInternal()` 使用 SAF `Intent.ACTION_OPEN_DOCUMENT`（`image/*`、`EXTRA_ALLOW_MULTIPLE=true`），成功后在后台复制到应用私有图片目录，并逐张回调 `window.onNativeImagePicked(name, url, size)`。该能力已被菜品编辑/步骤配图使用，但成果墙没有接入。
- 同时 `window.onNativeImagePicked` 在没有 `#upBox` 时会调用 `safeDeleteImage(url)`，因此不能直接复用成果墙。
- 原生 `pickImageInternal()` 启动失败只弹 Toast；`onActivityResult` 的 `REQ_IMAGE` 取消分支没有回调；`importPickedImages()` 的异常被静默吞掉，且直接写最终文件，前端无法恢复按钮或显示失败原因。

## 修复内容

1. **前端菜单模块（`android/app/assets/js/menu-modules.js`）**
   - 新增 `nativeImagePickAvailable()`：仅在 `window.AndroidBridge && AndroidBridge.isDesktop !== true && typeof AndroidBridge.pickImage === 'function'` 时启用原生选图。Windows 桌面与浏览器继续走原有隐藏 `<input type="file">` / 桌面桥。
   - 新增统一调度 `beginNativeImagePick()` 与全局完成回调 `window.onNativeImagePickDone(okCount, failCount, errorMsg)`，同一时间只允许一个选图任务，完成/取消/失败都会清除接收器并复位按钮。
   - 成果墙：逐张接收原生回调，立即写入 `state.wallImages`、保存、渲染成果墙并切换筛选到「我上传的」，最多保留 500 张；存在自定义图片文件夹时异步另存；完成时提示「已加入成果墙 N 张」，失败提示具体原因，取消不报错。
   - 烹饪日记：`#diaryAddPhoto` 接入原生选图，逐张加入草稿并限制最多 9 张；编辑器已关闭时删除多余导入图片；完成/取消/失败复位按钮并提示。
2. **前端回调分流（`android/app/assets/index.html`）**
   - `window.onNativeImagePicked` 开头优先转交 `window.__nativeImagePickSink`，避免成果墙没有 `#upBox` 时误删原生导入的图片；菜品编辑/步骤配图原分支保持不变。
3. **原生层（`android/app/src/com/dsh/menu/MainActivity.java`）**
   - `pickImageInternal()`：优先 `ACTION_OPEN_DOCUMENT`，失败回退 `ACTION_GET_CONTENT`（仍支持多选）；全部失败时 Toast 并回调 `onNativeImagePickDone("0","1",原因)`。
   - `onActivityResult` 的 `REQ_IMAGE`：取消或空结果回调 `onNativeImagePickDone("0","0","cancelled")`。
   - `importPickedImages()`：先写 `*.part` 临时文件、写完后 `renameTo` 原子落盘，失败清理临时文件；逐张统计成功/失败数量与最后错误信息，全部处理完成后回调 `onNativeImagePickDone(ok, fail, errMsg)`；每张成功仍回调 `onNativeImagePicked(name,url,size)` 保持既有菜品/步骤配图兼容。

## 验证结果

- `python scripts/ci_check.py`：PASS（3.131 / 148；desktop 3.131.0）。
- Android 构建：`android/build.ps1` 编译 Java 通过，生成 universal / arm64 / armv7 三个 APK，versionCode 148 / versionName 3.131；三者签名证书 SHA-256 均为 v3.113 原证书 `12844687c25f99a1822d46dac2282b60e248be693490985a4fdda50f6126c384`；APK 内 `index.html`、`menu-modules.js`、`kitchen-v4.js` 与源码 SHA-256 一致。
- 新增 `tests/sim-device/android-wall-upload-3131.mjs`（9 项）：Android 点击上传只调用 `AndroidBridge.pickImage` 不触发隐藏 file input；多选逐张回调立即入库渲染；完成回调恢复按钮并提示数量；取消不报错不新增；保存失败显示明确原因；启动选择器抛错恢复；连续 10 次上传不失效；日记原生添加照片；无运行时异常。
- 全量无头回归：`tests/run-headless-tests.mjs` 全部套件通过（含新增 9 项、桌面扫描 25 项、原子写入 5 项、100GiB 稀疏压测 11 项）。
- 桌面 EXE：`MenuApp-3.131.0-portable-x64.exe` 打包完成；打包 EXE 冒烟 16/16 通过（包含版本 3.131 (148)、成果墙/日记照片保存与成果墙上传统计）；桌面迁移原生测试 32/32 通过。

## 未完成 / 必须真机验收

本机环境没有 Android 真机或模拟器，以上测试均为静态检查、构建校验、无头浏览器模拟桥接/桌面打包 EXE 验证，**不能替代 Android 真机验收**。需在真机补测：

1. 点击「＋ 上传菜品成果」能拉起系统相册/文件选择器；
2. 单张选择成功并立即出现在成果墙；
3. 连续选择多张全部成功；
4. 取消选择按钮恢复且无报错；
5. 大尺寸图片可正常复制/显示；
6. 强制停止/重启应用后成果墙图片仍在；
7. 连续上传 10 次按钮与回调不失效；
8. Android 7.0 / 10 / 13+ 兼容性验证。