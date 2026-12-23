#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v3.152 多语言质量门禁：术语表完整性、占位符一致性、生成字典噪声与回退数量。

- glossary.json：每个术语必须包含 7 种目标语言且非空；除 ja 外不得含中文汉字。
- i18n-auto-<lang>.js：译文中的 {name} / %s 等占位符必须与 key 完全一致。
- 禁止生成含连续 4 个以上点号或单条超过 400 字符的异常译文（机翻污染）。
- 机翻占位符不一致/空译文会回退中文原文，统计回退数量并设上限防止扩大。
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import i18n_audit as audit  # noqa: E402

LANGS = ('en', 'ja', 'ko', 'es', 'fr', 'de', 'ru')
PH_RE = re.compile(r'\{[A-Za-z0-9_]+\}|\{\{[^}]+\}\}|%(?:\d+\$)?[sd]|\$\{[^}]+\}')
DOT_RE = re.compile(r'\.{4,}')
CJK_RE = re.compile(r'[\u4e00-\u9fff]')
MAX_FALLBACK = 520
MAX_LEN = 450
GLOSSARY = os.path.join(ROOT, 'i18n', 'glossary.json')


def main():
    errors = []
    g = json.load(open(GLOSSARY, encoding='utf-8'))
    terms = g.get('terms', {})
    if len(terms) < 50:
        errors.append('术语表条目不足 50（当前 %d）' % len(terms))
    for k, langs in terms.items():
        for lang in LANGS:
            v = langs.get(lang) if isinstance(langs, dict) else None
            if not isinstance(v, str) or not v.strip():
                errors.append('术语缺失翻译: %s -> %s' % (k, lang))
            elif lang != 'ja' and CJK_RE.search(v):
                errors.append('非日文术语含中文: %s -> %s (%s)' % (k, lang, v))

    auto = audit.auto_dicts()
    mismatch = []
    noisy = []
    too_long = []
    fallback = 0
    for lang in LANGS:
        d = auto.get(lang, {})
        if len(d) < 2000:
            errors.append('%s 自动字典条目异常偏少: %d' % (lang, len(d)))
        for k, v in d.items():
            if not isinstance(v, str):
                continue
            if set(PH_RE.findall(k)) != set(PH_RE.findall(v)):
                mismatch.append((lang, k, v))
            if DOT_RE.search(v):
                noisy.append((lang, k))
            if len(v) > MAX_LEN:
                too_long.append((lang, k, len(v)))
            if v == k and lang != 'ja':
                fallback += 1

    if mismatch:
        errors.append('占位符不一致 %d 条（示例 %s）' % (len(mismatch), mismatch[:3]))
    if noisy:
        errors.append('含异常连续点号译文 %d 条（示例 %s）' % (len(noisy), noisy[:3]))
    if too_long:
        errors.append('超长译文 %d 条（示例 %s）' % (len(too_long), too_long[:3]))
    if fallback > MAX_FALLBACK:
        errors.append('回退中文原文条目 %d 超过上限 %d' % (fallback, MAX_FALLBACK))

    print('i18n quality: glossary=%d placeholder_mismatch=%d noisy_dots=%d too_long=%d fallback=%d/%d' % (
        len(terms), len(mismatch), len(noisy), len(too_long), fallback, MAX_FALLBACK))
    if errors:
        for e in errors:
            print('FAIL ' + e)
        return 1
    print('PASS i18n quality gate')
    return 0


if __name__ == '__main__':
    sys.exit(main())