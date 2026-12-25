#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v3.145 阻塞式静态门禁：无参 save()/scheduleSave()、MainActivity 行数、README/CHANGELOG 版本、废弃别名标注。"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAIN_BUDGET = 4000
APP_CORE_BUDGET = 3400
BARE_SAVE = re.compile(r'(?<![\w.$])(scheduleSave|save)\(\)')
DEF_LINE = re.compile(r'function\s+(scheduleSave|save)\s*\(')


def read(rel):
    with io.open(os.path.join(ROOT, rel), encoding='utf-8', newline='') as f:
        return f.read()


def check_js_bare_save():
    bad = []
    js_dir = os.path.join(ROOT, 'android/app/assets/js')
    for name in sorted(os.listdir(js_dir)):
        if not name.endswith('.js'):
            continue
        text = read(os.path.join('android/app/assets/js', name))
        if name in ('app-core.js', 'about-module.js'):
            text = text.split('const APP_CHANGELOG')[0]
        for i, line in enumerate(text.splitlines(), 1):
            s = line.strip()
            if s.startswith('//') or s.startswith('*') or DEF_LINE.search(line):
                continue
            if BARE_SAVE.search(line):
                bad.append(f'{name}:{i}')
    return bad


def main():
    problems = []
    bad = check_js_bare_save()
    if bad:
        problems.append('发现无参 save()/scheduleSave() 调用: ' + ', '.join(bad[:8]))
    else:
        print('PASS no bare save()/scheduleSave() calls in JS modules')

    main_lines = read('android/app/src/com/dsh/menu/MainActivity.java').splitlines()
    if len(main_lines) > MAIN_BUDGET:
        problems.append(f'MainActivity.java 行数 {len(main_lines)} 超过门禁 {MAIN_BUDGET}')
    else:
        print(f'PASS MainActivity line gate {len(main_lines)}/{MAIN_BUDGET}')

    core_lines = read('android/app/assets/js/app-core.js').splitlines()
    if len(core_lines) > APP_CORE_BUDGET:
        problems.append(f'app-core.js 行数 {len(core_lines)} 超过门禁 {APP_CORE_BUDGET}')
    else:
        print(f'PASS app-core line gate {len(core_lines)}/{APP_CORE_BUDGET}')

    man = read('android/app/AndroidManifest.xml')
    ver = re.search(r'android:versionName="([^"]+)"', man).group(1)
    code = re.search(r'android:versionCode="(\d+)"', man).group(1)
    changelog_file = 'android/app/assets/js/about-module.js' if os.path.exists(os.path.join(ROOT, 'android/app/assets/js/about-module.js')) else 'android/app/assets/js/app-core.js'
    core = read(changelog_file)
    if not re.search(r"const APP_CHANGELOG\s*=\s*\[\s*\{ version:'" + re.escape(ver) + "'", core):
        problems.append('APP_CHANGELOG 首条版本与 AndroidManifest 不一致')
    changelog = read('CHANGELOG.md')
    if f'## v{ver} ' not in changelog:
        problems.append(f'CHANGELOG.md 缺少 v{ver} 条目')
    if not problems:
        print(f'PASS CHANGELOG / APP_CHANGELOG top version = {ver} ({code})')

    readme = read('README.md')
    if f'> 当前源码版本：**{ver}**' not in readme or f'Android versionCode {code}' not in readme:
        problems.append('README 版本区未同步当前版本，请运行 python scripts/sync_version.py')

    for rel, marker in [
        ('android/app/assets/js/diary-module.js', 'mmRenderDiary'),
        ('android/app/assets/js/wall-module.js', 'mmRenderWall'),
        ('android/app/assets/js/menu-modules.js', 'mmResetViewSubpanel'),
    ]:
        src = read(rel)
        if '@deprecated v3.145' not in src or marker not in src:
            problems.append(f'{rel} 的旧 window.mm* 别名缺少 @deprecated v3.145 标注')

    if problems:
        for p in problems:
            print('FAIL ' + p)
        return 1
    print('PASS static gates: bare-save / MainActivity + app-core budget / version sync / deprecated aliases')
    return 0


if __name__ == '__main__':
    sys.exit(main())