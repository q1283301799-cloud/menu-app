#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v3.154 轻量无障碍静态审计：可访问名称、表单标签、图片 alt、重复 id、lang/viewport。
不依赖第三方包，可在 CI / 本地运行。--check 有阻断级问题时返回 1。"""
import argparse
import os
import re
import sys
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, 'android/app/assets/index.html')
CSS = os.path.join(ROOT, 'android/app/assets/css/app.css')
FOCUSABLE = {'button', 'a', 'input', 'select', 'textarea', '[tabindex]'}


class Audit(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.ids = {}
        self.labels_for = set()
        self.controls = []  # (tag, attrs, text)
        self.buttons = []
        self.links = []
        self.imgs = []
        self.stack_controls = []
        self.html_lang = ''
        self.has_viewport = False
        self.tabindexes = []

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        a = dict(attrs)
        if a.get('tabindex') is not None:
            self.tabindexes.append(a.get('tabindex'))
        if 'id' in a and a['id']:
            self.ids[a['id']] = self.ids.get(a['id'], 0) + 1
        if tag == 'html':
            self.html_lang = a.get('lang', '')
        if tag == 'meta' and a.get('name') == 'viewport':
            self.has_viewport = True
        if tag == 'label' and a.get('for'):
            self.labels_for.add(a['for'])
        if tag in ('button',):
            rec = {'attrs': a, 'text': ''}
            self.buttons.append(rec)
            self.stack.append((tag, rec))
        elif tag == 'a':
            rec = {'attrs': a, 'text': ''}
            self.links.append(rec)
            self.stack.append((tag, rec))
        elif tag == 'img':
            self.imgs.append(a)
        elif tag in ('input', 'select', 'textarea'):
            self.controls.append((tag, a, ''))
            if tag != 'input':
                rec = {'attrs': a, 'text': ''}
                self.controls[-1] = (tag, a, rec)
                self.stack.append((tag, rec))
        elif tag not in ('area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'):
            self.stack.append((tag, None))

    def handle_data(self, data):
        for tag, rec in self.stack:
            if isinstance(rec, dict):
                rec['text'] += data

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                self.stack = self.stack[:i]
                break


def accessible_name(attrs, text):
    for k in ('aria-label', 'aria-labelledby', 'title'):
        if attrs.get(k):
            return attrs[k].strip()
    t = re.sub(r'\s+', ' ', text or '').strip()
    return t


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true')
    args = ap.parse_args()
    src = open(INDEX, encoding='utf-8').read()
    p = Audit(); p.feed(src)
    critical = []
    warnings = []
    if not p.html_lang:
        critical.append('html 缺少 lang 属性')
    if not p.has_viewport:
        critical.append('缺少 viewport meta')
    dup = [k for k, v in p.ids.items() if v > 1]
    for d in dup[:10]:
        critical.append('重复 id: ' + d)
    for b in p.buttons:
        a = b['attrs']
        if not accessible_name(a, b['text']) and not a.get('disabled'):
            critical.append('按钮缺少可访问名称: ' + str(a)[:80])
    for l in p.links:
        a = l['attrs']
        if not accessible_name(a, l['text']) and not a.get('aria-hidden'):
            critical.append('链接缺少可访问名称: ' + str(a)[:80])
    for im in p.imgs:
        if 'alt' not in im:
            critical.append('图片缺少 alt: ' + str(im.get('src', ''))[:80])
    for c in p.controls:
        tag, a, rec = c
        text = rec.get('text', '') if isinstance(rec, dict) else ''
        has = any(a.get(k) for k in ('aria-label', 'aria-labelledby', 'title', 'placeholder'))
        if a.get('type') in ('hidden', 'submit', 'button', 'reset'):
            continue
        if a.get('id') and a['id'] in p.labels_for:
            has = True
        if tag == 'textarea' and text.strip():
            has = True
        if not has:
            warnings.append('表单控件缺少显式标签/aria-label/placeholder: ' + str(a)[:100])
    # v3.155 焦点顺序 / 动态字号 / 对比度 自动审计
    positive_tab = [t for t in p.tabindexes if str(t).strip().isdigit() and int(str(t).strip()) > 0]
    for t in positive_tab[:10]:
        warnings.append('存在正数 tabindex，可能打乱自然焦点顺序: tabindex=' + str(t))
    try:
        css = open(CSS, encoding='utf-8').read()
    except Exception:
        css = ''
    focus_visible = 'focus-visible' in css or ':focus' in css
    dynamic_font = ('text-size-adjust' in css) or ('font-size: clamp(' in css) or bool(re.search(r'font-size:\s*[\d.]+rem', css))
    contrast_media = 'prefers-contrast' in css
    reduced_motion = 'prefers-reduced-motion' in css
    if not focus_visible:
        warnings.append('样式缺少 :focus-visible / :focus 焦点可见规则')
    if not dynamic_font:
        warnings.append('样式未检测到动态字号适配（rem/clamp/text-size-adjust）')
    if not contrast_media:
        warnings.append('样式缺少 prefers-contrast 高对比度适配')
    if not reduced_motion:
        warnings.append('样式缺少 prefers-reduced-motion 动效收敛适配')
    print(f'a11y audit: buttons={len(p.buttons)} links={len(p.links)} controls={len(p.controls)} imgs={len(p.imgs)} tabindex={len(p.tabindexes)} critical={len(critical)} warnings={len(warnings)}')
    print(f'a11y dimensions: focus_order={"ok" if not positive_tab and focus_visible else "warn"} dynamic_font={"ok" if dynamic_font else "warn"} contrast={"ok" if contrast_media else "warn"} reduced_motion={"ok" if reduced_motion else "warn"}')
    for x in critical[:25]:
        print('CRITICAL ' + x)
    for x in warnings[:15]:
        print('WARN ' + x)
    if args.check and critical:
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
