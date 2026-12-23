#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v3.152 仓库体积审计：列出被 Git 跟踪的最大文件，只允许既定的原生依赖/缓存/字体资产超过 1MB。

用法：
  python scripts/repo_size_audit.py            # 打印 Top 15 与大文件白名单核对
  python scripts/repo_size_audit.py --check    # 出现未登记的 >1MB 跟踪文件时失败
  python scripts/repo_size_audit.py --write-doc  # 更新 docs/REPO-SIZE.md
"""
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIMIT = 1024 * 1024
ALLOW = [
    'android/libs/libtorrent4j-android-arm64-',
    'android/libs/libtorrent4j-android-arm-',
    'android/libs/libtorrent4j-2.1.0-39.jar',
    'android/libs/zxing-core-',
    'i18n/translation-cache.json',
    'android/app/assets/fonts/',
    'docs/screenshots/',
]


def tracked_files():
    out = subprocess.check_output(['git', '-c', 'core.quotepath=false', 'ls-files'], cwd=ROOT)
    return [x for x in out.decode('utf-8').splitlines() if x]


def allowed(path):
    return any(path == a or path.startswith(a) for a in ALLOW)


def main():
    rows = []
    for rel in tracked_files():
        p = os.path.join(ROOT, rel)
        if os.path.isfile(p):
            rows.append((os.path.getsize(p), rel))
    rows.sort(reverse=True)
    big = [(s, r) for s, r in rows if s > LIMIT]
    unexpected = [(s, r) for s, r in big if not allowed(r)]
    forbidden = [r for _, r in rows if r.startswith('release/') and r.endswith(('.apk', '.idsig')) or r.startswith('dist-desktop/') and r.endswith('.exe')]

    doc = ['# 仓库体积审计（v3.152）', '',
           '> 由 `python scripts/repo_size_audit.py --write-doc` 生成。阈值：单文件 > 1MB 需在白名单内。',
           '', '## 被 Git 跟踪的最大文件', '', '| 字节 | 文件 | 是否白名单 |', '|---|---|---|']
    for s, r in rows[:15]:
        doc.append('| %d | `%s` | %s |' % (s, r, '是' if allowed(r) else '否' if s > LIMIT else '-'))
    doc += ['', '## 白名单说明', '',
            '- `android/libs/libtorrent4j-*.jar`、`zxing-core-3.5.3.jar`：离线 P2P / 条码识别必需的原生/Java 依赖，不可移除。',
            '- `i18n/translation-cache.json`：离线翻译缓存，保证自动字典可复现，纳入仓库避免生成漂移。',
            '- `android/app/assets/fonts/*.woff2`：子集化字体（各 < 430KB）。',
            '- `docs/screenshots/*.png`：文档截图。',
            '- 发布 APK / EXE 不入库（`.gitignore` 忽略），仅在 Release 上传；源码包约 17MB 主要由上述 libtorrent jar 构成。',
            '', '未登记的 >1MB 文件数：%d；禁止入库的 APK/EXE 数：%d。' % (len(unexpected), len(forbidden)), '']
    if '--write-doc' in sys.argv:
        with open(os.path.join(ROOT, 'docs', 'REPO-SIZE.md'), 'w', encoding='utf-8', newline='\n') as f:
            f.write('\n'.join(doc))
        print('wrote docs/REPO-SIZE.md')

    print('repo size: tracked=%d >1MB=%d unexpected=%d forbidden_artifacts=%d' % (len(rows), len(big), len(unexpected), len(forbidden)))
    for s, r in rows[:8]:
        print('  %9d  %s' % (s, r))
    if '--check' in sys.argv and (unexpected or forbidden):
        for s, r in unexpected:
            print('FAIL 未登记的 >1MB 文件: %s (%d)' % (r, s))
        for r in forbidden:
            print('FAIL 发布产物被跟踪: ' + r)
        return 1
    print('PASS repo size audit')
    return 0


if __name__ == '__main__':
    sys.exit(main())