#!/usr/bin/env python3
"""v3.158 Android 原生文案 i18n 审计。

WebView 内的 JS 字典不覆盖原生通知、桌面小组件、系统弹窗与 res/values。
本脚本：
1) 检查 res/values/strings.xml 的 key 在 values-en/de/es/fr/ja/ko/ru 是否全部存在且非空；
2) 扫描 Java 源文件中硬编码中文文案，按 Notification / Dialog / Widget / Toast / Other 分类输出清单；
3) --check 时可与 scripts/i18n_native_baseline.json 对比，硬编码计数增加则失败（CI 门禁）。
4) --write 生成 docs/I18N-NATIVE-AUDIT.md 与基线。
"""
import collections, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'android', 'app', 'src')
RES = os.path.join(ROOT, 'android', 'app', 'res')
OUT_MD = os.path.join(ROOT, 'docs', 'I18N-NATIVE-AUDIT.md')
BASELINE = os.path.join(ROOT, 'scripts', 'i18n_native_baseline.json')
LANGS = ['en', 'de', 'es', 'fr', 'ja', 'ko', 'ru']
CJK = re.compile(r'[\u4e00-\u9fff]')
STR = re.compile(r'"((?:[^"\\\n]|\\.)*[\u4e00-\u9fff](?:[^"\\\n]|\\.)*)"')

def res_keys(path):
    if not os.path.exists(path):
        return {}
    s = open(path, encoding='utf-8').read()
    return {m.group(1): m.group(2) for m in re.finditer(r'<string\s+name="([^"]+)"[^>]*>(.*?)</string>', s, re.S)}

def classify(src, start, fname):
    ctx = src[max(0, start - 140):start]
    if 'Toast' in ctx:
        return 'Toast'
    if 'Notification' in ctx or '.setContentTitle' in ctx or 'NotificationChannel' in ctx:
        return 'Notification'
    if 'AlertDialog' in ctx or 'Dialog' in ctx or '.setTitle(' in ctx or '.setMessage(' in ctx or '.setPositiveButton' in ctx or '.setNegativeButton' in ctx:
        return 'Dialog'
    if 'Widget' in fname or 'views.setTextViewText' in ctx:
        return 'Widget'
    # v3.167 将内部日志/异常从 Other 中单列，便于区分真正待迁移的原生 UI 文案
    if re.search(r'(?<![A-Za-z])(Log\.|log\.|LogCat|println|printStackTrace|logInfo|logWarn|logError)', ctx):
        return 'Log'
    if 'throw new' in ctx or re.search(r'new\s+\w+Exception', ctx):
        return 'Exception'
    return 'Other'

def scan():
    base = res_keys(os.path.join(RES, 'values', 'strings.xml'))
    missing = {}
    for lang in LANGS:
        rk = res_keys(os.path.join(RES, f'values-{lang}', 'strings.xml'))
        miss = [k for k in base if not rk.get(k, '').strip()]
        missing[lang] = miss
    items = []
    per_file = collections.Counter()
    cats = collections.Counter()
    for d, _, fs in os.walk(SRC):
        for f in sorted(fs):
            if not f.endswith('.java'):
                continue
            p = os.path.join(d, f)
            s = open(p, encoding='utf-8').read()
            for m in STR.finditer(s):
                text = m.group(1)
                line = s.count('\n', 0, m.start()) + 1
                cat = classify(s, m.start(), f)
                items.append({'file': f, 'line': line, 'category': cat, 'text': text})
                per_file[f] += 1
                cats[cat] += 1
    return base, missing, items, dict(per_file), dict(cats)

def md(base, missing, items, per_file, cats):
    lines = ['# Android 原生文案 i18n 审计（v3.158）', '',
             '由 `python3 scripts/i18n_native_audit.py --write` 生成；CI 使用 `--check` 防止硬编码文案继续增加。', '',
             '## 1. 资源字符串覆盖', '',
             f'- 默认资源 `res/values/strings.xml`：{len(base)} 条',
             f'- 已补充语言目录：{", ".join("values-" + l for l in LANGS)}',
             '- 覆盖结果：' + ('全部语言 100% 覆盖' if all(not v for v in missing.values()) else '存在缺失，见下表'), '']
    if any(missing.values()):
        lines += ['| 语言 | 缺失 key |', '|---|---|'] + [f'| {k} | {", ".join(v)} |' for k, v in missing.items() if v] + ['']
    lines += ['## 2. Java 硬编码中文清单统计', '',
              f'- 总计：{len(items)} 条（仅作审计基线，不阻断现有代码；新增会触发 CI 失败）',
              '- 分类：' + '，'.join(f'{k} {v}' for k, v in sorted(cats.items())), '',
              '| 文件 | 条数 |', '|---|---|'] + [f'| {k} | {v} |' for k, v in sorted(per_file.items(), key=lambda x: -x[1])[:20]] + ['']
    critical = [x for x in items if x['category'] in ('Notification', 'Dialog', 'Widget', 'Toast')]
    lines += ['## 3. 通知 / 弹窗 / 小组件 / Toast 优先校对清单', '',
              '| 文件:行 | 类别 | 文案 |', '|---|---|---|']
    for x in critical[:200]:
        lines.append(f"| {x['file']}:{x['line']} | {x['category']} | {x['text'].replace('|', '/')} |")
    lines += ['', '## 4. 后续建议', '',
              '- 将上表高优先级文案迁移到 `res/values/strings.xml`，并在 7 个语言目录同步译校。',
              '- 原生通知/小组件语言目前跟随 Android 系统 locale；WebView 内语言切换不影响系统组件，属于预期行为。',
              '- 每次新增原生 UI 文案时同步更新基线并补对应语言资源。', '']
    return '\n'.join(lines)

def main():
    base, missing, items, per_file, cats = scan()
    write = '--write' in sys.argv
    check = '--check' in sys.argv
    miss_total = sum(len(v) for v in missing.values())
    print(f'Native i18n: resources={len(base)} langs={len(LANGS)} missing={miss_total} hardcoded={len(items)} cats={cats} files={len(per_file)}')
    if miss_total:
        print('MISSING ' + json.dumps(missing, ensure_ascii=False))
    if write:
        open(OUT_MD, 'w', encoding='utf-8').write(md(base, missing, items, per_file, cats))
        json.dump({'total': len(items), 'categories': cats, 'files': per_file}, open(BASELINE, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
        print(f'WROTE {OUT_MD} and {BASELINE}')
    if check:
        if miss_total:
            print('FAIL native resource strings missing')
            return 1
        if os.path.exists(BASELINE):
            old = json.load(open(BASELINE, encoding='utf-8'))
            if len(items) > old.get('total', 0):
                print(f'FAIL hardcoded Chinese count increased: {old.get("total")} -> {len(items)}')
                return 1
            for f, n in per_file.items():
                if n > old.get('files', {}).get(f, 0):
                    print(f'FAIL {f}: hardcoded Chinese {old.get("files", {}).get(f, 0)} -> {n}')
                    return 1
        print('PASS native i18n audit')
    return 0

if __name__ == '__main__':
    sys.exit(main())
