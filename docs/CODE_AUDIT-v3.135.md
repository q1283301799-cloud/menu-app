# MenuApp 代码体检报告（v3.135）

> 生成日期：2026-12-20  
> 工具：`python scripts/code_audit.py`（可重复生成）  
> 范围：当前工作区源码、测试脚本、治理文档；不含构建产物与历史二进制。

## 1. 结论与基线

- 统计源码/测试/脚本文件 **69** 个，共 **42359** 行。
- `MainActivity.java` 暴露 `@JavascriptInterface` 方法 **108** 个。
- 本次只建立审计、规范、备份、分支与回归清单，不做大规模重写；下一阶段按模块边界逐步迁移。

| 区域 | 文件数 | 行数 | 字节 |
| --- | ---: | ---: | ---: |
| android | 26 | 31851 | 1598614 |
| desktop | 2 | 2261 | 107549 |
| scripts | 5 | 899 | 41673 |
| tests | 36 | 7348 | 608656 |

## 2. 超大文件与行数预算

| 文件 | 当前行数 | 预算 | 状态 |
| --- | ---: | ---: | --- |
| `android/app/assets/index.html` | 15783 | 15900 | OK |
| `android/app/src/com/dsh/menu/MainActivity.java` | 6326 | 6400 | OK |
| `android/app/assets/js/menu-modules.js` | 974 | 1100 | OK |
| `android/app/assets/js/platform-bridge.js` | 63 | 80 | OK |
| `android/app/assets/js/media-service.js` | 138 | 160 | OK |
| `android/app/assets/js/diary-module.js` | 243 | 300 | OK |
| `android/app/assets/js/wall-module.js` | 307 | 380 | OK |
| `android/app/assets/js/kitchen-v4.js` | 1552 | 1700 | OK |
| `desktop/main.js` | 2140 | 2300 | OK |

超出预算时必须在后续版本拆分职责，不得继续向单文件尾部追加功能。

## 3. 重复逻辑与全局边界

### 3.1 模块对 window 的导出

| 文件 | window 赋值数 | 示例 |
| --- | ---: | --- |
| `android/app/assets/index.html` | 91 | `__autoBackupTimer`, `__bodyBackupTimer`, `__dishMoreObserver`, `__dshHook`, `__lastCloudSummary`, `__menuNormalizeMediaUrls` |
| `android/app/assets/js/menu-modules.js` | 35 | `__lanHostTimer`, `__lastSyncTrack`, `__menuNormalizeMediaUrls`, `__menuRestoreMediaFiles`, `__menuSync`, `__syncSnap` |
| `android/app/assets/js/kitchen-v4.js` | 21 | `KitchenV4`, `MenuInventory`, `__kkWidgetWrapped`, `addPantryItem`, `dishDietHits`, `familyHits` |
| `android/app/assets/js/api-center.js` | 7 | `__menuNutritionTest`, `apiEnabled`, `apiRecord`, `nutritionSearch`, `onNativeExternalJson`, `renderApiCenter` |
| `android/app/assets/js/wall-module.js` | 7 | `MenuWall`, `__wallSaveSeq`, `mmRenderWall`, `mmUpdateWallDirInfo`, `mmWallPhoto`, `onNativeWallImagePickDone` |
| `android/app/assets/js/focus-v4.js` | 6 | `MenuFocus`, `__focusHooked`, `__onVoiceError`, `__onVoiceResult`, `closeCookMode`, `openCookMode` |
| `android/app/assets/js/potato-game.js` | 6 | `__potatoGameOpen`, `__potatoState`, `__potatoWarmed`, `closePotatoGame`, `openPotatoGame` |
| `android/app/assets/js/diary-module.js` | 5 | `MenuDiary`, `mmCreateDiaryDraft`, `mmDiaryPhoto`, `mmOpenDiary`, `mmRenderDiary` |
| `android/app/assets/js/media-service.js` | 5 | `MenuMedia`, `__nativeImagePickSink`, `onNativeImagePickDone` |
| `android/app/assets/js/menu-v3114.js` | 4 | `__mmCookTimerHooked`, `cookRenderStep`, `mm3114Api`, `mm3114Refresh` |
| `android/app/assets/js/ocr-import.js` | 3 | `MenuOcr`, `appCfg` |
| `android/app/assets/js/platform-bridge.js` | 1 | `PlatformBridge` |
| `desktop/preload.js` | 1 | `AndroidBridge` |
| `desktop/main.js` | 0 | — |

### 3.2 单文件内重复顶层函数名

| 文件 | 函数名 | 次数 |
| --- | --- | ---: |
| `android/app/assets/index.html` | `update` | 2 |
| `android/app/assets/index.html` | `finish` | 2 |

## 4. 空 catch 基线（只减不增）

| 区域 | 当前数量 | 基线 | 状态 |
| --- | ---: | ---: | --- |
| `android/app/assets/index.html` | 0 | 0 | OK |
| `android/app/assets/js` | 160 | 162 | OK |
| `android/app/src` | 255 | 255 | OK |
| `desktop` | 82 | 82 | OK |

示例位置：`android/app/assets/js`: `android/app/assets/js/api-center.js:38`, `android/app/assets/js/api-center.js:59`, `android/app/assets/js/api-center.js:188`；`android/app/src`: `android/app/src/com/dsh/menu/CookingTimerService.java:75`, `android/app/src/com/dsh/menu/CookingTimerService.java:137`, `android/app/src/com/dsh/menu/CookingTimerService.java:142`；`desktop`: `desktop/main.js:37`, `desktop/main.js:52`, `desktop/main.js:54`

新代码禁止空 catch；历史存量按区域封顶，修改涉及文件时优先补日志或明确处理。

## 5. 平台桥与存储耦合点

### 5.1 前端直接调用 AndroidBridge

| 桥方法 | 调用次数 | 示例位置 |
| --- | ---: | --- |
| `saveFileEx` | 2 | `android/app/assets/js/menu-v3114.js:998`, `android/app/assets/js/menu-v3114.js:999` |
| `pickVideo` | 2 | `android/app/assets/index.html:6059`, `android/app/assets/index.html:6061` |
| `saveMemo` | 1 | `android/app/assets/index.html:10169` |
| `deleteMemo` | 2 | `android/app/assets/index.html:10262`, `android/app/assets/index.html:10264` |

这些调用点是 Stage 2 引入 `PlatformBridge` / `MediaService` 的迁移清单；迁移前不得改变现有行为。

### 5.2 localStorage / 存储封装直接使用

| 文件 | 调用次数 |
| --- | ---: |
| `android/app/assets/index.html` | 64 |
| `android/app/assets/js/ocr-import.js` | 9 |
| `android/app/assets/js/api-center.js` | 3 |
| `android/app/assets/js/focus-v4.js` | 2 |
| `android/app/assets/js/potato-game.js` | 2 |

### 5.3 高风险模式计数（仅监控）

| 模式 | 次数 |
| --- | ---: |
| `innerHTML` | 142 |
| `eval` | 0 |
| `new Function` | 0 |
| `JSON.parse` | 57 |
| `base64` | 71 |

`innerHTML` 必须继续配合 `esc()` / 纯文本拼接；`base64` 相关旧迁移路径不得扩大。

## 6. 已移除功能防回归

未发现回收站、菜谱版本历史、两级标签、菜谱探索的现行状态/入口代码。

## 7. 治理文档与关键测试

- 文档：全部存在
- 关键回归测试：全部存在

## 8. 后续改造顺序（不一次性重写）

1. **已完成（v3.133）**：稳定分支/tag、完整源码与 Git 备份、AI 开发规范、架构/契约/数据/回归文档、代码审计脚本与 CI 守卫。
2. **已完成（v3.134 / Stage 2）**：抽出 `PlatformBridge` / `MediaService`，迁移 `menu-modules.js` 的成果墙/日记选图与照片保存、目录归档及 CSV/文本导出。
3. **已完成（v3.135 / Stage 3）**：将烹饪日记与菜品成果墙拆为 `diary-module.js` / `wall-module.js`，原生选图调度迁入 `MediaService`，并迁移 `index.html` 内联脚本的 `saveFileEx` / `pickFolder` / `deleteImage` / `pickImage` 媒体文件桥调用。
4. **Stage 4**：统一媒体引用模型与备份完整性校验；继续保留现有 localStorage 数据兼容迁移。
5. **Stage 5**：把真机回归清单与 CI 无头测试分层执行；所有新修复必须补充对应回归用例。

## 9. 校验状态

`python scripts/code_audit.py --check`：PASS（预算、空 catch、禁用功能、文档与关键测试均达标）。
