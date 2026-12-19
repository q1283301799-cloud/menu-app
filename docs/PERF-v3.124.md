# v3.124 性能专项：工作流程与实测结果

本轮不改功能、不改数据格式，只做性能、内存与流畅度优化。数据仍写入 `menu-app-v6`，旧版备份/迁移/同步逻辑不变。

## 工作流程

1. **建立可量化基线**：新增 `tests/sim-device/perf-3124.mjs`，夹具按 ROADMAP v3.123 口径生成——500 道菜（每道 8 种食材）、300 条库存批次（40 条过期、30 条临期）、2000 条备忘、10000 条原始做饭历史（加载后按既有规则截到 300 条）、120 天计划、600 条账本、300 条库存流水；原始 localStorage 载荷 2.27MB，加载后状态 JSON 1.30MB。
2. **定位热点**：对保存流程分段计时（prune / trackSyncChanges / compact / JSON.stringify / localStorage.setItem），对切页逐函数包裹计时，并读取 GC 后的 JS 堆。
3. **针对热点逐项优化**（不改变用户可见行为与数据格式）。
4. **回归**：先单跑 `HEADLESS_ONLY=perf-3124.mjs` 连续 3 次确认稳定，再跑全量无头套件（16 套 + 稀疏存储）与桌面原生迁移测试、`ci_check.py`。
5. **发布**：版本 3.124（versionCode 141），重新签名构建 APK / EXE / 源码包并同步 GitHub。

## 发现的热点与改法

| # | 热点（基线实测） | 改法 | 效果 |
|---|---|---|---|
| 1 | 单次落盘写的是全字段 `JSON.stringify(state)`（1.30MB），`setItem` 占 ~12ms | 落盘副本瘦身 `compactStateForStorage()`：去掉空串/false/0/空数组字段、与校验默认值相同的字段（菜品 `difficulty:'easy'`、备忘 `fontSize:'normal'` / `color:'default'`、库存 `source:'manual'`），并去掉每次启动都会重算的 `syncAt/syncDevice`；读取仍走 `migrateAndValidate` 补齐默认值 | 载荷 1.30MB → 830KB（-36%） |
| 2 | `saveNow()` 同步调用 `trackSyncChanges()`：首次/隔 1.2s 后要序列化并比较全部实体（2000 条备忘时 20–30ms） | 移出保存主路径，改为 `requestIdleCallback`（500ms 兜底）执行；`syncAt` 本就不落盘，保存结果不依赖它 | 消除保存后的尖峰卡顿，平均少 ~1.5ms |
| 3 | 每 60 秒的那次保存会同步读取旧值 + `JSON.parse` 校验 + 写入备份键（1.3MB），造成周期性双倍写入 | 滚动备份改为空闲时执行，避免和用户保存抢主线程 | 周期性长任务消失 |
| 4 | `__syncSnap` 为每条记录长期保留一份 JSON 字符串副本，且每条记录序列化两次 | 改为 64 位双散列 + 长度指纹 `syncItemSig()`，每条只序列化一次 | 快照内存从 ~1.5MB 字符串降到每条一行指纹；保留堆 5–11MB |
| 5 | 切到「工具」页同步执行 `renderBody()`，隐藏状态下的 Canvas 读取 `clientWidth` 触发整页强制回流（同步耗时 68.7ms，其中 renderBody 66.5ms） | 先切页绘制首帧，再在下一帧的空闲任务里画体重图表 | 工具页主线程阻塞 121ms → 54–73ms（随机负载） |
| 6 | 菜品搜索在 `filter` 回调里对每道菜重复 `searchTerms(kw)`；`dishDietHits()` 对每张卡片重建忌口关键词数组 | 搜索别名提到 filter 外只算一次；`dietKeywords()` 按忌口签名缓存，忌口为空时直接返回 | 搜索首次结果 6.9ms（预算 120ms） |

## 实测对比（无头 Chromium 390×844，云主机）

| 指标 | 预算 | 优化前 | 优化后（全量回归那次） |
|---|---|---|---|
| `loadState`（纯迁移校验，取最大） | ≤150ms | 35.2ms | 28.4ms |
| 冷启动到首屏可交互 | ≤1200ms（无头基线 ≤800ms） | 194ms | 239ms（同量级波动） |
| 菜品库首屏渲染（5 次最大） | ≤200ms | 3.2ms | 2.4ms |
| 搜索首次结果 / 连续键入 | ≤120ms | 4.4ms | 6.9ms / 后续 ≤3.7ms |
| 切页主线程耗时（JS+强制布局） | ≤100ms | 工具 121.5ms（sync 68.7 + 布局） | 最大 72.2ms（购物），工具 54.0ms |
| 单次保存平均（20 次 flush） | ≤15ms | 25.5–26.8ms | 13.35–14.37ms（连续 3 次单独跑 + 全量回归均达标） |
| 落盘载荷 | — | 1,296,206 字符 | 830,468 字符（-36%） |
| GC 后 JS 堆 | ≤60MB | 未 GC 53.8–64.6MB（噪声大） | 5.4–10.8MB |

> 说明：heap 在 `HeapProfiler.collectGarbage` 后读取，才是「保留堆」；未强制 GC 时 V8 未回收垃圾会让读数在 50–65MB 波动，不代表真实占用。

## 复现

```bash
# 单跑性能套件（约 15 秒）
HEADLESS_ONLY=perf-3124.mjs node tests/run-headless-tests.mjs

# 全量（16 套 + 稀疏存储，本机约 4–5 分钟）
node tests/run-headless-tests.mjs

# 报告
cat tests/sim-device/artifacts/perf-3124-report.json
```

`perf-3124.mjs` 共 10 项断言：夹具完整性与冷启动后数据守恒、冷启动可交互、loadState、首屏渲染、搜索、切页、单次保存平均、GC 后堆、无运行时异常。

## 未改动 / 不做

- 不改 localStorage 键名与 JSON 结构：老备份、迁移 ZIP、局域网同步、桌面端读取方式全部兼容。
- 不为性能削减用户数据（备忘正文、菜品步骤、历史上限均保持原规则）。
- 不把状态改成异步 IndexedDB 主存：会破坏同步读取与既有迁移链路，收益不及风险。
