#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Menu App v3.146 — i18n 待翻译中文 key 静态扫描。
扫描 index.html 可见文本与 app-core.js 中 EN 基础字典，输出 docs/I18N-TODO.md。
多语言仍为“部分翻译 Beta”：本脚本只生成待办清单，不伪造翻译。
用法：
  python scripts/i18n_audit.py          # 重新生成 docs/I18N-TODO.md
  python scripts/i18n_audit.py --check  # CI 校验清单存在且含 Beta 标注
"""
import html
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, 'android', 'app', 'assets', 'index.html')
CORE = os.path.join(ROOT, 'android', 'app', 'assets', 'js', 'app-core.js')
OUT = os.path.join(ROOT, 'docs', 'I18N-TODO.md')
CJK = re.compile(r'[\u4e00-\u9fff]')


def read(p):
    with open(p, 'r', encoding='utf-8') as f:
        return f.read()


def strip_html(src):
    s = re.sub(r'<script\b.*?</script>', ' ', src, flags=re.I | re.S)
    s = re.sub(r'<style\b.*?</style>', ' ', s, flags=re.I | re.S)
    s = re.sub(r'<!--.*?-->', ' ', s, flags=re.S)
    s = re.sub(r'<[^>]+>', '\n', s)
    out = []
    for line in s.splitlines():
        t = html.unescape(line).strip()
        if t and CJK.search(t) and len(t) >= 2:
            out.append(re.sub(r'\s+', ' ', t))
    return out


def en_keys(core):
    m = re.search(r'const EN\s*=\s*\{(.*?)\n\};', core, flags=re.S)
    if not m:
        return set()
    keys = set()
    for km in re.finditer(r"(?:'((?:\\.|[^'\\])*)'|\"((?:\\.|[^\"\\])*)\")\s*:", m.group(1)):
        k = km.group(1) if km.group(1) is not None else km.group(2)
        if CJK.search(k):
            keys.add(k.strip())
    return keys


def js_chinese_literals(core):
    s = core
    found = set()
    for m in re.finditer(r"'((?:\\.|[^'\\])*)'|\"((?:\\.|[^\"\\])*)\"", s):
        v = m.group(1) if m.group(1) is not None else m.group(2)
        if CJK.search(v) and 2 <= len(v) <= 160:
            v = v.replace('\\n', ' ').strip()
            if v and not re.match(r'^[\u4e00-\u9fff]{1,3}[:：]$', v):
                found.add(v)
    return found


def covered(text, keys):
    if text in keys:
        return True
    # 字典 key 覆盖长句的一部分也视为部分覆盖；仅完全匹配算已覆盖
    return False


def main():
    if '--check' in sys.argv:
        if not os.path.exists(OUT):
            print('缺少 docs/I18N-TODO.md'); return 1
        txt = read(OUT)
        if '部分翻译' not in txt or '待翻译' not in txt:
            print('docs/I18N-TODO.md 缺少 Beta 标注'); return 1
        print('i18n TODO 清单存在且带部分翻译 Beta 标注'); return 0
    src = read(INDEX)
    core = read(CORE)
    keys = en_keys(core)
    texts = strip_html(src)
    missing_html = sorted({t for t in texts if not covered(t, keys)}, key=lambda x: (-len(x), x))
    js_lits = js_chinese_literals(core)
    missing_js = sorted({t for t in js_lits if not covered(t, keys)}, key=lambda x: (-len(x), x))
    lines = []
    lines.append('# I18N 待翻译清单（部分翻译 Beta）')
    lines.append('')
    lines.append('> 由 `python scripts/i18n_audit.py` 自动生成。当前 English / 日本語 / 한국어 / Español / Français / Deutsch / Русский 为**部分翻译 Beta**：')
    lines.append('> 深层页面仍可能保留中文原文；以下为静态扫描出未命中 EN 基础字典的中文文案（按长度倒序）。')
    lines.append('> 这些中文回退不是功能 Bug；逐页补齐后重新运行脚本即可看到数量下降。')
    lines.append('')
    lines.append(f'- EN 基础字典中文 key 数：{len(keys)}')
    lines.append(f'- index.html 未覆盖可见中文条目：{len(missing_html)}')
    lines.append(f'- app-core.js 未覆盖中文字符串字面量：{len(missing_js)}')
    lines.append('')
    lines.append('## 1. index.html 未翻译可见文本（优先补齐）')
    lines.append('')
    for t in missing_html[:300]:
        lines.append('- [ ] ' + t.replace('|', '\\|'))
    if len(missing_html) > 300:
        lines.append(f'- …其余 {len(missing_html) - 300} 条见脚本重新运行结果')
    lines.append('')
    lines.append('## 2. app-core.js 未翻译字符串字面量（含 toast/动态卡片，按页逐步迁移）')
    lines.append('')
    for t in missing_js[:300]:
        lines.append('- [ ] `' + t.replace('`', '\\`').replace('\n', ' ') + '`')
    if len(missing_js) > 300:
        lines.append(f'- …其余 {len(missing_js) - 300} 条见脚本重新运行结果')
    lines.append('')
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(lines) + '\n')
    print(f'i18n TODO 已生成：HTML {len(missing_html)} 条，JS {len(missing_js)} 条，EN key {len(keys)} 个')
    return 0


if __name__ == '__main__':
    sys.exit(main())