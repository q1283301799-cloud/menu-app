#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v3.145 同步 README 版本区与 CHANGELOG / AndroidManifest / desktop package.json。"""
import io
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def read(rel):
    with io.open(os.path.join(ROOT, rel), encoding='utf-8', newline='') as f:
        return f.read()


def write(rel, text):
    with io.open(os.path.join(ROOT, rel), 'w', encoding='utf-8', newline='') as f:
        f.write(text)


def current_info():
    man = read('android/app/AndroidManifest.xml')
    ver = re.search(r'android:versionName="([^"]+)"', man).group(1)
    code = re.search(r'android:versionCode="(\d+)"', man).group(1)
    desk = json.loads(read('desktop/package.json'))['version']
    core = read('android/app/assets/js/about-module.js') if os.path.exists(os.path.join(ROOT, 'android/app/assets/js/about-module.js')) else read('android/app/assets/js/app-core.js')
    block = re.search(r"const APP_CHANGELOG\s*=\s*\[\s*\{ version:'([^']+)'.*?summary:\s*\[(.*?)\]\s*\}", core, re.S)
    if not block or block.group(1) != ver:
        raise SystemExit('APP_CHANGELOG 首条版本与 AndroidManifest 不一致')
    summary = re.findall(r"'([^']+)'", block.group(2))
    return ver, code, desk, summary


def render_block(ver, code, desk, summary):
    lines = [
        f'> 当前源码版本：**{ver}**（Android versionCode {code}；Windows 桌面版 {desk}）',
        '>',
        '> Release 安装包：[GitHub Releases](https://github.com/q1283301799-cloud/menu-app/releases)'
        f'（v{ver}：arm64 / armv7 / universal APK + Windows 便携 EXE + 源码包 + SHA-256 清单 + Release 说明）',
        '>',
        f'> v{ver} 升级：' + '；'.join(summary) + '。',
        '>',
        f'> 最新安装包与 SHA-256 见 GitHub Release v{ver}；历史版本哈希见历史 Release 与 `release/README.md`。',
    ]
    return '\n'.join(lines)


def main():
    check = '--check' in sys.argv
    ver, code, desk, summary = current_info()
    readme = read('README.md')
    start = readme.find('> 当前源码版本：')
    end = readme.find('\n## 截图', start)
    if start < 0 or end < 0:
        raise SystemExit('README 缺少版本区块标记')
    block = render_block(ver, code, desk, summary)
    new = readme[:start] + block + readme[end:]
    if check:
        if new != readme:
            print('FAIL README 版本区落后于当前版本，请运行 python scripts/sync_version.py')
            return 1
        print(f'PASS README version block synced with v{ver} ({code})')
        return 0
    write('README.md', new)
    print(f'README updated to v{ver} ({code})')
    return 0


if __name__ == '__main__':
    sys.exit(main())