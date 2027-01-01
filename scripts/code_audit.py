#!/usr/bin/env python3
"""MenuApp 代码治理审计（v3.135）。

只读扫描源码，输出结构化体检结果；--check 模式用于 CI 守卫：
  - 超大核心文件行数预算
  - 空 catch 基线不得增长
  - 明确移除的功能不得通过 state / 路由重新出现
  - 治理文档与关键回归测试必须存在

不依赖第三方包，Windows / Linux 均可运行。
"""
import argparse
import os
import re
import subprocess
import sys
from collections import Counter, defaultdict
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'android', 'app', 'assets')
INDEX = os.path.join(ASSETS, 'index.html')
JS_DIR = os.path.join(ASSETS, 'js')

# 核心文件行数预算：只允许小幅自然波动，新增功能应拆到独立模块而不是继续堆代码。
# 超过预算时 --check 失败；如确需调整，必须在 PR/变更记录中说明拆分计划。
LINE_BUDGETS = {
    'android/app/assets/index.html': 14900,
    'android/app/src/com/dsh/menu/MainActivity.java': 3750,
    'android/app/src/com/dsh/menu/NativeStorageBreakdown.java': 250,
    'android/app/src/com/dsh/menu/NativeImageImportManager.java': 340,
    'android/app/src/com/dsh/menu/NativePdfManager.java': 180,
    'android/app/src/com/dsh/menu/NativeFontManager.java': 240,
    'android/app/src/com/dsh/menu/NativeMediaActions.java': 400,
    'android/app/src/com/dsh/menu/NativeVoiceManager.java': 120,
    'android/app/src/com/dsh/menu/NativeMigrationManager.java': 1500,
    'android/app/src/com/dsh/menu/NativeDownloadManager.java': 1500,
    'android/app/src/com/dsh/menu/NativeMusicManager.java': 1500,
    'android/app/src/com/dsh/menu/NativeP2PManager.java': 1500,
    'android/app/src/com/dsh/menu/NativeBackupBridge.java': 1500,
    'android/app/src/com/dsh/menu/NativeAlarmManager.java': 1500,
    'android/app/src/com/dsh/menu/NativeBarcodeScanner.java': 400,
    'android/app/src/com/dsh/menu/NativeBookScanner.java': 260,
    'android/app/assets/js/app-core.js': 3000,
    'android/app/assets/js/core-runtime.js': 400,
    'android/app/assets/js/core-ui.js': 250,
    'android/app/assets/js/core-state.js': 360,
    'android/app/assets/js/appearance-apply.js': 260,
    'android/app/assets/js/liquid-glass-boot.js': 180,
    'android/app/assets/js/cooking-mode.js': 420,
    'android/app/assets/js/core-directory.js': 320,
    'android/app/assets/js/dish-library-config.js': 220,
    'android/app/assets/js/menu-export-import.js': 380,
    'android/app/assets/js/core-update.js': 220,
    'android/app/assets/js/log-panel.js': 260,
    'android/app/assets/js/drinks-barcode.js': 340,
    'android/app/src/com/dsh/menu/NativeUpdateManager.java': 280,
    'android/app/src/com/dsh/menu/NativeLocaleHelper.java': 120,
    'android/app/src/com/dsh/menu/ThumbCache.java': 150,
    'android/app/src/com/dsh/menu/MigrationUtil.java': 80,
    'android/app/src/com/dsh/menu/PlayerUiUtil.java': 80,
    'android/app/assets/js/appearance-core.js': 360,
    'android/app/assets/js/app-deep-links.js': 130,
    'android/app/assets/js/backup-crypto.js': 150,
    'android/app/assets/js/data-health.js': 360,
    'android/app/assets/js/release-signature.js': 100,
    'android/app/assets/js/timer-core.js': 480,
    'android/app/assets/js/settings-subnav-dom.js': 155,
    'android/app/assets/js/backup-domain.js': 1100,
    'android/app/assets/js/file-migration.js': 260,
    'android/app/assets/js/backup-webdav.js': 360,
    'android/app/assets/js/settings-subnav.js': 600,
    'android/app/assets/js/settings-search.js': 360,
    'android/app/assets/js/settings-dirty-guard.js': 280,
    'android/app/assets/js/settings-share.js': 180,
    'android/app/assets/js/settings-registry.js': 100,
    'android/app/assets/js/settings-registry-data.js': 80,
    'android/app/assets/js/storage-layer.js': 620,
    'android/app/assets/js/tools-hub.js': 560,
    'android/app/assets/js/book-library.js': 420,
    'android/app/assets/js/book-text-extract.js': 460,
    'android/app/assets/js/book-module.js': 380,
    'android/app/assets/js/book-reader.js': 540,
    'android/app/assets/js/book-scan.js': 170,
    'android/app/assets/js/memo-module.js': 560,
    'android/app/assets/js/body-module.js': 460,
    'android/app/assets/js/about-module.js': 800,  # v3.169: APP_CHANGELOG 每版本追加，非业务逻辑增长
    'android/app/src/com/dsh/menu/NativeSensorManager.java': 420,
    'android/app/src/com/dsh/menu/NativeStorageLayout.java': 420,
    'android/app/src/com/dsh/menu/NativeStorageBrowser.java': 430,
    'android/app/assets/js/storage-files.js': 400,
    'desktop/storage-files.js': 420,
    'android/app/assets/js/settings-theme.js': 380,
    'android/app/assets/js/ingredient-parser.js': 360,
    'android/app/assets/js/ingredient-editor.js': 170,
    'android/app/assets/js/ingredient-classifier.js': 180,
    'android/app/assets/js/dish-list.js': 420,
    'android/app/assets/js/dish-form.js': 540,
    'android/app/assets/js/dish-crud.js': 1260,
    'android/app/assets/js/stats-random.js': 340,
    'android/app/assets/js/stats-plan-week.js': 520,
    'android/app/assets/js/stats-plan.js': 680,
    'android/app/assets/js/state-migration.js': 900,
    'android/app/assets/js/core-utils.js': 220,
    'android/app/assets/js/error-report.js': 360,
    'android/app/assets/js/time-utils.js': 80,
    'android/app/assets/js/sanitize-utils.js': 80,
    'android/app/assets/js/search-utils.js': 220,
    'android/app/assets/js/sync-safety.js': 110,
    'android/app/assets/js/pantry-extras.js': 130,
    'android/app/assets/js/menu-pack.js': 280,
    'android/app/assets/js/recipe-import.js': 420,
    'android/app/assets/js/i18n-core.js': 500,
    'android/app/assets/js/storage-overview.js': 460,
    'android/app/assets/js/diagnostics.js': 250,
    'android/app/assets/js/menu-modules.js': 1100,
    'android/app/assets/js/menu-analytics.js': 140,
    'android/app/assets/js/potato-corpse-model.js': 120,
    'android/app/assets/js/platform-bridge.js': 80,
    'android/app/assets/js/media-service.js': 160,
    'android/app/assets/js/diary-module.js': 300,
    'android/app/assets/js/wall-module.js': 380,
    'android/app/assets/js/kitchen-units.js': 140,
    'android/app/assets/js/kitchen-allergens.js': 120,
    'android/app/assets/js/kitchen-inventory-core.js': 380,
    'android/app/assets/js/kitchen-shared.js': 60,
    'android/app/assets/js/kitchen-cost.js': 110,
    'android/app/assets/js/kitchen-cooking.js': 200,
    'android/app/assets/js/kitchen-shopping.js': 100,
    'android/app/assets/js/kitchen-expiry.js': 90,
    'android/app/assets/js/kitchen-ui.js': 300,
    'android/app/assets/js/kitchen-detail.js': 120,
    'android/app/assets/js/kitchen-history.js': 60,
    'android/app/assets/js/kitchen-dashboard.js': 230,
    'android/app/assets/js/kitchen-weekmenu.js': 280,
    'android/app/assets/js/kitchen-v4.js': 160,
    'desktop/main.js': 200,
    'desktop/shell.js': 70,
    'desktop/errors.js': 60,
    'desktop/ipc.js': 200,
    'desktop/backup.js': 280,
    'desktop/media.js': 790,
    'desktop/migration.js': 1000,
    'desktop/download.js': 100,
    'desktop/update.js': 80,
    'desktop/smoke.js': 60,
    'desktop/deep-link.js': 90,
    'desktop/books.js': 260,
}

# 空 catch 历史基线（v3.133 审计值，v3.168 收紧）。只减不增。
EMPTY_CATCH_BUDGET = {
    'android/app/assets/index.html': 0,
    'android/app/assets/js': 96,   # v3.168: 关键数据/媒体/备份模块 181 处空 catch 改为结构化上报
    'android/app/src': 117,        # v3.168: 存储/下载/局域网/备份关键路径改为 Log.w
    'desktop': 0,                  # v3.168: 桌面模块全部改为 errors.js 结构化上报
}

FORBIDDEN_CODE_PATTERNS = [
    (r'\bstate\.trash\b', '回收站状态 state.trash'),
    (r'\bstate\.trashDishes\b', '回收站状态 state.trashDishes'),
    (r'\bstate\.dishHistory\b', '菜谱版本历史 state.dishHistory'),
    (r'\bstate\.dishVersions\b', '菜谱版本历史 state.dishVersions'),
    (r'\bstate\.tagGroups\b', '两级标签 state.tagGroups'),
    (r'\bstate\.recipeExplore\b', '菜谱探索 state.recipeExplore'),
    (r'data-view="trash"', '回收站入口'),
    (r'data-view="explore"', '菜谱探索入口'),
    (r'\brenderTrash\s*\(', '回收站渲染函数'),
    (r'\brenderRecipeExplore\s*\(', '菜谱探索渲染函数'),
]

REQUIRED_DOCS = [
    'AI_DEVELOPMENT_RULES.md',
    'docs/ARCHITECTURE.md',
    'docs/API-CONTRACTS.md',
    'docs/DATABASE-SCHEMA.md',
    'docs/REGRESSION-CHECKLIST.md',
    'docs/CODE_AUDIT-v3.133.md',
    'docs/CODE_AUDIT-v3.134.md',
    'docs/CODE_AUDIT-v3.135.md',
]

REQUIRED_TESTS = [
    'tests/run-headless-tests.mjs',
    'tests/sim-device/android-wall-picker-3132.mjs',
    'tests/sim-device/android-wall-upload-3131.mjs',
    'tests/wall-native-3132-test.mjs',
    'tests/desktop-smoke.mjs',
    'tests/desktop-migration-native-test.mjs',
    'tests/desktop-storage-overview-test.mjs',
    'tests/desktop-atomic-write-test.mjs',
    'tests/storage-sparse-test.mjs',
    'tests/services-3134-test.mjs',
    'tests/sim-device/android-services-3134.mjs',
    'tests/modules-3135-test.mjs',
    'tests/sim-device/android-modules-3135.mjs',
]

BRIDGE_METHODS = [
    'pickImage', 'pickWallImages', 'saveWallPhoto', 'saveDiaryPhoto', 'deleteImage',
    'saveFileEx', 'pickVideo', 'getImageDir', 'saveMemo', 'deleteMemo',
]


def relpath(p):
    return os.path.relpath(p, ROOT).replace(os.sep, '/')


def read_text(p):
    for enc in ('utf-8-sig', 'utf-8'):
        try:
            with open(p, encoding=enc) as f:
                return f.read()
        except UnicodeDecodeError:
            continue
    with open(p, encoding='utf-8', errors='replace') as f:
        return f.read()


def count_lines(text):
    return len(text.splitlines())


def exists(rel):
    return os.path.isfile(os.path.join(ROOT, rel))


def collect_code_files():
    files = []
    for base in (ASSETS, os.path.join(ROOT, 'android', 'app', 'src'),
                 os.path.join(ROOT, 'desktop'), os.path.join(ROOT, 'scripts')):
        if not os.path.isdir(base):
            continue
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = [d for d in dirnames if d not in ('node_modules', 'build', 'tools', 'dist', 'dist-desktop')]
            for fn in filenames:
                if fn.endswith(('.js', '.mjs', '.java', '.py', '.ps1', '.html', '.sh')):
                    files.append(os.path.join(dirpath, fn))
    # tests: 只统计非产物测试脚本
    test_root = os.path.join(ROOT, 'tests')
    if os.path.isdir(test_root):
        for dirpath, dirnames, filenames in os.walk(test_root):
            if 'artifacts' in dirpath.replace('\\', '/').split('/'):
                continue
            for fn in filenames:
                if fn.endswith(('.mjs', '.js')):
                    files.append(os.path.join(dirpath, fn))
    return sorted(set(files))


def inventory(files):
    by_area = defaultdict(lambda: {'files': 0, 'lines': 0, 'bytes': 0})
    rows = []
    for p in files:
        rp = relpath(p)
        text = read_text(p)
        lines = count_lines(text)
        size = os.path.getsize(p)
        area = rp.split('/')[0]
        if rp.startswith('android/'):
            area = 'android'
        elif rp.startswith('desktop/'):
            area = 'desktop'
        elif rp.startswith('tests/'):
            area = 'tests'
        elif rp.startswith('scripts/'):
            area = 'scripts'
        by_area[area]['files'] += 1
        by_area[area]['lines'] += lines
        by_area[area]['bytes'] += size
        rows.append((lines, size, rp))
    rows.sort(reverse=True)
    return by_area, rows


def strip_changelog_region(text):
    # APP_CHANGELOG 中会记录历史移除的功能名，不能当作现行实现。
    start = text.find('const APP_CHANGELOG')
    if start < 0:
        return text
    end = text.find('];', start)
    if end < 0:
        return text
    return text[:start] + '\n' + text[end + 2:]


def analyze():
    files = collect_code_files()
    by_area, rows = inventory(files)
    result = {'files': files, 'by_area': by_area, 'rows': rows}

    # 核心文件预算
    budget_rows = []
    for rel, budget in LINE_BUDGETS.items():
        p = os.path.join(ROOT, rel)
        lines = count_lines(read_text(p)) if os.path.isfile(p) else 0
        budget_rows.append({'file': rel, 'lines': lines, 'budget': budget,
                            'ok': os.path.isfile(p) and lines <= budget})
    result['budgets'] = budget_rows

    # 空 catch（按目录统计）
    catch_buckets = Counter()
    catch_examples = defaultdict(list)
    catch_re = re.compile(r'catch\s*(?:\([^)]*\))?\s*\{\s*\}')
    for p in files:
        rp = relpath(p)
        if not rp.endswith(('.js', '.mjs', '.java')):
            continue
        if rp.startswith('tests/') or rp.startswith('scripts/'):
            continue
        text = read_text(p)
        for m in catch_re.finditer(text):
            line = text.count('\n', 0, m.start()) + 1
            if rp.startswith('android/app/assets/js/'):
                bucket = 'android/app/assets/js'
            elif rp == 'android/app/assets/index.html':
                bucket = 'android/app/assets/index.html'
            elif rp.startswith('android/app/src/'):
                bucket = 'android/app/src'
            elif rp.startswith('desktop/'):
                bucket = 'desktop'
            else:
                continue
            catch_buckets[bucket] += 1
            if len(catch_examples[bucket]) < 3:
                catch_examples[bucket].append(f'{rp}:{line}')
    result['catch_counts'] = {k: catch_buckets.get(k, 0) for k in EMPTY_CATCH_BUDGET}
    result['catch_budget'] = EMPTY_CATCH_BUDGET
    result['catch_examples'] = dict(catch_examples)

    # 禁用重新引入的功能
    forbidden_hits = []
    scan_files = [INDEX] + sorted(
        os.path.join(JS_DIR, f) for f in os.listdir(JS_DIR) if f.endswith('.js')
    ) if os.path.isdir(JS_DIR) else [INDEX]
    for p in scan_files:
        if not os.path.isfile(p):
            continue
        text = strip_changelog_region(read_text(p))
        for pattern, label in FORBIDDEN_CODE_PATTERNS:
            for m in re.finditer(pattern, text):
                line = text.count('\n', 0, m.start()) + 1
                forbidden_hits.append({'file': relpath(p), 'line': line, 'label': label})
    result['forbidden'] = forbidden_hits

    # 全局导出、重复函数、窗口/桥调用统计
    exports = []
    dup_functions = []
    bridge_calls = Counter()
    bridge_sites = defaultdict(list)
    storage_calls = Counter()
    danger_calls = Counter()
    for p in scan_files + ([os.path.join(ROOT, 'desktop', 'main.js'), os.path.join(ROOT, 'desktop', 'preload.js')]):
        if not os.path.isfile(p):
            continue
        rp = relpath(p)
        text = read_text(p)
        if p in scan_files:
            text_for_fn = strip_changelog_region(text)
        else:
            text_for_fn = text
        win_exports = re.findall(r'window\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=', text_for_fn)
        exports.append({'file': rp, 'count': len(win_exports), 'names': sorted(set(win_exports))[:8]})
        fn_counter = Counter(re.findall(r'(?m)^\s{0,4}function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(', text_for_fn))
        for name, n in fn_counter.items():
            if n > 1:
                dup_functions.append({'file': rp, 'name': name, 'count': n})
        for m in re.finditer(r'AndroidBridge\.([A-Za-z_$][A-Za-z0-9_$]*)', text_for_fn):
            method = m.group(1)
            if method in BRIDGE_METHODS:
                bridge_calls[method] += 1
                line = text_for_fn.count('\n', 0, m.start()) + 1
                if len(bridge_sites[method]) < 4:
                    bridge_sites[method].append(f'{rp}:{line}')
        storage_calls[rp] = len(re.findall(r'localStorage\.(?:getItem|setItem|removeItem)|safeLS\.(?:get|set|remove)', text_for_fn))
        danger_calls['innerHTML'] += len(re.findall(r'\.innerHTML\s*=', text_for_fn))
        danger_calls['eval'] += len(re.findall(r'\beval\s*\(', text_for_fn))
        danger_calls['new Function'] += len(re.findall(r'new\s+Function\s*\(', text_for_fn))
        danger_calls['JSON.parse'] += len(re.findall(r'JSON\.parse\s*\(', text_for_fn))
        danger_calls['base64'] += len(re.findall(r'base64', text_for_fn, re.I))
    result['exports'] = sorted(exports, key=lambda x: -x['count'])
    result['dup_functions'] = dup_functions
    result['bridge_calls'] = dict(bridge_calls)
    result['bridge_sites'] = dict(bridge_sites)
    result['storage_calls'] = sorted(storage_calls.items(), key=lambda x: -x[1])
    result['danger_calls'] = dict(danger_calls)

    # 关键文档、测试
    result['missing_docs'] = [d for d in REQUIRED_DOCS if not exists(d)]
    result['missing_tests'] = [t for t in REQUIRED_TESTS if not exists(t)]

    # 平台桥方法数量
    main_java = os.path.join(ROOT, 'android', 'app', 'src', 'com', 'dsh', 'menu', 'MainActivity.java')
    result['bridge_interface_count'] = len(re.findall(r'@JavascriptInterface', read_text(main_java))) if os.path.isfile(main_java) else 0

    # 失败项
    failures = []
    for row in budget_rows:
        if not row['ok']:
            failures.append(f"文件超预算: {row['file']} {row['lines']} > {row['budget']}")
    for bucket, count in result['catch_counts'].items():
        budget = EMPTY_CATCH_BUDGET.get(bucket, 0)
        if count > budget:
            failures.append(f'空 catch 增长: {bucket} {count} > {budget}')
    for hit in forbidden_hits:
        failures.append(f"已移除功能重新出现: {hit['label']} @ {hit['file']}:{hit['line']}")
    for d in result['missing_docs']:
        failures.append('缺少治理文档: ' + d)
    for t in result['missing_tests']:
        failures.append('缺少关键回归测试: ' + t)
    result['failures'] = failures
    return result


def render_markdown(result):
    out = []
    out.append('# MenuApp 代码体检报告（v3.135）')
    out.append('')
    out.append(f'> 生成日期：{date.today().isoformat()}  ')
    out.append('> 工具：`python scripts/code_audit.py`（可重复生成）  ')
    out.append('> 范围：当前工作区源码、测试脚本、治理文档；不含构建产物与历史二进制。')
    out.append('')
    out.append('## 1. 结论与基线')
    out.append('')
    total_files = sum(v['files'] for v in result['by_area'].values())
    total_lines = sum(v['lines'] for v in result['by_area'].values())
    out.append(f'- 统计源码/测试/脚本文件 **{total_files}** 个，共 **{total_lines}** 行。')
    out.append(f'- `MainActivity.java` 暴露 `@JavascriptInterface` 方法 **{result["bridge_interface_count"]}** 个。')
    out.append('- 本次只建立审计、规范、备份、分支与回归清单，不做大规模重写；下一阶段按模块边界逐步迁移。')
    out.append('')
    out.append('| 区域 | 文件数 | 行数 | 字节 |')
    out.append('| --- | ---: | ---: | ---: |')
    for area in sorted(result['by_area']):
        v = result['by_area'][area]
        out.append(f"| {area} | {v['files']} | {v['lines']} | {v['bytes']} |")
    out.append('')
    out.append('## 2. 超大文件与行数预算')
    out.append('')
    out.append('| 文件 | 当前行数 | 预算 | 状态 |')
    out.append('| --- | ---: | ---: | --- |')
    for row in result['budgets']:
        out.append(f"| `{row['file']}` | {row['lines']} | {row['budget']} | {'OK' if row['ok'] else '超出'} |")
    out.append('')
    out.append('超出预算时必须在后续版本拆分职责，不得继续向单文件尾部追加功能。')
    out.append('')
    out.append('## 3. 重复逻辑与全局边界')
    out.append('')
    out.append('### 3.1 模块对 window 的导出')
    out.append('')
    out.append('| 文件 | window 赋值数 | 示例 |')
    out.append('| --- | ---: | --- |')
    for e in result['exports']:
        names = ', '.join('`' + n + '`' for n in e['names'][:6]) or '—'
        out.append(f"| `{e['file']}` | {e['count']} | {names} |")
    out.append('')
    out.append('### 3.2 单文件内重复顶层函数名')
    out.append('')
    if result['dup_functions']:
        out.append('| 文件 | 函数名 | 次数 |')
        out.append('| --- | --- | ---: |')
        for d in result['dup_functions']:
            out.append(f"| `{d['file']}` | `{d['name']}` | {d['count']} |")
    else:
        out.append('未发现单文件内重复顶层函数名。')
    out.append('')
    out.append('## 4. 空 catch 基线（只减不增）')
    out.append('')
    out.append('| 区域 | 当前数量 | 基线 | 状态 |')
    out.append('| --- | ---: | ---: | --- |')
    for bucket in result['catch_counts']:
        cur = result['catch_counts'][bucket]
        base = result['catch_budget'][bucket]
        out.append(f"| `{bucket}` | {cur} | {base} | {'OK' if cur <= base else '超出'} |")
    out.append('')
    if result['catch_examples']:
        out.append('示例位置：' + '；'.join(
            f'`{k}`: ' + ', '.join(f'`{x}`' for x in v) for k, v in result['catch_examples'].items()
        ))
        out.append('')
    out.append('新代码禁止空 catch；历史存量按区域封顶，修改涉及文件时优先补日志或明确处理。')
    out.append('')
    out.append('## 5. 平台桥与存储耦合点')
    out.append('')
    out.append('### 5.1 前端直接调用 AndroidBridge')
    out.append('')
    out.append('| 桥方法 | 调用次数 | 示例位置 |')
    out.append('| --- | ---: | --- |')
    for m in BRIDGE_METHODS:
        if m in result['bridge_calls']:
            out.append(f"| `{m}` | {result['bridge_calls'][m]} | " + ', '.join(f'`{x}`' for x in result['bridge_sites'].get(m, [])) + ' |')
    out.append('')
    out.append('这些调用点是 Stage 2 引入 `PlatformBridge` / `MediaService` 的迁移清单；迁移前不得改变现有行为。')
    out.append('')
    out.append('### 5.2 localStorage / 存储封装直接使用')
    out.append('')
    out.append('| 文件 | 调用次数 |')
    out.append('| --- | ---: |')
    for f, n in result['storage_calls']:
        if n:
            out.append(f'| `{f}` | {n} |')
    out.append('')
    out.append('### 5.3 高风险模式计数（仅监控）')
    out.append('')
    out.append('| 模式 | 次数 |')
    out.append('| --- | ---: |')
    for k in ('innerHTML', 'eval', 'new Function', 'JSON.parse', 'base64'):
        out.append(f"| `{k}` | {result['danger_calls'].get(k, 0)} |")
    out.append('')
    out.append('`innerHTML` 必须继续配合 `esc()` / 纯文本拼接；`base64` 相关旧迁移路径不得扩大。')
    out.append('')
    out.append('## 6. 已移除功能防回归')
    out.append('')
    if result['forbidden']:
        out.append('发现以下禁用状态/入口，必须移除：')
        out.append('')
        for hit in result['forbidden']:
            out.append(f"- {hit['label']}：`{hit['file']}:{hit['line']}`")
    else:
        out.append('未发现回收站、菜谱版本历史、两级标签、菜谱探索的现行状态/入口代码。')
    out.append('')
    out.append('## 7. 治理文档与关键测试')
    out.append('')
    out.append('- 文档：' + ('全部存在' if not result['missing_docs'] else '缺失 ' + ', '.join(result['missing_docs'])))
    out.append('- 关键回归测试：' + ('全部存在' if not result['missing_tests'] else '缺失 ' + ', '.join(result['missing_tests'])))
    out.append('')
    out.append('## 8. 后续改造顺序（不一次性重写）')
    out.append('')
    out.append('1. **已完成（v3.133）**：稳定分支/tag、完整源码与 Git 备份、AI 开发规范、架构/契约/数据/回归文档、代码审计脚本与 CI 守卫。')
    out.append('2. **已完成（v3.134 / Stage 2）**：抽出 `PlatformBridge` / `MediaService`，迁移 `menu-modules.js` 的成果墙/日记选图与照片保存、目录归档及 CSV/文本导出。')
    out.append('3. **已完成（v3.135 / Stage 3）**：将烹饪日记与菜品成果墙拆为 `diary-module.js` / `wall-module.js`，原生选图调度迁入 `MediaService`，并迁移 `index.html` 内联脚本的 `saveFileEx` / `pickFolder` / `deleteImage` / `pickImage` 媒体文件桥调用。')
    out.append('4. **Stage 4**：统一媒体引用模型与备份完整性校验；继续保留现有 localStorage 数据兼容迁移。')
    out.append('5. **Stage 5**：把真机回归清单与 CI 无头测试分层执行；所有新修复必须补充对应回归用例。')
    out.append('')
    out.append('## 9. 校验状态')
    out.append('')
    if result['failures']:
        out.append('`--check` 未通过：')
        out.append('')
        for f in result['failures']:
            out.append('- ' + f)
    else:
        out.append('`python scripts/code_audit.py --check`：PASS（预算、空 catch、禁用功能、文档与关键测试均达标）。')
    out.append('')
    return '\n'.join(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true', help='CI 守卫模式，失败返回非零')
    ap.add_argument('--report', help='输出 Markdown 报告路径')
    args = ap.parse_args()
    result = analyze()
    if args.report:
        report_path = args.report if os.path.isabs(args.report) else os.path.join(ROOT, args.report)
        with open(report_path, 'w', encoding='utf-8', newline='') as f:
            f.write(render_markdown(result))
        print('report written:', relpath(report_path))
    if args.check:
        if result['failures']:
            for f in result['failures']:
                print('FAIL ' + f)
            print('CODE AUDIT FAIL')
            return 1
        total_catch = sum(result['catch_counts'].values())
        print(f"PASS code audit | budgets={len(result['budgets'])} emptyCatchBaseline={total_catch} "
              f"bridgeMethods={result['bridge_interface_count']} forbidden=0 docs={len(REQUIRED_DOCS)} tests={len(REQUIRED_TESTS)}")
        return 0
    for row in result['budgets']:
        print(f"{'PASS' if row['ok'] else 'FAIL'} budget {row['file']} {row['lines']}/{row['budget']}")
    print('catch:', result['catch_counts'])
    print('forbidden:', len(result['forbidden']))
    print('missing docs:', result['missing_docs'])
    print('missing tests:', result['missing_tests'])
    if result['failures']:
        for f in result['failures']:
            print('FAIL', f)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())