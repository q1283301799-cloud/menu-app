# I18N 待翻译清单（部分翻译 Beta）

> 由 `python scripts/i18n_audit.py` 自动生成。当前 English / 日本語 / 한국어 / Español / Français / Deutsch / Русский 为**部分翻译 Beta**：
> v3.150 起已通过 `i18n-auto.js`（本地离线翻译模型生成的机器翻译初稿）补齐全部可静态提取的中文文案；v3.151 起拆分为 `i18n-auto-<lang>.js` 按需加载并加入高频术语表校对；
> 少数含运行时拼接/模板表达式的动态文案仍需逐页人工校对，以下列出静态扫描中未命中自动/基础字典的条目（按长度倒序）。
> 这些中文回退不是功能 Bug；逐页补齐后重新运行脚本即可看到数量下降。

- 中文文案 key 总数（EN 基础 + 自动字典）：3292
- 各语言字典覆盖：en 3292/3292、ja 3292/3292、ko 3292/3292、es 3292/3292、fr 3292/3292、de 3292/3292、ru 3292/3292
- index.html 未覆盖可见中文条目：0
- app-core.js 未覆盖中文字符串字面量：1
- assets/js 独立模块未覆盖中文字符串字面量：3（tools-hub.js 2、media-extras.js 1）

## 1. index.html 未翻译可见文本（优先补齐）


## 2. app-core.js 未翻译字符串字面量（含 toast/动态卡片，按页逐步迁移）

- [ ] `${m.pinned?'取消置顶':'置顶'}`

## 3. assets/js 独立模块未翻译字符串字面量（v3.147 起纳入 drinks-module / menu-modules / backup-tools 等）

### tools-hub.js（2 条，共 70 条中文串）

- [ ] `构建设置子标签失败:`
- [ ] `激活设置子标签失败:`

### media-extras.js（1 条，共 135 条中文串）

- [ ] `自定义文件夹`

