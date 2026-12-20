# v3.132 Android 菜品成果墙专用原生选图链路说明

> 日期：2026-12-20  
> 范围：Android 菜品成果墙「＋ 上传菜品成果」专用选图入口  
> 版本：Android v3.132（versionCode 149）；Windows 桌面 3.132.0

## 背景与根因

v3.131 已让成果墙改走共用 `AndroidBridge.pickImage()`，但用户实测仍可能点击无反应。结合自查，问题更可能位于**图片选择器启动入口及结果回传**，而非 Web 页面的上传按钮本身：共用选图链路同时服务菜品编辑、步骤配图和日记，请求码与回调容易互相影响；启动失败/取消缺少可靠反馈，用户看到的就是“没反应”。

## 修改内容（v3.132）

1. **原生专用请求码与入口（`android/app/src/com/dsh/menu/MainActivity.java`）**
   - 新增 `REQ_WALL_IMAGE = 1021`。文档建议的 `1007` 已被现有 `REQ_TORRENT` 占用，改用未使用值避免与种子导入冲突。
   - Bridge 新增 `@JavascriptInterface public void pickWallImages()`；`onActivityResult` 新增 `REQ_WALL_IMAGE` 分支，成果墙选择结果不再经过共用 `REQ_IMAGE` 回调。
   - `pickWallImagesInternal()`：优先 `ACTION_OPEN_DOCUMENT` + `CATEGORY_OPENABLE` + `image/*` + `EXTRA_ALLOW_MULTIPLE=true`，失败记录 `Log.e` 并回退 `ACTION_GET_CONTENT`；全部失败回传 `onNativeWallImagePickDone("error","0","1",原因)`。
   - `importWallImages()`：逐张读取 `ClipData`/`data`，多选逐张回调 `onNativeWallImagePicked(name,url,size)`；单张失败不阻断其余图片；结束统一回调 `onNativeWallImagePickDone("done", ok, fail, lastError)`；空结果回传 `empty`；异常写入 `Log.e`。
   - `saveCompressedWallImage()`：先读取图片尺寸，按 `inSampleSize` 缩放至最长边不超过 1200，输出 JPEG 质量 82；解码失败自动回退原图复制。压缩与回退写入均先写 `.part` 临时文件再 `renameTo` 原子落盘，失败清理 `.part`。
2. **前端成果墙专用链路（`android/app/assets/js/menu-modules.js`）**
   - 新增 `addNativeWallItem(name,url)` 统一入库：写入 `state.wallImages`（上限 500 张），切换筛选到「我上传的」，刷新成果墙/日记/图片墙并持久化；配置自定义图片文件夹时异步归档；只有入库异常才删除图片文件。
   - 新增 `window.onNativeWallImagePicked(name,url,size)` 与 `window.onNativeWallImagePickDone(status,okCount,failCount,errorMsg)`，覆盖 `done/cancel/empty/error`、部分失败与明确错误提示，按钮在完成/取消/异常后恢复。
   - `#wallUploadBtn` 点击优先调用 `AndroidBridge.pickWallImages()` 并防重复进入；其次保留 v3.131 的 `nativeImagePickAvailable()` 兼容分支；桌面/浏览器继续使用原有 `#wallFile` 上传。
   - 菜品编辑、步骤配图、烹饪日记仍走原有 `pickImage()` 链路，`index.html` 的 `window.onNativeImagePicked` 未改动。
3. **测试与记录**
   - 新增 `tests/sim-device/android-wall-picker-3132.mjs`（10 项）：专用入口、防重入、多选逐张入库、完成提示、取消、启动错误、部分失败、启动抛错恢复、连续 10 次、与日记 `pickImage` 回调隔离。
   - 新增 `tests/wall-native-3132-test.mjs`（11 项静态契约）：请求码不冲突、Bridge/方法签名、JPEG 1200 压缩、`.part` 原子写入、`Log` 异常、前端隔离与回退、Manifest 权限检查。
   - 更新 `tests/run-headless-tests.mjs`、`CHANGELOG.md`、`README.md`、`docs/API_AUDIT.md`、`index.html` 内置更新日志及版本号。

## 验证结果

- `python scripts/ci_check.py`：PASS（3.132 / 149；desktop 3.132.0）。
- Android 构建：`android/build.ps1` 编译 Java 通过，生成 universal / arm64 / armv7 三个 APK，versionCode 149 / versionName 3.132；三者签名证书 SHA-256 保持 v3.113 原证书 `12844687c25f99a1822d46dac2282b60e248be693490985a4fdda50f6126c384`；APK 内 `index.html`、`menu-modules.js`、`kitchen-v4.js` 与源码 SHA-256 一致。
- 全量无头回归：`tests/run-headless-tests.mjs` 全部套件通过（含 v3.131 9 项、v3.132 10 项模拟回归、v3.132 静态契约 11 项、桌面扫描 25 项、原子写入 5 项、100GiB 稀疏压测 11 项）。
- 桌面 EXE：`MenuApp-3.132.0-portable-x64.exe` 打包完成；打包 EXE 冒烟 16/16 通过（版本 3.132 (149) Desktop）；桌面迁移原生测试 32/32 通过。

## 未验收（必须真机补测）

本机没有 Android 真机或模拟器，以上均为静态检查、APK 构建校验、无头模拟桥接和 Windows 打包 EXE 验证，**不能替代 Android 真机验收**。真机需补测：

1. 点击「＋ 上传菜品成果」可正常拉起系统图片选择器；
2. 单张图片上传成功并立即显示在成果墙；
3. 一次多选多张全部成功、逐张显示；
4. 取消选择后按钮恢复且无报错提示；
5. 大尺寸照片压缩后仍清晰、方向正常；
6. 系统相册与文件管理器两种入口均可选取；
7. 强制停止并重启应用后成果墙图片仍保留；
8. 菜品编辑页上传图片仍正常（共用 `pickImage` 未受影响）；
9. 步骤配图上传仍正常；
10. 烹饪日记上传照片仍正常。