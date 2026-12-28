#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Menu App v3.147 — i18n 待翻译中文 key 静态扫描。
扫描 index.html 可见文本、app-core.js 与 assets/js 下全部模块（含 drinks-module 等独立模块）中未命中 EN 基础字典的中文字符串，
输出 docs/I18N-TODO.md。多语言仍为“部分翻译 Beta”：本脚本只生成待办清单，不伪造翻译。
用法：
  python scripts/i18n_audit.py          # 重新生成 docs/I18N-TODO.md
  python scripts/i18n_audit.py --check  # CI 校验清单存在且含 Beta 标注
"""
import html
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, 'android', 'app', 'assets', 'index.html')
JS_DIR = os.path.join(ROOT, 'android', 'app', 'assets', 'js')
CORE = os.path.join(JS_DIR, 'app-core.js')
I18N_CORE = os.path.join(JS_DIR, 'i18n-core.js')
AUTO = os.path.join(JS_DIR, 'i18n-auto.js')
KEYS = os.path.join(JS_DIR, 'i18n-auto-keys.js')
LANGS = ('en', 'ja', 'ko', 'es', 'fr', 'de', 'ru')
OUT = os.path.join(ROOT, 'docs', 'I18N-TODO.md')
CJK = re.compile(r'[\u4e00-\u9fff]')


def read(p):
    with open(p, 'r', encoding='utf-8') as f:
        return f.read()


def js_module_files():
    if not os.path.isdir(JS_DIR):
        return []
    core = os.path.normcase(os.path.abspath(CORE))
    return [os.path.join(JS_DIR, f) for f in sorted(os.listdir(JS_DIR))
            if f.endswith('.js') and not f.startswith('i18n-auto') and f not in ('i18n-core.js', 'search-utils.js', 'about-module.js', 'ingredient-classifier.js') and os.path.normcase(os.path.abspath(os.path.join(JS_DIR, f))) != core]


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


def auto_dicts():
    """v3.151：逐语言读取 i18n-auto-<lang>.js（兼容旧单文件 i18n-auto.js）。

    v3.177：7 语言共享 i18n-auto-keys.js 的中文 key 数组，各语言文件只保存译文数组；
    若共享 key 文件不存在则回退旧格式（每语言完整 key:value 对象）。
    """
    data = {}
    if os.path.exists(KEYS):
        ktxt = read(KEYS)
        km = re.search(r'__menuAutoI18nKeys\s*=\s*(\[.*\])\s*;', ktxt, flags=re.S)
        if km:
            try:
                keys = json.loads(km.group(1))
            except Exception:
                keys = None
            if isinstance(keys, list):
                for lang in LANGS:
                    path = os.path.join(JS_DIR, 'i18n-auto-%s.js' % lang)
                    if not os.path.exists(path):
                        continue
                    txt = read(path)
                    m = re.search(r'__menuAutoI18nValues\(\s*["\']([a-z]+)["\']\s*,\s*(\[.*\])\s*\)\s*;', txt, flags=re.S)
                    if not m:
                        continue
                    try:
                        vals = json.loads(m.group(2))
                    except Exception:
                        continue
                    d = {}
                    for i, k in enumerate(keys):
                        if i < len(vals) and isinstance(vals[i], str):
                            d[k] = vals[i]
                    if d:
                        data.setdefault(m.group(1), {}).update(d)
                if data:
                    return data
    for lang in LANGS:
        path = os.path.join(JS_DIR, 'i18n-auto-%s.js' % lang)
        if not os.path.exists(path):
            continue
        txt = read(path)
        m = re.search(r'__menuMergeI18n\(\s*(\{.*\})\s*\);', txt, flags=re.S)
        if not m:
            continue
        try:
            part = json.loads(m.group(1))
        except Exception:
            continue
        for k, v in part.items():
            if isinstance(v, dict):
                data.setdefault(k, {}).update(v)
    if not data and os.path.exists(AUTO):
        txt = read(AUTO)
        m = re.search(r'__menuMergeI18n\(\s*(\{.*\})\s*\);', txt, flags=re.S)
        if m:
            try:
                parsed = json.loads(m.group(1))
                data = {k: v for k, v in parsed.items() if isinstance(v, dict)}
            except Exception:
                data = {}
    return data


def collect_all_keys(core, src):
    """与 build_i18n_auto.collect_keys 对齐的静态可提取 key 全集。"""
    keys = set(base_lang_keys(core).get('en', set()))
    keys.update(strip_html(src))
    keys.update(js_chinese_literals(core))
    for path in js_module_files():
        keys.update(js_chinese_literals(read(path)))
    return sorted((k for k in keys if k and '${' not in k), key=lambda x: (len(x), x))


def parse_dict_body(body):
    keys = set()
    for km in re.finditer(r"(?:'((?:\\.|[^'\\])*)'|\"((?:\\.|[^\"\\])*)\")\s*:", body):
        k = km.group(1) if km.group(1) is not None else km.group(2)
        if CJK.search(k):
            keys.add(k.strip())
    return keys


def base_dict_source(core):
    """v3.152：基础字典已拆到 i18n-core.js，与 app-core 合并后再解析。"""
    if 'const EN' in core and 'const LANG_DICTS' in core:
        return core
    if os.path.exists(I18N_CORE):
        return core + '\n' + read(I18N_CORE)
    return core


def base_lang_keys(core):
    """基础人工校对字典（EN + LANG_DICTS 内 ja/ko/es/fr/de/ru）的 key 集合。"""
    core = base_dict_source(core)
    out = {lang: set() for lang in ('en', 'ja', 'ko', 'es', 'fr', 'de', 'ru')}
    m = re.search(r'const EN\s*=\s*\{(.*?)\n\};', core, flags=re.S)
    if m:
        out['en'] = parse_dict_body(m.group(1))
    lm = re.search(r'const LANG_DICTS\s*=\s*\{(.*?)\n\};', core, flags=re.S)
    if lm:
        body = lm.group(1)
        for lang in ('ja', 'ko', 'es', 'fr', 'de', 'ru'):
            mm = re.search(r'\n  ' + lang + r':\s*\{(.*?)\n  \}', body, flags=re.S)
            if mm:
                out[lang] = parse_dict_body(mm.group(1))
    return out


def en_keys(core):
    keys = base_lang_keys(core).get('en', set())
    for k in auto_dicts().get('en', {}):
        if CJK.search(k):
            keys.add(k.strip())
    return keys


def collect_js_strings(src):
    """v3.147 轻量 JS 词法扫描：收集普通字符串字面量内容。
    会跳过 // 与 /* */ 注释；模板字符串 `...` 的静态文本不收集（HTML 模板文案另见 index.html 扫描），
    但模板里 ${...} 表达式内的普通字符串（如 T('中文')）仍会收集。"""
    out = []
    n = len(src)
    i = 0
    stack = [['code', 0]]  # ['code', braceDepth] 或 ['tpl', 0]
    while i < n:
        mode = stack[-1]
        c = src[i]
        if mode[0] == 'tpl':
            if c == '\\':
                i += 2
                continue
            if c == '`':
                stack.pop()
                i += 1
                continue
            if c == '$' and i + 1 < n and src[i + 1] == '{':
                stack.append(['code', 0])
                i += 2
                continue
            i += 1
            continue
        if c == '\\':
            i += 2
            continue
        if c == '/' and i + 1 < n and src[i + 1] == '/':
            j = src.find('\n', i)
            i = n if j < 0 else j
            continue
        if c == '/' and i + 1 < n and src[i + 1] == '*':
            j = src.find('*/', i + 2)
            i = n if j < 0 else j + 2
            continue
        if c == '`':
            stack.append(['tpl', 0])
            i += 1
            continue
        if c == "'" or c == '"':
            q = c
            j = i + 1
            buf = []
            while j < n and src[j] != q and src[j] != '\n':
                if src[j] == '\\' and j + 1 < n:
                    buf.append(src[j])
                    buf.append(src[j + 1])
                    j += 2
                    continue
                buf.append(src[j])
                j += 1
            out.append(''.join(buf))
            i = j + 1
            continue
        if c == '{':
            stack[-1][1] += 1
            i += 1
            continue
        if c == '}':
            if mode[1] == 0 and len(stack) > 1:
                stack.pop()
            elif mode[1] > 0:
                stack[-1][1] -= 1
            i += 1
            continue
        i += 1
    return out


def js_chinese_literals(core):
    found = set()
    for v in collect_js_strings(core):
        if CJK.search(v) and 2 <= len(v) <= 160:
            v = v.replace('\\n', ' ').strip()
            if v and not re.match(r'^[\u4e00-\u9fff]{1,3}[:：]$', v) and not any(ch in v for ch in ('<', '>', '"')):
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
        missing_files = []
        shared_keys = os.path.exists(KEYS) and '__menuAutoI18nKeys' in read(KEYS)
        for lang in LANGS:
            p = os.path.join(JS_DIR, 'i18n-auto-%s.js' % lang)
            if not os.path.exists(p) or ('__menuAutoI18nValues' not in read(p) and '__menuMergeI18n' not in read(p)):
                missing_files.append(os.path.basename(p))
        if not shared_keys:
            missing_files.append('i18n-auto-keys.js')
        if not os.path.exists(AUTO) or '__menuLoadAutoI18n' not in read(AUTO):
            missing_files.append('i18n-auto.js(loader)')
        core = read(CORE)
        keys = collect_all_keys(core, read(INDEX))
        base = base_lang_keys(core)
        auto = auto_dicts()
        gaps = {}
        for lang in LANGS:
            covered_set = set(base.get(lang, set())) | set(auto.get(lang, {}).keys())
            miss = len([k for k in keys if k not in covered_set])
            if miss:
                gaps[lang] = miss
        if missing_files or gaps:
            print('i18n 覆盖率/生成文件校验失败: missing_files=%s gaps=%s keys=%d' % (missing_files, gaps, len(keys)))
            return 1
        print('i18n TODO 清单存在且带部分翻译 Beta 标注；7 语言按需字典文件齐全；覆盖 %d/%d keys（全部 7 语言）' % (len(keys), len(keys)))
        return 0
    src = read(INDEX)
    core = read(CORE)
    keys = en_keys(core)
    texts = strip_html(src)
    missing_html = sorted({t for t in texts if not covered(t, keys)}, key=lambda x: (-len(x), x))
    js_lits = js_chinese_literals(core)
    missing_js = sorted({t for t in js_lits if not covered(t, keys)}, key=lambda x: (-len(x), x))
    # v3.147：独立模块（drinks-module / menu-modules / backup-tools 等）同样纳入扫描，避免只盯 app-core 漏掉新模块
    module_missing = {}
    module_total = {}
    for path in js_module_files():
        lits = js_chinese_literals(read(path))
        module_total[os.path.basename(path)] = len(lits)
        miss = sorted({t for t in lits if not covered(t, keys)}, key=lambda x: (-len(x), x))
        if miss:
            module_missing[os.path.basename(path)] = miss
    module_missing_total = sum(len(v) for v in module_missing.values())
    lines = []
    lines.append('# I18N 待翻译清单（部分翻译 Beta）')
    lines.append('')
    base = base_lang_keys(core)
    auto = auto_dicts()
    langs = ('en', 'ja', 'ko', 'es', 'fr', 'de', 'ru')
    cover = {}
    for lang in langs:
        d = set(base.get(lang, set())) | set(auto.get(lang, {}).keys())
        cover[lang] = sum(1 for k in keys if k in d)
    lines.append('> 由 `python scripts/i18n_audit.py` 自动生成。当前 English / 日本語 / 한국어 / Español / Français / Deutsch / Русский 为**部分翻译 Beta**：')
    lines.append('> v3.150 起已通过 `i18n-auto.js`（本地离线翻译模型生成的机器翻译初稿）补齐全部可静态提取的中文文案；v3.151 起拆分为 `i18n-auto-<lang>.js` 按需加载并加入高频术语表校对；')
    lines.append('> 少数含运行时拼接/模板表达式的动态文案仍需逐页人工校对，以下列出静态扫描中未命中自动/基础字典的条目（按长度倒序）。')
    lines.append('> 这些中文回退不是功能 Bug；逐页补齐后重新运行脚本即可看到数量下降。')
    lines.append('')
    lines.append(f'- 中文文案 key 总数（EN 基础 + 自动字典）：{len(keys)}')
    lines.append('- 各语言字典覆盖：' + '、'.join(f'{lang} {cover[lang]}/{len(keys)}' for lang in langs))
    lines.append(f'- index.html 未覆盖可见中文条目：{len(missing_html)}')
    lines.append(f'- app-core.js 未覆盖中文字符串字面量：{len(missing_js)}')
    lines.append('- assets/js 独立模块未覆盖中文字符串字面量：' + str(module_missing_total) + '（' + '、'.join(f'{k} {len(v)}' for k, v in sorted(module_missing.items(), key=lambda kv: -len(kv[1]))) + '）' if module_missing else '- assets/js 独立模块未覆盖中文字符串字面量：0')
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
    lines.append('## 3. assets/js 独立模块未翻译字符串字面量（v3.147 起纳入 drinks-module / menu-modules / backup-tools 等）')
    lines.append('')
    if not module_missing:
        lines.append('- 全部独立模块均已命中 EN 基础字典。')
    else:
        budget = 300
        for fname, miss in sorted(module_missing.items(), key=lambda kv: -len(kv[1])):
            lines.append(f'### {fname}（{len(miss)} 条，共 {module_total.get(fname, 0)} 条中文串）')
            lines.append('')
            for t in miss[:budget]:
                lines.append('- [ ] `' + t.replace('`', '\\`').replace('\n', ' ') + '`')
            if len(miss) > budget:
                lines.append(f'- …其余 {len(miss) - budget} 条见脚本重新运行结果')
            lines.append('')
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(lines) + '\n')
    print(f'i18n TODO 已生成：HTML {len(missing_html)} 条，app-core JS {len(missing_js)} 条，独立模块 {module_missing_total} 条，EN key {len(keys)} 个')
    return 0


if __name__ == '__main__':
    sys.exit(main())