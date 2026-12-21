# 数据结构与本地存储规范（v3.135，数据结构未变）

> 当前持久化以 `localStorage` 中的单个 JSON 状态为主，媒体文件在应用私有目录，部分导出/备份走 SAF。任何字段变更必须先评估本文件的兼容约束。

## 1. localStorage 键

| 键 | 内容 | 维护位置 | 说明 |
| --- | --- | --- | --- |
| `menu-app-v6` | 主状态 JSON（`DEF` 结构） | `index.html` `KEY = 'menu-app-v6'` | 当前唯一主数据源；启动时从 v3/v4/v5 迁移 |
| `menu-app-v6.bak` | 最近一次完整备份 JSON | `rotateBackupDeferred()` | 小于 2MB 时滚动保存 |
| `menu-app-v6.corrupt` | 损坏原文存档 | 启动校验/恢复逻辑 | 用于人工排障，不自动覆盖主数据 |
| `menu-app-snapshots` | 最近 3 份操作前快照 | `pushSnapshot()` | 仅用于误操作回滚，不等同备份 |
| `menu-app-backup-config` | 自动备份配置 | 备份设置 | 不含 WebDAV 明文密码 |
| `menu-app-export-config` | 导出配置 | 导出设置 | — |
| `menu-app-shop-checked` | 购物清单勾选持久化 | 购物清单 | 兼容旧版 |
| `menu-app-bg` / `menu-app-theme` | 背景/主题兼容键 | 外观设置 | 旧版兼容 |
| `menu-app-config` | 语言等应用配置（含 `mealRandom` / `weekRandom` / `catWeights` 等） | `appCfg` | 与主状态分离 |
| `menu-app-locale-*` / `terms` 记录 | 语言与守则同意状态 | 首次启动流程 | key 含版本/守则版本 |
| `menu_ocr_draft_v1` / `menu_ocr_key_v1` | OCR 草稿 / 用户自配在线 OCR key | `ocr-import.js` | 草稿不自动进菜品库 |
| `menu_voice_denied_v1` | 语音不可用提示标记 | `focus-v4.js` | 仅提示一次 |
| 图片墙/游戏等独立键 | 旧版兼容或纯前端偏好 | 对应模块 | 写入前确认不影响主状态 |

## 2. 主状态 `state`（`menu-app-v6`）

`DATA_VERSION = 3`；`DEF` 定义在 `index.html`：

| 字段 | 类型 | 默认 | 用途 | 约束 |
| --- | --- | --- | --- | --- |
| `version` | number | `3` | 数据结构版本 | 变更需迁移旧数据 |
| `cats` | string[] | 汤类/主食类/菜类 | 菜品分类 | 去重、长度受限 |
| `dishes` | Dish[] | `[]` | 菜品库 | 见 2.1；每条含名称、分类、标签、步骤、图片、步骤配图等 |
| `plans` | object | `{}` | 周/日三餐计划 | 启动/保存时 `prunePlans()` 清理过期项 |
| `memos` | Memo[] | `[]` | 备忘（最多 16000 条回归基线） | 见 2.2；文件名安全、正文限长 |
| `diary` | Diary[] | `[]` | 烹饪日记 | 见 2.3；照片最多 9 张 |
| `wallImages` | WallItem[] | `[]` | 菜品成果墙上传记录 | 上限 500；删除记录不自动删磁盘文件 |
| `books` | object[] | `[]` | 菜谱书 / PDF / 阅读内容 | 文件与内容索引分离 |
| `diet` | object | `{allergens:[],avoid:[]}` | 饮食/过敏原设置 | 过滤周菜单/推荐 |
| `body` | object | `{profiles:{},records:[]}` | 体重/健康档案 | 同成员同日期去重，20–300kg |
| `dietEvents` | object[] | `[]` | 饮食事件 | 超限精简保留最近 500 |
| `sync` | object | `{deviceId:'',tombstones:[]}` | 多端同步元数据 | 删除标记与实体变更必须幂等 |
| `leftovers` | object[] | `[]` | 剩菜份数/过期 | 与库存/提醒联动 |
| `cookingSession` | object/null | `null` | 烹饪专注模式会话 | 含步骤、计时器、语音状态 |
| `music` | object[] | `[]` | 本地音乐列表 | 仅索引，文件在外部/应用目录 |
| `pantry` | object[] | `[]` | 库存批次（每条即一批） | `id/name/qty/unit/expiry/boughtAt/price/source` 等；禁止扩成完整冰箱管理 |
| `pantryLog` | object[] | `[]` | 库存流水（in/out/waste/adjust/revert） | 上限 5000，超出滚存月结；`txId` 支持冲正 |
| `leftoverLog` | object[] | `[]` | 剩菜流水 | 与浪费统计核对 |
| `household` | object | `{leftoverDays:2,expiryReminder:true,expiryTime:'09:00',soonDays:3}` | 家庭提醒设置 | — |
| `cookHistory` | object[] | `[]` | 做饭历史 | 超限精简保留最近 300 |
| `profiles` | object[] | `[]` | 家庭成员档案 | 用于过敏原/份量 |
| `reminders` | object[] | `[]` | 提醒规则 | 与原生通知调度对应 |
| `expenses` | object[] | `[]` | 账本记录 | 与购物/成本功能共享 |
| `banquets` | object[] | `[]` | 宴客时间线 | — |
| `shop` | object | `{budget:0,prices:{}}` | 购物预算、食材单价、勾选状态 | — |
| `nutritionLibrary` | object? | 按需创建 | 本地营养库 | 与 Open Food Facts 缓存区分 |

### 2.1 Dish

由 `validateDish()` 统一校验。核心字段：

```text
id: string（安全字符，<=50）
name: string（<=100）
cat: string（<=20）
bookId/bookName: string
tags: string[]（<=20，单标签 <=20）
images: string[]（图片 URL：data:image/ 或 http(s)://，<=20）
stepImages: string[]（与步骤序号对齐，空字符串表示未配图，<=30；旧数据可用 images[1..] 回退）
url: string（仅 http(s)）
steps: string（<=10000）
video: {name,size,url?|data?} | null
rating: 0..5；favorite: bool；servings/defaultServings: 1..20
cookMinutes: 0..600；difficulty: easy|medium|hard
cookCount: number；lastCookedAt: string
ingredients: [{name, amount}]
syncAt/syncDevice: 同步盖章
```

### 2.2 Memo

```text
{ id: 安全字符, title<=80, content<=20000, pinned: boolean,
  createdAt/updatedAt: 毫秒时间戳, ...同步字段 }
```

文件名由 `defaultMemoFileName` 生成，不能包含 `\ / : * ? " < > |`，以 `.md` 结尾。

### 2.3 Diary

```text
{ id, date:'YYYY-MM-DD', title, dishId?, dishName?, cookTime:number,
  rating:0..5, content, photos:string[]（<=9 个图片 URL）, createdAt, updatedAt }
```

### 2.4 WallItem

```text
{ id, url, name（<=80）, caption（<=500）, date:'YYYY-MM-DD',
  dishId?, dishName?, createdAt, updatedAt? }
```

成果墙展示还会聚合 `diary.photos`、`dishes.images`、`dishes.stepImages`；这些是**同一媒体 URL 的引用**，不是副本。

### 2.5 Pantry 批次 / 流水（摘要）

```text
PantryBatch: { id, name, qty, unit, expiry:'YYYY-MM-DD'|'', boughtAt, price?, priceUnit?, source:'manual|shopping|migration', createdAt, updatedAt }
PantryLog:   { id, txId, at, type:'in|out|waste|adjust|revert', name, qty, unit, batchId, expiry?, dishId?, cookHistoryId?, note? }
```

FIFO 规则：先过滤已过期批次（不自动扣，提示用户处理）→ 按 `expiry` 升序 → 同到期按 `boughtAt` 升序 → 逐批扣减；单位换算失败返回 `null`，不得跨维度硬扣。

## 2.5 v3.143 IndexedDB 完整分层与原生恢复事务

- `menu-app-state-v1`（IDB version 2）包含 `kv` 与 `chunks` 两个 store。
- 当紧凑状态 JSON 达到阈值（默认 3MB，测试可覆盖）时：
  - 单个状态字段序列化达到 64KB 即视为大域，写入 `chunks` store：key 为 `domain:<字段名>`，value 为 `{ domain, generation, json, checksum, bytes, updatedAt }`；
  - `kv` store 同事务写入完整 shadow（key `state`，含 checksum）和 `layer-meta`（`{version:1, generation, domains, fullBytes, createdAt}`）；
  - localStorage 只保留 `__idbLayered` 标记与轻量数据；首次切换仍保留完整本地兜底。
- 启动时按 `layer-meta` 校验 generation/domains 和每域 checksum 后水合；任一失败回退读取 `kv` 完整 shadow 并走 `migrateAndValidate`。
- 原生媒体恢复事务目录 `menu-restore-txn/`：`staging/`、`backup/`、`journal.json`；commit 前先备份旧目标，失败/被杀后 rollback 或启动 `recoverPending()` 还原。

## 3. 媒体文件规则

- 图片目录：应用私有 `images/`，前端 URL 形如 `/media/images/<fileName>`（Android 本地 HTTP 服务 `/media/` 映射目录）；桌面端映射到用户数据目录。
- 视频目录：独立 `video/` 或应用外部影片目录，按任务 ID 命名；P2P/导入/迁移中断的 `.part` 文件必须可清理。
- 写入：先写 `<name>.part`，校验非空后原子 rename；失败删除临时文件。
- 删除：成果墙删除记录不删文件（可能被日记/菜品引用）；菜品/备忘彻底删除时由现有逻辑调用 `safeDeleteImage` / `deleteImage` / `deleteVideo`。未来增加引用计数前，任何新的删除入口必须检查 `state` 其余引用。
- 旧数据：`images` 内历史 `data:image/` 会在启动或首次进入时通过 `migrateImagesToNative()` 迁移为文件 URL，迁移需幂等并保留失败数据。

## 4. 备份 / 迁移包

- 应用内备份 JSON：带 `backup.json` 或整包迁移格式；整包迁移包含媒体、备忘录、自定义文件夹文件与清单。
- 迁移包标识：`MENU_MIGRATION_ARCHIVE`；单文件大小与总容量在导出前预估，ZIP64 流式处理 100GB 级数据。
- 校验：清单数量、文件大小、CRC/SHA、路径合法性、未登记文件；恢复失败不替换原数据，取消清理 staging。
- 同步：实体级变更 + `tombstones` 删除标记；重复同步必须得到相同状态，不产生重复条目。

## 5. 数据变更流程

1. 写清新字段/删除字段、默认值、旧数据兼容读取方式。
2. 若影响 `state.version`，提供幂等迁移函数与失败回退；旧数据损坏保留 `.corrupt`。
3. 更新备份/迁移清单与同步实体字段（如涉及）。
4. 增加测试：旧数据加载、重复迁移、损坏数据、取消/失败回退、跨端互导。
5. 更新本文件与 `CHANGELOG.md`。

## 6. 禁止项

- 禁止重新引入 `state.trash`、`state.dishHistory`、`state.tagGroups`、`state.recipeExplore` 等已移除状态。
- 禁止把图片/视频二进制直接塞进主状态 JSON（除旧数据迁移兼容路径）。
- 禁止无迁移直接改 `menu-app-v6` 字段名；禁止用空 `catch` 吞掉解析/写入失败。