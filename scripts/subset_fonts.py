#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Menu App v3.150 — 字体子集化脚本（可复现）。

扫描 android/app/assets 下的 HTML/JS/CSS（含自动生成的 i18n-auto.js）实际用到的全部字符，
加上 ASCII、常用标点与拉丁补充字符，用 pyftsubset 生成精简 woff2。
未包含的字符（例如用户自己输入的菜名/备注中的生僻字，或日/韩/俄等字体文件本身不含的字形）
会按 CSS font-family 回退到系统字体显示，不会出现方块。
用法：python scripts/subset_fonts.py [--check]
依赖：pip install fonttools brotli
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'android', 'app', 'assets')
FONTS = {
    'noto-sans-sc.woff2': 'MenuNotoSans',
    'lxgw-wen-kai.woff2': 'MenuLXGW',
}
# 常用标点、符号与拉丁补充：保证界面标点、货币、箭头、数字符号等不会因字体裁剪缺字
EXTRA = (
    ''.join(chr(c) for c in range(0x20, 0x7F)) +
    ''.join(chr(c) for c in range(0xA0, 0x100)) +
    '，。！？：；、“”‘’（）【】《》〈〉—…·～「」『』・￥€£¥©®™←→↑↓★☆✓✔✕✖⚠☀☁☔❄'
)
MAX_BYTES = 700 * 1024  # v3.151 发布阻塞门禁：字体子集超过 700KB 视为回归（v3.176 约 344KB / 386KB）
# v3.176：食材分类器只含内部词表、不直接渲染到界面，跳过其字符避免无关字形撑大字体子集；
# 同时只保留横排常用 OpenType 特性，去掉竖排度量与 BASE/VORG 等未用表。
# v3.177：去掉 locl/liga 布局特性（locl 会把每个汉字的多地区字形变体全部带入子集，Noto 子集多出约 1200 个替代字形、
# 体积多 154KB；去掉后 cmap 覆盖字符不变，中文/日文/韩文/拉丁文本显示完整，仅不再切换到地区变体字形与 fi/fl 连字）。
SKIP_FILES = {'ingredient-classifier.js'}


def collect_chars():
    chars = set(EXTRA)
    for base, _dirs, files in os.walk(ASSETS):
        for name in files:
            if not name.lower().endswith(('.html', '.js', '.css', '.json')):
                continue
            if name in SKIP_FILES:
                continue
            path = os.path.join(base, name)
            try:
                with open(path, 'r', encoding='utf-8') as f:
                    chars.update(f.read())
            except Exception:
                continue
    chars.discard('\r')
    chars.discard('\n')
    chars.discard('\t')
    chars.discard('\x00')
    return ''.join(sorted(chars))


def main():
    check = '--check' in sys.argv
    if check:
        for fname in FONTS:
            p = os.path.join(ASSETS, 'fonts', fname)
            if not os.path.exists(p) or os.path.getsize(p) > MAX_BYTES:
                print('字体缺失或超过 700KB 门禁：' + fname)
                return 1
        print('字体子集文件存在且大小在 700KB 门禁内')
        return 0
    try:
        import fontTools.subset  # noqa: F401
    except Exception as e:
        print('缺少 fonttools，请先 pip install fonttools brotli：' + str(e))
        return 1
    chars = collect_chars()
    text_path = os.path.join(ROOT, '_fonts_chars.tmp.txt')
    with open(text_path, 'w', encoding='utf-8') as f:
        f.write(chars)
    print('扫描到唯一字符：%d' % len(chars))
    import subprocess
    for fname in FONTS:
        src = os.path.join(ASSETS, 'fonts', fname)
        tmp = src + '.subset.woff2'
        old = os.path.getsize(src)
        cmd = [
            sys.executable, '-m', 'fontTools.subset', src,
            '--output-file=' + tmp,
            '--flavor=woff2',
            '--text-file=' + text_path,
            '--layout-features=kern,ccmp,mark,mkmk',
            '--no-hinting',
            '--desubroutinize',
            '--drop-tables+=BASE,VORG,vhea,vmtx',
        ]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            print('子集化失败 %s: %s' % (fname, (r.stderr or r.stdout)[-400:]))
            return 1
        new = os.path.getsize(tmp)
        os.replace(tmp, src)
        print('%s: %d -> %d 字节（-%.1f%%）' % (fname, old, new, (1 - new / old) * 100))
        if new > MAX_BYTES:
            print('超过 700KB 门禁：' + fname)
            return 1
    try:
        os.remove(text_path)
    except Exception:
        pass
    return 0


if __name__ == '__main__':
    sys.exit(main())